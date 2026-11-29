"""SPEC-0004 : colonnes d'affichage calculées en Python (section 7) et version publique — CA-12, CA-14, CA-16
(partie Python) et CA-25. Le rendu est vérifié sous `node --test` (tests/js/).

Fonctionnalité non implémentée à l'écriture de ces tests : ils échouent tant que le code n'existe pas.
"""

import html
from pathlib import Path

import pytest
from fabriques_site import (
    Json,
    Pages,
    bloc,
    equipe,
    generer_pages,
    hors_scripts,
    jeu,
    saisie_mois,
    table_page,
)

PARENTS = {
    # Parent → regroupement_departement attendu
    "10 - Dix": "10 - Dix",
    "RAF Exemple": "Non classé",
    "TRF Transfert": "TRF",
    "9 - Architecture transverse": "9 - Architecture transverse",
    "RI-1 Rituels": "Rituels internes opérationnels",
    "PIN-2 Run": "PIN",
    "Activités post projets": "Activité post projets",
    "PIN-1 Instance": "PIN",
    "2 - Deux": "2 - Deux",
}
ORDRE_REGROUPEMENTS = [
    "2 - Deux",
    "9 - Architecture transverse",
    "10 - Dix",
    "PIN",
    "Activité post projets",
    "TRF",
    "Rituels internes opérationnels",
    "Non classé",
]
ORDRE_PARENTS = [
    "2 - Deux",
    "9 - Architecture transverse",
    "10 - Dix",
    "PIN-1 Instance",
    "PIN-2 Run",
    "Activités post projets",
    "TRF Transfert",
    "RI-1 Rituels",
    "RAF Exemple",
]


@pytest.fixture
def pages(tmp_path: Path) -> Pages:
    equipe_test = equipe(3)
    saisies = [
        saisie_mois(
            equipe_test[i % 3],
            "2026-09",
            pole="A.5.1.0",
            parent=parent,
            activite=f"Activité numéro {i}",
            jh_interne=1.0 + i,
        )
        for i, parent in enumerate(PARENTS)
    ]
    return generer_pages(tmp_path, jeu(saisies), dernier_mois="2026-09")


def tables(pages: Pages) -> list[list[dict[str, Json]]]:
    return [table_page(pages.html_nominatif), table_page(pages.html_public)]


def ordre_unique(table: list[dict[str, Json]], cle: str, ordre: str) -> dict[str, Json]:
    """Valeur → rang ; chaque valeur n'a qu'un rang."""
    rangs: dict[str, Json] = {}
    for ligne in table:
        assert rangs.setdefault(ligne[cle], ligne[ordre]) == ligne[ordre], ligne[cle]
    return rangs


# SPEC-0004 CA-14
def test_cle_de_regroupement_calculee_en_python(pages: Pages) -> None:
    for table in tables(pages):
        assert {(lg["parent"], lg["regroupement_departement"]) for lg in table} == set(
            PARENTS.items()
        )


# SPEC-0004 CA-16
def test_ordre_du_niveau_1_calcule_en_python(pages: Pages) -> None:
    for table in tables(pages):
        rangs = ordre_unique(table, "regroupement_departement", "ordre_regroupement")
        assert sorted(rangs, key=lambda r: rangs[r]) == ORDRE_REGROUPEMENTS
        assert len(set(rangs.values())) == len(rangs)


# SPEC-0004 CA-12
def test_ordre_des_barres_par_parent_calcule_en_python(pages: Pages) -> None:
    for table in tables(pages):
        rangs = ordre_unique(table, "parent", "ordre_parent")
        assert sorted(rangs, key=lambda p: rangs[p]) == ORDRE_PARENTS
        assert len(set(rangs.values())) == len(rangs)


# SPEC-0004 CA-25
def test_page_publique_sans_classement_ni_donnees_par_collaborateur(
    pages: Pages,
) -> None:
    public = pages.html_public
    statique = html.unescape(hors_scripts(public))

    assert "Classement des collaborateurs" not in statique
    assert 'data-section="classement"' not in statique
    colonnes = set(bloc(public)["table"]["colonnes"])
    assert not {"id_collaborateur", "nom", "est_prestataire"} & colonnes
    assert "classement" not in bloc(public)
