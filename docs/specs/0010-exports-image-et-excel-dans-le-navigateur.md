---
id: SPEC-0010
titre: Exports image et Excel dans le navigateur
statut: implémentée
date: 2026-11-19
adr:
  - ADR-0007
  - ADR-0005
  - ADR-0004
  - ADR-0003
capacite: restitution-des-indicateurs
---

## Problème
Les lecteurs des deux pages ([SPEC-0003](0003-squelette-du-site-et-livrables-html.md)) ne peuvent rien en extraire : ni un graphique à coller dans une présentation ou un compte rendu, ni un tableau à retravailler dans Excel. L'ancien outil le permettait (`CLAUDE-OLD.md`, sections « Exporter un graphique pour une présentation », « Exporter un tableau Détail en Excel », « Exporter un KPI cliquable en Excel »). Il s'appuyait sur SheetJS vendorisé (882 Ko par page), lisait le DOM pour construire l'Excel, et son image gardait le fond sombre en thème sombre.

[ADR-0007](../decisions/0007-exports.md) (accepté, option mixte) décide que ces deux exports se font **dans la page**, sans bibliothèque nouvelle ni changement de la politique de sécurité de contenu : l'image par le canvas du graphique, l'Excel par un `.xlsx` minimal écrit à la main, alimenté par les fonctions de modèle de vue d'[ADR-0005](../decisions/0005-test-de-l-affichage-par-faux-dom.md). Ils sont disponibles dans les deux pages, la page publique n'exportant que ses données agrégées.

## Objectifs
- Chaque graphique des vues livrées se télécharge en PNG ou se copie dans le presse-papiers, sur fond blanc, lisible quel que soit le thème.
- Chaque tableau « Détail… » et chaque panneau de tuile cliquable s'exporte en `.xlsx`, qu'Excel et LibreOffice ouvrent sans réparation.
- Un fichier exporté ne contient que ce que la page contient déjà ; un fichier tiré de la page nominative se reconnaît à son nom, l'Excel aussi à sa première ligne, et l'image aussi à la mention dessinée dans l'image, qui survit au collage et au renommage.
- Un Excel exporté reste interprétable hors de la page : il dit d'où il vient, avec quels filtres, sur quelle période.
- Aucun libellé ne devient une formule dans un fichier Excel exporté (M-22).

## Hors périmètre
- **Présentation PowerPoint du mois** : [SPEC-0011](0011-presentation-powerpoint-du-mois.md), en Python.
- **Export individuel** (un fichier HTML par collaborateur) : spec suivante (SPEC-0012), en Python ([ADR-0007](../decisions/0007-exports.md)).
- **Export CSV**, **SpreadsheetML** : écartés par [ADR-0007](../decisions/0007-exports.md).
- **Export d'un tableau qui n'est pas un « Détail… »** : classement des collaborateurs ([ECR-002](../ecrans/ECR-002-vue-departement.md)) et croisement prestataire × projet ([ECR-007](../ecrans/ECR-007-vue-prestataire.md)) n'ont pas de bouton d'export, comme dans l'ancien outil (décision de l'utilisateur du 2026-11-19).
- **Titre dans l'image** : l'image ne contient que le graphique, plus, dans la page nominative seulement, la mention « NOMINATIF — usage interne » (section 2, décision de l'utilisateur n° 9 du modèle de menaces).
- **Mise en forme du classeur** (couleurs, largeurs de colonnes, formats de nombre, figeage des volets) : le `.xlsx` minimal n'a pas de feuille de styles.
- **Scan anti-fuite des fichiers exportés** : un fichier exporté ne reprend que des données déjà présentes dans la page, et la page publique est déjà contrôlée par SRV-009 ([ADR-0007](../decisions/0007-exports.md)).

## Comportement attendu

### 1. Où se trouvent les boutons
- **Graphiques** : chaque carte de graphique (brique commune `creerCarte`) porte, dans le coin supérieur droit de son en-tête, deux boutons : **Télécharger** (icône ⭳) et **Copier** (icône ⧉), repris de l'ancien outil. Leur nom accessible est « Télécharger » et « Copier » ; leur infobulle « Télécharger l'image (PNG) » et « Copier l'image ». Graphiques concernés, tous ceux des vues livrées :
  - Vue Département ([ECR-002](../ecrans/ECR-002-vue-departement.md)) : Répartition par groupe d'activité, Répartition par regroupement (Parent), Évolution mensuelle ;
  - Vue CDV ([ECR-003](../ecrans/ECR-003-vue-cdv.md)) : JH par CDV, Répartition des JH entre les CDV numérotées, Focus CDV 8, Évolution des CDV ;
  - Vue Projet ([ECR-004](../ecrans/ECR-004-vue-projet.md)) : Répartition du nombre de projets, Répartition du consommé, Nombre de projets actifs par mois, Consommé projets par mois ;
  - Vue OBC ([ECR-005](../ecrans/ECR-005-vue-obc.md)) : Consommé vs prévision, Projection à l'année, Évolution mensuelle des OBC. La Projection à l'année n'est affichée qu'en cumul : en mois isolé, son graphique est remplacé par un message et les boutons « Télécharger » et « Copier » de sa carte sont masqués ; ils réapparaissent quand le graphique est de nouveau affiché ;
  - Vue Collaborateur ([ECR-006](../ecrans/ECR-006-vue-collaborateur.md)), page nominative : Évolution mensuelle, Répartition par regroupement (Parent), Répartition Projets / Activités projets terminés / Autres activités ;
  - Vue Prestataire ([ECR-007](../ecrans/ECR-007-vue-prestataire.md)), page nominative : Répartition par regroupement, Répartition par groupe d'activité, Répartition Projets / Activités projets terminés / Autres activités, Évolution mensuelle.
- **Tableaux « Détail… »** : chaque tableau dont le titre commence par « Détail » porte, au même emplacement et avec le même aspect, un bouton **Exporter en Excel**. Ce sont, à ce jour :
  - « Détail par regroupement (Parent) » ([ECR-002](../ecrans/ECR-002-vue-departement.md)) ;
  - « Détail par CDV » ([ECR-003](../ecrans/ECR-003-vue-cdv.md)) ;
  - « Détails des projets » ([ECR-004](../ecrans/ECR-004-vue-projet.md)) ;
  - « Détail par objet de coût » ([ECR-005](../ecrans/ECR-005-vue-obc.md)) ;
  - « Détail par regroupement (Parent) » ([ECR-006](../ecrans/ECR-006-vue-collaborateur.md)) ;
  - « Détail par prestataire » ([ECR-007](../ecrans/ECR-007-vue-prestataire.md)).

  Contrairement à l'ancien outil, la liste ne se découvre pas en lisant les titres du DOM : chaque vue déclare ses tableaux exportables, et un test vérifie qu'aucun tableau « Détail… » n'en est dépourvu (CA-2).
- **Panneaux des tuiles cliquables** : l'en-tête de chaque panneau porte un bouton **Exporter en Excel**, visible tant que le panneau est ouvert :
  - Vue Projet : Nouveautés — <mois>, Études distinctes, Inactifs depuis 3 mois+, Sans aucune saisie (planif) ;
  - Vue Collaborateur : Projets, Activités projets terminés, Autres activités.
- **Autres tableaux** : le classement des collaborateurs et le croisement prestataire × projet n'ont pas de bouton d'export (CA-42).
- **Vue sans contenu** : une vue qui n'affiche ni graphique ni tableau (Vue Collaborateur sans collaborateur choisi) n'affiche aucun bouton d'export.
- **Page publique** : les vues Collaborateur et Prestataire n'y sont jamais construites ([ADR-0004](../decisions/0004-version-publique-agregee.md)) ; leurs boutons n'existent donc pas. Les autres boutons sont présents et fonctionnent sur les données de la page publique.

### 2. Image d'un graphique
- **Contenu** : le graphique tel qu'il est affiché au moment du clic, avec les mêmes données, séries et parts masquées par la légende comprises. Le titre de la carte et les textes placés hors du canvas (indications, légendes HTML) ne font pas partie de l'image.
- **Rendu** : l'image est dessinée sur un canvas hors écran, détruit après usage, jamais sur le canvas affiché :
  - fond blanc opaque ;
  - couleurs de texte et de grille du **thème clair**, même quand la page est en thème sombre : l'image est **redessinée** par un nouveau graphique construit sur une copie de la configuration du graphique affiché, dont les couleurs de texte (graduations, titres d'axe, légende, y compris les entrées de légende personnalisées, étiquettes sans couleur propre) et de grille sont remplacées par celles du thème clair de la feuille de style (`--neutre-texte` et `--neutre-bordure` du thème clair) ; les couleurs des séries ne changent pas, puisqu'elles ne dépendent pas du thème ([ECR-001](../ecrans/ECR-001-coquille-du-site.md)) ;
  - dimensions doublées : largeur et hauteur de l'image valent deux fois celles du graphique affiché, en pixels CSS.
