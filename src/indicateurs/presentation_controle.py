"""SRV-016 — Contrôler la présentation : parties autorisées et scan anti-fuite (SPEC-0011 section 6).

Le contrôle porte sur les octets du `.pptx` produit en mémoire, ceux-là mêmes qui seront écrits.

**Parties autorisées** (M-27, M-28, critère P-3) : seules les parties de la liste ci-dessous sont admises ;
aucune relation de mode `External`, ni dans le `.pptx`, ni dans un classeur embarqué.

**Scan anti-fuite** (M-17, M-28) : mêmes termes, même repli, même comparaison par mot entier et même liste
d'exceptions que la page publique (SRV-009, `antifuite.scanner_zones`). Chaque partie XML est lue sur son
**arbre décodé** (références de caractère décodées) ; le texte des segments d'un même paragraphe (`<a:p>`)
ou d'une même chaîne de classeur (`<si>`, `<is>`) est concaténé avant comparaison. Zones : texte des
diapositives, des notes, des graphiques (catégories, séries, caches, titres) et de chaque partie XML des
classeurs embarqués ; propriétés du document ; attributs `descr` et `title` des propriétés non visuelles des
formes (texte de remplacement). Le texte des autres parties (masques, mises en page, thème…) est aussi
examiné. Les autres attributs, les noms de balises et les noms de parties ne le sont pas.

Un message d'arrêt donne le type de correspondance et la zone, jamais le terme trouvé.
"""

import io
import posixpath
import re
import xml.etree.ElementTree as ET
import zipfile
import zlib
from collections.abc import Iterator, Mapping, Sequence
from typing import NoReturn

from indicateurs import antifuite
from indicateurs.antifuite import ListeExceptions, Zone
from indicateurs.masquage import visible
from indicateurs.modele import ErreurBloquante, LigneFaits

PARTIES_AUTORISEES = tuple(
    re.compile(motif)
    for motif in (
        r"\[Content_Types\]\.xml",
        r"(?:.+/)?_rels/[^/]*\.rels",
        r"ppt/presentation\.xml",
        r"ppt/slides/slide\d+\.xml",
        r"ppt/notesSlides/notesSlide\d+\.xml",
        r"ppt/notesMasters/notesMaster\d+\.xml",
        r"ppt/slideLayouts/slideLayout\d+\.xml",
        r"ppt/slideMasters/slideMaster\d+\.xml",
        r"ppt/theme/theme\d+\.xml",
        r"ppt/charts/chart\d+\.xml",
        r"ppt/embeddings/[^/]+\.xlsx",
        r"docProps/core\.xml",
        r"docProps/app\.xml",
        r"ppt/presProps\.xml",
        r"ppt/viewProps\.xml",
        r"ppt/tableStyles\.xml",
    )
)

_A = "{http://schemas.openxmlformats.org/drawingml/2006/main}"
_S = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
_P = "{http://schemas.openxmlformats.org/presentationml/2006/main}"
_R = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
_REL = "{http://schemas.openxmlformats.org/package/2006/relationships}"
_C = "{http://schemas.openxmlformats.org/drawingml/2006/chart}"
_TYPE_NOTES = (
    "http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide"
)

_CONTENEURS = frozenset({f"{_A}p", f"{_S}si", f"{_S}is"})
"""Paragraphe DrawingML, chaîne partagée et chaîne en ligne d'un classeur : texte concaténé."""
_FEUILLES = frozenset({f"{_A}t", f"{_S}t"})
_SAUT = f"{_A}br"
_PROPRIETES_DOCUMENT = "propriétés du document"
_REMPLACEMENT = "texte de remplacement d'une forme"


def _arreter(type_correspondance: str, zone: str) -> NoReturn:
    raise ErreurBloquante(
        f"Scan anti-fuite de la présentation : correspondance de type « {type_correspondance} » "
        f"dans la zone {zone}. Aucun fichier n'est écrit. Corriger le libellé à la source ; s'il "
        "s'agit d'un mot courant qui est aussi un mot de nom, l'ajouter à la liste d'exceptions."
    )


