---
id: SPEC-0004
titre: Vue Département
statut: implémentée
date: 2026-11-13
adr:
  - ADR-0002
  - ADR-0004
  - ADR-0005
  - ADR-0006
capacite: restitution-des-indicateurs
---

## Problème
La Vue Département est la vue d'ensemble du département : ce que représentent les JH saisis, comment ils se répartissent entre les CDV et les autres regroupements, comment ils évoluent de mois en mois. Dans l'ancien outil, son tableau « Détail par regroupement (Parent) » appliquait en JS la règle « CDV détaillées, autres Parents consolidés par groupe d'activité ». Son contrôle « somme des lignes = total » n'écrivait qu'un `console.error` invisible. Ses mois n'avaient pas d'année.

[SPEC-0003](0003-squelette-du-site-et-livrables-html.md) livre la page, la coquille et le moteur d'agrégation. Cette spec remplit la première vue, la seule livrée avec le squelette. Les deux specs se livrent ensemble.

## Objectifs
- La Vue Département de l'ancien outil est reprise : tuiles, répartition par groupe d'activité, répartition par regroupement (Parent), évolution mensuelle, tableau « Détail par regroupement (Parent) », classement des collaborateurs en version nominative.
- Les filtres mois (un mois ou cumul) et pôle OGUR s'appliquent instantanément, sur des mois qui portent leur année.
- La clé de regroupement du tableau est calculée en Python : le JS ne fait que regrouper.
- Un écart entre la somme des lignes et le total devient visible dans la page.
- La version publique n'expose ni nom ni détail par personne.

