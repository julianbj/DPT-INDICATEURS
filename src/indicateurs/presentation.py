"""SRV-017 — Générer la présentation du mois (commande `python -m indicateurs.presentation`, tâche
`mise run presentation`, SPEC-0011 section 1 et 7).

Chaîne : contrôle des sources et table de faits (SRV-001 à SRV-005, comme `generer`), composition publique et
ses contrôles bloquants (SRV-006), contrôle d'absence des mois non publiés recalculés depuis la table
nominative (`controler_absence`, section 6), contenu du `.pptx` en mémoire (SRV-015, `composer`), parties autorisées et
scan anti-fuite de **ces octets** (SRV-016), puis écriture de **ces octets** dans
`<sortie>/public/Presentation_Departement_<AAAA-MM>[_cumul].pptx`, par un fichier temporaire du même dossier
renommé : tout ou rien. L'option `--sortie` est réservée aux tests (M-26) et absente de la tâche.

`composer` est appelé par attribut de ce module ; `publique.composer_publique`, `publique.controler_egalite`
et `publique.indicateurs_publics` (par `livrables.composer_publique_controlee`), `tempfile.mkstemp` et
`os.replace` (par `ecriture.ecrire_tout_ou_rien`) par attribut de leur module : les tests les remplacent.
Les couleurs sont lues à l'appel dans `livrables.DOSSIER_SITE / "style.css"`.
"""

import hashlib
import sys
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

from indicateurs import (
    absence,
    antifuite,
    ecriture,
    ligne_commande,
    livrables,
    presentation_controle,
)
from indicateurs.charte import lire_charte
from indicateurs.generation import generer
from indicateurs.masquage import visible
from indicateurs.modele import ErreurBloquante, LigneFaits
from indicateurs.presentation_composition import Contenu, composer
from indicateurs.presentation_donnees import MOIS_VALIDE, libelle_mois, periode

DROITS_FICHIER = 0o644
"""Droits POSIX du fichier écrit, comme les pages (SPEC-0011 section 7)."""


def _analyseur() -> ligne_commande.Analyseur:
    analyseur = ligne_commande.analyseur(
        prog="python -m indicateurs.presentation",
        # `--sortie` est absente de l'usage : elle est réservée aux tests (M-26).
        usage="%(prog)s [-h] [--racine RACINE] [--bascules BASCULES] [--mois AAAA-MM] [--cumul]",
        description="Produit la présentation PowerPoint du mois sur les données publiques, dans "
        "<racine>/sortie/public (SPEC-0011).",
    )
    analyseur.add_argument(
        "--mois",
        default=None,
        help="mois présenté, AAAA-MM (défaut : dernier mois publié)",
    )
    analyseur.add_argument(
        "--cumul",
        action="store_true",
        help="cumul depuis janvier de l'année du mois (défaut : mois isolé)",
    )
    ligne_commande.ajouter_sortie(analyseur)
    return analyseur


@dataclass(frozen=True)
class Ecrit:
    """Ce que le rapport dit de la présentation écrite."""

    mois: str
    cumul: bool
    chemin: Path
    contenu: bytes
    exceptions: antifuite.ListeExceptions
    neutralisees: int
    mois_non_publies: Sequence[str]


def nom_fichier(mois: str, cumul: bool) -> str:
    return f"Presentation_Departement_{mois}{'_cumul' if cumul else ''}.pptx"


def _choisir_mois(
    demande: str | None, mois_table: set[str], mois_publies: Sequence[str]
) -> str:
    """Le mois présenté ; ErreurBloquante avec le message de la spec s'il est refusé."""
    if demande is None:
        if not mois_publies:
            raise ErreurBloquante("Aucun mois publié : présentation non générée.")
        return mois_publies[-1]
    if demande not in mois_table:
        raise ErreurBloquante(
            f"Aucune donnée pour {libelle_mois(demande)} : présentation non générée."
        )
    if demande not in mois_publies:
        raise ErreurBloquante(
            f"{libelle_mois(demande)} n'est pas publié dans la version publique : "
            "présentation non générée."
        )
    return demande


def controler_absence(
    table: Sequence[LigneFaits], publiee: livrables.PubliqueControlee
) -> None:
    """Contrôle d'absence des mois non publiés (SPEC-0011 section 6, M-15, M-28, décision n° 17).

    Les mois non publiés sont recalculés depuis la table nominative par la fonction du contrôle de la page
    publique (SRV-009), sans reprendre la liste ni le code de la composition publique (SRV-006).
    """
    recalcul = absence.mois_sous_le_seuil(table)
    ecarts = recalcul.symmetric_difference(publiee.mois_non_publies)
    if ecarts:
        raise ErreurBloquante(
            "Contrôle d'absence des mois non publiés en échec : la liste des mois non publiés de la "
            "composition publique ne correspond pas au recalcul "
            f"(mois {', '.join(sorted(ecarts))}). Présentation non générée."
        )
    presents = sorted(
        {lg.annee_mois for lg in publiee.composee.lignes if lg.annee_mois in recalcul}
    )
    if presents:
        raise ErreurBloquante(
            "Contrôle d'absence des mois non publiés en échec : les lignes publiques transmises à la "
            f"présentation contiennent le mois non publié {', '.join(presents)}. "
            "Présentation non générée."
        )


