"""SRV-003 — Lire le budget OBC (SPEC-0001, section 5)."""

import math
import re
from collections.abc import Callable

from openpyxl.worksheet.worksheet import Worksheet

from indicateurs.classeurs import (
    Brut,
    brut_affiche,
    controler_formules,
    est_blanc,
    ligne_en_tete,
    lignes_donnees,
    lire_en_tete,
    ouvrir,
    texte,
    valeurs,
)
from indicateurs.masquage import Masqueur, nombre
from indicateurs.modele import ErreurBloquante, LigneBudget

OBJET_COUT, JH_INT, JH_EXT = "Objet de Coût", "JH INT", "JH EXT"
COLONNES = (OBJET_COUT, JH_INT, JH_EXT)
TOLERANCE_TOTAL = 1.0
"""Écart toléré entre la ligne de total du fichier et la somme recalculée (« à l'unité près »)."""

# `NNN JH` : milliers séparés par une espace, une espace insécable ou une espace fine insécable ;
# décimale éventuelle après une virgule ou un point ; `JH` en casse indifférente.
_MONTANT = re.compile(
    r"(?P<entier>\d{1,3}(?:[   ]\d{3})+|\d+)(?:[.,](?P<decimales>\d+))?\s*jh",
    re.IGNORECASE,
)


def _montant(brute: Brut) -> float | None:
    """Montant fini en JH, 0 pour une cellule vide, None si la valeur n'est pas reconnue.

    `inf` et `nan` (stockés tels quels, ou issus d'un texte de chiffres trop long) ne sont pas reconnus.
    """
    if est_blanc(brute):
        return 0.0
    montant: float | None = None
    if isinstance(brute, bool):
        return None
    if isinstance(brute, int | float):
        try:
            montant = float(brute)
        except OverflowError:  # entier trop grand pour un flottant
            return None
    elif isinstance(brute, str):
        trouve = _MONTANT.fullmatch(brute.strip())
        if trouve:
            entier = re.sub(r"\D", "", trouve.group("entier"))
            montant = float(f"{entier}.{trouve.group('decimales') or '0'}")
    return montant if montant is not None and math.isfinite(montant) else None


def lire_budget(
    fichier: str,
    contenu: bytes,
    masqueur: Masqueur,
    avertir: Callable[[str], None],
) -> list[LigneBudget]:
    """Budget interne, AT et total par objet de coût ; la ligne de total n'est qu'un contrôle.

    Le nom du fichier et les en-têtes cités dans un message passent par le masqueur, comme les valeurs
    (menace M-3, SPEC-0001 CA-64, CA-66). Les refus d'archive, de format, de dimensions et de formules
    sont des ClasseurRefuse neutres, que l'appelant préfixe du rôle de la source (CA-68).
    """
    fichier = masqueur.masquer(fichier)
    classeur = ouvrir(contenu)
    if len(classeur.sheetnames) != 1:
        raise ErreurBloquante(
            f"{fichier} : le budget OBC doit avoir exactement un onglet ; il en a "
            f"{len(classeur.sheetnames)}."
        )
    onglet = classeur.worksheets[0]
    if not isinstance(onglet, Worksheet):
        raise ErreurBloquante(
            f"{fichier} : l'onglet unique n'est pas une feuille de calcul."
        )
    en_tete, manquantes = lire_en_tete(ligne_en_tete(onglet), COLONNES)
    if manquantes:
        presentes = ", ".join(masqueur.masquer(c) for c in en_tete.presentes)
        raise ErreurBloquante(
            f"{fichier} : colonne(s) manquante(s) : {', '.join(manquantes)} ; colonnes présentes : "
            f"{presentes or '(aucune)'}."
        )
    budget: dict[str, LigneBudget] = {}
    totaux_annonces: list[float] = []
    for numero, ligne in enumerate(lignes_donnees(onglet, en_tete), start=2):
        controler_formules(ligne, numero, en_tete)
        cellules = valeurs(ligne, en_tete)
        if all(est_blanc(v) for v in cellules.values()):
            continue
        objet = texte(cellules[OBJET_COUT])
        montants: list[float] = []
        for colonne in (JH_INT, JH_EXT):
            montant = _montant(cellules[colonne])
            if montant is None:
                designation = (
                    f"objet de coût « {masqueur.masquer(objet)} »"
                    if objet
                    else "ligne de total"
                )
                raise ErreurBloquante(
                    f"{fichier}, ligne {numero}, {designation}, colonne « {colonne} » : montant "
                    f"non reconnu « {masqueur.masquer(brut_affiche(cellules[colonne]))} »."
                )
            montants.append(montant)
        interne, at = montants
        if not objet:
            totaux_annonces.append(interne + at)
            continue
        if objet in budget:
            raise ErreurBloquante(
                f"{fichier}, ligne {numero} : l'objet de coût « {masqueur.masquer(objet)} » figure "
                "plusieurs fois."
            )
        budget[objet] = LigneBudget(objet, interne, at, interne + at)

    recalcule = sum(b.budget_total for b in budget.values())
    for annonce in totaux_annonces:
        if abs(annonce - recalcule) > TOLERANCE_TOTAL:
            avertir(
                f"{fichier} : la ligne de total annonce {nombre(annonce)} JH, la somme des objets "
                f"de coût vaut {nombre(recalcule)} JH ; la somme recalculée est retenue."
            )
    return list(budget.values())
