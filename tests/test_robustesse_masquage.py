"""Masquage et affichage des textes issus des fichiers : tests de régression des revues de code et de
sécurité (menaces M-3, M-8 et M-13 de docs/securite/menaces.md). Ils ne citent pas de critère
d'acceptation.
"""

from pathlib import Path

import pytest
from fabriques import (
    DUPONT,
    MARTIN,
    NOM_BUDGET,
    NOM_PLANIF,
    Chemins,
    Jeu,
    construire,
    ecrire_budget,
    ecrire_planif,
    fixer_mtime,
    fuites,
    lancer,
    rapport_sans_pages,
    regle,
    saisie,
    saisies_coherentes,
    sans_page_ecrite,
    tache,
    taches_coherentes,
)
from fabriques_site import renforts

from indicateurs.masquage import MARQUEUR, Masqueur, visible

# --- Frontière de mot sur les lettres (M-3, M-13) ---------------------------------------------------


@pytest.fixture
def masqueur() -> Masqueur:
    return Masqueur(noms=[DUPONT.nom], identifiants=[DUPONT.ident])


# M-3, M-13 : un chiffre, `_` ou une ponctuation accolés au nom ne le protègent plus du masquage.
@pytest.mark.parametrize(
    "libelle",
    [
        "Suivi_Dupont",
        "Dupont2",
        "2024Dupont",
        "Accompagnement Dupont",
        "Dupont-Jeanne",
        "Revue (dupont)",
        "x_dpj_0001",
    ],
)
def test_nom_accole_a_un_chiffre_ou_un_souligne_masque(
    masqueur: Masqueur, libelle: str
) -> None:
    assert masqueur.masquer(libelle) == MARQUEUR


# M-3 : risque résiduel assumé (docstring de masquage.py) : un nom accolé à d'autres lettres n'est pas
# détecté, pour ne pas masquer les mots courants qui contiennent un nom.
@pytest.mark.parametrize(
    "libelle", ["Dupontel", "Suivi des prestataires", "RAF Exemple"]
)
def test_nom_accole_a_des_lettres_non_detecte(masqueur: Masqueur, libelle: str) -> None:
    assert masqueur.masquer(libelle) == libelle


# M-3 : de bout en bout, un `Parent` non classé « Suivi_Dupont » est masqué dans le rapport.
def test_parent_accole_a_un_souligne_masque_dans_le_rapport(tmp_path: Path) -> None:
    # Deux collaborateurs fictifs de plus en 2026-09 : le mois est publié (ADR-0006, k = 3), et le Parent
    # nominatif entre donc dans la page publique, où le scan doit l'arrêter.
    saisies = [
        saisie(MARTIN),
        saisie(MARTIN, parent="Suivi_Dupont"),
        saisie(DUPONT),
        *renforts(["2026-09"]),
    ]
    chemins = construire(Jeu(saisies=saisies, regles=[]), tmp_path / "sources")

    # Rapport tel que la commande l'écrit, sans passer par l'écriture des pages : depuis SPEC-0003, le
    # scan anti-fuite de la page publique arrête la commande sur ce jeu (CA-26).
    execution = rapport_sans_pages(chemins)

    assert f"  {MARQUEUR} : 1 ligne, 1 JH" in execution.sortie.splitlines()
    assert fuites(execution.tout) == []

    # SPEC-0003 : la commande s'arrête sans écrire de page et sans citer le nom en clair.
    commande = lancer(chemins)
    assert commande.code != 0
    assert sans_page_ecrite(chemins)
    assert "Suivi_Dupont" not in commande.tout
    assert fuites(commande.tout) == []


# --- Caractères de contrôle ---------------------------------------------------------------------------


def test_visible_remplace_les_caracteres_de_controle() -> None:
    assert (
        visible("a\nb\x1b[31mc\N{RIGHT-TO-LEFT OVERRIDE}d\te")
        == "a\\u000ab\\u001b[31mc\\u202ed\\u0009e"
    )
    assert visible("Réunion d'équipe — 1.2") == "Réunion d'équipe — 1.2"


# Une cellule ne peut pas contenir ESC (XML 1.0 l'interdit ; openpyxl refuse de l'écrire comme de le
# lire), mais un saut de ligne et les caractères de format (U+202E, inversion du sens d'affichage) y
# passent ; un nom de fichier peut contenir ESC.
RLO = "\N{RIGHT-TO-LEFT OVERRIDE}"


