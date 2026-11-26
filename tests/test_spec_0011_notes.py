"""SPEC-0011 : notes d'analyse automatiques (CA-26 à CA-35, CA-57 et CA-58).

Révision du 2026-11-26 : le test de CA-31 « premier mois de l'année sans comparaison » (mention attendue pour
M = 2026-01 alors que 2025-12 est publié) contredit la spec révisée ; il est remplacé par les tests de CA-58.
Le test de janvier comparé à décembre relève désormais de CA-57.

Notes lues dans l'espace réservé `body` de la diapositive de notes (aides : `tests/fabriques_presentation.py`).
Note CDV = diapositive 2, Activités = 3, Projets = 4, OBC = 5. Les jeux sont construits pour que les
pourcentages et écarts attendus soient exacts.
Interface : docstring de `tests/conftest.py`, section SPEC-0011.
Fonctionnalité non implémentée à l'écriture de ces tests : ils échouent tant que le code n'existe pas.
"""

import re
from collections.abc import Sequence
from pathlib import Path

import pytest
from fabriques import Cellule, Personne
from fabriques_presentation import (
    DERNIER_PARAGRAPHE,
    EQUIPE,
    Produite,
    jeu_complet,
    jeu_ppt,
    ligne,
    normaliser,
    produire_presentation,
)
from fabriques_site import contient_mot

NOTES = {2: "CDV", 3: "Activités", 4: "Projets", 5: "OBC"}


@pytest.fixture(scope="module")
def complet_09(tmp_path_factory: pytest.TempPathFactory) -> Produite:
    return produire_presentation(
        tmp_path_factory.mktemp("complet_09"), jeu_complet(), mois="2026-09"
    )


@pytest.fixture(scope="module")
def complet_09_cumul(tmp_path_factory: pytest.TempPathFactory) -> Produite:
    return produire_presentation(
        tmp_path_factory.mktemp("complet_09_cumul"),
        jeu_complet(),
        mois="2026-09",
        cumul=True,
    )


@pytest.fixture(scope="module")
def complet_08(tmp_path_factory: pytest.TempPathFactory) -> Produite:
    return produire_presentation(
        tmp_path_factory.mktemp("complet_08"), jeu_complet(), mois="2026-08"
    )


def _note(produite: Produite, numero: int) -> str:
    return produite.pptx.diapositive(numero).notes


def _paragraphes(produite: Produite, numero: int) -> list[str]:
    return produite.pptx.diapositive(numero).paragraphes_notes()


def _vigilance(produite: Produite, numero: int) -> str:
    return "\n".join(
        p for p in _paragraphes(produite, numero) if p.startswith("Point de vigilance")
    )


def _toutes_les_notes(produite: Produite) -> str:
    return "\n\n".join(_note(produite, n) for n in NOTES)


# SPEC-0011 CA-26
def test_notes_des_diapositives_2_a_5_et_structure(complet_09: Produite) -> None:
    pptx = complet_09.pptx
    assert pptx.diapositive(1).notes == "", "la diapositive de titre n'a pas de note"
    textes_diapositives = normaliser(
        "\n".join(d.texte for d in pptx.diapositives)
    ).casefold()
    for numero, sujet in NOTES.items():
        note = _note(complet_09, numero)
        assert note, f"note {sujet} vide"
        assert re.search(r"\n[ \t]*\n", note), (
            f"note {sujet} : aucune ligne vide entre paragraphes"
        )
        paragraphes = _paragraphes(complet_09, numero)
        assert len(paragraphes) >= 2, (sujet, paragraphes)
        assert paragraphes[-1] == DERNIER_PARAGRAPHE, (sujet, paragraphes[-1])
        assert DERNIER_PARAGRAPHE not in note[: -len(DERNIER_PARAGRAPHE)], sujet
        for paragraphe in paragraphes:
            assert paragraphe.casefold() not in textes_diapositives, (
                f"texte de la note {sujet} présent sur une diapositive : {paragraphe}"
            )


# SPEC-0011 CA-27
@pytest.mark.parametrize("cumul", [False, True], ids=["isole", "cumul"])
def test_accroche_de_periode(
    complet_09: Produite, complet_09_cumul: Produite, cumul: bool
) -> None:
    produite = complet_09_cumul if cumul else complet_09
    accroche = (
        "en cumul depuis janvier jusqu'à Septembre 2026"
        if cumul
        else "sur Septembre 2026"
    )
    for numero, sujet in NOTES.items():
        assert accroche in _note(produite, numero), (sujet, _note(produite, numero))


