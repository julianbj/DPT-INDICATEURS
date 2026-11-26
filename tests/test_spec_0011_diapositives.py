"""SPEC-0011 : diapositives, graphiques natifs et charte (CA-18 à CA-25), projets à plusieurs classifications
(CA-40, CA-41).

Interface : docstring de `tests/conftest.py`, section SPEC-0011 ; aides : `tests/fabriques_presentation.py`.
Fonctionnalité non implémentée à l'écriture de ces tests : ils échouent tant que le code n'existe pas.
"""

import re
from pathlib import Path

import pytest
from fabriques import Cellule
from fabriques_presentation import (
    EQUIPE,
    GENERE_LE,
    TITRES,
    Diapositive,
    Graphique,
    Pptx,
    Produite,
    couleur_groupe,
    dimensions_pptx,
    hex_variable,
    jeu_complet,
    jeu_ppt,
    ligne,
    periode,
    produire_presentation,
    types_graphiques_pptx,
)
from fabriques_site import copier_site

EMU_LARGEUR_16_9 = 12_192_000  # 13,333 pouces
EMU_HAUTEUR_16_9 = 6_858_000  # 7,5 pouces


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


def _premier_entier(texte: str) -> int:
    trouve = re.search(r"\d+", texte)
    assert trouve is not None, texte
    return int(trouve.group(0))


# SPEC-0011 CA-18
@pytest.mark.parametrize("cumul", [False, True], ids=["isole", "cumul"])
def test_cinq_diapositives_16_9_et_leurs_titres(
    complet_09: Produite, complet_09_cumul: Produite, cumul: bool
) -> None:
    produite = complet_09_cumul if cumul else complet_09
    nombre, largeur, hauteur = dimensions_pptx(produite.contenu)
    assert nombre == 5
    assert abs(largeur - EMU_LARGEUR_16_9) <= 1_000, largeur
    assert abs(hauteur - EMU_HAUTEUR_16_9) <= 1_000, hauteur
    attendus = [t.format(periode=periode("2026-09", cumul)) for t in TITRES]
    assert [d.titre for d in produite.pptx.diapositives] == attendus


# SPEC-0011 CA-19
def test_diapositive_de_titre(complet_09: Produite) -> None:
    # Septembre 2026 : 16,5 JH ; projets distincts P26-501, P26-502, P26-200 ; alertes : P26-200 (sans
    # saisie) et P26-300 (inactif).
    titre = complet_09.pptx.diapositive(1)
    assert "Septembre 2026" in titre.texte
    assert "16,5" in titre.chiffre_cle("Total JH (département)")
    assert _premier_entier(titre.chiffre_cle("Projets suivis")) == 3
    assert (
        _premier_entier(titre.chiffre_cle("Alertes projet (sans saisie + inactif)"))
        == 2
    )
    assert GENERE_LE in titre.texte


# SPEC-0011 CA-20
def test_graphiques_natifs_et_aucune_image(complet_09: Produite) -> None:
    types = types_graphiques_pptx(complet_09.contenu)
    empilees = {"BAR_STACKED", "BAR_STACKED_100"}
    secteurs = {"PIE", "PIE_EXPLODED"}
    assert len(types) == 5
    assert types[0] == []
    assert len(types[1]) == 2 and set(types[1]) <= empilees, types[1]
    assert len(types[2]) == 1 and set(types[2]) <= secteurs, types[2]
    assert len(types[3]) == 2 and set(types[3]) <= secteurs, types[3]
    assert types[4] == ["BAR_CLUSTERED"], types[4]

    pptx = complet_09.pptx
    assert not [n for n in pptx.parties if n.startswith("ppt/media/")]
    for nom, donnees in pptx.parties.items():
        if nom.endswith(".xml"):
            assert b"<p:pic" not in donnees and b"<a:blip" not in donnees, nom


