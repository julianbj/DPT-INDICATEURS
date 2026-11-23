"""SRV-007 — Préparer les données embarquées (SPEC-0003 sections 3 à 5, SPEC-0004 section 7).

Le bloc de données est un objet JSON : version, métadonnées, table encodée par dictionnaires, effectifs
(version publique seulement), indicateurs de SPEC-0002 et budget OBC. Schéma : `tests/js/README.md`.

L'encodage par dictionnaire n'est qu'un format d'échange : toute colonne qui contient du texte devient un
tableau de valeurs distinctes (dans l'ordre de première apparition) et un indice par ligne ; les autres
colonnes (nombres, booléens, `null`) gardent leur valeur.

Les colonnes d'affichage de la Vue Département sont calculées ici, jamais en JS :
- `regroupement_departement` : le `parent` d'une ligne de CDV, sinon son `groupe_activite`, sinon
  `Non classé` ;
- `ordre_regroupement` : rang du regroupement (CDV par numéro, puis groupes dans l'ordre de la table de
  SPEC-0001, puis `Non classé`) ;
- `ordre_parent` : rang du `parent` (Parents de CDV par numéro, puis les autres dans l'ordre de leur groupe,
  `Non classé` en dernier, alphabétiques à l'intérieur d'un groupe).

La colonne d'affichage de la Vue CDV (SPEC-0005 section 8) l'est aussi :
- `libelle_activite` : l'`activite` privée de son `code_projet` de tête et des espaces et tirets qui le
  suivent ; l'`activite` elle-même quand `code_projet` est vide ou quand le retrait ne laisse rien.

Celles de la Vue Projet (SPEC-0006 section 9) :
- `est_projet` : la `categorie` vaut `Projets` (le JS ne connaît aucun libellé de catégorie) ;
- `libelle_projet` : le `libelle_activite` de l'activité de catégorie `Projets` de plus grand Total JH de la
  `cle_projet` sur la table embarquée, le premier alphabétique à égalité ; vide sans `cle_projet`.

Celle des Vues Collaborateur et Prestataire (SPEC-0008 section 9), dans la **seule table nominative** :
- `rang_categorie` : rang d'affichage de la catégorie exclusive (1 `Projets`, 2 `Activités projets
  terminés`, 3 `Autres activités`) ; le JS lit le libellé dans `categorie` et range par ce rang.
Le bloc nominatif porte aussi la clé `categories` : les trois catégories exclusives dans l'ordre de leur rang
(`[{rang, libelle}]`), pour que la fiche d'un collaborateur montre toujours trois tuiles (SPEC-0008 section 4).

Le référentiel des postes de la Vue OBC (SPEC-0007 section 8), `postes_obc` : objets du budget (ordre du
fichier), autres `poste_obc` de la table hors `Hors Socle` (alphabétique, vide en dernier), puis `Hors Socle`.

Troisième version, `individuel` (SPEC-0012 section 4, SRV-018) : `bloc_individuel`, clés fermées `version`,
`meta`, `categories`, `table` (lignes du seul titulaire, sans `id_collaborateur`, `nom` ni `est_prestataire`,
colonnes d'affichage nominatives calculées sur ces lignes), `table_publique` et `effectifs` (`partie_publique`,
identiques à la table et aux effectifs du bloc public).
"""

import json
import re
from collections.abc import Mapping, Sequence
from dataclasses import asdict, dataclass, fields
from datetime import datetime
from typing import Literal

from indicateurs.modele import Indicateurs, LigneBudget, LigneFaits
from indicateurs.publique import LignePublique, TablePublique
from indicateurs.regles import (
    CATEGORIE_PROJETS,
    CATEGORIES,
    GROUPE_CDV,
    GROUPES_ACTIVITE,
    HORS_SOCLE,
    replier,
)

NON_CLASSE = "Non classé"
LIBELLE_HORS_SOCLE = "Projets hors socle"
LIBELLE_POSTE_VIDE = "Non renseigné"
# SPEC-0005 CA-42 : espaces et tirets -, – (U+2013), — (U+2014) retirés après le code projet.
_SEPARATEUR_TETE = re.compile(r"^[\s\-–—]+")
COLONNES_AFFICHAGE = (
    "regroupement_departement",
    "ordre_regroupement",
    "ordre_parent",
    "libelle_activite",
    "est_projet",
    "libelle_projet",
)
# Colonne d'affichage de la seule table nominative (SPEC-0008 section 9) : la page publique n'en a pas l'usage.
COLONNES_AFFICHAGE_NOMINATIVES = ("rang_categorie",)
# Rang d'affichage des catégories exclusives de SPEC-0001 (règle 10), dans l'ordre de l'ancien outil.
RANGS_CATEGORIE = {
    categorie: rang for rang, categorie in enumerate(CATEGORIES, start=1)
}

