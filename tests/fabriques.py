"""Fabriques de jeux synthétiques pour les tests d'acceptation de SPEC-0001 et SPEC-0002.

Tous les classeurs sont construits à la volée avec openpyxl dans un dossier temporaire (SPEC-0001,
menace M-10) : aucun classeur binaire n'est suivi par git. Noms et identifiants manifestement fictifs.
Les dates de modification et l'heure d'exécution sont fixées ici : aucun test ne lit l'horloge réelle
pour décider d'un résultat.
"""

import io
import json
import os
import random
import re
import zipfile
from collections.abc import Mapping, Sequence
from contextlib import redirect_stderr, redirect_stdout
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from indicateurs.modele import Resultat
from openpyxl import Workbook
from openpyxl.worksheet.worksheet import Worksheet

type Cellule = str | int | float | None
type ValeurToml = str | int | list[str] | list[int]

# --- Horloge et dates de modification fixées -------------------------------------------------------


def horodatage(annee: int, mois: int, jour: int, heure: int = 12) -> float:
    """Horodatage POSIX à midi UTC : la date locale est la même dans tous les fuseaux usuels."""
    return datetime(annee, mois, jour, heure, tzinfo=UTC).timestamp()


MAINTENANT = datetime(2026, 10, 10, 12, tzinfo=UTC)
MTIME_CHARGES = horodatage(2026, 10, 5)
MTIME_PLANIF = horodatage(2026, 10, 1)
MTIME_BUDGET = horodatage(2026, 10, 2)

NOM_CHARGES = "export_charges.xlsx"
NOM_PLANIF = "export_planif.xlsx"
NOM_BUDGET = "budget_obc.xlsx"

# --- Collaborateurs fictifs -------------------------------------------------------------------------


@dataclass(frozen=True)
class Personne:
    ident: str
    nom: str
    prenom: str
    email: str


DUPONT = Personne("dpj_0001", "Dupont, Jeanne", "Jeanne", "jeanne.dupont@exemple.test")
MARTIN = Personne("mpa_0002", "Martin, Paul", "Paul", "paul.martin@exemple.test")
PRESTA = Personne(
    "abc_at_0001", "Prestataire, abc_at_0001", "Zoé", "zoe.abc@exemple.test"
)
GENERIQUE = Personne(
    "gen_0001", "Générique, Ressource", "Ressource", "generique@exemple.test"
)

PERSONNES = (DUPONT, MARTIN, PRESTA, GENERIQUE)


def fragments_nominatifs(personnes: Sequence[Personne] = PERSONNES) -> list[str]:
    """Noms, mots de noms de trois lettres ou plus, identifiants, prénoms et courriels à ne jamais voir sortir."""
    fragments: set[str] = set()
    for p in personnes:
        fragments.update({p.ident, p.nom, p.email, p.prenom})
        fragments.update(m for m in re.split(r"[\s,]+", p.nom) if len(m) >= 3)
    # « Prestataire » et « Générique » sont des mots de règles métier, cités dans le rapport sous forme de
    # comptes (« lignes Générique exclues ») : ils ne désignent personne et restent permis.
    fragments -= {"Prestataire", "Générique", "Ressource"}
    return sorted(fragments)


# --- Fichier de charges -----------------------------------------------------------------------------

COLONNES_LUES = (
    "ANNEE",
    "MOIS",
    "OBJET DE COÛT",
    "Pôle Ogur",
    "Activité",
    "Parent",
    "ID",
    "Nom",
    "Nb JH interne",
    "Nb JH AT",
)

# Ordre d'un export Sciforma, colonnes personnelles et non lues comprises.
COLONNES_EXPORT = (
    "ANNEE",
    "MOIS",
    "ID",
    "Nom",
    "Prénom",
    "email",
    "Pôle Ogur",
    "Secteur",
    "OBJET DE COÛT",
    "Activité",
    "Activité CAEI",
    "Parent",
    "Nb JH interne",
    "Nb JH AT",
)


