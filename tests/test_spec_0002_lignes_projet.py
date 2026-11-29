"""SPEC-0002, sections 1, 2, 4, 5 et 6 : dernier mois, lignes projet, base de projection OBC (SRV-004)."""

from datetime import UTC, datetime
from pathlib import Path

import pytest
from fabriques import (
    DUPONT,
    MARTIN,
    Cellule,
    Chemins,
    Jeu,
    Personne,
    construire,
    contient_nombre,
    horodatage,
    lancer,
    produire,
    regle,
    saisie,
    sans_trace_python,
    tache,
)

from indicateurs.controles import controler_indicateurs
from indicateurs.modele import (
    BaseProjection,
    ErreurBloquante,
    Indicateurs,
    LigneFaits,
    LigneProjet,
    PlanifSansSaisie,
)


def _ligne(
    activite: str,
    annee: int,
    mois: int,
    jh_interne: float,
    jh_at: float = 0.0,
    *,
    qui: Personne = DUPONT,
    pole: str = "A.5.1.0",
    parent: str = "PIN-1 Instance",
) -> dict[str, Cellule]:
    return saisie(
        qui,
        annee=float(annee),
        mois=float(mois),
        activite=activite,
        parent=parent,
        pole=pole,
        jh_interne=jh_interne,
        jh_at=jh_at,
    )


def _jeu(
    tmp_path: Path,
    saisies: list[dict[str, Cellule]],
    mtime_charges: float | None = None,
) -> Chemins:
    jeu = Jeu(saisies=saisies, regles=[regle("A.7.0.0", "A.7.1.0", [DUPONT.ident])])
    if mtime_charges is not None:
        jeu.mtime_charges = mtime_charges
    return construire(jeu, tmp_path / "sources")


def _projets(chemins: Chemins) -> dict[str, LigneProjet]:
    return {p.cle_projet: p for p in produire(chemins).indicateurs.lignes_projet}


# SPEC-0002 CA-1
def test_dernier_mois_y_compris_a_zero_jh(tmp_path: Path) -> None:
    saisies = [
        _ligne("Réunion d'équipe", 2026, 11, 1.0),
        _ligne("Réunion d'équipe", 2026, 12, 2.0),
        _ligne("Réunion d'équipe", 2027, 1, 0.0),
        _ligne("P26-104 Refonte", 2027, 1, 0.0, qui=MARTIN),
    ]

    resultat = produire(_jeu(tmp_path, saisies, horodatage(2027, 2, 3)))

    assert resultat.indicateurs.dernier_mois == "2027-01"


# SPEC-0002 CA-2
def test_une_ligne_projet_par_cle_tous_collaborateurs_et_poles(tmp_path: Path) -> None:
    saisies = [
        _ligne("P26-104 Lot 1", 2026, 9, 1.0, 0.5, qui=DUPONT, pole="A.5.1.0"),
        _ligne("P26-104 Lot 2", 2026, 9, 2.0, 0.25, qui=MARTIN, pole="A.5.0.0"),
        _ligne("P26-104 Lot 1", 2026, 8, 0.5, 0.0, qui=MARTIN, pole="A.5.0.0"),
    ]

    lignes = produire(_jeu(tmp_path, saisies)).indicateurs.lignes_projet

    assert [p.cle_projet for p in lignes] == ["P26-104"]
    (projet,) = lignes
    assert projet.code_projet == "P26-104"
    assert set(projet.jh_par_mois) == {"2026-08", "2026-09"}
    assert projet.jh_par_mois["2026-09"] == pytest.approx((3.0, 0.75))
    assert projet.jh_par_mois["2026-08"] == pytest.approx((0.5, 0.0))


# SPEC-0002 CA-3
def test_activites_projets_terminés_hors_des_lignes_projet(tmp_path: Path) -> None:
    saisies = [
        _ligne("P26-500 Projet clos", 2026, 9, 1.0),
        _ligne("P26-500 Projet clos", 2026, 9, 5.0, parent="Activités post projets"),
        _ligne("P26-600 Autre clos", 2026, 9, 2.0, parent="Activités post projets"),
    ]

    projets = _projets(_jeu(tmp_path, saisies))

    assert set(projets) == {"P26-500"}
    assert projets["P26-500"].jh_par_mois["2026-09"] == pytest.approx((1.0, 0.0))


