---
id: SPEC-0008
titre: Vue Collaborateur
statut: implémentée
date: 2026-11-17
adr:
  - ADR-0002
  - ADR-0003
  - ADR-0004
  - ADR-0005
capacite: restitution-des-indicateurs
---

## Problème
Le classement de la Vue Département ([SPEC-0004](0004-vue-departement.md), section 8) donne le total de chaque personne, mais pas la répartition de ses JH : sur quels regroupements, quelles activités, quels mois, et quelle part sur des projets. L'ancien outil avait pour cela une Vue Collaborateur, avec une fiche par personne. Cette fiche avait plusieurs défauts :
- elle identifiait la personne par son nom : deux homonymes étaient confondus, et un changement de nom coupait la fiche en deux ;
- ses trois catégories exclusives (projets, activités projets terminés, autres activités) étaient recalculées en JS à partir d'un libellé de groupe ;
- son contrôle de partition n'écrivait que dans la console ;
- ses mois n'avaient pas d'année.

[SPEC-0004](0004-vue-departement.md) a laissé les lignes du classement non cliquables en attendant cette vue. Cette spec ajoute la Vue Collaborateur à la version nominative et rend le classement cliquable.

## Objectifs
- La fiche d'un collaborateur de l'ancien outil est reprise, dans la version nominative seulement. Elle comprend :
  - les tuiles ;
  - trois tuiles de catégorie exclusives et cliquables ;
  - la répartition entre ces trois catégories ;
  - l'évolution mensuelle et la répartition par regroupement (Parent) ;
  - le détail par regroupement, puis par activité, avec le détail mensuel.
- Un collaborateur est identifié par son `id_collaborateur`, sous le nom affiché de [SPEC-0004](0004-vue-departement.md), section 8.
- Le rang d'affichage des catégories est calculé en Python : le JS ne connaît aucun libellé de catégorie.
- Les écarts de cohérence s'affichent dans la page.
- La version publique n'a ni l'entrée de navigation, ni aucun élément de la vue, ni aucune donnée nouvelle : son bloc de données est inchangé. Le code d'affichage de la vue, commun aux deux pages, y est présent mais jamais exécuté.

## Hors périmètre
- **Exports** (image, Excel, export individuel) : [ADR-0007](../decisions/0007-exports.md).
- **Niveaux « Tous les pôles » et « Pôle » de l'ancienne vue**, avec leur fil d'Ariane et leur sélecteur « Accès direct » : non repris. Le classement de la Vue Département, filtré par pôle, donne déjà la liste des collaborateurs d'un pôle et leurs JH. Ces niveaux pourront faire l'objet d'une spec ultérieure.
- **Ouverture de la fiche depuis les dépliages de collaborateurs** des vues Département (niveau 3), CDV et Projet : non reprise. Seul le classement de la Vue Département ouvre la fiche, comme dans l'ancien outil (section 8, CA-28).
- **Vue Prestataire**, ouverture de la fiche depuis cette vue et bouton de retour : [SPEC-0009](0009-vue-prestataire.md).
- **Comparaison de collaborateurs entre eux** : la vue montre une personne à la fois.

## Comportement attendu
L'écran est décrit par [ECR-006](../ecrans/ECR-006-vue-collaborateur.md). Les règles ci-dessous dépendent des données. Ce qui est commun avec les vues déjà spécifiées n'est pas réécrit ici : formats, libellés de mois, palettes, couleur d'un `parent`, règle « plusieurs », contrôle de cohérence visible. Ces règles suivent [SPEC-0003](0003-squelette-du-site-et-livrables-html.md), [SPEC-0004](0004-vue-departement.md), [SPEC-0005](0005-vue-cdv.md) et [SPEC-0006](0006-vue-projet.md). La vue utilise les colonnes `est_projet` et `libelle_projet` de [SPEC-0006](0006-vue-projet.md) : elle se livre après elle, ou avec elle.

