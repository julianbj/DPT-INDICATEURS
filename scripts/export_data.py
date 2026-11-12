"""Regenere site/data_nominatif.js et site/data_public.js (voir CLAUDE.md,
"Version publique / version nominative") a partir de l'onglet "Sciforma" du
fichier .xlsx le plus recent du dossier Export_charge/ (export Sciforma sans
retravail manuel). Lit aussi le fichier .xlsx le plus recent du dossier
Export_planif/, dedie a l'indicateur "Sans aucune saisie" (voir section
dediee plus bas), et celui du dossier Export_OBC/, dedie au budget annuel
valide OBC (voir load_budget) - deux sources independantes de la source
principale. L'ancien classeur KPI retravaille, KPI_2026_en cours.xlsx, n'est
plus lu du tout depuis le 2026-09-17 (bascule du budget OBC vers Export_OBC/) -
conserve a la racine du projet pour comparaison/archive uniquement.

Usage:
    python export_data.py

A relancer a chaque mise a jour des fichiers Excel source. Les fichiers
peuvent rester ouverts dans Excel (lecture seule, aucune donnee n'est modifiee
dans les classeurs). Le NOM des fichiers n'importe pas : dans chaque dossier,
c'est le .xlsx le plus RECEMMENT MODIFIE qui est retenu (voir
select_latest_xlsx) - le nom effectivement retenu est affiche au demarrage.
"""
import datetime
import json
import re
import shutil
import sys
import unicodedata
from html import escape as html_escape
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parent.parent

# ---------------------------------------------------------------------------
# Selection des fichiers sources PAR DOSSIER (pas par nom) : dans chaque
# dossier ci-dessous, le fichier .xlsx retenu est celui dont la date de
# modification est la plus RECENTE - le nom du fichier n'a plus a etre connu a
# l'avance (les exports Sciforma/planif changent de nom a chaque telechargement).
DOSSIER_CHARGE = "Export_charge"   # source principale (onglet "Sciforma", source de verite du site)
DOSSIER_PLANIF = "Export_planif"   # dedie UNIQUEMENT a l'indicateur "Sans aucune saisie", voir plus bas
DOSSIER_OBC = "Export_OBC"         # dedie UNIQUEMENT au budget annuel valide OBC, voir load_budget()

# Seuil (secondes) en-dessous duquel deux fichiers .xlsx d'un meme dossier sont
# consideres avoir des dates de modification "tres proches" - avertissement
# non bloquant (un ancien fichier pourrait trainer dans le dossier a cote du
# bon), la selection du plus recent reste appliquee.
SEUIL_DATES_PROCHES_SECONDES = 300


def select_latest_xlsx(dossier_nom):
    """Selectionne, dans ROOT/dossier_nom, le fichier .xlsx dont la date de
    modification est la plus recente. Ignore les fichiers temporaires Excel
    (prefixe "~$", crees a l'ouverture d'un classeur) et tout fichier dont
    l'extension n'est pas .xlsx. Affiche le fichier retenu (nom + date de
    modification) pour verification visuelle au demarrage. Arrete le script
    avec un message explicite (jamais de plantage silencieux) si le dossier
    est introuvable ou ne contient aucun .xlsx exploitable ; avertit (sans
    bloquer) si plusieurs fichiers ont des dates tres proches de celle
    retenue."""
    dossier = ROOT / dossier_nom
    if not dossier.is_dir():
        print(f"ECHEC : dossier introuvable : {dossier}", file=sys.stderr)
        sys.exit(1)

    candidats = [
        f for f in dossier.iterdir()
        if f.is_file() and f.suffix.lower() == ".xlsx" and not f.name.startswith("~$")
    ]
    if not candidats:
        print(f"ECHEC : aucun fichier .xlsx exploitable dans {dossier} "
              f"(fichiers temporaires '~$...' ignores).", file=sys.stderr)
        sys.exit(1)

    candidats.sort(key=lambda f: f.stat().st_mtime, reverse=True)
    retenu = candidats[0]
    retenu_mtime = retenu.stat().st_mtime
    retenu_date = datetime.datetime.fromtimestamp(retenu_mtime).strftime("%Y-%m-%d %H:%M:%S")
    print(f"OK: fichier retenu dans '{dossier_nom}/' : {retenu.name} (modifie le {retenu_date}).")

    proches = [f for f in candidats[1:] if abs(f.stat().st_mtime - retenu_mtime) <= SEUIL_DATES_PROCHES_SECONDES]
    if proches:
        noms_proches = ", ".join(f.name for f in proches)
        print(f"ATTENTION : dans '{dossier_nom}/', {len(proches)} autre(s) fichier(s) .xlsx "
              f"ont une date de modification tres proche de celle retenue (< "
              f"{SEUIL_DATES_PROCHES_SECONDES}s) : {noms_proches} - verifiez qu'aucun fichier "
              f"obsolete ne traine dans ce dossier.", file=sys.stderr)

    return retenu


SOURCE_FILE = select_latest_xlsx(DOSSIER_CHARGE)
PLANIF_SOURCE_FILE = select_latest_xlsx(DOSSIER_PLANIF)
OBC_SOURCE_FILE = select_latest_xlsx(DOSSIER_OBC)
SHEET_NAME = "Sciforma"

# Deux fichiers de donnees generes a partir de la MEME source (records) :
# NOMINATIF (complet, avec noms - usage interne) et PUBLIC (agrege, sans
# aucune donnee nominative - voir build_payload/scan_public_payload_for_names
# plus bas). Remplacent l'ancien site/data.js unique (un seul site avant
# l'introduction de cette separation) - voir OLD_OUTPUT_FILE, supprime a
# chaque export s'il traine encore, pour ne jamais laisser un fichier perime
# preter a confusion.
OUTPUT_FILE_NOMINATIF = ROOT / "site" / "data_nominatif.js"
OUTPUT_FILE_PUBLIC = ROOT / "site" / "data_public.js"
OLD_OUTPUT_FILE = ROOT / "site" / "data.js"

# ---------------------------------------------------------------------------
# Mapping des colonnes source (onglet "Sciforma", fichier brut) : role interne
# -> nom exact de colonne. Les colonnes sont selectionnees PAR NOM (jamais par
# position), pour rester robuste si l'ordre change ; les colonnes en trop du
# fichier brut sont ignorees sans erreur. A corriger ici si un nom de colonne
# change dans un futur export - voir load_rows() pour l'arret explicite en cas
# de colonne manquante.
#
# Colonnes verifiees identiques par nom entre l'ancien classeur KPI retravaille
# (onglet "Historisation Sciforma") et le nouveau fichier brut (comparaison de
# structure validee). "OPERATION" existait dans l'ancien fichier mais n'a
# jamais ete utilisee par le script (variable deballee puis jamais lue) - pas
# reprise ici.
COLONNES_SOURCE = {
    "mois": "MOIS",
    "objet_cout": "OBJET DE COÛT",
    "pole_ogur": "Pôle Ogur",
    "activite_caei": "Activité CAEI",
    "jh_interne": "Nb JH interne",
    "jh_at": "Nb JH AT",
    "secteur": "Secteur",
    "nom": "Nom",
    "activite": "Activité",
    "parent": "Parent",
}

# ---------------------------------------------------------------------------
# Bascules manuelles de codes (Pole Ogur)
#
# Certains collaborateurs sont rattaches dans Sciforma a un Pole Ogur generique
# qui ne reflete pas leur rattachement reel. Note : le Pole Ogur est stocke
# dans le classeur au format pointe ("A.5.0.0"), ce qui correspond a la
# notation "A500" utilisee dans README.md/CLAUDE.md ("A.5.2.1" = "A521", etc).
#
# Une entree = une regle : elle reclasse le Pole Ogur de "depuis" vers "vers"
# pour toute ligne dont le champ Nom contient l'un des motifs de
# "nom_contient" (comparaison insensible a la casse). Applique a l'ensemble de
# l'historique importe (pas seulement aux lignes recentes), avant tout calcul
# d'agregat, pour que toutes les vues du site voient le code corrige.
BASCULES_POLE_OGUR = [
    {
        "label": "FPI, CGA, NDO (A.5.0.0 -> A.5.2.1)",
        "nom_contient": ("fpi_at", "cga_at", "ndo_at"),
        "depuis": "A.5.0.0",
        "vers": "A.5.2.1",
    },
    {
        "label": "GCL (A.5.1.0 -> A.5.3.0)",
        "nom_contient": ("<motif retire : donnee nominative>",),
        "depuis": "A.5.1.0",
        "vers": "A.5.3.0",
    },
]

# ---------------------------------------------------------------------------
# Lignes "generiques" exclues definitivement de l'export
#
# Certaines lignes de Historisation Sciforma correspondent a une allocation
# placeholder/generique (ex. "Generique, Int_gen_archi_activité") plutot qu'a
# un collaborateur ou prestataire reel. Elles ne doivent compter nulle part :
# ni JH, ni comptages, ni repartitions, ni camembert CDV, ni consolides par
# pole OGUR, ni classements, ni alertes - donc exclues ici, avant tout calcul
# d'agregat, plutot que filtrees plus tard cote app.js.
#
# Detection : le champ Nom contient l'un des motifs ci-dessous n'importe ou
# dans le libelle (espaces de debut ignores, insensible a la casse et aux
# accents) - couvre aussi bien "Generique, xxx" que "xxx, Generique".
# Une entree = un motif, a completer ici si un nouveau marqueur apparait.
GENERIC_ROW_MARKERS = ("generique",)


def _fold_text(value):
    """Minuscule, accents retires, espaces de debut/fin retires, espaces
    multiples reduits a un seul - pour des comparaisons de libelle
    insensibles a la casse/aux accents/à la ponctuation d'espacement."""
    value = (value or "").strip().lower()
    value = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode("ascii")
    return re.sub(r"\s+", " ", value)


def is_generic_placeholder_row(nom):
    folded = _fold_text(nom)
    return any(marker in folded for marker in GENERIC_ROW_MARKERS)


# ---------------------------------------------------------------------------
# Detection des prestataires (personnel externe) - champ derive "estPrestataire"
# expose sur chaque ligne, reutilisable par toute vue du site (pas seulement
# une future Vue Prestataire).
#
# Detection : le champ Nom contient la sous-chaine "prestataire" n'importe ou
# dans le libelle (insensible a la casse et aux accents, meme fonction
# _fold_text que is_generic_placeholder_row ci-dessus). Verifie par inspection
# directe des donnees (2026-08-08) : les 7 prestataires actuellement presents
# ont tous un libelle de la forme exacte "Prestataire, <code>" (ex.
# "Prestataire, xxx_at_0000 xxx_at_0000") - forme uniforme, aucune variante
# orthographique ni chevauchement avec les lignes "Generique" observes a ce
# jour, une simple recherche de sous-chaine suffit donc (pas besoin d'ancrer
# en debut de chaine).
PRESTATAIRE_ROW_MARKERS = ("prestataire",)


def is_prestataire_row(nom):
    folded = _fold_text(nom)
    return any(marker in folded for marker in PRESTATAIRE_ROW_MARKERS)


