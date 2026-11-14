# 0004 — Version publique : table agrégée, petits pôles regroupés, scan anti-fuite par mot entier

- Statut : accepté
- Date : 2026-11-13

## Contexte
[ADR-0002](0002-refonte-table-de-faits-python-et-site-statique.md), section « Version publique », prévoit que la page publique embarque « la même table de faits, sans la colonne nom ». Le modèle de menaces ([docs/securite/menaces.md](../securite/menaces.md), M-15) montre que cela ne suffit pas :

- la table sans nom garde une ligne par saisie, avec pôle, `est_prestataire`, mois, activité et JH ;
- dans un pôle d'une ou deux personnes, ou pour le seul prestataire d'un pôle, tout destinataire reconstitue la feuille de temps mensuelle d'une personne identifiable ;
- retirer le nom ne rend donc pas ces données anonymes : elles restent des données personnelles.

[SPEC-0003](../specs/0003-squelette-du-site-et-livrables-html.md) (question 1) propose quatre compositions (A : table sans nom par saisie ; B : table agrégée ; C : B plus regroupement des petits pôles et effectifs précalculés ; D : C sans filtre de pôle) et recommande C. L'utilisateur a retenu C.

Le scan anti-fuite (M-17) est aussi à préciser. ADR-0002 dit qu'il porte sur « le texte final de la page publique ». Rechercher chaque mot de nom dans du code minifié (Chart.js, son plugin, le code du site) produit des faux positifs, et l'ancien scan, limité au nom exact, laissait passer « J. Dupont », un trigramme ou un identifiant. [SPEC-0003](../specs/0003-squelette-du-site-et-livrables-html.md) (questions 5 et 6) propose une règle et renvoie à cet ADR le soin de l'acter.

La mise à jour du modèle de menaces a ensuite relevé trois points, tranchés par l'utilisateur le 2026-11-13 et intégrés ci-dessous : le seuil des petits pôles appliqué par mois (M-15), les caractères invisibles dans le scan (M-17), la protection et la traçabilité du fichier d'exceptions (M-23, M-24). L'utilisateur a ensuite tranché, le même jour, l'effectif et le seuil d'`Autres pôles`, la mention de cumul partiel (M-15) et le scan des valeurs décodées (M-17).

Faits du dépôt :
- la table de faits compte 19 colonnes ([SPEC-0001](../specs/0001-lecture-des-sources-et-table-de-faits.md)), dont `id_collaborateur`, `nom` et `est_prestataire` ;
- le masquage existant de SPEC-0001 compare par mot entier, frontière sur les lettres ;
- aucun référentiel d'exigences n'est importé (`docs/enf/essentiel.md`) : aucune exigence à confronter.

