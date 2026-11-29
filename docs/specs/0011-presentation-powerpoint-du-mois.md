---
id: SPEC-0011
titre: Présentation PowerPoint du mois
statut: implémentée
date: 2026-11-19
adr:
  - ADR-0007
  - ADR-0004
  - ADR-0006
capacite: restitution-des-indicateurs
---

## Problème
Chaque mois, l'analyste présente les indicateurs du département dans un PowerPoint. L'ancien outil le générait dans le navigateur (`CLAUDE-OLD.md`, section « Générer la présentation PowerPoint du mois ») : PptxGenJS vendorisé (477 Ko par page), graphiques capturés en images sur des canvas hors écran, notes d'analyse écrites en JS, sur les données de la page ouverte, nominative comprise. Le nouvel outil n'a plus de présentation.

[ADR-0007](../decisions/0007-exports.md) (accepté) décide que la présentation devient un **livrable de l'analyste, produit en Python** par une commande séparée `mise run presentation`, avec python-pptx et des graphiques natifs, sur les **données publiques**, et contrôlé par le scan anti-fuite : elle est diffusable (E2 à E4, H2, H4).

## Objectifs
- Une commande produit, pour un mois publié et un mode (mois isolé ou cumul depuis janvier), une présentation de 5 diapositives aux graphiques natifs, modifiables dans PowerPoint.
- Ses chiffres sont ceux que la page publique affiche pour la même sélection.
- Les diapositives de données portent une note d'analyse automatique dans le volet Notes, que l'analyste complète.
- Le fichier ne contient rien de nominatif, ni dans ses diapositives, ni dans ses notes, ni dans les données de ses graphiques, ni dans ses propriétés ; il n'est écrit que si le scan anti-fuite passe.

## Hors périmètre
- **Exports image et Excel** du navigateur : [SPEC-0010](0010-exports-image-et-excel-dans-le-navigateur.md).
- **Export individuel** : spec suivante (SPEC-0012).
- **Diapositives de comparaison trimestrielle** (diapositives 6 à 9 de l'ancien code, ajoutées le 2026-10-15 mais absentes de `CLAUDE-OLD.md`) : non reprises ; la présentation a 5 diapositives (décision de l'utilisateur du 2026-11-19).
- **Génération depuis la page** : abandonnée ([ADR-0007](../decisions/0007-exports.md)) ; plus de bouton « Générer la présentation du mois ».
- **Filtres** : périmètre toujours département entier, tous pôles, comme l'ancien outil ; ni CDV, ni pôle.
- **Logo** : absent de l'ancien dépôt ; la présentation n'en a pas, et les titres occupent toute la largeur. Un logo fourni plus tard fera l'objet d'une évolution.
- **Empreintes des sources** dans le fichier : la date de génération et la période suffisent ; l'empreinte du fichier écrit est donnée par le rapport.
- **Déterminisme octet pour octet** : non exigé (python-pptx date les entrées de l'archive) ; la traçabilité passe par l'empreinte du rapport.

## Comportement attendu

### 1. Commande
- **Tâche** : `mise run presentation`, distincte de `mise run generer` ([ADR-0007](../decisions/0007-exports.md), E4). Elle lit les mêmes sources et la même table des bascules que `generer` (`--racine .`, `--bascules config/bascules_pole.toml`), ainsi que la liste d'exceptions du scan (`config/exceptions_antifuite.toml`, [SPEC-0003](0003-squelette-du-site-et-livrables-html.md), section 7).
- **Paramètres** :
  - `--mois AAAA-MM` : le mois présenté. Absent, c'est le **dernier mois publié** (comme l'ancien sélecteur, qui proposait par défaut le dernier mois des données) ;
  - `--cumul` : mode cumul ; absent, mode mois isolé.
  - Exemple : `mise run presentation -- --mois 2026-09 --cumul`.
