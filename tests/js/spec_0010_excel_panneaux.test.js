'use strict';
// SPEC-0010, section 4 « Excel d'un panneau de tuile cliquable » : CA-20 à CA-25. Le panneau s'exporte en liste
// complète, indépendante de l'état déplié de ses lignes ; l'oracle des collaborateurs d'une étude est le dépliage
// de l'écran. Fonctionnalité non implémentée à l'écriture de ces tests : ils échouent tant que le code n'existe pas.

const test = require('node:test');
const assert = require('node:assert/strict');
const { visibles, texte, cliquer } = require('./faux_dom');
const { allerA, exporterExcel, tableExportee, libelleLigne, parCle, filtrer, norm, texteEcran } = require('./exports_outils');
const { TABLE, INDICATEURS, ALPHA, BETA, GAMMA, Q, pin, projet, versionPublique, monterJeu } = require('./exports_jeu');

/** Trois études (A : Alpha et Beta ; B : Gamma ; C : Alpha, Beta, Gamma), deux nouveautés de septembre, deux projets inactifs. */
const TABLE_PANNEAUX = [
  ...TABLE.filter((l) => l.etude === ''),
  pin({ activite: 'Étude A', etude: 'Étude A', ...ALPHA, annee_mois: '2026-09', jh_interne: 2 }),
  pin({ activite: 'Étude A', etude: 'Étude A', ...BETA, annee_mois: '2026-08', jh_interne: 1 }),
  pin({ activite: 'Étude B', etude: 'Étude B', ...GAMMA, annee_mois: '2026-09', jh_interne: 4 }),
  pin({ activite: 'Étude C', etude: 'Étude C', ...ALPHA, annee_mois: '2026-09', jh_interne: 0.5 }),
  pin({ activite: 'Étude C', etude: 'Étude C', ...BETA, annee_mois: '2026-09', jh_interne: 0.5 }),
  pin({ activite: 'Étude C', etude: 'Étude C', ...GAMMA, annee_mois: '2026-08', jh_interne: 0.5 }),
  pin(projet('P26-202', 'Outil neuf', 'PRARCH', { ...BETA, annee_mois: '2026-09', jh_interne: 1 })),
  pin(projet('P24-050', 'Vieux', 'Hors Socle', { ...ALPHA, annee_mois: '2026-05', jh_interne: 1 })),
];
const lp = (cle, premiere, derniere, alerte = '') => ({ cle_projet: cle, code_projet: cle, jh_par_mois: {}, premiere_saisie: premiere, derniere_saisie: derniere, alerte });
const INDICATEURS_PANNEAUX = {
  ...INDICATEURS,
  lignes_projet: [...INDICATEURS.lignes_projet, lp('P26-202', '2026-09', '2026-09'), lp('P24-050', '2026-05', '2026-05', 'inactif')],
};

function monterPanneaux(version = 'nominatif') {
  const table = version === 'public' ? versionPublique(TABLE_PANNEAUX) : TABLE_PANNEAUX;
  return monterJeu({ version, table, indicateurs: INDICATEURS_PANNEAUX });
}

function ouvrir(v, tuile) {
  const elements = visibles(v, tuile);
  assert.equal(elements.length, 1, `tuile ${tuile}`);
  cliquer(elements[0]);
}

function nombreTuile(v, nom) {
  const valeur = visibles(v, `[data-tuile="${nom}"] [data-valeur]`)[0];
  assert.ok(valeur, `tuile ${nom}`);
  return Number(/\d+/.exec(texte(valeur))[0]);
}

function lignesPanneau(v, nom) {
  return visibles(v, `[data-panneau="${nom}"] tr[data-ligne-panneau]`);
}

function collaborateursAffiches(v, nom) {
  return visibles(v, `[data-panneau="${nom}"] tr[data-collaborateur]`).map(libelleLigne);
}

