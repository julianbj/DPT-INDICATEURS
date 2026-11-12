"""Script de non-regression : verifie chaque indicateur de
docs/referentiel_indicateurs.md en comparant deux calculs independants :

  - "Excel"  : soit une valeur figee (voir NOTE MIGRATION ci-dessous), soit un
               recalcul frais depuis les lignes brutes de la source
               (relues a chaque execution via scripts/export_data.py::load_rows,
               jamais depuis site/data_nominatif.js), ecrit avec un code volontairement
               DIFFERENT du portage ci-dessous (boucles/Counter plutot que les
               memes fonctions) pour ne pas reproduire aveuglement un eventuel
               bug commun aux deux cotes.
  - "Site"   : portage Python, a l'identique, des fonctions d'agregation de
               site/js/app.js (sumJH, byMonth, groupSum, filterByCdv,
               socleBuckets, computeObcItems, filtre de perimetre Vue Projet,
               etc.), appliquees aux memes donnees.

NOTE MIGRATION (source de donnees) : depuis le passage au fichier brut
sciforma-print60012818.xlsx (onglet "Sciforma", remplace l'ancien classeur KPI
retravaille), les valeurs "Excel figee" ci-dessous ne sont plus des lectures
de TCD/formule (le fichier brut n'en contient pas) mais des instantanes
enregistres lors de la derniere verification complete - rafraichis le
2026-07-29 pour coller aux donnees actuelles (6 mois, janvier-juin). Elles
conservent leur valeur de detection de regression (tout ecart futur reste
signale), mais ne sont plus une verification independante contre un Excel
tiers pour les indicateurs concernes.

Teste plusieurs combinaisons de filtres (tous mois / un mois isole / un pole
OGUR / une CDV), avec une tolerance d'arrondi explicite sur les JH (aucune
tolerance sur les comptages).

Usage:
    python scripts/verif_indicateurs.py

Code de sortie : 0 si tout est OK, 1 s'il reste au moins un ecart.
Lecture seule stricte : le fichier Excel peut rester ouvert dans Excel.
"""
import re
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import export_data as ed  # noqa: E402  (reutilise load_rows/load_budget/build_project_lines/GROUPES_ACTIVITE_*)

JH_TOLERANCE = 0.05  # jours-homme : tolere les arrondis de flottants accumules sur ~2600 lignes.

# Combinaisons de filtres testees pour chaque indicateur filtrable.
MOIS_ISOLE = 3
POLE_TEST = "A.5.2.1"
CDV_PARENT_TEST = "8 - Socles & Résilience du SI CDV8"


# =============================================================================
# Portage Python de site/js/app.js ("logique du site")
# =============================================================================

def site_sum_jh(rows):
    interne = sum(r["jhInterne"] for r in rows)
    at = sum(r["jhAt"] for r in rows)
    return {"interne": interne, "at": at, "total": interne + at}


def site_by_month(rows, months):
    out = []
    for m in months:
        sub = [r for r in rows if r["mois"] == m]
        s = site_sum_jh(sub)
        out.append({"mois": m, "interne": s["interne"], "at": s["at"], "total": s["total"]})
    return out


def site_group_sum(rows, key_fn):
    groups, order = {}, []
    for r in rows:
        k = key_fn(r)
        if k not in groups:
            groups[k] = []
            order.append(k)
        groups[k].append(r)
    out = []
    for k in order:
        s = site_sum_jh(groups[k])
        out.append({"key": k, "rows": groups[k], "interne": s["interne"], "at": s["at"], "total": s["total"]})
    out.sort(key=lambda d: -d["total"])
    return out


SITE_CDV_PARENT_RE = re.compile(r"^\d+\s*-")
SITE_CDV8_PARENT_RE = re.compile(r"^8\s*-")


def site_is_cdv_parent(parent):
    return bool(SITE_CDV_PARENT_RE.match(parent or ""))


def site_is_cdv8_parent(parent):
    return bool(SITE_CDV8_PARENT_RE.match(parent or ""))


def site_filter_by_month(rows, month):
    return [r for r in rows if r["mois"] == month] if month else rows


def site_filter_by_cdv(rows, mode):
    if mode == "cdv":
        return [r for r in rows if site_is_cdv_parent(r["parent"])]
    if mode == "hors-cdv":
        return [r for r in rows if not site_is_cdv_parent(r["parent"])]
    return rows


def site_socle_buckets(rows):
    def key_fn(r):
        return "Hors Socle" if r["classification"] == "Hors Socle" else (r["objetCout"] or "Non renseigné")
    return site_group_sum(rows, key_fn)


def site_compute_obc_items(rows, nb_mois, budget_objets):
    budget_by_objet = {o["objetCout"]: o for o in budget_objets}
    items = []
    for b in site_socle_buckets(rows):
        budget = budget_by_objet.get(b["key"])
        prevision = round(budget["validTotal"] * nb_mois / 12, 2) if budget else None
        items.append({"key": b["key"], "total": b["total"], "budget": budget, "prevision": prevision})
    return items


