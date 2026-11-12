#!/usr/bin/env bash
# Stop : si Claude a modifié des fichiers pendant ce tour, lance `mise run check` avant qu'il rende la main.
# En cas d'échec, code 2 : Claude reçoit la sortie et doit corriger.
# Ton propre travail en cours ne déclenche rien tant que Claude n'a rien modifié.
# Désactivation ponctuelle : CLAUDE_SKIP_CHECK=1.
set -u

# Lire l'entrée en premier : sortir sans la lire ferait échouer l'écrivain (SIGPIPE).
input=$(cat)
[ "${CLAUDE_SKIP_CHECK:-0}" = "1" ] && exit 0
command -v jq >/dev/null 2>&1 || exit 0
command -v mise >/dev/null 2>&1 || exit 0

# Si Claude continue déjà à cause de ce hook, on ne rebloque pas (évite une boucle infinie).
[ "$(jq -r '.stop_hook_active // false' <<<"$input")" = "true" ] && exit 0

cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0
git rev-parse --is-inside-work-tree >/dev/null 2>&1 || exit 0
# shellcheck source=SCRIPTDIR/lib.sh
. "$(dirname "$0")/lib.sh"

fp_file=$(fingerprint_file)
if [ -f "$fp_file" ]; then
  # Rien n'a changé depuis le début du tour : Claude n'a rien modifié.
  [ "$(cat "$fp_file")" = "$(work_tree_fingerprint)" ] && exit 0
else
  # Pas d'empreinte (hook de début de tour absent) : on vérifie s'il y a des changements.
  [ -n "$(git status --porcelain)" ] || exit 0
fi

# Projet pas encore configuré : on ne bloque pas.
grep -q '__NOT_CONFIGURED__' mise.toml 2>/dev/null && exit 0

if ! out=$(mise run check 2>&1); then
  {
    echo "Bloqué par .claude/hooks/stop-check.sh : 'mise run check' échoue après tes modifications. Corrige avant de terminer."
    printf '%s\n' "$out" | tail -n 40
  } >&2
  exit 2
fi
exit 0
