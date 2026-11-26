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

  Il existe en deux versions, nominative et publique, produites par le même gabarit ([SPEC-0003](../specs/0003-squelette-du-site-et-livrables-html.md)). Le même gabarit produit aussi la page individuelle, troisième version (`individuel`), qui a sa propre fiche ([ECR-008](ECR-008-page-individuelle.md), [SPEC-0012](../specs/0012-export-individuel-par-collaborateur.md)) : son en-tête, sa navigation et ses vues y sont décrits. La coquille des pages nominative et publique n'en est pas modifiée.
- **Accès** : la page est un fichier autonome ouvert par double-clic (`file://`), sans authentification. La version nominative est réservée à un usage interne. Sa protection repose sur sa diffusion : bandeau, nom de fichier et dossier distincts (menace M-18). La version publique ne contient aucune donnée nominative. Il n'y a pas d'état « accès refusé » : un destinataire voit tout ce que contient le fichier qu'il a reçu.
- **États** :
  - **chargement** : le sous-titre affiche « Chargement des données… » jusqu'à la fin du premier rendu de la vue initiale ; la page ne reste jamais dans cet état, ni après un succès, ni après une erreur ;
  - **données illisibles** : le bloc de données est absent ou ne se décode pas (SRV-012), ou une erreur survient pendant la construction ou le premier rendu d'une vue, à l'ouverture de la page ou à la première ouverture de cette vue après le démarrage (RN-5). Le message « Les données de cette page sont illisibles. Demandez un nouveau fichier à l'équipe qui le produit. » remplace le contenu de toutes les vues, y compris d'une vue déjà affichée ; aucune vue, même partielle, n'est laissée, et le sous-titre n'affiche plus « Chargement des données… » ;
  - **JavaScript désactivé** : le message « Cette page a besoin de JavaScript pour afficher les indicateurs. » est affiché (`<noscript>`) ;
  - **table vide** : la coquille s'affiche normalement, avec la période « aucune donnée » ; chaque vue affiche son propre état vide.
