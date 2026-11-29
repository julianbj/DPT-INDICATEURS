# 0007 — Exports : image et Excel dans le navigateur sans bibliothèque, PowerPoint et export individuel en Python

- Statut : accepté
- Date : 2026-11-17

## Contexte
[ADR-0002](0002-refonte-table-de-faits-python-et-site-statique.md) a différé deux décisions : **où produire le PowerPoint mensuel et les exports Excel** (point 1), et **où produire l'export individuel par collaborateur**, avec son anti-fuite (point 2). [SPEC-0003](../specs/0003-squelette-du-site-et-livrables-html.md), [SPEC-0004](../specs/0004-vue-departement.md) et [SPEC-0005](../specs/0005-vue-cdv.md) excluent les exports de leur périmètre en renvoyant à cette décision. Le présent ADR la tranche pour les quatre exports de l'ancien outil (`CLAUDE-OLD.md`) :

1. **Image d'un graphique** : télécharger en PNG, ou copier dans le presse-papiers pour un collage dans PowerPoint ou Word.
2. **Excel** : un tableau « Détail » au niveau visible (état déplié ou replié à l'écran, filtres actifs), ou la liste complète d'un KPI cliquable.
3. **Présentation PowerPoint du mois** : 5 diapositives (titre, CDV et focus CDV 8, groupes d'activité, projets, consommé par OBC), périmètre département entier, un mois au choix, isolé ou en cumul ; notes d'analyse automatiques dans le volet Notes (comparaison au mois précédent et à la moyenne depuis janvier, seuils de 20 %, 5 % et 3 %, vigilance sur le dernier mois).
4. **Export individuel** : un fichier HTML autonome par collaborateur (« Mes indicateurs », « Mon équipe », « Notre département »), un seul ou tous dans une archive `.zip` ; prestataires exclus ; contrôle qu'aucun autre nom que celui du titulaire n'y figure.

### Faits du dépôt
- **Livrable** : un fichier HTML unique et autonome par version, ouvert en `file://`, hors ligne ([ADR-0003](0003-livrable-fichier-html-unique.md)). Bibliothèques intégrées aujourd'hui : Chart.js 4.6.1 (210 Ko) et chartjs-plugin-datalabels 2.2.0 (13 Ko), avec empreintes SHA-256 contrôlées à chaque assemblage (`src/indicateurs/site/vendor/versions.toml`, M-20).
- **Politique de sécurité de contenu** ([SPEC-0003](../specs/0003-squelette-du-site-et-livrables-html.md), section 6) : `default-src 'none'`, `script-src` limité aux empreintes des scripts intégrés, sans `'unsafe-eval'`, `img-src data:`, sans `connect-src`, `style-src` conditionnel (M-25, constat `insere_styles` consigné par bibliothèque).
- **Règles métier en Python seulement** ; le JS filtre, regroupe et somme sans rien décider ([ADR-0002](0002-refonte-table-de-faits-python-et-site-statique.md)). Une agrégation Python existe déjà pour la non-régression croisée (`src/indicateurs/reference.py`, `agreger`).
- **Affichage** : fonctions pures de modèle de vue (lignes, ordre, état déplié), puis fine couche DOM ; tests sous `node --test` sans dépendance npm, faux DOM écrit à la main, Chart.js remplacé par un double ([ADR-0005](0005-test-de-l-affichage-par-faux-dom.md)).
- **Version publique** : table agrégée, petits pôles regroupés, mois sous `k` non publiés ; scan anti-fuite bloquant, par zones, avec une liste d'exceptions hors dépôt et hors de portée des agents ; tout ou rien à l'écriture ([ADR-0004](0004-version-publique-agregee.md), [ADR-0006](0006-mois-non-publies-et-portee-du-scan.md), M-15, M-17, M-23, M-24).
- **M-22** ([modèle de menaces](../securite/menaces.md), renvoyé à la spec des exports) : un libellé qui commence par `=`, `+`, `-` ou `@` devient une formule dans un export Excel ou CSV.
- **Dépendances** : `openpyxl` seule en exécution ; Node.js est un outil de test uniquement ; toute nouvelle dépendance demande l'accord explicite de l'utilisateur, une brique structurante un ADR (`CLAUDE.md`).
- **Ancienne architecture** (`CLAUDE-OLD.md`) : tout dans le navigateur. PptxGenJS (477 Ko) et SheetJS (882 Ko) vendorisés ; PPT construit sur des canvas hors écran avec un thème clair forcé ; export individuel par un rendu dédié et ses ressources (~275 Ko) embarqués dans la page nominative, avec un **portage JS du scan anti-fuite** ; archive `.zip` écrite à la main (STORE, CRC32). Le bouton PNG de l'ancien outil gardait le fond sombre en thème sombre (limite connue).
- **Aucun référentiel d'exigences** importé (`docs/enf/essentiel.md`) : aucune exigence à confronter.

### Hypothèses (non établies par le dépôt)
- **H1 — à confirmer** : les postes sont sous Windows, avec Edge ou Chrome à jour (décision différée n° 3 d'[ADR-0002](0002-refonte-table-de-faits-python-et-site-statique.md), toujours ouverte ; l'utilisateur ne l'a pas confirmée). La copie d'image repose sur l'API `navigator.clipboard.write` avec `ClipboardItem` ; Chromium traite `file://` comme un contexte sécurisé, ce qu'il faut vérifier sur le poste cible. **Conséquence** : si la plateforme diffère (Firefox, Safari, poste verrouillé), la copie dans le presse-papiers peut être indisponible ; le repli est le téléchargement du PNG, toujours proposé.
- **H2** : le PowerPoint est préparé par l'analyste, celui qui lance la génération. Les destinataires de la page publique n'ont pas besoin de produire la présentation eux-mêmes. Retenue par le choix de l'option C (E1).
- **H3** : les destinataires de la page publique copient ou téléchargent des graphiques, et parfois un tableau, depuis la page, sans Python. Retenue par l'utilisateur (E7).
- **H4** : la présentation est projetée ou diffusée au-delà des lecteurs internes ; son contenu respecte donc la frontière publique. Retenue par l'utilisateur (E3).

### Décisions de l'utilisateur (2026-11-17)
- **E1** : option C (mixte).
- **E2** : `python-pptx` accepté, avec ses dépendances transitives `lxml`, `Pillow`, `XlsxWriter` et `typing_extensions`. Vérifié le 2026-11-17 : sous Python 3.15.2, `python-pptx` 1.0.2, `Pillow` 13.0.0 et `lxml` s'installent et s'importent (installation isolée, hors projet). La variante sans dépendance reste le repli.
- **E3** : présentation construite sur les données publiques et passée au scan anti-fuite : elle est diffusable.
- **E4** : commande séparée `mise run presentation`, paramétrée par le mois et le mode (isolé ou cumul).
- **E5** : export individuel, bloc « Mon équipe » : seuil `k` = 3 collaborateurs appliqué, comme pour la version publique.
- **E6** : fichiers individuels nommés avec le nom du collaborateur.
- **E7** : exports image et Excel disponibles aussi dans la page publique, sur ses données agrégées.
- **E8** : plateforme non confirmée ; H1 reste une hypothèse à confirmer.

## Options envisagées

Critères : dépendances nouvelles, CSP et poids des pages, testabilité (pytest, `node --test` sans npm), sécurité (scan anti-fuite des fichiers exportés, frontière public/nominatif, M-22), fidélité au rendu du site, usage réel.

### Option A — Tout dans le navigateur (PptxGenJS et SheetJS vendorisés)
Reprise de l'ancienne architecture : boutons dans la page, génération à la demande depuis les canvas Chart.js et les données embarquées.

- **Dépendances** : PptxGenJS et SheetJS vendorisés, aux mêmes conditions que Chart.js (M-20 : version épinglée, publiée depuis 14 jours, empreinte). SheetJS n'est plus publié sur npm : le paquet `xlsx` du registre est figé à une ancienne version porteuse de vulnérabilités connues ; il faut prendre la distribution de l'éditeur (M-20 le note déjà).
- **CSP et poids** : +1,36 Mo de bibliothèques **par page**, soit six fois le code vendorisé actuel, dans les deux versions. Les deux bibliothèques doivent passer le constat `insere_styles` (M-25) et un constat nouveau : aucun `eval` ni `new Function` sur le chemin utilisé, faute de quoi `script-src` sans `'unsafe-eval'` les bloque. Ce constat n'est pas fait.
- **Testabilité** : faible pour ce qui compte. Sous `node --test`, Chart.js est un double ([ADR-0005](0005-test-de-l-affichage-par-faux-dom.md)) : aucune image de graphique à mettre dans les diapositives. On peut tester le texte des notes comme fonctions pures et relire le `.pptx` produit (module `zlib` de Node), mais pas les diapositives réelles.
- **Sécurité** : un export tiré de la page publique n'utilise que des données déjà scannées ; c'est sûr par construction tant que l'export n'ajoute rien. **L'export individuel est le point faible** : il faut embarquer dans la page nominative le rendu de toutes les pages individuelles et **porter en JS le scan anti-fuite**, dont les règles sont désormais riches (zones, caractères `Cf`, valeurs décodées, trigrammes). La liste d'exceptions, hors dépôt et hors de portée des agents (M-23), devrait alors être embarquée dans la page nominative, ou le scan JS s'en passer et diverger de celui de Python. M-22 : SheetJS écrit une chaîne commençant par `=` comme une chaîne quand on fixe le type de cellule, mais c'est à vérifier sur la version retenue.
- **Règles métier** : les notes d'analyse (seuils de 20 %, 5 % et 3 %, « Non classé », dernier mois en cours) sont des règles d'analyse écrites en JS, contraire au principe d'[ADR-0002](0002-refonte-table-de-faits-python-et-site-statique.md).
- **Fidélité** : maximale pour les graphiques du PPT (mêmes canvas, mêmes couleurs) ; mais images figées, non modifiables dans PowerPoint.
- **Usage** : tout est disponible partout, sans Python, y compris la présentation depuis la page publique.

### Option B — Tout en Python, à la génération (python-pptx, openpyxl)
La génération écrit, à côté des pages, la présentation, des classeurs Excel et les exports individuels dans `sortie/`.

- **Dépendances** : python-pptx (et ses dépendances : lxml, Pillow, XlsxWriter, typing_extensions) ; openpyxl en écriture (déjà présent). Pour les **images** de graphiques : matplotlib (lourd : numpy, Pillow, fonttools, kiwisolver, contourpy…), ou un rendu SVG écrit à la main, qu'Office n'accepte qu'accompagné d'un PNG de repli.
- **CSP et poids** : pages inchangées.
- **Testabilité** : bonne, tout se relit avec pytest (openpyxl, python-pptx).
- **Sécurité** : le scan Python existant s'applique à chaque fichier, tout ou rien. M-22 : **openpyxl transforme toute chaîne commençant par `=` en formule** ; il faut neutraliser explicitement.
- **Usage : ne répond pas au besoin.** Un destinataire de la page publique ne peut pas copier un graphique depuis la page : il faudrait des PNG précalculés pour chaque graphique et chaque combinaison de filtres, exactement l'explosion combinatoire qu'[ADR-0002](0002-refonte-table-de-faits-python-et-site-statique.md) a écartée. Même limite pour l'Excel d'un tableau « Détail » au niveau visible et aux filtres actifs : Python ne connaît pas l'état de l'écran. **Écartée.**

### Option C — Mixte : image et Excel dans le navigateur sans bibliothèque ; PowerPoint et export individuel en Python (retenue)
Ce qui dépend de l'écran (graphique affiché, filtres actifs, état déplié) se fait dans la page ; ce qui est un livrable de l'analyste (présentation du mois, fichiers individuels) se fait à la génération, avec les contrôles de la génération.

- **Image (navigateur, sans bibliothèque).** Le canvas Chart.js est recopié sur un canvas hors écran à fond blanc opaque et en résolution doublée, puis exporté par `canvas.toBlob` ; téléchargement par un lien `download` créé à la volée, copie par `navigator.clipboard.write` et `ClipboardItem` (`image/png`). Le thème clair est forcé pour l'image, ce qui corrige la limite de l'ancien bouton. Aucune directive CSP à ajouter : ni téléchargement ni presse-papiers ne passent par `img-src` ou `connect-src` (à confirmer sur le navigateur cible, H1).
- **Excel (navigateur, sans bibliothèque).** Trois formats possibles :
  - **CSV** : le plus court, mais séparateur et décimales dépendent des réglages régionaux d'Excel, pas de types, et M-22 s'applique pleinement ;
  - **SpreadsheetML 2003** (XML) : Excel l'ouvre avec un avertissement « format et extension ne correspondent pas » s'il porte l'extension `.xls` ; format abandonné ;
  - **`.xlsx` minimal écrit à la main (retenu)** : 5 parties XML (`[Content_Types].xml`, `_rels/.rels`, `xl/workbook.xml`, sa relation, une feuille par bloc) dans une archive zip **sans compression** (STORE, CRC32), comme l'ancien `buildZipStore`. Texte en cellules `inlineStr`, nombres en cellules numériques, aucune formule. Ordre de grandeur : 200 à 300 lignes de JS, environ 10 Ko par page.
  - Le contenu vient des **fonctions de modèle de vue** d'[ADR-0005](0005-test-de-l-affichage-par-faux-dom.md), et non d'une lecture du DOM comme dans l'ancien outil : l'export d'un tableau « Détail » reprend exactement les lignes et l'état déplié calculés pour l'écran ; l'export d'un KPI reprend sa liste complète.
- **PowerPoint (Python).** Une commande distincte de la génération des pages produit `Presentation_Departement_<AAAA-MM>.pptx` dans `sortie/`. Les graphiques sont des **graphiques natifs PowerPoint** (barres empilées, secteurs) construits par python-pptx avec les couleurs de la charte : aucun rendu d'image côté Python, donc ni matplotlib ni navigateur sans interface. Les chiffres viennent de l'agrégation Python qui sert déjà de référence au moteur JS ; les notes d'analyse sont des fonctions Python testées par pytest.
- **Export individuel (Python).** Une commande produit, dans `sortie/individuel/`, un HTML autonome par collaborateur et l'archive de tous (`zipfile` de la bibliothèque standard). Chaque page est assemblée comme les deux pages actuelles : gabarit, CSP par empreintes, bibliothèques vérifiées, bloc de données neutralisé ; elle passe un scan anti-fuite écrit **une seule fois, en Python**, dont la règle (aucun nom autre que celui du titulaire) reprend les fonctions d'`antifuite.py`. La page nominative n'embarque plus ni rendu individuel ni portage du scan.

Critères pour C :
- **Dépendances** : python-pptx et ses dépendances transitives (voir « Dépendances à accepter ») ; rien côté navigateur ni npm.
- **CSP et poids** : CSP inchangée ; quelques dizaines de Ko de code du site par page, aucune bibliothèque nouvelle dans les pages.
- **Testabilité** : image et Excel par `node --test` (modèle de vue, écriture `.xlsx` relue par un petit lecteur STORE dans les tests ; clic et presse-papiers par doubles, comme Chart.js) ; un fichier `.xlsx` synthétique produit par le code JS et relu par openpyxl dans un test pytest, sur le modèle du fichier de référence croisé, vérifie qu'un vrai lecteur l'accepte. PowerPoint et export individuel par pytest, en relisant les fichiers produits.
- **Sécurité** :
  - les exports du navigateur ne produisent que des données déjà présentes dans la page : depuis la page publique, des données déjà scannées ; depuis la page nominative, des fichiers nominatifs, nommés comme tels (voir Décision) ;
  - les fichiers Python passent un scan bloquant, tout ou rien, par le même code que les pages ;
  - M-22 est traité aux deux endroits où il apparaît : cellules `inlineStr` côté navigateur ; données de graphique embarquées par python-pptx, qui les écrit avec XlsxWriter, lequel **convertit par défaut une chaîne commençant par `=` en formule**.
- **Fidélité** : images identiques au site. Graphiques du PPT natifs : mêmes couleurs, mêmes données, mais pas le rendu pixel à pixel de Chart.js ; en contrepartie, l'analyste peut les retoucher dans PowerPoint.
- **Usage** : un destinataire copie un graphique ou exporte un tableau depuis la page, sans rien installer ; l'analyste produit la présentation sur son poste, au moment où il génère les pages. La présentation ne se génère plus depuis la page.

### Variante de C sans python-pptx (repli)
La présentation peut s'écrire avec la bibliothèque standard (`zipfile` et XML écrit à la main, graphiques natifs avec valeurs en cache, sans classeur embarqué). Aucune dépendance, mais quelques centaines de lignes de XML OOXML à maintenir, et un risque de fichier que PowerPoint « répare » à l'ouverture, difficile à détecter sans PowerPoint. python-pptx étant accepté (E2), elle n'est pas retenue ; elle reste le repli si python-pptx devenait inutilisable (abandon, incompatibilité avec une version de Python, vulnérabilité non corrigée d'une dépendance transitive), par un nouvel ADR.

## Décision
**Option C** (E1). Ce qui dépend de l'écran reste dans la page, sans bibliothèque nouvelle ni changement de CSP ; ce qui est un livrable de l'analyste passe par Python, où vivent déjà les règles, l'agrégation de référence et le scan anti-fuite.

### Image d'un graphique (navigateur)
- Deux boutons par graphique, **dans les deux versions** (E7) : télécharger en PNG, copier dans le presse-papiers. Dans la page publique, l'image ne porte que ce que la page affiche, donc des données agrégées.
- Image à fond blanc opaque, thème clair forcé, résolution au moins doublée.
- Nom de fichier : titre du graphique, filtres actifs, date du jour ; suffixe `_NOMINATIF` quand l'image vient de la page nominative (même logique que M-18).
- Copie indisponible (API absente, refus du navigateur, plateforme autre que celle de H1) : message visible, le téléchargement reste possible.

### Excel (navigateur)
- Format `.xlsx` minimal écrit à la main, zip STORE, sans bibliothèque. Ni CSV ni SpreadsheetML.
- Contenu tiré des fonctions de modèle de vue, jamais du DOM : niveau visible pour un tableau « Détail », liste complète pour un KPI.
- Texte toujours en cellule `inlineStr`, jamais de formule (M-22). Cas de test minimal : un libellé `=1+1` relu par openpyxl comme une chaîne.
- Disponible dans les deux versions (E7) ; dans la page publique, sur ses seules données agrégées ; un fichier tiré de la page nominative porte `_NOMINATIF` dans son nom et sur sa première ligne.

### PowerPoint du mois (Python)
- Commande dédiée `mise run presentation`, séparée de `mise run generer` et lancée par l'analyste, avec deux paramètres : le mois (`AAAA-MM`) et le mode (isolé ou cumul) (E4). Un mois non publié est refusé avec un message, sans fichier écrit. Fichier `.pptx` dans `sortie/`, ignoré par git.
- python-pptx (E2).
- Graphiques natifs (python-pptx), couleurs de la charte lues depuis une source unique partagée avec le site (pas de seconde palette écrite à la main).
- Chiffres et notes d'analyse calculés en Python, à partir de la même agrégation que la référence croisée.
- **Données publiques** (E3) : la présentation est construite sur la composition publique (mois non publiés exclus, aucune donnée par personne). Son texte entier (diapositives, notes, données de graphique, propriétés du document) passe le scan anti-fuite de la page publique ; un échec n'écrit aucun fichier. Les propriétés du document (auteur, dernier modificateur) sont fixées par l'outil, jamais héritées du modèle de python-pptx ni du poste.
- M-22 : libellés neutralisés avant de les passer aux données de graphique.

### Export individuel (Python)
- Commande dédiée : un collaborateur (par identifiant) ou tous ; fichiers dans `sortie/individuel/`, archive `.zip` par `zipfile`.
- **Nom de fichier** (E6) : nom du collaborateur, ramené à des caractères sûrs pour un nom de fichier Windows (accents conservés ou translittérés, séparateurs et caractères interdits remplacés) ; deux homonymes se départagent sans révéler d'autre information.
- **Bloc « Mon équipe »** (E5) : seuil `k` = 3 d'[ADR-0004](0004-version-publique-agregee.md). Un pôle de moins de `k` collaborateurs ne voit pas ses agrégats affichés dans le bloc ; le rendu exact (bloc absent, mention neutre ou regroupement) relève de la spec.
- Même assemblage que les pages (gabarit, CSP par empreintes, bibliothèques vérifiées, bloc neutralisé), code d'affichage du site réutilisé : pas de rendu dédié réimplémentant les agrégations.
- Scan anti-fuite Python par fichier : aucun nom, mot de nom, identifiant ni trigramme d'un autre collaborateur. Un fichier en échec n'est pas écrit ; les autres le sont ; le rapport donne le nombre d'échecs, sans nom.
- Le rapport et les messages ne citent ni nom ni nom de fichier individuel (limite L3 : un agent peut lire la sortie de la commande).
- Rien n'en subsiste dans les pages nominative et publique.

## Conséquences
- **Plus simple**
  - Aucune bibliothèque nouvelle dans les pages : CSP, empreintes, constat `insere_styles` et poids inchangés (au lieu de +1,36 Mo par page).
  - Un seul scan anti-fuite, en Python, pour tout ce qui quitte le poste ; plus de portage JS à maintenir en parallèle.
  - Les notes d'analyse et les chiffres du PPT sont des fonctions Python testées par pytest, conformes au principe d'[ADR-0002](0002-refonte-table-de-faits-python-et-site-statique.md).
  - L'export Excel s'appuie sur les modèles de vue déjà testés : pas d'extraction générique du DOM.
- **Plus difficile**
  - Une dépendance Python nouvelle et ses dépendances binaires (lxml, Pillow) à suivre par `mise run audit`. Leur installation sous Python 3.15.2 a été vérifiée le 2026-11-17 hors projet (E2) ; elle reste à confirmer par `uv add` dans le projet.
  - Un écrivain `.xlsx` à maintenir dans le code du site, couvert par la revue de diff comme le reste de ce code (résidu d'[ADR-0006](0006-mois-non-publies-et-portee-du-scan.md)).
  - La présentation ne se génère plus depuis la page : il faut le poste de l'analyste et Python. Choisir un autre mois demande de relancer la commande.
  - Les graphiques du PPT ne sont pas des copies pixel à pixel du site ; une divergence de couleurs est évitée seulement si la palette a une source unique.
  - Le code d'affichage doit savoir rendre une page « individuelle » : troisième version des données embarquées, à côté de `nominatif` et `public`.
  - Le bloc « Mon équipe » applique le seuil `k` (E5) : un collaborateur d'un petit pôle n'y voit pas les agrégats de son pôle, contrairement à l'ancien outil.
- **Contrôles imposés aux fichiers produits**
  - **M-22** : dans tout fichier Office produit (`.xlsx` du navigateur, données de graphique du `.pptx` écrites par XlsxWriter), un libellé qui commence par `=`, `+`, `-` ou `@` est neutralisé : écrit comme texte, jamais comme formule. Un test par chemin d'écriture, sur un libellé de chaque préfixe, relu par openpyxl ou python-pptx.
  - **Scan anti-fuite** de la présentation (règles de la page publique, sur tout son texte, données de graphique et propriétés du document comprises) et de chaque export individuel (aucun nom, mot de nom, identifiant ni trigramme d'un autre collaborateur que le titulaire) ; échec bloquant, aucun fichier en échec écrit.
  - **Suffixe `_NOMINATIF`** dans le nom de tout fichier exporté depuis la page nominative (image et Excel), et sur la première ligne de l'Excel ; absent des exports de la page publique.
  - **Propriétés du document** (auteur, dernier modificateur, titre, dates) du `.pptx`, et du `.xlsx` s'il en porte, fixées par l'outil : jamais héritées du modèle de python-pptx, du poste ni du compte de l'analyste.
- **À surveiller**
  - Le fonctionnement de `toBlob`, du lien `download` et de `navigator.clipboard.write` en `file://` sous la CSP, sur le navigateur cible : à vérifier à la main à la première livraison, comme le prévoit [ADR-0005](0005-test-de-l-affichage-par-faux-dom.md) pour le rendu. La plateforme (H1) n'étant pas confirmée, la copie d'image peut s'avérer indisponible ; le téléchargement en est le repli.
  - Les noms de fichiers individuels contiennent le nom du titulaire (E6) : ils ne doivent apparaître ni dans le rapport de la commande ni dans les messages (limite L3).
  - L'ouverture sans réparation du `.xlsx` STORE dans Excel et LibreOffice : vérification manuelle, en plus de la relecture openpyxl.
  - Le poids et le nombre de fichiers de `sortie/individuel/` (un HTML d'environ 300 Ko et plus par personne).
- **Réversibilité** : bonne. L'image et l'Excel ne dépendent d'aucune bibliothèque ; si le `.xlsx` écrit à la main s'avère fragile, SheetJS reste possible par un nouvel ADR, sans toucher au reste. La présentation peut passer de python-pptx à la variante sans dépendance sans changer son contenu.
- **Suites, si l'ADR est accepté**
  - Specs à écrire (agent `spec-writer`) : exports d'image et Excel (critères M-22, nommage `_NOMINATIF`, contenu depuis le modèle de vue, disponibilité dans la page publique), présentation du mois (commande `mise run presentation`, mois et mode, données publiques, scan, propriétés du document), export individuel (seuil `k` sur « Mon équipe », nom de fichier, scan) ; fiches des écrans qui portent des graphiques ou des tableaux pour les boutons.
  - Modèle de menaces (agent `security-reviewer`) : M-22 précisé (XlsxWriter, `inlineStr`) ; menaces nouvelles de l'export individuel et de la présentation (frontière publique, propriétés du document, nom du titulaire dans le nom de fichier).
  - Tâche `presentation` à ajouter à `mise.toml` avec le code qui la porte.
  - Vue Conteneurs : la présentation et les exports individuels s'y ajoutent avec le code qui les produit.

## Dépendances acceptées (E2)
| Dépendance | Rôle | Remarque |
|---|---|---|
| `python-pptx` | Écriture de la présentation, graphiques natifs | Exécution ; 1.0.2 vérifiée sous Python 3.15.2 le 2026-11-17 ; typage inclus à vérifier (sinon stubs ou justification mypy) |
| `lxml`, `Pillow`, `XlsxWriter`, `typing_extensions` | Dépendances transitives de python-pptx | Binaires pour lxml et Pillow (Pillow 13.0.0 vérifiée) ; aucune n'est appelée directement par le code du projet |

Aucune autre : ni bibliothèque vendorisée dans les pages, ni paquet npm.

## Questions ouvertes
Les questions 1 à 7 de la version précédente sont tranchées (E1 à E7). Reste :

1. **Plateforme cible (H1, E8)** : hypothèse « postes Windows, Edge ou Chrome à jour », **à confirmer** (décision différée n° 3 d'[ADR-0002](0002-refonte-table-de-faits-python-et-site-statique.md)). Si elle ne tient pas, la copie d'image dans le presse-papiers peut être indisponible ; le téléchargement du PNG reste le repli, sans changer le reste de la décision.
