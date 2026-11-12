# 0001 — mise comme point d'entrée unique des commandes

- Statut : accepté
- Date : 2026-11-08

## Contexte
Les agents de code ont besoin de commandes de vérification fiables pour boucler seuls (coder, tester, corriger). Sans point d'entrée commun, chaque stack a ses commandes, Claude les devine ou les invente, et la CI diverge du poste local.

## Options envisagées
- Makefile : universel, mais syntaxe fragile et aucune gestion des versions d'outils.
- Scripts du gestionnaire de paquets (npm scripts, etc.) : liés à une stack.
- mise : gère les versions des outils et les tâches dans un seul fichier, et disponible sur Linux comme sur macOS.

## Décision
Toutes les commandes du projet sont des tâches `mise.toml` ; `mise run check` définit « fini ».

## Conséquences
Commandes identiques pour l'humain, Claude Code, les autres agents et la CI. Les permissions Claude peuvent autoriser précisément `mise run check|lint|test`. En contrepartie, mise devient un prérequis du projet.
