'use strict';
// SPEC-0009 : Vue Prestataire, vérifiée sur le modèle de vue (fonctions pures, ADR-0005).
// Interface appelée (etatInitialPrestataire, modelePrestataire) : tests/js/README.md, section « Vue Prestataire ».
// Fonctionnalité non implémentée à l'écriture de ces tests : ils échouent tant que le code n'existe pas.

const test = require('node:test');
const assert = require('node:assert/strict');
const { affichage, moteur, ligne, donnees, jh, estPourcentage, lireNombre } = require('./outils');

const AUCUN_PRESTATAIRE = 'Aucun prestataire pour cette sélection.';
const AUCUN_PROJET = 'Aucun projet pour cette sélection.';
const PLUSIEURS = 'plusieurs';
const MOIS_ISOLE = "Chiffres du mois sélectionné uniquement (l'évolution mensuelle reste sur toute la période).";

function norm(texte) {
  return String(texte).replace(/[\s  ]+/g, ' ').replace(/’/g, "'").trim();
}

function proche(reel, attendu, tolerance = 1e-9) {
  assert.ok(Math.abs(reel - attendu) <= tolerance, `${reel} ≠ ${attendu}`);
}

const P = 'A.5.2.1';
const Q = 'A.5.0.0';

/** Colonnes d'un prestataire fictif (`est_prestataire` vrai). */
const PRESTA = (id, nom = `Prestataire, ${id}`) => ({ id_collaborateur: id, nom, est_prestataire: true });
const INTERNE = (id = 'a1', nom = 'Exemple, Alice') => ({ id_collaborateur: id, nom, est_prestataire: false });

const CDV = (n, valeurs = {}) => {
  const parent = valeurs.parent ?? `${n} - Chaîne ${n}`;
  return ligne({ cdv: n, groupe_activite: 'CDV', regroupement_departement: parent, ordre_regroupement: n, ordre_parent: n, ...valeurs, parent });
};
const TRANS = (parent, groupe, ordre, valeurs = {}) =>
  ligne({ parent, cdv: null, groupe_activite: groupe, regroupement_departement: groupe || 'Non classé', ordre_regroupement: ordre, ordre_parent: ordre, ...valeurs });
const PIN = (valeurs = {}) => TRANS('PIN-1 Instance', 'PIN', 20, valeurs);
const POST = (valeurs = {}) => TRANS('Activités post projets', 'Activité post projets', 30, valeurs);
const PROJET = (code, libelleProjet = `Projet ${code}`, activite = `${code} ${libelleProjet}`) => ({
  activite,
  code_projet: code,
  cle_projet: code,
  categorie: 'Projets',
  libelle_projet: libelleProjet,
});
const TERMINE = (activite = 'P21-138 Ancien projet') => ({
  activite,
  code_projet: activite.split(' ')[0],
  cle_projet: activite.split(' ')[0],
  categorie: 'Activités projets terminés',
  libelle_projet: activite.split(' ').slice(1).join(' '),
});
const AUTRE = (activite) => ({ activite, categorie: 'Autres activités' });

function modele(table, etat = {}, { moteurUtilise } = {}) {
  const { modelePrestataire, etatInitialPrestataire } = affichage();
  return modelePrestataire(donnees(table), { ...etatInitialPrestataire(), ...etat }, moteurUtilise || moteur());
}

function modeleDepartement(table, etat = {}) {
  const { modeleDepartement: m, etatInitialDepartement } = affichage();
  return m(donnees(table), { ...etatInitialDepartement(), ...etat }, moteur());
}

function modeleCdv(table, etat = {}) {
  const { modeleCdv: m, etatInitialCdv } = affichage();
  return m(donnees(table), { ...etatInitialCdv(), ...etat }, moteur());
}

const HEX_CDV = { 1: '#7E9BC7', 2: '#F5AE7E', 3: '#7FD4BD', 4: '#F4A0C2', 5: '#FDD37F' };
function estCouleurCdv(couleur, n) {
  return couleur === `var(--cdv-${n})` || (HEX_CDV[n] !== undefined && String(couleur).toUpperCase() === HEX_CDV[n]);
}

