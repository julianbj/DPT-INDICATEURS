"""SPEC-0003 : scan anti-fuite de la page publique et liste d'exceptions (M-17, M-23, M-24) — CA-26 à CA-30,
CA-47 à CA-52, CA-81.

Liste d'exceptions : toujours un fichier fictif écrit sous la racine temporaire du test ; le fichier réel
`config/exceptions_antifuite.toml` n'est jamais lu.

Révision du 2026-11-13 (ADR-0006) : le jeu compte un troisième collaborateur fictif, pour que 2026-09 soit
publié et que les libellés examinés figurent dans la page publique ; CA-64 à CA-66 (portée de la recherche
par mot et par trigramme) sont ajoutés en fin de fichier. Ils échouent tant que le code ne les implémente pas.

Révision du 2026-11-17 : la ligne du rapport s'écrit « correspondances neutralisées (mot, texte distinct) : N »
et compte les couples (mot excepté, texte distinct) ; CA-52 vérifie désormais cette ligne exacte, CA-81 le
comptage par couple. Ils échouent tant que le code ne les implémente pas.
"""

import hashlib
import re
import subprocess
from collections.abc import Callable
from pathlib import Path

import pytest
from fabriques import (
    MARTIN,
    Cellule,
    Chemins,
    Execution,
    Jeu,
    Personne,
    construire,
    contient_entier_isole,
    saisie,
    taches_coherentes,
)
from fabriques_site import (
    DOSSIER_SITE,
    EXEMPLE_EXCEPTIONS,
    RACINE_DEPOT,
    Json,
    alterer_bloc_public,
    bloc,
    cle_exceptions,
    contient_mot,
    copier_site,
    ecrire_exceptions,
    fichiers,
    lancer_site,
    modifier_bibliotheque,
    nom_page,
)

DUPONT = Personne("zzz_0001", "Dupont, Jeanne", "Jeanne", "jeanne.dupont@exemple.test")
PRESTA = Personne("abc_at_0002", "Prestataire, abc_at_0002", "Zoé", "zoe@exemple.test")
# Troisième collaborateur fictif : 2026-09 compte ainsi k = 3 collaborateurs et est publié (ADR-0006).
TIERS = Personne("qtr_0009", "Zqtr, Wqtr", "Wqtr", "qtr@exemple.test")
TERMES = ("dupont", "jeanne", "zzz_0001", "abc_at_0002")
TYPES = ("nom complet", "mot d'un nom", "identifiant", "trigramme")


def jeu_scan(
    *,
    activite: str = "Accompagnement projet",
    parent: str = "RI-1 Rituels",
    objet_cout: str = "ARCURB",
    taches: list[dict[str, Cellule]] | None = None,
) -> Jeu:
    """Table nominative : `Dupont, Jeanne` (zzz_0001), `Prestataire, abc_at_0002` et un tiers, sans bascule."""
    saisies = [
        saisie(TIERS, pole="A.5.1.0", activite="Réunion d'équipe", jh_interne=0.5),
        saisie(DUPONT, pole="A.5.1.0", activite="Réunion d'équipe", jh_interne=1.0),
        saisie(
            PRESTA,
            pole="A.5.1.0",
            activite="Revue d'architecture",
            jh_interne=0.0,
            jh_at=2.0,
        ),
        saisie(
            DUPONT,
            pole="A.5.1.0",
            activite=activite,
            parent=parent,
            objet_cout=objet_cout,
        ),
    ]
    return Jeu(saisies=saisies, taches=taches or taches_coherentes(), regles=[])


def preparer(tmp_path: Path, jeu_sources: Jeu) -> Chemins:
    return construire(jeu_sources, tmp_path / "sources")


def lancer(chemins: Chemins, tmp_path: Path) -> tuple[Execution, Path]:
    sortie = tmp_path / "sortie_test"
    return lancer_site(chemins, sortie), sortie


def assert_arret_sans_page(execution: Execution, sortie: Path) -> None:
    assert execution.code != 0
    assert fichiers(sortie) == {}


def assert_arret_du_scan(execution: Execution, sortie: Path) -> None:
    """Arrêt sans page, imputé au scan : le message donne le type de correspondance (section 7)."""
    assert_arret_sans_page(execution, sortie)
    message = execution.erreur.replace("\u2019", "'")
    assert any(t in message for t in TYPES), message


def assert_aucun_terme(texte: str, termes: tuple[str, ...] = TERMES) -> None:
    for terme in termes:
        assert terme not in texte.casefold(), terme
    assert not contient_mot(texte, "abc")


