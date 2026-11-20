"""Couleurs de la charte lues dans la feuille de style du site (SPEC-0011 section 4, ADR-0007).

Source unique des couleurs : les variables de `style.css` (bloc `:root`, thème clair, première définition de
chaque variable). Aucune seconde palette n'est écrite en Python. Une variable vaut une couleur hexadécimale
littérale `#RRGGBB`, `var(--autre)`, ou `color-mix(in srgb, var(--autre) N%, black)` : cette dernière forme
est recalculée avec la formule d'`affichage.js` (`assombrir` : composante × N / 100, arrondie comme
`Math.round`, bornée à 0..255).
"""

import re
from dataclasses import dataclass
from pathlib import Path

from indicateurs.modele import ErreurBloquante
from indicateurs.presentation_donnees import arrondi_js
from indicateurs.regles import GROUPE_CDV, GROUPES_ACTIVITE

_VARIABLE = re.compile(r"(--[a-z0-9-]+)\s*:\s*([^;]+);")
_HEX = re.compile(r"#([0-9A-Fa-f]{6})")
_VAR = re.compile(r"var\((--[a-z0-9-]+)\)")
_MELANGE_NOIR = re.compile(
    r"color-mix\(in srgb,\s*var\((--[a-z0-9-]+)\)\s+(\d+(?:\.\d+)?)%,\s*black\)"
)

GROUPES_SITE: tuple[str, ...] = (
    GROUPE_CDV,
    *(groupe for groupe, _ in GROUPES_ACTIVITE),
)
"""Les 14 groupes dans l'ordre de la palette du site (`--groupe-1` à `--groupe-14`)."""


@dataclass(frozen=True)
class Charte:
    """Couleurs `RRGGBB` (majuscules, sans `#`) employées par la présentation."""

    bleu_fonce: str
    bleu_moyen: str
    vert_turquoise: str
    bleu_gris: str
    beige_clair: str
    bleu_petrole: str
    jaune: str
    orange: str
    violet: str
    neutre: str
    """Ton neutre du site (« Non classé », prévision)."""
    texte: str
    """Texte courant sur fond clair (cellules des tableaux), `--neutre-texte` du thème clair."""
    texte_secondaire: str
    """Gris des textes neutres (sous-titres, dates, lignes de lecture)."""
    texte_sur_fonce: str
    groupes: dict[str, str]
    """Couleur de chaque groupe d'activité, comme dans le site."""

    def couleur_groupe(self, groupe: str) -> str:
        """Couleur d'un groupe ; ton neutre pour « Non classé » ou un groupe inconnu."""
        return self.groupes.get(groupe, self.neutre)


def _illisible(nom: str) -> ErreurBloquante:
    return ErreurBloquante(
        f"Charte graphique : la variable {nom} de la feuille de style du site est absente ou illisible ; "
        "présentation non générée."
    )


def _resoudre(
    nom: str, variables: dict[str, str], vus: frozenset[str] = frozenset()
) -> str:
    if nom in vus or nom not in variables:
        raise _illisible(nom)
    valeur = variables[nom].strip()
    if trouve := _HEX.fullmatch(valeur):
        return trouve.group(1).upper()
    if trouve := _VAR.fullmatch(valeur):
        return _resoudre(trouve.group(1), variables, vus | {nom})
    if trouve := _MELANGE_NOIR.fullmatch(valeur):
        base = _resoudre(trouve.group(1), variables, vus | {nom})
        proportion = float(trouve.group(2)) / 100
        composantes = (int(base[i : i + 2], 16) for i in (0, 2, 4))
        return "".join(
            f"{max(0, min(255, arrondi_js(c * proportion))):02X}" for c in composantes
        )
    raise _illisible(nom)


def lire_charte(feuille: Path) -> Charte:
    """Couleurs de la charte, lues dans `feuille` (la feuille de style du site) à chaque appel."""
    try:
        texte = feuille.read_text(encoding="utf-8")
    except OSError, UnicodeDecodeError:
        raise ErreurBloquante(
            "Charte graphique : feuille de style du site illisible ; présentation non générée."
        ) from None
    variables: dict[str, str] = {}
    for nom, valeur in _VARIABLE.findall(texte):
        variables.setdefault(nom, valeur)

    def c(nom: str) -> str:
        return _resoudre(nom, variables)

    return Charte(
        bleu_fonce=c("--bleu-fonce"),
        bleu_moyen=c("--bleu-moyen"),
        vert_turquoise=c("--vert-turquoise"),
        bleu_gris=c("--bleu-gris"),
        beige_clair=c("--beige-clair"),
        bleu_petrole=c("--bleu-petrole"),
        jaune=c("--jaune"),
        orange=c("--orange"),
        violet=c("--violet"),
        neutre=c("--neutre-non-classe"),
        texte=c("--neutre-texte"),
        texte_secondaire=c("--neutre-texte-secondaire"),
        texte_sur_fonce=c("--texte-sur-fonce"),
        groupes={
            groupe: c(f"--groupe-{rang}")
            for rang, groupe in enumerate(GROUPES_SITE, start=1)
        },
    )
