"""SPEC-0002, section 3 : liste planif « sans aucune saisie » (SRV-004)."""

import dataclasses
from pathlib import Path

import pytest
from fabriques import (
    COLONNES_PLANIF,
    NOM_PLANIF,
    Cellule,
    Chemins,
    Jeu,
    construire,
    contient_entier_isole,
    ecrire_planif,
    fuites,
    lancer,
    produire,
    rapport_sans_pages,
    sans_page_ecrite,
    sans_trace_python,
    tache,
)

from indicateurs.modele import LignePlanif


def _jeu(tmp_path: Path, taches: list[dict[str, Cellule]]) -> Chemins:
    return construire(Jeu(taches=taches), tmp_path / "sources")


def _wbs_listes(chemins: Chemins) -> list[str]:
    return sorted(
        ligne.wbs for ligne in produire(chemins).indicateurs.planif_sans_saisie.lignes
    )


# SPEC-0002 CA-10
def test_seules_les_feuilles_a_charge_nulle_sont_listees(chemins: Chemins) -> None:
    # Jeu cohérent : deux racines et le groupe « 2 » à charge 0, feuilles 1.1, 2.1, 3.1 à charge 0.
    assert _wbs_listes(chemins) == ["1.1", "2.1", "3.1"]


# SPEC-0002 CA-11
def test_charge_finale_nombre_ou_texte(tmp_path: Path) -> None:
    taches = [
        tache("1", "Programme", 5),
        tache("1.1", "Zéro en nombre", 0),
        tache("1.2", "Zéro en texte", "0,00j"),
        tache("1.3", "Douze et demi", "12,50j"),
        tache("1.4", "Un centième", 0.01),
    ]

    assert _wbs_listes(_jeu(tmp_path, taches)) == ["1.1", "1.2"]


# SPEC-0002 CA-12
def test_charge_non_convertible_ecartee_et_signalee(tmp_path: Path) -> None:
    taches = [
        tache("1", "Programme", 5),
        tache("1.1", "Libellé charge vide", None),
        tache("1.2", "Libellé charge tiret", "-"),
        tache("1.3", "Libellé charge libre", "à voir"),
        tache("1.4", "Libellé charge nulle", 0),
    ]
    chemins = _jeu(tmp_path, taches)

    execution = lancer(chemins)
    resultat = produire(chemins)

    assert execution.code == 0
    assert _wbs_listes(chemins) == ["1.4"]
    assert resultat.rapport.feuilles_non_convertibles == 3
    for wbs, libelle in (("1.1", "vide"), ("1.2", "tiret"), ("1.3", "libre")):
        assert wbs in execution.erreur
        assert f"Libellé charge {libelle}" in execution.erreur
    assert "à voir" in execution.erreur
    assert "Libellé charge nulle" not in execution.erreur


# SPEC-0002 CA-13
def test_rattachement_au_groupe_parent(tmp_path: Path) -> None:
    taches = [
        tache("3", "Programme Gamma", 4),
        tache("3.2", "Tâche gamma", 0),
        tache("4.1", "Tâche sans groupe", 0),
    ]

    lignes = produire(_jeu(tmp_path, taches)).indicateurs.planif_sans_saisie.lignes

    assert {ligne.wbs: ligne.rattachement for ligne in lignes} == {
        "3.2": "Programme Gamma",
        "4.1": "",
    }


# SPEC-0002 CA-14
def test_contenu_de_la_liste_planif(chemins: Chemins) -> None:
    planif = produire(chemins).indicateurs.planif_sans_saisie

    assert {f.name for f in dataclasses.fields(LignePlanif)} == {
        "wbs",
        "libelle",
        "code",
        "objet_cout",
        "rattachement",
    }
    assert planif.fichier_source == NOM_PLANIF
    assert planif.nombre == len(planif.lignes) == 3
    assert sorted(planif.lignes, key=lambda ligne: ligne.wbs) == [
        LignePlanif(
            wbs="1.1",
            libelle="Tâche alpha un",
            code="OPC-011",
            objet_cout="ARCURB",
            rattachement="Programme Alpha",
        ),
        LignePlanif(
            wbs="2.1",
            libelle="Tâche beta un",
            code="OPC-021",
            objet_cout="ARCH-PRARCH",
            rattachement="Programme Beta",
        ),
        LignePlanif(
            wbs="3.1",
            libelle="Tâche orpheline",
            code="OPC-031",
            objet_cout="ARCURB",
            rattachement="",
        ),
    ]


