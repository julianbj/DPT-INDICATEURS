#!/usr/bin/env bash
# PreToolUse (Edit|Write) : Claude ne modifie pas les fichiers générés de docs/enf/.
# Le référentiel est une copie exacte (mise run enf:import) ; catalogue, essentiel, livrables et anomalies
# sont régénérés par `mise run enf:sync`. Seuls applicabilite.yaml et config.yaml se modifient à la main.
# Code 2 = action bloquée, le message sur stderr est renvoyé à Claude.
set -u

# Lire l'entrée en premier : sortir sans la lire ferait échouer l'écrivain (SIGPIPE).
input=$(cat)
command -v jq >/dev/null 2>&1 || exit 0
file=$(jq -r '.tool_input.file_path // empty' <<<"$input")

case "$file" in
  */docs/enf/referentiel.yaml | docs/enf/referentiel.yaml)
    msg="le référentiel est une copie exacte de la source ; il ne change que par « mise run enf:import <fichier> »." ;;
  */docs/enf/catalogue/* | docs/enf/catalogue/* | \
  */docs/enf/essentiel.md | docs/enf/essentiel.md | \
  */docs/enf/livrables.md | docs/enf/livrables.md | \
  */docs/enf/anomalies.md | docs/enf/anomalies.md)
    msg="fichier généré ; modifie docs/enf/applicabilite.yaml puis lance « mise run enf:sync »." ;;
  *) exit 0 ;;
esac

echo "Bloqué par .claude/hooks/guard-enf.sh : $msg" >&2
exit 2
