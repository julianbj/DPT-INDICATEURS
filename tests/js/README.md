# Tests JS du site (SPEC-0003 à SPEC-0007) — interface attendue

Ces tests ont été écrits depuis les specs et les fiches d'écran ([ECR-001](../../docs/ecrans/ECR-001-coquille-du-site.md), [ECR-002](../../docs/ecrans/ECR-002-vue-departement.md)), avant le code. Ils tournent sous `node --test` (`mise run test:js`), sans npm ni dépendance ([ADR-0002](../../docs/decisions/0002-refonte-table-de-faits-python-et-site-statique.md), [ADR-0005](../../docs/decisions/0005-test-de-l-affichage-par-faux-dom.md)). L'interface ci-dessous est celle que les tests appellent : à implémenter telle quelle.

Ne pas modifier les fichiers `*.test.js` pour les faire passer. Le faux DOM (`faux_dom.js`) peut gagner une méthode réellement utilisée par l'affichage, en restant minimal ; il n'implémente jamais `innerHTML`, `outerHTML`, `insertAdjacentHTML` ni `document.write` (M-16).

## Fichiers

| Fichier | Rôle |
|---|---|
| `faux_dom.js` | faux DOM minimal écrit à la main ; aides `choisir`, `cliquer`, `serialiser`, `visibles`, `texte` |
| `double_chart.js` | double de Chart.js et de chartjs-plugin-datalabels : enregistre les graphiques, déclenche les clics de barre et de légende |
| `vue_cdv.test.js`, `navigation_cdv.test.js` | Vue CDV (SPEC-0005, [ECR-003](../../docs/ecrans/ECR-003-vue-cdv.md)) : modèle de vue, puis couche DOM (ECR-003 RN-1 à RN-10, ECR-001 RN-2 révisée) |
| `vue_collaborateur.test.js`, `navigation_collaborateur.test.js`, `vue_prestataire.test.js`, `navigation_prestataire.test.js` | Vues Collaborateur et Prestataire (SPEC-0008, SPEC-0009) et ouverture d'une vue depuis une autre (ECR-001 RN-6) : sections dédiées ci-dessous |
| `regression_theme.test.js` | régression : textes des graphiques illisibles en thème sombre (thème injecté par `document.defaultView`) |
| `outils.js` | chargement des scripts du site, horloge injectée, lignes synthétiques, encodage d'un bloc, formats attendus |
| `donnees/reference_croisee.json` | fichier de référence croisée Python→JS, **produit par Python** (`indicateurs.reference.reference_croisee()`), versionné (SPEC-0003 CA-35, CA-36) ; à régénérer depuis la racine du dépôt par `uv run python -m indicateurs.reference` après une modification du jeu synthétique, des requêtes ou de l'encodage (le test pytest `test_fichier_de_reference_a_jour` échoue tant qu'il est périmé) |

## Sources du site (`src/indicateurs/site/`)

`gabarit.html`, `style.css`, `moteur.js`, `affichage.js`, `vendor/` (copies de Chart.js et de chartjs-plugin-datalabels et `vendor/versions.toml`). Les fichiers JS du site sont des **scripts classiques** (aucun `import` ni `export` ES). Chacun se termine par :

```js
if (typeof module !== 'undefined' && module.exports) module.exports = X; else globalThis.NomGlobal = X;
```

(ou équivalent : sous Node, `require` rend l'API ; chargé comme script classique, l'API est une variable globale.)

## `moteur.js` — SRV-011, global `MoteurIndicateurs`

`agreger(lignes, requete) → resultat`

- `lignes` : tableau d'objets (une ligne décodée par élément) ;
- `requete` : `{ filtres?: { <colonne>: valeur | valeur[] }, regrouper?: string[], distincts?: string[] }` ; une valeur seule filtre par égalité stricte, un tableau par appartenance ; plusieurs colonnes se combinent par « et » ;
- `resultat` : `{ total: { jh_interne, jh_at, distincts: { <colonne>: n } }, groupes: [ { cle: [valeurs dans l'ordre de regrouper], jh_interne, jh_at, distincts: { <colonne>: n } } ] }` ; sans `regrouper`, `groupes` est vide ; l'ordre des groupes est libre ;
- les comptes de `distincts` ignorent `""`, `null` et `undefined` ;
- une colonne inconnue (filtre, regroupement ou compte) lève une exception.

## `affichage.js` — global `AffichageIndicateurs`

### Décodage (SRV-012)

- `decoderTable(tableEncodee) → lignes[]` ;
- `decoder(texteJson) → { version, meta, table, effectifs, indicateurs, budget_obc }` ; lève une exception si le texte n'est pas un bloc lisible.

**Bloc de données** (`<script type="application/json" id="donnees">`, fixé aussi dans la docstring de `tests/conftest.py`) :

```
{ "version": "nominatif" | "public",
  "meta": { "date_generation": "13/11/2026 à 14:05",
            "periode": { "premier": "AAAA-MM" | "", "dernier": "AAAA-MM" | "" },   (public : mois publiés)
            "mois_non_publies": ["AAAA-MM", ...]   (public seulement, ordre chronologique, [] si aucun),
            "sources": { "charges" | "planif" | "budget_obc" | "bascules":
                         { "sha256": "<64 hex>", "date_modification": "AAAA-MM-JJ", "fichier": "<nom>" (nominatif seulement) } } },
  "table": { "colonnes": [...], "dictionnaires": { <colonne texte>: [valeurs distinctes] }, "lignes": [[...], ...] },
  "effectifs": [ { "annee_mois": "AAAA-MM" | null, "pole": "<libellé public>" | null, "effectif": n } ]   (public seulement ; null = tous)
  "indicateurs": {...}, "budget_obc": [...] }
```

