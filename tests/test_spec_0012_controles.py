"""SPEC-0012 : contrôles de la commande — absence des mois non publiés, scan de la partie publique et scan de
chaque page (SRV-019, section 7 ; M-15, M-17, M-24, M-33) — CA-29 à CA-36, CA-40.

Comme le dit la spec (« Critères d'acceptation »), les libellés examinés par le scan de chaque page sont saisis
un mois non publié (2026-09 de `jeu_non_publie`, ou d'un jeu construit sur le même modèle) : un mois publié, ils
seraient arrêtés plus tôt par le scan de la partie publique (CA-40).

Interface : docstring de `tests/fabriques_individuel.py`. Fonctionnalité non implémentée à l'écriture de ces
tests : ils échouent tant que le code n'existe pas.
"""

from collections.abc import Sequence
from dataclasses import replace
from pathlib import Path

import pytest
from fabriques import Cellule, Execution, Personne, contient_entier_isole
from fabriques_individuel import (
    A1,
    A2,
    A3,
    A4,
    AUCUN_EXPORT,
    NOM_A1,
    NOMS_INTERNES,
    PRESTA,
    TOUS,
    TYPES,
    compte,
    fuites_de,
    individuels,
    jeu_non_publie,
    lancer_individuel,
    lignes_correspondance,
    lire_archive,
    nom_archive,
    nom_correspondance,
    saisie_09,
    sources,
)
from fabriques_site import (
    cle_exceptions,
    ecrire_exceptions,
    fichiers,
    jeu,
    lancer_site,
    saisie_mois,
)
from test_spec_0003_scan import correspondances_neutralisees

from indicateurs import publique
from indicateurs.modele import LigneFaits
from indicateurs.publique import TablePublique

NON_PUBLIE = "2026-09"
EN_ECHEC = "Contrôle d'absence des mois non publiés en échec"
COMPOSER_PUBLIQUE = publique.composer_publique
"""SRV-006 d'origine, retenu à l'import : le double l'appelle sans se rappeler lui-même."""


def _type_cite(texte: str) -> bool:
    return any(t in texte for t in TYPES)


def _ligne_erreur(execution: Execution) -> str:
    lignes = [
        ligne for ligne in execution.erreur.splitlines() if ligne.startswith("Erreur")
    ]
    assert lignes, execution.tout
    return lignes[-1].strip()


