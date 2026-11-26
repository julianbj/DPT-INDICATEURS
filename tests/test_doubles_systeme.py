"""Vérification des doubles de `tests/doubles_systeme.py` (outillage des tests de SPEC-0001, révision du
2026-11-26 : taille avant ouverture, erreurs système, lecture bornée).

Ces tests garantissent que les tests d'acceptation ne passent pas à vide : chaque double voit bien les
lectures ordinaires d'un fichier (`Path.read_bytes`, `Path.open`, `open`, `zipfile`, `os.path.getsize`…).
"""

import os
import zipfile
from pathlib import Path

import pytest
from doubles_systeme import (
    compter_lectures,
    espionner_ouvertures,
    falsifier_taille,
    refuser_ouverture,
    refuser_stat,
)


@pytest.fixture
def fichier(tmp_path: Path) -> Path:
    chemin = tmp_path / "dossier" / "Classeur_Zorglub.xlsx"
    chemin.parent.mkdir()
    with zipfile.ZipFile(chemin, "w") as archive:
        archive.writestr("contenu.txt", "x" * 1000)
    return chemin


def test_espion_releve_toutes_les_formes_d_ouverture(
    fichier: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    journal = espionner_ouvertures(monkeypatch)
    assert not journal.a_ouvert(fichier)
    fichier.stat()
    assert not journal.a_ouvert(fichier), "stat n'est pas une ouverture"

    for ouvrir in (
        lambda: fichier.read_bytes(),
        lambda: fichier.open("rb").close(),
        lambda: open(fichier, "rb").close(),  # noqa: SIM115 — on vérifie l'appel lui-même
        lambda: open(str(fichier), "rb").close(),  # noqa: SIM115
        lambda: zipfile.ZipFile(fichier).close(),
        lambda: os.close(os.open(fichier, os.O_RDONLY)),
    ):
        journal.ouvertures.clear()
        ouvrir()
        assert journal.a_ouvert(fichier)


@pytest.mark.parametrize("type_erreur", [PermissionError, FileNotFoundError])
def test_refus_d_ouverture_porte_le_chemin_et_laisse_stat(
    fichier: Path, monkeypatch: pytest.MonkeyPatch, type_erreur: type[OSError]
) -> None:
    refuser_ouverture(monkeypatch, fichier, type_erreur)
    assert fichier.stat().st_size > 0
    with pytest.raises(type_erreur) as exc:
        fichier.read_bytes()
    assert exc.value.filename == str(fichier)
    with pytest.raises(type_erreur):
        zipfile.ZipFile(fichier)


@pytest.mark.parametrize("type_erreur", [PermissionError, FileNotFoundError])
def test_refus_de_stat_sauf_tests_d_existence(
    fichier: Path, monkeypatch: pytest.MonkeyPatch, type_erreur: type[OSError]
) -> None:
    refuser_stat(monkeypatch, fichier, type_erreur)
    assert fichier.is_file()
    assert fichier.exists()
    with pytest.raises(type_erreur) as exc:
        fichier.stat()
    assert exc.value.filename == str(fichier)
    with pytest.raises(type_erreur):
        os.path.getsize(fichier)
    with pytest.raises(type_erreur):
        os.path.getmtime(fichier)
    (entree,) = [e for e in os.scandir(fichier.parent) if e.name == fichier.name]
    with pytest.raises(type_erreur):
        entree.stat()
    assert [p.name for p in fichier.parent.iterdir()] == [fichier.name]


def test_taille_falsifiee_par_toutes_les_voies(
    fichier: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    vraie = fichier.stat()
    falsifier_taille(monkeypatch, fichier, 200_000_000)
    assert fichier.stat().st_size == 200_000_000
    assert os.stat(fichier).st_size == 200_000_000
    assert os.path.getsize(fichier) == 200_000_000
    assert fichier.stat().st_mtime == vraie.st_mtime
    (entree,) = [e for e in os.scandir(fichier.parent) if e.name == fichier.name]
    assert entree.stat().st_size == 200_000_000
    assert fichier.read_bytes() and len(fichier.read_bytes()) == vraie.st_size


def test_compteur_de_lectures(fichier: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    taille = fichier.stat().st_size
    compteur = compter_lectures(monkeypatch, fichier)
    assert fichier.read_bytes()
    assert compteur.octets == taille
    with fichier.open("rb") as flux:
        assert len(flux.read(10)) == 10
    assert compteur.octets == taille + 10
    with zipfile.ZipFile(fichier) as archive:
        assert archive.read("contenu.txt") == b"x" * 1000
    assert compteur.octets > taille + 10
