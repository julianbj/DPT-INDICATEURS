"""Génération : enchaîne SRV-001 à SRV-004 et les contrôles de cohérence (SPEC-0001, SPEC-0002)."""

from collections.abc import Callable
from datetime import datetime
from pathlib import Path

from indicateurs.bascules import lire_bascules
from indicateurs.budget import lire_budget
from indicateurs.calculs import (
    ALERTE_INACTIF,
    ALERTE_SANS_SAISIE,
    base_projection,
    dernier_mois,
    lignes_projet,
)
from indicateurs.charges import lire_charges, parents_non_classes
from indicateurs.classeurs import controler_archive
from indicateurs.controles import controler_indicateurs, controler_table
from indicateurs.modele import Indicateurs, Rapport, Resultat
from indicateurs.planif import lire_planif
from indicateurs.selection import selectionner


def generer(
    racine: Path,
    bascules: Path,
    *,
    maintenant: datetime,
    avertir: Callable[[str], None] | None = None,
) -> Resultat:
    """Lit les sources de `racine`, construit la table de faits, le budget OBC et les indicateurs.

    `maintenant` est l'heure d'exécution : l'horloge réelle n'est jamais lue ici. Les avertissements
    (déjà masqués) sont transmis à `avertir` au fil de l'eau, s'il est fourni, et toujours recopiés dans
    `Rapport.avertissements`. Lève ErreurBloquante à la première anomalie bloquante, sans résultat partiel.
    """
    if maintenant.tzinfo is None:
        maintenant = maintenant.astimezone()
    avertissements: list[str] = []

    def signaler(message: str) -> None:
        avertissements.append(message)
        if avertir is not None:
            avertir(message)

    # Chaque fichier est lu une seule fois : empreinte, contrôle d'archive et lecture du classeur portent
    # sur les mêmes octets (menaces M-4 et M-7).
    lues = selectionner(racine, maintenant, signaler)
    for lue in lues.values():
        controler_archive(lue.contenu, lue.retenue.chemin.name)
    sources = {cle: lue.retenue for cle, lue in lues.items()}
    table_bascules = lire_bascules(bascules)

    charges = lues["charges"]
    lecture = lire_charges(
        charges.retenue.chemin.name, charges.contenu, table_bascules.regles, signaler
    )
    table = lecture.table
    controler_table(table, lecture.compteurs)

    budget = lues["budget_obc"]
    budget_obc = lire_budget(
        budget.retenue.chemin.name, budget.contenu, lecture.masqueur, signaler
    )
    fichier_planif = lues["planif"]
    planif = lire_planif(
        fichier_planif.retenue.chemin.name,
        fichier_planif.contenu,
        lecture.masqueur,
        signaler,
    )

    dernier = dernier_mois(table)
    mois_export = f"{sources['charges'].date_modification:%Y-%m}"
    if dernier and dernier > mois_export:
        signaler(
            f"Le dernier mois des données ({dernier}) est postérieur au mois de modification du "
            f"fichier de charges ({mois_export}) : une année erronée est possible."
        )
    projets = lignes_projet(table, dernier) if dernier else []
    indicateurs = Indicateurs(
        dernier_mois=dernier,
        lignes_projet=projets,
        planif_sans_saisie=planif.planif,
        base_projection_obc=base_projection(dernier),
    )
    controler_indicateurs(table, indicateurs)

    compteurs = lecture.compteurs
    rapport = Rapport(
        sources=sources,
        sha256_bascules=table_bascules.sha256,
        lignes_lues=compteurs.lignes_lues,
        lignes_vides=compteurs.lignes_vides,
        lignes_generique=compteurs.lignes_generique,
        lignes_table=len(table),
        jh_interne_generique=compteurs.jh_interne_generique,
        jh_at_generique=compteurs.jh_at_generique,
        jh_interne_total=sum(f.jh_interne for f in table),
        jh_at_total=sum(f.jh_at for f in table),
        bascules=lecture.bascules,
        parents_non_classes=parents_non_classes(table, lecture.masqueur),
        premier_mois=min((f.annee_mois for f in table), default=""),
        dernier_mois=dernier,
        collaborateurs_distincts=len({f.id_collaborateur for f in table}),
        lignes_projet=len(projets),
        lignes_sans_saisie=sum(p.alerte == ALERTE_SANS_SAISIE for p in projets),
        lignes_inactif=sum(p.alerte == ALERTE_INACTIF for p in projets),
        lignes_planif_sans_saisie=planif.planif.nombre,
        feuilles_non_convertibles=planif.feuilles_non_convertibles,
        lignes_avec_classification=sum(bool(f.classification) for f in table),
        lignes_avec_socle=sum(f.socle for f in table),
        lignes_avec_code_projet=sum(bool(f.code_projet) for f in table),
        lignes_avec_etude=sum(bool(f.etude) for f in table),
        avertissements=avertissements,
    )
    return Resultat(table, budget_obc, indicateurs, rapport)
