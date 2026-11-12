#!/usr/bin/env bash
# PreToolUse (Edit|Write) : chaque agent n'écrit que dans son périmètre.
#   spec-writer        docs/specs/, docs/ecrans/, docs/capacites/
#   architect          docs/decisions/, docs/architecture/
#   security-reviewer  docs/securite/
#   tester             fichiers de test uniquement
#   reviewer, doc-auditor   rien (lecture seule)
# L'agent principal et l'agent developer ne sont pas concernés.
# Protège contre l'erreur, pas contre un contournement par Bash.
# Code 2 = action bloquée, le message sur stderr est renvoyé à l'agent.
set -u

# Lire l'entrée en premier : sortir sans la lire ferait échouer l'écrivain (SIGPIPE).
input=$(cat)
command -v jq >/dev/null 2>&1 || exit 0

agent=$(jq -r '.agent_type // empty' <<<"$input")
[ -n "$agent" ] || exit 0
file=$(jq -r '.tool_input.file_path // empty' <<<"$input")
[ -n "$file" ] || exit 0

case "$agent" in
  spec-writer)       allowed='^docs/(specs|ecrans|capacites)/'; where="docs/specs/, docs/ecrans/ et docs/capacites/" ;;
  architect)         allowed='^docs/(decisions|architecture)/'; where="docs/decisions/ et docs/architecture/" ;;
  security-reviewer) allowed='^docs/securite/'; where="docs/securite/" ;;
  tester)            allowed='(^|/)(tests?|__tests__|e2e)/|(^|/)test_[^/]*$|[._]test\.[^/]*$|\.spec\.[^/]*$'; where="les fichiers de test" ;;
  reviewer | doc-auditor) allowed='^$'; where="aucun fichier : cet agent est en lecture seule" ;;
  *) exit 0 ;;
esac

root=${CLAUDE_PROJECT_DIR:-$(jq -r '.cwd // empty' <<<"$input")}
rel=${file#"${root%/}"/}
rel=${rel#./}

# Un chemin qui remonte (« docs/specs/../../src ») sortirait du périmètre sans en avoir l'air.
case "/$rel/" in
  */../*) ok=0 ;;
  *) if [[ $rel =~ $allowed ]]; then ok=1; else ok=0; fi ;;
esac
[ "$ok" -eq 1 ] && exit 0

{
  echo "Bloqué par .claude/hooks/guard-agents.sh : l'agent $agent n'écrit que dans $where (demandé : $rel)."
  echo "Rends le contenu ou la modification à faire dans ta réponse : l'agent principal ou l'utilisateur s'en chargera."
} >&2
exit 2
