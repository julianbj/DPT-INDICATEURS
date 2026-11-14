# 0006 — Mois non publiés, portée du scan anti-fuite et soustraction d'effectifs

- Statut : accepté
- Date : 2026-11-13

## Contexte
[ADR-0004](0004-version-publique-agregee.md) (accepté, figé) fixe la composition de la version publique (M-15) et la portée du scan anti-fuite (M-17). La revue de l'implémentation de [SPEC-0003](../specs/0003-squelette-du-site-et-livrables-html.md) et [SPEC-0004](../specs/0004-vue-departement.md), consignée dans le [modèle de menaces](../securite/menaces.md) (« Statut des mesures après revue de l'implémentation de SPEC-0003 et SPEC-0004 », « Décisions attendues », points 5 et 6), a relevé trois points que l'utilisateur a tranchés le 2026-11-13. Le présent ADR les acte. Il **complète** ADR-0004 sans le remplacer : ADR-0004 reste `accepté`, et ce qu'il dit reste valable sauf sur les trois points ci-dessous.

Faits du dépôt :
- **Mois où tout le département compte moins de k collaborateurs.** `publique.py` applique le seuil `SEUIL_EFFECTIF` = 3 aux couples (pôle, mois), puis aux lignes regroupées (`Autres pôles`, sinon libellé vide), mais embarque toujours l'effectif « tous les pôles » du mois (`_effectifs`). Un mois qui ne compte qu'un ou deux collaborateurs (cas typique : export fait en début de mois, le mois en cours n'ayant qu'une ou deux saisies ; voir aussi M-14 pour une saisie dans un mois futur) affiche donc l'effectif 1 ou 2, et la vue « tous les pôles » de ce mois donne, activité par activité, le temps passé de cette ou ces personnes, sans aucune soustraction.
- **Même chemin dans les indicateurs de SPEC-0002.** Le bloc public embarque aussi, pour chaque ligne projet, les JH par mois (`embarque.py`, `_indicateurs`, champ `jh_par_mois`), calculés sur la table complète : un tel mois y est lisible projet par projet.
- **Portée du scan.** `antifuite.py` classe en zone « code » (seuls les noms complets et les identifiants y sont cherchés) chaque script exécutable intégré, les empreintes SHA-256 des métadonnées (bornées à 64 caractères hexadécimaux) et le contenu de la politique de sécurité de contenu (CSP, non bornée par un format). Le bloc `<style>` reste dans la zone « gabarit » et reçoit la recherche complète.
- **Empreintes.** `livrables.py` ne contrôle d'empreinte de référence que pour les bibliothèques vendorisées (`vendor/versions.toml`). Le code du site (`moteur.js`, `affichage.js`) et `style.css` n'en ont aucune. ADR-0004 qualifie pourtant le code du site de « vérifié par empreinte ».
- **Faux positifs du style.** Les codes couleur hexadécimaux (`#ddb…`) produisent des trigrammes fortuits et les noms de variables CSS (`--rose-vif`) des mots qui peuvent être des prénoms. Un trigramme n'étant pas exceptable (ADR-0004), un tel faux positif bloquerait définitivement la génération, des deux pages.
- **Soustraction d'effectifs.** ADR-0004 range parmi les scénarios « qui ne sont plus des résidus » le cas d'`Autres pôles` réduit à une ou deux personnes, lisible par son effectif. Le modèle de menaces a montré qu'en soustrayant les effectifs des pôles publiés de l'effectif « tous les pôles » d'un mois, cet effectif redevient observable ; l'utilisateur a accepté ce risque.
- Aucun référentiel d'exigences n'est importé (`docs/enf/essentiel.md`) : aucune exigence à confronter.

## Options envisagées
Les trois points ont été tranchés par l'utilisateur ; les options ci-dessous sont celles que le modèle de menaces lui a soumises.

- **Mois du département sous k.**
  - Option A : l'inclure dans l'acceptation (b) étendue aux effectifs. Aucun changement, mais la lecture ne demande aucun calcul : le temps d'une personne identifiable s'affiche tel quel.
  - Option B (retenue) : ne pas publier le mois. Ferme le cas, au prix de totaux publics qui peuvent différer des totaux nominatifs et d'une modification de SPEC-0003.
