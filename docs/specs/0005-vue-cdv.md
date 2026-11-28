---
id: SPEC-0005
titre: Vue CDV
statut: implémentée
date: 2026-11-14
adr:
  - ADR-0002
  - ADR-0004
  - ADR-0005
  - ADR-0006
capacite: restitution-des-indicateurs
---

## Problème
La Vue Département ([SPEC-0004](0004-vue-departement.md)) montre le département dans son ensemble, mais pas ce que chaque chaîne de valeur (CDV) consomme : quels projets et quelles activités la composent, avec combien de collaborateurs, et comment son volume évolue de mois en mois. L'ancien outil avait une Vue CDV pour cela. Plusieurs de ses règles ne tenaient que par le JS (reconnaissance d'une CDV par expression régulière, séparation du code et du libellé d'un projet). Ses contrôles de cohérence n'écrivaient que dans la console, et ses mois n'avaient pas d'année.

Le squelette, la coquille, le moteur d'agrégation, la charte et la composition de la version publique sont livrés par [SPEC-0003](0003-squelette-du-site-et-livrables-html.md). Cette spec ajoute la deuxième vue, pour les deux versions.

## Objectifs
- La Vue CDV de l'ancien outil est reprise : tuiles, JH par CDV, répartition entre les CDV, Focus CDV 8, évolution des CDV par mois, détail par CDV dépliable jusqu'à l'activité, et jusqu'au collaborateur dans la version nominative.
- Ses filtres (période, pôle OGUR, périmètre projets, regroupements) lui sont propres et s'appliquent instantanément, sur des mois qui portent leur année.
- Le JS n'applique aucune règle métier : ce qu'est une CDV, un projet, un socle et le libellé d'une activité sans son code sont des colonnes calculées en Python.
- La version publique n'expose ni nom, ni détail par personne, ni nouvel effectif, et respecte les mois non publiés.

## Hors périmètre
- **Exports** (PNG, Excel, PowerPoint), comme pour [SPEC-0004](0004-vue-departement.md).
- **Déclinaison mois par mois du Focus CDV 8** : restée « à faire » dans l'ancien outil, qui n'en donnait aucune règle d'affichage ; elle fera l'objet d'une spec dédiée quand sa forme sera décidée.
- **Navigation vers les vues Collaborateur et Projet** : ces vues ne sont pas livrées.
- **Pôle OGUR comme axe de regroupement** : le pôle reste un filtre.

## Comportement attendu
L'écran est décrit par [ECR-003](../ecrans/ECR-003-vue-cdv.md). Les règles ci-dessous sont celles qui dépendent des données. Ce qui est commun avec la Vue Département (formats, libellés de mois, palette, composition publique, seuil des petits pôles) suit [SPEC-0003](0003-squelette-du-site-et-livrables-html.md) et [SPEC-0004](0004-vue-departement.md) sans être réécrit ici.

### 1. Filtres
- **Période** et **Pôle OGUR** : mêmes options, même ordre et mêmes règles publiques que la Vue Département ([SPEC-0004](0004-vue-departement.md), section 1). La version publique ne propose que les mois publiés et les libellés publics de pôle ; le libellé vide n'est jamais proposé.
- **Périmètre** :
  - « Ensemble des activités » (valeur initiale) : toutes les lignes ;
  - « Projets uniquement » : lignes dont `code_projet` est non vide, seule définition d'une ligne projet ([SPEC-0001](0001-lecture-des-sources-et-table-de-faits.md), règle 5), **quelle que soit leur catégorie** : une ligne du groupe `Activité post projets` dont l'activité commence par un code projet (catégorie `Activités projets terminés`) est retenue (CA-43). Cette règle est décidée (révision du 2026-11-24) : la vue ne passe pas sur `est_projet`. La Vue Projet ([SPEC-0006](0006-vue-projet.md)), elle, ne retient que la catégorie `Projets` (`est_projet`) : ses « Projets distincts » peuvent donc différer de ceux de la tuile de cette vue ;
  - « Hors projets » : lignes dont `code_projet` est vide.
- **Regroupements** : « Tous », « CDV numérotées » (**valeur initiale**) ou « Hors CDV ». L'option « CDV numérotées » retient les lignes dont `cdv` est non vide, **quel que soit le numéro** : une CDV 10 ou au-delà est retenue (cas limite « CDV numérotée au-delà de 9 »), comme sur la diapositive CDV de la présentation ([SPEC-0011](0011-presentation-powerpoint-du-mois.md)). Son intitulé ne cite aucun nombre de CDV : il remplace l'ancien « CDV (1-9) », qui laissait croire aux seules CDV 1 à 9 (révision du 2026-11-24). Le même intitulé, constante unique du code d'affichage, sert aux vues Département et Prestataire.
- **Portée des filtres** :

  | Élément | Période | Pôle | Périmètre | Regroupements |
  |---|---|---|---|---|
  | Tuiles | oui | oui | oui | oui |
  | JH par CDV | oui | oui | oui | oui |
  | Répartition entre les CDV | oui | oui | oui | non : toujours les lignes dont `cdv` est non vide |
  | Focus CDV 8 | oui | oui | oui | oui |
  | Évolution des CDV | oui | oui | oui | non : toujours les lignes dont `cdv` est non vide |
  | Détail par CDV | oui | oui | oui | oui |

