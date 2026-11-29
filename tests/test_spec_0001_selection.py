"""SPEC-0001, section 1 : sélection des fichiers sources (SRV-001)."""

import hashlib
import shutil
from pathlib import Path

import pytest
from fabriques import (
    MTIME_CHARGES,
    NOM_BUDGET,
    NOM_CHARGES,
    NOM_PLANIF,
    Chemins,
    fixer_mtime,
    horodatage,
    lancer,
    produire,
    sans_trace_python,
)


def _copie(source: Path, nom: str, mtime: float) -> Path:
    cible = source.parent / nom
    shutil.copyfile(source, cible)
    fixer_mtime(cible, mtime)
    return cible


# SPEC-0001 CA-1
def test_le_fichier_retenu_est_le_plus_recent_quel_que_soit_son_nom(
    chemins: Chemins,
) -> None:
    # Le plus récent porte un nom qui serait classé en premier par ordre alphabétique, et inversement.
    _copie(chemins.charges, "zzz_ancien.xlsx", MTIME_CHARGES - 10_000)
    _copie(chemins.charges, "aaa_recent.xlsx", MTIME_CHARGES + 10_000)
    _copie(chemins.charges, "mmm_moyen.xlsx", MTIME_CHARGES - 5_000)

    resultat = produire(chemins)

    assert resultat.rapport.sources["charges"].chemin.name == "aaa_recent.xlsx"


# SPEC-0001 CA-2
def test_fichiers_temporaires_et_autres_extensions_jamais_retenus(
    chemins: Chemins,
) -> None:
    dossier = chemins.charges.parent
    _copie(chemins.charges, "RECENT.XLSX", MTIME_CHARGES + 1_000)
    _copie(chemins.charges, "~$RECENT.xlsx", MTIME_CHARGES + 2_000)
    _copie(chemins.charges, "export.xls", MTIME_CHARGES + 3_000)
    _copie(chemins.charges, "export.csv", MTIME_CHARGES + 4_000)
    (dossier / "notes.txt").write_text("sans objet", encoding="utf-8")
    fixer_mtime(dossier / "notes.txt", MTIME_CHARGES + 5_000)

    resultat = produire(chemins)

    assert resultat.rapport.sources["charges"].chemin.name == "RECENT.XLSX"


# SPEC-0001 CA-3
def test_dossier_source_absent_arrete_la_commande(chemins: Chemins) -> None:
    shutil.rmtree(chemins.racine / "import_planif")

    execution = lancer(chemins)

    assert execution.code != 0
    assert "import_planif" in execution.erreur
    assert sans_trace_python(execution.tout)


# SPEC-0001 CA-4
def test_dossier_sans_xlsx_exploitable_arrete_la_commande(chemins: Chemins) -> None:
    dossier = chemins.budget.parent
    temporaire = dossier / "~$budget.xlsx"
    chemins.budget.rename(temporaire)
    (dossier / "budget.csv").write_text("Objet de Coût;JH INT\n", encoding="utf-8")

    execution = lancer(chemins)

    assert execution.code != 0
    assert "import_OBC" in execution.erreur
    assert sans_trace_python(execution.tout)


# SPEC-0001 CA-5
# Révision du 2026-11-24 (messages neutres) : l'avertissement nomme la source par son rôle et ne cite le nom
# d'aucun des fichiers concernés.
@pytest.mark.parametrize(
    ("source", "role"),
    [
        ("charges", "fichier de charges"),
        ("planif", "fichier planif"),
        ("budget", "fichier budget"),
    ],
)
def test_avertissement_si_un_autre_fichier_a_300_secondes_ou_moins(
    chemins: Chemins, source: str, role: str
) -> None:
    retenu: Path = getattr(chemins, source)
    _copie(retenu, "voisin.xlsx", retenu.stat().st_mtime - 300)

    execution = lancer(chemins)
    resultat = produire(chemins)

    assert execution.code == 0
    assert role in execution.erreur
    assert "voisin" not in execution.erreur
    assert retenu.name not in execution.erreur
    assert retenu.stem not in execution.erreur
    cle = "budget_obc" if source == "budget" else source
    assert resultat.rapport.sources[cle].chemin.name == retenu.name


# SPEC-0001 CA-5
def test_aucun_avertissement_a_301_secondes(chemins: Chemins) -> None:
    _copie(chemins.charges, "voisin.xlsx", MTIME_CHARGES - 301)

    execution = lancer(chemins)

    assert execution.code == 0
    assert "voisin" not in execution.erreur
    assert "fichier de charges" not in execution.erreur
    assert execution.erreur == ""


# SPEC-0001 CA-6
def test_le_rapport_affiche_nom_et_date_de_chaque_source(chemins: Chemins) -> None:
    execution = lancer(chemins)
    rapport = produire(chemins).rapport

    assert execution.code == 0
    attendus = {
        "charges": (NOM_CHARGES, horodatage(2026, 10, 5), "2026-10-05"),
        "planif": (NOM_PLANIF, horodatage(2026, 10, 1), "2026-10-01"),
        "budget_obc": (NOM_BUDGET, horodatage(2026, 10, 2), "2026-10-02"),
    }
    for cle, (nom, mtime, date_affichee) in attendus.items():
        source = rapport.sources[cle]
        assert source.chemin.name == nom
        assert abs(source.date_modification.timestamp() - mtime) < 1
        assert nom in execution.sortie
        assert date_affichee in execution.sortie


# SPEC-0001 CA-54
# Révision du 2026-11-24 (messages neutres) : l'avertissement nomme la source par son rôle, sans citer le
# nom du fichier.
@pytest.mark.parametrize(
    ("source", "role"),
    [
        ("charges", "fichier de charges"),
        ("planif", "fichier planif"),
        ("budget", "fichier budget"),
    ],
)
def test_date_de_modification_future_avertit_sans_arreter(
    chemins: Chemins, source: str, role: str
) -> None:
    # Heure d'exécution fixée : 2026-10-10 12:00 UTC ; le fichier retenu est daté du 2026-10-12.
    retenu: Path = getattr(chemins, source)
    fixer_mtime(retenu, horodatage(2026, 10, 12))

    execution = lancer(chemins)

    assert execution.code == 0
    assert role in execution.erreur
    assert retenu.name not in execution.erreur
    assert retenu.stem not in execution.erreur
    assert hashlib.sha256(retenu.read_bytes()).hexdigest() in execution.sortie


# SPEC-0001 CA-54
def test_date_de_modification_passee_n_avertit_pas(chemins: Chemins) -> None:
    execution = lancer(chemins)

    assert execution.code == 0
    assert execution.erreur == ""
    assert NOM_CHARGES not in execution.erreur
