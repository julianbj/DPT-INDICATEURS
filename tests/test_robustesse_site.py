"""Site et livrables : tests de régression des revues de code et de sécurité de SPEC-0003 et SPEC-0004
(menaces M-17, M-20 et M-25 de docs/securite/menaces.md). Ils ne citent pas de critère d'acceptation.
"""

import dataclasses
import errno
import json
import os
import re
import shutil
from pathlib import Path

import pytest
from fabriques import Chemins
from fabriques_site import (
    DOSSIER_SITE,
    copier_site,
    equipe,
    fichiers,
    generer_pages,
    jeu,
    lancer_site,
    nom_page,
    saisie_mois,
)
from fabriques_site import bloc as bloc_page

from indicateurs.antifuite import ListeExceptions, politique_au_format, scanner, zones
from indicateurs.embarque import libelles_projet
from indicateurs.livrables import lire_bibliotheques
from indicateurs.modele import ErreurBloquante, LigneFaits
from indicateurs.regles import CATEGORIES, GROUPE_CDV, GROUPES_ACTIVITE

AFFICHAGE = (DOSSIER_SITE / "affichage.js").read_text(encoding="utf-8")
STYLE = (DOSSIER_SITE / "style.css").read_text(encoding="utf-8")


def _constante_js(nom: str, ouvrant: str, fermant: str) -> str:
    trouve = re.search(
        rf"const {nom} = {re.escape(ouvrant)}(.*?){re.escape(fermant)};",
        AFFICHAGE,
        re.DOTALL,
    )
    assert trouve, f"constante {nom} introuvable dans affichage.js"
    return trouve.group(1)


# --- Copies de la charte et des groupes dans affichage.js -------------------------------------------


# Revue de code : affichage.js recopie l'ordre des 14 groupes (affichage seulement) ; une divergence avec
# les règles de SPEC-0001 décalerait l'ordre et les couleurs sans qu'aucun autre test ne le voie.
def test_groupes_de_l_affichage_identiques_aux_regles() -> None:
    groupes_js = re.findall(r"'([^']*)'", _constante_js("GROUPES", "[", "]"))

    assert groupes_js == [GROUPE_CDV, *(nom for nom, _ in GROUPES_ACTIVITE)]
    assert len(groupes_js) == 14


def _variables_css(prefixe: str = "") -> dict[str, set[str]]:
    """Valeurs hexadécimales de chaque variable CSS `--<nom>`, toutes déclarations confondues."""
    valeurs: dict[str, set[str]] = {}
    for nom, valeur in re.findall(r"--([a-z0-9-]+)\s*:\s*(#[0-9A-Fa-f]{6})\s*;", STYLE):
        if nom.startswith(prefixe):
            valeurs.setdefault(nom, set()).add(valeur.upper())
    return valeurs


# Revue de code : le canvas des graphiques ne lit pas les variables CSS ; affichage.js recopie donc les 16
# couleurs de marque, qui doivent rester celles de style.css.
def test_couleurs_de_marque_de_l_affichage_identiques_a_la_feuille_de_style() -> None:
    marque_js = {
        nom: valeur.upper()
        for nom, valeur in re.findall(
            r"'?([a-z-]+)'?\s*:\s*'(#[0-9A-Fa-f]{6})'",
            _constante_js("MARQUE", "{", "}"),
        )
    }
    css = _variables_css()

    assert len(marque_js) == 16
    for nom, valeur in marque_js.items():
        assert css.get(nom) == {valeur}, nom


# Revue de code : même recopie pour la palette CDV, indexée sur le numéro de CDV.
def test_palette_cdv_de_l_affichage_identique_a_la_feuille_de_style() -> None:
    palette_js = [
        v.upper()
        for v in re.findall(
            r"'(#[0-9A-Fa-f]{6})'", _constante_js("PALETTE_CDV", "[", "]")
        )
    ]
    css = _variables_css("cdv-")

    assert len(palette_js) == 9
    assert [css.get(f"cdv-{n}") for n in range(1, 10)] == [{v} for v in palette_js]


