"""SPEC-0003 : mois non publiés de la version publique (M-15, ADR-0006) — CA-59 à CA-63, CA-70 à CA-80.

Jeu de référence (`fabriques_site.jeu_mois_non_publie`, « jeu de CA-59 ») : trois collaborateurs distincts en
2026-08, deux en 2026-09, donc 2026-09 n'est pas publié. Les critères sont vérifiés sur les pages réellement
écrites (bloc de données décodé), comparées à la table nominative de SPEC-0001. L'affichage de la coquille
(mention « Mois non publiés », période de l'en-tête) est vérifié sous `node --test` (tests/js/navigation.test.js).

Points d'appel utilisés pour fausser la génération : docstring de `tests/conftest.py` (révision du 2026-11-13).
Fonctionnalité non implémentée à l'écriture de ces tests : ils échouent tant que le code n'existe pas.
"""

import html
import importlib
from collections.abc import Callable
from dataclasses import dataclass, replace
from pathlib import Path

import pytest
from fabriques import Jeu, construire, contient_nombre, produire
from fabriques_site import (
    PARENT_PROJETS,
    POLE_MOIS,
    PROJET_P,
    Json,
    Pages,
    alterer_bloc_public,
    bloc,
    chaines,
    equipe,
    fausser_lignes_projet_publiques,
    fichiers,
    generer_pages,
    hors_scripts,
    jeu_mois_non_publie,
    jeu_par_mois,
    lancer_site,
    saisie_mois,
    table_page,
)

from indicateurs.modele import LigneFaits

NON_PUBLIE = "2026-09"
P, Q, R, S = "P26-501", "P26-502", "P26-503", "P26-504"
MENTION = "Mois non publiés"
LIGNE_RAPPORT = "mois non publiés (version publique) :"


@dataclass(frozen=True)
class Generation:
    pages: Pages

    @property
    def public(self) -> Json:
        return bloc(self.pages.html_public)

    @property
    def nominatif(self) -> Json:
        return bloc(self.pages.html_nominatif)

    @property
    def table_publique(self) -> list[dict[str, Json]]:
        return table_page(self.pages.html_public)

    @property
    def table_nominative(self) -> list[dict[str, Json]]:
        return table_page(self.pages.html_nominatif)

    @property
    def effectifs(self) -> dict[tuple[str | None, str | None], int]:
        return {
            (e["annee_mois"], e["pole"]): e["effectif"]
            for e in self.public["effectifs"]
        }

    def faits(self) -> list[LigneFaits]:
        return produire(self.pages.chemins).table


def generer(tmp_path: Path, jeu_sources: Jeu | None = None) -> Generation:
    """Génère les deux pages (dernier mois 2026-09) ; échoue si la commande échoue."""
    return Generation(
        generer_pages(
            tmp_path, jeu_sources or jeu_mois_non_publie(), dernier_mois="2026-09"
        )
    )


def ligne_projet(indicateurs: Json, cle: str) -> Json | None:
    trouvees = [lp for lp in indicateurs["lignes_projet"] if lp["cle_projet"] == cle]
    assert len(trouvees) <= 1, cle
    return trouvees[0] if trouvees else None


def assert_arret_sans_page(tmp_path: Path, jeu_sources: Jeu | None = None) -> str:
    """Lance la commande sur le jeu de CA-59 ; vérifie l'arrêt sans page et rend la sortie d'erreur."""
    chemins = construire(jeu_sources or jeu_mois_non_publie(), tmp_path / "sources")
    sortie = tmp_path / "sortie_test"
    execution = lancer_site(chemins, sortie)
    assert execution.code != 0, "la génération aurait dû s'arrêter"
    assert fichiers(sortie) == {}
    return execution.erreur


# --- Mois non publiés ---------------------------------------------------------------------------------


# SPEC-0003 CA-59
def test_mois_sous_le_seuil_absent_de_la_table_et_des_effectifs_publics(
    tmp_path: Path,
) -> None:
    generation = generer(tmp_path)

    assert {lg["annee_mois"] for lg in generation.table_publique} == {"2026-08"}
    assert [cle for cle in generation.effectifs if cle[0] == NON_PUBLIE] == []
    assert NON_PUBLIE in {lg["annee_mois"] for lg in generation.table_nominative}


# SPEC-0003 CA-60
def test_cumul_public_limite_aux_mois_publies(tmp_path: Path) -> None:
    generation = generer(tmp_path)
    faits_08 = [f for f in generation.faits() if f.annee_mois == "2026-08"]

    assert (
        generation.effectifs[(None, None)]
        == len({f.id_collaborateur for f in faits_08})
        == 3
    )
    interne = sum(lg["jh_interne"] for lg in generation.table_publique)
    at = sum(lg["jh_at"] for lg in generation.table_publique)
    assert (
        interne
        == pytest.approx(sum(f.jh_interne for f in faits_08))
        == pytest.approx(3.0)
    )
    assert at == pytest.approx(sum(f.jh_at for f in faits_08)) == pytest.approx(0.5)


