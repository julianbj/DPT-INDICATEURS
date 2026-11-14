"""SRV-005 — Contrôler les sources, et SRV-010 — Générer les livrables (commande `python -m indicateurs`,
tâche `mise run generer`).

Rapport sur la sortie standard, avertissements et erreurs sur la sortie d'erreur ; aucun nom ni
identifiant de collaborateur (SPEC-0001, section 7). Code de sortie 0 si tout passe, 1 sinon. Les deux
pages HTML sont écrites dans `<racine>/sortie/`, tout ou rien (SPEC-0003) ; l'option `--sortie` est
réservée aux tests (menace M-26) et absente de la tâche `mise run generer`.
"""

import argparse
import sys
from collections.abc import Sequence
from datetime import datetime
from pathlib import Path
from typing import NoReturn, TextIO

from indicateurs import livrables
from indicateurs.generation import generer
from indicateurs.masquage import nombre, visible
from indicateurs.modele import ErreurBloquante, Rapport

_LIBELLES_SOURCES = {
    "charges": "charges",
    "planif": "planif",
    "budget_obc": "budget OBC",
}


class _ErreurArguments(Exception):
    """Arguments de la ligne de commande invalides (remplace la sortie brutale d'argparse)."""

    def __init__(self, code: int, message: str) -> None:
        super().__init__(message)
        self.code = code


class _Analyseur(argparse.ArgumentParser):
    def exit(self, status: int = 0, message: str | None = None) -> NoReturn:
        raise _ErreurArguments(status, message or "")

    def error(self, message: str) -> NoReturn:
        raise _ErreurArguments(1, f"{self.prog} : {message}")


def _analyseur() -> _Analyseur:
    analyseur = _Analyseur(
        prog="python -m indicateurs",
        # `--sortie` est absente de l'usage : elle est réservée aux tests (M-26).
        usage="%(prog)s [-h] [--racine RACINE] [--bascules BASCULES]",
        description="Contrôle les sources, construit la table de faits et les indicateurs, puis écrit "
        "la page nominative et la page publique dans <racine>/sortie (SPEC-0001 à SPEC-0004).",
    )
    analyseur.add_argument(
        "--racine",
        type=Path,
        default=Path(),
        help="dossier qui contient import_charges/, import_planif/ et import_OBC/ "
        "(défaut : dossier courant)",
    )
    analyseur.add_argument(
        "--bascules",
        type=Path,
        default=None,
        help="table des bascules de pôle (défaut : <racine>/config/bascules_pole.toml)",
    )
    analyseur.add_argument(
        "--sortie",
        type=Path,
        default=None,
        help="réservée aux tests, avec un dossier temporaire : remplace le dossier de sortie "
        "<racine>/sortie ; jamais un partage réseau (menace M-26)",
    )
    return analyseur


def _pluriel(n: int, singulier: str, pluriel: str) -> str:
    return f"{n} {singulier if n in (0, 1) else pluriel}"


