---
id: ECR-001
titre: Coquille du site
capacite: restitution-des-indicateurs
statut: actif
---

- **Rôle** : cadre commun à toutes les vues de la page :
  - en-tête : titre, version, période, date de génération ; en version publique, mention des mois non publiés ;
  - navigation entre les vues livrées ;
  - pied de page de traçabilité.

  Il existe en deux versions, nominative et publique, produites par le même gabarit ([SPEC-0003](../specs/0003-squelette-du-site-et-livrables-html.md)).
- **Accès** : la page est un fichier autonome ouvert par double-clic (`file://`), sans authentification. La version nominative est réservée à un usage interne. Sa protection repose sur sa diffusion : bandeau, nom de fichier et dossier distincts (menace M-18). La version publique ne contient aucune donnée nominative. Il n'y a pas d'état « accès refusé » : un destinataire voit tout ce que contient le fichier qu'il a reçu.
- **États** :
  - **chargement** : le sous-titre affiche « Chargement des données… » jusqu'à la fin du premier rendu de la vue initiale ; la page ne reste jamais dans cet état, ni après un succès, ni après une erreur ;
  - **données illisibles** : le bloc de données est absent ou ne se décode pas (SRV-012), ou une erreur survient pendant la construction ou le premier rendu d'une vue, à l'ouverture de la page ou à la première ouverture de cette vue après le démarrage (RN-5). Le message « Les données de cette page sont illisibles. Demandez un nouveau fichier à l'équipe qui le produit. » remplace le contenu de toutes les vues, y compris d'une vue déjà affichée ; aucune vue, même partielle, n'est laissée, et le sous-titre n'affiche plus « Chargement des données… » ;
  - **JavaScript désactivé** : le message « Cette page a besoin de JavaScript pour afficher les indicateurs. » est affiché (`<noscript>`) ;
  - **table vide** : la coquille s'affiche normalement, avec la période « aucune donnée » ; chaque vue affiche son propre état vide.
- **Thème** : il suit le réglage clair ou sombre du système (`prefers-color-scheme`), sans bouton de bascule ; les 16 couleurs de marque et la palette CDV ne changent pas d'un thème à l'autre.
- **Navigation** : seules les vues livrées y figurent, sans entrée désactivée. Chaque vue a ses propres filtres ; la coquille n'en porte aucun.

| Donnée | Libellé | Type et format | Obligatoire | Mode | Source ou destination | Contrôles |
|---|---|---|---|---|---|---|
| `titre` | Indicateurs Département d'Architecture | texte fixe du gabarit | oui | affichage | gabarit (SRV-008) | — |
| `bandeau_nominatif` | NOMINATIF — usage interne | texte fixe, version nominative seulement, absent du HTML public | oui (nominatif) | affichage | gabarit (SRV-008) | — |
| `periode` | Données de … à … | deux mois au format `Septembre 2026`, ou « aucune donnée » ; version nominative : premier et dernier mois de la table de faits ; version publique : premier et dernier mois publiés, « aucune donnée » si aucun mois n'est publié ([SPEC-0003](../specs/0003-squelette-du-site-et-livrables-html.md), section 3, [ADR-0006](../decisions/0006-mois-non-publies-et-portee-du-scan.md)) | oui | affichage | métadonnées du bloc de données (SRV-007, décodé par SRV-012) | — |
| `mois_non_publies` | Mois non publiés : … | version publique seulement, quand au moins un mois de la table de faits n'est pas publié : « Mois non publiés : » suivi des mois au format `Septembre 2026`, dans l'ordre chronologique, séparés par une virgule et une espace ; absente sinon, et toujours absente de la version nominative | non | affichage | métadonnées (liste établie par SRV-006, embarquée par SRV-007, décodée par SRV-012) ; [SPEC-0003](../specs/0003-squelette-du-site-et-livrables-html.md), section 4, [ADR-0006](../decisions/0006-mois-non-publies-et-portee-du-scan.md) | — |
| `date_generation` | Générée le … | `JJ/MM/AAAA à HH:MM`, heure locale du poste de génération | oui | affichage | métadonnées (SRV-007, SRV-012) | — |
| `vues` | Navigation | une entrée par vue livrée, dans cet ordre : « Vue Département » ([ECR-002](ECR-002-vue-departement.md)), « Vue CDV » ([ECR-003](ECR-003-vue-cdv.md)) | oui | affichage | gabarit (SRV-008) | — |
| `empreintes` | Sources | pour les charges, la planif, le budget OBC et la table des bascules : empreinte SHA-256 (64 caractères hexadécimaux) et date de modification | oui | affichage | métadonnées (SRV-007, issues de SRV-001 et SRV-002) | — |
| `fichiers_sources` | Fichier | nom du fichier source retenu ; version nominative seulement | oui (nominatif) | affichage | métadonnées (SRV-007, issues de SRV-001) | — |

