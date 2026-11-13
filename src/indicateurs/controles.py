"""Contrôles de cohérence bloquants (SPEC-0001 section 6, SPEC-0002 section 5).

Chaque écart lève ErreurBloquante avec un message qui donne les valeurs comparées.
"""

from collections.abc import Sequence

from indicateurs.masquage import nombre
from indicateurs.modele import (
    CompteursLecture,
    ErreurBloquante,
    Indicateurs,
    LigneFaits,
)
from indicateurs.regles import (
    CATEGORIE_PROJETS,
    CATEGORIES,
    GROUPE_CDV,
    GROUPES_ACTIVITE,
)

TOLERANCE_JH = 0.005

GROUPES_CONNUS = frozenset({g for g, _ in GROUPES_ACTIVITE} | {GROUPE_CDV, ""})
"""Les 14 groupes et le « Non classé » (`""`) : une autre valeur n'entre dans aucun total de groupe."""


def _ecart(a: float, b: float) -> bool:
    return abs(a - b) > TOLERANCE_JH


def controler_table(table: Sequence[LigneFaits], compteurs: CompteursLecture) -> None:
    """Totaux JH, nombre de lignes, groupes et catégories (SPEC-0001, section 6)."""
    interne = sum(f.jh_interne for f in table)
    at = sum(f.jh_at for f in table)
    attendus = (
        ("interne", interne, compteurs.jh_interne_lu - compteurs.jh_interne_generique),
        ("AT", at, compteurs.jh_at_lu - compteurs.jh_at_generique),
    )
    for libelle, obtenu, attendu in attendus:
        if _ecart(obtenu, attendu):
            raise ErreurBloquante(
                f"Contrôle des totaux : JH {libelle} de la table {nombre(obtenu)}, JH {libelle} lus "
                f"moins « Générique » {nombre(attendu)}."
            )

    lignes_attendues = (
        compteurs.lignes_lues - compteurs.lignes_vides - compteurs.lignes_generique
    )
    if len(table) != lignes_attendues:
        raise ErreurBloquante(
            f"Contrôle du nombre de lignes : {len(table)} lignes dans la table, "
            f"{lignes_attendues} attendues (lues − vides − « Générique »)."
        )

    total = interne + at
    groupes = sum(
        f.jh_interne + f.jh_at for f in table if f.groupe_activite in GROUPES_CONNUS
    )
    if _ecart(groupes, total):
        raise ErreurBloquante(
            f"Contrôle des groupes : somme des groupes et du « Non classé » {nombre(groupes)} JH, "
            f"total de la table {nombre(total)} JH."
        )

    dans_categories = [f for f in table if f.categorie in CATEGORIES]
    jh_categories = sum(f.jh_interne + f.jh_at for f in dans_categories)
    if len(dans_categories) != len(table) or _ecart(jh_categories, total):
        raise ErreurBloquante(
            f"Contrôle des catégories : {len(dans_categories)} lignes et "
            f"{nombre(jh_categories)} JH dans les trois catégories, {len(table)} lignes et "
            f"{nombre(total)} JH dans la table."
        )


def controler_indicateurs(
    table: Sequence[LigneFaits], indicateurs: Indicateurs
) -> None:
    """Lignes projet contre la table, bornes des saisies, liste planif (SPEC-0002, section 5)."""
    projets = [f for f in table if f.categorie == CATEGORIE_PROJETS]
    sommes = (
        (
            "interne",
            sum(
                i for p in indicateurs.lignes_projet for i, _ in p.jh_par_mois.values()
            ),
            sum(f.jh_interne for f in projets),
        ),
        (
            "AT",
            sum(
                a for p in indicateurs.lignes_projet for _, a in p.jh_par_mois.values()
            ),
            sum(f.jh_at for f in projets),
        ),
    )
    for libelle, lignes_projet, categorie in sommes:
        if _ecart(lignes_projet, categorie):
            raise ErreurBloquante(
                f"Contrôle des lignes projet : JH {libelle} des lignes projet "
                f"{nombre(lignes_projet)}, JH {libelle} des lignes de catégorie « Projets » "
                f"{nombre(categorie)}."
            )

    for projet in indicateurs.lignes_projet:
        if not projet.derniere_saisie:
            continue
        if not (
            projet.premiere_saisie <= projet.derniere_saisie <= indicateurs.dernier_mois
        ):
            raise ErreurBloquante(
                f"Contrôle des lignes projet : première saisie {projet.premiere_saisie}, dernière "
                f"saisie {projet.derniere_saisie}, dernier mois des données "
                f"{indicateurs.dernier_mois} ; l'ordre attendu n'est pas respecté."
            )

    planif = indicateurs.planif_sans_saisie
    if planif.nombre != len(planif.lignes):
        raise ErreurBloquante(
            f"Contrôle de la liste planif : {planif.nombre} lignes annoncées, "
            f"{len(planif.lignes)} lignes détaillées."
        )