type Version = Literal["nominatif", "public"]
type VersionPage = Literal["nominatif", "public", "individuel"]
"""Versions du gabarit : les deux pages du site et la page individuelle (SPEC-0012)."""
type Valeur = str | int | float | bool | None
# Valeur JSON : le bloc mélange des objets de formes différentes (métadonnées, table, indicateurs).
type Json = str | int | float | bool | None | list["Json"] | dict[str, "Json"]

# Neutralisation dans un bloc `<script type="application/json">` (M-16) : ces caractères n'apparaissent
# que dans les chaînes JSON, où leur forme `\uXXXX` est équivalente.
_ECHAPPEMENTS = {
    "<": "\\u003c",
    ">": "\\u003e",
    "&": "\\u0026",
    " ": "\\u2028",
    " ": "\\u2029",
}


@dataclass(frozen=True)
class Metadonnees:
    """Traçabilité de la page (SPEC-0003 section 3) ; `fichiers` n'est embarqué qu'en version nominative.

    `premier_mois` et `dernier_mois` : bornes de la table en version nominative, premier et dernier mois
    publiés en version publique (vides s'il n'y en a aucun). `mois_non_publies` n'est embarqué qu'en
    version publique (ADR-0006).
    """

    date_generation: datetime
    premier_mois: str
    dernier_mois: str
    empreintes: Mapping[str, str]
    dates_modification: Mapping[str, str]
    fichiers: Mapping[str, str]
    mois_non_publies: Sequence[str] = ()


# --- Colonnes d'affichage ---------------------------------------------------------------------------

_RANG_GROUPE = {GROUPE_CDV: 0} | {
    groupe: rang for rang, (groupe, _) in enumerate(GROUPES_ACTIVITE, start=1)
}
_RANG_NON_CLASSE = len(_RANG_GROUPE)


def regroupement_departement(parent: str, cdv: int | None, groupe: str) -> str:
    if cdv is not None:
        return parent
    return groupe or NON_CLASSE


def libelle_activite(activite: str, code_projet: str) -> str:
    """L'activité sans son code projet de tête ni les espaces et tirets qui le suivent (SPEC-0005 §8)."""
    if not code_projet or not activite.startswith(code_projet):
        return activite
    reste = _SEPARATEUR_TETE.sub("", activite[len(code_projet) :], count=1)
    return reste or activite


def _cle_tri(cdv: int | None, groupe: str, libelle: str) -> tuple[int, int, str, str]:
    """CDV par numéro, puis groupes dans l'ordre de la table, `Non classé` en dernier, puis alphabétique."""
    if cdv is not None:
        return (0, cdv, replier(libelle), libelle)
    rang = _RANG_GROUPE.get(groupe, _RANG_NON_CLASSE) if groupe else _RANG_NON_CLASSE
    return (1, rang, replier(libelle), libelle)


@dataclass(frozen=True)
class _Classement:
    parent: str
    cdv: int | None
    groupe_activite: str


def ordres_affichage(
    lignes: Sequence[_Classement],
) -> tuple[dict[str, int], dict[str, int]]:
    """(rang de chaque regroupement, rang de chaque parent), rangs à partir de 1."""
    regroupements: dict[str, tuple[int, int, str, str]] = {}
    parents: dict[str, tuple[int, int, str, str]] = {}
    for ligne in lignes:
        cle = regroupement_departement(ligne.parent, ligne.cdv, ligne.groupe_activite)
        if ligne.cdv is not None:
            tri_regroupement = _cle_tri(ligne.cdv, "", cle)
        elif ligne.groupe_activite:
            tri_regroupement = _cle_tri(None, ligne.groupe_activite, "")
        else:
            tri_regroupement = _cle_tri(None, "", "")
        regroupements.setdefault(cle, tri_regroupement)
        parents.setdefault(
            ligne.parent, _cle_tri(ligne.cdv, ligne.groupe_activite, ligne.parent)
        )
    rang_regroupement = {
        cle: rang
        for rang, cle in enumerate(
            sorted(regroupements, key=lambda c: (regroupements[c], c)), start=1
        )
    }
    rang_parent = {
        cle: rang
        for rang, cle in enumerate(sorted(parents, key=lambda c: parents[c]), start=1)
    }
    return rang_regroupement, rang_parent


