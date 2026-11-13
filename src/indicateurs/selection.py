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


def lire_octets(chemin: Path) -> bytes:
    """Contenu du fichier, lu une seule fois et borné à `TAILLE_FICHIER_MAX` octets."""
    with chemin.open("rb") as flux:
        contenu = flux.read(TAILLE_FICHIER_MAX + 1)
    if len(contenu) > TAILLE_FICHIER_MAX:
        raise ErreurBloquante(
            f"{chemin.name} : taille supérieure au maximum de "
            f"{TAILLE_FICHIER_MAX // 1_000_000} Mo ; fichier non lu."
        )
    return contenu


def date_modification(mtime: float, fichier: str) -> datetime:
    """Date de modification locale ; arrêt si elle n'est pas représentable (au-delà de l'an 9999…)."""
    try:
        return datetime.fromtimestamp(mtime, tz=UTC).astimezone()
    except (OverflowError, OSError, ValueError) as exc:
        raise ErreurBloquante(
            f"{fichier} : date de modification hors de la plage des dates représentables "
            f"({type(exc).__name__}) ; corriger la date du fichier."
        ) from exc


def _candidats(dossier: Path) -> list[tuple[float, Path]]:
    candidats: list[tuple[float, Path]] = []
    for chemin in dossier.iterdir():
        if (
            chemin.suffix.lower() == ".xlsx"
            and not chemin.name.startswith("~$")
            and chemin.is_file()
        ):
            candidats.append((chemin.stat().st_mtime, chemin))
    return candidats


def selectionner_dossier(
    dossier: Path, maintenant: datetime, avertir: Callable[[str], None]
) -> SourceLue:
    """Le `.xlsx` le plus récemment modifié du dossier, avec ses avertissements et son contenu."""
    if not dossier.is_dir():
        raise ErreurBloquante(f"Dossier source absent : {dossier.name} ({dossier}).")
    candidats = _candidats(dossier)
    if not candidats:
        raise ErreurBloquante(
            f"Aucun fichier .xlsx exploitable dans le dossier {dossier.name} ({dossier})."
        )
    # Le plus récent ; à date égale, le nom départage, pour un choix reproductible.
    mtime, retenu = max(candidats, key=lambda c: (c[0], c[1].name))
    voisins = sorted(
        c.name
        for t, c in candidats
        if c != retenu and abs(t - mtime) <= ECART_DATES_PROCHES
    )
    if voisins:
        avertir(
            f"{dossier.name} : {', '.join(voisins)} modifié(s) à {ECART_DATES_PROCHES} secondes ou "
            f"moins de {retenu.name} ; le plus récent, {retenu.name}, est retenu."
        )
    modification = date_modification(mtime, retenu.name)
    if modification > maintenant:
        avertir(
            f"{dossier.name} : la date de modification de {retenu.name} "
            f"({modification:%Y-%m-%d %H:%M}) est postérieure à l'heure d'exécution ; "
            "il reste retenu."
        )
    contenu = lire_octets(retenu)
    return SourceLue(SourceRetenue(retenu, modification, empreinte(contenu)), contenu)


def selectionner(
    racine: Path, maintenant: datetime, avertir: Callable[[str], None]
) -> dict[str, SourceLue]:
    """Fichier retenu et contenu pour chacune des trois sources (clés de `DOSSIERS_SOURCES`)."""
    return {
        cle: selectionner_dossier(racine / dossier, maintenant, avertir)
        for cle, dossier in DOSSIERS_SOURCES.items()
    }
