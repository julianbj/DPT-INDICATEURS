'use strict';
// SPEC-0006 : Vue Projet, vérifiée sur le modèle de vue (fonctions pures, ADR-0005).
// Interface appelée (etatInitialProjet, modeleProjet) : tests/js/README.md, section « Vue Projet ».
// Fonctionnalité non implémentée à l'écriture de ces tests : ils échouent tant que le code n'existe pas.

const test = require('node:test');
const assert = require('node:assert/strict');
const { affichage, moteur, ligne, lignePublique, donnees, jh, entier, lireNombre, META } = require('./outils');

const VIDE_TABLEAU = 'Aucun projet pour cette sélection.';
const AUCUN_TROUVE = 'Aucun projet trouvé.';
const VIDE_PANNEAU = 'Aucune ligne.';
const VIDE_REPARTITION = 'Aucune donnée pour cette sélection.';
const PLUSIEURS = 'plusieurs';

/** Texte comparable : espaces (y compris insécables) réduites, apostrophe typographique ramenée à « ' ». */
function norm(texte) {
  return String(texte).replace(/[\s  ]+/g, ' ').replace(/’/g, "'").trim();
}

function proche(reel, attendu, tolerance = 1e-9) {
  assert.ok(Math.abs(reel - attendu) <= tolerance, `${reel} ≠ ${attendu}`);
}

const L = (valeurs = {}) => ligne(valeurs);
const LP = (valeurs = {}) => lignePublique(valeurs);

/** Ligne d'un Parent de CDV, colonnes d'affichage calculées comme en Python (ordre_parent = numéro). */
const CDV = (n, valeurs = {}, fabrique = L) => {
  const parent = valeurs.parent ?? `${n} - Chaîne ${n}`;
  return fabrique({ cdv: n, groupe_activite: 'CDV', regroupement_departement: parent, ordre_regroupement: n, ordre_parent: n, ...valeurs, parent });
};

/** Ligne d'un Parent transverse (hors CDV). */
const TRANS = (parent, groupe, ordre, valeurs = {}, fabrique = L) =>
  fabrique({ parent, cdv: null, groupe_activite: groupe, regroupement_departement: groupe || 'Non classé', ordre_regroupement: ordre, ordre_parent: ordre, ...valeurs });

/** Ligne de projet `Hors Socle` (objet de coût = code projet), colonnes `est_projet` et `libelle_projet` posées. */
const HS = (code, libelle, valeurs = {}) => ({
  activite: `${code} - ${libelle}`,
  libelle_activite: libelle,
  libelle_projet: libelle,
  code_projet: code,
  cle_projet: code,
  categorie: 'Projets',
  est_projet: true,
  objet_cout: code,
  classification: 'Hors Socle',
  poste_obc: 'Hors Socle',
  ...valeurs,
});
/** Ligne de projet `PRARCH`. */
const PR = (code, libelle, valeurs = {}) => HS(code, libelle, { objet_cout: 'ARCH-PRARCH', classification: 'PRARCH', poste_obc: 'ARCH-PRARCH', ...valeurs });
/** Ligne de projet de classification vide. */
const SC = (code, libelle, valeurs = {}) => HS(code, libelle, { objet_cout: 'OBJ-1', classification: '', poste_obc: 'OBJ-1', ...valeurs });

/** Ligne `Activités projets terminés` dont l'activité commence par un code projet (exclue de la vue). */
const APT = (valeurs = {}) =>
  TRANS('Activités post projets', 'Activité post projets', 30, {
    activite: 'P21-138 Ancien projet',
    libelle_activite: 'Ancien projet',
    libelle_projet: 'Ancien projet',
    code_projet: 'P21-138',
    cle_projet: 'P21-138',
    categorie: 'Activités projets terminés',
    est_projet: false,
    ...valeurs,
  });

const PLANIF_VIDE = { nombre: 0, lignes: [] };

/** Ligne projet des indicateurs (SPEC-0002) : la vue lit `alerte`, `premiere_saisie`, `derniere_saisie` tels quels. */
function lp(cle, { premiere = '2000-01', derniere = '', alerte = '', code = cle.split(' ')[0] } = {}) {
  return { cle_projet: cle, code_projet: code, jh_par_mois: {}, premiere_saisie: premiere, derniere_saisie: derniere, alerte };
}

function dernierDe(table) {
  return table.reduce((m, l) => (l.annee_mois > m ? l.annee_mois : m), '');
}

/**
 * Indicateurs embarqués pour une table : une ligne projet par `cle_projet` des lignes de projet, neutre par
 * défaut (première saisie hors de la table, dernière saisie au dernier mois, aucune alerte), surchargée par
 * `projets[cle]`. Les valeurs ne sont jamais déduites de la table par la vue : elle les lit.
 */
function indicateursDe(table, { projets = {}, dernier = dernierDe(table), planif = PLANIF_VIDE } = {}) {
  const cles = [...new Set(table.filter((l) => l.est_projet && l.cle_projet).map((l) => l.cle_projet))];
  return {
    dernier_mois: dernier,
    lignes_projet: cles.map((c) => lp(c, { derniere: dernier, ...(projets[c] || {}) })),
    planif_sans_saisie: planif,
    base_projection_obc: null,
  };
}

function modele(table, etat = {}, { version = 'nominatif', effectifs = [], projets, dernier, planif, indicateurs, meta, moteurUtilise } = {}) {
  const { modeleProjet, etatInitialProjet } = affichage();
  const ind = indicateurs || indicateursDe(table, { projets, dernier, planif });
  const d = donnees(table, { version, effectifs, indicateurs: ind, meta: meta || META });
  return modeleProjet(d, { ...etatInitialProjet(), ...etat }, moteurUtilise || moteur());
}

function modeleDepartement(table, etat = {}, { version = 'nominatif', effectifs = [] } = {}) {
  const { modeleDepartement: m, etatInitialDepartement } = affichage();
  return m(donnees(table, { version, effectifs }), { ...etatInitialDepartement(), ...etat }, moteur());
}

function modeleCdv(table, etat = {}) {
  const { modeleCdv: m, etatInitialCdv } = affichage();
  return m(donnees(table), { ...etatInitialCdv(), ...etat }, moteur());
}

function totalLignes(lignes) {
  return lignes.reduce((s, l) => s + l.jh_interne + l.jh_at, 0);
}

function bloc(m, cle) {
  const b = m.tableau.blocs.find((x) => x.cle === cle);
  assert.ok(b, `bloc ${cle} absent : ${JSON.stringify(m.tableau.blocs.map((x) => x.cle))}`);
  return b;
}

function projetDe(m, parent, cle) {
  const b = bloc(m, parent);
  assert.ok(b.projets, `bloc ${parent} non déplié`);
  const p = b.projets.find((x) => x.cle === cle);
  assert.ok(p, `projet ${cle} absent du bloc ${parent} : ${JSON.stringify(b.projets.map((x) => x.cle))}`);
  return p;
}

/** Tous les blocs dépliés (chemins `[parent]`) pour une table. */
function tousDeplies(table) {
  return [...new Set(table.map((l) => l.parent))].map((p) => [p]);
}

function lignesPanneau(panneau) {
  return panneau.groupes ? panneau.groupes.flatMap((g) => g.lignes) : panneau.lignes;
}

function surlignes(segments) {
  return segments.filter((s) => s.surligne).map((s) => s.texte);
}

function texteSegments(segments) {
  return segments.map((s) => s.texte).join('');
}

/** Couleur de la palette CDV : `var(--cdv-n)` ou sa valeur hexadécimale. */
const HEX_CDV = { 1: '#7E9BC7', 2: '#F5AE7E', 3: '#7FD4BD', 4: '#F4A0C2', 5: '#FDD37F' };
function estCouleurCdv(couleur, n) {
  return couleur === `var(--cdv-${n})` || (HEX_CDV[n] !== undefined && String(couleur).toUpperCase() === HEX_CDV[n]);
}

/** Ton neutre (SPEC-0003 section 10) : celui de « Non classé », ou une variable `--neutre-…` de la feuille. */
function estNeutre(couleur) {
  return couleur === affichage().couleurGroupe('Non classé') || /^var\(--neutre-[\w-]+\)$/.test(String(couleur));
}

const COULEURS_HORS_SOCLE = ['#056B7D', 'VAR(--BLEU-PETROLE)', 'VAR(--SERIES-HORS-SOCLE)'];
const COULEURS_PRARCH = ['#FBAA00', 'VAR(--JAUNE)', 'VAR(--SERIES-PRARCH)'];
const CRITIQUE = 'var(--status-critical)';
// Révision du 2026-11-24 (SPEC-0006 CA-14, CA-57) : couleur commune aux deux tuiles d'alerte, définie par thème.
const TUILE_ALERTE = 'var(--tuile-alerte)';
const AVERTISSEMENT = 'var(--status-warning)';

function serie(repartition, libelle) {
  const s = repartition.series.find((x) => x.libelle === libelle);
  assert.ok(s, `série ${libelle} absente : ${JSON.stringify(repartition.series)}`);
  return s;
}

function tuilesNulles(m, { planif = '0' } = {}) {
  assert.equal(m.tuiles.projets, '0');
  for (const t of ['total_jh', 'jh_interne', 'jh_at']) assert.equal(m.tuiles[t], jh(0), t);
  assert.equal(m.tuiles.nouveautes, '0');
  assert.equal(m.tuiles.etudes, '0');
  assert.equal(norm(m.tuiles.etudes_jh), norm(`${jh(0)} JH`));
  assert.equal(m.tuiles.inactifs, '0');
  assert.equal(m.tuiles.planif, planif);
}

// --- Filtres ---------------------------------------------------------------------------------------

/** Table de CA-1 : trois Parents à lignes de projet (CDV 3 et 1, PIN-1 Instance), RI-4 Gouvernance sans. */
const T1 = [
  CDV(3, { parent: '3 - Data', ...HS('P26-104', 'Refonte'), annee_mois: '2026-09', pole: 'A.5.2.1' }),
  CDV(1, { parent: '1 - Socle', ...HS('P26-110', 'Socle'), annee_mois: '2026-08', pole: 'A.5.1.0' }),
  TRANS('PIN-1 Instance', 'PIN', 20, HS('P26-300', 'Run', { annee_mois: '2026-09' })),
  TRANS('RI-4 Gouvernance', 'Gouvernance du département', 40, { activite: 'Comité', annee_mois: '2026-09', jh_interne: 2 }),
];

// SPEC-0006 CA-1
test('filtre CDV : « Toutes les CDV » puis les Parents à lignes de projet, ordre ordre_parent, quels que soient les autres filtres', () => {
  for (const etat of [{}, { periode: '2026-09' }, { pole: 'A.5.2.1' }, { periode: '2026-08', pole: 'Z.9.9.9' }]) {
    const options = modele(T1, etat).filtres.cdv;
    assert.deepEqual(options.map((o) => o.libelle), ['Toutes les CDV', 'CDV 1', 'CDV 3', 'PIN-1 Instance'], JSON.stringify(etat));
    assert.deepEqual(options.map((o) => o.valeur), [null, '1 - Socle', '3 - Data', 'PIN-1 Instance'], JSON.stringify(etat));
    assert.ok(!options.some((o) => o.libelle === 'RI-4 Gouvernance' || o.valeur === 'RI-4 Gouvernance'));
    assert.ok(!options.some((o) => /sans cdv/i.test(o.libelle)));
  }
});

// SPEC-0006 CA-2
test('un Parent dont les seules lignes à code projet sont des Activités projets terminés n’est pas proposé', () => {
  const table = [...T1, APT({ jh_interne: 40 })];
  const options = modele(table).filtres.cdv;
  assert.ok(!options.some((o) => o.valeur === 'Activités post projets'), JSON.stringify(options));
  assert.equal(options.length, 4);
});

