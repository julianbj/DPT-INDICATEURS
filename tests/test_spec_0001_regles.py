"""SPEC-0001, section 4 : règles de classement (SRV-002)."""

from collections.abc import Sequence
from pathlib import Path

import pytest
from fabriques import (
    DUPONT,
    MARTIN,
    PRESTA,
    Cellule,
    Chemins,
    Jeu,
    Personne,
    ValeurToml,
    construire,
    contient_nombre,
    lancer,
    produire,
    regle,
    saisie,
)

import indicateurs.regles as regles
from indicateurs.modele import CompteBascule, LigneFaits


def _jeu(
    tmp_path: Path,
    saisies: list[dict[str, Cellule]],
    regles_bascule: list[dict[str, ValeurToml]] | None = None,
) -> Chemins:
    if regles_bascule is None:
        regles_bascule = [regle("A.5.0.0", "A.5.2.1", [PRESTA.ident])]
    return construire(Jeu(saisies=saisies, regles=regles_bascule), tmp_path / "sources")


def _par_activite(table: Sequence[LigneFaits]) -> dict[str, LigneFaits]:
    return {ligne.activite: ligne for ligne in table}


# SPEC-0001 CA-18
def test_lignes_generique_exclues_et_comptees(tmp_path: Path) -> None:
    generiques = [
        Personne("gen_0001", "Générique, Ressource", "x", "x@exemple.test"),
        Personne("gen_0002", "Ressource generique externe", "x", "y@exemple.test"),
        Personne("gen_0003", "Pool GENERIQUE", "x", "z@exemple.test"),
    ]
    saisies = [
        saisie(DUPONT, jh_interne=2.0),
        saisie(generiques[0], jh_interne=0.5, jh_at=0.25),
        saisie(generiques[1], jh_interne=1.0, jh_at=0.0),
        saisie(generiques[2], jh_interne=0.25, jh_at=0.125),
    ]
    chemins = _jeu(tmp_path, saisies, [regle("A.7.0.0", "A.7.1.0", [DUPONT.ident])])

    execution = lancer(chemins)
    resultat = produire(chemins)

    assert execution.code == 0
    assert {ligne.id_collaborateur for ligne in resultat.table} == {DUPONT.ident}
    assert resultat.rapport.lignes_generique == 3
    assert resultat.rapport.jh_interne_generique == pytest.approx(1.75)
    assert resultat.rapport.jh_at_generique == pytest.approx(0.375)
    assert contient_nombre(execution.sortie, 1.75)
    assert contient_nombre(execution.sortie, 0.375)


# SPEC-0001 CA-19
def test_bascule_d_un_collaborateur_vise_au_pole_de_depart(tmp_path: Path) -> None:
    saisies = [saisie(PRESTA, pole="A.5.0.0", activite="Ligne visée")]

    table = produire(_jeu(tmp_path, saisies)).table

    assert _par_activite(table)["Ligne visée"].pole == "A.5.2.1"


# SPEC-0001 CA-20
def test_bascule_ignore_autre_pole_et_collaborateur_non_vise(tmp_path: Path) -> None:
    saisies = [
        saisie(PRESTA, pole="A.5.0.0", activite="Visé, bon pôle"),
        saisie(PRESTA, pole="A.5.1.0", activite="Visé, autre pôle"),
        saisie(MARTIN, pole="A.5.0.0", activite="Non visé, bon pôle"),
    ]

    lignes = _par_activite(produire(_jeu(tmp_path, saisies)).table)

    assert lignes["Visé, bon pôle"].pole == "A.5.2.1"
    assert lignes["Visé, autre pôle"].pole == "A.5.1.0"
    assert lignes["Non visé, bon pôle"].pole == "A.5.0.0"


# SPEC-0001 CA-59
def test_bascule_par_egalite_exacte_jamais_par_sous_chaine(tmp_path: Path) -> None:
    saisies = [
        saisie(PRESTA, pole="A.5.0.0", activite="Identifiant exact"),
        saisie(
            PRESTA, ident="abc_at_00012", pole="A.5.0.0", activite="Suffixe en plus"
        ),
        saisie(
            PRESTA, ident="xabc_at_0001", pole="A.5.0.0", activite="Préfixe en plus"
        ),
    ]

    lignes = _par_activite(produire(_jeu(tmp_path, saisies)).table)

    assert lignes["Identifiant exact"].pole == "A.5.2.1"
    assert lignes["Suffixe en plus"].pole == "A.5.0.0"
    assert lignes["Préfixe en plus"].pole == "A.5.0.0"


