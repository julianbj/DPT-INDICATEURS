---
id: SPEC-0002
titre: Indicateurs indépendants des filtres
statut: implémentée
date: 2026-11-12
adr:
  - ADR-0002
capacite: sources-et-table-de-faits
---

## Problème
Certains indicateurs ne dépendent d'aucun filtre de l'écran : les alertes « sans saisie » et « inactif depuis 3 mois+ » sur les projets, la première et la dernière saisie d'un projet, la liste planif des lignes « sans aucune saisie », la base de la projection OBC à l'année. Dans l'ancien outil, ils étaient calculés côté navigateur sur des mois 1 à 12 (écart en mois calculé modulo 12, faux au-delà d'un an) ou par un code dupliqué. [ADR-0002](../decisions/0002-refonte-table-de-faits-python-et-site-statique.md) les fait calculer en Python, une fois, et embarquer à côté de la table de faits produite par [SPEC-0001](0001-lecture-des-sources-et-table-de-faits.md).

## Objectifs
- Chaque indicateur indépendant des filtres est calculé en Python à partir de la table de faits ou du fichier planif, et testé sur données synthétiques.
- Toutes les références temporelles sont relatives au **dernier mois des données**, jamais à la date du jour, et tiennent compte de l'année.

## Hors périmètre
- Affichage de ces indicateurs (tuiles, tableaux, couleurs, libellés) : specs des vues Projet et OBC.
- Application de la formule de projection par poste OBC : elle dépend du filtre de pôle, elle relève donc de la Vue OBC ; cette spec n'en fournit que la base.
- Libellé, `Parent` affiché et attributs d'affichage d'une ligne projet : Vue Projet.
- **Fenêtre des alertes** : les lignes projet signalées ne sont pas bornées dans le temps dans cette spec (un projet terminé depuis deux ans reste `inactif`). Un éventuel bornage se décidera avec la spec de la Vue Projet.
- Alerte « mois isolé à 0 JH » de l'ancien classeur Excel : non reprise, comme dans l'ancien outil.

## Comportement attendu

### 1. Dernier mois des données
- Le plus grand `annee_mois` de la table de faits, lignes à 0 JH comprises. Table vide : pas de dernier mois, et aucun indicateur qui en dépend n'est calculé (pas d'erreur de calcul).
- Si le dernier mois des données est **postérieur au mois de la date de modification du fichier de charges**, un **avertissement non bloquant** donne les deux mois. Ce n'est pas un arrêt : on ne sait pas si un export Sciforma peut contenir des saisies de mois futurs ; l'avertissement signale une année erronée possible (menace M-14).

### 2. Lignes projet
- Une ligne projet regroupe toutes les lignes de la table de catégorie `Projets` qui partagent la même `cle_projet` ([SPEC-0001](0001-lecture-des-sources-et-table-de-faits.md), règle 6), tous collaborateurs, pôles et mois confondus. Les lignes `Activités projets terminés` n'en font jamais partie.
- Pour chaque ligne projet : `cle_projet`, `code_projet`, JH interne et JH AT par `annee_mois`, `premiere_saisie`, `derniere_saisie`, `alerte`.
- Un mois **porte une saisie** quand la somme JH interne + JH AT de la ligne projet ce mois-là est strictement positive (après arrondi à 4 décimales, pour neutraliser les résidus de calcul flottant).
- `premiere_saisie` et `derniere_saisie` : premier et dernier `annee_mois` portant une saisie, sur tout l'historique ; vides si aucun.
- **Écart en mois** entre deux `annee_mois` : `(année₂ − année₁) × 12 + (mois₂ − mois₁)`.
- `alerte` :
  - `sans saisie` si la ligne n'a aucune saisie ;
  - sinon `inactif` si l'écart entre `derniere_saisie` et le dernier mois des données est d'au moins le **seuil d'inactivité, 3 mois, constante du code** ;
  - sinon vide. Les deux alertes sont exclusives.

