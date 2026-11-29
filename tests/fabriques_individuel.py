"""Aides des tests d'acceptation de SPEC-0012 (export individuel par collaborateur, SRV-018 à SRV-020).

Tests écrits depuis la spec, avant le code. L'interface ci-dessous est celle que les tests appellent : à
implémenter telle quelle. Aucune donnée réelle : sources construites à la volée dans un dossier temporaire,
noms et identifiants fictifs, horloge fixée.

Correspondance avec la spec : les titulaires notés `a1`, `b1`, `b2` dans les critères sont ici des
collaborateurs fictifs d'identifiants `qax_0001`, `zdb_0001`, `zdb_0002` (un identifiant de deux caractères
comme `a1` se retrouverait par hasard dans le code intégré ou les empreintes, et rendrait les vérifications
d'absence sans objet).

`indicateurs.individuel` — commande `python -m indicateurs.individuel` (le module se lance par `python -m`),
tâche `mise run individuel` :
    uv run python -m indicateurs.individuel --racine . --bascules config/bascules_pole.toml
    main(argv: Sequence[str] | None = None, *, maintenant: datetime | None = None) -> int
        Mêmes conventions que `indicateurs.commande.main` et `indicateurs.presentation.main` : `--racine`,
        `--bascules` (mêmes défauts), `--sortie <dossier>` réservée aux tests (défaut `<racine>/sortie`), plus
        `--collaborateur <identifiant>` ou `--tous`, exclusives et obligatoires. Rapport sur `sys.stdout`,
        erreurs sur `sys.stderr` (résolus à l'appel) ; une erreur bloquante est écrite sur une ligne qui commence
        par « Erreur : », avec le même texte que `generer` pour une erreur de source, d'égalité des totaux ou de
        cohérence des indicateurs publics. Code 0 si tout est écrit, 1 sinon ; jamais de trace Python. Une
        interruption (`KeyboardInterrupt`) peut se propager, une fois les temporaires retirés.
        Messages de refus : ceux de la spec, section 1, mot pour mot (sortie d'erreur).
    Fichiers, dans `<sortie>/individuel/` :
        `Indicateurs_<nom>_<AAAA-MM>_PERSONNEL.html` (un par titulaire dont le scan passe) ;
        avec `--tous` : `Correspondance_individuel_<AAAA-MM>_NOMINATIF.txt` et
        `Lot_individuel_<AAAA-MM>_NOMINATIF.zip`.
    Points d'injection, appelés par attribut de leur module (les tests les remplacent) :
        `publique.composer_publique`, `publique.controler_egalite`, `publique.indicateurs_publics` (par
        `livrables.composer_publique_controlee`, comme `generer` et la présentation) ; `calculs.lignes_projet` ;
        `tempfile.mkstemp(dir=<sortie>/individuel)` et `os.replace` pour chaque fichier écrit (pages,
        correspondance, archive) ; `livrables.DOSSIER_SITE`, lu à l'appel.
    Liste d'exceptions du scan : `<racine>/config/exceptions_antifuite.toml`, comme `generer`.
    Message d'échec du scan : le type de correspondance (« nom complet », « mot d'un nom », « identifiant »,
        « trigramme ») et la zone, jamais le terme ; pour le scan de la partie publique, terminé par
        « Aucun export individuel écrit. ».
    Message d'échec d'écriture : cite le dossier `individuel` (chemin `<sortie>/individuel`), jamais le fichier.
    Rapport (sortie standard), une donnée par ligne, libellé puis « : » :
        `titulaires traités : N`, `fichiers écrits : N`, `échecs : N`, `prestataires écartés : N`,
        `dossier : <sortie>/individuel`,
        `archive : <chemin>, <taille> octets, SHA-256 <hex>` (quand elle est écrite),
        `correspondance : <chemin>` (quand il est écrit),
        sur des lignes qui contiennent « exception » : le nombre d'entrées et le SHA-256 du fichier d'exceptions,
        `correspondances neutralisées (mot, texte distinct) : N` (cumul sur la partie publique et les pages),
        `mois non publiés (version publique) : <AAAA-MM>, …` ou `… : aucun`.
    Fichier de correspondance : UTF-8, une ligne d'en-tête, puis une ligne par titulaire traité dans l'ordre des
        identifiants : identifiant, nom affiché, nom du fichier, statut (`écrit`, ou commençant par `échec`),
        SHA-256 (hexadécimal minuscule, vide en cas d'échec), séparés par une tabulation.

Bloc de données de la page individuelle (une seule balise `<script type="application/json" id="donnees">`),
liste de clés fermée (CA-42) :
    { "version": "individuel",
      "meta": { "date_generation": "JJ/MM/AAAA à HH:MM",
                "periode": { "premier": "AAAA-MM", "dernier": "AAAA-MM" },   (table de faits complète)
                "mois_non_publies": [...],          (comme le bloc public)
                "mois_table": [...],                (tous les `annee_mois` de la table de faits, chronologique)
                "titulaire": "<nom affiché>",
                "pole_titulaire": "<code du pôle de la saisie la plus récente>",
                "sources": { charges | planif | budget_obc | bascules: { "sha256", "date_modification" } } },
      "categories": [ { "rang", "libelle" } ],      (comme le bloc nominatif : trois tuiles de catégorie)
      "table": <lignes du titulaire, encodées comme la table nominative, sans id_collaborateur, nom ni
                est_prestataire ; colonnes d'affichage nominatives, rang_categorie compris>,
      "table_publique": <table de la page publique, telle quelle>,
      "effectifs": <effectifs de la page publique, tels quels> }

Page : titre `Indicateurs de <nom affiché> (personnel)` ; `<body data-version="individuel">` ; le bandeau, la
navigation et les vues sont rendus par `affichage.js` (tests/js/spec_0012_page.test.js).

Aperçu (`mise run individuel:apercu`) : `tests/apercu_individuel.py`, fonction
`main(argv: Sequence[str] | None = None, sortie: TextIO = sys.stdout) -> int` (sur le modèle de
`tests/apercu_presentation.py`) ; refuse `--racine` et `--bascules` (code non nul), n'écrit rien dans le dépôt.
"""

