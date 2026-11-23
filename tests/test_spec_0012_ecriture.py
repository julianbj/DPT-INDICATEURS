"""SPEC-0012 : écriture des fichiers individuels, du fichier de correspondance et de l'archive (section 8 ;
M-19, M-37, M-38, M-40, M-42) — CA-37, CA-38, CA-45 à CA-49.

Doubles : `tempfile.mkstemp` et `os.replace`, appelés par attribut de module (docstring de
`tests/fabriques_individuel.py`), sont remplacés pour simuler un échec d'écriture, de renommage ou une
interruption. Fonctionnalité non implémentée à l'écriture de ces tests : ils échouent tant que le code n'existe
pas.
"""

import errno
import hashlib
import os
import stat
import tempfile
from collections.abc import Callable
from pathlib import Path

import pytest
from fabriques import Cellule, Execution
from fabriques_individuel import (
    A1,
    A2,
    INTERNES,
    MOIS,
    NOM_A1,
    NOMS_INTERNES,
    PRESTA,
    TOUS,
    TYPES,
    fuites_de,
    individuels,
    jeu_base,
    jeu_non_publie,
    lancer_individuel,
    lignes_correspondance,
    lire_archive,
    mots_de_nom,
    nom_archive,
    nom_correspondance,
    nom_individuel,
    saisie_09,
    saisies_mois,
    sources,
)
from fabriques_site import fichiers, jeu


def _deposer(sortie: Path, relatif: str, contenu: bytes) -> None:
    chemin = sortie / relatif
    chemin.parent.mkdir(parents=True, exist_ok=True)
    chemin.write_bytes(contenu)


def _jeu_echec_a1() -> list[dict[str, Cellule]]:
    """Une activité de A1 qui cite le nom complet de A2, saisie en 2026-09 (non publié) : son scan échoue."""
    return [saisie_09(A1, activite=f"Point {A2.nom}")]


def _replace_defaillant(
    monkeypatch: pytest.MonkeyPatch,
    cible: Callable[[Path], bool],
    exception: Callable[[Path], BaseException],
) -> list[str]:
    """Remplace `os.replace` : lève `exception(destination)` pour les destinations visées, délègue sinon."""
    vrai_replace = os.replace
    visees: list[str] = []

    def replace_double(
        source: str | os.PathLike[str],
        destination: str | os.PathLike[str],
        **options: int | None,
    ) -> None:
        if cible(Path(destination)):
            visees.append(Path(destination).name)
            raise exception(Path(destination))
        vrai_replace(source, destination, **options)

    monkeypatch.setattr(os, "replace", replace_double)
    return visees