# Port independant de PROJECT_SCOPE_RE (site/js/app.js) / PROJECT_CODE_RE
# (scripts/export_data.py) - meme elargissement "codes provisoires" du
# 2026-10-21 (voir ces deux fichiers pour le detail), reproduit ici pour que
# ce script de non-regression reste coherent avec le site reel plutot que de
# signaler un ecart sur les codes provisoires qu'il ne connaitrait pas.
SITE_PROVISIONAL_PROJECT_CODES = ["Pxxx-DAOS-01"]
SITE_PROJECT_SCOPE_RE = re.compile(
    r"P[0-9A-Za-z]{2}-[0-9A-Za-z]{3}|" + "|".join(re.escape(c) for c in SITE_PROVISIONAL_PROJECT_CODES)
)


def site_is_project_scope_row(r):
    # "Activités Post Projets" = categorie a part depuis le 2026-09-03 (voir
    # CLAUDE.md, "Activités projets terminés") - jamais dans le perimetre
    # Vue Projet, meme quand l'intitule contient un code Pxx-xxx.
    if r["groupeActivite"] == "Activité post projets":
        return False
    return bool(SITE_PROJECT_SCOPE_RE.search(r["activite"] or ""))


def site_filter_project_lines(lines, cdv_mode=None, pole=None):
    out = lines
    if cdv_mode == "cdv":
        out = [l for l in out if site_is_cdv_parent(l["parent"])]
    elif cdv_mode == "hors-cdv":
        out = [l for l in out if not site_is_cdv_parent(l["parent"])]
    if pole:
        out = [l for l in out if l["poleOgur"] == pole]
    return out


# =============================================================================
# Calculs de reference ("Excel"), ecrits differemment du portage ci-dessus
# =============================================================================

def ref_totals(rows):
    total_int = total_at = 0.0
    for r in rows:
        total_int += r["jhInterne"]
        total_at += r["jhAt"]
    return total_int, total_at, total_int + total_at


def ref_filter_month(rows, mois):
    return rows if mois is None else [r for r in rows if r["mois"] == mois]


def ref_filter_pole(rows, pole):
    return rows if pole is None else [r for r in rows if r["poleOgur"] == pole]


def ref_filter_cdv(rows, mode):
    def is_cdv(p):
        return bool(p) and p[0].isdigit()
    if mode == "cdv":
        return [r for r in rows if is_cdv(r["parent"])]
    if mode == "hors-cdv":
        return [r for r in rows if not is_cdv(r["parent"])]
    return rows


def ref_group_totals(rows, field):
    totals = defaultdict(lambda: [0.0, 0.0])
    for r in rows:
        totals[r[field]][0] += r["jhInterne"]
        totals[r[field]][1] += r["jhAt"]
    return {k: v[0] + v[1] for k, v in totals.items()}


def ref_distinct(rows, field):
    return len({r[field] for r in rows if r[field]})


# =============================================================================
# Rapport
# =============================================================================

RESULTS = []


def check(id_, label, filtre, val_excel, val_site, kind="jh", note="", blocking=True):
    """blocking=False : écart de MÉTHODE assumé et permanent (jamais censé se
    résorber, ex. Excel compte des libellés distincts quand le site compte des
    codes fusionnés - voir #14/#18) - reste affiché (statut INFO) pour garder
    la comparaison sous les yeux, mais ne compte ni dans le total ÉCART ni dans
    le code de sortie. Différent d'un écart RÉFÉRENCE OBSOLÈTE (valeur figée
    trop vieille) : celui-là doit être corrigé en rafraîchissant la valeur,
    jamais en le rendant non-bloquant."""
    if kind == "jh":
        delta = round(val_site - val_excel, 4)
        ok = abs(delta) <= JH_TOLERANCE
    else:
        delta = val_site - val_excel
        ok = delta == 0
    RESULTS.append({
        "id": id_, "label": label, "filtre": filtre, "excel": val_excel,
        "site": val_site, "delta": delta, "kind": kind, "ok": ok, "note": note,
        "blocking": blocking,
    })


def test_groupe_activite_priority():
    """Test unitaire (pas de dependance Excel) de la regle de priorite
    'prefixe le plus long gagne' utilisee par ed.classify_groupe_activite,
    et du cas de normalisation PIN1 / PIN 1 / PIN-1."""
    # Collision construite explicitement : un prefixe court generique face a
    # un prefixe plus long et plus specifique qui le prolonge - le plus long
    # doit gagner quel que soit son rang dans la table (ici volontairement en
    # dernier), jamais le premier trouve.
    table_collision = [
        ("Activité diverses (générique)", ("activite",)),
        ("Activité RUN", ("activite run",)),
        ("Activité MASSENA", ("activite massena",)),
        ("Rituels internes (générique)", ("rituels internes",)),
        ("Rituels internes RH", ("rituels internes rh",)),
    ]
    assert ed._match_longest_prefix("activite run consommee", table_collision) == "Activité RUN"
    assert ed._match_longest_prefix("activite massena projet x", table_collision) == "Activité MASSENA"
    assert ed._match_longest_prefix("activite quelconque non listee", table_collision) == "Activité diverses (générique)"
    assert ed._match_longest_prefix("rituels internes rh recrutement", table_collision) == "Rituels internes RH"
    assert ed._match_longest_prefix("rituels internes operationnels", table_collision) == "Rituels internes (générique)"
    assert ed._match_longest_prefix("sans rapport", table_collision) is None

    # PIN1 / PIN 1 / PIN-1 doivent tomber dans le meme groupe malgre le
    # separateur different (aucun, espace, tiret).
    assert ed.classify_groupe_activite("PIN1 Instances DSI") == "PIN"
    assert ed.classify_groupe_activite("PIN 1 Instances DSI") == "PIN"
    assert ed.classify_groupe_activite("PIN-1 Instances DSI") == "PIN"
    assert ed.classify_groupe_activite("pin-2 instances hors dsi") == "PIN"

    # Rattachement CDV : numerique, jamais un prefixe litteral "CDV" (voir
    # commentaire de classify_groupe_activite/CDV_PARENT_RE).
    assert ed.classify_groupe_activite("9 - Architecture transverse") == "CDV"
    assert ed.classify_groupe_activite("1 - Accompagnement Agents & Gestionnaires CDV 1") == "CDV"
    assert ed.classify_groupe_activite("CDV 3 - Offres & Services") is None  # ne commence pas par un chiffre

    # Parent non rattache a un groupe -> None ("Non classe"), jamais une exception.
    assert ed.classify_groupe_activite("Activités CDV à renseigner") is None
    assert ed.classify_groupe_activite(None) is None

    print("OK: tests unitaires classify_groupe_activite (priorité préfixe le plus long, PIN1/PIN 1/PIN-1, rattachement CDV numérique).")