def _illisible(zone: str) -> ErreurBloquante:
    return ErreurBloquante(
        f"Contrôle de la présentation : {zone} illisible. Aucun fichier n'est écrit."
    )


def _parties(contenu: bytes, zone: str) -> dict[str, bytes]:
    try:
        with zipfile.ZipFile(io.BytesIO(contenu)) as archive:
            return {nom: archive.read(nom) for nom in archive.namelist()}
    # zlib.error : flux deflate corrompu ; NotImplementedError : méthode de compression non prise en charge ;
    # RuntimeError : membre chiffré. Arrêt « illisible » sans trace d'exécution.
    except (
        zipfile.BadZipFile,
        zipfile.LargeZipFile,
        KeyError,
        ValueError,
        zlib.error,
        NotImplementedError,
        RuntimeError,
    ):
        raise _illisible(zone) from None


def _xml(donnees: bytes, zone: str) -> ET.Element:
    try:
        return ET.fromstring(donnees)
    except ET.ParseError:
        raise _illisible(zone) from None


# --- Parties autorisées -----------------------------------------------------------------------------


def _relations_externes(parties: Mapping[str, bytes], zone: str) -> bool:
    for nom, donnees in parties.items():
        if not nom.endswith(".rels"):
            continue
        for relation in _xml(donnees, zone).iter(f"{_REL}Relationship"):
            if relation.get("TargetMode") == "External":
                return True
    return False


def controler_parties(parties: Mapping[str, bytes]) -> None:
    """Liste d'autorisation des parties ; aucune relation externe, classeurs embarqués compris."""
    for nom in parties:
        if not any(motif.fullmatch(nom) for motif in PARTIES_AUTORISEES):
            raise ErreurBloquante(
                f"Contrôle de la présentation : partie hors liste d'autorisation ({visible(nom)}). "
                "Aucun fichier n'est écrit."
            )
    if _relations_externes(parties, "relations"):
        raise ErreurBloquante(
            "Contrôle de la présentation : relation de mode External. Aucun fichier n'est écrit."
        )
    for nom, donnees in parties.items():
        if nom.endswith(".xlsx") and _relations_externes(
            _parties(donnees, f"classeur embarqué {nom}"), f"classeur embarqué {nom}"
        ):
            raise ErreurBloquante(
                "Contrôle de la présentation : relation de mode External dans un classeur embarqué. "
                "Aucun fichier n'est écrit."
            )


# --- Zones ------------------------------------------------------------------------------------------


def _texte_conteneur(element: ET.Element) -> str:
    morceaux: list[str] = []
    for descendant in element.iter():
        if descendant.tag in _FEUILLES:
            morceaux.append(descendant.text or "")
        elif descendant.tag == _SAUT:
            morceaux.append("\n")
    return "".join(morceaux)


def textes(racine: ET.Element) -> Iterator[str]:
    """Textes d'un arbre XML décodé : un texte par paragraphe ou chaîne (segments concaténés), puis chaque
    texte hors paragraphe."""

    def parcourir(element: ET.Element) -> Iterator[str]:
        if element.tag in _CONTENEURS:
            yield _texte_conteneur(element)
        else:
            if element.text and element.text.strip():
                yield element.text
            for enfant in element:
                yield from parcourir(enfant)
        if element.tail and element.tail.strip():
            yield element.tail

    yield from parcourir(racine)


def textes_de_remplacement(racine: ET.Element) -> Iterator[str]:
    """Attributs `descr` et `title` des propriétés non visuelles (`cNvPr`) des formes."""
    for element in racine.iter():
        if element.tag.rsplit("}", 1)[-1] == "cNvPr":
            for attribut in ("descr", "title"):
                valeur = element.get(attribut)
                if valeur:
                    yield valeur