# --- Mouvements notables ------------------------------------------------------------------------------


def _jeu_mensuel(
    mois_valeurs: Sequence[tuple[str, Sequence[tuple[Personne, str, str, float]]]],
) -> list[dict[str, Cellule]]:
    """Saisies (personne, Parent, activité, JH interne) de chaque mois."""
    return [
        ligne(qui, mois, parent=parent, activite=activite, interne=jh)
        for mois, lignes in mois_valeurs
        for qui, parent, activite, jh in lignes
    ]


def _jeu_cdv(cdv3_septembre: float) -> list[dict[str, Cellule]]:
    """CDV 1 = 40, CDV 2 = 30, CDV 4 = 20, CDV 5 = 7 chaque mois ; CDV 3 = 8 de juin à août, puis la valeur
    donnée en septembre. La CDV 3 n'est ni dominante, ni dans les trois premières, ni sous 5 % du total."""
    a, b, c = EQUIPE

    def mois(cdv3: float) -> list[tuple[Personne, str, str, float]]:
        return [
            (a, "1 - Urbanisme", "1-1 Cartographie", 40.0),
            (b, "2 - Mobilité", "2-1 Étude", 30.0),
            (c, "4 - Données", "4-1 Modèle", 20.0),
            (a, "3 - Sécurité", "3-1 Revue", cdv3),
            (b, "5 - Réseaux", "5-1 Plan", 7.0),
        ]

    return _jeu_mensuel(
        [
            ("2026-06", mois(8.0)),
            ("2026-07", mois(8.0)),
            ("2026-08", mois(8.0)),
            ("2026-09", mois(cdv3_septembre)),
        ]
    )


def _cite_cdv3(note: str) -> bool:
    return re.search(r"CDV 3(?!\d)", note) is not None


# SPEC-0011 CA-28
@pytest.mark.parametrize(
    ("septembre", "attendu"),
    [(10.0, "progression"), (9.2, None), (6.0, "recul")],
    ids=["plus_25", "plus_15", "moins_25"],
)
def test_cdv_en_mouvement_notable(
    tmp_path: Path, septembre: float, attendu: str | None
) -> None:
    produite = produire_presentation(
        tmp_path, jeu_ppt(_jeu_cdv(septembre)), mois="2026-09"
    )
    note = _note(produite, 2)

    if attendu is None:
        assert not _cite_cdv3(note), note
    else:
        assert _cite_cdv3(note), note
        assert attendu in note, note
    if attendu == "progression":
        assert "+25 % vs moyenne des mois précédents" in note, note


# SPEC-0011 CA-29
def test_seuil_de_5_pourcent_des_groupes(tmp_path: Path) -> None:
    # Septembre : CDV 90, TRF 6 (6 %, +25 % vs 4,8), Veille 4 (4 %, +100 % vs 2) ; total 100.
    a, b, c = EQUIPE

    def mois(trf: float, veille: float) -> list[tuple[Personne, str, str, float]]:
        return [
            (a, "1 - Urbanisme", "1-1 Cartographie", 90.0),
            (b, "TRF-1 Transformation", "Atelier", trf),
            (c, "VRD-1 Veille", "Lecture", veille),
        ]

    saisies = _jeu_mensuel(
        [
            ("2026-06", mois(4.8, 2.0)),
            ("2026-07", mois(4.8, 2.0)),
            ("2026-08", mois(4.8, 2.0)),
            ("2026-09", mois(6.0, 4.0)),
        ]
    )
    produite = produire_presentation(tmp_path, jeu_ppt(saisies), mois="2026-09")
    note = _note(produite, 3)

    assert contient_mot(note, "TRF"), note
    assert "+25 %" in note, note
    assert not contient_mot(note, "Veille"), note
    assert "+100 %" not in note, note


# SPEC-0011 CA-30
@pytest.mark.parametrize(
    ("non_classe", "signale"),
    [(3.0, True), (2.0, False)],
    ids=["3_pourcent", "2_pourcent"],
)
def test_non_classe_en_point_de_vigilance(
    tmp_path: Path, non_classe: float, signale: bool
) -> None:
    a, b, c = EQUIPE
    lignes: list[tuple[Personne, str, str, float]] = [
        (a, "1 - Urbanisme", "1-1 Cartographie", 93.0 - non_classe),
        (b, "RI-1 Rituels", "Réunion d'équipe", 7.0),
        (c, "Divers sans groupe", "Tâche diverse", non_classe),
    ]
    saisies = _jeu_mensuel([(m, lignes) for m in ("2026-07", "2026-08", "2026-09")])
    produite = produire_presentation(tmp_path, jeu_ppt(saisies), mois="2026-09")

    vigilance = _vigilance(produite, 3)
    assert ("Non classé" in vigilance) is signale, _note(produite, 3)


