# Flux de travail

## Une nouvelle fonctionnalité

Le skill `fonctionnalite` déroule ces étapes et s'arrête à celles qui reviennent à l'utilisateur.

1. Créer une branche : `git switch -c feat/ma-fonctionnalite`.
2. Décrire le besoin ; l'agent `spec-writer` rédige la spécification dans `docs/specs/`, au statut `brouillon`. Elle se rattache à une capacité (`docs/capacites/`) ; avec une interface utilisateur, le `spec-writer` crée ou met à jour les fiches des écrans touchés (`docs/ecrans/` : données, services associés, contrôles de surface, règles de navigation).
3. Choix structurant : l'agent `architect` enregistre l'ADR au statut `proposé` et met à jour les vues de `docs/architecture/`. Fonctionnalité sensible (authentification, droits, données personnelles, point d'entrée exposé) : l'agent `security-reviewer` enregistre le modèle de menaces, dont les mesures deviennent des critères d'acceptation.
4. Relire la spec, le diff des fiches d'écran et l'ADR proposé, trancher les questions ouvertes, puis passer soi-même la spec à `validée` et l'ADR à `accepté`.
5. L'agent `tester` écrit les tests d'acceptation depuis la spec et les fiches d'écran : un test par critère, commenté `SPEC-NNNN CA-n`, et par contrôle ou règle de navigation d'écran, commenté `ECR-NNN CS-n` ou `ECR-NNN RN-n`. Ils échouent tant que rien n'est implémenté.
6. Implémentation (agent principal ou `developer`) : les tests d'acceptation passent, sans avoir été modifiés. Si Claude a modifié des fichiers, il ne peut pas rendre la main tant que `mise run check` échoue (hook `stop-check.sh`).
7. L'agent `tester` juge la couverture réelle ; l'agent `reviewer` la conformité du diff à la spec et aux fiches d'écran ; pour une fonctionnalité sensible, l'agent `security-reviewer` fait la revue de sécurité du diff.
8. Committer : `feat: …` terminé par `Spec: SPEC-NNNN`. Le pré-commit vérifie l'absence de secrets, le hook `commit-msg` la spec.
9. Au merge, passer soi-même la spec à `implémentée`.

Une spec validée ou implémentée et un ADR accepté sont figés pour Claude : pour les faire modifier, les repasser soi-même à `brouillon` ou à `proposé`.

Périodiquement, et avant une release, l'agent `doc-auditor` vérifie que les fiches d'écran, les capacités et les vues d'architecture décrivent encore le code.

Une correction de bug suit le même chemin sans les étapes 2 à 5 : commit `fix:`, avec un test de régression (skill `diagnostic`).

Une livraison se prépare avec le skill `livraison` : contenu, changelog, migrations, plan de retour arrière.

## Commandes du projet

Toutes les commandes passent par `mise.toml` :

| Commande | Rôle |
|---|---|
| `mise run setup` | Installe les outils et active les hooks Git. |
| `mise run format <fichiers>` | Formate (appelé automatiquement après chaque écriture de Claude). |
| `mise run lint` | Analyse statique. |
| `mise run test` | Tests. |
| `mise run specs` | Cohérence des spécifications, des écrans et des capacités. |
| `mise run enf` | Cohérence de la matrice d'exigences non fonctionnelles (`enf:import`, `enf:sync` : voir `docs/enf/README.md`). |
| `mise run docs:sync` | Génère `docs/synthese.md` : vue d'ensemble des specs, couverture par les tests, écrans et navigation, ADR, vues d'architecture. |
| `mise run docs` | Vérifie que la synthèse est à jour, si elle a été générée. |
| `mise run docs:index` | Le même contenu en JSON, pour les outils. |
| `mise run docs:links` | Transforme en liens les identifiants `ADR-NNNN`, `SPEC-NNNN` et `ECR-NNN` cités dans `docs/`. |
| `mise run docs:rattacher <capacité> <ids…>` | Rattache des specs et des écrans à une capacité. |
| `mise run docs:migrate` | Passe au format 2.0 : sort les écrans des specs vers `docs/ecrans/` (`--apercu` : sans rien écrire). |
| `mise run check` | Lint + tests + spécifications + exigences + synthèse : la définition de « fini ». |

Pour ajouter une commande, ajoute une tâche à `mise.toml`, puis, si Claude doit pouvoir la lancer sans demander, une règle `Bash(mise run <tâche>)` dans `.claude/settings.json`.

## Mettre à jour le cadre

`copier update --trust` applique les évolutions du modèle (hooks, agents, permissions) en préservant les modifications locales. Lance-le sur un arbre Git propre, puis relis le diff.
