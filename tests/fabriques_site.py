"""Aides des tests d'acceptation de SPEC-0003 et SPEC-0004 : génération des pages, lecture du bloc de données.

Interface attendue : voir la docstring de `tests/conftest.py` (section SPEC-0003) et `tests/js/README.md`.
Aucune donnée réelle : sources construites à la volée dans un dossier temporaire, noms et identifiants fictifs,
horloge fixée.
"""

import hashlib
import importlib
import io
import json
import re
import shutil
import tomllib
from collections.abc import Callable, Iterator, Mapping, Sequence
from contextlib import redirect_stderr, redirect_stdout
from dataclasses import dataclass, replace
from datetime import datetime
from pathlib import Path
from typing import Any

import pytest
from fabriques import Cellule, Chemins, Execution, Jeu, Personne, construire, saisie

RACINE_DEPOT = Path(__file__).resolve().parent.parent
DOSSIER_SITE = RACINE_DEPOT / "src" / "indicateurs" / "site"
VERSIONS = DOSSIER_SITE / "vendor" / "versions.toml"
EXEMPLE_EXCEPTIONS = RACINE_DEPOT / "config" / "exceptions_antifuite.exemple.toml"

# SPEC-0003 CA-10 : 13/11/2026 à 14:05, heure locale du poste (le fuseau local est attaché).
HORLOGE = datetime(2026, 11, 13, 14, 5).astimezone()

AUTRES = "Autres pôles"

# JSON décodé : la structure du bloc est fixée par l'interface (conftest.py) et vérifiée par les assertions
# de chaque test ; `Any` évite de reproduire ici ce schéma sous forme de types.
type Json = Any


# --- Personnes fictives -----------------------------------------------------------------------------


def personne(lettres: str, rang: int, *, prestataire: bool = False) -> Personne:
    """Collaborateur fictif : identifiant `q<lettres>_NNNN` et nom `Zq<lettres>, Wq<lettres>`."""
    if prestataire:
        ident = f"q{lettres}_at_{rang:04d}"
        return Personne(
            ident, f"Prestataire, {ident}", "Wq" + lettres, f"{ident}@exemple.test"
        )
    return Personne(
        f"q{lettres}_{rang:04d}",
        f"Zq{lettres}, Wq{lettres}",
        "Wq" + lettres,
        f"q{lettres}@exemple.test",
    )


def equipe(nombre: int, debut: int = 0) -> list[Personne]:
    """`nombre` collaborateurs fictifs distincts (`qa…`, `qb…`, …)."""
    return [
        personne(chr(ord("a") + i) + "x", i + 1) for i in range(debut, debut + nombre)
    ]


def saisie_mois(
    qui: Personne,
    annee_mois: str,
    *,
    pole: str,
    activite: str = "Réunion d'équipe",
    parent: str = "RI-1 Rituels",
    jh_interne: float = 1.0,
    jh_at: float = 0.0,
    objet_cout: str = "ARCURB",
) -> dict[str, Cellule]:
    annee, mois = annee_mois.split("-")
    return saisie(
        qui,
        annee=float(annee),
        mois=float(mois),
        pole=pole,
        activite=activite,
        parent=parent,
        jh_interne=jh_interne,
        jh_at=jh_at,
        objet_cout=objet_cout,
    )


def jeu(saisies: list[dict[str, Cellule]]) -> Jeu:
    """Jeu cohérent sans règle de bascule, avec le planif et le budget par défaut."""
    return Jeu(saisies=saisies, regles=[])


# --- Exécution de la commande -----------------------------------------------------------------------


def lancer_site(
    chemins: Chemins,
    sortie: Path | None,
    *,
    maintenant: datetime = HORLOGE,
    arguments: Sequence[str] = (),
) -> Execution:
    """Lance `main` avec `--sortie <sortie>` (sauf `sortie=None`) ; sorties standard et d'erreur capturées."""
    from indicateurs.commande import main

    argv = [
        "--racine",
        str(chemins.racine),
        "--bascules",
        str(chemins.bascules),
        *arguments,
    ]
    if sortie is not None:
        argv += ["--sortie", str(sortie)]
    flux_sortie, flux_erreur = io.StringIO(), io.StringIO()
    with redirect_stdout(flux_sortie), redirect_stderr(flux_erreur):
        code = main(argv, maintenant=maintenant)
    return Execution(code, flux_sortie.getvalue(), flux_erreur.getvalue())