# ---------------------------------------------------------------------------
# Regroupement macro des activites du departement (Parent -> groupe d'activite)
#
# Reconstitue la ventilation manuelle de l'onglet Excel "TCD_Activités"
# (Tableau2, cellules G39:H52, formules GETPIVOTDATA sur le Parent) : chaque
# groupe somme un ou plusieurs Parent. Rattachement par PREFIXE du libelle
# Parent (normalise via _fold_text : minuscule, sans accent, espaces
# multiples reduits), pas par correspondance exacte - plus robuste aux
# variantes de saisie (ex. "PIN1"/"PIN 1"/"PIN-1" partagent le prefixe "pin").
#
# Cas particulier CDV (premiere entree, prefixes=None) : les 9 CDV numerotees
# ne commencent PAS par le libelle "CDV" dans Historisation Sciforma (ex.
# "9 - Architecture transverse" ne contient meme pas le mot "CDV") - elles
# commencent par un numero ("1 - ...", "2 - ...", etc.). C'est ce rattachement
# numerique (CDV_PARENT_RE, meme regle que isCDVParent cote app.js) qui est
# utilise pour ce groupe, jamais un prefixe de chaine "cdv".
#
# Priorite : en cas de plusieurs prefixes candidats pour un meme Parent (ex.
# une future entree generique "activite" face a "activites type run"), c'est
# systematiquement le prefixe le PLUS LONG qui gagne (voir
# _match_longest_prefix), jamais le premier de la liste ci-dessous - l'ordre
# de cette table ne sert qu'a l'ordre d'affichage (legende/graphique), pas a
# la priorite de matching.
#
# Parent absents de toute entree ci-dessous (ex. "RAF Arcurb", "RAF Manage",
# "RAF Socle", "RAF Trfdigit", "RAF Veitec", "Activités CDV à renseigner") ne
# portent aucun JH significatif dans le classeur source et restent
# volontairement non categorises (groupeActivite=None -> "Non classe" cote
# site) plutot que d'inventer une categorie. Le detail des lignes non
# classees est affiche par verify() a chaque export (labels, nb lignes, JH),
# a completer ici si un nouveau Parent significatif doit rejoindre un groupe
# existant.
GROUPES_ACTIVITE = [
    ("CDV", None),
    ("PIN", ("pin",)),
    ("Activité post projets", ("activites post projets",)),
    ("TRF", ("trf",)),
    ("Veille", ("vrd",)),
    ("Activité MASSENA", ("ama",)),
    ("Activité MEGA", ("ame",)),
    ("AIE", ("aie",)),
    ("Activité RUN", ("activites type run",)),
    ("Activité diverses", ("activites diverses",)),
    ("Rituels internes opérationnels", ("ri-1",)),
    ("Activité de MANAGEMENT", ("ri-2",)),
    ("Rituels internes RH", ("ri-3",)),
    ("Gouvernance du département", ("ri-4", "ri-5")),
]

# Valeurs de reference exactes recalculees depuis les formules GETPIVOTDATA de
# TCD_Activités!H39:H52 (voir docs/referentiel_indicateurs.md, indicateur 8) -
# utilisees par verify() pour detecter toute regression de la table ci-dessus.
#
# Rafraichies le 2026-10-19 suite a un nouveau fichier Export_charge/ (meme 9
# mois presents, janvier a septembre) avec un peu plus de lignes (4558 -> 4573
# lignes brutes, 4491 -> 4506 lignes valides) : "changement de source"
# (quelques nouvelles saisies), pas une regression. NB : un fichier
# intermediaire depose le meme jour (547 lignes, uniquement MOIS=9) avait ete
# ecarte - export manifestement partiel (un seul mois au lieu du cumul
# janvier-septembre attendu), jamais utilise pour rafraichir cette reference.
# Cause confirmee avant mise a jour sur le fichier retenu : 7 groupes
# INCHANGES (delta exactement nul), les 7 autres en hausse legere, jamais de
# baisse ; "Non classe" inchange a 4,35 JH (4 lignes), toujours entierement
# porte par 'Activités CDV à renseigner' (meme Parent deja cite comme exemple
# volontairement non categorise dans le commentaire de GROUPES_ACTIVITE
# ci-dessus) - aucune nouvelle categorie non geree. Deltas observes : Activite
# diverses +12,45, Rituels internes operationnels +6,9, CDV +3,45, Activite de
# MANAGEMENT +0,75, Activite MASSENA +0,7, TRF +0,5, PIN +0,25 (Activité post
# projets, Activité MEGA, AIE, Activité RUN, Rituels internes RH, Veille,
# Gouvernance du département inchanges). Ancien etat (pour memoire, 2026-10-16) :
# CDV 2322.45, PIN 122.55, Activité post projets 15.8, TRF 62.15, Veille 58.1,
# Activité MASSENA 280.85, Activité MEGA 246.35, AIE 7.4, Activité RUN 12.0,
# Activité diverses 151.25, Rituels internes opérationnels 963.95, Activité de
# MANAGEMENT 197.6, Rituels internes RH 102.5, Gouvernance du département
# 317.05.
#
# Rafraichies le 2026-10-27 suite a un nouveau fichier Export_charge/ (memes 9
# mois, 4573 -> 4579 lignes brutes, 4506 -> 4508 lignes valides) : 13 des 14
# groupes EXACTEMENT inchanges (delta nul), seul "Activite diverses" en
# hausse (+8,55 JH, 163.7 -> 172.25) - "Non classe" inchange (4,35 JH), meme
# Parent qu'avant. Changement isole, coherent avec quelques nouvelles
# saisies sur ce seul groupe, pas une regression.
GROUPES_ACTIVITE_REFERENCE_TOTALS = {
    "CDV": 2325.9,
    "PIN": 122.8,
    "Activité post projets": 15.8,
    "TRF": 62.65,
    "Veille": 58.1,
    "Activité MASSENA": 281.55,
    "Activité MEGA": 246.35,
    "AIE": 7.4,
    "Activité RUN": 12.0,
    "Activité diverses": 172.25,
    "Rituels internes opérationnels": 970.85,
    "Activité de MANAGEMENT": 198.35,
    "Rituels internes RH": 102.5,
    "Gouvernance du département": 317.05,
}

# Rattachement CDV : numero en debut de Parent ("1 - ...", ..., "9 - ..."),
# jamais un prefixe litteral "CDV" (voir commentaire ci-dessus).
CDV_PARENT_RE = re.compile(r"^\d+\s*-")


def _match_longest_prefix(folded_text, table):
    """Retourne le nom du groupe dont un des prefixes normalises matche
    folded_text avec la plus grande longueur - priorite systematique au
    prefixe le plus long, jamais au premier trouve dans la table."""
    best_group = None
    best_len = -1
    for group, prefixes in table:
        if not prefixes:
            continue
        for prefix in prefixes:
            if folded_text.startswith(prefix) and len(prefix) > best_len:
                best_group = group
                best_len = len(prefix)
    return best_group


def classify_groupe_activite(parent):
    """Determine le groupe d'activite (une des 14 categories de
    GROUPES_ACTIVITE, ou None -> "Non classe") a partir du Parent d'une
    ligne."""
    if not parent:
        return None
    if CDV_PARENT_RE.match(parent.strip()):
        return "CDV"
    return _match_longest_prefix(_fold_text(parent), GROUPES_ACTIVITE)

# Codes "projet" PROVISOIRES reconnus en plus des vrais codes Sciforma
# (Pxx-xxx, chiffres) - confirme le 2026-10-21 (lignes "GUCCI", saisies avant
# l'attribution d'un vrai code projet) :
# 1) meme forme/longueur que "Pxx-xxx" mais avec des LETTRES a la place des
#    chiffres (ex. "PXX-YYY") - couverte par [0-9A-Za-z] ci-dessous, verifiee
#    sans aucun faux positif sur le jeu de donnees actuel (un seul nouveau
#    code introduit par cet elargissement, sur 4506 lignes) ;
# 2) codes provisoires qui NE respectent meme pas cette forme (longueur/
#    position du tiret differentes) : reconnus un par un via cette liste
#    explicite, jamais par une regle generale (qui introduirait un vrai
#    risque de faux positifs sur d'autres libelles) - a completer si un
#    nouveau cas de ce type apparait.
PROVISIONAL_PROJECT_CODES = ["Pxxx-DAOS-01"]
_PROVISIONAL_CODES_ALT = "|".join(re.escape(c) for c in PROVISIONAL_PROJECT_CODES)

# Code projet Sciforma (ex. "P23-225"), recherche n'importe ou dans le champ
# Activite (pas seulement en debut de chaine) : certaines lignes de suivi
# post-projet portent le code plus loin dans l'intitule (voir build_project_lines).
PROJECT_CODE_RE = re.compile(r"P[0-9A-Za-z]{2}-[0-9A-Za-z]{3}|" + _PROVISIONAL_CODES_ALT)


def clean(value):
    if isinstance(value, str):
        value = value.strip()
        return value if value else None
    return value


def apply_bascule_pole_ogur(nom, pole_ogur, counters):
    """Reclasse pole_ogur selon BASCULES_POLE_OGUR et compte les lignes touchees par regle."""
    if not pole_ogur:
        return pole_ogur
    nom_lower = (nom or "").lower()
    for regle in BASCULES_POLE_OGUR:
        if pole_ogur == regle["depuis"] and any(motif in nom_lower for motif in regle["nom_contient"]):
            counters[regle["label"]] = counters.get(regle["label"], 0) + 1
            return regle["vers"]
    return pole_ogur


# ---------------------------------------------------------------------------
# Colonnes calculees reconstruites depuis les donnees brutes
#
# Existaient dans l'ancien classeur KPI retravaille via formule Excel ;
# absentes du nouveau fichier brut Sciforma (comparaison de structure
# validee), donc recalculees ici a partir des colonnes source encore
# presentes. Appliquees APRES les bascules de code (BASCULES_POLE_OGUR) et
# APRES l'exclusion des lignes "Generique" (is_generic_placeholder_row), sur
# les valeurs deja nettoyees (strip via clean()) - jamais sur les valeurs
# brutes non retravaillees - pour que les colonnes refletent les donnees
# finales (voir load_rows()).
#
# "?" dans une formule Excel = un caractere quelconque (jamais un litteral) ;
# "*" = une suite quelconque de caracteres, y compris vide. Les lettres et
# chiffres explicites ("P", "3", "8-4", "PRARCH") restent des LITTERAUX.

# Colonne 1 "Type projet" (source : OBJET DE COÛT). Formule Excel d'origine :
# =SI(ET(NB.SI(objet;"P??-???")=1;NBCAR(objet)=7);"Hors Socle";
#    SI(ESTNUM(CHERCHE("PRARCH";objet));"PRARCH";""))
# "P??-???" + longueur totale exactement 7 -> correspondance EXACTE (les deux
# extremites sont ancrees), contrairement aux colonnes 3/4 ci-dessous dont le
# motif Excel se termine par "*" (suite libre, donc regex ancree seulement en
# debut de chaine).
TYPE_PROJET_HORS_SOCLE_RE = re.compile(r"^P..-...$")

# Colonne 2 "Socle" (source : Activité - confirme : "Activités" et "Activité"
# dans la demande d'origine designent la meme colonne unique "Activité").
# Formule Excel d'origine : =SI(GAUCHE(activite;3)="8-4";"Socle";"")
SOCLE_CDV8_PREFIX = "8-4"

# Colonne 3 "Code projet" (source : Activité). Formule Excel d'origine :
# =SI(NB.SI(activite;"P??-*");activite;"") - aucune contrainte de longueur (le
# "*" final autorise n'importe quelle suite, y compris vide, apres le tiret).
# Deja assez souple pour couvrir "PXX-YYY" (2 caracteres quelconques avant le
# tiret) ; les codes provisoires hors-forme (PROVISIONAL_PROJECT_CODES, voir
# plus haut) sont ajoutes explicitement en alternative - extension deliberee
# au-dela de la formule Excel d'origine, documentee comme telle (2026-10-21).
CODE_PROJET_RE = re.compile(r"^P..-|^(?:" + _PROVISIONAL_CODES_ALT + ")")

# Colonne 4 "Étude" (source : Activité). Formule Excel d'origine :
# =SI(NB.SI(activite;"?-3*");activite;"") - "3" est un LITTERAL (troisieme
# caractere de la chaine), jamais un joker.
ETUDE_RE = re.compile(r"^.-3")


def compute_type_projet(objet_cout):
    """Reconstruit la colonne Excel 'Type projet' (PRARCH / Hors Socle / "")
    depuis OBJET DE COÛT, absente du nouveau fichier brut (ex-'PRARCH /Hors
    socle')."""
    value = (objet_cout or "").strip()
    if TYPE_PROJET_HORS_SOCLE_RE.match(value):
        return "Hors Socle"
    if "prarch" in value.lower():
        return "PRARCH"
    return ""


