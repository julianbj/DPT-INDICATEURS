#!/usr/bin/env bash
# UserPromptSubmit : mémorise l'état des fichiers au début du tour.
# stop-check.sh s'en sert pour savoir si Claude a modifié quelque chose pendant le tour.
# N'écrit rien sur stdout : pour ce hook, stdout serait ajouté au contexte de Claude.
set -u
# Lire l'entrée en premier : sortir sans la lire ferait échouer l'écrivain (SIGPIPE).
cat >/dev/null
cd "${CLAUDE_PROJECT_DIR:-.}" 2>/dev/null || exit 0
git rev-parse --is-inside-work-tree >/dev/null 2>&1 || exit 0
# shellcheck source=SCRIPTDIR/lib.sh
. "$(dirname "$0")/lib.sh"
work_tree_fingerprint > "$(fingerprint_file)" 2>/dev/null
exit 0
