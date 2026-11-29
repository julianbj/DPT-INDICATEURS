'use strict';
// SPEC-0007 : Vue OBC (État du consommé par objet de coût), vérifiée sur le modèle de vue (fonctions pures,
// ADR-0005). Interface appelée (etatInitialObc, modeleObc) : tests/js/README.md, section « Vue OBC ».
// Fonctionnalité non implémentée à l'écriture de ces tests : ils échouent tant que le code n'existe pas.

const test = require('node:test');
const assert = require('node:assert/strict');
const { affichage, moteur, ligne, lignePublique, donnees, jh, lireNombre, META } = require('./outils');

const DISPONIBLE_CUMUL = 'Disponible uniquement en vue cumulée (sélectionnez « Tous les mois » pour l’afficher).';
const INDISPONIBLE = 'Projection indisponible : aucun mois de données.';
const MENTION_NON_PUBLIES = 'Les mois non publiés comptent comme des mois sans saisie dans la prévision, les écarts et la projection.';
// Révision du 2026-11-24 (SPEC-0007 CA-7, CA-8, CA-21, CA-41) : couleurs d'écart propres, définies par thème.
const CRITIQUE = 'var(--ecart-defavorable)';
const FAVORABLE = 'var(--ecart-favorable)';
const HORS_SOCLE = 'Hors Socle';

/** Texte comparable : espaces réduites, apostrophe typographique ramenée à « ' », signe moins U+2212 ramené à « - ». */
function norm(texte) {
  return String(texte).replace(/[\s  ]+/g, ' ').replace(/’/g, "'").replace(/−/g, '-').trim();
}

function proche(reel, attendu, tolerance = 1e-9) {
  assert.ok(Math.abs(reel - attendu) <= tolerance, `${reel} ≠ ${attendu}`);
}

/** JH signé attendu d'un écart : « + » devant une valeur positive ou nulle. */
function ecart(valeur) {
  return norm(valeur >= 0 ? `+${jh(valeur)}` : jh(valeur));
}

const P = 'A.5.2.1';
const Q = 'A.5.0.0';

/** Ligne de 2026 rattachée à un poste OBC (`Hors Socle` : projet ponctuel, objet de coût de forme P??-???). */
function O(poste, valeurs = {}, fabrique = ligne) {
  const horsSocle = poste === HORS_SOCLE;
  return fabrique({
    annee_mois: '2026-09',
    pole: P,
    objet_cout: horsSocle ? 'P26-104' : poste,
    classification: horsSocle ? HORS_SOCLE : '',
    poste_obc: poste,
    jh_interne: 0,
    jh_at: 0,
    ...valeurs,
  });
}
const OP = (poste, valeurs = {}) => O(poste, valeurs, lignePublique);

function budgete(poste, interne, at) {
  return { poste_obc: poste, libelle: poste, budgete: true, hors_socle: false, budget_interne: interne, budget_at: at, budget_total: interne + at };
}
function nonBudgete(poste, libelle = poste) {
  return { poste_obc: poste, libelle, budgete: false, hors_socle: false, budget_interne: null, budget_at: null, budget_total: null };
}
const HORS_SOCLE_REF = { poste_obc: HORS_SOCLE, libelle: 'Projets hors socle', budgete: false, hors_socle: true, budget_interne: null, budget_at: null, budget_total: null };

/** Référentiel du jeu OBC (SPEC-0007, « jeu OBC ») : ARCURB 100 + 20, ISGOVE 60 + 0 ; OPESEC non budgété ; Hors Socle. */
const POSTES = [budgete('ARCURB', 100, 20), budgete('ISGOVE', 60, 0), nonBudgete('OPESEC'), HORS_SOCLE_REF];
const BASE = { annee_reference: 2026, mois_ecoules: 9, mois_restants: 3 };

/**
 * Jeu OBC : consommé de 2026 (juillet à septembre seulement) — ARCURB 45 JH interne et 9 JH AT, ISGOVE 30,
 * OPESEC 5, Hors Socle 40 ; 20 JH sur les postes budgétés en septembre (ARCURB 12, ISGOVE 8).
 */
const JEU = [
  O('ARCURB', { annee_mois: '2026-07', jh_interne: 33, jh_at: 9 }),
  O('ARCURB', { annee_mois: '2026-09', jh_interne: 12 }),
  O('ISGOVE', { annee_mois: '2026-08', jh_interne: 22 }),
  O('ISGOVE', { annee_mois: '2026-09', jh_interne: 8 }),
  O('OPESEC', { annee_mois: '2026-08', jh_interne: 5 }),
  O(HORS_SOCLE, { annee_mois: '2026-08', jh_interne: 30 }),
  O(HORS_SOCLE, { annee_mois: '2026-09', jh_interne: 10 }),
];