# --- Encodage de la table ---------------------------------------------------------------------------


def encoder_table(
    colonnes: Sequence[str], lignes: Sequence[Sequence[Valeur]]
) -> dict[str, Json]:
    """Table encodée : `colonnes`, `dictionnaires` (colonnes texte) et `lignes` (indices ou valeurs)."""
    texte = [
        any(isinstance(ligne[i], str) for ligne in lignes) for i in range(len(colonnes))
    ]
    dictionnaires: dict[str, dict[str, int]] = {
        colonne: {}
        for colonne, est_texte in zip(colonnes, texte, strict=True)
        if est_texte
    }
    encodees: list[Json] = []
    for ligne in lignes:
        cellules: list[Json] = []
        for colonne, valeur in zip(colonnes, ligne, strict=True):
            if colonne in dictionnaires:
                if not isinstance(valeur, str):
                    raise TypeError(f"colonne texte {colonne} : valeur non textuelle")
                indices = dictionnaires[colonne]
                cellules.append(indices.setdefault(valeur, len(indices)))
            else:
                cellules.append(valeur)
        encodees.append(cellules)
    return {
        "colonnes": list(colonnes),
        "dictionnaires": {c: list(indices) for c, indices in dictionnaires.items()},
        "lignes": encodees,
    }


def libelles_projet(
    lignes: Sequence[LigneFaits] | Sequence[LignePublique],
) -> dict[str, str]:
    """`cle_projet` → libellé d'affichage (SPEC-0006 section 9), sur les seules lignes de catégorie `Projets`.

    Une clé sans aucune ligne `Projets` (seulement des `Activités projets terminés`) n'a pas d'entrée : son
    libellé est vide, et la Vue Projet ne l'affiche jamais (`est_projet` faux sur toutes ses lignes).
    """
    # Total JH par activité (et non par libellé d'affichage), avec le libellé de chaque activité.
    totaux: dict[str, dict[str, tuple[float, str]]] = {}
    for ligne in lignes:
        if ligne.categorie != CATEGORIE_PROJETS or not ligne.cle_projet:
            continue
        par_activite = totaux.setdefault(ligne.cle_projet, {})
        total, _ = par_activite.get(ligne.activite, (0.0, ""))
        par_activite[ligne.activite] = (
            total + ligne.jh_interne + ligne.jh_at,
            libelle_activite(ligne.activite, ligne.code_projet),
        )
    # Plus grand Total JH ; à égalité, premier libellé dans l'ordre alphabétique replié (comme postes_obc).
    return {
        cle: min(
            par_activite.values(),
            key=lambda t: (-round(t[0], 6), replier(t[1]), t[1]),
        )[1]
        for cle, par_activite in totaux.items()
    }


def rang_categorie(categorie: str) -> int | None:
    """Rang d'affichage d'une catégorie exclusive (SPEC-0008 section 9) ; `None` hors des trois catégories."""
    return RANGS_CATEGORIE.get(categorie)


def _table_avec_affichage(
    lignes: Sequence[LigneFaits] | Sequence[LignePublique],
    colonnes_source: Sequence[str],
    *,
    nominative: bool = False,
) -> dict[str, Json]:
    classements = [_Classement(lg.parent, lg.cdv, lg.groupe_activite) for lg in lignes]
    rang_regroupement, rang_parent = ordres_affichage(classements)
    libelle_par_cle = libelles_projet(lignes)
    valeurs: list[list[Valeur]] = []
    for ligne in lignes:
        cle = regroupement_departement(ligne.parent, ligne.cdv, ligne.groupe_activite)
        valeurs.append(
            [getattr(ligne, c) for c in colonnes_source]
            + [
                cle,
                rang_regroupement[cle],
                rang_parent[ligne.parent],
                libelle_activite(ligne.activite, ligne.code_projet),
                ligne.categorie == CATEGORIE_PROJETS,
                libelle_par_cle.get(ligne.cle_projet, ""),
            ]
            + ([rang_categorie(ligne.categorie)] if nominative else [])
        )
    colonnes = [*colonnes_source, *COLONNES_AFFICHAGE]
    if nominative:
        colonnes.extend(COLONNES_AFFICHAGE_NOMINATIVES)
    return encoder_table(colonnes, valeurs)


