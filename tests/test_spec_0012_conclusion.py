"""SPEC-0012, révision du 2026-11-24 : conclusion des messages d'arrêt (CA-55) et erreur d'accès au disque
pendant la boucle (CA-56, CA-57).

Doubles :
- CA-56 : la suppression de l'ancienne archive du mois (`Path.unlink`, `os.unlink`, `os.remove`) lève une
  `OSError` ;
- CA-57 : `indicateurs.individuel.composer_page`, appelée pour chaque titulaire dans la boucle, lève une
  `OSError` à son deuxième appel, après l'écriture du fichier du premier titulaire. Hypothèse d'interface : la
  boucle compose puis écrit le fichier de chaque titulaire avant de passer au suivant (section 8), et appelle
  `composer_page` par son nom de module.
Interface : docstring de `tests/fabriques_individuel.py`.
"""

import errno
import os
import re
from collections.abc import Callable
from pathlib import Path

import pytest
from fabriques import Chemins, sans_trace_python
from fabriques_individuel import (
    A1,
    A2,
    MOIS,
    PRESTA,
    TOUS,
    compte,
    fuites_de,
    individuels,
    jeu_base,
    jeu_non_publie,
    lancer_individuel,
    nom_archive,
    nom_correspondance,
    saisies_mois,
    sources,
)
from fabriques_site import (
    cle_exceptions,
    copier_site,
    ecrire_exceptions,
    fichiers,
    jeu,
    modifier_bibliotheque,
    saisie_mois,
)
from test_regression_individuel import QAX_MAJ, QAX_MIN, _refuser_lecture
from test_spec_0003_commande import (
    _erreur_egalite,
    _erreur_indicateurs_publics,
    _erreur_spec0001,
)
from test_spec_0011_absence import _fausser_composition, _garder_et_omettre
from test_spec_0012_controles import MARTIN_AUTRE, _jeu_martin

from indicateurs import individuel

AUCUN_EXPORT = "Aucun export individuel écrit."
INCOMPLET = "Export individuel incomplet : voir le rapport."

type Options = dict[str, str | bool | None]
type Situation = Callable[[Path, pytest.MonkeyPatch], tuple[Chemins, Options]]


def _base(tmp_path: Path) -> Chemins:
    return sources(tmp_path, jeu_base())


def _sans_option(tmp_path: Path, _: pytest.MonkeyPatch) -> tuple[Chemins, Options]:
    return _base(tmp_path), {}


def _deux_options(tmp_path: Path, _: pytest.MonkeyPatch) -> tuple[Chemins, Options]:
    return _base(tmp_path), {"collaborateur": A1.ident, "tous": True}


def _inconnu(tmp_path: Path, _: pytest.MonkeyPatch) -> tuple[Chemins, Options]:
    return _base(tmp_path), {"collaborateur": "qinconnu_0042"}


def _prestataire(tmp_path: Path, _: pytest.MonkeyPatch) -> tuple[Chemins, Options]:
    return _base(tmp_path), {"collaborateur": PRESTA.ident}


