"""Règles de classement d'une saisie (SPEC-0001, section 4) : fonctions pures, seule implémentation.

Le repli d'un texte : minuscules, accents retirés, espaces de début et de fin retirés, suites d'espaces
réduites à une seule.
"""

import re
import unicodedata
from collections.abc import Sequence

GROUPES_ACTIVITE: Sequence[tuple[str, Sequence[str]]] = (
    ("PIN", ("pin",)),
    ("Activité post projets", ("activites post projets",)),
    ("TRF", ("trf",)),
    ("Veille", ("vrd",)),
    ("Activité MASSENA", ("ama",)),
    ("Activité MEGA", ("ame",)),
    ("AIE", ("aie",)),
    ("Activité RUN", ("activites type run",)),
    ("Activité diverses", ("activites diverses",)),
    ("Rituels internes opérationnels", ("ri-1",)),
    ("Activité de MANAGEMENT", ("ri-2",)),
    ("Rituels internes RH", ("ri-3",)),
    ("Gouvernance du département", ("ri-4", "ri-5")),
)
"""Les 13 groupes reconnus par préfixe du `Parent` replié ; le 14e, « CDV », vient de la règle 8."""

GROUPE_CDV = "CDV"
GROUPE_POST_PROJETS = "Activité post projets"

CATEGORIE_PROJETS = "Projets"
CATEGORIE_TERMINES = "Activités projets terminés"
CATEGORIE_AUTRES = "Autres activités"
CATEGORIES = (CATEGORIE_PROJETS, CATEGORIE_TERMINES, CATEGORIE_AUTRES)

HORS_SOCLE = "Hors Socle"
PRARCH = "PRARCH"

CODES_PROVISOIRES_HORS_FORME: Sequence[str] = ("Pxxx-DAOS-01",)
"""Codes projet provisoires qui n'ont pas la forme `P??-???` (règle 5)."""

_CODE_PROJET = re.compile(r"P[0-9A-Za-z]{2}-[0-9A-Za-z]{3}(?![0-9A-Za-z])")
_CODE_SCIFORMA = re.compile(r"P\d{2}-\d{3}")
_CDV = re.compile(r"(\d+)\s*-")
_ESPACES = re.compile(r"\s+")


def replier(texte: str) -> str:
    """Repli d'un texte pour les comparaisons (SPEC-0001, section 4)."""
    decompose = unicodedata.normalize("NFKD", texte.casefold())
    sans_accents = "".join(c for c in decompose if not unicodedata.combining(c))
    return _ESPACES.sub(" ", sans_accents).strip()


def classification(objet_cout: str) -> str:
    """Règle 3 : `Hors Socle` (forme `P??-???`), sinon `PRARCH` (casse indifférente), sinon vide."""
    if len(objet_cout) == 7 and objet_cout[0] == "P" and objet_cout[3] == "-":
        return HORS_SOCLE
    if PRARCH.casefold() in objet_cout.casefold():
        return PRARCH
    return ""


def est_socle(activite: str) -> bool:
    """Règle 4 : l'activité commence par `8-4`."""
    return activite.startswith("8-4")


def code_projet(activite: str) -> str:
    """Règle 5 : code par lequel commence l'activité, sinon vide.

    Le code doit être suivi d'un caractère non alphanumérique ou de la fin du texte : `P26-1045` n'est pas
    lu comme `P26-104`.
    """
    for code in CODES_PROVISOIRES_HORS_FORME:
        if activite.startswith(code):
            return code
    trouve = _CODE_PROJET.match(activite)
    return trouve.group(0) if trouve else ""


def cle_projet(activite: str) -> str:
    """Règle 6 : le code s'il est un vrai code Sciforma, sinon le code et le premier mot qui le suit."""
    code = code_projet(activite)
    if not code or _CODE_SCIFORMA.fullmatch(code):
        return code
    mots = activite[len(code) :].split()
    return f"{code} {mots[0]}" if mots else code


def etude(activite: str) -> str:
    """Règle 7 : l'activité si elle a la forme `?-3…`, sinon vide."""
    return activite if activite[1:3] == "-3" else ""


def cdv(parent: str) -> int | None:
    """Règle 8 : nombre en tête du `Parent`, suivi d'espaces éventuels et d'un tiret."""
    trouve = _CDV.match(parent)
    return int(trouve.group(1)) if trouve else None


def groupe_activite(
    parent: str, groupes: Sequence[tuple[str, Sequence[str]]] = GROUPES_ACTIVITE
) -> str:
    """Règle 9 : `CDV`, sinon le groupe du plus long préfixe du `Parent` replié, sinon vide."""
    if cdv(parent) is not None:
        return GROUPE_CDV
    replie = replier(parent)
    retenu, longueur = "", -1
    for groupe, prefixes in groupes:
        for prefixe in prefixes:
            prefixe_replie = replier(prefixe)
            if replie.startswith(prefixe_replie) and len(prefixe_replie) > longueur:
                retenu, longueur = groupe, len(prefixe_replie)
    return retenu


def categorie(groupe: str, code: str) -> str:
    """Règle 10 : catégorie exclusive, dans l'ordre de priorité de la spec."""
    if groupe == GROUPE_POST_PROJETS:
        return CATEGORIE_TERMINES
    if code:
        return CATEGORIE_PROJETS
    return CATEGORIE_AUTRES


def est_generique(nom: str) -> bool:
    """Règle 1 : le `Nom` replié contient `generique`."""
    return "generique" in replier(nom)


def est_prestataire(nom: str) -> bool:
    """Règle 11 : le `Nom` replié contient `prestataire`."""
    return "prestataire" in replier(nom)


def poste_obc(classe: str, objet_cout: str) -> str:
    """Règle 12 : `Hors Socle` pour une ligne Hors Socle, sinon l'objet de coût."""
    return HORS_SOCLE if classe == HORS_SOCLE else objet_cout
