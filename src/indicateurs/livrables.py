"""SRV-008 — Assembler une page, et SRV-010 — Générer les livrables (SPEC-0003 sections 1, 2, 6 et 7).

Les deux pages sont construites et contrôlées en mémoire (égalité des totaux, cohérence des indicateurs
publics, absence des mois non publiés, empreintes des bibliothèques, scan anti-fuite de la page publique) ;
elles ne sont écrites que si tout passe : tout ou rien. Les deux fichiers temporaires écrits, la page
publique est renommée en premier, puis la page nominative.

Les constantes `DOSSIER_SITE` et `SEUIL_TAILLE_OCTETS` sont lues à l'appel (les tests les remplacent).
"""

import base64
import hashlib
import html
import re
import string
import tomllib
from collections.abc import Callable, Sequence
from dataclasses import dataclass, replace
from datetime import datetime
from pathlib import Path

from indicateurs import antifuite, ecriture, embarque, publique
from indicateurs.absence import controler_absence
from indicateurs.embarque import Metadonnees, Version, VersionPage, json_neutralise
from indicateurs.modele import ErreurBloquante, Indicateurs, Resultat

DOSSIER_SITE: Path = Path(__file__).resolve().parent / "site"
SEUIL_TAILLE_OCTETS: int = 10_000_000

CODE_DEPARTEMENT = "ARCH"
TITRE = "Indicateurs Département d'Architecture"
BIBLIOTHEQUES = ("chart.js", "chartjs-plugin-datalabels")
SCRIPTS_DU_SITE = ("moteur.js", "affichage.js")
FICHIER_EXCEPTIONS = Path("config") / "exceptions_antifuite.toml"

_BANDEAU = (
    '<p class="bandeau-version" role="note">NOMINATIF — usage interne</p>'  # M-18
)
_INTERDITS_SCRIPT = re.compile(r"</script|<script|<!--", re.IGNORECASE)
_INTERDITS_STYLE = re.compile(r"</style|<!--", re.IGNORECASE)
_SUFFIXES = {"nominatif": "NOMINATIF", "public": "PUBLIC"}
DROITS_PAGE = 0o644
"""Droits POSIX de chaque page écrite : lecture pour tous, écriture pour le propriétaire (SPEC-0003)."""
PHRASE_REMPLACEMENT_PARTIEL = (
    "La page publique a été remplacée, la page nominative non."
)

_CONCLUSIONS_DES_PAGES = (
    (" Aucune page n'est écrite, ni publique ni nominative.", ""),
    (" Aucune page n'est écrite.", ""),
    (" ; aucune page n'est écrite.", "."),
)
"""Fins des messages d'arrêt des pages (SRV-010), et ponctuation qui les remplace devant une autre
conclusion."""


def conclure(message: str, conclusion: str) -> str:
    """Message d'arrêt d'une autre commande (présentation, exports individuels) repris des pages, terminé par
    sa propre `conclusion` (SPEC-0011 section 1, SPEC-0012 section 1).

    Le texte est gardé, à la conclusion près : « Aucune page n'est écrite. » est remplacée par `conclusion` ;
    un message sans conclusion (contrôle des sources, cohérence des indicateurs) est suivi d'une espace et de
    `conclusion` ; un message qui se termine déjà par `conclusion` est rendu tel quel.
    """
    if message.endswith(conclusion):
        return message
    for ancienne, ponctuation in _CONCLUSIONS_DES_PAGES:
        if message.endswith(ancienne):
            return f"{message[: -len(ancienne)]}{ponctuation} {conclusion}"
    return f"{message} {conclusion}"


@dataclass(frozen=True)
class Bibliotheque:
    nom: str
    fichier: str
    version: str
    sha256: str
    insere_styles: bool


@dataclass(frozen=True)
class Site:
    """Sources du site lues et contrôlées : gabarit, feuille de style, scripts (dans l'ordre d'intégration)."""

    gabarit: str
    style: str
    scripts: list[tuple[str, str]]
    """(nom, contenu) : bibliothèques vendorisées puis code du site."""
    insertion_de_styles: bool


