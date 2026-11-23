"""SRV-009 — Contrôler la page publique : scan anti-fuite (SPEC-0003 section 7, menaces M-17, M-23, M-24).

Termes recherchés, tirés de la table nominative : chaque nom complet, chaque mot de trois lettres ou plus
de chaque nom (suite de lettres), chaque identifiant et le trigramme de chaque identifiant de prestataire
(partie avant `_at_`, trois caractères ou plus).

Le texte examiné est le texte final de la page, découpé en zones :
- **gabarit** : le HTML hors des balises `<script>` et du bloc `<style>` (titre, texte statique), entités
  décodées ;
- **données** : chaque chaîne du bloc JSON, décodée (clés comprises), avec sa zone (dictionnaire et rang,
  métadonnées, indicateurs…) ;
- **zones exclues de la recherche par mot et par trigramme** (ADR-0006, liste limitative) : chaque script
  exécutable intégré (bibliothèques vendorisées, dont l'empreinte est contrôlée ; code du site, couvert par
  la revue de diff et sans empreinte de référence), le bloc `<style>`, le contenu de la politique de
  sécurité de contenu **s'il respecte le format produit par l'outil** (directives connues, mots-clés
  attendus, empreintes `'sha256-<base64>'`) et les empreintes SHA-256 des métadonnées (64 caractères
  hexadécimaux sous une clé `sha256`). Seuls les noms complets et les identifiants y sont cherchés : la
  recherche par mot ou par trigramme dans du code, un code couleur ou une empreinte ne produit que des faux
  positifs. Une politique hors format reçoit la recherche complète.

Avant le repli (SPEC-0001, section 4) et la comparaison, les caractères Unicode de catégorie `Cf` sont
retirés, du texte comme des termes. La comparaison est par mot entier, la frontière portant sur les lettres
seulement (comme `masquage.py`).

Un message d'arrêt donne le type de correspondance et la zone, jamais le terme trouvé ; aucune entrée de la
liste d'exceptions n'est jamais citée.

Les mêmes zones et la même comparaison servent à la présentation du mois (SRV-016) et aux exports individuels
(SRV-019, SPEC-0012 section 7) : partie publique d'un bloc (`zones_bloc`) avec les termes de toute la table, puis
chaque page avec les termes des autres collaborateurs et l'identifiant du titulaire (`termes_individuels`).
"""

import hashlib
import html
import json
import re
import tomllib
import unicodedata
from collections.abc import Callable, Iterable, Iterator, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import NoReturn

from indicateurs.modele import ErreurBloquante, LigneFaits
from indicateurs.regles import replier

CLE_EXCEPTIONS = "mots_exceptes"
"""Unique clé du fichier d'exceptions, celle de `config/exceptions_antifuite.exemple.toml`."""

NOM_COMPLET = "nom complet"
MOT_DE_NOM = "mot d'un nom"
IDENTIFIANT = "identifiant"
TRIGRAMME = "trigramme"

_LONGUEUR_MINIMALE = 3
_LETTRES = re.compile(r"[^\W\d_]+")
_MOT_SEUL = re.compile(r"[^\W\d_]{3,}")
_HEX_64 = re.compile(r"[0-9a-f]{64}")

_SCRIPT = re.compile(r"<script\b([^>]*)>(.*?)</script\s*>", re.DOTALL | re.IGNORECASE)
_JSON = re.compile(r"\btype\s*=\s*[\"']application/json[\"']", re.IGNORECASE)
_CSP = re.compile(
    r"(<meta\b[^>]*http-equiv=[\"']Content-Security-Policy[\"'][^>]*\bcontent=\")([^\"]*)(\")",
    re.IGNORECASE,
)
_STYLE = re.compile(r"(<style\b[^>]*>)(.*?)(</style\s*>)", re.DOTALL | re.IGNORECASE)
_DIRECTIVES_CSP = frozenset(
    {"default-src", "script-src", "style-src", "img-src", "base-uri", "form-action"}
)
_SOURCES_CSP = frozenset({"'none'", "'unsafe-inline'", "data:"})
_EMPREINTE_CSP = re.compile(r"'sha256-[A-Za-z0-9+/]{43}='")


def sans_format(texte: str) -> str:
    """Le texte sans ses caractères de catégorie Unicode `Cf` (U+200B, U+00AD, marques de direction…)."""
    return "".join(c for c in texte if unicodedata.category(c) != "Cf")


def plier(texte: str) -> str:
    """Forme comparée par le scan : caractères `Cf` retirés, puis repli de SPEC-0001."""
    return replier(sans_format(texte))


