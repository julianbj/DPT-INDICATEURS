"""SRV-018 à SRV-020 — Exports individuels par collaborateur (commande `python -m indicateurs.individuel`, tâche
`mise run individuel`, SPEC-0012, ADR-0007).

Chaîne, avant la boucle des titulaires (une erreur arrête la commande sans écrire aucun fichier) : contrôle des
sources et table de faits (SRV-001 à SRV-005, comme `generer`), composition publique et ses contrôles bloquants
(SRV-006, par `livrables.composer_publique_controlee`), partie publique du bloc (SRV-007), contrôle d'absence des
mois non publiés recalculés depuis la table nominative (`absence.controler_absence_composition`), scan de la
partie publique avec les termes de tous les collaborateurs (SRV-019, décision n° 20), lecture et contrôle des
sources du site (SRV-008, M-20).

Puis, pour chaque titulaire : données de sa page (SRV-018 : ses seules lignes, colonnes d'affichage calculées sur
elles, décision n° 22), bloc `individuel` (SRV-007), assemblage (SRV-008, nom échappé dans le titre), scan du
texte final avec les termes des autres collaborateurs et son identifiant (SRV-019), écriture par un temporaire du
dossier `<sortie>/individuel/` renommé (SRV-020). Un échec de scan ou d'écriture n'arrête que le fichier de ce
titulaire. Avec `--tous`, l'archive et le fichier de correspondance du mois sont supprimés au début de la boucle,
puis réécrits à la fin ; l'archive est faite des octets scannés gardés en mémoire.

Aucun message ni le rapport ne cite un nom, un identifiant, un mot de la liste d'exceptions ou le nom d'un
fichier individuel (L3, M-40) : le texte d'une `OSError` n'est jamais affiché. L'option `--sortie` est réservée
aux tests (M-26) et absente de la tâche.

`publique.composer_publique`, `publique.controler_egalite`, `publique.indicateurs_publics` (par `livrables`),
`tempfile.mkstemp` et `os.replace` (par `ecriture.ecrire_tout_ou_rien`) sont appelés par attribut de leur module,
et `livrables.DOSSIER_SITE` est lu à l'appel : les tests les remplacent.
"""

import errno
import hashlib
import io
import re
import sys
import unicodedata
import zipfile
from collections import defaultdict
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, field, replace
from datetime import datetime
from pathlib import Path
from typing import NoReturn, TextIO

from indicateurs import (
    absence,
    antifuite,
    ecriture,
    embarque,
    ligne_commande,
    livrables,
)
from indicateurs.embarque import Json, Metadonnees, Titulaire
from indicateurs.generation import generer
from indicateurs.masquage import visible
from indicateurs.modele import ErreurBloquante, LigneFaits

DROITS_FICHIER = 0o644
"""Droits POSIX des fichiers écrits, comme les pages (SPEC-0012 section 8)."""
DOSSIER = "individuel"
LONGUEUR_NOM_MAX = 100
NOM_VIDE = "collaborateur"

AUCUN_EXPORT = "Aucun export individuel écrit."
"""Conclusion de tout refus et de tout arrêt sans fichier écrit (SPEC-0012 section 1, CA-55)."""
INCOMPLET = "Export individuel incomplet : voir le rapport."
"""Conclusion d'un arrêt après au moins un fichier individuel écrit, rapport affiché (CA-57)."""
INDIQUEZ = f"Indiquez --collaborateur <identifiant> ou --tous. {AUCUN_EXPORT}"
INCONNU = f"Collaborateur inconnu. {AUCUN_EXPORT}"
AMBIGU = (
    "Identifiant ambigu (plusieurs identifiants de la table ne diffèrent que par la casse ou les "
    f"espaces). {AUCUN_EXPORT}"
)
REFUS_PRESTATAIRE = f"Les prestataires n'ont pas d'export individuel. {AUCUN_EXPORT}"
STATUT_ECRIT = "écrit"
ENTETE_CORRESPONDANCE = ("identifiant", "nom affiché", "fichier", "statut", "sha256")