### 1. Version nominative seulement
- **Navigation** : la page nominative gagne une cinquième entrée, « Vue Collaborateur », après « Vue OBC ». La vue initiale reste la Vue Département.
- **Page publique** :
  - pas d'entrée de navigation ;
  - la vue n'est jamais construite ;
  - aucun élément de la vue n'existe dans le document ;
  - aucune donnée n'est ajoutée au bloc de données public.

  Le code d'affichage est unique et commun aux deux pages ([ADR-0003](../decisions/0003-livrable-fichier-html-unique.md)). La page publique contient donc le code de la vue, mais ne l'exécute jamais. C'est déjà le cas du classement de la Vue Département. Ce code ne porte aucune donnée ; le scan anti-fuite y cherche toujours les noms complets et les identifiants ([ADR-0006](../decisions/0006-mois-non-publies-et-portee-du-scan.md)). Cette section précise la règle durable « Rien de nominatif dans la version publique » de la capacité [Restitution des indicateurs](../capacites/restitution-des-indicateurs.md) : une vue nominative n'a, dans la page publique, ni entrée de navigation, ni élément construit, ni donnée. Retirer son code de la page publique demanderait un ADR sur l'assemblage.

### 2. Choix du collaborateur
- **Liste « Collaborateur »** :
  - une option initiale, « — Choisir un collaborateur — » ;
  - puis une option par `id_collaborateur` présent dans la table, prestataires compris, quelle que soit la période choisie ;
  - libellé : le nom affiché ([SPEC-0004](0004-vue-departement.md), section 8), c'est-à-dire le `nom` de la saisie la plus récente du collaborateur ;
  - ordre : alphabétique sur le nom affiché, avec la comparaison de texte des autres listes du site.
- **Homonymes** : quand deux `id_collaborateur` ont le même nom affiché, leurs libellés sont suivis de l'identifiant entre parenthèses, « Dupont, Jean (abc0001) ». L'identifiant est le seul suffixe sûrement distinct, et il est déjà dans la page nominative. Les autres libellés n'ont pas de suffixe.
- **Recherche** : la liste est une liste de choix native ; on y saute à un nom en tapant ses premières lettres. La vue n'a pas de champ de recherche : le nombre de collaborateurs (quelques dizaines) ne le justifie pas (CA-29).
- **Aucun collaborateur choisi** (état initial, ou option initiale choisie de nouveau) :
  - la vue n'affiche que les filtres et le message « Choisissez un collaborateur dans la liste. » ;
  - ni tuile, ni graphique, ni détail.
- **Sélection** : les lignes de la table dont l'`id_collaborateur` est celui du collaborateur choisi et dont l'`annee_mois` est dans la période choisie.

### 3. Filtres
- **Période** : mêmes options et même ordre que la Vue Département ([SPEC-0004](0004-vue-departement.md), section 1), c'est-à-dire tous les mois de la table, et pas seulement ceux du collaborateur. Valeur initiale : « Tous les mois (cumulé) ».
- **Ni pôle, ni regroupements** : la vue ne filtre ni par pôle OGUR ni par CDV (CA-29). Un filtre pôle couperait la fiche d'un collaborateur qui a changé de pôle, et le détail par regroupement montre déjà la part CDV.
- **Portée** : la période s'applique à tous les éléments, sauf à l'évolution mensuelle, qui montre toujours tous les mois.
- **Indication sous les filtres** :
  - en cumul : « Chiffres cumulés sur les N mois disponibles. » ;
  - pour un mois isolé : « Chiffres du mois sélectionné uniquement (l'évolution mensuelle d'un collaborateur reste sur toute la période). ».
- **Indépendance** : le collaborateur choisi et la période appartiennent à la Vue Collaborateur. Les changer ne modifie aucune autre vue. Ils ne sont modifiés de l'extérieur que par l'ouverture d'une fiche depuis une autre vue (section 8). Quand on revient sur la vue, elle retrouve son état ([ECR-001](../ecrans/ECR-001-coquille-du-site.md) RN-2).