@dataclass(frozen=True)
class Page:
    version: Version
    chemin: Path
    contenu: bytes

    @property
    def sha256(self) -> str:
        return hashlib.sha256(self.contenu).hexdigest()


@dataclass(frozen=True)
class Livraison:
    """Ce que le rapport ajoute pour SPEC-0003 : pages écrites et traces de la liste d'exceptions."""

    pages: list[Page]
    date_bascules: str
    exceptions: antifuite.ListeExceptions
    neutralisees: int
    mois_non_publies: list[str]


# --- Sources du site --------------------------------------------------------------------------------


def _lire_texte(chemin: Path) -> str:
    try:
        return chemin.read_text(encoding="utf-8")
    except FileNotFoundError:
        raise ErreurBloquante(
            f"Source du site absente : {chemin.name} ; aucune page n'est écrite."
        ) from None


_FICHIER_VERSIONS = "Fichier de versions des bibliothèques (vendor/versions.toml)"
_CHAMPS_TEXTE = ("fichier", "version", "sha256")


def _champ_texte(entree: dict[str, object], nom: str, champ: str) -> str:
    valeur = entree.get(champ)
    if not isinstance(valeur, str) or not valeur:
        raise ErreurBloquante(
            f"Bibliothèque {nom} : champ « {champ} » absent ou qui n'est pas un texte dans le fichier "
            "de versions ; aucune page n'est écrite."
        )
    return valeur


def lire_bibliotheques(dossier: Path) -> list[Bibliotheque]:
    """Entrées du fichier de versions (M-20), dans l'ordre d'intégration de BIBLIOTHEQUES.

    Un fichier absent, non UTF-8 ou hors TOML, une entrée sans nom, un champ manquant ou un `insere_styles`
    qui n'est pas un booléen TOML arrêtent la génération, sans trace d'exécution (M-20, M-25).
    """
    try:
        contenu = tomllib.loads(
            (dossier / "vendor" / "versions.toml").read_text(encoding="utf-8")
        )
    except FileNotFoundError:
        raise ErreurBloquante(
            f"{_FICHIER_VERSIONS} absent ; aucune page n'est écrite."
        ) from None
    except UnicodeDecodeError, tomllib.TOMLDecodeError:
        raise ErreurBloquante(
            f"{_FICHIER_VERSIONS} illisible (TOML en UTF-8 attendu) ; aucune page n'est écrite."
        ) from None
    listees = contenu.get("bibliotheque", [])
    if not isinstance(listees, list) or not all(
        isinstance(b, dict) and isinstance(b.get("nom"), str) for b in listees
    ):
        raise ErreurBloquante(
            f"{_FICHIER_VERSIONS} : chaque entrée [[bibliotheque]] doit porter un nom ; "
            "aucune page n'est écrite."
        )
    entrees = {str(b["nom"]).casefold(): b for b in listees}
    bibliotheques: list[Bibliotheque] = []
    for nom in BIBLIOTHEQUES:
        entree = entrees.get(nom)
        if entree is None:
            raise ErreurBloquante(
                f"Bibliothèque {nom} absente du fichier de versions ; aucune page n'est écrite."
            )
        fichier, version, sha256 = (_champ_texte(entree, nom, c) for c in _CHAMPS_TEXTE)
        insere_styles = entree.get("insere_styles")
        # M-25 : un texte « false » serait vrai pour bool() ; seul un booléen TOML est admis.
        if not isinstance(insere_styles, bool):
            raise ErreurBloquante(
                f"Bibliothèque {nom} : champ « insere_styles » absent ou qui n'est pas un booléen "
                "(true ou false) dans le fichier de versions ; aucune page n'est écrite."
            )
        bibliotheques.append(
            Bibliotheque(nom, fichier, version, sha256.casefold(), insere_styles)
        )
    return bibliotheques


