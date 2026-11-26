"""SPEC-0001, sections 6 et 7 : contrôles de cohérence bloquants, commande et rapport (SRV-002, SRV-005)."""

import dataclasses
import shutil
from pathlib import Path

import pytest
from fabriques import (
    COLONNES_EXPORT,
    DUPONT,
    Chemins,
    Jeu,
    construire,
    contient_nombre,
    ecrire_charges,
    fuites,
    lancer,
    produire,
    saisie,
    sans_trace_python,
)

from indicateurs.controles import controler_table
from indicateurs.modele import CompteursLecture, ErreurBloquante, LigneFaits

BASE = LigneFaits(
    annee_mois="2026-09",
    id_collaborateur="dpj_0001",
    nom="Dupont, Jeanne",
    est_prestataire=False,
    pole="A.5.1.0",
    parent="PIN-1 Instance",
    cdv=None,
    groupe_activite="PIN",
    categorie="Autres activités",
    activite="Réunion d'équipe",
    objet_cout="ARCURB",
    classification="",
    poste_obc="ARCURB",
    socle=False,
    code_projet="",
    cle_projet="",
    etude="",
    jh_interne=0.0,
    jh_at=0.0,
)


def _ligne(
    jh_interne: float,
    jh_at: float = 0.0,
    groupe: str = "PIN",
    categorie: str = "Autres activités",
) -> LigneFaits:
    return dataclasses.replace(
        BASE,
        jh_interne=jh_interne,
        jh_at=jh_at,
        groupe_activite=groupe,
        categorie=categorie,
    )


def _compteurs(
    table: list[LigneFaits],
    *,
    lignes_vides: int = 1,
    lignes_generique: int = 1,
    ecart_interne: float = 0.0,
    ecart_at: float = 0.0,
    ecart_lignes: int = 0,
) -> CompteursLecture:
    """Compteurs de lecture cohérents avec `table`, décalés des écarts demandés."""
    return CompteursLecture(
        lignes_lues=len(table) + lignes_vides + lignes_generique + ecart_lignes,
        lignes_vides=lignes_vides,
        lignes_generique=lignes_generique,
        jh_interne_lu=sum(f.jh_interne for f in table) + 0.5 + ecart_interne,
        jh_at_lu=sum(f.jh_at for f in table) + 0.25 + ecart_at,
        jh_interne_generique=0.5,
        jh_at_generique=0.25,
    )


# SPEC-0001, section 6 : des compteurs cohérents ne déclenchent aucun contrôle (témoin des tests suivants).
def test_table_coherente_passe_les_controles() -> None:
    table = [_ligne(2.0, 0.5), _ligne(1.0, groupe="", categorie="Projets")]

    controler_table(table, _compteurs(table, ecart_interne=0.004))


# SPEC-0001 CA-40
@pytest.mark.parametrize("colonne", ["interne", "at"])
def test_ecart_de_totaux_jh_arrete(colonne: str) -> None:
    table = [_ligne(6.0, 2.0), _ligne(4.0, 1.0)]  # table : 10 interne, 3 AT
    if colonne == "interne":
        compteurs, obtenu, attendu = _compteurs(table, ecart_interne=0.25), 10.0, 10.25
    else:
        compteurs, obtenu, attendu = _compteurs(table, ecart_at=0.25), 3.0, 3.25

    with pytest.raises(ErreurBloquante) as erreur:
        controler_table(table, compteurs)

    assert contient_nombre(str(erreur.value), obtenu)
    assert contient_nombre(str(erreur.value), attendu)


# SPEC-0001 CA-41
def test_ecart_de_nombre_de_lignes_arrete() -> None:
    table = [_ligne(1.0), _ligne(1.0), _ligne(1.0)]
    compteurs = _compteurs(
        table, lignes_vides=2, lignes_generique=3, ecart_lignes=4
    )  # 12 lus

    with pytest.raises(ErreurBloquante) as erreur:
        controler_table(table, compteurs)

    assert contient_nombre(str(erreur.value), 3)
    assert contient_nombre(str(erreur.value), 7)  # 12 − 2 − 3