# SPEC-0002 CA-4
def test_premiere_et_derniere_saisie(tmp_path: Path) -> None:
    saisies = [
        _ligne("P26-104 Refonte", 2026, 3, 1.0),
        _ligne("P26-104 Refonte", 2026, 5, 1.0),
        _ligne("P26-104 Refonte", 2026, 8, 0.0, 0.5),
        _ligne("P26-104 Refonte", 2026, 9, 0.0),
    ]

    projet = _projets(_jeu(tmp_path, saisies))["P26-104"]

    assert (projet.premiere_saisie, projet.derniere_saisie) == ("2026-03", "2026-08")


# SPEC-0002 CA-5
def test_ligne_projet_sans_saisie(tmp_path: Path) -> None:
    saisies = [
        _ligne("P26-200 Projet dormant", 2026, 8, 0.0),
        _ligne("P26-200 Projet dormant", 2026, 9, 0.0, qui=MARTIN),
        _ligne("Réunion d'équipe", 2026, 9, 1.0),
    ]

    projet = _projets(_jeu(tmp_path, saisies))["P26-200"]

    assert (projet.premiere_saisie, projet.derniere_saisie, projet.alerte) == (
        "",
        "",
        "sans saisie",
    )


def _saisies_inactivite() -> list[dict[str, Cellule]]:
    """Dernier mois des données 2026-09 ; P26-601 : dernière saisie 2026-06 ; P26-602 : 2026-07."""
    return [
        _ligne("P26-601 Projet ancien", 2026, 6, 1.0),
        _ligne("P26-602 Projet récent", 2026, 7, 1.0),
        _ligne("Réunion d'équipe", 2026, 9, 1.0),
    ]


# SPEC-0002 CA-6
def test_alerte_inactif_a_trois_mois(tmp_path: Path) -> None:
    projets = _projets(_jeu(tmp_path, _saisies_inactivite()))

    assert projets["P26-601"].alerte == "inactif"
    assert projets["P26-602"].alerte == ""


# SPEC-0002 CA-7
def test_ecart_en_mois_tient_compte_de_l_annee(tmp_path: Path) -> None:
    saisies = [
        _ligne("P26-701 Écart trois", 2026, 11, 1.0),
        _ligne("P26-702 Écart deux", 2026, 12, 1.0),
        _ligne("P26-703 Écart douze", 2026, 2, 1.0),
        _ligne("Réunion d'équipe", 2027, 2, 1.0),
    ]

    projets = _projets(_jeu(tmp_path, saisies, horodatage(2027, 3, 3)))

    assert projets["P26-701"].alerte == "inactif"
    assert projets["P26-702"].alerte == ""
    assert projets["P26-703"].alerte == "inactif"


# SPEC-0002 CA-8
def test_alertes_independantes_de_la_date_du_jour(tmp_path: Path) -> None:
    chemins = _jeu(tmp_path, _saisies_inactivite())
    dates = [
        datetime(2026, 10, 10, 12, tzinfo=UTC),
        datetime(2031, 6, 15, 12, tzinfo=UTC),
        datetime(2026, 7, 1, 12, tzinfo=UTC),
    ]

    resultats = [produire(chemins, maintenant=d).indicateurs for d in dates]

    assert resultats[0] == resultats[1] == resultats[2]
    alertes = {p.cle_projet: p.alerte for p in resultats[0].lignes_projet}
    assert alertes == {"P26-601": "inactif", "P26-602": ""}


# SPEC-0002 CA-9
def test_residu_flottant_ne_porte_pas_de_saisie(tmp_path: Path) -> None:
    saisies = [
        _ligne("P26-901 Résidu", 2026, 9, 0.00001),
        _ligne("P26-902 Petite saisie", 2026, 9, 0.05),
    ]

    projets = _projets(_jeu(tmp_path, saisies))

    assert (projets["P26-901"].derniere_saisie, projets["P26-901"].alerte) == (
        "",
        "sans saisie",
    )
    assert (projets["P26-902"].derniere_saisie, projets["P26-902"].alerte) == (
        "2026-09",
        "",
    )


# SPEC-0002 CA-16
def test_base_de_projection(chemins: Chemins) -> None:
    base = produire(chemins).indicateurs.base_projection_obc

    assert base == BaseProjection(annee_reference=2026, mois_ecoules=9, mois_restants=3)


# SPEC-0002 CA-17
def test_table_vide_sans_base_et_sans_erreur(tmp_path: Path) -> None:
    chemins = _jeu(tmp_path, [])

    execution = lancer(chemins)
    indicateurs = produire(chemins).indicateurs

    assert execution.code == 0
    assert sans_trace_python(execution.tout)
    assert indicateurs.dernier_mois == ""
    assert indicateurs.lignes_projet == []
    assert indicateurs.base_projection_obc is None


