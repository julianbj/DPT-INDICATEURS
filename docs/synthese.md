# Synthèse de la documentation

<!-- Fichier généré par `mise run docs:sync` : ne pas modifier à la main. -->

Vue d'ensemble tirée des fichiers de `docs/` et des citations (`SPEC-NNNN CA-n`, `ECR-NNN CS-n`) dans le code. Pour la mettre à jour : `mise run docs:sync`.

## Capacités

| Capacité | Domaine | Specs | Écrans | Services | Testés |
|---|---|---|---|---|---|
| [Restitution des indicateurs](capacites/restitution-des-indicateurs.md) | — | 10 | 8 | 15 | 552/552 |
| [Sources et table de faits](capacites/sources-et-table-de-faits.md) | — | 2 | 0 | 5 | 95/95 |

## Spécifications

12 implémentée.

| Capacité | Spec | Titre | Statut | ADR | Critères | Écrans | Testés |
|---|---|---|---|---|---|---|---|
| [Restitution des indicateurs](capacites/restitution-des-indicateurs.md) | [SPEC-0003](specs/0003-squelette-du-site-et-livrables-html.md) | Squelette du site et livrables HTML | implémentée | — | 82 | [ECR-001](ecrans/ECR-001-coquille-du-site.md), [ECR-002](ecrans/ECR-002-vue-departement.md) | 82/82 |
| [Restitution des indicateurs](capacites/restitution-des-indicateurs.md) | [SPEC-0004](specs/0004-vue-departement.md) | Vue Département | implémentée | — | 38 | [ECR-001](ecrans/ECR-001-coquille-du-site.md), [ECR-002](ecrans/ECR-002-vue-departement.md) | 38/38 |
| [Restitution des indicateurs](capacites/restitution-des-indicateurs.md) | [SPEC-0005](specs/0005-vue-cdv.md) | Vue CDV | implémentée | — | 44 | [ECR-001](ecrans/ECR-001-coquille-du-site.md), [ECR-003](ecrans/ECR-003-vue-cdv.md) | 44/44 |
| [Restitution des indicateurs](capacites/restitution-des-indicateurs.md) | [SPEC-0006](specs/0006-vue-projet.md) | Vue Projet | implémentée | — | 57 | [ECR-001](ecrans/ECR-001-coquille-du-site.md), [ECR-004](ecrans/ECR-004-vue-projet.md) | 57/57 |
| [Restitution des indicateurs](capacites/restitution-des-indicateurs.md) | [SPEC-0007](specs/0007-vue-obc.md) | Vue OBC (État du consommé par objet de coût) | implémentée | — | 41 | [ECR-001](ecrans/ECR-001-coquille-du-site.md), [ECR-005](ecrans/ECR-005-vue-obc.md) | 41/41 |
| [Restitution des indicateurs](capacites/restitution-des-indicateurs.md) | [SPEC-0008](specs/0008-vue-collaborateur.md) | Vue Collaborateur | implémentée | — | 30 | [ECR-001](ecrans/ECR-001-coquille-du-site.md), [ECR-002](ecrans/ECR-002-vue-departement.md), [ECR-006](ecrans/ECR-006-vue-collaborateur.md) | 30/30 |
| [Restitution des indicateurs](capacites/restitution-des-indicateurs.md) | [SPEC-0009](specs/0009-vue-prestataire.md) | Vue Prestataire | implémentée | — | 32 | [ECR-001](ecrans/ECR-001-coquille-du-site.md), [ECR-006](ecrans/ECR-006-vue-collaborateur.md), [ECR-007](ecrans/ECR-007-vue-prestataire.md) | 32/32 |
| [Restitution des indicateurs](capacites/restitution-des-indicateurs.md) | [SPEC-0010](specs/0010-exports-image-et-excel-dans-le-navigateur.md) | Exports image et Excel dans le navigateur | implémentée | — | 52 | [ECR-001](ecrans/ECR-001-coquille-du-site.md), [ECR-002](ecrans/ECR-002-vue-departement.md), [ECR-003](ecrans/ECR-003-vue-cdv.md), [ECR-004](ecrans/ECR-004-vue-projet.md), [ECR-005](ecrans/ECR-005-vue-obc.md), [ECR-006](ecrans/ECR-006-vue-collaborateur.md), [ECR-007](ecrans/ECR-007-vue-prestataire.md) | 52/52 |
| [Restitution des indicateurs](capacites/restitution-des-indicateurs.md) | [SPEC-0011](specs/0011-presentation-powerpoint-du-mois.md) | Présentation PowerPoint du mois | implémentée | — | 58 | — | 58/58 |
| [Restitution des indicateurs](capacites/restitution-des-indicateurs.md) | [SPEC-0012](specs/0012-export-individuel-par-collaborateur.md) | Export individuel par collaborateur | implémentée | — | 57 | [ECR-001](ecrans/ECR-001-coquille-du-site.md), [ECR-002](ecrans/ECR-002-vue-departement.md), [ECR-006](ecrans/ECR-006-vue-collaborateur.md), [ECR-007](ecrans/ECR-007-vue-prestataire.md), [ECR-008](ecrans/ECR-008-page-individuelle.md) | 57/57 |
| [Sources et table de faits](capacites/sources-et-table-de-faits.md) | [SPEC-0001](specs/0001-lecture-des-sources-et-table-de-faits.md) | Lecture des sources et table de faits | implémentée | — | 70 | — | 70/70 |
| [Sources et table de faits](capacites/sources-et-table-de-faits.md) | [SPEC-0002](specs/0002-indicateurs-independants-des-filtres.md) | Indicateurs indépendants des filtres | implémentée | — | 25 | — | 25/25 |

