"""SPEC-0001, révisions du 2026-11-23, du 2026-11-24 et du 2026-11-26 : bornes de lecture (M-4), masquage des
en-têtes et des noms de fichiers (M-3), conservation des exports et messages neutres (CA-62 à CA-68).

Le fichier de plus de 200 Mo de CA-63 est un fichier creux (`truncate`) : sa taille apparente dépasse la
borne sans qu'aucun bloc de données ne soit écrit sur le disque. Les ouvertures sont relevées par le double
de `tests/doubles_systeme.py` (révision du 2026-11-26). CA-69 et CA-70 : `test_spec_0001_erreurs_systeme.py`.
"""

import dataclasses
import hashlib
import re
import shutil
import zipfile
from pathlib import Path

import pytest
from doubles_systeme import espionner_ouvertures
from fabriques import (
    COLONNES_BUDGET,
    COLONNES_EXPORT,
    DUPONT,
    MARTIN,
    Cellule,
    Chemins,
    Jeu,
    ajouter_membre,
    construire,
    contient_entier_isole,
    ecrire_budget,
    ecrire_charges,
    fixer_mtime,
    fuites,
    horodatage,
    lancer,
    produire,
    saisie,
    sans_page_ecrite,
    sans_trace_python,
)
from openpyxl import load_workbook
from openpyxl.worksheet.worksheet import Worksheet

from indicateurs.modele import ErreurBloquante

MARQUEUR = "[libellé masqué : contient un nom]"

ROLES = {
    "charges": "fichier de charges",
    "planif": "fichier planif",
    "budget": "fichier budget",
}
ONGLETS = {"charges": "Sciforma", "planif": "Sciforma", "budget": "Feuil1"}
CLES_RAPPORT = {"charges": "charges", "planif": "planif", "budget": "budget_obc"}

BORNE_CELLULES = re.compile(r"10[\s  .]?000[\s  .]?000")


def _fichier(chemins: Chemins, source: str) -> Path:
    chemin: Path = getattr(chemins, source)
    return chemin


def _renommer(chemins: Chemins, source: str, nom: str) -> Chemins:
    """Renomme le fichier retenu d'une source (le renommage garde sa date de modification)."""
    ancien = _fichier(chemins, source)
    nouveau = ancien.with_name(nom)
    ancien.rename(nouveau)
    return dataclasses.replace(chemins, **{source: nouveau})


def _feuille_immense(chemin: Path, onglet: str) -> None:
    """Place une seule cellule très loin : 100 001 lignes × 101 colonnes > 10 000 000 cellules."""
    mtime = chemin.stat().st_mtime
    classeur = load_workbook(chemin)
    feuille = classeur[onglet]
    assert isinstance(feuille, Worksheet)
    feuille.cell(row=100_001, column=101, value="loin")
    classeur.save(chemin)
    fixer_mtime(chemin, mtime)


def _fichier_creux(chemin: Path, taille: int) -> None:
    """Remplace le fichier par un fichier creux de `taille` octets apparents, sans données écrites."""
    mtime = chemin.stat().st_mtime
    with chemin.open("wb") as flux:
        flux.truncate(taille)
    fixer_mtime(chemin, mtime)


def _etat_des_dossiers(racine: Path) -> dict[str, tuple[bytes, int]]:
    etat: dict[str, tuple[bytes, int]] = {}
    for dossier in ("import_charges", "import_planif", "import_OBC"):
        for chemin in sorted((racine / dossier).rglob("*")):
            if chemin.is_file():
                cle = str(chemin.relative_to(racine))
                etat[cle] = (chemin.read_bytes(), chemin.stat().st_mtime_ns)
    return etat


# SPEC-0001 CA-62
@pytest.mark.parametrize("source", ["charges", "planif", "budget"])
def test_feuille_de_plus_de_dix_millions_de_cellules_refusee(
    chemins: Chemins, source: str
) -> None:
    _feuille_immense(_fichier(chemins, source), ONGLETS[source])

    execution = lancer(chemins)

    assert execution.code != 0
    assert ROLES[source] in execution.erreur
    assert BORNE_CELLULES.search(execution.erreur), execution.erreur
    assert _fichier(chemins, source).name not in execution.tout
    assert sans_trace_python(execution.tout)
    assert sans_page_ecrite(chemins)
    with pytest.raises(ErreurBloquante):
        produire(chemins)


# SPEC-0001 CA-62
def test_feuille_sous_la_borne_de_cellules_acceptee(chemins: Chemins) -> None:
    # 1 000 lignes × 101 colonnes : très en dessous de la borne, la lecture se poursuit normalement.
    mtime = chemins.charges.stat().st_mtime
    classeur = load_workbook(chemins.charges)
    feuille = classeur["Sciforma"]
    assert isinstance(feuille, Worksheet)
    feuille.cell(row=1_000, column=101, value=None)
    classeur.save(chemins.charges)
    fixer_mtime(chemins.charges, mtime)

    execution = lancer(chemins)

    assert execution.code == 0, execution.erreur
    assert not BORNE_CELLULES.search(execution.erreur)


