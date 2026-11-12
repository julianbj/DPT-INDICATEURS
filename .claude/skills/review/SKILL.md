---
name: review
description: Revue de code d'un diff avec une grille fixe et un format de sortie stable. Utiliser quand l'utilisateur demande une revue, un audit, « est-ce que c'est bon », ou avant un commit, un merge ou une pull request.
---
# Revue de diff

Ne modifie aucun fichier. Lis le diff, puis seulement le contexte nécessaire pour juger.

## Grille, par ordre de priorité

0. **Conformité à la spécification** (fonctionnalité) : chaque critère d'acceptation est implémenté et testé (commentaire `SPEC-NNNN CA-n`) ; rien n'est ajouté hors périmètre. Pour chaque écran que la spec crée ou modifie : le code est conforme à sa fiche de `docs/ecrans/` (données, services appelés, contrôles de surface avec leur message, règles de navigation), chaque contrôle et chaque règle est testé (`ECR-NNN CS-n`, `ECR-NNN RN-n`), et tout contrôle de surface est revérifié côté service. Un écran modifié dans le code sans que sa fiche le soit est un constat **bloquant**.
1. **Correction** : logique fausse, cas limites (vide, nul, très grand, concurrence), régressions sur l'existant.
2. **Sécurité** : entrées non validées, injections, secrets en clair, permissions trop larges, données personnelles exposées. Si le diff touche l'authentification, les droits, des données sensibles ou un point d'entrée exposé, recommande la revue dédiée (agent `security-reviewer`, skill `securite`).
3. **Gestion d'erreurs** : erreurs avalées, messages inutilisables, états incohérents après un échec.
4. **Tests** : comportement modifié non testé, tests qui ne peuvent pas échouer, dépendance au réseau ou à l'horloge.
5. **Conventions du projet** : écarts avec `CLAUDE.md` et `docs/decisions/` ; changement de structure (composant, service, entité, échange externe) non reporté dans les vues de `docs/architecture/` quand elles existent.
6. **Exigences non fonctionnelles** : les exigences applicables des domaines touchés (`docs/enf/`, skill `enf`) sont respectées ; un écart sans dérogation est **bloquant** ; une exigence vérifiée par `revue` est contrôlée ici, explicitement.
7. **Dépendances et stack** : toute nouvelle dépendance est justifiée ; une brique structurante absente de la section Stack de `CLAUDE.md` sans ADR est un constat **bloquant**.
8. **Simplicité** : code mort, abstraction prématurée.

Ignore le style si un formateur s'en occupe.

## Format de sortie

| Gravité | Fichier:ligne | Problème | Scénario de défaillance | Correctif proposé |
|---|---|---|---|---|

Gravité : **bloquant** (à corriger avant commit), **important** (à corriger bientôt), **mineur**.

Termine par :
- **Verdict** : prêt à committer / à corriger.
- **Non vérifié** : ce que tu n'as pas pu évaluer, et pourquoi.

L'absence de preuve n'est pas une preuve d'absence : si une zone n'a pas été examinée, dis-le.
