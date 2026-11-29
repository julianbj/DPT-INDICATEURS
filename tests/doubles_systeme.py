"""Doubles du système de fichiers pour SPEC-0001, révision du 2026-11-26 (CA-63, CA-69, CA-70).

Les doubles remplacent, le temps d'un test (`pytest.MonkeyPatch`), les points d'entrée par lesquels un
programme Python ouvre ou examine un fichier :
- ouverture : `builtins.open`, `io.open` (appelé par `Path.open`, `Path.read_bytes`, `Path.read_text`, `zipfile`
  et donc openpyxl) et `os.open` ;
- taille et métadonnées : `os.stat` et `os.lstat` (appelés par `Path.stat`, `os.path.getsize`,
  `os.path.getmtime`…) ainsi que `DirEntry.stat` des entrées rendues par `os.scandir` (appelé par
  `Path.iterdir` et `Path.glob`).

Un chemin est comparé à la cible après `os.path.abspath` et `os.path.normpath`, sans appel système.

Pour `refuser_stat`, les seuls tests d'existence de `os.path` (`isfile`, `isdir`, `exists`, `lexists`,
`islink`, `isjunction`, appelés aussi par `Path.is_file`…) laissent passer l'appel : ils avalent toute
`OSError` et rendraient le fichier invisible au lieu de faire échouer la lecture de sa taille, qui est la
situation que décrit CA-69 (« erreur levée à la lecture de la taille (`stat`) d'un autre `.xlsx` »).

Portée : CPython sous POSIX. Ces tests d'existence sont reconnus par le nom de la fonction Python appelante
(`sys._getframe`) ; sous Windows, `os.path.isfile` est écrit en C (`nt._path_isfile`) et ne serait pas reconnu.
"""

import builtins
import errno
import io
import os
import sys
from collections.abc import Callable, Iterator
from dataclasses import dataclass, field
from pathlib import Path
from types import TracebackType
from typing import Any, Self

import pytest

_PREDICATS_D_EXISTENCE = frozenset(
    {"isfile", "isdir", "exists", "lexists", "islink", "isjunction"}
)

_TEXTES_ERREUR = {
    PermissionError: (errno.EACCES, "Permission denied"),
    FileNotFoundError: (errno.ENOENT, "No such file or directory"),
}


def normaliser(chemin: object) -> str | None:
    """Chemin absolu normalisé d'un argument de chemin ; `None` pour un descripteur ou un autre objet."""
    if isinstance(chemin, int) or not isinstance(chemin, (str, bytes, os.PathLike)):
        return None
    brut = os.fsdecode(os.fspath(chemin))
    return os.path.normpath(os.path.abspath(brut))


def erreur_systeme(type_erreur: type[OSError], cible: Path) -> OSError:
    """L'exception que lève le système, chemin complet de la cible dans l'attribut `filename`."""
    numero, texte = _TEXTES_ERREUR[type_erreur]
    return type_erreur(numero, texte, str(cible))


def texte_erreur(type_erreur: type[OSError]) -> str:
    """Texte (`strerror`) de l'exception levée par les doubles."""
    return _TEXTES_ERREUR[type_erreur][1]


# --- Ouverture --------------------------------------------------------------------------------------


type Ouvrir = Callable[..., object]


def _remplacer_ouverture(
    monkeypatch: pytest.MonkeyPatch,
    avant: Callable[[str | None], None],
    envelopper: Callable[[str | None, object], object] | None = None,
) -> None:
    """Remplace `builtins.open`, `io.open` et `os.open` ; `avant` reçoit le chemin normalisé de chaque appel."""
    vrai_open: Ouvrir = io.open
    vrai_os_open: Callable[..., int] = os.open

    def ouvrir(fichier: object, *args: object, **kwargs: object) -> object:
        chemin = normaliser(fichier)
        avant(chemin)
        flux = vrai_open(fichier, *args, **kwargs)
        return envelopper(chemin, flux) if envelopper is not None else flux

    def os_ouvrir(fichier: object, *args: object, **kwargs: object) -> int:
        avant(normaliser(fichier))
        return vrai_os_open(fichier, *args, **kwargs)

    monkeypatch.setattr(builtins, "open", ouvrir)
    monkeypatch.setattr(io, "open", ouvrir)
    monkeypatch.setattr(os, "open", os_ouvrir)