# SPEC-0001 CA-42
def test_ecart_entre_groupes_et_total_arrete() -> None:
    table = [
        _ligne(1.25),
        _ligne(2.0, 0.5, groupe="Groupe fantôme"),
    ]  # total 3.75, groupes connus 1.25

    with pytest.raises(ErreurBloquante) as erreur:
        controler_table(table, _compteurs(table))

    assert contient_nombre(str(erreur.value), 1.25)
    assert contient_nombre(str(erreur.value), 3.75)


# SPEC-0001 CA-43
def test_ecart_entre_categories_et_total_arrete() -> None:
    table = [_ligne(1.25), _ligne(1.0), _ligne(2.0, 0.5, categorie="Catégorie fantôme")]

    with pytest.raises(ErreurBloquante) as erreur:
        controler_table(table, _compteurs(table))

    message = str(erreur.value)
    assert contient_nombre(message, 2.25) and contient_nombre(message, 4.75)  # JH
    assert contient_nombre(message, 2) and contient_nombre(message, 3)  # lignes


# SPEC-0001 CA-44
def test_jeu_coherent_code_zero_et_rapport_complet(chemins: Chemins) -> None:
    execution = lancer(chemins)
    rapport = produire(chemins).rapport

    assert execution.code == 0
    assert execution.erreur == ""
    assert (
        rapport.lignes_lues,
        rapport.lignes_vides,
        rapport.lignes_generique,
        rapport.lignes_table,
    ) == (
        10,
        1,
        1,
        8,
    )
    assert rapport.jh_interne_total == pytest.approx(10.25)
    assert rapport.jh_at_total == pytest.approx(4.0)
    assert contient_nombre(execution.sortie, 10.25)
    for compte in (10, 1, 8, 4):
        assert contient_nombre(execution.sortie, compte)


# SPEC-0001 CA-45
@pytest.mark.parametrize(
    "panne",
    [
        "dossier absent",
        "classeur invalide",
        "colonne absente",
        "bascules absentes",
        "jh non numérique",
    ],
)
def test_toute_erreur_bloquante_code_non_nul_et_message_sur_stderr(
    tmp_path: Path, panne: str
) -> None:
    jeu = Jeu()
    if panne == "jh non numérique":
        jeu.saisies.append(saisie(DUPONT, jh_at="beaucoup"))
    chemins = construire(jeu, tmp_path / "sources")
    if panne == "dossier absent":
        shutil.rmtree(chemins.racine / "import_charges")
    if panne == "colonne absente":
        colonnes = [c for c in COLONNES_EXPORT if c != "Parent"]
        ecrire_charges(chemins.charges, jeu.saisies, colonnes=colonnes)
    if panne == "classeur invalide":
        chemins.planif.write_text("pas un classeur", encoding="utf-8")
    if panne == "bascules absentes":
        chemins.bascules.unlink()

    execution = lancer(chemins)

    assert execution.code != 0
    assert execution.erreur.strip() != ""
    assert sans_trace_python(execution.tout)


# SPEC-0001 CA-46
def test_aucun_nom_ni_identifiant_sur_les_sorties(chemins: Chemins) -> None:
    execution = lancer(chemins)

    assert execution.code == 0
    assert fuites(execution.sortie) == []
    assert fuites(execution.erreur) == []


# SPEC-0001 CA-46
def test_aucun_nom_ni_identifiant_dans_les_avertissements(tmp_path: Path) -> None:
    # Un jeu qui déclenche des avertissements : identifiant visé absent, total budget divergent.
    jeu = Jeu()
    jeu.regles[0]["identifiants"] = ["abc_at_0001", "zzz_0404"]
    jeu.budget[-1] = (None, "900 JH", "150 JH")
    execution = lancer(construire(jeu, tmp_path / "sources"))

    assert execution.code == 0
    assert execution.erreur.strip() != ""
    assert fuites(execution.tout) == []
    assert "zzz_0404" not in execution.tout
