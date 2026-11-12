---
id: SPEC-NNNN
titre: Titre court de la fonctionnalité
statut: brouillon        # brouillon | validée | implémentée | abandonnée | remplacée
date: AAAA-MM-JJ
adr: []                  # ex. [ADR-0003]
capacite:                # nom de la note de docs/capacites/, sans .md ; exigé dès qu'une capacité existe
---

## Problème
Ce qui ne va pas aujourd'hui, pour qui, et pourquoi ça compte.

## Objectifs
- Résultat attendu, observable.

## Hors périmètre
- Ce que cette fonctionnalité ne fera volontairement pas.

## Comportement attendu
Règles métier et parcours, en phrases vérifiables.

## Critères d'acceptation
- **CA-1** : Dans telle situation, tel résultat observable.
- **CA-2** : …

## Cas limites et erreurs
Entrées vides ou invalides, concurrence, pannes, droits insuffisants : le comportement attendu pour chacun.

## Écrans
Écrans créés ou modifiés par cette fonctionnalité. Leur description (données, contrôles de surface, règles de navigation) est dans `docs/ecrans/`, mise à jour sur la même branche que cette spec : la relire fait partie de la validation. Supprimer la section si la fonctionnalité n'a pas d'interface.

| Écran | Changement |
|---|---|
| ECR-NNN — Nom de l'écran | créé |
| ECR-NNN — Nom d'un écran existant | modifié : ajout de la donnée `echeance` et du contrôle ECR-NNN CS-n ; nouvelle règle ECR-NNN RN-n |

## Services
Services créés ou modifiés, déclarés dans la note de leur capacité (`docs/capacites/`). Le contrat détaillé va dans Interfaces et données.

| Service | Changement |
|---|---|
| SRV-NNN — Enregistrer l'élément | créé |

## Interfaces et données
API, CLI, schéma, formats : ce qui change, et ce qui doit rester compatible.

## Exigences non fonctionnelles
Codes des exigences applicables à cette fonctionnalité (`docs/enf/catalogue/`), et critères d'acceptation qui en découlent, écrits `**CA-n** (CODE) : …`. Supprimer la section si aucun référentiel n'est importé.

## Impacts
Sécurité, performance, migration, observabilité.

## Questions ouvertes
- Hypothèses à confirmer et décisions à trancher par l'utilisateur.