def ecrire_rapport(rapport: Rapport, sortie: TextIO) -> None:
    """Rapport d'exécution : comptes, totaux, rangs de règles, pôles et libellés déjà masqués.

    Chaque ligne passe par `visible` : un nom de fichier ou un libellé ne peut pas y ajouter de ligne ni
    de séquence d'échappement.
    """
    lignes: list[str] = ["Rapport de génération", "", "Sources retenues"]
    for cle, source in rapport.sources.items():
        lignes.append(
            f"  {_LIBELLES_SOURCES.get(cle, cle)} : {source.chemin.name}, modifié le "
            f"{source.date_modification:%Y-%m-%d}, SHA-256 {source.sha256}"
        )
    lignes.append(f"  table des bascules : SHA-256 {rapport.sha256_bascules}")
    lignes += [
        "",
        "Lecture du fichier de charges",
        f"  lignes de données lues : {rapport.lignes_lues}",
        f"  lignes vides ignorées : {rapport.lignes_vides}",
        f"  lignes « Générique » exclues : {rapport.lignes_generique} "
        f"(JH interne {nombre(rapport.jh_interne_generique)}, "
        f"JH AT {nombre(rapport.jh_at_generique)})",
        f"  lignes de la table : {rapport.lignes_table}",
        f"  total JH interne : {nombre(rapport.jh_interne_total)}",
        f"  total JH AT : {nombre(rapport.jh_at_total)}",
        f"  période : {rapport.premier_mois or '-'} à {rapport.dernier_mois or '-'}",
        f"  collaborateurs distincts : {rapport.collaborateurs_distincts}",
        "",
        "Bascules de pôle",
    ]
    if not rapport.bascules:
        lignes.append("  aucune règle")
    for compte in rapport.bascules:
        lignes.append(
            f"  règle {compte.rang} ({compte.pole_depart} vers {compte.pole_arrivee}) : "
            f"{_pluriel(compte.lignes_reclassees, 'ligne reclassée', 'lignes reclassées')}"
        )
    lignes += [
        "",
        "Colonnes reconstruites (lignes non vides)",
        f"  classification : {rapport.lignes_avec_classification}",
        f"  socle : {rapport.lignes_avec_socle}",
        f"  code projet : {rapport.lignes_avec_code_projet}",
        f"  étude : {rapport.lignes_avec_etude}",
        "",
        "Parent non classés (par JH décroissant)",
    ]
    if not rapport.parents_non_classes:
        lignes.append("  aucun")
    for parent in rapport.parents_non_classes:
        lignes.append(
            f"  {parent.libelle} : {_pluriel(parent.lignes, 'ligne', 'lignes')}, "
            f"{nombre(parent.jh)} JH"
        )
    lignes += [
        "",
        "Indicateurs indépendants des filtres",
        f"  dernier mois des données : {rapport.dernier_mois or '-'}",
        f"  lignes projet : {rapport.lignes_projet}",
        f"  lignes projet « sans saisie » : {rapport.lignes_sans_saisie}",
        f"  lignes projet « inactif » : {rapport.lignes_inactif}",
        f"  lignes planif « sans aucune saisie » : {rapport.lignes_planif_sans_saisie}",
        f"  feuilles planif non convertibles : {rapport.feuilles_non_convertibles}",
    ]
    sortie.write("\n".join(visible(ligne) for ligne in lignes) + "\n")


def main(
    argv: Sequence[str] | None = None, *, maintenant: datetime | None = None
) -> int:
    """Point d'entrée : 0 si tout passe, 1 à la première erreur bloquante ; jamais de trace Python."""
    sortie, erreur = sys.stdout, sys.stderr
    try:
        arguments = _analyseur().parse_args(argv)
    except _ErreurArguments as exc:
        message = str(exc)
        if message:
            (erreur if exc.code else sortie).write(message.rstrip("\n") + "\n")
        return 0 if exc.code == 0 else 1
    racine: Path = arguments.racine
    bascules: Path = (
        arguments.bascules
        if arguments.bascules is not None
        else racine / "config" / "bascules_pole.toml"
    )
    dossier_sortie: Path = (
        arguments.sortie if arguments.sortie is not None else racine / "sortie"
    )
    instant = maintenant if maintenant is not None else datetime.now().astimezone()

    def avertir(message: str) -> None:
        erreur.write(f"Avertissement : {visible(message)}\n")

    try:
        resultat = generer(racine, bascules, maintenant=instant, avertir=avertir)
        livraison = livrables.generer_livrables(
            resultat, racine, bascules, dossier_sortie, instant, avertir
        )
    except ErreurBloquante as exc:
        erreur.write(f"Erreur : {visible(str(exc))}\n")
        return 1
    except OSError as exc:
        # Accès au disque refusé ou interrompu (droits, fichier verrouillé) : erreur d'environnement,
        # pas un défaut du programme ; message sans trace d'exécution.
        erreur.write(
            f"Erreur : accès impossible à {visible(str(exc.filename or 'un fichier'))} "
            f"({type(exc).__name__}).\n"
        )
        return 1
    ecrire_rapport(resultat.rapport, sortie)
    sortie.write(
        "\n".join(visible(ligne) for ligne in livrables.lignes_rapport(livraison))
        + "\n"
    )
    return 0