## Écrans

| Capacité | Écran | Titre | Statut | Contrôles | Navigation | Testés | Specs |
|---|---|---|---|---|---|---|---|
| [Restitution des indicateurs](capacites/restitution-des-indicateurs.md) | [ECR-001](ecrans/ECR-001-coquille-du-site.md) | Coquille du site | actif | 0 | 11 | 11/11 | SPEC-0003, SPEC-0004, SPEC-0005, SPEC-0006, SPEC-0007, SPEC-0008, SPEC-0009, SPEC-0010, SPEC-0012 |
| [Restitution des indicateurs](capacites/restitution-des-indicateurs.md) | [ECR-002](ecrans/ECR-002-vue-departement.md) | Vue Département | actif | 0 | 9 | 9/9 | SPEC-0003, SPEC-0004, SPEC-0008, SPEC-0010, SPEC-0012 |
| [Restitution des indicateurs](capacites/restitution-des-indicateurs.md) | [ECR-003](ecrans/ECR-003-vue-cdv.md) | Vue CDV | actif | 0 | 10 | 10/10 | SPEC-0005, SPEC-0010 |
| [Restitution des indicateurs](capacites/restitution-des-indicateurs.md) | [ECR-004](ecrans/ECR-004-vue-projet.md) | Vue Projet | actif | 0 | 11 | 11/11 | SPEC-0006, SPEC-0010 |
| [Restitution des indicateurs](capacites/restitution-des-indicateurs.md) | [ECR-005](ecrans/ECR-005-vue-obc.md) | Vue OBC | actif | 0 | 3 | 3/3 | SPEC-0007, SPEC-0010 |
| [Restitution des indicateurs](capacites/restitution-des-indicateurs.md) | [ECR-006](ecrans/ECR-006-vue-collaborateur.md) | Vue Collaborateur | actif | 0 | 8 | 8/8 | SPEC-0008, SPEC-0009, SPEC-0010, SPEC-0012 |
| [Restitution des indicateurs](capacites/restitution-des-indicateurs.md) | [ECR-007](ecrans/ECR-007-vue-prestataire.md) | Vue Prestataire | actif | 0 | 5 | 5/5 | SPEC-0009, SPEC-0010, SPEC-0012 |
| [Restitution des indicateurs](capacites/restitution-des-indicateurs.md) | [ECR-008](ecrans/ECR-008-page-individuelle.md) | Page individuelle | actif | 0 | 4 | 4/4 | SPEC-0012 |

