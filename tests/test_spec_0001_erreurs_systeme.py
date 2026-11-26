"""SPEC-0001, révision du 2026-11-26 : erreurs système de lecture d'une source (CA-69, M-3) et fichier qui
grossit entre le contrôle de taille et la lecture (CA-70, M-4).

Doubles du système de fichiers : `tests/doubles_systeme.py`. Les trois commandes sont lancées par leurs
fabriques : `generer` (`fabriques.lancer`), la présentation (`fabriques_presentation.lancer_presentation`,
SPEC-0011) et l'export individuel (`fabriques_individuel.lancer_individuel`, SPEC-0012).
Sources fictives construites dans un dossier temporaire, horloges fixées par les fabriques.
Fonctionnalité non implémentée à l'écriture de ces tests : CA-69 échoue tant que le message neutre n'existe pas.
"""

import dataclasses
import shutil
from pathlib import Path

import pytest
from doubles_systeme import (
    compter_lectures,
    falsifier_taille,
    refuser_ouverture,
    refuser_stat,
    texte_erreur,
)
from fabriques import (
    MARTIN,
    Chemins,
    Execution,
    Jeu,
    construire,
    fixer_mtime,
    horodatage,
    lancer,
    sans_page_ecrite,
    sans_trace_python,
)
from fabriques_individuel import lancer_individuel
from fabriques_presentation import lancer_presentation

ROLES = {
    "charges": "fichier de charges",
    "planif": "fichier planif",
    "budget": "fichier budget",
}
NOMS_ZORGLUB = {
    "charges": "Charges_Zorglub.xlsx",
    "planif": "Planif_Zorglub.xlsx",
    "budget": "Budget_Zorglub.xlsx",
}
SOURCES = list(ROLES)
ERREURS = [PermissionError, FileNotFoundError]
COMMANDES = ["generer", "presentation", "individuel"]

CONCLUSIONS = {
    "generer": "",
    "presentation": " Aucune présentation n'est écrite.",
    "individuel": " Aucun export individuel écrit.",
}


def _message_fichier_retenu(source: str) -> str:
    return (
        f"Erreur : {ROLES[source]} : accès impossible au fichier retenu ; vérifier qu'il n'est pas "
        "ouvert dans un autre programme (Excel) ou déplacé."
    )


def _sources_zorglub(tmp_path: Path) -> Chemins:
    """Racine cohérente dont les trois fichiers retenus s'appellent `*_Zorglub.xlsx` (date conservée)."""
    chemins = construire(Jeu(), tmp_path / "sources")
    for source, nom in NOMS_ZORGLUB.items():
        ancien: Path = getattr(chemins, source)
        nouveau = ancien.with_name(nom)
        ancien.rename(nouveau)
        chemins = dataclasses.replace(chemins, **{source: nouveau})
    return chemins


def _fichiers_ecrits(dossier: Path) -> list[str]:
    if not dossier.exists():
        return []
    return sorted(
        str(p.relative_to(dossier)) for p in dossier.rglob("*") if p.is_file()
    )


def _lancer(commande: str, chemins: Chemins, sortie: Path) -> Execution:
    if commande == "generer":
        return lancer(chemins)
    if commande == "presentation":
        return lancer_presentation(chemins, sortie)
    return lancer_individuel(chemins, sortie, collaborateur=MARTIN.ident)


def _rien_d_ecrit(commande: str, chemins: Chemins, sortie: Path) -> None:
    if commande == "generer":
        assert sans_page_ecrite(chemins), _fichiers_ecrits(chemins.racine / "sortie")
        return
    ecrits = _fichiers_ecrits(sortie)
    assert ecrits == [], ecrits
    if commande == "presentation":
        assert not any(f.endswith(".pptx") for f in ecrits)


def _sans_fuite_de_l_erreur(
    execution: Execution, cible: Path, type_erreur: type[OSError]
) -> None:
    """Ni nom de fichier, ni chemin, ni type d'erreur, ni texte de l'OSError, ni trace Python."""
    tout = execution.tout
    assert "Zorglub" not in tout, tout
    assert str(cible) not in tout, tout
    assert str(cible.parent) not in tout, tout
    assert type_erreur.__name__ not in tout, tout
    # Section 7 : le texte de l'`OSError` n'est jamais affiché.
    assert texte_erreur(type_erreur) not in tout, tout
    assert "Errno" not in tout, tout
    assert sans_trace_python(tout), tout


def _ligne_de_la_source(erreur: str, source: str) -> str:
    lignes = [lg.rstrip() for lg in erreur.splitlines() if ROLES[source] in lg]
    assert lignes, erreur
    return lignes[-1]


