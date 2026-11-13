"""SPEC-0001, critères CA-57 et CA-58 : ce que le dépôt git contient (menaces M-9 et M-10).

Ce module n'importe pas le paquet `indicateurs` : ces critères portent sur le dépôt, pas sur le code.
"""

import subprocess
import tomllib
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent
EXEMPLE = RACINE / "config" / "bascules_pole.exemple.toml"


def _git(*arguments: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["git", *arguments],
        cwd=RACINE,
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )


# SPEC-0001 CA-57
def test_table_des_bascules_ignoree_et_exemple_suivi() -> None:
    # `git check-ignore` : code 0 si le chemin est ignoré, 1 sinon (le fichier réel n'est jamais lu).
    assert (
        _git("check-ignore", "-q", "--no-index", "config/bascules_pole.toml").returncode
        == 0
    )
    assert (
        _git(
            "check-ignore", "-q", "--no-index", "config/bascules_pole.exemple.toml"
        ).returncode
        == 1
    )
    assert EXEMPLE.is_file()
    regles = tomllib.loads(EXEMPLE.read_text(encoding="utf-8"))["regle"]
    assert isinstance(regles, list) and regles
    for regle in regles:
        assert set(regle) <= {"libelle", "pole_depart", "pole_arrivee", "identifiants"}
        assert {"pole_depart", "pole_arrivee", "identifiants"} <= set(regle)
        assert all(isinstance(i, str) for i in regle["identifiants"])


# SPEC-0001 CA-58
def test_aucun_classeur_suivi_par_git() -> None:
    suivis = _git("ls-files").stdout.splitlines()

    classeurs = [f for f in suivis if f.lower().endswith((".xlsx", ".xlsm"))]
    assert classeurs == []