# --- Perspective temporelle ---------------------------------------------------------------------------


def _jeu_volume(totaux: Sequence[tuple[str, float]]) -> list[dict[str, Cellule]]:
    """Chaque mois : trois collaborateurs sur le projet `P26-501` de la CDV 1, pour un total donné.

    Toute la charge du mois porte sur une seule CDV, un seul groupe, un seul projet et un seul poste OBC :
    toute comparaison en JH d'une note porte sur le total du mois.
    """
    a, b, c = EQUIPE
    saisies: list[dict[str, Cellule]] = []
    for mois, total in totaux:
        for qui, jh in (
            (a, total - 50.0 if total else 0.0),
            (b, 25.0 if total else 0.0),
            (c, 25.0 if total else 0.0),
        ):
            saisies.append(
                ligne(
                    qui,
                    mois,
                    parent="1 - Urbanisme",
                    activite="P26-501 Projet Pe",
                    objet="P26-501",
                    interne=jh,
                )
            )
    return saisies


# SPEC-0011 CA-31
def test_ecart_au_mois_precedent(tmp_path: Path) -> None:
    # Juillet 87,5 ; août 77,5 ; septembre 89,9 : +12,4 JH (+16 %) vs août ; +7,4 JH (+9 %) vs la moyenne.
    produite = produire_presentation(
        tmp_path,
        jeu_ppt(_jeu_volume([("2026-07", 87.5), ("2026-08", 77.5), ("2026-09", 89.9)])),
        mois="2026-09",
    )
    assert "+12,4 JH (+16 %)" in _toutes_les_notes(produite), _toutes_les_notes(
        produite
    )


def _non_publie(mois: str) -> list[dict[str, Cellule]]:
    a, b, _ = EQUIPE
    return [
        ligne(
            a,
            mois,
            parent="1 - Urbanisme",
            activite="P26-501 Projet Pe",
            objet="P26-501",
            interne=10.0,
        ),
        ligne(
            b,
            mois,
            parent="1 - Urbanisme",
            activite="P26-501 Projet Pe",
            objet="P26-501",
            interne=10.0,
        ),
    ]


# SPEC-0011 CA-31
@pytest.mark.parametrize(
    ("saisies", "interdit"),
    [
        # Août non publié : comparer à juillet (77,5) donnerait +12,4 JH.
        (
            _jeu_volume([("2026-06", 97.5), ("2026-07", 77.5), ("2026-09", 89.9)])
            + _non_publie("2026-08"),
            "+12,4 JH",
        ),
        # Août absent de la table.
        (
            _jeu_volume([("2026-06", 97.5), ("2026-07", 77.5), ("2026-09", 89.9)]),
            "+12,4 JH",
        ),
        # Août publié à 0 JH : aucune comparaison (+89,9 JH serait l'écart à 0).
        (
            _jeu_volume(
                [
                    ("2026-06", 97.5),
                    ("2026-07", 77.5),
                    ("2026-08", 0.0),
                    ("2026-09", 89.9),
                ]
            ),
            "+89,9 JH",
        ),
    ],
    ids=["precedent_non_publie", "precedent_absent", "precedent_nul"],
)
def test_pas_de_comparaison_sans_mois_precedent_publie_non_nul(
    tmp_path: Path, saisies: list[dict[str, Cellule]], interdit: str
) -> None:
    produite = produire_presentation(tmp_path, jeu_ppt(saisies), mois="2026-09")
    notes = _toutes_les_notes(produite)
    assert interdit not in notes, notes
    assert "+12,4 JH" not in notes, notes


MENTION_PREMIER_MOIS = "premier mois de la période disponible, pas de comparaison possible avec un mois antérieur"
DEBUT_MENTION = "premier mois de la période disponible"


