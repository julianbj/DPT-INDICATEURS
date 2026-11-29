'use strict';
// SPEC-0005 : Vue CDV, vérifiée sur le modèle de vue (fonctions pures, ADR-0005).
// Interface appelée (modeleCdv, etatInitialCdv, ciblePart, cibleBarreCdv) : tests/js/README.md.
// Fonctionnalité non implémentée à l'écriture de ces tests : ils échouent tant que le code n'existe pas.

const test = require('node:test');
const assert = require('node:assert/strict');
const { affichage, moteur, ligne, lignePublique, donnees, jh, entier, estPourcentage, lireNombre, META } = require('./outils');

const VIDE_ACTIVITES = 'Aucune activité pour cette sélection.';
const VIDE_PROJETS = 'Aucun projet pour cette sélection.';
const VIDE_FOCUS = 'Aucune donnée CDV 8 pour cette sélection.';
const NON_VISIBLE = "Cette CDV n'est pas visible avec les filtres actuels.";

/** Texte comparable : espaces (y compris insécables) réduites, apostrophe typographique ramenée à « ' ». */
function norm(texte) {
  return String(texte).replace(/[\s  ]+/g, ' ').replace(/’/g, "'").trim();
}

function proche(reel, attendu, tolerance = 1e-9) {
  assert.ok(Math.abs(reel - attendu) <= tolerance, `${reel} ≠ ${attendu}`);
}

function somme(liste, cle = 'total') {
  return liste.reduce((s, x) => s + x[cle], 0);
}

/** Ligne nominative avec `libelle_activite` (SPEC-0005 section 8) : l'activité elle-même, sauf mention contraire. */
function L(valeurs = {}) {
  return ligne({ libelle_activite: valeurs.activite ?? 'Activité fictive', ...valeurs });
}

/** Ligne publique avec `libelle_activite`. */
function LP(valeurs = {}) {
  return lignePublique({ libelle_activite: valeurs.activite ?? 'Activité fictive', ...valeurs });
}

/** Ligne d'un Parent de CDV, colonnes d'affichage calculées comme en Python (ordre_parent = numéro). */
const CDV = (n, valeurs = {}, fabrique = L) => {
  const parent = valeurs.parent ?? `${n} - Chaîne ${n}`;
  return fabrique({ cdv: n, groupe_activite: 'CDV', regroupement_departement: parent, ordre_regroupement: n, ordre_parent: n, ...valeurs, parent });
};

/** Ligne d'un Parent transverse (hors CDV). */
const TRANS = (parent, groupe, ordre, valeurs = {}, fabrique = L) =>
  fabrique({ parent, cdv: null, groupe_activite: groupe, regroupement_departement: groupe || 'Non classé', ordre_regroupement: ordre, ordre_parent: ordre, ...valeurs });

const projet = (code, libelle, valeurs = {}) => ({
  activite: `${code} ${libelle}`,
  libelle_activite: libelle,
  code_projet: code,
  cle_projet: code,
  categorie: 'Projets',
  ...valeurs,
});

function modele(table, etat = {}, { version = 'nominatif', effectifs = [], moteurUtilise, meta } = {}) {
  const { modeleCdv, etatInitialCdv } = affichage();
  const d = donnees(table, { version, effectifs });
  if (meta) d.meta = meta;
  return modeleCdv(d, { ...etatInitialCdv(), ...etat }, moteurUtilise || moteur());
}

function modeleDepartement(table, etat = {}, { version = 'nominatif', effectifs = [] } = {}) {
  const { modeleDepartement: m, etatInitialDepartement } = affichage();
  return m(donnees(table, { version, effectifs }), { ...etatInitialDepartement(), ...etat }, moteur());
}

/** Total JH d'une liste de lignes de table. */
function totalLignes(lignes) {
  return lignes.reduce((s, l) => s + l.jh_interne + l.jh_at, 0);
}

function totalBarres(barres) {
  return barres.reduce((s, b) => s + b.jh_interne + b.jh_at, 0);
}

function totalEvolution(evolution) {
  return evolution.series.reduce((s, serie) => s + serie.valeurs.reduce((a, v) => a + v, 0), 0);
}

function bloc(m, cle) {
  const b = m.tableau.blocs.find((x) => x.cle === cle);
  assert.ok(b, `bloc ${cle} absent : ${JSON.stringify(m.tableau.blocs.map((x) => x.cle))}`);
  return b;
}

/** Couleur de la palette CDV : `var(--cdv-n)` ou sa valeur hexadécimale (SPEC-0005 CA-12). */
const HEX_CDV = { 3: '#7FD4BD', 4: '#F4A0C2' };
function estCouleurCdv(couleur, n) {
  return couleur === `var(--cdv-${n})` || String(couleur).toUpperCase() === HEX_CDV[n];
}

/** Ton neutre (SPEC-0003 section 10) : celui de « Non classé », ou une variable `--neutre-…` de la feuille. */
function estNeutre(couleur) {
  return couleur === affichage().couleurGroupe('Non classé') || /^var\(--neutre-[\w-]+\)$/.test(String(couleur));
}

function tuilesVides(m) {
  assert.equal(m.tuiles.activites, '0');
  assert.equal(m.tuiles.regroupements, '0');
  for (const t of ['jh_interne', 'jh_at', 'total_jh']) assert.equal(m.tuiles[t], jh(0), t);
}

// --- Filtres ---------------------------------------------------------------------------------------

// SPEC-0005 CA-1
test('les filtres Période et Pôle OGUR proposent les mêmes options, dans le même ordre, que la Vue Département', () => {
  const tables = [
    // Table de SPEC-0004 CA-1 (mois sur deux années) et table de SPEC-0004 CA-3 (pôles triés segment par segment).
    [CDV(3, { annee_mois: '2027-01' }), CDV(3, { annee_mois: '2026-11' }), CDV(3, { annee_mois: '2026-12' })],
    [CDV(3, { pole: 'A.5.10.0' }), CDV(3, { pole: 'A.5.2.1' }), CDV(3, { pole: 'A.5.0.0' })],
  ];
  for (const table of tables) {
    const cdv = modele(table);
    const dep = modeleDepartement(table);
    assert.deepEqual(cdv.filtres.periode, dep.filtres.periode);
    assert.deepEqual(cdv.filtres.pole, dep.filtres.pole);
  }
  assert.deepEqual(modele(tables[0]).filtres.periode.map((o) => o.libelle), ['Tous les mois (cumulé)', 'Novembre 2026', 'Décembre 2026', 'Janvier 2027']);
  assert.deepEqual(modele(tables[1]).filtres.pole.map((o) => o.libelle), ['Tous les pôles OGUR', 'A.5.0.0', 'A.5.2.1', 'A.5.10.0']);

  // Version publique : mêmes règles (libellés publics, « Autres pôles » en dernier, jamais le libellé vide).
  const publique = [
    CDV(3, { annee_mois: '2026-08', pole: 'Autres pôles' }, LP),
    CDV(3, { annee_mois: '2026-08', pole: 'A.5.1.0' }, LP),
    CDV(3, { annee_mois: '2026-09', pole: '' }, LP),
  ];
  const opts = { version: 'public', effectifs: [] };
  const options = modele(publique, {}, opts).filtres.pole;
  assert.deepEqual(options, modeleDepartement(publique, {}, opts).filtres.pole);
  assert.ok(options.every((o) => o.valeur !== '' && norm(o.libelle) !== ''), JSON.stringify(options));
});

