
# Audit du projet — diagnostic complet et propositions

Analyse effectuée en lecture seule sur l'ensemble du projet (`scripts/export_data.py`,
`scripts/verif_indicateurs.py`, `site/js/app.js`, `site/index.html`, `site/css/style.css`,
`CLAUDE.md`, `README.md`, `docs/*.md`). **Aucun fichier n'a été modifié pour produire cet
audit.** Chaque point indique le fichier/la fonction concernés, sa nature (BUG / RISQUE /
AMÉLIORATION) et une piste de correction, à valider avant toute application.

---

## 1. Cohérence des données entre vues

### 1.1 — Trois méthodes de comptage de "projets distincts" coexistent sur le site
**RISQUE (cohérence inter-vues)** — `site/js/app.js`

Le site compte "le nombre de projets" d'au moins trois façons différentes, sans qu'aucune
ne soit présentée comme secondaire :

1. `distinctProjectCount(rows)` ([app.js:384](site/js/app.js#L384)) : nombre de **libellés
   `activite` distincts** parmi les lignes brutes où `type === "Projet"` — utilisée par la
   Vue Département pour la colonne "Effectif"/nombre de projets du tableau "Détail par
   regroupement (Parent)" ([app.js:1120](site/js/app.js#L1120)).
2. Une réimplémentation **inline** de la même idée dans `renderCdvView`
   ([app.js:1210](site/js/app.js#L1210)) : `new Set(rows.map(r => r.activite)).size`,
   utilisée comme "Projets distincts" quand le périmètre CDV est "Projets uniquement" —
   logiquement équivalente à `distinctProjectCount` dans ce cas précis, mais **dupliquée
   au lieu d'appeler la fonction partagée**.
3. Le comptage par **code projet fusionné** (`KPI_DATA.projectLines`, construit par
   `build_project_lines` dans `scripts/export_data.py`) utilisé par la Vue Projet — celui-ci
   fusionne une ligne "officielle" et sa variante `Terminé_Pxx-xxx` (OPESEC) sous un seul
   projet, **et** peut compter un projet qui n'a *aucune* ligne `type === "Projet"` (cas
   d'un suivi OPESEC pur, sans code retrouvé en tête de l'intitulé officiel) — un projet
   que les méthodes 1 et 2 ignorent purement et simplement car elles ne regardent que
   `type === "Projet"`.

**Conséquence concrète** : pour une même CDV et un même filtre mois/pôle, "nombre de
projets" affiché en Vue Département peut différer de celui affiché en Vue Projet — pas à
cause d'un bug de filtre (déjà corrigé cette session pour le cas "Activités Post Projets"),
mais parce que **la définition même de "un projet" change d'une vue à l'autre**. C'est
exactly le type de divergence que le symptôme récent laissait présager, et il n'est pas
isolé.

CLAUDE.md documente un écart Excel/site sur ce point ("Comptage des projets distincts...
Écart de méthode assumé... question 3"), mais cette documentation ne couvre que
Excel-vs-site — pas le fait que **le site lui-même** utilise deux définitions différentes
en interne.

**Proposition (à valider)** :
- Remplacer l'usage inline d'`app.js:1210` par un appel à `distinctProjectCount` (supprime
  la duplication n°2, aucun changement de comportement).
- Documenter explicitement, dans l'aide contextuelle de chaque vue concernée (ou dans
  CLAUDE.md), que "nombre de projets" en Vue Département ≠ "nombre de projets" en Vue
  Projet et pourquoi (méthodes différentes, périmètres légèrement différents) — pour éviter
  qu'un lecteur ne conclue à tort à une erreur de données.
- Envisager, à plus long terme, d'aligner la Vue Département sur le comptage par code
  fusionné de `projectLines` (cohérent avec la Vue Projet) si l'intention métier est que
  "nombre de projets" signifie la même chose partout — décision produit, pas un simple
  correctif technique.

### 1.2 — `KPI_DATA.columns` n'est pas utilisé : le mapping positionnel est un contrat silencieux
**RISQUE (source de vérité multiple, section 3 également concernée)** — `scripts/export_data.py:505` / `site/js/app.js:155`

`build_payload()` exporte un tableau `columns` (liste ordonnée des noms de champs) à côté
de `rows` (tableaux compacts positionnels), manifestement pour que cette correspondance
soit auto-documentée. Mais `site/js/app.js` ne lit **jamais** `KPI_DATA.columns` — le
mapping est fait en dur par position :

```js
var allRows = KPI_DATA.rows.map(function (r) {
  return { mois: r[0], nom: KPI_DATA.collaborators[r[1]], parent: KPI_DATA.parents[r[2]], ... }
```

Aujourd'hui les deux ordres correspondent exactement. Mais **rien ne le garantit** : si un
jour quelqu'un réordonne/ajoute une colonne dans `build_payload()` (Python) sans répercuter
exactement le même changement dans le littéral positionnel de `app.js` (JS), toutes les
données du site seraient silencieusement décalées (ex. `classification` lu à la place de
`socle`) — sans crash, sans message d'erreur, juste des chiffres et libellés faux. Aucun
test ne couvrirait cette régression : `scripts/verif_indicateurs.py` relit l'Excel
directement (jamais `site/data.js`), donc un bug de désérialisation côté JS lui est
totalement invisible (voir aussi point 4.3).

**Proposition (à valider)** : soit (a) faire lire `KPI_DATA.columns` par `app.js` pour
construire le mapping dynamiquement (`columns.indexOf("jhInterne")`, etc.) — élimine le
risque à la racine — soit (b), si la performance/simplicité positionnelle est préférée,
ajouter un contrôle de cohérence explicite au chargement (`console.assert` comparant
`KPI_DATA.columns` à la liste de clés attendue en dur côté JS) pour transformer un silence
dangereux en échec immédiat et visible.

### 1.3 — Contrôles de cohérence existants : solides, mais partiels
**Observation (positive)** — plusieurs fonctions

Le projet a déjà de bons réflexes : `renderParentTable` (Vue Département),
`renderCdvView`, `renderObcView`, `renderProjetView` comportent chacune un
`console.error`/`console.warn` de reconstitution de total. C'est une pratique saine et à
conserver — mais elle repose sur des `console.warn/error` qui **ne sont visibles que si
quelqu'un ouvre la console développeur**. Aucune de ces vérifications n'est remontée à
l'écran (bandeau d'alerte visible) ni n'existe en tant que test automatisé exécutable hors
navigateur.

**Proposition (à valider)** : a minima, documenter dans CLAUDE.md/README qu'il faut
consulter la console développeur après tout changement de code touchant l'agrégation
(déjà une pratique implicite du projet cette session, mais pas explicitée pour un futur
mainteneur) ; envisager, si l'effort se justifie, un unique test headless (voir point 4.3)
qui échoue si l'un de ces `console.error/warn` se déclenche sur un chargement par défaut.

---

## 2. Robustesse de l'export

### 2.1 — Lignes "incomplètes" (Nom/Activité/Parent manquant) : exclues silencieusement, sans comptage ni JH tracés
**BUG potentiel / RISQUE** — `scripts/export_data.py:379-397` (`load_rows`)

```python
for r in raw_rows:
    ...
    if not nom or not activite or not parent:
        continue          # <-- silencieusement ignorée, AUCUN compteur
    jh_interne = get(r, "jh_interne") or 0
    jh_at = get(r, "jh_at") or 0
    valid_total_interne += jh_interne   # accumulé APRES le filtre ci-dessus
    valid_total_at += jh_at
    if is_generic_placeholder_row(nom):
        excluded_generic["count"] += 1   # <-- celle-ci EST tracée et affichée
        ...
```

Contrairement à l'exclusion des lignes "Générique" (comptée, son JH est tracé, et affichée
explicitement à chaque export — `excluded_generic`), les lignes qui échouent au test
« Nom / Activité / Parent tous renseignés » sont **purement et simplement absentes de tout
compteur** : ni `count`, ni JH cumulé, aucune ligne de log dédiée. Le seul indice indirect
est la différence entre `raw_row_count` (toutes les lignes brutes lues) et le total
`records + excluded_generic["count"]` affiché en fin d'export — mais ce delta n'est **ni
calculé ni affiché** par `verify()`, donc personne ne le voit sans faire le calcul à la main.

**Scénario concret de risque** : si un futur export Sciforma contient une ligne avec un
`Nb JH interne` non nul mais un champ `Parent` vide (glitch d'export, ligne en cours de
saisie, etc.), ce JH disparaît des totaux du site **sans aucun avertissement** — à
l'inverse du principe déjà appliqué avec succès aux lignes "Générique" et aux "Non classé"
(qui, eux, sont comptés et affichés). C'est une incohérence de traitement entre deux
catégories d'exclusion qui devraient recevoir le même soin.

**Proposition (à valider)** : ajouter un compteur `excluded_incomplete = {"count": 0,
"jhInterne": 0.0, "jhAt": 0.0}` alimenté dans la branche `continue` ci-dessus (avant le
`continue`, en lisant JH même sur une ligne incomplète), affiché par `verify()` comme pour
`excluded_generic`, et intégré au contrôle `raw_row_count == len(records) +
excluded_generic["count"] + excluded_incomplete["count"]` (échec bloquant si ça ne
correspond pas — même exigence que les autres contrôles du fichier).

### 2.2 — `int(mois)` non protégé : une valeur non numérique provoque un crash Python brut
**RISQUE (mineur)** — `scripts/export_data.py:440`

```python
"mois": int(mois) if mois is not None else None,
```

Si la colonne `MOIS` contient un jour une valeur non convertible (texte, cellule fusionnée
mal lue, etc.), `int()` lève une `ValueError` non interceptée : le script s'arrête avec une
trace Python brute, pas avec le message `ECHEC : ...` clair et actionnable que le reste du
fichier prend soin de produire (colonnes manquantes, écarts de vérification). Incohérent
avec le soin apporté ailleurs à des messages d'erreur explicites.

**Proposition (à valider)** : encapsuler dans un `try/except ValueError` qui imprime un
message `ECHEC` identifiant la ligne fautive (numéro de ligne Excel, valeur brute lue) et
sort proprement en code 1 — plutôt qu'une trace de pile brute.

### 2.3 — Colonnes/activités inédites : déjà bien géré
**Observation (positive)** — `classify_groupe_activite`, `compute_type_projet`, etc.

Un nouveau `Parent` non reconnu tombe proprement dans `groupeActivite = None` → "Non
classé", **explicitement affiché** à chaque export (liste des Parents non classés, JH,
nombre de lignes). Une colonne source renommée/absente **arrête l'export avec un message
clair** listant la colonne manquante et les colonnes réellement présentes
(`load_rows`, section "ECHEC : colonne(s) attendue(s)..."). Ces deux mécanismes sont solides
et n'appellent pas de correction — à conserver tels quels.