def _jeu_janvier_apres_decembre() -> list[dict[str, Cellule]]:
    """2025-12 : 80,0 JH sur le seul projet P26-501 (CDV 1) ; 2026-01 : 100,0 JH, dont 25,0 sur P26-502.

    Les deux mois sont publiés (trois collaborateurs). Écart du total (département = CDV) : +20,0 JH (+25 %) ;
    projets actifs : 1 en décembre, 2 en janvier, soit +1.
    """
    a, b, c = EQUIPE

    def projet(qui: Personne, mois: str, code: str, jh: float) -> dict[str, Cellule]:
        libelle = "Projet Pe" if code == "P26-501" else "Projet Qu"
        return ligne(
            qui,
            mois,
            parent="1 - Urbanisme",
            activite=f"{code} {libelle}",
            objet=code,
            interne=jh,
        )

    return [
        projet(a, "2025-12", "P26-501", 30.0),
        projet(b, "2025-12", "P26-501", 25.0),
        projet(c, "2025-12", "P26-501", 25.0),
        projet(a, "2026-01", "P26-501", 50.0),
        projet(b, "2026-01", "P26-501", 25.0),
        projet(c, "2026-01", "P26-502", 25.0),
    ]


def _paragraphes_vs_precedent(produite: Produite, numero: int) -> list[str]:
    return [
        normaliser(p)
        for p in _paragraphes(produite, numero)
        if "vs le mois précédent" in normaliser(p)
    ]


# SPEC-0011 CA-57
@pytest.mark.parametrize("cumul", [False, True], ids=["isole", "cumul"])
def test_janvier_compare_a_decembre_de_l_annee_precedente(
    tmp_path: Path, cumul: bool
) -> None:
    # Révision du 2026-11-26 : pour M = janvier, la comparaison au mois précédent (décembre de l'année
    # précédente, publié et non nul) s'écrit même si aucun mois publié ne précède M dans son année, et la
    # mention « premier mois… » n'est pas écrite. Remplace le test de CA-31 du même nom (révision du 2026-11-23).
    produite = produire_presentation(
        tmp_path, jeu_ppt(_jeu_janvier_apres_decembre()), mois="2026-01", cumul=cumul
    )

    ecarts: list[str] = []
    # Note CDV (« Total des CDV ») et note Activités (« Total du département ») : +20,0 JH (+25 %) vs 2025-12.
    for numero in (2, 3):
        cites = _paragraphes_vs_precedent(produite, numero)
        if not any("+20,0 JH (+25 %)" in p for p in cites):
            ecarts.append(
                f"{NOTES[numero]} : pas de +20,0 JH (+25 %) vs le mois précédent"
            )
    # Note Projets : projets actifs face au mois précédent, écart en nombre entier (1 → 2).
    cites = _paragraphes_vs_precedent(produite, 4)
    if not any(re.search(r"\+1(?![\d,])", p) for p in cites):
        ecarts.append("Projets : pas d'écart +1 projet actif vs le mois précédent")
    for numero in (2, 3, 4):
        if DEBUT_MENTION in normaliser(_note(produite, numero)):
            ecarts.append(f"{NOTES[numero]} : mention « premier mois… » présente")

    assert ecarts == [], (ecarts, [_note(produite, n) for n in (2, 3, 4)])


def _mention(produite: Produite) -> bool:
    return DEBUT_MENTION in normaliser(_note(produite, 2))


# SPEC-0011 CA-58
@pytest.mark.parametrize(
    "precedent",
    ["aucun_mois_anterieur", "decembre_non_publie"],
)
def test_mention_premier_mois_quand_aucun_mois_publie_anterieur(
    tmp_path: Path, precedent: str
) -> None:
    # 2026-01 est le premier mois publié de la table ; un 2025-12 non publié (deux collaborateurs) ne change rien.
    saisies = _jeu_volume([("2026-01", 90.0), ("2026-02", 95.0)])
    if precedent == "decembre_non_publie":
        saisies += _non_publie("2025-12")
    produite = produire_presentation(tmp_path, jeu_ppt(saisies), mois="2026-01")

    assert MENTION_PREMIER_MOIS in normaliser(_note(produite, 2)), _note(produite, 2)


# SPEC-0011 CA-58
def test_pas_de_mention_quand_decembre_est_publie(tmp_path: Path) -> None:
    produite = produire_presentation(
        tmp_path, jeu_ppt(_jeu_janvier_apres_decembre()), mois="2026-01"
    )

    assert not _mention(produite), _note(produite, 2)