// SPEC-0005 CA-2
test('état initial : Ensemble des activités, CDV numérotées, tous les mois, tous les pôles ; blocs de CDV seuls, repliés', () => {
  const { etatInitialCdv } = affichage();
  const etat = etatInitialCdv();
  assert.equal(etat.periode, null);
  assert.equal(etat.pole, null);
  assert.equal(etat.perimetre, 'tous');
  assert.equal(etat.regroupements, 'cdv');
  assert.deepEqual(etat.deplies, []);
  assert.deepEqual(etat.tri, {});

  const table = [
    CDV(3, { activite: 'A', jh_interne: 2 }),
    CDV(8, { activite: 'B', jh_interne: 1 }),
    TRANS('PIN-1 Instance', 'PIN', 20, { activite: 'C', jh_interne: 5 }),
    TRANS('RAF Exemple', '', 99, { activite: 'D', jh_interne: 1 }),
  ];
  const m = modele(table, {});
  assert.equal(m.filtres.periode[0].libelle, 'Tous les mois (cumulé)');
  assert.equal(m.filtres.pole[0].libelle, 'Tous les pôles OGUR');
  assert.deepEqual(m.tableau.blocs.map((b) => b.cle), ['3 - Chaîne 3', '8 - Chaîne 8']);
  for (const b of m.tableau.blocs) {
    assert.equal(b.deplie, false, b.cle);
    assert.ok(!b.activites, `${b.cle} : aucune activité affichée à l'état initial`);
  }
});

/** Table de CA-3 et CA-4 : lignes projet et hors projet, en CDV 3, CDV 8 (socle ou non) et transverse. */
const T3 = [
  CDV(3, projet('P26-104', 'Lot 1', { jh_interne: 4, jh_at: 1 })),
  CDV(3, { activite: 'Veille techno', jh_interne: 2 }),
  CDV(8, projet('P26-200', 'Migration', { socle: false, jh_interne: 7 })),
  CDV(8, { activite: 'Socle réseau', socle: true, jh_interne: 3 }),
  TRANS('PIN-1 Instance', 'PIN', 20, projet('P26-300', 'Run', { jh_interne: 11 })),
  TRANS('PIN-1 Instance', 'PIN', 20, { activite: 'Animation', jh_interne: 13 }),
];

// SPEC-0005 CA-3
test('le périmètre projets s’applique aux tuiles, aux quatre graphiques et au détail', () => {
  for (const [perimetre, garder] of [
    ['projets', (l) => l.code_projet !== ''],
    ['hors_projets', (l) => l.code_projet === ''],
  ]) {
    const lignes = T3.filter(garder);
    const lignesCdv = lignes.filter((l) => l.cdv !== null);
    const lignesCdv8 = lignes.filter((l) => l.cdv === 8);
    const m = modele(T3, { perimetre, regroupements: 'tous', deplies: [['3 - Chaîne 3'], ['8 - Chaîne 8'], ['PIN-1 Instance']] });
    assert.equal(m.tuiles.total_jh, jh(totalLignes(lignes)), perimetre);
    assert.equal(m.tuiles.jh_interne, jh(lignes.reduce((s, l) => s + l.jh_interne, 0)), perimetre);
    assert.equal(m.tuiles.jh_at, jh(lignes.reduce((s, l) => s + l.jh_at, 0)), perimetre);
    proche(totalBarres(m.parents.barres), totalLignes(lignes));
    proche(m.repartition.total, totalLignes(lignesCdv));
    proche(somme(m.repartition.parts), totalLignes(lignesCdv));
    proche(m.focus.socles, totalLignes(lignesCdv8.filter((l) => l.socle)));
    proche(m.focus.autres, totalLignes(lignesCdv8.filter((l) => !l.socle)));
    proche(totalEvolution(m.evolution), totalLignes(lignesCdv));
    proche(somme(m.tableau.blocs), totalLignes(lignes));
    const activites = m.tableau.blocs.flatMap((b) => b.activites || []).map((a) => a.cle).sort();
    assert.deepEqual(activites, lignes.map((l) => l.activite).sort(), perimetre);
  }
});

// SPEC-0005 CA-4
test('avec « Hors CDV », tuiles, JH par CDV, Focus et détail ne portent que sur les lignes hors CDV ; camembert et évolution inchangés', () => {
  const tous = modele(T3, { regroupements: 'tous' });
  const hors = modele(T3, { regroupements: 'hors_cdv' });
  const lignes = T3.filter((l) => l.cdv === null);
  assert.equal(hors.tuiles.total_jh, jh(totalLignes(lignes)));
  assert.equal(hors.tuiles.regroupements, '1');
  assert.deepEqual(hors.parents.barres.map((b) => b.parent), ['PIN-1 Instance']);
  proche(totalBarres(hors.parents.barres), 24);
  assert.equal(hors.focus.socles, 0);
  assert.equal(hors.focus.autres, 0);
  assert.equal(norm(hors.focus.message), VIDE_FOCUS);
  assert.deepEqual(hors.tableau.blocs.map((b) => b.cle), ['PIN-1 Instance']);
  assert.deepEqual(hors.repartition, tous.repartition);
  assert.deepEqual(hors.evolution, tous.evolution);
  // Et « CDV (1-9) » laisse aussi le camembert et l'évolution inchangés.
  const cdv = modele(T3, { regroupements: 'cdv' });
  assert.deepEqual(cdv.repartition, tous.repartition);
  assert.deepEqual(cdv.evolution, tous.evolution);
});

