"""SPEC-0011 : contrôles du fichier produit — scan anti-fuite, formules et liens, propriétés, parties
autorisées (CA-36 à CA-39, CA-42 à CA-46 ; M-17, M-22, M-27, M-28).

Doubles : `indicateurs.presentation.composer` (SRV-015) est enveloppé pour altérer le `.pptx` en mémoire
avant le scan (aides : `alterer_presentation`, `reecrire_zip`). Liste d'exceptions : toujours un fichier fictif
sous la racine temporaire du test.
Interface : docstring de `tests/conftest.py`, section SPEC-0011.
Fonctionnalité non implémentée à l'écriture de ces tests : ils échouent tant que le code n'existe pas.
"""

import io
import re
import xml.etree.ElementTree as ET
import zipfile
from collections.abc import Callable
from datetime import UTC
from pathlib import Path

import pytest
from fabriques import DUPONT, MARTIN, Cellule, Chemins, Execution, construire
from fabriques_presentation import (
    EQUIPE,
    HORLOGE_PPT,
    TYPES_CORRESPONDANCE,
    Modification,
    Pptx,
    Produite,
    ajouter_segments_apres,
    alterer_presentation,
    categories_pptx,
    environnement_compte,
    fichiers,
    fixer_descr,
    forcer_chaines,
    inserer_avant,
    iterer_cellules_classeur,
    jeu_complet,
    jeu_ppt,
    lancer_presentation,
    ligne,
    modifier_classeur,
    nom_machine,
    normaliser,
    periode,
    produire_presentation,
    proprietes_pptx,
    reecrire_zip,
    remplacer_motif,
    remplacer_texte,
)
from fabriques_site import cle_exceptions, ecrire_exceptions

NOM = DUPONT.nom  # « Dupont, Jeanne »
TITRE_DOCUMENT = "Indicateurs Département d'Architecture"


@pytest.fixture(scope="module")
def complet_09(tmp_path_factory: pytest.TempPathFactory) -> Produite:
    return produire_presentation(
        tmp_path_factory.mktemp("complet_09"), jeu_complet(), mois="2026-09"
    )


def _arret_sans_fichier(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    alteration: Callable[[bytes], bytes],
) -> Execution:
    """Lance la commande sur le jeu complet avec le `.pptx` altéré ; vérifie l'arrêt sans fichier écrit."""
    appels = alterer_presentation(monkeypatch, alteration)
    chemins = construire(jeu_complet(), tmp_path / "sources")
    sortie = tmp_path / "sortie_test"

    execution = lancer_presentation(chemins, sortie, mois="2026-09")

    assert appels, "composer n'a pas été appelé par attribut du module"
    assert execution.code != 0, "l'altération n'a pas arrêté la commande"
    assert fichiers(sortie) == {}, sorted(fichiers(sortie))
    return execution


def _sans_terme(execution: Execution, *termes: str) -> None:
    tout = execution.tout.casefold()
    for terme in termes:
        for morceau in re.findall(r"[^\W\d_]{3,}|\w+_\w+", terme):
            assert morceau.casefold() not in tout, f"terme cité : {morceau}"


def _type_cite(execution: Execution) -> None:
    message = normaliser(execution.erreur)
    assert any(t in message for t in TYPES_CORRESPONDANCE), message


def _diapositive(contenu: bytes, numero: int) -> str:
    return Pptx(contenu).diapositive(numero).partie


def _notes(contenu: bytes, numero: int) -> str:
    partie = Pptx(contenu).diapositive(numero).partie_notes()
    assert partie is not None, f"diapositive {numero} sans notes"
    return partie


def _graphique(contenu: bytes, numero: int, rang: int) -> str:
    return Pptx(contenu).diapositive(numero).graphiques()[rang - 1].partie


def _classeur(contenu: bytes, numero: int, rang: int) -> str:
    classeur = Pptx(contenu).diapositive(numero).graphiques()[rang - 1].classeur
    assert classeur is not None, "graphique sans classeur embarqué"
    return classeur


def _sur_partie(
    localiser: Callable[[bytes], str], modification: Modification
) -> Callable[[bytes], bytes]:
    def alterer(contenu: bytes) -> bytes:
        return reecrire_zip(contenu, {localiser(contenu): modification})

    return alterer