# SPEC-0011 CA-21
def test_categories_cdv_dans_l_ordre_parent_sans_cdv_nulle(tmp_path: Path) -> None:
    a, b, c = EQUIPE
    supplement: list[dict[str, Cellule]] = [
        ligne(a, "2026-09", parent="10 - Divers", activite="10-1 Divers", interne=1.0),
        ligne(b, "2026-09", parent="5 - Sécurité", activite="5-1 Revue", interne=0.0),
        ligne(c, "2026-08", parent="2 - Mobilité", activite="2-1 Étude", interne=1.0),
    ]
    produite = produire_presentation(
        tmp_path,
        jeu_ppt([*supplement[:1], *jeu_complet().saisies, *supplement[1:]]),
        mois="2026-09",
    )

    graphique = produite.pptx.diapositive(2).graphique_avec_serie("JH interne")
    assert graphique.serie("JH interne").categories == [
        "CDV 1",
        "CDV 3",
        "CDV 8",
        "CDV 10",
    ]


def _tableau_obc(diapositive: Diapositive) -> list[list[str]]:
    for tableau in diapositive.tableaux():
        if tableau and [c.texte for c in tableau[0]][:4] == [
            "Objet de coût",
            "Consommé",
            "Budget",
            "Écart",
        ]:
            return [[c.texte for c in rangee] for rangee in tableau]
    raise AssertionError(f"tableau OBC absent : {diapositive.tableaux()}")


# SPEC-0011 CA-22
def test_tableau_obc_postes_puis_projets_hors_socle(complet_09: Produite) -> None:
    diapositive = complet_09.pptx.diapositive(5)
    rangees = _tableau_obc(diapositive)
    (tableau,) = [
        t for t in diapositive.tableaux() if t and t[0][0].texte == "Objet de coût"
    ]

    assert [r[0] for r in rangees[1:3]] == ["ARCURB", "ISGOVE"], rangees
    premieres = [r[0] for r in rangees]
    assert "Projets hors socle" in premieres, rangees
    section = premieres.index("Projets hors socle")
    assert section >= 3
    assert tableau[section][0].fond == hex_variable("--bleu-petrole")
    assert len(rangees) > section + 1, "ligne du poste hors socle absente"
    poste = rangees[section + 1]
    assert poste[2] == "—" and poste[3] == "—", poste
    assert re.search(r"\d", poste[1]), "consommé du poste hors socle absent"


def _jeu_postes(
    consommes: dict[str, float],
) -> list[dict[str, Cellule]]:
    """Septembre 2026 : trois collaborateurs ; une ligne par objet de coût, plus un projet hors socle (2 JH)."""
    a, b, c = EQUIPE
    qui = [a, b, c]
    saisies = [
        ligne(qui[i % 3], "2026-09", objet=objet, interne=jh)
        for i, (objet, jh) in enumerate(consommes.items())
    ]
    saisies.append(
        ligne(
            c,
            "2026-09",
            parent="PIN-1 Instance",
            activite="P26-501 Projet Pe",
            objet="P26-501",
            interne=2.0,
        )
    )
    return saisies


def _categories_des_graphiques(diapositive: Diapositive) -> set[str]:
    return {
        categorie
        for graphique in diapositive.graphiques()
        for serie in graphique.series
        for categorie in serie.categories
    }


# SPEC-0011 CA-22
def test_tableau_obc_postes_non_budgetes_par_consomme_decroissant(
    tmp_path: Path,
) -> None:
    # Révision du 2026-11-23/24 : ARCURB (budgété) 1, ISGOVE (budgété) 3, OPESEC (non budgété) 2 : ordre
    # ISGOVE, OPESEC, ARCURB ; OPESEC a « — » en Budget et Écart et ne figure pas dans le graphique.
    produite = produire_presentation(
        tmp_path,
        jeu_ppt(_jeu_postes({"ARCURB": 1.0, "ISGOVE": 3.0, "OPESEC": 2.0})),
        mois="2026-09",
    )
    diapositive = produite.pptx.diapositive(5)
    rangees = _tableau_obc(diapositive)
    premieres = [r[0] for r in rangees]
    section = premieres.index("Projets hors socle")
    assert premieres[1:section] == ["ISGOVE", "OPESEC", "ARCURB"], rangees
    opesec = rangees[premieres.index("OPESEC")]
    assert opesec[2] == "—" and opesec[3] == "—", opesec
    assert re.search(r"2,0", opesec[1]), opesec
    assert rangees[premieres.index("ISGOVE")][2] != "—"
    assert len(rangees) > section + 1, "ligne du poste hors socle absente"
    categories = _categories_des_graphiques(diapositive)
    assert "OPESEC" not in categories, categories
    assert {"ARCURB", "ISGOVE"} <= categories, categories