def _analyseur() -> ligne_commande.Analyseur:
    analyseur = ligne_commande.analyseur(
        prog="python -m indicateurs.individuel",
        # `--sortie` est absente de l'usage : elle est réservée aux tests (M-26).
        usage="%(prog)s [-h] [--racine RACINE] [--bascules BASCULES] "
        "(--collaborateur IDENTIFIANT | --tous)",
        description="Produit un fichier HTML personnel par collaborateur, dans <racine>/sortie/individuel "
        "(SPEC-0012).",
    )
    analyseur.add_argument(
        "--collaborateur",
        default=None,
        metavar="IDENTIFIANT",
        help="un seul fichier, pour cet identifiant de collaborateur",
    )
    analyseur.add_argument(
        "--tous",
        action="store_true",
        help="un fichier par collaborateur interne, puis le fichier de correspondance et l'archive",
    )
    ligne_commande.ajouter_sortie(analyseur)
    return analyseur


# --- Titulaires et noms de fichiers (SPEC-0012 sections 2 et 3) --------------------------------------


def titulaires(table: Sequence[LigneFaits]) -> tuple[dict[str, Titulaire], set[str]]:
    """(titulaires par identifiant croissant, identifiants des prestataires).

    Nom affiché et pôle : ceux de la saisie la plus récente (SPEC-0004 section 8), pôle après bascules ; à
    mois égal, la dernière ligne de la table, comme la Vue Collaborateur.
    """
    prestataires = {lg.id_collaborateur for lg in table if lg.est_prestataire}
    recentes: dict[str, LigneFaits] = {}
    for ligne in table:
        if ligne.id_collaborateur in prestataires:
            continue
        connue = recentes.get(ligne.id_collaborateur)
        if connue is None or ligne.annee_mois >= connue.annee_mois:
            recentes[ligne.id_collaborateur] = ligne
    return (
        {
            ident: Titulaire(recentes[ident].nom, recentes[ident].pole)
            for ident in sorted(recentes)
        },
        prestataires,
    )


def normaliser_nom(nom: str) -> str:
    """Nom affiché ramené aux caractères sûrs (SPEC-0010 section 5) : a-z, 0-9, « - », 100 caractères au plus."""
    # Marques diacritiques combinantes U+0300 à U+036F retirées après décomposition, comme le navigateur.
    sans_accents = re.sub("[̀-ͯ]", "", unicodedata.normalize("NFD", nom))
    normalise = re.sub(r"[^a-z0-9]+", "-", sans_accents.lower()).strip("-")
    return normalise[:LONGUEUR_NOM_MAX].rstrip("-") or NOM_VIDE


def noms_de_fichier(
    titulaires_table: Mapping[str, Titulaire], mois: str
) -> dict[str, str]:
    """Nom de fichier unique de chaque titulaire, sur toute la table (M-37).

    Par identifiant croissant, le premier libre parmi `<nom>`, `<nom>-2`, `<nom>-3`… ; le suffixe s'ajoute après
    la limite de 100 caractères. Aucun identifiant n'entre dans un nom.
    """
    pris: set[str] = set()
    noms: dict[str, str] = {}
    for ident in sorted(titulaires_table):
        base = normaliser_nom(titulaires_table[ident].nom)
        candidat, rang = base, 1
        while candidat in pris:
            rang += 1
            candidat = f"{base}-{rang}"
        pris.add(candidat)
        noms[ident] = f"Indicateurs_{candidat}_{mois}_PERSONNEL.html"
    return noms


def nom_archive(mois: str) -> str:
    return f"Lot_individuel_{mois}_NOMINATIF.zip"


def nom_correspondance(mois: str) -> str:
    return f"Correspondance_individuel_{mois}_NOMINATIF.txt"


# --- Préparation commune, avant la boucle --------------------------------------------------------------


class EchecScan(Exception):
    """Correspondance du scan d'une page individuelle : type et zone, jamais le terme."""

    def __init__(self, type_correspondance: str, zone: str) -> None:
        super().__init__(f"{type_correspondance} : {zone}")
        self.type_correspondance = type_correspondance
        self.zone = zone


