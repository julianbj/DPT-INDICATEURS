'use strict';
// SPEC-0008 : Vue Collaborateur, vérifiée sur le modèle de vue (fonctions pures, ADR-0005).
// Interface appelée (etatInitialCollaborateur, modeleCollaborateur) : tests/js/README.md, section « Vue Collaborateur ».
// Fonctionnalité non implémentée à l'écriture de ces tests : ils échouent tant que le code n'existe pas.

const test = require('node:test');
const assert = require('node:assert/strict');
const { affichage, moteur, ligne, donnees, jh, estPourcentage, lireNombre } = require('./outils');

const CHOISIR = '— Choisir un collaborateur —';
const INVITE = 'Choisissez un collaborateur dans la liste.';
const VIDE = 'Aucune donnée pour cette sélection.';
const VIDE_PANNEAU = 'Aucune ligne.';
const PLUSIEURS = 'plusieurs';
const MOIS_ISOLE = "Chiffres du mois sélectionné uniquement (l'évolution mensuelle d'un collaborateur reste sur toute la période).";
const COULEURS_CATEGORIES = { 1: 'var(--rose-vif)', 2: 'var(--taupe)', 3: 'var(--bleu-acier)' };

/** Texte comparable : espaces (y compris insécables) réduites, apostrophe typographique ramenée à « ' ». */
function norm(texte) {
  return String(texte).replace(/[\s  ]+/g, ' ').replace(/’/g, "'").trim();
}

function proche(reel, attendu, tolerance = 1e-9) {
  assert.ok(Math.abs(reel - attendu) <= tolerance, `${reel} ≠ ${attendu}`);
}

// --- Lignes synthétiques -----------------------------------------------------------------------------

const ALICE = { id_collaborateur: 'a1', nom: 'Exemple, Alice' };
const PAUL = { id_collaborateur: 'm1', nom: 'Martin, Paul' };

/** Ligne d'un Parent de CDV, colonnes d'affichage calculées comme en Python (ordre_parent = numéro). */
const CDV = (n, valeurs = {}) => {
  const parent = valeurs.parent ?? `${n} - Chaîne ${n}`;
  return ligne({ cdv: n, groupe_activite: 'CDV', regroupement_departement: parent, ordre_regroupement: n, ordre_parent: n, ...valeurs, parent });
};
/** Ligne d'un Parent transverse (hors CDV). */
const TRANS = (parent, groupe, ordre, valeurs = {}) =>
  ligne({ parent, cdv: null, groupe_activite: groupe, regroupement_departement: groupe || 'Non classé', ordre_regroupement: ordre, ordre_parent: ordre, ...valeurs });
const PIN = (valeurs = {}) => TRANS('PIN-1 Instance', 'PIN', 20, valeurs);
const POST = (valeurs = {}) => TRANS('Activités post projets', 'Activité post projets', 30, valeurs);

/** Colonnes d'une ligne de catégorie `Projets` (rang 1), `libelle_projet` identique sur toutes les lignes de la clé. */
const PROJET = (code, libelleProjet, activite = `${code} ${libelleProjet}`) => ({
  activite,
  code_projet: code,
  cle_projet: code,
  categorie: 'Projets',
  libelle_projet: libelleProjet,
});
/** Colonnes d'une ligne `Activités projets terminés` (rang 2) dont l'activité commence par un code projet. */
const TERMINE = (activite = 'P21-138 Ancien projet') => ({
  activite,
  code_projet: activite.split(' ')[0],
  cle_projet: activite.split(' ')[0],
  categorie: 'Activités projets terminés',
  libelle_projet: activite.split(' ').slice(1).join(' '),
});
/** Colonnes d'une ligne `Autres activités` (rang 3). */
const AUTRE = (activite) => ({ activite, categorie: 'Autres activités' });

function modele(table, etat = {}, { moteurUtilise } = {}) {
  const { modeleCollaborateur, etatInitialCollaborateur } = affichage();
  return modeleCollaborateur(donnees(table), { ...etatInitialCollaborateur(), ...etat }, moteurUtilise || moteur());
}

function modeleDepartement(table, etat = {}) {
  const { modeleDepartement: m, etatInitialDepartement } = affichage();
  return m(donnees(table), { ...etatInitialDepartement(), ...etat }, moteur());
}

function modeleCdv(table, etat = {}) {
  const { modeleCdv: m, etatInitialCdv } = affichage();
  return m(donnees(table), { ...etatInitialCdv(), ...etat }, moteur());
}

function categorie(m, rang) {
  const c = m.categories.find((x) => x.rang === rang);
  assert.ok(c, `catégorie de rang ${rang} absente : ${JSON.stringify(m.categories.map((x) => x.rang))}`);
  return c;
}

function lignesPanneau(panneau) {
  return panneau.groupes ? panneau.groupes.flatMap((g) => g.lignes) : panneau.lignes;
}

