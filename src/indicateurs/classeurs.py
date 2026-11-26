"""Contrôle des classeurs avant lecture et accès aux cellules (SPEC-0001 section 2, menaces M-4 à M-6).

Aucun classeur n'est modifié : openpyxl l'ouvre en lecture seule de fait (aucun enregistrement).
"""

import io
import warnings
import zipfile
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import date, datetime, time

from openpyxl import load_workbook
from openpyxl.cell.cell import Cell, MergedCell
from openpyxl.workbook.workbook import Workbook
from openpyxl.worksheet.worksheet import Worksheet

from indicateurs.modele import ErreurBloquante

TAILLE_DECOMPRESSEE_MAX = 200_000_000
"""200 Mo (10⁶ octets), seuil décidé par l'utilisateur (menace M-4)."""
TAUX_COMPRESSION_MAX = 100
CELLULES_MAX = 10_000_000
"""Borne de `max_row × max_column` d'une feuille avant son parcours (menace M-4) : en mode de lecture
complet, openpyxl crée une cellule pour chaque position parcourue, même vide ; une seule cellule placée en
`XFD1048576` en ferait parcourir 1,7·10¹⁰."""

type Brut = str | int | float | bool | datetime | date | time | None
"""Valeur d'une cellule telle que lue, avant conversion."""


class ClasseurRefuse(ErreurBloquante):
    """Refus d'un classeur émis avant que les noms des collaborateurs soient connus (archive, format,
    dimensions, formules, onglet `Sciforma` ou colonne `ID` / `Nom` manquants).

    Message **neutre** (SPEC-0001, section 7) : le motif seul, sans nom de fichier, d'onglet ni d'en-tête
    réel ; l'appelant le préfixe du rôle de la source par `au_nom_de`.
    """


def au_nom_de(role: str, refus: ClasseurRefuse) -> ErreurBloquante:
    """Le refus, préfixé du rôle de la source (« fichier de charges », « fichier planif »…)."""
    return ErreurBloquante(f"{role} : {refus}")


def _mo(octets: int) -> str:
    return f"{octets / 1_000_000:.1f} Mo"


def _milliers(entier: int) -> str:
    return f"{entier:,}".replace(",", " ")


def controler_archive(contenu: bytes, fichier: str) -> None:
    """Examine l'archive sans la décompresser : taille décompressée totale et taux de compression.

    `contenu` est exactement ce qui sera ensuite ouvert par `ouvrir` (une seule lecture du fichier,
    menaces M-4 et M-7). Lève ClasseurRefuse si ce n'est pas une archive lisible ou si un seuil est
    dépassé. `fichier` est le nom du fichier retenu : il n'est jamais cité, le message étant neutre
    (SPEC-0001 CA-50, CA-51) ; il reste dans la signature pour les doubles de test qui reconnaissent la
    source examinée (test_robustesse_lecture, M-7).
    """
    try:
        with zipfile.ZipFile(io.BytesIO(contenu)) as archive:
            membres = archive.infolist()
    except (zipfile.BadZipFile, OSError, EOFError, ValueError) as exc:
        raise ClasseurRefuse(
            f"le fichier n'est pas un classeur xlsx valide ({type(exc).__name__}) ; fichier non lu."
        ) from exc
    decompressee = sum(m.file_size for m in membres)
    compressee = sum(m.compress_size for m in membres)
    if decompressee > TAILLE_DECOMPRESSEE_MAX:
        raise ClasseurRefuse(
            f"taille décompressée {_mo(decompressee)}, au-delà du maximum de "
            f"{_mo(TAILLE_DECOMPRESSEE_MAX)} ; classeur non lu."
        )
    if decompressee > TAUX_COMPRESSION_MAX * max(compressee, 1):
        raise ClasseurRefuse(
            f"taille décompressée {_mo(decompressee)} pour {_mo(compressee)} "
            f"compressés, taux de compression supérieur à {TAUX_COMPRESSION_MAX} ; classeur non lu."
        )


def ouvrir(contenu: bytes) -> Workbook:
    """Ouvre un classeur déjà contrôlé par `controler_archive` ; formules conservées (data_only=False).

    Toute exception levée par zipfile ou openpyxl pendant l'ouverture (archive tronquée, membre chiffré,
    méthode de compression non gérée, XML invalide, référence de cellule invalide…) devient une
    ClasseurRefuse qui cite le type d'exception, jamais le fichier ni une valeur de cellule (menace M-5).
    La liste des exceptions possibles n'est pas fermée : elle dépend des versions de zipfile, lzma et
    openpyxl, d'où la capture large, toujours relancée.
    """
    try:
        # Les avertissements d'openpyxl (styles, extensions non gérées) ne portent pas sur les données ;
        # ils ne doivent pas encombrer la sortie d'erreur de la commande. Les autres restent visibles.
        with warnings.catch_warnings():
            warnings.filterwarnings("ignore", category=UserWarning, module="openpyxl")
            return load_workbook(io.BytesIO(contenu), data_only=False)
    except Exception as exc:
        raise ClasseurRefuse(
            f"le fichier n'est pas un classeur xlsx valide ({type(exc).__name__}) ; fichier non lu."
        ) from exc