def compute_socle(activite):
    """Reconstruit la colonne Excel 'Socle' (utilisee par le Focus CDV 8)
    depuis Activité, absente du nouveau fichier brut (ex-'Socle CDV8')."""
    value = (activite or "").strip()
    return "Socle" if value.startswith(SOCLE_CDV8_PREFIX) else ""


def compute_code_projet(activite):
    """Reconstruit la colonne Excel 'Code projet' depuis Activité, absente du
    nouveau fichier brut (ex-'Projets', utilisee pour detecter les lignes de
    type Projet). Renvoie la valeur Activité telle quelle si elle correspond,
    comme le faisait la formule Excel d'origine (pas seulement un booleen)."""
    value = (activite or "").strip()
    return value if CODE_PROJET_RE.match(value) else ""


def compute_etude(activite):
    """Reconstruit la colonne Excel 'Étude' depuis Activité, absente du
    nouveau fichier brut (ex-'Etudes'). Reference desormais utilisee pour le
    nombre d'etudes de la Vue Projet (remplace le flag booleen d'origine)."""
    value = (activite or "").strip()
    return value if ETUDE_RE.match(value) else ""


def load_rows():
    # read_only=False : le fichier brut Sciforma declare une dimension de
    # feuille erronee (A1:A1 alors que les vraies donnees vont jusqu'a
    # AP3135) - un defaut frequent des exports "print" Sciforma. En mode
    # read_only, openpyxl s'appuie sur cette dimension en cache et
    # iter_rows() ne retourne alors AUCUNE ligne ; le mode normal recalcule
    # les vraies limites depuis le contenu reel des cellules. Fichier de
    # petite taille (quelques centaines de Ko), cout de performance negligeable.
    wb = openpyxl.load_workbook(SOURCE_FILE, read_only=False, data_only=True)
    ws = wb[SHEET_NAME]

    header = [clean(c.value) for c in next(ws.iter_rows(min_row=1, max_row=1))]
    col_index = {}
    missing = []
    for role, col_name in COLONNES_SOURCE.items():
        if col_name in header:
            col_index[role] = header.index(col_name)
        else:
            missing.append(f"{role} (colonne attendue : {col_name!r})")
    if missing:
        print(f"ECHEC : colonne(s) attendue(s) introuvable(s) dans l'onglet "
              f"'{SHEET_NAME}' de {SOURCE_FILE.name} :", file=sys.stderr)
        for m in missing:
            print(f"  - {m}", file=sys.stderr)
        print(f"Colonnes presentes dans le fichier : {header}", file=sys.stderr)
        sys.exit(1)

    raw_rows = list(ws.iter_rows(min_row=2, values_only=True))
    wb.close()

    def get(row, role):
        return row[col_index[role]]

    records = []
    bascule_counts = {}
    excluded_generic = {"count": 0, "jhInterne": 0.0, "jhAt": 0.0}
    # Lignes structurellement inexploitables : Nom/Activite/Parent manquant,
    # OU colonne MOIS non convertible en entier (texte, cellule fusionnee mal
    # lue...) - contrairement aux lignes "Generique" ci-dessus, ces lignes
    # etaient auparavant ignorees SANS AUCUN compteur (Nom/Activite/Parent
    # manquant) ou provoquaient un plantage Python brut (mois non convertible,
    # `int(mois)` non protege) plutot qu'un message explicite. Comptees et
    # tracees ici (jamais un 0 par defaut qui masquerait une perte de JH
    # silencieuse) ; le detail des valeurs MOIS fautives est garde pour
    # diagnostic (voir print dans verify()). N'affecte aucun calcul existant :
    # ces lignes n'entraient de toute facon jamais dans `records`.
    excluded_incomplete = {"count": 0, "jhInterne": 0.0, "jhAt": 0.0, "moisNonConvertibleSamples": []}
    valid_total_interne = 0.0  # avant exclusion des lignes generiques, mais apres le filtre nom/activite/parent/mois
    valid_total_at = 0.0
    column_stats = {
        "Type projet": {"count": 0, "samples": []},
        "Socle": {"count": 0, "samples": []},
        "Code projet": {"count": 0, "samples": []},
        "Étude": {"count": 0, "samples": []},
    }

    for r in raw_rows:
        mois = get(r, "mois")
        nom = get(r, "nom")
        activite = get(r, "activite")
        parent = get(r, "parent")
        jh_interne = get(r, "jh_interne") or 0
        jh_at = get(r, "jh_at") or 0

        if not nom or not activite or not parent:
            excluded_incomplete["count"] += 1
            excluded_incomplete["jhInterne"] += jh_interne
            excluded_incomplete["jhAt"] += jh_at
            continue

        try:
            mois_val = int(mois) if mois is not None else None
        except (TypeError, ValueError):
            excluded_incomplete["count"] += 1
            excluded_incomplete["jhInterne"] += jh_interne
            excluded_incomplete["jhAt"] += jh_at
            if len(excluded_incomplete["moisNonConvertibleSamples"]) < 5:
                excluded_incomplete["moisNonConvertibleSamples"].append(repr(mois))
            continue

        valid_total_interne += jh_interne
        valid_total_at += jh_at

        if is_generic_placeholder_row(nom):
            excluded_generic["count"] += 1
            excluded_generic["jhInterne"] += jh_interne
            excluded_generic["jhAt"] += jh_at
            continue

        nom_clean = clean(nom)
        pole_ogur_clean = apply_bascule_pole_ogur(nom_clean, clean(get(r, "pole_ogur")), bascule_counts)
        parent_clean = clean(parent)
        objet_cout_clean = clean(get(r, "objet_cout"))
        activite_clean = clean(activite)

        # Colonnes calculees (voir section dediee ci-dessus) : reconstruites
        # ICI, APRES la bascule de pole Ogur et APRES l'exclusion des lignes
        # "Generique" qui precedent, sur les valeurs deja nettoyees.
        type_projet = compute_type_projet(objet_cout_clean)
        socle_val = compute_socle(activite_clean)
        code_projet_val = compute_code_projet(activite_clean)
        etude_val = compute_etude(activite_clean)

        if type_projet:
            column_stats["Type projet"]["count"] += 1
            if len(column_stats["Type projet"]["samples"]) < 3:
                column_stats["Type projet"]["samples"].append(f"{objet_cout_clean!r} -> {type_projet!r}")
        if socle_val:
            column_stats["Socle"]["count"] += 1
            if len(column_stats["Socle"]["samples"]) < 3:
                column_stats["Socle"]["samples"].append(f"{activite_clean!r} -> {socle_val!r}")
        if code_projet_val:
            column_stats["Code projet"]["count"] += 1
            if len(column_stats["Code projet"]["samples"]) < 3:
                column_stats["Code projet"]["samples"].append(repr(code_projet_val))
        if etude_val:
            column_stats["Étude"]["count"] += 1
            if len(column_stats["Étude"]["samples"]) < 3:
                column_stats["Étude"]["samples"].append(repr(etude_val))

        # "Projets"/"Etudes" (flags booleens d'origine) remplaces par la
        # presence d'une valeur dans "Code projet"/"Étude" reconstruites.
        if code_projet_val:
            type_ = "Projet"
        elif etude_val:
            type_ = "Etude"
        else:
            type_ = None

        records.append({
            "mois": mois_val,
            "nom": nom_clean,
            "parent": parent_clean,
            "activite": activite_clean,
            "objetCout": objet_cout_clean,
            "activiteCAEI": clean(get(r, "activite_caei")),
            "poleOgur": pole_ogur_clean,
            "secteur": clean(get(r, "secteur")),
            "jhInterne": round(jh_interne, 4),
            "jhAt": round(jh_at, 4),
            "type": type_,
            "classification": clean(type_projet),
            "socle": clean(socle_val),
            "groupeActivite": classify_groupe_activite(parent_clean),
            "estPrestataire": is_prestataire_row(nom_clean),
        })

    excluded_generic["jhInterne"] = round(excluded_generic["jhInterne"], 2)
    excluded_generic["jhAt"] = round(excluded_generic["jhAt"], 2)
    excluded_incomplete["jhInterne"] = round(excluded_incomplete["jhInterne"], 2)
    excluded_incomplete["jhAt"] = round(excluded_incomplete["jhAt"], 2)
    return (records, len(raw_rows), bascule_counts, excluded_generic, excluded_incomplete,
            round(valid_total_interne, 2), round(valid_total_at, 2), column_stats)


# Colonnes du fichier Export_OBC/ (mapping par nom, meme principe que
# COLONNES_SOURCE ci-dessus) - verifiees par inspection directe le
# 2026-09-17 : un seul onglet, en-tetes en ligne 1.
OBC_COLONNES_SOURCE = {
    "objet_cout": "Objet de Coût",
    "jh_int": "JH INT",
    "jh_ext": "JH EXT",
}


def parse_budget_jh(value, objet_cout, source_file):
    """Convertit une valeur budget Export_OBC ("JH INT"/"JH EXT") en nombre.
    Verifie par inspection directe le 2026-09-17 : contrairement a la colonne
    "Charge finale" du fichier planif (nombre stocke tel quel, seulement
    AFFICHE avec un suffixe), ces cellules sont ici du TEXTE BRUT ("866 JH",
    "1 250 JH" - separateur de milliers = espace normale) - un vrai parsing
    est donc necessaire, pas juste une precaution pour un cas futur. Une
    cellule vide (aucun montant AT pour cet objet, cas frequent sur JH EXT)
    vaut 0 - une valeur presente mais non reconnue arrete l'export (ECHEC),
    jamais un 0 par defaut qui masquerait silencieusement un budget faux."""
    if value is None:
        return 0.0
    if isinstance(value, (int, float)):
        return float(value)
    text = str(value).strip()
    if not text:
        return 0.0
    match = re.match(r"^([\d\s\u00a0\u202f]+(?:[.,]\d+)?)\s*JH$", text, re.IGNORECASE)
    if not match:
        print(f"ECHEC : valeur budget non reconnue pour '{objet_cout}' dans "
              f"{source_file.name} : {value!r} (format attendu : \"NNN JH\", "
              f"ex. \"866 JH\").", file=sys.stderr)
        sys.exit(1)
    number_text = re.sub(r"[\s\u00a0\u202f]", "", match.group(1)).replace(",", ".")
    return float(number_text)