def lire_site(dossier: Path) -> Site:
    """Lit les sources du site et contrôle l'empreinte de chaque bibliothèque vendorisée (M-20)."""
    scripts: list[tuple[str, str]] = []
    bibliotheques = lire_bibliotheques(dossier)
    for bibliotheque in bibliotheques:
        chemin = dossier / "vendor" / bibliotheque.fichier
        try:
            octets = chemin.read_bytes()
        except FileNotFoundError:
            raise ErreurBloquante(
                f"Bibliothèque {bibliotheque.nom} : copie vendorisée absente ; aucune page n'est écrite."
            ) from None
        if hashlib.sha256(octets).hexdigest() != bibliotheque.sha256:
            raise ErreurBloquante(
                f"Bibliothèque {bibliotheque.nom} : l'empreinte SHA-256 de la copie vendorisée diffère "
                "de celle du fichier de versions (copie modifiée ou remplacée) ; aucune page n'est écrite."
            )
        scripts.append((f"bibliothèque {bibliotheque.nom}", octets.decode("utf-8")))
    for nom in SCRIPTS_DU_SITE:
        scripts.append((nom, _lire_texte(dossier / nom)))
    style = _lire_texte(dossier / "style.css")
    for nom, contenu in scripts:
        if _INTERDITS_SCRIPT.search(contenu):
            raise ErreurBloquante(
                f"{nom} contient une séquence qui fermerait sa balise <script> ; aucune page n'est écrite."
            )
    if _INTERDITS_STYLE.search(style):
        raise ErreurBloquante(
            "style.css contient une séquence qui fermerait sa balise <style> ; aucune page n'est écrite."
        )
    return Site(
        _lire_texte(dossier / "gabarit.html"),
        style,
        scripts,
        any(b.insere_styles for b in bibliotheques),
    )


# --- Assemblage d'une page (SRV-008) ----------------------------------------------------------------


def empreinte_csp(contenu: str) -> str:
    return (
        "'sha256-"
        + base64.b64encode(hashlib.sha256(contenu.encode()).digest()).decode()
        + "'"
    )


def politique_securite(site: Site) -> str:
    """Politique de sécurité de contenu (M-16, M-25) ; `style-src` selon le constat du fichier de versions."""
    scripts = " ".join(empreinte_csp(contenu) for _, contenu in site.scripts)
    styles = (
        "'unsafe-inline'" if site.insertion_de_styles else empreinte_csp(site.style)
    )
    return (
        f"default-src 'none'; script-src {scripts}; style-src {styles}; img-src data:; "
        "base-uri 'none'; form-action 'none'"
    )


def titre_individuel(nom: str) -> str:
    """Titre de la page individuelle (SPEC-0012 section 4), échappé pour le contexte HTML (M-35)."""
    return html.escape(f"Indicateurs de {nom} (personnel)", quote=True)


def assembler(
    site: Site, version: VersionPage, donnees: str, *, titre: str | None = None
) -> str:
    """Texte HTML autonome d'une version ; `donnees` est le bloc JSON déjà neutralisé.

    `titre` : titre déjà échappé (`titre_individuel`) ; par défaut, celui des pages du site.
    """
    gabarit = string.Template(site.gabarit)
    return gabarit.substitute(
        csp=politique_securite(site),
        titre=titre if titre is not None else f"{TITRE} ({version})",
        style=site.style,
        bandeau=_BANDEAU if version == "nominatif" else "",
        version=version,
        donnees=donnees,
        scripts="\n".join(f"<script>{contenu}</script>" for _, contenu in site.scripts),
    )


# --- Génération des livrables (SRV-010) -------------------------------------------------------------


def nom_fichier(version: Version, dernier_mois: str) -> str:
    return f"Indicateurs_{CODE_DEPARTEMENT}_{dernier_mois or 'vide'}_{_SUFFIXES[version]}.html"


def _date_locale(chemin: Path) -> str:
    return f"{datetime.fromtimestamp(chemin.stat().st_mtime).astimezone():%Y-%m-%d}"