# SPEC-0001 CA-21
def test_rapport_donne_les_lignes_reclassees_par_regle_zero_compris(
    tmp_path: Path,
) -> None:
    saisies = [
        saisie(PRESTA, pole="A.5.0.0", mois=8.0),
        saisie(PRESTA, pole="A.5.0.0", mois=9.0),
        saisie(MARTIN, pole="A.5.0.0"),
    ]
    bascules = [
        regle("A.5.0.0", "A.5.2.1", [PRESTA.ident]),
        regle("A.5.1.0", "A.5.3.0", [MARTIN.ident]),
    ]
    chemins = _jeu(tmp_path, saisies, bascules)

    execution = lancer(chemins)
    rapport = produire(chemins).rapport

    assert execution.code == 0
    assert rapport.bascules == [
        CompteBascule(
            rang=1, pole_depart="A.5.0.0", pole_arrivee="A.5.2.1", lignes_reclassees=2
        ),
        CompteBascule(
            rang=2, pole_depart="A.5.1.0", pole_arrivee="A.5.3.0", lignes_reclassees=0
        ),
    ]
    assert "A.5.3.0" in execution.sortie


# SPEC-0001 CA-22
def test_table_des_bascules_introuvable(chemins: Chemins, tmp_path: Path) -> None:
    absente = tmp_path / "ailleurs" / "bascules_absentes.toml"

    execution = lancer(chemins, bascules=absente)

    assert execution.code != 0
    assert str(absente) in execution.erreur


# SPEC-0001 CA-22
def test_table_des_bascules_illisible(tmp_path: Path) -> None:
    chemins = construire(
        Jeu(texte_bascules="[[regle]\npole_depart = "), tmp_path / "sources"
    )

    execution = lancer(chemins)

    assert execution.code != 0
    assert str(chemins.bascules) in execution.erreur


# SPEC-0001 CA-23
def test_classification() -> None:
    assert regles.classification("P26-104") == "Hors Socle"
    assert regles.classification("P26-1045") == ""
    assert regles.classification("ARCH-PRARCH") == "PRARCH"
    assert regles.classification("prarch") == "PRARCH"
    assert regles.classification("ARCURB") == ""


# SPEC-0001 CA-24
def test_socle() -> None:
    assert regles.est_socle("8-4 Socle commun") is True
    assert regles.est_socle("18-4 Autre") is False
    assert regles.est_socle("7-4 Autre") is False


# SPEC-0001 CA-25
def test_code_projet() -> None:
    assert regles.code_projet("P26-104 Refonte du portail") == "P26-104"
    assert regles.code_projet("PXX-YYY Projet Alpha") == "PXX-YYY"
    assert regles.code_projet("Pxxx-DAOS-01 Cadrage") == "Pxxx-DAOS-01"
    assert regles.code_projet("Suivi P26-104") == ""
    assert regles.code_projet("1-3 Étude de faisabilité") == ""


# SPEC-0001 CA-26
def test_cle_projet() -> None:
    assert regles.cle_projet("P26-104 Lot 1") == "P26-104"
    assert regles.cle_projet("P26-104 Lot 2") == "P26-104"
    assert regles.cle_projet("PXX-YYY Alpha suivi") == "PXX-YYY Alpha"
    assert regles.cle_projet("PXX-YYY Beta") == "PXX-YYY Beta"
    assert regles.cle_projet("1-3 Étude de faisabilité") == ""


# SPEC-0001 CA-27
def test_etude() -> None:
    assert regles.etude("1-3 Étude de faisabilité") == "1-3 Étude de faisabilité"
    assert regles.etude("1-4 Étude") == ""
    assert regles.etude("12-3 Étude") == ""


# SPEC-0001 CA-28
def test_cdv() -> None:
    assert regles.cdv("9 - Architecture transverse") == 9
    assert regles.groupe_activite("9 - Architecture transverse") == "CDV"
    assert regles.cdv("6 -  Gestion") == 6
    assert regles.cdv("PIN-1 Instance") is None


# SPEC-0001 CA-29
def test_groupe_par_prefixe_replie() -> None:
    for parent in ("PIN-1 Instance", "pin 2", "Pin3"):
        assert regles.groupe_activite(parent) == "PIN"
    assert regles.groupe_activite("ACTIVITÉS   diverses") == "Activité diverses"
    assert regles.groupe_activite("RI-4 Gouvernance") == "Gouvernance du département"
    assert regles.groupe_activite("RI-5 Comités") == "Gouvernance du département"