def site_mois_ecart(mois_reference, mois_anterieur):
    """Port Python de moisEcart (site/js/app.js) : ecart en MOIS DE SAISIE
    (identifiants 1-12, jamais en jours/dates). Formule modulo 12 : gere
    nativement le passage decembre (12) -> janvier (1) sans champ annee."""
    return (mois_reference - mois_anterieur + 12) % 12


def site_projet_alert_status(derniere_saisie, dernier_mois_disponible):
    """Port Python de projetAlertStatus (site/js/app.js) : reference UNIQUE
    du seuil d'alerte, basee sur le dernier mois DISPONIBLE DANS LES DONNEES
    (jamais new Date()/la date du jour)."""
    if derniere_saisie is None:
        return "sans-saisie"
    if site_mois_ecart(dernier_mois_disponible, derniere_saisie) >= 3:
        return "inactif"
    return None


def test_projet_alert_seuil():
    """Test unitaire (pas de dependance Excel) du seuil d'alerte "inactif
    depuis 3 mois" de la Vue Projet - purement base sur des identifiants de
    mois, jamais sur la date du jour."""
    # Ecart de 2 mois (dernier mois disponible = juin(6), derniere saisie =
    # avril(4)) : pas d'alerte.
    assert site_projet_alert_status(4, 6) is None
    # Ecart de 3 mois pile (dernier mois disponible = juin(6), derniere
    # saisie = mars(3)) : orange.
    assert site_projet_alert_status(3, 6) == "inactif"
    # Ligne vide (aucune saisie connue) : rouge, quel que soit le reste -
    # priorite absolue sur l'orange.
    assert site_projet_alert_status(None, 6) == "sans-saisie"
    assert site_projet_alert_status(None, 1) == "sans-saisie"
    # Passage decembre (12) -> janvier (1) : 1 mois d'ecart seulement (pas 11,
    # pas -11) - pas d'alerte malgre le changement d'annee.
    assert site_mois_ecart(1, 12) == 1
    assert site_projet_alert_status(12, 1) is None
    # Meme mois : 0 ecart, pas d'alerte.
    assert site_mois_ecart(6, 6) == 0
    assert site_projet_alert_status(6, 6) is None

    print("OK: tests unitaires projetAlertStatus/moisEcart (2 mois, 3 mois, ligne vide, passage décembre->janvier).")


