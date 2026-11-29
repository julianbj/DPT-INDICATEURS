"""SPEC-0012 : contenu de la page individuelle — bloc de données (SRV-018, SRV-007), assemblage (SRV-008),
identification, traçabilité, pages du site inchangées — CA-11 à CA-13, CA-17, CA-19 à CA-21, CA-24, CA-26,
CA-28, CA-39, CA-41 à CA-43 (parties vérifiables en Python), ECR-008 RN-4.

Le rendu des trois vues est vérifié sous `node --test` (tests/js/spec_0012_page.test.js).
Interface : docstring de `tests/fabriques_individuel.py`. Fonctionnalité non implémentée à l'écriture de ces
tests : ils échouent tant que le code n'existe pas.
"""

import hashlib
import html
import re
from collections import defaultdict
from dataclasses import dataclass
from html.parser import HTMLParser
from pathlib import Path

import pytest
from fabriques import (
    NOM_BUDGET,
    NOM_CHARGES,
    NOM_PLANIF,
    Chemins,
    Jeu,
    Personne,
    produire,
    regle,
)
from fabriques_individuel import (
    A1,
    A4,
    DATE_AFFICHEE,
    NOM_A1,
    NOMS_INTERNES,
    PARENT_PROJETS,
    POLE_A,
    POLE_B,
    TOUS,
    individuels,
    jeu_base,
    jeu_non_publie,
    lancer_individuel,
    mots_de_nom,
    saisie_09,
    sources,
    table_titulaire,
    texte_visible,
)
from fabriques_site import (
    Json,
    bloc,
    blocs_style,
    chaines,
    contient_mot,
    copier_site,
    csp,
    decoder_table,
    empreinte_csp,
    fichiers,
    hors_scripts,
    jeu,
    lancer_site,
    modifier_bibliotheque,
    nom_page,
    personne,
    saisie_mois,
    scripts_executables,
    versions,
)
from test_spec_0003_commande import _Ressources
from test_spec_0008_embarque import CLES_BLOC_PUBLIC, assert_bloc_public_inchange

# Liste fermée du bloc individuel (CA-42, M-34, M-40) : une clé de plus fait échouer les tests.
CLES_BLOC_INDIVIDUEL = frozenset(
    {"version", "meta", "categories", "table", "table_publique", "effectifs"}
)
CLES_META_INDIVIDUEL = frozenset(
    {
        "date_generation",
        "periode",
        "mois_non_publies",
        "mois_table",
        "titulaire",
        "pole_titulaire",
        "sources",
    }
)
CLES_SOURCE = frozenset({"sha256", "date_modification"})
SOURCES = ("charges", "planif", "budget_obc", "bascules")
# Métadonnées de la page publique, figées par CA-39 (SPEC-0003 et ADR-0006).
CLES_META_PUBLIQUE = frozenset(
    {"date_generation", "periode", "mois_non_publies", "sources"}
)
COLONNES_RETIREES = ("id_collaborateur", "nom", "est_prestataire")
CLES_INDICATEURS_SPEC_0002 = (
    "indicateurs",
    "lignes_projet",
    "planif_sans_saisie",
    "base_projection_obc",
    "budget_obc",
    "postes_obc",
)
NOSCRIPT = "Cette page a besoin de JavaScript pour afficher les indicateurs."


@dataclass(frozen=True)
class Produite:
    chemins: Chemins
    sortie: Path
    html: str

    @property
    def bloc(self) -> Json:
        return bloc(self.html)


def produire_page(
    tmp_path: Path, jeu_sources: Jeu, titulaire: Personne, relatif: str
) -> Produite:
    chemins = sources(tmp_path, jeu_sources)
    sortie = tmp_path / "sortie_test"
    execution = lancer_individuel(chemins, sortie, collaborateur=titulaire.ident)
    assert execution.code == 0, execution.erreur
    assert individuels(fichiers(sortie)) == [relatif], sorted(fichiers(sortie))
    return Produite(chemins, sortie, (sortie / relatif).read_text(encoding="utf-8"))


@pytest.fixture
def page_a1(tmp_path: Path) -> Produite:
    return produire_page(tmp_path, jeu_base(), A1, NOM_A1)


def _cles(valeur: Json) -> set[str]:
    """Toutes les clés d'objets d'une valeur JSON décodée."""
    trouvees: set[str] = set()
    if isinstance(valeur, dict):
        for cle, sous in valeur.items():
            trouvees.add(str(cle))
            trouvees |= _cles(sous)
    elif isinstance(valeur, list):
        for sous in valeur:
            trouvees |= _cles(sous)
    return trouvees


