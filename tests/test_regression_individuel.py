"""Régressions issues de la revue de code de SPEC-0012 (export individuel par collaborateur).

Aucune donnée réelle : jeu synthétique de `fabriques_individuel`, dossier temporaire, horloge fixée.
"""

import errno
import re
from pathlib import Path

import pytest
from fabriques import Personne, sans_trace_python
from fabriques_individuel import (
    A1,
    MOIS,
    NOM_A1,
    POLE_A,
    PRESTA,
    jeu_base,
    lancer_individuel,
    sources,
)
from fabriques_site import saisie_mois

_LECTURE_OCTETS = Path.read_bytes
_LECTURE_TEXTE = Path.read_text


def _refuser_lecture(monkeypatch: pytest.MonkeyPatch, nom: str) -> None:
    """Lecture du fichier d'entrée `nom` refusée (PermissionError portant son chemin)."""

    def refuser(chemin: Path) -> None:
        if chemin.name == nom:
            raise PermissionError(errno.EACCES, "Permission denied", str(chemin))

    def octets(self: Path) -> bytes:
        refuser(self)
        return _LECTURE_OCTETS(self)

    def texte(
        self: Path,
        encoding: str | None = None,
        errors: str | None = None,
        newline: str | None = None,
    ) -> str:
        refuser(self)
        return _LECTURE_TEXTE(self, encoding=encoding, errors=errors, newline=newline)

    monkeypatch.setattr(Path, "read_bytes", octets)
    monkeypatch.setattr(Path, "read_text", texte)


AUCUN_EXPORT = "Aucun export individuel écrit."


# Régression (revue SPEC-0012) : une OSError levée en lisant une entrée (liste d'exceptions, sources du
# site) était signalée comme un accès impossible au dossier de sortie `individuel`, sans citer le fichier
# d'entrée fautif ; aucun chemin d'entrée n'est nominatif, il est cité comme dans les autres commandes.
# SPEC-0012 CA-54
@pytest.mark.parametrize("nom", ["exceptions_antifuite.toml", "style.css"])
def test_lecture_d_entree_refusee_cite_le_fichier_d_entree(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, nom: str
) -> None:
    chemins = sources(tmp_path, jeu_base())
    sortie = tmp_path / "sortie_test"
    _refuser_lecture(monkeypatch, nom)

    execution = lancer_individuel(chemins, sortie, collaborateur=A1.ident)

    assert execution.code == 1
    assert sans_trace_python(execution.erreur), execution.erreur
    assert nom in execution.erreur, execution.erreur
    assert "dossier de sortie" not in execution.erreur, execution.erreur
    # Révision du 2026-11-23/24 : « Erreur : accès impossible à <fichier d'entrée> (…). Aucun export… ».
    lignes = [lg for lg in execution.erreur.splitlines() if "accès impossible à" in lg]
    assert lignes, execution.erreur
    assert re.search(rf"Erreur : accès impossible à \S*{re.escape(nom)}", lignes[0]), (
        lignes[0]
    )
    assert lignes[0].rstrip().endswith(AUCUN_EXPORT), lignes[0]
    assert not (sortie / "individuel").exists() or not any(
        (sortie / "individuel").iterdir()
    )


# Régression (essai sur données réelles, 2026-11-23) : `--collaborateur` comparait l'identifiant reçu à
# l'identique ; un identifiant saisi avec une autre casse ou avec des espaces n'était pas trouvé
# (« Collaborateur inconnu »). La comparaison ignore désormais la casse et les espaces.
# SPEC-0012 CA-52
@pytest.mark.parametrize("variante", ["majuscules", "espaces"])
def test_identifiant_trouve_malgre_casse_et_espaces(
    tmp_path: Path, variante: str
) -> None:
    chemins = sources(tmp_path, jeu_base())
    sortie = tmp_path / "sortie_test"
    saisi = (
        A1.ident.upper()
        if variante == "majuscules"
        else f"  {A1.ident[:3]} {A1.ident[3:]} "
    )

    execution = lancer_individuel(chemins, sortie, collaborateur=saisi)

    assert execution.code == 0, execution.erreur
    ecrits = [f.name for f in (sortie / "individuel").iterdir()]
    assert ecrits == [Path(NOM_A1).name], ecrits


# SPEC-0012 CA-52
def test_prestataire_reconnu_malgre_la_casse(tmp_path: Path) -> None:
    chemins = sources(tmp_path, jeu_base())
    sortie = tmp_path / "sortie_test"

    execution = lancer_individuel(chemins, sortie, collaborateur=PRESTA.ident.upper())

    assert execution.code != 0
    assert (
        f"Les prestataires n'ont pas d'export individuel. {AUCUN_EXPORT}"
        in execution.erreur
    ), execution.erreur
    assert not (sortie / "individuel").exists() or not any(
        (sortie / "individuel").iterdir()
    )


QAX_MIN = Personne("qax_0001", "Qaxmin, Wqzt", "Wqzt", "qaxmin@exemple.test")
QAX_MAJ = Personne("QAX_0001", "Qaxmaj, Wqzu", "Wqzu", "qaxmaj@exemple.test")


# SPEC-0012 CA-53
def test_identifiants_ne_differant_que_par_la_casse_refuses_comme_ambigus(
    tmp_path: Path,
) -> None:
    supplement = [
        saisie_mois(qui, mois, pole=POLE_A)
        for qui in (QAX_MIN, QAX_MAJ)
        for mois in MOIS
    ]
    chemins = sources(tmp_path, jeu_base(supplement))
    sortie = tmp_path / "sortie_test"

    execution = lancer_individuel(chemins, sortie, collaborateur="qax_0001")

    assert execution.code != 0
    attendu = (
        "Identifiant ambigu (plusieurs identifiants de la table ne diffèrent que par "
        f"la casse ou les espaces). {AUCUN_EXPORT}"
    )
    assert attendu in execution.erreur, execution.erreur
    assert "qax_0001" not in execution.tout.casefold()
    assert not (sortie / "individuel").exists() or not any(
        (sortie / "individuel").iterdir()
    )


# SPEC-0012 CA-53 (fonction de choix, sans la commande)
def test_identifiant_ambigu_refuse_sans_le_citer() -> None:
    from indicateurs.individuel import choisir  # noqa: PLC0415
    from indicateurs.modele import ErreurBloquante  # noqa: PLC0415

    connus = {"qax_0001": object(), "QAX_0001": object()}
    with pytest.raises(ErreurBloquante) as erreur:
        choisir("qax_0001", connus, set())
    assert "ambigu" in str(erreur.value)
    assert "qax_0001" not in str(erreur.value).casefold()