- **Thème** : il suit le réglage clair ou sombre du système (`prefers-color-scheme`), sans bouton de bascule ; les 16 couleurs de marque et la palette CDV ne changent pas d'un thème à l'autre.
- **Navigation** : seules les vues livrées y figurent, sans entrée désactivée. Les vues nominatives (Collaborateur, Prestataire) ne figurent que dans la version nominative. Dans la version publique, elles n'ont ni entrée de navigation, ni élément construit, ni donnée ; leur code d'affichage, unique ([ADR-0003](../decisions/0003-livrable-fichier-html-unique.md)), y est présent mais jamais exécuté. Chaque vue a ses propres filtres ; la coquille n'en porte aucun. Une vue peut en ouvrir une autre en lui transmettant un état (RN-6), dans la version nominative seulement.
- **Exports** (communs à toutes les vues, [SPEC-0010](../specs/0010-exports-image-et-excel-dans-le-navigateur.md)) : la coquille ne porte aucun bouton d'export, mais elle fixe les règles communes aux boutons que portent les vues :
  - chaque carte de graphique porte, dans son en-tête, « Télécharger » (⭳, infobulle « Télécharger l'image (PNG) ») et « Copier » (⧉, infobulle « Copier l'image ») ; chaque tableau « Détail… » et chaque panneau de tuile cliquable ouvert porte « Exporter en Excel », au même emplacement ;
  - nom des fichiers : `<titre>_<filtres>_<AAAA-MM-JJ>[_NOMINATIF].<png|xlsx>` ([SPEC-0010](../specs/0010-exports-image-et-excel-dans-le-navigateur.md), section 5), date du jour lue sur l'horloge de la page ; `_NOMINATIF` dans la seule version nominative ; un libellé de filtre vide après normalisation est omis (jamais de `__`, ni de `_` ou `-` en tête) ; la partie `<titre>_<filtres>` est tronquée à 100 caractères puis privée d'un `-` ou `_` final ; dans la Vue Collaborateur, le nom du collaborateur choisi figure dans le nom (la Vue Prestataire n'a pas de personne choisie) ;
  - image d'un graphique : redessinée sur fond blanc aux couleurs de texte et de grille du thème clair, quel que soit le thème de la page ; en version nominative, la mention « NOMINATIF — usage interne » est dessinée dans l'image, téléchargée ou copiée ; aucune mention en version publique ; le mot de la mention est construit à l'exécution, jamais écrit en capitales dans le code embarqué dans la page publique ;
  - « Copier » écrit dans le presse-papiers sans jamais le lire ; il est présent dans les deux versions ; quand l'image ne peut être produite, le message est « L'export a échoué. », même si le presse-papiers refuse aussi l'écriture ;
  - une carte dont le graphique est remplacé par un message (Projection à l'année de la Vue OBC en mois isolé) a ses boutons masqués tant que le graphique n'est pas affiché ;
  - Excel : une seule feuille, nommée d'après le titre privé des caractères `\ / ? * [ ] :` puis tronqué à 31 caractères ; une colonne sans en-tête à l'écran n'est pas exportée ;
  - lignes d'en-tête de l'Excel : en version nominative, « NOMINATIF — usage interne » ; puis, dans les deux versions, une ligne de contexte « <titre> — <filtres> — données de <Mois AAAA> à <Mois AAAA> — page générée le JJ/MM/AAAA à HH:MM », tirée de `periode` et `date_generation` ; puis les en-têtes de colonnes ;
  - messages temporaires, affichés 2,6 secondes près de l'élément exporté : « Image copiée. », « Copie impossible dans ce navigateur : utilisez Télécharger. », « L'export a échoué. » ;
  - le classement des collaborateurs ([ECR-002](ECR-002-vue-departement.md)) et le croisement prestataire × projet ([ECR-007](ECR-007-vue-prestataire.md)) n'ont pas de bouton d'export ;
  - un export ne modifie jamais l'état de la vue ni la vue active, et une erreur d'export n'amène jamais l'état « données illisibles » ;
  - version publique : seuls existent les boutons des vues publiques, sur leurs données agrégées.

| Donnée | Libellé | Type et format | Obligatoire | Mode | Source ou destination | Contrôles |
|---|---|---|---|---|---|---|
| `titre` | Indicateurs Département d'Architecture | texte fixe du gabarit | oui | affichage | gabarit (SRV-008) | — |
| `bandeau_nominatif` | NOMINATIF — usage interne | texte fixe, version nominative seulement, absent du HTML public | oui (nominatif) | affichage | gabarit (SRV-008) | — |
| `periode` | Données de … à … | deux mois au format `Septembre 2026`, ou « aucune donnée » ; version nominative : premier et dernier mois de la table de faits ; version publique : premier et dernier mois publiés, « aucune donnée » si aucun mois n'est publié ([SPEC-0003](../specs/0003-squelette-du-site-et-livrables-html.md), section 3, [ADR-0006](../decisions/0006-mois-non-publies-et-portee-du-scan.md)) | oui | affichage | métadonnées du bloc de données (SRV-007, décodé par SRV-012) | — |
| `mois_non_publies` | Mois non publiés : … | version publique seulement, quand au moins un mois de la table de faits n'est pas publié : « Mois non publiés : » suivi des mois au format `Septembre 2026`, dans l'ordre chronologique, séparés par une virgule et une espace ; absente sinon, et toujours absente de la version nominative | non | affichage | métadonnées (liste établie par SRV-006, embarquée par SRV-007, décodée par SRV-012) ; [SPEC-0003](../specs/0003-squelette-du-site-et-livrables-html.md), section 4, [ADR-0006](../decisions/0006-mois-non-publies-et-portee-du-scan.md) | — |
| `date_generation` | Générée le … | `JJ/MM/AAAA à HH:MM`, heure locale du poste de génération | oui | affichage | métadonnées (SRV-007, SRV-012) | — |
| `vues` | Navigation | une entrée par vue livrée, dans cet ordre : « Vue Département » ([ECR-002](ECR-002-vue-departement.md)), « Vue CDV » ([ECR-003](ECR-003-vue-cdv.md)), « Vue Projet » ([ECR-004](ECR-004-vue-projet.md)), « Vue OBC » ([ECR-005](ECR-005-vue-obc.md)) ; puis, **dans la version nominative seulement**, « Vue Collaborateur » ([ECR-006](ECR-006-vue-collaborateur.md)) et « Vue Prestataire » ([ECR-007](ECR-007-vue-prestataire.md)). La version publique n'a ni ces deux entrées ni ces deux vues : elles n'y sont jamais construites ([ADR-0004](../decisions/0004-version-publique-agregee.md)) | oui | affichage | gabarit (SRV-008) ; version lue dans le bloc de données (SRV-012) | — |
| `empreintes` | Sources | pour les charges, la planif, le budget OBC et la table des bascules : empreinte SHA-256 (64 caractères hexadécimaux) et date de modification | oui | affichage | métadonnées (SRV-007, issues de SRV-001 et SRV-002) | — |
| `fichiers_sources` | Fichier | nom du fichier source retenu ; version nominative seulement | oui (nominatif) | affichage | métadonnées (SRV-007, issues de SRV-001) | — |

| Action | Disponible si | Déclenche | Suite |
|---|---|---|---|
| Ouverture de la page | — | SRV-012 (décodage), puis premier rendu de la vue initiale | RN-1, RN-3, RN-4 ou RN-5 |
| Cliquer une entrée de navigation | données décodées | affichage de la vue ; à sa première ouverture, sa construction et son premier rendu | RN-2 ou RN-5 |
| Ouvrir une vue depuis une autre vue (classement de la Vue Département, nom d'un prestataire, bouton de retour) | version nominative | affichage de la vue cible avec l'état transmis ; à sa première ouverture, sa construction et son premier rendu | RN-6 ou RN-5 |
| Cliquer « Télécharger » sur un graphique (toute vue) | graphique affiché | SRV-013 | RN-7 ou RN-11 |
| Cliquer « Copier » sur un graphique (toute vue) | graphique affiché | SRV-013 | RN-8, RN-9 ou RN-11 |
| Cliquer « Exporter en Excel » sur un tableau « Détail… » ou un panneau ouvert (toute vue) | tableau ou panneau affiché | SRV-014 | RN-10 ou RN-11 |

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
| **RN-6** | Ouverture d'une vue depuis une autre vue : clic sur une ligne du classement de la Vue Département ([ECR-002](ECR-002-vue-departement.md) RN-10), sur le nom d'un prestataire ([ECR-007](ECR-007-vue-prestataire.md) RN-4) ou sur « ← Retour à la vue Prestataire » ([ECR-006](ECR-006-vue-collaborateur.md) RN-8) | version nominative ; aucune erreur à la construction ni au premier rendu de la vue cible | la vue cible, dont l'entrée devient l'entrée active, comme par RN-2. Elle reçoit l'état transmis par la vue d'origine (collaborateur et période pour la Vue Collaborateur) et garde le reste de son état. La vue d'origine garde le sien. Une erreur à la construction ou au premier rendu mène à RN-5 |
| **RN-7** | Clic sur « Télécharger » d'un graphique | l'image est produite | reste sur la vue, dans le même état ; le navigateur reçoit le PNG sous le nom des exports ([SPEC-0010](../specs/0010-exports-image-et-excel-dans-le-navigateur.md) CA-7) |
| **RN-8** | Clic sur « Copier » d'un graphique | presse-papiers disponible et écriture acceptée | reste sur la vue, dans le même état ; le PNG est dans le presse-papiers ; message temporaire « Image copiée. » ; aucun téléchargement |
| **RN-9** | Clic sur « Copier » d'un graphique | `navigator.clipboard.write` ou `ClipboardItem` absent, ou écriture refusée par le navigateur | reste sur la vue, dans le même état ; message temporaire « Copie impossible dans ce navigateur : utilisez Télécharger. » ; aucun téléchargement ; « Télécharger » reste disponible |
| **RN-10** | Clic sur « Exporter en Excel » | le classeur est écrit | reste sur la vue, dans le même état (dépliages, tris, recherche, panneaux) ; le navigateur reçoit le `.xlsx` sous le nom des exports |
| **RN-11** | Clic sur un bouton d'export | la production de l'image (téléchargement ou copie) ou l'écriture du classeur échoue | reste sur la vue, contenu et graphiques inchangés ; message temporaire « L'export a échoué. » ; la page ne passe pas dans l'état « données illisibles » (pas de RN-5) |

## Historique
| Spec | Changement |
|---|---|
| [SPEC-0003](../specs/0003-squelette-du-site-et-livrables-html.md) | Création |
| [SPEC-0003](../specs/0003-squelette-du-site-et-livrables-html.md) | Révision du 2026-11-13 : donnée `mois_non_publies` (version publique, [ADR-0006](../decisions/0006-mois-non-publies-et-portee-du-scan.md)) ; état « données illisibles » étendu aux erreurs du premier rendu (RN-5) |
| [SPEC-0003](../specs/0003-squelette-du-site-et-livrables-html.md) | Révision du 2026-11-13 : `periode` de la version publique bornée aux mois publiés |
| [SPEC-0005](../specs/0005-vue-cdv.md) | Donnée `vues` : seconde entrée « Vue CDV », après « Vue Département » ; la vue initiale reste la Vue Département (RN-1 inchangée) ; RN-2 : une vue retrouve ses filtres, ses dépliages et ses tris quand on y revient |
| [SPEC-0003](../specs/0003-squelette-du-site-et-livrables-html.md) | Révision du 2026-11-17 : RN-5 et état « données illisibles » étendus à une erreur à la construction ou au premier rendu d'une vue ouverte après le démarrage ; la page entière passe dans cet état |
| [SPEC-0006](../specs/0006-vue-projet.md) | Donnée `vues` : troisième entrée « Vue Projet », après « Vue CDV » ; la vue initiale reste la Vue Département |
| [SPEC-0007](../specs/0007-vue-obc.md) | Donnée `vues` : quatrième entrée « Vue OBC », après « Vue Projet » ; la vue initiale reste la Vue Département |
| [SPEC-0008](../specs/0008-vue-collaborateur.md) | Donnée `vues` : cinquième entrée « Vue Collaborateur », après « Vue OBC », dans la version nominative seulement ; RN-6 : ouverture d'une vue depuis une autre vue ; Navigation : code des vues nominatives présent mais jamais exécuté dans la version publique |
| [SPEC-0009](../specs/0009-vue-prestataire.md) | Donnée `vues` : sixième entrée « Vue Prestataire », après « Vue Collaborateur », dans la version nominative seulement ; RN-6 étendue au nom d'un prestataire et au bouton de retour |
| [SPEC-0010](../specs/0010-exports-image-et-excel-dans-le-navigateur.md) | Section « Exports » : règles communes des boutons d'export des vues (emplacement, nom des fichiers, `_NOMINATIF`, lignes d'en-tête de l'Excel dont la ligne de contexte, messages) ; actions d'export ; RN-7 à RN-11 |
| [SPEC-0010](../specs/0010-exports-image-et-excel-dans-le-navigateur.md) | Décisions de sécurité du 2026-11-19 (modèle de menaces, n° 9, 10, 12) : mention « NOMINATIF — usage interne » dessinée dans l'image en version nominative ; « Copier » gardé dans les deux versions, en écriture seule ; libellé de filtre vide omis du nom ; nom du collaborateur ou du prestataire choisi gardé dans le nom |
| [SPEC-0012](../specs/0012-export-individuel-par-collaborateur.md) | Rôle : le gabarit produit une troisième version, la page individuelle, décrite par [ECR-008](ECR-008-page-individuelle.md) ; coquille des pages nominative et publique inchangée |
| [SPEC-0010](../specs/0010-exports-image-et-excel-dans-le-navigateur.md) | Révision du 2026-11-23 (alignement sur l'implémentation, sans changement de comportement) : nom du prestataire retiré des noms de fichiers (la Vue Prestataire n'a pas de personne choisie) ; troncature à 100 caractères puis retrait d'un `-` ou `_` final ; image redessinée aux couleurs du thème clair ; mot nominatif construit à l'exécution ; « L'export a échoué. » quand l'image d'une copie ne peut être produite (RN-11 précisée) ; boutons masqués d'une carte sans graphique ; nom de feuille et colonnes sans en-tête de l'Excel |