# --- Fichier de versions des bibliothèques (M-20, M-25) ---------------------------------------------


def _vendor(tmp_path: Path) -> tuple[Path, Path]:
    """Copie de `vendor/` sous `tmp_path/site` ; rend (dossier du site, fichier de versions)."""
    site = tmp_path / "site"
    shutil.copytree(DOSSIER_SITE / "vendor", site / "vendor")
    return site, site / "vendor" / "versions.toml"


def _remplacer_une_fois(fichier: Path, ancien: str, nouveau: str) -> None:
    texte = fichier.read_text(encoding="utf-8")
    assert ancien in texte, ancien
    fichier.write_text(texte.replace(ancien, nouveau, 1), encoding="utf-8")


# M-25 : `bool("false")` est vrai ; un texte à la place du booléen TOML doit arrêter la génération.
@pytest.mark.parametrize("valeur", ['"false"', '"true"', "0"])
def test_insere_styles_qui_n_est_pas_un_booleen_arrete(
    tmp_path: Path, valeur: str
) -> None:
    site, versions = _vendor(tmp_path)
    _remplacer_une_fois(versions, "insere_styles = false", f"insere_styles = {valeur}")

    with pytest.raises(ErreurBloquante, match="chart.js") as erreur:
        lire_bibliotheques(site)
    assert "insere_styles" in str(erreur.value)


# M-20 : un champ manquant arrête la génération par un message qui cite la bibliothèque.
@pytest.mark.parametrize("champ", ["fichier", "version", "sha256", "insere_styles"])
def test_champ_manquant_du_fichier_de_versions_arrete(
    tmp_path: Path, champ: str
) -> None:
    site, versions = _vendor(tmp_path)
    texte = versions.read_text(encoding="utf-8")
    sans_champ = re.sub(rf"(?m)^{champ} = .*\n", "", texte, count=1)
    assert sans_champ != texte
    versions.write_text(sans_champ, encoding="utf-8")

    with pytest.raises(ErreurBloquante, match="chart.js") as erreur:
        lire_bibliotheques(site)
    assert champ in str(erreur.value)


