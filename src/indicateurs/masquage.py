"""Masquage des libellés qui citent un collaborateur (SPEC-0001 section 7, menaces M-3 et M-13).

Décisions d'interprétation (ambiguïtés relevées par le tester, tranchées ici) :
- les **mots** d'un nom sont les suites de caractères de mot (`\\w` : lettres, chiffres, `_`) du nom
  replié : « Dupont, Jeanne » donne `dupont` et `jeanne` ; seuls les mots de trois caractères ou plus
  sont recherchés ;
- un **identifiant** est recherché en entier, jamais par morceaux ;
- la comparaison se fait après repli (casse et accents) du libellé comme des fragments ;
- la correspondance est par **mot entier au sens des lettres** : le fragment ne doit être ni précédé ni
  suivi d'une **lettre** ; un chiffre, `_` ou une ponctuation accolés ne le protègent pas
  (« Suivi_Dupont », « Dupont2 », « 2024Dupont » sont masqués). Le libellé « Suivi des prestataires » ne
  cite pas le mot `prestataire`. Risque résiduel, accepté volontairement pour éviter de masquer des mots
  courants qui contiennent un nom : un nom accolé à d'autres lettres (« Dupontel ») n'est pas détecté ;
  la garantie bloquante reste le scan anti-fuite de la page publique (spec du squelette du site).

`visible` rend affichable sur un terminal un texte issu d'un fichier (caractères de contrôle).
"""

import re
import unicodedata
from collections.abc import Iterable

from indicateurs.regles import replier

MARQUEUR = "[libellé masqué : contient un nom]"
_LONGUEUR_MINIMALE_MOT = 3


class Masqueur:
    """Détecte et masque, dans un libellé, les noms, mots de noms et identifiants de collaborateurs."""

    def __init__(
        self, noms: Iterable[str] = (), identifiants: Iterable[str] = ()
    ) -> None:
        fragments: set[str] = set()
        for nom in noms:
            replie = replier(nom)
            if replie:
                fragments.add(replie)
            fragments.update(
                mot
                for mot in re.findall(r"\w+", replie)
                if len(mot) >= _LONGUEUR_MINIMALE_MOT
            )
        for identifiant in identifiants:
            replie = replier(identifiant)
            if replie:
                fragments.add(replie)
        self._motif: re.Pattern[str] | None = None
        if fragments:
            alternatives = "|".join(
                re.escape(f) for f in sorted(fragments, key=len, reverse=True)
            )
            # `[^\W\d_]` : une lettre (caractère de mot qui n'est ni chiffre ni `_`).
            self._motif = re.compile(rf"(?<![^\W\d_])(?:{alternatives})(?![^\W\d_])")

    def contient_un_nom(self, libelle: str) -> bool:
        return (
            self._motif is not None and self._motif.search(replier(libelle)) is not None
        )

    def masquer(self, libelle: str) -> str:
        """Le libellé, ou le marqueur s'il cite un collaborateur."""
        return MARQUEUR if self.contient_un_nom(libelle) else libelle


def nombre(valeur: float) -> str:
    """Nombre affiché avec un point décimal, au plus six décimales, sans zéros finaux."""
    rendu = f"{valeur:.6f}".rstrip("0").rstrip(".")
    return "0" if rendu in ("-0", "") else rendu


def visible(texte: str) -> str:
    """Le texte, chaque caractère Unicode de catégorie `C*` (contrôle, format, privé, non attribué)
    remplacé par sa forme `\\uXXXX` : un texte issu d'un fichier ne peut ni ajouter de ligne au rapport,
    ni envoyer de séquence d'échappement au terminal, ni inverser le sens d'affichage."""
    return "".join(
        _echappement(c) if unicodedata.category(c).startswith("C") else c for c in texte
    )


def _echappement(caractere: str) -> str:
    point = ord(caractere)
    return f"\\u{point:04x}" if point <= 0xFFFF else f"\\U{point:08x}"