// SPEC-0006 CA-3
test('les filtres Période et Pôle OGUR proposent les mêmes options, dans le même ordre, que la Vue Département', () => {
  const tables = [
    // Table de SPEC-0004 CA-1 (mois sur deux années) et table de SPEC-0004 CA-3 (pôles triés segment par segment).
    [CDV(3, HS('P26-104', 'A', { annee_mois: '2027-01' })), CDV(3, HS('P26-104', 'A', { annee_mois: '2026-11' })), CDV(3, { annee_mois: '2026-12' })],
    [CDV(3, HS('P26-104', 'A', { pole: 'A.5.10.0' })), CDV(3, { pole: 'A.5.2.1' }), CDV(3, HS('P26-105', 'B', { pole: 'A.5.0.0' }))],
  ];
  for (const table of tables) {
    const projet = modele(table);
    const dep = modeleDepartement(table);
    assert.deepEqual(projet.filtres.periode, dep.filtres.periode);
    assert.deepEqual(projet.filtres.pole, dep.filtres.pole);
  }
  assert.deepEqual(modele(tables[0]).filtres.periode.map((o) => o.libelle), ['Tous les mois (cumulé)', 'Novembre 2026', 'Décembre 2026', 'Janvier 2027']);
  assert.deepEqual(modele(tables[1]).filtres.pole.map((o) => o.libelle), ['Tous les pôles OGUR', 'A.5.0.0', 'A.5.2.1', 'A.5.10.0']);

  // Version publique : mêmes règles (libellés publics, « Autres pôles » en dernier, jamais le libellé vide).
  const publique = [
    CDV(3, HS('P26-104', 'A', { annee_mois: '2026-08', pole: 'Autres pôles' }), LP),
    CDV(3, { annee_mois: '2026-08', pole: 'A.5.1.0' }, LP),
    CDV(3, { annee_mois: '2026-09', pole: '' }, LP),
  ];
  const opts = { version: 'public', effectifs: [] };
  const options = modele(publique, {}, opts).filtres.pole;
  assert.deepEqual(options, modeleDepartement(publique, {}, opts).filtres.pole);
  assert.ok(options.every((o) => o.valeur !== '' && norm(o.libelle) !== ''), JSON.stringify(options));
});

// SPEC-0006 CA-4
test('état initial : toutes les CDV, tous les mois, tous les pôles, aucun badge, panneaux fermés, blocs repliés, recherche vide', () => {
  const { etatInitialProjet } = affichage();
  assert.deepEqual(etatInitialProjet(), { cdv: null, periode: null, pole: null, panneaux: [], panneaux_deplies: [], deplies: [], tri: {}, recherche: '' });
  const m = modele(T1, {}, { planif: { nombre: 1, lignes: [{ wbs: '1.1', libelle: 'Tâche', code: 'OPC-1', objet_cout: 'ARCURB', rattachement: 'Programme' }] } });
  assert.equal(m.filtres.cdv[0].libelle, 'Toutes les CDV');
  assert.equal(m.filtres.periode[0].libelle, 'Tous les mois (cumulé)');
  assert.equal(m.filtres.pole[0].libelle, 'Tous les pôles OGUR');
  assert.equal(m.badge, null);
  assert.deepEqual(m.panneaux, { nouveautes: null, etudes: null, inactifs: null, planif: null });
  assert.ok(m.tableau.blocs.length >= 3);
  for (const b of m.tableau.blocs) {
    assert.equal(b.deplie, false, b.cle);
    assert.ok(!b.projets, `${b.cle} : aucun projet affiché à l'état initial`);
  }
  assert.equal(m.tableau.compteur, null);
});

/** Table de CA-5 : trois Parents à lignes de projet, une ligne hors projet ; totaux 3 - Data 17, CDV 4 7, PIN 4. */
const T5 = [
  CDV(3, { parent: '3 - Data', ...HS('P26-104', 'Refonte', { annee_mois: '2026-08', jh_interne: 10, jh_at: 2 }) }),
  CDV(3, { parent: '3 - Data', ...PR('P26-105', 'Cadrage', { annee_mois: '2026-09', jh_interne: 5 }) }),
  CDV(4, { parent: '4 - Quatre', ...HS('P26-200', 'Migration', { annee_mois: '2026-09', jh_interne: 7 }) }),
  TRANS('PIN-1 Instance', 'PIN', 20, PR('P26-300', 'Run', { annee_mois: '2026-08', jh_interne: 3, jh_at: 1 })),
  TRANS('PIN-1 Instance', 'PIN', 20, { activite: 'Animation', annee_mois: '2026-09', jh_interne: 50 }),
];
const T5_PROJETS = { 'P26-200': { premiere: '2026-09' }, 'P26-300': { alerte: 'inactif', derniere: '2026-05' } };
const T5_PLANIF = { nombre: 4, lignes: ['A', 'B', 'C', 'D'].map((x) => ({ wbs: x, libelle: `Tâche ${x}`, code: `OPC-${x}`, objet_cout: 'ARCURB', rattachement: 'Programme' })) };

// SPEC-0006 CA-5
test('avec « CDV 3 », tuiles (sauf planif), répartitions, graphiques par mois et tableau ne portent que sur ce Parent', () => {
  const opts = { projets: T5_PROJETS, planif: T5_PLANIF };
  const m = modele(T5, { cdv: '3 - Data', deplies: tousDeplies(T5) }, opts);
  const lignes = T5.filter((l) => l.parent === '3 - Data' && l.est_projet);
  assert.equal(m.tuiles.total_jh, jh(totalLignes(lignes)));
  assert.equal(m.tuiles.projets, entier(2));
  assert.equal(m.tuiles.nouveautes, '0', 'la nouveauté P26-200 est sous CDV 4');
  assert.equal(m.tuiles.inactifs, '0', 'le projet inactif P26-300 est sous PIN-1 Instance');
  assert.equal(m.tuiles.planif, entier(4), 'Sans aucune saisie (planif) ne dépend pas du filtre CDV');
  assert.equal(m.repartitions.mode, 'projet');
  assert.deepEqual(m.repartitions.consomme.barres.map((b) => b.cle).sort(), ['P26-104', 'P26-105']);
  proche(m.repartitions.consomme.barres.reduce((s, b) => s + b.jh_interne + b.jh_at, 0), 17);
  proche(m.consomme_mois.barres.reduce((s, b) => s + b.jh_interne + b.jh_at, 0), 17);
  const actifs = Object.fromEntries(m.projets_actifs_mois.barres.map((b) => [b.annee_mois, [b.hors_socle, b.prarch]]));
  assert.deepEqual(actifs, { '2026-08': [1, 0], '2026-09': [0, 1] });
  assert.deepEqual(m.tableau.blocs.map((b) => b.cle), ['3 - Data']);

  // La somme des Total JH de chaque option du filtre CDV est égale au Total JH de « Toutes les CDV ».
  const tous = modele(T5, {}, opts);
  const options = tous.filtres.cdv.filter((o) => o.valeur !== null);
  assert.equal(options.length, 3);
  const somme = options.reduce((s, o) => s + lireNombre(modele(T5, { cdv: o.valeur }, opts).tuiles.total_jh), 0);
  proche(somme, lireNombre(tous.tuiles.total_jh), 0.05);
  proche(lireNombre(tous.tuiles.total_jh), 28, 0.05);
});

const A521 = 'A.5.2.1';
const A500 = 'A.5.0.0';
/** Table de CA-6 : un projet sur deux mois et deux pôles, un projet d'août seul, un projet d'un autre pôle, une étude. */
const T6 = [
  CDV(3, HS('P26-104', 'Refonte', { annee_mois: '2026-09', pole: A521, jh_interne: 4 })),
  CDV(3, HS('P26-104', 'Refonte', { annee_mois: '2026-08', pole: A521, jh_interne: 6 })),
  CDV(3, HS('P26-104', 'Refonte', { annee_mois: '2026-09', pole: A500, jh_interne: 8 })),
  CDV(3, PR('P26-105', 'Cadrage', { annee_mois: '2026-08', pole: A521, jh_interne: 2 })),
  CDV(3, PR('P26-106', 'Autre pôle', { annee_mois: '2026-09', pole: A500, jh_interne: 3 })),
  CDV(3, { activite: '1-3 Étude A', etude: '1-3 Étude A', annee_mois: '2026-09', pole: A521, jh_interne: 1.5 }),
  CDV(3, { activite: '1-3 Étude A', etude: '1-3 Étude A', annee_mois: '2026-08', pole: A521, jh_interne: 10 }),
];
const T6_PROJETS = { 'P26-105': { alerte: 'inactif', derniere: '2026-05' }, 'P26-106': { alerte: 'inactif', derniere: '2026-05' } };

// SPEC-0006 CA-6
test('avec un mois et un pôle : tuiles, répartitions et colonnes JH filtrées ; graphiques par mois, Inactifs et projets listés sur le cumul du pôle', () => {
  const B = '3 - Chaîne 3';
  const m = modele(T6, { periode: '2026-09', pole: A521, deplies: [[B]] }, { projets: T6_PROJETS });
  assert.equal(m.tuiles.projets, entier(1));
  assert.equal(m.tuiles.total_jh, jh(4));
  assert.equal(m.tuiles.jh_interne, jh(4));
  assert.equal(m.tuiles.jh_at, jh(0));
  assert.equal(m.tuiles.etudes, entier(1));
  assert.equal(norm(m.tuiles.etudes_jh), norm(`${jh(1.5)} JH`));
  assert.equal(m.repartitions.mode, 'classification');
  assert.equal(serie(m.repartitions.nombre, 'Hors Socle').valeur, 1);
  assert.equal(serie(m.repartitions.nombre, 'PRARCH').valeur, 0);
  proche(serie(m.repartitions.consomme, 'Hors Socle').valeur, 4);
  // Tableau : les projets du cumul de ce pôle (P26-105, d'août, reste listé à 0), JH du mois et du pôle.
  assert.deepEqual(bloc(m, B).projets.map((p) => p.cle).sort(), ['P26-104', 'P26-105']);
  proche(projetDe(m, B, 'P26-104').total, 4);
  proche(projetDe(m, B, 'P26-105').total, 0);
  // Graphiques par mois : tous les mois, pour ce pôle.
  assert.deepEqual(m.consomme_mois.barres.map((b) => [b.annee_mois, b.jh_interne + b.jh_at]), [['2026-08', 8], ['2026-09', 4]]);
  assert.deepEqual(m.projets_actifs_mois.barres.map((b) => [b.annee_mois, b.hors_socle, b.prarch]), [['2026-08', 1, 1], ['2026-09', 1, 0]]);
  // Inactifs : celle du cumul pour ce pôle (P26-106 n'a de ligne que sous A.5.0.0).
  assert.equal(m.tuiles.inactifs, entier(1));
  assert.equal(modele(T6, { pole: A521 }, { projets: T6_PROJETS }).tuiles.inactifs, entier(1));
  assert.equal(modele(T6, {}, { projets: T6_PROJETS }).tuiles.inactifs, entier(2));
});

// SPEC-0006 CA-8
test('indication sous les filtres : cumul sur les N mois, ou mois sélectionné avec les graphiques par mois sur toute la période', () => {
  const table = ['2026-07', '2026-08', '2026-09'].map((annee_mois) => CDV(3, HS('P26-104', 'A', { annee_mois })));
  assert.equal(norm(modele(table).indication), 'Chiffres cumulés sur les 3 mois disponibles.');
  assert.equal(norm(modele(table, { periode: '2026-08' }).indication), 'Chiffres du mois sélectionné uniquement (les graphiques par mois restent sur toute la période).');
});

// SPEC-0006 CA-9
test('badge : libellé de l’option sur la couleur de la CDV ou du groupe ; aucun avec « Toutes les CDV »', () => {
  const cdv3 = modele(T1, { cdv: '3 - Data' }).badge;
  assert.equal(cdv3.libelle, 'CDV 3');
  assert.equal(cdv3.couleur, 'var(--cdv-3)');
  const pin = modele(T1, { cdv: 'PIN-1 Instance' }).badge;
  assert.equal(pin.libelle, 'PIN-1 Instance');
  // Couleur du groupe PIN : même règle que l'en-tête de bloc de la Vue CDV (SPEC-0005 section 7).
  const fondCdv = modeleCdv(T1, { regroupements: 'tous' }).tableau.blocs.find((b) => b.cle === 'PIN-1 Instance').fond;
  assert.equal(pin.couleur, fondCdv);
  assert.ok(!estNeutre(pin.couleur), pin.couleur);
  assert.equal(modele(T1, { cdv: null }).badge, null);
});