// SPEC-0010 CA-20
test('Vue Projet, page nominative, Études distinctes avec une étude dépliée sur trois : chaque étude suivie de tous ses collaborateurs, ceux du dépliage de l’écran', async () => {
  const page = monterPanneaux();
  const v = allerA(page.document, 'projet');
  ouvrir(v, '[data-tuile="etudes"]');
  const etudes = lignesPanneau(v, 'etudes').map((tr) => ({ cle: tr.getAttribute('data-cle'), libelle: libelleLigne(tr) }));
  assert.equal(etudes.length, 3, 'précondition : trois études');
  const collaborateurs = {};
  for (const { cle } of etudes) {
    const tr = () => parCle(v, '[data-panneau="etudes"] tr[data-ligne-panneau]', cle)[0];
    cliquer(tr());
    collaborateurs[cle] = collaborateursAffiches(v, 'etudes');
    assert.ok(collaborateurs[cle].length >= 1, `précondition : collaborateurs de ${cle} à l’écran`);
    cliquer(tr());
  }
  cliquer(parCle(v, '[data-panneau="etudes"] tr[data-ligne-panneau]', etudes[1].cle)[0]);
  assert.equal(collaborateursAffiches(v, 'etudes').length, collaborateurs[etudes[1].cle].length, 'précondition : une seule étude dépliée');

  const { classeur } = await exporterExcel(page, v, 'panneau-etudes');
  const { entetes, lignes } = tableExportee(classeur, 'nominatif');

  assert.equal(entetes[0], 'Niveau');
  assert.equal(entetes[1], 'Ligne parente');
  const attendu = [];
  for (const e of etudes) {
    attendu.push(['Étude', null, e.libelle]);
    for (const c of collaborateurs[e.cle]) attendu.push(['Collaborateur', e.libelle, c]);
  }
  assert.deepEqual(
    lignes.map((l) => l[0]),
    attendu.map((a) => a[0]),
  );
  lignes.forEach((l, i) => {
    const [, parente, libelle] = attendu[i];
    assert.equal(l[1] === null ? null : norm(l[1]), parente === null ? null : norm(parente), `ligne ${i + 1} : Ligne parente`);
    assert.ok(l.slice(2).some((x) => typeof x === 'string' && norm(x) === norm(libelle)), `ligne ${i + 1} : « ${libelle} »`);
  });
});

// SPEC-0010 CA-21
test('Vue Projet, page publique, Études distinctes : les études seules, sans « Niveau », « Ligne parente » ni colonne de collaborateur', async () => {
  const page = monterPanneaux('public');
  const v = allerA(page.document, 'projet');
  ouvrir(v, '[data-tuile="etudes"]');
  const etudes = lignesPanneau(v, 'etudes').map(libelleLigne);
  assert.equal(etudes.length, 3);

  const { classeur } = await exporterExcel(page, v, 'panneau-etudes');
  const { entetes, lignes } = tableExportee(classeur, 'public');

  for (const interdit of ['Niveau', 'Ligne parente', 'Collaborateur']) assert.ok(!entetes.includes(interdit), `pas de colonne ${interdit}`);
  assert.equal(lignes.length, nombreTuile(v, 'etudes'));
  assert.deepEqual(
    lignes.map((l) => norm(l[0])),
    etudes.map(norm),
  );
});

// SPEC-0010 CA-22
test('Vue Projet, page nominative, Nouveautés et Inactifs avec une ligne dépliée : autant de lignes que la tuile, sans collaborateur ni en-tête de groupe', async () => {
  const page = monterPanneaux();
  const v = allerA(page.document, 'projet');
  for (const nom of ['nouveautes', 'inactifs']) {
    ouvrir(v, `[data-tuile="${nom}"]`);
    const lignesEcran = lignesPanneau(v, nom);
    assert.ok(lignesEcran.length >= 2, `précondition : ${nom} a au moins deux lignes`);
    cliquer(lignesEcran[0]);
    assert.ok(collaborateursAffiches(v, nom).length >= 1, `précondition : une ligne de ${nom} dépliée`);

    const { classeur } = await exporterExcel(page, v, `panneau-${nom}`);
    const { lignes } = tableExportee(classeur, 'nominatif');

    assert.equal(lignes.length, nombreTuile(v, nom), `${nom} : autant de lignes que la tuile`);
    const noms = [ALPHA.nom, BETA.nom, GAMMA.nom];
    assert.ok(!lignes.some((l) => l.some((x) => noms.includes(x))), `${nom} : aucune ligne de collaborateur`);
    const codes = lignesEcran.map((tr) => tr.getAttribute('data-cle'));
    lignes.forEach((l, i) => assert.ok(l.includes(codes[i]), `${nom} : ligne ${i + 1} = projet ${codes[i]} (pas d’en-tête de groupe)`));
  }
});