def _arreter_partie_publique(type_correspondance: str, zone: str) -> NoReturn:
    raise ErreurBloquante(
        "Scan anti-fuite de la partie publique des exports individuels : correspondance de type "
        f"« {type_correspondance} » dans la zone {zone}. Corriger le libellé à la source ; s'il s'agit "
        f"d'un mot courant qui est aussi un mot de nom, l'ajouter à la liste d'exceptions. {AUCUN_EXPORT}"
    )


def _arreter_page(type_correspondance: str, zone: str) -> NoReturn:
    raise EchecScan(type_correspondance, zone)


@dataclass
class Preparation:
    """Ce qui est commun à tous les fichiers : table, partie publique contrôlée, site, noms de fichiers."""

    table: Sequence[LigneFaits]
    lignes: Mapping[str, Sequence[LigneFaits]]
    meta: Metadonnees
    mois_table: list[str]
    partie: dict[str, Json]
    site: livrables.Site
    exceptions: antifuite.ListeExceptions
    titulaires: dict[str, Titulaire]
    choisis: list[str]
    noms: dict[str, str]
    prestataires_ecartes: int
    mois: str
    neutralisees: set[tuple[str, str]] = field(default_factory=set)


def cle_identifiant(identifiant: str) -> str:
    """Forme de comparaison d'un identifiant saisi : sans casse ni espaces (y compris insécables)."""
    return "".join(identifiant.split()).casefold()


def choisir(
    collaborateur: str | None,
    titulaires_table: Mapping[str, object],
    prestataires: set[str],
) -> list[str]:
    """Titulaires à traiter ; refus sans citer l'identifiant reçu (L3).

    L'identifiant reçu est comparé sans tenir compte de la casse ni des espaces ; deux identifiants de la
    table qui ne diffèrent que par là rendent la demande ambiguë (refus).
    """
    if collaborateur is None:
        return list(titulaires_table)
    cle = cle_identifiant(collaborateur)
    if any(cle_identifiant(p) == cle for p in prestataires):
        raise ErreurBloquante(REFUS_PRESTATAIRE)
    trouves = [ident for ident in titulaires_table if cle_identifiant(ident) == cle]
    if len(trouves) > 1:
        raise ErreurBloquante(AMBIGU)
    if not trouves:
        raise ErreurBloquante(INCONNU)
    return trouves


def preparer(
    racine: Path,
    bascules: Path,
    maintenant: datetime,
    avertir: Callable[[str], None],
    collaborateur: str | None,
) -> Preparation:
    """Contrôles communs à tous les fichiers ; n'écrit rien. `collaborateur` None : tous les titulaires."""
    resultat = generer(racine, bascules, maintenant=maintenant, avertir=avertir)
    table = resultat.table
    titulaires_table, prestataires = titulaires(table)
    choisis = choisir(collaborateur, titulaires_table, prestataires)
    # Même composition publique contrôlée que les pages (SRV-006, liste d'exceptions comprise).
    publiee = livrables.composer_publique_controlee(resultat, racine)
    partie = embarque.partie_publique(publiee.composee)
    absence.controler_absence_composition(
        table,
        publiee.mois_non_publies,
        absence.mois_de_la_partie_publique(partie),
        destination="données publiques transmises aux exports individuels",
        conclusion=AUCUN_EXPORT,
    )
    neutralisees: set[tuple[str, str]] = set()
    antifuite.scanner_zones(
        # Partie publique seule : table publique, effectifs, mois non publiés (décision n° 20).
        antifuite.zones_bloc(
            {**partie, "mois_non_publies": list(publiee.mois_non_publies)}
        ),
        table,
        publiee.exceptions,
        _arreter_partie_publique,
        cumul=neutralisees,
    )
    site = livrables.lire_site(livrables.DOSSIER_SITE)
    lignes: dict[str, list[LigneFaits]] = defaultdict(list)
    for ligne in table:
        lignes[ligne.id_collaborateur].append(ligne)
    mois = resultat.rapport.dernier_mois or "vide"
    return Preparation(
        table=table,
        lignes=lignes,
        meta=replace(
            livrables.metadonnees(resultat, bascules, maintenant),
            mois_non_publies=list(publiee.mois_non_publies),
        ),
        mois_table=sorted({lg.annee_mois for lg in table}),
        partie=partie,
        site=site,
        exceptions=publiee.exceptions,
        titulaires=titulaires_table,
        choisis=choisis,
        noms=noms_de_fichier(titulaires_table, mois),
        prestataires_ecartes=len(prestataires) if collaborateur is None else 0,
        mois=mois,
        neutralisees=neutralisees,
    )


