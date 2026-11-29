# Audit de reprise — DPT-INDICATEURS

Date : 2026-11-12. Base : `CLAUDE-OLD.md` (2 025 lignes, lu en entier), contenu
du commit initial, `mise run check`, anciens audits de `docs/`.

## 1. L'ancien projet

Générateur de **site statique hors ligne** (double-clic, `file://`) à partir de
trois exports Excel : Sciforma charges (source principale), planif (un seul
indicateur), budget OBC.

| Étage | Fichier | Taille |
|---|---|---|
| Lecture Excel, règles, écriture des données | `scripts/export_data.py` | 1 779 lignes |
| Site : calculs, filtres, graphiques, exports | `site/js/app.js` | 7 914 lignes, ~940 fonctions |
| HTML autonome par collaborateur | `site/js/individual-export-renderer.js` | 1 151 lignes |
| Non-régression (Excel vs portage Python du JS) | `scripts/verif_indicateurs.py` | 702 lignes |

Périmètre fonctionnel :
- **6 vues** : Département, CDV, Collaborateur, Projet, OBC, Prestataire ;
- **version nominative et version publique**, avec contrôle anti-fuite des noms ;
- **exports** : graphique en PNG, tableau en Excel, PowerPoint mensuel avec notes
  d'analyse automatiques, HTML individuel par collaborateur (un, ou tous en .zip).

## 2. Constats

### Bloquant ou sensible

1. **Données nominatives réelles commitées** : exports Sciforma bruts
   (`import_charges/`, `import_planif/`, `import_OBC/`), `site/data_nominatif.js`,
   `Indicateurs_DEMO_XXX_….html`. Aucun remote : rien n'a été poussé.
   → **Traité le 2026-11-12** : fichiers retirés du commit initial (réécrit) et
   ignorés par `.gitignore`. Restent 3 mentions nominatives isolées dans l'ancien
   code et l'ancienne doc (règle de bascule GCL dans `scripts/export_data.py`,
   `docs/description_outil.md`, un commentaire de `scripts/verif_indicateurs.py`),
   à faire disparaître lors de la réécriture (table de bascules externalisée).
2. **L'ancien script ne tourne pas dans ce dépôt** : il cherche `Export_charge/`,
   `Export_planif/`, `Export_OBC/` alors que les fichiers sont dans `import_*/` ;
   `openpyxl` n'est déclaré nulle part, pas de `pyproject.toml`.
3. **`mise run check` échoue** : 27 erreurs ruff dans les anciens scripts, aucun
   test exécuté.

### Structurel (à corriger par la refonte)

4. **Logique métier en 4 exemplaires** (export Python, `app.js`, renderer
   individuel, script de vérification), synchronisés à la main : cause de fond
   des écarts relevés par les anciens audits.
5. **Contrôles de cohérence en `console.error`** : invisibles, jamais bloquants.
6. **Aucun test automatisé** ; `verif_indicateurs.py` compare à des valeurs Excel
   figées et était déjà en échec (26 écarts sur 153).
7. **Pas d'année dans le modèle** (mois 1-12) : au-delà de 12 mois d'historique,
   janvier 2026 et janvier 2027 s'additionnent silencieusement.
8. **Identité = chaîne « Nom » brute** ; prestataires et « Générique » détectés par
   sous-chaîne ; homonymes non gérés.
9. **Deux HTML (nominatif/public) à maintenir à l'identique** ; 4 bibliothèques
   JS vendorisées (~1,5 Mo) sans version épinglée.

### Documentaire

10. **`CLAUDE-OLD.md` est une spécification**, mêlée d'historique de décisions et
    de noms de fonctions internes. Sa valeur : les **règles métier** (section 3).
11. `docs/audit_*.md`, `plan_implementation.md`, `description_outil.md`
    décrivent l'ancien code : entrées de la refonte, à retirer ensuite.

## 3. Capital métier à conserver

- Sélection des sources : le `.xlsx` le plus récent de chaque dossier ; colonnes
  lues par nom ; arrêt explicite si une colonne manque.
- Bascules de pôle : FPI, CGA, NDO de A500 vers A521 ; GCL de A510 vers A530.
- Exclusion des lignes « Générique » ; `estPrestataire` par sous-chaîne du nom.
- 4 colonnes reconstruites : Hors Socle / PRARCH (`P??-???` sur l'objet de coût),
  Socle (activité `8-4…`), code projet (`P??-`), étude (`^.-3`).
- 14 groupes d'activité, rattachement par le plus long préfixe normalisé ; CDV
  reconnues à leur numéro en tête du Parent.
- 3 catégories exclusives : Projets, Activités projets terminés, Autres activités.
- Projets distincts comptés par code extrait, pas par libellé.
- Alertes « sans saisie » et « inactif 3 mois+ » relatives au dernier mois des
  données, jamais à la date du jour.
- Projection OBC à l'année, interne et AT séparés ; un mois sans saisie compte 0.
- Charte : 16 couleurs, palette CDV fixe, palette des groupes, dégradé mensuel.
- Séparation public / nominatif dans les données, scan anti-fuite bloquant.

## 4. Orientation proposée pour la refonte

Une seule implémentation des règles, en Python, testée avec pytest ; le site
reste un HTML autonome d'apparence identique.

| | Ancien | Proposé |
|---|---|---|
| Règles et agrégations | dupliquées JS / Python | Python seul (`src/indicateurs/`), testé sur données anonymisées |
| Rôle du JS | calculer, filtrer, afficher | afficher et filtrer des agrégats précalculés |
| Contrôles de cohérence | `console.error` | tests pytest + échec bloquant à la génération |
| Mois | 1 à 12 | année et mois |
| HTML | 2 copies manuelles | 2 sorties d'un même gabarit |

Choix techniques à trancher par ADR : gabarit HTML (Jinja2 ou équivalent),
Chart.js épinglé, openpyxl, génération PPT/Excel côté Python (python-pptx,
openpyxl).

| Phase | Contenu |
|---|---|
| 0. Hygiène | Données hors dépôt, ADR de stack, `pyproject.toml`, `check` au vert |
| 1. Ingestion | Capacité « Sources » : 3 lecteurs Excel + règles de la section 3, testés |
| 2. Squelette | Navigation, filtres mois/pôle, Vue Département, public/nominatif + anti-fuite |
| 3. Vues | CDV, Projet, OBC, Collaborateur, Prestataire |
| 4. Exports | PNG, Excel, PPT mensuel et notes, export individuel |

Non-régression : comparaison des sorties avec `site/data_*.js` de l'ancien outil.

## 5. Décisions ouvertes

1. ~~Retirer les données sensibles du dépôt~~ : fait.
2. Principe « règles en Python, JS d'affichage seul » : à valider, puis ADR.
3. Iso-fonctionnel strict ou priorisation (notes PPT automatiques, export .zip…).
4. Plateforme des utilisateurs (Windows, Edge, lanceur `.bat` ?).
