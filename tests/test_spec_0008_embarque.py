"""SPEC-0008 : colonne d'affichage `rang_categorie` (SRV-007, section 9), dans la seule version nominative, et bloc
de données public inchangé — CA-3 (M-15), CA-26. Le rendu de la vue est vérifié sous `node --test`
(tests/js/vue_collaborateur.test.js, tests/js/navigation_collaborateur.test.js).

Interface : docstring de `tests/conftest.py`, section SPEC-0008 et SPEC-0009.
Fonctionnalité non implémentée à l'écriture de ces tests : ils échouent tant que le code n'existe pas.
"""

from dataclasses import fields
from pathlib import Path

import pytest
from fabriques_site import (
    Json,
    Pages,
    bloc,
    equipe,
    generer_pages,
    jeu,
    saisie_mois,
    table_page,
)

from indicateurs.publique import LignePublique

# Bloc public tel qu'il était avant SPEC-0008 (SPEC-0006 et SPEC-0007) : clés, colonnes d'affichage et clés des
# indicateurs. Liste figée : une clé ou une colonne de plus dans la page publique fait échouer ces tests.
CLES_BLOC_PUBLIC = frozenset(
    {
        "version",
        "meta",
        "table",
        "effectifs",
        "indicateurs",
        "budget_obc",
        "postes_obc",
    }
)
COLONNES_AFFICHAGE_PUBLIQUES = frozenset(
    {
        "regroupement_departement",
        "ordre_regroupement",
        "ordre_parent",
        "libelle_activite",
        "est_projet",
        "libelle_projet",
    }
)
CLES_INDICATEURS = frozenset(
    {"dernier_mois", "lignes_projet", "planif_sans_saisie", "base_projection_obc"}
)
RANGS = {"Projets": 1, "Activités projets terminés": 2, "Autres activités": 3}

PROJET = "P26-104 - Refonte"
TERMINE = "P21-138 Ancien projet"
AUTRE = "Réunion d'équipe"
POST_PROJETS = "Activités post projets"


@pytest.fixture
def pages_categories(tmp_path: Path) -> Pages:
    """Trois collaborateurs fictifs en 2026-09 (mois publié), dont un prestataire : une ligne par catégorie."""
    a, b, c = equipe(3)
    saisies = [
        saisie_mois(a, "2026-09", pole="A.5.1.0", activite=PROJET, parent="3 - Trois"),
        saisie_mois(
            b, "2026-09", pole="A.5.1.0", activite=TERMINE, parent=POST_PROJETS
        ),
        saisie_mois(c, "2026-09", pole="A.5.1.0", activite=AUTRE, jh_at=1.0),
        saisie_mois(a, "2026-09", pole="A.5.1.0", activite=AUTRE),
    ]
    return generer_pages(tmp_path, jeu(saisies), dernier_mois="2026-09")


def assert_bloc_public_inchange(contenu: Json) -> None:
    """Clés du bloc public, colonnes de sa table et clés des indicateurs : exactement celles d'avant SPEC-0008."""
    assert set(contenu) == CLES_BLOC_PUBLIC
    colonnes = set(contenu["table"]["colonnes"])
    assert (
        colonnes
        == {f.name for f in fields(LignePublique)} | COLONNES_AFFICHAGE_PUBLIQUES
    )
    assert set(contenu["indicateurs"]) == CLES_INDICATEURS


# SPEC-0008 CA-3 (M-15)
def test_rang_categorie_absent_du_bloc_public_et_present_dans_le_nominatif(
    pages_categories: Pages,
) -> None:
    public = bloc(pages_categories.html_public)
    assert "rang_categorie" not in public["table"]["colonnes"]
    assert "rang_categorie" not in public["table"]["dictionnaires"]
    assert_bloc_public_inchange(public)
    # Précondition : la page publique a bien des lignes (le mois est publié).
    assert table_page(pages_categories.html_public)

    nominatif = bloc(pages_categories.html_nominatif)
    assert "rang_categorie" in nominatif["table"]["colonnes"]


# SPEC-0008 CA-26
def test_rang_categorie_vaut_1_2_ou_3_selon_la_categorie(
    pages_categories: Pages,
) -> None:
    lignes = table_page(pages_categories.html_nominatif)
    par_categorie: dict[str, set[Json]] = {}
    for lg in lignes:
        par_categorie.setdefault(str(lg["categorie"]), set()).add(lg["rang_categorie"])
    # Précondition : les trois catégories exclusives de SPEC-0001 (règle 10) sont présentes.
    assert set(par_categorie) == set(RANGS)
    for categorie, rangs in par_categorie.items():
        assert rangs == {RANGS[categorie]}, categorie
    for lg in lignes:
        valeur = lg["rang_categorie"]
        assert type(valeur) is int, f"rang_categorie doit être un entier : {valeur!r}"
