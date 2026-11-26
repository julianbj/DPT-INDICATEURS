---
id: ECR-002
titre: Vue Département
capacite: restitution-des-indicateurs
statut: actif
---

- **Rôle** : vue d'ensemble des JH saisis par le département. On y voit leur total, leur répartition par groupe d'activité et par regroupement (Parent), leur évolution mensuelle et le détail par regroupement et par activité, filtrés par mois et par pôle OGUR. Les règles qui dépendent des données sont dans [SPEC-0004](../specs/0004-vue-departement.md).
- **Accès** : tout destinataire de la page ([ECR-001](ECR-001-coquille-du-site.md)).
  - Version nominative : le niveau collaborateur du tableau et le classement des collaborateurs y figurent.
  - Version publique : ces deux éléments sont **absents du HTML** ; la colonne Effectif des activités affiche « — » et les activités ne se déplient pas.
  - Page individuelle ([ECR-008](ECR-008-page-individuelle.md), [SPEC-0012](../specs/0012-export-individuel-par-collaborateur.md)) : la vue est réutilisée deux fois, en mode public, sur la composition publique complète embarquée (la même que celle de la page publique) et sans bouton d'export. Elle n'a pas de filtre Pôle : le pôle est fixé à celui du titulaire dans « Mon équipe », et à « Tous les pôles OGUR » dans « Notre département ».
- **États** :
  - **initial** : tous les mois, tous les pôles, tous les regroupements, aucune ligne dépliée ; ces filtres sont propres à la vue ;
  - **sélection vide** : tuiles à 0 (sauf la tuile Effectif, à « — » en version publique quand le pôle choisi est `Autres pôles`), graphiques vides, tableau avec « Aucune donnée pour cette sélection. », classement vide ;
  - **incohérence** : ligne « Écart de cohérence : somme des lignes (X JH) ≠ total (Y JH). » dans le tableau.

  Le chargement, l'erreur de décodage et l'erreur au premier rendu relèvent de la coquille ([ECR-001](ECR-001-coquille-du-site.md)).