# SPEC-0002 CA-25
def test_base_de_projection_en_janvier(tmp_path: Path) -> None:
    saisies = [
        _ligne("Réunion d'équipe", a, m, 1.0)
        for a, m in ((2026, 10), (2026, 11), (2026, 12), (2027, 1))
    ]

    base = produire(
        _jeu(tmp_path, saisies, horodatage(2027, 2, 3))
    ).indicateurs.base_projection_obc

    assert base == BaseProjection(
        annee_reference=2027, mois_ecoules=1, mois_restants=11
    )


# SPEC-0002 CA-18
def test_ecart_entre_lignes_projet_et_table_arrete() -> None:
    table = [
        LigneFaits(
            annee_mois="2026-09",
            id_collaborateur="dpj_0001",
            nom="Dupont, Jeanne",
            est_prestataire=False,
            pole="A.5.1.0",
            parent="PIN-1 Instance",
            cdv=None,
            groupe_activite="PIN",
            categorie="Projets",
            activite="P26-104 Refonte",
            objet_cout="P26-104",
            classification="Hors Socle",
            poste_obc="Hors Socle",
            socle=False,
            code_projet="P26-104",
            cle_projet="P26-104",
            etude="",
            jh_interne=2.25,
            jh_at=0.5,
        )
    ]
    projet = LigneProjet(
        cle_projet="P26-104",
        code_projet="P26-104",
        jh_par_mois={"2026-09": (1.5, 0.5)},
        premiere_saisie="2026-09",
        derniere_saisie="2026-09",
        alerte="",
    )
    indicateurs = Indicateurs(
        dernier_mois="2026-09",
        lignes_projet=[projet],
        planif_sans_saisie=PlanifSansSaisie(
            fichier_source="planif.xlsx", nombre=0, lignes=[]
        ),
        base_projection_obc=BaseProjection(
            annee_reference=2026, mois_ecoules=9, mois_restants=3
        ),
    )

    with pytest.raises(ErreurBloquante) as erreur:
        controler_indicateurs(table, indicateurs)

    assert contient_nombre(str(erreur.value), 1.5)
    assert contient_nombre(str(erreur.value), 2.25)


# SPEC-0002 CA-19
def test_rapport_des_indicateurs(tmp_path: Path) -> None:
    jeu = Jeu()
    jeu.taches += [
        tache("1.5", "Tâche à chiffrer", "à voir"),
        tache("1.6", "Tâche vide", None),
    ]
    chemins = construire(jeu, tmp_path / "sources")

    execution = lancer(chemins)
    rapport = produire(chemins).rapport

    assert execution.code == 0
    assert rapport.dernier_mois == "2026-09"
    assert (
        rapport.lignes_projet,
        rapport.lignes_sans_saisie,
        rapport.lignes_inactif,
    ) == (4, 1, 1)
    assert (rapport.lignes_planif_sans_saisie, rapport.feuilles_non_convertibles) == (
        3,
        2,
    )
    assert "2026-09" in execution.sortie
    for compte in (4, 1, 3, 2):
        assert contient_nombre(execution.sortie, compte)


# SPEC-0002 CA-22
def test_dernier_mois_posterieur_a_l_export_de_charges_avertit(tmp_path: Path) -> None:
    saisies = [
        _ligne("Réunion d'équipe", 2026, 8, 1.0),
        _ligne("Réunion d'équipe", 2026, 9, 1.0),
    ]
    chemins = _jeu(tmp_path, saisies, horodatage(2026, 8, 15))

    execution = lancer(chemins)

    assert execution.code == 0
    assert "2026-09" in execution.erreur
    assert "2026-08" in execution.erreur
    assert produire(chemins).indicateurs.dernier_mois == "2026-09"


# SPEC-0002 CA-22
def test_dernier_mois_egal_au_mois_de_l_export_sans_avertissement(
    tmp_path: Path,
) -> None:
    saisies = [
        _ligne("Réunion d'équipe", 2026, 8, 1.0),
        _ligne("Réunion d'équipe", 2026, 9, 1.0),
    ]

    execution = lancer(_jeu(tmp_path, saisies, horodatage(2026, 9, 20)))

    assert execution.code == 0
    assert execution.erreur == ""