# --- Liste d'exceptions -----------------------------------------------------------------------------


@dataclass(frozen=True)
class ListeExceptions:
    """Mots de nom à ne pas considérer comme une fuite ; `sha256` vaut None si le fichier est absent."""

    mots: frozenset[str]
    nombre_entrees: int
    sha256: str | None


def lire_exceptions(chemin: Path) -> ListeExceptions:
    """Liste d'exceptions validée (M-24) ; fichier absent : liste vide.

    Aucun message ne cite une entrée ni le nom d'une clé inconnue (une clé peut être un mot de nom).
    """
    try:
        contenu = chemin.read_bytes()
    except FileNotFoundError:
        return ListeExceptions(frozenset(), 0, None)
    fichier = "liste d'exceptions du scan (config/exceptions_antifuite.toml)"
    try:
        donnees = tomllib.loads(contenu.decode("utf-8"))
    except UnicodeDecodeError, tomllib.TOMLDecodeError:
        raise ErreurBloquante(
            f"{fichier} : fichier illisible (TOML en UTF-8 attendu) ; aucune page n'est écrite."
        ) from None
    if set(donnees) - {CLE_EXCEPTIONS}:
        raise ErreurBloquante(
            f"{fichier} : clé inconnue ; seule la clé de l'exemple versionné est admise. "
            "Aucune page n'est écrite."
        )
    entrees = donnees.get(CLE_EXCEPTIONS)
    if not isinstance(entrees, list):
        raise ErreurBloquante(
            f"{fichier} : la clé de l'exemple versionné, liste de mots, est absente ou n'est pas une liste. "
            "Aucune page n'est écrite."
        )
    mots: set[str] = set()
    for rang, entree in enumerate(entrees, start=1):
        if not isinstance(entree, str):
            raise ErreurBloquante(
                f"{fichier} : l'entrée {rang} n'est pas une chaîne. Aucune page n'est écrite."
            )
        mot = plier(entree)
        if not _MOT_SEUL.fullmatch(mot):
            raise ErreurBloquante(
                f"{fichier} : l'entrée {rang} doit être un seul mot fait uniquement de lettres, "
                f"au nombre de {_LONGUEUR_MINIMALE} au moins. Aucune page n'est écrite."
            )
        mots.add(mot)
    return ListeExceptions(
        frozenset(mots), len(entrees), hashlib.sha256(contenu).hexdigest()
    )


# --- Termes recherchés ------------------------------------------------------------------------------


def _motif(termes: Iterable[str]) -> re.Pattern[str] | None:
    tries = sorted(set(termes), key=lambda t: (-len(t), t))
    if not tries:
        return None
    alternatives = "|".join(re.escape(t) for t in tries)
    # `[^\W\d_]` : une lettre. Frontière sur les lettres seulement (SPEC-0003 section 7).
    return re.compile(rf"(?<![^\W\d_])(?:{alternatives})(?![^\W\d_])")


@dataclass(frozen=True)
class Termes:
    """Motifs de recherche, par type de correspondance, tous sous forme pliée."""

    noms: re.Pattern[str] | None
    identifiants: re.Pattern[str] | None
    trigrammes: re.Pattern[str] | None
    mots: re.Pattern[str] | None


@dataclass(frozen=True)
class _Releve:
    """Termes pliés tirés de lignes de la table, avant compilation."""

    noms: frozenset[str]
    mots: frozenset[str]
    identifiants: frozenset[str]
    trigrammes: frozenset[str]


def _relever(table: Sequence[LigneFaits]) -> _Releve:
    noms: set[str] = set()
    mots: set[str] = set()
    identifiants: set[str] = set()
    trigrammes: set[str] = set()
    for nom in {ligne.nom for ligne in table}:
        plie = plier(nom)
        if plie:
            noms.add(plie)
        mots.update(m for m in _LETTRES.findall(plie) if len(m) >= _LONGUEUR_MINIMALE)
    for identifiant in {ligne.id_collaborateur for ligne in table}:
        plie = plier(identifiant)
        if plie:
            identifiants.add(plie)
        prefixe, separateur, _ = plie.partition("_at_")
        if separateur and len(prefixe) >= _LONGUEUR_MINIMALE:
            trigrammes.add(prefixe)
    return _Releve(
        frozenset(noms), frozenset(mots), frozenset(identifiants), frozenset(trigrammes)
    )