Toutes les données affichées sont calculées par SRV-011 (moteur d'agrégation) sur la table embarquée par SRV-007 et décodée par SRV-012, sauf mention contraire.

| Donnée | Libellé | Type et format | Obligatoire | Mode | Source ou destination | Contrôles |
|---|---|---|---|---|---|---|
| `periode` | Période | liste : « Tous les mois (cumulé) », puis chaque `annee_mois` (`Septembre 2026`), dans l'ordre chronologique ; en version publique, les seuls mois publiés ([SPEC-0003](../specs/0003-squelette-du-site-et-livrables-html.md), section 4, [ADR-0006](../decisions/0006-mois-non-publies-et-portee-du-scan.md)) | oui | choix | valeurs : `annee_mois` distincts (SRV-011) ; reçu par SRV-011 (filtre) | — |
| `pole` | Pôle OGUR | liste : « Tous les pôles OGUR », puis chaque pôle, trié segment par segment ; en version publique, chaque pôle publié au moins un mois, puis `Autres pôles` en dernier s'il est publié au moins un mois ; jamais le libellé public vide ([SPEC-0004](../specs/0004-vue-departement.md), section 1) | oui | choix | valeurs : `pole` distincts non vides (SRV-011 ; libellés publics composés par SRV-006 en version publique) ; reçu par SRV-011 (filtre) | — |
| `perimetre_regroupements` | Regroupements | boutons : Tous, CDV numérotées, Hors CDV ; « CDV numérotées » retient toute ligne de `cdv` non vide, CDV 10 et au-delà comprises ([SPEC-0004](../specs/0004-vue-departement.md) CA-38) | oui | choix | reçu par SRV-011 (filtre sur `cdv` vide ou non) ; graphique par regroupement et tableau seulement | — |
| `indication_periode` | — | « Chiffres cumulés sur les N mois disponibles. » ou « Chiffres du mois sélectionné uniquement (le graphique d'évolution reste sur toute la période). » | oui | affichage | nombre de mois : SRV-011 | — |
| `mention_cumul_partiel` | — | version publique, en cumul, quand le pôle choisi n'est pas publié tous les mois : « Cumul limité aux mois publiés pour ce pôle (Août 2026 à Septembre 2026) » si ses mois publiés se suivent (un seul mois : « (Août 2026) »), sinon « … (n mois sur m) » ; absente sinon ([SPEC-0004](../specs/0004-vue-departement.md), section 1) | non | affichage | mois publiés : `annee_mois` distincts des lignes du pôle choisi (SRV-011) ; mois disponibles : ceux du filtre Période | — |
| `total_jh` | Total JH | JH, une décimale | — | affichage | somme `jh_interne` + `jh_at` | — |
| `jh_interne` | JH interne | JH, une décimale | — | affichage | somme `jh_interne` | — |
| `jh_at` | JH AT (externe) | JH, une décimale | — | affichage | somme `jh_at` | — |
| `part_at` | Part AT | pourcentage entier | — | affichage | JH AT / Total JH | — |
| `effectif` | Effectif | entier ; « — » en version publique quand le pôle choisi est `Autres pôles`, même si la sélection est vide | — | affichage | nominatif : compte des `id_collaborateur` distincts (SRV-011) ; public : effectif précalculé (SRV-006, via SRV-007), aucun pour `Autres pôles` | — |
| `nb_regroupements` | Regroupements (Parent) | entier | — | affichage | compte des `parent` distincts | — |
| `nb_activites` | Activités / projets | entier | — | affichage | compte des `activite` distinctes | — |
| `repartition_groupes` | Répartition par groupe d'activité | camembert : une part par groupe de total non nul, puis « Non classé » ; étiquette valeur et pourcentage, masquée sous 3 % ; total sous le graphique | — | affichage | regroupement sur `groupe_activite` | — |
| `repartition_parents` | Répartition par regroupement (Parent) | barres horizontales empilées JH interne / JH AT, une par `parent` de total non nul, ordre `ordre_parent` | — | affichage | regroupement sur `parent` ; ordre calculé par SRV-007 | — |
| `evolution` | Évolution mensuelle | barres verticales empilées JH interne / JH AT par `annee_mois`, total au sommet (masqué au-delà de 12 barres) ; filtré par pôle seulement | — | affichage | regroupement sur `annee_mois` | — |
| `detail_regroupement` | Détail par regroupement (Parent) | tableau à trois niveaux (regroupement, activité, collaborateur), lignes de total nul omises à chaque niveau ; les lignes de collaborateur n'ouvrent pas la fiche (seul le classement l'ouvre, RN-10) ; colonnes de mois : voir [SPEC-0004](../specs/0004-vue-departement.md), section 6 | — | affichage | regroupement sur `regroupement_departement` (calculé par SRV-007), puis `activite`, puis `id_collaborateur` | — |
| `classement` | Classement des collaborateurs | tableau : Collaborateur, JH interne, JH AT, Total JH, barre de répartition ; version nominative seulement | — | affichage | regroupement sur `id_collaborateur` ; nom affiché : `nom` de la saisie la plus récente du collaborateur ([SPEC-0004](../specs/0004-vue-departement.md), section 8) | — |

| Action | Disponible si | Déclenche | Suite |
|---|---|---|---|
| Choisir une période | — | SRV-011 | RN-1 |
| Choisir un pôle | — | SRV-011 | RN-1 |
| Choisir un périmètre de regroupements | — | SRV-011 | RN-2 |
| Cliquer une ligne de regroupement | — | SRV-011 (activités) | RN-3 |
| Cliquer une ligne d'activité | version nominative | SRV-011 (collaborateurs) | RN-4 |
| Cliquer un en-tête de colonne triable | niveau 2 ou 3 déplié | — | RN-5 |
| Cliquer une barre de « Répartition par regroupement » | — | — | RN-6 ou RN-7 |
| Cliquer une entrée de légende d'un graphique | — | — | RN-8 |
| Cliquer une ligne du classement | version nominative | ouverture de la Vue Collaborateur ([ECR-001](ECR-001-coquille-du-site.md) RN-6) | RN-10 |
| Cliquer « Télécharger » ou « Copier » sur Répartition par groupe d'activité, Répartition par regroupement (Parent) ou Évolution mensuelle | — | SRV-013 | [ECR-001](ECR-001-coquille-du-site.md) RN-7, ECR-001 RN-8, ECR-001 RN-9 ou ECR-001 RN-11 |
| Cliquer « Exporter en Excel » sur « Détail par regroupement (Parent) » | — | SRV-014 (niveau visible : regroupements, activités et, en version nominative, collaborateurs dépliés) | [ECR-001](ECR-001-coquille-du-site.md) RN-10 ou ECR-001 RN-11 |

## Contrôles de surface
Aucun : la vue ne comporte que des listes de choix fermées, sans saisie libre.

## Règles de navigation
| Id | Événement | Condition | Vers |
|---|---|---|---|
| **RN-1** | Changement de période ou de pôle | — | reste sur la vue ; tuiles, graphiques, tableau, classement, indication et mention de cumul partiel recalculés ; les lignes dépliées qui existent encore restent dépliées |
| **RN-2** | Changement de périmètre de regroupements | — | reste sur la vue ; seuls le graphique par regroupement et le tableau sont recalculés |
| **RN-3** | Clic sur une ligne de regroupement | — | reste sur la vue ; la ligne se déplie (liste à plat de ses activités) ou se replie |
| **RN-4** | Clic sur une ligne d'activité | version nominative | reste sur la vue ; l'activité se déplie (ses collaborateurs) ou se replie. En version publique, la ligne n'est pas cliquable |
| **RN-5** | Clic sur un en-tête triable | — | reste sur la vue ; tri par cette colonne : au premier clic, ordre alphabétique croissant pour une colonne de texte (Activité, Objet de coût), décroissant pour une colonne de nombres (Effectif, JH interne, JH AT, Total JH ; au niveau 3, seules JH interne, JH AT et Total JH sont triables) ; ordre inversé à chaque nouveau clic sur la colonne de tri en cours ; à valeur égale, rangement par libellé ; s'applique à tous les niveaux dépliés de même rang |
| **RN-6** | Clic sur une barre | la ligne de même `regroupement_departement` existe dans le tableau | reste sur la vue ; la ligne se déplie si elle ne l'était pas, défile jusqu'à être visible et reste surlignée 2,6 secondes ou jusqu'au clic suivant |
| **RN-7** | Clic sur une barre | la ligne n'existe pas avec les filtres actifs | reste sur la vue ; message temporaire « Cette ligne n'est pas visible avec les filtres actuels. » |
| **RN-8** | Clic sur une entrée de légende | — | reste sur la vue ; la série ou la part correspondante est masquée ou réaffichée dans ce graphique ; tuiles et tableau inchangés |
| ~~**RN-9**~~ | ~~Clic sur une ligne du classement~~ | ~~—~~ | ~~reste sur la vue, sans effet (la Vue Collaborateur n'est pas encore livrée)~~ ; retirée par [SPEC-0008](../specs/0008-vue-collaborateur.md), remplacée par RN-10 |
| **RN-10** | Clic sur une ligne du classement | version nominative | Vue Collaborateur ([ECR-006](ECR-006-vue-collaborateur.md) RN-6), qui devient la vue active : le collaborateur de la ligne (`id_collaborateur`) y est choisi, avec la période choisie dans la Vue Département ; les filtres, dépliages et tris de la Vue Département sont conservés pour le retour ([ECR-001](ECR-001-coquille-du-site.md) RN-2) |

## Historique
| Spec | Changement |
|---|---|
| [SPEC-0004](../specs/0004-vue-departement.md) | Création |
| [SPEC-0004](../specs/0004-vue-departement.md) | Révision du 2026-11-13 : activités de total nul omises au niveau 2 ; filtre Période public limité aux mois publiés ([ADR-0006](../decisions/0006-mois-non-publies-et-portee-du-scan.md)) |
| [SPEC-0008](../specs/0008-vue-collaborateur.md) | Lignes du classement cliquables : elles ouvrent la fiche du collaborateur dans la Vue Collaborateur ; RN-9 retirée, remplacée par RN-10 ; les lignes de collaborateur du tableau (niveau 3) n'ouvrent pas la fiche |
| [SPEC-0010](../specs/0010-exports-image-et-excel-dans-le-navigateur.md) | Boutons « Télécharger » et « Copier » sur les trois graphiques, « Exporter en Excel » sur le tableau ; le classement n'a pas de bouton d'export ; issues communes [ECR-001](ECR-001-coquille-du-site.md) RN-7 à ECR-001 RN-11 |
| [SPEC-0004](../specs/0004-vue-departement.md) | Révision du 2026-11-23 (alignement sur l'implémentation) : RN-5 précisée (sens du premier clic, en-têtes triables du niveau 3, départage) ; « CDV (1-9) » : CDV 10 comprise, intitulé à corriger |
| [SPEC-0004](../specs/0004-vue-departement.md) | Révision du 2026-11-24 : option « CDV (1-9) » renommée « CDV numérotées » (donnée `perimetre_regroupements`, [SPEC-0004](../specs/0004-vue-departement.md) CA-38) |
| [SPEC-0012](../specs/0012-export-individuel-par-collaborateur.md) | Vue réutilisée en mode public dans la page individuelle ([ECR-008](ECR-008-page-individuelle.md), « Mon équipe » et « Notre département ») : pôle fixé, sans filtre Pôle ni bouton d'export ; vue inchangée dans les deux pages |
