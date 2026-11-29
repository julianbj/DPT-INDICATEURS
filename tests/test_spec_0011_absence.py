"""SPEC-0011 : contrôle d'absence des mois non publiés de la présentation (section 6, CA-47 ; M-15, M-28,
décision n° 17 de `docs/securite/menaces.md`).

Jeu : `fabriques_site.jeu_mois_non_publie` — trois collaborateurs distincts en 2026-08 (publié), deux en
2026-09 (non publié, k = 3) ; la présentation demandée porte sur 2026-08. Variante `avec_mai=True` : 2026-05
publié en plus.

Double : `publique.composer_publique` (SRV-006) est remplacé **par attribut de module** ; la commande l'appelle
par `livrables.composer_publique_controlee` (docstring de `tests/conftest.py`, section SPEC-0011). Les lignes
publiques de 2026-09 viennent de la composition d'origine appelée avec un seuil de 2 : elles ont la forme
exacte de lignes publiques, et le contrôle d'égalité des totaux (limité aux mois publiés recalculés) les
laisse passer.

Interface supposée : la commande recalcule les mois non publiés depuis la table de faits nominative par la
fonction de `absence.py` (SRV-009), avant la composition des diapositives, et s'arrête avec un message
préfixé « Erreur : » sur la sortie d'erreur. Fonctionnalité non implémentée à l'écriture de ces tests : ils
échouent tant que le contrôle n'existe pas (la commande écrit aujourd'hui la présentation malgré le double).
"""

from collections.abc import Callable, Sequence
from dataclasses import replace
from pathlib import Path

import pytest
from fabriques import Execution, Jeu, construire
from fabriques_presentation import fichiers, lancer_presentation, nom_presentation
from fabriques_site import POLE_MOIS, equipe, jeu_mois_non_publie, saisie_mois

from indicateurs import publique
from indicateurs.modele import LigneFaits
from indicateurs.publique import TablePublique

NON_PUBLIE = "2026-09"
MOIS_DEMANDE = "2026-08"
EN_ECHEC = "Contrôle d'absence des mois non publiés en échec"
# Révision du 2026-11-24 (conclusion unique) : tout message d'arrêt se termine par cette phrase.
NON_GENEREE = "Aucune présentation n'est écrite."
ANCIENNE_CONCLUSION = "résentation non générée"

type Faussage = Callable[[Sequence[LigneFaits], TablePublique], TablePublique]

COMPOSER_PUBLIQUE = publique.composer_publique
"""SRV-006 d'origine, retenu à l'import : les doubles l'appellent sans se rappeler eux-mêmes."""


def _lignes_du_mois_non_publie(
    table: Sequence[LigneFaits],
) -> list[publique.LignePublique]:
    """Lignes publiques de 2026-09, telles que la composition les produirait si le mois était publié."""
    lignes = [
        lg for lg in COMPOSER_PUBLIQUE(table, 2).lignes if lg.annee_mois == NON_PUBLIE
    ]
    assert lignes, "le jeu ne produit aucune ligne publique de 2026-09 au seuil 2"
    return lignes


def _fausser_composition(
    monkeypatch: pytest.MonkeyPatch, faussage: Faussage
) -> list[TablePublique]:
    """Remplace `publique.composer_publique` ; rend les compositions faussées effectivement rendues."""
    originale = COMPOSER_PUBLIQUE
    rendues: list[TablePublique] = []

    def faussee(
        table: Sequence[LigneFaits], k: int = publique.SEUIL_EFFECTIF
    ) -> TablePublique:
        resultat = faussage(table, originale(table, k))
        rendues.append(resultat)
        return resultat

    monkeypatch.setattr(publique, "composer_publique", faussee)
    return rendues


def _lancer(tmp_path: Path, jeu: Jeu) -> tuple[Execution, Path]:
    chemins = construire(jeu, tmp_path / "sources")
    sortie = tmp_path / "sortie_test"
    return lancer_presentation(chemins, sortie, mois=MOIS_DEMANDE), sortie


