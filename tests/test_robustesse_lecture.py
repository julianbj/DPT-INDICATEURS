"""Robustesse de la lecture des classeurs : tests de régression issus des revues de code et de sécurité.

Ces tests ne citent pas de critère d'acceptation : ils verrouillent des correctifs (menaces M-4, M-5, M-7
de docs/securite/menaces.md). Classeurs synthétiques construits à la volée (fabriques.py), retouchés au
niveau de l'archive quand openpyxl ne sait pas écrire le défaut voulu.
"""

import builtins
import hashlib
import io
import math
import re
import zipfile
from collections.abc import Callable
from pathlib import Path

import pytest
from fabriques import (
    MARTIN,
    NOM_BUDGET,
    NOM_CHARGES,
    NOM_PLANIF,
    Chemins,
    Jeu,
    budget_coherent,
    construire,
    fixer_mtime,
    lancer,
    produire,
    saisie,
    sans_trace_python,
    tache,
    taches_coherentes,
)
from openpyxl import load_workbook

from indicateurs import budget, charges, generation, planif
from indicateurs.classeurs import CELLULES_MAX, controler_archive
from indicateurs.modele import ErreurBloquante
from indicateurs.selection import date_modification

FEUILLE = "xl/worksheets/sheet1.xml"
SENTINELLE = 4242.4242
"""Valeur numérique écrite par openpyxl puis remplacée dans le XML de la feuille."""


def reecrire_membre(
    chemin: Path, membre: str, transformer: Callable[[bytes], bytes]
) -> None:
    """Reconstruit l'archive en appliquant `transformer` au contenu d'un membre ; date conservée."""
    tampon = io.BytesIO()
    mtime = chemin.stat().st_mtime
    with (
        zipfile.ZipFile(chemin) as source,
        zipfile.ZipFile(tampon, "w", zipfile.ZIP_DEFLATED) as cible,
    ):
        for info in source.infolist():
            contenu = source.read(info)
            if info.filename == membre:
                nouveau = transformer(contenu)
                assert nouveau != contenu, "la retouche n'a rien changé"
                contenu = nouveau
            cible.writestr(info, contenu)
    chemin.write_bytes(tampon.getvalue())
    fixer_mtime(chemin, mtime)


def remplacer_sentinelle(chemin: Path, valeur: str) -> None:
    reecrire_membre(
        chemin,
        FEUILLE,
        lambda xml: xml.replace(
            f"<v>{SENTINELLE}</v>".encode(), f"<v>{valeur}</v>".encode()
        ),
    )


def forger_entete(chemin: Path, membre: str, *, drapeaux: int, methode: int) -> None:
    """Réécrit, pour un membre, les drapeaux et la méthode de compression des deux en-têtes zip."""
    donnees = bytearray(chemin.read_bytes())
    fin = donnees.rfind(b"PK\x05\x06")
    nb_entrees = int.from_bytes(donnees[fin + 10 : fin + 12], "little")
    position = int.from_bytes(donnees[fin + 16 : fin + 20], "little")
    nom = membre.encode()
    trouve = False
    for _ in range(nb_entrees):
        long_nom = int.from_bytes(donnees[position + 28 : position + 30], "little")
        long_extra = int.from_bytes(donnees[position + 30 : position + 32], "little")
        long_comm = int.from_bytes(donnees[position + 32 : position + 34], "little")
        if bytes(donnees[position + 46 : position + 46 + long_nom]) == nom:
            trouve = True
            local = int.from_bytes(donnees[position + 42 : position + 46], "little")
            for debut in (position + 8, local + 6):  # drapeaux, puis méthode
                anciens = int.from_bytes(donnees[debut : debut + 2], "little")
                donnees[debut : debut + 2] = (anciens | drapeaux).to_bytes(2, "little")
                donnees[debut + 2 : debut + 4] = methode.to_bytes(2, "little")
        position += 46 + long_nom + long_extra + long_comm
    assert trouve, membre
    mtime = chemin.stat().st_mtime
    chemin.write_bytes(bytes(donnees))
    fixer_mtime(chemin, mtime)


