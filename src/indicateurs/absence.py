"""SRV-009 — Contrôler la page publique : absence des mois non publiés (SPEC-0003 section 4, ADR-0006, M-15).

Contrôle bloquant **indépendant de la composition publique** (SRV-006) : il établit lui-même la liste des
mois non publiés à partir de la table de faits nominative (mois où le département compte moins de `k`
collaborateurs distincts, `k` étant la constante du code), sans reprendre ni la liste ni le code qui écarte
ces mois. Il examine le bloc de données public tel qu'il sera embarqué (SRV-007), et non les structures dont
il est tiré.

Données examinées : l'`annee_mois` de chaque ligne de la table et de chaque effectif ; dans les indicateurs,
`dernier_mois`, et pour chaque ligne projet les clés de `jh_par_mois`, `premiere_saisie` et
`derniere_saisie` ; le mois désigné par la base de projection OBC ; les deux bornes de la période. La liste
`meta.mois_non_publies` est la seule donnée du bloc qui peut citer un mois non publié.

Un message d'échec donne la zone et le mois : un nom de mois n'est pas une donnée personnelle.
"""

from collections import defaultdict
from collections.abc import Iterable, Iterator, Mapping, Sequence

from indicateurs.embarque import Json
from indicateurs.modele import ErreurBloquante, LigneFaits
from indicateurs.publique import SEUIL_EFFECTIF


def mois_sous_le_seuil(table: Sequence[LigneFaits]) -> set[str]:
    """Mois non publiés recalculés depuis la table nominative, sans le code de SRV-006 (aussi SRV-017)."""
    collaborateurs: dict[str, set[str]] = defaultdict(set)
    for ligne in table:
        collaborateurs[ligne.annee_mois].add(ligne.id_collaborateur)
    return {m for m, ids in collaborateurs.items() if len(ids) < SEUIL_EFFECTIF}


def _illisible(zone: str) -> ErreurBloquante:
    return ErreurBloquante(
        f"Contrôle d'absence des mois non publiés : bloc de données public illisible ({zone}). "
        "Aucune page n'est écrite, ni publique ni nominative."
    )


def _objet(valeur: Json, zone: str) -> Mapping[str, Json]:
    if not isinstance(valeur, dict):
        raise _illisible(zone)
    return valeur


def _liste(valeur: Json, zone: str) -> list[Json]:
    if not isinstance(valeur, list):
        raise _illisible(zone)
    return valeur


def _mois_de_la_table(table: Mapping[str, Json]) -> Iterator[tuple[str, Json]]:
    colonnes = _liste(table.get("colonnes"), "table, colonnes")
    if "annee_mois" not in colonnes:
        raise _illisible("table, colonne annee_mois")
    rang = colonnes.index("annee_mois")
    dictionnaires = _objet(table.get("dictionnaires"), "table, dictionnaires")
    dictionnaire = dictionnaires.get("annee_mois")
    valeurs = (
        None if dictionnaire is None else _liste(dictionnaire, "table, annee_mois")
    )
    for numero, cellules in enumerate(_liste(table.get("lignes"), "table, lignes"), 1):
        cellule = _liste(cellules, "table, lignes")[rang]
        if valeurs is not None:
            if not isinstance(cellule, int) or not 0 <= cellule < len(valeurs):
                raise _illisible(f"table, ligne {numero}")
            cellule = valeurs[cellule]
        yield f"table, ligne {numero}", cellule


def _mois_des_indicateurs(
    indicateurs: Mapping[str, Json],
) -> Iterator[tuple[str, Json]]:
    yield "indicateurs, dernier mois (dernier_mois)", indicateurs.get("dernier_mois")
    projets = _liste(indicateurs.get("lignes_projet"), "indicateurs, lignes projet")
    for rang, brute in enumerate(projets, 1):
        projet = _objet(brute, f"ligne projet de rang {rang}")
        zone = f"indicateurs, ligne projet de rang {rang}"
        for mois in _objet(projet.get("jh_par_mois"), f"{zone}, jh_par_mois"):
            yield f"{zone}, jh_par_mois", mois
        yield (
            f"{zone}, première saisie (premiere_saisie)",
            projet.get("premiere_saisie"),
        )
        yield (
            f"{zone}, dernière saisie (derniere_saisie)",
            projet.get("derniere_saisie"),
        )
    brute = indicateurs.get("base_projection_obc")
    if brute is not None:
        zone = "indicateurs, base de projection OBC"
        base = _objet(brute, zone)
        annee, ecoules = base.get("annee_reference"), base.get("mois_ecoules")
        if not isinstance(annee, int) or not isinstance(ecoules, int):
            raise _illisible(zone)
        yield zone, f"{annee:04d}-{ecoules:02d}"