### 2.4 — `GROUPES_ACTIVITE_REFERENCE_TOTALS` et les valeurs "Excel figées" de `verif_indicateurs.py` : maintenance manuelle obligatoire à chaque nouveau mois
**RISQUE (robustesse + maintenabilité)** — `scripts/export_data.py:184-199`, `scripts/verif_indicateurs.py` (nombreuses constantes `*_REFERENCE_TOTALS`/valeurs figées)

Ces tables de référence ont été des **valeurs de recalcul indépendant depuis l'Excel** tant
que l'ancien classeur KPI existait (formules `GETPIVOTDATA`). Depuis la migration vers le
fichier brut Sciforma (qui ne contient plus de TCD), ce ne sont plus des valeurs
indépendantes : ce sont des **instantanés figés au dernier export réussi**, comme documenté
honnêtement en tête de `verif_indicateurs.py`. Cela signifie concrètement que :

- **Chaque ajout d'un nouveau mois de données change mécaniquement ces totaux**, même en
  l'absence de tout bug — l'export **échouera systématiquement** (`sys.exit(1)` dans
  `verify()`) tant que quelqu'un n'aura pas recalculé et remplacé à la main les ~14 valeurs
  de `GROUPES_ACTIVITE_REFERENCE_TOTALS` (et les nombreuses valeurs similaires dans
  `verif_indicateurs.py` : `POLE_REFERENCE_TOTALS`, `OBC_REFERENCE_TOTALS_TOUS_MOIS`, CDV8,
  etc.).