- **Indication sous les filtres** :
  - « Chiffres cumulés sur les N mois disponibles. » en cumul ;
  - « Chiffres du mois sélectionné uniquement. » pour un mois isolé : le Focus CDV 8 suivant la période comme les autres éléments, l'ancienne mention « (Focus CDV 8 reste sur toute la période) » disparaît.
- **Mention de cumul partiel** (version publique) : même règle et mêmes textes que la Vue Département ([SPEC-0004](0004-vue-departement.md), section 1).
- **Indépendance** : ces filtres appartiennent à la Vue CDV. Changer un filtre de la Vue CDV ne change ni les filtres ni le contenu de la Vue Département, et inversement.

### 2. Tuiles
- **Activités distinctes** : nombre d'`activite` distinctes de la sélection. Avec « Projets uniquement », la tuile s'intitule **Projets distincts** et compte les `cle_projet` non vides distinctes ([SPEC-0001](0001-lecture-des-sources-et-table-de-faits.md), règle 6).
- **Regroupements concernés** : nombre de `parent` dont le total est non nul dans la sélection, c'est-à-dire le nombre de blocs du détail (section 7).
- **JH interne**, **JH AT**, **Total JH**. Avec « Projets uniquement » ou « Hors projets », leur libellé prend le suffixe « (projets) » ou « (hors projets) ».

### 3. JH par CDV
- **Titre** : « JH par CDV », avec le même suffixe que les tuiles.
- **Barres** : barres horizontales empilées JH interne / JH AT, une par `parent` de total non nul, dans l'ordre de `ordre_parent` ([SPEC-0004](0004-vue-departement.md), section 7) : Parents de CDV par numéro croissant, puis les autres Parents dans l'ordre de leur groupe d'activité, puis alphabétique.
- **Clic sur une barre** : même effet que le clic sur une part du camembert (section 4), aligné sur la Vue Département : le bloc du détail de même `parent` se déplie s'il ne l'était pas (il ne se replie jamais à ce clic), défile jusqu'à être visible et reste surligné 2,6 secondes, ou jusqu'au clic suivant. Transverses compris : chaque `parent` a son propre bloc (section 7). Le graphique et le détail suivent les mêmes filtres, donc le bloc d'une barre existe toujours.

### 4. Répartition des JH entre les CDV (camembert)
- **Titre** : « Répartition des JH entre les CDV numérotées ».
- **Parts** : une par `parent` dont `cdv` est non vide et dont le total est strictement positif, dans l'ordre de `ordre_parent`, dans le sens horaire depuis midi. Les regroupements transverses ne sont jamais une part.
- **Couleur** : celle de la CDV dans la palette CDV, indexée sur le numéro ([SPEC-0003](0003-squelette-du-site-et-livrables-html.md), section 10) ; un numéro hors de 1 à 9 prend le ton neutre.
- **Étiquette** : valeur et pourcentage sur chaque part, masqués sous 3 % du total, comme la Vue Département.
- **Légende sous le graphique** : « X JH représentées », où X est la somme des parts, puis le rappel du contexte « <périmètre> · <mois> », complété de « · pôle <pôle> » quand un pôle est choisi. Le périmètre est « Ensemble des activités », « Projets uniquement » ou « Hors projets » ; le mois est « Tous les mois » ou le mois choisi (`Septembre 2026`).
- **Indication** : « Les regroupements transverses ne sont pas comptés ici (100 % = les CDV numérotées) — périmètre : <périmètre en minuscules>. », avec une espace insécable (U+00A0) entre `100` et `%`, comme les pourcentages du site.
- **Clic sur une part** : le bloc du détail de même `parent` se déplie s'il ne l'était pas (il ne se replie jamais à ce clic), défile jusqu'à être visible et reste surligné 2,6 secondes, ou jusqu'au clic suivant. S'il n'existe pas avec les filtres actifs (« Hors CDV », par exemple), le message « Cette CDV n'est pas visible avec les filtres actuels. » s'affiche.

### 5. Focus CDV 8
- **Lignes** : celles dont `cdv` vaut 8, filtrées par période, pôle, périmètre et regroupements, comme les autres graphiques de la vue ; en cumul, tous les mois de la table (les seuls mois publiés en version publique). Avec « Hors CDV », le Focus est vide.
- **Barre** : une barre horizontale empilée, intitulée « CDV 8 », à deux séries : « Socles » (lignes dont `socle` est vrai, [SPEC-0001](0001-lecture-des-sources-et-table-de-faits.md), règle 4) et « Autres activités » (`socle` faux).
- **Couleurs** : orange (`--orange`, `#EE7326`) pour les socles, violet (`--violet`, `#A877B2`) pour les autres activités, reprises de l'ancienne charte (`--series-socle`, `--series-autres`).
- **Légende sous le graphique** : « Socles : X JH (Y %) » et « Autres activités : X JH (Y %) », pourcentages rapportés au total de la CDV 8.
- **Vide** : quand le total est nul, « Aucune donnée CDV 8 pour cette sélection. » remplace la légende.
- **Indication** : « Répartition du temps passé sur la CDV 8 (<périmètre en minuscules>) entre les activités "Socle" et le reste. »
- **Version publique** : avec un pôle choisi en cumul, le Focus porte sur les seuls mois publiés de ce pôle, comme les autres éléments ; la mention de cumul partiel sous les filtres (section 1) vaut pour lui aussi.

