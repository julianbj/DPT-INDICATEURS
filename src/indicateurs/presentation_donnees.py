"""SRV-015 (données) — Période et chiffres de la présentation du mois (SPEC-0011, sections 2 et 3).

Fonctions pures sur la **composition publique** (SRV-006) : lignes de `TablePublique`, indicateurs publics et
budget OBC. Elles ne reçoivent jamais la table nominative (CA-17). Aucune règle de classement n'est réécrite :
`cdv`, `groupe_activite`, `socle`, `classification`, `poste_obc`, `categorie`, `etude` et `cle_projet` sont
lus tels que la génération les a calculés. Chaque chiffre suit la règle de la vue du site qui l'affiche :
- CDV et Focus CDV 8 : Vue CDV, « Ensemble des activités », « CDV numérotées » (lignes de `cdv` non vide) ;
- groupes d'activité : Vue Département, une part par groupe de total non nul, ordre de la table des groupes,
  « Non classé » en dernier ;
- projets : Vue Projet, « Toutes les CDV » (lignes de catégorie `Projets`, un projet par `cle_projet`, compté
  dans chaque classification de ses lignes de la période) ;
- OBC : Vue OBC, prévision au rythme = budget × n / 12 en cumul (n : numéro du mois `M`), budget / 12 en mois
  isolé ; tableau trié par consommé décroissant puis section « Projets hors socle ».

Formats de SPEC-0003 section 10 : JH à une décimale, espace fine insécable pour les milliers, signe moins
typographique ; pourcentages entiers (arrondi de `Math.round`) suivis d'une espace insécable et de `%`.
"""

import math
import re
from collections import defaultdict
from collections.abc import Callable, Iterable, Sequence
from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal

from indicateurs.calculs import ALERTE_INACTIF, ALERTE_SANS_SAISIE
from indicateurs.embarque import LIBELLE_HORS_SOCLE, LIBELLE_POSTE_VIDE, NON_CLASSE
from indicateurs.modele import Indicateurs, LigneBudget
from indicateurs.publique import LignePublique
from indicateurs.regles import (
    CATEGORIE_PROJETS,
    CATEGORIE_TERMINES,
    GROUPE_CDV,
    GROUPES_ACTIVITE,
    HORS_SOCLE,
    PRARCH,
    replier,
)

MOIS_FR = (
    "Janvier",
    "Février",
    "Mars",
    "Avril",
    "Mai",
    "Juin",
    "Juillet",
    "Août",
    "Septembre",
    "Octobre",
    "Novembre",
    "Décembre",
)
MOIS_VALIDE = re.compile(r"\d{4}-(0[1-9]|1[0-2])")
CONCLUSION = "Aucune présentation n'est écrite."
"""Fin de tout message d'arrêt de la présentation, un conseil éventuel la précédant (SPEC-0011 section 1)."""
CDV_FOCUS = 8
TIRET = "—"
ESPACE_INSECABLE = " "
ESPACE_FINE = " "
MOINS = "−"
EPSILON = 1e-9
"""Tolérance des comparaisons de JH et de proportions (comme `estNul` d'`affichage.js`)."""

# --- Formats ----------------------------------------------------------------------------------------


def est_nul(valeur: float) -> bool:
    """Comme `estNul` d'`affichage.js`."""
    return abs(valeur) < EPSILON


def arrondi_js(valeur: float) -> int:
    """`Math.round` : moitié vers le haut."""
    return math.floor(valeur + 0.5)


def _milliers(entier: str) -> str:
    groupes: list[str] = []
    while len(entier) > 3:
        groupes.insert(0, entier[-3:])
        entier = entier[:-3]
    groupes.insert(0, entier)
    return ESPACE_FINE.join(groupes)


def format_jh(valeur: float) -> str:
    """JH à une décimale, à la française (`1 234,5`, `−2,0`) ; arrondi de la valeur exacte, moitié vers le
    haut en valeur absolue, comme `Intl.NumberFormat` ; jamais de « −0,0 »."""
    arrondi = Decimal(valeur).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP)
    if arrondi == 0:
        arrondi = Decimal("0.0")
    entier, _, decimale = f"{abs(arrondi):.1f}".partition(".")
    signe = MOINS if arrondi < 0 else ""
    return f"{signe}{_milliers(entier)},{decimale}"


def format_entier(valeur: int) -> str:
    signe = MOINS if valeur < 0 else ""
    return f"{signe}{_milliers(str(abs(valeur)))}"


