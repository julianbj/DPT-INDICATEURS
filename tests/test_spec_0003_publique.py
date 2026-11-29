"""SPEC-0003 : composition de la version publique (M-15) — CA-13 à CA-18, CA-44 à CA-46, CA-57, CA-58.

Les critères sont vérifiés sur la page publique réellement écrite (bloc de données décodé), comparée à la
table nominative de SPEC-0001 ; CA-18 vérifie aussi le contrôle d'égalité de SRV-006 directement.
Révision du 2026-11-13 (ADR-0006) : CA-17, CA-18, CA-45 et CA-57 ne portent que sur les mois publiés ; les
calculs de référence écartent d'abord les mois où le département compte moins de `k` collaborateurs.
Les mois non publiés eux-mêmes sont vérifiés par `test_spec_0003_mois_non_publies.py`.
"""

import importlib
from collections import defaultdict
from collections.abc import Sequence
from dataclasses import dataclass, replace
from pathlib import Path

import pytest
from fabriques import (
    PERSONNES,
    Chemins,
    Jeu,
    construire,
    contient_nombre,
    fuites,
    produire,
)
from fabriques_site import (
    AUTRES,
    Json,
    bloc,
    chaines,
    equipe,
    jeu,
    jeu_tous_mois_publies,
    lancer_site,
    nom_page,
    saisie_mois,
    table_page,
)

from indicateurs.modele import ErreurBloquante, LigneFaits

K = 3
TOLERANCE = 0.005


@dataclass(frozen=True)
class Generation:
    chemins: Chemins
    nominative: list[LigneFaits]
    page: str

    @property
    def publique(self) -> list[dict[str, Json]]:
        return table_page(self.page)

    @property
    def effectifs(self) -> dict[tuple[str | None, str | None], int]:
        return {
            (e["annee_mois"], e["pole"]): e["effectif"]
            for e in bloc(self.page)["effectifs"]
        }


def generer(
    tmp_path: Path, jeu_sources: Jeu, dernier_mois: str = "2026-09"
) -> Generation:
    chemins = construire(jeu_sources, tmp_path / "sources")
    sortie = tmp_path / "sortie_test"
    execution = lancer_site(chemins, sortie)
    assert execution.code == 0, execution.erreur
    page = (sortie / nom_page("public", dernier_mois)).read_text(encoding="utf-8")
    return Generation(chemins, produire(chemins).table, page)


# Équipe fictive : 11 collaborateurs distincts.
C = equipe(11)
P3, P1, P2, X, Z = "B.3.3.0", "B.1.1.0", "B.2.2.0", "B.4.4.0", "B.9.9.0"


def jeu_seuils() -> Jeu:
    """2026-08 et 2026-09.

    P3 : 3 collaborateurs chaque mois (publié) ; P1 et P2 : 2 chacun chaque mois (regroupés) ;
    X : 3 collaborateurs en 2026-08 (publié), 1 seul en 2026-09 (regroupé). « Autres pôles » : 4 en 2026-08,
    5 en 2026-09 (publié).
    """
    saisies = []
    for mois in ("2026-08", "2026-09"):
        for qui, jh in zip(C[0:3], (1.0, 1.25, 0.5), strict=True):
            saisies.append(
                saisie_mois(
                    qui,
                    mois,
                    pole=P3,
                    activite="Activité trois",
                    jh_interne=jh,
                    jh_at=0.25,
                )
            )
        for qui in C[3:5]:
            saisies.append(
                saisie_mois(qui, mois, pole=P1, activite="Activité un", jh_interne=2.0)
            )
        for qui in C[5:7]:
            saisies.append(
                saisie_mois(
                    qui,
                    mois,
                    pole=P2,
                    activite="Activité deux",
                    jh_interne=0.5,
                    jh_at=0.25,
                )
            )
    for qui in C[7:10]:
        saisies.append(
            saisie_mois(
                qui, "2026-08", pole=X, activite="Activité quatre", jh_interne=1.5
            )
        )
    saisies.append(
        saisie_mois(C[7], "2026-09", pole=X, activite="Activité quatre", jh_interne=3.0)
    )
    return jeu(saisies)


def jeu_seuils_avec_mois_non_publie() -> Jeu:
    """`jeu_seuils`, plus 2026-07 où le département ne compte que deux collaborateurs : non publié.

    C[10] ne saisit qu'en 2026-07 (dans P3) : il ne doit compter dans aucun effectif, pas même celui de
    « tous les mois ». C[8] saisit aussi en 2026-07 (dans X).
    """
    complet = jeu_seuils()
    complet.saisies += [
        saisie_mois(
            C[10], "2026-07", pole=P3, activite="Activité trois", jh_interne=5.0
        ),
        saisie_mois(
            C[8], "2026-07", pole=X, activite="Activité quatre", jh_interne=2.0
        ),
    ]
    return complet


