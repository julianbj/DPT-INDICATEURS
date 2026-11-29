"""Table des bascules de pôle (SPEC-0001 règle 2, « Table des bascules de pôle », menace M-8).

Le libellé d'une règle et les identifiants visés ne sont jamais cités dans un message : une règle se
désigne par son rang et ses pôles.
"""

import hashlib
import re
import tomllib
from dataclasses import dataclass
from pathlib import Path

from indicateurs.modele import ErreurBloquante

_CLES = ("libelle", "pole_depart", "pole_arrivee", "identifiants")
# Chiffres ASCII seulement : `\d` admettrait les chiffres Unicode (« A.５.0.0 »), pôle jamais égal à
# celui d'une donnée, donc règle valide qui ne reclasserait rien.
_POLE = re.compile(r"[A-Za-z]\.[0-9]+\.[0-9]+\.[0-9]+")


@dataclass(frozen=True)
class RegleBascule:
    rang: int
    pole_depart: str
    pole_arrivee: str
    identifiants: frozenset[str]


@dataclass(frozen=True)
class TableBascules:
    """Règles, dans l'ordre du fichier, et empreinte SHA-256 du contenu analysé (menace M-7)."""

    regles: list[RegleBascule]
    sha256: str


def _pole(regle: dict[str, object], champ: str, rang: int) -> str:
    if champ not in regle:
        raise ErreurBloquante(
            f"Table des bascules, règle {rang} : champ « {champ} » manquant."
        )
    pole = regle[champ]
    if not isinstance(pole, str) or not _POLE.fullmatch(pole):
        raise ErreurBloquante(
            f"Table des bascules, règle {rang} : le champ « {champ} » doit être un pôle de forme "
            "X.N.N.N (par exemple A.5.0.0)."
        )
    return pole


def _identifiants(regle: dict[str, object], rang: int) -> frozenset[str]:
    if "identifiants" not in regle:
        raise ErreurBloquante(
            f"Table des bascules, règle {rang} : champ « identifiants » manquant."
        )
    identifiants = regle["identifiants"]
    if not isinstance(identifiants, list) or not identifiants:
        raise ErreurBloquante(
            f"Table des bascules, règle {rang} : le champ « identifiants » doit être une liste "
            "non vide."
        )
    if not all(isinstance(i, str) and i for i in identifiants):
        raise ErreurBloquante(
            f"Table des bascules, règle {rang} : le champ « identifiants » ne doit contenir que "
            "des textes non vides."
        )
    return frozenset(str(i) for i in identifiants)


def _regle(brute: object, rang: int) -> RegleBascule:
    if not isinstance(brute, dict):
        raise ErreurBloquante(
            f"Table des bascules, règle {rang} : une règle doit être une table [[regle]]."
        )
    regle: dict[str, object] = {str(k): v for k, v in brute.items()}
    for cle in regle:
        if cle not in _CLES:
            raise ErreurBloquante(
                f"Table des bascules, règle {rang} : clé inconnue « {cle} » "
                f"(clés admises : {', '.join(_CLES)})."
            )
    if "libelle" in regle and not isinstance(regle["libelle"], str):
        raise ErreurBloquante(
            f"Table des bascules, règle {rang} : le champ « libelle » doit être un texte."
        )
    return RegleBascule(
        rang=rang,
        pole_depart=_pole(regle, "pole_depart", rang),
        pole_arrivee=_pole(regle, "pole_arrivee", rang),
        identifiants=_identifiants(regle, rang),
    )


def lire_bascules(chemin: Path) -> TableBascules:
    """Règles de bascule et empreinte des octets lus (une seule lecture) ; arrêt si la table est absente
    ou mal formée."""
    try:
        contenu = chemin.read_bytes()
    except OSError as exc:
        raise ErreurBloquante(
            f"Table des bascules introuvable ou illisible : {chemin} ({type(exc).__name__})."
        ) from exc
    try:
        document = tomllib.loads(contenu.decode("utf-8"))
    except (UnicodeDecodeError, tomllib.TOMLDecodeError) as exc:
        raise ErreurBloquante(
            f"Table des bascules illisible (TOML invalide) : {chemin}."
        ) from exc
    inconnues = [c for c in document if c != "regle"]
    if inconnues:
        raise ErreurBloquante(
            f"Table des bascules {chemin} : clé inconnue « {inconnues[0]} » (seules des tables "
            "[[regle]] sont admises)."
        )
    regles = document.get("regle", [])
    if not isinstance(regles, list):
        raise ErreurBloquante(
            f"Table des bascules {chemin} : « regle » doit être une liste de tables [[regle]]."
        )
    return TableBascules(
        [_regle(brute, rang) for rang, brute in enumerate(regles, start=1)],
        hashlib.sha256(contenu).hexdigest(),
    )