def format_pourcentage(entier: int) -> str:
    return f"{format_entier(entier)}{ESPACE_INSECABLE}%"


def format_part(valeur: float, total: float) -> str:
    """Part entière de `valeur` dans `total` ; « 0 % » si le total est nul."""
    return format_pourcentage(arrondi_js(valeur / total * 100) if total else 0)


def signe_plus(texte: str) -> str:
    """Un écart positif ou nul est précédé de « + »."""
    return texte if texte.startswith(MOINS) else f"+{texte}"


def format_ecart_jh(valeur: float) -> str:
    return signe_plus(format_jh(valeur))


def format_ecart(valeur: float, reference: float) -> str:
    """« +12,4 JH (+16 %) » : écart en JH et en pourcentage de la référence (non nulle)."""
    pourcentage = arrondi_js((valeur - reference) / reference * 100)
    return (
        f"{format_ecart_jh(valeur - reference)}{ESPACE_INSECABLE}JH "
        f"({signe_plus(format_pourcentage(pourcentage))})"
    )


def format_variation(valeur: float, reference: float) -> str:
    """« +25 % » : variation de `valeur` par rapport à `reference` (non nulle)."""
    return signe_plus(
        format_pourcentage(arrondi_js((valeur - reference) / reference * 100))
    )


def jh(valeur: float) -> str:
    """« 12,4 JH »."""
    return f"{format_jh(valeur)}{ESPACE_INSECABLE}JH"


def libelle_mois(annee_mois: str) -> str:
    """`2026-09` → « Septembre 2026 »."""
    annee, mois = annee_mois.split("-")
    return f"{MOIS_FR[int(mois) - 1]} {annee}"


def mois_precedent(annee_mois: str) -> str:
    annee, mois = (int(x) for x in annee_mois.split("-"))
    return f"{annee - 1}-12" if mois == 1 else f"{annee}-{mois - 1:02d}"


# --- Période ----------------------------------------------------------------------------------------


@dataclass(frozen=True)
class Periode:
    """Période présentée (SPEC-0011 section 2) et repères des comparaisons temporelles (section 5)."""

    mois: str
    """Le mois `M`, publié."""
    cumul: bool
    mois_inclus: tuple[str, ...]
    """Mois publiés comptés : `M` seul, ou les mois publiés de janvier de l'année de `M` jusqu'à `M`."""
    mois_non_publies: tuple[str, ...]
    """Mois non publiés de l'intervalle du cumul (vide en mois isolé)."""
    mois_publies: tuple[str, ...]
    """Tous les mois publiés, dans l'ordre chronologique."""

    @property
    def libelle(self) -> str:
        texte = libelle_mois(self.mois)
        return f"{texte} — cumul depuis janvier" if self.cumul else texte

    @property
    def accroche(self) -> str:
        """« sur Septembre 2026 » ou « en cumul depuis janvier jusqu'à Septembre 2026 »."""
        texte = libelle_mois(self.mois)
        return (
            f"en cumul depuis janvier jusqu'à {texte}" if self.cumul else f"sur {texte}"
        )

    @property
    def dernier_publie(self) -> str:
        return self.mois_publies[-1] if self.mois_publies else ""

    @property
    def annee(self) -> str:
        return self.mois[:4]

    @property
    def numero_mois(self) -> int:
        return int(self.mois[5:7])

    @property
    def anterieurs(self) -> tuple[str, ...]:
        """Mois publiés de l'année de `M` strictement antérieurs à `M` (base de la moyenne)."""
        return tuple(
            m for m in self.mois_publies if m[:4] == self.annee and m < self.mois
        )

    @property
    def premier_publie(self) -> bool:
        """Aucun mois publié de la table, toutes années confondues, n'est antérieur à `M` (SPEC-0011 CA-58)."""
        return not any(m < self.mois for m in self.mois_publies)

    @property
    def precedent_publie(self) -> str | None:
        """Le mois calendaire qui précède `M`, s'il est publié (décembre de l'année précédente en janvier)."""
        precedent = mois_precedent(self.mois)
        return precedent if precedent in self.mois_publies else None