Une cellule d'une colonne présente dans `dictionnaires` est l'indice de sa valeur dans le dictionnaire ; une autre cellule est la valeur elle-même (nombre, booléen, `null`). Toute colonne qui contient du texte est encodée par dictionnaire. La table porte aussi les colonnes d'affichage `regroupement_departement`, `ordre_regroupement`, `ordre_parent` (SPEC-0004 section 7). La Vue Département n'exige rien du contenu de `indicateurs` ni de `budget_obc` (les tests de l'affichage passent `{}` et `[]`).

### Formats et couleurs (SPEC-0003 section 10)

- `formaterJH(n)` (une décimale, fr-FR), `formaterEntier(n)`, `formaterPart(valeur, total)` (`"37 %"`, `"0 %"` si total nul) ;
- `libelleMois("2026-09") → "Septembre 2026"` ;
- `couleurCdv(n) → "var(--cdv-n)"` ; `couleurGroupe(nom) → couleur CSS` ;
- `contrasteTexte("#RRGGBB") → "blanc" | "quasi-noir"` (meilleur contraste WCAG).

L'ordre et la palette des 14 groupes d'activité sont connus de `affichage.js` (affichage seulement, SPEC-0003 section 10).

### Modèle de la Vue Département (fonctions pures, SPEC-0004)

- `etatInitialDepartement() → { periode: null, pole: null, perimetre: "tous", deplies: [], tri: {} }` ;
  `periode` / `pole` : `null` = tous ; `perimetre` : `"tous" | "cdv" | "hors_cdv"` ; `deplies` : chemins dépliés, `["PIN"]` (niveau 1) ou `["PIN", "<activite>"]` (niveau 2) ; `tri` : `{ "2" | "3": { colonne, sens: "asc" | "desc" } }`, absent = Total JH décroissant ;
- `modeleDepartement(donnees, etat, moteur) → modele` ; `donnees` comme rendu par `decoder` ; `moteur` est injecté (les tests passent le vrai moteur ou un double) :

```
modele.filtres.periode, modele.filtres.pole : [{ valeur: null | string, libelle }]
modele.indication : string ; modele.mention_cumul_partiel : string | null
modele.tuiles : { total_jh, jh_interne, jh_at, part_at, effectif, regroupements, activites }   (chaînes affichées)
modele.groupes : { parts: [{ groupe, total, etiquette: bool, couleur }], total }               (« Non classé » pour le groupe vide)
modele.parents : { barres: [{ parent, regroupement_departement, jh_interne, jh_at }] }
modele.evolution : { barres: [{ annee_mois, libelle, jh_interne, jh_at }], totaux_affiches: bool }
modele.tableau : { mois: [AAAA-MM], message: string | null, alerte: string | null, lignes: [ligne1] }
  ligne1 : { cle, libelle, nature, projets, jh_interne, jh_at, total, part, mois: { AAAA-MM: texte }, fond, texte,
             deplie, alerte, activites: null | [ligne2] }
  ligne2 : { activite, nature, objet_cout, effectif, jh_interne, jh_at, total, part, mois, depliable, deplie, alerte,
             collaborateurs: null | [ligne3] }
  ligne3 : { id_collaborateur, nom, pole, part, jh_interne, jh_at, total, mois }
modele.classement : null (public) | [{ id_collaborateur, nom, jh_interne, jh_at, total }]
```

Les `jh_*` et `total` des lignes sont des nombres ; `part`, les cellules de `mois` et `effectif` sont des textes affichés. `cle` d'une ligne de niveau 1 = sa valeur de `regroupement_departement`.

- `cibleBarre(modele, rang) → { cle } | { message }` : clic sur la barre de rang `rang` de `modele.parents.barres` (SPEC-0004 CA-26).

### Couche DOM

`demarrer(document, { moteur, Chart, ChartDataLabels, horloge })` lit `#donnees`, décode et rend la navigation et la vue dans `#application`. `horloge` fournit `setTimeout` / `clearTimeout` (surlignage de 2,6 s). Dans le navigateur, le script appelle lui-même `demarrer(document, { moteur: MoteurIndicateurs, Chart, ChartDataLabels, horloge: window })` ; sous `require`, il ne démarre rien.

**Thème (SPEC-0003 section 10, ECR-001).** Les couleurs des graphiques posées sur le fond de la page (graduations, légendes, total des piles, grilles) sont lues dans `document.defaultView.getComputedStyle(document.body)` : `color` (texte) et la variable `--neutre-bordure` (grilles), recopiées dans `Chart.defaults.color` et `Chart.defaults.borderColor`. `demarrer` écoute l'événement `change` de `document.defaultView.matchMedia('(prefers-color-scheme: dark)')` : il relit ces couleurs et redessine les graphiques (`update()`). Le faux DOM n'a pas de `defaultView` : un test qui simule un thème pose lui-même `document.defaultView = { getComputedStyle, matchMedia }` (voir `regression_theme.test.js`) ; sans `defaultView`, les couleurs par défaut du double restent inchangées.

**Coquille (ECR-001, révision du 2026-11-13).** La page fournit, hors de `#application`, un élément `header` qui contient `#sous-titre` (texte initial du gabarit : « Chargement des données… ») et un `footer#pied` ; les tests de la coquille construisent ces éléments eux-mêmes dans le faux DOM. `demarrer` :

- écrit la période dans `#sous-titre` : « Données de <mois> à <mois> » (`Septembre 2026`), ou « aucune donnée » quand `meta.periode.premier` est vide ;
- en version publique, quand `meta.mois_non_publies` n'est pas vide, crée dans `header` la mention « Mois non publiés : <mois>, <mois> » (mois au format `Septembre 2026`, ordre chronologique, séparés par une virgule et une espace) ; sinon, et toujours en version nominative, aucun texte « Mois non publiés » n'est affiché ;
- si une erreur survient pendant le premier rendu (moteur, double de Chart.js ou affichage qui lève), affiche le même message que pour des données illisibles à la place des vues, n'affiche aucune vue même partielle, et `#sous-titre` ne dit plus « Chargement des données… » (RN-5).

Points d'accroche lus par les tests :

| Élément | Sélecteur |
|---|---|
| période de l'en-tête | `#sous-titre` |
| mention des mois non publiés | texte visible dans `header` |
| entrée de navigation | `nav [data-vue]` (`data-vue="departement"`, puis `data-vue="cdv"` depuis SPEC-0005) ; entrée active : `aria-current="page"` |
| contenu de la Vue Département | `[data-vue-contenu="departement"]` |
| filtres Période, Pôle OGUR | `select[data-filtre="periode"]`, `select[data-filtre="pole"]` ; option « tous » : `value=""` |
| périmètre de regroupements | `button[data-perimetre="tous" \| "cdv" \| "hors_cdv"]` ; actif : `aria-pressed="true"` |
| indication, mention de cumul partiel | `[data-indication]`, `[data-mention-cumul]` |
| tuile | `[data-tuile="total_jh" \| "jh_interne" \| "jh_at" \| "part_at" \| "effectif" \| "regroupements" \| "activites"] [data-valeur]` |
| graphiques | `canvas[data-graphique="groupes" \| "parents" \| "evolution"]` ; libellés du graphique `parents` = valeurs de `parent` ; clic sur une barre : `options.onClick` |
| lignes du tableau | `tr[data-niveau="1" \| "2" \| "3"][data-cle="<regroupement \| activite \| id_collaborateur>"]` ; dépliée : `aria-expanded="true"` ; surlignée : classe `surligne` |
| en-têtes triables | `tr[data-entete="2" \| "3"] th[data-tri="activite" \| "objet_cout" \| "effectif" \| "jh_interne" \| "jh_at" \| "total"]` |
| classement | `[data-section="classement"] tr[data-collaborateur="<id>"]` |

Les messages (données illisibles, ligne non visible, sélection vide, écart de cohérence) sont cherchés par leur texte. Un élément masqué (`hidden` ou `style.display = "none"`) compte comme absent.

## Vue CDV (SPEC-0005, ECR-003) — ajouts à l'interface

Fixés par les tests `vue_cdv.test.js` et `navigation_cdv.test.js`, écrits avant le code, sur le modèle de la Vue Département.

### Données

La table embarquée porte, dans les deux versions, la colonne d'affichage `libelle_activite` (SPEC-0005 section 8, calculée en Python, encodée par dictionnaire). Les lignes synthétiques des tests la fournissent : `ligne()` et `lignePublique()` de `outils.js` la posent toujours (valeur fournie, sinon déduite d'`activite` et de `code_projet` selon la règle de la section 8), et `encoderTable()` / `bloc()` l'encodent par dictionnaire ; le décodage (SRV-012) peut donc l'exiger. Le JS du site ne la recalcule jamais.

