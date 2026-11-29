"""Rapport et arrêt de la commande : tests complémentaires demandés par la revue de code.

Ils ne citent pas de critère d'acceptation : ils renforcent la couverture du rapport (libellés exacts,
au lieu de nombres cherchés n'importe où, qui peuvent se trouver dans une empreinte hexadécimale) et de
l'arrêt sur un contrôle en échec. Valeurs attendues tirées du jeu cohérent de fabriques.py.
"""

from pathlib import Path

import pytest
from fabriques import (
    PRESTA,
    Chemins,
    Jeu,
    construire,
    lancer,
    produire,
    regle,
    saisies_coherentes,
    sans_trace_python,
)

from indicateurs import generation, regles
from indicateurs.modele import CompteBascule, ErreurBloquante

# --- Arrêt de la commande quand un contrôle échoue --------------------------------------------------


@pytest.mark.parametrize("controle", ["controler_table", "controler_indicateurs"])
def test_commande_arretee_par_un_controle_en_echec(
    chemins: Chemins, monkeypatch: pytest.MonkeyPatch, controle: str
) -> None:
    def echouer(*_arguments: object) -> None:
        raise ErreurBloquante(f"Contrôle simulé en échec ({controle}).")

    monkeypatch.setattr(generation, controle, echouer)

    execution = lancer(chemins)

    assert execution.code != 0
    assert execution.erreur == f"Erreur : Contrôle simulé en échec ({controle}).\n"
    assert execution.sortie == ""
    assert sans_trace_python(execution.tout)


# --- Libellés exacts du rapport ----------------------------------------------------------------------


def _attendus_colonnes_reconstruites() -> dict[str, int]:
    """Comptes de classification, socle, code projet et étude, recalculés depuis le jeu cohérent."""
    retenues = [
        s
        for s in saisies_coherentes()
        if str(s["Nom"]).strip() and not regles.est_generique(str(s["Nom"]))
    ]
    assert len(retenues) == 8
    return {
        "classification": sum(
            bool(regles.classification(str(s["OBJET DE COÛT"]))) for s in retenues
        ),
        "socle": sum(regles.est_socle(str(s["Activité"])) for s in retenues),
        "code projet": sum(
            bool(regles.code_projet(str(s["Activité"]))) for s in retenues
        ),
        "étude": sum(bool(regles.etude(str(s["Activité"]))) for s in retenues),
    }


def test_rapport_libelles_exacts_sur_le_jeu_coherent(chemins: Chemins) -> None:
    colonnes = _attendus_colonnes_reconstruites()
    # Valeurs documentées par fabriques.saisies_coherentes, taches_coherentes et regles_coherentes.
    attendues = [
        "  lignes de données lues : 10",
        "  lignes vides ignorées : 1",
        "  lignes « Générique » exclues : 1 (JH interne 0.5, JH AT 0.25)",
        "  lignes de la table : 8",
        "  total JH interne : 10.25",
        "  total JH AT : 4",
        "  période : 2026-05 à 2026-09",
        "  collaborateurs distincts : 3",
        "  règle 1 (A.5.0.0 vers A.5.2.1) : 1 ligne reclassée",
        "  règle 2 (A.5.1.0 vers A.5.3.0) : 3 lignes reclassées",
        f"  classification : {colonnes['classification']}",
        f"  socle : {colonnes['socle']}",
        f"  code projet : {colonnes['code projet']}",
        f"  étude : {colonnes['étude']}",
        "  dernier mois des données : 2026-09",
        "  lignes projet : 4",
        "  lignes projet « sans saisie » : 1",
        "  lignes projet « inactif » : 1",
        "  lignes planif « sans aucune saisie » : 3",
        "  feuilles planif non convertibles : 0",
    ]

    execution = lancer(chemins)

    assert execution.code == 0, execution.erreur
    lignes = execution.sortie.splitlines()
    manquantes = [a for a in attendues if a not in lignes]
    assert manquantes == []


def test_comptes_de_colonnes_reconstruites_non_triviaux() -> None:
    # Garde-fou du test précédent : sur le jeu cohérent, chaque compte distingue au moins une ligne.
    colonnes = _attendus_colonnes_reconstruites()
    assert all(0 < n < 8 for n in colonnes.values()), colonnes


# --- Bascules : première règle applicable ------------------------------------------------------------


def test_premiere_regle_applicable_seule_appliquee(tmp_path: Path) -> None:
    jeu = Jeu(
        regles=[
            regle("A.5.0.0", "A.5.2.1", [PRESTA.ident]),
            regle("A.5.0.0", "A.5.9.9", [PRESTA.ident]),
        ]
    )
    chemins = construire(jeu, tmp_path / "sources")

    resultat = produire(chemins)
    execution = lancer(chemins)

    assert resultat.rapport.bascules == [
        CompteBascule(1, "A.5.0.0", "A.5.2.1", 1),
        CompteBascule(2, "A.5.0.0", "A.5.9.9", 0),
    ]
    poles = {f.pole for f in resultat.table if f.id_collaborateur == PRESTA.ident}
    assert poles == {"A.5.2.1"}
    lignes = execution.sortie.splitlines()
    assert "  règle 1 (A.5.0.0 vers A.5.2.1) : 1 ligne reclassée" in lignes
    assert "  règle 2 (A.5.0.0 vers A.5.9.9) : 0 ligne reclassée" in lignes
