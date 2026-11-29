---
id: SPEC-0012
titre: Export individuel par collaborateur
statut: implémentée
date: 2026-11-20
adr:
  - ADR-0007
  - ADR-0003
  - ADR-0004
  - ADR-0006
capacite: restitution-des-indicateurs
---

## Problème
L'ancien outil permettait de remettre à chaque collaborateur un fichier HTML autonome avec ses propres indicateurs (`CLAUDE-OLD.md`, section « Export individuel »). Ce fichier avait trois onglets : « Mes indicateurs », « Mon équipe » (son pôle OGUR), « Notre département ». Il était produit dans le navigateur, depuis la page nominative, qui embarquait pour cela un rendu dédié et ses ressources (environ 275 Ko), un portage JS du scan anti-fuite et un écrivain d'archive `.zip`. Ce fonctionnement avait plusieurs défauts :
- les agrégats de l'équipe s'affichaient quel que soit l'effectif du pôle, y compris pour un pôle d'une seule personne ;
- le scan ne cherchait que les noms exacts, sans mots de nom, identifiants ni trigrammes ;
- les agrégations étaient réimplémentées dans le rendu dédié.

C'est la dernière fonctionnalité de l'ancien outil qui n'est pas reprise. [ADR-0007](../decisions/0007-exports.md) (accepté) décide que l'export individuel est produit **en Python, par une commande dédiée**. La page est assemblée comme les deux pages du site et réutilise leur code d'affichage. Chaque fichier passe un scan anti-fuite : aucun nom ni identifiant d'un autre collaborateur que le titulaire. Le seuil `k` = 3 s'applique au bloc « Mon équipe » (E5), et le nom du titulaire figure dans le nom du fichier (E6).

## Objectifs
- Une commande produit, pour un collaborateur ou pour tous, un fichier HTML autonome par personne. Le fichier s'ouvre par double-clic, hors ligne, et contient trois vues : « Mes indicateurs », « Mon équipe » et « Notre département ».
- Le fichier ne contient sur les autres personnes rien de plus que ce que contient déjà la page publique. Le titulaire y trouve ses propres saisies, et les agrégats de son équipe et du département tels que la version publique les diffuse.
- Un fichier n'est écrit que si son scan passe. L'échec d'un fichier n'empêche pas l'écriture des autres.
- Ni le rapport ni les messages de la commande ne citent de nom, d'identifiant ou de nom de fichier individuel.
- Les pages nominative et publique sont inchangées.

## Hors périmètre
- **Production depuis la page** : abandonnée ([ADR-0007](../decisions/0007-exports.md)). La page nominative n'a ni bouton d'export individuel, ni rendu dédié, ni portage JS du scan.
- **Transmission du fichier** (messagerie, partage) : faite par l'analyste, hors de l'outil. L'outil n'envoie rien.
- **Protection par mot de passe ou chiffrement** du fichier ou de l'archive : écartée (décision de sécurité n° 23). Elle demanderait une brique absente de la stack, donc un ADR, et la remise d'un secret à chaque collaborateur.
- **État du consommé par OBC** dans « Notre département » : retiré de l'ancien export par décision explicite, non repris.
- **Prestataires** : ils n'ont pas d'export (section 2).

## Comportement attendu

### 1. Commande
- **Tâche** : `mise run individuel`, distincte de `mise run generer` et de `mise run presentation` ([ADR-0007](../decisions/0007-exports.md)) ; le nom `exports` prêterait à confusion avec les exports du navigateur de [SPEC-0010](0010-exports-image-et-excel-dans-le-navigateur.md). Elle lit les mêmes sources et la même table des bascules que `generer` (`--racine .`, `--bascules config/bascules_pole.toml`), ainsi que la liste d'exceptions du scan (`config/exceptions_antifuite.toml`).
- **Choix des titulaires** : l'une des deux options est obligatoire, et elles sont exclusives, pour qu'un oubli d'option ne produise jamais tous les fichiers :
  - `--collaborateur <identifiant>` : un seul fichier, pour cet `id_collaborateur`. L'identifiant reçu est comparé à ceux de la table **sans tenir compte de la casse ni des espaces** (espaces insécables comprises) : `ABC_0001` ou ` abc _0001 ` désignent `abc_0001` (correctif du 2026-11-23, constaté lors d'un essai sur données réelles) ;
  - `--tous` : un fichier par collaborateur concerné (section 2), puis le fichier de correspondance et l'archive.
- **Période** : il n'y a pas d'option de période. Le fichier couvre tous les mois de la table de faits pour « Mes indicateurs », et tous les mois publiés pour les deux autres vues (section 6). Chaque vue a son filtre Période.
- **Chaîne de traitement** :
  - contrôle des sources (SRV-005), puis table de faits et indicateurs (SRV-002, SRV-004) ;
  - composition publique et ses contrôles bloquants (SRV-006 : égalité des totaux, cohérence des indicateurs publics) ;
  - contrôle d'absence des mois non publiés, indépendant de la composition (section 7) ;
  - scan de la partie publique, commune à tous les fichiers (section 7) ;
  - puis, pour chaque titulaire : composition des données (SRV-018), préparation du bloc (SRV-007), assemblage (SRV-008), scan de la page (SRV-019) et écriture (SRV-020).

  Une erreur avant la boucle des titulaires arrête la commande avec un code non nul, sans écrire de fichier. Une erreur de scan ou d'écriture propre à un titulaire n'arrête que son fichier (section 7).
