---
name: modelisation
description: Modélise l'architecture du projet en diagrammes versionnés (modèle C4, modèle de données, séquences, déploiement) dans docs/architecture/. Utiliser quand l'utilisateur demande un schéma, un diagramme, une vue d'ensemble, « comment ça marche », la cartographie des composants, des flux ou des données, ou après un ADR accepté qui change la structure du système.
---
# Modéliser l'architecture

Un ADR (`docs/decisions/`, skill `architecture`) explique *pourquoi* une décision a été prise. Le modèle décrit *ce qui existe* : il reste à jour, un ADR ne se réécrit pas.

## Principes

- **Le code fait foi.** Lis les manifestes, les points d'entrée, la configuration et les ADR avant de dessiner. Ne représente jamais un composant, un flux ou un stockage que tu n'as pas trouvé : ce que tu supposes va dans « Points à confirmer », pas dans le diagramme.
- **Une question par diagramme.** Quinze éléments au plus ; au-delà, découpe.
- **Du texte, dans le dépôt.** Diagrammes en Mermaid dans des fichiers markdown : relisibles dans une merge request, sans outil à installer. N'ajoute aucun outil de modélisation sans accord.
- **Proportionné.** Contexte et Conteneurs suffisent à la plupart des projets. Ne descends au niveau Composants que pour un conteneur dont la structure interne pose question.

Les capacités (`docs/capacites/`) et les écrans (`docs/ecrans/`) décrivent le système du point de vue de l'utilisateur ; les vues ci-dessous, sa structure technique. Une vue peut regrouper ses éléments par capacité, sans redécrire ni capacité ni écran : elle les cite.

## Vues

Un fichier par vue dans `docs/architecture/`, créé quand il a un contenu réel :

| Fichier | Vue | Répond à | Mermaid |
|---|---|---|---|
| `README.md` | Sommaire, glossaire du domaine, date de dernière vérification contre le code | Par où commencer ? | — |
| `contexte.md` | C4 niveau 1 : le système, ses utilisateurs, les systèmes externes | Qui utilise le système, avec quoi échange-t-il ? | `flowchart` |
| `conteneurs.md` | C4 niveau 2 : applications, services, bases, files, avec technologie et protocole de chaque lien | De quoi est-il fait, qu'est-ce qui se déploie ? | `flowchart` |
| `composants-<conteneur>.md` | C4 niveau 3 : modules d'un conteneur et sens de leurs dépendances | Comment ce conteneur est-il organisé ? | `flowchart` |
| `donnees.md` | Entités, relations, cardinalités ; propriétaire de chaque donnée ; données personnelles ou sensibles marquées | Quelles données, où, à qui ? | `erDiagram` |
| `flux-<nom>.md` | Un scénario important, erreurs comprises | Que se passe-t-il quand… ? | `sequenceDiagram` |
| `etats-<objet>.md` | Cycle de vie d'un objet métier | Quels états, quelles transitions ? | `stateDiagram-v2` |
| `deploiement.md` | Environnements, nœuds, réseaux, zones de confiance | Où cela tourne-t-il ? | `flowchart` |

## Conventions

- Chaque élément porte un nom, sa technologie entre crochets et sa responsabilité en une ligne : `API [langage, framework] — expose les commandes`.
- Chaque flèche porte un verbe et son protocole : `lit les commandes [SQL]`. Le sens de la flèche est celui de l'appel, pas celui des données.
- Les limites (système, zone de confiance, réseau) sont des `subgraph` nommés. Les systèmes externes sont visuellement distincts.
- Sous chaque diagramme : une légende, puis la liste des éléments avec le chemin du code correspondant et l'ADR qui les justifie, cité par un lien relatif : `[ADR-0003](../decisions/0003-titre.md)`. De même pour une spec.
- Les noms sont ceux du code et du glossaire. Un même élément porte le même nom dans toutes les vues.

## Procédure

1. Lis `CLAUDE.md` (section Stack), `docs/decisions/`, `docs/architecture/` s'il existe, puis le code concerné.
2. Détermine la question posée et la vue qui y répond. Mets à jour la vue existante plutôt que d'en créer une seconde.
3. Écris le diagramme, sa légende et la table des éléments.
4. Vérifie la cohérence avec les autres vues (mêmes noms, mêmes liens) et avec les ADR. Un écart entre le modèle et le code se signale à l'utilisateur : il ne se corrige pas en silence dans un sens ou dans l'autre.
5. Termine par « Points à confirmer » : ce que le code ne permet pas d'établir.

## Quand mettre à jour

Un ADR accepté qui ajoute, retire ou relie un conteneur ; une spec qui crée un service, une entité ou un échange avec un système externe ; une revue qui constate un écart. La mise à jour fait partie du même changement que le code.
