"""SPEC-0001, section 3 : lecture du fichier de charges (SRV-002)."""

import dataclasses
import re
from pathlib import Path

import pytest
from fabriques import (
    COLONNES_EXPORT,
    COLONNES_LUES,
    DUPONT,
    MARTIN,
    Cellule,
    Chemins,
    Jeu,
    construire,
    contient_entier_isole,
    ecrire_charges,
    fixer_mtime,
    lancer,
    ligne_vide,
    produire,
    regle,
    saisie,
    sans_trace_python,
)

from indicateurs.modele import ErreurBloquante, LigneFaits

COLONNES_TABLE = {
    "annee_mois",
    "id_collaborateur",
    "nom",
    "est_prestataire",
    "pole",
    "parent",
    "cdv",
    "groupe_activite",
    "categorie",
    "activite",
    "objet_cout",
    "classification",
    "poste_obc",
    "socle",
    "code_projet",
    "cle_projet",
    "etude",
    "jh_interne",
    "jh_at",
}


def _jeu(tmp_path: Path, saisies: list[dict[str, Cellule]]) -> Chemins:
    # Une seule règle, visant Dupont depuis un pôle que personne n'occupe : aucun reclassement.
    regles = [regle("A.7.0.0", "A.7.1.0", [DUPONT.ident])]
    return construire(Jeu(saisies=saisies, regles=regles), tmp_path / "sources")


def _cinq_lignes_valides() -> list[dict[str, Cellule]]:
    """Lignes Excel 2 à 6 valides : une ligne fautive ajoutée ensuite est la ligne Excel 7."""
    return [saisie(MARTIN, mois=float(m)) for m in range(1, 6)]


# SPEC-0001 CA-7
def test_ordre_des_colonnes_et_colonnes_en_trop_sans_effet(tmp_path: Path) -> None:
    saisies = Jeu().saisies
    chemins_a = construire(Jeu(saisies=saisies), tmp_path / "a")
    chemins_b = construire(Jeu(saisies=saisies), tmp_path / "b")
    colonnes_b = list(reversed(COLONNES_LUES)) + ["Colonne en trop", "Autre ajout"]
    avec_ajouts: list[dict[str, Cellule]] = []
    for ligne in saisies:
        enrichie = dict(ligne)
        enrichie["Colonne en trop"] = "x"
        enrichie["Autre ajout"] = 42
        avec_ajouts.append(enrichie)
    ecrire_charges(chemins_b.charges, avec_ajouts, colonnes=colonnes_b)
    fixer_mtime(chemins_b.charges, Jeu().mtime_charges)

    table_a = produire(chemins_a).table
    table_b = produire(chemins_b).table

    assert len(table_a) == 8
    assert table_a == table_b


# SPEC-0001 CA-8
# Cas « ID et Nom présentes » : le message cite les colonnes manquantes et les colonnes présentes.
def test_colonnes_manquantes_citees_avec_les_colonnes_presentes(
    chemins: Chemins,
) -> None:
    colonnes = [c for c in COLONNES_EXPORT if c not in ("MOIS", "Nb JH AT")]
    ecrire_charges(chemins.charges, Jeu().saisies, colonnes=colonnes)

    execution = lancer(chemins)

    assert execution.code != 0
    assert "MOIS" in execution.erreur
    assert "Nb JH AT" in execution.erreur
    for presente in (
        "ANNEE",
        "OBJET DE COÛT",
        "Pôle Ogur",
        "Activité",
        "Parent",
        "Nb JH interne",
    ):
        assert presente in execution.erreur


# SPEC-0001 CA-8
# Révision du 2026-11-24 : quand `ID` ou `Nom` manque, les noms ne sont pas connus ; le message nomme le
# « fichier de charges », cite la colonne attendue manquante et ne cite aucune colonne présente.
@pytest.mark.parametrize("manquante", ["ID", "Nom"])
def test_id_ou_nom_manquant_message_neutre_sans_colonne_presente(
    chemins: Chemins, manquante: str
) -> None:
    colonnes = [c for c in COLONNES_EXPORT if c != manquante] + ["Entete_Zorglub"]
    ecrire_charges(chemins.charges, Jeu().saisies, colonnes=colonnes)
    fixer_mtime(chemins.charges, Jeu().mtime_charges)

    execution = lancer(chemins)

    assert execution.code != 0
    assert "fichier de charges" in execution.erreur
    assert re.search(rf"(?<!\w){manquante}(?!\w)", execution.erreur)
    assert "Zorglub" not in execution.tout
    for presente in ("Pôle Ogur", "OBJET DE COÛT", "Nb JH interne", "Secteur"):
        assert presente not in execution.erreur, presente
    assert chemins.charges.name not in execution.tout
    assert sans_trace_python(execution.tout)