function indicateurs(base = BASE, dernier = base ? `${base.annee_reference}-${String(base.mois_ecoules).padStart(2, '0')}` : '') {
  return { dernier_mois: dernier, lignes_projet: [], planif_sans_saisie: { nombre: 0, lignes: [] }, base_projection_obc: base };
}

function modele(table, etat = {}, { postes = POSTES, base = BASE, version = 'nominatif', effectifs = [], meta, moteurUtilise } = {}) {
  const { modeleObc, etatInitialObc } = affichage();
  const d = donnees(table, { version, effectifs, indicateurs: indicateurs(base), postes_obc: postes, meta: meta || META });
  return modeleObc(d, { ...etatInitialObc(), ...etat }, moteurUtilise || moteur());
}

function modeleDepartement(table, etat = {}, { version = 'nominatif', effectifs = [] } = {}) {
  const { modeleDepartement: m, etatInitialDepartement } = affichage();
  return m(donnees(table, { version, effectifs }), { ...etatInitialDepartement(), ...etat }, moteur());
}

function ligneTableau(m, poste) {
  const l = m.tableau.lignes.find((x) => x.poste_obc === poste) || (m.tableau.hors_socle && m.tableau.hors_socle.poste_obc === poste ? m.tableau.hors_socle : null);
  assert.ok(l, `ligne ${poste} absente du tableau`);
  return l;
}

function cellules(m, poste) {
  return ligneTableau(m, poste).cellules.map(norm);
}

function pile(m, poste) {
  const p = m.projection.piles.find((x) => x.poste_obc === poste);
  assert.ok(p, `pile ${poste} absente : ${JSON.stringify(m.projection.piles.map((x) => x.poste_obc))}`);
  return p;
}

function barreCv(m, poste) {
  const l = m.consomme_prevision.lignes.find((x) => x.poste_obc === poste);
  assert.ok(l, `ligne ${poste} absente de Consommé vs prévision`);
  return l;
}

/** Couleurs admises : la valeur hexadécimale de marque ou une variable CSS qui la désigne. */
const INTERNE = ['#006FB8', 'VAR(--BLEU-MOYEN)', 'VAR(--SERIE-INTERNE)', 'VAR(--SERIES-INTERNE)'];
const AT = ['#00A97A', 'VAR(--VERT-TURQUOISE)', 'VAR(--SERIE-AT)', 'VAR(--SERIES-AT)'];
const PETROLE = ['#056B7D', 'VAR(--BLEU-PETROLE)', 'VAR(--SERIES-HORS-SOCLE)'];

