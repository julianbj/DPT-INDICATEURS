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

---------------------------------------------------------------------------------------------------------
SPEC-0003 et SPEC-0004 (SRV-006 à SRV-012, docs/capacites/restitution-des-indicateurs.md) : interface
attendue par les tests `test_spec_0003_*.py`, `test_spec_0004_*.py` et `tests/js/` (voir tests/js/README.md
pour la partie JS). Aides : `tests/fabriques_site.py`.

Commande (`indicateurs.commande.main`, mêmes conventions que ci-dessus)
    Option supplémentaire `--sortie <dossier>` : réservée aux tests (l'aide `--help` le dit : « réservée aux
    tests ») ; absente de la tâche `mise run generer`. Défaut : `<racine>/sortie`.
    Pages écrites, tout ou rien : `<sortie>/nominatif/Indicateurs_ARCH_<AAAA-MM>_NOMINATIF.html` et
    `<sortie>/public/Indicateurs_ARCH_<AAAA-MM>_PUBLIC.html` (`vide` à la place du mois si la table est vide).
    Liste d'exceptions du scan lue dans `<racine>/config/exceptions_antifuite.toml` (absente : liste vide) ;
    son unique clé est celle de `config/exceptions_antifuite.exemple.toml` ; rang d'entrée compté à partir de 1.
    Rapport (sortie standard) complété, pour chaque page, du chemin, de la taille en octets (entier sans
    séparateur) et de l'empreinte SHA-256 (hexadécimal minuscule) ; puis des traces de la liste d'exceptions
    (nombre d'entrées, SHA-256 du fichier, nombre de correspondances neutralisées, sur des lignes qui contiennent
    « exception »). Avertissement de taille (sortie d'erreur) : version et taille en octets, entier sans séparateur.

`indicateurs.livrables` — SRV-007 à SRV-010 ; constantes lues à l'appel (les tests les remplacent)
    DOSSIER_SITE: Path          sources du site : `src/indicateurs/site/` (gabarit.html, style.css, moteur.js,
                                affichage.js, vendor/ et vendor/versions.toml)
    SEUIL_TAILLE_OCTETS: int    10_000_000 (avertissement non bloquant au-delà)

`indicateurs.publique` — SRV-006 ; la génération l'appelle par attribut de module
(`publique.composer_publique(...)`), pour que les tests puissent la remplacer
    SEUIL_EFFECTIF = 3 ; AUTRES_POLES = "Autres pôles"
    (LignePublique et TablePublique sont des dataclasses figées : les tests les modifient par `replace`.)
    LignePublique   16 champs : annee_mois, pole (libellé public : code, "Autres pôles" ou ""), parent, cdv,
                    groupe_activite, categorie, activite, objet_cout, classification, poste_obc, socle,
                    code_projet, cle_projet, etude, jh_interne, jh_at
    TablePublique(lignes: list[LignePublique], effectifs: dict[tuple[str | None, str | None], int])
                    clé (annee_mois ou None = tous les mois, pole ou None = tous les pôles)
    composer_publique(table: Sequence[LigneFaits], k: int = SEUIL_EFFECTIF) -> TablePublique
    controler_egalite(table: Sequence[LigneFaits], publique: TablePublique) -> None
                    lève ErreurBloquante (message : le mois et les deux valeurs) si un total mensuel JH interne
                    ou JH AT diffère de plus de 0,005 JH.

`indicateurs.reference` — non-régression croisée Python/JS (SPEC-0003 section 9)
    reference_croisee() -> str  texte exact du fichier versionné `tests/js/donnees/reference_croisee.json` :
        { "table": [lignes du jeu synthétique, 19 colonnes de LigneFaits, cdv null si vide],
          "table_encodee": <la même table encodée comme dans le bloc de données>,
          "agregats": [ { "requete": <requête du moteur JS>, "resultat": <résultat attendu> } ] }

Bloc de données de chaque page : une seule balise `<script type="application/json" id="donnees">` ;
schéma (version, meta, table encodée par dictionnaires, effectifs, indicateurs, budget_obc) détaillé dans
tests/js/README.md. `meta.date_generation` vaut « JJ/MM/AAAA à HH:MM » (heure locale), `meta.periode` les
premier et dernier `annee_mois` (version publique : premier et dernier mois publiés, `""` s'il n'y en a
aucun), `meta.sources.<charges|planif|budget_obc|bascules>` l'empreinte, la date de modification et, en
version nominative seulement, le nom du fichier. `meta.mois_non_publies` (version publique seulement) : liste
des `AAAA-MM` non publiés, dans l'ordre chronologique, `[]` s'il n'y en a aucun.
`indicateurs` : { "dernier_mois": "AAAA-MM" | "",
                  "lignes_projet": [ { "cle_projet", "code_projet", "jh_par_mois": { "AAAA-MM": [interne, at] },
                                       "premiere_saisie", "derniere_saisie", "alerte" } ],
                  "planif_sans_saisie": { "fichier_source" (nominatif seulement), "nombre", "lignes": [...] },
                  "base_projection_obc": { "annee_reference", "mois_ecoules", "mois_restants" } | null }

Révision du 2026-11-13 (ADR-0006 : mois non publiés, portée du scan, écriture des pages) : points d'appel
ajoutés à l'interface, utilisés par `test_spec_0003_mois_non_publies.py`, `test_spec_0003_ecriture.py`,
`test_spec_0003_scan.py` et `test_spec_0003_commande.py` (aides : `fabriques_site.py`).
    `publique.composer_publique(table, k)` : `k` est à la fois le seuil des mois (département entier) et
        celui des pôles ; les lignes d'un mois non publié sont écartées avant le calcul des libellés publics.
        Les tests passent `k=2` pour fausser la composition (publier un mois de deux collaborateurs).
    `publique.controler_egalite(table, publique)` : ne porte que sur les mois publiés.
    `indicateurs.embarque.bloc_donnees(version, …) -> dict` : contenu du bloc d'une version (SRV-007), dont
        la clé "version" ; la génération l'appelle par attribut de module (`embarque.bloc_donnees(...)`) ;
        le contrôle d'absence des mois non publiés et le scan anti-fuite examinent le dict rendu, tel qu'il
        sera embarqué. Les tests l'enveloppent pour altérer le bloc public après sa préparation.
    `indicateurs.calculs.lignes_projet(table, dernier)` (et `dernier_mois`, `base_projection`) : les
        indicateurs publics sont calculés par ces fonctions, appelées par attribut de module
        (`calculs.lignes_projet(...)`), sur la table restreinte aux mois publiés, puis contrôlés par
        `controler_indicateurs` contre cette table. Les tests enveloppent `calculs.lignes_projet`.
    Écriture des pages : chaque fichier temporaire est créé par `tempfile.mkstemp(dir=<dossier de la page>)`
        et écrit par son descripteur ; chaque remplacement passe par `os.replace` (ou `Path.replace`, qui
        l'appelle). Les deux sont appelés par attribut de module : les tests les remplacent pour simuler un
        échec d'écriture (descripteur en lecture seule) ou de remplacement (OSError).
    Rapport : une ligne `mois non publiés (version publique) : <AAAA-MM>, …` ou
        `mois non publiés (version publique) : aucun`.

Fichier de versions `src/indicateurs/site/vendor/versions.toml` :
    [[bibliotheque]]
    nom = "chart.js" | "chartjs-plugin-datalabels"
    fichier = "<nom de la copie dans vendor/>"
    version = "4.x.y" | "2.x.y" ; url = "https://…" ; date_publication = AAAA-MM-JJ ;
    date_telechargement = AAAA-MM-JJ ; sha256 = "<64 hex>" ; insere_styles = true | false

Feuille de style `style.css` : une couleur littérale (hexadécimale, `rgb(`, `hsl(`) n'est admise que dans la
déclaration d'une des 16 variables de marque, de `--cdv-1` à `--cdv-9`, d'une variable `--neutre-…` (tons
neutres de chaque thème) ou `--texte-sur-…` (deux couleurs de texte sur fond de marque).

---------------------------------------------------------------------------------------------------------
SPEC-0005 (Vue CDV) : interface attendue par `test_spec_0005_embarque.py` et `tests/js/vue_cdv.test.js`,
`tests/js/navigation_cdv.test.js` (partie JS : tests/js/README.md, section « Vue CDV »).
    Colonne d'affichage `libelle_activite` (SRV-007), dans la table embarquée des deux versions, après
        `regroupement_departement`, `ordre_regroupement` et `ordre_parent` ; texte, donc encodée par
        dictionnaire (`table.dictionnaires["libelle_activite"]`). Valeur : l'`activite` privée de son
        `code_projet` de tête et des espaces et tirets qui le suivent ; l'`activite` quand `code_projet` est
        vide ou quand le retrait ne laisse rien.
    Colonnes de la table publique embarquée : exactement les 16 champs de `LignePublique` et les quatre
        colonnes d'affichage ; clés du bloc public inchangées (version, meta, table, effectifs, indicateurs,
        budget_obc) ; `effectifs` = les seules combinaisons (mois, pôle) de `composer_publique(table).effectifs`.
    Le bloc public reste préparé par `embarque.bloc_donnees(...)`, appelé par attribut de module : le test
        de CA-36 l'enveloppe pour remplacer une valeur du dictionnaire `libelle_activite` après préparation.

---------------------------------------------------------------------------------------------------------
SPEC-0006 (Vue Projet) et SPEC-0007 (Vue OBC) : interface attendue par `test_spec_0006_embarque.py`,
`test_spec_0007_embarque.py` et `tests/js/vue_projet.test.js`, `navigation_projet.test.js`, `vue_obc.test.js`,
`navigation_obc.test.js` (partie JS : tests/js/README.md, sections « Vue Projet » et « Vue OBC »).
    Colonnes d'affichage (SRV-007), dans la table embarquée des deux versions, après `libelle_activite` :
        `est_projet` (booléen, non encodé : `categorie == "Projets"`) et `libelle_projet` (texte, encodé par
        dictionnaire : le `libelle_activite` de l'activité de catégorie `Projets` de plus grand Total JH de la
        `cle_projet` sur la table embarquée, le premier alphabétique à égalité ; identique sur toutes les
        lignes de la clé ; `""` sans `cle_projet`). Colonnes de la table publique embarquée : les 16 champs de
        `LignePublique` et ces six colonnes d'affichage.
    Clé `postes_obc` du bloc (deux versions), en plus des clés existantes (`budget_obc` reste) :
        [ { "poste_obc", "libelle", "budgete", "hors_socle", "budget_interne", "budget_at", "budget_total" } ]
        dans l'ordre : objets du budget (ordre du fichier, `budgete` vrai, budgets en nombres), autres
        `poste_obc` de la table hors `Hors Socle` (alphabétique, vide en dernier, libellé « Non renseigné »,
        `budgete` faux, budgets `null`), puis `Hors Socle` s'il a une ligne (« Projets hors socle »,
        `hors_socle` vrai, budgets `null`). Rapprochement par égalité exacte du texte nettoyé.
    Clés du bloc public : version, meta, table, effectifs, indicateurs, budget_obc, postes_obc ; `effectifs`
        et `indicateurs` inchangés. Les tests de CA-50 (SPEC-0006) et CA-32 (SPEC-0007) enveloppent
        `embarque.bloc_donnees` pour altérer `table.dictionnaires["libelle_projet"]` ou
        `postes_obc[0]["libelle"]` après préparation.

