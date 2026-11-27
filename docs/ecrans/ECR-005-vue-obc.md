---
id: ECR-005
titre: Vue OBC
capacite: restitution-des-indicateurs
statut: actif
---

- **Rôle** : état du consommé par objet de coût (OBC) face au budget annuel validé, sur l'année du dernier mois des données. On y voit le consommé des objets suivis, la prévision au rythme et l'écart, la projection à la fin de l'année séparée interne / AT, l'évolution mensuelle de chaque OBC et le détail par objet de coût, avec les « Projets hors socle » à part. La vue se filtre par mois et par pôle OGUR. Les règles qui dépendent des données sont dans [SPEC-0007](../specs/0007-vue-obc.md).
- **Accès** : tout destinataire de la page ([ECR-001](ECR-001-coquille-du-site.md)). La vue est identique dans les deux versions, budget, prévision, écarts et projection compris : elle ne contient aucune donnée par personne. En version publique, elle ne porte que sur les mois publiés, et une mention signale un mois non publié antérieur au dernier mois publié.
- **États** :
  - **initial** : tous les mois de l'année de référence, tous les pôles ; ces filtres sont propres à la vue ; quand on revient sur la vue, elle retrouve ses filtres ([ECR-001](ECR-001-coquille-du-site.md) RN-2) ;
  - **mois isolé** : projection remplacée par « Disponible uniquement en vue cumulée (sélectionnez « Tous les mois » pour l'afficher). », colonnes de projection à « — » ;
  - **sélection vide** : tuiles de consommé à 0, graphiques sans barre de consommé, tableau réduit aux postes budgétés à 0 JH ;
  - **sans base de projection** (table vide, ou aucun mois publié) : titre sans année, « Projection indisponible : aucun mois de données. », tuiles de prévision et d'écart à « — » ;
  - **incohérence** : ligne « Écart de cohérence : somme des lignes (X JH) ≠ total (Y JH). » en tête du tableau.

  Le chargement, l'erreur de décodage et l'erreur au premier rendu relèvent de la coquille ([ECR-001](ECR-001-coquille-du-site.md)).

Les sommes sont calculées par SRV-011 (moteur d'agrégation) sur les lignes de l'année de référence de la table embarquée par SRV-007 et décodée par SRV-012. Le budget et les libellés des postes viennent du référentiel `postes_obc` (budget lu par SRV-003, référentiel préparé par SRV-007) ; `mois_ecoules`, `mois_restants` et l'année de référence, de la base de projection (SRV-004 ; en version publique, SRV-006). Prévision, écarts et projection sont calculés par le modèle de vue selon les formules de [SPEC-0007](../specs/0007-vue-obc.md).

| Donnée | Libellé | Type et format | Obligatoire | Mode | Source ou destination | Contrôles |
|---|---|---|---|---|---|---|
| `titre_vue` | État du consommé par OBC — <année> | « État du consommé par OBC — 2026 » ; sans base de projection, « État du consommé par OBC », sans année ; l'entrée de navigation reste « Vue OBC » ([ECR-001](ECR-001-coquille-du-site.md)) | oui | affichage | `annee_reference` de la base de projection (SRV-004 ; en version publique, SRV-006) | — |
| `periode` | Période | « Tous les mois (cumulé) », puis chaque `annee_mois` de l'année de référence (`Septembre 2026`) ; en version publique, les seuls mois publiés | oui | choix | valeurs : `annee_mois` distincts de l'année de référence (SRV-011) ; reçu par SRV-011 (filtre) | — |
| `pole` | Pôle OGUR | mêmes options que la Vue Département ([ECR-002](ECR-002-vue-departement.md)) | oui | choix | valeurs : `pole` distincts non vides (SRV-011 ; libellés publics composés par SRV-006) ; reçu par SRV-011 (filtre) | — |
| `indication_periode` | — | « Chiffres cumulés sur les N mois disponibles. » ou « Chiffres du mois sélectionné uniquement. » | oui | affichage | nombre de mois de l'année de référence (SRV-011) | — |
| `mention_cumul_partiel` | — | version publique seulement, règle et textes de la Vue Département | non | affichage | mois publiés du pôle choisi (SRV-011) | — |
| `consomme_suivi` | Consommé (objets suivis) | JH, une décimale | — | affichage | somme sur les postes `budgete` vrai seulement (ni postes non budgétés, ni Projets hors socle) | — |
| `budget_total` | Budget annuel validé | JH, une décimale ; indépendant des filtres | — | affichage | somme des `budget_total` du référentiel | — |
| `prevision` | Prévision au rythme (M/12 mois), ou Prévision (1/12 du budget annuel) | JH, une décimale ; « — » sans base | — | affichage | budget × `mois_ecoules` / 12 (M = numéro du dernier mois, pas le nombre de mois présents), ou budget / 12 | — |
| `ecart` | Écart | JH signé, « + » si positif ou nul ; `--ecart-defavorable` si positif, `--ecart-favorable` sinon, deux variables définies pour chaque thème avec un contraste d'au moins 4,5:1 sur la surface et le fond (clair : `#007F5C` et `#B32340` ; sombre : `#00A97A` et `#CE7083`, [SPEC-0007](../specs/0007-vue-obc.md) CA-41) ; signe et couleur décidés sur la valeur affichée à une décimale (« +0,0 », favorable, pour un écart de valeur absolue inférieure à 0,05 JH ; jamais « −0,0 ») ; « — » sans base | — | affichage | consommé suivi − prévision | — |
| `hors_socle` | Projets hors socle (JH) | JH, une décimale | — | affichage | somme sur le poste `hors_socle` vrai | — |
| `consomme_vs_prevision` | Consommé vs prévision | barres horizontales groupées par poste budgété puis Projets hors socle : « Consommé » (`#006FB8`, `#056B7D` pour Projets hors socle) et « Prévision au rythme » (ton neutre bordé, absente pour Projets hors socle) | — | affichage | regroupement sur `poste_obc` ; budget du référentiel | — |
| `projection` | Projection à l'année | barres horizontales empilées par poste du graphique précédent : Interne réel, Externe (AT) réel, Interne projeté, Externe (AT) projeté ; total au sommet ; indication « Extrapolation au rythme moyen constaté depuis janvier (M mois écoulés, R restants jusqu'à décembre) — une hypothèse de tendance, pas une prévision certaine. » ; cumul seulement ; postes non budgétés exclus | — | affichage | regroupement sur `poste_obc`, filtré par le seul pôle, tous les mois de l'année de référence ; base de projection | — |
| `mention_mois_non_publies` | — | version publique, en cumul, quand un mois de l'année de référence antérieur au dernier mois publié n'est pas publié : « Les mois non publiés comptent comme des mois sans saisie dans la prévision, les écarts et la projection. », sous l'indication de la projection ; absente sinon et toujours absente de la version nominative | non | affichage | mois non publiés des métadonnées (SRV-006, embarqués par SRV-007, décodés par SRV-012) ; base de projection publique | — |
| `evolution_obc` | Évolution mensuelle des OBC | barres groupées : axe = postes budgétés (ordre du référentiel) puis Projets hors socle, s'ils ont des JH ; une barre par mois affiché, couleur du dégradé mensuel ; étiquettes masquées au-delà de 12 barres ; infobulle « <mois> : X JH (Y % de l'OBC) » | — | affichage | regroupement sur `poste_obc` et `annee_mois` | — |
| `detail_obc` | Détail par objet de coût | 14 colonnes : Objet de coût, JH interne, JH AT, Total consommé, Projection fin d'année, Budget interne, Budget AT, Budget annuel validé, Prévision, Écart, Écart interne, Écart AT, Écart projeté, % budget ; postes triés par Total consommé décroissant, totaux arrondis à 6 décimales avant comparaison (comme la présentation), puis par libellé, puis section « Projets hors socle » ; Écart, Écart interne, Écart AT et Écart projeté colorés comme la donnée `ecart` ; « — » sans budget ou sans projection ; ni tri ni dépliage. Voir [SPEC-0007](../specs/0007-vue-obc.md), section 6 | — | affichage | regroupement sur `poste_obc` ; référentiel `postes_obc` ; base de projection | — |