def jeu_autres_sous_le_seuil() -> Jeu:
    """2026-08 : P3 (3 collaborateurs), « Autres pôles » = P1 (2) + P2 (1) = 3, publié.

    2026-09 : P3 (3) et Z, petit pôle d'un seul collaborateur : « Autres pôles » n'en compte qu'un.
    """
    saisies = []
    for mois in ("2026-08", "2026-09"):
        for qui in C[0:3]:
            saisies.append(saisie_mois(qui, mois, pole=P3, activite="Activité trois"))
    for qui in C[3:5]:
        saisies.append(
            saisie_mois(qui, "2026-08", pole=P1, activite="Activité un", jh_interne=2.0)
        )
    saisies.append(
        saisie_mois(C[5], "2026-08", pole=P2, activite="Activité deux", jh_interne=0.5)
    )
    saisies.append(
        saisie_mois(
            C[6],
            "2026-09",
            pole=Z,
            activite="Activité seule",
            jh_interne=4.0,
            jh_at=0.5,
        )
    )
    return jeu(saisies)


# --- Calculs de référence, faits ici depuis la table nominative ----------------------------------------


def mois_publies(table: Sequence[LigneFaits], k: int = K) -> set[str]:
    """Mois où le département compte au moins `k` collaborateurs distincts (ADR-0006)."""
    par_mois: dict[str, set[str]] = defaultdict(set)
    for ligne in table:
        par_mois[ligne.annee_mois].add(ligne.id_collaborateur)
    return {mois for mois, ids in par_mois.items() if len(ids) >= k}


def libelles_publics(table: Sequence[LigneFaits], k: int = K) -> list[str]:
    """Libellé public de pôle de chaque ligne nominative, selon SPEC-0003 section 4."""
    par_pole: dict[tuple[str, str], set[str]] = defaultdict(set)
    for ligne in table:
        par_pole[(ligne.annee_mois, ligne.pole)].add(ligne.id_collaborateur)
    premier = [
        ligne.pole if len(par_pole[(ligne.annee_mois, ligne.pole)]) >= k else AUTRES
        for ligne in table
    ]
    autres: dict[str, set[str]] = defaultdict(set)
    for ligne, libelle in zip(table, premier, strict=True):
        if libelle == AUTRES:
            autres[ligne.annee_mois].add(ligne.id_collaborateur)
    return [
        "" if libelle == AUTRES and len(autres[ligne.annee_mois]) < k else libelle
        for ligne, libelle in zip(table, premier, strict=True)
    ]


def totaux_par_mois_nominatifs(
    table: Sequence[LigneFaits],
) -> dict[str, tuple[float, float]]:
    totaux: dict[str, list[float]] = defaultdict(lambda: [0.0, 0.0])
    for ligne in table:
        totaux[ligne.annee_mois][0] += ligne.jh_interne
        totaux[ligne.annee_mois][1] += ligne.jh_at
    return {m: (t[0], t[1]) for m, t in totaux.items()}


def totaux_par_mois_publics(
    lignes: Sequence[dict[str, Json]],
) -> dict[str, tuple[float, float]]:
    totaux: dict[str, list[float]] = defaultdict(lambda: [0.0, 0.0])
    for ligne in lignes:
        totaux[ligne["annee_mois"]][0] += ligne["jh_interne"]
        totaux[ligne["annee_mois"]][1] += ligne["jh_at"]
    return {m: (t[0], t[1]) for m, t in totaux.items()}


def assert_totaux_egaux(generation: Generation) -> None:
    """Totaux « tous les pôles » de chaque mois publié égaux entre tables publique et nominative."""
    publies = mois_publies(generation.nominative)
    nominatifs = {
        mois: totaux
        for mois, totaux in totaux_par_mois_nominatifs(generation.nominative).items()
        if mois in publies
    }
    publics = totaux_par_mois_publics(generation.publique)
    assert sorted(publics) == sorted(nominatifs)
    for mois, (interne, at) in nominatifs.items():
        assert publics[mois][0] == pytest.approx(interne, abs=TOLERANCE), mois
        assert publics[mois][1] == pytest.approx(at, abs=TOLERANCE), mois


def lignes(generation: Generation, **criteres: Json) -> list[dict[str, Json]]:
    return [
        ligne
        for ligne in generation.publique
        if all(ligne[c] == v for c, v in criteres.items())
    ]


# --- Critères ------------------------------------------------------------------------------------------


