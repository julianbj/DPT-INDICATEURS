'use strict';
// SPEC-0010, section 6 « Classeur .xlsx minimal » (SRV-014) : CA-26, CA-28 et CA-29 (côté JS ; la relecture par
// openpyxl est dans tests/test_spec_0010_classeur.py), CA-30, CA-31 ; lignes d'en-tête et page publique : CA-33,
// CA-34, CA-41. L'archive téléchargée est relue par un lecteur zip STORE écrit à la main (exports_outils.js).
// Fonctionnalité non implémentée à l'écriture de ces tests : ils échouent tant que le code n'existe pas.

const test = require('node:test');
const assert = require('node:assert/strict');
const { visibles, texte, cliquer, saisir } = require('./faux_dom');
const { META } = require('./outils');
const { MENTION_NOMINATIF, monterPage, allerA, exporterExcel, tableExportee, texteEcran, parCle, filtrer, norm } = require('./exports_outils');
const { TABLE, PERSONNES, ALPHA, BETA, D, pin, veille, budgete, monterJeu } = require('./exports_jeu');

const PARTIES = ['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/worksheets/sheet1.xml'];
const FORMULES = ['=1+1', '+1', '-1', '@SOMME(A1)', '=HYPERLINK("http://exemple.invalid")'];
const SPECIAL = 'a<b>&"c\u0001d';

function cliquerLigne(racine, niveau, cle) {
  const lignes = parCle(racine, `[data-niveau="${niveau}"]`, cle);
  assert.equal(lignes.length, 1, `ligne ${niveau} ${cle}`);
  cliquer(lignes[0]);
}

/** Département nominatif : regroupement PIN dont les activités portent des libellés hostiles, déplié. */
async function exportHostile() {
  const table = [...FORMULES, SPECIAL].map((activite, i) => pin({ activite, ...(i % 2 ? ALPHA : BETA), annee_mois: '2026-09', jh_interne: 1 }));
  const page = monterPage({ table });
  const v = allerA(page.document, 'departement');
  cliquerLigne(v, 1, 'PIN');
  return exporterExcel(page, v, 'detail');
}

function textes(classeur) {
  return classeur.valeurs.flat().filter((x) => typeof x === 'string');
}

// SPEC-0010 CA-26
test('le fichier est une archive zip STORE, CRC32 exact, avec exactement les cinq parties et sans docProps', async () => {
  const page = monterJeu();
  const v = allerA(page.document, 'departement');
  const { classeur, octets } = await exporterExcel(page, v, 'detail');
  assert.deepEqual([octets[0], octets[1], octets[2], octets[3]], [0x50, 0x4b, 0x03, 0x04], 'signature zip');
  assert.deepEqual(classeur.entrees.map((e) => e.nom).sort(), [...PARTIES].sort());
  assert.ok(!classeur.entrees.some((e) => e.nom.startsWith('docProps')));
  for (const e of classeur.entrees) {
    assert.equal(e.methode, 0, `${e.nom} : STORE (répertoire central)`);
    assert.equal(e.methodeLocale, 0, `${e.nom} : STORE (en-tête local)`);
    assert.equal(e.nomLocal, e.nom, `${e.nom} : même nom dans l’en-tête local`);
    assert.equal(e.crc, e.crcCalcule, `${e.nom} : CRC32 du répertoire central`);
    if (e.drapeauxLocaux & 0x8) assert.equal(e.crcDescripteur, e.crcCalcule, `${e.nom} : CRC32 du descripteur`);
    else assert.equal(e.crcLocal, e.crcCalcule, `${e.nom} : CRC32 de l’en-tête local`);
    assert.equal(e.tailleCompressee, e.tailleDecompressee, `${e.nom} : non compressé`);
    assert.equal(e.donnees.length, e.tailleDecompressee, e.nom);
  }
  // Contenus en UTF-8 (lecture stricte) : les accents de la ligne de contexte sont relus tels quels.
  assert.ok(norm(classeur.valeurs[1][0]).startsWith('Détail par regroupement (Parent) — '));
});

// SPEC-0010 CA-28
test('M-22 : des libellés =1+1, +1, -1, @SOMME(A1), =HYPERLINK(…) restent des chaînes inlineStr ; la feuille ne contient aucun élément <f>', async () => {
  const { classeur } = await exportHostile();
  const lus = textes(classeur);
  for (const libelle of FORMULES) assert.ok(lus.includes(libelle), `« ${libelle} » relu comme texte égal`);
  assert.doesNotMatch(classeur.xmlFeuille, /<f[\s>/]/, 'aucune formule');
  assert.ok(!('xl/sharedStrings.xml' in classeur.parties), 'aucune chaîne partagée');
  for (const ligne of classeur.lignes) {
    for (const c of ligne) {
      assert.notEqual(c.type, 'autre', `cellule de type ${c.t} : seules inlineStr et nombre sont admises`);
      if (c.type === 'texte') assert.equal(c.t, 'inlineStr');
      assert.equal(c.formule, false);
    }
  }
  const cellulesAvecTexte = [...classeur.xmlFeuille.matchAll(/<c\b([^>]*)>\s*<is>/g)];
  assert.ok(cellulesAvecTexte.length > 0);
  for (const [, attributs] of cellulesAvecTexte) assert.match(attributs, /\bt="inlineStr"/);
});

