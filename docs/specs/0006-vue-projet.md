---
id: SPEC-0006
titre: Vue Projet
statut: implémentée
date: 2026-11-17
adr:
  - ADR-0002
  - ADR-0004
  - ADR-0005
  - ADR-0006
capacite: restitution-des-indicateurs
---

## Problème
Les vues Département ([SPEC-0004](0004-vue-departement.md)) et CDV ([SPEC-0005](0005-vue-cdv.md)) montrent où partent les JH, mais pas l'état du portefeuille de projets : quels projets démarrent, lesquels ne sont plus saisis depuis trois mois, lesquels n'ont jamais été saisis, comment se répartissent projets Hors Socle et PRARCH. L'ancien outil avait une Vue Projet pour cela. Ses alertes étaient calculées en JS sur des mois sans année (écart modulo 12), une ligne projet y portait un seul Parent et un seul pôle, et ses contrôles de cohérence n'écrivaient que dans la console.

[SPEC-0002](0002-indicateurs-independants-des-filtres.md) calcule déjà en Python, sur des mois qui portent leur année, les lignes projet, leurs alertes, leur première et dernière saisie et la liste planif « sans aucune saisie » ; [SPEC-0003](0003-squelette-du-site-et-livrables-html.md) les embarque dans les deux versions, recalculés sur les seuls mois publiés pour la version publique. Cette spec ajoute la troisième vue, qui les affiche.

## Objectifs
- La Vue Projet de l'ancien outil est reprise : filtre CDV de premier niveau, tuiles (dont quatre cliquables : Nouveautés, Études, Inactifs depuis 3 mois+, Sans aucune saisie (planif)), répartitions Hors Socle / PRARCH ou par projet, projets actifs et consommé par mois, tableau « Détails des projets » groupé par CDV avec alertes, recherche et dépliage des collaborateurs dans la version nominative.
- Les alertes, la première et la dernière saisie d'un projet viennent des indicateurs Python ; le JS ne les recalcule pas.
- Les « Activités Post Projets » (catégorie `Activités projets terminés`) n'apparaissent nulle part dans la vue.
- La version publique n'expose ni nom, ni détail par personne, ni nouvel effectif, et respecte les mois non publiés.

## Hors périmètre
- **Exports** (PNG, Excel, PowerPoint), comme pour [SPEC-0004](0004-vue-departement.md) et [SPEC-0005](0005-vue-cdv.md) : ils sont traités par [ADR-0007](../decisions/0007-exports.md).
- **Bornage de la fenêtre des alertes** : les alertes valent sur toute la table embarquée (section 1) ; leur éventuel bornage se décidera avec celui de l'historique ([SPEC-0003](0003-squelette-du-site-et-livrables-html.md), hors périmètre).
- **Alignement de la Vue CDV** sur le périmètre projet de cette vue : différence signalée (Impacts), à reprendre dans une prochaine version de [SPEC-0005](0005-vue-cdv.md).
- **Alerte « mois isolé à 0 JH »** de l'ancien classeur : non reprise ([SPEC-0002](0002-indicateurs-independants-des-filtres.md)).
- **Tuile « Sans saisie » issue des charges** : retirée dans l'ancien outil ; l'alerte « sans saisie » ne sert qu'à la coloration du tableau.
- **Navigation vers la Vue Collaborateur** depuis un collaborateur déplié : cette vue n'est pas livrée.
- **Pôle OGUR comme axe de regroupement** : le pôle reste un filtre.

## Comportement attendu
L'écran est décrit par [ECR-004](../ecrans/ECR-004-vue-projet.md). Les règles ci-dessous sont celles qui dépendent des données. Ce qui est commun avec les vues déjà livrées (formats, libellés de mois, palettes, composition publique, seuil des petits pôles, contrôle de cohérence visible) suit [SPEC-0003](0003-squelette-du-site-et-livrables-html.md), [SPEC-0004](0004-vue-departement.md) et [SPEC-0005](0005-vue-cdv.md) sans être réécrit ici.

### 1. Lignes de la vue
- Une **ligne de projet** est une ligne de la table dont `est_projet` est vrai (section 9), c'est-à-dire de catégorie `Projets` ([SPEC-0001](0001-lecture-des-sources-et-table-de-faits.md), règle 10). C'est le même périmètre que les lignes projet de [SPEC-0002](0002-indicateurs-independants-des-filtres.md) : les lignes `Activités projets terminés` en sont exclues, même quand leur activité commence par un code projet.
- Un **projet** est une valeur de `cle_projet` ([SPEC-0001](0001-lecture-des-sources-et-table-de-faits.md), règle 6) : `P26-104 Lot 1` et `P26-104 Lot 2` sont un seul projet.
- Les **indicateurs d'un projet** (`alerte`, `premiere_saisie`, `derniere_saisie`) sont lus dans les lignes projet embarquées, par sa `cle_projet`. Ils ne dépendent d'aucun filtre : une alerte est celle du projet tous pôles et tous Parents confondus.
- **Pas de fenêtre de temps** : les alertes sont relatives au dernier mois des données et ne sont pas bornées. Un projet terminé depuis deux ans reste `inactif`, et compte dans la tuile et le panneau Inactifs, tant qu'il figure dans la table embarquée ; la vue n'écarte aucun projet selon l'ancienneté de sa dernière saisie.
- **Projet sous plusieurs Parents** : il a une ligne dans le bloc de chacun de ses Parents du tableau, avec les JH de chacun (section 7), et une seule ligne dans un panneau, de Rattachement « plusieurs » (section 4). Il n'y a pas de Parent principal.
- **Projet de plusieurs classifications** : il compte dans chacune des séries Hors Socle et PRARCH où il a des lignes (sections 5 et 6), et porte les deux badges dans le tableau (section 7). Il ne compte qu'une fois dans la tuile Projets distincts.
- Les tuiles Études, le panneau Études et la tuile Sans aucune saisie (planif) ont leur propre périmètre (sections 3 et 4).

### 2. Filtres
- **CDV** (premier niveau, en tête de vue) :
  - « Toutes les CDV » (valeur initiale), puis chaque `parent` qui porte au moins une ligne de projet dans la table embarquée, quels que soient les autres filtres, dans l'ordre de `ordre_parent` ([SPEC-0004](0004-vue-departement.md), section 7) : Parents de CDV par numéro croissant, puis les regroupements transverses ;
  - libellé d'une option : « CDV <n> » pour un `parent` dont `cdv` est non vide, le `parent` sinon ;
  - l'option « Sans CDV » de l'ancien outil disparaît : toute ligne a un `parent` ([SPEC-0001](0001-lecture-des-sources-et-table-de-faits.md), section 3) ;
  - choisir un `parent` restreint toute la vue aux lignes de ce `parent`, sauf la tuile et le panneau Sans aucune saisie (planif).