function detail(m) {
  return m.detail.lignes.map((l) => [l.id_collaborateur, l.total]);
}

function croisement(m) {
  return m.croisement.lignes.map((l) => [l.cle, l.total, l.jh_prestataires, norm(l.part)]);
}

function pct(n) {
  return norm(`${n} %`);
}

// --- Filtres -------------------------------------------------------------------------------------------

// SPEC-0009 CA-4
test('filtres Période et Pôle OGUR identiques à ceux de la Vue Département ; Regroupements « Tous » à l’ouverture', () => {
  const tables = [
    // SPEC-0004 CA-1 : mois sur deux années, dans le désordre.
    [ligne({ annee_mois: '2027-01' }), ligne({ annee_mois: '2026-11' }), ligne({ annee_mois: '2026-12' })],
    // SPEC-0004 CA-3 : pôles triés segment par segment.
    [ligne({ pole: 'A.5.10.0' }), ligne({ pole: 'A.5.2.1' }), ligne({ pole: 'A.5.0.0', ...PRESTA('p1') })],
  ];
  for (const table of tables) {
    const dep = modeleDepartement(table).filtres;
    const m = modele(table).filtres;
    for (const nom of ['periode', 'pole']) {
      assert.deepEqual(m[nom].map((o) => [o.valeur, norm(o.libelle)]), dep[nom].map((o) => [o.valeur, norm(o.libelle)]), nom);
    }
  }
  const etat = affichage().etatInitialPrestataire();
  assert.equal(etat.periode, null);
  assert.equal(etat.pole, null);
  assert.equal(etat.regroupements, 'tous');
  assert.deepEqual(etat.tri, {});
});

// SPEC-0009 CA-5
test('mois, pôle et « CDV numérotées » : tout porte sur les lignes de prestataire filtrées ; l’évolution garde tous les mois', () => {
  const table = [
    CDV(3, { ...PRESTA('p1'), ...PROJET('P26-104'), annee_mois: '2026-09', pole: P, jh_interne: 0, jh_at: 4 }),
    CDV(3, { ...PRESTA('p1'), ...PROJET('P26-104'), annee_mois: '2026-08', pole: P, jh_interne: 0, jh_at: 2 }),
    PIN({ ...PRESTA('p1'), ...AUTRE('Réunion'), annee_mois: '2026-09', pole: P, jh_interne: 0, jh_at: 8 }),
    CDV(3, { ...PRESTA('p2'), ...PROJET('P26-104'), annee_mois: '2026-09', pole: Q, jh_interne: 0, jh_at: 16 }),
    CDV(3, { ...PRESTA('p2'), ...PROJET('P26-104'), annee_mois: '2026-10', pole: Q, jh_interne: 0, jh_at: 32 }),
    CDV(3, { ...INTERNE(), ...PROJET('P26-104'), annee_mois: '2026-09', pole: P, jh_interne: 12 }),
    PIN({ ...INTERNE(), ...AUTRE('Réunion'), annee_mois: '2026-09', pole: P, jh_interne: 100 }),
  ];
  const m = modele(table, { periode: '2026-09', pole: P, regroupements: 'cdv' });
  assert.equal(m.tuiles.prestataires, '1');
  assert.equal(m.tuiles.total_jh, jh(4));
  assert.equal(norm(m.tuiles.projets_suivis), norm(`1 • ${jh(4)} JH`));
  assert.ok(estPourcentage(m.tuiles.part_departement, 25), m.tuiles.part_departement);
  assert.deepEqual(m.parents.barres.map((b) => [b.parent, b.total]), [['3 - Chaîne 3', 4]]);
  assert.deepEqual(m.groupes.parts.map((p) => [p.groupe, p.total]), [['CDV', 4]]);
  assert.deepEqual(m.repartition.parts.map((p) => [p.rang, p.total]), [[1, 4]]);
  assert.deepEqual(detail(m), [['p1', 4]]);
  assert.deepEqual(croisement(m), [['P26-104', 16, 4, pct(25)]]);
  // Évolution : pôle P et lignes de CDV, lignes de prestataire seulement, sur tous les mois de la table.
  assert.deepEqual(m.evolution.barres.map((b) => [b.annee_mois, b.jh_interne, b.jh_at]), [['2026-08', 0, 2], ['2026-09', 0, 4], ['2026-10', 0, 0]]);
  // Aucune ligne interne : ni Alice (12 JH, puis 100 JH hors CDV) dans le détail, ni ses JH dans les répartitions.
  assert.ok(m.detail.lignes.every((l) => l.id_collaborateur !== 'a1'));
  proche(m.groupes.total, 4);
  proche(m.repartition.total, 4);
});