### 4. Tuiles
Les tuiles suivent cet ordre :
- **Total JH**, **JH interne**, **JH AT (externe)** et **Part AT** : sommes de la sélection, mêmes formats que la Vue Département.
- **Trois tuiles de catégorie**, cliquables, dans l'ordre de `rang_categorie` (section 9).
  - **Libellé** : la valeur de `categorie` de leurs lignes, soit « Projets », « Activités projets terminés » et « Autres activités ». La tuile, le panneau et la part du camembert portent ainsi le même libellé, et le JS n'en connaît aucun. Le « Nombre de projets » de l'ancien outil n'est pas repris.
  - **Valeur** : « N • X JH ». X est le Total JH des lignes de la sélection de cette catégorie. N vaut :
    - pour la catégorie dont les lignes ont `est_projet` vrai : le nombre de `cle_projet` distinctes ;
    - pour les deux autres : le nombre d'`activite` distinctes.

    Les lignes à 0 JH comptent dans N.
  - **Catégorie sans ligne** dans la sélection : la tuile reste affichée et cliquable, avec « 0 • 0,0 JH ».

### 5. Panneaux des tuiles de catégorie
- **Ouverture** :
  - cliquer une tuile de catégorie ouvre son panneau sous les tuiles, intitulé comme la tuile ;
  - un second clic le ferme ;
  - les trois panneaux sont indépendants, et tous sont fermés à l'état initial (même comportement que [SPEC-0006](0006-vue-projet.md), section 4).
- **Panneau de la catégorie projets** : une ligne par `cle_projet` comptée dans la tuile.
  - Colonnes : Code (`code_projet`), Projet (`libelle_projet`), Total JH, puis une colonne par mois affiché. En cumul, ce sont tous les `annee_mois` de la table ; avec un mois choisi, ce seul mois. Une cellule sans JH affiche « – ».
  - Groupement par Rattachement, selon la règle de [SPEC-0006](0006-vue-projet.md), section 4 :
    - rattachement : « CDV <n> », le `parent`, ou « plusieurs » ;
    - un en-tête de groupe à la couleur du `parent` ;
    - groupes dans l'ordre de `ordre_parent`, « plusieurs » en dernier sur fond neutre.
  - Dans un groupe : tri par Total JH décroissant, puis par `cle_projet`.
- **Panneaux des deux autres catégories** : une ligne par `activite` comptée dans la tuile.
  - Colonnes : Activité (`activite`), Regroupement (même règle que le Rattachement), Total JH, colonnes de mois.
  - Tri par Total JH décroissant, puis par `activite`.
- **Lignes** : aucune ligne de panneau ne se déplie.
- **Contrôle de cohérence visible** : quand la somme des Total JH des lignes d'un panneau diffère de plus de 0,01 JH du X de sa tuile, le panneau affiche en tête « Écart de cohérence : somme des lignes (X JH) ≠ total (Y JH). ».
- **Panneau sans ligne** : « Aucune ligne. ».

### 6. Graphiques
- **Évolution mensuelle** :
  - barres verticales empilées JH interne / JH AT, une par `annee_mois` de la table, dans l'ordre chronologique ;
  - lignes du collaborateur choisi, sur tous les mois, quelle que soit la période ;
  - total au sommet de chaque pile, masqué au-delà de 12 barres ([SPEC-0004](0004-vue-departement.md), section 5).
- **Répartition par regroupement (Parent)** :
  - barres horizontales empilées JH interne / JH AT, une par `parent` de total non nul dans la sélection ;
  - ordre de `ordre_parent` ;
  - les barres ne sont pas cliquables.
- **Répartition Projets / Activités projets terminés / Autres activités** (camembert) :
  - **parts** : une par catégorie, dans l'ordre de `rang_categorie`, valeur en Total JH de la sélection ; seules les parts strictement positives sont dessinées ;
  - **couleurs**, reprises de l'ancienne charte et indexées sur `rang_categorie` : rang 1 rose vif (`--rose-vif`), rang 2 taupe (`--taupe`), rang 3 bleu acier (`--bleu-acier`) ;
  - **étiquettes** : valeur et pourcentage, masqués sous 3 % du total, comme le camembert de la Vue Département ([SPEC-0004](0004-vue-departement.md), section 3) ;
  - **composant partagé** : ce camembert sert aussi à la Vue Prestataire ([SPEC-0009](0009-vue-prestataire.md)).
- **Légendes** : cliquer une entrée masque ou réaffiche la série ou la part dans ce graphique.

