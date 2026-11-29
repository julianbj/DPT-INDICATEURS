"""SPEC-0010 : relecture par openpyxl d'un classeur produit par le code JS de la page (CA-27, CA-28, CA-29) et
politique de sécurité de contenu inchangée, sans bibliothèque nouvelle (CA-40).

Le classeur est produit à la volée par `node tests/js/spec_0010_produire_classeur.js` (jeu synthétique, faux DOM et
doubles du navigateur, ADR-0005), puis relu ici par openpyxl (ADR-0007, « Testabilité »). Aucun fichier `.xlsx` n'est
versionné : les classeurs sont exclus du dépôt (menace M-10). Node est l'outil de test déclaré dans `mise.toml`.

Fonctionnalité non implémentée à l'écriture de ces tests : ceux du classeur échouent tant que le code n'existe pas.
"""

import io
import re
import shutil
import subprocess
import warnings
import zipfile
from pathlib import Path

import pytest
from fabriques_site import (
    DOSSIER_SITE,
    Pages,
    blocs_style,
    csp,
    empreinte_csp,
    generer_pages,
    jeu_tous_mois_publies,
    scripts_executables,
    versions,
)
from openpyxl import load_workbook
from openpyxl.worksheet.worksheet import Worksheet

RACINE = Path(__file__).resolve().parent.parent
PRODUCTEUR = RACINE / "tests" / "js" / "spec_0010_produire_classeur.js"
FORMULES = ("=1+1", "+1", "-1", "@SOMME(A1)", '=HYPERLINK("http://exemple.invalid")')
SPECIAL = 'a<b>&"c\x01d'
MENTION = "NOMINATIF — usage interne"

Valeur = str | int | float | None


@pytest.fixture(scope="module")
def octets(tmp_path_factory: pytest.TempPathFactory) -> bytes:
    node = shutil.which("node")
    assert node is not None, (
        "node introuvable : lancer les tests par `mise run test` (outil de test de mise.toml)"
    )
    sortie = tmp_path_factory.mktemp("classeur") / "classeur.bin"
    execution = subprocess.run(
        [node, str(PRODUCTEUR), str(sortie)],
        capture_output=True,
        text=True,
        cwd=RACINE,
        timeout=120,
        check=False,
    )
    assert execution.returncode == 0, execution.stderr
    return sortie.read_bytes()


def ouvrir(contenu: bytes) -> Worksheet:
    """Ouvre le classeur ; tout avertissement d'openpyxl devient une erreur (CA-27)."""
    with warnings.catch_warnings():
        warnings.simplefilter("error")
        classeur = load_workbook(io.BytesIO(contenu))
    assert len(classeur.worksheets) == 1
    feuille = classeur.worksheets[0]
    assert isinstance(feuille, Worksheet)
    return feuille


def valeur(brute: object) -> Valeur:
    assert brute is None or isinstance(brute, (str, int, float)), repr(brute)
    assert not isinstance(brute, bool), repr(brute)
    return brute


def lignes(feuille: Worksheet) -> list[list[Valeur]]:
    return [[valeur(c.value) for c in ligne] for ligne in feuille.iter_rows()]


def textes(feuille: Worksheet) -> set[str]:
    return {v for ligne in lignes(feuille) for v in ligne if isinstance(v, str)}


def xml_feuille(contenu: bytes) -> tuple[list[str], str]:
    with zipfile.ZipFile(io.BytesIO(contenu)) as archive:
        return archive.namelist(), archive.read("xl/worksheets/sheet1.xml").decode(
            "utf-8"
        )


