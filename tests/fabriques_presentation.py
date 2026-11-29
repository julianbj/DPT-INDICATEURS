"""Aides des tests d'acceptation de SPEC-0011 (présentation PowerPoint du mois).

Interface attendue : voir la docstring de `tests/conftest.py`, section SPEC-0011. Aucune donnée réelle : sources
construites à la volée dans un dossier temporaire, noms et identifiants fictifs, horloge fixée. Le fichier
`.pptx` produit est relu de deux façons :
- par python-pptx, là où la spec le demande (types et catégories des graphiques, propriétés du document) ;
- par `zipfile` et `xml.etree.ElementTree` (bibliothèque standard), partie par partie, pour le texte des
  diapositives et des notes, les séries, couleurs et classeurs embarqués des graphiques, les relations.

Lecture des diapositives (choix des tests, la spec ne fixe pas la structure des formes) :
- titre d'une diapositive : le texte de l'espace réservé de titre (`title` ou `ctrTitle`) s'il existe, sinon la
  première ligne de la forme de texte la plus haute (puis la plus à gauche) ;
- chiffre clé : une forme dont une ligne est exactement le libellé ; la valeur est faite des autres lignes de
  cette forme ou, si elle n'a que le libellé, du texte de la forme la plus proche verticalement qui la
  chevauche horizontalement ;
- note : texte de l'espace réservé `body` de la diapositive de notes ; une ligne vide sépare les paragraphes ;
- textes comparés après remplacement des espaces insécables (U+00A0, U+202F, U+2009) par une espace et de
  l'apostrophe typographique par l'apostrophe droite.
"""

import importlib
import io
import os
import posixpath
import re
import socket
import xml.etree.ElementTree as ET
import zipfile
from collections.abc import Callable, Iterator, Mapping, Sequence
from contextlib import redirect_stderr, redirect_stdout
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from types import ModuleType

import pytest
from fabriques import (
    DUPONT,
    MARTIN,
    Cellule,
    Chemins,
    Execution,
    Jeu,
    Personne,
    construire,
    fixer_mtime,
)
from fabriques_site import DOSSIER_SITE, personne, saisie_mois
from openpyxl import load_workbook

# --- Horloge, équipe et constantes ------------------------------------------------------------------

# SPEC-0011 CA-19 : horloge fixée au 19 novembre 2026 à 14 h 05, heure locale du poste.
HORLOGE_PPT = datetime(2026, 11, 19, 14, 5).astimezone()
GENERE_LE = "Généré le 19/11/2026 à 14:05"

TIERS = personne("tq", 3)
"""Troisième collaborateur fictif (`qtq_0003`, « Zqtq, Wqtq »)."""
EQUIPE: tuple[Personne, Personne, Personne] = (DUPONT, MARTIN, TIERS)
"""Trois collaborateurs distincts : un mois où les trois saisissent est publié (k = 3, ADR-0006)."""
POLE = "A.5.1.0"

BUDGET_OBC: list[tuple[Cellule, Cellule, Cellule]] = [
    ("ARCURB", "100 JH", "20 JH"),
    ("ISGOVE", "60 JH", None),
]
"""Budget du jeu OBC de SPEC-0007 : ARCURB 120 JH, ISGOVE 60 JH, total 180 JH."""

MOIS_FR = (
    "Janvier",
    "Février",
    "Mars",
    "Avril",
    "Mai",
    "Juin",
    "Juillet",
    "Août",
    "Septembre",
    "Octobre",
    "Novembre",
    "Décembre",
)

TITRES = (
    "Indicateurs Département d'Architecture",
    "Répartition des charges par CDV — {periode}",
    "Répartition des charges par activités — {periode}",
    "Indicateurs sur les projets — {periode}",
    "État du consommé par code OBC — {periode}",
)
DERNIER_PARAGRAPHE = "À compléter (contexte métier) :"
TYPES_CORRESPONDANCE = ("nom complet", "mot d'un nom", "identifiant", "trigramme")


def libelle_mois(annee_mois: str) -> str:
    """`2026-09` → « Septembre 2026 »."""
    annee, mois = annee_mois.split("-")
    return f"{MOIS_FR[int(mois) - 1]} {annee}"


def periode(annee_mois: str, cumul: bool) -> str:
    """`<période>` de la spec (section 3)."""
    texte = libelle_mois(annee_mois)
    return f"{texte} — cumul depuis janvier" if cumul else texte


def nom_presentation(annee_mois: str, cumul: bool = False) -> str:
    """Chemin relatif au dossier de sortie (section 7)."""
    suffixe = "_cumul" if cumul else ""
    return f"public/Presentation_Departement_{annee_mois}{suffixe}.pptx"


def normaliser(texte: str) -> str:
    for espace in (" ", " ", " "):
        texte = texte.replace(espace, " ")
    return texte.replace("’", "'")


# --- Jeux synthétiques ------------------------------------------------------------------------------


