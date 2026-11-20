"""Garde-fous des aides de lecture du `.pptx` (`tests/fabriques_presentation.py`).

Un fichier fabriqué ici par python-pptx, de structure connue, est relu par les aides : les tests d'acceptation
de SPEC-0011 qui échouent sur le fichier produit par la commande ne peuvent pas échouer à cause d'une aide qui
lit mal un fichier python-pptx. Les objets de python-pptx sont manipulés comme `Any` : une partie de son API
n'est pas annotée (mypy strict refuse l'appel d'une fonction non annotée).
"""

import importlib
import io
from typing import Any

import pytest
from fabriques_presentation import (
    Pptx,
    ajouter_segments_apres,
    categories_pptx,
    dimensions_pptx,
    fixer_descr,
    inserer_avant,
    modifier_classeur,
    reecrire_zip,
    remplacer_motif,
    remplacer_texte,
    texte_integral,
    types_graphiques_pptx,
)
from pptx import Presentation
from pptx.enum.chart import XL_CHART_TYPE
from pptx.util import Inches


def _rvb(hexadecimal: str) -> Any:
    rgb: Any = importlib.import_module("pptx.dml.color").RGBColor
    return rgb.from_string(hexadecimal)


def _donnees(categories: list[str], series: dict[str, list[float]]) -> Any:
    fabrique: Any = importlib.import_module("pptx.chart.data").CategoryChartData
    donnees = fabrique()
    donnees.categories = categories
    for nom, valeurs in series.items():
        donnees.add_series(nom, valeurs)
    return donnees


def _fabriquer() -> bytes:
    """Deux diapositives : un titre et un chiffre clé ; un graphique en barres, un secteur, un tableau, une note."""
    presentation = Presentation()
    presentation.slide_width = Inches(13.333)
    presentation.slide_height = Inches(7.5)
    vierge: Any = presentation.slide_layouts[6]
    diapositives: Any = presentation.slides

    premiere: Any = diapositives.add_slide(vierge)
    titre: Any = premiere.shapes.add_textbox(
        Inches(0.5), Inches(0.2), Inches(12), Inches(1)
    )
    titre.text_frame.text = "Indicateurs Département d'Architecture"
    segment = titre.text_frame.paragraphs[0].runs[0]
    segment.font.color.rgb = _rvb("154389")
    segment.font.name = "Arial"
    chiffre: Any = premiere.shapes.add_textbox(
        Inches(0.5), Inches(3), Inches(3), Inches(1)
    )
    chiffre.text_frame.text = "16,5"
    chiffre.text_frame.add_paragraph().text = "Total JH (département)"
    etiquette: Any = premiere.shapes.add_textbox(
        Inches(5), Inches(3), Inches(3), Inches(0.5)
    )
    etiquette.text_frame.text = "Projets suivis"
    valeur: Any = premiere.shapes.add_textbox(
        Inches(5), Inches(3.6), Inches(3), Inches(0.5)
    )
    valeur.text_frame.text = "3"

    seconde: Any = diapositives.add_slide(vierge)
    entete: Any = seconde.shapes.add_textbox(
        Inches(0.5), Inches(0.2), Inches(12), Inches(1)
    )
    entete.text_frame.text = "Répartition des charges par CDV — Septembre 2026"
    barres: Any = seconde.shapes.add_chart(
        XL_CHART_TYPE.BAR_STACKED,
        Inches(0.5),
        Inches(1.5),
        Inches(6),
        Inches(4),
        _donnees(["CDV 1", "CDV 3"], {"JH interne": [4.0, 2.0], "JH AT": [1.0, 0.0]}),
    ).chart
    remplissage = barres.series[0].format.fill
    remplissage.solid()
    remplissage.fore_color.rgb = _rvb("006FB8")
    secteurs: Any = seconde.shapes.add_chart(
        XL_CHART_TYPE.PIE,
        Inches(7),
        Inches(1.5),
        Inches(5),
        Inches(4),
        _donnees(["Hors Socle", "PRARCH"], {"Projets": [2.0, 1.0]}),
    ).chart
    point = secteurs.plots[0].series[0].points[1].format.fill
    point.solid()
    point.fore_color.rgb = _rvb("FBAA00")
    tableau: Any = seconde.shapes.add_table(
        2, 4, Inches(0.5), Inches(6), Inches(8), Inches(1)
    ).table
    for colonne, texte in enumerate(["Objet de coût", "Consommé", "Budget", "Écart"]):
        tableau.cell(0, colonne).text = texte
    tableau.cell(1, 0).text = "Projets hors socle"
    fond = tableau.cell(1, 0).fill
    fond.solid()
    fond.fore_color.rgb = _rvb("056B7D")
    seconde.notes_slide.notes_text_frame.text = (
        "Constat sur Septembre 2026.\n\nÀ compléter (contexte métier) :"
    )

    tampon = io.BytesIO()
    presentation.save(tampon)
    return tampon.getvalue()