// SPEC-0010 CA-23
test('Sans aucune saisie (planif) : une ligne par ligne de la liste planif, dans son ordre, colonnes Code, Libellé, Objet de coût, Rattachement', async () => {
  const page = monterPanneaux();
  const v = allerA(page.document, 'projet');
  ouvrir(v, '[data-tuile="planif"]');
  const { classeur } = await exporterExcel(page, v, 'panneau-planif');
  const { entetes, lignes } = tableExportee(classeur, 'nominatif');
  assert.deepEqual(entetes, ['Code', 'Libellé', 'Objet de coût', 'Rattachement']);
  const liste = INDICATEURS.planif_sans_saisie.lignes;
  assert.equal(lignes.length, liste.length);
  lignes.forEach((l, i) => {
    assert.equal(l[0], liste[i].code);
    assert.equal(l[1], liste[i].libelle);
  });
  assert.equal(lignes[0][2], 'ARCURB');
  assert.equal(lignes[0][3], 'Programme Alpha');
});

// SPEC-0010 CA-24
test('Vue Collaborateur, panneau Projets : première colonne « Rattachement » (libellé du groupe), puis Code, Projet, Total JH et les mois ; aucun en-tête de groupe', async () => {
  const page = monterPanneaux();
  const v = allerA(page.document, 'collaborateur');
  filtrer(v, 'collaborateur', ALPHA.id_collaborateur);
  ouvrir(v, '[data-categorie="1"]');
  const lignesEcran = lignesPanneau(v, '1').map((tr) => tr.getAttribute('data-cle'));
  const moisEcran = visibles(v, '[data-panneau="1"] th')
    .map(texteEcran)
    .filter((t) => /^\p{Lu}\p{Ll}+ \d{4}$/u.test(t));
  assert.ok(moisEcran.length >= 1, 'précondition : colonnes de mois');

  const { classeur } = await exporterExcel(page, v, 'panneau-1');
  const { entetes, lignes } = tableExportee(classeur, 'nominatif');

  assert.deepEqual(entetes.slice(0, 4), ['Rattachement', 'Code', 'Projet', 'Total JH']);
  assert.deepEqual(entetes.slice(4), moisEcran);
  const groupes = { 'P26-104': 'CDV 3', 'P26-300': 'CDV 3', 'P25-001': 'PIN-1 Instance', 'P24-050': 'PIN-1 Instance' };
  assert.equal(lignes.length, lignesEcran.length, 'une ligne par projet, sans ligne d’en-tête de groupe');
  lignes.forEach((l, i) => {
    assert.equal(l[1], lignesEcran[i], `ligne ${i + 1} : code`);
    assert.equal(l[0], groupes[lignesEcran[i]], `ligne ${i + 1} : Rattachement`);
    assert.equal(typeof l[3], 'number', `ligne ${i + 1} : Total JH numérique`);
  });
});

// SPEC-0010 CA-25
test('un panneau sans ligne exporte la ligne des en-têtes puis « Aucune ligne. » dans la première cellule', async () => {
  const page = monterPanneaux();
  const v = allerA(page.document, 'projet');
  filtrer(v, 'pole', Q);
  ouvrir(v, '[data-tuile="inactifs"]');
  assert.equal(lignesPanneau(v, 'inactifs').length, 0, 'précondition : panneau vide');
  const { classeur } = await exporterExcel(page, v, 'panneau-inactifs');
  const { entetes, lignes } = tableExportee(classeur, 'nominatif');
  assert.ok(entetes.filter((x) => typeof x === 'string' && x !== '').length >= 2, 'ligne des en-têtes');
  assert.equal(lignes.length, 1);
  assert.equal(lignes[0][0], 'Aucune ligne.');
  assert.ok(lignes[0].slice(1).every((x) => x === null));
});
