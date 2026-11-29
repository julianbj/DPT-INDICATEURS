---
id: ECR-003
titre: Vue CDV
capacite: restitution-des-indicateurs
statut: actif
---

- **Rôle** : ce que consomme chaque chaîne de valeur (CDV) et chaque regroupement transverse. On y voit les JH par CDV, leur répartition entre les CDV, la part des socles dans la CDV 8, leur évolution par mois, et le détail par regroupement, activité et, en version nominative, collaborateur. La vue se filtre par mois, pôle OGUR, périmètre projets et regroupements. Les règles qui dépendent des données sont dans [SPEC-0005](../specs/0005-vue-cdv.md).
- **Accès** : tout destinataire de la page ([ECR-001](ECR-001-coquille-du-site.md)).
  - Version nominative : le niveau collaborateur du détail y figure.
  - Version publique : il est **absent du HTML** ; la colonne Collaborateurs affiche « — » et les activités ne se déplient pas.
- **États** :
  - **initial** : tous les mois, tous les pôles, « Ensemble des activités », « CDV numérotées », tous les blocs repliés, niveaux 2 et 3 triés par Total JH décroissant ; ces filtres sont propres à la vue, indépendants de ceux de la Vue Département ; quand on revient sur la vue, elle retrouve ses filtres, ses dépliages et ses tris ([ECR-001](ECR-001-coquille-du-site.md) RN-2) ;
  - **sélection vide** : tuiles à 0, graphiques vides, Focus CDV 8 avec « Aucune donnée CDV 8 pour cette sélection. », détail avec « Aucune activité pour cette sélection. » (« Aucun projet pour cette sélection. » avec « Projets uniquement ») ;
  - **incohérence** : ligne « Écart de cohérence : somme des lignes (X JH) ≠ total (Y JH). » au niveau concerné du détail.

  Le chargement, l'erreur de décodage et l'erreur au premier rendu relèvent de la coquille ([ECR-001](ECR-001-coquille-du-site.md)).

