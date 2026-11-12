# Audit des indicateurs — définitions et cohérence métier

Audit **en lecture seule**, portant sur le **sens métier** des indicateurs du
site (pas sur le code) : chaque indicateur est-il clairement défini, calculé
de façon cohérente entre les vues, et présenté d'une manière adaptée à la
décision qu'il est censé éclairer. **Aucun fichier n'a été modifié pour
produire ce document.**

Sources croisées pour cet audit : lecture directe de `site/js/app.js` et
`scripts/export_data.py` (formules réelles), `CLAUDE.md` (référence à jour,
déjà vérifiée ligne à ligne lors d'un précédent audit technique,
`docs/audit_projet.md`), `docs/referentiel_indicateurs.md` (référentiel
historique antérieur à la migration vers le fichier brut Sciforma — utile
pour l'origine de certaines règles, mais ses valeurs Excel ne sont plus
vérifiables sur le fichier source actuel).

**Note sur "CAF"** : la demande d'audit cite une vue/indicateur "CAF" et un
seuil de "sur/sous-occupation CAF". Aucune trace de "CAF" n'existe nulle part
dans le projet (code, docs, données) — recherche exhaustive infructueuse. Il
n'y a pas de vue de ce nom, et **aucun indicateur de taux d'occupation/charge
vs capacité disponible n'existe sur le site actuel** (voir section "Indicateurs
de pilotage manquants" — c'est probablement l'intention derrière cette
mention, la donnée manquante étant la capacité théorique disponible, jamais
collectée). Ce document traite donc les 7 vues **réellement présentes**
(Département, CDV, Collaborateur, Projet, État du consommé par OBC,
Prestataire) + les exports (PPT, Excel, export individuel) et signale
explicitement ce point comme un écart entre la demande et l'état du site.

**Périmètre couvert** : 35 indicateurs/composants recensés, regroupés par vue
plus une section "indicateurs transverses" pour les briques réutilisées
telles quelles par plusieurs vues (éviter de documenter 5 fois la même
formule comme s'il s'agissait de 5 indicateurs distincts serait en soi
trompeur sur la cohérence réelle du site).

---

## Sommaire