@dataclass(frozen=True)
class Pages:
    execution: Execution
    nominative: Path
    publique: Path
    chemins: Chemins

    @property
    def html_nominatif(self) -> str:
        return self.nominative.read_text(encoding="utf-8")

    @property
    def html_public(self) -> str:
        return self.publique.read_text(encoding="utf-8")


def nom_page(version: str, mois: str) -> str:
    suffixe = "NOMINATIF" if version == "nominatif" else "PUBLIC"
    return f"{version}/Indicateurs_ARCH_{mois}_{suffixe}.html"


def generer_pages(
    racine: Path,
    jeu_sources: Jeu,
    *,
    dernier_mois: str,
    maintenant: datetime = HORLOGE,
) -> Pages:
    """Construit les sources sous `racine/sources`, génère dans `racine/sortie_test` ; échoue si la commande échoue."""
    chemins = construire(jeu_sources, racine / "sources")
    sortie = racine / "sortie_test"
    execution = lancer_site(chemins, sortie, maintenant=maintenant)
    assert execution.code == 0, execution.erreur
    return Pages(
        execution,
        sortie / nom_page("nominatif", dernier_mois),
        sortie / nom_page("public", dernier_mois),
        chemins,
    )


def fichiers(dossier: Path) -> dict[str, bytes]:
    """Instantané d'un dossier : chemin relatif → contenu."""
    if not dossier.exists():
        return {}
    return {
        p.relative_to(dossier).as_posix(): p.read_bytes()
        for p in sorted(dossier.rglob("*"))
        if p.is_file()
    }


# --- Lecture d'une page -----------------------------------------------------------------------------

_BLOC = re.compile(
    r"<script\b[^>]*\btype=[\"']application/json[\"'][^>]*>(.*?)</script\s*>",
    re.DOTALL | re.IGNORECASE,
)
_SCRIPT = re.compile(r"<script\b([^>]*)>(.*?)</script\s*>", re.DOTALL | re.IGNORECASE)
_STYLE = re.compile(r"<style\b[^>]*>(.*?)</style\s*>", re.DOTALL | re.IGNORECASE)


def texte_bloc(html: str) -> str:
    """Texte brut (échappé) du bloc de données ; la page en a exactement un."""
    blocs = _BLOC.findall(html)
    assert len(blocs) == 1, f"{len(blocs)} bloc(s) de données"
    texte: str = blocs[0]
    return texte


def bloc(html: str) -> Json:
    return json.loads(texte_bloc(html))


def decoder_table(table: Json) -> list[dict[str, Json]]:
    """Décodage du format fixé : une colonne de `dictionnaires` porte des indices, les autres des valeurs."""
    colonnes: list[str] = table["colonnes"]
    dictionnaires: dict[str, list[Json]] = table["dictionnaires"]
    lignes: list[dict[str, Json]] = []
    for cellules in table["lignes"]:
        assert len(cellules) == len(colonnes)
        lignes.append(
            {
                c: dictionnaires[c][v] if c in dictionnaires else v
                for c, v in zip(colonnes, cellules, strict=True)
            }
        )
    return lignes


def table_page(html: str) -> list[dict[str, Json]]:
    return decoder_table(bloc(html)["table"])


def chaines(valeur: Json) -> Iterator[str]:
    """Toutes les chaînes d'une valeur JSON décodée (clés comprises)."""
    if isinstance(valeur, str):
        yield valeur
    elif isinstance(valeur, dict):
        for cle, v in valeur.items():
            yield str(cle)
            yield from chaines(v)
    elif isinstance(valeur, list):
        for v in valeur:
            yield from chaines(v)


