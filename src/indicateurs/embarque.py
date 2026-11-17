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
"""

import json
import re
from collections.abc import Mapping, Sequence
from dataclasses import asdict, dataclass, fields
from datetime import datetime
from typing import Literal

from indicateurs.modele import Indicateurs, LigneBudget, LigneFaits
from indicateurs.publique import LignePublique, TablePublique
from indicateurs.regles import GROUPE_CDV, GROUPES_ACTIVITE, replier

NON_CLASSE = "Non classé"
# SPEC-0005 CA-42 : espaces et tirets -, – (U+2013), — (U+2014) retirés après le code projet.
_SEPARATEUR_TETE = re.compile(r"^[\s\-–—]+")
COLONNES_AFFICHAGE = (
    "regroupement_departement",
    "ordre_regroupement",
    "ordre_parent",
    "libelle_activite",
)

type Version = Literal["nominatif", "public"]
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


def _table_avec_affichage(
    lignes: Sequence[LigneFaits] | Sequence[LignePublique],
    colonnes_source: Sequence[str],
) -> dict[str, Json]:
    classements = [_Classement(lg.parent, lg.cdv, lg.groupe_activite) for lg in lignes]
    rang_regroupement, rang_parent = ordres_affichage(classements)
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
            ]
        )
    return encoder_table([*colonnes_source, *COLONNES_AFFICHAGE], valeurs)


COLONNES_NOMINATIVES = tuple(f.name for f in fields(LigneFaits))
COLONNES_PUBLIQUES = tuple(f.name for f in fields(LignePublique))


# --- Bloc de données --------------------------------------------------------------------------------


def _meta(meta: Metadonnees, version: Version) -> dict[str, Json]:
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
    if version == "public":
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
    if version == "nominatif":
        if table is None:
            raise ValueError("version nominative sans table de faits")
        contenu["table"] = _table_avec_affichage(table, COLONNES_NOMINATIVES)
    else:
        if publique is None:
            raise ValueError("version publique sans table publique")
        contenu["table"] = _table_avec_affichage(publique.lignes, COLONNES_PUBLIQUES)
        contenu["effectifs"] = [
            {"annee_mois": mois, "pole": pole, "effectif": n}
            for (mois, pole), n in publique.effectifs.items()
        ]
    contenu["indicateurs"] = _indicateurs(indicateurs, version)
    contenu["budget_obc"] = [asdict(b) for b in budget]
    return contenu


def json_neutralise(contenu: Json) -> str:
    """JSON compact, sans `<`, `>`, `&`, U+2028 ni U+2029 littéraux (M-16, SPEC-0003 section 5)."""
    texte = json.dumps(
        contenu, ensure_ascii=False, allow_nan=False, separators=(",", ":")
    )
    for caractere, echappe in _ECHAPPEMENTS.items():
        texte = texte.replace(caractere, echappe)
    return texte