Toutes les données affichées sont calculées par SRV-011 (moteur d'agrégation) sur la table embarquée par SRV-007 et décodée par SRV-012, sauf mention contraire.

| Donnée | Libellé | Type et format | Obligatoire | Mode | Source ou destination | Contrôles |
|---|---|---|---|---|---|---|
| `periode` | Période | mêmes options que la Vue Département ([ECR-002](ECR-002-vue-departement.md)) : « Tous les mois (cumulé) », puis chaque `annee_mois` (`Septembre 2026`) ; en version publique, les seuls mois publiés | oui | choix | valeurs : `annee_mois` distincts (SRV-011) ; reçu par SRV-011 (filtre) | — |
| `pole` | Pôle OGUR | mêmes options que la Vue Département ; en version publique, libellés publics, `Autres pôles` en dernier, jamais le libellé vide | oui | choix | valeurs : `pole` distincts non vides (SRV-011 ; libellés publics composés par SRV-006) ; reçu par SRV-011 (filtre) | — |
| `perimetre` | Périmètre | boutons : Ensemble des activités, Projets uniquement, Hors projets | oui | choix | reçu par SRV-011 (filtre sur `code_projet` vide ou non) | — |
| `perimetre_regroupements` | Regroupements | boutons : Tous, CDV numérotées, Hors CDV ; « CDV numérotées » à l'état initial ; « CDV numérotées » retient toute ligne de `cdv` non vide, CDV 10 et au-delà comprises ([SPEC-0005](../specs/0005-vue-cdv.md) CA-44) | oui | choix | reçu par SRV-011 (filtre sur `cdv` vide ou non) ; ni le camembert ni l'évolution ne le suivent | — |
| `indication_periode` | — | « Chiffres cumulés sur les N mois disponibles. » ou « Chiffres du mois sélectionné uniquement. » | oui | affichage | nombre de mois : SRV-011 | — |
| `mention_cumul_partiel` | — | version publique seulement, même règle et mêmes textes que la Vue Département ([SPEC-0004](../specs/0004-vue-departement.md), section 1) | non | affichage | mois publiés du pôle choisi : `annee_mois` distincts (SRV-011) | — |
| `nb_activites` | Activités distinctes (Projets distincts avec « Projets uniquement ») | entier | — | affichage | compte des `activite` distinctes, ou des `cle_projet` non vides distinctes | — |
| `nb_regroupements` | Regroupements concernés | entier | — | affichage | nombre de `parent` de total non nul | — |
| `jh_interne` | JH interne, suffixe « (projets) » ou « (hors projets) » selon le périmètre | JH, une décimale | — | affichage | somme `jh_interne` | — |
| `jh_at` | JH AT, même suffixe | JH, une décimale | — | affichage | somme `jh_at` | — |
| `total_jh` | Total JH, même suffixe | JH, une décimale | — | affichage | somme `jh_interne` + `jh_at` | — |
| `jh_par_cdv` | JH par CDV, même suffixe | barres horizontales empilées JH interne / JH AT, une par `parent` de total non nul, ordre `ordre_parent` ; chaque barre est cliquable (RN-9) | — | affichage | regroupement sur `parent` ; ordre calculé par SRV-007 | — |
| `repartition_cdv` | Répartition des JH entre les CDV numérotées | camembert : une part par `parent` de CDV de total strictement positif, ordre `ordre_parent`, palette CDV (ton neutre hors de 1 à 9) ; étiquette valeur et pourcentage masquée sous 3 % ; dessous, « X JH représentées » et « <périmètre> · <mois>[ · pôle <pôle>] » ; indication « Les regroupements transverses ne sont pas comptés ici (100 % = les CDV numérotées) — périmètre : <périmètre en minuscules>. » (espace insécable U+00A0 avant `%`) | — | affichage | regroupement sur `parent`, lignes de `cdv` non vide | — |
| `focus_cdv8` | Focus CDV 8 | une barre horizontale empilée « CDV 8 » : « Socles » (orange) et « Autres activités » (violet) ; légende « Socles : X JH (Y %) », « Autres activités : X JH (Y %) » ; suit la période, le pôle, le périmètre et les regroupements | — | affichage | lignes de `cdv` = 8, regroupement sur `socle` | — |
| `evolution_cdv` | Évolution des CDV | barres groupées : axe « CDV <n> » (chaque `parent` de CDV de la table, ordre `ordre_parent`), une barre par mois affiché, couleur du dégradé mensuel ; légende par mois ; valeurs au-dessus des barres, masquées au-delà de 12 barres ; infobulle « <mois> : X JH (Y % de la CDV) » | — | affichage | regroupement sur `parent` et `annee_mois`, lignes de `cdv` non vide ; axe : `parent` de CDV distincts de toute la table | — |
| `detail_cdv` | Détail par CDV, même suffixe | blocs repliables, un par `parent` de total non nul (en-tête : `parent`, badge CDV ou Transverse, « X JH — N activité(s) » ou « N projet(s) », fond de la CDV ou du groupe) ; niveau 2 : Code, Activité, Nature, Objet de coût, Collaborateurs, JH interne, JH AT, Total JH, colonnes de mois ; niveau 3 (nominatif) : Collaborateur, Pôle OGUR, JH interne, JH AT, Total JH, colonnes de mois ; en-têtes triables aux niveaux 2 et 3, sauf les colonnes de mois et, en version publique, Collaborateurs (RN-10). Voir [SPEC-0005](../specs/0005-vue-cdv.md), section 7 | — | affichage | regroupement sur `parent`, puis `activite`, puis `id_collaborateur` ; `libelle_activite` et `ordre_parent` calculés par SRV-007 ; nom affiché selon [SPEC-0004](../specs/0004-vue-departement.md), section 8 | — |

| Action | Disponible si | Déclenche | Suite |
|---|---|---|---|
| Choisir une période | — | SRV-011 | RN-1 |
| Choisir un pôle | — | SRV-011 | RN-1 |
| Choisir un périmètre | — | SRV-011 | RN-2 |
| Choisir un périmètre de regroupements | — | SRV-011 | RN-3 |
| Cliquer l'en-tête d'un bloc du détail | — | SRV-011 (activités) | RN-4 |
| Cliquer une ligne d'activité | version nominative | SRV-011 (collaborateurs) | RN-5 |
| Cliquer une part du camembert | — | — | RN-6 ou RN-7 |
| Cliquer une entrée de légende d'un graphique | — | — | RN-8 |
| Cliquer une barre du graphique JH par CDV | — | — | RN-9 |
| Cliquer un en-tête de colonne triable | niveau 2 ou 3 déplié | — | RN-10 |
| Cliquer « Télécharger » ou « Copier » sur JH par CDV, Répartition des JH entre les CDV numérotées, Focus CDV 8 ou Évolution des CDV | — | SRV-013 | [ECR-001](ECR-001-coquille-du-site.md) RN-7, ECR-001 RN-8, ECR-001 RN-9 ou ECR-001 RN-11 |
| Cliquer « Exporter en Excel » sur « Détail par CDV » | — | SRV-014 (niveau visible : en-têtes de bloc, activités des blocs dépliés et, en version nominative, collaborateurs des activités dépliées) | [ECR-001](ECR-001-coquille-du-site.md) RN-10 ou ECR-001 RN-11 |

## Contrôles de surface
Aucun : la vue ne comporte que des listes et des boutons de choix fermés, sans saisie libre.

## Règles de navigation
| Id | Événement | Condition | Vers |
|---|---|---|---|
| **RN-1** | Changement de période ou de pôle | — | reste sur la vue ; tuiles, graphique JH par CDV, camembert, Focus CDV 8, évolution, détail, indication et mention de cumul partiel recalculés ; les blocs et activités dépliés qui existent encore restent dépliés, le tri choisi est conservé |
| **RN-2** | Changement de périmètre | — | reste sur la vue ; tous les éléments sont recalculés, libellés et suffixes des tuiles, des titres et des indications compris ; les dépliages qui existent encore et le tri choisi sont conservés |
| **RN-3** | Changement de périmètre de regroupements | — | reste sur la vue ; tuiles, graphique JH par CDV, Focus CDV 8 et détail recalculés ; camembert et évolution inchangés |
| **RN-4** | Clic sur l'en-tête d'un bloc | — | reste sur la vue ; le bloc se déplie (ses activités) ou se replie |
| **RN-5** | Clic sur une ligne d'activité | version nominative | reste sur la vue ; l'activité se déplie (ses collaborateurs) ou se replie, les autres activités dépliées le restent. En version publique, la ligne n'est pas cliquable |
| **RN-6** | Clic sur une part du camembert | le bloc de même `parent` existe dans le détail | reste sur la vue ; le bloc se déplie s'il ne l'était pas (jamais replié par ce clic), défile jusqu'à être visible et reste surligné 2,6 secondes ou jusqu'au clic suivant |
| **RN-7** | Clic sur une part du camembert | le bloc n'existe pas avec les filtres actifs | reste sur la vue ; message temporaire « Cette CDV n'est pas visible avec les filtres actuels. » |
| **RN-8** | Clic sur une entrée de légende | — | reste sur la vue ; la série, la part ou le mois correspondant est masqué ou réaffiché dans ce graphique ; tuiles et détail inchangés |
| **RN-9** | Clic sur une barre du graphique JH par CDV | — | reste sur la vue ; le bloc de même `parent` (Parent de CDV ou transverse) se déplie s'il ne l'était pas (jamais replié par ce clic), défile jusqu'à être visible et reste surligné 2,6 secondes ou jusqu'au clic suivant. Le graphique et le détail suivant les mêmes filtres, ce bloc existe toujours |
| **RN-10** | Clic sur un en-tête triable | — | reste sur la vue ; tri par cette colonne : au premier clic, ordre alphabétique croissant pour une colonne de texte (Code, Activité, Nature, Objet de coût, Collaborateur, Pôle OGUR), décroissant pour une colonne de nombres ; ordre inversé à chaque nouveau clic sur la colonne de tri en cours ; s'applique à tous les niveaux dépliés de même rang, de tous les blocs, et reste en vigueur après un changement de filtre |

## Historique
| Spec | Changement |
|---|---|
| [SPEC-0005](../specs/0005-vue-cdv.md) | Création |
| [SPEC-0010](../specs/0010-exports-image-et-excel-dans-le-navigateur.md) | Boutons « Télécharger » et « Copier » sur les quatre graphiques, « Exporter en Excel » sur le détail ; issues communes [ECR-001](ECR-001-coquille-du-site.md) RN-7 à ECR-001 RN-11 |
| [SPEC-0005](../specs/0005-vue-cdv.md) | Révision du 2026-11-23 (alignement sur l'implémentation) : RN-10 précisée (sens du premier clic) ; « CDV (1-9) » : CDV 10 comprise, intitulé à corriger ; « Projets uniquement » retient toute ligne de `code_projet` non vide ([SPEC-0005](../specs/0005-vue-cdv.md), section 1) |
| [SPEC-0005](../specs/0005-vue-cdv.md) | Révision du 2026-11-24 : option « CDV (1-9) » renommée « CDV numérotées » (état initial, donnée `perimetre_regroupements`) ; camembert intitulé « Répartition des JH entre les CDV numérotées », indication « (100 % = les CDV numérotées) » ([SPEC-0005](../specs/0005-vue-cdv.md) CA-44) ; « Projets uniquement » maintenu sur `code_projet` non vide (CA-43) |
