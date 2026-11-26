"""SPEC-0012 : commande `mise run individuel`, choix des titulaires, refus, chaîne de traitement, rapport, tâche
d'aperçu et protection du dépôt — CA-1 à CA-8, CA-50, CA-51.

Interface : docstring de `tests/fabriques_individuel.py`. Fonctionnalité non implémentée à l'écriture de ces
tests : ils échouent tant que le code n'existe pas (module `indicateurs.individuel`, tâches de `mise.toml`,
`tests/apercu_individuel.py`).
"""

import hashlib
import importlib
import io
import re
import subprocess
import tomllib
from collections.abc import Callable
from pathlib import Path

import pytest
from fabriques import Chemins, contient_entier_isole
from fabriques_individuel import (
    A1,
    INTERNES,
    NOM_A1,
    NOMS_INTERNES,
    PRESTA,
    TOUS,
    compte,
    fuites_de,
    individuels,
    jeu_base,
    jeu_non_publie,
    lancer_individuel,
    lire_archive,
    nom_archive,
    nom_correspondance,
    sources,
)
from fabriques_site import (
    RACINE_DEPOT,
    cle_exceptions,
    ecrire_exceptions,
    fichiers,
    lancer_site,
)
from test_spec_0003_commande import (
    _erreur_egalite,
    _erreur_indicateurs_publics,
    _erreur_spec0001,
)
from test_spec_0003_scan import correspondances_neutralisees

# Révision du 2026-11-24 (conclusion unique) : tout refus se termine par « Aucun export individuel écrit. ».
AUCUN_EXPORT = "Aucun export individuel écrit."
INDIQUEZ = f"Indiquez --collaborateur <identifiant> ou --tous. {AUCUN_EXPORT}"
INCONNU = f"Collaborateur inconnu. {AUCUN_EXPORT}"
REFUS_PRESTATAIRE = f"Les prestataires n'ont pas d'export individuel. {AUCUN_EXPORT}"


def _taches() -> dict[str, dict[str, object]]:
    contenu = tomllib.loads((RACINE_DEPOT / "mise.toml").read_text(encoding="utf-8"))
    taches: dict[str, dict[str, object]] = contenu["tasks"]
    return taches


def _commande(tache: dict[str, object]) -> str:
    run = tache["run"]
    if isinstance(run, str):
        return run
    assert isinstance(run, list), run
    return " ".join(str(r) for r in run)


# SPEC-0012 CA-1
def test_tache_individuel_dans_mise_toml() -> None:
    taches = _taches()
    assert "individuel" in taches, "tâche `individuel` absente de mise.toml"
    commande = _commande(taches["individuel"])
    assert "python -m indicateurs.individuel" in commande, commande
    assert re.search(r"--racine\s+\.(?=\s|$)", commande), commande
    assert re.search(r"--bascules\s+config/bascules_pole\.toml(?=\s|$)", commande), (
        commande
    )
    assert "--sortie" not in commande, commande
    for autre in ("generer", "presentation"):
        assert commande != _commande(taches[autre]), f"tâche distincte de `{autre}`"


# SPEC-0012 CA-2
def test_un_collaborateur_un_seul_fichier_sans_toucher_aux_pages(
    tmp_path: Path,
) -> None:
    chemins = sources(tmp_path, jeu_base())
    sortie = tmp_path / "sortie_test"
    pages = {
        "nominatif/Indicateurs_ARCH_2026-09_NOMINATIF.html": b"page nominative",
        "public/Indicateurs_ARCH_2026-09_PUBLIC.html": b"page publique",
    }
    for relatif, contenu in pages.items():
        (sortie / relatif).parent.mkdir(parents=True, exist_ok=True)
        (sortie / relatif).write_bytes(contenu)

    execution = lancer_individuel(chemins, sortie, collaborateur=A1.ident)

    assert execution.code == 0, execution.erreur
    apres = fichiers(sortie)
    assert sorted(apres) == sorted([*pages, NOM_A1]), sorted(apres)
    for relatif, contenu in pages.items():
        assert apres[relatif] == contenu, relatif
    assert not (sortie / nom_archive()).exists()
    assert not (sortie / nom_correspondance()).exists()


