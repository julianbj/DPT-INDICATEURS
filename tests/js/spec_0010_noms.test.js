'use strict';
// SPEC-0010, section 5 « Nom du fichier » : CA-32, CA-35, CA-36, CA-37, CA-43 (M-30), CA-46 (M-30 (b)).
// Le nom est lu sur le lien download ; la date du jour vient de l'horloge injectée (`horloge.Date`, heure locale).
// Fonctionnalité non implémentée à l'écriture de ces tests : ils échouent tant que le code n'existe pas.

const test = require('node:test');
const assert = require('node:assert/strict');
const { visibles, cliquer, saisir } = require('./faux_dom');
const { allerA, cliquerExport, exporterExcel, exporterImage, filtrer, normaliserNom } = require('./exports_outils');
const { TABLE, ALPHA, PANNEAUX, GRAPHIQUES, P, projet, monterJeu } = require('./exports_jeu');
const { ligne } = require('./outils');

const TOUTES = ['departement', 'cdv', 'projet', 'obc', 'collaborateur', 'prestataire'];
const PUBLIQUES = ['departement', 'cdv', 'projet', 'obc'];

/** Nom de chaque fichier exporté de chaque vue (Télécharger et Exporter en Excel), panneaux ouverts. */
async function nomsExportes(page, vues) {
  const noms = [];
  for (const nom of vues) {
    const v = allerA(page.document, nom);
    if (nom === 'collaborateur') filtrer(v, 'collaborateur', ALPHA.id_collaborateur);
    for (const [, tuile] of PANNEAUX[nom] || []) cliquer(visibles(v, tuile)[0]);
    const boutons = visibles(v, '[data-exportable] [data-entete-export] button[data-export="telecharger"], [data-exportable] [data-entete-export] button[data-export="excel"]');
    assert.ok(boutons.length > 0, `${nom} : des boutons`);
    for (const b of boutons) {
      const type = b.getAttribute('data-export');
      const { nouveaux } = await cliquerExport(page, b);
      assert.equal(nouveaux.length, 1, `${nom} : un fichier par clic sur ${type}`);
      noms.push({ vue: nom, type, nom: nouveaux[0].nom });
    }
  }
  return noms;
}

function sansDoubleSeparateur(nom) {
  assert.ok(!nom.includes('__'), `« ${nom} » sans « __ »`);
  assert.ok(!nom.startsWith('_') && !nom.startsWith('-'), `« ${nom} » ne commence ni par « _ » ni par « - »`);
}

// SPEC-0010 CA-32
test('tout fichier exporté de la page nominative finit par _NOMINATIF.png ou _NOMINATIF.xlsx ; aucun fichier de la page publique ne contient NOMINATIF', async () => {
  const nominatifs = await nomsExportes(monterJeu(), TOUTES);
  assert.ok(nominatifs.some((n) => n.vue === 'prestataire') && nominatifs.some((n) => n.vue === 'collaborateur'));
  for (const { vue, type, nom } of nominatifs) {
    assert.ok(nom.endsWith(type === 'excel' ? '_NOMINATIF.xlsx' : '_NOMINATIF.png'), `${vue} ${type} : « ${nom} »`);
  }
  const publics = await nomsExportes(monterJeu({ version: 'public' }), PUBLIQUES);
  for (const { vue, type, nom } of publics) {
    assert.ok(!nom.includes('NOMINATIF'), `${vue} ${type} : « ${nom} »`);
    assert.ok(nom.endsWith(type === 'excel' ? '.xlsx' : '.png'), `${vue} ${type} : « ${nom} »`);
  }
});

// SPEC-0010 CA-35
test('horloge au 19 novembre 2026, page nominative, Vue OBC, période Septembre 2026 : detail-par-objet-de-cout_septembre-2026_2026-11-19_NOMINATIF.xlsx', async () => {
  const page = monterJeu();
  const v = allerA(page.document, 'obc');
  filtrer(v, 'periode', '2026-09');
  const { telechargement } = await exporterExcel(page, v, 'detail');
  assert.equal(telechargement.nom, 'detail-par-objet-de-cout_septembre-2026_2026-11-19_NOMINATIF.xlsx');

  // La date vient de l'horloge injectée, à l'heure locale du poste (00:30 locale).
  const autre = monterJeu({ jour: [2027, 1, 5, 0, 30] });
  const w = allerA(autre.document, 'obc');
  filtrer(w, 'periode', '2026-09');
  assert.equal((await exporterExcel(autre, w, 'detail')).telechargement.nom, 'detail-par-objet-de-cout_septembre-2026_2027-01-05_NOMINATIF.xlsx');
});

const LONG = 'Programme pluriannuel de modernisation des systèmes d’information et des référentiels de données partagées';

