---
id: ECR-008
titre: Page individuelle
capacite: restitution-des-indicateurs
statut: actif
---

- **Rôle** : fichier HTML personnel remis à un collaborateur, le titulaire. Il y voit trois choses :
  - ses propres indicateurs (« Mes indicateurs ») ;
  - ceux de son pôle (« Mon équipe ») ;
  - ceux du département (« Notre département »).

  Les deux dernières vues reposent sur la composition publique complète, embarquée telle que dans la page publique. Le fichier est produit par la commande d'export individuel ([SPEC-0012](../specs/0012-export-individuel-par-collaborateur.md)), sous le nom `Indicateurs_<nom>_<AAAA-MM>_PERSONNEL.html`. Il est assemblé par le gabarit des pages du site et réutilise leurs vues ([ECR-006](ECR-006-vue-collaborateur.md), [ECR-002](ECR-002-vue-departement.md)).
- **Accès** : fichier autonome ouvert par double-clic (`file://`), hors ligne, sans authentification. Il est destiné à son seul titulaire. Sa protection repose sur la remise par l'analyste, sur le nom du titulaire dans le nom du fichier, dans le titre et dans le bandeau, et sur son contenu : rien sur un tiers au-delà de la page publique. Il n'y a pas d'état « accès refusé » : quiconque ouvre le fichier voit tout ce qu'il contient.
- **États** :
  - **chargement**, **données illisibles** (bloc absent, illisible, ou erreur à la construction ou au premier rendu d'une vue), **JavaScript désactivé** : mêmes messages et même comportement que la coquille du site ([ECR-001](ECR-001-coquille-du-site.md) RN-3 à ECR-001 RN-5) ;
  - **équipe non diffusée** : le code du pôle du titulaire (métadonnées) est vide, vaut `Autres pôles`, ou ne porte aucune ligne de la table publique embarquée (pôle publié aucun mois). Cette décision est prise dans le navigateur, par une égalité et un comptage (SRV-011). « Mon équipe » n'affiche que le message « Les indicateurs de l’équipe ne sont pas diffusés : elle compte moins de 3 collaborateurs. » (apostrophe typographique U+2019) ;
  - **sélection vide** : chaque vue suit l'état vide de la vue qu'elle réutilise.

La page n'a pas de saisie. Les données affichées sont calculées par SRV-011 (moteur d'agrégation), sur le bloc de version `individuel` composé par SRV-018, encodé par SRV-007, assemblé par SRV-008 et décodé par SRV-012.

| Donnée | Libellé | Type et format | Obligatoire | Mode | Source ou destination | Contrôles |
|---|---|---|---|---|---|---|
| `titre_page` | Indicateurs de <nom affiché> (personnel) | texte du titre de la page (`<title>`), nom échappé pour le contexte HTML | oui | affichage | nom affiché du titulaire, métadonnées (SRV-018) ; gabarit (SRV-008) | — |
| `bandeau_titulaire` | PERSONNEL — destiné à <nom affiché> | texte dans l'en-tête, visible sur les trois vues, rendu comme texte ; le nom n'entre dans aucun attribut | oui | affichage | métadonnées (SRV-018, SRV-012) | — |
| `periode` | Données de … à … | premier et dernier `annee_mois` de la table de faits, au format `Septembre 2026` | oui | affichage | métadonnées (SRV-018, SRV-012) | — |
| `mois_non_publies` | Mois non publiés : … | quand au moins un mois n'est pas publié dans la version publique : la liste, au format de la coquille publique ; absente sinon | non | affichage | composition publique (SRV-006), embarquée par SRV-018 | — |
| `date_generation` | Générée le … | `JJ/MM/AAAA à HH:MM` | oui | affichage | métadonnées (horloge de la commande, SRV-020) | — |
| `empreintes` | Sources | empreinte SHA-256 et date de modification des trois sources et de la table des bascules ; sans nom de fichier source | oui | affichage | métadonnées (SRV-001, SRV-002, via SRV-018) | — |
| `vues` | Navigation | trois entrées, dans cet ordre : « Mes indicateurs », « Mon équipe », « Notre département » ; aucune autre vue du site | oui | affichage | gabarit (SRV-008), version `individuel` (SRV-012) | — |
| `mes_indicateurs` | Mes indicateurs | Vue Collaborateur ([ECR-006](ECR-006-vue-collaborateur.md)) appliquée aux lignes du titulaire : filtre Période (tous les mois de la table de faits), tuiles, tuiles de catégorie et panneaux, trois graphiques, détail par regroupement ; ni liste Collaborateur, ni état « aucun collaborateur choisi », ni bouton de retour | — | affichage | lignes du titulaire, avec leurs colonnes d'affichage calculées sur ses seules lignes, et liste des mois de la table (SRV-018) ; SRV-011 | — |
| `mon_equipe` | Mon équipe | Vue Département de la version publique ([ECR-002](ECR-002-vue-departement.md)), pôle fixé au pôle du titulaire, sans filtre Pôle : filtres Période (mois publiés du pôle) et Regroupements, tuiles (effectif précalculé), répartitions, évolution, détail sans niveau collaborateur ni classement ; mention de cumul limité aux mois publiés du pôle ; ou le message de l'état « équipe non diffusée » | — | affichage | composition publique complète (SRV-006, embarquée par SRV-018), filtrée par SRV-011 sur le libellé public de pôle égal au code du pôle du titulaire (métadonnées, SRV-018) | — |
| `notre_departement` | Notre département | Vue Département de la version publique ([ECR-002](ECR-002-vue-departement.md)), « Tous les pôles OGUR », sans filtre Pôle ; filtres Période (mois publiés) et Regroupements ; sans élément de la Vue OBC | — | affichage | composition publique complète (SRV-006, embarquée par SRV-018) ; SRV-011 | — |

