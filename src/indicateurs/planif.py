"""Liste planif « sans aucune saisie » (SPEC-0002, section 3), partie de SRV-004."""

import math
import re
from collections.abc import Callable
from dataclasses import dataclass

from indicateurs.classeurs import (
    Brut,
    brut_affiche,
    controler_formules,
    feuille,
    ligne_en_tete,
    lignes_donnees,
    lire_en_tete,
    ouvrir,
    texte,
    valeurs,
)
from indicateurs.masquage import Masqueur
from indicateurs.modele import ErreurBloquante, LignePlanif, PlanifSansSaisie

ONGLET = "Sciforma"
WBS, NOM, CODE, OBJET_COUT, CHARGE = (
    "WBS",
    "Nom",
    "REF.Texte_OPC",
    "REF.Objet_de_cout",
    "Charge finale",
)
COLONNES = (WBS, NOM, CODE, OBJET_COUT, CHARGE)

# Repli de la charge finale en texte : `12,50j` (virgule décimale, suffixe `j` facultatif).
_CHARGE_TEXTE = re.compile(
    r"(?P<entier>-?\d+)(?:,(?P<decimales>\d+))?\s*j?", re.IGNORECASE
)


@dataclass(frozen=True)
class LecturePlanif:
    planif: PlanifSansSaisie
    feuilles_non_convertibles: int


def _charge(brute: Brut) -> float | None:
    """Charge finale en jours ; None si non convertible (vide, tiret, texte libre, `inf`, `nan` : jamais 0)."""
    charge: float | None = None
    if isinstance(brute, bool):
        return None
    if isinstance(brute, int | float):
        try:
            charge = float(brute)
        except OverflowError:  # entier trop grand pour un flottant
            return None
    elif isinstance(brute, str):
        trouve = _CHARGE_TEXTE.fullmatch(brute.strip())
        if trouve:
            charge = float(
                f"{trouve.group('entier')}.{trouve.group('decimales') or '0'}"
            )
    return charge if charge is not None and math.isfinite(charge) else None


def lire_planif(
    fichier: str,
    contenu: bytes,
    masqueur: Masqueur,
    avertir: Callable[[str], None],
) -> LecturePlanif:
    """Feuilles du planif dont la charge finale, arrondie à 2 décimales, vaut 0.

    Tout texte du fichier cité dans un message (noms d'onglets, en-têtes, WBS, libellés, valeurs) passe
    par le masqueur (menaces M-3 et M-13), comme le nom du fichier (SPEC-0001 CA-66). Les refus d'archive,
    de format, de dimensions et de formules sont des ClasseurRefuse neutres, que l'appelant préfixe du rôle
    de la source (SPEC-0001 CA-68). `fichier_source` reste le nom réel du fichier (donnée embarquée).
    """
    source = fichier
    fichier = masqueur.masquer(fichier)
    classeur = ouvrir(contenu)
    onglet = feuille(classeur, ONGLET)
    if onglet is None:
        onglets = ", ".join(masqueur.masquer(o) for o in classeur.sheetnames)
        raise ErreurBloquante(
            f"{fichier} : onglet « {ONGLET} » absent ; onglets présents : "
            f"{onglets or '(aucun)'}."
        )
    en_tete, manquantes = lire_en_tete(ligne_en_tete(onglet), COLONNES)
    if manquantes:
        presentes = ", ".join(masqueur.masquer(c) for c in en_tete.presentes)
        raise ErreurBloquante(
            f"{fichier}, onglet « {ONGLET} » : colonne(s) manquante(s) : {', '.join(manquantes)} ; "
            f"colonnes présentes : {presentes or '(aucune)'}."
        )

    groupes: dict[str, str] = {}
    feuilles: list[tuple[str, dict[str, Brut]]] = []
    for numero, ligne in enumerate(lignes_donnees(onglet, en_tete), start=2):
        controler_formules(ligne, numero, en_tete)
        cellules = valeurs(ligne, en_tete)
        brut_wbs = cellules[WBS]
        if isinstance(brut_wbs, int | float) and not isinstance(brut_wbs, bool):
            raise ErreurBloquante(
                f"{fichier}, ligne {numero} : WBS « {brut_wbs} » stocké en nombre ; il doit être "
                "stocké en texte (1.10 deviendrait 1.1)."
            )
        wbs = texte(brut_wbs)
        if not wbs:
            continue  # Ligne racine (ou vide) : ignorée.
        points = wbs.count(".")
        if points >= 2:
            raise ErreurBloquante(
                f"{fichier}, ligne {numero} : WBS « {masqueur.masquer(wbs)} » à deux points ou "
                "plus ; seuls les groupes (1) et les feuilles (1.3) sont attendus."
            )
        if points == 0:
            groupes.setdefault(wbs, texte(cellules[NOM]))
        else:
            feuilles.append((wbs, cellules))

    retenues: list[LignePlanif] = []
    non_convertibles = 0
    for wbs, cellules in feuilles:
        libelle = texte(cellules[NOM])
        charge = _charge(cellules[CHARGE])
        if charge is None:
            non_convertibles += 1
            avertir(
                f"{fichier} : feuille {masqueur.masquer(wbs)} « {masqueur.masquer(libelle)} » : "
                f"charge finale non convertible "
                f"« {masqueur.masquer(brut_affiche(cellules[CHARGE]))} » ; écartée de la liste "
                "« sans aucune saisie »."
            )
            continue
        if round(charge, 2) != 0:
            continue
        ligne_planif = LignePlanif(
            wbs=wbs,
            libelle=libelle,
            code=texte(cellules[CODE]),
            objet_cout=texte(cellules[OBJET_COUT]),
            rattachement=groupes.get(wbs.split(".", 1)[0], ""),
        )
        if masqueur.contient_un_nom(ligne_planif.libelle) or masqueur.contient_un_nom(
            ligne_planif.rattachement
        ):
            avertir(
                f"{fichier} : la ligne {masqueur.masquer(wbs)} de la liste « sans aucune saisie » a "
                "un libellé ou un rattachement qui semble citer un collaborateur."
            )
        retenues.append(ligne_planif)
    return LecturePlanif(
        PlanifSansSaisie(fichier_source=source, nombre=len(retenues), lignes=retenues),
        non_convertibles,
    )