# SPEC-0003 CA-26
@pytest.mark.parametrize(
    "libelle",
    [
        "Accompagnement Dupont Jeanne",
        "Suivi J. Dupont",
        "Suivi_Dupont",
        "Revue zzz_0001",
        "Appui ABC",
    ],
)
def test_libelle_d_activite_citant_une_personne_arrete_la_generation(
    libelle: str, tmp_path: Path
) -> None:
    execution, sortie = lancer(preparer(tmp_path, jeu_scan(activite=libelle)), tmp_path)

    assert_arret_du_scan(execution, sortie)


# SPEC-0003 CA-26
def test_aucun_libelle_citant_une_personne_la_generation_reussit(
    tmp_path: Path,
) -> None:
    execution, sortie = lancer(preparer(tmp_path, jeu_scan()), tmp_path)

    assert execution.code == 0, execution.erreur
    assert len(fichiers(sortie)) == 2


def _taches_avec(nom_original: str, nouveau: str) -> list[dict[str, Cellule]]:
    taches = taches_coherentes()
    for tache in taches:
        if tache["Nom"] == nom_original:
            tache["Nom"] = nouveau
    return taches


# SPEC-0003 CA-27
@pytest.mark.parametrize(
    "zone", ["parent", "libelle_planif", "rattachement", "objet_cout"]
)
def test_nom_dans_les_autres_zones_arrete_la_generation(
    zone: str, tmp_path: Path
) -> None:
    if zone == "parent":
        jeu_sources = jeu_scan(parent="RI-1 Dupont")
    elif zone == "libelle_planif":
        jeu_sources = jeu_scan(taches=_taches_avec("Tâche alpha un", "Tâche Dupont"))
    elif zone == "rattachement":
        jeu_sources = jeu_scan(
            taches=_taches_avec("Programme Alpha", "Programme Dupont")
        )
    else:
        jeu_sources = jeu_scan(objet_cout="OBJ-Dupont")
    chemins = preparer(tmp_path, jeu_sources)

    execution, sortie = lancer(chemins, tmp_path)

    assert_arret_du_scan(execution, sortie)


# SPEC-0003 CA-28
@pytest.mark.parametrize("libelle", ["Suivi J. Dupont", "Revue zzz_0001", "Appui ABC"])
def test_message_du_scan_donne_type_et_zone_sans_le_terme(
    libelle: str, tmp_path: Path
) -> None:
    execution, sortie = lancer(preparer(tmp_path, jeu_scan(activite=libelle)), tmp_path)

    assert_arret_sans_page(execution, sortie)
    message = execution.erreur
    assert any(t in message.replace("’", "'") for t in TYPES), message
    assert "activite" in message
    assert re.search(r"\d", message)
    assert_aucun_terme(execution.tout)


# SPEC-0003 CA-29
@pytest.mark.parametrize(
    ("libelle", "arrete"),
    [("Suivi Dupont", False), ("Suivi Dupont Jeanne", True), ("Revue zzz_0001", True)],
)
def test_liste_d_exceptions_neutralise_un_mot_jamais_un_nom_ni_un_identifiant(
    libelle: str, arrete: bool, tmp_path: Path
) -> None:
    chemins = preparer(tmp_path, jeu_scan(activite=libelle))
    ecrire_exceptions(chemins, {cle_exceptions(): ["dupont"]})

    execution, sortie = lancer(chemins, tmp_path)

    if arrete:
        assert_arret_du_scan(execution, sortie)
    else:
        assert execution.code == 0, execution.erreur
        assert len(fichiers(sortie)) == 2


# SPEC-0003 CA-29
def test_sans_fichier_d_exceptions_la_liste_est_vide(tmp_path: Path) -> None:
    chemins = preparer(tmp_path, jeu_scan())
    assert not (chemins.racine / "config" / "exceptions_antifuite.toml").exists()

    execution, sortie = lancer(chemins, tmp_path)

    assert execution.code == 0, execution.erreur
    assert len(fichiers(sortie)) == 2