COLONNES_NOMINATIVES = tuple(f.name for f in fields(LigneFaits))
COLONNES_PUBLIQUES = tuple(f.name for f in fields(LignePublique))
# Table du titulaire d'une page individuelle (SPEC-0012 section 4) : ni identifiant, ni nom, ni nature.
COLONNES_RETIREES_INDIVIDUEL = ("id_collaborateur", "nom", "est_prestataire")
COLONNES_INDIVIDUELLES = tuple(
    c for c in COLONNES_NOMINATIVES if c not in COLONNES_RETIREES_INDIVIDUEL
)


# --- Référentiel des postes OBC (SPEC-0007 section 8) -----------------------------------------------


def postes_obc(
    lignes: Sequence[LigneFaits] | Sequence[LignePublique],
    budget: Sequence[LigneBudget],
) -> list[Json]:
    """Budget (ordre du fichier), autres postes de la table (alphabétique, vide en dernier), `Hors Socle`."""
    postes: list[Json] = []
    budgetes: set[str] = set()
    for ligne_budget in budget:
        poste = ligne_budget.objet_cout.strip()
        budgetes.add(poste)
        postes.append(
            {
                "poste_obc": poste,
                "libelle": poste or LIBELLE_POSTE_VIDE,
                "budgete": True,
                "hors_socle": False,
                "budget_interne": ligne_budget.budget_interne,
                "budget_at": ligne_budget.budget_at,
                "budget_total": ligne_budget.budget_total,
            }
        )
    presents = {ligne.poste_obc.strip() for ligne in lignes}
    autres = sorted(
        presents - budgetes - {HORS_SOCLE},
        key=lambda p: (p == "", replier(p), p),
    )
    for poste in autres:
        postes.append(_poste_sans_budget(poste, poste or LIBELLE_POSTE_VIDE, False))
    if HORS_SOCLE in presents:
        postes.append(_poste_sans_budget(HORS_SOCLE, LIBELLE_HORS_SOCLE, True))
    return postes


def _poste_sans_budget(poste: str, libelle: str, hors_socle: bool) -> dict[str, Json]:
    return {
        "poste_obc": poste,
        "libelle": libelle,
        "budgete": False,
        "hors_socle": hors_socle,
        "budget_interne": None,
        "budget_at": None,
        "budget_total": None,
    }


# --- Bloc de données --------------------------------------------------------------------------------


def _meta(meta: Metadonnees, version: VersionPage) -> dict[str, Json]:
    sources: dict[str, Json] = {}
    for cle, empreinte in meta.empreintes.items():
        source: dict[str, Json] = {
            "sha256": empreinte,
            "date_modification": meta.dates_modification[cle],
        }
        if version == "nominatif":
            source["fichier"] = meta.fichiers[cle]
        sources[cle] = source
    instant = meta.date_generation.astimezone()
    contenu: dict[str, Json] = {
        "date_generation": f"{instant:%d/%m/%Y} à {instant:%H:%M}",
        "periode": {"premier": meta.premier_mois, "dernier": meta.dernier_mois},
    }
    if version != "nominatif":
        contenu["mois_non_publies"] = list(meta.mois_non_publies)
    contenu["sources"] = sources
    return contenu


def _indicateurs(indicateurs: Indicateurs, version: Version) -> dict[str, Json]:
    planif: dict[str, Json] = {
        "nombre": indicateurs.planif_sans_saisie.nombre,
        "lignes": [asdict(lg) for lg in indicateurs.planif_sans_saisie.lignes],
    }
    if version == "nominatif":
        # Nom d'un fichier source : version nominative seulement (SPEC-0003 section 4, CA-11).
        fichier: dict[str, Json] = {
            "fichier_source": indicateurs.planif_sans_saisie.fichier_source
        }
        planif = fichier | planif
    base = indicateurs.base_projection_obc
    return {
        "dernier_mois": indicateurs.dernier_mois,
        "lignes_projet": [
            {
                "cle_projet": lp.cle_projet,
                "code_projet": lp.code_projet,
                "jh_par_mois": {m: [i, a] for m, (i, a) in lp.jh_par_mois.items()},
                "premiere_saisie": lp.premiere_saisie,
                "derniere_saisie": lp.derniere_saisie,
                "alerte": lp.alerte,
            }
            for lp in indicateurs.lignes_projet
        ],
        "planif_sans_saisie": planif,
        "base_projection_obc": None if base is None else dict(asdict(base)),
    }