# SPEC-0003 CA-13
def test_page_publique_sans_colonne_ni_valeur_nominative(tmp_path: Path) -> None:
    # Jeu cohérent dont tous les mois sont publiés : la table publique n'est pas vide (ADR-0006).
    generation = generer(tmp_path, jeu_tous_mois_publies())
    contenu = bloc(generation.page)
    assert generation.publique

    assert not {"id_collaborateur", "nom", "est_prestataire"} & set(
        contenu["table"]["colonnes"]
    )
    for personne in PERSONNES:
        assert personne.ident not in generation.page
        assert personne.nom not in generation.page
    assert fuites("\n".join(chaines(contenu))) == []


# SPEC-0003 CA-14
def test_deux_saisies_de_meme_activite_donnent_une_ligne_sommee(tmp_path: Path) -> None:
    generation = generer(tmp_path, jeu_seuils())

    trouvees = lignes(
        generation, annee_mois="2026-08", pole=P3, activite="Activité trois"
    )
    assert len(trouvees) == 1
    assert trouvees[0]["jh_interne"] == pytest.approx(2.75)
    assert trouvees[0]["jh_at"] == pytest.approx(0.75)


# SPEC-0003 CA-15
def test_petits_poles_regroupes_et_codes_absents_de_la_page(tmp_path: Path) -> None:
    generation = generer(tmp_path, jeu_seuils())

    for mois in ("2026-08", "2026-09"):
        for activite in ("Activité un", "Activité deux"):
            trouvees = lignes(generation, annee_mois=mois, activite=activite)
            assert trouvees and all(t["pole"] == AUTRES for t in trouvees), (
                mois,
                activite,
            )
        trois = lignes(generation, annee_mois=mois, activite="Activité trois")
        assert trois and all(t["pole"] == P3 for t in trois)
    for code in (P1, P2):
        assert code not in generation.page
        assert code not in "\n".join(chaines(bloc(generation.page)))


# SPEC-0003 CA-16
def test_chaque_couple_pole_mois_publie_compte_au_moins_k_collaborateurs(
    tmp_path: Path,
) -> None:
    for nom, jeu_sources in (
        ("seuils", jeu_seuils()),
        ("autres", jeu_autres_sous_le_seuil()),
    ):
        generation = generer(tmp_path / nom, jeu_sources)
        par_pole: dict[tuple[str, str], set[str]] = defaultdict(set)
        for ligne in generation.nominative:
            par_pole[(ligne.annee_mois, ligne.pole)].add(ligne.id_collaborateur)
        couples = {
            (lg["annee_mois"], lg["pole"])
            for lg in generation.publique
            if lg["pole"] != ""
        }
        assert couples
        for mois, libelle in couples:
            if libelle == AUTRES:
                regroupes = set().union(
                    *(
                        ids
                        for (m, _), ids in par_pole.items()
                        if m == mois and len(ids) < K
                    )
                )
                assert len(regroupes) >= K, (nom, mois, libelle)
            else:
                assert len(par_pole[(mois, libelle)]) >= K, (nom, mois, libelle)


# SPEC-0003 CA-17
def test_effectifs_precalcules_egaux_aux_comptes_nominatifs(tmp_path: Path) -> None:
    generation = generer(tmp_path, jeu_seuils_avec_mois_non_publie())
    publies = mois_publies(generation.nominative)
    assert publies == {"2026-08", "2026-09"}, "jeu : 2026-07 n'est pas publié"
    # Référence : lignes nominatives des seuls mois publiés, libellés publics calculés sur elles.
    retenues = [lg for lg in generation.nominative if lg.annee_mois in publies]
    libelles = libelles_publics(retenues)
    effectifs = generation.effectifs

    mois_publics = {lg["annee_mois"] for lg in generation.publique}
    poles_publics = {lg["pole"] for lg in generation.publique} - {AUTRES, ""}
    for mois in [*sorted(mois_publics), None]:
        for pole in [*sorted(poles_publics), None]:
            presentes = [
                lg
                for lg in generation.publique
                if (mois is None or lg["annee_mois"] == mois)
                and (pole is None or lg["pole"] == pole)
            ]
            if not presentes:
                continue
            attendu = {
                ligne.id_collaborateur
                for ligne, libelle in zip(retenues, libelles, strict=True)
                if (mois is None or ligne.annee_mois == mois)
                and (pole is None or libelle == pole)
            }
            assert effectifs.get((mois, pole)) == len(attendu), (mois, pole)
    assert all(pole not in (AUTRES, "") for _, pole in effectifs)
    # « Tous les mois » : C[10], qui ne saisit qu'en 2026-07 (non publié), n'est compté nulle part.
    assert effectifs[(None, None)] == 10
    assert effectifs[(None, P3)] == 3