# SPEC-0012 CA-11
def test_table_du_titulaire_exactement_ses_lignes(page_a1: Produite) -> None:
    contenu = page_a1.bloc
    assert contenu["version"] == "individuel"
    lignes = table_titulaire(page_a1.html)
    faits = [
        f for f in produire(page_a1.chemins).table if f.id_collaborateur == A1.ident
    ]
    assert faits, "le jeu doit donner des lignes au titulaire"
    assert len(lignes) == len(faits)

    def sommes(
        couples: list[tuple[str, float, float]],
    ) -> dict[str, tuple[float, float]]:
        totaux: dict[str, list[float]] = defaultdict(lambda: [0.0, 0.0])
        for mois, interne, at in couples:
            totaux[mois][0] += interne
            totaux[mois][1] += at
        return {m: (round(i, 6), round(a, 6)) for m, (i, a) in totaux.items()}

    assert sommes(
        [
            (str(lg["annee_mois"]), float(lg["jh_interne"]), float(lg["jh_at"]))
            for lg in lignes
        ]
    ) == sommes([(f.annee_mois, f.jh_interne, f.jh_at) for f in faits])
    colonnes = contenu["table"]["colonnes"]
    for retiree in COLONNES_RETIREES:
        assert retiree not in colonnes, retiree
        assert retiree not in contenu["table"]["dictionnaires"], retiree


# SPEC-0012 CA-12
def test_aucun_identifiant_ni_nom_d_un_autre(page_a1: Produite) -> None:
    page = page_a1.html
    visible = texte_visible(page).casefold()
    donnees = "\n".join(chaines(page_a1.bloc)).casefold()
    for qui in TOUS:
        # Identifiant : ni dans le fichier entier, ni dans les données décodées (celui du titulaire compris).
        assert qui.ident.casefold() not in page.casefold(), qui.ident
        assert qui.ident.casefold() not in donnees, qui.ident
        if qui == A1:
            continue
        assert qui.nom.casefold() not in visible, qui.nom
        for mot in mots_de_nom(qui):
            assert not contient_mot(texte_visible(page), mot), mot


# SPEC-0012 CA-13
def test_composition_publique_egale_a_celle_de_la_page_publique(tmp_path: Path) -> None:
    produite = produire_page(tmp_path, jeu_non_publie(), A1, NOM_A1)
    sortie_pages = tmp_path / "sortie_pages"
    generer = lancer_site(produite.chemins, sortie_pages)
    assert generer.code == 0, generer.erreur
    publique = bloc(
        (sortie_pages / nom_page("public", "2026-09")).read_text(encoding="utf-8")
    )
    individuel = produite.bloc

    assert individuel["table_publique"]["colonnes"] == publique["table"]["colonnes"]
    assert decoder_table(individuel["table_publique"]) == decoder_table(
        publique["table"]
    )
    assert individuel["effectifs"] == publique["effectifs"]
    assert (
        individuel["meta"]["mois_non_publies"] == publique["meta"]["mois_non_publies"]
    )
    assert individuel["meta"]["mois_non_publies"] == ["2026-09"]
    cles = _cles(individuel)
    for interdite in ("lignes_projet", "planif_sans_saisie", "base_projection_obc"):
        assert interdite not in cles, interdite


# SPEC-0012 CA-17 (titre et absence du mot NOMINATIF ; le bandeau est vérifié sous node --test)
def test_titre_personnel_et_aucun_mot_nominatif(page_a1: Produite) -> None:
    titres = re.findall(
        r"<title>(.*?)</title>", page_a1.html, re.DOTALL | re.IGNORECASE
    )
    assert len(titres) == 1, titres
    assert html.unescape(titres[0]) == f"Indicateurs de {A1.nom} (personnel)"
    hors_code = html.unescape(hors_scripts(page_a1.html)) + "\n".join(
        chaines(page_a1.bloc)
    )
    assert not contient_mot(hors_code, "NOMINATIF")


# SPEC-0012 CA-19 (données de traçabilité ; leur affichage est vérifié sous node --test)
def test_tracabilite_sans_nom_de_fichier_source(page_a1: Produite) -> None:
    meta = page_a1.bloc["meta"]
    assert meta["date_generation"] == DATE_AFFICHEE
    assert meta["periode"] == {"premier": "2026-07", "dernier": "2026-09"}
    chemins = page_a1.chemins
    attendues = {
        "charges": chemins.charges,
        "planif": chemins.planif,
        "budget_obc": chemins.budget,
        "bascules": chemins.bascules,
    }
    assert set(meta["sources"]) == set(SOURCES)
    for cle, chemin in attendues.items():
        source = meta["sources"][cle]
        assert source["sha256"] == hashlib.sha256(chemin.read_bytes()).hexdigest(), cle
        assert re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(source["date_modification"])), cle
        assert "fichier" not in source, cle
    for nom in (NOM_CHARGES, NOM_PLANIF, NOM_BUDGET, chemins.bascules.name):
        assert nom not in page_a1.html, nom
        assert nom not in "\n".join(chaines(page_a1.bloc)), nom


