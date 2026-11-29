---
id: SPEC-0009
titre: Vue Prestataire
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
Le département emploie du personnel externe (prestataires), dont les JH se mêlent à ceux des collaborateurs internes dans toutes les vues. Aucune vue ne montre ce que fait l'externe : combien de prestataires il y a, combien de JH ils portent et quelle part du département cela représente, sur quels regroupements et quels projets, et quels projets reposent surtout sur eux. L'ancien outil avait une Vue Prestataire pour cela. Elle avait plusieurs défauts :
- elle identifiait un prestataire par son nom ;
- elle affichait le pôle de la première ligne rencontrée ;
- son contrôle de cohérence n'écrivait que dans la console ;
- ses mois n'avaient pas d'année.

La table de faits porte déjà la colonne `est_prestataire` ([SPEC-0001](0001-lecture-des-sources-et-table-de-faits.md), règle 11), dans la seule version nominative ([SPEC-0003](0003-squelette-du-site-et-livrables-html.md), section 4). La Vue Collaborateur ([SPEC-0008](0008-vue-collaborateur.md)) donne la fiche d'une personne. Cette spec ajoute la Vue Prestataire à la version nominative et la relie à cette fiche.

## Objectifs
- La Vue Prestataire de l'ancien outil est reprise, dans la version nominative seulement, avec :
  - les tuiles ;
  - les répartitions par regroupement, par groupe d'activité et par catégorie ;
  - l'évolution mensuelle ;
  - le tableau « Détail par prestataire » ;
  - le tableau « Croisement prestataire × projet ».
- Le nom d'un prestataire ouvre sa fiche dans la Vue Collaborateur, avec un retour vers la Vue Prestataire.
- Dans le croisement, la part des prestataires est toujours calculée sur le même périmètre au numérateur et au dénominateur.
- Aucune colonne nouvelle n'est calculée en Python : la vue n'utilise que des colonnes existantes.
- Les écarts de cohérence s'affichent dans la page. La page publique n'a ni l'entrée, ni la vue, ni aucune donnée nouvelle.

