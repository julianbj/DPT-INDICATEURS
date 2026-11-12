# /// script
# requires-python = ">=3.11"
# dependencies = []
# ///
"""Vue d'ensemble de la documentation du projet : capacités, écrans, spécifications, ADR, vues d'architecture.

Usage (via mise) :
  mise run docs:index   écrit l'index JSON sur la sortie standard (contrat pour les outils de lecture)
  mise run docs:sync    génère docs/synthese.md
  mise run docs         vérifie que docs/synthese.md est à jour (inclus dans `mise run check`)
  mise run docs:links   transforme les identifiants ADR-NNNN, SPEC-NNNN et ECR-NNN cités dans docs/ en liens markdown
  mise run docs:rattacher <capacité> <SPEC-NNNN|ECR-NNN>…
                        inscrit la capacité dans le frontmatter des specs et des écrans donnés
  mise run docs:migrate [--apercu]
                        passe au format 2.0 : sort les écrans des specs vers docs/ecrans/, avec des identifiants
                        globaux, et met à jour les références dans la documentation et dans le code

Les fichiers markdown restent la seule source : rien d'autre n'est stocké. La sortie ne contient ni date
ni chemin absolu : deux exécutions sur le même dépôt donnent le même résultat.
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SPECS = ROOT / "docs" / "specs"
ECRANS = ROOT / "docs" / "ecrans"
CAPACITES = ROOT / "docs" / "capacites"
DECISIONS = ROOT / "docs" / "decisions"
ARCHI = ROOT / "docs" / "architecture"
MENACES = ROOT / "docs" / "securite" / "menaces.md"
MATRICE = ROOT / "docs" / "enf" / "applicabilite.yaml"
SYNTHESE = ROOT / "docs" / "synthese.md"
GENERATED = "<!-- Fichier généré par `mise run docs:sync` : ne pas modifier à la main. -->"
INDEX_VERSION = 2

FAMILLES = {"CA": "criteres", "ECR": "ecrans", "SRV": "services", "CS": "controles", "RN": "navigation"}
TESTABLES = ("CA", "CS", "RN")
ID = r"(?:CA|ECR|SRV|CS|RN)-[0-9]+"
RE_BOLD = re.compile(rf"\*\*({ID})\*\*")
RE_TITRE = re.compile(rf"^#{{2,6}}\s+({ID})\b\s*[—–:-]?\s*(.*)$")
RE_QUALIFIE = re.compile(rf"(SPEC-[0-9]{{4}}) ({ID})")   # appliqué au texte débarrassé de ses liens
# Document : spec, ADR, ou écran global (trois chiffres au moins ; « ECR-1 » est un écran local à une spec).
DOC = r"(?:SPEC-[0-9]{4}|ADR-[0-9]{4}|ECR-[0-9]{3,})"
RE_CITATION = re.compile(r"(SPEC-[0-9]{4}|ECR-[0-9]{3,}) ((?:CA|CS|RN)-[0-9]+)")
# Référence déjà transformée en lien : « [SPEC-0001](0001-titre.md) ».
RE_LIEN_ID = re.compile(rf"\[({DOC})\]\([^)\s]*\)")
# Dans une ligne : code en ligne et liens existants (laissés intacts), puis identifiant nu (à lier).
RE_A_LIER = re.compile(rf"(`[^`]*`|!?\[[^\]]*\]\([^)]*\))|(?<![\w/-])({DOC})(?![\w-])")
RE_ECRAN_GLOBAL = re.compile(r"(?<![\w-])ECR-[0-9]{3,}(?![\w-])")
RE_ENF = re.compile(r"\b(?:ENF|NOR|REG|PDS)-[A-Z0-9]+-[0-9]+\b")
# Dossiers jamais parcourus à la recherche de tests : documentation, cadre, dépendances, produits de build.
EXCLUS = {".git", "docs", ".claude", ".githooks", "node_modules", "target", ".venv", "dist", "build", "__pycache__"}
TAILLE_MAX = 1_000_000


def rel(path: Path) -> str:
    return path.relative_to(ROOT).as_posix()


def frontmatter(text: str) -> dict[str, str]:
    lines = text.splitlines()
    if not lines or lines[0].strip() != "---":
        return {}
    out: dict[str, str] = {}
    for line in lines[1:]:
        if line.strip() == "---":
            break
        if ":" in line:
            key, value = line.split(":", 1)
            out[key.strip()] = re.sub(r"\s+#.*$", "", value).strip().strip("\"'")
    return out


def cellules(line: str) -> list[str]:
    return [c.strip() for c in line.strip().strip("|").split("|")]


def court(text: str, limit: int = 140) -> str:
    text = re.sub(r"\s+", " ", text).strip()
    return text if len(text) <= limit else text[: limit - 1].rstrip() + "…"


def lire_spec(path: Path) -> dict:
    text = RE_LIEN_ID.sub(r"\1", path.read_text(encoding="utf-8"))
    fm = frontmatter(text)
    spec: dict = {
        "id": fm.get("id", ""),
        "titre": fm.get("titre", ""),
        "statut": fm.get("statut", ""),
        "date": fm.get("date", ""),
        "fichier": rel(path),
        "adr": re.findall(r"ADR-[0-9]{4}", fm.get("adr", "")),
        "capacite": fm.get("capacite", ""),
        **{name: [] for name in FAMILLES.values()},
    }
    vus: set[str] = set()
    for line in text.splitlines():
        m = RE_TITRE.match(line)
        declarations = [(m.group(1), m.group(2).strip())] if m else []
        if not m:
            for ident in RE_BOLD.findall(line):
                if line.lstrip().startswith("|"):
                    cells = cellules(line)
                    pos = next((i for i, c in enumerate(cells) if ident in c), 0)
                    suite = cells[pos + 1 :] + [""] * 4
                    if ident.startswith("CS-"):      # Écran | Donnée | Règle
                        libelle = f"{suite[0]}, {suite[1]} : {suite[2]}"
                    elif ident.startswith("RN-"):    # Depuis | Événement | Condition | Vers
                        libelle = f"{suite[0]}, {suite[1]} → {suite[3]}"
                    else:
                        libelle = suite[0]
                else:
                    libelle = re.sub(r"^[\s:)(~*-]+", "", line.split(f"**{ident}**", 1)[1])
                declarations.append((ident, libelle))
        for ident, libelle in declarations:
            if ident in vus:
                continue
            vus.add(ident)
            famille = ident.split("-")[0]
            element: dict = {"id": ident, "libelle": court(libelle.replace("~~", ""))}
            if famille in TESTABLES:
                element["retire"] = "~~" in line
                element["tests"] = []
            if famille == "CA":
                element["exigences"] = sorted(set(RE_ENF.findall(line)))
            if famille == "RN" and line.lstrip().startswith("|"):
                cells = cellules(line)
                pos = next((i for i, c in enumerate(cells) if ident in c), 0)
                suite = cells[pos + 1 :] + [""] * 4
                element.update(depuis=suite[0], evenement=suite[1], condition=suite[2], vers=suite[3])
            spec[FAMILLES[famille]].append(element)
    sans_qualifies = RE_QUALIFIE.sub("", text)
    spec["references"] = sorted({f"{s} {i}" for s, i in RE_QUALIFIE.findall(text) if s != spec["id"]})
    spec["ecrans_cites"] = sorted(set(RE_ECRAN_GLOBAL.findall(text)))
    spec["_texte"] = sans_qualifies
    return spec


def lire_ecran(path: Path) -> dict:
    """Écran global : docs/ecrans/ECR-NNN-titre.md. Ses contrôles et règles de navigation lui sont propres."""
    text = RE_LIEN_ID.sub(r"\1", path.read_text(encoding="utf-8"))
    fm = frontmatter(text)
    ecran: dict = {"id": fm.get("id", ""), "titre": fm.get("titre", ""), "capacite": fm.get("capacite", ""),
                   "statut": fm.get("statut", ""), "fichier": rel(path), "controles": [], "navigation": [],
                   "specs": []}
    vus: set[str] = set()
    for line in text.splitlines():
        for ident in re.findall(r"\*\*((?:CS|RN)-[0-9]+)\*\*", line):
            if ident in vus or not line.lstrip().startswith("|"):
                continue
            vus.add(ident)
            cells = cellules(line)
            pos = next((i for i, c in enumerate(cells) if ident in c), 0)
            suite = [c.replace("~~", "") for c in cells[pos + 1 :]] + [""] * 4
            element: dict = {"id": ident, "retire": "~~" in line, "tests": []}
            if ident.startswith("CS-"):      # Donnée | Règle | Moment | Message
                element["libelle"] = court(f"{suite[0]} : {suite[1]}")
                ecran["controles"].append(element)
            else:                            # Événement | Condition | Vers
                element.update(libelle=court(f"{suite[0]} → {suite[2]}"), depuis=ecran["id"],
                               evenement=suite[0], condition=suite[1], vers=suite[2])
                ecran["navigation"].append(element)
    return ecran


def lire_capacite(path: Path) -> dict:
    text = RE_LIEN_ID.sub(r"\1", path.read_text(encoding="utf-8"))
    fm = frontmatter(text)
    services = []
    for line in text.splitlines():
        for ident in re.findall(r"\*\*(SRV-[0-9]+)\*\*", line):
            cells = cellules(line) if line.lstrip().startswith("|") else []
            pos = next((i for i, c in enumerate(cells) if ident in c), 0)
            services.append({"id": ident, "libelle": court(cells[pos + 1]) if pos + 1 < len(cells) else ""})
    return {"id": path.stem, "titre": fm.get("titre", path.stem), "domaine": fm.get("domaine", ""),
            "fichier": rel(path), "services": services, "specs": [], "ecrans": []}


def fichiers_capacites() -> list[Path]:
    if not CAPACITES.is_dir():
        return []
    return sorted(p for p in CAPACITES.glob("*.md") if p.name != "README.md" and not p.name.startswith("_"))


def fichiers_ecrans() -> list[Path]:
    return sorted(ECRANS.glob("ECR-[0-9]*.md")) if ECRANS.is_dir() else []


def lire_adr(path: Path) -> dict:
    text = path.read_text(encoding="utf-8")
    titre = next((line[2:].strip() for line in text.splitlines() if line.startswith("# ")), path.stem)
    titre = re.sub(r"^[0-9]{4}\s*[—–-]\s*", "", titre)

    def champ(nom: str) -> str:
        m = re.search(rf"^- {nom}\s*:\s*(.+)$", text, re.MULTILINE)
        return m.group(1).strip() if m else ""

    return {"id": f"ADR-{path.name[:4]}", "titre": titre, "statut": champ("Statut"), "date": champ("Date"),
            "fichier": rel(path), "specs": []}


def lire_vue(path: Path) -> dict:
    text = path.read_text(encoding="utf-8")
    titre = next((line[2:].strip() for line in text.splitlines() if line.startswith("# ")), path.stem)
    types = re.findall(r"^```mermaid\s*\n\s*([A-Za-z]+(?:-v2)?)", text, re.MULTILINE)
    return {"fichier": rel(path), "titre": titre, "diagrammes": types}


def fichiers_du_projet() -> list[Path]:
    """Fichiers suivis ou non ignorés par Git ; à défaut de dépôt, parcours du dossier."""
    try:
        out = subprocess.run(["git", "ls-files", "-co", "--exclude-standard", "-z"], cwd=ROOT,
                             capture_output=True, check=True).stdout.decode("utf-8", "replace")
        paths = [ROOT / p for p in out.split("\0") if p]
    except (OSError, subprocess.CalledProcessError):
        paths = [p for p in ROOT.rglob("*") if p.is_file()]
    keep = []
    for p in paths:
        parts = p.relative_to(ROOT).parts
        if parts and parts[0] in EXCLUS or any(part in EXCLUS for part in parts[:-1]):
            continue
        if parts == ("scripts", "synthese.py"):
            continue
        keep.append(p)
    return sorted(keep)


def citations() -> dict[str, list[str]]:
    """« SPEC-0002 CA-1 » → fichiers qui le citent, hors documentation et cadre."""
    found: dict[str, set[str]] = {}
    for path in fichiers_du_projet():
        try:
            if not path.is_file() or path.stat().st_size > TAILLE_MAX:
                continue
            text = path.read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError):
            continue
        for spec, ident in RE_CITATION.findall(text):
            found.setdefault(f"{spec} {ident}", set()).add(rel(path))
    return {k: sorted(v) for k, v in found.items()}


def exigences() -> dict | None:
    if not MATRICE.exists():
        return None
    counts: dict[str, int] = {}
    for m in re.finditer(r"^\s+decision:\s*(\S+)", MATRICE.read_text(encoding="utf-8"), re.MULTILINE):
        counts[m.group(1)] = counts.get(m.group(1), 0) + 1
    return {"fichier": rel(MATRICE), "decisions": dict(sorted(counts.items()))}


def construire() -> dict:
    specs = [lire_spec(p) for p in sorted(SPECS.glob("[0-9][0-9][0-9][0-9]-*.md"))] if SPECS.is_dir() else []
    adrs = [lire_adr(p) for p in sorted(DECISIONS.glob("[0-9][0-9][0-9][0-9]-*.md"))] if DECISIONS.is_dir() else []
    ecrans = [lire_ecran(p) for p in fichiers_ecrans()]
    capacites = [lire_capacite(p) for p in fichiers_capacites()]
    cites = citations()
    par_adr = {a["id"]: a for a in adrs}
    par_ecran = {e["id"]: e for e in ecrans}
    par_capacite = {c["id"]: c for c in capacites}
    for ecran in ecrans:
        for element in ecran["controles"] + ecran["navigation"]:
            element["tests"] = cites.get(f"{ecran['id']} {element['id']}", [])
        actifs = [e for e in ecran["controles"] + ecran["navigation"] if not e["retire"]]
        ecran["couverture"] = {"testes": sum(1 for e in actifs if e["tests"]), "total": len(actifs)}
        if ecran["capacite"] in par_capacite:
            par_capacite[ecran["capacite"]]["ecrans"].append(ecran["id"])
    for spec in specs:
        spec["ecrans_cites"] = [e for e in spec["ecrans_cites"] if e in par_ecran]
        for e in spec["ecrans_cites"]:
            par_ecran[e]["specs"].append(spec["id"])
        if spec["capacite"] in par_capacite:
            par_capacite[spec["capacite"]]["specs"].append(spec["id"])
        for famille in TESTABLES:
            for element in spec[FAMILLES[famille]]:
                element["tests"] = cites.get(f"{spec['id']} {element['id']}", [])
        for adr in spec["adr"]:
            if adr in par_adr:
                par_adr[adr]["specs"].append(spec["id"])
        actifs = [e for f in TESTABLES for e in spec[FAMILLES[f]] if not e["retire"]]
        spec["couverture"] = {"testes": sum(1 for e in actifs if e["tests"]), "total": len(actifs)}
        del spec["_texte"]
    vues = [lire_vue(p) for p in sorted(ARCHI.glob("*.md"))] if ARCHI.is_dir() else []
    return {
        "version": INDEX_VERSION,
        "capacites": capacites,
        "ecrans": ecrans,
        "specs": specs,
        "adr": adrs,
        "architecture": vues,
        "securite": {"menaces": rel(MENACES)} if MENACES.exists() else None,
        "exigences": exigences(),
    }


# --- Synthèse markdown -------------------------------------------------------------------------------------------

def lien(texte: str, fichier: str) -> str:
    return f"[{texte}]({Path(fichier).relative_to('docs').as_posix()})"


def tableau(entetes: list[str], lignes: list[list[str]]) -> list[str]:
    def ligne(cells: list[str]) -> str:
        return "| " + " | ".join(c.replace("|", "/").replace("\n", " ") for c in cells) + " |"

    return [ligne(entetes), "|" + "---|" * len(entetes), *map(ligne, lignes), ""]


def graphe_navigation(spec: dict) -> list[str]:
    """Diagramme Mermaid des règles de navigation d'une spec ; vide si aucune arête n'est exploitable."""
    noeuds: dict[str, str] = {}
    titres = {e["id"]: e["libelle"] for e in spec["ecrans"]}

    def noeud(cellule: str) -> str | None:
        m = re.search(r"(SPEC-[0-9]{4} )?(ECR-[0-9]+)", cellule)
        if m:
            cle = (m.group(1) or "") + m.group(2)
            etiquette = cle if m.group(1) else f"{cle} — {titres.get(cle, '')}".rstrip(" —")
        else:
            cle = etiquette = court(cellule, 40)
            if not cle or cle in {"—", "-"}:
                return None
        ident = "n" + re.sub(r"[^A-Za-z0-9]", "_", cle)
        noeuds[ident] = etiquette.replace('"', "'").replace("`", "")
        return ident

    aretes = []
    for regle in spec["navigation"]:
        if regle.get("retire") or "depuis" not in regle:
            continue
        a, b = noeud(regle["depuis"]), noeud(regle["vers"])
        if a and b:
            etiquette = court(f"{regle['id']} : {regle['evenement']}", 50).replace('"', "'").replace("`", "")
            aretes.append(f'  {a} -->|"{etiquette}"| {b}')
    if not aretes:
        return []
    return ["```mermaid", "flowchart LR", *[f'  {k}["{v}"]' for k, v in noeuds.items()], *aretes, "```", ""]


def graphe_ecrans(ecrans: list[dict], titres: dict[str, str]) -> list[str]:
    """Diagramme Mermaid de la navigation entre écrans globaux, d'après leurs règles de navigation."""
    noeuds: dict[str, str] = {}

    def noeud(cle: str) -> str:
        ident = "n" + re.sub(r"[^A-Za-z0-9]", "_", cle)
        etiquette = f"{cle} — {titres[cle]}" if cle in titres else cle
        noeuds[ident] = etiquette.replace('"', "'").replace("`", "")
        return ident

    aretes = []
    for ecran in ecrans:
        for regle in ecran["navigation"]:
            if regle["retire"]:
                continue
            destinations = RE_ECRAN_GLOBAL.findall(regle["vers"]) or [court(regle["vers"], 40)]
            for dest in dict.fromkeys(destinations):
                if not dest or dest in {"—", "-"}:
                    continue
                etiquette = court(f"{regle['id']} : {regle['evenement']}", 50).replace('"', "'").replace("`", "")
                aretes.append(f'  {noeud(ecran["id"])} -->|"{etiquette}"| {noeud(dest)}')
    if not aretes:
        return []
    return ["```mermaid", "flowchart LR", *[f'  {k}["{v}"]' for k, v in noeuds.items()], *aretes, "```", ""]