# --- Borne de cellules (M-4) ------------------------------------------------------------------------


# M-4 : une seule cellule en XFD1048576 (fichier de quelques Ko) ferait parcourir 1,7·10¹⁰ positions.
def test_feuille_aux_dimensions_demesurees_arretee_avant_parcours(
    chemins: Chemins,
) -> None:
    classeur = load_workbook(chemins.charges)
    classeur["Sciforma"]["XFD1048576"] = "lointaine"
    classeur.save(chemins.charges)
    fixer_mtime(chemins.charges, Jeu().mtime_charges)
    assert chemins.charges.stat().st_size < 100_000

    execution = lancer(chemins)

    assert execution.code != 0
    # SPEC-0001 CA-62 et CA-68 (révision du 2026-11-24) : message neutre, rôle de la source sans nom de fichier.
    assert "fichier de charges" in execution.erreur
    assert NOM_CHARGES not in execution.erreur
    # Borne citée avec ou sans séparateur de milliers (la spec l'écrit « 10 000 000 »).
    chiffres = re.sub(r"(?<=\d)[\s  .](?=\d{3}\b)", "", execution.erreur)
    assert str(CELLULES_MAX) in chiffres, execution.erreur
    assert execution.sortie == ""
    assert sans_trace_python(execution.tout)


# M-4 : même borne sur les deux autres classeurs.
@pytest.mark.parametrize("source", ["planif", "budget"])
def test_borne_de_cellules_sur_planif_et_budget(chemins: Chemins, source: str) -> None:
    chemin = chemins.planif if source == "planif" else chemins.budget
    classeur = load_workbook(chemin)
    classeur.worksheets[0]["XFD1048576"] = "lointaine"
    classeur.save(chemin)

    execution = lancer(chemins)

    assert execution.code != 0
    # SPEC-0001 CA-62 et CA-68 : message neutre.
    role = "fichier planif" if source == "planif" else "fichier budget"
    assert role in execution.erreur
    assert chemin.name not in execution.erreur
    assert sans_trace_python(execution.tout)


# M-4 : la dimension déclarée par la feuille est ignorée (défaut connu des exports) : toutes les lignes
# réellement présentes sont lues.
def test_dimension_de_feuille_erronee_ignoree(chemins: Chemins) -> None:
    reecrire_membre(
        chemins.charges,
        FEUILLE,
        lambda xml: re.sub(
            rb'<dimension ref="[^"]*"\s*/>', b'<dimension ref="A1:N2"/>', xml
        ),
    )

    rapport = produire(chemins).rapport

    assert rapport.lignes_lues == 10
    assert rapport.lignes_vides == 1
    assert rapport.lignes_table == 8


# --- Exceptions de lecture (M-5) --------------------------------------------------------------------


# M-5 : un membre déclaré chiffré (RuntimeError de zipfile) ou compressé par une méthode non gérée
# (NotImplementedError) ne produit ni trace Python ni exception non traitée.
@pytest.mark.parametrize(
    ("drapeaux", "methode", "exception"),
    [
        (0x1, zipfile.ZIP_DEFLATED, "RuntimeError"),
        (
            0x0,
            1,
            "NotImplementedError",
        ),  # méthode 1 (« shrink ») : non gérée par zipfile
    ],
)
def test_membre_chiffre_ou_compression_non_geree(
    chemins: Chemins, drapeaux: int, methode: int, exception: str
) -> None:
    forger_entete(
        chemins.charges, "xl/workbook.xml", drapeaux=drapeaux, methode=methode
    )

    execution = lancer(chemins)

    assert execution.code != 0
    # SPEC-0001 CA-51 et CA-68 : message neutre.
    assert "fichier de charges" in execution.erreur
    assert NOM_CHARGES not in execution.erreur
    assert exception in execution.erreur
    assert execution.sortie == ""
    assert sans_trace_python(execution.tout)