- **Badge de sélection** : quand un `parent` est choisi, un badge à côté du filtre affiche son libellé d'option sur une pastille à la couleur du `parent` : couleur de la CDV (palette CDV, ton neutre hors de 1 à 9), sinon couleur de son `groupe_activite`, ton neutre pour « Non classé » (même règle que les en-têtes de bloc de [SPEC-0005](0005-vue-cdv.md), section 7). Pas de badge avec « Toutes les CDV ».
- **Période** et **Pôle OGUR** : mêmes options, même ordre et mêmes règles publiques que la Vue Département ([SPEC-0004](0004-vue-departement.md), section 1). La période est un choix unique : un mois ou le cumul.
- **Portée des filtres** :

  | Élément | CDV | Période | Pôle |
  |---|---|---|---|
  | Tuiles Projets distincts, Total JH, JH interne, JH AT | oui | oui | oui |
  | Tuile et panneau Nouveautés | oui | fixe le mois de référence (section 3) | oui |
  | Tuile et panneau Études | oui | oui | oui |
  | Tuile et panneau Inactifs depuis 3 mois+ | oui | non | oui |
  | Tuile et panneau Sans aucune saisie (planif) | non | non | non |
  | Répartitions (section 5) | oui | oui | oui |
  | Projets actifs par mois, Consommé projets par mois | oui | non : tous les mois | oui |
  | Détails des projets : projets listés | oui | non : tous les mois | oui |
  | Détails des projets : colonnes JH, Collaborateurs, dépliage | oui | oui | oui |

- **Indication sous les filtres** : « Chiffres cumulés sur les N mois disponibles. » en cumul ; « Chiffres du mois sélectionné uniquement (les graphiques par mois restent sur toute la période). » pour un mois isolé.
- **Mention de cumul partiel** (version publique) : même règle et mêmes textes que la Vue Département ([SPEC-0004](0004-vue-departement.md), section 1).
- **Indépendance** : ces filtres appartiennent à la Vue Projet ; ils ne changent ni les filtres ni le contenu des autres vues, et inversement.

### 3. Tuiles
Dans cet ordre :
- **Projets distincts** : nombre de `cle_projet` distinctes des lignes de projet de la sélection (CDV, période, pôle), lignes à 0 JH comprises, comme la tuile homonyme de la Vue CDV ([SPEC-0005](0005-vue-cdv.md), CA-9).
- **Total JH**, **JH interne**, **JH AT** : sommes sur les lignes de projet de la sélection.
- **Nouveautés — <mois>** (cliquable) :
  - mois de référence : le mois choisi dans le filtre Période, ou, en cumul, le dernier mois des données (`dernier_mois` des indicateurs) ; le libellé porte l'année (« Nouveautés — Septembre 2026 ») ;
  - valeur : nombre de projets présents dans les lignes de projet de la sélection CDV et pôle, tous mois confondus, dont la `premiere_saisie` est égale au mois de référence ;
  - sans dernier mois des données (table vide, ou aucun mois publié en version publique) : libellé « Nouveautés », valeur 0.
- **Études distinctes** (cliquable) : deux valeurs côte à côte, « N • X JH », où N est le nombre de valeurs distinctes non vides de `etude` ([SPEC-0001](0001-lecture-des-sources-et-table-de-faits.md), règle 7) des lignes de la sélection (CDV, période, pôle), toutes catégories confondues, et X la somme de leurs JH. Le second nombre est plus petit et plus clair que le premier.
- **Inactifs depuis 3 mois+** (cliquable) : nombre de projets présents dans les lignes de projet de la sélection CDV et pôle, tous mois confondus, dont l'`alerte` est `inactif`. La valeur prend la couleur `--tuile-alerte` quand elle est non nulle, la couleur ordinaire du texte à 0.
  - **Couleur par thème, contraste d'au moins 4,5:1** (révision du 2026-11-24) : `--tuile-alerte` est une variable commune aux deux tuiles d'alerte, Inactifs depuis 3 mois+ et Sans aucune saisie (planif), définie pour chaque thème et dérivée du bordeaux, comme toute couleur de la feuille de style. Le texte de la valeur a un contraste WCAG d'au moins 4,5:1 sur la surface (`--neutre-surface`), sur le fond (`--neutre-fond`) et sur le fond de survol des tuiles cliquables de chaque thème (CA-57), même méthode que les écarts de la Vue OBC ([SPEC-0007](0007-vue-obc.md) CA-41). `--status-critical` (`#B32340` dans les deux thèmes) tombe à 2,5:1 sur la surface sombre `#1E2024`.

    | Variable | Thème clair | Thème sombre |
    |---|---|---|
    | `--tuile-alerte` | `var(--bordeaux)`, soit `#B32340` : 6,5:1 sur la surface `#FFFFFF`, 6,1:1 sur le fond `#F7F7F5` | `color-mix(in srgb, var(--bordeaux) 50%, white)`, soit `#D991A0` : 6,6:1 sur la surface `#1E2024`, 7,4:1 sur le fond `#141518` |

    Ratios calculés selon la formule de luminance relative de WCAG 2.x sur les valeurs de `src/indicateurs/site/style.css`. Les deux tuiles d'alerte étant cliquables, elles partagent le même fond de survol (`.tuile-cliquable:hover`, `color-mix(in srgb, var(--survol) 18%, var(--neutre-surface))`, soit `#E7EEF8` en clair et `#2F3844` en sombre), qui a été vérifié aussi : 5,6:1 en clair, 4,8:1 en sombre, pour l'une comme pour l'autre. La teinte sombre retenue est donc plus claire que celui de `--ecart-defavorable` (`#CE7083`), qui ne donnerait que 3,5:1 sur ce fond de survol.
- **Sans aucune saisie (planif)** (cliquable) : le `nombre` de la liste planif ([SPEC-0002](0002-indicateurs-independants-des-filtres.md), section 3), indépendant de tous les filtres de la vue. Sa valeur prend la couleur `--tuile-alerte`, la même que la tuile Inactifs depuis 3 mois+, quand elle est non nulle, la couleur ordinaire du texte à 0 (décision du 2026-11-24). À ne pas confondre avec l'alerte `sans saisie` du tableau.

### 4. Panneaux des tuiles cliquables
- **Ouverture** : cliquer une tuile cliquable ouvre, sous les tuiles, son panneau, intitulé comme la tuile ; un second clic le ferme. Les quatre panneaux sont indépendants et peuvent être ouverts ensemble. Tous sont fermés à l'état initial.
- **Rattachement** d'une ligne de panneau : le `parent` de ses lignes dans la sélection, au libellé d'option du filtre CDV (« CDV <n> » ou `parent`), ou « plusieurs » si elles en ont plusieurs distincts. **Objet de coût** : l'`objet_cout`, « plusieurs » s'il y en a plusieurs valeurs non vides distinctes, vide s'il n'y en a aucune (règle de [SPEC-0004](0004-vue-departement.md), section 6).
- **Nouveautés** : une ligne par projet compté dans la tuile.
  - Colonnes : Code (`code_projet`), Projet (`libelle_projet`, section 9), Rattachement, Objet de coût, JH du mois de référence (Total JH du projet ce mois-là, dans la sélection CDV et pôle).
  - Lignes groupées par Rattachement, sous un en-tête coloré à la couleur du `parent` (même règle que le badge, section 2) : groupes dans l'ordre de `ordre_parent`, « plusieurs » en dernier sur un fond neutre ; dans un groupe, ordre de `cle_projet`.