# SPEC-0001 CA-69
@pytest.mark.parametrize("commande", COMMANDES)
@pytest.mark.parametrize("type_erreur", ERREURS, ids=lambda t: t.__name__)
@pytest.mark.parametrize("source", SOURCES)
def test_acces_refuse_au_fichier_retenu_message_neutre(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    commande: str,
    type_erreur: type[OSError],
    source: str,
) -> None:
    chemins = _sources_zorglub(tmp_path)
    cible: Path = getattr(chemins, source)
    sortie = tmp_path / "sortie_test"
    refuser_ouverture(monkeypatch, cible, type_erreur)

    execution = _lancer(commande, chemins, sortie)

    assert execution.code == 1, (execution.code, execution.erreur)
    attendu = _message_fichier_retenu(source) + CONCLUSIONS[commande]
    lignes = [lg.rstrip() for lg in execution.erreur.splitlines()]
    assert attendu in lignes, execution.erreur
    _sans_fuite_de_l_erreur(execution, cible, type_erreur)
    _rien_d_ecrit(commande, chemins, sortie)


def _ajouter_ancien(chemins: Chemins, source: str) -> Path:
    """Copie plus ancienne du fichier retenu, `Ancien_Zorglub.xlsx`, dans le même dossier : non retenue."""
    retenu: Path = getattr(chemins, source)
    ancien = retenu.with_name("Ancien_Zorglub.xlsx")
    shutil.copyfile(retenu, ancien)
    fixer_mtime(ancien, horodatage(2026, 6, 1))
    return ancien


# SPEC-0001 CA-69
@pytest.mark.parametrize("commande", COMMANDES)
@pytest.mark.parametrize("type_erreur", ERREURS, ids=lambda t: t.__name__)
@pytest.mark.parametrize("source", SOURCES)
def test_erreur_sur_la_taille_d_un_autre_xlsx_pendant_la_selection(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    commande: str,
    type_erreur: type[OSError],
    source: str,
) -> None:
    chemins = _sources_zorglub(tmp_path)
    ancien = _ajouter_ancien(chemins, source)
    sortie = tmp_path / "sortie_test"
    refuser_stat(monkeypatch, ancien, type_erreur)

    execution = _lancer(commande, chemins, sortie)

    assert execution.code == 1, (execution.code, execution.erreur)
    ligne = _ligne_de_la_source(execution.erreur, source)
    _sans_fuite_de_l_erreur(execution, ancien, type_erreur)
    if commande == "generer":
        # Message du contrôle des sources : pas de conclusion dans `generer`.
        assert "Aucune" not in execution.erreur, execution.erreur
    else:
        assert ligne.endswith(CONCLUSIONS[commande]), ligne
    _rien_d_ecrit(commande, chemins, sortie)


# SPEC-0001 CA-69
def test_le_double_vise_bien_un_fichier_non_retenu(tmp_path: Path) -> None:
    # Témoin du jeu de CA-69 : sans double, `Ancien_Zorglub.xlsx` (plus ancien) ne gêne pas la génération ;
    # l'échec observé avec le double vient donc bien de l'erreur système levée sur ce fichier.
    chemins = _sources_zorglub(tmp_path)
    for source in SOURCES:
        _ajouter_ancien(chemins, source)

    execution = lancer(chemins)

    assert execution.code == 0, execution.erreur


# --- CA-70 : fichier qui grossit entre le contrôle et la lecture -----------------------------------------

BORNE = 200_000_000


def _fichier_creux(chemin: Path, taille: int) -> None:
    """Remplace le fichier par un fichier creux de `taille` octets apparents, date de modification conservée."""
    mtime = chemin.stat().st_mtime
    with chemin.open("wb") as flux:
        flux.truncate(taille)
    fixer_mtime(chemin, mtime)


# SPEC-0001 CA-70
@pytest.mark.parametrize("source", SOURCES)
def test_fichier_qui_grossit_entre_le_controle_et_la_lecture(
    chemins: Chemins, monkeypatch: pytest.MonkeyPatch, source: str
) -> None:
    cible: Path = getattr(chemins, source)
    # Sur le disque : plus de 200 000 000 octets ; `stat` (double) en annonce 200 000 000, la borne incluse.
    _fichier_creux(cible, BORNE + 100)
    falsifier_taille(monkeypatch, cible, BORNE)
    compteur = compter_lectures(monkeypatch, cible)

    execution = lancer(chemins)

    assert execution.code != 0
    attendu = (
        f"{ROLES[source]} : taille supérieure au maximum de 200 Mo ; fichier non lu."
    )
    assert attendu in execution.erreur, execution.erreur
    assert compteur.octets <= BORNE + 1, compteur.octets
    assert cible.name not in execution.tout
    assert sans_trace_python(execution.tout)
    assert sans_page_ecrite(chemins)
