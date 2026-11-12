# /// script
# requires-python = ">=3.11"
# dependencies = ["pyyaml>=6"]
# ///
"""Exigences non fonctionnelles : import d'un référentiel, catalogue, matrice d'applicabilité, contrôles.

Usage (via mise) :
  mise run enf:import <fichier.yaml>   importe ou met à jour le référentiel
  mise run enf:sync                    régénère le catalogue et l'essentiel après une modification de la matrice
  mise run enf                         contrôle la cohérence (inclus dans `mise run check`)

Format d'entrée : export avec les listes `pds`, `arc` et `enf`, chaque élément portant au moins
`code`, `titre`, `hash`, `statut`, `tags` et `contenu_markdown` (fiche en tableaux markdown).
"""
from __future__ import annotations

import difflib
import re
import shutil
import sys
import unicodedata
from dataclasses import dataclass, field
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
DIR = ROOT / "docs" / "enf"
SNAPSHOT = DIR / "referentiel.yaml"
MATRIX = DIR / "applicabilite.yaml"
CONFIG = DIR / "config.yaml"
CATALOGUE = DIR / "catalogue"
ESSENTIEL = DIR / "essentiel.md"
ANOMALIES = DIR / "anomalies.md"
LIVRABLES = DIR / "livrables.md"
GENERATED = "<!-- Fichier généré par `mise run enf:sync` : ne pas modifier à la main. -->"

DECISIONS = ("à-évaluer", "applicable", "non-applicable", "dérogation")
VERIFICATIONS = ("test", "lint", "ci", "revue", "livrable")
TRACED = ("test", "lint", "ci")
CRIT_ORDER = ["CRITIQUE", "TRÈS ÉLEVÉE", "ÉLEVÉE", "MOYENNE", "FAIBLE", "NON RENSEIGNÉE"]
SCAN_EXCLUDE = {".git", "target", "node_modules", ".venv", "docs", ".claude", "scripts"}

KEYS = {
    "NOM": "nom", "RÈGLE": "nom", "REGLE": "nom", "LIBELLE": "nom",
    "STATUT": "statut", "CRITICITE": "criticite", "CRITICITÉ": "criticite",
    "DESTINATAIRE": "destinataire", "DESTINATIRE": "destinataire", "PORTEUR": "porteur",
    "APPLICATION PROJET": "phase", "REVUE": "revue", "DOMAINE": "domaine",
    "DESCRIPTION": "description", "MOTIVATION": "motivation", "EXCEPTION": "exception",
    "SOLUTION TECHNIQUE": "solution", "VÉRIFICATION": "verification", "VERIFICATION": "verification",
    "TECHNOLOGIE": "technologie",
}
TYPO_KEYS = {"DESTINATIRE": "DESTINATAIRE"}


# ---------------------------------------------------------------- normalisation

def clean(s) -> str:
    """Retire caractères invisibles, balises <br> isolées et espaces superflus."""
    if s is None:
        return ""
    s = str(s).replace("\u200b", "").replace("\ufeff", "").replace("\xa0", " ")
    s = re.sub(r"^(<br\s*/?>\s*)+|(\s*<br\s*/?>)+$", "", s.strip())
    return s.strip()


def plain(s: str) -> str:
    s = unicodedata.normalize("NFKD", clean(s).upper())
    return "".join(c for c in s if not unicodedata.combining(c))


def norm_statut(raw) -> tuple[str, bool]:
    """Statut normalisé, et True si la valeur brute était irrégulière."""
    s = clean(re.sub(r"^[^\w<]+", "", str(raw or "")))   # retire un emoji de tête (« ✅ Validé DSI »)
    p = plain(s)
    if not p:
        return "NON RENSEIGNÉ", True
    for known, label in (("APPLICABLE", "APPLICABLE"), ("BROUILLON", "BROUILLON"),
                         ("OBSOLETE", "OBSOLÈTE"), ("RETIRE", "RETIRÉ")):
        if p == known:
            return label, s != label
        if difflib.SequenceMatcher(None, p, known).ratio() >= 0.8:   # faute de frappe (APPICABLE, APPLICANLE)
            return label, True
    if p.startswith("VALIDE"):
        return "VALIDÉ", False
    return s.upper(), True