def saisie(
    qui: Personne = DUPONT,
    *,
    annee: Cellule = 2026.0,
    mois: Cellule = 9.0,
    objet_cout: Cellule = "ARCURB",
    pole: Cellule = "A.5.1.0",
    activite: Cellule = "Réunion d'équipe",
    parent: Cellule = "RI-1 Rituels",
    jh_interne: Cellule = 1.0,
    jh_at: Cellule = 0.0,
    ident: Cellule | None = None,
    nom: Cellule | None = None,
    secteur: Cellule = "Secteur fictif",
    activite_caei: Cellule = "CAEI fictive",
) -> dict[str, Cellule]:
    """Une ligne de l'export de charges, indexée par nom de colonne."""
    return {
        "ANNEE": annee,
        "MOIS": mois,
        "ID": qui.ident if ident is None else ident,
        "Nom": qui.nom if nom is None else nom,
        "Prénom": qui.prenom,
        "email": qui.email,
        "Pôle Ogur": pole,
        "Secteur": secteur,
        "OBJET DE COÛT": objet_cout,
        "Activité": activite,
        "Activité CAEI": activite_caei,
        "Parent": parent,
        "Nb JH interne": jh_interne,
        "Nb JH AT": jh_at,
    }


def ligne_vide(colonnes: Sequence[str] = COLONNES_EXPORT) -> dict[str, Cellule]:
    """Ligne dont toutes les cellules ne contiennent que des espaces (elle existe bien dans le fichier)."""
    return dict.fromkeys(colonnes, "   ")


# --- Écriture des classeurs -------------------------------------------------------------------------


def ecrire_classeur(
    chemin: Path, onglets: Mapping[str, Sequence[Sequence[Cellule]]]
) -> Path:
    """Écrit un classeur : un onglet par entrée, lignes écrites à partir de la ligne 1."""
    classeur = Workbook()
    defaut = classeur.active
    for titre, lignes in onglets.items():
        feuille: Worksheet = classeur.create_sheet(titre)
        for i, ligne in enumerate(lignes, start=1):
            for j, valeur in enumerate(ligne, start=1):
                if valeur is not None:
                    feuille.cell(row=i, column=j, value=valeur)
    if defaut is not None:
        classeur.remove(defaut)
    chemin.parent.mkdir(parents=True, exist_ok=True)
    classeur.save(chemin)
    return chemin


def lignes_tabulaires(
    colonnes: Sequence[str], enregistrements: Sequence[Mapping[str, Cellule]]
) -> list[list[Cellule]]:
    entete: list[Cellule] = list(colonnes)
    return [entete] + [[e.get(c) for c in colonnes] for e in enregistrements]


def ecrire_charges(
    chemin: Path,
    saisies: Sequence[Mapping[str, Cellule]],
    *,
    colonnes: Sequence[str] = COLONNES_EXPORT,
    onglet: str = "Sciforma",
    autres_onglets: Sequence[str] = (),
) -> Path:
    onglets: dict[str, Sequence[Sequence[Cellule]]] = {
        onglet: lignes_tabulaires(colonnes, saisies)
    }
    for autre in autres_onglets:
        onglets[autre] = [["Info"], ["sans objet"]]
    return ecrire_classeur(chemin, onglets)


# --- Fichier planif ---------------------------------------------------------------------------------

COLONNES_PLANIF = (
    "WBS",
    "Nom",
    "Début",
    "REF.Texte_OPC",
    "REF.Objet_de_cout",
    "Charge finale",
    "Fin",
)


def tache(
    wbs: Cellule,
    nom: Cellule,
    charge: Cellule,
    *,
    code: Cellule = "OPC-000",
    objet_cout: Cellule = "ARCURB",
) -> dict[str, Cellule]:
    return {
        "WBS": wbs,
        "Nom": nom,
        "Début": "01/01/2026",
        "REF.Texte_OPC": code,
        "REF.Objet_de_cout": objet_cout,
        "Charge finale": charge,
        "Fin": "31/12/2026",
    }


def ecrire_planif(
    chemin: Path,
    taches: Sequence[Mapping[str, Cellule]],
    *,
    colonnes: Sequence[str] = COLONNES_PLANIF,
    onglet: str = "Sciforma",
) -> Path:
    return ecrire_classeur(chemin, {onglet: lignes_tabulaires(colonnes, taches)})


# --- Budget OBC -------------------------------------------------------------------------------------

COLONNES_BUDGET = ("Objet de Coût", "JH INT", "JH EXT")


def ecrire_budget(
    chemin: Path,
    lignes: Sequence[tuple[Cellule, Cellule, Cellule]],
    *,
    colonnes: Sequence[str] = COLONNES_BUDGET,
    onglets_supplementaires: Sequence[str] = (),
) -> Path:
    onglets: dict[str, Sequence[Sequence[Cellule]]] = {
        "Feuil1": [list(colonnes)] + [list(ligne) for ligne in lignes]
    }
    for autre in onglets_supplementaires:
        onglets[autre] = [list(colonnes)]
    return ecrire_classeur(chemin, onglets)


