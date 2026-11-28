---
id: SPEC-0001
titre: Lecture des sources et table de faits
statut: implémentée
date: 2026-11-12
adr:
  - ADR-0002
capacite: sources-et-table-de-faits
---
## Problème
Les indicateurs du département sont calculés à partir de trois exports Excel (charges Sciforma, planification, budget OBC). Dans l'ancien outil ([audit](../audit_reprise.md)), les règles de classement d'une saisie existaient en quatre exemplaires, les contrôles de cohérence n'étaient que des messages de console, et une saisie ne portait que son mois (1 à 12) : au-delà de douze mois d'historique, deux mois de même numéro s'additionnaient sans signal. Le script ne tourne même plus dans ce dépôt (noms de dossiers différents).

[ADR-0002](../decisions/0002-refonte-table-de-faits-python-et-site-statique.md) décide que Python porte seul toutes les règles et produit une **table de faits** : une ligne par saisie, déjà classée. Cette spec en est la première brique : lire les sources, appliquer les règles, produire la table et le budget OBC, et s'arrêter explicitement dès qu'une donnée est douteuse.

Les indicateurs calculés à partir de cette table sans dépendre d'aucun filtre (lignes projet, alertes, liste planif, base de projection OBC) font l'objet de [SPEC-0002](0002-indicateurs-independants-des-filtres.md).

## Objectifs
- Une commande, `mise run generer`, sélectionne les trois fichiers sources, construit la table de faits et le budget OBC, et affiche un rapport ; elle sort avec un code non nul à la première anomalie bloquante.
- Chaque ligne de la table porte son année-mois `AAAA-MM`.
- Les règles métier de l'ancien outil sont reprises, chacune couverte par un test sur données synthétiques.
- Les contrôles de cohérence sont bloquants.
- Aucun nom ni identifiant de collaborateur ne sort de la commande, ni dans le rapport ni dans les messages.

## Hors périmètre
- Indicateurs indépendants des filtres et lecture du fichier planif : [SPEC-0002](0002-indicateurs-independants-des-filtres.md).
- **Version publique de la table et scan anti-fuite des noms** : renvoyés à la spec du squelette du site. [ADR-0002](../decisions/0002-refonte-table-de-faits-python-et-site-statique.md) place le scan sur le texte final de la page publique ; le séparer de la page couperait en deux une même garantie. Cette spec se borne à isoler les colonnes nominatives (voir Interfaces et données) pour qu'on puisse les retirer d'un bloc.
- Écriture d'un fichier de sortie, gabarit HTML, encodage par dictionnaire, moteur JS.
- Comparaison avec les totaux de référence figés de l'ancien outil (`GROUPES_ACTIVITE_REFERENCE_TOTALS`) : c'est un instantané de données réelles, pas un contrôle de génération.
- **Non-régression avec l'ancien outil** : la comparaison de la table de faits avec la sortie de l'ancien outil sur l'export réel se fait par un script ponctuel, non commité, que **l'utilisateur lance lui-même** sur les données réelles, jamais un agent (menace M-1). Aucun test commité ne la porte.
- Identification des prestataires par la forme de leur identifiant (`<trigramme>_at_<numéro>`) : évolution possible, hors périmètre ; la règle reste sur le `Nom` (règle 11).
- Libellé d'affichage des projets, ordre et couleurs des groupes : specs des vues.
- **Conservation des exports** (décision n° 1 de [docs/securite/menaces.md](../securite/menaces.md)) : l'utilisateur range ou efface lui-même les anciens exports des dossiers `import_*/`. La commande ne supprime, ne déplace, ne renomme ni ne modifie jamais aucun fichier de ces dossiers (CA-67) ; les anciens exports s'y accumulent tant que l'utilisateur ne les retire pas, seul le plus récent étant lu.

## Comportement attendu

### 1. Sélection des fichiers sources
- Trois dossiers, à la racine du projet : `import_charges/` (charges Sciforma), `import_planif/` (planification), `import_OBC/` (budget OBC). Ils sont déjà ignorés par git.
- Dans chaque dossier, le fichier retenu est le `.xlsx` (extension insensible à la casse) dont la **date de modification est la plus récente**. Le nom du fichier est indifférent. Les fichiers temporaires Excel (nom commençant par `~$`) et tout fichier d'une autre extension sont ignorés.
- Dossier absent, ou aucun `.xlsx` exploitable : arrêt, message qui cite le dossier.
- Si un autre `.xlsx` du même dossier a une date de modification à **300 secondes ou moins** de celle du fichier retenu : avertissement non bloquant qui nomme la source par son rôle (section 7, messages neutres), sans citer aucun nom de fichier ; la sélection du plus récent est maintenue.
- Si la date de modification d'un fichier retenu est **postérieure à l'heure d'exécution** : avertissement non bloquant qui nomme la source par son rôle, sans citer le nom du fichier ; la sélection est maintenue.
- Le rapport affiche, pour chaque source, le nom du fichier retenu, sa date de modification et son **empreinte SHA-256**.

### 2. Contrôle des classeurs avant lecture
S'applique à chacun des trois fichiers retenus, avant toute lecture du classeur. Les messages de cette section sont **neutres** (section 7) : ils nomment la source par son rôle, jamais par le nom de son fichier.
- **Taille du fichier** (révision du 2026-11-26) : la taille est contrôlée **avant toute ouverture du fichier**, sur la taille que donne le système de fichiers. S'il dépasse 200 Mo (200 000 000 octets), la commande s'arrête sans ouvrir ni lire le fichier (CA-63) ; le message nomme la source et cite le maximum (« `<source>` : taille supérieure au maximum de 200 Mo ; fichier non lu. », où `<source>` est « fichier de charges », « fichier planif » ou « fichier budget »). Sinon, le fichier est lu une seule fois, et cette lecture reste bornée à 200 Mo plus un octet : un fichier qui a grossi au-delà de 200 Mo entre le contrôle et la lecture arrête la commande avec le même message (CA-70). L'empreinte, l'examen de l'archive et la lecture du classeur portent sur ces mêmes octets.
- **Taille décompressée** : l'archive est examinée sans être décompressée. Si sa taille décompressée totale dépasse **200 Mo**, ou si son taux de compression (taille décompressée totale / taille compressée totale) dépasse **100**, la commande s'arrête ; le message nomme la source et donne la taille décompressée.
- **Format** : un fichier qui n'est pas un classeur xlsx valide (texte renommé, archive tronquée, autre format) arrête la commande avec un message qui nomme la source, sans trace d'exécution Python.
- **Dimensions de la feuille** : une fois le classeur ouvert et avant tout parcours de ses lignes, la feuille lue (onglet `Sciforma` des charges, onglet unique du budget, onglet du planif) est refusée si le produit de son nombre de lignes par son nombre de colonnes (`max_row × max_column`) dépasse **10 000 000** ; le message nomme la source et donne le nombre de lignes, le nombre de colonnes et la borne. Le parcours des lignes de données s'arrête à la dernière colonne lue : les colonnes non lues ne sont jamais parcourues.
- **Résidu accepté (M-4)** : la borne de cellules est vérifiée après l'ouverture du classeur ; une feuille faite de millions de cellules vides minimales, sous les seuils de taille décompressée et de taux, est donc chargée en mémoire avant d'être refusée. Ce résidu est accepté, les fichiers sources étant des fichiers locaux déposés par l'utilisateur lui-même (décision n° 2 b de [docs/securite/menaces.md](../securite/menaces.md)) ; aucune borne supplémentaire n'est demandée.
- **Formules** : une cellule contenant une formule dans une colonne lue du fichier de charges ou du budget OBC arrête la commande ; le message nomme la source et donne le numéro de ligne et la colonne, sous son nom attendu. (Pour le fichier planif : [SPEC-0002](0002-indicateurs-independants-des-filtres.md).)