def feuille(classeur: Workbook, nom: str) -> Worksheet | None:
    """L'onglet de ce nom s'il existe et contient des cellules, sinon None."""
    if nom not in classeur.sheetnames:
        return None
    onglet = classeur[nom]
    return onglet if isinstance(onglet, Worksheet) else None


type LigneCellules = Sequence[Cell | MergedCell]


def valeur(cellule: Cell | MergedCell) -> Brut:
    brute = cellule.value
    if brute is None or isinstance(
        brute, str | int | float | bool | datetime | date | time
    ):
        return brute
    return str(brute)


def est_formule(cellule: Cell | MergedCell) -> bool:
    return cellule.data_type == "f"


def est_blanc(brute: Brut) -> bool:
    return brute is None or (isinstance(brute, str) and not brute.strip())


def texte(brute: Brut) -> str:
    """Valeur texte nettoyée de ses espaces de début et de fin ; vide pour une cellule vide."""
    if brute is None:
        return ""
    if isinstance(brute, bool):
        return str(brute)
    if isinstance(brute, float) and brute.is_integer():
        return str(int(brute))
    return str(brute).strip()


def brut_affiche(brute: Brut) -> str:
    """Valeur brute telle que citée dans un message."""
    if brute is None:
        return "(vide)"
    return str(brute)


@dataclass(frozen=True)
class EnTete:
    """Position des colonnes lues, par nom d'en-tête (ligne 1, espaces de début et de fin retirés)."""

    positions: Mapping[str, int]
    presentes: list[str]


def controler_dimensions(onglet: Worksheet) -> None:
    """Arrêt avant tout parcours si la feuille couvre plus de `CELLULES_MAX` positions (menace M-4)."""
    positions = onglet.max_row * onglet.max_column
    if positions > CELLULES_MAX:
        raise ClasseurRefuse(
            f"la feuille lue couvre {onglet.max_row} lignes sur {onglet.max_column} colonnes, "
            f"soit plus de la borne de {_milliers(CELLULES_MAX)} cellules ; classeur non lu."
        )


def ligne_en_tete(onglet: Worksheet) -> LigneCellules:
    """Ligne 1 de l'onglet, après contrôle de ses dimensions."""
    controler_dimensions(onglet)
    return tuple(next(onglet.iter_rows(min_row=1, max_row=1), ()))


def lignes_donnees(onglet: Worksheet, en_tete: EnTete) -> list[LigneCellules]:
    """Lignes de données (de la ligne 2 à la dernière ligne portant une cellule), limitées à la dernière
    colonne lue : les colonnes non lues ne sont jamais parcourues.

    Mode de lecture complet (pas `read_only`) : la dimension déclarée par le fichier est ignorée, ce qui
    lit toutes les lignes réellement remplies (défaut connu des exports Sciforma). `ligne_en_tete` a déjà
    borné les dimensions de la feuille.
    """
    derniere = max(en_tete.positions.values(), default=0) + 1
    return [tuple(ligne) for ligne in onglet.iter_rows(min_row=2, max_col=derniere)]


def lire_en_tete(
    ligne: LigneCellules, attendues: Sequence[str]
) -> tuple[EnTete, list[str]]:
    """Positions des colonnes attendues et liste des colonnes manquantes."""
    presentes: list[str] = []
    positions: dict[str, int] = {}
    for i, cellule in enumerate(ligne):
        nom = texte(valeur(cellule))
        if not nom:
            continue
        presentes.append(nom)
        if nom in attendues:
            if nom in positions:
                # `nom` est une colonne attendue : le citer ne révèle aucun en-tête réel.
                raise ClasseurRefuse(
                    f"la colonne « {nom} » figure plusieurs fois dans l'en-tête."
                )
            positions[nom] = i
    manquantes = [c for c in attendues if c not in positions]
    return EnTete(positions, presentes), manquantes


def cellule(ligne: LigneCellules, position: int) -> Cell | MergedCell | None:
    return ligne[position] if position < len(ligne) else None


def controler_formules(ligne: LigneCellules, numero: int, en_tete: EnTete) -> None:
    """Arrêt si une colonne lue de la ligne contient une formule (menaces M-6, M-12) ; la colonne est
    citée sous son nom attendu."""
    for colonne, position in en_tete.positions.items():
        c = cellule(ligne, position)
        if c is not None and est_formule(c):
            raise ClasseurRefuse(
                f"ligne {numero}, colonne « {colonne} » : la cellule contient une "
                "formule ; seules des valeurs sont acceptées."
            )


def valeurs(ligne: LigneCellules, en_tete: EnTete) -> dict[str, Brut]:
    """Valeurs des seules colonnes lues de la ligne."""
    resultat: dict[str, Brut] = {}
    for colonne, position in en_tete.positions.items():
        c = cellule(ligne, position)
        resultat[colonne] = None if c is None else valeur(c)
    return resultat