def load_budget():
    """Lit le budget annuel valide (JH INT / JH EXT par objet de cout) depuis
    le fichier .xlsx le plus recent du dossier Export_OBC/ (OBC_SOURCE_FILE) -
    remplace, depuis le 2026-09-17, la lecture historique dans l'ancien
    classeur KPI retravaille (onglet "TCD_OBC sans projet hors socle",
    colonnes G:J) : KPI_2026_en cours.xlsx n'est plus lu du tout par ce
    script.

    Verifie AVANT bascule (voir CLAUDE.md, section budget OBC) : memes 9
    objets de cout budgetes que l'ancienne source, meme total JH interne
    (3391). Deux ecarts de valeur identifies et EXPLICITEMENT valides par
    l'utilisateur avant la bascule (Export_OBC fait foi sur les deux) : les
    montants ARCHREF/EPA_ARCHREF etaient inverses dans l'ancien classeur
    (Export_OBC les corrige), et ARCURB JH EXT differait (345 JH ancien
    classeur vs 312 JH Export_OBC, valeur plus recente).

    Structure Export_OBC (verifiee par inspection directe le 2026-09-17) : un
    seul onglet, colonnes nommees en ligne 1 (voir OBC_COLONNES_SOURCE), une
    ligne par objet de cout puis une ligne de total final (sans "Objet de
    Coût" - repere de coherence uniquement, voir verify(), jamais ajoutee a
    `objets`). Pas de colonne "Total" dediee (contrairement a l'ancien
    classeur) : validTotal = JH INT + JH EXT, deja verifie egal a l'ancien
    total sur les 9 objets avant la bascule. Le fichier ne porte plus les
    notes de contexte budgetaire libres que portait l'ancien classeur
    (ex. "ISGOVE demande de passer de 140jh interne à 300jh", jamais
    affichees sur le site - voir CLAUDE.md/`docs/inventaire_excel.md`) :
    `notes` reste donc une liste vide, le champ `budget.notes` du payload
    n'est pas supprime pour ne rien casser cote site si un futur usage
    l'exploite."""
    wb = openpyxl.load_workbook(OBC_SOURCE_FILE, read_only=True, data_only=True)
    if len(wb.sheetnames) != 1:
        print(f"ECHEC : {OBC_SOURCE_FILE.name} contient {len(wb.sheetnames)} onglet(s) "
              f"{wb.sheetnames} - un seul onglet est attendu, contenant le budget OBC.",
              file=sys.stderr)
        sys.exit(1)
    ws = wb[wb.sheetnames[0]]

    header = [clean(c.value) for c in next(ws.iter_rows(min_row=1, max_row=1))]
    col_index = {}
    missing = []
    for role, col_name in OBC_COLONNES_SOURCE.items():
        if col_name in header:
            col_index[role] = header.index(col_name)
        else:
            missing.append(f"{role} (colonne attendue : {col_name!r})")
    if missing:
        print(f"ECHEC : colonne(s) attendue(s) introuvable(s) dans {OBC_SOURCE_FILE.name} :",
              file=sys.stderr)
        for m in missing:
            print(f"  - {m}", file=sys.stderr)
        print(f"Colonnes presentes dans le fichier : {header}", file=sys.stderr)
        sys.exit(1)

    objets = []
    reported_total = None
    for row in ws.iter_rows(min_row=2, values_only=True):
        if row is None or all(v is None for v in row):
            continue
        objet_cout = clean(row[col_index["objet_cout"]])
        jh_int = parse_budget_jh(row[col_index["jh_int"]], objet_cout or "(ligne de total)", OBC_SOURCE_FILE)
        jh_ext = parse_budget_jh(row[col_index["jh_ext"]], objet_cout or "(ligne de total)", OBC_SOURCE_FILE)
        if not objet_cout:
            # Ligne de total final (pas d'Objet de Coût) : repere de
            # coherence uniquement (voir verify()), jamais ajoutee a `objets`.
            if jh_int or jh_ext:
                reported_total = round(jh_int + jh_ext, 2)
            continue
        objets.append({
            "objetCout": objet_cout,
            "validTotal": round(jh_int + jh_ext, 2),
            "validInterne": round(jh_int, 2),
            "validAt": round(jh_ext, 2),
        })

    wb.close()
    return objets, [], reported_total


# ---------------------------------------------------------------------------
# Indicateur "Sans aucune saisie" (fichier PLANIF, Export_planif/) - source
# INDEPENDANTE de la source principale Sciforma (Export_charge/), avec ses
# PROPRES colonnes (jamais melangees avec COLONNES_SOURCE ci-dessus). Ce
# fichier ne sert QU'A ce seul indicateur.
#
# Structure du fichier planif (export hierarchique WBS/Gantt, PAS une liste
# plate comme la source principale) - confirmee par inspection manuelle le
# 2026-08-04 (370 lignes) : une ligne racine (WBS vide), des lignes "groupe"
# (WBS sans point, ex. "1", "27" - CDV/regroupements, valeurs agregees de
# leurs enfants), des lignes "feuille" (WBS a un point, ex. "1.1", "1.2" -
# activites/projets individuels). Seules les lignes FEUILLE sont considerees
# pour "Sans aucune saisie" (une ligne groupe est un agregat, pas une activite
# individuelle saisissable - valide avec l'utilisateur).
PLANIF_SHEET_NAME = "Sciforma"
PLANIF_COLONNES = {
    "wbs": "WBS",
    "charge_finale": "Charge finale",
    "nom": "Nom",
    "objet_cout": "REF.Objet_de_cout",
    "code_projet": "REF.Texte_OPC",
}


def _planif_depth(wbs):
    """Profondeur WBS : 0 = ligne groupe (ex. "1"), 1 = ligne feuille (ex.
    "1.1"), None = ligne racine (WBS vide/absent)."""
    s = str(wbs).strip() if wbs is not None else ""
    if not s:
        return None
    return s.count(".")


def parse_charge_finale(value):
    """Convertit la valeur de la colonne "Charge finale" en nombre. Bien
    qu'Excel l'affiche au format "0,00j" (format d'affichage cellule
    '#,##0.00"j"'), la valeur BRUTE stockee dans le fichier retenu au
    2026-08-04 est deja un nombre (data_type='n', pas 's') : aucun parsing de
    texte n'est necessaire dans ce cas. Gere neanmoins une eventuelle valeur
    textuelle ("12,50j", tiret, cellule vide...) si un futur export planif
    stocke la colonne differemment - retourne None (non convertible) plutot
    que de supposer 0 par defaut, pour ne jamais compter a tort une cellule
    vide/illisible comme "sans saisie"."""
    if isinstance(value, (int, float)):
        return float(value)
    if value is None:
        return None
    text = str(value).strip()
    if not text or text in ("-", "—"):
        return None
    text = re.sub(r"[jJ]\s*$", "", text).strip().replace(",", ".")
    try:
        return float(text)
    except ValueError:
        return None


def load_planif_sans_saisie():
    """Lit le fichier PLANIF retenu (PLANIF_SOURCE_FILE) et construit la liste
    des lignes "Sans aucune saisie" (Charge finale == 0 exactement, apres
    parsing), restreinte aux lignes FEUILLE (activites individuelles). Le
    "CDV/rattachement" n'existe pas comme colonne propre dans ce fichier (pas
    de colonne "Parent" comme dans la source principale) : reconstitue en
    remontant au WBS parent (ex. "1.3" -> groupe "1") et en reprenant le Nom
    de ce groupe (valide avec l'utilisateur). Retourne (lignes, non_convertibles) :
    les valeurs non convertibles (ni nombre, ni texte "0,00j" parsable) sont
    ecartees du compte et renvoyees a part pour signalement explicite, jamais
    traitees comme 0 par defaut."""
    wb = openpyxl.load_workbook(PLANIF_SOURCE_FILE, read_only=False, data_only=True)
    if PLANIF_SHEET_NAME not in wb.sheetnames:
        print(f"ECHEC : onglet '{PLANIF_SHEET_NAME}' introuvable dans {PLANIF_SOURCE_FILE.name} "
              f"(onglets presents : {wb.sheetnames}).", file=sys.stderr)
        sys.exit(1)
    ws = wb[PLANIF_SHEET_NAME]

    header = [clean(c.value) for c in next(ws.iter_rows(min_row=1, max_row=1))]
    col_index = {}
    missing = []
    for role, col_name in PLANIF_COLONNES.items():
        if col_name in header:
            col_index[role] = header.index(col_name)
        else:
            missing.append(f"{role} (colonne attendue : {col_name!r})")
    if missing:
        print(f"ECHEC : colonne(s) attendue(s) introuvable(s) dans l'onglet "
              f"'{PLANIF_SHEET_NAME}' de {PLANIF_SOURCE_FILE.name} :", file=sys.stderr)
        for m in missing:
            print(f"  - {m}", file=sys.stderr)
        print(f"Colonnes presentes dans le fichier : {header}", file=sys.stderr)
        sys.exit(1)

    raw_rows = list(ws.iter_rows(min_row=2, values_only=True))
    wb.close()

    def get(row, role):
        return row[col_index[role]]

    # Libelle des groupes (WBS sans point), pour resoudre le "CDV/rattachement"
    # des lignes feuille par remontee au WBS parent.
    groupe_labels = {}
    for row in raw_rows:
        if _planif_depth(get(row, "wbs")) == 0:
            groupe_labels[str(get(row, "wbs")).strip()] = clean(get(row, "nom")) or ""

    lignes_sans_saisie = []
    non_convertibles = []
    for row in raw_rows:
        wbs = get(row, "wbs")
        if _planif_depth(wbs) != 1:
            continue  # ligne groupe/racine : agregat, pas une activite individuelle

        charge = parse_charge_finale(get(row, "charge_finale"))
        if charge is None:
            non_convertibles.append({
                "wbs": str(wbs).strip(),
                "libelle": clean(get(row, "nom")) or "",
                "valeurBrute": repr(get(row, "charge_finale")),
            })
            continue
        if round(charge, 2) != 0:
            continue

        wbs_str = str(wbs).strip()
        parent_wbs = wbs_str.split(".")[0]
        lignes_sans_saisie.append({
            "wbs": wbs_str,
            "libelle": clean(get(row, "nom")) or "",
            "code": clean(get(row, "code_projet")),
            "objetCout": clean(get(row, "objet_cout")),
            "rattachement": groupe_labels.get(parent_wbs) or None,
        })

    return lignes_sans_saisie, non_convertibles


def build_payload(records, mode):
    """Construit le payload exporte vers site/data_<mode>.js.

    mode == "nominatif" : comportement inchange - une colonne "nomIdx" par
    ligne (index dans `collaborators`, la liste des noms distincts) et
    "estPrestataire" (utilise par la Vue Prestataire).

    mode == "public" : AUCUNE colonne nominative - ni "nomIdx" (le tuple de
    colonnes est plus court, "collaborators" reste une liste VIDE, jamais un
    nom masque/anonymise), ni "estPrestataire" (n'a de sens qu'avec la Vue
    Prestataire, coupee en version publique). Les autres colonnes (mois,
    parent, activite, objetCout, jhInterne/At, type, classification, socle,
    groupeActivite) restent identiques : c'est ce qui permet a tout le moteur
    d'agregation cote site (byParent, byActivite, sumJH, filterByMonth...) de
    fonctionner SANS AUCUN changement sur les deux jeux de donnees - seules
    les vues/fonctions qui regroupent explicitement par nom (Vue
    Collaborateur, Vue Prestataire, les depliages "qui a saisi") ne sont
    simplement jamais appelees cote site quand KPI_DATA.mode === "public".
    """
    months = sorted({r["mois"] for r in records})
    parents = sorted({r["parent"] for r in records}, key=str.casefold)
    activites = sorted({r["activite"] for r in records}, key=str.casefold)
    parent_idx = {v: i for i, v in enumerate(parents)}
    activite_idx = {v: i for i, v in enumerate(activites)}

    if mode == "nominatif":
        collaborators = sorted({r["nom"] for r in records}, key=str.casefold)
        nom_idx = {v: i for i, v in enumerate(collaborators)}
        columns = ["mois", "nomIdx", "parentIdx", "activiteIdx", "objetCout", "activiteCAEI",
                   "poleOgur", "secteur", "jhInterne", "jhAt", "type", "classification", "socle",
                   "groupeActivite", "estPrestataire"]
        rows = [
            [r["mois"], nom_idx[r["nom"]], parent_idx[r["parent"]], activite_idx[r["activite"]],
             r["objetCout"], r["activiteCAEI"], r["poleOgur"], r["secteur"], r["jhInterne"], r["jhAt"],
             r["type"], r["classification"], r["socle"], r["groupeActivite"], r["estPrestataire"]]
            for r in records
        ]
    elif mode == "public":
        collaborators = []
        columns = ["mois", "parentIdx", "activiteIdx", "objetCout", "activiteCAEI",
                   "poleOgur", "secteur", "jhInterne", "jhAt", "type", "classification", "socle",
                   "groupeActivite"]
        rows = [
            [r["mois"], parent_idx[r["parent"]], activite_idx[r["activite"]],
             r["objetCout"], r["activiteCAEI"], r["poleOgur"], r["secteur"], r["jhInterne"], r["jhAt"],
             r["type"], r["classification"], r["socle"], r["groupeActivite"]]
            for r in records
        ]
    else:
        raise ValueError(f"mode inconnu : {mode!r}")

    total_interne = round(sum(r["jhInterne"] for r in records), 2)
    total_at = round(sum(r["jhAt"] for r in records), 2)

    payload = {
        "mode": mode,
        "meta": {
            "generatedAt": datetime.datetime.now().isoformat(timespec="seconds"),
            "sourceFile": SOURCE_FILE.name,
            "sourceSheet": SHEET_NAME,
            "rowCount": len(records),
            "totals": {"jhInterne": total_interne, "jhAt": total_at},
        },
        "months": months,
        "collaborators": collaborators,
        "parents": parents,
        "activites": activites,
        "columns": columns,
        "rows": rows,
        "groupesActiviteOrder": [nom for nom, _ in GROUPES_ACTIVITE] + ["Non classé"],
    }
    return payload, total_interne, total_at