def rendre(index: dict) -> str:
    specs, adrs, ecrans, capacites = index["specs"], index["adr"], index["ecrans"], index["capacites"]
    titres_cap = {c["id"]: c["titre"] for c in capacites}
    fichiers_cap = {c["id"]: c["fichier"] for c in capacites}
    titres_ecr = {e["id"]: e["titre"] for e in ecrans}
    fichiers_ecr = {e["id"]: e["fichier"] for e in ecrans}

    def cap(ident: str) -> str:
        return lien(titres_cap[ident], fichiers_cap[ident]) if ident in titres_cap else (ident or "—")

    def ratio(elements: list[dict]) -> str:
        return f"{sum(e['couverture']['testes'] for e in elements)}/{sum(e['couverture']['total'] for e in elements)}"

    out = ["# Synthèse de la documentation", "", GENERATED, "",
           ("Vue d'ensemble tirée des fichiers de `docs/` et des citations (`SPEC-NNNN CA-n`, `ECR-NNN CS-n`) "
            "dans le code. Pour la mettre à jour : `mise run docs:sync`."), ""]

    if capacites:
        out += ["## Capacités", ""]
        lignes = []
        for c in capacites:
            c_specs = [x for x in specs if x["capacite"] == c["id"]]
            c_ecrans = [x for x in ecrans if x["capacite"] == c["id"]]
            lignes.append([lien(c["titre"], c["fichier"]), c["domaine"] or "—", str(len(c_specs)),
                           str(len(c_ecrans)), str(len(c["services"])), ratio(c_specs + c_ecrans)])
        out += tableau(["Capacité", "Domaine", "Specs", "Écrans", "Services", "Testés"], lignes)

    out += ["## Spécifications", ""]
    if specs:
        par_statut: dict[str, int] = {}
        for x in specs:
            par_statut[x["statut"]] = par_statut.get(x["statut"], 0) + 1
        out += [", ".join(f"{n} {st}" for st, n in sorted(par_statut.items())) + ".", ""]
        ordre = sorted(specs, key=lambda x: (x["capacite"] not in titres_cap, x["capacite"], x["id"])) if capacites else specs
        entetes = ["Spec", "Titre", "Statut", "ADR", "Critères", "Écrans", "Testés"]
        lignes = [[lien(x["id"], x["fichier"]), x["titre"], x["statut"], ", ".join(x["adr"]) or "—",
                   str(len([c for c in x["criteres"] if not c["retire"]])),
                   ", ".join(lien(e, fichiers_ecr[e]) for e in x["ecrans_cites"])
                   or (", ".join(e["id"] for e in x["ecrans"]) + " (dans la spec)" if x["ecrans"] else "—"),
                   f"{x['couverture']['testes']}/{x['couverture']['total']}"] for x in ordre]
        if capacites:
            entetes.insert(0, "Capacité")
            lignes = [[cap(x["capacite"]), *ligne] for x, ligne in zip(ordre, lignes)]
        out += tableau(entetes, lignes)
    else:
        out += ["Aucune spécification.", ""]

    if ecrans:
        out += ["## Écrans", ""]
        ordre_e = sorted(ecrans, key=lambda x: (x["capacite"] not in titres_cap, x["capacite"], x["id"])) if capacites else ecrans
        entetes = ["Écran", "Titre", "Statut", "Contrôles", "Navigation", "Testés", "Specs"]
        lignes = [[lien(x["id"], x["fichier"]), x["titre"], x["statut"],
                   str(len([c for c in x["controles"] if not c["retire"]])),
                   str(len([c for c in x["navigation"] if not c["retire"]])),
                   f"{x['couverture']['testes']}/{x['couverture']['total']}", ", ".join(x["specs"]) or "—"]
                  for x in ordre_e]
        if capacites:
            entetes.insert(0, "Capacité")
            lignes = [[cap(x["capacite"]), *ligne] for x, ligne in zip(ordre_e, lignes)]
        out += tableau(entetes, lignes)
        actifs = [x for x in ecrans if x["statut"] != "retiré"]
        groupes = [(c["titre"], [x for x in actifs if x["capacite"] == c["id"]]) for c in capacites]
        groupes.append(("Sans capacité" if capacites else "", [x for x in actifs if x["capacite"] not in titres_cap]))
        for titre, groupe in groupes:
            graphe = graphe_ecrans(groupe, titres_ecr)
            if graphe:
                out += [f"### Navigation — {titre}" if titre else "### Navigation", "", *graphe]

    manques = [(lien(x["id"], x["fichier"]), x["statut"], e) for x in specs if x["statut"] in ("validée", "implémentée")
               for f in TESTABLES for e in x[FAMILLES[f]] if not e["retire"] and not e["tests"]]
    manques += [(lien(x["id"], x["fichier"]), x["statut"], e) for x in ecrans if x["statut"] != "retiré"
                for e in x["controles"] + x["navigation"] if not e["retire"] and not e["tests"]]
    out += ["## Éléments sans test", "",
            ("Critères d'acceptation des specs validées ou implémentées, contrôles de surface et règles de navigation "
             "des écrans, qu'aucun fichier du projet ne cite (`SPEC-NNNN CA-n`, `ECR-NNN CS-n`)."), ""]
    if manques:
        out += tableau(["Document", "Statut", "Élément", "Libellé"],
                       [[doc, statut, e["id"], e["libelle"]] for doc, statut, e in manques])
    else:
        out += ["Aucun.", ""]

    avec_ecrans = [x for x in specs if x["ecrans"]]
    if avec_ecrans:
        out += ["## Écrans décrits dans les specs", "",
                "Ancienne forme : `mise run docs:migrate` les déplace dans `docs/ecrans/`.", ""]
        for x in avec_ecrans:
            out += [f"### {x['id']} — {x['titre']}", ""]
            out += tableau(["Écran", "Nom"], [[e["id"], e["libelle"]] for e in x["ecrans"]])
            out += graphe_navigation(x)
            if x["references"]:
                out += ["Éléments d'autres specs cités : " + ", ".join(x["references"]) + ".", ""]

    out += ["## Décisions d'architecture", ""]
    if adrs:
        out += tableau(["ADR", "Titre", "Statut", "Date", "Specs liées"],
                       [[lien(a["id"], a["fichier"]), a["titre"], a["statut"], a["date"],
                         ", ".join(a["specs"]) or "—"] for a in adrs])
    else:
        out += ["Aucun ADR.", ""]

    if index["architecture"]:
        out += ["## Vues d'architecture", ""]
        out += tableau(["Vue", "Diagrammes"],
                       [[lien(v["titre"], v["fichier"]), ", ".join(v["diagrammes"]) or "—"]
                        for v in index["architecture"]])
    if index["securite"]:
        out += ["## Sécurité", "", f"Modèle de menaces : {lien('menaces.md', index['securite']['menaces'])}.", ""]
    if index["exigences"]:
        d = index["exigences"]["decisions"]
        out += ["## Exigences non fonctionnelles", "",
                ", ".join(f"{n} {k}" for k, n in d.items()) + f" ({lien('matrice', index['exigences']['fichier'])}).", ""]
    return "\n".join(out).rstrip() + "\n"