# SPEC-0003 CA-30
@pytest.mark.parametrize(
    ("ajout", "arrete"), [(b"/* Dupont */", False), (b"/* zzz_0001 */", True)]
)
def test_code_verifie_par_empreinte_fouille_seulement_pour_les_identifiants(
    ajout: bytes, arrete: bool, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    site = copier_site(tmp_path, monkeypatch)
    modifier_bibliotheque(
        site, "chart.js", b"\n" + ajout + b"\n", mettre_a_jour_empreinte=True
    )

    execution, sortie = lancer(preparer(tmp_path, jeu_scan()), tmp_path)

    if arrete:
        assert_arret_du_scan(execution, sortie)
    else:
        assert execution.code == 0, execution.erreur
        assert len(fichiers(sortie)) == 2


# SPEC-0003 CA-47
def test_caractere_invisible_dans_un_nom_ne_trompe_pas_le_scan(tmp_path: Path) -> None:
    execution, sortie = lancer(
        preparer(tmp_path, jeu_scan(activite="Suivi Du​pont")), tmp_path
    )

    assert_arret_du_scan(execution, sortie)


# SPEC-0003 CA-48
def test_valeur_echappee_dans_le_bloc_examinee_decodee(tmp_path: Path) -> None:
    execution, sortie = lancer(
        preparer(tmp_path, jeu_scan(activite="<Dupont>")), tmp_path
    )

    assert_arret_du_scan(execution, sortie)


def _git(*arguments: str) -> int:
    return subprocess.run(
        ["git", *arguments],
        cwd=RACINE_DEPOT,
        capture_output=True,
        timeout=60,
        check=False,
    ).returncode


# SPEC-0003 CA-49
def test_fichier_d_exceptions_ignore_par_git_et_exemple_suivi() -> None:
    assert (
        _git("check-ignore", "-q", "--no-index", "config/exceptions_antifuite.toml")
        == 0
    )
    assert (
        _git(
            "check-ignore",
            "-q",
            "--no-index",
            "config/exceptions_antifuite.exemple.toml",
        )
        == 1
    )
    assert EXEMPLE_EXCEPTIONS.is_file()
    import tomllib

    contenu = tomllib.loads(EXEMPLE_EXCEPTIONS.read_text(encoding="utf-8"))
    assert len(contenu) == 1
    entrees: Json = next(iter(contenu.values()))
    assert isinstance(entrees, list) and all(isinstance(e, str) for e in entrees)


# SPEC-0003 CA-50
def test_mot_de_la_liste_jamais_cite(tmp_path: Path) -> None:
    chemins = preparer(tmp_path, jeu_scan())
    ecrire_exceptions(chemins, {cle_exceptions(): ["dupont"]})

    execution, sortie = lancer(chemins, tmp_path)

    assert execution.code == 0, execution.erreur
    assert "dupont" not in execution.tout.casefold()
    publique = (sortie / nom_page("public", "2026-09")).read_text(encoding="utf-8")
    assert "dupont" not in publique.casefold()


# SPEC-0003 CA-51
@pytest.mark.parametrize(
    ("contenu", "rang", "interdits"),
    [
        ({"__cle__": ["valide", "jean dupont"]}, 2, ("jean", "dupont")),
        # Moins de trois lettres : `qz` plutôt que `du`, mot courant des messages en français.
        ({"__cle__": ["qz"]}, 1, ("qz",)),
        (
            {"__cle__": ["valide"], "cle_secrete_qwx": ["valide"]},
            None,
            ("cle_secrete_qwx",),
        ),
    ],
    ids=["plusieurs-mots", "moins-de-trois-lettres", "cle-inconnue"],
)
def test_liste_d_exceptions_invalide_arrete_sans_citer_la_valeur(
    contenu: dict[str, Json],
    rang: int | None,
    interdits: tuple[str, ...],
    tmp_path: Path,
) -> None:
    chemins = preparer(tmp_path, jeu_scan())
    cle = cle_exceptions()
    ecrire_exceptions(
        chemins, {(cle if c == "__cle__" else c): v for c, v in contenu.items()}
    )

    execution, sortie = lancer(chemins, tmp_path)

    assert_arret_sans_page(execution, sortie)
    message = execution.erreur
    if rang is not None:
        assert contient_entier_isole(message, rang), message
    else:
        assert "clé" in message.casefold() or "cle " in message.casefold(), message
    for interdit in interdits:
        assert interdit not in execution.tout.casefold(), interdit


_LIGNE_NEUTRALISEES = re.compile(
    r"correspondances neutralisées \(mot, texte distinct\) : (\d+)"
)


def correspondances_neutralisees(sortie_standard: str) -> int:
    """Valeur de l'unique ligne « correspondances neutralisées (mot, texte distinct) : N » du rapport.

    Espaces insécables ramenées à l'espace ; la ligne, débarrassée de son retrait, doit être exactement le
    libellé suivi du nombre (SPEC-0003 section 7, M-24).
    """
    valeurs = [
        int(trouve.group(1))
        for ligne in sortie_standard.splitlines()
        if (
            trouve := _LIGNE_NEUTRALISEES.fullmatch(
                re.sub(r"[\s\u00a0\u202f]+", " ", ligne).strip()
            )
        )
    ]
    assert len(valeurs) == 1, (
        f"{len(valeurs)} ligne(s) « correspondances neutralisées (mot, texte distinct) : N » :\n"
        + sortie_standard
    )
    return valeurs[0]


# SPEC-0003 CA-52
def test_rapport_trace_la_liste_d_exceptions_sans_la_citer(tmp_path: Path) -> None:
    chemins = preparer(tmp_path, jeu_scan(activite="Suivi Dupont"))
    fichier = ecrire_exceptions(chemins, {cle_exceptions(): ["dupont", "qwertz"]})

    execution, _ = lancer(chemins, tmp_path)

    assert execution.code == 0, execution.erreur
    empreinte = hashlib.sha256(fichier.read_bytes()).hexdigest()
    assert empreinte in execution.sortie
    traces = "\n".join(
        ligne
        for ligne in execution.sortie.splitlines()
        if "exception" in ligne.casefold() or "entrée" in ligne.casefold()
    )
    traces = re.sub(r"[0-9a-f]{64}", "", traces)
    assert contient_entier_isole(traces, 2), traces
    assert correspondances_neutralisees(execution.sortie) == 1
    for mot in ("dupont", "qwertz"):
        assert mot not in execution.tout.casefold()


def jeu_dupont_martin(activite: str) -> Jeu:
    """Jeu de CA-26 complété de `Martin, Paul` : les noms de collaborateurs contiennent `dupont` et `martin`."""
    sources = jeu_scan(activite=activite)
    sources.saisies.append(
        saisie(MARTIN, pole="A.5.1.0", activite="Réunion d'équipe", jh_interne=0.5)
    )
    return sources


def dictionnaires_publics(sortie: Path) -> dict[str, list[Json]]:
    html = (sortie / nom_page("public", "2026-09")).read_text(encoding="utf-8")
    dictionnaires: dict[str, list[Json]] = bloc(html)["table"]["dictionnaires"]
    return dictionnaires


# SPEC-0003 CA-81
@pytest.mark.parametrize(
    ("libelle", "attendu"),
    [("Revue Dupont Martin", 2), ("Suivi Dupont", 1)],
    ids=["deux-mots-un-texte", "un-texte-dans-deux-colonnes"],
)
def test_correspondances_neutralisees_comptees_par_couple_mot_texte(
    libelle: str, attendu: int, tmp_path: Path
) -> None:
    chemins = preparer(tmp_path, jeu_dupont_martin(libelle))
    ecrire_exceptions(chemins, {cle_exceptions(): ["dupont", "martin"]})

    execution, sortie = lancer(chemins, tmp_path)

    assert execution.code == 0, execution.erreur
    # Précondition : le libellé, sans code projet, figure une seule fois dans chacun des deux dictionnaires.
    dictionnaires = dictionnaires_publics(sortie)
    for colonne in ("activite", "libelle_activite"):
        assert dictionnaires.get(colonne, []).count(libelle) == 1, colonne
    assert correspondances_neutralisees(execution.sortie) == attendu
    for mot in ("dupont", "martin"):
        assert mot not in execution.tout.casefold()


# --- Portée de la recherche par mot et par trigramme (ADR-0006) --------------------------------------

DDB = Personne("ddb_at_0003", "Prestataire, ddb_at_0003", "Zoé", "zoe@exemple.test")
ROSE = Personne("zzz_0004", "Exemple, Rose", "Rose", "rose@exemple.test")


def jeu_style(activite: str = "Accompagnement projet") -> Jeu:
    """Table nominative : `Prestataire, ddb_at_0003` (trigramme `ddb`), `Exemple, Rose` et un tiers, 2026-09."""
    saisies = [
        saisie(TIERS, pole="A.5.1.0", activite="Réunion d'équipe", jh_interne=0.5),
        saisie(DDB, pole="A.5.1.0", activite="Revue d'architecture", jh_at=2.0),
        saisie(ROSE, pole="A.5.1.0", activite=activite),
    ]
    return Jeu(saisies=saisies, regles=[])


# SPEC-0003 CA-64
def test_feuille_de_style_hors_recherche_par_mot_et_par_trigramme(
    tmp_path: Path,
) -> None:
    css = (DOSSIER_SITE / "style.css").read_text(encoding="utf-8")
    assert "#ddb788" in css.casefold() and "--rose-vif" in css, "précondition du jeu"

    execution, sortie = lancer(preparer(tmp_path, jeu_style()), tmp_path)

    assert execution.code == 0, execution.erreur
    assert len(fichiers(sortie)) == 2


# SPEC-0003 CA-64
@pytest.mark.parametrize(
    ("libelle", "type_attendu"),
    [("Appui DDB", "trigramme"), ("Revue Rose", "mot d'un nom")],
)
def test_trigramme_ou_mot_de_nom_dans_les_donnees_arrete_toujours(
    libelle: str, type_attendu: str, tmp_path: Path
) -> None:
    execution, sortie = lancer(preparer(tmp_path, jeu_style(libelle)), tmp_path)

    assert_arret_du_scan(execution, sortie)
    assert type_attendu in execution.erreur.replace("’", "'"), execution.erreur


# SPEC-0003 CA-65
@pytest.mark.parametrize("fichier", ["moteur.js", "affichage.js"])
@pytest.mark.parametrize(
    ("ajout", "arrete"),
    [("/* Dupont */", False), ("/* ABC */", False), ("/* zzz_0001 */", True)],
    ids=["mot-de-nom", "trigramme", "identifiant"],
)
def test_code_du_site_fouille_seulement_pour_les_noms_et_identifiants(
    fichier: str,
    ajout: str,
    arrete: bool,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    site = copier_site(tmp_path, monkeypatch)
    script = site / fichier
    script.write_text(
        script.read_text(encoding="utf-8") + "\n" + ajout + "\n", encoding="utf-8"
    )

    execution, sortie = lancer(preparer(tmp_path, jeu_scan()), tmp_path)

    if arrete:
        assert_arret_du_scan(execution, sortie)
    else:
        assert execution.code == 0, execution.erreur
        assert len(fichiers(sortie)) == 2


# SPEC-0003 CA-66
def test_mot_de_nom_dans_le_texte_du_gabarit_arrete_la_generation(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    site = copier_site(tmp_path, monkeypatch)
    gabarit = site / "gabarit.html"
    texte, remplacements = re.subn(
        r"(<body\b[^>]*>)",
        r"\1<p>Revue Dupont</p>",
        gabarit.read_text(encoding="utf-8"),
        count=1,
    )
    assert remplacements == 1, "balise <body> introuvable dans le gabarit"
    gabarit.write_text(texte, encoding="utf-8")

    execution, sortie = lancer(preparer(tmp_path, jeu_scan()), tmp_path)

    assert_arret_du_scan(execution, sortie)


def _remplacer_empreinte(valeur: str) -> Callable[[Json], None]:
    def alterer(contenu: Json) -> None:
        contenu["meta"]["sources"]["charges"]["sha256"] = valeur

    return alterer


def _ajouter_a_la_date(contenu: Json) -> None:
    contenu["meta"]["date_generation"] += " Dupont"


# SPEC-0003 CA-66
@pytest.mark.parametrize(
    ("alteration", "arrete"),
    [
        (_ajouter_a_la_date, True),
        (_remplacer_empreinte("Dupont"), True),
        # 63 caractères hexadécimaux : pas une empreinte, le trigramme `abc` y est cherché.
        (_remplacer_empreinte("abc" + "0" * 60), True),
        # 64 caractères hexadécimaux sous `sha256` : zone exclue, `abc` n'y est pas cherché.
        (_remplacer_empreinte("abc" + "0" * 61), False),
    ],
    ids=["date", "sha256-non-hexa", "sha256-63-hexa", "sha256-64-hexa"],
)
def test_metadonnee_hors_empreinte_recoit_la_recherche_complete(
    alteration: Callable[[Json], None],
    arrete: bool,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    preparees = alterer_bloc_public(monkeypatch, alteration)

    execution, sortie = lancer(preparer(tmp_path, jeu_scan()), tmp_path)

    assert "public" in preparees, "bloc public non préparé par embarque.bloc_donnees"
    if arrete:
        assert_arret_du_scan(execution, sortie)
    else:
        assert execution.code == 0, execution.erreur
        assert len(fichiers(sortie)) == 2
