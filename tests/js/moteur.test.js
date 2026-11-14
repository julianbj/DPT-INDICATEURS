'use strict';
// SPEC-0003 : moteur d'agrégation (SRV-011), décodage (SRV-012) et non-régression croisée Python/JS.
// Fonctionnalité non implémentée à l'écriture de ces tests : ils échouent tant que le code n'existe pas.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { FICHIER_MOTEUR, moteur, affichage, reference, ligne } = require('./outils');

const TABLE = [
  ligne({ annee_mois: '2026-08', id_collaborateur: 'qaa_0001', pole: 'A.5.1.0', activite: 'X', cle_projet: 'P26-104', jh_interne: 2, jh_at: 0.5 }),
  ligne({ annee_mois: '2026-08', id_collaborateur: 'qbb_0002', pole: 'A.5.2.1', activite: 'Y', cle_projet: '', jh_interne: 1.25, jh_at: 0 }),
  ligne({ annee_mois: '2026-09', id_collaborateur: 'qaa_0001', pole: 'A.5.1.0', activite: 'Y', cle_projet: 'P26-104', jh_interne: -0.5, jh_at: 1 }),
  ligne({ annee_mois: '2026-09', id_collaborateur: 'qcc_0003', pole: 'A.5.3.0', activite: 'Z', cle_projet: 'P26-200', jh_interne: 3, jh_at: -0.25 }),
];

function groupesParCle(resultat) {
  return Object.fromEntries(resultat.groupes.map((g) => [JSON.stringify(g.cle), g]));
}

function proche(reel, attendu, tolerance = 1e-9) {
  assert.ok(Math.abs(reel - attendu) <= tolerance, `${reel} ≠ ${attendu} (tolérance ${tolerance})`);
}

// SPEC-0003 CA-31
test('le moteur filtre, regroupe, somme et compte les valeurs distinctes non vides', () => {
  const { agreger } = moteur();

  const tout = agreger(TABLE, { distincts: ['id_collaborateur', 'cle_projet'] });
  proche(tout.total.jh_interne, 5.75);
  proche(tout.total.jh_at, 1.25);
  assert.equal(tout.total.distincts.id_collaborateur, 3);
  assert.equal(tout.total.distincts.cle_projet, 2, 'la clé projet vide ne compte pas');
  assert.deepEqual(tout.groupes, []);

  const egalite = agreger(TABLE, { filtres: { annee_mois: '2026-09' } });
  proche(egalite.total.jh_interne, 2.5);
  proche(egalite.total.jh_at, 0.75);

  const appartenance = agreger(TABLE, { filtres: { pole: ['A.5.1.0', 'A.5.3.0'] } });
  proche(appartenance.total.jh_interne, 4.5);
  proche(appartenance.total.jh_at, 1.25);

  const deuxColonnes = agreger(TABLE, { filtres: { annee_mois: '2026-08', pole: ['A.5.2.1', 'A.5.3.0'] } });
  proche(deuxColonnes.total.jh_interne, 1.25);
  proche(deuxColonnes.total.jh_at, 0);

  const parMois = groupesParCle(agreger(TABLE, { regrouper: ['annee_mois'], distincts: ['id_collaborateur'] }));
  assert.deepEqual(Object.keys(parMois).sort(), ['["2026-08"]', '["2026-09"]']);
  proche(parMois['["2026-08"]'].jh_interne, 3.25);
  proche(parMois['["2026-09"]'].jh_interne, 2.5);
  proche(parMois['["2026-09"]'].jh_at, 0.75);
  assert.equal(parMois['["2026-08"]'].distincts.id_collaborateur, 2);

  const parMoisEtActivite = groupesParCle(agreger(TABLE, { regrouper: ['annee_mois', 'activite'] }));
  assert.equal(Object.keys(parMoisEtActivite).length, 4);
  proche(parMoisEtActivite['["2026-09","Y"]'].jh_interne, -0.5);
  proche(parMoisEtActivite['["2026-09","Y"]'].jh_at, 1);

  assert.throws(() => agreger(TABLE, { regrouper: ['colonne_inconnue'] }), 'SRV-011 : une colonne inconnue lève une exception');
});

