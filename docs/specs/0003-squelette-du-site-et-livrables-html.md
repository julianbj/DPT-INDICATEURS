---
id: SPEC-0003
titre: Squelette du site et livrables HTML
statut: implémentée
date: 2026-11-13
adr:
  - ADR-0002
  - ADR-0003
  - ADR-0004
  - ADR-0005
  - ADR-0006
capacite: restitution-des-indicateurs
---

## Problème
La génération ([SPEC-0001](0001-lecture-des-sources-et-table-de-faits.md), [SPEC-0002](0002-indicateurs-independants-des-filtres.md)) construit la table de faits et les indicateurs en mémoire, mais n'écrit encore rien : personne ne peut consulter les indicateurs. L'ancien outil livrait un dossier `site/` dont les deux pages HTML étaient maintenues à la main, à l'identique. Ses bibliothèques n'avaient pas de version épinglée. Ses données s'inséraient par `innerHTML`, et son scan anti-fuite ne cherchait que le nom exact.

[ADR-0002](../decisions/0002-refonte-table-de-faits-python-et-site-statique.md) et [ADR-0003](../decisions/0003-livrable-fichier-html-unique.md) fixent la cible : un fichier HTML autonome par version (nominative, publique), produit par un seul gabarit, et un moteur d'agrégation JS sans règle métier. [ADR-0004](../decisions/0004-version-publique-agregee.md) remplace la section « Version publique » d'[ADR-0002](../decisions/0002-refonte-table-de-faits-python-et-site-statique.md) : la version publique embarque une table agrégée, et non la table de faits sans nom. [ADR-0005](../decisions/0005-test-de-l-affichage-par-faux-dom.md) fixe la façon de tester l'affichage. [ADR-0006](../decisions/0006-mois-non-publies-et-portee-du-scan.md) complète [ADR-0004](../decisions/0004-version-publique-agregee.md) : mois non publiés de la version publique et portée de la recherche par mot du scan anti-fuite. Le modèle de menaces ([docs/securite/menaces.md](../securite/menaces.md)) renvoie à cette spec les menaces M-15 à M-21 et M-23 à M-26, qui naissent au moment où le fichier quitte le poste.

Cette spec livre le **squelette** : la génération des deux fichiers, leur contenu de données, leur sécurité, le moteur d'agrégation et la coquille d'interface ([ECR-001](../ecrans/ECR-001-coquille-du-site.md)). La première vue remplie, la Vue Département, fait l'objet de [SPEC-0004](0004-vue-departement.md) : les deux specs se livrent ensemble.

## Objectifs
- Une commande produit, en une fois, la page nominative et la page publique, dans un dossier de sortie ignoré par git. Si un contrôle échoue, elle n'en écrit aucune.
- Chaque page est un fichier unique, sans ressource externe, qui dit à quelle version il appartient, quelles sources il reflète et quand il a été généré.
- La page publique ne contient aucune donnée nominative, et sa composition agrégée limite la ré-identification (M-15, [ADR-0004](../decisions/0004-version-publique-agregee.md)).
- Aucun libellé issu des sources ne peut exécuter de script dans la page.
- Le moteur JS agrège sans aucune règle métier et retrouve les chiffres de Python sur un jeu synthétique.

