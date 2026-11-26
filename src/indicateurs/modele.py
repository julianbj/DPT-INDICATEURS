"""Modèle de données de la génération : table de faits, budget OBC, indicateurs et rapport.

Contrats : SPEC-0001 et SPEC-0002, section « Interfaces et données » ; services SRV-001 à SRV-005
(docs/capacites/sources-et-table-de-faits.md). Un texte « vide » vaut `""`, jamais `None`.
"""

from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path


class ErreurBloquante(Exception):
    """Anomalie qui arrête la génération ; `str(exc)` est le message affiché, sans nom ni identifiant."""


@dataclass(frozen=True)
class LigneFaits:
    """Une saisie retenue, déjà classée (SPEC-0001, « Table de faits »).

    Colonnes nominatives : `id_collaborateur` et `nom` (à retirer d'un bloc pour la version publique).
    """

    annee_mois: str
    id_collaborateur: str
    nom: str
    est_prestataire: bool
    pole: str
    parent: str
    cdv: int | None
    groupe_activite: str
    categorie: str
    activite: str
    objet_cout: str
    classification: str
    poste_obc: str
    socle: bool
    code_projet: str
    cle_projet: str
    etude: str
    jh_interne: float
    jh_at: float


@dataclass(frozen=True)
class LigneBudget:
    objet_cout: str
    budget_interne: float
    budget_at: float
    budget_total: float


@dataclass(frozen=True)
class LigneProjet:
    """Ligne projet (SPEC-0002, section 2) ; `jh_par_mois` : annee_mois → (jh_interne, jh_at)."""

    cle_projet: str
    code_projet: str
    jh_par_mois: dict[str, tuple[float, float]]
    premiere_saisie: str
    derniere_saisie: str
    alerte: str


@dataclass(frozen=True)
class LignePlanif:
    wbs: str
    libelle: str
    code: str
    objet_cout: str
    rattachement: str


@dataclass(frozen=True)
class PlanifSansSaisie:
    fichier_source: str
    nombre: int
    lignes: list[LignePlanif]


@dataclass(frozen=True)
class BaseProjection:
    annee_reference: int
    mois_ecoules: int
    mois_restants: int


@dataclass(frozen=True)
class Indicateurs:
    """Indicateurs indépendants des filtres (SPEC-0002, SRV-004)."""

    dernier_mois: str
    lignes_projet: list[LigneProjet]
    planif_sans_saisie: PlanifSansSaisie
    base_projection_obc: BaseProjection | None


@dataclass(frozen=True)
class SourceRetenue:
    """Fichier source retenu (SRV-001) ; `sha256` en hexadécimal minuscule."""

    chemin: Path
    date_modification: datetime
    sha256: str


@dataclass(frozen=True)
class CompteBascule:
    rang: int
    pole_depart: str
    pole_arrivee: str
    lignes_reclassees: int


@dataclass(frozen=True)
class ParentNonClasse:
    """`Parent` sans groupe d'activité ; `libelle` déjà masqué, `jh` = JH interne + JH AT."""

    libelle: str
    lignes: int
    jh: float


@dataclass(frozen=True)
class CompteursLecture:
    """Comptes de lecture du fichier de charges, comparés à la table par `controles.controler_table`.

    `lignes_lues` : lignes de données sous l'en-tête, vides et « Générique » comprises ;
    `jh_*_lu` : totaux des lignes non vides lues, « Générique » comprises.
    """

    lignes_lues: int
    lignes_vides: int
    lignes_generique: int
    jh_interne_lu: float
    jh_at_lu: float
    jh_interne_generique: float
    jh_at_generique: float


@dataclass(frozen=True)
class Rapport:
    """Contenu du rapport affiché par la commande (SPEC-0001 section 7, SPEC-0002 section 6).

    Les quatre comptes `lignes_avec_*` (SPEC-0001, fin de la section 4) et `avertissements` complètent
    l'interface fixée par les tests ; ils ont une valeur par défaut.
    """

    sources: dict[str, SourceRetenue]
    sha256_bascules: str
    lignes_lues: int
    lignes_vides: int
    lignes_generique: int
    lignes_table: int
    jh_interne_generique: float
    jh_at_generique: float
    jh_interne_total: float
    jh_at_total: float
    bascules: list[CompteBascule]
    parents_non_classes: list[ParentNonClasse]
    premier_mois: str
    dernier_mois: str
    collaborateurs_distincts: int
    lignes_projet: int
    lignes_sans_saisie: int
    lignes_inactif: int
    lignes_planif_sans_saisie: int
    feuilles_non_convertibles: int
    lignes_avec_classification: int = 0
    lignes_avec_socle: int = 0
    lignes_avec_code_projet: int = 0
    lignes_avec_etude: int = 0
    avertissements: list[str] = field(default_factory=list)
    """Avertissements non bloquants, déjà masqués, dans l'ordre où ils sont apparus."""
    fichiers_affiches: dict[str, str] = field(default_factory=dict)
    """Nom du fichier retenu de chaque source (clés de `sources`), tel qu'affiché par le rapport : passé
    par le masqueur (SPEC-0001 CA-66) ; `sources[cle].chemin` garde le nom réel."""


@dataclass(frozen=True)
class Resultat:
    table: list[LigneFaits]
    budget_obc: list[LigneBudget]
    indicateurs: Indicateurs
    rapport: Rapport