# SPEC-0011 CA-53
def test_tableau_obc_a_consomme_egal_trie_par_libelle(tmp_path: Path) -> None:
    budget: list[tuple[Cellule, Cellule, Cellule]] = [
        ("ZETA", "120 JH", None),
        ("BETA", "120 JH", None),
    ]
    produite = produire_presentation(
        tmp_path,
        jeu_ppt(
            _jeu_postes({"ZETA": 10.0, "ALPHA": 10.0, "BETA": 10.0}), budget=budget
        ),
        mois="2026-09",
    )
    rangees = _tableau_obc(produite.pptx.diapositive(5))
    premieres = [r[0] for r in rangees]
    section = premieres.index("Projets hors socle")
    assert premieres[1:section] == ["ALPHA", "BETA", "ZETA"], rangees


# SPEC-0011 CA-51
def test_signe_moins_typographique_et_espace_fine_insecable(tmp_path: Path) -> None:
    # Septembre isolé, budget ARCURB 120 JH et ISGOVE 60 JH : prévision du mois 10,0 et 5,0. ARCURB consommé
    # 5,0 → écart −5,0 ; ISGOVE consommé 4,96 → écart −0,04, écrit « +0,0 ».
    produite = produire_presentation(
        tmp_path / "ecarts",
        jeu_ppt(_jeu_postes({"ARCURB": 5.0, "ISGOVE": 4.96})),
        mois="2026-09",
    )
    rangees = _tableau_obc(produite.pptx.diapositive(5))
    par_poste = {r[0]: r for r in rangees}
    assert par_poste["ARCURB"][3] == "−5,0", par_poste["ARCURB"]
    assert par_poste["ISGOVE"][3] == "+0,0", par_poste["ISGOVE"]
    texte = "\n".join(d.texte + "\n" + d.notes for d in produite.pptx.diapositives)
    assert not re.search(r"(?<![\w\d])-\d", texte), (
        "trait d'union employé comme signe moins"
    )
    assert "−0,0" not in texte

    # Total de 1 234,5 JH : séparateur de milliers U+202F.
    a, b, c = EQUIPE
    gros = [
        ligne(a, "2026-09", interne=1000.0),
        ligne(b, "2026-09", interne=200.0),
        ligne(c, "2026-09", interne=34.5),
    ]
    total = produire_presentation(tmp_path / "total", jeu_ppt(gros), mois="2026-09")
    titre = total.pptx.diapositive(1)
    chiffre = titre.chiffre_cle("Total JH (département)")
    assert "1 234,5" in chiffre, repr(
        chiffre
    )  # texte normalisé : l'espace y est ramenée à « »
    # `normaliser` remplace U+202F : le séparateur est vérifié sur le texte brut des segments `a:t`.
    from fabriques_presentation import NS

    brut = [t.text or "" for t in titre.racine.iter(f"{{{NS['a']}}}t")]
    assert any("1 234,5" in t for t in brut), [t for t in brut if "234" in t]
    assert not any(re.search(r"1[  ]234,5", t) for t in brut), brut