INJECTIONS: dict[str, tuple[Callable[[bytes], bytes], tuple[str, ...]]] = {
    "titre": (
        _sur_partie(
            lambda c: _diapositive(c, 2), inserer_avant("Répartition", NOM + " ")
        ),
        ("diapositive 2",),
    ),
    "note": (
        _sur_partie(lambda c: _notes(c, 2), inserer_avant("À compléter", NOM + " ")),
        ("diapositive 2", "notes"),
    ),
    "categorie_de_graphique": (
        _sur_partie(
            lambda c: _graphique(c, 2, 1),
            remplacer_texte("<c:v>CDV 1</c:v>", f"<c:v>{NOM}</c:v>"),
        ),
        ("diapositive 2", "graphique"),
    ),
    "cellule_du_classeur_embarque": (
        _sur_partie(
            lambda c: _classeur(c, 2, 1),
            modifier_classeur(remplacer_motif(r">CDV 1<", lambda _: f">{NOM}<")),
        ),
        ("classeur embarqué",),
    ),
    "propriete_du_document": (
        _sur_partie(
            lambda _: "docProps/core.xml",
            remplacer_motif(r"(<dc:title>)", lambda m: m.group(1) + NOM + " "),
        ),
        ("propriétés du document",),
    ),
}


# SPEC-0011 CA-36
@pytest.mark.parametrize("zone", list(INJECTIONS))
def test_nom_injecte_arrete_la_commande(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, zone: str
) -> None:
    alteration, mots_de_zone = INJECTIONS[zone]

    execution = _arret_sans_fichier(tmp_path, monkeypatch, alteration)

    message = normaliser(execution.erreur).casefold()
    for mot in mots_de_zone:
        assert mot in message, (zone, execution.erreur)
    _type_cite(execution)
    _sans_terme(execution, NOM, DUPONT.ident)


def _jeu_martin() -> tuple[
    list[dict[str, Cellule]], list[tuple[Cellule, Cellule, Cellule]]
]:
    """Jeu complet et un objet de coût budgété `SUIVI MARTIN` : `martin` est un mot du nom de MARTIN."""
    saisies = [
        *jeu_complet().saisies,
        ligne(MARTIN, "2026-09", objet="SUIVI MARTIN", interne=2.0),
    ]
    budget: list[tuple[Cellule, Cellule, Cellule]] = [
        ("ARCURB", "100 JH", "20 JH"),
        ("ISGOVE", "60 JH", None),
        ("SUIVI MARTIN", "12 JH", None),
    ]
    return saisies, budget


# SPEC-0011 CA-37
def test_mot_de_la_liste_d_exceptions_neutralise(tmp_path: Path) -> None:
    saisies, budget = _jeu_martin()
    chemins = construire(jeu_ppt(saisies, budget), tmp_path / "sources")
    sortie = tmp_path / "sortie_test"

    # Témoin : sans la liste d'exceptions, le mot `martin` arrête la commande.
    temoin = lancer_presentation(chemins, sortie, mois="2026-09")
    assert temoin.code != 0, (
        "le libellé n'atteint pas la présentation : témoin invalide"
    )
    assert "mot d'un nom" in normaliser(temoin.erreur), temoin.erreur
    assert fichiers(sortie) == {}

    ecrire_exceptions(chemins, {cle_exceptions(): ["martin"]})
    execution = lancer_presentation(chemins, sortie, mois="2026-09")

    assert execution.code == 0, execution.erreur
    lignes = [t for t in execution.sortie.splitlines() if "neutralisée" in t.casefold()]
    assert lignes, execution.sortie
    compte = re.search(r"(\d+)\s*$", lignes[-1])
    assert compte is not None and int(compte.group(1)) >= 1, lignes
    assert "martin" not in execution.tout.casefold()


HOSTILES_CA38 = ("=1+1", "+1", "-1", "@A1")
HOSTILES_CA42 = (
    *HOSTILES_CA38,
    "{=1+1}",
    "http://exemple.invalid",
    "mailto:a@exemple.invalid",
    "external:c:\\x",
)


def _produire_hostiles(racine: Path, libelles: tuple[str, ...]) -> Produite:
    """Chaque libellé hostile est un objet de coût budgété (10 JH) consommé en septembre : il devient une
    catégorie du graphique de la diapositive 5 et une cellule de son classeur embarqué."""
    saisies = [
        *(ligne(qui, "2026-09", interne=1.0) for qui in EQUIPE),
        *(
            ligne(EQUIPE[rang % 3], "2026-09", objet=libelle, interne=1.0 + rang)
            for rang, libelle in enumerate(libelles)
        ),
    ]
    budget: list[tuple[Cellule, Cellule, Cellule]] = [
        (libelle, "10 JH", None) for libelle in libelles
    ]
    return produire_presentation(
        racine, jeu_ppt(saisies, budget), mois="2026-09", chaines_forcees=True
    )


