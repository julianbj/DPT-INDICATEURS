#!/usr/bin/env bash
# Formate les fichiers reçus en argument (appelé via `mise run format`).
# Ignore les fichiers que l'outil de la stack ne sait pas traiter.
set -euo pipefail

py=()
for f in "$@"; do [[ $f == *.py || $f == *.pyi ]] && py+=("$f"); done
[ ${#py[@]} -eq 0 ] || ruff format "${py[@]}"