// SPEC-0009 CA-6
test('indication : cumul sur 3 mois, ou mois isolé', () => {
  const table = ['2026-08', '2026-09', '2026-10'].map((annee_mois) => ligne({ ...PRESTA('p1'), annee_mois }));
  assert.equal(norm(modele(table).indication), 'Chiffres cumulés sur les 3 mois disponibles.');
  assert.equal(norm(modele(table, { periode: '2026-09' }).indication), norm(MOIS_ISOLE));
});

// --- Tuiles ---------------------------------------------------------------------------------------------------

// SPEC-0009 CA-8
test('Prestataires distincts compte les id_collaborateur, ligne à 0 JH comprise ; Total JH des seules lignes de prestataire', () => {
  const table = [
    PIN({ ...PRESTA('p1', 'Prestataire, ancien'), annee_mois: '2026-08', jh_interne: 0, jh_at: 8 }),
    PIN({ ...PRESTA('p1', 'Prestataire, xyz_at_0001'), annee_mois: '2026-09', jh_interne: 0, jh_at: 12 }),
    PIN({ ...PRESTA('p2'), annee_mois: '2026-09', jh_interne: 0, jh_at: 0 }),
    PIN({ ...INTERNE(), annee_mois: '2026-09', jh_interne: 60 }),
  ];
  const m = modele(table);
  assert.equal(m.tuiles.prestataires, '2');
  assert.equal(m.tuiles.total_jh, jh(20));
  // Cas limite « Prestataire sous deux noms » : une seule ligne, sous le nom le plus récent.
  assert.deepEqual(m.detail.lignes.map((l) => [l.id_collaborateur, norm(l.nom)]), [['p1', 'Prestataire, xyz_at_0001'], ['p2', 'Prestataire, p2']]);
});

// SPEC-0009 CA-9
test('Projets suivis : cle_projet distinctes et Total JH des lignes de projet, sans les Activités projets terminés', () => {
  const table = [
    CDV(3, { ...PRESTA('p1'), ...PROJET('P26-104', 'Lot 2', 'P26-104 Lot 1'), jh_interne: 4 }),
    CDV(3, { ...PRESTA('p2'), ...PROJET('P26-104', 'Lot 2', 'P26-104 Lot 2'), jh_interne: 6 }),
    POST({ ...PRESTA('p1'), ...TERMINE(), jh_interne: 3 }),
    CDV(3, { ...INTERNE(), ...PROJET('P26-999'), jh_interne: 50 }),
  ];
  assert.equal(norm(modele(table).tuiles.projets_suivis), norm(`1 • ${jh(10)} JH`));
});