function bloc(m, cle) {
  const b = m.tableau.blocs.find((x) => x.cle === cle);
  assert.ok(b, `bloc ${cle} absent : ${JSON.stringify(m.tableau.blocs.map((x) => x.cle))}`);
  return b;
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

/** « N • X JH » → { n, x }. */
function lireCategorie(valeur) {
  const m = /^(\d+) • (.+) JH$/.exec(norm(valeur));
  assert.ok(m, `valeur de tuile de catégorie illisible : ${valeur}`);
  return { n: Number(m[1]), x: lireNombre(m[2]) };
}

function valeurCategorie(n, x) {
  return norm(`${n} • ${jh(x)} JH`);
}

/** Les éléments de la fiche (tout sauf les filtres, l'indication et le message). */
function fiche(m) {
  return { tuiles: m.tuiles, categories: m.categories, evolution: m.evolution, parents: m.parents, repartition: m.repartition, tableau: m.tableau };
}

// Jeu de SPEC-0008 CA-12 (Alice, septembre 2026), avec des lignes de Paul qui ne doivent jamais entrer.
const JEU_CA12 = [
  CDV(3, { ...ALICE, ...PROJET('P26-104', 'Lot 2', 'P26-104 Lot 1'), jh_interne: 10 }),
  CDV(3, { ...ALICE, ...PROJET('P26-104', 'Lot 2', 'P26-104 Lot 2'), jh_interne: 20 }),
  POST({ ...ALICE, ...TERMINE(), jh_interne: 5 }),
  PIN({ ...ALICE, ...AUTRE('Réunion'), jh_interne: 4 }),
  PIN({ ...ALICE, ...AUTRE('Veille'), jh_interne: 0 }),
  PIN({ ...PAUL, ...AUTRE('Réunion'), jh_interne: 50 }),
  CDV(3, { ...PAUL, ...PROJET('P26-999', 'Autre'), jh_interne: 7 }),
  POST({ ...PAUL, ...TERMINE('P20-001 Vieux'), jh_interne: 3 }),
];

// --- Choix du collaborateur --------------------------------------------------------------------------

// SPEC-0008 CA-4
test('la liste propose l’option initiale puis un nom affiché par id_collaborateur, alphabétique, quelle que soit la période', () => {
  const table = [
    ligne({ id_collaborateur: 'xyz_at_0001', nom: 'Prestataire, xyz_at_0001', est_prestataire: true, annee_mois: '2026-10', jh_at: 2, jh_interne: 0 }),
    ligne({ id_collaborateur: 'a1', nom: 'EXEMPLE Alice', annee_mois: '2026-10' }),
    ligne({ id_collaborateur: 'm1', nom: 'Martin, Paul', annee_mois: '2026-09' }),
    ligne({ id_collaborateur: 'a1', nom: 'Exemple, Alice', annee_mois: '2026-09' }),
  ];
  const attendu = [
    [null, CHOISIR],
    ['a1', 'EXEMPLE Alice'],
    ['m1', 'Martin, Paul'],
    ['xyz_at_0001', 'Prestataire, xyz_at_0001'],
  ];
  for (const periode of [null, '2026-09', '2026-10']) {
    const options = modele(table, { periode }).filtres.collaborateur;
    assert.deepEqual(options.map((o) => [o.valeur, norm(o.libelle)]), attendu, String(periode));
  }
});

// SPEC-0008 CA-5
test('deux homonymes sont suivis de leur identifiant entre parenthèses ; un nom sans homonyme n’a pas de suffixe', () => {
  const table = [
    ligne({ id_collaborateur: 'b1', nom: 'Dupont, Jean', annee_mois: '2026-09' }),
    ligne({ id_collaborateur: 'b2', nom: 'Dupont, Jean', annee_mois: '2026-09' }),
    // c1 a porté le même nom, mais son nom affiché (saisie la plus récente) est différent : pas d'homonymie.
    ligne({ id_collaborateur: 'c1', nom: 'Dupont, Jean', annee_mois: '2026-08' }),
    ligne({ id_collaborateur: 'c1', nom: 'Durand, Luc', annee_mois: '2026-09' }),
  ];
  const options = modele(table).filtres.collaborateur;
  const libelles = Object.fromEntries(options.filter((o) => o.valeur !== null).map((o) => [o.valeur, norm(o.libelle)]));
  assert.deepEqual(libelles, { b1: 'Dupont, Jean (b1)', b2: 'Dupont, Jean (b2)', c1: 'Durand, Luc' });
  assert.equal(options.length, 4);
  assert.equal(options[0].valeur, null);
  assert.deepEqual(options.slice(1, 3).map((o) => o.valeur).sort(), ['b1', 'b2'], 'Dupont avant Durand');
});

// SPEC-0008 CA-6
test('état initial : aucun collaborateur, période cumulée, seulement les filtres et l’invitation ; l’option initiale y ramène', () => {
  const { etatInitialCollaborateur } = affichage();
  const etat = etatInitialCollaborateur();
  assert.equal(etat.collaborateur, null);
  assert.equal(etat.periode, null);
  assert.deepEqual(etat.panneaux, []);
  assert.deepEqual(etat.deplies, []);

  const initial = modele(JEU_CA12);
  assert.equal(norm(initial.message), INVITE);
  assert.equal(initial.filtres.periode[0].valeur, null);
  assert.equal(norm(initial.filtres.periode[0].libelle), 'Tous les mois (cumulé)');
  for (const [cle, valeur] of Object.entries(fiche(initial))) assert.equal(valeur, null, `${cle} : rien sans collaborateur`);

  const choisi = modele(JEU_CA12, { collaborateur: 'a1' });
  assert.equal(choisi.message, null);
  assert.ok(choisi.tuiles && choisi.categories && choisi.tableau);
  // Revenir à l'option initiale : l'état « aucun collaborateur choisi », panneaux et dépliages éventuels compris.
  assert.deepEqual(modele(JEU_CA12, { collaborateur: null, panneaux: [1], deplies: ['PIN-1 Instance'] }), initial);
});

// Cas limite « Table vide » : la liste n'a que l'option initiale, et la vue reste sans collaborateur.
test('table vide : la liste n’a que l’option initiale', () => {
  const m = modele([]);
  assert.deepEqual(m.filtres.collaborateur.map((o) => [o.valeur, norm(o.libelle)]), [[null, CHOISIR]]);
  assert.equal(norm(m.message), INVITE);
});

// --- Filtres -------------------------------------------------------------------------------------------

// SPEC-0008 CA-7
test('le filtre Période propose les mêmes options, dans le même ordre, que celui de la Vue Département', () => {
  const tables = [
    // SPEC-0004 CA-1 : mois sur deux années, dans le désordre.
    [ligne({ annee_mois: '2027-01' }), ligne({ annee_mois: '2026-11' }), ligne({ annee_mois: '2026-12' })],
    // SPEC-0004 CA-2 : deux mois de même numéro, d'années différentes.
    [ligne({ annee_mois: '2026-01', jh_interne: 5 }), ligne({ annee_mois: '2027-01', jh_interne: 2 })],
    // Tous les mois de la table, pas seulement ceux du collaborateur choisi.
    [ligne({ ...ALICE, annee_mois: '2026-09' }), ligne({ ...PAUL, annee_mois: '2026-07' })],
  ];
  for (const table of tables) {
    const attendu = modeleDepartement(table).filtres.periode.map((o) => [o.valeur, norm(o.libelle)]);
    for (const collaborateur of [null, 'a1']) {
      assert.deepEqual(modele(table, { collaborateur }).filtres.periode.map((o) => [o.valeur, norm(o.libelle)]), attendu);
    }
  }
});

// SPEC-0008 CA-8
test('collaborateur et mois choisis : tout porte sur ses lignes du mois, sauf l’évolution (tous ses mois) ; aucune ligne d’un autre', () => {
  const table = [
    CDV(3, { ...ALICE, ...PROJET('P26-104', 'Refonte'), annee_mois: '2026-08', jh_interne: 7 }),
    CDV(3, { ...ALICE, ...PROJET('P26-104', 'Refonte'), annee_mois: '2026-09', jh_interne: 3, jh_at: 1 }),
    PIN({ ...ALICE, ...AUTRE('Réunion'), annee_mois: '2026-09', jh_interne: 2 }),
    PIN({ ...ALICE, ...AUTRE('Réunion'), annee_mois: '2026-10', jh_interne: 11 }),
    TRANS('TRF Transfert', 'TRF', 40, { ...PAUL, ...AUTRE('Intrus'), annee_mois: '2026-09', jh_interne: 100, jh_at: 100 }),
    CDV(3, { ...PAUL, ...PROJET('P26-104', 'Refonte'), annee_mois: '2026-09', jh_interne: 1000 }),
  ];
  const m = modele(table, { collaborateur: 'a1', periode: '2026-09', panneaux: [1, 2, 3], deplies: ['3 - Chaîne 3', 'PIN-1 Instance'] });
  assert.equal(m.tuiles.total_jh, jh(6));
  assert.equal(m.tuiles.jh_interne, jh(5));
  assert.equal(m.tuiles.jh_at, jh(1));
  assert.equal(norm(categorie(m, 1).valeur), valeurCategorie(1, 4));
  assert.equal(norm(categorie(m, 3).valeur), valeurCategorie(1, 2));
  assert.deepEqual(lignesPanneau(categorie(m, 1).panneau).map((l) => l.total), [4]);
  assert.deepEqual(lignesPanneau(categorie(m, 3).panneau).map((l) => l.total), [2]);
  assert.deepEqual(m.parents.barres.map((b) => [b.parent, b.jh_interne, b.jh_at]), [['3 - Chaîne 3', 3, 1], ['PIN-1 Instance', 2, 0]]);
  assert.deepEqual(m.repartition.parts.map((p) => [p.rang, p.total]), [[1, 4], [3, 2]]);
  assert.deepEqual(m.tableau.blocs.map((b) => [b.cle, b.total]), [['3 - Chaîne 3', 4], ['PIN-1 Instance', 2]]);
  assert.deepEqual(bloc(m, 'PIN-1 Instance').activites.map((a) => [a.activite, a.total]), [['Réunion', 2]]);
  // L'évolution : toutes les lignes d'Alice, sur tous les mois de la table.
  assert.deepEqual(m.evolution.barres.map((b) => [b.annee_mois, b.jh_interne, b.jh_at]), [['2026-08', 7, 0], ['2026-09', 5, 1], ['2026-10', 11, 0]]);
  // Aucune ligne de Paul dans un élément de la fiche.
  const texteFiche = JSON.stringify(fiche(m));
  for (const intrus of ['Intrus', 'TRF Transfert', 'Martin, Paul']) assert.ok(!texteFiche.includes(intrus), `${intrus} dans la fiche`);
});

// SPEC-0008 CA-9
test('indication sous les filtres : cumul sur 3 mois, ou mois isolé ; avec ou sans collaborateur choisi', () => {
  const table = ['2026-08', '2026-09', '2026-10'].map((annee_mois) => ligne({ ...ALICE, annee_mois }));
  for (const collaborateur of [null, 'a1']) {
    assert.equal(norm(modele(table, { collaborateur }).indication), 'Chiffres cumulés sur les 3 mois disponibles.');
    assert.equal(norm(modele(table, { collaborateur, periode: '2026-09' }).indication), norm(MOIS_ISOLE));
  }
});

// --- Tuiles ----------------------------------------------------------------------------------------------

// SPEC-0008 CA-11
test('tuiles Total JH, JH interne, JH AT (externe) et Part AT de la sélection, au format du site', () => {
  const table = [
    PIN({ ...ALICE, ...AUTRE('Réunion'), jh_interne: 4.5, jh_at: 1 }),
    CDV(3, { ...ALICE, ...PROJET('P26-104', 'Refonte'), jh_interne: 1.5, jh_at: 1 }),
    PIN({ ...PAUL, ...AUTRE('Réunion'), jh_interne: 30, jh_at: 30 }),
  ];
  const m = modele(table, { collaborateur: 'a1' });
  assert.equal(m.tuiles.total_jh, jh(8));
  assert.equal(m.tuiles.jh_interne, jh(6));
  assert.equal(m.tuiles.jh_at, jh(2));
  assert.ok(estPourcentage(m.tuiles.part_at, 25), m.tuiles.part_at);
});

// SPEC-0008 CA-12
test('tuiles de catégorie dans l’ordre de rang_categorie : « N • X JH », N en cle_projet ou en activités (0 JH compris)', () => {
  const m = modele(JEU_CA12, { collaborateur: 'a1' });
  assert.deepEqual(
    m.categories.map((c) => [c.rang, norm(c.libelle), norm(c.valeur)]),
    [
      [1, 'Projets', valeurCategorie(1, 30)],
      [2, 'Activités projets terminés', valeurCategorie(1, 5)],
      [3, 'Autres activités', valeurCategorie(2, 4)],
    ],
  );
  const somme = m.categories.reduce((s, c) => s + lireCategorie(c.valeur).x, 0);
  proche(somme, lireNombre(m.tuiles.total_jh), 0.05);
  assert.equal(m.tuiles.total_jh, jh(39));
});

// SPEC-0008 CA-12 (sections 4 et 9 : le JS ne connaît aucun libellé de catégorie, il lit `categorie` et range par `rang_categorie`)
test('libellés lus dans categorie et ordre de rang_categorie, quel que soit le texte des catégories', () => {
  const table = [
    PIN({ ...ALICE, activite: 'Aa', categorie: 'Alpha', rang_categorie: 3, est_projet: false, jh_interne: 1 }),
    PIN({ ...ALICE, activite: 'Bb', categorie: 'Omega', rang_categorie: 2, est_projet: false, jh_interne: 2 }),
    CDV(3, { ...ALICE, activite: 'P26-104 X', code_projet: 'P26-104', cle_projet: 'P26-104', libelle_projet: 'X', categorie: 'Zeta', rang_categorie: 1, est_projet: true, jh_interne: 4 }),
  ];
  const m = modele(table, { collaborateur: 'a1' });
  assert.deepEqual(m.categories.map((c) => [c.rang, norm(c.libelle), norm(c.valeur)]), [
    [1, 'Zeta', valeurCategorie(1, 4)],
    [2, 'Omega', valeurCategorie(1, 2)],
    [3, 'Alpha', valeurCategorie(1, 1)],
  ]);
});

// SPEC-0008 CA-13
test('catégorie sans ligne dans la sélection : « 0 • 0,0 JH », et son panneau ouvert affiche « Aucune ligne. »', () => {
  const sansTermine = JEU_CA12.filter((l) => !(l.id_collaborateur === 'a1' && l.rang_categorie === 2));
  const m = modele(sansTermine, { collaborateur: 'a1', panneaux: [2] });
  const termine = categorie(m, 2);
  assert.equal(norm(termine.libelle), 'Activités projets terminés');
  assert.equal(norm(termine.valeur), valeurCategorie(0, 0));
  assert.equal(termine.ouvert, true);
  assert.ok(termine.panneau, 'panneau ouvert');
  assert.equal(norm(termine.panneau.message), VIDE_PANNEAU);
  assert.equal(lignesPanneau(termine.panneau).length, 0);
  assert.equal(modele(JEU_CA12, { collaborateur: 'a1', panneaux: [2] }).categories.find((c) => c.rang === 2).panneau.message, null);
});

// --- Panneaux ---------------------------------------------------------------------------------------------

// SPEC-0008 CA-14
test('panneaux : ouverts selon l’état, indépendants, les trois à la fois ; aucune ligne dépliable', () => {
  const fermes = modele(JEU_CA12, { collaborateur: 'a1' });
  for (const c of fermes.categories) {
    assert.equal(c.ouvert, false, `rang ${c.rang} fermé à l'état initial`);
    assert.equal(c.panneau, null, `rang ${c.rang} : pas de panneau fermé`);
  }
  const un = modele(JEU_CA12, { collaborateur: 'a1', panneaux: [3] });
  assert.deepEqual(un.categories.map((c) => c.ouvert), [false, false, true]);
  const tous = modele(JEU_CA12, { collaborateur: 'a1', panneaux: [1, 2, 3] });
  for (const c of tous.categories) {
    assert.equal(c.ouvert, true);
    assert.ok(c.panneau, `rang ${c.rang} ouvert`);
    assert.equal(norm(c.panneau.titre), norm(c.libelle), 'panneau intitulé comme la tuile');
    for (const l of lignesPanneau(c.panneau)) {
      assert.notEqual(l.depliable, true, `${c.rang} / ${l.cle} : aucune ligne ne se déplie`);
      assert.equal(l.collaborateurs, undefined);
    }
  }
});

// SPEC-0008 CA-15
test('panneau des projets : groupes par Rattachement (CDV, Parent, puis « plusieurs » sur fond neutre), colonnes de mois', () => {
  const table = [
    CDV(3, { ...ALICE, ...PROJET('P26-105', 'Portail'), annee_mois: '2026-08', jh_interne: 4 }),
    CDV(3, { ...ALICE, ...PROJET('P26-104', 'Refonte'), annee_mois: '2026-08', jh_interne: 1 }),
    CDV(3, { ...ALICE, ...PROJET('P26-104', 'Refonte'), annee_mois: '2026-09', jh_interne: 3 }),
    CDV(2, { ...ALICE, ...PROJET('P26-210', 'Socle'), annee_mois: '2026-09', jh_interne: 5 }),
    CDV(5, { ...ALICE, ...PROJET('P26-210', 'Socle'), annee_mois: '2026-09', jh_interne: 1 }),
    PIN({ ...ALICE, ...PROJET('P26-300', 'Outil'), annee_mois: '2026-09', jh_interne: 2 }),
    PIN({ ...PAUL, ...AUTRE('Réunion'), annee_mois: '2026-10', jh_interne: 1 }),
  ];
  const cumul = categorie(modele(table, { collaborateur: 'a1', panneaux: [1] }), 1).panneau;
  assert.deepEqual(cumul.groupes.map((g) => [g.libelle, g.lignes.map((l) => l.cle)]), [
    ['CDV 3', ['P26-104', 'P26-105']],
    ['PIN-1 Instance', ['P26-300']],
    [PLUSIEURS, ['P26-210']],
  ]);
  assert.ok(estCouleurCdv(cumul.groupes[0].fond, 3), cumul.groupes[0].fond);
  assert.ok(estNeutre(cumul.groupes[2].fond), cumul.groupes[2].fond);
  assert.deepEqual(cumul.mois, ['2026-08', '2026-09', '2026-10'], 'en cumul : tous les mois de la table');
  const refonte = cumul.groupes[0].lignes[0];
  assert.equal(refonte.code, 'P26-104');
  assert.equal(refonte.projet, 'Refonte');
  assert.equal(refonte.total, 4);
  assert.deepEqual(refonte.mois, { '2026-08': jh(1), '2026-09': jh(3), '2026-10': '–' });

  const septembre = categorie(modele(table, { collaborateur: 'a1', periode: '2026-09', panneaux: [1] }), 1).panneau;
  assert.deepEqual(septembre.mois, ['2026-09']);
  assert.deepEqual(septembre.groupes.map((g) => [g.libelle, g.lignes.map((l) => l.cle)]), [
    ['CDV 3', ['P26-104']],
    ['PIN-1 Instance', ['P26-300']],
    [PLUSIEURS, ['P26-210']],
  ]);
  assert.deepEqual(Object.keys(septembre.groupes[0].lignes[0].mois), ['2026-09']);
});

// SPEC-0008 CA-16
test('panneau d’une autre catégorie : une ligne par activité, « plusieurs » sous deux Parents, Total JH décroissant, somme = X', () => {
  const table = [
    PIN({ ...ALICE, ...AUTRE('Veille'), jh_interne: 4 }),
    CDV(3, { ...ALICE, ...AUTRE('Veille'), jh_interne: 2 }),
    PIN({ ...ALICE, ...AUTRE('Réunion'), jh_interne: 7 }),
    CDV(3, { ...ALICE, ...AUTRE('Comité'), jh_interne: 1 }),
    PIN({ ...PAUL, ...AUTRE('Veille'), jh_interne: 40 }),
  ];
  const c = categorie(modele(table, { collaborateur: 'a1', panneaux: [3] }), 3);
  assert.deepEqual(lignesPanneau(c.panneau).map((l) => [l.activite, l.regroupement, l.total]), [
    ['Réunion', 'PIN-1 Instance', 7],
    ['Veille', PLUSIEURS, 6],
    ['Comité', 'CDV 3', 1],
  ]);
  const somme = lignesPanneau(c.panneau).reduce((s, l) => s + l.total, 0);
  proche(somme, lireCategorie(c.valeur).x, 0.05);
});

/**
 * Double du moteur qui fausse de +0,5 JH le premier groupe (`groupes[0]`, jamais `total`) des requêtes d'un niveau
 * (tests/js/README.md, section « Vue Collaborateur ») : `panneau` (requête filtrée sur `rang_categorie`, avec
 * `regrouper`), `activites` (`regrouper` contient `activite`, sans filtre `rang_categorie`), `blocs` (`regrouper`
 * contient `parent`, sans `activite` ni `cle_projet`, sans filtre `rang_categorie`).
 */
function moteurFausse(niveau) {
  const vrai = moteur();
  const niveauDe = (requete) => {
    const regrouper = requete.regrouper || [];
    if (!regrouper.length) return null;
    if (requete.filtres && Object.prototype.hasOwnProperty.call(requete.filtres, 'rang_categorie')) return 'panneau';
    if (regrouper.includes('activite')) return 'activites';
    if (regrouper.includes('parent') && !regrouper.includes('cle_projet')) return 'blocs';
    return null;
  };
  return {
    ...vrai,
    agreger(lignes, requete) {
      const resultat = vrai.agreger(lignes, requete);
      if (niveauDe(requete) === niveau && resultat.groupes.length) {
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

// SPEC-0008 CA-17
test('un écart de plus de 0,01 JH s’affiche au niveau concerné (panneau, détail, bloc) ; aucun sur des données cohérentes', () => {
  const etat = { collaborateur: 'a1', panneaux: [1, 2, 3], deplies: ['3 - Chaîne 3', 'PIN-1 Instance', 'Activités post projets'] };
  const coherent = modele(JEU_CA12, etat);
  assert.equal(coherent.tableau.alerte, null);
  for (const b of coherent.tableau.blocs) assert.equal(b.alerte, null, b.cle);
  for (const c of coherent.categories) assert.equal(c.panneau.alerte, null, `rang ${c.rang}`);

  // Lignes d'un panneau face au X de sa tuile.
  const panneaux = modele(JEU_CA12, etat, { moteurUtilise: moteurFausse('panneau') });
  const alertesPanneaux = panneaux.categories.map((c) => lireAlerte(c.panneau.alerte)).filter(Boolean);
  assert.ok(alertesPanneaux.length >= 1, 'alerte attendue en tête d’un panneau');
  for (const a of alertesPanneaux) proche(a.somme - a.total, 0.5, 0.05);

  // Blocs du détail face au Total JH de la sélection (39 JH).
  const n1 = lireAlerte(modele(JEU_CA12, etat, { moteurUtilise: moteurFausse('blocs') }).tableau.alerte);
  assert.ok(n1, 'alerte attendue en tête du détail');
  proche(n1.total, 39, 0.05);
  proche(n1.somme, 39.5, 0.05);

  // Activités d'un bloc face au total du bloc.
  const m2 = modele(JEU_CA12, etat, { moteurUtilise: moteurFausse('activites') });
  const alertesBlocs = m2.tableau.blocs.map((b) => lireAlerte(b.alerte)).filter(Boolean);
  assert.ok(alertesBlocs.length >= 1, 'alerte attendue sous un bloc');
  for (const a of alertesBlocs) proche(a.somme - a.total, 0.5, 0.05);
  assert.equal(m2.tableau.alerte, null, 'la somme des blocs reste juste');
});

// --- Graphiques ----------------------------------------------------------------------------------------------

/** `n` mois consécutifs se terminant en septembre 2026. */
function moisJusquaSeptembre(n) {
  const mois = [];
  for (let i = n - 1; i >= 0; i -= 1) {
    const rang = 2026 * 12 + 8 - i;
    mois.push(`${Math.floor(rang / 12)}-${String((rang % 12) + 1).padStart(2, '0')}`);
  }
  return mois;
}

// SPEC-0008 CA-18
test('évolution mensuelle : une pile par annee_mois de la table, lignes du seul collaborateur, sur tous les mois ; total masqué au-delà de 12', () => {
  const table = [
    PIN({ ...ALICE, ...AUTRE('Réunion'), annee_mois: '2026-08', jh_interne: 2, jh_at: 1 }),
    PIN({ ...ALICE, ...AUTRE('Réunion'), annee_mois: '2026-09', jh_interne: 3 }),
    PIN({ ...PAUL, ...AUTRE('Réunion'), annee_mois: '2026-09', jh_interne: 50 }),
    PIN({ ...PAUL, ...AUTRE('Réunion'), annee_mois: '2026-10', jh_interne: 50, jh_at: 9 }),
  ];
  const m = modele(table, { collaborateur: 'a1', periode: '2026-09' });
  assert.deepEqual(m.evolution.barres.map((b) => [b.annee_mois, norm(b.libelle), b.jh_interne, b.jh_at]), [
    ['2026-08', 'Août 2026', 2, 1],
    ['2026-09', 'Septembre 2026', 3, 0],
    ['2026-10', 'Octobre 2026', 0, 0],
  ]);
  const douze = moisJusquaSeptembre(12).map((annee_mois) => PIN({ ...ALICE, annee_mois }));
  assert.equal(modele(douze, { collaborateur: 'a1' }).evolution.totaux_affiches, true);
  const treize = moisJusquaSeptembre(13).map((annee_mois) => PIN({ ...ALICE, annee_mois }));
  assert.equal(modele(treize, { collaborateur: 'a1' }).evolution.barres.length, 13);
  assert.equal(modele(treize, { collaborateur: 'a1' }).evolution.totaux_affiches, false);
});

// SPEC-0008 CA-19
test('répartition par regroupement : une barre par parent de total non nul, ordre ordre_parent (CDV 2 avant CDV 10)', () => {
  const table = [
    PIN({ ...ALICE, jh_interne: 1 }),
    CDV(10, { ...ALICE, jh_interne: 2, jh_at: 1 }),
    CDV(2, { ...ALICE, jh_interne: 3 }),
    CDV(4, { ...ALICE, jh_interne: 0 }),
    CDV(5, { ...PAUL, jh_interne: 8 }),
  ];
  const m = modele(table, { collaborateur: 'a1' });
  assert.deepEqual(m.parents.barres.map((b) => [b.parent, b.jh_interne, b.jh_at]), [
    ['2 - Chaîne 2', 3, 0],
    ['10 - Chaîne 10', 2, 1],
    ['PIN-1 Instance', 1, 0],
  ]);
});

// SPEC-0008 CA-20
test('camembert des catégories : parts dans l’ordre de rang_categorie, couleurs rose vif, taupe, bleu acier ; part nulle non dessinée', () => {
  const m = modele(JEU_CA12, { collaborateur: 'a1' });
  assert.deepEqual(m.repartition.parts.map((p) => [p.rang, norm(p.libelle), p.total, p.couleur]), [
    [1, 'Projets', 30, COULEURS_CATEGORIES[1]],
    [2, 'Activités projets terminés', 5, COULEURS_CATEGORIES[2]],
    [3, 'Autres activités', 4, COULEURS_CATEGORIES[3]],
  ]);
  proche(m.repartition.total, 39);
  const sansTermine = JEU_CA12.filter((l) => !(l.id_collaborateur === 'a1' && l.rang_categorie === 2));
  const m2 = modele(sansTermine, { collaborateur: 'a1' });
  assert.deepEqual(m2.repartition.parts.map((p) => [p.rang, p.total, p.couleur]), [
    [1, 30, COULEURS_CATEGORIES[1]],
    [3, 4, COULEURS_CATEGORIES[3]],
  ]);
});

// Section 6 : étiquettes masquées sous 3 % du total, comme le camembert de la Vue Département ; seules les parts
// strictement positives sont dessinées (cas limite « JH négatifs »).
test('camembert des catégories : étiquette masquée sous 3 % ; part négative non dessinée', () => {
  const table = [
    CDV(3, { ...ALICE, ...PROJET('P26-104', 'Refonte'), jh_interne: 98 }),
    PIN({ ...ALICE, ...AUTRE('Réunion'), jh_interne: 2 }),
    POST({ ...ALICE, ...TERMINE(), jh_interne: -1 }),
  ];
  const parts = modele(table, { collaborateur: 'a1' }).repartition.parts;
  assert.deepEqual(parts.map((p) => [p.rang, p.etiquette]), [[1, true], [3, false]]);
});

// --- Détail par regroupement ---------------------------------------------------------------------------------

// SPEC-0008 CA-21
test('détail : un bloc par parent non nul, ordre ordre_parent, replié ; en-tête « 15,0 JH (12,0 int. / 3,0 AT) » sur fond de la CDV', () => {
  const table = [
    PIN({ ...ALICE, ...AUTRE('Réunion'), jh_interne: 2 }),
    CDV(4, { ...ALICE, ...AUTRE('Veille'), jh_interne: 12, jh_at: 3 }),
    CDV(2, { ...ALICE, ...AUTRE('Comité'), jh_interne: 1 }),
    CDV(5, { ...ALICE, ...AUTRE('Nul'), jh_interne: 0 }),
    CDV(6, { ...PAUL, ...AUTRE('Veille'), jh_interne: 9 }),
  ];
  const m = modele(table, { collaborateur: 'a1' });
  assert.deepEqual(m.tableau.blocs.map((b) => b.cle), ['2 - Chaîne 2', '4 - Chaîne 4', 'PIN-1 Instance']);
  for (const b of m.tableau.blocs) {
    assert.equal(b.deplie, false, `${b.cle} replié`);
    assert.equal(b.activites, null, `${b.cle} : pas d'activités sous un bloc replié`);
  }
  const cdv4 = bloc(m, '4 - Chaîne 4');
  assert.equal(norm(cdv4.libelle), '4 - Chaîne 4');
  assert.equal(norm(cdv4.resume), norm(`${jh(15)} JH (${jh(12)} int. / ${jh(3)} AT)`));
  assert.equal(cdv4.fond, 'var(--cdv-4)');
  // Couleur de l'en-tête d'un Parent hors CDV : celle de la Vue CDV (couleur de son groupe d'activité).
  const fondCdv = modeleCdv(table, { regroupements: 'tous' }).tableau.blocs.find((b) => b.cle === 'PIN-1 Instance');
  assert.equal(bloc(m, 'PIN-1 Instance').fond, fondCdv.fond);
  assert.equal(bloc(m, 'PIN-1 Instance').texte, fondCdv.texte);
});

// SPEC-0008 CA-22
test('bloc déplié : une ligne par activité non nulle, Total JH décroissant, Objet de coût « plusieurs », colonnes de mois', () => {
  const B = '4 - Chaîne 4';
  const table = [
    CDV(4, { ...ALICE, ...AUTRE('Veille'), objet_cout: 'OBJ-1', annee_mois: '2026-08', jh_interne: 2 }),
    CDV(4, { ...ALICE, ...AUTRE('Veille'), objet_cout: 'OBJ-2', annee_mois: '2026-09', jh_interne: 1, jh_at: 1 }),
    CDV(4, { ...ALICE, ...AUTRE('Réunion'), objet_cout: 'OBJ-1', annee_mois: '2026-09', jh_interne: 7 }),
    CDV(4, { ...ALICE, ...AUTRE('Nulle'), annee_mois: '2026-09', jh_interne: 0 }),
    CDV(4, { ...ALICE, ...AUTRE('Compensée'), annee_mois: '2026-08', jh_interne: 2 }),
    CDV(4, { ...ALICE, ...AUTRE('Compensée'), annee_mois: '2026-09', jh_interne: -2 }),
    CDV(4, { ...PAUL, ...AUTRE('Autre'), annee_mois: '2026-09', jh_interne: 30 }),
  ];
  const m = modele(table, { collaborateur: 'a1', deplies: [B] });
  const b = bloc(m, B);
  assert.equal(b.deplie, true);
  assert.deepEqual(b.activites.map((a) => [a.activite, a.objet_cout, a.jh_interne, a.jh_at, a.total]), [
    ['Réunion', 'OBJ-1', 7, 0, 7],
    ['Veille', PLUSIEURS, 3, 1, 4],
  ]);
  assert.deepEqual(m.tableau.mois, ['2026-08', '2026-09']);
  assert.deepEqual(b.activites[1].mois, { '2026-08': jh(2), '2026-09': jh(2) });
  assert.deepEqual(b.activites[0].mois, { '2026-08': '–', '2026-09': jh(7) });
  const septembre = bloc(modele(table, { collaborateur: 'a1', periode: '2026-09', deplies: [B] }), B);
  assert.deepEqual(Object.keys(septembre.activites[0].mois), ['2026-09']);
});

// SPEC-0008 CA-23
test('collaborateur sans ligne dans le mois choisi : tuiles à 0, catégories « 0 • 0,0 JH », détail vide, graphiques vides sauf l’évolution', () => {
  const table = [
    CDV(3, { ...ALICE, ...PROJET('P26-104', 'Refonte'), annee_mois: '2026-08', jh_interne: 3 }),
    POST({ ...ALICE, ...TERMINE(), annee_mois: '2026-08', jh_interne: 1 }),
    PIN({ ...ALICE, ...AUTRE('Réunion'), annee_mois: '2026-08', jh_interne: 1 }),
    PIN({ ...PAUL, ...AUTRE('Réunion'), annee_mois: '2026-09', jh_interne: 5 }),
  ];
  const m = modele(table, { collaborateur: 'a1', periode: '2026-09' });
  assert.equal(m.tuiles.total_jh, jh(0));
  assert.equal(m.tuiles.jh_interne, jh(0));
  assert.equal(m.tuiles.jh_at, jh(0));
  assert.ok(estPourcentage(m.tuiles.part_at, 0), m.tuiles.part_at);
  assert.equal(m.categories.length, 3);
  for (const c of m.categories) assert.equal(norm(c.valeur), valeurCategorie(0, 0), `rang ${c.rang}`);
  assert.equal(norm(m.tableau.message), VIDE);
  assert.deepEqual(m.tableau.blocs, []);
  assert.deepEqual(m.repartition.parts, []);
  assert.deepEqual(m.parents.barres, []);
  assert.deepEqual(m.evolution.barres.map((b) => [b.annee_mois, b.jh_interne]), [['2026-08', 5], ['2026-09', 0]]);
  assert.equal(modele(table, { collaborateur: 'a1' }).tableau.message, null);
});

// ECR-006, donnée `retour_prestataire` (SPEC-0009 section 8) : le modèle dit si le bouton de retour est affiché.
test('le bouton de retour vers la Vue Prestataire suit la provenance de la fiche', () => {
  assert.equal(affichage().etatInitialCollaborateur().provenance, null);
  assert.equal(modele(JEU_CA12, { collaborateur: 'a1', provenance: 'prestataire' }).retour_prestataire, true);
  assert.equal(modele(JEU_CA12, { collaborateur: 'a1', provenance: null }).retour_prestataire, false);
  assert.equal(modele(JEU_CA12).retour_prestataire, false);
});
