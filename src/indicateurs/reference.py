"""Non-régression croisée Python/JS (SPEC-0003 section 9, CA-35, CA-36).

Sur un jeu synthétique versionné ici (noms et identifiants fictifs), Python calcule les agrégats attendus
du moteur JS (SRV-011) pour un échantillon de filtres et de regroupements, et les écrit dans
`tests/js/donnees/reference_croisee.json`, versionné. Le test pytest échoue si ce fichier n'est pas à jour ;
le test `node --test` vérifie que le moteur retrouve chaque agrégat.

Régénérer le fichier, depuis la racine du dépôt :

    uv run python -m indicateurs.reference
"""

import json
import sys
from collections.abc import Sequence
from dataclasses import asdict, fields
from pathlib import Path

from indicateurs.embarque import Json, Valeur, encoder_table
from indicateurs.modele import LigneFaits

FICHIER = Path("tests") / "js" / "donnees" / "reference_croisee.json"


def _ligne(
    annee_mois: str,
    ident: str,
    pole: str,
    parent: str,
    cdv: int | None,
    groupe: str,
    activite: str,
    cle_projet: str,
    socle: bool,
    jh_interne: float,
    jh_at: float,
) -> LigneFaits:
    return LigneFaits(
        annee_mois=annee_mois,
        id_collaborateur=ident,
        nom=f"Fictif, {ident}",
        est_prestataire="_at_" in ident,
        pole=pole,
        parent=parent,
        cdv=cdv,
        groupe_activite=groupe,
        categorie="Projets" if cle_projet else "Autres activités",
        activite=activite,
        objet_cout=cle_projet or "OBJ-FICTIF",
        classification="",
        poste_obc=cle_projet or "OBJ-FICTIF",
        socle=socle,
        code_projet=cle_projet,
        cle_projet=cle_projet,
        etude="",
        jh_interne=jh_interne,
        jh_at=jh_at,
    )


JEU: tuple[LigneFaits, ...] = (
    _ligne("2026-08", "qaa_0001", "R.1.0.0", "PIN-1 Instance", None, "PIN", "P26-104 Lot 1", "P26-104", False, 2.5, 0.0),
    _ligne("2026-08", "qbb_0002", "R.1.0.0", "3 - Trois", 3, "CDV", "Cadrage", "", False, 1.25, 0.5),
    _ligne("2026-08", "qcc_at_0003", "R.2.1.0", "3 - Trois", 3, "CDV", "Cadrage", "", False, 0.0, 3.75),
    _ligne("2026-08", "qdd_0004", "R.2.1.0", "RI-1 Rituels", None, "Rituels internes opérationnels", "8-4 Socle commun", "", True, 0.75, 0.0),
    _ligne("2026-09", "qaa_0001", "R.1.0.0", "PIN-1 Instance", None, "PIN", "P26-104 Lot 2", "P26-104", False, -0.35, 0.0),
    _ligne("2026-09", "qaa_0001", "R.1.0.0", "RAF Exemple", None, "", "Divers", "", False, 1.1, 0.2),
    _ligne("2026-09", "qbb_0002", "R.10.0.0", "7 - Sept", 7, "CDV", "P26-200 Étude", "P26-200", False, 3.0, 0.0),
    _ligne("2026-09", "qcc_at_0003", "R.2.1.0", "7 - Sept", 7, "CDV", "P26-200 Étude", "P26-200", False, 0.0, 2.25),
    _ligne("2026-09", "qdd_0004", "R.2.1.0", "RI-1 Rituels", None, "Rituels internes opérationnels", "8-4 Socle commun", "", True, 0.5, -0.125),
    _ligne("2026-10", "qee_0005", "R.10.0.0", "PIN-2 Run", None, "PIN", "Exploitation", "", False, 0.0, 0.0),
    _ligne("2026-10", "qbb_0002", "R.1.0.0", "3 - Trois", 3, "CDV", "Cadrage", "", False, 4.2, 1.3),
)  # fmt: skip

