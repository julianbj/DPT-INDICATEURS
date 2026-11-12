---
name: livraison
description: Prépare une livraison - contenu de la version, changelog, migrations, configuration, plan de retour arrière, vérifications avant et après mise en production. Utiliser quand l'utilisateur prépare une version, une release, une mise en production ou un déploiement, demande un changelog ou des notes de version, ou demande si le projet est prêt à livrer.
---
# Préparer une livraison

Tu prépares et tu vérifies ; tu ne publies, ne tagues, ne pousses et ne déploies rien sans demande explicite de l'utilisateur.

## 1. Contenu

- Liste les commits depuis la dernière version : `git log <dernier tag>..HEAD --no-merges`. Regroupe-les par type (Conventional Commits) et, pour les fonctionnalités, par spec (`Spec: SPEC-NNNN`).
- Chaque spec livrée est entièrement implémentée ; son statut passera à `implémentée` au merge. Une spec livrée à moitié se signale.
- Repère les changements incompatibles (`!` ou `BREAKING CHANGE`) : ils décident du numéro de version (sémantique : correctif, mineure, majeure).

## 2. Prêt à livrer

| Point | Vérification |
|---|---|
| Qualité | `mise run check` passe sur le commit à livrer ; la CI est verte |
| Couverture | Chaque critère des specs livrées a son test (agent `tester`) |
| Exigences | Aucune exigence applicable sans vérification, livrables exigés produits (`docs/enf/livrables.md`) si un référentiel est importé |
| Sécurité | Aucune vulnérabilité connue non traitée dans les dépendances ; constats bloquants de revue de sécurité levés |
| Données | Chaque migration est rejouable, testée sur des données réalistes, et son retour arrière est décrit ; l'ancienne version du code fonctionne-t-elle avec le nouveau schéma ? |
| Configuration | Variables nouvelles ou modifiées présentes dans `.env.example` et documentées ; aucun secret dans le dépôt |
| Compatibilité | Interfaces publiques : changements incompatibles annoncés, clients prévenus |
| Exploitation | Journaux et indicateurs permettant de constater que la version fonctionne ; documentation d'exploitation à jour |

Un point non vérifiable depuis le dépôt se dit tel quel : ne le coche pas par défaut.

## 3. Changelog

Écrit pour celui qui utilise ou exploite le projet, pas pour celui qui l'a codé : ce qui change pour lui, pas la liste des commits. Sections : Ajouts, Modifications, Corrections, Sécurité, Incompatibilités (avec la marche à suivre). Suis le format du `CHANGELOG.md` existant ; s'il n'y en a pas, propose d'en créer un.

## 4. Plan de mise en production

Rédige-le quand la livraison comporte une migration, un changement de configuration ou une incompatibilité :

1. Préalables (sauvegarde, fenêtre, personnes prévenues).
2. Étapes, dans l'ordre, chacune avec sa vérification.
3. **Critères de retour arrière** : les symptômes précis qui déclenchent l'annulation, décidés avant de commencer.
4. Retour arrière : étapes, et ce qui n'est pas réversible (données écrites au nouveau format).
5. Vérifications après mise en production, et durée de surveillance.

## Format de sortie

Version proposée et sa justification ; tableau « Prêt à livrer » avec, pour chaque point, vérifié / non vérifié / bloquant et la preuve (commande lancée, fichier) ; projet de changelog ; plan de mise en production s'il y a lieu ; décisions qui reviennent à l'utilisateur.
