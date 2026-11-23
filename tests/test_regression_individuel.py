"""Régressions issues de la revue de code de SPEC-0012 (export individuel par collaborateur).

Aucune donnée réelle : jeu synthétique de `fabriques_individuel`, dossier temporaire, horloge fixée.
"""

import errno
from pathlib import Path

import pytest
from fabriques import sans_trace_python
from fabriques_individuel import A1, jeu_base, lancer_individuel, sources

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


# Régression (revue SPEC-0012) : une OSError levée en lisant une entrée (liste d'exceptions, sources du
# site) était signalée comme un accès impossible au dossier de sortie `individuel`, sans citer le fichier
# d'entrée fautif ; aucun chemin d'entrée n'est nominatif, il est cité comme dans les autres commandes.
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
    assert not (sortie / "individuel").exists() or not any(
        (sortie / "individuel").iterdir()
    )
