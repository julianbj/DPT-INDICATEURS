"""Aperçu textuel de la présentation du mois sur le jeu synthétique des tests (tâche `mise run presentation:apercu`).

Mesure (b) de la décision n° 19 de la revue de SPEC-0011 : relire le contenu produit sans ouvrir PowerPoint ni
lire de données réelles. Le jeu complet de `fabriques_presentation` (collaborateurs fictifs, 2026-05 et 2026-07
à 2026-09) est écrit dans un dossier temporaire du système, hors du dépôt, puis supprimé ; la présentation est
produite **en mémoire** par `presentation.preparer` (mêmes contrôles que la commande, scan anti-fuite compris)
et n'est jamais écrite. Sortie standard : pour chaque diapositive, les textes, les tableaux, les graphiques
(type, titre, catégories, séries) et les notes ; puis la liste des parties du paquet.

Usage : `uv run python tests/apercu_presentation.py [--mois AAAA-MM] [--cumul]`.
"""

import argparse
import io
import sys
import tempfile
import zipfile
from collections.abc import Iterator, Sequence
from pathlib import Path
from typing import TextIO

from fabriques import construire
from fabriques_presentation import HORLOGE_PPT, jeu_complet
from pptx import Presentation
from pptx.shapes.base import BaseShape
from pptx.shapes.graphfrm import GraphicFrame

from indicateurs import presentation
from indicateurs.modele import ErreurBloquante


def _lignes_texte(forme: BaseShape) -> Iterator[str]:
    if forme.has_text_frame:
        cadre = getattr(forme, "text_frame")  # noqa: B009 — `has_text_frame` garantit l'attribut
        for paragraphe in cadre.paragraphs:
            texte = "".join(segment.text for segment in paragraphe.runs).strip()
            if texte:
                yield texte


def _decrire_graphique(cadre: GraphicFrame) -> list[str]:
    graphique = cadre.chart
    titre = (
        graphique.chart_title.text_frame.text if graphique.has_title else "(sans titre)"
    )
    trace = graphique.plots[0]
    lignes = [
        f"  graphique : {graphique.chart_type} — {titre}",
        f"    catégories : {list(trace.categories)}",
    ]
    for serie in trace.series:
        lignes.append(f"    série « {serie.name} » : {list(serie.values)}")
    return lignes


def apercu(contenu: bytes) -> list[str]:
    """Lignes de l'aperçu d'un `.pptx` en mémoire."""
    document = Presentation(io.BytesIO(contenu))
    lignes: list[str] = []
    for numero, diapositive in enumerate(document.slides, start=1):
        lignes += ["", f"Diapositive {numero}"]
        for forme in diapositive.shapes:
            if isinstance(forme, GraphicFrame) and forme.has_chart:
                lignes += _decrire_graphique(forme)
            elif isinstance(forme, GraphicFrame) and forme.has_table:
                lignes.append("  tableau :")
                for rangee in forme.table.rows:
                    cellules = [cellule.text for cellule in rangee.cells]
                    lignes.append(f"    {' | '.join(cellules)}")
            else:
                lignes += [f"  {texte}" for texte in _lignes_texte(forme)]
        if diapositive.has_notes_slide:
            cadre = diapositive.notes_slide.notes_text_frame
            notes = [] if cadre is None else cadre.text.splitlines()
            lignes.append("  notes :")
            lignes += [f"    {ligne}" for ligne in notes if ligne.strip()]
    with zipfile.ZipFile(io.BytesIO(contenu)) as archive:
        noms = archive.namelist()
    lignes += ["", f"Parties du paquet ({len(noms)})"]
    lignes += [f"  {nom}" for nom in sorted(noms)]
    return lignes


def _avertir(message: str) -> None:
    sys.stderr.write(f"Avertissement : {message}\n")


def main(argv: Sequence[str] | None = None, sortie: TextIO = sys.stdout) -> int:
    analyseur = argparse.ArgumentParser(
        description="Aperçu textuel de la présentation sur le jeu synthétique des tests (rien n'est écrit)."
    )
    analyseur.add_argument(
        "--mois", default="2026-09", help="mois présenté (défaut : 2026-09)"
    )
    analyseur.add_argument("--cumul", action="store_true", help="cumul depuis janvier")
    arguments = analyseur.parse_args(argv)
    with tempfile.TemporaryDirectory(prefix="apercu_presentation_") as dossier:
        racine = Path(dossier)
        chemins = construire(jeu_complet(), racine / "sources")
        try:
            ecrit = presentation.preparer(
                chemins.racine,
                chemins.bascules,
                racine / "sortie",
                arguments.mois,
                arguments.cumul,
                HORLOGE_PPT,
                _avertir,
            )
        except ErreurBloquante as exc:
            sys.stderr.write(f"Erreur : {exc}\n")
            return 1
    entete = [
        f"Aperçu de {ecrit.chemin.name} (jeu synthétique, non écrit) : {len(ecrit.contenu)} octets"
    ]
    sortie.write("\n".join(entete + apercu(ecrit.contenu)) + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