@dataclass(frozen=True)
class PubliqueControlee:
    """Composition publique (SRV-006) contrôlée, et liste d'exceptions du scan, pour un livrable public."""

    exceptions: antifuite.ListeExceptions
    composee: publique.TablePublique
    mois_non_publies: list[str]
    mois_publies: list[str]
    indicateurs: Indicateurs
    """Indicateurs publics (alertes au regard du dernier mois publié)."""


def composer_publique_controlee(resultat: Resultat, racine: Path) -> PubliqueControlee:
    """Liste d'exceptions, composition publique et contrôle d'égalité bloquant, indicateurs publics.

    Commune aux pages (SRV-010) et à la présentation (SRV-017). `publique.composer_publique`,
    `publique.controler_egalite` et `publique.indicateurs_publics` sont appelés par attribut de module (les
    tests les faussent).
    """
    exceptions = antifuite.lire_exceptions(racine / FICHIER_EXCEPTIONS)
    table = resultat.table
    composee = publique.composer_publique(table)
    publique.controler_egalite(table, composee)
    non_publies = list(composee.mois_non_publies)
    indicateurs_publics = publique.indicateurs_publics(
        table, non_publies, resultat.indicateurs.planif_sans_saisie
    )
    mois_publies = sorted({f.annee_mois for f in table} - set(non_publies))
    return PubliqueControlee(
        exceptions, composee, non_publies, mois_publies, indicateurs_publics
    )


def metadonnees(
    resultat: Resultat, bascules: Path, maintenant: datetime
) -> Metadonnees:
    """Traçabilité commune aux pages et aux exports individuels : date, bornes de la table, sources."""
    rapport = resultat.rapport
    return Metadonnees(
        date_generation=maintenant,
        premier_mois=rapport.premier_mois,
        dernier_mois=rapport.dernier_mois,
        empreintes={cle: s.sha256 for cle, s in rapport.sources.items()}
        | {"bascules": rapport.sha256_bascules},
        dates_modification={
            cle: f"{s.date_modification:%Y-%m-%d}" for cle, s in rapport.sources.items()
        }
        | {"bascules": _date_locale(bascules)},
        fichiers={cle: s.chemin.name for cle, s in rapport.sources.items()}
        | {"bascules": bascules.name},
    )


def preparer(
    resultat: Resultat,
    racine: Path,
    bascules: Path,
    sortie: Path,
    maintenant: datetime,
) -> Livraison:
    """Construit et contrôle les deux pages en mémoire ; n'écrit rien."""
    publiee = composer_publique_controlee(resultat, racine)
    exceptions = publiee.exceptions
    table = resultat.table
    composee = publiee.composee
    non_publies = publiee.mois_non_publies
    indicateurs_publics = publiee.indicateurs
    mois_publies = publiee.mois_publies

    rapport = resultat.rapport
    meta = metadonnees(resultat, bascules, maintenant)
    date_bascules = meta.dates_modification["bascules"]
    meta_publique = replace(
        meta,
        premier_mois=mois_publies[0] if mois_publies else "",
        dernier_mois=mois_publies[-1] if mois_publies else "",
        mois_non_publies=non_publies,
    )
    site = lire_site(DOSSIER_SITE)
    pages: list[Page] = []
    textes: dict[Version, str] = {}
    for version in ("nominatif", "public"):
        nominatif = version == "nominatif"
        # Appel par attribut de module : les tests enveloppent `embarque.bloc_donnees`.
        bloc = embarque.bloc_donnees(
            version,
            meta if nominatif else meta_publique,
            table if nominatif else None,
            None if nominatif else composee,
            resultat.indicateurs if nominatif else indicateurs_publics,
            resultat.budget_obc,
        )
        if not nominatif:
            # Examine le bloc tel qu'il sera embarqué (SPEC-0003 section 4, ADR-0006).
            controler_absence(table, bloc)
        textes[version] = assembler(site, version, json_neutralise(bloc))
        pages.append(
            Page(
                version,
                sortie / version / nom_fichier(version, rapport.dernier_mois),
                textes[version].encode("utf-8"),
            )
        )
    neutralisees = antifuite.scanner(
        textes["public"], [nom for nom, _ in site.scripts], table, exceptions
    )
    return Livraison(pages, date_bascules, exceptions, neutralisees, non_publies)