def periode(
    mois: str,
    cumul: bool,
    mois_publies: Iterable[str],
    mois_non_publies: Iterable[str],
) -> Periode:
    publies = tuple(sorted(set(mois_publies)))
    if cumul:
        debut = f"{mois[:4]}-01"
        inclus = tuple(m for m in publies if debut <= m <= mois)
        non_publies = tuple(
            sorted(m for m in set(mois_non_publies) if debut <= m <= mois)
        )
    else:
        inclus, non_publies = (mois,), ()
    return Periode(mois, cumul, inclus, non_publies, publies)


def de_la_periode(
    lignes: Sequence[LignePublique], mois: Iterable[str]
) -> list[LignePublique]:
    retenus = set(mois)
    return [ligne for ligne in lignes if ligne.annee_mois in retenus]


def total(ligne: LignePublique) -> float:
    return ligne.jh_interne + ligne.jh_at


def somme(lignes: Iterable[LignePublique]) -> float:
    return math.fsum(total(ligne) for ligne in lignes)


def par_mois(
    lignes: Iterable[LignePublique],
    retenir: Callable[[LignePublique], bool] = lambda _: True,
) -> dict[str, float]:
    """Total JH par mois des lignes retenues."""
    valeurs: dict[str, list[float]] = defaultdict(list)
    for ligne in lignes:
        if retenir(ligne):
            valeurs[ligne.annee_mois].append(total(ligne))
    return {m: math.fsum(v) for m, v in valeurs.items()}


# --- Diapositive 1 : titre --------------------------------------------------------------------------


@dataclass(frozen=True)
class ChiffresTitre:
    total_jh: float
    projets_suivis: int
    alertes: int


def projets_distincts(lignes: Iterable[LignePublique]) -> set[str]:
    """Projets de la Vue Projet : `cle_projet` des lignes de catégorie `Projets`."""
    return {
        ligne.cle_projet
        for ligne in lignes
        if ligne.categorie == CATEGORIE_PROJETS and ligne.cle_projet
    }


def chiffres_titre(
    lignes_periode: Sequence[LignePublique], indicateurs: Indicateurs
) -> ChiffresTitre:
    return ChiffresTitre(
        total_jh=somme(lignes_periode),
        projets_suivis=len(projets_distincts(lignes_periode)),
        alertes=sum(
            lp.alerte in (ALERTE_SANS_SAISIE, ALERTE_INACTIF)
            for lp in indicateurs.lignes_projet
        ),
    )


# --- Diapositive 2 : CDV ----------------------------------------------------------------------------


@dataclass(frozen=True)
class BarreCdv:
    parent: str
    libelle: str
    jh_interne: float
    jh_at: float

    @property
    def total(self) -> float:
        return self.jh_interne + self.jh_at


@dataclass(frozen=True)
class ChiffresCdv:
    barres: list[BarreCdv]
    """Parents de CDV de total non nul, dans l'ordre `ordre_parent`, libellés « CDV <n> »."""
    socles: float
    autres: float
    """Focus CDV 8 : socles et autres activités."""

    @property
    def total(self) -> float:
        return math.fsum(b.total for b in self.barres)


def chiffres_cdv(lignes_periode: Sequence[LignePublique]) -> ChiffresCdv:
    """Barres « JH par CDV » et Focus CDV 8 de la Vue CDV ; les Parents de CDV sont rangés comme par
    `ordre_parent` (numéro de CDV, puis libellé replié)."""
    internes: dict[str, list[float]] = defaultdict(list)
    ats: dict[str, list[float]] = defaultdict(list)
    numeros: dict[str, int] = {}
    socles: list[float] = []
    autres: list[float] = []
    for ligne in lignes_periode:
        if ligne.cdv is None:
            continue
        internes[ligne.parent].append(ligne.jh_interne)
        ats[ligne.parent].append(ligne.jh_at)
        numeros.setdefault(ligne.parent, ligne.cdv)
        if ligne.cdv == CDV_FOCUS:
            (socles if ligne.socle else autres).append(total(ligne))
    barres = [
        BarreCdv(
            parent,
            f"CDV {numeros[parent]}",
            math.fsum(internes[parent]),
            math.fsum(ats[parent]),
        )
        for parent in sorted(numeros, key=lambda p: (numeros[p], replier(p), p))
    ]
    return ChiffresCdv(
        [b for b in barres if not est_nul(b.total)],
        math.fsum(socles),
        math.fsum(autres),
    )


# --- Diapositive 3 : groupes d'activité -------------------------------------------------------------