| Action | Disponible si | Déclenche | Suite |
|---|---|---|---|
| Ouverture du fichier | — | SRV-012 (décodage), puis premier rendu de « Mes indicateurs » | RN-1 ou RN-3 |
| Cliquer une entrée de navigation | données décodées | affichage de la vue ; à sa première ouverture, sa construction et son premier rendu | RN-2 ou RN-3 |
| Actions de « Mes indicateurs » : choisir une période, cliquer une tuile de catégorie, l'en-tête d'un bloc ou une entrée de légende | vue affichée | SRV-011 | règles de [ECR-006](ECR-006-vue-collaborateur.md) (ECR-006 RN-2 à ECR-006 RN-5) ; ECR-006 RN-1, ECR-006 RN-6, ECR-006 RN-7 et ECR-006 RN-8 sans objet (ni liste, ni arrivée depuis une autre vue, ni bouton de retour) |
| Actions de « Mon équipe » et de « Notre département » : choisir une période ou un périmètre de regroupements, déplier une ligne, trier, cliquer une barre ou une entrée de légende | vue affichée, équipe diffusée pour « Mon équipe » | SRV-011 | règles de [ECR-002](ECR-002-vue-departement.md) applicables à la version publique ; le changement de pôle est sans objet (pas de filtre Pôle) |

Aucun bouton d'export (« Télécharger », « Copier », « Exporter en Excel ») n'existe dans cette page.

## Contrôles de surface
Aucun : la page ne comporte que des listes de choix fermées, sans saisie libre.

## Règles de navigation
Tous les départs de cet écran, y compris les erreurs. Il n'y a ni retour, ni annulation, ni session : la page est un fichier local. Aucune vue n'en ouvre une autre.

| Id | Événement | Condition | Vers |
|---|---|---|---|
| **RN-1** | Ouverture du fichier | données décodées | « Mes indicateurs », fiche du titulaire, période « Tous les mois (cumulé) », panneaux fermés et blocs repliés |
| **RN-2** | Cliquer une entrée de navigation | — | la vue choisie, dont l'entrée devient l'entrée active ; cliquer l'entrée active ne change rien. La vue retrouve l'état où on l'a laissée ; à sa première visite, elle est dans son état initial. L'état est perdu à la fermeture du fichier |
| **RN-3** | Ouverture du fichier, ou première ouverture d'une vue | bloc absent ou illisible, ou erreur à la construction ou au premier rendu de la vue | la page entière passe dans l'état « données illisibles », avec le message de [ECR-001](ECR-001-coquille-du-site.md) RN-3 ; aucune vue, même partielle, n'est laissée |
| **RN-4** | Ouverture du fichier | JavaScript désactivé | reste sur l'en-tête, avec le message `<noscript>` de [ECR-001](ECR-001-coquille-du-site.md) |

## Historique
| Spec | Changement |
|---|---|
| [SPEC-0012](../specs/0012-export-individuel-par-collaborateur.md) | Création. Décisions du 2026-11-20 intégrées : composition publique complète embarquée, « Mon équipe » filtrée sur le pôle du titulaire ; colonnes d'affichage de « Mes indicateurs » calculées sur les seules lignes du titulaire ; nom échappé dans le titre ; fichier suffixé `_PERSONNEL` |
| [SPEC-0012](../specs/0012-export-individuel-par-collaborateur.md) | Révision du 2026-11-23 (alignement sur l'implémentation) : état « équipe non diffusée » décrit tel qu'implémenté (code du pôle vide, `Autres pôles` ou sans ligne publique, décidé dans le navigateur) |
| [SPEC-0012](../specs/0012-export-individuel-par-collaborateur.md) | Révision du 2026-11-24 : texte du message « équipe non diffusée » aligné sur le code (apostrophe typographique dans « l’équipe », [SPEC-0012](../specs/0012-export-individuel-par-collaborateur.md) CA-26) |