### 6. Évolution des CDV
- **Titre** : « Évolution des CDV », et non plus « Évolution des CDV depuis janvier », faux dès que la période commence un autre mois ou couvre deux années.
- **Axe horizontal** : chaque `parent` dont `cdv` est non vide présent dans la table embarquée, quels que soient les filtres, dans l'ordre de `ordre_parent`, avec le libellé court « CDV <n> » ; l'infobulle donne le `parent` complet. Une CDV sans JH dans la sélection garde sa place, avec des barres à 0. Les regroupements transverses n'y figurent jamais.
- **Barres groupées** : pour chaque CDV, une barre par mois affiché : tous les `annee_mois` de la table, dans l'ordre chronologique, en cumul ; le seul mois choisi sinon. La valeur est le Total JH de la CDV ce mois-là, filtré par pôle et périmètre.
- **Couleur d'un mois** : dégradé mensuel indexé sur le numéro du mois, du bleu gris (`#C9D7EC`, janvier) au bleu foncé (`#154389`, décembre). Le mois m prend l'interpolation linéaire, composante par composante en sRVB, de proportion (m − 1) / 11 vers le bleu foncé, arrondie à l'entier. Un mois garde la même couleur quel que soit le nombre de mois affichés. Deux mois de même numéro et d'années différentes (`Janvier 2026`, `Janvier 2027`) ont la même couleur : la légende, qui porte l'année, les distingue. Le bornage d'un historique de plus de douze mois relève d'une spec ultérieure ([SPEC-0003](0003-squelette-du-site-et-livrables-html.md), hors périmètre).
- **Légende** : une entrée par mois affiché, au format `Septembre 2026`.
- **Étiquettes** : une valeur au-dessus de chaque barre, toutes masquées quand plus de 12 barres sont dessinées (nombre de mois affichés × nombre de CDV).
- **Infobulle** : « <mois> : X JH (Y % de la CDV) », où Y est la part de la barre dans le total de cette CDV sur les mois affichés.
- **Indication** : « <périmètre> (regroupements transverses non comptés), JH par mois — un groupe de barres par CDV, une barre par mois. Cliquez sur la légende pour isoler ou masquer un mois. »

### 7. Détail par CDV
- **Titre** : « Détail par CDV », avec le même suffixe que les tuiles. Indication : « Cliquez sur un regroupement pour voir la liste de ses projets (code, collaborateurs, jours par mois). » avec « Projets uniquement », « Cliquez sur un regroupement pour voir le détail de ses activités (code, nature, collaborateurs, jours par mois). » sinon.
- **Niveau 1, bloc par regroupement** : un bloc par `parent` de total non nul dans la sélection, dans l'ordre de `ordre_parent`. Chaque `parent` a son propre bloc, transverses compris : contrairement à la Vue Département, les Parents hors CDV ne sont pas consolidés par groupe d'activité.
  - En-tête : le `parent` ; un badge « CDV » (`cdv` non vide) ou « Transverse » ; « X JH — N activité(s) », ou « X JH — N projet(s) » avec « Projets uniquement », où N est le nombre de lignes du niveau 2 du bloc.
  - Couleur de l'en-tête : fond plein à la couleur de la CDV (palette CDV, ton neutre hors de 1 à 9) ; pour un Parent hors CDV, à la couleur de son `groupe_activite` dans la palette des groupes, ton neutre pour « Non classé » ; texte contrasté ([SPEC-0003](0003-squelette-du-site-et-livrables-html.md), section 10). Les niveaux inférieurs gardent un fond neutre.
  - Tous les blocs sont repliés à l'état initial ; un clic sur l'en-tête déplie ou replie le bloc.
- **Niveau 2, activité** : une ligne par `activite` du bloc dont le total est non nul dans la sélection, triées initialement par Total JH décroissant.
  - Colonnes :
    - Code : le `code_projet`, ou « — » ;
    - Activité : `libelle_activite` (section 8) ;
    - Nature : la `categorie` ;
    - Objet de coût : l'`objet_cout`, « plusieurs » si l'activité a plusieurs valeurs non vides distinctes dans le bloc, vide si elle n'en a aucune (même règle que [SPEC-0004](0004-vue-departement.md)) ;
    - Collaborateurs : en version nominative, le nombre d'`id_collaborateur` distincts ayant au moins une ligne de cette activité dans la sélection du bloc, ligne à 0 JH comprise (définition de l'Effectif de [SPEC-0004](0004-vue-departement.md)) ; « — » en version publique ;
    - JH interne, JH AT, Total JH ;
    - une colonne par mois affiché : tous les `annee_mois` de la table en cumul, le seul mois choisi sinon ; « – » quand la cellule n'a pas de JH.