// --- Tuiles ----------------------------------------------------------------------------------------

// SPEC-0006 CA-10
test('tuiles Projets distincts, Total JH, JH interne, JH AT ; Lot 1 et Lot 2 comptent pour un ; les Activités projets terminés n’entrent nulle part', () => {
  const table = [
    CDV(3, HS('P26-104', 'Lot 1', { activite: 'P26-104 Lot 1', libelle_projet: 'Lot 2', jh_interne: 3, jh_at: 1 })),
    CDV(3, HS('P26-104', 'Lot 2', { activite: 'P26-104 Lot 2', libelle_projet: 'Lot 2', jh_interne: 5 })),
    CDV(3, PR('P26-105', 'Cadrage', { jh_interne: 2, jh_at: 0.5 })),
    CDV(3, { activite: 'Veille', jh_interne: 40 }),
    APT({ jh_interne: 100, jh_at: 7 }),
  ];
  const m = modele(table, { deplies: tousDeplies(table) });
  assert.equal(m.tuiles.projets, entier(2));
  assert.equal(m.tuiles.total_jh, jh(11.5));
  assert.equal(m.tuiles.jh_interne, jh(10));
  assert.equal(m.tuiles.jh_at, jh(1.5));
  assert.ok(!m.tableau.blocs.some((b) => b.cle === 'Activités post projets'), 'aucun bloc pour les Activités projets terminés');
  const projets = m.tableau.blocs.flatMap((b) => b.projets || []).map((p) => p.cle);
  assert.ok(!projets.includes('P21-138'), JSON.stringify(projets));
  proche(serie(m.repartitions.consomme, 'Hors Socle').valeur + serie(m.repartitions.consomme, 'PRARCH').valeur, 11.5);
  proche(m.consomme_mois.barres.reduce((s, b) => s + b.jh_interne + b.jh_at, 0), 11.5);
});

// SPEC-0005 CA-43
// La ligne `Activités projets terminés` relève du groupe « Activité post projets », transverse (`cdv` vide) : pour
// qu'elle soit dans la sélection de la Vue CDV, le filtre Regroupements est mis à « Tous ».
test('Vue CDV « Projets uniquement » : une ligne Activités projets terminés de code P26-104 compte ; la Vue Projet l’écarte', () => {
  const table = [
    CDV(3, HS('P26-105', 'Cadrage', { jh_interne: 2 })),
    APT({ activite: 'P26-104 Refonte portail', libelle_activite: 'Refonte portail', libelle_projet: 'Refonte portail', code_projet: 'P26-104', cle_projet: 'P26-104', jh_interne: 4 }),
  ];
  const cdv = modeleCdv(table, { perimetre: 'projets', regroupements: 'tous', deplies: tousDeplies(table) });
  assert.equal(cdv.libelles.activites, 'Projets distincts');
  assert.equal(cdv.tuiles.activites, entier(2), 'P26-104 et P26-105');
  assert.equal(cdv.tuiles.total_jh, jh(6));
  const blocApt = bloc(cdv, 'Activités post projets');
  assert.ok((blocApt.activites || []).some((a) => a.cle === 'P26-104 Refonte portail'), JSON.stringify(blocApt.activites));

  const projet = modele(table, { deplies: tousDeplies(table) });
  assert.equal(projet.tuiles.projets, entier(1));
  assert.equal(projet.tuiles.total_jh, jh(2));
  const projets = projet.tableau.blocs.flatMap((b) => b.projets || []).map((p) => p.cle);
  assert.ok(!projets.includes('P26-104'), JSON.stringify(projets));
});

/** Table de CA-11 : deux projets de première saisie 2026-09, un de première saisie 2026-08. */
const T11 = [
  CDV(3, HS('P26-101', 'Alpha', { annee_mois: '2026-09' })),
  CDV(3, HS('P26-102', 'Beta', { annee_mois: '2026-09' })),
  CDV(3, HS('P26-103', 'Gamma', { annee_mois: '2026-08' })),
  CDV(3, HS('P26-103', 'Gamma', { annee_mois: '2026-09' })),
];
const T11_PROJETS = { 'P26-101': { premiere: '2026-09' }, 'P26-102': { premiere: '2026-09' }, 'P26-103': { premiere: '2026-08' } };

// SPEC-0006 CA-11
test('Nouveautés : mois de référence = dernier mois en cumul, mois choisi sinon ; libellé avec l’année', () => {
  const cumul = modele(T11, {}, { projets: T11_PROJETS, dernier: '2026-09' });
  assert.equal(norm(cumul.libelles.nouveautes), 'Nouveautés — Septembre 2026');
  assert.equal(cumul.tuiles.nouveautes, entier(2));
  const aout = modele(T11, { periode: '2026-08' }, { projets: T11_PROJETS, dernier: '2026-09' });
  assert.equal(norm(aout.libelles.nouveautes), 'Nouveautés — Août 2026');
  assert.equal(aout.tuiles.nouveautes, entier(1));
});

// SPEC-0006 CA-12
test('une nouveauté du seul pôle A.5.2.1 compte avec tous les pôles et avec A.5.2.1, pas avec A.5.0.0', () => {
  const table = [
    CDV(3, HS('P26-101', 'Alpha', { annee_mois: '2026-09', pole: A521 })),
    CDV(3, HS('P26-102', 'Ancien', { annee_mois: '2026-09', pole: A500 })),
  ];
  const opts = { projets: { 'P26-101': { premiere: '2026-09' } }, dernier: '2026-09' };
  assert.equal(modele(table, {}, opts).tuiles.nouveautes, entier(1));
  assert.equal(modele(table, { pole: A521 }, opts).tuiles.nouveautes, entier(1));
  assert.equal(modele(table, { pole: A500 }, opts).tuiles.nouveautes, entier(0));
});

// SPEC-0006 CA-13
test('Études distinctes : nombre de valeurs non vides de etude et somme de leurs JH, toutes catégories confondues', () => {
  const table = [
    CDV(3, { activite: '1-3 Étude A', etude: '1-3 Étude A', jh_interne: 3 }),
    CDV(3, { activite: '1-3 Étude A', etude: '1-3 Étude A', jh_interne: 0.5, jh_at: 0.5 }),
    CDV(4, { activite: '2-3 Étude B', etude: '2-3 Étude B', categorie: 'Autres activités', jh_interne: 6 }),
    TRANS('PIN-1 Instance', 'PIN', 20, { activite: '5-3 Étude C', etude: '5-3 Étude C', jh_at: 2.5, jh_interne: 0 }),
    CDV(3, { activite: 'Veille', etude: '', jh_interne: 10 }),
    CDV(3, HS('P26-104', 'Refonte', { jh_interne: 7 })),
  ];
  const m = modele(table);
  assert.equal(m.tuiles.etudes, entier(3));
  assert.equal(norm(m.tuiles.etudes_jh), norm(`${jh(12.5)} JH`));
});

/** Table de CA-14 : deux projets inactifs sous CDV 3, un sous CDV 4, un projet actif. */
const T14 = [
  CDV(3, { parent: '3 - Data', ...HS('P26-300', 'Ancien A', { annee_mois: '2026-07' }) }),
  CDV(3, { parent: '3 - Data', ...HS('P26-301', 'Ancien B', { annee_mois: '2026-08' }) }),
  CDV(4, { parent: '4 - Quatre', ...HS('P26-302', 'Ancien C', { annee_mois: '2026-07' }) }),
  CDV(3, { parent: '3 - Data', ...HS('P26-104', 'Actif', { annee_mois: '2026-09' }) }),
];
const T14_PROJETS = {
  'P26-300': { alerte: 'inactif', derniere: '2026-05' },
  'P26-301': { alerte: 'inactif', derniere: '2026-06' },
  'P26-302': { alerte: 'inactif', derniere: '2026-04' },
};

// SPEC-0006 CA-14
test('Inactifs depuis 3 mois+ : projets d’alerte inactif de la sélection CDV et pôle, indépendants de la période ; couleur --tuile-alerte si non nul', () => {
  const opts = { projets: T14_PROJETS };
  for (const periode of [null, '2026-07', '2026-08', '2026-09']) {
    const m = modele(T14, { periode }, opts);
    assert.equal(m.tuiles.inactifs, entier(3), String(periode));
    assert.equal(m.couleurs.inactifs, TUILE_ALERTE, String(periode));
    assert.equal(modele(T14, { periode, cdv: '3 - Data' }, opts).tuiles.inactifs, entier(2), String(periode));
  }
  const sans = modele(T14, {}, { projets: {} });
  assert.equal(sans.tuiles.inactifs, '0');
  assert.equal(sans.couleurs.inactifs, null, 'couleur ordinaire à 0');
});

// SPEC-0006 CA-15
test('Sans aucune saisie (planif) : le nombre de la liste, quels que soient la CDV, la période et le pôle', () => {
  const planif = { nombre: 4, lignes: T5_PLANIF.lignes };
  for (const etat of [{}, { cdv: '3 - Data' }, { periode: '2026-08' }, { pole: 'Z.9.9.9' }, { cdv: 'PIN-1 Instance', periode: '2026-09', pole: 'A.5.1.0' }]) {
    const m = modele(T5, etat, { planif });
    assert.equal(m.tuiles.planif, entier(4), JSON.stringify(etat));
    // Révision du 2026-11-24 (SPEC-0006 section 3, CA-57) : même couleur que la tuile Inactifs.
    assert.equal(m.couleurs.planif, TUILE_ALERTE, JSON.stringify(etat));
  }
  assert.equal(modele(T5, {}, { planif: PLANIF_VIDE }).couleurs.planif, null);
});

// SPEC-0006 CA-57
test('tuiles d’alerte : Inactifs et Sans aucune saisie (planif) portent var(--tuile-alerte) si non nulles, la couleur ordinaire à 0', () => {
  const planif = { nombre: 2, lignes: T5_PLANIF.lignes.slice(0, 2) };
  const m = modele(T14, {}, { projets: T14_PROJETS, planif });
  assert.equal(m.couleurs.inactifs, TUILE_ALERTE);
  assert.equal(m.couleurs.planif, TUILE_ALERTE);
  assert.notEqual(m.couleurs.inactifs, CRITIQUE);
  const zero = modele(T14, {}, { projets: {}, planif: PLANIF_VIDE });
  assert.equal(zero.couleurs.inactifs, null);
  assert.equal(zero.couleurs.planif, null);
});

// SPEC-0006 CA-16
test('table vide : Nouveautés sans mois et à 0, toutes les autres tuiles à 0', () => {
  const m = modele([], {}, { indicateurs: { dernier_mois: '', lignes_projet: [], planif_sans_saisie: PLANIF_VIDE, base_projection_obc: null } });
  assert.equal(norm(m.libelles.nouveautes), 'Nouveautés');
  tuilesNulles(m);
  assert.equal(norm(m.tableau.message), VIDE_TABLEAU);
});

// --- Panneaux --------------------------------------------------------------------------------------

// SPEC-0006 CA-17
test('les quatre panneaux sont indépendants : Nouveautés, Études et Inactifs ouverts ensemble, Sans aucune saisie fermé', () => {
  const m = modele(T14, { panneaux: ['inactifs', 'nouveautes', 'etudes'] }, { projets: T14_PROJETS });
  assert.ok(m.panneaux.inactifs, 'Inactifs ouvert');
  assert.ok(m.panneaux.nouveautes, 'Nouveautés ouvert');
  assert.ok(m.panneaux.etudes, 'Études ouvert');
  assert.equal(m.panneaux.planif, null);
  assert.equal(norm(m.panneaux.inactifs.titre), 'Inactifs depuis 3 mois+');
  assert.equal(modele(T14, { panneaux: ['nouveautes'] }, { projets: T14_PROJETS }).panneaux.inactifs, null);
});

