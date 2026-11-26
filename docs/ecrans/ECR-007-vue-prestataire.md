---
id: ECR-007
titre: Vue Prestataire
capacite: restitution-des-indicateurs
statut: actif
---

- **Rôle** : ce que fait le personnel externe. On y voit :
  - le nombre de prestataires, leurs JH, les projets qu'ils suivent et leur part dans le département ;
  - leur répartition par regroupement, par groupe d'activité et par catégorie, et leur évolution mensuelle ;
  - le détail par prestataire, d'où l'on ouvre la fiche de chacun ;
  - la part des prestataires dans chaque projet.

  La vue se filtre par mois, pôle OGUR et regroupements. Les règles qui dépendent des données sont dans [SPEC-0009](../specs/0009-vue-prestataire.md).
- **Accès** : **version nominative seulement**. Dans la page publique, la vue n'a pas d'entrée de navigation et n'est jamais construite : aucun de ses éléments n'existe dans le document, et la colonne `est_prestataire` est absente des données ([ADR-0004](../decisions/0004-version-publique-agregee.md)). Son code d'affichage, commun aux deux pages ([ADR-0003](../decisions/0003-livrable-fichier-html-unique.md)), y est présent mais jamais exécuté. Il n'y a pas d'état « accès refusé » ([ECR-001](ECR-001-coquille-du-site.md)).
- **États** :
  - **initial** : tous les mois, tous les pôles, regroupements « Tous », détail trié par JH décroissant. Ces filtres sont propres à la vue. Quand on revient sur la vue, par la navigation ou par le bouton de retour de la Vue Collaborateur, elle retrouve ses filtres et son tri ([ECR-001](ECR-001-coquille-du-site.md) RN-2) ;
  - **sélection vide** : tuiles à 0, répartitions sans part ni barre, détail avec « Aucun prestataire pour cette sélection. ». Le croisement liste encore les projets des collaborateurs internes, à « 0 % », ou affiche « Aucun projet pour cette sélection. » ;
  - **incohérence** : « Écart de cohérence : somme des lignes (X JH) ≠ total (Y JH). » en tête du détail.

  Le chargement, l'erreur de décodage et l'erreur à la construction ou au premier rendu relèvent de la coquille ([ECR-001](ECR-001-coquille-du-site.md) RN-5).