- **Niveau 3, collaborateur** (version nominative seulement) : cliquer une activité déplie ou replie la liste de ses collaborateurs dont le total sur cette activité, dans la sélection du bloc, est non nul. Plusieurs activités peuvent être dépliées en même temps.
  - Colonnes : Collaborateur (nom affiché selon [SPEC-0004](0004-vue-departement.md), section 8), Pôle OGUR (pôles distincts du collaborateur sur ces lignes, séparés par une virgule, comme au niveau 3 de la Vue Département), JH interne, JH AT, Total JH, colonnes de mois.
  - Tri initial par Total JH décroissant.
  - En version publique, les activités ne se déplient pas, n'ont pas de chevron, et le niveau collaborateur est absent du HTML.
- **Tri** (aligné sur la Vue Département, [SPEC-0004](0004-vue-departement.md), section 6) : les en-têtes des niveaux 2 et 3 sont triables.
  - Niveau 2 : Code, Activité, Nature, Objet de coût, Collaborateurs (version nominative seulement), JH interne, JH AT et Total JH.
  - Niveau 3 : Collaborateur, Pôle OGUR, JH interne, JH AT et Total JH.
  - Les colonnes de mois ne sont pas triables. Un clic trie par la colonne, un nouveau clic sur le même en-tête inverse l'ordre. Le tri choisi vaut pour tous les niveaux dépliés de même rang, de tous les blocs.
  - **Sens du premier clic**, comme la Vue Département : ordre alphabétique croissant pour une colonne de texte (Code, Activité, Nature, Objet de coût, Collaborateur, Pôle OGUR), ordre décroissant pour une colonne de nombres (Collaborateurs, JH interne, JH AT, Total JH) ; un clic sur la colonne de tri en cours inverse l'ordre ; à valeur égale, les lignes sont rangées par leur libellé.
- **État de dépliage et tri** : l'état d'un bloc et d'une activité est conservé à travers les changements de filtre tant que la ligne existe ; le tri choisi l'est aussi.
- **Contrôle de cohérence visible** : même message que la Vue Département, « Écart de cohérence : somme des lignes (X JH) ≠ total (Y JH). », affiché quand l'écart dépasse 0,01 JH :
  - en tête du détail, si la somme des blocs diffère du total de la sélection ;
  - sous le bloc, si la somme de ses activités diffère du total du bloc ;
  - sous l'activité, si la somme de ses collaborateurs diffère du total de l'activité.
- **Sélection vide** : « Aucune activité pour cette sélection. », ou « Aucun projet pour cette sélection. » avec « Projets uniquement ».

### 8. Colonne d'affichage calculée en Python
SRV-007 ajoute aux données embarquées, dans les deux versions, la colonne **`libelle_activite`** : l'`activite` privée de son `code_projet` de tête et du séparateur qui le suit. Ce séparateur est la suite des espaces, tirets ASCII `-`, tirets demi-cadratin `–` (U+2013) et tirets cadratin `—` (U+2014) qui suivent le code : « P26-104 – Refonte » donne « Refonte », comme « P26-104 - Refonte ». Elle vaut l'`activite` quand `code_projet` est vide, ou quand le retrait ne laisse rien.

Les autres colonnes utiles existent déjà : `cdv`, `socle`, `code_projet`, `cle_projet`, `categorie`, `groupe_activite` (table de faits et table publique), `ordre_parent` ([SPEC-0004](0004-vue-departement.md), section 7). Le JS ne reconstruit aucune de ces valeurs ; il ne connaît que le numéro 8 du Focus, constante d'affichage de la vue, et jamais dans le moteur.

### 9. Version publique
- **Rien de nominatif** : pas de niveau collaborateur, pas de chevron sur les activités, colonne Collaborateurs à « — » (et non triable), comme la colonne Effectif des activités de la Vue Département ; la colonne reste présente pour garder les mêmes colonnes dans les deux versions.
- **Aucun nouvel effectif** : la vue n'utilise aucun effectif précalculé ; la page publique n'embarque, pour elle, aucun compte de collaborateurs par activité, par Parent ou par CDV.
- **Mois non publiés** : absents du filtre Période, des colonnes de mois du détail, des barres de l'évolution et du Focus CDV 8 en cumul, qui découlent tous de la table publique ([ADR-0006](../decisions/0006-mois-non-publies-et-portee-du-scan.md)).
- **Pôles** : libellés publics, seuil appliqué mois par mois et mention de cumul partiel, comme la Vue Département ([ADR-0004](../decisions/0004-version-publique-agregee.md)).

## Critères d'acceptation
Les critères de rendu se vérifient sur les fonctions de préparation de la vue (modèle de vue) sous `node --test`, à partir d'une table synthétique ; les règles de navigation d'[ECR-003](../ecrans/ECR-003-vue-cdv.md) se vérifient contre le faux DOM d'[ADR-0005](../decisions/0005-test-de-l-affichage-par-faux-dom.md) ; la colonne `libelle_activite` se vérifie sous pytest.

