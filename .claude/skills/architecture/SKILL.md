---
name: architecture
description: Cadre une décision d'architecture et rédige un ADR. Utiliser quand l'utilisateur demande « comment structurer », « quelle approche », compare deux technologies, ou avant un changement touchant plusieurs modules, une interface publique, le modèle de données ou une dépendance.
---
# Cadrer une décision d'architecture

1. **Objectif et contraintes.** Reformule le besoin. Cite les contraintes trouvées dans le dépôt (`CLAUDE.md`, `docs/decisions/`, code) et sépare-les clairement de tes hypothèses.
2. **Périmètre.** Liste les composants, interfaces et données touchés.
3. **Options.** Deux options réalistes au plus. Pour chacune : principe, coût d'implémentation, coût de maintenance, risques, réversibilité.
4. **Recommandation.** La plus simple qui satisfait les contraintes. Dis ce qui te ferait changer d'avis.
5. **Questions ouvertes.** Ce que l'utilisateur doit trancher.
6. **ADR.** Si la décision contraint les choix futurs, rédige un ADR avec le gabarit ci-dessous, au statut `proposé` : seul l'utilisateur le passe à `accepté` (le hook `guard-specs.sh` le refuse à Claude). C'est toujours le cas pour une **brique structurante** : runtime ou modèle de concurrence, framework web ou d'interface, base de données et couche d'accès, sérialisation et formats d'échange, gestion d'erreurs, observabilité (logs, traces, métriques), authentification. `ADR-0000` décrit la stack de base : tant qu'il est `proposé`, tu peux en compléter le contexte avec l'utilisateur ; une fois accepté, ne le réécris pas, complète-le par des ADR dédiés. Un ADR accepté est figé (le hook `guard-specs.sh` refuse toute modification) : pour revenir sur une décision, rédige un nouvel ADR qui cite l'ancien, et laisse l'utilisateur passer l'ancien à `remplacé par NNNN` ; pour le corriger, il le repasse lui-même à `proposé`. Nom de fichier : `docs/decisions/NNNN-titre-en-kebab-case.md`, où NNNN suit le plus grand numéro existant.

7. **Suites d'un ADR accepté par l'utilisateur.** Si la décision ajoute, retire ou relie un composant, mets à jour les vues de `docs/architecture/` (skill `modelisation`). Ajoute la brique à la section Stack de `CLAUDE.md` (« brique (ADR-NNNN) ») ; si l'ADR exclut une dépendance et que le projet a un `deny.toml`, ajoute-la à `[bans] deny` avec l'ADR en `reason`.

Dans le corps d'un ADR, cite une spec ou un autre ADR par un lien relatif dont le texte est l'identifiant : `[SPEC-0002](../specs/0002-titre.md)`, `[ADR-0003](0003-titre.md)`.

Ne présente jamais une hypothèse comme une exigence.

## Gabarit ADR

```markdown
# NNNN — Titre de la décision

- Statut : proposé | accepté | remplacé par NNNN | abandonné
- Date : AAAA-MM-JJ

## Contexte
Le besoin ou la contrainte qui impose de décider, et les faits qui comptent.

## Options envisagées
- Option A : …, avantages, inconvénients.
- Option B : …, avantages, inconvénients.

## Décision
L'option retenue et pourquoi, en une ou deux phrases.

## Conséquences
Ce qui devient plus simple, ce qui devient plus difficile, ce qu'il faudra surveiller.
```