## Hors périmètre
- **Exports** (image, Excel) : [ADR-0007](../decisions/0007-exports.md).
- **Identification des prestataires par la forme de leur identifiant** (`<trigramme>_at_<numéro>`) : la règle reste celle du `Nom` ([SPEC-0001](0001-lecture-des-sources-et-table-de-faits.md), hors périmètre).
- **Contenu propre sous une ligne de prestataire** (dépliage, panneau d'activités) : la fiche de la Vue Collaborateur en tient lieu, comme dans l'ancien outil.
- **Tuiles cliquables** : les tuiles de la vue ne s'ouvrent pas.

## Comportement attendu
L'écran est décrit par [ECR-007](../ecrans/ECR-007-vue-prestataire.md). Les règles ci-dessous dépendent des données. Ce qui est commun avec les vues déjà spécifiées n'est pas réécrit ici : formats, libellés de mois, palettes, couleur d'un `parent`, règle « plusieurs », camembert des catégories, contrôle de cohérence visible. Ces règles suivent [SPEC-0003](0003-squelette-du-site-et-livrables-html.md) à [SPEC-0006](0006-vue-projet.md) et [SPEC-0008](0008-vue-collaborateur.md). La vue se livre après [SPEC-0008](0008-vue-collaborateur.md), ou avec elle.

### 1. Version nominative seulement
- **Navigation** : la page nominative gagne une sixième entrée, « Vue Prestataire », après « Vue Collaborateur ».
- **Page publique** :
  - pas d'entrée de navigation ;
  - la vue n'est jamais construite, et aucun de ses éléments n'existe dans le document ;
  - aucune donnée n'est ajoutée au bloc public, qui n'a d'ailleurs pas la colonne `est_prestataire`.

  Le code de la vue est commun aux deux pages : il est présent dans la page publique, mais n'y est jamais exécuté ([SPEC-0008](0008-vue-collaborateur.md), section 1).

### 2. Lignes de prestataire
- **Ligne de prestataire** : une ligne de la table dont `est_prestataire` est vrai. La règle s'applique ligne par ligne, telle que calculée en Python ; aucune règle par personne n'est ajoutée, car elle demanderait de modifier [SPEC-0001](0001-lecture-des-sources-et-table-de-faits.md) (CA-30).
- **Prestataire** : un `id_collaborateur` qui a au moins une ligne de prestataire dans la sélection, ligne à 0 JH comprise.
- **Nom affiché** : celui de [SPEC-0004](0004-vue-departement.md), section 8, sans transformation. Le nom d'un prestataire est en général de la forme « Prestataire, <code de mission> », et il s'affiche tel quel, préfixe compris (CA-29). Le raccourcir demanderait une colonne d'affichage calculée en Python, hors de cette spec.

### 3. Filtres
- **Période** et **Pôle OGUR** : mêmes options et même ordre que la Vue Département ([SPEC-0004](0004-vue-departement.md), section 1), version nominative. Valeurs initiales : « Tous les mois (cumulé) » et « Tous les pôles OGUR ».
- **Regroupements** :
  - choix : « Tous » (valeur initiale), « CDV numérotées » (lignes dont `cdv` est non vide, quel que soit le numéro, CDV 10 comprise ; intitulé commun aux vues Département, CDV et Prestataire, [SPEC-0005](0005-vue-cdv.md), section 1) ou « Hors CDV » ;
  - même définition que dans la Vue Département.
- **Portée** : les trois filtres s'appliquent à tous les éléments, sauf à l'évolution mensuelle, qui suit le pôle et les regroupements mais montre toujours tous les mois. Contrairement à la Vue Département, le filtre Regroupements s'applique aussi aux tuiles et aux répartitions, comme dans l'ancienne Vue Prestataire.
- **Périmètre de comparaison** : la Part du département (section 4) et le croisement (section 7) comparent les lignes de prestataire à toutes les lignes de la table. Leurs deux termes sont restreints par les **mêmes** filtres : période, pôle et regroupements.
- **Indication sous les filtres** :
  - en cumul : « Chiffres cumulés sur les N mois disponibles. » ;
  - pour un mois isolé : « Chiffres du mois sélectionné uniquement (l'évolution mensuelle reste sur toute la période). ».
- **Indépendance** : ces filtres appartiennent à la Vue Prestataire. Ils ne changent ni les filtres ni le contenu des autres vues, et inversement. Quand on revient sur la vue, elle retrouve ses filtres et son tri ([ECR-001](../ecrans/ECR-001-coquille-du-site.md) RN-2).

**Sélection** : les lignes de prestataire qui passent les trois filtres.

### 4. Tuiles
Les tuiles suivent cet ordre et ne sont pas cliquables :
- **Prestataires distincts** : nombre d'`id_collaborateur` distincts de la sélection.
- **Total JH** : Total JH de la sélection.
- **Projets suivis** : « N • X JH », où :
  - N est le nombre de `cle_projet` distinctes des lignes de la sélection dont `est_projet` est vrai ;
  - X est leur Total JH.

  Les lignes `Activités projets terminés` n'y entrent pas.
- **Part du département** : Total JH de la sélection rapporté au Total JH de toutes les lignes de la table qui passent les mêmes filtres, prestataires ou non. Pourcentage entier, « 0 % » si ce total est nul ([SPEC-0003](0003-squelette-du-site-et-livrables-html.md), section 10).

### 5. Graphiques
- **Répartition par regroupement** (l'ancien graphique s'appelait « par CDV » mais montrait tous les Parents) :
  - une barre horizontale par `parent` de total non nul dans la sélection, dans l'ordre de `ordre_parent`, avec une seule série, le Total JH ;
  - couleur de chaque barre : celle du `parent` (couleur de la CDV, sinon de son groupe d'activité, ton neutre pour « Non classé » ; règle de [SPEC-0005](0005-vue-cdv.md), section 7) ;
  - la hauteur du graphique croît avec le nombre de barres ;
  - les barres ne sont pas cliquables.
- **Répartition par groupe d'activité** : le camembert de la Vue Département ([SPEC-0004](0004-vue-departement.md), section 3), sur la sélection.
- **Répartition Projets / Activités projets terminés / Autres activités** : le camembert de la Vue Collaborateur ([SPEC-0008](0008-vue-collaborateur.md), section 6), sur la sélection.
- **Évolution mensuelle** :
  - barres verticales empilées JH interne / JH AT, une par `annee_mois` de la table, dans l'ordre chronologique ;
  - lignes de prestataire qui passent les filtres pôle et regroupements ;
  - total au sommet, masqué au-delà de 12 barres.
- **Légendes** : cliquer une entrée masque ou réaffiche la série ou la part dans ce graphique.

### 6. Détail par prestataire
- **Lignes** : une ligne par prestataire de la sélection.
- **Colonnes** :
  - **Prestataire** : le nom affiché, suivi d'une flèche « → ». Le nom est un lien vers la fiche du prestataire (section 8), avec l'infobulle « Ouvrir la fiche collaborateur » ;
  - **Pôle OGUR** : les pôles distincts de ses lignes de la sélection, triés segment par segment et séparés par une virgule. C'est la règle des dépliages de collaborateurs de [SPEC-0005](0005-vue-cdv.md), section 7 ;
  - **CDV / rattachement principal** : le libellé « CDV <n> » ou le `parent`, comme le filtre CDV de [SPEC-0006](0006-vue-projet.md), section 2. C'est celui du `parent` qui porte le plus grand Total JH strictement positif parmi ses lignes de la sélection. À égalité, c'est le premier dans l'ordre de `ordre_parent`. « — » si aucun `parent` n'a un Total JH strictement positif ;
  - **Nombre de projets** : nombre de `cle_projet` distinctes de ses lignes de la sélection dont `est_projet` est vrai ;
  - **JH** : son Total JH sur la sélection.
- **Tri** :
  - à l'état initial, par JH décroissant ;
  - les en-têtes Prestataire, Pôle OGUR, Nombre de projets et JH sont triables. CDV / rattachement principal ne l'est pas ;
  - un premier clic trie Prestataire et Pôle OGUR par ordre croissant, Nombre de projets et JH par ordre décroissant ; un nouveau clic sur le même en-tête inverse l'ordre ;
  - Prestataire et Pôle OGUR se comparent comme du texte en français, sans casse ni accents, les nombres comme des nombres (`A.5.2.1` avant `A.5.10.0`) ; à valeur égale, les lignes sont rangées par nom affiché, puis par `id_collaborateur` ;
  - le tri est conservé à travers les changements de filtre.
- **Lignes** : aucune ligne ne se déplie.
- **Contrôle de cohérence visible** : quand la somme des JH des lignes diffère de plus de 0,01 JH de la tuile Total JH, le tableau affiche en tête « Écart de cohérence : somme des lignes (X JH) ≠ total (Y JH). ».
- **Sélection vide** : « Aucun prestataire pour cette sélection. ».

### 7. Croisement prestataire × projet
- **Lignes** : une ligne par `cle_projet` des lignes de la table dont `est_projet` est vrai et qui passent les trois filtres, prestataires ou non. Un projet sous plusieurs Parents a une seule ligne, comme dans les panneaux de la Vue Projet.
- **Colonnes** :
  - **Code** : `code_projet` ;
  - **Projet** : `libelle_projet` ([SPEC-0006](0006-vue-projet.md), section 9) ;
  - **CDV / rattachement** : règle du Rattachement de [SPEC-0006](0006-vue-projet.md), section 4, soit « CDV <n> », le `parent` ou « plusieurs » ;
  - **Total JH** : Total JH de toutes les lignes du projet qui passent les filtres ;
  - **JH prestataires** : Total JH de celles de ces lignes dont `est_prestataire` est vrai ;
  - **Part prestataires** : JH prestataires rapportés au Total JH, en pourcentage entier.
- **Même périmètre** : le numérateur et le dénominateur sont calculés sur le même ensemble de lignes, c'est-à-dire le projet avec la période, le pôle et les regroupements choisis. Le numérateur n'en retient que les lignes de prestataire.
- **Projets retenus** : seuls les projets dont le Total JH est strictement positif sont listés. Un projet sans aucun JH de prestataire est listé, avec 0,0 et « 0 % », pour situer les projets portés par l'externe parmi tous les projets.
- **Tri** : par part décroissante, calculée avant arrondi. À égalité, par Total JH décroissant, puis par `cle_projet`. Les en-têtes ne sont pas triables.
- **Affichage** : les cellules Projet et CDV / rattachement sont tronquées à leur largeur, avec une ellipse ; leur texte complet est donné en infobulle.
- **Sélection vide** : « Aucun projet pour cette sélection. ».

### 8. Ouverture de la fiche et retour
- **Ouverture** : un clic sur le nom d'un prestataire :
  - affiche la Vue Collaborateur, dont l'entrée devient active ([ECR-001](../ecrans/ECR-001-coquille-du-site.md) RN-6) ;
  - y fait choisir son `id_collaborateur` ;
  - donne à la période de la Vue Collaborateur la valeur de celle de la Vue Prestataire.
- **Fiche complète** : la fiche est celle qu'on obtient en choisissant le même collaborateur dans la liste, avec la même période. Elle porte sur toutes ses lignes, et pas seulement ses lignes de prestataire ; le pôle et les regroupements de la Vue Prestataire ne s'y appliquent pas.
- **Bouton « ← Retour à la vue Prestataire »** :
  - il s'affiche sur la fiche seulement quand elle a été ouverte depuis la Vue Prestataire ;
  - il disparaît dès qu'un autre collaborateur est choisi dans la liste (l'option initiale comprise), ou que la fiche est ouverte depuis une autre vue ;
  - il reste affiché après un changement de période, ou un passage par une autre vue suivi d'un retour par la navigation (CA-32) ;
  - un clic affiche la Vue Prestataire, dans l'état où on l'a quittée : filtres et tri.
- **Collaborateur de [SPEC-0008](0008-vue-collaborateur.md)** : cette section ajoute une provenance à la Vue Collaborateur ([ECR-006](../ecrans/ECR-006-vue-collaborateur.md) RN-6 et [ECR-006](../ecrans/ECR-006-vue-collaborateur.md) RN-8). Elle ne change rien d'autre à sa fiche.

### 9. Données utilisées
Aucune colonne n'est ajoutée. La vue lit, dans la table nominative :
- `est_prestataire`, `id_collaborateur` et `nom` ;
- `pole`, `annee_mois`, `cdv`, `parent`, `ordre_parent` et `groupe_activite` ;
- `est_projet`, `cle_projet`, `code_projet` et `libelle_projet` ;
- `rang_categorie` et `categorie` ;
- `jh_interne` et `jh_at`.

Le JS ne décide pas qui est prestataire : il filtre sur `est_prestataire`. Les seules déterminations faites dans le navigateur dépendent des filtres et ne peuvent donc pas être précalculées sans multiplier les combinaisons. Ce sont le rattachement principal (plus grand Total JH), la règle « plusieurs », la part et son tri. Elles n'appliquent aucune règle de classement.

## Critères d'acceptation
Les critères de rendu se vérifient sous `node --test` sur les fonctions de préparation de la vue, à partir d'une table synthétique où des lignes ont `est_prestataire` vrai. Les règles de navigation d'[ECR-007](../ecrans/ECR-007-vue-prestataire.md) et la règle de retour d'[ECR-006](../ecrans/ECR-006-vue-collaborateur.md) se vérifient contre le faux DOM d'[ADR-0005](../decisions/0005-test-de-l-affichage-par-faux-dom.md).

### Navigation et version publique
- **CA-1** : La navigation de la page nominative contient « Vue Département », « Vue CDV », « Vue Projet », « Vue OBC », « Vue Collaborateur » puis « Vue Prestataire », dans cet ordre. À l'ouverture, la vue affichée reste la Vue Département.
- **CA-2** (M-15) : Dans la page publique, après le démarrage et un clic sur chaque entrée de navigation :
  - la navigation contient exactement « Vue Département », « Vue CDV », « Vue Projet » et « Vue OBC » ;
  - le faux DOM ne contient aucun élément de la Vue Prestataire ;
  - la fonction qui construit la vue, remplacée par un double, n'a jamais été appelée.
- **CA-3** (M-15) : Le bloc de données de la page publique n'a ni la colonne `est_prestataire`, ni aucune clé ni colonne qu'il n'avait avant cette spec ; le test fige cette liste.

### Filtres
- **CA-4** : Sur les tables de [SPEC-0004](0004-vue-departement.md) CA-1 et CA-3, les filtres Période et Pôle OGUR de la Vue Prestataire proposent les mêmes options, dans le même ordre, que ceux de la Vue Département. Le filtre Regroupements vaut « Tous » à l'ouverture ; ses boutons ont pour textes, dans l'ordre, « Tous », « CDV numérotées », « Hors CDV », sans `1-9`.
- **CA-5** : Avec « Septembre 2026 », le pôle `A.5.2.1` et « CDV numérotées » choisis :
  - les tuiles, les trois répartitions, le détail par prestataire et le croisement ne portent que sur les lignes de ce mois, de ce pôle et de `cdv` non vide ;
  - l'évolution mensuelle porte sur tous les mois, pour ce pôle et les lignes de `cdv` non vide ;
  - aucune ligne dont `est_prestataire` est faux n'entre dans les tuiles autres que Part du département, ni dans les répartitions, l'évolution ou le détail.
- **CA-6** : L'indication sous les filtres est « Chiffres cumulés sur les 3 mois disponibles. » en cumul sur une table de trois mois. Avec un mois choisi, elle est « Chiffres du mois sélectionné uniquement (l'évolution mensuelle reste sur toute la période). ».
- **CA-7** : Après le choix d'un mois, d'un pôle, de « Hors CDV » et d'un tri par Pôle OGUR dans la Vue Prestataire, les autres vues gardent leurs filtres et leur contenu. Un passage par la Vue Département suivi d'un retour retrouve ces filtres et ce tri.

### Tuiles
- **CA-8** : La sélection compte :
  - un prestataire `p1`, saisi sous deux `nom` différents, avec 20 JH AT ;
  - un prestataire `p2`, dont la seule ligne vaut 0 JH ;
  - un collaborateur interne, avec 60 JH.

  La tuile Prestataires distincts vaut 2 et la tuile Total JH « 20,0 ».
- **CA-9** : Les lignes de prestataire comprennent :
  - `P26-104 Lot 1` (4 JH) et `P26-104 Lot 2` (6 JH), de catégorie `Projets` ;
  - une ligne `Activités projets terminés` dont l'activité commence par `P21-138` (3 JH).

  La tuile Projets suivis affiche « 1 • 10,0 JH ».
- **CA-10** : Les prestataires portent 30 JH, et toutes les lignes qui passent les mêmes filtres 120 JH. La tuile Part du département affiche « 25 % ». Avec un pôle choisi, le dénominateur ne compte que les lignes de ce pôle. Sur une sélection dont le total de toutes les lignes est nul, elle affiche « 0 % ».

### Graphiques
- **CA-11** : La répartition par regroupement a une barre par `parent` de total non nul de la sélection, dans l'ordre de `ordre_parent`, avec une seule série. La barre d'un Parent de CDV 4 est de couleur `var(--cdv-4)`, celle de `PIN-1 Instance` à la couleur du groupe `PIN`.
- **CA-12** : Le camembert par groupe d'activité de la Vue Prestataire est celui que la Vue Département donnerait sur les seules lignes de la sélection : mêmes parts, même ordre, mêmes couleurs.
- **CA-13** : Un prestataire a 3 JH sur une ligne `Activités projets terminés` et 7 JH sur une ligne `Autres activités`. Le camembert des catégories a alors deux parts, 3 et 7, de couleurs `var(--taupe)` et `var(--bleu-acier)`. La part `Projets` n'est pas dessinée.
- **CA-14** : Avec « Septembre 2026 » choisi, sur une table de trois mois, l'évolution mensuelle a trois piles JH interne / JH AT, faites des seules lignes de prestataire.

### Détail par prestataire
- **CA-15** : Le détail a une ligne par prestataire de la sélection, autant que la tuile Prestataires distincts, triées par JH décroissant. Chaque ligne affiche :
  - le nom affiché suivi de « → » ;
  - Pôle OGUR, CDV / rattachement principal, Nombre de projets et JH.

  La somme de la colonne JH est égale à la tuile Total JH.
- **CA-29** : Un prestataire de nom affiché `Prestataire, xyz_at_0001` a dans le détail le lien « Prestataire, xyz_at_0001 », suivi de « → », sans transformation du nom.
- **CA-30** : L'`id_collaborateur` `p3` a une ligne de prestataire de 4 JH en `2026-09` et une ligne dont `est_prestataire` est faux, de 6 JH, en `2026-10`. En cumul, `p3` figure dans le détail avec 4,0 JH et compte dans la tuile Prestataires distincts. Sa fiche, ouverte depuis son nom, affiche un Total JH de 10,0.
- **CA-31** : Les libellés de la vue sont :
  - titres : « Répartition par regroupement », « Répartition par groupe d'activité », « Répartition Projets / Activités projets terminés / Autres activités », « Évolution mensuelle », « Détail par prestataire » et « Croisement prestataire × projet » ;
  - tuiles : « Prestataires distincts », « Total JH », « Projets suivis » et « Part du département » ;
  - en-têtes du croisement : « Code », « Projet », « CDV / rattachement », « Total JH », « JH prestataires » et « Part prestataires » ;
  - infobulle du lien d'un prestataire (attribut `title`) : « Ouvrir la fiche collaborateur ».
- **CA-16** : Un prestataire saisi sous les pôles `A.5.10.0` et `A.5.2.1` a pour Pôle OGUR « A.5.2.1, A.5.10.0 ».
- **CA-17** : Les rattachements principaux se calculent ainsi :
  - un prestataire de 8 JH sous le Parent de CDV 3 et 5 JH sous `PIN-1 Instance` a pour rattachement principal « CDV 3 » ;
  - à 5 JH sous chacun, c'est aussi « CDV 3 », premier dans l'ordre de `ordre_parent` ;
  - un prestataire dont toutes les lignes de la sélection valent 0 JH a « — ».
- **CA-18** : Le tri du détail se comporte ainsi :
  - un clic sur l'en-tête Prestataire range les lignes par ordre alphabétique des noms affichés, et un nouveau clic inverse l'ordre ;
  - un clic sur Nombre de projets les range par nombre décroissant ;
  - l'en-tête CDV / rattachement principal n'est pas triable ;
  - aucune ligne ne se déplie.
- **CA-19** : Quand le moteur, remplacé par un double qui fausse un total, rend une somme des lignes du détail différente de plus de 0,01 JH de la tuile Total JH, le tableau contient « Écart de cohérence : somme des lignes (X JH) ≠ total (Y JH). ». Sur des données cohérentes, il n'en contient aucun.

### Croisement prestataire × projet
- **CA-20** : Le projet `P26-104` compte 10 JH de prestataire et 30 JH internes dans le pôle `A.5.2.1`, ainsi que 60 JH internes dans le pôle `A.5.0.0`.
  - Avec « Tous les pôles OGUR », sa ligne affiche Total JH « 100,0 », JH prestataires « 10,0 » et « 10 % ».
  - Avec `A.5.2.1`, elle affiche « 40,0 », « 10,0 » et « 25 % ».
- **CA-21** : Le croisement est trié par part décroissante. Un projet sans JH de prestataire y figure avec « 0,0 » et « 0 % ». Un projet de Total JH nul ou négatif n'y figure pas. À parts égales, le projet de plus grand Total JH vient en premier.
- **CA-22** : Le projet `P26-210` est saisi sous les Parents de CDV 2 et de CDV 5.
  - Il a une seule ligne, de CDV / rattachement « plusieurs ».
  - Avec « CDV numérotées », les lignes d'un projet saisies sous `PIN-1 Instance` n'entrent ni dans son Total JH ni dans ses JH prestataires.
  - Une ligne `Activités projets terminés` n'apparaît jamais dans le croisement.
- **CA-23** : Les cellules Projet et CDV / rattachement d'une ligne du croisement portent leur texte complet en infobulle (attribut `title`).

### Ouverture de la fiche et retour
- **CA-24** : Dans la Vue Prestataire, choisir « Août 2026 » et le pôle `A.5.2.1`, puis cliquer le nom du prestataire `p1`.
  - La Vue Collaborateur s'affiche, son entrée de navigation active ; `p1` y est choisi, avec la période « Août 2026 ».
  - Sa fiche est identique à celle obtenue en le choisissant dans la liste : elle comprend ses lignes d'autres pôles et ses lignes dont `est_prestataire` est faux.
- **CA-25** : Le bouton « ← Retour à la vue Prestataire » s'affiche sur la fiche ouverte depuis la Vue Prestataire. Il reste affiché après un changement de période. Un clic affiche la Vue Prestataire avec ses filtres et son tri inchangés.
- **CA-26** : Le bouton est absent :
  - sur une fiche ouverte depuis le classement de la Vue Département ;
  - sur une fiche choisie dans la liste ;
  - après le choix d'un autre collaborateur, sur une fiche ouverte depuis la Vue Prestataire.
- **CA-32** : Sur une fiche ouverte depuis la Vue Prestataire :
  - après un passage par la Vue Département, puis un retour à la Vue Collaborateur par la navigation, le bouton « ← Retour à la vue Prestataire » est toujours affiché ;
  - après le choix de l'option initiale « — Choisir un collaborateur — », il est absent.

### États et injection
- **CA-27** : Une sélection sans ligne de prestataire donne :
  - des tuiles à 0, dont « 0 • 0,0 JH » pour Projets suivis ;
  - « Aucun prestataire pour cette sélection. » dans le détail ;
  - des répartitions sans part ni barre.

  Le croisement liste les projets des collaborateurs internes, à « 0 % ».
- **CA-28** (M-16) : Avec un `nom` de prestataire et un `libelle_projet` valant `<img src=x onerror=alert(1)>`, le lien du détail, la cellule Projet du croisement et son infobulle contiennent ce texte tel quel. Le faux DOM ne contient aucun élément `img`.

## Cas limites et erreurs
- **Prestataire sous deux noms** : une seule ligne, sous le nom le plus récent (CA-8).
- **Prestataire de plusieurs pôles** : tous ses pôles, dans la même cellule (CA-16).
- **Personne dont seules certaines lignes sont des lignes de prestataire** (nom modifié d'un mois à l'autre) : seules ces lignes comptent dans la vue, alors que sa fiche porte sur toutes ses lignes (CA-30).
- **Aucun prestataire** dans la table : la vue s'affiche avec ses états vides (CA-27).
- **JH négatifs** : ils entrent dans les sommes. Un projet de Total JH négatif ou nul est exclu du croisement, et le rattachement principal ne retient qu'un total strictement positif.
- **Erreur pendant la construction ou le premier rendu de la vue** : la page entière passe dans l'état « données illisibles » ([ECR-001](../ecrans/ECR-001-coquille-du-site.md) RN-5).
- **Libellés hostiles** : ils s'affichent comme du texte (CA-28).

## Écrans
| Écran | Changement |
|---|---|
| [ECR-007](../ecrans/ECR-007-vue-prestataire.md) — Vue Prestataire | créé ; révision du 2026-11-23 : ECR-007 RN-3 précisée (départage), « CDV (1-9) » CDV 10 comprise ; révision du 2026-11-24 : option renommée « CDV numérotées » |
| [ECR-006](../ecrans/ECR-006-vue-collaborateur.md) — Vue Collaborateur | modifié : donnée `retour_prestataire` (bouton « ← Retour à la vue Prestataire ») ; ECR-006 RN-6 étendue à l'arrivée depuis la Vue Prestataire ; nouvelle règle ECR-006 RN-8 (retour) |
| [ECR-001](../ecrans/ECR-001-coquille-du-site.md) — Coquille du site | modifié : la navigation de la page nominative gagne une sixième entrée, « Vue Prestataire », absente de la page publique (donnée `vues`) ; ECR-001 RN-6 étendue au nom d'un prestataire et au bouton de retour |

## Services
| Service | Changement |
|---|---|
| SRV-007 — Préparer les données embarquées | utilisé, inchangé : `est_prestataire` est déjà dans la table nominative, absent de la table publique |
| SRV-011 — Agréger la table (moteur JS) | utilisé, inchangé |
| SRV-012 — Décoder les données embarquées | utilisé, inchangé |

## Impacts
- **Sécurité** :
  - la vue n'ajoute aucune donnée. Elle ne présente que des lignes déjà dans la page nominative, et la page publique ne change pas (M-15 : CA-2, CA-3) ;
  - les noms et libellés sont affichés comme du texte (M-16 : CA-28) ;
  - les noms des prestataires contiennent un code de mission proche de leur identifiant (`Prestataire, <trigramme>_at_<numéro>`). Ils s'affichent dans la seule page nominative, et le scan anti-fuite de la page publique cherche déjà ces identifiants et leurs trigrammes ([SPEC-0003](0003-squelette-du-site-et-livrables-html.md), section 7) ;
  - aucune menace nouvelle n'est identifiée ici. La section du modèle de menaces, commune avec [SPEC-0008](0008-vue-collaborateur.md), reste à écrire par l'agent `security-reviewer`.
- **Architecture** : aucun nouveau composant, aucune colonne nouvelle. La vue réutilise l'ouverture de vue depuis une autre vue introduite par [SPEC-0008](0008-vue-collaborateur.md). Pas d'ADR.
- **Différences assumées avec l'ancien outil** :
  - un prestataire est un `id_collaborateur`, et non un `nom` ;
  - sa colonne Pôle OGUR donne tous ses pôles, et non celui de sa première ligne ;
  - le rattachement principal a une règle d'égalité, et vaut « — » sans total positif ;
  - le croisement porte sur des projets (`cle_projet`), avec un rattachement « plusieurs », au lieu de lignes projet à un seul Parent. Il exclut les `Activités projets terminés` ;
  - le contrôle de cohérence du détail s'affiche dans la page ;
  - les mois portent leur année.

## Questions ouvertes
Aucune.

## Historique des révisions
| Date | Changement |
|---|---|
| 2026-11-24 | Option « CDV (1-9) » renommée « CDV numérotées », décision de l'utilisateur commune aux vues Département, CDV et Prestataire (section 1 ; CA-4 complété, CA-5 et CA-22 reformulés sur le libellé seul). |
| 2026-11-23 | Révision groupée : comparaison des colonnes texte du détail et départage à valeur égale (nom affiché, puis `id_collaborateur`) précisés ; option « CDV (1-9) » : CDV 10 comprise, intitulé à corriger ; liste `adr` du front matter sur une ligne. Aucun critère reformulé. |