def bloc_donnees(
    version: Version,
    meta: Metadonnees,
    table: Sequence[LigneFaits] | None,
    publique: TablePublique | None,
    indicateurs: Indicateurs,
    budget: Sequence[LigneBudget],
) -> dict[str, Json]:
    """Contenu du bloc d'une version : la table nominative (`table`) ou la table publique (`publique`)."""
    contenu: dict[str, Json] = {"version": version, "meta": _meta(meta, version)}
    lignes: Sequence[LigneFaits] | Sequence[LignePublique]
    if version == "nominatif":
        if table is None:
            raise ValueError("version nominative sans table de faits")
        lignes = table
        contenu["table"] = _table_avec_affichage(
            table, COLONNES_NOMINATIVES, nominative=True
        )
        # Liste ordonnée des catégories (SPEC-0008 section 4) : bloc nominatif seulement, le public reste inchangé.
        contenu["categories"] = _categories()
    else:
        if publique is None:
            raise ValueError("version publique sans table publique")
        lignes = publique.lignes
        partie = partie_publique(publique)
        contenu["table"] = partie["table_publique"]
        contenu["effectifs"] = partie["effectifs"]
    contenu["indicateurs"] = _indicateurs(indicateurs, version)
    contenu["budget_obc"] = [asdict(b) for b in budget]
    contenu["postes_obc"] = postes_obc(lignes, budget)
    return contenu


def _categories() -> list[Json]:
    """Les trois catégories exclusives dans l'ordre de leur rang (SPEC-0008 section 4)."""
    return [
        {"rang": rang, "libelle": categorie}
        for categorie, rang in RANGS_CATEGORIE.items()
    ]


def partie_publique(publique: TablePublique) -> dict[str, Json]:
    """Table publique encodée et effectifs, tels que les embarque la page publique.

    `table_publique` est la clé `table` du bloc public ; la page individuelle (SPEC-0012 section 4) les
    embarque à l'identique, sous les clés `table_publique` et `effectifs`.
    """
    return {
        "table_publique": _table_avec_affichage(publique.lignes, COLONNES_PUBLIQUES),
        "effectifs": [
            {"annee_mois": mois, "pole": pole, "effectif": n}
            for (mois, pole), n in publique.effectifs.items()
        ],
    }


@dataclass(frozen=True)
class Titulaire:
    """Titulaire d'une page individuelle : nom affiché et pôle de sa saisie la plus récente (SRV-018)."""

    nom: str
    pole: str


def bloc_individuel(
    meta: Metadonnees,
    lignes: Sequence[LigneFaits],
    titulaire: Titulaire,
    mois_table: Sequence[str],
    partie: dict[str, Json],
) -> dict[str, Json]:
    """Bloc de la version `individuel` (SRV-018, SPEC-0012 section 4) ; liste de clés fermée (CA-42).

    `lignes` : les seules lignes du titulaire ; leurs colonnes d'affichage et leurs dictionnaires sont
    calculés sur elles seules (décision n° 22). `partie` : partie publique commune (`partie_publique`).
    `meta.mois_non_publies` : ceux de la composition publique ; `meta.premier_mois` et `meta.dernier_mois` :
    bornes de la table de faits complète.
    """
    contenu_meta = _meta(meta, "individuel")
    contenu_meta["mois_table"] = list(mois_table)
    contenu_meta["titulaire"] = titulaire.nom
    contenu_meta["pole_titulaire"] = titulaire.pole
    return {
        "version": "individuel",
        "meta": contenu_meta,
        "categories": _categories(),
        "table": _table_avec_affichage(lignes, COLONNES_INDIVIDUELLES, nominative=True),
        "table_publique": partie["table_publique"],
        "effectifs": partie["effectifs"],
    }


def json_neutralise(contenu: Json) -> str:
    """JSON compact, sans `<`, `>`, `&`, U+2028 ni U+2029 littéraux (M-16, SPEC-0003 section 5)."""
    texte = json.dumps(
        contenu, ensure_ascii=False, allow_nan=False, separators=(",", ":")
    )
    for caractere, echappe in _ECHAPPEMENTS.items():
        texte = texte.replace(caractere, echappe)
    return texte