### 3. Liste planif « sans aucune saisie »
- Fichier planif retenu par [SPEC-0001](0001-lecture-des-sources-et-table-de-faits.md), qui le contrôle avant lecture comme les autres sources (taille, format) ; onglet `Sciforma` ; en-têtes en ligne 1, lus par nom : `WBS`, `Nom`, `REF.Texte_OPC`, `REF.Objet_de_cout`, `Charge finale`. Colonne ou onglet absent : arrêt, comme pour les charges.
- **Formules** : une cellule contenant une formule dans une colonne lue du fichier planif arrête la commande ; le message cite le numéro de ligne et la colonne.
- Le fichier est une arborescence : ligne sans `WBS` (racine, ignorée), ligne **groupe** (`WBS` sans point, `1`), ligne **feuille** (`WBS` à un point, `1.3`). Seules les feuilles sont considérées : un groupe est un agrégat.
- **Structure du `WBS`** : le `WBS` doit être stocké en texte. Un `WBS` stocké en nombre (où `1.10` deviendrait `1.1`), ou comportant deux points ou plus (`1.2.3`), **arrête** la commande : la structure attendue n'est plus garantie. Le message cite le numéro de ligne et la valeur du `WBS`.
- `Charge finale` : un nombre (cas de l'export actuel, affiché `0,00j` par un simple format de cellule) ; en repli, un texte `12,50j` (virgule décimale, suffixe `j` facultatif). Vide, tiret ou texte libre : **non convertible**, jamais 0.
- Une feuille est « sans aucune saisie » quand sa charge finale, arrondie à 2 décimales, vaut 0.
- **Rattachement** : le `Nom` du groupe dont le `WBS` est la partie avant le point (`1.3` → groupe `1`) ; vide si ce groupe n'existe pas.
- Sortie : nom du fichier source, nombre de lignes, et pour chaque ligne `wbs`, `libelle` (`Nom`), `code` (`REF.Texte_OPC`), `objet_cout` (`REF.Objet_de_cout`), `rattachement`.
- Les feuilles non convertibles sont écartées de la liste et signalées par un avertissement non bloquant qui donne leur `WBS`, leur libellé et la valeur brute (libellé et valeur masqués selon les règles de [SPEC-0001](0001-lecture-des-sources-et-table-de-faits.md), section 7, s'ils contiennent un nom).
- **Libellés citant une personne** : une ligne **de la liste « sans aucune saisie »** dont le `libelle` ou le `rattachement` est détecté par le masqueur de [SPEC-0001](0001-lecture-des-sources-et-table-de-faits.md), section 7 (même règle : noms et identifiants de toutes les lignes non vides du fichier de charges, mots de trois caractères ou plus, identifiant entier, frontière sur les lettres, après repli) déclenche un avertissement non bloquant, une fois par ligne, qui ne cite que son `WBS` (lui-même masqué s'il contient un nom) : « `<fichier>` : la ligne `<WBS>` de la liste « sans aucune saisie » a un libellé ou un rattachement qui semble citer un collaborateur. » (menace M-13). Les feuilles qui ne sont pas dans la liste (charge non nulle ou non convertible) ne sont pas examinées par cette règle. La ligne reste dans la liste, libellé intact ; la garantie bloquante est le scan anti-fuite de la page publique ([SPEC-0003](0003-squelette-du-site-et-livrables-html.md)).
- **Messages du planif** : tout texte du fichier cité dans un message (noms d'onglets présents, en-têtes présents, `WBS`, libellé, valeur brute) passe par le même masqueur.

### 4. Base de projection OBC
- `annee_reference` : l'année du dernier mois des données ; `mois_ecoules` : son numéro de mois (1 à 12) ; `mois_restants` : 12 − `mois_ecoules`.
- La projection de la Vue OBC s'applique aux **seules lignes de l'année de référence** : les mois d'une année antérieure présents dans l'historique n'entrent pas dans la projection. Un mois sans saisie pour un poste OBC reste un mois écoulé.
- Aucun nombre minimal de mois n'est exigé : avec un dernier mois en janvier, la base est produite avec `mois_ecoules` = 1.
- Pas de dernier mois : pas de base, jamais de division par zéro.

### 5. Contrôles de cohérence (bloquants)
- La somme des JH interne (et AT) des lignes projet est égale, à 0,005 JH près, à celle des lignes de la table de catégorie `Projets`.
- Pour toute ligne projet avec saisie, `premiere_saisie` ≤ `derniere_saisie` ≤ dernier mois des données.
- Le nombre de lignes de la liste planif est égal au nombre de lignes détaillées.

### 6. Rapport
Le rapport de la commande ([SPEC-0001](0001-lecture-des-sources-et-table-de-faits.md)) ajoute : le dernier mois des données, le nombre de lignes projet, de lignes `sans saisie` et `inactif`, le nombre de lignes planif « sans aucune saisie » et de feuilles non convertibles.

## Critères d'acceptation

### Dernier mois et lignes projet
- **CA-1** : Sur une table dont les `annee_mois` sont `2026-11`, `2026-12` et `2027-01`, le dernier mois des données est `2027-01`, y compris si toutes les lignes de `2027-01` sont à 0 JH.
- **CA-2** : Deux lignes de la table de catégorie `Projets` de même `cle_projet`, de collaborateurs et de pôles différents, forment une seule ligne projet dont les JH par mois sont leurs sommes.
- **CA-3** : Une ligne de catégorie `Activités projets terminés` n'apparaît dans aucune ligne projet, même si son activité contient un code projet.
- **CA-4** : Une ligne projet avec des saisies en `2026-03`, `2026-05` et `2026-08`, et 0 JH en `2026-09`, a `premiere_saisie` = `2026-03` et `derniere_saisie` = `2026-08`.
- **CA-5** : Une ligne projet dont tous les mois sont à 0 JH a `premiere_saisie` et `derniere_saisie` vides et l'alerte `sans saisie`.
- **CA-6** : Avec un dernier mois des données `2026-09`, une ligne projet de dernière saisie `2026-06` a l'alerte `inactif` ; de dernière saisie `2026-07`, aucune alerte.
- **CA-7** : Avec un dernier mois des données `2027-02`, une ligne projet de dernière saisie `2026-11` a l'alerte `inactif` (écart 3) ; de dernière saisie `2026-12`, aucune alerte (écart 2) ; de dernière saisie `2026-02`, l'alerte `inactif` (écart 12, et non 0 comme avec l'ancien calcul modulo 12).
- **CA-8** : Le résultat des alertes est identique quelle que soit la date du jour à laquelle on lance la commande.
- **CA-9** : Une ligne projet dont la somme des JH d'un mois vaut 0,00001 ne porte pas de saisie ce mois-là ; à 0,05, elle en porte une.

### Liste planif
- **CA-10** : Seules les lignes feuilles (`WBS` à un point) dont la charge finale vaut 0 figurent dans la liste ; une ligne groupe à charge 0 et la ligne racine n'y figurent pas.
- **CA-11** : Une charge finale stockée en nombre `0`, ou en texte `0,00j`, est « sans aucune saisie » ; `12,50j` et `0,01` ne le sont pas.
- **CA-12** : Une feuille dont la charge finale est vide, `-` ou `à voir` n'apparaît pas dans la liste et figure dans un avertissement non bloquant qui donne son `WBS`, son libellé et la valeur brute.
- **CA-13** : Le rattachement de la feuille `3.2` est le `Nom` de la ligne groupe de `WBS` `3` ; si aucun groupe `3` n'existe, il est vide.
- **CA-14** : La liste donne, pour chaque ligne, `wbs`, `libelle`, `code`, `objet_cout`, `rattachement`, et son nombre de lignes est égal au nombre annoncé.
- **CA-15** : Si l'onglet `Sciforma` ou l'une des colonnes `WBS`, `Nom`, `REF.Texte_OPC`, `REF.Objet_de_cout`, `Charge finale` manque dans le fichier planif, la commande s'arrête avec un message qui cite l'élément manquant.

### Base de projection OBC
- **CA-16** : Avec un dernier mois des données `2026-09`, la base de projection est `annee_reference` = 2026, `mois_ecoules` = 9, `mois_restants` = 3.
- **CA-17** : Sur une table vide, aucune base de projection n'est produite et la commande ne lève aucune erreur de calcul.

### Contrôles
- **CA-18** : Quand la somme des JH des lignes projet diffère de plus de 0,005 JH de celle des lignes de catégorie `Projets`, la commande s'arrête avec un message qui donne les deux valeurs.
- **CA-19** : Sur un jeu synthétique cohérent, le rapport donne le dernier mois des données, le nombre de lignes projet, de lignes `sans saisie`, de lignes `inactif`, de lignes planif « sans aucune saisie » et de feuilles non convertibles.

### Sécurité (modèle de menaces)
- **CA-20** (M-12) : Une cellule contenant une formule dans une colonne lue du fichier planif arrête la commande ; le message cite le numéro de ligne et la colonne.
- **CA-21** (M-13) : Une ligne de la liste « sans aucune saisie » dont le `libelle` ou le `rattachement` contient, après repli, un nom de collaborateur de la table, l'un de ses mots de trois caractères ou plus, ou un identifiant, déclenche un avertissement non bloquant qui ne cite que son `WBS` et dit que le libellé ou le rattachement « semble citer un collaborateur » ; la ligne reste dans la liste et la commande continue.
- **CA-22** (M-14) : Si le dernier mois des données est postérieur au mois de la date de modification du fichier de charges (date fixée par le test), un avertissement non bloquant donne les deux mois ; la commande continue.

### Règles complémentaires
- **CA-23** : Un fichier planif dont une ligne porte un `WBS` stocké en nombre (`1.1`) arrête la commande ; le message cite le numéro de ligne et la valeur.
- **CA-24** : Un fichier planif dont une ligne porte le `WBS` texte `1.2.3` arrête la commande ; le message cite le numéro de ligne et la valeur.
- **CA-25** : Avec une table contenant des saisies de `2026-10` à `2027-01`, la base de projection est `annee_reference` = 2027, `mois_ecoules` = 1, `mois_restants` = 11 : elle est produite malgré un seul mois écoulé.

## Cas limites et erreurs
- **Deux lignes racine** : l'export actuel en a deux sans `WBS` ; toutes deux sont ignorées.
- **Export de janvier qui contient encore l'année précédente** : la projection de la nouvelle année repose sur un seul mois (CA-25) ; c'est accepté.

## Services
| Service | Changement |
|---|---|
| SRV-004 — Calculer les indicateurs indépendants des filtres | créé |
| SRV-005 — Contrôler les sources (commande) | modifié : rapport complété (section 6) |

## Interfaces et données
Indicateurs embarqués à côté de la table de faits, aucune colonne nominative :

| Élément | Contenu |
|---|---|
| `dernier_mois` | `AAAA-MM` ou vide |
| `lignes_projet` | liste de { `cle_projet`, `code_projet`, `jh_par_mois` ({ `annee_mois` → (`jh_interne`, `jh_at`) }), `premiere_saisie`, `derniere_saisie`, `alerte` } |
| `planif_sans_saisie` | { `fichier_source`, `nombre`, `lignes` : liste de { `wbs`, `libelle`, `code`, `objet_cout`, `rattachement` } } |
| `base_projection_obc` | { `annee_reference`, `mois_ecoules`, `mois_restants` } ou vide |

Le budget OBC est produit par [SPEC-0001](0001-lecture-des-sources-et-table-de-faits.md).

## Impacts
- **Sécurité et données personnelles** : menaces traitées : M-12 à M-14 de [docs/securite/menaces.md](../securite/menaces.md), vérifiées par CA-20 à CA-22. Les libellés planif sont en principe des intitulés d'activités ; un libellé qui cite une personne est signalé par CA-21 (avertissement), la garantie bloquante restant le scan de la page publique. La ré-identification par les lignes projet (projet porté par une seule personne) relève de la version publique (M-15, spec du squelette du site).
- **Tests** : classeurs planif synthétiques construits dans un dossier temporaire, sans horloge réelle (CA-8 se vérifie en fixant deux dates du jour différentes ; CA-22 en fixant la date de modification du fichier de charges).

## Questions ouvertes
Aucune.

## Historique des révisions
| Date | Changement |
|---|---|
| 2026-11-23 | Révision groupée : règle de l'avertissement « semble citer un collaborateur » alignée sur l'implémentation (lignes de la liste « sans aucune saisie » seulement, masqueur de [SPEC-0001](0001-lecture-des-sources-et-table-de-faits.md), message) et CA-21 reformulé ; masquage des onglets et en-têtes du planif cité ; liste `adr` du front matter sur une ligne. |
