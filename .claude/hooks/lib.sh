#!/usr/bin/env bash
# Fonctions partagées par les hooks. Sourcé, jamais exécuté directement.

# Empreinte de l'état de travail Git : fichiers suivis modifiés, index et fichiers non suivis.
# Deux empreintes égales signifient qu'aucun fichier n'a changé entre-temps.
work_tree_fingerprint() {
  {
    git status --porcelain=v1 -z --untracked-files=all
    if git rev-parse -q --verify HEAD >/dev/null; then
      git diff HEAD --binary
    else
      git diff --cached --binary
      git diff --binary
    fi
    git ls-files -z -o --exclude-standard | xargs -0 -r sha1sum 2>/dev/null
  } | sha1sum | cut -d' ' -f1
}

# Fichier où l'empreinte du début de tour est mémorisée (dans .git, donc jamais commité).
fingerprint_file() {
  git rev-parse --git-path claude-turn-fingerprint
}