### Modèle de la Vue CDV (fonctions pures)

- `etatInitialCdv() → { periode: null, pole: null, perimetre: "tous", regroupements: "cdv", deplies: [], tri: {} }` ;
  `perimetre` : `"tous" | "projets" | "hors_projets"` ; `regroupements` : `"tous" | "cdv" | "hors_cdv"` ; `deplies` : `[parent]` (bloc) ou `[parent, activite]` (activité) ; `tri` : `{ "2" | "3": { colonne, sens: "asc" | "desc" } }`, absent = Total JH décroissant. Colonnes triables : niveau 2 `code`, `activite` (ordre de `libelle_activite`), `nature`, `objet_cout`, `effectif` (nominatif seulement), `jh_interne`, `jh_at`, `total` ; niveau 3 `nom`, `pole`, `jh_interne`, `jh_at`, `total`.
- `modeleCdv(donnees, etat, moteur) → modele` :

```
modele.filtres.periode, modele.filtres.pole : [{ valeur: null | string, libelle }]   (identiques à la Vue Département)
modele.indication : string ; modele.mention_cumul_partiel : string | null
modele.tuiles   : { activites, regroupements, jh_interne, jh_at, total_jh }   (chaînes affichées)
modele.libelles : { activites, regroupements, jh_interne, jh_at, total_jh }   (« Projets distincts », « Total JH (projets) »…)
modele.parents  : { barres: [{ parent, jh_interne, jh_at }] }                 (graphique JH par CDV, ordre ordre_parent)
modele.repartition : { parts: [{ parent, cdv, total, etiquette: bool, couleur }], total,
                       legende: "X JH représentées", contexte: "<périmètre> · <mois>[ · pôle <pôle>]" }
modele.focus : { socles: n, autres: n, couleurs: { socles, autres }, legende: [string, string] | null, message: string | null }
modele.evolution : { axe: [{ parent, libelle: "CDV <n>" }],
                     series: [{ annee_mois, libelle, couleur: "#RRGGBB", valeurs: [n par entrée de l'axe], infobulles: [texte par entrée de l'axe] }],
                     etiquettes: bool }
modele.tableau : { mois: [AAAA-MM], message: string | null, alerte: string | null, blocs: [bloc] }
  bloc       : { cle (= parent), badge: "CDV" | "Transverse", resume ("X JH — N activité(s)" | "… projet(s)"),
                 jh_interne, jh_at, total, fond, texte, deplie, alerte, activites: null | [activite] }
  activite   : { cle (= activite), code, activite (= libelle_activite), nature, objet_cout, effectif (texte, « — » en public),
                 jh_interne, jh_at, total, mois: { AAAA-MM: texte }, depliable, deplie, alerte, collaborateurs: null | [collaborateur] }
  collaborateur : { id_collaborateur, nom, pole, jh_interne, jh_at, total, mois }
```

Les `jh_*`, `total`, `socles`, `autres` et `valeurs` sont des nombres ; les autres valeurs affichées sont des textes. Couleurs : une part de CDV vaut `var(--cdv-n)` ou sa valeur hexadécimale, le ton neutre est celui de « Non classé » (`couleurGroupe("Non classé")`) ou une variable `--neutre-…` ; le fond d'un bloc de CDV vaut `var(--cdv-n)`, celui d'un bloc transverse le fond de son groupe dans la Vue Département.

**Contrôle de cohérence (CA-28).** Les tests remplacent le moteur par un double qui fausse le premier groupe des requêtes d'un niveau. Chaque niveau du détail prend donc ses totaux dans sa propre requête : niveau 1, `regrouper` contient `parent` sans `activite` ni `id_collaborateur` ; niveau 2, `activite` sans `id_collaborateur` ; niveau 3, `id_collaborateur` (`annee_mois` peut s'y ajouter). Le total de la sélection vient de `resultat.total`, ou d'une requête sans `regrouper`.

- `ciblePart(modele, rang) → { cle } | { message }` : clic sur la part de rang `rang` de `modele.repartition.parts` ;
- `cibleBarreCdv(modele, rang) → { cle } | { message }` : clic sur la barre de rang `rang` de `modele.parents.barres`.

### Couche DOM

`demarrer` rend les deux entrées de navigation et la Vue Département. La Vue CDV s'affiche au clic sur son entrée. Une seule vue est visible à la fois ; l'autre est masquée (`hidden` ou `display: none`) ou retirée. Une vue retrouve son état quand on y revient (ECR-001 RN-2). Les tests cherchent les éléments **dans** le conteneur de la vue affichée.

