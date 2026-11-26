"""SPEC-0001, critères de sécurité CA-47 à CA-56 (menaces M-2 à M-8 de docs/securite/menaces.md)."""

import hashlib
import re
import subprocess
import sys
import zipfile
from pathlib import Path

import pytest
from fabriques import (
    DUPONT,
    MARTIN,
    NOM_BUDGET,
    NOM_CHARGES,
    Cellule,
    Chemins,
    Jeu,
    ValeurToml,
    ajouter_membre,
    construire,
    contient_entier_isole,
    contient_nombre,
    declarer_taille,
    ecrire_budget,
    fixer_mtime,
    fuites,
    lancer,
    octets_pseudo_aleatoires,
    produire,
    rapport_sans_pages,
    regle,
    saisie,
    sans_page_ecrite,
    sans_trace_python,
    texte_bascules,
)
from fabriques_site import renforts

MARQUEUR = "[libellé masqué : contient un nom]"


# SPEC-0001 CA-47
def test_regles_de_bascule_designees_par_rang_et_poles(chemins: Chemins) -> None:
    execution = lancer(chemins)
    rapport = produire(chemins).rapport

    assert execution.code == 0
    assert [(b.rang, b.pole_depart, b.pole_arrivee) for b in rapport.bascules] == [
        (1, "A.5.0.0", "A.5.2.1"),
        (2, "A.5.1.0", "A.5.3.0"),
    ]
    for pole in ("A.5.0.0", "A.5.2.1", "A.5.1.0", "A.5.3.0"):
        assert pole in execution.sortie
    assert "confidentiel" not in execution.tout.casefold()
    for ident in ("abc_at_0001", "dpj_0001"):
        assert ident not in execution.tout


# SPEC-0001 CA-48
@pytest.mark.parametrize(
    "libelle",
    [
        "Accompagnement Dupont",
        "Suivi JÉANNE équipe",
        "Revue dpj_0001",
        "Appui Martin, Paul",
    ],
)
def test_parent_non_classe_citant_une_personne_masque(
    tmp_path: Path, libelle: str
) -> None:
    saisies = [
        *Jeu().saisies,
        saisie(MARTIN, pole="A.5.0.0", parent=libelle, jh_interne=0.75),
        # Deux collaborateurs fictifs de plus en 2026-09 : le mois du Parent nominatif est publié
        # (ADR-0006, k = 3) et le Parent entre dans la page publique, où le scan doit l'arrêter.
        *renforts(["2026-09"]),
    ]
    chemins = construire(Jeu(saisies=saisies), tmp_path / "sources")

    # Rapport tel que la commande l'écrit, sans passer par l'écriture des pages : depuis SPEC-0003, le
    # scan anti-fuite de la page publique arrête la commande sur ce jeu (CA-26, CA-27).
    execution = rapport_sans_pages(chemins)
    rapport = produire(chemins).rapport

    masques = [p for p in rapport.parents_non_classes if p.libelle == MARQUEUR]
    assert len(masques) == 1
    assert masques[0].lignes == 1
    assert masques[0].jh == pytest.approx(0.75)
    assert libelle not in execution.tout
    assert MARQUEUR in execution.sortie
    assert contient_nombre(execution.sortie, 0.75)
    assert "RAF Exemple" in execution.sortie  # un libellé sans nom reste en clair

    # SPEC-0003 : la commande s'arrête sans écrire de page et sans citer le nom en clair.
    commande = lancer(chemins)
    assert commande.code != 0
    assert sans_page_ecrite(chemins)
    assert libelle not in commande.tout
    assert fuites(commande.tout) == []


# SPEC-0001 CA-48
def test_valeur_brute_citant_une_personne_masquee_dans_un_message(
    tmp_path: Path,
) -> None:
    saisies = [
        saisie(MARTIN, mois=8.0),
        saisie(MARTIN, mois=9.0),
        saisie(DUPONT, jh_interne="voir Martin"),
    ]
    chemins = construire(Jeu(saisies=saisies), tmp_path / "sources")

    execution = lancer(chemins)

    assert execution.code != 0
    assert MARQUEUR in execution.erreur
    assert "martin" not in execution.tout.casefold()


# SPEC-0001 CA-49
@pytest.mark.parametrize(
    ("colonne", "valeur"),
    [("Nb JH interne", "douze"), ("MOIS", 13), ("Activité", None)],
)
def test_erreur_sur_la_ligne_d_un_collaborateur_sans_le_citer(
    tmp_path: Path, colonne: str, valeur: Cellule
) -> None:
    fautive = saisie(
        DUPONT,
        objet_cout="OBJ-TEMOIN",
        activite="Activité témoin",
        parent="Parent témoin",
        pole="A.9.9.9",
    )
    fautive[colonne] = valeur
    chemins = construire(Jeu(saisies=[saisie(MARTIN), fautive]), tmp_path / "sources")

    execution = lancer(chemins)

    assert execution.code != 0
    assert fuites(execution.tout) == []
    cellules = ("OBJ-TEMOIN", "Activité témoin", "Parent témoin", "A.9.9.9")
    assert not all(c in execution.tout for c in cellules if c != valeur)