# Un `Parent` contenant un saut de ligne n'ajoute pas de ligne au rapport ; un nom de fichier contenant
# ESC n'envoie pas de séquence d'échappement au terminal.
def test_texte_avec_caracteres_de_controle_n_ajoute_pas_de_ligne(
    tmp_path: Path,
) -> None:
    temoin = construire(Jeu(regles=[]), tmp_path / "temoin")
    saisies = saisies_coherentes()
    # « RAF Exemple » est le seul Parent non classé du jeu cohérent.
    saisies[4] = saisie(
        MARTIN,
        mois=9.0,
        pole="A.5.0.0",
        activite="1-3 Étude de faisabilité",
        parent=f"RAF\nInjecté{RLO}",
        jh_interne=1.25,
        jh_at=0.75,
    )
    chemins = construire(Jeu(saisies=saisies, regles=[]), tmp_path / "sources")
    piege = chemins.charges.with_name("export\x1b[2J\nfaux.xlsx")
    chemins.charges.rename(piege)

    reference = lancer(temoin)
    execution = lancer(chemins)

    assert execution.code == 0, execution.erreur
    assert "\x1b" not in execution.tout
    assert RLO not in execution.tout
    lignes = execution.sortie.splitlines()
    assert len(lignes) == len(reference.sortie.splitlines())
    assert not any(ligne.startswith(("Injecté", "faux")) for ligne in lignes)
    assert "  RAF\\u000aInjecté\\u202e : 1 ligne, 2 JH" in lignes
    assert any(
        ligne.startswith("  charges : export\\u001b[2J\\u000afaux.") for ligne in lignes
    )


# Même protection pour les avertissements (libellé planif cité sur la sortie d'erreur).
def test_avertissement_avec_caracteres_de_controle_sur_une_ligne(
    tmp_path: Path,
) -> None:
    taches = taches_coherentes()
    taches.append(tache("1.8", f"Tâche\nAvertissement : faux{RLO}", "-"))
    chemins = construire(Jeu(taches=taches), tmp_path / "sources")

    execution = lancer(chemins)

    assert execution.code == 0, execution.erreur
    assert RLO not in execution.tout
    lignes = execution.erreur.splitlines()
    assert len(lignes) == 1
    assert lignes[0].startswith("Avertissement : ")
    assert "Tâche\\u000aAvertissement : faux\\u202e" in lignes[0]


# --- WBS, onglets et en-têtes passés par le masqueur (M-3, M-13) -------------------------------------


# M-13 : un WBS qui cite un collaborateur est masqué dans l'avertissement de charge non convertible.
def test_wbs_citant_un_collaborateur_masque(tmp_path: Path) -> None:
    taches = taches_coherentes()
    taches.append(tache("1.Dupont", "Tâche ordinaire", "-"))
    chemins = construire(Jeu(taches=taches), tmp_path / "sources")

    execution = lancer(chemins)

    assert execution.code == 0, execution.erreur
    assert f"feuille {MARQUEUR}" in execution.erreur
    assert fuites(execution.tout) == []


# M-3 : noms d'onglets du planif cités dans l'erreur « onglet absent ».
def test_onglet_du_planif_citant_un_collaborateur_masque(chemins: Chemins) -> None:
    ecrire_planif(chemins.planif, taches_coherentes(), onglet="Planning Dupont")
    fixer_mtime(chemins.planif, Jeu().mtime_planif)

    execution = lancer(chemins)

    assert execution.code != 0
    assert NOM_PLANIF in execution.erreur
    assert f"onglets présents : {MARQUEUR}" in execution.erreur
    assert fuites(execution.tout) == []


# M-3 : en-têtes du planif et du budget cités dans l'erreur « colonne manquante ».
def test_en_tete_du_planif_citant_un_collaborateur_masque(chemins: Chemins) -> None:
    colonnes = ("WBS", "Nom", "REF.Texte_OPC", "REF.Objet_de_cout", "Charge Dupont")
    ecrire_planif(chemins.planif, [], colonnes=colonnes)
    fixer_mtime(chemins.planif, Jeu().mtime_planif)

    execution = lancer(chemins)

    assert execution.code != 0
    assert "colonne(s) manquante(s) : Charge finale" in execution.erreur
    assert MARQUEUR in execution.erreur
    assert fuites(execution.tout) == []


def test_en_tete_du_budget_citant_un_collaborateur_masque(chemins: Chemins) -> None:
    ecrire_budget(
        chemins.budget,
        [("ARCURB", "300 JH", "150 JH")],
        colonnes=("Objet de Coût", "JH INT", "JH Dupont"),
    )
    fixer_mtime(chemins.budget, Jeu().mtime_budget)

    execution = lancer(chemins)

    assert execution.code != 0
    assert NOM_BUDGET in execution.erreur
    assert f"colonnes présentes : Objet de Coût, JH INT, {MARQUEUR}" in execution.erreur
    assert fuites(execution.tout) == []


# --- Pôles de la table des bascules (M-8) ------------------------------------------------------------


# M-8 : un chiffre Unicode pleine largeur (« A.５.0.0 ») est refusé, au lieu d'une règle valide qui ne
# reclasse rien.
@pytest.mark.parametrize("champ", ["pole_depart", "pole_arrivee"])
def test_pole_en_chiffres_pleine_largeur_refuse(tmp_path: Path, champ: str) -> None:
    poles = {"pole_depart": "A.5.0.0", "pole_arrivee": "A.5.2.1"}
    poles[champ] = "A.５.0.0"
    jeu = Jeu(regles=[regle(poles["pole_depart"], poles["pole_arrivee"], ["x_0001"])])
    chemins = construire(jeu, tmp_path / "sources")

    execution = lancer(chemins)

    assert execution.code != 0
    assert f"règle 1 : le champ « {champ} » doit être un pôle" in execution.erreur