---------------------------------------------------------------------------------------------------------
SPEC-0008 (Vue Collaborateur) et SPEC-0009 (Vue Prestataire) : interface attendue par
`test_spec_0008_embarque.py`, `test_spec_0009_embarque.py` et `tests/js/vue_collaborateur.test.js`,
`navigation_collaborateur.test.js`, `vue_prestataire.test.js`, `navigation_prestataire.test.js` (partie JS :
tests/js/README.md, sections « Vue Collaborateur », « Vue Prestataire » et « Ouverture d'une vue depuis une
autre vue »).
    Colonne d'affichage `rang_categorie` (SRV-007), dans la table embarquée **nominative seulement** : entier
        non encodé (1 `Projets`, 2 `Activités projets terminés`, 3 `Autres activités`).
    Clé `categories` du bloc **nominatif seulement** (revue de code) : `[{"rang": n, "libelle": "<catégorie>"}]`,
        les trois catégories de `regles.CATEGORIES` dans l'ordre de leur rang.
    Bloc public inchangé (liste figée par les tests) : clés version, meta, table, effectifs, indicateurs,
        budget_obc, postes_obc ; colonnes de la table : les 16 champs de `LignePublique` et les six colonnes
        d'affichage de SPEC-0006 ; ni `rang_categorie`, ni `est_prestataire`.

