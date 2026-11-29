"""SPEC-0003 : encodage, injection et politique de sécurité de contenu (M-16, M-25), bibliothèques vendorisées
(M-20), coquille et charte — CA-20 à CA-25, CA-37, CA-38, CA-41, CA-43, CA-53.

Révision du 2026-11-13 (ADR-0006) : les pages examinées viennent d'un jeu dont tous les mois sont publiés,
pour que la table publique porte les libellés examinés.
"""

import hashlib
import html
import re
from datetime import date
from pathlib import Path

import pytest
from fabriques import Jeu, construire, produire, taches_coherentes
from fabriques_site import (
    DOSSIER_SITE,
    Json,
    Pages,
    bloc,
    blocs_style,
    chaines,
    copier_site,
    csp,
    empreinte_csp,
    fichiers,
    generer_pages,
    hors_scripts,
    jeu_tous_mois_publies,
    lancer_site,
    modifier_bibliotheque,
    scripts_executables,
    table_page,
    texte_bloc,
    versions,
)

HOSTILES = (
    "</script><script>alert(1)</script>",
    "<!--<script",
    "<img src=x onerror=alert(1)>",
    "Ligne séparée fin",
)

MARQUE = {
    "--jaune": "#FBAA00",
    "--orange": "#EE7326",
    "--rose-vif": "#EA528E",
    "--violet": "#A877B2",
    "--bordeaux": "#B32340",
    "--bleu-petrole": "#056B7D",
    "--vert-turquoise": "#00A97A",
    "--bleu-fonce": "#154389",
    "--bleu-moyen": "#006FB8",
    "--bleu-acier": "#7BA3D6",
    "--bleu-gris": "#C9D7EC",
    "--vert-eau-clair": "#41BCA0",
    "--taupe": "#A89263",
    "--beige-dore": "#BD9973",
    "--beige-rose": "#DDB788",
    "--beige-clair": "#E9DACA",
}
CDV = {
    f"--cdv-{n}": c
    for n, c in enumerate(
        [
            "#7E9BC7",
            "#F5AE7E",
            "#7FD4BD",
            "#F4A0C2",
            "#FDD37F",
            "#CFB4D5",
            "#7FB2BC",
            "#D8909F",
            "#BDD1EA",
        ],
        start=1,
    )
}
COULEUR_LITTERALE = re.compile(
    r"#[0-9a-fA-F]{3,8}(?![0-9a-zA-Z_-])|\brgba?\(|\bhsla?\(", re.IGNORECASE
)


@pytest.fixture
def pages(tmp_path: Path) -> Pages:
    return generer_pages(tmp_path, jeu_tous_mois_publies(), dernier_mois="2026-09")


def lire_css() -> str:
    return re.sub(
        r"/\*.*?\*/",
        "",
        (DOSSIER_SITE / "style.css").read_text(encoding="utf-8"),
        flags=re.DOTALL,
    )


def bloc_sombre(css: str) -> tuple[str, str]:
    """(feuille sans le bloc sombre, contenu du bloc `@media (prefers-color-scheme: dark)`)."""
    debut = re.search(r"@media\s*\(\s*prefers-color-scheme\s*:\s*dark\s*\)\s*\{", css)
    if debut is None:
        return css, ""
    profondeur, position = 1, debut.end()
    while profondeur:
        caractere = css[position]
        profondeur += {"{": 1, "}": -1}.get(caractere, 0)
        position += 1
    return css[: debut.start()] + css[position:], css[debut.end() : position - 1]


def declarations(css: str) -> list[tuple[str, str]]:
    return [
        (n.strip(), v.strip()) for n, v in re.findall(r"([\w-]+)\s*:\s*([^;{}]+)", css)
    ]


def proprietes(css: str) -> dict[str, str]:
    return {n: v for n, v in declarations(css) if n.startswith("--")}


def js_du_site() -> list[Path]:
    fichiers_js = sorted(DOSSIER_SITE.glob("*.js"))
    assert fichiers_js, "aucun fichier JS du site"
    return fichiers_js


# --- Encodage et injection (M-16) ----------------------------------------------------------------------


# SPEC-0003 CA-20
def test_dictionnaires_sans_doublon_et_colonnes_texte_encodees(pages: Pages) -> None:
    for page in (pages.html_nominatif, pages.html_public):
        table = bloc(page)["table"]
        for colonne, valeurs in table["dictionnaires"].items():
            assert len(valeurs) == len({repr(v) for v in valeurs}), colonne
        rang = {c: i for i, c in enumerate(table["colonnes"])}
        for colonne, i in rang.items():
            if colonne not in table["dictionnaires"]:
                assert not any(isinstance(lg[i], str) for lg in table["lignes"]), (
                    colonne
                )
        assert {"activite", "parent", "annee_mois"} <= set(table["dictionnaires"])


