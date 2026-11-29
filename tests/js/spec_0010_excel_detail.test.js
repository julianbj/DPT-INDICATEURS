'use strict';
// SPEC-0010, section 3 « Excel d'un tableau Détail… » : CA-12 à CA-19. Le fichier téléchargé (lien download, URL
// d'objet double) est relu par un lecteur zip STORE et une lecture minimale de la feuille (exports_outils.js).
// L'oracle est ce que l'écran affiche (ordre, niveaux, libellés, en-têtes), lu dans le faux DOM avant l'export.
// Fonctionnalité non implémentée à l'écriture de ces tests : ils échouent tant que le code n'existe pas.

const test = require('node:test');
const assert = require('node:assert/strict');
const { visibles, cliquer, saisir } = require('./faux_dom');
const { moteur } = require('./outils');
const { monterPage, allerA, exporterExcel, tableExportee, texteEcran, libelleLigne, parCle, norm } = require('./exports_outils');
const { ALPHA, BETA, GAMMA, D, S, cdv, pin, veille, projet, REFONTE, monterJeu, INDICATEURS, POSTES_OBC } = require('./exports_jeu');

/**
 * Vue Département : PIN (Animation 1 JH = Alpha 0,25 + Beta 0,75 ; Revue 3 ; Zeta étude 6), Veille (Veille IA 2 ;
 * Benchmark 1,5), 3 - Data (un projet, 5). Ordre par défaut des activités de PIN (Total JH décroissant) : Zeta étude,
 * Revue, Animation ; ordre alphabétique : Animation, Revue, Zeta étude.
 */
const DEP = [
  pin({ activite: 'Animation', ...ALPHA, annee_mois: '2026-09', jh_interne: 0.25 }),
  pin({ activite: 'Animation', ...BETA, annee_mois: '2026-08', jh_interne: 0.75 }),
  pin({ activite: 'Revue', ...BETA, annee_mois: '2026-09', jh_interne: 3 }),
  pin({ activite: 'Zeta étude', ...GAMMA, annee_mois: '2026-09', jh_interne: 6 }),
  veille({ activite: 'Veille IA', ...ALPHA, annee_mois: '2026-09', jh_interne: 2 }),
  veille({ activite: 'Benchmark', ...GAMMA, annee_mois: '2026-08', jh_interne: 1.5 }),
  cdv(3, D, REFONTE({ ...ALPHA, annee_mois: '2026-09', jh_interne: 5 })),
];

const NIVEAUX_DEP = { 1: 'Regroupement', 2: 'Activité', 3: 'Collaborateur' };
const NIVEAUX_BLOCS = { 1: 'Bloc', 2: 'Activité', 3: 'Collaborateur' };
const NIVEAUX_PROJET = { 1: 'Bloc', 2: 'Projet', 3: 'Collaborateur' };

function ligneEcran(racine, niveau, cle) {
  const lignes = parCle(racine, `[data-niveau="${niveau}"]`, cle);
  assert.equal(lignes.length, 1, `ligne de niveau ${niveau} ${cle} affichée`);
  return lignes[0];
}

/** Lignes du tableau à l'écran, dans l'ordre : niveau et libellé. */
function lignesEcran(detail) {
  return visibles(detail, '[data-niveau]').map((e) => ({ niveau: e.getAttribute('data-niveau'), libelle: libelleLigne(e) }));
}

/** En-têtes affichés d'une ligne d'en-têtes, sans cellule d'en-tête vide. */
function entetesEcran(tr) {
  return tr
    .querySelectorAll('th')
    .map(texteEcran)
    .filter((t) => t !== '');
}

/**
 * Tableau « Détail… » de la vue à l'écran : le tableau qui porte les lignes `[data-niveau]` (ou `tr[data-poste]` dans
 * la Vue OBC). Choisi sans les points d'accroche de l'export, pour que les préconditions sur l'écran se vérifient
 * avant que l'export existe.
 */
