"""SPEC-0003 : non-régression croisée Python/JS (section 9) — CA-35, et partie Python de CA-19.

Le fichier `tests/js/donnees/reference_croisee.json` est produit par `indicateurs.reference.reference_croisee()`
et relu par `tests/js/moteur.test.js` (CA-19, CA-36). Les agrégats qu'il contient sont recalculés ici,
indépendamment, depuis sa table. Fonctionnalité non implémentée à l'écriture de ces tests : ils échouent tant
que le code n'existe pas.
"""

import importlib
import json
from collections import defaultdict

import pytest
from fabriques_site import RACINE_DEPOT, Json, decoder_table

from indicateurs.modele import LigneFaits

FICHIER = RACINE_DEPOT / "tests" / "js" / "donnees" / "reference_croisee.json"
COLONNES = list(LigneFaits.__dataclass_fields__)


def lire() -> Json:
    return json.loads(FICHIER.read_text(encoding="utf-8"))


def retenue(ligne: dict[str, Json], filtres: dict[str, Json]) -> bool:
    for colonne, attendu in filtres.items():
        valeur = ligne[colonne]
        if isinstance(attendu, list):
            if valeur not in attendu:
                return False
        elif valeur != attendu:
            return False
    return True


def distincts(lignes: list[dict[str, Json]], colonnes: list[str]) -> dict[str, int]:
    return {
        c: len({json.dumps(lg[c]) for lg in lignes if lg[c] not in ("", None)})
        for c in colonnes
    }


def agreger(table: list[dict[str, Json]], requete: dict[str, Json]) -> dict[str, Json]:
    """Agrégation de référence, écrite ici depuis SPEC-0003 section 8."""
    lignes = [lg for lg in table if retenue(lg, requete.get("filtres", {}))]
    a_compter: list[str] = requete.get("distincts", [])
    groupes: dict[str, list[dict[str, Json]]] = defaultdict(list)
    for ligne in lignes:
        if requete.get("regrouper"):
            groupes[json.dumps([ligne[c] for c in requete["regrouper"]])].append(ligne)

    def mesures(retenues: list[dict[str, Json]]) -> dict[str, Json]:
        return {
            "jh_interne": sum(lg["jh_interne"] for lg in retenues),
            "jh_at": sum(lg["jh_at"] for lg in retenues),
            "distincts": distincts(retenues, a_compter),
        }

    return {
        "total": mesures(lignes),
        "groupes": {cle: mesures(membres) for cle, membres in groupes.items()},
    }


# SPEC-0003 CA-35
def test_fichier_de_reference_a_jour() -> None:
    reference = importlib.import_module("indicateurs.reference")
    attendu: str = reference.reference_croisee()

    assert FICHIER.is_file(), (
        "fichier de référence absent : l'écrire avec reference_croisee()"
    )
    assert FICHIER.read_text(encoding="utf-8") == attendu, (
        "fichier de référence périmé : le régénérer avec indicateurs.reference.reference_croisee()"
    )


# SPEC-0003 CA-35
def test_reference_couvre_un_echantillon_et_ses_agregats_sont_justes() -> None:
    contenu = lire()
    table: list[dict[str, Json]] = contenu["table"]
    assert table and all(list(lg) == COLONNES for lg in table)
    requetes = [a["requete"] for a in contenu["agregats"]]
    filtres = [r.get("filtres", {}) for r in requetes]
    assert any(any(not isinstance(v, list) for v in f.values()) for f in filtres), (
        "égalité"
    )
    assert any(any(isinstance(v, list) for v in f.values()) for f in filtres), (
        "appartenance"
    )
    assert any(len(f) >= 2 for f in filtres), "plusieurs colonnes filtrées"
    assert any(len(r.get("regrouper", [])) == 1 for r in requetes)
    assert any(len(r.get("regrouper", [])) >= 2 for r in requetes)
    assert any(r.get("distincts") for r in requetes)

    for agregat in contenu["agregats"]:
        calcule = agreger(table, agregat["requete"])
        obtenu = agregat["resultat"]
        assert obtenu["total"]["jh_interne"] == pytest.approx(
            calcule["total"]["jh_interne"], abs=0.005
        )
        assert obtenu["total"]["jh_at"] == pytest.approx(
            calcule["total"]["jh_at"], abs=0.005
        )
        assert obtenu["total"].get("distincts", {}) == calcule["total"]["distincts"]
        groupes = {json.dumps(g["cle"]): g for g in obtenu["groupes"]}
        assert sorted(groupes) == sorted(calcule["groupes"]), agregat["requete"]
        for cle, groupe in groupes.items():
            assert groupe["jh_interne"] == pytest.approx(
                calcule["groupes"][cle]["jh_interne"], abs=0.005
            )
            assert groupe["jh_at"] == pytest.approx(
                calcule["groupes"][cle]["jh_at"], abs=0.005
            )
            assert groupe.get("distincts", {}) == calcule["groupes"][cle]["distincts"]


# SPEC-0003 CA-19
def test_table_encodee_de_reference_restituee_a_l_identique() -> None:
    contenu = lire()
    table: list[dict[str, Json]] = contenu["table"]

    assert decoder_table(contenu["table_encodee"]) == table
    assert any(lg["socle"] is True for lg in table) and any(
        lg["socle"] is False for lg in table
    )
    assert any(
        lg["jh_interne"] < 0 and lg["jh_interne"] != int(lg["jh_interne"])
        for lg in table
    )
