"""Aperçu textuel d'une page individuelle sur le jeu synthétique des tests (tâche `mise run individuel:apercu`).

Mesure de la décision n° 19 (b), reprise par SPEC-0012 (CA-50, M-41) : relire le contenu produit sans ouvrir un
fichier `_PERSONNEL` ni lire de données réelles. Le jeu de `fabriques_individuel` (collaborateurs fictifs,
2026-07 à 2026-09, 2026-09 non publié) est écrit dans un dossier temporaire du système, hors du dépôt, puis
supprimé ; la page du titulaire fictif `a1` est construite **en mémoire** par `individuel.preparer` et
`individuel.composer_page` (mêmes contrôles que la commande, scan anti-fuite compris) et n'est jamais écrite.
Sortie standard : nom du fichier qui serait écrit, titre, version, métadonnées, lignes du titulaire, résumé de
la composition publique embarquée.

Usage : `uv run python tests/apercu_individuel.py`. Les options `--racine` et `--bascules` sont refusées :
l'aperçu ne lit jamais d'autres sources que le jeu synthétique.
"""

import argparse
import html
import re
import sys
import tempfile
from collections.abc import Sequence
from pathlib import Path
from typing import TextIO

from fabriques import construire
from fabriques_individuel import A1, HORLOGE_INDIVIDUEL, jeu_non_publie
from fabriques_site import bloc, decoder_table

from indicateurs import individuel
from indicateurs.modele import ErreurBloquante


def _avertir(message: str) -> None:
    sys.stderr.write(f"Avertissement : {message}\n")


def apercu(nom_fichier: str, page: str) -> list[str]:
    """Lignes de l'aperçu d'une page individuelle en mémoire."""
    titre = re.search(r"<title>(.*?)</title>", page, re.DOTALL)
    version = re.search(r'<body data-version="([^"]*)"', page)
    contenu = bloc(page)
    meta = contenu["meta"]
    lignes = [
        f"Aperçu de {nom_fichier} (jeu synthétique, non écrit) : {len(page.encode('utf-8'))} octets",
        f"  titre : {html.unescape(titre.group(1)) if titre else '(absent)'}",
        f"  version : {version.group(1) if version else '(absente)'}",
        f"  clés du bloc : {', '.join(sorted(contenu))}",
        "",
        "Métadonnées",
    ]
    lignes += [f"  {cle} : {valeur}" for cle, valeur in sorted(meta.items())]
    lignes += ["", "Lignes du titulaire (« Mes indicateurs »)"]
    for ligne in decoder_table(contenu["table"]):
        lignes.append(
            f"  {ligne['annee_mois']} | {ligne['parent']} | {ligne['activite']} | "
            f"JH interne {ligne['jh_interne']} | JH AT {ligne['jh_at']} | "
            f"catégorie {ligne['rang_categorie']} | projet « {ligne['libelle_projet']} »"
        )
    publiques = decoder_table(contenu["table_publique"])
    lignes += ["", f"Composition publique embarquée : {len(publiques)} lignes"]
    par_pole: dict[str, int] = {}
    for ligne in publiques:
        cle = f"{ligne['annee_mois']} / {ligne['pole'] or '(non diffusé)'}"
        par_pole[cle] = par_pole.get(cle, 0) + 1
    lignes += [f"  {cle} : {n} lignes" for cle, n in sorted(par_pole.items())]
    lignes += ["", "Effectifs"]
    lignes += [
        f"  {e['annee_mois'] or 'tous les mois'} / {e['pole'] or 'tous les pôles'} : {e['effectif']}"
        for e in contenu["effectifs"]
    ]
    return lignes


def main(argv: Sequence[str] | None = None, sortie: TextIO = sys.stdout) -> int:
    analyseur = argparse.ArgumentParser(
        description="Aperçu textuel d'une page individuelle sur le jeu synthétique des tests (rien n'est écrit)."
    )
    _, refusees = analyseur.parse_known_args(argv)
    if refusees:
        sys.stderr.write(
            "Erreur : l'aperçu n'accepte aucune option (ni --racine, ni --bascules) : "
            "il ne lit que le jeu synthétique des tests.\n"
        )
        return 2
    with tempfile.TemporaryDirectory(prefix="apercu_individuel_") as dossier:
        chemins = construire(jeu_non_publie(), Path(dossier) / "sources")
        try:
            preparation = individuel.preparer(
                chemins.racine,
                chemins.bascules,
                HORLOGE_INDIVIDUEL,
                _avertir,
                A1.ident,
            )
            page = individuel.composer_page(preparation, A1.ident)
            individuel.scanner_page(preparation, A1.ident, page)
        except ErreurBloquante as exc:
            sys.stderr.write(f"Erreur : {exc}\n")
            return 1
        except individuel.EchecScan as echec:
            sys.stderr.write(
                f"Erreur : scan de la page en échec ({echec.type_correspondance}, {echec.zone}).\n"
            )
            return 1
    sortie.write("\n".join(apercu(preparation.noms[A1.ident], page)) + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