function tableauDetail(v) {
  const ligne = v.querySelector('[data-niveau], tr[data-poste]');
  assert.ok(ligne, 'tableau « Détail… » affiché');
  const tableau = ligne.closest('table');
  assert.ok(tableau, 'lignes du détail dans un tableau');
  return tableau;
}

function contientTexte(ligne, attendu) {
  return ligne.slice(2).some((v) => typeof v === 'string' && norm(v) === norm(attendu));
}

/** Monte la Vue Département sur DEP, déplie PIN et Veille, puis l'activité Animation. */
function departementDeplie() {
  const page = monterPage({ table: DEP });
  const v = allerA(page.document, 'departement');
  // Les lignes `[data-niveau]` de la vue sont celles du détail (le classement n'en porte pas).
  const detail = v;
  cliquer(ligneEcran(detail, 1, 'PIN'));
  cliquer(ligneEcran(detail, 1, 'Veille'));
  cliquer(ligneEcran(detail, 2, 'Animation'));
  return { page, v, detail };
}

// SPEC-0010 CA-12
test('Vue Département, deux regroupements dépliés dont une activité : l’export reprend dans l’ordre de l’écran regroupements, activités dépliées et collaborateurs', async () => {
  const { page, v, detail } = departementDeplie();
  const ecran = lignesEcran(detail);
  assert.deepEqual(
    ['1', '2', '3'].map((n) => ecran.filter((e) => e.niveau === n).length),
    [3, 5, 2],
    'précondition : 3 regroupements, 5 activités, 2 collaborateurs affichés',
  );
  const libelleData = libelleLigne(ligneEcran(detail, 1, D));

  const { classeur } = await exporterExcel(page, v, 'detail');
  const { lignes } = tableExportee(classeur, 'nominatif');

  assert.deepEqual(
    lignes.map((l) => l[0]),
    ecran.map((e) => NIVEAUX_DEP[e.niveau]),
  );
  lignes.forEach((l, i) => assert.ok(contientTexte(l, ecran[i].libelle), `ligne ${i + 1} : « ${ecran[i].libelle} »`));
  assert.ok(!lignes.some((l) => l[1] === libelleData), 'aucune activité du regroupement replié');
  assert.ok(!lignes.some((l) => l.some((x) => typeof x === 'string' && x.includes('Refonte'))), 'l’activité du regroupement replié est absente');
});

// SPEC-0010 CA-13
test('Vue Département : colonnes « Niveau » et « Ligne parente », puis une bande de colonnes par niveau, sous les en-têtes de l’écran, vides sur les autres niveaux', async () => {
  const { page, v, detail } = departementDeplie();
  const ecran = lignesEcran(detail);
  const h1 = entetesEcran(visibles(tableauDetail(v), 'thead tr')[0]);
  const h2 = entetesEcran(visibles(detail, 'tr[data-entete="2"]')[0]);
  const h3 = entetesEcran(visibles(detail, 'tr[data-entete="3"]')[0]);

  const { classeur } = await exporterExcel(page, v, 'detail');
  const { entetes, lignes } = tableExportee(classeur, 'nominatif');

  assert.equal(entetes[0], 'Niveau');
  assert.equal(entetes[1], 'Ligne parente');
  // Bandes : les en-têtes de chaque niveau, à la suite, dans l'ordre de l'écran (une colonne sans en-tête est rattachée à la bande en cours).
  const bandes = {};
  let j = 2;
  for (const [niveau, attendus] of [['Regroupement', h1], ['Activité', h2], ['Collaborateur', h3]]) {
    const debut = j;
    const lus = [];
    while (lus.length < attendus.length && j < entetes.length) {
      if (entetes[j] !== null) lus.push(norm(entetes[j]));
      j += 1;
    }
    while (j < entetes.length && entetes[j] === null) j += 1;
    assert.deepEqual(lus, attendus.map(norm), `en-têtes de la bande ${niveau}`);
    bandes[niveau] = [debut, j];
  }
  assert.equal(j, entetes.length, 'aucune autre colonne');

  let regroupement = null;
  let activite = null;
  lignes.forEach((l, i) => {
    const niveau = l[0];
    const [debut, fin] = bandes[niveau];
    for (let k = 2; k < Math.max(l.length, entetes.length); k++) {
      if (k < debut || k >= fin) assert.equal(l[k] ?? null, null, `ligne ${i + 1} (${niveau}) : colonne ${entetes[k]} d'un autre niveau vide`);
    }
    assert.equal(norm(l[debut]), ecran[i].libelle, `ligne ${i + 1} : première colonne de sa bande`);
    if (niveau === 'Regroupement') {
      assert.equal(l[1] ?? null, null, 'Ligne parente vide au premier niveau');
      regroupement = ecran[i].libelle;
    } else if (niveau === 'Activité') {
      assert.equal(norm(l[1]), regroupement, `ligne ${i + 1} : Ligne parente = regroupement`);
      activite = ecran[i].libelle;
    } else {
      assert.equal(norm(l[1]), activite, `ligne ${i + 1} : Ligne parente = activité`);
      assert.equal(activite, 'Animation');
    }
  });
});