| Action | Disponible si | Déclenche | Suite |
|---|---|---|---|
| Choisir une période | — | SRV-011 | RN-1 |
| Choisir un pôle | — | SRV-011 | RN-2 |
| Cliquer une entrée de légende d'un graphique | — | — | RN-3 |
| Cliquer « Télécharger » ou « Copier » sur Consommé vs prévision, Projection à l'année ou Évolution mensuelle des OBC | graphique affiché (la projection seulement en cumul : en mois isolé, les boutons de sa carte sont masqués) | SRV-013 | [ECR-001](ECR-001-coquille-du-site.md) RN-7, ECR-001 RN-8, ECR-001 RN-9 ou ECR-001 RN-11 |
| Cliquer « Exporter en Excel » sur « Détail par objet de coût » | — | SRV-014 (14 colonnes, postes puis section « Projets hors socle ») | [ECR-001](ECR-001-coquille-du-site.md) RN-10 ou ECR-001 RN-11 |

## Contrôles de surface
Aucun : la vue ne comporte que des listes de choix fermés, sans saisie libre.

## Règles de navigation
| Id | Événement | Condition | Vers |
|---|---|---|---|
| **RN-1** | Changement de période | — | reste sur la vue ; tuiles (sauf Budget annuel validé), Consommé vs prévision, évolution, tableau et indication recalculés ; la tuile de prévision change de libellé ; la projection passe à son message de disponibilité pour un mois isolé, et revient en cumul ; la mention des mois non publiés disparaît pour un mois isolé et revient en cumul |
| **RN-2** | Changement de pôle | — | reste sur la vue ; tous les éléments sauf la tuile Budget annuel validé sont recalculés, la projection comprise ; la mention de cumul partiel est mise à jour |
| **RN-3** | Clic sur une entrée de légende | — | reste sur la vue ; la série, le segment ou le mois correspondant est masqué ou réaffiché dans ce graphique ; tuiles et tableau inchangés |