def _mois_examines(bloc: Mapping[str, Json]) -> Iterator[tuple[str, Json]]:
    meta = _objet(bloc.get("meta"), "métadonnées")
    periode = _objet(meta.get("periode"), "métadonnées, période")
    yield "métadonnées, période (premier mois)", periode.get("premier")
    yield "métadonnées, période (dernier mois)", periode.get("dernier")
    yield from _mois_de_la_table(_objet(bloc.get("table"), "table"))
    for rang, brut in enumerate(_liste(bloc.get("effectifs"), "effectifs"), 1):
        yield f"effectifs, entrée {rang}", _objet(brut, "effectifs").get("annee_mois")
    yield from _mois_des_indicateurs(_objet(bloc.get("indicateurs"), "indicateurs"))


def controler_absence_composition(
    table: Sequence[LigneFaits],
    mois_non_publies: Iterable[str],
    mois_transmis: Iterable[str],
    *,
    destination: str,
    conclusion: str,
) -> None:
    """Contrôle d'absence d'un livrable tiré de la composition publique (SRV-017, SRV-020 ; M-15, décision n° 17).

    Les mois non publiés sont recalculés depuis la table nominative (`mois_sous_le_seuil`), sans reprendre la
    liste ni le code de SRV-006. Lève ErreurBloquante si ce recalcul diffère de `mois_non_publies` (liste de la
    composition), ou si l'un de ces mois figure dans `mois_transmis` (mois des données publiques transmises au
    livrable, désignées par `destination`). Le message cite le mois et se termine par `conclusion`.
    """
    recalcul = mois_sous_le_seuil(table)
    ecarts = recalcul.symmetric_difference(mois_non_publies)
    if ecarts:
        raise ErreurBloquante(
            "Contrôle d'absence des mois non publiés en échec : la liste des mois non publiés de la "
            "composition publique ne correspond pas au recalcul "
            f"(mois {', '.join(sorted(ecarts))}). {conclusion}"
        )
    presents = sorted({m for m in mois_transmis if m in recalcul})
    if presents:
        raise ErreurBloquante(
            f"Contrôle d'absence des mois non publiés en échec : les {destination} contiennent le mois "
            f"non publié {', '.join(presents)}. {conclusion}"
        )


def mois_de_la_partie_publique(partie: Mapping[str, Json]) -> list[str]:
    """Mois de la partie publique d'un bloc individuel (SPEC-0012 section 7) : table publique et effectifs.

    La partie est examinée telle qu'elle sera embarquée (encodée par SRV-007), et non la composition dont elle
    est tirée.
    """
    mois = [
        valeur
        for _, valeur in _mois_de_la_table(
            _objet(partie.get("table_publique"), "table publique")
        )
        if isinstance(valeur, str)
    ]
    for brut in _liste(partie.get("effectifs"), "effectifs"):
        valeur = _objet(brut, "effectifs").get("annee_mois")
        if isinstance(valeur, str):
            mois.append(valeur)
    return mois


def controler_absence(table: Sequence[LigneFaits], bloc: Mapping[str, Json]) -> None:
    """Lève ErreurBloquante si une donnée d'un mois non publié figure dans le bloc public `bloc`."""
    non_publies = mois_sous_le_seuil(table)
    if not non_publies:
        return
    for zone, valeur in _mois_examines(bloc):
        if isinstance(valeur, str) and valeur in non_publies:
            raise ErreurBloquante(
                f"Contrôle d'absence des mois non publiés en échec : la zone {zone} du bloc de données "
                f"public contient le mois non publié {valeur}. Aucune page n'est écrite, ni publique ni "
                "nominative."
            )