// SPEC-0010 CA-48
test('Vue Département, une activité dépliée : aucun en-tête vide ; la bande Collaborateur a exactement ses colonnes et celles des mois', async () => {
  const { page, v, detail } = departementDeplie();
  const h3 = entetesEcran(visibles(detail, 'tr[data-entete="3"]')[0]);

  const { classeur } = await exporterExcel(page, v, 'detail');
  const { entetes, lignes } = tableExportee(classeur, 'nominatif');

  entetes.forEach((e, k) => assert.ok(e !== null && e !== undefined && norm(e) !== '', `colonne ${k + 1} : en-tête non vide`));
  const debut = entetes.findIndex((e) => norm(e) === 'Collaborateur');
  assert.ok(debut > 1, 'bande Collaborateur');
  const bande = entetes.slice(debut).map(norm);
  assert.deepEqual(bande.slice(0, 6), ['Collaborateur', 'Pôle OGUR', 'Part', 'JH interne', 'JH AT', 'Total JH']);
  for (const mois of bande.slice(6)) assert.match(mois, /^\p{Lu}\p{Ll}+ \d{4}$/u, `colonne de mois : « ${mois} »`);
  assert.deepEqual(bande, h3.map(norm), 'mêmes en-têtes que l’écran, sans la colonne sans en-tête');
  const collaborateurs = lignes.filter((l) => l[0] === 'Collaborateur');
  assert.ok(collaborateurs.length > 0);
  for (const l of collaborateurs) {
    for (let k = 2; k < debut; k++) assert.equal(l[k] ?? null, null, `colonne ${entetes[k]} vide sur une ligne Collaborateur`);
    assert.ok(l.length <= entetes.length, 'aucune valeur hors des colonnes exportées');
  }
});

// SPEC-0010 CA-49
test('Vue CDV, un bloc déplié : la ligne « Bloc » porte le parent affiché en « Regroupement », ses activités le portent en « Ligne parente »', async () => {
  const page = monterJeu();
  const v = allerA(page.document, 'cdv');
  const entete = ligneEcran(v, 1, D);
  cliquer(entete);
  const parentAffiche = D;
  assert.ok(texteEcran(entete).includes(parentAffiche), 'précondition : l’en-tête du bloc affiche le parent');

  const { classeur } = await exporterExcel(page, v, 'detail');
  const { entetes, lignes } = tableExportee(classeur, 'nominatif');
  const colonne = entetes.findIndex((e) => e !== null && norm(e) === 'Regroupement');
  assert.ok(colonne > 1, 'colonne « Regroupement »');

  const rang = lignes.findIndex((l) => l[0] === 'Bloc' && l[colonne] === parentAffiche);
  assert.ok(rang >= 0, `ligne Bloc dont la colonne Regroupement vaut « ${parentAffiche} »`);
  const activites = [];
  for (let i = rang + 1; i < lignes.length && lignes[i][0] !== 'Bloc'; i++) activites.push(lignes[i]);
  assert.ok(activites.length > 0, 'activités du bloc déplié');
  for (const a of activites) assert.equal(a[1], parentAffiche, 'Ligne parente = parent affiché');
});