- **Chaîne de traitement**, dans cet ordre : contrôle de la forme de `--mois` (« Mois invalide »), contrôle des sources (SRV-005), table de faits et indicateurs (SRV-002, SRV-004), liste d'exceptions du scan, composition publique et ses contrôles bloquants (SRV-006 : égalité des totaux, cohérence des indicateurs publics), contrôle d'absence des mois non publiés (SRV-017, section 6), **puis seulement** choix du mois présenté (refus d'un mois absent ou non publié, ci-dessous), contenu de la présentation (SRV-015), écriture du `.pptx` en mémoire, parties autorisées et scan anti-fuite (SRV-016), puis écriture du fichier (SRV-017). Une erreur à n'importe quelle étape arrête la commande avec un code non nul, sans écrire de fichier.
- **Messages d'erreur** : chaque erreur est écrite sur la sortie d'erreur en une ligne « Erreur : <message> », code de sortie 1.
  - **Conclusion unique** (décision du 2026-11-24) : tout message d'arrêt de la commande se termine par « Aucune présentation n'est écrite. », quelle que soit l'étape : mois, contrôle des sources, liste d'exceptions, composition publique et ses contrôles, contrôle d'absence, contenu, charte graphique, contrôles du fichier (scan, parties autorisées, relations), écriture. Aucun message ne se termine plus par « présentation non générée. », « Présentation non générée. » ni « Aucun fichier n'est écrit. » ; un conseil éventuel (celui du scan, par exemple) se place avant la conclusion.
  - **Messages repris de `generer`** (contrôle des sources, liste d'exceptions, composition publique et ses contrôles) : **texte de `generer`, à la conclusion près**. Là où `generer` conclut par « Aucune page n'est écrite. » (contrôle d'égalité des totaux, liste d'exceptions), cette conclusion est remplacée par « Aucune présentation n'est écrite. » ; là où `generer` n'a pas de conclusion (contrôle des sources, cohérence des indicateurs), le texte de `generer` est suivi d'une espace et de « Aucune présentation n'est écrite. ». Le reste du message est identique.
  - Les erreurs propres à la présentation (mois, contrôle d'absence, contrôles du fichier, écriture) ont leur propre texte, donné dans cette spec.
- **Refus du mois** (aucun fichier écrit, code non nul) :
  - mois mal formé : « Mois invalide : attendu AAAA-MM. Aucune présentation n'est écrite. » ;
  - mois absent de la table de faits : « Aucune donnée pour Septembre 2026. Aucune présentation n'est écrite. » ;
  - mois présent mais **non publié** ([ADR-0006](../decisions/0006-mois-non-publies-et-portee-du-scan.md)) : « Septembre 2026 n'est pas publié dans la version publique. Aucune présentation n'est écrite. » ;
  - aucun mois publié, sans `--mois` : « Aucun mois publié. Aucune présentation n'est écrite. »
- **Option `--sortie`** : réservée aux tests, comme pour `generer` (M-26) ; absente de la tâche.
- **Rapport** : mois, mode, chemin, taille en octets et empreinte SHA-256 du fichier écrit ; nombre d'entrées, empreinte du fichier d'exceptions et nombre de correspondances neutralisées, comptées comme pour la page publique ([SPEC-0003](0003-squelette-du-site-et-livrables-html.md), section 7). Le rapport ne cite aucun nom, identifiant ni mot de la liste d'exceptions.

### 2. Données et période
- **Données publiques** (E3) : tous les chiffres et toutes les notes sont calculés sur la table publique et les indicateurs publics (SRV-006), jamais sur la table nominative. Les mois non publiés n'y figurent pas.
- **Période présentée** :
  - mois isolé : le mois `M` ;
  - cumul : les mois **publiés** de janvier de l'année de `M` jusqu'à `M` inclus. Un mois non publié de cet intervalle n'est compté dans aucun chiffre ; la diapositive de titre le mentionne (section 3).
- **Mêmes règles que les vues** : chaque chiffre suit la règle de la vue qui l'affiche dans le site, appliquée à la période présentée et à tous les pôles :
  - CDV et Focus CDV 8 : Vue CDV ([SPEC-0005](0005-vue-cdv.md)), périmètre « Ensemble des activités », regroupements « CDV numérotées » (lignes de `cdv` non vide, CDV 10 comprise) ;
  - groupes d'activité : Vue Département ([SPEC-0004](0004-vue-departement.md)), répartition par groupe ;
  - projets : Vue Projet ([SPEC-0006](0006-vue-projet.md)), tuiles et répartitions avec « Toutes les CDV » ; un projet compte dans chaque classification de ses lignes de la période (section 5 de [SPEC-0006](0006-vue-projet.md)), et un projet dont des lignes ont une classification vide compte dans « Non classé » ;
  - OBC : Vue OBC ([SPEC-0007](0007-vue-obc.md)), postes de l'année de `M` ; prévision au rythme = budget × `n` / 12 en cumul, où `n` est le numéro du mois `M`, et budget / 12 en mois isolé ; écart = consommé − prévision.
- **Alertes projet** (`sans saisie`, `inactif`) : celles des lignes projet publiques, calculées par rapport au dernier mois publié, indépendamment du mois présenté, comme les tuiles de la Vue Projet et l'ancien outil.
- **Calcul en Python** : chiffres et notes sont des fonctions Python testées par pytest, appuyées sur la même agrégation que la référence croisée ([SPEC-0003](0003-squelette-du-site-et-livrables-html.md), section 9). Aucune règle de classement n'est réécrite : les colonnes calculées par la génération (`parent`, `cdv`, `groupe_activite`, `socle`, `classification`, `poste_obc`, `categorie`) sont lues telles quelles.

### 3. Diapositives
Format 16:9 (13,333 × 7,5 pouces), comme l'ancien outil. Cinq diapositives, dans cet ordre ; `<période>` vaut « Septembre 2026 » en mois isolé, « Septembre 2026 — cumul depuis janvier » en cumul.

1. **Titre** :
   - « Indicateurs Département d'Architecture » ;
   - `<période>` ;
   - en cumul, si un mois de l'intervalle n'est pas publié : « Mois non publiés : Juillet 2026 » (format de la coquille du site) ;
   - trois chiffres clés : « Total JH (département) », « Projets suivis » (projets distincts), « Alertes projet (sans saisie + inactif) » ;
   - « Généré le JJ/MM/AAAA à HH:MM », lu sur l'horloge injectable.
2. **« Répartition des charges par CDV — <période> »** :
   - graphique natif en barres horizontales empilées, séries « JH interne » et « JH AT », une catégorie par Parent de CDV de total non nul, libellée « CDV <n> », dans l'ordre `ordre_parent` (graphique « JH par CDV » de la Vue CDV) ;
   - à côté, le Focus CDV 8 : une barre empilée, séries « Socles » et « Autres activités », légendée « Focus CDV 8 — socles vs autres activités ».
3. **« Répartition des charges par activités — <période> »** :
   - chiffres clés : « Total JH réparti », « Groupe dominant », « Groupes actifs » ;
   - graphique natif en secteurs, une part par groupe d'activité de total non nul, dans l'ordre de la table des groupes, « Non classé » en dernier ;
   - tableau « Groupe d'activité », « JH », « Part » ;
   - ligne « Lecture : « <groupe> » concentre X % de la charge (Y JH) sur N groupe(s) actif(s). »
4. **« Indicateurs sur les projets — <période> »** :
   - chiffres clés : « Projets distincts », « Consommé (JH) », « Études distinctes », « Activités projets terminés (JH) », « Inactif > 3 mois » ; « Projets distincts » (anciennement « Projets actifs », renommé le 2026-11-24) a l'intitulé et la définition de la tuile « Projets distincts » de la Vue Projet : nombre de `cle_projet` distinctes des lignes de catégorie `Projets` de la période, **lignes à 0 JH comprises** ; le mot « actif » (consommé non nul) ne s'emploie plus que dans la note Projets (section 5) ;
   - deux graphiques natifs en secteurs, « Répartition du nombre de projets » et « Répartition du consommé (JH) », parts « Hors Socle », « PRARCH » et « Non classé », selon les règles de la section 2 ; la part « Non classé » est absente quand elle est nulle ;
   - ligne « Lecture : N ligne(s) inactive(s) depuis 3 mois+ (toutes périodes confondues). »
5. **« État du consommé par code OBC — <période> »** :
   - chiffres clés : « Consommé (objets suivis) », « Budget annuel validé », « Écart vs prévision », « Projets hors socle (JH) » ;
   - graphique natif en barres horizontales groupées, séries « Consommé » et « Prévision au rythme », une catégorie par poste budgété puis « Projets hors socle » (sans prévision) ;
   - tableau « Objet de coût », « Consommé », « Budget », « Écart », comme le détail de la Vue OBC : les postes budgétés et les postes non budgétés de consommé non nul (objet de coût absent du budget, « Non renseigné » pour un objet de coût vide), triés par consommé décroissant puis, à consommé égal, par libellé, comme la Vue OBC ([SPEC-0007](0007-vue-obc.md), section 6), qu'ils soient budgétés ou non (CA-53), avec « — » en Budget et Écart pour un poste non budgété ; puis une ligne d'intitulé « Projets hors socle » et la ligne du poste hors socle, avec « — » en Budget et Écart ;
   - le graphique, lui, ne porte que les postes budgétés et « Projets hors socle », jamais un poste non budgété ;
   - le budget OBC ne porte pas d'année ([SPEC-0001](0001-lecture-des-sources-et-table-de-faits.md), section 5) : le budget lu est celui de l'année de `M`, quel que soit `M` ; sans aucun poste au budget, « Budget annuel validé » et « Écart vs prévision » valent « — » ;
   - ligne « Lecture : écart de +X JH vs la prévision au rythme (Y JH), hors Z JH de projets hors socle sans budget dédié. »

**Pied de page** des diapositives 2 à 5 : « Source : export Sciforma · <période> · Généré le JJ/MM/AAAA à HH:MM » et « n / 5 ». L'ancien outil l'omettait sur la diapositive 2 ; il est ici sur les quatre.

**Formats** : nombres à la française de [SPEC-0003](0003-squelette-du-site-et-livrables-html.md), comme `Intl.NumberFormat('fr-FR')` dans la page : JH à une décimale, espace fine insécable (U+202F) pour les milliers, pourcentages entiers suivis d'une espace insécable et de `%` ; valeur négative précédée du **signe moins typographique** « − » (U+2212), jamais du trait d'union ; jamais « −0,0 ». Écarts précédés de « + » quand leur valeur affichée est positive ou nulle (« +0,0 » pour un écart arrondi à zéro).

### 4. Charte graphique
Reprise de l'ancien outil (« Charte graphique appliquée au PPT »), sur fond blanc :
- titres des diapositives et titre de la diapositive 1 en bleu foncé (`--bleu-fonce`) ;
- chiffres clés sur fonds alternés bleu-gris (`--bleu-gris`) et beige clair (`--beige-clair`) ;
- en-têtes de tableau sur beige clair ; section « Projets hors socle » sur bleu pétrole (`--bleu-petrole`), texte blanc ;
- séries : JH interne bleu moyen, JH AT vert turquoise, Socles orange, Autres activités violet, Hors Socle bleu pétrole, PRARCH jaune, groupes d'activité dans la palette des groupes ([SPEC-0003](0003-squelette-du-site-et-livrables-html.md), section 10), « Non classé » et prévision dans le ton neutre du site ;
- textes neutres (sous-titres, dates, lignes de lecture) en gris, comme l'ancien outil ;
- police Arial ;
- aucune image (ni logo, ni capture de graphique).

**Source unique des couleurs** ([ADR-0007](../decisions/0007-exports.md)) : les couleurs sont lues dans les variables de la charte de la feuille de style du site (`src/indicateurs/site/style.css`) ; aucune seconde palette n'est écrite à la main dans le code Python. La palette des groupes, que la feuille de style dérive par `color-mix(in srgb, <couleur> 85%, black)`, est recalculée en Python avec la même formule que `affichage.js`.

### 5. Notes d'analyse automatiques
Reprise des règles de l'ancien outil (« Notes d'analyse automatiques »), en Python, avec un changement : le dépassement d'un OBC se mesure par rapport à sa **prévision au rythme**, comme l'écart de la Vue OBC, et non plus par rapport à son budget annuel. Chaque diapositive 2 à 5 reçoit une note dans le volet Notes, jamais sur la diapositive ; la diapositive de titre n'en a pas.
- **Structure** : paragraphes séparés par une ligne vide :
  1. constat principal (une phrase, chiffres de la diapositive) ;
  2. détail chiffré (hiérarchie, mouvements, tendance) ;
  3. « Point de vigilance : … ; … . », seulement s'il y en a ;
  4. dernier paragraphe, toujours : « À compléter (contexte métier) : », laissé vide pour l'analyste.
- **Accroche de période** : « sur Septembre 2026 » en mois isolé ; « en cumul depuis janvier jusqu'à Septembre 2026 » en cumul.
- **Perspective temporelle**, toujours sur le **mois `M` seul**, même en cumul :
  - comparaison au mois précédent : le mois calendaire qui précède `M`, seulement s'il est publié et que sa valeur n'est pas nulle ; en janvier, c'est décembre de l'année précédente, s'il est publié (révision du 2026-11-26 : cette comparaison s'écrit même si aucun mois publié ne précède `M` dans son année) ; sinon aucune comparaison au mois précédent. Elle figure dans trois notes : Activités (« Total du département »), CDV (« Total des CDV ») et Projets (nombre de projets actifs, écart en nombre entier) ; le volume de la CDV 8 et le consommé projets ne sont comparés qu'à la moyenne ;
  - comparaison à la moyenne des mois publiés de l'année de `M` strictement antérieurs à `M` (`M` exclu de sa propre moyenne) ;
  - écart écrit « +12,4 JH (+16 %) » ; aucune comparaison quand la référence est absente ou nulle ;
  - mention « premier mois de la période disponible, pas de comparaison possible avec un mois antérieur » (révision du 2026-11-26) : écrite **seulement** quand aucun mois publié de la table de faits, toutes années confondues, n'est antérieur à `M`. Dès qu'un mois publié précède `M` (décembre de l'année précédente pour `M` = janvier compris), la mention n'est pas écrite, même si aucune comparaison n'est possible (référence nulle, mois précédent non publié). Ce silence est voulu (décision du 2026-11-26) : quand le mois précédent n'est pas publié ou vaut 0, qu'aucun mois publié ne précède `M` dans son année, mais qu'un mois publié plus ancien existe (par exemple `M` = `2026-01`, `2025-12` non publié, `2025-11` publié), la note ne contient ni comparaison au mois précédent, ni comparaison à la moyenne, ni la mention, ni aucune autre phrase à ce sujet ;
  - en cumul, le chiffre du mois seul est énoncé (« 218,0 JH sur le seul mois de Septembre ») ; en mois isolé, seul l'écart est donné, le chiffre figurant déjà dans le constat.
- **Seuils** :
  - mouvement notable : écart d'au moins ±20 % du mois seul à la moyenne ;
  - groupes d'activité : seuls les groupes qui pèsent au moins 5 % du total de la période sont examinés ;
  - « Non classé » (groupes d'activité) signalé s'il pèse au moins 3 % du total ;
  - plus petite CDV signalée si elle pèse au plus 5 % du total des CDV.
- **Contenu par diapositive** :
  - **CDV** : CDV dominante et sa part ; les 3 CDV les plus consommatrices et leur concentration ; CDV en mouvement notable ; part des socles dans la CDV 8 et volume de la CDV 8 sur le mois seul face à sa moyenne ;
  - **Activités** : groupe dominant et sa tendance ; groupes en mouvement notable, sinon le deuxième groupe et la mention « aucun mouvement notable (±20 % ou plus vs moyenne) détecté sur les autres groupes significatifs ce mois-ci » ;
  - **Projets** : nombre de projets suivis (le chiffre « Projets distincts » de la diapositive) et consommé (interne, AT) ; dynamique du mois seul (projets actifs face au mois précédent, consommé face à la moyenne), où un **projet actif** est un projet dont le consommé du mois `M` est strictement positif (après arrondi à 4 décimales), mention « (consommé non nul) » à l'appui ; études distinctes et leur tendance ; parts Hors Socle et PRARCH en nombre et en consommé ; projets « Non classé » s'il y en a ; alertes `sans saisie` et `inactif`, et le regroupement qui en concentre le plus, avec la phrase « Cet instantané ne permet pas de dire si la situation s'aggrave ou se résorbe. » ;
  - **OBC** : poste budgété dont le consommé dépasse le plus sa prévision au rythme de la période, avec son consommé, sa prévision, son écart et son consommé en pourcentage de la prévision (« 110 % de la prévision ») ; les autres postes en dépassement, avec leur pourcentage ; ou « Aucun OBC ne dépasse sa prévision au rythme » ; OBC le plus consommateur ; part des projets hors socle ; en point de vigilance, les objets de coût sans budget annuel validé.
- **Dernier mois** : si `M` est le dernier mois publié, chaque note ajoute en point de vigilance que les saisies de ce mois peuvent être encore en cours et que les chiffres sont susceptibles d'évoluer.
- **Aucune personne** : les notes ne parlent que de CDV, groupes, regroupements, projets et objets de coût ; les données publiques n'ont de toute façon ni nom ni identifiant.
- **Écarts avec l'ancien outil** : l'ancien calculait la moyenne sur tous les mois antérieurs des données, l'année de référence d'après la date de génération, et le dépassement OBC par rapport au budget annuel ; ici, la moyenne porte sur l'année de `M`, l'année est celle de `M`, et le dépassement se mesure à la prévision au rythme.

### 6. Contrôles du fichier
- **Absence des mois non publiés (SRV-017, M-15, M-28, décision n° 17)** : avant la composition des diapositives, la commande recalcule les mois non publiés depuis la **table de faits nominative**, par la même fonction que le contrôle d'absence de la page publique ([SPEC-0003](0003-squelette-du-site-et-livrables-html.md), section 4 ; SRV-009, `absence.py`), sans reprendre la liste ni aucun résultat de la composition publique (SRV-006). La commande s'arrête avec un code non nul, sans écrire de fichier :
  - si ces mois diffèrent des mois non publiés de la composition publique : « Contrôle d'absence des mois non publiés en échec : la liste des mois non publiés de la composition publique ne correspond pas au recalcul (mois 2026-09). Aucune présentation n'est écrite. » ;
  - si l'un d'eux figure dans les lignes publiques transmises à la composition des diapositives : « Contrôle d'absence des mois non publiés en échec : les lignes publiques transmises à la présentation contiennent le mois non publié 2026-09. Aucune présentation n'est écrite. »

  Le message donne le mois en cause (un nom de mois n'est pas une donnée personnelle), comme celui de la page publique. Quand plusieurs mois sont en cause, ils sont tous cités, triés, séparés par une virgule et une espace (« (mois 2026-07, 2026-09) », « contiennent le mois non publié 2026-07, 2026-09 »).
- **Ordre** : ce contrôle passe **avant** la vérification du mois demandé (section 1) : quand la composition publique est faussée, la commande s'arrête sur le contrôle d'absence, même si `--mois` désigne un mois absent ou non publié.
- **Scan anti-fuite (SRV-016)** : avant toute écriture, le texte entier du `.pptx` produit en mémoire est examiné avec les règles du scan de la page publique ([SPEC-0003](0003-squelette-du-site-et-livrables-html.md), section 7 : noms complets, mots de nom de trois lettres ou plus, identifiants, trigrammes de prestataires, caractères `Cf` retirés, comparaison par mot entier, liste d'exceptions). Zones examinées :
  - texte des diapositives (titres, zones de texte, chiffres clés, tableaux, pieds de page) ;
  - texte des notes ;
  - données des graphiques : noms de catégories et de séries, valeurs en cache du graphique, et cellules du classeur embarqué de chaque graphique ;
  - propriétés du document (`docProps/core.xml`, `docProps/app.xml`), et propriétés de chaque classeur embarqué ;
  - attributs porteurs de texte des formes (M-28, critère P-4, décision n° 15) : attributs `descr` et `title` des propriétés non visuelles des formes (texte de remplacement), dans les diapositives et les notes.

  - texte de **toutes les autres parties XML** du paquet (masques et mises en page des diapositives et des notes, thème, propriétés de présentation et d'affichage, styles de tableau, types de contenu : toute partie dont le nom se termine par `.xml`), avec la même recherche complète ; la zone citée est alors « partie <nom de la partie> ». Les parties de relations (`.rels`) ne sont pas examinées par le scan ; elles sont contrôlées par la liste d'autorisation (aucune relation de mode `External`).

  Les autres attributs, les noms de balises et les noms de parties OOXML ne sont pas examinés (code produit par la bibliothèque). Le scan lit l'**arbre XML décodé** de chaque partie, jamais ses octets : une référence de caractère (`&#x44;`) est décodée avant comparaison ; le texte des segments d'un même paragraphe (`<a:r>`) ou d'une même chaîne partagée (`<r>`) est concaténé avant comparaison (M-28, critère P-5). Une correspondance arrête la commande sans écrire de fichier ; le message donne le type de correspondance et la zone (par exemple : diapositive 3, notes ; diapositive 2, graphique 1, classeur embarqué ; diapositive 4, texte de remplacement d'une forme ; propriétés du document), jamais le terme trouvé, et se termine par « Aucune présentation n'est écrite. » (section 1).
- **Parties autorisées** (M-27, M-28, critère P-3) : le `.pptx` produit ne contient que des parties de la liste suivante : types de contenu, relations, présentation, diapositives, notes et leur masque, mises en page et masque des diapositives, thème, graphiques, classeurs embarqués des graphiques, `docProps/core.xml`, `docProps/app.xml`, propriétés de présentation et d'affichage, styles de tableau. Aucune partie `docProps/thumbnail.*`, `docProps/custom.xml`, `customXml/`, `ppt/media/`, commentaire, `vbaProject.bin` ni objet OLE, aucune relation de mode `External`. Une partie hors liste, ou une relation de mode `External`, arrête la commande sans écrire de fichier ; le message se termine par « Aucune présentation n'est écrite. ».
- **Formules et liens (M-22)** : le classeur embarqué de chaque graphique est écrit par XlsxWriter via python-pptx avec la conversion des chaînes en formules désactivée (`strings_to_formulas` à faux, ou équivalent) et la conversion des chaînes en liens hypertexte désactivée (`strings_to_urls` à faux, ou équivalent, critère P-1) : un libellé qui commence par `=`, `+`, `-`, `@` ou `{=`, ou qui ressemble à une URL (`http://`, `mailto:`, `external:`), est écrit comme une chaîne, jamais comme une formule ni comme un lien. Les libellés ne sont pas modifiés : ils s'affichent dans le graphique tels qu'ils sont dans les données.
- **Propriétés des classeurs embarqués** (M-27, critère P-2) : les propriétés (`docProps/core.xml`, `docProps/app.xml`) de chaque classeur embarqué ne portent ni « python-pptx », ni le nom du compte, ni le nom de la machine, ni société, ni responsable.
- **Propriétés du document** fixées par l'outil, jamais héritées du modèle de python-pptx, du poste ni du compte de l'analyste :
  - titre : « Indicateurs Département d'Architecture — <période> » ;
  - auteur et dernier modificateur : « Indicateurs Département d'Architecture » ;
  - dates de création et de modification : l'horloge injectable ;
  - révision : 1 ;
  - sujet, mots-clés, commentaires, catégorie, statut : vides ; date de dernière impression absente ;
  - `docProps/app.xml` : ni société ni responsable.

### 7. Écriture
- **Fichier** : `sortie/public/Presentation_Departement_<AAAA-MM>.pptx` en mois isolé, `sortie/public/Presentation_Departement_<AAAA-MM>_cumul.pptx` en cumul. Le dossier `public/` regroupe ce qui est diffusable : construit sur les données publiques et passé au même scan. `sortie/` est déjà ignoré par git (M-21).
- **Tout ou rien** : le fichier est écrit dans un fichier temporaire du même dossier, puis renommé ; un fichier du même nom est remplacé ; en cas d'échec, l'ancien fichier est inchangé et aucun fichier temporaire ne reste, et le message d'erreur se termine par « Aucune présentation n'est écrite. ». Droits `0644` sous POSIX, comme les pages.
- **Fichiers des autres mois**, de l'autre mode et pages HTML : jamais touchés.

## Critères d'acceptation

### Commande
- **CA-1** : `mise.toml` a une tâche `presentation` qui lance la commande avec `--racine .` et `--bascules config/bascules_pole.toml`, sans l'option `--sortie`.
- **CA-2** : Sur le jeu synthétique, dont le dernier mois publié est `2026-09`, la commande lancée avec `--mois 2026-09` écrit `Presentation_Departement_2026-09.pptx`, et avec `--mois 2026-09 --cumul` écrit `Presentation_Departement_2026-09_cumul.pptx`, dans le sous-dossier `public/` du dossier de sortie, et sort avec le code 0 ; écrire l'un ne modifie pas l'autre.
- **CA-3** : Sans `--mois`, la commande présente le dernier mois publié, en mois isolé.
- **CA-4** : Avec `--mois 2026-13`, `--mois 2026-9` ou `--mois septembre`, la commande sort avec un code non nul et le message « Mois invalide : attendu AAAA-MM. Aucune présentation n'est écrite. », sans écrire de fichier.
- **CA-5** : Avec un mois absent de la table de faits, la commande sort avec un code non nul et le message « Aucune donnée pour <Mois AAAA>. Aucune présentation n'est écrite. », sans écrire de fichier.
- **CA-6** : Avec un mois présent dans la table de faits mais non publié (le département y compte moins de 3 collaborateurs), la commande sort avec un code non nul et le message « <Mois AAAA> n'est pas publié dans la version publique. Aucune présentation n'est écrite. », sans écrire ni modifier aucun fichier, une présentation précédente du même nom comprise. Sans `--mois` et sans aucun mois publié, le message est « Aucun mois publié. Aucune présentation n'est écrite. ».
- **CA-7** : Une erreur du contrôle des sources (SRV-005), du contrôle d'égalité des totaux ou du contrôle de cohérence des indicateurs publics arrête la commande avec un code non nul, sans écrire de fichier. Pour le contrôle des sources et la cohérence des indicateurs, la ligne « Erreur : … » de sa sortie d'erreur est celle de `generer` sur les mêmes sources, suivie d'une espace et de « Aucune présentation n'est écrite. ». Pour le contrôle d'égalité, la ligne est celle de `generer` dont la conclusion « Aucune page n'est écrite. » est remplacée par « Aucune présentation n'est écrite. » ; elle ne contient pas « Aucune page ».
- **CA-8** : Si l'écriture ou le renommage du fichier échoue, une présentation précédente du même nom est inchangée et aucun fichier temporaire ne reste dans le dossier ; sous POSIX, un fichier écrit a les droits `0644`.
- **CA-9** : Le rapport donne le mois, le mode, le chemin, la taille et l'empreinte SHA-256 du fichier écrit, le nombre d'entrées et l'empreinte du fichier d'exceptions, et le nombre de correspondances neutralisées ; il ne contient aucun nom ni identifiant de la table de faits synthétique.
- **CA-10** : La commande n'écrit rien dans `sortie/nominatif/` et ne modifie aucune page HTML.

### Données et période
- **CA-11** (M-15) : Sur un jeu où `2026-07` n'est pas publié, la présentation de `2026-09` en cumul a pour Total JH (département) la somme des JH des mois publiés de janvier à septembre 2026, sans ceux de juillet, et sa diapositive de titre affiche « Mois non publiés : Juillet 2026 » ; en mois isolé, cette mention est absente.
- **CA-12** : En mois isolé, les valeurs des séries du graphique de la diapositive 2 égalent, CDV par CDV, celles du graphique « JH par CDV » que la Vue CDV de la page publique calcule avec Période = `M`, tous les pôles, « Ensemble des activités » et « CDV numérotées », à 0,05 JH près ; celles du Focus CDV 8 égalent le Focus CDV 8 de la même sélection.
- **CA-13** : En mois isolé, les parts du graphique de la diapositive 3 égalent, groupe par groupe et dans le même ordre, la répartition par groupe d'activité de la Vue Département de la page publique avec Période = `M` et tous les pôles.
- **CA-14** : La diapositive 4 a un chiffre clé intitulé « Projets distincts » et aucun intitulé « Projets actifs ». En mois isolé, « Projets distincts » et « Études distinctes » de la diapositive 4 égalent les tuiles « Projets distincts » et « Études distinctes » de la Vue Projet de la page publique avec « Toutes les CDV », Période = `M` et tous les pôles, un projet dont les seules lignes de `M` valent 0 JH étant compté ; « Inactif > 3 mois » égale la tuile « Inactifs depuis 3 mois+ », quel que soit `M`.
- **CA-15** : Sur le jeu OBC de [SPEC-0007](0007-vue-obc.md) (budget total 180 JH), la diapositive 5 de `2026-09` affiche en cumul un « Budget annuel validé » de 180,0 et une prévision au rythme de 135,0 (180 × 9 / 12), et, pour `2026-06` en cumul, une prévision de 90,0 (180 × 6 / 12) ; en mois isolé, la prévision vaut 15,0 (180 / 12).
- **CA-16** : En cumul, le consommé OBC de la diapositive 5 ne compte que les mois de l'année de `M` jusqu'à `M` : une ligne de décembre de l'année précédente et une ligne d'un mois postérieur à `M` n'y entrent pas.
- **CA-17** : Les fonctions qui calculent les chiffres et les notes ne reçoivent que la composition publique : appelées sur un jeu dont la table nominative contient un nom absent de la table publique, la présentation ne contient pas ce nom, et le scan n'est pas sollicité pour le retirer.

### Diapositives et charte
- **CA-18** : Le fichier a exactement 5 diapositives de 13,333 × 7,5 pouces, dont les titres sont, dans l'ordre, « Indicateurs Département d'Architecture », « Répartition des charges par CDV — <période> », « Répartition des charges par activités — <période> », « Indicateurs sur les projets — <période> », « État du consommé par code OBC — <période> ».
- **CA-19** : La diapositive 1 contient `<période>`, les trois chiffres clés de la section 3 et « Généré le 19/11/2026 à 14:05 » quand l'horloge est fixée au 19 novembre 2026 à 14 h 05.
- **CA-20** : Les graphiques sont des graphiques natifs PowerPoint, relus par python-pptx : barres horizontales empilées (diapositive 2, deux graphiques), secteurs (diapositive 3, un graphique ; diapositive 4, deux graphiques), barres horizontales groupées (diapositive 5) ; le fichier ne contient aucune image, logo compris.
- **CA-21** : Les catégories du graphique de la diapositive 2 sont « CDV <n> », dans l'ordre `ordre_parent` ; un Parent de CDV de total nul sur la période n'y figure pas.
- **CA-22** : Le tableau de la diapositive 5 liste les postes budgétés et les postes non budgétés de consommé non nul, par consommé décroissant, un poste non budgété ayant « — » en Budget et Écart, puis une ligne « Projets hors socle » sur fond bleu pétrole, puis le poste hors socle avec « — » en Budget et Écart ; un poste non budgété ne figure pas dans le graphique de la diapositive.
- **CA-23** : Les diapositives 2 à 5 portent le pied « Source : export Sciforma · <période> · Généré le JJ/MM/AAAA à HH:MM » et « n / 5 » ; la diapositive 1 n'a pas ce pied.
- **CA-24** : Les titres sont en `#154389`, en Arial ; les séries « JH interne » et « JH AT » ont les couleurs de `--bleu-moyen` et `--vert-turquoise` ; « Hors Socle » et « PRARCH » celles de `--bleu-petrole` et `--jaune` ; chaque groupe d'activité la couleur que le site lui donne.
- **CA-25** : Avec une copie de la feuille de style du site où `--bleu-moyen` vaut `#123456`, la série « JH interne » de la présentation produite prend la couleur `#123456` : les couleurs ne sont écrites qu'une fois, dans la feuille de style.

### Notes d'analyse
- **CA-26** : Les diapositives 2 à 5 ont une note non vide dans le volet Notes, dont les paragraphes sont séparés par une ligne vide et dont le dernier paragraphe est exactement « À compléter (contexte métier) : » ; la diapositive 1 n'a pas de note ; aucun texte de note ne figure sur une diapositive.
- **CA-27** : Chaque note contient « sur <Mois AAAA> » en mois isolé, et « en cumul depuis janvier jusqu'à <Mois AAAA> » en cumul.
- **CA-28** : Une CDV dont le mois seul dépasse de 25 % la moyenne des mois publiés antérieurs de l'année est citée en « progression » dans la note CDV avec « +25 % vs moyenne des mois précédents » ; à +15 %, elle n'est pas citée ; à −25 %, elle est citée en « recul ».
- **CA-29** : Un groupe d'activité qui pèse 4 % du total de la période n'est jamais cité comme mouvement notable, même à +100 % ; un groupe qui en pèse 6 % l'est à +25 %.
- **CA-30** : « Non classé » qui pèse 3 % ou plus du total de la période figure dans le point de vigilance de la note Activités ; à 2 %, il n'y figure pas.
- **CA-31** : L'écart au mois précédent s'écrit « +12,4 JH (+16 %) » ; quand le mois calendaire qui précède `M` n'est pas publié, est absent de la table de faits ou vaut 0, aucune comparaison au mois précédent n'est écrite.
- **CA-57** : Sur un jeu où `2025-12` est publié avec un total des CDV non nul et où `2026-01` est publié, la note CDV de la présentation de `2026-01` (mois isolé comme cumul) contient une comparaison « vs le mois précédent » calculée par rapport à `2025-12`, et ne contient pas « premier mois de la période disponible ». Il en va de même pour les notes Activités et Projets (comparaison au mois précédent présente).
- **CA-58** : La note CDV contient « premier mois de la période disponible, pas de comparaison possible avec un mois antérieur » si et seulement si aucun mois publié de la table de faits n'est antérieur à `M` : présente pour `M` = `2026-01` sur un jeu dont `2026-01` est le premier mois publié ; absente pour `M` = `2026-01` quand `2025-12` est publié (CA-57), y compris quand le total des CDV de `2025-12` vaut 0 ; absente pour `M` = `2026-03` quand `2026-01` est publié et `2026-02` non publié ; absente pour `M` = `2026-01` quand `2025-12` n'est pas publié et `2025-11` l'est, la note CDV ne contenant alors ni « vs le mois précédent » ni « vs moyenne ».
- **CA-32** : En cumul, la note Projets énonce le nombre de projets actifs et le consommé du mois seul (« sur le seul mois de <Mois> ») ; en mois isolé, elle ne répète pas ces chiffres et ne donne que leurs écarts.
- **CA-33** : Quand `M` est le dernier mois publié, chacune des quatre notes contient un point de vigilance sur les saisies encore en cours ; pour un mois antérieur, aucune ne le contient.
- **CA-34** : La note Projets nomme le regroupement qui concentre le plus de lignes projet en alerte, avec leur nombre et le total, et contient « Cet instantané ne permet pas de dire si la situation s'aggrave ou se résorbe. »
- **CA-35** : En cumul jusqu'à septembre, un poste de budget annuel 120 JH (prévision au rythme 90 JH) consommé à 99 JH est cité en dépassement dans la note OBC avec « 110 % de la prévision », même s'il reste sous son budget annuel ; un poste consommé à 80 JH pour la même prévision n'y est pas cité ; sans aucun dépassement, la note contient « Aucun OBC ne dépasse sa prévision au rythme » ; un objet de coût sans budget est cité dans le point de vigilance.

### Contrôles (M-17, M-22)
- **CA-36** (M-17) : Un nom de collaborateur du jeu synthétique placé successivement dans un titre de diapositive, une note, un nom de catégorie de graphique, une cellule du classeur embarqué d'un graphique et une propriété du document, chacun par un double qui injecte ce texte dans le fichier produit, arrête la commande sans écrire de fichier ; le message nomme la zone et le type de correspondance, sans le terme.
- **CA-37** (M-17) : Un mot de nom figurant dans la liste d'exceptions n'arrête pas la commande ; le rapport le compte dans les correspondances neutralisées sans le citer.
- **CA-38** (M-22) : Avec des libellés de catégorie `=1+1`, `+1`, `-1` et `@A1`, le classeur embarqué de chaque graphique, relu par openpyxl, contient ces libellés comme des chaînes égales au libellé d'origine et ne contient aucune formule ; les catégories du graphique relues par python-pptx sont égales aux libellés d'origine, sans préfixe ajouté.
- **CA-39** : Les propriétés du document relues par python-pptx valent les valeurs de la section 6 ; avec l'horloge fixée, les dates de création et de modification sont celles de l'horloge ; aucune propriété ne contient « python-pptx », le nom du compte (variables d'environnement `USER` et `USERNAME` fixées par le test) ni le nom de la machine ; `docProps/app.xml` n'a ni société ni responsable.

### Projets à plusieurs classifications
- **CA-40** : En mois isolé, un projet dont les lignes du mois sont `Hors Socle` (10 JH) et `PRARCH` (5 JH) compte 1 dans la part « Hors Socle » et 1 dans la part « PRARCH » de la répartition du nombre de projets, et apporte 10 JH et 5 JH aux parts correspondantes de la répartition du consommé, comme dans la Vue Projet ([SPEC-0006](0006-vue-projet.md) CA-55) ; « Projets distincts » le compte une fois.
- **CA-41** : Un projet dont les lignes de la période ont une classification vide compte dans la part « Non classé » des deux graphiques de la diapositive 4 ; sans un tel projet, les deux graphiques n'ont pas de part « Non classé ».

### Décisions de sécurité du 2026-11-19 (M-22, M-27, M-28)
- **CA-42** (M-22) : Avec des libellés de catégorie et de série `=1+1`, `+1`, `-1`, `@A1`, `{=1+1}`, `http://exemple.invalid`, `mailto:a@exemple.invalid` et `external:c:\x`, chaque classeur embarqué, relu par openpyxl, contient ces libellés comme des chaînes égales au libellé d'origine, aucune formule, aucun lien hypertexte, et aucune relation de mode `External`.
- **CA-43** (M-27) : Les propriétés (`docProps/core.xml`, `docProps/app.xml`) de chaque classeur embarqué ne contiennent ni « python-pptx », ni le nom du compte (variables `USER` et `USERNAME` fixées par le test), ni le nom de la machine, ni société, ni responsable.
- **CA-44** (M-27, M-28) : Le `.pptx` produit ne contient que des parties de la liste d'autorisation de la section 6 ; il ne contient aucune partie `docProps/thumbnail.*`, `docProps/custom.xml`, `customXml/`, `ppt/media/`, commentaire, `vbaProject.bin`, objet OLE, ni relation de mode `External`. Un double qui ajoute une partie hors liste arrête la commande sans écrire de fichier.
- **CA-45** (M-28) : Un nom complet ou un identifiant de la table synthétique placé dans l'attribut `descr` d'une forme d'une diapositive arrête la commande sans écrire de fichier ; le message nomme la zone, sans le terme.
- **CA-46** (M-28) : Un nom de collaborateur coupé entre deux segments d'un même paragraphe (`Du` et `pont`) dans une note, et le même nom écrit avec une référence de caractère XML (`&#x44;upont`) dans un titre, arrêtent chacun la commande sans écrire de fichier.

### Décision de sécurité du 2026-11-20 (M-15, M-28)
- **CA-47** (M-15, M-28) : Sur un jeu dont le mois `2026-09` compte moins de `k` collaborateurs distincts, avec un double de `publique.composer_publique` qui laisse dans la composition les lignes publiques de `2026-09` et omet ce mois de `mois_non_publies`, `mise run presentation -- --mois 2026-08` (mois publié) s'arrête avec un code non nul, sans écrire de fichier ; la ligne « Erreur : … » de la sortie d'erreur contient « Contrôle d'absence des mois non publiés en échec » et le mois `2026-09`, et se termine par « Aucune présentation n'est écrite. ». Sans le double, la même commande écrit la présentation.

### Révision du 2026-11-23
- **CA-48** : En cumul jusqu'à `M`, un projet de catégorie `Projets` dont les seules lignes de la période sont des lignes de `M` à 0 JH compte dans « Projets distincts » de la diapositive 4 et dans le nombre de projets suivis de la note Projets, mais pas dans les « projets actifs (consommé non nul) » de la dynamique « sur le seul mois de <Mois> » de cette note.
- **CA-49** : Avec deux mois en cause dans le contrôle d'absence (double de CA-47 qui laisse dans la composition deux mois non publiés, `2026-07` et `2026-09`), le message cite « 2026-07, 2026-09 », dans cet ordre, et se termine par « Aucune présentation n'est écrite. ».
- **CA-50** : Avec le double de CA-47 et `--mois 2026-09` (mois non publié), la sortie d'erreur contient « Contrôle d'absence des mois non publiés en échec » et pas « n'est pas publié dans la version publique » : le contrôle d'absence passe avant la vérification du mois demandé.
- **CA-51** : Une valeur négative (écart OBC, écart au mois précédent) est écrite avec le signe « − » (U+2212) et jamais avec le trait d'union `-` ; un écart OBC de −0,04 JH s'écrit « +0,0 » ; un total de 1 234,5 JH s'écrit avec l'espace fine insécable U+202F.
- **CA-52** (M-17, M-28) : Un nom de collaborateur du jeu synthétique placé par un double dans le texte d'une mise en page de diapositive ou du thème arrête la commande sans écrire de fichier ; le message cite la partie, sans le terme.

### Révision du 2026-11-24
- **CA-53** : Sur un jeu où, en mois isolé, le poste budgété `ZETA`, le poste non budgété `ALPHA` et le poste budgété `BETA` ont chacun 10,0 JH de consommé, le tableau de la diapositive 5 les liste dans l'ordre `ALPHA`, `BETA`, `ZETA`, qui est aussi l'ordre du tableau « Détail par objet de coût » de la Vue OBC de la page publique sur le même jeu et le même mois.
- **CA-54** : Avec une liste d'exceptions invalide (entrée de deux mots), la commande s'arrête avec un code non nul, sans écrire de fichier ; sa ligne « Erreur : … » est celle de `generer` ([SPEC-0003](0003-squelette-du-site-et-livrables-html.md) CA-51) dont la conclusion « Aucune page n'est écrite. » est remplacée par « Aucune présentation n'est écrite. ».
- **CA-55** : Avec `--mois 2026-09` en mois isolé, `2026-09` étant publié et sans aucune ligne de `cdv` non vide, la note de la diapositive 2 contient « Aucune donnée sur les CDV numérotées sur Septembre 2026. » ; aucune note ni diapositive ne contient `9 CDV` ni `CDV (1-9)`.

### Conclusion des messages d'arrêt (révision du 2026-11-24)
- **CA-56** : Dans chacune des situations suivantes, la commande sort avec le code 1 sans écrire de fichier, et la ligne « Erreur : … » de sa sortie d'erreur se termine par « Aucune présentation n'est écrite. » et ne contient ni « présentation non générée », ni « Présentation non générée », ni « Aucun fichier n'est écrit », ni « Aucune page » : mois invalide (CA-4) ; mois absent (CA-5) ; mois non publié et aucun mois publié (CA-6) ; erreur du contrôle des sources et de la cohérence des indicateurs (CA-7) ; liste d'exceptions invalide (CA-54) ; contrôle d'absence (CA-47) ; correspondance du scan dans une note (CA-36) ; partie hors liste d'autorisation (CA-44) ; échec simulé du renommage du fichier (CA-8) ; variable de la charte absente de la feuille de style (copie de la feuille de style de CA-25 sans `--bleu-moyen`).

## Cas limites et erreurs
- **Mois sans CDV, sans projet ou sans OBC** : le graphique concerné est vide, et la note le dit (« Aucune donnée sur les CDV numérotées sur Septembre 2026. », CA-55 ; l'ancien outil écrivait « les 9 CDV numérotées ») ; la présentation garde ses 5 diapositives.
- **Base de projection absente** (aucun mois publié) : la commande refuse avant (section 1).
- **Budget OBC sans année** : le fichier budget ne porte pas d'année ; le même budget sert quel que soit `M`. **Budget sans aucun poste** : « Budget annuel validé », « Écart vs prévision », Budget et Écart du tableau à « — » ; la note OBC le signale en point de vigilance.
- **Mois d'une année antérieure à celle du dernier mois publié** : la diapositive OBC porte sur l'année de `M`, avec `n` = numéro du mois `M`.
- **Libellés hostiles** (`<`, `&`, `=`) : texte des diapositives échappé par python-pptx ; classeurs embarqués traités par CA-38.
- **Fichier ouvert dans PowerPoint** (verrouillé sous Windows) : le renommage échoue ; l'ancien fichier reste, le message cite le dossier et se termine par « Aucune présentation n'est écrite. » (CA-8, CA-56).

## Services
| Service | Changement |
|---|---|
| SRV-015 — Composer la présentation du mois (Python) | créé |
| SRV-016 — Contrôler la présentation (scan anti-fuite) | créé ; reprend les termes, la liste d'exceptions et la comparaison de SRV-009 |
| SRV-017 — Générer la présentation (commande) | créé ; contrôle d'absence des mois non publiés, indépendant de la composition (décision n° 17) |
| SRV-006 — Composer les données publiques | inchangé, utilisé tel quel |

## Interfaces et données
- **Ligne de commande** : `--mois AAAA-MM` (facultatif), `--cumul` (drapeau), plus `--racine` et `--bascules` comme `generer` ; `--sortie` réservée aux tests. Codes de sortie identiques à `generer` ; messages d'erreur de source identiques à `generer`, à la conclusion « Aucune présentation n'est écrite. » près (section 1).
- **Dépendance** : `python-pptx`, acceptée par l'utilisateur (E2), ajoutée par `uv add` avec l'implémentation ; ses dépendances transitives (`lxml`, `Pillow`, `XlsxWriter`, `typing_extensions`) ne sont pas appelées directement, sauf les options `strings_to_formulas` et `strings_to_urls` de XlsxWriter, passées à l'écriture des classeurs embarqués (section 6). Son typage pour mypy est à vérifier (stubs ou justification, [ADR-0007](../decisions/0007-exports.md)).
- **Couleurs** : lues dans `src/indicateurs/site/style.css` (CA-25).
- **Vue Conteneurs** (`docs/architecture/conteneurs.md`) : la commande et son fichier s'y ajoutent avec le code ([ADR-0007](../decisions/0007-exports.md), Suites).

## Impacts
- **Sécurité** (modèle de menaces à mettre à jour avant validation, agent `security-reviewer`) :
  - **M-15, M-17, M-28** : la présentation est un nouveau fichier diffusable ; elle est construite sur la composition publique (CA-11, CA-17) et passe un scan aux zones propres au format `.pptx` (CA-36), étendu aux attributs `descr` et `title` des formes (CA-45) et lu sur l'arbre XML décodé, segments concaténés (CA-46) ; elle applique le contrôle d'absence des mois non publiés indépendant de la composition, comme la page publique (CA-47, décision n° 17) ;
  - **M-22** : nouveau chemin d'écriture par XlsxWriter, qui convertit par défaut une chaîne commençant par `=` en formule et une chaîne qui ressemble à une URL en lien ; les deux conversions sont désactivées (CA-38, CA-42). **Risque résiduel accepté** (décision n° 14) : un libellé `=…`, resté texte dans un classeur embarqué, redevient une formule si un destinataire édite la cellule ou réenregistre le classeur en CSV puis le rouvre ;
  - **M-27** : les propriétés du document, celles des classeurs embarqués et les parties héritées du modèle de python-pptx comme canal de fuite du nom du compte (CA-39, CA-43) ; liste d'autorisation des parties (CA-44) ;
  - **M-18, M-21** : le fichier est rangé dans `sortie/public/`, avec les pages publiques ;
  - **M-19** (décision n° 16) : **risque accepté** : le fichier porte la date de génération et la période, ni les empreintes des sources ni sa propre empreinte, qui n'est donnée que par le rapport, non conservé ; même limite que la page ;
  - **M-32** (décision n° 13) : la protection des agents est étendue à `*.pptx` et `*_NOMINATIF.*`, hors de cette spec (configuration du cadre) : règles `deny`, motif du hook `protect-donnees.sh`, `.gitignore`.
- **Performance** : une génération des sources, comme `generer` ; la présentation elle-même pèse quelques centaines de Ko.
- **Vérification manuelle à la première livraison** : ouverture sans réparation dans PowerPoint, graphiques modifiables, libellés de catégorie commençant par `=` affichés tels quels.

## Questions ouvertes
Aucune.

## Historique des révisions
| Date | Changement |
|---|---|
| 2026-11-26 | Contradiction de janvier levée (décision de l'utilisateur) : comparaison au mois précédent publié s'il existe, décembre de l'année précédente pour `M` = janvier ; mention « premier mois de la période disponible… » seulement quand aucun mois publié n'est antérieur à `M` (section 3, perspective temporelle). CA-31 recentré sur le format et l'absence de comparaison ; CA-57 (janvier comparé à décembre, sans la mention) et CA-58 (condition exacte de la mention) ajoutés. Cas sans aucune comparaison possible malgré un mois antérieur publié : silence, décidé par l'utilisateur le même jour (section 3, CA-58) ; question ouverte close. |
| 2026-11-24 | Décision de l'utilisateur sur la conclusion des messages : tout message d'arrêt se termine par « Aucune présentation n'est écrite. », y compris les refus du mois, le contrôle d'absence, les contrôles du fichier, la charte graphique et l'écriture, et les messages repris de `generer` sans conclusion (contrôle des sources, cohérence des indicateurs), suivis de cette conclusion (sections 1, 6 et 7) ; CA-4, CA-5, CA-6, CA-7, CA-47 et CA-49 reformulés, CA-56 ajouté ; question ouverte close. |
| 2026-11-24 | Décisions de l'utilisateur reportées : messages repris de `generer` conclus par « Aucune présentation n'est écrite. » au lieu de « Aucune page n'est écrite. » (section 1, CA-7 reformulé, CA-54) ; chiffre clé « Projets actifs » renommé « Projets distincts », même définition que la Vue Projet (section 3, CA-14, CA-40 et CA-48 reformulés) ; tableau OBC départagé par libellé à consommé égal, comme la Vue OBC (CA-53) ; regroupements « CDV numérotées » et note « Aucune donnée sur les CDV numérotées … » sans nombre de CDV (section 2, CA-12 reformulé, CA-55) ; deux questions ouvertes closes, une nouvelle sur la conclusion des messages propres à la présentation. |
| 2026-11-23 | Révision groupée : référence à `docs/analyse_precedente.md` (supprimé) retirée ; ordre de la chaîne précisé, contrôle d'absence avant la vérification du mois demandé (CA-50) ; messages d'erreur repris de `generer` décrits tels qu'affichés, conclusion « Aucune page n'est écrite. » comprise (CA-7 reformulé, question ouverte) ; « Projets actifs » = « Projets distincts » de la Vue Projet, lignes à 0 JH comprises, « actif » = consommé non nul dans la seule note Projets (CA-14 précisé, CA-48) ; tableau OBC : postes non budgétés et ligne hors socle comme la Vue OBC, Budget et Écart « — » (CA-22 reformulé) ; budget OBC sans année ; écart au mois précédent dans les notes Activités, CDV et Projets, janvier comparé à décembre précédent s'il est publié (CA-31 complété) ; formats : signe « − » typographique et espace fine insécable (CA-51) ; scan du texte de toutes les parties XML (CA-52) ; plusieurs mois triés dans les messages du contrôle d'absence (CA-49) ; liste `adr` du front matter sur une ligne. |
