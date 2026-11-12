# 0000 — Stack technique

- Statut : proposé
- Date : 2026-11-12

## Contexte
<!-- À PERSONNALISER : pourquoi ce langage pour ce projet (contraintes de performance, de sûreté, d'écosystème, compétences de l'équipe…). -->

## Décision
Python 3.15.

- Outils : uv (environnements et dépendances), ruff (analyse et formatage, règles dans `ruff.toml`), mypy (contrôle de types), pytest (tests) ; versions fixées dans `mise.toml` et `.python-version`.
- Dépendances : les vulnérabilités connues sont vérifiées en CI (`mise run audit`, soit `uv audit`).

Les briques structurantes (runtime, framework web, base de données et accès, sérialisation, gestion d'erreurs, observabilité) font chacune l'objet d'un ADR dédié, référencé dans la section Stack de `CLAUDE.md`.

## Conséquences
Toute brique structurante absente de la section Stack de `CLAUDE.md` demande un ADR avant d'être ajoutée.