// SPEC-0010 CA-14
test('Vue CDV, un bloc replié et un bloc déplié : une ligne « Bloc » par bloc affiché et les seules activités du bloc déplié', async () => {
  const page = monterJeu();
  const v = allerA(page.document, 'cdv');
  const detail = v;
  cliquer(ligneEcran(detail, 1, D));
  assert.equal(parCle(detail, '[data-niveau="1"][aria-expanded="true"]', S).length, 0, 'précondition : 8 - Socles replié');
  const ecran = lignesEcran(detail);
  const blocs = ecran.filter((e) => e.niveau === '1').length;
  const activites = ecran.filter((e) => e.niveau === '2').length;
  assert.ok(blocs >= 2 && activites >= 1, 'précondition : deux blocs, des activités');

  const { classeur } = await exporterExcel(page, v, 'detail');
  const { lignes } = tableExportee(classeur, 'nominatif');

  assert.deepEqual(
    lignes.map((l) => l[0]),
    ecran.map((e) => NIVEAUX_BLOCS[e.niveau]),
  );
  assert.equal(lignes.filter((l) => l[0] === 'Bloc').length, blocs);
  let bloc = null;
  for (const l of lignes) {
    if (l[0] === 'Bloc') {
      bloc = l.slice(2).find((x) => x !== null);
      assert.equal(l[1] ?? null, null, 'Ligne parente vide sur un bloc');
    } else {
      assert.equal(l[1], bloc, 'Ligne parente d’une activité = libellé de son bloc');
    }
  }
  for (const absente of ['Socle réseau', 'Accompagnement']) assert.ok(!lignes.some((l) => l.some((x) => typeof x === 'string' && x.includes(absente))), `${absente} (bloc replié) absente`);
});

/** Projets de recherche : deux contiennent « abc » (3 - Data et PIN), trois non. */
const RECHERCHE = [
  cdv(3, D, projet('P26-201', 'Portail abc', 'Hors Socle', { ...ALPHA, annee_mois: '2026-09', jh_interne: 2 })),
  cdv(3, D, REFONTE({ ...BETA, annee_mois: '2026-09', jh_interne: 4 })),
  cdv(8, S, projet('P26-210', 'Réseau', 'PRARCH', { ...GAMMA, annee_mois: '2026-09', jh_interne: 3 })),
  pin(projet('P26-202', 'Outil abc', 'PRARCH', { ...BETA, annee_mois: '2026-09', jh_interne: 1 })),
  pin(projet('P25-001', 'Archivage', 'Hors Socle', { ...ALPHA, annee_mois: '2026-09', jh_interne: 1.5 })),
];
const lp = (cle) => ({ cle_projet: cle, code_projet: cle, jh_par_mois: {}, premiere_saisie: '2026-09', derniere_saisie: '2026-09', alerte: '' });
const INDICATEURS_RECHERCHE = { ...INDICATEURS, lignes_projet: ['P25-001', 'P26-104', 'P26-201', 'P26-202', 'P26-210'].map(lp) };

