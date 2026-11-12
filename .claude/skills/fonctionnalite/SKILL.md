---
name: fonctionnalite
description: Déroule une fonctionnalité de bout en bout, de la demande au commit, en enchaînant les agents dans l'ordre et en s'arrêtant aux décisions de l'utilisateur. Utiliser quand l'utilisateur demande de réaliser, construire, ajouter ou livrer une fonctionnalité, ou de reprendre une fonctionnalité en cours.
---
# Dérouler une fonctionnalité

Tu es l'agent principal : tu orchestres, tu ne fais pas le travail des agents à leur place. Chaque étape a un responsable et une sortie ; ne passe à la suivante que si la sortie existe. Dis à l'utilisateur à quelle étape tu es.

**Reprise.** Si la fonctionnalité est déjà commencée, repère l'étape atteinte avant d'agir : branche courante, spec et son statut, ADR, tests présents, état de `mise run check`.

| # | Étape | Responsable | Sortie |
|---|---|---|---|
| 1 | Branche `feat/<sujet>` | toi | Jamais de travail sur la branche principale |
| 2 | Spécification | agent `spec-writer` | Spec en `brouillon`, fiches d'écran et capacité à jour, questions ouvertes |
| 3 | Décision structurante, si la spec en demande une | agent `architect` | ADR `proposé`, vues d'architecture à jour |
| 4 | Menaces, si la fonctionnalité est sensible | agent `security-reviewer` | Section dans `docs/securite/menaces.md`, critères à ajouter à la spec |
| 5 | **Validation** | **l'utilisateur** | Spec passée à `validée` par lui ; ADR accepté par lui |
| 6 | Tests d'acceptation | agent `tester` | Un test par critère, contrôle et règle de navigation ; ils échouent, c'est attendu |
| 7 | Implémentation | agent `developer`, ou toi | Les tests de l'étape 6 passent sans avoir été modifiés ; `mise run check` passe |
| 8 | Couverture | agent `tester` | Chaque élément **vérifié**, aucun « cité mais insuffisant » |
| 9 | Revue | agent `reviewer` ; agent `security-reviewer` si l'étape 4 a eu lieu | Aucun constat bloquant |
| 10 | **Commit** | **l'utilisateur**, ou toi sur sa demande | `feat: …` terminé par `Spec: SPEC-NNNN` |

## Règles

- **Les étapes 5 et 10 sont à l'utilisateur.** À l'étape 5, arrête-toi : présente la spec, le diff de `docs/ecrans/`, l'ADR proposé, les questions ouvertes, et attends. Tu ne passes jamais une spec à `validée`, tu ne committes pas sans demande.
- **Fonctionnalité sensible** (étape 4) : authentification, droits, données personnelles ou sensibles, point d'entrée exposé, téléversement.
- **Enchaîne les étapes 6 et 7 dans le même tour** : entre les deux, `mise run check` échoue par construction.
- **Un retour en arrière est une étape, pas un échec.** Si l'implémentation révèle un trou dans la spec, demande à l'utilisateur de la repasser en `brouillon` (elle est figée pour toi), reprends à l'étape 2, et il revalide ; ne corrige ni la spec ni une fiche d'écran pour les aligner sur le code.
- **Proportionné.** Une petite fonctionnalité sans interface ni choix structurant saute les étapes 3 et 4 ; elle ne saute ni la spec, ni la validation, ni la revue.
- **Après le merge** : l'utilisateur passe la spec à `implémentée` (tu ne peux pas : elle est figée), puis `mise run docs:sync` si `docs/synthese.md` existe.

Une correction de bug ne suit pas ce parcours : skill `diagnostic`, commit `fix:`.