### Filtres
- **CA-1** : Sur la table de [SPEC-0004](0004-vue-departement.md) CA-1 et celle de [SPEC-0004](0004-vue-departement.md) CA-3, les filtres Période et Pôle OGUR de la Vue CDV proposent les mêmes options, dans le même ordre, que ceux de la Vue Département.
- **CA-2** : À l'ouverture de la vue, le Périmètre vaut « Ensemble des activités », les Regroupements « CDV numérotées », la Période « Tous les mois (cumulé) » et le Pôle « Tous les pôles OGUR » ; le détail ne contient que des blocs de `parent` dont `cdv` est non vide, tous repliés.
- **CA-3** : Avec « Projets uniquement », les tuiles, le graphique JH par CDV, le camembert, le Focus CDV 8, l'évolution et le détail ne portent que sur les lignes dont `code_projet` est non vide ; avec « Hors projets », que sur les autres.
- **CA-4** : Avec « Hors CDV », les tuiles, le graphique JH par CDV, le Focus CDV 8 et le détail ne portent que sur les lignes dont `cdv` est vide (Focus vide) ; le camembert et l'évolution sont identiques à ceux de « Tous ».
- **CA-5** : Avec un mois et un pôle choisis, les tuiles, le graphique JH par CDV, le camembert, le Focus CDV 8, l'évolution et le détail ne portent que sur les lignes de ce mois et de ce pôle.
- **CA-6** : Après le choix de « Septembre 2026 » et d'un pôle dans la Vue CDV, la Vue Département garde ses filtres à leur valeur précédente et son contenu inchangé ; l'inverse vaut aussi.
- **CA-7** : L'indication sous les filtres est « Chiffres cumulés sur les 3 mois disponibles. » en cumul sur une table de trois mois, et « Chiffres du mois sélectionné uniquement. » avec un mois choisi.

### Tuiles
- **CA-8** : Sur une table synthétique dont les totaux sont connus, les tuiles affichent Activités distinctes, Regroupements concernés, JH interne, JH AT et Total JH égaux aux valeurs attendues ; Regroupements concernés compte les `parent` de total non nul, un Parent dont les JH se compensent à 0 n'y comptant pas.
- **CA-9** : Avec « Projets uniquement », la première tuile s'intitule « Projets distincts » et compte les `cle_projet` non vides distinctes (`P26-104 Lot 1` et `P26-104 Lot 2` comptent pour un) ; les tuiles JH s'intitulent « JH interne (projets) », « JH AT (projets) », « Total JH (projets) ».

### Graphiques
- **CA-10** : Le graphique JH par CDV a une barre par `parent` de total non nul dans la sélection, dans l'ordre de `ordre_parent` : le Parent de CDV 2 précède celui de CDV 10, qui précède les Parents hors CDV.
- **CA-11** : Avec le filtre « Hors CDV », le camembert a une part par `parent` dont `cdv` est non vide et dont le total est strictement positif, dans l'ordre de `ordre_parent`, et aucune part de Parent hors CDV ; la somme des parts est égale au montant « X JH représentées ».
- **CA-12** : La part de la CDV 3 a la couleur `var(--cdv-3)` (ou sa valeur `#7FD4BD` sur le canvas), que la sélection contienne ou non les CDV 1 et 2 ; la part d'une CDV 10 a le ton neutre ; l'étiquette d'une part de moins de 3 % du total est masquée.
- **CA-13** : La légende du camembert est « 1 234,5 JH représentées » suivie de « Projets uniquement · Septembre 2026 · pôle A.5.2.1 » quand ces filtres sont choisis, et de « Ensemble des activités · Tous les mois » sans filtre.
- **CA-14** : Sur une table où les lignes de CDV 8 portent, sur deux mois et deux pôles, 30 JH de `socle` vrai et 70 JH de `socle` faux, dont 12 JH de `socle` vrai et 18 JH de `socle` faux en `2026-09` sur le pôle `A.5.2.1`, et où une ligne de CDV 3 de `socle` faux porte 50 JH : sans filtre, le Focus CDV 8 affiche les séries « Socles » = 30 JH et « Autres activités » = 70 JH, colorées `#EE7326` et `#A877B2`, et la légende « Socles : 30,0 JH (30 %) » et « Autres activités : 70,0 JH (70 %) » ; avec « Septembre 2026 » et `A.5.2.1`, il affiche « Socles : 12,0 JH (40 %) » et « Autres activités : 18,0 JH (60 %) ».
- **CA-15** : Sans ligne de CDV 8 dans la sélection du Focus, la légende affiche « Aucune donnée CDV 8 pour cette sélection. ».
- **CA-16** : Sur une table dont les Parents de CDV sont ceux des CDV 1, 3 et 9, dont un sans JH dans le mois choisi, et qui compte un Parent transverse, l'évolution a pour axe « CDV 1 », « CDV 3 », « CDV 9 », dans cet ordre, sans le transverse ; la CDV sans JH a une barre à 0. Elle a une série par `annee_mois` de la table en cumul et la seule série du mois choisi sinon.
- **CA-17** : La couleur de série de janvier est `#C9D7EC`, celle de décembre `#154389`, et celle de juin l'interpolation de proportion 5/11 ; la couleur de « Juin 2026 » est la même quand un seul mois est affiché et quand douze le sont.
- **CA-18** : Les étiquettes de l'évolution sont affichées avec un mois choisi et 9 CDV (9 barres) et masquées en cumul sur 2 mois avec 7 CDV (14 barres).
- **CA-19** : Pour une CDV de 100 JH sur les mois affichés, dont 25 JH en `2026-09`, l'infobulle de sa barre de septembre est « Septembre 2026 : 25,0 JH (25 % de la CDV) ».