# SPEC-0001 CA-50
def test_taille_decompressee_excessive_arrete_avant_lecture(chemins: Chemins) -> None:
    # 3 Mo stockés, déclarés 210 Mo décompressés : taux voisin de 70, sous le seuil de 100.
    ajouter_membre(
        chemins.charges,
        "xl/media/remplissage.bin",
        octets_pseudo_aleatoires(3_000_000),
        zipfile.ZIP_STORED,
    )
    declarer_taille(chemins.charges, "xl/media/remplissage.bin", 210_000_000)
    fixer_mtime(chemins.charges, Jeu().mtime_charges)

    execution = lancer(chemins)

    # Révision du 2026-11-24 (messages neutres) : la source est nommée par son rôle, jamais par son fichier.
    assert execution.code != 0
    assert "fichier de charges" in execution.erreur
    assert NOM_CHARGES not in execution.tout
    assert re.search(r"(?<!\d)(210|200)", execution.erreur)  # 210 Mo, ou 200 Mio
    assert sans_trace_python(execution.tout)


# SPEC-0001 CA-50
def test_taux_de_compression_excessif_arrete_avant_lecture(chemins: Chemins) -> None:
    # 30 Mo de zéros compressés : taux de l'ordre de 1000, taille sous le seuil de 200 Mo.
    ajouter_membre(
        chemins.budget,
        "xl/media/remplissage.bin",
        bytes(30_000_000),
        zipfile.ZIP_DEFLATED,
    )
    fixer_mtime(chemins.budget, Jeu().mtime_budget)

    execution = lancer(chemins)

    assert execution.code != 0
    assert "fichier budget" in execution.erreur
    assert NOM_BUDGET not in execution.tout
    assert re.search(r"(?<!\d)(30|28)", execution.erreur)  # 30 Mo, ou 28,6 Mio
    assert sans_trace_python(execution.tout)


