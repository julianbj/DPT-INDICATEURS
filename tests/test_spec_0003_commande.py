"""SPEC-0003 : commande, dossier de sortie, identification de la version et traçabilité (CA-1 à CA-12, CA-54 à
CA-56), et ECR-001 RN-4.

Révision du 2026-11-13 (ADR-0006) : les pages examinées viennent d'un jeu dont tous les mois sont publiés
(sinon la page publique serait vide) ; CA-2 couvre aussi les indicateurs publics et le contrôle d'absence des
mois non publiés, sur le jeu de CA-59.
"""

import hashlib
import html
import importlib
import io
import re
import subprocess
import tomllib
from collections.abc import Callable
from contextlib import redirect_stderr, redirect_stdout
from dataclasses import replace
from datetime import datetime
from html.parser import HTMLParser
from pathlib import Path

import pytest
from fabriques import (
    NOM_BUDGET,
    NOM_CHARGES,
    NOM_PLANIF,
    Chemins,
    Jeu,
    construire,
    contient_entier_isole,
    fuites,
    produire,
)
from fabriques_site import (
    RACINE_DEPOT,
    Json,
    Pages,
    alterer_bloc_public,
    blocs_style,
    copier_site,
    fausser_lignes_projet_publiques,
    fichiers,
    generer_pages,
    hors_scripts,
    jeu_mois_non_publie,
    jeu_tous_mois_publies,
    lancer_site,
    modifier_bibliotheque,
    nom_page,
    textes,
)

NOMINATIF_09 = nom_page("nominatif", "2026-09")
PUBLIC_09 = nom_page("public", "2026-09")
NOMINATIF_08 = nom_page("nominatif", "2026-08")
PUBLIC_08 = nom_page("public", "2026-08")


@pytest.fixture
def pages(tmp_path: Path) -> Pages:
    """Les deux pages du jeu cohérent de SPEC-0001, tous mois publiés (dernier mois 2026-09)."""
    return generer_pages(tmp_path, jeu_tous_mois_publies(), dernier_mois="2026-09")


def _titre(page: str) -> str:
    trouve = re.search(r"<title>(.*?)</title>", page, re.DOTALL | re.IGNORECASE)
    assert trouve is not None, "balise <title> absente"
    return html.unescape(trouve.group(1)).strip()


# --- Commande et dossier de sortie --------------------------------------------------------------------


# SPEC-0003 CA-1
def test_deux_pages_ecrites_dans_le_dossier_de_sortie(
    chemins: Chemins, tmp_path: Path
) -> None:
    sortie = tmp_path / "sortie_test"
    execution = lancer_site(chemins, sortie)

    assert execution.code == 0, execution.erreur
    assert sorted(fichiers(sortie)) == [NOMINATIF_09, PUBLIC_09]


def _sources(tmp_path: Path, jeu_sources: Jeu | None = None) -> Chemins:
    """Jeu de CA-59 (2026-08 publié, 2026-09 non publié), sauf jeu fourni."""
    return construire(jeu_sources or jeu_mois_non_publie(), tmp_path / "sources")


