#!/usr/bin/env bash
# Diagnostic du projet : prérequis, configuration Claude, hooks, et ce qui reste à personnaliser.
# Usage : scripts/check-project.sh [--strict]
#   --strict : les éléments à personnaliser deviennent des erreurs.
set -uo pipefail

cd "$(dirname "$0")/.." || exit 1
strict=0
[ "${1:-}" = "--strict" ] && strict=1

errors=0
warnings=0
err()  { printf '  ✗ %s\n' "$*" >&2; errors=$((errors + 1)); }
warn() { printf '  ! %s\n' "$*"; warnings=$((warnings + 1)); }
ok()   { printf '  ✓ %s\n' "$*"; }

stack=$(sed -n 's/^stack: *//p' .copier-answers.yml 2>/dev/null)

echo "Prérequis (stack : ${stack:-inconnue})"
need=(git mise jq uv)
case "$stack" in
  rust) need+=(rustup) ;;
esac
for cmd in "${need[@]}"; do
  if command -v "$cmd" >/dev/null 2>&1; then ok "$cmd"; else err "$cmd introuvable"; fi
done

echo "Fichiers"
before=$errors
for f in CLAUDE.md mise.toml .gitignore .env.example .claude/settings.json scripts/format.sh \
         .claude/hooks/lib.sh .claude/hooks/turn-start.sh .claude/hooks/protect-secrets.sh \
         .claude/hooks/format.sh .claude/hooks/stop-check.sh .claude/hooks/guard-specs.sh \
         .githooks/pre-commit .githooks/commit-msg scripts/check-specs.sh scripts/check-commit-msg.sh \
         docs/specs/README.md docs/specs/_gabarit.md \
         .claude/hooks/guard-enf.sh scripts/enf.py docs/enf/README.md docs/enf/config.yaml \
         .claude/hooks/guard-agents.sh scripts/synthese.py docs/ecrans/_gabarit.md docs/capacites/_gabarit.md \
         .gitattributes .claude/skills/cadre/SKILL.md; do
  [ -f "$f" ] || err "manquant : $f"
done
[ "$errors" -eq "$before" ] && ok "fichiers requis présents"
[ -f .copier-answers.yml ] || warn ".copier-answers.yml absent : 'copier update' impossible"
ci=$(sed -n 's/^ci: *//p' .copier-answers.yml 2>/dev/null)
case "$ci" in
  gitlab) [ -f .gitlab-ci.yml ] || err "manquant : .gitlab-ci.yml (CI GitLab choisie)" ;;
  github) [ -f .github/workflows/check.yml ] || err "manquant : .github/workflows/check.yml (CI GitHub choisie)" ;;
esac

echo "JSON"
if command -v jq >/dev/null 2>&1; then
  for f in .claude/settings.json .vscode/settings.json .vscode/extensions.json; do
    [ -f "$f" ] || continue
    if jq empty "$f" 2>/dev/null; then ok "$f"; else err "JSON invalide : $f"; fi
  done
fi

echo "Exécutables"
for f in .claude/hooks/turn-start.sh .claude/hooks/protect-secrets.sh .claude/hooks/format.sh \
         .claude/hooks/stop-check.sh .claude/hooks/guard-specs.sh .claude/hooks/guard-enf.sh \
         .claude/hooks/guard-agents.sh \
         .githooks/pre-commit .githooks/commit-msg \
         scripts/format.sh scripts/check-specs.sh scripts/check-commit-msg.sh; do
  [ -f "$f" ] || continue
  if [ -x "$f" ]; then ok "$f"; else err "non exécutable : $f (chmod +x $f)"; fi
done
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  if [ "$(git config core.hooksPath)" = ".githooks" ]; then ok "hooks Git actifs"
  else warn "hooks Git inactifs : lance 'mise run setup'"; fi
fi

echo "Agents et skills"
before=$errors
for f in .claude/agents/*.md .claude/skills/*/SKILL.md; do
  [ -f "$f" ] || continue
  if [ "$(head -n 1 "$f")" != "---" ]; then err "$f : le frontmatter doit commencer à la ligne 1"; continue; fi
  fm=$(awk 'NR==1{next} /^---$/{exit} {print}' "$f")
  grep -q '^name:' <<<"$fm" || err "$f : 'name' manquant"
  grep -q '^description:' <<<"$fm" || err "$f : 'description' manquante"
done
[ "$errors" -eq "$before" ] && ok "frontmatters valides"

echo "À personnaliser"
todo=$(grep -rnE '__NOT_CONFIGURED__|À PERSONNALISER|AAAA-MM-JJ' \
  --exclude-dir=.git --exclude-dir=scripts --exclude-dir=.claude --exclude-dir=.venv --exclude-dir=node_modules \
  --exclude-dir=target --exclude=_gabarit.md . 2>/dev/null || true)
if [ -n "$todo" ]; then
  while IFS= read -r line; do
    if [ "$strict" -eq 1 ]; then err "$line"; else warn "$line"; fi
  done <<<"$todo"
else
  ok "rien à personnaliser"
fi
# L'ADR de stack est généré au statut « proposé » : l'accepter est une décision de l'utilisateur.
adr0=docs/decisions/0000-stack-technique.md
if [ -f "$adr0" ] && grep -qE '^[-*]?[[:space:]]*Statut[[:space:]]*:[[:space:]]*proposé' "$adr0"; then
  msg="$adr0 : ADR de stack encore « proposé » ; relis-le, puis passe-le toi-même à « accepté »"
  if [ "$strict" -eq 1 ]; then err "$msg"; else warn "$msg"; fi
fi

echo
if [ "$errors" -gt 0 ]; then
  echo "$errors erreur(s), $warnings avertissement(s)." >&2
  exit 1
fi
echo "OK ($warnings avertissement(s))."