---------------------------------------------------------------------------------------------------------
SPEC-0011 (présentation PowerPoint du mois, SRV-015 à SRV-017) : interface attendue par
`test_spec_0011_*.py` (aides : `tests/fabriques_presentation.py`).

`indicateurs.presentation` — commande `python -m indicateurs.presentation` (le module se lance par
`python -m`), tâche `mise run presentation` :
    uv run python -m indicateurs.presentation --racine . --bascules config/bascules_pole.toml
    main(argv: Sequence[str] | None = None, *, maintenant: datetime | None = None) -> int
        Mêmes conventions que `indicateurs.commande.main` : `--racine`, `--bascules` (mêmes défauts),
        `--sortie <dossier>` réservée aux tests (défaut `<racine>/sortie`), plus `--mois AAAA-MM` (défaut : dernier
        mois publié) et `--cumul` (drapeau). Rapport sur `sys.stdout`, erreurs sur `sys.stderr` préfixées
        « Erreur : » comme `generer` (même texte pour une erreur de source, d'égalité des totaux ou de cohérence
        des indicateurs publics) ; code 0 si le fichier est écrit, 1 sinon ; jamais de trace Python.
        Messages de refus du mois : ceux de la spec, section 1, mot pour mot.
        Fichier : `<sortie>/public/Presentation_Departement_<AAAA-MM>[_cumul].pptx`.
    composer(...) -> bytes
        SRV-015 : le `.pptx` complet en mémoire. La commande l'appelle par attribut du module
        (`composer(...)` dans `indicateurs.presentation`, résolu à l'appel), puis passe **ces octets** au scan
        (SRV-016) et à la liste d'autorisation des parties, et écrit **ces octets** : les tests l'enveloppent
        pour altérer le fichier produit (doubles de CA-36, CA-44 à CA-46). Arguments libres.
    Données publiques : `publique.composer_publique`, `publique.controler_egalite` et `publique.indicateurs_publics`
        appelées par attribut de module, comme dans `livrables.preparer` (les tests les faussent).
    Couleurs : lues à l'appel dans `indicateurs.livrables.DOSSIER_SITE / "style.css"` (les tests remplacent
        `DOSSIER_SITE` par une copie modifiée, CA-25).
    Exceptions du scan : `<racine>/config/exceptions_antifuite.toml`, comme `generer`.
    Écriture : `tempfile.mkstemp(dir=<sortie>/public)` puis `os.replace`, appelés par attribut de module (les
        tests les remplacent) ; droits 0644 sous POSIX ; message d'échec citant le dossier.
    Message d'arrêt du scan : le type de correspondance (« nom complet », « mot d'un nom », « identifiant »,
        « trigramme ») et la zone, avec ces mots : « diapositive <n> » ; « notes » ; « graphique » ;
        « classeur embarqué » ; « propriétés du document » ; « texte de remplacement ». Jamais le terme.
    Rapport : le mois (`AAAA-MM`), le mode (« isolé » ou « cumul »), le chemin du fichier écrit, sa taille en
        octets (entier sans séparateur) et son SHA-256 (hexadécimal minuscule) ; puis, sur des lignes qui
        contiennent « exception », le nombre d'entrées et le SHA-256 du fichier d'exceptions ; enfin une ligne qui
        contient « neutralisée » et le nombre de correspondances neutralisées.
    Structure du `.pptx`, telle que les tests la relisent (voir la docstring de `fabriques_presentation.py`) :
        titre = espace réservé de titre, sinon forme de texte la plus haute ; chiffre clé = une forme dont une
        ligne est le libellé exact, la valeur dans la même forme ou dans la forme la plus proche au-dessus ou
        au-dessous ; note = espace réservé `body` de la diapositive de notes, paragraphes séparés par un
        paragraphe vide ; graphiques de la diapositive 4 : titre du graphique contenant « nombre » ou
        « consommé », sinon ordre « nombre » puis « consommé » ; tableau de la diapositive 5 : un `a:tbl` dont
        la première ligne est « Objet de coût », « Consommé », « Budget », « Écart » ; fonds de cellule en
        `a:tcPr/a:solidFill/a:srgbClr` ; couleur d'une série en `c:ser/c:spPr`, d'une part de secteur en `c:dPt`.
    Propriétés du document : dates de création et de modification écrites en UTC (python-pptx écrit la date
        reçue suivie de « Z » sans la convertir : lui passer l'horloge convertie en UTC).
"""

from pathlib import Path

import pytest
from fabriques import Chemins, Jeu, construire


@pytest.fixture
def chemins(tmp_path: Path) -> Chemins:
    """Racine de sources cohérente (voir fabriques.saisies_coherentes) : aucune anomalie, aucun avertissement."""
    return construire(Jeu(), tmp_path / "sources")
