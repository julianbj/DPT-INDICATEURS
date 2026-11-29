# DPT-INDICATEURS

Produit chaque mois les indicateurs du département d'architecture à partir des exports Sciforma : une page HTML nominative et une page publique, une présentation PowerPoint et des pages personnelles par collaborateur.

## Utilisation

```sh
mise run setup                                   # une fois
mise run generer                                 # pages nominative et publique
mise run presentation                            # présentation du dernier mois publié
mise run individuel -- --collaborateur <id>      # page personnelle (ou --tous)
```

Mode d'emploi complet (dépôt des exports, configuration, diffusion, messages d'erreur) : [docs/guide-utilisation.md](docs/guide-utilisation.md). Évolutions : [CHANGELOG.md](CHANGELOG.md).

## Documentation

| Document | Contenu |
|---|---|
| [docs/guide-utilisation.md](docs/guide-utilisation.md) | utilisation mensuelle |
| [docs/synthese.md](docs/synthese.md) | vue d'ensemble générée : specs, couverture par les tests, écrans, ADR |
| [docs/capacites/](docs/capacites/) | ce que fait le système, par service |
| [docs/ecrans/](docs/ecrans/) | fiches des écrans (vues de la page) |
| [docs/specs/](docs/specs/) | spécifications et critères d'acceptation |
| [docs/decisions/](docs/decisions/) | décisions d'architecture (ADR) |
| [docs/architecture/](docs/architecture/) | vues d'architecture |
| [docs/securite/menaces.md](docs/securite/menaces.md) | modèle de menaces et décisions de sécurité |

## Développement

```sh
mise run setup   # outils et hooks Git (une fois)
mise run check   # lint, types, tests Python et JS, cohérence de la documentation
```

Ce projet suit le modèle ai-developer-template (source et version : `.copier-answers.yml`) : voir `CLAUDE.md` et `docs/workflow.md`. Mise à jour du cadre : `copier update --trust`.