## Hors périmètre
- **Contenu des vues** : la Vue Département relève de [SPEC-0004](0004-vue-departement.md). Les vues CDV, Collaborateur, Projet, OBC et Prestataire feront chacune l'objet de leur propre spec.
- **Exports** (PNG, copie d'image, Excel, PowerPoint, export individuel) et **recherche globale** : décisions différées d'[ADR-0002](../decisions/0002-refonte-table-de-faits-python-et-site-statique.md), non repris ici.
- **Bornage de l'historique embarqué** : toute la période présente dans la table de faits est embarquée. Un bornage sera décidé le jour où l'avertissement de taille (section 1) apparaîtra.
- **Mise à jour automatique sur le poste des utilisateurs** (lanceur double-clic) : décision différée d'[ADR-0002](../decisions/0002-refonte-table-de-faits-python-et-site-statique.md).

## Comportement attendu

### 1. Commande et dossier de sortie
- **Commande** : la tâche `mise run generer` est étendue ; il n'y a pas de nouvelle tâche. Après le contrôle des sources (SRV-005), elle compose, assemble et contrôle les deux pages, puis les écrit, toujours dans le dossier `sortie/` à la racine du projet (`--racine`).
- **Option `--sortie` réservée aux tests (M-26)** : elle désigne un autre dossier de sortie et ne sert qu'aux tests, qui passent un dossier temporaire. Elle est absente de la tâche `mise run generer`, et l'aide de la commande la présente comme réservée aux tests. Une sortie vers un partage réseau ne peut donc pas passer par la tâche.
- **Tout ou rien** : les deux pages sont d'abord construites en mémoire et contrôlées (égalité des totaux, cohérence des indicateurs publics, absence des mois non publiés, empreintes des bibliothèques, scan anti-fuite). Elles ne sont écrites que si tout passe. Toute erreur bloquante survenue avant le premier remplacement (contrôle, ou écriture d'un fichier temporaire) laisse le dossier de sortie tel quel : rien n'est écrit, rien n'est modifié ni supprimé. Un échec du scan de la page publique empêche donc aussi l'écriture de la page nominative.
- **Écriture** : chaque page est écrite dans un fichier temporaire du même dossier ; une fois les deux fichiers temporaires écrits, chacun est renommé vers son nom définitif, **la page publique en premier**, puis la page nominative. Un fichier de même nom, issu d'une génération précédente, est remplacé. Les fichiers des autres mois ne sont pas touchés. Aucun fichier temporaire ne reste après la commande, qu'elle réussisse ou échoue.
- **Échec du second remplacement** : si le remplacement de la page nominative échoue après celui de la page publique, la commande s'arrête avec un code non nul ; la page publique écrite reste en place, la page nominative précédente est inchangée. Le message cite le dossier et contient la phrase « La page publique a été remplacée, la page nominative non. » ; il n'affirme jamais qu'aucune page n'a été écrite.
- **Droits des pages** : sous POSIX, chaque page écrite a les droits `0644` (lecture pour tous, écriture pour le propriétaire).
- **Dossiers distincts (M-18)** : `sortie/nominatif/` et `sortie/public/`.
- **Ignoré par git (M-21)** : `.gitignore` ignore `/sortie/` dans le même changement.
- **Rapport** : le rapport de SRV-005 est complété, pour chaque page écrite, de son chemin, de sa taille en octets et de son empreinte SHA-256, des traces de la liste d'exceptions du scan (section 7), et de la liste des mois non publiés dans la version publique (section 4). Comme le reste du rapport, il ne cite aucun nom, aucun identifiant ni aucun mot de la liste d'exceptions.
- **Taille** : une page de plus de 10 Mo (seuil de vigilance d'[ADR-0002](../decisions/0002-refonte-table-de-faits-python-et-site-statique.md)) déclenche un avertissement non bloquant, qui donne la version et la taille.

### 2. Nommage et identification de la version (M-18)
- **Noms des fichiers** :
  - `sortie/nominatif/Indicateurs_ARCH_<AAAA-MM>_NOMINATIF.html` ;
  - `sortie/public/Indicateurs_ARCH_<AAAA-MM>_PUBLIC.html` ;
  - `ARCH` est le code fixe du département ;
  - `<AAAA-MM>` est le dernier mois des données ([SPEC-0002](0002-indicateurs-independants-des-filtres.md)), calculé sur la table de faits complète : les deux fichiers d'une même génération portent le même mois, même quand ce mois n'est pas publié dans la version publique (section 4). Si la table est vide, on écrit `vide` à la place.
- **Préfixe** : le préfixe `Indicateurs_` fait entrer les deux fichiers dans la règle `deny` des agents (`**/Indicateurs_*.html`, menace M-1), sans autre réglage.
- **Contenu de la page** : la version se lit dans la page elle-même, pas seulement dans le nom du fichier :
  - titre de la page (`<title>`) : `Indicateurs Département d'Architecture (nominatif)` ou `(public)` ;
  - page nominative : bandeau « NOMINATIF — usage interne » dans l'en-tête de la coquille, donc visible sur toutes les vues ([ECR-001](../ecrans/ECR-001-coquille-du-site.md)).

### 3. Traçabilité (M-19)
- **Ce que chaque page affiche** :
  - la date et l'heure de génération, lues sur une horloge injectable : les tests la fixent ;
  - la période couverte : dans la page nominative, le premier et le dernier `annee_mois` de la table de faits ; dans la page publique, le premier et le dernier **mois publié** (section 4, [ADR-0006](../decisions/0006-mois-non-publies-et-portee-du-scan.md)). Un mois non publié en début ou en fin de période n'en est donc jamais une borne publique. Sans mois publié, la page publique affiche « aucune donnée », comme pour une table vide ;
  - pour chacune des trois sources et pour la table des bascules, l'empreinte SHA-256 et la date de modification, identiques à celles du rapport ([SPEC-0001](0001-lecture-des-sources-et-table-de-faits.md), CA-53).
- **Noms des fichiers sources** : seule la page nominative les affiche. La page publique ne donne que les empreintes, qui suffisent à la traçabilité et réduisent la surface du scan (M-3, résidu b).
- **Déterminisme** : à sources, table des bascules, horloge et fichiers du site identiques, la génération produit deux pages identiques octet pour octet. Une page diffusée peut ainsi être confrontée à une régénération.

### 4. Composition des données de chaque version (M-15)
- **Page nominative** : la table de faits complète (19 colonnes, [SPEC-0001](0001-lecture-des-sources-et-table-de-faits.md)), les indicateurs de [SPEC-0002](0002-indicateurs-independants-des-filtres.md), le budget OBC et les métadonnées.
- **Page publique** : elle ne contient jamais les colonnes `id_collaborateur`, `nom` ni `est_prestataire`, ni aucune de leurs valeurs. La colonne `est_prestataire` est retirée elle aussi : avec elle, le seul prestataire d'un pôle est identifiable, et elle ne sert qu'à la Vue Prestataire, absente de la version publique.
- **Composition de la table publique** ([ADR-0004](../decisions/0004-version-publique-agregee.md)) :
  - **agrégation** : une ligne par combinaison distincte des colonnes non nominatives restantes (`annee_mois`, `pole`, `parent`, `cdv`, `groupe_activite`, `categorie`, `activite`, `objet_cout`, `classification`, `poste_obc`, `socle`, `code_projet`, `cle_projet`, `etude`), avec la somme des `jh_interne` et des `jh_at` ;
  - **mois non publiés** ([ADR-0006](../decisions/0006-mois-non-publies-et-portee-du-scan.md)) : un `annee_mois` où le département tout entier, tous pôles confondus, compte moins de `k` collaborateurs distincts (au sens de `id_collaborateur`) n'est **pas publié** dans la version publique. La table publique n'a aucune ligne de ce mois, aucun effectif n'est embarqué pour lui, et ses JH n'entrent dans aucun total public, ni du mois ni du cumul. Ce mois n'est donc pas proposé dans le filtre de mois public ([SPEC-0004](0004-vue-departement.md)). La page nominative le contient comme les autres mois. Les règles qui suivent ne portent que sur les mois publiés ;
  - **liste des mois non publiés** : la page publique l'embarque dans ses métadonnées et l'affiche dans l'en-tête de la coquille, sous la forme « Mois non publiés : <liste> » ([ECR-001](../ecrans/ECR-001-coquille-du-site.md)) ; le rapport la donne aussi (section 1) ;
  - **regroupement des petits pôles, mois par mois** : le seuil s'applique à chaque couple (pôle, `annee_mois`). Pour un mois donné, un pôle qui compte ce mois-là moins de `k` collaborateurs distincts (au sens de `id_collaborateur`) voit ses lignes de ce mois prendre le libellé `Autres pôles` ; ses lignes des mois où il atteint `k` gardent son code. Le seuil `k` est une constante du code, qui vaut 3. Le regroupement précède l'agrégation : chaque ligne de la table nominative reçoit d'abord son **libellé public de pôle** (son code, ou `Autres pôles`), puis les lignes sont agrégées sur ce libellé ;
  - **seuil appliqué aussi à `Autres pôles`** : pour un mois donné, si les lignes qui prennent ce mois-là le libellé `Autres pôles` comptent moins de `k` collaborateurs distincts (au sens de `id_collaborateur`), elles prennent à la place un **libellé public de pôle vide** (pôle non diffusé). Ce libellé vide n'est jamais proposé dans un filtre de pôle et n'a pas d'effectif : aucune donnée publique ne permet de sélectionner (ce mois, `Autres pôles`). Les lignes restent dans la table publique, si bien que leurs JH comptent dans les totaux « tous les pôles » du mois et du cumul ;
  - **conséquences** : un code de pôle n'apparaît dans la page publique que pour les mois où ce pôle compte au moins `k` collaborateurs ; un pôle qui n'atteint `k` aucun mois n'y apparaît jamais. `Autres pôles` n'apparaît que pour les mois où il regroupe au moins `k` collaborateurs, et peut regrouper des pôles différents d'un mois à l'autre ;
  - **cumul (« tous les mois »)** : il ne porte que sur les mois publiés. Il additionne, mois par mois, les lignes qui portent le libellé public choisi. Pour un pôle publié, le cumul ne couvre donc que les mois où il est publié ; ses JH des autres mois sont comptés dans `Autres pôles` les mois où celui-ci est publié, et sinon seulement dans « tous les pôles ». De même, le cumul de `Autres pôles` n'additionne que les lignes regroupées des mois où il est publié ; ses JH des autres mois ne comptent que dans « tous les pôles ». Le total « tous les pôles » est inchangé par le regroupement ;
  - **effectifs précalculés** : la page publique ne peut plus compter de collaborateurs distincts. Python embarque donc, pour chaque mois publié et pour « tous les mois » (les seuls mois publiés), et pour chaque libellé public de pôle publié ainsi que pour « tous les pôles », le nombre de collaborateurs distincts des lignes nominatives qui portent ce mois (ou n'importe quel mois publié) et ce libellé (ou n'importe quel libellé). Un couple (mois, pôle) où le pôle n'est pas publié n'a pas d'effectif : la sélection correspondante est vide ;
  - **pas d'effectif pour `Autres pôles` ni pour le libellé vide** : aucun effectif n'est embarqué pour `Autres pôles`, ni par mois ni pour « tous les mois », ni pour le libellé vide. Ce choix, le plus sûr, est maintenu malgré le seuil appliqué à `Autres pôles`. La Vue Département affiche « — » pour `Autres pôles` ([SPEC-0004](0004-vue-departement.md)).
- **Limites acceptées par écrit** ([ADR-0004](../decisions/0004-version-publique-agregee.md)) : une activité saisie par une seule personne dans un grand pôle reste lisible ; si le total du département moins les pôles publiés (et `Autres pôles` quand il est publié) reconstitue un groupe non diffusé (attaque par différence), la protection est partielle. C'est le seul risque résiduel de ré-identification par pôle.
- **Contrôle d'égalité (bloquant)** : pour chaque `annee_mois` publié, les totaux JH interne et JH AT de la table publique sont égaux à ceux de la table nominative, à 0,005 JH près. Un écart arrête la génération ; le message donne le mois et les deux valeurs.
- **Indicateurs de [SPEC-0002](0002-indicateurs-independants-des-filtres.md)** : ils ne contiennent aucune colonne nominative et sont embarqués dans les deux versions, à une exception près : le `fichier_source` de la liste planif est un nom de fichier source ; il n'est embarqué que dans la version nominative et est retiré de la version publique (CA-11). La liste planif passe par le scan (section 7).
- **Indicateurs de la version publique, calculés sur les seuls mois publiés** ([ADR-0006](../decisions/0006-mois-non-publies-et-portee-du-scan.md)) :
  - **version nominative** : les indicateurs sont ceux de [SPEC-0002](0002-indicateurs-independants-des-filtres.md), calculés sur tous les mois de la table de faits ; rien ne change ;
  - **version publique** : la génération les recalcule en Python, par les **mêmes fonctions** que [SPEC-0002](0002-indicateurs-independants-des-filtres.md) (dernier mois des données, lignes projet, base de projection OBC : SRV-004), appliquées à la **table de faits restreinte aux mois publiés**, c'est-à-dire la table nominative dont on a retiré toutes les lignes des mois non publiés. Aucune règle de [SPEC-0002](0002-indicateurs-independants-des-filtres.md) n'est réécrite ni dupliquée, et rien n'est recalculé en JS ;
  - **`dernier_mois`** (indicateurs) : le dernier mois publié ; vide s'il n'y a aucun mois publié ;
  - **`lignes_projet`** : une ligne projet n'est embarquée que si la table restreinte a au moins une ligne de ce projet. Les clés de son `jh_par_mois` ne sont que des mois publiés : les mois non publiés en sont retirés. Sa `premiere_saisie` et sa `derniere_saisie` sont prises parmi les mois publiés, et son `alerte` (`sans saisie`, `inactif` ou vide) se calcule par rapport au dernier mois publié, avec le même seuil d'inactivité. Ainsi, une ligne projet dont la seule saisie est dans un mois non publié, mais qui a une ligne à 0 JH dans un mois publié, est `sans saisie` dans la version publique alors qu'elle n'a pas d'alerte dans la version nominative ; un projet dont toutes les lignes sont dans des mois non publiés est absent de la version publique ;
  - **`base_projection_obc`** : calculée à partir du dernier mois publié ; aucune base s'il n'y a aucun mois publié ;
  - **`planif_sans_saisie`** : elle est lue dans le fichier planif ([SPEC-0002](0002-indicateurs-independants-des-filtres.md), section 3) et ne dépend d'aucun mois de la table ; elle est donc identique dans les deux versions, `fichier_source` excepté. Le budget OBC, lu dans son fichier, ne dépend pas non plus des mois ;
  - **contrôles de cohérence** : les contrôles bloquants de [SPEC-0002](0002-indicateurs-independants-des-filtres.md) (section 5) s'appliquent aussi aux indicateurs publics, confrontés à la table restreinte ; un écart arrête la génération ;
  - **rapport** : les comptes de [SPEC-0002](0002-indicateurs-independants-des-filtres.md) (section 6 : dernier mois, lignes projet, `sans saisie`, `inactif`) restent ceux de la version nominative ;
  - **effet sur l'affichage** : aucune vue livrée par cette spec ni par [SPEC-0004](0004-vue-departement.md) n'affiche les lignes projet, leurs alertes ni la base de projection ; la période de la coquille ([ECR-001](../ecrans/ECR-001-coquille-du-site.md)) est la seule donnée affichée concernée. Les vues Projet et OBC, quand elles seront livrées, afficheront dans la version publique les valeurs calculées sur les mois publiés : par exemple « sans saisie » pour la ligne projet décrite plus haut.
- **Contrôle d'absence des mois non publiés (bloquant)** : comme le contrôle d'égalité ne porte que sur les mois publiés, un second contrôle vérifie qu'aucune donnée d'un mois non publié ne figure dans le bloc de données de la page publique.
  - **Indépendant de la composition** : il établit lui-même la liste des mois non publiés à partir de la table de faits nominative (mois où le département compte moins de `k` collaborateurs distincts), sans reprendre la liste ni aucun résultat de la composition publique (SRV-006). Il examine le bloc de données public tel qu'il sera embarqué (SRV-007), et non les structures dont il est tiré.
  - **Données examinées** : l'`annee_mois` de chaque ligne de la table publique ; l'`annee_mois` de chaque effectif ; dans les indicateurs, `dernier_mois`, et pour chaque ligne projet les clés de `jh_par_mois`, `premiere_saisie` et `derniere_saisie` ; le mois désigné par la base de projection OBC (`annee_reference` et `mois_ecoules`) ; dans les métadonnées, les deux bornes de la période. Aucune de ces valeurs ne doit être un mois non publié. La liste des mois non publiés des métadonnées est la seule donnée du bloc qui en cite un.
  - **En cas d'échec** : la génération s'arrête et n'écrit aucune page ; le message donne la zone (par exemple : table, effectifs, ligne projet de rang 3, `jh_par_mois` ; métadonnées, période) et le mois. Un nom de mois n'est pas une donnée personnelle ([ADR-0006](../decisions/0006-mois-non-publies-et-portee-du-scan.md)).

### 5. Encodage des données embarquées
- **Format** : chaque colonne texte est encodée par dictionnaire, c'est-à-dire un tableau de valeurs distinctes et un indice par ligne ([ADR-0002](../decisions/0002-refonte-table-de-faits-python-et-site-statique.md)). Ce n'est qu'un format d'échange, il ne porte aucune règle.
- **Décodage** : SRV-012, en JS, restitue la table ligne pour ligne.
- **Contenu du bloc** : outre la table, le bloc porte la version (`nominatif` ou `public`), les métadonnées de la section 3 et les indicateurs. C'est ce champ, et non le nom du fichier, qui pilote l'affichage conditionnel.
- **Échappement (M-16)** : le bloc est du JSON, placé dans une balise `<script type="application/json">`. Les caractères `<`, `>`, `&`, U+2028 et U+2029 y sont échappés en `\uXXXX`, ce qui va au-delà de la seule séquence `</script` d'[ADR-0003](../decisions/0003-livrable-fichier-html-unique.md).

### 6. Assemblage de la page
- **Gabarit** : un seul gabarit pour les deux versions, assemblé avec la bibliothèque standard (`string.Template` et fragments, [ADR-0002](../decisions/0002-refonte-table-de-faits-python-et-site-statique.md)).
- **Sections nominatives** : les sections propres à la version nominative sont **absentes** du HTML public, pas seulement masquées.
- **Intégration** : la feuille de style, le moteur d'agrégation, le code d'affichage, Chart.js et chartjs-plugin-datalabels sont intégrés dans la page. Leurs sources restent des fichiers séparés dans le dépôt ([ADR-0003](../decisions/0003-livrable-fichier-html-unique.md)).
- **Aucune ressource externe** : aucun attribut `src` ni `href` vers un fichier ou une URL (ancres `#…` exceptées), aucune règle `@import`, et aucun `url(` hors `data:`.
- **Bibliothèques vendorisées (M-20)** :
  - versions : Chart.js 4.x et chartjs-plugin-datalabels 2.x, chacune à sa dernière version publiée depuis au moins deux semaines au jour du téléchargement ;
  - téléchargement : depuis la distribution officielle, au moment de l'implémentation (accès réseau accordé par l'utilisateur) ; les anciennes copies de `site/js/vendor/` ne sont pas reprises ;
  - fichier de versions, à côté des copies : pour chaque bibliothèque, sa version, l'URL de la distribution officielle, sa date de publication, la date du téléchargement et l'empreinte SHA-256 de la copie ;
  - contrôle : avant intégration, l'assemblage recalcule l'empreinte. Si elle diffère, la génération s'arrête et le message cite la bibliothèque.
