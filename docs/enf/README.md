# Exigences non fonctionnelles

Les exigences non fonctionnelles (ENF) viennent d'un référentiel externe (principes, exigences, normes et règles), importé dans le projet. Le référentiel fait foi : on ne le réécrit pas. Le projet déclare, pour chaque exigence, si elle s'applique et comment il la vérifie.

## Fichiers

| Fichier | Rôle | Modifié par |
|---|---|---|
| `referentiel.yaml` | Copie exacte du référentiel importé | `mise run enf:import` uniquement |
| `applicabilite.yaml` | Décision du projet pour chaque exigence | Toi (et Claude, sur proposition) |
| `config.yaml` | Règles de pré-remplissage, mode strict | Toi |
| `essentiel.md` | Exigences applicables clés, chargées à chaque session Claude via `CLAUDE.md` | Généré |
| `catalogue/` | Fiches complètes, un fichier par domaine | Généré |
| `livrables.md` | Check-list des livrables exigés | Généré |
| `anomalies.md` | Défauts de saisie du référentiel, à signaler à ses porteurs | Généré |

Les fichiers générés sont protégés : Claude ne peut pas les modifier (hook `guard-enf.sh`).

## Commandes

```sh
mise run enf:import chemin/vers/referentiel.yaml   # import initial ou nouveau snapshot
mise run enf:sync                                  # après une modification de applicabilite.yaml
mise run enf                                       # contrôle (inclus dans mise run check)
```

## La matrice d'applicabilité

```yaml
ENF-XXXX-NNN:
  titre: …                         # recopié du référentiel à chaque import
  decision: applicable             # à-évaluer | applicable | non-applicable | dérogation
  verification: test               # test | lint | ci | revue | livrable
  trace: tests/api_contract.rs     # fichier qui cite le code de l'exigence
  hash: sha256:…                   # version de l'exigence évaluée
```

| Décision | Exigé |
|---|---|
| `à-évaluer` | Rien : état initial après import (avertissement) |
| `applicable` | `verification`. Pour `test`, `lint` et `ci` : une `trace`, fichier existant qui cite le code de l'exigence. Pour `livrable` : `trace` vers le document une fois produit. Pour `revue` : vérifiée par l'agent `reviewer`. |
| `non-applicable` | `justification` |
| `dérogation` | `adr: ADR-NNNN`, ADR existant qui justifie l'écart et la validation obtenue |

Le `hash` enregistre la version de l'exigence au moment de l'évaluation. Quand un nouveau snapshot modifie une exigence, `mise run enf` la signale « à réévaluer » ; une fois réévaluée, recopie son nouveau hash.

## Traçabilité dans le code

Un test, un lint ou une configuration qui vérifie une exigence cite son code en commentaire, juste au-dessus. `mise run enf` vérifie que la trace déclarée cite bien le code, et que tout code cité dans le projet ou dans les specs existe dans le référentiel.

## Nouveau snapshot du référentiel

1. `mise run enf:import nouveau.yaml` : le rapport liste les exigences nouvelles, modifiées et retirées.
2. Évaluer les nouvelles, réévaluer les modifiées (mettre à jour leur `hash`), supprimer de la matrice les retirées.
3. `mise run enf:sync`, puis `mise run enf`.

## Mode strict

Avec `strict: true` dans `config.yaml`, les exigences à évaluer ou à réévaluer bloquent `mise run check` et la CI. À activer quand la matrice est complète.