// SPEC-0009 CA-10
test('Part du département : même périmètre au numérateur et au dénominateur ; « 0 % » sur un total nul', () => {
  const table = [
    PIN({ ...PRESTA('p1'), pole: P, jh_interne: 0, jh_at: 30 }),
    PIN({ ...INTERNE(), pole: P, jh_interne: 30 }),
    CDV(3, { ...INTERNE('b1', 'Exemple, Bruno'), pole: Q, jh_interne: 60 }),
    PIN({ ...PRESTA('p2'), pole: 'A.5.3.0', jh_interne: 0, jh_at: 0 }),
  ];
  assert.ok(estPourcentage(modele(table).tuiles.part_departement, 25), modele(table).tuiles.part_departement);
  assert.ok(estPourcentage(modele(table, { pole: P }).tuiles.part_departement, 50), 'dénominateur restreint au pôle');
  assert.ok(estPourcentage(modele(table, { regroupements: 'hors_cdv' }).tuiles.part_departement, 50), 'dénominateur restreint aux regroupements');
  assert.ok(estPourcentage(modele(table, { pole: 'A.5.3.0' }).tuiles.part_departement, 0), 'total nul');
});

// --- Graphiques -------------------------------------------------------------------------------------------------

// SPEC-0009 CA-11
test('répartition par regroupement : une barre par parent non nul, ordre ordre_parent, une seule série, couleur du parent', () => {
  const table = [
    PIN({ ...PRESTA('p1'), jh_interne: 0, jh_at: 2 }),
    CDV(4, { ...PRESTA('p1'), jh_interne: 1, jh_at: 3 }),
    CDV(2, { ...PRESTA('p2'), jh_interne: 0, jh_at: 1 }),
    CDV(5, { ...PRESTA('p2'), jh_interne: 0, jh_at: 0 }),
    CDV(6, { ...INTERNE(), jh_interne: 9 }),
  ];
  const m = modele(table);
  assert.deepEqual(m.parents.barres.map((b) => [b.parent, b.total]), [['2 - Chaîne 2', 1], ['4 - Chaîne 4', 4], ['PIN-1 Instance', 2]]);
  const couleur = (parent) => m.parents.barres.find((b) => b.parent === parent).couleur;
  assert.ok(estCouleurCdv(couleur('4 - Chaîne 4'), 4), couleur('4 - Chaîne 4'));
  const fondPin = modeleCdv(table, { regroupements: 'tous' }).tableau.blocs.find((b) => b.cle === 'PIN-1 Instance').fond;
  assert.equal(couleur('PIN-1 Instance'), fondPin);
});

// SPEC-0009 CA-12
test('camembert par groupe d’activité : celui de la Vue Département sur les seules lignes de la sélection', () => {
  const selection = [
    PIN({ ...PRESTA('p1'), annee_mois: '2026-09', pole: P, jh_interne: 0, jh_at: 6 }),
    CDV(3, { ...PRESTA('p1'), annee_mois: '2026-09', pole: P, jh_interne: 0, jh_at: 3 }),
    TRANS('RAF Exemple', '', 99, { ...PRESTA('p2'), annee_mois: '2026-09', pole: P, jh_interne: 0, jh_at: 1 }),
    TRANS('TRF Transfert', 'TRF', 40, { ...PRESTA('p2'), annee_mois: '2026-09', pole: P, jh_interne: 0, jh_at: 0.2 }),
  ];
  const horsSelection = [
    TRANS('TRF Transfert', 'TRF', 40, { ...INTERNE(), annee_mois: '2026-09', pole: P, jh_interne: 50 }),
    PIN({ ...PRESTA('p1'), annee_mois: '2026-08', pole: P, jh_interne: 0, jh_at: 40 }),
    PIN({ ...PRESTA('p1'), annee_mois: '2026-09', pole: Q, jh_interne: 0, jh_at: 40 }),
  ];
  const m = modele([...selection, ...horsSelection], { periode: '2026-09', pole: P });
  assert.deepEqual(m.groupes, modeleDepartement(selection).groupes);
});

// SPEC-0009 CA-13
test('camembert des catégories : parts 3 et 7, couleurs taupe et bleu acier ; part Projets non dessinée', () => {
  const table = [
    POST({ ...PRESTA('p1'), ...TERMINE(), jh_interne: 0, jh_at: 3 }),
    PIN({ ...PRESTA('p1'), ...AUTRE('Réunion'), jh_interne: 0, jh_at: 7 }),
    CDV(3, { ...INTERNE(), ...PROJET('P26-104'), jh_interne: 20 }),
  ];
  const parts = modele(table).repartition.parts;
  assert.deepEqual(parts.map((p) => [p.rang, norm(p.libelle), p.total, p.couleur]), [
    [2, 'Activités projets terminés', 3, 'var(--taupe)'],
    [3, 'Autres activités', 7, 'var(--bleu-acier)'],
  ]);
});

