"""Arguments communs des commandes `python -m indicateurs` (SRV-005, SRV-010),
`python -m indicateurs.presentation` (SRV-017) et `python -m indicateurs.individuel` (SRV-020).

Une erreur d'arguments ne termine pas le processus (pas de `sys.exit` d'argparse) : elle est rendue à la
commande, qui écrit le message et rend son code de sortie. L'option `--sortie` est réservée aux tests
(menace M-26) et absente de l'usage affiché.
"""

import argparse
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import NoReturn, TextIO


class ErreurArguments(Exception):
    """Arguments de la ligne de commande invalides (remplace la sortie brutale d'argparse)."""

    def __init__(self, code: int, message: str) -> None:
        super().__init__(message)
        self.code = code


class Analyseur(argparse.ArgumentParser):
    def exit(self, status: int = 0, message: str | None = None) -> NoReturn:
        raise ErreurArguments(status, message or "")

    def error(self, message: str) -> NoReturn:
        raise ErreurArguments(1, f"{self.prog} : {message}")


def analyseur(prog: str, usage: str, description: str) -> Analyseur:
    """Analyseur muni des options `--racine` et `--bascules` ; l'appelant ajoute les siennes, puis `--sortie`."""
    resultat = Analyseur(prog=prog, usage=usage, description=description)
    resultat.add_argument(
        "--racine",
        type=Path,
        default=Path(),
        help="dossier qui contient import_charges/, import_planif/ et import_OBC/ "
        "(défaut : dossier courant)",
    )
    resultat.add_argument(
        "--bascules",
        type=Path,
        default=None,
        help="table des bascules de pôle (défaut : <racine>/config/bascules_pole.toml)",
    )
    return resultat


def ajouter_sortie(analyseur: Analyseur) -> None:
    analyseur.add_argument(
        "--sortie",
        type=Path,
        default=None,
        help="réservée aux tests, avec un dossier temporaire : remplace le dossier de sortie "
        "<racine>/sortie ; jamais un partage réseau (menace M-26)",
    )


@dataclass(frozen=True)
class Emplacements:
    racine: Path
    bascules: Path
    sortie: Path


def analyser(
    analyseur: Analyseur, argv: Sequence[str] | None, sortie: TextIO, erreur: TextIO
) -> argparse.Namespace | int:
    """Arguments analysés, ou code de sortie (0 pour l'aide, 1 pour une erreur) une fois le message écrit."""
    try:
        return analyseur.parse_args(argv)
    except ErreurArguments as exc:
        message = str(exc)
        if message:
            (erreur if exc.code else sortie).write(message.rstrip("\n") + "\n")
        return 0 if exc.code == 0 else 1


def emplacements(arguments: argparse.Namespace) -> Emplacements:
    """Racine, table des bascules (défaut sous la racine) et dossier de sortie (défaut `<racine>/sortie`)."""
    racine: Path = arguments.racine
    bascules: Path = (
        arguments.bascules
        if arguments.bascules is not None
        else racine / "config" / "bascules_pole.toml"
    )
    sortie: Path = (
        arguments.sortie if arguments.sortie is not None else racine / "sortie"
    )
    return Emplacements(racine, bascules, sortie)