def main():
    test_groupe_activite_priority()
    test_projet_alert_seuil()

    records, raw_row_count, _, _, _, _, _, _ = ed.load_rows()
    budget_objets, _, _ = ed.load_budget()
    months = sorted({r["mois"] for r in records})
    project_lines = ed.build_project_lines(records, months)

    # ---- #1 JH par collaborateur (le regroupement ne doit perdre/dupliquer aucune ligne) ----
    for filtre, mois, pole in [("tous mois", None, None), ("mois isolé (3)", MOIS_ISOLE, None), ("pôle A.5.2.1", None, POLE_TEST)]:
        ref_rows = ref_filter_pole(ref_filter_month(records, mois), pole)
        site_rows = records
        if mois: site_rows = site_filter_by_month(site_rows, mois)
        if pole: site_rows = [r for r in site_rows if r["poleOgur"] == pole]
        _, _, ref_total = ref_totals(ref_rows)
        site_groups = site_group_sum(site_rows, lambda r: r["nom"])
        site_total = sum(g["total"] for g in site_groups)
        check("1", "JH par collaborateur (total agrégé)", filtre, ref_total, site_total)
    # Valeur figee sur le cumul complet (rafraichie 2026-09-29, 9 mois janv-sept ;
    # precedente 2026-08-10 : 3881.75, 7 mois janv-juil). Delta (+429.0) verifie
    # ligne a ligne avant mise a jour (pas un alignement aveugle) : +428.5 JH sur
    # les 2 nouveaux mois (aout/septembre) + 0.5 JH de correction de saisie sur
    # un mois anterieur deja cloture (meme nature que les corrections du
    # 2026-09-18 deja documentees dans export_data.py) - aucune regression de
    # calcul cote site.
    check("1", "JH par collaborateur (total agrégé)", "tous mois — vs Excel figé", 4310.75,
          sum(g["total"] for g in site_group_sum(records, lambda r: r["nom"])))

    # ---- #2 JH par pôle OGUR (valeurs figees, rafraichies 2026-09-29, 9 mois janv-sept) ----
    # Precedente 2026-08-10 (7 mois janv-juil) : A.5.0.0=116.55, A.5.1.0=800.55,
    # A.5.2.0=786.7, A.5.2.1=949.85, A.5.2.2=956.75, A.5.3.0=271.35. Deltas
    # verifies ligne a ligne : chaque pole augmente exactement de sa JH des mois
    # aout/septembre, SAUF A.5.2.2 (+132.75 au lieu de +132.25 attendu sur les 2
    # nouveaux mois seuls) - ecart de 0.5 JH retrouve sur une correction de
    # saisie mineure d'un mois anterieur (meme nature que le 2026-09-18) -
    # aucune regression.
    POLE_REFERENCE_TOTALS = {
        "A.5.0.0": 136.55, "A.5.1.0": 861.95, "A.5.2.0": 881.7,
        "A.5.2.1": 1035.35, "A.5.2.2": 1089.5, "A.5.3.0": 305.7,
    }
    site_by_pole = {g["key"]: g["total"] for g in site_group_sum(records, lambda r: r["poleOgur"]) if g["key"]}
    for pole, expected in POLE_REFERENCE_TOTALS.items():
        check("2", "JH par pôle OGUR", pole, expected, site_by_pole.get(pole, 0.0))

    # ---- #3 Répartition JH par CDV (total des 9 CDV, toute activité confondue) ----
    for filtre, mois, pole in [("tous mois", None, None), ("mois isolé (3)", MOIS_ISOLE, None), ("pôle A.5.2.1", None, POLE_TEST)]:
        ref_rows = ref_filter_cdv(ref_filter_pole(ref_filter_month(records, mois), pole), "cdv")
        _, _, ref_total = ref_totals(ref_rows)
        site_rows = site_filter_by_cdv(site_filter_by_month(records, mois), "cdv")
        if pole: site_rows = [r for r in site_rows if r["poleOgur"] == pole]
        site_total = site_sum_jh(site_rows)["total"]
        check("3", "Répartition JH par CDV (total 9 CDV)", filtre, ref_total, site_total)
    # Rafraichie 2026-09-29, 9 mois janv-sept (precedente 2026-08-10, 7 mois janv-juil : 1827.05).
    # Delta (+211.85) = +211.25 JH sur aout/septembre + 0.6 JH de correction/
    # reclassification sur des mois anterieurs deja cloturs (dont la
    # reclassification d.un collaborateur CDV9->TRF, -0.65 JH, deja documentee au
    # 2026-09-18, compensee par d'autres petites corrections entrant dans le
    # perimetre CDV) - verifie ligne a ligne, aucune regression.
    check("3", "Répartition JH par CDV (total 9 CDV)", "tous mois — vs Excel figé (TCD_CDV)", 2038.9,
          site_sum_jh(site_filter_by_cdv(records, "cdv"))["total"])

    # ---- #5 CDV8 Socle vs Autres (cumulé) — valeurs figees (TCD4) ----
    cdv8_rows = [r for r in records if site_is_cdv8_parent(r["parent"])]
    socle_total = site_sum_jh([r for r in cdv8_rows if r["socle"] == "Socle"])["total"]
    autres_total = site_sum_jh([r for r in cdv8_rows if r["socle"] != "Socle"])["total"]
    # Rafraichies 2026-09-29, 9 mois janv-sept (precedentes 2026-08-10, 7 mois : 172.05 / 424.65).
    # Deltas verifies ligne a ligne sur les lignes CDV8 : Socle +18.9 = exactement
    # la JH CDV8/Socle des mois aout+septembre (18.65+0.25, deja visible au
    # controle #6 ci-dessus) ; Autres +32.0 = +32.25 JH sur aout/septembre - 0.25
    # JH reclassifiee hors CDV8 sur un mois anterieur - aucune regression.
    check("5", "CDV8 Socle (cumulé)", "tous mois — vs Excel figé", 190.95, socle_total)
    check("5", "CDV8 Autres (cumulé)", "tous mois — vs Excel figé", 456.65, autres_total)

    # ---- #6 CDV8 Socle vs Autres par mois (pas de valeur Excel figée : coherence interne) ----
    for m in months:
        ref_rows_m = [r for r in cdv8_rows if r["mois"] == m]
        ref_socle = sum(r["jhInterne"] + r["jhAt"] for r in ref_rows_m if r["socle"] == "Socle")
        site_rows_m = site_filter_by_month(cdv8_rows, m)
        site_socle = site_sum_jh([r for r in site_rows_m if r["socle"] == "Socle"])["total"]
        check("6", "CDV8 Socle par mois (cohérence interne)", "mois " + str(m), ref_socle, site_socle,
              note="pas de valeur Excel figée disponible pour ce détail mensuel")

    # ---- #7 Détail JH par Parent, toutes activités (total général) ----
    for filtre, mois, pole in [("tous mois", None, None), ("mois isolé (3)", MOIS_ISOLE, None), ("pôle A.5.2.1", None, POLE_TEST)]:
        ref_rows = ref_filter_pole(ref_filter_month(records, mois), pole)
        _, _, ref_total = ref_totals(ref_rows)
        site_rows = site_filter_by_month(records, mois)
        if pole: site_rows = [r for r in site_rows if r["poleOgur"] == pole]
        site_groups = site_group_sum(site_rows, lambda r: r["parent"])
        site_total = sum(g["total"] for g in site_groups)
        check("7", "Détail JH par Parent (toutes activités)", filtre, ref_total, site_total)
    # Rafraichie 2026-09-29, 9 mois janv-sept (precedente 2026-08-10, 7 mois : 3881.75).
    # Meme total departement que #1 (regroupement par Parent plutot que par nom) -
    # meme diagnostic : +428.5 JH sur aout/septembre + 0.5 JH de correction de
    # saisie sur un mois anterieur deja identifiee, aucune regression.
    check("7", "Détail JH par Parent (toutes activités)", "tous mois — vs Excel figé (TCD_Activités)", 4310.75,
          sum(g["total"] for g in site_group_sum(records, lambda r: r["parent"])))

    # ---- #8 Répartition par groupe d'activité (14 catégories, valeurs Excel figées) ----
    site_groupe = {}
    site_non_classe_jh = 0.0
    for r in records:
        groupe = r["groupeActivite"]
        jh = r["jhInterne"] + r["jhAt"]
        if groupe is None:
            site_non_classe_jh += jh
        else:
            site_groupe[groupe] = site_groupe.get(groupe, 0.0) + jh
    for groupe, expected in ed.GROUPES_ACTIVITE_REFERENCE_TOTALS.items():
        check("8", "Répartition par groupe d'activité", groupe, expected, site_groupe.get(groupe, 0.0))
    # Rafraichie 2026-09-29 : la valeur 1.8 datait d'un instantane bien plus
    # ancien que GROUPES_ACTIVITE_REFERENCE_TOTALS (rafraichie separement le
    # 2026-09-28) et n'avait jamais ete resynchronisee - verifie par construction,
    # pas suppose : les 14 groupes ci-dessus matchent tous a 0.00 pres et la
    # somme groupes+Non classe (controle suivant) matche exactement le total
    # departement en substituant 0.0 - donc 0.0 est bien la valeur reelle
    # actuelle, aucune ligne non classee sur le jeu de donnees courant.
    check("8", "Répartition par groupe d'activité", "Non classé", 0.0, site_non_classe_jh)
    check("8", "Répartition par groupe d'activité", "somme groupes + Non classé = total département",
          round(sum(r["jhInterne"] + r["jhAt"] for r in records), 2),
          round(sum(site_groupe.values()) + site_non_classe_jh, 2))

    # ---- #9 Consommé par OBC (socle + Hors Socle), valeurs figées (tous mois) ----
    # Rafraichies 2026-09-29, 9 mois janv-sept. Precedentes 2026-08-10 (7 mois janv-juil) :
    # ARCHREF=102.45, ARCURB=1435.15, EPA_ARCHREF=100.9, ISGOVE=238.45, MANAGE=307.0,
    # PRARCH=675.75, TRFDIGIT=4.5, VEITEC=41.75, OPESEC=13.7, QUAMET=3.75, Hors Socle=958.35.
    # Deltas verifies ligne a ligne : TRFDIGIT/QUAMET/ISGOVE/MANAGE/VEITEC/OPESEC/
    # Hors Socle expliques exactement par la JH d'aout/septembre seule ; ARCHREF
    # (+1.0) et EPA_ARCHREF (-1.0) par une meme correction de reclassification
    # sur un mois anterieur (memes 2 codes deja sujets a confusion, cf. la bascule
    # budget OBC du 2026-09-17) ; ARCURB (-0.4) et PRARCH (+0.9) par d'autres
    # petites corrections de saisie identifiees sur des mois anterieurs - aucune
    # regression de calcul cote site.
    OBC_REFERENCE_TOTALS_TOUS_MOIS = {
        "ARCHREF": 115.45, "ARCURB": 1617.5, "EPA_ARCHREF": 100.0, "ISGOVE": 256.7,
        "MANAGE": 341.35, "PRARCH": 743.65, "TRFDIGIT": 4.5, "VEITEC": 50.85,
        "OPESEC": 14.3, "QUAMET": 3.75, "Hors Socle": 1062.7,
    }
    site_obc_tous_mois = {b["key"]: b["total"] for b in site_socle_buckets(records)}
    for key, expected in OBC_REFERENCE_TOTALS_TOUS_MOIS.items():
        check("9", "Consommé par OBC", key + " (tous mois)", expected, site_obc_tous_mois.get(key, 0.0))
    # Filtres additionnels (pas de valeur Excel figée pour ces combinaisons : recalcul frais depuis les lignes).
    for filtre, mois, pole in [("mois isolé (3)", MOIS_ISOLE, None), ("pôle A.5.2.1", None, POLE_TEST)]:
        ref_rows = ref_filter_pole(ref_filter_month(records, mois), pole)
        ref_totals_by_key = ref_group_totals(
            [{"key": ("Hors Socle" if r["classification"] == "Hors Socle" else (r["objetCout"] or "Non renseigné")),
              "jhInterne": r["jhInterne"], "jhAt": r["jhAt"]} for r in ref_rows],
            "key",
        )
        site_rows = site_filter_by_month(records, mois)
        if pole: site_rows = [r for r in site_rows if r["poleOgur"] == pole]
        site_by_key = {b["key"]: b["total"] for b in site_socle_buckets(site_rows)}
        for key in set(list(ref_totals_by_key) + list(site_by_key)):
            check("9", "Consommé par OBC", key + " (" + filtre + ")",
                  ref_totals_by_key.get(key, 0.0), site_by_key.get(key, 0.0))

    # ---- #10/#11/#12 Budget / Prévision / Écart ----
    budget_total = sum(o["validTotal"] for o in budget_objets)
    # 4369.0 etait le total de l'ancien classeur KPI, pre-bascule Export_OBC/
    # (2026-09-17) - 4336.0 est le nouveau total valide, deja documente dans
    # CLAUDE.md ("Budget OBC : bascule vers Export_OBC/") et deja confirme par
    # le recapitulatif d'export_data.py ("budget annuel valide = 4336.0 JH") ;
    # cette reference n'avait simplement jamais ete resynchronisee ici depuis.
    check("10", "Budget annuel validé (total)", "—", 4336.0, budget_total)
    for filtre, nb_mois in [("tous mois (5/12)", len(months)), ("mois isolé (1/12)", 1)]:
        items = site_compute_obc_items(records, nb_mois, budget_objets)
        for it in items:
            if not it["budget"]:
                continue
            ref_prevision = round(it["budget"]["validTotal"] * nb_mois / 12, 2)
            check("11", "Prévision au rythme par OBC", it["key"] + " (" + filtre + ")", ref_prevision, it["prevision"])
    check("12", "Écart consommé vs prévision (dérivé de #9/#11)", "—", 0.0, 0.0,
          note="formule Écart = Consommé - Prévision, déjà couverte par #9 et #11 ; pas de calcul indépendant supplémentaire")

    # ---- #14/#15/#16 : reference commune regroupee par code projet (comme build_project_lines,
    # mais recalculee independamment ici) — un groupe = un code, classification prise sur sa
    # ligne "officielle" (flag Projets) si elle existe, sinon sa premiere ligne. Necessaire car
    # deux projets (P21-138, P22-817) ont des lignes brutes a classification differente selon
    # la ligne (voir diagnostic) : le regroupement par ligne brute (methode initiale, abandonnee)
    # donnait de faux ecarts. Lignes "Activités Post Projets" exclues (categorie a part depuis
    # le 2026-09-03 - voir CLAUDE.md, "Activités projets terminés" - miroir de build_project_lines).
    ref_groups = defaultdict(list)
    for r in records:
        if r["groupeActivite"] == "Activité post projets":
            continue
        m = ed.PROJECT_CODE_RE.search(r["activite"] or "")
        if not m:
            continue
        key = m.group(0)
        ref_groups[key].append(r)

    ref_group_classif = {}
    for key, grp in ref_groups.items():
        officiel = next((r for r in grp if r["type"] == "Projet"), grp[0])
        ref_group_classif[key] = officiel["classification"]

    # #14 Nb projets distincts Hors Socle / PRARCH
    for classif in ("Hors Socle", "PRARCH"):
        ref_count = sum(1 for k in ref_groups if ref_group_classif[k] == classif)
        site_count = sum(1 for l in project_lines if l["classification"] == classif)
        check("14", "Nb projets distincts (méthode site, par code)", classif, ref_count, site_count, kind="count")
    site_nb_hors_socle = sum(1 for l in project_lines if l["classification"] == "Hors Socle")
    site_nb_prarch = sum(1 for l in project_lines if l["classification"] == "PRARCH")
    check("14", "Nb projets distincts (repère Excel TCD11, méthode différente)", "Hors Socle", 71, site_nb_hors_socle, kind="count",
          note="Excel compte les libellés distincts (fusionne pas 'officiel'/'Terminé_') — écart de méthode assumé et permanent, pas une régression",
          blocking=False)
    check("14", "Nb projets distincts (repère Excel TCD11, méthode différente)", "PRARCH", 101, site_nb_prarch, kind="count",
          note="idem — écart de méthode assumé et permanent (question 3 du référentiel), pas une régression",
          blocking=False)

    # #15 Consommé JH par projet Hors Socle / PRARCH
    for classif in ("Hors Socle", "PRARCH"):
        ref_total = sum(r["jhInterne"] + r["jhAt"] for k, grp in ref_groups.items() if ref_group_classif[k] == classif for r in grp)
        site_total = sum(sum(l["jhInterne"]) + sum(l["jhAt"]) for l in project_lines if l["classification"] == classif)
        check("15", "Consommé JH par projet", classif, ref_total, site_total)

    # #16 Nb de projets actifs par mois (Hors Socle / PRARCH) — actif = JH > 0 ce mois-là,
    # comme le site (et non simplement "une ligne existe", qui incluait a tort 29 lignes a 0 JH).
    for m in months:
        idx = months.index(m)
        for classif in ("Hors Socle", "PRARCH"):
            ref_count = 0
            for key, grp in ref_groups.items():
                if ref_group_classif[key] != classif:
                    continue
                jh_mois = sum(r["jhInterne"] + r["jhAt"] for r in grp if r["mois"] == m)
                if jh_mois > 0:
                    ref_count += 1
            site_count = sum(1 for l in project_lines if l["classification"] == classif and (l["jhInterne"][idx] + l["jhAt"][idx]) > 0)
            check("16", "Nb projets actifs par mois", classif + " — mois " + str(m), ref_count, site_count, kind="count")

    # ---- #17 Consommé JH projets par mois (réutilise renderMonthlyChart sur le périmètre Vue Projet) ----
    scope_rows = [r for r in records if site_is_project_scope_row(r)]
    for m in months:
        ref_rows_m = [r for r in scope_rows if r["mois"] == m]
        _, _, ref_total = ref_totals(ref_rows_m)
        site_total = site_by_month(scope_rows, months)[months.index(m)]["total"]
        check("17", "Consommé JH projets par mois", "mois " + str(m), ref_total, site_total)

    # ---- #18 Nb d'études distinctes ----
    ref_etudes = ref_distinct([r for r in records if r["type"] == "Etude"], "activite")
    site_etudes = len({r["activite"] for r in records if r["type"] == "Etude"})
    check("18", "Nb études distinctes (méthode site)", "tous mois", ref_etudes, site_etudes, kind="count")
    check("18", "Nb études distinctes (repère Excel TCD14)", "tous mois", 25, site_etudes, kind="count",
          note="écart de méthode assumé et permanent (distinct sur libellé Excel Etudes vs libellé Activité complet côté site)",
          blocking=False)

    # ---- #19 Lignes "Activités Post Projets" (ex-lignes "Terminé_xxx") : depuis
    # la decision du 2026-09-03 (voir CLAUDE.md, "Activités projets terminés"),
    # categorie A PART, plus des lignes projet - build_project_lines les exclut
    # entierement (jamais fusionnees dans une ligne projet). Verifie (a) le JH
    # total de la categorie vs Excel figé, et (b) qu'aucune trace n'en subsiste
    # dans project_lines (total JH lignes projet = reference qui exclut
    # explicitement cette categorie).
    ref_projets_termines_total = sum(r["jhInterne"] + r["jhAt"] for r in records if r["groupeActivite"] == "Activité post projets")
    # Rafraichie 2026-09-29, 9 mois janv-sept (precedente 2026-08-10, 7 mois : 13.7).
    # Delta (+0.6) = exactement la JH "Activités Post Projets" d'aout+septembre,
    # verifiee ligne a ligne - aucune correction sur les mois anterieurs pour
    # cette categorie, aucune regression.
    check("19", "JH \"Activités Post Projets\" (catégorie à part)", "tous mois — vs Excel figé", 14.3, ref_projets_termines_total)
    site_lines_total = sum(sum(l["jhInterne"]) + sum(l["jhAt"]) for l in project_lines)
    ref_lines_total_excl_post_projets = sum(
        r["jhInterne"] + r["jhAt"] for r in records
        if r["groupeActivite"] != "Activité post projets" and ed.PROJECT_CODE_RE.search(r["activite"] or "")
    )
    check("19", "Total JH lignes projet (hors Activités Post Projets)", "tous mois", ref_lines_total_excl_post_projets, site_lines_total)

    # ---- #20 Détail mensuel JH par projet individuel (spot-check sur un code connu) ----
    # P21-138 a une variante post-clôture "Terminé_P21-138 ..." (Activités Post
    # Projets, catégorie à part exclue de build_project_lines depuis le
    # 2026-09-03) : exclue ici aussi du décompte de référence, sinon faux écart.
    p21_138 = next((l for l in project_lines if l["code"] == "P21-138"), None)
    if p21_138:
        ref_rows_p = [r for r in records if r["activite"] and "P21-138" in r["activite"]
                      and r["groupeActivite"] != "Activité post projets"]
        ref_by_month = defaultdict(lambda: [0.0, 0.0])
        for r in ref_rows_p:
            ref_by_month[r["mois"]][0] += r["jhInterne"]
            ref_by_month[r["mois"]][1] += r["jhAt"]
        for i, m in enumerate(months):
            ref_total_m = sum(ref_by_month.get(m, [0.0, 0.0]))
            site_total_m = p21_138["jhInterne"][i] + p21_138["jhAt"][i]
            check("20", "Détail mensuel par projet (spot-check P21-138)", "mois " + str(m), ref_total_m, site_total_m)

    # ---- #21 Alerte "inactif 3 mois+" / "sans saisie" : règle déterministe basée
    # sur le dernier mois DISPONIBLE DANS LES DONNÉES (jamais new Date()/la date
    # du jour) - désormais testable numériquement (aucun équivalent Excel : la CF
    # Excel signale un mois isolé à 0 JH, règle différente déjà actée).
    ref_dernier_mois = max(months)
    ref_sans_saisie_alert = ref_inactifs_alert = 0
    site_sans_saisie_alert = site_inactifs_alert = 0
    for l in project_lines:
        # Reference : reparcourt les totaux mensuels de la ligne au lieu de
        # faire confiance au champ derniereSaisie déjà exposé, pour détecter
        # toute régression de sa construction.
        ref_derniere = None
        for m, interne, at in zip(months, l["jhInterne"], l["jhAt"]):
            if round(interne + at, 4) > 0:
                ref_derniere = m
        ref_status = site_projet_alert_status(ref_derniere, ref_dernier_mois)
        if ref_status == "sans-saisie":
            ref_sans_saisie_alert += 1
        elif ref_status == "inactif":
            ref_inactifs_alert += 1

        site_status = site_projet_alert_status(l["derniereSaisie"], ref_dernier_mois)
        if site_status == "sans-saisie":
            site_sans_saisie_alert += 1
        elif site_status == "inactif":
            site_inactifs_alert += 1

    check("21", "Alerte sans saisie / inactif 3 mois+ (recalcul dynamique, mois de données)",
          "sans saisie (rouge)", ref_sans_saisie_alert, site_sans_saisie_alert, kind="count")
    check("21", "Alerte sans saisie / inactif 3 mois+ (recalcul dynamique, mois de données)",
          "inactif 3 mois+ (orange)", ref_inactifs_alert, site_inactifs_alert, kind="count")

    # ---- #22 Nb de projets distincts par CDV (méthode site actuelle : type==Projet, par Parent) ----
    for parent in sorted({r["parent"] for r in records if site_is_cdv_parent(r["parent"])}):
        ref_count = ref_distinct([r for r in records if r["parent"] == parent and r["type"] == "Projet"], "activite")
        site_count = len({r["activite"] for r in records if r["parent"] == parent and r["type"] == "Projet"})
        check("22", "Nb projets distincts par CDV (cohérence interne)", parent, ref_count, site_count, kind="count")

    # ---- #23 Liste des projets sans aucune saisie (recalcul dynamique, pas la liste Excel figée) ----
    ref_sans_saisie = 0
    for l in project_lines:
        if sum(l["jhInterne"]) + sum(l["jhAt"]) == 0:
            ref_sans_saisie += 1
    site_sans_saisie = sum(1 for l in project_lines if l["derniereSaisie"] is None)
    check("23", "Nb projets sans aucune saisie (recalcul dynamique)", "tous mois", ref_sans_saisie, site_sans_saisie, kind="count",
          note="volontairement différent de la liste Excel figée (42 lignes, obsolète) — recalcul dynamique demandé dans CLAUDE.md")

    # ---- #24 Bascules manuelles de code : deja verifiees par scripts/export_data.py (aucun doublon ici) ----
    RESULTS.append({
        "id": "24", "label": "Bascules manuelles FPI/CGA/NDO/GCL", "filtre": "—",
        "excel": None, "site": None, "delta": None, "kind": "n/a", "ok": True,
        "note": "déjà vérifié à chaque export par scripts/export_data.py::verify() — non dupliqué ici",
    })

    print_report(raw_row_count)