# SPEC-0002 CA-15
@pytest.mark.parametrize(
    "manquant",
    ["Sciforma", "WBS", "Nom", "REF.Texte_OPC", "REF.Objet_de_cout", "Charge finale"],
)
def test_onglet_ou_colonne_planif_absent_arrete(
    chemins: Chemins, manquant: str
) -> None:
    if manquant == "Sciforma":
        ecrire_planif(chemins.planif, Jeu().taches, onglet="Planification")
    else:
        colonnes = [c for c in COLONNES_PLANIF if c != manquant]
        ecrire_planif(chemins.planif, Jeu().taches, colonnes=colonnes)

    execution = lancer(chemins)

    assert execution.code != 0
    assert manquant in execution.erreur
    assert sans_trace_python(execution.tout)


# SPEC-0002 CA-20
def test_formule_dans_une_colonne_lue_du_planif(tmp_path: Path) -> None:
    taches = Jeu().taches
    taches[3]["Charge finale"] = "=0*1"  # feuille 1.1, ligne Excel 5

    execution = lancer(_jeu(tmp_path, taches))

    assert execution.code != 0
    assert contient_entier_isole(execution.erreur, 5)
    assert "Charge finale" in execution.erreur
    assert sans_trace_python(execution.tout)


# SPEC-0002 CA-21
@pytest.mark.parametrize(
    ("groupe", "feuille", "wbs"),
    [
        ("Programme Alpha", "Accompagnement Dupont", "1.4"),
        ("Programme Alpha", "Suivi JEANNE", "1.4"),
        ("Programme Alpha", "Revue dpj_0001", "1.4"),
        ("Équipe Martin", "Tâche neutre", "1.4"),
    ],
)
def test_libelle_planif_citant_une_personne_avertit_par_son_seul_wbs(
    tmp_path: Path, groupe: str, feuille: str, wbs: str
) -> None:
    taches = [
        tache("1", groupe, 5),
        tache("1.1", "Tâche neutre", 3),
        tache(wbs, feuille, 0),
    ]
    chemins = _jeu(tmp_path, taches)

    # Avertissements tels que la commande les écrit, sans passer par l'écriture des pages : depuis
    # SPEC-0003, le scan anti-fuite de la page publique arrête la commande sur ce jeu (CA-27).
    execution = rapport_sans_pages(chemins)
    lignes = produire(chemins).indicateurs.planif_sans_saisie.lignes

    assert wbs in execution.erreur
    assert feuille not in execution.erreur
    assert groupe not in execution.erreur
    assert fuites(execution.tout) == []
    # Révision du 2026-11-23 : l'avertissement dit que le libellé ou le rattachement « semble citer un
    # collaborateur », une fois par ligne de la liste « sans aucune saisie » ; la feuille 1.1 (charge non
    # nulle), hors de la liste, n'est pas examinée, même quand son rattachement cite un collaborateur.
    assert execution.erreur.count("semble citer un collaborateur") == 1
    assert "1.1" not in execution.erreur
    assert [ligne.wbs for ligne in lignes] == [wbs]
    assert lignes[0].libelle == feuille  # la ligne reste dans la liste, libellé intact

    # SPEC-0003 : la commande s'arrête sans écrire de page et sans citer le nom en clair.
    commande = lancer(chemins)
    assert commande.code != 0
    assert sans_page_ecrite(chemins)
    assert feuille not in commande.tout and groupe not in commande.tout
    assert fuites(commande.tout) == []


# SPEC-0002 CA-21
def test_feuille_hors_de_la_liste_sans_saisie_n_est_pas_examinee(
    tmp_path: Path,
) -> None:
    # Feuille de charge non nulle : elle n'est pas dans la liste « sans aucune saisie », aucun avertissement.
    taches = [
        tache("1", "Programme Alpha", 5),
        tache("1.1", "Accompagnement Dupont", 3),
        tache("1.2", "Tâche neutre", 0),
    ]
    chemins = _jeu(tmp_path, taches)

    execution = rapport_sans_pages(chemins)

    assert "semble citer un collaborateur" not in execution.erreur
    assert [
        ligne.wbs for ligne in produire(chemins).indicateurs.planif_sans_saisie.lignes
    ] == ["1.2"]


# SPEC-0002 CA-23
def test_wbs_stocke_en_nombre_arrete(tmp_path: Path) -> None:
    taches = [
        tache("1", "Programme", 5),
        tache("1.2", "Tâche texte", 0),
        tache(1.1, "Tâche nombre", 0),
    ]

    execution = lancer(_jeu(tmp_path, taches))

    assert execution.code != 0
    assert contient_entier_isole(execution.erreur, 4)
    assert "1.1" in execution.erreur
    assert sans_trace_python(execution.tout)


# SPEC-0002 CA-24
def test_wbs_a_deux_points_arrete(tmp_path: Path) -> None:
    taches = [
        tache("1", "Programme", 5),
        tache("1.2", "Tâche", 0),
        tache("1.2.3", "Sous-tâche", 0),
    ]

    execution = lancer(_jeu(tmp_path, taches))

    assert execution.code != 0
    assert contient_entier_isole(execution.erreur, 4)
    assert "1.2.3" in execution.erreur
    assert sans_trace_python(execution.tout)