# M-5 : un texte de plus de 4 300 chiffres dans ANNEE ferait lever ValueError par int().
def test_annee_texte_demesure_refusee_proprement(tmp_path: Path) -> None:
    saisies = [saisie(MARTIN), saisie(MARTIN, annee="9" * 5000)]
    chemins = construire(Jeu(saisies=saisies), tmp_path / "sources")

    execution = lancer(chemins)

    assert execution.code != 0
    assert "ligne 3" in execution.erreur
    assert "« ANNEE »" in execution.erreur
    assert sans_trace_python(execution.tout)


# M-5 : une date de modification au-delà de l'an 9999 n'est pas représentable par datetime.
@pytest.mark.parametrize("mtime", [1e20, -1e20])
def test_date_de_modification_hors_plage(mtime: float) -> None:
    with pytest.raises(ErreurBloquante, match="fichier_test.*date de modification"):
        date_modification(mtime, "fichier_test")


# --- Valeurs non finies -----------------------------------------------------------------------------
# `<v>1e999</v>` est lu par openpyxl comme `inf`. `nan` ne peut pas venir d'un classeur par openpyxl (qui
# refuse `<v>nan</v>` à l'ouverture : ValueError, devenue erreur bloquante, voir M-5) ; il est vérifié
# directement sur les fonctions de conversion.


def test_nan_et_inf_non_convertibles() -> None:
    for brute in (math.nan, math.inf, -math.inf):
        assert charges._nombre(brute) is None
        assert budget._montant(brute) is None
        assert planif._charge(brute) is None


def test_nan_dans_le_xml_d_une_feuille_arrete_sans_trace(chemins: Chemins) -> None:
    reecrire_membre(
        chemins.charges,
        FEUILLE,
        lambda xml: re.sub(rb"<v>2</v>", b"<v>nan</v>", xml, count=1),
    )

    execution = lancer(chemins)

    assert execution.code != 0
    # SPEC-0001 CA-51 et CA-68 : message neutre.
    assert "fichier de charges" in execution.erreur
    assert NOM_CHARGES not in execution.erreur
    assert sans_trace_python(execution.tout)


@pytest.mark.parametrize("valeur", ["1e999", "-1e999"])
def test_jh_non_fini_arrete_la_lecture_des_charges(tmp_path: Path, valeur: str) -> None:
    saisies = [saisie(MARTIN), saisie(MARTIN, jh_interne=SENTINELLE)]
    chemins = construire(Jeu(saisies=saisies), tmp_path / "sources")
    remplacer_sentinelle(chemins.charges, valeur)

    execution = lancer(chemins)

    assert execution.code != 0
    assert "ligne 3, colonne « Nb JH interne » : nombre attendu" in execution.erreur
    assert sans_trace_python(execution.tout)


@pytest.mark.parametrize("valeur", ["1e999", "-1e999"])
def test_montant_budget_non_fini_arrete(tmp_path: Path, valeur: str) -> None:
    lignes_budget = budget_coherent()
    lignes_budget[0] = ("ARCURB", SENTINELLE, "150 JH")
    chemins = construire(Jeu(budget=lignes_budget), tmp_path / "sources")
    remplacer_sentinelle(chemins.budget, valeur)

    execution = lancer(chemins)

    assert execution.code != 0
    assert NOM_BUDGET in execution.erreur
    assert "colonne « JH INT » : montant non reconnu" in execution.erreur


def test_montant_budget_texte_de_chiffres_demesure_arrete(tmp_path: Path) -> None:
    lignes_budget = budget_coherent()
    lignes_budget[0] = ("ARCURB", "9" * 400 + " JH", "150 JH")  # float() rendrait inf
    chemins = construire(Jeu(budget=lignes_budget), tmp_path / "sources")

    execution = lancer(chemins)

    assert execution.code != 0
    assert "colonne « JH INT » : montant non reconnu" in execution.erreur


