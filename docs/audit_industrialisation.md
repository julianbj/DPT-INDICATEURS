# Audit d'industrialisation — Indicateurs Département d'Architecture

Audit **en lecture seule**, réalisé le 2026-09-29. Aucun fichier existant n'a
été modifié pour produire ce document (seule exception au périmètre : la mise
à jour de routine de `GROUPES_ACTIVITE_REFERENCE_TOTALS` dans
`scripts/export_data.py`, effectuée la veille dans le cadre d'une tâche
distincte, avant que cette mission d'audit ne soit confiée — non refaite ni
défaite ici). `scripts/verif_indicateurs.py` a été exécuté (lecture seule,
aucune écriture disque) pour objectiver l'état réel des tests ; le contenu de
`docs.zip` a été extrait dans un répertoire temporaire hors du projet pour
inspection, sans modification du fichier source. `scripts/export_data.py` n'a
**pas** été ré-exécuté pour cet audit : il écrit en dur dans
`site/data_nominatif.js`, `site/data_public.js` et régénère `Export_individuel/`
sans option de sortie alternative — le relancer aurait risqué d'écraser un
état de travail en cours, contrairement à la règle de lecture seule de cette
mission.

**Convention de lecture** : chaque constat est marqué **FAIT** (vérifié
directement dans le code ou par exécution), **ÉCART DOC/CODE** (la
documentation dit X, le code fait Y) ou **HYPOTHÈSE** (plausible mais non
vérifiable depuis le dépôt seul — la vérification à faire est indiquée).
CLAUDE.md n'a été traité nulle part ici comme une vérité automatique : chaque
affirmation reprise a été recontrôlée dans le code source lui-même.

---

## 1. Synthèse exécutive