# SPEC-0001 CA-9
# Révision du 2026-11-24 : le message nomme le « fichier de charges » et cite l'onglet attendu `Sciforma`,
# sans citer aucun onglet présent.
def test_onglet_sciforma_absent_cite_l_onglet_attendu_sans_les_presents(
    chemins: Chemins,
) -> None:
    ecrire_charges(
        chemins.charges,
        Jeu().saisies,
        onglet="Onglet_Zorglub",
        autres_onglets=["Synthèse"],
    )
    fixer_mtime(chemins.charges, Jeu().mtime_charges)

    execution = lancer(chemins)

    assert execution.code != 0
    assert "fichier de charges" in execution.erreur
    assert "Sciforma" in execution.erreur
    assert "Zorglub" not in execution.tout
    assert "Synthèse" not in execution.tout
    assert chemins.charges.name not in execution.tout
    assert sans_trace_python(execution.tout)


# SPEC-0001 CA-10
def test_lignes_vides_ou_blanches_ignorees_et_comptees(tmp_path: Path) -> None:
    melange: dict[str, Cellule] = dict.fromkeys(COLONNES_EXPORT, "")
    melange.update({"ANNEE": "  ", "Nom": "    ", "Nb JH AT": " "})
    saisies = [
        saisie(DUPONT, mois=8.0),
        ligne_vide(),
        saisie(DUPONT, mois=9.0),
        melange,
        ligne_vide(),
    ]
    chemins = _jeu(tmp_path, saisies)

    execution = lancer(chemins)
    rapport = produire(chemins).rapport

    assert execution.code == 0
    assert rapport.lignes_vides == 3
    assert rapport.lignes_lues == 5
    assert rapport.lignes_table == 2


# SPEC-0001 CA-11
@pytest.mark.parametrize("colonne", ["Nb JH interne", "Nb JH AT"])
@pytest.mark.parametrize("valeur", ["douze", None])
def test_jh_vide_ou_non_numerique_arrete_la_commande(
    tmp_path: Path, colonne: str, valeur: str | None
) -> None:
    fautive = saisie(MARTIN)
    fautive[colonne] = valeur
    chemins = _jeu(tmp_path, [*_cinq_lignes_valides(), fautive])

    execution = lancer(chemins)

    assert execution.code != 0
    assert contient_entier_isole(execution.erreur, 7)
    assert colonne in execution.erreur
    if valeur is not None:
        assert valeur in execution.erreur
    assert sans_trace_python(execution.tout)
    with pytest.raises(ErreurBloquante):
        produire(chemins)


# SPEC-0001 CA-12
@pytest.mark.parametrize(
    ("colonne", "valeur", "brute"),
    [
        ("ANNEE", "deux mille", "deux mille"),
        ("ANNEE", 2026.5, "2026.5"),
        ("MOIS", "mars", "mars"),
        ("MOIS", 9.5, "9.5"),
        ("MOIS", 13, "13"),
        ("MOIS", 0, "0"),
    ],
)
def test_annee_ou_mois_invalide_arrete_la_commande(
    tmp_path: Path, colonne: str, valeur: Cellule, brute: str
) -> None:
    fautive = saisie(MARTIN)
    fautive[colonne] = valeur
    chemins = _jeu(tmp_path, [*_cinq_lignes_valides(), fautive])

    execution = lancer(chemins)

    assert execution.code != 0
    assert contient_entier_isole(execution.erreur, 7)
    assert colonne in execution.erreur
    assert re.search(rf"(?<![\d.,]){re.escape(brute)}(?![.,]?\d)", execution.erreur)
    assert sans_trace_python(execution.tout)