# SPEC-0012 CA-37
def test_echec_d_ecriture_du_temporaire_garde_l_ancien_fichier(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    chemins = sources(tmp_path, jeu_base())
    sortie = tmp_path / "sortie_test"
    _deposer(sortie, NOM_A1, b"ancien fichier")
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
        os.close(descripteur)
        return os.open(nom, os.O_RDONLY), nom

    monkeypatch.setattr(tempfile, "mkstemp", mkstemp_defaillant)

    execution = lancer_individuel(chemins, sortie, collaborateur=A1.ident)

    assert appels, "fichier temporaire non créé par tempfile.mkstemp"
    assert all(Path(nom).parent == sortie / "individuel" for nom in appels), appels
    assert execution.code != 0
    assert fichiers(sortie) == avant, "ancien fichier modifié ou temporaire restant"


# SPEC-0012 CA-37
def test_echec_du_renommage_garde_l_ancien_fichier(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    chemins = sources(tmp_path, jeu_base())
    sortie = tmp_path / "sortie_test"
    _deposer(sortie, NOM_A1, b"ancien fichier")
    avant = fichiers(sortie)
    visees = _replace_defaillant(
        monkeypatch,
        lambda destination: destination.name.startswith("Indicateurs_"),
        lambda destination: OSError(errno.EACCES, "fichier verrouillé (test)"),
    )

    execution = lancer_individuel(chemins, sortie, collaborateur=A1.ident)

    assert visees == [Path(NOM_A1).name]
    assert execution.code != 0
    assert fichiers(sortie) == avant, "ancien fichier modifié ou temporaire restant"


# SPEC-0012 CA-37
@pytest.mark.skipif(os.name != "posix", reason="droits POSIX seulement")
def test_fichier_ecrit_avec_les_droits_0644(tmp_path: Path) -> None:
    chemins = sources(tmp_path, jeu_base())
    sortie = tmp_path / "sortie_test"

    execution = lancer_individuel(chemins, sortie, collaborateur=A1.ident)

    assert execution.code == 0, execution.erreur
    droits = stat.S_IMODE((sortie / NOM_A1).stat().st_mode)
    assert droits == 0o644, oct(droits)


# SPEC-0012 CA-38
def test_echec_du_scan_ne_touche_ni_l_ancien_fichier_ni_un_autre_mois(
    tmp_path: Path,
) -> None:
    chemins = sources(tmp_path, jeu_non_publie(_jeu_echec_a1()))
    sortie = tmp_path / "sortie_test"
    aout = nom_individuel("zqbx-wqbx", "2026-08")
    _deposer(sortie, NOM_A1, b"fichier de l'execution precedente")
    _deposer(sortie, aout, b"fichier d'aout")

    execution = lancer_individuel(chemins, sortie, tous=True)

    assert execution.code == 1, execution.tout
    apres = fichiers(sortie)
    assert apres[NOM_A1] == b"fichier de l'execution precedente"
    assert apres[aout] == b"fichier d'aout"


# SPEC-0012 CA-45 (M-37, M-19)
def test_fichier_de_correspondance(tmp_path: Path) -> None:
    chemins = sources(tmp_path, jeu_non_publie(_jeu_echec_a1()))
    sortie = tmp_path / "sortie_test"

    execution = lancer_individuel(chemins, sortie, tous=True)

    assert execution.code == 1, execution.tout
    ecrits = fichiers(sortie)
    assert nom_correspondance() in ecrits, sorted(ecrits)
    texte = ecrits[nom_correspondance()].decode("utf-8")
    lignes = lignes_correspondance(texte)
    assert [champs[0] for champs in lignes] == [p.ident for p in INTERNES], lignes
    for champs, qui in zip(lignes, INTERNES, strict=True):
        assert len(champs) == 5, champs
        identifiant, nom, fichier, statut, empreinte = champs
        assert nom == qui.nom
        if qui == A1:
            assert statut.startswith("échec"), statut
            assert any(t in statut for t in TYPES), statut
            for terme in [A2.nom, A2.ident, *mots_de_nom(A2)]:
                assert terme.casefold() not in statut.casefold(), terme
            assert empreinte == ""
        else:
            relatif = NOMS_INTERNES[qui]
            assert fichier == Path(relatif).name
            assert statut == "écrit"
            assert empreinte == hashlib.sha256(ecrits[relatif]).hexdigest()
    membres = lire_archive(ecrits[nom_archive()])
    assert Path(nom_correspondance()).name not in membres
    assert fuites_de(execution.tout, TOUS) == [], fuites_de(execution.tout, TOUS)
    for champs in lignes:
        assert champs[2] not in execution.tout, champs[2]


# SPEC-0012 CA-46 (M-38)
def test_archive_faite_des_octets_scannes_de_cette_execution(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    chemins = sources(tmp_path, jeu_non_publie(_jeu_echec_a1()))
    sortie = tmp_path / "sortie_test"
    intrus = "individuel/Indicateurs_intrus_2026-09_PERSONNEL.html"
    _deposer(sortie, intrus, b"fichier depose avant l'execution")
    _deposer(sortie, NOM_A1, b"fichier de l'execution precedente")
    vrai_replace = os.replace
    ecrits_en_memoire: dict[str, bytes] = {}

    def replace_puis_alterer(
        source: str | os.PathLike[str],
        destination: str | os.PathLike[str],
        **options: int | None,
    ) -> None:
        cible = Path(destination)
        if not cible.name.startswith("Indicateurs_"):
            vrai_replace(source, destination, **options)
            return
        ecrits_en_memoire[cible.name] = Path(source).read_bytes()
        vrai_replace(source, destination, **options)
        # Le dossier est modifié après l'écriture : l'archive ne doit pas le relire.
        cible.write_bytes(b"fichier modifie apres son ecriture")

    monkeypatch.setattr(os, "replace", replace_puis_alterer)

    execution = lancer_individuel(chemins, sortie, tous=True)

    assert execution.code == 1, execution.tout
    membres = lire_archive((sortie / nom_archive()).read_bytes())
    assert Path(intrus).name not in membres
    assert Path(NOM_A1).name not in membres
    assert sorted(membres) == sorted(ecrits_en_memoire), sorted(membres)
    for nom, contenu in membres.items():
        assert contenu == ecrits_en_memoire[nom], nom
        assert contenu.startswith(b"<!DOCTYPE html>") or b"<html" in contenu[:200], nom
    assert not Path(nom_archive()).name.startswith("Indicateurs_")
    assert not any("_NOMINATIF" in n for n in individuels(fichiers(sortie)))


# SPEC-0012 CA-47 (M-40)
def test_echec_de_renommage_message_sans_nom_de_fichier(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    chemins = sources(tmp_path, jeu_base())
    sortie = tmp_path / "sortie_test"
    visees = _replace_defaillant(
        monkeypatch,
        lambda destination: destination.name == Path(NOM_A1).name,
        lambda destination: OSError(
            errno.EACCES, f"fichier verrouillé (test) : {destination}", str(destination)
        ),
    )

    execution = lancer_individuel(chemins, sortie, tous=True)

    assert visees == [Path(NOM_A1).name]
    assert execution.code == 1, execution.tout
    assert Path(NOM_A1).name not in execution.tout
    assert fuites_de(execution.tout, TOUS) == [], fuites_de(execution.tout, TOUS)
    assert "individuel" in execution.erreur, execution.erreur
    lignes = lignes_correspondance(
        (sortie / nom_correspondance()).read_text(encoding="utf-8")
    )
    statut_a1 = [champs[3] for champs in lignes if champs[0] == A1.ident]
    assert statut_a1 and statut_a1[0].startswith("échec"), lignes


def _anciens(sortie: Path) -> dict[str, bytes]:
    anciens = {
        nom_archive(): b"ancienne archive",
        nom_correspondance(): b"ancienne correspondance",
    }
    for relatif, contenu in anciens.items():
        _deposer(sortie, relatif, contenu)
    return anciens


# SPEC-0012 CA-48 (M-42)
@pytest.mark.skipif(os.name != "posix", reason="droits POSIX seulement")
def test_archive_et_correspondance_remplacees_avec_les_droits_0644(
    tmp_path: Path,
) -> None:
    chemins = sources(tmp_path, jeu_base())
    sortie = tmp_path / "sortie_test"
    anciens = _anciens(sortie)

    execution = lancer_individuel(chemins, sortie, tous=True)

    assert execution.code == 0, execution.erreur
    apres = fichiers(sortie)
    for relatif, contenu in anciens.items():
        assert apres[relatif] != contenu, relatif
        droits = stat.S_IMODE((sortie / relatif).stat().st_mode)
        assert droits == 0o644, (relatif, oct(droits))
    assert len(lire_archive(apres[nom_archive()])) == len(INTERNES)


# SPEC-0012 CA-48 (M-42)
def test_echec_simule_de_l_archive_sans_temporaire_ni_archive_partielle(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    chemins = sources(tmp_path, jeu_base())
    sortie = tmp_path / "sortie_test"
    anciens = _anciens(sortie)
    visees = _replace_defaillant(
        monkeypatch,
        lambda destination: destination.name.startswith("Lot_individuel_"),
        lambda destination: OSError(errno.EACCES, "archive verrouillée (test)"),
    )

    execution = lancer_individuel(chemins, sortie, tous=True)

    assert visees == [Path(nom_archive()).name], (
        "archive écrite par un temporaire renommé"
    )
    assert execution.code != 0
    apres = fichiers(sortie)
    attendus = {*NOMS_INTERNES.values(), nom_correspondance(), nom_archive()}
    assert set(apres) <= attendus, (
        f"temporaire restant : {sorted(set(apres) - attendus)}"
    )
    # Section 8 : l'archive précédente du mois est supprimée au début de la boucle ; elle ne peut donc qu'être
    # absente, ou intacte (lecture littérale de CA-48) — jamais remplacée par une archive partielle.
    if nom_archive() in apres:
        assert apres[nom_archive()] == anciens[nom_archive()]


# SPEC-0012 CA-48 (M-42) et cas limite « Table de faits sans titulaire »
def test_archive_et_correspondance_supprimees_si_l_execution_n_en_produit_pas(
    tmp_path: Path,
) -> None:
    chemins = sources(tmp_path, jeu([s for m in MOIS for s in saisies_mois(PRESTA, m)]))
    sortie = tmp_path / "sortie_test"
    _anciens(sortie)

    execution = lancer_individuel(chemins, sortie, tous=True)

    assert execution.code == 0, execution.erreur
    assert fichiers(sortie) == {}, sorted(fichiers(sortie))


# SPEC-0012 CA-48 (M-42)
def test_un_collaborateur_ne_touche_ni_archive_ni_correspondance(
    tmp_path: Path,
) -> None:
    chemins = sources(tmp_path, jeu_base())
    sortie = tmp_path / "sortie_test"
    anciens = _anciens(sortie)

    execution = lancer_individuel(chemins, sortie, collaborateur=A1.ident)

    assert execution.code == 0, execution.erreur
    apres = fichiers(sortie)
    for relatif, contenu in anciens.items():
        assert apres[relatif] == contenu, relatif


# SPEC-0012 CA-49 (M-42)
def test_interruption_ne_laisse_aucun_temporaire(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    chemins = sources(tmp_path, jeu_base())
    sortie = tmp_path / "sortie_test"
    _anciens(sortie)
    visees = _replace_defaillant(
        monkeypatch,
        lambda destination: destination.name.startswith("Indicateurs_"),
        lambda destination: KeyboardInterrupt(),
    )

    try:
        execution: Execution | None = lancer_individuel(chemins, sortie, tous=True)
    except KeyboardInterrupt:
        execution = None

    assert visees, "le double n'a pas été appelé"
    assert execution is None or execution.code != 0
    restants = sorted(p.name for p in (sortie / "individuel").iterdir())
    assert restants == [], f"fichiers restants dans individuel/ : {restants}"