// SPEC-0005 CA-5
test('un mois et un pôle choisis s’appliquent à tous les éléments de la vue, évolution comprise', () => {
  const P = 'P.1.0.0';
  const Q = 'Q.1.0.0';
  const table = [
    CDV(3, { annee_mois: '2026-09', pole: P, jh_interne: 2 }),
    CDV(3, { annee_mois: '2026-08', pole: P, jh_interne: 4 }),
    CDV(3, { annee_mois: '2026-09', pole: Q, jh_interne: 8 }),
    CDV(8, { annee_mois: '2026-09', pole: P, socle: true, jh_interne: 1 }),
    CDV(8, { annee_mois: '2026-08', pole: Q, socle: true, jh_interne: 16 }),
    TRANS('PIN-1 Instance', 'PIN', 20, { annee_mois: '2026-09', pole: P, jh_interne: 32 }),
    TRANS('PIN-1 Instance', 'PIN', 20, { annee_mois: '2026-08', pole: P, jh_interne: 64 }),
  ];
  const m = modele(table, { periode: '2026-09', pole: P, regroupements: 'tous' });
  assert.equal(m.tuiles.total_jh, jh(35));
  proche(totalBarres(m.parents.barres), 35);
  proche(m.repartition.total, 3);
  proche(m.focus.socles, 1);
  proche(m.focus.autres, 0);
  assert.deepEqual(m.evolution.series.map((s) => s.annee_mois), ['2026-09']);
  proche(totalEvolution(m.evolution), 3);
  proche(somme(m.tableau.blocs), 35);
  assert.deepEqual(m.tableau.mois, ['2026-09']);
});

// SPEC-0005 CA-7
test('indication sous les filtres : cumul sur les N mois, ou mois sélectionné uniquement', () => {
  const table = ['2026-07', '2026-08', '2026-09'].map((annee_mois) => CDV(3, { annee_mois }));
  assert.equal(norm(modele(table).indication), 'Chiffres cumulés sur les 3 mois disponibles.');
  assert.equal(norm(modele(table, { periode: '2026-08' }).indication), 'Chiffres du mois sélectionné uniquement.');
});

// --- Tuiles ----------------------------------------------------------------------------------------

// SPEC-0005 CA-8
test('les tuiles affichent les totaux attendus ; un Parent qui se compense à 0 n’est pas un regroupement concerné', () => {
  const table = [
    CDV(3, { activite: 'A', jh_interne: 2, jh_at: 1 }),
    CDV(3, { activite: 'B', jh_interne: 1.5 }),
    CDV(4, { activite: 'A', jh_interne: 2 }),
    CDV(4, { activite: 'A', jh_interne: -2 }),
    CDV(5, { activite: 'C', jh_interne: 0, jh_at: 3.5 }),
    TRANS('PIN-1 Instance', 'PIN', 20, { activite: 'Hors sélection', jh_interne: 100 }),
  ];
  const m = modele(table);
  assert.equal(m.tuiles.activites, entier(3));
  assert.equal(m.tuiles.regroupements, entier(2));
  assert.equal(m.tuiles.jh_interne, jh(3.5));
  assert.equal(m.tuiles.jh_at, jh(4.5));
  assert.equal(m.tuiles.total_jh, jh(8));
  assert.equal(m.libelles.activites, 'Activités distinctes');
  assert.equal(m.libelles.regroupements, 'Regroupements concernés');
  assert.equal(m.libelles.jh_interne, 'JH interne');
  assert.equal(m.libelles.jh_at, 'JH AT');
  assert.equal(m.libelles.total_jh, 'Total JH');
});

// SPEC-0005 CA-9
test('avec « Projets uniquement », la première tuile compte les clés projet distinctes et les tuiles JH prennent le suffixe', () => {
  const table = [
    CDV(3, projet('P26-104', 'Lot 1', { jh_interne: 1 })),
    CDV(3, { ...projet('P26-104', 'Lot 2', { jh_interne: 1 }), cle_projet: 'P26-104' }),
    CDV(4, projet('P26-110', 'Étude', { jh_interne: 1 })),
    CDV(4, { activite: 'Veille', jh_interne: 1 }),
  ];
  const m = modele(table, { perimetre: 'projets' });
  assert.equal(m.libelles.activites, 'Projets distincts');
  assert.equal(m.tuiles.activites, entier(2));
  assert.equal(m.libelles.jh_interne, 'JH interne (projets)');
  assert.equal(m.libelles.jh_at, 'JH AT (projets)');
  assert.equal(m.libelles.total_jh, 'Total JH (projets)');

  const hors = modele(table, { perimetre: 'hors_projets' });
  assert.equal(hors.libelles.activites, 'Activités distinctes');
  assert.equal(hors.libelles.total_jh, 'Total JH (hors projets)');
  assert.equal(hors.libelles.jh_interne, 'JH interne (hors projets)');
  assert.equal(hors.libelles.jh_at, 'JH AT (hors projets)');
});

// --- Graphiques ------------------------------------------------------------------------------------

// SPEC-0005 CA-10
test('JH par CDV : une barre par Parent de total non nul, dans l’ordre de ordre_parent', () => {
  const table = [
    TRANS('PIN-1 Instance', 'PIN', 3, { jh_interne: 1 }),
    CDV(10, { parent: '10 - Dix', ordre_parent: 2, jh_interne: 1, jh_at: 0.5 }),
    TRANS('PIN-2 Zéro', 'PIN', 4, { jh_interne: 0, jh_at: 0 }),
    CDV(2, { parent: '2 - Deux', ordre_parent: 1, jh_interne: 1 }),
  ];
  const barres = modele(table, { regroupements: 'tous' }).parents.barres;
  assert.deepEqual(barres.map((b) => b.parent), ['2 - Deux', '10 - Dix', 'PIN-1 Instance']);
  proche(barres[1].jh_interne, 1);
  proche(barres[1].jh_at, 0.5);
});

// SPEC-0005 CA-11
test('avec « Hors CDV », le camembert garde une part par Parent de CDV de total strictement positif', () => {
  const table = [
    CDV(3, { parent: '3 - Trois', jh_interne: 5 }),
    CDV(1, { parent: '1 - Un', jh_interne: 2 }),
    CDV(4, { parent: '4 - Quatre', jh_interne: -1 }),
    CDV(5, { parent: '5 - Cinq', jh_interne: 0 }),
    TRANS('PIN-1 Instance', 'PIN', 20, { jh_interne: 10 }),
  ];
  const r = modele(table, { regroupements: 'hors_cdv' }).repartition;
  assert.deepEqual(r.parts.map((p) => p.parent), ['1 - Un', '3 - Trois']);
  proche(somme(r.parts), 7);
  const montant = /^(.+) JH représentées$/.exec(norm(r.legende));
  assert.ok(montant, `légende attendue « X JH représentées », obtenu : ${r.legende}`);
  proche(lireNombre(montant[1]), somme(r.parts), 0.05);
});