# SPEC-0001 CA-30
@pytest.mark.parametrize("inverse", [False, True])
def test_le_prefixe_le_plus_long_l_emporte(inverse: bool) -> None:
    groupes: list[tuple[str, Sequence[str]]] = [
        ("A", ["act"]),
        ("B", ["activites type run"]),
    ]
    if inverse:
        groupes.reverse()

    assert regles.groupe_activite("Activités type RUN", groupes) == "B"


# SPEC-0001 CA-31
def test_parent_non_classe(tmp_path: Path) -> None:
    saisies = [
        *Jeu().saisies,
        saisie(MARTIN, pole="A.5.0.0", parent="RAF Exemple", jh_interne=0.5),
    ]
    chemins = construire(Jeu(saisies=saisies), tmp_path / "sources")

    execution = lancer(chemins)
    resultat = produire(chemins)

    assert regles.groupe_activite("RAF Exemple") == ""
    assert {f.groupe_activite for f in resultat.table if f.parent == "RAF Exemple"} == {
        ""
    }
    (non_classe,) = resultat.rapport.parents_non_classes
    assert (non_classe.libelle, non_classe.lignes) == ("RAF Exemple", 2)
    assert non_classe.jh == pytest.approx(2.5)
    assert "RAF Exemple" in execution.sortie
    assert contient_nombre(execution.sortie, 2.5)


# SPEC-0001, section 4 : liste des Parent non classés par JH décroissant.
def test_parents_non_classes_par_jh_decroissant(tmp_path: Path) -> None:
    saisies = [
        *Jeu().saisies,
        saisie(MARTIN, pole="A.5.0.0", parent="ZZZ Divers", jh_interne=4.0),
    ]

    rapport = produire(construire(Jeu(saisies=saisies), tmp_path / "sources")).rapport

    assert [p.libelle for p in rapport.parents_non_classes] == [
        "ZZZ Divers",
        "RAF Exemple",
    ]


# SPEC-0001 CA-32
def test_categorie(chemins: Chemins) -> None:
    lignes = _par_activite(produire(chemins).table)

    assert lignes["Pxxx-DAOS-01 Cadrage"].categorie == "Activités projets terminés"
    assert lignes["P26-104 Refonte du portail"].categorie == "Projets"
    assert lignes["8-4 Socle commun"].categorie == "Autres activités"
    assert lignes["1-3 Étude de faisabilité"].categorie == "Autres activités"


# SPEC-0001 CA-33
def test_prestataire() -> None:
    assert regles.est_prestataire("Prestataire, abc_at_0001") is True
    assert regles.est_prestataire("PRESTATAIRE externe") is True
    assert regles.est_prestataire("Dupont, Jeanne") is False


# SPEC-0001 CA-34
def test_poste_obc(chemins: Chemins) -> None:
    lignes = _par_activite(produire(chemins).table)

    hors_socle = lignes["P26-104 Refonte du portail"]
    assert (hors_socle.classification, hors_socle.poste_obc) == (
        "Hors Socle",
        "Hors Socle",
    )
    assert lignes["8-4 Socle commun"].poste_obc == "ARCURB"
    prarch = lignes["PXX-YYY Projet Alpha"]
    assert (prarch.classification, prarch.poste_obc) == ("PRARCH", "ARCH-PRARCH")


# SPEC-0001, section 4 : la commande applique les règles ci-dessus à chaque ligne de la table
# (complète les tests des fonctions pures par une vérification de bout en bout).
def test_la_table_porte_les_colonnes_classees(chemins: Chemins) -> None:
    lignes = _par_activite(produire(chemins).table)

    assert lignes["PXX-YYY Projet Alpha"] == LigneFaits(
        annee_mois="2026-08",
        id_collaborateur=PRESTA.ident,
        nom=PRESTA.nom,
        est_prestataire=True,
        pole="A.5.2.1",
        parent="9 - Architecture transverse",
        cdv=9,
        groupe_activite="CDV",
        categorie="Projets",
        activite="PXX-YYY Projet Alpha",
        objet_cout="ARCH-PRARCH",
        classification="PRARCH",
        poste_obc="ARCH-PRARCH",
        socle=False,
        code_projet="PXX-YYY",
        cle_projet="PXX-YYY Projet",
        etude="",
        jh_interne=0.0,
        jh_at=3.25,
    )
    socle = lignes["8-4 Socle commun"]
    assert (socle.socle, socle.groupe_activite, socle.pole) == (
        True,
        "Gouvernance du département",
        "A.5.3.0",
    )
    assert socle.est_prestataire is False
    etude = lignes["1-3 Étude de faisabilité"]
    assert (etude.etude, etude.groupe_activite, etude.cdv) == (
        "1-3 Étude de faisabilité",
        "",
        None,
    )