- Le mainteneur dispose d'un signal exploitable (le message d'erreur affiche la valeur
  recalculée face à l'attendu), mais **rien n'automatise** la mise à jour — c'est un geste
  manuel, répété à chaque cycle mensuel, sur deux fichiers différents.
- Risque humain documenté et anticipé dans CLAUDE.md ("toujours identifier la cause exacte
  avant de corriger un écart") — bonne pratique affichée, mais qui repose entièrement sur la
  discipline du mainteneur : rien n'empêche techniquement un copier-coller aveugle de la
  nouvelle valeur recalculée dans l'erreur, ce qui masquerait un vrai bug de classification
  survenu le même mois.

**Proposition (à valider)** : envisager un mode `--refresh-references` (ou un script
séparé) qui recalcule et réécrit automatiquement ces tables de constantes après une
vérification manuelle explicite de l'utilisateur (ex. "les totaux ont bien changé
uniquement parce qu'un nouveau mois a été ajouté, pas parce qu'un Parent a changé de
groupe") — pour transformer une édition manuelle sujette à erreur de copier-coller en une
régénération outillée, tout en gardant un geste de validation humaine explicite avant
d'écraser les anciennes valeurs.

---

## 3. Duplication / sources de vérité multiples

### 3.1 — Logique d'agrégation dupliquée en deux langages (JS ↔ Python), synchronisation manuelle
**RISQUE (structurel)** — `site/js/app.js` vs `scripts/verif_indicateurs.py`

`verif_indicateurs.py` réimplémente à la main, en Python, un port de `sumJH`, `byMonth`,
`groupSum`, `filterByCdv`, `socleBuckets`, `computeObcItems`, `projetAlertStatus`,
`moisEcart`, etc. C'est une démarche déjà réfléchie (le fichier explique vouloir un code
"volontairement différent" pour la partie "Excel" de référence, afin de ne pas reproduire
aveuglément un bug commun) — mais la partie "site" du fichier, elle, est un **portage
manuel** de la logique JS, qui doit être tenu à jour à la main à chaque évolution de
`app.js`. Rien ne garantit que ce portage reste fidèle : un changement de règle dans
`projetAlertStatus` (JS) qui ne serait pas répercuté à l'identique dans
`site_projet_alert_status` (Python) passerait totalement inaperçu — les deux calculs
diffèreraient silencieusement, et `verif_indicateurs.py` continuerait de reporter "OK" en
comparant deux logiques désormais divergentes entre elles plutôt que vs une vérité externe.

