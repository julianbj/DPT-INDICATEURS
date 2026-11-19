"""SPEC-0007 : référentiel des postes OBC `postes_obc` (SRV-007, section 8) et version publique de la Vue OBC —
CA-27, CA-28, CA-31 (M-15), CA-32 (M-17). Le rendu de la vue est vérifié sous `node --test`
(tests/js/vue_obc.test.js, tests/js/navigation_obc.test.js).

Interface : docstring de `tests/conftest.py`, section SPEC-0007.
Fonctionnalité non implémentée à l'écriture de ces tests : ils échouent tant que le code n'existe pas.
"""

from dataclasses import fields
from pathlib import Path

import pytest
from fabriques import Cellule, Jeu
from fabriques_site import (
    HORLOGE,
    Json,
    Pages,
    alterer_bloc_public,
    bloc,
    equipe,
    generer_pages,
    saisie_mois,
)
from test_spec_0003_scan import assert_arret_du_scan, jeu_scan, lancer, preparer

from indicateurs import generation, publique
from indicateurs.publique import LignePublique

CHAMPS_POSTE = {
    "poste_obc",
    "libelle",
    "budgete",
    "hors_socle",
    "budget_interne",
    "budget_at",
    "budget_total",
}
BUDGETS = ("budget_interne", "budget_at", "budget_total")


def _jeu_postes(
    budget: list[tuple[Cellule, Cellule, Cellule]], objets: list[str]
) -> Jeu:
    """Trois collaborateurs fictifs en 2026-09 (mois publié) ; une saisie par objet de coût de `objets`.

    L'objet `P26-104` (forme P??-???) est classé `Hors Socle` (SPEC-0001 règle 3), donc au poste `Hors Socle`.
    """
    gens = equipe(3)
    saisies = [
        saisie_mois(qui, "2026-09", pole="A.5.1.0", objet_cout="ARCURB") for qui in gens
    ] + [
        saisie_mois(
            gens[rang % 3],
            "2026-09",
            pole="A.5.1.0",
            activite="P26-104 - Refonte" if objet == "P26-104" else "Réunion d'équipe",
            objet_cout=objet,
            jh_interne=1.0 + rang,
        )
        for rang, objet in enumerate(objets)
    ]
    return Jeu(saisies=saisies, budget=budget, regles=[])


def _postes(html: str) -> list[dict[str, Json]]:
    postes: list[dict[str, Json]] = bloc(html)["postes_obc"]
    return postes


def _sans_budget(poste: dict[str, Json]) -> bool:
    return all(poste.get(champ) in (None, "") for champ in BUDGETS)


# SPEC-0007 CA-27
def test_referentiel_des_postes_ordre_libelles_et_budgets_dans_les_deux_versions(
    tmp_path: Path,
) -> None:
    budget: list[tuple[Cellule, Cellule, Cellule]] = [
        ("ISGOVE", "60 JH", None),
        ("ARCURB", "100 JH", "20 JH"),
        (None, "160 JH", "20 JH"),
    ]
    jeu_sources = _jeu_postes(budget, ["OPESEC", "ARCH", "", "P26-104"])
    pages = generer_pages(tmp_path, jeu_sources, dernier_mois="2026-09")

    for html in (pages.html_nominatif, pages.html_public):
        postes = _postes(html)
        assert [p["poste_obc"] for p in postes] == [
            "ISGOVE",
            "ARCURB",
            "ARCH",
            "OPESEC",
            "",
            "Hors Socle",
        ]
        assert all(set(p) >= CHAMPS_POSTE for p in postes)
        isgove, arcurb, arch, opesec, vide, hors_socle = postes
        assert (isgove["budgete"], isgove["hors_socle"], isgove["libelle"]) == (
            True,
            False,
            "ISGOVE",
        )
        assert [isgove[c] for c in BUDGETS] == [60.0, 0.0, 60.0]
        assert arcurb["budgete"] is True
        assert [arcurb[c] for c in BUDGETS] == [100.0, 20.0, 120.0]
        for poste in (arch, opesec, vide):
            assert poste["budgete"] is False, poste
            assert poste["hors_socle"] is False, poste
            assert _sans_budget(poste), poste
        assert (arch["libelle"], opesec["libelle"]) == ("ARCH", "OPESEC")
        assert vide["libelle"] == "Non renseigné"
        assert hors_socle["libelle"] == "Projets hors socle"
        assert (hors_socle["budgete"], hors_socle["hors_socle"]) == (False, True)
        assert _sans_budget(hors_socle)