| Élément | Sélecteur (dans `[data-vue-contenu="cdv"]`) |
|---|---|
| contenu de la Vue CDV | `[data-vue-contenu="cdv"]` |
| filtres Période, Pôle OGUR | `select[data-filtre="periode"]`, `select[data-filtre="pole"]` ; option « tous » : `value=""` |
| périmètre | `button[data-perimetre="tous" \| "projets" \| "hors_projets"]` ; actif : `aria-pressed="true"` |
| regroupements | `button[data-regroupements="tous" \| "cdv" \| "hors_cdv"]` ; actif : `aria-pressed="true"` |
| indication, mention de cumul partiel | `[data-indication]`, `[data-mention-cumul]` |
| tuile | `[data-tuile="activites" \| "regroupements" \| "jh_interne" \| "jh_at" \| "total_jh"]`, valeur `[data-valeur]`, libellé `[data-libelle]` |
| graphiques | `canvas[data-graphique="jh_par_cdv" \| "repartition_cdv" \| "focus_cdv8" \| "evolution_cdv"]` ; libellés de `jh_par_cdv` et de `repartition_cdv` = valeurs de `parent` ; `focus_cdv8` : libellé `CDV 8`, séries `Socles` et `Autres activités` (couleurs hexadécimales sur le canvas) ; clic sur une barre ou une part : `options.onClick` |
| en-tête de bloc | `[data-niveau="1"][data-cle="<parent>"]` ; déplié : `aria-expanded="true"` ; surligné : classe `surligne` ; défilement : `scrollIntoView` |
| activité | `tr[data-niveau="2"][data-cle="<activite>"]` ; chevron (nominatif seulement) : `[data-chevron]` dans la ligne |
| collaborateur | `tr[data-niveau="3"][data-cle="<id_collaborateur>"]` (nominatif seulement, absent du HTML public) |
| en-têtes du détail | `tr[data-entete="2" \| "3"] th[data-colonne="<colonne>"]` pour chaque colonne, `data-tri="<colonne>"` en plus si elle est triable ; colonnes de mois : `th[data-mois="AAAA-MM"]`, sans `data-tri` ; en public, `th[data-colonne="effectif"]` sans `data-tri` |

Les messages (sélection vide, Focus vide, CDV non visible, écart de cohérence) et les titres suffixés (« JH par CDV (projets) », « Détail par CDV (projets) ») sont cherchés par leur texte.

## Navigation (ECR-001, donnée `vues`, révisions SPEC-0006 à SPEC-0009)

Entrées, dans l'ordre (`nav [data-vue]`) : `departement`, `cdv`, `projet`, `obc`, puis, **en version nominative seulement**, `collaborateur` et `prestataire` (textes « Vue Département », « Vue CDV », « Vue Projet », « Vue OBC », « Vue Collaborateur », « Vue Prestataire »). La liste attendue est `ENTREES_NAVIGATION` de `outils.js`. Les tests de navigation qui comparent la liste complète restent rouges tant que les Vues Collaborateur et Prestataire (SPEC-0008, SPEC-0009) ne sont pas livrées. Comme les autres, les Vues Projet et OBC ne sont construites qu'à leur première visite.

## Données ajoutées (SPEC-0006 section 9, SPEC-0007 section 8)

- Table embarquée (deux versions) : colonnes d'affichage `est_projet` (booléen) et `libelle_projet` (texte, encodé par dictionnaire). `ligne()` / `lignePublique()` de `outils.js` les posent toujours (`est_projet` = `categorie === 'Projets'`, `libelle_projet` = `libelle_activite` si `cle_projet` est non vide, `''` sinon, sauf valeur fournie) ; le décodage peut donc les exiger.
- Bloc de données : clé `postes_obc` : `[{ poste_obc, libelle, budgete, hors_socle, budget_interne, budget_at, budget_total }]` (budgets `null` pour un poste non budgété). `decoder` la rend telle quelle : `{ version, meta, table, effectifs, indicateurs, budget_obc, postes_obc }`.
- `donnees(table, { version, effectifs, indicateurs, postes_obc, budget_obc, meta })` et `bloc(...)` (mêmes options) de `outils.js` posent ces clés ; `indicateurs` suit le schéma de `tests/conftest.py`.
- Faux DOM : aide `saisir(champ, texte)` (pose `value`, déclenche `input`).

## Vue Projet (SPEC-0006, ECR-004) — `vue_projet.test.js`, `navigation_projet.test.js`

### Modèle (fonctions pures)