def ligne(
    qui: Personne,
    annee_mois: str,
    *,
    parent: str = "RI-1 Rituels",
    activite: str = "Réunion d'équipe",
    objet: str = "ARCURB",
    interne: float = 1.0,
    at: float = 0.0,
    pole: str = POLE,
) -> dict[str, Cellule]:
    """Une saisie de l'export de charges, dans le pôle commun `POLE`."""
    return saisie_mois(
        qui,
        annee_mois,
        pole=pole,
        activite=activite,
        parent=parent,
        jh_interne=interne,
        jh_at=at,
        objet_cout=objet,
    )


def jeu_ppt(
    saisies: Sequence[dict[str, Cellule]],
    budget: Sequence[tuple[Cellule, Cellule, Cellule]] | None = None,
) -> Jeu:
    """Jeu sans règle de bascule, planif par défaut, budget du jeu OBC sauf budget fourni."""
    return Jeu(
        saisies=list(saisies),
        budget=list(BUDGET_OBC if budget is None else budget),
        regles=[],
    )


MOIS_COMPLETS = ("2026-07", "2026-08", "2026-09")


def saisies_completes() -> list[dict[str, Cellule]]:
    """Jeu complet : 2026-05 et 2026-07 à 2026-09, tous publiés ; dernier mois publié 2026-09.

    Chaque mois de 2026-07 à 2026-09 (16,5 JH) :
    - « Non classé » (Parent `Divers sans groupe`) 0,5 JH ; Rituels internes opérationnels 0,5 JH (placés en
      tête : l'ordre des parts ne doit pas suivre l'ordre de saisie) ;
    - CDV 8 (`8 - Socles`) : `8-4 Socle commun` 3,0 JH (socle), `8-1 Service` 1,0 + 1,0 AT (autre activité) ;
    - CDV 1 (`1 - Urbanisme`) : 4,0 + 1,0 AT ; CDV 3 (`3 - Données`) : étude `3-3 Étude données`, 2,0 ;
    - PIN (`PIN-1 Instance`) : projet `P26-501` Hors Socle 2,0 ; projet `P26-502` PRARCH 1,0 + 0,5 AT.
    En 2026-09 seulement : projet `P26-200` (Parent `PIN-2 Dormant`) à 0 JH, alerte « sans saisie ».
    En 2026-05 (2,0 JH) : projet `P26-300` (Parent `PIN-3 Ancien`) 1,0 JH, alerte « inactif » au regard de
    2026-09 ; Rituels 0,5 + 0,5.
    Budget : celui du jeu OBC (ARCURB 120, ISGOVE 60).
    """
    a, b, c = EQUIPE
    saisies: list[dict[str, Cellule]] = [
        ligne(
            a,
            "2026-05",
            parent="PIN-3 Ancien",
            activite="P26-300 Ancien projet",
            objet="P26-300",
        ),
        ligne(b, "2026-05", interne=0.5),
        ligne(c, "2026-05", interne=0.5),
    ]
    for mois in MOIS_COMPLETS:
        saisies += [
            ligne(
                c,
                mois,
                parent="Divers sans groupe",
                activite="Tâche diverse",
                interne=0.5,
            ),
            ligne(c, mois, interne=0.5),
            ligne(
                c, mois, parent="8 - Socles", activite="8-4 Socle commun", interne=3.0
            ),
            ligne(
                c,
                mois,
                parent="8 - Socles",
                activite="8-1 Service",
                objet="ISGOVE",
                interne=1.0,
                at=1.0,
            ),
            ligne(
                a,
                mois,
                parent="1 - Urbanisme",
                activite="1-1 Cartographie",
                interne=4.0,
                at=1.0,
            ),
            ligne(
                b,
                mois,
                parent="3 - Données",
                activite="3-3 Étude données",
                objet="ISGOVE",
                interne=2.0,
            ),
            ligne(
                a,
                mois,
                parent="PIN-1 Instance",
                activite="P26-501 Projet Pe",
                objet="P26-501",
                interne=2.0,
            ),
            ligne(
                b,
                mois,
                parent="PIN-1 Instance",
                activite="P26-502 Projet Qu",
                objet="ARCH-PRARCH",
                interne=1.0,
                at=0.5,
            ),
        ]
    saisies.append(
        ligne(
            b,
            "2026-09",
            parent="PIN-2 Dormant",
            activite="P26-200 Projet dormant",
            objet="P26-200",
            interne=0.0,
        )
    )
    return saisies


def jeu_complet(supplement: Sequence[dict[str, Cellule]] = ()) -> Jeu:
    return jeu_ppt([*saisies_completes(), *supplement])


def mois_non_publie(annee_mois: str, *, jh: float = 1.0) -> list[dict[str, Cellule]]:
    """Deux collaborateurs seulement saisissent `annee_mois` : le mois n'est pas publié."""
    a, b, _ = EQUIPE
    return [ligne(a, annee_mois, interne=jh), ligne(b, annee_mois, interne=jh)]


