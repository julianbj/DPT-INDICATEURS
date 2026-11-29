# 0002 — Refonte : règles métier en Python, table de faits, site statique agrégé en JS

- Statut : accepté
- Date : 2026-11-12

## Contexte
L'ancien outil (audit : `docs/audit_reprise.md`, spécification : `CLAUDE-OLD.md`) génère un site HTML statique hors ligne à partir de trois exports Excel : Sciforma charges, planif, budget OBC. Ce qui doit changer :

- **Les règles métier existent en 4 exemplaires**, synchronisés à la main : `scripts/export_data.py`, `site/js/app.js` (7 914 lignes), `site/js/individual-export-renderer.js`, `scripts/verif_indicateurs.py`. C'est la cause de fond des écarts relevés par les anciens audits (26 écarts sur 153 au dernier passage de la vérification).
- **Les contrôles de cohérence s'écrivent en `console.error`** : on ne les voit pas et ils ne bloquent jamais. Le projet n'a aucun test automatisé.
- **Le modèle ne connaît pas l'année** (mois 1 à 12) : au-delà de 12 mois d'historique, deux mois de même numéro s'additionnent sans le moindre signal.
- **Les deux HTML (nominatif et public) se maintiennent à la main**, à l'identique, et les bibliothèques JS vendorisées n'ont pas de version épinglée.

Ce qu'il faut garder :
- **Le livrable** : un site HTML autonome, ouvert par double-clic (`file://`, hors ligne, sans serveur), en deux versions (nominative et publique).
- **Le capital métier** décrit en section 3 de l'audit.

Contraintes du dépôt :
- **Stack** : Python 3.15, uv, ruff, mypy, pytest ([ADR-0000](0000-stack-technique.md)) ; toutes les commandes passent par mise ([ADR-0001](0001-mise-point-d-entree.md)).
- **Dépendances** : aucune nouvelle dépendance sans accord explicite.
- **Tests** : sans réseau ni horloge réelle.
- **Données réelles** : ignorées par git (`.gitignore`).
- **Exigences non fonctionnelles** : aucun référentiel n'est importé (`docs/enf/essentiel.md`), il n'y a donc aucune exigence à confronter.

Ordre de grandeur : l'export actuel compte 4 508 lignes de saisie pour 9 mois. Dans `site/data_public.js`, le tableau de lignes pèse 775 Ko en JSON (environ 170 octets par ligne, libellés répétés en clair).

## Options envisagées
- **A. Table de faits Python + moteur d'agrégation JS générique (retenue).**
  - Principe : Python applique toutes les règles et produit une ligne par saisie, déjà classée. Le navigateur filtre, regroupe et somme ces lignes sans rien décider.
  - Avantages : une seule implémentation des règles, testée avec pytest ; les filtres restent libres et instantanés côté navigateur.
  - Coûts : deux langages, un moteur JS à tester et une non-régression croisée Python/JS à maintenir.
