"""SRV-006 — Composer les données publiques (SPEC-0003 section 4, ADR-0004, ADR-0006, menace M-15).

La table publique n'a ni `id_collaborateur`, ni `nom`, ni `est_prestataire`.

Un mois où le département entier compte moins de `k` collaborateurs distincts n'est **pas publié**
(ADR-0006) : ses lignes sont écartées avant tout le reste (libellés, agrégats, effectifs). Chaque ligne
nominative d'un mois publié reçoit ensuite son **libellé public de pôle** :
- son code de pôle si, ce mois-là, le pôle compte au moins `k` collaborateurs distincts ;
- sinon `Autres pôles`, si, ce mois-là, les lignes regroupées comptent elles-mêmes au moins `k`
  collaborateurs distincts ;
- sinon le libellé vide (groupe non diffusé : jamais proposé au filtre, sans effectif, compté dans les
  totaux « tous les pôles »).

Les lignes sont ensuite agrégées sur toutes les colonnes non nominatives restantes (somme des JH).
Les effectifs (collaborateurs distincts) sont précalculés ici, puisque la page publique ne peut plus les
compter : pour chaque mois et « tous les mois », chaque libellé publié et « tous les pôles », sauf
`Autres pôles` et le libellé vide, qui n'ont jamais d'effectif.
"""

import math
from collections import defaultdict
from collections.abc import Sequence
from dataclasses import dataclass, field

from indicateurs import calculs
from indicateurs.controles import controler_indicateurs
from indicateurs.masquage import nombre
from indicateurs.modele import (
    ErreurBloquante,
    Indicateurs,
    LigneFaits,
    PlanifSansSaisie,
)

SEUIL_EFFECTIF = 3
AUTRES_POLES = "Autres pôles"
TOLERANCE_EGALITE = 0.005


@dataclass(frozen=True)
class LignePublique:
    """Une ligne de la table publique : combinaison distincte des colonnes non nominatives, JH sommés."""

    annee_mois: str
    pole: str
    parent: str
    cdv: int | None
    groupe_activite: str
    categorie: str
    activite: str
    objet_cout: str
    classification: str
    poste_obc: str
    socle: bool
    code_projet: str
    cle_projet: str
    etude: str
    jh_interne: float
    jh_at: float


type CleEffectif = tuple[str | None, str | None]
"""(annee_mois ou None pour « tous les mois », libellé public de pôle ou None pour « tous les pôles »)."""


@dataclass(frozen=True)
class TablePublique:
    lignes: list[LignePublique]
    effectifs: dict[CleEffectif, int]
    mois_non_publies: list[str] = field(default_factory=list)
    """Mois écartés (département sous le seuil), dans l'ordre chronologique (ADR-0006)."""


def mois_non_publies(table: Sequence[LigneFaits], k: int = SEUIL_EFFECTIF) -> list[str]:
    """Mois où le département, tous pôles confondus, compte moins de `k` collaborateurs distincts."""
    collaborateurs: dict[str, set[str]] = defaultdict(set)
    for ligne in table:
        collaborateurs[ligne.annee_mois].add(ligne.id_collaborateur)
    return sorted(m for m, ids in collaborateurs.items() if len(ids) < k)


def restreindre(
    table: Sequence[LigneFaits], non_publies: Sequence[str]
) -> list[LigneFaits]:
    """La table de faits sans les lignes des mois non publiés."""
    exclus = set(non_publies)
    return [ligne for ligne in table if ligne.annee_mois not in exclus]


def libelles_publics(table: Sequence[LigneFaits], k: int = SEUIL_EFFECTIF) -> list[str]:
    """Libellé public de pôle de chaque ligne nominative, dans l'ordre de la table."""
    par_pole: dict[tuple[str, str], set[str]] = defaultdict(set)
    for ligne in table:
        par_pole[(ligne.annee_mois, ligne.pole)].add(ligne.id_collaborateur)
    premiers = [
        ligne.pole
        if len(par_pole[(ligne.annee_mois, ligne.pole)]) >= k
        else AUTRES_POLES
        for ligne in table
    ]
    regroupes: dict[str, set[str]] = defaultdict(set)
    for ligne, libelle in zip(table, premiers, strict=True):
        if libelle == AUTRES_POLES:
            regroupes[ligne.annee_mois].add(ligne.id_collaborateur)
    return [
        ""
        if libelle == AUTRES_POLES and len(regroupes[ligne.annee_mois]) < k
        else libelle
        for ligne, libelle in zip(table, premiers, strict=True)
    ]


def _cle_agregation(ligne: LigneFaits, libelle: str) -> tuple[object, ...]:
    return (
        ligne.annee_mois,
        libelle,
        ligne.parent,
        ligne.cdv,
        ligne.groupe_activite,
        ligne.categorie,
        ligne.activite,
        ligne.objet_cout,
        ligne.classification,
        ligne.poste_obc,
        ligne.socle,
        ligne.code_projet,
        ligne.cle_projet,
        ligne.etude,
    )


