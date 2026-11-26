"""SPEC-0011 : données publiques et période présentée (CA-11 à CA-17).

Les valeurs attendues sont calculées à la main sur des jeux synthétiques, par les règles des vues citées par
la spec (section 2) ; elles sont écrites en clair dans chaque test.
Interface : docstring de `tests/conftest.py`, section SPEC-0011 ; aides : `tests/fabriques_presentation.py`.
Fonctionnalité non implémentée à l'écriture de ces tests : ils échouent tant que le code n'existe pas.
"""

import re
from pathlib import Path

import pytest
from fabriques import Cellule, Personne, fragments_nominatifs
from fabriques_presentation import (
    EQUIPE,
    Pptx,
    Produite,
    jeu_complet,
    jeu_ppt,
    ligne,
    mois_non_publie,
    produire_presentation,
    texte_integral,
)
from fabriques_site import personne


@pytest.fixture(scope="module")
def complet_09(tmp_path_factory: pytest.TempPathFactory) -> Produite:
    """Jeu complet, Septembre 2026 en mois isolé."""
    return produire_presentation(
        tmp_path_factory.mktemp("complet_09"), jeu_complet(), mois="2026-09"
    )


def _premier_entier(texte: str) -> int:
    trouve = re.search(r"\d+", texte)
    assert trouve is not None, texte
    return int(trouve.group(0))


# --- Période et mois non publiés --------------------------------------------------------------------


def _jeu_juillet_non_publie() -> list[dict[str, Cellule]]:
    """2026-06, 2026-08, 2026-09 : trois collaborateurs à 1 JH ; 2026-07 : deux collaborateurs (non publié)."""
    saisies: list[dict[str, Cellule]] = []
    for mois in ("2026-06", "2026-08", "2026-09"):
        saisies += [ligne(qui, mois) for qui in EQUIPE]
    return saisies + mois_non_publie("2026-07")


# SPEC-0011 CA-11
def test_cumul_sans_les_mois_non_publies_et_mention_sur_le_titre(
    tmp_path: Path,
) -> None:
    cumul = produire_presentation(
        tmp_path / "cumul",
        jeu_ppt(_jeu_juillet_non_publie()),
        mois="2026-09",
        cumul=True,
    )
    isole = produire_presentation(
        tmp_path / "isole", jeu_ppt(_jeu_juillet_non_publie()), mois="2026-09"
    )

    titre_cumul = cumul.pptx.diapositive(1)
    assert "9,0" in titre_cumul.chiffre_cle("Total JH (département)"), (
        "le total cumulé doit valoir 3 + 3 + 3 = 9,0 JH, sans les 2 JH de juillet"
    )
    assert "Mois non publiés : Juillet 2026" in titre_cumul.texte
    titre_isole = isole.pptx.diapositive(1)
    assert "3,0" in titre_isole.chiffre_cle("Total JH (département)")
    assert "Mois non publiés" not in titre_isole.texte


# --- Mêmes chiffres que les vues de la page publique ------------------------------------------------


# SPEC-0011 CA-12
def test_graphiques_cdv_egaux_a_la_vue_cdv(complet_09: Produite) -> None:
    # Vue CDV, Septembre 2026, tous les pôles, « Ensemble des activités », « CDV numérotées » :
    # CDV 1 = 4,0 + 1,0 AT ; CDV 3 = 2,0 ; CDV 8 = 3,0 (socle) + 1,0 + 1,0 AT.
    diapositive = complet_09.pptx.diapositive(2)
    jh_par_cdv = diapositive.graphique_avec_serie("JH interne")
    interne = jh_par_cdv.serie("JH interne")
    at = jh_par_cdv.serie("JH AT")
    attendus = {"CDV 1": (4.0, 1.0), "CDV 3": (2.0, 0.0), "CDV 8": (4.0, 1.0)}
    assert interne.categories == list(attendus)
    for cdv, (jh_interne, jh_at) in attendus.items():
        assert interne.valeur(cdv) == pytest.approx(jh_interne, abs=0.05), cdv
        assert (at.valeur(cdv) or 0.0) == pytest.approx(jh_at, abs=0.05), cdv

    focus = diapositive.graphique_avec_serie("Socles")
    assert sum(v or 0.0 for v in focus.serie("Socles").valeurs) == pytest.approx(
        3.0, abs=0.05
    )
    assert sum(
        v or 0.0 for v in focus.serie("Autres activités").valeurs
    ) == pytest.approx(2.0, abs=0.05)