## Historique
| Spec | Changement |
|---|---|
| [SPEC-0007](../specs/0007-vue-obc.md) | Création |
| [SPEC-0010](../specs/0010-exports-image-et-excel-dans-le-navigateur.md) | Boutons « Télécharger » et « Copier » sur les trois graphiques (la projection seulement quand elle est affichée), « Exporter en Excel » sur le détail ; issues communes [ECR-001](ECR-001-coquille-du-site.md) RN-7 à ECR-001 RN-11 |
| [SPEC-0007](../specs/0007-vue-obc.md) | Révision du 2026-11-23 (alignement sur l'implémentation) : donnée `ecart` précisée (signe et couleur sur la valeur affichée, « +0,0 », contraste limité consigné) ; boutons de la projection masqués en mois isolé ([SPEC-0010](../specs/0010-exports-image-et-excel-dans-le-navigateur.md) CA-52) |
| [SPEC-0007](../specs/0007-vue-obc.md) | Révision du 2026-11-24 : couleurs d'écart par thème, `--ecart-favorable` et `--ecart-defavorable`, contraste d'au moins 4,5:1 (données `ecart` et `detail_obc`, [SPEC-0007](../specs/0007-vue-obc.md) CA-41) ; limite de contraste retirée ; départage par libellé du tableau reporté depuis [SPEC-0007](../specs/0007-vue-obc.md), section 6 |
| — (correctif abe3618, sans spec) | Donnée `detail_obc` : les totaux consommés sont arrondis à 6 décimales avant comparaison, comme dans la présentation ; deux postes à égalité après arrondi sont départagés par libellé |