def forcer_chaines(chemins: Chemins, jeu: Jeu) -> None:
    """Réécrit en cellules texte les chaînes commençant par `=` des classeurs de charges et de budget.

    openpyxl écrit une telle chaîne comme une formule, que la lecture des sources refuse (SPEC-0001) ; un
    libellé `=1+1` ne peut entrer dans les données que comme texte. Les dates de modification sont rétablies.
    """
    for chemin, mtime in (
        (chemins.charges, jeu.mtime_charges),
        (chemins.budget, jeu.mtime_budget),
    ):
        classeur = load_workbook(chemin)
        for feuille in classeur.worksheets:
            for rangee in feuille.iter_rows():
                for cellule in rangee:
                    if isinstance(cellule.value, str) and cellule.value.startswith("="):
                        cellule.data_type = "s"
        classeur.save(chemin)
        fixer_mtime(chemin, mtime)


# --- Lancement de la commande -----------------------------------------------------------------------


def module_presentation() -> ModuleType:
    """Le module de la commande, importé à l'appel : les autres tests se collectent même s'il manque."""
    return importlib.import_module("indicateurs.presentation")


def lancer_presentation(
    chemins: Chemins,
    sortie: Path | None,
    *,
    mois: str | None = None,
    cumul: bool = False,
    maintenant: datetime = HORLOGE_PPT,
    arguments: Sequence[str] = (),
) -> Execution:
    """Lance `indicateurs.presentation.main` ; sorties standard et d'erreur capturées."""
    main = module_presentation().main
    argv = [
        "--racine",
        str(chemins.racine),
        "--bascules",
        str(chemins.bascules),
        *arguments,
    ]
    if mois is not None:
        argv += ["--mois", mois]
    if cumul:
        argv.append("--cumul")
    if sortie is not None:
        argv += ["--sortie", str(sortie)]
    flux_sortie, flux_erreur = io.StringIO(), io.StringIO()
    with redirect_stdout(flux_sortie), redirect_stderr(flux_erreur):
        code: int = main(argv, maintenant=maintenant)
    return Execution(code, flux_sortie.getvalue(), flux_erreur.getvalue())


@dataclass(frozen=True)
class Produite:
    execution: Execution
    chemin: Path
    sortie: Path
    chemins: Chemins

    @property
    def contenu(self) -> bytes:
        return self.chemin.read_bytes()

    @property
    def pptx(self) -> Pptx:
        return Pptx(self.contenu)


def produire_presentation(
    racine: Path,
    jeu: Jeu,
    *,
    mois: str,
    cumul: bool = False,
    maintenant: datetime = HORLOGE_PPT,
    chaines_forcees: bool = False,
) -> Produite:
    """Construit les sources sous `racine/sources`, produit dans `racine/sortie_test` ; échoue si la commande échoue."""
    chemins = construire(jeu, racine / "sources")
    if chaines_forcees:
        forcer_chaines(chemins, jeu)
    sortie = racine / "sortie_test"
    execution = lancer_presentation(
        chemins, sortie, mois=mois, cumul=cumul, maintenant=maintenant
    )
    assert execution.code == 0, execution.erreur
    chemin = sortie / nom_presentation(mois, cumul)
    assert chemin.is_file(), f"{chemin} absent ; écrits : {sorted(fichiers(sortie))}"
    return Produite(execution, chemin, sortie, chemins)


def fichiers(dossier: Path) -> dict[str, bytes]:
    """Instantané d'un dossier : chemin relatif → contenu (fichiers cachés compris)."""
    if not dossier.exists():
        return {}
    return {
        p.relative_to(dossier).as_posix(): p.read_bytes()
        for p in sorted(dossier.rglob("*"))
        if p.is_file()
    }


# --- Doubles : altération du .pptx produit en mémoire -----------------------------------------------


def alterer_presentation(
    monkeypatch: pytest.MonkeyPatch, alteration: Callable[[bytes], bytes]
) -> list[int]:
    """Enveloppe `indicateurs.presentation.composer` (SRV-015) : altère le `.pptx` en mémoire avant le scan.

    Rend la liste des appels altérés, pour vérifier que l'altération a porté.
    """
    module = module_presentation()
    originale = module.composer
    appels: list[int] = []

    def alteree(*arguments: object, **options: object) -> bytes:
        contenu = originale(*arguments, **options)
        assert isinstance(contenu, bytes), (
            "composer doit rendre le .pptx en mémoire, en octets"
        )
        appels.append(len(contenu))
        return alteration(contenu)

    monkeypatch.setattr(module, "composer", alteree)
    return appels


type Modification = Callable[[bytes], bytes]