def _jeu_hostile() -> Jeu:
    # Tous les mois publiés : chaque libellé hostile figure aussi dans la table publique (ADR-0006).
    jeu = jeu_tous_mois_publies()
    for saisie, libelle in zip(jeu.saisies, HOSTILES, strict=False):
        saisie["Activité"] = libelle
    jeu.saisies[4]["Parent"] = HOSTILES[0]
    jeu.saisies[5]["Parent"] = HOSTILES[2]
    taches = taches_coherentes()
    for tache in taches:
        if tache["Nom"] == "Tâche alpha un":
            tache["Nom"] = HOSTILES[0]
        if tache["Nom"] == "Tâche beta un":
            tache["Nom"] = HOSTILES[3]
    jeu.taches = taches
    return jeu


# SPEC-0003 CA-21
def test_libelles_hostiles_neutralises_dans_le_bloc(tmp_path: Path) -> None:
    hostile = generer_pages(
        tmp_path / "hostile", _jeu_hostile(), dernier_mois="2026-09"
    )
    temoin = generer_pages(tmp_path / "temoin", Jeu(), dernier_mois="2026-09")
    table = produire(construire(_jeu_hostile(), tmp_path / "relecture")).table

    for page, reference in (
        (hostile.html_nominatif, temoin.html_nominatif),
        (hostile.html_public, temoin.html_public),
    ):
        brut = texte_bloc(page)
        for caractere in ("<", ">", "&", " ", " "):
            assert caractere not in brut, repr(caractere)
        assert len(re.findall(r"<script", page, re.IGNORECASE)) == len(
            re.findall(r"<script", reference, re.IGNORECASE)
        )
        valeurs = set(chaines(bloc(page)))
        for libelle in {lg.activite for lg in table} | {lg.parent for lg in table}:
            assert libelle in valeurs, repr(libelle)
        assert any(h in valeurs for h in HOSTILES[:3])
    nominative = table_page(hostile.html_nominatif)
    assert sorted(lg["activite"] for lg in nominative) == sorted(
        lg.activite for lg in table
    )
    assert HOSTILES[0] in set(chaines(bloc(hostile.html_public)))
    assert HOSTILES[3] in set(chaines(bloc(hostile.html_public)))


# SPEC-0003 CA-22
def test_js_du_site_sans_insertion_de_balisage_ni_evaluation() -> None:
    interdits = re.compile(
        r"innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\s*\(|new\s+Function\b"
        r"|set(?:Timeout|Interval)\s*\(\s*['\"`]"
    )
    for fichier in js_du_site():
        source = fichier.read_text(encoding="utf-8")
        assert interdits.findall(source) == [], fichier.name


def _insertion_de_styles() -> bool:
    return any(bool(b["insere_styles"]) for b in versions())


# SPEC-0003 CA-23
def test_politique_de_securite_de_contenu(pages: Pages) -> None:
    for page in (pages.html_nominatif, pages.html_public):
        politique = csp(page)
        assert politique.get("default-src") == ["'none'"]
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


# --- Bibliothèques vendorisées (M-20) ------------------------------------------------------------------


def _date(valeur: Json) -> date:
    return valeur if isinstance(valeur, date) else date.fromisoformat(str(valeur))


# SPEC-0003 CA-24
def test_fichier_de_versions_et_empreintes_des_copies() -> None:
    entrees = {str(b["nom"]).casefold(): b for b in versions()}
    assert set(entrees) == {"chart.js", "chartjs-plugin-datalabels"}
    for nom, majeure in (("chart.js", "4"), ("chartjs-plugin-datalabels", "2")):
        entree = entrees[nom]
        assert str(entree["version"]).split(".")[0] == majeure, nom
        assert str(entree["url"]).startswith("https://"), nom
        assert (
            _date(entree["date_telechargement"]) - _date(entree["date_publication"])
        ).days >= 14
        assert isinstance(entree["insere_styles"], bool)
        copie = DOSSIER_SITE / "vendor" / str(entree["fichier"])
        assert hashlib.sha256(copie.read_bytes()).hexdigest() == str(
            entree["sha256"]
        ), nom


