# Guide d'utilisation

Ce guide s'adresse à la personne qui produit chaque mois les indicateurs du département d'architecture. Il ne demande aucune connaissance du code. Le détail des règles est dans les spécifications (`docs/specs/`) et dans les capacités ([Sources et table de faits](capacites/sources-et-table-de-faits.md), [Restitution des indicateurs](capacites/restitution-des-indicateurs.md)).

## 1. Installation (une fois)

Prérequis : Git et [mise](https://mise.jdx.dev) installés sur le poste, et un clone du dépôt. Les pages produites s'ouvrent dans un navigateur récent (Edge ou Chrome, cibles de l'[ADR-0007](decisions/0007-exports.md)).

```sh
mise run setup      # installe Python, uv et les outils du projet (dont ceux de développement), active les contrôles Git
```

Puis, une seule fois, créer la configuration locale à partir des exemples versionnés :

| Fichier réel (jamais commité) | Modèle | Rôle |
|---|---|---|
| `config/bascules_pole.toml` | `config/bascules_pole.exemple.toml` | reclasse les saisies de collaborateurs désignés d'un pôle vers un autre |
| `config/exceptions_antifuite.toml` (facultatif) | `config/exceptions_antifuite.exemple.toml` | mots courants qui sont aussi des noms de famille, à ne pas signaler par le scan anti-fuite |

Ces deux fichiers désignent des personnes : ils sont ignorés par Git et ne se transmettent pas.

## 2. Chaque mois : déposer les exports Sciforma

Déposer chaque export dans son dossier, à la racine du projet :

| Dossier | Contenu |
|---|---|
| `import_charges/` | export des charges Sciforma (onglet `Sciforma`) |
| `import_planif/` | export de planification |
| `import_OBC/` | budget OBC |

- L'outil retient, dans chaque dossier, le `.xlsx` **le plus récent**. Les anciens exports peuvent rester : ils ne sont jamais lus, modifiés ni supprimés. Les ranger ou les effacer revient à l'utilisateur.
- Fermer les fichiers dans Excel avant de lancer une commande.
- Un fichier de plus de 200 Mo est refusé.

## 3. Produire les livrables

| Commande | Produit | Diffusion |
|---|---|---|
| `mise run generer` | `sortie/nominatif/Indicateurs_ARCH_<AAAA-MM>_NOMINATIF.html` et `sortie/public/Indicateurs_ARCH_<AAAA-MM>_PUBLIC.html` | **nominative** : usage interne restreint ; **publique** : diffusable |
| `mise run presentation` | `sortie/public/Presentation_Departement_<AAAA-MM>.pptx` (5 diapositives, graphiques natifs, notes d'analyse) | diffusable (données publiques) |
| `mise run presentation -- --mois 2026-09 --cumul` | la présentation d'un mois donné, en cumul depuis janvier (`…_cumul.pptx`) | diffusable |
| `mise run individuel -- --collaborateur <identifiant>` | `sortie/individuel/Indicateurs_<nom>_<AAAA-MM>_PERSONNEL.html` | **à remettre au seul collaborateur concerné** |
| `mise run individuel -- --tous` | un fichier `_PERSONNEL` par collaborateur interne, plus `Lot_individuel_<AAAA-MM>_NOMINATIF.zip` et `Correspondance_individuel_<AAAA-MM>_NOMINATIF.txt` | chaque page à son titulaire ; l'archive et la correspondance **ne se remettent jamais** |

Chaque page HTML est un fichier unique et autonome : elle s'ouvre dans un navigateur, sans serveur ni connexion. Elle contient six vues (Département, CDV, Projet, OBC, Collaborateur, Prestataire ; la version publique n'a pas les vues nominatives). Depuis la page, chaque graphique s'exporte en image (PNG) et la plupart des tableaux et panneaux en Excel (pas le classement ni le croisement prestataire × projet) ; un export de la page nominative porte la mention « NOMINATIF — usage interne ».

L'identifiant passé à `--collaborateur` est comparé sans tenir compte de la casse ni des espaces. Les prestataires n'ont pas d'export individuel. Le fichier de correspondance se lit dans un éditeur de texte, pas dans un tableur.

Pour vérifier une présentation ou une page individuelle sans données réelles : `mise run presentation:apercu`, `mise run individuel:apercu` (jeu synthétique, rien n'est écrit dans le dépôt).

### Noms et conservation des fichiers produits

- `<AAAA-MM>` est le **dernier mois des données** (pas la date du jour), le même pour tous les fichiers d'une génération. Relancer une commande sur le même mois remplace les fichiers de ce mois ; ceux des mois précédents s'accumulent dans `sortie/`, à ranger ou effacer soi-même.
- Avec `--tous`, l'archive et le fichier de correspondance du mois sont supprimés au début du traitement puis réécrits à la fin. L'archive et la correspondance `_NOMINATIF` servent au seul envoi des pages : les détruire une fois les pages remises.
- Code de sortie : `0` si la commande a tout écrit, `1` sinon.

## 4. Ce que garantit l'outil

- **Contrôle avant écriture** : chaque commande construit et contrôle tout en mémoire avant d'écrire. Une erreur dans les sources, la configuration ou les contrôles n'écrit aucun fichier, et les livrables précédents restent en place. Deux exceptions :
  - `mise run generer` remplace la page publique en premier : si le remplacement de la page nominative échoue ensuite, la page publique est déjà remplacée, et le message le dit ;
  - `mise run individuel` : une page dont le scan ou l'écriture échoue n'est pas écrite (l'ancienne reste), les autres le sont ; la commande se termine alors par « Export individuel incomplet : voir le rapport. ».
- **Version publique agrégée** : un pôle qui compte moins de 3 collaborateurs un mois donné est regroupé dans « Autres pôles » ce mois-là. Un mois où le département entier compte moins de 3 collaborateurs n'est pas publié : il n'apparaît ni dans la page publique ni dans la présentation, et l'en-tête de la page publique ainsi que le rapport le signalent (« Mois non publiés : … »).
- **Scan anti-fuite** : la page publique et la présentation ne doivent contenir le nom ni l'identifiant d'aucun collaborateur ; une correspondance arrête la commande. Une page individuelle ne doit contenir que son titulaire ; une correspondance avec un autre collaborateur empêche l'écriture de cette seule page.
- **Rapport sans nom** : le rapport affiché à la fin (fichiers retenus avec leur date et leur empreinte SHA-256, compteurs, fichiers écrits avec leur taille et leur empreinte, mois non publiés, traces de la liste d'exceptions) ne cite aucun nom ni identifiant ; il peut être copié dans un ticket. Les empreintes permettent de prouver quel export a produit quel livrable.

## 5. Configuration

### Bascules de pôle (`config/bascules_pole.toml`)
- Le fichier est **obligatoire** : absent, la commande s'arrête (« Table des bascules introuvable ou illisible… »). Un fichier sans aucune règle est accepté.
- Chaque règle reclasse les saisies dont le pôle est `pole_depart` et l'identifiant (colonne `ID` de l'export de charges, comparé exactement) figure dans `identifiants`, vers `pole_arrivee`. La première règle applicable s'applique. Format détaillé dans l'exemple versionné.
- À mettre à jour quand un collaborateur change d'équipe sans que Sciforma le reflète. Un identifiant de la table absent des données donne un avertissement, sans arrêt.

### Liste d'exceptions du scan (`config/exceptions_antifuite.toml`)
- Facultative. Une seule clé, `mots_exceptes` : liste de mots d'au moins trois lettres, un mot par entrée (casse et accents ignorés).
- Une entrée neutralise seulement la recherche d'un **mot de nom** qui est aussi un mot courant (un nom de famille qui est aussi un nom commun, présent dans un libellé de projet). Un nom complet, un identifiant ou un trigramme de prestataire n'est jamais exceptable : il arrête toujours.
- Le mot « prestataire » fait partie des noms des prestataires (« Prestataire, xxx_at_NNNN ») : un libellé comme « Suivi prestataire » arrête la commande, sauf s'il est ajouté à la liste.
- Le rapport donne le nombre d'entrées, l'empreinte du fichier et le nombre de correspondances neutralisées, sans jamais citer un mot.

## 6. Messages

Les messages d'erreur se terminent par ce qui a été fait (« Aucune présentation n'est écrite. », « Aucun export individuel écrit. »…). Ils ne citent jamais le nom d'un fichier source, qui peut contenir le nom d'une personne : ils désignent la source par son rôle (« fichier de charges », « fichier planif », « fichier budget »).

### Erreurs (rien n'est écrit)

| Message | Que faire |
|---|---|
| « fichier de charges : accès impossible au fichier retenu ; vérifier qu'il n'est pas ouvert dans un autre programme (Excel) ou déplacé. » (ou fichier planif, fichier budget) | fermer le fichier dans Excel, vérifier qu'il est toujours dans son dossier, relancer |
| dossier source absent ou aucun `.xlsx` exploitable | déposer l'export dans le bon dossier (section 2) |
| colonne ou onglet attendu absent | l'export n'a pas le format attendu : refaire l'export Sciforma avec la vue habituelle |
| taille supérieure au maximum de 200 Mo, classeur trop volumineux, formule dans une colonne lue | vérifier qu'il s'agit du bon export, enregistré tel que Sciforma le produit |
| arrêt par le scan anti-fuite | un libellé contient le nom ou l'identifiant d'un collaborateur : corriger le libellé dans Sciforma ; si c'est un mot de nom qui est aussi un mot courant, l'ajouter à la liste d'exceptions (section 5) |
| « Mois invalide : attendu AAAA-MM. » | corriger l'option `--mois` (ex. `2026-09`) |
| « Aucune donnée pour Septembre 2026. » | ce mois n'est pas dans les exports |
| « Septembre 2026 n'est pas publié dans la version publique. » / « Aucun mois publié. » | le département compte moins de 3 collaborateurs ce mois-là : pas de présentation possible |
| « Collaborateur inconnu » | l'identifiant n'a aucune saisie dans l'export de charges ; vérifier l'identifiant Sciforma |
| « Les prestataires n'ont pas d'export individuel. » | normal : seuls les collaborateurs internes en ont un |
| « Export individuel incomplet : voir le rapport. » | certaines pages n'ont pas été écrites ; le rapport donne les comptes ; corriger puis relancer |

### Avertissements (la commande continue)

| Avertissement | Que faire |
|---|---|
| dates de modification proches entre les exports, ou date dans le futur | vérifier que les trois exports sont bien ceux du mois |
| dernier mois des données postérieur à la date de l'export de charges | vérifier la date de l'export et les saisies anticipées |
| identifiant d'une bascule absent des données | règle obsolète ou identifiant mal saisi dans la table des bascules |
| page de plus de 10 Mo | sans effet immédiat ; à signaler si la taille continue de croître |

## 7. Confidentialité et diffusion

- `sortie/`, les `import_*/`, la configuration réelle et tous les fichiers `_NOMINATIF` ou `_PERSONNEL` sont ignorés par Git.
- Ne déposer la version nominative que là où ses lecteurs ont le droit de voir les données individuelles ; ne jamais l'écrire sur un partage réseau (l'option `--sortie` est réservée aux tests).
- Le modèle de menaces et les décisions prises sont dans [docs/securite/menaces.md](securite/menaces.md).