def _assert_arret(
    execution: Execution, sortie: Path, rendues: list[TablePublique]
) -> str:
    assert rendues, (
        "publique.composer_publique n'a pas été appelé par attribut de module"
    )
    assert execution.code != 0, "le double n'a pas arrêté la commande"
    assert fichiers(sortie) == {}, sorted(fichiers(sortie))
    erreur = execution.erreur
    assert EN_ECHEC in erreur, erreur
    ligne = _ligne_en_echec(erreur)
    assert ligne.endswith(NON_GENEREE), ligne
    assert ANCIENNE_CONCLUSION not in erreur, erreur
    return erreur


def _ligne_en_echec(erreur: str) -> str:
    lignes = [lg for lg in erreur.splitlines() if EN_ECHEC in lg]
    assert len(lignes) == 1, erreur
    assert lignes[0].startswith("Erreur : "), lignes[0]
    return lignes[0].rstrip()


# SPEC-0011 CA-47
def test_composition_qui_garde_le_mois_non_publie_et_l_omet_de_la_liste_arrete_la_commande(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    def faussage(table: Sequence[LigneFaits], composee: TablePublique) -> TablePublique:
        return replace(
            composee,
            lignes=[*composee.lignes, *_lignes_du_mois_non_publie(table)],
            mois_non_publies=[m for m in composee.mois_non_publies if m != NON_PUBLIE],
        )

    rendues = _fausser_composition(monkeypatch, faussage)

    execution, sortie = _lancer(tmp_path, jeu_mois_non_publie())

    erreur = _assert_arret(execution, sortie, rendues)
    assert NON_PUBLIE in erreur, erreur
    assert any(lg.annee_mois == NON_PUBLIE for lg in rendues[-1].lignes)
    assert NON_PUBLIE not in rendues[-1].mois_non_publies


# SPEC-0011 CA-47 (témoin : sans le double, la même commande écrit la présentation)
def test_sans_double_la_commande_ecrit_la_presentation(tmp_path: Path) -> None:
    execution, sortie = _lancer(tmp_path, jeu_mois_non_publie())

    assert execution.code == 0, execution.erreur
    assert sorted(fichiers(sortie)) == [nom_presentation(MOIS_DEMANDE)]
    assert EN_ECHEC not in execution.tout


# SPEC-0011 CA-47 (section 6, premier cas : liste recalculée différente, mois non publié omis de la liste)
def test_liste_de_la_composition_sans_le_mois_non_publie_arrete_la_commande(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    # Lignes publiques inchangées (2026-09 écarté) : seule la liste diffère du recalcul.
    def faussage(table: Sequence[LigneFaits], composee: TablePublique) -> TablePublique:
        return replace(composee, mois_non_publies=[])

    rendues = _fausser_composition(monkeypatch, faussage)

    execution, sortie = _lancer(tmp_path, jeu_mois_non_publie())

    erreur = _assert_arret(execution, sortie, rendues)
    assert "ne correspond pas au recalcul" in erreur, erreur
    assert f"(mois {NON_PUBLIE})" in erreur, erreur
    assert all(lg.annee_mois != NON_PUBLIE for lg in rendues[-1].lignes)


# SPEC-0011 CA-47 (section 6, premier cas : liste recalculée différente, mois publié ajouté à la liste)
def test_liste_de_la_composition_avec_un_mois_publie_en_trop_arrete_la_commande(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    # 2026-05 est publié (trois collaborateurs) ; la composition le déclare non publié en plus de 2026-09.
    def faussage(table: Sequence[LigneFaits], composee: TablePublique) -> TablePublique:
        return replace(
            composee, mois_non_publies=sorted([*composee.mois_non_publies, "2026-05"])
        )

    rendues = _fausser_composition(monkeypatch, faussage)

    execution, sortie = _lancer(tmp_path, jeu_mois_non_publie(avec_mai=True))

    erreur = _assert_arret(execution, sortie, rendues)
    assert "ne correspond pas au recalcul" in erreur, erreur
    assert "2026-05" in erreur, erreur


# SPEC-0011 CA-47 (section 6, second cas : mois non publié dans les lignes transmises, liste exacte)
def test_lignes_transmises_contenant_le_mois_non_publie_arretent_la_commande(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    # La liste de la composition est exacte (2026-09) : seul le second contrôle peut arrêter la commande.
    def faussage(table: Sequence[LigneFaits], composee: TablePublique) -> TablePublique:
        return replace(
            composee, lignes=[*composee.lignes, *_lignes_du_mois_non_publie(table)]
        )

    rendues = _fausser_composition(monkeypatch, faussage)

    execution, sortie = _lancer(tmp_path, jeu_mois_non_publie())

    erreur = _assert_arret(execution, sortie, rendues)
    assert "les lignes publiques transmises à la présentation contiennent" in erreur, (
        erreur
    )
    assert f"le mois non publié {NON_PUBLIE}" in erreur, erreur
    assert rendues[-1].mois_non_publies == [NON_PUBLIE]


# SPEC-0011 CA-47 (section 6 : recalcul par la fonction d'`absence.py`, indépendant du code de SRV-006)
def test_recalcul_independant_de_publique_mois_non_publies(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    # Le calcul des mois non publiés de SRV-006 est faussé : la composition publie 2026-09 et le contrôle
    # d'égalité ne l'exclut plus. La page publique resterait bloquée par `absence.controler_absence`, qui ne
    # reprend pas ce code ; la présentation doit l'être aussi (même fonction que la page).
    appels: list[int] = []

    def aucun_mois_non_publie(
        table: Sequence[LigneFaits], k: int = publique.SEUIL_EFFECTIF
    ) -> list[str]:
        appels.append(k)
        return []

    monkeypatch.setattr(publique, "mois_non_publies", aucun_mois_non_publie)

    execution, sortie = _lancer(tmp_path, jeu_mois_non_publie())

    assert appels, "publique.mois_non_publies n'a pas été appelé par la composition"
    assert execution.code != 0, "le recalcul reprend le code de SRV-006"
    assert fichiers(sortie) == {}, sorted(fichiers(sortie))
    assert EN_ECHEC in execution.erreur, execution.erreur
    assert NON_PUBLIE in execution.erreur, execution.erreur
    assert _ligne_en_echec(execution.erreur).endswith(NON_GENEREE), execution.erreur


def _garder_et_omettre(mois: set[str]) -> Faussage:
    """Double de CA-47 : garde les lignes publiques des `mois` (seuil 2) et les omet de `mois_non_publies`."""

    def faussage(table: Sequence[LigneFaits], composee: TablePublique) -> TablePublique:
        ajoutees = [
            lg for lg in COMPOSER_PUBLIQUE(table, 2).lignes if lg.annee_mois in mois
        ]
        assert {lg.annee_mois for lg in ajoutees} == mois, (
            "le jeu ne produit pas ces mois au seuil 2"
        )
        return replace(
            composee,
            lignes=[*composee.lignes, *ajoutees],
            mois_non_publies=[m for m in composee.mois_non_publies if m not in mois],
        )

    return faussage


# SPEC-0011 CA-49
def test_deux_mois_en_cause_cites_tries_dans_le_message(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    jeu = jeu_mois_non_publie()
    a, b, _ = equipe(3)
    jeu.saisies += [
        saisie_mois(a, "2026-07", pole=POLE_MOIS, jh_interne=1.0),
        saisie_mois(b, "2026-07", pole=POLE_MOIS, jh_interne=1.0),
    ]
    rendues = _fausser_composition(
        monkeypatch, _garder_et_omettre({"2026-07", NON_PUBLIE})
    )

    execution, sortie = _lancer(tmp_path, jeu)

    erreur = _assert_arret(execution, sortie, rendues)
    assert "2026-07, 2026-09" in _ligne_en_echec(erreur), erreur


# SPEC-0011 CA-50
def test_controle_d_absence_avant_la_verification_du_mois_demande(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    rendues = _fausser_composition(monkeypatch, _garder_et_omettre({NON_PUBLIE}))
    chemins = construire(jeu_mois_non_publie(), tmp_path / "sources")
    sortie = tmp_path / "sortie_test"

    execution = lancer_presentation(chemins, sortie, mois=NON_PUBLIE)

    assert rendues
    assert execution.code != 0
    assert fichiers(sortie) == {}
    assert EN_ECHEC in execution.erreur, execution.erreur
    assert "n'est pas publié dans la version publique" not in execution.erreur