- `etatInitialProjet() → { cdv: null, periode: null, pole: null, panneaux: [], panneaux_deplies: [], deplies: [], tri: {}, recherche: '' }` ;
  `cdv` : `null` (Toutes les CDV) ou un `parent` ; `panneaux` : sous-ensemble ouvert de `'nouveautes' | 'etudes' | 'inactifs' | 'planif'` ; `panneaux_deplies` : `[[panneau, cle]]` (`cle_projet`, ou valeur d'`etude`) ; `deplies` : `[parent]` (bloc) ou `[parent, cle_projet]` (projet) ; `tri` : `{}` (Total JH décroissant) ou `{ colonne, sens: 'asc' | 'desc' }`, colonnes `code`, `projet`, `objet_cout`, `effectif` (nominatif seulement), `jh_interne`, `jh_at`, `total`, `derniere_saisie` ; `recherche` : texte saisi, brut.
- `modeleProjet(donnees, etat, moteur) → modele` :

```
modele.filtres.cdv : [{ valeur: null | parent, libelle }]        (« Toutes les CDV », « CDV <n> » ou parent)
modele.filtres.periode, modele.filtres.pole                       (identiques à la Vue Département)
modele.badge : null | { libelle, couleur }                         (var(--cdv-n), ou fond du groupe comme la Vue CDV)
modele.indication ; modele.mention_cumul_partiel
modele.tuiles   : { projets, total_jh, jh_interne, jh_at, nouveautes, etudes, etudes_jh ("X JH"), inactifs, planif }  (textes)
modele.libelles : { nouveautes }                                   (« Nouveautés — Septembre 2026 » | « Nouveautés »)
modele.couleurs : { inactifs, planif }                             ('var(--tuile-alerte)' si non nul, null sinon ; SPEC-0006 CA-57)
modele.panneaux : { nouveautes, etudes, inactifs, planif }         (null = fermé)
  nouveautes : { titre, message, groupes: [{ libelle, fond, lignes: [{ cle, code, projet, rattachement, objet_cout, jh, depliable, deplie, collaborateurs }] }] }
  etudes     : { titre, message, alerte, mois: [AAAA-MM], lignes: [{ cle, libelle, rattachement, jh, objet_cout, depliable, deplie, alerte, collaborateurs }] }
  inactifs   : { titre, message, lignes: [{ cle, projet, code, objet_cout, rattachement, derniere_saisie, depliable, deplie, collaborateurs }] }
  planif     : { titre, message, lignes: [{ code, libelle, objet_cout, rattachement, depliable: false }] }
  collaborateur (nouveautés, inactifs) : { id_collaborateur, nom, pole, total, derniere_saisie }
  collaborateur (études)               : { id_collaborateur, nom, pole, total, mois: { AAAA-MM: texte } }
modele.repartitions : { mode: 'classification' | 'projet', nombre, consomme }
  classification : { titre, series: [{ libelle: 'Hors Socle' | 'PRARCH', valeur, couleur }], legende: [texte, texte] | null, infobulles: [texte, texte], message }
  projet         : nombre = { titre, barres: [{ cle, libelle: "<code> — <libelle_projet>", valeur, couleur }] } ; consomme = { titre, barres: [{ cle, libelle, jh_interne, jh_at }] }
modele.projets_actifs_mois : { barres: [{ annee_mois, libelle, hors_socle, prarch }], totaux_affiches }
modele.consomme_mois       : { barres: [{ annee_mois, libelle, jh_interne, jh_at }], totaux_affiches }
modele.tableau : { mois, message, alerte, compteur: null | "N projet(s) trouvé(s)", blocs: [bloc] }
  bloc   : { cle (= parent), libelle, resume ("N projet(s)"), effectif, jh_interne, jh_at, total, fond, texte, deplie, projets: null | [projet] }
  projet : { cle (= cle_projet), code, projet (= libelle_projet), objet_cout, effectif, classifications: [..], badge_alerte: null | 'Sans saisie' | 'Inactif > 3 mois',
             couleur_alerte: null | 'var(--status-critical)' | 'var(--status-warning)', jh_interne, jh_at, total, derniere_saisie ("Août 2026" | "—"),
             segments: { code: [{ texte, surligne }], projet: [{ texte, surligne }] }, depliable, deplie, alerte, collaborateurs: null | [{ id_collaborateur, nom, pole, jh_interne, jh_at, total, mois }] }
modele.existants : { blocs: [parent], projets: [[parent, cle_projet]] }
```

`modele.existants` liste les blocs et les couples (bloc, projet) de la sélection CDV, période et pôle, **quel que soit l'affichage** (recherche en cours ou non). La couche DOM s'en sert après chaque rendu pour ne garder dans `etat.deplies` que les dépliages d'éléments qui existent encore (SPEC-0006 section 7, ECR-004 RN-1 et RN-2) : un projet ou un bloc déplié qui sort de la sélection perd son dépliage et revient **replié** s'il réapparaît (test de robustesse dans `robustesse.test.js`). Une recherche ne retire rien d'`existants` : elle n'efface donc aucun dépliage.

Dans les panneaux, une cellule vide vaut `'—'`. `message` d'un panneau sans ligne : « Aucune ligne. » ; `tableau.message` : « Aucun projet pour cette sélection. » ou « Aucun projet trouvé. ». Pendant une recherche, `tableau.blocs` ne contient que les blocs trouvés, `deplie: true`, et leurs seuls projets trouvés.

**Contrôle de cohérence (CA-42).** Le double fausse `groupes[0]` (jamais `total`) des requêtes d'un niveau : `blocs` (`regrouper` contient `parent` sans `cle_projet`, `etude` ni `id_collaborateur`), `etudes` (`etude` sans `id_collaborateur`), `collaborateurs` (`id_collaborateur`). Le total de la sélection vient de `resultat.total` ; le total de la tuile Études, du `resultat.total` d'une requête filtrée sur les valeurs non vides d'`etude` ; le Total JH d'un projet, d'une requête sans `id_collaborateur`.

### Couche DOM (dans `[data-vue-contenu="projet"]`)

| Élément | Sélecteur |
|---|---|
| filtres | `select[data-filtre="cdv" \| "periode" \| "pole"]` ; option « toutes / tous » : `value=""` |
| badge | `[data-badge-cdv]` (absent avec « Toutes les CDV ») |
| indication, mention de cumul partiel | `[data-indication]`, `[data-mention-cumul]` |
| tuile | `[data-tuile="projets" \| "total_jh" \| "jh_interne" \| "jh_at" \| "nouveautes" \| "etudes" \| "inactifs" \| "planif"]`, valeur `[data-valeur]`, libellé `[data-libelle]` ; tuile cliquable : clic sur l'élément `[data-tuile]` |
| panneau ouvert | `[data-panneau="nouveautes" \| "etudes" \| "inactifs" \| "planif"]` (absent ou masqué quand fermé), placé après les tuiles |
| ligne de panneau | `tr[data-ligne-panneau][data-cle="<cle_projet \| etude>"]` ; chevron `[data-chevron]` ; collaborateur dessous : `tr[data-collaborateur][data-cle="<id>"]` |
| tableau | en-tête de bloc `[data-niveau="1"][data-cle="<parent>"]` (`aria-expanded`) ; projet `tr[data-niveau="2"][data-cle="<cle_projet>"]` (`aria-expanded`, chevron `[data-chevron]`) ; collaborateur `tr[data-niveau="3"][data-cle="<id>"]` |
| en-têtes | `tr[data-entete="2"] th[data-colonne="code" \| "projet" \| "objet_cout" \| "effectif" \| "statut" \| "jh_interne" \| "jh_at" \| "total" \| "derniere_saisie"]`, `data-tri` en plus si triable ; collaborateurs : `tr[data-entete="3"]` |
| boutons | `button[data-action="tout-deplier" \| "tout-replier"]` |
| recherche | `input[data-recherche]` (attribut `placeholder`), compteur `[data-compteur-recherche]`, partie trouvée `[data-surligne]` |
| graphiques | `canvas[data-graphique="repartition_nombre" \| "repartition_consomme" \| "projets_actifs_mois" \| "consomme_mois"]` ; en mode classification, libellé unique « Projets », séries « Hors Socle » (`#056B7D`) et « PRARCH » (`#FBAA00`) ; en mode projet, libellés « <code> — <libellé> » |

## Vue OBC (SPEC-0007, ECR-005) — `vue_obc.test.js`, `navigation_obc.test.js`

### Modèle (fonctions pures)

- `etatInitialObc() → { periode: null, pole: null }` ;
- `modeleObc(donnees, etat, moteur) → modele` ; le référentiel est `donnees.postes_obc`, la base `donnees.indicateurs.base_projection_obc` :

```
modele.titre                                                   (« État du consommé par OBC — 2026 » | sans année)
modele.filtres.periode (mois de l'année de référence), modele.filtres.pole
modele.indication ; modele.mention_cumul_partiel
modele.tuiles   : { consomme_suivi, budget_total, prevision, ecart, hors_socle }   (textes ; « — » sans base ; écart signé « + »)
modele.libelles : { prevision }                                ('Prévision au rythme (M/12 mois)' | 'Prévision (1/12 du budget annuel)')
modele.couleurs : { ecart }                                    ('var(--ecart-defavorable)' | 'var(--ecart-favorable)' | null)
  (même paire pour les couleurs des colonnes d'écart de `modele.tableau` ; SPEC-0007, révision du 2026-11-24)
modele.consomme_prevision : { lignes: [{ poste_obc, libelle, consomme, prevision: n | null, couleur }] }
modele.projection : { message: null | texte, indication, mention_mois_non_publies: null | texte, legende: [4 textes],
                      piles: [{ poste_obc, libelle, total, segments: [{ libelle, valeur, couleur, infobulle }] (4) }] }
modele.evolution : { axe: [{ poste_obc, libelle }], series: [{ annee_mois, libelle, couleur, valeurs, infobulles }], etiquettes }
modele.tableau : { alerte, lignes: [ligne], hors_socle: null | ligne }
  ligne : { poste_obc, libelle, cellules: [14 textes affichés], couleurs: [14 × couleur | null] }
```

Couleurs admises dans le modèle : hexadécimale de marque ou variable CSS qui la désigne ; projeté : `color-mix(in srgb, <couleur> 45%, white)` ou sa valeur calculée. Sur le canvas, valeurs hexadécimales.

**Contrôle de cohérence (CA-23).** Le double fausse `groupes[0]` des requêtes dont `regrouper` contient `poste_obc` ; le Total JH de la sélection vient de `resultat.total`.

### Couche DOM (dans `[data-vue-contenu="obc"]`)

| Élément | Sélecteur |
|---|---|
| titre | `[data-titre-vue]` |
| filtres | `select[data-filtre="periode" \| "pole"]` |
| tuile | `[data-tuile="consomme_suivi" \| "budget_total" \| "prevision" \| "ecart" \| "hors_socle"]`, `[data-valeur]`, `[data-libelle]` |
| graphiques | `canvas[data-graphique="consomme_vs_prevision" \| "projection" \| "evolution_obc"]` (projection absente avec un mois choisi) ; libellés = libellés des postes ; séries de `projection` : « Interne réel », « Externe (AT) réel », « Interne projeté », « Externe (AT) projeté » ; série « Consommé » de `consomme_vs_prevision` |
| tableau | `tr[data-poste="<poste_obc>"]` ; section `[data-section="hors_socle"]` ; ni `th[data-tri]` ni chevron |

Messages (disponibilité de la projection, mention des mois non publiés, écart de cohérence) cherchés par leur texte.

## Vue Collaborateur (SPEC-0008, ECR-006) — `vue_collaborateur.test.js`, `navigation_collaborateur.test.js`

### Données

Table embarquée **nominative seulement** : colonne d'affichage `rang_categorie` (entier 1 à 3, non encodé : 1 `Projets`, 2 `Activités projets terminés`, 3 `Autres activités`, calculé en Python). Bloc **nominatif seulement** : clé `categories`, `[{ rang, libelle }]` (les trois catégories exclusives dans l'ordre de leur rang, SRV-007), rendue par `decoder` (`[]` en public ou si absente) ; la fiche montre toujours ces trois tuiles, le libellé lu dans `categorie` primant. `rang_categorie` et `est_prestataire` sont des colonnes requises de la version nominative. `ligne()` de `outils.js` la pose (`RANGS_CATEGORIE[categorie]`, sauf valeur fournie) ; `lignePublique()` la retire. Le JS ne connaît aucun libellé de catégorie : il lit `categorie` et range par `rang_categorie` (les tests utilisent aussi des libellés arbitraires).