def reecrire_zip(
    contenu: bytes,
    modifications: Mapping[str, Modification] | None = None,
    ajouts: Mapping[str, bytes] | None = None,
) -> bytes:
    """Copie d'une archive OOXML dont certaines parties sont modifiées et d'autres ajoutées."""
    modifications = modifications or {}
    ajouts = ajouts or {}
    sortie = io.BytesIO()
    with (
        zipfile.ZipFile(io.BytesIO(contenu)) as source,
        zipfile.ZipFile(sortie, "w", zipfile.ZIP_DEFLATED) as cible,
    ):
        noms = source.namelist()
        manquantes = set(modifications) - set(noms)
        assert not manquantes, f"parties absentes : {sorted(manquantes)}"
        for nom in noms:
            donnees = source.read(nom)
            if nom in modifications:
                nouvelles = modifications[nom](donnees)
                assert nouvelles != donnees, f"{nom} : modification sans effet"
                donnees = nouvelles
            cible.writestr(nom, donnees)
        for nom, donnees in ajouts.items():
            cible.writestr(nom, donnees)
    return sortie.getvalue()


def remplacer_motif(
    motif: str, remplacement: Callable[[re.Match[str]], str]
) -> Modification:
    """Remplace la première correspondance de l'expression `motif` dans le texte XML de la partie."""

    def modifier(donnees: bytes) -> bytes:
        texte = donnees.decode("utf-8")
        nouveau, nombre = re.subn(motif, remplacement, texte, count=1)
        assert nombre == 1, f"motif {motif!r} introuvable dans la partie"
        return nouveau.encode("utf-8")

    return modifier


def remplacer_texte(ancien: str, nouveau: str) -> Modification:
    """Remplace la première occurrence littérale de `ancien` (XML brut) par `nouveau`."""
    return remplacer_motif(re.escape(ancien), lambda _: nouveau)


A_T = r"<a:t(?:\s[^>]*)?>"
"""Balise ouvrante d'un segment de texte DrawingML."""


def inserer_avant(texte_present: str, insertion: str) -> Modification:
    """Insère `insertion` (XML brut) au début du segment `<a:t>` qui contient `texte_present`."""
    return remplacer_motif(
        rf"({A_T})([^<]*{re.escape(texte_present)})",
        lambda m: m.group(1) + insertion + m.group(2),
    )


def ajouter_segments_apres(texte_present: str, segments: Sequence[str]) -> Modification:
    """Ajoute, après le segment `<a:r>` qui contient `texte_present`, un segment `<a:r>` par texte de
    `segments`, dans le même paragraphe."""
    ajout = "".join(f"<a:r><a:t>{s}</a:t></a:r>" for s in segments)
    return remplacer_motif(
        rf"{A_T}[^<]*{re.escape(texte_present)}[^<]*</a:t>\s*</a:r>",
        lambda m: m.group(0) + ajout,
    )


def fixer_descr(valeur: str) -> Modification:
    """Donne à la première forme de la partie (`<p:sp>` ou `<p:graphicFrame>`) l'attribut `descr` = `valeur`
    (XML brut) dans ses propriétés non visuelles (`<p:cNvPr>`)."""

    def poser(m: re.Match[str]) -> str:
        attributs = re.sub(r'\sdescr="[^"]*"', "", m.group(2))
        return f'{m.group(1)}<p:cNvPr{attributs} descr="{valeur}"{m.group(3)}>'

    return remplacer_motif(
        r"(?s)(<p:(?:sp|graphicFrame)>(?:(?!<p:cNvPr\b).)*?)<p:cNvPr\b([^>]*?)(/?)>",
        poser,
    )


def modifier_classeur(modification: Modification) -> Modification:
    """Modifie la première partie XML d'un classeur embarqué (archive interne) que `modification` accepte."""

    def modifier(donnees: bytes) -> bytes:
        with zipfile.ZipFile(io.BytesIO(donnees)) as interne:
            noms = interne.namelist()
        for nom in sorted(noms, key=lambda n: (n != "xl/sharedStrings.xml", n)):
            if not nom.endswith(".xml"):
                continue
            try:
                return reecrire_zip(donnees, {nom: modification})
            except AssertionError:
                continue
        raise AssertionError(
            "aucune partie du classeur embarqué ne se prête à la modification"
        )

    return modifier


# --- Lecture du .pptx : relations et parties --------------------------------------------------------

NS = {
    "p": "http://schemas.openxmlformats.org/presentationml/2006/main",
    "a": "http://schemas.openxmlformats.org/drawingml/2006/main",
    "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
    "c": "http://schemas.openxmlformats.org/drawingml/2006/chart",
    "rel": "http://schemas.openxmlformats.org/package/2006/relationships",
}
REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/"


def _q(prefixe: str, nom: str) -> str:
    return f"{{{NS[prefixe]}}}{nom}"


def _local(balise: str) -> str:
    return balise.rsplit("}", 1)[-1]


@dataclass(frozen=True)
class Relation:
    ident: str
    type: str
    cible: str
    externe: bool


def partie_rels(partie: str) -> str:
    dossier, nom = posixpath.split(partie)
    return posixpath.join(dossier, "_rels", nom + ".rels")