- **Politique de sécurité de contenu (M-16)** : chaque page porte une balise `<meta http-equiv="Content-Security-Policy">` qui fixe :
  - `default-src 'none'` ;
  - `script-src`, limité aux empreintes SHA-256 des scripts intégrés, sans `'unsafe-inline'` ni `'unsafe-eval'` ;
  - `style-src`, selon la règle conditionnelle ci-dessous (M-25) ;
  - `img-src data:` ;
  - `base-uri 'none'` et `form-action 'none'` ;
  - aucune directive `connect-src`.
- **Règle de `style-src` (M-25)** : au téléchargement des bibliothèques, on vérifie sur chaque copie vendorisée si elle insère des feuilles de style (création d'un élément `<style>` ou d'un attribut `style` par `setAttribute`), ou si elle ne pose ses styles que par le CSSOM (`element.style`), que `style-src` ne bloque pas. Ce constat est consigné, pour chaque bibliothèque, dans le fichier de versions.
  - **Aucune bibliothèque n'insère de feuille de style** : `style-src` vaut l'empreinte SHA-256 du bloc `<style>` du gabarit, calculée comme celles des scripts, sans `'unsafe-inline'`. La page ne contient alors qu'un seul bloc `<style>` et aucun attribut `style` ; le code du site ne pose de style que par `element.style`.
  - **Au moins une bibliothèque en insère** : `style-src 'unsafe-inline'`, accepté par l'utilisateur (une injection de styles n'exécute pas de script ; risque résiduel M-25).
- **Affichage sans balisage (M-16)** : le code d'affichage crée des nœuds DOM et pose du texte (`textContent`, `createElement`). Il n'emploie jamais `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval`, `new Function`, ni `setTimeout` ou `setInterval` avec une chaîne.

### 7. Scan anti-fuite de la page publique (M-17)
Les règles de portée de cette section sont actées par [ADR-0004](../decisions/0004-version-publique-agregee.md).
- **Termes recherchés** : le scan porte sur le **texte final** de la page publique, après repli (règle de [SPEC-0001](0001-lecture-des-sources-et-table-de-faits.md), section 4). Il cherche, à partir de la table nominative :
  - chaque nom complet ;
  - chaque mot de trois lettres ou plus de chaque nom ;
  - chaque identifiant ;
  - le trigramme de chaque identifiant de prestataire, c'est-à-dire la partie avant `_at_` (`abc` pour `abc_at_0001`).