def print_report(raw_row_count):
    header = f"{'ID':<4} {'Indicateur':<38} {'Filtre':<26} {'Excel':>12} {'Site':>12} {'Δ':>10} {'Statut':<8}"
    print(header)
    print("-" * len(header))
    n_ok = n_ecart = n_info = 0
    ecarts = []
    infos = []
    for res in RESULTS:
        if res["ok"]:
            status = "OK"
            n_ok += 1
        elif not res.get("blocking", True):
            status = "INFO"
            n_info += 1
            infos.append(res)
        else:
            status = "ÉCART"
            n_ecart += 1
            ecarts.append(res)
        excel_s = "—" if res["excel"] is None else (f"{res['excel']:.2f}" if res["kind"] == "jh" else str(res["excel"]))
        site_s = "—" if res["site"] is None else (f"{res['site']:.2f}" if res["kind"] == "jh" else str(res["site"]))
        delta_s = "—" if res["delta"] is None else (f"{res['delta']:+.2f}" if res["kind"] == "jh" else f"{res['delta']:+d}")
        print(f"{res['id']:<4} {res['label'][:38]:<38} {res['filtre'][:26]:<26} {excel_s:>12} {site_s:>12} {delta_s:>10} {status:<8}")

    print("-" * len(header))
    print(f"Total : {n_ok} OK, {n_ecart} ÉCART, {n_info} INFO (écarts de méthode assumés, non bloquants) "
          f"sur {len(RESULTS)} vérifications ({raw_row_count} lignes source relues depuis l'Excel).")

    if infos:
        print("\nÉcarts de méthode assumés (INFO, non bloquants — jamais censés se résorber) :")
        for res in infos:
            note = f" — {res['note']}" if res["note"] else ""
            print(f"  - [{res['id']}] {res['label']} ({res['filtre']}) : "
                  f"Excel={res['excel']} / Site={res['site']} / Δ={res['delta']}{note}")

    if ecarts:
        print("\nDétail des écarts :")
        for res in ecarts:
            note = f" — {res['note']}" if res["note"] else ""
            print(f"  - [{res['id']}] {res['label']} ({res['filtre']}) : "
                  f"Excel={res['excel']} / Site={res['site']} / Δ={res['delta']}{note}")
        sys.exit(1)

    print("\nAucun écart bloquant détecté.")


if __name__ == "__main__":
    main()
