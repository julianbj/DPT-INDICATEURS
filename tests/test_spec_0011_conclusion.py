"""SPEC-0011, révisions du 2026-11-23 et du 2026-11-24 : conclusion unique des messages d'arrêt (CA-54, CA-56),
scan de toutes les parties XML (CA-52) et note d'un mois sans CDV numérotée (CA-55).

Les situations d'arrêt reprennent les doubles des autres fichiers de test de SPEC-0011 et de SPEC-0003.
Interface : docstring de `tests/conftest.py`, section SPEC-0011 ; aides : `tests/fabriques_presentation.py`.
"""

import errno
import os
import re
from collections.abc import Callable
from pathlib import Path

import pytest
from fabriques import DUPONT, Chemins, Execution, construire
from fabriques_presentation import (
    EQUIPE,
    alterer_presentation,
    fichiers,
    jeu_complet,
    jeu_ppt,
    lancer_presentation,
    ligne,
    mois_non_publie,
    normaliser,
    produire_presentation,
    reecrire_zip,
    remplacer_motif,
)
from fabriques_site import (
    cle_exceptions,
    copier_site,
    ecrire_exceptions,
    jeu_mois_non_publie,
    lancer_site,
)
from test_spec_0003_commande import _erreur_indicateurs_publics, _erreur_spec0001
from test_spec_0011_absence import _fausser_composition, _garder_et_omettre
from test_spec_0011_controles import INJECTIONS

CONCLUSION = "Aucune présentation n'est écrite."
INTERDITS = (
    "présentation non générée",
    "Présentation non générée",
    "Aucun fichier n'est écrit",
    "Aucune page",
)

type Situation = Callable[[Path, pytest.MonkeyPatch], tuple[Chemins, str | None]]


def _lignes_erreur(execution: Execution) -> list[str]:
    return [
        normaliser(lg).rstrip()
        for lg in execution.erreur.splitlines()
        if lg.startswith("Erreur")
    ]


def _complet(tmp_path: Path) -> Chemins:
    return construire(jeu_complet(), tmp_path / "sources")


def _mois_invalide(tmp_path: Path, _: pytest.MonkeyPatch) -> tuple[Chemins, str | None]:
    return _complet(tmp_path), "2026-13"


def _mois_absent(tmp_path: Path, _: pytest.MonkeyPatch) -> tuple[Chemins, str | None]:
    return _complet(tmp_path), "2026-03"


def _mois_non_publie(
    tmp_path: Path, _: pytest.MonkeyPatch
) -> tuple[Chemins, str | None]:
    jeu = jeu_complet(mois_non_publie("2026-10"))
    return construire(jeu, tmp_path / "sources"), "2026-10"


def _aucun_mois_publie(
    tmp_path: Path, _: pytest.MonkeyPatch
) -> tuple[Chemins, str | None]:
    jeu = jeu_ppt(mois_non_publie("2026-08") + mois_non_publie("2026-09"))
    return construire(jeu, tmp_path / "sources"), None


