---
name: diagnostic
description: Diagnostique et corrige un bug avec méthode - reproduire, isoler, expliquer la cause, corriger, verrouiller par un test de régression. Utiliser quand l'utilisateur signale un bug, une erreur, une trace d'exécution, un test qui échoue ou un comportement inattendu, ou avant tout commit fix.
---
# Diagnostiquer et corriger un bug

Ne corrige rien avant d'avoir reproduit et expliqué. Un correctif qui fait disparaître le symptôme sans cause établie n'est pas un correctif.

1. **Constater.** Comportement observé, comportement attendu (cite la spec et le critère `SPEC-NNNN CA-n` s'il existe), conditions, message d'erreur exact. S'il manque l'un de ces éléments, demande-le.
2. **Reproduire.** Écris le test le plus petit qui échoue pour la bonne raison, et lance-le. Si tu ne parviens pas à reproduire, dis-le et propose ce qu'il faudrait observer (journal, donnée d'entrée) : ne corrige pas à l'aveugle.
3. **Isoler.** Réduis le cas ; `git log` et `git blame` sur la zone, `git bisect` si le comportement a déjà été correct. Formule une hypothèse à la fois et vérifie-la par une observation, pas par un changement de code.
4. **Expliquer.** Énonce la cause en une phrase : « X se produit parce que Y, dans le cas Z ». Cherche si la même cause existe ailleurs dans le code.
5. **Corriger.** Le plus petit changement qui supprime la cause. Pas de refactoring ni d'amélioration dans le même commit. Si le bon correctif change un comportement spécifié, arrête-toi : c'est une révision de spec, donc une décision de l'utilisateur.
6. **Verrouiller.** Le test de l'étape 2 passe ; il échouait avant le correctif. `mise run check` passe.
7. **Rendre compte.** Cause, correctif, test ajouté, autres endroits touchés par la même cause, et ce qui n'a pas été vérifié. Si l'erreur peut se reproduire dans d'autres changements, propose une ligne pour la section « Pièges connus » de `CLAUDE.md`.

## Ne jamais

- Modifier, désactiver ou affaiblir un test pour le faire passer, sauf si le test lui-même est faux, et alors en l'expliquant.
- Attraper une erreur pour la faire taire, ajouter une nouvelle tentative ou un délai pour masquer un défaut d'ordonnancement.
- Affirmer qu'un bug est corrigé sans avoir vu le test échouer puis passer.