# SPEC-0011 CA-13
def test_secteurs_des_groupes_egaux_a_la_vue_departement(complet_09: Produite) -> None:
    # Vue Département, Septembre 2026, tous les pôles : une part par groupe de total non nul, dans l'ordre de
    # la table des groupes, « Non classé » en dernier (les saisies du jeu sont dans un autre ordre).
    graphiques = complet_09.pptx.diapositive(3).graphiques()
    assert len(graphiques) == 1
    (serie,) = graphiques[0].series
    assert serie.categories == [
        "CDV",
        "PIN",
        "Rituels internes opérationnels",
        "Non classé",
    ]
    assert serie.valeurs == pytest.approx([12.0, 3.5, 0.5, 0.5], abs=0.05)


def _tuiles_projet(produite: Produite) -> tuple[int, int, int]:
    diapositive = produite.pptx.diapositive(4)
    return (
        _premier_entier(diapositive.chiffre_cle("Projets distincts")),
        _premier_entier(diapositive.chiffre_cle("Études distinctes")),
        _premier_entier(diapositive.chiffre_cle("Inactif > 3 mois")),
    )


# SPEC-0011 CA-14
def test_chiffres_projet_egaux_aux_tuiles_de_la_vue_projet(
    complet_09: Produite, tmp_path: Path
) -> None:
    # Vue Projet, « Toutes les CDV », tous les pôles. Septembre 2026 : projets distincts P26-501, P26-502 et
    # P26-200 (ligne à 0 JH comprise) = 3 ; études distinctes = 1 ; inactifs depuis 3 mois+ = 1 (P26-300,
    # dernière saisie 2026-05, au regard du dernier mois publié 2026-09).
    assert _tuiles_projet(complet_09) == (3, 1, 1)
    # Révision du 2026-11-24 : chiffre clé « Projets distincts », aucun intitulé « Projets actifs ».
    assert "Projets actifs" not in complet_09.pptx.diapositive(4).texte

    # Juillet 2026 : P26-501 et P26-502 = 2 ; l'inactif reste compté au regard de 2026-09, pas de 2026-07.
    juillet = produire_presentation(tmp_path, jeu_complet(), mois="2026-07")
    assert _tuiles_projet(juillet) == (2, 1, 1)


# --- OBC ----------------------------------------------------------------------------------------------


def _jeu_obc() -> list[dict[str, Cellule]]:
    """2026-06 à 2026-09, trois collaborateurs : ARCURB, ISGOVE et un projet hors socle, 1 JH chacun."""
    a, b, c = EQUIPE
    saisies: list[dict[str, Cellule]] = []
    for mois in ("2026-06", "2026-07", "2026-08", "2026-09"):
        saisies += [
            ligne(a, mois, objet="ARCURB"),
            ligne(b, mois, objet="ISGOVE"),
            ligne(
                c,
                mois,
                parent="PIN-1 Instance",
                activite="P26-501 Projet Pe",
                objet="P26-501",
            ),
        ]
    return saisies


def _prevision(produite: Produite) -> dict[str, float | None]:
    graphique = produite.pptx.diapositive(5).graphique_avec_serie("Prévision au rythme")
    serie = graphique.serie("Prévision au rythme")
    return dict(zip(serie.categories, serie.valeurs, strict=True))