# SPEC-0011 CA-23
def test_pied_de_page_des_diapositives_2_a_5(complet_09: Produite) -> None:
    pied = f"Source : export Sciforma · Septembre 2026 · {GENERE_LE}"
    for diapositive in complet_09.pptx.diapositives:
        texte = diapositive.texte
        if diapositive.numero == 1:
            assert "Source : export Sciforma" not in texte
            assert not re.search(r"\b1\s*/\s*5\b", texte), texte
        else:
            assert pied in texte, (diapositive.numero, texte)
            assert re.search(rf"(?<!\d){diapositive.numero} / 5(?!\d)", texte), (
                diapositive.numero,
                texte,
            )


def _proprietes_runs(diapositive: Diapositive) -> list[tuple[str | None, str | None]]:
    """(couleur, police) de chaque segment de texte du titre : `a:rPr`, sinon `a:pPr/a:defRPr`, sinon
    `a:lstStyle/a:lvl1pPr/a:defRPr` de la forme."""
    from fabriques_presentation import NS

    forme = diapositive.forme_titre().element
    corps = forme.find("p:txBody", NS)
    assert corps is not None
    style = corps.find("a:lstStyle/a:lvl1pPr/a:defRPr", NS)
    resultat: list[tuple[str | None, str | None]] = []
    for paragraphe in corps.findall("a:p", NS):
        defaut = paragraphe.find("a:pPr/a:defRPr", NS)
        for segment in paragraphe.findall("a:r", NS):
            texte = segment.find("a:t", NS)
            if texte is None or not (texte.text or "").strip():
                continue
            couleur = police = None
            for source in (segment.find("a:rPr", NS), defaut, style):
                if source is None:
                    continue
                element_couleur = source.find("a:solidFill/a:srgbClr", NS)
                if couleur is None and element_couleur is not None:
                    couleur = element_couleur.get("val", "").upper()
                element_police = source.find("a:latin", NS)
                if police is None and element_police is not None:
                    police = element_police.get("typeface")
            resultat.append((couleur, police))
    return resultat


def _projets(diapositive: Diapositive) -> tuple[Graphique, Graphique]:
    graphiques = diapositive.graphiques()
    assert len(graphiques) == 2, graphiques
    nombre = [g for g in graphiques if "nombre" in g.titre.casefold()]
    consomme = [g for g in graphiques if "consommé" in g.titre.casefold()]
    if len(nombre) == 1 and len(consomme) == 1:
        return nombre[0], consomme[0]
    return graphiques[0], graphiques[1]


# SPEC-0011 CA-24
def test_couleurs_et_police_de_la_charte(complet_09: Produite) -> None:
    pptx = complet_09.pptx
    for diapositive in pptx.diapositives:
        proprietes = _proprietes_runs(diapositive)
        assert proprietes, f"diapositive {diapositive.numero} : titre sans texte"
        assert all(p == ("154389", "Arial") for p in proprietes), (
            diapositive.numero,
            proprietes,
        )

    jh_par_cdv = pptx.diapositive(2).graphique_avec_serie("JH interne")
    assert jh_par_cdv.serie("JH interne").couleur == hex_variable("--bleu-moyen")
    assert jh_par_cdv.serie("JH AT").couleur == hex_variable("--vert-turquoise")

    for graphique in _projets(pptx.diapositive(4)):
        (serie,) = graphique.series
        assert serie.couleur_point("Hors Socle") == hex_variable("--bleu-petrole")
        assert serie.couleur_point("PRARCH") == hex_variable("--jaune")

    (groupes,) = pptx.diapositive(3).graphiques()[0].series
    for groupe in groupes.categories:
        assert groupes.couleur_point(groupe) == couleur_groupe(groupe), groupe