_RANG_GROUPE = {GROUPE_CDV: 0} | {
    groupe: rang for rang, (groupe, _) in enumerate(GROUPES_ACTIVITE, start=1)
}


def libelle_groupe(ligne: LignePublique) -> str:
    return ligne.groupe_activite or NON_CLASSE


def rang_groupe(groupe: str) -> tuple[int, str]:
    return (_RANG_GROUPE.get(groupe, len(_RANG_GROUPE)), groupe)


@dataclass(frozen=True)
class Part:
    libelle: str
    valeur: float


def chiffres_activites(lignes_periode: Sequence[LignePublique]) -> list[Part]:
    """Une part par groupe de total non nul, dans l'ordre de la table des groupes, « Non classé » en dernier."""
    valeurs: dict[str, list[float]] = defaultdict(list)
    for ligne in lignes_periode:
        valeurs[libelle_groupe(ligne)].append(total(ligne))
    parts = [
        Part(groupe, math.fsum(valeurs[groupe]))
        for groupe in sorted(valeurs, key=rang_groupe)
    ]
    return [p for p in parts if not est_nul(p.valeur)]


def dominante(parts: Sequence[Part]) -> Part | None:
    """La plus grande part ; à égalité, la première dans l'ordre d'affichage."""
    if not parts:
        return None
    return max(parts, key=lambda p: p.valeur)


# --- Diapositive 4 : projets ------------------------------------------------------------------------

LIBELLES_CLASSIFICATION = (HORS_SOCLE, PRARCH)


@dataclass(frozen=True)
class ChiffresProjets:
    projets: int
    consomme_interne: float
    consomme_at: float
    etudes: int
    termines: float
    inactifs: int
    sans_saisie: int
    nombre: list[Part]
    """Répartition du nombre de projets : Hors Socle, PRARCH, puis Non classé s'il n'est pas nul."""
    consomme_parts: list[Part]
    """Répartition du consommé (JH), mêmes parts."""

    @property
    def consomme(self) -> float:
        return self.consomme_interne + self.consomme_at


def etudes_distinctes(lignes: Iterable[LignePublique]) -> set[str]:
    return {ligne.etude for ligne in lignes if ligne.etude}


def chiffres_projets(
    lignes_periode: Sequence[LignePublique], indicateurs: Indicateurs
) -> ChiffresProjets:
    projets = [
        ligne
        for ligne in lignes_periode
        if ligne.categorie == CATEGORIE_PROJETS and ligne.cle_projet
    ]
    cles: dict[str, set[str]] = defaultdict(set)
    jh_classes: dict[str, list[float]] = defaultdict(list)
    for ligne in projets:
        classe = ligne.classification or NON_CLASSE
        cles[classe].add(ligne.cle_projet)
        jh_classes[classe].append(total(ligne))
    nombre = [Part(c, float(len(cles.get(c, ())))) for c in LIBELLES_CLASSIFICATION]
    consomme = [
        Part(c, math.fsum(jh_classes.get(c, []))) for c in LIBELLES_CLASSIFICATION
    ]
    if cles.get(NON_CLASSE):
        nombre.append(Part(NON_CLASSE, float(len(cles[NON_CLASSE]))))
    if not est_nul(math.fsum(jh_classes.get(NON_CLASSE, []))):
        consomme.append(Part(NON_CLASSE, math.fsum(jh_classes[NON_CLASSE])))
    return ChiffresProjets(
        projets=len({ligne.cle_projet for ligne in projets}),
        consomme_interne=math.fsum(ligne.jh_interne for ligne in projets),
        consomme_at=math.fsum(ligne.jh_at for ligne in projets),
        etudes=len(etudes_distinctes(lignes_periode)),
        termines=somme(
            ligne for ligne in lignes_periode if ligne.categorie == CATEGORIE_TERMINES
        ),
        inactifs=sum(lp.alerte == ALERTE_INACTIF for lp in indicateurs.lignes_projet),
        sans_saisie=sum(
            lp.alerte == ALERTE_SANS_SAISIE for lp in indicateurs.lignes_projet
        ),
        nombre=nombre,
        consomme_parts=consomme,
    )


def projets_actifs(lignes: Iterable[LignePublique]) -> int:
    """Projets dont le consommé de la sélection est strictement positif (dynamique des notes)."""
    jh_projet: dict[str, list[float]] = defaultdict(list)
    for ligne in lignes:
        if ligne.categorie == CATEGORIE_PROJETS and ligne.cle_projet:
            jh_projet[ligne.cle_projet].append(total(ligne))
    return sum(round(math.fsum(v), 4) > 0 for v in jh_projet.values())