# ---------------------------------------------------------------------------
# Controle anti-fuite de la version publique
#
# Constitue la liste de reference des noms (collaborateurs internes ET
# prestataires confondus - memes valeurs de la colonne Nom, deja nettoyees et
# expurgees des lignes "Générique") depuis les donnees NOMINATIVES, puis
# verifie qu'AUCUN de ces noms n'apparait dans le texte serialise du payload
# public - sur l'INTEGRALITE du texte (valeurs, cles, libelles confondus),
# pas seulement le champ "collaborators" (qui est de toute facon vide en
# public) : un nom pourrait en theorie se glisser ailleurs (ex. un libelle
# d'activite en texte libre mentionnant quelqu'un).
def build_reference_names(records):
    return sorted({r["nom"] for r in records if r["nom"]})


def scan_public_payload_for_names(public_json_text, reference_names):
    """Retourne la liste des noms de reference detectes dans public_json_text
    (vide si aucun). Deux passes par nom : sous-chaine EXACTE (sensible a la
    casse) et sous-chaine repliee (insensible casse/accents, meme _fold_text
    que le reste du script) - un nom est considere detecte des que l'une des
    deux matche, pour ne jamais laisser passer une variante de casse/accent."""
    folded_text = _fold_text(public_json_text)
    detections = []
    for name in reference_names:
        if name in public_json_text or _fold_text(name) in folded_text:
            detections.append(name)
    return detections


def snippet_around(text, needle, context=40):
    idx = text.find(needle)
    if idx == -1:
        return "(position exacte non retrouvee - detecte via la recherche repliee insensible casse/accents)"
    start = max(0, idx - context)
    end = min(len(text), idx + len(needle) + context)
    return f"…{text[start:end]}…"


# Un vrai code Sciforma (chiffres) est unique par construction - jamais
# reemploye par deux projets distincts. Un code PROVISOIRE (issu de
# PROJECT_CODE_RE elargi - lettres a la place des chiffres, ou
# PROVISIONAL_PROJECT_CODES) n'a PAS cette garantie : confirme le 2026-10-27,
# "PXX-YYY" est reemploye comme placeholder generique par 2 projets reels
# distincts (GUCCI et POEX). REAL_PROJECT_CODE_RE distingue les deux cas.
REAL_PROJECT_CODE_RE = re.compile(r"^P\d{2}-\d{3}$")


def project_group_key(code, activite, match_end):
    """Cle de regroupement pour build_project_lines - le code seul pour un
    vrai code Sciforma (deja unique), sinon le code ETENDU AU MOT SUIVANT
    immediat pour desambiguer un code provisoire reemploye par plusieurs
    projets reels (voir REAL_PROJECT_CODE_RE ci-dessus). N'affecte jamais le
    champ "code" expose/affiche (voir build_project_lines) - seulement la
    cle de regroupement interne, et son miroir cote site
    (projectRowsByGroupKey dans site/js/app.js, a garder synchronise)."""
    if REAL_PROJECT_CODE_RE.match(code):
        return code
    rest = activite[match_end:].lstrip()
    next_word_match = re.match(r"\S+", rest)
    next_word = next_word_match.group(0) if next_word_match else ""
    return (code + " " + next_word).strip()


def derive_project_label(activite, code):
    """Deduit un libelle lisible en retirant le code projet (ou qu'il se trouve
    dans la chaine) ainsi que les artefacts de saisie courants ("Termine_",
    tabulations de mise en forme) de l'intitule brut de l'activite."""
    if code:
        m = PROJECT_CODE_RE.search(activite)
        rest = activite[:m.start()] + activite[m.end():]
    else:
        rest = activite
    rest = re.sub(r"^Termin[ée]_?", "", rest, flags=re.IGNORECASE)
    rest = rest.strip(" \t_-")
    return rest or activite


def build_project_lines(records, months):
    """Construit la liste des "lignes projet" pour la Vue Projet.

    Une ligne = un code projet (Pxx-xxx) trouve n'importe ou dans le champ
    Activite, tous collaborateurs et toutes activites partageant ce code
    confondus. Les lignes "Activités Post Projets" (groupeActivite ==
    "Activité post projets" - suivi de securite post-cloture, ex.
    "Termine_Pxx-xxx ..."/"Termine_MDM") sont EXCLUES de ce regroupement
    depuis la decision du 2026-09-03 (voir CLAUDE.md, "Activités projets
    terminés") : ce ne sont plus des projets, une categorie a part existe
    desormais pour elles (Vue Collaborateur uniquement).

    Les seuils d'alerte (aucune saisie, inactif depuis 3 mois) ne sont PAS
    calcules ici : seule la derniere saisie connue est exportee, a charge pour
    app.js de la comparer a la date de consultation du site.
    """
    groups = {}
    order = []
    for r in records:
        # Lignes "Activités Post Projets" (suivi de securite post-cloture,
        # ex. "Terminé_Pxx-xxx ...") : categorie A PART depuis la decision du
        # 2026-09-03 (voir CLAUDE.md, "Activités projets terminés") - ne sont
        # plus des projets, jamais fusionnees ici. Identifiees par
        # groupeActivite (deja calcule), pas par le Parent brut ni par
        # objetCout=="OPESEC" (ces lignes SONT toutes OPESEC dans les donnees
        # actuelles, mais l'exclusion se fait sur le regroupement, la
        # classification metier de reference).
        if r["groupeActivite"] == "Activité post projets":
            continue
        activite = r["activite"] or ""
        m = PROJECT_CODE_RE.search(activite)
        code = m.group(0) if m else None
        if code is None:
            continue

        key = project_group_key(code, activite, m.end())
        if key not in groups:
            groups[key] = {"code": code, "rows": []}
            order.append(key)
        groups[key]["rows"].append(r)

    lines = []
    for key in order:
        rows = groups[key]["rows"]
        code = groups[key]["code"]
        repr_row = next((r for r in rows if r["type"] == "Projet"), rows[0])
        # Parent affiche cote Vue Projet (CDV/regroupement, utilise pour le
        # filtre CDV et le groupement du tableau "Details des projets") : PAS
        # repr_row, mais la ligne la PLUS RECENTE du groupe (max "mois") - une
        # reclassification administrative d'un projet vers un autre
        # regroupement en cours d'annee doit se refleter ici. Note : la raison
        # d'origine de cette regle (une variante "Termine_Pxx-xxx" post-cloture,
        # Parent="Activités Post Projets", partageant le code d'une ligne
        # officielle) ne peut plus se produire depuis l'exclusion de ces
        # lignes ci-dessus (categorie "Activités projets terminés" a part) -
        # la regle reste neanmoins valable pour toute autre reclassification.
        most_recent_row = max(rows, key=lambda r: r["mois"])

        totals_par_mois = {}
        for r in rows:
            interne, at = totals_par_mois.setdefault(r["mois"], [0.0, 0.0])
            totals_par_mois[r["mois"]][0] = interne + r["jhInterne"]
            totals_par_mois[r["mois"]][1] = at + r["jhAt"]

        jh_interne = [round(totals_par_mois.get(m, [0.0, 0.0])[0], 2) for m in months]
        jh_at = [round(totals_par_mois.get(m, [0.0, 0.0])[1], 2) for m in months]

        derniere_saisie = None
        for m in months:
            interne, at = totals_par_mois.get(m, [0.0, 0.0])
            if round(interne + at, 4) > 0:
                derniere_saisie = m

        # Premiere saisie (symetrique de derniere_saisie ci-dessus, meme
        # boucle/seuil, juste le PREMIER mois trouve plutot que le dernier -
        # sert au KPI "Nouveauté du mois" de la Vue Projet, cote app.js) : par
        # construction, premiere_saisie <= derniere_saisie toujours, donc un
        # projet dont premiere_saisie == dernier mois du dataset a forcement
        # derniere_saisie == ce meme mois (jamais "inactif"/"sans-saisie" en
        # meme temps qu'une "nouveauté du mois" - voir CLAUDE.md).
        premiere_saisie = None
        for m in months:
            interne, at = totals_par_mois.get(m, [0.0, 0.0])
            if round(interne + at, 4) > 0:
                premiere_saisie = m
                break

        lines.append({
            "code": code,
            "nom": derive_project_label(repr_row["activite"] or "", code),
            "objetCout": repr_row["objetCout"],
            "parent": most_recent_row["parent"],
            "poleOgur": repr_row["poleOgur"],
            "classification": repr_row["classification"],
            "jhInterne": jh_interne,
            "jhAt": jh_at,
            "etude": any(r["type"] == "Etude" for r in rows),
            "derniereSaisie": derniere_saisie,
            "premiereSaisie": premiere_saisie,
            # Cle de regroupement brute (= code, toujours non vide desormais -
            # voir exclusion des lignes "Activités Post Projets" ci-dessus,
            # seule source de lignes historiquement sans code) - identique a
            # `key` ci-dessus, reexposee pour permettre a app.js de retrouver
            # les lignes source d'un projet (ex. calcul du nombre de
            # collaborateurs distincts filtre par mois/pole) sans
            # reimplementer la regle de regroupement independamment (qui
            # devrait alors rester synchronisee a la main avec celle-ci).
            "groupKey": key,
        })

    lines.sort(key=lambda l: l["code"])
    return lines


