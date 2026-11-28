---
id: SPEC-0007
titre: Vue OBC (État du consommé par objet de coût)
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
Le département dispose d'un budget annuel validé par objet de coût (OBC), en JH interne et en JH AT. Aucune vue livrée ne compare le consommé à ce budget : ni l'écart à la prévision au rythme de l'année, ni la projection du consommé à la fin de l'année. L'ancien outil avait pour cela un « État du consommé par OBC ». Son prorata reposait sur le nombre de mois présents dans les données, sa projection sur un numéro de mois sans année, et il additionnait au besoin plusieurs années face à un budget annuel. Ses contrôles de cohérence n'écrivaient que dans la console.

La génération lit déjà le budget ([SPEC-0001](0001-lecture-des-sources-et-table-de-faits.md), section 5), rattache chaque saisie à un poste OBC (règle 12 : `Hors Socle` pour un projet ou une étude ponctuels, l'objet de coût sinon), calcule la base de projection ([SPEC-0002](0002-indicateurs-independants-des-filtres.md), section 4) et embarque le tout dans les deux versions ([SPEC-0003](0003-squelette-du-site-et-livrables-html.md), section 4). Cette spec ajoute la quatrième vue, qui les affiche.

## Objectifs
- L'État du consommé par OBC de l'ancien outil est repris : tuiles, graphique « Consommé vs prévision », projection à l'année séparée interne / AT en quatre segments, évolution mensuelle des OBC calquée sur celle des CDV, tableau « Détail par objet de coût », avec les « Projets hors socle » à part et sans budget inventé.
- La vue porte sur l'année du dernier mois des données, seule comparable à un budget annuel.
- Le JS ne décide ni du poste OBC d'une saisie, ni de son budget, ni du libellé d'un poste : ce sont des données Python. Il n'applique que les formules de prévision et de projection écrites dans cette spec, qui dépendent du pôle choisi.
- La version publique n'expose ni nom, ni détail par personne, ni nouvel effectif, et respecte les mois non publiés.

## Hors périmètre
- **Exports** (PNG, Excel, PowerPoint), comme pour les autres vues : ils sont traités par [ADR-0007](../decisions/0007-exports.md).
- **Clôture de l'année précédente** : rien n'est affiché pour l'année qui précède l'année de référence, même en janvier ; une vue de clôture relèverait d'une spec dédiée.
- **Notes de contexte du budget** (`budget.notes` de l'ancien outil) : elles n'existent plus dans la source ([SPEC-0001](0001-lecture-des-sources-et-table-de-faits.md)).
- **Projection sur plusieurs années** : seule l'année de référence est projetée ([SPEC-0002](0002-indicateurs-independants-des-filtres.md), section 4).
- **Détail sous un poste** (activités, projets ou collaborateurs d'un objet de coût) : l'ancien outil n'en avait pas.
- **Pôle OGUR comme axe de regroupement** : le pôle reste un filtre.

## Comportement attendu
L'écran est décrit par [ECR-005](../ecrans/ECR-005-vue-obc.md). Les règles ci-dessous sont celles qui dépendent des données. Ce qui est commun avec les vues déjà livrées (formats, libellés de mois, dégradé mensuel, composition publique, seuil des petits pôles, contrôle de cohérence visible) suit [SPEC-0003](0003-squelette-du-site-et-livrables-html.md), [SPEC-0004](0004-vue-departement.md) et [SPEC-0005](0005-vue-cdv.md) sans être réécrit ici.

### 1. Année de référence et postes
- **Année de référence** : l'`annee_reference` de la base de projection embarquée ([SPEC-0002](0002-indicateurs-independants-des-filtres.md), CA-16), c'est-à-dire l'année du dernier mois des données ; en version publique, l'année du dernier mois publié. **Toute la vue ne porte que sur les lignes de la table dont l'`annee_mois` est de cette année** : un budget annuel ne se compare qu'au consommé de son année ; les mois antérieurs restent visibles dans les autres vues. `mois_ecoules` et `mois_restants` sont ceux de la même base.
- **Titre de la vue** : « État du consommé par OBC — <année de référence> » (« État du consommé par OBC — 2026 ») ; sans base de projection, « État du consommé par OBC », sans année. L'entrée de navigation reste « Vue OBC », comme celles des autres vues.
- **Sans base de projection** (table vide, ou aucun mois publié en version publique) : la vue affiche son état vide (section 9).
- **Poste** d'une ligne : sa colonne `poste_obc` ([SPEC-0001](0001-lecture-des-sources-et-table-de-faits.md), règle 12).
- **Référentiel des postes** (section 7) : pour chaque poste, son libellé d'affichage, s'il est budgété et son budget interne, AT et total, s'il est le poste `Hors Socle`. Le JS ne lit le budget que par ce référentiel.
- **Postes budgétés** : les objets de coût du budget. Un poste budgété est toujours affiché, dans le tableau et dans le graphique Consommé vs prévision, même sans consommé dans la sélection : la colonne Budget annuel validé du tableau totalise ainsi la tuile du même nom.
- **Projets hors socle** : le poste `Hors Socle`, affiché « Projets hors socle », sans budget ; il forme une catégorie à part, jamais mêlée aux postes budgétés ni comptée dans le consommé des objets suivis.
- **Postes non budgétés** : les autres postes présents dans la sélection (objet de coût absent du budget, ou vide, affiché « Non renseigné »). Ils figurent dans le tableau, avec « — » dans les colonnes de budget, et dans aucun graphique (ni Consommé vs prévision, ni Projection à l'année, ni Évolution mensuelle des OBC), ni dans la tuile Consommé (objets suivis).

### 2. Filtres
- **Période** :
  - « Tous les mois (cumulé) » (valeur initiale), puis chaque `annee_mois` de l'année de référence présent dans la table, dans l'ordre chronologique, au format `Septembre 2026` ;
  - en version publique, les seuls mois publiés, comme la Vue Département.
- **Pôle OGUR** : mêmes options, même ordre et mêmes règles publiques que la Vue Département ([SPEC-0004](0004-vue-departement.md), section 1).
- **Portée** : la période et le pôle s'appliquent à tous les éléments, sauf :
  - la tuile Budget annuel validé, qui ne dépend d'aucun filtre ;
  - la projection, qui suit le pôle mais porte toujours sur tous les mois de l'année de référence, et n'est disponible qu'en cumul (section 5).
- **Indication sous les filtres** : « Chiffres cumulés sur les N mois disponibles. » en cumul, N étant le nombre de mois de l'année de référence proposés par le filtre Période ; « Chiffres du mois sélectionné uniquement. » pour un mois isolé.
- **Mention de cumul partiel** (version publique) : même règle et mêmes textes que la Vue Département.
- **Indépendance** : ces filtres appartiennent à la Vue OBC ; ils ne changent ni les filtres ni le contenu des autres vues, et inversement.

### 3. Tuiles
Dans cet ordre :
- **Consommé (objets suivis)** : Total JH des lignes de la sélection dont le poste est budgété, et de celles-là seulement : ni les postes non budgétés, ni Projets hors socle. L'écart compare ainsi un consommé à son propre budget.
- **Budget annuel validé** : somme des budgets totaux des postes budgétés.
- **Prévision au rythme (M/12 mois)**, où M est `mois_ecoules`, en cumul : budget annuel validé × M / 12. Pour un mois isolé, la tuile s'intitule **Prévision (1/12 du budget annuel)** et vaut budget annuel validé / 12.
  - **Prorata** : M est `mois_ecoules`, le numéro du dernier mois de l'année de référence, et non le nombre de mois présents dans la table ; les deux coïncident quand l'export commence en janvier. C'est le prorata de la projection, et celui d'un budget calendaire.
- **Écart** : Consommé (objets suivis) − prévision. Une valeur positive ou nulle est précédée de « + ». Un écart strictement positif (dépassement) prend la couleur d'écart défavorable `--ecart-defavorable` ; un écart négatif ou nul, la couleur d'écart favorable `--ecart-favorable`.
  - **Signe et couleur se décident sur la valeur affichée**, arrondie à une décimale : un écart dont la valeur absolue est inférieure à 0,05 JH s'affiche « +0,0 », en couleur `--ecart-favorable`, qu'il soit légèrement positif ou légèrement négatif (jamais « −0,0 ») ; un écart affiché « +0,1 » ou plus est un dépassement (`--ecart-defavorable`) ; un écart affiché négatif porte le signe moins et la couleur `--ecart-favorable`.
  - **Couleurs par thème, contraste d'au moins 4,5:1** (révision du 2026-11-24) : le texte d'un écart a un contraste WCAG d'au moins 4,5:1 sur la surface (`--neutre-surface`) et sur le fond (`--neutre-fond`) de chaque thème (CA-41). Les deux variables sont dérivées des couleurs de marque, comme toute couleur de la feuille de style :

    | Variable | Thème clair | Thème sombre |
    |---|---|---|
    | `--ecart-favorable` | `color-mix(in srgb, var(--vert-turquoise) 75%, black)`, soit `#007F5C` : 5,0:1 sur la surface `#FFFFFF`, 4,7:1 sur le fond `#F7F7F5` | `var(--vert-turquoise)`, soit `#00A97A` : 5,4:1 sur la surface `#1E2024`, 6,0:1 sur le fond `#141518` |
    | `--ecart-defavorable` | `var(--bordeaux)`, soit `#B32340` : 6,5:1 sur la surface, 6,1:1 sur le fond | `color-mix(in srgb, var(--bordeaux) 65%, white)`, soit `#CE7083` : 4,9:1 sur la surface, 5,4:1 sur le fond |

    Ratios calculés selon la formule de luminance relative de WCAG 2.x sur les valeurs de `src/indicateurs/site/style.css`. Ces variables ne servent qu'au texte des écarts de cette vue ; `--status-critical`, qui colore aussi des fonds de badge et des bordures d'alerte dans la Vue Projet, et `--delta-good` ne sont plus employés pour les écarts. Le signe (« + » ou moins) accompagne toujours la couleur.
- **Projets hors socle (JH)** : Total JH des lignes de la sélection dont le poste est `Hors Socle`.

### 4. Consommé vs prévision
- **Titre** : « Consommé vs prévision ».
- **Barres** : barres horizontales groupées, une ligne par poste budgété puis « Projets hors socle » s'il a des lignes dans la sélection, dans l'ordre des lignes du tableau (section 6) ; postes non budgétés exclus.
- **Séries** :
  - « Consommé » : Total JH du poste dans la sélection, en bleu moyen (`--bleu-moyen`, `#006FB8`), et en bleu pétrole (`--bleu-petrole`, `#056B7D`) pour Projets hors socle ;
  - « Prévision au rythme » : budget total du poste × M / 12 en cumul, budget total / 12 pour un mois isolé, dans un ton neutre bordé ; aucune barre de prévision pour Projets hors socle.
- **Infobulle** : « <série> : X JH ».

### 5. Projection à l'année
- **Formule**, pour chaque poste, sur les lignes de l'année de référence filtrées par le seul pôle :
  - projection interne = JH interne + (JH interne / `mois_ecoules`) × `mois_restants` ;
  - projection AT = JH AT + (JH AT / `mois_ecoules`) × `mois_restants` ;
  - projection annuelle = projection interne + projection AT.
- **Mois écoulés communs** : `mois_ecoules` est le même pour tous les postes. Un mois sans saisie pour un poste reste un mois écoulé, compté comme un réel nul.
- **Disponibilité** : en cumul seulement. Avec un mois choisi, le graphique est remplacé par « Disponible uniquement en vue cumulée (sélectionnez « Tous les mois » pour l'afficher). », et les colonnes de projection du tableau affichent « — ». Sans base de projection, le message est « Projection indisponible : aucun mois de données. ».
- **Graphique** « Projection à l'année » : une barre horizontale empilée par poste du graphique « Consommé vs prévision », dans le même ordre, à quatre segments, dans cet ordre le long de l'axe :
  - « Interne réel » : JH interne, couleur des séries interne (`#006FB8`) ;
  - « Externe (AT) réel » : JH AT, couleur des séries AT (`--vert-turquoise`, `#00A97A`) ;
  - « Interne projeté » : projection interne − JH interne, couleur interne éclaircie (`color-mix(in srgb, <couleur> 45%, white)`) ;
  - « Externe (AT) projeté » : projection AT − JH AT, couleur AT éclaircie de la même façon.

  La couleur porte la nature (interne ou AT) et la clarté le caractère réel ou projeté, jamais l'identité du poste, portée par l'axe. Un seul total, la projection annuelle, au sommet de chaque pile. Légende à quatre entrées, dans cet ordre ; infobulle « <segment> : X JH », titre le libellé du poste.
- **Indication** : « Extrapolation au rythme moyen constaté depuis janvier (M mois écoulés, R restants jusqu'à décembre) — une hypothèse de tendance, pas une prévision certaine. », M et R étant `mois_ecoules` et `mois_restants` ; elle accompagne le graphique et le tableau. Quand la projection est indisponible, l'indication reprend le message de disponibilité.
- **Mention des mois non publiés** (version publique, en cumul) : quand au moins un mois de l'année de référence antérieur au dernier mois publié n'est pas publié, la ligne « Les mois non publiés comptent comme des mois sans saisie dans la prévision, les écarts et la projection. » s'affiche sous l'indication. Elle est absente avec un mois choisi, quand les seuls mois non publiés sont postérieurs au dernier mois publié ou d'une autre année, et toujours absente de la version nominative. Les mois non publiés sont ceux des métadonnées de la page ([ECR-001](../ecrans/ECR-001-coquille-du-site.md), donnée `mois_non_publies`).

### 6. Détail par objet de coût
- **Lignes** :
  - chaque poste budgété ;
  - chaque poste non budgété dont le Total JH dans la sélection est non nul ;
  - triés par Total consommé décroissant, puis par libellé ;
  - puis une section à part, sous un en-tête « Projets hors socle » marqué d'une pastille bleu pétrole, avec la ligne du poste `Hors Socle` s'il a des lignes dans la sélection.
- **Colonnes**, dans cet ordre :
  1. Objet de coût : libellé du poste ;
  2. JH interne ; 3. JH AT ; 4. Total consommé : sommes de la sélection ;
  5. Projection fin d'année : projection annuelle (section 5) ;
  6. Budget interne ; 7. Budget AT ; 8. Budget annuel validé : budget du poste, tel que lu ;
  9. Prévision : budget total × M / 12 en cumul, budget total / 12 pour un mois isolé ;
  10. Écart : Total consommé − Prévision ;
  11. Écart interne : JH interne − budget interne × M / 12 (× 1 / 12 pour un mois isolé) ;
  12. Écart AT : même formule sur l'AT ;
  13. Écart projeté : projection annuelle − budget annuel validé ;
  14. % budget : Total consommé / budget annuel validé, au format pourcentage de [SPEC-0003](0003-squelette-du-site-et-livrables-html.md).
- **« — »** : dans les colonnes 6 à 14 pour un poste non budgété et pour Projets hors socle ; dans les colonnes 5 et 13 quand la projection est indisponible ; dans la colonne 14 quand le budget annuel validé du poste est nul.
- **Écarts** (colonnes 10 à 13) : « + » devant une valeur positive ou nulle ; couleur `--ecart-defavorable` pour une valeur strictement positive, `--ecart-favorable` sinon ; signe et couleur décidés sur la valeur affichée à une décimale, comme la tuile Écart (section 3).
- **Pas de tri ni de dépliage** : le tableau n'a ni en-tête triable ni ligne dépliable.
- **Contrôle de cohérence visible** : si la somme des Total consommé de toutes les lignes, Projets hors socle compris, diffère de plus de 0,01 JH du Total JH de la sélection, « Écart de cohérence : somme des lignes (X JH) ≠ total (Y JH). » s'affiche en tête du tableau.

### 7. Évolution mensuelle des OBC
Calque de l'« Évolution des CDV » ([SPEC-0005](0005-vue-cdv.md), section 6), dont elle reprend le composant :
- **Titre** : « Évolution mensuelle des OBC ».
- **Axe horizontal** : les postes budgétés, dans l'ordre du référentiel, puis « Projets hors socle », chacun seulement s'il a un Total JH strictement positif sur au moins un mois affiché ; postes non budgétés exclus.
- **Barres groupées** : pour chaque poste, une barre par mois affiché (tous les mois de l'année de référence de la table en cumul, le seul mois choisi sinon), de valeur le Total JH du poste ce mois-là, filtré par pôle. JH interne et AT confondus.
- **Couleur d'un mois**, **légende**, **étiquettes** (masquées au-delà de 12 barres) : règles de l'évolution des CDV.
- **Infobulle** : « <mois> : X JH (Y % de l'OBC) », Y étant la part de la barre dans le total du poste sur les mois affichés.
- **Disponibilité** : toujours affichée, contrairement à la projection.

### 8. Référentiel des postes, calculé en Python
SRV-007 ajoute aux données embarquées, dans les deux versions, une liste `postes_obc`, dérivée du budget et de la table qu'il embarque. Ce n'est pas une nouvelle règle de classement :
- une entrée par objet de coût du budget, dans l'ordre du fichier budget, avec `budgete` vrai et ses `budget_interne`, `budget_at`, `budget_total` ;
- puis une entrée par autre valeur de `poste_obc` de la table embarquée, hors `Hors Socle`, dans l'ordre alphabétique, le poste vide en dernier, avec `budgete` faux et sans budget ;
- puis l'entrée `Hors Socle`, si la table en a une ligne, avec `hors_socle` vrai et sans budget ;
- **libellé** : « Projets hors socle » pour `Hors Socle`, « Non renseigné » pour un poste vide, le poste lui-même sinon ;
- **rapprochement** budget ↔ poste : égalité exacte du texte de l'objet de coût du budget et du `poste_obc`, tous deux nettoyés de leurs espaces de début et de fin ([SPEC-0001](0001-lecture-des-sources-et-table-de-faits.md), section 3).

Le JS ne connaît ni la valeur `Hors Socle`, ni le libellé « Non renseigné » : il lit `hors_socle`, `budgete` et `libelle` dans le référentiel.

### 9. État vide et version publique
- **Vide** (aucune ligne dans la sélection, ou pas de base de projection) : tuiles de consommé à 0, Budget annuel validé et prévision inchangés s'il y a une base, graphiques sans barre de consommé, projection avec son message, tableau réduit aux postes budgétés à 0 JH consommé. Sans base de projection, les tuiles de prévision et d'écart affichent « — ».
- **Version publique** :
  - **budget et projection diffusés** : la vue publique affiche, comme la vue nominative, le budget, la prévision, les écarts et la projection. Ce sont des agrégats par objet de coût, sans donnée personnelle, et le budget est déjà embarqué dans la page publique ([SPEC-0003](0003-squelette-du-site-et-livrables-html.md), section 4) ;
  - **rien de nominatif** et **aucun nouvel effectif** : la vue ne compte aucun collaborateur ;
  - **mois non publiés** : absents du filtre Période, des sommes, de l'évolution et de la projection ; `mois_ecoules` est celui de la base publique, calculée à partir du dernier mois publié ; un mois non publié antérieur compte comme un mois écoulé sans saisie, ce que signale la mention de la section 5 ;
  - **pôles** : libellés publics, seuil mois par mois et mention de cumul partiel, comme la Vue Département.

## Critères d'acceptation
Les critères de rendu se vérifient sur les fonctions de préparation de la vue (modèle de vue) sous `node --test`, à partir d'une table, d'un référentiel et d'une base synthétiques ; les règles de navigation d'[ECR-005](../ecrans/ECR-005-vue-obc.md) se vérifient contre le faux DOM d'[ADR-0005](../decisions/0005-test-de-l-affichage-par-faux-dom.md) ; le référentiel des postes se vérifie sous pytest.

Jeu de référence des critères CA-7 à CA-24 (« jeu OBC ») : dernier mois des données `2026-09` (`mois_ecoules` = 9, `mois_restants` = 3) ; budget ARCURB 100 JH interne et 20 JH AT (120), ISGOVE 60 JH interne et 0 JH AT (60) ; consommé de 2026 : ARCURB 45 JH interne et 9 JH AT, ISGOVE 30 JH interne, objet de coût `OPESEC` (non budgété) 5 JH interne, poste `Hors Socle` 40 JH interne.

### Filtres et année de référence
- **CA-1** : Sur une table dont les `annee_mois` sont `2025-11`, `2025-12`, `2026-01`, `2026-02` et `2026-03`, le filtre Période propose, dans cet ordre, « Tous les mois (cumulé) », « Janvier 2026 », « Février 2026 », « Mars 2026 » ; le filtre Pôle OGUR propose les mêmes options que la Vue Département.
- **CA-2** : Sur la même table, aucune saisie de 2025 n'entre dans les tuiles, les graphiques, la projection ni le tableau.
- **CA-3** : À l'ouverture de la vue, la Période vaut « Tous les mois (cumulé) » et le Pôle « Tous les pôles OGUR ».
- **CA-4** : Avec un mois et un pôle choisis, les tuiles (sauf Budget annuel validé), le graphique Consommé vs prévision, l'évolution et le tableau ne portent que sur les lignes de ce mois et de ce pôle.
- **CA-5** : Après le choix d'un mois et d'un pôle dans la Vue OBC, les autres vues gardent leurs filtres et leur contenu ; l'inverse vaut aussi.
- **CA-6** : L'indication sous les filtres est « Chiffres cumulés sur les 3 mois disponibles. » sur la table de CA-1, et « Chiffres du mois sélectionné uniquement. » avec un mois choisi.

### Tuiles
- **CA-7** : Sur le jeu OBC, en cumul, les tuiles valent : Consommé (objets suivis) 84,0 ; Budget annuel validé 180,0 ; « Prévision au rythme (9/12 mois) » 135,0 ; Écart −51,0, sans « + », couleur `--ecart-favorable` ; Projets hors socle (JH) 40,0.
- **CA-8** : Sur le jeu OBC, avec « Septembre 2026 » choisi et un consommé de septembre de 20 JH sur les postes budgétés, la tuile de prévision s'intitule « Prévision (1/12 du budget annuel) » et vaut 15,0, et l'Écart affiche « +5,0 » en couleur `--ecart-defavorable`.
- **CA-9** : La tuile Budget annuel validé garde la même valeur quels que soient la période et le pôle.

### Consommé vs prévision
- **CA-10** : Sur le jeu OBC, en cumul, le graphique a les lignes ARCURB, ISGOVE et « Projets hors socle », dans cet ordre, sans `OPESEC` ; les barres Consommé valent 54, 30 et 40 JH, colorées `#006FB8`, `#006FB8` et `#056B7D` ; les barres Prévision au rythme valent 90 et 45 JH pour ARCURB et ISGOVE, et Projets hors socle n'en a pas.

### Projection à l'année
- **CA-11** : Sur le jeu OBC, en cumul, la projection d'ARCURB vaut 60,0 JH interne et 12,0 JH AT, soit 72,0 ; son Écart projeté vaut −48,0 ; celle de Projets hors socle vaut 53,3, avec « — » en Écart projeté.
- **CA-12** : Un poste dont la seule saisie de l'année est 9 JH en `2026-01` a, avec `mois_ecoules` = 9, une projection de 12,0 JH : les mois sans saisie comptent comme écoulés.
- **CA-13** : Avec un pôle choisi, la projection d'un poste ne porte que sur les lignes de ce pôle, sur tous les mois de l'année de référence.
- **CA-14** : Avec un mois choisi, le graphique de projection est remplacé par « Disponible uniquement en vue cumulée (sélectionnez « Tous les mois » pour l'afficher). » et les colonnes Projection fin d'année et Écart projeté du tableau affichent « — » ; sur une table vide, le message est « Projection indisponible : aucun mois de données. », sans erreur.
- **CA-15** : Sur le jeu OBC, la pile d'ARCURB a les segments « Interne réel » 45, « Externe (AT) réel » 9, « Interne projeté » 15 et « Externe (AT) projeté » 3, dans cet ordre, colorés `#006FB8`, `#00A97A` et leurs versions `color-mix(in srgb, <couleur> 45%, white)` ; le total affiché au sommet est 72,0 ; la légende a ces quatre entrées dans cet ordre.
- **CA-16** : Sur le jeu OBC, l'indication de la projection est « Extrapolation au rythme moyen constaté depuis janvier (9 mois écoulés, 3 restants jusqu'à décembre) — une hypothèse de tendance, pas une prévision certaine. ».

### Détail par objet de coût
- **CA-17** : Sur le jeu OBC, en cumul, le tableau a les lignes ARCURB, ISGOVE, `OPESEC`, dans cet ordre, puis l'en-tête « Projets hors socle » et sa ligne.
- **CA-18** : Sur le jeu OBC, en cumul, la ligne ARCURB affiche, dans l'ordre des 14 colonnes : ARCURB, 45,0, 9,0, 54,0, 72,0, 100,0, 20,0, 120,0, 90,0, −36,0, −30,0, −6,0, −48,0, 45 %.
- **CA-19** : La ligne `OPESEC` affiche ses JH et sa projection, et « — » dans les colonnes 6 à 14 ; la ligne Projets hors socle affiche « — » dans les colonnes 6 à 14.
- **CA-20** : Un poste budgété sans aucune ligne dans la sélection a une ligne à 0,0 JH consommé, une Prévision égale à son budget au prorata et un Écart égal à l'opposé de cette prévision ; il figure aussi dans le graphique Consommé vs prévision avec une barre Consommé nulle.
- **CA-21** : Un écart nul s'affiche « +0,0 » en couleur `--ecart-favorable` ; un écart de 0,04 JH et un écart de −0,04 JH s'affichent aussi « +0,0 » en couleur `--ecart-favorable` ; un écart de 2,5 JH, « +2,5 » en couleur `--ecart-defavorable`.
- **CA-22** : Une ligne de `poste_obc` vide figure dans le tableau sous le libellé « Non renseigné ».
- **CA-23** : Quand le moteur, remplacé par un double qui fausse un total, rend une somme des lignes du tableau différente de plus de 0,01 JH du Total JH de la sélection, le tableau contient « Écart de cohérence : somme des lignes (X JH) ≠ total (Y JH). » ; sur des données cohérentes, il n'en contient aucune.
- **CA-24** : Avec un pôle sans aucune ligne dans le mois choisi, les tuiles de consommé valent 0, Budget annuel validé et prévision gardent leur valeur, et le tableau ne contient que les postes budgétés, à 0,0 JH consommé.

### Évolution mensuelle des OBC
- **CA-25** : Sur une table de trois mois de 2026 où ISGOVE n'a aucun JH, l'évolution a pour axe ARCURB puis « Projets hors socle », sans ISGOVE ni poste non budgété, une série par mois de couleur du dégradé mensuel, et l'infobulle de la barre de septembre d'ARCURB, pour 54 JH sur les trois mois dont 18 en septembre, est « Septembre 2026 : 18,0 JH (33 % de l'OBC) ».
- **CA-26** : Les étiquettes de l'évolution sont affichées avec un mois choisi et 9 postes, masquées en cumul sur 3 mois avec 5 postes (15 barres).

### Référentiel des postes
- **CA-27** : Avec un budget listant ISGOVE puis ARCURB, et une table dont les `poste_obc` sont ARCURB, `OPESEC`, `ARCH`, vide et `Hors Socle`, `postes_obc` contient, dans cet ordre : ISGOVE et ARCURB (`budgete` vrai, avec leurs budgets), `ARCH`, `OPESEC` puis le poste vide (« Non renseigné »), qui ne sont pas budgétés, puis `Hors Socle` (« Projets hors socle », `hors_socle` vrai) ; la liste est présente dans les données embarquées des deux versions.
- **CA-28** : Un objet de coût du budget écrit `Arcurb` ne correspond pas au poste `ARCURB` : le référentiel a une entrée budgétée `Arcurb` et une entrée non budgétée `ARCURB`.

### Navigation
- **CA-29** : La navigation de chaque page contient « Vue Département », « Vue CDV », « Vue Projet » puis « Vue OBC », dans cet ordre ; à l'ouverture, la vue affichée reste la Vue Département.

### Version publique (M-15, M-16, M-17)
- **CA-30** (M-15) : En version publique, sur le jeu de [SPEC-0003](0003-squelette-du-site-et-livrables-html.md) CA-59 et CA-74 : le filtre Période ne propose pas « Septembre 2026 » ; la tuile de prévision s'intitule « Prévision au rythme (8/12 mois) » ; la projection utilise 8 mois écoulés et 4 restants.
- **CA-31** (M-15) : Les effectifs embarqués dans la page publique sont identiques, clés et valeurs, à ceux qu'embarquait la génération avant l'ajout de la Vue OBC.
- **CA-32** (M-17) : Sur le jeu de [SPEC-0003](0003-squelette-du-site-et-livrables-html.md) CA-26, quand le test remplace, dans le bloc de données public préparé, un seul libellé de `postes_obc` par `Suivi Dupont`, la génération s'arrête sans écrire de page.
- **CA-33** (M-16) : Avec un objet de coût valant `<img src=x onerror=alert(1)>`, présent au budget et dans la table, la cellule du tableau, l'axe des graphiques et les infobulles contiennent ce texte tel quel, et le faux DOM ne contient aucun élément `img`.

### Titre, périmètre des postes et diffusion publique
- **CA-34** : En version publique, sur le jeu OBC dont tous les mois sont publiés, la vue affiche la tuile Budget annuel validé (180,0), la tuile de prévision, l'Écart, les colonnes Budget interne à % budget du tableau et le graphique Projection à l'année, avec les mêmes valeurs que la version nominative.
- **CA-35** : Sur le jeu OBC, le titre de la vue est « État du consommé par OBC — 2026 » et son entrée de navigation « Vue OBC » ; sur une table vide, le titre est « État du consommé par OBC », sans année.
- **CA-36** : Sur le jeu OBC dont les seuls mois de 2026 présents dans la table sont `2026-07`, `2026-08` et `2026-09` (`mois_ecoules` = 9), la tuile de prévision s'intitule « Prévision au rythme (9/12 mois) » et vaut 135,0, et non « (3/12 mois) » ; la Prévision d'ARCURB dans le tableau vaut 90,0.
- **CA-37** : Sur le jeu OBC, ajouter 10 JH au poste `OPESEC`, ou 10 JH au poste `Hors Socle`, ne change ni la tuile Consommé (objets suivis), qui reste à 84,0, ni l'Écart, qui reste à −51,0.
- **CA-38** : Sur le jeu OBC complété d'un poste budgété `ARCDOC` de 30 JH sans aucun consommé, la somme de la colonne Budget annuel validé du tableau vaut 210,0, égale à la tuile Budget annuel validé, en cumul, avec chaque mois choisi et avec un pôle sans aucune ligne.
- **CA-39** : En version publique, sur un jeu dont les mois de 2026 sont `2026-06`, `2026-07` et `2026-08`, où seul `2026-07` n'est pas publié, la ligne « Les mois non publiés comptent comme des mois sans saisie dans la prévision, les écarts et la projection. » s'affiche sous l'indication de la projection en cumul ; elle est absente avec « Août 2026 » choisi, absente de la version nominative, et absente de la version publique sur le jeu de [SPEC-0003](0003-squelette-du-site-et-livrables-html.md) CA-59, où le seul mois non publié, `2026-09`, suit le dernier mois publié.
- **CA-40** : Sur le jeu OBC, en cumul, le graphique Projection à l'année a les piles ARCURB, ISGOVE et « Projets hors socle », dans cet ordre, sans `OPESEC`, alors que la ligne `OPESEC` du tableau affiche sa Projection fin d'année, 6,7 JH.

### Révision du 2026-11-24
- **CA-41** : Dans `src/indicateurs/site/style.css`, les valeurs de `--ecart-favorable` et de `--ecart-defavorable`, résolues pour le thème clair (`:root`) puis pour le thème sombre (`prefers-color-scheme: dark`), `color-mix(in srgb, …)` calculé, ont chacune un contraste WCAG 2.x d'au moins 4,5:1 avec `--neutre-surface` et avec `--neutre-fond` du même thème ; le vert favorable du thème clair est plus sombre que `--vert-turquoise`, le rouge défavorable du thème sombre plus clair que `--bordeaux`.

## Cas limites et erreurs
- **Budget sans consommé** : le poste reste affiché à 0 (CA-20).
- **Consommé sans budget** : le poste est dans le tableau avec « — », pas dans les graphiques ni dans le Consommé (objets suivis).
- **Objet de coût du budget écrit autrement que dans les charges** : pas de rapprochement (CA-28) ; le poste budgété apparaît à 0 et le poste consommé sans budget.
- **Budget nul** : prévision 0, écart égal au consommé, % budget « — ».
- **JH négatifs** : ils entrent dans les sommes et dans la projection. Une projection peut alors être inférieure au réel.
- **Export de janvier** : `mois_ecoules` = 1 ; la projection multiplie le réel de janvier par 12 ([SPEC-0002](0002-indicateurs-independants-des-filtres.md), CA-25), et les mois de l'année précédente ne sont plus affichés dans cette vue.
- **Mois non publié au milieu de l'année** (version publique) : ses JH manquent au consommé mais il compte dans `mois_ecoules` ; la prévision et la projection publiques le traitent donc comme un mois sans saisie, et la mention de la section 5 le signale (CA-39).
- **Table vide ou aucun mois publié** : état vide (section 9).
- **Libellés hostiles** : affichés comme du texte (CA-33).

## Écrans
| Écran | Changement |
|---|---|
| [ECR-005](../ecrans/ECR-005-vue-obc.md) — Vue OBC | créé ; révision du 2026-11-23 : donnée `ecart` précisée (valeur affichée, « +0,0 », contraste) ; révision du 2026-11-24 : couleurs d'écart par thème, `--ecart-favorable` et `--ecart-defavorable` (données `ecart` et `detail_obc`) |
| [ECR-001](../ecrans/ECR-001-coquille-du-site.md) — Coquille du site | modifié : la navigation compte une quatrième entrée, « Vue OBC », après « Vue Projet » (donnée `vues`, CA-29) |

## Services
| Service | Changement |
|---|---|
| SRV-007 — Préparer les données embarquées | modifié : référentiel `postes_obc` (libellé, budget, `budgete`, `hors_socle`), dans les deux versions (section 8, CA-27, CA-28) |
| SRV-003 — Lire le budget OBC | utilisé, inchangé |
| SRV-004 — Calculer les indicateurs indépendants des filtres | utilisé, inchangé : `base_projection_obc` |
| SRV-006 — Composer les données publiques | utilisé, inchangé : base publique calculée sur les mois publiés, aucun effectif ajouté |
| SRV-011 — Agréger la table (moteur JS) | utilisé, inchangé |
| SRV-012 — Décoder les données embarquées | utilisé, inchangé |

## Interfaces et données
- **Bloc de données** : la clé `postes_obc` s'ajoute ; chaque entrée porte `poste_obc`, `libelle`, `budgete`, `hors_socle`, `budget_interne`, `budget_at`, `budget_total` (vides pour un poste non budgété). La clé `budget_obc` reste, inchangée.
- **Table et indicateurs** : inchangés ; la vue lit `poste_obc`, `annee_mois`, `pole`, `jh_interne`, `jh_at` et `base_projection_obc`.

## Impacts
- **Sécurité** :
  - M-15 : CA-30 et CA-31 ; aucun effectif ni aucune donnée par personne n'est ajouté.
  - M-16 : CA-33.
  - M-17 : CA-32 ; les libellés du référentiel entrent dans la zone des données décodées.
  - Diffusion publique du budget, de la prévision, des écarts et de la projection : décidée (section 9, CA-34) ; ce sont des agrégats par objet de coût, et le budget est déjà dans le bloc public.
  - Pas de nouvelle menace.
- **Charte** : la feuille de style gagne `--delta-good` (vert turquoise) et la teinte éclaircie de projection, dérivées des couleurs de marque ; `--status-critical` et la série Hors Socle viennent de [SPEC-0006](0006-vue-projet.md) (à ajouter ici si cette spec est livrée seule). Révision du 2026-11-24 : la feuille de style gagne `--ecart-favorable` et `--ecart-defavorable`, définies pour chaque thème (section 3) ; `--delta-good`, qui ne sert plus qu'aux écarts, peut être retirée.
- **Architecture** : aucun nouveau composant ; la vue Conteneurs n'est pas modifiée.
- **Différences assumées avec l'ancien outil** :
  - la vue ne porte que sur l'année de référence, que son titre affiche ; l'ancien outil additionnait tous les mois présents ;
  - le prorata de la prévision est `mois_ecoules` (numéro du dernier mois), et non plus le nombre de mois présents dans les données ;
  - le Consommé (objets suivis) ne compte que les postes budgétés, comme le disait la documentation de l'ancien outil, alors que son code comptait aussi les postes non budgétés ;
  - un poste budgété sans consommé est affiché à 0, au lieu d'être omis ;
  - la projection repose sur la base Python, qui tient compte de l'année ;
  - le libellé « Projets hors socle » et l'ordre des postes viennent d'un référentiel Python ;
  - les contrôles de cohérence s'affichent dans la page ; ceux qui ne relèvent que de l'arithmétique (budget interne + AT = total, déjà garanti par [SPEC-0001](0001-lecture-des-sources-et-table-de-faits.md) ; somme des segments = projection ; projection ≥ réel, faux avec des JH négatifs) deviennent des tests.

## Questions ouvertes
Aucune.

## Historique des révisions
| Date | Changement |
|---|---|
| 2026-11-24 | Contraste des écarts décidé par l'utilisateur : une variante par thème, au moins 4,5:1 sur la surface et le fond de chaque thème ; variables `--ecart-favorable` (`#007F5C` clair, `#00A97A` sombre) et `--ecart-defavorable` (`#B32340` clair, `#CE7083` sombre), dérivées des couleurs de marque (section 3, CA-41) ; CA-7, CA-8 et CA-21 reformulés sur ces variables ; question ouverte close. |
| 2026-11-23 | Révision groupée : signe et couleur des écarts décidés sur la valeur affichée à une décimale (« +0,0 » favorable pour un écart de valeur absolue inférieure à 0,05 JH, jamais « −0,0 »), CA-21 complété ; contraste des couleurs d'écart consigné comme limite connue et question ouverte ; liste `adr` du front matter sur une ligne. |