# --- Liens entre documents ---------------------------------------------------------------------------------------

def documents_liables() -> list[Path]:
    """Documents écrits par le projet. Les gabarits, conventions et fichiers générés ne sont pas touchés."""
    docs = ROOT / "docs"
    found = [*SPECS.glob("[0-9][0-9][0-9][0-9]-*.md"), *DECISIONS.glob("[0-9][0-9][0-9][0-9]-*.md"),
             *fichiers_ecrans(), *fichiers_capacites(), *ARCHI.glob("*.md"), *(docs / "securite").glob("*.md")]
    return sorted(p for p in found if p.is_file())


def cibles() -> dict[str, Path]:
    out: dict[str, Path] = {}
    for prefixe, dossier in (("SPEC", SPECS), ("ADR", DECISIONS)):
        for p in sorted(dossier.glob("[0-9][0-9][0-9][0-9]-*.md")):
            out.setdefault(f"{prefixe}-{p.name[:4]}", p)
    for p in fichiers_ecrans():
        m = re.match(r"ECR-[0-9]{3,}", p.name)
        if m:
            out.setdefault(m.group(0), p)
    return out


def lier(path: Path, table: dict[str, Path]) -> tuple[str, int]:
    """Texte de `path` où chaque identifiant nu désignant un autre document existant devient un lien relatif."""
    soi = next((k for k, v in table.items() if v == path), None)
    count = 0

    def remplace(m: re.Match) -> str:
        nonlocal count
        ident = m.group(2)
        if not ident or ident == soi or ident not in table:
            return m.group(0)
        count += 1
        return f"[{ident}]({Path(os.path.relpath(table[ident], path.parent)).as_posix()})"

    out, en_tete, bloc = [], False, None
    for i, line in enumerate(path.read_text(encoding="utf-8").split("\n")):
        nu = line.strip()
        if i == 0 and nu == "---":
            en_tete = True
        elif en_tete:
            en_tete = nu != "---"
        elif bloc:
            bloc = None if nu.startswith(bloc) else bloc
        elif nu.startswith(("```", "~~~")):
            bloc = nu[:3]
        else:
            line = RE_A_LIER.sub(remplace, line)
        out.append(line)
    return "\n".join(out), count


