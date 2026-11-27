---
id: ECR-006
titre: Vue Collaborateur
capacite: restitution-des-indicateurs
statut: actif
---

- **Rôle** : fiche d'un collaborateur. On y voit :
  - ses JH, sa part AT et la répartition de ses JH entre trois catégories exclusives : Projets, Activités projets terminés, Autres activités ;
  - le détail de chaque catégorie ;
  - son évolution mensuelle ;
  - sa répartition par regroupement (Parent) ;
  - le détail de ses JH par regroupement, puis par activité, mois par mois.

  La vue se filtre par mois seulement : elle n'a ni filtre Pôle OGUR, ni filtre Regroupements. Les règles qui dépendent des données sont dans [SPEC-0008](../specs/0008-vue-collaborateur.md).
- **Accès** : **version nominative seulement**. Dans la page publique, la vue n'a pas d'entrée de navigation et n'est jamais construite : aucun de ses éléments n'existe dans le document, et aucune donnée ne l'alimente ([ADR-0004](../decisions/0004-version-publique-agregee.md)). Son code d'affichage, commun aux deux pages ([ADR-0003](../decisions/0003-livrable-fichier-html-unique.md)), y est présent mais jamais exécuté. Dans la page nominative, la fiche s'ouvre par sa liste, par le classement de la Vue Département et par le nom d'un prestataire ; les lignes de collaborateur des dépliages des autres vues ne l'ouvrent pas. Dans la page nominative, tout destinataire voit la fiche de tout collaborateur ; il n'y a pas d'état « accès refusé » ([ECR-001](ECR-001-coquille-du-site.md)). La vue est aussi réutilisée dans la page individuelle ([ECR-008](ECR-008-page-individuelle.md)), sous le nom « Mes indicateurs ». Elle y porte sur les seules lignes du titulaire, dont les colonnes d'affichage (libellé de projet, rangs) sont calculées sur ces seules lignes, sans liste Collaborateur, sans état « aucun collaborateur choisi », sans bouton de retour et sans bouton d'export ([SPEC-0012](../specs/0012-export-individuel-par-collaborateur.md)).
- **États** :
  - **aucun collaborateur choisi** (état initial) : filtres et message « Choisissez un collaborateur dans la liste. », sans tuile, graphique ni détail ; période « Tous les mois (cumulé) », panneaux fermés, blocs repliés ;
  - **fiche** : un collaborateur est choisi. Quand on revient sur la vue, elle retrouve le collaborateur, la période, les panneaux et les dépliages ([ECR-001](ECR-001-coquille-du-site.md) RN-2) ;
  - **sélection vide** (collaborateur sans ligne dans le mois choisi) : tuiles à 0, tuiles de catégorie à « 0 • 0,0 JH », camembert et répartition sans part ni barre, détail avec « Aucune donnée pour cette sélection. ». L'évolution mensuelle reste affichée ;
  - **incohérence** : « Écart de cohérence : somme des lignes (X JH) ≠ total (Y JH). » au niveau concerné (panneau, détail, bloc).

  Le chargement, l'erreur de décodage et l'erreur à la construction ou au premier rendu relèvent de la coquille ([ECR-001](ECR-001-coquille-du-site.md) RN-5).

