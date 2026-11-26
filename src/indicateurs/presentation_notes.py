"""SRV-015 (notes) — Notes d'analyse automatiques des diapositives 2 à 5 (SPEC-0011, section 5).

Fonctions pures sur la composition publique et les chiffres de `presentation_donnees` : aucune note ne parle
d'une personne (les données publiques n'ont ni nom ni identifiant). Chaque note est une liste de paragraphes :
constat, détail chiffré, « Point de vigilance : … ; … . » s'il y en a, puis « À compléter (contexte
métier) : ».

Perspective temporelle, toujours sur le mois `M` seul :
- mois précédent : le mois calendaire qui précède `M` (décembre de l'année précédente en janvier), s'il est
  publié et non nul ;
- moyenne : celle des mois publiés de l'année de `M` strictement antérieurs à `M`, si elle n'est pas nulle ;
- mention « premier mois… » : seulement si aucun mois publié de la table n'est antérieur à `M` ; sinon, faute
  de comparaison possible, silence (CA-58) ;
- mouvement notable : écart d'au moins ±20 % du mois seul à la moyenne.
"""

import math
from collections import Counter
from collections.abc import Callable, Mapping, Sequence

from indicateurs.calculs import ALERTE_INACTIF, ALERTE_SANS_SAISIE
from indicateurs.embarque import NON_CLASSE
from indicateurs.modele import Indicateurs
from indicateurs.presentation_donnees import (
    CDV_FOCUS,
    EPSILON,
    ESPACE_INSECABLE,
    ChiffresCdv,
    ChiffresObc,
    ChiffresProjets,
    Part,
    Periode,
    arrondi_js,
    de_la_periode,
    dominante,
    est_nul,
    etudes_distinctes,
    format_ecart,
    format_ecart_jh,
    format_entier,
    format_jh,
    format_part,
    format_pourcentage,
    format_variation,
    jh,
    libelle_groupe,
    libelle_mois,
    par_mois,
    projets_actifs,
    regroupements_projets,
    signe_plus,
)
from indicateurs.publique import LignePublique
from indicateurs.regles import CATEGORIE_PROJETS

DERNIER_PARAGRAPHE = "À compléter (contexte métier) :"
SEUIL_MOUVEMENT = 0.20
SEUIL_GROUPE_EXAMINE = 0.05
SEUIL_NON_CLASSE = 0.03
SEUIL_PETITE_CDV = 0.05
PREMIER_MOIS = "premier mois de la période disponible, pas de comparaison possible avec un mois antérieur"
INSTANTANE = (
    "Cet instantané ne permet pas de dire si la situation s'aggrave ou se résorbe."
)


def _g(texte: str) -> str:
    """Texte entre guillemets français, espaces insécables."""
    return f"«{ESPACE_INSECABLE}{texte}{ESPACE_INSECABLE}»"


def _pluriel(n: int, singulier: str, pluriel: str) -> str:
    return f"{format_entier(n)} {singulier if n in (0, 1) else pluriel}"


def _note(constat: str, detail: Sequence[str], vigilance: Sequence[str]) -> list[str]:
    paragraphes = [constat]
    if detail:
        paragraphes.append(" ".join(detail))
    if vigilance:
        paragraphes.append(f"Point de vigilance : {' ; '.join(vigilance)}.")
    paragraphes.append(DERNIER_PARAGRAPHE)
    return paragraphes


def _vigilance_dernier_mois(periode: Periode) -> list[str]:
    if periode.mois != periode.dernier_publie:
        return []
    return [
        f"les saisies de {libelle_mois(periode.mois)} peuvent être encore en cours et les chiffres "
        "sont susceptibles d'évoluer"
    ]


# --- Perspective temporelle -------------------------------------------------------------------------


def _valeur_precedente(periode: Periode, valeurs: Mapping[str, float]) -> float | None:
    precedent = periode.precedent_publie
    if precedent is None:
        return None
    valeur = valeurs.get(precedent, 0.0)
    return None if est_nul(valeur) else valeur


def _moyenne(periode: Periode, valeurs: Mapping[str, float]) -> float | None:
    anterieurs = periode.anterieurs
    if not anterieurs:
        return None
    moyenne = math.fsum(valeurs.get(m, 0.0) for m in anterieurs) / len(anterieurs)
    return None if est_nul(moyenne) else moyenne