### Détail par CDV
- **CA-20** : Les Parents `PIN-1 Instance` et `PIN-2 Run`, avec le filtre « Tous », forment deux blocs distincts, dans l'ordre de `ordre_parent`, après les blocs de CDV ; un Parent de total nul n'a pas de bloc, un Parent de total négatif en a un.
- **CA-21** : L'en-tête du bloc d'un Parent de CDV 4 de 120 JH à trois activités porte le badge « CDV » et le texte « 120,0 JH — 3 activité(s) », sur fond `var(--cdv-4)` ; avec « Projets uniquement » et deux activités projet, « … — 2 projet(s) » ; l'en-tête de `PIN-1 Instance` porte le badge « Transverse » sur le fond du groupe `PIN`, et celui d'un Parent « Non classé » le ton neutre.
- **CA-22** : Le niveau 2 d'un bloc a une ligne par `activite` de total non nul, triées par Total JH décroissant ; une activité dont les JH se compensent à 0 n'y figure pas. Ses colonnes Code, Activité, Nature et Objet de coût valent `code_projet` (ou « — »), `libelle_activite`, `categorie`, et l'`objet_cout` ou « plusieurs » pour une activité qui en a deux distincts.
- **CA-23** : `libelle_activite` vaut `Refonte portail` pour l'activité `P26-104 - Refonte portail`, `Lot 1` pour `Pxxx-DAOS-01 Lot 1`, `P26-104` pour `P26-104` seule, et `Veille techno` pour `Veille techno` ; elle est présente dans les données embarquées des deux versions.
- **CA-24** : En version nominative, la colonne Collaborateurs d'une activité compte les `id_collaborateur` distincts : deux lignes de même identifiant et de `nom` différents comptent pour un, et un collaborateur dont la seule ligne vaut 0 JH compte.
- **CA-25** : En cumul, le niveau 2 a une colonne par `annee_mois` de la table ; avec un mois choisi, la seule colonne de ce mois ; une cellule sans JH affiche « – ».
- **CA-26** : En version nominative, déplier une activité affiche ses collaborateurs de total non nul, triés par Total JH décroissant, sous leur nom affiché et avec leurs pôles ; deux activités du même bloc peuvent être dépliées en même temps.
- **CA-27** : Un bloc et une activité dépliés le restent après un changement de mois, de pôle ou de périmètre s'ils existent encore avec les nouveaux filtres.
- **CA-28** : Quand le moteur, remplacé par un double qui fausse un total, rend une somme des blocs, des activités d'un bloc ou des collaborateurs d'une activité différente de plus de 0,01 JH du total attendu, le détail contient, au niveau concerné, « Écart de cohérence : somme des lignes (X JH) ≠ total (Y JH). » ; sur des données cohérentes, il n'en contient aucune.
- **CA-29** : Une sélection sans ligne affiche « Aucune activité pour cette sélection. », ou « Aucun projet pour cette sélection. » avec « Projets uniquement », et des tuiles à 0.
- **CA-30** : Le clic sur une part du camembert désigne le bloc de même `parent` ; avec le filtre « Hors CDV », le bloc est absent et le message « Cette CDV n'est pas visible avec les filtres actuels. » est rendu.

### Navigation
- **CA-31** : La navigation de chaque page contient « Vue Département » puis « Vue CDV », dans cet ordre, sans autre entrée ; à l'ouverture, la vue affichée reste la Vue Département.

### Version publique (M-15, M-16, M-17)
- **CA-32** (M-15) : En version publique, les activités de la Vue CDV ne se déplient pas et n'ont pas de chevron, leur colonne Collaborateurs affiche « — », et la page ne contient aucun élément du niveau collaborateur de la Vue CDV.
- **CA-33** (M-15) : Les effectifs embarqués dans la page publique sont identiques, clés et valeurs, à ceux qu'embarquait la génération avant l'ajout de la Vue CDV : uniquement les combinaisons (mois, pôle) de [SPEC-0003](0003-squelette-du-site-et-livrables-html.md) ; aucun compte de collaborateurs par activité, par Parent ni par CDV.
- **CA-34** (M-15) : En version publique, sur une table publique dont les lignes portent `2026-07` et `2026-08`, la table de faits comptant aussi `2026-09`, mois non publié : le filtre Période de la Vue CDV ne propose pas « Septembre 2026 » ; en cumul, l'évolution a deux séries de mois, le détail deux colonnes de mois, et le total du Focus CDV 8 est égal à la somme des JH de CDV 8 de la table publique.
- **CA-35** (M-15) : En version publique, sur la table de [SPEC-0004](0004-vue-departement.md) CA-34, choisir dans la Vue CDV « Tous les mois (cumulé) » et `A.5.2.1` affiche « Cumul limité aux mois publiés pour ce pôle (Août 2026 à Septembre 2026) » ; avec `Autres pôles` et un mois où il n'est pas publié, le détail affiche « Aucune activité pour cette sélection. ».
- **CA-36** (M-17) : Sur le jeu de [SPEC-0003](0003-squelette-du-site-et-livrables-html.md) CA-26, quand le test remplace, dans le bloc de données public préparé, une seule valeur de `libelle_activite` par `Suivi Dupont`, la génération s'arrête sans écrire de page.
- **CA-37** (M-16) : Avec un `parent` et une `activite` valant `<img src=x onerror=alert(1)>`, l'en-tête du bloc et la cellule Activité contiennent ce texte tel quel, et le faux DOM ne contient aucun élément `img`.