def cmd_links(silencieux: bool = False) -> int:
    table = cibles()
    total = fichiers = 0
    for path in documents_liables():
        texte, n = lier(path, table)
        if n:
            path.write_text(texte, encoding="utf-8")
            total += n
            fichiers += 1
            if not silencieux:
                print(f"  {rel(path)} : {n} lien(s)")
    print(f"docs : {total} identifiant(s) transformé(s) en lien dans {fichiers} fichier(s).")
    if total and SYNTHESE.exists() and est_genere(SYNTHESE):
        SYNTHESE.write_text(rendre(construire()), encoding="utf-8")
    return 0


# --- Migration vers le format 2.0 ---------------------------------------------------------------------------------
# Format 1.x : les écrans sont déclarés dans la spec qui les crée (« ### ECR-1 »), avec ses contrôles de surface
# et ses règles de navigation ; on les cite « SPEC-0004 ECR-1 », « SPEC-0004 CS-2 ».
# Format 2.0 : un fichier par écran dans docs/ecrans/, identifiant global ; on cite « ECR-012 », « ECR-012 CS-2 ».

RE_SECTION = re.compile(r"^## +(.+?)\s*$")
RE_ECRAN_LOCAL = re.compile(r"^###\s+(ECR-[0-9]+)\b\s*[—–:-]?\s*(.*)$")
RE_PAIRE_LIEE = re.compile(r"\[(SPEC-[0-9]{4})\]\([^)]*\) ((?:ECR|CS|RN)-[0-9]+)")
RE_PAIRE = re.compile(r"(SPEC-[0-9]{4}) ((?:ECR|CS|RN)-[0-9]+)")
RE_JETON = re.compile(rf"((?:SPEC-[0-9]{{4}}|ECR-[0-9]{{3,}}) {ID})|(?<![\w-])({ID})(?![\w-])")