@dataclass
class Journal:
    """Chemins normalisés de toutes les ouvertures de fichier relevées par le double."""

    ouvertures: list[str] = field(default_factory=list)

    def a_ouvert(self, cible: Path) -> bool:
        return normaliser(cible) in self.ouvertures


def espionner_ouvertures(monkeypatch: pytest.MonkeyPatch) -> Journal:
    """Enregistre chaque ouverture de fichier, quel qu'en soit le mode ; ne change rien d'autre."""
    journal = Journal()

    def relever(chemin: str | None) -> None:
        if chemin is not None:
            journal.ouvertures.append(chemin)

    _remplacer_ouverture(monkeypatch, relever)
    return journal


def refuser_ouverture(
    monkeypatch: pytest.MonkeyPatch, cible: Path, type_erreur: type[OSError]
) -> None:
    """Toute ouverture de `cible` lève `type_erreur`, chemin complet dans `filename` ; `stat` reste permis."""
    visee = normaliser(cible)

    def refuser(chemin: str | None) -> None:
        if chemin == visee:
            raise erreur_systeme(type_erreur, cible)

    _remplacer_ouverture(monkeypatch, refuser)


# --- Lecture comptée --------------------------------------------------------------------------------


@dataclass
class Compteur:
    octets: int = 0


class _FluxCompte:
    """Flux ouvert sur la cible : compte les octets rendus au programme, délègue tout le reste."""

    def __init__(self, flux: object, compteur: Compteur) -> None:
        # `Any` : le flux rendu par `io.open` est de nature variable selon le mode et la mise en tampon
        # (`FileIO`, `BufferedReader`, `TextIOWrapper`) ; seules ses méthodes de lecture sont appelées ici.
        self._flux: Any = flux
        self._compteur = compteur

    def _compter(self, donnees: bytes | str) -> bytes | str:
        self._compteur.octets += len(donnees)
        return donnees

    def read(self, *args: object) -> bytes | str:
        donnees: bytes | str = self._flux.read(*args)
        return self._compter(donnees)

    def read1(self, *args: object) -> bytes | str:
        donnees: bytes | str = self._flux.read1(*args)
        return self._compter(donnees)

    def readall(self) -> bytes | str:
        donnees: bytes | str = self._flux.readall()
        return self._compter(donnees)

    def readline(self, *args: object) -> bytes | str:
        donnees: bytes | str = self._flux.readline(*args)
        return self._compter(donnees)

    def readlines(self, *args: object) -> list[bytes | str]:
        lignes: list[bytes | str] = self._flux.readlines(*args)
        for ligne in lignes:
            self._compter(ligne)
        return lignes

    def readinto(self, tampon: bytearray | memoryview) -> int | None:
        lus: int | None = self._flux.readinto(tampon)
        self._compteur.octets += lus or 0
        return lus

    def readinto1(self, tampon: bytearray | memoryview) -> int | None:
        lus: int | None = self._flux.readinto1(tampon)
        self._compteur.octets += lus or 0
        return lus

    def __iter__(self) -> Iterator[bytes | str]:
        for ligne in self._flux:
            donnees: bytes | str = ligne
            yield self._compter(donnees)

    def __enter__(self) -> Self:
        return self

    def __exit__(
        self,
        type_exc: type[BaseException] | None,
        exc: BaseException | None,
        trace: TracebackType | None,
    ) -> None:
        self._flux.close()

    def __getattr__(self, nom: str) -> object:
        return getattr(self._flux, nom)


def compter_lectures(monkeypatch: pytest.MonkeyPatch, cible: Path) -> Compteur:
    """Compte les octets lus de `cible`, toutes ouvertures confondues (par `open`, `io.open`, `Path.open`…)."""
    visee = normaliser(cible)
    compteur = Compteur()

    def rien(_: str | None) -> None:
        return None

    def envelopper(chemin: str | None, flux: object) -> object:
        return _FluxCompte(flux, compteur) if chemin == visee else flux

    _remplacer_ouverture(monkeypatch, rien, envelopper)
    return compteur


# --- Métadonnées (stat) -----------------------------------------------------------------------------


