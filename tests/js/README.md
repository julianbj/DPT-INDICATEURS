# Tests JS du site (SPEC-0003, SPEC-0004) — interface attendue

Ces tests ont été écrits depuis les specs et les fiches d'écran ([ECR-001](../../docs/ecrans/ECR-001-coquille-du-site.md), [ECR-002](../../docs/ecrans/ECR-002-vue-departement.md)), avant le code. Ils tournent sous `node --test` (`mise run test:js`), sans npm ni dépendance ([ADR-0002](../../docs/decisions/0002-refonte-table-de-faits-python-et-site-statique.md), [ADR-0005](../../docs/decisions/0005-test-de-l-affichage-par-faux-dom.md)). L'interface ci-dessous est celle que les tests appellent : à implémenter telle quelle.

Ne pas modifier les fichiers `*.test.js` pour les faire passer. Le faux DOM (`faux_dom.js`) peut gagner une méthode réellement utilisée par l'affichage, en restant minimal ; il n'implémente jamais `innerHTML`, `outerHTML`, `insertAdjacentHTML` ni `document.write` (M-16).

## Fichiers

| Fichier | Rôle |
|---|---|
| `faux_dom.js` | faux DOM minimal écrit à la main ; aides `choisir`, `cliquer`, `serialiser`, `visibles`, `texte` |
| `double_chart.js` | double de Chart.js et de chartjs-plugin-datalabels : enregistre les graphiques, déclenche les clics de barre et de légende |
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
| entrée de navigation | `nav [data-vue]` ; entrée active : `aria-current="page"` |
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