### Navigation — Restitution des indicateurs

```mermaid
flowchart LR
  nECR_001["ECR-001 — Coquille du site"]
  nECR_002["ECR-002 — Vue Département"]
  nla_vue_choisie__dont_l_entr_e_devient_l_["la vue choisie, dont l'entrée devient l…"]
  nreste_sur_la_coquille__avec_le_message_["reste sur la coquille, avec le message…"]
  nla_page_enti_re_passe_dans_l__tat___don_["la page entière passe dans l'état « don…"]
  nla_vue_cible__dont_l_entr_e_devient_l_e_["la vue cible, dont l'entrée devient l'e…"]
  nreste_sur_la_vue__dans_le_m_me__tat___l_["reste sur la vue, dans le même état ; l…"]
  nreste_sur_la_vue__dans_le_m_me__tat___m_["reste sur la vue, dans le même état ; m…"]
  nreste_sur_la_vue__dans_le_m_me__tat__d__["reste sur la vue, dans le même état (dé…"]
  nreste_sur_la_vue__contenu_et_graphiques_["reste sur la vue, contenu et graphiques…"]
  nreste_sur_la_vue___tuiles__graphiques__["reste sur la vue ; tuiles, graphiques,…"]
  nreste_sur_la_vue___seuls_le_graphique_p_["reste sur la vue ; seuls le graphique p…"]
  nreste_sur_la_vue___la_ligne_se_d_plie___["reste sur la vue ; la ligne se déplie (…"]
  nreste_sur_la_vue___l_activit__se_d_plie_["reste sur la vue ; l'activité se déplie…"]
  nreste_sur_la_vue___tri_par_cette_colonn_["reste sur la vue ; tri par cette colonn…"]
  nreste_sur_la_vue___la_ligne_se_d_plie_s_["reste sur la vue ; la ligne se déplie s…"]
  nreste_sur_la_vue___message_temporaire___["reste sur la vue ; message temporaire «…"]
  nreste_sur_la_vue___la_s_rie_ou_la_part_["reste sur la vue ; la série ou la part…"]
  nECR_006["ECR-006 — Vue Collaborateur"]
  nECR_003["ECR-003 — Vue CDV"]
  nreste_sur_la_vue___tuiles__graphique_JH_["reste sur la vue ; tuiles, graphique JH…"]
  nreste_sur_la_vue___tous_les__l_ments_so_["reste sur la vue ; tous les éléments so…"]
  nreste_sur_la_vue___le_bloc_se_d_plie__s_["reste sur la vue ; le bloc se déplie (s…"]
  nreste_sur_la_vue___le_bloc_se_d_plie_s__["reste sur la vue ; le bloc se déplie s'…"]
  nreste_sur_la_vue___la_s_rie__la_part_ou_["reste sur la vue ; la série, la part ou…"]
  nreste_sur_la_vue___le_bloc_de_m_me__par_["reste sur la vue ; le bloc de même par…"]
  nECR_004["ECR-004 — Vue Projet"]
  nreste_sur_la_vue___badge__tuiles__sauf_["reste sur la vue ; badge, tuiles (sauf…"]
  nreste_sur_la_vue___tuiles__panneaux_ouv_["reste sur la vue ; tuiles, panneaux ouv…"]
  nreste_sur_la_vue___son_panneau_s_ouvre_["reste sur la vue ; son panneau s'ouvre…"]
  nreste_sur_la_vue___tous_les_blocs_se_d__["reste sur la vue ; tous les blocs se dé…"]
  nreste_sur_la_vue___seuls_les_projets_do_["reste sur la vue ; seuls les projets do…"]
  nreste_sur_la_vue___tous_les_projets_de_["reste sur la vue ; tous les projets de…"]
  nreste_sur_la_vue___le_projet_se_d_plie_["reste sur la vue ; le projet se déplie…"]
  nreste_sur_la_vue___les_projets_de_chaqu_["reste sur la vue ; les projets de chaqu…"]
  nreste_sur_la_vue___la_s_rie_corresponda_["reste sur la vue ; la série corresponda…"]
  nECR_005["ECR-005 — Vue OBC"]
  nreste_sur_la_vue___tuiles__sauf_Budget_["reste sur la vue ; tuiles (sauf Budget…"]
  nreste_sur_la_vue___tous_les__l_ments_sa_["reste sur la vue ; tous les éléments sa…"]
  nreste_sur_la_vue___la_s_rie__le_segment_["reste sur la vue ; la série, le segment…"]
  nreste_sur_la_vue___tout_est_recalcul___["reste sur la vue ; tout est recalculé,…"]
  nreste_sur_la_vue__dans_l__tat___aucun_c_["reste sur la vue, dans l'état « aucun c…"]
  nECR_007["ECR-007 — Vue Prestataire"]
  nreste_sur_la_vue___tuiles__r_partitions_["reste sur la vue ; tuiles, répartitions…"]
  nECR_008["ECR-008 — Page individuelle"]
  n__Mes_indicateurs____fiche_du_titulaire_["« Mes indicateurs », fiche du titulaire…"]
  nECR_001 -->|"RN-1 : Ouverture de la page"| nECR_002
  nECR_001 -->|"RN-2 : Cliquer une entrée de navigation"| nla_vue_choisie__dont_l_entr_e_devient_l_
  nECR_001 -->|"RN-3 : Ouverture de la page"| nreste_sur_la_coquille__avec_le_message_
  nECR_001 -->|"RN-4 : Ouverture de la page"| nreste_sur_la_coquille__avec_le_message_
  nECR_001 -->|"RN-5 : Ouverture de la page, ou première ouvertur…"| nla_page_enti_re_passe_dans_l__tat___don_
  nECR_001 -->|"RN-6 : Ouverture d'une vue depuis une autre vue :…"| nla_vue_cible__dont_l_entr_e_devient_l_e_
  nECR_001 -->|"RN-7 : Clic sur « Télécharger » d'un graphique"| nreste_sur_la_vue__dans_le_m_me__tat___l_
  nECR_001 -->|"RN-8 : Clic sur « Copier » d'un graphique"| nreste_sur_la_vue__dans_le_m_me__tat___l_
  nECR_001 -->|"RN-9 : Clic sur « Copier » d'un graphique"| nreste_sur_la_vue__dans_le_m_me__tat___m_
  nECR_001 -->|"RN-10 : Clic sur « Exporter en Excel »"| nreste_sur_la_vue__dans_le_m_me__tat__d__
  nECR_001 -->|"RN-11 : Clic sur un bouton d'export"| nreste_sur_la_vue__contenu_et_graphiques_
  nECR_002 -->|"RN-1 : Changement de période ou de pôle"| nreste_sur_la_vue___tuiles__graphiques__
  nECR_002 -->|"RN-2 : Changement de périmètre de regroupements"| nreste_sur_la_vue___seuls_le_graphique_p_
  nECR_002 -->|"RN-3 : Clic sur une ligne de regroupement"| nreste_sur_la_vue___la_ligne_se_d_plie___
  nECR_002 -->|"RN-4 : Clic sur une ligne d'activité"| nreste_sur_la_vue___l_activit__se_d_plie_
  nECR_002 -->|"RN-5 : Clic sur un en-tête triable"| nreste_sur_la_vue___tri_par_cette_colonn_
  nECR_002 -->|"RN-6 : Clic sur une barre"| nreste_sur_la_vue___la_ligne_se_d_plie_s_
  nECR_002 -->|"RN-7 : Clic sur une barre"| nreste_sur_la_vue___message_temporaire___
  nECR_002 -->|"RN-8 : Clic sur une entrée de légende"| nreste_sur_la_vue___la_s_rie_ou_la_part_
  nECR_002 -->|"RN-10 : Clic sur une ligne du classement"| nECR_006
  nECR_002 -->|"RN-10 : Clic sur une ligne du classement"| nECR_001
  nECR_003 -->|"RN-1 : Changement de période ou de pôle"| nreste_sur_la_vue___tuiles__graphique_JH_
  nECR_003 -->|"RN-2 : Changement de périmètre"| nreste_sur_la_vue___tous_les__l_ments_so_
  nECR_003 -->|"RN-3 : Changement de périmètre de regroupements"| nreste_sur_la_vue___tuiles__graphique_JH_
  nECR_003 -->|"RN-4 : Clic sur l'en-tête d'un bloc"| nreste_sur_la_vue___le_bloc_se_d_plie__s_
  nECR_003 -->|"RN-5 : Clic sur une ligne d'activité"| nreste_sur_la_vue___l_activit__se_d_plie_
  nECR_003 -->|"RN-6 : Clic sur une part du camembert"| nreste_sur_la_vue___le_bloc_se_d_plie_s__
  nECR_003 -->|"RN-7 : Clic sur une part du camembert"| nreste_sur_la_vue___message_temporaire___
  nECR_003 -->|"RN-8 : Clic sur une entrée de légende"| nreste_sur_la_vue___la_s_rie__la_part_ou_
  nECR_003 -->|"RN-9 : Clic sur une barre du graphique JH par CDV"| nreste_sur_la_vue___le_bloc_de_m_me__par_
  nECR_003 -->|"RN-10 : Clic sur un en-tête triable"| nreste_sur_la_vue___tri_par_cette_colonn_
  nECR_004 -->|"RN-1 : Changement de CDV"| nreste_sur_la_vue___badge__tuiles__sauf_
  nECR_004 -->|"RN-2 : Changement de période ou de pôle"| nreste_sur_la_vue___tuiles__panneaux_ouv_
  nECR_004 -->|"RN-3 : Clic sur une tuile cliquable"| nreste_sur_la_vue___son_panneau_s_ouvre_
  nECR_004 -->|"RN-4 : Clic sur une ligne de panneau"| nreste_sur_la_vue___la_ligne_se_d_plie___
  nECR_004 -->|"RN-5 : Clic sur l'en-tête d'un bloc"| nreste_sur_la_vue___le_bloc_se_d_plie__s_
  nECR_004 -->|"RN-6 : Clic sur « Tout déplier » ou « Tout replie…"| nreste_sur_la_vue___tous_les_blocs_se_d__
  nECR_004 -->|"RN-7 : Saisie ou modification du terme de recherc…"| nreste_sur_la_vue___seuls_les_projets_do_
  nECR_004 -->|"RN-8 : Champ de recherche vidé"| nreste_sur_la_vue___tous_les_projets_de_
  nECR_004 -->|"RN-9 : Clic sur une ligne projet"| nreste_sur_la_vue___le_projet_se_d_plie_
  nECR_004 -->|"RN-10 : Clic sur un en-tête triable"| nreste_sur_la_vue___les_projets_de_chaqu_
  nECR_004 -->|"RN-11 : Clic sur une entrée de légende"| nreste_sur_la_vue___la_s_rie_corresponda_
  nECR_005 -->|"RN-1 : Changement de période"| nreste_sur_la_vue___tuiles__sauf_Budget_
  nECR_005 -->|"RN-2 : Changement de pôle"| nreste_sur_la_vue___tous_les__l_ments_sa_
  nECR_005 -->|"RN-3 : Clic sur une entrée de légende"| nreste_sur_la_vue___la_s_rie__le_segment_
  nECR_006 -->|"RN-1 : Choix d'un collaborateur dans la liste"| nreste_sur_la_vue___tuiles__panneaux_ouv_
  nECR_006 -->|"RN-2 : Changement de période"| nreste_sur_la_vue___tout_est_recalcul___
  nECR_006 -->|"RN-3 : Clic sur une tuile de catégorie"| nreste_sur_la_vue___son_panneau_s_ouvre_
  nECR_006 -->|"RN-4 : Clic sur l'en-tête d'un bloc du détail"| nreste_sur_la_vue___le_bloc_se_d_plie__s_
  nECR_006 -->|"RN-5 : Clic sur une entrée de légende"| nreste_sur_la_vue___la_s_rie_ou_la_part_
  nECR_006 -->|"RN-6 : Arrivée depuis une autre vue"| nECR_001
  nECR_006 -->|"RN-7 : Choix de l'option initiale « — Choisir un…"| nreste_sur_la_vue__dans_l__tat___aucun_c_
  nECR_006 -->|"RN-8 : Clic sur « ← Retour à la vue Prestataire »"| nECR_007
  nECR_007 -->|"RN-1 : Changement de période ou de pôle"| nreste_sur_la_vue___tuiles__r_partitions_
  nECR_007 -->|"RN-2 : Changement de périmètre de regroupements"| nreste_sur_la_vue___tous_les__l_ments_so_
  nECR_007 -->|"RN-3 : Clic sur un en-tête triable du détail"| nreste_sur_la_vue___tri_par_cette_colonn_
  nECR_007 -->|"RN-4 : Clic sur le nom d'un prestataire"| nECR_006
  nECR_007 -->|"RN-5 : Clic sur une entrée de légende"| nreste_sur_la_vue___la_s_rie_ou_la_part_
  nECR_008 -->|"RN-1 : Ouverture du fichier"| n__Mes_indicateurs____fiche_du_titulaire_
  nECR_008 -->|"RN-2 : Cliquer une entrée de navigation"| nla_vue_choisie__dont_l_entr_e_devient_l_
  nECR_008 -->|"RN-3 : Ouverture du fichier, ou première ouvertur…"| nECR_001
  nECR_008 -->|"RN-4 : Ouverture du fichier"| nECR_001
```

