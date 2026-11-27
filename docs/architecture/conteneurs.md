# Conteneurs

Vue C4 de niveau 2 : de quoi DPT-INDICATEURS est fait, ce qu'il lit et ce qu'il produit. Elle décrit ce qui existe dans le code ([ADR-0002](../decisions/0002-refonte-table-de-faits-python-et-site-statique.md), Conséquences). Vérifiée contre le code (`src/indicateurs/`, `mise.toml`, `pyproject.toml`) le 2026-11-26 (branche `feat/ingestion-sources`, préparation de la livraison 1.0.0 : [SPEC-0001](../specs/0001-lecture-des-sources-et-table-de-faits.md) à [SPEC-0012](../specs/0012-export-individuel-par-collaborateur.md) implémentées, ancien outil supprimé).

La génération écrit deux pages HTML autonomes, une par version, dans `sortie/` ([ADR-0003](../decisions/0003-livrable-fichier-html-unique.md)). Elles ne sont écrites que si tous les contrôles passent, contrôle d'absence des mois non publiés et scan anti-fuite de la page publique compris. Chaque page embarque ses données, sa feuille de style, Chart.js, chartjs-plugin-datalabels, le moteur d'agrégation et le code d'affichage. Elle s'ouvre par double-clic, hors ligne. Deux commandes distinctes reprennent la même génération : `presentation` (présentation PowerPoint du mois, sur la composition publique) et `individuel` (une page par collaborateur interne). Les exports image et Excel sont faits par la page ouverte, dans le navigateur.