### Alignement sur la Vue Département et état des vues
- **CA-38** : Le clic sur la barre d'un `parent` du graphique JH par CDV, Parent de CDV ou Parent transverse (`PIN-1 Instance`), désigne le bloc du détail de même `parent` : déplié s'il était replié, encore déplié s'il l'était déjà ; avec chacun des filtres Regroupements, chaque barre du graphique a un bloc de même `parent` dans le détail.
- **CA-39** : Dans un bloc déplié, un premier clic sur l'en-tête Activité du niveau 2 range les activités dans l'ordre alphabétique croissant de `libelle_activite`, et un nouveau clic inverse cet ordre ; le tri s'applique aux niveaux 2 de tous les blocs dépliés, y compris un bloc déplié après le clic, et il est conservé après un changement de mois.
- **CA-40** : En version nominative, un clic sur l'en-tête JH AT du niveau 3 d'une activité dépliée range ses collaborateurs par JH AT, et un nouveau clic inverse l'ordre ; le tri vaut pour les niveaux 3 de toutes les activités dépliées. Les en-têtes des colonnes de mois ne sont pas triables, ni, en version publique, l'en-tête Collaborateurs.
- **CA-41** : Après avoir choisi « Septembre 2026 » et « Projets uniquement », déplié un bloc et trié son niveau 2 par Activité dans la Vue CDV, passer à la Vue Département puis revenir à la Vue CDV retrouve ces filtres, ce bloc déplié et ce tri ; de même, la Vue Département retrouve ses filtres, ses lignes dépliées et son tri quand on y revient ([ECR-001](../ecrans/ECR-001-coquille-du-site.md) RN-2).

### Colonne `libelle_activite`
- **CA-42** : `libelle_activite` vaut `Refonte` pour les activités `P26-104 – Refonte` (tiret demi-cadratin U+2013), `P26-104 — Refonte` (tiret cadratin U+2014), `P26-104 - Refonte` (tiret ASCII) et `P26-104 –- Refonte` (suite mêlant espaces et tirets), chacune de `code_projet` `P26-104` ; elle vaut `P26-104 –` pour `P26-104 –` (retrait qui ne laisse rien).

### Révision du 2026-11-24
- **CA-43** : Avec « Projets uniquement », une ligne de catégorie `Activités projets terminés` dont le `code_projet` est `P26-104` entre dans les tuiles et le détail de la vue, et `P26-104` compte dans « Projets distincts » ; la même ligne n'entre pas dans la Vue Projet ([SPEC-0006](0006-vue-projet.md) CA-10).
- **CA-44** : Les boutons Regroupements de la Vue CDV ont pour textes, dans l'ordre, « Tous », « CDV numérotées », « Hors CDV » ; le titre du camembert est « Répartition des JH entre les CDV numérotées » et son indication « Les regroupements transverses ne sont pas comptés ici (100 % = les CDV numérotées) — périmètre : ensemble des activités. » sans filtre, l'espace entre `100` et `%` étant U+00A0 ; aucun de ces textes ne contient `1-9` ni `9 CDV`.

## Cas limites et erreurs
- **JH négatifs** : ils entrent dans les sommes. Un bloc ou une activité de total négatif s'affiche, seul un total nul est omis. Le camembert ne dessine que les parts strictement positives : la somme de ses parts peut alors dépasser le total des lignes de CDV, et sa légende donne la somme des parts.
- **Deux Parents de même numéro de CDV** (variantes de libellé) : deux blocs, deux parts et deux positions sur l'axe de l'évolution, de même couleur.
- **CDV numérotée au-delà de 9** : elle est traitée comme une CDV (badge, camembert, évolution), avec le ton neutre.
- **Une activité sous deux Parents** : une ligne sous chacun des deux blocs.
- **Ligne de `socle` vrai hors CDV 8** : elle n'entre pas dans le Focus, qui ne retient que `cdv` = 8.
- **Table vide** : tuiles à 0, graphiques vides, Focus avec son message vide, détail avec son message vide.
- **Libellés hostiles** : affichés comme du texte ([SPEC-0003](0003-squelette-du-site-et-livrables-html.md), CA-21 et CA-22 ; CA-37).

## Écrans
| Écran | Changement |
|---|---|
| [ECR-003](../ecrans/ECR-003-vue-cdv.md) — Vue CDV | créé ; révision du 2026-11-23 : ECR-003 RN-10 précisée (sens du premier clic), « CDV (1-9) » CDV 10 comprise ; révision du 2026-11-24 : option « CDV numérotées », titre et indication du camembert sans nombre de CDV |
| [ECR-001](../ecrans/ECR-001-coquille-du-site.md) — Coquille du site | modifié : la navigation compte une seconde entrée, « Vue CDV », après « Vue Département » (donnée `vues`) ; [ECR-001](../ecrans/ECR-001-coquille-du-site.md) RN-2 : une vue retrouve, quand on y revient, ses filtres, ses dépliages et ses tris (CA-41) |