Les données affichées sont calculées par SRV-011 (moteur d'agrégation) sur la table nominative. Cette table est embarquée par SRV-007 et décodée par SRV-012. Le nom affiché suit [SPEC-0004](../specs/0004-vue-departement.md), section 8.

| Donnée | Libellé | Type et format | Obligatoire | Mode | Source ou destination | Contrôles |
|---|---|---|---|---|---|---|
| `collaborateur` | Collaborateur | liste de choix native, sans champ de recherche (saut au nom par ses premières lettres) : « — Choisir un collaborateur — », puis un nom affiché par `id_collaborateur` de la table, ordre alphabétique ; homonymes suivis de « (<identifiant>) » | non | choix | valeurs : `id_collaborateur` distincts et nom de leur saisie la plus récente (SRV-011) ; reçu par SRV-011 (filtre sur `id_collaborateur`) | — |
| `periode` | Période | mêmes options que la Vue Département ([ECR-002](ECR-002-vue-departement.md)) ; choix unique | oui | choix | valeurs : `annee_mois` distincts (SRV-011) ; reçu par SRV-011 (filtre) | — |
| `indication_periode` | — | « Chiffres cumulés sur les N mois disponibles. » ou « Chiffres du mois sélectionné uniquement (l’évolution mensuelle d’un collaborateur reste sur toute la période). » | oui | affichage | nombre de mois : SRV-011 | — |
| `total_jh`, `jh_interne`, `jh_at`, `part_at` | Total JH, JH interne, JH AT (externe), Part AT | JH, une décimale ; pourcentage entier | — | affichage | sommes sur la sélection | — |
| `categories` | valeur de `categorie` : « Projets », « Activités projets terminés », « Autres activités » | trois tuiles cliquables « N • X JH », ordre `rang_categorie` ; une catégorie sans ligne dans la sélection garde sa tuile, libellée d'après la liste `categories` du bloc | — | affichage | N : `cle_projet` distinctes (lignes de `est_projet` vrai) ou `activite` distinctes ; X : Total JH ; `rang_categorie` et liste `categories` (rang, libellé ; version nominative seulement) préparés par SRV-007 | — |
| `panneau_projets` | Projets | Code, Projet, Total JH, colonnes de mois ; groupes par Rattachement (en-tête coloré, « plusieurs » en dernier sur fond neutre) | — | affichage | SRV-011 ; `libelle_projet`, `ordre_parent` calculés par SRV-007 | — |
| `panneau_activites` | Activités projets terminés ; Autres activités | Activité, Regroupement (« plusieurs » le cas échéant), Total JH, colonnes de mois ; tri par Total JH décroissant | — | affichage | SRV-011 | — |
| `evolution` | Évolution mensuelle | barres empilées JH interne / JH AT par `annee_mois` de la table ; total au sommet, masqué au-delà de 12 barres ; tous les mois | — | affichage | regroupement par `annee_mois` des lignes du collaborateur | — |
| `repartition_parents` | Répartition par regroupement (Parent) | barres horizontales empilées JH interne / JH AT par `parent` de total non nul, ordre `ordre_parent` ; non cliquables | — | affichage | regroupement par `parent` | — |
| `repartition_categories` | Répartition Projets / Activités projets terminés / Autres activités | camembert, une part par catégorie strictement positive ; couleurs `--rose-vif`, `--taupe`, `--bleu-acier` selon `rang_categorie` ; étiquettes masquées sous 3 % | — | affichage | regroupement par `rang_categorie` et `categorie` | — |
| `retour_prestataire` | ← Retour à la vue Prestataire | bouton ; affiché seulement quand la fiche a été ouverte depuis la Vue Prestataire, jusqu'au choix d'un autre collaborateur ou à l'ouverture d'une fiche depuis une autre vue ([SPEC-0009](../specs/0009-vue-prestataire.md), section 8) | non | affichage | provenance transmise par la Vue Prestataire ([ECR-007](ECR-007-vue-prestataire.md) RN-4) | — |
| `detail_regroupement` | Détail par regroupement (Parent) | blocs repliables par `parent` (en-tête : `parent`, « X JH (Y int. / Z AT) », couleur de la CDV ou du groupe) ; lignes : Activité, Objet de coût, JH interne, JH AT, Total JH, colonnes de mois | — | affichage | regroupement par `parent` puis `activite` | — |

| Action | Disponible si | Déclenche | Suite |
|---|---|---|---|
| Choisir un collaborateur | — | SRV-011 | RN-1 |
| Choisir l'option initiale de la liste | un collaborateur est choisi | — | RN-7 |
| Choisir une période | — | SRV-011 | RN-2 |
| Cliquer une tuile de catégorie | un collaborateur est choisi | SRV-011 (lignes du panneau) | RN-3 |
| Cliquer l'en-tête d'un bloc du détail | un collaborateur est choisi | — | RN-4 |
| Cliquer une entrée de légende d'un graphique | un collaborateur est choisi | — | RN-5 |
| Arrivée depuis une autre vue (ligne du classement de la Vue Département, nom d'un prestataire de la Vue Prestataire) | version nominative | SRV-011 | RN-6 |
| Cliquer « ← Retour à la vue Prestataire » | bouton affiché | ouverture de la Vue Prestataire ([ECR-001](ECR-001-coquille-du-site.md) RN-6) | RN-8 |
| Cliquer « Télécharger » ou « Copier » sur Évolution mensuelle, Répartition par regroupement (Parent) ou Répartition Projets / Activités projets terminés / Autres activités | un collaborateur est choisi | SRV-013 ; le nom du collaborateur choisi entre dans le nom du fichier, suffixé `_NOMINATIF` | [ECR-001](ECR-001-coquille-du-site.md) RN-7, ECR-001 RN-8, ECR-001 RN-9 ou ECR-001 RN-11 |
| Cliquer « Exporter en Excel » sur « Détail par regroupement (Parent) » | un collaborateur est choisi | SRV-014 (niveau visible : en-têtes de bloc, activités des blocs dépliés) | [ECR-001](ECR-001-coquille-du-site.md) RN-10 ou ECR-001 RN-11 |
| Cliquer « Exporter en Excel » dans l'en-tête d'un panneau ouvert (Projets, Activités projets terminés, Autres activités) | panneau ouvert | SRV-014 (liste complète, premier niveau ; colonne « Rattachement » ajoutée en tête pour Projets) | [ECR-001](ECR-001-coquille-du-site.md) RN-10 ou ECR-001 RN-11 |

## Contrôles de surface
Aucun : la vue ne comporte que des listes de choix fermées, sans saisie libre.

## Règles de navigation
| Id | Événement | Condition | Vers |
|---|---|---|---|
| **RN-1** | Choix d'un collaborateur dans la liste | — | reste sur la vue ; tuiles, panneaux ouverts, graphiques et détail recalculés pour ce collaborateur ; les panneaux ouverts et les blocs dépliés qui existent encore le restent ; le bouton de retour disparaît |
| **RN-2** | Changement de période | un collaborateur est choisi | reste sur la vue ; tout est recalculé, sauf l'évolution mensuelle ; indication mise à jour ; les panneaux ouverts et les blocs dépliés qui existent encore le restent. Sans collaborateur choisi, seule l'indication change |
| **RN-3** | Clic sur une tuile de catégorie | — | reste sur la vue ; son panneau s'ouvre sous les tuiles, ou se ferme s'il était ouvert ; les autres panneaux gardent leur état |
| **RN-4** | Clic sur l'en-tête d'un bloc du détail | — | reste sur la vue ; le bloc se déplie (ses activités) ou se replie |
| **RN-5** | Clic sur une entrée de légende | — | reste sur la vue ; la série ou la part correspondante est masquée ou réaffichée dans ce graphique ; tuiles et détail inchangés |
| **RN-6** | Arrivée depuis une autre vue | clic sur une ligne du classement de la Vue Département ([ECR-002](ECR-002-vue-departement.md) RN-10) ou sur le nom d'un prestataire ([ECR-007](ECR-007-vue-prestataire.md) RN-4) | la vue s'affiche ([ECR-001](ECR-001-coquille-du-site.md) RN-6) ; le collaborateur de la ligne est choisi dans la liste ; la période prend celle de la vue d'origine ; la fiche est celle que donnerait le même choix dans la liste. Le bouton « ← Retour à la vue Prestataire » s'affiche si l'on vient de la Vue Prestataire, et disparaît sinon |
| **RN-7** | Choix de l'option initiale « — Choisir un collaborateur — » | — | reste sur la vue, dans l'état « aucun collaborateur choisi » ; la période est conservée ; le bouton de retour disparaît |
| **RN-8** | Clic sur « ← Retour à la vue Prestataire » | bouton affiché | Vue Prestataire ([ECR-007](ECR-007-vue-prestataire.md)), qui devient la vue active, dans l'état où on l'a quittée (filtres, tri) ; la Vue Collaborateur garde sa fiche |

## Historique
| Spec | Changement |
|---|---|
| [SPEC-0008](../specs/0008-vue-collaborateur.md) | Création |
| [SPEC-0008](../specs/0008-vue-collaborateur.md) | Décisions de l'utilisateur intégrées (2026-11-17) : liste de choix native sans champ de recherche ; ni filtre pôle ni filtre regroupements ; accès limité à la liste, au classement de la Vue Département et à la Vue Prestataire ; code présent mais jamais exécuté dans la page publique |
| [SPEC-0009](../specs/0009-vue-prestataire.md) | Arrivée depuis la Vue Prestataire (RN-6 étendue) ; donnée `retour_prestataire` et règle RN-8 (retour à la Vue Prestataire) ; RN-1 et RN-7 : le bouton de retour disparaît au choix d'un autre collaborateur |
| [SPEC-0010](../specs/0010-exports-image-et-excel-dans-le-navigateur.md) | Boutons « Télécharger » et « Copier » sur les trois graphiques, « Exporter en Excel » sur le détail et dans l'en-tête des trois panneaux, affichés seulement quand un collaborateur est choisi ; issues communes [ECR-001](ECR-001-coquille-du-site.md) RN-7 à ECR-001 RN-11 |
| [SPEC-0012](../specs/0012-export-individuel-par-collaborateur.md) | Vue réutilisée dans la page individuelle ([ECR-008](ECR-008-page-individuelle.md), « Mes indicateurs ») : titulaire fixé, ni liste, ni bouton de retour, ni bouton d'export ; vue inchangée dans la page nominative |
| [SPEC-0008](../specs/0008-vue-collaborateur.md) | Révision du 2026-11-23 (alignement sur l'implémentation) : donnée `categories` : libellé d'une tuile sans ligne tiré de la liste `categories` du bloc nominatif |