# SPEC-0010 CA-27
def test_classeur_produit_par_le_js_relu_par_openpyxl(octets: bytes) -> None:
    with zipfile.ZipFile(io.BytesIO(octets)) as archive:
        assert archive.testzip() is None
        assert {i.compress_type for i in archive.infolist()} == {zipfile.ZIP_STORED}
    feuille = ouvrir(octets)
    valeurs = lignes(feuille)

    assert valeurs[0][0] == MENTION
    contexte = valeurs[1][0]
    assert isinstance(contexte, str)
    assert contexte.startswith(
        "Détail par regroupement (Parent) — aucun filtre — données de "
    )
    entetes = valeurs[2]
    assert entetes[:3] == ["Niveau", "Ligne parente", "Regroupement"]
    assert all(e is None or isinstance(e, str) for e in entetes)
    totaux = [i for i, e in enumerate(entetes) if e == "Total JH"]
    assert len(totaux) >= 2, "Total JH au niveau des regroupements et des activités"

    donnees = valeurs[3:]
    regroupements = [ligne for ligne in donnees if ligne[0] == "Regroupement"]
    activites = [ligne for ligne in donnees if ligne[0] == "Activité"]
    assert len(regroupements) == 1
    assert len(activites) == 6
    assert len(donnees) == 7
    assert "PIN" in regroupements[0]
    assert regroupements[0][totaux[0]] == 6
    for activite in activites:
        assert activite[1] == "PIN"
        assert activite[totaux[1]] == 1
        assert activite[totaux[0]] is None

    for ligne in feuille.iter_rows():
        for cellule in ligne:
            if cellule.value is None:
                continue
            if isinstance(cellule.value, str):
                assert cellule.data_type == "s", cellule.coordinate
            else:
                assert isinstance(cellule.value, (int, float)), cellule.coordinate
                assert cellule.data_type == "n", cellule.coordinate


# SPEC-0010 CA-28
def test_libelles_en_forme_de_formule_relus_comme_des_chaines(octets: bytes) -> None:
    feuille = ouvrir(octets)
    lus = textes(feuille)
    for libelle in FORMULES:
        assert libelle in lus, libelle
    for ligne in feuille.iter_rows():
        for cellule in ligne:
            if cellule.value in FORMULES:
                assert cellule.data_type == "s", cellule.coordinate

    noms, xml = xml_feuille(octets)
    assert "xl/sharedStrings.xml" not in noms
    assert re.search(r"<f[\s>/]", xml) is None
    types = re.findall(r'<c\b[^>]*?\bt="([^"]*)"', xml)
    assert types, "des cellules texte"
    assert set(types) == {"inlineStr"}
    for attributs in re.findall(r"<c\b([^>]*)>\s*<is>", xml):
        assert 't="inlineStr"' in attributs


# SPEC-0010 CA-29
def test_caracteres_speciaux_echappes_et_controle_retire(octets: bytes) -> None:
    lus = textes(ouvrir(octets))
    assert SPECIAL.replace("\x01", "") in lus
    assert not any("\x01" in t for t in lus)
    _, xml = xml_feuille(octets)
    assert "\x01" not in xml


@pytest.fixture
def pages(tmp_path: Path) -> Pages:
    return generer_pages(tmp_path, jeu_tous_mois_publies(), dernier_mois="2026-09")


# SPEC-0010 CA-40
def test_politique_de_securite_de_contenu_inchangee_sans_bibliotheque_nouvelle(
    pages: Pages,
) -> None:
    bibliotheques = versions()
    assert sorted(str(b["nom"]).casefold() for b in bibliotheques) == [
        "chart.js",
        "chartjs-plugin-datalabels",
    ]
    assert sorted(p.name for p in DOSSIER_SITE.glob("*.js")) == [
        "affichage.js",
        "moteur.js",
    ]
    assert sorted(p.name for p in (DOSSIER_SITE / "vendor").glob("*.js")) == sorted(
        str(b["fichier"]) for b in bibliotheques
    )
    attendus = sorted(
        [
            *(
                (DOSSIER_SITE / "vendor" / str(b["fichier"])).read_bytes().decode()
                for b in bibliotheques
            ),
            (DOSSIER_SITE / "moteur.js").read_text(encoding="utf-8"),
            (DOSSIER_SITE / "affichage.js").read_text(encoding="utf-8"),
        ]
    )
    insere_styles = any(bool(b["insere_styles"]) for b in bibliotheques)
    for page in (pages.html_nominatif, pages.html_public):
        politique = csp(page)
        assert set(politique) == {
            "default-src",
            "script-src",
            "style-src",
            "img-src",
            "base-uri",
            "form-action",
        }
        assert politique["default-src"] == ["'none'"]
        assert politique["img-src"] == ["data:"]
        assert politique["base-uri"] == ["'none'"]
        assert politique["form-action"] == ["'none'"]
        scripts = scripts_executables(page)
        assert sorted(scripts) == attendus, "aucun script ni bibliothèque nouvelle"
        assert sorted(politique["script-src"]) == sorted(
            empreinte_csp(s) for s in scripts
        )
        if insere_styles:
            assert politique["style-src"] == ["'unsafe-inline'"]
        else:
            assert politique["style-src"] == [empreinte_csp(blocs_style(page)[0])]