// SPEC-0010 CA-36
test('un filtre à sa valeur initiale et le terme de recherche ne figurent pas dans le nom ; <titre>_<filtres> est tronqué à 100 caractères', async () => {
  // Préconditions d'écran : la troncature porte sur un regroupement au libellé long, choisi dans le filtre CDV.
  const table = [
    ...TABLE,
    ligne({ parent: LONG, groupe_activite: 'PIN', regroupement_departement: 'PIN', ordre_regroupement: 20, ordre_parent: 25, ...projet('P26-401', 'Long', 'PRARCH', { ...ALPHA, annee_mois: '2026-09', pole: P, jh_interne: 1 }) }),
  ];
  const pageLongue = monterJeu({ table });
  const vLongue = allerA(pageLongue.document, 'projet');
  filtrer(vLongue, 'cdv', LONG);
  const complet = `details-des-projets_${normaliserNom(LONG)}`;
  assert.ok(complet.length > 100 && /[a-z]/.test(complet[99]) && /[a-z]/.test(complet[100]), 'précondition : coupure au milieu d’un mot');

  // Vue CDV : regroupements « CDV numérotées » est la valeur initiale.
  let page = monterJeu();
  let v = allerA(page.document, 'cdv');
  assert.equal(visibles(v, 'button[data-regroupements="cdv"][aria-pressed="true"]').length, 1, 'précondition : « CDV numérotées » à l’état initial');
  assert.equal(visibles(v, 'button[data-regroupements="tous"]').length, 1);
  assert.equal(visibles(allerA(page.document, 'projet'), 'input[data-recherche]').length, 1);
  v = allerA(page.document, 'cdv');
  assert.equal((await exporterExcel(page, v, 'detail')).telechargement.nom, 'detail-par-cdv_2026-11-19_NOMINATIF.xlsx');
  cliquer(visibles(v, 'button[data-regroupements="tous"]')[0]);
  assert.equal((await exporterExcel(page, v, 'detail')).telechargement.nom, 'detail-par-cdv_tous_2026-11-19_NOMINATIF.xlsx');
  cliquer(visibles(v, 'button[data-regroupements="cdv"]')[0]);
  filtrer(v, 'periode', '2026-09');
  filtrer(v, 'periode', '');
  assert.equal((await exporterExcel(page, v, 'detail')).telechargement.nom, 'detail-par-cdv_2026-11-19_NOMINATIF.xlsx');

  // Vue Projet : la recherche n'entre jamais dans le nom.
  v = allerA(page.document, 'projet');
  saisir(visibles(v, 'input[data-recherche]')[0], 'Refonte');
  assert.equal((await exporterExcel(page, v, 'detail')).telechargement.nom, 'details-des-projets_2026-11-19_NOMINATIF.xlsx');
  assert.equal((await exporterImage(page, v, 'consomme_mois')).telechargement.nom, 'consomme-projets-par-mois_2026-11-19_NOMINATIF.png');

  // Troncature.
  assert.equal((await exporterExcel(pageLongue, vLongue, 'detail')).telechargement.nom, `${complet.slice(0, 100)}_2026-11-19_NOMINATIF.xlsx`);
  for (const [id] of GRAPHIQUES.projet) {
    const { telechargement } = await exporterImage(pageLongue, vLongue, id);
    const m = /^(.*)_2026-11-19_NOMINATIF\.png$/.exec(telechargement.nom);
    assert.ok(m, `${id} : date, suffixe et extension entiers (« ${telechargement.nom} »)`);
    assert.ok(m[1].length <= 100, `${id} : <titre>_<filtres> de ${m[1].length} caractères`);
    assert.doesNotMatch(m[1], /[-_]$/, `${id} : partie tronquée sans « - » ni « _ » final`);
  }

  // Révision du 2026-11-23 : le centième caractère est un « - » ; il est retiré après la troncature.
  const LONG_TIRET = `${'x'.repeat(79)} suite du libellé`;
  const avecTiret = [
    ...TABLE,
    ligne({ parent: LONG_TIRET, groupe_activite: 'PIN', regroupement_departement: 'PIN', ordre_regroupement: 20, ordre_parent: 26, ...projet('P26-402', 'Tiret', 'PRARCH', { ...ALPHA, annee_mois: '2026-09', pole: P, jh_interne: 1 }) }),
  ];
  const pageTiret = monterJeu({ table: avecTiret });
  const vTiret = allerA(pageTiret.document, 'projet');
  filtrer(vTiret, 'cdv', LONG_TIRET);
  const completTiret = `details-des-projets_${normaliserNom(LONG_TIRET)}`;
  assert.equal(completTiret[99], '-', 'précondition : centième caractère « - »');
  const nomTiret = (await exporterExcel(pageTiret, vTiret, 'detail')).telechargement.nom;
  assert.equal(nomTiret, `${completTiret.slice(0, 99)}_2026-11-19_NOMINATIF.xlsx`);
});

