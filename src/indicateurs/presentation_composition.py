"""SRV-015 — Composer la présentation du mois : le `.pptx` complet en mémoire (SPEC-0011, sections 3, 4 et 6).

Cinq diapositives 16:9 aux graphiques natifs (python-pptx), sur la seule composition publique ; notes d'analyse
dans le volet Notes des diapositives 2 à 5 ; charte lue dans la feuille de style du site (`charte.py`) ; police
Arial ; aucune image.

Classeurs embarqués des graphiques (M-22, M-27) : écrits par XlsxWriter avec la conversion des chaînes en
formules, en liens hypertexte et en nombres désactivée, et des propriétés fixées par l'outil (ni auteur, ni
société, ni responsable ; date de création : l'horloge reçue).

Propriétés du document (M-27) : fixées par l'outil, jamais héritées du modèle de python-pptx ; les parties du
modèle hors liste d'autorisation (vignette `docProps/thumbnail.jpeg`, paramètres d'imprimante) sont retirées.

Textes : les caractères interdits en XML 1.0 (U+0000 à U+001F sauf tabulation, saut de ligne et retour
chariot ; U+FFFE, U+FFFF) sont retirés de tout texte écrit (`texte_xml`), comme `texteXml` dans le navigateur.
"""

import io
from collections.abc import Iterator, Sequence
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import cast

from pptx import Presentation
from pptx.chart.chart import Chart
from pptx.chart.data import CategoryChartData, ChartData
from pptx.chart.xlsx import CategoryWorkbookWriter
from pptx.dml.color import RGBColor
from pptx.enum.chart import XL_CHART_TYPE, XL_LABEL_POSITION, XL_LEGEND_POSITION
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.opc.constants import RELATIONSHIP_TYPE as RT
from pptx.shapes.graphfrm import GraphicFrame
from pptx.slide import Slide
from pptx.text.text import Font, TextFrame
from pptx.util import Emu, Inches, Length, Pt
from xlsxwriter import Workbook  # type: ignore[import-untyped]  # XlsxWriter n'a ni annotations ni stubs

from indicateurs.charte import Charte
from indicateurs.embarque import NON_CLASSE
from indicateurs.modele import Indicateurs, LigneBudget
from indicateurs.presentation_donnees import (
    ESPACE_INSECABLE,
    TIRET,
    ChiffresCdv,
    ChiffresObc,
    ChiffresProjets,
    Part,
    Periode,
    chiffres_activites,
    chiffres_cdv,
    chiffres_obc,
    chiffres_projets,
    chiffres_titre,
    de_la_periode,
    dominante,
    format_ecart_jh,
    format_entier,
    format_jh,
    format_part,
    jh,
    libelle_mois,
)
from indicateurs.presentation_notes import (
    note_activites,
    note_cdv,
    note_obc,
    note_projets,
)
from indicateurs.publique import LignePublique
from indicateurs.regles import HORS_SOCLE, PRARCH

TITRE = "Indicateurs Département d'Architecture"
POLICE = "Arial"
LARGEUR = Emu(12_192_000)  # 13,333 pouces
HAUTEUR = Emu(6_858_000)  # 7,5 pouces
NOMBRE_DIAPOSITIVES = 5
SANS_DONNEE = "Aucune donnée"
_MARGE = Inches(0.5)
_LARGEUR_UTILE = Emu(LARGEUR - 2 * _MARGE)
_DISPOSITION_VIERGE = 6
_Y_CHIFFRES = Inches(1.2)
_HAUTEUR_CHIFFRES = Inches(1.0)

OPTIONS_CLASSEUR = {
    "in_memory": True,
    # M-22 : un libellé `=…`, `{=…}`, `+1`, `-1`, `@A1` ou une URL reste une chaîne (CA-38, CA-42).
    "strings_to_formulas": False,
    "strings_to_urls": False,
    "strings_to_numbers": False,
}


@dataclass(frozen=True)
class Contenu:
    """Entrées de SRV-015 : la composition publique et les paramètres, jamais la table nominative (CA-17)."""

    periode: Periode
    lignes: Sequence[LignePublique]
    """Toutes les lignes de la table publique (mois publiés seulement)."""
    indicateurs: Indicateurs
    """Indicateurs publics (alertes au regard du dernier mois publié)."""
    budget: Sequence[LigneBudget]
    charte: Charte
    maintenant: datetime