- **Mention nominative** (M-18, décision n° 9) : dans la page nominative (version lue dans le bloc de données, SRV-012), la mention « NOMINATIF — usage interne » (texte du bandeau de [ECR-001](../ecrans/ECR-001-coquille-du-site.md)) est dessinée sur le canvas hors écran, donc dans l'image téléchargée comme dans l'image copiée, dans la couleur de texte du thème clair. Les dimensions de l'image restent celles du point précédent ; l'emplacement et la taille du texte relèvent de l'implémentation. Une image de la page publique ne porte aucune mention.
- **Mot de la version nominative construit à l'exécution** (décision n° 18 du modèle de menaces) : le code d'affichage, embarqué tel quel dans la page publique, n'écrit pas le mot `NOMINATIF` en capitales ; la mention et le suffixe `_NOMINATIF` sont construits à l'exécution en mettant en capitales le nom de version `nominatif`. La page publique respecte ainsi [SPEC-0003](0003-squelette-du-site-et-livrables-html.md) CA-9 ; ce critère protège contre l'erreur de manipulation (bandeau, nom de fichier), il ne prouve rien sur le code embarqué, et le procédé ne sert pas de précédent pour soustraire un autre texte au scan.
- **Graphique affiché inchangé** : l'export ne modifie ni le thème, ni les options, ni les données, ni les séries masquées du graphique affiché.
- **Format** : PNG, produit par `toBlob` du canvas hors écran.
- **Télécharger** : le PNG est proposé au téléchargement sous le nom de la section 5, par un lien `download` créé puis retiré aussitôt ; l'URL d'objet est révoquée après le clic.
- **Copier** : le PNG est écrit dans le presse-papiers par `navigator.clipboard.write` avec un `ClipboardItem` de type `image/png`.
  - **Réussite** : message temporaire « Image copiée. », affiché 2,6 secondes près du graphique, comme les messages temporaires existants.
  - **Copie impossible** : API absente (`navigator.clipboard.write` ou `ClipboardItem` indisponible), ou écriture refusée par le navigateur (promesse rejetée) : message temporaire « Copie impossible dans ce navigateur : utilisez Télécharger. ». Rien n'est téléchargé automatiquement ; le bouton Télécharger reste disponible ([ADR-0007](../decisions/0007-exports.md), H1).
  - **Image impossible à produire** pendant une copie (`toBlob` qui rend `null`, exception à la production) : message temporaire « L'export a échoué. » (section 7), même si l'écriture dans le presse-papiers a elle aussi échoué ; la production de l'image l'emporte sur le refus du presse-papiers.
  - **Écriture seule** (M-31) : la page ne lit jamais le presse-papiers : ni `navigator.clipboard.read`, ni `navigator.clipboard.readText`, ni écouteur de l'évènement `paste`.
  - **Page nominative** : « Copier » y est gardé (décision n° 10) ; voir Impacts.

