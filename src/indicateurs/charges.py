"""SRV-002 — Construire la table de faits (SPEC-0001, sections 3 et 4).

La lecture se fait en deux passes : la première relève les lignes non vides et les noms et identifiants
qu'elles portent, pour que tout message de la seconde (conversion) puisse masquer une valeur brute qui
cite un collaborateur (menace M-3), même si ce collaborateur n'apparaît que plus loin dans le fichier.
"""

import math
from collections import defaultdict
from collections.abc import Callable, Sequence
from dataclasses import dataclass, replace

from indicateurs import regles
from indicateurs.bascules import RegleBascule
from indicateurs.classeurs import (
    Brut,
    ClasseurRefuse,
    brut_affiche,
    controler_formules,
    est_blanc,
    feuille,
    ligne_en_tete,
    lignes_donnees,
    lire_en_tete,
    ouvrir,
    texte,
    valeurs,
)
from indicateurs.masquage import Masqueur
from indicateurs.modele import (
    CompteBascule,
    CompteursLecture,
    ErreurBloquante,
    LigneFaits,
    ParentNonClasse,
)

ONGLET = "Sciforma"
ANNEE, MOIS = "ANNEE", "MOIS"
OBJET_COUT, POLE = "OBJET DE COÛT", "Pôle Ogur"
ACTIVITE, PARENT = "Activité", "Parent"
ID, NOM = "ID", "Nom"
JH_INTERNE, JH_AT = "Nb JH interne", "Nb JH AT"
COLONNES = (ANNEE, MOIS, OBJET_COUT, POLE, ACTIVITE, PARENT, ID, NOM, JH_INTERNE, JH_AT)
"""Colonnes lues, et seulement celles-ci (SPEC-0001, section 3)."""
OBLIGATOIRES = (ID, NOM, ACTIVITE, PARENT)

ANNEE_MIN, ANNEE_MAX = 1000, 9999
"""Bornes de `ANNEE` : l'année-mois s'écrit `AAAA-MM`, sur quatre chiffres exactement. Cette largeur fixe
garantit que la comparaison lexicographique des `annee_mois` (textes) suit l'ordre chronologique : elle est
utilisée par `calculs.dernier_mois`, par les bornes de saisie de `controles.controler_indicateurs` et par
l'avertissement de date de `generation` (menace M-14)."""
_CHIFFRES_MAX = 18
"""Longueur maximale d'un texte de chiffres converti en entier : bien au-delà des bornes utiles, et loin de
la limite de conversion de Python (4 300 chiffres), qui lèverait une exception (menace M-5)."""


@dataclass(frozen=True)
class LigneBrute:
    numero: int
    cellules: dict[str, Brut]


@dataclass(frozen=True)
class LectureCharges:
    """Ce que produit la lecture du fichier de charges, avant les contrôles de cohérence."""

    table: list[LigneFaits]
    compteurs: CompteursLecture
    bascules: list[CompteBascule]
    masqueur: Masqueur


def _entier(brute: Brut) -> int | None:
    """Entier stocké en nombre à valeur entière ou en texte de chiffres ; sinon None."""
    if isinstance(brute, bool):
        return None
    if isinstance(brute, int):
        return brute
    if isinstance(brute, float):
        return int(brute) if brute.is_integer() else None
    if isinstance(brute, str):
        nettoye = brute.strip()
        if (
            not (nettoye.isascii() and nettoye.isdigit())
            or len(nettoye) > _CHIFFRES_MAX
        ):
            return None
        return int(nettoye)
    return None


def _nombre(brute: Brut) -> float | None:
    """Nombre fini stocké tel quel (négatif compris) ; un texte n'est pas un nombre (SPEC-0001, section 3).

    `inf` et `nan` ne sont pas des nombres de jours : ils faussent tous les totaux et contrôles.
    """
    if isinstance(brute, bool) or not isinstance(brute, int | float):
        return None
    try:
        nombre = float(brute)
    except OverflowError:  # entier trop grand pour un flottant
        return None
    return nombre if math.isfinite(nombre) else None


