#!/usr/bin/env bash
# Propre au projet (pas au cadre) — docs/securite/menaces.md M-1.
# PreToolUse (Bash) : empêche un agent de lire les données réelles (nominatives) par une commande shell.
# Les règles "deny" de settings.json couvrent Read/Grep/Edit, mais pas Bash.
# Données protégées : exports Sciforma (import_*/, *.xlsx), table des bascules (config/bascules_pole.toml),
# liste d'exceptions du scan anti-fuite (config/exceptions_antifuite.toml, mots issus de noms — M-23),
# données et pages générées de l'ancien outil (site/data_*.js, Indicateurs_*.html), pages générées (sortie/),
# présentations (*.pptx) et fichiers exportés depuis la page nominative (*_NOMINATIF.*) — M-32,
# exports individuels remis aux collaborateurs (*_PERSONNEL.*) — M-41, décision n° 24.
# Autorisé : `mise run …` (la génération lit les sources et n'affiche que des agrégats sans nom), `ls`,
# `git check-ignore` (ne lit pas le contenu).
# Protège contre l'erreur, pas contre un contournement délibéré.
# Code 2 = action bloquée, le message sur stderr est renvoyé à Claude.
set -u

input=$(cat)
command -v jq >/dev/null 2>&1 || exit 0

[ "$(jq -r '.tool_name // empty' <<<"$input")" = "Bash" ] || exit 0
cmd=$(jq -r '.tool_input.command // empty' <<<"$input")
[ -n "$cmd" ] || exit 0

# Commandes autorisées telles quelles : une seule ligne, sans enchaînement ni heredoc
# (grep travaille ligne par ligne : une commande multiligne contournerait sinon la liste — revue de sécurité M-1).
if [[ "$cmd" != *$'\n'* && "$cmd" != *'<<'* ]] \
  && grep -qP '^\s*(mise\s+run|ls|git\s+check-ignore)\b' <<<"$cmd" && ! grep -qP '[;&|`]|\$\(' <<<"$cmd"; then
  exit 0
fi

# Barre oblique facultative : `cd import_charges` est aussi visé.
motif='\bimport_(?:charges|planif|OBC)\b|\bExport_[\w-]+|(?<![\w.-])sortie/|\.xlsx\b|\.pptx\b|_NOMINATIF\.\w+|_PERSONNEL\.\w+|\.xlsm\b|bascules_pole\.toml\b|exceptions_antifuite\.toml\b|data_(?:nominatif|public)\.js\b|Indicateurs_[^\s/]*\.html\b'
if hit=$(grep -oP "$motif" <<<"$cmd" | head -n 1) && [ -n "$hit" ]; then
  {
    echo "Bloqué par .claude/hooks/protect-donnees.sh : la commande vise des données réelles nominatives (${hit})."
    echo "Ne lis pas les données réelles (docs/securite/menaces.md M-1) : travaille sur des jeux synthétiques,"
    echo "lance la génération par 'mise run …', ou demande à l'utilisateur d'exécuter la commande lui-même."
  } >&2
  exit 2
fi
exit 0
