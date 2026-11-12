# Description de l'outil — Indicateurs Département d'Architecture

Document de présentation fonctionnelle, destiné à quelqu'un qui découvre
l'outil (nouveau collègue, responsable, repreneur du projet) — pas une
documentation de code. La documentation technique de référence reste
[`CLAUDE.md`](../CLAUDE.md) ; ce document s'appuie sur elle et sur une lecture
directe du code (`scripts/export_data.py`, `site/js/app.js`,
`site/js/individual-export-renderer.js`) pour s'assurer que ce qui est décrit
correspond bien à ce que l'outil fait réellement aujourd'hui. Chaque endroit
où la documentation existante et le code divergent est signalé explicitement
plutôt que tranché arbitrairement.

---

## 1. Vue d'ensemble

### À quoi sert l'outil

Le département d'Architecture suit son activité (qui travaille sur quoi,
combien de temps, sur quel projet ou quelle chaîne de valeur) via Sciforma,
l'outil de saisie de temps de l'entreprise. Sciforma produit des exports
Excel bruts, ligne à ligne, qui ne sont pas directement lisibles comme
tableau de pilotage : il faut les retravailler (tableaux croisés dynamiques,
formules) pour en tirer des indicateurs.

Cet outil **remplace ce retravail manuel dans Excel** par un mini-site web
qui affiche déjà les indicateurs prêts à consulter, filtrer et exporter — sans
avoir besoin d'Excel ni de compétence sur les tableaux croisés dynamiques.

### Comment il fonctionne, dans les grandes lignes

L'outil a deux parties :

1. **Un script de préparation des données** (`scripts/export_data.py`,
   Python). Il lit les derniers exports Sciforma déposés dans des dossiers
   dédiés, nettoie et recalcule certaines informations, et produit des
   fichiers de données prêts à afficher.
2. **Un site statique** (dossier `site/`) : des pages web qui affichent ces
   données sous forme de tableaux, graphiques et indicateurs. "Statique"
   veut dire qu'il n'y a **aucun serveur à installer ni à maintenir** — le
   site est un ensemble de fichiers qui s'ouvrent directement dans un
   navigateur (double-clic) ou depuis un dossier partagé sur le réseau.

Le cycle d'utilisation mensuel est donc : déposer le nouvel export Sciforma
→ lancer le script (ou double-cliquer sur `maj_donnees.bat`, un raccourci qui
fait la même chose sans ouvrir de ligne de commande) → rafraîchir la page du
site dans le navigateur. Rien d'autre n'est nécessaire.

### Deux versions du site

L'outil produit **deux sites identiques dans leur présentation, mais pas dans
leur contenu** :

- **La version nominative** (`site/Indicateurs département ARCH.html`) :
  réservée à un usage interne restreint. Elle contient le détail par
  collaborateur (qui a saisi quoi), les classements, les fiches
  individuelles.
- **La version publique** (`site/Indicateurs département ARCH (public).html`) :
  destinée à une diffusion plus large. Elle présente les **mêmes
  indicateurs agrégés** (mêmes totaux par CDV, par groupe d'activité, par
  projet...) mais **ne contient aucun nom** — ni de collaborateur, ni de
  prestataire. Les noms ne sont pas masqués à l'écran : ils sont
  **physiquement absents** du fichier de données qui alimente cette version,
  ce qui est vérifié automatiquement à chaque génération (voir section 6).

Les deux versions partagent exactement le même code d'affichage : une
correction ou une amélioration faite une fois vaut pour les deux.

---

## 2. Sources de données

Trois dossiers à la racine du projet reçoivent chacun un type d'export
Sciforma différent. Dans chaque dossier, l'outil retient automatiquement le
fichier **le plus récemment modifié** (peu importe son nom) — pas besoin de
supprimer les anciens exports, juste de s'assurer que le bon fichier est bien
le plus récent du dossier. Le nom du fichier réellement retenu est affiché au
démarrage du script, pour vérification.

### `Export_charge/` — la source principale

Contient l'export Sciforma "brut" de la charge de travail, onglet
**"Sciforma"** : une ligne par personne, par mois et par activité, avec le
nombre de jours-homme (JH) saisis. Colonnes utilisées : le mois, le nom de la
personne, l'activité et son regroupement ("Parent" — CDV ou regroupement
transverse), l'objet de coût, le pôle OGUR de rattachement, le secteur, et
les JH interne/externe (AT). C'est de loin la source qui alimente la quasi
totalité des indicateurs du site.

### `Export_planif/` — un indicateur, et un seul

Un fichier séparé, dédié **uniquement** à l'indicateur "Sans aucune saisie
(planif)" de la Vue Projet (voir section 4). Sa structure est différente de
l'export de charge : c'est un export hiérarchique (une ligne par
regroupement, puis des lignes détaillées en-dessous), avec une colonne
"Charge finale" qui indique si une activité a été planifiée ou non. Ce
fichier ne sert à rien d'autre — ses colonnes ne sont jamais mélangées avec
celles de `Export_charge/`.