## Services
| Service | Changement |
|---|---|
| SRV-007 — Préparer les données embarquées | modifié : colonne d'affichage `libelle_activite`, dans les deux versions ; séparateur retiré après le code : espaces et tirets `-`, `–`, `—` (section 8, CA-42) |
| SRV-011 — Agréger la table (moteur JS) | utilisé, inchangé |
| SRV-006 — Composer les données publiques | utilisé, inchangé : aucun effectif ajouté |

## Impacts
- **Sécurité** :
  - M-15 : CA-32 à CA-35. La vue n'ajoute aucun effectif ni aucune donnée par personne à la page publique ; ses filtres suivent les règles publiques de la Vue Département.
  - M-16 : CA-37, en plus des contrôles généraux de [SPEC-0003](0003-squelette-du-site-et-livrables-html.md) (CA-21, CA-22) qui couvrent déjà le nouveau code d'affichage.
  - M-17 : CA-36. La nouvelle colonne entre dans la zone des données décodées, qui reçoit la recherche complète. Le nouveau code de `affichage.js` reste dans la zone exclue de la recherche par mot : sa revue de diff doit chercher un nom de personne ([ADR-0006](../decisions/0006-mois-non-publies-et-portee-du-scan.md)).
  - Le modèle de menaces n'a pas à créer de menace, mais ses lignes M-15 à M-17 doivent citer ces critères (agent `security-reviewer`). La colonne Collaborateurs publique affiche « — » : aucun effectif par activité n'est précalculé. En publier un plus tard demanderait un ADR qui étende [ADR-0004](../decisions/0004-version-publique-agregee.md) et une mise à jour de M-15.
- **Taille** : une seule colonne texte ajoutée, encodée par dictionnaire ; son effet sur la taille de la page se lit dans le rapport (seuil de 10 Mo de [SPEC-0003](0003-squelette-du-site-et-livrables-html.md)).
- **Architecture** : aucun nouveau composant ; la vue Conteneurs n'est pas modifiée.
- **Différences assumées avec l'ancien outil** :
  - les mois portent leur année ;
  - une CDV est une ligne de `cdv` non vide, un projet une ligne de `code_projet` non vide, un socle une ligne de `socle` vrai : colonnes Python, plus d'expressions régulières en JS ;
  - les projets distincts se comptent sur `cle_projet`, et non sur le libellé d'activité ;
  - la Nature d'une activité est sa `categorie`, et non plus « Projet » ou « Hors projet » ; l'objet de coût d'une activité qui en a plusieurs est « plusieurs » ;
  - les Parents hors CDV sont ordonnés par `ordre_parent` (groupe d'activité, puis alphabétique), et non plus par ordre alphabétique seul ;
  - les blocs transverses prennent la couleur de leur groupe d'activité, et non plus l'une des cinq teintes « transverses » attribuées en cycle ;
  - les colonnes de mois du niveau 2 suivent le filtre Période, comme dans la Vue Département, au lieu de montrer toujours tous les mois ;
  - les contrôles de cohérence s'affichent dans la page ; le contrôle « nombre de collaborateurs dépliés = colonne Collaborateurs » est abandonné, la colonne comptant aussi les collaborateurs à 0 JH ;
  - seules les lignes de total nul sont omises, et non plus les totaux négatifs ;
  - le Focus CDV 8 suit la période et le pôle, comme les autres graphiques, et non plus seulement le périmètre et les regroupements ; l'indication d'un mois isolé ne dit plus que le Focus reste sur toute la période ;
  - le graphique JH par CDV est cliquable et les en-têtes des niveaux 2 et 3 du détail sont triables, comme dans la Vue Département ;
  - l'évolution s'intitule « Évolution des CDV », et non plus « Évolution des CDV depuis janvier » ;
  - la colonne Collaborateurs est présente dans la version publique, avec « — ».

## Questions ouvertes
Aucune.

## Historique des révisions
| Date | Changement |
|---|---|
| 2026-11-24 | Décisions de l'utilisateur reportées : périmètre « Projets uniquement » maintenu sur `code_projet` non vide, `Activités projets terminés` comprises (CA-43) ; option « CDV (1-9) » renommée « CDV numérotées », titre du camembert « Répartition des JH entre les CDV numérotées », indication « (100 % = les CDV numérotées) » (CA-2 reformulé, CA-44) ; deux questions ouvertes closes. |
| 2026-11-23 | Révision groupée : périmètre « Projets uniquement » précisé (toute ligne de `code_projet` non vide, `Activités projets terminés` comprises, différence avec la Vue Projet) ; option « CDV (1-9) » : règle `cdv` non vide confirmée, CDV 10 comprise, intitulé à corriger (question ouverte sur le libellé) ; sens du premier clic de tri précisé et CA-39 resserré (premier clic : ordre alphabétique croissant) ; liste `adr` du front matter sur une ligne. |