// SPEC-0009 CA-14
test('évolution mensuelle : trois piles, des seules lignes de prestataire, avec un mois choisi', () => {
  const table = [
    PIN({ ...PRESTA('p1'), annee_mois: '2026-08', jh_interne: 1, jh_at: 2 }),
    PIN({ ...PRESTA('p1'), annee_mois: '2026-09', jh_interne: 0, jh_at: 3 }),
    PIN({ ...INTERNE(), annee_mois: '2026-09', jh_interne: 50 }),
    PIN({ ...INTERNE(), annee_mois: '2026-10', jh_interne: 50 }),
  ];
  const m = modele(table, { periode: '2026-09' });
  assert.deepEqual(m.evolution.barres.map((b) => [b.annee_mois, norm(b.libelle), b.jh_interne, b.jh_at]), [
    ['2026-08', 'Août 2026', 1, 2],
    ['2026-09', 'Septembre 2026', 0, 3],
    ['2026-10', 'Octobre 2026', 0, 0],
  ]);
  assert.equal(m.evolution.totaux_affiches, true);
});

// --- Détail par prestataire ---------------------------------------------------------------------------------------

const JEU_DETAIL = [
  CDV(3, { ...PRESTA('p1'), ...PROJET('P26-104'), pole: P, jh_interne: 0, jh_at: 8 }),
  CDV(3, { ...PRESTA('p1'), ...PROJET('P26-105'), pole: P, jh_interne: 0, jh_at: 1 }),
  PIN({ ...PRESTA('p1'), ...AUTRE('Réunion'), pole: P, jh_interne: 0, jh_at: 5 }),
  PIN({ ...PRESTA('p2', 'Prestataire, abc_at_0002'), ...AUTRE('Réunion'), pole: 'A.5.10.0', jh_interne: 0, jh_at: 3 }),
  CDV(4, { ...PRESTA('p3', 'Prestataire, mno_at_0003'), ...PROJET('P26-200'), pole: Q, jh_interne: 0, jh_at: 6 }),
  CDV(3, { ...INTERNE(), ...PROJET('P26-104'), pole: P, jh_interne: 40 }),
];

// SPEC-0009 CA-15
test('détail : une ligne par prestataire, autant que la tuile, par JH décroissant ; somme = Total JH', () => {
  const m = modele(JEU_DETAIL);
  assert.equal(m.detail.lignes.length, Number(m.tuiles.prestataires));
  assert.deepEqual(m.detail.lignes.map((l) => [l.id_collaborateur, norm(l.nom), l.pole, l.rattachement, l.projets, l.total]), [
    ['p1', 'Prestataire, p1', P, 'CDV 3', 2, 14],
    ['p3', 'Prestataire, mno_at_0003', Q, 'CDV 4', 1, 6],
    ['p2', 'Prestataire, abc_at_0002', 'A.5.10.0', 'PIN-1 Instance', 0, 3],
  ]);
  const somme = m.detail.lignes.reduce((s, l) => s + l.total, 0);
  proche(somme, lireNombre(m.tuiles.total_jh), 0.05);
  assert.equal(m.detail.message, null);
});

// SPEC-0009 CA-29
test('le nom « Prestataire, xyz_at_0001 » est affiché tel quel dans le détail', () => {
  const m = modele([PIN({ ...PRESTA('xyz_at_0001', 'Prestataire, xyz_at_0001'), jh_at: 2 })]);
  assert.equal(m.detail.lignes[0].nom, 'Prestataire, xyz_at_0001');
});