/** Couleur éclaircie : `color-mix(in srgb, <couleur> 45%, white)`, ou sa valeur calculée (à une unité près). */
function estEclaircie(couleur, admises, hex) {
  const c = String(couleur).toUpperCase().replace(/\s+/g, ' ');
  const mix = /^COLOR-MIX\(IN SRGB, (.+) 45%, (WHITE|#FFF|#FFFFFF)\)$/.exec(c);
  if (mix) return admises.includes(mix[1].trim());
  const m = /^#([0-9A-F]{6})$/.exec(c);
  if (!m) return false;
  const attendu = [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.45 + 255 * 0.55));
  const obtenu = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
  return obtenu.every((v, i) => Math.abs(v - attendu[i]) <= 1);
}

/** Interpolation linéaire composante par composante de #C9D7EC (janvier) vers #154389 (décembre). */
function couleurMois(numero) {
  const debut = [0xc9, 0xd7, 0xec];
  const fin = [0x15, 0x43, 0x89];
  const p = (numero - 1) / 11;
  return '#' + debut.map((d, i) => Math.round(d + (fin[i] - d) * p).toString(16).padStart(2, '0')).join('').toUpperCase();
}

// --- Filtres et année de référence -----------------------------------------------------------------

/** Table de CA-1 et CA-2 : deux mois de 2025 (lourds) et trois de 2026 ; dernier mois 2026-03. */
const T1 = [
  O('ARCURB', { annee_mois: '2025-11', jh_interne: 500, jh_at: 50 }),
  O('ARCURB', { annee_mois: '2025-12', jh_interne: 400 }),
  O(HORS_SOCLE, { annee_mois: '2025-12', jh_interne: 300 }),
  O('ARCURB', { annee_mois: '2026-01', jh_interne: 3 }),
  O('ARCURB', { annee_mois: '2026-02', jh_interne: 2, pole: Q }),
  O('ARCURB', { annee_mois: '2026-03', jh_interne: 1, jh_at: 1 }),
];
const BASE_T1 = { annee_reference: 2026, mois_ecoules: 3, mois_restants: 9 };

// SPEC-0007 CA-1
test('le filtre Période ne propose que les mois de l’année de référence ; le Pôle OGUR, les options de la Vue Département', () => {
  const m = modele(T1, {}, { base: BASE_T1 });
  assert.deepEqual(m.filtres.periode.map((o) => o.libelle), ['Tous les mois (cumulé)', 'Janvier 2026', 'Février 2026', 'Mars 2026']);
  assert.deepEqual(m.filtres.periode.map((o) => o.valeur), [null, '2026-01', '2026-02', '2026-03']);
  const poles = [O('ARCURB', { pole: 'A.5.10.0' }), O('ARCURB', { pole: 'A.5.2.1' }), O('ARCURB', { pole: 'A.5.0.0' })];
  assert.deepEqual(modele(poles).filtres.pole, modeleDepartement(poles).filtres.pole);
  assert.deepEqual(modele(poles).filtres.pole.map((o) => o.libelle), ['Tous les pôles OGUR', 'A.5.0.0', 'A.5.2.1', 'A.5.10.0']);
  // Version publique : mêmes règles que la Vue Département.
  const publique = [OP('ARCURB', { annee_mois: '2026-08', pole: 'Autres pôles' }), OP('ARCURB', { annee_mois: '2026-08', pole: 'A.5.1.0' }), OP('ARCURB', { annee_mois: '2026-09', pole: '' })];
  const opts = { version: 'public', effectifs: [] };
  assert.deepEqual(modele(publique, {}, opts).filtres.pole, modeleDepartement(publique, {}, opts).filtres.pole);
});

// SPEC-0007 CA-2
test('aucune saisie de l’année précédente n’entre dans les tuiles, les graphiques, la projection ni le tableau', () => {
  const m = modele(T1, {}, { base: BASE_T1 });
  // 2026 : ARCURB 6 JH interne et 1 JH AT ; projection (3 mois écoulés, 9 restants) 24 + 4 = 28.
  assert.equal(norm(m.tuiles.consomme_suivi), norm(jh(7)));
  assert.equal(norm(m.tuiles.hors_socle), norm(jh(0)));
  assert.deepEqual(cellules(m, 'ARCURB').slice(1, 5), [jh(6), jh(1), jh(7), jh(28)].map(norm));
  proche(barreCv(m, 'ARCURB').consomme, 7);
  proche(pile(m, 'ARCURB').total, 28);
  assert.deepEqual(m.evolution.series.map((s) => s.annee_mois), ['2026-01', '2026-02', '2026-03']);
  assert.equal(m.tableau.hors_socle, null, 'Projets hors socle n’a de lignes qu’en 2025');
  assert.ok(!m.projection.piles.some((p) => p.poste_obc === HORS_SOCLE));
});

// SPEC-0007 CA-3
test('état initial : tous les mois (cumulé), tous les pôles', () => {
  const { etatInitialObc } = affichage();
  assert.deepEqual(etatInitialObc(), { periode: null, pole: null });
  const m = modele(JEU);
  assert.equal(m.filtres.periode[0].libelle, 'Tous les mois (cumulé)');
  assert.equal(m.filtres.pole[0].libelle, 'Tous les pôles OGUR');
});

// SPEC-0007 CA-4
test('un mois et un pôle choisis s’appliquent aux tuiles (sauf Budget), au graphique Consommé vs prévision, à l’évolution et au tableau', () => {
  const table = [...JEU, O('ARCURB', { annee_mois: '2026-09', pole: Q, jh_interne: 100 }), O(HORS_SOCLE, { annee_mois: '2026-09', pole: Q, jh_interne: 50 })];
  const m = modele(table, { periode: '2026-09', pole: P });
  assert.equal(norm(m.tuiles.consomme_suivi), norm(jh(20)));
  assert.equal(norm(m.tuiles.hors_socle), norm(jh(10)));
  assert.equal(norm(m.tuiles.budget_total), norm(jh(180)));
  proche(barreCv(m, 'ARCURB').consomme, 12);
  proche(barreCv(m, HORS_SOCLE).consomme, 10);
  assert.deepEqual(m.evolution.series.map((s) => s.annee_mois), ['2026-09']);
  const rang = m.evolution.axe.findIndex((a) => a.poste_obc === 'ARCURB');
  assert.equal(m.evolution.series[0].valeurs[rang], 12);
  assert.equal(cellules(m, 'ARCURB')[3], norm(jh(12)));
});

// SPEC-0007 CA-6
test('indication : cumul sur les N mois de l’année de référence, ou mois sélectionné uniquement', () => {
  assert.equal(norm(modele(T1, {}, { base: BASE_T1 }).indication), 'Chiffres cumulés sur les 3 mois disponibles.');
  assert.equal(norm(modele(T1, { periode: '2026-02' }, { base: BASE_T1 }).indication), 'Chiffres du mois sélectionné uniquement.');
});

// --- Tuiles ----------------------------------------------------------------------------------------

// SPEC-0007 CA-7
test('jeu OBC en cumul : Consommé (objets suivis) 84,0, Budget 180,0, Prévision (9/12 mois) 135,0, Écart −51,0 favorable, Hors socle 40,0', () => {
  const m = modele(JEU);
  assert.equal(norm(m.tuiles.consomme_suivi), norm(jh(84)));
  assert.equal(norm(m.tuiles.budget_total), norm(jh(180)));
  assert.equal(norm(m.libelles.prevision), 'Prévision au rythme (9/12 mois)');
  assert.equal(norm(m.tuiles.prevision), norm(jh(135)));
  assert.equal(norm(m.tuiles.ecart), ecart(-51));
  assert.ok(!norm(m.tuiles.ecart).startsWith('+'));
  assert.equal(m.couleurs.ecart, FAVORABLE);
  assert.equal(norm(m.tuiles.hors_socle), norm(jh(40)));
});

// SPEC-0007 CA-8
test('jeu OBC en septembre : « Prévision (1/12 du budget annuel) » 15,0 et Écart « +5,0 » en couleur d’écart défavorable', () => {
  const m = modele(JEU, { periode: '2026-09' });
  assert.equal(norm(m.libelles.prevision), 'Prévision (1/12 du budget annuel)');
  assert.equal(norm(m.tuiles.prevision), norm(jh(15)));
  assert.equal(norm(m.tuiles.consomme_suivi), norm(jh(20)));
  assert.equal(norm(m.tuiles.ecart), '+5,0');
  assert.equal(m.couleurs.ecart, CRITIQUE);
});

// SPEC-0007 CA-9
test('la tuile Budget annuel validé ne dépend ni de la période ni du pôle', () => {
  for (const etat of [{}, { periode: '2026-07' }, { pole: Q }, { periode: '2026-08', pole: 'Z.9.9.9' }]) {
    assert.equal(norm(modele(JEU, etat).tuiles.budget_total), norm(jh(180)), JSON.stringify(etat));
  }
});

// --- Consommé vs prévision -------------------------------------------------------------------------

// SPEC-0007 CA-10
test('Consommé vs prévision : ARCURB, ISGOVE puis Projets hors socle, sans OPESEC ; valeurs et couleurs', () => {
  const m = modele(JEU);
  const lignes = m.consomme_prevision.lignes;
  assert.deepEqual(lignes.map((l) => l.poste_obc), ['ARCURB', 'ISGOVE', HORS_SOCLE]);
  assert.deepEqual(lignes.map((l) => l.libelle), ['ARCURB', 'ISGOVE', 'Projets hors socle']);
  assert.deepEqual(lignes.map((l) => l.consomme), [54, 30, 40]);
  assert.ok(INTERNE.includes(String(lignes[0].couleur).toUpperCase()), lignes[0].couleur);
  assert.ok(INTERNE.includes(String(lignes[1].couleur).toUpperCase()), lignes[1].couleur);
  assert.ok(PETROLE.includes(String(lignes[2].couleur).toUpperCase()), lignes[2].couleur);
  proche(lignes[0].prevision, 90);
  proche(lignes[1].prevision, 45);
  assert.equal(lignes[2].prevision, null, 'aucune barre de prévision pour Projets hors socle');
});

// --- Projection à l'année --------------------------------------------------------------------------

// SPEC-0007 CA-11
test('projection du jeu OBC : ARCURB 60,0 + 12,0 = 72,0, écart projeté −48,0 ; Projets hors socle 53,3, écart projeté « — »', () => {
  const m = modele(JEU);
  const arcurb = pile(m, 'ARCURB');
  proche(arcurb.segments[0].valeur + arcurb.segments[2].valeur, 60);
  proche(arcurb.segments[1].valeur + arcurb.segments[3].valeur, 12);
  proche(arcurb.total, 72);
  assert.equal(cellules(m, 'ARCURB')[4], norm(jh(72)));
  assert.equal(cellules(m, 'ARCURB')[12], ecart(-48));
  proche(pile(m, HORS_SOCLE).total, 40 + (40 / 9) * 3, 1e-6);
  assert.equal(cellules(m, HORS_SOCLE)[4], norm(jh(53.3)));
  assert.equal(cellules(m, HORS_SOCLE)[12], '—');
});

// SPEC-0007 CA-12
test('les mois sans saisie comptent comme écoulés : 9 JH en janvier, 9 mois écoulés, projection 12,0', () => {
  const m = modele([O('ISGOVE', { annee_mois: '2026-01', jh_interne: 9 }), O('ARCURB', { annee_mois: '2026-09', jh_interne: 1 })]);
  proche(pile(m, 'ISGOVE').total, 12);
  assert.equal(cellules(m, 'ISGOVE')[4], norm(jh(12)));
});

// SPEC-0007 CA-13
test('avec un pôle choisi, la projection d’un poste ne porte que sur ses lignes, tous mois de l’année compris', () => {
  const table = [O('ARCURB', { annee_mois: '2026-07', pole: P, jh_interne: 18 }), O('ARCURB', { annee_mois: '2026-08', pole: Q, jh_interne: 27 }), O('ARCURB', { annee_mois: '2025-12', pole: P, jh_interne: 90 })];
  proche(pile(modele(table, { pole: P }), 'ARCURB').total, 24);
  proche(pile(modele(table, { pole: Q }), 'ARCURB').total, 36);
  proche(pile(modele(table), 'ARCURB').total, 60);
});

// SPEC-0007 CA-14
test('avec un mois choisi, projection remplacée par son message et colonnes de projection à « — » ; table vide : « Projection indisponible »', () => {
  const m = modele(JEU, { periode: '2026-08' });
  assert.equal(norm(m.projection.message), norm(DISPONIBLE_CUMUL));
  assert.deepEqual(m.projection.piles, []);
  for (const poste of ['ARCURB', 'ISGOVE', 'OPESEC', HORS_SOCLE]) {
    assert.equal(cellules(m, poste)[4], '—', poste);
    assert.equal(cellules(m, poste)[12], '—', poste);
  }
  const vide = modele([], {}, { base: null });
  assert.equal(norm(vide.projection.message), norm(INDISPONIBLE));
  assert.deepEqual(vide.projection.piles, []);
});

// SPEC-0007 CA-15
test('pile d’ARCURB : quatre segments dans l’ordre, couleurs interne et AT puis éclaircies ; total 72 ; légende à quatre entrées', () => {
  const m = modele(JEU);
  const arcurb = pile(m, 'ARCURB');
  assert.deepEqual(arcurb.segments.map((s) => s.libelle), ['Interne réel', 'Externe (AT) réel', 'Interne projeté', 'Externe (AT) projeté']);
  arcurb.segments.forEach((s, i) => proche(s.valeur, [45, 9, 15, 3][i], 1e-9));
  assert.ok(INTERNE.includes(String(arcurb.segments[0].couleur).toUpperCase()), arcurb.segments[0].couleur);
  assert.ok(AT.includes(String(arcurb.segments[1].couleur).toUpperCase()), arcurb.segments[1].couleur);
  assert.ok(estEclaircie(arcurb.segments[2].couleur, INTERNE, '#006FB8'), arcurb.segments[2].couleur);
  assert.ok(estEclaircie(arcurb.segments[3].couleur, AT, '#00A97A'), arcurb.segments[3].couleur);
  proche(arcurb.total, 72);
  assert.deepEqual(m.projection.legende.map(norm), ['Interne réel', 'Externe (AT) réel', 'Interne projeté', 'Externe (AT) projeté']);
  assert.equal(norm(arcurb.segments[2].infobulle), norm(`Interne projeté : ${jh(15)} JH`));
  assert.equal(arcurb.libelle, 'ARCURB');
});

// SPEC-0007 CA-16
test('indication de la projection : rythme moyen, 9 mois écoulés et 3 restants', () => {
  assert.equal(
    norm(modele(JEU).projection.indication),
    norm('Extrapolation au rythme moyen constaté depuis janvier (9 mois écoulés, 3 restants jusqu’à décembre) — une hypothèse de tendance, pas une prévision certaine.'),
  );
  assert.equal(norm(modele(JEU, { periode: '2026-08' }).projection.indication), norm(DISPONIBLE_CUMUL));
});

// --- Détail par objet de coût ----------------------------------------------------------------------

// SPEC-0007 CA-17
test('tableau du jeu OBC : ARCURB, ISGOVE, OPESEC, puis la section Projets hors socle et sa ligne', () => {
  const m = modele(JEU);
  assert.deepEqual(m.tableau.lignes.map((l) => l.poste_obc), ['ARCURB', 'ISGOVE', 'OPESEC']);
  assert.equal(m.tableau.hors_socle.poste_obc, HORS_SOCLE);
  assert.equal(m.tableau.hors_socle.libelle, 'Projets hors socle');
});

// SPEC-0007 CA-18
test('ligne ARCURB du jeu OBC : les 14 colonnes dans l’ordre', () => {
  const attendu = ['ARCURB', jh(45), jh(9), jh(54), jh(72), jh(100), jh(20), jh(120), jh(90), ecart(-36), ecart(-30), ecart(-6), ecart(-48), '45 %'].map(norm);
  assert.deepEqual(cellules(modele(JEU), 'ARCURB'), attendu);
});

// SPEC-0007 CA-19
test('OPESEC : JH et projection, « — » des colonnes 6 à 14 ; Projets hors socle : « — » des colonnes 6 à 14', () => {
  const m = modele(JEU);
  const opesec = cellules(m, 'OPESEC');
  assert.deepEqual(opesec.slice(0, 5), ['OPESEC', jh(5), jh(0), jh(5), jh(6.7)].map(norm));
  assert.deepEqual(opesec.slice(5), Array(9).fill('—'));
  const hs = cellules(m, HORS_SOCLE);
  assert.deepEqual(hs.slice(0, 4), ['Projets hors socle', jh(40), jh(0), jh(40)].map(norm));
  assert.deepEqual(hs.slice(5), Array(9).fill('—'));
});

// SPEC-0007 CA-20
test('un poste budgété sans ligne : 0,0 consommé, Prévision au prorata, Écart opposé ; barre Consommé nulle', () => {
  const postes = [budgete('ARCURB', 100, 20), budgete('ISGOVE', 60, 0), budgete('ARCDOC', 30, 0), nonBudgete('OPESEC'), HORS_SOCLE_REF];
  const m = modele(JEU, {}, { postes });
  const arcdoc = cellules(m, 'ARCDOC');
  assert.equal(arcdoc[3], norm(jh(0)));
  assert.equal(arcdoc[8], norm(jh(22.5)));
  assert.equal(arcdoc[9], ecart(-22.5));
  assert.equal(barreCv(m, 'ARCDOC').consomme, 0);
  proche(barreCv(m, 'ARCDOC').prevision, 22.5);
});

// SPEC-0007 CA-21
test('un écart nul, de 0,04 JH ou de −0,04 JH s’affiche « +0,0 » favorable ; un écart de 2,5 JH, « +2,5 » défavorable', () => {
  const postes = [budgete('NUL', 12, 0), budgete('PLUS', 12, 0), budgete('PRESQUE', 12, 0), budgete('MOINS', 12, 0)];
  const table = [
    O('NUL', { jh_interne: 9 }),
    O('PLUS', { jh_interne: 11.5 }),
    O('PRESQUE', { jh_interne: 9.04 }),
    O('MOINS', { jh_interne: 8.96 }),
  ];
  const m = modele(table, {}, { postes });
  const nul = ligneTableau(m, 'NUL');
  assert.equal(norm(nul.cellules[9]), '+0,0');
  assert.equal(nul.couleurs[9], FAVORABLE);
  // Révision du 2026-11-23 : signe et couleur décidés sur la valeur affichée (jamais « −0,0 »).
  for (const poste of ['PRESQUE', 'MOINS']) {
    const l = ligneTableau(m, poste);
    assert.equal(l.cellules[9], '+0,0', `${poste} : « +0,0 », sans signe moins`);
    assert.equal(l.couleurs[9], FAVORABLE, poste);
  }
  const plus = ligneTableau(m, 'PLUS');
  assert.equal(norm(plus.cellules[9]), '+2,5');
  assert.equal(plus.couleurs[9], CRITIQUE);
  for (const rang of [10, 11, 12]) assert.ok([CRITIQUE, FAVORABLE].includes(plus.couleurs[rang]), `colonne ${rang + 1} colorée`);
  assert.equal(plus.couleurs[3], null, 'une colonne hors écart n’est pas colorée');
});

// SPEC-0007 CA-22
test('une ligne de poste vide figure sous le libellé « Non renseigné » du référentiel', () => {
  const postes = [...POSTES.slice(0, 3), nonBudgete('', 'Non renseigné'), HORS_SOCLE_REF];
  const m = modele([...JEU, O('', { objet_cout: '', jh_interne: 2 })], {}, { postes });
  assert.equal(ligneTableau(m, '').libelle, 'Non renseigné');
  assert.equal(cellules(m, '')[0], 'Non renseigné');
});

function lireAlerte(alerte) {
  const m = /^Écart de cohérence : somme des lignes \((.+) JH\) ≠ total \((.+) JH\)\.$/.exec(norm(alerte || ''));
  return m ? { somme: lireNombre(m[1]), total: lireNombre(m[2]) } : null;
}

/** Double du moteur : +0,5 JH sur le premier groupe (`groupes[0]`, jamais `total`) des requêtes regroupées par `poste_obc`. */
function moteurFausse() {
  const vrai = moteur();
  return {
    ...vrai,
    agreger(lignes, requete) {
      const resultat = vrai.agreger(lignes, requete);
      if ((requete.regrouper || []).includes('poste_obc') && resultat.groupes.length) {
        resultat.groupes[0] = { ...resultat.groupes[0], jh_interne: resultat.groupes[0].jh_interne + 0.5 };
      }
      return resultat;
    },
  };
}

// SPEC-0007 CA-23
test('une somme des lignes du tableau différente du Total JH de la sélection devient une ligne d’alerte ; aucune sur des données cohérentes', () => {
  assert.equal(modele(JEU).tableau.alerte, null);
  const a = lireAlerte(modele(JEU, {}, { moteurUtilise: moteurFausse() }).tableau.alerte);
  assert.ok(a, 'ligne d’alerte attendue en tête du tableau');
  proche(a.total, 129, 0.05);
  proche(a.somme, 129.5, 0.05);
});

// SPEC-0007 CA-24
test('un pôle sans ligne dans le mois choisi : tuiles de consommé à 0, budget et prévision inchangés, postes budgétés à 0,0', () => {
  const m = modele(JEU, { periode: '2026-09', pole: Q });
  assert.equal(norm(m.tuiles.consomme_suivi), norm(jh(0)));
  assert.equal(norm(m.tuiles.hors_socle), norm(jh(0)));
  assert.equal(norm(m.tuiles.budget_total), norm(jh(180)));
  assert.equal(norm(m.tuiles.prevision), norm(jh(15)));
  assert.deepEqual(m.tableau.lignes.map((l) => l.poste_obc), ['ARCURB', 'ISGOVE']);
  for (const l of m.tableau.lignes) assert.equal(norm(l.cellules[3]), norm(jh(0)), l.poste_obc);
  assert.equal(m.tableau.hors_socle, null);
});

// --- Évolution mensuelle des OBC -------------------------------------------------------------------

// SPEC-0007 CA-25
test('évolution : axe ARCURB puis Projets hors socle (ni ISGOVE sans JH, ni poste non budgété), couleurs du dégradé, infobulle', () => {
  const table = [
    O('ARCURB', { annee_mois: '2026-07', jh_interne: 20 }),
    O('ARCURB', { annee_mois: '2026-08', jh_interne: 16 }),
    O('ARCURB', { annee_mois: '2026-09', jh_interne: 10, jh_at: 8 }),
    O(HORS_SOCLE, { annee_mois: '2026-08', jh_interne: 10 }),
    O('OPESEC', { annee_mois: '2026-08', jh_interne: 5 }),
  ];
  const e = modele(table).evolution;
  assert.deepEqual(e.axe.map((a) => a.libelle), ['ARCURB', 'Projets hors socle']);
  assert.deepEqual(e.series.map((s) => s.annee_mois), ['2026-07', '2026-08', '2026-09']);
  assert.deepEqual(e.series.map((s) => String(s.couleur).toUpperCase()), [7, 8, 9].map(couleurMois));
  const septembre = e.series[2];
  assert.equal(septembre.valeurs[0], 18);
  assert.equal(norm(septembre.infobulles[0]), norm(`Septembre 2026 : ${jh(18)} JH (33 % de l'OBC)`));
});

// SPEC-0007 CA-26
test('étiquettes de l’évolution : affichées avec un mois choisi et 9 postes, masquées en cumul sur 3 mois avec 5 postes', () => {
  const neuf = Array.from({ length: 9 }, (_, i) => `OBC${i + 1}`);
  const postes = neuf.map((p) => budgete(p, 12, 0));
  const table = neuf.map((p) => O(p, { annee_mois: '2026-09', jh_interne: 1 }));
  assert.equal(modele(table, { periode: '2026-09' }, { postes }).evolution.etiquettes, true);
  const cinq = neuf.slice(0, 5).flatMap((p) => ['2026-07', '2026-08', '2026-09'].map((annee_mois) => O(p, { annee_mois, jh_interne: 1 })));
  assert.equal(modele(cinq, {}, { postes }).evolution.etiquettes, false);
});

// --- Version publique ------------------------------------------------------------------------------

/** Bloc public du jeu de SPEC-0003 CA-59 et CA-74 : 2026-09 non publié, base publique 8 mois écoulés, 4 restants. */
const META_CA59 = { ...META, periode: { premier: '2026-08', dernier: '2026-08' }, mois_non_publies: ['2026-09'] };
const BASE_PUBLIQUE = { annee_reference: 2026, mois_ecoules: 8, mois_restants: 4 };
const TABLE_CA59 = [OP('ARCURB', { annee_mois: '2026-08', pole: 'B.3.3.0', jh_interne: 3, jh_at: 0.5 })];

// SPEC-0007 CA-30 — M-15
test('en public, sur le jeu de SPEC-0003 CA-59 : pas de septembre, Prévision au rythme (8/12 mois), projection sur 8 et 4 mois', () => {
  const m = modele(TABLE_CA59, {}, { version: 'public', base: BASE_PUBLIQUE, meta: META_CA59 });
  assert.ok(!m.filtres.periode.some((o) => o.valeur === '2026-09' || o.libelle === 'Septembre 2026'), JSON.stringify(m.filtres.periode));
  assert.equal(norm(m.libelles.prevision), 'Prévision au rythme (8/12 mois)');
  assert.ok(norm(m.projection.indication).includes('(8 mois écoulés, 4 restants'), m.projection.indication);
  proche(pile(m, 'ARCURB').total, 3.5 + (3.5 / 8) * 4, 1e-6);
});

// SPEC-0007 CA-34
test('en public, budget, prévision, écart, colonnes de budget et projection sont affichés avec les mêmes valeurs qu’en nominatif', () => {
  const publique = JEU.map(({ id_collaborateur, nom, est_prestataire, ...reste }) => reste);
  const pub = modele(publique, {}, { version: 'public' });
  const nom = modele(JEU);
  assert.equal(norm(pub.tuiles.budget_total), norm(jh(180)));
  for (const t of ['budget_total', 'prevision', 'ecart']) assert.equal(norm(pub.tuiles[t]), norm(nom.tuiles[t]), t);
  for (const poste of ['ARCURB', 'ISGOVE', 'OPESEC', HORS_SOCLE]) assert.deepEqual(cellules(pub, poste).slice(5), cellules(nom, poste).slice(5), poste);
  assert.ok(pub.projection.piles.length > 0);
  assert.deepEqual(pub.projection.piles, nom.projection.piles);
});

// SPEC-0007 CA-35
test('titre : « État du consommé par OBC — 2026 » ; sans base de projection, sans année', () => {
  assert.equal(norm(modele(JEU).titre), 'État du consommé par OBC — 2026');
  assert.equal(norm(modele([], {}, { base: null }).titre), 'État du consommé par OBC');
});

// SPEC-0007 CA-36
test('prorata = mois_ecoules : seuls juillet à septembre présents, prévision « (9/12 mois) » 135,0, ARCURB 90,0', () => {
  const m = modele(JEU);
  assert.deepEqual(m.filtres.periode.slice(1).map((o) => o.valeur), ['2026-07', '2026-08', '2026-09'], 'précondition : trois mois de 2026');
  assert.equal(norm(m.libelles.prevision), 'Prévision au rythme (9/12 mois)');
  assert.equal(norm(m.tuiles.prevision), norm(jh(135)));
  assert.equal(cellules(m, 'ARCURB')[8], norm(jh(90)));
});

// SPEC-0007 CA-37
test('10 JH de plus sur OPESEC ou sur Hors Socle ne changent ni le Consommé (objets suivis) ni l’Écart', () => {
  for (const poste of ['OPESEC', HORS_SOCLE]) {
    const m = modele([...JEU, O(poste, { annee_mois: '2026-09', jh_interne: 10 })]);
    assert.equal(norm(m.tuiles.consomme_suivi), norm(jh(84)), poste);
    assert.equal(norm(m.tuiles.ecart), ecart(-51), poste);
  }
});

// SPEC-0007 CA-38
test('avec ARCDOC budgété sans consommé, la colonne Budget annuel validé totalise 210,0, égale à la tuile, quels que soient les filtres', () => {
  const postes = [budgete('ARCURB', 100, 20), budgete('ISGOVE', 60, 0), budgete('ARCDOC', 30, 0), nonBudgete('OPESEC'), HORS_SOCLE_REF];
  for (const etat of [{}, { periode: '2026-07' }, { periode: '2026-08' }, { periode: '2026-09' }, { pole: 'Z.9.9.9' }]) {
    const m = modele(JEU, etat, { postes });
    const somme = m.tableau.lignes.filter((l) => norm(l.cellules[7]) !== '—').reduce((s, l) => s + lireNombre(l.cellules[7]), 0);
    proche(somme, 210, 0.05);
    assert.equal(norm(m.tuiles.budget_total), norm(jh(210)), JSON.stringify(etat));
  }
});

// SPEC-0007 CA-39
test('mention des mois non publiés : en public et en cumul quand un mois antérieur au dernier publié manque ; absente sinon', () => {
  const meta = { ...META, periode: { premier: '2026-06', dernier: '2026-08' }, mois_non_publies: ['2026-07'] };
  const publique = [OP('ARCURB', { annee_mois: '2026-06', jh_interne: 2 }), OP('ARCURB', { annee_mois: '2026-08', jh_interne: 3 })];
  const opts = { version: 'public', base: BASE_PUBLIQUE, meta };
  assert.equal(norm(modele(publique, {}, opts).projection.mention_mois_non_publies), norm(MENTION_NON_PUBLIES));
  assert.equal(modele(publique, { periode: '2026-08' }, opts).projection.mention_mois_non_publies, null);
  const nominative = [O('ARCURB', { annee_mois: '2026-06' }), O('ARCURB', { annee_mois: '2026-07' }), O('ARCURB', { annee_mois: '2026-08' })];
  assert.equal(modele(nominative, {}, { base: BASE_PUBLIQUE }).projection.mention_mois_non_publies, null);
  assert.equal(modele(TABLE_CA59, {}, { version: 'public', base: BASE_PUBLIQUE, meta: META_CA59 }).projection.mention_mois_non_publies, null);
});

// SPEC-0007 CA-40
test('la projection a les piles ARCURB, ISGOVE et Projets hors socle, sans OPESEC, dont le tableau affiche pourtant la projection 6,7', () => {
  const m = modele(JEU);
  assert.deepEqual(m.projection.piles.map((p) => p.poste_obc), ['ARCURB', 'ISGOVE', HORS_SOCLE]);
  assert.equal(cellules(m, 'OPESEC')[4], norm(jh(6.7)));
});