- **Code du site exclu de la recherche par mot.**
  - Option A (retenue) : garder l'exclusion, l'étendre au bloc `<style>`, borner celle de la CSP, et corriger la justification : le contrôle vient de la revue de diff, pas d'une empreinte.
  - Option B : étendre la recherche par mot et par trigramme à `moteur.js`, `affichage.js` et `style.css`, qui ne sont pas minifiés. Détecte un mot de nom en commentaire, mais expose la génération aux faux positifs non exceptables décrits plus haut.

## Décision
L'utilisateur retient la non-publication des mois sous k, une portée du scan limitée aux noms complets et identifiants dans le code et les valeurs de format contrôlé produits par l'outil, et l'acceptation de la soustraction d'effectifs comme risque résiduel.

### 1. Mois non publiés (M-15)
- **Règle.** Un mois où l'ensemble du département compte moins de **k = 3** collaborateurs distincts (au sens de `id_collaborateur`) n'est **pas publié** dans la version publique. `k` est la même constante que le seuil des pôles.
- **Ce que la page publique ne contient pas pour ce mois** : aucune ligne de la table publique, aucun effectif (ni par pôle, ni « tous les pôles »), aucun total. Le mois n'est pas proposé dans le filtre de mois public et n'entre pas dans le cumul « tous les mois » public, ni dans les JH ni dans les effectifs.
- **Indicateurs de SPEC-0002, ventilés par mois** (confirmé par l'utilisateur) : la règle vaut pour toute donnée publique ventilée par mois, donc le mois non publié est absent des `jh_par_mois` des lignes projet de la version publique. Sans cela, ce mois resterait lisible projet par projet.
- **Indicateurs de SPEC-0002 indépendants des filtres** (décidé par l'utilisateur) : dans la version publique, les dates de première et dernière saisie, les alertes, la base de projection OBC (mois écoulés) et la liste de planification, si elle dépend des mois, sont calculés sur les **seuls mois publiés**. La version nominative reste calculée sur tous les mois.
- **Période** (décidé par l'utilisateur) : dans la version publique, `periode` (métadonnées) et `dernier_mois` (indicateurs) désignent le premier et le dernier **mois publié**, pas les bornes des sources. La version nominative garde les bornes des sources.
- **Mention dans la page.** La page publique indique les mois non publiés sous le libellé « Mois non publiés » (emplacement et forme fixés par la spec). Le nom d'un mois n'est pas une donnée personnelle ; aucun effectif n'accompagne la mention.
- **Rapport.** Le rapport de génération signale chaque mois non publié.
- **Contrôle d'égalité des totaux.** Le contrôle bloquant d'ADR-0004 (totaux JH par mois égaux entre table publique et table nominative) ne porte que sur les mois publiés.
- **Contrôle d'absence** (décidé par l'utilisateur) : un contrôle bloquant, **indépendant de la composition publique** (il ne réutilise pas le code qui écarte les mois), vérifie qu'aucune donnée d'un mois non publié ne figure dans le bloc public : ni ligne de la table publique, ni effectif, ni entrée de `jh_par_mois`, ni borne de `periode` ou `dernier_mois`. Un échec bloque la génération, comme le contrôle d'égalité.
- **Ordre d'application.** Le seuil du mois s'applique avant celui des pôles : les lignes d'un mois non publié sont écartées avant le calcul des libellés publics, des agrégats et des effectifs.

### 2. Portée du scan anti-fuite (M-17)
- **Zones où seuls les noms complets et les identifiants sont cherchés** (ni mot de nom, ni trigramme) :
  - les bibliothèques vendorisées, dont l'empreinte de référence est contrôlée (M-20) ;
  - le code du site, `moteur.js` et `affichage.js`, intégré par l'outil ;
  - le bloc `<style>` (contenu de `style.css`) ;
  - le contenu de la CSP, **à condition qu'il respecte le format produit par l'outil** : directives connues, sources limitées aux mots-clés attendus (`'none'`, `'unsafe-inline'`, `data:`) et aux empreintes au format `'sha256-<base64>'`. Un contenu hors de ce format reçoit la recherche complète ;
  - les empreintes SHA-256 des métadonnées, bornées à 64 caractères hexadécimaux (inchangé).
- **Tout le reste reçoit la recherche complète** : données décodées, métadonnées autres que les empreintes, titre, texte du gabarit.
- **Correction d'ADR-0004.** ADR-0004 dit que le code du site est « vérifié par empreinte ». C'est inexact : **seules les bibliothèques vendorisées ont une empreinte de référence**. Le code du site et `style.css` sont des fichiers du dépôt, couverts par la **revue de diff** de toute modification.
- **Risque résiduel accepté** : un mot de nom, un trigramme ou un nom tronqué écrit dans un commentaire, une chaîne ou un nom de variable de `moteur.js`, `affichage.js` ou `style.css` ne serait pas détecté par le scan. Seul un auteur du dépôt peut l'y introduire, et la modification se voit dans le diff du fichier lui-même.

### 3. Soustraction d'effectifs (M-15)
ADR-0004 range parmi les scénarios « qui ne sont plus des résidus » le cas d'`Autres pôles` réduit à une ou deux personnes et lisible par son effectif. Cette formulation est **corrigée** ainsi : l'effectif d'`Autres pôles` et du libellé vide n'est jamais embarqué, mais un destinataire qui soustrait la somme des effectifs des pôles publiés de l'effectif « tous les pôles » d'un mois peut savoir que les JH non diffusés de ce mois sont ceux d'une seule personne, sans savoir laquelle ni de quel pôle sans connaissance extérieure de l'organisation. **L'utilisateur accepte ce risque résiduel** : l'acceptation (b) d'ADR-0004 (soustraction de totaux JH) est étendue aux effectifs. Specs et effectifs embarqués sont inchangés sur ce point.

## Conséquences
- **Plus simple**
  - Le cas le plus direct de ré-identification (un mois entier lisible sans calcul) disparaît de la page publique.
  - Le scan ne peut plus être bloqué définitivement par un code couleur ou un nom de variable CSS.
  - La justification de l'exclusion du code correspond à ce que fait réellement le code.
- **Plus difficile**
  - **Les totaux publics peuvent différer des totaux nominatifs** : la période publique peut compter moins de mois, et le cumul « tous les mois » public exclut les mois non publiés. La mention « Mois non publiés » est la seule explication visible de l'écart.
  - Le contrôle d'égalité devient conditionnel (mois publiés seulement) : il ne détecte plus, à lui seul, une ligne d'un mois non publié restée dans la table publique ; c'est le rôle du contrôle d'absence, qui ajoute un contrôle bloquant à maintenir.
  - Les indicateurs de SPEC-0002 se calculent deux fois (tous les mois pour la version nominative, mois publiés pour la version publique) : dates, alertes et projection OBC peuvent différer entre les deux pages.
  - Le filtre de pôle et la composition publique dépendent d'un seuil de plus ; les tests doivent couvrir un mois non publié en début, en fin et au milieu de la période.
- **À surveiller**
  - Un mois non publié au milieu de la période signale une anomalie (saisie dans un mois futur, M-14 ; export partiel) plutôt qu'un effectif réel : le rapport le rend visible.
  - Le mois en cours au jour de l'export est souvent non publié : la page publique peut paraître « en retard » d'un mois.
  - Toute modification de `moteur.js`, `affichage.js`, `style.css` ou `gabarit.html` se relit en cherchant un nom de personne : c'est désormais la seule protection de ces fichiers contre un mot de nom.
- **Suites**
  - SPEC-0003 (et SPEC-0004 pour la mention dans la Vue Département) se modifie pour la règle des mois non publiés : CA-17, CA-18 et CA-46 notamment. Elle est `validée` : l'utilisateur la repasse lui-même à `brouillon` (agent `spec-writer`).
  - Le modèle de menaces enregistre les décisions : M-15 (mois non publiés, soustraction d'effectifs acceptée) et M-17 (portée du scan, justification corrigée) ; les points 5 et 6 des décisions attendues sont clos (agent `security-reviewer`).
  - Aucune vue de `docs/architecture/` ne change : la décision ne crée ni ne relie aucun composant.

## Questions ouvertes
Aucune : l'utilisateur a tranché le 2026-11-13 l'extension à `jh_par_mois`, le calcul des indicateurs indépendants des filtres sur les mois publiés, la période publique et le contrôle d'absence (section 1).
