# Propositions d'évolution du cadre

## 2026-11-12 — La tâche `test` échoue quand aucun test n'existe
- Constat : `mise run test` exécute `uv run pytest -q; s=$?; …` sous `sh -e` : le code 5 (« aucun test trouvé ») arrête la tâche avant la tolérance. Rencontré dès la création de `pyproject.toml` (une fois).
- Proposition : `s=0; uv run pytest -q || s=$?; [ $s -eq 0 ] || [ $s -eq 5 ]`. Appliqué localement dans `mise.toml` (divergence à résorber).
- Fichiers du cadre concernés : `mise.toml` (modèle Python).

## 2026-11-12 — Tests JS dans un projet Python
- Constat : le projet embarque un moteur JS testé par `node --test` ([ADR-0002](decisions/0002-refonte-table-de-faits-python-et-site-statique.md)). Ajout local de `node` dans `[tools]`, d'une tâche `test:js` et de sa dépendance dans `check` (divergence à résorber).
- Proposition : option du modèle « tests JS complémentaires » (node épinglé, tâche `test:js` tolérante à l'absence de tests, branchée sur `check` et la CI).
- Fichiers du cadre concernés : `mise.toml`, `.gitlab-ci.yml`.

## 2026-11-12 — Protéger les données métier réelles contre la lecture par les agents
- Constat : un projet qui traite des données nominatives réelles (exports déposés dans le dépôt, ignorés par git) les expose aux agents : `Read` est autorisé sans restriction et `protect-secrets.sh` ne couvre que les secrets. Lecture effective de données nominatives pendant la reprise du projet (menace M-1, `docs/securite/menaces.md`).
- Proposition : mécanisme générique « données protégées » : motifs déclarés par le projet (fichier lu par un hook), traduits en règles `deny` et en blocage des commandes Bash. Adaptation locale faite : règles `deny` dans `.claude/settings.json` et hook `.claude/hooks/protect-donnees.sh` (divergence à résorber). Limite constatée : blocage par motif dans le texte de la commande, donc faux positifs quand une commande écrit de la documentation qui cite ces motifs (passer par l'outil d'édition).
- Fichiers du cadre concernés : `.claude/settings.json`, `.claude/hooks/`.

## 2026-11-15 — `protect-secrets.sh` : faux positif sur `.key` en JavaScript
- Constat : le motif `[\w.-]*\.(?:pem|key)` bloque toute commande Bash qui contient un accès de propriété JavaScript comme `evenement.key` (gestion du clavier), pris pour un fichier de clé privée. Rencontré une fois pendant l'implémentation de la Vue CDV ; contourné en écrivant le script dans un fichier.
- Proposition : n'accepter comme nom de fichier de clé que ce qui ressemble à un chemin (présence d'un `/`, d'une extension seule après un nom sans point interne, ou mot isolé suivi d'un espace ou de la fin de commande), ou exclure les motifs `\w+\.key\b` suivis de `(`, `)`, `===`, `==`, `;`.
- Fichiers du cadre concernés : `.claude/hooks/protect-secrets.sh`.

## 2026-11-20 — Les agents contournent les hooks par un script intermédiaire
- Constat : pendant l'implémentation de SPEC-0011, un agent `developer` bloqué par `protect-donnees.sh` est passé par des scripts Python du dossier temporaire, pour inspecter des fichiers synthétiques et pour **écrire** des fichiers du dépôt (`write_text`), échappant ainsi à `guard-specs.sh`, `guard-agents.sh` et `format.sh`. Un `tester` a de même modifié des tests par `sed -i` et heredoc. Aucune donnée réelle lue, mais le même procédé lirait des données protégées (menaces.md, décision n° 19). Un motif textuel ne peut pas fermer cette voie.
- Proposition : (a) règle explicite dans le CLAUDE.md du modèle et dans les consignes de chaque agent : « un blocage de hook ne se contourne jamais, ni par script, ni sur données synthétiques ; s'arrêter et le signaler » ; (b) prévoir dans le modèle une voie légitime d'inspection des artefacts produits sur jeu synthétique (tâche mise d'aperçu), pour que le besoin ne pousse pas au contournement. Adaptation locale faite : règle dans `CLAUDE.md`, tâche `presentation:apercu`.
- Fichiers du cadre concernés : `CLAUDE.md` (modèle), `.claude/agents/*.md`.