def verify(payload, records, raw_row_count, expected_interne, expected_at, budget_reported_total, bascule_counts,
           excluded_generic, excluded_incomplete, valid_total_interne, valid_total_at, column_stats):
    errors = []

    recomputed_interne = round(sum(row[8] for row in payload["rows"]), 2)
    recomputed_at = round(sum(row[9] for row in payload["rows"]), 2)
    if recomputed_interne != expected_interne:
        errors.append(f"Total Nb JH interne incoherent: {recomputed_interne} != {expected_interne}")
    if recomputed_at != expected_at:
        errors.append(f"Total Nb JH AT incoherent: {recomputed_at} != {expected_at}")

    if len(payload["rows"]) != len(records):
        errors.append(f"Nombre de lignes emises incoherent: {len(payload['rows'])} != {len(records)}")

    # total_source (avant exclusion des lignes generiques) - total_exclu doit
    # egaler exactement le total final recalcule (expected_interne/at).
    net_interne = round(valid_total_interne - excluded_generic["jhInterne"], 2)
    net_at = round(valid_total_at - excluded_generic["jhAt"], 2)
    if net_interne != expected_interne:
        errors.append(
            f"Incoherence lignes generiques (JH interne): {valid_total_interne} - "
            f"{excluded_generic['jhInterne']} = {net_interne} != {expected_interne}"
        )
    if net_at != expected_at:
        errors.append(
            f"Incoherence lignes generiques (JH AT): {valid_total_at} - "
            f"{excluded_generic['jhAt']} = {net_at} != {expected_at}"
        )

    # Lignes "Activités Post Projets" exclues de ce total attendu, comme de
    # build_project_lines lui-meme (categorie a part, plus des projets - voir
    # CLAUDE.md, "Activités projets terminés").
    expected_lines_interne = round(sum(
        r["jhInterne"] for r in records
        if r["groupeActivite"] != "Activité post projets" and PROJECT_CODE_RE.search(r["activite"] or "")
    ), 2)
    expected_lines_at = round(sum(
        r["jhAt"] for r in records
        if r["groupeActivite"] != "Activité post projets" and PROJECT_CODE_RE.search(r["activite"] or "")
    ), 2)
    recomputed_lines_interne = round(sum(sum(l["jhInterne"]) for l in payload["projectLines"]), 2)
    recomputed_lines_at = round(sum(sum(l["jhAt"]) for l in payload["projectLines"]), 2)
    if recomputed_lines_interne != expected_lines_interne:
        errors.append(f"Total Nb JH interne (lignes projet) incoherent: {recomputed_lines_interne} != {expected_lines_interne}")
    if recomputed_lines_at != expected_lines_at:
        errors.append(f"Total Nb JH AT (lignes projet) incoherent: {recomputed_lines_at} != {expected_lines_at}")

    # JH total des lignes "Activités Post Projets" (categorie a part, voir
    # ci-dessus) - informatif uniquement (affiche dans le recapitulatif de
    # main()), plus compare a rien dans projectLines puisqu'elles n'y figurent
    # plus.
    expected_projets_termines_interne = round(sum(r["jhInterne"] for r in records if r["groupeActivite"] == "Activité post projets"), 2)
    expected_projets_termines_at = round(sum(r["jhAt"] for r in records if r["groupeActivite"] == "Activité post projets"), 2)

    # Verifie que le regroupement Parent -> groupe d'activite reproduit
    # exactement les totaux caches dans les formules GETPIVOTDATA de
    # TCD_Activités!Tableau2 (voir GROUPES_ACTIVITE_REFERENCE_TOTALS) - toute
    # regression de la table de correspondance ou du calcul JH est ainsi
    # detectee immediatement. Calcule aussi le detail des lignes "Non classe"
    # (Parent ne matchant aucun groupe) et verifie que groupes + Non classe
    # reconstituent exactement le total departement (hors lignes Generique,
    # deja exclues de `records`).
    groupe_totals = {}
    non_classe = {}
    for r in records:
        jh = r["jhInterne"] + r["jhAt"]
        groupe = r["groupeActivite"]
        if groupe is None:
            entry = non_classe.setdefault(r["parent"], {"count": 0, "jh": 0.0})
            entry["count"] += 1
            entry["jh"] += jh
        else:
            groupe_totals[groupe] = groupe_totals.get(groupe, 0.0) + jh

    for groupe, expected_total in GROUPES_ACTIVITE_REFERENCE_TOTALS.items():
        recomputed_total = round(groupe_totals.get(groupe, 0.0), 2)
        if recomputed_total != expected_total:
            errors.append(
                f"Groupe d'activite '{groupe}' incoherent: {recomputed_total} JH recalcule "
                f"!= {expected_total} JH attendu (TCD_Activités!Tableau2)."
            )

    total_classe = round(sum(groupe_totals.values()), 2)
    total_non_classe = round(sum(e["jh"] for e in non_classe.values()), 2)
    total_reference = round(expected_interne + expected_at, 2)
    if round(total_classe + total_non_classe, 2) != total_reference:
        errors.append(
            f"Somme groupes d'activite + Non classe incoherente: "
            f"{round(total_classe + total_non_classe, 2)} != {total_reference} JH "
            f"(total departement hors lignes Generique)."
        )

    budget_sum = round(sum(o["validTotal"] for o in payload["budget"]["objets"]), 2)
    warnings = []
    if budget_reported_total is not None and round(budget_sum, 0) != round(budget_reported_total, 0):
        # Le total du TCD peut etre en cache (non rafraichi dans Excel) si une ligne
        # a ete ajoutee/modifiee/tronquee depuis la generation du fichier. On
        # recalcule toujours depuis les lignes detaillees (source de verite)
        # et on se contente de signaler l'ecart plutot que de bloquer l'export
        # pour cette raison.
        warnings.append(f"Total budget recalcule ({budget_sum}) different du total en pied de "
                         f"tableau de {OBC_SOURCE_FILE.name} ({budget_reported_total}) - verifier "
                         f"que le fichier Export_OBC n'a pas ete modifie/tronque depuis son export.")

    if errors:
        print("ECHEC de la verification de l'export:", file=sys.stderr)
        for e in errors:
            print(f"  - {e}", file=sys.stderr)
        sys.exit(1)

    print(f"OK: {len(records)} lignes source (sur {raw_row_count} lignes brutes lues), "
          f"{len(payload['collaborators'])} collaborateurs, {len(payload['parents'])} regroupements (Parent), "
          f"{len(payload['activites'])} activites/projets.")
    print(f"OK: {excluded_generic['count']} ligne(s) generique(s) exclue(s) "
          f"({excluded_generic['jhInterne']} JH interne, {excluded_generic['jhAt']} JH AT).")
    if excluded_incomplete["count"] > 0:
        print(f"ATTENTION: {excluded_incomplete['count']} ligne(s) incomplete(s) ou illisible(s) "
              f"exclue(s) - Nom/Activite/Parent manquant, ou colonne MOIS non convertible "
              f"({excluded_incomplete['jhInterne']} JH interne, {excluded_incomplete['jhAt']} JH AT "
              f"non comptes nulle part) - a verifier dans le fichier source.", file=sys.stderr)
        if excluded_incomplete["moisNonConvertibleSamples"]:
            print(f"  Exemples de valeur MOIS non convertible rencontree : "
                  f"{excluded_incomplete['moisNonConvertibleSamples']}", file=sys.stderr)
    else:
        print("OK: 0 ligne incomplete ou avec une colonne MOIS non convertible.")
    print(f"OK: total Nb JH interne = {expected_interne}, total Nb JH AT = {expected_at}.")
    print(f"OK: budget annuel valide = {budget_sum} JH sur {len(payload['budget']['objets'])} objets de cout.")
    n_etude = sum(1 for l in payload["projectLines"] if l["etude"])
    n_sans_code = sum(1 for l in payload["projectLines"] if l["code"] is None)
    n_hors_socle = sum(1 for l in payload["projectLines"] if l["classification"] == "Hors Socle")
    n_prarch = sum(1 for l in payload["projectLines"] if l["classification"] == "PRARCH")
    print(f"OK: {len(payload['projectLines'])} lignes projet ({n_sans_code} sans code, "
          f"{n_etude} etude(s), {n_hors_socle} Hors Socle, {n_prarch} PRARCH).")
    print(f"OK: {expected_projets_termines_interne + expected_projets_termines_at} JH sur les lignes "
          f"'Activités Post Projets' (categorie a part, plus comptees comme projets: "
          f"{expected_projets_termines_interne} interne / {expected_projets_termines_at} AT).")
    n_categorise = sum(1 for r in records if r["groupeActivite"] is not None)
    print(f"OK: {len(GROUPES_ACTIVITE_REFERENCE_TOTALS)} groupes d'activite verifies "
          f"({n_categorise}/{len(records)} lignes categorisees, {total_non_classe} JH Non classe).")
    for parent, entry in sorted(non_classe.items(), key=lambda kv: -kv[1]["jh"]):
        print(f"OK: Non classe - '{parent}': {entry['count']} ligne(s), {round(entry['jh'], 2)} JH.")
    for regle in BASCULES_POLE_OGUR:
        print(f"OK: bascule '{regle['label']}': {bascule_counts.get(regle['label'], 0)} ligne(s) reclassee(s).")
    print("Colonnes calculees reconstruites depuis les donnees brutes (voir section dediee) :")
    for label, stats in column_stats.items():
        print(f"OK: '{label}' - {stats['count']} ligne(s) non vide(s) sur {len(records)}. "
              f"Exemples : {stats['samples']}")
    prestataire_rows = [r for r in records if r["estPrestataire"]]
    prestataire_noms = sorted({r["nom"] for r in prestataire_rows})
    prestataire_jh = round(sum(r["jhInterne"] + r["jhAt"] for r in prestataire_rows), 2)
    print(f"OK: 'estPrestataire' - {len(prestataire_rows)} ligne(s) sur {len(records)}, "
          f"{len(prestataire_noms)} prestataire(s) distinct(s), {prestataire_jh} JH. "
          f"Noms : {prestataire_noms}")
    for w in warnings:
        print(f"ATTENTION: {w}", file=sys.stderr)


# ---------------------------------------------------------------------------
# Export individuel - generation automatique (Export_individuel/)
#
# Genere, a CHAQUE execution de ce script, un fichier HTML autonome par
# collaborateur ayant de l'activite (meme principe que le bouton "Générer
# pour tous (.zip)" du site, voir site/js/app.js - mais ecrit directement sur
# disque, sans navigateur, sans action manuelle). Voir CLAUDE.md, "Export
# individuel", pour l'architecture complete.
#
# Reutilise le MEME gabarit HTML (site/js/individual-export-template.html) et
# les 4 MEMES fichiers assets (CSS/Chart.js/plugin/renderer) que le chemin
# navigateur (buildIndividualExportHtml dans app.js) - lus ICI directement
# depuis leurs fichiers sources, jamais via site/js/individual-export-assets.js
# (specifique au chemin navigateur, qui doit embarquer ces assets DANS app.js
# pour fonctionner en file:// une fois le fichier transmis hors de site/ ; ce
# script a un acces disque direct, n'a besoin d'aucun embarquement
# intermediaire). Un seul gabarit texte, deux consommateurs.
#
# Point cle d'architecture : individual-export-renderer.js fait tout le
# calcul d'affichage ET le rendu Chart.js A L'OUVERTURE du fichier, dans le
# navigateur de son destinataire - jamais au moment de la generation. Ce
# module Python ne fait donc QUE construire le JSON de donnees (selection/
# somme de lignes DEJA calculees par load_rows() - groupeActivite/
# classification/socle/type sont deja attaches a chaque ligne, aucune regle
# de classification n'est reevaluee ici) et assembler le gabarit - exactement
# le meme partage des responsabilites que buildIndividualExportPayload/
# buildIndividualExportHtml cote JS, jamais une deuxieme implementation du
# calcul/rendu.
INDIVIDUAL_EXPORT_DIR = ROOT / "Export_individuel"
INDIVIDUAL_EXPORT_TEMPLATE_FILE = ROOT / "site" / "js" / "individual-export-template.html"
INDIVIDUAL_EXPORT_CSS_FILE = ROOT / "site" / "css" / "style.css"
INDIVIDUAL_EXPORT_CHARTJS_FILE = ROOT / "site" / "js" / "vendor" / "chart.umd.js"
INDIVIDUAL_EXPORT_DATALABELS_FILE = ROOT / "site" / "js" / "vendor" / "chartjs-plugin-datalabels.umd.js"
INDIVIDUAL_EXPORT_RENDERER_FILE = ROOT / "site" / "js" / "individual-export-renderer.js"

# Slugs de mois (deja replies/minuscules) - port direct de MONTH_NAMES +
# slug() cote JS (individualExportPeriodeLabel), sans avoir besoin de
# reimplementer un slugifieur generique cote Python pour ce seul usage.
MONTH_SLUGS = ["", "janvier", "fevrier", "mars", "avril", "mai", "juin",
               "juillet", "aout", "septembre", "octobre", "novembre", "decembre"]


def safe_script_embed(text):
    """Port de safeScriptEmbed (site/js/app.js) : empeche une chaine
    embarquee de clore prematurement son <script> hote si elle contient
    litteralement "</script"."""
    return re.sub(r"</script", "<\\/script", text, flags=re.IGNORECASE)


def sanitize_for_filename(s):
    """Port de sanitizeForFilename (site/js/app.js)."""
    s = unicodedata.normalize("NFD", s or "")
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    s = re.sub(r"[^a-zA-Z0-9]+", "_", s)
    return s.strip("_")


