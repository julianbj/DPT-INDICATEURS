"""Écriture tout ou rien de fichiers produits en mémoire, commune à SRV-010 (pages) et SRV-017 (présentation).

Chaque fichier est d'abord écrit dans un fichier temporaire de son dossier ; les renommages ne commencent
qu'une fois tous les temporaires écrits, dans l'ordre reçu. Aucun fichier temporaire ne reste, que
l'écriture réussisse ou échoue. Les messages d'erreur sont rédigés par l'appelant, à partir de
`EchecEcriture`.

`tempfile.mkstemp` et `os.replace` sont appelés par attribut de module (les tests les remplacent).
"""

import os
import tempfile
from collections.abc import Sequence
from pathlib import Path
from typing import Literal


class EchecEcriture(Exception):
    """Échec d'une écriture : phase en cause, erreur du système et nombre de fichiers déjà renommés."""

    def __init__(
        self,
        phase: Literal["ecriture", "remplacement"],
        cause: OSError,
        remplaces: int,
    ) -> None:
        super().__init__(f"{phase} : {type(cause).__name__}")
        self.phase = phase
        self.cause = cause
        self.remplaces = remplaces


def ecrire_tout_ou_rien(fichiers: Sequence[tuple[Path, bytes]], droits: int) -> None:
    """Écrit chaque `(chemin, contenu)` par un temporaire de son dossier renommé ; droits POSIX `droits`.

    Lève `EchecEcriture` (phase `ecriture` si un temporaire n'a pu être écrit, `remplacement` si un
    renommage a échoué, avec le nombre de fichiers déjà renommés) après avoir retiré les temporaires. Les
    temporaires non renommés sont retirés quelle que soit l'exception, interruption comprise (`finally`,
    SPEC-0012 section 8, M-42).
    """
    restants: list[Path] = []
    try:
        try:
            for chemin, contenu in fichiers:
                dossier = chemin.parent
                dossier.mkdir(parents=True, exist_ok=True)
                descripteur, nom = tempfile.mkstemp(
                    dir=dossier, prefix=".ecriture_", suffix=".tmp"
                )
                restants.append(Path(nom))
                with os.fdopen(descripteur, "wb") as flux:
                    flux.write(contenu)
                    if os.name == "posix":
                        os.fchmod(flux.fileno(), droits)
        except OSError as exc:
            raise EchecEcriture("ecriture", exc, 0) from None
        remplaces = 0
        try:
            for temporaire, (chemin, _) in zip(list(restants), fichiers, strict=True):
                os.replace(temporaire, chemin)
                restants.remove(temporaire)
                remplaces += 1
        except OSError as exc:
            raise EchecEcriture("remplacement", exc, remplaces) from None
    finally:
        for temporaire in restants:
            temporaire.unlink(missing_ok=True)
