#!/usr/bin/env bash
# PreToolUse (Bash|Read|Edit|Write) : bloque l'accès aux secrets, dans le projet et dans le dossier personnel.
# Défense en profondeur en plus des règles "deny" de settings.json, qui ne couvrent pas les commandes Bash.
# Protège contre les erreurs, pas contre un contournement délibéré : pour un agent autonome, isoler.
# Code 2 = action bloquée, le message sur stderr est renvoyé à Claude.
set -u

# Lire l'entrée en premier : sortir sans la lire ferait échouer l'écrivain (SIGPIPE).
input=$(cat)
command -v jq >/dev/null 2>&1 || exit 0

tool=$(jq -r '.tool_name // empty' <<<"$input")
if [ "$tool" = "Bash" ]; then
  target=$(jq -r '.tool_input.command // empty' <<<"$input")
else
  target=$(jq -r '.tool_input.file_path // empty' <<<"$input")
fi
[ -n "$target" ] || exit 0

block() {
  {
    echo "Bloqué par .claude/hooks/protect-secrets.sh : $1"
    echo "Ne lis ni ne modifie les secrets. Utilise .env.example pour connaître les variables attendues, ou demande à l'utilisateur."
  } >&2
  exit 2
}

# Début d'un nom de fichier : début de chaîne, ou après un espace, /, quote, = ou <.
# Évite les faux positifs comme process.env.X ou obj.key en plein code.
B='(?:^|[\s/'"'"'"=<])'
E='(?![\w.-])'

# 1. Fichiers de secrets du projet : .env* (sauf .env.example), *.pem, *.key, clés SSH.
hits=$(grep -oP "${B}\K(?:\.env(?:\.[\w.-]+)?|[\w.-]*\.(?:pem|key)|id_(?:rsa|ecdsa|ed25519))${E}" <<<"$target" \
  | grep -vxF '.env.example' || true)
[ -n "$hits" ] && block "fichier de secrets ($(tr '\n' ' ' <<<"$hits"))."

# 2. Identifiants dans le dossier personnel.
home_re='\.ssh/|\.aws/|\.gnupg/|\.kube/|\.config/gh/|\.docker/config\.json|\.cargo/credentials(?:\.toml)?'
home_re+="|${B}(?:~|\\\$HOME|/home/[^/\s]+|/root)/\.(?:netrc|git-credentials|npmrc|pypirc)${E}"
if hit=$(grep -oP "$home_re" <<<"$target" | head -n 1) && [ -n "$hit" ]; then
  block "identifiants personnels (${hit# })."
fi

# 3. Commandes Git en lecture seule détournées pour écrire un fichier.
if [ "$tool" = "Bash" ] && grep -qP '\bgit\s+(?:diff|log|show)\b.*\s--output(?:=|\s)' <<<"$target"; then
  echo "Bloqué par .claude/hooks/protect-secrets.sh : '--output' écrit un fichier ; utilise une redirection explicite si c'est voulu." >&2
  exit 2
fi
exit 0