## Options envisagées
- **Option A — table de faits sans nom, une ligne par saisie** (lettre d'ADR-0002). Aucun changement de conception ; la Vue Département publique fonctionne comme la nominative. Mais la ré-identification dans les petits pôles est immédiate, et le risque devrait être accepté par écrit.
- **Option C — table agrégée, petits pôles regroupés, effectifs précalculés (retenue).** Supprime la ligne par personne et réduit la taille de la page. En contrepartie, la page publique ne peut plus compter de collaborateurs distincts ni montrer de détail par personne, et des limites résiduelles demeurent (voir Conséquences).

Les options B (agrégation seule : un pôle d'une personne reste lisible par le filtre de pôle) et D (C sans filtre de pôle : perte d'usage jugée trop forte) ont été écartées dans [SPEC-0003](../specs/0003-squelette-du-site-et-livrables-html.md).

## Décision
**Cet ADR remplace, sur le seul point de la composition de la table publique et de la portée du scan, la section « Version publique » d'[ADR-0002](0002-refonte-table-de-faits-python-et-site-statique.md).** Le reste d'ADR-0002 (trois couches, moteur générique, vues Collaborateur et Prestataire absentes du gabarit public, scan bloquant) est inchangé. ADR-0002 n'est pas modifié ; il reste `accepté`, complété sur ce point par le présent ADR.

### Composition de la table publique
- **Colonnes retirées** : `id_collaborateur`, `nom` **et `est_prestataire`**. Aucune de leurs valeurs n'apparaît dans la page publique.
- **Agrégation** : une ligne par combinaison distincte des colonnes sans nom restantes, avec la somme des JH interne et des JH AT. La table publique n'a plus de ligne par saisie.
- **Regroupement des petits pôles, par mois** : le seuil s'applique à chaque couple (pôle, mois), et non à la période entière. Un pôle dont l'effectif (collaborateurs distincts au sens de `id_collaborateur`) un mois donné est inférieur à **k = 3** est remplacé, pour ce mois seulement, par le libellé `Autres pôles`. `k` est une constante du code Python.
  - Motif : avec un seuil sur la période, un pôle de trois personnes dont deux partent en cours d'année garderait son code, et le filtre (mois, pôle) exposerait, pour les mois suivants, la feuille de temps de la personne restante, confirmée par l'effectif précalculé (1).
  - Un pôle peut donc être publié certains mois et regroupé d'autres mois. Un pôle regroupé tous les mois n'apparaît nulle part dans la page publique.
  - **Effet sur le cumul** : les mois où un pôle est regroupé restent dans `Autres pôles`, y compris dans « tous les mois ». Le cumul d'un pôle publié ne porte que sur ses mois publiés ; le cumul d'`Autres pôles` porte sur les mois regroupés de tous les pôles concernés. Le total du département, lui, est complet et inchangé.
  - **Mention de cumul partiel** : quand le pôle sélectionné en « tous les mois » n'est pas publié sur tous les mois de la période, la page publique l'indique sous les filtres (libellé et emplacement fixés par [SPEC-0004](../specs/0004-vue-departement.md)).
- **Seuil appliqué aussi à `Autres pôles`** : un mois où `Autres pôles` regroupe moins de k = 3 collaborateurs distincts, il n'est pas proposé dans le filtre de pôle public pour ce mois. Ses JH restent comptés dans les totaux « tous les pôles » du mois et du cumul.
- **Effectifs précalculés** : Python calcule et embarque l'effectif pour chaque combinaison (chaque mois et « tous les mois ») × (chaque pôle publié et « tous les pôles »). Pour (« tous les mois », pôle publié), l'effectif ne compte que les collaborateurs du pôle sur ses mois publiés, de façon cohérente avec le cumul. **Aucun effectif n'est embarqué pour `Autres pôles`**, ni par mois ni en cumul (CA-46 de [SPEC-0003](../specs/0003-squelette-du-site-et-livrables-html.md)). Le moteur JS ne compte jamais de collaborateurs dans la version publique.
- **Contrôle bloquant** : pour chaque mois, les totaux JH de la table publique égalent ceux de la table nominative (tolérance d'arrondi fixée par la spec).

### Conséquences sur la Vue Département publique
- pas de classement des collaborateurs (section et données absentes du HTML public) ;
- pas de dépliage d'une activité par collaborateur ;
- colonne Effectif à « — » au niveau activité ;
- tuile Effectif lue dans les effectifs précalculés.

### Scan anti-fuite (M-17)
- **Comparaison par mot entier**, frontière sur les lettres seulement, comme le masquage de [SPEC-0001](../specs/0001-lecture-des-sources-et-table-de-faits.md). Termes cherchés : noms complets, mots de trois lettres ou plus des noms, identifiants, trigrammes des identifiants de prestataires.
- **Caractères invisibles** : avant le repli et la comparaison, le scan retire du texte examiné les caractères Unicode de catégorie `Cf` (format : espace sans chasse U+200B, liants U+200C et U+200D, marques de direction, trait d'union conditionnel U+00AD, etc.). « Du<U+200B>pont » est ainsi détecté comme « Dupont ». Ce retrait ne vaut que pour la comparaison : il ne modifie pas le texte de la page.
- **Valeurs décodées** : les données embarquées sont scannées sur leurs valeurs décodées (chaînes du JSON après désérialisation), et non sur le JSON échappé brut. Une séquence d'échappement (`<`, `\"`, etc.) ne peut ainsi ni supprimer ni créer une frontière de mot : `<Dupont>`, échappé en `<Dupont>`, est détecté (CA-48 de [SPEC-0003](../specs/0003-squelette-du-site-et-livrables-html.md)).
- **Code dont l'empreinte est vérifiée** (bibliothèques vendorisées, code du site) : il n'est pas fouillé mot par mot, mais les **noms complets et les identifiants y sont toujours cherchés**. Tout le reste du texte final (données, métadonnées, gabarit) reçoit la recherche complète.
- **Liste d'exceptions** (M-23, M-24) : mots de nom à ne pas traiter comme fuite, dans `config/exceptions_antifuite.toml`. Fichier absent : liste vide. Un nom complet ou un identifiant n'est jamais exceptable.
  - **Hors dépôt et hors de portée des agents**, puisqu'il contient des mots tirés des noms réels : ignoré par `.gitignore`, lecture refusée par une règle `deny` de `.claude/settings.json` et par le motif du hook `protect-donnees.sh` (mêmes protections que la table des bascules ; en place dans la version de travail).
  - **Exemple versionné** : `config/exceptions_antifuite.exemple.toml`, aux seuls mots manifestement fictifs.
  - **Format validé** : chaque entrée est un seul mot de trois lettres ou plus ; seules les clés connues sont admises, toute autre clé est refusée. Un fichier invalide arrête la génération sans écrire de page ; le message cite le rang de l'entrée fautive, jamais sa valeur.
  - **Traces dans le rapport** : nombre d'entrées, empreinte SHA-256 du fichier, nombre de correspondances neutralisées par une exception.
  - **Aucun mot cité** : ni le rapport, ni les messages, ni les pages ne reproduisent une entrée de la liste.
- **Échec du scan : aucune page écrite, ni publique ni nominative** (tout ou rien). Le message donne le type de correspondance et la zone, jamais le terme trouvé.

## Conséquences
- **Plus simple**
  - La page publique ne porte plus de ligne par personne : le risque M-15 baisse fortement, et la taille de la table publique diminue.
  - Le moteur JS reste générique : il somme des lignes déjà agrégées ; l'effectif public est une simple lecture.
- **Plus difficile**
  - Python produit deux tables de forme différente ; le contrôle d'égalité des totaux et le test croisé Python/JS doivent couvrir les deux.
  - La Vue Département a un comportement conditionnel selon la version (classement, dépliage, effectif), piloté par le champ de version des données embarquées.
  - Un faux positif du scan bloque aussi la page nominative tant que la liste d'exceptions n'est pas complétée.
- **Limites acceptées par l'utilisateur**
  - Une activité saisie par une seule personne, même dans un grand pôle, reste lisible : c'est inhérent à un suivi par activité.
  - Une soustraction de totaux (département moins pôles publiés) peut reconstituer les JH d'`Autres pôles` mois par mois, y compris les mois où il regroupe moins de `k` collaborateurs et n'est pas sélectionnable. C'est le seul résidu de ré-identification par pôle.
  - Les recherches par mot entier ne détectent pas un nom collé à d'autres lettres (`Dupontel`, `JDupont`), un nom de moins de trois lettres ni une personne absente de la table, comme le résidu M-3 déjà accepté.
  - Ne sont plus des résidus : le pôle tombé sous `k` en cours de période (traité par le seuil mensuel), `Autres pôles` réduit à une ou deux personnes et lisible directement par le filtre ou par son effectif (traité par le seuil appliqué à `Autres pôles` et l'absence de son effectif), le nom coupé par un caractère invisible (traité par le retrait des caractères `Cf`) et le nom masqué par une séquence d'échappement JSON (traité par le scan des valeurs décodées).
  - Un mot de nom présent seulement dans le code vérifié par empreinte n'est pas détecté ; l'empreinte garantit que ce code n'a pas changé depuis sa vérification.
- **À surveiller**
  - Le nombre de couples (pôle, mois) regroupés sous `Autres pôles` au fil des bascules et des départs, et la pertinence de `k` = 3. Un pôle qui alterne entre publié et regroupé rend ses courbes discontinues ; l'absence d'un pôle un mois donné indique aussi que son effectif y était inférieur à `k`.
  - La taille de la liste d'exceptions, suivie par le nombre d'entrées et l'empreinte du rapport : une liste qui grossit signale un scan trop large ; une empreinte qui change sans raison connue signale une modification à vérifier.
- **Suites** : le modèle de menaces enregistre les décisions M-15, M-17, M-23 et M-24 (agent `security-reviewer`). Les vues de `docs/architecture/` se mettent à jour avec le code qui produit la table publique.