def textes(html: str) -> str:
    """Texte de la page et chaînes décodées de son bloc de données : là où chercher une valeur affichée."""
    return html + "\n" + "\n".join(chaines(bloc(html)))


def scripts_executables(html: str) -> list[str]:
    """Contenu des balises `<script>` exécutables (tout sauf `type="application/json"`)."""
    contenus: list[str] = []
    for attributs, contenu in _SCRIPT.findall(html):
        if re.search(r"\btype\s*=\s*[\"']application/json", attributs, re.IGNORECASE):
            continue
        contenus.append(contenu)
    return contenus


def blocs_style(html: str) -> list[str]:
    return list(_STYLE.findall(html))


def hors_scripts(html: str) -> str:
    """Le HTML sans le contenu des balises `<script>` (gabarit, styles et texte statique)."""
    return _SCRIPT.sub("<script></script>", html)


def empreinte_csp(contenu: str) -> str:
    import base64

    return (
        "'sha256-"
        + base64.b64encode(hashlib.sha256(contenu.encode("utf-8")).digest()).decode()
        + "'"
    )


def csp(html: str) -> dict[str, list[str]]:
    """Directives de la balise `<meta http-equiv="Content-Security-Policy">` (exactement une)."""
    metas = re.findall(
        r"<meta\b[^>]*http-equiv=[\"']Content-Security-Policy[\"'][^>]*>",
        html,
        re.IGNORECASE,
    )
    assert len(metas) == 1, f"{len(metas)} balise(s) CSP"
    contenu = re.search(r"\bcontent=\"([^\"]*)\"|\bcontent='([^']*)'", metas[0])
    assert contenu is not None
    politique = contenu.group(1) or contenu.group(2) or ""
    directives: dict[str, list[str]] = {}
    for morceau in politique.split(";"):
        jetons = morceau.split()
        if jetons:
            directives[jetons[0].lower()] = jetons[1:]
    return directives


# --- Mots trouvés -----------------------------------------------------------------------------------


def contient_mot(texte: str, mot: str) -> bool:
    """Mot entier, casse ignorée, frontière sur les lettres seulement."""
    return (
        re.search(rf"(?<![^\W\d_]){re.escape(mot)}(?![^\W\d_])", texte, re.IGNORECASE)
        is not None
    )


# --- Site, bibliothèques vendorisées et liste d'exceptions -----------------------------------------


def versions() -> list[dict[str, Json]]:
    """Entrées `[[bibliotheque]]` du fichier de versions."""
    contenu = tomllib.loads(VERSIONS.read_text(encoding="utf-8"))
    bibliotheques: list[dict[str, Json]] = contenu["bibliotheque"]
    return bibliotheques