// SPEC-0005 CA-12
test('couleur d’une part : celle de sa CDV quelle que soit la sélection, ton neutre au-delà de 9 ; étiquette masquée sous 3 %', () => {
  const seule = modele([CDV(3, { jh_interne: 4 })]).repartition.parts;
  const avecUnEtDeux = modele([CDV(1, { jh_interne: 1 }), CDV(2, { jh_interne: 1 }), CDV(3, { jh_interne: 4 })]).repartition.parts;
  const part3 = (parts) => parts.find((p) => p.cdv === 3);
  assert.ok(estCouleurCdv(part3(seule).couleur, 3), part3(seule).couleur);
  assert.equal(part3(avecUnEtDeux).couleur, part3(seule).couleur);

  const dix = modele([CDV(10, { jh_interne: 2 }), CDV(3, { jh_interne: 4 })]).repartition.parts.find((p) => p.cdv === 10);
  assert.ok(dix, 'une CDV numérotée au-delà de 9 est une part du camembert');
  assert.ok(estNeutre(dix.couleur), dix.couleur);

  const etiquettes = (a, b) =>
    Object.fromEntries(modele([CDV(3, { jh_interne: a }), CDV(4, { jh_interne: b })]).repartition.parts.map((p) => [p.cdv, p.etiquette]));
  assert.deepEqual(etiquettes(97, 3), { 3: true, 4: true });
  assert.deepEqual(etiquettes(97.1, 2.9), { 3: true, 4: false });
});

// SPEC-0005 CA-13
test('légende du camembert : montant représenté, puis périmètre, mois et pôle', () => {
  const table = [
    CDV(3, projet('P26-104', 'Lot 1', { annee_mois: '2026-09', pole: 'A.5.2.1', jh_interne: 1234.5 })),
    CDV(3, { activite: 'Veille', annee_mois: '2026-09', pole: 'A.5.2.1', jh_interne: 10 }),
    CDV(4, projet('P26-110', 'Étude', { annee_mois: '2026-08', pole: 'A.5.2.1', jh_interne: 20 })),
    CDV(4, projet('P26-110', 'Étude', { annee_mois: '2026-09', pole: 'A.5.1.0', jh_interne: 40 })),
  ];
  const filtre = modele(table, { perimetre: 'projets', periode: '2026-09', pole: 'A.5.2.1' }).repartition;
  assert.equal(norm(filtre.legende), norm(`${jh(1234.5)} JH représentées`));
  assert.ok(norm(filtre.legende).startsWith('1 234,5'), filtre.legende);
  assert.equal(norm(filtre.contexte), 'Projets uniquement · Septembre 2026 · pôle A.5.2.1');

  const sansFiltre = modele(table).repartition;
  assert.equal(norm(sansFiltre.contexte), 'Ensemble des activités · Tous les mois');
  assert.equal(norm(sansFiltre.legende), norm(`${jh(1304.5)} JH représentées`));
  assert.equal(norm(modele(table, { perimetre: 'hors_projets' }).repartition.contexte), 'Hors projets · Tous les mois');
});

/** Table de CA-14 : CDV 8 sur deux mois et deux pôles (30 JH socle, 70 JH hors socle), et une CDV 3 de 50 JH. */
const T14 = [
  CDV(8, { annee_mois: '2026-09', pole: 'A.5.2.1', socle: true, activite: 'Socle réseau', jh_interne: 12 }),
  CDV(8, { annee_mois: '2026-09', pole: 'A.5.2.1', socle: false, activite: 'Évolution', jh_interne: 10, jh_at: 8 }),
  CDV(8, { annee_mois: '2026-08', pole: 'A.5.1.0', socle: true, activite: 'Socle réseau', jh_interne: 18 }),
  CDV(8, { annee_mois: '2026-08', pole: 'A.5.1.0', socle: false, activite: 'Évolution', jh_interne: 52 }),
  CDV(3, { annee_mois: '2026-09', pole: 'A.5.2.1', socle: false, activite: 'Autre CDV', jh_interne: 50 }),
];

// SPEC-0005 CA-14
test('Focus CDV 8 : séries Socles et Autres activités, couleurs orange et violet, légende en JH et en pourcentage', () => {
  const m = modele(T14);
  proche(m.focus.socles, 30);
  proche(m.focus.autres, 70);
  const orange = ['#EE7326', 'VAR(--ORANGE)', 'VAR(--SERIES-SOCLE)'];
  const violet = ['#A877B2', 'VAR(--VIOLET)', 'VAR(--SERIES-AUTRES)'];
  assert.ok(orange.includes(String(m.focus.couleurs.socles).toUpperCase()), m.focus.couleurs.socles);
  assert.ok(violet.includes(String(m.focus.couleurs.autres).toUpperCase()), m.focus.couleurs.autres);
  assert.deepEqual(m.focus.legende.map(norm), [norm(`Socles : ${jh(30)} JH (30 %)`), norm(`Autres activités : ${jh(70)} JH (70 %)`)]);
  assert.equal(m.focus.message, null);

  const filtre = modele(T14, { periode: '2026-09', pole: 'A.5.2.1' });
  proche(filtre.focus.socles, 12);
  proche(filtre.focus.autres, 18);
  assert.deepEqual(filtre.focus.legende.map(norm), [norm(`Socles : ${jh(12)} JH (40 %)`), norm(`Autres activités : ${jh(18)} JH (60 %)`)]);
});

// SPEC-0005 CA-15
test('sans ligne de CDV 8 dans la sélection, le Focus affiche son message vide ; un socle hors CDV 8 n’y entre pas', () => {
  const table = [
    CDV(3, { annee_mois: '2026-09', socle: true, activite: 'Socle hors CDV 8', jh_interne: 5 }),
    CDV(8, { annee_mois: '2026-08', socle: true, activite: 'Socle réseau', jh_interne: 4 }),
  ];
  const m = modele(table, { periode: '2026-09' });
  assert.equal(norm(m.focus.message), VIDE_FOCUS);
  assert.equal(m.focus.legende, null);
  assert.equal(m.focus.socles, 0);
  assert.equal(m.focus.autres, 0);
  const cumul = modele(table);
  proche(cumul.focus.socles, 4, 1e-9);
  assert.equal(cumul.focus.message, null);
});

