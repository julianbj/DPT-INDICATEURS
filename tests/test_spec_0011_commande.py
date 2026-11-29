"""SPEC-0011 : commande `mise run presentation`, refus du mois, écriture et rapport (CA-1 à CA-10).

Interface : docstring de `tests/conftest.py`, section SPEC-0011 ; aides : `tests/fabriques_presentation.py`.
Fonctionnalité non implémentée à l'écriture de ces tests : ils échouent tant que le code n'existe pas.
"""

import errno
import hashlib
import os
import re
import stat
import tempfile
import tomllib
from collections.abc import Callable
from pathlib import Path

import pytest
from fabriques import Chemins, construire, contient_entier_isole, fuites
from fabriques_presentation import (
    EQUIPE,
    MOIS_COMPLETS,
    Pptx,
    fichiers,
    jeu_complet,
    jeu_ppt,
    lancer_presentation,
    libelle_mois,
    mois_non_publie,
    nom_presentation,
    normaliser,
)
from fabriques_site import (
    RACINE_DEPOT,
    cle_exceptions,
    ecrire_exceptions,
    jeu_mois_non_publie,
    lancer_site,
)
from test_spec_0003_commande import (
    _erreur_egalite,
    _erreur_indicateurs_publics,
    _erreur_spec0001,
)

ISOLE_09 = nom_presentation("2026-09")
CUMUL_09 = nom_presentation("2026-09", cumul=True)
# Révision du 2026-11-24 (conclusion unique) : tout message d'arrêt se termine par cette phrase.
CONCLUSION = "Aucune présentation n'est écrite."
INVALIDE = f"Mois invalide : attendu AAAA-MM. {CONCLUSION}"


def _sources(tmp_path: Path, *, avec_octobre_non_publie: bool = False) -> Chemins:
    supplement = mois_non_publie("2026-10") if avec_octobre_non_publie else []
    return construire(jeu_complet(supplement), tmp_path / "sources")


def _message(execution_tout: str) -> str:
    return normaliser(execution_tout)


# SPEC-0011 CA-1
def test_tache_presentation_dans_mise_toml() -> None:
    taches = tomllib.loads((RACINE_DEPOT / "mise.toml").read_text(encoding="utf-8"))[
        "tasks"
    ]
    assert "presentation" in taches, "tâche `presentation` absente de mise.toml"
    run = taches["presentation"]["run"]
    commande = run if isinstance(run, str) else " ".join(run)
    assert "python -m indicateurs.presentation" in commande, commande
    assert re.search(r"--racine\s+\.(?=\s|$)", commande), commande
    assert re.search(r"--bascules\s+config/bascules_pole\.toml(?=\s|$)", commande), (
        commande
    )
    assert "--sortie" not in commande, commande
    assert commande != taches["generer"]["run"], "tâche distincte de `generer`"


# SPEC-0011 CA-2
def test_fichiers_isole_et_cumul_dans_public_sans_interference(tmp_path: Path) -> None:
    chemins = _sources(tmp_path)
    sortie = tmp_path / "sortie_test"

    isole = lancer_presentation(chemins, sortie, mois="2026-09")
    assert isole.code == 0, isole.erreur
    assert sorted(fichiers(sortie)) == [ISOLE_09]
    octets_isole = fichiers(sortie)[ISOLE_09]
    Pptx(octets_isole)  # archive lisible

    cumul = lancer_presentation(chemins, sortie, mois="2026-09", cumul=True)
    assert cumul.code == 0, cumul.erreur
    apres_cumul = fichiers(sortie)
    assert sorted(apres_cumul) == sorted([ISOLE_09, CUMUL_09])
    assert apres_cumul[ISOLE_09] == octets_isole, (
        "écrire le cumul a modifié le mois isolé"
    )

    encore = lancer_presentation(chemins, sortie, mois="2026-09")
    assert encore.code == 0, encore.erreur
    assert fichiers(sortie)[CUMUL_09] == apres_cumul[CUMUL_09], (
        "écrire le mois isolé a modifié le cumul"
    )


# SPEC-0011 CA-3
def test_sans_mois_dernier_mois_publie_en_mois_isole(tmp_path: Path) -> None:
    # 2026-10 figure dans la table mais n'est pas publié : le défaut est 2026-09, et non le dernier mois des données.
    chemins = _sources(tmp_path, avec_octobre_non_publie=True)
    sortie = tmp_path / "sortie_test"

    execution = lancer_presentation(chemins, sortie)

    assert execution.code == 0, execution.erreur
    assert sorted(fichiers(sortie)) == [ISOLE_09]
    titre = Pptx(fichiers(sortie)[ISOLE_09]).diapositive(1).texte
    assert "Septembre 2026" in titre
    assert "cumul" not in titre.casefold()


