#!/usr/bin/env bash
# PreToolUse (Edit|Write) : les décisions humaines sur les spécifications et les ADR.
# - Claude ne peut pas passer une spécification à « validée » ou « implémentée », ni un ADR à « accepté » :
#   l'utilisateur modifie lui-même le statut.
# - Une spécification validée ou implémentée et un ADR accepté sont figés : Claude ne modifie plus ni leur
#   contenu ni leur statut. Pour qu'il puisse les modifier, l'utilisateur les repasse lui-même à
#   « brouillon » ou à « proposé ».
# Code 2 = action bloquée, le message sur stderr est renvoyé à Claude.
set -u

# Lire l'entrée en premier : sortir sans la lire ferait échouer l'écrivain (SIGPIPE).
input=$(cat)
command -v jq >/dev/null 2>&1 || exit 0

file=$(jq -r '.tool_input.file_path // empty' <<<"$input")
case "$file" in
  */docs/specs/*.md | docs/specs/*.md)
    re='^statut:[[:space:]]*["'"'"']?(validée|implémentée)'
    quoi="passer une spécification au statut « validée » ou « implémentée »"
    suite="Laisse-la en brouillon et demande-lui de la relire et de la valider."
    # Une spec validée est un engagement : elle ne se modifie plus sans que l'utilisateur la rouvre.
    if [ -f "$file" ] && awk 'NR==1{next} /^---$/{exit} {print}' "$file" | grep -qE "$re"; then
      {
        echo "Bloqué par .claude/hooks/guard-specs.sh : cette spécification est validée ou implémentée, elle est figée."
        echo "Pour la modifier, demande à l'utilisateur de la repasser lui-même au statut « brouillon » ;"
        echo "il la validera de nouveau après ta modification. Ne contourne pas ce blocage par une commande shell."
      } >&2
      exit 2
    fi ;;
  */docs/decisions/*.md | docs/decisions/*.md)
    re='^[-*]?[[:space:]]*Statut[[:space:]]*:[[:space:]]*accepté'
    quoi="passer un ADR au statut « accepté »"
    suite="Laisse-le au statut « proposé » et demande-lui de le relire et de l'accepter."
    # Un ADR accepté est une décision prise : il ne se modifie plus, il se remplace.
    if [ -f "$file" ] && grep -qE "$re" "$file"; then
      {
        echo "Bloqué par .claude/hooks/guard-specs.sh : cet ADR est accepté, il est figé."
        echo "Pour faire évoluer la décision, rédige un nouvel ADR au statut « proposé » qui le remplace ;"
        echo "l'utilisateur passera lui-même l'ancien à « remplacé par NNNN ». Pour le modifier, demande-lui de le"
        echo "repasser lui-même au statut « proposé ». Ne contourne pas ce blocage par une commande shell."
      } >&2
      exit 2
    fi ;;
  *) exit 0 ;;
esac

tool=$(jq -r '.tool_name // empty' <<<"$input")
if [ "$tool" = "Write" ]; then
  new=$(jq -r '.tool_input.content // empty' <<<"$input")
  old=$(cat "$file" 2>/dev/null || true)
else
  new=$(jq -r '.tool_input.new_string // empty' <<<"$input")
  old=$(jq -r '.tool_input.old_string // empty' <<<"$input")
fi

blocked=0
grep -qE "$re" <<<"$new" && ! grep -qE "$re" <<<"$old" && blocked=1

# Edit : le texte remplacé peut ne contenir que le mot « brouillon ». On reconstitue donc le fichier
# tel qu'il serait après la modification, et on compare son statut à celui du fichier actuel.
if [ "$blocked" -eq 0 ] && [ "$tool" = "Edit" ] && [ -f "$file" ]; then
  after=$(jq -r --rawfile f "$file" '
    .tool_input as $i
    | ($i.old_string // "") as $o | ($i.new_string // "") as $n
    | if $o == "" then $f
      elif $i.replace_all == true then ($f | split($o) | join($n))
      else ($f | split($o)) as $p
        | if ($p | length) < 2 then $f else $p[0] + $n + ($p[1:] | join($o)) end
      end' <<<"$input" 2>/dev/null) || after=""
  grep -qE "$re" <<<"$after" && ! grep -qE "$re" "$file" && blocked=1
fi

if [ "$blocked" -eq 1 ]; then
  {
    echo "Bloqué par .claude/hooks/guard-specs.sh : seul l'utilisateur peut $quoi."
    echo "$suite"
  } >&2
  exit 2
fi
exit 0