class Pptx:
    """Une archive OOXML relue partie par partie (bibliothèque standard)."""

    def __init__(self, contenu: bytes) -> None:
        self.contenu = contenu
        with zipfile.ZipFile(io.BytesIO(contenu)) as archive:
            self.parties: dict[str, bytes] = {
                n: archive.read(n) for n in archive.namelist()
            }

    def xml(self, partie: str) -> ET.Element:
        return ET.fromstring(self.parties[partie])

    def relations(self, partie: str) -> list[Relation]:
        rels = partie_rels(partie)
        if rels not in self.parties:
            return []
        resultat: list[Relation] = []
        for rel in self.xml(rels).findall("rel:Relationship", NS):
            cible = rel.get("Target", "")
            externe = rel.get("TargetMode") == "External"
            if not externe:
                if cible.startswith("/"):
                    cible = cible[1:]
                else:
                    cible = posixpath.normpath(
                        posixpath.join(posixpath.dirname(partie), cible)
                    )
            resultat.append(
                Relation(rel.get("Id", ""), rel.get("Type", ""), cible, externe)
            )
        return resultat

    def cible(self, partie: str, ident: str) -> str:
        for rel in self.relations(partie):
            if rel.ident == ident:
                return rel.cible
        raise AssertionError(f"{partie} : relation {ident} absente")

    def parties_diapositives(self) -> list[str]:
        presentation = "ppt/presentation.xml"
        liste = self.xml(presentation).find("p:sldIdLst", NS)
        if liste is None:
            return []
        return [
            self.cible(presentation, sld.get(_q("r", "id"), ""))
            for sld in liste.findall("p:sldId", NS)
        ]

    @property
    def diapositives(self) -> list[Diapositive]:
        return [
            Diapositive(self, n, p)
            for n, p in enumerate(self.parties_diapositives(), start=1)
        ]

    def diapositive(self, numero: int) -> Diapositive:
        return self.diapositives[numero - 1]

    def classeurs(self) -> dict[str, bytes]:
        """Classeurs embarqués : nom de partie → octets."""
        return {n: d for n, d in self.parties.items() if n.endswith(".xlsx")}


# --- Lecture du .pptx : texte -----------------------------------------------------------------------


def texte_paragraphe(paragraphe: ET.Element) -> str:
    """Texte d'un `<a:p>` : segments `<a:r>` et champs `<a:fld>` concaténés, `<a:br>` lu comme un saut de ligne."""
    morceaux: list[str] = []
    for enfant in paragraphe:
        balise = _local(enfant.tag)
        if balise in ("r", "fld"):
            segment = enfant.find("a:t", NS)
            morceaux.append((segment.text or "") if segment is not None else "")
        elif balise == "br":
            morceaux.append("\n")
    return normaliser("".join(morceaux))


def lignes_corps(corps: ET.Element) -> list[str]:
    """Lignes d'un corps de texte (`txBody`) : un paragraphe vide donne une ligne vide."""
    lignes: list[str] = []
    for paragraphe in corps.findall("a:p", NS):
        lignes.extend(texte_paragraphe(paragraphe).split("\n"))
    return lignes


@dataclass
class Forme:
    element: ET.Element
    espace_reserve: str | None
    x: int | None
    y: int | None
    cx: int | None
    cy: int | None
    lignes: list[str]

    @property
    def texte(self) -> str:
        return "\n".join(self.lignes)

    @property
    def lignes_non_vides(self) -> list[str]:
        return [ligne.strip() for ligne in self.lignes if ligne.strip()]


def _forme(sp: ET.Element) -> Forme:
    espace = sp.find("p:nvSpPr/p:nvPr/p:ph", NS)
    type_espace = None if espace is None else espace.get("type", "body")
    xfrm = sp.find("p:spPr/a:xfrm", NS)
    off = None if xfrm is None else xfrm.find("a:off", NS)
    ext = None if xfrm is None else xfrm.find("a:ext", NS)

    def entier(element: ET.Element | None, attribut: str) -> int | None:
        if element is None or element.get(attribut) is None:
            return None
        return int(element.get(attribut, "0"))

    corps = sp.find("p:txBody", NS)
    return Forme(
        sp,
        type_espace,
        entier(off, "x"),
        entier(off, "y"),
        entier(ext, "cx"),
        entier(ext, "cy"),
        [] if corps is None else lignes_corps(corps),
    )


@dataclass(frozen=True)
class CelluleTableau:
    texte: str
    fond: str | None


@dataclass
class Serie:
    nom: str
    categories: list[str]
    valeurs: list[float | None]
    couleur: str | None
    couleurs_points: dict[int, str] = field(default_factory=dict)

    def valeur(self, categorie: str) -> float | None:
        return self.valeurs[self.categories.index(categorie)]

    def couleur_point(self, categorie: str) -> str | None:
        return self.couleurs_points.get(self.categories.index(categorie))


@dataclass
class Graphique:
    partie: str
    titre: str
    types: list[str]
    """Balises des tracés : `barChart`, `pieChart`…"""
    direction: str | None
    regroupement: str | None
    series: list[Serie]
    classeur: str | None
    """Partie du classeur embarqué, s'il y en a un."""

    def serie(self, nom: str) -> Serie:
        for serie in self.series:
            if serie.nom == nom:
                return serie
        raise AssertionError(
            f"série « {nom} » absente : {[s.nom for s in self.series]}"
        )

    @property
    def noms_series(self) -> list[str]:
        return [s.nom for s in self.series]


