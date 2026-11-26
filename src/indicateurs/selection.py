"""SRV-001 — Sélectionner les fichiers sources (SPEC-0001, section 1)."""

import hashlib
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

from indicateurs.classeurs import TAILLE_DECOMPRESSEE_MAX
from indicateurs.modele import ErreurBloquante, SourceRetenue

DOSSIERS_SOURCES: dict[str, str] = {
    "charges": "import_charges",
    "planif": "import_planif",
    "budget_obc": "import_OBC",
}
"""Clé de la source → dossier, à la racine des sources."""

ROLES: dict[str, str] = {
    "charges": "fichier de charges",
    "planif": "fichier planif",
    "budget_obc": "fichier budget",
}
"""Clé de la source → rôle, seule désignation des messages neutres (SPEC-0001 section 7, CA-68) : un
message émis avant que les noms des collaborateurs soient connus ne cite jamais le nom réel d'un fichier."""

ECART_DATES_PROCHES = 300
"""Secondes : deux exports aussi proches dans un même dossier sont signalés."""

TAILLE_FICHIER_MAX = TAILLE_DECOMPRESSEE_MAX
"""Taille maximale d'un fichier lu en mémoire (menace M-4) : une archive qui respecte le seuil de taille
décompressée ne le dépasse pas compressée ; au-delà, le fichier n'est pas chargé."""


@dataclass(frozen=True)
class SourceLue:
    """Fichier retenu et ses octets, lus une seule fois : l'empreinte, le contrôle d'archive et la lecture
    du classeur portent sur ce même contenu (menaces M-4 et M-7)."""

    retenue: SourceRetenue
    contenu: bytes


def empreinte(contenu: bytes) -> str:
    """SHA-256 du contenu, en hexadécimal minuscule."""
    return hashlib.sha256(contenu).hexdigest()


def lire_octets(chemin: Path, role: str) -> bytes:
    """Contenu du fichier, lu une seule fois et borné à `TAILLE_FICHIER_MAX` octets.

    La taille est contrôlée avant toute lecture (SPEC-0001 CA-63) : un fichier trop gros n'est jamais
    chargé. La lecture reste bornée, au cas où le fichier grossirait entre le contrôle et la lecture.
    Message neutre : la source est nommée par son rôle (CA-68).
    """
    trop_gros = ErreurBloquante(
        f"{role} : taille supérieure au maximum de "
        f"{TAILLE_FICHIER_MAX // 1_000_000} Mo ; fichier non lu."
    )
    try:
        if chemin.stat().st_size > TAILLE_FICHIER_MAX:
            raise trop_gros
        with chemin.open("rb") as flux:
            contenu = flux.read(TAILLE_FICHIER_MAX + 1)
    except OSError as exc:
        # SPEC-0001 CA-69 (M-3) : ni le texte de l'OSError, ni son `filename`, ni son type.
        raise ErreurBloquante(
            f"{role} : accès impossible au fichier retenu ; vérifier qu'il n'est pas "
            "ouvert dans un autre programme (Excel) ou déplacé."
        ) from exc
    if len(contenu) > TAILLE_FICHIER_MAX:
        raise trop_gros
    return contenu


def date_modification(mtime: float, role: str) -> datetime:
    """Date de modification locale ; arrêt si elle n'est pas représentable (au-delà de l'an 9999…)."""
    try:
        return datetime.fromtimestamp(mtime, tz=UTC).astimezone()
    except (OverflowError, OSError, ValueError) as exc:
        raise ErreurBloquante(
            f"{role} : date de modification hors de la plage des dates représentables "
            f"({type(exc).__name__}) ; corriger la date du fichier."
        ) from exc


def _candidats(dossier: Path, role: str) -> list[tuple[float, Path]]:
    candidats: list[tuple[float, Path]] = []
    for chemin in dossier.iterdir():
        if (
            chemin.suffix.lower() == ".xlsx"
            and not chemin.name.startswith("~$")
            and chemin.is_file()
        ):
            try:
                mtime = chemin.stat().st_mtime
            except OSError as exc:
                # SPEC-0001 CA-69 (M-3) : ni le nom du fichier examiné, ni le texte ou le type de l'OSError.
                raise ErreurBloquante(
                    f"{role} : accès impossible à un fichier du dossier ; vérifier qu'aucun "
                    "n'est ouvert dans un autre programme (Excel)."
                ) from exc
            candidats.append((mtime, chemin))
    return candidats


def selectionner_dossier(
    dossier: Path, role: str, maintenant: datetime, avertir: Callable[[str], None]
) -> SourceLue:
    """Le `.xlsx` le plus récemment modifié du dossier, avec ses avertissements et son contenu.

    Les avertissements et erreurs nomment la source par son `role`, jamais par un nom de fichier
    (SPEC-0001 CA-5, CA-54, CA-63, CA-68) ; le dossier, dont le nom est fixé par l'outil, reste cité.
    """
    if not dossier.is_dir():
        raise ErreurBloquante(f"Dossier source absent : {dossier.name} ({dossier}).")
    candidats = _candidats(dossier, role)
    if not candidats:
        raise ErreurBloquante(
            f"Aucun fichier .xlsx exploitable dans le dossier {dossier.name} ({dossier})."
        )
    # Le plus récent ; à date égale, le nom départage, pour un choix reproductible.
    mtime, retenu = max(candidats, key=lambda c: (c[0], c[1].name))
    voisins = sum(
        1 for t, c in candidats if c != retenu and abs(t - mtime) <= ECART_DATES_PROCHES
    )
    if voisins:
        avertir(
            f"{role} : {voisins} autre(s) fichier(s) .xlsx du dossier {dossier.name} modifié(s) à "
            f"{ECART_DATES_PROCHES} secondes ou moins du fichier retenu ; le plus récent reste "
            "retenu."
        )
    modification = date_modification(mtime, role)
    if modification > maintenant:
        avertir(
            f"{role} : la date de modification du fichier retenu "
            f"({modification:%Y-%m-%d %H:%M}) est postérieure à l'heure d'exécution ; "
            "il reste retenu."
        )
    contenu = lire_octets(retenu, role)
    return SourceLue(SourceRetenue(retenu, modification, empreinte(contenu)), contenu)


def selectionner(
    racine: Path, maintenant: datetime, avertir: Callable[[str], None]
) -> dict[str, SourceLue]:
    """Fichier retenu et contenu pour chacune des trois sources (clés de `DOSSIERS_SOURCES`)."""
    return {
        cle: selectionner_dossier(racine / dossier, ROLES[cle], maintenant, avertir)
        for cle, dossier in DOSSIERS_SOURCES.items()
    }