# SPEC-0003 CA-18
def test_ecart_de_totaux_entre_tables_arrete_la_generation(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    publique = importlib.import_module("indicateurs.publique")
    table = produire(construire(jeu_seuils(), tmp_path / "unitaire")).table
    composee = publique.composer_publique(table)
    publique.controler_egalite(table, composee)
    # Le mois faussé est un mois publié (le contrôle ne porte que sur eux, ADR-0006).
    publies = mois_publies(table)
    rang = next(i for i, lg in enumerate(composee.lignes) if lg.annee_mois in publies)
    premiere = composee.lignes[rang]
    mois = premiere.annee_mois
    attendu = sum(lg.jh_interne for lg in table if lg.annee_mois == mois)
    lignes_faussees = list(composee.lignes)
    lignes_faussees[rang] = replace(premiere, jh_interne=premiere.jh_interne + 1.0)
    faussee = replace(composee, lignes=lignes_faussees)
    with pytest.raises(ErreurBloquante) as erreur:
        publique.controler_egalite(table, faussee)
    message = str(erreur.value)
    assert mois in message
    assert contient_nombre(message, attendu)
    assert contient_nombre(message, attendu + 1.0)

    from test_spec_0003_commande import fausser_composition

    # jeu_seuils : 2026-08 et 2026-09 sont publiés, la première ligne publique l'est donc aussi.
    assert mois_publies(table) == {"2026-08", "2026-09"}
    fausser_composition(monkeypatch)
    chemins = construire(jeu_seuils(), tmp_path / "commande")
    sortie = tmp_path / "sortie_test"
    execution = lancer_site(chemins, sortie)
    assert execution.code != 0
    assert not sortie.exists() or not any(sortie.rglob("*.html"))


# SPEC-0003 CA-44
def test_pole_sous_le_seuil_un_mois_regroupe_ce_mois_seulement(tmp_path: Path) -> None:
    generation = generer(tmp_path, jeu_seuils())

    assert lignes(generation, annee_mois="2026-08", pole=X)
    assert lignes(generation, annee_mois="2026-09", pole=X) == []
    regroupee = lignes(generation, annee_mois="2026-09", activite="Activité quatre")
    assert len(regroupee) == 1
    assert regroupee[0]["pole"] == AUTRES
    assert regroupee[0]["jh_interne"] == pytest.approx(3.0)


# SPEC-0003 CA-45
def test_cumul_d_un_pole_limite_a_ses_mois_publies(tmp_path: Path) -> None:
    generation = generer(tmp_path, jeu_seuils())

    assert generation.effectifs[(None, X)] == 3
    assert sum(
        lg["jh_interne"] + lg["jh_at"] for lg in lignes(generation, pole=X)
    ) == pytest.approx(4.5)
    assert_totaux_egaux(generation)


# SPEC-0003 CA-46
def test_aucun_effectif_pour_autres_poles(tmp_path: Path) -> None:
    generation = generer(tmp_path, jeu_seuils())
    effectifs = generation.effectifs

    assert lignes(generation, pole=AUTRES)
    assert not [cle for cle in effectifs if cle[1] == AUTRES]
    for mois in ("2026-08", "2026-09", None):
        assert (mois, None) in effectifs, mois


# SPEC-0003 CA-57
def test_autres_poles_sous_le_seuil_devient_le_libelle_vide(tmp_path: Path) -> None:
    generation = generer(tmp_path, jeu_autres_sous_le_seuil())
    # Précondition du jeu (CA-57 révisé) : en 2026-09, le département compte au moins k collaborateurs.
    assert "2026-09" in mois_publies(generation.nominative)

    assert lignes(generation, annee_mois="2026-09", pole=AUTRES) == []
    assert lignes(generation, annee_mois="2026-09", pole=Z) == []
    assert ("2026-09", AUTRES) not in generation.effectifs
    seule = lignes(generation, activite="Activité seule")
    assert seule and all(lg["pole"] == "" for lg in seule)
    assert_totaux_egaux(generation)
    assert totaux_par_mois_publics(generation.publique)["2026-09"][0] == pytest.approx(
        7.0
    )


# SPEC-0003 CA-58
def test_cumul_d_autres_poles_et_effectifs_sans_libelle_vide(tmp_path: Path) -> None:
    generation = generer(tmp_path, jeu_autres_sous_le_seuil())

    autres = lignes(generation, pole=AUTRES)
    assert {lg["annee_mois"] for lg in autres} == {"2026-08"}
    assert sum(lg["jh_interne"] for lg in autres) == pytest.approx(4.5)
    assert generation.effectifs[("2026-09", None)] == 4
    assert not [cle for cle in generation.effectifs if cle[1] == ""]