# SPEC-0011 CA-4
@pytest.mark.parametrize("mois", ["2026-13", "2026-9", "septembre"])
def test_mois_mal_forme_refuse(tmp_path: Path, mois: str) -> None:
    chemins = _sources(tmp_path)
    sortie = tmp_path / "sortie_test"

    execution = lancer_presentation(chemins, sortie, mois=mois)

    assert execution.code != 0
    assert INVALIDE in _message(execution.tout), execution.tout
    assert fichiers(sortie) == {}


# SPEC-0011 CA-5
def test_mois_absent_de_la_table_refuse(tmp_path: Path) -> None:
    chemins = _sources(tmp_path)
    sortie = tmp_path / "sortie_test"

    execution = lancer_presentation(chemins, sortie, mois="2026-03")

    assert execution.code != 0
    assert f"Aucune donnée pour Mars 2026. {CONCLUSION}" in _message(execution.tout), (
        execution.tout
    )
    assert fichiers(sortie) == {}


# SPEC-0011 CA-6
def test_mois_non_publie_refuse_sans_rien_modifier(tmp_path: Path) -> None:
    chemins = _sources(tmp_path, avec_octobre_non_publie=True)
    sortie = tmp_path / "sortie_test"
    precedente = sortie / nom_presentation("2026-10")
    precedente.parent.mkdir(parents=True)
    precedente.write_bytes(b"presentation precedente")
    avant = fichiers(sortie)

    execution = lancer_presentation(chemins, sortie, mois="2026-10")

    assert execution.code != 0
    assert (
        f"Octobre 2026 n'est pas publié dans la version publique. {CONCLUSION}"
        in _message(execution.tout)
    ), execution.tout
    assert fichiers(sortie) == avant


# SPEC-0011 CA-6
# Révision du 2026-11-24 : sans `--mois` et sans aucun mois publié, « Aucun mois publié. Aucune présentation… ».
def test_aucun_mois_publie_sans_mois_refuse(tmp_path: Path) -> None:
    chemins = construire(
        jeu_ppt(mois_non_publie("2026-08") + mois_non_publie("2026-09")),
        tmp_path / "sources",
    )
    sortie = tmp_path / "sortie_test"

    execution = lancer_presentation(chemins, sortie)

    assert execution.code != 0
    assert f"Aucun mois publié. {CONCLUSION}" in _message(execution.tout), (
        execution.tout
    )
    assert fichiers(sortie) == {}


def _erreurs(texte: str) -> list[str]:
    return [ligne for ligne in texte.splitlines() if ligne.startswith("Erreur")]


# SPEC-0011 CA-7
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
    # Jeu `jeu_mois_non_publie` : 2026-08 publié, 2026-09 non publié ; la présentation porte sur 2026-08.
    chemins = provoquer(tmp_path, monkeypatch)
    sortie_pages = tmp_path / "sortie_pages"
    sortie = tmp_path / "sortie_test"

    generer = lancer_site(chemins, sortie_pages)
    presentation = lancer_presentation(chemins, sortie, mois="2026-08")

    assert generer.code != 0, "le double n'a pas provoqué d'erreur de `generer`"
    assert presentation.code != 0
    # Révision du 2026-11-24 : texte de `generer` à la conclusion près ; « Aucune page n'est écrite. » est
    # remplacée par la conclusion de la présentation, ou celle-ci suit le texte de `generer` après une espace.
    page = "Aucune page n'est écrite."
    attendues = [
        ligne.replace(page, CONCLUSION)
        if page in ligne
        else f"{ligne.rstrip()} {CONCLUSION}"
        for ligne in _erreurs(generer.erreur)
    ]
    assert _erreurs(presentation.erreur) == attendues, (
        presentation.erreur,
        generer.erreur,
    )
    assert "Aucune page" not in presentation.erreur
    assert fichiers(sortie) == {}


def test_jeu_de_ca7_sans_double_produit_la_presentation(tmp_path: Path) -> None:
    """Témoin de CA-7 : sans double, le jeu produit bien la présentation de 2026-08."""
    chemins = construire(jeu_mois_non_publie(), tmp_path / "sources")
    sortie = tmp_path / "sortie_test"

    execution = lancer_presentation(chemins, sortie, mois="2026-08")

    assert execution.code == 0, execution.erreur
    assert sorted(fichiers(sortie)) == [nom_presentation("2026-08")]


def _precedente(sortie: Path) -> Path:
    chemin = sortie / ISOLE_09
    chemin.parent.mkdir(parents=True, exist_ok=True)
    chemin.write_bytes(b"ancienne presentation")
    return chemin