**Proposition (à valider)** : pas de solution simple sans changer d'architecture (le projet
est volontairement multi-langage, JS pour le site statique, Python pour l'export). A minima,
ajouter un commentaire de rappel bien visible en tête de chaque fonction JS "source de
vérité" (`projetAlertStatus`, `socleBuckets`, `computeObcItems`...) renvoyant explicitement
vers sa contrepartie Python à maintenir en synchronisation, pour réduire le risque d'oubli
lors d'une future modification.

### 3.2 — Palette et règles de regroupement : déjà bien centralisées — à noter comme référence
**Observation (positive)**

Contrairement au risque ci-dessus, la charte graphique (couleurs CDV, groupes d'activité,
statuts) et les tables de regroupement (`GROUPES_ACTIVITE`, `BASCULES_POLE_OGUR`) sont
proprement centralisées en un seul endroit, avec des commentaires explicites interdisant
toute redéfinition ailleurs (vérifié par une recherche exhaustive des couleurs codées en dur
dans `style.css` — aucune violation trouvée). C'est un point fort du projet, à préserver
comme modèle pour toute nouvelle règle de ce type (cf. proposition 2.4 qui suit ce même
principe).

### 3.3 — `KPI_DATA.columns` non exploité (déjà détaillé en 1.2)
Renvoi au point 1.2 ci-dessus : c'est aussi, structurellement, un cas de "deux sources de
vérité" (l'ordre déclaré dans `columns` vs l'ordre réellement utilisé en dur dans `app.js`)
qui ne sont reliées par aucune vérification automatique.