def preparer(
    racine: Path,
    bascules: Path,
    sortie: Path,
    demande: str | None,
    cumul: bool,
    maintenant: datetime,
    avertir: Callable[[str], None],
) -> Ecrit:
    """Construit et contrôle la présentation en mémoire ; n'écrit rien."""
    resultat = generer(racine, bascules, maintenant=maintenant, avertir=avertir)
    table = resultat.table
    # Même composition publique contrôlée que les pages (SRV-006, liste d'exceptions comprise).
    publiee = livrables.composer_publique_controlee(resultat, racine)
    controler_absence(table, publiee)
    mois_table = {f.annee_mois for f in table}
    mois = _choisir_mois(demande, mois_table, publiee.mois_publies)
    charte = lire_charte(livrables.DOSSIER_SITE / "style.css")

    contenu = composer(
        Contenu(
            periode=periode(
                mois, cumul, publiee.mois_publies, publiee.mois_non_publies
            ),
            lignes=publiee.composee.lignes,
            indicateurs=publiee.indicateurs,
            budget=resultat.budget_obc,
            charte=charte,
            maintenant=maintenant,
        )
    )
    neutralisees = presentation_controle.controler(contenu, table, publiee.exceptions)
    return Ecrit(
        mois,
        cumul,
        sortie / "public" / nom_fichier(mois, cumul),
        contenu,
        publiee.exceptions,
        neutralisees,
        publiee.mois_non_publies,
    )


def ecrire(chemin: Path, contenu: bytes) -> None:
    """Fichier temporaire du même dossier, puis renommage ; aucun temporaire ne reste en cas d'échec."""
    dossier = chemin.parent
    try:
        ecriture.ecrire_tout_ou_rien([(chemin, contenu)], DROITS_FICHIER)
    except ecriture.EchecEcriture as echec:
        nom = type(echec.cause).__name__
        if echec.phase == "ecriture":
            raise ErreurBloquante(
                f"Écriture impossible dans le dossier de sortie {dossier} ({nom}) ; "
                "aucun fichier n'est écrit."
            ) from None
        raise ErreurBloquante(
            f"Remplacement impossible dans le dossier de sortie {dossier} ({nom}) ; "
            "aucun fichier n'est écrit, une présentation précédente du même nom est inchangée."
        ) from None


def lignes_rapport(ecrit: Ecrit) -> list[str]:
    """Rapport : aucune ligne ne cite un nom, un identifiant ni une entrée d'exception."""
    lignes = [
        "Présentation du mois",
        f"  mois : {ecrit.mois}",
        f"  mode : {'cumul' if ecrit.cumul else 'isolé'}",
        f"  fichier : {ecrit.chemin}, {len(ecrit.contenu)} octets, "
        f"SHA-256 {hashlib.sha256(ecrit.contenu).hexdigest()}",
        "  mois non publiés (version publique) : "
        + (", ".join(ecrit.mois_non_publies) or "aucun"),
        "",
        "Scan anti-fuite de la présentation",
    ]
    exceptions = ecrit.exceptions
    if exceptions.sha256 is None:
        lignes.append("  liste d'exceptions : fichier absent, 0 entrée")
    else:
        lignes.append(
            f"  liste d'exceptions : {exceptions.nombre_entrees} entrée(s), "
            f"SHA-256 {exceptions.sha256}"
        )
    lignes.append(
        f"  correspondances neutralisées (mot, texte distinct) : {ecrit.neutralisees}"
    )
    return lignes


def main(
    argv: Sequence[str] | None = None, *, maintenant: datetime | None = None
) -> int:
    """Point d'entrée : 0 si le fichier est écrit, 1 sinon ; jamais de trace Python."""
    sortie, erreur = sys.stdout, sys.stderr
    arguments = ligne_commande.analyser(_analyseur(), argv, sortie, erreur)
    if isinstance(arguments, int):
        return arguments
    lieux = ligne_commande.emplacements(arguments)
    racine, bascules, dossier_sortie = lieux.racine, lieux.bascules, lieux.sortie
    demande: str | None = arguments.mois
    instant = maintenant if maintenant is not None else datetime.now().astimezone()

    def avertir(message: str) -> None:
        erreur.write(f"Avertissement : {visible(message)}\n")

    try:
        if demande is not None and not MOIS_VALIDE.fullmatch(demande):
            raise ErreurBloquante("Mois invalide : attendu AAAA-MM.")
        ecrit = preparer(
            racine,
            bascules,
            dossier_sortie,
            demande,
            arguments.cumul,
            instant,
            avertir,
        )
        ecrire(ecrit.chemin, ecrit.contenu)
    except ErreurBloquante as exc:
        erreur.write(f"Erreur : {visible(str(exc))}\n")
        return 1
    except OSError as exc:
        # Accès au disque refusé ou interrompu : erreur d'environnement, message sans trace d'exécution.
        erreur.write(
            f"Erreur : accès impossible à {visible(str(exc.filename or 'un fichier'))} "
            f"({type(exc).__name__}).\n"
        )
        return 1
    sortie.write("\n".join(visible(ligne) for ligne in lignes_rapport(ecrit)) + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
