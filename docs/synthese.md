# Synthèse de la documentation

<!-- Fichier généré par `mise run docs:sync` : ne pas modifier à la main. -->

Vue d'ensemble tirée des fichiers de `docs/` et des citations (`SPEC-NNNN CA-n`, `ECR-NNN CS-n`) dans le code. Pour la mettre à jour : `mise run docs:sync`.

## Capacités

| Capacité | Domaine | Specs | Écrans | Services | Testés |
|---|---|---|---|---|---|
| [Restitution des indicateurs](capacites/restitution-des-indicateurs.md) | — | 3 | 3 | 7 | 185/185 |
| [Sources et table de faits](capacites/sources-et-table-de-faits.md) | — | 2 | 0 | 5 | 86/86 |

## Spécifications

5 validée.

| Capacité | Spec | Titre | Statut | ADR | Critères | Écrans | Testés |
|---|---|---|---|---|---|---|---|
| [Restitution des indicateurs](capacites/restitution-des-indicateurs.md) | [SPEC-0003](specs/0003-squelette-du-site-et-livrables-html.md) | Squelette du site et livrables HTML | validée | — | 82 | [ECR-001](ecrans/ECR-001-coquille-du-site.md), [ECR-002](ecrans/ECR-002-vue-departement.md) | 82/82 |
| [Restitution des indicateurs](capacites/restitution-des-indicateurs.md) | [SPEC-0004](specs/0004-vue-departement.md) | Vue Département | validée | — | 37 | [ECR-001](ecrans/ECR-001-coquille-du-site.md), [ECR-002](ecrans/ECR-002-vue-departement.md) | 37/37 |
| [Restitution des indicateurs](capacites/restitution-des-indicateurs.md) | [SPEC-0005](specs/0005-vue-cdv.md) | Vue CDV | validée | — | 42 | [ECR-001](ecrans/ECR-001-coquille-du-site.md), [ECR-003](ecrans/ECR-003-vue-cdv.md) | 42/42 |
| [Sources et table de faits](capacites/sources-et-table-de-faits.md) | [SPEC-0001](specs/0001-lecture-des-sources-et-table-de-faits.md) | Lecture des sources et table de faits | validée | — | 61 | — | 61/61 |
| [Sources et table de faits](capacites/sources-et-table-de-faits.md) | [SPEC-0002](specs/0002-indicateurs-independants-des-filtres.md) | Indicateurs indépendants des filtres | validée | — | 25 | — | 25/25 |

## Écrans

| Capacité | Écran | Titre | Statut | Contrôles | Navigation | Testés | Specs |
|---|---|---|---|---|---|---|---|
| [Restitution des indicateurs](capacites/restitution-des-indicateurs.md) | [ECR-001](ecrans/ECR-001-coquille-du-site.md) | Coquille du site | actif | 0 | 5 | 5/5 | SPEC-0003, SPEC-0004, SPEC-0005 |
| [Restitution des indicateurs](capacites/restitution-des-indicateurs.md) | [ECR-002](ecrans/ECR-002-vue-departement.md) | Vue Département | actif | 0 | 9 | 9/9 | SPEC-0003, SPEC-0004 |
| [Restitution des indicateurs](capacites/restitution-des-indicateurs.md) | [ECR-003](ecrans/ECR-003-vue-cdv.md) | Vue CDV | actif | 0 | 10 | 10/10 | SPEC-0005 |

### Navigation — Restitution des indicateurs

