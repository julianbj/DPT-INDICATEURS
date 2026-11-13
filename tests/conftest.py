"""Tests d'acceptation de SPEC-0001 et SPEC-0002 : interface publique attendue du paquet `indicateurs`.

Ces tests ont été écrits depuis les specs, avant le code. L'interface ci-dessous est celle que les tests
appellent : à implémenter telle quelle (SRV-001 à SRV-005, docs/capacites/sources-et-table-de-faits.md).

Convention : un texte « vide » vaut `""` (jamais `None`) ; seuls `LigneFaits.cdv` et
`Indicateurs.base_projection_obc` utilisent `None`. Les JH sont des `float`, sans arrondi.

`indicateurs.modele` — dataclasses (construites par mot-clé, comparables par égalité)
    ErreurBloquante(Exception)        anomalie bloquante ; `str(exc)` est le message affiché.
    LigneFaits                        exactement 19 champs, noms de SPEC-0001 « Interfaces et données » :
        annee_mois: str, id_collaborateur: str, nom: str, est_prestataire: bool, pole: str, parent: str,
        cdv: int | None, groupe_activite: str, categorie: str, activite: str, objet_cout: str,
        classification: str, poste_obc: str, socle: bool, code_projet: str, cle_projet: str, etude: str,
        jh_interne: float, jh_at: float
    LigneBudget(objet_cout: str, budget_interne: float, budget_at: float, budget_total: float)
    LigneProjet(cle_projet: str, code_projet: str, jh_par_mois: dict[str, tuple[float, float]],
                premiere_saisie: str, derniere_saisie: str, alerte: str)    alerte ∈ {"", "sans saisie", "inactif"}
        jh_par_mois : annee_mois → (jh_interne, jh_at), pour chaque mois où la ligne projet a une ligne de table.
    LignePlanif(wbs: str, libelle: str, code: str, objet_cout: str, rattachement: str)
    PlanifSansSaisie(fichier_source: str, nombre: int, lignes: list[LignePlanif])    fichier_source : nom du fichier
    BaseProjection(annee_reference: int, mois_ecoules: int, mois_restants: int)
    Indicateurs(dernier_mois: str, lignes_projet: list[LigneProjet], planif_sans_saisie: PlanifSansSaisie,
                base_projection_obc: BaseProjection | None)
    SourceRetenue(chemin: Path, date_modification: datetime, sha256: str)    sha256 en hexadécimal minuscule
    CompteBascule(rang: int, pole_depart: str, pole_arrivee: str, lignes_reclassees: int)
    ParentNonClasse(libelle: str, lignes: int, jh: float)     jh = JH interne + JH AT ; libellé déjà masqué
    CompteursLecture(lignes_lues: int, lignes_vides: int, lignes_generique: int, jh_interne_lu: float,
                     jh_at_lu: float, jh_interne_generique: float, jh_at_generique: float)
        lignes_lues : lignes de données sous l'en-tête, vides et « Générique » comprises ;
        jh_*_lu : totaux des lignes non vides lues, « Générique » comprises.
    Rapport — contenu du rapport, que la commande affiche sur la sortie standard :
        sources: dict[str, SourceRetenue]       clés "charges", "planif", "budget_obc"
        sha256_bascules: str
        lignes_lues, lignes_vides, lignes_generique, lignes_table: int
        jh_interne_generique, jh_at_generique, jh_interne_total, jh_at_total: float   (totaux de la table)
        bascules: list[CompteBascule]           dans l'ordre des règles
        parents_non_classes: list[ParentNonClasse]   par JH décroissant
        premier_mois, dernier_mois: str          "" si la table est vide
        collaborateurs_distincts: int           au sens de l'ID
        lignes_projet, lignes_sans_saisie, lignes_inactif, lignes_planif_sans_saisie,
        feuilles_non_convertibles: int          (SPEC-0002, section 6)
    Resultat(table: list[LigneFaits], budget_obc: list[LigneBudget], indicateurs: Indicateurs, rapport: Rapport)

`indicateurs.regles` — règles pures de SPEC-0001, section 4 (le repli est celui de la spec)
    GROUPES_ACTIVITE: Sequence[tuple[str, Sequence[str]]]    les 13 groupes à préfixes (CDV : règle 8)
    classification(objet_cout: str) -> str
    est_socle(activite: str) -> bool
    code_projet(activite: str) -> str
    cle_projet(activite: str) -> str
    etude(activite: str) -> str
    cdv(parent: str) -> int | None
    groupe_activite(parent: str, groupes: Sequence[tuple[str, Sequence[str]]] = GROUPES_ACTIVITE) -> str
    est_prestataire(nom: str) -> bool

`indicateurs.controles` — contrôles de cohérence bloquants (lèvent ErreurBloquante, message avec les valeurs)
    controler_table(table: Sequence[LigneFaits], compteurs: CompteursLecture) -> None    SPEC-0001, section 6
        Groupes : somme des 14 groupes (dont "CDV") et du « Non classé » ("") ; une valeur hors de cette liste
        n'entre dans aucun d'eux. Catégories : idem avec les trois catégories.
    controler_indicateurs(table: Sequence[LigneFaits], indicateurs: Indicateurs) -> None  SPEC-0002, section 5

`indicateurs.generation`
    generer(racine: Path, bascules: Path, *, maintenant: datetime) -> Resultat
        racine contient `import_charges/`, `import_planif/`, `import_OBC/` ; `bascules` est le TOML des
        bascules ; `maintenant` est l'heure d'exécution (aucune lecture de l'horloge réelle si elle est
        fournie). Lève ErreurBloquante à la première anomalie bloquante, sans résultat partiel.

`indicateurs.commande` (appelée par `python -m indicateurs`, tâche `mise run generer`)
    main(argv: Sequence[str] | None = None, *, maintenant: datetime | None = None) -> int
        argv : `--racine <dossier>` (défaut : dossier courant) et `--bascules <fichier>` (défaut :
        `<racine>/config/bascules_pole.toml`). `maintenant=None` : heure réelle.
        Rapport sur `sys.stdout`, avertissements et erreurs sur `sys.stderr` (résolus à l'appel, pas à
        l'import). Code 0 si tout passe, 1 sinon ; jamais de trace d'exécution Python ni de SystemExit.
        Dans le rapport, les dates sont écrites `AAAA-MM-JJ` (date locale), les mois `AAAA-MM`, les nombres
        avec un point ou une virgule décimale, sans séparateur de milliers.

Table des bascules (TOML, clés fixées ici et à reprendre dans `config/bascules_pole.exemple.toml`) :
    [[regle]]
    libelle = "…"                  # facultatif, jamais affiché
    pole_depart = "A.5.0.0"        # forme X.N.N.N
    pole_arrivee = "A.5.2.1"
    identifiants = ["abc_at_0001"] # liste non vide de textes, comparés exactement à l'ID
"""

from pathlib import Path

import pytest
from fabriques import Chemins, Jeu, construire


@pytest.fixture
def chemins(tmp_path: Path) -> Chemins:
    """Racine de sources cohérente (voir fabriques.saisies_coherentes) : aucune anomalie, aucun avertissement."""
    return construire(Jeu(), tmp_path / "sources")
