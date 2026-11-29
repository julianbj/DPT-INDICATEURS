# CLAUDE.md — DPT-INDICATEURS

Permet de créer les indicateurs du département d'architecture

## Stack

Python 3.15 avec uv, ruff, mypy et pytest (ADR-0000).

Briques structurantes :
- Architecture de la refonte : règles métier en Python (openpyxl), table de faits embarquée dans un HTML statique généré par gabarit (bibliothèque standard), moteur d'agrégation JS sans règle métier, Chart.js + chartjs-plugin-datalabels vendorisés et épinglés, tests JS par `node --test` sans npm (ADR-0002).
- Livrable : un fichier HTML unique et autonome par version, nominative et publique (ADR-0003).
- Version publique agrégée : petits pôles regroupés (k = 3 par pôle et par mois), scan anti-fuite bloquant par mot entier (ADR-0004).
- Tests de l'affichage : fonctions pures et faux DOM écrit à la main sous `node --test`, sans npm (ADR-0005).
- Exports : image et Excel dans le navigateur sans bibliothèque ; présentation PowerPoint (python-pptx, graphiques natifs) et exports individuels en Python, sur données publiques scannées (ADR-0007).
- XlsxWriter, dépendance directe épinglée, appelé seulement pour les classeurs intégrés aux graphiques de la présentation (options de conversion en formule, lien et nombre désactivées, propriétés fixées) (ADR-0008).
<!-- Ajoute « brique (ADR-NNNN) » ci-dessus à chaque ADR accepté : runtime, framework web, base de données, sérialisation, erreurs, observabilité. -->

- Toute brique structurante absente de cette liste demande un ADR (agent `architect`) avant d'être ajoutée.

## Exigences non fonctionnelles

@docs/enf/essentiel.md

- Avant d'écrire du code qui touche une API, des logs, la sécurité, les données, les échanges ou l'exploitation, lire les exigences applicables de ce domaine dans `docs/enf/catalogue/` (skill `enf`).
- Le test, le lint ou la configuration qui vérifie une exigence cite son code en commentaire juste au-dessus.
- Ne jamais présumer qu'une exigence `à-évaluer` est non applicable ; un écart à une exigence applicable demande une dérogation, donc un ADR.
- Les fichiers générés de `docs/enf/` ne se modifient pas : après une modification de `applicabilite.yaml`, lancer `mise run enf:sync`.

## Commandes

- `mise run check` : lint + tests. **Une tâche n'est finie que si cette commande passe.**
- `mise run docs:sync` : régénère `docs/synthese.md` (vue d'ensemble des specs, de leur couverture par les tests, des ADR et des vues d'architecture). À lancer après avoir modifié une spec, un ADR, une vue ou un test qui cite un critère, si ce fichier existe ; ne jamais le modifier à la main.
- `mise run lint`, `mise run test` : séparément.
- `mise run format <fichiers>` : formatage (lancé automatiquement après chaque écriture).
- `uv run pytest <chemin>` : lancer un sous-ensemble de tests.
- `mise run types` : contrôle de types (mypy), inclus dans `check`.
<!-- À PERSONNALISER : comment lancer l'application et ses services (docker compose…). -->

Ne jamais inventer une commande absente de `mise.toml`. Si une tâche indique qu'elle n'est pas configurée, le signaler au lieu de la contourner.

## Conventions

- Langue : réponses en français ; code, identifiants, commentaires et messages de commit en français.
- Git : jamais de commit sur `main` ; branches `feat/…`, `fix/…`, `chore/…` ; commits au format Conventional Commits. Ne committer ou pousser que sur demande.
- Dépendances : pas de nouvelle dépendance ni de nouvel outil sans accord explicite ; une brique structurante demande en plus un ADR (section Stack). Les outils passent par `mise.toml`, jamais par une installation globale.
- Décisions structurantes : ADR dans `docs/decisions/` (skill `architecture`). Le modèle d'architecture (`docs/architecture/`, skill `modelisation`) se met à jour dans le même changement que le code qui modifie la structure.
- Données réelles : ne jamais lire les exports Sciforma (`import_*/`, `*.xlsx`), `config/bascules_pole.toml`, `site/data_*.js` ni les HTML générés — ils sont nominatifs (menace M-1, `docs/securite/menaces.md` ; bloqué par les règles `deny` et `.claude/hooks/protect-donnees.sh`). Travailler sur des jeux synthétiques ; la génération passe par `mise run …` ; une vérification sur données réelles est lancée par l'utilisateur.
- Hooks : un blocage de `protect-donnees.sh` ou d'un hook `guard-*` ne se contourne jamais — ni par un script intermédiaire (`python`, `write_text`, `sed -i`…), ni « parce que les données sont synthétiques ». L'agent s'arrête et le signale (`docs/securite/menaces.md`, décision n° 19). Pour inspecter une présentation synthétique : `mise run presentation:apercu`.
- Sécurité : toute entrée venant de l'extérieur est validée côté service, même si un écran la contrôle déjà ; le modèle de menaces est dans `docs/securite/menaces.md` (skill `securite`).
- Cadre : les agents, hooks, scripts de contrôle et la CI viennent du modèle de projet ; une amélioration générique se note dans `docs/cadre-propositions.md` au lieu d'être faite ici (skill `cadre`).