# SPEC-0012 CA-20
def test_deux_executions_fichiers_identiques_octet_pour_octet(tmp_path: Path) -> None:
    chemins = sources(tmp_path, jeu_base())
    produits: list[dict[str, bytes]] = []
    for rang in (1, 2):
        sortie = tmp_path / f"sortie_{rang}"
        execution = lancer_individuel(chemins, sortie, tous=True)
        assert execution.code == 0, execution.erreur
        ecrits = fichiers(sortie)
        produits.append({n: ecrits[n] for n in individuels(ecrits)})
    assert sorted(produits[0]) == sorted(NOMS_INTERNES.values())
    assert produits[0] == produits[1]


def _insertion_de_styles() -> bool:
    return any(bool(b["insere_styles"]) for b in versions())


# SPEC-0012 CA-21 (SPEC-0003 CA-23 et CA-7 sur chaque fichier individuel)
def test_politique_de_securite_et_aucune_ressource_externe(tmp_path: Path) -> None:
    chemins = sources(tmp_path, jeu_base())
    sortie = tmp_path / "sortie_test"
    execution = lancer_individuel(chemins, sortie, tous=True)
    assert execution.code == 0, execution.erreur
    ecrits = fichiers(sortie)
    assert individuels(ecrits)
    for relatif in individuels(ecrits):
        page = ecrits[relatif].decode("utf-8")
        politique = csp(page)
        assert politique.get("default-src") == ["'none'"], relatif
        assert politique.get("img-src") == ["data:"]
        assert politique.get("base-uri") == ["'none'"]
        assert politique.get("form-action") == ["'none'"]
        assert "connect-src" not in politique
        script_src = politique["script-src"]
        assert "'unsafe-inline'" not in script_src and "'unsafe-eval'" not in script_src
        assert sorted(script_src) == sorted(
            {empreinte_csp(s) for s in scripts_executables(page)}
        )
        if _insertion_de_styles():
            assert politique["style-src"] == ["'unsafe-inline'"]
        else:
            styles = blocs_style(page)
            assert len(styles) == 1
            assert politique["style-src"] == [empreinte_csp(styles[0])]
        analyseur = _Ressources()
        analyseur.feed(page)
        assert [lien for lien in analyseur.liens if not lien.startswith("#")] == []
        css = "\n".join(blocs_style(page) + analyseur.styles)
        assert "@import" not in css.casefold()
        for argument in re.findall(r"url\(\s*['\"]?([^'\")\s]*)", css, re.IGNORECASE):
            assert argument.startswith("data:"), argument


