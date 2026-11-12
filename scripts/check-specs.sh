#!/usr/bin/env bash
# Vérifie la cohérence de la documentation de conception (appelé par `mise run specs`) :
# - capacités (docs/capacites/) : nom de fichier, titre, services déclarés une seule fois ;
# - écrans (docs/ecrans/) : nom de fichier, frontmatter (id, titre, statut, capacité), contrôles de surface
#   et règles de navigation déclarés une fois ;
# - spécifications (docs/specs/) : nom de fichier, frontmatter (id, titre, statut, date, capacité), numéros uniques,
#   ADR référencés existants, critères d'acceptation présents et non dupliqués ;
# - références : tout identifiant d'écran, de service, de contrôle de surface ou de règle de navigation cité
#   désigne un élément déclaré ; tout lien relatif pointe vers un fichier existant.
set -uo pipefail

cd "$(dirname "$0")/.." || exit 1
dir=docs/specs
ecrans=docs/ecrans
capacites=docs/capacites
statuts='brouillon|validée|implémentée|abandonnée|remplacée'

errors=0
err() { printf 'specs : %s\n' "$*" >&2; errors=$((errors + 1)); }

# Identifiants d'écran, de service, de contrôle de surface et de règle de navigation.
ids='(ECR|SRV|CS|RN)-[0-9]+'
# Suite d'un identifiant écrit sous forme de lien : « [SPEC-0001](0001-titre.md) ECR-2 ».
lien='(\]\([^)]*\))'
# Identifiants déclarés par un fichier : en début de titre (« ### ECR-1 — … ») ou en gras (« **SRV-1** »).
declared() {
  {
    grep -oE "^#{2,6}[[:space:]]+$ids" "$1" | grep -oE "$ids"
    grep -oE "\*\*$ids\*\*" "$1" | tr -d '*'
  } || true
}
# Champ du frontmatter : field <fichier> <nom>
field() {
  awk 'NR==1{next} /^---$/{exit} {print}' "$1" | sed -n "s/^$2:[[:space:]]*//p" | head -n 1 \
    | sed 's/[[:space:]]*#.*$//; s/[[:space:]]*$//'
}
has_frontmatter() {
  [ "$(head -n 1 "$1")" = "---" ] && return 0
  err "$1 : frontmatter absent (la ligne 1 doit être ---)"; return 1
}