# SPEC-0011 CA-58
def test_pas_de_mention_quand_decembre_est_publie_avec_cdv_a_zero(
    tmp_path: Path,
) -> None:
    # 2025-12 est publié (trois collaborateurs) mais sans aucune saisie de CDV : total des CDV = 0.
    a, b, c = EQUIPE
    decembre = [ligne(qui, "2025-12", interne=10.0) for qui in (a, b, c)]
    produite = produire_presentation(
        tmp_path,
        jeu_ppt(decembre + _jeu_volume([("2026-01", 90.0)])),
        mois="2026-01",
    )

    assert not _mention(produite), _note(produite, 2)


# SPEC-0011 CA-58
def test_pas_de_mention_quand_le_mois_precedent_n_est_pas_publie(
    tmp_path: Path,
) -> None:
    # M = 2026-03 : 2026-01 publié, 2026-02 non publié.
    saisies = _jeu_volume([("2026-01", 80.0), ("2026-03", 90.0)]) + _non_publie(
        "2026-02"
    )
    produite = produire_presentation(tmp_path, jeu_ppt(saisies), mois="2026-03")

    assert not _mention(produite), _note(produite, 2)


# SPEC-0011 CA-58
def test_silence_quand_decembre_non_publie_et_novembre_publie(tmp_path: Path) -> None:
    # M = 2026-01 : 2025-12 non publié, 2025-11 publié. Aucune comparaison possible (mois précédent non publié,
    # aucun mois publié antérieur dans l'année de M), et pas de mention : silence voulu (décision du 2026-11-26).
    saisies = _jeu_volume([("2025-11", 80.0), ("2026-01", 90.0)]) + _non_publie(
        "2025-12"
    )
    produite = produire_presentation(tmp_path, jeu_ppt(saisies), mois="2026-01")
    note = normaliser(_note(produite, 2))

    assert DEBUT_MENTION not in note, note
    assert "vs le mois précédent" not in note, note
    assert "vs moyenne" not in note, note


# SPEC-0011 CA-48
def test_projet_a_zero_jh_suivi_mais_pas_actif_en_cumul(tmp_path: Path) -> None:
    # Cumul jusqu'à Septembre 2026. P26-501 a du consommé en août et en septembre ; P26-777 n'a qu'une ligne
    # de Septembre à 0 JH (catégorie Projets) : suivi (Projets distincts = 2), mais pas actif ce mois-là (1).
    a, b, c = EQUIPE
    saisies: list[dict[str, Cellule]] = []
    for mois in ("2026-08", "2026-09"):
        saisies += [
            ligne(
                a,
                mois,
                parent="1 - Urbanisme",
                activite="P26-501 Projet Pe",
                objet="P26-501",
                interne=2.0,
            ),
            ligne(b, mois, interne=1.0),
            ligne(c, mois, interne=1.0),
        ]
    saisies.append(
        ligne(
            c,
            "2026-09",
            parent="1 - Urbanisme",
            activite="P26-777 Projet Zero",
            objet="P26-777",
            interne=0.0,
        )
    )
    produite = produire_presentation(
        tmp_path, jeu_ppt(saisies), mois="2026-09", cumul=True
    )

    note = normaliser(_note(produite, 4))
    assert "sur le seul mois de Septembre" in note, note
    assert re.search(r"(?<!\d)2 projets", note), f"nombre de projets suivis : {note}"
    actifs = re.search(r"(\d+) projets? actifs? \(consommé non nul\)", note)
    assert actifs, f"« projets actifs (consommé non nul) » absent : {note}"
    assert actifs.group(1) == "1", note
    chiffre = produite.pptx.diapositive(4).chiffre_cle("Projets distincts")
    assert re.search(r"(?<!\d)2(?!\d)", chiffre), chiffre


# SPEC-0011 CA-32
def test_chiffres_du_mois_seul_en_cumul_seulement(
    complet_09: Produite, complet_09_cumul: Produite
) -> None:
    # Septembre seul : consommé des projets = P26-501 2,0 + P26-502 1,5 + P26-200 0 = 3,5 JH.
    cumul = _note(complet_09_cumul, 4)
    assert "sur le seul mois de Septembre" in cumul, cumul
    assert "3,5" in cumul, cumul
    isole = _note(complet_09, 4)
    assert "sur le seul mois" not in isole, isole


def _saisies_en_cours(paragraphe: str) -> bool:
    texte = paragraphe.casefold()
    return "saisies" in texte and "en cours" in texte


