---
name: enf
description: Exigences non fonctionnelles du référentiel importé dans docs/enf/. Utiliser avant d'écrire du code touchant une API, des logs, la sécurité, les données, les échanges ou l'exploitation ; pour évaluer l'applicabilité d'exigences ; ou quand l'utilisateur parle d'ENF, de normes, de règles ou de dérogations.
---
# Exigences non fonctionnelles

Conventions complètes : `docs/enf/README.md`. Sans `docs/enf/referentiel.yaml`, aucun référentiel n'est importé : ce skill ne s'applique pas.

## Trouver les exigences qui concernent un changement

1. Identifie les domaines touchés (index : `docs/enf/catalogue/README.md`).
2. Liste les exigences applicables de la matrice : `grep -B1 -A4 "decision: applicable" docs/enf/applicabilite.yaml`.
3. Lis leurs fiches complètes : `grep -n -A30 "^## CODE" docs/enf/catalogue/<domaine>.md`. Pour une norme (NOR), lis aussi ses règles (REG) applicables.
4. Respecte la solution technique décrite ; en cas de doute ou de conflit avec la stack, signale-le au lieu d'improviser.

## Tracer la vérification

- Le test, le lint ou la configuration qui vérifie une exigence porte un commentaire avec son code, juste au-dessus.
- Dans la matrice : `verification` (test, lint, ci, revue, livrable) et `trace` (le fichier qui cite le code).
- Ne cite que des codes existants : `mise run enf` refuse un code absent du référentiel.

## Évaluer l'applicabilité

C'est l'agent principal qui évalue, avec ce skill ; il consulte l'agent `architect` pour une exigence qui touche à la structure du système. Procède par domaine, jamais exigence par exigence au hasard. Pour chaque exigence `à-évaluer` :
- **applicable** : choisis la vérification la plus automatique possible (test > lint > ci > revue) ; `livrable` pour un document exigé ;
- **non-applicable** : une `justification` factuelle, propre au projet (« aucun composant COBOL »), jamais « non pertinent » ;
- **dérogation** : jamais de ta propre initiative ; elle exige un ADR qui justifie l'écart et la validation obtenue.

Recopie le `hash` de l'exigence évaluée tel qu'il figure dans la matrice. Présente tes propositions à l'utilisateur par lot, en séparant clairement celles qui demandent sa décision. Termine par `mise run enf:sync` puis `mise run enf`.

## Ne jamais

- Modifier `referentiel.yaml` ou les fichiers générés (catalogue, essentiel, livrables, anomalies).
- Écrire des commentaires YAML dans `applicabilite.yaml` : ils sont perdus à l'import suivant.