def norm_criticite(raw) -> tuple[str, bool]:
    p = plain(raw)
    if not p:
        return "NON RENSEIGNÉE", False
    table = {
        "CRITIQUE": "CRITIQUE",
        "TRES ELEVE": "TRÈS ÉLEVÉE", "TRES ELEVEE": "TRÈS ÉLEVÉE",
        "ELEVE": "ÉLEVÉE", "ELEVEE": "ÉLEVÉE",
        "MOYEN": "MOYENNE", "MOYENNE": "MOYENNE",
        "FAIBLE": "FAIBLE",
    }
    val = table.get(p)
    if val is None:
        return clean(raw).upper(), True
    return val, clean(raw) != val


def slug(s: str) -> str:
    s = unicodedata.normalize("NFKD", s.lower())
    s = "".join(c for c in s if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-") or "autres"


def parse_fiche(md: str) -> tuple[dict, list[str]]:
    """Extrait les champs des tableaux markdown d'une fiche. Retourne (champs, clés mal orthographiées)."""
    fields: dict[str, str] = {}
    typos = []
    for line in (md or "").splitlines():
        line = line.strip()
        if not line.startswith("|") or set(line) <= set("|- :"):
            continue
        cells = [c.strip() for c in line.strip("|").split("|")]
        for i in range(0, len(cells) - 1, 2):
            key = plain(cells[i]).replace("’", "'")
            raw_key = clean(cells[i]).upper()
            if raw_key in TYPO_KEYS:
                typos.append(f"{raw_key} → {TYPO_KEYS[raw_key]}")
            name = KEYS.get(raw_key) or KEYS.get(key)
            value = clean(cells[i + 1])
            if name and value and name not in fields:
                fields[name] = value
    return fields, typos


@dataclass
class Item:
    kind: str                      # pds | arc | enf
    code: str
    titre: str
    hash: str
    statut: str
    criticite: str
    domaine: str
    phases: list[str]
    tags: list[str]
    parent: str | None
    url: str
    fields: dict
    anomalies: list[str] = field(default_factory=list)

    @property
    def build_test(self) -> bool:
        return "build" in self.phases


CODE_RE = re.compile(r"^((?:PDS|ARC-[A-Z0-9]+|ENF-[A-Z0-9]+|REG-[A-Z0-9]+|NOR-[A-Z0-9]+)-\d{3})")


def load_items(path: Path) -> tuple[dict, list[Item]]:
    data = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    items: list[Item] = []
    for kind in ("pds", "arc", "enf"):
        for raw in data.get(kind) or []:
            anomalies = []
            code_raw = clean(raw.get("code"))
            m = CODE_RE.match(code_raw)
            code = m.group(1) if m else code_raw
            if code != code_raw:
                anomalies.append(f"code malformé « {code_raw} » (lu comme {code})")
            fields, typos = parse_fiche(raw.get("contenu_markdown", ""))
            anomalies += [f"champ mal orthographié : {t}" for t in typos]
            raw_statut = str(raw.get("statut") or fields.get("statut") or "")
            statut, bad = norm_statut(raw_statut)
            if bad or "\u200b" in raw_statut:
                shown = raw_statut.replace("\u200b", "[espace invisible]").strip() or "vide"
                known = statut in ("APPLICABLE", "VALIDÉ", "BROUILLON", "OBSOLÈTE", "RETIRÉ", "NON RENSEIGNÉ")
                anomalies.append(f"statut « {shown} » " + (f"(lu comme {statut})" if known else "non reconnu"))
            crit, badc = norm_criticite(fields.get("criticite"))
            if badc:
                anomalies.append(f"criticité « {fields.get('criticite')} » (lue comme {crit})")
            tags = [clean(t) for t in raw.get("tags") or []]
            domaine = next((t.split(":", 1)[1] for t in tags if t.startswith("domaine:")), "")
            if kind == "pds":
                domaine = "principes"
            elif kind == "arc":
                domaine = "architectures"
            phases = []
            text = plain(" ".join([fields.get("phase", ""), fields.get("revue", "")] + tags))
            for key, label in (("CADRAGE", "cadrage"), ("OPPORTUNIT", "opportunité"),
                               ("ELABORATION", "élaboration"), ("BUILD", "build")):
                if key in text:
                    phases.append(label)
            items.append(Item(
                kind=kind, code=code, titre=clean(raw.get("titre")) or fields.get("nom", ""),
                hash=clean(raw.get("hash")), statut=statut, criticite=crit,
                domaine=domaine or "autres", phases=phases, tags=tags,
                parent=clean(raw.get("parent")) or None, url=clean(raw.get("url")),
                fields=fields, anomalies=anomalies,
            ))
    seen: dict[str, int] = {}
    for it in items:
        seen[it.code] = seen.get(it.code, 0) + 1
    for it in items:
        if seen[it.code] > 1:
            it.anomalies.append("code en double dans le référentiel")
    return data.get("meta") or {}, items


def evaluable(items: list[Item]) -> list[Item]:
    """Éléments soumis à la matrice : principes et exigences (les architectures sont des références)."""
    return [it for it in items if it.kind in ("pds", "enf")]


# ---------------------------------------------------------------- configuration et matrice

def load_config() -> dict:
    if CONFIG.exists():
        return yaml.safe_load(CONFIG.read_text(encoding="utf-8")) or {}
    return {}


def load_matrix() -> dict:
    if MATRIX.exists():
        return yaml.safe_load(MATRIX.read_text(encoding="utf-8")) or {}
    return {}


def write_matrix(matrix: dict, meta: dict) -> None:
    head = (
        "# Matrice d'applicabilité des exigences du référentiel, propre à ce projet.\n"
        f"# Référentiel : {meta.get('espace', '?')} {meta.get('version_snapshot', '')}.\n"
        "# decision : à-évaluer | applicable | non-applicable | dérogation\n"
        "# verification (si applicable) : test | lint | ci | revue | livrable ; trace : fichier qui cite le code\n"
        "# Pas de commentaires YAML ici : ils seraient perdus à la prochaine importation (utilise « justification »).\n"
    )
    body = yaml.safe_dump(matrix, allow_unicode=True, sort_keys=False, width=120)
    MATRIX.write_text(head + body, encoding="utf-8")


def rule_matches(rule: dict, it: Item) -> bool:
    m = rule.get("si") or {}
    ok = False
    if m.get("prefixes"):
        if not any(it.code.startswith(p) for p in m["prefixes"]):
            return False
        ok = True
    if m.get("tags"):
        if not any(t in it.tags for t in m["tags"]):
            return False
        ok = True
    if m.get("phases_uniquement"):
        if not it.phases or not set(it.phases) <= set(m["phases_uniquement"]):
            return False
        ok = True
    return ok


def prefill(it: Item, rules: list[dict]) -> dict:
    entry = {"titre": it.titre, "decision": "à-évaluer"}
    for rule in rules:
        if rule_matches(rule, it):
            decision = rule.get("decision", "à-évaluer")
            entry["decision"] = decision
            if decision == "non-applicable":
                entry["justification"] = rule.get("justification", "règle de config.yaml")
            if rule.get("verification"):
                entry["verification"] = rule["verification"]
            break
    entry["hash"] = it.hash
    return entry


# ---------------------------------------------------------------- génération

def fmt_text(s: str) -> str:
    return re.sub(r"\s*<br\s*/?>\s*", "\n", s or "").strip()


def decision_line(entry: dict | None) -> str:
    if not entry:
        return "non évaluée"
    d = entry.get("decision", "?")
    extra = []
    if entry.get("verification"):
        extra.append(entry["verification"])
    if entry.get("trace"):
        extra.append(f"`{entry['trace']}`")
    if entry.get("adr"):
        extra.append(entry["adr"])
    return d + (f" ({', '.join(extra)})" if extra else "")


def render_catalogue(meta: dict, items: list[Item], matrix: dict) -> dict[str, str]:
    files: dict[str, str] = {}
    by_dom: dict[str, list[Item]] = {}
    for it in items:
        by_dom.setdefault(slug(it.domaine), []).append(it)
    index = [f"# Catalogue du référentiel {meta.get('espace', '')} {meta.get('version_snapshot', '')}".rstrip(),
             "", GENERATED, "",
             "Un fichier par domaine. Recherche d'une exigence : `grep -rn \"CODE\" docs/enf/catalogue/`.", "",
             "| Domaine | Fichier | Éléments |", "|---|---|---|"]
    for dom in sorted(by_dom):
        lst = sorted(by_dom[dom], key=lambda i: i.code)
        index.append(f"| {lst[0].domaine} | `{dom}.md` | {len(lst)} |")
        out = [f"# {lst[0].domaine}", "", GENERATED, ""]
        for it in lst:
            out += [f"## {it.code} — {it.titre}", ""]
            meta_line = [f"statut : {it.statut}"]
            if it.criticite != "NON RENSEIGNÉE":
                meta_line.append(f"criticité : {it.criticite}")
            if it.phases:
                meta_line.append("phases : " + ", ".join(it.phases))
            if it.parent:
                meta_line.append(f"norme : {it.parent}")
            if it.kind != "arc":
                meta_line.append("décision projet : " + decision_line(matrix.get(it.code)))
            out.append("- " + " · ".join(meta_line))
            if it.fields.get("destinataire"):
                out.append(f"- Destinataire : {it.fields['destinataire']}")
            if it.url:
                out.append(f"- Source : {it.url}")
            out.append("")
            for key, label in (("description", "Description"), ("solution", "Solution technique"),
                               ("verification", "Vérification"), ("exception", "Exception"),
                               ("technologie", "Technologie")):
                if it.fields.get(key):
                    out += [f"**{label}.** " + fmt_text(it.fields[key]), ""]
        files[f"{dom}.md"] = "\n".join(out).rstrip() + "\n"
    files["README.md"] = "\n".join(index) + "\n"
    return files


def render_essentiel(meta: dict, items: list[Item], matrix: dict, limit: int) -> str:
    crit_ok = {"CRITIQUE", "TRÈS ÉLEVÉE", "ÉLEVÉE"}
    ev = {it.code: it for it in evaluable(items)}
    applicable = [ev[c] for c, e in matrix.items() if c in ev and e.get("decision") == "applicable"]
    singles = sorted((it for it in applicable if it.build_test and it.criticite in crit_ok and not it.parent),
                     key=lambda i: (CRIT_ORDER.index(i.criticite), i.code))
    norms: dict[str, int] = {}
    for it in applicable:
        if it.parent:
            norms[it.parent] = norms.get(it.parent, 0) + 1
    titles = {it.code: it.titre for it in items}
    pending = sum(1 for e in matrix.values() if e.get("decision") == "à-évaluer")
    derog = [(c, e) for c, e in matrix.items() if e.get("decision") == "dérogation"]
    out = ["# Exigences non fonctionnelles — l'essentiel", "", GENERATED, "",
           f"Référentiel {meta.get('espace', '')} {meta.get('version_snapshot', '')}. "
           "Fiches complètes : `docs/enf/catalogue/` ; décisions du projet : `docs/enf/applicabilite.yaml`.", ""]
    if pending:
        out += [f"**{pending} exigence(s) restent à évaluer** : ne pas présumer de leur applicabilité "
                "(voir `mise run enf`).", ""]
    if singles:
        out += ["Exigences applicables au code (criticité élevée ou plus) :", ""]
        for it in singles[:limit]:
            v = matrix[it.code].get("verification", "?")
            out.append(f"- {it.code} — {it.titre} ({it.criticite.lower()}, vérification : {v})")
        if len(singles) > limit:
            out.append(f"- … et {len(singles) - limit} autre(s) : voir la matrice.")
        out.append("")
    if norms:
        out += ["Normes applicables : lire leurs règles dans le catalogue avant d'écrire le code concerné.", ""]
        for code, n in sorted(norms.items()):
            out.append(f"- {code} — {titles.get(code, '')} : {n} règle(s) applicable(s)")
        out.append("")
    if derog:
        out += ["Dérogations en vigueur :", ""]
        out += [f"- {c} — {e.get('titre', '')} ({e.get('adr', 'ADR manquant')})" for c, e in derog]
        out.append("")
    if not (singles or norms or derog or pending):
        out += ["Aucune exigence applicable enregistrée.", ""]
    return "\n".join(out).rstrip() + "\n"


def render_anomalies(meta: dict, items: list[Item]) -> str:
    bad = [it for it in items if it.anomalies]
    out = [f"# Anomalies du référentiel {meta.get('espace', '')} {meta.get('version_snapshot', '')}".rstrip(),
           "", GENERATED, "",
           "Défauts de saisie détectés à l'importation. Ils sont corrigés à la lecture (valeur retenue entre "
           "parenthèses) ; à signaler aux porteurs du référentiel pour correction à la source.", ""]
    if not bad:
        return "\n".join(out + ["Aucune anomalie."]) + "\n"
    out += ["| Code | Titre | Anomalie |", "|---|---|---|"]
    for it in sorted(bad, key=lambda i: i.code):
        for a in it.anomalies:
            out.append(f"| {it.code} | {it.titre.replace('|', '/')} | {a.replace('|', '/')} |")
    return "\n".join(out) + "\n"


def render_livrables(meta: dict, items: list[Item], matrix: dict) -> str:
    titles = {it.code: it for it in items}
    rows = [(c, e) for c, e in matrix.items()
            if e.get("decision") == "applicable" and e.get("verification") == "livrable"]
    out = ["# Livrables exigés par le référentiel", "", GENERATED, "",
           "Exigences applicables vérifiées par un livrable (document, schéma, dossier) plutôt que par le code. "
           "Renseigne le chemin du livrable dans `trace` de la matrice une fois produit.", ""]
    if not rows:
        return "\n".join(out + ["Aucun livrable exigé pour l'instant."]) + "\n"
    out += ["| État | Code | Exigence | Phases | Livrable |", "|---|---|---|---|---|"]
    for code, e in sorted(rows):
        it = titles.get(code)
        trace = clean(e.get("trace"))
        done = bool(trace) and (ROOT / trace).exists()
        out.append(f"| {'✅' if done else '⬜'} | {code} | {(it.titre if it else '').replace('|', '/')} | "
                   f"{', '.join(it.phases) if it else ''} | {f'`{trace}`' if trace else '—'} |")
    return "\n".join(out) + "\n"


def generated_files(meta, items, matrix, config) -> dict[Path, str]:
    files = {CATALOGUE / name: text for name, text in render_catalogue(meta, items, matrix).items()}
    files[ESSENTIEL] = render_essentiel(meta, items, matrix, int(config.get("essentiel_max", 25)))
    files[ANOMALIES] = render_anomalies(meta, items)
    files[LIVRABLES] = render_livrables(meta, items, matrix)
    return files


def write_generated(files: dict[Path, str]) -> None:
    if CATALOGUE.exists():
        shutil.rmtree(CATALOGUE)
    CATALOGUE.mkdir(parents=True)
    for path, text in files.items():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")


# ---------------------------------------------------------------- commandes

def cmd_import(src: str) -> int:
    src_path = Path(src).expanduser()
    if not src_path.is_file():
        print(f"enf : fichier introuvable : {src}", file=sys.stderr)
        return 1
    meta, items = load_items(src_path)
    if not items:
        print("enf : aucun élément pds/arc/enf trouvé ; format non reconnu.", file=sys.stderr)
        return 1
    DIR.mkdir(parents=True, exist_ok=True)
    old_hashes = {}
    if SNAPSHOT.exists():
        _, old_items = load_items(SNAPSHOT)
        old_hashes = {it.code: it.hash for it in old_items}
    if not (SNAPSHOT.exists() and src_path.resolve() == SNAPSHOT.resolve()):   # réimport du snapshot en place
        shutil.copyfile(src_path, SNAPSHOT)

    config = load_config()
    rules = config.get("regles") or []
    matrix = load_matrix()
    ev = {it.code: it for it in evaluable(items)}
    added, changed = [], []
    new_matrix = {}
    for code, it in ev.items():
        if code in matrix:
            entry = dict(matrix[code])
            entry["titre"] = it.titre
            if entry.get("hash") != it.hash:
                changed.append(code)
            new_matrix[code] = entry
        else:
            new_matrix[code] = prefill(it, rules)
            added.append(code)
    removed = [c for c in matrix if c not in ev]
    for code in removed:   # conservées pour décision explicite ; `mise run enf` les signale
        new_matrix[code] = dict(matrix[code], retiree_du_referentiel=True)
    write_matrix(new_matrix, meta)
    write_generated(generated_files(meta, items, new_matrix, config))

    counts = {d: sum(1 for e in new_matrix.values() if e.get("decision") == d) for d in DECISIONS}
    n_anom = sum(1 for it in items if it.anomalies)
    print(f"enf : référentiel {meta.get('espace', '?')} {meta.get('version_snapshot', '')} importé "
          f"({sum(i.kind == 'pds' for i in items)} principes, {sum(i.kind == 'arc' for i in items)} architectures, "
          f"{sum(i.kind == 'enf' for i in items)} exigences).")
    if old_hashes:
        upd = [c for c in changed if c in old_hashes and old_hashes[c] != ev[c].hash]
        print(f"  nouvelles : {len(added)} · modifiées depuis l'évaluation : {len(changed)} "
              f"(dont {len(upd)} dans ce snapshot) · retirées : {len(removed)}")
        for label, codes in (("nouvelles", added), ("à réévaluer", changed), ("retirées", removed)):
            if codes:
                print(f"  {label} : " + ", ".join(codes[:30]) + (" …" if len(codes) > 30 else ""))
    print("  matrice : " + ", ".join(f"{d} {n}" for d, n in counts.items() if n))
    if n_anom:
        print(f"  {n_anom} élément(s) avec anomalies de saisie : voir docs/enf/anomalies.md")
    return 0


def current_state():
    meta, items = load_items(SNAPSHOT)
    return meta, items, load_matrix(), load_config()


def cmd_sync() -> int:
    if not SNAPSHOT.exists():
        print("enf : aucun référentiel importé ; rien à générer.")
        return 0
    meta, items, matrix, config = current_state()
    write_generated(generated_files(meta, items, matrix, config))
    print("enf : catalogue, essentiel, livrables et anomalies régénérés.")
    return 0


def scan_codes(root: Path, pattern: re.Pattern) -> set[str]:
    found: set[str] = set()
    for path in root.rglob("*"):
        if not path.is_file() or any(part in SCAN_EXCLUDE for part in path.relative_to(root).parts):
            continue
        try:
            found.update(pattern.findall(path.read_text(encoding="utf-8", errors="ignore")))
        except OSError:
            continue
    return found


def cmd_check() -> int:
    if not SNAPSHOT.exists():
        print("enf : aucun référentiel importé (mise run enf:import <fichier>) ; rien à contrôler.")
        return 0
    meta, items, matrix, config = current_state()
    strict = bool(config.get("strict", False))
    errors: list[str] = []
    warnings: list[str] = []
    ev = {it.code: it for it in evaluable(items)}
    all_codes = {it.code for it in items}
    decisions_dir = ROOT / "docs" / "decisions"

    for code in ev:
        if code not in matrix:
            errors.append(f"{code} absente de la matrice (relance `mise run enf:import docs/enf/referentiel.yaml`)")
    for code, e in matrix.items():
        e = e or {}
        d = e.get("decision")
        where = f"{code} :"
        if code not in ev:
            errors.append(f"{where} retirée du référentiel ; supprime-la de la matrice")
            continue
        if d not in DECISIONS:
            errors.append(f"{where} décision « {d} » inconnue ({', '.join(DECISIONS)})")
            continue
        if d == "à-évaluer":
            continue
        if e.get("hash") != ev[code].hash:
            warnings.append(f"{where} modifiée dans le référentiel depuis l'évaluation : à réévaluer, "
                            f"puis reporter le nouveau hash ({ev[code].hash[:19]}…)")
        if d == "non-applicable" and not clean(e.get("justification")):
            errors.append(f"{where} non-applicable sans justification")
        if d == "dérogation":
            adr = clean(e.get("adr"))
            m = re.fullmatch(r"ADR-(\d{4})", adr)
            if not m:
                errors.append(f"{where} dérogation sans ADR (adr: ADR-NNNN)")
            elif not list(decisions_dir.glob(f"{m.group(1)}-*.md")):
                errors.append(f"{where} {adr} introuvable dans docs/decisions/")
        if d == "applicable":
            v = e.get("verification")
            if v not in VERIFICATIONS:
                errors.append(f"{where} applicable sans vérification valide ({', '.join(VERIFICATIONS)})")
                continue
            trace = clean(e.get("trace"))
            if v in TRACED:
                if not trace:
                    errors.append(f"{where} vérification « {v} » sans trace (fichier qui cite {code})")
                elif not (ROOT / trace).is_file():
                    errors.append(f"{where} trace {trace} introuvable")
                elif code not in (ROOT / trace).read_text(encoding="utf-8", errors="ignore"):
                    errors.append(f"{where} {trace} ne cite pas {code}")
            elif v == "livrable" and trace and not (ROOT / trace).exists():
                warnings.append(f"{where} livrable {trace} pas encore produit")

    pending = [c for c, e in matrix.items() if (e or {}).get("decision") == "à-évaluer"]
    if pending:
        warnings.append(f"{len(pending)} exigence(s) à évaluer : {', '.join(pending[:15])}"
                        + (" …" if len(pending) > 15 else ""))

    code_re = re.compile(config.get("motif_code") or
                         r"\b(?:PDS-\d{3}|(?:ENF|REG|NOR|ARC)-[A-Z0-9]+-\d{3})\b")
    for spec in sorted((ROOT / "docs" / "specs").glob("[0-9][0-9][0-9][0-9]-*.md")):
        for code in sorted(set(code_re.findall(spec.read_text(encoding="utf-8")))):
            if code not in all_codes:
                errors.append(f"{spec.relative_to(ROOT)} : {code} n'existe pas dans le référentiel")
            elif code in matrix and matrix[code].get("decision") == "non-applicable":
                warnings.append(f"{spec.relative_to(ROOT)} : cite {code}, déclarée non-applicable")
    for code in sorted(scan_codes(ROOT, code_re)):
        if code not in all_codes:
            errors.append(f"le code cite {code}, absent du référentiel")

    for path, text in generated_files(meta, items, matrix, config).items():
        if not path.exists() or path.read_text(encoding="utf-8") != text:
            errors.append(f"{path.relative_to(ROOT)} n'est pas à jour : lance `mise run enf:sync`")
            break

    if strict:
        errors += warnings
        warnings = []
    for w in warnings:
        print(f"enf : ! {w}")
    for err in errors:
        print(f"enf : ✗ {err}", file=sys.stderr)
    counts = {d: sum(1 for e in matrix.values() if (e or {}).get("decision") == d) for d in DECISIONS}
    summary = ", ".join(f"{d} {n}" for d, n in counts.items() if n)
    if errors:
        print(f"enf : {len(errors)} erreur(s). Matrice : {summary}.", file=sys.stderr)
        return 1
    print(f"enf : cohérent. Matrice : {summary}.")
    return 0


def main(argv: list[str]) -> int:
    if not argv or argv[0] == "check":
        return cmd_check()
    if argv[0] == "import" and len(argv) == 2:
        return cmd_import(argv[1])
    if argv[0] == "sync":
        return cmd_sync()
    print(__doc__, file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