// SPEC-0010 CA-15
test('Vue Projet, recherche « abc » : seuls les projets trouvés, dans leurs blocs ; recherche effacée : l’état déplié choisi à la main', async () => {
  const page = monterPage({ table: RECHERCHE, indicateurs: INDICATEURS_RECHERCHE, postes_obc: POSTES_OBC });
  const v = allerA(page.document, 'projet');
  const detail = v;
  cliquer(ligneEcran(detail, 1, 'PIN-1 Instance'));
  saisir(visibles(v, 'input[data-recherche]')[0], 'abc');
  let ecran = lignesEcran(detail);
  assert.equal(ecran.filter((e) => e.niveau === '2').length, 2, 'précondition : deux projets trouvés');

  let { classeur } = await exporterExcel(page, v, 'detail');
  let { lignes } = tableExportee(classeur, 'nominatif');
  assert.deepEqual(
    lignes.map((l) => l[0]),
    ecran.map((e) => NIVEAUX_PROJET[e.niveau]),
  );
  lignes.forEach((l, i) => assert.ok(contientTexte(l, ecran[i].libelle), `ligne ${i + 1} : « ${ecran[i].libelle} »`));
  const codes = lignes.filter((l) => l[0] === 'Projet').map((l) => ['P26-201', 'P26-202'].find((c) => l.includes(c)) ?? null);
  assert.deepEqual(codes.sort(), ['P26-201', 'P26-202']);
  for (const absent of ['P26-104', 'P26-210', 'P25-001']) assert.ok(!lignes.some((l) => l.includes(absent)), `${absent} non trouvé, absent`);

  saisir(visibles(v, 'input[data-recherche]')[0], '');
  ecran = lignesEcran(detail);
  ({ classeur } = await exporterExcel(page, v, 'detail'));
  ({ lignes } = tableExportee(classeur, 'nominatif'));
  assert.deepEqual(
    lignes.map((l) => l[0]),
    ecran.map((e) => NIVEAUX_PROJET[e.niveau]),
  );
  assert.ok(lignes.some((l) => l.includes('P25-001')), 'projet du bloc déplié à la main');
  assert.ok(!lignes.some((l) => l.includes('P26-201')), 'projet d’un bloc replié absent');
});

// SPEC-0010 CA-16
test('après un clic sur un en-tête triable, l’export reprend l’ordre trié de l’écran à chaque niveau', async () => {
  const { page, v, detail } = departementDeplie();
  const ordre = (niveau) => visibles(detail, `[data-niveau="${niveau}"]`).map(libelleLigne);
  const avant = [ordre(2), ordre(3)];
  cliquer(visibles(detail, 'tr[data-entete="2"] th[data-tri="activite"]')[0]);
  cliquer(visibles(detail, 'tr[data-entete="3"] th[data-tri="total"]')[0]);
  const apres = [ordre(2), ordre(3)];
  assert.notDeepEqual(apres, avant, 'précondition : le tri change l’ordre à l’écran');

  const { classeur } = await exporterExcel(page, v, 'detail');
  const { lignes } = tableExportee(classeur, 'nominatif');
  const ecran = lignesEcran(detail);
  assert.deepEqual(
    lignes.map((l) => l[0]),
    ecran.map((e) => NIVEAUX_DEP[e.niveau]),
  );
  lignes.forEach((l, i) => assert.ok(contientTexte(l, ecran[i].libelle), `ligne ${i + 1} : « ${ecran[i].libelle} » à sa place triée`));
});

// SPEC-0010 CA-17
test('Vue OBC : 14 colonnes sous les libellés de l’écran, sans « Niveau », une ligne par poste puis « Projets hors socle » et ses lignes, dans l’ordre de l’écran', async () => {
  const page = monterJeu();
  const v = allerA(page.document, 'obc');
  const detail = tableauDetail(v);
  const entetesAffiches = entetesEcran(visibles(detail, 'thead tr')[0]);
  assert.equal(entetesAffiches.length, 14, 'précondition : 14 colonnes à l’écran');
  const lignesAffichees = visibles(detail, 'tbody tr').map((tr) => texteEcran(tr.querySelector('td, th')));
  assert.ok(lignesAffichees.includes('Projets hors socle'));

  const { classeur } = await exporterExcel(page, v, 'detail');
  const { entetes, lignes } = tableExportee(classeur, 'nominatif');

  assert.deepEqual(entetes.map(norm), entetesAffiches.map(norm));
  assert.ok(!entetes.includes('Niveau') && !entetes.includes('Ligne parente'));
  assert.deepEqual(
    lignes.map((l) => norm(l[0])),
    lignesAffichees.map(norm),
  );
  const intitule = lignes.findIndex((l) => norm(l[0]) === 'Projets hors socle' && l.slice(1).every((x) => x === null));
  assert.ok(intitule > 0, 'ligne d’intitulé « Projets hors socle », texte seul dans la première cellule');
  assert.ok(lignes.length > intitule + 1, 'les lignes de la section suivent l’intitulé');
});

