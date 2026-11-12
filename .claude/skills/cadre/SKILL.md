---
name: cadre
description: Fichiers du cadre issus du modèle ai-developer-template, et propositions d'évolution du cadre. Utiliser avant de modifier .claude/, .githooks/, scripts/, mise.toml, .gitlab-ci.yml, docs/workflow.md, docs/specs/README.md ou docs/enf/README.md ; quand une même erreur revient ; ou quand l'utilisateur veut améliorer le cadre, les agents, les hooks ou le modèle.
---
# Le cadre du projet

Ce projet a été généré par le modèle Copier indiqué dans `.copier-answers.yml` (`_src_path`, version `_commit`). Les fichiers du cadre — agents, skills, hooks, permissions, scripts de contrôle, CI, tâches mise de base, conventions des specs et des exigences — appartiennent au modèle. `copier update --trust` les met à jour.

## Ce qui reste local au projet

- `CLAUDE.md` : description, commandes de lancement, section Stack, **pièges connus** ;
- `.claude/settings.local.json` : réglages personnels ;
- `mise.toml` : tâches propres au projet, ajoutées à côté de celles du cadre ;
- les ADR, specs, fiches d'écran, notes de capacité, la matrice d'exigences et le code ; `docs/synthese.md` est généré (`mise run docs:sync`).

Ces adaptations se font ici, directement.

## Ce qui remonte au modèle

Une amélioration **générique** (utile à tout projet) ne se fait pas en modifiant le cadre de ce projet : la modification divergerait du modèle, provoquerait des conflits au prochain `copier update`, et n'atteindrait jamais les autres projets.

Note-la plutôt dans `docs/cadre-propositions.md` (crée-le s'il n'existe pas), une entrée par proposition :

```markdown
## AAAA-MM-JJ — Titre court
- Constat : ce qui s'est passé, et combien de fois.
- Proposition : la modification du cadre envisagée.
- Fichiers du cadre concernés : …
```

Si l'amélioration est urgente pour ce projet, une adaptation locale reste possible : signale-la à l'utilisateur comme divergence à résorber, et note-la quand même.

## Faire évoluer le modèle

L'agent `template-maintainer` vit dans le dépôt du modèle. L'utilisateur l'ouvre depuis un clone de ce dépôt, en y ajoutant ce projet :

```sh
cd <clone du modèle> && claude --add-dir <chemin de ce projet>
```

puis lui demande : « propose des évolutions du cadre à partir de ce projet ». L'agent lit `docs/cadre-propositions.md`, compare le cadre du projet au modèle, propose, implémente, teste, publie une version, puis lance `copier update` ici.