### Modèle (fonctions pures)

- `etatInitialCollaborateur() → { collaborateur: null, periode: null, panneaux: [], deplies: [], provenance: null }` ;
  `collaborateur` : `null` ou un `id_collaborateur` ; `panneaux` : rangs ouverts (`1 | 2 | 3`) ; `deplies` : `parent` des blocs dépliés ; `provenance` : `null | 'prestataire'` (fiche ouverte depuis la Vue Prestataire).
- `modeleCollaborateur(donnees, etat, moteur) → modele` :

```
modele.filtres.collaborateur : [{ valeur: null | id_collaborateur, libelle }]  (« — Choisir un collaborateur — » d'abord ; homonymes : « Nom (id) »)
modele.filtres.periode                                              (identique à la Vue Département)
modele.indication ; modele.message : null | « Choisissez un collaborateur dans la liste. »
modele.retour_prestataire : bool                                    (provenance 'prestataire')
— sans collaborateur choisi, les clés suivantes valent null —
modele.tuiles     : { total_jh, jh_interne, jh_at, part_at }        (textes)
modele.categories : [{ rang, libelle (= categorie), valeur ("N • X JH"), ouvert, panneau: null | panneau }]   (3 entrées, ordre rang)
  panneau (catégorie dont les lignes ont est_projet vrai) : { titre, message, alerte, mois: [AAAA-MM],
           groupes: [{ libelle ("CDV <n>" | parent | "plusieurs"), fond, lignes: [{ cle (= cle_projet), code, projet, total, mois }] }] }
  panneau (autres) : { titre, message, alerte, mois, lignes: [{ cle (= activite), activite, regroupement, total, mois }] }
modele.evolution   : { barres: [{ annee_mois, libelle, jh_interne, jh_at }], totaux_affiches }
modele.parents     : { barres: [{ parent, jh_interne, jh_at }] }
modele.repartition : { parts: [{ rang, libelle, total, etiquette, couleur }], total }   (couleurs 'var(--rose-vif)', 'var(--taupe)', 'var(--bleu-acier)')
modele.tableau     : { mois, message, alerte, blocs: [{ cle (= parent), libelle, resume ("X JH (Y int. / Z AT)"), jh_interne, jh_at, total,
                       fond, texte, deplie, alerte, activites: null | [{ cle, activite, objet_cout, jh_interne, jh_at, total, mois }] }] }
```

`total`, `jh_*` : nombres ; cellules de `mois` : textes (« – » sans JH). `fond` / `texte` d'un bloc : ceux du bloc de même `parent` dans la Vue CDV.