### 3. Lecture du fichier de charges
- Onglet `Sciforma` ; en-têtes en ligne 1, comparés par nom exact après suppression des espaces de début et de fin. L'ordre des colonnes est indifférent, les colonnes en trop sont ignorées.
- Colonnes lues, et seulement celles-ci : `ANNEE`, `MOIS`, `OBJET DE COÛT`, `Pôle Ogur`, `Activité`, `Parent`, `ID`, `Nom`, `Nb JH interne`, `Nb JH AT`. Les colonnes `Prénom`, `email`, `Secteur`, `Activité CAEI` et les autres colonnes du fichier ne sont pas lues.
- **Onglet ou colonnes manquants** (révision du 2026-11-24) :
  - onglet `Sciforma` absent : arrêt ; le message nomme le « fichier de charges » et cite l'onglet attendu `Sciforma`, sans citer aucun onglet présent (CA-9) ;
  - colonne attendue manquante : arrêt ; le message cite chaque colonne attendue manquante. Si `ID` et `Nom` sont présentes, il cite aussi les colonnes présentes, masquées selon la section 7 (CA-65) ; si `ID` ou `Nom` manque, il nomme le « fichier de charges » et ne cite aucune colonne présente (CA-8).
- **Identité** : un collaborateur est identifié par son `ID` (colonne `id_collaborateur`) ; le `Nom` sert à l'affichage en version nominative et aux règles « Générique » et « prestataire ». Deux lignes de même `ID` sont celles d'un même collaborateur, même si leur `Nom` diffère.
- Toutes les lignes réellement remplies sont lues, même si le fichier déclare une dimension de feuille erronée (défaut connu des exports Sciforma).
- **Ligne vide** : une ligne dont toutes les cellules sont vides ou ne contiennent que des espaces est ignorée et comptée dans le rapport (l'export actuel se termine par une telle ligne).
- **Nettoyage** : toute valeur texte lue perd ses espaces de début et de fin.
- **Conversions**, sur toute ligne non vide :
  - `ANNEE` : entier, stocké en nombre à valeur entière (l'export stocke `2026.0`) ou en texte de chiffres ;
  - `MOIS` : entier de 1 à 12, mêmes formes admises ;
  - `Nb JH interne`, `Nb JH AT` : nombre, **négatif compris** (une correction de saisie est légitime dans Sciforma ; la valeur est conservée telle quelle) ;
  - une valeur non convertible (texte, cellule vide, mois hors 1-12) **arrête** la génération ; le message cite le numéro de ligne Excel, la colonne et la valeur brute (masquée selon la section 7 si elle contient un nom). Elle n'est jamais remplacée par 0, et la ligne n'est jamais exclue en silence.
- **Champs obligatoires** : `ID`, `Nom`, `Activité`, `Parent` vides sur une ligne non vide arrêtent la génération (message qui cite le numéro de ligne et la colonne).
- **Année-mois** : `AAAA-MM`, construit depuis `ANNEE` et `MOIS` (mois sur deux chiffres). L'export actuel porte bien une colonne `ANNEE`, distincte de `MOIS`.

### 4. Règles de classement
Appliquées dans cet ordre, sur les valeurs nettoyées. Le **repli** d'un texte désigne : minuscules, accents retirés, espaces de début et de fin retirés, suites d'espaces réduites à une seule.

1. **Exclusion « Générique »** : une ligne dont le `Nom` replié contient `generique`, n'importe où, est exclue de la table. Le rapport donne le nombre de lignes exclues et leurs JH interne et AT.
2. **Bascules de pôle** : la table des bascules (voir Interfaces et données) liste des règles, chacune avec un pôle de départ, un pôle d'arrivée et la **liste des identifiants exacts** des collaborateurs visés. Une règle reclasse le `Pôle Ogur` d'une ligne quand ce pôle est égal au pôle de départ **et** que l'`ID` de la ligne est égal à l'un des identifiants visés (égalité exacte, jamais une sous-chaîne). Les pôles sont comparés dans le format de la source (`A.5.0.0`). La première règle applicable s'applique, une seule par ligne. Le rapport donne, pour chaque règle désignée par son **rang** (1, 2, …) et ses pôles de départ et d'arrivée, le nombre de lignes reclassées, zéro compris ; il ne cite ni le libellé de la règle ni les identifiants visés. Règles actuelles, à transcrire dans la table réelle par l'utilisateur :
   - trois prestataires, de `A.5.0.0` vers `A.5.2.1` ;
   - un collaborateur interne, de `A.5.1.0` vers `A.5.3.0`.
3. **Classification** (depuis `OBJET DE COÛT`) : `Hors Socle` si la valeur fait exactement 7 caractères de la forme `P??-???` (`?` = un caractère quelconque) ; sinon `PRARCH` si elle contient `PRARCH` (casse indifférente) ; sinon vide.
4. **Socle** (depuis `Activité`) : vrai si la valeur commence par `8-4`.
5. **Code projet** (depuis `Activité`) : le code par lequel **commence** l'activité, s'il en a un ; un code situé ailleurs dans l'activité n'est pas retenu. C'est la seule définition d'une ligne projet. Un code est soit `P` suivi de deux caractères alphanumériques, d'un tiret et de trois caractères alphanumériques (`P26-104`, ou `PXX-YYY` pour un code provisoire en lettres), soit un code de la liste des codes provisoires hors forme, **constante du code** (aujourd'hui `Pxxx-DAOS-01`). Sinon vide.
6. **Clé projet** : le code projet lui-même s'il est un vrai code Sciforma (`P` + 2 chiffres + `-` + 3 chiffres) ; sinon, le code suivi d'une espace et du premier mot qui le suit dans l'activité, pour distinguer deux projets réels partageant un même code provisoire. Vide si le code projet est vide. C'est sur cette clé que se comptent les projets distincts.
7. **Étude** (depuis `Activité`) : l'activité elle-même si son deuxième caractère est `-` et son troisième `3` (forme `?-3…`) ; sinon vide.
8. **CDV** : si le `Parent` commence par un nombre suivi d'espaces éventuels et d'un tiret (`9 - Architecture transverse`), la CDV est ce nombre ; sinon vide.
9. **Groupe d'activité** (depuis `Parent`) : `CDV` si la ligne a une CDV ; sinon le groupe dont un préfixe est le début du `Parent` replié, en retenant **le préfixe le plus long** quand plusieurs conviennent (l'ordre de la table ne sert qu'à l'affichage) ; sinon vide (« Non classé »). Table des 14 groupes :

   | Groupe | Préfixes (sur le Parent replié) |
   |---|---|
   | CDV | numéro en tête (règle 8) |
   | PIN | `pin` |
   | Activité post projets | `activites post projets` |
   | TRF | `trf` |
   | Veille | `vrd` |
   | Activité MASSENA | `ama` |
   | Activité MEGA | `ame` |
   | AIE | `aie` |
   | Activité RUN | `activites type run` |
   | Activité diverses | `activites diverses` |
   | Rituels internes opérationnels | `ri-1` |
   | Activité de MANAGEMENT | `ri-2` |
   | Rituels internes RH | `ri-3` |
   | Gouvernance du département | `ri-4`, `ri-5` |