### `Export_OBC/` — le budget annuel validé

Contient le budget annuel validé par objet de coût (colonnes "JH INT"/"JH
EXT"), c'est-à-dire le montant de jours-homme que chaque objet de coût est
censé consommer sur l'année. **Cette information n'existe nulle part dans
l'export Sciforma de charge** : c'est une donnée saisie et validée à part
(historiquement dans un classeur Excel retravaillé à la main ; depuis le
2026-09-17, dans ce dossier dédié à l'export tabulaire, plus fiable). Elle
alimente l'"État du consommé par OBC" (section 3), qui compare le réalisé au
budget.

### Ce que le script transforme à l'import

Avant tout calcul, plusieurs opérations sont appliquées sur l'export de
charge :

- **Exclusion des lignes "Générique"** : certaines lignes de Sciforma
  correspondent à une allocation générique/placeholder, pas à une personne
  réelle. Elles sont retirées entièrement — jamais comptées dans aucun
  total, aucun graphique, aucun classement.
- **Bascules de pôle OGUR** : certaines personnes sont rattachées dans
  Sciforma à un pôle générique qui ne reflète pas leur rattachement réel.
  Deux corrections sont appliquées systématiquement : les personnes dont le
  nom contient "FPI", "CGA" ou "NDO" sont reclassées du pôle A500 vers A521 ;
  celles relevant de la règle "GCL" sont reclassées de A510 vers
  A530.
- **Quatre colonnes recalculées**, absentes de l'export brut mais
  nécessaires aux indicateurs (elles existaient par formule dans l'ancien
  classeur Excel retravaillé, qui n'est plus utilisé) :
  - **Type de projet** (PRARCH / Hors Socle) : déduit de l'objet de coût.
    "Hors Socle" si l'objet de coût est un code projet à 7 caractères
    (format "Pxx-xxx") ; "PRARCH" si l'objet de coût contient ce mot.
  - **Socle** : "Socle" si le libellé de l'activité commence par "8-4" (sert
    au Focus CDV 8, voir section 3).
  - **Code projet** : recopie le libellé de l'activité s'il commence par un
    code projet ("Pxx-..."), vide sinon — détermine si une ligne est "un
    projet".
  - **Étude** : recopie le libellé de l'activité s'il correspond au motif
    d'une étude, vide sinon.
- **Regroupement par groupe d'activité** : chaque activité est classée dans
  l'une de 14 grandes catégories (CDV, PIN, TRF, Veille, activités MASSENA/
  MEGA, AIE, activités RUN, activités diverses, rituels internes
  opérationnels, activité de management, rituels RH, gouvernance du
  département, activités post-projets) selon le début de son libellé — ou
  "Non classé" si aucune catégorie ne correspond. Les 9 chaînes de valeur
  (CDV) sont reconnues par leur numéro en tête de libellé, pas par le mot
  "CDV" (qui n'apparaît pas dans les libellés Sciforma).
- **Identification des prestataires** : une ligne est considérée comme
  portée par un prestataire externe si le nom contient le mot "prestataire".

### Le flux complet

```
Dépôt du fichier Excel dans Export_charge/ (et, si besoin, Export_planif/, Export_OBC/)
        │
        ▼
python scripts/export_data.py   (ou double-clic sur maj_donnees.bat)
        │  lit, nettoie, recalcule, vérifie la cohérence des totaux
        ▼
site/data_nominatif.js  +  site/data_public.js  +  Export_individuel/*.html
        │
        ▼
Rafraîchir la page du site dans le navigateur — les indicateurs sont à jour
```

Le script s'arrête avec un message clair (jamais un plantage muet) si une
colonne attendue est absente d'un fichier source, ou si les totaux recalculés
ne correspondent pas au fichier source.

---

## 3. Les vues, une par une

Le site est organisé en onglets, chacun répondant à une question de pilotage
différente. Un système de filtres (mois, pôle OGUR, parfois CDV) s'applique à
l'intérieur de chaque vue, en plus des filtres qui lui sont propres.

**Remarque sur "CAF"** : la demande de ce document mentionnait une vue "CAF"
(a priori un suivi de sur/sous-occupation par rapport à une capacité
théorique). **Cette vue n'existe pas** et aucune trace du sigle "CAF"
n'apparaît nulle part dans le code, la documentation ou les données —
recherche exhaustive faite pour ce document. Il n'existe aujourd'hui aucun
indicateur de taux de charge par rapport à une capacité disponible : la
donnée manquante serait la capacité théorique de chaque collaborateur
(jours ouvrés, temps partiel...), qui n'est jamais collectée par cet outil.
Signalé ici plutôt que tranché — voir aussi la proposition correspondante en
section 7.

### Vue Département

**Question à laquelle elle répond** : "comment se répartit la charge de
travail de tout le département, et qui contribue le plus ?"

Vue de synthèse consolidée sur l'ensemble du département, filtrable par mois
et par pôle OGUR. Elle affiche :
- un tableau **"Détail par regroupement (Parent)"** : une ligne par CDV
  (toujours détaillée individuellement) ou par groupe d'activité consolidé
  (les regroupements transverses comme "PIN" sont fusionnés en une seule
  ligne). Cliquer une ligne déplie la liste des activités qui la composent,
  puis (en version nominative) les collaborateurs qui y ont contribué ;
- un graphique de répartition par regroupement, **cliquable** : cliquer une
  barre fait défiler et surligne la ligne correspondante du tableau
  au-dessus ;
- un graphique de répartition par groupe d'activité (les 14 catégories,
  camembert) ;
- un **classement des collaborateurs** (version nominative uniquement) —
  absent de la version publique.

Un contrôle interne vérifie à chaque affichage que la somme des lignes du
tableau retombe exactement sur le total département affiché — un écart
déclenche un message technique en coulisses (console du navigateur, invisible
à l'écran).

### Vue CDV

**Question** : "que fait-on sur chacune des 9 chaînes de valeur de
l'architecture, et comment cela évolue-t-il dans l'année ?"

Regroupe l'activité (projets et hors-projets) par CDV et par regroupement
transverse. Toujours affiché dans **l'ordre numérique des CDV** (1 à 9),
jamais par volume. Chaque CDV a sa **couleur propre et fixe**, la même
partout sur le site (CDV1 bleu foncé, CDV2 orange, CDV3 vert turquoise, etc.)
— une CDV donnée garde toujours la même couleur, même quand elle n'a aucune
donnée un mois donné.

Contenu :
- un tableau "Détail par CDV" — accordéon dépliable, activité par activité,
  avec (en nominatif) le détail des collaborateurs par activité ;
- un camembert de répartition des JH entre les 9 CDV, **cliquable** (une
  part cliquée déplie et surligne la ligne correspondante du tableau) ;
- **"Focus CDV 8"** : la CDV 8 est mise à part, avec un graphique dédié
  répartissant son temps entre activités "Socle" (récurrentes) et le reste ;
- un graphique d'**évolution des CDV depuis le début de l'année**, une
  couleur par mois, qui permet de voir la tendance de charge de chaque CDV
  au fil des mois.

Peut se filtrer sur les projets uniquement, le hors-projet, ou tout.

### Vue Collaborateur

**Question** : "que fait telle personne, et comment se répartit son temps ?"

Navigation en trois niveaux : tous les pôles OGUR → un pôle → un
collaborateur. La fiche d'un collaborateur affiche son détail mensuel par
regroupement puis par activité/projet, ainsi que trois indicateurs
**exclusifs** qui couvrent l'intégralité de son activité :
- **Nombre de projets** : les lignes avec un code projet ;
- **Activités projets terminés** : le suivi de sécurité fait après la
  clôture officielle d'un projet (ne compte plus comme un projet) ;
- **Autres activités** : tout le reste (rituels, run, management...).

Chacun de ces trois indicateurs est cliquable et déplie la liste détaillée
correspondante. Un camembert reprend ces trois catégories visuellement.

Cette vue est **entièrement absente de la version publique** — elle contient
par nature un détail nominatif.

### Vue Projet

**Question** : "quels projets sont suivis, sont-ils actifs, respectent-ils
leur rythme de saisie ?"

Vue centrée sur les projets identifiés par leur code (format "Pxx-xxx"),
avec un premier filtre par CDV en tête de vue. Comprend :
- des tuiles cliquables mettant en avant les situations à surveiller :
  - **"Nouveautés — <mois>"** : projets dont la toute première saisie
    correspond au mois choisi (ou au dernier mois disponible par défaut) ;
  - **"Études distinctes"** : nombre et volume des activités identifiées
    comme des études ;
  - **"Inactifs depuis 3 mois+"** : projets sans saisie depuis au moins 3
    mois de saisie révolus (voir la règle exacte en section 4) ;
  - **"Sans aucune saisie (planif)"** : projets planifiés mais jamais
    saisis, calculé à partir du fichier planif indépendant ;
- des graphiques de répartition (nombre de projets / consommé) entre
  catégories **Hors Socle** et **PRARCH**, qui basculent automatiquement en
  répartition projet-par-projet dès qu'une CDV précise est sélectionnée ;
- un tableau **"Détails des projets"**, regroupé par CDV, avec une
  **recherche par code ou nom de projet**, et une coloration des lignes en
  rouge (aucune saisie du tout) ou orange (inactif depuis 3 mois+) — toujours
  accompagnée d'un badge texte, pas seulement une couleur.

Cliquer sur un projet déplie la liste des collaborateurs ayant travaillé
dessus (nominatif, absent en version publique).

### État du consommé par OBC

**Question** : "consomme-t-on plus ou moins que le budget validé sur chaque
objet de coût ?"

Compare, pour chaque objet de coût budgété, le consommé réel au budget annuel
validé (au prorata du nombre de mois écoulés), avec l'écart correspondant.
Une projection à l'année, extrapolant le rythme moyen constaté, est
disponible en vue cumulée (pas sur un mois isolé). Les projets et études
ponctuels (sans budget dédié) forment une catégorie à part, "Projets hors
socle", clairement distinguée du reste plutôt que masquée ou mélangée.

Un graphique d'évolution mensuelle par objet de coût complète le tableau.

### Vue Prestataire

**Question** : "quelle est la contribution du personnel externe, et sur
quoi ?"

Filtrable comme la Vue Département (mois, pôle, CDV). Affiche le nombre de
prestataires distincts, leur volume global, leur part dans le total
département, un tableau détaillé par prestataire (nom cliquable, qui ouvre la
fiche complète du collaborateur dans la Vue Collaborateur), et un tableau
**"Croisement prestataire × projet"** qui classe les projets par part de JH
portée par de l'externe. Par construction, le personnel externe ne logue
jamais de JH interne — les graphiques de cette vue sont donc entièrement
portés par la série "AT" (externe).

### Export individuel (fichier autonome par collaborateur)

Ce n'est pas une vue du site consulté en ligne mais un **fichier
supplémentaire, généré à part**, à remettre à un collaborateur. Voir détail
en section 5 (Exports) et section 6 (Confidentialité).

---

## 4. Les indicateurs, un par un

Convention : **[consolidé]** = jamais de donnée nominative ; **[nominatif]**
= repose sur un détail par personne, absent de la version publique.

### Indicateurs transverses (réutilisés par plusieurs vues)

| Indicateur | Où | Ce qu'il mesure | Calcul | Source | Seuil/alerte |
|---|---|---|---|---|---|
| JH consommé (Total / Interne / AT / Part AT) **[consolidé]** | Quasi toutes les vues | Volume de travail réalisé et sa répartition interne/externe | Somme des JH saisis, décomposée interne/AT ; Part AT = AT / Total | `Export_charge/` | Aucun |
| Nombre de projets distincts **[consolidé]** | Département, CDV, Collaborateur, Prestataire (une méthode) ; Vue Projet (une autre méthode) | Taille du portefeuille de projets suivis | **Attention : deux définitions coexistent** — (1) nombre de libellés d'activité distincts ayant un code projet, utilisée par Département/CDV/Collaborateur/Prestataire ; (2) nombre de codes projet distincts après fusion des variantes pré/post-clôture, utilisée par la Vue Projet. Un même filtre peut donc afficher un chiffre légèrement différent selon la vue — écart de méthode connu, pas un bug de saisie | `Export_charge/` | Aucun |
| Répartition Projets / Activités projets terminés / Autres activités **[nominatif ou consolidé selon la vue]** | Vue Collaborateur, Vue Prestataire, Export individuel | Répartit 100 % du temps d'une personne (ou d'un groupe) en 3 catégories **exclusives** | Projets = code projet ET pas une activité post-projet ; Activités projets terminés = suivi de sécurité post-clôture ; Autres = le reste | `Export_charge/` | Aucun |

### Vue Département

| Indicateur | Ce qu'il mesure | Calcul | Source | Seuil |
|---|---|---|---|---|
| Détail par regroupement (Parent) **[consolidé + drill-down nominatif]** | JH par CDV/regroupement, nombre de projets distincts, drill-down jusqu'au collaborateur | Somme par regroupement ; CDV toujours détaillées, transverses consolidés par groupe d'activité | `Export_charge/` | Contrôle de cohérence : somme des lignes = total département |
| Répartition par groupe d'activité **[consolidé]** | Poids de chacune des 14 catégories d'activité | Somme JH par catégorie | `Export_charge/` | "Non classé" si aucune catégorie ne correspond |
| Classement des collaborateurs **[nominatif]** | Qui contribue le plus, sur le périmètre filtré | Tri par JH total décroissant | `Export_charge/` | Aucun ; absent en version publique |

### Vue CDV

| Indicateur | Ce qu'il mesure | Calcul | Source | Seuil |
|---|---|---|---|---|
| Répartition des JH entre les 9 CDV **[consolidé]** | Poids relatif de chaque CDV | Somme JH par CDV, les 9 uniquement (transverses exclus) | `Export_charge/` | Aucun |
| Focus CDV 8 (Socle vs Autres) **[consolidé]** | Part du temps CDV8 passée sur des activités "Socle" récurrentes | Somme JH des lignes CDV8 dont l'activité commence par "8-4" vs le reste | `Export_charge/` | Aucun ; déclinaison mois par mois pas encore faite (voir section 7) |
| Évolution des CDV depuis janvier **[consolidé]** | Tendance mensuelle de charge par CDV | Somme JH par CDV et par mois | `Export_charge/` | Aucun |
| Détail par CDV, collaborateurs par activité **[nominatif]** | Qui a travaillé sur quelle activité d'une CDV | Comptage/somme des collaborateurs distincts par activité | `Export_charge/` | Aucun ; absent en version publique |

### Vue Collaborateur

| Indicateur | Ce qu'il mesure | Calcul | Source | Seuil |
|---|---|---|---|---|
| Nombre de projets (du collaborateur) **[nominatif]** | Combien de projets distincts, et combien de JH | Lignes à code projet, hors activités post-projet | `Export_charge/` | Aucun |
| Activités projets terminés (du collaborateur) **[nominatif]** | Suivi de sécurité post-clôture, en nombre et JH | `groupeActivite == "Activité post projets"` | `Export_charge/` | Aucun |
| Autres activités (du collaborateur) **[nominatif]** | Le reste de l'activité (rituels, run...) | Ni projet, ni activité post-projet | `Export_charge/` | Aucun ; contrôle de cohérence : les 3 catégories reconstituent 100 % des lignes du collaborateur |

### Vue Projet

| Indicateur | Ce qu'il mesure | Calcul | Source | Seuil / alerte |
|---|---|---|---|---|
| Projets distincts, JH total/interne/AT **[consolidé]** | Taille et volume du portefeuille filtré | Voir "Nombre de projets" ci-dessus (méthode par code fusionné) | `Export_charge/` | Aucun |
| Nouveautés — \<mois\> **[consolidé, drill-down nominatif]** | Projets démarrés sur le mois de référence | Première saisie connue du projet == mois de référence (le mois filtré, ou le dernier mois disponible si aucun filtre) | `Export_charge/` | Aucun (indicateur d'information) |
| Études distinctes + JH **[consolidé, drill-down nominatif]** | Nombre et volume des activités "étude" | Activités dont le libellé correspond au motif d'étude | `Export_charge/` | Aucun |
| Inactifs depuis 3 mois+ **[consolidé, drill-down nominatif]** | Projets dont la dernière saisie remonte à 3 mois de saisie ou plus | Écart, en **mois de saisie** (jamais en jours calendaires), entre le dernier mois disponible dans les données et la dernière saisie connue du projet | `Export_charge/` | **Seuil : 3 mois de saisie.** Priorité au rouge "sans saisie" si aucune saisie n'existe du tout |
| Sans aucune saisie (Sciforma) **[consolidé]** | Projets sans aucune JH sur toute la période | Aucune ligne à JH > 0 sur l'historique | `Export_charge/` | N'a plus de tuile dédiée (retirée) ; sert encore à la coloration rouge du tableau et aux notes du PPT |
| Sans aucune saisie (planif) **[consolidé]** | Activités planifiées mais jamais chargées | Colonne "Charge finale" = 0 dans le fichier planif | `Export_planif/` (**source indépendante**) | Aucun ; à ne pas confondre avec l'indicateur précédent malgré le nom proche |
| Répartition Hors Socle / PRARCH **[consolidé]** | Poids des projets ponctuels (Hors Socle) vs les projets PRARCH | Classification recalculée depuis l'objet de coût | `Export_charge/` | Aucun ; bascule en répartition par projet si une CDV précise est sélectionnée |
| Nombre de projets actifs par mois / Consommé par mois **[consolidé]** | Dynamique mensuelle du portefeuille | Comptage/somme par mois | `Export_charge/` | Aucun |

### État du consommé par OBC

| Indicateur | Ce qu'il mesure | Calcul | Source | Seuil |
|---|---|---|---|---|
| Consommé / Budget annuel validé / Écart **[consolidé]** | Respect du budget par objet de coût | Écart = consommé − prévision au prorata du nombre de mois écoulés | `Export_charge/` (consommé) + `Export_OBC/` (budget) | Signalé visuellement (couleur) si l'écart est défavorable |
| Projection à l'année **[consolidé]** | Extrapolation du consommé au rythme moyen constaté | Moyenne mensuelle réelle × mois restants, séparément interne/AT | `Export_charge/` | Disponible en vue cumulée uniquement ; présentée explicitement comme une hypothèse, pas une prévision garantie |
| Projets hors socle (JH) **[consolidé]** | Volume des projets/études ponctuels, sans budget dédié | Somme JH des lignes classées "Hors Socle" | `Export_charge/` | Aucun budget associé par nature |
| Évolution mensuelle des OBC **[consolidé]** | Tendance de consommation par objet de coût dans l'année | Somme JH par OBC et par mois | `Export_charge/` | Aucun |

### Vue Prestataire

| Indicateur | Ce qu'il mesure | Calcul | Source | Seuil |
|---|---|---|---|---|
| Prestataires distincts, Total JH **[nominatif au niveau détail, consolidé en tuile]** | Volume porté par l'externe | Comptage/somme sur les lignes identifiées comme prestataires | `Export_charge/` | Aucun |
| Part du département **[consolidé]** | Poids de l'externe dans la charge totale | JH prestataires / JH total tous collaborateurs, même filtre | `Export_charge/` | Aucun |
| Croisement prestataire × projet **[consolidé]** | Projets les plus portés par de l'externe | Part des JH prestataires dans le JH total de chaque projet | `Export_charge/` | Aucun ; trié par part décroissante |

---

## 5. Les exports

L'outil permet d'extraire son contenu vers d'autres formats, pour
présentation ou partage.

### Export graphique (PNG)

Chaque graphique a deux boutons : **Télécharger** (image PNG haute
résolution, fond blanc, nom de fichier explicite) et **Copier** (copie
directe dans le presse-papiers pour coller dans PowerPoint/Word — nécessite
un navigateur récent).

### Export Excel des tableaux "Détail"

Tout tableau intitulé "Détail..." (7 au total : regroupement Parent, CDV,
pôle OGUR, regroupement et activité/projet côté Collaborateur, projet, objet
de coût, prestataire) a un bouton "Exporter en Excel" qui reprend
exactement ce qui est actuellement déplié à l'écran.

### Export Excel des indicateurs cliquables (KPI)

Les tuiles cliquables (Nouveautés, Sans aucune saisie, Inactifs, Études côté
Projet ; Nombre de projets, Autres activités, Activités projets terminés
côté Collaborateur) ont elles aussi un bouton d'export Excel — mais celui-ci
exporte **toujours l'intégralité** des lignes concernées, pas seulement ce
qui est actuellement déplié à l'écran.

### Export PowerPoint

Un bouton en en-tête du site génère une présentation `.pptx` de 5 diapositives
(titre, CDV + Focus CDV8, activités, projets, OBC), avec des notes d'analyse
automatiques dans le volet Notes de chaque diapositive (constat chiffré,
comparaison au mois précédent et à la moyenne depuis janvier, points de
vigilance). Le périmètre est toujours le département entier, indépendamment
des filtres actifs à l'écran ; seuls le mois et le mode cumul/isolé sont
choisis au moment de la génération.

### Export individuel (fichier HTML par collaborateur)

Le plus élaboré des exports : un fichier `.html` **totalement autonome**
(fonctionne en double-clic, sans lien vers le site), à remettre à un
collaborateur, avec 3 onglets : ses propres indicateurs, les agrégats de son
pôle (sans détail nominatif sur ses collègues), et les agrégats du
département entier. Voir le détail du contenu et des garanties en section 6.

**Deux façons de le produire, pour un résultat strictement identique** :
- **Depuis le site**, bouton "Générer ce fichier" (un collaborateur) ou
  "Générer pour tous (.zip)" (tous en une fois) ;
- **Automatiquement**, à chaque exécution de `scripts/export_data.py`, qui
  régénère un fichier par collaborateur éligible dans le dossier
  `Export_individuel/` (à la racine du projet) sans action manuelle.

Les deux chemins utilisent le même gabarit et le même moteur de rendu —
vérifié octet pour octet identiques, pas seulement supposé.

---

## 6. Confidentialité et périmètre

### Le principe : absence, pas masquage

La séparation nominatif/public ne consiste pas à cacher des noms à
l'affichage : les noms sont **structurellement absents** du fichier de
données qui alimente la version publique. Un simple examen du code source de
la page publique ne révèle donc aucun nom, même en cherchant.

### Ce qui disparaît en version publique

- la Vue Collaborateur et la Vue Prestataire (retirées de la navigation) ;
- le classement des collaborateurs de la Vue Département ;
- le niveau "collaborateur" du tableau "Détail par regroupement (Parent)" ;
- le détail par collaborateur des activités CDV, des projets et des études.

Tout le reste (indicateurs de volume, alertes, répartitions, export PPT)
reste identique entre les deux versions.

### Le garde-fou anti-fuite

Après avoir construit le fichier de données publiques, le script constitue
la liste de tous les noms de collaborateurs et de prestataires connus, puis
**scanne l'intégralité du texte** du fichier public pour vérifier qu'aucun
de ces noms n'y apparaît — y compris sous une variante de casse ou d'accent.
**Si un seul nom est détecté, le fichier public n'est tout simplement pas
écrit** : le script s'arrête avec un message d'erreur explicite plutôt que
de produire un fichier qui fuiterait une identité. Le même mécanisme protège
chaque export individuel (voir plus bas).

### Export individuel : ce qui est embarqué

Le fichier généré pour une personne ne contient que : ses propres lignes
(champ nom lui-même retiré, implicite puisque c'est son fichier), et des
**agrégats uniquement** pour son pôle et pour le département — jamais une
ligne brute appartenant à un collègue, même non affichée à l'écran. Le même
scan anti-fuite que ci-dessus est appliqué au texte final du fichier avant
tout téléchargement.

Une limite est assumée et documentée explicitement plutôt que masquée : le
détail par activité d'un pôle est affiché sans seuil minimal d'effectif — un
pôle à une seule personne verrait donc, dans son propre fichier, un détail
d'activité qui correspond entièrement à lui-même (pas à un collègue, mais la
lecture reste possible). Décision produit assumée, reconfirmée lors de
l'ajout de ce détail.

### Les prestataires exclus de l'export individuel

Les prestataires ne figurent pas dans la liste des collaborateurs proposée
pour l'export individuel : leur "nom" Sciforma est un code de mission, pas
une identité au sens où l'entend cette fonctionnalité — ils disposent déjà de
leur propre Vue Prestataire.

---

## 7. Propositions d'amélioration

Classées par thème. **[CORRECTION]** = quelque chose qui ne va pas
aujourd'hui. **[ÉVOLUTION]** = ajout de confort ou de valeur, rien de cassé
sans lui. Vérifié avant proposition que la fonction n'existe pas déjà.

### Fiabilité des données

- **[CORRECTION] Absence de champ "année" dans les données.** Le mois est
  stocké comme un simple numéro (1 à 12), sans année associée nulle part.
  Tant que les données ne couvrent qu'une seule année civile, cela ne pose
  aucun problème — mais le jour où l'historique dépassera 12 mois sans
  réinitialisation, janvier d'une année et janvier de la suivante
  fusionneraient silencieusement dans le même total. *Impact : élevé (risque
  de chiffres faux sans aucun message d'erreur). Effort : nécessite d'abord
  une décision (le fichier source sera-t-il toujours limité à une année, ou
  faut-il gérer plusieurs années ?), puis un chantier de taille moyenne.*
- **[CORRECTION] Unification du comptage "nombre de projets".** Deux
  définitions coexistent selon la vue (voir section 4) — un même filtre peut
  afficher deux chiffres légèrement différents entre la Vue Département et
  la Vue Projet. *Impact : moyen (source de confusion, pas de perte de
  données). Effort : faible pour au moins afficher clairement que les deux
  méthodes diffèrent ; moyen pour les unifier réellement (décision produit
  au préalable : laquelle des deux définitions doit devenir la référence).*
- **[CORRECTION] Identité d'un collaborateur = son nom Sciforma brut,
  sans identifiant stable.** Deux personnes portant strictement le même nom
  seraient fusionnées dans tous les totaux et dans l'export individuel de
  l'une comme de l'autre. *Impact : potentiellement élevé si le cas se
  présente, mais aucun cas connu à ce jour. Effort : faible pour vérifier
  qu'aucun doublon n'existe actuellement dans les données ; plus élevé pour
  un identifiant stable si Sciforma en fournit un exploitable.*
- **[ÉVOLUTION] Historiser les exports.** Conserver, à chaque génération,
  un petit résumé daté (totaux clés, nombre d'alertes) permettrait de
  répondre à une limite déjà signalée par l'outil lui-même dans les notes du
  PPT ("un seul instantané ne permet pas de dire si la situation s'aggrave ou
  se résorbe"). *Besoin : comparer une génération à la précédente, pas
  seulement au mois précédent dans les mêmes données. Effort : moyen.*

### Lisibilité

- **[CORRECTION] Deux commentaires internes au code mentionnent encore
  l'ancien classeur Excel ("TCD_OBC sans projet hors socle"), remplacé
  depuis le 2026-09-17.** Sans conséquence pour l'affichage, mais peut
  induire en erreur un futur lecteur du code. *Effort : très faible.*
- **[CORRECTION] Le texte de pied de page de la présentation PowerPoint
  générée affiche "Source : Historisation Sciforma"** — le nom de l'ancien
  onglet Excel, pas celui utilisé depuis la migration vers le fichier brut.
  Contrairement au point précédent, celui-ci est **visible par toute
  personne qui reçoit le PPT**. *Impact : mineur mais visible en externe.
  Effort : très faible.*
- **[CORRECTION] La plupart des contrôles de cohérence internes ne
  s'affichent que dans la console technique du navigateur**, invisible à
  l'écran normal — sauf un, dans la Vue Département, qui affiche un
  bandeau "⚠ Écart de cohérence" directement dans le tableau concerné.
  *Besoin : généraliser ce motif déjà existant aux autres contrôles jugés
  importants pour la confiance dans les chiffres affichés. Effort : moyen
  (plusieurs dizaines de contrôles à revoir un par un).*

### Nouvelles vues et indicateurs utiles au vu des données disponibles

- **[ÉVOLUTION] Deux colonnes déjà extraites de Sciforma ne sont utilisées
  nulle part sur le site** : le **Secteur** et l'**Activité CAEI**. Elles
  sont lues, nettoyées et portées sur chaque ligne, mais aucune vue, aucun
  filtre, aucun graphique ne s'en sert aujourd'hui. Vérifié directement dans
  le code (`site/js/app.js`), pas supposé. *Besoin : à évaluer avec le
  métier — ces deux champs portent-ils un axe de regroupement ou de filtre
  qui manque aujourd'hui ? Effort : faible à moyen selon ce qui en ressort.*
- **[ÉVOLUTION] Pôle OGUR comme axe de regroupement avec sous-totaux**,
  et non plus seulement comme filtre. Déjà identifié par le projet lui-même
  comme reste-à-faire (CLAUDE.md, "Statut d'implémentation") — repris ici
  pour mémoire, pas une idée nouvelle. *Effort : moyen à élevé, touche
  plusieurs vues.*
- **[ÉVOLUTION] Déclinaison mensuelle du Focus CDV 8** (Socle vs Autres,
  mois par mois plutôt que cumulé). Également déjà identifié comme
  reste-à-faire par le projet. *Effort : faible à moyen, le graphique
  d'évolution mensuelle existe déjà pour d'autres indicateurs et peut servir
  de modèle.*
- **[ÉVOLUTION, sous condition] Un indicateur de taux de charge (type
  "CAF"/sur-sous-occupation) vs une capacité théorique.** Voir la remarque en
  section 3 : cette donnée (jours ouvrés ou capacité disponible par
  personne) n'est **collectée nulle part** par l'outil actuel. Impossible à
  construire sans une nouvelle source de données. *Besoin à confirmer avec
  le métier avant tout chiffrage d'effort.*

### Ergonomie

- Rien d'anormal identifié à ce jour au-delà des points déjà couverts
  ci-dessus (recherche, filtres, dépliages sont déjà présents et cohérents
  d'une vue à l'autre).
- **[ÉVOLUTION] Accessibilité clavier/lecteur d'écran.** Le site n'utilise
  quasiment aucun attribut d'accessibilité (`aria-*`, rôles) au-delà d'un
  seul bouton — vérifié par recherche exhaustive dans le code. Les
  accordéons natifs (`<details>`) restent utilisables au clavier par défaut
  du navigateur, mais les lignes de tableau cliquables personnalisées n'ont
  pas d'équivalent clavier explicite. *Besoin : à évaluer selon si une
  personne malvoyante ou à mobilité réduite doit consulter le site. Effort :
  moyen à élevé pour un traitement complet.*

### Performance

- **[ÉVOLUTION] Rendu de toutes les vues au chargement de la page**, y
  compris celles jamais consultées dans la session — vérifié dans le code
  (`init()` rend les 6 vues d'un coup, avant même que l'utilisateur ait
  choisi laquelle regarder). Sans conséquence perceptible sur le volume de
  données actuel, mais le temps de premier affichage grandira mécaniquement
  avec chaque nouveau mois de données. *Effort : moyen (rendre chaque vue
  seulement au moment où elle est effectivement consultée).*

### Maintenabilité

- **[CORRECTION] Le projet n'est pas suivi dans un outil de gestion de
  versions (Git).** Aucun historique des modifications, aucune possibilité
  de revenir en arrière, aucune base pour automatiser des vérifications à
  chaque changement. *Impact : élevé sur le long terme, en particulier si
  plusieurs personnes doivent un jour travailler sur le projet. Effort :
  faible à mettre en place, mais implique un changement d'habitude de
  travail.*
- **[CORRECTION] Aucune liste figée des versions des outils utilisés**
  (Python, bibliothèque de lecture Excel) ni des 4 bibliothèques JavaScript
  embarquées dans le site (dont une datant de plusieurs années). Rien ne
  garantit aujourd'hui qu'une réinstallation du projet sur un autre poste
  utilise les mêmes versions. *Effort : faible à documenter, plus élevé pour
  mettre en place une vraie politique de mise à jour.*
- **[ÉVOLUTION] Committer un test automatisé qui exécute réellement le
  site** (pas seulement la préparation des données côté Python). Aujourd'hui,
  la vérification de non-régression (`scripts/verif_indicateurs.py`) compare
  l'Excel à un **portage manuel en Python** de la logique du site, jamais au
  code du site lui-même tel qu'il s'exécute dans un navigateur — une
  régression purement côté site pourrait donc passer inaperçue de cette
  vérification. *Effort : moyen, la méthode a déjà été éprouvée de façon
  ponctuelle mais jamais conservée dans le projet.*
- **[ÉVOLUTION] Retirer ou archiver formellement `KPI_2026_en cours.xlsx`**,
  l'ancien classeur Excel retravaillé, qui n'est plus lu par aucun script
  depuis le 17/09 mais reste présent à la racine du projet. *Effort : très
  faible, décision à prendre avec le propriétaire du projet.*