def kebab(titre: str, limite: int = 48) -> str:
    brut = unicodedata.normalize("NFKD", titre).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", brut).strip("-")[:limite].strip("-") or "ecran"


def decouper(text: str) -> tuple[list[str], list[tuple[str, list[str]]]]:
    """Frontmatter et préambule d'une part, sections « ## » (titre, lignes) d'autre part. Hors blocs de code."""
    entete: list[str] = []
    sections: list[tuple[str, list[str]]] = []
    bloc = None
    for line in text.split("\n"):
        nu = line.strip()
        if bloc:
            bloc = None if nu.startswith(bloc) else bloc
        elif nu.startswith(("```", "~~~")):
            bloc = nu[:3]
        else:
            m = RE_SECTION.match(line)
            if m:
                sections.append((m.group(1), []))
                continue
        (sections[-1][1] if sections else entete).append(line)
    return entete, sections


def lignes_declarees(lines: list[str], famille: str) -> tuple[list[tuple[str, str, list[str]]], list[str]]:
    """Lignes de tableau déclarant « **CS-n** » ou « **RN-n** » : (identifiant, cellule écran, autres cellules).
    Le reste de la section, hors en-tête de tableau, est rendu à part pour ne rien perdre."""
    rows, restes = [], []
    for line in lines:
        m = re.search(rf"\*\*({famille}-[0-9]+)\*\*", line)
        if m and line.lstrip().startswith("|"):
            cells = cellules(line)
            pos = next(i for i, c in enumerate(cells) if m.group(1) in c)
            rows.append((m.group(1), cells[pos + 1] if pos + 1 < len(cells) else "",
                         cells[: pos + 1] + cells[pos + 2 :]))
        elif line.strip() and not line.lstrip().startswith("|"):
            restes.append(line)
    return rows, restes