class _Convertisseur:
    def __init__(self, fichier: str, masqueur: Masqueur) -> None:
        self.fichier = fichier
        self.masqueur = masqueur

    def erreur(
        self, ligne: LigneBrute, colonne: str, motif: str, brute: Brut
    ) -> ErreurBloquante:
        cite = self.masqueur.masquer(brut_affiche(brute))
        return ErreurBloquante(
            f"{self.fichier}, ligne {ligne.numero}, colonne « {colonne} » : {motif} "
            f"(valeur brute : « {cite} »)."
        )

    def entier(self, ligne: LigneBrute, colonne: str, mini: int, maxi: int) -> int:
        brute = ligne.cellules[colonne]
        entier = _entier(brute)
        if entier is None or not mini <= entier <= maxi:
            raise self.erreur(
                ligne, colonne, f"entier de {mini} à {maxi} attendu", brute
            )
        return entier

    def nombre(self, ligne: LigneBrute, colonne: str) -> float:
        brute = ligne.cellules[colonne]
        nombre = _nombre(brute)
        if nombre is None:
            raise self.erreur(ligne, colonne, "nombre attendu", brute)
        return nombre

    def obligatoire(self, ligne: LigneBrute, colonne: str) -> str:
        valeur_texte = texte(ligne.cellules[colonne])
        if not valeur_texte:
            raise ErreurBloquante(
                f"{self.fichier}, ligne {ligne.numero}, colonne « {colonne} » : valeur obligatoire "
                "vide."
            )
        return valeur_texte


@dataclass(frozen=True)
class _Lignes:
    lues: int
    vides: int
    non_vides: list[LigneBrute]
    manquantes: list[str]
    """Colonnes attendues absentes de l'en-tête (`ID` et `Nom` exceptées : leur absence arrête avant)."""
    presentes: list[str]
    """En-têtes présents, non masqués : à ne citer qu'à travers le masqueur (CA-65)."""


def _lire_lignes(contenu: bytes) -> _Lignes:
    """Lignes de données lues, lignes vides et lignes non vides (colonnes lues présentes seulement).

    Lues et vides sont deux dénombrements indépendants (lignes parcourues, lignes écartées comme vides) :
    le contrôle « lignes table = lues − vides − Générique » (SPEC-0001 CA-41) ne se réduit pas à une
    identité.

    Les noms des collaborateurs ne sont pas encore connus : tout refus émis ici est neutre
    (ClasseurRefuse, SPEC-0001 section 7, CA-8, CA-9, CA-68), sans nom d'onglet ni d'en-tête réel. Une
    colonne manquante autre que `ID` et `Nom` n'arrête pas ici : les lignes sont lues pour connaître les
    noms, et le message, qui cite les colonnes présentes masquées, est émis par `lire_charges` (CA-65).
    """
    classeur = ouvrir(contenu)
    onglet = feuille(classeur, ONGLET)
    if onglet is None:
        raise ClasseurRefuse(f"onglet attendu « {ONGLET} » absent ; classeur non lu.")
    en_tete, manquantes = lire_en_tete(ligne_en_tete(onglet), COLONNES)
    if ID in manquantes or NOM in manquantes:
        raise ClasseurRefuse(
            f"onglet « {ONGLET} » : colonne(s) attendue(s) manquante(s) : {', '.join(manquantes)}."
        )
    lues = 0
    vides = 0
    non_vides: list[LigneBrute] = []
    for numero, ligne in enumerate(lignes_donnees(onglet, en_tete), start=2):
        lues += 1
        controler_formules(ligne, numero, en_tete)
        # Une ligne est vide quand toutes ses cellules **lues** sont vides ou blanches : les colonnes non
        # lues ne sont pas examinées (CA-7 : une colonne en trop remplie ne rend pas une ligne non vide).
        cellules = valeurs(ligne, en_tete)
        if all(est_blanc(v) for v in cellules.values()):
            vides += 1
            continue
        non_vides.append(LigneBrute(numero, cellules))
    return _Lignes(lues, vides, non_vides, manquantes, en_tete.presentes)


def _appliquer_bascule(
    pole: str, identifiant: str, regles_bascule: Sequence[RegleBascule]
) -> tuple[str, int | None]:
    """Pôle après bascule et rang de la règle appliquée (la première applicable, une seule)."""
    for regle in regles_bascule:
        if pole == regle.pole_depart and identifiant in regle.identifiants:
            return regle.pole_arrivee, regle.rang
    return pole, None