@pytest.fixture(scope="module")
def fabrique() -> bytes:
    return _fabriquer()


def test_lecture_des_diapositives_et_des_chiffres_cles(fabrique: bytes) -> None:
    pptx = Pptx(fabrique)
    assert dimensions_pptx(fabrique)[0] == 2
    premiere, seconde = pptx.diapositives
    assert premiere.titre == "Indicateurs Département d'Architecture"
    assert seconde.titre == "Répartition des charges par CDV — Septembre 2026"
    assert premiere.chiffre_cle("Total JH (département)") == "16,5"
    assert premiere.chiffre_cle("Projets suivis") == "3"
    assert premiere.notes == ""


def test_lecture_des_graphiques_tableaux_et_notes(fabrique: bytes) -> None:
    seconde = Pptx(fabrique).diapositive(2)
    barres = seconde.graphique_avec_serie("JH interne")
    assert barres.serie("JH interne").categories == ["CDV 1", "CDV 3"]
    assert barres.serie("JH interne").valeurs == [4.0, 2.0]
    assert barres.serie("JH interne").couleur == "006FB8"
    assert barres.classeur is not None and barres.classeur.endswith(".xlsx")
    (serie,) = seconde.graphique_avec_serie("Projets").series
    assert serie.couleur_point("PRARCH") == "FBAA00"
    (tableau,) = seconde.tableaux()
    assert [c.texte for c in tableau[0]] == [
        "Objet de coût",
        "Consommé",
        "Budget",
        "Écart",
    ]
    assert tableau[1][0].fond == "056B7D"
    assert seconde.paragraphes_notes() == [
        "Constat sur Septembre 2026.",
        "À compléter (contexte métier) :",
    ]
    assert types_graphiques_pptx(fabrique) == [[], ["BAR_STACKED", "PIE"]]
    assert categories_pptx(fabrique)[1] == [
        ["CDV 1", "CDV 3"],
        ["Hors Socle", "PRARCH"],
    ]


def test_injections_sur_un_fichier_python_pptx(fabrique: bytes) -> None:
    pptx = Pptx(fabrique)
    seconde = pptx.diapositive(2)
    notes = seconde.partie_notes()
    assert notes is not None
    barres = seconde.graphique_avec_serie("JH interne")
    assert barres.classeur is not None

    altere = reecrire_zip(
        fabrique,
        {
            seconde.partie: fixer_descr("Texte de remplacement"),
            notes: ajouter_segments_apres("À compléter", [" Du", "pont"]),
            barres.partie: remplacer_texte(
                "<c:v>CDV 1</c:v>", "<c:v>Nom Injecte</c:v>"
            ),
            barres.classeur: modifier_classeur(
                remplacer_motif(r">CDV 1<", lambda _: ">Nom Classeur<")
            ),
            "docProps/core.xml": remplacer_motif(
                r"(<dc:title>|<dc:title/>)",
                lambda m: (
                    "<dc:title>Titre Injecte "
                    if m.group(1) == "<dc:title>"
                    else "<dc:title>Titre Injecte</dc:title>"
                ),
            ),
        },
    )
    relu = Pptx(altere).diapositive(2)
    assert "Du" in relu.notes and "pont" in relu.notes
    assert "Dupont" in relu.notes.replace(" ", "") or " Dupont" in relu.notes
    assert (
        "Nom Injecte"
        in relu.graphique_avec_serie("JH interne").serie("JH interne").categories
    )
    texte = texte_integral(altere)
    for attendu in ("Texte de remplacement", "Nom Classeur", "Titre Injecte"):
        assert attendu in texte, attendu

    titre = reecrire_zip(
        fabrique, {seconde.partie: inserer_avant("Répartition", "&#x44;upont ")}
    )
    assert Pptx(titre).diapositive(2).titre.startswith("Dupont Répartition")