REQUETES: tuple[dict[str, Json], ...] = (
    {"distincts": ["id_collaborateur", "cle_projet", "cdv"]},
    {"filtres": {"annee_mois": "2026-09"}, "distincts": ["id_collaborateur"]},
    {"filtres": {"pole": ["R.1.0.0", "R.10.0.0"]}},
    {"filtres": {"annee_mois": "2026-08", "pole": ["R.2.1.0"]}, "distincts": ["activite"]},
    {"filtres": {"cdv": [3, 7]}, "regrouper": ["parent"]},
    {"filtres": {"cdv": [None]}, "regrouper": ["groupe_activite"], "distincts": ["cle_projet"]},
    {"filtres": {"socle": True}, "regrouper": ["annee_mois"]},
    {"regrouper": ["annee_mois", "pole"], "distincts": ["id_collaborateur"]},
    {"filtres": {"est_prestataire": False}, "regrouper": ["cdv", "activite"]},
    {"filtres": {"annee_mois": "2031-01"}, "regrouper": ["pole"], "distincts": ["id_collaborateur"]},
)  # fmt: skip


def _retenue(ligne: dict[str, Valeur], filtres: dict[str, Json]) -> bool:
    for colonne, attendu in filtres.items():
        valeur = ligne[colonne]
        if isinstance(attendu, list):
            # Comparaison typée, comme `Set.has` en JS : `True` n'est pas `1`.
            if json.dumps(valeur) not in {json.dumps(a) for a in attendu}:
                return False
        elif json.dumps(valeur) != json.dumps(attendu):
            return False
    return True


def _mesures(
    lignes: Sequence[dict[str, Valeur]], a_compter: Sequence[str]
) -> dict[str, Json]:
    interne = 0.0
    at = 0.0
    for ligne in lignes:  # même ordre d'addition que le moteur JS
        interne += float(ligne["jh_interne"] or 0)
        at += float(ligne["jh_at"] or 0)
    return {
        "jh_interne": interne,
        "jh_at": at,
        "distincts": {
            c: len({json.dumps(lg[c]) for lg in lignes if lg[c] not in ("", None)})
            for c in a_compter
        },
    }


def agreger(
    table: Sequence[dict[str, Valeur]], requete: dict[str, Json]
) -> dict[str, Json]:
    """Agrégat attendu du moteur JS pour `requete` (même contrat que SRV-011)."""
    filtres = requete.get("filtres", {})
    regrouper = requete.get("regrouper", [])
    a_compter = requete.get("distincts", [])
    if (
        not isinstance(filtres, dict)
        or not isinstance(regrouper, list)
        or not isinstance(a_compter, list)
    ):
        raise TypeError("requête mal formée")
    colonnes_regroupees = [str(c) for c in regrouper]
    colonnes_comptees = [str(c) for c in a_compter]
    retenues = [lg for lg in table if _retenue(lg, filtres)]
    groupes: dict[str, list[dict[str, Valeur]]] = {}
    if colonnes_regroupees:
        for ligne in retenues:
            cle = json.dumps([ligne[c] for c in colonnes_regroupees])
            groupes.setdefault(cle, []).append(ligne)
    resultat_groupes: list[Json] = []
    for cle, membres in groupes.items():
        valeur_cle: Json = json.loads(cle)
        resultat_groupes.append(
            {"cle": valeur_cle} | _mesures(membres, colonnes_comptees)
        )
    return {"total": _mesures(retenues, colonnes_comptees), "groupes": resultat_groupes}


def reference_croisee() -> str:
    """Texte exact du fichier de référence versionné."""
    colonnes = [f.name for f in fields(LigneFaits)]
    table: list[dict[str, Valeur]] = [asdict(ligne) for ligne in JEU]
    contenu: dict[str, Json] = {
        "table": [dict(ligne) for ligne in table],
        "table_encodee": encoder_table(
            colonnes, [[lg[c] for c in colonnes] for lg in table]
        ),
        "agregats": [
            {"requete": requete, "resultat": agreger(table, requete)}
            for requete in REQUETES
        ],
    }
    return json.dumps(contenu, ensure_ascii=False, indent=1) + "\n"


def main(argv: Sequence[str] | None = None) -> int:
    """Écrit le fichier de référence (chemin relatif à la racine du dépôt, ou premier argument)."""
    arguments = list(sys.argv[1:] if argv is None else argv)
    chemin = Path(arguments[0]) if arguments else FICHIER
    chemin.parent.mkdir(parents=True, exist_ok=True)
    chemin.write_text(reference_croisee(), encoding="utf-8")
    sys.stdout.write(f"Fichier de référence écrit : {chemin}\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