# --- Table des bascules -----------------------------------------------------------------------------


def regle(
    depart: str,
    arrivee: str,
    identifiants: list[str],
    libelle: str = "Libellé confidentiel de test",
) -> dict[str, ValeurToml]:
    return {
        "libelle": libelle,
        "pole_depart": depart,
        "pole_arrivee": arrivee,
        "identifiants": identifiants,
    }


def _toml(valeur: ValeurToml) -> str:
    if isinstance(valeur, list):
        return "[" + ", ".join(_toml(v) for v in valeur) + "]"
    if isinstance(valeur, int):
        return str(valeur)
    return json.dumps(valeur, ensure_ascii=False)


def texte_bascules(regles: Sequence[Mapping[str, ValeurToml]]) -> str:
    morceaux: list[str] = []
    for r in regles:
        morceaux.append("[[regle]]")
        morceaux.extend(f"{cle} = {_toml(v)}" for cle, v in r.items())
        morceaux.append("")
    return "\n".join(morceaux)


# --- Jeu complet ------------------------------------------------------------------------------------


def saisies_coherentes() -> list[dict[str, Cellule]]:
    """Jeu cohérent : 10 lignes lues, 1 vide, 1 « Générique », 8 lignes dans la table (2026-05 à 2026-09).

    Totaux de la table : JH interne 10.25, JH AT 4.0. Lignes projet : P26-104 (saisies 2026-07 et 2026-09),
    « PXX-YYY Projet » (2026-08), P26-200 (sans saisie), P26-300 (dernière saisie 2026-05 : inactif).
    Collaborateurs distincts : 3. Bascules (voir regles_coherentes) : règle 1 → 1 ligne, règle 2 → 3 lignes.
    """
    return [
        saisie(
            DUPONT,
            mois=7.0,
            objet_cout="P26-104",
            activite="P26-104 Refonte du portail",
            parent="PIN-1 Instance",
            jh_interne=2.0,
        ),
        saisie(
            MARTIN,
            mois=9.0,
            pole="A.5.0.0",
            objet_cout="P26-104",
            activite="P26-104 Refonte du portail",
            parent="PIN-1 Instance",
            jh_interne=1.5,
        ),
        saisie(
            PRESTA,
            mois=8.0,
            pole="A.5.0.0",
            objet_cout="ARCH-PRARCH",
            activite="PXX-YYY Projet Alpha",
            parent="9 - Architecture transverse",
            jh_interne=0.0,
            jh_at=3.25,
        ),
        saisie(
            DUPONT,
            mois=9.0,
            activite="Pxxx-DAOS-01 Cadrage",
            parent="Activités post projets",
            jh_interne=0.5,
        ),
        saisie(
            MARTIN,
            mois=9.0,
            pole="A.5.0.0",
            activite="1-3 Étude de faisabilité",
            parent="RAF Exemple",
            jh_interne=1.25,
            jh_at=0.75,
        ),
        saisie(
            DUPONT,
            mois=8.0,
            activite="8-4 Socle commun",
            parent="RI-4 Gouvernance",
            jh_interne=4.0,
        ),
        saisie(
            GENERIQUE,
            mois=9.0,
            pole="A.5.0.0",
            activite="Réunion d'équipe",
            parent="RI-1 Rituels",
            jh_interne=0.5,
            jh_at=0.25,
        ),
        saisie(
            MARTIN,
            mois=9.0,
            pole="A.5.0.0",
            activite="P26-200 Projet dormant",
            parent="PIN-2 Dormant",
            jh_interne=0.0,
            jh_at=0.0,
        ),
        saisie(
            MARTIN,
            mois=5.0,
            pole="A.5.0.0",
            activite="P26-300 Ancien projet",
            parent="PIN-3 Ancien",
            jh_interne=1.0,
        ),
        ligne_vide(),
    ]