- **Conclusion unique** (décision du 2026-11-24) : tout refus et tout message d'arrêt émis sans qu'aucun fichier soit écrit se termine par « Aucun export individuel écrit. » : refus (ci-dessous), erreur de lecture d'une entrée, contrôle des sources, liste d'exceptions, composition publique et ses contrôles, contrôle d'absence, scan de la partie publique, contrôles d'assemblage. Aucun ne se termine plus par « : aucun fichier écrit. ». Les messages propres à un titulaire (échec de scan ou d'écriture d'un fichier, section 7) gardent leur texte. L'erreur d'accès au disque pendant la boucle a une conclusion qui dépend des fichiers déjà écrits (ci-dessous, décision du 2026-11-24).
- **Messages repris de `generer`** (contrôle des sources, liste d'exceptions, composition publique et ses contrôles) : texte de `generer`, à la conclusion près. Là où `generer` conclut par « Aucune page n'est écrite. » (contrôle d'égalité des totaux, liste d'exceptions), cette conclusion est remplacée par « Aucun export individuel écrit. » ; là où `generer` n'a pas de conclusion (contrôle des sources, cohérence des indicateurs), le texte de `generer` est suivi d'une espace et de « Aucun export individuel écrit. » (CA-7, CA-35).
- **Refus** (aucun fichier écrit, code non nul). Aucun message ne cite l'identifiant reçu, qui est une donnée nominative (L3) :
  - aucune des deux options, ou les deux : « Indiquez --collaborateur <identifiant> ou --tous. Aucun export individuel écrit. » ;
  - identifiant d'un prestataire (comparé sans casse ni espaces) : « Les prestataires n'ont pas d'export individuel. Aucun export individuel écrit. » ; ce refus est examiné en premier ;
  - plusieurs identifiants de la table ne diffèrent de l'identifiant reçu que par la casse ou les espaces : « Identifiant ambigu (plusieurs identifiants de la table ne diffèrent que par la casse ou les espaces). Aucun export individuel écrit. » ;
  - identifiant absent de la table de faits : « Collaborateur inconnu. Aucun export individuel écrit. ».
- **Erreurs d'accès au disque** (code de sortie 1, jamais de trace d'exécution Python) :
  - pendant la lecture d'un fichier des dossiers sources (`import_*/`), avant toute écriture : message neutre de [SPEC-0001](0001-lecture-des-sources-et-table-de-faits.md) CA-69, qui nomme la source par son rôle, sans nom ni chemin de fichier, suivi d'une espace et de « Aucun export individuel écrit. » (révision du 2026-11-26) ;
  - pendant la lecture des autres entrées (sources du site, liste d'exceptions, table des bascules), avant toute écriture : « Erreur : accès impossible à <fichier d'entrée> (<type d'erreur>). Aucun export individuel écrit. » ; ces chemins, fixés par l'outil, ne sont pas nominatifs : ils sont cités comme dans les autres commandes (CA-54) ;
  - pendant l'écriture d'un fichier individuel, du fichier de correspondance ou de l'archive : « Échec : écriture <objet> impossible dans le dossier <dossier individuel/> (<code errno>) ; fichier non écrit, une version précédente du même nom est inchangée. » ; le texte de l'`OSError`, qui contient le chemin complet, n'est jamais affiché (M-40) ;
  - toute autre `OSError` pendant la boucle (suppression de l'ancienne archive, création du dossier) : « Erreur : accès impossible au disque (<code errno>) ; voir le dossier de sortie <dossier individuel/>. », suivi d'une espace et d'une conclusion (décision du 2026-11-24) :
    - « Aucun export individuel écrit. » si aucun fichier individuel n'a encore été écrit par cette exécution (CA-56) ;
    - « Export individuel incomplet : voir le rapport. » si au moins un fichier individuel a déjà été écrit par cette exécution (CA-57). « Le rapport » est celui de la commande sur la sortie standard (section 8) : la commande l'affiche quand même, avec les compteurs à jour des fichiers écrits, sans ligne d'archive ni de fichier de correspondance s'ils n'ont pas été écrits, puis écrit le message d'erreur sur la sortie d'erreur et sort avec le code 1.
- **Interruption** (`KeyboardInterrupt`, Ctrl+C) : elle n'est pas interceptée et se propage ; aucun fichier temporaire ne reste (nettoyage en `finally`, section 8).
- **Option `--sortie`** : réservée aux tests, comme pour `generer` (M-26) ; absente de la tâche.
- **Tâche d'aperçu** : `mise run individuel:apercu`, sur le modèle de `presentation:apercu` (décision de sécurité n° 19, b). Elle construit en mémoire la page individuelle d'un titulaire du jeu synthétique des tests et en affiche le texte. Elle n'accepte ni `--racine` ni `--bascules` et n'écrit aucun fichier. Elle permet de vérifier la page sans lire un fichier protégé (M-41).

### 2. Collaborateurs concernés
- **Titulaire** : un `id_collaborateur` de la table de faits dont les lignes ont `est_prestataire` faux.
- **Prestataires exclus** : leur nom est un code de mission, pas une identité, et ils ont la Vue Prestataire ([ECR-007](../ecrans/ECR-007-vue-prestataire.md)). C'est ce que faisait l'ancien outil, et ce que rappelle le contexte d'[ADR-0007](../decisions/0007-exports.md). Avec `--tous`, ils sont écartés et comptés dans le rapport.
- **`--tous`** : chaque titulaire de la table, qu'il ait ou non saisi le dernier mois. L'ancien outil parlait de collaborateurs « actifs », sans définition ; restreindre au dernier mois oublierait ceux dont la saisie est en retard. C'est l'analyste qui choisit à qui remettre un fichier.
- **Nom affiché** : celui de la saisie la plus récente du titulaire ([SPEC-0004](0004-vue-departement.md), section 8).

### 3. Fichiers produits
- **Dossier** : `sortie/individuel/`, distinct de `sortie/nominatif/` et de `sortie/public/` ([ADR-0007](../decisions/0007-exports.md)). `sortie/` est déjà ignoré par git (M-21).
- **Fichiers à remettre** : `Indicateurs_<nom>_<AAAA-MM>_PERSONNEL.html` (décision de sécurité n° 24).
  - `<AAAA-MM>` est le dernier mois des données, calculé sur la table de faits complète, comme pour les pages ([SPEC-0003](0003-squelette-du-site-et-livrables-html.md), section 2).
  - Le suffixe `_PERSONNEL` les distingue des fichiers à ne jamais remettre, qui portent `_NOMINATIF` (archive, fichier de correspondance).
  - Protections pour les agents et le dépôt, en place (M-1, M-41) : règles `deny` `**/Indicateurs_*.html` et `**/*_PERSONNEL.*`, motifs `Indicateurs_…\.html` et `_PERSONNEL\.\w+` du hook `protect-donnees.sh`, `*_PERSONNEL.*` dans `.gitignore`.
- **`<nom>`** : le nom affiché, ramené aux caractères sûrs pour un nom de fichier Windows (E6). On applique la normalisation des noms d'export de [SPEC-0010](0010-exports-image-et-excel-dans-le-navigateur.md) (section 5) :
  - lettres accentuées translittérées ;
  - minuscules `a`-`z`, chiffres et `-` seulement ;
  - `-` ni en tête ni en fin ;
  - 100 caractères au plus.

  Par exemple, `Exemple, Élodie` devient `exemple-elodie`. Un nom vide après normalisation devient `collaborateur`.
- **Unicité et homonymes** (M-37) : le nom de chaque fichier est unique sur toute la table.
  - Les titulaires sont pris dans l'ordre croissant de leur `id_collaborateur`. Chacun reçoit le premier nom libre parmi `<nom>`, `<nom>-2`, `<nom>-3`, et ainsi de suite.
  - Le suffixe s'ajoute après la limite de 100 caractères : il n'est jamais tronqué.
  - Les noms sont calculés sur toute la table, donc le nom d'un titulaire ne dépend pas de l'option `--collaborateur` ou `--tous`.
  - Le nom de fichier ne contient jamais d'identifiant : il entrerait dans un nom visible partout (pièces jointes, listages de dossier). Pour distinguer deux homonymes, l'analyste lit le fichier de correspondance.
- **Fichier de correspondance** (`--tous` seulement, décision de sécurité n° 25) : `sortie/individuel/Correspondance_individuel_<AAAA-MM>_NOMINATIF.txt`. Il est destiné à l'analyste, jamais à un collaborateur.
  - Texte UTF-8, une ligne d'en-tête puis une ligne par titulaire traité, dans l'ordre des identifiants, champs séparés par une tabulation.
  - Champs : identifiant, nom affiché, nom du fichier, statut, empreinte SHA-256.
  - Statut : `écrit`, ou `échec` suivi du type de correspondance et de la zone (scan), ou de la mention d'un échec d'écriture ; jamais le terme trouvé. L'empreinte est celle du fichier écrit, vide en cas d'échec.
  - Il n'est jamais dans l'archive, et ni son contenu ni les noms qu'il porte ne figurent sur la sortie de la commande.
  - **Lecture** (décision n° 27) : il se lit dans un éditeur de texte, jamais dans un tableur. Le nom affiché et l'identifiant y sont écrits tels quels (seules les tabulations et fins de ligne sont remplacées par une espace) : un nom qui commence par `=`, `+`, `-` ou `@` pourrait devenir une formule si le fichier était ouvert dans un tableur (même famille que M-22).
- **Archive** (`--tous` seulement) : `sortie/individuel/Lot_individuel_<AAAA-MM>_NOMINATIF.zip`, écrite par `zipfile` (décision de sécurité n° 24). Son préfixe n'est pas `Indicateurs_` : dans l'explorateur ou la boîte « Joindre un fichier », elle ne se range pas parmi les fichiers à remettre.
  - Elle contient exactement les fichiers écrits par cette exécution, sous leur nom, à la racine de l'archive.
  - Elle est construite à partir des octets scannés gardés en mémoire, jamais en relisant le dossier.
  - Si aucun fichier n'a été écrit, aucune archive n'est écrite.
  - Elle contient les fichiers de tous : elle est destinée à l'analyste, jamais à un collaborateur (section 9).

### 4. Contenu de la page individuelle
L'écran est décrit par [ECR-008](../ecrans/ECR-008-page-individuelle.md). Cette section fixe les données et les règles qui en dépendent.

- **Assemblage** : même gabarit, mêmes sources CSS et JS, mêmes bibliothèques vérifiées par empreinte, même encodage et même neutralisation du bloc de données, même politique de sécurité de contenu que les pages ([SPEC-0003](0003-squelette-du-site-et-livrables-html.md), sections 5 et 6 ; [ADR-0003](../decisions/0003-livrable-fichier-html-unique.md)).
  - Le code d'affichage est celui du site. Il n'y a pas de rendu dédié qui réimplémenterait les agrégations ([ADR-0007](../decisions/0007-exports.md)).
  - Le bloc de données porte une troisième version, `individuel`, à côté de `nominatif` et `public`. C'est elle qui pilote l'affichage.
- **Données embarquées** (SRV-018, encodées par SRV-007). Les clés du bloc et de ses métadonnées forment une liste fermée (M-34, M-40) :
  - **Lignes du titulaire** : ses lignes de la table de faits, tous mois confondus, avec les colonnes d'affichage de la version nominative (`rang_categorie`, `libelle_projet`, `ordre_parent`…). Les colonnes `id_collaborateur`, `nom` et `est_prestataire` sont retirées.
  - **Colonnes d'affichage et dictionnaires du titulaire** : calculés sur **ses seules lignes** (décision de sécurité n° 22). Par exemple, `libelle_projet` est le libellé de l'activité de plus grand Total JH du projet parmi les lignes du titulaire, et non sur toute la table nominative : un libellé saisi par un autre n'entre pas dans le fichier.
  - **Nom affiché du titulaire** : dans les métadonnées, une seule fois.
  - **Liste des mois de la table de faits** : tous les `annee_mois` de la table nominative, pour que le filtre Période et l'évolution mensuelle de « Mes indicateurs » se comportent comme dans la Vue Collaborateur, qui propose tous les mois de la table ([SPEC-0008](0008-vue-collaborateur.md), section 3).
  - **Composition publique complète** : la table publique de tous les pôles, les effectifs précalculés et la liste des mois non publiés, tels que les produit SRV-006 et que les embarque la page publique. « Notre département » s'en sert entière ; « Mon équipe » n'en affiche que les lignes du pôle du titulaire (section 5). Elle n'apprend rien que la page publique n'apprenne déjà.
  - **Code du pôle du titulaire** (section 5), qui sert à filtrer « Mon équipe ».
  - **Catégories** : la liste `categories` (rang et libellé des trois catégories) du bloc nominatif ([SPEC-0008](0008-vue-collaborateur.md), section 9), dont « Mes indicateurs » tire le libellé d'une tuile de catégorie sans ligne.
  - **Métadonnées de traçabilité**, comme dans la page publique : date de génération, période de la table de faits, empreintes SHA-256 et dates de modification des sources et de la table des bascules. Les noms des fichiers sources ne sont pas repris : le collaborateur n'en a pas l'usage, et ils élargiraient la surface du scan.
  - **Rien d'autre** : ni ligne nominative d'un autre collaborateur, ni identifiant (celui du titulaire compris), ni indicateur de [SPEC-0002](0002-indicateurs-independants-des-filtres.md) (lignes projet, liste planif, base de projection OBC), ni `budget_obc`, ni `postes_obc`. Aucune des trois vues ne s'en sert.
- **Navigation** : trois entrées, dans cet ordre : « Mes indicateurs », « Mon équipe », « Notre département ». La vue initiale est « Mes indicateurs ». Aucune autre vue du site n'y figure.
- **« Mes indicateurs »** : la Vue Collaborateur actuelle ([ECR-006](../ecrans/ECR-006-vue-collaborateur.md), [SPEC-0008](0008-vue-collaborateur.md)), appliquée aux lignes du titulaire. Reprendre le contenu compact de l'ancien export demanderait du code d'affichage propre à cette page. Elle comprend :
  - tuiles Total JH, JH interne, JH AT (externe) et Part AT, puis les trois tuiles de catégorie cliquables et leurs panneaux ;
  - évolution mensuelle, répartition par regroupement (Parent), camembert des trois catégories ;
  - détail par regroupement puis par activité.

  Les différences avec la Vue Collaborateur :
  - ni liste Collaborateur ni état « aucun collaborateur choisi » : la fiche du titulaire s'affiche dès l'ouverture ;
  - pas de bouton « ← Retour à la vue Prestataire » ;
  - même filtre Période, avec tous les mois de la table de faits, mois non publiés compris (section 6).

  Les tuiles « Nombre de projets » et « Études » de l'ancien export, ni le masquage de JH AT et de Part AT pour un collaborateur interne, ne sont repris : la vue suit la Vue Collaborateur actuelle.
- **« Mon équipe »** : section 5.
- **« Notre département »** : la Vue Département de la version publique ([ECR-002](../ecrans/ECR-002-vue-departement.md), [SPEC-0004](0004-vue-departement.md)), sur toute la composition publique embarquée, avec le pôle fixé à « Tous les pôles OGUR » et sans filtre Pôle. Elle garde :
  - le filtre Période (mois publiés seulement) et le filtre Regroupements ;
  - les tuiles, dont l'effectif précalculé ;
  - les répartitions par groupe d'activité et par regroupement, l'évolution mensuelle ;
  - le détail par regroupement et activité, sans niveau collaborateur ni classement, comme dans la version publique.

  Ses chiffres sont ceux de la Vue Département de la page publique pour la même période et « Tous les pôles OGUR ». Comme dans l'ancien export, elle n'a rien de la Vue OBC.
- **Boutons d'export** : aucun bouton « Télécharger », « Copier » ni « Exporter en Excel » dans la page individuelle. Les règles de nommage de [SPEC-0010](0010-exports-image-et-excel-dans-le-navigateur.md) ne prévoient pas cette troisième version.
- **Identification** :
  - titre de la page (`<title>`) : « Indicateurs de <nom affiché> (personnel) ». Le nom y est échappé pour le contexte HTML : c'est la seule donnée de Sciforma insérée dans le HTML hors du bloc de données (M-35) ;
  - bandeau « PERSONNEL — destiné à <nom affiché> » dans l'en-tête, visible sur les trois vues, rendu comme texte depuis les métadonnées ; le nom n'entre jamais dans un attribut ;
  - le mot `NOMINATIF` n'apparaît pas dans le texte de la page (hors code intégré).

### 5. « Mon équipe » et seuil `k`
- **Équipe** : le pôle OGUR du titulaire, c'est-à-dire le `pole` de sa saisie la plus récente, après les bascules de pôle (même règle que le nom affiché). Python embarque ce **code de pôle** tel quel dans les métadonnées (`pole_titulaire`), qu'il soit publié ou non.
- **Équipe diffusée ou non, décidé dans le navigateur** : « Mon équipe » est diffusée quand le code du pôle n'est ni vide ni égal à `Autres pôles` et que la table publique embarquée a au moins une ligne dont le libellé public de pôle est ce code ; sinon, c'est l'état « équipe non diffusée » décrit plus bas (CA-26). Cette décision est une égalité et un comptage sur des colonnes calculées en Python (SRV-011), sans règle métier nouvelle ; la calculer en Python et l'embarquer serait une évolution possible, non exigée ici.
- **Données** : les lignes de la composition publique embarquée dont le libellé public de pôle est le code de ce pôle. Le filtrage est une égalité sur une colonne calculée en Python (SRV-011), sans règle métier dans le navigateur. Le seuil `k` = 3 d'[ADR-0004](../decisions/0004-version-publique-agregee.md) s'applique donc tel que la version publique l'applique, par couple (pôle, mois), sans règle nouvelle (E5) :
  - un mois où le pôle compte moins de 3 collaborateurs distincts, ses lignes portent le libellé `Autres pôles` (ou le libellé vide) : elles ne figurent pas dans « Mon équipe » ;
  - un mois non publié n'y figure pas non plus (section 6) ;
  - l'effectif affiché est l'effectif précalculé du pôle (SRV-006).

  Le fichier ne révèle donc rien de l'équipe que la page publique ne révèle déjà.
- **Soustraction par le titulaire** : dans un pôle de 3 collaborateurs, le titulaire peut retrancher ses propres JH de ceux de l'équipe et obtenir la somme de ses deux collègues. Cette information est déjà dans la page publique ; le risque est accepté (décision de sécurité n° 26, M-39).
- **Affichage** : la Vue Département de la version publique, avec le pôle fixé à celui du titulaire et sans filtre Pôle. Elle garde :
  - le filtre Période, limité aux mois où ce pôle est publié ;
  - la mention « Cumul limité aux mois publiés pour ce pôle (…) » de [SPEC-0004](0004-vue-departement.md), section 1, quand le pôle n'est pas publié tous les mois.
- **Pôle jamais publié** : si le pôle du titulaire n'atteint `k` aucun mois publié, « Mon équipe » n'affiche ni filtre, ni tuile, ni graphique, ni détail. Elle affiche seulement le message « Les indicateurs de l’équipe ne sont pas diffusés : elle compte moins de 3 collaborateurs. » (apostrophe typographique U+2019 dans « l’équipe »). L'entrée de navigation reste présente, pour que tous les fichiers aient la même structure.
- **Repère « Ta charge vs charge moyenne du pôle »** de l'ancien export : non repris. Il comparerait deux grandeurs sur des mois différents dès que le pôle n'est pas publié tous les mois, et demanderait une règle de calcul.

### 6. Mois non publiés
- **« Mes indicateurs »** : tous les mois de la table de faits, y compris ceux qui ne sont pas publiés dans la version publique. Le seuil d'[ADR-0006](../decisions/0006-mois-non-publies-et-portee-du-scan.md) empêche de lire, dans un fichier diffusé largement, les saisies d'une ou deux personnes identifiables par d'autres qu'elles. Ici, les lignes montrées sont celles du titulaire, remises au titulaire. Le fichier ne contient aucune ligne d'un autre collaborateur de ce mois, ni aucun agrégat de ce mois qui en inclurait (sections 4 et 5). Le seuil n'a donc rien à protéger dans cette vue, et le retirer cacherait au titulaire ses propres saisies récentes.
- **« Mon équipe » et « Notre département »** : seulement les mois publiés, puisqu'elles reposent sur la composition publique. Le mois non publié est absent de leur filtre Période, de leurs totaux et de leur évolution.
- **Mention** : quand au moins un mois n'est pas publié, l'en-tête affiche « Mois non publiés : <liste> », au format de la coquille publique ([ECR-001](../ecrans/ECR-001-coquille-du-site.md)). Elle explique l'écart entre « Mes indicateurs » et les deux autres vues.

### 7. Contrôles
- **Absence des mois non publiés (M-15, décision n° 17)** : le contrôle a lieu une fois, avant la boucle des titulaires.
  - La commande recalcule les mois non publiés depuis la **table de faits nominative**, par la même fonction que le contrôle d'absence de la page publique (`absence.py`, SRV-009). Elle ne reprend ni la liste ni aucun résultat de SRV-006.
  - Elle s'arrête sans écrire aucun fichier si ces mois diffèrent de ceux de la composition publique, ou si l'un d'eux figure dans la composition publique destinée aux fichiers individuels : table, effectifs, ou période d'une des deux vues publiques.
  - Le contrôle porte sur la partie publique du bloc seulement : les lignes du titulaire contiennent légitimement des mois non publiés (section 6).
  - Le message reprend celui de [SPEC-0011](0011-presentation-powerpoint-du-mois.md) (section 6), terminé par « Aucun export individuel écrit. ». Il donne le mois en cause.
- **Scan de la partie publique (SRV-019, M-33, décision de sécurité n° 20)** : une fois, avant la boucle des titulaires.
  - **Portée** : la partie publique du bloc, commune à tous les fichiers : table publique, effectifs, mois non publiés.
  - **Termes** : ceux de la page publique, c'est-à-dire de **tous** les collaborateurs de la table nominative, titulaires compris, prestataires compris : nom complet, mots de trois lettres ou plus des noms, identifiant, trigramme de prestataire. Même liste d'exceptions.
  - **Correspondance** : la commande s'arrête sans écrire aucun fichier, ni individuel, ni correspondance, ni archive, comme `generer`. Le message donne le type de correspondance et la zone, jamais le terme, et se termine par « Aucun export individuel écrit. ».
  - Ainsi, un libellé public qui cite un collaborateur, fût-ce le titulaire lui-même, ne passe jamais dans un fichier individuel.
- **Scan de chaque page (SRV-019, M-17)** : il porte sur le texte final de chaque page individuelle, avant son écriture.
  - **Méthode** : règles du scan de la page publique ([SPEC-0003](0003-squelette-du-site-et-livrables-html.md), section 7) : caractères `Cf` retirés, repli, comparaison par mot entier, valeurs décodées, mêmes zones restreintes (code intégré, bloc `<style>`, contenu de la CSP borné par son format, empreintes), même liste d'exceptions, même validation de cette liste.
  - **Termes recherchés** : ceux qui viennent de **tous les collaborateurs de la table nominative autres que le titulaire**, prestataires compris (ADR-0007) :
    - nom complet ;
    - mots de trois lettres ou plus des noms ;
    - identifiant ;
    - trigramme de prestataire.
  - **Termes du titulaire** : son identifiant est aussi cherché, car le fichier n'en contient aucun (section 4). Les termes égaux à un terme du nom du titulaire ne sont pas cherchés : son nom complet et chacun des mots de son nom. Ainsi, le titulaire `Martin, Paul` n'est pas bloqué par son propre nom quand la table contient aussi `Martin, Anne` : le mot `anne` reste cherché, le mot `martin` non. De même, le nom complet d'un homonyme n'est pas cherché, mais son identifiant l'est.
  - **Limite connue : nom qui contient celui d'un autre**. Le nom affiché du titulaire figure dans sa page (titre, bandeau, métadonnées). Si ce nom contient entièrement le nom complet d'un autre collaborateur, par exemple `Martin-Durand, Paul` quand la table contient aussi `Durand, Paul`, le scan y trouve ce nom complet, qui n'est pas un terme du nom du titulaire : le fichier de ce titulaire n'est jamais écrit (échec de scan, consigné dans le fichier de correspondance). Le cas est rare ; il n'a pas de contournement dans l'outil, et un nom complet n'est jamais exceptable.
  - **Résidu accepté** (décision de sécurité n° 21) : dans les libellés des lignes du titulaire, un mot de son nom porté par un autre, ou le nom complet d'un homonyme, passe. Ce sont des libellés qu'il voit déjà dans Sciforma ; l'exposition se limite à l'envoi au mauvais destinataire. La partie publique, elle, est scannée avec tous les termes (ci-dessus).
  - **Correspondance** : le fichier de ce titulaire n'est pas écrit. Une version précédente du même nom reste inchangée. La commande passe au titulaire suivant.
  - **Message** : il donne le type de correspondance et la zone, jamais le terme, ni le nom du titulaire, ni le nom du fichier (L3).
- **Échecs du lot** :
  - la commande traite tous les titulaires : un seul libellé ne bloque pas tout le monde ;
  - elle sort avec le code 1 si au moins un fichier a échoué (scan ou écriture), et 0 sinon ;
  - le rapport donne le nombre d'échecs ;
  - avec `--tous`, le fichier de correspondance (section 3) dit à l'analyste quels titulaires n'ont pas de fichier, sans que leur nom passe par la sortie de la commande. Il n'existe pas d'autre fichier des échecs.
- **Contrôles d'assemblage** : empreinte des bibliothèques (M-20), refus de tout script ou style contenant `</script`, `<script`, `</style` ou `<!--`, comme pour les pages. Une erreur à ce niveau, commune à tous les fichiers, arrête la commande sans rien écrire ; son message se termine par « Aucun export individuel écrit. ».

### 8. Écriture et rapport
- **Par fichier** : écriture dans un fichier temporaire du dossier `sortie/individuel/`, puis renommage.
  - Un fichier du même nom est remplacé.
  - En cas d'échec, l'ancien fichier est inchangé et aucun fichier temporaire ne reste, quelle que soit l'exception, interruption comprise (nettoyage en `finally`).
  - Droits `0644` sous POSIX, comme la page nominative (décision du 2026-11-13).
- **Archive et fichier de correspondance** (`--tous`) : écrits de la même façon (temporaire, renommage, `0644`).
  - Au début de la boucle des titulaires, l'archive et le fichier de correspondance du même mois laissés par une exécution précédente sont supprimés. Ils sont réécrits à la fin de la boucle. Ainsi, après une interruption, il ne reste pas d'archive ni de correspondance qui ne corresponde plus au dossier.
  - Conséquence : avec `--tous`, si l'écriture de l'archive (ou du fichier de correspondance) échoue, l'ancienne version a déjà été supprimée ; il ne reste **aucune** archive de ce mois, jamais une archive partielle ni l'ancienne. Une exécution `--collaborateur` laisse l'archive intacte. Un échec d'écriture de l'archive ou du fichier de correspondance fait sortir la commande avec le code 1.
  - Une exécution `--collaborateur` ne touche ni à l'archive ni au fichier de correspondance.
- **Fichiers d'autres mois, des pages et de la présentation** : jamais touchés.
- **Erreur d'écriture** : le texte d'une `OSError`, qui contient le chemin complet et donc le nom du titulaire, n'est jamais affiché. Le message est reconstruit à partir du dossier `individuel/` et du code d'erreur (M-40).
- **Déterminisme** : à sources, table des bascules, horloge et fichiers du site identiques, chaque page individuelle est identique octet pour octet d'une exécution à l'autre. L'archive n'est pas tenue à ce déterminisme.
- **Rapport** (sortie standard) :
  - nombre de titulaires traités, de fichiers écrits, d'échecs et de prestataires écartés ;
  - dossier de sortie ;
  - chemin, taille et empreinte SHA-256 de l'archive, quand elle est écrite ;
  - chemin du fichier de correspondance, quand il est écrit ;
  - nombre d'entrées, empreinte du fichier d'exceptions et nombre de correspondances neutralisées, cumulé sur tous les fichiers (couples distincts mot excepté, texte) ;
  - mois non publiés.

  Le rapport ne cite aucun nom, aucun identifiant, aucun mot de la liste d'exceptions et aucun nom de fichier individuel ([ADR-0007](../decisions/0007-exports.md), L3). Le mot « prestataire » qu'il emploie (« prestataires écartés ») est un mot de la règle 11 de [SPEC-0001](0001-lecture-des-sources-et-table-de-faits.md), pas une donnée : il figure aussi dans les noms des prestataires (`Prestataire, <code>`), mais n'en révèle aucun.

### 9. Diffusion
- L'analyste remet à chaque collaborateur son fichier `_PERSONNEL`, hors de l'outil.
- **Envoi au mauvais destinataire** : le fichier de A remis à B divulgue à B les saisies de A (bien B1), mais aucune donnée d'un tiers au-delà de la page publique (sections 4, 5 et 7). Pour prévenir l'erreur, le nom du titulaire figure à trois endroits : le nom du fichier, le titre de la page et le bandeau (section 4). C'est la même limite que M-18 : la mesure prévient l'erreur de manipulation, pas l'envoi délibéré. Le risque résiduel est accepté, sans chiffrement (décision de sécurité n° 23, M-36).
- **Archive et fichier de correspondance** : ils contiennent les données ou les noms de tous les titulaires. Ils ne sont jamais à transmettre à un collaborateur : leur nom porte `_NOMINATIF`, et l'archive n'a pas le préfixe `Indicateurs_` des fichiers à remettre (M-38).

## Critères d'acceptation
Les critères se vérifient sous pytest, en relisant les fichiers produits sur un jeu synthétique dans un dossier temporaire (`--sortie`). Le rendu des trois vues se vérifie sous `node --test`, sur les fonctions de modèle de vue et le faux DOM ([ADR-0005](../decisions/0005-test-de-l-affichage-par-faux-dom.md)). Le jeu synthétique a pour dernier mois `2026-09`. Les critères du scan de chaque page (CA-30 à CA-34) placent le libellé en cause un mois non publié : un mois publié, il serait arrêté plus tôt par le scan de la partie publique (CA-40).

### Commande
- **CA-1** : `mise.toml` a une tâche `individuel` qui lance la commande avec `--racine .` et `--bascules config/bascules_pole.toml`, sans l'option `--sortie`.
- **CA-2** : Avec `--collaborateur a1`, la commande écrit un seul fichier, `individuel/Indicateurs_<nom>_2026-09_PERSONNEL.html`, dans le dossier de sortie. Elle n'écrit ni archive ni fichier de correspondance, sort avec le code 0, et n'écrit ni ne modifie rien dans `nominatif/` ni dans `public/`.
- **CA-3** : Avec `--tous`, sur un jeu de quatre collaborateurs internes et un prestataire, la commande écrit quatre fichiers individuels et l'archive `Lot_individuel_2026-09_NOMINATIF.zip`. Relue par `zipfile`, l'archive contient exactement ces quatre fichiers, à sa racine, identiques octet pour octet aux fichiers du dossier.
- **CA-4** : Sans `--collaborateur` ni `--tous`, ou avec les deux, la commande sort avec un code non nul et le message « Indiquez --collaborateur <identifiant> ou --tous. Aucun export individuel écrit. », sans écrire de fichier.
- **CA-5** : Avec un identifiant absent de la table, la commande sort avec un code non nul et le message « Collaborateur inconnu. Aucun export individuel écrit. », sans écrire de fichier. Ni la sortie standard ni la sortie d'erreur ne contiennent l'identifiant passé.
- **CA-6** : Avec l'identifiant d'un prestataire, la commande sort avec un code non nul et le message « Les prestataires n'ont pas d'export individuel. Aucun export individuel écrit. », sans écrire de fichier. Avec `--tous`, aucun fichier n'est écrit pour un prestataire, et le rapport compte un prestataire écarté.
- **CA-7** : Une erreur du contrôle des sources (SRV-005), du contrôle d'égalité des totaux ou du contrôle de cohérence des indicateurs publics arrête la commande sans écrire aucun fichier. Pour le contrôle des sources et la cohérence des indicateurs, le message est celui de `generer`, suivi d'une espace et de « Aucun export individuel écrit. ». Pour le contrôle d'égalité, c'est celui de `generer` dont la conclusion « Aucune page n'est écrite. » est remplacée par « Aucun export individuel écrit. » ; il ne contient pas « Aucune page ».
- **CA-8** : Le rapport donne le nombre de titulaires traités, de fichiers écrits, d'échecs et de prestataires écartés, ainsi que le dossier, le chemin, la taille et l'empreinte SHA-256 de l'archive, et le chemin du fichier de correspondance. Il donne aussi le nombre d'entrées et l'empreinte du fichier d'exceptions, le nombre de correspondances neutralisées et les mois non publiés. Ni la sortie standard ni la sortie d'erreur ne contiennent un nom, un mot de nom de trois lettres ou plus, un identifiant de la table synthétique, ou le nom d'un fichier individuel écrit ; le mot « prestataire », mot de règle employé par le rapport, est hors de cette vérification.

### Nom des fichiers
- **CA-9** : Le titulaire de nom affiché `Exemple, Élodie` a pour fichier `Indicateurs_exemple-elodie_2026-09_PERSONNEL.html`.
- **CA-10** : Deux titulaires `b1` et `b2` de même nom affiché `Dupont, Jean` ont pour fichiers `Indicateurs_dupont-jean_2026-09_PERSONNEL.html` (`b1`) et `Indicateurs_dupont-jean-2_2026-09_PERSONNEL.html` (`b2`), que la commande soit lancée avec `--tous` ou avec `--collaborateur b2`. Aucun nom de fichier ne contient `b1` ni `b2`.

### Contenu de la page
- **CA-11** : Le bloc de données d'un fichier individuel porte la version `individuel`. Sa table du titulaire a exactement les lignes de la table de faits de ce titulaire : même nombre de lignes, mêmes sommes de `jh_interne` et `jh_at` par `annee_mois`. Elle n'a ni colonne `id_collaborateur`, ni `nom`, ni `est_prestataire`.
- **CA-12** : Sur un jeu aux libellés neutres, le fichier de `a1` ne contient, après repli, aucun identifiant de la table (celui de `a1` compris), ni le nom complet ou un mot de nom d'un autre collaborateur.
- **CA-13** : La composition publique embarquée dans un fichier individuel est égale à celle du bloc de la page publique produite sur les mêmes sources : table de tous les pôles, effectifs et mois non publiés. Le bloc ne contient ni lignes projet, ni liste planif, ni base de projection OBC.
- **CA-14** : La navigation du fichier contient exactement « Mes indicateurs », « Mon équipe », « Notre département », dans cet ordre, et la vue affichée à l'ouverture est « Mes indicateurs ».
- **CA-15** : Sur un jeu où le titulaire est le seul à saisir sur chacun de ses projets, et pour une même période, les modèles de vue de « Mes indicateurs » sont égaux à ceux de la Vue Collaborateur de la page nominative pour le même collaborateur : tuiles, tuiles de catégorie, lignes des panneaux, séries des trois graphiques, blocs et lignes du détail. « Mes indicateurs » n'a ni liste Collaborateur, ni message « Choisissez un collaborateur dans la liste. », ni bouton de retour.
- **CA-16** : Sur un jeu de trois mois où le titulaire n'a saisi que `2026-08`, le filtre Période de « Mes indicateurs » propose « Tous les mois (cumulé) » puis les trois mois, et l'évolution mensuelle a trois barres.
- **CA-17** : Le titre de la page est « Indicateurs de <nom affiché> (personnel) ». L'en-tête porte le bandeau « PERSONNEL — destiné à <nom affiché> » sur chacune des trois vues. Le texte de la page, hors code intégré, ne contient pas le mot `NOMINATIF`.
- **CA-18** : Le fichier ne contient aucun bouton « Télécharger », « Copier » ni « Exporter en Excel » : après un clic sur chaque entrée de navigation, le faux DOM ne contient aucun de ces boutons.
- **CA-19** : Le fichier affiche la date de génération (horloge fixée au 20/11/2026 à 14:05 : « 20/11/2026 à 14:05 »), la période de la table de faits, et l'empreinte de chaque source et de la table des bascules. Il ne contient le nom d'aucun fichier source.
- **CA-20** : Deux exécutions sur les mêmes sources, la même table des bascules et la même horloge produisent, pour chaque titulaire, deux fichiers HTML identiques octet pour octet.
- **CA-21** (M-16, M-20) : Chaque fichier individuel satisfait les critères de la page nominative sur l'assemblage : politique de sécurité de contenu ([SPEC-0003](0003-squelette-du-site-et-livrables-html.md) CA-23), aucune ressource externe (CA-7), arrêt sur une bibliothèque modifiée (CA-25). Une bibliothèque modifiée arrête la commande avant tout fichier écrit.
- **CA-22** (M-16) : Avec une activité du titulaire valant `<img src=x onerror=alert(1)>`, la cellule Activité du détail et la ligne du panneau de « Mes indicateurs » contiennent ce texte tel quel, et le faux DOM ne contient aucun élément `img`.

### « Mon équipe » et « Notre département »
- **CA-23** : Pour un titulaire du pôle `A.5.2.1`, publié tous les mois, les tuiles, les répartitions, l'évolution et le détail de « Mon équipe » sont égaux à ceux de la Vue Département de la page publique avec le pôle `A.5.2.1` et la même période. « Mon équipe » n'a pas de filtre Pôle, ni de classement, ni de niveau collaborateur.
- **CA-24** : Un titulaire saisi sous le pôle `A` en `2026-08` puis sous le pôle `B` en `2026-09` a pour équipe le pôle `B`.
- **CA-25** (M-15) : Avec `k` = 3, le pôle du titulaire compte trois collaborateurs distincts en `2026-08` et deux en `2026-09`. « Mon équipe » ne propose alors que « Tous les mois (cumulé) » et « Août 2026 » dans son filtre Période. Son Total JH en cumul égale celui du pôle en `2026-08` seul, et la vue affiche la mention de cumul limité de [SPEC-0004](0004-vue-departement.md).
- **CA-26** (M-15) : Quand le pôle du titulaire ne compte jamais `k` collaborateurs un mois publié, « Mon équipe » affiche « Les indicateurs de l’équipe ne sont pas diffusés : elle compte moins de 3 collaborateurs. » (apostrophe U+2019), sans filtre, tuile, graphique ni détail. La composition publique embarquée ne contient alors aucune ligne dont le libellé public de pôle est le code de ce pôle.
- **CA-27** : Les tuiles, les répartitions, l'évolution et le détail de « Notre département » sont égaux à ceux de la Vue Département de la page publique, pour la même période et « Tous les pôles OGUR ». La vue n'a ni filtre Pôle, ni classement, ni niveau collaborateur, ni élément de la Vue OBC.

### Mois non publiés
- **CA-28** (M-15) : Sur le jeu de [SPEC-0003](0003-squelette-du-site-et-livrables-html.md) CA-59, où `2026-09` n'est pas publié, le titulaire a des lignes en `2026-08` et en `2026-09`. Le fichier présente alors :
  - dans « Mes indicateurs », « Septembre 2026 » au filtre Période, et ses JH de `2026-09` dans le Total JH en cumul ;
  - dans « Mon équipe » et « Notre département », ni ce mois au filtre Période, ni ses JH dans aucun total ;
  - dans l'en-tête, « Mois non publiés : Septembre 2026 ».
- **CA-29** (M-15) : Un double de `publique.composer_publique` laisse dans la composition les lignes publiques de `2026-09` et omet ce mois de `mois_non_publies`. Sur un jeu où `2026-09` compte moins de `k` collaborateurs distincts, `--tous` s'arrête alors avec un code non nul sans écrire aucun fichier, ni individuel, ni correspondance, ni archive. La sortie d'erreur contient « Contrôle d'absence des mois non publiés en échec », le mois `2026-09` et « Aucun export individuel écrit. ». Sans le double, la même commande écrit les fichiers.

### Scan anti-fuite
- **CA-30** (M-17) : Avec `--tous`, une activité de `a1`, saisie un mois non publié, contient le nom complet d'un autre collaborateur. Alors :
  - le fichier de `a1` n'est pas écrit ;
  - les fichiers des autres titulaires sont écrits, et l'archive ne contient qu'eux ;
  - la commande sort avec le code 1 ;
  - le rapport compte un échec ;
  - le message donne le type de correspondance et la zone, sans le terme, le nom de `a1` ni le nom de son fichier.
- **CA-31** (M-17) : Le fichier de `a1` n'est pas écrit quand une de ses activités ou un de ses Parents, saisi un mois non publié, contient, à la place du nom complet, l'un des termes suivants : un mot de nom de trois lettres ou plus d'un autre collaborateur, l'identifiant d'un autre collaborateur, l'identifiant de `a1` lui-même, ou le trigramme d'un prestataire (un cas de test par terme).
- **CA-32** (M-17, M-33) : La table contient `Martin, Paul` et `Martin, Anne`.
  - Une activité `Point Martin Paul` saisie par `Martin, Paul` un **mois non publié** n'empêche pas l'écriture de son fichier ;
  - la même activité saisie par lui un **mois publié** arrête la commande avant tout fichier écrit, par le scan de la partie publique ;
  - une activité `Point Anne` saisie par lui un mois non publié empêche l'écriture de son fichier.
- **CA-33** (M-17) : Les titulaires homonymes `b1` et `b2` (`Dupont, Jean`) ont chacun leur fichier écrit. Une activité de `b1`, saisie un mois non publié, qui contient l'identifiant `b2` empêche l'écriture du fichier de `b1`.
- **CA-34** (M-17) : Une activité de `a1`, saisie un mois non publié, qui contient `Du<U+200B>pont` (`Dupont` étant le nom d'un autre collaborateur) empêche l'écriture du fichier de `a1`. Une activité `<Dupont>` l'empêche aussi.
- **CA-35** (M-17, M-24) : Avec `dupont` dans la liste d'exceptions, une activité `Suivi Dupont` du titulaire n'empêche pas l'écriture, et le rapport compte une correspondance neutralisée sans citer le mot. Avec une liste d'exceptions invalide (entrée de deux mots), la commande s'arrête avant tout scan, sans écrire de fichier, avec le message de [SPEC-0003](0003-squelette-du-site-et-livrables-html.md) CA-51 dont la conclusion « Aucune page n'est écrite. » est remplacée par « Aucun export individuel écrit. ».
- **CA-36** : Sur le jeu de CA-30, la commande n'écrit aucun fichier dont le nom commence par `Echecs_` : l'échec de `a1` figure seulement dans le fichier de correspondance (CA-45).

### Écriture
- **CA-37** : Quand l'écriture ou le renommage d'un fichier individuel échoue (échec simulé par le test), le fichier précédent du même nom est inchangé, et aucun fichier temporaire ne reste dans `individuel/`. Sous POSIX, un fichier écrit a les droits `0644`.
- **CA-38** : Quand le fichier de `a1` échoue au scan, un fichier `a1` d'une exécution précédente, au même nom, est inchangé. Les fichiers d'un autre mois (`…_2026-08_PERSONNEL.html`) ne sont jamais modifiés.

### Pages du site
- **CA-39** (M-15) : Après cette spec, le bloc de données de la page publique a exactement les clés et les colonnes qu'il avait avant ; le test fige cette liste. La navigation de la page nominative et celle de la page publique sont inchangées. Aucune des deux pages ne contient de bloc de version `individuel`.

### Mesures du modèle de menaces
- **CA-40** (M-33) : Un collaborateur autre que le titulaire `Martin, Paul` a, un mois publié, une activité `Point Martin`. Avec `--tous` comme avec `--collaborateur`, la commande s'arrête alors avant tout fichier écrit, sans correspondance ni archive, avec un code non nul. Le message donne le type de correspondance et la zone, sans le terme, et se termine par « Aucun export individuel écrit. ».
- **CA-41** (M-34) : Un autre collaborateur, présent seulement en `2026-09` (mois non publié), a sur un projet partagé avec le titulaire l'activité de plus grand Total JH, `Activité réservée`. Le fichier du titulaire ne contient `Activité réservée` ni dans ses données décodées ni dans son texte. Chaque entrée des dictionnaires de la table du titulaire est la valeur d'une colonne de l'une de ses lignes, ou une colonne d'affichage calculée sur ses seules lignes.
- **CA-42** (M-34, M-40) : Les clés du bloc `individuel` sont exactement `version`, `meta`, `categories`, `table`, `table_publique` et `effectifs`, et celles de ses métadonnées exactement `date_generation`, `periode`, `mois_non_publies`, `mois_table`, `titulaire`, `pole_titulaire` et `sources` ; chaque source n'a que `sha256` et `date_modification`. Le bloc n'a ni `indicateurs`, ni `budget_obc`, ni `postes_obc`, et aucune source n'a de nom de fichier.
- **CA-43** (M-35) : Avec le nom affiché `Exemple</title><meta http-equiv="refresh" content="0;url=http://exemple.invalid">`, le fichier contient un seul élément `title`, dont le texte décodé est « Indicateurs de <ce nom> (personnel) », et aucun élément `meta` portant `http-equiv="refresh"`. Dans le faux DOM, le bandeau a ce nom pour texte, et aucun élément n'est créé à partir de lui.
- **CA-44** (M-37) : Sur un jeu avec `Dupont, Jean` (`b1`, `b2`), `Dupont Jean 2` (`b3`), un titulaire dont le nom se normalise en `collaborateur` sans être réduit à ce seul mot (par exemple `Collaborateur, 李`), un titulaire au nom non latin et deux titulaires dont les noms normalisés ne diffèrent qu'après le 100e caractère, `--tous` écrit autant de fichiers que de titulaires, tous de noms distincts, et aucun fichier n'est remplacé au cours de l'exécution. (Un titulaire nommé exactement `Collaborateur` ne convient pas à ce critère : son nom complet est présent dans le code d'affichage, « Vue Collaborateur », et le scan bloquerait les pages des autres titulaires.)
- **CA-45** (M-37, M-19) : Avec `--tous`, la commande écrit dans `individuel/` le fichier `Correspondance_individuel_2026-09_NOMINATIF.txt`. Il a une ligne d'en-tête puis une ligne par titulaire, dans l'ordre des identifiants : identifiant, nom affiché, nom de fichier, statut (`écrit`, ou `échec` avec type et zone, sans le terme) et, pour un fichier écrit, son empreinte SHA-256, égale à celle du fichier. Ce fichier n'est pas dans l'archive ; ni son contenu ni les noms qu'il porte ne figurent sur la sortie de la commande.
- **CA-46** (M-38) : Un fichier `Indicateurs_intrus_2026-09_PERSONNEL.html` déposé dans `individuel/` avant l'exécution, et le fichier d'une exécution précédente d'un titulaire dont le scan échoue cette fois, ne sont pas dans l'archive. Chaque entrée de l'archive est identique, octet pour octet, au texte scanné du même titulaire. Le nom de l'archive ne commence pas par `Indicateurs_`, et aucun fichier individuel ne porte `_NOMINATIF`.
- **CA-47** (M-40) : Quand le renommage du fichier de `a1` lève une `OSError` dont le texte contient le chemin complet (double), ni la sortie standard ni la sortie d'erreur ne contiennent le nom de ce fichier, un mot de nom de trois lettres ou plus, ni un identifiant de la table. Le message cite le dossier `individuel/`.
- **CA-48** (M-42) : L'archive est écrite par un temporaire puis un renommage, avec les droits `0644` sous POSIX. Avec `--tous`, quand l'écriture de l'archive échoue (échec simulé), il ne reste dans `individuel/` ni archive de ce mois (l'ancienne a été supprimée au début de la boucle), ni archive partielle, ni temporaire, et la commande sort avec le code 1. Avec `--tous`, une archive et un fichier de correspondance du même mois laissés par une exécution précédente sont remplacés, ou supprimés si l'exécution n'en produit pas. Une exécution `--collaborateur` ne modifie ni l'un ni l'autre.
- **CA-49** (M-42) : Quand l'écriture d'un fichier individuel est interrompue par une exception qui n'est pas une `OSError` (double qui lève `KeyboardInterrupt`), l'exception se propage hors de la commande et aucun fichier temporaire ne reste dans `individuel/`.
- **CA-50** (M-41) : `mise.toml` a une tâche `individuel:apercu`. La commande d'aperçu refuse `--racine` et `--bascules`, ne construit la page que sur le jeu synthétique des tests, en affiche le texte, et n'écrit aucun fichier dans le dépôt.
- **CA-51** (M-41) : Sur le modèle de [SPEC-0001](0001-lecture-des-sources-et-table-de-faits.md) CA-57, `git check-ignore` ignore `docs/Indicateurs_x_2026-09_PERSONNEL.html`.

### Révision du 2026-11-23
- **CA-52** : `--collaborateur` suivi de l'identifiant d'un titulaire écrit en majuscules, ou entouré et coupé d'espaces, écrit le fichier de ce titulaire, et lui seul ; l'identifiant d'un prestataire écrit en majuscules est refusé avec « Les prestataires n'ont pas d'export individuel. Aucun export individuel écrit. ».
- **CA-53** : Quand deux identifiants de la table ne diffèrent que par la casse (`qax_0001` et `QAX_0001`), `--collaborateur qax_0001` est refusé avec « Identifiant ambigu (plusieurs identifiants de la table ne diffèrent que par la casse ou les espaces). Aucun export individuel écrit. », sans écrire de fichier ; le message ne contient pas l'identifiant, quelle que soit sa casse.
- **CA-54** : Quand la lecture d'un fichier d'entrée échoue par une `OSError` (double), la commande sort avec le code 1, sans trace d'exécution Python ; la sortie d'erreur contient « Erreur : accès impossible à » suivi du nom de ce fichier d'entrée, la ligne se termine par « Aucun export individuel écrit. », et `individuel/` ne contient aucun fichier.

### Conclusion des messages d'arrêt (révision du 2026-11-24)
- **CA-55** : Dans chacune des situations suivantes, la commande sort avec le code 1 sans écrire aucun fichier, et la dernière ligne de sa sortie d'erreur se termine par « Aucun export individuel écrit. » et ne contient pas « aucun fichier écrit » : options absentes ou cumulées (CA-4) ; collaborateur inconnu (CA-5) ; prestataire (CA-6) ; erreur du contrôle des sources, du contrôle d'égalité et de la cohérence des indicateurs (CA-7) ; contrôle d'absence (CA-29) ; liste d'exceptions invalide (CA-35) ; scan de la partie publique (CA-40) ; bibliothèque modifiée (CA-21) ; identifiant ambigu (CA-53) ; lecture d'une entrée en échec (CA-54).

### Erreur d'accès au disque pendant la boucle (révision du 2026-11-24)
- **CA-56** : Avec `--tous`, quand la suppression de l'ancienne archive du mois lève une `OSError` (double), avant tout fichier individuel écrit, la commande sort avec le code 1, sans trace d'exécution Python. La dernière ligne de la sortie d'erreur est « Erreur : accès impossible au disque (<code errno>) ; voir le dossier de sortie <dossier individuel/>. Aucun export individuel écrit. » et ne contient pas « Export individuel incomplet ». `individuel/` ne contient aucun fichier écrit par cette exécution.
- **CA-57** : Avec `--tous`, sur un jeu de deux titulaires, quand une `OSError` qui n'est pas l'écriture d'un fichier (double) est levée dans la boucle après l'écriture du fichier du premier titulaire, la commande sort avec le code 1, sans trace d'exécution Python. La dernière ligne de la sortie d'erreur est « Erreur : accès impossible au disque (<code errno>) ; voir le dossier de sortie <dossier individuel/>. Export individuel incomplet : voir le rapport. » et ne contient pas « Aucun export individuel écrit. ». Le fichier du premier titulaire est dans `individuel/`. La sortie standard contient le rapport de la commande, avec « fichiers écrits : 1 », sans ligne d'archive ni de fichier de correspondance, et `individuel/` ne contient ni archive ni fichier de correspondance de ce mois. Ni la sortie standard ni la sortie d'erreur ne contiennent un nom, un identifiant ou le nom d'un fichier individuel.

## Cas limites et erreurs
- **Libellé du titulaire qui cite un collègue** (« Accompagnement Dupont ») : un mois non publié, le fichier de ce titulaire est bloqué (CA-30) ; un mois publié, le libellé est aussi dans la composition publique, et toute la commande s'arrête (CA-40), comme `generer`. L'analyste corrige le libellé dans Sciforma ou, s'il s'agit d'un mot courant, ajoute le mot à la liste d'exceptions (M-24). Un nom complet ou un identifiant n'est jamais exceptable.
- **Titulaire sans ligne dans un mois** : « Mes indicateurs » suit l'état « sélection vide » de la Vue Collaborateur ([ECR-006](../ecrans/ECR-006-vue-collaborateur.md)).
- **Aucun mois publié** : « Mon équipe » affiche le message de pôle non diffusé, et « Notre département » l'état vide de la Vue Département. « Mes indicateurs » est complète.
- **Table de faits sans titulaire** (que des prestataires, ou table vide) : avec `--tous`, aucun fichier, ni correspondance, ni archive n'est écrit ; une archive et une correspondance du même mois laissées par une exécution précédente sont supprimées. Le rapport donne 0 titulaire et la commande sort avec le code 0.
- **Nom réduit à rien par la normalisation** (écriture non latine, symboles seuls) : `<nom>` vaut `collaborateur`, avec la règle d'unicité (section 3).
- **Fichier ouvert dans un navigateur ou verrouillé** sous Windows : son renommage échoue, l'ancien fichier reste, et le titulaire compte comme un échec d'écriture. Le message cite le dossier, pas le fichier (CA-47) ; le fichier de correspondance porte le statut d'échec.
- **Commande interrompue** (Ctrl+C, coupure) : les fichiers déjà renommés sont neufs, les autres datent de l'exécution précédente ; il ne reste ni temporaire, ni archive, ni correspondance de ce mois (section 8). L'analyste relance `--tous`.
- **Fichier d'un titulaire disparu de la table** : un fichier d'une exécution précédente n'est ni supprimé ni modifié. Il porte le mois des données dans son nom et la date de génération dans la page.
- **Nom du titulaire qui contient le nom complet d'un autre** (`Martin-Durand, Paul` et `Durand, Paul`) : pas de fichier pour ce titulaire (limite connue, section 7).
- **Erreur à la construction ou au premier rendu d'une vue** dans le navigateur du titulaire : la page entière passe dans l'état « données illisibles », comme le prévoit [ECR-001](../ecrans/ECR-001-coquille-du-site.md) RN-5 ([ECR-008](../ecrans/ECR-008-page-individuelle.md) RN-3).

## Écrans
| Écran | Changement |
|---|---|
| [ECR-008](../ecrans/ECR-008-page-individuelle.md) — Page individuelle | créé ; révision du 2026-11-23 : état « équipe non diffusée » décrit tel qu'implémenté ; révision du 2026-11-24 : apostrophe typographique du message « équipe non diffusée » |
| [ECR-001](../ecrans/ECR-001-coquille-du-site.md) — Coquille du site | modifié : le gabarit produit une troisième version, la page individuelle, décrite par sa propre fiche ; la coquille des pages nominative et publique est inchangée |
| [ECR-006](../ecrans/ECR-006-vue-collaborateur.md) — Vue Collaborateur | modifié : vue réutilisée dans la page individuelle (« Mes indicateurs »), sans liste ni bouton de retour ; vue inchangée dans la page nominative |
| [ECR-002](../ecrans/ECR-002-vue-departement.md) — Vue Département | modifié : vue réutilisée, en mode public, dans la page individuelle (« Mon équipe », « Notre département »), pôle fixé et sans filtre Pôle ; vue inchangée dans les deux pages |

## Services
| Service | Changement |
|---|---|
| SRV-018 — Composer les données d'une page individuelle (Python) | créé |
| SRV-019 — Contrôler une page individuelle (scan anti-fuite) | créé ; reprend la comparaison, les zones et la liste d'exceptions de SRV-009 ; scan de la partie publique avec tous les termes, puis de chaque page avec les termes de la section 7 |
| SRV-020 — Générer les exports individuels (commande) | créé ; contrôle d'absence des mois non publiés, indépendant de la composition ; fichier de correspondance et archive |
| SRV-007 — Préparer les données embarquées | modifié : troisième version, `individuel` (section 4), colonnes d'affichage calculées sur les seules lignes du titulaire |
| SRV-008 — Assembler une page | modifié : troisième version, avec sa navigation, son titre (nom échappé) et son bandeau |
| SRV-012 — Décoder les données embarquées | modifié : accepte la version `individuel` |
| SRV-006 — Composer les données publiques | utilisé tel quel |
| SRV-011 — Agréger la table (moteur JS) | utilisé tel quel |

## Interfaces et données
- **Ligne de commande** :
  - `--collaborateur <identifiant>` ou `--tous`, exclusifs et obligatoires ;
  - `--racine` et `--bascules`, comme `generer` ;
  - `--sortie`, réservée aux tests.

  Codes de sortie : 0 si tout est écrit ; 1 en cas de refus, d'erreur bloquante ou d'au moins un échec de fichier.
- **Bloc de données, version `individuel`** : `version` ; métadonnées (`titulaire` : nom affiché ; `date_generation` ; `periode` ; `sources` : empreintes et dates de modification, sans nom de fichier ; `mois_non_publies` ; `mois_table` : liste des mois de la table de faits ; `pole_titulaire` : code du pôle du titulaire) ; `categories` : rang et libellé des trois catégories ; table du titulaire, encodée par dictionnaires comme la table nominative, sans `id_collaborateur`, `nom` ni `est_prestataire`, colonnes d'affichage calculées sur ses seules lignes ; table publique complète et effectifs, comme dans la page publique. Liste de clés fermée (CA-42).
- **Fichier de correspondance** : texte UTF-8, une ligne d'en-tête puis une ligne par titulaire, champs séparés par une tabulation (section 3).
- **Dépendances** : aucune nouvelle. `zipfile` vient de la bibliothèque standard.
- **Vue Conteneurs** (`docs/architecture/conteneurs.md`) : la commande et ses fichiers s'y ajoutent avec le code ([ADR-0007](../decisions/0007-exports.md), Suites ; agent `architect`).

## Impacts
- **Sécurité** : le modèle de menaces est écrit (`docs/securite/menaces.md`, section [SPEC-0012](0012-export-individuel-par-collaborateur.md), M-33 à M-42), et les décisions n° 20 à 26 sont prises selon ses recommandations :
  - n° 20 : scan de la partie publique avec tous les termes, avant la boucle (CA-32, CA-40) ;
  - n° 21 : résidu de la partie propre au titulaire accepté (section 7) ;
  - n° 22 : colonnes d'affichage sur les seules lignes du titulaire (CA-15, CA-41) ;
  - n° 23 : envoi au mauvais destinataire accepté, sans chiffrement (section 9) ;
  - n° 24 : `_PERSONNEL` pour les fichiers à remettre, archive `Lot_individuel_…_NOMINATIF.zip` (CA-3, CA-46, CA-51) ; protections `.gitignore`, `deny` et hook en place ;
  - n° 25 : fichier de correspondance à la place du fichier des échecs, unicité des noms (CA-36, CA-44, CA-45) ;
  - n° 26 : soustraction par le titulaire acceptée (section 5).

  Autres mesures : M-15 (CA-25, CA-26, CA-28, CA-29), M-17 (CA-30 à CA-35), M-16, M-20, M-25 (CA-21, CA-22), M-35 (CA-43), M-40 (CA-5, CA-8, CA-30, CA-47), M-42 (CA-48, CA-49), M-19 (CA-19, CA-20, CA-45).
- **Performance et volume** : chaque fichier embarque Chart.js et son plugin (environ 225 Ko), le code du site et la table publique, soit environ la taille de la page publique. Avec quelques dizaines de collaborateurs, `sortie/individuel/` pèse quelques dizaines de Mo, et l'archive autant (zip compressé ou non, au choix de l'implémentation). La commande lit les sources une fois, scanne une fois la partie publique, puis assemble et scanne un fichier par titulaire.
- **Agents et vérification** : les fichiers produits sont illisibles pour les agents (règles `deny`, hook). La tâche `individuel:apercu` (CA-50) permet l'inspection sur le jeu synthétique sans jamais contourner un hook.
- **Vérification manuelle à la première livraison** : ouverture d'un fichier individuel par double-clic sur le poste cible, CSP appliquée, trois vues affichées, ouverture de l'archive par l'explorateur Windows.
- **Différences assumées avec l'ancien outil** :
  - production en Python et non dans le navigateur ;
  - seuil `k` sur « Mon équipe » (E5) ;
  - scan par mots, identifiants et trigrammes ;
  - « Mes indicateurs » alignée sur la Vue Collaborateur actuelle (trois tuiles de catégorie ; ni tuile « Études », ni KPI masqué selon la nature du collaborateur) ;
  - « Notre département » sur les données publiques, avec son détail ;
  - repère de charge moyenne non repris ;
  - mois avec leur année ;
  - nom de fichier avec le mois des données et non une plage de mois, suffixe `_PERSONNEL`.
- **ADR** : aucun nouvel ADR n'est nécessaire, la décision est prise par [ADR-0007](../decisions/0007-exports.md). Il en faudrait un pour protéger les fichiers par mot de passe ou chiffrement, ou pour sortir de l'assemblage commun.

## Historique des révisions
| Date | Changement |
|---|---|
| 2026-11-26 | Cohérence avec [SPEC-0001](0001-lecture-des-sources-et-table-de-faits.md) CA-69 (décision de l'utilisateur) : une erreur de lecture d'un fichier des dossiers sources donne le message neutre de SPEC-0001, sans nom ni chemin de fichier ; seuls les autres fichiers d'entrée (site, liste d'exceptions, bascules) restent cités (section 1). Aucun critère modifié. |
| 2026-11-24 | Décision de l'utilisateur sur l'erreur d'accès au disque pendant la boucle : son message se termine par « Aucun export individuel écrit. » si aucun fichier individuel n'a encore été écrit, et par « Export individuel incomplet : voir le rapport. » sinon (section 1) ; CA-56 et CA-57 ajoutés ; question ouverte close. Précision : dans le second cas, le rapport de la commande (sortie standard) s'affiche quand même, compteurs à jour, sans ligne d'archive ni de correspondance non écrites, avant le message d'erreur ; CA-57 complété. |
| 2026-11-24 | Décision de l'utilisateur sur la conclusion des refus : tout refus et tout message d'arrêt émis sans fichier écrit se termine par « Aucun export individuel écrit. », y compris les refus (options, prestataire, identifiant ambigu, collaborateur inconnu), l'erreur de lecture d'une entrée, les contrôles d'assemblage et les messages repris de `generer` sans conclusion (section 1, section 7) ; CA-4, CA-5, CA-6, CA-7, CA-52, CA-53 et CA-54 reformulés, CA-55 ajouté ; question ouverte close ; une nouvelle sur l'erreur d'accès au disque pendant la boucle, qui peut survenir après des fichiers écrits. |
| 2026-11-24 | Décisions de l'utilisateur reportées : messages repris de `generer` conclus par « Aucun export individuel écrit. » au lieu de « Aucune page n'est écrite. » (section 1, CA-7 et CA-35 reformulés) ; message « équipe non diffusée » aligné sur le code, apostrophe typographique dans « l’équipe » (section 6, CA-26 reformulé) ; question ouverte close, une nouvelle sur la conclusion des refus. |
| 2026-11-23 | Révision groupée : identifiant de `--collaborateur` comparé sans casse ni espaces, refus « Identifiant ambigu … » (correctif du 2026-11-23, CA-52, CA-53) ; messages d'accès au disque décrits (entrée : fichier d'entrée cité, CA-54 ; écriture : dossier et code errno) ; `KeyboardInterrupt` propagé sans temporaire restant (CA-49 précisé) ; CA-48 aligné sur la section 8 (après un échec avec `--tous`, archive absente, jamais partielle) ; `categories` dans la liste fermée (CA-42, Interfaces et données, section 4) ; « prestataire », mot de règle du rapport (section 8, CA-8) ; CA-44 reformulé avec le cas testé (nom qui se normalise en `collaborateur`) ; règle « équipe non diffusée » décrite telle qu'implémentée (décidée dans le navigateur, code du pôle dans les métadonnées) ; fichier de correspondance à lire dans un éditeur de texte (décision n° 27) ; limite connue du nom qui contient le nom complet d'un autre ; liste `adr` du front matter sur une ligne. |