# Planif : une charge illisible n'arrête pas, elle écarte la feuille avec un avertissement (SPEC-0002) ;
# une charge non finie reçoit le même traitement, jamais celui d'une charge nulle.
@pytest.mark.parametrize("valeur", ["1e999", "-1e999", "texte"])
def test_charge_planif_non_finie_non_convertible(tmp_path: Path, valeur: str) -> None:
    taches = taches_coherentes()
    taches.append(
        tache("1.9", "Tâche non finie", SENTINELLE if valeur != "texte" else "9" * 400)
    )
    chemins = construire(Jeu(taches=taches), tmp_path / "sources")
    if valeur != "texte":
        remplacer_sentinelle(chemins.planif, valeur)

    resultat = produire(chemins)

    assert resultat.rapport.feuilles_non_convertibles == 1
    assert "1.9" not in [
        ligne.wbs for ligne in resultat.indicateurs.planif_sans_saisie.lignes
    ]
    assert all(
        math.isfinite(x)
        for p in resultat.indicateurs.lignes_projet
        for couple in p.jh_par_mois.values()
        for x in couple
    )


# --- Une seule lecture des octets (M-7, M-4) --------------------------------------------------------


# M-7 : un fichier remplacé après la sélection n'est pas lu ; empreinte et lecture portent sur les mêmes
# octets (avant correctif, le classeur était relu sur disque après l'empreinte et le contrôle d'archive).
def test_fichier_remplace_apres_selection_sans_effet(
    chemins: Chemins, monkeypatch: pytest.MonkeyPatch
) -> None:
    sources = (chemins.charges, chemins.planif, chemins.budget)
    attendues = {s.name: hashlib.sha256(s.read_bytes()).hexdigest() for s in sources}
    remplaces: list[str] = []

    def controler_puis_remplacer(contenu: bytes) -> None:
        controler_archive(contenu)
        # La source examinée est reconnue à l'empreinte des octets lus (les trois sources diffèrent).
        lue = hashlib.sha256(contenu).hexdigest()
        for source in sources:
            if attendues[source.name] == lue:
                source.write_bytes(b"PK\x03\x04 remplace apres selection")
                remplaces.append(source.name)

    monkeypatch.setattr(generation, "controler_archive", controler_puis_remplacer)

    resultat = produire(chemins)

    assert sorted(remplaces) == sorted(attendues)
    assert resultat.rapport.lignes_table == 8
    for source in resultat.rapport.sources.values():
        assert source.sha256 == attendues[source.chemin.name]


# M-7 : chaque fichier source et la table des bascules ne sont ouverts qu'une fois.
def test_chaque_fichier_ouvert_une_seule_fois(
    chemins: Chemins, monkeypatch: pytest.MonkeyPatch
) -> None:
    ouvertures: dict[str, int] = {}
    ouvrir_reel = builtins.open
    suivis = {NOM_CHARGES, NOM_PLANIF, NOM_BUDGET, chemins.bascules.name}

    def ouvrir_compte(fichier: object, *args: object, **kwargs: object) -> object:
        if isinstance(fichier, str | Path) and Path(fichier).name in suivis:
            nom = Path(fichier).name
            ouvertures[nom] = ouvertures.get(nom, 0) + 1
        return ouvrir_reel(fichier, *args, **kwargs)  # type: ignore[call-overload]  # relais transparent

    monkeypatch.setattr(builtins, "open", ouvrir_compte)
    monkeypatch.setattr(io, "open", ouvrir_compte)

    produire(chemins)

    assert ouvertures == dict.fromkeys(suivis, 1)


# M-7 : l'empreinte de la table des bascules est celle du contenu analysé.
def test_empreinte_des_bascules_du_contenu_analyse(chemins: Chemins) -> None:
    attendue = hashlib.sha256(chemins.bascules.read_bytes()).hexdigest()

    assert produire(chemins).rapport.sha256_bascules == attendue