def _comparaisons(
    periode: Periode, valeurs: Mapping[str, float], *, precedent: bool = True
) -> list[str]:
    """Écarts du mois seul au mois précédent et à la moyenne, ou la mention du premier mois."""
    valeur = valeurs.get(periode.mois, 0.0)
    textes: list[str] = []
    reference = _valeur_precedente(periode, valeurs) if precedent else None
    if reference is not None:
        textes.append(f"{format_ecart(valeur, reference)} vs le mois précédent")
    if periode.premier_publie:
        textes.append(PREMIER_MOIS)
    elif (moyenne := _moyenne(periode, valeurs)) is not None:
        textes.append(f"{format_ecart(valeur, moyenne)} vs moyenne des mois précédents")
    return textes


def _mouvement(periode: Periode, valeurs: Mapping[str, float]) -> str | None:
    """« en progression (+25 % vs moyenne des mois précédents) » si l'écart atteint ±20 %."""
    moyenne = _moyenne(periode, valeurs)
    if moyenne is None:
        return None
    valeur = valeurs.get(periode.mois, 0.0)
    ecart = (valeur - moyenne) / moyenne
    if abs(ecart) < SEUIL_MOUVEMENT - EPSILON:
        return None
    sens = "en progression" if ecart > 0 else "en recul"
    return (
        f"{sens} ({format_variation(valeur, moyenne)} vs moyenne des mois précédents)"
    )


def _mois_seul(periode: Periode) -> str:
    return f"sur le seul mois de {libelle_mois(periode.mois)}"


def _phrase_temporelle(
    sujet: str,
    periode: Periode,
    valeurs: Mapping[str, float],
    *,
    precedent: bool = True,
) -> str | None:
    """En cumul, le chiffre du mois seul puis ses écarts ; en mois isolé, les seuls écarts."""
    comparaisons = _comparaisons(periode, valeurs, precedent=precedent)
    if periode.cumul:
        debut = f"{sujet} {_mois_seul(periode)} : {jh(valeurs.get(periode.mois, 0.0))}"
        return f"{'; '.join([debut, *comparaisons]).replace('; ', ' ; ')}."
    if not comparaisons:
        return None
    return f"{sujet} : {' ; '.join(comparaisons)}."


def _du_parent(parent: str) -> Callable[[LignePublique], bool]:
    def retenir(ligne: LignePublique) -> bool:
        return ligne.parent == parent

    return retenir


# --- Note CDV ---------------------------------------------------------------------------------------


def note_cdv(
    lignes: Sequence[LignePublique], periode: Periode, chiffres: ChiffresCdv
) -> list[str]:
    vigilance = _vigilance_dernier_mois(periode)
    barres = sorted(chiffres.barres, key=lambda b: -b.total)
    total = chiffres.total
    if not barres:
        return _note(
            f"Aucune donnée sur les CDV numérotées {periode.accroche}.", [], vigilance
        )
    premiere = barres[0]
    constat = (
        f"Répartition par CDV {periode.accroche} : {jh(total)} sur "
        f"{_pluriel(len(barres), 'CDV', 'CDV')} ; la {premiere.libelle} est dominante avec "
        f"{jh(premiere.total)} ({format_part(premiere.total, total)} du total des CDV)."
    )
    detail: list[str] = []
    tete = barres[:3]
    if len(tete) > 1:
        detail.append(
            f"Les {len(tete)} CDV les plus consommatrices ({', '.join(b.libelle for b in tete)}) "
            f"concentrent {format_part(math.fsum(b.total for b in tete), total)} du total."
        )
    toutes = par_mois(lignes, lambda ligne: ligne.cdv is not None)
    if phrase := _phrase_temporelle("Total des CDV", periode, toutes):
        detail.append(phrase)
    if periode.anterieurs:
        mouvements: list[str] = []
        for barre in chiffres.barres:
            valeurs = par_mois(lignes, _du_parent(barre.parent))
            if mouvement := _mouvement(periode, valeurs):
                mouvements.append(f"{barre.libelle} {mouvement}")
        detail.append(
            f"CDV en mouvement notable : {', '.join(mouvements)}."
            if mouvements
            else "Aucune CDV en mouvement notable (±20 % ou plus vs moyenne) ce mois-ci."
        )
    focus = chiffres.socles + chiffres.autres
    if not est_nul(focus):
        detail.append(
            f"La CDV {CDV_FOCUS} consacre {format_part(chiffres.socles, focus)} de sa charge aux "
            f"socles ({jh(chiffres.socles)} sur {jh(focus)})."
        )
        cdv8 = par_mois(lignes, lambda ligne: ligne.cdv == CDV_FOCUS)
        if phrase := _phrase_temporelle(
            f"CDV {CDV_FOCUS}", periode, cdv8, precedent=False
        ):
            detail.append(phrase)
    if len(barres) > 1 and total > 0:
        petite = barres[-1]
        if petite.total / total <= SEUIL_PETITE_CDV + EPSILON:
            vigilance.insert(
                0,
                f"la {petite.libelle} ne pèse que {format_part(petite.total, total)} du total des "
                f"CDV ({jh(petite.total)})",
            )
    return _note(constat, detail, vigilance)