- **Études** : une ligne par valeur de `etude` comptée dans la tuile.
  - Colonnes : Libellé (la valeur de `etude`), Rattachement, JH (total de l'étude dans la sélection), Objet de coût.
  - Tri par JH décroissant.
  - Contrôle de cohérence visible : si la somme des JH des lignes diffère de plus de 0,01 JH du total affiché sur la tuile, « Écart de cohérence : somme des lignes (X JH) ≠ total (Y JH). » s'affiche en tête du panneau.
- **Inactifs depuis 3 mois+** : une ligne par projet compté dans la tuile.
  - Colonnes : Projet (`libelle_projet`), Code, Objet de coût, Rattachement, Dernière saisie (`derniere_saisie`, au format `Juin 2026`).
  - Ordre de `cle_projet`.
- **Sans aucune saisie (planif)** : une ligne par ligne de la liste planif, dans l'ordre de la liste.
  - Colonnes : Code (`code`), Libellé (`libelle`), Objet de coût (`objet_cout`), Rattachement (`rattachement`).
- **Cellule vide** : une valeur vide s'affiche « — ». **Panneau sans ligne** : « Aucune ligne. ».
- **Dépliage des collaborateurs** (version nominative seulement) :
  - **Nouveautés** et **Inactifs** : cliquer une ligne déplie ou replie, sous elle, les collaborateurs du projet sur les lignes de projet de la sélection CDV et pôle, **tous mois confondus** quel que soit le filtre Période (un projet inactif n'a, par construction, aucune saisie récente). Colonnes : Collaborateur (nom affiché selon [SPEC-0004](0004-vue-departement.md), section 8), Pôle OGUR (pôles distincts, séparés par une virgule), Total JH, Dernière saisie (dernier `annee_mois` où son total sur le projet est non nul).
  - **Études** : cliquer une ligne déplie ou replie les collaborateurs de l'étude sur les lignes de la sélection (CDV, période, pôle). Colonnes : Collaborateur, Pôle OGUR, Total JH, une colonne par mois affiché (tous les `annee_mois` de la table en cumul, le seul mois choisi sinon ; « – » quand la cellule n'a pas de JH).
  - Dans les trois cas : collaborateurs de total non nul, tri par Total JH décroissant ; plusieurs lignes dépliées en même temps ; « Aucun collaborateur avec saisie sur cette sélection. » quand il n'y en a aucun ; sous une étude dépliée, contrôle de cohérence visible entre la somme des collaborateurs et le JH de l'étude, même message.
  - **Sans aucune saisie (planif)** : jamais dépliable.

### 5. Répartitions
Deux graphiques côte à côte, qui changent de forme selon le filtre CDV.
- **Avec « Toutes les CDV »** :
  - « Répartition du nombre de projets » : une barre horizontale empilée « Projets », deux séries, « Hors Socle » (nombre de `cle_projet` distinctes des lignes de projet de la sélection dont `classification` vaut `Hors Socle`) et « PRARCH » (idem avec `PRARCH`) ;
  - « Répartition du consommé » : même forme, valeurs en Total JH des lignes de projet de la sélection de chaque classification ;
  - les lignes de `classification` vide n'entrent dans aucun des deux graphiques ;
  - couleurs : bleu pétrole (`--bleu-petrole`, `#056B7D`) pour Hors Socle, jaune (`--jaune`, `#FBAA00`) pour PRARCH, reprises de l'ancienne charte (`--series-hors-socle`, `--series-prarch`) ; le texte posé sur le jaune est contrasté ([SPEC-0003](0003-squelette-du-site-et-livrables-html.md), section 10) ;
  - légende sous chaque graphique : « Hors Socle : X (Y %) » et « PRARCH : X (Y %) », X en entier pour le nombre de projets, en JH (« 120,0 JH ») pour le consommé, Y rapporté à la somme des deux séries ; quand cette somme est nulle, « Aucune donnée pour cette sélection. » remplace la légende ;
  - infobulle : « <série> : X (Y %) », mêmes formats.
- **Avec un `parent` choisi** (le partage Hors Socle / PRARCH peut n'avoir qu'une part dans une seule CDV) :
  - titres : « Projets de <libellé> — nombre de mois actifs » et « Projets de <libellé> — JH consommé », où <libellé> est celui de l'option du filtre CDV ;
  - une barre horizontale par projet des lignes de projet de la sélection, intitulée « <code_projet> — <libelle_projet> » ;
  - **nombre de mois actifs** : nombre d'`annee_mois` de la sélection où le Total JH du projet est strictement positif après arrondi à 4 décimales (définition d'un mois qui porte une saisie, [SPEC-0002](0002-indicateurs-independants-des-filtres.md), section 2) ; avec un mois choisi, 0 ou 1. Barres triées par nombre décroissant, puis par `cle_projet` ; couleur selon la classification des lignes du projet dans la sélection : Hors Socle ou PRARCH si elle est unique, ton neutre si elle est vide ou s'il y en a plusieurs ;
  - **JH consommé** : barres empilées JH interne / JH AT, triées par Total JH décroissant, puis par `cle_projet` ;
  - la hauteur du graphique croît avec le nombre de projets, pour qu'une barre reste lisible.

### 6. Graphiques par mois
Ils suivent les filtres CDV et Pôle, jamais la période : ils montrent toujours tous les `annee_mois` de la table (en version publique, les seuls mois publiés), dans l'ordre chronologique.
- **Nombre de projets actifs par mois** : barres verticales empilées « Hors Socle » / « PRARCH », mêmes couleurs qu'en section 5 ; pour chaque mois, le nombre de `cle_projet` distinctes de chaque classification dont le Total JH ce mois-là est strictement positif après arrondi à 4 décimales. Un seul total, entier, au sommet de chaque pile, masqué quand plus de 12 barres sont dessinées.
- **Consommé projets par mois** : barres verticales empilées JH interne / JH AT des lignes de projet, couleurs des séries interne et AT ; un seul total au sommet de chaque pile, masqué au-delà de 12 barres, comme l'évolution mensuelle de la Vue Département ([SPEC-0004](0004-vue-departement.md), section 5).
- **Légende** : cliquer une entrée masque ou réaffiche la série dans ce graphique.

### 7. Détails des projets
- **Projets listés** : une ligne par couple (`parent`, `cle_projet`) des lignes de projet de la sélection CDV et pôle, **tous mois confondus** : un projet sans JH dans le mois choisi reste listé, avec des JH à 0, pour que les alertes du tableau restent celles des tuiles. Un projet saisi sous deux Parents a une ligne dans chacun des deux blocs, avec les JH de chacun ; ses alertes, sa première et sa dernière saisie sont les mêmes dans les deux.
- **Blocs** : un bloc par `parent` qui a au moins une ligne, dans l'ordre de `ordre_parent`. L'ordre des blocs ne change jamais, quel que soit le tri.
  - En-tête : le libellé d'option du `parent` (section 2) ; « N projet(s) » ; Collaborateurs (version nominative : `id_collaborateur` distincts des lignes du bloc dans la sélection, période comprise ; « — » en version publique) ; JH interne, JH AT et Total JH du bloc sur la période, dans cet ordre.
  - Couleur de l'en-tête : fond plein à la couleur du `parent` (même règle que le badge), texte contrasté. Les lignes projet gardent un fond neutre, sauf alerte.
  - Tous les blocs sont repliés à l'état initial ; un clic sur l'en-tête déplie ou replie le bloc ; plusieurs blocs peuvent être dépliés.
  - Deux boutons en tête du tableau, « Tout déplier » et « Tout replier », déplient ou replient tous les blocs.
- **Colonnes d'une ligne projet**, dans cet ordre (les colonnes JH dans l'ordre JH interne, JH AT, Total JH, comme dans les autres vues) :
  - Code : `code_projet` ;
  - Projet : `libelle_projet` ;
  - Objet de coût : l'`objet_cout` de ses lignes du bloc, « plusieurs » ou vide (règle de la section 4) ;
  - Collaborateurs : version nominative, nombre d'`id_collaborateur` distincts de ses lignes du bloc dans la sélection, période comprise, ligne à 0 JH comprise (définition de [SPEC-0005](0005-vue-cdv.md), section 7) ; « — » en version publique ;
  - Statut : un badge par valeur non vide distincte de `classification` de ses lignes du bloc (« Hors Socle », « PRARCH »), puis le badge d'alerte ;
  - JH interne, JH AT, Total JH, sur la période ;
  - Dernière saisie : `derniere_saisie` au format `Août 2026`, « — » si elle est vide.