### 3. Excel d'un tableau « Détail… »
- **Contenu : niveau visible** (comme l'ancien outil, décision du 2026-09-08, confirmée le 2026-11-19) : l'export reprend exactement les lignes que la vue affiche au moment du clic, dans le même ordre, avec les mêmes filtres, le même tri, le même état déplié ou replié et, dans la Vue Projet, la même recherche. Une ligne repliée est exportée sans ses enfants.
- **Source** : les lignes viennent de la fonction de modèle de vue qui alimente l'écran (`modeleDepartement`, `modeleCdv`, `modeleProjet`, `modeleObc`, `modeleCollaborateur`, `modelePrestataire`), appelée avec l'état courant de la vue, et jamais d'une lecture du DOM ([ADR-0007](../decisions/0007-exports.md)).
- **Colonnes** : à chaque niveau, les colonnes affichées à ce niveau, dans le même ordre et sous les mêmes en-têtes, sans indicateur de tri, chevron ni flèche de navigation. Les colonnes de mois portent le libellé affiché (`Septembre 2026`). Une colonne sans en-tête à l'écran (colonne de décor, par exemple la colonne vide qui suit Total JH au niveau 3 de la Vue Département) n'est pas exportée.
- **Tableaux à plusieurs niveaux** (Département, CDV, Projet, Collaborateur) : une seule feuille, à plat :
  - première colonne « Niveau », qui nomme le niveau de la ligne (« Regroupement », « Activité », « Collaborateur », « Projet » ; « Bloc » pour un en-tête de bloc repliable) ;
  - deuxième colonne « Ligne parente », qui reprend le libellé de la ligne dont elle dépend, vide au premier niveau ;
  - puis les colonnes de chaque niveau, chaque niveau dans sa propre bande de colonnes : les cellules d'un niveau sont vides sur les lignes des autres niveaux. Aucun alignement approximatif entre les colonnes de deux niveaux.
  - un **en-tête de bloc** (Vue CDV, Vue Projet, Vue Collaborateur) est exporté comme une ligne de niveau « Bloc », une colonne par valeur de l'en-tête (libellé, nature, nombres, JH), dans l'ordre d'affichage. Dans la Vue CDV, le libellé du bloc (colonne « Regroupement ») est le `parent` tel que l'en-tête l'affiche, et c'est aussi la « Ligne parente » de ses activités.
- **Tableaux à un niveau** (OBC, Prestataire) : ni colonne « Niveau » ni « Ligne parente ».
- **Lignes de message** : une ligne d'alerte de cohérence, un intitulé de section (« Projets hors socle » de la Vue OBC) ou un message de sélection vide (« Aucune donnée pour cette sélection. ») affiché dans le tableau est exporté à sa place, son texte dans la première cellule, les autres cellules vides.

### 4. Excel d'un panneau de tuile cliquable
- **Contenu : liste complète**, indépendante de l'état déplié des lignes du panneau. Le nombre de lignes exportées au premier niveau égale le nombre affiché sur la tuile ; pour Études distinctes, le nombre d'études.
- **Niveau exporté** (comme l'ancien outil) :
  - **Études distinctes**, page nominative : chaque étude, puis, pour **chacune**, qu'elle soit dépliée à l'écran ou non, ses collaborateurs, calculés par la même fonction que le dépliage de l'écran. Mise en page à plat de la section 3 (« Niveau » vaut « Étude » ou « Collaborateur »).
  - **Études distinctes**, page publique : les études seules, sans colonne « Niveau » ni « Ligne parente ».
  - **Nouveautés**, **Inactifs depuis 3 mois+**, **Sans aucune saisie (planif)** : premier niveau seul, dans les deux pages, même quand la page nominative permet de déplier les collaborateurs à l'écran. Pour Nouveautés, c'est un écart assumé avec l'ancien outil, où ce panneau ne se dépliait pas : le nombre de lignes exportées reste égal à la tuile.
  - **Projets**, **Activités projets terminés**, **Autres activités** (Vue Collaborateur) : premier niveau seul.
- **Groupes** : un panneau groupé à l'écran (Nouveautés par Rattachement, Projets de la Vue Collaborateur par Rattachement) est exporté à plat, dans l'ordre d'affichage, sans ligne d'en-tête de groupe. Pour le panneau Projets de la Vue Collaborateur, qui n'a pas de colonne Rattachement, une première colonne « Rattachement » porte le libellé du groupe.
- **Panneau sans ligne** : la ligne d'en-têtes, puis le message « Aucune ligne. » dans la première cellule.

### 5. Nom du fichier
- **Forme** : `<titre>_<filtres>_<AAAA-MM-JJ>[_NOMINATIF].<png|xlsx>` ; sans filtre actif, `<titre>_<AAAA-MM-JJ>[_NOMINATIF].<ext>`.
- **`<titre>`** : le titre du graphique, du tableau ou du panneau (pour Nouveautés, avec son mois).
- **Filtres actifs** : les filtres de la vue dont la valeur diffère de l'état initial de la vue, dans l'ordre d'affichage des filtres. Le terme de recherche de la Vue Projet n'en fait pas partie. Dans la Vue Collaborateur, le collaborateur choisi en fait partie, puisqu'il diffère de l'état initial : son nom reste donc dans le nom du fichier, qui porte toujours `_NOMINATIF` puisque cette vue n'existe que dans la page nominative (M-30 (b), décision n° 12, cohérent avec E6 d'[ADR-0007](../decisions/0007-exports.md)). La Vue Prestataire n'a pas de prestataire choisi ([ECR-007](../ecrans/ECR-007-vue-prestataire.md)) : aucun nom de personne n'entre dans le nom de ses fichiers, qui portent `_NOMINATIF` comme tout fichier de la page nominative.
- **`<filtres>`** : le libellé normalisé de l'option choisie de chaque filtre actif, séparés par `_`.
- **Normalisation** de `<titre>` et de chaque libellé de filtre : accents retirés, minuscules, toute suite de caractères autres que `a`-`z` et `0`-`9` remplacée par un seul `-`, sans `-` en tête ni en fin.
- **Libellé vide après normalisation** (M-30, critère P-6) : un libellé de filtre fait seulement de caractères non latins ou de symboles est omis de `<filtres>`, avec son séparateur ; le nom ne contient jamais `__`, et ne commence ni par `_` ni par `-`.
- **Longueur** : la partie `<titre>_<filtres>` est tronquée à 100 caractères, puis privée des `-` et `_` qu'elle aurait en fin après la troncature ; la date, le suffixe et l'extension ne le sont jamais. Une partie vide (titre et filtres tous vides après normalisation) est remplacée par `export`.
- **`<AAAA-MM-JJ>`** : la date du jour, à l'heure locale du poste, lue sur l'horloge injectable de la page ([ADR-0007](../decisions/0007-exports.md)). C'est la seule exception à la règle durable qui fait dériver les noms de fichiers des mois des données ([capacité](../capacites/restitution-des-indicateurs.md)).
- **`_NOMINATIF`** : présent si et seulement si la page est la page nominative (version lue dans le bloc de données, SRV-012), pour l'image comme pour l'Excel (même logique que M-18).

Exemple : dans la page nominative, Vue OBC, période « Septembre 2026 », le 19 novembre 2026 : `detail-par-objet-de-cout_septembre-2026_2026-11-19_NOMINATIF.xlsx`.

### 6. Classeur `.xlsx` minimal (SRV-014)
- **Parties** : exactement `[Content_Types].xml`, `_rels/.rels`, `xl/workbook.xml`, `xl/_rels/workbook.xml.rels` et `xl/worksheets/sheet1.xml` : une feuille, aucune autre partie. Pas de `docProps` : le classeur ne porte ni auteur, ni dernier modificateur, ni dates ([ADR-0007](../decisions/0007-exports.md), propriétés du document).
- **Archive** : zip sans compression (méthode STORE), CRC32 exact pour chaque partie, encodage UTF-8 des noms et des contenus.
- **Nom de la feuille** : le titre privé des caractères `\ / ? * [ ] :`, **puis** tronqué à 31 caractères, puis privé des apostrophes de début et de fin ; `Feuille1` s'il ne reste rien.
- **Lignes d'en-tête du fichier**, dans cet ordre, chacune dans la première cellule de sa ligne :
  1. page nominative seulement : « NOMINATIF — usage interne » (texte du bandeau de [ECR-001](../ecrans/ECR-001-coquille-du-site.md)) ;
  2. **ligne de contexte** : « <titre> — <filtres> — données de <Mois AAAA> à <Mois AAAA> — page générée le JJ/MM/AAAA à HH:MM », où `<titre>` est le titre non normalisé, `<filtres>` le libellé de chaque filtre actif (section 5) suivi de « : » et du libellé de l'option, séparés par « ; », ou « aucun filtre », et la période et la date de génération celles des métadonnées de la page ([ECR-001](../ecrans/ECR-001-coquille-du-site.md) : `periode`, `date_generation`).
  
  La ligne des en-têtes de colonnes suit : ligne 3 en page nominative, ligne 2 en page publique.
- **Cellules texte** : toujours en cellule `inlineStr` (`t="inlineStr"`), jamais en chaîne partagée ni en formule ; le classeur ne contient aucun élément `<f>` (M-22). Les caractères `&`, `<`, `>` et `"` sont échappés en XML ; un caractère interdit par XML 1.0 (contrôles U+0000 à U+001F sauf tabulation, saut de ligne et retour chariot) est retiré.
- **Cellules nombre** : les JH, nombres et parts sont des cellules numériques :
  - JH : la valeur arrondie à une décimale, comme à l'écran ;
  - nombres entiers : la valeur entière ;
  - part en pourcentage : l'entier affiché (25 pour « 25 % ») ;
  - écart signé (Vue OBC) : la valeur signée, arrondie à une décimale.
- **Cellules particulières** : « – » (mois sans JH) donne une cellule vide ; « — » (valeur non disponible, par exemple Collaborateurs en page publique ou Prévision sans base) reste le texte « — » ; une cellule qui affiche plusieurs badges (Statut de la Vue Projet) porte leurs libellés séparés par une virgule et une espace.

### 7. Erreurs
- Une exception pendant un export (production de l'image, écriture du classeur) laisse la vue et ses graphiques inchangés, n'amène jamais l'état « données illisibles » de la coquille ([ECR-001](../ecrans/ECR-001-coquille-du-site.md) RN-5), et affiche le message temporaire « L'export a échoué. » ; l'exception est relancée vers la console du navigateur.
- `toBlob` qui rend `null` est traité comme une exception.

## Critères d'acceptation

### Boutons
- **CA-1** : Dans chaque vue livrée, chaque carte de graphique de la liste de la section 1 porte un bouton « Télécharger » et un bouton « Copier » dans son en-tête, d'infobulles « Télécharger l'image (PNG) » et « Copier l'image », et aucun autre élément de la vue n'en porte.
- **CA-2** : Chacun des six tableaux « Détail… » de la section 1 porte un bouton « Exporter en Excel » dans son en-tête.
- **CA-3** : Dans la Vue Projet et la Vue Collaborateur, un panneau de tuile ouvert porte un bouton « Exporter en Excel » dans son en-tête ; un panneau fermé n'en affiche aucun.
- **CA-4** : Dans la page publique, la Vue Département, la Vue CDV, la Vue Projet et la Vue OBC portent les mêmes boutons d'export que dans la page nominative, et le document ne contient aucun bouton d'export appartenant à la Vue Collaborateur ou à la Vue Prestataire.
- **CA-5** : Dans la Vue Collaborateur sans collaborateur choisi, aucun bouton d'export n'est affiché ; après le choix d'un collaborateur, les trois graphiques et le tableau « Détail par regroupement (Parent) » portent leurs boutons.
- **CA-6** : Après un clic sur un bouton d'export, quel qu'il soit, l'état de la vue (filtres, dépliages, tris, recherche, panneaux, séries masquées) est identique à l'état d'avant le clic, et la vue active ne change pas.

### Image
- **CA-7** : Un clic sur « Télécharger » d'un graphique affiché en 400 × 300 pixels CSS produit un PNG de 800 × 600 pixels, dont le pixel de chaque coin est blanc opaque (255, 255, 255, 255), proposé au téléchargement par un lien `download` portant le nom de la section 5 ; le lien est retiré du document et l'URL d'objet révoquée.
- **CA-8** : Page en thème sombre, l'image exportée est produite avec les couleurs de texte et de grille du thème clair, et les options du graphique affiché (couleurs de texte et de grille, données, séries masquées) sont identiques avant et après l'export.
- **CA-9** : Une série ou une part masquée par un clic sur la légende est absente de l'image exportée ; réaffichée, elle y figure.
- **CA-10** : Un clic sur « Copier », quand `navigator.clipboard.write` et `ClipboardItem` sont disponibles et que l'écriture réussit, écrit un seul `ClipboardItem` de type `image/png` contenant le même PNG que « Télécharger », et affiche le message « Image copiée. » pendant 2,6 secondes ; aucun téléchargement n'est déclenché.
- **CA-11** : Un clic sur « Copier » quand `navigator.clipboard.write` ou `ClipboardItem` est absent, ou quand l'écriture est refusée (promesse rejetée), affiche le message « Copie impossible dans ce navigateur : utilisez Télécharger. », ne déclenche aucun téléchargement, et le bouton « Télécharger » du même graphique fonctionne ensuite.

### Excel des tableaux « Détail… »
- **CA-12** : Vue Département, page nominative, avec deux regroupements dépliés dont une activité dépliée : l'export contient, dans l'ordre de l'écran, une ligne par regroupement affiché, une ligne par activité des deux regroupements dépliés et une ligne par collaborateur de l'activité dépliée ; les activités des regroupements repliés n'y figurent pas.
- **CA-13** : Dans le même export, chaque ligne porte en colonne « Niveau » la valeur « Regroupement », « Activité » ou « Collaborateur », et en colonne « Ligne parente » le libellé de son regroupement ou de son activité (vide pour un regroupement) ; les colonnes de chaque niveau sont celles de l'écran, sous les mêmes en-têtes, et sont vides sur les lignes des autres niveaux.
- **CA-14** : Vue CDV avec un bloc replié et un bloc déplié : l'export contient une ligne de niveau « Bloc » par bloc affiché, et les lignes d'activité du seul bloc déplié.
- **CA-15** : Vue Projet avec le terme de recherche « abc » : l'export ne contient que les projets que la recherche affiche, dans leurs blocs ; après effacement de la recherche, l'export suit de nouveau l'état déplié ou replié choisi à la main.
- **CA-16** : Après un clic sur un en-tête triable, l'export reprend l'ordre trié de l'écran à chaque niveau.
- **CA-17** : Vue OBC : l'export a une ligne d'en-têtes de 14 colonnes, sous les libellés de l'écran, sans colonne « Niveau », une ligne par poste, puis la ligne d'intitulé « Projets hors socle » et ses lignes, dans l'ordre de l'écran.
- **CA-18** : Une ligne d'alerte « Écart de cohérence : somme des lignes (X JH) ≠ total (Y JH). » affichée dans un tableau est exportée à sa place, son texte dans la première cellule ; une sélection vide exporte la ligne des en-têtes puis le message de sélection vide de la vue.
- **CA-19** : Les lignes exportées sont celles de la fonction de modèle de vue appelée avec l'état courant : un test qui remplace le contenu d'une cellule du DOM après le rendu ne change pas le fichier exporté.

### Excel des panneaux
- **CA-20** : Vue Projet, page nominative, panneau Études distinctes ouvert, une seule étude dépliée sur trois : l'export contient les trois études, chacune suivie de tous ses collaborateurs, avec « Niveau » à « Étude » ou « Collaborateur » ; les collaborateurs d'une étude sont ceux du dépliage de l'écran pour cette étude.
- **CA-21** : Vue Projet, page publique, panneau Études distinctes : l'export contient les études seules, sans colonne « Niveau », « Ligne parente » ni colonne de collaborateur.
- **CA-22** : Vue Projet, page nominative, panneaux Nouveautés et Inactifs depuis 3 mois+ avec une ligne dépliée : l'export de chacun contient autant de lignes de données que le nombre affiché sur sa tuile, sans ligne de collaborateur ni ligne d'en-tête de groupe.
- **CA-23** : Panneau Sans aucune saisie (planif) : l'export contient une ligne par ligne de la liste planif, dans l'ordre de la liste, avec les colonnes Code, Libellé, Objet de coût, Rattachement.
- **CA-24** : Vue Collaborateur, panneau Projets ouvert : l'export a une première colonne « Rattachement » qui porte le libellé du groupe de chaque projet, puis les colonnes Code, Projet, Total JH et les colonnes de mois ; aucune ligne d'en-tête de groupe.
- **CA-25** : Un panneau sans ligne exporte la ligne des en-têtes puis « Aucune ligne. » dans la première cellule.

### Format du classeur (M-22)
- **CA-26** : Le fichier produit est une archive zip dont chaque entrée est en méthode STORE avec un CRC32 exact, et qui contient exactement les cinq parties de la section 6, sans partie `docProps`.
- **CA-27** : Un fichier `.xlsx` produit par le code JS sur un jeu synthétique est ouvert par openpyxl sans erreur ni avertissement, et chaque cellule y a la valeur et le type attendus (texte ou nombre).
- **CA-28** (M-22) : Des libellés `=1+1`, `+1`, `-1`, `@SOMME(A1)` et `=HYPERLINK("http://exemple.invalid")` exportés dans un tableau sont relus par openpyxl comme des chaînes égales au libellé d'origine ; la feuille ne contient aucun élément `<f>` et toutes ses cellules texte ont `t="inlineStr"`.
- **CA-29** : Un libellé contenant `<`, `>`, `&`, `"` et le caractère U+0001 est relu par openpyxl égal au libellé d'origine privé de U+0001.
- **CA-30** : Les cellules JH, nombres, parts et écarts sont numériques : une cellule « 1 234,5 » de l'écran vaut 1234.5, « 25 % » vaut 25, « +12,0 » vaut 12 ; une cellule « – » est vide ; une cellule « — » vaut le texte « — » ; une cellule Statut qui affiche les badges « Hors Socle » et « Inactif > 3 mois » vaut « Hors Socle, Inactif > 3 mois ».
- **CA-31** : Le nom de la feuille est le titre privé des caractères `\ / ? * [ ] :`, puis tronqué à 31 caractères : un titre de 31 caractères qui contient `/` donne un nom de 30 caractères, sans `/`.

### Page nominative, page publique, nom des fichiers
- **CA-32** : Tout fichier, image ou Excel, exporté depuis la page nominative a un nom qui se termine par `_NOMINATIF.png` ou `_NOMINATIF.xlsx` ; aucun fichier exporté depuis la page publique ne contient `NOMINATIF` dans son nom.
- **CA-33** : Un Excel exporté depuis la page nominative a « NOMINATIF — usage interne » dans la cellule A1, la ligne de contexte en A2 et la ligne des en-têtes en ligne 3 ; un Excel exporté depuis la page publique a la ligne de contexte en A1, la ligne des en-têtes en ligne 2, et ne contient pas le mot `NOMINATIF`.
- **CA-34** : Page publique, Vue Département avec tous les regroupements dépliés : l'export ne contient aucune ligne de niveau « Collaborateur » ni aucun nom ou identifiant de la table de faits synthétique nominative.
- **CA-35** : Horloge fixée au 19 novembre 2026, page nominative, Vue OBC, période « Septembre 2026 », pôle à sa valeur initiale : le nom du fichier exporté depuis le tableau est `detail-par-objet-de-cout_septembre-2026_2026-11-19_NOMINATIF.xlsx`.
- **CA-36** : Un filtre à sa valeur initiale ne figure pas dans le nom ; le terme de recherche de la Vue Projet n'y figure jamais ; un titre et des filtres dont la partie `<titre>_<filtres>` dépasse 100 caractères sont tronqués à 100 caractères, la date, le suffixe et l'extension restant entiers ; si le centième caractère est un `-` ou un `_`, il est retiré, et la partie tronquée ne se termine jamais par `-` ni par `_`.
- **CA-37** : Un libellé de filtre contenant des accents, des espaces, `/`, `\`, `:` ou `"` donne, dans le nom, uniquement des caractères `a`-`z`, `0`-`9` et `-`.

### Erreurs et sécurité de la page
- **CA-38** : Si la production de l'image (`toBlob` qui rend `null`) ou l'écriture du classeur lève une erreur, la vue reste affichée avec son contenu, la coquille ne passe pas dans l'état « données illisibles », et le message « L'export a échoué. » s'affiche pendant 2,6 secondes.
- **CA-39** (M-16) : Le code d'export n'emploie ni `innerHTML`, ni `outerHTML`, ni `insertAdjacentHTML`, ni `document.write`, ni `eval`, ni `new Function` ; un nom de fichier ou une cellule issus d'un libellé hostile (`<img src=x onerror=…>`) n'ajoute aucun élément au document.
- **CA-40** : La politique de sécurité de contenu des deux pages est identique à celle d'avant cette spec, à l'empreinte du script d'affichage près, et la page n'intègre aucune bibliothèque nouvelle.

### Ligne de contexte et tableaux sans export
- **CA-41** (M-19) : Page publique, Vue OBC, période « Septembre 2026 », pôle à sa valeur initiale, page générée le 18/11/2026 à 09:30 et couvrant Janvier 2026 à Septembre 2026 : la ligne de contexte vaut « Détail par objet de coût — Période : Septembre 2026 — données de Janvier 2026 à Septembre 2026 — page générée le 18/11/2026 à 09:30 » ; sans filtre actif, `<filtres>` vaut « aucun filtre » ; un terme de recherche de la Vue Projet n'y figure pas.
- **CA-42** : Le classement des collaborateurs de la Vue Département et le croisement prestataire × projet de la Vue Prestataire ne portent aucun bouton d'export.

### Décisions de sécurité du 2026-11-19
- **CA-43** (M-30) : Un filtre actif dont le libellé de l'option choisie n'est fait que de caractères non latins ou de symboles (par exemple `東京` ou `+++`) est omis du nom du fichier, avec son séparateur ; seul ou placé entre deux autres filtres actifs, le nom produit ne contient jamais `__` et ne commence ni par `_` ni par `-`.
- **CA-44** (M-31) : Le code de `affichage.js` ne contient ni `navigator.clipboard.read`, ni `navigator.clipboard.readText`, ni l'enregistrement d'un écouteur `paste` ; avec un double de `navigator.clipboard` dont les méthodes `read` et `readText` lèvent une erreur et dont `addEventListener('paste', …)` du document est espionné, un clic sur « Copier » écrit l'image sans appeler `read` ni `readText` et sans enregistrer d'écouteur `paste`.
- **CA-45** (M-18) : Dans la page nominative, l'image produite par « Télécharger » comme par « Copier » est dessinée avec le texte « NOMINATIF — usage interne » sur le canvas hors écran (appel de dessin de texte relevé par le double du canvas), et ses dimensions restent celles de CA-7 ; dans la page publique, aucun dessin de ce texte n'est fait sur le canvas hors écran.
- **CA-46** (M-30) : Page nominative, Vue Collaborateur, collaborateur fictif du jeu synthétique choisi : le nom de tout fichier exporté de la vue contient le libellé normalisé de ce collaborateur et se termine par `_NOMINATIF.png` ou `_NOMINATIF.xlsx`. La Vue Prestataire, qui n'a pas de prestataire choisi, n'est pas concernée ; son suffixe relève de CA-32.

### Révision du 2026-11-23
- **CA-47** : Quand la production de l'image échoue pendant un clic sur « Copier » (`toBlob` qui rend `null`), le message affiché est « L'export a échoué. », y compris quand l'écriture dans le presse-papiers est elle aussi refusée ; aucun téléchargement n'est déclenché.
- **CA-48** : Vue Département, page nominative, une activité dépliée : la ligne des en-têtes de l'export ne contient aucun en-tête vide, et chaque ligne de niveau « Collaborateur » a exactement les colonnes Collaborateur, Pôle OGUR, Part, JH interne, JH AT, Total JH et les colonnes de mois ; la colonne sans en-tête de l'écran n'est pas exportée.
- **CA-49** : Vue CDV, un bloc déplié : la ligne de niveau « Bloc » porte en colonne « Regroupement » le `parent` affiché dans l'en-tête du bloc, et chacune de ses activités porte ce même texte en « Ligne parente ».
- **CA-50** : Page en thème sombre, l'image exportée est produite avec les couleurs de texte et de grille du thème clair de la feuille de style (`--neutre-texte`, `--neutre-bordure` de `:root`), y compris pour les entrées d'une légende produite par un `generateLabels` personnalisé.
- **CA-51** : Le code d'affichage embarqué dans la page publique ne contient pas le mot `NOMINATIF` en capitales ; dans la page nominative, la mention de l'image, la première ligne de l'Excel et le suffixe des noms de fichiers portent bien `NOMINATIF`.
- **CA-52** : Vue OBC, avec un mois choisi, la carte « Projection à l'année » n'affiche ni « Télécharger » ni « Copier » ; de retour en cumul, les deux boutons sont de nouveau affichés.

## Cas limites et erreurs
- **Graphique vide** (sélection vide) : les boutons restent disponibles ; l'image est celle du graphique vide affiché.
- **Projection OBC en mois isolé** : le graphique est remplacé par un message ([ECR-005](../ecrans/ECR-005-vue-obc.md)) ; les boutons de sa carte sont masqués tant que le graphique n'est pas affiché (CA-52).
- **Page de plus de 12 mois** : les colonnes de mois exportées sont celles de l'écran, autant qu'il y en a.
- **Libellés hostiles** : traités comme du texte, dans le nom de fichier (normalisation) comme dans les cellules et la ligne de contexte (échappement XML, CA-29, CA-39).
- **Plusieurs clics rapides** : chaque clic produit son propre fichier ou sa propre copie ; aucun état n'est partagé entre deux exports.
- **Navigateur autre que celui de H1** ([ADR-0007](../decisions/0007-exports.md)) : la copie peut être indisponible (CA-11) ; le téléchargement reste le repli.
- **Thème changé pendant l'ouverture** : l'image suit toujours le thème clair (CA-8).
- **Page publique sans mois publié** : la période des métadonnées vaut « aucune donnée » ; la ligne de contexte écrit « données : aucune donnée » à la place de « données de … à … ».

## Écrans
| Écran | Changement |
|---|---|
| [ECR-001](../ecrans/ECR-001-coquille-du-site.md) — Coquille du site | modifié : section « Exports » (boutons communs, nom des fichiers, lignes d'en-tête de l'Excel, messages) ; règles communes ECR-001 RN-7 à ECR-001 RN-11 ; révision du 2026-11-23 : section « Exports » alignée (troncature, nom de feuille, colonnes sans en-tête, thème clair, copie sans image, boutons masqués), ECR-001 RN-11 précisée |
| [ECR-002](../ecrans/ECR-002-vue-departement.md) — Vue Département | modifié : boutons Télécharger et Copier sur les trois graphiques, Exporter en Excel sur le tableau ; pas d'export du classement |
| [ECR-003](../ecrans/ECR-003-vue-cdv.md) — Vue CDV | modifié : boutons sur les quatre graphiques et le détail |
| [ECR-004](../ecrans/ECR-004-vue-projet.md) — Vue Projet | modifié : boutons sur les quatre graphiques, le détail et les quatre panneaux |
| [ECR-005](../ecrans/ECR-005-vue-obc.md) — Vue OBC | modifié : boutons sur les trois graphiques et le détail |
| [ECR-006](../ecrans/ECR-006-vue-collaborateur.md) — Vue Collaborateur | modifié : boutons sur les trois graphiques, le détail et les trois panneaux |
| [ECR-007](../ecrans/ECR-007-vue-prestataire.md) — Vue Prestataire | modifié : boutons sur les quatre graphiques et le détail ; pas d'export du croisement |

## Services
| Service | Changement |
|---|---|
| SRV-013 — Exporter un graphique en image (JS) | créé |
| SRV-014 — Exporter un tableau ou un panneau en Excel (JS) | créé |
| SRV-012 — Décoder les données embarquées (JS) | inchangé ; sa version (`nominatif` ou `public`) décide du suffixe `_NOMINATIF`, ses métadonnées (période, date de génération) alimentent la ligne de contexte |

## Interfaces et données
- **Aucune donnée embarquée nouvelle** : les exports n'utilisent que le bloc de données décodé (SRV-012) et les modèles de vue existants.
- **Modèles de vue** : chaque fonction de modèle de vue expose, pour chaque tableau ou panneau exportable, ses lignes et ses colonnes sous une forme indépendante du DOM (niveau, ligne parente, en-têtes, valeurs brutes et valeurs affichées). La forme exacte relève de l'implémentation ; les valeurs exportées doivent être celles que l'écran affiche (CA-19, CA-30).
- **Dépendances de la page** : l'horloge injectable (`dependances.horloge`) fournit aussi la date du jour ; `navigator.clipboard`, `ClipboardItem`, `URL.createObjectURL` et `document.createElement('canvas')` sont remplacés par des doubles dans les tests (`node --test`, [ADR-0005](../decisions/0005-test-de-l-affichage-par-faux-dom.md)).
- **Relecture du classeur** : un test pytest relit avec openpyxl un `.xlsx` produit par le code JS sur un jeu synthétique, sur le modèle du fichier de référence croisée de [SPEC-0003](0003-squelette-du-site-et-livrables-html.md), section 9 (CA-27, CA-28).
- **Taille** : de l'ordre de 10 Ko de code ajouté à `affichage.js` ([ADR-0007](../decisions/0007-exports.md)) ; aucune bibliothèque.

## Impacts
- **Sécurité** :
  - **M-22** : traité pour les exports du navigateur par les cellules `inlineStr` et l'absence de toute formule (CA-28). **Risque résiduel accepté** (décision n° 14) : un libellé `=…`, resté texte dans le fichier, redevient une formule si un destinataire édite la cellule ou réenregistre le classeur en CSV puis le rouvre ; les libellés sont gardés intacts, sans apostrophe.
  - **M-18** : étendu aux fichiers exportés (CA-32, CA-33) et à l'image de la page nominative, qui porte la mention « NOMINATIF — usage interne » dessinée dans l'image (CA-45, décision n° 9). Limite inchangée : la mesure prévient l'erreur de manipulation, pas un envoi délibéré ; la mention peut être recadrée. Un fichier exporté de la page nominative peut contenir des noms (niveau Collaborateur, Vue Collaborateur, Vue Prestataire).
  - **M-30 (b)** (décision n° 12) : le nom du collaborateur choisi reste dans le nom des fichiers exportés depuis la Vue Collaborateur, avec le suffixe `_NOMINATIF` (CA-46), cohérent avec E6 d'[ADR-0007](../decisions/0007-exports.md) (la Vue Prestataire n'a pas de personne choisie) ; il apparaît donc dans les pièces jointes, l'historique des téléchargements et les listages de dossier. Libellés de filtre vides après normalisation omis (CA-43).
  - **M-31** (décision n° 10) : « Copier » est gardé dans la page nominative. **Risque accepté** : l'image copiée reste dans l'historique du presse-papiers du poste et peut partir vers les autres appareils de l'utilisateur si la synchronisation du presse-papiers est activée ; toute application ouverte peut la lire ; la page ne peut pas l'en soustraire. La page n'écrit que dans le presse-papiers, sans jamais le lire (CA-44).
  - **M-29** (décision n° 11) : **risque accepté** : aucun export du navigateur n'est journalisé ; la ligne de contexte de l'Excel donne la provenance (quelle génération), pas l'auteur de l'export.
  - **M-32** (décision n° 13) : la protection des agents est étendue aux fichiers exportés, hors de cette spec (configuration du cadre) : règles `deny` `*_NOMINATIF.*` et `*.pptx`, motif du hook `protect-donnees.sh`, `*_NOMINATIF.*` dans `.gitignore`.
  - **M-15** : la page publique n'exporte que ce qu'elle contient (CA-4, CA-21, CA-34).
  - **M-16** : aucun texte inséré comme du HTML (CA-39) ; la politique de sécurité de contenu ne change pas (CA-40).
  - **M-19** : l'Excel porte la période et la date de génération de la page d'origine (CA-41) ; l'image n'en porte aucune.
- **Vérifications manuelles à la première livraison** ([ADR-0007](../decisions/0007-exports.md), « À surveiller ») : `toBlob`, lien `download` et `navigator.clipboard.write` en `file://` sous la politique de sécurité de contenu, sur le navigateur cible ; ouverture sans réparation du `.xlsx` dans Excel et LibreOffice.
- **Écarts avec l'ancien outil**, acceptés par l'utilisateur le 2026-11-19 : SheetJS remplacé par un écrivain maison ; contenu lu dans les modèles de vue et non dans le DOM ; image en thème clair forcé (l'ancien gardait le fond sombre) ; suffixe `_NOMINATIF`, première ligne nominative et ligne de contexte (nouveaux) ; Nouveautés exporté au premier niveau alors qu'il se déplie désormais à l'écran ; « Détail par pôle OGUR » de l'ancienne Vue Collaborateur n'existe plus ([SPEC-0008](0008-vue-collaborateur.md)).

## Questions ouvertes
Aucune.

## Historique des révisions
| Date | Changement |
|---|---|
| 2026-11-24 | Titre du camembert de la Vue CDV aligné sur [SPEC-0005](0005-vue-cdv.md) (« Répartition des JH entre les CDV numérotées ») ; les noms de fichiers exportés en dérivent (section 5), de même que le libellé normalisé `cdv-numerotees` du filtre Regroupements. Aucun critère reformulé. |
| 2026-11-23 | Révision groupée : CA-46 limité à la Vue Collaborateur (la Vue Prestataire n'a pas de prestataire choisi), section 5 et Impacts alignés ; copie dont l'image ne peut être produite : « L'export a échoué. » (CA-47) ; nom de fichier tronqué à 100 caractères puis privé d'un `-` ou `_` final, `export` si vide (CA-36) ; nom de feuille : caractères interdits retirés puis troncature à 31 (CA-31) ; colonnes sans en-tête non exportées (CA-48) ; libellé d'un bloc de la Vue CDV = `parent` affiché (CA-49) ; image redessinée aux couleurs du thème clair (CA-50) ; mot `NOMINATIF` construit à l'exécution, décision n° 18 (CA-51) ; boutons de la projection OBC masqués en mois isolé (CA-52) ; liste `adr` du front matter sur une ligne. |