# --- Note Activités ---------------------------------------------------------------------------------


def note_activites(
    lignes: Sequence[LignePublique], periode: Periode, parts: Sequence[Part]
) -> list[str]:
    vigilance = _vigilance_dernier_mois(periode)
    total = math.fsum(p.valeur for p in parts)
    dominant = dominante(parts)
    if dominant is None:
        return _note(f"Aucune charge {periode.accroche}.", [], vigilance)
    constat = (
        f"Répartition par activités {periode.accroche} : {jh(total)} répartis sur "
        f"{_pluriel(len(parts), 'groupe actif', 'groupes actifs')} ; {_g(dominant.libelle)} domine "
        f"avec {jh(dominant.valeur)} ({format_part(dominant.valeur, total)} du total)."
    )
    detail: list[str] = []
    if phrase := _phrase_temporelle("Total du département", periode, par_mois(lignes)):
        detail.append(phrase)

    def valeurs_groupe(groupe: str) -> dict[str, float]:
        return par_mois(lignes, lambda ligne: libelle_groupe(ligne) == groupe)

    if (moyenne := _moyenne(periode, valeurs_groupe(dominant.libelle))) is not None:
        valeur = valeurs_groupe(dominant.libelle).get(periode.mois, 0.0)
        detail.append(
            f"Tendance du groupe dominant sur le mois : {format_ecart(valeur, moyenne)} vs moyenne "
            "des mois précédents."
        )
    examines = [
        p
        for p in parts
        if p is not dominant
        and p.libelle != NON_CLASSE
        and total > 0
        and p.valeur / total >= SEUIL_GROUPE_EXAMINE - EPSILON
    ]
    mouvements = [
        f"{_g(p.libelle)} {mouvement}"
        for p in examines
        if (mouvement := _mouvement(periode, valeurs_groupe(p.libelle)))
    ]
    if mouvements:
        detail.append(f"Groupes en mouvement notable : {', '.join(mouvements)}.")
    else:
        autres = sorted(
            (p for p in parts if p is not dominant), key=lambda p: -p.valeur
        )
        if autres:
            second = autres[0]
            detail.append(
                f"Deuxième groupe : {_g(second.libelle)} ({jh(second.valeur)}, "
                f"{format_part(second.valeur, total)}) ; aucun mouvement notable (±20 % ou plus vs "
                "moyenne) détecté sur les autres groupes significatifs ce mois-ci."
            )
    non_classe = next((p for p in parts if p.libelle == NON_CLASSE), None)
    if (
        non_classe is not None
        and total > 0
        and non_classe.valeur / total >= SEUIL_NON_CLASSE - EPSILON
    ):
        vigilance.insert(
            0,
            f"{_g(NON_CLASSE)} pèse {format_part(non_classe.valeur, total)} du total "
            f"({jh(non_classe.valeur)}) : Parent sans groupe d'activité reconnu",
        )
    return _note(constat, detail, vigilance)


# --- Note Projets -----------------------------------------------------------------------------------


def _ecart_entier(valeur: int, reference: int) -> str:
    return signe_plus(format_entier(valeur - reference))