## Éléments sans test

Critères d'acceptation des specs validées ou implémentées, contrôles de surface et règles de navigation des écrans, qu'aucun fichier du projet ne cite (`SPEC-NNNN CA-n`, `ECR-NNN CS-n`).

Aucun.

## Décisions d'architecture

| ADR | Titre | Statut | Date | Specs liées |
|---|---|---|---|---|
| [ADR-0000](decisions/0000-stack-technique.md) | Stack technique | accepté | 2026-11-12 | — |
| [ADR-0001](decisions/0001-mise-point-d-entree.md) | mise comme point d'entrée unique des commandes | accepté | 2026-11-08 | — |
| [ADR-0002](decisions/0002-refonte-table-de-faits-python-et-site-statique.md) | Refonte : règles métier en Python, table de faits, site statique agrégé en JS | accepté | 2026-11-12 | — |
| [ADR-0003](decisions/0003-livrable-fichier-html-unique.md) | Livrable : un fichier HTML unique et autonome par version | accepté | 2026-11-12 | — |
| [ADR-0004](decisions/0004-version-publique-agregee.md) | Version publique : table agrégée, petits pôles regroupés, scan anti-fuite par mot entier | accepté | 2026-11-13 | — |
| [ADR-0005](decisions/0005-test-de-l-affichage-par-faux-dom.md) | Test de l'affichage : fonctions pures et faux DOM écrit à la main, sous `node --test` | accepté | 2026-11-13 | — |
| [ADR-0006](decisions/0006-mois-non-publies-et-portee-du-scan.md) | Mois non publiés, portée du scan anti-fuite et soustraction d'effectifs | accepté | 2026-11-13 | — |
| [ADR-0007](decisions/0007-exports.md) | Exports : image et Excel dans le navigateur sans bibliothèque, PowerPoint et export individuel en Python | accepté | 2026-11-17 | — |
| [ADR-0008](decisions/0008-xlsxwriter-appele-directement-pour-les-classeurs-embarques.md) | XlsxWriter appelé directement pour les classeurs embarqués de la présentation | acceptée | 2026-11-26 | — |

## Vues d'architecture

| Vue | Diagrammes |
|---|---|
| [Architecture](architecture/README.md) | — |
| [Conteneurs](architecture/conteneurs.md) | flowchart |

## Sécurité

Modèle de menaces : [menaces.md](securite/menaces.md).
