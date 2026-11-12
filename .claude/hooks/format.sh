#!/usr/bin/env bash
# PostToolUse (Edit|Write) : formate le fichier modifié via `mise run format <fichier>`.
# Non bloquant : un échec est signalé (code 1) mais n'interrompt pas Claude.
set -u

# Lire l'entrée en premier : sortir sans la lire ferait échouer l'écrivain (SIGPIPE).
input=$(cat)
command -v jq >/dev/null 2>&1 || exit 0
command -v mise >/dev/null 2>&1 || exit 0

file=$(jq -r '.tool_input.file_path // empty' <<<"$input")
[ -n "$file" ] && [ -f "$file" ] || exit 0
cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0

if ! out=$(mise run format "$file" 2>&1); then
  echo "format.sh : échec du formatage de $file" >&2
  printf '%s\n' "$out" | tail -n 20 >&2
  exit 1
fi
exit 0