# SPEC-0012 CA-3
def test_tous_quatre_fichiers_et_l_archive_identique_au_dossier(
    tmp_path: Path,
) -> None:
    chemins = sources(tmp_path, jeu_base())
    sortie = tmp_path / "sortie_test"

    execution = lancer_individuel(chemins, sortie, tous=True)

    assert execution.code == 0, execution.erreur
    ecrits = fichiers(sortie)
    assert individuels(ecrits) == sorted(NOMS_INTERNES.values()), sorted(ecrits)
    assert nom_archive() in ecrits, sorted(ecrits)
    membres = lire_archive(ecrits[nom_archive()])
    assert sorted(membres) == sorted(Path(n).name for n in NOMS_INTERNES.values()), (
        "l'archive contient exactement les quatre fichiers, à sa racine"
    )
    for relatif in NOMS_INTERNES.values():
        assert membres[Path(relatif).name] == ecrits[relatif], relatif


# SPEC-0012 CA-4
@pytest.mark.parametrize(
    "options",
    [{}, {"collaborateur": A1.ident, "tous": True}],
    ids=["aucune-option", "les-deux"],
)
def test_choix_des_titulaires_obligatoire_et_exclusif(
    tmp_path: Path, options: dict[str, str | bool]
) -> None:
    chemins = sources(tmp_path, jeu_base())
    sortie = tmp_path / "sortie_test"

    execution = lancer_individuel(
        chemins,
        sortie,
        collaborateur=str(options["collaborateur"])
        if "collaborateur" in options
        else None,
        tous=bool(options.get("tous", False)),
    )

    assert execution.code != 0
    assert INDIQUEZ in execution.tout, execution.tout
    assert fichiers(sortie) == {}


# SPEC-0012 CA-5
def test_identifiant_inconnu_refuse_sans_le_citer(tmp_path: Path) -> None:
    chemins = sources(tmp_path, jeu_base())
    sortie = tmp_path / "sortie_test"
    inconnu = "qinconnu_0042"

    execution = lancer_individuel(chemins, sortie, collaborateur=inconnu)

    assert execution.code != 0
    assert INCONNU in execution.erreur, execution.tout
    assert inconnu not in execution.sortie
    assert inconnu not in execution.erreur
    assert fichiers(sortie) == {}


# SPEC-0012 CA-6
def test_prestataire_refuse_et_ecarte_avec_tous(tmp_path: Path) -> None:
    chemins = sources(tmp_path, jeu_base())
    sortie = tmp_path / "sortie_test"

    refus = lancer_individuel(chemins, sortie, collaborateur=PRESTA.ident)

    assert refus.code != 0
    assert REFUS_PRESTATAIRE in refus.erreur, refus.tout
    assert fichiers(sortie) == {}

    tous = lancer_individuel(chemins, sortie, tous=True)

    assert tous.code == 0, tous.erreur
    noms = individuels(fichiers(sortie))
    assert noms == sorted(NOMS_INTERNES.values()), noms
    assert not any("prestataire" in n.casefold() for n in noms), noms
    assert compte(tous.sortie, "prestataires écartés") == 1


def _erreurs(texte: str) -> list[str]:
    return [ligne for ligne in texte.splitlines() if ligne.startswith("Erreur")]