---

## 4. Maintenabilité du code

### 4.1 — `site/js/app.js` : un unique fichier de 3700+ lignes, toutes vues et responsabilités confondues
**AMÉLIORATION**

Agrégation, rendu de graphiques, rendu de tableaux, navigation, export PNG et génération
PPTX cohabitent dans une seule IIFE. Le code interne est globalement propre et bien
commenté, mais la taille rend la navigation et la revue plus coûteuses qu'elles ne
devraient l'être (ex. retrouver une fonction précise nécessite un `grep`, pas une
exploration de dossier).

**Contrainte à respecter** : le site doit continuer à fonctionner en `file://` sans serveur
— les modules ES (`<script type="module">`) sont **bloqués par CORS** sous `file://` dans
Chrome/Edge et ne sont donc pas une option viable ici.

**Proposition (à valider)** : découpage en plusieurs fichiers `<script>` classiques (non
modules), chargés dans l'ordre depuis `index.html`, partageant un espace de noms global
existant (ex. `js/agg.js`, `js/charts.js`, `js/views-dept.js`, `js/views-projet.js`,
`js/pptx.js`) — fonctionne nativement en `file://` sans changer l'architecture. Chantier
non trivial (beaucoup de fonctions partagées), à ne considérer que si la taille actuelle
gêne réellement le travail au quotidien — pas urgent.

### 4.2 — `buildPresentationSlides` : fonction unique très longue (~260 lignes) mêlant 5 responsabilités
**AMÉLIORATION** — `site/js/app.js` (fonction `buildPresentationSlides`)

Construit successivement les chiffres clés partagés, capture 6 graphiques hors-écran, puis
construit les 5 slides avec leur mise en page respective, dans une seule fonction avec de
nombreuses variables locales à portée large. Fonctionnel et déjà testé, mais toute
modification future (ex. ajouter une 6e slide) demande de lire l'ensemble de la fonction.

**Proposition (à valider)** : extraire chaque slide dans sa propre fonction
`buildSlideXxx(pptx, ctx)` recevant un contexte partagé (chiffres clés, images capturées) —
purement organisationnel, aucun changement de comportement. Effort modéré, à faire au
prochain chantier touchant cette zone plutôt que dans un commit dédié isolé.

### 4.3 — Aucun test JS/navigateur committé dans le dépôt
**RISQUE (maintenabilité + non-régression)**

Tous les tests "bout en bout" observés pendant les sessions précédentes (chargement réel de
`site/data.js` + `site/js/app.js` en Edge headless, vérification des tuiles, génération
PPTX réelle) vivent uniquement dans un répertoire `scratchpad` **temporaire, propre à la
session en cours** — aucun fichier de ce type n'existe dans le dépôt (`c:\DATAVIZ`
lui-même). Résultat : `scripts/verif_indicateurs.py` est le seul test **committé**, et il ne
vérifie que la chaîne Python (Excel → `export_data.py`) — jamais la chaîne JS réellement
exécutée par un utilisateur (`site/data.js` → `site/js/app.js` → DOM). Un bug purement côté
JS (ex. le risque du point 1.2) ne serait détecté par aucun test versionné.

**Proposition (à valider)** : committer un harnais de test minimal réutilisable (ex.
`scripts/test_site_regression.html` + instructions d'exécution via Edge/Chrome headless
dans le README) reprenant le principe déjà éprouvé cette session (charge `data.js`/`app.js`
réels, vérifie un jeu de valeurs de référence par vue, échoue si un `console.error/warn`
apparaît) — capitaliserait un outil déjà construit plusieurs fois "à la main" en session
plutôt que de le reconstruire à chaque fois.