# SPEC-0011 CA-8
def test_echec_de_l_ecriture_du_fichier_temporaire(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    chemins = _sources(tmp_path)
    sortie = tmp_path / "sortie_test"
    _precedente(sortie)
    avant = fichiers(sortie)
    vrai_mkstemp = tempfile.mkstemp
    appels: list[str] = []

    def mkstemp_defaillant(
        suffix: str | None = None,
        prefix: str | None = None,
        dir: str | os.PathLike[str] | None = None,
        text: bool = False,
    ) -> tuple[int, str]:
        descripteur, nom = vrai_mkstemp(suffix, prefix, dir, text)
        appels.append(nom)
        os.close(descripteur)
        return os.open(nom, os.O_RDONLY), nom

    monkeypatch.setattr(tempfile, "mkstemp", mkstemp_defaillant)

    execution = lancer_presentation(chemins, sortie, mois="2026-09")

    assert appels, "fichier temporaire non créé par tempfile.mkstemp"
    assert all(Path(nom).parent == sortie / "public" for nom in appels), appels
    assert execution.code != 0
    assert fichiers(sortie) == avant
    assert not any(Path(nom).exists() for nom in appels), "fichier temporaire restant"


# SPEC-0011 CA-8
def test_echec_du_renommage_garde_l_ancienne_presentation(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    chemins = _sources(tmp_path)
    sortie = tmp_path / "sortie_test"
    _precedente(sortie)
    avant = fichiers(sortie)
    destinations: list[str] = []

    def replace_defaillant(
        source: str | os.PathLike[str],
        destination: str | os.PathLike[str],
        **options: int | None,
    ) -> None:
        destinations.append(Path(destination).name)
        raise OSError(errno.EACCES, "fichier verrouillé (test)", str(destination))

    monkeypatch.setattr(os, "replace", replace_defaillant)

    execution = lancer_presentation(chemins, sortie, mois="2026-09")

    assert destinations == [Path(ISOLE_09).name]
    assert execution.code != 0
    assert fichiers(sortie) == avant, (
        "ancienne présentation modifiée ou temporaire restant"
    )
    assert str(sortie / "public") in execution.erreur, execution.erreur


# SPEC-0011 CA-8
@pytest.mark.skipif(os.name != "posix", reason="droits POSIX seulement")
def test_presentation_ecrite_avec_les_droits_0644(tmp_path: Path) -> None:
    chemins = _sources(tmp_path)
    sortie = tmp_path / "sortie_test"

    execution = lancer_presentation(chemins, sortie, mois="2026-09")

    assert execution.code == 0, execution.erreur
    droits = stat.S_IMODE((sortie / ISOLE_09).stat().st_mode)
    assert droits == 0o644, oct(droits)


# SPEC-0011 CA-9
@pytest.mark.parametrize("cumul", [False, True], ids=["isole", "cumul"])
def test_rapport_complet_et_sans_nom(tmp_path: Path, cumul: bool) -> None:
    chemins = _sources(tmp_path)
    exceptions = ecrire_exceptions(chemins, {cle_exceptions(): ["dupont", "martin"]})
    sortie = tmp_path / "sortie_test"

    execution = lancer_presentation(chemins, sortie, mois="2026-09", cumul=cumul)

    assert execution.code == 0, execution.erreur
    relatif = CUMUL_09 if cumul else ISOLE_09
    ecrit = (sortie / relatif).read_bytes()
    rapport = execution.sortie
    assert str(sortie / relatif) in rapport, rapport
    # Mois et mode lus hors du chemin du fichier, qui contient déjà `2026-09` et `_cumul`.
    hors_chemin = rapport.replace(str(sortie / relatif), "")
    assert "2026-09" in hors_chemin, rapport
    assert ("cumul" if cumul else "isolé") in hors_chemin.casefold(), rapport
    assert contient_entier_isole(rapport, len(ecrit)), "taille en octets absente"
    assert hashlib.sha256(ecrit).hexdigest() in rapport, "empreinte du fichier absente"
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
    neutralisees = [
        ligne for ligne in rapport.splitlines() if "neutralisée" in ligne.casefold()
    ]
    assert neutralisees and re.search(r"\d+\s*$", neutralisees[-1]), rapport
    assert fuites(execution.tout, EQUIPE) == [], fuites(execution.tout, EQUIPE)
    for personne in EQUIPE:
        assert personne.ident.casefold() not in execution.tout.casefold()


# SPEC-0011 CA-10
def test_ni_dossier_nominatif_ni_page_html_touches(tmp_path: Path) -> None:
    chemins = _sources(tmp_path)
    sortie = tmp_path / "sortie_test"
    pages = {
        "nominatif/Indicateurs_ARCH_2026-09_NOMINATIF.html": b"page nominative",
        "public/Indicateurs_ARCH_2026-09_PUBLIC.html": b"page publique",
    }
    for relatif, contenu in pages.items():
        (sortie / relatif).parent.mkdir(parents=True, exist_ok=True)
        (sortie / relatif).write_bytes(contenu)

    execution = lancer_presentation(chemins, sortie, mois="2026-09")

    assert execution.code == 0, execution.erreur
    apres = fichiers(sortie)
    assert sorted(apres) == sorted([*pages, ISOLE_09])
    for relatif, contenu in pages.items():
        assert apres[relatif] == contenu, relatif


def test_mois_complets_publies() -> None:
    """Garde-fou du jeu : les mois de `jeu_complet` sont libellés comme dans la spec."""
    assert [libelle_mois(m) for m in MOIS_COMPLETS] == [
        "Juillet 2026",
        "Août 2026",
        "Septembre 2026",
    ]