def taches_coherentes() -> list[dict[str, Cellule]]:
    """Planif cohérent : 3 feuilles « sans aucune saisie » (1.1, 2.1, 3.1), aucune non convertible."""
    return [
        tache(None, "Racine planif", 0),
        tache(None, "Seconde racine", 0),
        tache("1", "Programme Alpha", 10),
        tache("1.1", "Tâche alpha un", 0, code="OPC-011", objet_cout="ARCURB"),
        tache("1.2", "Tâche alpha deux", "12,50j", code="OPC-012"),
        tache("2", "Programme Beta", 0),
        tache(
            "2.1", "Tâche beta un", "0,00j", code="OPC-021", objet_cout="ARCH-PRARCH"
        ),
        tache("3.1", "Tâche orpheline", 0, code="OPC-031"),
    ]


def budget_coherent() -> list[tuple[Cellule, Cellule, Cellule]]:
    return [
        ("ARCURB", "300 JH", "150 JH"),
        ("ARCH-PRARCH", "200 JH", None),
        (None, "500 JH", "150 JH"),
    ]


def regles_coherentes() -> list[dict[str, ValeurToml]]:
    return [
        regle("A.5.0.0", "A.5.2.1", [PRESTA.ident], libelle="Libellé confidentiel un"),
        regle(
            "A.5.1.0", "A.5.3.0", [DUPONT.ident], libelle="Libellé confidentiel deux"
        ),
    ]


@dataclass
class Jeu:
    """Description d'une racine de sources complète ; chaque test en modifie une copie fraîche."""

    saisies: list[dict[str, Cellule]] = field(default_factory=saisies_coherentes)
    taches: list[dict[str, Cellule]] = field(default_factory=taches_coherentes)
    budget: list[tuple[Cellule, Cellule, Cellule]] = field(
        default_factory=budget_coherent
    )
    regles: list[dict[str, ValeurToml]] = field(default_factory=regles_coherentes)
    texte_bascules: str | None = (
        None  # remplace `regles` quand il est fourni (TOML invalide, etc.)
    )
    mtime_charges: float = MTIME_CHARGES
    mtime_planif: float = MTIME_PLANIF
    mtime_budget: float = MTIME_BUDGET


@dataclass(frozen=True)
class Chemins:
    racine: Path
    bascules: Path
    charges: Path
    planif: Path
    budget: Path


def construire(jeu: Jeu, racine: Path) -> Chemins:
    """Écrit `import_charges/`, `import_planif/`, `import_OBC/` et la table des bascules sous `racine`."""
    charges = ecrire_charges(racine / "import_charges" / NOM_CHARGES, jeu.saisies)
    planif = ecrire_planif(racine / "import_planif" / NOM_PLANIF, jeu.taches)
    budget = ecrire_budget(racine / "import_OBC" / NOM_BUDGET, jeu.budget)
    for chemin, mtime in (
        (charges, jeu.mtime_charges),
        (planif, jeu.mtime_planif),
        (budget, jeu.mtime_budget),
    ):
        os.utime(chemin, (mtime, mtime))
    bascules = racine / "config" / "bascules_test.toml"
    bascules.parent.mkdir(parents=True, exist_ok=True)
    texte = (
        jeu.texte_bascules
        if jeu.texte_bascules is not None
        else texte_bascules(jeu.regles)
    )
    bascules.write_text(texte, encoding="utf-8")
    return Chemins(racine, bascules, charges, planif, budget)


def fixer_mtime(chemin: Path, mtime: float) -> None:
    os.utime(chemin, (mtime, mtime))


# --- Exécution --------------------------------------------------------------------------------------


@dataclass(frozen=True)
class Execution:
    code: int
    sortie: str
    erreur: str

    @property
    def tout(self) -> str:
        return self.sortie + self.erreur


def lancer(
    chemins: Chemins, maintenant: datetime = MAINTENANT, bascules: Path | None = None
) -> Execution:
    """Lance la commande en processus et capture la sortie standard et la sortie d'erreur."""
    # Import à l'appel : le module d'aide se charge même tant que le paquet n'est pas implémenté.
    from indicateurs.commande import main

    sortie, erreur = io.StringIO(), io.StringIO()
    argv = [
        "--racine",
        str(chemins.racine),
        "--bascules",
        str(bascules or chemins.bascules),
    ]
    with redirect_stdout(sortie), redirect_stderr(erreur):
        code = main(argv, maintenant=maintenant)
    return Execution(code, sortie.getvalue(), erreur.getvalue())