// SPEC-0005 CA-16
test('évolution : axe des CDV de la table dans l’ordre de ordre_parent, transverses exclus ; une série par mois affiché', () => {
  const table = [
    CDV(9, { parent: '9 - Neuf', annee_mois: '2026-08', jh_interne: 3 }),
    TRANS('PIN-1 Instance', 'PIN', 20, { annee_mois: '2026-09', jh_interne: 50 }),
    CDV(3, { parent: '3 - Trois', annee_mois: '2026-09', jh_interne: 2 }),
    CDV(1, { parent: '1 - Un', annee_mois: '2026-09', jh_interne: 1 }),
    CDV(1, { parent: '1 - Un', annee_mois: '2026-08', jh_interne: 4 }),
  ];
  const cumul = modele(table).evolution;
  assert.deepEqual(cumul.axe.map((a) => a.libelle), ['CDV 1', 'CDV 3', 'CDV 9']);
  assert.deepEqual(cumul.axe.map((a) => a.parent), ['1 - Un', '3 - Trois', '9 - Neuf']);
  assert.deepEqual(cumul.series.map((s) => s.annee_mois), ['2026-08', '2026-09']);
  assert.deepEqual(cumul.series.map((s) => s.libelle), ['Août 2026', 'Septembre 2026']);

  const septembre = modele(table, { periode: '2026-09' }).evolution;
  assert.deepEqual(septembre.axe.map((a) => a.libelle), ['CDV 1', 'CDV 3', 'CDV 9']);
  assert.deepEqual(septembre.series.map((s) => s.annee_mois), ['2026-09']);
  assert.deepEqual(septembre.series[0].valeurs, [1, 2, 0]);
  // Une CDV sans JH dans le pôle choisi garde aussi sa place, avec une barre à 0.
  const pole = modele(table, { pole: 'Z.9.9.9' }).evolution;
  assert.deepEqual(pole.axe.map((a) => a.libelle), ['CDV 1', 'CDV 3', 'CDV 9']);
});

/** Interpolation linéaire composante par composante de #C9D7EC (janvier) vers #154389 (décembre). */
function couleurMois(numero) {
  const debut = [0xc9, 0xd7, 0xec];
  const fin = [0x15, 0x43, 0x89];
  const p = (numero - 1) / 11;
  return '#' + debut.map((d, i) => Math.round(d + (fin[i] - d) * p).toString(16).padStart(2, '0')).join('').toUpperCase();
}