### 7. Détail par regroupement
- **Niveau 1, bloc** : un bloc par `parent` de total non nul dans la sélection, dans l'ordre de `ordre_parent`.
  - En-tête : le `parent`, puis « X JH (Y int. / Z AT) », c'est-à-dire le Total JH, le JH interne et le JH AT du bloc.
  - Couleur de l'en-tête : celle de la Vue CDV ([SPEC-0005](0005-vue-cdv.md), section 7).
  - Tous les blocs sont repliés à l'état initial ; un clic sur l'en-tête déplie ou replie le bloc.
- **Niveau 2, activité** : une ligne par `activite` du bloc de total non nul.
  - Colonnes : Activité (`activite`), Objet de coût (règle « plusieurs » de [SPEC-0004](0004-vue-departement.md), section 6), JH interne, JH AT, Total JH, colonnes de mois (même règle qu'en section 5).
  - Tri par Total JH décroissant. Les en-têtes ne sont pas triables.
- **Contrôle de cohérence visible** : le message « Écart de cohérence : … » s'affiche quand l'écart dépasse 0,01 JH :
  - en tête du détail, si la somme des blocs diffère du Total JH de la sélection ;
  - sous un bloc, si la somme de ses activités diffère du total du bloc.
- **Conservation** : les panneaux ouverts et les blocs dépliés le restent après un changement de période ou de collaborateur, tant qu'ils existent encore.
- **Sélection vide** : « Aucune donnée pour cette sélection. ». C'est le cas d'un collaborateur sans ligne dans le mois choisi. L'évolution mensuelle reste alors affichée.

### 8. Ouverture de la fiche depuis la Vue Département
Cette section fait évoluer la règle « Clic » du classement de [SPEC-0004](0004-vue-departement.md) (section 8), qui attendait la livraison de cette vue. Hors de sa liste de choix et de la Vue Prestataire ([SPEC-0009](0009-vue-prestataire.md)), le classement est le seul accès à la fiche : les lignes de collaborateur des dépliages des vues Département (niveau 3), CDV et Projet n'ouvrent pas la fiche (CA-28).
- **Lignes cliquables** : en version nominative, chaque ligne du classement des collaborateurs est cliquable.
- **Effet du clic** :
  - la coquille affiche la Vue Collaborateur, dont l'entrée devient l'entrée active ([ECR-001](../ecrans/ECR-001-coquille-du-site.md) RN-6) ;
  - le collaborateur choisi devient celui de la ligne, désigné par son `id_collaborateur` ;
  - la période de la Vue Collaborateur prend la valeur de celle de la Vue Département, pour que les JH de la fiche soient ceux de la ligne cliquée ;
  - le reste de l'état de la Vue Collaborateur (panneaux, blocs) suit la règle de conservation de la section 7.
- **Fiche identique** : la fiche ouverte ainsi est celle qu'on obtient en choisissant le même collaborateur dans la liste, avec la même période. Elle porte sur toutes ses lignes, tous pôles confondus : le filtre pôle de la Vue Département ne s'applique pas à la fiche.

### 9. Colonne d'affichage calculée en Python
SRV-007 ajoute la colonne **`rang_categorie`** aux données embarquées de la **version nominative seulement**, puisque seules les vues nominatives s'en servent ; le bloc public reste identique (CA-3). C'est un rang d'affichage, pas une nouvelle règle de classement :
- `1` pour la catégorie `Projets` ;
- `2` pour `Activités projets terminés` ;
- `3` pour `Autres activités`.

Ce sont les catégories exclusives de [SPEC-0001](0001-lecture-des-sources-et-table-de-faits.md), règle 10, dans l'ordre d'affichage de l'ancien outil. Le JS ne connaît les rangs 1 à 3 que comme constantes d'affichage (couleurs) ; les libellés viennent de `categorie`.

SRV-007 ajoute aussi au bloc de la **version nominative seulement** la liste **`categories`** : les trois catégories, dans l'ordre de leur rang, chacune avec son `rang` et son `libelle`. Elle donne le libellé d'une tuile de catégorie qui n'a aucune ligne dans la sélection (CA-13), que le JS ne pourrait pas lire dans `categorie` ; quand la sélection a des lignes de la catégorie, le libellé lu dans `categorie` prime. Le décodage rend une liste vide quand la clé est absente.

Les autres valeurs utilisées existent déjà : `id_collaborateur`, `nom`, `categorie`, `est_projet`, `cle_projet`, `code_projet`, `libelle_projet`, `activite`, `objet_cout`, `parent`, `cdv`, `groupe_activite` et `ordre_parent`. Le nom affiché suit la règle de [SPEC-0004](0004-vue-departement.md), section 8, déjà appliquée par le code d'affichage au classement.

## Critères d'acceptation
Les critères de rendu se vérifient sous `node --test` sur les fonctions de préparation de la vue, à partir d'une table synthétique. Les règles de navigation d'[ECR-006](../ecrans/ECR-006-vue-collaborateur.md) se vérifient contre le faux DOM d'[ADR-0005](../decisions/0005-test-de-l-affichage-par-faux-dom.md). La colonne `rang_categorie` et le bloc public se vérifient sous pytest.

### Navigation et version publique
- **CA-1** : La navigation de la page nominative contient « Vue Département », « Vue CDV », « Vue Projet », « Vue OBC » puis « Vue Collaborateur », dans cet ordre. À l'ouverture, la vue affichée reste la Vue Département.
- **CA-2** (M-15) : Dans la page publique, après le démarrage et un clic sur chaque entrée de navigation :
  - la navigation contient exactement « Vue Département », « Vue CDV », « Vue Projet » et « Vue OBC » ;
  - le faux DOM ne contient aucun élément de la Vue Collaborateur ;
  - la fonction qui construit la vue, remplacée par un double, n'a jamais été appelée.
- **CA-3** (M-15) : Le bloc de données de la page publique ne contient pas la colonne `rang_categorie`. Ses clés et les colonnes de sa table sont exactement celles qu'il avait avant cette spec ; le test fige cette liste. Le bloc de la page nominative contient `rang_categorie`.

### Choix du collaborateur
- **CA-4** : Sur une table où l'`id_collaborateur` `a1` est saisi sous le `nom` `Exemple, Alice` en `2026-09` puis `EXEMPLE Alice` en `2026-10`, et où figurent aussi `Martin, Paul` et `Prestataire, xyz_at_0001` :
  - la liste propose « — Choisir un collaborateur — », puis une seule option pour `a1`, « EXEMPLE Alice », et une option pour chacun des deux autres, dans l'ordre alphabétique des noms affichés ;
  - la liste est la même quelle que soit la période choisie.
- **CA-5** : Deux `id_collaborateur` `b1` et `b2`, de même nom affiché `Dupont, Jean`, ont dans la liste les options « Dupont, Jean (b1) » et « Dupont, Jean (b2) ». Le libellé d'un collaborateur sans homonyme n'a pas de suffixe.
- **CA-6** : À la première ouverture de la vue :
  - aucun collaborateur n'est choisi, et la vue affiche « Choisissez un collaborateur dans la liste. », sans tuile, graphique ni détail ;
  - la période vaut « Tous les mois (cumulé) ».

  Choisir un collaborateur puis l'option initiale ramène à cet état.
- **CA-29** : La vue a exactement deux filtres : la liste Collaborateur, élément `select` natif, et la Période. Elle n'a ni filtre Pôle OGUR, ni filtre Regroupements, ni élément `input`.

### Filtres
- **CA-7** : Sur les tables de [SPEC-0004](0004-vue-departement.md) CA-1 et CA-2, le filtre Période de la Vue Collaborateur propose les mêmes options, dans le même ordre, que celui de la Vue Département.
- **CA-8** : Avec un collaborateur et « Septembre 2026 » choisis :
  - les tuiles, les panneaux, la répartition par regroupement, le camembert et le détail ne portent que sur ses lignes de ce mois ;
  - l'évolution mensuelle porte sur ses lignes de tous les mois ;
  - aucune ligne d'un autre `id_collaborateur` n'entre dans un élément de la vue.
- **CA-9** : L'indication sous les filtres est « Chiffres cumulés sur les 3 mois disponibles. » en cumul sur une table de trois mois. Avec un mois choisi, elle est « Chiffres du mois sélectionné uniquement (l'évolution mensuelle d'un collaborateur reste sur toute la période). ».
- **CA-10** : Faire dans la Vue Collaborateur les actions suivantes : choisir un collaborateur, choisir « Septembre 2026 », ouvrir un panneau, déplier un bloc. Puis passer à la Vue Département et revenir. On retrouve ce collaborateur, cette période, ce panneau ouvert et ce bloc déplié. Les filtres et le contenu de la Vue Département n'ont pas changé.

### Tuiles
- **CA-11** : Sur une sélection dont les totaux sont connus, les tuiles Total JH, JH interne, JH AT (externe) et Part AT sont égales aux valeurs attendues, au format de [SPEC-0003](0003-squelette-du-site-et-livrables-html.md).
- **CA-12** : Sur une sélection qui comprend :
  - des lignes `P26-104 Lot 1` (10 JH) et `P26-104 Lot 2` (20 JH), de catégorie `Projets` ;
  - une ligne de catégorie `Activités projets terminés` dont l'activité commence par `P21-138` (5 JH) ;
  - deux lignes de catégorie `Autres activités`, d'activités distinctes (4 JH et 0 JH) ;

  les tuiles de catégorie sont, dans cet ordre : « Projets » « 1 • 30,0 JH », « Activités projets terminés » « 1 • 5,0 JH », « Autres activités » « 2 • 4,0 JH ». La somme de leurs JH est égale à la tuile Total JH.
- **CA-13** : Pour un collaborateur sans aucune ligne de catégorie `Activités projets terminés` dans la sélection, la tuile correspondante affiche « 0 • 0,0 JH ». Un clic l'ouvre, et le panneau affiche « Aucune ligne. ».

### Panneaux
- **CA-14** :
  - un clic sur une tuile de catégorie ouvre son panneau sous les tuiles, et un second clic le ferme ;
  - les trois panneaux peuvent être ouverts en même temps ;
  - aucune ligne de panneau ne se déplie.
- **CA-15** : Le panneau de la catégorie projets d'un collaborateur saisi sur `P26-104` sous le Parent de CDV 3 et sur `P26-210` sous les Parents de CDV 2 et de CDV 5 contient :
  - un groupe « CDV 3 » contenant `P26-104`, à la couleur `var(--cdv-3)`, puis un groupe « plusieurs » contenant `P26-210`, sur fond neutre ;
  - pour chaque ligne : Code, Projet (`libelle_projet`), Total JH et une colonne par `annee_mois` de la table en cumul, ou la seule colonne du mois choisi.
- **CA-16** : Une activité de catégorie `Autres activités` saisie sous deux Parents a, dans son panneau, une seule ligne, de Regroupement « plusieurs ». Le panneau est trié par Total JH décroissant, et la somme de ses lignes est égale au X de la tuile.
- **CA-17** : Quand le moteur, remplacé par un double qui fausse un total, rend l'une des sommes suivantes différente de plus de 0,01 JH de son total attendu, la vue contient, au niveau concerné, « Écart de cohérence : somme des lignes (X JH) ≠ total (Y JH). » :
  - les lignes d'un panneau, face au X de sa tuile ;
  - les blocs du détail, face au Total JH de la sélection ;
  - les activités d'un bloc, face au total du bloc.

  Sur des données cohérentes, la vue n'en contient aucun.

### Graphiques
- **CA-30** : Avec un collaborateur choisi, les titres de la vue sont « Évolution mensuelle », « Répartition par regroupement (Parent) », « Répartition Projets / Activités projets terminés / Autres activités » et « Détail par regroupement (Parent) ».
- **CA-18** : Avec « Septembre 2026 » choisi, sur une table de trois mois, l'évolution mensuelle a trois piles JH interne / JH AT, une par `annee_mois`, faites des seules lignes du collaborateur choisi. Le total au sommet est affiché avec 12 mois et masqué avec 13.
- **CA-19** : La répartition par regroupement a une barre par `parent` de total non nul de la sélection, dans l'ordre de `ordre_parent` ; un Parent de CDV 2 précède un Parent de CDV 10.
- **CA-20** : Sur la sélection de CA-12, le camembert a trois parts, dans l'ordre Projets, Activités projets terminés, Autres activités. Leurs valeurs sont 30, 5 et 4, et leurs couleurs `var(--rose-vif)`, `var(--taupe)` et `var(--bleu-acier)`. Pour un collaborateur sans ligne `Activités projets terminés`, la part correspondante n'est pas dessinée, et les deux autres gardent leurs couleurs.

### Détail par regroupement
- **CA-21** : Le détail a un bloc par `parent` de total non nul de la sélection, dans l'ordre de `ordre_parent`, tous repliés à l'état initial.
  - L'en-tête du bloc d'un Parent de CDV 4 de 12 JH interne et 3 JH AT affiche le `parent` et « 15,0 JH (12,0 int. / 3,0 AT) », sur fond `var(--cdv-4)`.
  - L'en-tête d'un Parent `PIN-1 Instance` est à la couleur du groupe `PIN`.
- **CA-22** : Un bloc déplié a une ligne par `activite` de total non nul, triées par Total JH décroissant, avec Activité, Objet de coût (« plusieurs » pour une activité de deux objets de coût distincts), JH interne, JH AT, Total JH et les colonnes de mois. Une activité de total nul n'y figure pas.
- **CA-23** : Pour un collaborateur choisi sans aucune ligne dans le mois choisi :
  - les tuiles valent 0 et les tuiles de catégorie « 0 • 0,0 JH » ;
  - le détail affiche « Aucune donnée pour cette sélection. » ;
  - le camembert et la répartition par regroupement n'ont aucune part ni barre ;
  - l'évolution mensuelle montre ses mois saisis.

### Ouverture depuis la Vue Département
- **CA-24** : Dans la page nominative, avec « Août 2026 » choisi dans la Vue Département, un clic sur la ligne du classement de l'`id_collaborateur` `a1` :
  - affiche la Vue Collaborateur, dont l'entrée de navigation devient active ;
  - fait choisir `a1` dans la liste et « Août 2026 » dans la période de la vue.
- **CA-25** : La fiche ouverte depuis le classement avec le pôle `A.5.2.1` choisi dans la Vue Département est identique à celle obtenue en choisissant le même collaborateur et la même période dans la liste. Elle comprend ses lignes de tous les pôles.
- **CA-28** : Dans la page nominative, un clic sur une ligne de collaborateur d'un dépliage de la Vue Département (niveau 3), de la Vue CDV ou de la Vue Projet laisse la même vue active, sans changer le collaborateur choisi de la Vue Collaborateur.

### Colonne calculée en Python
- **CA-26** : `rang_categorie` vaut 1 pour une ligne de catégorie `Projets`, 2 pour `Activités projets terminés` et 3 pour `Autres activités`.

### Injection (M-16)
- **CA-27** (M-16) : Avec un `nom` et une `activite` valant `<img src=x onerror=alert(1)>`, l'option de la liste, l'en-tête du détail, la cellule Activité et la ligne du panneau contiennent ce texte tel quel. Le faux DOM ne contient aucun élément `img`.

## Cas limites et erreurs
- **Changement de nom** : un même `id_collaborateur` sous deux `nom` a une seule fiche, sous son nom le plus récent (CA-4).
- **Homonymes** : deux fiches, distinguées par l'identifiant (CA-5).
- **Changement de pôle** : la fiche porte sur toutes les lignes du collaborateur, tous pôles confondus. Elle n'a pas de filtre pôle.
- **JH négatifs** : ils entrent dans les sommes. Un bloc ou une activité de total négatif s'affiche, seul un total nul est omis. Le camembert ne dessine que les parts strictement positives.
- **Collaborateur sans saisie dans le mois choisi** : CA-23.
- **Table vide** : la liste n'a que l'option initiale, et la vue reste dans l'état « aucun collaborateur choisi ».
- **Erreur pendant la construction ou le premier rendu de la vue** : la page entière passe dans l'état « données illisibles » ([ECR-001](../ecrans/ECR-001-coquille-du-site.md) RN-5).
- **Libellés hostiles** : ils s'affichent comme du texte (CA-27).

## Écrans
| Écran | Changement |
|---|---|
| [ECR-006](../ecrans/ECR-006-vue-collaborateur.md) — Vue Collaborateur | créé ; révision du 2026-11-23 : donnée `categories` (libellé d'une tuile sans ligne) |
| [ECR-001](../ecrans/ECR-001-coquille-du-site.md) — Coquille du site | modifié : la navigation de la page nominative gagne une cinquième entrée, « Vue Collaborateur », absente de la page publique (donnée `vues`) ; nouvelle règle ECR-001 RN-6 (ouverture d'une vue depuis une autre vue) |
| [ECR-002](../ecrans/ECR-002-vue-departement.md) — Vue Département | modifié : les lignes du classement ouvrent la fiche du collaborateur, celles du niveau 3 du tableau non ; ECR-002 RN-9 retirée, remplacée par ECR-002 RN-10 |

## Services
| Service | Changement |
|---|---|
| SRV-007 — Préparer les données embarquées | modifié : colonne d'affichage `rang_categorie`, dans la version nominative seulement (section 9, CA-26) ; bloc public inchangé (CA-3) |
| SRV-011 — Agréger la table (moteur JS) | utilisé, inchangé |
| SRV-012 — Décoder les données embarquées | utilisé, inchangé |

## Interfaces et données
- **Table embarquée nominative** : une colonne d'affichage s'ajoute à celles de [SPEC-0004](0004-vue-departement.md) à [SPEC-0006](0006-vue-projet.md), `rang_categorie` (entier de 1 à 3).
- **Bloc nominatif** : la clé `categories` s'ajoute, liste ordonnée de `{ rang, libelle }` (section 9).
- **Table et bloc publics** : inchangés.

## Impacts
- **Sécurité** :
  - la vue n'ajoute aucune donnée : elle présente autrement des lignes déjà embarquées dans la page nominative. La page publique ne change pas (M-15 : CA-2, CA-3) ;
  - les noms sont affichés comme du texte (M-16 : CA-27) ;
  - la fiche rend très facile la lecture du temps passé mois par mois d'une personne, une donnée sensible dans un contexte RH (bien B1). Cette donnée était déjà dans la page nominative, mais sans vue dédiée. La diffusion de la page nominative reste encadrée par M-18 ;
  - aucune menace nouvelle n'est identifiée ici. La section du modèle de menaces reste à écrire par l'agent `security-reviewer`.
- **Charte** : la feuille de style gagne trois variables de série, dérivées des couleurs de marque, pour les catégories : rose vif, taupe et bleu acier. Aucune couleur littérale nouvelle ([SPEC-0003](0003-squelette-du-site-et-livrables-html.md), CA-38).
- **Architecture** : aucun nouveau composant. La coquille gagne une ouverture de vue déclenchée par une autre vue ([ECR-001](../ecrans/ECR-001-coquille-du-site.md) RN-6), sans nouvelle dépendance. Pas d'ADR.
- **Différences assumées avec l'ancien outil** :
  - identité par `id_collaborateur` et non par nom ;
  - mois avec leur année ;
  - catégories lues dans `categorie` et rangées par `rang_categorie`, au lieu d'un test en JS sur le libellé de groupe ;
  - contrôles de cohérence affichés dans la page. Le contrôle de partition des trois catégories, qui ne peut échouer que par une erreur de programmation, devient un test (CA-12) ; il est déjà bloquant à la génération ([SPEC-0001](0001-lecture-des-sources-et-table-de-faits.md), section 6) ;
  - les colonnes de mois du détail suivent la période, comme dans les autres vues : l'ancien détail montrait toujours tous les mois ;
  - le panneau des projets compte et liste des `cle_projet`, et non des activités. Un projet sous plusieurs Parents est dans le groupe « plusieurs » ;
  - les niveaux « Tous les pôles » et « Pôle », le fil d'Ariane, le sélecteur « Accès direct » et le filtre Regroupements de l'ancienne vue ne sont pas repris ;
  - la première tuile de catégorie s'intitule « Projets », et non « Nombre de projets ».

## Questions ouvertes
Aucune.

## Historique des révisions
| Date | Changement |
|---|---|
| 2026-11-23 | Révision groupée : liste `categories` du bloc nominatif décrite (section 9, Interfaces et données), qui donne le libellé d'une tuile de catégorie sans ligne ; liste `adr` du front matter sur une ligne. Aucun critère reformulé. |