- **Alertes** (lues dans la ligne projet, section 1) :
  - `sans saisie` : ligne mise en évidence en rouge (`--status-critical`, bordeaux) et badge « Sans saisie » ;
  - `inactif` : ligne mise en évidence en orange (`--status-warning`) et badge « Inactif > 3 mois » ;
  - les deux sont exclusives ; le badge textuel accompagne toujours la couleur ; un en-tête de bloc n'est jamais coloré par une alerte.
- **Tri** : à l'intérieur de chaque bloc, par Total JH décroissant à l'état initial. Les en-têtes Code, Projet, Objet de coût, Collaborateurs (version nominative seulement), JH interne, JH AT, Total JH et Dernière saisie sont triables ; Statut ne l'est pas. Un clic trie par la colonne, un nouveau clic inverse l'ordre ; le tri vaut pour tous les blocs. Le tri par Dernière saisie est chronologique, les valeurs vides en dernier dans l'ordre croissant (donc en premier dans l'ordre décroissant).
  - **Sens du premier clic** : ordre croissant pour Code, Projet, Objet de coût (alphabétique, comparaison en français sans casse ni accents) et Dernière saisie (chronologique) ; ordre décroissant pour Collaborateurs, JH interne, JH AT et Total JH. Un clic sur la colonne de tri en cours inverse l'ordre. À valeur égale, les projets sont rangés par `cle_projet`.