def _compiler(releve: _Releve) -> Termes:
    # Un mot qui est aussi un trigramme est classé trigramme : il n'est pas exceptable.
    return Termes(
        _motif(releve.noms),
        _motif(releve.identifiants),
        _motif(releve.trigrammes),
        _motif(releve.mots - releve.trigrammes),
    )


def termes(table: Sequence[LigneFaits]) -> Termes:
    return _compiler(_relever(table))


def termes_individuels(table: Sequence[LigneFaits], titulaire: str) -> Termes:
    """Termes du scan d'une page individuelle (SRV-019, SPEC-0012 section 7, décision n° 21).

    Ceux de tous les collaborateurs autres que le titulaire `titulaire` (identifiant), prestataires compris,
    plus l'identifiant du titulaire ; les termes égaux au nom complet ou à un mot du nom du titulaire ne sont
    pas cherchés.
    """
    autres = _relever([lg for lg in table if lg.id_collaborateur != titulaire])
    propres = _relever([lg for lg in table if lg.id_collaborateur == titulaire])
    exclus = propres.noms | propres.mots
    return _compiler(
        _Releve(
            autres.noms - exclus,
            autres.mots - exclus,
            autres.identifiants | propres.identifiants,
            autres.trigrammes - exclus,
        )
    )


# --- Zones de la page -------------------------------------------------------------------------------


@dataclass(frozen=True)
class Zone:
    nom: str
    texte: str
    code: bool
    """Code ou valeur de format contrôlé : seuls les noms complets et les identifiants y sont cherchés."""


def _chaines(valeur: object, chemin: str) -> Iterator[tuple[str, str]]:
    """(chemin, chaîne) de chaque chaîne d'une valeur JSON décodée, clés comprises."""
    if isinstance(valeur, str):
        yield chemin, valeur
    elif isinstance(valeur, dict):
        for cle, sous_valeur in valeur.items():
            yield chemin, str(cle)
            yield from _chaines(sous_valeur, f"{chemin}.{cle}")
    elif isinstance(valeur, list):
        for rang, sous_valeur in enumerate(valeur, start=1):
            yield from _chaines(sous_valeur, f"{chemin}[{rang}]")


def _zones_donnees(bloc: object) -> Iterator[Zone]:
    if not isinstance(bloc, dict):
        raise ErreurBloquante("Scan anti-fuite : bloc de données illisible.")
    for cle, valeur in bloc.items():
        yield Zone("clés du bloc de données", str(cle), code=False)
        if cle == "table" and isinstance(valeur, dict):
            for sous_cle, sous_valeur in valeur.items():
                yield Zone("table", str(sous_cle), code=False)
                if sous_cle == "dictionnaires" and isinstance(sous_valeur, dict):
                    for colonne, entrees in sous_valeur.items():
                        yield Zone("table, noms de colonnes", str(colonne), code=False)
                        for chemin, texte in _chaines(entrees, ""):
                            yield Zone(
                                f"dictionnaire « {colonne} », entrée {chemin.strip('[]')}",
                                texte,
                                code=False,
                            )
                else:
                    for chemin, texte in _chaines(sous_valeur, sous_cle):
                        yield Zone(f"table, {chemin}", texte, code=False)
        elif cle == "meta":
            for chemin, texte in _chaines(valeur, "meta"):
                controle = chemin.endswith(".sha256") and _HEX_64.fullmatch(texte)
                yield Zone(f"métadonnées ({chemin})", texte, code=bool(controle))
        else:
            for chemin, texte in _chaines(valeur, str(cle)):
                yield Zone(f"{cle} ({chemin})", texte, code=False)


def zones_bloc(bloc: object) -> Iterator[Zone]:
    """Zones d'un bloc de données décodé, nommées comme dans `zones` (partie publique d'un bloc individuel)."""
    return _zones_donnees(bloc)


def politique_au_format(politique: str) -> bool:
    """Vrai si la politique de sécurité de contenu n'a que des directives et des sources produites par l'outil.

    Directives de SPEC-0003 section 6, sources `'none'`, `'unsafe-inline'`, `data:` et empreintes
    `'sha256-…'` de 44 caractères base64 (ADR-0006).
    """
    for directive in politique.split(";"):
        jetons = directive.split()
        if not jetons:
            continue
        if jetons[0] not in _DIRECTIVES_CSP:
            return False
        for source in jetons[1:]:
            if source not in _SOURCES_CSP and not _EMPREINTE_CSP.fullmatch(source):
                return False
    return True