```mermaid
flowchart LR
  nECR_001["ECR-001 — Coquille du site"]
  nECR_002["ECR-002 — Vue Département"]
  nla_vue_choisie__dont_l_entr_e_devient_l_["la vue choisie, dont l'entrée devient l…"]
  nreste_sur_la_coquille__avec_le_message_["reste sur la coquille, avec le message…"]
  nla_page_enti_re_passe_dans_l__tat___don_["la page entière passe dans l'état « don…"]
  nreste_sur_la_vue___tuiles__graphiques__["reste sur la vue ; tuiles, graphiques,…"]
  nreste_sur_la_vue___seuls_le_graphique_p_["reste sur la vue ; seuls le graphique p…"]
  nreste_sur_la_vue___la_ligne_se_d_plie___["reste sur la vue ; la ligne se déplie (…"]
  nreste_sur_la_vue___l_activit__se_d_plie_["reste sur la vue ; l'activité se déplie…"]
  nreste_sur_la_vue___tri_par_cette_colonn_["reste sur la vue ; tri par cette colonn…"]
  nreste_sur_la_vue___la_ligne_se_d_plie_s_["reste sur la vue ; la ligne se déplie s…"]
  nreste_sur_la_vue___message_temporaire___["reste sur la vue ; message temporaire «…"]
  nreste_sur_la_vue___la_s_rie_ou_la_part_["reste sur la vue ; la série ou la part…"]
  nreste_sur_la_vue__sans_effet__la_Vue_Co_["reste sur la vue, sans effet (la Vue Co…"]
  nECR_003["ECR-003 — Vue CDV"]
  nreste_sur_la_vue___tuiles__graphique_JH_["reste sur la vue ; tuiles, graphique JH…"]
  nreste_sur_la_vue___tous_les__l_ments_so_["reste sur la vue ; tous les éléments so…"]
  nreste_sur_la_vue___le_bloc_se_d_plie__s_["reste sur la vue ; le bloc se déplie (s…"]
  nreste_sur_la_vue___le_bloc_se_d_plie_s__["reste sur la vue ; le bloc se déplie s'…"]
  nreste_sur_la_vue___la_s_rie__la_part_ou_["reste sur la vue ; la série, la part ou…"]
  nreste_sur_la_vue___le_bloc_de_m_me__par_["reste sur la vue ; le bloc de même par…"]
  nECR_001 -->|"RN-1 : Ouverture de la page"| nECR_002
  nECR_001 -->|"RN-2 : Cliquer une entrée de navigation"| nla_vue_choisie__dont_l_entr_e_devient_l_
  nECR_001 -->|"RN-3 : Ouverture de la page"| nreste_sur_la_coquille__avec_le_message_
  nECR_001 -->|"RN-4 : Ouverture de la page"| nreste_sur_la_coquille__avec_le_message_
  nECR_001 -->|"RN-5 : Ouverture de la page, ou première ouvertur…"| nla_page_enti_re_passe_dans_l__tat___don_
  nECR_002 -->|"RN-1 : Changement de période ou de pôle"| nreste_sur_la_vue___tuiles__graphiques__
  nECR_002 -->|"RN-2 : Changement de périmètre de regroupements"| nreste_sur_la_vue___seuls_le_graphique_p_
  nECR_002 -->|"RN-3 : Clic sur une ligne de regroupement"| nreste_sur_la_vue___la_ligne_se_d_plie___
  nECR_002 -->|"RN-4 : Clic sur une ligne d'activité"| nreste_sur_la_vue___l_activit__se_d_plie_
  nECR_002 -->|"RN-5 : Clic sur un en-tête triable"| nreste_sur_la_vue___tri_par_cette_colonn_
  nECR_002 -->|"RN-6 : Clic sur une barre"| nreste_sur_la_vue___la_ligne_se_d_plie_s_
  nECR_002 -->|"RN-7 : Clic sur une barre"| nreste_sur_la_vue___message_temporaire___
  nECR_002 -->|"RN-8 : Clic sur une entrée de légende"| nreste_sur_la_vue___la_s_rie_ou_la_part_
  nECR_002 -->|"RN-9 : Clic sur une ligne du classement"| nreste_sur_la_vue__sans_effet__la_Vue_Co_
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

## Vues d'architecture

| Vue | Diagrammes |
|---|---|
| [Architecture](architecture/README.md) | — |
| [Conteneurs](architecture/conteneurs.md) | flowchart |

## Sécurité

Modèle de menaces : [menaces.md](securite/menaces.md).