def regroupements_projets(lignes: Iterable[LignePublique]) -> dict[str, str]:
    """`cle_projet` → regroupement (Parent) qui porte le plus de JH, le premier alphabétique à égalité."""
    jh_parent: dict[str, dict[str, list[float]]] = defaultdict(
        lambda: defaultdict(list)
    )
    for ligne in lignes:
        if ligne.categorie == CATEGORIE_PROJETS and ligne.cle_projet:
            jh_parent[ligne.cle_projet][ligne.parent].append(total(ligne))
    return {
        cle: min(
            parents,
            key=lambda p: (-round(math.fsum(parents[p]), 6), replier(p), p),
        )
        for cle, parents in jh_parent.items()
    }


# --- Diapositive 5 : OBC ----------------------------------------------------------------------------


@dataclass(frozen=True)
class LigneObc:
    poste_obc: str
    libelle: str
    budgete: bool
    consomme: float
    budget: float | None
    prevision: float | None

    @property
    def ecart(self) -> float | None:
        return None if self.prevision is None else self.consomme - self.prevision


@dataclass(frozen=True)
class ChiffresObc:
    lignes: list[LigneObc]
    """Postes budgétés et postes non budgétés de consommé non nul, par consommé décroissant."""
    hors_socle: LigneObc | None
    """Poste hors socle, s'il a des lignes sur la période."""
    budget_total: float
    prorata: float
    budget_present: bool

    @property
    def budgetes(self) -> list[LigneObc]:
        return [ligne for ligne in self.lignes if ligne.budgete]

    @property
    def consomme_suivi(self) -> float:
        return math.fsum(ligne.consomme for ligne in self.budgetes)

    @property
    def prevision(self) -> float:
        return self.budget_total * self.prorata

    @property
    def consomme_hors_socle(self) -> float:
        return 0.0 if self.hors_socle is None else self.hors_socle.consomme

    @property
    def sans_budget(self) -> list[LigneObc]:
        return [ligne for ligne in self.lignes if not ligne.budgete]


def chiffres_obc(
    lignes_periode: Sequence[LignePublique],
    budget: Sequence[LigneBudget],
    periode_presentee: Periode,
) -> ChiffresObc:
    """Postes de la Vue OBC sur la période (mois de l'année de `M` jusqu'à `M`, ou `M` seul)."""
    prorata = periode_presentee.numero_mois / 12 if periode_presentee.cumul else 1 / 12
    consommes: dict[str, list[float]] = defaultdict(list)
    for ligne in lignes_periode:
        consommes[ligne.poste_obc.strip()].append(total(ligne))
    mesure = {poste: math.fsum(v) for poste, v in consommes.items()}

    lignes: list[LigneObc] = []
    budgetes: set[str] = set()
    for ligne_budget in budget:
        poste = ligne_budget.objet_cout.strip()
        if poste in budgetes:
            continue
        budgetes.add(poste)
        lignes.append(
            LigneObc(
                poste,
                poste or LIBELLE_POSTE_VIDE,
                True,
                mesure.get(poste, 0.0),
                ligne_budget.budget_total,
                ligne_budget.budget_total * prorata,
            )
        )
    for poste in sorted(
        set(mesure) - budgetes - {HORS_SOCLE}, key=lambda p: (p == "", replier(p), p)
    ):
        if not est_nul(mesure[poste]):
            lignes.append(
                LigneObc(
                    poste, poste or LIBELLE_POSTE_VIDE, False, mesure[poste], None, None
                )
            )
    # Consommé décroissant ; à consommé égal, libellé croissant, comme la Vue OBC (SPEC-0011 CA-53).
    lignes.sort(
        key=lambda ligne: (
            -round(ligne.consomme, 6),
            replier(ligne.libelle),
            ligne.libelle,
        )
    )
    hors_socle = (
        LigneObc(HORS_SOCLE, LIBELLE_HORS_SOCLE, False, mesure[HORS_SOCLE], None, None)
        if HORS_SOCLE in mesure
        else None
    )
    return ChiffresObc(
        lignes=lignes,
        hors_socle=hors_socle,
        budget_total=math.fsum(b.budget for b in lignes if b.budget is not None),
        prorata=prorata,
        budget_present=bool(budgetes),
    )