# SPEC-0011 CA-25
def test_couleur_lue_dans_la_feuille_de_style(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    site = copier_site(tmp_path, monkeypatch)
    feuille = site / "style.css"
    texte = feuille.read_text(encoding="utf-8")
    remplace, nombre = re.subn(
        r"(--bleu-moyen\s*:\s*)#[0-9A-Fa-f]{6}", r"\g<1>#123456", texte, count=1
    )
    assert nombre == 1
    feuille.write_text(remplace, encoding="utf-8")

    produite = produire_presentation(tmp_path, jeu_complet(), mois="2026-09")

    serie = (
        produite.pptx.diapositive(2)
        .graphique_avec_serie("JH interne")
        .serie("JH interne")
    )
    assert serie.couleur == "123456"


# --- Projets à plusieurs classifications ------------------------------------------------------------


def _parts(graphique: Graphique) -> dict[str, float]:
    (serie,) = graphique.series
    return {
        categorie: valeur or 0.0
        for categorie, valeur in zip(serie.categories, serie.valeurs, strict=True)
    }


# SPEC-0011 CA-40
def test_projet_hors_socle_et_prarch_compte_dans_les_deux_parts(tmp_path: Path) -> None:
    a, b, c = EQUIPE
    parent, activite = "PIN-1 Instance", "P26-601 Projet Mixte"
    saisies = [
        ligne(
            a,
            "2026-09",
            parent=parent,
            activite=activite,
            objet="P26-601",
            interne=10.0,
        ),
        ligne(
            b,
            "2026-09",
            parent=parent,
            activite=activite,
            objet="ARCH-PRARCH",
            interne=5.0,
        ),
        ligne(c, "2026-09", interne=1.0),
    ]
    produite = produire_presentation(tmp_path, jeu_ppt(saisies), mois="2026-09")
    diapositive = produite.pptx.diapositive(4)

    nombre, consomme = _projets(diapositive)
    assert _parts(nombre) == {"Hors Socle": 1.0, "PRARCH": 1.0}
    assert _parts(consomme) == pytest.approx({"Hors Socle": 10.0, "PRARCH": 5.0})
    # Révision du 2026-11-24 : le chiffre clé s'intitule « Projets distincts ».
    assert _premier_entier(diapositive.chiffre_cle("Projets distincts")) == 1


# SPEC-0011 CA-41
@pytest.mark.parametrize("avec_non_classe", [True, False], ids=["avec", "sans"])
def test_part_non_classe_des_graphiques_projets(
    tmp_path: Path, avec_non_classe: bool
) -> None:
    a, b, c = EQUIPE
    saisies = [
        ligne(
            a,
            "2026-09",
            parent="PIN-1 Instance",
            activite="P26-501 Projet Pe",
            objet="P26-501",
            interne=2.0,
        ),
        ligne(
            b,
            "2026-09",
            parent="PIN-1 Instance",
            activite="P26-502 Projet Qu",
            objet="ARCH-PRARCH",
            interne=1.0,
        ),
        # Classification vide : objet de coût ni de forme P??-???, ni PRARCH.
        ligne(
            c,
            "2026-09",
            parent="PIN-1 Instance",
            activite="P26-701 Projet Nc",
            objet="ARCURB",
            interne=1.5,
        )
        if avec_non_classe
        else ligne(c, "2026-09", interne=1.5),
    ]
    produite = produire_presentation(tmp_path, jeu_ppt(saisies), mois="2026-09")

    nombre, consomme = _projets(produite.pptx.diapositive(4))
    if avec_non_classe:
        assert _parts(nombre) == {"Hors Socle": 1.0, "PRARCH": 1.0, "Non classé": 1.0}
        assert _parts(consomme) == pytest.approx(
            {"Hors Socle": 2.0, "PRARCH": 1.0, "Non classé": 1.5}
        )
    else:
        assert "Non classé" not in _parts(nombre)
        assert "Non classé" not in _parts(consomme)
        assert _parts(nombre) == {"Hors Socle": 1.0, "PRARCH": 1.0}


def test_lecture_du_pptx_sur_un_fichier_vide_echoue() -> None:
    """Garde-fou des aides : une archive sans diapositive n'a ni titre ni graphique."""
    import io
    import zipfile

    tampon = io.BytesIO()
    with zipfile.ZipFile(tampon, "w") as archive:
        archive.writestr(
            "ppt/presentation.xml",
            '<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"/>',
        )
    assert Pptx(tampon.getvalue()).diapositives == []