# SPEC-0012 CA-21 (SPEC-0003 CA-25 : bibliothèque modifiée, arrêt avant tout fichier écrit)
@pytest.mark.parametrize("nom", ["chart.js", "chartjs-plugin-datalabels"])
@pytest.mark.parametrize("tous", [True, False], ids=["tous", "collaborateur"])
def test_bibliotheque_modifiee_arrete_avant_tout_fichier(
    nom: str, tous: bool, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    site = copier_site(tmp_path, monkeypatch)
    modifier_bibliotheque(site, nom, b" ", mettre_a_jour_empreinte=False)
    chemins = sources(tmp_path, jeu_base())
    sortie = tmp_path / "sortie_test"

    execution = lancer_individuel(
        chemins, sortie, tous=tous, collaborateur=None if tous else A1.ident
    )

    assert execution.code != 0
    assert fichiers(sortie) == {}
    assert nom in execution.erreur.casefold()


# SPEC-0012 CA-24
def test_equipe_du_pole_de_la_saisie_la_plus_recente(tmp_path: Path) -> None:
    base = jeu_base()
    saisies = [
        {**s, "Pôle Ogur": POLE_B}
        if s["ID"] == A1.ident and s["MOIS"] == 9.0
        else ({**s, "Pôle Ogur": POLE_A} if s["ID"] == A1.ident else s)
        for s in base.saisies
    ]
    produite = produire_page(tmp_path, jeu(saisies), A1, NOM_A1)

    assert produite.bloc["meta"]["pole_titulaire"] == POLE_B


# SPEC-0012 CA-24 (« après les bascules de pôle », section 5)
def test_equipe_apres_bascule_de_pole(tmp_path: Path) -> None:
    arrivee = "A.5.3.0"
    jeu_bascule = Jeu(
        saisies=jeu_base().saisies, regles=[regle(POLE_A, arrivee, [A1.ident])]
    )
    produite = produire_page(tmp_path, jeu_bascule, A1, NOM_A1)

    assert produite.bloc["meta"]["pole_titulaire"] == arrivee


# SPEC-0012 CA-26 (partie Python : le pôle jamais publié n'a aucune ligne dans la composition embarquée)
def test_pole_jamais_publie_absent_de_la_composition(tmp_path: Path) -> None:
    # POLE_B ne compte que A4 et le prestataire : il n'atteint jamais k = 3.
    produite = produire_page(tmp_path, jeu_base(), A4, NOMS_INTERNES[A4])
    contenu = produite.bloc

    assert contenu["meta"]["pole_titulaire"] == POLE_B
    publiques = decoder_table(contenu["table_publique"])
    assert publiques, "la composition publique embarquée est complète"
    assert all(lg["pole"] != POLE_B for lg in publiques)
    assert all(e["pole"] != POLE_B for e in contenu["effectifs"])


# SPEC-0012 CA-28 (partie Python : lignes du titulaire avec le mois non publié, partie publique sans lui)
def test_mois_non_publie_dans_les_lignes_du_titulaire_seulement(tmp_path: Path) -> None:
    produite = produire_page(tmp_path, jeu_non_publie(), A1, NOM_A1)
    contenu = produite.bloc

    mois_titulaire = {lg["annee_mois"] for lg in table_titulaire(produite.html)}
    assert {"2026-08", "2026-09"} <= mois_titulaire
    assert contenu["meta"]["mois_table"] == ["2026-07", "2026-08", "2026-09"]
    assert contenu["meta"]["mois_non_publies"] == ["2026-09"]
    assert all(
        lg["annee_mois"] != "2026-09" for lg in decoder_table(contenu["table_publique"])
    )
    assert all(e["annee_mois"] != "2026-09" for e in contenu["effectifs"])


# SPEC-0012 CA-39 (partie Python : blocs des pages inchangés ; la navigation est vérifiée sous node --test)
def test_pages_du_site_inchangees(tmp_path: Path) -> None:
    chemins = sources(tmp_path, jeu_base())
    sortie = tmp_path / "sortie_pages"
    execution = lancer_site(chemins, sortie)
    assert execution.code == 0, execution.erreur
    publique = bloc(
        (sortie / nom_page("public", "2026-09")).read_text(encoding="utf-8")
    )
    nominative = bloc(
        (sortie / nom_page("nominatif", "2026-09")).read_text(encoding="utf-8")
    )

    assert_bloc_public_inchange(publique)
    assert set(publique) == CLES_BLOC_PUBLIC
    assert set(publique["meta"]) == CLES_META_PUBLIQUE
    for source in publique["meta"]["sources"].values():
        assert set(source) == CLES_SOURCE
    assert publique["version"] == "public"
    assert nominative["version"] == "nominatif"
    for contenu in (publique, nominative):
        assert "individuel" not in contenu["version"]
        assert "titulaire" not in contenu["meta"]
        assert "table_publique" not in contenu


EX = personne("ex", 7)
PROJET_PARTAGE = "P26-777"


# SPEC-0012 CA-41 (M-34)
def test_libelle_d_un_autre_jamais_dans_le_fichier(tmp_path: Path) -> None:
    # 2026-09 : A1 et EX seulement (non publié). EX y saisit l'activité de plus grand Total JH du projet.
    supplement = [
        saisie_mois(
            A1,
            "2026-08",
            pole=POLE_A,
            activite=f"{PROJET_PARTAGE} Étude amont",
            parent=PARENT_PROJETS,
        ),
        saisie_09(A1, activite=f"{PROJET_PARTAGE} Étude amont", parent=PARENT_PROJETS),
        saisie_09(
            EX,
            activite=f"{PROJET_PARTAGE} Activité réservée",
            parent=PARENT_PROJETS,
            jh_interne=5.0,
        ),
    ]
    produite = produire_page(
        tmp_path, jeu_non_publie(supplement, presents_09=(A1,)), A1, NOM_A1
    )
    assert "Activité réservée" in "\n".join(
        f.activite for f in produire(produite.chemins).table
    ), "le jeu doit contenir le libellé de l'autre collaborateur"

    assert "Activité réservée" not in html.unescape(produite.html)
    assert "Activité réservée" not in "\n".join(chaines(produite.bloc))
    lignes = table_titulaire(produite.html)
    partage = [lg for lg in lignes if lg["cle_projet"] == PROJET_PARTAGE]
    assert partage and {lg["libelle_projet"] for lg in partage} == {"Étude amont"}
    table = produite.bloc["table"]
    rang = {c: i for i, c in enumerate(table["colonnes"])}
    for colonne, entrees in table["dictionnaires"].items():
        utilises = {cellules[rang[colonne]] for cellules in table["lignes"]}
        assert utilises == set(range(len(entrees))), (
            f"dictionnaire « {colonne} » : entrée sans ligne du titulaire"
        )


# SPEC-0012 CA-42 (M-34, M-40)
def test_liste_de_cles_fermee(page_a1: Produite) -> None:
    contenu = page_a1.bloc
    assert set(contenu) == CLES_BLOC_INDIVIDUEL
    assert set(contenu["meta"]) == CLES_META_INDIVIDUEL
    assert set(contenu["meta"]["sources"]) == set(SOURCES)
    for source in contenu["meta"]["sources"].values():
        assert set(source) == CLES_SOURCE
    for interdite in CLES_INDICATEURS_SPEC_0002:
        assert interdite not in contenu, interdite
    assert contenu["meta"]["titulaire"] == A1.nom
    assert contenu["meta"]["pole_titulaire"] == POLE_A


class _Balises(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.titres: list[str] = []
        self.metas: list[dict[str, str | None]] = []
        self._dans_titre = False

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag == "title":
            self.titres.append("")
            self._dans_titre = True
        elif tag == "meta":
            self.metas.append(dict(attrs))

    def handle_endtag(self, tag: str) -> None:
        if tag == "title":
            self._dans_titre = False

    def handle_data(self, data: str) -> None:
        if self._dans_titre:
            self.titres[-1] += data


HOSTILE = Personne(
    "qho_0008",
    'Exemple</title><meta http-equiv="refresh" content="0;url=http://exemple.invalid">',
    "Fictif",
    "qho@exemple.test",
)


# SPEC-0012 CA-43 (M-35 ; le bandeau est vérifié sous node --test)
def test_nom_hostile_echappe_dans_le_titre(tmp_path: Path) -> None:
    supplement = [
        saisie_mois(HOSTILE, m, pole=POLE_A) for m in ("2026-07", "2026-08", "2026-09")
    ]
    chemins = sources(tmp_path, jeu_base(supplement))
    sortie = tmp_path / "sortie_test"
    execution = lancer_individuel(chemins, sortie, collaborateur=HOSTILE.ident)
    assert execution.code == 0, execution.erreur
    noms = individuels(fichiers(sortie))
    assert len(noms) == 1, noms
    page = (sortie / noms[0]).read_text(encoding="utf-8")

    balises = _Balises()
    balises.feed(page)
    assert len(balises.titres) == 1, balises.titres
    assert balises.titres[0] == f"Indicateurs de {HOSTILE.nom} (personnel)"
    for meta in balises.metas:
        assert (meta.get("http-equiv") or "").casefold() != "refresh", meta
    statique = hors_scripts(page)
    assert statique.casefold().count("</title>") == 1


def test_garde_fou_du_jeu_de_ca43(tmp_path: Path) -> None:
    """Le nom hostile de CA-43 passe la lecture des sources tel quel (titulaire interne)."""
    supplement = [
        saisie_mois(HOSTILE, m, pole=POLE_A) for m in ("2026-07", "2026-08", "2026-09")
    ]
    table = produire(sources(tmp_path, jeu_base(supplement))).table
    assert {f.nom for f in table if f.id_collaborateur == HOSTILE.ident} == {
        HOSTILE.nom
    }
    assert not any(
        f.est_prestataire for f in table if f.id_collaborateur == HOSTILE.ident
    )


# ECR-008 RN-4
def test_message_noscript_de_la_coquille(page_a1: Produite) -> None:
    noscripts = re.findall(
        r"<noscript>(.*?)</noscript>", page_a1.html, re.DOTALL | re.IGNORECASE
    )
    assert len(noscripts) == 1, noscripts
    assert NOSCRIPT in html.unescape(noscripts[0])
    # Le message est hors de `<main id="application">`, avec l'en-tête : il reste seul sans JavaScript.
    assert re.search(r"<header\b.*?</header>", page_a1.html, re.DOTALL)