Le site est **techniquement mieux construit que ce à quoi son statut de
"démonstrateur" pourrait laisser penser** : contrôles de cohérence nombreux,
échappement HTML systématique et vérifié (91 appels à `escapeHtml`),
factorisation soignée des couleurs/regroupements, gestion propre des
instances Chart.js (aucune fuite trouvée), export anti-fuite pensé et
fonctionnel. Ce n'est pas un audit qui part d'un mauvais code. Le problème
n'est pas la qualité ligne à ligne, c'est **l'absence totale d'infrastructure
d'industrialisation autour** : pas de dépôt Git, pas de dépendances figées,
pas de CI, une suite de non-régression actuellement **en échec** (26/153
vérifications, démontré par exécution réelle aujourd'hui), une documentation
d'entrée (`README.md`) activement fausse, et une hypothèse structurelle non
vérifiée — l'absence de champ "année" dans le modèle de données — qui peut
produire une corruption **silencieuse** des agrégats dès que l'historique
dépassera 12 mois.

**Risques majeurs (à traiter avant toute promesse de fiabilité à un tiers)** :

1. **Absence de champ "année" dans les données** (mois = entier 1-12 sans
   année) : au-delà de 12 mois d'historique cumulé, janvier 2026 et janvier
   2027 fusionneraient silencieusement dans le même seau d'agrégation —
   aucun garde-fou ne l'empêche (§4.2, Constat C01). C'est la question que
   CLAUDE.md lui-même pose sans y répondre ("que se passe-t-il en janvier
   2027 ?") — cet audit y répond : rien, structurellement, ne l'empêche.
2. **Suite de non-régression en échec réel, aujourd'hui** : `verif_indicateurs.py`
   sort en code 1 (26 écarts/153), pour l'essentiel parce que ses valeurs de
   référence figées datent du 2026-08-10 (7 mois) face à un jeu de données à
   9 mois, et parce qu'une valeur (budget total OBC) n'a jamais été mise à
   jour depuis la bascule du 17/09 (Constat C05).
3. **Pas de dépôt Git** : aucun historique, aucun diff entre deux exports
   `Export_charge/` successifs (le diagnostic d'hier sur un écart de
   `GROUPES_ACTIVITE_REFERENCE_TOTALS` a dû se faire sans l'ancien fichier),
   aucune base à une CI (Constat C10).
4. **`README.md` est activement trompeur** : décrit une architecture
   antérieure à plusieurs refontes majeures (source de données, vue
   supprimée, règle OPESEC explicitement invalidée depuis) — c'est le point
   d'entrée naturel d'un nouveau lecteur du dépôt (Constat C18).
5. **`docs.zip` (8,8 Mo) à la racine** : une copie intégrale et non datée
   documentairement du projet, contenant d'anciens exports Sciforma bruts et
   35 fichiers HTML individuels **nominatifs**, sans politique de rétention
   ni de contrôle d'accès au-delà du système de fichiers (Constat C20).
6. **Aucune dépendance figée** (pas de `requirements.txt`), **aucune
   version pinnée** pour les 4 bibliothèques JS vendorisées (une datée de
   2023) — aucun mécanisme de mise à jour ni de détection de vulnérabilité
   (Constat C24).
7. **Identité d'un collaborateur = chaîne "Nom" brute** : aucun identifiant
   stable, homonymie non gérée, détection prestataire/générique par
   sous-chaîne dans ce même champ (Constat C13).
8. **Duplication de la logique métier en 4 endroits** (`app.js`,
   `individual-export-renderer.js`, `export_data.py`, `verif_indicateurs.py`)
   sans aucun test qui exécute réellement le JS du site — la seule
   non-régression existante compare deux implémentations Python entre elles,
   jamais le JS livré à l'utilisateur (Constat C06).

**Recommandation globale** : ne pas ajouter de nouvelles fonctionnalités
avant d'avoir traité le Lot 0 (bloquants) et une partie du Lot 1 (socle). Le
site fonctionne et rend service aujourd'hui ; le risque n'est pas qu'il
s'arrête de fonctionner, c'est qu'il continue à produire des chiffres
silencieusement faux (année, tests obsolètes) pendant qu'on le présente comme
fiable, ou qu'une donnée personnelle fuite via un canal que le contrôle
anti-fuite actuel ne couvre pas (`docs.zip`, ré-identification par agrégats).

---

## 2. Cartographie de l'existant

### 2.1 Inventaire (mesuré, pas estimé)

| Fichier | Lignes | Dernière modif. | Rôle |
|---|---:|---|---|
| `site/js/app.js` | **6993** (recompté ; `Measure-Object -Line` renvoie à tort 6377) | 24/09/2026 | Logique unique du site (agrégation, rendu, navigation, exports) |
| `scripts/export_data.py` | 1463 | 28/09/2026 | Génération `data_nominatif.js`/`data_public.js`/`Export_individuel/` |
| `scripts/verif_indicateurs.py` | 524 | 03/09/2026 | Non-régression (antérieure de 12 jours à la bascule budget OBC) |
| `site/js/individual-export-renderer.js` | 666 | 25/09/2026 | Rendu du fichier HTML individuel autonome |
| `site/js/individual-export-template.html` | 80 | 25/09/2026 | Gabarit HTML partagé (navigateur + génération Python) |
| `scripts/build_individual_export_assets.py` | 69 | 17/09/2026 | Embarque CSS/Chart.js/renderer dans `individual-export-assets.js` |
| `scripts/extract_pptx_notes.py` | 51 | 31/07/2026 | Utilitaire ponctuel (lecture d'un .pptx externe) |
| `site/css/style.css` | 988 | 10/09/2026 | Charte graphique, 16 couleurs de marque en variables CSS |
| `site/Indicateurs département ARCH.html` | 667 | 24/09/2026 | Point d'entrée nominatif |
| `site/Indicateurs département ARCH (public).html` | 666 | 24/09/2026 | Point d'entrée public — diffère de 3 lignes exactement (vérifié, §5.1) |
| `CLAUDE.md` | 1866 | 25/09/2026 | Référence vivante (spec + historique + mode d'emploi mêlés) |
| `README.md` | 104 | 31/08/2026 | **Sévèrement obsolète** (§4.6, C18) |
| `docs/audit_projet.md` | 385 | 31/07/2026 | Audit technique antérieur (avant la refonte export individuel/Export_OBC) |
| `docs/audit_indicateurs.md` | 881 | 14/09/2026 | Audit métier antérieur (avant les évolutions du 24–29/09) |
| `docs/inventaire_excel.md`, `referentiel_indicateurs.md`, `plan_implementation.md` | 344+86+125 | 23/07/2026 | Documents de cadrage historiques (classeur Excel disparu depuis) |
| `docs/analyse_precedente.md` | 24 | 31/07/2026 | Modèle de ton pour les notes PPT auto-générées |
| `maj_donnees.bat` | 15 | 31/08/2026 | Lanceur double-clic, **non documenté** dans CLAUDE.md/README |
| `docs.zip` | — (8,8 Mo) | 28/09/2026 | Copie intégrale du projet, **contient des données nominatives** (§5.4, C20) |
| `KPI_2026_en cours.xlsx` | — (830 Ko) | 28/07/2026 | Mort, non lu depuis le 17/09, conservé "à titre d'archive" |
| `COSO.pptx` | — (1,5 Mo) | 29/07/2026 | Présence non expliquée, sans lien apparent avec le site (à confirmer avec vous) |
| `.claude/settings.local.json` | — | 07/08/2026 | Référence encore l'ancien chemin du projet (`c:\OUTILS\DATAVIZ DPT\`) |
| `scripts/__pycache__/*.pyc` | — | — | Bytecode pour Python 3.13 **et** 3.14, laissé dans l'arbre de travail |

Aucun `requirements.txt`/`pyproject.toml`. Python 3.13.5, `openpyxl` 3.1.5
installés sur ce poste (version non figée dans le projet). **Aucun dépôt
Git** (confirmé par l'environnement d'exécution).

### 2.2 Bibliothèques vendorisées (`site/js/vendor/`)

| Fichier | Version identifiée | Remarque |
|---|---|---|
| `chart.umd.js` | Chart.js **4.4.4** + `@kurkle/color` 0.3.2 | En-tête de fichier explicite |
| `chartjs-plugin-datalabels.umd.js` | **2.2.0** | En-tête de fichier explicite |
| `pptxgenjs.umd.js` | **3.12.0**, buildé le 2023-03-20 | Build vieux de ~3 ans à ce jour |
| `xlsx.full.min.js` | chaîne `version:"1.15.0"` trouvée dans le fichier | **À confirmer** — numéro de version atypique pour du SheetJS récent, le nom de fichier `xlsx.full.min.js` correspond à une convention de build antérieure à la restructuration du projet SheetJS (~2022) ; aucune date de build trouvée |

Aucun mécanisme de mise à jour ni de détection de vulnérabilité (SCA) sur ces
4 fichiers — voir Constat C24.

### 2.3 Flux de données (bout en bout)

```
Export_charge/*.xlsx (le + récent)  ──┐
Export_planif/*.xlsx (le + récent)  ──┼─► scripts/export_data.py
Export_OBC/*.xlsx (le + récent)     ──┘        │
                                                ├─► verify() : ECHEC bloquant si écart
                                                │     (référence figée, doit être rafraîchie
                                                │     manuellement à chaque nouveau mois — C05)
                                                ├─► site/data_nominatif.js
                                                ├─► site/data_public.js (scan anti-fuite avant écriture)
                                                └─► Export_individuel/*.html (un par collaborateur
                                                      éligible — gabarit individual-export-template.html
                                                      + individual-export-renderer.js, lus directement
                                                      depuis leurs fichiers sources)

scripts/verif_indicateurs.py :
  importe export_data.py (load_rows/load_budget/build_project_lines) pour le
  côté "référence Excel" (donc PAS indépendant de export_data.py sur cette
  partie — seulement sur la logique métier elle-même, reportée à la main en
  Python dans les fonctions site_*)
  ──► compare à site_* (port Python manuel de app.js)
  ──► ne lit JAMAIS site/data_nominatif.js, n'exécute JAMAIS site/js/app.js

site/*.html (nominatif ⋅ public) ──► charge data_*.js + app.js + vendor/*.js
  ──► init() rend LES 6 VUES au chargement (dept/cdv/projet/obc, +collab/
      prestataire si nominatif), quelle que soit la vue affichée (C08)
  ──► génère à la volée : PNG par graphique, XLSX (tableaux "Détail" + KPI
      cliquables), PPTX (5 slides + notes d'analyse), ZIP (export individuel
      "pour tous")

Vue Collaborateur (site nominatif) ──► bouton "Générer ce fichier"/"pour tous"
  ──► buildIndividualExportHtml() ──► même gabarit + renderer que la
      génération Python automatique ci-dessus (vérifié par comparaison
      octet-à-octet lors d'une session antérieure) ──► scan anti-fuite
      (scanHtmlForOtherNames) avant tout téléchargement
```

### 2.4 Cartographie fonctionnelle de `app.js` (27 sections, 220 fonctions)

Le fichier est un IIFE unique, structuré en 27 sections marquées par des
commentaires `// ---------- ... ----------`, dans cet ordre : datalabels →
normalisation des lignes brutes → helpers d'agrégation → formatage → tuiles →
graphiques → Focus CDV8 → évolution CDV → ranking Département → détail Parent
(Département) → détail CDV (activités) → répartition groupe d'activité →
export PNG → export Excel des tableaux "Détail" → budget/OBC → Vue OBC → Vue
Projet → panneaux KPI cliquables → vue rendering / Vue Prestataire → drilldown
Pôle>Collaborateur → export individuel → archive ZIP → navigation → génération
PPTX → charte PPTX → notes d'analyse PPT → init.

**Aucune séparation calcul/rendu/navigation** : une fonction comme
`renderProjetView` (app.js:3595-3787) calcule les agrégats, construit le HTML
des tuiles, câble les écouteurs de clic et déclenche 6 autres rendus, dans le
même bloc. C'est un choix cohérent avec la contrainte `file://` (voir §4.1)
mais qui rend la fonction longue (~190 lignes) coûteuse à modifier isolément.

**État global** : chaque vue porte ses filtres actifs dans des variables
`var` au niveau du module (`deptMonthFilter`, `cdvFilter`, `projetCdvSelection`,
`collabSelectedPole`, etc. — une douzaine au total), plus des `Set()` de
lignes dépliées par vue (`deptExpandedParents`, `cdvExpandedActivites`,
`projetExpandedProjects`...). Aucun état n'est partagé entre vues à tort
(vérifié par lecture) — chaque vue lit `allRows` en entrée et ne modifie que
ses propres variables.

---

## 3. Registre des constats

Gravité : **Critique** (peut produire une donnée fausse ou une fuite),
**Majeure** (dette réelle, pas de préjudice immédiat), **Mineure** (confort/
qualité). Effort : S (< 1 jour) / M (quelques jours) / L (nécessite une
décision produit ou un chantier structurant).

| ID | Axe | Constat | Preuve | Niveau | Gravité | Effort | Recommandation |
|---|---|---|---|---|---|---|---|
| C01 | Données/Évolutivité | Mois stocké en entier 1-12, **aucun champ année** dans tout le modèle de données ; au-delà de 12 mois cumulés, deux mois de même rang (ex. janvier 2026 et janvier 2027) fusionneraient dans le même seau d'agrégation | `scripts/export_data.py:121` (`"mois": "MOIS"`), `:538` (`int(mois)`), `site/js/app.js:2861` (`DERNIER_MOIS_DISPONIBLE`) | FAIT (code) / HYPOTHÈSE (si l'export source accumule réellement >12 mois sans réinitialisation externe — à confirmer avec le propriétaire Sciforma) | **Critique** | L | Ajouter un champ année dès maintenant (même si actuellement toujours identique) ; décider avec le métier de la stratégie de bascule d'année (archivage, filtre par année dans l'UI) |
| C02 | Données | `referenceYear` du PPT = année de génération du fichier, jamais dérivée des données | `site/js/app.js:6636` | FAIT | Majeure | S | Dériver l'année depuis les données du mois sélectionné une fois C01 traité |
| C03 | Tests | `scripts/verif_indicateurs.py` échoue **réellement aujourd'hui** : 26 écarts / 153, code de sortie 1 | Exécution du 2026-09-29 (voir §6.3) | FAIT | **Critique** | S (comprendre) / M (mettre à jour les 26 valeurs figées) | Rafraîchir les valeurs "Excel figé" avec la même discipline que pour `GROUPES_ACTIVITE_REFERENCE_TOTALS` hier (diagnostic avant correction) |
| C04 | Tests | Une seule valeur figée (`check("10")`, budget OBC total = 4369,0) n'a **jamais été mise à jour** depuis la bascule du 17/09 vers `Export_OBC/` (nouvelle valeur correcte : 4336,0, déjà documentée dans CLAUDE.md) | `scripts/verif_indicateurs.py:419` ; fichier lui-même daté du 03/09/2026, antérieur à la bascule | FAIT | Majeure | S | Corriger cette seule valeur en confirmant qu'aucune autre référence budgétaire n'a le même problème |
| C05 | Tests/Exploitation | Les tables de référence figées (`GROUPES_ACTIVITE_REFERENCE_TOTALS`, `POLE_REFERENCE_TOTALS`, `OBC_REFERENCE_TOTALS_TOUS_MOIS`...) doivent être rafraîchies **manuellement** à chaque nouveau mois de données, sur 2 fichiers distincts, sans outillage dédié | `scripts/export_data.py:263-301`, `scripts/verif_indicateurs.py` (nombreuses constantes) | FAIT (déjà vécu concrètement hier sur 7 valeurs) | Majeure | M | Script d'assistance au rafraîchissement avec diff explicite avant écrasement (déjà proposé par `docs/audit_projet.md` §2.4, jamais implémenté) |
| C06 | Architecture/Tests | Logique métier dupliquée dans 4 fichiers (`app.js`, `individual-export-renderer.js`, `export_data.py`, `verif_indicateurs.py`) ; aucun test n'exécute réellement le JS du site — `verif_indicateurs.py` compare Excel à un **portage manuel Python** de la logique JS (`site_*`), jamais au JS lui-même | Lecture complète des 4 fichiers ; `scripts/verif_indicateurs.py:56-269` (fonctions `site_*`) | FAIT | Majeure | L | Harnais headless (Edge/Chrome) exécutant réellement `app.js` sur un jeu de données fixe, committé dans le dépôt (déjà pratiqué en session mais jamais versionné) |
| C07 | Architecture | `verif_indicateurs.py` importe `export_data.load_rows/load_budget/build_project_lines` pour son propre calcul "référence Excel" — n'est donc indépendant de `export_data.py` que sur la logique métier reportée (`site_*`), pas sur le chargement des données | `scripts/verif_indicateurs.py:42, 301-304` | FAIT | Mineure | — | Documenter explicitement cette nuance dans l'en-tête du script (déjà honnête sur le fait que les valeurs figées ne sont plus indépendantes, mais pas sur cet import) |
| C08 | Architecture/Perf | `init()` rend les 6 vues à chaque chargement de page, indépendamment de la vue affichée (`showView` ne fait que basculer une classe CSS) | `site/js/app.js:6981-6989` | FAIT | Majeure | M | Rendu paresseux (au premier `showView` de chaque vue) — gain croissant avec la taille des données |
| C09 | Architecture | `KPI_DATA.columns` exporté par `export_data.py` mais jamais lu par `app.js` (mapping positionnel codé en dur des deux côtés, sans assertion de cohérence) | `scripts/export_data.py:839-856` vs `site/js/app.js:189-226` | FAIT (déjà signalé par `docs/audit_projet.md` §1.2, toujours vrai) | Majeure | S (assertion) / M (lecture dynamique) | `console.assert` comparant `KPI_DATA.columns` à l'ordre attendu au chargement |
| C10 | Exploitation | Le dépôt n'est **pas** un dépôt Git | Environnement d'exécution (`Is a git repository: false`) | FAIT | **Critique** | M | `git init` + premier commit dès que possible ; tout le reste (CI, revue, rollback) en dépend |
| C11 | Exploitation | Pas de `requirements.txt`/`pyproject.toml` ; version d'`openpyxl` non figée | Absence confirmée dans l'arborescence | FAIT | Majeure | S | `requirements.txt` avec version épinglée dès C10 fait |
| C12 | Exploitation | 4 bibliothèques JS vendorisées sans version pinnée en amont ni mécanisme de mise à jour/detection CVE ; PptxGenJS date de 2023 | §2.2 ci-dessus | FAIT | Majeure | M | Politique de mise à jour périodique + vérification manuelle des CVE connues avant chaque montée de version |
| C13 | Données/RGPD | Identité d'un collaborateur = chaîne "Nom" brute (aucun identifiant stable) ; homonymes non gérés (deux personnes de même nom fusionneraient silencieusement dans tous les agrégats, classements et exports individuels) | `scripts/export_data.py:128` (`"nom": "Nom"`), toute agrégation `app.js` clé sur `r.nom` | HYPOTHÈSE (aucun homonyme réel confirmé dans les données actuelles — vérification à faire par le propriétaire métier, jamais par lecture des noms réels dans cet audit) | Majeure | — | Vérifier l'unicité des noms sur l'export actuel ; envisager un identifiant Sciforma stable si disponible |
| C14 | Données | Détection prestataire/générique par sous-chaîne insensible casse/accents dans "Nom" (`"prestataire"`/`"generique"` n'importe où dans le champ) | `scripts/export_data.py:175, 187-189, 206, 209-211` | FAIT | Mineure | S | Documenter le risque théorique (un vrai nom contenant "generique") ; ancrer si un futur format Sciforma le permet |
| C15 | Données | Lignes incomplètes (Nom/Activité/Parent manquant) exclues **sans aucun compteur ni JH tracé** — contrairement aux lignes "Générique", comptées et affichées | `scripts/export_data.py:483-484` | FAIT (déjà signalé par `docs/audit_projet.md` §2.1, toujours vrai) | Majeure | S | Ajouter un compteur `excluded_incomplete`, l'afficher comme `excluded_generic` |
| C16 | Données | `int(mois)` non protégé : une valeur non convertible provoquerait une trace Python brute, pas un `ECHEC` explicite | `scripts/export_data.py:538` | FAIT (déjà signalé par `docs/audit_projet.md` §2.2, toujours vrai) | Mineure | S | `try/except` avec message `ECHEC` identifiant la ligne fautive |
| C17 | Tests | Contrôles de cohérence en grande majorité `console.error`/`console.warn` (invisibles sans ouvrir la console), **sauf** `mismatchRowHtml` (Vue Département) qui affiche une ligne visible dans le tableau | `site/js/app.js:1142-1147` (visible) vs ~30 autres occurrences `console.error`/`console.warn` (invisibles) recensées dans les vues OBC/CDV/Projet/Collaborateur/Prestataire | FAIT (nuance apportée à `docs/audit_projet.md` §1.3, qui présentait ces contrôles comme uniformément invisibles) | Majeure | M | Généraliser le motif `mismatchRowHtml` (bandeau visible) aux contrôles jugés bloquants pour la confiance dans le chiffre affiché |
| C18 | Documentation | `README.md` décrit un état du projet antérieur à plusieurs refontes majeures : `KPI_2026_en cours.xlsx` présenté comme source vivante, "Vue Socle" présentée comme existante (supprimée), OPESEC identifié par préfixe de code projet (règle explicitement invalidée par CLAUDE.md) | `README.md:1-3, 28-29, 39-40` vs CLAUDE.md (sections "Budget OBC", "Vue Socle supprimée", "Règles de calcul retenues") | **ÉCART DOC/CODE sévère** | **Critique** (impact onboarding) | S | Réécrire en redirection courte vers CLAUDE.md, ou fusionner le "comment consulter/mettre à jour" utile |
| C19 | Documentation | Deux commentaires internes à `app.js` référencent encore l'ancien onglet Excel "TCD_OBC sans projet hors socle", remplacé par `Export_OBC/` depuis le 17/09 | `site/js/app.js:2320-2322, 2694` | **ÉCART DOC/CODE** (dérive de commentaire, pas seulement de fichier `.md`) | Mineure | S | Mettre à jour les 2 commentaires |
| C20 | RGPD/Sécurité | `docs.zip` (8,8 Mo, à la racine) est une **copie intégrale du projet** (pas seulement des docs malgré son nom) datée du 2026-09-25, contenant 5 anciens exports Sciforma bruts, un ancien `data_nominatif.js` et 35 fichiers HTML **nominatifs** (`Export_individuel/`) — sans mention dans CLAUDE.md/README, sans politique de rétention/accès documentée | Extraction et inventaire du fichier (noms de fichiers observés, contenu non retranscrit ici) | FAIT | **Critique** | S (décision) | Statuer sur son utilité (sauvegarde ? snapshot de session ?), le déplacer hors du dépôt livrable ou le supprimer, documenter toute politique de sauvegarde retenue |
| C21 | RGPD/Sécurité | `KPI_2026_en cours.xlsx` (830 Ko) : fichier mort depuis le 17/09, contient des données nominatives historiques, conservé "à titre d'archive", suppression non demandée | CLAUDE.md ("Historique", "Budget OBC : bascule...") | FAIT | Mineure | S | Statuer sur sa suppression avec le propriétaire du projet |
| C22 | Sécurité | Échappement HTML (`escapeHtml`, 91 appels) vérifié systématique sur les fonctions de rendu de tableau échantillonnées (Vue Département, Vue CDV, Vue Projet, Vue Prestataire, Vue Collaborateur) — aucune injection trouvée sur l'échantillon couvert | Lecture directe + `grep` croisé `innerHTML=`/`escapeHtml(` sur l'intégralité du fichier | FAIT (positif) — échantillonnage large (~90 % du fichier) mais pas une relecture ligne à ligne des 63 sites `innerHTML=` | — | — | Ajouter un test statique (lint maison) qui échoue si un champ de donnée brute est concaténé dans un `innerHTML=` sans passer par `escapeHtml` |
| C23 | Sécurité | Contrôle anti-fuite (`scan_public_payload_for_names`/`scanHtmlForOtherNames`) : recherche en sous-chaîne exacte + repliée — protège contre les variantes casse/accent, mais ne détecte ni un nom encodé différemment, ni surtout la **ré-identification par combinaison d'agrégats non nominatifs** (petit pôle + CDV + activité précise) | `scripts/export_data.py:900-911`, `site/js/app.js:5274-5282` | FAIT (mécanisme vérifié) / le risque de ré-identification par agrégats reste une **HYPOTHÈSE** à évaluer au cas par cas (aucun petit effectif détecté par cet audit, qui n'a pas cherché) | Majeure | — | Documenter explicitement cette limite (déjà fait pour le pôle à 1 personne de l'export individuel — CLAUDE.md le reconnaît "assumé, pas masqué" ; l'étendre en conscience à la version publique) |
| C24 | Sécurité | Aucune procédure de mise à jour/scan de vulnérabilité pour les 4 bibliothèques vendorisées ; `.claude/settings.local.json` révèle un historique de récupération ad hoc via `curl` | §2.2 ; `.claude/settings.local.json` | FAIT | Majeure | M | Politique de vérification périodique (CVE connues) avant chaque changement de version |
| C25 | Exploitation | `maj_donnees.bat` (lanceur double-clic pour `export_data.py`) existe et fonctionne mais n'est documenté nulle part (ni CLAUDE.md, ni README) | `maj_donnees.bat` | FAIT | Mineure | S | Une ligne dans CLAUDE.md section "Mettre à jour les données" |
| C26 | Documentation | Deux audits antérieurs existent déjà (`docs/audit_projet.md`, `docs/audit_indicateurs.md`), non rattachés à un état de code précis (impossible sans Git) — plusieurs de leurs constats restent valables tels quels aujourd'hui (C09, C15, C16), d'autres sont antérieurs aux évolutions du 17–29/09 et n'ont pas été recontrôlés avant cet audit sur leur intégralité | Lecture de la table des matières complète + vérification ciblée de 3 constats repris ici | HYPOTHÈSE (pour les constats non recontrôlés individuellement — la table des matières de `docs/audit_indicateurs.md`, 35 items, n'a pas été revérifiée point par point dans le cadre de cet audit, faute de temps) | — | S | Revérifier `docs/audit_indicateurs.md` intégralement lors du Lot 1 (déjà une bonne base métier) |
| C27 | UX/Accessibilité | Un seul attribut `aria-*` sur l'ensemble du site (`aria-label` sur le bouton d'effacement de recherche) ; aucun `role=`/`tabindex` trouvé | `grep` exhaustif sur `app.js` et le HTML nominatif (0 puis 1 occurrence) | FAIT | Majeure | M/L | Audit accessibilité dédié (lecteur d'écran, navigation clavier des accordéons/lignes cliquables) |
| C28 | UX/Perf | Toutes les vues sont rendues à l'initialisation, y compris les vues jamais consultées dans la session | Voir C08 | FAIT | Majeure | M | Voir C08 |
| C29 | Front | `color-mix()` (CSS) utilisée intensivement pour la charte/contrastes | `site/css/style.css` (variables), `app.js` (`resolveRgb`, `lightenForProjection`) | FAIT (usage) / HYPOTHÈSE (compatibilité avec le parc navigateur réel des utilisateurs finaux, non observable depuis le dépôt) | Mineure | — | Confirmer les versions de navigateur effectivement utilisées par le département |
| C30 | Architecture | Les deux fichiers HTML d'entrée ne diffèrent aujourd'hui que par 3 lignes exactement (titre, script de données, script d'assets individuels) — confirmé par diff — mais **aucun contrôle automatisé** ne garantit que cette invariance perdure à la prochaine modification manuelle | `Compare-Object` sur les deux fichiers (résultat : 3 lignes, comme attendu) | FAIT | Majeure | S | Test simple comparant les deux fichiers hors des 3 lignes connues, à intégrer à la CI future |
| C31 | Front | Aucun `<title>` cohérent en encodage : les deux fichiers HTML affichent `"Indicateurs DÃ©partement d'Architecture"` dans la sortie brute d'outils non-UTF-8 (probablement un artefact d'affichage terminal, pas une vraie corruption de fichier — à confirmer) | Sortie de `Compare-Object` (PowerShell, encodage par défaut) | HYPOTHÈSE (probable artefact d'outil, pas un bug du site — le rendu navigateur n'a pas montré ce problème lors des tests antérieurs de la session) | — | S | Ouvrir le fichier dans un éditeur UTF-8 pour confirmer qu'il ne s'agit que d'un artefact d'affichage PowerShell |

---

## 4. Détail par axe

### 4.1 Architecture et conception

**Monolithe assumé, pas accidentel.** `app.js` (6993 lignes, 220 fonctions)
mélange calcul, rendu DOM et navigation dans chaque fonction de vue. La
contrainte `file://` est réelle et vérifiée : les modules ES
(`<script type="module">`) sont bloqués par CORS sous `file://` dans
Chrome/Edge, ce qui interdit un découpage en modules standard sans passer par
un bundler (webpack/esbuild) — solution qui romprait la promesse "double-clic,
zéro build" du projet. Un découpage en plusieurs `<script>` classiques
(non-modules), partageant un espace de noms global, reste possible et
fonctionnerait en `file://` (déjà proposé par `docs/audit_projet.md` §4.1) —
mais c'est un chantier non trivial vu le nombre de fonctions qui se
référencent mutuellement à travers les 27 sections.

**Duplication de la logique métier — 4 implémentations, jamais 2 qui se
testent l'une l'autre directement** :
- `site/js/app.js` — source de vérité pour le site.
- `site/js/individual-export-renderer.js` — réimplémentation compacte
  volontaire (le fichier généré ne peut pas dépendre d'`app.js`, 4700+
  lignes sans rapport). `isPostProjetRow` y est réécrit comme
  `r.parent === "Activités Post Projets"` (individual-export-renderer.js,
  logique confirmée lors de son écriture cette session) contre
  `r.groupeActivite === "Activité post projets"` côté site
  (`app.js:254-256`) — **ce sont deux champs différents**, actuellement
  équivalents parce que vérifiés 1:1 sur les données actuelles (documenté
  dans CLAUDE.md), mais rien ne garantit techniquement qu'ils le restent :
  un futur `Parent` mal classé par la table `GROUPES_ACTIVITE` (→
  `groupeActivite` faux) n'affecterait pas la même ligne dans l'export
  individuel, qui continuerait à se fier au `Parent` brut. C'est une
  divergence latente, pas encore un bug.
- `scripts/export_data.py` — prépare les données, applique les règles de
  classification une fois pour toutes (bascules, groupes, colonnes
  recalculées).
- `scripts/verif_indicateurs.py` — porte manuellement en Python les
  fonctions `sumJH`/`byMonth`/`groupSum`/`filterByCdv`/`socleBuckets`/
  `computeObcItems`/`projetAlertStatus`/`moisEcart` (fonctions `site_*`,
  lignes 56-269) pour les comparer à un calcul de référence Excel
  indépendant. **Aucun de ces 4 fichiers ne teste directement un autre** :
  si `projetAlertStatus` change de règle dans `app.js` sans que
  `site_projet_alert_status` suive, `verif_indicateurs.py` continuerait de
  dire "OK" en comparant deux logiques désormais différentes entre elles,
  jamais à une vérité externe sur ce point précis (voir C06).

**Contraintes du mode `file://`** — toutes encore justifiées aujourd'hui :
données embarquées en JS (pas de `fetch()` possible), ZIP écrit maison
(`buildZipStore`, CRC32 implémenté à la main, `app.js:5491-5576` —
implémentation standard, relue et jugée saine), assets embarqués en base64/
texte pour l'export individuel. Si la cible d'hébergement change un jour vers
un serveur web classique (voir §8, question de cadrage), **toutes ces
contraintes tombent d'un coup** et une part significative du code
(`safeScriptEmbed`, `buildZipStore`, l'architecture gabarit+renderer de
l'export individuel) redevient de la complexité inutile plutôt qu'une
nécessité — décision à ne pas prendre à la légère tant que la cible
d'hébergement n'est pas actée.

**Trois architectures cibles, sans trancher** :

| Option | Avantages | Inconvénients |
|---|---|---|
| **Statique amélioré** (rester en `file://`/partage réseau, mais avec build JS modulaire + CI) | Coût de migration faible, aucune dépendance serveur, contrainte actuelle (double-clic) préservée | Ne résout ni le contrôle d'accès (§4.4), ni la scalabilité des données embarquées, ni un vrai historique multi-génération |
| **Site intranet avec authentification** (serveur applicatif léger, SSO d'entreprise) | Contrôle d'accès réel (qui voit la version nominative), possibilité de logs d'accès, ouvre la voie à une base de données au lieu de fichiers JS générés | Coût d'infrastructure et de maintenance (hébergement, authentification, disponibilité), sort du "zéro dépendance" actuel, nécessite un arbitrage DSI |
| **Outil BI existant** (Power BI/Tableau connecté à Sciforma) | Gouvernance des accès déjà intégrée, pas de code applicatif à maintenir, écosystème connu de la DSI | Perte de toute la logique métier fine déjà développée (alertes à 3 mois, catégorisation "Activités projets terminés", export individuel, PPT auto-généré) — récrire l'équivalent dans un outil BI est un projet à part entière, pas une migration |

Cette décision **dépasse le périmètre technique de cet audit** — elle relève
du cadrage à faire avec vous (§8).

### 4.2 Qualité et fiabilité des données et des calculs

**Sélection des sources par date de modification** (`select_latest_xlsx`,
`export_data.py:50-88`) : robuste et déjà bien pensée (ignore les `~$...`
temporaires, avertit si deux fichiers ont des dates proches). Point faible
non traité : rien n'empêche de sélectionner un fichier corrompu ou tronqué
simplement parce qu'il est le plus récent — la seule protection est le
contrôle de cohérence a posteriori dans `verify()`.

**Parsing fragile, déjà en grande partie assumé et documenté** :
- `parse_budget_jh` (`export_data.py:571-595`) : regex stricte sur `"NNN JH"`,
  échoue explicitement plutôt que de deviner — bon pattern.
- `parse_charge_finale` (`export_data.py:709-730`) : gère le cas numérique
  réel et un repli texte, retourne `None` (jamais 0 par défaut) sur
  l'inconvertible — bon pattern.
- Détection prestataire/générique par sous-chaîne dans "Nom" (C14) : fragile
  par construction (un vrai nom contenant accidentellement "generique" ou
  "prestataire" serait mal classé), mais le risque est aujourd'hui
  **théorique** — aucune preuve de collision sur les données actuelles n'a
  été recherchée (et ne devait pas l'être, cet audit n'ouvre pas les vraies
  valeurs "Nom" au-delà de ce qui était déjà visible).
- Identité collaborateur = "Nom" brut (C13) : c'est la fragilité la plus
  sérieuse de cette catégorie — un homonyme fusionnerait silencieusement deux
  personnes dans tous les totaux, classements et **dans l'export individuel
  nominatif d'une autre personne**. Point à vérifier par le propriétaire
  métier (accès aux Nom réels), pas par un audit technique.

**Gestion du temps — le point le plus important de cet axe (C01)** :
`COLONNES_SOURCE` ne mappe qu'une colonne `"MOIS"` (`export_data.py:121`),
jamais d'année. `KPI_DATA.months = sorted({r["mois"] for r in records})`
(implicite dans `build_payload`, confirmé par la lecture de `main()`) est un
ensemble d'entiers 1-12. `DERNIER_MOIS_DISPONIBLE = KPI_DATA.months[...]`
(`app.js:2861`) et `moisEcart(a, b) = (a - b + 12) % 12` (`app.js:2871-2873`)
fonctionnent **uniquement** tant que les données couvrent une seule année
calendaire. Si `Export_charge/` venait un jour à contenir à la fois des
lignes de décembre 2026 (mois=12) et de janvier 2027 (mois=1) sans
distinction, `KPI_DATA.months` resterait `[1, ..., 12]` — **indiscernable
d'une seule année** — et toute agrégation par mois (graphiques d'évolution,
`byMonth`, `renderMonthlyChart`, l'alerte "inactif 3 mois+") mélangerait
silencieusement les deux années. Ce n'est pas un bug aujourd'hui (une seule
année de données existe) ; c'est une **bombe à retardement structurelle**,
et c'est exactement la question que CLAUDE.md pose sans y répondre. Deux
sous-questions à trancher avec vous :
1. Le fichier `Export_charge/` source lui-même sera-t-il toujours
   ré-initialisé/filtré à une seule année civile par Sciforma en amont (auquel
   cas le risque ne se matérialise jamais côté site) ? **Je ne peux pas le
   vérifier depuis ce dépôt.**
2. Si non, le site doit-il gérer plusieurs années (filtre année en plus du
   filtre mois, historique pluriannuel dans les graphiques d'évolution) ?

**Règles métier codées en dur** — voir le registre dédié en §6.

**Contrôles de cohérence** : nombreux et globalement bien pensés
(`console.error` déclenché sur un vrai écart, jamais un arrondi cosmétique —
vérifié sur plusieurs exemples, ex. `renderProjetEtudesDetail:3547`, tolérance
`> 0.01`). Le point à corriger n'est pas leur existence mais leur
**visibilité** : la quasi-totalité n'apparaît que dans la console développeur
(voir C17) — à l'exception notable de `mismatchRowHtml` (Vue Département),
qui insère une ligne visible directement dans le tableau. C'est le bon motif
à généraliser plutôt qu'à inventer.

### 4.3 Tests et non-régression

**Ce qui est réellement testé** : la logique de chargement/classification
Python (`export_data.py`, via `verif_indicateurs.py`), deux règles unitaires
pures (priorité de préfixe le plus long pour `GROUPES_ACTIVITE`, seuil
d'alerte 3 mois avec passage décembre→janvier). **Ce qui n'est testé nulle
part** : l'intégralité du JavaScript (`app.js`, 6993 lignes, zéro test
committé qui l'exécute réellement), `individual-export-renderer.js`, le
rendu HTML/DOM, la génération PPTX/XLSX/ZIP.

**État réel de la suite aujourd'hui, mesuré par exécution** (voir C03/C04) :

```
Total : 127 OK, 26 ÉCART sur 153 vérifications (4145 lignes source relues depuis l'Excel).
```

Répartition des 26 écarts : 21 sont des valeurs "Excel figé" datées du
2026-08-10 (7 mois de données) comparées au jeu actuel (9 mois) — écart
attendu, pas une régression, mais qui masque le signal utile tant qu'il n'est
pas nettoyé ; 1 est la référence budgétaire jamais rafraîchie depuis la
bascule `Export_OBC/` (C04) ; 3 sont des écarts de méthode **déjà documentés
comme non-régressifs** dans le script lui-même (comptage Excel vs site sur
projets/études, question 3 du référentiel) ; 1 (`Non classé` : 1,8 JH attendu
vs 0,0 JH réel) reflète une dérive normale des données entre les deux dates
de référence, jamais creusée.

**Faiblesse structurelle** (déjà identifiée par `docs/audit_projet.md` §3.1,
confirmée à nouveau ici avec les numéros de ligne exacts) : le "site" testé
par `verif_indicateurs.py` est un **portage manuel Python** de la logique JS
(fonctions `site_*`, lignes 56-269), pas le JS réellement exécuté par un
navigateur. Une régression purement JS (par exemple dans `renderKpiDetailPanel`
ou l'un des multiples `renderXxxChart`) est invisible à cette suite.

**Stratégie cible recommandée** :
1. Nettoyer les 26 écarts actuels (Lot 0), avec le même soin diagnostique
   qu'hier pour `GROUPES_ACTIVITE_REFERENCE_TOTALS` — jamais un alignement
   aveugle.
2. Committer un harnais headless (Edge/Chrome) qui charge réellement
   `data_nominatif.js` + `app.js`, vérifie un jeu de valeurs de référence par
   vue et échoue sur tout `console.error`/`console.warn` — la méthode existe
   déjà (pratiquée à de multiples reprises en session), il manque juste de la
   committer au lieu de la reconstruire à chaque fois en scratchpad.
3. Jeu de données anonymisé de référence (le projet DATAVIZ2, déjà entamé en
   parallèle de cette mission, répond exactement à ce besoin une fois
   terminé) — permettrait des tests reproductibles sans dépendre du fichier
   Sciforma réel du mois.
4. Test de non-fuite automatisé : relancer `scan_public_payload_for_names`/
   `scanHtmlForOtherNames` dans le harnais headless plutôt que de compter
   uniquement sur l'exécution de `export_data.py`.

### 4.4 Sécurité, confidentialité et RGPD

Ce sont des données de suivi d'activité individuelle de salariés (JH par
personne, par mois, par activité). Sujets à instruire avec votre DPO/RH —
cet audit ne tranche aucun de ces points, il les liste :

- **Base légale du traitement** : à documenter (intérêt légitime de gestion,
  exécution du contrat de travail ?). Aucune trace dans le dépôt d'une base
  légale formalisée.
- **Information des personnes concernées** : aucune mention trouvée dans le
  site ou la documentation d'une notice d'information aux collaborateurs sur
  l'existence de ce traitement, sa finalité, leurs droits.
- **Registre des traitements** : à vérifier si ce site y figure déjà (hors
  périmètre de ce dépôt).
- **Avis DPO / information des IRP** : probable au vu de la nature du
  traitement (suivi individualisé de charge, alertes "inactif") — à instruire.
- **Durée de conservation** : aucune purge automatique observée nulle part
  (`Export_charge/`, `Export_individuel/`, `docs.zip`) — les données
  s'accumulent sans limite de rétention codée.
- **Minimisation** : globalement bonne dans l'architecture (version publique
  sans nom, export individuel filtré à la source côté pôle/département) —
  mais **`docs.zip` la contredit frontalement** (C20) en conservant une copie
  complète et non filtrée, y compris d'anciens exports Sciforma bruts (43
  colonnes potentielles, dont bien plus que ce que le site expose).

**Contrôle d'accès à la version nominative** : aujourd'hui, un fichier HTML
sur un partage réseau — quiconque a accès au partage peut l'ouvrir, le copier,
le retransmettre. Aucun contrôle technique (mot de passe, chiffrement,
restriction NTFS documentée) n'est visible depuis le dépôt. C'est cohérent
avec un "démonstrateur" mais pas avec un outil RH pérenne.

**Robustesse du contrôle anti-fuite** (déjà détaillé en C23) : le mécanisme
fait ce qu'il annonce (sous-chaîne exacte + repliée) mais son périmètre de
protection est étroit — il protège contre "le nom littéral d'une autre
personne apparaît dans le texte", pas contre la ré-identification par
croisement d'agrégats (ex. un pôle OGUR à 1 seule personne dans l'export
individuel — **risque déjà explicitement assumé et documenté** dans CLAUDE.md
pour ce cas précis ; la version **publique** du site, elle, n'a pas cette même
discussion écrite noir sur blanc pour ses petits effectifs éventuels par
CDV/pôle).

**Export individuel** : vérifié ce qui est réellement embarqué —
`buildIndividualExportPayload` (`app.js:5314-5419`) ne transmet que les
lignes du titulaire lui-même (champ par champ, `nom` explicitement exclu) et
des agrégats pour le pôle/département (jamais de ligne brute d'un collègue,
même non affichée — vérifié par lecture : aucun champ `nom` n'existe dans les
blocs `pole`/`departement` du payload). Cohérent avec la documentation.

**Librairies vendorisées** : voir C12/C24. Code maison sensible (ZIP/CRC32,
`app.js:5491-5576`) relu ligne à ligne — implémentation standard, pas de
faille identifiée, mais **jamais auditée par un tiers** ni testée contre un
corpus de fichiers ZIP malformés (pas un risque de sécurité pour l'instant,
le ZIP produit n'est jamais réinjecté dans le système).

**Injection de contenu** : voir C22 (positif, échappement systématique
vérifié par échantillonnage large) et `safeScriptEmbed` (`app.js:5290-5292`,
protection standard contre `</script` dans une chaîne embarquée — correcte).

### 4.5 Exploitation et processus

**Procédure de mise à jour mensuelle** : `python scripts/export_data.py` ou
double-clic sur `maj_donnees.bat` (C25, non documenté). Prérequis :
`openpyxl` installé une fois, aucune version Python minimale vérifiée par le
script lui-même. Risque d'erreur humain principal aujourd'hui : la
maintenance manuelle des tables de référence figées (C05) — un opérateur
pressé pourrait être tenté de copier-coller la nouvelle valeur affichée par
l'erreur sans vérifier la cause, ce que CLAUDE.md interdit explicitement mais
que rien ne technique n'empêche.

**Absence de CI** : confirmée (pas de dépôt Git, donc pas de CI possible
aujourd'hui — C10 est prérequis à tout le reste de cet axe).

**Versioning/livraison de `site/`** : aucun mécanisme observé au-delà d'une
copie manuelle du dossier sur un partage réseau (mentionnée dans CLAUDE.md,
"Consulter le site"). Pas d'horodatage de version dans le nom du dossier
livré, seul `KPI_DATA.meta.generatedAt` interne au fichier de données permet
de dater un export a posteriori.

**Fichiers morts/orphelins** : `KPI_2026_en cours.xlsx` (C21), `docs.zip`
(C20, avec un statut plus grave que "mort" — il contient des données
personnelles), `scripts/__pycache__/*.pyc` pour deux versions Python (à
ignorer via un futur `.gitignore`), `COSO.pptx` (nature non identifiée, à
confirmer avec vous), `.claude/settings.local.json` référençant encore
l'ancien chemin `c:\OUTILS\DATAVIZ DPT\` — artefact d'outillage de
développement, pas un fichier livrable, mais qui traîne dans l'arborescence
du projet.

### 4.6 Maintenabilité et documentation

**CLAUDE.md** (1866 lignes) mélange spécification fonctionnelle, historique
daté de décisions, règles métier et mode d'emploi — reste, comme le
confirmait déjà `docs/audit_projet.md`, remarquablement fiable sur le fond :
aucun écart matériel trouvé entre ce qu'il décrit et le code actuel, en
dehors des 2 commentaires internes obsolètes relevés en C19 et de la légère
dérive documentaire sur le graphique "Évolution des CDV" qu'il corrige
lui-même explicitement dans son propre texte. C'est un document à conserver
comme référence vivante, mais **illisible comme point d'entrée** pour un
nouveau venu (1866 lignes, aucune table des matières, décisions et
spécification mêlées).

**Restructuration recommandée** (reprend et confirme la proposition déjà
esquissée par `docs/audit_projet.md` §6.1) :
- **README.md** court : présentation, prérequis, "comment consulter/mettre à
  jour" (reprendrait le contenu encore valable de l'actuel, largement
  obsolète par ailleurs — C18) — renvoyant explicitement vers CLAUDE.md/docs/
  pour le reste.
- **Guide d'exploitation** : la mise à jour mensuelle, la gestion des écarts
  de référence (C05), `maj_donnees.bat` (C25).
- **Référentiel des règles métier** : extraction du contenu de CLAUDE.md
  purement descriptif (regroupements, seuils, bascules) — voir §6.
- **ADR** (Architecture Decision Records) pour les décisions datées
  actuellement noyées dans la prose de CLAUDE.md (bascule Export_OBC, décision
  du 2026-09-03 sur "Activités projets terminés", etc.) — un fichier par
  décision, daté, avec son contexte et son alternative écartée.
- **Changelog** : actuellement inexistant en tant que tel (les dates dans
  CLAUDE.md en tiennent lieu de façon informelle) — deviendrait automatique
  une fois Git en place (C10).

**Dérives doc/code constatées** : voir la liste consolidée en §5.

**Lisibilité du code** : globalement bonne (nommage cohérent, commentaires
qui expliquent le "pourquoi" plutôt que le "quoi", conforme aux bonnes
pratiques). Fonctions longues identifiées : `renderProjetView` (~190 lignes,
`app.js:3595-3787`), `buildPresentationSlides` (~260 lignes, déjà signalée par
`docs/audit_projet.md` §4.2), `renderProjetTable` (~120 lignes). Aucun code
mort trouvé lors de la lecture complète.

**Bus factor** : élevé. Une bonne partie des décisions historiques
(pourquoi telle règle plutôt qu'une autre, pourquoi ce seuil) n'existe que
dans les commentaires de CLAUDE.md — ce qui est déjà mieux que rien, mais
sans Git, il n'y a **aucune trace** de qui a décidé quoi ni du contexte de la
conversation qui a mené à chaque choix, au-delà de ce que CLAUDE.md a bien
voulu consigner.

### 4.7 Front, UX et accessibilité

**Compatibilité navigateurs** : `color-mix()` (CSS), l'API Presse-papiers
(`navigator.clipboard`/`ClipboardItem`, avec repli explicite si absent —
`copyChartPNG`, `app.js:2065-2071`, bien géré), le mode `file://` lui-même —
tous supposent un navigateur moderne (Edge/Chrome récents, explicitement visé
par CLAUDE.md). Non vérifiable depuis le dépôt : la version réelle des
navigateurs utilisés par le département (C29).

**Performance** : `data_nominatif.js` pèse aujourd'hui 765 Ko pour ~4000
lignes sur 9 mois — croîtra mécaniquement chaque mois. Le rendu de **toutes**
les vues au chargement (C08/C28) amplifie le coût à mesure que les données
grossissent : chaque vue instancie plusieurs graphiques Chart.js, même ceux
qu'un utilisateur ne consultera jamais dans sa session.

**Fuites Chart.js** : **aucune trouvée** — chaque fonction `render*Chart`
appelle systématiquement `destroyChart(canvasId)` avant de créer une nouvelle
instance (`chartRegistry`, `app.js:558-565`), motif vérifié sur l'ensemble
des ~15 fonctions de graphique lues. C'est un point positif à noter
explicitement, le sujet ayant été signalé comme risque possible dans le
périmètre de cette mission.

**Accessibilité au-delà des contrastes** : les contrastes WCAG sont
documentés et vraisemblablement corrects (calculs de luminance relative
décrits dans CLAUDE.md, méthode `contrastTextColor`/`relativeLuminance`
relue et jugée correcte — `app.js:79-96`) — **non revérifiés
indépendamment** dans cet audit (confiance accordée au code lu, pas une
mesure de contraste refaite à la main). En revanche, la navigation clavier et
le support lecteur d'écran sont un point faible réel et mesuré : **un seul**
attribut `aria-*` sur l'ensemble du site (C27), aucun `role=`/`tabindex`. Les
nombreuses lignes `<tr>` cliquables (accordéons Département/CDV/Projet) et
`<summary>` natifs restent utilisables au clavier pour les `<details>` natifs
(comportement natif du navigateur), mais les `data-toggle` personnalisés sur
des `<tr>` n'ont pas de rôle explicite ni de gestion clavier au-delà du clic
souris — à vérifier avec un lecteur d'écran réel avant toute promesse
d'accessibilité.

**Limites connues non corrigées** : le fond PNG en mode sombre pour les
boutons d'export individuels (documenté et assumé dans CLAUDE.md — le PPT,
lui, force un thème clair). Rien à ajouter, déjà transparent.

### 4.8 Évolutivité

**Coût d'ajout d'un nouvel indicateur/vue** : modéré à élevé — nécessite de
toucher `app.js` (calcul + rendu + navigation dans la même fonction, §4.1),
potentiellement `export_data.py` si une nouvelle colonne source est requise,
et de mettre à jour CLAUDE.md pour rester cohérent avec sa propre discipline
de documentation (déjà bien respectée jusqu'ici).

**Nouvelle source Sciforma** : le mécanisme `select_latest_xlsx` +
`COLONNES_SOURCE` (mapping par nom, pas par position) rend le script robuste
à un réordonnancement de colonnes et échoue proprement (message `ECHEC`
explicite) si une colonne attendue disparaît — bon point, déjà vérifié par
lecture (`export_data.py:432-457`). Une colonne **renommée** plutôt que
supprimée serait détectée de la même façon (le nouveau nom n'apparaît pas
dans le header attendu). Le point non couvert : une colonne qui **change de
sens** sans changer de nom (ex. un nouveau format de date dans "MOIS")
passerait inaperçu jusqu'à un contrôle de cohérence en aval, potentiellement
tard dans le pipeline.

**Nouvelle année** : voir C01, le point le plus critique de cet axe.

---

## 5. Écarts doc/code (liste consolidée)

| # | Document/lieu | Ce qui est dit | Ce que fait le code | Gravité |
|---|---|---|---|---|
| 1 | `README.md:1-3` | `KPI_2026_en cours.xlsx` est présenté comme la source principale du site | La source de vérité est `Export_charge/*.xlsx` (fichier brut Sciforma) depuis le 2026-07-29 ; `KPI_2026_en cours.xlsx` n'est lu par aucun script depuis le 2026-09-17 | Critique (C18) |
| 2 | `README.md` | Décrit une "Vue Socle (Objet de coût)" comme vue existante | Cette vue a été supprimée, remplacée par "État du consommé par OBC" (CLAUDE.md, section dédiée) | Critique (C18) |
| 3 | `README.md` | OPESEC identifié "directement à partir du code/préfixe projet" | Identifié via `objetCout == "OPESEC"` depuis une décision explicite — aucun code projet "OPESEC-xxx" n'existe dans les données réelles (CLAUDE.md, "Règles de calcul retenues") | Critique (C18) |
| 4 | `README.md` | Statut d'implémentation : Vue Projet/État du consommé par OBC "restent à implémenter" | Tout est implémenté depuis longtemps (7 vues complètes) | Majeure (C18) |
| 5 | `site/js/app.js:2320-2322` (commentaire) | "colonnes JH INT/JH EXT de l'onglet TCD_OBC sans projet hors socle" | Ce budget vient de `Export_OBC/` depuis le 2026-09-17 (un onglet unique sans ce nom) | Mineure (C19) |
| 6 | `site/js/app.js:2694` (commentaire) | Même référence obsolète à "TCD_OBC sans projet hors socle" | Idem | Mineure (C19) |
| 7 | `site/js/app.js:6448` (texte affiché à l'utilisateur, pied de chaque slide PPT) | `"Source : Historisation Sciforma"` | La source réelle est le fichier brut de `Export_charge/`, onglet "Sciforma" — "Historisation Sciforma" était le nom de l'onglet de l'**ancien** classeur KPI, abandonné depuis la migration du 2026-07-29 | **Majeure** (visible par toute personne recevant le PPT généré, pas seulement un lecteur de code) |
| 8 | `docs/referentiel_indicateurs.md`, `docs/plan_implementation.md` | Analysent le classeur KPI retravaillé (TCD, `GETPIVOTDATA`, Power Pivot) | Ce classeur n'est plus la source depuis la migration Sciforma ; ces documents ne portent aucun bandeau "historique" (déjà signalé par `docs/audit_projet.md` §6.2, toujours vrai) | Mineure |
| 9 | `docs/audit_projet.md`, `docs/audit_indicateurs.md` | Se présentent comme des audits à jour | Antérieurs de 4 à 8 semaines aux dernières évolutions (Export_OBC, export individuel Études/Post-projets, mois 9) — non rattachables à un état de code précis faute de Git | Mineure (C26) |
| 10 | `.claude/settings.local.json` | Référence des chemins sous `c:\OUTILS\DATAVIZ DPT\` | Le projet vit désormais sous `c:\DATAVIZ\` | Mineure |

---

## 6. Règles métier implicites (registre)

Toutes les règles ci-dessous sont codées en dur, sans mécanisme de
configuration externe. Colonne "Configurable ?" = recommandation de cet
audit, pas un fait.

| Règle | Emplacement | Documentée dans CLAUDE.md ? | Configurable ? |
|---|---|---|---|
| Bascules de code pôle OGUR (FPI/CGA/NDO, GCL) | `export_data.py:146-159` (`BASCULES_POLE_OGUR`) | Oui | Oui — table déjà isolée, juste externaliser (fichier de config/onglet dédié) plutôt qu'une édition de code à chaque nouvelle bascule |
| Regroupement Parent → groupe d'activité (14 catégories + préfixes) | `export_data.py:246-261` (`GROUPES_ACTIVITE`) | Oui | Oui — même remarque, table déjà propre mais figée dans le code |
| Totaux de référence par groupe d'activité (contrôle de non-régression) | `export_data.py:263-301` (`GROUPES_ACTIVITE_REFERENCE_TOTALS`) | Oui (avec l'historique des rafraîchissements) | Non — par nature un instantané de contrôle, pas une règle métier ; mais mérite un outillage de mise à jour (C05) |
| Seuil d'alerte "inactif depuis 3 mois" | `app.js:2883-2887` (`projetAlertStatus`) | Oui, mais **sans justification métier documentée** — valeur choisie par l'équipe projet, pas issue d'une règle Sciforma ou RH (déjà signalé par `docs/audit_indicateurs.md`, confirmé ici) | Oui — devrait avoir un propriétaire métier explicite avant d'être gravé plus durablement |
| Seuil "mouvement notable" PPT (±20 % vs moyenne) | `app.js:6039-6045` et répétitions | Oui | Oui |
| Seuil de masquage des labels de camembert (3 % du total) | `app.js:52` (`DATALABELS_CONFIG.piePercentThreshold`) | Oui | Non — réglage d'affichage, pas une règle métier |
| Nombre max de labels d'histogramme (12) | `app.js:59` (`histogramMaxLabels`) | Oui | Non — idem |
| Détection prestataire (sous-chaîne "prestataire" dans Nom) | `export_data.py:206-211` | Oui | Non sans revoir la source de données elle-même (voir C14) |
| Détection ligne "Générique" (sous-chaîne "generique" dans Nom) | `export_data.py:175, 187-189` | Oui | Idem |
| Motifs regex hérités des formules Excel (Type projet, Socle, Code projet, Étude) | `export_data.py:378-393` | Oui, avec l'origine Excel documentée | Oui — déjà centralisés en tête de fichier, juste pas externalisés |
| Tolérance d'arrondi JH dans les tests (0,05) | `verif_indicateurs.py:44` (`JH_TOLERANCE`) | Oui | Non — réglage technique de test |
| Format de code projet (`P\d{2}-\d{3}`) | Répété dans `export_data.py` et `app.js` (au moins 3 occurrences : `PROJECT_CODE_RE`, `CODE_PROJET_RE`, `PROJECT_SCOPE_RE`) | Oui, chaque occurrence commentée | Le format lui-même dépend de Sciforma, pas configurable côté site — mais mériterait une **seule** constante partagée plutôt que 3 définitions séparées en JS/Python (aucune preuve de divergence actuelle, risque de dérive future) |

---

## 7. Feuille de route

### Lot 0 — Bloquants (sécurité, conformité, bugs avérés)

**Objectif** : ne rien casser, arrêter de faire semblant que tout est vert.

- C10 — Initialiser un dépôt Git (prérequis de tout le reste).
- C20 — Statuer sur `docs.zip` : le sortir du dépôt livrable ou en faire une
  sauvegarde gérée avec une politique de rétention explicite.
- C03/C04/C05 — Nettoyer les 26 écarts de `verif_indicateurs.py`, avec la
  même discipline de diagnostic que celle déjà appliquée hier.
- C18 — Réécrire `README.md` a minima en redirection vers CLAUDE.md (2 heures
  de travail, impact disproportionné sur la crédibilité du dépôt).
- C01 — Poser la question du champ année au propriétaire métier/Sciforma
  (§8) ; a minima, documenter le risque dans CLAUDE.md tant que la réponse
  n'est pas actée.
- C13 — Faire vérifier par le propriétaire métier l'absence d'homonymes dans
  les données actuelles.

**Prérequis** : aucun, peut démarrer immédiatement. **Critère de fin** :
`verif_indicateurs.py` sort en code 0 ; `git log` existe ; `README.md` ne
contredit plus CLAUDE.md ; réponse actée sur le risque année.

### Lot 1 — Socle d'industrialisation (tests, CI, config, dépendances, doc)

**Objectif** : rendre le projet maintenable par quelqu'un d'autre que son
auteur actuel.

- C11/C12/C24 — `requirements.txt`, politique de mise à jour des
  bibliothèques vendorisées.
- C06 — Harnais de test headless committé, exécutant réellement `app.js`.
- C09 — Assertion de cohérence sur `KPI_DATA.columns`.
- C15/C16 — Compteur pour les lignes incomplètes, `try/except` sur `int(mois)`.
- C17 — Généraliser le motif `mismatchRowHtml` aux contrôles jugés
  bloquants pour la confiance dans le chiffre affiché.
- C19 — Corriger les 2 commentaires + le texte de pied de slide PPT
  (Écart doc/code #7, le plus visible côté utilisateur final).
- C25 — Documenter `maj_donnees.bat`.
- C30 — Test de non-divergence entre les deux fichiers HTML d'entrée.
- C26 — Revalider intégralement `docs/audit_indicateurs.md` (35 constats,
  non recontrôlés un par un dans cette mission par manque de temps).
- Restructuration documentaire : README court + guide d'exploitation +
  référentiel de règles métier + premiers ADR + changelog (piloté par Git une
  fois C10 fait).
- Mise en place d'une CI minimale (une fois Git en place) exécutant
  `verif_indicateurs.py` + le futur harnais headless à chaque changement.

**Prérequis** : Lot 0 terminé (Git, tests verts). **Critère de fin** : un
nouveau contributeur peut cloner, installer les dépendances depuis un fichier
figé, lancer une suite de tests qui couvre à la fois Python et JS, et
comprendre l'état du projet sans relire l'historique de conversation.

### Lot 2 — Refonte et évolutions

**Objectif** : les chantiers structurants, à ne lancer qu'une fois le socle
stable.

- C01 — Traitement complet du multi-année (champ année, filtre UI, bascule
  de rythme) — dépend de la réponse de cadrage obtenue en Lot 0.
- C08/C28 — Rendu paresseux des vues.
- Découpage modulaire d'`app.js` (plusieurs `<script>` classiques) — à ne
  faire que si la taille gêne réellement le travail au quotidien, jamais
  comme fin en soi.
- C27 — Audit accessibilité complet (lecteur d'écran, navigation clavier).
- Décision d'architecture cible (§4.1, tableau à 3 options) — CI/CD complet,
  authentification si migration vers un intranet.
- Historique inter-génération du PPT (comparaison mois sur mois des alertes,
  déjà signalé comme manque fonctionnel par `docs/audit_projet.md` §5.2).
- Pôle OGUR comme axe de regroupement avec sous-totaux (déjà identifié comme
  reste-à-faire par CLAUDE.md lui-même, "Statut d'implémentation").

**Prérequis** : Lot 1 terminé, arbitrages de cadrage obtenus (§8).
**Critère de fin** : propre à chaque chantier, à définir au moment de son
lancement.

---

## 8. Questions de cadrage à vous poser avant de démarrer

1. **Cible d'hébergement à 12-24 mois** : rester en `file://`/partage réseau,
   ou migrer vers un intranet authentifié ? Cette réponse détermine si une
   bonne partie de l'architecture actuelle (ZIP maison, assets embarqués,
   gabarit dupliqué) reste justifiée ou devient de la dette à défaire.
2. **Population d'utilisateurs réelle** : combien de personnes, quels
   navigateurs/versions (pour trancher C29), quel niveau d'autonomie
   technique pour lancer `export_data.py` (justifie ou non l'investissement
   dans `maj_donnees.bat`/une interface plus guidée) ?
3. **Propriétaire métier des règles** : qui valide/fait évoluer le seuil "3
   mois", la table `GROUPES_ACTIVITE`, les bascules de pôle OGUR ? Sans
   réponse, ces règles resteront des décisions techniques prises par défaut.
4. **Contraintes DSI** : politique de gestion des dépendances/bibliothèques
   tierces (C12/C24), politique de stockage de données personnelles sur
   partage réseau, exigences d'une éventuelle homologation/RGPD interne.
5. **Interlocuteur RGPD/DPO** : qui instruit les points listés en §4.4 (base
   légale, information des personnes, durée de conservation) ? Cet audit ne
   peut pas trancher ces questions, seulement les poser avec les éléments
   techniques déjà rassemblés.
6. **Le champ année (C01)** : le fichier Sciforma source sera-t-il toujours
   ré-initialisé à une seule année civile en amont, ou le site doit-il
   apprendre à gérer plusieurs années ? C'est la question la plus urgente
   de tout cet audit à faire trancher.
7. **`docs.zip` et `COSO.pptx`** : leur origine et leur utilité prévue — sans
   cette information, cet audit ne peut recommander que leur retrait par
   défaut du dépôt livrable.
8. **Ambition de test** : accepte-t-on d'investir dans un harnais headless
   JS committé (Lot 1, effort non négligeable), ou le niveau de confiance
   actuel (tests Python + relecture manuelle) est-il jugé suffisant au regard
   de la criticité réelle de l'outil ?

---

*Aucune modification n'a été apportée au code du projet pour produire cet
audit, à l'exception de l'exécution en lecture seule de
`scripts/verif_indicateurs.py` et de l'extraction (hors du dépôt) du contenu
de `docs.zip` pour inspection. Toutes les recommandations ci-dessus sont en
attente de votre décision avant toute implémentation.*