def plan_migration() -> dict:
    """Lit les specs au format 1.x et attribue un identifiant global à chacun de leurs écrans."""
    prochain = max([int(re.match(r"ECR-([0-9]+)", f.name).group(1)) for f in fichiers_ecrans()] or [0]) + 1
    plan: dict = {"specs": [], "ecrans": {}, "elements": {}}
    for path in sorted(SPECS.glob("[0-9][0-9][0-9][0-9]-*.md")):
        text = path.read_text(encoding="utf-8")
        entete, sections = decouper(text)
        sid = frontmatter(text).get("id", "")
        blocs: list[dict] = []
        preambule: list[str] = []
        for titre, lines in sections:
            if not titre.startswith("Écrans"):
                continue
            for line in lines:
                m = RE_ECRAN_LOCAL.match(line)
                if m:
                    blocs.append({"local": m.group(1), "titre": m.group(2).strip() or m.group(1), "corps": []})
                elif blocs:
                    blocs[-1]["corps"].append(line)
                else:
                    preambule.append(line)
        if not blocs or not sid:
            continue
        for bloc in blocs:
            bloc["id"] = f"ECR-{prochain:03d}"
            bloc["fichier"] = ECRANS / f"{bloc['id']}-{kebab(bloc['titre'])}.md"
            bloc["CS"], bloc["RN"] = [], []
            prochain += 1
            plan["ecrans"][(sid, bloc["local"])] = bloc
        restes: list[str] = []
        locaux = {b["local"]: b for b in blocs}
        for titre, lines in sections:
            famille = "CS" if titre.startswith("Contrôles de surface") else "RN" if titre.startswith("Règles de navigation") else None
            if not famille:
                continue
            rows, reste = lignes_declarees(lines, famille)
            restes += reste
            for ident, cellule, autres in rows:
                m = re.search(r"ECR-[0-9]+", cellule)
                bloc = locaux.get(m.group(0) if m else "", blocs[0])
                bloc[famille].append([rebaser_liens(c, path.parent, ECRANS) for c in autres])
                plan["elements"][(sid, ident)] = bloc["id"]
        plan["specs"].append({"id": sid, "path": path, "entete": entete, "sections": sections, "blocs": blocs,
                              "preambule": preambule, "restes": restes,
                              "capacite": frontmatter(text).get("capacite", "")})
    return plan


def hors_code(text: str, fn) -> str:
    """Applique `fn` à chaque ligne, sauf dans les blocs de code."""
    out, bloc = [], None
    for line in text.split("\n"):
        nu = line.strip()
        if bloc:
            bloc = None if nu.startswith(bloc) else bloc
        elif nu.startswith(("```", "~~~")):
            bloc = nu[:3]
        else:
            line = fn(line)
        out.append(line)
    return "\n".join(out)