**Contrôle de cohérence (CA-17).** Le double fausse `groupes[0]` des requêtes d'un niveau : `panneau` (requête **filtrée sur `rang_categorie`** et avec `regrouper`) ; `activites` (`regrouper` contient `activite`, sans filtre `rang_categorie`) ; `blocs` (`regrouper` contient `parent`, sans `activite` ni `cle_projet`). Le X d'une tuile vient de `resultat.total` (ou d'une autre requête que celle des lignes du panneau) ; le Total JH de la sélection de `resultat.total` ; le total d'un bloc de la requête des blocs.

### Couche DOM (dans `[data-vue-contenu="collaborateur"]`)

| Élément | Sélecteur |
|---|---|
| filtres | `select[data-filtre="collaborateur"]` (option initiale `value=""`, autres `value="<id_collaborateur>"`), `select[data-filtre="periode"]` ; aucun autre `[data-filtre]`, ni `input` |
| indication | `[data-indication]` |
| tuile | `[data-tuile="total_jh" \| "jh_interne" \| "jh_at" \| "part_at"] [data-valeur]` |
| tuile de catégorie | `[data-categorie="<rang>"]` (clic : ouvre / ferme), `[data-libelle]`, `[data-valeur]` |
| panneau | `[data-panneau="<rang>"]` (absent ou masqué quand fermé), après les tuiles ; lignes `tr[data-ligne-panneau]` |
| graphiques | `canvas[data-graphique="evolution_collaborateur" \| "parents_collaborateur" \| "categories_collaborateur"]` (aucun sans collaborateur choisi) |
| détail | en-tête de bloc `[data-niveau="1"][data-cle="<parent>"]` (`aria-expanded`), activité `tr[data-niveau="2"][data-cle="<activite>"]` |
| retour | `button[data-action="retour-prestataire"]`, texte « ← Retour à la vue Prestataire » |

Sans collaborateur choisi, la vue ne contient ni `[data-tuile]`, ni `[data-categorie]`, ni `canvas`, ni `table`/`tr`.

## Vue Prestataire (SPEC-0009, ECR-007) — `vue_prestataire.test.js`, `navigation_prestataire.test.js`

### Modèle (fonctions pures)

- `etatInitialPrestataire() → { periode: null, pole: null, regroupements: 'tous', tri: {} }` ;
  `regroupements` : `'tous' | 'cdv' | 'hors_cdv'` ; `tri` : `{}` (JH décroissant) ou `{ colonne: 'nom' | 'pole' | 'projets' | 'total', sens: 'asc' | 'desc' }`.
- `modelePrestataire(donnees, etat, moteur) → modele` :

```
modele.filtres.periode, modele.filtres.pole                       (identiques à la Vue Département)
modele.indication
modele.tuiles : { prestataires, total_jh, projets_suivis ("N • X JH"), part_departement }   (textes)
modele.parents     : { barres: [{ parent, total, couleur }] }      (une série ; couleur du parent comme le fond des blocs de la Vue CDV)
modele.groupes     : forme et valeurs de modeleDepartement(...).groupes sur les seules lignes de la sélection
modele.repartition : forme de modeleCollaborateur(...).repartition
modele.evolution   : { barres: [{ annee_mois, libelle, jh_interne, jh_at }], totaux_affiches }
modele.detail      : { message, alerte, lignes: [{ id_collaborateur, nom, pole ("A.5.2.1, A.5.10.0"), rattachement ("CDV <n>" | parent | "—"), projets: n, total: n }] }
modele.croisement  : { message, lignes: [{ cle (= cle_projet), code, projet, rattachement, total: n, jh_prestataires: n, part (texte) }] }
```

**Contrôle de cohérence (CA-19).** Le double fausse `groupes[0]` des requêtes dont `regrouper` contient `id_collaborateur` ; la tuile Total JH vient de `resultat.total`.

### Couche DOM (dans `[data-vue-contenu="prestataire"]`)

| Élément | Sélecteur |
|---|---|
| filtres | `select[data-filtre="periode" \| "pole"]` ; `button[data-regroupements="tous" \| "cdv" \| "hors_cdv"]` (`aria-pressed`) |
| tuile | `[data-tuile="prestataires" \| "total_jh" \| "projets_suivis" \| "part_departement"]`, `[data-valeur]`, `[data-libelle]` ; non cliquables |
| graphiques | `canvas[data-graphique="parents_prestataire" \| "groupes_prestataire" \| "categories_prestataire" \| "evolution_prestataire"]` |
| détail | `[data-section="detail_prestataires"]` ; ligne `tr[data-prestataire="<id>"]` ; cellules `td[data-colonne="nom" \| "pole" \| "rattachement" \| "projets" \| "total"]` ; en-têtes `th[data-colonne=…]`, `data-tri` en plus pour `nom`, `pole`, `projets`, `total` |
| lien vers la fiche | `[data-ouvrir-fiche="<id>"]` dans la cellule `nom`, attribut `title` ; la cellule se termine par « → » |
| croisement | `[data-section="croisement"]` ; ligne `tr[data-projet="<cle_projet>"]` ; cellules `td[data-colonne="code" \| "projet" \| "rattachement" \| "total" \| "jh_prestataires" \| "part"]` (`title` sur `projet` et `rattachement`) ; en-têtes `th[data-colonne]`, sans `data-tri` |

## Ouverture d'une vue depuis une autre vue (ECR-001 RN-6, ECR-002 RN-10, ECR-007 RN-4, ECR-006 RN-8)

- Déclencheurs : clic sur une ligne du classement (`[data-section="classement"] tr[data-collaborateur]`, la ligne entière) ; clic sur `[data-ouvrir-fiche]` ; clic sur `button[data-action="retour-prestataire"]`. Version nominative seulement.
- Effet observé : l'entrée de la vue cible porte `aria-current="page"`, la vue d'origine est masquée et garde son état ; la Vue Collaborateur reçoit `collaborateur` et `periode` de la vue d'origine et garde ses panneaux et dépliages ; `provenance` vaut `'prestataire'` depuis la Vue Prestataire, `null` sinon (ou après le choix d'un collaborateur dans la liste). Les lignes de niveau 3 des autres vues n'ouvrent rien.
- **Double de construction** : `demarrer(document, { …, constructeursVues })` accepte un objet facultatif `{ collaborateur?, prestataire? }` dont chaque fonction remplace celle qui construit la vue (appelée à sa première ouverture, par la navigation ou depuis une autre vue, avec `(document, donnees, dependances)`). Les tests de SPEC-0008 CA-2 et SPEC-0009 CA-2 s'en servent pour vérifier qu'en version publique elle n'est jamais appelée ; un double qui lève fait passer la page en « données illisibles » (ECR-001 RN-5).