## Spécifications

- **Toute nouvelle fonctionnalité commence par sa spécification** dans `docs/specs/` (agent `spec-writer`), avant la moindre ligne de code. Conventions : `docs/specs/README.md`.
- Ne jamais implémenter une spec qui n'est pas au statut `validée`, et ne jamais la passer soi-même à `validée` ni à `implémentée` : c'est la décision de l'utilisateur.
- Une spec `validée` ou `implémentée` et un ADR `accepté` sont figés : pour les modifier, demander à l'utilisateur de les repasser lui-même à `brouillon` ou à `proposé`. Ne jamais contourner ce blocage par une commande shell.
- Une spec décrit un changement. Les objets durables ont leur propre document, qui décrit l'état courant : capacités (`docs/capacites/`, avec leurs services `SRV-NNN`) et écrans (`docs/ecrans/ECR-NNN-….md`, avec leurs données, contrôles de surface `CS-n` et règles de navigation `RN-n`). Une spec se rattache à une capacité et liste les écrans qu'elle crée ou modifie ; leurs fiches sont mises à jour sur la même branche.
- Ne jamais modifier un écran dans le code sans mettre à jour sa fiche, ni corriger une fiche pour l'aligner sur le code sans le signaler.
- Un test par critère d'acceptation, précédé du commentaire `SPEC-NNNN CA-n` ; de même pour les contrôles de surface et les règles de navigation des écrans : `ECR-NNN CS-n`, `ECR-NNN RN-n`.
- Dans `docs/`, une référence à une spec ou à un ADR s'écrit comme un lien relatif dont le texte est l'identifiant : `[ADR-0003](../decisions/0003-titre.md)`, `[ECR-012](../ecrans/ECR-012-titre.md)`.
- Tout commit `feat:` se termine par la ligne `Spec: SPEC-NNNN`.
- Les corrections de bugs (`fix:`) ne demandent pas de spec, mais un test de régression, écrit avant le correctif (skill `diagnostic`).

## Façon de travailler

- Changement sur plusieurs fichiers : plan court d'abord, puis implémentation minimale.
- Avant de rendre la main : `mise run check`, puis résumé des fichiers modifiés et de ce qui reste ouvert.
- Ne pas affirmer qu'une vérification a réussi si elle n'a pas été exécutée.
- Une fonctionnalité se déroule avec le skill `fonctionnalite`, qui enchaîne les agents : `spec-writer` (spec, fiches d'écran), `architect` (ADR, schémas), `security-reviewer` (fonctionnalité sensible), `tester` (tests d'acceptation écrits depuis la spec, puis couverture), `developer`, `reviewer` avant un commit. `doc-auditor` vérifie périodiquement que la documentation décrit encore le code.
- Un ADR s'écrit au statut `proposé` ; seul l'utilisateur le passe à `accepté` (hook `guard-specs.sh`, comme pour le statut `validée` d'une spec). Une décision acceptée se remplace par un nouvel ADR.
- Ne jamais modifier ni désactiver un test d'acceptation écrit par le `tester` pour le faire passer.

## Pièges connus

- Annoter les types des fonctions publiques ; pas de `Any` ni de `# type: ignore` sans justification en commentaire.
- Pas d'`except Exception` qui avale l'erreur : capturer le type précis ou relancer.
- Dépendances uniquement via `uv add` (avec accord), jamais `pip install`.
- Tests sans réseau ni horloge réelle : utiliser des fixtures et des doubles.
- Chart.js : un `generateLabels` personnalisé doit renvoyer `fontColor`, sinon le texte de légende est dessiné en noir quel que soit le thème. Toute couleur posée sur le fond de la page vient du thème courant (styles calculés), jamais des valeurs par défaut de Chart.js prévues pour un fond clair.
<!-- Ajoute ici chaque erreur récurrente de Claude sur ce projet, une ligne par piège. -->
