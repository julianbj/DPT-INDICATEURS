"""Régressions issues des revues de code et de sécurité de SPEC-0011 (présentation PowerPoint du mois).

Aucune donnée réelle : jeu synthétique de `fabriques_presentation`, dossier temporaire, horloge fixée.
"""

import importlib
import io
import zipfile
import zlib
from dataclasses import replace
from pathlib import Path

import pytest
from fabriques import construire, sans_trace_python
from fabriques_presentation import (
    Pptx,
    jeu_complet,
    lancer_presentation,
    nom_presentation,
    texte_integral,
)
from fabriques_site import DOSSIER_SITE

from indicateurs import presentation_controle
from indicateurs.charte import lire_charte
from indicateurs.modele import ErreurBloquante

# Caractères interdits en XML 1.0 : U+0000 à U+001F sauf tabulation, saut de ligne et retour chariot ;
# U+FFFE et U+FFFF.
INTERDITS_XML = [chr(c) for c in range(0x20) if c not in (0x09, 0x0A, 0x0D)] + [
    chr(0xFFFE),
    chr(0xFFFF),
]


def _inserer_libelle_interdit(monkeypatch: pytest.MonkeyPatch, suffixe: str) -> None:
    """Remplace SRV-006 par une composition dont chaque poste OBC, objet de coût et activité porte `suffixe`.

    Les sources sont écrites par openpyxl, qui refuse ces caractères : le libellé est altéré après la
    lecture, dans la composition publique, comme le ferait une source qui les contient. Le poste OBC
    « hors socle » devient une catégorie de graphique, les autres libellés des textes et des notes.
    """
    publique = importlib.import_module("indicateurs.publique")
    originale = publique.composer_publique

    def alteree(*arguments: object, **options: object) -> object:
        resultat = originale(*arguments, **options)
        lignes = [
            replace(
                ligne,
                poste_obc=ligne.poste_obc + suffixe,
                objet_cout=ligne.objet_cout + suffixe,
                activite=ligne.activite + suffixe,
            )
            for ligne in resultat.lignes
        ]
        return replace(resultat, lignes=lignes)

    monkeypatch.setattr(publique, "composer_publique", alteree)