def individual_export_periode_label(months):
    """Port de individualExportPeriodeLabel (site/js/app.js)."""
    if not months:
        return "periode"
    first, last = MONTH_SLUGS[months[0]], MONTH_SLUGS[months[-1]]
    return first if first == last else f"{first}-a-{last}"


def individual_export_filename(nom, periode_label):
    """Port de individualExportFilename (site/js/app.js)."""
    return f"Indicateurs_{sanitize_for_filename(nom)}_{periode_label}.html"


def _sum_jh(rows):
    """Port de sumJH (site/js/app.js)."""
    interne = round(sum(r["jhInterne"] for r in rows), 2)
    at = round(sum(r["jhAt"] for r in rows), 2)
    return {"interne": interne, "at": at, "total": round(interne + at, 2)}


def _cdv_sort_key(parent, parents_sorted):
    """Port de cdvSortIndex/compareCdvOrder (site/js/app.js) : CDV numerotees
    en ordre numerique croissant, puis regroupements transverses dans l'ordre
    (deja alphabetique) de `parents_sorted` - jamais un tri par volume."""
    m = re.match(r"^(\d+)", parent or "")
    if m:
        return (0, int(m.group(1)))
    idx = parents_sorted.index(parent) if parent in parents_sorted else len(parents_sorted)
    return (1, idx)


def _group_sum_by_parent(rows, parents_sorted):
    """Port de byParent (site/js/app.js) : regroupe par Parent, trie en
    ordre CDV - seul regroupement du site dont le tri par defaut de groupSum
    (total decroissant) est explicitement ecrase."""
    groups = {}
    for r in rows:
        groups.setdefault(r["parent"], []).append(r)
    out = [dict(key=key, rows=grp, **_sum_jh(grp)) for key, grp in groups.items()]
    out.sort(key=lambda g: _cdv_sort_key(g["key"], parents_sorted))
    return out


def _group_sum_by_activite(rows):
    """Port de byActivite (site/js/app.js) : regroupe par Activite, trie par
    JH total decroissant (comportement par defaut de groupSum, jamais ecrase
    pour ce regroupement)."""
    groups = {}
    for r in rows:
        groups.setdefault(r["activite"], []).append(r)
    out = [dict(key=key, rows=grp, **_sum_jh(grp)) for key, grp in groups.items()]
    out.sort(key=lambda g: -g["total"])
    return out


def _groupe_activite_totals(rows):
    """Port de groupeActiviteTotals (site/js/app.js) : somme JH par groupe
    d'activite (deja calcule par ligne - groupeActivite), dans l'ordre fixe
    GROUPES_ACTIVITE + 'Non classé' - jamais un ordre par volume."""
    order = [nom for nom, _ in GROUPES_ACTIVITE] + ["Non classé"]
    totals = {}
    for r in rows:
        groupe = r["groupeActivite"] or "Non classé"
        totals[groupe] = totals.get(groupe, 0.0) + r["jhInterne"] + r["jhAt"]
    return [{"groupe": g, "total": round(totals.get(g, 0.0), 2)} for g in order]


def _groupe_activite_totals_with_month(rows, months):
    """Port de groupeActiviteTotalsByMonth (site/js/app.js) : variante de
    _groupe_activite_totals avec ventilation mensuelle, necessaire au filtre
    "Periode" de l'export individuel (voir CLAUDE.md "Export individuel") -
    seulement des sommes JH par mois, jamais un champ nom."""
    order = [nom for nom, _ in GROUPES_ACTIVITE] + ["Non classé"]
    rows_by_groupe = {}
    for r in rows:
        groupe = r["groupeActivite"] or "Non classé"
        rows_by_groupe.setdefault(groupe, []).append(r)
    out = []
    for groupe in order:
        sub = rows_by_groupe.get(groupe, [])
        by_month = [{"mois": m, "total": _sum_jh([r for r in sub if r["mois"] == m])["total"]} for m in months]
        total = round(sum(m["total"] for m in by_month), 2)
        if total > 0:
            out.append({"groupe": groupe, "total": total, "byMonth": by_month})
    return out


def build_pole_by_collaborator(records):
    """Port de poleByCollaborator (site/js/app.js) : pole OGUR 'actuel' d'un
    collaborateur = celui de sa ligne la plus recente (mois le plus eleve)."""
    latest_mois = {}
    pole = {}
    for r in records:
        if not r["poleOgur"]:
            continue
        nom = r["nom"]
        if nom not in latest_mois or r["mois"] > latest_mois[nom]:
            latest_mois[nom] = r["mois"]
            pole[nom] = r["poleOgur"]
    return pole


def build_individual_export_payload(nom, records, months, parents_sorted, pole_by_collaborator, source_file_name):
    """Port EXACT de buildIndividualExportPayload (site/js/app.js) - meme
    structure titulaire/pole/departement, memes champs, memes exclusions
    (le pole OGUR n'expose QUE des agregats, aucune ligne brute d'un autre
    collaborateur, meme non affichee - filtrage a la SOURCE). Ne recalcule
    AUCUNE regle de classification : groupeActivite/classification/socle/
    type sont deja corrects sur chaque `r` (calcules une fois par
    load_rows()) - uniquement une selection/somme de lignes deja correctes."""
    titulaire_rows_raw = [r for r in records if r["nom"] == nom]
    # Nature du collaborateur (interne/prestataire) - meme regle que
    # estPrestataire deja calculee par ligne (is_prestataire_row, mot
    # "prestataire" dans le nom), jamais recalculee ici : toutes les lignes
    # d'un meme nom partagent la meme valeur. Utilisee par
    # individual-export-renderer.js pour n'afficher que le KPI JH interne OU
    # JH AT pertinent (voir CLAUDE.md, "Export individuel").
    est_prestataire = bool(titulaire_rows_raw) and bool(titulaire_rows_raw[0]["estPrestataire"])
    pole = pole_by_collaborator.get(nom)
    if not pole:
        raise ValueError("pôle OGUR introuvable pour ce collaborateur")
    pole_rows_raw = [r for r in records if pole_by_collaborator.get(r["nom"]) == pole]

    titulaire_rows = [
        {
            "mois": r["mois"], "parent": r["parent"], "activite": r["activite"],
            "objetCout": r["objetCout"], "jhInterne": r["jhInterne"], "jhAt": r["jhAt"],
            "type": r["type"], "classification": r["classification"], "socle": r["socle"],
        }
        for r in titulaire_rows_raw
    ]

    nb_collaborateurs_pole = len({r["nom"] for r in pole_rows_raw})
    pole_totals = _sum_jh(pole_rows_raw)
    # byMonth par Parent/groupe - permet au filtre "Periode" de l'export
    # individuel de recalculer ces repartitions sur un sous-ensemble de mois
    # (voir CLAUDE.md "Export individuel") sans reembarquer de lignes brutes.
    pole_by_parent_agg = [
        {
            "parent": g["key"], "interne": g["interne"], "at": g["at"], "total": g["total"],
            "byMonth": [{"mois": m, **_sum_jh([r for r in g["rows"] if r["mois"] == m])} for m in months],
        }
        for g in _group_sum_by_parent(pole_rows_raw, parents_sorted) if g["total"] > 0
    ]
    pole_by_groupe_agg = _groupe_activite_totals_with_month(pole_rows_raw, months)
    pole_by_month_agg = [
        {"mois": m, **_sum_jh([r for r in pole_rows_raw if r["mois"] == m])}
        for m in months
    ]

    # "Détail par regroupement et activité / projet" du pole - AGREGE a la
    # source (chaque objet ne porte que des sommes, jamais un champ
    # identifiant une ligne individuelle) - s'arrete au niveau activite/
    # projet, jamais de niveau collaborateur.
    pole_by_parent_activite_agg = []
    for g in _group_sum_by_parent(pole_rows_raw, parents_sorted):
        if g["total"] <= 0:
            continue
        activites = []
        for a in _group_sum_by_activite(g["rows"]):
            rep = a["rows"][0]
            month_totals = [
                {"mois": m, **_sum_jh([r for r in a["rows"] if r["mois"] == m])}
                for m in months
            ]
            activites.append({
                "activite": a["key"], "objetCout": rep["objetCout"], "type": rep["type"],
                "classification": rep["classification"], "socle": rep["socle"],
                "interne": a["interne"], "at": a["at"], "total": a["total"], "byMonth": month_totals,
            })
        pole_by_parent_activite_agg.append({
            "parent": g["key"], "interne": g["interne"], "at": g["at"], "total": g["total"],
            "activites": activites,
        })

    # "Notre département" - agregats departement entier, jamais restreints au
    # pole du titulaire : memes fonctions d'agregation que la version
    # publique du site (byParent/groupeActiviteTotals sur toutes les lignes),
    # non nominatif par construction. Pas de bloc OBC (hors perimetre de cet
    # export, voir CLAUDE.md).
    dept_totals = _sum_jh(records)
    nb_collaborateurs_dept = len({r["nom"] for r in records if not r["estPrestataire"]})
    dept_by_parent_agg = [
        {
            "parent": g["key"], "interne": g["interne"], "at": g["at"], "total": g["total"],
            "byMonth": [{"mois": m, **_sum_jh([r for r in g["rows"] if r["mois"] == m])} for m in months],
        }
        for g in _group_sum_by_parent(records, parents_sorted) if g["total"] > 0
    ]
    dept_by_groupe_agg = _groupe_activite_totals_with_month(records, months)
    dept_by_month_agg = [
        {"mois": m, **_sum_jh([r for r in records if r["mois"] == m])}
        for m in months
    ]

    # Ordre stable des regroupements transverses (labels de Parent, PAS des
    # noms de personnes) - deja alphabetique (`parents_sorted`), filtrer les
    # CDV en place preserve cet ordre : identique a
    # KPI_DATA.parents.filter(!isCDVParent).sort(compareCdvOrder) cote JS,
    # necessaire pour que le renderer reproduise les memes couleurs que le
    # site (transverseGroupColor).
    transverse_parents_order = [p for p in parents_sorted if not CDV_PARENT_RE.match(p)]

    return {
        "meta": {
            "titulaireNom": nom,
            "estPrestataire": est_prestataire,
            "pole": pole,
            "generatedAt": datetime.datetime.now().isoformat(timespec="seconds"),
            "sourceFile": source_file_name,
            "months": months,
            "transverseParentsOrder": transverse_parents_order,
        },
        "titulaire": {"rows": titulaire_rows},
        "pole": {
            "nbCollaborateurs": nb_collaborateurs_pole,
            "totals": pole_totals,
            "byParent": pole_by_parent_agg,
            "byGroupeActivite": pole_by_groupe_agg,
            "byMonth": pole_by_month_agg,
            "byParentActivite": pole_by_parent_activite_agg,
        },
        "departement": {
            "nbCollaborateurs": nb_collaborateurs_dept,
            "totals": dept_totals,
            "byParent": dept_by_parent_agg,
            "byGroupeActivite": dept_by_groupe_agg,
            "byMonth": dept_by_month_agg,
        },
    }


def render_individual_export_html(nom, payload, template_text, css_text, chartjs_text, datalabels_text, renderer_text):
    """Port EXACT de buildIndividualExportHtml (site/js/app.js) - meme
    gabarit (`template_text`, lu directement depuis
    individual-export-template.html, AUCUN texte de gabarit duplique a la
    main), memes marqueurs de substitution. `str.replace` en Python est
    TOUJOURS une substitution litterale (contrairement a String.replace en
    JS, qui interprete specialement "$&"/"$1"/... dans le remplacement -
    d'ou le split/join cote app.js) : aucune precaution supplementaire n'est
    necessaire ici."""
    data_json = safe_script_embed(json.dumps(payload, ensure_ascii=False))
    html_text = template_text
    html_text = html_text.replace("__INDIV_TITULAIRE__", html_escape(nom))
    html_text = html_text.replace("__INDIV_CSS__", safe_script_embed(css_text))
    html_text = html_text.replace("__INDIV_CHARTJS__", safe_script_embed(chartjs_text))
    html_text = html_text.replace("__INDIV_DATALABELS__", safe_script_embed(datalabels_text))
    html_text = html_text.replace("__INDIV_DATA_JSON__", data_json)
    html_text = html_text.replace("__INDIV_RENDERER__", safe_script_embed(renderer_text))
    return html_text