class _StatFalsifie:
    """Résultat de `stat` dont seule la taille est remplacée."""

    def __init__(self, vrai: os.stat_result, taille: int) -> None:
        self._vrai = vrai
        self.st_size = taille

    def __getattr__(self, nom: str) -> object:
        return getattr(self._vrai, nom)


class _Entree:
    """Entrée de `os.scandir` dont `stat()` passe par le double ; le reste est délégué."""

    def __init__(
        self, entree: os.DirEntry[str], filtre: Callable[[str, os.stat_result], object]
    ) -> None:
        self._entree = entree
        self._filtre = filtre

    @property
    def name(self) -> str:
        return self._entree.name

    @property
    def path(self) -> str:
        return self._entree.path

    def stat(self, *, follow_symlinks: bool = True) -> object:
        return self._filtre(
            self._entree.path, self._entree.stat(follow_symlinks=follow_symlinks)
        )

    def __fspath__(self) -> str:
        return self._entree.path

    def __getattr__(self, nom: str) -> object:
        return getattr(self._entree, nom)


class _Parcours:
    def __init__(
        self,
        iterateur: Iterator[os.DirEntry[str]],
        filtre: Callable[[str, os.stat_result], object],
    ) -> None:
        self._iterateur = iterateur
        self._filtre = filtre

    def __iter__(self) -> Self:
        return self

    def __next__(self) -> _Entree:
        return _Entree(next(self._iterateur), self._filtre)

    def __enter__(self) -> Self:
        return self

    def __exit__(self, *args: object) -> None:
        self.close()

    def close(self) -> None:
        fermer = getattr(self._iterateur, "close", None)
        if fermer is not None:
            fermer()


def _remplacer_stat(
    monkeypatch: pytest.MonkeyPatch, filtre: Callable[[str, os.stat_result], object]
) -> None:
    """`filtre(chemin, vrai_resultat)` rend le résultat vu par le programme ou lève."""
    vrai_stat = os.stat
    vrai_lstat = os.lstat
    vrai_scandir = os.scandir

    def appel_par_predicat() -> bool:
        return sys._getframe(2).f_code.co_name in _PREDICATS_D_EXISTENCE

    def stat(chemin: object, *args: object, **kwargs: object) -> object:
        resultat = vrai_stat(chemin, *args, **kwargs)  # type: ignore[arg-type]  # arguments relayés tels quels
        normalise = normaliser(chemin)
        if normalise is None or appel_par_predicat():
            return resultat
        return filtre(normalise, resultat)

    def lstat(chemin: object, *args: object, **kwargs: object) -> object:
        resultat = vrai_lstat(chemin, *args, **kwargs)  # type: ignore[arg-type]  # arguments relayés tels quels
        normalise = normaliser(chemin)
        if normalise is None or appel_par_predicat():
            return resultat
        return filtre(normalise, resultat)

    def scandir(chemin: object = ".") -> object:
        iterateur = vrai_scandir(chemin)  # type: ignore[call-overload]  # argument relayé tel quel
        if isinstance(chemin, int):
            return iterateur
        return _Parcours(
            iterateur, lambda p, r: filtre(os.path.normpath(os.path.abspath(p)), r)
        )

    monkeypatch.setattr(os, "stat", stat)
    monkeypatch.setattr(os, "lstat", lstat)
    monkeypatch.setattr(os, "scandir", scandir)


def refuser_stat(
    monkeypatch: pytest.MonkeyPatch, cible: Path, type_erreur: type[OSError]
) -> None:
    """La lecture de la taille (`stat`) de `cible` lève `type_erreur`, chemin complet dans `filename`."""
    visee = normaliser(cible)

    def filtre(chemin: str, resultat: os.stat_result) -> object:
        if chemin == visee:
            raise erreur_systeme(type_erreur, cible)
        return resultat

    _remplacer_stat(monkeypatch, filtre)


def falsifier_taille(monkeypatch: pytest.MonkeyPatch, cible: Path, taille: int) -> None:
    """`stat` rend `taille` octets pour `cible` (les autres champs sont les vrais)."""
    visee = normaliser(cible)

    def filtre(chemin: str, resultat: os.stat_result) -> object:
        if chemin == visee:
            return _StatFalsifie(resultat, taille)
        return resultat

    _remplacer_stat(monkeypatch, filtre)