def note_projets(
    lignes: Sequence[LignePublique],
    periode: Periode,
    chiffres: ChiffresProjets,
    indicateurs: Indicateurs,
) -> list[str]:
    vigilance = _vigilance_dernier_mois(periode)
    if chiffres.projets:
        constat = (
            f"Projets {periode.accroche} : {_pluriel(chiffres.projets, 'projet suivi', 'projets suivis')}"
            f" pour {jh(chiffres.consomme)} consommés (interne {jh(chiffres.consomme_interne)}, AT "
            f"{jh(chiffres.consomme_at)})."
        )
    else:
        constat = f"Aucun projet {periode.accroche}."
    detail: list[str] = []

    def du_mois(mois: str) -> list[LignePublique]:
        return de_la_periode(lignes, (mois,))

    actifs = projets_actifs(du_mois(periode.mois))
    consomme_mois = par_mois(
        lignes,
        lambda ligne: ligne.categorie == CATEGORIE_PROJETS and bool(ligne.cle_projet),
    )
    dynamique: list[str] = []
    precedent = periode.precedent_publie
    actifs_precedent = projets_actifs(du_mois(precedent)) if precedent else 0
    if periode.cumul:
        dynamique.append(
            f"{_mois_seul(periode)}, {_pluriel(actifs, 'projet actif', 'projets actifs')} "
            f"(consommé non nul) et {jh(consomme_mois.get(periode.mois, 0.0))} consommés"
        )
    if precedent and actifs_precedent:
        dynamique.append(
            f"projets actifs {_ecart_entier(actifs, actifs_precedent)} vs le mois précédent"
        )
    if periode.premier_publie:
        dynamique.append(f"consommé : {PREMIER_MOIS}")
    elif (moyenne := _moyenne(periode, consomme_mois)) is not None:
        valeur = consomme_mois.get(periode.mois, 0.0)
        dynamique.append(
            f"consommé {format_ecart(valeur, moyenne)} vs moyenne des mois précédents"
        )
    if dynamique:
        detail.append(f"Dynamique du mois : {' ; '.join(dynamique)}.")

    etudes = _pluriel(chiffres.etudes, "étude distincte", "études distinctes")
    etudes_mois = {
        m: float(len(etudes_distinctes(du_mois(m))))
        for m in (*periode.anterieurs, periode.mois)
    }
    moyenne_etudes = _moyenne(periode, etudes_mois)
    if moyenne_etudes is not None:
        etudes += (
            f" ; {format_entier(int(etudes_mois[periode.mois]))} sur le mois contre "
            f"{format_jh(moyenne_etudes)} en moyenne sur les mois précédents"
        )
    detail.append(f"Études : {etudes}.")

    nombre_total = math.fsum(p.valeur for p in chiffres.nombre)
    consomme_total = math.fsum(p.valeur for p in chiffres.consomme_parts)
    consommes = {p.libelle: p.valeur for p in chiffres.consomme_parts}
    parts = [
        f"{p.libelle} : {_pluriel(int(p.valeur), 'projet', 'projets')} "
        f"({format_part(p.valeur, nombre_total)}) et {jh(consommes.get(p.libelle, 0.0))} "
        f"({format_part(consommes.get(p.libelle, 0.0), consomme_total)})"
        for p in chiffres.nombre
        if p.libelle != NON_CLASSE
    ]
    if chiffres.projets:
        detail.append(f"Parts en nombre et en consommé : {' ; '.join(parts)}.")
    non_classe = next((p for p in chiffres.nombre if p.libelle == NON_CLASSE), None)
    if non_classe is not None:
        detail.append(
            f"{_pluriel(int(non_classe.valeur), 'projet', 'projets')} sans classification "
            f"({_g(NON_CLASSE)}) pour {jh(consommes.get(NON_CLASSE, 0.0))}."
        )

    en_alerte = [
        lp
        for lp in indicateurs.lignes_projet
        if lp.alerte in (ALERTE_SANS_SAISIE, ALERTE_INACTIF)
    ]
    if en_alerte:
        regroupements = regroupements_projets(lignes)
        compte = Counter(regroupements.get(lp.cle_projet, "") for lp in en_alerte)
        nombre_alertes = len(en_alerte)
        phrase = (
            f"Alertes : {_pluriel(chiffres.sans_saisie, 'ligne projet sans saisie', 'lignes projet sans saisie')}"
            f" et {_pluriel(chiffres.inactifs, 'ligne inactive', 'lignes inactives')} depuis 3 mois ou "
            f"plus, soit {format_entier(nombre_alertes)} au total"
        )
        nommes = [(r, n) for r, n in compte.items() if r]
        if nommes:
            regroupement, nombre = min(nommes, key=lambda rn: (-rn[1], rn[0]))
            phrase += (
                f" ; le regroupement {_g(regroupement)} en concentre {format_entier(nombre)} "
                f"sur {format_entier(nombre_alertes)}"
            )
        detail.append(f"{phrase}. {INSTANTANE}")
    return _note(constat, detail, vigilance)