# SPEC-0012 CA-7
@pytest.mark.parametrize(
    "provoquer",
    [_erreur_spec0001, _erreur_egalite, _erreur_indicateurs_publics],
    ids=["controle_des_sources", "egalite_des_totaux", "indicateurs_publics"],
)
def test_erreur_de_la_chaine_meme_message_que_generer(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    provoquer: Callable[[Path, pytest.MonkeyPatch], Chemins],
) -> None:
    chemins = provoquer(tmp_path, monkeypatch)
    sortie_pages = tmp_path / "sortie_pages"
    sortie = tmp_path / "sortie_test"

    generer = lancer_site(chemins, sortie_pages)
    individuel = lancer_individuel(chemins, sortie, tous=True)

    assert generer.code != 0, "le double n'a pas provoqué d'erreur de `generer`"
    assert individuel.code != 0
    # Révision du 2026-11-24 : texte de `generer` à la conclusion près.
    page = "Aucune page n'est écrite."
    attendues = [
        ligne.replace(page, AUCUN_EXPORT)
        if page in ligne
        else f"{ligne.rstrip()} {AUCUN_EXPORT}"
        for ligne in _erreurs(generer.erreur)
    ]
    assert _erreurs(individuel.erreur) == attendues, (
        individuel.erreur,
        generer.erreur,
    )
    assert "Aucune page" not in individuel.erreur
    assert fichiers(sortie) == {}


def test_jeu_de_ca7_sans_double_produit_les_fichiers(tmp_path: Path) -> None:
    """Témoin de CA-7 : sans double, le même jeu produit bien des fichiers individuels."""
    from fabriques_site import jeu_mois_non_publie

    chemins = sources(tmp_path, jeu_mois_non_publie())
    sortie = tmp_path / "sortie_test"

    execution = lancer_individuel(chemins, sortie, tous=True)

    assert execution.code == 0, execution.erreur
    assert individuels(fichiers(sortie)), sorted(fichiers(sortie))


# SPEC-0012 CA-8
def test_rapport_complet_et_sans_nom(tmp_path: Path) -> None:
    # 2026-09 non publié (deux collaborateurs) : le rapport le cite.
    chemins = sources(tmp_path, jeu_non_publie())
    exceptions = ecrire_exceptions(chemins, {cle_exceptions(): ["dupont", "martin"]})
    sortie = tmp_path / "sortie_test"

    execution = lancer_individuel(chemins, sortie, tous=True)

    assert execution.code == 0, execution.erreur
    rapport = execution.sortie
    assert compte(rapport, "titulaires traités") == len(INTERNES)
    assert compte(rapport, "fichiers écrits") == len(INTERNES)
    assert compte(rapport, "échecs") == 0
    assert compte(rapport, "prestataires écartés") == 1
    assert str(sortie / "individuel") in rapport, rapport

    archive = (sortie / nom_archive()).read_bytes()
    lignes_archive = [
        ligne for ligne in rapport.splitlines() if str(sortie / nom_archive()) in ligne
    ]
    assert lignes_archive, "chemin de l'archive absent du rapport"
    assert contient_entier_isole(lignes_archive[0], len(archive)), lignes_archive
    assert hashlib.sha256(archive).hexdigest() in lignes_archive[0], lignes_archive
    assert str(sortie / nom_correspondance()) in rapport, rapport

    lignes_exceptions = [
        ligne for ligne in rapport.splitlines() if "exception" in ligne.casefold()
    ]
    assert any(
        hashlib.sha256(exceptions.read_bytes()).hexdigest() in ligne
        for ligne in lignes_exceptions
    ), lignes_exceptions
    assert any(contient_entier_isole(ligne, 2) for ligne in lignes_exceptions), (
        "nombre d'entrées de la liste d'exceptions absent"
    )
    assert correspondances_neutralisees(rapport) == 0
    assert re.search(
        r"mois non publiés \(version publique\) : 2026-09\s*$", rapport, re.MULTILINE
    ), rapport

    # Révision du 2026-11-23 : « prestataire », mot de règle du rapport, est hors de cette vérification.
    assert fuites_de(execution.tout, TOUS) == [], fuites_de(execution.tout, TOUS)
    for relatif in individuels(fichiers(sortie)):
        assert Path(relatif).name not in execution.tout, relatif
    assert "Indicateurs_" not in execution.tout, "le rapport cite un fichier individuel"