def _dossier_en_cause(exc: OSError, defaut: Path) -> Path:
    return Path(exc.filename).parent if exc.filename else defaut


def ecrire(pages: Sequence[Page]) -> None:
    """Écrit chaque page dans un fichier temporaire de son dossier, puis renomme : tout ou rien.

    Les renommages ne commencent qu'une fois tous les fichiers temporaires écrits ; la page publique est
    renommée en premier. Aucun fichier temporaire ne reste, que l'écriture réussisse ou échoue
    (`ecriture.ecrire_tout_ou_rien`, qui appelle `tempfile.mkstemp` et `os.replace` par attribut de module).
    """
    ordre = sorted(pages, key=lambda page: page.version != "public")
    try:
        ecriture.ecrire_tout_ou_rien(
            [(page.chemin, page.contenu) for page in ordre], DROITS_PAGE
        )
    except ecriture.EchecEcriture as echec:
        exc = echec.cause
        dossier = _dossier_en_cause(exc, ordre[0].chemin.parent)
        if echec.phase == "ecriture":
            raise ErreurBloquante(
                f"Écriture impossible dans le dossier de sortie {dossier} ({type(exc).__name__}) ; "
                "aucune page n'est écrite."
            ) from None
        if not echec.remplaces:
            raise ErreurBloquante(
                f"Remplacement impossible dans le dossier de sortie {dossier} "
                f"({type(exc).__name__}) ; aucune page n'est écrite."
            ) from None
        raise ErreurBloquante(
            f"Remplacement impossible dans le dossier de sortie {dossier} ({type(exc).__name__}). "
            f"{PHRASE_REMPLACEMENT_PARTIEL}"
        ) from None


def generer_livrables(
    resultat: Resultat,
    racine: Path,
    bascules: Path,
    sortie: Path,
    maintenant: datetime,
    avertir: Callable[[str], None],
) -> Livraison:
    """Prépare, contrôle puis écrit les deux pages ; avertit d'une page au-delà du seuil de taille."""
    livraison = preparer(resultat, racine, bascules, sortie, maintenant)
    for page in livraison.pages:
        if len(page.contenu) > SEUIL_TAILLE_OCTETS:
            avertir(
                f"la page de la version {page.version} pèse {len(page.contenu)} octets, au-delà du "
                f"seuil de vigilance de {SEUIL_TAILLE_OCTETS} octets (ADR-0002)."
            )
    ecrire(livraison.pages)
    return livraison


def lignes_rapport(livraison: Livraison) -> list[str]:
    """Lignes ajoutées au rapport : aucune ne cite un nom, un identifiant ni une entrée d'exception."""
    lignes = ["", "Pages écrites"]
    for page in livraison.pages:
        lignes.append(
            f"  {page.version} : {page.chemin}, {len(page.contenu)} octets, SHA-256 {page.sha256}"
        )
    lignes.append(
        f"  table des bascules affichée : modifiée le {livraison.date_bascules}"
    )
    lignes.append(
        "  mois non publiés (version publique) : "
        + (", ".join(livraison.mois_non_publies) or "aucun")
    )
    exceptions = livraison.exceptions
    lignes += ["", "Scan anti-fuite de la page publique"]
    if exceptions.sha256 is None:
        lignes.append(
            "  liste d'exceptions : fichier absent, 0 entrée, 0 correspondance neutralisée"
        )
    else:
        lignes.append(
            f"  liste d'exceptions : {exceptions.nombre_entrees} entrée(s), "
            f"SHA-256 {exceptions.sha256}"
        )
        lignes.append(
            f"  correspondances neutralisées (mot, texte distinct) : {livraison.neutralisees}"
        )
    return lignes