# SPEC-0001 CA-63
@pytest.mark.parametrize("source", ["charges", "planif", "budget"])
def test_fichier_de_plus_de_200_mo_ni_ouvert_ni_lu(
    chemins: Chemins, source: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    # Révision du 2026-11-26 : la taille est contrôlée par `stat` avant toute ouverture ; un double qui
    # enregistre les ouvertures (`open`, `io.open`, donc `Path.open`, `Path.read_bytes` et `zipfile`, et
    # `os.open`) n'en relève aucune sur le fichier trop gros.
    cible = _fichier(chemins, source)
    # Témoin : à taille admise, le double relève bien l'ouverture du fichier retenu (sinon l'absence
    # d'ouverture plus bas ne prouverait rien).
    with monkeypatch.context() as temoin:
        journal_temoin = espionner_ouvertures(temoin)
        produire(chemins)
    assert journal_temoin.a_ouvert(cible), journal_temoin.ouvertures

    _fichier_creux(cible, 200_000_001)
    journal = espionner_ouvertures(monkeypatch)

    execution = lancer(chemins)

    assert execution.code != 0
    attendu = (
        f"{ROLES[source]} : taille supérieure au maximum de 200 Mo ; fichier non lu."
    )
    assert attendu in execution.erreur, execution.erreur
    assert not journal.a_ouvert(cible), "fichier de plus de 200 Mo ouvert"
    assert cible.name not in execution.tout
    assert sans_trace_python(execution.tout)
    assert sans_page_ecrite(chemins)


# SPEC-0001 CA-63
def test_fichier_de_200_mo_exactement_n_est_pas_refuse_pour_sa_taille(
    chemins: Chemins,
) -> None:
    # 200 000 000 octets : pas « plus de 200 000 000 » ; le fichier (des zéros) est refusé, mais pour son format.
    _fichier_creux(chemins.charges, 200_000_000)

    execution = lancer(chemins)

    assert execution.code != 0
    assert "taille supérieure au maximum" not in execution.erreur
    assert "fichier de charges" in execution.erreur
    assert sans_trace_python(execution.tout)


# SPEC-0001 CA-64
def test_en_tete_du_budget_citant_un_collaborateur_masque(chemins: Chemins) -> None:
    colonnes = ["Objet de Coût", "JH INT", "Suivi Dupont"]
    assert "JH EXT" in COLONNES_BUDGET
    lignes: list[tuple[Cellule, Cellule, Cellule]] = [("ARCURB", "300 JH", "x")]
    ecrire_budget(chemins.budget, lignes, colonnes=colonnes)
    fixer_mtime(chemins.budget, Jeu().mtime_budget)

    execution = lancer(chemins)

    assert execution.code != 0
    assert "JH EXT" in execution.erreur
    assert MARQUEUR in execution.erreur
    assert fuites(execution.tout) == []
    assert DUPONT.ident not in execution.tout


# SPEC-0001 CA-65
def test_en_tete_des_charges_citant_un_collaborateur_masque(chemins: Chemins) -> None:
    colonnes = [c for c in COLONNES_EXPORT if c != "Activité"] + ["Suivi Dupont"]
    ecrire_charges(chemins.charges, Jeu().saisies, colonnes=colonnes)
    fixer_mtime(chemins.charges, Jeu().mtime_charges)

    execution = lancer(chemins)

    assert execution.code != 0
    assert re.search(r"Activité(?! CAEI)", execution.erreur), execution.erreur
    for presente in ("ANNEE", "Pôle Ogur", "OBJET DE COÛT", "Nb JH interne"):
        assert presente in execution.erreur, presente
    assert MARQUEUR in execution.erreur
    assert "dupont" not in execution.tout.casefold()


# SPEC-0001 CA-66
@pytest.mark.parametrize(
    ("source", "nom"),
    [
        ("charges", "Charges_Dupont.xlsx"),
        ("planif", "Planif_Dupont.xlsx"),
        ("budget", "Budget_Dupont.xlsx"),
    ],
)
def test_nom_de_fichier_source_citant_un_collaborateur_masque_dans_le_rapport(
    chemins: Chemins, source: str, nom: str
) -> None:
    chemins = _renommer(chemins, source, nom)
    retenu = _fichier(chemins, source)
    date = produire(chemins).rapport.sources[CLES_RAPPORT[source]].date_modification

    execution = lancer(chemins)

    assert execution.code == 0, execution.erreur
    assert MARQUEUR in execution.sortie
    assert f"{date:%Y-%m-%d}" in execution.sortie
    assert hashlib.sha256(retenu.read_bytes()).hexdigest() in execution.sortie
    assert "dupont" not in execution.tout.casefold()


# SPEC-0001 CA-66
def test_nom_du_fichier_de_charges_masque_dans_une_erreur_de_conversion(
    tmp_path: Path,
) -> None:
    saisies = [*Jeu().saisies, saisie(MARTIN, jh_interne="douze")]
    chemins = _renommer(
        construire(Jeu(saisies=saisies), tmp_path / "sources"),
        "charges",
        "Charges_Dupont.xlsx",
    )

    execution = lancer(chemins)

    assert execution.code != 0
    assert MARQUEUR in execution.erreur
    assert "dupont" not in execution.tout.casefold()
    assert sans_trace_python(execution.tout)


# SPEC-0001 CA-67
@pytest.mark.parametrize("issue", ["réussie", "arrêtée"])
def test_les_dossiers_sources_ne_sont_jamais_modifies(
    tmp_path: Path, issue: str
) -> None:
    saisies = Jeu().saisies
    if issue == "arrêtée":
        saisies = [*saisies, saisie(MARTIN, jh_interne="douze")]
    chemins = construire(Jeu(saisies=saisies), tmp_path / "sources")
    # Anciens exports et fichiers étrangers laissés par l'utilisateur.
    for source, ancien in (
        ("charges", "ancien_export_charges.xlsx"),
        ("planif", "ancien_export_planif.xlsx"),
        ("budget", "ancien_budget.xlsx"),
    ):
        retenu = _fichier(chemins, source)
        copie = retenu.with_name(ancien)
        shutil.copyfile(retenu, copie)
        fixer_mtime(copie, horodatage(2026, 6, 1))
    (chemins.charges.parent / "~$verrou.xlsx").write_bytes(b"verrou")
    (chemins.budget.parent / "notes.txt").write_text("sans objet", encoding="utf-8")
    avant = _etat_des_dossiers(chemins.racine)

    execution = lancer(chemins)

    assert (execution.code == 0) == (issue == "réussie"), execution.erreur
    assert _etat_des_dossiers(chemins.racine) == avant


# --- CA-68 : messages neutres sur des fichiers nommés `*_Zorglub.xlsx` -------------------------------------

NOMS_ZORGLUB = {
    "charges": "Charges_Zorglub.xlsx",
    "planif": "Planif_Zorglub.xlsx",
    "budget": "Budget_Zorglub.xlsx",
}

SITUATIONS = [
    *[("CA-5", s) for s in ("charges", "planif", "budget")],
    ("CA-8", "charges"),
    ("CA-9", "charges"),
    *[("CA-50", s) for s in ("charges", "planif", "budget")],
    *[("CA-51", s) for s in ("charges", "planif", "budget")],
    ("CA-52", "charges"),
    ("CA-52", "budget"),
    *[("CA-54", s) for s in ("charges", "planif", "budget")],
    *[("CA-62", s) for s in ("charges", "planif", "budget")],
    *[("CA-63", s) for s in ("charges", "planif", "budget")],
]


def _provoquer(situation: str, chemin: Path, source: str) -> None:
    mtime = chemin.stat().st_mtime
    if situation == "CA-5":
        voisin = chemin.with_name("Voisin_Zorglub.xlsx")
        shutil.copyfile(chemin, voisin)
        fixer_mtime(voisin, mtime - 120)
        return
    if situation == "CA-54":
        fixer_mtime(chemin, horodatage(2026, 10, 12))
        return
    if situation == "CA-8":
        colonnes = [c for c in COLONNES_EXPORT if c != "ID"]
        ecrire_charges(chemin, Jeu().saisies, colonnes=colonnes)
    elif situation == "CA-9":
        ecrire_charges(chemin, Jeu().saisies, onglet="Export")
    elif situation == "CA-50":
        ajouter_membre(
            chemin, "xl/media/remplissage.bin", bytes(30_000_000), zipfile.ZIP_DEFLATED
        )
    elif situation == "CA-51":
        chemin.write_text("ANNEE;MOIS\n2026;9\n", encoding="utf-8")
    elif situation == "CA-52" and source == "charges":
        saisies = [saisie(MARTIN, mois=float(m)) for m in range(1, 6)]
        saisies.append(saisie(MARTIN, jh_interne="=1+1"))
        ecrire_charges(chemin, saisies)
    elif situation == "CA-52":
        ecrire_budget(chemin, [("ARCURB", "=100+100", None)])
    elif situation == "CA-62":
        _feuille_immense(chemin, ONGLETS[source])
    elif situation == "CA-63":
        _fichier_creux(chemin, 200_000_001)
    fixer_mtime(chemin, mtime)


# SPEC-0001 CA-68
@pytest.mark.parametrize(("situation", "source"), SITUATIONS)
def test_messages_neutres_ne_citent_jamais_le_nom_du_fichier(
    tmp_path: Path, situation: str, source: str
) -> None:
    chemins = construire(Jeu(), tmp_path / "sources")
    for cle, nom in NOMS_ZORGLUB.items():
        chemins = _renommer(chemins, cle, nom)
    _provoquer(situation, _fichier(chemins, source), source)

    execution = lancer(chemins)

    assert ROLES[source] in execution.erreur, execution.erreur
    assert "Zorglub" not in execution.erreur
    assert sans_trace_python(execution.tout)
    if situation in ("CA-52",):
        ligne = 7 if source == "charges" else 2
        assert contient_entier_isole(execution.erreur, ligne)