# Régression (revue SPEC-0011) : un libellé contenant un caractère interdit en XML 1.0 (« OBC\x01 »)
# provoquait une trace Python à la composition ; il est retiré du texte, comme `texteXml` côté navigateur.
def test_libelle_avec_caractere_interdit_en_xml_ecrit_la_presentation(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    chemins = construire(jeu_complet(), tmp_path / "sources")
    sortie = tmp_path / "sortie_test"
    _inserer_libelle_interdit(monkeypatch, "\x01")

    execution = lancer_presentation(chemins, sortie, mois="2026-09")

    assert sans_trace_python(execution.erreur), execution.erreur
    assert execution.code == 0, execution.erreur
    contenu = (sortie / nom_presentation("2026-09")).read_bytes()
    texte = texte_integral(contenu)
    assert "ISGOVE" in texte
    assert "\x01" not in texte
    assert "_x0001_" not in texte, "caractère échappé au lieu d'être retiré"
    Pptx(contenu)  # relisible


@pytest.mark.parametrize("caractere", INTERDITS_XML, ids=lambda c: f"U+{ord(c):04X}")
def test_chaque_caractere_interdit_en_xml_est_retire(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, caractere: str
) -> None:
    chemins = construire(jeu_complet(), tmp_path / "sources")
    sortie = tmp_path / "sortie_test"
    _inserer_libelle_interdit(monkeypatch, caractere)

    execution = lancer_presentation(chemins, sortie, mois="2026-09")

    assert execution.code == 0, execution.erreur
    texte = texte_integral((sortie / nom_presentation("2026-09")).read_bytes())
    assert caractere not in texte
    assert f"_x{ord(caractere):04X}_" not in texte.upper().replace("_X", "_x")


# Décision n° 19 de la revue de SPEC-0011, mesure (b) : la tâche `presentation:apercu` tourne sur le jeu
# synthétique, en mémoire, et décrit les cinq diapositives et les parties du paquet.
def test_apercu_de_la_presentation_sur_le_jeu_synthetique() -> None:
    mise = (Path(__file__).resolve().parents[1] / "mise.toml").read_text(
        encoding="utf-8"
    )
    assert '[tasks."presentation:apercu"]' in mise
    assert "tests/apercu_presentation.py" in mise
    apercu = importlib.import_module("apercu_presentation")
    flux = io.StringIO()

    code = apercu.main([], sortie=flux)

    texte = flux.getvalue()
    assert code == 0
    assert "Diapositive 5" in texte
    assert "graphique :" in texte and "notes :" in texte
    assert "Parties du paquet" in texte and "ppt/presentation.xml" in texte


# Régression (revue SPEC-0011) : la ligne de lecture de la diapositive OBC séparait l'écart de « JH » par une
# espace ordinaire (coupure de ligne possible) au lieu de l'espace insécable des autres textes.
def test_ligne_de_lecture_obc_avec_espace_insecable_avant_jh(tmp_path: Path) -> None:
    chemins = construire(jeu_complet(), tmp_path / "sources")
    sortie = tmp_path / "sortie_test"

    execution = lancer_presentation(chemins, sortie, mois="2026-09")

    assert execution.code == 0, execution.erreur
    texte = texte_integral((sortie / nom_presentation("2026-09")).read_bytes())
    assert f"{chr(0xA0)}JH vs la prévision au rythme" in texte
    assert " JH vs la prévision au rythme" not in texte


# Régression (revue SPEC-0011) : le texte des tableaux sur fond clair venait d'une couleur écrite en dur
# (« 1A1A1A ») ; il vient désormais de la feuille de style du site, comme les autres couleurs.
def test_couleur_du_texte_des_tableaux_lue_dans_la_feuille_de_style(
    tmp_path: Path,
) -> None:
    feuille = tmp_path / "style.css"
    originale = (DOSSIER_SITE / "style.css").read_text(encoding="utf-8")
    feuille.write_text(
        originale.replace("--neutre-texte: #1A1A1A;", "--neutre-texte: #123456;", 1),
        encoding="utf-8",
    )
    assert lire_charte(DOSSIER_SITE / "style.css").texte == "1A1A1A"
    assert lire_charte(feuille).texte == "123456"


def test_aucune_couleur_de_texte_en_dur_dans_la_composition() -> None:
    source = Path(
        importlib.import_module("indicateurs.presentation_composition").__file__ or ""
    ).read_text(encoding="utf-8")
    assert '"1A1A1A"' not in source


# Régression (revue SPEC-0011) : une archive dont un membre est corrompu (flux deflate invalide) ou
# compressé par une méthode non prise en charge levait zlib.error ou NotImplementedError hors de la clause
# d'exceptions de `_parties` : trace Python au lieu d'un arrêt « illisible ».
def _archive_corrompue() -> bytes:
    tampon = io.BytesIO()
    with zipfile.ZipFile(tampon, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("ppt/presentation.xml", b"<a/>" * 200)
    octets = bytearray(tampon.getvalue())
    debut = 30 + len("ppt/presentation.xml")  # en-tête local, sans champ supplémentaire
    for i in range(debut, debut + 8):
        octets[i] ^= 0xFF
    return bytes(octets)


def _archive_methode_inconnue() -> bytes:
    tampon = io.BytesIO()
    with zipfile.ZipFile(tampon, "w", zipfile.ZIP_STORED) as archive:
        archive.writestr("ppt/presentation.xml", b"<a/>")
    octets = bytearray(tampon.getvalue())
    # Méthode de compression 99 (chiffrement AES) dans l'en-tête local et dans le répertoire central.
    octets[8:10] = (99).to_bytes(2, "little")
    central = octets.rfind(b"PK\x01\x02")
    octets[central + 10 : central + 12] = (99).to_bytes(2, "little")
    return bytes(octets)


@pytest.mark.parametrize(
    "archive",
    [_archive_corrompue, _archive_methode_inconnue],
    ids=["deflate-corrompu", "methode-inconnue"],
)
def test_archive_illisible_arrete_sans_trace(archive: object) -> None:
    assert callable(archive)
    with pytest.raises(ErreurBloquante, match="illisible"):
        presentation_controle._parties(archive(), "présentation")


def test_erreur_d_execution_de_la_lecture_arrete_sans_trace(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def lecture_defaillante(self: zipfile.ZipFile, nom: str) -> bytes:
        raise RuntimeError("archive chiffrée (test)")

    monkeypatch.setattr(zipfile.ZipFile, "read", lecture_defaillante)
    tampon = io.BytesIO()
    with zipfile.ZipFile(tampon, "w") as ecriture:
        ecriture.writestr("a.xml", b"<a/>")
    with pytest.raises(ErreurBloquante, match="illisible"):
        presentation_controle._parties(tampon.getvalue(), "présentation")


def test_zlib_error_est_bien_le_type_leve_par_un_flux_corrompu() -> None:
    with pytest.raises(zlib.error):
        zipfile.ZipFile(io.BytesIO(_archive_corrompue())).read("ppt/presentation.xml")