# SPEC-0011 CA-15
@pytest.mark.parametrize(
    ("mois", "cumul", "arcurb", "isgove", "total"),
    [
        ("2026-09", True, 90.0, 45.0, "135,0"),
        ("2026-06", True, 60.0, 30.0, "90,0"),
        ("2026-09", False, 10.0, 5.0, "15,0"),
    ],
    ids=["cumul_septembre", "cumul_juin", "isole_septembre"],
)
def test_budget_et_prevision_au_rythme(
    tmp_path: Path,
    mois: str,
    cumul: bool,
    arcurb: float,
    isgove: float,
    total: str,
) -> None:
    produite = produire_presentation(
        tmp_path, jeu_ppt(_jeu_obc()), mois=mois, cumul=cumul
    )
    diapositive = produite.pptx.diapositive(5)

    assert "180,0" in diapositive.chiffre_cle("Budget annuel validé")
    prevision = _prevision(produite)
    assert prevision["ARCURB"] == pytest.approx(arcurb, abs=0.05)
    assert prevision["ISGOVE"] == pytest.approx(isgove, abs=0.05)
    assert (prevision.get("Projets hors socle") or 0.0) == 0.0, (
        "Projets hors socle n'a pas de prévision"
    )
    assert f"prévision au rythme ({total} JH)" in diapositive.texte, diapositive.texte


# SPEC-0011 CA-16
def test_consomme_obc_borne_a_l_annee_de_m_et_a_m(tmp_path: Path) -> None:
    # ARCURB : 15 JH en 2025-12, 3 en 2026-07, 6 en 2026-08, 12 en 2026-09. Cumul jusqu'à 2026-08 : 9,0.
    saisies: list[dict[str, Cellule]] = []
    for mois, jh in (
        ("2025-12", 5.0),
        ("2026-07", 1.0),
        ("2026-08", 2.0),
        ("2026-09", 4.0),
    ):
        saisies += [ligne(qui, mois, objet="ARCURB", interne=jh) for qui in EQUIPE]

    produite = produire_presentation(
        tmp_path, jeu_ppt(saisies), mois="2026-08", cumul=True
    )
    diapositive = produite.pptx.diapositive(5)

    consomme = diapositive.graphique_avec_serie("Consommé").serie("Consommé")
    assert consomme.valeur("ARCURB") == pytest.approx(9.0, abs=0.05)
    assert "9,0" in diapositive.chiffre_cle("Consommé (objets suivis)")


# --- Composition publique seulement -----------------------------------------------------------------

ABSENT = personne("zz", 9)
"""Collaborateur fictif qui ne saisit qu'en 2026-08, mois non publié : son nom n'est pas dans la table publique."""


# SPEC-0011 CA-17
def test_rien_de_la_table_nominative_hors_composition_publique(tmp_path: Path) -> None:
    a = EQUIPE[0]
    saisies: list[dict[str, Cellule]] = []
    for mois in ("2026-07", "2026-09"):
        saisies += [ligne(qui, mois) for qui in EQUIPE]
    # 2026-08 : deux collaborateurs, dont un qui n'apparaît nulle part ailleurs ; objet de coût, Parent et
    # projet qui n'existent que ce mois-là.
    saisies += [
        ligne(
            ABSENT,
            "2026-08",
            parent="PIN-9 Xylophone",
            activite="P26-909 Projet Xylophone",
            objet="XYLOPHONE",
            interne=3.0,
        ),
        ligne(a, "2026-08", objet="XYLOPHONE", interne=1.0),
    ]

    produite = produire_presentation(
        tmp_path, jeu_ppt(saisies), mois="2026-09", cumul=True
    )

    texte = texte_integral(produite.contenu).casefold()
    assert "xylophone" not in texte
    personnes: list[Personne] = [*EQUIPE, ABSENT]
    presents = [f for f in fragments_nominatifs(personnes) if f.casefold() in texte]
    assert presents == [], presents
    assert "Septembre 2026" in Pptx(produite.contenu).diapositive(1).texte