- **Caractères invisibles** : avant le repli et la comparaison, le scan retire du texte examiné, comme des termes recherchés, tous les caractères de catégorie Unicode `Cf` (par exemple U+200B, espace sans chasse, ou U+00AD, trait d'union conditionnel). `Du<U+200B>pont` est donc examiné comme `Dupont`.
- **Valeurs décodées** : les données embarquées sont examinées valeur par valeur, telles que le décodage les restitue, et non sous leur forme échappée du bloc JSON (`<` et autres, section 5). Un libellé `<Dupont>` est donc examiné comme tel, et non comme `u003cDupont`.
- **Comparaison** : par mot entier, la frontière portant sur les lettres seulement, comme le masquage de [SPEC-0001](0001-lecture-des-sources-et-table-de-faits.md). `Suivi_Dupont` et `Dupont2` sont donc détectés ; `Dupontel` et `JDupont` ne le sont pas, comme le résidu M-3 déjà accepté.
- **Zones couvertes par la recherche complète** (noms complets, mots de nom, identifiants, trigrammes) : les données embarquées (libellés d'activité, de `Parent`, d'objet de coût et de pôle, libellés et rattachements planif, indicateurs), les métadonnées hors empreintes, le titre et tout texte du gabarit hors bloc `<style>`.
- **Zones exclues de la recherche par mot et par trigramme** ([ADR-0006](../decisions/0006-mois-non-publies-et-portee-du-scan.md)) : seuls les noms complets et les identifiants y sont cherchés. Ces zones sont limitatives :
  - le code intégré : les bibliothèques vendorisées, dont l'empreinte est vérifiée (section 6), et le code du site (`moteur.js`, `affichage.js`), versionné dans le dépôt mais sans empreinte de référence ;
  - le bloc `<style>` (feuille de style du site) : ses codes couleur hexadécimaux et ses noms de variables donneraient des mots et des trigrammes (`#DDB788` donne `ddb`, `--rose-vif` donne `rose`) ;
  - le contenu de la politique de sécurité de contenu, borné par son format : les directives et mots-clés fixés par la section 6 et les empreintes de la forme `'sha256-…'` (44 caractères base64). Un contenu qui sort de ce format reçoit la recherche complète ;
  - les empreintes SHA-256 des métadonnées : une valeur de 64 caractères hexadécimaux sous une clé `sha256`. Toute autre valeur des métadonnées reçoit la recherche complète.
- **Liste d'exceptions** : elle est explicite et contient des mots de nom à ne pas considérer comme une fuite (nom de famille qui est aussi un mot courant). Un nom complet ou un identifiant n'est jamais exceptable.
  - **Fichier hors dépôt (M-23)** : `config/exceptions_antifuite.toml`, ignoré par git. L'exemple versionné `config/exceptions_antifuite.exemple.toml` ne contient que des mots manifestement fictifs et n'est pas ignoré. Si le fichier est absent, la liste est vide. Le fichier est en outre couvert par la règle `deny` des agents et par le hook `protect-donnees.sh` (M-1).
  - **Validation stricte (M-24)** : le fichier contient une seule clé, une liste de chaînes ; le nom de cette clé est celui de l'exemple versionné. Chaque entrée, après retrait des caractères `Cf` et repli, est un seul mot fait uniquement de lettres, au nombre de trois au moins. Une clé inconnue, une entrée qui n'est pas une chaîne, qui compte plusieurs mots ou moins de trois lettres arrête la génération avant tout scan : aucune page n'est écrite, et le message cite le rang de l'entrée fautive, ou signale une clé inconnue sans la nommer (une clé peut elle-même être un mot de nom) ; il ne cite jamais la valeur d'une entrée.
  - **Mot `prestataire`** : les noms des prestataires étant de la forme `Prestataire, xxx_at_NNNN`, le mot `prestataire` est un mot de nom ; il peut devoir être excepté. L'exemple versionné le signale.
  - **Aucune entrée citée** : ni le rapport, ni les avertissements, ni les messages d'erreur, ni les pages ne citent une entrée de la liste.
  - **Traces (M-24)** : le rapport donne le nombre d'entrées de la liste, l'empreinte SHA-256 du fichier d'exceptions, et le nombre de correspondances que le scan a neutralisées parce que leur mot figure dans la liste. Ce nombre compte les **couples distincts (mot excepté, texte)**, où le texte est un texte décodé de la page publique dans lequel le mot excepté a été trouvé, et non chaque occurrence : un même texte présent dans plusieurs colonnes ou dictionnaires (par exemple `activite` et `libelle_activite`) compte une fois ; deux mots exceptés dans un même texte comptent pour deux ; trois mots exceptés différents dans le gabarit comptent pour trois. La ligne du rapport s'écrit « correspondances neutralisées (mot, texte distinct) : N ». Si le fichier est absent, le rapport l'indique, avec 0 entrée et 0 correspondance neutralisée.
- **En cas de correspondance** : la génération s'arrête et n'écrit aucune page. Le message donne le type de correspondance (nom complet, mot d'un nom, identifiant, trigramme) et la zone (par exemple : dictionnaire `activite`, entrée 42 ; métadonnées). Il ne cite jamais le terme trouvé.

### 8. Moteur d'agrégation (SRV-011)
- **Opérations** : quatre, et aucune autre :
  - filtrer, par égalité ou par appartenance à un ensemble de valeurs, sur une ou plusieurs colonnes ;
  - regrouper sur une ou plusieurs colonnes ;
  - sommer `jh_interne` et `jh_at` ;
  - compter les valeurs distinctes non vides d'une colonne.
- **Aucune règle métier** : il ne connaît aucun libellé de groupe, de catégorie ni de pôle, et ne décide jamais de ce qu'est un projet, un socle ou une CDV ([ADR-0002](../decisions/0002-refonte-table-de-faits-python-et-site-statique.md)).
- **Forme du script** : un script classique, sans `import` ni `export` ES, chargé par `<script>` dans la page et par `require` dans Node pour les tests.

### 9. Non-régression croisée Python/JS
- **Fichier de référence** : Python calcule, sur un jeu synthétique versionné, les agrégats attendus pour un échantillon de combinaisons de filtres et de regroupements. Il les écrit dans un fichier de référence versionné.
- **Test pytest** : il échoue si le fichier de référence n'est pas à jour.
- **Test `node --test`** : il vérifie que le moteur retrouve chaque agrégat, à 0,005 JH près pour les sommes et exactement pour les comptes.

### 10. Coquille d'interface
- **Fiche** : la coquille est décrite par [ECR-001](../ecrans/ECR-001-coquille-du-site.md) (en-tête, bandeau, mention des mois non publiés en version publique, navigation, pied de page de traçabilité, états de chargement et d'erreur). Une erreur pendant la construction ou le premier rendu d'une vue, et pas seulement au décodage, met la page entière dans le même état d'erreur que des données illisibles, y compris à la première ouverture d'une vue après le démarrage (par exemple au premier clic sur « Vue CDV ») : aucune vue partielle n'est laissée, et la page ne reste jamais sur « Chargement des données… » ([ECR-001](../ecrans/ECR-001-coquille-du-site.md) RN-5).
- **Navigation** : elle ne montre que les vues livrées, sans entrée désactivée ni vue « à venir ». À l'issue de cette spec et de [SPEC-0004](0004-vue-departement.md), il n'y a que la Vue Département.
- **Filtres** : chaque vue a ses propres filtres ; la coquille n'en porte aucun.
- **Thème** : il suit le réglage du système (`prefers-color-scheme`), sans bouton de bascule, comme l'ancien outil.
- **Charte graphique** : reprise de l'ancien outil.
  - Les **16 couleurs de marque** sont des variables CSS, fixes quel que soit le thème : `--jaune` `#FBAA00`, `--orange` `#EE7326`, `--rose-vif` `#EA528E`, `--violet` `#A877B2`, `--bordeaux` `#B32340`, `--bleu-petrole` `#056B7D`, `--vert-turquoise` `#00A97A`, `--bleu-fonce` `#154389`, `--bleu-moyen` `#006FB8`, `--bleu-acier` `#7BA3D6`, `--bleu-gris` `#C9D7EC`, `--vert-eau-clair` `#41BCA0`, `--taupe` `#A89263`, `--beige-dore` `#BD9973`, `--beige-rose` `#DDB788`, `--beige-clair` `#E9DACA`.
  - **Aucune autre couleur écrite en dur** : toute couleur du CSS dérive de ces 16 variables, directement ou par `color-mix()`, à trois exceptions près : la palette CDV, les tons neutres d'interface de chaque thème, et les deux couleurs de texte sur fond de marque.
  - **Rôles d'interface** :
    - primaire : bleu foncé ;
    - secondaire : bleu moyen ;
    - survol : bleu acier ;
    - fonds alternés : bleu gris et beige clair ;
    - séries JH interne : bleu moyen ;
    - séries JH AT : vert turquoise.
  - **Palette des 14 groupes d'activité** : chacune des 14 couleurs de marque autres que le bleu foncé et le bleu moyen, assombrie de 15 % (`color-mix(in srgb, <couleur> 85%, black)`), dans l'ordre de la table des groupes de [SPEC-0001](0001-lecture-des-sources-et-table-de-faits.md). « Non classé » prend un ton neutre.
  - **Palette CDV** : neuf teintes pastel fixes, reprises de l'ancien `site/css/style.css`, indexées sur le **numéro** de CDV et non sur l'ordre des données, identiques dans les deux thèmes. Ce sont des valeurs littérales, sans correspondance parmi les 16 couleurs de marque :

    | CDV | Variable | Couleur |
    |---|---|---|
    | 1 | `--cdv-1` | `#7E9BC7` |
    | 2 | `--cdv-2` | `#F5AE7E` |
    | 3 | `--cdv-3` | `#7FD4BD` |
    | 4 | `--cdv-4` | `#F4A0C2` |
    | 5 | `--cdv-5` | `#FDD37F` |
    | 6 | `--cdv-6` | `#CFB4D5` |
    | 7 | `--cdv-7` | `#7FB2BC` |
    | 8 | `--cdv-8` | `#D8909F` |
    | 9 | `--cdv-9` | `#BDD1EA` |
  - **Contraste** : le texte posé sur une couleur de marque, de groupe ou de CDV est blanc ou quasi noir, selon le meilleur contraste WCAG calculé.
- **Formats d'affichage** :
  - JH : une décimale, séparateurs de la locale `fr-FR` (`1 234,5`) ;
  - entiers : `1 234` ;
  - pourcentages : entier suivi d'une espace et de `%` (`37 %`), `0 %` si le total est nul ;
  - c'est l'arrondi d'affichage unique ([ADR-0002](../decisions/0002-refonte-table-de-faits-python-et-site-statique.md)).
- **Mois affichés** : nom du mois en français suivi de l'année (`Septembre 2026`). Un mois n'est jamais affiché sans son année.

### 11. Test de l'affichage ([ADR-0005](../decisions/0005-test-de-l-affichage-par-faux-dom.md))
- **Fonctions pures** : la préparation de chaque vue (modèle de vue : lignes, ordres, libellés, formats, couleurs) est faite par des fonctions pures, testées sous `node --test`.
- **Couche DOM** : une fine couche crée les nœuds et branche les événements. Elle est testée sous `node --test` contre un faux DOM minimal écrit à la main, sans dépendance.
- **Règles de navigation** : les règles `RN-n` des fiches d'écran ([ECR-001](../ecrans/ECR-001-coquille-du-site.md), [ECR-002](../ecrans/ECR-002-vue-departement.md)) sont testées contre ce faux DOM, chaque test précédé du commentaire `ECR-NNN RN-n`. Le temps (surlignage temporisé) est injecté, jamais réel.

## Critères d'acceptation

### Commande et dossier de sortie
- **CA-1** : Sur un jeu synthétique cohérent dont le dernier mois des données est `2026-09`, la commande, lancée avec un dossier de sortie temporaire, sort avec le code 0. Elle écrit exactement deux fichiers : `nominatif/Indicateurs_ARCH_2026-09_NOMINATIF.html` et `public/Indicateurs_ARCH_2026-09_PUBLIC.html`.
- **CA-2** : Quand une erreur bloquante survient, quelle que soit sa source (contrôle de [SPEC-0001](0001-lecture-des-sources-et-table-de-faits.md) ou de [SPEC-0002](0002-indicateurs-independants-des-filtres.md), y compris sur les indicateurs publics, contrôle d'égalité, contrôle d'absence des mois non publiés, empreinte de bibliothèque, scan anti-fuite de la page publique), la commande sort avec un code non nul et le dossier de sortie est inchangé : aucun fichier ajouté, la page nominative comprise, et les fichiers déjà présents restent identiques octet pour octet.
- **CA-3** : Une seconde génération réussie pour le même dernier mois remplace les deux fichiers ; un fichier `…_2026-08_…` déjà présent dans le dossier n'est pas modifié.
- **CA-4** (M-19) : Le rapport donne, pour chacune des deux pages écrites, son chemin, sa taille en octets et son empreinte SHA-256, égale à celle du fichier écrit ; sur un jeu dont les noms et identifiants sont connus, aucun d'eux n'apparaît sur la sortie standard ni sur la sortie d'erreur.
- **CA-5** : Une page de plus de 10 Mo (seuil abaissé par le test) déclenche un avertissement non bloquant qui donne la version et la taille ; la page est écrite.
- **CA-6** (M-21) : `git check-ignore` confirme que `sortie/`, `sortie/nominatif/x.html` et `sortie/public/x.html` sont ignorés.
- **CA-7** : Ni la page nominative ni la page publique ne contiennent d'attribut `src` ou `href` dont la valeur n'est pas une ancre `#…`, de règle `@import`, ni de `url(` dont l'argument ne commence pas par `data:`.

### Identification de la version (M-18)
- **CA-8** (M-18) : Le nom du fichier nominatif contient `NOMINATIF` et pas `PUBLIC` ; le nom du fichier public contient `PUBLIC` et pas `NOMINATIF` ; chacun est écrit dans son propre sous-dossier.
- **CA-9** (M-18) : La page nominative contient, dans l'en-tête de la coquille, le bandeau « NOMINATIF — usage interne », et son titre se termine par `(nominatif)` ; la page publique ne contient pas le mot `NOMINATIF` et son titre se termine par `(public)`.

### Traçabilité (M-19)
- **CA-10** (M-19) : Avec une horloge fixée au 13/11/2026 à 14:05, chaque page contient la date de génération `13/11/2026 à 14:05`, la période couverte et, pour les trois sources et la table des bascules, les empreintes SHA-256 du rapport. La période est, dans la page nominative, le premier et le dernier `annee_mois` de la table ; dans la page publique, le premier et le dernier **mois publiés** (sur un jeu dont tous les mois sont publiés, les mêmes bornes ; le cas d'un mois non publié en borne est vérifié par CA-76).
- **CA-11** : Seule la page nominative contient le nom des fichiers sources retenus, y compris le `fichier_source` de la liste planif ; la page publique n'en contient aucun.
- **CA-12** : Deux générations sur les mêmes sources, la même table des bascules et la même horloge produisent, pour chaque version, deux fichiers identiques octet pour octet.

### Composition de la version publique (M-15)
- **CA-13** (M-15) : Les données embarquées de la page publique ne contiennent aucune colonne `id_collaborateur`, `nom` ni `est_prestataire`, et aucune valeur de ces colonnes du jeu de test n'apparaît dans le fichier.
- **CA-14** (M-15) : Deux collaborateurs qui saisissent la même activité, le même mois, dans le même pôle publié, donnent une seule ligne de la table publique, dont les JH interne et AT sont les sommes des deux saisies.
- **CA-15** (M-15) : Avec `k` = 3, sur un jeu où deux petits pôles comptent chacun deux collaborateurs distincts sur la période embarquée (donc moins de `k` chaque mois, et quatre ensemble chaque mois), chacun apparaît dans la table publique sous le libellé `Autres pôles` pour chacun de ses mois, et aucun des deux codes n'apparaît dans la page publique ; un pôle qui compte trois collaborateurs distincts chaque mois garde son code pour chacun de ses mois.
- **CA-16** (M-15) : Dans la table publique, chaque couple (libellé public de pôle non vide, `annee_mois`), `Autres pôles` compris, correspond, dans la table nominative, à au moins `k` collaborateurs distincts.
- **CA-17** (M-15) : La page publique embarque l'effectif (collaborateurs distincts) pour chaque combinaison de mois (chaque `annee_mois` publié et « tous les mois ») et de pôle (chaque libellé public de pôle autre que `Autres pôles` et que le libellé vide, et « tous les pôles ») qui a au moins une ligne dans la table publique ; chacun est égal au compte des `id_collaborateur` distincts des lignes nominatives de ce mois et de ce libellé public, calculé sur la table nominative ; pour « tous les mois », seules les lignes nominatives des mois publiés sont comptées.
- **CA-18** : Quand les totaux JH interne ou JH AT d'un `annee_mois` publié diffèrent de plus de 0,005 JH entre la table publique et la table nominative (composition faussée par le test), la commande s'arrête ; le message donne le mois et les deux valeurs.

### Encodage et injection (M-16)
- **CA-19** : Une table synthétique encodée par Python puis décodée par SRV-012 sous `node --test` est restituée à l'identique : même nombre de lignes, mêmes valeurs dans le même ordre, booléens et décimaux négatifs compris.
- **CA-20** : Dans le bloc de données, chaque valeur distincte d'une colonne texte encodée par dictionnaire n'apparaît qu'une fois.
- **CA-21** (M-16) : Avec des libellés d'activité, de `Parent` et de liste planif valant `</script><script>alert(1)</script>`, `<!--<script`, `<img src=x onerror=alert(1)>` et un texte contenant U+2028 et U+2029, le bloc de données ne contient aucun caractère `<`, `>`, `&`, U+2028 ni U+2029 littéral ; la page contient exactement le nombre de balises `<script` attendu par le gabarit ; le décodage restitue les libellés à l'identique.
- **CA-22** (M-16) : Les fichiers JS du site (hors bibliothèques vendorisées) ne contiennent aucune occurrence de `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval(`, `new Function`, ni d'appel à `setTimeout` ou `setInterval` dont le premier argument est une chaîne.
- **CA-23** (M-16, M-25) : Chaque page porte une politique de sécurité de contenu avec `default-src 'none'`, `img-src data:`, `base-uri 'none'`, `form-action 'none'`, sans `connect-src`, sans `'unsafe-inline'` ni `'unsafe-eval'` dans `script-src` ; les empreintes listées dans `script-src` sont exactement celles des scripts exécutables intégrés dans la page. Sa directive `style-src` dépend du constat consigné dans le fichier de versions : si aucune bibliothèque n'y est déclarée comme insérant des feuilles de style, elle vaut exactement l'empreinte SHA-256 du bloc `<style>` de la page, sans `'unsafe-inline'` ; sinon, elle vaut `'unsafe-inline'`. Le test lit ce constat et vérifie la branche correspondante.

### Bibliothèques vendorisées (M-20)
- **CA-24** (M-20) : Le fichier de versions donne, pour Chart.js et chartjs-plugin-datalabels, la version (4.x pour Chart.js, 2.x pour chartjs-plugin-datalabels), l'URL d'origine, la date de publication, la date de téléchargement, postérieure d'au moins 14 jours à la date de publication, et l'empreinte SHA-256 ; un test vérifie que l'empreinte de chaque copie vendorisée est égale à celle déclarée.
- **CA-25** (M-20) : Quand la copie d'une bibliothèque est modifiée (un octet changé par le test), la génération s'arrête sans écrire de page ; le message cite la bibliothèque.

### Scan anti-fuite (M-17)
- **CA-26** (M-17) : Sur un jeu dont la table nominative contient `Dupont, Jeanne` (`zzz_0001`) et `Prestataire, abc_at_0002`, la génération s'arrête sans écrire de page quand un libellé d'activité vaut respectivement `Accompagnement Dupont Jeanne`, `Suivi J. Dupont`, `Suivi_Dupont`, `Revue zzz_0001` ou `Appui ABC` ; elle réussit quand aucun libellé ne cite ces termes.
- **CA-27** (M-17) : La génération s'arrête aussi quand le mot `Dupont` figure dans un `Parent`, un libellé ou un rattachement planif, ou un objet de coût.
- **CA-28** (M-17) : Le message d'arrêt du scan donne le type de correspondance et la zone (colonne et rang dans le dictionnaire, ou métadonnées) ; il ne contient ni le nom, ni le mot, ni l'identifiant trouvé.
- **CA-29** (M-17) : Avec `dupont` dans la liste d'exceptions, le libellé `Suivi Dupont` n'arrête pas la génération, mais `Suivi Dupont Jeanne` (nom complet) et `Revue zzz_0001` (identifiant) l'arrêtent toujours ; sans fichier d'exceptions, la liste est vide et la commande ne lève pas d'erreur.
- **CA-30** (M-17) : Un mot de nom présent uniquement dans le code d'une bibliothèque vendorisée n'arrête pas la génération ; un identifiant de collaborateur inséré par le test dans le texte d'une bibliothèque l'arrête.

### Moteur d'agrégation
- **CA-31** : Sur une table synthétique, le moteur filtre par égalité et par appartenance sur une ou plusieurs colonnes, regroupe sur une ou deux colonnes, somme `jh_interne` et `jh_at` (valeurs négatives comprises) et compte les valeurs distinctes non vides d'une colonne ; chaque résultat est égal à la valeur attendue écrite dans le test.
- **CA-32** : Sur une table vide, ou avec un filtre qui ne retient aucune ligne, le moteur rend une liste de groupes vide, des sommes à 0 et des comptes à 0, sans erreur.
- **CA-33** : Le fichier du moteur ne contient aucune instruction `import` ni `export` ; il se charge par `require` sous Node et définit son point d'entrée global quand il est chargé comme script classique.
- **CA-34** : Le fichier du moteur ne contient aucun des libellés de groupe d'activité ni de catégorie de [SPEC-0001](0001-lecture-des-sources-et-table-de-faits.md), ni la chaîne `Non classé`, ni aucun code de pôle.
- **CA-35** : Un fichier de référence d'agrégats, produit par Python à partir d'un jeu synthétique versionné, est versionné ; un test pytest échoue si le régénérer en modifierait le contenu.
- **CA-36** : Sous `node --test`, le moteur retrouve chaque agrégat du fichier de référence, à 0,005 JH près pour les sommes et exactement pour les comptes de valeurs distinctes.

### Coquille et charte
- **CA-37** : La navigation de chaque page ne contient que les vues livrées, sans entrée désactivée ni mention « à venir » ; dans la page publique, ni le HTML hors scripts ni le bloc de données ne contiennent d'élément ou de texte propre aux vues Collaborateur et Prestataire (« Vue Collaborateur », « Vue Prestataire »). Le code d'affichage de ces vues, commun aux deux pages ([ADR-0003](../decisions/0003-livrable-fichier-html-unique.md)), est présent dans la page publique mais jamais exécuté ; comme tout le code du site, il fait partie des zones où le scan ne cherche que les noms complets et les identifiants (section 7 : code intégré — bibliothèques et code du site —, bloc `<style>`, contenu de la politique de sécurité de contenu au format attendu, empreintes `sha256` des métadonnées).
- **CA-38** : La feuille de style définit les 16 couleurs de marque avec les valeurs de la section 10, et ces valeurs sont les mêmes en thème clair et en thème sombre ; hors des définitions de ces 16 variables, des tons neutres de chaque thème, des deux couleurs de texte sur fond de marque et de la palette CDV, la feuille ne contient aucune couleur littérale (hexadécimale, `rgb(`, `hsl(`).
- **CA-39** : La fonction de format rend `1234.56` → `1 234,6` (JH), `1234` → `1 234` (entier), une part de 37,4 sur 100 → `37 %`, une part sur un total nul → `0 %`, avec le séparateur de milliers de la locale `fr-FR`.
- **CA-40** : La fonction de libellé de mois rend `2026-09` → `Septembre 2026` et `2027-01` → `Janvier 2027`.
- **CA-41** : La feuille de style définit `--cdv-1` à `--cdv-9` avec les neuf valeurs du tableau de la section 10, qui ne sont pas redéfinies en thème sombre ; la fonction de couleur d'une CDV rend `var(--cdv-3)` pour la CDV 3, que la sélection contienne ou non les CDV 1 et 2.
- **CA-42** : La fonction de contraste rend le texte quasi noir sur chacune des neuf couleurs de la palette CDV, et le texte blanc sur `#154389` (bleu foncé).
- **CA-43** : La feuille de style contient une règle `@media (prefers-color-scheme: dark)` ; la page ne contient aucun bouton ni contrôle de choix du thème.

### Seuil mensuel des petits pôles (M-15)
- **CA-44** (M-15) : Avec `k` = 3, un pôle qui compte trois collaborateurs distincts en `2026-08` mais un seul en `2026-09` (donc trois sur la période) apparaît sous son code pour `2026-08` ; pour `2026-09`, aucune ligne de la table publique ne porte son code, et, le jeu comptant en `2026-09` un second petit pôle de deux autres collaborateurs, les JH de ses saisies de `2026-09` sont comptés dans les lignes `Autres pôles` de `2026-09`.
- **CA-45** (M-15) : Sur le même jeu, l'effectif embarqué pour (« tous les mois », ce pôle) est le nombre de collaborateurs distincts du pôle en `2026-08`, et la somme des JH de ses lignes publiques, tous mois confondus, est égale à celle de ses saisies de `2026-08` ; les totaux « tous les pôles » de chaque mois publié sont inchangés par le regroupement.
- **CA-46** (M-15) : La page publique n'embarque aucun effectif pour `Autres pôles`, ni pour un mois ni pour « tous les mois » ; elle embarque l'effectif « tous les pôles » de chaque mois et de « tous les mois ».

### Scan anti-fuite, compléments (M-17)
- **CA-47** (M-17) : Sur le jeu de CA-26, un libellé d'activité `Suivi Du<U+200B>pont` (U+200B, espace sans chasse, inséré dans le nom du collaborateur `Dupont`) arrête la génération sans écrire de page.
- **CA-48** (M-17) : Sur le jeu de CA-26, un libellé d'activité `<Dupont>` arrête la génération sans écrire de page, bien que le bloc JSON l'échappe en `<Dupont>`.

### Liste d'exceptions du scan (M-23, M-24)
- **CA-49** (M-23) : `git check-ignore` confirme que `config/exceptions_antifuite.toml` est ignoré, et que `config/exceptions_antifuite.exemple.toml` ne l'est pas.
- **CA-50** (M-23) : Avec `dupont` dans la liste d'exceptions et aucun libellé qui le cite, la génération réussit, et le mot `dupont` (sans tenir compte de la casse) n'apparaît ni sur la sortie standard, ni sur la sortie d'erreur, ni dans la page publique.
- **CA-51** (M-24) : La génération s'arrête sans écrire de page quand une entrée de la liste compte plusieurs mots (`jean dupont`), moins de trois lettres (`du`), ou quand le fichier contient une clé inconnue ; le message cite le rang de l'entrée fautive, ou signale la clé inconnue, et ne contient ni la valeur de l'entrée ni le nom de la clé.
- **CA-52** (M-24) : Avec deux entrées dans la liste, dont `dupont`, et un libellé `Suivi Dupont`, le rapport donne 2 entrées, l'empreinte SHA-256 du fichier d'exceptions, égale à celle du fichier, et la ligne « correspondances neutralisées (mot, texte distinct) : 1 » ; il ne cite aucune des deux entrées.

### Politique de styles (M-25)
- **CA-53** (M-25) : Quand le fichier de versions ne déclare aucune bibliothèque comme insérant des feuilles de style, chaque page contient exactement un bloc `<style>` et aucun attribut `style`, et les fichiers JS du site ne contiennent aucun appel `setAttribute('style'` ni `setAttribute("style"`.

### Dossier de sortie (M-26)
- **CA-54** (M-26) : La tâche `generer` de `mise.toml` ne contient pas l'option `--sortie`.
- **CA-55** (M-26) : Lancée sans `--sortie` sur une racine temporaire, la commande écrit les deux pages dans `sortie/nominatif/` et `sortie/public/` sous cette racine.
- **CA-56** (M-26) : L'aide de la commande (`--help`) présente l'option `--sortie` comme réservée aux tests.

### Seuil appliqué à « Autres pôles » (M-15)
- **CA-57** (M-15) : Avec `k` = 3, sur un jeu où, en `2026-09`, le département compte au moins `k` collaborateurs distincts et les seules lignes regroupées en `Autres pôles` sont celles d'un petit pôle d'un seul collaborateur, aucune ligne de la table publique ne porte le couple (`2026-09`, `Autres pôles`) ni le code de ce pôle pour `2026-09`, et aucun effectif n'est embarqué pour ce couple ; ces lignes portent le libellé public de pôle vide, et les totaux JH interne et JH AT de `2026-09` de la table publique, tous libellés confondus, sont égaux à ceux de la table nominative, JH de ce collaborateur compris.
- **CA-58** (M-15) : Sur le jeu de CA-57, où `Autres pôles` regroupe au moins `k` collaborateurs en `2026-08`, la somme des JH des lignes publiques `Autres pôles`, tous mois confondus, est égale à celle des seules lignes `Autres pôles` de `2026-08` ; l'effectif « tous les pôles » de `2026-09` compte le collaborateur du petit pôle, et aucun effectif n'est embarqué pour le libellé vide, ni par mois ni pour « tous les mois ».

### Mois non publiés (M-15, [ADR-0006](../decisions/0006-mois-non-publies-et-portee-du-scan.md))
- **CA-59** (M-15) : Avec `k` = 3, sur un jeu où le département compte, tous pôles confondus, trois collaborateurs distincts en `2026-08` et deux en `2026-09`, la table publique n'a aucune ligne de `2026-09`, et la page publique n'embarque aucun effectif pour `2026-09`, ni par pôle ni pour « tous les pôles » ; la table de la page nominative contient les lignes de `2026-09`.
- **CA-60** (M-15) : Sur le jeu de CA-59, l'effectif embarqué pour (« tous les mois », « tous les pôles ») est le nombre de collaborateurs distincts de `2026-08` seul, et la somme des JH interne et JH AT de toutes les lignes de la table publique est égale à celle des seules saisies nominatives de `2026-08`.
- **CA-61** (M-15) : Sur le jeu de CA-59, la génération réussit : le contrôle d'égalité ne porte que sur `2026-08`. Quand les totaux de `2026-08` sont faussés par le test, elle s'arrête comme en CA-18.
- **CA-62** (M-15) : Sur le jeu de CA-59, les métadonnées de la page publique donnent `2026-09` comme seul mois non publié, et l'en-tête de la coquille affiche « Mois non publiés : Septembre 2026 » ; la page nominative ne contient pas le texte « Mois non publiés ». Sur un jeu dont tous les mois sont publiés, la page publique ne contient pas non plus ce texte.
- **CA-63** (M-15) : Sur le jeu de CA-59, le rapport contient la ligne `mois non publiés (version publique) : 2026-09` ; sur un jeu dont tous les mois sont publiés, il contient `mois non publiés (version publique) : aucun`.

### Portée du scan anti-fuite (M-17, [ADR-0006](../decisions/0006-mois-non-publies-et-portee-du-scan.md))
- **CA-64** (M-17) : Sur un jeu dont la table nominative contient `Prestataire, ddb_at_0003` (trigramme `ddb`) et `Exemple, Rose` (`zzz_0004`), alors que la feuille de style du site contient `#DDB788` et `--rose-vif`, la génération réussit quand aucune donnée ne cite `ddb` ni `Rose` ; elle s'arrête sans écrire de page quand un libellé d'activité vaut `Appui DDB` (trigramme) ou `Revue Rose` (mot d'un nom).
- **CA-65** (M-17) : Un mot de nom ou un trigramme présent uniquement dans le code du site (`moteur.js` ou `affichage.js`, insertion par le test) n'arrête pas la génération ; un identifiant de collaborateur inséré par le test dans ce code l'arrête.
- **CA-66** (M-17) : Un mot de nom inséré par le test dans le texte du gabarit hors bloc `<style>`, ou dans une métadonnée qui n'est pas une empreinte de 64 caractères hexadécimaux sous une clé `sha256`, arrête la génération sans écrire de page.

### Écriture des pages
- **CA-67** (M-17) : Quand le remplacement de la page nominative échoue après celui de la page publique (échec simulé par le test), la commande sort avec un code non nul ; la page publique du dossier est la nouvelle, la page nominative déjà présente est identique octet pour octet à l'ancienne, aucun fichier temporaire ne reste, et le message contient « La page publique a été remplacée, la page nominative non. » et pas « aucune page n'est écrite ».
- **CA-68** (M-17) : Quand l'écriture du premier fichier temporaire échoue (échec simulé par le test), la commande sort avec un code non nul, le dossier de sortie est inchangé et aucun fichier temporaire ne reste.
- **CA-69** (M-17) : Sous POSIX, après une génération réussie, chacune des deux pages a les droits `0644`.

### Indicateurs et période de la version publique (M-15, [ADR-0006](../decisions/0006-mois-non-publies-et-portee-du-scan.md))
- **CA-70** (M-15) : Sur le jeu de CA-59, où un projet P a des saisies en `2026-08` et en `2026-09`, le `jh_par_mois` de P dans les indicateurs de la page publique a pour seule clé `2026-08` ; dans la page nominative, il a les clés `2026-08` et `2026-09`.
- **CA-71** (M-15) : Sur le jeu de CA-59, où un projet Q a une ligne à 0 JH en `2026-08` et sa seule saisie en `2026-09`, la ligne projet Q de la page publique a l'alerte `sans saisie` et une `premiere_saisie` et une `derniere_saisie` vides ; dans la page nominative, elle a `premiere_saisie` = `derniere_saisie` = `2026-09` et aucune alerte.
- **CA-72** (M-15) : Sur le jeu de CA-59, un projet R dont toutes les lignes sont en `2026-09` figure dans les lignes projet de la page nominative et pas dans celles de la page publique.
- **CA-73** (M-15) : Sur le jeu de CA-59 complété d'un mois `2026-05` où le département compte trois collaborateurs distincts, un projet S saisi en `2026-05` et en `2026-09` a, dans la page publique, `derniere_saisie` = `2026-05` et l'alerte `inactif` (écart de 3 mois avec `2026-08`) ; dans la page nominative, `derniere_saisie` = `2026-09` et aucune alerte.
- **CA-74** (M-15) : Sur le jeu de CA-59, les indicateurs de la page publique ont `dernier_mois` = `2026-08` et la base de projection `annee_reference` = 2026, `mois_ecoules` = 8, `mois_restants` = 4 ; ceux de la page nominative ont `dernier_mois` = `2026-09`, `mois_ecoules` = 9 et `mois_restants` = 3.
- **CA-75** (M-15) : Sur le jeu de CA-59, la liste planif « sans aucune saisie » (`nombre` et `lignes`) de la page publique est égale à celle de la page nominative.
- **CA-76** (M-15) : Sur le jeu de CA-59, la période des métadonnées de la page publique va de `2026-08` à `2026-08`, et l'en-tête de sa coquille affiche « Août 2026 » comme premier et dernier mois ; celle de la page nominative va de `2026-08` à `2026-09`. Les deux fichiers sont nommés avec `2026-09`. Sur un jeu où `2026-07` compte deux collaborateurs distincts et `2026-08` et `2026-09` trois chacun, la période publique va de `2026-08` à `2026-09`.
- **CA-77** (M-15) : Sur un jeu où aucun mois n'atteint `k` collaborateurs distincts, la période de la page publique est « aucune donnée », ses indicateurs ont un `dernier_mois` vide, aucune ligne projet et aucune base de projection, et la génération réussit.
- **CA-78** (M-15) : Quand les lignes projet publiques sont faussées par le test (0,1 JH interne ajouté au `jh_par_mois` d'un projet), la génération s'arrête sans écrire de page, comme pour le contrôle de cohérence de [SPEC-0002](0002-indicateurs-independants-des-filtres.md).

### Contrôle d'absence des mois non publiés (M-15, [ADR-0006](../decisions/0006-mois-non-publies-et-portee-du-scan.md))
- **CA-79** (M-15) : Sur le jeu de CA-59, la génération s'arrête sans écrire de page quand le test ajoute au bloc de données public, après sa préparation, une seule donnée de `2026-09`, au choix : une ligne de la table, un effectif, une clé de `jh_par_mois` d'une ligne projet, une `derniere_saisie`, le `dernier_mois` des indicateurs, une base de projection de `mois_ecoules` = 9 pour 2026, ou la borne de fin de la période ; le message donne la zone et le mois `2026-09`. Sans ajout, la génération réussit, bien que la liste des mois non publiés des métadonnées cite `2026-09`.
- **CA-80** (M-15) : Sur le jeu de CA-59, quand la composition publique est faussée par le test pour publier `2026-09` (liste des mois non publiés de la composition vidée, lignes et effectifs de `2026-09` composés comme pour un mois publié), la génération s'arrête sans écrire de page, bien que le contrôle d'égalité des totaux passe.

### Comptage des correspondances neutralisées (M-24)
- **CA-81** (M-24) : Avec `dupont` et `martin` dans la liste d'exceptions, sur un jeu dont les noms de collaborateurs contiennent ces deux mots, un seul libellé d'activité `Revue Dupont Martin`, sans code projet, donne dans le rapport « correspondances neutralisées (mot, texte distinct) : 2 » ; un seul libellé d'activité `Suivi Dupont`, sans code projet, présent dans les données décodées de la page publique à la fois dans le dictionnaire de `activite` et dans celui de `libelle_activite`, donne « correspondances neutralisées (mot, texte distinct) : 1 ».

### Erreur au premier rendu d'une vue
- **CA-82** : Quand le moteur, remplacé par un double qui lève une exception au premier rendu de la Vue CDV et seulement à celui-là, a laissé s'ouvrir la page sur la Vue Département, le premier clic sur « Vue CDV » met la page dans l'état « données illisibles » : le message « Les données de cette page sont illisibles. Demandez un nouveau fichier à l'équipe qui le produit. » remplace le contenu des vues, le faux DOM ne contient plus aucun élément de la Vue Département ni de la Vue CDV, et le sous-titre n'affiche pas « Chargement des données… » ([ECR-001](../ecrans/ECR-001-coquille-du-site.md) RN-5).

## Cas limites et erreurs
- **Aucun mois publié** : quand aucun mois n'atteint `k` collaborateurs dans le département, la table publique est vide ; la page publique est écrite, sa période est « aucune donnée », ses indicateurs n'ont ni dernier mois, ni ligne projet, ni base de projection (CA-77), ses vues affichent leur état vide et la mention liste tous les mois de la table.
- **Mois non publié au milieu de la période** : il est absent de la table, des effectifs et des `jh_par_mois` publics, mais ne change pas les bornes de la période publique ; une ligne projet dont il porte la dernière saisie a, dans la version publique, pour dernière saisie son dernier mois publié avec saisie.
- **Table vide** : la commande écrit les deux pages, avec `vide` à la place du mois dans le nom de fichier. La période affichée est « aucune donnée », et les vues affichent leur état vide.
- **Dossier de sortie absent** : il est créé, ainsi que ses deux sous-dossiers.
- **Dossier de sortie non accessible en écriture** : la génération s'arrête avec un message qui cite le dossier, et rien n'est écrit.
- **Page ouverte dans un navigateur pendant la génération** : le renommage remplace le fichier. Le navigateur garde l'ancienne version jusqu'au rechargement.
- **Faux positif du scan** : il bloque les deux pages, la nominative comprise, jusqu'à ce que la liste d'exceptions soit complétée (section 7).
- **JavaScript désactivé, bloc de données illisible, ou erreur au premier rendu d'une vue, à l'ouverture de la page ou à la première ouverture de cette vue** : la coquille affiche un message explicite, jamais une page vide ni le seul « Chargement des données… » ([ECR-001](../ecrans/ECR-001-coquille-du-site.md) RN-3, [ECR-001](../ecrans/ECR-001-coquille-du-site.md) RN-4 et [ECR-001](../ecrans/ECR-001-coquille-du-site.md) RN-5).

## Écrans
| Écran | Changement |
|---|---|
| [ECR-001](../ecrans/ECR-001-coquille-du-site.md) — Coquille du site | créé ; révision du 2026-11-13 : mention des mois non publiés (version publique), règle de navigation sur l'erreur au premier rendu, période publique bornée aux mois publiés ; révision du 2026-11-17 : règle de navigation sur l'erreur au premier rendu étendue à la première ouverture d'une vue après le démarrage (page entière en « données illisibles ») |

## Services
| Service | Changement |
|---|---|
| SRV-006 — Composer les données publiques | créé ; mois non publiés exclus de la table et des effectifs publics ; indicateurs publics recalculés par SRV-004 sur la table restreinte aux mois publiés |
| SRV-007 — Préparer les données embarquées | créé ; période publique bornée aux mois publiés |
| SRV-008 — Assembler une page | créé |
| SRV-009 — Contrôler la page publique | créé ; zones exclues de la recherche par mot et par trigramme limitées ([ADR-0006](../decisions/0006-mois-non-publies-et-portee-du-scan.md)) ; contrôle d'absence des mois non publiés dans le bloc de données public |
| SRV-010 — Générer les livrables (commande) | créé ; appelle SRV-005, inchangé ; page publique remplacée en premier, droits `0644`, mois non publiés au rapport |
| SRV-011 — Agréger la table (moteur JS) | créé |
| SRV-012 — Décoder les données embarquées | créé |

## Interfaces et données
- **Commande** : `mise run generer`, qui lance `uv run python -m indicateurs --racine . --bascules config/bascules_pole.toml`, sans `--sortie` (M-26) : les pages vont dans `sortie/`. Le code de sortie et les sorties standard et d'erreur suivent [SPEC-0001](0001-lecture-des-sources-et-table-de-faits.md), section 7. La liste d'exceptions est lue dans `config/exceptions_antifuite.toml`.
- **Bloc de données** (`<script type="application/json">`) :
  - `version` ;
  - `meta` : date de génération, période (`periode.premier`, `periode.dernier` : bornes de la table en version nominative, premier et dernier mois publiés en version publique), empreintes, dates de modification ; noms des fichiers sources en version nominative seulement ; liste des mois non publiés en version publique seulement ;
  - `table` : colonnes, dictionnaires, lignes ;
  - `effectifs` : version publique seulement ;
  - `indicateurs` : ceux de [SPEC-0002](0002-indicateurs-independants-des-filtres.md) (`dernier_mois`, `lignes_projet`, `planif_sans_saisie`, `base_projection_obc`), calculés sur tous les mois en version nominative et sur les seuls mois publiés en version publique (section 4) ; le `fichier_source` de la liste planif en version nominative seulement ;
  - `budget_obc` ;
  - colonnes d'affichage calculées en Python, définies par [SPEC-0004](0004-vue-departement.md).
  
  Le détail du schéma est fixé par l'implémentation et couvert par CA-19.
- **Fichiers ajoutés au dépôt** : sources du site (CSS, moteur, affichage, gabarit), copies vendorisées et leur fichier de versions, faux DOM de test, `config/exceptions_antifuite.exemple.toml`, jeu synthétique et fichier de référence de la non-régression croisée.
- **Fichier de versions des bibliothèques** : outre les champs de la section 6, il consigne pour chaque bibliothèque si elle insère des feuilles de style (règle de `style-src`, M-25).
- **Configuration** : `.gitignore` gagne `/sortie/` et `config/exceptions_antifuite.toml` (présents dans la version de travail le 2026-11-13) ; la tâche `generer` de `mise.toml` ne gagne **pas** l'option `--sortie` (M-26) ; seule sa description change.

## Impacts
- **Sécurité** : M-15 à M-21 et M-23 à M-26 sont traduites en critères :
  - M-15 : CA-13 à CA-18, CA-44 à CA-46 (seuil par couple pôle-mois, pas d'effectif pour `Autres pôles`), CA-57 et CA-58 (seuil appliqué à `Autres pôles`), CA-59 à CA-63 (mois non publiés), CA-70 à CA-78 (indicateurs et période de la version publique calculés sur les mois publiés), CA-79 et CA-80 (contrôle d'absence des mois non publiés) ;
  - M-16 : CA-21 à CA-23 ;
  - M-17 : CA-26 à CA-30, CA-47 (caractères `Cf`), CA-48 (valeurs décodées), CA-64 à CA-66 (portée de la recherche par mot et par trigramme), CA-67 à CA-69 (tout ou rien à l'écriture, droits des pages) ;
  - M-18 : CA-8, CA-9 ;
  - M-19 : CA-4, CA-10 ;
  - M-20 : CA-24, CA-25 ;
  - M-21 : CA-6 ;
  - M-23 (liste d'exceptions hors dépôt et hors de portée des agents) : CA-49, CA-50 ;
  - M-24 (validation et traces de la liste d'exceptions) : CA-51, CA-52, CA-81 (comptage par couple mot excepté, texte distinct) ;
  - M-25 (`style-src`) : CA-23, CA-53 ;
  - M-26 (`--sortie` réservée aux tests) : CA-54 à CA-56.

  Les décisions de l'utilisateur sur M-15 (seuil mensuel, étendu à `Autres pôles`), M-17 (caractères invisibles), M-23 à M-26 sont intégrées ici le 2026-11-13. Les décisions prises après les revues de code et de sécurité de l'implémentation (mois non publiés, portée du scan, ordre de remplacement des pages, droits des pages, état d'erreur au premier rendu) le sont le même jour ; les deux premières sont formalisées par [ADR-0006](../decisions/0006-mois-non-publies-et-portee-du-scan.md). Les décisions qui le complètent (mois non publiés retirés des `jh_par_mois` publics, indicateurs publics calculés sur les seuls mois publiés, période et dernier mois publics bornés aux mois publiés, contrôle d'absence indépendant de la composition) sont intégrées le même jour. Les décisions prises après la revue de code de la Vue CDV ([SPEC-0005](0005-vue-cdv.md)) sont intégrées le 2026-11-17 : comptage des correspondances neutralisées par couple (mot excepté, texte distinct) et libellé de la ligne du rapport (section 7, CA-52, CA-81) ; état « données illisibles » de la page entière pour une erreur au premier rendu d'une vue ouverte après le démarrage (section 10, CA-82). La règle `deny` `Read(./config/exceptions_antifuite.toml)` et le motif `exceptions_antifuite\.toml` du hook `protect-donnees.sh` (M-23) sont en place dans la version de travail ; ils se vérifient par revue. La limite du hook sur `sortie` écrit sans barre oblique est acceptée par l'utilisateur. Les fichiers générés contiennent des données réelles : la règle `deny` des agents les couvre par leur préfixe `Indicateurs_` et par `sortie/**` (`.claude/settings.json`).
- **Architecture** : la vue Conteneurs (`docs/architecture/conteneurs.md`) gagne les pages HTML, le moteur et l'affichage JS dans le même changement que le code (agent `architect`).
- **Dépendances** : aucune nouvelle dépendance Python ni JS de test (le faux DOM est écrit à la main, [ADR-0005](../decisions/0005-test-de-l-affichage-par-faux-dom.md)). Les copies de Chart.js et de chartjs-plugin-datalabels sont téléchargées depuis leur distribution officielle au moment de l'implémentation (section 6) ; l'accord de principe vient d'[ADR-0002](../decisions/0002-refonte-table-de-faits-python-et-site-statique.md) et l'accès réseau est accordé par l'utilisateur.
- **Tests** : sans réseau ni horloge réelle. L'horloge est injectée et les dossiers de sortie sont temporaires. L'affichage se teste selon la section 11.
- **Ancien code** : `site/` reste une référence d'apparence jusqu'à la fin de la refonte ([ADR-0002](../decisions/0002-refonte-table-de-faits-python-et-site-statique.md)).

## Questions ouvertes
Aucune.

## Historique des révisions
| Date | Changement |
|---|---|
| 2026-11-23 | Révision groupée : CA-10 précise que la période de la page publique est bornée aux mois publiés ; CA-37 reformulé (HTML hors scripts et bloc de données sans élément des vues nominatives, code d'affichage présent mais jamais exécuté, zones où le scan ne cherche que noms complets et identifiants : code intégré, bloc `<style>`, politique de sécurité de contenu au format attendu, empreintes `sha256`) ; liste `adr` du front matter sur une ligne, pour que la colonne ADR de la synthèse soit remplie. |