def _fausser_mois(monkeypatch: pytest.MonkeyPatch, mois: str, ecart: float) -> None:
    """Remplace SRV-006 par une composition dont la première ligne publique de `mois` a `ecart` JH de trop."""
    publique = importlib.import_module("indicateurs.publique")
    originale = publique.composer_publique

    def faussee(table: Json, *arguments: Json, **options: Json) -> Json:
        resultat = originale(table, *arguments, **options)
        rang = next(i for i, lg in enumerate(resultat.lignes) if lg.annee_mois == mois)
        lignes = list(resultat.lignes)
        lignes[rang] = replace(lignes[rang], jh_interne=lignes[rang].jh_interne + ecart)
        return replace(resultat, lignes=lignes)

    monkeypatch.setattr(publique, "composer_publique", faussee)


# SPEC-0003 CA-61
def test_controle_d_egalite_limite_aux_mois_publies(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    generation = generer(tmp_path / "nominal")
    assert generation.pages.publique.is_file()
    publique = importlib.import_module("indicateurs.publique")
    table = generation.faits()
    publique.controler_egalite(table, publique.composer_publique(table))

    _fausser_mois(monkeypatch, "2026-08", 1.0)
    erreur = assert_arret_sans_page(tmp_path / "faussee")

    assert "2026-08" in erreur, erreur
    assert contient_nombre(erreur, 3.0), erreur
    assert contient_nombre(erreur, 4.0), erreur


# SPEC-0003 CA-62
def test_liste_des_mois_non_publies_dans_les_metadonnees_publiques(
    tmp_path: Path,
) -> None:
    generation = generer(tmp_path / "ca59")

    assert generation.public["meta"]["mois_non_publies"] == [NON_PUBLIE]
    assert "mois_non_publies" not in generation.nominatif["meta"]
    nominatif = generation.pages.html_nominatif
    assert MENTION not in html.unescape(hors_scripts(nominatif))
    assert MENTION not in "\n".join(chaines(generation.nominatif))

    tous_publies = generer(
        tmp_path / "tous", jeu_par_mois({"2026-08": 3, "2026-09": 3})
    )
    assert tous_publies.public["meta"]["mois_non_publies"] == []
    assert MENTION not in html.unescape(hors_scripts(tous_publies.pages.html_public))
    assert MENTION not in "\n".join(chaines(tous_publies.public))


# SPEC-0003 CA-63
def test_rapport_donne_les_mois_non_publies(tmp_path: Path) -> None:
    def lignes(generation: Generation) -> list[str]:
        sortie = generation.pages.execution.sortie
        return [
            ligne.strip() for ligne in sortie.splitlines() if LIGNE_RAPPORT in ligne
        ]

    assert lignes(generer(tmp_path / "ca59")) == [f"{LIGNE_RAPPORT} 2026-09"]
    tous_publies = generer(
        tmp_path / "tous", jeu_par_mois({"2026-08": 3, "2026-09": 3})
    )
    assert lignes(tous_publies) == [f"{LIGNE_RAPPORT} aucun"]


# --- Indicateurs et période de la version publique ---------------------------------------------------


# SPEC-0003 CA-70
def test_jh_par_mois_public_sans_mois_non_publie(tmp_path: Path) -> None:
    generation = generer(tmp_path)

    publique = ligne_projet(generation.public["indicateurs"], P)
    nominative = ligne_projet(generation.nominatif["indicateurs"], P)
    assert publique is not None and nominative is not None
    assert sorted(publique["jh_par_mois"]) == ["2026-08"]
    assert sorted(nominative["jh_par_mois"]) == ["2026-08", "2026-09"]


# SPEC-0003 CA-71
def test_projet_saisi_seulement_un_mois_non_publie_est_sans_saisie_en_public(
    tmp_path: Path,
) -> None:
    generation = generer(tmp_path)

    publique = ligne_projet(generation.public["indicateurs"], Q)
    nominative = ligne_projet(generation.nominatif["indicateurs"], Q)
    assert publique is not None and nominative is not None
    assert publique["alerte"] == "sans saisie"
    assert (publique["premiere_saisie"], publique["derniere_saisie"]) == ("", "")
    assert (nominative["premiere_saisie"], nominative["derniere_saisie"]) == (
        "2026-09",
        "2026-09",
    )
    assert nominative["alerte"] == ""


# SPEC-0003 CA-72
def test_projet_entierement_dans_un_mois_non_publie_absent_en_public(
    tmp_path: Path,
) -> None:
    generation = generer(tmp_path)

    assert ligne_projet(generation.nominatif["indicateurs"], R) is not None
    assert ligne_projet(generation.public["indicateurs"], R) is None


# SPEC-0003 CA-73
def test_derniere_saisie_et_alerte_publiques_calculees_sur_les_mois_publies(
    tmp_path: Path,
) -> None:
    generation = generer(tmp_path, jeu_mois_non_publie(avec_mai=True))

    publique = ligne_projet(generation.public["indicateurs"], S)
    nominative = ligne_projet(generation.nominatif["indicateurs"], S)
    assert publique is not None and nominative is not None
    assert publique["derniere_saisie"] == "2026-05"
    assert publique["alerte"] == "inactif"
    assert nominative["derniere_saisie"] == "2026-09"
    assert nominative["alerte"] == ""


# SPEC-0003 CA-74
def test_dernier_mois_et_base_de_projection_publics(tmp_path: Path) -> None:
    generation = generer(tmp_path)

    publics = generation.public["indicateurs"]
    nominatifs = generation.nominatif["indicateurs"]
    assert publics["dernier_mois"] == "2026-08"
    assert publics["base_projection_obc"] == {
        "annee_reference": 2026,
        "mois_ecoules": 8,
        "mois_restants": 4,
    }
    assert nominatifs["dernier_mois"] == "2026-09"
    assert nominatifs["base_projection_obc"] == {
        "annee_reference": 2026,
        "mois_ecoules": 9,
        "mois_restants": 3,
    }


# SPEC-0003 CA-75
def test_liste_planif_identique_dans_les_deux_versions(tmp_path: Path) -> None:
    generation = generer(tmp_path)

    publique = generation.public["indicateurs"]["planif_sans_saisie"]
    nominative = generation.nominatif["indicateurs"]["planif_sans_saisie"]
    assert nominative["nombre"] > 0, (
        "précondition : le planif du jeu a des lignes sans saisie"
    )
    assert publique["nombre"] == nominative["nombre"]
    assert publique["lignes"] == nominative["lignes"]


# SPEC-0003 CA-76
def test_periode_publique_bornee_aux_mois_publies(tmp_path: Path) -> None:
    generation = generer(tmp_path / "ca59")

    assert generation.public["meta"]["periode"] == {
        "premier": "2026-08",
        "dernier": "2026-08",
    }
    assert generation.nominatif["meta"]["periode"] == {
        "premier": "2026-08",
        "dernier": "2026-09",
    }
    assert generation.pages.nominative.name == "Indicateurs_ARCH_2026-09_NOMINATIF.html"
    assert generation.pages.publique.name == "Indicateurs_ARCH_2026-09_PUBLIC.html"

    debut = generer(
        tmp_path / "debut", jeu_par_mois({"2026-07": 2, "2026-08": 3, "2026-09": 3})
    )
    assert debut.public["meta"]["periode"] == {
        "premier": "2026-08",
        "dernier": "2026-09",
    }
    assert debut.nominatif["meta"]["periode"] == {
        "premier": "2026-07",
        "dernier": "2026-09",
    }


# SPEC-0003 CA-76
def test_mois_non_publies_en_debut_au_milieu_et_en_fin(tmp_path: Path) -> None:
    # ADR-0006 (« Conséquences ») : un mois non publié en début, au milieu et en fin de période.
    generation = generer(
        tmp_path,
        jeu_par_mois(
            {"2026-05": 2, "2026-06": 3, "2026-07": 2, "2026-08": 3, "2026-09": 2}
        ),
    )

    assert generation.public["meta"]["periode"] == {
        "premier": "2026-06",
        "dernier": "2026-08",
    }
    assert generation.public["meta"]["mois_non_publies"] == [
        "2026-05",
        "2026-07",
        "2026-09",
    ]
    assert {lg["annee_mois"] for lg in generation.table_publique} == {
        "2026-06",
        "2026-08",
    }
    assert {cle[0] for cle in generation.effectifs} == {"2026-06", "2026-08", None}


# SPEC-0003 CA-77
def test_aucun_mois_publie(tmp_path: Path) -> None:
    a = equipe(1)[0]
    sources = jeu_par_mois({"2026-08": 2, "2026-09": 2})
    sources.saisies.append(
        saisie_mois(
            a, "2026-09", pole=POLE_MOIS, activite=PROJET_P, parent=PARENT_PROJETS
        )
    )
    generation = generer(tmp_path, sources)

    assert generation.nominatif["indicateurs"]["lignes_projet"], (
        "précondition : un projet nominatif"
    )
    publics = generation.public["indicateurs"]
    assert generation.public["meta"]["periode"] == {"premier": "", "dernier": ""}
    assert publics["dernier_mois"] == ""
    assert publics["lignes_projet"] == []
    assert publics["base_projection_obc"] is None
    assert generation.table_publique == []
    assert generation.public["meta"]["mois_non_publies"] == ["2026-08", "2026-09"]


# SPEC-0003 CA-78
def test_lignes_projet_publiques_faussees_arretent_la_generation(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    faussees = fausser_lignes_projet_publiques(monkeypatch, mois_non_publie=NON_PUBLIE)

    chemins = construire(jeu_mois_non_publie(), tmp_path / "sources")
    sortie = tmp_path / "sortie_test"
    execution = lancer_site(chemins, sortie)

    assert faussees, (
        "indicateurs publics non calculés par calculs.lignes_projet sur la table restreinte"
    )
    assert execution.code != 0
    assert fichiers(sortie) == {}


# --- Contrôle d'absence des mois non publiés ---------------------------------------------------------


def _ligne_de_table(contenu: Json) -> None:
    table = contenu["table"]
    mois = table["dictionnaires"]["annee_mois"]
    if NON_PUBLIE not in mois:
        mois.append(NON_PUBLIE)
    rang = table["colonnes"].index("annee_mois")
    ligne = list(table["lignes"][0])
    ligne[rang] = mois.index(NON_PUBLIE)
    table["lignes"].append(ligne)


def _effectif(contenu: Json) -> None:
    contenu["effectifs"].append({"annee_mois": NON_PUBLIE, "pole": None, "effectif": 2})


def _cle_jh_par_mois(contenu: Json) -> None:
    contenu["indicateurs"]["lignes_projet"][0]["jh_par_mois"][NON_PUBLIE] = [1.0, 0.0]


def _derniere_saisie(contenu: Json) -> None:
    contenu["indicateurs"]["lignes_projet"][0]["derniere_saisie"] = NON_PUBLIE


def _dernier_mois(contenu: Json) -> None:
    contenu["indicateurs"]["dernier_mois"] = NON_PUBLIE


def _base_de_projection(contenu: Json) -> None:
    contenu["indicateurs"]["base_projection_obc"] = {
        "annee_reference": 2026,
        "mois_ecoules": 9,
        "mois_restants": 3,
    }


def _borne_de_fin(contenu: Json) -> None:
    contenu["meta"]["periode"]["dernier"] = NON_PUBLIE


# SPEC-0003 CA-79
@pytest.mark.parametrize(
    ("ajout", "zones"),
    [
        (_ligne_de_table, ("table",)),
        (_effectif, ("effectif",)),
        (_cle_jh_par_mois, ("jh_par_mois",)),
        (_derniere_saisie, ("derniere_saisie", "dernière saisie")),
        (_dernier_mois, ("dernier_mois", "dernier mois")),
        (_base_de_projection, ("projection",)),
        (_borne_de_fin, ("période", "periode")),
    ],
    ids=[
        "ligne-de-table",
        "effectif",
        "cle-jh-par-mois",
        "derniere-saisie",
        "dernier-mois",
        "base-de-projection",
        "borne-de-periode",
    ],
)
def test_donnee_d_un_mois_non_publie_dans_le_bloc_public_arrete_la_generation(
    ajout: Callable[[Json], None],
    zones: tuple[str, ...],
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    preparees = alterer_bloc_public(monkeypatch, ajout)

    erreur = assert_arret_sans_page(tmp_path)

    assert "public" in preparees, "bloc public non préparé par embarque.bloc_donnees"
    assert NON_PUBLIE in erreur, erreur
    assert any(zone in erreur.casefold() for zone in zones), erreur


# SPEC-0003 CA-79
def test_sans_ajout_le_controle_d_absence_laisse_passer_la_liste_des_mois(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    preparees = alterer_bloc_public(monkeypatch, lambda contenu: None)

    generation = generer(tmp_path)

    assert "public" in preparees, "bloc public non préparé par embarque.bloc_donnees"
    assert generation.public["meta"]["mois_non_publies"] == [NON_PUBLIE]


# SPEC-0003 CA-80
def test_composition_qui_publie_un_mois_sous_le_seuil_arrete_la_generation(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    publique = importlib.import_module("indicateurs.publique")
    table = produire(construire(jeu_mois_non_publie(), tmp_path / "unitaire")).table
    # Composition faussée : seuil 2 au lieu de 3, 2026-09 est composé comme un mois publié…
    faussee = publique.composer_publique(table, 2)
    assert any(lg.annee_mois == NON_PUBLIE for lg in faussee.lignes)
    assert any(mois == NON_PUBLIE for mois, _ in faussee.effectifs)
    # … et le contrôle d'égalité des totaux la laisse passer.
    publique.controler_egalite(table, faussee)

    originale = publique.composer_publique

    def publier_tout(table: Json, *arguments: Json, **options: Json) -> Json:
        return originale(table, 2)

    monkeypatch.setattr(publique, "composer_publique", publier_tout)

    assert_arret_sans_page(tmp_path / "commande")