/** Table de CA-18 : nouveautés de 2026-09 sous CDV 1, CDV 3, PIN-1 Instance et sous deux Parents. */
const T18 = [
  CDV(3, { parent: '3 - Data', ...HS('P26-104', 'Refonte', { annee_mois: '2026-09', jh_interne: 4, jh_at: 1 }) }),
  CDV(1, { parent: '1 - Socle', ...HS('P26-110', 'Socle', { annee_mois: '2026-09', jh_interne: 2 }) }),
  CDV(1, { parent: '1 - Socle', ...HS('P26-105', 'Cadrage', { annee_mois: '2026-09', jh_interne: 1 }) }),
  CDV(1, { parent: '1 - Socle', ...HS('P26-120', 'Partagé', { annee_mois: '2026-09', jh_interne: 1 }) }),
  CDV(3, { parent: '3 - Data', ...HS('P26-120', 'Partagé', { annee_mois: '2026-09', jh_interne: 2 }) }),
  TRANS('PIN-1 Instance', 'PIN', 20, HS('P26-130', 'Run', { annee_mois: '2026-09', jh_interne: 3 })),
  CDV(1, { parent: '1 - Socle', ...HS('P26-140', 'Ancien', { annee_mois: '2026-08', jh_interne: 5 }) }),
  CDV(1, { parent: '1 - Socle', ...HS('P26-140', 'Ancien', { annee_mois: '2026-09', jh_interne: 1 }) }),
];
const T18_PROJETS = {
  'P26-104': { premiere: '2026-09' },
  'P26-110': { premiere: '2026-09' },
  'P26-105': { premiere: '2026-09' },
  'P26-120': { premiere: '2026-09' },
  'P26-130': { premiere: '2026-09' },
  'P26-140': { premiere: '2026-08' },
};

// SPEC-0006 CA-18
test('panneau Nouveautés : une ligne par projet compté, colonnes attendues, groupes par Rattachement colorés, « plusieurs » en dernier', () => {
  const m = modele(T18, { panneaux: ['nouveautes'] }, { projets: T18_PROJETS, dernier: '2026-09' });
  const panneau = m.panneaux.nouveautes;
  assert.equal(norm(panneau.titre), 'Nouveautés — Septembre 2026');
  assert.equal(lignesPanneau(panneau).length, lireNombre(m.tuiles.nouveautes), 'autant de lignes que la tuile');
  assert.deepEqual(panneau.groupes.map((g) => g.libelle), ['CDV 1', 'CDV 3', 'PIN-1 Instance', PLUSIEURS]);
  assert.deepEqual(panneau.groupes[0].lignes.map((l) => l.cle), ['P26-105', 'P26-110'], 'ordre de cle_projet dans un groupe');
  assert.ok(estCouleurCdv(panneau.groupes[0].fond, 1), panneau.groupes[0].fond);
  assert.ok(estCouleurCdv(panneau.groupes[1].fond, 3), panneau.groupes[1].fond);
  const fondPin = modeleCdv(T18, { regroupements: 'tous' }).tableau.blocs.find((b) => b.cle === 'PIN-1 Instance').fond;
  assert.equal(panneau.groupes[2].fond, fondPin);
  assert.ok(estNeutre(panneau.groupes[3].fond), panneau.groupes[3].fond);
  const refonte = panneau.groupes[1].lignes[0];
  assert.equal(refonte.code, 'P26-104');
  assert.equal(refonte.projet, 'Refonte');
  assert.equal(refonte.rattachement, 'CDV 3');
  assert.equal(refonte.objet_cout, 'P26-104');
  proche(refonte.jh, 5);
  const partage = panneau.groupes[3].lignes[0];
  assert.equal(partage.cle, 'P26-120');
  assert.equal(partage.rattachement, PLUSIEURS);
  proche(partage.jh, 3);
});

// SPEC-0006 CA-19
test('panneau Études : « plusieurs » pour une étude sous deux Parents, tri par JH décroissant, somme égale à la tuile', () => {
  const table = [
    CDV(3, { parent: '3 - Data', activite: '1-3 Étude X', etude: '1-3 Étude X', objet_cout: 'ARCURB', jh_interne: 2 }),
    TRANS('PIN-1 Instance', 'PIN', 20, { activite: '1-3 Étude X', etude: '1-3 Étude X', objet_cout: 'ISGOVE', jh_interne: 3 }),
    CDV(3, { parent: '3 - Data', activite: '2-3 Étude Y', etude: '2-3 Étude Y', objet_cout: 'ARCURB', jh_interne: 7 }),
    CDV(3, { parent: '3 - Data', activite: '4-3 Étude Z', etude: '4-3 Étude Z', objet_cout: '', jh_interne: 1 }),
  ];
  const m = modele(table, { panneaux: ['etudes'] });
  const lignes = m.panneaux.etudes.lignes;
  assert.deepEqual(lignes.map((l) => l.cle), ['2-3 Étude Y', '1-3 Étude X', '4-3 Étude Z']);
  const x = lignes[1];
  assert.equal(x.libelle, '1-3 Étude X');
  assert.equal(x.rattachement, PLUSIEURS);
  assert.equal(x.objet_cout, PLUSIEURS);
  proche(x.jh, 5);
  assert.equal(lignes[0].rattachement, 'CDV 3');
  assert.equal(lignes[2].objet_cout, '—', 'cellule vide : « — »');
  proche(lignes.reduce((s, l) => s + l.jh, 0), lireNombre(norm(m.tuiles.etudes_jh).replace(/ JH$/, '')), 0.05);
  assert.equal(m.panneaux.etudes.alerte, null);
});

// SPEC-0006 CA-20
test('panneau Inactifs (dernière saisie « Juin 2026 ») et panneau Sans aucune saisie (planif) dans l’ordre de la liste, « — » si vide', () => {
  const table = [CDV(3, { parent: '3 - Data', ...HS('P26-300', 'Ancien', { annee_mois: '2026-06' }) }), CDV(3, { parent: '3 - Data', ...HS('P26-104', 'Actif', { annee_mois: '2026-09' }) })];
  const planif = {
    nombre: 3,
    lignes: [
      { wbs: '3.1', libelle: 'Tâche orpheline', code: 'OPC-031', objet_cout: '', rattachement: '' },
      { wbs: '1.1', libelle: 'Tâche alpha un', code: 'OPC-011', objet_cout: 'ARCURB', rattachement: 'Programme Alpha' },
      { wbs: '2.1', libelle: 'Tâche beta un', code: '', objet_cout: 'ARCH-PRARCH', rattachement: 'Programme Beta' },
    ],
  };
  const m = modele(table, { panneaux: ['inactifs', 'planif'] }, { projets: { 'P26-300': { alerte: 'inactif', derniere: '2026-06' } }, planif });
  assert.deepEqual(m.panneaux.inactifs.lignes.map((l) => ({ projet: l.projet, code: l.code, objet_cout: l.objet_cout, rattachement: l.rattachement, derniere_saisie: l.derniere_saisie })), [
    { projet: 'Ancien', code: 'P26-300', objet_cout: 'P26-300', rattachement: 'CDV 3', derniere_saisie: 'Juin 2026' },
  ]);
  assert.deepEqual(m.panneaux.planif.lignes.map((l) => [l.code, l.libelle, l.objet_cout, l.rattachement]), [
    ['OPC-031', 'Tâche orpheline', '—', '—'],
    ['OPC-011', 'Tâche alpha un', 'ARCURB', 'Programme Alpha'],
    ['—', 'Tâche beta un', 'ARCH-PRARCH', 'Programme Beta'],
  ]);
  for (const l of m.panneaux.planif.lignes) assert.ok(!l.depliable, 'jamais dépliable');
});

const ALPHA = { id_collaborateur: 'qaa_0001', nom: 'Fictif, Alpha' };
const BETA = { id_collaborateur: 'qbb_0002', nom: 'Fictif, Beta' };
const GAMMA = { id_collaborateur: 'qcc_0003', nom: 'Fictif, Gamma' };
const DELTA = { id_collaborateur: 'qdd_0004', nom: 'Fictif, Delta' };

// SPEC-0006 CA-21
test('nominatif : déplier un projet inactif affiche ses collaborateurs de tous les mois, du pôle choisi, par Total JH décroissant', () => {
  const P = '3 - Data';
  const table = [
    CDV(3, { parent: P, ...HS('P26-300', 'Ancien', { ...ALPHA, annee_mois: '2026-06', pole: A521, jh_interne: 1 }) }),
    CDV(3, { parent: P, ...HS('P26-300', 'Ancien', { ...ALPHA, annee_mois: '2026-07', pole: A521, jh_interne: 1 }) }),
    CDV(3, { parent: P, ...HS('P26-300', 'Ancien', { ...BETA, annee_mois: '2026-06', pole: A521, jh_interne: 5 }) }),
    CDV(3, { parent: P, ...HS('P26-300', 'Ancien', { ...GAMMA, annee_mois: '2026-07', pole: A500, jh_interne: 30 }) }),
    CDV(3, { parent: P, ...HS('P26-300', 'Ancien', { ...DELTA, annee_mois: '2026-07', pole: A521, jh_interne: 0 }) }),
    CDV(3, { parent: P, ...HS('P26-104', 'Actif', { ...ALPHA, annee_mois: '2026-09', pole: A521, jh_interne: 2 }) }),
  ];
  const etat = { periode: '2026-09', pole: A521, panneaux: ['inactifs'], panneaux_deplies: [['inactifs', 'P26-300']] };
  const m = modele(table, etat, { projets: { 'P26-300': { alerte: 'inactif', derniere: '2026-07' } } });
  const ligneInactif = m.panneaux.inactifs.lignes.find((l) => l.cle === 'P26-300');
  assert.equal(ligneInactif.depliable, true);
  assert.equal(ligneInactif.deplie, true);
  assert.deepEqual(ligneInactif.collaborateurs.map((c) => c.id_collaborateur), ['qbb_0002', 'qaa_0001']);
  const [beta, alpha] = ligneInactif.collaborateurs;
  proche(beta.total, 5);
  proche(alpha.total, 2);
  assert.equal(beta.nom, 'Fictif, Beta');
  assert.ok(alpha.pole.includes(A521), alpha.pole);
  assert.equal(alpha.derniere_saisie, 'Juillet 2026');
  assert.equal(beta.derniere_saisie, 'Juin 2026');
});

// SPEC-0006 CA-22
test('nominatif : déplier une étude affiche ses collaborateurs non nuls avec une colonne par mois affiché ; somme égale à l’étude', () => {
  const E = '1-3 Étude X';
  const table = [
    CDV(3, { activite: E, etude: E, ...ALPHA, annee_mois: '2026-08', jh_interne: 2 }),
    CDV(3, { activite: E, etude: E, ...ALPHA, annee_mois: '2026-09', jh_interne: 1 }),
    CDV(3, { activite: E, etude: E, ...BETA, annee_mois: '2026-09', jh_interne: 3, jh_at: 1 }),
    CDV(3, { activite: E, etude: E, ...GAMMA, annee_mois: '2026-09', jh_interne: 0 }),
  ];
  const etat = { panneaux: ['etudes'], panneaux_deplies: [['etudes', E]] };
  const m = modele(table, etat);
  assert.deepEqual(m.panneaux.etudes.mois, ['2026-08', '2026-09']);
  const etude = m.panneaux.etudes.lignes.find((l) => l.cle === E);
  assert.equal(etude.deplie, true);
  assert.deepEqual(etude.collaborateurs.map((c) => c.id_collaborateur), ['qbb_0002', 'qaa_0001']);
  const [beta, alpha] = etude.collaborateurs;
  assert.equal(beta.mois['2026-08'], '–');
  assert.equal(alpha.mois['2026-08'], jh(2));
  assert.equal(beta.mois['2026-09'], jh(4));
  proche(etude.collaborateurs.reduce((s, c) => s + c.total, 0), etude.jh);
  assert.equal(etude.alerte, null);

  const septembre = modele(table, { ...etat, periode: '2026-09' });
  assert.deepEqual(septembre.panneaux.etudes.mois, ['2026-09']);
  assert.deepEqual(Object.keys(septembre.panneaux.etudes.lignes[0].collaborateurs[0].mois), ['2026-09']);
});