Les données affichées sont calculées par SRV-011 (moteur d'agrégation) sur la table nominative. Cette table est embarquée par SRV-007 et décodée par SRV-012 ; les lignes de prestataire sont celles dont `est_prestataire` est vrai (calculé par SRV-002). Le nom affiché suit [SPEC-0004](../specs/0004-vue-departement.md), section 8.

| Donnée | Libellé | Type et format | Obligatoire | Mode | Source ou destination | Contrôles |
|---|---|---|---|---|---|---|
| `periode` | Période | mêmes options que la Vue Département ([ECR-002](ECR-002-vue-departement.md)) ; choix unique | oui | choix | valeurs : `annee_mois` distincts (SRV-011) ; reçu par SRV-011 (filtre) | — |
| `pole` | Pôle OGUR | mêmes options que la Vue Département, version nominative | oui | choix | valeurs : `pole` distincts non vides (SRV-011) ; reçu par SRV-011 (filtre) | — |
| `perimetre_regroupements` | Regroupements | boutons : Tous, CDV numérotées, Hors CDV ; s'applique à tous les éléments ; « CDV numérotées » retient toute ligne de `cdv` non vide, CDV 10 et au-delà comprises ([SPEC-0009](../specs/0009-vue-prestataire.md) CA-4) | oui | choix | reçu par SRV-011 (filtre sur `cdv` vide ou non) | — |
| `indication_periode` | — | « Chiffres cumulés sur les N mois disponibles. » ou « Chiffres du mois sélectionné uniquement (l'évolution mensuelle reste sur toute la période). » | oui | affichage | nombre de mois : SRV-011 | — |
| `nb_prestataires` | Prestataires distincts | entier | — | affichage | compte des `id_collaborateur` distincts des lignes de prestataire | — |
| `total_jh` | Total JH | JH, une décimale | — | affichage | somme sur les lignes de prestataire | — |
| `projets_suivis` | Projets suivis | « N • X JH » | — | affichage | `cle_projet` distinctes et Total JH des lignes de prestataire de `est_projet` vrai | — |
| `part_departement` | Part du département | pourcentage entier | — | affichage | Total JH des lignes de prestataire / Total JH de toutes les lignes, mêmes filtres | — |
| `repartition_parents` | Répartition par regroupement | barres horizontales, une série (Total JH), une barre par `parent` de total non nul, ordre `ordre_parent`, couleur du `parent` ; non cliquables | — | affichage | regroupement par `parent` ; ordre calculé par SRV-007 | — |
| `repartition_groupes` | Répartition par groupe d'activité | camembert de la Vue Département, sur les lignes de prestataire | — | affichage | regroupement par `groupe_activite` | — |
| `repartition_categories` | Répartition Projets / Activités projets terminés / Autres activités | camembert de la Vue Collaborateur ([ECR-006](ECR-006-vue-collaborateur.md)) | — | affichage | regroupement par `rang_categorie` (SRV-007) et `categorie` | — |
| `evolution` | Évolution mensuelle | barres empilées JH interne / JH AT par `annee_mois` de la table ; suit le pôle et les regroupements, pas la période | — | affichage | regroupement par `annee_mois` | — |
| `detail_prestataires` | Détail par prestataire | Prestataire (nom affiché tel quel, préfixe « Prestataire, » compris, lien « → », infobulle « Ouvrir la fiche collaborateur »), Pôle OGUR (pôles distincts), CDV / rattachement principal, Nombre de projets, JH ; triable sauf CDV / rattachement principal ; aucune ligne dépliable | — | affichage | regroupement par `id_collaborateur` des lignes de prestataire ; rattachement principal : `parent` de plus grand Total JH strictement positif | — |
| `croisement` | Croisement prestataire × projet | Code, Projet (tronqué, infobulle), CDV / rattachement (tronqué, infobulle ; « plusieurs »), Total JH, JH prestataires, Part prestataires ; tri par part décroissante ; projets de Total JH strictement positif | — | affichage | regroupement par `cle_projet` des lignes de `est_projet` vrai qui passent les filtres, avec et sans filtre `est_prestataire` ; `libelle_projet` calculé par SRV-007 | — |

| Action | Disponible si | Déclenche | Suite |
|---|---|---|---|
| Choisir une période | — | SRV-011 | RN-1 |
| Choisir un pôle | — | SRV-011 | RN-1 |
| Choisir un périmètre de regroupements | — | SRV-011 | RN-2 |
| Cliquer un en-tête triable du détail | — | — | RN-3 |
| Cliquer le nom d'un prestataire | — | ouverture de la Vue Collaborateur ([ECR-001](ECR-001-coquille-du-site.md) RN-6) | RN-4 |
| Cliquer une entrée de légende d'un graphique | — | — | RN-5 |
| Cliquer « Télécharger » ou « Copier » sur Répartition par regroupement, Répartition par groupe d'activité, Répartition Projets / Activités projets terminés / Autres activités ou Évolution mensuelle | — | SRV-013 | [ECR-001](ECR-001-coquille-du-site.md) RN-7, ECR-001 RN-8, ECR-001 RN-9 ou ECR-001 RN-11 |
| Cliquer « Exporter en Excel » sur « Détail par prestataire » | — | SRV-014 (un niveau, nom affiché sans la flèche « → ») | [ECR-001](ECR-001-coquille-du-site.md) RN-10 ou ECR-001 RN-11 |

## Contrôles de surface
Aucun : la vue ne comporte que des listes et des boutons de choix fermés, sans saisie libre.

## Règles de navigation
| Id | Événement | Condition | Vers |
|---|---|---|---|
| **RN-1** | Changement de période ou de pôle | — | reste sur la vue ; tuiles, répartitions, détail, croisement et indication recalculés ; le pôle recalcule aussi l'évolution mensuelle, que la période ne change pas ; le tri du détail est conservé |
| **RN-2** | Changement de périmètre de regroupements | — | reste sur la vue ; tous les éléments sont recalculés, l'évolution mensuelle comprise ; le tri du détail est conservé |
| **RN-3** | Clic sur un en-tête triable du détail | — | reste sur la vue ; tri par cette colonne (premier clic croissant pour Prestataire et Pôle OGUR, décroissant pour Nombre de projets et JH), ordre inversé à chaque nouveau clic ; à valeur égale, rangement par nom affiché puis par `id_collaborateur` |
| **RN-4** | Clic sur le nom d'un prestataire | — | Vue Collaborateur ([ECR-006](ECR-006-vue-collaborateur.md) RN-6), qui devient la vue active : le prestataire (`id_collaborateur`) y est choisi, avec la période de la Vue Prestataire ; le bouton « ← Retour à la vue Prestataire » y est affiché ; la Vue Prestataire garde ses filtres et son tri |
| **RN-5** | Clic sur une entrée de légende | — | reste sur la vue ; la série ou la part correspondante est masquée ou réaffichée dans ce graphique ; tuiles et tableaux inchangés |

## Historique
| Spec | Changement |
|---|---|
| [SPEC-0009](../specs/0009-vue-prestataire.md) | Création |
| [SPEC-0009](../specs/0009-vue-prestataire.md) | Décisions de l'utilisateur intégrées (2026-11-17) : libellés confirmés ; nom affiché tel quel ; code présent mais jamais exécuté dans la page publique |
| [SPEC-0010](../specs/0010-exports-image-et-excel-dans-le-navigateur.md) | Boutons « Télécharger » et « Copier » sur les quatre graphiques, « Exporter en Excel » sur le détail par prestataire (le croisement n'en a pas) ; issues communes [ECR-001](ECR-001-coquille-du-site.md) RN-7 à ECR-001 RN-11 |
| [SPEC-0009](../specs/0009-vue-prestataire.md) | Révision du 2026-11-23 (alignement sur l'implémentation) : RN-3 précisée (départage à valeur égale) ; « CDV (1-9) » : CDV 10 comprise, intitulé à corriger ; aucun nom de personne dans le nom des fichiers exportés de la vue ([SPEC-0010](../specs/0010-exports-image-et-excel-dans-le-navigateur.md) CA-46) |
| [SPEC-0009](../specs/0009-vue-prestataire.md) | Révision du 2026-11-24 : option « CDV (1-9) » renommée « CDV numérotées » (donnée `perimetre_regroupements`, [SPEC-0009](../specs/0009-vue-prestataire.md) CA-4) |