# --- Capacités : une note par capacité, docs/capacites/<nom-en-kebab-case>.md ---------------------------------
declare -A caps=() gsrv=()
ncaps=0
for f in "$capacites"/*.md; do
  [ -e "$f" ] || continue
  base=$(basename "$f")
  case "$base" in README.md | _*) continue ;; esac
  ncaps=$((ncaps + 1))
  [[ $base =~ ^[a-z0-9]+(-[a-z0-9]+)*\.md$ ]] || err "$f : nom attendu nom-en-kebab-case.md"
  caps[${base%.md}]=$f
  has_frontmatter "$f" || continue
  [ -n "$(field "$f" titre)" ] || err "$f : titre manquant"
  # Services : identifiants globaux, déclarés en gras dans la note de leur capacité.
  while read -r s; do
    [ -n "$s" ] || continue
    if [ -n "${gsrv[$s]:-}" ]; then err "$f : service $s déjà déclaré dans ${gsrv[$s]}"; fi
    gsrv[$s]=$f
  done < <(grep -oE '\*\*SRV-[0-9]+\*\*' "$f" | tr -d '*')
done

# capacite_ok <fichier> : le champ capacite désigne une note existante ; il est exigé dès qu'une capacité existe.
capacite_ok() {
  local c; c=$(field "$1" capacite)
  if [ -z "$c" ]; then
    [ "$ncaps" -eq 0 ] || err "$1 : capacite manquante (notes de $capacites/ : ${!caps[*]})"
  elif [ -z "${caps[$c]:-}" ]; then
    err "$1 : capacité « $c » introuvable dans $capacites/"
  fi
}

# --- Écrans : un fichier par écran, docs/ecrans/ECR-NNN-titre-en-kebab-case.md --------------------------------
declare -A gecr=()
necr=0
for f in "$ecrans"/ECR-*.md; do
  [ -e "$f" ] || continue
  necr=$((necr + 1))
  base=$(basename "$f")
  if ! [[ $base =~ ^(ECR-[0-9]{3,})-[a-z0-9]+(-[a-z0-9]+)*\.md$ ]]; then
    err "$f : nom attendu ECR-NNN-titre-en-kebab-case.md"; continue
  fi
  e=${BASH_REMATCH[1]}
  if [ -n "${gecr[$e]:-}" ]; then err "$f : identifiant $e déjà utilisé par ${gecr[$e]}"; fi
  gecr[$e]=$f
  has_frontmatter "$f" || continue
  id=$(field "$f" id); statut=$(field "$f" statut)
  [ "$id" = "$e" ] || err "$f : id « $id », attendu « $e »"
  [ -n "$(field "$f" titre)" ] || err "$f : titre manquant"
  [[ $statut =~ ^(actif|retiré)$ ]] || err "$f : statut « $statut » inconnu (attendu : actif, retiré)"
  capacite_ok "$f"
done

# --- Références d'un fichier --------------------------------------------------------------------------------
# Un identifiant cité est déclaré dans le fichier, ou c'est un écran de docs/ecrans/, ou un service d'une capacité.
# Formes qualifiées : « SPEC-NNNN ECR-n » (élément déclaré dans une spec), « ECR-NNN CS-n » (élément d'un écran).
check_refs() {
  local f=$1 decls dup s e ref target
  decls=$(declared "$f")
  dup=$(sort <<<"$decls" | uniq -d | tr '\n' ' ')
  [ -z "${dup// /}" ] || err "$f : identifiants déclarés en double : $dup"

  while read -r s ref; do
    [ -n "$s" ] || continue
    target=$(compgen -G "$dir/${s#SPEC-}-*.md" | head -n 1)
    if [ -z "$target" ]; then
      err "$f : $s $ref : spécification introuvable"
    elif ! grep -qxF "$ref" <(declared "$target"); then
      err "$f : $s $ref : non déclaré dans $target"
    fi
  done < <(grep -oE "SPEC-[0-9]{4}$lien? $ids" "$f" | sed -E "s/$lien//" | sort -u)

  while read -r e ref; do
    [ -n "$e" ] || continue
    target=${gecr[$e]:-}
    if [ -z "$target" ]; then
      # Écran déclaré dans le fichier même (forme locale) : deux références locales, vérifiées plus bas.
      grep -qxF "$e" <<<"$decls" || err "$f : $e $ref : écran introuvable dans $ecrans/"
    elif ! grep -qxF "$ref" <(declared "$target"); then
      err "$f : $e $ref : non déclaré dans $target"
    fi
  done < <(grep -oE "ECR-[0-9]+$lien? (CS|RN)-[0-9]+" "$f" | sed -E "s/$lien//" | sort -u)

  while read -r ref; do
    [ -n "$ref" ] || continue
    grep -qxF "$ref" <<<"$decls" && continue
    case "$ref" in
      ECR-*) [ -n "${gecr[$ref]:-}" ] && continue ;;
      SRV-*) [ -n "${gsrv[$ref]:-}" ] && continue ;;
    esac
    err "$f : $ref référencé mais non déclaré"
  done < <(sed -E "s/SPEC-[0-9]{4}$lien? $ids//g; s/(ECR-[0-9]{3,})$lien? (CS|RN)-[0-9]+/\1/g" "$f" \
             | grep -oE "(^|[^A-Za-z0-9-])$ids" | grep -oE "$ids" | sort -u)
}

for f in "${caps[@]}" "${gecr[@]}"; do check_refs "$f"; done

# --- Spécifications -----------------------------------------------------------------------------------------
count=0
declare -A seen=()
for f in "$dir"/[0-9][0-9][0-9][0-9]-*.md; do
  [ -e "$f" ] || continue
  count=$((count + 1))
  base=$(basename "$f")
  num=${base:0:4}

  [[ $base =~ ^[0-9]{4}-[a-z0-9]+(-[a-z0-9]+)*\.md$ ]] || err "$f : nom attendu NNNN-titre-en-kebab-case.md"
  if [ -n "${seen[$num]:-}" ]; then err "$f : numéro $num déjà utilisé par ${seen[$num]}"; fi
  seen[$num]=$f

  has_frontmatter "$f" || continue
  id=$(field "$f" id); titre=$(field "$f" titre); statut=$(field "$f" statut); date=$(field "$f" date); adr=$(field "$f" adr)
  [ "$id" = "SPEC-$num" ] || err "$f : id « $id », attendu « SPEC-$num »"
  [ -n "$titre" ] || err "$f : titre manquant"
  [[ $statut =~ ^($statuts)$ ]] || err "$f : statut « $statut » inconnu (attendu : ${statuts//|/, })"
  [[ $date =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] || err "$f : date « $date », attendue au format AAAA-MM-JJ"
  capacite_ok "$f"

  while read -r a; do
    [ -n "$a" ] || continue
    compgen -G "docs/decisions/${a#ADR-}-*.md" >/dev/null || err "$f : $a introuvable dans docs/decisions/"
  done < <(grep -oE 'ADR-[0-9]{4}' <<<"$adr")

  cas=$(grep -oE '\*\*CA-[0-9]+\*\*' "$f" | tr -d '*')
  if [ -z "$cas" ]; then
    err "$f : aucun critère d'acceptation (format : **CA-1** : …)"
  else
    dup=$(sort <<<"$cas" | uniq -d | tr '\n' ' ')
    [ -z "$dup" ] || err "$f : critères en double : $dup"
  fi

  check_refs "$f"
done

# --- Liens relatifs des documents du projet : la cible existe -----------------------------------------------
for f in "$dir"/[0-9][0-9][0-9][0-9]-*.md "${caps[@]}" "${gecr[@]}" \
         docs/decisions/[0-9][0-9][0-9][0-9]-*.md docs/architecture/*.md docs/securite/*.md; do
  [ -e "$f" ] || continue
  while read -r target; do
    target=${target%%#*}
    [ -n "$target" ] || continue
    [ -e "$(dirname "$f")/$target" ] || err "$f : lien cassé vers « $target »"
  done < <(awk '/^(```|~~~)/{code=!code; next} !code {gsub(/`[^`]*`/, ""); print}' "$f" | grep -oE '\]\([^)[:space:]]+\)' \
             | sed -E 's/^\]\(//; s/\)$//' | grep -vE '^([a-zA-Z][a-zA-Z0-9+.-]*:|#|/)' | sort -u)
done

if [ "$errors" -gt 0 ]; then
  echo "specs : $errors erreur(s)." >&2
  exit 1
fi
echo "specs : $count spécification(s), $necr écran(s), $ncaps capacité(s) : cohérent."