# --- Classeurs embarqués des graphiques -------------------------------------------------------------


class _ClasseurSansFormule(CategoryWorkbookWriter):
    """Écrit le classeur d'un graphique sans formule, sans lien et avec des propriétés neutres."""

    def __init__(self, donnees: _DonneesGraphique) -> None:
        super().__init__(donnees)
        self._instant = donnees.instant

    @contextmanager
    def _open_worksheet(self, xlsx_file: io.BytesIO) -> Iterator[tuple[object, object]]:
        classeur = Workbook(xlsx_file, OPTIONS_CLASSEUR)
        # M-27 : ni auteur, ni société, ni responsable ; date de création : l'horloge reçue (UTC).
        classeur.set_properties(
            {
                "title": "",
                "subject": "",
                "author": "",
                "manager": "",
                "company": "",
                "category": "",
                "keywords": "",
                "comments": "",
                "status": "",
                "created": self._instant,
            }
        )
        feuille = classeur.add_worksheet()
        yield classeur, feuille
        classeur.close()


class _DonneesGraphique(CategoryChartData):
    """Données d'un graphique dont le classeur embarqué passe par `_ClasseurSansFormule`."""

    def __init__(self, instant: datetime, format_nombre: str) -> None:
        super().__init__(number_format=format_nombre)
        self.instant = instant

    @property
    def _workbook_writer(self) -> CategoryWorkbookWriter:
        return _ClasseurSansFormule(self)


# --- Textes -----------------------------------------------------------------------------------------

_INTERDITS_XML: dict[int, None] = dict.fromkeys(
    (*range(0x09), 0x0B, 0x0C, *range(0x0E, 0x20), 0xFFFE, 0xFFFF)
)
"""Caractères interdits en XML 1.0, retirés (lxml refuserait U+FFFE et U+FFFF ; python-pptx écrirait les
autres sous la forme visible `_xHHHH_`)."""


def texte_xml(texte: str) -> str:
    """`texte` privé des caractères interdits en XML 1.0 (comme `texteXml` d'`affichage.js`)."""
    return texte.translate(_INTERDITS_XML)


@dataclass(frozen=True)
class _Style:
    taille: float
    couleur: str
    gras: bool = False
    alignement: PP_ALIGN | None = None


def _rvb(couleur: str) -> RGBColor:
    return RGBColor.from_string(couleur)


def _police(police: Font, style: _Style) -> None:
    police.name = POLICE
    police.size = Pt(style.taille)
    police.bold = style.gras
    police.color.rgb = _rvb(style.couleur)


def _ecrire(cadre: TextFrame, lignes: Sequence[tuple[str, _Style]]) -> None:
    cadre.word_wrap = True
    for rang, (texte, style) in enumerate(lignes):
        paragraphe = cadre.paragraphs[0] if rang == 0 else cadre.add_paragraph()
        if style.alignement is not None:
            paragraphe.alignment = style.alignement
        segment = paragraphe.add_run()
        segment.text = texte_xml(texte)
        _police(segment.font, style)


def _zone_texte(
    diapositive: Slide,
    x: Length,
    y: Length,
    cx: Length,
    cy: Length,
    lignes: Sequence[tuple[str, _Style]],
) -> None:
    forme = diapositive.shapes.add_textbox(x, y, cx, cy)
    _ecrire(forme.text_frame, lignes)