- [A. Indicateurs transverses](#a-indicateurs-transverses)
- [B. Vue Département](#b-vue-département)
- [C. Vue CDV](#c-vue-cdv)
- [D. Vue Collaborateur](#d-vue-collaborateur)
- [E. Vue Projet](#e-vue-projet)
- [F. État du consommé par OBC](#f-état-du-consommé-par-obc)
- [G. Vue Prestataire](#g-vue-prestataire)
- [H. Notes d'analyse automatiques (PPT)](#h-notes-danalyse-automatiques-ppt)
- [I. Export individuel](#i-export-individuel)
- [Étape 2 — Analyse critique](#étape-2--analyse-critique)
- [Étape 3 — Synthèse priorisée](#étape-3--synthèse-priorisée)

---

## A. Indicateurs transverses

Briques de calcul réutilisées **telles quelles** (même fonction JS) par
plusieurs vues — documentées une seule fois ici, chaque vue en aval y
renvoie par leur identifiant (A1...A5).

### A1 — JH consommé (Total / Interne / AT / Part AT)
- **TYPE** : suivi (volumétrie de charge).
- **OBJECTIF** : donner le volume de travail réalisé sur un périmètre donné
  et sa répartition interne/externe — base de toute lecture de charge sur le
  site.
- **QUI** : département entier, un pôle OGUR, une CDV, un collaborateur, un
  prestataire, un projet — le même calcul s'applique à n'importe quel
  sous-ensemble de lignes déjà filtré par l'appelant.
- **QUOI** : somme des jours-homme saisis, décomposée JH interne / JH AT
  (personnel externe), plus la part que l'AT représente dans le total.
- **OÙ** : Vue Département (tuiles), Vue CDV (tuiles, hors "Part AT" — voir
  incohérence C5), Vue Collaborateur (tuiles), Vue Prestataire (tuile "Total
  JH" seule, pas de tuile "Part AT" dédiée — remplacée par "part du
  département", voir G1), en-tête de quasi tous les graphiques d'évolution
  et de répartition.
- **CALCUL** : `sumJH(rows) = { interne: Σ jhInterne, at: Σ jhAt, total: interne + at }` ;
  `Part AT = at / total` (0 % si total = 0). Source : colonnes "Nb JH
  interne"/"Nb JH AT" de l'onglet Sciforma. Lignes "Générique" exclues en
  amont de l'export (`is_generic_placeholder_row`, sous-chaîne "générique"
  repliée/insensible casse-accents) — jamais comptées nulle part sur le
  site.
- **SEUIL / RÉFÉRENCE** : aucun — indicateur descriptif, pas d'objectif ni de
  seuil d'alerte associé au volume ou à la part AT elle-même.
- **PRÉSENTATION** : chiffre brut en tuile, arrondi à 1 décimale (`fmt`).
  Adaptée à un chiffre de cadrage rapide ; aucune mise en perspective
  temporelle native sur l'écran (pas de "vs mois précédent" affiché — cette
  comparaison n'existe que dans les notes du PPT généré, voir H1).

### A2 — "Nombre de projets" (comptage de projets distincts)
- **TYPE** : suivi / pilotage.
- **OBJECTIF** : donner une taille de portefeuille ("combien de projets
  sont suivis sur ce périmètre").
- **QUI** : département, CDV, collaborateur, prestataire.
- **QUOI** : nombre de projets distincts sur le périmètre filtré — **la
  définition exacte de "un projet" diffère selon la vue**, voir Incohérence
  I-1 ci-dessous.
- **OÙ** : Vue Département (tuile "Activités / projets", en réalité toute
  activité pas seulement les projets — voir Ambigu B5), Vue CDV (tuile
  "Projets distincts" quand le périmètre est "Projets uniquement"), Vue
  Projet (tout le tableau "Détails des projets" repose sur ce périmètre),
  Vue Collaborateur et Vue Prestataire (tuile "Nombre de projets"/"Projets
  suivis").
- **CALCUL** : trois méthodes coexistent —
  1. `distinctProjectCount(rows)` (`app.js:450`) : `Set` des libellés
     `activite` distincts parmi les lignes `type === "Projet"` — utilisée
     par Vue Collaborateur et Vue Prestataire.
  2. Réimplémentation inline identique dans `renderCdvView` (`app.js:1405`,
     `new Set(rows.map(r => r.activite)).size`) — même résultat que 1. dans
     ce cas précis, mais dupliquée plutôt qu'appelée.
  3. `KPI_DATA.projectLines` (regroupement par **code projet extrait**,
     `build_project_lines` côté Python) : fusionne une ligne "officielle" et
     sa variante post-clôture `Terminé_Pxx-xxx` sous un seul projet, et peut
     inclure un projet sans aucune ligne `type === "Projet"` — utilisée par
     la Vue Projet (source de vérité du tableau "Détails des projets" et de
     toutes ses alertes).
- **SEUIL / RÉFÉRENCE** : aucun.
- **PRÉSENTATION** : chiffre en tuile. Voir Incohérence I-1 : le même
  libellé "projets" recouvre deux définitions différentes selon qu'on est en
  Vue Département/CDV/Collaborateur/Prestataire (méthode 1/2) ou en Vue
  Projet (méthode 3), sans qu'aucune mention à l'écran ne prévienne le
  lecteur de cet écart.

### A3 — Répartition "Projets / Activités projets terminés / Autres activités"
- **TYPE** : répartition.
- **OBJECTIF** : situer la part du temps d'une personne (ou d'un groupe)
  passée sur des projets actifs, par rapport au suivi résiduel post-clôture
  et au reste de l'activité (rituels, run, management...).
- **QUI** : un collaborateur (Vue Collaborateur, Export individuel), les
  prestataires dans leur ensemble (Vue Prestataire).
- **QUOI** : trois catégories **exclusives** couvrant 100 % des lignes du
  périmètre — un JH appartient à une seule des trois.
- **OÙ** : camembert `renderProjetsRepartitionChart` (Vue Collaborateur, Vue
  Prestataire — fonction partagée, `contextLabel` distingue juste le message
  de cohérence), version compacte réimplémentée dans l'Export individuel
  (`renderProjetsDonut`).
- **CALCUL** :
  - Projets = lignes `type === "Projet"` ET `!isPostProjetRow` ;
  - Activités projets terminés = `groupeActivite === "Activité post projets"`
    (suivi de sécurité post-clôture, ex. `"Terminé_Pxx-xxx"`) ;
  - Autres activités = le reste.
  Contrôle de cohérence : somme des trois = JH total du périmètre
  (`console.error` en cas d'écart).
- **SEUIL / RÉFÉRENCE** : aucun objectif cible (ex. "un collaborateur devrait
  passer X % de son temps sur des projets") — purement descriptif.
- **PRÉSENTATION** : camembert 3 couleurs dédiées, cohérentes avec la tuile
  "Nombre de projets"/"Autres activités"/"Activités projets terminés" du même
  écran — bon exemple de cohérence visuelle. Aucune mise en perspective
  (moyenne du pôle, évolution) sur l'écran lui-même, seulement en Export
  individuel où le pôle sert de repère (voir I1).

### A4 — Alertes ligne projet : "Sans aucune saisie" (Sciforma) vs "Inactif depuis 3 mois+"
- **TYPE** : alerte.
- **OBJECTIF** : repérer les lignes projet qui méritent une relance/clôture —
  soit qu'elles n'ont **jamais** eu de saisie, soit qu'elles se sont
  **arrêtées** depuis un moment.
- **QUI** : niveau ligne projet (`KPI_DATA.projectLines`).
- **QUOI** :
  - "Sans aucune saisie" (rouge, priorité) : `derniereSaisie === null` —
    aucun mois de la période exportée n'a de JH > 0 sur cette ligne.
  - "Inactif depuis 3 mois+" (orange) : `moisEcart(DERNIER_MOIS_DISPONIBLE,
    derniereSaisie) >= 3`, c.-à-d. au moins 3 mois de saisie se sont écoulés
    depuis la dernière activité connue.
- **OÙ** : coloration du tableau "Détails des projets" (Vue Projet), tuile
  cliquable "Inactifs depuis 3 mois+" (la version "sans aucune saisie"
  Sciforma n'a **plus** de tuile dédiée depuis une décision du 2026-09-03 —
  voir E9), notes du PPT (slide Projets).
- **CALCUL** : `moisEcart(a, b) = (a - b + 12) % 12` — écart en **mois de
  saisie** (identifiants 1-12), jamais en jours calendaires ni par rapport à
  la date du jour ; référence = `DERNIER_MOIS_DISPONIBLE`, le dernier mois
  **présent dans les données exportées**, jamais `new Date()`.
  `projetAlertStatus` est la fonction UNIQUE référencée par les 3 usages
  ci-dessus (jamais un second calcul).
- **SEUIL / RÉFÉRENCE** : **le seuil "3 mois" est une valeur choisie par
  l'équipe projet lors du développement du site — il ne provient d'aucune
  règle Sciforma, d'aucun document métier antérieur, d'aucune politique RH
  documentée.** Le classeur Excel historique (`docs/referentiel_indicateurs.md`,
  indicateur 21) avait une alerte **différente** ("mois isolé à 0 JH", mise
  en forme conditionnelle sur chaque cellule projet × mois) — remplacée par
  ce seuil de 3 mois, jugée "redondante" par CLAUDE.md, sans que la question
  posée dans le référentiel (garder les deux alertes en parallèle ?) ait été
  formellement tranchée avec une justification métier écrite. Voir Seuil
  non documenté S-1.
- **PRÉSENTATION** : ligne rouge/orange + badge textuel (accessibilité et
  export N&B) — bon traitement. Aucune indication de **combien de temps**
  au-delà du seuil une ligne inactive l'est (ex. 3 mois vs 11 mois traités
  identiquement en couleur) — voir Problème de présentation P-3.

### A5 — "Sans aucune saisie (planif)"
- **TYPE** : alerte.
- **OBJECTIF** : repérer, dans le fichier de **planification** (distinct de
  la charge réalisée), les activités/projets pour lesquels aucune charge
  finale n'a été planifiée — signal différent de A4 (qui porte sur la charge
  **réalisée**, pas planifiée).
- **QUI** : ligne feuille (WBS à un point) du fichier `Export_planif/`.
- **QUOI** : la colonne "Charge finale" de la ligne vaut exactement 0.
- **OÙ** : tuile cliquable "Sans aucune saisie (planif)", Vue Projet.
- **CALCUL** : `parse_charge_finale` convertit la cellule (numérique malgré
  un format d'affichage `"0,00j"`) ; une valeur non convertible est écartée
  du compte et signalée à part (`non_convertibles`), jamais traitée comme 0
  par défaut. Seules les lignes **feuille** (profondeur WBS = 1) sont
  considérées — une ligne groupe est un agrégat, pas une activité
  saisissable.
- **SEUIL / RÉFÉRENCE** : seuil binaire (= 0), pas un pourcentage ni une
  tolérance — pas de zone grise.
- **PRÉSENTATION** : tuile cliquable, tableau détaillé (code, libellé, objet
  de coût, CDV/rattachement) — **jamais de sous-niveau collaborateurs**,
  jamais nominatif (voir CLAUDE.md, "Exporter un KPI cliquable en Excel").
  Le libellé "Sans aucune saisie (planif)" est volontairement proche de
  "sans aucune saisie" (A4) — voir Incohérence I-2, le point le plus
  documenté du projet lui-même comme source de confusion potentielle.

---

## B. Vue Département

### B1 — Répartition par regroupement (Parent)
- **TYPE** : répartition.
- **OBJECTIF** : voir comment la charge du département se répartit entre les
  9 CDV et les regroupements transverses, et la part interne/AT de chacun.
- **QUI** : département entier (filtrable mois + pôle OGUR).
- **QUOI** : JH interne/AT par Parent (CDV numérotées individuelles + un
  Parent brut par regroupement transverse).
- **OÙ** : graphique `dept-parent-chart` (barres empilées) — cliquable
  depuis 2026-09-11, navigue vers la ligne correspondante du tableau B2
  (`flashHighlightRow`).
- **CALCUL** : `byParent(rows)`, ordre CDV croissant puis transverses. Voir
  A1 pour interne/AT.
- **SEUIL / RÉFÉRENCE** : aucun.
- **PRÉSENTATION** : histogramme empilé, cohérent avec le reste du site
  (palette CDV fixe). La navigation clic→tableau est un bon exemple
  d'articulation graphique/tableau.

### B2 — Détail par regroupement (Parent)
- **TYPE** : suivi / répartition.
- **OBJECTIF** : donner, pour chaque CDV/regroupement, le nombre de projets
  distincts et permettre un drill-down jusqu'au collaborateur.
- **QUI** : département, drilldown Activité → Collaborateur.
- **QUOI** : JH, nombre de projets distincts (`distinctProjectCount`, voir
  A2), "Effectif" (nombre de collaborateurs distincts ayant JH > 0).
- **OÙ** : tableau "Détail par regroupement (Parent)", Vue Département —
  absent le niveau 3 (collaborateur) en version publique.
- **CALCUL** : `byParentGroupedForDept` — les CDV restent individuelles, les
  Parents non-CDV sont consolidés par `groupeActivite` (ex. PIN-1/2/3 → une
  ligne "PIN"). Contrôle de cohérence : somme des lignes affichées = total
  département (`console.error` sinon).
- **SEUIL / RÉFÉRENCE** : aucun.
- **PRÉSENTATION** : tableau à 3 niveaux, coloration par groupe
  (`groupAccentAttrs`). **"Effectif" ne pondère pas par le volume de JH** :
  un collaborateur ayant saisi 0,1 JH compte comme un collaborateur en ayant
  saisi 20 — voir Ambigu A-1.

### B3 — Répartition par groupe d'activité
- **TYPE** : répartition.
- **OBJECTIF** : donner une vision macro du temps département en 14
  familles d'activité (au-delà des seules CDV) — rituels, management,
  gouvernance, veille, run, etc.
- **QUI** : département entier.
- **QUOI** : JH par groupe (14 catégories + "Non classé").
- **OÙ** : camembert Vue Département ; réutilisé Vue Prestataire (G3) et
  slide 3 du PPT.
- **CALCUL** : rattachement par **préfixe normalisé le plus long** du champ
  `Parent` (`GROUPES_ACTIVITE`, `_match_longest_prefix`) — un `Parent` non
  reconnu reste `null` → "Non classé", jamais forcé dans une catégorie
  existante.
- **SEUIL / RÉFÉRENCE** : le périmètre retenu est **14 catégories** (le
  tableau Excel `TCD_Activités`), pas les 11 du camembert Excel historique
  qui en excluait 3 ("Act Post projets", "AIE", "Act RUN", ~20 JH cumulés) —
  décision déjà actée mais dont la justification métier de l'écart Excel
  d'origine (pourquoi 3 catégories masquées dans l'ancien classeur) reste
  non éclaircie, voir `docs/referentiel_indicateurs.md` question 1.
- **PRÉSENTATION** : camembert, seuil de masquage des labels à 3 % du total
  (lisibilité) — la légende/l'infobulle restent le recours pour les petites
  parts. "Non classé" affiché comme catégorie normale, jamais masqué.

### B4 — Classement des collaborateurs
- **TYPE** : suivi.
- **OBJECTIF** : identifier rapidement qui contribue le plus de JH sur le
  périmètre filtré.
- **QUI** : département entier (nominatif — absent en version publique).
- **QUOI** : liste des collaborateurs triée par JH décroissant.
- **OÙ** : Vue Département uniquement.
- **CALCUL** : regroupement direct par `nom`, tri JH décroissant.
- **SEUIL / RÉFÉRENCE** : aucun — pas de indication de charge "normale"
  attendue pour resituer un chiffre individuel (voir Indicateur de pilotage
  manquant M-2).
- **PRÉSENTATION** : simple classement, sans code couleur ni seuil — adapté
  à un usage de consultation, pas à une alerte de sur/sous-charge.

### B5 — Tuiles "Regroupements (Parent)" / "Activités / projets" (comptages distincts)
- **TYPE** : suivi (housekeeping).
- **OBJECTIF** : **pas clairement défini** — ce sont des sous-produits du
  calcul (`renderStatTiles`), pas des indicateurs conçus pour répondre à une
  question de gestion précise.
- **QUI** : département (et Vue Collaborateur, où "Regroupements (Parent)"
  est remplacé par la tuile "Nombre de projets" — voir D1).
- **QUOI** : nombre de `Parent` distincts, nombre d'`Activité` distinctes
  parmi les lignes du périmètre — **"Activités / projets" compte en réalité
  TOUTE activité (projets ET non-projets)**, malgré un libellé qui suggère
  une distinction entre les deux.
- **OÙ** : bandeau de tuiles, Vue Département.
- **CALCUL** : `new Set(rows.map(r => r.parent)).size` /
  `new Set(rows.map(r => r.activite)).size`.
- **SEUIL / RÉFÉRENCE** : aucun.
- **PRÉSENTATION** : chiffre brut, sans mise en perspective — voir Sans
  objectif clair O-1.

---

## C. Vue CDV

### C1 — Tableau "Détail par CDV"
- **TYPE** : suivi.
- **OBJECTIF** : lister, CDV par CDV, les activités qui la composent avec
  leur consommé, et permettre de voir qui y a travaillé.
- **QUI** : les 9 CDV numérotées + regroupements transverses.
- **QUOI** : code projet, nom, objet de coût, nombre de collaborateurs, JH
  par mois — drilldown Activité → Collaborateur (JH > 0, période filtrée).
- **OÙ** : Vue CDV.
- **CALCUL** : `cdvActivityCollaborators` réutilise `byCollaborator`
  directement sur les lignes brutes de l'activité — contrôle de cohérence
  avec la colonne "Collaborateurs" (`console.error` en cas d'écart).
- **SEUIL / RÉFÉRENCE** : aucun.
- **PRÉSENTATION** : accordéon `<details>`, chevron par activité — état
  conservé à travers les changements de filtre. Colonne "Collaborateurs"
  retirée en version publique (pas seulement vidée).

### C2 — Répartition des JH entre les 9 CDV (camembert)
- **TYPE** : répartition.
- **OBJECTIF** : comparer visuellement le poids relatif des 9 CDV.
- **QUI** : les 9 CDV numérotées uniquement (jamais les transverses).
- **QUOI** : JH total par CDV.
- **OÙ** : `cdv-pie-chart`, Vue CDV — cliquable, navigue vers C1
  (`navigateToCdvParentRow`).
- **CALCUL** : `byParent` restreint aux CDV.
- **SEUIL / RÉFÉRENCE** : aucun.
- **PRÉSENTATION** : camembert, couleur CDV fixe et cohérente avec tout le
  site (référence unique `CDV_LINE_COLORS`) — bon point.

### C3 — Focus CDV 8 (Socle vs Autres)
- **TYPE** : répartition.
- **OBJECTIF** : voir, au sein de la seule CDV 8, la part du temps passé sur
  des activités classées "Socle" par rapport au reste.
- **QUI** : CDV 8 uniquement.
- **QUOI** : JH "Socle" vs "Autres", cumulé sur toute la période (pas de
  déclinaison mensuelle à ce jour — item explicitement listé comme restant
  à implémenter dans CLAUDE.md).
- **OÙ** : Vue CDV.
- **CALCUL** : "Socle" si `Activité` commence par le préfixe littéral `8-4`,
  sinon "Autres" — reconstruit depuis les données brutes
  (`SOCLE_CDV8_PREFIX`).
- **SEUIL / RÉFÉRENCE** : aucun — pas de cible Socle/Autres documentée nulle
  part (pourquoi suivre ce ratio ? quel niveau serait anormal ?) — voir Sans
  objectif clair O-2.
- **PRÉSENTATION** : camembert 2 parts, cumulé uniquement — un lecteur ne
  peut pas voir si la part Socle progresse ou régresse dans le temps tant
  que l'implémentation mensuelle n'est pas faite.

### C4 — Évolution des CDV depuis janvier
- **TYPE** : suivi (tendance).
- **OBJECTIF** : suivre mois par mois le volume de chaque CDV, pour repérer
  une CDV qui accélère ou ralentit.
- **QUI** : les 9 CDV numérotées (transverses exclues — leur volume
  écraserait l'échelle).
- **QUOI** : JH interne + AT confondus, par CDV et par mois.
- **OÙ** : histogramme groupé, Vue CDV — fonction de rendu **partagée**
  avec F6 (Vue OBC), voir CLAUDE.md pour la factorisation.
- **CALCUL** : axe X = les 9 CDV, une couleur par mois (`MONTH_COLORS`).
- **SEUIL / RÉFÉRENCE** : aucun seuil visible à l'écran — le seuil "±20 %
  vs moyenne" qui qualifie un "mouvement notable" n'existe que dans les
  notes du PPT généré (H2), jamais affiché sur ce graphique lui-même.
- **PRÉSENTATION** : labels de données masqués au-delà de 12 barres
  effectives (lisibilité) — infobulle toujours disponible. Bonne cohérence
  visuelle avec C2/F6.

### C5 — Tuiles Vue CDV
- **TYPE** : suivi.
- **OBJECTIF/QUOI** : "Projets distincts"/"Activités distinctes" (selon
  périmètre projets/hors-projets), "Regroupements concernés", JH
  interne/AT/total (voir A1/A2).
- **OÙ** : bandeau de tuiles Vue CDV.
- **PRÉSENTATION** : **pas de tuile "Part AT" ici**, contrairement à
  Département/Collaborateur qui l'affichent systématiquement — incohérence
  mineure de présentation (voir P-4).

---

## D. Vue Collaborateur

### D1 — Tuile "Nombre de projets"
- **TYPE** : suivi.
- **OBJECTIF** : combien de projets actifs distincts et quel volume JH ce
  collaborateur y consacre.
- **QUI** : un collaborateur.
- **QUOI** : lignes `type === "Projet"` ET hors "Activités Post Projets"
  (voir A2/A3).
- **OÙ** : tuile cliquable, Vue Collaborateur — déplie la liste groupée par
  CDV/rattachement (`groupBy`).
- **CALCUL** : `distinctProjectCount` + somme JH de ces mêmes lignes.
- **SEUIL / RÉFÉRENCE** : aucun.
- **PRÉSENTATION** : deux valeurs côte à côte (nombre • JH) — lisible,
  cohérent avec le même patron ("Études" en Vue Projet, "Projets suivis" en
  Vue Prestataire).

### D2 — Tuile "Autres activités"
- **TYPE** : suivi.
- **OBJECTIF** : quantifier le temps du collaborateur qui n'est ni un projet
  ni un suivi post-clôture — rituels, run, management, etc.
- **QUI** : un collaborateur.
- **QUOI/CALCUL** : le complément exact de D1 + D3 (voir A3), toujours
  cliquable, liste plate triée JH décroissant.
- **OÙ** : Vue Collaborateur.
- **SEUIL / RÉFÉRENCE** : aucun.
- **PRÉSENTATION** : deux valeurs côte à côte, même patron que D1/D3.

### D3 — Tuile "Activités projets terminés"
- **TYPE** : suivi.
- **OBJECTIF** : isoler le suivi résiduel post-clôture (un signal potentiel
  de projets "jamais vraiment fermés").
- **QUI** : un collaborateur.
- **QUOI/CALCUL** : `groupeActivite === "Activité post projets"` (voir A3/A4).
- **OÙ** : Vue Collaborateur (7e tuile additionnelle).
- **SEUIL / RÉFÉRENCE** : aucun — pourtant c'est un signal potentiellement
  intéressant au niveau département (voir Indicateur de pilotage manquant
  M-4 : pas de vue consolidée département de ce volume résiduel).
- **PRÉSENTATION** : identique à D1/D2, cohérente.

### D4 — Détail par regroupement et activité / projet
- **TYPE** : suivi.
- **OBJECTIF** : voir comment le temps d'un collaborateur se répartit par
  CDV/regroupement puis par activité/projet, avec détail mensuel.
- **QUI** : un collaborateur.
- **QUOI/CALCUL** : agrégation par Parent puis Activité (`byActivite`), tri
  JH décroissant.
- **OÙ** : tableau "Détail par pôle OGUR" / "Détail par regroupement et
  activité / projet", Vue Collaborateur.
- **SEUIL / RÉFÉRENCE** : aucun.
- **PRÉSENTATION** : cohérente avec le reste du site (couleur CDV en
  en-tête de groupe).

### D5 — Évolution mensuelle (Vue Collaborateur)
- **TYPE** : suivi (tendance).
- **OBJECTIF** : suivre la charge du collaborateur mois par mois.
- **QUI** : un collaborateur.
- **QUOI/CALCUL** : `renderMonthlyChart`, empilé interne/AT, toujours tous
  les mois.
- **OÙ** : Vue Collaborateur.
- **SEUIL / RÉFÉRENCE** : aucun (pas de "charge cible" affichée sur ce
  graphique — seul l'Export individuel a un repère "vs moyenne du pôle",
  voir I1).
- **PRÉSENTATION** : cohérente, un seul total par mois (pas de label par
  segment).

---

## E. Vue Projet

### E1 — Filtre CDV de premier niveau
Pas un indicateur en tant que tel — cadre le périmètre de toute la vue.
Signalé ici pour mémoire car il conditionne l'interprétation de E2-E9 : deux
captures d'écran de "la Vue Projet" à des moments différents peuvent porter
sur des périmètres CDV totalement différents sans que ce ne soit un
changement de données.

### E2/E3 — Répartition du nombre de projets / du consommé (Hors Socle vs PRARCH)
- **TYPE** : répartition.
- **OBJECTIF** : situer le poids relatif des projets "Hors Socle" (ponctuels)
  et "PRARCH" dans le portefeuille projet.
- **QUI** : le périmètre CDV sélectionné (E1).
- **QUOI** : sur "Toutes les CDV" : nombre de projets / JH consommé, répartis
  Hors Socle vs PRARCH. Dès qu'une CDV précise est sélectionnée, **bascule
  automatiquement** vers une répartition **par projet individuel** (le split
  Hors Socle/PRARCH peut devenir dégénéré à l'intérieur d'une seule CDV,
  ex. la CDV 9 est 100 % Hors Socle).
- **CALCUL** : classification reconstruite depuis `OBJET DE COÛT` (motif
  exact `P??-???`, 7 caractères → "Hors Socle" ; contient "PRARCH" → "PRARCH").
  Appliquée sur l'intégralité des données, **sans reproduire** l'exclusion
  de 18 projets que le TCD Excel historique appliquait sans justification
  documentée (`docs/referentiel_indicateurs.md`, question 4) — écart
  assumé, mais jamais confronté explicitement à un besoin métier validé de
  reproduire ces exclusions.
- **SEUIL / RÉFÉRENCE** : aucun.
- **PRÉSENTATION** : **le même emplacement visuel change de nature de
  graphique selon le filtre CDV** (2 parts Hors Socle/PRARCH ↔ répartition
  par projet) — logique et documentée, mais un lecteur qui compare deux
  captures d'écran sous des filtres CDV différents doit comprendre qu'il ne
  regarde plus le même type de graphique, pas seulement un sous-ensemble de
  données différent.

### E4 — Nombre de projets actifs par mois
- **TYPE** : suivi (tendance).
- **OBJECTIF** : voir si le portefeuille de projets actifs croît/décroît.
- **QUI** : le périmètre CDV sélectionné.
- **QUOI/CALCUL** : nombre de projets distincts ayant eu au moins une saisie
  chaque mois (voir A2 pour la définition de "projet" utilisée ici — celle
  de la Vue Projet, code fusionné).
- **OÙ** : Vue Projet.
- **SEUIL / RÉFÉRENCE** : aucun.
- **PRÉSENTATION** : histogramme empilé, un seul total par mois.

### E5 — Consommé projets par mois
Même principe que E4 mais en JH plutôt qu'en comptage. Pas de seuil, pas
d'objectif budgétaire associé (contrairement à F3/F4 côté OBC).

### E6 — Tuile "Études"
- **TYPE** : suivi.
- **OBJECTIF** : dénombrer les études en cours et leur volume — les études
  sont une activité différente d'un "projet" livrable classique.
- **QUI** : le périmètre CDV/mois/pôle sélectionné.
- **QUOI** : lignes dont l'`Activité` correspond au motif `Étude`.
- **CALCUL** : colonne calculée "Étude" — recopie la valeur d'`Activité` si
  elle commence par **un caractère quelconque suivi du littéral "-3"**
  (`ETUDE_RE`). Contrôle de cohérence : somme JH de la liste dépliée = JH
  total affiché sur la tuile.
- **SEUIL / RÉFÉRENCE** : aucun.
- **PRÉSENTATION** : deux valeurs côte à côte, dépliable, drilldown niveau 2
  collaborateurs (nominatif, absent en public). **Le motif de détection
  "-3" n'est documenté nulle part comme une règle métier explicite** (ex.
  "toute activité codée X-3 est une étude, par convention Sciforma") — il a
  été déduit du classeur Excel, jamais confirmé comme une règle stable et
  compréhensible pour quelqu'un qui ne connaît pas cette convention de
  codification. Voir Ambigu A-2.

### E7 — Tuile "Sans aucune saisie (planif)"
Voir A5.

### E8 — Tuile "Inactifs depuis 3 mois+"
Voir A4. Dépliable niveau 2 (collaborateurs ayant historiquement pointé sur
la ligne, tout l'historique — jamais restreint au mois actif de la vue).
Export Excel volontairement limité au niveau chapeau (décision du
2026-09-11) — voir CLAUDE.md.

### E9 — Tableau "Détails des projets"
- **TYPE** : suivi + alerte (combinés).
- **OBJECTIF** : vue de référence, projet par projet, avec repérage visuel
  des lignes à problème (jamais/plus saisies).
- **QUI** : chaque ligne de `KPI_DATA.projectLines`, regroupées par CDV.
- **QUOI** : consommé, nombre de collaborateurs distincts, statut d'alerte
  (voir A4).
- **CALCUL** : `projetLineCollaborators`/`projetLineCollabCount` réutilisent
  `projectRowsByGroupKey` — contrôle de cohérence entre les deux
  (`console.error`).
- **SEUIL / RÉFÉRENCE** : voir A4.
- **PRÉSENTATION** : lignes rouges/oranges + badge texte, recherche par code
  projet, drilldown niveau 2 collaborateurs. **Remarque** : l'ancienne tuile
  "Sans aucune saisie" (Sciforma, distincte de A5) a été retirée du bandeau
  de tuiles (doublon jugé peu lisible avec A5) mais son calcul continue
  d'alimenter la coloration rouge de ce tableau et les notes du PPT — un
  lecteur qui compte les lignes rouges du tableau ne trouve **plus** de
  tuile de synthèse correspondante en tête de vue, seulement dans le PPT.

---

## F. État du consommé par OBC

### F1/F2 — Tuiles "Consommé (objets suivis)" / "Projets hors socle (JH)"
- **TYPE** : suivi.
- **OBJECTIF** : séparer le consommé "budgété" (objets de coût socle) du
  consommé "hors socle" (projets/études ponctuels, sans budget dédié) —
  éviter de mélanger deux natures de dépense différentes dans un même total.
- **QUI** : département (filtrable mois/pôle).
- **CALCUL** : `socleBuckets(rows)` sépare "Hors Socle"
  (`r.classification === "Hors Socle"`) du reste, groupé par objet de coût.
- **SEUIL / RÉFÉRENCE** : aucun budget pour "Projets hors socle" (assumé,
  "—" partout où un budget serait attendu).
- **PRÉSENTATION** : section séparée en fin de tableau, couleur dédiée et
  stable dans le graphique.

### F3 — Tableau "Détail par objet de coût"
- **TYPE** : pilotage (suivi budgétaire).
- **OBJECTIF** : comparer, OBC par OBC, le consommé réel au budget annuel
  validé et à la prévision au rythme — l'indicateur le plus proche d'un
  pilotage financier sur le site.
- **QUI** : chaque objet de coût budgété (9 OBC socle) + "Projets hors
  socle" (sans budget).
- **QUOI** : Budget annuel validé (total, interne, AT), prévision au rythme,
  écart (total, interne, AT).
- **CALCUL** :
  - Budget = remonté **tel quel** depuis `TCD_OBC sans projet hors socle`
    (`validTotal`/`validInterne`/`validAt`), **saisi à la main une fois par
    an** dans ce classeur — pas une donnée Sciforma.
  - Prévision au rythme = `budget × nbMois / 12` (nbMois = mois écoulés
    dans le filtre courant), calculée séparément interne/AT avec la même
    formule que le total.
  - Écart = `consommé réel − prévision`.
- **SEUIL / RÉFÉRENCE** : le budget lui-même **est** la référence — mais
  son origine (qui l'a validé, à quelle date, pour quel exercice) n'est
  **visible nulle part sur le site** : seul `CLAUDE.md`/le code savent que
  ce chiffre vient de la table "Validé GE RUN" du classeur KPI historique.
  Un lecteur du site n'a aucun moyen de savoir si ce budget est celui de
  l'année en cours, une version provisoire, ou périmé. Voir Seuil non
  documenté S-2 et Problème de présentation P-1.
- **PRÉSENTATION** : **l'écart n'est associé à aucune couleur/alerte visuelle**
  (contrairement aux lignes rouges/oranges de la Vue Projet, E9, pour un
  signal de nature comparable en criticité) — un dépassement budgétaire
  important se lit exactement comme un léger sous-consommé, seul le signe du
  nombre le distingue. Voir Problème de présentation P-2.

### F4 — Graphique "Consommé vs prévision"
Reprend F3 en graphique — mêmes remarques (pas de code couleur dépassement,
budget non tracé/sourcé à l'écran).

### F5 — Graphique "Projection à l'année"
- **TYPE** : pilotage (projection).
- **OBJECTIF** : anticiper, à partir du rythme constaté, où en sera le
  consommé annuel de chaque OBC en fin d'année — permet d'agir **avant**
  la clôture de l'exercice plutôt que de constater un dépassement a
  posteriori.
- **QUI** : chaque OBC (y compris "Projets hors socle").
- **QUOI** : projection annuelle = réel + (moyenne mensuelle × mois
  restants), calculée séparément interne/AT.
- **CALCUL** : `computeObcProjection` — `moisEcoules = DERNIER_MOIS_DISPONIBLE`
  (jamais la date du jour), un mois sans saisie pour un OBC reste compté
  comme un mois écoulé (JH réel 0), jamais neutralisé — évite d'avantager
  artificiellement un OBC à activité intermittente. Disponible **uniquement
  en vue cumulée** (un mois isolé ne permet pas d'extrapoler une année).
- **SEUIL / RÉFÉRENCE** : le budget annuel validé sert de référence pour
  l'écart projeté (`ecartProjete = projection − budget`) — même limite de
  traçabilité que F3 (origine du budget non visible à l'écran).
- **PRÉSENTATION** : "une hypothèse de tendance, pas une prévision certaine"
  rappelé systématiquement en hint — bonne pratique de transparence. 4
  segments (interne/AT × réel/projeté), légende explicite. Là encore, pas de
  code couleur pour un écart projeté négatif important.

### F6 — Évolution mensuelle des OBC
Voir C4 (fonction de rendu partagée). Toujours affiché (contrairement à F5,
jamais de mode "indisponible").

---

## G. Vue Prestataire

### G1 — Tuiles (prestataires distincts, total JH, "Projets suivis", part du département)
- **TYPE** : suivi.
- **OBJECTIF** : situer le poids du personnel externe dans la charge globale.
- **QUI** : lignes `estPrestataire` (voir Identification des prestataires,
  CLAUDE.md — détection par sous-chaîne "prestataire" dans le nom).
- **QUOI** : "part du département" = JH prestataires / JH total tous
  collaborateurs, même filtre.
- **CALCUL** : tuiles **spécifiques** à cette vue (pas `renderStatTiles`) —
  labels différents de Département/Collaborateur (pas de "JH interne" ici,
  puisque les prestataires n'ont par construction que du JH AT).
- **SEUIL / RÉFÉRENCE** : aucun seuil de "part externe acceptable" — c'est
  pourtant le type d'indicateur qui appelle naturellement une cible ou un
  plafond de dépendance à l'externe (voir Indicateur de pilotage manquant
  M-1).
- **PRÉSENTATION** : cohérente avec le reste, chiffres bruts sans alerte.

### G2 — Tableau "Détail par prestataire"
- **TYPE** : suivi.
- **OBJECTIF** : voir qui sont les prestataires actifs, sur quoi, et
  rediriger vers le détail complet.
- **QUI** : chaque prestataire (`nom`).
- **QUOI** : pôle OGUR, CDV/rattachement principal (`dominantParentLabel` —
  le Parent qui porte le plus de JH), nombre de projets, JH total.
- **PRÉSENTATION** : **aucun contenu propre sous la ligne** — nom cliquable
  redirigeant vers la fiche complète en Vue Collaborateur (design assumé,
  évite un contenu dupliqué).

### G3 — Répartition par CDV / par groupe d'activité (prestataires)
Réutilise B1/B3 restreint aux lignes prestataires — pas de remarque
spécifique.

### G4 — Camembert Projets / Post-projets / Autres (prestataires)
Voir A3. Remarque propre à ce contexte : 0 JH interne par construction (donc
entièrement porté par de l'AT) — la part "Activités projets terminés" n'est
en revanche pas nécessairement nulle (des prestataires ont bien loggé sur
des lignes post-clôture).

### G5 — Évolution mensuelle (Vue Prestataire)
Voir D5, restreint aux prestataires — entièrement porté par la série AT par
construction.

### G6 — Tableau "Croisement prestataire × projet"
- **TYPE** : répartition / pilotage.
- **OBJECTIF** : identifier les projets les plus dépendants de personnel
  externe — utile pour anticiper un risque de continuité si un prestataire
  s'arrête.
- **QUI** : chaque ligne `KPI_DATA.projectLines`.
- **QUOI** : part des JH prestataires dans le JH total de la ligne, triée
  décroissant.
- **CALCUL** : numérateur ET dénominateur calculés depuis **le même**
  sous-ensemble de lignes brutes filtrées (`projectRowsByGroupKey`), jamais
  un numérateur/dénominateur sur des périmètres différents.
- **SEUIL / RÉFÉRENCE** : aucun seuil de "dépendance critique" à l'externe
  (ex. > 80 % du JH d'un projet porté par un seul prestataire) — la donnée
  existe, l'alerte n'existe pas. Voir Indicateur de pilotage manquant M-1.
- **PRÉSENTATION** : tri par part décroissante, colonnes tronquées en
  ellipsis avec infobulle — adapté à une table dense.

---

## H. Notes d'analyse automatiques (PPT)

Ces "indicateurs" n'existent que dans le **volet Notes** du PPT généré —
jamais affichés sur le site à l'écran. Ils appliquent des seuils qui ne sont
documentés que dans le code source (`app.js`, juste avant
`buildPresentationSlides`).

### H1 — Comparaison mois vs mois précédent / moyenne depuis janvier
`deltaPhrase` compare toujours le **mois sélectionné seul** (jamais un cumul)
à son mois précédent et à la moyenne des mois antérieurs (le mois analysé
exclu de sa propre moyenne). Purement descriptif, pas de seuil d'alerte —
sert à la mise en perspective temporelle, absente du site à l'écran (voir
Problème de présentation P-5).

### H2 — Seuil "mouvement notable" (±20 % vs moyenne)
- **QUOI** : une CDV, ou un groupe d'activité représentant au moins 5 % du
  total, est signalé comme "en hausse/baisse notable" si son volume du mois
  s'écarte de ±20 % de sa propre moyenne antérieure.
- **SEUIL / RÉFÉRENCE** : **choix de développement, non validé explicitement
  avec un sponsor métier** — ni le "±20 %", ni le plancher "5 % du total"
  pour être éligible au signalement, ne sont documentés comme provenant
  d'une politique de gestion. Voir Seuil non documenté S-3.

### H3/H4 — Concentration (top 3 CDV) / concentration des alertes par CDV
Descriptif (part du total portée par les 3 CDV les plus consommatrices,
regroupement des lignes en alerte par CDV/rattachement — jamais par
personne). La note elle-même rappelle sa propre limite : "un seul
instantané ne permet pas de conclure à une aggravation ou une résorption"
(pas d'historique de générations passées pour comparer) — honnêteté déjà
intégrée au produit, mais confirme un manque fonctionnel réel (voir
Indicateur de pilotage manquant M-3).

---

## I. Export individuel

### I1 — "Ta charge vs charge moyenne du pôle"
- **TYPE** : repère (pas une alerte).
- **OBJECTIF** : donner au collaborateur un point de comparaison
  non-nominatif pour resituer sa propre charge.
- **QUI** : le titulaire du fichier, comparé à la moyenne de son pôle OGUR.
- **QUOI/CALCUL** : réimplémentation compacte dans
  `individual-export-renderer.js` — même principe qu'A1, restreint au pôle.
- **SEUIL / RÉFÉRENCE** : aucun seuil d'écart jugé "anormal" — un simple
  repère descriptif, explicitement non ré-identifiant (aucun nom de
  collègue, aucune liste).
- **PRÉSENTATION** : seul endroit du site où un chiffre individuel est
  explicitement mis en perspective par rapport à un groupe — un design
  intéressant qui n'existe **pas** ailleurs (ex. Classement des
  collaborateurs B4, qui n'affiche qu'un ordre, jamais un écart à une
  moyenne/norme).

---

## Étape 2 — Analyse critique

### Indicateurs AMBIGUS

**A-1 — "Effectif" / collaborateurs distincts ne pondère pas par le volume.**
Un collaborateur ayant saisi 0,1 JH sur la période compte de façon identique
à un collaborateur en ayant saisi 20 — que ce soit dans "Effectif" (B2),
"prestataires distincts" (G1) ou "Nombre de collaborateurs" implicite
partout où un `Set` de `nom` est utilisé. Le lecteur peut interpréter à tort
ce chiffre comme un équivalent "taille d'équipe" (ETP), alors que c'est un
comptage de présence binaire (JH > 0), sans lien avec l'intensité de la
contribution.

**A-2 — Colonnes calculées "Étude"/"Socle"/"Type projet" reposent sur des
motifs de codification Sciforma non documentés comme règle métier.** "-3" =
étude, "8-4" = socle CDV8, `P??-???` (7 caractères) = Hors Socle : ce sont
des motifs déduits par rétro-ingénierie du classeur Excel historique
(`docs/referentiel_indicateurs.md`), jamais confirmés par une documentation
Sciforma officielle citée dans le projet. Si la convention de codification
change un jour (ex. un nouveau type d'activité codé différemment), rien ne
détecte la dérive — les lignes tombent silencieusement dans "vide"/"Non
classé" plutôt que de déclencher une alerte de rupture de convention.

**A-3 — "Nombre de projets" en Vue Projet peut inclure un "projet" sans
aucune ligne `type === "Projet"`.** Le regroupement par code fusionné
(`build_project_lines`) peut créer une ligne projet composée uniquement
d'une variante post-clôture (`Terminé_Pxx-xxx`) si la ligne "officielle"
correspondante est hors du périmètre exporté — un cas limite qui rend la
phrase "nombre de projets = nombre de lignes ayant du code projet" fausse en
toute rigueur pour cette vue précise.

### INCOHÉRENCES

**I-1 — Trois méthodes de comptage de "projets distincts" coexistent (voir
A2).** Pour un même filtre CDV/mois/pôle, "nombre de projets" peut afficher
une valeur différente en Vue Département/CDV (méthode 1-2, libellé
d'activité) et en Vue Projet (méthode 3, code fusionné) — **déjà identifié**
dans `docs/audit_projet.md` (point 1.1) comme un risque de cohérence
technique ; ce même écart est ici confirmé comme un risque de **cohérence
métier** : un décideur qui compare deux vues sans connaître cette nuance
peut légitimement croire à une erreur de données là où il n'y a qu'une
différence de définition.

**I-2 — "Sans aucune saisie" (Sciforma) vs "Sans aucune saisie (planif)" :
deux indicateurs distincts, sources indépendantes, au nom presque
identique.** Le premier (A4, `derniereSaisie === null` sur les données
réalisées) n'a plus de tuile dédiée mais continue de colorer en rouge le
tableau "Détails des projets" et d'alimenter le PPT ; le second (A5, colonne
"Charge finale" du fichier de **planification**, sans lien avec la charge
réalisée) a sa propre tuile cliquable. **CLAUDE.md documente déjà
explicitement ce risque de confusion** ("à ne pas confondre malgré le
libellé proche") — c'est un signe que le risque a été identifié par l'équipe
elle-même, mais la mitigation reste seulement documentaire (dans le code),
**rien à l'écran ne distingue visuellement les deux au moment où un
utilisateur clique sur la tuile** (le nom affiché est strictement
"Sans aucune saisie (planif)" avec la précision entre parenthèses, ce qui
est déjà un premier garde-fou, mais un lecteur pressé peut la lire comme une
variante détaillée de la première plutôt que comme une source totalement
indépendante).

**I-3 — Deux jeux de camemberts "3 parts" à des niveaux différents peuvent
prêter à confusion.** La Vue Projet distingue Hors Socle/PRARCH (E2/E3, 2
catégories, sur le **portefeuille projet**), tandis que Vue
Collaborateur/Prestataire distinguent Projets/Activités projets
terminés/Autres activités (A3, 3 catégories, sur **toute l'activité d'une
personne**) — deux découpages différents, tous deux affichés en camembert,
qui ne se recouvrent pas mais peuvent être confondus par un lecteur qui
navigue d'une vue à l'autre sans lire les libellés attentivement.

**I-4 — Vue CDV n'affiche pas de tuile "Part AT"**, contrairement à
Département et Collaborateur qui l'affichent systématiquement (voir C5) —
incohérence mineure de présentation, pas de donnée manquante (la donnée
existe, simplement pas affichée à cet endroit).

### Indicateurs SANS OBJECTIF clair

**O-1 — Tuiles "Regroupements (Parent)" / "Activités / projets" (B5) et
"Regroupements concernés" (C5).** Comptages distincts sans décision associée
identifiable — plus proches d'un indicateur de contrôle de saisie (combien
de catégories actives ce mois-ci) que d'un KPI de pilotage. Personne ne
semble avoir formulé la question de gestion à laquelle ils répondent.

**O-2 — Focus CDV 8 Socle/Autres (C3).** La répartition existe, mais aucun
document ni commentaire du code n'explique pourquoi ce ratio spécifique
mérite un suivi dédié (pourquoi la CDV 8 et pas une autre ? pourquoi Socle
vs Autres et pas un autre découpage ?) — sans cette intention explicite, on
ne peut pas juger si la forme actuelle (cumulé seulement, pas de mensuel) est
suffisante ou non pour l'objectif réel.

**O-3 — "Activités projets terminés" (D3/A3) au niveau collaborateur
individuel.** Utile pour un collaborateur isolé, mais aucune vue département
ne consolide ce volume résiduel post-clôture pour juger si le phénomène est
significatif ou marginal à l'échelle du département (8,95 JH sur la
dernière période connue, selon le référentiel historique — donc
probablement marginal, mais rien sur le site ne le confirme à l'échelle
département).

### Seuils NON DOCUMENTÉS ou arbitraires

**S-1 — Seuil "3 mois sans saisie" (A4).** Origine : décision de l'équipe
projet, remplaçant l'alerte Excel historique "mois isolé à 0 JH" (plus fine
mais jugée redondante) — **aucune trace d'une validation métier du choix
"3" plutôt que "2" ou "4"**. Impact potentiellement élevé : ce seuil pilote
une alerte visible (couleur orange) qui peut influencer une décision de
relance/clôture de projet.

**S-2 — Origine et fraîcheur du budget annuel validé (F3/F5).** Le budget
vient d'une saisie manuelle annuelle dans un classeur Excel séparé
(`KPI_2026_en cours.xlsx`, table "Validé GE RUN") — **aucune indication de
date de validation, d'auteur, ou de périmètre d'exercice n'est visible sur
le site lui-même**. Un utilisateur ne peut pas juger, depuis le site, si le
budget affiché est encore d'actualité.

**S-3 — Seuils des notes PPT (±20 % "mouvement notable", 5 % "éligibilité
groupe", 3 % "seuil Non classé pie").** Choix techniques de développement,
jamais formellement validés comme règle de gestion, et **invisibles sur le
site à l'écran** (seulement dans le texte généré du PPT) — un lecteur du
site ne peut pas reproduire manuellement le raisonnement "notable ou pas"
pour un chiffre qu'il regarde en direct.

**S-4 — Motifs de classification métier codés en dur** (`8-4` = socle,
`-3` = étude, `P??-???` = Hors Socle) — voir A-2. Ce sont des seuils de
classification, pas des seuils numériques, mais de même nature : des règles
qui pilotent directement des indicateurs affichés sans qu'aucune source
métier autre que la rétro-ingénierie du classeur Excel ne les confirme.

### Indicateurs de PILOTAGE manquants

**M-1 — Taux de dépendance à l'externe (par projet, par CDV, dans le
temps).** La donnée existe (G6, croisement prestataire × projet), mais sans
seuil ni alerte : un projet porté à 95 % par un seul prestataire n'est
signalé nulle part, alors que c'est un risque de continuité classique en
pilotage de portefeuille. Aucune tendance dans le temps de la part AT/interne
département n'est non plus tracée (A1 donne un instantané cumulé, jamais un
graphique de la "Part AT" mois par mois au niveau département).

**M-2 — Détection de sur/sous-charge individuelle au niveau département.**
Le classement des collaborateurs (B4) trie mais ne signale rien ; l'Export
individuel (I1) donne un repère "vs moyenne du pôle" mais uniquement pour
une personne à la fois, dans un fichier séparé. Aucune vue département ne
signale les collaborateurs dont la charge s'écarte fortement de la moyenne
de leur pôle (dans un sens comme dans l'autre) — c'est très probablement ce
type d'indicateur ("sur/sous-occupation") que la demande d'audit visait sous
le nom "CAF" (voir remarque en tête de document). **Limite structurelle à
noter** : calculer un vrai taux d'occupation nécessiterait une donnée de
capacité théorique disponible (ETP, jours ouvrés) par collaborateur/pôle,
qui n'existe dans aucune des sources actuelles (Sciforma ne trace que le
réalisé) — un indicateur de charge RELATIVE (vs moyenne du pôle, déjà
esquissé en I1) est réalisable sans cette donnée manquante ; un vrai taux
d'occupation (réalisé / capacité) ne l'est pas en l'état.

**M-3 — Historique inter-génération (déjà identifié dans `docs/audit_projet.md`
point 5.2).** Aucune trace n'est conservée d'une génération de PPT à l'autre
— impossible de savoir si le nombre de lignes en alerte (E8/E9) augmente ou
diminue d'un mois sur l'autre, alors que les notes du PPT (H3/H4) appellent
explicitement cette comparaison sans pouvoir la fournir.

**M-4 — Vue consolidée département du volume "Activités projets terminés"
(post-clôture).** Existe uniquement collaborateur par collaborateur (D3) —
pas de tuile/graphique département agrégeant ce volume, qui serait pourtant
un signal utile de "dette de clôture" à l'échelle du portefeuille.

**M-5 — Délai de saisie / fraîcheur des données.** Aucun indicateur ne
mesure si les collaborateurs saisissent leur charge avec retard (par
exemple, combien de lignes du mois M ont été saisies après le mois M+1) —
utile pour évaluer la fiabilité des indicateurs "temps réel" du site.

### Problèmes de PRÉSENTATION

**P-1 — Budget OBC non sourcé à l'écran (voir S-2).** Aucune date/auteur de
validation affichée à côté du budget annuel — recommandation : afficher au
minimum la mention "budget validé — [nom du classeur / date d'export]" en
en-tête du tableau F3, pour que le chiffre ne soit jamais lu comme "à jour
par défaut".

**P-2 — Écart budgétaire (F3/F4/F5) sans code couleur**, alors que la Vue
Projet applique un traitement rouge/orange à des alertes de criticité
comparable (E9). Un dépassement budgétaire important de 30 % se lit
visuellement de la même façon qu'un écart de 2 %.

**P-3 — Alerte "Inactif depuis 3 mois+" ne distingue pas 3 mois de 11 mois**
d'inactivité — une seule couleur orange pour toute la plage au-delà du
seuil, alors que l'ancienneté de l'inactivité est une information
disponible (`derniereSaisie`) et pertinente pour prioriser une relance.

**P-4 — Absence de tuile "Part AT" en Vue CDV (voir I-4)** — incohérence
mineure avec Département/Collaborateur.

**P-5 — Les seuils/comparaisons temporelles les plus riches du site (H1-H4)
n'existent que dans le PPT généré**, jamais à l'écran — un utilisateur qui
consulte uniquement le site (sans générer de PPT) n'a accès à aucune mise en
perspective automatique ("vs mois précédent", "mouvement notable"), alors
que cette logique existe déjà et pourrait enrichir l'écran lui-même (ex. un
badge "+12 % vs moyenne" à côté d'une tuile).

**P-6 — Pôles OGUR affichés sous forme de code brut** (ex. "A.5.2.1") sans
libellé humain nulle part sur le site (vérifié : aucune table de
correspondance code → nom d'équipe n'existe dans `app.js` ni
`export_data.py`, qui manipulent tous deux le code tel quel). Un lecteur qui
ne connaît pas la nomenclature OGUR par cœur ne peut pas interpréter un
filtre par pôle sans un référentiel externe au site.

---

## Étape 3 — Synthèse priorisée

### Priorité 1 — Définitions à clarifier en premier (risque de fausser une décision)

| # | Point | Impact | Recommandation (à valider, non appliquée) |
|---|---|---|---|
| I-1 | 3 méthodes de comptage "projets distincts" (Département/CDV vs Vue Projet) | Élevé — un décideur peut lire une "erreur de données" là où il n'y a qu'une différence de définition | Documenter l'écart de façon visible dans chaque vue concernée (pas seulement CLAUDE.md), ou harmoniser sur une seule définition si l'intention est qu'elles signifient la même chose |
| I-2 | "Sans aucune saisie" (Sciforma) vs "(planif)" : deux sources indépendantes, nom proche | Élevé — un lecteur peut croire qu'il s'agit d'une déclinaison de la même mesure | Renforcer la distinction à l'écran (ex. bulle d'aide rappelant "source : fichier de planification, indépendant de la charge réalisée" directement sur la tuile) |
| S-1 | Seuil "3 mois" d'inactivité jamais validé métier explicitement | Élevé — pilote une alerte visible utilisée pour des décisions de relance/clôture | Faire confirmer le seuil (ou une plage adaptée par nature de projet) avec le sponsor métier, et documenter la décision comme telle |
| S-2 | Budget OBC non daté/sourcé à l'écran | Moyen à élevé selon la fraîcheur réelle du budget en vigueur | Afficher la provenance/date du budget sur le site, pas seulement dans le code |
| A-2 / S-4 | Motifs de classification métier ("-3", "8-4", `P??-???`) non confirmés comme règle Sciforma officielle | Moyen — silencieux si la convention change | Faire valider ces 3 motifs avec le référent Sciforma, documenter leur source officielle |

### Priorité 2 — Incohérences à corriger

| # | Point | Impact | Recommandation |
|---|---|---|---|
| I-3 | Deux découpages "3 parts" différents (Hors Socle/PRARCH vs Projets/Post-projets/Autres) | Moyen — confusion possible entre vues | Clarifier par un sous-titre explicite sur chaque camembert rappelant le périmètre exact |
| I-4 / P-4 | Pas de tuile "Part AT" en Vue CDV | Faible | Ajouter la tuile pour aligner avec Département/Collaborateur, ou documenter pourquoi elle est absente |
| A-1 | "Effectif"/comptage de collaborateurs non pondéré par le volume | Moyen — risque de surestimer la taille réelle d'une équipe engagée sur un périmètre | Envisager un second chiffre "JH moyen par collaborateur" à côté du comptage brut, ou une note explicite |

### Priorité 3 — Seuils à formaliser

| # | Point | Impact | Recommandation |
|---|---|---|---|
| S-3 | Seuils des notes PPT (±20 %, 5 %, 3 %) jamais validés ni visibles à l'écran | Moyen | Documenter leur origine (heuristique de développement) et les soumettre à validation métier ; envisager de les exposer à l'écran (voir P-5) |
| O-1 / O-2 / O-3 | Indicateurs sans objectif de gestion formulé (comptages distincts B5/C5, Focus CDV8, Activités terminées au niveau individuel) | Faible à moyen | Pour chacun, soit formuler explicitement la question de gestion visée, soit les retirer/rétrograder en indicateur "de contrôle" plutôt que KPI affiché en tuile |

### Priorité 4 — Pilotage : compléments à envisager

| # | Point | Impact | Effort estimé |
|---|---|---|---|
| M-1 | Seuil de dépendance à l'externe (par projet/CDV) + tendance Part AT dans le temps | Moyen à élevé si l'externalisation est un sujet de pilotage actif | Faible (seuil sur donnée déjà calculée) à moyen (graphique de tendance) |
| M-2 | Signal de sur/sous-charge individuelle au niveau département (probable intention derrière "CAF") | Élevé si un enjeu RH de charge existe déjà | Moyen pour une charge RELATIVE (vs moyenne du pôle, déjà esquissée en I1) ; élevé et hors périmètre actuel pour un vrai taux d'occupation (nécessite une donnée de capacité absente des sources actuelles) |
| M-3 | Historique inter-génération PPT (déjà signalé dans `docs/audit_projet.md`) | Moyen | Élevé (mécanisme de persistance nouveau) |
| M-4 | Vue consolidée département "Activités projets terminés" | Faible (volume marginal à ce jour, ~9 JH) | Faible |
| M-5 | Délai de saisie / fraîcheur des données | Faible à moyen | Moyen (nécessite une donnée de date de saisie, pas seulement de mois d'activité) |

### Priorité 5 — Présentation

| # | Point | Impact | Effort |
|---|---|---|---|
| P-2 | Pas de code couleur sur les écarts budgétaires OBC | Moyen — signal financier critique traité visuellement comme neutre | Faible (réutiliser le patron rouge/orange déjà en place Vue Projet) |
| P-3 | Alerte "inactif" ne distingue pas l'ancienneté au-delà du seuil | Faible à moyen | Faible (graduer la teinte ou afficher le nombre de mois) |
| P-5 | Mises en perspective riches (H1-H4) enfermées dans le PPT, absentes de l'écran | Moyen | Moyen (réutiliser `deltaPhrase`/`genericMonthlyTrend` déjà écrits pour afficher un delta à l'écran) |
| P-6 | Pôles OGUR affichés en code brut sans libellé humain | Faible à moyen selon la familiarité des lecteurs avec la nomenclature | Faible (table de correspondance code → libellé, si elle existe quelque part côté RH) |

---

*Aucune modification n'a été apportée au projet pour produire cet audit.
Toutes les recommandations ci-dessus sont en attente de décision avant toute
implémentation.*