# SPEC-0007 CA-28
def test_rapprochement_budget_poste_par_egalite_exacte(tmp_path: Path) -> None:
    budget: list[tuple[Cellule, Cellule, Cellule]] = [
        ("Arcurb", "100 JH", "20 JH"),
        (None, "100 JH", "20 JH"),
    ]
    pages = generer_pages(
        tmp_path, _jeu_postes(budget, ["ARCURB"]), dernier_mois="2026-09"
    )

    for html in (pages.html_nominatif, pages.html_public):
        par_poste = {p["poste_obc"]: p for p in _postes(html)}
        assert set(par_poste) == {"Arcurb", "ARCURB"}
        assert par_poste["Arcurb"]["budgete"] is True
        assert par_poste["Arcurb"]["budget_total"] == 120.0
        assert par_poste["ARCURB"]["budgete"] is False
        assert _sans_budget(par_poste["ARCURB"])


def _cle(effectif: dict[str, Json]) -> tuple[str, str, int]:
    return (
        str(effectif["annee_mois"]),
        str(effectif["pole"]),
        int(effectif["effectif"]),
    )


@pytest.fixture
def pages_effectifs(tmp_path: Path) -> Pages:
    gens = equipe(5)
    saisies = [
        saisie_mois(
            qui,
            mois,
            pole="A.5.1.0" if rang < 3 else "A.5.2.1",
            activite="P26-104 - Refonte" if rang % 2 else "Réunion d'équipe",
            objet_cout="P26-104" if rang % 2 else "ARCURB",
            jh_interne=1.0 + rang,
        )
        for mois in ("2026-08", "2026-09")
        for rang, qui in enumerate(gens)
    ]
    return generer_pages(
        tmp_path / "pages", Jeu(saisies=saisies, regles=[]), dernier_mois="2026-09"
    )


# SPEC-0007 CA-31 (M-15)
def test_effectifs_publics_inchanges_par_la_vue_obc(pages_effectifs: Pages) -> None:
    resultat = generation.generer(
        pages_effectifs.chemins.racine,
        pages_effectifs.chemins.bascules,
        maintenant=HORLOGE,
    )
    composes = publique.composer_publique(resultat.table).effectifs
    attendus = [
        {"annee_mois": mois, "pole": pole, "effectif": n}
        for (mois, pole), n in composes.items()
    ]
    contenu = bloc(pages_effectifs.html_public)
    assert attendus
    assert sorted(map(_cle, contenu["effectifs"])) == sorted(map(_cle, attendus))
    # Le référentiel ne porte que des postes et des budgets : aucun compte de collaborateurs.
    assert contenu["postes_obc"]
    assert all(set(p) == CHAMPS_POSTE for p in contenu["postes_obc"])
    # La clé `budget_obc` reste ; la table publique n'a pas de colonne nouvelle par personne.
    assert "budget_obc" in contenu
    assert {f.name for f in fields(LignePublique)} <= set(contenu["table"]["colonnes"])
    assert not {"id_collaborateur", "nom", "est_prestataire"} & set(
        contenu["table"]["colonnes"]
    )


# SPEC-0007 CA-32 (M-17)
def test_libelle_de_poste_citant_une_personne_arrete_la_generation(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    alteres: list[str] = []

    def remplacer_un_libelle(contenu: Json) -> None:
        postes = contenu.get("postes_obc") or []
        if postes:
            alteres.append(postes[0]["libelle"])
            postes[0]["libelle"] = "Suivi Dupont"

    preparees = alterer_bloc_public(monkeypatch, remplacer_un_libelle)

    execution, sortie = lancer(preparer(tmp_path, jeu_scan()), tmp_path)

    assert "public" in preparees, "bloc public non préparé par embarque.bloc_donnees"
    assert alteres, "référentiel postes_obc absent du bloc public"
    assert_arret_du_scan(execution, sortie)


# SPEC-0007 CA-32 (M-17)
def test_sans_alteration_le_jeu_du_scan_passe_avec_postes_obc(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    vus: list[bool] = []
    alterer_bloc_public(
        monkeypatch, lambda contenu: vus.append(bool(contenu.get("postes_obc")))
    )

    execution, sortie = lancer(preparer(tmp_path, jeu_scan()), tmp_path)

    assert execution.code == 0, execution.erreur
    assert vus == [True]