def _controle_des_sources(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> tuple[Chemins, str | None]:
    return _erreur_spec0001(tmp_path, monkeypatch), "2026-08"


def _coherence_des_indicateurs(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> tuple[Chemins, str | None]:
    return _erreur_indicateurs_publics(tmp_path, monkeypatch), "2026-08"


def _exceptions_invalides(
    tmp_path: Path, _: pytest.MonkeyPatch
) -> tuple[Chemins, str | None]:
    chemins = _complet(tmp_path)
    ecrire_exceptions(chemins, {cle_exceptions(): ["valide", "jean dupont"]})
    return chemins, "2026-09"


def _controle_d_absence(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> tuple[Chemins, str | None]:
    _fausser_composition(monkeypatch, _garder_et_omettre({"2026-09"}))
    return construire(jeu_mois_non_publie(), tmp_path / "sources"), "2026-08"


def _scan_d_une_note(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> tuple[Chemins, str | None]:
    alterer_presentation(monkeypatch, INJECTIONS["note"][0])
    return _complet(tmp_path), "2026-09"


def _partie_hors_liste(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> tuple[Chemins, str | None]:
    alterer_presentation(
        monkeypatch,
        lambda contenu: reecrire_zip(
            contenu, ajouts={"customXml/item1.xml": b"<?xml version='1.0'?><x/>"}
        ),
    )
    return _complet(tmp_path), "2026-09"


def _renommage_en_echec(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> tuple[Chemins, str | None]:
    def replace_defaillant(
        source: str | os.PathLike[str],
        destination: str | os.PathLike[str],
        **options: int | None,
    ) -> None:
        raise OSError(errno.EACCES, "fichier verrouillé (test)", str(destination))

    chemins = _complet(tmp_path)
    monkeypatch.setattr(os, "replace", replace_defaillant)
    return chemins, "2026-09"


def _variable_de_charte_absente(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> tuple[Chemins, str | None]:
    site = copier_site(tmp_path, monkeypatch)
    feuille = site / "style.css"
    texte, nombre = re.subn(
        r"--bleu-moyen\s*:[^;]*;", "", feuille.read_text(encoding="utf-8")
    )
    assert nombre >= 1
    feuille.write_text(texte, encoding="utf-8")
    return _complet(tmp_path), "2026-09"


SITUATIONS: dict[str, Situation] = {
    "mois_invalide": _mois_invalide,
    "mois_absent": _mois_absent,
    "mois_non_publie": _mois_non_publie,
    "aucun_mois_publie": _aucun_mois_publie,
    "controle_des_sources": _controle_des_sources,
    "coherence_des_indicateurs": _coherence_des_indicateurs,
    "liste_d_exceptions_invalide": _exceptions_invalides,
    "controle_d_absence": _controle_d_absence,
    "scan_d_une_note": _scan_d_une_note,
    "partie_hors_liste": _partie_hors_liste,
    "renommage_en_echec": _renommage_en_echec,
    "variable_de_charte_absente": _variable_de_charte_absente,
}


# SPEC-0011 CA-56
@pytest.mark.parametrize("situation", list(SITUATIONS))
def test_tout_message_d_arret_se_termine_par_la_conclusion_unique(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, situation: str
) -> None:
    chemins, mois = SITUATIONS[situation](tmp_path, monkeypatch)
    sortie = tmp_path / "sortie_test"

    execution = lancer_presentation(chemins, sortie, mois=mois)

    assert execution.code == 1, (execution.code, execution.erreur)
    assert fichiers(sortie) == {}, sorted(fichiers(sortie))
    lignes = _lignes_erreur(execution)
    assert lignes, execution.erreur
    assert lignes[-1].endswith(CONCLUSION), lignes[-1]
    for interdit in INTERDITS:
        assert interdit not in execution.erreur, (interdit, execution.erreur)


# SPEC-0011 CA-54
def test_liste_d_exceptions_invalide_message_de_generer_a_la_conclusion_pres(
    tmp_path: Path,
) -> None:
    chemins = _complet(tmp_path)
    ecrire_exceptions(chemins, {cle_exceptions(): ["valide", "jean dupont"]})

    generer = lancer_site(chemins, tmp_path / "sortie_pages")
    presentation = lancer_presentation(
        chemins, tmp_path / "sortie_test", mois="2026-09"
    )

    assert generer.code != 0 and presentation.code != 0
    page = "Aucune page n'est écrite."
    lignes_generer = [
        normaliser(lg).rstrip()
        for lg in generer.erreur.splitlines()
        if lg.startswith("Erreur")
    ]
    assert lignes_generer and page in lignes_generer[-1], generer.erreur
    attendue = lignes_generer[-1].replace(page, CONCLUSION)
    assert _lignes_erreur(presentation) == [attendue], presentation.erreur
    assert fichiers(tmp_path / "sortie_test") == {}


# SPEC-0011 CA-52
@pytest.mark.parametrize(
    ("motif_partie", "motif", "remplacement"),
    [
        (
            r"ppt/slideLayouts/slideLayout\d+\.xml",
            r"<a:t>",
            lambda _: f"<a:t>{DUPONT.nom} ",
        ),
        (
            r"ppt/theme/theme\d+\.xml",
            r'(<a:latin typeface="[^"]*")\s*/>',
            lambda m: f"{m.group(1)}>{DUPONT.nom}</a:latin>",
        ),
    ],
    ids=["mise_en_page", "theme"],
)
def test_nom_dans_une_mise_en_page_ou_le_theme_arrete_la_commande(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    motif_partie: str,
    motif: str,
    remplacement: Callable[[re.Match[str]], str],
) -> None:
    parties: list[str] = []

    def alterer(contenu: bytes) -> bytes:
        import io
        import zipfile

        with zipfile.ZipFile(io.BytesIO(contenu)) as archive:
            candidates = sorted(
                n for n in archive.namelist() if re.fullmatch(motif_partie, n)
            )
        assert candidates, motif_partie
        parties.append(candidates[0])
        return reecrire_zip(
            contenu, {candidates[0]: remplacer_motif(motif, remplacement)}
        )

    appels = alterer_presentation(monkeypatch, alterer)
    sortie = tmp_path / "sortie_test"

    execution = lancer_presentation(_complet(tmp_path), sortie, mois="2026-09")

    assert appels and parties
    assert execution.code != 0
    assert fichiers(sortie) == {}
    message = normaliser(execution.erreur)
    assert "partie" in message and parties[0] in message, message
    for morceau in ("dupont", "jeanne", DUPONT.ident):
        assert morceau not in execution.tout.casefold(), morceau


# SPEC-0011 CA-55
def test_mois_sans_cdv_numerotee_note_sans_nombre_de_cdv(tmp_path: Path) -> None:
    # Septembre 2026 publié (trois collaborateurs), aucune ligne de `cdv` non vide (Parent RI-1 Rituels).
    saisies = [ligne(qui, "2026-09") for qui in EQUIPE]
    produite = produire_presentation(tmp_path, jeu_ppt(saisies), mois="2026-09")

    note = normaliser(produite.pptx.diapositive(2).notes)
    assert "Aucune donnée sur les CDV numérotées sur Septembre 2026." in note, note
    for diapositive in produite.pptx.diapositives:
        for texte in (normaliser(diapositive.texte), normaliser(diapositive.notes)):
            assert "9 CDV" not in texte, (diapositive.numero, texte)
            assert "CDV (1-9)" not in texte, (diapositive.numero, texte)
