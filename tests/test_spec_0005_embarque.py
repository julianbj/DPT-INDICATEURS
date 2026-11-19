"""SPEC-0005 : colonne d'affichage `libelle_activite` (SRV-007, section 8) et version publique de la Vue CDV —
CA-23, CA-33 (M-15), CA-36 (M-17) et CA-42 (révision du 2026-11-17 : séparateur de tirets mêlés). Le rendu de la vue est vérifié sous `node --test` (tests/js/).

Interface : la colonne `libelle_activite` s'ajoute aux colonnes d'affichage des deux tables embarquées, encodée
par dictionnaire comme toute colonne texte (docstring de `tests/conftest.py`, section SPEC-0005).

Fonctionnalité non implémentée à l'écriture de ces tests : ils échouent tant que le code n'existe pas.
"""

from dataclasses import fields
from pathlib import Path

import pytest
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

# Activité → libellé d'activité attendu (SPEC-0005 CA-23).
LIBELLES = {
    "P26-104 - Refonte portail": "Refonte portail",
    "Pxxx-DAOS-01 Lot 1": "Lot 1",
    "P26-104": "P26-104",
    "Veille techno": "Veille techno",
}
# Révision SPEC-0006 et SPEC-0007 : colonnes `est_projet` et `libelle_projet`, clé `postes_obc` (sans effectif).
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


@pytest.fixture
def pages_libelles(tmp_path: Path) -> Pages:
    """Trois collaborateurs fictifs d'un même pôle en 2026-09 (mois publié), une saisie par activité de CA-23."""
    gens = equipe(3)
    saisies = [
        saisie_mois(qui, "2026-09", pole="A.5.1.0", activite="Réunion d'équipe")
        for qui in gens
    ] + [
        saisie_mois(gens[i % 3], "2026-09", pole="A.5.1.0", activite=activite)
        for i, activite in enumerate(LIBELLES)
    ]
    return generer_pages(tmp_path, jeu(saisies), dernier_mois="2026-09")


# SPEC-0005 CA-23
def test_libelle_activite_calcule_en_python_dans_les_deux_versions(
    pages_libelles: Pages,
) -> None:
    for html in (pages_libelles.html_nominatif, pages_libelles.html_public):
        table_encodee = bloc(html)["table"]
        assert "libelle_activite" in table_encodee["colonnes"]
        assert "libelle_activite" in table_encodee["dictionnaires"]
        table = table_page(html)
        obtenus = {lg["activite"]: lg["libelle_activite"] for lg in table}
        for activite, attendu in LIBELLES.items():
            assert obtenus.get(activite) == attendu, activite
        # Sans code projet, le libellé est l'activité elle-même.
        assert obtenus["Réunion d'équipe"] == "Réunion d'équipe"


@pytest.fixture
def pages_effectifs(tmp_path: Path) -> tuple[Pages, list[dict[str, Json]]]:
    """Deux mois, deux pôles, Parents de CDV et transverse ; rend aussi les effectifs composés par SRV-006."""
    gens = equipe(5)
    saisies = []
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
                    activite="Veille techno",
                    jh_interne=0.5,
                ),
            ]
    sources = jeu(saisies)
    pages = generer_pages(tmp_path / "pages", sources, dernier_mois="2026-09")
    resultat = generation.generer(
        pages.chemins.racine, pages.chemins.bascules, maintenant=HORLOGE
    )
    composes = publique.composer_publique(resultat.table).effectifs
    attendus = [
        {"annee_mois": mois, "pole": pole, "effectif": n}
        for (mois, pole), n in composes.items()
    ]
    return pages, attendus


def _cle(effectif: dict[str, Json]) -> tuple[str, str, int]:
    return (
        str(effectif["annee_mois"]),
        str(effectif["pole"]),
        int(effectif["effectif"]),
    )