// SPEC-0010 CA-29
test('un libellé contenant <, >, &, " et U+0001 est relu égal au libellé privé de U+0001 ; le XML est échappé', async () => {
  const { classeur } = await exportHostile();
  assert.ok(textes(classeur).includes('a<b>&"cd'));
  assert.ok(!classeur.xmlFeuille.includes('\u0001'), 'U+0001 retiré');
  assert.ok(!classeur.xmlFeuille.includes('a<b>'), '< et > échappés');
  assert.doesNotMatch(classeur.xmlFeuille, /&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/, '& échappé');
});

function colonne(entetes, libelle) {
  const i = entetes.indexOf(libelle);
  assert.ok(i >= 0, `colonne « ${libelle} » exportée`);
  return i;
}

function ligneDe(lignes, valeur) {
  const l = lignes.find((x) => x.includes(valeur));
  assert.ok(l, `ligne « ${valeur} » exportée`);
  return l;
}

// SPEC-0010 CA-30
test('JH, nombres, parts et écarts sont numériques ; « – » donne une cellule vide ; « — » reste le texte « — » ; les badges de Statut sont séparés par « , »', async () => {
  // Préconditions d'écran d'abord (elles ne dépendent pas de l'export), puis les exports.
  // JH « 1 234,5 », part « 25 % », mois sans JH « – » (Vue Département, premier niveau).
  const departement = monterPage({
    table: [pin({ activite: 'Instance', ...ALPHA, annee_mois: '2026-09', jh_interne: 1234.5 }), veille({ activite: 'Veille IA', ...BETA, annee_mois: '2026-08', jh_interne: 3703.5 })],
  });
  const vDep = allerA(departement.document, 'departement');
  const ecranPin = texteEcran(visibles(vDep, 'tr[data-niveau="1"][data-cle="PIN"]')[0]);
  assert.ok(ecranPin.includes('1 234,5') && ecranPin.includes('25 %') && ecranPin.includes('–'), 'précondition : « 1 234,5 », « 25 % » et « – » à l’écran');

  // « — » : Effectif des activités en page publique.
  const publique = monterJeu({ version: 'public' });
  const vPub = allerA(publique.document, 'departement');
  cliquerLigne(vPub, 1, 'PIN');
  assert.ok(visibles(vPub, 'tr[data-niveau="2"]').every((tr) => texteEcran(tr).includes('—')), 'précondition : Effectif « — » à l’écran');

  // Écart signé « +12,0 » et « — » d'un poste non budgété (Vue OBC).
  const base = { annee_reference: 2026, mois_ecoules: 9, mois_restants: 3 };
  const obc = monterPage({
    table: [
      pin({ activite: 'Urbanisme', poste_obc: 'ARCURB', objet_cout: 'ARCURB', ...ALPHA, annee_mois: '2026-09', jh_interne: 102 }),
      pin({ activite: 'Sécurité', poste_obc: 'OPESEC', objet_cout: 'OPESEC', ...BETA, annee_mois: '2026-09', jh_interne: 5 }),
    ],
    indicateurs: { dernier_mois: '2026-09', lignes_projet: [], planif_sans_saisie: { nombre: 0, lignes: [] }, base_projection_obc: base },
    postes_obc: [budgete('ARCURB', 100, 20), { poste_obc: 'OPESEC', libelle: 'OPESEC', budgete: false, hors_socle: false, budget_interne: null, budget_at: null, budget_total: null }],
  });
  const vObc = allerA(obc.document, 'obc');
  assert.ok(texteEcran(visibles(vObc, 'tr[data-poste="ARCURB"]')[0]).includes('+12,0'), 'précondition : écart « +12,0 » à l’écran');
  assert.ok(texteEcran(visibles(vObc, 'tr[data-poste="OPESEC"]')[0]).includes('—'), 'précondition : « — » à l’écran');

  // Statut à deux badges (Vue Projet).
  const projet = monterJeu();
  const vProj = allerA(projet.document, 'projet');
  cliquerLigne(vProj, 1, D);
  const ancien = texteEcran(visibles(vProj, 'tr[data-niveau="2"][data-cle="P26-300"]')[0]);
  assert.ok(ancien.includes('Hors Socle') && ancien.includes('Inactif > 3 mois'), 'précondition : deux badges à l’écran');

  let { classeur } = await exporterExcel(departement, vDep, 'detail');
  let { entetes, lignes } = tableExportee(classeur, 'nominatif');
  const l = lignes.find((x) => x[0] === 'Regroupement' && x.includes('PIN'));
  assert.ok(l, 'ligne du regroupement PIN exportée');
  assert.equal(l[colonne(entetes, 'Total JH')], 1234.5);
  assert.equal(l[colonne(entetes, 'JH interne')], 1234.5);
  assert.equal(l[colonne(entetes, 'Part')], 25);
  assert.equal(l[colonne(entetes, 'Septembre 2026')], 1234.5);
  assert.equal(l[colonne(entetes, 'Août 2026')], null, '« – » : cellule vide');
  assert.equal(typeof l[colonne(entetes, 'Projets distincts')], 'number', 'nombre entier : cellule numérique');

  ({ classeur } = await exporterExcel(publique, vPub, 'detail'));
  ({ entetes, lignes } = tableExportee(classeur, 'public'));
  const activites = lignes.filter((x) => x[0] === 'Activité');
  assert.ok(activites.length > 0);
  for (const a of activites) assert.equal(a[colonne(entetes, 'Effectif')], '—');

  ({ classeur } = await exporterExcel(obc, vObc, 'detail'));
  ({ entetes, lignes } = tableExportee(classeur, 'nominatif'));
  assert.equal(ligneDe(lignes, 'ARCURB')[colonne(entetes, 'Écart')], 12);
  assert.equal(ligneDe(lignes, 'OPESEC')[colonne(entetes, 'Budget interne')], '—');

  ({ classeur } = await exporterExcel(projet, vProj, 'detail'));
  ({ entetes, lignes } = tableExportee(classeur, 'nominatif'));
  assert.equal(ligneDe(lignes, 'P26-300')[colonne(entetes, 'Statut')], 'Hors Socle, Inactif > 3 mois');
});