def zones(page: str, noms_scripts: Sequence[str]) -> Iterator[Zone]:
    """Zones du texte final de la page ; `noms_scripts` nomme les scripts exécutables, dans l'ordre."""
    rang_script = 0
    for attributs, contenu in _SCRIPT.findall(page):
        if _JSON.search(attributs):
            try:
                bloc = json.loads(contenu)
            except json.JSONDecodeError:
                raise ErreurBloquante(
                    "Scan anti-fuite : bloc de données illisible."
                ) from None
            yield from _zones_donnees(bloc)
        else:
            nom = (
                noms_scripts[rang_script]
                if rang_script < len(noms_scripts)
                else f"script {rang_script + 1}"
            )
            rang_script += 1
            yield Zone(f"code intégré ({nom})", contenu, code=True)
    reste = _SCRIPT.sub("<script></script>", page)
    for politique in _CSP.findall(reste):
        yield Zone(
            "politique de sécurité de contenu",
            politique[1],
            code=politique_au_format(politique[1]),
        )
    reste = _CSP.sub(r"\1\3", reste)
    for style in _STYLE.findall(reste):
        yield Zone("feuille de style (bloc <style>)", style[1], code=True)
    reste = _STYLE.sub(r"\1\3", reste)
    yield Zone("gabarit", html.unescape(reste), code=False)


# --- Scan -------------------------------------------------------------------------------------------


def scanner(
    page: str,
    noms_scripts: Sequence[str],
    table: Sequence[LigneFaits],
    exceptions: ListeExceptions,
) -> int:
    """Scan de la page publique ; rend le nombre de correspondances neutralisées par la liste d'exceptions.

    Ce nombre compte les couples distincts (mot excepté, texte décodé et plié), et non chaque occurrence :
    un même libellé présent dans plusieurs dictionnaires ou zones du bloc public (par exemple `activite` et
    `libelle_activite`, SPEC-0005 section 8) ne compte qu'une fois par mot excepté ; deux mots exceptés
    dans un même texte comptent deux (SPEC-0003 section 7, CA-52, CA-81, M-24). Ce comptage ne sert qu'à
    la trace du rapport : la décision de bloquer n'en dépend pas.

    Lève ErreurBloquante à la première correspondance, avec son type et sa zone, sans le terme trouvé.
    """
    return scanner_zones(zones(page, noms_scripts), table, exceptions, _arreter)


def scanner_zones(
    a_examiner: Iterable[Zone],
    table: Sequence[LigneFaits],
    exceptions: ListeExceptions,
    arreter: Callable[[str, str], NoReturn],
    *,
    motifs: Termes | None = None,
    cumul: set[tuple[str, str]] | None = None,
) -> int:
    """Scan de zones déjà découpées (page publique, présentation du mois, pages individuelles : SRV-009,
    SRV-016, SRV-019).

    Même repli, même comparaison par mot entier et même liste d'exceptions quel que soit le livrable ;
    `arreter(type de correspondance, zone)` lève l'erreur propre au livrable. Termes : ceux de toute la table,
    ou `motifs` s'ils sont donnés (page individuelle). Rend le nombre de correspondances neutralisées, compté
    comme dans `scanner` ; les couples neutralisés sont aussi ajoutés à `cumul`, s'il est donné, pour un
    compte sur plusieurs fichiers.
    """
    if motifs is None:
        motifs = termes(table)
    neutralises: set[tuple[str, str]] = set()
    for zone in a_examiner:
        texte = plier(zone.texte)
        recherches: list[tuple[str, re.Pattern[str] | None]] = [
            (NOM_COMPLET, motifs.noms),
            (IDENTIFIANT, motifs.identifiants),
        ]
        if not zone.code:
            recherches.append((TRIGRAMME, motifs.trigrammes))
        for type_correspondance, motif in recherches:
            if motif is not None and motif.search(texte):
                arreter(type_correspondance, zone.nom)
        if zone.code or motifs.mots is None:
            continue
        for trouve in motifs.mots.finditer(texte):
            if trouve.group(0) in exceptions.mots:
                neutralises.add((trouve.group(0), texte))
            else:
                arreter(MOT_DE_NOM, zone.nom)
    if cumul is not None:
        cumul |= neutralises
    return len(neutralises)


def _arreter(type_correspondance: str, zone: str) -> NoReturn:
    raise ErreurBloquante(
        f"Scan anti-fuite de la page publique : correspondance de type « {type_correspondance} » "
        f"dans la zone {zone}. Aucune page n'est écrite, ni publique ni nominative. Corriger le "
        "libellé à la source ; s'il s'agit d'un mot courant qui est aussi un mot de nom, l'ajouter à "
        "la liste d'exceptions."
    )