- **B. Tout précalculer en Python** (le JS ne fait qu'afficher des agrégats). Écartée :
  - les combinaisons de filtres (mois, pôle, CDV, groupe, catégorie…) font exploser le volume ;
  - chaque nouveau filtre ou croisement demande une évolution de la génération.
- **Autres pistes écartées sans instruction détaillée** :
  - Pyodide ou DuckDB-WASM : plusieurs Mo à embarquer, démarrage lent, et un fonctionnement en `file://` non garanti.
  - Application serveur (Streamlit, FastAPI) : fait perdre le HTML autonome et demande un hébergement.
  - Indicateurs déclarés en YAML et interprétés des deux côtés : surdimensionné pour 6 vues.

## Décision
On retient l'option A, en trois couches. Seule la couche Python porte des règles métier.

### 1. Génération (Python, `src/indicateurs/`, testée avec pytest)
- **Lecture des sources** : Python lit les 3 exports Excel et applique toutes les règles métier :
  - bascules de pôle ;
  - exclusion « Générique » ;
  - colonnes reconstruites Hors Socle / PRARCH, Socle, code projet, étude ;
  - groupes d'activité ;
  - 3 catégories exclusives ;
  - détection des prestataires.
- **Table de faits** : une ligne par saisie, déjà classée. Colonnes :
  - **année-mois** (`AAAA-MM`, plus jamais un mois 1-12) ;
  - pôle, Parent, CDV, groupe d'activité, catégorie, code projet, étude, classification ;
  - `estPrestataire` ;
  - JH interne, JH AT ;
  - nom, dans la version nominative uniquement.
- **Encodage** : les libellés répétés sont encodés par dictionnaire (tableau de valeurs plus indices). Ce n'est qu'un format d'échange, il ne porte aucune règle.
- **Indicateurs indépendants des filtres**, calculés en Python et embarqués à côté de la table :
  - alertes « sans saisie » et « inactif 3 mois+ », relatives au dernier mois des données ;
  - première et dernière saisie ;
  - base de projection OBC ;
  - budget OBC ;
  - liste planif.
- **Contrôles de cohérence** : ils deviennent des tests pytest et des **échecs bloquants** à la génération (code de sortie non nul, message explicite). Ce sont les contrôles des totaux, du nombre de lignes, des totaux par groupe et de l'égalité nominatif/public. Plus aucun `console.error`.
- **Pages HTML** : les deux pages sont produites depuis **un seul gabarit**. Chaque version est une sortie de la génération, plus jamais une copie maintenue à la main.

### 2. Moteur d'agrégation (JS, environ 100 lignes, aucune règle métier)
- Il fait quatre opérations : filtrer, regrouper, sommer et compter les valeurs distinctes (projets distincts par code), sur des colonnes déjà calculées.
- Il ne décide jamais de ce qu'est un projet, un socle ou une CDV.
- Il est écrit en script classique, sans module ES : `<script type="module">` est bloqué en `file://` par Chrome et Edge. Le même fichier est exposé à Node pour les tests.

### 3. Affichage (JS)
- Graphiques, tableaux, navigation et filtres.
- Chart.js et chartjs-plugin-datalabels sont vendorisés, chacun à une **version épinglée** inscrite dans un en-tête ou un fichier de versions à côté de la copie. PptxGenJS et SheetJS ne sont pas repris par cet ADR (voir les décisions différées).

### Version publique
- C'est la même table de faits, **sans la colonne nom**, et sans les vues Collaborateur et Prestataire, absentes du gabarit généré et pas seulement masquées.
- Le **scan anti-fuite des noms** est conservé. Il porte sur le texte final de la page publique : un seul nom trouvé, et la génération échoue sans écrire la version publique.

### Non-régression croisée Python/JS
- Python calcule les agrégats attendus pour un échantillon de combinaisons de filtres, à partir d'un jeu de données synthétique, et les écrit dans un fichier de référence versionné.
- Un test pytest vérifie que ce fichier est à jour.
- Un test JS vérifie que le moteur retrouve les mêmes chiffres, à une tolérance d'arrondi près.
- Les tests JS tournent avec **Node.js, installé via mise, et le test runner intégré `node --test`, sans aucune dépendance npm** (accord de l'utilisateur donné).

### Données de test
Uniquement des jeux anonymisés ou synthétiques, jamais un export réel.

### Dépendances
Toutes sont à ajouter avec accord, via `uv add` et `mise.toml`.

| Dépendance | Rôle | Statut |
|---|---|---|
| `openpyxl` | Lecture des 3 exports Excel | Indispensable (exécution) |
| `types-openpyxl` | Stubs pour mypy | Développement ; évite des `# type: ignore` |
| `pytest` | Tests Python | Déjà prévu par [ADR-0000](0000-stack-technique.md), à déclarer dans `pyproject.toml` |
| Node.js (mise, version LTS épinglée) | Exécution de `node --test` | Outil de développement uniquement : ni le site ni la génération n'en dépendent |
| Chart.js, chartjs-plugin-datalabels | Graphiques | Fichiers vendorisés, versions épinglées |

**Gabarit : la bibliothèque standard suffit, sans Jinja2.** Les besoins se limitent à injecter des blocs (données JSON, scripts vendorisés, CSS, mode) et à inclure ou non les sections nominatives. Python les couvre avec `string.Template` et des fragments HTML assemblés selon la version, plus `json.dumps` pour les données. Il faut aussi neutraliser toute séquence `</script` dans les chaînes embarquées, comme le faisait l'ancien `safeScriptEmbed`. Jinja2 ne se justifierait que si le gabarit portait des boucles ou une logique de présentation substantielle, ce que cette architecture réserve au JS.

### Taille de la table embarquée
La taille est acceptable :
- **Rythme** : environ 500 lignes par mois, donc 6 000 par an.
- **Volume** : avec l'encodage par dictionnaire, une ligne coûte de l'ordre de 40 à 60 octets. Cela fait environ 300 Ko par an d'historique et 1,5 Mo à 5 ans, à comparer aux 775 Ko actuels pour 9 mois.
- **Temps de calcul** : filtrer et sommer 30 000 lignes prend quelques millisecondes en JS.
- **Seuil de vigilance** : au-delà d'environ 10 Mo par page, ou d'un démarrage perceptible, il faudra borner l'historique embarqué. Ce choix revient à la spec, pas au moteur.

### Décisions différées
Elles ne sont pas tranchées ici et feront chacune l'objet d'un ADR ultérieur.
1. **Où générer le PowerPoint mensuel et les exports Excel.**
   - Dans le navigateur, comme l'ancien outil : il réutilise les canvas Chart.js et garde ainsi le même rendu que le site, mais il faut vendoriser PptxGenJS (477 Ko) et SheetJS (882 Ko).
   - En Python (python-pptx, openpyxl) : les fichiers sont testables avec pytest, mais les graphiques sont à reproduire autrement.
2. **L'export individuel par collaborateur** : un HTML autonome par personne, et l'archive .zip pour tous. Il reste à décider où il est produit et comment son anti-fuite s'appuie sur celui de la génération.
3. **La plateforme cible des utilisateurs.** Hypothèse actuelle, à confirmer : postes Windows, Edge ou Chrome, données mises à jour par un lanceur double-clic. La question touche aussi l'installation de Python 3.15 et d'uv sur le poste de la personne qui met à jour les données.

## Conséquences
- **Plus simple**
  - **Une seule implémentation des règles** : une correction de règle se fait en Python et se teste avec pytest.
  - **Le JS devient remplaçable** : il ne contient plus de règle métier.
  - **Les écarts deviennent bloquants** au lieu de rester silencieux.
  - **Plus de mélange entre années** : l'année est portée par chaque ligne.
- **Plus difficile**
  - **Deux langages** à outiller : Node.js entre dans `mise.toml` et `mise run check` doit lancer `node --test`.
  - **Le fichier de référence croisé** est à régénérer quand une règle change, et le test pytest le signale.
  - **Le moteur JS** doit rester générique : toute tentation d'y écrire un `if` métier est un défaut de revue.
- **Identité des collaborateurs** : l'identité reste aujourd'hui la chaîne « Nom » brute, les prestataires et « Générique » sont détectés par sous-chaîne et les homonymes ne sont pas gérés. C'est à traiter dans la spec d'ingestion (capacité « Sources »).
- **Bascules de pôle** : la table cite un nom de personne, elle sort donc du code. Elle devient soit une configuration hors dépôt, lue comme les exports, soit une configuration anonymisée, avec un exemple synthétique versionné pour les tests. Le choix revient à la spec d'ingestion.
- **Ancien code** : `scripts/export_data.py`, `scripts/verif_indicateurs.py`, `scripts/extract_pptx_notes.py`, `scripts/build_individual_export_assets.py` et `site/` restent comme référence (sources de non-régression) pendant la refonte, puis sont supprimés. Les exclusions ruff temporaires de `ruff.toml` qui les concernent sont alors retirées.
- **À surveiller**
  - Le poids des pages au fil des mois.
  - Les écarts d'arrondi entre Python et JS : il faut une tolérance explicite dans le test croisé et un arrondi d'affichage unique, côté JS.
  - La dérive des versions vendorisées : on ne met à jour que par un changement explicite, qui modifie la version épinglée.
- **Vues d'architecture** : `docs/architecture/` n'existe pas encore. La vue Conteneurs (génération Python, page HTML, moteur et affichage JS) se crée avec le premier code de la refonte, pour décrire ce qui existe et non ce qui est prévu.
