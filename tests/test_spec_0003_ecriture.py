"""SPEC-0003 : écriture des pages (section 1) — CA-67 à CA-69.

Échecs simulés (interface : docstring de `tests/conftest.py`, révision du 2026-11-13) :
- échec d'un remplacement : `os.replace` est remplacé par un double qui lève `OSError` quand la destination
  est la page nominative, et appelle le vrai `os.replace` sinon ;
- échec de l'écriture du premier fichier temporaire : `tempfile.mkstemp` est remplacé par un double qui
  crée bien le fichier temporaire, mais en rend un descripteur ouvert en lecture seule ; l'écriture qui suit
  échoue (`OSError`, EBADF), après la création du fichier, ce qui vérifie aussi son nettoyage.
Fonctionnalité non implémentée à l'écriture de ces tests : ils échouent tant que le code n'existe pas.
"""

import errno
import os
import stat
import tempfile
from pathlib import Path

import pytest
from fabriques import Chemins
from fabriques_site import bloc, fichiers, lancer_site, nom_page

NOMINATIF = nom_page("nominatif", "2026-09")
PUBLIC = nom_page("public", "2026-09")
ANCIEN_NOMINATIF = b"ancienne page nominative"
ANCIEN_PUBLIC = b"ancienne page publique"
PHRASE = "La page publique a été remplacée, la page nominative non."


def sortie_avec_anciennes_pages(tmp_path: Path) -> Path:
    """Dossier de sortie qui contient déjà les deux pages de 2026-09 d'une génération précédente."""
    sortie = tmp_path / "sortie_test"
    for relatif, contenu in ((NOMINATIF, ANCIEN_NOMINATIF), (PUBLIC, ANCIEN_PUBLIC)):
        (sortie / relatif).parent.mkdir(parents=True, exist_ok=True)
        (sortie / relatif).write_bytes(contenu)
    return sortie


# SPEC-0003 CA-67
def test_echec_du_remplacement_de_la_page_nominative(
    chemins: Chemins, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    sortie = sortie_avec_anciennes_pages(tmp_path)
    vrai_replace = os.replace
    destinations: list[str] = []

    def replace_defaillant(
        source: str | os.PathLike[str],
        destination: str | os.PathLike[str],
        **options: int | None,
    ) -> None:
        nom = Path(destination).name
        destinations.append(nom)
        if nom.endswith("_NOMINATIF.html"):
            raise OSError(
                errno.EIO, "échec simulé du remplacement (test)", str(destination)
            )
        vrai_replace(source, destination, **options)

    monkeypatch.setattr(os, "replace", replace_defaillant)

    execution = lancer_site(chemins, sortie)

    assert destinations == [Path(PUBLIC).name, Path(NOMINATIF).name], (
        "remplacements attendus : page publique, puis page nominative"
    )
    assert execution.code != 0
    apres = fichiers(sortie)
    assert sorted(apres) == sorted([NOMINATIF, PUBLIC]), (
        "aucun fichier temporaire ne reste"
    )
    assert apres[NOMINATIF] == ANCIEN_NOMINATIF
    assert apres[PUBLIC] != ANCIEN_PUBLIC
    assert bloc(apres[PUBLIC].decode("utf-8"))["version"] == "public"
    message = execution.erreur.replace("’", "'")
    assert PHRASE.replace("’", "'") in message, execution.erreur
    assert "aucune page n'est écrite" not in execution.tout.replace("’", "'").casefold()


# SPEC-0003 CA-68
def test_echec_de_l_ecriture_du_premier_fichier_temporaire(
    chemins: Chemins, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    sortie = sortie_avec_anciennes_pages(tmp_path)
    avant = fichiers(sortie)
    vrai_mkstemp = tempfile.mkstemp
    appels: list[str] = []

    def mkstemp_defaillant(
        suffix: str | None = None,
        prefix: str | None = None,
        dir: str | os.PathLike[str] | None = None,
        text: bool = False,
    ) -> tuple[int, str]:
        descripteur, nom = vrai_mkstemp(suffix, prefix, dir, text)
        appels.append(nom)
        if len(appels) > 1:
            return descripteur, nom
        os.close(descripteur)
        return os.open(nom, os.O_RDONLY), nom

    monkeypatch.setattr(tempfile, "mkstemp", mkstemp_defaillant)

    execution = lancer_site(chemins, sortie)

    assert appels, "fichiers temporaires non créés par tempfile.mkstemp"
    assert execution.code != 0
    assert fichiers(sortie) == avant
    assert not any(Path(nom).exists() for nom in appels), "fichier temporaire restant"


# SPEC-0003 CA-69
@pytest.mark.skipif(os.name != "posix", reason="droits POSIX seulement")
def test_pages_ecrites_avec_les_droits_0644(chemins: Chemins, tmp_path: Path) -> None:
    sortie = tmp_path / "sortie_test"

    execution = lancer_site(chemins, sortie)

    assert execution.code == 0, execution.erreur
    for relatif in (NOMINATIF, PUBLIC):
        droits = stat.S_IMODE((sortie / relatif).stat().st_mode)
        assert droits == 0o644, f"{relatif} : {oct(droits)}"