def _erreur_spec0001(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Chemins:
    sources = jeu_mois_non_publie()
    sources.saisies[0] = {**sources.saisies[0], "Nb JH interne": "deux"}
    return _sources(tmp_path, sources)


def _erreur_spec0002(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Chemins:
    from indicateurs.modele import ErreurBloquante

    def refuser(*_: object) -> None:
        raise ErreurBloquante("contrôle des indicateurs en échec (test)")

    monkeypatch.setattr("indicateurs.generation.controler_indicateurs", refuser)
    return _sources(tmp_path)


def _erreur_indicateurs_publics(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> Chemins:
    # Lignes projet publiques faussées de 0,1 JH : contrôle de cohérence des indicateurs publics (CA-78).
    fausser_lignes_projet_publiques(monkeypatch, mois_non_publie="2026-09")
    return _sources(tmp_path)


def _erreur_egalite(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Chemins:
    fausser_composition(monkeypatch)
    return _sources(tmp_path)


def _erreur_absence(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Chemins:
    # Une borne de période publique sur 2026-09, mois non publié : contrôle d'absence (CA-79).
    def borne_non_publiee(contenu: Json) -> None:
        contenu["meta"]["periode"]["dernier"] = "2026-09"

    alterer_bloc_public(monkeypatch, borne_non_publiee)
    return _sources(tmp_path)


def _erreur_empreinte(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Chemins:
    site = copier_site(tmp_path, monkeypatch)
    modifier_bibliotheque(site, "chart.js", b" ", mettre_a_jour_empreinte=False)
    return _sources(tmp_path)


def _erreur_scan(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Chemins:
    # Saisie de 2026-08, mois publié : le libellé figure dans la page publique et le scan le voit.
    sources = jeu_mois_non_publie()
    assert sources.saisies[2]["MOIS"] == 8.0
    sources.saisies[2] = {**sources.saisies[2], "Activité": "Suivi Zqcx"}
    return _sources(tmp_path, sources)


def fausser_composition(monkeypatch: pytest.MonkeyPatch, ecart: float = 1.0) -> None:
    """Remplace SRV-006 par une composition dont la première ligne publique a `ecart` JH interne de trop."""
    publique = importlib.import_module("indicateurs.publique")
    originale = publique.composer_publique

    def faussee(table: object, *arguments: object, **options: object) -> object:
        resultat = originale(table, *arguments, **options)
        premiere = resultat.lignes[0]
        lignes = [
            replace(premiere, jh_interne=premiere.jh_interne + ecart),
            *resultat.lignes[1:],
        ]
        return replace(resultat, lignes=lignes)

    monkeypatch.setattr(publique, "composer_publique", faussee)


# SPEC-0003 CA-2
@pytest.mark.parametrize(
    "provoquer",
    [
        _erreur_spec0001,
        _erreur_spec0002,
        _erreur_indicateurs_publics,
        _erreur_egalite,
        _erreur_absence,
        _erreur_empreinte,
        _erreur_scan,
    ],
    ids=[
        "spec-0001",
        "spec-0002",
        "indicateurs-publics",
        "egalite",
        "absence-mois-non-publies",
        "empreinte",
        "scan",
    ],
)
def test_erreur_bloquante_laisse_le_dossier_de_sortie_inchange(
    provoquer: Callable[[Path, pytest.MonkeyPatch], Chemins],
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    temoin = lancer_site(
        construire(jeu_mois_non_publie(), tmp_path / "temoin"),
        tmp_path / "sortie_temoin",
    )
    assert temoin.code == 0, f"génération témoin en échec : {temoin.erreur}"
    chemins = provoquer(tmp_path, monkeypatch)
    sortie = tmp_path / "sortie_test"
    for relatif, contenu in (
        (NOMINATIF_08, "ancien nominatif"),
        (PUBLIC_08, "ancien public"),
    ):
        (sortie / relatif).parent.mkdir(parents=True, exist_ok=True)
        (sortie / relatif).write_text(contenu, encoding="utf-8")
    avant = fichiers(sortie)

    execution = lancer_site(chemins, sortie)

    assert execution.code != 0
    assert fichiers(sortie) == avant


# SPEC-0003 CA-3
def test_seconde_generation_remplace_les_pages_du_mois_seulement(
    chemins: Chemins, tmp_path: Path
) -> None:
    sortie = tmp_path / "sortie_test"
    assert lancer_site(chemins, sortie).code == 0
    premiere = fichiers(sortie)
    (sortie / NOMINATIF_08).write_text("page d'un autre mois", encoding="utf-8")

    plus_tard = datetime(2026, 11, 14, 9, 30).astimezone()
    assert lancer_site(chemins, sortie, maintenant=plus_tard).code == 0

    seconde = fichiers(sortie)
    assert sorted(seconde) == sorted([NOMINATIF_08, NOMINATIF_09, PUBLIC_09])
    assert seconde[NOMINATIF_08] == b"page d'un autre mois"
    for relatif in (NOMINATIF_09, PUBLIC_09):
        assert seconde[relatif] != premiere[relatif]
        assert "14/11/2026 à 09:30" in textes(seconde[relatif].decode("utf-8"))


# SPEC-0003 CA-4
def test_rapport_donne_chemin_taille_et_empreinte_sans_nom(pages: Pages) -> None:
    execution = pages.execution
    for page in (pages.nominative, pages.publique):
        contenu = page.read_bytes()
        assert page.name in execution.sortie
        assert contient_entier_isole(execution.sortie, len(contenu))
        assert hashlib.sha256(contenu).hexdigest() in execution.sortie
    assert fuites(execution.tout) == []


# SPEC-0003 CA-5
def test_page_trop_lourde_avertit_sans_bloquer(
    chemins: Chemins, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("indicateurs.livrables.SEUIL_TAILLE_OCTETS", 1000)
    sortie = tmp_path / "sortie_test"

    execution = lancer_site(chemins, sortie)

    assert execution.code == 0, execution.erreur
    for version, relatif in (("nominatif", NOMINATIF_09), ("public", PUBLIC_09)):
        taille = (sortie / relatif).stat().st_size
        lignes = [
            ligne
            for ligne in execution.erreur.splitlines()
            if contient_entier_isole(ligne, taille)
        ]
        assert lignes, f"aucun avertissement avec la taille de la page {version}"
        assert any(version in ligne.casefold() for ligne in lignes)


def _git(*arguments: str) -> int:
    return subprocess.run(
        ["git", *arguments],
        cwd=RACINE_DEPOT,
        capture_output=True,
        timeout=60,
        check=False,
    ).returncode


# SPEC-0003 CA-6
def test_dossier_de_sortie_ignore_par_git() -> None:
    for chemin in ("sortie/", "sortie/nominatif/x.html", "sortie/public/x.html"):
        assert _git("check-ignore", "-q", "--no-index", chemin) == 0, chemin


class _Ressources(HTMLParser):
    """Relève les attributs `src` et `href` et les attributs `style` des balises."""

    def __init__(self) -> None:
        super().__init__()
        self.liens: list[str] = []
        self.styles: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        for nom, valeur in attrs:
            if nom in ("src", "href"):
                self.liens.append(valeur or "")
            elif nom == "style":
                self.styles.append(valeur or "")


# SPEC-0003 CA-7
def test_aucune_ressource_externe(pages: Pages) -> None:
    for page in (pages.html_nominatif, pages.html_public):
        analyseur = _Ressources()
        analyseur.feed(page)
        assert [lien for lien in analyseur.liens if not lien.startswith("#")] == []
        css = "\n".join(blocs_style(page) + analyseur.styles)
        assert "@import" not in css.casefold()
        for argument in re.findall(r"url\(\s*['\"]?([^'\")\s]*)", css, re.IGNORECASE):
            assert argument.startswith("data:"), argument


# --- Identification de la version (M-18) --------------------------------------------------------------


# SPEC-0003 CA-8
def test_noms_de_fichiers_distincts_par_version(pages: Pages) -> None:
    assert "NOMINATIF" in pages.nominative.name
    assert "PUBLIC" not in pages.nominative.name
    assert "PUBLIC" in pages.publique.name
    assert "NOMINATIF" not in pages.publique.name
    assert pages.nominative.parent.name == "nominatif"
    assert pages.publique.parent.name == "public"
    assert pages.nominative.parent != pages.publique.parent


# SPEC-0003 CA-9
def test_bandeau_et_titre_disent_la_version(pages: Pages) -> None:
    assert "NOMINATIF — usage interne" in html.unescape(
        hors_scripts(pages.html_nominatif)
    )
    assert _titre(pages.html_nominatif) == (
        "Indicateurs Département d'Architecture (nominatif)"
    )
    assert "NOMINATIF" not in pages.html_public
    assert (
        _titre(pages.html_public) == "Indicateurs Département d'Architecture (public)"
    )


# --- Traçabilité (M-19) -------------------------------------------------------------------------------


# SPEC-0003 CA-10
def test_page_porte_date_de_generation_periode_et_empreintes(pages: Pages) -> None:
    # Tous les mois du jeu sont publiés : la période publique (mois publiés, ADR-0006) est celle de la table.
    rapport = produire(pages.chemins).rapport
    empreintes = [s.sha256 for s in rapport.sources.values()] + [
        rapport.sha256_bascules
    ]
    assert len(empreintes) == 4
    for page in (pages.html_nominatif, pages.html_public):
        contenu = textes(page)
        assert "13/11/2026 à 14:05" in contenu
        for empreinte in empreintes:
            assert empreinte in contenu
        assert ("2026-05" in contenu or "Mai 2026" in contenu) and (
            "2026-09" in contenu or "Septembre 2026" in contenu
        )
    from fabriques_site import bloc

    for page in (pages.html_nominatif, pages.html_public):
        assert bloc(page)["meta"]["periode"] == {
            "premier": "2026-05",
            "dernier": "2026-09",
        }


# SPEC-0003 CA-11
def test_noms_des_fichiers_sources_dans_la_page_nominative_seulement(
    pages: Pages,
) -> None:
    nominatif = textes(pages.html_nominatif)
    for nom in (NOM_CHARGES, NOM_PLANIF, NOM_BUDGET):
        assert nom in nominatif
    public = textes(pages.html_public)
    # NOM_PLANIF est aussi le `fichier_source` de la liste planif : absent de la page publique (section 4).
    for nom in (NOM_CHARGES, NOM_PLANIF, NOM_BUDGET):
        assert nom not in public, nom


# SPEC-0003 CA-12
def test_generation_deterministe(chemins: Chemins, tmp_path: Path) -> None:
    premiere, seconde = tmp_path / "premiere", tmp_path / "seconde"
    assert lancer_site(chemins, premiere).code == 0
    assert lancer_site(chemins, seconde).code == 0

    assert fichiers(premiere) == fichiers(seconde)
    assert len(fichiers(premiere)) == 2


# --- Dossier de sortie (M-26) -------------------------------------------------------------------------


# SPEC-0003 CA-54
def test_tache_generer_sans_option_sortie() -> None:
    taches = tomllib.loads((RACINE_DEPOT / "mise.toml").read_text(encoding="utf-8"))
    commande = taches["tasks"]["generer"]["run"]
    assert "--sortie" not in str(commande)


# SPEC-0003 CA-55
def test_sans_option_sortie_les_pages_vont_dans_sortie_sous_la_racine(
    chemins: Chemins,
) -> None:
    execution = lancer_site(chemins, None)

    assert execution.code == 0, execution.erreur
    assert sorted(fichiers(chemins.racine / "sortie")) == [NOMINATIF_09, PUBLIC_09]


# SPEC-0003 CA-56
def test_aide_presente_sortie_comme_reservee_aux_tests() -> None:
    from indicateurs.commande import main

    flux = io.StringIO()
    with redirect_stdout(flux), redirect_stderr(io.StringIO()):
        code = main(["--help"])

    aide = " ".join(flux.getvalue().split())
    assert code == 0
    position = aide.find("--sortie")
    assert position >= 0, aide
    suite = aide[position : position + 300]
    fin = suite.find(" --", len("--sortie"))
    assert "réservée aux tests" in (suite if fin < 0 else suite[:fin])


# --- ECR-001 ------------------------------------------------------------------------------------------


# ECR-001 RN-4
def test_javascript_desactive_affiche_le_message_noscript(pages: Pages) -> None:
    for page in (pages.html_nominatif, pages.html_public):
        blocs = re.findall(r"<noscript\b[^>]*>(.*?)</noscript>", page, re.DOTALL)
        texte = " ".join(html.unescape(" ".join(blocs)).split())
        assert (
            "Cette page a besoin de JavaScript pour afficher les indicateurs." in texte
        )