# SPEC-0001 CA-51
@pytest.mark.parametrize("defaut", ["texte renommé", "archive tronquée"])
def test_fichier_qui_n_est_pas_un_classeur_valide(
    chemins: Chemins, defaut: str
) -> None:
    if defaut == "texte renommé":
        chemins.charges.write_text("ANNEE;MOIS\n2026;9\n", encoding="utf-8")
    else:
        octets = chemins.charges.read_bytes()
        chemins.charges.write_bytes(octets[: len(octets) // 2])
    fixer_mtime(chemins.charges, Jeu().mtime_charges)

    execution = lancer(chemins)

    assert execution.code != 0
    assert "fichier de charges" in execution.erreur
    assert NOM_CHARGES not in execution.tout
    assert sans_trace_python(execution.tout)


# SPEC-0001 CA-51
def test_point_d_entree_reel_sans_trace_d_execution(chemins: Chemins) -> None:
    # Processus séparé : vérifie `python -m indicateurs`, sans capture en processus. Les dates de
    # modification du jeu sont passées : l'heure réelle n'influe pas sur le résultat attendu.
    chemins.charges.write_bytes(b"PK\x03\x04 archive tronquee")
    argv = ["--racine", str(chemins.racine), "--bascules", str(chemins.bascules)]

    termine = subprocess.run(
        [sys.executable, "-m", "indicateurs", *argv],
        capture_output=True,
        text=True,
        timeout=120,
        check=False,
    )

    assert termine.returncode != 0
    assert "fichier de charges" in termine.stderr
    assert NOM_CHARGES not in termine.stdout + termine.stderr
    assert sans_trace_python(termine.stdout + termine.stderr)


# SPEC-0001 CA-52
def test_formule_dans_une_colonne_lue_des_charges(tmp_path: Path) -> None:
    saisies = [saisie(MARTIN, mois=float(m)) for m in range(1, 6)]
    saisies.append(saisie(MARTIN, jh_interne="=1+1"))  # ligne Excel 7
    chemins = construire(Jeu(saisies=saisies), tmp_path / "sources")

    execution = lancer(chemins)

    assert execution.code != 0
    assert "fichier de charges" in execution.erreur
    assert NOM_CHARGES not in execution.tout
    assert contient_entier_isole(execution.erreur, 7)
    assert "Nb JH interne" in execution.erreur


# SPEC-0001 CA-52
def test_formule_dans_une_colonne_lue_du_budget(chemins: Chemins) -> None:
    budget: list[tuple[Cellule, Cellule, Cellule]] = [
        ("ARCURB", "300 JH", "150 JH"),
        ("ARCH-PRARCH", "=100+100", None),  # ligne Excel 3
    ]
    ecrire_budget(chemins.budget, budget)
    fixer_mtime(chemins.budget, Jeu().mtime_budget)

    execution = lancer(chemins)

    assert execution.code != 0
    assert "fichier budget" in execution.erreur
    assert NOM_BUDGET not in execution.tout
    assert contient_entier_isole(execution.erreur, 3)
    assert "JH INT" in execution.erreur


# SPEC-0001 CA-53
def test_rapport_donne_empreintes_periode_et_collaborateurs(chemins: Chemins) -> None:
    execution = lancer(chemins)
    rapport = produire(chemins).rapport

    assert execution.code == 0
    empreintes = {
        "charges": hashlib.sha256(chemins.charges.read_bytes()).hexdigest(),
        "planif": hashlib.sha256(chemins.planif.read_bytes()).hexdigest(),
        "budget_obc": hashlib.sha256(chemins.budget.read_bytes()).hexdigest(),
    }
    for cle, empreinte in empreintes.items():
        assert rapport.sources[cle].sha256 == empreinte
        assert empreinte in execution.sortie
    empreinte_bascules = hashlib.sha256(chemins.bascules.read_bytes()).hexdigest()
    assert rapport.sha256_bascules == empreinte_bascules
    assert empreinte_bascules in execution.sortie
    assert (rapport.premier_mois, rapport.dernier_mois) == ("2026-05", "2026-09")
    assert "2026-05" in execution.sortie and "2026-09" in execution.sortie
    assert rapport.collaborateurs_distincts == 3


# SPEC-0001 CA-55
@pytest.mark.parametrize(
    ("deuxieme_regle", "champ"),
    [
        ({"pole_arrivee": "A.5.3.0", "identifiants": ["dpj_0001"]}, "pole_depart"),
        ({"pole_depart": "A.5.1.0", "identifiants": ["dpj_0001"]}, "pole_arrivee"),
        ({"pole_depart": "A.5.1.0", "pole_arrivee": "A.5.3.0"}, "identifiants"),
        (
            {"pole_depart": "A.5.1.0", "pole_arrivee": "A.5.3.0", "identifiants": []},
            "identifiants",
        ),
        (
            {
                "pole_depart": "A.5.1",
                "pole_arrivee": "A.5.3.0",
                "identifiants": ["dpj_0001"],
            },
            "pole_depart",
        ),
        (
            {
                "pole_depart": "A.5.1.0",
                "pole_arrivee": "A5.3.0.x",
                "identifiants": ["dpj_0001"],
            },
            "pole_arrivee",
        ),
        (
            {
                "pole_depart": "A.5.1.0",
                "pole_arrivee": "A.5.3.0",
                "identifiants": [1001],
            },
            "identifiants",
        ),
        (
            {
                "pole_depart": "A.5.1.0",
                "pole_arrivee": "A.5.3.0",
                "identifiants": ["dpj_0001"],
                "commentaire": "x",
            },
            "commentaire",
        ),
    ],
)
def test_table_des_bascules_mal_formee_refusee(
    tmp_path: Path, deuxieme_regle: dict[str, ValeurToml], champ: str
) -> None:
    texte = texte_bascules(
        [regle("A.5.0.0", "A.5.2.1", ["abc_at_0001"]), deuxieme_regle]
    )
    chemins = construire(Jeu(texte_bascules=texte), tmp_path / "sources")

    execution = lancer(chemins)

    assert execution.code != 0
    assert contient_entier_isole(execution.erreur, 2)
    assert champ in execution.erreur
    assert sans_trace_python(execution.tout)


# SPEC-0001 CA-56
def test_identifiant_vise_absent_des_donnees_avertit_sans_le_citer(
    tmp_path: Path,
) -> None:
    absents = ["zzz_0404", "zzz_0405", "zzz_0406"]
    regles = [
        regle("A.5.0.0", "A.5.2.1", ["abc_at_0001"]),
        regle("A.5.1.0", "A.5.3.0", ["dpj_0001", *absents]),
    ]
    execution = lancer(construire(Jeu(regles=regles), tmp_path / "sources"))

    assert execution.code == 0
    assert contient_entier_isole(execution.erreur, 2)  # rang de la règle
    assert contient_entier_isole(execution.erreur, 3)  # identifiants absents
    for ident in absents:
        assert ident not in execution.tout


# SPEC-0001 CA-56
def test_aucun_avertissement_si_tous_les_identifiants_vises_sont_presents(
    chemins: Chemins,
) -> None:
    execution = lancer(chemins)

    assert execution.code == 0
    assert execution.erreur == ""