import importlib
import io
import re
import zipfile
from collections.abc import Iterable, Sequence
from contextlib import redirect_stderr, redirect_stdout
from datetime import datetime
from pathlib import Path
from types import ModuleType

from fabriques import Cellule, Chemins, Execution, Jeu, Personne, construire
from fabriques_site import (
    Json,
    bloc,
    chaines,
    contient_mot,
    decoder_table,
    hors_scripts,
    jeu,
    personne,
    saisie_mois,
)

# SPEC-0012 CA-19 : 20/11/2026 à 14:05, heure locale du poste.
HORLOGE_INDIVIDUEL = datetime(2026, 11, 20, 14, 5).astimezone()
DATE_AFFICHEE = "20/11/2026 à 14:05"

DERNIER_MOIS = "2026-09"
MOIS = ("2026-07", "2026-08", "2026-09")
POLE_A = "A.5.2.1"
POLE_B = "B.8.8.0"

# Quatre collaborateurs internes et un prestataire (CA-3). A1 est le titulaire `a1` des critères.
A1 = personne("ax", 1)
A2 = personne("bx", 2)
A3 = personne("cx", 3)
A4 = personne("dx", 4)
PRESTA = personne("tz", 9, prestataire=True)
INTERNES = (A1, A2, A3, A4)
TOUS = (*INTERNES, PRESTA)
TYPES = ("nom complet", "mot d'un nom", "identifiant", "trigramme")
AUCUN_EXPORT = "Aucun export individuel écrit."

PROJET_A1 = "P26-501 Projet Pe"
PROJET_A3 = "P26-502 Projet Qu"
PARENT_PROJETS = "PIN-1 Instance"

# Mots de règles métier, cités par le rapport sous forme de comptes (« prestataires écartés ») : ils ne
# désignent personne (même exclusion que `fabriques.fragments_nominatifs`).
MOTS_DE_REGLE = frozenset({"prestataire"})


# --- Noms de fichiers -------------------------------------------------------------------------------


def nom_individuel(nom: str, mois: str = DERNIER_MOIS) -> str:
    """Chemin relatif au dossier de sortie d'un fichier individuel, `nom` déjà normalisé."""
    return f"individuel/Indicateurs_{nom}_{mois}_PERSONNEL.html"