def scan_html_for_other_names(html_text, titulaire_nom, reference_names):
    """Port de scanHtmlForOtherNames (site/js/app.js) - reutilise
    DIRECTEMENT _fold_text, la meme fonction que le scan anti-fuite du
    payload public (scan_public_payload_for_names) : sous-chaine EXACTE ET
    sous-chaine repliee (insensible casse/accents), un nom detecte par l'une
    ou l'autre compte comme une fuite."""
    folded = _fold_text(html_text)
    detections = []
    for name in reference_names:
        if name == titulaire_nom:
            continue
        if name in html_text or _fold_text(name) in folded:
            detections.append(name)
    return detections


def generate_individual_exports(records, months, parents_sorted, source_file_name, reference_names):
    """Genere, dans INDIVIDUAL_EXPORT_DIR, un fichier HTML autonome par
    collaborateur ayant de l'activite (meme critere que
    individualExportCollaborators cote JS : tout nom distinct parmi les
    lignes, hors prestataires - leur "nom" est un code de mission, pas une
    identite au sens de cette fonctionnalite). Le dossier est ENTIEREMENT
    gere par ce script (comme site/data_nominatif.js) : vide puis recree a
    chaque passage, pour ne jamais accumuler un fichier d'un collaborateur
    parti. Un echec individuel (fuite detectee, pole introuvable) est
    signale et n'empeche PAS les autres fichiers d'etre generes - meme
    principe que "Générer pour tous (.zip)" cote site."""
    missing = [str(p) for p in (INDIVIDUAL_EXPORT_TEMPLATE_FILE, INDIVIDUAL_EXPORT_CSS_FILE,
                                 INDIVIDUAL_EXPORT_CHARTJS_FILE, INDIVIDUAL_EXPORT_DATALABELS_FILE,
                                 INDIVIDUAL_EXPORT_RENDERER_FILE) if not p.exists()]
    if missing:
        print("ECHEC : fichier(s) source introuvable(s) pour l'export individuel automatique :",
              file=sys.stderr)
        for m in missing:
            print(f"  - {m}", file=sys.stderr)
        sys.exit(1)

    template_text = INDIVIDUAL_EXPORT_TEMPLATE_FILE.read_text(encoding="utf-8")
    css_text = INDIVIDUAL_EXPORT_CSS_FILE.read_text(encoding="utf-8")
    chartjs_text = INDIVIDUAL_EXPORT_CHARTJS_FILE.read_text(encoding="utf-8")
    datalabels_text = INDIVIDUAL_EXPORT_DATALABELS_FILE.read_text(encoding="utf-8")
    renderer_text = INDIVIDUAL_EXPORT_RENDERER_FILE.read_text(encoding="utf-8")

    pole_by_collaborator = build_pole_by_collaborator(records)
    noms = sorted({r["nom"] for r in records if not r["estPrestataire"]}, key=str.casefold)
    periode_label = individual_export_periode_label(months)

    if INDIVIDUAL_EXPORT_DIR.exists():
        shutil.rmtree(INDIVIDUAL_EXPORT_DIR)
    INDIVIDUAL_EXPORT_DIR.mkdir(parents=True)

    n_ok = 0
    echecs = []
    for nom in noms:
        try:
            payload = build_individual_export_payload(
                nom, records, months, parents_sorted, pole_by_collaborator, source_file_name)
            html_text = render_individual_export_html(
                nom, payload, template_text, css_text, chartjs_text, datalabels_text, renderer_text)
            detections = scan_html_for_other_names(html_text, nom, reference_names)
            if detections:
                raise ValueError(f"{len(detections)} nom(s) détecté(s) : {', '.join(detections)}")
            filename = individual_export_filename(nom, periode_label)
            (INDIVIDUAL_EXPORT_DIR / filename).write_text(html_text, encoding="utf-8")
            n_ok += 1
        except Exception as e:
            echecs.append((nom, str(e)))

    print(f"OK: {n_ok} fichier(s) individuel(s) genere(s) dans '{INDIVIDUAL_EXPORT_DIR.relative_to(ROOT)}/' "
          f"({len(noms)} collaborateur(s) eligible(s), hors prestataires).")
    if echecs:
        print(f"ATTENTION : {len(echecs)} echec(s) individuel(s) (fichier(s) NON genere(s)) :", file=sys.stderr)
        for nom, msg in echecs:
            print(f"  - {nom} : {msg}", file=sys.stderr)
    else:
        print("OK: aucune fuite de nom detectee sur l'ensemble des fichiers individuels generes.")


def main():
    # SOURCE_FILE/PLANIF_SOURCE_FILE/OBC_SOURCE_FILE sont deja garantis exister
    # a ce stade (select_latest_xlsx s'arrete avec un message explicite au
    # chargement du module si le dossier est introuvable/vide) - aucune
    # verification d'existence supplementaire n'est necessaire ici.
    records, raw_row_count, bascule_counts, excluded_generic, excluded_incomplete, valid_total_interne, valid_total_at, column_stats = load_rows()

    # Calcules UNE SEULE FOIS, partages tels quels entre les deux payloads :
    # aucun des deux (projectLines, budget, sansSaisiePlanif) ne contient de
    # donnee nominative par construction (verifie ci-dessous par le scan
    # anti-fuite, qui porte sur l'INTEGRALITE du payload public, budget/
    # projectLines/sansSaisiePlanif inclus - pas seulement les lignes brutes).
    months = sorted({r["mois"] for r in records})
    project_lines = build_project_lines(records, months)
    budget_objets, budget_notes, budget_reported_total = load_budget()
    lignes_sans_saisie_planif, non_convertibles_planif = load_planif_sans_saisie()
    sans_saisie_planif_payload = {
        "sourceFile": PLANIF_SOURCE_FILE.name,
        "count": len(lignes_sans_saisie_planif),
        "lignes": lignes_sans_saisie_planif,
    }
    budget_payload = {"sourceFile": OBC_SOURCE_FILE.name, "objets": budget_objets, "notes": budget_notes}

    # ---- Payload NOMINATIF (comportement inchange) ----
    payload_nom, total_interne, total_at = build_payload(records, "nominatif")
    payload_nom["budget"] = budget_payload
    payload_nom["projectLines"] = project_lines
    payload_nom["sansSaisiePlanif"] = sans_saisie_planif_payload

    verify(payload_nom, records, raw_row_count, total_interne, total_at, budget_reported_total, bascule_counts,
           excluded_generic, excluded_incomplete, valid_total_interne, valid_total_at, column_stats)

    print(f"OK: {len(lignes_sans_saisie_planif)} ligne(s) 'Sans aucune saisie' (fichier planif "
          f"{PLANIF_SOURCE_FILE.name}, charge finale = 0 sur les lignes feuille du WBS).")
    if non_convertibles_planif:
        print(f"ATTENTION : {len(non_convertibles_planif)} ligne(s) planif avec 'Charge finale' non "
              f"convertible (ni nombre, ni texte '0,00j' parsable) - ECARTEES du compte 'Sans aucune "
              f"saisie', a verifier manuellement :", file=sys.stderr)
        for nc in non_convertibles_planif[:10]:
            print(f"  - WBS {nc['wbs']} ({nc['libelle']!r}) : valeur brute = {nc['valeurBrute']}", file=sys.stderr)

    OUTPUT_FILE_NOMINATIF.parent.mkdir(parents=True, exist_ok=True)
    json_text_nom = json.dumps(payload_nom, ensure_ascii=False, indent=None, separators=(",", ":"))
    js_text_nom = f"// Fichier genere automatiquement par scripts/export_data.py - ne pas editer a la main.\nconst KPI_DATA = {json_text_nom};\n"
    OUTPUT_FILE_NOMINATIF.write_text(js_text_nom, encoding="utf-8")
    print(f"Ecrit: {OUTPUT_FILE_NOMINATIF} ({OUTPUT_FILE_NOMINATIF.stat().st_size / 1024:.0f} Ko)")

    if OLD_OUTPUT_FILE.exists():
        OLD_OUTPUT_FILE.unlink()
        print(f"OK: ancien fichier perime {OLD_OUTPUT_FILE} supprime (remplace par "
              f"{OUTPUT_FILE_NOMINATIF.name}/{OUTPUT_FILE_PUBLIC.name}).")

    # ---- Export individuel automatique (Export_individuel/) ----
    # Reference des noms deja calculee ici (reutilisee plus bas pour le scan
    # anti-fuite du payload public - un seul calcul, jamais deux listes de
    # reference divergentes).
    reference_names = build_reference_names(records)
    generate_individual_exports(records, months, payload_nom["parents"], SOURCE_FILE.name, reference_names)

    # ---- Payload PUBLIC (agrege, sans aucune donnee nominative) ----
    payload_pub, total_interne_pub, total_at_pub = build_payload(records, "public")
    payload_pub["budget"] = budget_payload
    payload_pub["projectLines"] = project_lines
    payload_pub["sansSaisiePlanif"] = sans_saisie_planif_payload

    # Coherence minimale : memes lignes source (records) que le nominatif, la
    # seule difference est l'absence des colonnes nominatives - les totaux
    # JH et le nombre de lignes doivent donc rester rigoureusement identiques.
    if len(payload_pub["rows"]) != len(payload_nom["rows"]):
        print(f"ECHEC : nombre de lignes different entre nominatif ({len(payload_nom['rows'])}) et "
              f"public ({len(payload_pub['rows'])}) - version publique NON generee.", file=sys.stderr)
        sys.exit(1)
    if total_interne_pub != total_interne or total_at_pub != total_at:
        print(f"ECHEC : totaux JH differents entre nominatif ({total_interne}/{total_at}) et "
              f"public ({total_interne_pub}/{total_at_pub}) - version publique NON generee.", file=sys.stderr)
        sys.exit(1)

    # ---- Controle anti-fuite (imperatif) : la version publique n'est ECRITE
    # sur disque QUE si aucun nom de reference n'est detecte dans son texte.
    # `reference_names` deja calculee plus haut (export individuel). ----
    json_text_pub = json.dumps(payload_pub, ensure_ascii=False, indent=None, separators=(",", ":"))
    detections = scan_public_payload_for_names(json_text_pub, reference_names)
    if detections:
        print(f"ECHEC : {len(detections)} nom(s) detecte(s) dans le payload public - "
              f"AUCUNE version publique n'a ete ecrite sur disque :", file=sys.stderr)
        for name in detections:
            print(f"  - {name!r} : {snippet_around(json_text_pub, name)}", file=sys.stderr)
        print("Corrige la fuite (colonne oubliee, libelle contenant ce nom...) avant de relancer l'export.",
              file=sys.stderr)
        sys.exit(1)

    js_text_pub = f"// Fichier genere automatiquement par scripts/export_data.py - ne pas editer a la main.\nconst KPI_DATA = {json_text_pub};\n"
    OUTPUT_FILE_PUBLIC.write_text(js_text_pub, encoding="utf-8")
    print(f"Ecrit: {OUTPUT_FILE_PUBLIC} ({OUTPUT_FILE_PUBLIC.stat().st_size / 1024:.0f} Ko)")
    print(f"OK: version publique - {len(payload_pub['rows'])} ligne(s), {len(payload_pub['projectLines'])} "
          f"ligne(s) projet, {len(reference_names)} nom(s) verifie(s), aucun nom detecte dans "
          f"{OUTPUT_FILE_PUBLIC.name}.")


if __name__ == "__main__":
    main()