# --- Une page (SRV-018, SRV-007, SRV-008, SRV-019) -------------------------------------------------------


def composer_page(preparation: Preparation, ident: str) -> str:
    """Texte HTML de la page individuelle du titulaire `ident`."""
    titulaire = preparation.titulaires[ident]
    bloc = embarque.bloc_individuel(
        preparation.meta,
        preparation.lignes[ident],
        titulaire,
        preparation.mois_table,
        preparation.partie,
    )
    return livrables.assembler(
        preparation.site,
        "individuel",
        embarque.json_neutralise(bloc),
        titre=livrables.titre_individuel(titulaire.nom),
    )


def scanner_page(preparation: Preparation, ident: str, texte: str) -> None:
    """Scan du texte final de la page ; lève EchecScan à la première correspondance."""
    antifuite.scanner_zones(
        antifuite.zones(texte, [nom for nom, _ in preparation.site.scripts]),
        preparation.table,
        preparation.exceptions,
        _arreter_page,
        motifs=antifuite.termes_individuels(preparation.table, ident),
        cumul=preparation.neutralisees,
    )


# --- Écriture, correspondance et archive (SRV-020) -------------------------------------------------------


def _code(exc: OSError) -> str:
    return errno.errorcode.get(exc.errno or 0, type(exc).__name__)


def ecrire(chemin: Path, contenu: bytes) -> None:
    """Temporaire du même dossier, puis renommage ; lève `ecriture.EchecEcriture`."""
    ecriture.ecrire_tout_ou_rien([(chemin, contenu)], DROITS_FICHIER)


def message_ecriture(objet: str, dossier: Path, echec: ecriture.EchecEcriture) -> str:
    """Message reconstruit à partir du dossier et du code d'erreur, jamais du texte de l'OSError (M-40)."""
    return (
        f"Échec : écriture {objet} impossible dans le dossier {dossier} ({_code(echec.cause)}) ; "
        "fichier non écrit, une version précédente du même nom est inchangée."
    )


def archive(membres: Sequence[tuple[str, bytes]], maintenant: datetime) -> bytes:
    """Archive `.zip` des fichiers écrits, à sa racine, depuis les octets gardés en mémoire (M-38)."""
    horodatage = maintenant.astimezone().timetuple()[:6]
    flux = io.BytesIO()
    with zipfile.ZipFile(flux, "w", compression=zipfile.ZIP_DEFLATED) as lot:
        for nom, contenu in membres:
            info = zipfile.ZipInfo(nom, date_time=horodatage)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = DROITS_FICHIER << 16
            lot.writestr(info, contenu)
    return flux.getvalue()


def _champ(texte: str) -> str:
    """Champ du fichier de correspondance : ni tabulation ni fin de ligne."""
    return re.sub(r"[\t\r\n]+", " ", texte)


def correspondance(lignes: Sequence[Sequence[str]]) -> bytes:
    contenu = [ENTETE_CORRESPONDANCE, *lignes]
    return (
        "\n".join("\t".join(_champ(c) for c in ligne) for ligne in contenu) + "\n"
    ).encode("utf-8")


@dataclass
class Bilan:
    """Ce que le rapport dit de l'exécution."""

    dossier: Path
    traites: int = 0
    ecrits: int = 0
    echecs: int = 0
    archive: tuple[Path, bytes] | None = None
    correspondance: Path | None = None
    erreur_lot: bool = False