# SPEC-0001 CA-13
@pytest.mark.parametrize("colonne", ["ID", "Nom", "Activité", "Parent"])
def test_champ_obligatoire_vide_arrete_la_commande(
    tmp_path: Path, colonne: str
) -> None:
    fautive = saisie(MARTIN)
    fautive[colonne] = None
    chemins = _jeu(tmp_path, [*_cinq_lignes_valides(), fautive])

    execution = lancer(chemins)

    assert execution.code != 0
    assert contient_entier_isole(execution.erreur, 7)
    assert colonne in execution.erreur
    assert sans_trace_python(execution.tout)


# SPEC-0001 CA-14
def test_annee_mois_depuis_nombres_ou_textes(tmp_path: Path) -> None:
    saisies = [
        saisie(DUPONT, annee=2026.0, mois=3.0, activite="Activité nombres"),
        saisie(DUPONT, annee="2026", mois="11", activite="Activité textes"),
    ]
    table = produire(_jeu(tmp_path, saisies)).table

    par_activite = {ligne.activite: ligne.annee_mois for ligne in table}
    assert par_activite == {"Activité nombres": "2026-03", "Activité textes": "2026-11"}


# SPEC-0001 CA-15
def test_meme_mois_de_deux_annees_distinctes(tmp_path: Path) -> None:
    saisies = [
        saisie(DUPONT, annee=2026.0, mois=1.0),
        saisie(DUPONT, annee=2027.0, mois=1.0),
    ]

    table = produire(_jeu(tmp_path, saisies)).table

    assert sorted(ligne.annee_mois for ligne in table) == ["2026-01", "2027-01"]


# SPEC-0001 CA-16
def test_valeurs_texte_debarrassees_des_espaces(tmp_path: Path) -> None:
    ligne = saisie(
        DUPONT,
        parent="  PIN-1 Instance  ",
        activite="  P26-104 Refonte du portail ",
        objet_cout=" ARCURB  ",
        pole="  A.5.9.0 ",
        ident="  dpj_0001 ",
        nom=" Dupont, Jeanne  ",
    )

    (faits,) = produire(_jeu(tmp_path, [ligne])).table

    assert faits.parent == "PIN-1 Instance"
    assert faits.activite == "P26-104 Refonte du portail"
    assert faits.objet_cout == "ARCURB"
    assert faits.pole == "A.5.9.0"
    assert faits.id_collaborateur == "dpj_0001"
    assert faits.nom == "Dupont, Jeanne"


# SPEC-0001 CA-17
def test_table_a_19_colonnes_sans_valeur_des_colonnes_non_lues(tmp_path: Path) -> None:
    ligne = saisie(DUPONT, secteur="SecteurSecret", activite_caei="CaeiSecret")
    ligne.update({"Prénom": "PrenomSecret", "email": "courriel.secret@exemple.test"})

    table = produire(_jeu(tmp_path, [ligne])).table

    noms = {f.name for f in dataclasses.fields(LigneFaits)}
    assert noms == COLONNES_TABLE
    assert len(dataclasses.fields(LigneFaits)) == 19
    valeurs = " ".join(str(v) for faits in table for v in dataclasses.astuple(faits))
    for secret in ("SecteurSecret", "CaeiSecret", "PrenomSecret", "courriel.secret"):
        assert secret not in valeurs


# SPEC-0001 CA-60
def test_jh_negatif_conserve_et_compte(tmp_path: Path) -> None:
    saisies = [
        saisie(DUPONT, mois=8.0, jh_interne=3.0),
        saisie(DUPONT, mois=9.0, jh_interne=-1.5, activite="Correction de saisie"),
    ]
    chemins = _jeu(tmp_path, saisies)

    execution = lancer(chemins)
    resultat = produire(chemins)

    assert execution.code == 0
    assert execution.erreur == ""
    correction = [f for f in resultat.table if f.activite == "Correction de saisie"]
    assert [f.jh_interne for f in correction] == [-1.5]
    assert resultat.rapport.jh_interne_total == pytest.approx(1.5)


# SPEC-0001 CA-61
def test_meme_id_noms_differents_un_seul_collaborateur(tmp_path: Path) -> None:
    saisies = [
        saisie(DUPONT, ident="zzz_0001", nom="Exemple, Alice", mois=8.0),
        saisie(DUPONT, ident="zzz_0001", nom="EXEMPLE Alice", mois=9.0),
    ]

    rapport = produire(_jeu(tmp_path, saisies)).rapport

    assert rapport.collaborateurs_distincts == 1