// SPEC-0009 CA-30
test('une personne dont seule une ligne est de prestataire compte, dans la vue, pour cette seule ligne', () => {
  const table = [
    PIN({ ...PRESTA('p3', 'Prestataire, p3'), annee_mois: '2026-09', jh_interne: 0, jh_at: 4 }),
    PIN({ ...INTERNE('p3', 'Exemple, Paula'), annee_mois: '2026-10', jh_interne: 6 }),
  ];
  const m = modele(table);
  assert.deepEqual(detail(m), [['p3', 4]]);
  assert.equal(m.tuiles.prestataires, '1');
  assert.equal(m.tuiles.total_jh, jh(4));
});

// SPEC-0009 CA-16
test('Pôle OGUR : pôles distincts de ses lignes de la sélection, triés segment par segment', () => {
  const table = [
    PIN({ ...PRESTA('p1'), pole: 'A.5.10.0', jh_at: 1 }),
    PIN({ ...PRESTA('p1'), pole: 'A.5.2.1', jh_at: 1 }),
    PIN({ ...PRESTA('p1'), pole: 'A.5.2.1', annee_mois: '2026-08', jh_at: 1 }),
  ];
  assert.equal(modele(table).detail.lignes[0].pole, 'A.5.2.1, A.5.10.0');
});

// SPEC-0009 CA-17
test('rattachement principal : parent de plus grand Total JH positif, le premier en ordre_parent à égalité, « — » sans total positif', () => {
  const rattachement = (table) => modele(table).detail.lignes.map((l) => [l.id_collaborateur, l.rattachement]);
  // `jh_interne: 0` partout : `ligne()` pose 1 JH interne par défaut, ce qui fausserait les totaux du critère.
  const X = { ...PRESTA('p1'), jh_interne: 0 };
  assert.deepEqual(rattachement([CDV(3, { ...X, jh_at: 8 }), PIN({ ...X, jh_at: 5 })]), [['p1', 'CDV 3']]);
  assert.deepEqual(rattachement([PIN({ ...X, jh_at: 5 }), CDV(3, { ...X, jh_at: 5 })]), [['p1', 'CDV 3']]);
  assert.deepEqual(rattachement([PIN({ ...X, jh_at: 0 }), CDV(3, { ...X, jh_at: 0 })]), [['p1', '—']]);
  assert.deepEqual(rattachement([PIN({ ...X, jh_at: 2 }), CDV(3, { ...X, jh_at: -4 })]), [['p1', 'PIN-1 Instance']]);
});

// SPEC-0009 CA-18
test('tri du détail : Prestataire alphabétique puis inversé, Nombre de projets décroissant ; aucune ligne dépliable', () => {
  const ordre = (tri) => modele(JEU_DETAIL, { tri }).detail.lignes.map((l) => l.id_collaborateur);
  assert.deepEqual(ordre({}), ['p1', 'p3', 'p2'], 'JH décroissant à l’état initial');
  assert.deepEqual(ordre({ colonne: 'nom', sens: 'asc' }), ['p2', 'p3', 'p1'], 'abc, mno, p1');
  assert.deepEqual(ordre({ colonne: 'nom', sens: 'desc' }), ['p1', 'p3', 'p2']);
  assert.deepEqual(ordre({ colonne: 'projets', sens: 'desc' }), ['p1', 'p3', 'p2']);
  assert.deepEqual(ordre({ colonne: 'pole', sens: 'asc' }), ['p3', 'p1', 'p2'], 'A.5.0.0, A.5.2.1, A.5.10.0');
  assert.deepEqual(ordre({ colonne: 'total', sens: 'asc' }), ['p2', 'p3', 'p1']);
  for (const l of modele(JEU_DETAIL).detail.lignes) assert.notEqual(l.depliable, true);
});

/** Double du moteur qui fausse de +0,5 JH `groupes[0]` des requêtes dont `regrouper` contient `id_collaborateur`. */
function moteurFausse() {
  const vrai = moteur();
  return {
    ...vrai,
    agreger(lignes, requete) {
      const resultat = vrai.agreger(lignes, requete);
      if ((requete.regrouper || []).includes('id_collaborateur') && resultat.groupes.length) {
        resultat.groupes[0] = { ...resultat.groupes[0], jh_at: resultat.groupes[0].jh_at + 0.5 };
      }
      return resultat;
    },
  };
}