def produire(
    preparation: Preparation,
    sortie: Path,
    tous: bool,
    maintenant: datetime,
    erreur: TextIO,
    bilan: Bilan | None = None,
) -> Bilan:
    """Boucle des titulaires, puis, avec `--tous`, fichier de correspondance et archive.

    `bilan`, s'il est fourni, est tenu à jour au fil de la boucle : après une erreur qui l'interrompt, il dit
    encore combien de fichiers ont été écrits (SPEC-0012 CA-56, CA-57).
    """
    dossier = sortie / DOSSIER
    if bilan is None:
        bilan = Bilan(dossier)
    chemin_archive = dossier / nom_archive(preparation.mois)
    chemin_correspondance = dossier / nom_correspondance(preparation.mois)
    if tous:
        # Section 8 : après une interruption, aucune archive ni correspondance ne reste désaccordée du dossier.
        for chemin in (chemin_archive, chemin_correspondance):
            chemin.unlink(missing_ok=True)
    ecrits: list[tuple[str, bytes]] = []
    lignes: list[list[str]] = []
    for ident in preparation.choisis:
        nom_fichier = preparation.noms[ident]
        texte = composer_page(preparation, ident)
        # Compté une fois sa page composée : une erreur qui interrompt la boucle ne le compte pas.
        bilan.traites += 1
        statut, empreinte = STATUT_ECRIT, ""
        try:
            scanner_page(preparation, ident, texte)
            contenu = texte.encode("utf-8")
            ecrire(dossier / nom_fichier, contenu)
        except EchecScan as echec:
            statut = (
                f"échec : scan, type « {echec.type_correspondance} », zone {echec.zone}"
            )
            erreur.write(
                visible(
                    "Échec : scan anti-fuite d'un fichier individuel : correspondance de type "
                    f"« {echec.type_correspondance} » dans la zone {echec.zone} ; fichier non écrit, une "
                    "version précédente du même nom est inchangée."
                )
                + "\n"
            )
        except ecriture.EchecEcriture as echec:
            statut = f"échec : écriture ({_code(echec.cause)})"
            erreur.write(
                visible(message_ecriture("d'un fichier individuel", dossier, echec))
                + "\n"
            )
        else:
            empreinte = hashlib.sha256(contenu).hexdigest()
            ecrits.append((nom_fichier, contenu))
        if statut == STATUT_ECRIT:
            bilan.ecrits += 1
        else:
            bilan.echecs += 1
        titulaire = preparation.titulaires[ident]
        lignes.append([ident, titulaire.nom, nom_fichier, statut, empreinte])
    if not tous:
        return bilan
    if lignes:
        try:
            ecrire(chemin_correspondance, correspondance(lignes))
            bilan.correspondance = chemin_correspondance
        except ecriture.EchecEcriture as echec:
            bilan.erreur_lot = True
            erreur.write(
                visible(
                    message_ecriture("du fichier de correspondance", dossier, echec)
                )
                + "\n"
            )
    if ecrits:
        contenu_archive = archive(ecrits, maintenant)
        try:
            ecrire(chemin_archive, contenu_archive)
            bilan.archive = (chemin_archive, contenu_archive)
        except ecriture.EchecEcriture as echec:
            bilan.erreur_lot = True
            erreur.write(
                visible(message_ecriture("de l'archive", dossier, echec)) + "\n"
            )
    return bilan


# --- Rapport ------------------------------------------------------------------------------------------


def lignes_rapport(
    preparation: Preparation, bilan: Bilan, non_publies: Sequence[str]
) -> list[str]:
    """Rapport : aucune ligne ne cite un nom, un identifiant, une entrée d'exception ni un fichier individuel."""
    lignes = [
        "Exports individuels",
        f"  titulaires traités : {bilan.traites}",
        f"  fichiers écrits : {bilan.ecrits}",
        f"  échecs : {bilan.echecs}",
        f"  prestataires écartés : {preparation.prestataires_ecartes}",
        f"  dossier : {bilan.dossier}",
    ]
    if bilan.archive is not None:
        chemin, contenu = bilan.archive
        lignes.append(
            f"  archive : {chemin}, {len(contenu)} octets, "
            f"SHA-256 {hashlib.sha256(contenu).hexdigest()}"
        )
    if bilan.correspondance is not None:
        lignes.append(f"  correspondance : {bilan.correspondance}")
    lignes += [
        "  mois non publiés (version publique) : "
        + (", ".join(non_publies) or "aucun"),
        "",
        "Scan anti-fuite des exports individuels",
    ]
    exceptions = preparation.exceptions
    if exceptions.sha256 is None:
        lignes.append("  liste d'exceptions : fichier absent, 0 entrée")
    else:
        lignes.append(
            f"  liste d'exceptions : {exceptions.nombre_entrees} entrée(s), "
            f"SHA-256 {exceptions.sha256}"
        )
    lignes.append(
        "  correspondances neutralisées (mot, texte distinct) : "
        f"{len(preparation.neutralisees)}"
    )
    return lignes