// SPEC-0010 CA-31
test('le nom de la feuille est le titre tronqué à 31 caractères, sans \\ / ? * [ ] :', async () => {
  // Titre d'un panneau de la Vue Collaborateur : libellé de catégorie fictif avec les caractères interdits.
  const libelle = 'Autres: [activités] / hors\\projet?*';
  const table = TABLE.map((l) => (l.categorie === 'Autres activités' ? { ...l, categorie: libelle, rang_categorie: 3 } : l));
  const collaborateur = monterJeu({ table });
  const vCol = allerA(collaborateur.document, 'collaborateur');
  filtrer(vCol, 'collaborateur', ALPHA.id_collaborateur);
  cliquer(visibles(vCol, '[data-categorie="3"]')[0]);
  const titres = visibles(vCol, '[data-panneau="3"] h2, [data-panneau="3"] h3, [data-panneau="3"] h4');
  assert.equal(titres.length, 1, 'précondition : un titre de panneau');
  const titre = norm(texte(titres[0]));
  assert.ok(titre.includes(norm(libelle)), 'précondition : le titre du panneau porte le libellé de la catégorie');

  const page = monterJeu();
  const v = allerA(page.document, 'departement');
  let { classeur } = await exporterExcel(page, v, 'detail');
  assert.equal(classeur.nomFeuille, 'Détail par regroupement (Parent)'.slice(0, 31));

  ({ classeur } = await exporterExcel(collaborateur, vCol, 'panneau-3'));
  // Révision du 2026-11-23 : caractères interdits retirés, PUIS troncature à 31, puis apostrophes de bord retirées.
  const regle = (t) => t.replace(/[\\/?*[\]:]/g, '').slice(0, 31).replace(/^'+|'+$/g, '') || 'Feuille1';
  assert.notEqual(regle(titre), titre.slice(0, 31).replace(/[\\/?*[\]:]/g, ''), 'précondition : l’ordre des opérations change le résultat');
  assert.equal(classeur.nomFeuille, regle(titre));
  assert.doesNotMatch(classeur.nomFeuille, /[\\/?*[\]:]/);
  assert.ok(classeur.nomFeuille.length <= 31);

  // Exemple de la spec : un titre de 31 caractères qui contient « / » donne un nom de 30 caractères, sans « / ».
  const libelle31 = 'Autres activités/hors projet ab';
  assert.equal(libelle31.length, 31);
  const table31 = TABLE.map((l) => (l.categorie === 'Autres activités' ? { ...l, categorie: libelle31, rang_categorie: 3 } : l));
  const page31 = monterJeu({ table: table31 });
  const v31 = allerA(page31.document, 'collaborateur');
  filtrer(v31, 'collaborateur', ALPHA.id_collaborateur);
  cliquer(visibles(v31, '[data-categorie="3"]')[0]);
  const titre31 = norm(texte(visibles(v31, '[data-panneau="3"] h2, [data-panneau="3"] h3, [data-panneau="3"] h4')[0]));
  ({ classeur } = await exporterExcel(page31, v31, 'panneau-3'));
  assert.equal(classeur.nomFeuille, regle(titre31));
  if (titre31 === libelle31) assert.equal(classeur.nomFeuille.length, 30);
});