// --- Répartitions et graphiques par mois ------------------------------------------------------------

/** Table de CA-23 : trois projets Hors Socle (90 JH), deux PRARCH (30 JH), un de classification vide. */
const T23 = [
  CDV(3, HS('P26-101', 'A', { jh_interne: 40 })),
  CDV(3, HS('P26-102', 'B', { jh_interne: 30 })),
  CDV(4, HS('P26-103', 'C', { jh_interne: 15, jh_at: 5 })),
  CDV(3, PR('P26-201', 'D', { jh_interne: 20 })),
  CDV(4, PR('P26-202', 'E', { jh_at: 10, jh_interne: 0 })),
  CDV(4, SC('P26-301', 'F', { jh_interne: 50 })),
];

// SPEC-0006 CA-23
test('« Toutes les CDV » : répartitions Hors Socle / PRARCH en nombre de projets et en JH, couleurs et légendes', () => {
  const r = modele(T23).repartitions;
  assert.equal(r.mode, 'classification');
  assert.equal(norm(r.nombre.titre), 'Répartition du nombre de projets');
  assert.equal(norm(r.consomme.titre), 'Répartition du consommé');
  assert.deepEqual(r.nombre.series.map((s) => [s.libelle, s.valeur]), [['Hors Socle', 3], ['PRARCH', 2]]);
  assert.ok(COULEURS_HORS_SOCLE.includes(String(serie(r.nombre, 'Hors Socle').couleur).toUpperCase()), serie(r.nombre, 'Hors Socle').couleur);
  assert.ok(COULEURS_PRARCH.includes(String(serie(r.nombre, 'PRARCH').couleur).toUpperCase()), serie(r.nombre, 'PRARCH').couleur);
  assert.deepEqual(r.nombre.legende.map(norm), ['Hors Socle : 3 (60 %)', 'PRARCH : 2 (40 %)']);
  assert.deepEqual(r.nombre.infobulles.map(norm), ['Hors Socle : 3 (60 %)', 'PRARCH : 2 (40 %)']);
  assert.equal(r.nombre.message, null);
  proche(serie(r.consomme, 'Hors Socle').valeur, 90);
  proche(serie(r.consomme, 'PRARCH').valeur, 30);
  assert.deepEqual(r.consomme.legende.map(norm), [norm(`Hors Socle : ${jh(90)} JH (75 %)`), norm(`PRARCH : ${jh(30)} JH (25 %)`)]);
  assert.deepEqual(r.consomme.infobulles.map(norm), [norm(`Hors Socle : ${jh(90)} JH (75 %)`), norm(`PRARCH : ${jh(30)} JH (25 %)`)]);
});

// SPEC-0006 CA-24
test('sans ligne Hors Socle ni PRARCH, les deux répartitions affichent « Aucune donnée pour cette sélection. »', () => {
  const r = modele([CDV(4, SC('P26-301', 'F', { jh_interne: 50 })), CDV(3, { activite: 'Veille', jh_interne: 3 })]).repartitions;
  for (const g of [r.nombre, r.consomme]) {
    assert.equal(norm(g.message), VIDE_REPARTITION);
    assert.equal(g.legende, null);
  }
});

/** Table de CA-25 : trois projets de 3 - Data (mois actifs 2, 2, 1 ; JH 2, 2, 10). */
const T25 = [
  CDV(3, { parent: '3 - Data', ...HS('P26-104', 'Refonte', { annee_mois: '2026-08', jh_interne: 1 }) }),
  CDV(3, { parent: '3 - Data', ...HS('P26-104', 'Refonte', { annee_mois: '2026-09', jh_interne: 1 }) }),
  CDV(3, { parent: '3 - Data', ...PR('P26-105', 'Cadrage', { annee_mois: '2026-09', jh_interne: 6, jh_at: 4 }) }),
  CDV(3, { parent: '3 - Data', ...HS('P26-103', 'Alpha', { annee_mois: '2026-07', jh_interne: 1 }) }),
  CDV(3, { parent: '3 - Data', ...HS('P26-103', 'Alpha', { annee_mois: '2026-08', jh_at: 1, jh_interne: 0 }) }),
  CDV(4, { parent: '4 - Quatre', ...HS('P26-900', 'Ailleurs', { annee_mois: '2026-09', jh_interne: 99 }) }),
];

// SPEC-0006 CA-25
test('avec « CDV 3 » : titres par projet, une barre « code — libellé » par projet, tri par mois actifs puis par Total JH', () => {
  const r = modele(T25, { cdv: '3 - Data' }).repartitions;
  assert.equal(r.mode, 'projet');
  assert.equal(norm(r.nombre.titre), 'Projets de CDV 3 — nombre de mois actifs');
  assert.equal(norm(r.consomme.titre), 'Projets de CDV 3 — JH consommé');
  assert.deepEqual(r.nombre.barres.map((b) => [b.cle, b.valeur]), [['P26-103', 2], ['P26-104', 2], ['P26-105', 1]]);
  assert.deepEqual(r.nombre.barres.map((b) => b.libelle), ['P26-103 — Alpha', 'P26-104 — Refonte', 'P26-105 — Cadrage']);
  assert.deepEqual(r.consomme.barres.map((b) => b.cle), ['P26-105', 'P26-103', 'P26-104']);
  const cadrage = r.consomme.barres[0];
  assert.equal(cadrage.libelle, 'P26-105 — Cadrage');
  proche(cadrage.jh_interne, 6);
  proche(cadrage.jh_at, 4);
  assert.ok(COULEURS_PRARCH.includes(String(r.nombre.barres[2].couleur).toUpperCase()), r.nombre.barres[2].couleur);
  assert.ok(COULEURS_HORS_SOCLE.includes(String(r.nombre.barres[0].couleur).toUpperCase()), r.nombre.barres[0].couleur);
});

// SPEC-0006 CA-26
test('mois actif : Total JH strictement positif après arrondi à 4 décimales ; avec un mois choisi, 0 ou 1', () => {
  const table = [
    CDV(3, { parent: '3 - Data', ...HS('P26-104', 'Refonte', { annee_mois: '2026-07', jh_interne: -1 }) }),
    CDV(3, { parent: '3 - Data', ...HS('P26-104', 'Refonte', { annee_mois: '2026-08', jh_interne: 0.00001 }) }),
    CDV(3, { parent: '3 - Data', ...HS('P26-104', 'Refonte', { annee_mois: '2026-09', jh_interne: 0.05 }) }),
  ];
  const valeur = (etat) => modele(table, { cdv: '3 - Data', ...etat }).repartitions.nombre.barres.find((b) => b.cle === 'P26-104').valeur;
  assert.equal(valeur({}), 1);
  assert.equal(valeur({ periode: '2026-08' }), 0);
  assert.equal(valeur({ periode: '2026-09' }), 1);
  assert.equal(valeur({ periode: '2026-07' }), 0, 'un mois de total négatif n’est pas actif');
  const actifs = Object.fromEntries(modele(table).projets_actifs_mois.barres.map((b) => [b.annee_mois, b.hors_socle]));
  assert.deepEqual(actifs, { '2026-07': 0, '2026-08': 0, '2026-09': 1 });
});