# SPEC-0011 CA-33
def test_vigilance_sur_le_dernier_mois_publie(
    complet_09: Produite, complet_08: Produite
) -> None:
    for numero, sujet in NOTES.items():
        assert _saisies_en_cours(_vigilance(complet_09, numero)), (
            sujet,
            _note(complet_09, numero),
        )
        assert not any(
            _saisies_en_cours(p) for p in _paragraphes(complet_08, numero)
        ), (sujet, _note(complet_08, numero))


# SPEC-0011 CA-34
def test_regroupement_qui_concentre_les_alertes(tmp_path: Path) -> None:
    # Alertes : P26-200, P26-201 et P26-202 (sans saisie, Parent PIN-2 Dormant), P26-300 (inactif,
    # PIN-3 Ancien) : PIN-2 Dormant en concentre 3 sur 4.
    supplement = [
        ligne(
            EQUIPE[2],
            "2026-09",
            parent="PIN-2 Dormant",
            activite=f"P26-20{n} Projet endormi",
            objet=f"P26-20{n}",
            interne=0.0,
        )
        for n in (1, 2)
    ]
    produite = produire_presentation(tmp_path, jeu_complet(supplement), mois="2026-09")
    note = _note(produite, 4)

    assert (
        "Cet instantané ne permet pas de dire si la situation s'aggrave ou se résorbe."
        in note
    ), note
    concernes = [p for p in _paragraphes(produite, 4) if "PIN-2 Dormant" in p]
    assert concernes, note

    def nombres(paragraphe: str) -> set[str]:
        # Les noms de regroupement, les codes projet et la durée « 3 mois » ne sont pas des comptes.
        nettoye = re.sub(r"PIN-\d+ \w+|P\d{2}-\d{3}|\b3 mois\b", "", paragraphe)
        return set(re.findall(r"(?<![\d,])\d+(?![\d,])", nettoye))

    assert any({"3", "4"} <= nombres(p) for p in concernes), concernes


def _jeu_obc(
    arcurb: Sequence[float], isgove: Sequence[float]
) -> list[dict[str, Cellule]]:
    """2026-07 à 2026-09 : ARCURB et ISGOVE consommés aux valeurs mensuelles données (réparties sur trois
    collaborateurs pour ARCURB) ; `OPESEC`, sans budget, 5 JH en septembre."""
    a, b, c = EQUIPE
    saisies: list[dict[str, Cellule]] = []
    for mois, jh_arcurb, jh_isgove in zip(
        ("2026-07", "2026-08", "2026-09"), arcurb, isgove, strict=True
    ):
        saisies += [
            ligne(qui, mois, objet="ARCURB", interne=jh_arcurb / 3) for qui in (a, b, c)
        ]
        saisies.append(ligne(b, mois, objet="ISGOVE", interne=jh_isgove))
    saisies.append(ligne(c, "2026-09", objet="OPESEC", interne=5.0))
    return saisies


BUDGET_120: list[tuple[Cellule, Cellule, Cellule]] = [
    ("ARCURB", "100 JH", "20 JH"),
    ("ISGOVE", "100 JH", "20 JH"),
]


# SPEC-0011 CA-35
def test_depassement_de_la_prevision_au_rythme(tmp_path: Path) -> None:
    # Cumul jusqu'à septembre, budgets annuels 120 JH, prévision au rythme 90 JH : ARCURB 99 JH (110 %),
    # ISGOVE 80 JH (89 %).
    produite = produire_presentation(
        tmp_path / "depassement",
        jeu_ppt(_jeu_obc([33.0, 33.0, 33.0], [26.0, 27.0, 27.0]), BUDGET_120),
        mois="2026-09",
        cumul=True,
    )
    note = _note(produite, 5)
    paragraphes = _paragraphes(produite, 5)

    cites = [p for p in paragraphes if "110 % de la prévision" in p]
    assert cites and all("ARCURB" in p for p in cites), note
    assert not any("ISGOVE" in p for p in cites), note
    assert "89 % de la prévision" not in note, note
    assert "Aucun OBC ne dépasse sa prévision au rythme" not in note, note
    assert "OPESEC" in _vigilance(produite, 5), note

    sans = produire_presentation(
        tmp_path / "sans_depassement",
        jeu_ppt(_jeu_obc([26.0, 27.0, 27.0], [26.0, 27.0, 27.0]), BUDGET_120),
        mois="2026-09",
        cumul=True,
    )
    assert "Aucun OBC ne dépasse sa prévision au rythme" in _note(sans, 5), _note(
        sans, 5
    )