// SPEC-0010 CA-33
test('Excel nominatif : mention en A1, ligne de contexte en A2, en-têtes en ligne 3 ; Excel public : contexte en A1, en-têtes en ligne 2, sans « NOMINATIF »', async () => {
  let page = monterJeu();
  let v = allerA(page.document, 'departement');
  let { classeur } = await exporterExcel(page, v, 'detail');
  assert.deepEqual(classeur.valeurs[0].filter((x) => x !== null), [MENTION_NOMINATIF]);
  assert.equal(classeur.valeurs[0][0], MENTION_NOMINATIF);
  assert.ok(norm(classeur.valeurs[1][0]).startsWith('Détail par regroupement (Parent) — '));
  assert.deepEqual(classeur.valeurs[1].slice(1).filter((x) => x !== null), []);
  assert.equal(classeur.valeurs[2][0], 'Niveau');

  page = monterJeu({ version: 'public' });
  v = allerA(page.document, 'departement');
  ({ classeur } = await exporterExcel(page, v, 'detail'));
  assert.ok(norm(classeur.valeurs[0][0]).startsWith('Détail par regroupement (Parent) — '));
  assert.deepEqual(classeur.valeurs[0].slice(1).filter((x) => x !== null), []);
  assert.equal(classeur.valeurs[1][0], 'Niveau');
  for (const [nom, contenu] of Object.entries(classeur.parties)) assert.ok(!contenu.includes('NOMINATIF'), `${nom} sans « NOMINATIF »`);
});

// SPEC-0010 CA-34
test('page publique, Vue Département toute dépliée : aucune ligne « Collaborateur », aucun nom ni identifiant de la table nominative', async () => {
  const page = monterJeu({ version: 'public' });
  const v = allerA(page.document, 'departement');
  for (const cle of visibles(v, 'tr[data-niveau="1"]').map((tr) => tr.getAttribute('data-cle'))) cliquerLigne(v, 1, cle);
  assert.ok(visibles(v, 'tr[data-niveau="2"]').length > 0, 'précondition : activités dépliées');
  const { classeur } = await exporterExcel(page, v, 'detail');
  const { lignes } = tableExportee(classeur, 'public');
  assert.ok(!lignes.some((l) => l[0] === 'Collaborateur'));
  const contenu = Object.values(classeur.parties).join('\n');
  for (const p of PERSONNES) {
    assert.ok(!contenu.includes(p.nom), `nom ${p.nom} absent`);
    assert.ok(!contenu.includes(p.id_collaborateur), `identifiant ${p.id_collaborateur} absent`);
    for (const mot of p.nom.split(/[ ,]+/).filter((m) => m.length > 3 && m !== 'Fictif' && m !== 'Prestataire')) assert.ok(!contenu.includes(mot), `« ${mot} » absent`);
  }
});

// SPEC-0010 CA-41
test('M-19 : ligne de contexte « <titre> — <filtres> — données de … à … — page générée le … », « aucun filtre » sans filtre actif, sans terme de recherche', async () => {
  const meta = { ...META, date_generation: '18/11/2026 à 09:30', periode: { premier: '2026-01', dernier: '2026-09' }, mois_non_publies: [] };
  const page = monterJeu({ version: 'public', meta });
  const v = allerA(page.document, 'obc');
  filtrer(v, 'periode', '2026-09');
  let { classeur } = await exporterExcel(page, v, 'detail');
  assert.equal(norm(classeur.valeurs[0][0]), 'Détail par objet de coût — Période : Septembre 2026 — données de Janvier 2026 à Septembre 2026 — page générée le 18/11/2026 à 09:30');

  filtrer(v, 'periode', '');
  ({ classeur } = await exporterExcel(page, v, 'detail'));
  assert.equal(norm(classeur.valeurs[0][0]), 'Détail par objet de coût — aucun filtre — données de Janvier 2026 à Septembre 2026 — page générée le 18/11/2026 à 09:30');

  const projet = allerA(page.document, 'projet');
  saisir(visibles(projet, 'input[data-recherche]')[0], 'Refonte');
  ({ classeur } = await exporterExcel(page, projet, 'detail'));
  assert.equal(norm(classeur.valeurs[0][0]), 'Détails des projets — aucun filtre — données de Janvier 2026 à Septembre 2026 — page générée le 18/11/2026 à 09:30');
});