def main(
    argv: Sequence[str] | None = None, *, maintenant: datetime | None = None
) -> int:
    """Point d'entrée : 0 si tout est écrit, 1 sinon ; jamais de trace Python."""
    sortie, erreur = sys.stdout, sys.stderr
    arguments = ligne_commande.analyser(_analyseur(), argv, sortie, erreur)
    if isinstance(arguments, int):
        return arguments
    collaborateur: str | None = arguments.collaborateur
    tous: bool = arguments.tous
    if (collaborateur is None) == (not tous):
        erreur.write(f"Erreur : {INDIQUEZ}\n")
        return 1
    lieux = ligne_commande.emplacements(arguments)
    instant = maintenant if maintenant is not None else datetime.now().astimezone()

    def avertir(message: str) -> None:
        erreur.write(f"Avertissement : {visible(message)}\n")

    try:
        preparation = preparer(
            lieux.racine, lieux.bascules, instant, avertir, collaborateur
        )
    except ErreurBloquante as exc:
        # Conclusion unique (SPEC-0012 section 1, CA-7, CA-35, CA-55) : les messages repris de `generer`
        # la reçoivent à la place de la leur.
        erreur.write(
            f"Erreur : {visible(livrables.conclure(str(exc), AUCUN_EXPORT))}\n"
        )
        return 1
    except OSError as exc:
        # Lecture d'une entrée au nom fixé par l'outil (site, liste d'exceptions, bascules, dossier source) :
        # ce chemin n'est pas nominatif, il est cité comme dans les autres commandes ; message sans trace
        # d'exécution (CA-54). Une `OSError` sur un fichier source n'arrive jamais ici : elle reçoit le message
        # neutre de `selection.py` (SPEC-0001 CA-69), qui ne cite pas le fichier.
        erreur.write(
            f"Erreur : accès impossible à {visible(str(exc.filename or 'un fichier'))} "
            f"({type(exc).__name__}). {AUCUN_EXPORT}\n"
        )
        return 1

    def rapport(bilan: Bilan) -> None:
        sortie.write(
            "\n".join(
                visible(ligne)
                for ligne in lignes_rapport(
                    preparation, bilan, list(preparation.meta.mois_non_publies)
                )
            )
            + "\n"
        )

    bilan = Bilan(lieux.sortie / DOSSIER)
    try:
        produire(preparation, lieux.sortie, tous, instant, erreur, bilan)
    except (ErreurBloquante, OSError) as exc:
        if isinstance(exc, OSError):
            # Accès au disque refusé ou interrompu : message sans trace d'exécution ni texte de l'OSError, qui
            # pourrait contenir le chemin d'un fichier individuel (M-40).
            message = (
                f"accès impossible au disque ({_code(exc)}) ; voir le dossier de sortie "
                f"{lieux.sortie / DOSSIER}."
            )
        else:
            message = str(exc)
        if bilan.ecrits:
            # Au moins un fichier écrit : le rapport, compteurs à jour, puis la conclusion « incomplet » (CA-57).
            rapport(bilan)
            conclusion = INCOMPLET
        else:
            conclusion = AUCUN_EXPORT  # CA-56
        erreur.write(f"Erreur : {visible(livrables.conclure(message, conclusion))}\n")
        return 1
    rapport(bilan)
    return 1 if bilan.echecs or bilan.erreur_lot else 0


if __name__ == "__main__":
    sys.exit(main())