# SPEC-0012 CA-29 (M-15)
def test_composition_qui_garde_le_mois_non_publie_arrete_tout(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    rendues: list[TablePublique] = []

    def faussee(
        table: Sequence[LigneFaits], k: int = publique.SEUIL_EFFECTIF
    ) -> TablePublique:
        composee = COMPOSER_PUBLIQUE(table, k)
        du_mois = [
            lg
            for lg in COMPOSER_PUBLIQUE(table, 2).lignes
            if lg.annee_mois == NON_PUBLIE
        ]
        assert du_mois, "le jeu ne produit aucune ligne publique de 2026-09 au seuil 2"
        resultat = replace(
            composee,
            lignes=[*composee.lignes, *du_mois],
            mois_non_publies=[m for m in composee.mois_non_publies if m != NON_PUBLIE],
        )
        rendues.append(resultat)
        return resultat

    chemins = sources(tmp_path, jeu_non_publie())
    sortie = tmp_path / "sortie_test"

    sans_double = lancer_individuel(chemins, tmp_path / "temoin", tous=True)
    assert sans_double.code == 0, sans_double.erreur
    assert individuels(fichiers(tmp_path / "temoin")), "témoin : fichiers écrits"

    monkeypatch.setattr(publique, "composer_publique", faussee)
    execution = lancer_individuel(chemins, sortie, tous=True)

    assert rendues, (
        "publique.composer_publique n'a pas été appelé par attribut de module"
    )
    assert execution.code != 0
    assert fichiers(sortie) == {}, sorted(fichiers(sortie))
    erreur = execution.erreur
    assert EN_ECHEC in erreur, erreur
    assert NON_PUBLIE in erreur, erreur
    assert AUCUN_EXPORT in erreur, erreur


def _jeu_libelle_a1(activite: str) -> list[dict[str, Cellule]]:
    """Une activité de A1 saisie en 2026-09, mois non publié de `jeu_non_publie`."""
    return [saisie_09(A1, activite=activite)]


# SPEC-0012 CA-30 (M-17)
def test_nom_complet_d_un_autre_bloque_seulement_le_fichier_du_titulaire(
    tmp_path: Path,
) -> None:
    chemins = sources(tmp_path, jeu_non_publie(_jeu_libelle_a1(f"Point {A2.nom}")))
    sortie = tmp_path / "sortie_test"

    execution = lancer_individuel(chemins, sortie, tous=True)

    assert execution.code == 1, execution.tout
    ecrits = fichiers(sortie)
    autres = sorted(NOMS_INTERNES[p] for p in (A2, A3, A4))
    assert individuels(ecrits) == autres, sorted(ecrits)
    membres = lire_archive(ecrits[nom_archive()])
    assert sorted(membres) == sorted(Path(n).name for n in autres)
    assert compte(execution.sortie, "échecs") == 1
    assert _type_cite(execution.tout), execution.tout
    assert fuites_de(execution.tout, TOUS) == [], fuites_de(execution.tout, TOUS)
    assert Path(NOM_A1).name not in execution.tout


TERMES_CA31 = {
    "mot-de-nom": "zqbx",  # mot du nom de A2
    "identifiant-autre": A2.ident,
    "identifiant-titulaire": A1.ident,
    "trigramme": PRESTA.ident.partition("_at_")[0],  # `qtz`
}
assert TERMES_CA31["mot-de-nom"] in A2.nom.casefold()


# SPEC-0012 CA-31 (M-17)
@pytest.mark.parametrize("zone", ["activite", "parent"])
@pytest.mark.parametrize("terme", sorted(TERMES_CA31))
def test_autres_termes_bloquent_le_fichier(
    tmp_path: Path, terme: str, zone: str
) -> None:
    libelle = f"Suivi {TERMES_CA31[terme]}"
    saisie = (
        saisie_09(A1, activite=libelle)
        if zone == "activite"
        else saisie_09(A1, parent=libelle)
    )
    chemins = sources(tmp_path, jeu_non_publie([saisie]))
    sortie = tmp_path / "sortie_test"

    execution = lancer_individuel(chemins, sortie, collaborateur=A1.ident)

    assert execution.code == 1, execution.tout
    assert individuels(fichiers(sortie)) == []
    messages = [ligne for ligne in execution.tout.splitlines() if _type_cite(ligne)]
    assert messages, execution.tout
    for message in messages:
        assert TERMES_CA31[terme].casefold() not in message.casefold(), message


def test_jeu_de_ca31_sans_terme_ecrit_le_fichier(tmp_path: Path) -> None:
    """Témoin de CA-30 à CA-34 : le même jeu, avec un libellé neutre en 2026-09, écrit le fichier de A1."""
    chemins = sources(tmp_path, jeu_non_publie(_jeu_libelle_a1("Suivi neutre")))
    sortie = tmp_path / "sortie_test"

    execution = lancer_individuel(chemins, sortie, collaborateur=A1.ident)

    assert execution.code == 0, execution.tout
    assert individuels(fichiers(sortie)) == [NOM_A1]


PAUL = Personne("zmp_0001", "Martin, Paul", "Paul", "zmp@exemple.test")
ANNE = Personne("zma_0002", "Martin, Anne", "Anne", "zma@exemple.test")
TIERS = Personne("zti_0003", "Zqti, Wqti", "Wqti", "zti@exemple.test")
NOM_PAUL = "individuel/Indicateurs_martin-paul_2026-09_PERSONNEL.html"


def _jeu_martin(supplement: Sequence[dict[str, Cellule]]) -> list[dict[str, Cellule]]:
    """2026-07 et 2026-08 publiés (Paul, Anne, un tiers) ; 2026-09 non publié (Paul et Anne)."""
    saisies = [
        saisie_mois(p, m, pole="A.5.2.1")
        for m in ("2026-07", "2026-08")
        for p in (PAUL, ANNE, TIERS)
    ]
    saisies += [saisie_mois(p, NON_PUBLIE, pole="A.5.2.1") for p in (PAUL, ANNE)]
    return [*saisies, *supplement]


# SPEC-0012 CA-32 (M-17, M-33)
def test_propre_nom_un_mois_non_publie_n_empeche_pas_l_ecriture(
    tmp_path: Path,
) -> None:
    supplement = [
        saisie_mois(PAUL, NON_PUBLIE, pole="A.5.2.1", activite="Point Martin Paul")
    ]
    chemins = sources(tmp_path, jeu(_jeu_martin(supplement)))
    sortie = tmp_path / "sortie_test"

    execution = lancer_individuel(chemins, sortie, collaborateur=PAUL.ident)

    assert execution.code == 0, execution.tout
    assert individuels(fichiers(sortie)) == [NOM_PAUL]


# SPEC-0012 CA-32 (M-17, M-33)
def test_propre_nom_un_mois_publie_arrete_tout(tmp_path: Path) -> None:
    supplement = [
        saisie_mois(PAUL, "2026-08", pole="A.5.2.1", activite="Point Martin Paul")
    ]
    chemins = sources(tmp_path, jeu(_jeu_martin(supplement)))
    sortie = tmp_path / "sortie_test"

    execution = lancer_individuel(chemins, sortie, tous=True)

    assert execution.code != 0
    assert fichiers(sortie) == {}, sorted(fichiers(sortie))
    assert _ligne_erreur(execution).endswith(AUCUN_EXPORT), execution.erreur


# SPEC-0012 CA-32 (M-17)
def test_mot_du_nom_d_un_homonyme_partiel_bloque(tmp_path: Path) -> None:
    supplement = [saisie_mois(PAUL, NON_PUBLIE, pole="A.5.2.1", activite="Point Anne")]
    chemins = sources(tmp_path, jeu(_jeu_martin(supplement)))
    sortie = tmp_path / "sortie_test"

    execution = lancer_individuel(chemins, sortie, collaborateur=PAUL.ident)

    assert execution.code == 1, execution.tout
    assert individuels(fichiers(sortie)) == []
    assert "anne" not in execution.tout.casefold()


B1 = Personne("zdb_0001", "Dupont, Jean", "Jean", "zdb1@exemple.test")
B2 = Personne("zdb_0002", "Dupont, Jean", "Jean", "zdb2@exemple.test")
NOM_B1 = "individuel/Indicateurs_dupont-jean_2026-09_PERSONNEL.html"
NOM_B2 = "individuel/Indicateurs_dupont-jean-2_2026-09_PERSONNEL.html"


def _jeu_homonymes(activite_b1: str) -> list[dict[str, Cellule]]:
    """b1 et b2 en 2026-07 et 2026-08 ; en 2026-09 (non publié), A1 et b1 seulement."""
    return [
        *[
            saisie_mois(p, m, pole="A.5.2.1")
            for m in ("2026-07", "2026-08")
            for p in (B1, B2)
        ],
        saisie_09(B1, activite=activite_b1),
    ]


# SPEC-0012 CA-33 (M-17)
def test_homonymes_chacun_son_fichier_et_identifiant_de_l_autre_bloque(
    tmp_path: Path,
) -> None:
    neutre = sources(
        tmp_path / "neutre",
        jeu_non_publie(_jeu_homonymes("Suivi neutre"), presents_09=(A1,)),
    )
    sortie_neutre = tmp_path / "sortie_neutre"
    execution = lancer_individuel(neutre, sortie_neutre, tous=True)
    assert execution.code == 0, execution.tout
    assert {NOM_B1, NOM_B2} <= set(individuels(fichiers(sortie_neutre)))

    bloquant = sources(
        tmp_path / "bloquant",
        jeu_non_publie(_jeu_homonymes(f"Suivi {B2.ident}"), presents_09=(A1,)),
    )
    sortie = tmp_path / "sortie_test"
    execution = lancer_individuel(bloquant, sortie, tous=True)

    assert execution.code == 1, execution.tout
    noms = individuels(fichiers(sortie))
    assert NOM_B1 not in noms, noms
    assert NOM_B2 in noms, noms
    assert B2.ident not in execution.tout


DUPONT = Personne("zdp_0010", "Dupont, Zqdp", "Zqdp", "zdp@exemple.test")


def _avec_dupont(activite_a1: str) -> list[dict[str, Cellule]]:
    """Un collaborateur `Dupont` en 2026-07 et 2026-08 ; une activité de A1 en 2026-09 (non publié)."""
    return [
        *[saisie_mois(DUPONT, m, pole="A.5.2.1") for m in ("2026-07", "2026-08")],
        saisie_09(A1, activite=activite_a1),
    ]


# SPEC-0012 CA-34 (M-17)
@pytest.mark.parametrize(
    "activite", ["Suivi Du​pont", "Suivi <Dupont>"], ids=["zwsp", "chevrons"]
)
def test_caracteres_de_format_et_balisage_ne_masquent_pas_le_nom(
    tmp_path: Path, activite: str
) -> None:
    chemins = sources(tmp_path, jeu_non_publie(_avec_dupont(activite)))
    sortie = tmp_path / "sortie_test"

    execution = lancer_individuel(chemins, sortie, collaborateur=A1.ident)

    assert execution.code == 1, execution.tout
    assert individuels(fichiers(sortie)) == []


# SPEC-0012 CA-35 (M-17, M-24)
def test_mot_excepte_neutralise_et_compte(tmp_path: Path) -> None:
    chemins = sources(tmp_path, jeu_non_publie(_avec_dupont("Suivi Dupont")))
    ecrire_exceptions(chemins, {cle_exceptions(): ["dupont"]})
    sortie = tmp_path / "sortie_test"

    execution = lancer_individuel(chemins, sortie, collaborateur=A1.ident)

    assert execution.code == 0, execution.tout
    assert individuels(fichiers(sortie)) == [NOM_A1]
    assert correspondances_neutralisees(execution.sortie) == 1
    assert "dupont" not in execution.tout.casefold()


# SPEC-0012 CA-35 (M-24 ; message de SPEC-0003 CA-51)
def test_liste_d_exceptions_invalide_arrete_avant_tout_scan(tmp_path: Path) -> None:
    chemins = sources(tmp_path, jeu_non_publie(_avec_dupont("Suivi Dupont")))
    ecrire_exceptions(chemins, {cle_exceptions(): ["valide", "jean dupont"]})
    sortie = tmp_path / "sortie_test"

    execution = lancer_individuel(chemins, sortie, tous=True)
    generer = lancer_site(chemins, tmp_path / "sortie_pages")

    assert execution.code != 0
    assert fichiers(sortie) == {}
    assert contient_entier_isole(execution.erreur, 2), execution.erreur
    for interdit in ("jean", "dupont"):
        assert interdit not in execution.tout.casefold(), interdit
    # Révision du 2026-11-24 : message de `generer` (SPEC-0003 CA-51) dont la conclusion « Aucune page n'est
    # écrite. » est remplacée par « Aucun export individuel écrit. ».
    page = "Aucune page n'est écrite."
    lignes_generer = [
        lg for lg in generer.erreur.splitlines() if lg.startswith("Erreur")
    ]
    assert lignes_generer and page in lignes_generer[-1], generer.erreur
    assert _ligne_erreur(execution) == lignes_generer[-1].replace(page, AUCUN_EXPORT)
    assert "Aucune page" not in execution.erreur


# SPEC-0012 CA-36
def test_aucun_fichier_des_echecs(tmp_path: Path) -> None:
    chemins = sources(tmp_path, jeu_non_publie(_jeu_libelle_a1(f"Point {A2.nom}")))
    sortie = tmp_path / "sortie_test"

    execution = lancer_individuel(chemins, sortie, tous=True)

    assert execution.code == 1, execution.tout
    ecrits = fichiers(sortie)
    assert not any(Path(n).name.startswith("Echecs_") for n in ecrits), sorted(ecrits)
    lignes = lignes_correspondance(ecrits[nom_correspondance()].decode("utf-8"))
    statut_a1 = [champs[3] for champs in lignes if champs[0] == A1.ident]
    assert statut_a1 and statut_a1[0].startswith("échec"), lignes


@pytest.mark.parametrize(
    "saisies",
    [
        jeu(_jeu_martin([])).saisies,
        jeu_non_publie(_jeu_homonymes("Suivi neutre"), presents_09=(A1,)).saisies,
        jeu_non_publie(_avec_dupont("Suivi neutre")).saisies,
        jeu_non_publie(_jeu_libelle_a1("Suivi neutre")).saisies,
    ],
    ids=["martin", "homonymes", "dupont", "libelle-a1"],
)
def test_garde_fou_2026_09_non_publie(
    tmp_path: Path, saisies: list[dict[str, Cellule]]
) -> None:
    """Dans les jeux du scan de chaque page, 2026-09 est le dernier mois et il n'est pas publié."""
    from fabriques import produire

    table = produire(sources(tmp_path, jeu(saisies))).table
    assert max(f.annee_mois for f in table) == NON_PUBLIE
    assert publique.composer_publique(table).mois_non_publies == [NON_PUBLIE]


MARTIN_AUTRE = Personne("zmo_0004", "Zqmo, Wqmo", "Wqmo", "zmo@exemple.test")


# SPEC-0012 CA-40 (M-33)
@pytest.mark.parametrize("tous", [True, False], ids=["tous", "collaborateur"])
def test_partie_publique_scannee_avec_tous_les_termes(
    tmp_path: Path, tous: bool
) -> None:
    # Un autre collaborateur que le titulaire `Martin, Paul` saisit `Point Martin` en 2026-08, mois publié.
    supplement = [
        saisie_mois(MARTIN_AUTRE, m, pole="A.5.2.1") for m in ("2026-07", "2026-08")
    ] + [saisie_mois(MARTIN_AUTRE, "2026-08", pole="A.5.2.1", activite="Point Martin")]
    chemins = sources(tmp_path, jeu(_jeu_martin(supplement)))
    sortie = tmp_path / "sortie_test"

    execution = lancer_individuel(
        chemins, sortie, tous=tous, collaborateur=None if tous else PAUL.ident
    )

    assert execution.code != 0
    assert fichiers(sortie) == {}, sorted(fichiers(sortie))
    assert _type_cite(execution.erreur), execution.erreur
    assert "martin" not in execution.tout.casefold()
    assert _ligne_erreur(execution).endswith(AUCUN_EXPORT), execution.erreur
