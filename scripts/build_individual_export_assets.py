"""Regenere site/js/individual-export-assets.js en embarquant, sous forme de
constantes JS (chaines JSON-echappees), tout ce dont un fichier "Indicateurs
individuels" autonome a besoin pour s'afficher SANS aucune dependance externe
(site/css/style.css, les librairies vendorisees Chart.js/chartjs-plugin-
datalabels, le renderer dedie site/js/individual-export-renderer.js, et le
gabarit HTML site/js/individual-export-template.html).

Necessaire car un fichier HTML genere par "Exporter mes indicateurs
individuels" (Vue Collaborateur, site nominatif) est transmis HORS du dossier
site/ : il ne peut pas charger ces fichiers via <script src="..."> / <link
rel="stylesheet"> une fois isole. Ce script les embarque donc UNE FOIS ici ;
le generateur cote site (site/js/app.js) reinjecte ensuite ces chaines telles
quelles dans chaque fichier individuel genere.

Le gabarit HTML (`template`) est le meme fichier source que celui lu
DIRECTEMENT par scripts/export_data.py pour la generation automatique cote
Python (voir "Génération automatique (Export_individuel/)" dans CLAUDE.md) -
un seul gabarit, deux consommateurs (navigateur via ce fichier embarque,
script Python via une lecture directe), jamais deux textes de gabarit
maintenus separement.

A relancer uniquement si l'un des 5 fichiers sources ci-dessous change
(mise a jour de Chart.js, modification du CSS du site, du renderer
individuel, ou du gabarit HTML) - jamais a chaque export de donnees
(contrairement a scripts/export_data.py).

Usage:
    python scripts/build_individual_export_assets.py
"""
import json
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
SITE_DIR = ROOT / "site"
VENDOR_DIR = SITE_DIR / "js" / "vendor"

SOURCES = {
    "css": SITE_DIR / "css" / "style.css",
    "chartJs": VENDOR_DIR / "chart.umd.js",
    "datalabelsJs": VENDOR_DIR / "chartjs-plugin-datalabels.umd.js",
    "rendererJs": SITE_DIR / "js" / "individual-export-renderer.js",
    "template": SITE_DIR / "js" / "individual-export-template.html",
}
OUTPUT_FILE = SITE_DIR / "js" / "individual-export-assets.js"


def main():
    missing = [str(p) for p in SOURCES.values() if not p.exists()]
    if missing:
        raise SystemExit("ECHEC : fichier(s) source introuvable(s) :\n  " + "\n  ".join(missing))

    entries = {key: path.read_text(encoding="utf-8") for key, path in SOURCES.items()}

    lines = [
        "// Fichier genere automatiquement par scripts/build_individual_export_assets.py",
        "// - ne pas editer a la main. Embarque (CSS du site, Chart.js, "
        "chartjs-plugin-datalabels,",
        "// et le renderer individual-export-renderer.js) sous forme de "
        "constantes JS, pour que",
        '// "Exporter mes indicateurs individuels" (Vue Collaborateur, site '
        "nominatif) puisse",
        "// produire des fichiers HTML totalement autonomes (aucune "
        "dependance a site/ une fois",
        "// le fichier transmis hors du dossier du site). Charge UNIQUEMENT "
        "par le site",
        "// NOMINATIF (jamais la version publique - cette fonctionnalite "
        "est nominative).",
        "var INDIVIDUAL_EXPORT_ASSETS = {",
    ]
    for key, text in entries.items():
        lines.append(f"  {key}: {json.dumps(text)},")
    lines.append("};")
    lines.append("")

    OUTPUT_FILE.write_text("\n".join(lines), encoding="utf-8")
    print(f"Ecrit: {OUTPUT_FILE} ({OUTPUT_FILE.stat().st_size / 1024:.0f} Ko)")
    for key, path in SOURCES.items():
        print(f"  - {key} <- {path.relative_to(ROOT)} ({path.stat().st_size / 1024:.0f} Ko)")


if __name__ == "__main__":
    main()
