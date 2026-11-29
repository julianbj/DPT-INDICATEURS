"""SPEC-0006 : colonnes d'affichage `est_projet` et `libelle_projet` (SRV-007, section 9) et version publique de la
Vue Projet — CA-44, CA-45, CA-48 (M-15), CA-50 (M-17). Le rendu de la vue est vérifié sous `node --test`
(tests/js/vue_projet.test.js, tests/js/navigation_projet.test.js).

Interface : docstring de `tests/conftest.py`, section SPEC-0006.
Fonctionnalité non implémentée à l'écriture de ces tests : ils échouent tant que le code n'existe pas.
"""

from dataclasses import fields
from pathlib import Path

import pytest
from fabriques import Cellule
from fabriques_site import (
    HORLOGE,
    Json,
    Pages,
    alterer_bloc_public,
    bloc,
    equipe,
    generer_pages,
    jeu,
    saisie_mois,
    table_page,
)
from test_spec_0003_scan import assert_arret_du_scan, jeu_scan, lancer, preparer

from indicateurs import generation, publique
from indicateurs.publique import LignePublique

COLONNES_AFFICHAGE = {
    "regroupement_departement",
    "ordre_regroupement",
    "ordre_parent",
    "libelle_activite",
    "est_projet",
    "libelle_projet",
}
CLES_BLOC_PUBLIC = {
    "version",
    "meta",
    "table",
    "effectifs",
    "indicateurs",
    "budget_obc",
    "postes_obc",
}
CLES_INDICATEURS = {
    "dernier_mois",
    "lignes_projet",
    "planif_sans_saisie",
    "base_projection_obc",
}
PROJET = "P26-104 - Refonte"
TERMINE = "P21-138 Ancien projet"
AUTRE = "Réunion d'équipe"
POST_PROJETS = "Activités post projets"


def _par_activite(html: str) -> dict[str, list[dict[str, Json]]]:
    lignes: dict[str, list[dict[str, Json]]] = {}
    for lg in table_page(html):
        lignes.setdefault(str(lg["activite"]), []).append(lg)
    return lignes


@pytest.fixture
def pages_categories(tmp_path: Path) -> Pages:
    """Trois collaborateurs fictifs en 2026-09 (mois publié) : une ligne par catégorie (SPEC-0001 règle 10)."""
    a, b, c = equipe(3)
    saisies = [
        saisie_mois(
            a, "2026-09", pole="A.5.1.0", activite=PROJET, parent="PIN-1 Instance"
        ),
        saisie_mois(
            b, "2026-09", pole="A.5.1.0", activite=TERMINE, parent=POST_PROJETS
        ),
        saisie_mois(c, "2026-09", pole="A.5.1.0", activite=AUTRE),
    ]
    return generer_pages(tmp_path, jeu(saisies), dernier_mois="2026-09")


# SPEC-0006 CA-44
def test_est_projet_vrai_pour_la_seule_categorie_projets_dans_les_deux_versions(
    pages_categories: Pages,
) -> None:
    for html in (pages_categories.html_nominatif, pages_categories.html_public):
        assert "est_projet" in bloc(html)["table"]["colonnes"]
        lignes = _par_activite(html)
        # Préconditions : catégories de SPEC-0001 (règle 10).
        assert {lg["categorie"] for lg in lignes[PROJET]} == {"Projets"}
        assert {lg["categorie"] for lg in lignes[TERMINE]} == {
            "Activités projets terminés"
        }
        assert {lg["code_projet"] for lg in lignes[TERMINE]} == {"P21-138"}
        assert all(lg["est_projet"] is True for lg in lignes[PROJET])
        assert all(lg["est_projet"] is False for lg in lignes[TERMINE])
        assert all(lg["est_projet"] is False for lg in lignes[AUTRE])


def _pages_lots(racine: Path, jh_lot_1: float, jh_lot_2: float) -> Pages:
    """P26-104 sur deux activités (Lot 1, Lot 2) et une Activité projets terminés plus lourde, de même clé."""
    a, b, c = equipe(3)
    saisies = [
        saisie_mois(
            a,
            "2026-09",
            pole="A.5.1.0",
            activite="P26-104 - Lot 1",
            jh_interne=jh_lot_1,
        ),
        saisie_mois(
            b,
            "2026-09",
            pole="A.5.1.0",
            activite="P26-104 - Lot 2",
            jh_interne=jh_lot_2,
        ),
        saisie_mois(
            c,
            "2026-09",
            pole="A.5.1.0",
            activite="P26-104 - Lot 3",
            parent=POST_PROJETS,
            jh_interne=100.0,
        ),
        saisie_mois(c, "2026-09", pole="A.5.1.0", activite=AUTRE),
    ]
    return generer_pages(racine, jeu(saisies), dernier_mois="2026-09")


def _libelles_projet(html: str) -> dict[str, set[Json]]:
    return {
        activite: {lg["libelle_projet"] for lg in lignes}
        for activite, lignes in _par_activite(html).items()
    }


# SPEC-0006 CA-45
def test_libelle_projet_activite_de_plus_grand_total_categorie_projets_seule(
    tmp_path: Path,
) -> None:
    pages = _pages_lots(tmp_path / "inegal", 30.0, 50.0)
    for html in (pages.html_nominatif, pages.html_public):
        table = bloc(html)["table"]
        assert "libelle_projet" in table["colonnes"]
        assert "libelle_projet" in table["dictionnaires"]
        libelles = _libelles_projet(html)
        # Toutes les lignes de P26-104, Activité projets terminés comprise, portent « Lot 2 ».
        for activite in ("P26-104 - Lot 1", "P26-104 - Lot 2", "P26-104 - Lot 3"):
            assert libelles[activite] == {"Lot 2"}, activite
        assert libelles[AUTRE] == {""}


