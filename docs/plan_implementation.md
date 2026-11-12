# Plan d'implémentation — combler l'écart Excel / site

Document dérivé de la comparaison entre [`docs/referentiel_indicateurs.md`](referentiel_indicateurs.md)
(24 indicateurs recensés dans `KPI_2026_en cours.xlsx`) et l'état réel actuel de
`scripts/export_data.py`, `site/js/app.js`, `site/index.html` et `CLAUDE.md`
(relus intégralement pour ce diagnostic, non modifiés). Les numéros `#1` à `#24`
renvoient aux lignes du référentiel.

Aucun fichier de code n'a été modifié pour produire ce document.

---

## 1. Indicateurs Excel absents du site

| # | Indicateur | Ce qui manque précisément |
|---|---|---|
| 2 | JH consommé par pôle OGUR | Le pôle OGUR n'existe **que comme filtre** (Vue OBC) — jamais comme axe de regroupement avec sous-totaux, sur aucune vue. |
| 6 | Évolution mensuelle CDV8 Socle vs Hors Socle | Le site n'a que la version cumulée statique (`renderCdv8FocusChart`, indicateur 5). |
| 8 | Répartition macro des activités du département (14 catégories) | Aucun regroupement Parent → macro-catégorie n'existe nulle part dans `export_data.py` ni `app.js`. **AMBIGU (question 1)** : 14 catégories (tableau Excel) ou 11 (camembert Excel, qui en exclut 3) ? |
| 13 | Évolution mensuelle du consommé par OBC (courbes multi-OBC) | La Vue OBC compare consommé/budget mais ne trace aucune tendance mensuelle par OBC. **AMBIGU (question 2)** : à ajouter en complément, ou la comparaison au budget suffit-elle ? |
| 14 | Nombre de projets distincts (Hors Socle vs PRARCH) | Aucune vue ne classe les projets par PRARCH/Hors Socle — `projectLines` n'exporte pas cette classification par ligne (voir section 4). |
| 15 | Consommé JH par projet (Hors Socle vs PRARCH) | Même manque que #14. **AMBIGU (question 4)** : 18 projets exclus du calcul Excel sans justification documentée — à trancher avant d'implémenter une règle fidèle. |
| 16 | Nombre de projets suivis par mois (Hors Socle/PRARCH) | Aucune vue. Donnée dérivable de `projectLines` existant (voir section 4). |
| 17 | Consommé JH projets par mois | Idem #16, aucune vue, donnée déjà disponible. |
| 18 | Nombre d'études distinctes (avec libellés) | Aucune vue. Donnée dérivable de `allRows` existant (`type === "Etude"`). |
| 19 | JH résiduel sur projets « Terminé_xxx » | Aucune vue dédiée — **la donnée existe déjà** : c'est exactement le sous-ensemble `projectLines[].opesec === true` (corrélation vérifiée à 100 % dans le référentiel). |
| 20 | Détail mensuel JH par projet individuel | Aucune vue Projet du tout — donnée déjà présente dans `projectLines[].jhInterne/jhAt`. |
| 21 | Alerte « mois à 0 JH » pour un projet suivi | Aucune alerte de ce type. **AMBIGU (question 5)** : à combiner avec le seuil « 3 mois sans saisie » déjà prévu dans CLAUDE.md, ou à choisir entre les deux ? |
| 22 | Nombre de projets distincts par CDV, filtrable par pôle OGUR | Partiellement présent, voir section 2 — le filtre pôle OGUR et la visualisation dédiée (anneau) manquent en tout état de cause. |
| 23 | Liste des projets sans aucune saisie | Aucune vue — donnée déjà calculable via `projectLines[].derniereSaisie === null`. **AMBIGU (question 6)** : confirmer qu'on recalcule dynamiquement plutôt que reprendre la liste Excel figée (déjà l'intention affichée dans CLAUDE.md). |

---

## 2. Indicateurs présents mais calculés différemment

### #4 — Évolution mensuelle des CDV depuis janvier
- **Site** : `renderCdvEvolutionChart` — graphique en **courbes** (une ligne par CDV + une ligne agrégée « Transverse (total) »), légende cliquable.
- **Excel** (`CDV évolution`, graphique 2) : **histogramme groupé**, une série par mois (pas par CDV).
- **Écart** : forme graphique différente — décision déjà prise et validée avec toi lors de la construction de ce graphique (pas un écart de donnée, juste de représentation). Aucune action requise sauf si tu changes d'avis sur la forme.
- Point non vérifié : le TCD Excel source (`CDV évolution`, plage `A3:G14`) semble se limiter aux 9 CDV (le référentiel n'a pas confirmé s'il inclut une ligne « transverse » agrégée comme le fait le site) — à vérifier visuellement dans Excel avant de considérer les deux totaux strictement équivalents.

### #9 — Consommé par OBC (socle + Hors Socle)
- **Site** (`socleBuckets`) et **Excel** (`TCD_OBC avec projet hors socle`) utilisent la même règle de regroupement et donnent des totaux quasi identiques : 2672,95 JH (Excel) vs 2671,35 JH (référence indépendante `TCD_Activités`) — écart de 1,6 JH (< 0,1 %), déjà documenté comme non bloquant dans le référentiel. Aucune action requise, juste à garder en tête si un test de non-régression exact est écrit (tolérance à prévoir).