def rebaser_liens(text: str, origine: Path, destination: Path) -> str:
    """Liens relatifs d'un texte déplacé du dossier `origine` au dossier `destination`."""
    def lien_rebase(m: re.Match) -> str:
        cible, _, ancre = m.group(1).partition("#")
        if not cible or re.match(r"[a-zA-Z][a-zA-Z0-9+.-]*:|/", cible):
            return m.group(0)
        nouveau = Path(os.path.relpath(os.path.normpath(origine / cible), destination)).as_posix()
        return f"]({nouveau}{'#' + ancre if ancre else ''})"

    return hors_code(text, lambda line: re.sub(r"\]\(([^)\s]+)\)", lien_rebase, line))


def reecrire(text: str, plan: dict, spec: str | None = None, ecran: str | None = None) -> str:
    """Remplace les références au format 1.x. `spec` : le texte vient de cette spec (références locales à
    résoudre) ; `ecran` : il est déplacé dans le fichier de cet écran."""
    def paire(m: re.Match) -> str:
        cle = (m.group(1), m.group(2))
        if cle in plan["ecrans"]:
            return plan["ecrans"][cle]["id"]
        if cle in plan["elements"]:
            return f"{plan['elements'][cle]} {m.group(2)}"
        return m.group(0)

    text = RE_PAIRE_LIEE.sub(lambda m: paire(m) if (m.group(1), m.group(2)) in plan["ecrans"]
                             or (m.group(1), m.group(2)) in plan["elements"] else m.group(0), text)
    text = RE_PAIRE.sub(paire, text)
    if not spec:
        return text
    # Les liens vers un document redeviennent des identifiants nus : « [SPEC-0006](…) SRV-1 » doit rester
    # reconnu comme une référence déjà qualifiée. `docs:links` les rétablit en fin de migration.
    text = hors_code(text, lambda line: RE_LIEN_ID.sub(r"\1", line))

    def jeton(m: re.Match) -> str:
        ident = m.group(2)
        if not ident:
            return m.group(0)
        famille = ident.split("-")[0]
        if famille == "ECR":
            cible = plan["ecrans"].get((spec, ident))
            return cible["id"] if cible else ident
        if famille in ("CS", "RN"):
            cible = plan["elements"].get((spec, ident))
            return ident if not cible or cible == ecran else f"{cible} {ident}"
        return f"{spec} {ident}" if ecran else ident

    return hors_code(text, lambda line: RE_JETON.sub(jeton, line))


def fiche_ecran(spec: dict, bloc: dict, plan: dict) -> str:
    def table(entetes: list[str], rows: list[list[str]]) -> list[str]:
        return ["| " + " | ".join(entetes) + " |", "|" + "---|" * len(entetes),
                *["| " + " | ".join(r) + " |" for r in rows], ""]

    corps = rebaser_liens("\n".join(bloc["corps"]).strip("\n"), spec["path"].parent, ECRANS)
    out = ["---", f"id: {bloc['id']}", f"titre: {bloc['titre']}", f"capacite: {spec['capacite']}".rstrip(),
           "statut: actif", "---", "", corps, ""]
    if bloc["CS"]:
        out += ["## Contrôles de surface", "", *table(["Id", "Donnée", "Règle", "Moment", "Message"], bloc["CS"])]
    if bloc["RN"]:
        out += ["## Règles de navigation", "", *table(["Id", "Événement", "Condition", "Vers"], bloc["RN"])]
    out += ["## Historique", "", *table(["Spec", "Changement"],
                                        [[f"{spec['id']}", "Création (repris de la spec, passage au format 2.0)"]])]
    entete, corps = out[:6], out[6:]
    return "\n".join(entete) + "\n" + reecrire("\n".join(corps), plan, spec["id"], bloc["id"]).rstrip() + "\n"


def spec_migree(spec: dict, plan: dict) -> str:
    out = list(spec["entete"])
    for titre, lines in spec["sections"]:
        if titre.startswith(("Contrôles de surface", "Règles de navigation")):
            continue
        out.append(f"## {titre}")
        if not titre.startswith("Écrans"):
            out += lines
            continue
        garde = [line for line in spec["preambule"] if line.strip() and not line.startswith("Pour une fonctionnalité avec")]
        out += [*garde, *([""] if garde else []),
                "Décrits dans `docs/ecrans/` : données, contrôles de surface et règles de navigation.", "",
                "| Écran | Changement |", "|---|---|"]
        for bloc in spec["blocs"]:
            chemin = Path(os.path.relpath(bloc["fichier"], spec["path"].parent)).as_posix()
            out.append(f"| [{bloc['id']}]({chemin}) — {bloc['titre']} | créé |")
        out += ["", *spec["restes"], *([""] if spec["restes"] else [])]
    n = len(spec["entete"])
    corps = reecrire("\n".join(out[n:]), plan, spec["id"])
    return "\n".join(spec["entete"]) + "\n" + corps.rstrip("\n") + "\n"