def nom_archive(mois: str = DERNIER_MOIS) -> str:
    return f"individuel/Lot_individuel_{mois}_NOMINATIF.zip"


def nom_correspondance(mois: str = DERNIER_MOIS) -> str:
    return f"individuel/Correspondance_individuel_{mois}_NOMINATIF.txt"


NOM_A1 = nom_individuel("zqax-wqax")
NOMS_INTERNES = {
    A1: NOM_A1,
    A2: nom_individuel("zqbx-wqbx"),
    A3: nom_individuel("zqcx-wqcx"),
    A4: nom_individuel("zqdx-wqdx"),
}


def individuels(fichiers_ecrits: Iterable[str]) -> list[str]:
    """Chemins relatifs des fichiers individuels (`…_PERSONNEL.html`) parmi des chemins relatifs."""
    return sorted(
        f
        for f in fichiers_ecrits
        if Path(f).name.startswith("Indicateurs_") and f.endswith("_PERSONNEL.html")
    )


# --- Jeux synthétiques ------------------------------------------------------------------------------


def saisies_mois(qui_quoi: Personne, mois: str) -> list[dict[str, Cellule]]:
    """Saisies types d'un collaborateur du jeu de base pour un mois (libellés neutres)."""
    if qui_quoi == A1:
        return [
            saisie_mois(A1, mois, pole=POLE_A, activite="Réunion d'équipe"),
            saisie_mois(
                A1,
                mois,
                pole=POLE_A,
                activite=PROJET_A1,
                parent=PARENT_PROJETS,
                jh_interne=2.0,
                jh_at=0.5,
            ),
        ]
    if qui_quoi == A2:
        return [saisie_mois(A2, mois, pole=POLE_A, jh_interne=1.5)]
    if qui_quoi == A3:
        return [
            saisie_mois(
                A3, mois, pole=POLE_A, activite=PROJET_A3, parent=PARENT_PROJETS
            )
        ]
    if qui_quoi == A4:
        return [saisie_mois(A4, mois, pole=POLE_B, activite="Veille technique")]
    if qui_quoi == PRESTA:
        return [
            saisie_mois(
                PRESTA,
                mois,
                pole=POLE_B,
                activite="Revue d'architecture",
                jh_interne=0.0,
                jh_at=2.0,
            )
        ]
    raise ValueError("collaborateur hors du jeu de base")


def jeu_base(supplement: Sequence[dict[str, Cellule]] = ()) -> Jeu:
    """Trois mois publiés (2026-07 à 2026-09) : A1, A2, A3 dans `POLE_A` ; A4 et le prestataire dans `POLE_B`.

    `POLE_A` compte trois collaborateurs chaque mois (publié sous son code) ; `POLE_B` deux (« Autres pôles »).
    """
    saisies = [s for m in MOIS for p in TOUS for s in saisies_mois(p, m)]
    return jeu([*saisies, *supplement])


def jeu_non_publie(
    supplement: Sequence[dict[str, Cellule]] = (),
    *,
    presents_09: Sequence[Personne] = (A1, A2),
) -> Jeu:
    """2026-07 et 2026-08 comme `jeu_base` (publiés) ; en 2026-09, seulement `presents_09` (non publié si < 3).

    Le dernier mois des données reste 2026-09 : les fichiers portent `_2026-09_`.
    """
    saisies = [s for m in MOIS[:2] for p in TOUS for s in saisies_mois(p, m)]
    saisies += [s for p in presents_09 for s in saisies_mois(p, DERNIER_MOIS)]
    return jeu([*saisies, *supplement])


def saisie_09(
    qui: Personne,
    *,
    activite: str = "Réunion d'équipe",
    parent: str = "RI-1 Rituels",
    pole: str = POLE_A,
    jh_interne: float = 1.0,
) -> dict[str, Cellule]:
    """Une saisie de 2026-09 (mois non publié dans `jeu_non_publie`)."""
    return saisie_mois(
        qui,
        DERNIER_MOIS,
        pole=pole,
        activite=activite,
        parent=parent,
        jh_interne=jh_interne,
    )