## Hors périmètre
- **Exports** : boutons de téléchargement, de copie d'image et d'export Excel (décisions différées d'[ADR-0002](../decisions/0002-refonte-table-de-faits-python-et-site-statique.md)).
- **Navigation vers la Vue Collaborateur** depuis le classement ou le niveau collaborateur : cette vue n'est pas encore livrée.
- **Pôle OGUR comme axe de regroupement avec sous-totaux** : évolution prévue par l'ancien outil, non reprise. Le pôle reste un filtre.

Note de la révision du 2026-11-23 : les deux premiers points ont été livrés depuis par d'autres specs, qui modifient cette vue : [SPEC-0008](0008-vue-collaborateur.md) rend cliquables les lignes du classement (section 8, « Clic ») et [SPEC-0010](0010-exports-image-et-excel-dans-le-navigateur.md) ajoute les exports. L'état courant de l'écran est décrit par [ECR-002](../ecrans/ECR-002-vue-departement.md).

## Comportement attendu
L'écran est décrit par [ECR-002](../ecrans/ECR-002-vue-departement.md). Les règles ci-dessous sont celles qui dépendent des données.

### 1. Filtres
- **Période** :
  - option « Tous les mois (cumulé) », valeur initiale ;
  - puis chaque `annee_mois` présent dans la table, dans l'ordre chronologique, au format `Septembre 2026` ;
  - deux mois de même numéro et d'années différentes sont deux options distinctes ;
  - en version publique, seuls les mois publiés figurent, puisque la table publique n'a aucune ligne d'un mois non publié ([SPEC-0003](0003-squelette-du-site-et-livrables-html.md), section 4 ; [ADR-0006](../decisions/0006-mois-non-publies-et-portee-du-scan.md)) ; le cumul, l'indication « N mois disponibles », l'évolution mensuelle et les colonnes de mois du tableau ne portent donc que sur eux. La liste des mois non publiés est affichée par la coquille ([ECR-001](../ecrans/ECR-001-coquille-du-site.md)).
- **Pôle OGUR** :
  - option « Tous les pôles OGUR », valeur initiale ;
  - puis chaque pôle présent, trié segment par segment comme des nombres (`A.5.2.1` avant `A.5.10.0`) ;
  - en version publique, ce sont les libellés publics de pôle : chaque pôle publié au moins un mois, plus `Autres pôles` s'il est publié au moins un mois, en dernier ([SPEC-0003](0003-squelette-du-site-et-livrables-html.md), section 4 ; [ADR-0004](../decisions/0004-version-publique-agregee.md)). Le libellé public vide (groupe non diffusé) n'est jamais proposé. Le seuil s'appliquant mois par mois, un pôle choisi en cumul ne porte que sur les mois où il est publié ; ses JH des autres mois sont dans `Autres pôles` quand celui-ci est publié ce mois-là, et sinon seulement dans « Tous les pôles OGUR ». `Autres pôles` suit la même règle que les pôles : il reste dans la liste, et le choisir avec un mois où il n'est pas publié donne une sélection vide.
- **Regroupements** :
  - « Tous » (valeur initiale), « CDV numérotées » (lignes dont `cdv` est non vide, quel que soit le numéro : une CDV 10 est retenue ; intitulé commun aux vues Département, CDV et Prestataire, [SPEC-0005](0005-vue-cdv.md), section 1) ou « Hors CDV » ;
  - ce filtre s'applique au graphique « Répartition par regroupement (Parent) » et au tableau seulement.
- **Portée des filtres** :
  - mois et pôle s'appliquent aux tuiles, au camembert, au graphique par regroupement, au tableau et au classement ;
  - le graphique « Évolution mensuelle » ne suit que le pôle : il montre toujours tous les mois.
- **Indication sous les filtres** :
  - « Chiffres cumulés sur les N mois disponibles. » en cumul ;
  - « Chiffres du mois sélectionné uniquement (le graphique d'évolution reste sur toute la période). » pour un mois isolé.
- **Mention de cumul partiel** (version publique seulement) : en cumul, quand le libellé public de pôle choisi (pôle ou `Autres pôles`) n'est pas publié sur tous les mois disponibles, une seconde mention s'affiche sous l'indication :
  - si ses mois publiés se suivent dans la liste des mois disponibles : « Cumul limité aux mois publiés pour ce pôle (<premier mois> à <dernier mois>) », par exemple « (Août 2026 à Octobre 2026) » ; s'il n'est publié qu'un mois : « Cumul limité aux mois publiés pour ce pôle (Août 2026) » ;
  - sinon : « Cumul limité aux mois publiés pour ce pôle (n mois sur m) », où n est le nombre de mois publiés et m le nombre de mois disponibles ;
  - les mois publiés d'un libellé sont les `annee_mois` distincts des lignes publiques qui le portent ; les mois disponibles sont ceux du filtre Période ;
  - la mention est absente avec « Tous les pôles OGUR », pour un mois isolé, pour un libellé publié tous les mois, et toujours en version nominative.
- **Filtres propres à la vue** : ces filtres appartiennent à la Vue Département ; ils ne sont partagés avec aucune autre vue.

### 2. Tuiles
- **Liste** : les six tuiles de l'ancien outil, plus l'Effectif :
  - Total JH ;
  - JH interne ;
  - JH AT (externe) ;
  - Part AT (JH AT / Total JH) ;
  - Effectif ;
  - Regroupements (Parent), le nombre de `parent` distincts ;
  - Activités / projets, le nombre d'`activite` distinctes.
- **Effectif** : le nombre de collaborateurs distincts (au sens de `id_collaborateur`) qui ont au moins une ligne dans la sélection, y compris une ligne à 0 JH (même définition que le rapport de [SPEC-0001](0001-lecture-des-sources-et-table-de-faits.md)).
  - En version nominative, le moteur le calcule (compte des valeurs distinctes).
  - En version publique, il est lu dans les effectifs précalculés ([SPEC-0003](0003-squelette-du-site-et-livrables-html.md)). Quand le pôle choisi est `Autres pôles`, aucun effectif n'est embarqué et la tuile affiche « — », y compris quand la sélection est vide (mois où `Autres pôles` n'est pas publié). Pour tout autre pôle, une sélection vide affiche 0, comme les autres tuiles.

### 3. Répartition par groupe d'activité (camembert)
- **Parts** : une part par groupe de la table de [SPEC-0001](0001-lecture-des-sources-et-table-de-faits.md). Les CDV numérotées forment une seule part, `CDV`.
- **Ordre** : celui de la table, puis « Non classé » (`groupe_activite` vide) en dernier.
- **Parts omises** : une part dont le total est nul n'est pas dessinée.
- **Valeurs** : Total JH (interne + AT).
- **Étiquette** : valeur et pourcentage sur chaque part, masqués sous 3 % du total ; ils restent dans la légende et l'infobulle.
- **Couleur** : celle du groupe, dans la palette des groupes d'activité ([SPEC-0003](0003-squelette-du-site-et-livrables-html.md), section 10), indexée sur le nom du groupe. Un groupe garde sa couleur même quand un autre est absent.
- **Total** : le total de la sélection est affiché sous le graphique.

### 4. Répartition par regroupement (Parent)
- **Barres** : barres horizontales empilées JH interne / JH AT, une barre par `parent` dont le total est non nul.
- **Ordre** :
  - d'abord les Parents de CDV, par numéro de CDV croissant ;
  - puis les autres Parents, dans l'ordre de leur groupe d'activité (table de [SPEC-0001](0001-lecture-des-sources-et-table-de-faits.md), « Non classé » en dernier) ;
  - à l'intérieur d'un groupe, par ordre alphabétique.

  Cet ordre est une colonne d'affichage calculée en Python (section 7).
- **Clic sur une barre** :
  - la ligne correspondante du tableau se déplie si elle ne l'était pas (elle ne se replie jamais à ce clic), défile jusqu'à être visible et reste surlignée 2,6 secondes, ou jusqu'au clic suivant ;
  - pour un Parent de CDV, la ligne correspondante est celle du Parent ; pour un autre Parent, celle de son groupe d'activité ;
  - si la ligne n'existe pas avec les filtres actifs, le message « Cette ligne n'est pas visible avec les filtres actuels. » s'affiche.

### 5. Évolution mensuelle
- **Barres** : barres verticales empilées JH interne / JH AT, une par `annee_mois` de la table, dans l'ordre chronologique, filtrées par pôle seulement.
- **Étiquette** : un seul total au sommet de chaque pile, masqué quand plus de 12 barres sont dessinées.

### 6. Tableau « Détail par regroupement (Parent) »
- **Niveau 1, regroupement** : chaque Parent de CDV a sa propre ligne, tandis que les Parents hors CDV sont consolidés en une ligne par groupe d'activité, plus une ligne « Non classé ».
  - La clé de regroupement de chaque ligne de la table est **calculée en Python** et embarquée (section 7). Le JS regroupe sur cette colonne sans rien décider.
  - Ordre : les CDV par numéro croissant, puis les groupes dans l'ordre de la table, puis « Non classé ».
  - Une ligne de total nul n'est pas affichée ; une ligne de total négatif l'est, pour que la somme des lignes affichées égale toujours le total.
- **Colonnes du niveau 1** :
  - Regroupement ;
  - Nature (« CDV » ou « Transverse ») ;
  - Projets distincts (nombre de `cle_projet` non vides distinctes) ; ce n'est pas un effectif ;
  - JH interne ;
  - JH AT ;
  - Total JH ;
  - Part : part de la ligne dans le total de la sélection du tableau (mois, pôle et regroupements) ;
  - une colonne par mois affiché : tous les `annee_mois` de la table en cumul, le seul mois choisi sinon. Une cellule sans JH affiche « – ».
- **Couleur du niveau 1** : chaque ligne a un fond plein à la couleur de sa CDV (palette CDV pastel, indexée sur le numéro) ou de son groupe (palette des groupes), avec un texte contrasté ([SPEC-0003](0003-squelette-du-site-et-livrables-html.md), section 10). Les niveaux inférieurs gardent un fond neutre.
- **Niveau 2, activité** : cliquer une ligne de regroupement déplie ou replie la liste **à plat** des activités de tous les Parents qui la composent, une ligne par valeur d'`activite`.
  - Colonnes :
    - Activité ;
    - Nature, la `categorie` de l'activité ([SPEC-0001](0001-lecture-des-sources-et-table-de-faits.md)) ;
    - Objet de coût, l'`objet_cout` de l'activité, ou « plusieurs » si elle a plusieurs valeurs non vides distinctes d'`objet_cout` dans la sélection du regroupement ;
    - Effectif, le nombre de collaborateurs distincts, ou « — » en version publique ;
    - JH interne, JH AT, Total JH ;
    - Part : part de l'activité dans le total de son regroupement ;
    - colonnes de mois.
  - Une activité dont le total est nul dans la sélection du regroupement n'est pas affichée ; une activité de total négatif l'est, comme aux niveaux 1 et 3.
  - Tri initial par Total JH décroissant. Les en-têtes Activité, Objet de coût, Effectif (nominatif seulement), JH interne, JH AT et Total JH sont triables ; un second clic inverse l'ordre.
  - **Sens du premier clic** : sur une colonne de texte (Activité, Objet de coût), ordre alphabétique croissant (comparaison en français, sans tenir compte de la casse ni des accents, nombres comparés comme des nombres) ; sur une colonne de nombres (Effectif, JH interne, JH AT, Total JH), ordre décroissant. Un clic sur la colonne de tri en cours inverse l'ordre : un premier clic sur Total JH, déjà trié par ordre décroissant, le passe en croissant. À valeur égale, les lignes sont rangées par leur libellé.
- **Niveau 3, collaborateur** (version nominative seulement) : cliquer une activité déplie ou replie la liste des collaborateurs dont le total sur cette activité, dans la sélection, est non nul.
  - Colonnes : Collaborateur (nom affiché, section 8), Pôle OGUR, Part : part du collaborateur dans le total de l'activité, JH interne, JH AT, Total JH, colonnes de mois.
  - Tri initial par Total JH décroissant. Les en-têtes JH interne, JH AT et Total JH sont triables (même règle de sens que le niveau 2) ; Collaborateur, Pôle OGUR, Part et les colonnes de mois ne le sont pas.
  - En version publique, les activités ne se déplient pas et n'ont pas de chevron.
- **État de dépliage et tri** : l'état de dépliage d'une ligne est conservé à travers les changements de filtre tant que la ligne existe. Le tri choisi vaut pour tous les niveaux dépliés de même rang.
- **Contrôle de cohérence visible** :
  - si la somme des lignes de niveau 1 diffère de plus de 0,01 JH du total de la sélection, une ligne d'alerte s'affiche en tête du tableau : « Écart de cohérence : somme des lignes (X JH) ≠ total (Y JH). » ;
  - il en va de même pour la somme des activités d'un regroupement et pour celle des collaborateurs d'une activité, sous le niveau concerné ;
  - plus aucun `console.error`.
- **Sélection vide** : « Aucune donnée pour cette sélection. »

### 7. Colonnes d'affichage calculées en Python
SRV-007 ajoute aux données embarquées, dans les deux versions, des colonnes dérivées des colonnes de la table de faits. Ce n'est pas une nouvelle règle de classement :
- **`regroupement_departement`** : le `parent` si la ligne a une CDV ; sinon son `groupe_activite` ; sinon `Non classé` ;
- **`ordre_regroupement`** et **`ordre_parent`** : rangs d'affichage du niveau 1 du tableau et des barres de la section 4.

Le JS ne reconstruit aucune de ces valeurs.

### 8. Classement des collaborateurs (version nominative seulement)
- **Lignes** : une ligne par `id_collaborateur` présent dans la sélection (mois et pôle), prestataires compris.
- **Colonnes** : Collaborateur, JH interne, JH AT, Total JH, et une barre de répartition interne/AT proportionnelle au plus grand total.
- **Nom affiché** : un collaborateur dont l'`id_collaborateur` porte plusieurs `nom` est affiché, ici comme au niveau 3 du tableau, sous le `nom` de sa saisie la plus récente, c'est-à-dire de sa ligne de plus grand `annee_mois` dans toute la table.
- **Tri** : par Total JH décroissant.
- **Clic** : les lignes ne sont pas cliquables tant que la Vue Collaborateur n'est pas livrée.
- **Version publique** : la section est absente du HTML public, et ses données aussi.

## Critères d'acceptation
Les critères de rendu se vérifient sur les fonctions de préparation de la vue (modèle de vue) sous `node --test`, à partir d'une table synthétique ; les règles de navigation d'[ECR-002](../ecrans/ECR-002-vue-departement.md) se vérifient contre le faux DOM minimal d'[ADR-0005](../decisions/0005-test-de-l-affichage-par-faux-dom.md) ([SPEC-0003](0003-squelette-du-site-et-livrables-html.md), section 11).

### Filtres
- **CA-1** : Sur une table dont les `annee_mois` sont `2026-11`, `2026-12` et `2027-01`, le filtre Période propose, dans cet ordre, « Tous les mois (cumulé) », « Novembre 2026 », « Décembre 2026 », « Janvier 2027 ».
- **CA-2** : Une table qui contient `2026-01` et `2027-01` donne deux options de période distinctes, et le choix de « Janvier 2027 » n'additionne aucune saisie de `2026-01`.
- **CA-3** : Avec les pôles `A.5.10.0`, `A.5.2.1` et `A.5.0.0`, le filtre Pôle OGUR propose « Tous les pôles OGUR », puis `A.5.0.0`, `A.5.2.1`, `A.5.10.0`.
- **CA-4** : Avec un mois et un pôle choisis, les tuiles, le camembert, le graphique par regroupement, le tableau et le classement ne portent que sur les lignes de ce mois et de ce pôle ; l'évolution mensuelle porte sur tous les mois de ce pôle.
- **CA-5** : Le filtre « CDV numérotées » ne retient, dans le graphique par regroupement et dans le tableau, que les lignes dont `cdv` est non vide, et « Hors CDV » que les autres ; les tuiles et le camembert ne changent pas.

### Tuiles
- **CA-6** : Sur une table synthétique dont les totaux sont connus, les tuiles affichent Total JH, JH interne, JH AT, Part AT, Effectif, Regroupements et Activités / projets égaux aux valeurs attendues, au format de [SPEC-0003](0003-squelette-du-site-et-livrables-html.md) (CA-39).
- **CA-7** : Deux lignes de même `id_collaborateur` et de `nom` différents comptent pour un seul collaborateur dans la tuile Effectif.
- **CA-8** : En version publique, la tuile Effectif est égale à l'effectif précalculé pour la combinaison (mois, pôle) choisie.

### Graphiques
- **CA-9** : Le camembert a une part par groupe d'activité de total non nul, dans l'ordre de la table de [SPEC-0001](0001-lecture-des-sources-et-table-de-faits.md), puis « Non classé » ; la somme des parts est égale au Total JH de la sélection.
- **CA-10** : L'étiquette d'une part qui représente moins de 3 % du total est masquée ; celle d'une part de 3 % ou plus est affichée.
- **CA-11** : La couleur d'un groupe d'activité est la même que ce groupe soit seul dans la sélection ou accompagné de tous les autres ; il en va de même pour la couleur d'une CDV, indexée sur son numéro.
- **CA-12** : Le graphique par regroupement a une barre par `parent` de total non nul, dans l'ordre de `ordre_parent` ; les Parents de CDV 2 et 10 apparaissent dans l'ordre 2 puis 10.
- **CA-13** : L'évolution mensuelle a une barre par `annee_mois` de la table, dans l'ordre chronologique ; les totaux au sommet des piles sont affichés avec 12 barres et masqués avec 13.

### Tableau « Détail par regroupement (Parent) »
- **CA-14** : `regroupement_departement` vaut `9 - Architecture transverse` pour une ligne de ce `parent` (CDV 9), `PIN` pour une ligne de `parent` `PIN-1 Instance`, et `Non classé` pour une ligne de `parent` `RAF Exemple`.
- **CA-15** : Les Parents `PIN-1 Instance` et `PIN-2 Run` forment une seule ligne de niveau 1, `PIN`, dont les JH sont leurs sommes ; deux Parents de CDV 3 et 7 forment deux lignes distinctes.
- **CA-16** : Les lignes de niveau 1 sont dans l'ordre : CDV par numéro croissant, groupes dans l'ordre de la table, « Non classé » en dernier ; une ligne de total nul n'apparaît pas, une ligne de total négatif apparaît.
- **CA-17** : La colonne Projets distincts d'une ligne de niveau 1 compte les `cle_projet` non vides distinctes : `P26-104 Lot 1` et `P26-104 Lot 2` comptent pour un projet.
- **CA-18** : Déplier la ligne `PIN` affiche une seule liste d'activités, issue de `PIN-1 Instance` et `PIN-2 Run`, sans niveau intermédiaire par Parent, triée par Total JH décroissant.
- **CA-19** : En cumul, le tableau a une colonne par `annee_mois` de la table ; avec un mois choisi, il n'a que la colonne de ce mois.
- **CA-20** : En version nominative, déplier une activité affiche ses collaborateurs de total non nul, avec leur part de l'activité, triés par Total JH décroissant ; en version publique, une activité ne se déplie pas et sa colonne Effectif affiche « — ».
- **CA-21** : Quand le moteur, remplacé par un double qui fausse un total, rend une somme de lignes de niveau 1 différente de plus de 0,01 JH du total de la sélection, le tableau contient la ligne « Écart de cohérence : somme des lignes (X JH) ≠ total (Y JH). » avec les deux valeurs ; sur des données cohérentes, il n'en contient aucune.
- **CA-22** : Une ligne dépliée le reste après un changement de mois si elle existe encore avec le nouveau filtre.
- **CA-23** : Une sélection sans ligne affiche « Aucune donnée pour cette sélection. » dans le tableau, et des tuiles à 0.

### Classement et version publique
- **CA-24** : En version nominative, le classement a une ligne par `id_collaborateur` de la sélection, prestataires compris, triée par Total JH décroissant.
- **CA-25** : La page publique ne contient ni la section du classement, ni le niveau collaborateur du tableau, ni aucune donnée qui les alimente.
- **CA-26** : Le clic sur une barre du graphique par regroupement désigne la ligne de niveau 1 de même `regroupement_departement` ; si cette ligne est absente avec les filtres actifs, le message « Cette ligne n'est pas visible avec les filtres actuels. » est rendu.

### Règles complémentaires
- **CA-27** : Un collaborateur dont la seule ligne de la sélection vaut 0 JH interne et 0 JH AT compte dans la tuile Effectif.
- **CA-28** : Avec deux regroupements de 30 et 70 JH, la colonne Part du niveau 1 affiche `30 %` et `70 %` ; dans le regroupement de 70 JH, une activité de 14 JH affiche `20 %` ; dans cette activité, un collaborateur de 7 JH affiche `50 %`.
- **CA-29** : La colonne Nature d'une activité affiche sa `categorie` ; la colonne Objet de coût affiche l'`objet_cout` d'une activité qui n'en a qu'un dans la sélection, et « plusieurs » pour une activité qui en a deux distincts.
- **CA-30** : Un `id_collaborateur` saisi sous le `nom` `Exemple, Alice` en `2026-09` et `EXEMPLE Alice` en `2026-10` est affiché `EXEMPLE Alice` dans le classement et au niveau 3 du tableau, y compris quand le filtre Période vaut « Septembre 2026 ».

### Version publique et seuil mensuel des petits pôles
- **CA-31** (M-15) : En version publique, quand le filtre Pôle OGUR vaut `Autres pôles`, la tuile Effectif affiche « — », pour « Tous les mois (cumulé) » comme pour un mois isolé.
- **CA-32** (M-15) : En version publique, sur une table publique où le pôle `A.5.2.1` n'est publié qu'en `2026-08` et où `Autres pôles` est publié au moins un mois, le filtre Pôle OGUR propose `A.5.2.1`, puis `Autres pôles` en dernière option ; avec `A.5.2.1` et « Septembre 2026 » choisis, la sélection est vide (« Aucune donnée pour cette sélection. », tuiles à 0).
- **CA-33** (M-15) : En version publique, sur une table publique où `Autres pôles` est publié en `2026-08` et où, en `2026-09`, mois publié, les lignes d'un collaborateur seul dans un petit pôle portent le libellé public vide ([SPEC-0003](0003-squelette-du-site-et-livrables-html.md), CA-57) : le filtre Pôle OGUR ne propose aucune option vide ; avec `Autres pôles` et « Septembre 2026 » choisis, la sélection est vide (« Aucune donnée pour cette sélection. », tuile Effectif à « — », autres tuiles à 0) ; avec « Tous les pôles OGUR » et « Septembre 2026 », la tuile Total JH inclut les JH de ce collaborateur.
- **CA-34** (M-15) : En version publique, sur une table dont les mois disponibles sont `2026-07` à `2026-10` et où `A.5.2.1` n'est publié qu'en `2026-08` et `2026-09`, choisir « Tous les mois (cumulé) » et `A.5.2.1` affiche sous les filtres « Cumul limité aux mois publiés pour ce pôle (Août 2026 à Septembre 2026) » ; un pôle publié seulement en `2026-07` et `2026-09` donne « Cumul limité aux mois publiés pour ce pôle (2 mois sur 4) ».
- **CA-35** (M-15) : Sur la même table, la mention de cumul partiel est absente avec « Tous les pôles OGUR », avec un mois isolé, avec un pôle publié sur les quatre mois, et dans la version nominative quel que soit le pôle choisi.

### Révision du 2026-11-13
- **CA-36** : Dans un regroupement, une activité dont le total (JH interne + JH AT) est nul dans la sélection n'apparaît pas au niveau 2, même si ses lignes ont des JH non nuls qui se compensent ; une activité de total négatif apparaît.
- **CA-37** (M-15) : En version publique, sur une table publique dont les lignes portent `2026-07` et `2026-08`, la table de faits comptant aussi `2026-09`, mois non publié : le filtre Période propose « Tous les mois (cumulé) », « Juillet 2026 », « Août 2026 », sans « Septembre 2026 » ; en cumul, l'indication est « Chiffres cumulés sur les 2 mois disponibles. », l'évolution mensuelle a deux barres et le tableau deux colonnes de mois.

### Révision du 2026-11-24
- **CA-38** : Les boutons Regroupements de la Vue Département ont pour textes, dans l'ordre, « Tous », « CDV numérotées », « Hors CDV » ; aucun ne contient `1-9`.

## Cas limites et erreurs
- **JH négatifs** : ils entrent dans les sommes. Un regroupement de total négatif s'affiche, car seul un total nul est omis.
- **Une activité sous deux Parents d'un même groupe** : une seule ligne au niveau 2, qui somme les deux.
- **Une activité sous deux Parents de CDV différentes** : une ligne sous chacune des deux CDV.
- **Libellés hostiles** : ils s'affichent comme du texte ([SPEC-0003](0003-squelette-du-site-et-livrables-html.md), CA-21 et CA-22).

## Écrans
| Écran | Changement |
|---|---|
| [ECR-002](../ecrans/ECR-002-vue-departement.md) — Vue Département | créé ; révision du 2026-11-13 : activités de total nul omises au niveau 2, mois non publiés absents du filtre Période public ; révision du 2026-11-23 : ECR-002 RN-5 précisée (sens du premier clic, en-têtes triables du niveau 3), « CDV (1-9) » CDV 10 comprise ; révision du 2026-11-24 : option renommée « CDV numérotées » |
| [ECR-001](../ecrans/ECR-001-coquille-du-site.md) — Coquille du site | inchangé : la Vue Département est l'entrée de navigation et la vue initiale déjà prévues ([ECR-001](../ecrans/ECR-001-coquille-du-site.md) RN-1) |

## Services
| Service | Changement |
|---|---|
| SRV-007 — Préparer les données embarquées | modifié : colonnes d'affichage `regroupement_departement`, `ordre_regroupement`, `ordre_parent` (section 7) |
| SRV-011 — Agréger la table (moteur JS) | utilisé, inchangé |

## Impacts
- **Sécurité** : la version publique suit la composition agrégée d'[ADR-0004](../decisions/0004-version-publique-agregee.md) ([SPEC-0003](0003-squelette-du-site-et-livrables-html.md), section 4) : tuile Effectif tirée des effectifs précalculés, et à « — » pour `Autres pôles` ; colonne Effectif des activités à « — » ; aucun niveau collaborateur, aucun classement. Seuil des petits pôles appliqué mois par mois, `Autres pôles` compris, avec mention du cumul partiel (M-15 : CA-31 à CA-35) ; mois non publiés absents des filtres et des graphiques ([ADR-0006](../decisions/0006-mois-non-publies-et-portee-du-scan.md), M-15 : CA-37).
- **Différences assumées avec l'ancien outil** :
  - les mois portent leur année ;
  - les projets distincts se comptent sur `cle_projet` ([SPEC-0001](0001-lecture-des-sources-et-table-de-faits.md), règle 6) et non sur le libellé d'activité ;
  - le contrôle de cohérence s'affiche dans la page ;
  - la clé de regroupement est calculée en Python ;
  - la colonne du niveau 1 qui comptait les projets s'intitule « Projets distincts », et non plus « Effectif » ;
  - la Nature d'une activité est sa `categorie`, et non plus « Projet » ou « Hors projet » ;
  - l'objet de coût d'une activité qui en a plusieurs est « plusieurs », et non plus celui de sa première ligne ;
  - la colonne Part est remplie à tous les niveaux ;
  - seules les lignes de total nul sont omises, à chaque niveau du tableau, les totaux négatifs restent affichés ;
  - l'ordre des Parents hors CDV est documenté (ordre des groupes, puis alphabétique).

## Questions ouvertes
Aucune.

## Historique des révisions
| Date | Changement |
|---|---|
| 2026-11-24 | Option « CDV (1-9) » renommée « CDV numérotées », décision de l'utilisateur commune aux vues Département, CDV et Prestataire (section 1, CA-5 reformulé, CA-38). |
| 2026-11-23 | Révision groupée : sens du premier clic de tri précisé (texte croissant, nombres décroissants, inversion sur la colonne en cours, départage par libellé) ; en-têtes triables du niveau 3 (JH interne, JH AT, Total JH) ; option « CDV (1-9) » : CDV numérotées au-delà de 9 comprises ; note sur les points hors périmètre livrés depuis par [SPEC-0008](0008-vue-collaborateur.md) et [SPEC-0010](0010-exports-image-et-excel-dans-le-navigateur.md) ; liste `adr` du front matter sur une ligne. Aucun critère reformulé. |