// SPEC-0010 CA-37
test('un libellé de filtre avec accents, espaces, /, \\, : et " ne donne que a-z, 0-9 et - dans le nom', async () => {
  const pole = 'Équipe/Sud\\Est: "Alpha"';
  const page = monterJeu({ table: TABLE.map((l) => (l.pole === 'A.5.1.0' ? { ...l, pole } : l)) });
  const v = allerA(page.document, 'departement');
  filtrer(v, 'pole', pole);
  const excel = (await exporterExcel(page, v, 'detail')).telechargement.nom;
  assert.equal(excel, 'detail-par-regroupement-parent_equipe-sud-est-alpha_2026-11-19_NOMINATIF.xlsx');
  const image = (await exporterImage(page, v, 'evolution')).telechargement.nom;
  assert.equal(image, 'evolution-mensuelle_equipe-sud-est-alpha_2026-11-19_NOMINATIF.png');
  for (const nom of [excel, image]) assert.match(nom.split('_')[1], /^[a-z0-9-]+$/);
});

// SPEC-0010 CA-43
test('M-30 : un libellé de filtre fait de caractères non latins ou de symboles est omis avec son séparateur, seul ou entre deux filtres', async () => {
  const table = TABLE.map((l, i) => (l.pole === 'A.5.1.0' && i % 3 === 0 ? { ...l, pole: '東京' } : l.pole === 'A.5.1.0' && i % 3 === 1 ? { ...l, pole: '+++' } : l));
  const page = monterJeu({ table });
  const v = allerA(page.document, 'departement');
  const options = visibles(v, 'select[data-filtre="pole"]')[0].options.map((o) => o.value);
  assert.ok(options.includes('東京') && options.includes('+++'), 'précondition : pôles 東京 et +++ proposés');
  assert.equal(visibles(v, 'button[data-perimetre="cdv"]').length, 1);

  filtrer(v, 'pole', '東京');
  const seulExcel = (await exporterExcel(page, v, 'detail')).telechargement.nom;
  const seulImage = (await exporterImage(page, v, 'groupes')).telechargement.nom;
  assert.equal(seulExcel, 'detail-par-regroupement-parent_2026-11-19_NOMINATIF.xlsx');
  assert.equal(seulImage, 'repartition-par-groupe-d-activite_2026-11-19_NOMINATIF.png');

  filtrer(v, 'periode', '2026-09');
  filtrer(v, 'pole', '+++');
  cliquer(visibles(v, 'button[data-perimetre="cdv"]')[0]);
  const entre = (await exporterExcel(page, v, 'detail')).telechargement.nom;
  // Révision du 2026-11-24 : l'option s'intitule « CDV numérotées », libellé normalisé `cdv-numerotees`.
  assert.equal(entre, 'detail-par-regroupement-parent_septembre-2026_cdv-numerotees_2026-11-19_NOMINATIF.xlsx');
  for (const nom of [seulExcel, seulImage, entre]) sansDoubleSeparateur(nom);
});

// SPEC-0010 CA-46
test('M-30 (b) : Vue Collaborateur, collaborateur fictif choisi : tout fichier exporté porte son nom normalisé et finit par _NOMINATIF', async () => {
  const page = monterJeu();
  const noms = await nomsExportes(page, ['collaborateur']);
  assert.ok(noms.length >= 3 + 1 + 3, 'trois graphiques, le détail et trois panneaux');
  for (const { type, nom } of noms) {
    assert.ok(nom.includes(normaliserNom(ALPHA.nom)), `« ${nom} » porte « ${normaliserNom(ALPHA.nom)} »`);
    assert.ok(nom.endsWith(type === 'excel' ? '_NOMINATIF.xlsx' : '_NOMINATIF.png'), nom);
  }
  const v = allerA(page.document, 'collaborateur');
  assert.equal((await exporterExcel(page, v, 'detail')).telechargement.nom, 'detail-par-regroupement-parent_fictif-alpha_2026-11-19_NOMINATIF.xlsx');
  filtrer(v, 'periode', '2026-09');
  assert.equal((await exporterExcel(page, v, 'detail')).telechargement.nom, 'detail-par-regroupement-parent_fictif-alpha_septembre-2026_2026-11-19_NOMINATIF.xlsx');
  // Révision du 2026-11-23 : CA-46 est limité à la Vue Collaborateur ; la Vue Prestataire, sans prestataire choisi
  // (ECR-007), n'est pas concernée et son suffixe relève de CA-32.
});