10. **Catégorie**, exclusive, dans cet ordre de priorité : `Activités projets terminés` si le groupe est `Activité post projets` ; sinon `Projets` si le code projet est non vide ; sinon `Autres activités`.
11. **Prestataire** : vrai si le `Nom` replié contient `prestataire`.
12. **Poste OBC** : `Hors Socle` si la classification est `Hors Socle` ; sinon l'objet de coût. C'est le rattachement d'une saisie au budget, utilisé par la Vue OBC et la projection.

Le rapport affiche, pour la classification, le socle, le code projet et l'étude, le nombre de lignes non vides ; et la liste des `Parent` non classés avec leur nombre de lignes et leurs JH, par JH décroissant (libellés masqués selon la section 7).

### 5. Lecture du budget OBC
- Le fichier doit avoir **exactement un onglet** (nom indifférent, `Feuil1` aujourd'hui) ; en-têtes en ligne 1, lus par nom : `Objet de Coût`, `JH INT`, `JH EXT`.
- Les montants sont du **texte** de la forme `NNN JH` (`866 JH`, `1 250 JH`, séparateur de milliers : espace, espace insécable ou espace fine insécable ; décimale éventuelle après une virgule ou un point ; casse de `JH` indifférente). Un nombre stocké tel quel est accepté. Une cellule vide vaut 0 (pas de budget AT pour cet objet). Toute autre valeur **arrête** la génération, avec l'objet de coût et la valeur brute.
- Une ligne entièrement vide est ignorée. Une ligne non vide sans objet de coût est la **ligne de total** : elle n'est pas un objet budgété ; si son total (`JH INT` + `JH EXT`) diffère de la somme recalculée des objets, à l'unité près, avertissement non bloquant ; la somme recalculée fait foi.
- Sortie, par objet de coût : budget interne, budget AT, budget total = interne + AT.

### 6. Contrôles de cohérence (bloquants)
Tout écart arrête la génération avec un message qui donne les deux valeurs comparées. Les sommes de JH sont comparées à 0,005 JH près.
- **Totaux JH** : le total JH interne de la table est égal au total JH interne des lignes non vides lues moins celui des lignes « Générique » exclues ; de même pour le JH AT.
- **Nombre de lignes** : lignes de la table = lignes de données lues − lignes vides − lignes « Générique ».
- **Groupes** : la somme des JH (interne + AT) des 14 groupes et du « Non classé » est égale au total de la table.
- **Catégories** : la somme des trois catégories est égale au total de la table, en nombre de lignes et en JH.

### 7. Commande, rapport et confidentialité des sorties
- La tâche `mise run generer` lance le contrôle des sources : sélection, contrôle des classeurs, table de faits, budget OBC, indicateurs de [SPEC-0002](0002-indicateurs-independants-des-filtres.md), contrôles.
- Rapport sur la sortie standard, avertissements et erreurs sur la sortie d'erreur. Code de sortie 0 si tout passe, non nul à la première erreur bloquante ; aucune sortie partielle.
- Le rapport donne aussi : l'empreinte SHA-256 des trois fichiers retenus et de la table des bascules, le premier et le dernier `annee_mois` de la table, et le nombre de collaborateurs distincts (au sens de l'`ID`).
- **Aucun nom ni identifiant de collaborateur** ne figure sur la sortie standard ni sur la sortie d'erreur : uniquement des comptes, des totaux, des rangs de règles, des pôles et des libellés d'activité ou de `Parent`. Aucun message ne reproduit une ligne entière, ni la valeur de `Nom` ou d'`ID`.
- **Masquage des libellés** : avant affichage, tout libellé issu des sources (`Parent` non classé, valeur brute citée dans un message, ou autre) est comparé, après repli, aux noms des collaborateurs de la table, à chacun de leurs mots de trois lettres ou plus, et à leurs identifiants. S'il en contient un, il est remplacé par `[libellé masqué : contient un nom]` ; les comptes et JH associés restent affichés. Précisions :
  - les noms et identifiants comparés sont ceux de toutes les lignes non vides du fichier de charges, lignes « Générique » comprises ;
  - les **mots** d'un nom sont les suites de caractères de mot (lettres, chiffres, `_`) du nom replié : `Dupont, Jeanne` donne `dupont` et `jeanne` ; seuls ceux de trois caractères ou plus sont cherchés ;
  - un identifiant est cherché en entier, jamais par morceaux ;
  - la correspondance est par mot entier **au sens des lettres** : le nom, le mot ou l'identifiant ne doit être ni précédé ni suivi d'une lettre ; un chiffre, `_` ou une ponctuation accolés ne le protègent pas (`Suivi_Dupont`, `Dupont2` sont masqués), une lettre accolée si (`Dupontel` n'est pas masqué : risque résiduel accepté, M-3).
- **Onglets, en-têtes et noms de fichiers** (décision n° 3 de [docs/securite/menaces.md](../securite/menaces.md)) : aucun nom réel de fichier, d'onglet ou d'en-tête n'apparaît non masqué dans le rapport ni dans aucun message. Les noms et identifiants ne sont connus qu'une fois lues les colonnes `ID` et `Nom` de l'onglet `Sciforma` ; d'où deux cas.
  - **Noms connus** : chaque nom d'onglet, chaque en-tête et chaque nom de fichier source cité dans le rapport ou dans un message passe par le même masqueur, avec les mêmes noms et identifiants (ceux du fichier de charges) :
    - budget OBC (colonnes présentes, CA-64) et planif (onglets présents, colonnes présentes, [SPEC-0002](0002-indicateurs-independants-des-filtres.md)), comme avant ;
    - fichier de charges : colonnes présentes du message « colonne manquante » quand `ID` et `Nom` sont présentes (CA-65) ;
    - nom du fichier retenu de chacune des trois sources, dans le rapport (CA-6) et dans les messages (CA-66) : un nom de fichier qui contient un nom de collaborateur, l'un de ses mots de trois lettres ou plus, ou un identifiant est remplacé en entier par `[libellé masqué : contient un nom]`.
  - **Messages neutres** (décision du 2026-11-24) : un message émis avant que les noms soient connus, ou quand l'onglet `Sciforma` ou l'une des colonnes `ID` et `Nom` manque, nomme la source par son **rôle** et cite la colonne ou l'onglet **attendu**, jamais le nom réel d'un fichier, d'un onglet ou d'un en-tête, même s'il ne contient aucun nom de collaborateur. Les rôles sont « fichier de charges » (`import_charges/`), « fichier planif » (`import_planif/`) et « fichier budget » (`import_OBC/`). Messages concernés, pour chacune des trois sources : dates proches et date future (section 1, CA-5, CA-54) ; taille, taille décompressée, format, dimensions de la feuille et formules (section 2, CA-63, CA-50, CA-51, CA-62, CA-52). Pour le fichier de charges : onglet `Sciforma` absent (CA-9) et colonne manquante quand `ID` ou `Nom` manque (CA-8). Les dossiers sources (CA-3, CA-4) restent cités : leurs noms sont fixés par l'outil, ils ne viennent pas des données.
- **Erreurs système de lecture d'une source** (révision du 2026-11-26) : quand l'accès à un fichier d'un dossier source échoue au niveau du système (`OSError` : droits refusés, fichier verrouillé par Excel sous Windows, fichier disparu entre la sélection et la lecture…), que ce fichier soit le fichier retenu ou un autre `.xlsx` examiné pendant la sélection, le message est **neutre** : il nomme la source par son rôle, ne cite ni le nom du fichier ni son chemin (le texte de l'`OSError` et son attribut `filename` ne sont jamais affichés), ni le type de l'erreur, et n'est accompagné d'aucune trace d'exécution Python (CA-69). Pour le fichier retenu, la ligne est « Erreur : `<rôle>` : accès impossible au fichier retenu ; vérifier qu'il n'est pas ouvert dans un autre programme (Excel) ou déplacé. » (décision du 2026-11-26), suivie de la conclusion de la commande s'il y en a une. Pour un autre `.xlsx` examiné pendant la sélection, le texte n'est pas fixé ; les mêmes interdits s'appliquent. Ce message est un message du contrôle des sources : dans `mise run generer`, il n'a pas de conclusion, comme les autres messages du contrôle des sources ; dans la présentation, il se termine par « Aucune présentation n'est écrite. » ([SPEC-0011](0011-presentation-powerpoint-du-mois.md), section 1) ; dans l'export individuel, par « Aucun export individuel écrit. » ([SPEC-0012](0012-export-individuel-par-collaborateur.md), section 1).
- **Fichiers d'entrée non nominatifs** : la règle précédente ne vise que les trois dossiers sources. Une erreur système de lecture d'un fichier d'entrée dont le nom est fixé par l'outil (liste d'exceptions anti-fuite, ressources du site comme `style.css`, table des bascules) continue de citer ce fichier, comme aujourd'hui ([SPEC-0012](0012-export-individuel-par-collaborateur.md) CA-54, CA-22 de cette spec).
- Tout texte issu d'un fichier et cité sur une sortie (ligne du rapport, avertissement, erreur) a ses caractères de contrôle et de format Unicode (catégories `C*`) remplacés par leur forme `\uXXXX`.

## Critères d'acceptation

### Sélection des fichiers
- **CA-1** : Dans un dossier source contenant plusieurs `.xlsx`, le fichier retenu est celui dont la date de modification est la plus récente, quel que soit son nom.
- **CA-2** : Un fichier dont le nom commence par `~$`, ou dont l'extension n'est pas `.xlsx`, n'est jamais retenu, même s'il est le plus récent ; un fichier en `.XLSX` est retenu comme un `.xlsx`.
- **CA-3** : Si un dossier source est absent, la commande s'arrête avec un code de sortie non nul et un message qui cite ce dossier.
- **CA-4** : Si un dossier source ne contient aucun `.xlsx` exploitable, la commande s'arrête avec un code de sortie non nul et un message qui cite ce dossier.
- **CA-5** : Si un autre `.xlsx` du dossier a une date de modification à 300 secondes ou moins de celle du fichier retenu, un avertissement nomme la source par son rôle (« fichier de charges », « fichier planif » ou « fichier budget »), sans citer le nom d'aucun des fichiers concernés ; le plus récent reste retenu et la commande continue ; à 301 secondes, aucun avertissement.
- **CA-6** : Le rapport affiche, pour chacune des trois sources, le nom du fichier retenu et sa date de modification.

### Lecture du fichier de charges
- **CA-7** : Deux fichiers de charges identiques à l'ordre des colonnes près, l'un avec des colonnes supplémentaires, produisent la même table de faits.
- **CA-8** : Si une ou plusieurs colonnes attendues manquent au fichier de charges, la commande s'arrête ; le message cite chaque colonne attendue manquante. Quand `ID` et `Nom` sont présentes, il cite aussi la liste des colonnes présentes, masquées selon CA-65. Quand `ID` ou `Nom` manque, il nomme le « fichier de charges » et ne cite aucune colonne présente : avec la colonne `ID` absente et un en-tête présent `Entete_Zorglub`, la sortie d'erreur cite `ID` et ne contient pas `Zorglub`.
- **CA-9** : Si l'onglet `Sciforma` est absent du fichier de charges, la commande s'arrête ; le message nomme le « fichier de charges » et cite l'onglet attendu `Sciforma`, sans citer aucun onglet présent : avec un seul onglet nommé `Onglet_Zorglub`, la sortie d'erreur ne contient pas `Zorglub`.
- **CA-10** : Une ligne dont toutes les cellules sont vides ou blanches est ignorée sans erreur et comptée dans le rapport.
- **CA-11** : Une ligne non vide dont `Nb JH interne` ou `Nb JH AT` est vide ou non numérique arrête la commande ; le message cite le numéro de ligne Excel, la colonne et la valeur brute. Aucune table n'est produite.
- **CA-12** : Une ligne non vide dont `ANNEE` ou `MOIS` n'est pas un entier, ou dont `MOIS` est hors de 1 à 12, arrête la commande avec le numéro de ligne, la colonne et la valeur brute.
- **CA-13** : Une ligne non vide dont `ID`, `Nom`, `Activité` ou `Parent` est vide arrête la commande avec le numéro de ligne et la colonne.
- **CA-14** : Une ligne avec `ANNEE` = `2026.0` et `MOIS` = `3.0` (nombres) a pour année-mois `2026-03` ; avec `ANNEE` = `"2026"` et `MOIS` = `"11"` (texte), `2026-11`.
- **CA-15** : Deux saisies de janvier 2026 et de janvier 2027 donnent deux lignes d'année-mois `2026-01` et `2027-01`.
- **CA-16** : Un `Parent` lu `"  PIN-1 Instance  "` est stocké `"PIN-1 Instance"` ; il en va de même pour toute colonne texte lue.
- **CA-17** : La table de faits contient exactement les 19 colonnes listées dans Interfaces et données ; aucune valeur des colonnes `Prénom`, `email`, `Secteur` ou `Activité CAEI` du fichier n'y figure.

### Règles de classement
- **CA-18** : Une ligne dont le `Nom` contient `Générique`, `generique` ou `GENERIQUE`, en début, au milieu ou en fin, est absente de la table ; le rapport donne le nombre de lignes exclues et leurs JH interne et AT.
- **CA-19** : Pour une règle de bascule de `A.5.0.0` vers `A.5.2.1`, une ligne d'un collaborateur visé dont le pôle est `A.5.0.0` a pour pôle `A.5.2.1`.
- **CA-20** : Pour la même règle, une ligne d'un collaborateur visé dont le pôle est `A.5.1.0`, et une ligne d'un collaborateur non visé dont le pôle est `A.5.0.0`, gardent leur pôle.
- **CA-21** : Le rapport donne, pour chaque règle de bascule, le nombre de lignes reclassées, y compris quand il vaut 0.
- **CA-22** : Si la table des bascules est introuvable ou illisible, la commande s'arrête avec un message qui cite son emplacement attendu.
- **CA-23** : Classification : objet de coût `P26-104` → `Hors Socle` ; `P26-1045` → vide ; `ARCH-PRARCH` et `prarch` → `PRARCH` ; `ARCURB` → vide.
- **CA-24** : Socle : activité `8-4 Socle commun` → vrai ; `18-4 Autre` et `7-4 Autre` → faux.
- **CA-25** : Code projet : activité `P26-104 Refonte du portail` → `P26-104` ; `PXX-YYY Projet Alpha` → `PXX-YYY` ; `Pxxx-DAOS-01 Cadrage` → `Pxxx-DAOS-01` ; `Suivi P26-104` et `1-3 Étude de faisabilité` → vide.
- **CA-26** : Clé projet : `P26-104 Lot 1` et `P26-104 Lot 2` ont la même clé `P26-104` ; `PXX-YYY Alpha suivi` et `PXX-YYY Beta` ont des clés différentes, `PXX-YYY Alpha` et `PXX-YYY Beta`.
- **CA-27** : Étude : activité `1-3 Étude de faisabilité` → la valeur `1-3 Étude de faisabilité` ; `1-4 Étude` et `12-3 Étude` → vide.
- **CA-28** : CDV : `Parent` `9 - Architecture transverse` → CDV 9 et groupe `CDV` ; `6 -  Gestion` → CDV 6 ; `PIN-1 Instance` → aucune CDV.
- **CA-29** : Groupe par préfixe replié : `PIN-1 Instance`, `pin 2` et `Pin3` → `PIN` ; `ACTIVITÉS   diverses` → `Activité diverses` ; `RI-4 Gouvernance` et `RI-5 Comités` → `Gouvernance du département`.
- **CA-30** : Avec une table de groupes de test où les préfixes `act` (groupe A) et `activites type run` (groupe B) conviennent tous deux, `Activités type RUN` est rattaché au groupe B, quel que soit l'ordre des deux entrées dans la table.
- **CA-31** : Un `Parent` sans correspondance (`RAF Exemple`) a un groupe vide ; le rapport le liste avec son nombre de lignes et ses JH.
- **CA-32** : Catégorie : une ligne du groupe `Activité post projets` est en `Activités projets terminés`, même si son activité commence par un code projet ; une ligne hors de ce groupe avec un code projet est en `Projets` ; toute autre ligne est en `Autres activités`.
- **CA-33** : Prestataire : `Prestataire, abc_at_0001` et `PRESTATAIRE externe` → vrai ; `Dupont, Jeanne` → faux.
- **CA-34** : Poste OBC : une ligne classée `Hors Socle` a pour poste `Hors Socle`, quel que soit son objet de coût ; une ligne d'objet de coût `ARCURB` non classée `Hors Socle` a pour poste `ARCURB`.

### Budget OBC
- **CA-35** : Les montants `866 JH`, `1 250 JH` (espace normale), `1 250 JH` (espace insécable U+00A0), `1 250 JH` (espace fine insécable U+202F), `12,5 JH`, `40 jh` et le nombre `300` sont lus 866, 1250, 1250, 1250, 12,5, 40 et 300.
- **CA-36** : Une cellule `JH EXT` vide vaut 0 ; le budget total de l'objet est égal à son budget interne.
- **CA-37** : Un montant non reconnu (`environ 300`) arrête la commande ; le message cite l'objet de coût et la valeur brute.
- **CA-38** : La ligne sans objet de coût n'apparaît pas parmi les objets budgétés ; si son total diffère de plus d'une unité de la somme recalculée, un avertissement non bloquant donne les deux valeurs et le budget retenu est la somme recalculée.
- **CA-39** : Un fichier budget à deux onglets, ou auquel manque l'une des colonnes `Objet de Coût`, `JH INT`, `JH EXT`, arrête la commande avec un message qui le dit.

### Contrôles de cohérence et commande
- **CA-40** : Quand le total JH interne (ou AT) de la table diffère de plus de 0,005 JH du total lu moins le total « Générique », la commande s'arrête avec un message qui donne les deux valeurs.
- **CA-41** : Quand le nombre de lignes de la table diffère des lignes lues moins les lignes vides et « Générique », la commande s'arrête avec un message qui donne les deux valeurs.
- **CA-42** : Quand la somme des groupes et du « Non classé » diffère de plus de 0,005 JH du total de la table, la commande s'arrête avec un message qui donne les deux valeurs.
- **CA-43** : Quand la somme des trois catégories diffère du total de la table, en lignes ou de plus de 0,005 JH, la commande s'arrête avec un message qui donne les valeurs.
- **CA-44** : Sur un jeu synthétique cohérent, la commande sort avec le code 0 ; son rapport donne le nombre de lignes lues, de lignes vides ignorées, de lignes « Générique » exclues, de lignes de la table, et les totaux JH interne et AT.
- **CA-45** : Toute erreur bloquante produit un code de sortie non nul et un message sur la sortie d'erreur.
- **CA-46** : Sur un jeu synthétique dont les noms et identifiants de collaborateurs sont connus, aucun d'eux n'apparaît dans la sortie standard ni dans la sortie d'erreur de la commande.

### Sécurité (modèle de menaces)
- **CA-47** (M-2) : Le rapport désigne chaque règle de bascule par son rang et ses pôles de départ et d'arrivée ; ni son libellé ni les identifiants des collaborateurs visés n'apparaissent sur la sortie standard ou d'erreur.
- **CA-48** (M-3) : Dans le rapport et les messages, un libellé (`Parent` non classé ou autre) qui contient, après repli, un nom de collaborateur de la table, l'un de ses mots de trois lettres ou plus, ou un identifiant est remplacé par `[libellé masqué : contient un nom]` ; son nombre de lignes et ses JH restent affichés.
- **CA-49** (M-3) : Quand une erreur bloquante porte sur une ligne d'un collaborateur connu du jeu de test (JH non numérique, mois hors 1-12, `Activité` vide), ni son nom ni son identifiant n'apparaissent sur la sortie standard ou d'erreur ; aucun message ne reproduit une ligne entière.
- **CA-50** (M-4) : Un fichier source dont la taille décompressée totale dépasse 200 Mo, ou dont le taux de compression dépasse 100, arrête la commande avant toute lecture du classeur ; le message nomme la source par son rôle et donne la taille décompressée, sans citer le nom du fichier.
- **CA-51** (M-5) : Un fichier source qui n'est pas un classeur xlsx valide (texte renommé, archive tronquée) arrête la commande avec un code non nul et un message qui nomme la source par son rôle, sans citer le nom du fichier, sans trace d'exécution Python.
- **CA-52** (M-6) : Une cellule contenant une formule dans une colonne lue du fichier de charges ou du budget OBC arrête la commande ; le message nomme la source par son rôle et donne le numéro de ligne et la colonne sous son nom attendu, sans citer le nom du fichier.
- **CA-53** (M-7) : Le rapport donne l'empreinte SHA-256 de chacun des trois fichiers retenus et de la table des bascules, le premier et le dernier `annee_mois` de la table, et le nombre de collaborateurs distincts.
- **CA-54** (M-7) : Un fichier retenu dont la date de modification est postérieure à l'heure d'exécution (horloge fixée par le test) déclenche un avertissement non bloquant qui nomme la source par son rôle, sans citer le nom du fichier.
- **CA-55** (M-8) : La table des bascules est refusée (arrêt, message citant le rang de la règle et le champ en cause) si une règle n'a pas de pôle de départ, de pôle d'arrivée ou de collaborateur visé, si un pôle n'a pas la forme `X.N.N.N`, si un identifiant n'est pas un texte, ou si une clé est inconnue.
- **CA-56** (M-8) : Si un identifiant visé par une règle n'apparaît dans aucune ligne, un avertissement non bloquant donne le rang de la règle et le nombre d'identifiants absents, sans les citer.
- **CA-57** (M-9) : `git check-ignore` confirme que `config/bascules_pole.toml` est ignoré et que `config/bascules_pole.exemple.toml` ne l'est pas ; l'exemple ne contient que des identifiants fictifs.
- **CA-58** (M-10) : `git ls-files` ne renvoie aucun fichier `.xlsx` ni `.xlsm` ; les tests construisent leurs classeurs dans un dossier temporaire.

### Règles complémentaires
- **CA-59** : Pour une règle de bascule visant l'identifiant `abc_at_0001`, une ligne d'identifiant `abc_at_00012` ou `xabc_at_0001`, au pôle de départ, garde son pôle.
- **CA-60** : Une ligne dont `Nb JH interne` vaut `-1.5` est conservée dans la table avec `jh_interne` = -1,5, sans erreur ni avertissement, et entre dans les totaux.
- **CA-61** : Deux lignes de même `ID` (`zzz_0001`) et de `Nom` différents (`Exemple, Alice` et `EXEMPLE Alice`) comptent pour un seul collaborateur distinct dans le rapport.

### Bornes de lecture et masquage (révision du 2026-11-23)
- **CA-62** (M-4) : Une feuille lue dont le nombre de lignes multiplié par le nombre de colonnes dépasse 10 000 000 (une seule cellule placée très loin suffit) arrête la commande avant tout parcours de ses lignes ; le message nomme la source par son rôle et cite la borne de 10 000 000 cellules, sans citer le nom du fichier ; aucune table n'est produite. La borne s'applique à la feuille lue de chacun des trois fichiers.
- **CA-63** (M-4) : Un fichier source retenu de plus de 200 000 000 octets arrête la commande sans être ni ouvert ni lu : un double qui enregistre les ouvertures du fichier (`open`, `Path.open`, `Path.read_bytes` ou équivalent) n'en relève aucune sur ce fichier, la taille étant obtenue par le système de fichiers (`stat`) ; le message est « fichier de charges : taille supérieure au maximum de 200 Mo ; fichier non lu. » pour le fichier de charges, et le même avec « fichier planif » ou « fichier budget » pour les deux autres sources ; il ne cite pas le nom du fichier.
- **CA-64** (M-3) : Quand une colonne attendue manque au budget OBC et qu'un en-tête présent cite un collaborateur du jeu de test, le message remplace cet en-tête par `[libellé masqué : contient un nom]` ; ni le nom ni l'identifiant n'apparaissent sur la sortie standard ou d'erreur.

### Masquage du fichier de charges et conservation des exports (révision du 2026-11-24)
- **CA-65** (M-3) : Quand la colonne `Activité` manque au fichier de charges, que les colonnes `ID` et `Nom` sont présentes et remplies, et qu'un en-tête présent est `Suivi Dupont` alors que `Dupont, Jeanne` est un collaborateur du jeu de test, le message de colonne manquante cite les autres colonnes présentes et remplace cet en-tête par `[libellé masqué : contient un nom]` ; `Dupont` n'apparaît ni sur la sortie standard ni sur la sortie d'erreur.
- **CA-66** (M-3) : Sur un jeu sans avertissement de sélection où le fichier de charges retenu s'appelle `Charges_Dupont.xlsx` et où `Dupont, Jeanne` est un collaborateur du jeu de test, le rapport donne `[libellé masqué : contient un nom]` à la place du nom de ce fichier, avec sa date de modification et son empreinte ; une erreur bloquante de conversion sur une ligne de ce fichier (CA-11) le cite de la même façon ; `Dupont` n'apparaît ni sur la sortie standard ni sur la sortie d'erreur. Il en va de même pour un fichier budget ou planif retenu nommé `Budget_Dupont.xlsx` ou `Planif_Dupont.xlsx`.
- **CA-67** : Après une exécution réussie, comme après une exécution arrêtée par une erreur bloquante, les dossiers `import_charges/`, `import_planif/` et `import_OBC/` contiennent exactement les mêmes fichiers qu'avant, avec le même contenu et la même date de modification, anciens exports compris.

### Messages neutres (révision du 2026-11-24)
- **CA-68** (M-3) : Les fichiers retenus s'appellent `Charges_Zorglub.xlsx`, `Planif_Zorglub.xlsx` et `Budget_Zorglub.xlsx`, `Zorglub` n'étant ni un nom, ni un mot de nom, ni un identifiant du jeu de test. Dans chacune des situations de CA-5, CA-8 (colonne `ID` absente), CA-9, CA-50, CA-51, CA-52, CA-54, CA-62 et CA-63, provoquée sur chacune des sources que le critère vise, la sortie d'erreur contient le rôle de la source en cause (« fichier de charges », « fichier planif » ou « fichier budget ») et ne contient pas `Zorglub`.

### Erreurs système et taille avant lecture (révision du 2026-11-26)
- **CA-69** (M-3) : Les fichiers retenus s'appellent `Charges_Zorglub.xlsx`, `Planif_Zorglub.xlsx` et `Budget_Zorglub.xlsx`. Pour chacune des trois sources, et pour chacune des erreurs `PermissionError` et `FileNotFoundError` levées par un double à l'ouverture du fichier retenu, l'exception portant le chemin complet de ce fichier dans son attribut `filename` : la commande sort avec le code 1 ; la sortie d'erreur contient la ligne « Erreur : `<rôle>` : accès impossible au fichier retenu ; vérifier qu'il n'est pas ouvert dans un autre programme (Excel) ou déplacé. », où `<rôle>` est « fichier de charges », « fichier planif » ou « fichier budget » ; ni la sortie standard ni la sortie d'erreur ne contiennent `Zorglub`, le chemin du fichier, `PermissionError` ni `FileNotFoundError` ; aucune trace d'exécution Python n'apparaît ; aucune page n'est écrite. Le critère vaut pour les trois commandes, cette ligne étant suivie de leur conclusion : `mise run generer`, aucune (la ligne se termine par « ou déplacé. ») ; la présentation ([SPEC-0011](0011-presentation-powerpoint-du-mois.md)), une espace et « Aucune présentation n'est écrite. », sans fichier `.pptx` écrit ; l'export individuel ([SPEC-0012](0012-export-individuel-par-collaborateur.md)), une espace et « Aucun export individuel écrit. », sans fichier écrit dans `individuel/`. Quand l'erreur est levée par le double à la lecture de la taille (`stat`) d'un autre `.xlsx` du dossier, nommé `Ancien_Zorglub.xlsx`, pendant la sélection, le code de sortie, la présence du rôle, l'absence de `Zorglub`, du chemin, du type d'erreur et de trace Python, et la conclusion sont les mêmes.
- **CA-70** (M-4) : Quand un double fait renvoyer à `stat` une taille de 200 000 000 octets au plus pour le fichier retenu, alors que la lecture de ce fichier fournit plus de 200 000 000 octets (fichier qui a grossi entre le contrôle et la lecture), la commande s'arrête avec le message de CA-63 pour la source concernée ; au plus 200 000 001 octets du fichier sont lus ; aucune page n'est écrite.

## Cas limites et erreurs
- **Fichier ouvert dans Excel** pendant la commande : la lecture ne modifie jamais un fichier source.
- **Lignes « Générique » à 0 JH** : dans l'export actuel, toutes portent 0 JH ; l'exclusion reste nécessaire pour les comptages (lignes, collaborateurs).
- **Activité rattachée à deux `Parent`** (reclassement en cours d'année, un cas dans l'export actuel) : chaque ligne garde son propre `Parent` ; la manière d'afficher un projet reclassé relève de la Vue Projet.
- **Ligne à 0 JH interne et 0 JH AT** : conservée dans la table (elle compte dans le nombre de lignes et dans le dernier mois des données).
- **Nouveau contrat d'un prestataire** : son nouvel identifiant n'est visé par aucune règle tant que l'utilisateur ne l'ajoute pas à la table des bascules (identifiants exacts) ; l'ancien identifiant, absent des données, déclenche l'avertissement de CA-56.

## Services
| Service | Changement |
|---|---|
| SRV-001 — Sélectionner les fichiers sources | créé |
| SRV-002 — Construire la table de faits | créé |
| SRV-003 — Lire le budget OBC | créé |
| SRV-005 — Contrôler les sources (commande) | créé |

## Interfaces et données

### Table de faits
Une ligne par saisie retenue, 19 colonnes. Les colonnes **nominatives** sont regroupées et marquées comme telles. Retirer ces colonnes ne suffit pas à rendre la table anonyme (ré-identification possible dans les petits pôles, menace M-15) : la composition de la version publique (colonnes retenues, agrégation éventuelle) est décidée par la spec du squelette du site.

| Colonne | Type | Origine | Nominative |
|---|---|---|---|
| `annee_mois` | texte `AAAA-MM` | `ANNEE`, `MOIS` | non |
| `id_collaborateur` | texte | `ID` (identifiant du collaborateur) | **oui** |
| `nom` | texte | `Nom` (affichage) | **oui** |
| `est_prestataire` | booléen | règle 11 | non |
| `pole` | texte, format source (`A.5.2.1`) | `Pôle Ogur` après bascule | non |
| `parent` | texte | `Parent` | non |
| `cdv` | entier ou vide | règle 8 | non |
| `groupe_activite` | texte ou vide (« Non classé ») | règle 9 | non |
| `categorie` | `Projets` \| `Activités projets terminés` \| `Autres activités` | règle 10 | non |
| `activite` | texte | `Activité` | non |
| `objet_cout` | texte ou vide | `OBJET DE COÛT` | non |
| `classification` | `Hors Socle` \| `PRARCH` \| vide | règle 3 | non |
| `poste_obc` | texte ou vide | règle 12 | non |
| `socle` | booléen | règle 4 | non |
| `code_projet` | texte ou vide | règle 5 | non |
| `cle_projet` | texte ou vide | règle 6 | non |
| `etude` | texte ou vide | règle 7 | non |
| `jh_interne` | décimal, négatif possible | `Nb JH interne` | non |
| `jh_at` | décimal, négatif possible | `Nb JH AT` | non |

Les JH sont conservés tels que lus, sans arrondi ; l'arrondi d'affichage est unique, côté JS ([ADR-0002](../decisions/0002-refonte-table-de-faits-python-et-site-statique.md)).

### Budget OBC
Une entrée par objet de coût : `objet_cout`, `budget_interne`, `budget_at`, `budget_total`.

### Table des bascules de pôle
- Fichier TOML `config/bascules_pole.toml`, **hors dépôt** (ignoré par git), lu avec `tomllib`. Absent ou illisible : arrêt (CA-22).
- Exemple commité : `config/bascules_pole.exemple.toml`, qui fixe les noms des clés et n'emploie que des identifiants manifestement fictifs.
- Chaque règle, dans l'ordre du fichier (son rang), porte : un libellé facultatif, à l'usage du seul lecteur du fichier et jamais affiché ; un pôle de départ et un pôle d'arrivée de forme `X.N.N.N` ; une liste non vide d'identifiants exacts, en texte. Toute autre clé est refusée (CA-55).

## Impacts
- **Sécurité et données personnelles** : la table de faits contient des noms et des identifiants de collaborateurs, la table des bascules désigne des personnes. Menaces traitées : M-1 à M-11 de [docs/securite/menaces.md](../securite/menaces.md). Leurs mesures sont les critères CA-47 à CA-58, complétés par CA-62 à CA-70 ; s'y ajoutent les colonnes personnelles non lues (`Prénom`, `email`), les colonnes nominatives isolées et le rapport sans nom (CA-46). M-1 (lecture des données réelles par les agents) et M-11 (mentions nominatives dans le commit initial) relèvent de la revue et d'une décision de l'utilisateur, pas d'un test.
- **Tests** : uniquement des classeurs synthétiques construits par les tests dans un dossier temporaire, jamais un export réel ni un classeur binaire suivi par git (CA-58) ; noms et identifiants manifestement fictifs ; dates de modification et heure d'exécution fixées par le test, sans horloge réelle.
- **Dépendances** : `openpyxl` et `types-openpyxl` sont déjà déclarées ([ADR-0002](../decisions/0002-refonte-table-de-faits-python-et-site-statique.md)). Le TOML se lit avec `tomllib`, l'examen de l'archive avec `zipfile`, l'empreinte avec `hashlib`, tous de la bibliothèque standard : aucune dépendance nouvelle.
- **Configuration** : ajout de la tâche `mise run generer` et de l'exemple `config/bascules_pole.exemple.toml` ; `config/bascules_pole.toml` est déjà ignoré par git.
- **Architecture** : la vue Conteneurs de `docs/architecture/` se crée avec le premier code de la refonte ([ADR-0002](../decisions/0002-refonte-table-de-faits-python-et-site-statique.md)).

## Questions ouvertes
Aucune.

## Historique des révisions
| Date | Changement |
|---|---|
| 2026-11-26 | Revue de code : l'erreur système de lecture d'une source (`OSError`) citait le chemin complet du fichier, contrairement à la règle des messages neutres. Section 7 complétée (erreurs système de lecture neutres, source nommée par son rôle, conclusion de la commande ; fichiers d'entrée non nominatifs toujours cités, cohérent avec [SPEC-0012](0012-export-individuel-par-collaborateur.md) CA-54) ; CA-69 ajouté. Section 2 : contrôle de taille avant toute ouverture du fichier, lecture bornée maintenue ; CA-63 précisé (aucune ouverture du fichier trop gros), CA-70 ajouté (fichier qui grossit entre le contrôle et la lecture). Décisions de l'utilisateur du même jour : texte du message fixé, sans type d'erreur et avec un conseil (« … accès impossible au fichier retenu ; vérifier qu'il n'est pas ouvert dans un autre programme (Excel) ou déplacé. ») ; pas de conclusion ajoutée dans `mise run generer` ; phrase de [SPEC-0012](0012-export-individuel-par-collaborateur.md) section 1 corrigée ; questions ouvertes closes. |
| 2026-11-24 | Décision de l'utilisateur sur les messages émis avant que les noms soient connus : messages neutres, qui nomment la source par son rôle (« fichier de charges », « fichier planif », « fichier budget ») et citent la colonne ou l'onglet attendu, jamais un nom réel de fichier, d'onglet ou d'en-tête (sections 1, 2, 3 et 7) ; CA-5, CA-8, CA-9, CA-50, CA-51, CA-52, CA-54, CA-62 et CA-63 reformulés, CA-68 ajouté ; masquage des noms de fichiers des trois sources confirmé (CA-66 inchangé) ; question ouverte close. |
| 2026-11-24 | Décisions de sécurité n° 1, 2 b et 3 reportées : conservation des exports laissée à l'utilisateur, la commande ne modifiant jamais `import_*/` (Hors périmètre, CA-67) ; résidu mémoire M-4 accepté (section 2) ; onglets, en-têtes et noms des fichiers sources masqués comme ceux du budget et du planif, limite connue retirée (section 7, CA-65, CA-66) ; trois questions ouvertes closes, une nouvelle sur les messages émis avant que les noms soient connus. |
| 2026-11-23 | Révision groupée : bornes M-4 de la taille du fichier (200 Mo) et des dimensions de feuille (10 000 000 cellules) décrites et inscrites en CA-62 et CA-63, résidu mémoire consigné ; conservation des exports hors périmètre, question ouverte ; règles du masquage précisées (mots, identifiant entier, frontière sur les lettres, caractères de contrôle), masquage des onglets et en-têtes du budget et du planif (CA-64) et limite des onglets et en-têtes du fichier de charges consignée ; liste `adr` du front matter sur une ligne. |