def _avec(
    provoquer: Callable[[Path, pytest.MonkeyPatch], Chemins],
) -> Situation:
    def situation(
        tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> tuple[Chemins, Options]:
        return provoquer(tmp_path, monkeypatch), {"tous": True}

    return situation


def _absence(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> tuple[Chemins, Options]:
    _fausser_composition(monkeypatch, _garder_et_omettre({"2026-09"}))
    return sources(tmp_path, jeu_non_publie()), {"tous": True}


def _exceptions_invalides(
    tmp_path: Path, _: pytest.MonkeyPatch
) -> tuple[Chemins, Options]:
    chemins = _base(tmp_path)
    ecrire_exceptions(chemins, {cle_exceptions(): ["valide", "jean dupont"]})
    return chemins, {"tous": True}


def _scan_partie_publique(
    tmp_path: Path, _: pytest.MonkeyPatch
) -> tuple[Chemins, Options]:
    supplement = [
        saisie_mois(MARTIN_AUTRE, m, pole="A.5.2.1") for m in ("2026-07", "2026-08")
    ] + [saisie_mois(MARTIN_AUTRE, "2026-08", pole="A.5.2.1", activite="Point Martin")]
    return sources(tmp_path, jeu(_jeu_martin(supplement))), {"tous": True}


def _bibliotheque_modifiee(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> tuple[Chemins, Options]:
    site = copier_site(tmp_path, monkeypatch)
    modifier_bibliotheque(site, "chart.js", b" ", mettre_a_jour_empreinte=False)
    return _base(tmp_path), {"tous": True}


def _ambigu(tmp_path: Path, _: pytest.MonkeyPatch) -> tuple[Chemins, Options]:
    supplement = [
        saisie_mois(qui, mois, pole="A.5.2.1")
        for qui in (QAX_MIN, QAX_MAJ)
        for mois in MOIS
    ]
    return sources(tmp_path, jeu_base(supplement)), {"collaborateur": "qax_0001"}


def _lecture_en_echec(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> tuple[Chemins, Options]:
    chemins = _base(tmp_path)
    _refuser_lecture(monkeypatch, "style.css")
    return chemins, {"collaborateur": A1.ident}


SITUATIONS: dict[str, Situation] = {
    "aucune_option": _sans_option,
    "deux_options": _deux_options,
    "collaborateur_inconnu": _inconnu,
    "prestataire": _prestataire,
    "controle_des_sources": _avec(_erreur_spec0001),
    "egalite_des_totaux": _avec(_erreur_egalite),
    "coherence_des_indicateurs": _avec(_erreur_indicateurs_publics),
    "controle_d_absence": _absence,
    "liste_d_exceptions_invalide": _exceptions_invalides,
    "scan_de_la_partie_publique": _scan_partie_publique,
    "bibliotheque_modifiee": _bibliotheque_modifiee,
    "identifiant_ambigu": _ambigu,
    "lecture_d_une_entree": _lecture_en_echec,
}


def _derniere_ligne(erreur: str) -> str:
    lignes = [lg.rstrip() for lg in erreur.splitlines() if lg.strip()]
    assert lignes, "sortie d'erreur vide"
    return lignes[-1]


# SPEC-0012 CA-55
@pytest.mark.parametrize("situation", list(SITUATIONS))
def test_tout_arret_sans_fichier_se_termine_par_la_conclusion_unique(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, situation: str
) -> None:
    chemins, options = SITUATIONS[situation](tmp_path, monkeypatch)
    sortie = tmp_path / "sortie_test"
    collaborateur = options.get("collaborateur")

    execution = lancer_individuel(
        chemins,
        sortie,
        collaborateur=str(collaborateur) if collaborateur is not None else None,
        tous=bool(options.get("tous", False)),
    )

    assert execution.code == 1, (execution.code, execution.erreur)
    assert fichiers(sortie) == {}, sorted(fichiers(sortie))
    derniere = _derniere_ligne(execution.erreur)
    assert derniere.endswith(AUCUN_EXPORT), derniere
    assert "aucun fichier écrit" not in derniere, derniere


def _suppression_de_l_archive_en_echec(monkeypatch: pytest.MonkeyPatch) -> list[str]:
    visees: list[str] = []
    vrai_path_unlink = Path.unlink
    vrai_unlink = os.unlink
    vrai_remove = os.remove

    def viser(chemin: str | os.PathLike[str]) -> None:
        if Path(chemin).name.startswith("Lot_individuel_"):
            visees.append(Path(chemin).name)
            raise OSError(errno.EACCES, "suppression refusée (test)", str(chemin))

    def path_unlink(self: Path, missing_ok: bool = False) -> None:
        viser(self)
        vrai_path_unlink(self, missing_ok=missing_ok)

    def unlink(chemin: str | os.PathLike[str], *args: object, **kwargs: object) -> None:
        viser(chemin)
        vrai_unlink(chemin)

    def remove(chemin: str | os.PathLike[str], *args: object, **kwargs: object) -> None:
        viser(chemin)
        vrai_remove(chemin)

    monkeypatch.setattr(Path, "unlink", path_unlink)
    monkeypatch.setattr(os, "unlink", unlink)
    monkeypatch.setattr(os, "remove", remove)
    return visees


def _motif_disque(dossier: Path, conclusion: str) -> re.Pattern[str]:
    return re.compile(
        r"^Erreur : accès impossible au disque \((?P<code>[^)]+)\) ; voir le dossier de sortie "
        rf"(?P<dossier>.+)\. {re.escape(conclusion)}$"
    )


def _code_errno(code: str, numero: int) -> bool:
    return errno.errorcode[numero] in code or str(numero) in code


# SPEC-0012 CA-56
def test_suppression_de_l_ancienne_archive_en_echec_avant_tout_fichier(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    chemins = _base(tmp_path)
    sortie = tmp_path / "sortie_test"
    anciens = {
        nom_archive(): b"ancienne archive",
        nom_correspondance(): b"ancienne correspondance",
    }
    for relatif, contenu in anciens.items():
        (sortie / relatif).parent.mkdir(parents=True, exist_ok=True)
        (sortie / relatif).write_bytes(contenu)
    visees = _suppression_de_l_archive_en_echec(monkeypatch)

    execution = lancer_individuel(chemins, sortie, tous=True)

    assert visees, "la suppression de l'ancienne archive n'a pas été tentée"
    assert execution.code == 1
    assert sans_trace_python(execution.tout), execution.tout
    derniere = _derniere_ligne(execution.erreur)
    trouve = _motif_disque(sortie / "individuel", AUCUN_EXPORT).match(derniere)
    assert trouve, derniere
    assert _code_errno(trouve.group("code"), errno.EACCES), derniere
    assert str(sortie / "individuel") in trouve.group("dossier"), derniere
    assert INCOMPLET not in execution.erreur
    apres = fichiers(sortie)
    assert individuels(apres) == [], sorted(apres)
    for relatif, contenu in apres.items():
        assert anciens.get(relatif) == contenu, f"écrit par cette exécution : {relatif}"


# SPEC-0012 CA-57
def test_erreur_disque_apres_un_premier_fichier_ecrit_rapport_et_incomplet(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    # Deux titulaires (A1, A2) et un prestataire : chaque mois compte trois collaborateurs distincts.
    saisies = [s for m in MOIS for p in (A1, A2, PRESTA) for s in saisies_mois(p, m)]
    chemins = sources(tmp_path, jeu(saisies))
    sortie = tmp_path / "sortie_test"
    vrai_composer = individuel.composer_page
    appels: list[str] = []

    def composer_double(*args: object, **kwargs: object) -> str:
        appels.append("appel")
        if len(appels) == 2:
            assert individuels(fichiers(sortie)), "précondition : premier fichier écrit"
            raise OSError(errno.EIO, "erreur disque simulée (test)")
        return vrai_composer(*args, **kwargs)  # type: ignore[arg-type]  # double transparent

    monkeypatch.setattr(individuel, "composer_page", composer_double)

    execution = lancer_individuel(chemins, sortie, tous=True)

    assert len(appels) == 2, appels
    assert execution.code == 1
    assert sans_trace_python(execution.tout), execution.tout
    derniere = _derniere_ligne(execution.erreur)
    trouve = _motif_disque(sortie / "individuel", INCOMPLET).match(derniere)
    assert trouve, derniere
    assert _code_errno(trouve.group("code"), errno.EIO), derniere
    assert str(sortie / "individuel") in trouve.group("dossier"), derniere
    assert AUCUN_EXPORT not in derniere

    apres = fichiers(sortie)
    assert len(individuels(apres)) == 1, sorted(apres)
    assert nom_archive() not in apres and nom_correspondance() not in apres, sorted(
        apres
    )
    assert compte(execution.sortie, "fichiers écrits") == 1, execution.sortie
    assert str(sortie / nom_archive()) not in execution.sortie
    assert str(sortie / nom_correspondance()) not in execution.sortie
    assert fuites_de(execution.tout, TOUS) == [], fuites_de(execution.tout, TOUS)
    for relatif in individuels(apres):
        assert Path(relatif).name not in execution.tout, relatif