```mermaid
flowchart LR
    analyste(["Analyste [personne]<br/>dépose les exports, lance la génération, lit le rapport, diffuse les pages"])
    sciforma["Sciforma [progiciel, externe]<br/>produit les exports Excel"]
    lecteur_nom(["Lecteur interne [personne]<br/>ouvre la page nominative"])
    lecteur_pub(["Lecteur [personne]<br/>ouvre la page publique"])
    destinataire_ppt(["Destinataire de la présentation [personne]<br/>assiste à sa projection ou la reçoit"])

    subgraph nominatif["Zone nominative : poste de l'analyste (données personnelles)"]
        direction LR
        subgraph sources["Sources, ignorées par git"]
            charges[("import_charges/ [xlsx]<br/>saisies de temps par collaborateur")]
            planif[("import_planif/ [xlsx]<br/>planification des projets")]
            obc[("import_OBC/ [xlsx]<br/>budget par objet de coût")]
            bascules[("config/bascules_pole.toml [TOML, hors dépôt]<br/>bascules de pôle, désigne des personnes")]
            exceptions[("config/exceptions_antifuite.toml [TOML, hors dépôt]<br/>mots de nom exceptés du scan")]
        end
        site[("src/indicateurs/site/ [HTML, CSS, JS, versionnés]<br/>gabarit, style, moteur, affichage, bibliothèques vendorisées")]
        tache["Tâche generer [mise]<br/>lance uv run python -m indicateurs"]
        tache_ppt["Tâche presentation [mise]<br/>lance uv run python -m indicateurs.presentation"]
        tache_ind["Tâche individuel [mise]<br/>lance uv run python -m indicateurs.individuel --collaborateur ID | --tous"]
        tache_apercu["Tâche presentation:apercu [mise]<br/>lance uv run python tests/apercu_presentation.py, jeu synthétique, rien d'écrit dans le dépôt"]
        generation["Génération indicateurs [Python 3.15, openpyxl]<br/>règles, contrôles, composition publique, assemblage, contrôle d'absence, scan anti-fuite"]
        stdout["Sortie standard [texte]<br/>rapport sans nom, pages écrites, traces des exceptions"]
        stderr["Sortie d'erreur [texte]<br/>avertissements et erreurs bloquantes, masqués"]
        page_nom[("sortie/nominatif/Indicateurs_ARCH_AAAA-MM_NOMINATIF.html [HTML autonome, ignoré par git]")]
        lot_ind[("sortie/individuel/Lot_individuel_AAAA-MM_NOMINATIF.zip et Correspondance_individuel_AAAA-MM_NOMINATIF.txt [ignorés par git]<br/>archive des fichiers écrits, correspondance identifiant / fichier / statut ; jamais remis")]
        export_nom[("Exports de la page nominative [PNG, .xlsx, poste du lecteur interne]<br/>suffixe _NOMINATIF, mention « usage interne » dans l'image et en première ligne")]
    end

    subgraph personnel["Remise individuelle : un fichier par titulaire"]
        page_ind[("sortie/individuel/Indicateurs_nom_AAAA-MM_PERSONNEL.html [HTML autonome, ignoré par git]<br/>lignes du titulaire, composition publique complète")]
    end

    subgraph diffusion["Diffusion : hors du poste"]
        page_pub[("sortie/public/Indicateurs_ARCH_AAAA-MM_PUBLIC.html [HTML autonome, ignoré par git]<br/>table agrégée, sans nom ni identifiant, mois publiés seulement")]
        ppt_pub[("sortie/public/Presentation_Departement_AAAA-MM[_cumul].pptx [PowerPoint, ignoré par git]<br/>5 diapositives, graphiques natifs, notes ; données publiques scannées")]
        navigateur["Navigateur [Chart.js 4, moteur.js, affichage.js]<br/>décode, agrège, affiche et exporte, hors ligne"]
        export_pub[("Exports de la page publique [PNG, .xlsx, poste du lecteur]<br/>données agrégées déjà scannées, sans suffixe")]
    end

    analyste -->|"exporte [interface Sciforma]"| sciforma
    analyste -->|"dépose les exports [copie de fichiers]"| sources
    analyste -->|"lance mise run generer [shell]"| tache
    tache -->|"exécute [processus uv]"| generation
    analyste -->|"lance mise run presentation [shell]"| tache_ppt
    tache_ppt -->|"exécute la même génération, puis la présentation [processus uv]"| generation
    analyste -->|"lance mise run individuel [shell]"| tache_ind
    tache_ind -->|"exécute la même génération, puis les exports individuels [processus uv]"| generation
    generation -->|"écrit par titulaire après scan [fichier temporaire puis renommage]"| page_ind
    generation -->|"écrit avec --tous, en fin de boucle [fichier temporaire puis renommage]"| lot_ind
    analyste -->|"remet son fichier à chaque titulaire [hors de l'outil]"| page_ind
    page_ind -->|"exécute"| navigateur
    generation -->|"lit le .xlsx le plus récent [fichier, openpyxl]"| charges
    generation -->|"lit [fichier, openpyxl]"| planif
    generation -->|"lit [fichier, openpyxl]"| obc
    generation -->|"lit [fichier, tomllib]"| bascules
    generation -->|"lit [fichier, tomllib]"| exceptions
    generation -->|"lit et vérifie les empreintes [fichier]"| site
    generation -->|"écrit le rapport [flux texte]"| stdout
    generation -->|"écrit avertissements et erreurs [flux texte]"| stderr
    generation -->|"écrit, tout ou rien, renommée en second [fichier temporaire puis renommage]"| page_nom
    generation -->|"écrit, tout ou rien, renommée en premier [fichier temporaire puis renommage]"| page_pub
    generation -->|"écrit après scan, tout ou rien [fichier temporaire puis renommage]"| ppt_pub
    analyste -->|"lit [terminal]"| stdout
    lecteur_nom -->|"ouvre [file://]"| page_nom
    lecteur_pub -->|"ouvre [file://]"| page_pub
    page_nom -->|"exécute"| navigateur
    page_pub -->|"exécute"| navigateur
    analyste -->|"lance mise run presentation:apercu [shell]"| tache_apercu
    tache_apercu -->|"produit en mémoire par la même préparation, puis décrit [processus uv, sortie standard]"| generation
    analyste -->|"projette ou remet [hors de l'outil]"| ppt_pub
    destinataire_ppt -->|"ouvre ou regarde [PowerPoint]"| ppt_pub
    navigateur -->|"télécharge ou copie depuis la page nominative [toBlob, lien download, Clipboard API]"| export_nom
    navigateur -->|"télécharge ou copie depuis la page publique [toBlob, lien download, Clipboard API]"| export_pub

    classDef externe fill:#eeeeee,stroke:#666666,color:#333333
    class sciforma externe
```

**Légende.** Rectangles arrondis : personnes. Cylindres : fichiers lus ou écrits. Gris : système externe. Les flèches vont dans le sens de l'appel : la génération *lit* les sources et *écrit* les pages. Le `subgraph` « Zone nominative » marque la frontière de confidentialité : tout ce qu'il contient reste sur le poste de l'analyste ou n'est remis qu'à des lecteurs internes. La page publique, la présentation du mois et les exports tirés de la page publique sont les seules sorties prévues pour une diffusion large ; un fichier `_PERSONNEL` n'est remis qu'à son titulaire. Le navigateur figure plusieurs fois dans la réalité, une par page ouverte : chaque page porte son propre code. Les exports du navigateur ne sont pas écrits par l'outil : ils naissent sur le poste de celui qui a ouvert la page, et leur zone est celle de la page d'origine (la page individuelle n'a pas de bouton d'export).