## Exports (SPEC-0010, ECR-001 RN-7 à RN-11) — `spec_0010_*.test.js`

Aides : `exports_outils.js` (fenêtre, canvas, contexte 2D et Chart.js doubles ; lecteur zip STORE et de feuille ; montage), `exports_jeu.js` (jeu synthétique des six vues), `spec_0010_produire_classeur.js` (classeur produit par le JS pour la relecture openpyxl de `tests/test_spec_0010_classeur.py`, lancé par `node`). Aucun de ces trois fichiers n'est un fichier de tests.

### Points d'accroche

| Élément | Sélecteur |
|---|---|
| élément exportable | `[data-exportable="<id>"]` : carte de graphique (`<id>` = valeur de `data-graphique` de son canvas), tableau « Détail… » de la vue (`detail`), panneau de tuile (`panneau-<valeur de data-panneau>` : `panneau-nouveautes`, `panneau-etudes`, `panneau-inactifs`, `panneau-planif`, `panneau-1`, `panneau-2`, `panneau-3`) ; l'élément contient son titre, son graphique ou son tableau ; le panneau est l'élément `[data-panneau]` lui-même, son parent ou son enfant |
| en-tête | `[data-exportable] [data-entete-export]` : porte le titre et les boutons |
| boutons | `button[data-export="telecharger" \| "copier" \| "excel"]` dans l'en-tête ; nom accessible (`aria-label`, sinon texte) « Télécharger », « Copier », « Exporter en Excel » ; `title` « Télécharger l'image (PNG) », « Copier l'image » ; texte ⭳ et ⧉ pour les deux premiers |
| messages | « Image copiée. », « Copie impossible dans ce navigateur : utilisez Télécharger. », « L'export a échoué. », cherchés par leur texte **dans** l'élément exportable, visibles 2,6 s (`horloge.setTimeout`) |

Aucun autre élément de la vue ne porte de `[data-export]` ni de bouton à ces noms ; ni le classement (`[data-section="classement"]`) ni le croisement (`[data-section="croisement"]`) ne sont dans un `[data-exportable]`. Une carte dont le graphique n'est pas affiché (projection OBC en mois isolé) n'a pas de bouton ; la Vue Collaborateur sans collaborateur choisi n'en a aucun.

### Dépendances de la page

- **Fenêtre** : `document.defaultView` (la fenêtre dans le navigateur) fournit `Blob`, `URL.createObjectURL` / `URL.revokeObjectURL`, `navigator.clipboard.write`, `ClipboardItem`, `reportError`, `devicePixelRatio`. Les tests posent une fenêtre double ; la page ne lit ces API nulle part ailleurs (ni `globalThis.navigator`, ni `globalThis.URL`).
- **Date du jour** : `new dependances.horloge.Date()` (dans le navigateur, `horloge` est `window`, donc `window.Date`), lue à l'heure locale (`getFullYear`, `getMonth`, `getDate`) ; jamais `toISOString`.
- **Canvas hors écran** : `document.createElement('canvas')`, jamais attaché au document, de taille 2 × la taille affichée en pixels CSS (`clientWidth` / `clientHeight` du canvas affiché, ou `chart.width` / `chart.height`) ; nouveau graphique `new Chart(canvasHorsEcran, config)` aux couleurs de texte (`--neutre-texte`) et de grille (`--neutre-bordure`) du thème clair de `style.css`, séries et parts masquées reportées, fond blanc opaque, détruit (`destroy()`) après `toBlob`. Le double de Chart.js « dessine » à la construction et à chaque `update()` : il dimensionne le canvas comme Chart.js (non responsive : attributs `width` / `height` × `devicePixelRatio`), l'efface, puis appelle les crochets `beforeRender`, `beforeDraw`, `beforeDatasetsDraw`, `afterDatasetsDraw`, `afterDraw`, `afterRender` des extensions (`config.plugins`, extensions enregistrées). Un fond posé avant la construction est donc effacé, comme avec Chart.js ; poser `width` / `height` efface aussi le canvas. Couleurs effectives relevées : `ticks.color` / `grid.color` de chaque échelle, sinon `options.color` / `options.borderColor`, sinon `Chart.defaults` ; légende : `fontColor` de `generateLabels`, sinon `labels.color`, sinon la couleur de texte globale.
- **Mention nominative** : `fillText` (ou `strokeText`) de « NOMINATIF — usage interne » sur le canvas hors écran, couleur de texte du thème clair, après le rendu du graphique ou dans un crochet `afterDraw`.
- **Image** : `canvasHorsEcran.toBlob(rappel, 'image/png')` ; `null` est une erreur. Téléchargement : lien `a` créé par `document.createElement('a')`, `download` = nom du fichier, `href` = URL d'objet du Blob, `click()`, retiré du document, URL révoquée (immédiatement ou par `horloge.setTimeout`). Copie : `navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])` (le Blob ou une promesse du Blob).
- **Excel** : `new Blob([octets], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })` puis le même lien. Rien n'est jamais lu dans le DOM pour le contenu.
- **Erreurs** : message « L'export a échoué. » ; l'exception est relancée hors de toute promesse (`fenetre.reportError(erreur)`, ou `horloge.setTimeout(() => { throw erreur; }, 0)`) ; une promesse rejetée laissée sans gestionnaire fait échouer `node --test`. Le gestionnaire du bouton n'est pas passé par l'état « données illisibles » de la navigation (ECR-001 RN-5).

### Classeur

Feuille à plat : en-têtes de colonnes en ligne 3 (nominatif, après « NOMINATIF — usage interne » en A1 et la ligne de contexte en A2) ou en ligne 2 (public, contexte en A1) ; tableaux à niveaux : colonnes « Niveau » (« Regroupement », « Activité », « Collaborateur », « Bloc », « Projet », « Étude ») et « Ligne parente », puis une bande par niveau (les en-têtes non vides de l'écran à ce niveau, dans l'ordre ; une colonne d'écran sans en-tête peut être omise). Les lignes et leur ordre sont ceux de l'écran (`[data-niveau]` dans l'ordre du document) ; le libellé d'une ligne d'écran (`.libelle`, sinon première cellule, sans chevron ni flèche) figure dans sa ligne exportée.