def _couleur(sp_pr: ET.Element | None) -> str | None:
    if sp_pr is None:
        return None
    couleur = sp_pr.find("a:solidFill/a:srgbClr", NS)
    return None if couleur is None else couleur.get("val", "").upper()


def _points(element: ET.Element | None) -> dict[int, str]:
    if element is None:
        return {}
    points: dict[int, str] = {}
    for pt in element.iter(_q("c", "pt")):
        valeur = pt.find("c:v", NS)
        points[int(pt.get("idx", "0"))] = (
            (valeur.text or "") if valeur is not None else ""
        )
    return points


def _serie(ser: ET.Element) -> Serie:
    nom_element = ser.find("c:tx", NS)
    nom = ""
    if nom_element is not None:
        valeurs_nom = [v.text or "" for v in nom_element.iter(_q("c", "v"))]
        nom = valeurs_nom[0] if valeurs_nom else ""
    categories_pts = _points(ser.find("c:cat", NS))
    valeurs_pts = _points(ser.find("c:val", NS))
    nombre = max([*categories_pts, *valeurs_pts], default=-1) + 1
    categories = [normaliser(categories_pts.get(i, "")) for i in range(nombre)]
    valeurs: list[float | None] = [
        float(valeurs_pts[i]) if valeurs_pts.get(i, "") != "" else None
        for i in range(nombre)
    ]
    couleurs_points: dict[int, str] = {}
    for d_pt in ser.findall("c:dPt", NS):
        idx = d_pt.find("c:idx", NS)
        couleur = _couleur(d_pt.find("c:spPr", NS))
        if idx is not None and couleur is not None:
            couleurs_points[int(idx.get("val", "0"))] = couleur
    return Serie(
        normaliser(nom),
        categories,
        valeurs,
        _couleur(ser.find("c:spPr", NS)),
        couleurs_points,
    )


@dataclass
class Diapositive:
    pptx: Pptx
    numero: int
    partie: str

    @property
    def racine(self) -> ET.Element:
        return self.pptx.xml(self.partie)

    def formes(self) -> list[Forme]:
        return [_forme(sp) for sp in self.racine.iter(_q("p", "sp"))]

    def tableaux(self) -> list[list[list[CelluleTableau]]]:
        tableaux: list[list[list[CelluleTableau]]] = []
        for tableau in self.racine.iter(_q("a", "tbl")):
            rangees: list[list[CelluleTableau]] = []
            for tr in tableau.findall("a:tr", NS):
                rangee: list[CelluleTableau] = []
                for tc in tr.findall("a:tc", NS):
                    corps = tc.find("a:txBody", NS)
                    lignes = [] if corps is None else lignes_corps(corps)
                    texte = " ".join(ligne.strip() for ligne in lignes if ligne.strip())
                    rangee.append(
                        CelluleTableau(texte, _couleur(tc.find("a:tcPr", NS)))
                    )
                rangees.append(rangee)
            tableaux.append(rangees)
        return tableaux

    def lignes(self) -> list[str]:
        """Toutes les lignes non vides des formes et des tableaux de la diapositive (graphiques exclus)."""
        lignes = [ligne for forme in self.formes() for ligne in forme.lignes_non_vides]
        for tableau in self.tableaux():
            lignes += [c.texte for rangee in tableau for c in rangee if c.texte]
        return lignes

    @property
    def texte(self) -> str:
        return "\n".join(self.lignes())

    def forme_titre(self) -> Forme:
        formes = [f for f in self.formes() if f.lignes_non_vides]
        for forme in formes:
            if forme.espace_reserve in ("title", "ctrTitle"):
                return forme
        assert formes, f"diapositive {self.numero} sans texte"
        return min(formes, key=lambda f: (f.y if f.y is not None else 0, f.x or 0))

    @property
    def titre(self) -> str:
        return self.forme_titre().lignes_non_vides[0]

    def chiffre_cle(self, libelle: str) -> str:
        """Valeur affichée avec le libellé d'un chiffre clé (voir la docstring du module)."""
        formes = [f for f in self.formes() if f.lignes_non_vides]
        for forme in formes:
            lignes = forme.lignes_non_vides
            if libelle not in lignes:
                continue
            autres = [ligne for ligne in lignes if ligne != libelle]
            if autres:
                return " ".join(autres)
            assert forme.x is not None and forme.y is not None and forme.cx is not None
            x, y, cx = forme.x, forme.y, forme.cx
            voisines = [
                f
                for f in formes
                if f is not forme
                and f.x is not None
                and f.y is not None
                and f.cx is not None
                and f.x < x + cx
                and x < f.x + f.cx
            ]
            assert voisines, f"valeur du chiffre clé « {libelle} » introuvable"
            voisine = min(voisines, key=lambda f: abs((f.y or 0) - y))
            return " ".join(voisine.lignes_non_vides)
        raise AssertionError(
            f"chiffre clé « {libelle} » absent de la diapositive {self.numero} : {self.lignes()}"
        )

    def partie_notes(self) -> str | None:
        for rel in self.pptx.relations(self.partie):
            if rel.type == REL + "notesSlide":
                return rel.cible
        return None

    @property
    def notes(self) -> str:
        """Texte de la note (espace réservé `body`), lignes jointes par `\\n` ; `""` sans note."""
        partie = self.partie_notes()
        if partie is None:
            return ""
        lignes: list[str] = []
        for forme in (_forme(sp) for sp in self.pptx.xml(partie).iter(_q("p", "sp"))):
            if forme.espace_reserve == "body":
                lignes += forme.lignes
        return "\n".join(lignes).strip()

    def paragraphes_notes(self) -> list[str]:
        """Paragraphes de la note, séparés par une ligne vide."""
        return [p.strip() for p in re.split(r"\n\s*\n", self.notes) if p.strip()]

    def graphiques(self) -> list[Graphique]:
        graphiques: list[Graphique] = []
        for reference in self.racine.iter(_q("c", "chart")):
            ident = reference.get(_q("r", "id"))
            if ident is None:
                continue
            partie = self.pptx.cible(self.partie, ident)
            racine = self.pptx.xml(partie)
            titre_element = racine.find("c:chart/c:title", NS)
            titre = (
                ""
                if titre_element is None
                else normaliser(
                    "".join(t.text or "" for t in titre_element.iter(_q("a", "t")))
                )
            )
            zone = racine.find("c:chart/c:plotArea", NS)
            assert zone is not None, f"{partie} sans zone de tracé"
            types: list[str] = []
            direction = regroupement = None
            series: list[Serie] = []
            for trace in zone:
                balise = _local(trace.tag)
                if not balise.endswith("Chart"):
                    continue
                types.append(balise)
                element_direction = trace.find("c:barDir", NS)
                if element_direction is not None:
                    direction = element_direction.get("val")
                element_regroupement = trace.find("c:grouping", NS)
                if element_regroupement is not None:
                    regroupement = element_regroupement.get("val")
                series += [_serie(ser) for ser in trace.findall("c:ser", NS)]
            classeur = next(
                (
                    r.cible
                    for r in self.pptx.relations(partie)
                    if r.type == REL + "package"
                ),
                None,
            )
            graphiques.append(
                Graphique(
                    partie, titre, types, direction, regroupement, series, classeur
                )
            )
        return graphiques

    def graphique_avec_serie(self, nom: str) -> Graphique:
        for graphique in self.graphiques():
            if nom in graphique.noms_series:
                return graphique
        raise AssertionError(
            f"diapositive {self.numero} : aucun graphique n'a la série « {nom} » "
            f"({[g.noms_series for g in self.graphiques()]})"
        )