def _verifier_classeurs(produite: Produite, libelles: tuple[str, ...]) -> None:
    pptx = produite.pptx
    classeurs = pptx.classeurs()
    assert classeurs, "aucun classeur embarqué"
    chaines: set[str] = set()
    for nom, donnees in classeurs.items():
        for coordonnee, valeur, type_donnee, lien in iterer_cellules_classeur(donnees):
            assert type_donnee != "f", f"{nom} {coordonnee} : formule {valeur!r}"
            assert not lien, f"{nom} {coordonnee} : lien hypertexte"
            if type_donnee == "s":
                chaines.add(str(valeur))
        with zipfile.ZipFile(io.BytesIO(donnees)) as interne:
            for partie in interne.namelist():
                contenu = interne.read(partie)
                if partie.endswith(".rels"):
                    assert b'TargetMode="External"' not in contenu, f"{nom} {partie}"
                if partie.startswith("xl/worksheets/") and partie.endswith(".xml"):
                    feuille = ET.fromstring(contenu)
                    assert not list(
                        feuille.iter(
                            "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}f"
                        )
                    ), f"{nom} {partie} : formule"
                    assert not list(
                        feuille.iter(
                            "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}hyperlink"
                        )
                    ), f"{nom} {partie} : lien"
    manquants = [x for x in libelles if x not in chaines]
    assert not manquants, f"libellés absents des classeurs, ou modifiés : {manquants}"
    for nom in pptx.parties:
        if nom.endswith(".rels"):
            assert b'TargetMode="External"' not in pptx.parties[nom], nom


# SPEC-0011 CA-38
def test_libelles_commencant_par_un_signe_restent_des_chaines(tmp_path: Path) -> None:
    produite = _produire_hostiles(tmp_path, HOSTILES_CA38)

    _verifier_classeurs(produite, HOSTILES_CA38)
    categories = [
        c for graphique in categories_pptx(produite.contenu)[4] for c in graphique
    ]
    for libelle in HOSTILES_CA38:
        assert libelle in categories, (libelle, categories)


# SPEC-0011 CA-42
def test_libelles_hostiles_ni_formule_ni_lien(tmp_path: Path) -> None:
    produite = _produire_hostiles(tmp_path, HOSTILES_CA42)

    _verifier_classeurs(produite, HOSTILES_CA42)
    categories = [
        c for graphique in categories_pptx(produite.contenu)[4] for c in graphique
    ]
    for libelle in HOSTILES_CA42:
        assert libelle in categories, (libelle, categories)


def _interdits_des_proprietes(compte: str) -> list[str]:
    interdits = ["python-pptx", compte]
    machine = nom_machine()
    if len(machine) >= 3:
        interdits.append(machine)
    return interdits


def _societe_et_responsable_vides(app: bytes, ou: str) -> None:
    racine = ET.fromstring(app)
    for element in racine.iter():
        if element.tag.rsplit("}", 1)[-1] in ("Company", "Manager"):
            assert not (element.text or "").strip(), (
                f"{ou} : {element.tag} = {element.text}"
            )