function moisSuccessifs(debut, n) {
  let [a, m] = debut.split('-').map(Number);
  const liste = [];
  for (let i = 0; i < n; i += 1) {
    liste.push(`${a}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      a += 1;
    }
  }
  return liste;
}

// SPEC-0006 CA-27
test('projets actifs par mois : une pile par mois de la table même avec un mois choisi ; total au sommet affiché à 12 mois, masqué à 13', () => {
  const treize = moisSuccessifs('2025-09', 13);
  const table = [
    ...treize.map((annee_mois) => CDV(3, HS('P26-101', 'A', { annee_mois, jh_interne: 1 }))),
    CDV(3, HS('P26-102', 'B', { annee_mois: '2026-09', jh_interne: 2 })),
    CDV(3, HS('P26-103', 'C', { annee_mois: '2026-09', jh_interne: 0 })),
    CDV(4, PR('P26-201', 'D', { annee_mois: '2026-09', jh_interne: 1 })),
    CDV(4, PR('P26-202', 'E', { annee_mois: '2026-09', pole: A500, jh_interne: 1 })),
  ];
  const cumul = modele(table).projets_actifs_mois;
  assert.deepEqual(cumul.barres.map((b) => b.annee_mois), treize);
  const septembre = cumul.barres.find((b) => b.annee_mois === '2026-09');
  assert.deepEqual([septembre.hors_socle, septembre.prarch], [2, 2]);
  assert.equal(cumul.totaux_affiches, false, '13 piles : totaux masqués');
  assert.deepEqual(modele(table, { periode: '2026-01' }).projets_actifs_mois.barres.map((b) => b.annee_mois), treize);
  const pole = modele(table, { pole: 'A.5.1.0', cdv: '4 - Chaîne 4' }).projets_actifs_mois.barres.find((b) => b.annee_mois === '2026-09');
  assert.deepEqual([pole.hors_socle, pole.prarch], [0, 1]);

  const douze = table.filter((l) => l.annee_mois !== '2025-09');
  const m12 = modele(douze).projets_actifs_mois;
  assert.equal(m12.barres.length, 12);
  assert.equal(m12.totaux_affiches, true);
});

// SPEC-0006 CA-28
test('consommé projets par mois : piles JH interne / JH AT des seules lignes de projet de la sélection CDV et pôle ; somme = Total JH en cumul', () => {
  const table = [
    CDV(3, HS('P26-101', 'A', { annee_mois: '2026-08', jh_interne: 2, jh_at: 1 })),
    CDV(3, PR('P26-201', 'B', { annee_mois: '2026-09', jh_interne: 4, pole: A500 })),
    CDV(3, { activite: 'Veille', annee_mois: '2026-09', jh_interne: 50 }),
    APT({ annee_mois: '2026-09', jh_interne: 30 }),
  ];
  const m = modele(table, { periode: '2026-09' });
  assert.deepEqual(m.consomme_mois.barres.map((b) => [b.annee_mois, b.jh_interne, b.jh_at]), [['2026-08', 2, 1], ['2026-09', 4, 0]]);
  assert.deepEqual(m.consomme_mois.barres.map((b) => b.libelle), ['Août 2026', 'Septembre 2026']);
  const cumul = modele(table);
  proche(cumul.consomme_mois.barres.reduce((s, b) => s + b.jh_interne + b.jh_at, 0), lireNombre(cumul.tuiles.total_jh), 0.05);
  const pole = modele(table, { pole: A500 });
  assert.deepEqual(pole.consomme_mois.barres.map((b) => [b.annee_mois, b.jh_interne + b.jh_at]), [['2026-08', 0], ['2026-09', 4]]);
});

// --- Détails des projets ---------------------------------------------------------------------------

// SPEC-0006 CA-29
test('un bloc par Parent à ligne de projet, ordre ordre_parent, replié ; en-tête « CDV 4 », « 2 projet(s) », JH, fond de la CDV', () => {
  const table = [
    TRANS('PIN-1 Instance', 'PIN', 20, HS('P26-300', 'Run', { jh_interne: 1 })),
    CDV(4, { parent: '4 - Quatre', ...HS('P26-104', 'Refonte', { jh_interne: 70, jh_at: 20 }) }),
    CDV(4, { parent: '4 - Quatre', ...PR('P26-105', 'Cadrage', { jh_interne: 30 }) }),
    CDV(2, { parent: '2 - Deux', ...HS('P26-200', 'Autre', { jh_interne: 1 }) }),
    TRANS('RI-4 Gouvernance', 'Gouvernance du département', 40, { activite: 'Comité', jh_interne: 5 }),
  ];
  const m = modele(table);
  assert.deepEqual(m.tableau.blocs.map((b) => b.cle), ['2 - Deux', '4 - Quatre', 'PIN-1 Instance']);
  for (const b of m.tableau.blocs) assert.equal(b.deplie, false, b.cle);
  const cdv4 = bloc(m, '4 - Quatre');
  assert.equal(cdv4.libelle, 'CDV 4');
  assert.equal(norm(cdv4.resume), '2 projet(s)');
  proche(cdv4.jh_interne, 100);
  proche(cdv4.jh_at, 20);
  proche(cdv4.total, 120);
  assert.equal(cdv4.fond, 'var(--cdv-4)');
});

// SPEC-0006 CA-30
test('un projet sous deux Parents a une ligne dans chaque bloc, avec ses JH, la même dernière saisie et le même statut ; compté une fois', () => {
  const table = [
    CDV(2, { parent: '2 - Deux', ...HS('P26-104', 'Refonte', { annee_mois: '2026-06', jh_interne: 4 }) }),
    CDV(5, { parent: '5 - Cinq', ...HS('P26-104', 'Refonte', { annee_mois: '2026-06', jh_interne: 6 }) }),
    CDV(5, { parent: '5 - Cinq', ...PR('P26-105', 'Cadrage', { annee_mois: '2026-09', jh_interne: 1 }) }),
  ];
  const m = modele(table, { deplies: tousDeplies(table) }, { projets: { 'P26-104': { alerte: 'inactif', derniere: '2026-06' } } });
  const dans2 = projetDe(m, '2 - Deux', 'P26-104');
  const dans5 = projetDe(m, '5 - Cinq', 'P26-104');
  proche(dans2.total, 4);
  proche(dans5.total, 6);
  assert.equal(dans2.derniere_saisie, 'Juin 2026');
  assert.equal(dans5.derniere_saisie, dans2.derniere_saisie);
  assert.equal(dans2.badge_alerte, 'Inactif > 3 mois');
  assert.equal(dans5.badge_alerte, dans2.badge_alerte);
  assert.deepEqual(dans5.classifications, dans2.classifications);
  proche(m.tableau.blocs.reduce((s, b) => s + b.total, 0), lireNombre(m.tuiles.total_jh), 0.05);
  assert.equal(m.tuiles.projets, entier(2));
});

// SPEC-0006 CA-31
test('une ligne projet : code, libellé du projet, objet de coût (« plusieurs »), Collaborateurs, statut, JH, dernière saisie (« — » si vide)', () => {
  const B = '3 - Data';
  const table = [
    CDV(3, { parent: B, ...HS('P26-104', 'Refonte du portail', { activite: 'P26-104 - Lot 1', libelle_activite: 'Lot 1', annee_mois: '2026-08', jh_interne: 3, jh_at: 1 }) }),
    CDV(3, { parent: B, ...PR('P26-104', 'Refonte du portail', { activite: 'P26-104 - Lot 2', libelle_activite: 'Lot 2', annee_mois: '2026-08', jh_interne: 2, ...BETA }) }),
    CDV(3, { parent: B, ...HS('P26-200', 'Dormant', { annee_mois: '2026-09', jh_interne: 0 }) }),
  ];
  const projets = { 'P26-104': { derniere: '2026-08' }, 'P26-200': { derniere: '', premiere: '', alerte: 'sans saisie' } };
  const m = modele(table, { deplies: [[B]] }, { projets });
  const refonte = projetDe(m, B, 'P26-104');
  assert.equal(refonte.code, 'P26-104');
  assert.equal(refonte.projet, 'Refonte du portail');
  assert.equal(refonte.objet_cout, PLUSIEURS);
  assert.equal(refonte.effectif, entier(2));
  assert.deepEqual([...refonte.classifications].sort(), ['Hors Socle', 'PRARCH']);
  proche(refonte.jh_interne, 5);
  proche(refonte.jh_at, 1);
  proche(refonte.total, 6);
  assert.equal(refonte.derniere_saisie, 'Août 2026');
  assert.equal(projetDe(m, B, 'P26-200').derniere_saisie, '—');
  assert.equal(projetDe(m, B, 'P26-200').objet_cout, 'P26-200');
});

// SPEC-0006 CA-32
test('alertes : « Sans saisie » en rouge, « Inactif > 3 mois » en orange, rien sans alerte ; jamais sur un en-tête de bloc', () => {
  const B = '3 - Data';
  const table = [
    CDV(3, { parent: B, ...HS('P26-200', 'Dormant', { jh_interne: 0 }) }),
    CDV(3, { parent: B, ...HS('P26-300', 'Ancien', { annee_mois: '2026-05' }) }),
    CDV(3, { parent: B, ...HS('P26-104', 'Actif') }),
  ];
  const projets = { 'P26-200': { alerte: 'sans saisie', premiere: '', derniere: '' }, 'P26-300': { alerte: 'inactif', derniere: '2026-05' } };
  const m = modele(table, { deplies: [[B]] }, { projets });
  const sans = projetDe(m, B, 'P26-200');
  assert.equal(sans.badge_alerte, 'Sans saisie');
  assert.equal(sans.couleur_alerte, CRITIQUE);
  const inactif = projetDe(m, B, 'P26-300');
  assert.equal(inactif.badge_alerte, 'Inactif > 3 mois');
  assert.equal(inactif.couleur_alerte, AVERTISSEMENT);
  const actif = projetDe(m, B, 'P26-104');
  assert.equal(actif.badge_alerte, null);
  assert.equal(actif.couleur_alerte, null);
  const b = bloc(m, B);
  assert.ok(!b.couleur_alerte, 'aucune mise en évidence d’alerte sur un en-tête de bloc');
  assert.equal(b.fond, 'var(--cdv-3)');
});

// SPEC-0006 CA-33
test('avec « Septembre 2026 », un projet saisi seulement en juillet reste listé à 0,0 ; lignes « Inactif » du tableau = tuile', () => {
  const table = [
    CDV(3, { parent: '3 - Data', ...HS('P26-300', 'Juillet', { annee_mois: '2026-07', jh_interne: 3 }) }),
    CDV(3, { parent: '3 - Data', ...HS('P26-104', 'Actif', { annee_mois: '2026-09', jh_interne: 2 }) }),
    CDV(4, { parent: '4 - Quatre', ...HS('P26-301', 'Ancien', { annee_mois: '2026-05', jh_interne: 1 }) }),
    CDV(4, { parent: '4 - Quatre', ...HS('P26-302', 'Ancien 2', { annee_mois: '2026-04', jh_interne: 1 }) }),
  ];
  const projets = { 'P26-301': { alerte: 'inactif', derniere: '2026-05' }, 'P26-302': { alerte: 'inactif', derniere: '2026-04' } };
  const m = modele(table, { periode: '2026-09', deplies: tousDeplies(table) }, { projets });
  const juillet = projetDe(m, '3 - Data', 'P26-300');
  assert.equal(juillet.total, 0);
  assert.equal(juillet.jh_interne, 0);
  assert.equal(juillet.jh_at, 0);
  const badges = m.tableau.blocs.flatMap((b) => b.projets || []).filter((p) => p.badge_alerte === 'Inactif > 3 mois').length;
  assert.equal(badges, lireNombre(m.tuiles.inactifs));
  assert.equal(badges, 2);
});

// SPEC-0006 CA-34
test('nominatif : Collaborateurs compte les identifiants distincts du projet dans le bloc (0 JH compris) ; l’en-tête compte un collaborateur une fois', () => {
  const B = '3 - Data';
  const table = [
    CDV(3, { parent: B, ...HS('P26-104', 'A', { ...ALPHA, annee_mois: '2026-08', jh_interne: 1 }) }),
    CDV(3, { parent: B, ...HS('P26-104', 'A', { ...ALPHA, annee_mois: '2026-09', jh_interne: 2 }) }),
    CDV(3, { parent: B, ...HS('P26-104', 'A', { ...BETA, jh_interne: 0, jh_at: 0 }) }),
    CDV(3, { parent: B, ...HS('P26-105', 'B', { ...ALPHA, jh_interne: 1 }) }),
    CDV(3, { parent: B, ...HS('P26-105', 'B', { ...GAMMA, jh_interne: 1 }) }),
    CDV(4, { parent: '4 - Quatre', ...HS('P26-104', 'A', { ...DELTA, jh_interne: 1 }) }),
  ];
  const m = modele(table, { deplies: [[B]] });
  assert.equal(projetDe(m, B, 'P26-104').effectif, entier(2));
  assert.equal(projetDe(m, B, 'P26-105').effectif, entier(2));
  assert.equal(bloc(m, B).effectif, entier(3));
});

/** Table de CA-35 : dernières saisies 2026-07, 2026-09, 2026-08 et vide, dans deux blocs. */
const T35 = [
  CDV(3, { parent: '3 - Data', ...HS('P26-101', 'A', { jh_interne: 1 }) }),
  CDV(3, { parent: '3 - Data', ...HS('P26-102', 'B', { jh_interne: 4 }) }),
  CDV(3, { parent: '3 - Data', ...HS('P26-103', 'C', { jh_interne: 2 }) }),
  CDV(3, { parent: '3 - Data', ...HS('P26-104', 'D', { jh_interne: 0 }) }),
  CDV(1, { parent: '1 - Socle', ...HS('P26-201', 'E', { jh_interne: 5 }) }),
  CDV(1, { parent: '1 - Socle', ...HS('P26-202', 'F', { jh_interne: 3 }) }),
];
const T35_PROJETS = {
  'P26-101': { derniere: '2026-07' },
  'P26-102': { derniere: '2026-09' },
  'P26-103': { derniere: '2026-08' },
  'P26-104': { derniere: '', premiere: '', alerte: 'sans saisie' },
  'P26-201': { derniere: '2026-09' },
  'P26-202': { derniere: '2026-06' },
};

// SPEC-0006 CA-35
test('tri : Total JH décroissant à l’état initial ; Dernière saisie chronologique, vides en dernier, inverse ; ordre des blocs inchangé', () => {
  const deplies = tousDeplies(T35);
  const ordre = (m) => Object.fromEntries(m.tableau.blocs.map((b) => [b.cle, b.projets.map((p) => p.cle)]));
  const initial = modele(T35, { deplies }, { projets: T35_PROJETS });
  assert.deepEqual(ordre(initial), { '1 - Socle': ['P26-201', 'P26-202'], '3 - Data': ['P26-102', 'P26-103', 'P26-101', 'P26-104'] });
  const asc = modele(T35, { deplies, tri: { colonne: 'derniere_saisie', sens: 'asc' } }, { projets: T35_PROJETS });
  assert.deepEqual(asc.tableau.blocs.map((b) => b.cle), ['1 - Socle', '3 - Data']);
  assert.deepEqual(ordre(asc), { '1 - Socle': ['P26-202', 'P26-201'], '3 - Data': ['P26-101', 'P26-103', 'P26-102', 'P26-104'] });
  const desc = modele(T35, { deplies, tri: { colonne: 'derniere_saisie', sens: 'desc' } }, { projets: T35_PROJETS });
  assert.deepEqual(desc.tableau.blocs.map((b) => b.cle), ['1 - Socle', '3 - Data']);
  assert.deepEqual(ordre(desc), { '1 - Socle': ['P26-201', 'P26-202'], '3 - Data': ['P26-104', 'P26-102', 'P26-103', 'P26-101'] });
});

/** Table de CA-37 et suivants : trois projets dans trois blocs. */
const T37 = [
  CDV(3, { parent: '3 - Data', ...HS('P26-104', 'Refonte du portail', { objet_cout: 'P26-104', jh_interne: 2, ...ALPHA }) }),
  CDV(3, { parent: '3 - Data', ...HS('P26-104', 'Refonte du portail', { objet_cout: 'P26-104', jh_interne: 1, ...BETA }) }),
  CDV(4, { parent: '4 - Quatre', ...PR('P26-210', 'Réseau', { objet_cout: 'ARCURB-PRARCH', jh_interne: 3, ...GAMMA }) }),
  CDV(1, { parent: '1 - Socle', ...HS('P25-001', 'Archivage', { jh_interne: 1 }) }),
];

// SPEC-0006 CA-37
test('recherche « p26 » et «   RESEAU  » : projets retenus, blocs dépliés, compteur, partie trouvée surlignée', () => {
  const m = modele(T37, { recherche: 'p26' });
  assert.deepEqual(m.tableau.blocs.map((b) => b.cle), ['3 - Data', '4 - Quatre']);
  for (const b of m.tableau.blocs) assert.equal(b.deplie, true, b.cle);
  assert.deepEqual(bloc(m, '3 - Data').projets.map((p) => p.cle), ['P26-104']);
  assert.deepEqual(bloc(m, '4 - Quatre').projets.map((p) => p.cle), ['P26-210']);
  assert.equal(norm(m.tableau.compteur), '2 projet(s) trouvé(s)');
  for (const [parent, code] of [['3 - Data', 'P26-104'], ['4 - Quatre', 'P26-210']]) {
    const p = projetDe(m, parent, code);
    assert.equal(texteSegments(p.segments.code), code);
    assert.deepEqual(surlignes(p.segments.code), ['P26']);
  }
  const reseau = modele(T37, { recherche: '   RESEAU  ' });
  assert.deepEqual(reseau.tableau.blocs.map((b) => b.cle), ['4 - Quatre']);
  const p = projetDe(reseau, '4 - Quatre', 'P26-210');
  assert.equal(texteSegments(p.segments.projet), 'Réseau');
  assert.deepEqual(surlignes(p.segments.projet), ['Réseau']);
  assert.deepEqual(surlignes(p.segments.code), []);
  assert.equal(norm(reseau.tableau.compteur), '1 projet(s) trouvé(s)');
});

// SPEC-0006 CA-38
test('pendant une recherche, les blocs trouvés sont dépliés sans changer l’état choisi à la main, retrouvé une fois le champ vidé', () => {
  const etat = { deplies: [['1 - Socle']] };
  const pendant = modele(T37, { ...etat, recherche: 'p26' });
  assert.equal(bloc(pendant, '3 - Data').deplie, true);
  const apres = modele(T37, { ...etat, recherche: '' });
  assert.equal(bloc(apres, '3 - Data').deplie, false);
  assert.equal(bloc(apres, '1 - Socle').deplie, true);
  assert.equal(apres.tableau.compteur, null);
  assert.equal(modele(T37, { ...etat, recherche: '   ' }).tableau.compteur, null, 'un terme vide après normalisation ne filtre rien');
});

// SPEC-0006 CA-39
test('un terme sans correspondance : « Aucun projet trouvé. » et « 0 projet(s) trouvé(s) » ; jamais de projet d’un autre Parent que celui choisi', () => {
  const rien = modele(T37, { recherche: 'zzz' });
  assert.equal(norm(rien.tableau.message), AUCUN_TROUVE);
  assert.deepEqual(rien.tableau.blocs, []);
  assert.equal(norm(rien.tableau.compteur), '0 projet(s) trouvé(s)');
  const autre = modele(T37, { cdv: '3 - Data', recherche: 'P26-210' });
  assert.equal(norm(autre.tableau.message), AUCUN_TROUVE);
  assert.equal(norm(autre.tableau.compteur), '0 projet(s) trouvé(s)');
});

// SPEC-0006 CA-40
test('nominatif : déplier un projet affiche ses collaborateurs non nuls du bloc, triés, avec pôle, JH et mois ; deux projets dépliés pendant une recherche', () => {
  const B = '3 - Data';
  const table = [
    CDV(3, { parent: B, ...HS('P26-104', 'A', { ...ALPHA, annee_mois: '2026-08', pole: A521, jh_interne: 1 }) }),
    CDV(3, { parent: B, ...HS('P26-104', 'A', { ...BETA, annee_mois: '2026-09', pole: A521, jh_interne: 2, jh_at: 1 }) }),
    CDV(3, { parent: B, ...HS('P26-104', 'A', { ...GAMMA, annee_mois: '2026-09', pole: A521, jh_interne: 0 }) }),
    CDV(4, { parent: '4 - Quatre', ...HS('P26-104', 'A', { ...DELTA, annee_mois: '2026-09', jh_interne: 9 }) }),
    CDV(3, { parent: B, ...HS('P26-105', 'B', { ...DELTA, annee_mois: '2026-09', jh_interne: 1 }) }),
  ];
  const deplies = [[B], [B, 'P26-104'], [B, 'P26-105']];
  const m = modele(table, { deplies });
  assert.deepEqual(m.tableau.mois, ['2026-08', '2026-09']);
  const a = projetDe(m, B, 'P26-104');
  assert.equal(a.depliable, true);
  assert.equal(a.deplie, true);
  assert.deepEqual(a.collaborateurs.map((c) => c.id_collaborateur), ['qbb_0002', 'qaa_0001']);
  const beta = a.collaborateurs[0];
  assert.equal(beta.nom, 'Fictif, Beta');
  assert.ok(beta.pole.includes(A521), beta.pole);
  proche(beta.jh_interne, 2);
  proche(beta.jh_at, 1);
  proche(beta.total, 3);
  assert.equal(beta.mois['2026-08'], '–');
  assert.equal(beta.mois['2026-09'], jh(3));
  assert.deepEqual(projetDe(m, B, 'P26-105').collaborateurs.map((c) => c.id_collaborateur), ['qdd_0004']);
  const recherche = modele(table, { deplies, recherche: 'P26' });
  assert.ok(projetDe(recherche, B, 'P26-104').collaborateurs.length > 0);
  assert.ok(projetDe(recherche, B, 'P26-105').collaborateurs.length > 0);
});

/**
 * Double du moteur qui fausse de +0,5 JH le premier groupe (`groupes[0]`, jamais `total`) des requêtes d'un
 * niveau : `blocs` (`regrouper` contient `parent`, sans `cle_projet`, `etude` ni `id_collaborateur`), `etudes`
 * (`etude` sans `id_collaborateur`), `collaborateurs` (`id_collaborateur`). Voir tests/js/README.md.
 */
function moteurFausse(niveau) {
  const vrai = moteur();
  const niveauDe = (r) => {
    if (r.includes('id_collaborateur')) return 'collaborateurs';
    if (r.includes('etude')) return 'etudes';
    if (r.includes('cle_projet')) return 'projets';
    if (r.includes('parent')) return 'blocs';
    return null;
  };
  return {
    ...vrai,
    agreger(lignes, requete) {
      const resultat = vrai.agreger(lignes, requete);
      if (niveauDe(requete.regrouper || []) === niveau && resultat.groupes.length) {
        resultat.groupes[0] = { ...resultat.groupes[0], jh_interne: resultat.groupes[0].jh_interne + 0.5 };
      }
      return resultat;
    },
  };
}

function lireAlerte(alerte) {
  const m = /^Écart de cohérence : somme des lignes \((.+) JH\) ≠ total \((.+) JH\)\.$/.exec(norm(alerte || ''));
  return m ? { somme: lireNombre(m[1]), total: lireNombre(m[2]) } : null;
}

// SPEC-0006 CA-42
test('un écart de plus de 0,01 JH devient une ligne d’alerte au niveau concerné ; aucune sur des données cohérentes', () => {
  const B = '3 - Data';
  const E = '1-3 Étude X';
  const table = [
    CDV(3, { parent: B, ...HS('P26-104', 'A', { ...ALPHA, jh_interne: 2 }) }),
    CDV(3, { parent: B, ...HS('P26-104', 'A', { ...BETA, jh_interne: 1 }) }),
    CDV(4, { parent: '4 - Quatre', ...HS('P26-105', 'B', { ...GAMMA, jh_interne: 3 }) }),
    CDV(3, { parent: B, activite: E, etude: E, ...ALPHA, jh_interne: 4 }),
    CDV(4, { parent: '4 - Quatre', activite: '2-3 Étude Y', etude: '2-3 Étude Y', ...BETA, jh_interne: 1 }),
  ];
  const etat = {
    deplies: [[B], ['4 - Quatre'], [B, 'P26-104'], ['4 - Quatre', 'P26-105']],
    panneaux: ['etudes'],
    panneaux_deplies: [['etudes', E], ['etudes', '2-3 Étude Y']],
  };
  const coherent = modele(table, etat);
  assert.equal(coherent.tableau.alerte, null);
  for (const b of coherent.tableau.blocs) for (const p of b.projets) assert.equal(p.alerte, null, `${b.cle} / ${p.cle}`);
  assert.equal(coherent.panneaux.etudes.alerte, null);
  for (const l of coherent.panneaux.etudes.lignes) assert.equal(l.alerte, null, l.cle);

  // Somme des blocs ≠ Total JH des lignes de projet de la sélection (6 JH).
  const n1 = lireAlerte(modele(table, etat, { moteurUtilise: moteurFausse('blocs') }).tableau.alerte);
  assert.ok(n1, 'ligne d’alerte attendue en tête du tableau');
  proche(n1.total, 6, 0.05);
  proche(n1.somme, 6.5, 0.05);

  // Somme des collaborateurs d'un projet déplié ≠ son Total JH ; somme des collaborateurs d'une étude ≠ son JH.
  const m3 = modele(table, etat, { moteurUtilise: moteurFausse('collaborateurs') });
  const alertesProjets = m3.tableau.blocs.flatMap((b) => b.projets || []).map((p) => lireAlerte(p.alerte)).filter(Boolean);
  assert.ok(alertesProjets.length >= 1, 'ligne d’alerte attendue sous un projet déplié');
  for (const a of alertesProjets) proche(a.somme - a.total, 0.5, 0.05);
  const alertesEtudes = m3.panneaux.etudes.lignes.map((l) => lireAlerte(l.alerte)).filter(Boolean);
  assert.ok(alertesEtudes.length >= 1, 'ligne d’alerte attendue sous une étude dépliée');
  for (const a of alertesEtudes) proche(a.somme - a.total, 0.5, 0.05);

  // Somme des lignes du panneau Études ≠ total de la tuile (5 JH).
  const etudes = lireAlerte(modele(table, etat, { moteurUtilise: moteurFausse('etudes') }).panneaux.etudes.alerte);
  assert.ok(etudes, 'ligne d’alerte attendue en tête du panneau Études');
  proche(etudes.total, 5, 0.05);
  proche(etudes.somme, 5.5, 0.05);
});

// SPEC-0006 CA-43
test('sélection sans ligne de projet : « Aucun projet pour cette sélection. » ; panneau sans ligne : « Aucune ligne. »', () => {
  const table = [CDV(3, HS('P26-104', 'A', { pole: A521 })), CDV(3, { activite: 'Veille', pole: A500 })];
  const m = modele(table, { pole: A500, panneaux: ['nouveautes', 'etudes', 'inactifs', 'planif'] });
  assert.equal(norm(m.tableau.message), VIDE_TABLEAU);
  assert.deepEqual(m.tableau.blocs, []);
  tuilesNulles(m);
  for (const nom of ['nouveautes', 'etudes', 'inactifs', 'planif']) {
    assert.equal(norm(m.panneaux[nom].message), VIDE_PANNEAU, nom);
    assert.equal(lignesPanneau(m.panneaux[nom]).length, 0, nom);
  }
  assert.equal(modele(table).tableau.message, null);
});

// --- Version publique ------------------------------------------------------------------------------

// SPEC-0006 CA-47 (modèle) — M-15
test('en public, ni projet ni ligne de panneau ne se déplie, et Collaborateurs vaut « — » dans les lignes et les en-têtes', () => {
  const B = '3 - Data';
  const table = [
    CDV(3, { parent: B, ...HS('P26-104', 'A', { annee_mois: '2026-09', jh_interne: 2 }) }, LP),
    CDV(3, { parent: B, activite: '1-3 Étude X', etude: '1-3 Étude X', annee_mois: '2026-09', jh_interne: 1 }, LP),
    CDV(3, { parent: B, ...HS('P26-300', 'Ancien', { annee_mois: '2026-05', jh_interne: 1 }) }, LP),
  ];
  const projets = { 'P26-104': { premiere: '2026-09' }, 'P26-300': { alerte: 'inactif', derniere: '2026-05' } };
  const etat = {
    deplies: [[B], [B, 'P26-104']],
    panneaux: ['nouveautes', 'etudes', 'inactifs', 'planif'],
    panneaux_deplies: [['nouveautes', 'P26-104'], ['etudes', '1-3 Étude X'], ['inactifs', 'P26-300']],
  };
  const m = modele(table, etat, { version: 'public', projets, dernier: '2026-09' });
  assert.equal(bloc(m, B).effectif, '—');
  for (const p of bloc(m, B).projets) {
    assert.equal(p.depliable, false, p.cle);
    assert.ok(!p.deplie, p.cle);
    assert.ok(!p.collaborateurs, p.cle);
    assert.equal(p.effectif, '—', p.cle);
  }
  for (const nom of ['nouveautes', 'etudes', 'inactifs']) {
    const lignes = lignesPanneau(m.panneaux[nom]);
    assert.ok(lignes.length >= 1, `${nom} : panneau conservé en public`);
    for (const l of lignes) {
      assert.equal(l.depliable, false, `${nom} / ${l.cle}`);
      assert.ok(!l.collaborateurs, `${nom} / ${l.cle}`);
    }
  }
});

// SPEC-0006 CA-49 — M-15
test('en public, sur le jeu de SPEC-0003 CA-59 : pas de septembre, « Nouveautés — Août 2026 », Q « Sans saisie », une seule pile', () => {
  // Bloc public du jeu de SPEC-0003 CA-59, CA-70 et CA-71 tel que SRV-006 et SRV-007 le préparent : 2026-09 non
  // publié (absent de la table publique), indicateurs recalculés sur 2026-08 seul.
  const PIN = (valeurs) => TRANS('PIN-1 Instance', 'PIN', 20, { pole: 'B.3.3.0', ...valeurs }, LP);
  const table = [
    PIN(HS('P26-501', 'Projet Pe', { activite: 'P26-501 Projet Pe', objet_cout: 'ARCURB', classification: '', poste_obc: 'ARCURB', annee_mois: '2026-08', jh_interne: 2 })),
    PIN(HS('P26-502', 'Projet Qu', { activite: 'P26-502 Projet Qu', objet_cout: 'ARCURB', classification: '', poste_obc: 'ARCURB', annee_mois: '2026-08', jh_interne: 0 })),
    PIN({ activite: "Réunion d'équipe", annee_mois: '2026-08', jh_interne: 1, jh_at: 0.5 }),
  ];
  const indicateurs = {
    dernier_mois: '2026-08',
    lignes_projet: [
      { cle_projet: 'P26-501', code_projet: 'P26-501', jh_par_mois: { '2026-08': [2, 0] }, premiere_saisie: '2026-08', derniere_saisie: '2026-08', alerte: '' },
      { cle_projet: 'P26-502', code_projet: 'P26-502', jh_par_mois: { '2026-08': [0, 0] }, premiere_saisie: '', derniere_saisie: '', alerte: 'sans saisie' },
    ],
    planif_sans_saisie: PLANIF_VIDE,
    base_projection_obc: { annee_reference: 2026, mois_ecoules: 8, mois_restants: 4 },
  };
  const meta = { ...META, periode: { premier: '2026-08', dernier: '2026-08' }, mois_non_publies: ['2026-09'] };
  const m = modele(table, { deplies: [['PIN-1 Instance']] }, { version: 'public', effectifs: [], indicateurs, meta });
  assert.ok(!m.filtres.periode.some((o) => o.valeur === '2026-09' || o.libelle === 'Septembre 2026'), JSON.stringify(m.filtres.periode));
  assert.equal(norm(m.libelles.nouveautes), 'Nouveautés — Août 2026');
  const q = projetDe(m, 'PIN-1 Instance', 'P26-502');
  assert.equal(q.badge_alerte, 'Sans saisie');
  assert.equal(q.derniere_saisie, '—');
  assert.deepEqual(m.projets_actifs_mois.barres.map((b) => b.annee_mois), ['2026-08']);
  assert.deepEqual(m.consomme_mois.barres.map((b) => b.annee_mois), ['2026-08']);
});

// --- Recherche, libellé et projets à plusieurs rattachements ----------------------------------------

// SPEC-0006 CA-52 (modèle)
test('la recherche porte sur le code et le libellé du projet, jamais sur l’objet de coût ni sur le Parent', () => {
  assert.deepEqual(modele(T37, { recherche: 'refonte' }).tableau.blocs.map((b) => b.cle), ['3 - Data']);
  for (const terme of ['ARCURB', 'quatre', 'Data']) {
    const m = modele(T37, { recherche: terme });
    assert.equal(norm(m.tableau.message), AUCUN_TROUVE, terme);
  }
});

// SPEC-0006 CA-53
test('libellé de projet calculé en Python : « Lot 2 » partout, même en août où seul Lot 1 est saisi ; la recherche suit ce libellé', () => {
  const B = '3 - Data';
  const table = [
    CDV(3, { parent: B, ...HS('P26-104', 'Lot 2', { activite: 'P26-104 - Lot 1', libelle_activite: 'Lot 1', annee_mois: '2026-08', jh_interne: 30 }) }),
    CDV(3, { parent: B, ...HS('P26-104', 'Lot 2', { activite: 'P26-104 - Lot 2', libelle_activite: 'Lot 2', annee_mois: '2026-09', jh_interne: 50 }) }),
  ];
  const opts = { projets: { 'P26-104': { premiere: '2026-08' } }, dernier: '2026-09' };
  const etat = { periode: '2026-08', deplies: [[B]], panneaux: ['nouveautes'] };
  const m = modele(table, etat, opts);
  assert.equal(projetDe(m, B, 'P26-104').projet, 'Lot 2');
  assert.equal(lignesPanneau(m.panneaux.nouveautes).find((l) => l.cle === 'P26-104').projet, 'Lot 2');
  const parProjet = modele(table, { ...etat, cdv: B }, opts).repartitions;
  assert.deepEqual(parProjet.nombre.barres.map((b) => b.libelle), ['P26-104 — Lot 2']);
  assert.deepEqual(parProjet.consomme.barres.map((b) => b.libelle), ['P26-104 — Lot 2']);
  assert.deepEqual(modele(table, { ...etat, recherche: 'lot 2' }, opts).tableau.blocs.map((b) => b.cle), [B]);
  assert.equal(norm(modele(table, { ...etat, recherche: 'lot 1' }, opts).tableau.message), AUCUN_TROUVE);
});

// SPEC-0006 CA-54
test('projet sous deux Parents : une seule ligne « plusieurs » dans les panneaux Nouveautés et Inactifs ; avec une CDV, son libellé et ses JH', () => {
  const table = [
    CDV(2, { parent: '2 - Deux', ...HS('P26-104', 'Partagé', { annee_mois: '2026-09', objet_cout: 'P26-104', jh_interne: 4 }) }),
    CDV(5, { parent: '5 - Cinq', ...HS('P26-104', 'Partagé', { annee_mois: '2026-09', objet_cout: 'P26-104', jh_interne: 6 }) }),
    CDV(5, { parent: '5 - Cinq', ...HS('P26-105', 'Seul', { annee_mois: '2026-09', jh_interne: 1 }) }),
    CDV(2, { parent: '2 - Deux', ...HS('P26-300', 'Ancien', { annee_mois: '2026-04', jh_interne: 1 }) }),
    CDV(5, { parent: '5 - Cinq', ...HS('P26-300', 'Ancien', { annee_mois: '2026-05', jh_interne: 1 }) }),
  ];
  const opts = { projets: { 'P26-104': { premiere: '2026-09' }, 'P26-105': { premiere: '2026-09' }, 'P26-300': { alerte: 'inactif', derniere: '2026-05' } }, dernier: '2026-09' };
  const m = modele(table, { panneaux: ['nouveautes', 'inactifs'] }, opts);
  const groupes = m.panneaux.nouveautes.groupes;
  assert.deepEqual(groupes.map((g) => g.libelle), ['CDV 5', PLUSIEURS]);
  assert.ok(estNeutre(groupes[1].fond), groupes[1].fond);
  const partage = lignesPanneau(m.panneaux.nouveautes).filter((l) => l.cle === 'P26-104');
  assert.equal(partage.length, 1);
  assert.equal(partage[0].rattachement, PLUSIEURS);
  proche(partage[0].jh, 10);
  const inactif = m.panneaux.inactifs.lignes.filter((l) => l.cle === 'P26-300');
  assert.equal(inactif.length, 1);
  assert.equal(inactif[0].rattachement, PLUSIEURS);

  const cdv2 = modele(table, { cdv: '2 - Deux', panneaux: ['nouveautes'] }, opts);
  const seul = lignesPanneau(cdv2.panneaux.nouveautes).find((l) => l.cle === 'P26-104');
  assert.equal(seul.rattachement, 'CDV 2');
  proche(seul.jh, 4);
});

// SPEC-0006 CA-55
test('projet de deux classifications : compte dans les deux séries et les deux piles du mois, une fois dans Projets distincts ; barre neutre par projet', () => {
  const B = '3 - Data';
  const table = [
    CDV(3, { parent: B, ...HS('P26-104', 'Mixte', { annee_mois: '2026-09', objet_cout: 'P26-104', jh_interne: 10 }) }),
    CDV(3, { parent: B, ...PR('P26-104', 'Mixte', { annee_mois: '2026-09', jh_interne: 5 }) }),
  ];
  const m = modele(table);
  assert.equal(serie(m.repartitions.nombre, 'Hors Socle').valeur, 1);
  assert.equal(serie(m.repartitions.nombre, 'PRARCH').valeur, 1);
  proche(serie(m.repartitions.consomme, 'Hors Socle').valeur, 10);
  proche(serie(m.repartitions.consomme, 'PRARCH').valeur, 5);
  const septembre = m.projets_actifs_mois.barres.find((b) => b.annee_mois === '2026-09');
  assert.deepEqual([septembre.hors_socle, septembre.prarch], [1, 1]);
  assert.equal(m.tuiles.projets, entier(1));
  const barre = modele(table, { cdv: B }).repartitions.nombre.barres[0];
  assert.ok(estNeutre(barre.couleur), barre.couleur);
  const sansClassification = modele([CDV(3, { parent: B, ...SC('P26-301', 'Vide', { annee_mois: '2026-09' }) })], { cdv: B }).repartitions.nombre.barres[0];
  assert.ok(estNeutre(sansClassification.couleur), sansClassification.couleur);
});

// SPEC-0006 CA-56
test('un projet inactif depuis 2024 reste dans la tuile, le panneau (« Juin 2024 ») et le tableau', () => {
  const B = '3 - Data';
  const table = [
    CDV(3, { parent: B, ...HS('P24-001', 'Vieux', { annee_mois: '2024-06', jh_interne: 2 }) }),
    CDV(3, { parent: B, ...HS('P26-104', 'Actif', { annee_mois: '2026-09', jh_interne: 1 }) }),
  ];
  const opts = { projets: { 'P24-001': { alerte: 'inactif', derniere: '2024-06', premiere: '2024-06' } }, dernier: '2026-09' };
  const m = modele(table, { panneaux: ['inactifs'], deplies: [[B]] }, opts);
  assert.equal(m.tuiles.inactifs, entier(1));
  const ligneVieux = m.panneaux.inactifs.lignes.find((l) => l.cle === 'P24-001');
  assert.ok(ligneVieux, 'le projet figure dans le panneau');
  assert.equal(ligneVieux.derniere_saisie, 'Juin 2024');
  assert.equal(projetDe(m, B, 'P24-001').badge_alerte, 'Inactif > 3 mois');
});
