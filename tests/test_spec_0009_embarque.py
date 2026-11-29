"""SPEC-0009 : la Vue Prestataire n'ajoute aucune donnée ; le bloc public n'a pas la colonne `est_prestataire`
— CA-3 (M-15). Le rendu de la vue est vérifié sous `node --test` (tests/js/vue_prestataire.test.js,
tests/js/navigation_prestataire.test.js).

Interface : docstring de `tests/conftest.py`, section SPEC-0008 et SPEC-0009.
"""

from pathlib import Path

import pytest
from fabriques_site import (
    Pages,
    bloc,
    equipe,
    generer_pages,
    jeu,
    personne,
    saisie_mois,
    table_page,
)
from test_spec_0008_embarque import assert_bloc_public_inchange


@pytest.fixture
def pages_prestataires(tmp_path: Path) -> Pages:
    """Trois collaborateurs internes et un prestataire fictifs en 2026-09 (mois publié)."""
    internes = equipe(3)
    externe = personne("zz", 9, prestataire=True)
    saisies = [
        saisie_mois(qui, "2026-09", pole="A.5.1.0", activite="P26-104 - Refonte")
        for qui in internes
    ]
    saisies.append(
        saisie_mois(
            externe,
            "2026-09",
            pole="A.5.1.0",
            activite="P26-104 - Refonte",
            jh_interne=0.0,
            jh_at=2.0,
        )
    )
    return generer_pages(tmp_path, jeu(saisies), dernier_mois="2026-09")


# SPEC-0009 CA-3 (M-15)
def test_bloc_public_sans_est_prestataire_ni_cle_ou_colonne_nouvelle(
    pages_prestataires: Pages,
) -> None:
    public = bloc(pages_prestataires.html_public)
    assert "est_prestataire" not in public["table"]["colonnes"]
    assert_bloc_public_inchange(public)
    assert table_page(pages_prestataires.html_public), "le mois doit être publié"

    # Témoin : la page nominative porte la colonne, vraie pour la seule ligne du prestataire.
    lignes = table_page(pages_prestataires.html_nominatif)
    assert sorted(lg["est_prestataire"] for lg in lignes) == [False, False, False, True]