### 4.4 — Nommage globalement bon, quelques évolutions de terminologie à surveiller
**AMÉLIORATION (mineure)**

Le nommage est cohérent dans l'ensemble (`byParent`, `filterByCdv`, `projetLineJH`...). Un
point mineur : `deptGroupAccentAttrs`/`groupAccentAttrs` (deux fonctions très proches, l'une
spécifique à la Vue Département post-consolidation) pourraient prêter à confusion pour un
nouveau lecteur qui ne sait pas laquelle appeler dans un contexte donné — déjà bien
commenté in situ, donc risque faible, mais pourrait bénéficier d'un renommage légèrement
plus distinctif (ex. `groupAccentAttrsConsolidated`) si une 3e variante devait un jour
apparaître.

---

## 5. Qualité des livrables (site + PPT)

### 5.1 — Site : cohérent avec la charte, accessible, déjà bien traité
**Observation (positive)**

Contrastes WCAG vérifiés et documentés, palette centralisée, badges textuels en plus de la
couleur pour les alertes (accessibilité + export N&B), export PNG/PPTX déjà soigné
(fond opaque, haute résolution). Rien à signaler comme défaut majeur ici — les efforts des
sessions précédentes sur ce point sont solides.

### 5.2 — PPT : notes d'analyse automatiques riches, mais aucune trace/historique d'une génération à l'autre
**AMÉLIORATION** — `buildProjetsSlideNote` et consorts

Les notes signalent explicitement leurs propres limites ("un seul instantané ne permet pas
de dire si la situation s'aggrave ou se résorbe : seule une comparaison avec une génération
antérieure du PPT le permettrait" — déjà écrit dans le code). C'est honnête et bien géré,
mais confirme un vrai manque fonctionnel : rien ne conserve d'un mois sur l'autre un
historique des générations passées pour permettre justement cette comparaison.

**Proposition (à valider, hors périmètre technique immédiat)** : si cette comparaison
mois-sur-mois des alertes devient un besoin réel, il faudrait soit conserver un petit
fichier d'historique (nombre d'alertes par génération, horodaté) à côté de `site/data.js`,
soit accepter la limite actuelle telle quelle (déjà transparente dans les notes).

### 5.3 — Aucune information de version/traçabilité sur le PPT généré au-delà de la date
**AMÉLIORATION (mineure)**

