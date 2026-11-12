#!/usr/bin/env bash
# Vérifie que le message suit le format Conventional Commits, et qu'un commit de fonctionnalité (feat)
# référence une spécification validée, par un trailer « Spec: SPEC-NNNN » en fin de message.
# Usage : scripts/check-commit-msg.sh <fichier-du-message>
# Appelé par le hook Git commit-msg et par la CI.
# Mode : SPEC_ENFORCEMENT=block|warn ; défaut du projet : block (question Copier).
set -uo pipefail

mode=${SPEC_ENFORCEMENT:-block}
root=$(git rev-parse --show-toplevel)
msg=$(grep -v '^#' "$1")
subject=$(head -n 1 <<<"$msg")

case "$subject" in
  Merge\ * | Revert\ * | fixup!* | squash!* | amend!*) exit 0 ;;
esac

# Format Conventional Commits : sans lui, un commit de fonctionnalité échapperait au contrôle
# (« Feat: … », « ajout de … »).
types='build|chore|ci|docs|feat|fix|perf|refactor|revert|style|test'
if ! grep -qE "^($types)(\([^)]+\))?!?: [^[:space:]]" <<<"$subject"; then
  {
    echo "commit-msg : le message ne suit pas le format Conventional Commits : « $subject »."
    echo "  Attendu : type(portée facultative): description, en minuscules, par exemple « fix: corrige le calcul »."
    echo "  Types : ${types//|/, }."
  } >&2
  if [ "$mode" = warn ]; then
    echo "  (mode avertissement : commit accepté)" >&2
    exit 0
  fi
  exit 1
fi
grep -qE '^feat(\([^)]*\))?!?:' <<<"$subject" || exit 0

problem=""
specs=$(grep -oE '^Spec:[[:space:]]*SPEC-[0-9]{4}' <<<"$msg" | grep -oE 'SPEC-[0-9]{4}' || true)
if [ -z "$specs" ]; then
  problem="aucun trailer « Spec: SPEC-NNNN »"
else
  for s in $specs; do
    f=$(compgen -G "$root/docs/specs/${s#SPEC-}-*.md" | head -n 1)
    if [ -z "$f" ]; then problem="$s introuvable dans docs/specs/"; break; fi
    st=$(awk 'NR==1{next} /^---$/{exit} /^statut:/{sub(/^statut:[[:space:]]*/,""); sub(/[[:space:]]*#.*/,""); sub(/[[:space:]]+$/,""); print; exit}' "$f")
    case "$st" in
      validée | implémentée) ;;
      *) problem="$s est au statut « $st » ; elle doit être validée par l'utilisateur"; break ;;
    esac
  done
fi
[ -z "$problem" ] && exit 0

{
  echo "commit-msg : commit de fonctionnalité sans spécification validée ($problem)."
  echo "  Termine le message par une ligne « Spec: SPEC-NNNN » vers une spec de docs/specs/ au statut validée."
  echo "  Les commits fix:, chore:, docs:, refactor:… ne sont pas concernés."
} >&2
if [ "$mode" = warn ]; then
  echo "  (mode avertissement : commit accepté)" >&2
  exit 0
fi
exit 1