- **Recherche** : un champ au-dessus du tableau filtre les lignes projet en plus des filtres CDV, période et pôle, jamais à leur place.
  - Texte indicatif du champ vide : « Rechercher un code ou un libellé de projet ».
  - Champs cherchés : le code et le libellé du projet seulement, ni l'objet de coût, ni le Parent, ni un collaborateur.
  - Correspondance : le terme saisi, une fois normalisé (minuscules, accents retirés, espaces de début et de fin retirés, suites d'espaces réduites à une seule), est contenu dans le `code_projet` ou dans le `libelle_projet` normalisés de la même façon. Un terme vide après normalisation ne filtre rien.
  - Pendant une recherche, seuls les blocs qui contiennent une ligne trouvée sont affichés, et ils sont dépliés ; l'état replié ou déplié choisi à la main n'est pas modifié, seulement outrepassé. Vider le champ rend aux blocs cet état.
  - La partie trouvée du code ou du libellé est surlignée (fond `--jaune`, texte contrasté), jamais avec la couleur d'une alerte.
  - À côté du champ : « N projet(s) trouvé(s) », N étant le nombre de lignes trouvées ; rien quand le champ est vide. Aucune ligne trouvée : « Aucun projet trouvé. » à la place des blocs.
- **Dépliage d'un projet** (version nominative seulement) : cliquer une ligne projet déplie ou replie, sous elle, ses collaborateurs de total non nul sur ses lignes du bloc dans la sélection (CDV, période, pôle). Colonnes : Collaborateur (nom affiché), Pôle OGUR, JH interne, JH AT, Total JH, une colonne par mois affiché. Tri par Total JH décroissant. Plusieurs projets peuvent être dépliés ; le dépliage reste possible pendant une recherche. « Aucun collaborateur avec saisie sur cette sélection. » quand il n'y en a aucun.
- **Conservation** : blocs dépliés, projets dépliés, panneaux ouverts, lignes de panneau dépliées, tri et terme de recherche sont conservés à travers les changements de filtre tant que l'élément existe, et quand on quitte la vue puis qu'on y revient ([ECR-001](../ecrans/ECR-001-coquille-du-site.md) RN-2). Un bloc ou un projet déplié qui sort de la sélection (CDV, période, pôle) perd son dépliage : s'il y revient après un nouveau changement de filtre, il est replié. Une recherche ne fait sortir aucun élément de la sélection : elle n'efface aucun dépliage.
- **Contrôle de cohérence visible** : « Écart de cohérence : somme des lignes (X JH) ≠ total (Y JH). », quand l'écart dépasse 0,01 JH :
  - en tête du tableau, si la somme des Total JH des blocs diffère du Total JH des lignes de projet de la sélection ;
  - sous un projet déplié, si la somme de ses collaborateurs diffère de son Total JH.
- **Sélection vide** : « Aucun projet pour cette sélection. ».

### 8. Version publique
- **Rien de nominatif** : pas de dépliage de collaborateurs, ni dans le tableau ni dans les panneaux ; pas de chevron ; colonne Collaborateurs et Collaborateurs des en-têtes de bloc à « — », non triable ; aucun élément du niveau collaborateur dans le HTML. Les colonnes restent présentes, pour garder les mêmes colonnes dans les deux versions ([SPEC-0005](0005-vue-cdv.md), section 9).
- **Tuiles cliquables et panneaux conservés** : leurs lignes sont des projets, des études ou des lignes planif, pas des personnes.
- **Aucun nouvel effectif** : la vue n'embarque aucun compte de collaborateurs par projet, par étude ni par Parent.
- **Mois non publiés** : absents du filtre Période, des graphiques par mois et des colonnes de mois des dépliages. Les indicateurs des projets (alertes, première et dernière saisie, dernier mois) sont ceux de la version publique, calculés sur les seuls mois publiés ([SPEC-0003](0003-squelette-du-site-et-livrables-html.md), section 4) : en cumul, le mois de référence des Nouveautés est le dernier mois publié, un projet démarré dans un mois non publié n'est pas une nouveauté, et un projet dont la seule saisie est dans un mois non publié y est « Sans saisie ». La vue n'ajoute aucune mention à ce sujet : l'en-tête de la coquille affiche déjà les mois non publiés ([ECR-001](../ecrans/ECR-001-coquille-du-site.md)).
- **Pôles** : libellés publics, seuil mois par mois et mention de cumul partiel, comme la Vue Département.

### 9. Colonnes d'affichage calculées en Python
SRV-007 ajoute aux données embarquées, dans les deux versions, deux colonnes dérivées de la table qu'il embarque (table de faits ou table publique). Ce ne sont pas de nouvelles règles de classement :
- **`est_projet`** : vrai si la `categorie` est `Projets`. Le JS ne connaît aucun libellé de catégorie.
- **`libelle_projet`** : libellé d'affichage d'un projet, identique sur toutes les lignes de même `cle_projet`, vide quand `cle_projet` est vide : le `libelle_activite` ([SPEC-0005](0005-vue-cdv.md), section 8) de l'activité du projet qui porte le plus grand Total JH sur toute la table embarquée, catégorie `Projets` seule ; à égalité, le premier dans l'ordre alphabétique. Il ne dépend d'aucun filtre : un projet a le même libellé dans le tableau, les panneaux Nouveautés et Inactifs, les barres des répartitions par projet et la recherche, quels que soient la CDV, la période et le pôle choisis.

Les autres valeurs utilisées existent déjà : `cle_projet`, `code_projet`, `classification`, `etude`, `objet_cout`, `parent`, `cdv`, `groupe_activite`, `ordre_parent`, `libelle_activite` dans la table ; `dernier_mois`, `lignes_projet` et `planif_sans_saisie` dans les indicateurs. Le JS ne recalcule ni alerte, ni première ou dernière saisie. Il ne connaît que les valeurs `Hors Socle` et `PRARCH` de `classification`, comme constantes d'affichage (séries et couleurs), à la manière du numéro 8 du Focus CDV 8.

Le seul seuil appliqué en JS est celui du **mois actif** (sections 5 et 6) : son comptage dépend de la CDV et du pôle choisis, et ne peut donc pas être précalculé sans embarquer des JH par projet, pôle et Parent. Il reprend tel quel le seuil de [SPEC-0002](0002-indicateurs-independants-des-filtres.md), section 2, comme seuil d'affichage ; la règle est écrite dans cette spec et vérifiée par CA-26.

## Critères d'acceptation
Les critères de rendu se vérifient sur les fonctions de préparation de la vue (modèle de vue) sous `node --test`, à partir d'une table et d'indicateurs synthétiques ; les règles de navigation d'[ECR-004](../ecrans/ECR-004-vue-projet.md) se vérifient contre le faux DOM d'[ADR-0005](../decisions/0005-test-de-l-affichage-par-faux-dom.md) ; les colonnes `est_projet` et `libelle_projet` se vérifient sous pytest.

### Filtres
- **CA-1** : Sur une table où les Parents `3 - Data` et `1 - Socle` (CDV 3 et 1) et `PIN-1 Instance` portent des lignes de projet, et où `RI-4 Gouvernance` n'en porte aucune, le filtre CDV propose, dans cet ordre, « Toutes les CDV », « CDV 1 », « CDV 3 », « PIN-1 Instance », et ni `RI-4 Gouvernance` ni « Sans CDV ».
- **CA-2** : Un `parent` dont les seules lignes portant un code projet sont de catégorie `Activités projets terminés` n'est pas proposé dans le filtre CDV.
- **CA-3** : Sur les tables de [SPEC-0004](0004-vue-departement.md) CA-1 et CA-3, les filtres Période et Pôle OGUR de la Vue Projet proposent les mêmes options, dans le même ordre, que ceux de la Vue Département.
- **CA-4** : À l'ouverture de la vue, le filtre CDV vaut « Toutes les CDV », la Période « Tous les mois (cumulé) », le Pôle « Tous les pôles OGUR », aucun badge n'est affiché, les quatre panneaux sont fermés, tous les blocs du tableau sont repliés et le champ de recherche est vide.
- **CA-5** : Avec « CDV 3 » choisie, les tuiles autres que Sans aucune saisie (planif), les répartitions, les graphiques par mois et le tableau ne portent que sur les lignes de `parent` `3 - Data` ; la somme des Total JH obtenus avec chacune des options du filtre CDV autres que « Toutes les CDV » est égale au Total JH obtenu avec « Toutes les CDV ».
- **CA-6** : Avec « Septembre 2026 » et le pôle `A.5.2.1` choisis, les tuiles Projets distincts, Total JH, JH interne, JH AT et Études, les répartitions et les colonnes JH du tableau ne portent que sur les lignes de ce mois et de ce pôle ; les graphiques par mois portent sur tous les mois de ce pôle ; la tuile Inactifs et la liste des projets du tableau sont celles du cumul pour ce pôle.
- **CA-7** : Après le choix de « Septembre 2026 », d'un pôle et de « CDV 3 » dans la Vue Projet, les vues Département et CDV gardent leurs filtres et leur contenu ; l'inverse vaut aussi.
- **CA-8** : L'indication sous les filtres est « Chiffres cumulés sur les 3 mois disponibles. » en cumul sur une table de trois mois, et « Chiffres du mois sélectionné uniquement (les graphiques par mois restent sur toute la période). » avec un mois choisi.
- **CA-9** : Avec « CDV 3 » choisie, le badge affiche « CDV 3 » sur une pastille `var(--cdv-3)` ; avec `PIN-1 Instance`, il affiche `PIN-1 Instance` sur la couleur du groupe `PIN` ; avec « Toutes les CDV », il n'y a pas de badge.

### Tuiles
- **CA-10** : Sur une table synthétique dont les totaux sont connus, les tuiles Projets distincts, Total JH, JH interne et JH AT sont égales aux valeurs attendues ; les lignes `P26-104 Lot 1` et `P26-104 Lot 2` comptent pour un projet ; une ligne de catégorie `Activités projets terminés` dont l'activité commence par `P21-138` n'entre dans aucune tuile.
- **CA-11** : Avec un dernier mois des données `2026-09`, deux projets de première saisie `2026-09` et un de première saisie `2026-08` : en cumul, la tuile s'intitule « Nouveautés — Septembre 2026 » et vaut 2 ; avec « Août 2026 » choisi, elle s'intitule « Nouveautés — Août 2026 » et vaut 1.
- **CA-12** : Un projet de première saisie `2026-09` dont toutes les lignes sont du pôle `A.5.2.1` compte dans la tuile Nouveautés avec « Tous les pôles OGUR » et avec `A.5.2.1`, et pas avec `A.5.0.0`.
- **CA-13** : Sur une table où trois valeurs distinctes de `etude` portent 4,0, 6,0 et 2,5 JH dans la sélection, la tuile Études distinctes affiche « 3 » et « 12,5 JH ».
- **CA-14** : La tuile Inactifs depuis 3 mois+ compte les projets d'`alerte` `inactif` présents dans la sélection CDV et pôle ; elle garde la même valeur en cumul et avec chaque mois choisi ; sa valeur porte la couleur `--tuile-alerte` quand elle est non nulle et la couleur ordinaire à 0.
- **CA-15** : La tuile Sans aucune saisie (planif) est égale au `nombre` de la liste planif embarquée, quels que soient le filtre CDV, la période et le pôle.
- **CA-16** : Sur une table vide, la tuile Nouveautés s'intitule « Nouveautés » et vaut 0, et toutes les autres tuiles valent 0.

### Panneaux
- **CA-17** : Un clic sur la tuile Inactifs ouvre son panneau sous les tuiles, un second clic le ferme ; les panneaux Nouveautés et Études peuvent être ouverts en même temps que lui.
- **CA-18** : Le panneau Nouveautés a une ligne par projet compté dans la tuile, avec Code, Projet, Rattachement, Objet de coût et le Total JH du projet dans le mois de référence ; ses lignes sont groupées par Rattachement, groupes dans l'ordre de `ordre_parent` puis « plusieurs », chaque en-tête de groupe à la couleur de son `parent`.
- **CA-19** : Une étude saisie sous deux Parents dans la sélection a, dans le panneau Études, « plusieurs » pour Rattachement ; le panneau est trié par JH décroissant et la somme de ses JH est égale au total de la tuile.
- **CA-20** : Le panneau Inactifs donne, pour un projet de dernière saisie `2026-06`, sa dernière saisie « Juin 2026 », et ses colonnes Projet, Code, Objet de coût et Rattachement ; le panneau Sans aucune saisie (planif) donne, pour chaque ligne de la liste, Code, Libellé, Objet de coût et Rattachement, dans l'ordre de la liste, « — » pour une valeur vide.
- **CA-21** : En version nominative, avec « Septembre 2026 » choisi, déplier un projet du panneau Inactifs affiche ses collaborateurs de total non nul sur tous les mois de la table, triés par Total JH décroissant, avec leur pôle et leur dernière saisie sur ce projet ; un collaborateur saisi seulement sous un autre pôle que le pôle choisi n'y figure pas.
- **CA-22** : En version nominative, déplier une étude du panneau Études affiche ses collaborateurs de total non nul sur la sélection, avec une colonne par mois affiché ; la somme de leurs JH est égale au JH de l'étude.

### Répartitions et graphiques par mois
- **CA-23** : Avec « Toutes les CDV », sur une sélection de trois projets `Hors Socle` (90 JH) et deux projets `PRARCH` (30 JH), plus un projet de classification vide, la répartition du nombre de projets a les séries « Hors Socle » = 3 et « PRARCH » = 2, colorées `#056B7D` et `#FBAA00`, et la légende « Hors Socle : 3 (60 %) », « PRARCH : 2 (40 %) » ; la répartition du consommé a la légende « Hors Socle : 90,0 JH (75 %) », « PRARCH : 30,0 JH (25 %) ».
- **CA-24** : Une sélection sans ligne de projet `Hors Socle` ni `PRARCH` affiche « Aucune donnée pour cette sélection. » sous les deux répartitions.
- **CA-25** : Avec « CDV 3 » choisie, les répartitions s'intitulent « Projets de CDV 3 — nombre de mois actifs » et « Projets de CDV 3 — JH consommé », ont une barre par projet de la sélection intitulée « P26-104 — Refonte » (code et `libelle_projet`), triées par nombre de mois actifs décroissant pour la première et par Total JH décroissant pour la seconde ; la seconde empile JH interne et JH AT.
- **CA-26** : Un projet dont le Total JH d'un mois vaut 0,00001 n'est pas actif ce mois-là ; à 0,05, il l'est ; avec un mois choisi, son nombre de mois actifs vaut 0 ou 1.
- **CA-27** : Le graphique « Nombre de projets actifs par mois » a une pile par `annee_mois` de la table, même avec un mois choisi ; chaque pile donne le nombre de projets actifs `Hors Socle` et `PRARCH` de la sélection CDV et pôle ; le total au sommet est affiché avec 12 mois et masqué avec 13.
- **CA-28** : Le graphique « Consommé projets par mois » a une pile JH interne / JH AT par `annee_mois` de la table, sur les seules lignes de projet de la sélection CDV et pôle ; la somme de ses piles est égale au Total JH des lignes de projet de la sélection en cumul.

### Détails des projets
- **CA-29** : Avec « Toutes les CDV », le tableau a un bloc par `parent` portant au moins une ligne de projet de la sélection, dans l'ordre de `ordre_parent`, tous repliés ; l'en-tête du bloc d'un Parent de CDV 4 de deux projets totalisant 120 JH affiche « CDV 4 », « 2 projet(s) », puis ses JH interne, JH AT et Total JH dans cet ordre, le Total JH valant « 120,0 », sur fond `var(--cdv-4)`.
- **CA-30** : Un projet saisi sous les Parents de CDV 2 et de CDV 5 a une ligne dans chacun des deux blocs, avec les JH de chacun, la même dernière saisie et le même statut ; la somme des blocs est égale au total de la sélection, et la tuile Projets distincts le compte une fois.
- **CA-31** : Une ligne projet affiche, dans cet ordre, Code, Projet (`libelle_projet`), Objet de coût (« plusieurs » pour un projet qui en a deux distincts dans le bloc), Collaborateurs, Statut, JH interne, JH AT, Total JH et Dernière saisie (« Août 2026 », ou « — » pour un projet sans saisie) ; un projet dont les lignes du bloc sont `Hors Socle` et `PRARCH` a les deux badges.
- **CA-32** : Une ligne projet d'alerte `sans saisie` porte la mise en évidence rouge et le badge « Sans saisie » ; d'alerte `inactif`, la mise en évidence orange et le badge « Inactif > 3 mois » ; sans alerte, ni l'une ni l'autre ; aucun en-tête de bloc ne porte de mise en évidence d'alerte.
- **CA-33** : Avec « Septembre 2026 » choisi, un projet saisi seulement en `2026-07` reste listé dans son bloc avec des JH à 0,0 ; le nombre de lignes à badge « Inactif > 3 mois » du tableau, tous blocs dépliés, est égal à la tuile Inactifs.
- **CA-34** : En version nominative, la colonne Collaborateurs d'un projet compte les `id_collaborateur` distincts de ses lignes du bloc dans la sélection, un collaborateur dont la seule ligne vaut 0 JH compris ; l'en-tête du bloc compte une seule fois un collaborateur présent sur deux projets du bloc.
- **CA-35** : À l'état initial, les lignes de chaque bloc sont triées par Total JH décroissant ; un clic sur l'en-tête Dernière saisie les range par ordre chronologique, projets sans dernière saisie en dernier, un nouveau clic inverse l'ordre ; l'ordre des blocs reste celui de `ordre_parent` ; l'en-tête Statut n'est pas triable.
- **CA-36** : « Tout déplier » déplie tous les blocs, « Tout replier » les replie tous.
- **CA-37** : Avec les projets `P26-104` (« Refonte du portail ») et `P26-210` (« Réseau ») dans des blocs différents et `P25-001` (« Archivage ») dans un troisième, le terme « p26 » retient les deux premiers, affiche « 2 projet(s) trouvé(s) », n'affiche que leurs deux blocs, dépliés, et surligne « P26 » dans leurs codes ; le terme «   RESEAU  » retient `P26-210` et surligne « Réseau ».
- **CA-38** : Pendant une recherche, un bloc replié à la main est affiché déplié s'il contient une ligne trouvée ; une fois le champ vidé, il est de nouveau replié, et un bloc déplié à la main avant la recherche est de nouveau déplié.
- **CA-39** : Un terme qui ne correspond à aucun projet de la sélection affiche « Aucun projet trouvé. » et « 0 projet(s) trouvé(s) » ; un projet d'un autre `parent` que celui choisi dans le filtre CDV n'est jamais trouvé.
- **CA-40** : En version nominative, déplier un projet affiche ses collaborateurs de total non nul sur ses lignes du bloc dans la sélection, triés par Total JH décroissant, avec Pôle OGUR, JH interne, JH AT, Total JH et une colonne par mois affiché ; deux projets peuvent être dépliés en même temps, y compris pendant une recherche.
- **CA-41** : Un bloc déplié, un projet déplié, un panneau ouvert et le tri choisi le restent après un changement de mois, de pôle ou de CDV s'ils existent encore ; après un passage par la Vue Département, la Vue Projet retrouve aussi ses filtres et son terme de recherche ([ECR-001](../ecrans/ECR-001-coquille-du-site.md) RN-2).
- **CA-42** : Quand le moteur, remplacé par un double qui fausse un total, rend une somme des blocs, des collaborateurs d'un projet, des lignes du panneau Études ou des collaborateurs d'une étude différente de plus de 0,01 JH du total attendu, la vue contient, au niveau concerné, « Écart de cohérence : somme des lignes (X JH) ≠ total (Y JH). » ; sur des données cohérentes, elle n'en contient aucune.
- **CA-43** : Une sélection sans ligne de projet affiche « Aucun projet pour cette sélection. » dans le tableau ; un panneau sans ligne affiche « Aucune ligne. ».

### Colonnes calculées en Python
- **CA-44** : `est_projet` est vrai pour une ligne de catégorie `Projets`, faux pour une ligne de catégorie `Activités projets terminés` dont l'activité commence par un code projet et pour une ligne `Autres activités` ; la colonne est présente dans les données embarquées des deux versions.
- **CA-45** : Pour la `cle_projet` `P26-104`, d'activités `P26-104 - Lot 1` (30 JH) et `P26-104 - Lot 2` (50 JH), `libelle_projet` vaut `Lot 2` sur toutes les lignes de `P26-104` ; à égalité de JH, il vaut `Lot 1` ; il est vide sur une ligne sans `cle_projet`.

### Navigation
- **CA-46** : La navigation de chaque page contient « Vue Département », « Vue CDV » puis « Vue Projet », dans cet ordre ; à l'ouverture, la vue affichée reste la Vue Département.

### Version publique (M-15, M-16, M-17)
- **CA-47** (M-15) : En version publique, ni les lignes projet du tableau ni les lignes des panneaux ne se déplient ni n'ont de chevron ; la colonne Collaborateurs et les Collaborateurs des en-têtes de bloc affichent « — » et ne sont pas triables ; la page ne contient aucun élément du niveau collaborateur de la Vue Projet ; les quatre tuiles cliquables ouvrent leur panneau.
- **CA-48** (M-15) : Les effectifs embarqués dans la page publique sont identiques, clés et valeurs, à ceux qu'embarquait la génération avant l'ajout de la Vue Projet ; aucun compte de collaborateurs par projet, par étude ni par Parent n'est embarqué.
- **CA-49** (M-15) : En version publique, sur le jeu de [SPEC-0003](0003-squelette-du-site-et-livrables-html.md) CA-59, CA-70 et CA-71 : le filtre Période ne propose pas « Septembre 2026 » ; en cumul, la tuile s'intitule « Nouveautés — Août 2026 » ; le projet Q porte le badge « Sans saisie » et une dernière saisie « — » ; les graphiques par mois n'ont qu'une pile, `2026-08`.
- **CA-50** (M-17) : Sur le jeu de [SPEC-0003](0003-squelette-du-site-et-livrables-html.md) CA-26, quand le test remplace, dans le bloc de données public préparé, une seule valeur de `libelle_projet` par `Suivi Dupont`, la génération s'arrête sans écrire de page.
- **CA-51** (M-16) : Avec un `libelle_projet` et une `etude` valant `<img src=x onerror=alert(1)>`, et le même texte saisi dans le champ de recherche, les cellules et le surlignage contiennent ce texte tel quel et le faux DOM ne contient aucun élément `img`.

### Recherche, libellé et projets à plusieurs rattachements
- **CA-52** : Le champ de recherche vide affiche le texte indicatif « Rechercher un code ou un libellé de projet » ; le terme « refonte », présent seulement dans le libellé de `P26-104` (« Refonte du portail »), retient ce projet ; un terme présent seulement dans l'objet de coût ou dans le libellé du Parent d'un projet ne le retient pas.
- **CA-53** : Pour un projet `P26-104` d'activités `P26-104 - Lot 1` (30 JH, toutes en `2026-08`) et `P26-104 - Lot 2` (50 JH, toutes en `2026-09`), avec « Août 2026 » choisi, le projet s'intitule « Lot 2 » dans le tableau, dans la barre « P26-104 — Lot 2 » de la répartition par projet et dans le panneau où il figure ; le terme « lot 2 » le retient, le terme « lot 1 » ne le retient pas.
- **CA-54** : Un projet de première saisie égale au mois de référence, saisi sous les Parents de CDV 2 et de CDV 5, a une seule ligne dans le panneau Nouveautés, de Rattachement « plusieurs », placée dans le groupe « plusieurs », après les groupes de Parents et sur fond neutre ; avec « CDV 2 » choisie, sa ligne a pour Rattachement « CDV 2 » et ses JH du mois ne comptent que les lignes de ce Parent. Un projet d'alerte `inactif` saisi sous deux Parents a de même une seule ligne, de Rattachement « plusieurs », dans le panneau Inactifs.
- **CA-55** : Avec « Toutes les CDV », un projet dont les lignes de la sélection sont `Hors Socle` (10 JH) et `PRARCH` (5 JH) compte 1 dans chacune des séries « Hors Socle » et « PRARCH » de la répartition du nombre de projets, apporte 10 JH et 5 JH aux séries de la répartition du consommé, et compte dans les deux séries de la pile d'un mois où ses lignes de chacune des deux classifications ont un Total JH strictement positif ; la tuile Projets distincts le compte une fois ; avec son `parent` choisi, sa barre de nombre de mois actifs est de ton neutre.
- **CA-56** : Avec un dernier mois des données `2026-09`, un projet d'alerte `inactif` dont la dernière saisie est `2024-06` compte dans la tuile Inactifs depuis 3 mois+, figure dans son panneau avec la dernière saisie « Juin 2024 » et porte le badge « Inactif > 3 mois » dans le tableau.

### Contraste des tuiles d'alerte (révisions du 2026-11-24)
- **CA-57** : Dans `src/indicateurs/site/style.css`, la valeur de `--tuile-alerte`, résolue pour le thème clair (`:root`) puis pour le thème sombre (`prefers-color-scheme: dark`), `color-mix(in srgb, …)` calculé, a un contraste WCAG 2.x d'au moins 4,5:1 avec `--neutre-surface`, avec `--neutre-fond` et avec le fond de survol de `.tuile-cliquable:hover` du même thème ; la valeur du thème sombre est plus claire que `--bordeaux`. La valeur non nulle de la tuile Inactifs depuis 3 mois+ et celle de la tuile Sans aucune saisie (planif) portent toutes deux `var(--tuile-alerte)`, et non `var(--status-critical)` ; à 0, l'une et l'autre portent la couleur ordinaire du texte. La feuille de style ne définit plus `--tuile-inactifs`.

## Cas limites et erreurs
- **Projet sous deux Parents** : une ligne dans chaque bloc (CA-30) ; dans les panneaux, une seule ligne, de Rattachement « plusieurs » (CA-54).
- **Projet de deux classifications** : il compte dans les deux séries des répartitions et du graphique des projets actifs ; la somme des deux séries du nombre de projets peut alors dépasser la tuile Projets distincts. Il porte les deux badges et, en mode par projet, une barre de ton neutre (CA-31, CA-55). C'est rare : l'objet de coût d'un projet est en principe son code ou `PRARCH`.
- **Projet terminé depuis longtemps** : il reste `inactif` tant qu'il figure dans la table embarquée (CA-56).
- **Projet sans saisie** : alerte `sans saisie`, dernière saisie « — », Total JH 0 ou négatif ; il reste listé.
- **JH négatifs** : ils entrent dans les sommes ; un mois de total négatif n'est pas un mois actif.
- **Mois choisi sans ligne pour un projet** : le projet reste dans le tableau avec des JH à 0 (CA-33) mais ne compte pas dans Projets distincts, qui suit la période.
- **Table vide ou aucun mois publié** : tuiles à 0, Nouveautés sans mois (CA-16), graphiques vides, tableau avec « Aucun projet pour cette sélection. ». La liste planif ne dépend pas de la table : sa tuile peut être non nulle.
- **Libellés et terme de recherche hostiles** : affichés comme du texte (CA-51).

## Écrans
| Écran | Changement |
|---|---|
| [ECR-004](../ecrans/ECR-004-vue-projet.md) — Vue Projet | créé ; révision du 2026-11-23 : ECR-004 RN-10 précisée (sens du premier clic, départage), ECR-004 RN-1 (dépliage perdu hors sélection) ; révision du 2026-11-24 : couleur des tuiles d'alerte, `--tuile-alerte` par thème, commune aux données `inactifs` et `planif_sans_saisie` |
| [ECR-001](../ecrans/ECR-001-coquille-du-site.md) — Coquille du site | modifié : la navigation compte une troisième entrée, « Vue Projet », après « Vue CDV » (donnée `vues`, CA-46) |

## Services
| Service | Changement |
|---|---|
| SRV-007 — Préparer les données embarquées | modifié : colonnes d'affichage `est_projet` et `libelle_projet`, dans les deux versions (section 9, CA-44, CA-45) |
| SRV-004 — Calculer les indicateurs indépendants des filtres | utilisé, inchangé : `dernier_mois`, `lignes_projet`, `planif_sans_saisie` |
| SRV-006 — Composer les données publiques | utilisé, inchangé : indicateurs publics calculés sur les mois publiés, aucun effectif ajouté |
| SRV-011 — Agréger la table (moteur JS) | utilisé, inchangé |
| SRV-012 — Décoder les données embarquées | utilisé, inchangé |

## Interfaces et données
- **Table embarquée** : deux colonnes d'affichage s'ajoutent à celles de [SPEC-0004](0004-vue-departement.md) et [SPEC-0005](0005-vue-cdv.md) : `est_projet` (booléen) et `libelle_projet` (texte, encodé par dictionnaire).
- **Indicateurs** : inchangés. La vue lit, dans chaque ligne projet, `cle_projet`, `alerte`, `premiere_saisie` et `derniere_saisie` ; elle ne lit pas `jh_par_mois`, ses JH venant de la table filtrée.

## Impacts
- **Sécurité** :
  - M-15 : CA-47 à CA-49. La vue n'ajoute aucun effectif ni aucune donnée par personne à la page publique ; ses listes de projets sont tirées de la table et des indicateurs publics, déjà composés sur les mois publiés.
  - M-16 : CA-51. Le champ de recherche est la première saisie libre du site : son terme n'est jamais inséré comme du balisage, y compris pour le surlignage.
  - M-17 : CA-50. `libelle_projet` entre dans la zone des données décodées, qui reçoit la recherche complète.
  - Pas de nouvelle menace ; les lignes M-15 à M-17 du modèle de menaces doivent citer ces critères (agent `security-reviewer`).
- **Charte** : la feuille de style gagne des variables dérivées des 16 couleurs de marque, reprises de l'ancienne charte : séries Hors Socle (bleu pétrole) et PRARCH (jaune), alertes `--status-critical` (bordeaux) et `--status-warning` (orange assombri, `color-mix(in srgb, var(--orange) 70%, black)` en thème clair, éclairci en thème sombre), surlignage de recherche (jaune). Révision du 2026-11-24 : elle gagne `--tuile-alerte`, définie pour chaque thème et commune aux deux tuiles d'alerte (section 3). Aucune couleur littérale nouvelle ([SPEC-0003](0003-squelette-du-site-et-livrables-html.md), CA-38).
- **Taille** : deux colonnes, dont une texte encodée par dictionnaire ; effet lisible dans le rapport (seuil de 10 Mo).
- **Architecture** : aucun nouveau composant ; la vue Conteneurs n'est pas modifiée.
- **Écart assumé avec [SPEC-0005](0005-vue-cdv.md)** (décrit aussi par [SPEC-0005](0005-vue-cdv.md), section 1 ; le 2026-11-24, l'utilisateur a décidé de garder la Vue CDV sur `code_projet` non vide, [SPEC-0005](0005-vue-cdv.md) CA-43) : le périmètre « Projets uniquement » de la Vue CDV ([SPEC-0005](0005-vue-cdv.md), section 1) retient les lignes de `code_projet` non vide, donc aussi les `Activités projets terminés` dont l'activité commence par un code projet, alors que la Vue Projet les exclut (section 1, CA-10). Les deux vues peuvent donc afficher des Total JH « projets » et des Projets distincts différents pour la même sélection ; cet écart est maintenu.
- **Différences assumées avec l'ancien outil** :
  - une ligne projet de l'ancien outil portait un Parent, un pôle et une classification ; ici, un projet est une `cle_projet`, ses alertes valent tous pôles et Parents confondus, et ses JH, son Parent, son objet de coût et sa classification viennent des lignes de la sélection ;
  - l'option « Sans CDV » disparaît ;
  - les alertes tiennent compte de l'année ([SPEC-0002](0002-indicateurs-independants-des-filtres.md)) ; les mois portent leur année, y compris dans le libellé de la tuile Nouveautés ;
  - Projets distincts sur un mois compte aussi les projets dont les lignes du mois sont à 0 JH, comme la Vue CDV ;
  - la colonne Collaborateurs compte aussi les collaborateurs à 0 JH, comme la Vue CDV ; elle est présente, à « — », dans la version publique ;
  - Rattachement et Objet de coût d'une étude ou d'un projet sont « plusieurs » quand ils sont multiples, au lieu de la valeur de la première ligne rencontrée ;
  - les colonnes JH du tableau sont dans l'ordre JH interne, JH AT, Total JH, comme dans les autres vues, au lieu de Total, Interne, AT ;
  - l'ancien document parlait d'une recherche « par code projet » ; la recherche porte sur le code et le libellé, comme le faisait l'ancien code ;
  - le badge « Étude » d'une ligne projet disparaît : un code projet (`P…`) ne peut pas avoir la forme d'une étude (`?-3…`) ;
  - les contrôles de cohérence s'affichent dans la page ; ceux qui ne peuvent échouer que par une erreur de programmation (nombre de lignes d'un panneau égal à sa tuile, alertes du tableau égales aux tuiles, nouveauté jamais en alerte) deviennent des tests.

## Historique des révisions
| Date | Changement |
|---|---|
| 2026-11-24 | Décision de l'utilisateur : la tuile Sans aucune saisie (planif) prend la couleur de la tuile Inactifs ; la variable `--tuile-inactifs` devient `--tuile-alerte`, commune aux deux tuiles d'alerte ; contraste vérifié aussi sur le fond de survol des tuiles cliquables, partagé par les deux tuiles (5,6:1 en clair, 4,8:1 en sombre) (section 3, Écrans, Impacts) ; CA-14 et CA-57 reformulés ; question ouverte close. |
| 2026-11-24 | Décision de l'utilisateur : contraste de la tuile Inactifs en thème sombre corrigé par une variable propre, `--tuile-inactifs` (`#B32340` en clair, `#D991A0` en sombre), contraste d'au moins 4,5:1 sur la surface et le fond de chaque thème, même méthode que [SPEC-0007](0007-vue-obc.md) CA-41 (section 3, Impacts) ; CA-14 reformulé, CA-57 ajouté ; couleur de la tuile Sans aucune saisie (planif) décrite explicitement, inchangée, question ouverte. |
| 2026-11-24 | Impacts : écart de périmètre avec la Vue CDV maintenu par décision de l'utilisateur ([SPEC-0005](0005-vue-cdv.md) CA-43). Aucun critère reformulé. |
| 2026-11-23 | Révision groupée : sens du premier clic de tri précisé (croissant pour Code, Projet, Objet de coût et Dernière saisie, décroissant pour les nombres, départage par `cle_projet`, vides en premier dans l'ordre décroissant de Dernière saisie) ; dépliage perdu par un bloc ou un projet qui sort de la sélection, jamais par une recherche ; renvoi à [SPEC-0005](0005-vue-cdv.md) pour l'écart de périmètre « Projets uniquement » ; liste `adr` du front matter sur une ligne. Aucun critère reformulé. |
