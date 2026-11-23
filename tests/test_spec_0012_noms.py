"""SPEC-0012 : nom des fichiers individuels — normalisation, homonymes et unicité sur toute la table (section 3,
M-37) — CA-9, CA-10, CA-44.

Interface : docstring de `tests/fabriques_individuel.py`. Fonctionnalité non implémentée à l'écriture de ces
tests : ils échouent tant que le code n'existe pas.
"""

import os
from pathlib import Path

import pytest
from fabriques import Cellule, Personne
from fabriques_individuel import (
    MOIS,
    POLE_A,
    individuels,
    jeu_base,
    lancer_individuel,
    nom_individuel,
    sources,
)
from fabriques_site import fichiers, jeu, saisie_mois


def _fictif(ident: str, nom: str) -> Personne:
    return Personne(ident, nom, "Fictif", f"{ident}@exemple.test")


def _saisies(*personnes: Personne) -> list[dict[str, Cellule]]:
    """Une saisie neutre par personne et par mois, toutes dans `POLE_A` (mois publiés)."""
    return [saisie_mois(p, m, pole=POLE_A) for m in MOIS for p in personnes]


ELODIE = _fictif("qel_0005", "Exemple, Élodie")
B1 = _fictif("zdb_0001", "Dupont, Jean")
B2 = _fictif("zdb_0002", "Dupont, Jean")


# SPEC-0012 CA-9
def test_nom_normalise_sans_accent_ni_ponctuation(tmp_path: Path) -> None:
    chemins = sources(tmp_path, jeu_base(_saisies(ELODIE)))
    sortie = tmp_path / "sortie_test"

    execution = lancer_individuel(chemins, sortie, collaborateur=ELODIE.ident)

    assert execution.code == 0, execution.erreur
    assert individuels(fichiers(sortie)) == [
        "individuel/Indicateurs_exemple-elodie_2026-09_PERSONNEL.html"
    ]


# SPEC-0012 CA-10
@pytest.mark.parametrize("mode", ["tous", "collaborateur-b2"])
def test_homonymes_suffixes_par_identifiant_croissant(
    tmp_path: Path, mode: str
) -> None:
    chemins = sources(tmp_path, jeu_base(_saisies(B1, B2)))
    sortie = tmp_path / "sortie_test"

    if mode == "tous":
        execution = lancer_individuel(chemins, sortie, tous=True)
    else:
        execution = lancer_individuel(chemins, sortie, collaborateur=B2.ident)

    assert execution.code == 0, execution.erreur
    noms = individuels(fichiers(sortie))
    suffixe = nom_individuel("dupont-jean-2")
    assert suffixe in noms, noms
    if mode == "tous":
        assert nom_individuel("dupont-jean") in noms, noms
    else:
        assert noms == [suffixe], noms
    for nom in noms:
        for ident in (B1.ident, B2.ident):
            assert ident not in nom, nom


LONG_1 = _fictif("zlo_0006", "Longnom, " + "a" * 120 + "b")
LONG_2 = _fictif("zlo_0007", "Longnom, " + "a" * 120 + "c")
TRONQUE = "longnom-" + "a" * 92
assert len(TRONQUE) == 100
# Titulaire dont le nom se normalise en `collaborateur`. Le critère dit « nommé `Collaborateur` » ; un nom réduit
# à ce seul mot serait trouvé, comme nom complet, dans le code intégré (« Vue Collaborateur ») de toutes les autres
# pages, qui seraient bloquées par leur scan (section 7) : le symbole non latin ajouté ne change pas le nom
# normalisé (défaut signalé de la spec).
NOMME_COLLABORATEUR = _fictif("zco_0004", "Collaborateur, 李")
NON_LATIN = _fictif("zcj_0005", "李, 小龙")
B3 = _fictif("zdb_0003", "Dupont Jean 2")

ATTENDUS = {
    NON_LATIN: "collaborateur",  # zcj_0005 : premier identifiant des deux noms `collaborateur`
    NOMME_COLLABORATEUR: "collaborateur-2",
    B1: "dupont-jean",
    B2: "dupont-jean-2",
    B3: "dupont-jean-2-2",
    LONG_1: TRONQUE,
    LONG_2: TRONQUE + "-2",
}


# SPEC-0012 CA-44
def test_noms_uniques_sur_toute_la_table_sans_remplacement(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    chemins = sources(tmp_path, jeu(_saisies(*ATTENDUS)))
    sortie = tmp_path / "sortie_test"
    vrai_replace = os.replace
    destinations: list[Path] = []
    remplacements: list[str] = []

    def replace_observe(
        source: str | os.PathLike[str],
        destination: str | os.PathLike[str],
        **options: int | None,
    ) -> None:
        cible = Path(destination)
        if cible.name.startswith("Indicateurs_"):
            if cible.exists():
                remplacements.append(cible.name)
            destinations.append(cible)
        vrai_replace(source, destination, **options)

    monkeypatch.setattr(os, "replace", replace_observe)

    execution = lancer_individuel(chemins, sortie, tous=True)

    assert execution.code == 0, execution.erreur
    noms = individuels(fichiers(sortie))
    assert len(noms) == len(ATTENDUS), noms
    assert noms == sorted(nom_individuel(n) for n in ATTENDUS.values()), noms
    assert len(destinations) == len(set(destinations)) == len(ATTENDUS), destinations
    assert remplacements == [], "un fichier a été remplacé au cours de l'exécution"


def test_garde_fou_du_jeu_de_ca44(tmp_path: Path) -> None:
    """Le jeu de CA-44 passe les contrôles de SPEC-0001 : sept titulaires internes, mois publiés."""
    from fabriques import produire

    from indicateurs.publique import composer_publique

    table = produire(sources(tmp_path, jeu(_saisies(*ATTENDUS)))).table
    assert {f.id_collaborateur for f in table if not f.est_prestataire} == {
        p.ident for p in ATTENDUS
    }
    assert {f.nom for f in table} == {p.nom for p in ATTENDUS}
    assert composer_publique(table).mois_non_publies == []
