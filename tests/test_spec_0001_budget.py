"""SPEC-0001, section 5 : lecture du budget OBC (SRV-003)."""

from pathlib import Path

import pytest
from fabriques import (
    NOM_BUDGET,
    Cellule,
    Chemins,
    Jeu,
    construire,
    contient_nombre,
    ecrire_budget,
    fixer_mtime,
    lancer,
    produire,
    sans_trace_python,
)

from indicateurs.modele import LigneBudget


def _jeu(tmp_path: Path, budget: list[tuple[Cellule, Cellule, Cellule]]) -> Chemins:
    return construire(Jeu(budget=budget), tmp_path / "sources")


def _par_objet(lignes: list[LigneBudget]) -> dict[str, LigneBudget]:
    return {ligne.objet_cout: ligne for ligne in lignes}


# SPEC-0001 CA-35
def test_formats_de_montant_reconnus(tmp_path: Path) -> None:
    budget: list[tuple[Cellule, Cellule, Cellule]] = [
        ("OBJ-A", "866 JH", None),
        ("OBJ-B", "1 250 JH", None),
        ("OBJ-C", "1 250 JH", None),
        ("OBJ-D", "1 250 JH", None),
        ("OBJ-E", "12,5 JH", None),
        ("OBJ-F", "40 jh", None),
        ("OBJ-G", 300, None),
    ]

    lignes = _par_objet(produire(_jeu(tmp_path, budget)).budget_obc)

    internes = {objet: ligne.budget_interne for objet, ligne in lignes.items()}
    assert internes == {
        "OBJ-A": pytest.approx(866),
        "OBJ-B": pytest.approx(1250),
        "OBJ-C": pytest.approx(1250),
        "OBJ-D": pytest.approx(1250),
        "OBJ-E": pytest.approx(12.5),
        "OBJ-F": pytest.approx(40),
        "OBJ-G": pytest.approx(300),
    }


# SPEC-0001 CA-36
def test_jh_ext_vide_vaut_zero(tmp_path: Path) -> None:
    lignes = _par_objet(
        produire(_jeu(tmp_path, [("OBJ-A", "120 JH", None)])).budget_obc
    )

    assert lignes["OBJ-A"] == LigneBudget(
        objet_cout="OBJ-A", budget_interne=120.0, budget_at=0.0, budget_total=120.0
    )


# SPEC-0001 CA-37
def test_montant_non_reconnu_arrete_la_commande(tmp_path: Path) -> None:
    chemins = _jeu(
        tmp_path, [("OBJ-A", "120 JH", None), ("OBJ-INCERTAIN", "environ 300", None)]
    )

    execution = lancer(chemins)

    assert execution.code != 0
    assert "OBJ-INCERTAIN" in execution.erreur
    assert "environ 300" in execution.erreur
    assert sans_trace_python(execution.tout)


# SPEC-0001 CA-38
def test_ligne_de_total_ecartee_et_ecart_signale(tmp_path: Path) -> None:
    budget: list[tuple[Cellule, Cellule, Cellule]] = [
        ("OBJ-A", "300 JH", "150 JH"),
        ("OBJ-B", "200 JH", None),
        (None, "550 JH", "150 JH"),  # 700 annoncés, 650 recalculés
    ]
    chemins = _jeu(tmp_path, budget)

    execution = lancer(chemins)
    lignes = produire(chemins).budget_obc

    assert execution.code == 0
    assert sorted(ligne.objet_cout for ligne in lignes) == ["OBJ-A", "OBJ-B"]
    assert sum(ligne.budget_total for ligne in lignes) == pytest.approx(650)
    assert contient_nombre(execution.erreur, 650)
    assert contient_nombre(execution.erreur, 700)


# SPEC-0001 CA-38
def test_ligne_de_total_a_une_unite_pres_sans_avertissement(tmp_path: Path) -> None:
    budget: list[tuple[Cellule, Cellule, Cellule]] = [
        ("OBJ-A", "300 JH", "150 JH"),
        ("OBJ-B", "200 JH", None),
        (None, "501 JH", "150 JH"),  # 651 annoncés : écart d'une unité, toléré
    ]

    execution = lancer(_jeu(tmp_path, budget))

    assert execution.code == 0
    assert execution.erreur == ""


# SPEC-0001 CA-39
def test_budget_a_deux_onglets_arrete_la_commande(chemins: Chemins) -> None:
    ecrire_budget(chemins.budget, Jeu().budget, onglets_supplementaires=["Feuil2"])
    fixer_mtime(chemins.budget, Jeu().mtime_budget)

    execution = lancer(chemins)

    assert execution.code != 0
    assert NOM_BUDGET in execution.erreur
    assert "onglet" in execution.erreur.casefold()
    assert sans_trace_python(execution.tout)


# SPEC-0001 CA-39
@pytest.mark.parametrize("manquante", ["Objet de Coût", "JH INT", "JH EXT"])
def test_budget_sans_colonne_attendue_arrete_la_commande(
    chemins: Chemins, manquante: str
) -> None:
    colonnes = [
        c if c != manquante else "Autre colonne"
        for c in ("Objet de Coût", "JH INT", "JH EXT")
    ]
    ecrire_budget(chemins.budget, Jeu().budget, colonnes=colonnes)
    fixer_mtime(chemins.budget, Jeu().mtime_budget)

    execution = lancer(chemins)

    assert execution.code != 0
    assert manquante in execution.erreur
    assert sans_trace_python(execution.tout)
