"""Extrait le texte du volet Notes de COSO.pptx vers docs/analyse_precedente.md.

Lecture seule : le fichier .pptx n'est jamais modifie. Une section par slide
(## titre de la slide), texte des notes en dessous, dans l'ordre des diapos.
Les slides sans notes sont ignorees.
"""

import pathlib

from pptx import Presentation

ROOT = pathlib.Path(__file__).resolve().parent.parent
PPTX_PATH = ROOT / "COSO.pptx"
OUT_PATH = ROOT / "docs" / "analyse_precedente.md"


def slide_title(slide, index):
    """Titre de la slide (placeholder titre), sinon premier bloc de texte non vide."""
    if slide.shapes.title is not None and slide.shapes.title.text.strip():
        return slide.shapes.title.text.strip()
    for shape in slide.shapes:
        if shape.has_text_frame and shape.text_frame.text.strip():
            first_line = shape.text_frame.text.strip().splitlines()[0].strip()
            if first_line:
                return first_line
    return f"Diapositive {index}"


def notes_text(slide):
    if not slide.has_notes_slide:
        return None
    text = slide.notes_slide.notes_text_frame.text
    return text.strip("\n") if text and text.strip() else None


def main():
    prs = Presentation(str(PPTX_PATH))
    sections = []

    for i, slide in enumerate(prs.slides, start=1):
        text = notes_text(slide)
        if text is None:
            continue
        title = slide_title(slide, i)
        sections.append((i, title, text))

    lines = ["# Analyse précédente — notes extraites de COSO.pptx", ""]
    if not sections:
        lines.append("_Aucune diapositive ne contient de notes._")
    else:
        for i, title, text in sections:
            lines.append(f"## Diapositive {i} — {title}")
            lines.append("")
            lines.append(text)
            lines.append("")

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text("\n".join(lines).rstrip() + "\n", encoding="utf-8")

    nb_total = len(prs.slides)
    print(f"Slides totales : {nb_total}")
    print(f"Slides avec notes extraites : {len(sections)}")
    print(f"Ecrit : {OUT_PATH}")


if __name__ == "__main__":
    main()