# M-20 : un fichier de versions qui n'est pas en UTF-8 arrête la génération, sans trace d'exécution.
def test_fichier_de_versions_non_utf8_arrete_sans_trace(
    chemins: Chemins, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    site = copier_site(tmp_path, monkeypatch)
    versions = site / "vendor" / "versions.toml"
    versions.write_bytes(b"\xff\xfe" + versions.read_bytes())
    sortie = tmp_path / "sortie_test"

    execution = lancer_site(chemins, sortie)

    assert execution.code != 0
    assert "Traceback" not in execution.tout
    assert "versions" in execution.erreur
    assert fichiers(sortie) == {}


# M-25 : de bout en bout, `insere_styles = "false"` arrête la commande, sans trace, en citant la bibliothèque.
def test_insere_styles_textuel_arrete_la_commande_sans_trace(
    chemins: Chemins, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    site = copier_site(tmp_path, monkeypatch)
    _remplacer_une_fois(
        site / "vendor" / "versions.toml",
        "insere_styles = false",
        'insere_styles = "false"',
    )
    sortie = tmp_path / "sortie_test"

    execution = lancer_site(chemins, sortie)

    assert execution.code != 0
    assert "Traceback" not in execution.tout
    assert "chart.js" in execution.erreur
    assert fichiers(sortie) == {}


# --- Portée du scan : politique de sécurité de contenu (M-17) --------------------------------------

EMPREINTE = "'sha256-" + "A" * 43 + "='"
POLITIQUE = (
    f"default-src 'none'; script-src {EMPREINTE} {EMPREINTE}; style-src {EMPREINTE}; "
    "img-src data:; base-uri 'none'; form-action 'none'"
)


def _zone_csp(politique: str) -> bool:
    page = f'<meta http-equiv="Content-Security-Policy" content="{politique}">'
    (zone,) = [
        z for z in zones(page, []) if z.nom == "politique de sécurité de contenu"
    ]
    return zone.code


# M-17 (ADR-0006) : seule une politique au format produit par l'outil est exclue de la recherche par mot.
def test_politique_au_format_de_l_outil_exclue_de_la_recherche_par_mot() -> None:
    assert politique_au_format(POLITIQUE)
    assert politique_au_format(POLITIQUE.replace(EMPREINTE, "'unsafe-inline'"))
    assert _zone_csp(POLITIQUE)


# M-17 (ADR-0006) : une directive, une source ou une empreinte hors format donne la recherche complète.
@pytest.mark.parametrize(
    "politique",
    [
        POLITIQUE + "; report-uri dupont",
        POLITIQUE.replace("img-src data:", "img-src data: dupont"),
        POLITIQUE.replace(EMPREINTE, "'sha256-dupont'", 1),
        POLITIQUE.replace(EMPREINTE, "'sha256-" + "A" * 44 + "'", 1),
        POLITIQUE.replace("default-src", "dupont-src"),
    ],
    ids=["directive", "source", "empreinte-courte", "empreinte-longue", "nom"],
)
def test_politique_hors_format_recoit_la_recherche_complete(politique: str) -> None:
    assert not politique_au_format(politique)
    assert not _zone_csp(politique)


# --- Écriture des pages (M-17) ----------------------------------------------------------------------


# M-17 : si le premier remplacement (page publique) échoue, aucune page n'est remplacée ni ajoutée, aucun
# fichier temporaire ne reste, et le message ne prétend pas que la page publique a été remplacée.
def test_echec_du_remplacement_de_la_page_publique(
    chemins: Chemins, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    sortie = tmp_path / "sortie_test"
    for version in ("nominatif", "public"):
        (sortie / nom_page(version, "2026-09")).parent.mkdir(
            parents=True, exist_ok=True
        )
        (sortie / nom_page(version, "2026-09")).write_bytes(b"ancienne page")
    avant = fichiers(sortie)

    def replace_defaillant(
        source: str | os.PathLike[str], destination: str | os.PathLike[str]
    ) -> None:
        raise OSError(
            errno.EIO, "échec simulé du remplacement (test)", str(destination)
        )

    monkeypatch.setattr(os, "replace", replace_defaillant)

    execution = lancer_site(chemins, sortie)

    assert execution.code != 0
    assert fichiers(sortie) == avant
    assert "aucune page n'est écrite" in execution.erreur.replace("’", "'")
    assert "La page publique a été remplacée" not in execution.erreur


# --- Comptage des correspondances neutralisées (SRV-009) --------------------------------------------

_PERSONNE = LigneFaits(
    annee_mois="2026-09",
    id_collaborateur="zzq_0001",
    nom="Dupont, Jeanne",
    est_prestataire=False,
    pole="A.5.1.0",
    parent="PIN-1 Instance",
    cdv=None,
    groupe_activite="PIN",
    categorie="Autres activités",
    activite="Réunion d'équipe",
    objet_cout="ARCURB",
    classification="",
    poste_obc="ARCURB",
    socle=False,
    code_projet="",
    cle_projet="",
    etude="",
    jh_interne=1.0,
    jh_at=0.0,
)


def _page_publique(dictionnaires: dict[str, list[str]]) -> str:
    bloc = {
        "version": "public",
        "table": {"colonnes": list(dictionnaires), "dictionnaires": dictionnaires},
    }
    return f'<html><body><script type="application/json" id="donnees">{json.dumps(bloc)}</script></body></html>'


# M-24
def test_correspondances_neutralisees_comptees_par_couple_mot_texte() -> None:
    exceptions = ListeExceptions(frozenset({"dupont", "martin"}), 2, None)
    table = [
        _PERSONNE,
        dataclasses.replace(_PERSONNE, id_collaborateur="zzq_0002", nom="Martin, Paul"),
    ]
    meme_texte = _page_publique(
        {"activite": ["Suivi Dupont"], "libelle_activite": ["Suivi Dupont"]}
    )
    assert scanner(meme_texte, [], table, exceptions) == 1
    deux_textes = _page_publique(
        {
            "activite": ["Suivi Dupont", "Revue Dupont"],
            "libelle_activite": ["Suivi Dupont"],
        }
    )
    assert scanner(deux_textes, [], table, exceptions) == 2
    deux_mots_un_texte = _page_publique(
        {
            "activite": ["Revue Dupont Martin"],
            "libelle_activite": ["Revue Dupont Martin"],
        }
    )
    assert scanner(deux_mots_un_texte, [], table, exceptions) == 2


# --- Libellé d'affichage d'un projet (SPEC-0006 section 9) ------------------------------------------


def _ligne_projet(activite: str, jh: float) -> LigneFaits:
    return dataclasses.replace(
        _PERSONNE,
        categorie="Projets",
        activite=activite,
        objet_cout="P26-104",
        classification="Hors Socle",
        poste_obc="Hors Socle",
        code_projet="P26-104",
        cle_projet="P26-104",
        jh_interne=jh,
    )


# Revue de code : le Total JH se cumule par activité, pas par libellé d'affichage ; deux activités qui
# s'affichent pareil ne doivent pas additionner leurs JH pour battre une activité plus chargée.
def test_libelle_projet_cumule_par_activite_et_non_par_libelle_affiche() -> None:
    lignes = [
        _ligne_projet("P26-104 - Refonte", 3.0),
        _ligne_projet("P26-104 Refonte", 3.0),
        _ligne_projet("P26-104 - Migration", 5.0),
    ]

    assert libelles_projet(lignes) == {"P26-104": "Migration"}


# Revue de code : à égalité de Total JH, l'ordre alphabétique replie casse et accents (comme postes_obc) ;
# l'ordre des points de code placerait « Zone » avant « État ».
def test_libelle_projet_departage_les_egalites_par_ordre_alphabetique_replie() -> None:
    lignes = [
        _ligne_projet("P26-104 - Zone", 4.0),
        _ligne_projet("P26-104 - État", 4.0),
    ]

    assert libelles_projet(lignes) == {"P26-104": "État"}


# --- Feuille de style des Vues Projet et OBC ---------------------------------------------------------


def _regles_css(selecteur: str, feuille: str = STYLE) -> str:
    """Déclarations de toutes les règles dont la liste de sélecteurs contient exactement `selecteur`."""
    declarations = []
    sans_commentaires = re.sub(r"/\*.*?\*/", "", feuille, flags=re.DOTALL)
    for selecteurs, corps in re.findall(r"([^{}]+)\{([^{}]*)\}", sans_commentaires):
        if selecteur in (s.strip() for s in selecteurs.split(",")):
            declarations.append(corps)
    return "\n".join(declarations)


# Revue de code : les 14 colonnes du tableau OBC débordaient ; en-têtes repliables sur plusieurs lignes et
# marges réduites les font tenir aux largeurs de bureau, le défilement horizontal restant un secours.
def test_tableau_obc_compact_avec_entetes_sur_plusieurs_lignes() -> None:
    assert "'tableau-detail tableau-obc'" in AFFICHAGE
    assert re.search(r"padding:\s*4px 6px", _regles_css(".tableau-obc td"))
    entetes = _regles_css(".tableau-obc thead th")
    assert re.search(r"white-space:\s*normal", entetes)
    assert re.search(r"vertical-align:\s*bottom", entetes)
    libelles = _regles_css(".tableau-obc tbody th")
    assert re.search(r"white-space:\s*normal", libelles)
    assert re.search(r"min-width:\s*10em", libelles)


def _luminance(hexa: str) -> float:
    canaux = [int(hexa[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    lineaires = [
        c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4 for c in canaux
    ]
    return 0.2126 * lineaires[0] + 0.7152 * lineaires[1] + 0.0722 * lineaires[2]


def _contraste(a: str, b: str) -> float:
    clair, fonce = sorted((_luminance(a), _luminance(b)), reverse=True)
    return (clair + 0.05) / (fonce + 0.05)


def _melange(hexa: str, part: float, autre: str) -> str:
    """`color-mix(in srgb, <hexa> <part>, <autre>)`."""
    a = [int(hexa[i : i + 2], 16) for i in (1, 3, 5)]
    b = [int(autre[i : i + 2], 16) for i in (1, 3, 5)]
    return "#" + "".join(
        f"{round(x * part + y * (1 - part)):02X}" for x, y in zip(a, b, strict=True)
    )


def _themes_css() -> tuple[str, str]:
    """(règles hors `@media (prefers-color-scheme: dark)`, règles de ces blocs), par appariement d'accolades."""
    hors, sombre, reste = [], [], STYLE
    entete = "@media (prefers-color-scheme: dark)"
    while entete in reste:
        debut = reste.index(entete)
        hors.append(reste[:debut])
        position, profondeur = reste.index("{", debut) + 1, 1
        while profondeur:
            profondeur += {"{": 1, "}": -1}.get(reste[position], 0)
            position += 1
        sombre.append(reste[reste.index("{", debut) + 1 : position - 1])
        reste = reste[position:]
    hors.append(reste)
    return "".join(hors), "".join(sombre)


def _couleur_texte(declarations: str) -> str:
    """Dernière variable `--texte-sur-…` posée en `color:` dans les déclarations."""
    trouvees: list[str] = re.findall(
        r"(?<![-\w])color:\s*var\(--(texte-sur-[a-z]+)\)", declarations
    )
    assert trouvees, "couleur de texte du badge introuvable"
    return trouvees[-1]


# Revue de code : en thème sombre, --status-warning est éclairci ; le badge « Inactif > 3 mois » en texte
# blanc tombait à 2,1:1. Il passe au texte quasi noir dans ce thème (règle de contraste de SPEC-0003).
def test_badge_avertissement_lisible_dans_les_deux_themes() -> None:
    variables = {nom: min(valeurs) for nom, valeurs in _variables_css().items()}
    clair, sombre = _themes_css()
    assert re.search(
        r"--status-warning:\s*color-mix\(in srgb, var\(--orange\) 70%, black\)", clair
    )
    assert re.search(
        r"--status-warning:\s*color-mix\(in srgb, var\(--orange\) 70%, white\)", sombre
    )
    texte_clair = _couleur_texte(_regles_css(".badge-avertissement", clair))
    texte_sombre = _couleur_texte(
        _regles_css(".badge-avertissement", clair)
        + _regles_css(".badge-avertissement", sombre)
    )

    fond_clair = _melange(variables["orange"], 0.7, "#000000")
    fond_sombre = _melange(variables["orange"], 0.7, "#FFFFFF")
    assert _contraste(fond_clair, variables[texte_clair]) >= 4.5
    assert _contraste(fond_sombre, variables[texte_sombre]) >= 4.5


def _variables_theme(regles: str) -> dict[str, str]:
    """Déclarations `--nom: valeur;` des blocs `:root` des règles données (la dernière l'emporte)."""
    variables: dict[str, str] = {}
    for bloc in re.findall(r":root\s*\{(.*?)\}", regles, re.DOTALL):
        for nom, valeur in re.findall(r"--([a-z0-9-]+)\s*:\s*([^;]+);", bloc):
            variables[nom] = valeur.strip()
    return variables


def _resoudre(expression: str, variables: dict[str, str]) -> str:
    """Valeur hexadécimale d'une couleur CSS : hexadécimale, `black`, `white`, `var(--…)` ou `color-mix(in srgb, …)`."""
    expression = expression.strip()
    if re.fullmatch(r"#[0-9A-Fa-f]{6}", expression):
        return expression.upper()
    if expression in ("black", "white"):
        return "#000000" if expression == "black" else "#FFFFFF"
    variable = re.fullmatch(r"var\(--([a-z0-9-]+)\)", expression)
    if variable:
        return _resoudre(variables[variable.group(1)], variables)
    melange = re.fullmatch(
        r"color-mix\(in srgb,\s*(.+?)\s+(\d+)%,\s*(.+)\)", expression
    )
    assert melange, f"couleur non résolue : {expression}"
    return _melange(
        _resoudre(melange.group(1), variables),
        int(melange.group(2)) / 100,
        _resoudre(melange.group(3), variables),
    )


def _propriete(declarations: str, nom: str) -> str:
    trouvees = re.findall(rf"(?<![-\w]){nom}:\s*([^;]+);", declarations)
    assert trouvees, f"{nom} introuvable"
    return str(trouvees[-1])


# Revue de contraste : le texte des boutons segmentés non actifs (Regroupements, Périmètre, Tout déplier…)
# était en --secondaire (bleu moyen), à 3,1:1 sur la surface sombre. Texte, survol et bouton actif doivent
# atteindre 4,5:1 dans les deux thèmes (règle de contraste de SPEC-0003).
def test_boutons_segmentes_lisibles_dans_les_deux_themes() -> None:
    # Tous les boutons segmentés des vues portent la classe `bouton-perimetre`.
    assert "class: 'bouton-perimetre', [`data-${attribut}`]" in AFFICHAGE
    clair, sombre = _themes_css()
    variables_claires = _variables_theme(clair)
    for nom_theme, variables in (
        ("clair", variables_claires),
        ("sombre", variables_claires | _variables_theme(sombre)),
    ):
        regles = clair + (sombre if nom_theme == "sombre" else "")
        base = _regles_css(".bouton-perimetre", regles)
        survol = _regles_css(".bouton-perimetre:hover", regles)
        actif = _regles_css('.bouton-perimetre[aria-pressed="true"]', regles)
        texte = _resoudre(_propriete(base, "color"), variables)
        couples = {
            "repos": (texte, _resoudre(_propriete(base, "background"), variables)),
            "survol": (texte, _resoudre(_propriete(survol, "background"), variables)),
            "actif": (
                _resoudre(_propriete(actif, "color"), variables),
                _resoudre(_propriete(actif, "background"), variables),
            ),
        }
        for etat, (avant, fond) in couples.items():
            assert _contraste(avant, fond) >= 4.5, (nom_theme, etat, avant, fond)


# --- Catégories des Vues Collaborateur et Prestataire (revue de code de SPEC-0008) --------------------


# Revue de code : la fiche d'un collaborateur montre toujours trois tuiles de catégorie (SPEC-0008 section 4,
# ECR-006) ; leur liste ordonnée est embarquée dans le seul bloc nominatif, le bloc public n'en a pas l'usage.
def test_categories_embarquees_dans_le_seul_bloc_nominatif(tmp_path: Path) -> None:
    saisies = [
        saisie_mois(qui, "2026-09", pole="A.5.1.0", activite="Réunion d'équipe")
        for qui in equipe(3)
    ]
    pages = generer_pages(tmp_path, jeu(saisies), dernier_mois="2026-09")

    assert bloc_page(pages.html_nominatif)["categories"] == [
        {"rang": rang, "libelle": libelle}
        for rang, libelle in enumerate(CATEGORIES, start=1)
    ]
    assert "categories" not in bloc_page(pages.html_public)
