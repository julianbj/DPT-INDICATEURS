# 0005 — Test de l'affichage : fonctions pures et faux DOM écrit à la main, sous `node --test`

- Statut : accepté
- Date : 2026-11-13

## Contexte
[ADR-0002](0002-refonte-table-de-faits-python-et-site-statique.md) fait tourner les tests JS sous **Node.js (installé via mise) et `node --test`, sans aucune dépendance npm** ; il ne couvre que le moteur d'agrégation. Or l'affichage porte des comportements que les specs et les fiches d'écran rendent vérifiables :

- les règles de navigation des fiches d'écran, par exemple [ECR-002](../ecrans/ECR-002-vue-departement.md) RN-1 à RN-9 (dépliage, tri, clic sur une barre qui déplie, fait défiler et surligne une ligne pendant 2,6 secondes, légende qui masque une série) ;
- le rendu des vues (tuiles, tableaux, sections absentes de la version publique) de [SPEC-0003](../specs/0003-squelette-du-site-et-livrables-html.md) et [SPEC-0004](../specs/0004-vue-departement.md) ;
- l'affichage sans balisage (M-16) : nœuds DOM et `textContent`, jamais `innerHTML`.

`CLAUDE.md` impose un test par critère et par règle `RN-n`, des tests sans réseau ni horloge réelle, et aucune dépendance nouvelle sans accord. `node --test` n'a pas de DOM. [SPEC-0003](../specs/0003-squelette-du-site-et-livrables-html.md) (question 8) renvoie ce choix à un ADR.

Aucun référentiel d'exigences n'est importé (`docs/enf/essentiel.md`) : aucune exigence à confronter.

## Options envisagées
- **jsdom ou happy-dom.** DOM complet sous Node, donc des tests proches du navigateur. Écartée : c'est une dépendance npm (et ses dépendances transitives), contraire à ADR-0002, qui fait entrer `package.json`, un fichier de verrouillage et leur suivi de sécurité dans un projet qui n'en a pas.
- **Navigateur sans interface (Playwright ou équivalent).** Rendu réel, Chart.js réel, clics et défilement réels. Écartée : dépendance lourde, téléchargement de binaires de navigateur, tests lents et plus fragiles, et une installation de plus sur le poste de développement et en CI.
- **Aucun test automatique de l'affichage.** Aucun coût d'outillage. Écartée : les règles RN des fiches d'écran resteraient sans test, en contradiction avec la règle « un test par `RN-n` », et une régression de navigation ne se verrait qu'à la main.
- **Fonctions pures et faux DOM minimal écrit à la main (retenue).** Détaillée ci-dessous.

## Décision
Les tests de l'affichage (navigation, rendu des vues, règles RN des fiches d'écran) tournent sous **`node --test`**, **sans aucune dépendance npm**, en deux niveaux :

1. **Fonctions pures de préparation (modèle de vue)** : à partir des données décodées, des filtres et de l'état d'interface (lignes dépliées, tri, séries masquées), elles calculent ce qu'il faut afficher (valeurs des tuiles, lignes et ordre des tableaux, présence des sections, état après une action). Elles ne touchent ni au DOM ni à Chart.js, et portent l'essentiel des tests.
2. **Fine couche d'écriture DOM**, testée contre un **faux DOM minimal écrit à la main dans le dépôt** (avec les tests JS). Il n'implémente que ce que le code d'affichage utilise : création de nœuds, attributs, `textContent`, arbre parent-enfant, écouteurs et déclenchement d'événements, `scrollIntoView` enregistré comme appel. Il n'implémente volontairement pas `innerHTML` ni ses équivalents : un appel interdit échoue dans les tests (M-16).

Chart.js n'est pas chargé dans les tests : ses appels (création de graphique, mise à jour, rappels de clic et de légende) passent par un double qui enregistre la configuration reçue et permet de déclencher les rappels. Les temporisations (surlignage de 2,6 s) passent par une horloge injectée.

## Conséquences
- **Plus simple**
  - Aucune dépendance, aucun `package.json` : la stack d'ADR-0002 est inchangée (Node.js via mise, `node --test`).
  - Les règles RN et les critères de rendu ont chacun un test rapide, sans navigateur, lancé par `mise run check`.
- **Plus difficile**
  - **Contrainte de conception** : le code d'affichage doit séparer strictement le calcul de vue (pur) de l'écriture DOM. Une logique de présentation écrite directement dans un gestionnaire d'événement ou dans la couche DOM est un défaut de revue.
  - Le faux DOM est du code à maintenir. Il doit rester minimal : chaque méthode ajoutée répond à un usage réel de l'affichage. S'il dépasse quelques centaines de lignes, ou s'il faut y reproduire la mise en page ou les sélecteurs CSS, cette décision est à revoir.
- **Limites**
  - Pas de rendu réel : ni mise en page, ni CSS, ni défilement effectif, ni comportement propre à Edge ou Chrome en `file://`.
  - Pas de Chart.js réel : on vérifie la configuration transmise et la réaction aux rappels, pas le dessin ; une évolution de l'API Chart.js lors d'une mise à jour de la version vendorisée n'est pas détectée par ces tests.
  - Un écart entre le faux DOM et le DOM réel peut faire passer un test sur un code qui échoue dans le navigateur.
- **Vérification visuelle manuelle restante** : l'ouverture des deux pages générées dans le navigateur cible, à chaque livraison d'une vue et à chaque mise à jour de Chart.js ou de son plugin, reste nécessaire. Elle se fait sur un jeu synthétique.
- **Réversibilité** : élevée. Si un navigateur sans interface devient nécessaire, les fonctions pures et leurs tests restent valables ; seuls les tests de la couche DOM seraient à réécrire, par un nouvel ADR.