def rapport_sans_pages(
    chemins: Chemins, maintenant: datetime = MAINTENANT
) -> Execution:
    """Rapport et avertissements tels que la commande les écrit, sans écrire de page (SPEC-0003).

    Appelle `generation.generer` (avertissements transmis au fil de l'eau, déjà masqués) puis
    `commande.ecrire_rapport` : le scan anti-fuite de la page publique n'intervient pas. Les avertissements
    sont préfixés comme par la commande. Lève ErreurBloquante sur anomalie bloquante de SPEC-0001/0002.
    """
    from indicateurs.commande import ecrire_rapport
    from indicateurs.generation import generer
    from indicateurs.masquage import visible

    sortie, erreur = io.StringIO(), io.StringIO()

    def avertir(message: str) -> None:
        erreur.write(f"Avertissement : {visible(message)}\n")

    resultat = generer(
        chemins.racine, chemins.bascules, maintenant=maintenant, avertir=avertir
    )
    ecrire_rapport(resultat.rapport, sortie)
    return Execution(0, sortie.getvalue(), erreur.getvalue())


def sans_page_ecrite(chemins: Chemins) -> bool:
    """Vrai si la commande n'a écrit aucun fichier dans `<racine>/sortie` (dossier par défaut)."""
    dossier = chemins.racine / "sortie"
    return not dossier.exists() or not any(p.is_file() for p in dossier.rglob("*"))


def produire(chemins: Chemins, maintenant: datetime = MAINTENANT) -> Resultat:
    """Appelle le service de génération et rend son résultat (lève ErreurBloquante sur anomalie)."""
    from indicateurs.generation import generer

    return generer(chemins.racine, chemins.bascules, maintenant=maintenant)


# --- Lecture des sorties ----------------------------------------------------------------------------


def contient_nombre(texte: str, valeur: float) -> bool:
    """Vrai si `texte` contient `valeur`, écrite avec un point ou une virgule décimale, zéros finaux admis.

    `10` correspond à « 10 », « 10.0 », « 10,00 » mais pas à « 10.01 » ni « 210 ».
    """
    rendu = f"{valeur:.6f}".rstrip("0").rstrip(".")
    entier, _, decimales = rendu.partition(".")
    if decimales:
        motif = re.escape(entier) + r"[.,]" + decimales + r"0*"
    else:
        motif = re.escape(entier) + r"(?:[.,]0+)?"
    return re.search(r"(?<![\d.,])" + motif + r"(?![.,]?\d)", texte) is not None


def fuites(texte: str, personnes: Sequence[Personne] = PERSONNES) -> list[str]:
    """Fragments nominatifs présents dans `texte`, casse ignorée."""
    bas = texte.casefold()
    return [f for f in fragments_nominatifs(personnes) if f.casefold() in bas]


def contient_entier_isole(texte: str, valeur: int) -> bool:
    return re.search(rf"(?<![\d.,]){valeur}(?![.,]?\d)", texte) is not None


def sans_trace_python(texte: str) -> bool:
    return "Traceback" not in texte and 'File "' not in texte


# --- Archives piégées (menaces M-4, M-5) ------------------------------------------------------------


def ajouter_membre(chemin: Path, nom: str, contenu: bytes, compression: int) -> None:
    with zipfile.ZipFile(chemin, "a", compression=compression) as archive:
        archive.writestr(zipfile.ZipInfo(nom), contenu, compress_type=compression)


def declarer_taille(chemin: Path, membre: str, taille: int) -> None:
    """Réécrit la taille décompressée déclarée d'un membre (en-tête local et répertoire central)."""
    donnees = bytearray(chemin.read_bytes())
    fin = donnees.rfind(b"PK\x05\x06")
    nb_entrees = int.from_bytes(donnees[fin + 10 : fin + 12], "little")
    position = int.from_bytes(donnees[fin + 16 : fin + 20], "little")
    nom = membre.encode()
    for _ in range(nb_entrees):
        long_nom = int.from_bytes(donnees[position + 28 : position + 30], "little")
        long_extra = int.from_bytes(donnees[position + 30 : position + 32], "little")
        long_comm = int.from_bytes(donnees[position + 32 : position + 34], "little")
        if bytes(donnees[position + 46 : position + 46 + long_nom]) == nom:
            donnees[position + 24 : position + 28] = taille.to_bytes(4, "little")
            local = int.from_bytes(donnees[position + 42 : position + 46], "little")
            donnees[local + 22 : local + 26] = taille.to_bytes(4, "little")
        position += 46 + long_nom + long_extra + long_comm
    chemin.write_bytes(bytes(donnees))


def octets_pseudo_aleatoires(taille: int) -> bytes:
    return random.Random(0).randbytes(taille)