function lireAlerte(alerte) {
  const m = /^Écart de cohérence : somme des lignes \((.+) JH\) ≠ total \((.+) JH\)\.$/.exec(norm(alerte || ''));
  return m ? { somme: lireNombre(m[1]), total: lireNombre(m[2]) } : null;
}

// SPEC-0009 CA-19
test('un écart de plus de 0,01 JH entre la somme du détail et la tuile Total JH s’affiche en tête du détail', () => {
  assert.equal(modele(JEU_DETAIL).detail.alerte, null);
  const a = lireAlerte(modele(JEU_DETAIL, {}, { moteurUtilise: moteurFausse() }).detail.alerte);
  assert.ok(a, 'alerte attendue en tête du détail');
  proche(a.total, 23, 0.05);
  proche(a.somme, 23.5, 0.05);
});

// --- Croisement prestataire × projet -------------------------------------------------------------------------------

// SPEC-0009 CA-20
test('croisement : Total JH et JH prestataires sur le même périmètre (pôle compris)', () => {
  const table = [
    CDV(3, { ...PRESTA('p1'), ...PROJET('P26-104'), pole: P, jh_interne: 0, jh_at: 10 }),
    CDV(3, { ...INTERNE(), ...PROJET('P26-104'), pole: P, jh_interne: 30 }),
    CDV(3, { ...INTERNE('b1', 'Exemple, Bruno'), ...PROJET('P26-104'), pole: Q, jh_interne: 60 }),
  ];
  assert.deepEqual(croisement(modele(table)), [['P26-104', 100, 10, pct(10)]]);
  assert.deepEqual(croisement(modele(table, { pole: P })), [['P26-104', 40, 10, pct(25)]]);
  const l = modele(table).croisement.lignes[0];
  assert.equal(l.code, 'P26-104');
  assert.equal(l.projet, 'Projet P26-104');
  assert.equal(l.rattachement, 'CDV 3');
});

// SPEC-0009 CA-21
test('croisement trié par part décroissante (avant arrondi), puis Total JH ; projet sans prestataire à 0 % ; total nul ou négatif exclu', () => {
  const table = [
    CDV(3, { ...PRESTA('p1'), ...PROJET('P26-001'), jh_at: 5, jh_interne: 0 }),
    CDV(3, { ...INTERNE(), ...PROJET('P26-001'), jh_interne: 5 }),
    CDV(3, { ...INTERNE(), ...PROJET('P26-002'), jh_interne: 20 }),
    CDV(3, { ...PRESTA('p1'), ...PROJET('P26-003'), jh_at: 2, jh_interne: 0 }),
    CDV(3, { ...INTERNE(), ...PROJET('P26-003'), jh_interne: -2 }),
    CDV(3, { ...INTERNE(), ...PROJET('P26-004'), jh_interne: -3 }),
    CDV(3, { ...PRESTA('p2'), ...PROJET('P26-005'), jh_at: 10, jh_interne: 0 }),
    CDV(3, { ...INTERNE(), ...PROJET('P26-005'), jh_interne: 10 }),
    // 50,4 % et 49,6 % : même part arrondie, mais l'ordre suit la part avant arrondi.
    CDV(3, { ...PRESTA('p2'), ...PROJET('P26-006'), jh_at: 49.6, jh_interne: 0 }),
    CDV(3, { ...INTERNE(), ...PROJET('P26-006'), jh_interne: 50.4 }),
    CDV(3, { ...PRESTA('p2'), ...PROJET('P26-007'), jh_at: 50.4, jh_interne: 0 }),
    CDV(3, { ...INTERNE(), ...PROJET('P26-007'), jh_interne: 49.6 }),
  ];
  const m = modele(table);
  assert.deepEqual(m.croisement.lignes.map((l) => l.cle), ['P26-007', 'P26-005', 'P26-001', 'P26-006', 'P26-002']);
  const sansPresta = m.croisement.lignes.find((l) => l.cle === 'P26-002');
  assert.equal(sansPresta.jh_prestataires, 0);
  assert.equal(norm(sansPresta.part), pct(0));
});