# SPEC-0011 CA-39
def test_proprietes_du_document_fixees_par_l_outil(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    compte = environnement_compte(monkeypatch)
    produite = produire_presentation(tmp_path, jeu_complet(), mois="2026-09")

    proprietes = proprietes_pptx(produite.contenu)
    assert proprietes.titre == f"{TITRE_DOCUMENT} — {periode('2026-09', False)}"
    assert proprietes.auteur == TITRE_DOCUMENT
    assert proprietes.dernier_modificateur == TITRE_DOCUMENT
    instant = HORLOGE_PPT.astimezone(UTC).replace(tzinfo=None)
    assert proprietes.creation == instant, proprietes.creation
    assert proprietes.modification == instant, proprietes.modification
    assert proprietes.revision == 1
    assert proprietes.sujet == ""
    assert proprietes.mots_cles == ""
    assert proprietes.commentaires == ""
    assert proprietes.categorie == ""
    assert proprietes.statut == ""
    assert proprietes.impression is None

    pptx = produite.pptx
    for partie in ("docProps/core.xml", "docProps/app.xml"):
        texte = pptx.parties[partie].decode("utf-8").casefold()
        for interdit in _interdits_des_proprietes(compte):
            assert interdit.casefold() not in texte, (partie, interdit)
    _societe_et_responsable_vides(pptx.parties["docProps/app.xml"], "docProps/app.xml")


# SPEC-0011 CA-43
def test_proprietes_des_classeurs_embarques(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    compte = environnement_compte(monkeypatch)
    produite = produire_presentation(tmp_path, jeu_complet(), mois="2026-09")

    classeurs = produite.pptx.classeurs()
    assert classeurs
    for nom, donnees in classeurs.items():
        with zipfile.ZipFile(io.BytesIO(donnees)) as interne:
            for partie in ("docProps/core.xml", "docProps/app.xml"):
                if partie not in interne.namelist():
                    continue
                contenu = interne.read(partie)
                texte = contenu.decode("utf-8").casefold()
                for interdit in _interdits_des_proprietes(compte):
                    assert interdit.casefold() not in texte, (nom, partie, interdit)
                if partie.endswith("app.xml"):
                    _societe_et_responsable_vides(contenu, f"{nom} {partie}")


AUTORISEES = (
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


# SPEC-0011 CA-44
def test_seules_les_parties_autorisees(complet_09: Produite) -> None:
    pptx = complet_09.pptx
    hors_liste = [
        n for n in pptx.parties if not any(re.fullmatch(m, n) for m in AUTORISEES)
    ]
    assert hors_liste == [], hors_liste
    for nom in pptx.parties:
        bas = nom.casefold()
        assert not bas.startswith(("docprops/thumbnail", "customxml/", "ppt/media/"))
        assert bas != "docprops/custom.xml"
        assert (
            "comment" not in bas and "vbaproject" not in bas and "oleobject" not in bas
        )
        if nom.endswith(".rels"):
            assert b'TargetMode="External"' not in pptx.parties[nom], nom
    assert not any(
        n.startswith("ppt/embeddings/") and not n.endswith(".xlsx")
        for n in pptx.parties
    )


# SPEC-0011 CA-44
@pytest.mark.parametrize(
    "partie",
    ["customXml/item1.xml", "docProps/custom.xml", "ppt/media/image1.png"],
)
def test_partie_hors_liste_arrete_la_commande(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, partie: str
) -> None:
    contenu = b"<?xml version='1.0'?><x/>" if partie.endswith(".xml") else b"\x89PNG"

    _arret_sans_fichier(
        tmp_path,
        monkeypatch,
        lambda pptx: reecrire_zip(pptx, ajouts={partie: contenu}),
    )


# SPEC-0011 CA-45
@pytest.mark.parametrize(
    "terme", [DUPONT.nom, DUPONT.ident], ids=["nom_complet", "identifiant"]
)
def test_texte_de_remplacement_d_une_forme_examine(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, terme: str
) -> None:
    execution = _arret_sans_fichier(
        tmp_path,
        monkeypatch,
        _sur_partie(lambda c: _diapositive(c, 3), fixer_descr(terme)),
    )

    message = normaliser(execution.erreur).casefold()
    assert "diapositive 3" in message, execution.erreur
    assert "remplacement" in message, execution.erreur
    _sans_terme(execution, DUPONT.nom, DUPONT.ident)


# SPEC-0011 CA-46
@pytest.mark.parametrize(
    "alteration",
    [
        _sur_partie(
            lambda c: _notes(c, 2),
            ajouter_segments_apres("À compléter", [" Du", "pont"]),
        ),
        _sur_partie(
            lambda c: _diapositive(c, 2), inserer_avant("Répartition", "&#x44;upont ")
        ),
    ],
    ids=["segments_coupes_dans_une_note", "reference_de_caractere_dans_un_titre"],
)
def test_nom_coupe_ou_encode_arrete_la_commande(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    alteration: Callable[[bytes], bytes],
) -> None:
    execution = _arret_sans_fichier(tmp_path, monkeypatch, alteration)

    _sans_terme(execution, DUPONT.nom)


def test_le_jeu_complet_contient_dupont() -> None:
    """Garde-fou des injections : DUPONT est bien un collaborateur de la table nominative du jeu complet."""
    assert DUPONT in EQUIPE
    assert any(s["Nom"] == DUPONT.nom for s in jeu_complet().saisies)


def test_forcer_chaines_garde_les_libelles(tmp_path: Path) -> None:
    """Garde-fou des sources : `=1+1` est relu comme texte dans le classeur de charges réécrit."""
    from openpyxl import load_workbook

    jeu = jeu_ppt([ligne(qui, "2026-09", objet="=1+1") for qui in EQUIPE])
    chemins: Chemins = construire(jeu, tmp_path)
    forcer_chaines(chemins, jeu)
    feuille = load_workbook(chemins.charges).worksheets[0]
    valeurs = [
        (c.value, c.data_type)
        for rangee in feuille.iter_rows()
        for c in rangee
        if c.value == "=1+1"
    ]
    assert valeurs and all(t == "s" for _, t in valeurs), valeurs