# SPEC-0005 CA-33
def test_aucun_effectif_ajoute_a_la_page_publique(
    pages_effectifs: tuple[Pages, list[dict[str, Json]]],
) -> None:
    pages, attendus = pages_effectifs
    contenu = bloc(pages.html_public)

    # Effectifs : les seules combinaisons (mois, pôle) composées par SRV-006, clés et valeurs.
    assert attendus, "le jeu doit produire des effectifs"
    assert all(
        set(e) == {"annee_mois", "pole", "effectif"} for e in contenu["effectifs"]
    )
    assert sorted(map(_cle, contenu["effectifs"])) == sorted(map(_cle, attendus))

    # Aucun autre emplacement pour un compte de collaborateurs : ni clé de bloc, ni indicateur, ni colonne.
    assert set(contenu) == CLES_BLOC_PUBLIC
    assert set(contenu["indicateurs"]) == CLES_INDICATEURS
    colonnes_publiques = {f.name for f in fields(LignePublique)}
    assert set(contenu["table"]["colonnes"]) == colonnes_publiques | COLONNES_AFFICHAGE


# SPEC-0005 CA-36
def test_libelle_activite_citant_une_personne_arrete_la_generation(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    alteres: list[str] = []

    def remplacer_un_libelle(contenu: Json) -> None:
        dictionnaires = contenu["table"]["dictionnaires"]
        if dictionnaires.get("libelle_activite"):
            alteres.append(dictionnaires["libelle_activite"][0])
            dictionnaires["libelle_activite"][0] = "Suivi Dupont"

    preparees = alterer_bloc_public(monkeypatch, remplacer_un_libelle)

    execution, sortie = lancer(preparer(tmp_path, jeu_scan()), tmp_path)

    assert "public" in preparees, "bloc public non préparé par embarque.bloc_donnees"
    assert alteres, "colonne libelle_activite absente du bloc public"
    assert_arret_du_scan(execution, sortie)


# SPEC-0005 CA-36
def test_sans_alteration_le_jeu_du_scan_passe_avec_libelle_activite(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    vus: list[bool] = []
    alterer_bloc_public(
        monkeypatch,
        lambda contenu: vus.append(
            "libelle_activite" in contenu["table"]["dictionnaires"]
        ),
    )

    execution, sortie = lancer(preparer(tmp_path, jeu_scan()), tmp_path)

    assert execution.code == 0, execution.erreur
    assert vus == [True]


# Activité → libellé d'activité attendu (SPEC-0005 CA-42) ; chacune a pour code projet `P26-104`.
LIBELLES_TIRETS = {
    "P26-104 \u2013 Refonte": "Refonte",  # tiret demi-cadratin
    "P26-104 \u2014 Refonte": "Refonte",  # tiret cadratin
    "P26-104 - Refonte": "Refonte",  # tiret ASCII
    "P26-104 \u2013- Refonte": "Refonte",  # suite mêlant espaces et tirets
    "P26-104 \u2013": "P26-104 \u2013",  # retrait qui ne laisse rien
}


# SPEC-0005 CA-42
def test_separateur_de_tirets_et_d_espaces_retire_du_libelle_activite(
    tmp_path: Path,
) -> None:
    gens = equipe(3)
    saisies = [
        saisie_mois(qui, "2026-09", pole="A.5.1.0", activite="Réunion d'équipe")
        for qui in gens
    ] + [
        saisie_mois(gens[i % 3], "2026-09", pole="A.5.1.0", activite=activite)
        for i, activite in enumerate(LIBELLES_TIRETS)
    ]
    pages = generer_pages(tmp_path, jeu(saisies), dernier_mois="2026-09")

    for html in (pages.html_nominatif, pages.html_public):
        table = table_page(html)
        par_activite = {lg["activite"]: lg for lg in table}
        for activite, attendu in LIBELLES_TIRETS.items():
            assert activite in par_activite, activite
            # Précondition : le code projet de tête est reconnu (SPEC-0001 règle 5).
            assert par_activite[activite]["code_projet"] == "P26-104", activite
            assert par_activite[activite]["libelle_activite"] == attendu, activite