def _relations(parties: Mapping[str, bytes], partie: str) -> dict[str, tuple[str, str]]:
    """Relations d'une partie : identifiant → (type, partie cible résolue)."""
    dossier, nom = posixpath.split(partie)
    rels = posixpath.join(dossier, "_rels", nom + ".rels")
    if rels not in parties:
        return {}
    resultat: dict[str, tuple[str, str]] = {}
    for relation in _xml(parties[rels], "relations").iter(f"{_REL}Relationship"):
        cible = relation.get("Target", "")
        cible = (
            cible[1:]
            if cible.startswith("/")
            else posixpath.normpath(posixpath.join(dossier, cible))
        )
        resultat[relation.get("Id", "")] = (relation.get("Type", ""), cible)
    return resultat


def noms_de_zones(parties: Mapping[str, bytes]) -> dict[str, str]:
    """Partie → nom de zone : diapositive n, ses notes, ses graphiques et leurs classeurs embarqués."""
    zones = {
        "docProps/core.xml": _PROPRIETES_DOCUMENT,
        "docProps/app.xml": _PROPRIETES_DOCUMENT,
    }
    presentation = "ppt/presentation.xml"
    if presentation not in parties:
        return zones
    relations = _relations(parties, presentation)
    liste = _xml(parties[presentation], "présentation").find(f"{_P}sldIdLst")
    identifiants = [] if liste is None else liste.findall(f"{_P}sldId")
    for numero, identifiant in enumerate(identifiants, start=1):
        _, diapositive = relations.get(identifiant.get(f"{_R}id", ""), ("", ""))
        if diapositive not in parties:
            continue
        zone = f"diapositive {numero}"
        zones[diapositive] = zone
        relations_diapositive = _relations(parties, diapositive)
        for type_relation, cible in relations_diapositive.values():
            if type_relation == _TYPE_NOTES:
                zones.setdefault(cible, f"{zone}, notes")
        graphiques = [
            element.get(f"{_R}id", "")
            for element in _xml(parties[diapositive], zone).iter(f"{_C}chart")
        ]
        for rang, ident in enumerate(graphiques, start=1):
            _, graphique = relations_diapositive.get(ident, ("", ""))
            zones.setdefault(graphique, f"{zone}, graphique {rang}")
            for _, cible in _relations(parties, graphique).values():
                if cible.endswith(".xlsx"):
                    zones.setdefault(
                        cible, f"{zone}, graphique {rang}, classeur embarqué"
                    )
    return zones


def _zones_xml(donnees: bytes, zone: str) -> Iterator[Zone]:
    racine = _xml(donnees, zone)
    for texte in textes(racine):
        yield Zone(zone, texte, code=False)
    for texte in textes_de_remplacement(racine):
        yield Zone(f"{zone}, {_REMPLACEMENT}", texte, code=False)


def zones(parties: Mapping[str, bytes]) -> Iterator[Zone]:
    noms = noms_de_zones(parties)
    for nom, donnees in parties.items():
        zone = noms.get(nom, f"partie {visible(nom)}")
        if nom.endswith(".xlsx"):
            if not zone.endswith("classeur embarqué"):
                zone = f"{zone}, classeur embarqué"
            for interne, octets in _parties(donnees, zone).items():
                if interne.endswith(".xml"):
                    sous_zone = (
                        f"{zone}, propriétés"
                        if interne.startswith("docProps/")
                        else zone
                    )
                    yield from _zones_xml(octets, sous_zone)
        elif nom.endswith(".xml"):
            yield from _zones_xml(donnees, zone)


# --- Contrôle ---------------------------------------------------------------------------------------


def controler(
    contenu: bytes, table: Sequence[LigneFaits], exceptions: ListeExceptions
) -> int:
    """SRV-016 : parties autorisées puis scan ; rend le nombre de correspondances neutralisées."""
    parties = _parties(contenu, "archive de la présentation")
    controler_parties(parties)
    return antifuite.scanner_zones(zones(parties), table, exceptions, _arreter)
