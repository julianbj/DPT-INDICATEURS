---
id: ECR-004
titre: Vue Projet
capacite: restitution-des-indicateurs
statut: actif
---

- **Rôle** : état du portefeuille de projets. On y voit le volume des projets, les nouveautés du mois, les études, les projets inactifs depuis trois mois ou plus, les lignes planifiées sans aucune charge, le partage Hors Socle / PRARCH, l'activité par mois, et le détail des projets groupé par CDV avec leurs alertes. La vue se filtre par CDV (premier niveau), mois et pôle OGUR. Les règles qui dépendent des données sont dans [SPEC-0006](../specs/0006-vue-projet.md).
- **Accès** : tout destinataire de la page ([ECR-001](ECR-001-coquille-du-site.md)).
  - Version nominative : les collaborateurs d'un projet, d'une nouveauté, d'un projet inactif ou d'une étude se déplient.
  - Version publique : aucun dépliage de collaborateurs, aucun chevron, **niveau collaborateur absent du HTML** ; la colonne Collaborateurs affiche « — ». Tuiles cliquables et panneaux sont conservés.
- **États** :
  - **initial** : « Toutes les CDV », tous les mois, tous les pôles, aucun badge, panneaux fermés, blocs repliés, champ de recherche vide, lignes projet triées par Total JH décroissant ; ces filtres sont propres à la vue ; quand on revient sur la vue, elle retrouve ses filtres, panneaux, dépliages, tri et recherche ([ECR-001](ECR-001-coquille-du-site.md) RN-2) ;
  - **sélection vide** : tuiles à 0 (sauf Sans aucune saisie (planif), qui ne dépend d'aucun filtre), répartitions avec « Aucune donnée pour cette sélection. », graphiques par mois vides, tableau avec « Aucun projet pour cette sélection. », panneau vide avec « Aucune ligne. » ;
  - **recherche sans résultat** : « Aucun projet trouvé. » à la place des blocs, compteur « 0 projet(s) trouvé(s) » ;
  - **incohérence** : ligne « Écart de cohérence : somme des lignes (X JH) ≠ total (Y JH). » au niveau concerné (tableau, projet déplié, panneau Études, étude dépliée).

  Le chargement, l'erreur de décodage et l'erreur au premier rendu relèvent de la coquille ([ECR-001](ECR-001-coquille-du-site.md)).

Les données affichées sont calculées par SRV-011 (moteur d'agrégation) sur la table embarquée par SRV-007 et décodée par SRV-012, sauf mention contraire. Les indicateurs de projet (`dernier_mois`, `lignes_projet`, `planif_sans_saisie`) sont calculés par SRV-004 (en version publique, recalculés par SRV-006 sur les mois publiés), embarqués par SRV-007 et décodés par SRV-012.

| Donnée | Libellé | Type et format | Obligatoire | Mode | Source ou destination | Contrôles |
|---|---|---|---|---|---|---|
| `cdv` | CDV | liste : « Toutes les CDV », puis chaque `parent` portant une ligne de projet, ordre `ordre_parent`, libellé « CDV <n> » ou `parent` | oui | choix | valeurs : `parent` distincts des lignes de `est_projet` vrai (SRV-011) ; reçu par SRV-011 (filtre sur `parent`) | — |
| `badge_cdv` | — | libellé de l'option choisie sur une pastille à la couleur de la CDV ou du groupe d'activité ; absent avec « Toutes les CDV » | non | affichage | `cdv` et `groupe_activite` du `parent` choisi | — |
| `periode` | Période | mêmes options que la Vue Département ([ECR-002](ECR-002-vue-departement.md)) ; choix unique | oui | choix | valeurs : `annee_mois` distincts (SRV-011) ; reçu par SRV-011 (filtre) ; fixe le mois de référence des Nouveautés | — |
| `pole` | Pôle OGUR | mêmes options que la Vue Département ; en version publique, libellés publics, `Autres pôles` en dernier, jamais le libellé vide | oui | choix | valeurs : `pole` distincts non vides (SRV-011 ; libellés publics composés par SRV-006) ; reçu par SRV-011 (filtre) | — |
| `indication_periode` | — | « Chiffres cumulés sur les N mois disponibles. » ou « Chiffres du mois sélectionné uniquement (les graphiques par mois restent sur toute la période). » | oui | affichage | nombre de mois : SRV-011 | — |
| `mention_cumul_partiel` | — | version publique seulement, règle et textes de la Vue Département ([SPEC-0004](../specs/0004-vue-departement.md), section 1) | non | affichage | mois publiés du pôle choisi (SRV-011) | — |
| `nb_projets` | Projets distincts | entier | — | affichage | compte des `cle_projet` distinctes, lignes de `est_projet` vrai | — |
| `total_jh`, `jh_interne`, `jh_at` | Total JH, JH interne, JH AT | JH, une décimale | — | affichage | sommes sur les lignes de `est_projet` vrai | — |
| `nouveautes` | Nouveautés — <mois> (« Nouveautés » sans dernier mois) | entier ; tuile cliquable | — | affichage | `premiere_saisie` des lignes projet (SRV-004) égale au mois de référence (`periode`, ou `dernier_mois`), pour les projets de la sélection CDV et pôle (SRV-011) | — |
| `etudes` | Études distinctes | « N • X JH » ; tuile cliquable | — | affichage | compte des `etude` distinctes non vides et somme de leurs JH | — |
| `inactifs` | Inactifs depuis 3 mois+ | entier, couleur `--tuile-alerte` si non nul, variable commune aux deux tuiles d'alerte (`inactifs`, `planif_sans_saisie`), définie pour chaque thème avec un contraste d'au moins 4,5:1 sur la surface, le fond et le fond de survol des tuiles cliquables (clair : `#B32340` ; sombre : `#D991A0`, [SPEC-0006](../specs/0006-vue-projet.md) CA-57) ; tuile cliquable ; aucune limite d'ancienneté de la dernière saisie | — | affichage | `alerte` = `inactif` des lignes projet (SRV-004), projets de la sélection CDV et pôle (SRV-011) | — |
| `planif_sans_saisie` | Sans aucune saisie (planif) | entier, couleur `--tuile-alerte` si non nul, la même que `inactifs` ([SPEC-0006](../specs/0006-vue-projet.md) CA-57) ; tuile cliquable | — | affichage | `nombre` de la liste planif (SRV-004) ; indépendant des filtres | — |
| `panneau_nouveautes` | Nouveautés — <mois> | Code, Projet, Rattachement (« plusieurs » pour un projet sous plusieurs Parents), Objet de coût, JH du mois de référence ; lignes groupées par Rattachement (en-tête coloré, groupe « plusieurs » en dernier sur fond neutre) ; version nominative : lignes dépliables (Collaborateur, Pôle OGUR, Total JH, Dernière saisie ; tous mois) | — | affichage | SRV-011 et lignes projet (SRV-004) ; `libelle_projet` et `ordre_parent` calculés par SRV-007 | — |
| `panneau_etudes` | Études distinctes | Libellé, Rattachement, JH, Objet de coût ; tri par JH décroissant ; version nominative : lignes dépliables (Collaborateur, Pôle OGUR, Total JH, colonnes de mois) | — | affichage | SRV-011 | — |
| `panneau_inactifs` | Inactifs depuis 3 mois+ | Projet, Code, Objet de coût, Rattachement (« plusieurs » pour un projet sous plusieurs Parents), Dernière saisie (`Juin 2026`) ; version nominative : lignes dépliables comme les Nouveautés | — | affichage | lignes projet (SRV-004) ; SRV-011 | — |
| `panneau_planif` | Sans aucune saisie (planif) | Code, Libellé, Objet de coût, Rattachement, dans l'ordre de la liste ; jamais dépliable | — | affichage | `lignes` de la liste planif (SRV-004) | — |
| `repartition_nombre` | Répartition du nombre de projets ; « Projets de <libellé> — nombre de mois actifs » avec un `parent` choisi | barre empilée Hors Socle (`#056B7D`) / PRARCH (`#FBAA00`), légende « Hors Socle : X (Y %) » ; par projet : une barre par projet « <code> — <libellé> », couleur selon la classification ; un projet de deux classifications compte dans les deux séries, et sa barre par projet est de ton neutre | — | affichage | comptes de `cle_projet` par `classification` ; mois actifs : regroupement par `cle_projet` et `annee_mois` | — |
| `repartition_consomme` | Répartition du consommé ; « Projets de <libellé> — JH consommé » | barre empilée Hors Socle / PRARCH en JH ; par projet : barres empilées JH interne / JH AT | — | affichage | sommes par `classification`, ou par `cle_projet` | — |
| `projets_actifs_mois` | Nombre de projets actifs par mois | piles Hors Socle / PRARCH par `annee_mois` de la table ; total au sommet, masqué au-delà de 12 barres | — | affichage | regroupement par `annee_mois`, `classification` et `cle_projet` ; suit CDV et pôle, pas la période | — |
| `consomme_mois` | Consommé projets par mois | piles JH interne / JH AT par `annee_mois` de la table ; total au sommet, masqué au-delà de 12 barres | — | affichage | regroupement par `annee_mois`, lignes de `est_projet` vrai ; suit CDV et pôle, pas la période | — |
| `recherche` | Recherche | texte libre ; texte indicatif « Rechercher un code ou un libellé de projet » ; compteur « N projet(s) trouvé(s) » à côté | non | saisie | reçu par le modèle de vue (filtre local sur `code_projet` et `libelle_projet` seulement), aucun service | — |
| `detail_projets` | Détails des projets | boutons « Tout déplier », « Tout replier » ; blocs repliables par `parent` (en-tête : libellé, « N projet(s) », Collaborateurs, JH interne, JH AT, Total JH, fond de la CDV ou du groupe) ; lignes : Code, Projet, Objet de coût, Collaborateurs, Statut (badges de classification, « Sans saisie » en rouge ou « Inactif > 3 mois » en orange), JH interne, JH AT, Total JH, Dernière saisie ; un projet sous plusieurs Parents a une ligne dans chacun de leurs blocs ; version nominative : lignes dépliables (Collaborateur, Pôle OGUR, JH interne, JH AT, Total JH, colonnes de mois). Voir [SPEC-0006](../specs/0006-vue-projet.md), section 7 | — | affichage | SRV-011 (lignes de `est_projet` vrai, par `parent` et `cle_projet`) ; `alerte` et `derniere_saisie` des lignes projet (SRV-004) ; `libelle_projet` calculé par SRV-007 ; nom affiché selon [SPEC-0004](../specs/0004-vue-departement.md), section 8 | — |

| Action | Disponible si | Déclenche | Suite |
|---|---|---|---|
| Choisir une CDV | — | SRV-011 | RN-1 |
| Choisir une période | — | SRV-011 | RN-2 |
| Choisir un pôle | — | SRV-011 | RN-2 |
| Cliquer une tuile cliquable | — | SRV-011 (lignes du panneau) | RN-3 |
| Cliquer une ligne de panneau | version nominative ; panneau Nouveautés, Études ou Inactifs | SRV-011 (collaborateurs) | RN-4 |
| Cliquer l'en-tête d'un bloc | — | — | RN-5 |
| Cliquer « Tout déplier » ou « Tout replier » | — | — | RN-6 |
| Saisir ou modifier le terme de recherche | — | — | RN-7 |
| Vider le champ de recherche | — | — | RN-8 |
| Cliquer une ligne projet | version nominative | SRV-011 (collaborateurs) | RN-9 |
| Cliquer un en-tête de colonne triable | bloc déplié | — | RN-10 |
| Cliquer une entrée de légende d'un graphique | — | — | RN-11 |
| Cliquer « Télécharger » ou « Copier » sur Répartition du nombre de projets, Répartition du consommé, Nombre de projets actifs par mois ou Consommé projets par mois | — | SRV-013 | [ECR-001](ECR-001-coquille-du-site.md) RN-7, ECR-001 RN-8, ECR-001 RN-9 ou ECR-001 RN-11 |
| Cliquer « Exporter en Excel » sur « Détails des projets » | — | SRV-014 (niveau visible : en-têtes de bloc, projets des blocs dépliés ou trouvés par la recherche et, en version nominative, collaborateurs des projets dépliés) | [ECR-001](ECR-001-coquille-du-site.md) RN-10 ou ECR-001 RN-11 |
| Cliquer « Exporter en Excel » dans l'en-tête d'un panneau ouvert (Nouveautés, Études distinctes, Inactifs depuis 3 mois+, Sans aucune saisie (planif)) | panneau ouvert | SRV-014 (liste complète ; collaborateurs de chaque étude en version nominative pour Études distinctes, premier niveau seul pour les autres panneaux) | [ECR-001](ECR-001-coquille-du-site.md) RN-10 ou ECR-001 RN-11 |

## Contrôles de surface
Aucun : le champ de recherche accepte tout texte et ne fait que filtrer l'affichage ; les autres éléments sont des listes et des boutons de choix fermés.

## Règles de navigation
| Id | Événement | Condition | Vers |
|---|---|---|---|
| **RN-1** | Changement de CDV | — | reste sur la vue ; badge, tuiles (sauf Sans aucune saisie (planif)), panneaux ouverts, répartitions, graphiques par mois et tableau recalculés ; les répartitions passent en mode par projet avec un `parent` choisi, et reviennent au partage Hors Socle / PRARCH avec « Toutes les CDV » ; les dépliages qui existent encore, le tri et le terme de recherche sont conservés ; un bloc ou un projet déplié qui sort de la sélection perd son dépliage et revient replié s'il y rentre |
| **RN-2** | Changement de période ou de pôle | — | reste sur la vue ; tuiles, panneaux ouverts, répartitions, colonnes JH et Collaborateurs du tableau, indication et mention de cumul partiel recalculés ; le pôle recalcule aussi les graphiques par mois, la tuile Inactifs et la liste des projets du tableau, que la période ne change pas ; la période change le mois de référence des Nouveautés ; les dépliages qui existent encore, le tri et le terme de recherche sont conservés |
| **RN-3** | Clic sur une tuile cliquable | — | reste sur la vue ; son panneau s'ouvre sous les tuiles, ou se ferme s'il était ouvert ; les autres panneaux gardent leur état |
| **RN-4** | Clic sur une ligne de panneau | version nominative ; panneau Nouveautés, Études ou Inactifs | reste sur la vue ; la ligne se déplie (ses collaborateurs) ou se replie, les autres lignes dépliées le restent. En version publique et dans le panneau Sans aucune saisie (planif), la ligne n'est pas cliquable |
| **RN-5** | Clic sur l'en-tête d'un bloc | aucune recherche en cours | reste sur la vue ; le bloc se déplie (ses projets) ou se replie. Pendant une recherche, les blocs affichés sont dépliés et le clic ne change que l'état retrouvé quand le champ est vidé |
| **RN-6** | Clic sur « Tout déplier » ou « Tout replier » | — | reste sur la vue ; tous les blocs se déplient, ou se replient |
| **RN-7** | Saisie ou modification du terme de recherche | terme non vide après normalisation | reste sur la vue ; seuls les projets dont le code ou le libellé contient le terme sont affichés, dans leurs blocs dépliés, partie trouvée surlignée, compteur mis à jour ; « Aucun projet trouvé. » s'il n'y en a aucun |
| **RN-8** | Champ de recherche vidé | — | reste sur la vue ; tous les projets de la sélection sont de nouveau affichés, chaque bloc retrouve l'état replié ou déplié choisi à la main, le compteur disparaît |
| **RN-9** | Clic sur une ligne projet | version nominative | reste sur la vue ; le projet se déplie (ses collaborateurs) ou se replie, les autres projets dépliés le restent, y compris pendant une recherche. En version publique, la ligne n'est pas cliquable |
| **RN-10** | Clic sur un en-tête triable | — | reste sur la vue ; les projets de chaque bloc sont triés par cette colonne : au premier clic, ordre croissant pour Code, Projet, Objet de coût et Dernière saisie, décroissant pour Collaborateurs, JH interne, JH AT et Total JH ; ordre inversé à chaque nouveau clic sur la colonne de tri en cours ; à valeur égale, rangement par `cle_projet` ; l'ordre des blocs ne change pas ; le tri reste en vigueur après un changement de filtre |
| **RN-11** | Clic sur une entrée de légende | — | reste sur la vue ; la série correspondante est masquée ou réaffichée dans ce graphique ; tuiles et tableau inchangés |

## Historique
| Spec | Changement |
|---|---|
| [SPEC-0006](../specs/0006-vue-projet.md) | Création |
| [SPEC-0010](../specs/0010-exports-image-et-excel-dans-le-navigateur.md) | Boutons « Télécharger » et « Copier » sur les quatre graphiques, « Exporter en Excel » sur le détail et dans l'en-tête des quatre panneaux ; issues communes [ECR-001](ECR-001-coquille-du-site.md) RN-7 à ECR-001 RN-11 |
| [SPEC-0006](../specs/0006-vue-projet.md) | Révision du 2026-11-23 (alignement sur l'implémentation) : RN-10 précisée (sens du premier clic, départage par `cle_projet`) ; RN-1 : dépliage perdu par un élément qui sort de la sélection |
| [SPEC-0006](../specs/0006-vue-projet.md) | Révision du 2026-11-24 : donnée `inactifs` en couleur `--tuile-inactifs`, variable propre à la tuile, contraste d'au moins 4,5:1 sur la surface et le fond de chaque thème ([SPEC-0006](../specs/0006-vue-projet.md) CA-57) ; `planif_sans_saisie` inchangée (`--status-critical`) |
| [SPEC-0006](../specs/0006-vue-projet.md) | Révision du 2026-11-24 : `planif_sans_saisie` prend la couleur de `inactifs` ; `--tuile-inactifs` renommée `--tuile-alerte`, commune aux deux tuiles d'alerte ; contraste vérifié aussi sur le fond de survol des tuiles cliquables ([SPEC-0006](../specs/0006-vue-projet.md) CA-57) |