## Éléments

| Élément | Technologie | Responsabilité | Code ou emplacement | Justification |
|---|---|---|---|---|
| Analyste | personne | Exporte depuis Sciforma, dépose les fichiers, maintient la table des bascules et la liste d'exceptions, lance la génération, la présentation et les exports individuels, diffuse les pages, projette ou remet la présentation, remet à chaque titulaire son fichier `_PERSONNEL` | — | [SPEC-0001](../specs/0001-lecture-des-sources-et-table-de-faits.md), [SPEC-0003](../specs/0003-squelette-du-site-et-livrables-html.md) |
| Destinataire de la présentation | personne | Assiste à la projection de la présentation du mois ou la reçoit ; peut être au-delà des lecteurs internes, d'où une présentation construite sur les seules données publiques | — | [ADR-0007](../decisions/0007-exports.md) (H4, E3), [SPEC-0011](../specs/0011-presentation-powerpoint-du-mois.md) |
| Sciforma | progiciel externe | Source des exports Excel | hors du système | [ADR-0002](../decisions/0002-refonte-table-de-faits-python-et-site-statique.md) |
| `import_charges/`, `import_planif/`, `import_OBC/` | dossiers de `.xlsx` | Exports déposés ; le plus récent de chaque dossier est retenu | racine du dépôt (option `--racine`), ignorés par git (`.gitignore` : `import_*/`) | [SPEC-0001](../specs/0001-lecture-des-sources-et-table-de-faits.md) |
| `config/bascules_pole.toml` | TOML | Règles de bascule de pôle ; désigne des collaborateurs | hors dépôt (`.gitignore`) ; exemple synthétique versionné : `config/bascules_pole.exemple.toml` | [SPEC-0001](../specs/0001-lecture-des-sources-et-table-de-faits.md), [ADR-0002](../decisions/0002-refonte-table-de-faits-python-et-site-statique.md) |
| `config/exceptions_antifuite.toml` | TOML, une clé `mots_exceptes` | Mots de nom qui sont aussi des mots courants, exceptés de la recherche par mot du scan ; absent : liste vide | hors dépôt (`.gitignore`, règle `deny`, hook `protect-donnees.sh`) ; exemple fictif versionné : `config/exceptions_antifuite.exemple.toml` | [SPEC-0003](../specs/0003-squelette-du-site-et-livrables-html.md) section 7, menaces M-23, M-24 |
| Sources du site | HTML (`string.Template`), CSS, JS (scripts classiques), copies vendorisées | Gabarit unique des deux versions, feuille de style (charte), moteur d'agrégation, affichage, Chart.js 4.6.1 et chartjs-plugin-datalabels 2.2.0 avec leur fichier de versions (empreintes SHA-256, constat `insere_styles`) | `src/indicateurs/site/` (`gabarit.html`, `style.css`, `moteur.js`, `affichage.js`, `vendor/`, `vendor/versions.toml`) | [ADR-0003](../decisions/0003-livrable-fichier-html-unique.md), [SPEC-0003](../specs/0003-squelette-du-site-et-livrables-html.md) section 6, M-20 |
| Tâche `generer` | mise | Point d'entrée : `uv run python -m indicateurs --racine . --bascules config/bascules_pole.toml`, jamais `--sortie` (M-26) | `mise.toml` | [ADR-0001](../decisions/0001-mise-point-d-entree.md) |
| Tâche `presentation` | mise | Point d'entrée de la présentation du mois : `uv run python -m indicateurs.presentation --racine . --bascules config/bascules_pole.toml`, options `--mois AAAA-MM` et `--cumul` passées par `mise run presentation -- …`, jamais `--sortie` (M-26) | `mise.toml` | [ADR-0007](../decisions/0007-exports.md), [SPEC-0011](../specs/0011-presentation-powerpoint-du-mois.md) |
| Tâche `presentation:apercu` | mise | Aperçu textuel de la présentation sur le jeu synthétique des tests : sources fictives écrites dans un dossier temporaire du système puis supprimées, `.pptx` produit en mémoire par `presentation.preparer` (mêmes contrôles, scan compris), jamais écrit ; textes, tableaux, graphiques, notes et parties du paquet sur la sortie standard ; options `--mois AAAA-MM` (défaut 2026-09) et `--cumul`. Seul moyen prévu pour un agent d'inspecter une présentation (décision n° 19 du [modèle de menaces](../securite/menaces.md)) | `mise.toml`, `tests/apercu_presentation.py` | [SPEC-0011](../specs/0011-presentation-powerpoint-du-mois.md) |
| Tâche `individuel` | mise | Point d'entrée des exports individuels : `uv run python -m indicateurs.individuel --racine . --bascules config/bascules_pole.toml`, avec `--collaborateur <identifiant>` ou `--tous` (exclusives, obligatoires) passées par `mise run individuel -- …`, jamais `--sortie` (M-26). Tâche `individuel:apercu` : aperçu textuel sur le jeu synthétique, sans écriture (M-41) | `mise.toml`, `tests/apercu_individuel.py` | [ADR-0007](../decisions/0007-exports.md), [SPEC-0012](../specs/0012-export-individuel-par-collaborateur.md) |
| Génération `indicateurs` | Python 3.15, openpyxl, python-pptx 1.0.2 (présentation seulement), XlsxWriter 3.3 (classeurs embarqués des graphiques, appelé directement par `presentation_composition.py` et déclaré dans `pyproject.toml` ; écart avec [ADR-0007](../decisions/0007-exports.md), traité par [ADR-0008](../decisions/0008-xlsxwriter-appele-directement-pour-les-classeurs-embarques.md), proposé), bibliothèque standard (`tomllib`, `zipfile`, `hashlib`, `json`, `string`, `xml.etree`) | Seule couche porteuse de règles métier : sélectionne et contrôle les sources, construit la table de faits, le budget OBC et les indicateurs ; compose la table publique agrégée (mois non publiés écartés) et recalcule les indicateurs publics sur les mois publiés ; calcule les colonnes d'affichage ; assemble, contrôle et écrit les deux pages | `src/indicateurs/` | [ADR-0000](../decisions/0000-stack-technique.md), [ADR-0002](../decisions/0002-refonte-table-de-faits-python-et-site-statique.md) |
| Sortie standard | texte | Rapport d'exécution sans nom ni identifiant ; pages écrites (chemin, taille, SHA-256) ; mois non publiés de la version publique ; traces de la liste d'exceptions (nombre d'entrées, SHA-256, correspondances neutralisées) ; code de sortie 0 | `src/indicateurs/commande.py` (`ecrire_rapport`), `src/indicateurs/livrables.py` (`lignes_rapport`) | SRV-005, SRV-010 |
| Sortie d'erreur | texte | `Avertissement : …` au fil de l'eau (page de plus de 10 Mo comprise), `Erreur : …` puis code de sortie 1 ; libellés citant une personne masqués ; le scan ne cite jamais le terme trouvé | `src/indicateurs/commande.py` (`main`), `src/indicateurs/masquage.py`, `src/indicateurs/antifuite.py` | SRV-005, SRV-009 |
| Page nominative | HTML autonome (CSS, JS, données intégrés) | Table de faits complète, indicateurs, budget OBC, noms des fichiers sources ; bandeau « NOMINATIF — usage interne » ; classement et niveau collaborateur de la Vue Département ; colonne d'affichage `rang_categorie` ; Vues Collaborateur et Prestataire | `sortie/nominatif/Indicateurs_ARCH_<AAAA-MM>_NOMINATIF.html`, ignoré par git (`/sortie/`) | [SPEC-0003](../specs/0003-squelette-du-site-et-livrables-html.md), M-18, M-21 |
| Page publique | HTML autonome | Table agrégée sans `id_collaborateur`, `nom` ni `est_prestataire`, petits pôles regroupés mois par mois, effectifs précalculés ; mois où le département compte moins de 3 collaborateurs absents (table, effectifs, indicateurs, période) et listés sous « Mois non publiés » ; indicateurs calculés sur les seuls mois publiés ; ni classement, ni niveau collaborateur, ni nom de fichier source ; ni entrée, ni élément, ni donnée des Vues Collaborateur et Prestataire, dont le code d'affichage commun est présent mais jamais exécuté | `sortie/public/Indicateurs_ARCH_<AAAA-MM>_PUBLIC.html`, ignoré par git | [ADR-0004](../decisions/0004-version-publique-agregee.md), [ADR-0006](../decisions/0006-mois-non-publies-et-portee-du-scan.md), M-15, M-17 |
| Présentation du mois | PowerPoint `.pptx` (graphiques natifs, classeurs embarqués) | 5 diapositives 16:9 sur la composition publique (mois publiés seulement), notes d'analyse des diapositives 2 à 5 ; propriétés fixées par l'outil ; écrite seulement si ses parties sont dans la liste d'autorisation et si le scan anti-fuite ne trouve rien | `sortie/public/Presentation_Departement_<AAAA-MM>[_cumul].pptx`, ignoré par git | [ADR-0007](../decisions/0007-exports.md), [SPEC-0011](../specs/0011-presentation-powerpoint-du-mois.md), M-17, M-22, M-27, M-28 |
| Page individuelle | HTML autonome (même gabarit, mêmes scripts, même politique de sécurité de contenu) | Bloc de version `individuel` : lignes du titulaire sans identifiant, nom ni `est_prestataire`, colonnes d'affichage calculées sur ses seules lignes ; composition publique complète (table, effectifs, mois non publiés) ; nom affiché, pôle, mois de la table ; titre « Indicateurs de <nom> (personnel) » échappé ; écrite seulement si son scan passe | `sortie/individuel/Indicateurs_<nom>_<AAAA-MM>_PERSONNEL.html`, ignoré par git | [SPEC-0012](../specs/0012-export-individuel-par-collaborateur.md), M-33 à M-42 |
| Archive et correspondance des exports individuels | `.zip` (`zipfile`), texte UTF-8 à tabulations | Avec `--tous` : archive des fichiers écrits par l'exécution, faite des octets scannés ; correspondance identifiant, nom affiché, fichier, statut, SHA-256 ; supprimées au début de la boucle, réécrites à la fin ; destinées à l'analyste seul | `sortie/individuel/Lot_individuel_<AAAA-MM>_NOMINATIF.zip`, `sortie/individuel/Correspondance_individuel_<AAAA-MM>_NOMINATIF.txt`, ignorés par git | [SPEC-0012](../specs/0012-export-individuel-par-collaborateur.md), M-37, M-38, M-42 |
| Exports de la page nominative | PNG (`canvas.toBlob`), `.xlsx` minimal écrit à la main (zip STORE, `inlineStr`, aucune formule) | Image d'un graphique téléchargée ou copiée dans le presse-papiers (SRV-013), tableau « Détail… » au niveau visible ou liste complète d'un panneau en Excel (SRV-014) ; nom suffixé `_NOMINATIF`, mention « NOMINATIF — usage interne » dessinée dans l'image et en première ligne du classeur ; restent chez des lecteurs internes | poste du lecteur (dossier de téléchargement ou presse-papiers), aucun fichier écrit par l'outil ; code : `src/indicateurs/site/affichage.js` (section « Exports ») | [ADR-0007](../decisions/0007-exports.md), [SPEC-0010](../specs/0010-exports-image-et-excel-dans-le-navigateur.md), M-18, M-22 |
| Exports de la page publique | mêmes formats | Mêmes exports, sur les seules données agrégées de la page publique, déjà passées au contrôle d'absence et au scan ; sans suffixe ni mention ; diffusables | poste du lecteur, aucun fichier écrit par l'outil ; même code | [ADR-0007](../decisions/0007-exports.md) (E7), [SPEC-0010](../specs/0010-exports-image-et-excel-dans-le-navigateur.md), M-22 |
| Navigateur | Chart.js 4.6.1, chartjs-plugin-datalabels 2.2.0, `moteur.js`, `affichage.js` | Décode le bloc de données (SRV-012), agrège sans règle métier (SRV-011), exporte image et Excel dans les pages nominative et publique (SRV-013, SRV-014), affiche la coquille et les Vues Département, CDV, Projet et OBC, plus les Vues Collaborateur et Prestataire dans la page nominative seulement ; dans la page individuelle, « Mes indicateurs » (Vue Collaborateur), « Mon équipe » et « Notre département » (Vue Département publique), sans bouton d'export ; une vue peut en ouvrir une autre en lui transmettant un état ([ECR-001](../ecrans/ECR-001-coquille-du-site.md) RN-6) ; aucune requête réseau (politique de sécurité de contenu) | code intégré dans chaque page | [ADR-0002](../decisions/0002-refonte-table-de-faits-python-et-site-statique.md), [ADR-0005](../decisions/0005-test-de-l-affichage-par-faux-dom.md) |

### Modules de la génération et services

Les capacités [Sources et table de faits](../capacites/sources-et-table-de-faits.md) et [Restitution des indicateurs](../capacites/restitution-des-indicateurs.md) définissent les services. `commande.main` enchaîne `generation.generer` (SRV-001 à SRV-004, contrôles) puis `livrables.generer_livrables` (SRV-006 à SRV-010). `presentation.main` enchaîne la même `generation.generer`, la composition publique (SRV-006), puis la présentation (SRV-015 à SRV-017). `individuel.main` enchaîne la même `generation.generer`, la composition publique, le contrôle d'absence et le scan de la partie publique, puis une page par titulaire (SRV-018 à SRV-020). Il n'y a pas de vue Composants séparée : l'enchaînement reste linéaire.

| Service | Modules | Rôle |
|---|---|---|
| SRV-001 Sélectionner les fichiers sources | `selection.py`, `classeurs.py` (`controler_archive`) | Fichier le plus récent par dossier, date, SHA-256 ; contrôle de l'archive avant ouverture |
| SRV-002 Construire la table de faits | `charges.py`, `bascules.py`, `regles.py`, `controles.py` (`controler_table`) | Lecture des charges, bascules de pôle, règles de classement (fonctions pures), contrôles bloquants |
| SRV-003 Lire le budget OBC | `budget.py` | Budget interne, AT et total par objet de coût |
| SRV-004 Calculer les indicateurs indépendants des filtres | `calculs.py`, `planif.py`, `controles.py` (`controler_indicateurs`) | Dernier mois, lignes projet et alertes, planif « sans aucune saisie », base de projection OBC |
| SRV-005 Contrôler les sources (commande) | `commande.py`, `__main__.py`, `ligne_commande.py` (arguments communs aux deux commandes) | Arguments, rapport sur la sortie standard, messages sur la sortie d'erreur, code de sortie |
| SRV-006 Composer les données publiques | `publique.py` | Mois non publiés (département sous `k` = 3) écartés en premier ; libellé public de pôle (code, `Autres pôles` ou vide, seuil `k` par mois), agrégation, effectifs précalculés ; contrôle d'égalité des totaux des mois publiés ; indicateurs publics recalculés par SRV-004 (`calculs.py`, `controler_indicateurs`) sur la table restreinte aux mois publiés |
| SRV-007 Préparer les données embarquées | `embarque.py` | Colonnes d'affichage (`regroupement_departement`, `ordre_regroupement`, `ordre_parent`, `libelle_activite`, `est_projet`, `libelle_projet` ; `rang_categorie` dans la seule version nominative), liste ordonnée des catégories (`categories`, version nominative seulement), encodage par dictionnaires, métadonnées (version publique : période des mois publiés, `mois_non_publies`), bloc JSON neutralisé (`<`, `>`, `&`, U+2028, U+2029) |
| SRV-008 Assembler une page | `livrables.py` (`lire_site`, `assembler`, `politique_securite`) | Vérification des empreintes des bibliothèques, gabarit, politique de sécurité de contenu (empreintes des scripts et du bloc `<style>`) |
| SRV-009 Contrôler la page publique | `absence.py`, `antifuite.py` | Contrôle d'absence des mois non publiés dans le bloc public tel qu'embarqué, indépendant de la composition (`absence.py`) ; liste d'exceptions validée ; scan du texte final par zones : recherche complète dans le gabarit hors `<style>`, les valeurs décodées et les métadonnées hors empreintes ; noms complets et identifiants seuls dans le code intégré, le bloc `<style>`, la politique de sécurité de contenu au format de l'outil et les empreintes SHA-256 (`antifuite.py`) |
| SRV-010 Générer les livrables (commande) | `livrables.py` (`composer_publique_controlee`, `preparer`, `ecrire`, `generer_livrables`, `lignes_rapport`), `ecriture.py` (`ecrire_tout_ou_rien`, commun avec SRV-017), `commande.py` | Tout ou rien : fichiers temporaires écrits, puis renommage de la page publique en premier ; droits `0644` ; avertissement de taille ; lignes de rapport (mois non publiés compris) |
| SRV-015 Composer la présentation du mois | `presentation_composition.py` (`composer`), `presentation_donnees.py`, `presentation_notes.py`, `charte.py` | Période et chiffres des cinq diapositives sur la table publique (règles des vues), notes d'analyse ; couleurs lues dans `style.css` ; graphiques natifs dont les classeurs embarqués sont écrits sans formule ni lien ; propriétés du document fixées, vignette et paramètres d'imprimante du modèle retirés ; `.pptx` en mémoire |
| SRV-016 Contrôler la présentation | `presentation_controle.py`, `antifuite.py` (`scanner_zones`) | Liste d'autorisation des parties, aucune relation `External` (classeurs embarqués compris) ; scan anti-fuite de SRV-009 sur l'arbre XML décodé de chaque partie (segments d'un paragraphe ou d'une chaîne concaténés), classeurs embarqués et attributs `descr`/`title` des formes compris |
| SRV-017 Générer la présentation (commande) | `presentation.py` (`main`, `preparer`, `ecrire`, `lignes_rapport`), `ligne_commande.py`, `livrables.py` (`composer_publique_controlee`), `ecriture.py` | Arguments (`--mois`, `--cumul`), composition publique contrôlée commune avec SRV-010, refus du mois, écriture tout ou rien par fichier temporaire et renommage, droits `0644`, rapport |
| SRV-018 Composer les données d'une page individuelle | `individuel.py` (`titulaires`, `composer_page`), `embarque.py` (`partie_publique`, `bloc_individuel`) | Lignes du titulaire, nom affiché et pôle de sa saisie la plus récente, mois de la table ; partie publique commune, encodée comme dans la page publique |
| SRV-019 Contrôler une page individuelle | `individuel.py` (`preparer`, `scanner_page`), `antifuite.py` (`zones_bloc`, `termes_individuels`, `scanner_zones`), `absence.py` (`controler_absence_composition`, `mois_de_la_partie_publique`) | Avant la boucle : contrôle d'absence des mois non publiés sur la partie publique encodée, scan de cette partie avec les termes de toute la table ; puis scan du texte final de chaque page avec les termes des autres collaborateurs et l'identifiant du titulaire ; correspondances neutralisées cumulées |
| SRV-020 Générer les exports individuels (commande) | `individuel.py` (`main`, `preparer`, `produire`, `noms_de_fichier`, `archive`, `correspondance`, `lignes_rapport`), `ligne_commande.py`, `livrables.py` (`composer_publique_controlee`, `metadonnees`, `lire_site`, `assembler`, `titre_individuel`), `ecriture.py` | Choix des titulaires et refus, noms de fichier uniques, écriture par fichier (temporaire, renommage, `0644`, nettoyage en `finally`), correspondance et archive avec `--tous`, rapport sans nom |
| SRV-011 Agréger la table (moteur JS) | `src/indicateurs/site/moteur.js` | Filtrer, regrouper, sommer, compter les distincts ; aucune règle métier |
| SRV-012 Décoder les données embarquées (JS) | `src/indicateurs/site/affichage.js` (`decoder`, `decoderTable`) | Bloc JSON → table décodée ; état « données illisibles » de la coquille |
| SRV-013 Exporter un graphique en image (JS) | `src/indicateurs/site/affichage.js` (section « Exports ») | Canvas hors écran à fond blanc, thème clair, taille doublée, `toBlob` ; téléchargement par lien `download` ou copie par `navigator.clipboard` ; nom de fichier normalisé, suffixe de la version nominative |
| SRV-014 Exporter un tableau ou un panneau en Excel (JS) | `src/indicateurs/site/affichage.js` (section « Exports ») | Lignes tirées des modèles de vue, jamais du DOM ; `.xlsx` minimal écrit à la main (zip STORE, cellules `inlineStr` et numériques, aucune formule) ; ligne de contexte, mention nominative en première ligne dans la page nominative |
| *(affichage)* | `src/indicateurs/site/affichage.js` | Formats, couleurs, modèles de vue des Vues Département, CDV, Projet, OBC, Collaborateur et Prestataire (fonctions pures), couche DOM sans balisage interprété ; navigation : vues nominatives jamais construites dans la page publique, ouverture d'une vue depuis une autre ([ECR-001](../ecrans/ECR-001-coquille-du-site.md), [ECR-002](../ecrans/ECR-002-vue-departement.md), [ECR-003](../ecrans/ECR-003-vue-cdv.md), [ECR-004](../ecrans/ECR-004-vue-projet.md), [ECR-005](../ecrans/ECR-005-vue-obc.md), [ECR-006](../ecrans/ECR-006-vue-collaborateur.md), [ECR-007](../ecrans/ECR-007-vue-prestataire.md)) |
| *(non-régression croisée)* | `reference.py` | Jeu synthétique et agrégats attendus du moteur JS, écrits dans `tests/js/donnees/reference_croisee.json` |
| *(transverse)* | `classeurs.py`, `masquage.py`, `modele.py`, `generation.py` | Accès aux cellules et contrôle des formules ; masquage des libellés qui citent un collaborateur ; types partagés (`LigneFaits`, `Resultat`, `Rapport`, `ErreurBloquante`) ; orchestration |

## Frontière de confidentialité

- **Nominatif** : les exports, la table des bascules, la liste d'exceptions, le `Resultat` en mémoire (colonnes `id_collaborateur` et `nom` de `LigneFaits`) et la page nominative restent sur le poste de l'analyste ou chez des lecteurs internes, hors dépôt git (`/sortie/`, `config/*.toml` réels ignorés).
- **Sorties de la commande** : elles sont sans nom ni identifiant (SRV-005, `masquage.py`) et ne citent aucune entrée de la liste d'exceptions (SRV-009), parce qu'un agent IA peut les lire (limite L3 du [modèle de menaces](../securite/menaces.md)).
- **Présentation du mois** : construite sur la seule composition publique ; rangée dans `sortie/public/` et écrite seulement après la liste d'autorisation des parties et le scan anti-fuite de ses octets.
- **Exports individuels** : chaque fichier `_PERSONNEL` contient les lignes de son titulaire et, sur les autres, rien de plus que la page publique ; il n'est écrit que si son scan passe. L'archive et le fichier de correspondance portent `_NOMINATIF` : ils restent chez l'analyste. Ni le rapport ni les messages ne citent de nom, d'identifiant ou de nom de fichier individuel.
- **Exports du navigateur** : ils ne contiennent que ce que la page d'origine contient déjà. Depuis la page nominative, ils restent dans la zone nominative et portent `_NOMINATIF` dans leur nom, plus la mention « usage interne » dans l'image ou en première ligne du classeur (M-18) ; depuis la page publique, ils portent des données agrégées déjà contrôlées et peuvent être diffusés. Aucun n'est repassé au scan : la page d'origine l'a été (page publique) ou est nominative par nature. La page individuelle n'en propose pas.
- **Diffusion (limite L5)** : la page publique ne contient ni colonne nominative ni `est_prestataire` ; ses lignes sont agrégées et les petits pôles regroupés mois par mois ([ADR-0004](../decisions/0004-version-publique-agregee.md)). Un mois où le département compte moins de 3 collaborateurs n'y est pas publié ([ADR-0006](../decisions/0006-mois-non-publies-et-portee-du-scan.md)). Elle n'est écrite que si le contrôle d'absence ne trouve aucune donnée d'un tel mois et si le scan anti-fuite ne trouve aucun nom, mot de nom, identifiant ni trigramme de prestataire ; sinon aucune des deux pages n'est écrite. Les deux pages portent une politique de sécurité de contenu sans `connect-src` ni ressource externe : le code intégré ne peut rien envoyer hors du poste du lecteur.
- **Version d'une page** : dossier, nom de fichier, titre et bandeau la distinguent (M-18) ; le champ `version` du bloc de données pilote l'affichage conditionnel.

## Points à confirmer

- **Origine du budget OBC** : l'onglet lu par `charges.py` et `planif.py` s'appelle `Sciforma`, mais le code ne dit pas si l'export de `import_OBC/` provient aussi de Sciforma.
- **Plateforme des utilisateurs** (postes Windows, Edge ou Chrome, lanceur double-clic) : hypothèse de l'[ADR-0002](../decisions/0002-refonte-table-de-faits-python-et-site-statique.md), décision différée ; elle conditionne la copie d'image dans le presse-papiers en `file://` ([ADR-0007](../decisions/0007-exports.md), H1), dont le téléchargement est le repli.
- **Diffusion de la présentation** : le code range le `.pptx` dans `sortie/public/` et le traite comme diffusable ; qui le reçoit, et par quel canal, se passe hors de l'outil (hypothèse H4 d'[ADR-0007](../decisions/0007-exports.md), retenue par l'utilisateur).
- **Taille du diagramme** : il dépasse quinze éléments ; s'il doit encore grandir, le découper (commandes Python d'un côté, pages et exports du navigateur de l'autre).