| Action | Disponible si | Déclenche | Suite |
|---|---|---|---|
| Ouverture de la page | — | SRV-012 (décodage), puis premier rendu de la vue initiale | RN-1, RN-3, RN-4 ou RN-5 |
| Cliquer une entrée de navigation | données décodées | affichage de la vue ; à sa première ouverture, sa construction et son premier rendu | RN-2 ou RN-5 |

## Contrôles de surface
Aucun : la coquille ne comporte aucune saisie.

## Règles de navigation
Tous les départs de cet écran, y compris les erreurs. Il n'y a ni retour, ni annulation, ni session : la page est un fichier local.

| Id | Événement | Condition | Vers |
|---|---|---|---|
| **RN-1** | Ouverture de la page | données décodées | Vue Département ([ECR-002](ECR-002-vue-departement.md)), filtres à leur valeur initiale |
| **RN-2** | Cliquer une entrée de navigation | — | la vue choisie, dont l'entrée devient l'entrée active ; cliquer l'entrée active ne change rien. La vue retrouve l'état où on l'a laissée (filtres, lignes ou blocs dépliés, tris) ; à sa première visite, elle est dans son état initial. L'état est perdu à la fermeture de la page |
| **RN-3** | Ouverture de la page | bloc de données absent ou illisible | reste sur la coquille, avec le message d'état « données illisibles » à la place des vues ; aucune vue n'est affichée |
| **RN-4** | Ouverture de la page | JavaScript désactivé | reste sur la coquille, avec le message `<noscript>` |
| **RN-5** | Ouverture de la page, ou première ouverture d'une vue après le démarrage (par exemple premier clic sur « Vue CDV ») | données décodées, mais une erreur survient pendant la construction ou le premier rendu de la vue | la page entière passe dans l'état « données illisibles » : reste sur la coquille, avec le même message d'état que RN-3 à la place de toutes les vues, y compris la vue déjà affichée ; aucune vue, même partielle, n'est laissée ; le sous-titre n'affiche plus « Chargement des données… » ([SPEC-0003](../specs/0003-squelette-du-site-et-livrables-html.md) CA-82) |

## Historique
| Spec | Changement |
|---|---|
| [SPEC-0003](../specs/0003-squelette-du-site-et-livrables-html.md) | Création |
| [SPEC-0003](../specs/0003-squelette-du-site-et-livrables-html.md) | Révision du 2026-11-13 : donnée `mois_non_publies` (version publique, [ADR-0006](../decisions/0006-mois-non-publies-et-portee-du-scan.md)) ; état « données illisibles » étendu aux erreurs du premier rendu (RN-5) |
| [SPEC-0003](../specs/0003-squelette-du-site-et-livrables-html.md) | Révision du 2026-11-13 : `periode` de la version publique bornée aux mois publiés |
| [SPEC-0005](../specs/0005-vue-cdv.md) | Donnée `vues` : seconde entrée « Vue CDV », après « Vue Département » ; la vue initiale reste la Vue Département (RN-1 inchangée) ; RN-2 : une vue retrouve ses filtres, ses dépliages et ses tris quand on y revient |
| [SPEC-0003](../specs/0003-squelette-du-site-et-livrables-html.md) | Révision du 2026-11-17 : RN-5 et état « données illisibles » étendus à une erreur à la construction ou au premier rendu d'une vue ouverte après le démarrage ; la page entière passe dans cet état |