def texte_integral(contenu: bytes) -> str:
    """Tout le texte d'une archive OOXML : textes, fins de balises et attributs de chaque partie XML, décodés,
    classeurs embarqués compris."""
    morceaux: list[str] = []
    with zipfile.ZipFile(io.BytesIO(contenu)) as archive:
        for nom in archive.namelist():
            donnees = archive.read(nom)
            if nom.endswith(".xlsx"):
                morceaux.append(texte_integral(donnees))
            elif nom.endswith((".xml", ".rels")):
                for element in ET.fromstring(donnees).iter():
                    morceaux += [element.text or "", element.tail or ""]
                    morceaux += list(element.attrib.values())
            else:
                morceaux.append(donnees.decode("utf-8", errors="replace"))
    return "\n".join(m for m in morceaux if m)


# --- Lecture du .pptx par python-pptx ---------------------------------------------------------------


def types_graphiques_pptx(contenu: bytes) -> list[list[str]]:
    """Types des graphiques de chaque diapositive, relus par python-pptx (noms de `XL_CHART_TYPE`)."""
    from pptx import Presentation

    resultat: list[list[str]] = []
    for diapositive in Presentation(io.BytesIO(contenu)).slides:
        resultat.append(
            [
                str(forme.chart.chart_type.name)
                for forme in diapositive.shapes
                if forme.has_chart
            ]
        )
    return resultat


def categories_pptx(contenu: bytes) -> list[list[list[str]]]:
    """Catégories de chaque graphique de chaque diapositive, relues par python-pptx."""
    from pptx import Presentation

    resultat: list[list[list[str]]] = []
    for diapositive in Presentation(io.BytesIO(contenu)).slides:
        resultat.append(
            [
                [str(c) for trace in forme.chart.plots for c in trace.categories]
                for forme in diapositive.shapes
                if forme.has_chart
            ]
        )
    return resultat


def dimensions_pptx(contenu: bytes) -> tuple[int, int, int]:
    """Nombre de diapositives, largeur et hauteur (EMU), relus par python-pptx."""
    from pptx import Presentation

    presentation = Presentation(io.BytesIO(contenu))
    return (
        len(presentation.slides),
        int(presentation.slide_width or 0),
        int(presentation.slide_height or 0),
    )