# SPEC-0003 CA-25
@pytest.mark.parametrize("nom", ["chart.js", "chartjs-plugin-datalabels"])
def test_copie_modifiee_arrete_la_generation(
    nom: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    site = copier_site(tmp_path, monkeypatch)
    modifier_bibliotheque(site, nom, b" ", mettre_a_jour_empreinte=False)
    chemins = construire(Jeu(), tmp_path / "sources")
    sortie = tmp_path / "sortie_test"

    execution = lancer_site(chemins, sortie)

    assert execution.code != 0
    assert fichiers(sortie) == {}
    assert nom in execution.erreur.casefold()


# --- Coquille et charte ---------------------------------------------------------------------------------


# SPEC-0003 CA-37
def test_aucune_vue_non_livree_dans_les_pages(pages: Pages) -> None:
    for page in (pages.html_nominatif, pages.html_public):
        statique = html.unescape(hors_scripts(page))
        assert "à venir" not in statique.casefold()
        for nav in re.findall(r"<nav\b.*?</nav>", statique, re.DOTALL | re.IGNORECASE):
            assert "disabled" not in nav.casefold()
    # Révision SPEC-0008 section 1 et SPEC-0009 section 1 (ECR-001, Navigation) : le code d'affichage, commun aux
    # deux pages (ADR-0003), est présent dans la page publique mais jamais exécuté ; la règle porte sur le HTML hors
    # scripts et sur le bloc de données. L'absence d'entrée de navigation et d'élément construit est vérifiée sous
    # `node --test` (SPEC-0008 CA-2, SPEC-0009 CA-2).
    statique_public = html.unescape(hors_scripts(pages.html_public))
    donnees_publiques = texte_bloc(pages.html_public)
    for vue in ("Vue Collaborateur", "Vue Prestataire"):
        assert vue not in statique_public, vue
        assert vue not in donnees_publiques, vue
        # Révision du 2026-11-23 : le code d'affichage de ces vues, commun aux deux pages, est présent dans la
        # page publique (zone de code où le scan ne cherche que noms complets et identifiants).
        assert vue in pages.html_public, vue


# SPEC-0003 CA-38
def test_couleurs_de_marque_et_aucune_autre_couleur_litterale() -> None:
    clair, sombre = bloc_sombre(lire_css())
    definies = proprietes(clair)
    for variable, valeur in MARQUE.items():
        assert definies.get(variable, "").casefold() == valeur.casefold(), variable
        redefinie = proprietes(sombre).get(variable)
        assert redefinie is None or redefinie.casefold() == valeur.casefold(), variable
    for nom, valeur in declarations(clair) + declarations(sombre):
        admise = (
            nom in MARQUE or nom in CDV or nom.startswith(("--neutre-", "--texte-sur-"))
        )
        if not admise:
            assert not COULEUR_LITTERALE.search(valeur), f"{nom}: {valeur}"


# SPEC-0003 CA-41
def test_palette_cdv_fixe_dans_les_deux_themes() -> None:
    clair, sombre = bloc_sombre(lire_css())
    definies = proprietes(clair)
    for variable, valeur in CDV.items():
        assert definies.get(variable, "").casefold() == valeur.casefold(), variable
    assert not [n for n in proprietes(sombre) if n.startswith("--cdv-")]


# SPEC-0003 CA-43
def test_theme_suit_le_systeme_sans_bouton(pages: Pages) -> None:
    assert re.search(r"@media\s*\(\s*prefers-color-scheme\s*:\s*dark\s*\)", lire_css())
    for page in (pages.html_nominatif, pages.html_public):
        statique = html.unescape(hors_scripts(page))
        for controle in re.findall(
            r"<(?:button|input|select)\b[^>]*>(?:.*?</button>)?",
            statique,
            re.DOTALL | re.IGNORECASE,
        ):
            assert not re.search(
                r"th[èe]me|sombre|clair|dark|light", controle, re.IGNORECASE
            ), controle


# --- Politique de styles (M-25) -------------------------------------------------------------------------


# SPEC-0003 CA-53
def test_un_seul_bloc_style_et_aucun_attribut_style(pages: Pages) -> None:
    if _insertion_de_styles():
        pytest.skip(
            "une bibliothèque est déclarée insérer des feuilles de style : CA-53 sans objet"
        )
    for page in (pages.html_nominatif, pages.html_public):
        assert len(blocs_style(page)) == 1
        assert not re.search(r"<[a-zA-Z][^>]*\sstyle\s*=", hors_scripts(page))
    for fichier in js_du_site():
        source = fichier.read_text(encoding="utf-8")
        assert (
            "setAttribute('style'" not in source
            and 'setAttribute("style"' not in source
        )
