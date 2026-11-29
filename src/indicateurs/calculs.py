"""SRV-004 — Indicateurs indépendants des filtres (SPEC-0002, sections 1, 2 et 4).

Toute référence temporelle est relative au dernier mois des données, jamais à la date du jour.
"""

from collections import defaultdict
from collections.abc import Sequence

from indicateurs.modele import BaseProjection, LigneFaits, LigneProjet
from indicateurs.regles import CATEGORIE_PROJETS

SEUIL_INACTIVITE = 3
"""Mois sans saisie à partir desquels une ligne projet est `inactif` (SPEC-0002, section 2)."""
DECIMALES_SAISIE = 4
"""Arrondi qui neutralise les résidus de calcul flottant avant de dire qu'un mois porte une saisie."""

ALERTE_SANS_SAISIE = "sans saisie"
ALERTE_INACTIF = "inactif"


def dernier_mois(table: Sequence[LigneFaits]) -> str:
    """Plus grand `annee_mois` de la table, lignes à 0 JH comprises ; vide pour une table vide."""
    return max((f.annee_mois for f in table), default="")


def ecart_en_mois(debut: str, fin: str) -> int:
    """(année₂ − année₁) × 12 + (mois₂ − mois₁), pour deux `AAAA-MM`."""
    annee_debut, mois_debut = (int(x) for x in debut.split("-"))
    annee_fin, mois_fin = (int(x) for x in fin.split("-"))
    return (annee_fin - annee_debut) * 12 + (mois_fin - mois_debut)


def lignes_projet(table: Sequence[LigneFaits], dernier: str) -> list[LigneProjet]:
    """Une ligne par `cle_projet` des lignes de catégorie `Projets`, triées par clé."""
    jh: dict[str, dict[str, list[float]]] = defaultdict(
        lambda: defaultdict(lambda: [0.0, 0.0])
    )
    codes: dict[str, str] = {}
    for faits in table:
        if faits.categorie != CATEGORIE_PROJETS:
            continue
        mois = jh[faits.cle_projet][faits.annee_mois]
        mois[0] += faits.jh_interne
        mois[1] += faits.jh_at
        codes.setdefault(faits.cle_projet, faits.code_projet)

    resultat: list[LigneProjet] = []
    for cle in sorted(jh):
        par_mois = {m: (v[0], v[1]) for m, v in sorted(jh[cle].items())}
        saisis = [
            m for m, (i, a) in par_mois.items() if round(i + a, DECIMALES_SAISIE) > 0
        ]
        premiere = saisis[0] if saisis else ""
        derniere = saisis[-1] if saisis else ""
        if not saisis:
            alerte = ALERTE_SANS_SAISIE
        elif ecart_en_mois(derniere, dernier) >= SEUIL_INACTIVITE:
            alerte = ALERTE_INACTIF
        else:
            alerte = ""
        resultat.append(
            LigneProjet(cle, codes[cle], par_mois, premiere, derniere, alerte)
        )
    return resultat


def base_projection(dernier: str) -> BaseProjection | None:
    """Année de référence et mois écoulés et restants ; aucune base sans dernier mois."""
    if not dernier:
        return None
    annee, mois = (int(x) for x in dernier.split("-"))
    return BaseProjection(
        annee_reference=annee, mois_ecoules=mois, mois_restants=12 - mois
    )