### #22 — Nombre de projets distincts par CDV
- **Site** : la Vue Département (`renderParentTable`) affiche déjà une colonne « Projets distincts » par Parent, via `distinctProjectCount` (nombre d'`activite` distinctes où `type === "Projet"`, **sans filtre pôle OGUR**).
- **Excel** (`Nb_projets_par_CDV`) : mesure `DISTINCTCOUNT` du modèle Power Pivot, groupée par Pôle Ogur → Parent → Projets, filtrable par un slicer Pôle Ogur.
- **Écart mesuré et vérifié** : recalcul du total site (methode `distinctProjectCount`, non filtré) = **165** projets distincts sur les 9 CDV, contre **101** dans le classeur Excel — écart de +64 %, très supérieur à la marge d'arrondi.
  - Hypothèse écartée : un item désélectionné dans le slicer Pôle Ogur figerait un sous-ensemble — **vérifié directement dans `slicerCache7.xml` : aucun item n'est désélectionné** (les 6 pôles sont bien tous sélectionnés).
  - Hypothèse retenue : **le TCD Excel affiche probablement une valeur en cache non rafraîchie** (« Actualiser tout » non relancé depuis l'ajout de nouvelles lignes) — cohérent avec un autre indice déjà repéré indépendamment : la plage `_FilterDatabase` de `Historisation Sciforma` pointe sur seulement 1077 lignes sur 2639, preuve que le classeur n'a pas été entièrement rafraîchi récemment. Le même phénomène explique probablement aussi le total anormalement bas de `TCD_Collab` (369,1/86 JH au lieu de 2151,9/521,05).
  - **Action recommandée avant d'implémenter #22** : demande-toi (ou vérifie dans Excel en faisant Données > Actualiser tout) si 101 est fiable ; en l'état, la valeur de référence à utiliser pour un test de non-régression est **incertaine** — ne pas figer 101 comme vérité tant que ce doute n'est pas levé.

---

## 3. Indicateurs présents sur le site mais absents de l'Excel

| Indicateur site | Détail | Pourquoi absent d'Excel |
|---|---|---|
| Évolution mensuelle par collaborateur individuel | Vue Collaborateur : graphique mensuel + tableau par Parent/Activité avec colonnes par mois. | `TCD_Collab` n'a **aucune dimension Mois** (lignes = Pôle Ogur → Nom → Parent → Activité, valeurs = JH interne/AT cumulés uniquement, pas de mois en ligne/colonne). |
| Filtre combiné mois + pôle OGUR sur le consommé OBC | Vue OBC : les deux sélecteurs se combinent sur le même tableau/graphique. | Aucun onglet OBC Excel ne croise Mois et Pôle Ogur simultanément (`OBC évolution` ne filtre que par mois ; le slicer Pôle Ogur n'existe que sur `Nb_projets_par_CDV`, qui ne filtre pas par OBC). |
| Export PNG des graphiques (téléchargement + copie presse-papiers) | Tous les graphiques du site. | Fonctionnalité UX du site statique, pas un indicateur métier — mentionné ici uniquement pour exhaustivité, sans action à prévoir. |

---

## 4. Données manquantes dans `site/data.js` pour couvrir les manques

Constat général : **la grande majorité des indicateurs manquants sont déjà
dérivables des données actuellement exportées** (`rows` et `projectLines`) —
il ne s'agit que de calculs/rendus à ajouter côté `app.js`, sans toucher
`export_data.py`. Deux exceptions réelles :

1. **`projectLines` n'exporte pas la classification PRARCH/Hors Socle par
   ligne** (le champ `classification` existe déjà par ligne brute dans `rows`,
   mais n'est pas reporté sur l'agrégat `projectLines`). Nécessaire pour #14,
   #15, #16, #17 (tous répartis Hors Socle vs PRARCH).
   - Point à trancher au moment de coder : une ligne projet fusionnée (ex.
     P21-138 = ligne « officielle » + ligne « Terminé_ ») peut avoir des
     lignes brutes de classification différente (l'officielle est souvent
     « PRARCH », la variante « Terminé_ » est « Hors Socle » puisque son
     objet de coût est « OPESEC », qui matche le motif `Pxx-???` uniquement
     pour les projets sans re-préfixe... à vérifier au cas par cas). Choix
     recommandé, cohérent avec les autres champs de `projectLines` : reprendre
     la classification de la **ligne représentative** (`repr_row`, celle
     porteuse du flag Excel « Projets »), comme déjà fait pour `objetCout`/
     `parent`/`poleOgur`.

2. **Aucune table de correspondance Parent → macro-catégorie** n'existe pour
   #8 (répartition macro CDV/PIN/Rituels/Management/RH/Gouvernance/etc.).
   Cette règle est un pur regroupement métier (14 entrées, mapping direct
   depuis les formules `GETPIVOTDATA` déjà recopiées dans le référentiel) —
   à centraliser dans `scripts/export_data.py` par cohérence avec le
   précédent déjà établi (`BASCULES_POLE_OGUR`), plutôt que de la dupliquer
   en dur dans `app.js`.

Pour tous les autres indicateurs absents (#2, #6, #13, #16, #17, #18, #19,
#20, #21, #22, #23), **aucune donnée supplémentaire n'est nécessaire** :

- #2 (JH par pôle OGUR) : `rows` a déjà `poleOgur`, `jhInterne`, `jhAt` par ligne.
- #6 (CDV8 évolution mensuelle) : `rows` a déjà `parent`, `socle`, `mois`, JH.
- #13 (évolution OBC) : `rows` a déjà `objetCout`, `classification`, `mois`, JH.
- #16/#17 (projets par mois) : `projectLines[].jhInterne`/`jhAt` sont déjà des tableaux alignés sur `KPI_DATA.months`.
- #18 (études distinctes) : `rows` a déjà `type === "Etude"` et `activite`.
- #19/#20/#23 : entièrement dérivables de `projectLines` tel qu'il existe aujourd'hui (`opesec`, `jhInterne`/`jhAt` par mois, `derniereSaisie`).
- #21 (alerte mois à 0 JH) : dérivable de `projectLines[].jhInterne[i] + jhAt[i] === 0`, sous réserve de la question 5.
- #22 (projets par CDV filtrable pôle Ogur) : `projectLines` a déjà `parent` et `poleOgur` par ligne (représentatifs) — suffisant pour ce filtre, sous réserve de la fiabilité de la valeur de référence Excel (voir section 2).

---

## 5. Ordre d'implémentation par dépendance

### Étape 0 — Décisions préalables (bloquant, aucun code)
Répondre aux 6 questions du référentiel avant de coder quoi que ce soit qui en
dépend : #1 (périmètre 14 vs 11 catégories), #2 (ajouter ou non la courbe OBC),
#3 (méthode de comptage des projets distincts — impacte #14/#16/#20/#22),
#4 (les 18 projets exclus du TCD15 — impacte #15), #5 (alerte mois à 0 JH vs
seuil 3 mois — impacte #21), #6 (confirmation recalcul dynamique — impacte #23).

### Étape 1 — `scripts/export_data.py` (fondations données)
Ne concerne que les 2 vrais manques de données identifiés en section 4 :

1. Ajouter `classification` à `build_project_lines()` (nécessaire pour #14/#15/#16/#17).
2. *(Si la question 1 est tranchée)* Ajouter la table de correspondance
   Parent → macro-catégorie et le calcul des 14 (ou 11) totaux, exposés dans
   un nouveau champ du payload (ex. `payload.activityBreakdown`), nécessaire
   pour #8 uniquement.
3. Régénérer `site/data.js` et étendre `verify()` avec un contrôle de
   cohérence sur les nouveaux totaux (même style que les contrôles existants :
   comparaison à un total recalculé indépendamment, échec bloquant en cas
   d'écart).

Aucune autre modification de `export_data.py` n'est nécessaire pour le reste
du plan.

### Étape 2 — `site/js/app.js` + `site/index.html` : nouvelle Vue Projet
Le plus gros chantier ; dépend de l'étape 1.1 pour une partie seulement.

- Sans dépendance sur l'étape 1 (dérivables de `projectLines`/`allRows` déjà existants) : #18, #19, #20, #23, et #21 une fois la question 5 tranchée.
- Dépendent de l'étape 1.1 (`classification` sur `projectLines`) : #14, #16, et #17 dans sa déclinaison Hors Socle/PRARCH ; #15 une fois la question 4 tranchée.
- Nouveau bouton de navigation, nouvelle section `#view-projet`, réutilisation des composants déjà génériques (`renderStatTiles`, boutons export PNG via `initChartToolbars`/`currentFilenameFor`).

### Étape 3 — `site/js/app.js` : améliorations des vues existantes
Indépendantes les unes des autres et de l'étape 2 — peuvent être faites dans
n'importe quel ordre :

- #2 (JH par pôle OGUR) : nouvelle section/vue, ou extension de la Vue Département.
- #6 (CDV8 évolution mensuelle) : extension de `renderCdv8FocusChart`/Vue CDV.
- #13 (évolution OBC) une fois la question 2 tranchée : extension de la Vue OBC.
- #22 (projets par CDV filtrable pôle Ogur) : extension de la Vue Département existante (ajouter le filtre pôle OGUR à la table déjà présente) ou nouvelle visualisation dédiée — après avoir levé le doute sur la fiabilité de 101 vs 165 (section 2).

### Étape 4 — `site/js/app.js` : répartition macro des activités (#8)
Dépend de l'étape 1.2 (table de correspondance côté export) et de la question 1.
À faire en dernier car c'est le seul indicateur qui nécessite à la fois une
décision de périmètre ET une nouvelle donnée exportée.

---

*Aucun fichier de code n'a été modifié pour produire ce plan — en attente de
ta validation avant toute implémentation.*
