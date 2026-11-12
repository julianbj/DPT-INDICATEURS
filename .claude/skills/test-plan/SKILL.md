---
name: test-plan
description: Produit un plan de test proportionné. Utiliser quand l'utilisateur demande quoi tester, comment vérifier une fonctionnalité ou un correctif, ou si un changement est suffisamment couvert.
---
# Plan de test

1. **Comportement attendu.** Ce que le changement doit faire, en phrases vérifiables.
2. **Outils disponibles.** `mise tasks` et les tests existants. Ne propose pas d'outil absent du projet sans le signaler comme une nouvelle dépendance.
3. **Cas.** Nominaux, limites, erreurs, et la régression qui a motivé un correctif (un bug corrigé doit avoir un test qui échouait avant).
4. **Niveau.** Unitaire par défaut ; intégration seulement si l'intérêt est l'interaction ; manuel en dernier recours, avec des étapes reproductibles.

## Format de sortie

| Priorité | Cas | Niveau | Résultat attendu | Déjà couvert ? |
|---|---|---|---|---|

Les tests doivent être déterministes : pas de réseau, d'horloge réelle ni d'ordre d'exécution implicite, sauf indication contraire.

Hors de l'agent `tester`, dont c'est le rôle, ne crée pas de fichier de test sans demande. Ne lance pas d'autre commande que `mise run test` / `mise run check` sans demande.