// SPEC-0003 CA-32
test('table vide ou filtre sans ligne : aucun groupe, sommes et comptes à 0', () => {
  const { agreger } = moteur();
  for (const [lignes, filtres] of [
    [[], {}],
    [TABLE, { annee_mois: '2030-01' }],
    [TABLE, { pole: [] }],
  ]) {
    const r = agreger(lignes, { filtres, regrouper: ['pole'], distincts: ['id_collaborateur'] });
    assert.deepEqual(r.groupes, []);
    assert.equal(r.total.jh_interne, 0);
    assert.equal(r.total.jh_at, 0);
    assert.equal(r.total.distincts.id_collaborateur, 0);
  }
});

// SPEC-0003 CA-33
test('le moteur est un script classique : require sous Node, variable globale comme script', () => {
  const source = fs.readFileSync(FICHIER_MOTEUR, 'utf8');
  assert.doesNotMatch(source, /^\s*import\s/m);
  assert.doesNotMatch(source, /^\s*export\s/m);
  assert.doesNotMatch(source, /\bimport\s*\(/);

  assert.equal(typeof moteur().agreger, 'function');

  const contexte = vm.createContext({});
  vm.runInContext(source, contexte, { filename: 'moteur.js' });
  assert.equal(typeof contexte.MoteurIndicateurs, 'object');
  assert.equal(typeof contexte.MoteurIndicateurs.agreger, 'function');
});

// SPEC-0003 CA-34
test('le moteur ne contient aucun libellé de groupe, de catégorie, « Non classé » ni code de pôle', () => {
  const source = fs.readFileSync(FICHIER_MOTEUR, 'utf8');
  const interdits = [
    'CDV', 'PIN', 'Activité post projets', 'TRF', 'Veille', 'Activité MASSENA', 'Activité MEGA', 'AIE',
    'Activité RUN', 'Activité diverses', 'Rituels internes opérationnels', 'Activité de MANAGEMENT',
    'Rituels internes RH', 'Gouvernance du département',
    'Projets', 'Activités projets terminés', 'Autres activités',
    'Non classé', 'Autres pôles',
  ];
  for (const libelle of interdits) {
    assert.ok(!new RegExp(`(?<![\\p{L}\\d_])${libelle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\d_])`, 'u').test(source), `libellé métier « ${libelle} » dans le moteur`);
  }
  assert.doesNotMatch(source, /[A-Z]\.\d+\.\d+\.\d+/, 'code de pôle dans le moteur');
});

// SPEC-0003 CA-36
test('le moteur retrouve chaque agrégat du fichier de référence produit par Python', () => {
  const { agreger } = moteur();
  const ref = reference();
  assert.ok(Array.isArray(ref.agregats) && ref.agregats.length > 0, 'fichier de référence sans agrégat');
  for (const { requete, resultat } of ref.agregats) {
    const obtenu = agreger(ref.table, requete);
    const contexte = JSON.stringify(requete);
    proche(obtenu.total.jh_interne, resultat.total.jh_interne, 0.005);
    proche(obtenu.total.jh_at, resultat.total.jh_at, 0.005);
    assert.deepEqual(obtenu.total.distincts || {}, resultat.total.distincts || {}, contexte);
    const attendus = groupesParCle(resultat);
    const obtenus = groupesParCle(obtenu);
    assert.deepEqual(Object.keys(obtenus).sort(), Object.keys(attendus).sort(), contexte);
    for (const [cle, attendu] of Object.entries(attendus)) {
      proche(obtenus[cle].jh_interne, attendu.jh_interne, 0.005);
      proche(obtenus[cle].jh_at, attendu.jh_at, 0.005);
      assert.deepEqual(obtenus[cle].distincts || {}, attendu.distincts || {}, `${contexte} ${cle}`);
    }
  }
});

// SPEC-0003 CA-19
test('une table encodée par Python est restituée à l’identique par le décodage (SRV-012)', () => {
  const { decoderTable } = affichage();
  const ref = reference();
  const decodee = decoderTable(ref.table_encodee);
  assert.equal(decodee.length, ref.table.length);
  assert.deepEqual(decodee, ref.table);
  // Le jeu de référence couvre les booléens et les décimaux négatifs (vérifié aussi côté pytest).
  assert.ok(ref.table.some((l) => l.socle === true) && ref.table.some((l) => l.socle === false));
  assert.ok(ref.table.some((l) => l.jh_interne < 0 && !Number.isInteger(l.jh_interne)));
});