class _Composeur:
    def __init__(self, contenu: Contenu) -> None:
        self.contenu = contenu
        self.charte = contenu.charte
        self.periode = contenu.periode
        local = contenu.maintenant.astimezone()
        self.genere_le = f"Généré le {local:%d/%m/%Y} à {local:%H:%M}"
        self.instant_utc = contenu.maintenant.astimezone(UTC).replace(tzinfo=None)
        self.presentation = Presentation()
        self.presentation.slide_width = LARGEUR
        self.presentation.slide_height = HAUTEUR
        self.titre_style = _Style(24, self.charte.bleu_fonce, gras=True)
        self.gris = _Style(11, self.charte.texte_secondaire)

    # --- Briques communes ---

    def diapositive(self) -> Slide:
        disposition = self.presentation.slide_layouts[_DISPOSITION_VIERGE]
        return self.presentation.slides.add_slide(disposition)

    def titre(self, diapositive: Slide, texte: str) -> None:
        _zone_texte(
            diapositive,
            _MARGE,
            Inches(0.3),
            _LARGEUR_UTILE,
            Inches(0.8),
            [(texte, self.titre_style)],
        )

    def pied(self, diapositive: Slide, numero: int) -> None:
        style = _Style(9, self.charte.texte_secondaire)
        _zone_texte(
            diapositive,
            _MARGE,
            Inches(7.0),
            Inches(10.8),
            Inches(0.35),
            [
                (
                    f"Source : export Sciforma · {self.periode.libelle} · {self.genere_le}",
                    style,
                )
            ],
        )
        _zone_texte(
            diapositive,
            Inches(11.333),
            Inches(7.0),
            Inches(1.5),
            Inches(0.35),
            [
                (
                    f"{numero} / {NOMBRE_DIAPOSITIVES}",
                    _Style(9, self.charte.texte_secondaire, alignement=PP_ALIGN.RIGHT),
                )
            ],
        )

    def lecture(self, diapositive: Slide, texte: str) -> None:
        _zone_texte(
            diapositive,
            _MARGE,
            Inches(6.5),
            _LARGEUR_UTILE,
            Inches(0.45),
            [(texte, self.gris)],
        )

    def chiffres_cles(
        self,
        diapositive: Slide,
        chiffres: Sequence[tuple[str, str]],
        y: Length = _Y_CHIFFRES,
        cy: Length = _HAUTEUR_CHIFFRES,
    ) -> None:
        """Une forme par chiffre clé : la valeur, puis le libellé ; fonds alternés bleu-gris et beige clair."""
        ecart = Inches(0.2)
        largeur = Emu((_LARGEUR_UTILE - ecart * (len(chiffres) - 1)) // len(chiffres))
        for rang, (libelle, valeur) in enumerate(chiffres):
            x = Emu(_MARGE + rang * (largeur + ecart))
            forme = diapositive.shapes.add_shape(MSO_SHAPE.RECTANGLE, x, y, largeur, cy)
            forme.fill.solid()
            fond = self.charte.bleu_gris if rang % 2 == 0 else self.charte.beige_clair
            forme.fill.fore_color.rgb = _rvb(fond)
            forme.line.fill.background()
            forme.shadow.inherit = False
            cadre = forme.text_frame
            cadre.vertical_anchor = MSO_ANCHOR.MIDDLE
            _ecrire(
                cadre,
                [
                    (
                        valeur,
                        _Style(
                            20,
                            self.charte.bleu_fonce,
                            gras=True,
                            alignement=PP_ALIGN.CENTER,
                        ),
                    ),
                    (
                        libelle,
                        _Style(
                            11, self.charte.texte_secondaire, alignement=PP_ALIGN.CENTER
                        ),
                    ),
                ],
            )

    def tableau(
        self,
        diapositive: Slide,
        x: Length,
        y: Length,
        largeurs: Sequence[float],
        rangees: Sequence[Sequence[str]],
        fonds: Sequence[str | None],
        textes: Sequence[str],
    ) -> None:
        """Tableau : `fonds[i]` et `textes[i]` sont la couleur de fond et du texte de la rangée `i`."""
        hauteur_rangee = Inches(0.28)
        cadre = diapositive.shapes.add_table(
            len(rangees),
            len(largeurs),
            x,
            y,
            Inches(sum(largeurs)),
            Emu(hauteur_rangee * len(rangees)),
        )
        table = cadre.table
        for rang, largeur in enumerate(largeurs):
            table.columns[rang].width = Inches(largeur)
        for numero, rangee in enumerate(rangees):
            table.rows[numero].height = hauteur_rangee
            for colonne, texte in enumerate(rangee):
                cellule = table.cell(numero, colonne)
                fond = fonds[numero]
                if fond is None:
                    cellule.fill.background()
                else:
                    cellule.fill.solid()
                    cellule.fill.fore_color.rgb = _rvb(fond)
                cellule.margin_top = cellule.margin_bottom = Inches(0.03)
                alignement = PP_ALIGN.LEFT if colonne == 0 else PP_ALIGN.RIGHT
                _ecrire(
                    cellule.text_frame,
                    [
                        (
                            texte,
                            _Style(
                                10,
                                textes[numero],
                                gras=numero == 0,
                                alignement=alignement,
                            ),
                        )
                    ],
                )

    def graphique(
        self,
        diapositive: Slide,
        type_graphique: XL_CHART_TYPE,
        position: tuple[Length, Length, Length, Length],
        categories: Sequence[str],
        series: Sequence[tuple[str, Sequence[float | None]]],
        *,
        titre: str,
        format_nombre: str = "0.0",
    ) -> Chart:
        donnees = _DonneesGraphique(self.instant_utc, format_nombre)
        if categories:
            donnees.categories = [texte_xml(c) for c in categories]
            for nom, valeurs in series:
                donnees.add_series(texte_xml(nom), list(valeurs))
        else:
            # Graphique vide (cas limite de la spec) : une catégorie sans valeur.
            donnees.categories = [SANS_DONNEE]
            for nom, _ in series:
                donnees.add_series(texte_xml(nom), [None])
        x, y, cx, cy = position
        # python-pptx 1.0.2 annote `add_chart` comme rendant un `Chart` et attendant un `ChartData`, alors
        # qu'il rend le cadre `GraphicFrame` qui porte le graphique et accepte tout `CategoryChartData`.
        cadre_graphique = cast(
            GraphicFrame,
            diapositive.shapes.add_chart(
                type_graphique, x, y, cx, cy, cast(ChartData, donnees)
            ),
        )
        graphique = cadre_graphique.chart
        graphique.font.name = POLICE
        graphique.font.size = Pt(10)
        graphique.has_title = True
        cadre = graphique.chart_title.text_frame
        cadre.text = texte_xml(titre)
        for paragraphe in cadre.paragraphs:
            for segment in paragraphe.runs:
                _police(segment.font, _Style(12, self.charte.bleu_fonce, gras=True))
        graphique.has_legend = True
        legende = graphique.legend
        legende.position = XL_LEGEND_POSITION.BOTTOM
        legende.include_in_layout = False
        return graphique

    def colorer_series(self, graphique: Chart, couleurs: Sequence[str]) -> None:
        for serie, couleur in zip(graphique.plots[0].series, couleurs, strict=True):
            remplissage = serie.format.fill
            remplissage.solid()
            remplissage.fore_color.rgb = _rvb(couleur)

    def colorer_parts(self, graphique: Chart, couleurs: Sequence[str]) -> None:
        serie = graphique.plots[0].series[0]
        for rang, couleur in enumerate(couleurs):
            remplissage = serie.points[rang].format.fill
            remplissage.solid()
            remplissage.fore_color.rgb = _rvb(couleur)

    def etiquettes_barres(self, graphique: Chart) -> None:
        trace = graphique.plots[0]
        trace.has_data_labels = True
        etiquettes = trace.data_labels
        etiquettes.number_format = "0.0"
        etiquettes.number_format_is_linked = False
        etiquettes.font.size = Pt(9)
        graphique.category_axis.reverse_order = True

    def etiquettes_secteurs(self, graphique: Chart) -> None:
        trace = graphique.plots[0]
        trace.has_data_labels = True
        etiquettes = trace.data_labels
        etiquettes.show_value = False
        etiquettes.show_percentage = True
        etiquettes.number_format = "0%"
        etiquettes.number_format_is_linked = False
        etiquettes.position = XL_LABEL_POSITION.BEST_FIT
        etiquettes.font.size = Pt(9)

    def notes(self, diapositive: Slide, paragraphes: Sequence[str]) -> None:
        cadre = diapositive.notes_slide.notes_text_frame
        if cadre is None:
            return
        for numero, texte in enumerate(paragraphes):
            if numero:
                cadre.add_paragraph()  # ligne vide entre deux paragraphes
            paragraphe = cadre.paragraphs[0] if numero == 0 else cadre.add_paragraph()
            paragraphe.add_run().text = texte_xml(texte)

    # --- Diapositives ---

    def diapositive_titre(self, lignes_periode: Sequence[LignePublique]) -> None:
        diapositive = self.diapositive()
        _zone_texte(
            diapositive,
            _MARGE,
            Inches(0.6),
            _LARGEUR_UTILE,
            Inches(1.0),
            [(TITRE, _Style(36, self.charte.bleu_fonce, gras=True))],
        )
        lignes: list[tuple[str, _Style]] = [
            (self.periode.libelle, _Style(22, self.charte.texte_secondaire))
        ]
        if self.periode.cumul and self.periode.mois_non_publies:
            mois = ", ".join(libelle_mois(m) for m in self.periode.mois_non_publies)
            lignes.append((f"Mois non publiés : {mois}", self.gris))
        _zone_texte(
            diapositive, _MARGE, Inches(1.7), _LARGEUR_UTILE, Inches(1.0), lignes
        )
        chiffres = chiffres_titre(lignes_periode, self.contenu.indicateurs)
        self.chiffres_cles(
            diapositive,
            [
                ("Total JH (département)", format_jh(chiffres.total_jh)),
                ("Projets suivis", format_entier(chiffres.projets_suivis)),
                (
                    "Alertes projet (sans saisie + inactif)",
                    format_entier(chiffres.alertes),
                ),
            ],
            y=Inches(3.3),
            cy=Inches(1.4),
        )
        _zone_texte(
            diapositive,
            _MARGE,
            Inches(6.2),
            _LARGEUR_UTILE,
            Inches(0.5),
            [(self.genere_le, self.gris)],
        )

    def diapositive_cdv(self, chiffres: ChiffresCdv, note: Sequence[str]) -> None:
        diapositive = self.diapositive()
        self.titre(
            diapositive, f"Répartition des charges par CDV — {self.periode.libelle}"
        )
        barres = chiffres.barres
        principal = self.graphique(
            diapositive,
            XL_CHART_TYPE.BAR_STACKED,
            (_MARGE, Inches(1.2), Inches(8.0), Inches(5.6)),
            [b.libelle for b in barres],
            [
                ("JH interne", [b.jh_interne for b in barres]),
                ("JH AT", [b.jh_at for b in barres]),
            ],
            titre="JH par CDV",
        )
        self.colorer_series(
            principal, [self.charte.bleu_moyen, self.charte.vert_turquoise]
        )
        self.etiquettes_barres(principal)
        focus_vide = chiffres.socles == 0 and chiffres.autres == 0
        focus = self.graphique(
            diapositive,
            XL_CHART_TYPE.BAR_STACKED,
            (Inches(8.8), Inches(1.2), Inches(4.033), Inches(5.6)),
            [] if focus_vide else ["CDV 8"],
            [("Socles", [chiffres.socles]), ("Autres activités", [chiffres.autres])],
            titre="Focus CDV 8 — socles vs autres activités",
        )
        self.colorer_series(focus, [self.charte.orange, self.charte.violet])
        self.etiquettes_barres(focus)
        self.pied(diapositive, 2)
        self.notes(diapositive, note)

    def diapositive_activites(self, parts: Sequence[Part], note: Sequence[str]) -> None:
        diapositive = self.diapositive()
        self.titre(
            diapositive,
            f"Répartition des charges par activités — {self.periode.libelle}",
        )
        total = sum(p.valeur for p in parts)
        dominant = dominante(parts)
        self.chiffres_cles(
            diapositive,
            [
                ("Total JH réparti", format_jh(total)),
                ("Groupe dominant", dominant.libelle if dominant else TIRET),
                ("Groupes actifs", format_entier(len(parts))),
            ],
        )
        secteurs = self.graphique(
            diapositive,
            XL_CHART_TYPE.PIE,
            (_MARGE, Inches(2.35), Inches(6.2), Inches(4.1)),
            [p.libelle for p in parts],
            [("JH", [p.valeur for p in parts])],
            titre="Répartition par groupe d'activité",
        )
        self.colorer_parts(
            secteurs, [self.charte.couleur_groupe(p.libelle) for p in parts]
        )
        self.etiquettes_secteurs(secteurs)
        entete = ["Groupe d'activité", "JH", "Part"]
        rangees = [entete] + [
            [p.libelle, format_jh(p.valeur), format_part(p.valeur, total)]
            for p in parts
        ]
        self.tableau(
            diapositive,
            Inches(7.0),
            Inches(2.35),
            [3.6, 1.1, 1.1],
            rangees,
            [self.charte.beige_clair] + [None] * len(parts),
            [self.charte.bleu_fonce] + [self.charte.texte] * len(parts),
        )
        if dominant is not None:
            texte = (
                f"Lecture : « {dominant.libelle} » concentre {format_part(dominant.valeur, total)} "
                f"de la charge ({jh(dominant.valeur)}) sur "
                f"{format_entier(len(parts))} groupe(s) actif(s)."
            )
        else:
            texte = "Lecture : aucune charge sur la période."
        self.lecture(diapositive, texte)
        self.pied(diapositive, 3)
        self.notes(diapositive, note)

    def diapositive_projets(
        self, chiffres: ChiffresProjets, note: Sequence[str]
    ) -> None:
        diapositive = self.diapositive()
        self.titre(diapositive, f"Indicateurs sur les projets — {self.periode.libelle}")
        self.chiffres_cles(
            diapositive,
            [
                ("Projets distincts", format_entier(chiffres.projets)),
                ("Consommé (JH)", format_jh(chiffres.consomme)),
                ("Études distinctes", format_entier(chiffres.etudes)),
                ("Activités projets terminés (JH)", format_jh(chiffres.termines)),
                ("Inactif > 3 mois", format_entier(chiffres.inactifs)),
            ],
        )
        couleurs = {
            HORS_SOCLE: self.charte.bleu_petrole,
            PRARCH: self.charte.jaune,
            NON_CLASSE: self.charte.neutre,
        }
        for rang, (titre, parts, nom, format_nombre) in enumerate(
            (
                ("Répartition du nombre de projets", chiffres.nombre, "Projets", "0"),
                (
                    "Répartition du consommé (JH)",
                    chiffres.consomme_parts,
                    "JH",
                    "0.0",
                ),
            )
        ):
            secteurs = self.graphique(
                diapositive,
                XL_CHART_TYPE.PIE,
                (
                    Emu(_MARGE + rang * Inches(6.3)),
                    Inches(2.35),
                    Inches(6.0),
                    Inches(4.1),
                ),
                [p.libelle for p in parts],
                [(nom, [p.valeur for p in parts])],
                titre=titre,
                format_nombre=format_nombre,
            )
            self.colorer_parts(secteurs, [couleurs[p.libelle] for p in parts])
            self.etiquettes_secteurs(secteurs)
        self.lecture(
            diapositive,
            f"Lecture : {format_entier(chiffres.inactifs)} ligne(s) inactive(s) depuis 3 mois+ "
            "(toutes périodes confondues).",
        )
        self.pied(diapositive, 4)
        self.notes(diapositive, note)

    def diapositive_obc(self, chiffres: ChiffresObc, note: Sequence[str]) -> None:
        diapositive = self.diapositive()
        self.titre(
            diapositive, f"État du consommé par code OBC — {self.periode.libelle}"
        )
        budget = chiffres.budget_present
        ecart = chiffres.consomme_suivi - chiffres.prevision
        self.chiffres_cles(
            diapositive,
            [
                ("Consommé (objets suivis)", format_jh(chiffres.consomme_suivi)),
                (
                    "Budget annuel validé",
                    format_jh(chiffres.budget_total) if budget else TIRET,
                ),
                ("Écart vs prévision", format_ecart_jh(ecart) if budget else TIRET),
                ("Projets hors socle (JH)", format_jh(chiffres.consomme_hors_socle)),
            ],
        )
        postes = chiffres.budgetes + (
            [chiffres.hors_socle] if chiffres.hors_socle else []
        )
        barres = self.graphique(
            diapositive,
            XL_CHART_TYPE.BAR_CLUSTERED,
            (_MARGE, Inches(2.35), Inches(6.4), Inches(4.1)),
            [p.libelle for p in postes],
            [
                ("Consommé", [p.consomme for p in postes]),
                ("Prévision au rythme", [p.prevision for p in postes]),
            ],
            titre="Consommé vs prévision au rythme",
        )
        self.colorer_series(barres, [self.charte.bleu_moyen, self.charte.neutre])
        self.etiquettes_barres(barres)

        rangees: list[list[str]] = [["Objet de coût", "Consommé", "Budget", "Écart"]]
        fonds: list[str | None] = [self.charte.beige_clair]
        textes = [self.charte.bleu_fonce]
        for ligne in chiffres.lignes:
            rangees.append(
                [
                    ligne.libelle,
                    format_jh(ligne.consomme),
                    TIRET if ligne.budget is None else format_jh(ligne.budget),
                    TIRET if ligne.ecart is None else format_ecart_jh(ligne.ecart),
                ]
            )
            fonds.append(None)
            textes.append(self.charte.texte)
        if chiffres.hors_socle is not None:
            rangees.append(["Projets hors socle", "", "", ""])
            fonds.append(self.charte.bleu_petrole)
            textes.append(self.charte.texte_sur_fonce)
            rangees.append(
                [
                    chiffres.hors_socle.poste_obc,
                    format_jh(chiffres.hors_socle.consomme),
                    TIRET,
                    TIRET,
                ]
            )
            fonds.append(None)
            textes.append(self.charte.texte)
        self.tableau(
            diapositive,
            Inches(7.1),
            Inches(2.35),
            [2.6, 1.05, 1.05, 1.033],
            rangees,
            fonds,
            textes,
        )
        hors_socle = jh(chiffres.consomme_hors_socle)
        if budget:
            texte = (
                f"Lecture : écart de {format_ecart_jh(ecart)}{ESPACE_INSECABLE}JH vs la prévision au rythme "
                f"({jh(chiffres.prevision)}), hors {hors_socle} de projets hors socle sans budget dédié."
            )
        else:
            texte = (
                f"Lecture : aucun budget annuel validé ; {hors_socle} de projets hors socle sans "
                "budget dédié."
            )
        self.lecture(diapositive, texte)
        self.pied(diapositive, 5)
        self.notes(diapositive, note)

    # --- Propriétés et parties ---

    def proprietes(self) -> None:
        """Propriétés du document fixées par l'outil (SPEC-0011 section 6, M-27)."""
        proprietes = self.presentation.core_properties
        proprietes.title = f"{TITRE} — {self.periode.libelle}"
        proprietes.author = TITRE
        proprietes.last_modified_by = TITRE
        # python-pptx écrit la date reçue suivie de « Z » sans la convertir : elle doit être en UTC.
        proprietes.created = self.instant_utc
        proprietes.modified = self.instant_utc
        proprietes.revision = 1
        proprietes.subject = ""
        proprietes.keywords = ""
        proprietes.comments = ""
        proprietes.category = ""
        proprietes.content_status = ""

    def retirer_parties_du_modele(self) -> None:
        """Retire la vignette et les paramètres d'imprimante du modèle de python-pptx (M-27, CA-44)."""
        paquet = self.presentation.part.package
        vignettes = [r.rId for r in paquet.iter_rels() if r.reltype == RT.THUMBNAIL]
        for ident in vignettes[:1]:
            paquet.drop_rel(ident)
        partie = self.presentation.part
        for ident, relation in list(partie.rels.items()):
            if relation.reltype == RT.PRINTER_SETTINGS:
                partie.drop_rel(ident)

    def composer(self) -> bytes:
        contenu = self.contenu
        periode = contenu.periode
        lignes_periode = de_la_periode(contenu.lignes, periode.mois_inclus)
        cdv = chiffres_cdv(lignes_periode)
        parts = chiffres_activites(lignes_periode)
        projets = chiffres_projets(lignes_periode, contenu.indicateurs)
        obc = chiffres_obc(lignes_periode, contenu.budget, periode)

        self.diapositive_titre(lignes_periode)
        self.diapositive_cdv(cdv, note_cdv(contenu.lignes, periode, cdv))
        self.diapositive_activites(
            parts, note_activites(contenu.lignes, periode, parts)
        )
        self.diapositive_projets(
            projets,
            note_projets(contenu.lignes, periode, projets, contenu.indicateurs),
        )
        self.diapositive_obc(obc, note_obc(periode, obc))
        self.proprietes()
        self.retirer_parties_du_modele()
        tampon = io.BytesIO()
        self.presentation.save(tampon)
        return tampon.getvalue()


def composer(contenu: Contenu) -> bytes:
    """SRV-015 : le `.pptx` complet, en mémoire."""
    return _Composeur(contenu).composer()