// SPEC-0009 CA-22
test('croisement : un projet sous deux Parents a une ligne « plusieurs » ; « CDV numérotées » écarte ses lignes hors CDV ; jamais d’Activités projets terminés', () => {
  const table = [
    CDV(2, { ...PRESTA('p1'), ...PROJET('P26-210'), jh_at: 2, jh_interne: 0 }),
    CDV(5, { ...INTERNE(), ...PROJET('P26-210'), jh_interne: 2 }),
    CDV(3, { ...PRESTA('p1'), ...PROJET('P26-104'), jh_at: 4, jh_interne: 0 }),
    CDV(3, { ...INTERNE(), ...PROJET('P26-104'), jh_interne: 4 }),
    PIN({ ...PRESTA('p1'), ...PROJET('P26-104'), jh_at: 10, jh_interne: 0 }),
    PIN({ ...INTERNE(), ...PROJET('P26-104'), jh_interne: 10 }),
    POST({ ...PRESTA('p1'), ...TERMINE(), jh_at: 50, jh_interne: 0 }),
  ];
  const tous = modele(table);
  const ligne210 = tous.croisement.lignes.filter((l) => l.cle === 'P26-210');
  assert.equal(ligne210.length, 1);
  assert.equal(ligne210[0].rattachement, PLUSIEURS);
  assert.deepEqual(croisement(tous).find((l) => l[0] === 'P26-104'), ['P26-104', 28, 14, pct(50)]);
  const cdv = modele(table, { regroupements: 'cdv' });
  assert.deepEqual(croisement(cdv).find((l) => l[0] === 'P26-104'), ['P26-104', 8, 4, pct(50)]);
  assert.equal(cdv.croisement.lignes.find((l) => l.cle === 'P26-104').rattachement, 'CDV 3');
  for (const regroupements of ['tous', 'cdv', 'hors_cdv']) {
    assert.ok(!modele(table, { regroupements }).croisement.lignes.some((l) => l.cle === 'P21-138'), regroupements);
  }
});

// --- États ------------------------------------------------------------------------------------------------------------

// SPEC-0009 CA-27
test('sélection sans ligne de prestataire : tuiles à 0, détail vide, répartitions vides ; le croisement liste les projets internes à 0 %', () => {
  const table = [
    CDV(3, { ...INTERNE(), ...PROJET('P26-104'), jh_interne: 5 }),
    PIN({ ...INTERNE(), ...AUTRE('Réunion'), jh_interne: 2 }),
  ];
  const m = modele(table);
  assert.equal(m.tuiles.prestataires, '0');
  assert.equal(m.tuiles.total_jh, jh(0));
  assert.equal(norm(m.tuiles.projets_suivis), norm(`0 • ${jh(0)} JH`));
  assert.ok(estPourcentage(m.tuiles.part_departement, 0), m.tuiles.part_departement);
  assert.equal(norm(m.detail.message), AUCUN_PRESTATAIRE);
  assert.deepEqual(m.detail.lignes, []);
  assert.deepEqual(m.parents.barres, []);
  assert.deepEqual(m.groupes.parts, []);
  assert.deepEqual(m.repartition.parts, []);
  assert.deepEqual(croisement(m), [['P26-104', 5, 0, pct(0)]]);
  assert.equal(m.croisement.message, null);
  // Sans aucun projet : message du croisement.
  const sansProjet = modele([PIN({ ...INTERNE(), ...AUTRE('Réunion'), jh_interne: 2 })]);
  assert.equal(norm(sansProjet.croisement.message), AUCUN_PROJET);
  assert.deepEqual(sansProjet.croisement.lignes, []);
});
