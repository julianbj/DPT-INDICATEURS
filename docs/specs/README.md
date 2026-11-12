# Spécifications

Toute nouvelle fonctionnalité a sa spécification, écrite **avant** le code et **validée par un humain**. Une spec décrit *ce que* la fonctionnalité doit faire ; un ADR (`docs/decisions/`) décrit *pourquoi* un choix technique a été fait. Une spec peut faire naître des ADR et les référence.

## Fichiers

- Un fichier par fonctionnalité : `NNNN-titre-en-kebab-case.md`, numéroté à la suite du plus grand numéro existant.
- Gabarit : `_gabarit.md`. Sections obligatoires : Problème, Objectifs, Critères d'acceptation. Les autres sont à remplir quand elles ont du contenu.
- Le frontmatter (`id`, `titre`, `statut`, `date`, `adr`, `capacite`) et les identifiants (critères, écrans, services, contrôles de surface, règles de navigation) sont vérifiés par `mise run specs`, inclus dans `mise run check`.

## Statuts

| Statut | Signification | Qui le pose |
|---|---|---|
| `brouillon` | En cours de rédaction ou de discussion | L'agent `spec-writer` ou toi |
| `validée` | Prête à être implémentée ; **figée** | **Toi uniquement** (Claude ne peut pas l'écrire : hook `guard-specs.sh`) |
| `implémentée` | Livrée et mergée ; **figée** | **Toi uniquement** |
| `abandonnée` | Ne sera pas faite | Toi |
| `remplacée` | Supplantée par une autre spec (la citer dans le texte) | Toi |

Une spec validée ou implémentée est **figée** : Claude ne peut plus en modifier ni le contenu ni le statut (hook `guard-specs.sh`). Pour la faire évoluer, repasse-la toi-même en `brouillon` ; Claude la modifie, puis tu la valides à nouveau. Il en va de même d'un ADR accepté, que tu repasses à `proposé`. Les fiches d'écran, elles, restent modifiables : elles décrivent l'état courant.

Deux commandes que tu lances toi-même écrivent dans des specs figées, sans en changer le texte : `mise run docs:links` (références en liens) et `mise run docs:rattacher <capacité> <SPEC-NNNN|ECR-NNN>…` (champ `capacite`).

## Critères d'acceptation

Chaque critère est numéroté (`**CA-1**`), testable et décrit un seul comportement observable. Une fois la spec validée, on ne renumérote plus : un critère retiré garde son numéro, barré.

Les tests citent le critère qu'ils vérifient, en commentaire juste au-dessus : `SPEC-0002 CA-1`. L'agent `tester` s'en sert pour vérifier la couverture.

## Capacités, écrans, services

Une spec décrit un **changement**, daté, figé une fois validé. Les capacités, les écrans et les services sont des **objets durables** du système : ils ont leur propre document, qui décrit l'état courant et que les specs font évoluer.

| Document | Fichier | Identifiant | Contenu |
|---|---|---|---|
| Capacité | `docs/capacites/<nom>.md` | le nom du fichier | Ce que le système sait faire durablement : but, périmètre, services, règles durables. Gabarit : `docs/capacites/_gabarit.md` |
| Écran | `docs/ecrans/ECR-NNN-titre.md` | `ECR-NNN`, unique dans le projet | Rôle, accès, états, données, actions, contrôles de surface (`**CS-n**`), règles de navigation (`**RN-n**`), historique. Gabarit : `docs/ecrans/_gabarit.md` |
| Service | Tableau Services d'une capacité | `**SRV-NNN**`, unique dans le projet | Entrée, sortie, erreurs |
| Spec | `docs/specs/NNNN-titre.md` | `SPEC-NNNN` | Problème, critères d'acceptation, écrans et services créés ou modifiés |

Règles :

- **Capacité.** Dès qu'une note existe dans `docs/capacites/`, chaque spec et chaque écran porte `capacite: <nom>` dans son frontmatter. Deux niveaux au plus : `domaine` (facultatif) et capacité. Une fonctionnalité à cheval sur deux capacités se rattache à celle qu'elle modifie le plus, et cite l'autre.
- **Un écran, un fichier.** Une spec ne redécrit pas un écran : elle liste, dans sa section Écrans, ceux qu'elle crée ou modifie, et la fiche de l'écran est mise à jour **sur la même branche**. Relire le diff de `docs/ecrans/` fait partie de la validation de la spec. Chaque spec ajoute une ligne à l'Historique de l'écran.
- **Références.** `ECR-012` désigne l'écran ; `ECR-012 CS-2` et `ECR-012 RN-1` ses contrôles et règles ; dans la fiche de l'écran, `CS-2` suffit. `SRV-007` désigne le service. `mise run specs` refuse un identifiant déclaré deux fois ou cité sans être déclaré.
- **Chaque donnée a une origine.** Une donnée affichée cite le service qui la fournit, une donnée saisie le service qui la reçoit.
- **Surface ou métier.** Un contrôle qui a besoin de données du serveur (unicité, droits, état d'un dossier) n'est pas un contrôle de surface : c'est une règle métier, donc un critère d'acceptation, vérifiée par le service. Le service revérifie toujours ce que l'écran contrôle.
- **Navigation complète.** Chaque action d'un écran aboutit à une règle de navigation ou reste sur l'écran, explicitement. Les retours, annulations, erreurs de service, sessions expirées et accès refusés ont leur règle.
- **Numérotation.** Un contrôle ou une règle retiré garde son numéro, barré ; un écran retiré passe à `statut: retiré`, son fichier reste.
- **Traçabilité.** Les tests citent `ECR-012 CS-2` et `ECR-012 RN-1`, comme ils citent `SPEC-0002 CA-1`.

**Ancienne forme (1.x).** Les écrans déclarés dans une spec (`### ECR-1`, cités `SPEC-0004 ECR-1`) restent acceptés. `mise run docs:migrate` les déplace dans `docs/ecrans/` et met à jour les références dans la documentation et dans le code ; `mise run docs:migrate --apercu` montre ce qui serait fait.

## Liens entre documents

Dans le corps d'une spec, d'un ADR ou d'une vue d'architecture, une référence à un autre document s'écrit comme un lien markdown relatif dont le texte est l'identifiant : `[ADR-0003](../decisions/0003-titre.md)`, `[SPEC-0001](0001-titre.md)`, `[ECR-012](../ecrans/ECR-012-titre.md)`. Le lien se suit sur GitHub, GitLab et dans l'éditeur, et alimente le graphe et les rétroliens d'Obsidian (ouvrir `docs/` comme coffre).

- `mise run docs:links` transforme en liens les identifiants `ADR-NNNN`, `SPEC-NNNN` et `ECR-NNN` écrits en texte, dans les specs, les écrans, les capacités, les ADR, les vues d'architecture et `docs/securite/`. Il ne touche ni au frontmatter, ni aux blocs de code, ni aux liens existants, et peut être relancé sans effet.
- Le champ `adr` du frontmatter garde des identifiants nus : les scripts le lisent.
- `mise run specs` refuse un lien relatif dont la cible n'existe pas.

## Traçabilité dans Git

Tout commit `feat:` porte un trailer vers sa spec, en fin de message :

```text
feat: relance automatique des factures impayées

Spec: SPEC-0002
```

Le hook `commit-msg` et la CI vérifient que la spec existe et qu'elle est `validée` ou `implémentée`. `git log --grep "Spec: SPEC-0002"` retrouve tous les commits d'une fonctionnalité. Les commits `fix:`, `chore:`, `docs:`, etc. ne sont pas concernés.