// SPEC-0005 CA-17
test('couleur d’un mois : dégradé indexé sur le numéro du mois, indépendant du nombre de mois affichés', () => {
  const mois = Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}`);
  const table = mois.map((annee_mois) => CDV(1, { annee_mois }));
  const series = modele(table).evolution.series;
  const couleur = Object.fromEntries(series.map((s) => [s.annee_mois, String(s.couleur).toUpperCase()]));
  assert.equal(couleur['2026-01'], '#C9D7EC');
  assert.equal(couleur['2026-12'], '#154389');
  assert.equal(couleurMois(6), '#7794BF');
  assert.equal(couleur['2026-06'], couleurMois(6));
  const seul = modele(table, { periode: '2026-06' }).evolution.series;
  assert.equal(seul.length, 1);
  assert.equal(String(seul[0].couleur).toUpperCase(), couleur['2026-06']);
  const juinSeul = modele([CDV(1, { annee_mois: '2026-06' })]).evolution.series;
  assert.equal(String(juinSeul[0].couleur).toUpperCase(), couleur['2026-06']);
});

// SPEC-0005 CA-18
test('étiquettes de l’évolution : affichées à 9 barres, masquées à 14', () => {
  const neuf = Array.from({ length: 9 }, (_, i) => CDV(i + 1, { annee_mois: '2026-09' }));
  assert.equal(modele(neuf, { periode: '2026-09' }).evolution.etiquettes, true);
  const sept = Array.from({ length: 7 }, (_, i) => i + 1).flatMap((n) => [CDV(n, { annee_mois: '2026-08' }), CDV(n, { annee_mois: '2026-09' })]);
  assert.equal(modele(sept).evolution.etiquettes, false);
});

// SPEC-0005 CA-19
test('infobulle de l’évolution : mois, JH et part de la barre dans la CDV sur les mois affichés', () => {
  const table = [
    CDV(5, { annee_mois: '2026-08', jh_interne: 70, jh_at: 5 }),
    CDV(5, { annee_mois: '2026-09', jh_interne: 20, jh_at: 5 }),
  ];
  const evolution = modele(table).evolution;
  const rangCdv = evolution.axe.findIndex((a) => a.libelle === 'CDV 5');
  const septembre = evolution.series.find((s) => s.annee_mois === '2026-09');
  assert.equal(norm(septembre.infobulles[rangCdv]), norm(`Septembre 2026 : ${jh(25)} JH (25 % de la CDV)`));
  assert.equal(septembre.valeurs[rangCdv], 25);
});

// --- Détail par CDV --------------------------------------------------------------------------------

// SPEC-0005 CA-20
test('chaque Parent transverse a son propre bloc, après les CDV ; total nul sans bloc, total négatif avec', () => {
  const table = [
    TRANS('PIN-2 Run', 'PIN', 21, { jh_interne: 2 }),
    TRANS('TRF Moins', 'TRF', 40, { jh_interne: -1.5 }),
    TRANS('RAF Zéro', '', 99, { jh_interne: 1 }),
    TRANS('RAF Zéro', '', 99, { jh_interne: -1 }),
    TRANS('PIN-1 Instance', 'PIN', 20, { jh_interne: 1 }),
    CDV(3, { parent: '3 - Trois', jh_interne: 4 }),
  ];
  const m = modele(table, { regroupements: 'tous' });
  assert.deepEqual(m.tableau.blocs.map((b) => b.cle), ['3 - Trois', 'PIN-1 Instance', 'PIN-2 Run', 'TRF Moins']);
  proche(bloc(m, 'TRF Moins').total, -1.5);
  proche(bloc(m, 'PIN-1 Instance').total, 1);
  proche(bloc(m, 'PIN-2 Run').total, 2);
});

// SPEC-0005 CA-21
test('en-tête de bloc : badge, total et nombre d’activités ou de projets, fond de la CDV ou du groupe', () => {
  const table = [
    CDV(4, { parent: '4 - Quatre', ...projet('P26-104', 'Lot 1', { jh_interne: 50 }) }),
    CDV(4, { parent: '4 - Quatre', ...projet('P26-110', 'Étude', { jh_interne: 40 }) }),
    CDV(4, { parent: '4 - Quatre', activite: 'Veille techno', jh_interne: 30 }),
    TRANS('PIN-1 Instance', 'PIN', 20, { activite: 'Animation', jh_interne: 5 }),
    TRANS('RAF Exemple', '', 99, { activite: 'Divers', jh_interne: 1 }),
  ];
  const m = modele(table, { regroupements: 'tous' });
  const cdv4 = bloc(m, '4 - Quatre');
  assert.equal(cdv4.badge, 'CDV');
  assert.equal(norm(cdv4.resume), norm(`${jh(120)} JH — 3 activité(s)`));
  assert.equal(cdv4.fond, 'var(--cdv-4)');

  const projets = bloc(modele(table, { regroupements: 'tous', perimetre: 'projets' }), '4 - Quatre');
  assert.equal(norm(projets.resume), norm(`${jh(90)} JH — 2 projet(s)`));

  const dep = modeleDepartement(table).tableau.lignes;
  const pin = bloc(m, 'PIN-1 Instance');
  assert.equal(pin.badge, 'Transverse');
  assert.equal(pin.fond, dep.find((l) => l.cle === 'PIN').fond, 'fond du groupe PIN, comme dans la Vue Département');
  assert.ok(!estNeutre(pin.fond), pin.fond);
  const nonClasse = bloc(m, 'RAF Exemple');
  assert.equal(nonClasse.badge, 'Transverse');
  assert.ok(estNeutre(nonClasse.fond), nonClasse.fond);
});

// SPEC-0005 CA-22
test('niveau 2 : activités de total non nul par Total JH décroissant ; Code, Activité, Nature, Objet de coût', () => {
  const C = (valeurs) => CDV(3, { parent: '3 - Trois', ...valeurs });
  const table = [
    C(projet('P26-104', 'Refonte portail', { activite: 'P26-104 - Refonte portail', objet_cout: 'OBJ-1', jh_interne: 5 })),
    C({ activite: 'Mixte', categorie: 'Autres activités', objet_cout: 'OBJ-1', jh_interne: 2 }),
    C({ activite: 'Mixte', categorie: 'Autres activités', objet_cout: 'OBJ-2', jh_interne: 1 }),
    C({ activite: 'Compensée', jh_interne: 2 }),
    C({ activite: 'Compensée', jh_interne: 0, jh_at: -2 }),
    C({ activite: 'Négative', jh_interne: -1 }),
    C({ activite: 'Sans objet', objet_cout: '', jh_interne: 0.5 }),
  ];
  const activites = bloc(modele(table, { deplies: [['3 - Trois']] }), '3 - Trois').activites;
  assert.deepEqual(activites.map((a) => a.cle), ['P26-104 - Refonte portail', 'Mixte', 'Sans objet', 'Négative']);
  const [refonte, mixte, sansObjet] = activites;
  assert.equal(refonte.code, 'P26-104');
  assert.equal(refonte.activite, 'Refonte portail');
  assert.equal(refonte.nature, 'Projets');
  assert.equal(refonte.objet_cout, 'OBJ-1');
  assert.equal(mixte.code, '—');
  assert.equal(mixte.activite, 'Mixte');
  assert.equal(mixte.nature, 'Autres activités');
  assert.equal(mixte.objet_cout, 'plusieurs');
  assert.equal(sansObjet.objet_cout, '');
});

// SPEC-0005 CA-24
test('Collaborateurs : identifiants distincts, un même identifiant sous deux noms compte pour un, une ligne à 0 JH compte', () => {
  const C = (valeurs) => CDV(3, { parent: '3 - Trois', activite: 'A', ...valeurs });
  const table = [
    C({ id_collaborateur: 'qaa_0001', nom: 'Exemple, Alice', annee_mois: '2026-08', jh_interne: 1 }),
    C({ id_collaborateur: 'qaa_0001', nom: 'EXEMPLE Alice', annee_mois: '2026-09', jh_interne: 2 }),
    C({ id_collaborateur: 'qbb_0002', nom: 'Fictif, Beta', jh_interne: 0, jh_at: 0 }),
  ];
  const activite = bloc(modele(table, { deplies: [['3 - Trois']] }), '3 - Trois').activites[0];
  assert.equal(activite.effectif, entier(2));
});

// SPEC-0005 CA-25
test('colonnes de mois du niveau 2 : tous les mois en cumul, le seul mois choisi sinon ; « – » sans JH', () => {
  const C = (valeurs) => CDV(3, { parent: '3 - Trois', ...valeurs });
  const table = [
    C({ activite: 'A', annee_mois: '2026-08', jh_interne: 1 }),
    C({ activite: 'A', annee_mois: '2026-09', jh_interne: 2 }),
    C({ activite: 'B', annee_mois: '2026-07', jh_interne: 4 }),
  ];
  const cumul = modele(table, { deplies: [['3 - Trois']] });
  assert.deepEqual(cumul.tableau.mois, ['2026-07', '2026-08', '2026-09']);
  const a = bloc(cumul, '3 - Trois').activites.find((x) => x.cle === 'A');
  assert.equal(a.mois['2026-07'], '–');
  assert.equal(a.mois['2026-09'], jh(2));
  const aout = modele(table, { periode: '2026-08', deplies: [['3 - Trois']] });
  assert.deepEqual(aout.tableau.mois, ['2026-08']);
  assert.deepEqual(Object.keys(bloc(aout, '3 - Trois').activites[0].mois), ['2026-08']);
});

// SPEC-0005 CA-26
test('nominatif : déplier une activité affiche ses collaborateurs non nuls, par Total JH décroissant, nom affiché et pôles', () => {
  const C = (valeurs) => CDV(3, { parent: '3 - Trois', ...valeurs });
  const table = [
    C({ activite: 'A', id_collaborateur: 'qaa_0001', nom: 'Exemple, Alice', annee_mois: '2026-08', pole: 'A.5.1.0', jh_interne: 1 }),
    C({ activite: 'A', id_collaborateur: 'qaa_0001', nom: 'EXEMPLE Alice', annee_mois: '2026-09', pole: 'A.5.2.1', jh_interne: 1 }),
    C({ activite: 'A', id_collaborateur: 'qbb_0002', nom: 'Fictif, Beta', pole: 'A.5.1.0', jh_interne: 5 }),
    C({ activite: 'A', id_collaborateur: 'qcc_0003', nom: 'Fictif, Gamma', pole: 'A.5.1.0', jh_interne: 0, jh_at: 0 }),
    C({ activite: 'B', id_collaborateur: 'qcc_0003', nom: 'Fictif, Gamma', pole: 'A.5.1.0', jh_interne: 3 }),
  ];
  const deplies = [['3 - Trois'], ['3 - Trois', 'A'], ['3 - Trois', 'B']];
  const activites = bloc(modele(table, { deplies }), '3 - Trois').activites;
  const a = activites.find((x) => x.cle === 'A');
  const b = activites.find((x) => x.cle === 'B');
  assert.equal(a.depliable, true);
  assert.equal(a.deplie, true);
  assert.equal(b.deplie, true, 'deux activités du même bloc dépliées en même temps');
  assert.deepEqual(a.collaborateurs.map((c) => c.id_collaborateur), ['qbb_0002', 'qaa_0001']);
  assert.deepEqual(b.collaborateurs.map((c) => c.id_collaborateur), ['qcc_0003']);
  const alice = a.collaborateurs.find((c) => c.id_collaborateur === 'qaa_0001');
  assert.equal(alice.nom, 'EXEMPLE Alice');
  proche(alice.total, 2);
  // Pôles : même présentation qu'au niveau 3 de la Vue Département.
  const dep = modeleDepartement(table, { deplies: [['3 - Trois'], ['3 - Trois', 'A']] });
  const aliceDep = dep.tableau.lignes[0].activites.find((x) => x.activite === 'A').collaborateurs.find((c) => c.id_collaborateur === 'qaa_0001');
  assert.equal(alice.pole, aliceDep.pole);
  assert.ok(alice.pole.includes('A.5.1.0') && alice.pole.includes('A.5.2.1'), alice.pole);

  const replie = bloc(modele(table, { deplies: [['3 - Trois']] }), '3 - Trois').activites.find((x) => x.cle === 'A');
  assert.ok(!replie.deplie && !replie.collaborateurs);
});

/**
 * Double du moteur qui fausse de +0,5 JH le premier groupe des requêtes d'un niveau du détail :
 * niveau 1 (`regrouper` contient `parent`, sans `activite` ni `id_collaborateur`), niveau 2 (`activite`
 * sans `id_collaborateur`), niveau 3 (`id_collaborateur`). Voir tests/js/README.md.
 */
function moteurFausse(niveau) {
  const vrai = moteur();
  const niveauDe = (regrouper) => {
    if (regrouper.includes('id_collaborateur')) return 3;
    if (regrouper.includes('activite')) return 2;
    if (regrouper.includes('parent')) return 1;
    return 0;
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

// SPEC-0005 CA-28
test('un écart de plus de 0,01 JH devient une ligne d’alerte au niveau concerné ; aucune sur des données cohérentes', () => {
  const C = (n, valeurs) => CDV(n, valeurs);
  const table = [
    C(3, { activite: 'A', id_collaborateur: 'qaa_0001', jh_interne: 2 }),
    C(3, { activite: 'A', id_collaborateur: 'qbb_0002', jh_interne: 1 }),
    C(3, { activite: 'B', id_collaborateur: 'qaa_0001', jh_interne: 4 }),
    C(4, { activite: 'C', id_collaborateur: 'qcc_0003', jh_interne: 3 }),
  ];
  const deplies = [['3 - Chaîne 3'], ['4 - Chaîne 4'], ['3 - Chaîne 3', 'A'], ['3 - Chaîne 3', 'B'], ['4 - Chaîne 4', 'C']];
  const coherent = modele(table, { deplies });
  assert.equal(coherent.tableau.alerte, null);
  for (const b of coherent.tableau.blocs) {
    assert.equal(b.alerte, null, b.cle);
    for (const a of b.activites) assert.equal(a.alerte, null, `${b.cle} / ${a.cle}`);
  }

  // Niveau 1 : somme des blocs ≠ total de la sélection (10 JH).
  const n1 = lireAlerte(modele(table, { deplies }, { moteurUtilise: moteurFausse(1) }).tableau.alerte);
  assert.ok(n1, 'ligne d’alerte attendue en tête du détail');
  proche(n1.total, 10, 0.05);
  proche(n1.somme, 10.5, 0.05);

  // Niveau 2 : somme des activités d'un bloc ≠ total du bloc.
  const m2 = modele(table, { deplies }, { moteurUtilise: moteurFausse(2) });
  const alertes2 = m2.tableau.blocs.map((b) => lireAlerte(b.alerte)).filter(Boolean);
  assert.ok(alertes2.length >= 1, 'ligne d’alerte attendue sous un bloc');
  for (const a of alertes2) proche(a.somme - a.total, 0.5, 0.05);

  // Niveau 3 : somme des collaborateurs d'une activité ≠ total de l'activité.
  const m3 = modele(table, { deplies }, { moteurUtilise: moteurFausse(3) });
  const alertes3 = m3.tableau.blocs.flatMap((b) => b.activites || []).map((a) => lireAlerte(a.alerte)).filter(Boolean);
  assert.ok(alertes3.length >= 1, 'ligne d’alerte attendue sous une activité');
  for (const a of alertes3) proche(a.somme - a.total, 0.5, 0.05);
});

// SPEC-0005 CA-29
test('une sélection sans ligne affiche le message vide (activités ou projets) et des tuiles à 0', () => {
  const table = [
    CDV(3, { annee_mois: '2026-08', pole: 'Q.1.0.0', jh_interne: 2 }),
    CDV(3, { annee_mois: '2026-09', pole: 'P.1.0.0', jh_interne: 3 }),
  ];
  const m = modele(table, { periode: '2026-09', pole: 'Q.1.0.0' });
  assert.equal(norm(m.tableau.message), VIDE_ACTIVITES);
  assert.deepEqual(m.tableau.blocs, []);
  tuilesVides(m);
  const projets = modele(table, { perimetre: 'projets' });
  assert.equal(norm(projets.tableau.message), VIDE_PROJETS);
  tuilesVides(projets);
  assert.equal(modele(table).tableau.message, null);
  // Table vide : tuiles à 0, Focus et détail avec leur message vide.
  const vide = modele([]);
  tuilesVides(vide);
  assert.equal(norm(vide.focus.message), VIDE_FOCUS);
  assert.equal(norm(vide.tableau.message), VIDE_ACTIVITES);
  assert.deepEqual(vide.repartition.parts, []);
});

// SPEC-0005 CA-30
test('le clic sur une part désigne le bloc de même Parent ; avec « Hors CDV », il rend le message', () => {
  const { ciblePart } = affichage();
  const table = [CDV(3, { parent: '3 - Trois', jh_interne: 4 }), CDV(5, { parent: '5 - Cinq', jh_interne: 2 }), TRANS('PIN-1 Instance', 'PIN', 20, { jh_interne: 1 })];
  const m = modele(table);
  const rang = (mod, parent) => mod.repartition.parts.findIndex((p) => p.parent === parent);
  assert.deepEqual(ciblePart(m, rang(m, '5 - Cinq')), { cle: '5 - Cinq' });
  const hors = modele(table, { regroupements: 'hors_cdv' });
  const absente = ciblePart(hors, rang(hors, '3 - Trois'));
  assert.equal(norm(absente.message), NON_VISIBLE);
  assert.equal(absente.cle, undefined);
});

// --- Version publique ------------------------------------------------------------------------------

// SPEC-0005 CA-32
test('en public, les activités ne se déplient pas et la colonne Collaborateurs affiche « — »', () => {
  const table = [CDV(3, { parent: '3 - Trois', activite: 'A', jh_interne: 4 }, LP), CDV(3, { parent: '3 - Trois', activite: 'B', jh_interne: 1 }, LP)];
  const deplies = [['3 - Trois'], ['3 - Trois', 'A']];
  const activites = bloc(modele(table, { deplies }, { version: 'public', effectifs: [] }), '3 - Trois').activites;
  for (const a of activites) {
    assert.equal(a.depliable, false, a.cle);
    assert.ok(!a.deplie, a.cle);
    assert.ok(!a.collaborateurs, a.cle);
    assert.equal(a.effectif, '—', a.cle);
  }
});

// SPEC-0005 CA-34
test('en public, un mois non publié n’est ni dans le filtre, ni dans l’évolution, ni dans le détail, ni dans le Focus', () => {
  const table = [
    CDV(8, { annee_mois: '2026-07', pole: 'A.5.1.0', socle: true, activite: 'Socle réseau', jh_interne: 2 }, LP),
    CDV(8, { annee_mois: '2026-08', pole: 'A.5.1.0', socle: false, activite: 'Évolution', jh_interne: 3, jh_at: 1 }, LP),
    CDV(3, { annee_mois: '2026-08', pole: 'A.5.1.0', activite: 'Autre', jh_interne: 5 }, LP),
  ];
  // La table de faits compte aussi 2026-09, non publié : il n'est cité que par les métadonnées.
  const meta = { ...META, periode: { premier: '2026-07', dernier: '2026-08' }, mois_non_publies: ['2026-09'] };
  const m = modele(table, {}, { version: 'public', effectifs: [], meta });
  assert.ok(!m.filtres.periode.some((o) => o.libelle === 'Septembre 2026' || o.valeur === '2026-09'), JSON.stringify(m.filtres.periode));
  assert.deepEqual(m.evolution.series.map((s) => s.annee_mois), ['2026-07', '2026-08']);
  assert.deepEqual(m.tableau.mois, ['2026-07', '2026-08']);
  proche(m.focus.socles + m.focus.autres, totalLignes(table.filter((l) => l.cdv === 8)));
});

/** Table de SPEC-0004 CA-34 (mois et pôles), en lignes de CDV 3, complétée d'une ligne « Autres pôles » en 2026-09. */
const T35 = [
  ...['2026-07', '2026-08', '2026-09', '2026-10'].map((m) => CDV(3, { annee_mois: m, pole: 'A.5.1.0' }, LP)),
  CDV(3, { annee_mois: '2026-08', pole: 'A.5.2.1' }, LP),
  CDV(3, { annee_mois: '2026-09', pole: 'A.5.2.1' }, LP),
  CDV(3, { annee_mois: '2026-07', pole: 'A.5.3.0' }, LP),
  CDV(3, { annee_mois: '2026-09', pole: 'A.5.3.0' }, LP),
  CDV(3, { annee_mois: '2026-09', pole: 'Autres pôles' }, LP),
];

// SPEC-0005 CA-35
test('en public, mention de cumul partiel d’un pôle ; « Autres pôles » un mois où il n’est pas publié : sélection vide', () => {
  const opts = { version: 'public', effectifs: [] };
  assert.equal(norm(modele(T35, { periode: null, pole: 'A.5.2.1' }, opts).mention_cumul_partiel), 'Cumul limité aux mois publiés pour ce pôle (Août 2026 à Septembre 2026)');
  assert.equal(modele(T35, {}, opts).mention_cumul_partiel, null);
  const autres = modele(T35, { pole: 'Autres pôles', periode: '2026-08' }, opts);
  assert.equal(norm(autres.tableau.message), VIDE_ACTIVITES);
  tuilesVides(autres);
  assert.equal(modele(T35, { pole: 'Autres pôles', periode: '2026-09' }, opts).tableau.message, null, 'publié en 2026-09');
});

// --- Alignement sur la Vue Département -------------------------------------------------------------

// SPEC-0005 CA-38
test('le clic sur une barre de JH par CDV désigne le bloc de même Parent, avec chacun des filtres Regroupements', () => {
  const { cibleBarreCdv } = affichage();
  const table = [
    CDV(3, { parent: '3 - Trois', jh_interne: 4 }),
    TRANS('PIN-1 Instance', 'PIN', 20, { jh_interne: 2 }),
    TRANS('PIN-2 Run', 'PIN', 21, { jh_interne: 5 }),
    TRANS('PIN-2 Run', 'PIN', 21, { jh_interne: -5 }),
  ];
  const tous = modele(table, { regroupements: 'tous' });
  const rang = (m, parent) => m.parents.barres.findIndex((b) => b.parent === parent);
  assert.deepEqual(cibleBarreCdv(tous, rang(tous, 'PIN-1 Instance')), { cle: 'PIN-1 Instance' });
  assert.deepEqual(cibleBarreCdv(tous, rang(tous, '3 - Trois')), { cle: '3 - Trois' });
  for (const regroupements of ['tous', 'cdv', 'hors_cdv']) {
    const m = modele(table, { regroupements });
    assert.ok(m.parents.barres.length > 0, regroupements);
    const blocs = m.tableau.blocs.map((b) => b.cle);
    m.parents.barres.forEach((b, i) => {
      assert.ok(blocs.includes(b.parent), `${regroupements} : bloc ${b.parent} absent`);
      assert.deepEqual(cibleBarreCdv(m, i), { cle: b.parent });
    });
  }
});