# Cas limite « Table de faits sans titulaire » (section « Cas limites et erreurs ») : 0 titulaire, code 0.
def test_table_sans_titulaire_aucun_fichier_et_code_zero(tmp_path: Path) -> None:
    from fabriques_individuel import MOIS, saisies_mois
    from fabriques_site import jeu

    chemins = sources(tmp_path, jeu([s for m in MOIS for s in saisies_mois(PRESTA, m)]))
    sortie = tmp_path / "sortie_test"

    execution = lancer_individuel(chemins, sortie, tous=True)

    assert execution.code == 0, execution.erreur
    assert fichiers(sortie) == {}, sorted(fichiers(sortie))
    assert compte(execution.sortie, "titulaires traités") == 0


# SPEC-0012 CA-50
def test_tache_d_apercu_sur_le_jeu_synthetique_sans_rien_ecrire() -> None:
    taches = _taches()
    assert "individuel:apercu" in taches, "tâche `individuel:apercu` absente"
    commande = _commande(taches["individuel:apercu"])
    for option in ("--racine", "--bascules", "--sortie"):
        assert option not in commande, commande

    avant = _etat_du_depot()
    apercu = importlib.import_module("apercu_individuel")
    flux = io.StringIO()

    code = apercu.main([], sortie=flux)

    assert code == 0
    texte = flux.getvalue()
    assert "Indicateurs de " in texte and "(personnel)" in texte, texte[:2000]
    for refusee in (["--racine", "."], ["--bascules", "config/bascules_pole.toml"]):
        flux_refus = io.StringIO()
        try:
            refus = apercu.main(refusee, sortie=flux_refus)
        except SystemExit as arret:
            refus = arret.code if isinstance(arret.code, int) else 1
        assert refus != 0, refusee
    assert _etat_du_depot() == avant, "l'aperçu a écrit dans le dépôt"


def _etat_du_depot() -> str:
    """Fichiers non suivis du dépôt, et noms et dates des fichiers de `sortie/` (ignoré par git ; jamais lus)."""
    resultat = subprocess.run(
        ["git", "status", "--porcelain", "--untracked-files=all"],
        cwd=RACINE_DEPOT,
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )
    sortie = RACINE_DEPOT / "sortie"
    produits = (
        sorted(
            f"{p.relative_to(sortie)} {p.stat().st_mtime_ns}"
            for p in sortie.rglob("*")
            if p.is_file()
        )
        if sortie.exists()
        else []
    )
    return resultat.stdout + "\n" + "\n".join(produits)


@pytest.mark.parametrize(
    ("fabrique", "non_publies"),
    [(jeu_base, []), (jeu_non_publie, ["2026-09"])],
    ids=["base", "non-publie"],
)
def test_garde_fou_des_jeux(
    tmp_path: Path, fabrique: Callable[[], object], non_publies: list[str]
) -> None:
    """Les jeux des tests de SPEC-0012 passent les contrôles de SPEC-0001 et publient les mois attendus."""
    from fabriques import Jeu, produire

    from indicateurs.publique import composer_publique

    jeu_sources = fabrique()
    assert isinstance(jeu_sources, Jeu)
    table = produire(sources(tmp_path, jeu_sources)).table
    assert sorted({f.annee_mois for f in table}) == ["2026-07", "2026-08", "2026-09"]
    assert composer_publique(table).mois_non_publies == non_publies
    assert {f.id_collaborateur for f in table if not f.est_prestataire} == {
        p.ident for p in INTERNES
    }
    assert {f.id_collaborateur for f in table if f.est_prestataire} == {PRESTA.ident}


# SPEC-0012 CA-51
def test_fichier_personnel_ignore_par_git() -> None:
    # `git check-ignore` : code 0 si le chemin est ignoré (le fichier n'existe pas et n'est jamais lu).
    resultat = subprocess.run(
        [
            "git",
            "check-ignore",
            "-q",
            "--no-index",
            "docs/Indicateurs_x_2026-09_PERSONNEL.html",
        ],
        cwd=RACINE_DEPOT,
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )
    assert resultat.returncode == 0