def cmd_migrate(apercu: bool) -> int:
    plan = plan_migration()
    if not plan["specs"]:
        print("docs : aucun écran décrit dans une spec ; rien à migrer.")
        return 0
    print("docs : écrans à sortir des specs")
    for spec in plan["specs"]:
        for bloc in spec["blocs"]:
            print(f"  {spec['id']} {bloc['local']} → {bloc['id']}  {rel(bloc['fichier'])}"
                  f"  ({len(bloc['CS'])} contrôle(s), {len(bloc['RN'])} règle(s) de navigation)")
    if apercu:
        print("docs : aperçu seulement, rien n'a été écrit.")
        return 0
    lies = any(RE_LIEN_ID.search(p.read_text(encoding="utf-8")) for p in documents_liables())
    ECRANS.mkdir(parents=True, exist_ok=True)
    migrees = {spec["path"] for spec in plan["specs"]}
    for spec in plan["specs"]:
        for bloc in spec["blocs"]:
            bloc["fichier"].write_text(fiche_ecran(spec, bloc, plan), encoding="utf-8")
        spec["path"].write_text(spec_migree(spec, plan), encoding="utf-8")
    autres = 0
    for path in [p for p in documents_liables() if p not in migrees and p.parent != ECRANS] + fichiers_du_projet():
        try:
            if path.stat().st_size > TAILLE_MAX:
                continue
            avant = path.read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError):
            continue
        # Une spec sans écran garde ses références locales : seules les références qualifiées changent.
        apres = reecrire(avant, plan)
        if apres != avant:
            path.write_text(apres, encoding="utf-8")
            autres += 1
            print(f"  références mises à jour : {rel(path)}")
    print(f"docs : {len(plan['ecrans'])} écran(s) créé(s) dans {rel(ECRANS)}/, {len(migrees)} spec(s) réécrite(s), "
          f"{autres} autre(s) fichier(s) mis à jour.")
    if lies:
        cmd_links(silencieux=True)
    if SYNTHESE.exists() and est_genere(SYNTHESE):
        SYNTHESE.write_text(rendre(construire()), encoding="utf-8")
    print("docs : relis le diff (git diff), puis lance « mise run check ».")
    return 0


# --- Rattachement à une capacité ----------------------------------------------------------------------------------
# Commande lancée par l'utilisateur : elle écrit aussi dans les specs validées, que Claude ne peut plus modifier.

def cmd_rattacher(args: list[str]) -> int:
    if len(args) < 2:
        print("usage : mise run docs:rattacher <capacité> <SPEC-NNNN|ECR-NNN>…", file=sys.stderr)
        return 2
    capacite, idents = args[0], args[1:]
    if not (CAPACITES / f"{capacite}.md").is_file():
        connues = ", ".join(p.stem for p in fichiers_capacites()) or "aucune"
        print(f"docs : capacité « {capacite} » introuvable dans {rel(CAPACITES)}/ (existantes : {connues}).", file=sys.stderr)
        return 1
    table = cibles()
    inconnus = [i for i in idents if not re.fullmatch(r"SPEC-[0-9]{4}|ECR-[0-9]{3,}", i) or i not in table]
    if inconnus:
        print(f"docs : identifiant(s) inconnu(s) : {', '.join(inconnus)} (attendu : SPEC-NNNN ou ECR-NNN existant).", file=sys.stderr)
        return 1
    for ident in idents:
        path = table[ident]
        lines = path.read_text(encoding="utf-8").split("\n")
        if not lines or lines[0].strip() != "---":
            print(f"docs : {rel(path)} n'a pas de frontmatter.", file=sys.stderr)
            return 1
        fin = next(i for i, line in enumerate(lines[1:], 1) if line.strip() == "---")
        champ = next((i for i in range(1, fin) if lines[i].startswith("capacite:")), None)
        if champ is None:
            lines.insert(fin, f"capacite: {capacite}")
        else:
            lines[champ] = f"capacite: {capacite}"
        path.write_text("\n".join(lines), encoding="utf-8")
        print(f"  {ident} → {capacite}  ({rel(path)})")
    if SYNTHESE.exists() and est_genere(SYNTHESE):
        SYNTHESE.write_text(rendre(construire()), encoding="utf-8")
    return 0


# --- Commandes ---------------------------------------------------------------------------------------------------

def est_genere(path: Path) -> bool:
    return GENERATED in path.read_text(encoding="utf-8").splitlines()[:5]


def cmd_index() -> int:
    json.dump(construire(), sys.stdout, ensure_ascii=False, indent=2)
    sys.stdout.write("\n")
    return 0


def cmd_sync() -> int:
    if SYNTHESE.exists() and not est_genere(SYNTHESE):
        print(f"docs : {rel(SYNTHESE)} existe et n'a pas été généré par cette commande ; "
              "renomme-le ou supprime-le.", file=sys.stderr)
        return 1
    SYNTHESE.parent.mkdir(parents=True, exist_ok=True)
    SYNTHESE.write_text(rendre(construire()), encoding="utf-8")
    print(f"docs : {rel(SYNTHESE)} généré.")
    return 0


def cmd_check() -> int:
    if not SYNTHESE.exists() or not est_genere(SYNTHESE):
        print("docs : synthèse non générée (mise run docs:sync pour l'activer) ; rien à contrôler.")
        return 0
    index = construire()
    if SYNTHESE.read_text(encoding="utf-8") != rendre(index):
        print(f"docs : {rel(SYNTHESE)} n'est pas à jour : lance « mise run docs:sync ».", file=sys.stderr)
        return 1
    manques = sum(s["couverture"]["total"] - s["couverture"]["testes"] for s in index["specs"]
                  if s["statut"] in ("validée", "implémentée"))
    suffixe = f" ; {manques} élément(s) sans test (voir la synthèse)" if manques else ""
    print(f"docs : synthèse à jour{suffixe}.")
    return 0


def main(argv: list[str]) -> int:
    commande = argv[0] if argv else "check"
    if commande == "index":
        return cmd_index()
    if commande == "sync":
        return cmd_sync()
    if commande == "check":
        return cmd_check()
    if commande == "links":
        return cmd_links()
    if commande == "rattacher":
        return cmd_rattacher(argv[1:])
    if commande == "migrate":
        return cmd_migrate(apercu="--apercu" in argv[1:])
    print(__doc__, file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