def _ligne_faits(ligne: LigneBrute, conv: _Convertisseur) -> tuple[LigneFaits, bool]:
    """Ligne classée (pôle avant bascule) et indicateur « Générique »."""
    annee = conv.entier(ligne, ANNEE, ANNEE_MIN, ANNEE_MAX)
    mois = conv.entier(ligne, MOIS, 1, 12)
    identifiant = conv.obligatoire(ligne, ID)
    nom = conv.obligatoire(ligne, NOM)
    activite = conv.obligatoire(ligne, ACTIVITE)
    parent = conv.obligatoire(ligne, PARENT)
    jh_interne = conv.nombre(ligne, JH_INTERNE)
    jh_at = conv.nombre(ligne, JH_AT)
    objet_cout = texte(ligne.cellules[OBJET_COUT])
    classe = regles.classification(objet_cout)
    code = regles.code_projet(activite)
    groupe = regles.groupe_activite(parent)
    faits = LigneFaits(
        annee_mois=f"{annee:04d}-{mois:02d}",
        id_collaborateur=identifiant,
        nom=nom,
        est_prestataire=regles.est_prestataire(nom),
        pole=texte(ligne.cellules[POLE]),
        parent=parent,
        cdv=regles.cdv(parent),
        groupe_activite=groupe,
        categorie=regles.categorie(groupe, code),
        activite=activite,
        objet_cout=objet_cout,
        classification=classe,
        poste_obc=regles.poste_obc(classe, objet_cout),
        socle=regles.est_socle(activite),
        code_projet=code,
        cle_projet=regles.cle_projet(activite),
        etude=regles.etude(activite),
        jh_interne=jh_interne,
        jh_at=jh_at,
    )
    return faits, regles.est_generique(nom)


def lire_charges(
    fichier: str,
    contenu: bytes,
    regles_bascule: Sequence[RegleBascule],
    avertir: Callable[[str], None],
) -> LectureCharges:
    """Table de faits et compteurs de lecture du fichier de charges (contrôles non compris).

    `fichier` est le nom du fichier retenu : il n'est cité, masqué, qu'une fois les noms connus (CA-66).
    Les refus émis avant sont des ClasseurRefuse neutres, que l'appelant préfixe du rôle de la source.
    """
    lecture = _lire_lignes(contenu)
    non_vides = lecture.non_vides
    masqueur = Masqueur(
        noms=(texte(b.cellules[NOM]) for b in non_vides),
        identifiants=(texte(b.cellules[ID]) for b in non_vides),
    )
    designation = masqueur.masquer(fichier)
    if lecture.manquantes:
        presentes = ", ".join(masqueur.masquer(c) for c in lecture.presentes)
        raise ErreurBloquante(
            f"{designation}, onglet « {ONGLET} » : colonne(s) manquante(s) : "
            f"{', '.join(lecture.manquantes)} ; colonnes présentes : {presentes or '(aucune)'}."
        )
    conv = _Convertisseur(designation, masqueur)
    table: list[LigneFaits] = []
    reclassees: dict[int, int] = defaultdict(int)
    lignes_generique = 0
    jh_lu = [0.0, 0.0]
    jh_generique = [0.0, 0.0]
    for ligne in non_vides:
        faits, generique = _ligne_faits(ligne, conv)
        jh_lu[0] += faits.jh_interne
        jh_lu[1] += faits.jh_at
        if generique:  # Règle 1 : exclusion « Générique », avant les bascules.
            lignes_generique += 1
            jh_generique[0] += faits.jh_interne
            jh_generique[1] += faits.jh_at
            continue
        pole, rang = _appliquer_bascule(
            faits.pole, faits.id_collaborateur, regles_bascule
        )
        if rang is not None:
            reclassees[rang] += 1
            faits = replace(faits, pole=pole)
        table.append(faits)

    presents = {f.id_collaborateur for f in table}
    for regle in regles_bascule:
        absents = len(regle.identifiants - presents)
        if absents:
            avertir(
                f"Table des bascules, règle {regle.rang} : {absents} identifiant(s) visé(s) "
                "absent(s) des données (non cités)."
            )
    compteurs = CompteursLecture(
        lignes_lues=lecture.lues,
        lignes_vides=lecture.vides,
        lignes_generique=lignes_generique,
        jh_interne_lu=jh_lu[0],
        jh_at_lu=jh_lu[1],
        jh_interne_generique=jh_generique[0],
        jh_at_generique=jh_generique[1],
    )
    comptes = [
        CompteBascule(r.rang, r.pole_depart, r.pole_arrivee, reclassees[r.rang])
        for r in regles_bascule
    ]
    return LectureCharges(table, compteurs, comptes, masqueur)


def parents_non_classes(
    table: Sequence[LigneFaits], masqueur: Masqueur
) -> list[ParentNonClasse]:
    """`Parent` sans groupe, avec leurs lignes et JH, par JH décroissant ; libellés masqués."""
    comptes: dict[str, list[float]] = defaultdict(lambda: [0, 0.0])
    for faits in table:
        if faits.groupe_activite == "":
            compte = comptes[faits.parent]
            compte[0] += 1
            compte[1] += faits.jh_interne + faits.jh_at
    tries = sorted(comptes.items(), key=lambda e: (-e[1][1], e[0]))
    return [
        ParentNonClasse(masqueur.masquer(parent), int(n), jh)
        for parent, (n, jh) in tries
    ]