# --- Exécution de la commande -----------------------------------------------------------------------


def module_individuel() -> ModuleType:
    """Le module de la commande, importé à l'appel : les autres tests se collectent même s'il manque."""
    return importlib.import_module("indicateurs.individuel")


def lancer_individuel(
    chemins: Chemins,
    sortie: Path | None,
    *,
    collaborateur: str | None = None,
    tous: bool = False,
    maintenant: datetime = HORLOGE_INDIVIDUEL,
    arguments: Sequence[str] = (),
) -> Execution:
    """Lance `indicateurs.individuel.main` ; sorties standard et d'erreur capturées."""
    main = module_individuel().main
    argv = [
        "--racine",
        str(chemins.racine),
        "--bascules",
        str(chemins.bascules),
        *arguments,
    ]
    if collaborateur is not None:
        argv += ["--collaborateur", collaborateur]
    if tous:
        argv.append("--tous")
    if sortie is not None:
        argv += ["--sortie", str(sortie)]
    flux_sortie, flux_erreur = io.StringIO(), io.StringIO()
    with redirect_stdout(flux_sortie), redirect_stderr(flux_erreur):
        code: int = main(argv, maintenant=maintenant)
    return Execution(code, flux_sortie.getvalue(), flux_erreur.getvalue())


def sources(tmp_path: Path, jeu_sources: Jeu) -> Chemins:
    """Racine de sources fictives sous `tmp_path/sources`."""
    return construire(jeu_sources, tmp_path / "sources")


# --- Lecture des produits ---------------------------------------------------------------------------


def lire_archive(octets: bytes) -> dict[str, bytes]:
    """Membres de l'archive (nom → contenu), relue par `zipfile`."""
    with zipfile.ZipFile(io.BytesIO(octets)) as archive:
        return {nom: archive.read(nom) for nom in archive.namelist()}


def lignes_correspondance(texte: str) -> list[list[str]]:
    """Lignes du fichier de correspondance, sans la ligne d'en-tête, champs séparés par une tabulation."""
    lignes = [ligne for ligne in texte.splitlines() if ligne.strip()]
    assert lignes, "fichier de correspondance vide"
    return [ligne.split("\t") for ligne in lignes[1:]]


def compte(rapport: str, libelle: str) -> int:
    """Valeur de la ligne `<libelle> : N` du rapport (casse ignorée, espaces insécables admises)."""
    texte = rapport.replace(" ", " ").replace(" ", " ")
    valeurs = re.findall(rf"{re.escape(libelle)}\s*:\s*(\d+)", texte, re.IGNORECASE)
    assert len(valeurs) == 1, f"ligne « {libelle} : N » absente ou répétée :\n{rapport}"
    return int(valeurs[0])


def table_titulaire(html: str) -> list[dict[str, Json]]:
    return decoder_table(bloc(html)["table"])


def texte_visible(html: str) -> str:
    """Texte de la page hors code intégré et feuille de style, et chaînes décodées de son bloc de données."""
    sans_code = re.sub(
        r"<style\b[^>]*>.*?</style\s*>", "", hors_scripts(html), flags=re.DOTALL
    )
    return sans_code + "\n" + "\n".join(chaines(bloc(html)))


def mots_de_nom(qui: Personne) -> list[str]:
    """Mots de trois lettres ou plus du nom (mots de règle métier exclus)."""
    return [
        m
        for m in re.findall(r"[^\W\d_]+", qui.nom)
        if len(m) >= 3 and m.casefold() not in MOTS_DE_REGLE
    ]


def fuites_de(texte: str, personnes: Iterable[Personne]) -> list[str]:
    """Identifiants, noms complets et mots de nom des `personnes` trouvés dans `texte` (casse ignorée)."""
    trouves: list[str] = []
    bas = texte.casefold()
    for qui in personnes:
        if qui.ident.casefold() in bas:
            trouves.append(qui.ident)
        if qui.nom.casefold() in bas and qui.nom.casefold() not in MOTS_DE_REGLE:
            trouves.append(qui.nom)
        trouves += [m for m in mots_de_nom(qui) if contient_mot(texte, m)]
    return trouves