def copier_site(destination: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Copie le dossier du site et la fait lire par la génération (`indicateurs.livrables.DOSSIER_SITE`)."""
    copie = destination / "site"
    shutil.copytree(DOSSIER_SITE, copie)
    monkeypatch.setattr("indicateurs.livrables.DOSSIER_SITE", copie)
    return copie


def modifier_bibliotheque(
    site: Path, nom: str, ajout: bytes, *, mettre_a_jour_empreinte: bool
) -> None:
    """Ajoute `ajout` à la copie vendorisée `nom` ; réécrit son empreinte dans le fichier de versions si demandé."""
    fichier_versions = site / "vendor" / "versions.toml"
    texte = fichier_versions.read_text(encoding="utf-8")
    entree = next(
        b
        for b in tomllib.loads(texte)["bibliotheque"]
        if str(b["nom"]).casefold() == nom.casefold()
    )
    copie = site / "vendor" / str(entree["fichier"])
    copie.write_bytes(copie.read_bytes() + ajout)
    if mettre_a_jour_empreinte:
        nouvelle = hashlib.sha256(copie.read_bytes()).hexdigest()
        assert str(entree["sha256"]) in texte
        fichier_versions.write_text(
            texte.replace(str(entree["sha256"]), nouvelle), encoding="utf-8"
        )


def cle_exceptions() -> str:
    """Nom de l'unique clé de la liste d'exceptions, lu dans l'exemple versionné (SPEC-0003 section 7)."""
    contenu = tomllib.loads(EXEMPLE_EXCEPTIONS.read_text(encoding="utf-8"))
    assert len(contenu) == 1, "l'exemple ne contient qu'une clé"
    return next(iter(contenu))


def ecrire_exceptions(chemins: Chemins, contenu: Mapping[str, Json]) -> Path:
    """Écrit `config/exceptions_antifuite.toml` sous la racine de sources du test (fichier fictif)."""
    lignes = [
        f"{cle} = {json.dumps(valeur, ensure_ascii=False)}"
        for cle, valeur in contenu.items()
    ]
    fichier = chemins.racine / "config" / "exceptions_antifuite.toml"
    fichier.parent.mkdir(parents=True, exist_ok=True)
    fichier.write_text("\n".join(lignes) + "\n", encoding="utf-8")
    return fichier


# --- Mois non publiés de la version publique (SPEC-0003 section 4, ADR-0006) ------------------------

MOIS_RENFORT = ("2026-05", "2026-07", "2026-08", "2026-09")


def renforts(
    mois: Sequence[str] = MOIS_RENFORT, *, nombre: int = 2, pole: str = "B.8.8.0"
) -> list[dict[str, Cellule]]:
    """`nombre` collaborateurs fictifs de plus (`qra…`, `qrb…`) qui saisissent chacun des `mois`.

    Ils portent un mois à au moins `k` = 3 collaborateurs distincts, pour que la version publique le
    publie (ADR-0006) : un test qui examine le contenu de la page publique a besoin de mois publiés.
    """
    gens = [personne("r" + chr(ord("a") + i), 900 + i) for i in range(nombre)]
    return [
        saisie_mois(qui, m, pole=pole, activite="Réunion d'équipe", jh_interne=0.5)
        for m in mois
        for qui in gens
    ]


def jeu_tous_mois_publies() -> Jeu:
    """Le jeu cohérent de SPEC-0001 (`Jeu()`), complété de deux collaborateurs fictifs chaque mois.

    Sans eux, aucun mois de `Jeu()` n'atteint 3 collaborateurs distincts : la page publique serait vide.
    Les règles de bascule, le planif et le budget sont ceux de `Jeu()` ; la ligne vide reste la dernière.
    """
    base = Jeu()
    base.saisies = [*base.saisies[:-1], *renforts(), *base.saisies[-1:]]
    return base


POLE_MOIS = "B.3.3.0"
PROJET_P = "P26-501 Projet Pe"
PROJET_Q = "P26-502 Projet Qu"
PROJET_R = "P26-503 Projet Ro"
PROJET_S = "P26-504 Projet Si"
PARENT_PROJETS = "PIN-1 Instance"


def jeu_mois_non_publie(*, avec_mai: bool = False) -> Jeu:
    """Jeu de SPEC-0003 CA-59 : trois collaborateurs distincts en 2026-08, deux en 2026-09 (non publié).

    Tous dans le pôle `POLE_MOIS`. Projets (catégorie « Projets », Parent `PIN-1 Instance`) :
    - P (`P26-501`) : saisies en 2026-08 (2 JH) et en 2026-09 (1 JH) — CA-70 ;
    - Q (`P26-502`) : ligne à 0 JH en 2026-08, seule saisie en 2026-09 (1,5 JH) — CA-71 ;
    - R (`P26-503`) : toutes ses lignes en 2026-09 — CA-72.
    `avec_mai` ajoute 2026-05, où le département compte trois collaborateurs distincts, et le projet S
    (`P26-504`) saisi en 2026-05 et en 2026-09 — CA-73. Totaux nominatifs de 2026-08 : 3 JH interne,
    0,5 JH AT.
    """
    a, b, c = equipe(3)

    def projet(
        qui: Personne, mois: str, activite: str, jh_interne: float, jh_at: float = 0.0
    ) -> dict[str, Cellule]:
        return saisie_mois(
            qui,
            mois,
            pole=POLE_MOIS,
            activite=activite,
            parent=PARENT_PROJETS,
            jh_interne=jh_interne,
            jh_at=jh_at,
        )

    saisies = [
        projet(a, "2026-08", PROJET_P, 2.0),
        projet(b, "2026-08", PROJET_Q, 0.0),
        saisie_mois(c, "2026-08", pole=POLE_MOIS, jh_interne=1.0, jh_at=0.5),
        projet(a, "2026-09", PROJET_P, 1.0),
        projet(b, "2026-09", PROJET_Q, 1.5),
        projet(a, "2026-09", PROJET_R, 0.75, 0.25),
    ]
    if avec_mai:
        saisies += [
            projet(a, "2026-05", PROJET_S, 1.0),
            saisie_mois(b, "2026-05", pole=POLE_MOIS, jh_interne=0.5),
            saisie_mois(c, "2026-05", pole=POLE_MOIS, jh_interne=0.5),
            projet(a, "2026-09", PROJET_S, 0.5),
        ]
    return jeu(saisies)


def jeu_par_mois(effectifs: Mapping[str, int]) -> Jeu:
    """Un collaborateur fictif par saisie : `effectifs[mois]` collaborateurs distincts saisissent ce mois.

    Les mêmes personnes servent d'un mois à l'autre (`qax`, `qbx`, …), toutes dans le pôle `POLE_MOIS`.
    """
    gens = equipe(max(effectifs.values(), default=0))
    return jeu(
        [
            saisie_mois(qui, mois, pole=POLE_MOIS, jh_interne=1.0)
            for mois, nombre in effectifs.items()
            for qui in gens[:nombre]
        ]
    )


def alterer_bloc_public(
    monkeypatch: pytest.MonkeyPatch, alteration: Callable[[Json], None]
) -> list[str]:
    """Altère le bloc de données de la page publique après sa préparation (SRV-007), avant son contrôle.

    Enveloppe `indicateurs.embarque.bloc_donnees` (interface : docstring de `tests/conftest.py`) ; la
    génération l'appelle par attribut de module. Rend la liste des versions préparées, pour vérifier que
    l'altération a bien porté.
    """
    embarque = importlib.import_module("indicateurs.embarque")
    originale = embarque.bloc_donnees
    versions_preparees: list[str] = []

    def alteree(*arguments: Json, **options: Json) -> Json:
        contenu = originale(*arguments, **options)
        versions_preparees.append(str(contenu["version"]))
        if contenu["version"] == "public":
            alteration(contenu)
        return contenu

    monkeypatch.setattr(embarque, "bloc_donnees", alteree)
    return versions_preparees


def fausser_lignes_projet_publiques(
    monkeypatch: pytest.MonkeyPatch, *, mois_non_publie: str, ecart: float = 0.1
) -> list[int]:
    """Ajoute `ecart` JH interne au `jh_par_mois` de la première ligne projet des indicateurs publics.

    Enveloppe `indicateurs.calculs.lignes_projet` (SRV-004, appelée par attribut de module pour la version
    publique) : seul l'appel sur la table restreinte aux mois publiés (sans ligne de `mois_non_publie`) est
    faussé. Rend la liste des appels faussés (nombre de lignes projet), pour vérifier que le défaut a porté.
    """
    calculs = importlib.import_module("indicateurs.calculs")
    originale = calculs.lignes_projet
    faussees: list[int] = []

    def faussee(table: Sequence[Json], *arguments: Json, **options: Json) -> Json:
        resultat = originale(table, *arguments, **options)
        if resultat and all(ligne.annee_mois != mois_non_publie for ligne in table):
            premiere = resultat[0]
            mois = next(iter(premiere.jh_par_mois))
            interne, at = premiere.jh_par_mois[mois]
            jh_par_mois = {**premiere.jh_par_mois, mois: (interne + ecart, at)}
            resultat = [replace(premiere, jh_par_mois=jh_par_mois), *resultat[1:]]
            faussees.append(len(resultat))
        return resultat

    monkeypatch.setattr(calculs, "lignes_projet", faussee)
    return faussees