@dataclass(frozen=True)
class Proprietes:
    titre: str
    auteur: str
    dernier_modificateur: str
    sujet: str
    mots_cles: str
    commentaires: str
    categorie: str
    statut: str
    creation: datetime | None
    modification: datetime | None
    impression: datetime | None
    revision: int


def proprietes_pptx(contenu: bytes) -> Proprietes:
    """Propriétés du document relues par python-pptx (dates naïves, en UTC)."""
    from pptx import Presentation

    props = Presentation(io.BytesIO(contenu)).core_properties
    creation = props.created
    modification = props.modified
    impression = props.last_printed
    return Proprietes(
        titre=str(props.title),
        auteur=str(props.author),
        dernier_modificateur=str(props.last_modified_by),
        sujet=str(props.subject),
        mots_cles=str(props.keywords),
        commentaires=str(props.comments),
        categorie=str(props.category),
        statut=str(props.content_status),
        creation=creation if isinstance(creation, datetime) else None,
        modification=modification if isinstance(modification, datetime) else None,
        impression=impression if isinstance(impression, datetime) else None,
        revision=int(props.revision),
    )


# --- Couleurs de la feuille de style du site --------------------------------------------------------

_VARIABLE = re.compile(r"(--[a-z0-9-]+)\s*:\s*([^;]+);")


def variables_css(feuille: Path = DOSSIER_SITE / "style.css") -> dict[str, str]:
    """Première définition de chaque variable CSS (thème clair, bloc `:root`)."""
    variables: dict[str, str] = {}
    for nom, valeur in _VARIABLE.findall(feuille.read_text(encoding="utf-8")):
        variables.setdefault(nom, valeur.strip())
    return variables


def hex_variable(nom: str, feuille: Path = DOSSIER_SITE / "style.css") -> str:
    """Valeur hexadécimale (6 chiffres, majuscules, sans `#`) d'une variable de couleur littérale."""
    valeur = variables_css(feuille)[nom]
    assert re.fullmatch(r"#[0-9A-Fa-f]{6}", valeur), f"{nom} : {valeur}"
    return valeur[1:].upper()


def assombrir(hexadecimal: str, proportion: float) -> str:
    """`color-mix(in srgb, <couleur> 85%, black)` avec l'arrondi de `Math.round` (moitié vers le haut)."""
    composantes = [int(hexadecimal[i : i + 2], 16) for i in (0, 2, 4)]
    return "".join(f"{min(255, int(c * proportion + 0.5)):02X}" for c in composantes)


GROUPES_SITE = (
    "CDV",
    "PIN",
    "Activité post projets",
    "TRF",
    "Veille",
    "Activité MASSENA",
    "Activité MEGA",
    "AIE",
    "Activité RUN",
    "Activité diverses",
    "Rituels internes opérationnels",
    "Activité de MANAGEMENT",
    "Rituels internes RH",
    "Gouvernance du département",
)
"""Les 14 groupes d'activité dans l'ordre de la table de SPEC-0001 (« CDV » en tête, comme dans le site)."""


def couleur_groupe(groupe: str, feuille: Path = DOSSIER_SITE / "style.css") -> str:
    """Couleur que le site donne à un groupe : `--groupe-n` de la feuille de style, ton neutre pour « Non classé »."""
    variables = variables_css(feuille)
    if groupe not in GROUPES_SITE:
        return hex_variable("--neutre-non-classe", feuille)
    definition = variables[f"--groupe-{GROUPES_SITE.index(groupe) + 1}"]
    trouve = re.fullmatch(
        r"color-mix\(in srgb, var\((--[a-z-]+)\) (\d+)%, black\)", definition
    )
    assert trouve is not None, definition
    return assombrir(hex_variable(trouve.group(1), feuille), int(trouve.group(2)) / 100)


# --- Divers -----------------------------------------------------------------------------------------


def nom_machine() -> str:
    """Nom de la machine (aucun accès réseau)."""
    return socket.gethostname()


def iterer_cellules_classeur(donnees: bytes) -> Iterator[tuple[str, object, str, bool]]:
    """(feuille!coordonnée, valeur, type de donnée, a un lien hypertexte) de chaque cellule d'un classeur."""
    classeur = load_workbook(io.BytesIO(donnees), data_only=False)
    for feuille in classeur.worksheets:
        for rangee in feuille.iter_rows():
            for cellule in rangee:
                if cellule.value is None:
                    continue
                yield (
                    f"{feuille.title}!{cellule.coordinate}",
                    cellule.value,
                    str(cellule.data_type),
                    getattr(cellule, "hyperlink", None) is not None,
                )


def environnement_compte(monkeypatch: pytest.MonkeyPatch) -> str:
    """Fixe `USER` et `USERNAME` à un nom de compte fictif et le rend."""
    compte = "comptefictifqz"
    monkeypatch.setenv("USER", compte)
    monkeypatch.setenv("USERNAME", compte)
    assert os.environ["USER"] == compte
    return compte