# SPEC-0006 CA-45
def test_libelle_projet_a_egalite_le_premier_dans_l_ordre_alphabetique(
    tmp_path: Path,
) -> None:
    pages = _pages_lots(tmp_path / "egal", 40.0, 40.0)
    for html in (pages.html_nominatif, pages.html_public):
        libelles = _libelles_projet(html)
        assert libelles["P26-104 - Lot 1"] == {"Lot 1"}
        assert libelles["P26-104 - Lot 2"] == {"Lot 1"}


def _saisies_effectifs() -> list[dict[str, Cellule]]:
    """Deux mois, deux pôles, projets sous deux Parents, une étude ; cinq collaborateurs fictifs."""
    gens = equipe(5)
    saisies: list[dict[str, Cellule]] = []
    for mois in ("2026-08", "2026-09"):
        for rang, qui in enumerate(gens):
            pole = "A.5.1.0" if rang < 3 else "A.5.2.1"
            saisies += [
                saisie_mois(
                    qui,
                    mois,
                    pole=pole,
                    parent="3 - Trois",
                    activite="P26-104 - Refonte portail",
                    jh_interne=1.0 + rang,
                ),
                saisie_mois(
                    qui,
                    mois,
                    pole=pole,
                    parent="PIN-1 Instance",
                    activite="P26-104 - Refonte portail",
                    jh_interne=0.5,
                ),
                saisie_mois(
                    qui,
                    mois,
                    pole=pole,
                    parent="PIN-1 Instance",
                    activite="1-3 Étude de faisabilité",
                    jh_interne=0.25,
                ),
            ]
    return saisies


def _cle(effectif: dict[str, Json]) -> tuple[str, str, int]:
    return (
        str(effectif["annee_mois"]),
        str(effectif["pole"]),
        int(effectif["effectif"]),
    )


# SPEC-0006 CA-48 (M-15)
def test_aucun_effectif_par_projet_etude_ou_parent_dans_la_page_publique(
    tmp_path: Path,
) -> None:
    pages = generer_pages(
        tmp_path / "pages", jeu(_saisies_effectifs()), dernier_mois="2026-09"
    )
    resultat = generation.generer(
        pages.chemins.racine, pages.chemins.bascules, maintenant=HORLOGE
    )
    composes = publique.composer_publique(resultat.table).effectifs
    attendus = [
        {"annee_mois": mois, "pole": pole, "effectif": n}
        for (mois, pole), n in composes.items()
    ]
    contenu = bloc(pages.html_public)

    # Effectifs : les seules combinaisons (mois, pôle) composées par SRV-006, clés et valeurs.
    assert attendus
    assert all(
        set(e) == {"annee_mois", "pole", "effectif"} for e in contenu["effectifs"]
    )
    assert sorted(map(_cle, contenu["effectifs"])) == sorted(map(_cle, attendus))

    # Aucun autre emplacement pour un compte de collaborateurs : ni clé de bloc, ni indicateur, ni colonne.
    assert set(contenu) == CLES_BLOC_PUBLIC
    assert set(contenu["indicateurs"]) == CLES_INDICATEURS
    colonnes_publiques = {f.name for f in fields(LignePublique)}
    assert set(contenu["table"]["colonnes"]) == colonnes_publiques | COLONNES_AFFICHAGE
    for ligne_projet in contenu["indicateurs"]["lignes_projet"]:
        assert set(ligne_projet) == {
            "cle_projet",
            "code_projet",
            "jh_par_mois",
            "premiere_saisie",
            "derniere_saisie",
            "alerte",
        }


# SPEC-0006 CA-50 (M-17)
def test_libelle_projet_citant_une_personne_arrete_la_generation(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    alteres: list[str] = []

    def remplacer_un_libelle(contenu: Json) -> None:
        valeurs = contenu["table"]["dictionnaires"].get("libelle_projet") or []
        for rang, valeur in enumerate(valeurs):
            if valeur:
                alteres.append(valeur)
                valeurs[rang] = "Suivi Dupont"
                return

    preparees = alterer_bloc_public(monkeypatch, remplacer_un_libelle)

    execution, sortie = lancer(
        preparer(tmp_path, jeu_scan(activite="P26-104 - Refonte")), tmp_path
    )

    assert "public" in preparees, "bloc public non préparé par embarque.bloc_donnees"
    assert alteres == ["Refonte"], "libellé de projet absent du bloc public"
    assert_arret_du_scan(execution, sortie)


# SPEC-0006 CA-50 (M-17)
def test_sans_alteration_le_jeu_du_scan_passe_avec_libelle_projet(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    vus: list[bool] = []
    alterer_bloc_public(
        monkeypatch,
        lambda contenu: vus.append(
            "Refonte" in contenu["table"]["dictionnaires"].get("libelle_projet", [])
        ),
    )

    execution, sortie = lancer(
        preparer(tmp_path, jeu_scan(activite="P26-104 - Refonte")), tmp_path
    )

    assert execution.code == 0, execution.erreur
    assert vus == [True]