Le PPT affiche la date de génération mais pas, par exemple, un identifiant de la version des
données sources (nom de fichier Sciforma + date de génération de `site/data.js`, déjà
présents dans `KPI_DATA.meta`). Utile si plusieurs PPT sont générés le même jour à partir de
jeux de données différents (ex. après une correction de l'export) — actuellement rien ne
permet de les distinguer a posteriori à l'œil.

**Proposition (à valider)** : ajouter `KPI_DATA.meta.generatedAt` (déjà disponible) au pied
de chaque slide ou à la slide de titre, en plus de la date de génération du PPT elle-même.

---

## 6. Cohérence documentation / code

### 6.1 — `README.md` est très largement obsolète par rapport à l'état réel du code
**BUG documentaire (sévère)** — `README.md`

Le fichier décrit un état du projet antérieur à plusieurs refontes majeures déjà actées
dans `CLAUDE.md` :

- Présente `KPI_2026_en cours.xlsx` comme **la** source principale du site (« La
  quasi-totalité des données vient de l'onglet Historisation Sciforma [du classeur KPI] »)
  — alors que la source de vérité actuelle est le fichier brut
  `sciforma-print60012818.xlsx`, onglet "Sciforma" (le classeur KPI ne sert plus qu'au seul
  budget annuel validé). `README.md:1-3, 61-65, 100-104` sont à réécrire entièrement sur ce
  point.
- Documente une **« Vue Socle (Objet de coût) »** comme vue existante — cette vue a été
  **supprimée** (remplacée par "État du consommé par OBC"), fait explicitement documenté
  dans `CLAUDE.md` (section "Vue Socle supprimée").
- Ne mentionne ni la Vue Projet dans son état actuel réel (alertes, recherche, tableau
  détaillé, filtre CDV de premier niveau...), ni le regroupement par groupe d'activité, ni
  la génération de présentation PowerPoint (fonctionnalité majeure du site, absente du
  README), ni `docs/`, ni `scripts/verif_indicateurs.py`.
- La section "Structure" ne liste pas `js/vendor/chartjs-plugin-datalabels.umd.js`,
  `js/vendor/pptxgenjs.umd.js`, ni le dossier `docs/`, ni `scripts/verif_indicateurs.py`.
- Le statut d'implémentation affiché ("La Vue Projet... restent à implémenter") est
  **complètement dépassé** : tout est aujourd'hui implémenté.

**Impact concret** : quiconque découvre le projet via `README.md` (point d'entrée naturel
d'un dépôt) se fait une image fausse et datée du projet, contredite par `CLAUDE.md` qu'il
faut aussi lire pour avoir l'état réel — source de confusion évitable.

**Proposition (à valider)** : réécrire `README.md` pour qu'il redirige clairement vers
`CLAUDE.md` comme documentation de référence à jour (ou fusionner son contenu utile —
essentiellement les instructions "comment consulter/mettre à jour le site" — dans une
version courte alignée sur l'état actuel), plutôt que de maintenir deux documents
concurrents qui divergent avec le temps.

### 6.2 — `docs/referentiel_indicateurs.md` et `docs/plan_implementation.md` : figés à un instant T antérieur à la migration Sciforma, non réactualisés
**AMÉLIORATION (documentaire)**

Ces deux documents analysent encore le **classeur KPI retravaillé** (mentions de TCD Excel,
`GETPIVOTDATA`, Power Pivot, `DISTINCTCOUNT`...) qui n'est plus la source principale depuis
la migration vers le fichier brut Sciforma (actée et documentée dans `CLAUDE.md`). Ce n'est
pas nécessairement un problème si ces documents sont assumés comme des **archives
historiques** du travail de cadrage initial (ils se présentent eux-mêmes comme un
diagnostic à un instant donné, "aucun fichier de code n'a été modifié pour produire ce
document") — mais rien dans ces fichiers ni dans `CLAUDE.md` n'indique explicitement qu'ils
sont désormais des documents **historiques/gelés** plutôt que des références vivantes.
Certains points qu'ils listent comme "À IMPLÉMENTER" ou "AMBIGU" (ex. pôle OGUR comme axe de
regroupement, courbe multi-OBC) sont d'ailleurs toujours vrais aujourd'hui — donc les
documents restent partiellement utiles, mais un lecteur pressé pourrait se fier à une
valeur de référence Excel qui n'existe plus dans le fichier actuel.

**Proposition (à valider)** : ajouter un bandeau en tête de ces deux fichiers précisant
explicitement leur statut ("document de cadrage historique, antérieur à la migration vers
le fichier brut Sciforma — les items encore listés comme À IMPLÉMENTER dans
`CLAUDE.md`/`docs/plan_implementation.md` restent d'actualité, mais les valeurs Excel
citées ne sont plus vérifiables sur le fichier source actuel").

### 6.3 — `CLAUDE.md` lui-même : à jour et fiable sur le code vérifié cette session
**Observation (positive)**

Contrairement aux deux documents ci-dessus, `CLAUDE.md` a été confronté ligne à ligne au
code réel pendant cet audit (regroupement par groupe d'activité, palette CDV, génération
PPT, colonnes reconstruites, bascules manuelles...) : **aucun écart matériel trouvé** entre
ce que `CLAUDE.md` décrit et ce que fait réellement le code aujourd'hui. C'est le document
qui doit rester la référence vivante — les propositions ci-dessus (6.1, 6.2) visent
justement à éviter que `README.md`/`docs/*.md` ne continuent de diverger silencieusement de
cette référence à jour.

Deux micro-écarts mineurs relevés, sans gravité :
- Le correctif "ligne la plus récente" sur `parent` dans `build_project_lines` (fix
  "Activités Post Projets" appliqué cette session) et les corrections de contraste
  swatch/texte (Vue Projet) ne sont pas encore documentés dans `CLAUDE.md`, alors que la
  pratique établie du projet est d'y documenter ce type de règle de calcul non triviale.
  Léger oubli de mise à jour, à corriger par cohérence avec le reste du fichier (pas
  demandé explicitement par l'utilisateur jusqu'ici, à confirmer).

---

## Synthèse priorisée

### Priorité 1 — Cohérence des données (fausse les indicateurs)
| # | Item | Impact | Effort |
|---|---|---|---|
| 1.1 | 3 méthodes de comptage "projets distincts" coexistent (Vue Département / Vue CDV / Vue Projet) | **Élevé** — chiffres visiblement différents d'une vue à l'autre pour le même filtre, sans explication visible | Faible pour dédupliquer 1.1.2 (appel direct à `distinctProjectCount`) ; moyen si harmonisation complète des définitions décidée |
| 1.2 | `KPI_DATA.columns` non exploité — mapping positionnel JS non protégé | Élevé si régression future (données massivement fausses, silencieuses) ; nul aujourd'hui | Faible (assertion de contrôle) à moyen (lecture dynamique) |

### Priorité 2 — Robustesse de l'export
| # | Item | Impact | Effort |
|---|---|---|---|
| 2.1 | Lignes incomplètes (Nom/Activité/Parent) exclues sans comptage ni JH tracé | Moyen — perte silencieuse de JH possible si Sciforma produit un jour ce cas | Faible (ajouter un compteur + une ligne d'affichage, même patron que `excluded_generic`) |
| 2.4 | Tables de référence figées à mettre à jour manuellement à chaque nouveau mois (export + verif) | Moyen — bloque l'export tant que non corrigé (fail-safe, mais coûteux en temps humain chaque mois) | Moyen (script d'assistance à la mise à jour) |
| 2.2 | `int(mois)` non protégé | Faible (cas rare) | Faible |

### Priorité 3 — Maintenabilité
| # | Item | Impact | Effort |
|---|---|---|---|
| 4.3 | Aucun test JS committé dans le dépôt (seulement Python côté export) | Moyen — les régressions JS pures ne sont jamais détectées automatiquement | Faible à moyen (committer un harnais déjà éprouvé en session) |
| 3.1 | Logique dupliquée JS/Python (`verif_indicateurs.py` porte manuellement la logique de `app.js`) | Moyen (risque de divergence silencieuse dans le temps) | Faible (commentaires croisés) à élevé (unification réelle, hors de portée sans changer l'architecture) |
| 4.1 / 4.2 | `app.js` monolithique (3700+ lignes) / `buildPresentationSlides` très long | Faible à moyen — coût de lecture/revue, pas de bug actuel | Moyen à élevé, à ne faire que si la taille gêne réellement |

### Priorité 4 — Documentation
| # | Item | Impact | Effort |
|---|---|---|---|
| 6.1 | `README.md` largement obsolète (vue supprimée, ancienne source, statut d'implémentation dépassé) | Élevé pour un nouveau lecteur (image fausse du projet) | Faible (réécriture ciblée ou redirection vers CLAUDE.md) |
| 6.2 | `docs/referentiel_indicateurs.md` / `plan_implementation.md` non marqués comme historiques | Faible à moyen (confusion possible sur des valeurs Excel obsolètes) | Très faible (bandeau d'avertissement en tête de fichier) |
| 6.3 | Micro-oublis de documentation dans `CLAUDE.md` (2 correctifs récents non documentés) | Faible | Très faible |

### Priorité 5 — Esthétique / livrables
| # | Item | Impact | Effort |
|---|---|---|---|
| 5.2 / 5.3 | Pas d'historique inter-génération PPT, pas d'identifiant de version des données sur le PPT | Faible | Faible (5.3) à élevé (5.2, nécessite un mécanisme de persistance nouveau) |

---

*Aucune modification n'a été apportée au projet pour produire cet audit. Toutes les
propositions ci-dessus sont en attente de votre décision avant implémentation.*