def composer_publique(
    table: Sequence[LigneFaits], k: int = SEUIL_EFFECTIF
) -> TablePublique:
    """Table publique agrégée et effectifs précalculés ; l'ordre des lignes suit la première apparition.

    `k` est à la fois le seuil des mois (département entier) et celui des pôles ; les lignes d'un mois non
    publié sont écartées avant le calcul des libellés publics.
    """
    non_publies = mois_non_publies(table, k)
    table = restreindre(table, non_publies)
    libelles = libelles_publics(table, k)

    sommes: dict[
        tuple[object, ...], tuple[LigneFaits, str, list[float], list[float]]
    ] = {}
    for ligne, libelle in zip(table, libelles, strict=True):
        cle = _cle_agregation(ligne, libelle)
        if cle not in sommes:
            sommes[cle] = (ligne, libelle, [], [])
        sommes[cle][2].append(ligne.jh_interne)
        sommes[cle][3].append(ligne.jh_at)
    lignes = [
        LignePublique(
            annee_mois=modele.annee_mois,
            pole=libelle,
            parent=modele.parent,
            cdv=modele.cdv,
            groupe_activite=modele.groupe_activite,
            categorie=modele.categorie,
            activite=modele.activite,
            objet_cout=modele.objet_cout,
            classification=modele.classification,
            poste_obc=modele.poste_obc,
            socle=modele.socle,
            code_projet=modele.code_projet,
            cle_projet=modele.cle_projet,
            etude=modele.etude,
            jh_interne=math.fsum(internes),
            jh_at=math.fsum(at),
        )
        for modele, libelle, internes, at in sommes.values()
    ]
    return TablePublique(lignes, _effectifs(table, libelles, lignes), non_publies)


def _effectifs(
    table: Sequence[LigneFaits],
    libelles: Sequence[str],
    lignes: Sequence[LignePublique],
) -> dict[CleEffectif, int]:
    """Effectif de chaque combinaison (mois ou tous, libellé publié ou tous) présente dans la table publique.

    `Autres pôles` et le libellé vide n'ont jamais d'effectif (SPEC-0003 section 4).
    """
    presentes: set[CleEffectif] = set()
    for publiee in lignes:
        for mois in (publiee.annee_mois, None):
            presentes.add((mois, None))
            if publiee.pole not in (AUTRES_POLES, ""):
                presentes.add((mois, publiee.pole))
    identifiants: dict[CleEffectif, set[str]] = defaultdict(set)
    for nominative, libelle in zip(table, libelles, strict=True):
        for mois in (nominative.annee_mois, None):
            for pole in (libelle, None):
                if (mois, pole) in presentes:
                    identifiants[(mois, pole)].add(nominative.id_collaborateur)
    mois_tries = sorted({m for m, _ in presentes if m is not None})
    poles_tries = sorted({p for _, p in presentes if p is not None})
    return {
        (mois, pole): len(identifiants[(mois, pole)])
        for mois in [*mois_tries, None]
        for pole in [*poles_tries, None]
        if (mois, pole) in presentes
    }


def _totaux_par_mois(
    lignes: Sequence[LigneFaits] | Sequence[LignePublique],
) -> dict[str, tuple[float, float]]:
    internes: dict[str, list[float]] = defaultdict(list)
    at: dict[str, list[float]] = defaultdict(list)
    for ligne in lignes:
        internes[ligne.annee_mois].append(ligne.jh_interne)
        at[ligne.annee_mois].append(ligne.jh_at)
    return {m: (math.fsum(internes[m]), math.fsum(at[m])) for m in internes}


def controler_egalite(table: Sequence[LigneFaits], publique: TablePublique) -> None:
    """Contrôle bloquant : pour chaque mois publié, mêmes totaux JH interne et JH AT, à 0,005 JH près.

    Les mois publiés sont établis ici, sur la table nominative et le seuil du code, et non repris de la
    composition : une composition qui écarterait un mois publié est détectée. Une ligne publique d'un mois
    non publié relève du contrôle d'absence (SPEC-0003 section 4, CA-18, CA-61).
    """
    nominatifs = _totaux_par_mois(table)
    publics = _totaux_par_mois(publique.lignes)
    exclus = set(mois_non_publies(table))
    for mois in sorted((set(nominatifs) | set(publics)) - exclus):
        n_interne, n_at = nominatifs.get(mois, (0.0, 0.0))
        p_interne, p_at = publics.get(mois, (0.0, 0.0))
        for mesure, valeur_publique, valeur_nominative in (
            ("JH interne", p_interne, n_interne),
            ("JH AT", p_at, n_at),
        ):
            if abs(valeur_publique - valeur_nominative) > TOLERANCE_EGALITE:
                raise ErreurBloquante(
                    f"Contrôle d'égalité de la version publique en échec pour {mois} : total {mesure} "
                    f"de la table publique {nombre(valeur_publique)}, de la table nominative "
                    f"{nombre(valeur_nominative)}. Aucune page n'est écrite."
                )


def indicateurs_publics(
    table: Sequence[LigneFaits],
    non_publies: Sequence[str],
    planif_sans_saisie: PlanifSansSaisie,
) -> Indicateurs:
    """Indicateurs de SPEC-0002 de la version publique, calculés sur les seuls mois publiés (ADR-0006).

    Mêmes fonctions que la version nominative (SRV-004), appelées par attribut de module, sur la table
    restreinte ; puis mêmes contrôles de cohérence, confrontés à cette table. La liste planif ne dépend
    d'aucun mois : elle est reprise telle quelle.
    """
    restreinte = restreindre(table, non_publies)
    dernier = calculs.dernier_mois(restreinte)
    indicateurs = Indicateurs(
        dernier_mois=dernier,
        lignes_projet=calculs.lignes_projet(restreinte, dernier) if dernier else [],
        planif_sans_saisie=planif_sans_saisie,
        base_projection_obc=calculs.base_projection(dernier),
    )
    controler_indicateurs(restreinte, indicateurs)
    return indicateurs