# --- Note OBC ---------------------------------------------------------------------------------------


def note_obc(periode: Periode, chiffres: ChiffresObc) -> list[str]:
    vigilance: list[str] = []
    if chiffres.budget_present:
        constat = (
            f"État du consommé OBC {periode.accroche} : {jh(chiffres.consomme_suivi)} consommés sur "
            f"les objets suivis pour une prévision au rythme de {jh(chiffres.prevision)} (budget "
            f"annuel validé {jh(chiffres.budget_total)}), soit un écart de "
            f"{format_ecart_jh(chiffres.consomme_suivi - chiffres.prevision)}{ESPACE_INSECABLE}JH."
        )
    else:
        consomme = math.fsum(ligne.consomme for ligne in chiffres.lignes)
        constat = (
            f"État du consommé OBC {periode.accroche} : {jh(consomme)} consommés ; aucun budget "
            "annuel validé n'est disponible."
        )
        vigilance.append(
            "aucun budget annuel validé : budget, prévision et écart ne peuvent être calculés"
        )
    detail: list[str] = []
    depassements = sorted(
        (
            ligne
            for ligne in chiffres.budgetes
            if ligne.prevision is not None
            and ligne.prevision > EPSILON
            and ligne.consomme > ligne.prevision + EPSILON
        ),
        key=lambda ligne: -(ligne.ecart or 0.0),
    )

    def pourcentage(consomme: float, prevision: float) -> str:
        return format_pourcentage(arrondi_js(consomme / prevision * 100))

    if depassements:
        premier = depassements[0]
        assert premier.prevision is not None
        detail.append(
            f"{premier.libelle} dépasse le plus sa prévision au rythme : {jh(premier.consomme)} "
            f"consommés pour {jh(premier.prevision)} prévus (écart "
            f"{format_ecart_jh(premier.consomme - premier.prevision)}{ESPACE_INSECABLE}JH), soit "
            f"{pourcentage(premier.consomme, premier.prevision)} de la prévision."
        )
        autres = [
            f"{ligne.libelle} ({pourcentage(ligne.consomme, ligne.prevision)} de la prévision)"
            for ligne in depassements[1:]
            if ligne.prevision is not None
        ]
        if autres:
            detail.append(f"Autres postes en dépassement : {', '.join(autres)}.")
    elif chiffres.budget_present:
        detail.append("Aucun OBC ne dépasse sa prévision au rythme.")
    consommateurs = [ligne for ligne in chiffres.lignes if not est_nul(ligne.consomme)]
    if consommateurs:
        plus = max(consommateurs, key=lambda ligne: ligne.consomme)
        detail.append(
            f"OBC le plus consommateur : {plus.libelle} ({jh(plus.consomme)})."
        )
    total = (
        math.fsum(ligne.consomme for ligne in chiffres.lignes)
        + chiffres.consomme_hors_socle
    )
    if chiffres.hors_socle is not None and total > 0:
        detail.append(
            f"Les projets hors socle représentent {jh(chiffres.consomme_hors_socle)}, soit "
            f"{format_part(chiffres.consomme_hors_socle, total)} du consommé total des objets de coût."
        )
    sans_budget = [
        ligne for ligne in chiffres.sans_budget if not est_nul(ligne.consomme)
    ]
    if sans_budget and chiffres.budget_present:
        vigilance.append(
            "objets de coût sans budget annuel validé : "
            + ", ".join(
                f"{ligne.libelle} ({jh(ligne.consomme)})" for ligne in sans_budget
            )
        )
    vigilance += _vigilance_dernier_mois(periode)
    return _note(constat, detail, vigilance)