/** Double du moteur : +0,5 JH sur le premier groupe des requêtes regroupées par poste_obc (écart de cohérence). */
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

// SPEC-0010 CA-18
test('une ligne d’alerte de cohérence est exportée à sa place, texte en première cellule ; une sélection vide exporte les en-têtes puis le message', async () => {
  const page = monterJeu({ moteurInjecte: moteurFausse() });
  const v = allerA(page.document, 'obc');
  const detail = tableauDetail(v);
  const rangs = visibles(detail, 'tbody tr').map((tr) => norm(texteEcran(tr)));
  const rangAlerte = rangs.findIndex((t) => t.startsWith('Écart de cohérence : somme des lignes ('));
  assert.ok(rangAlerte >= 0, 'précondition : alerte affichée');
  const alerte = norm(texteEcran(visibles(detail, 'tbody tr')[rangAlerte]));

  // Sélection vide : Vue Département, périmètre CDV sur une table sans CDV.
  const vide = monterPage({ table: DEP.filter((l) => l.cdv === null) });
  const dep = allerA(vide.document, 'departement');
  cliquer(visibles(dep, 'button[data-perimetre="cdv"]')[0]);
  assert.ok(visibles(dep, 'td').some((td) => norm(texteEcran(td)) === 'Aucune donnée pour cette sélection.'), 'précondition : message de sélection vide dans le tableau');

  const { classeur } = await exporterExcel(page, v, 'detail');
  const { lignes } = tableExportee(classeur, 'nominatif');
  assert.equal(norm(lignes[rangAlerte][0]), alerte);
  assert.match(norm(lignes[rangAlerte][0]), /^Écart de cohérence : somme des lignes \(.+ JH\) ≠ total \(.+ JH\)\.$/);
  assert.ok(lignes[rangAlerte].slice(1).every((x) => x === null), 'autres cellules vides');

  const exp = await exporterExcel(vide, dep, 'detail');
  const table = tableExportee(exp.classeur, 'nominatif');
  assert.ok(table.entetes.length > 0 && table.entetes.every((x) => x === null || typeof x === 'string'), 'ligne des en-têtes');
  assert.equal(table.entetes[0], 'Niveau');
  assert.equal(table.lignes.length, 1);
  assert.equal(table.lignes[0][0], 'Aucune donnée pour cette sélection.');
  assert.ok(table.lignes[0].slice(1).every((x) => x === null));
});

// SPEC-0010 CA-19
test('les lignes exportées viennent du modèle de vue : modifier une cellule du DOM après le rendu ne change pas le fichier', async () => {
  const { page, v, detail } = departementDeplie();
  const premier = await exporterExcel(page, v, 'detail');
  for (const cellule of visibles(tableauDetail(v), 'td').slice(0, 6)) cellule.textContent = 'FALSIFIÉ';
  for (const cellule of visibles(tableauDetail(v), 'th').slice(0, 2)) cellule.textContent = 'FALSIFIÉ';
  const second = await exporterExcel(page, v, 'detail');
  assert.deepEqual(second.classeur.valeurs, premier.classeur.valeurs);
  assert.ok(!second.classeur.xmlFeuille.includes('FALSIFI'));
});
