'use strict';
// Vérification de l'outillage des tests de SPEC-0010 (exports_outils.js) : lecteur zip STORE et CRC32, lecture de
// feuille, canvas et contexte 2D doubles, double de Chart.js qui dessine. Ces tests ne citent aucun critère : ils
// garantissent que les doubles se comportent comme les API qu'ils remplacent, pour qu'un échec des tests
// d'acceptation désigne le code de la page et non l'outillage.

const test = require('node:test');
const assert = require('node:assert/strict');
const { FauxDocument } = require('./faux_dom');
const { crc32, lireZip, lireClasseur, creerEnvironnement, equiperDocument, creerDoubleChartDessinant, attendre, SOMBRE, normaliserCouleur } = require('./exports_outils');

/** Archive zip STORE minimale (en-têtes locaux, répertoire central, fin), écrite ici indépendamment de la page. */
function zipStore(parties) {
  const encodeur = new TextEncoder();
  const morceaux = [];
  const central = [];
  let decalage = 0;
  for (const [nom, texte] of parties) {
    const n = encodeur.encode(nom);
    const d = encodeur.encode(texte);
    const crc = crc32(d);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, d.length, true);
    local.setUint32(22, d.length, true);
    local.setUint16(26, n.length, true);
    morceaux.push(new Uint8Array(local.buffer), n, d);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, d.length, true);
    c.setUint32(24, d.length, true);
    c.setUint16(28, n.length, true);
    c.setUint32(42, decalage, true);
    central.push(new Uint8Array(c.buffer), n);
    decalage += 30 + n.length + d.length;
  }
  const tailleCentral = central.reduce((s, m) => s + m.length, 0);
  const fin = new DataView(new ArrayBuffer(22));
  fin.setUint32(0, 0x06054b50, true);
  fin.setUint16(8, parties.length, true);
  fin.setUint16(10, parties.length, true);
  fin.setUint32(12, tailleCentral, true);
  fin.setUint32(16, decalage, true);
  const tout = [...morceaux, ...central, new Uint8Array(fin.buffer)];
  const octets = new Uint8Array(tout.reduce((s, m) => s + m.length, 0));
  let p = 0;
  for (const m of tout) {
    octets.set(m, p);
    p += m.length;
  }
  return octets;
}

test('outillage : CRC32 de référence et lecture d’une archive STORE et d’une feuille inlineStr', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  const feuille =
    '<?xml version="1.0" encoding="UTF-8"?><worksheet><sheetData>' +
    '<row r="1"><c r="A1" t="inlineStr"><is><t>Détail &amp; &lt;x&gt; &quot;q&quot;</t></is></c></row>' +
    '<row r="3"><c r="A3" t="inlineStr"><is><t xml:space="preserve"> a </t></is></c><c r="C3"><v>1234.5</v></c><c r="D3"/></row>' +
    '</sheetData></worksheet>';
  const octets = zipStore([
    ['[Content_Types].xml', '<Types/>'],
    ['xl/workbook.xml', '<workbook><sheets><sheet name="Détail par regroupement (Parent" sheetId="1"/></sheets></workbook>'],
    ['xl/worksheets/sheet1.xml', feuille],
  ]);
  const classeur = lireClasseur(octets);
  assert.deepEqual(
    classeur.entrees.map((e) => [e.nom, e.methode, e.crc === e.crcCalcule, e.crcLocal === e.crcCalcule]),
    [
      ['[Content_Types].xml', 0, true, true],
      ['xl/workbook.xml', 0, true, true],
      ['xl/worksheets/sheet1.xml', 0, true, true],
    ],
  );
  assert.equal(classeur.nomFeuille, 'Détail par regroupement (Parent');
  assert.deepEqual(classeur.valeurs, [['Détail & <x> "q"'], [], [' a ', null, 1234.5, null]]);
  assert.equal(classeur.lignes[2][2].type, 'nombre');
  assert.equal(classeur.lignes[0][0].t, 'inlineStr');
  // Un CRC faux est détecté.
  octets[30 + '[Content_Types].xml'.length] ^= 0xff;
  assert.notEqual(lireZip(octets)[0].crc, lireZip(octets)[0].crcCalcule);
});

function documentEquipe() {
  const document = new FauxDocument();
  const env = creerEnvironnement({ theme: SOMBRE });
  equiperDocument(document, env);
  return { document, env };
}

test('outillage : canvas double — fond blanc par extension beforeDraw ou destination-over, ratio 2, texte et toBlob', async () => {
  const { document, env } = documentEquipe();
  const graphiques = creerDoubleChartDessinant(env);
  const fond = { id: 'fond', beforeDraw: (chart) => Object.assign(chart.ctx, { fillStyle: '#FFFFFF' }).fillRect(0, 0, chart.width, chart.height) };
  const mention = { id: 'mention', afterDraw: (chart) => Object.assign(chart.ctx, { fillStyle: '#1A1A1A' }).fillText('NOMINATIF — usage interne', 10, 10) };

  const canvas = document.createElement('canvas');
  canvas.width = 400;
  canvas.height = 300;
  const chart = new graphiques.Chart(canvas, { type: 'bar', data: { labels: ['a'], datasets: [{ label: 'JH interne', data: [1] }, { label: 'JH AT', data: [2], hidden: true }] }, options: { responsive: false, devicePixelRatio: 2, color: '#1A1A1A', borderColor: '#DEDDD6' }, plugins: [fond, mention] });
  let blob = null;
  canvas.toBlob((b) => (blob = b), 'image/png');
  await attendre();
  const png = JSON.parse(await blob.text());
  assert.equal(blob.type, 'image/png');
  assert.deepEqual([png.largeur, png.hauteur], [800, 600]);
  for (const coin of png.coins) assert.deepEqual(coin, [255, 255, 255, 255]);
  assert.deepEqual(png.textes, [{ texte: 'NOMINATIF — usage interne', couleur: '#1a1a1a', mode: 'fill' }]);
  assert.deepEqual(png.graphiques.at(-1).series, ['JH interne']);
  assert.deepEqual(png.graphiques.at(-1).couleurs, { textes: ['#1a1a1a', '#1a1a1a', '#1a1a1a'], grilles: ['#deddd6', '#deddd6'] });
  chart.destroy();

  // Fond posé avant la construction : effacé par le rendu, comme avec Chart.js.
  const avant = document.createElement('canvas');
  const ctx = avant.getContext('2d');
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, 300, 150);
  new graphiques.Chart(avant, { type: 'pie', data: { labels: ['x', 'y'], datasets: [{ data: [1, 2] }] }, options: { responsive: false, devicePixelRatio: 1 } });
  assert.deepEqual(avant._instantane().coins[0], [0, 0, 0, 0]);
  // Fond posé après, sous le dessin (destination-over), puis recopie sur un second canvas.
  ctx.save();
  ctx.globalCompositeOperation = 'destination-over';
  ctx.fillStyle = 'rgb(255, 255, 255)';
  ctx.fillRect(0, 0, avant.width, avant.height);
  ctx.restore();
  assert.deepEqual(avant._instantane().coins[3], [255, 255, 255, 255]);
  const copie = document.createElement('canvas');
  copie.width = 600;
  copie.height = 300;
  copie.getContext('2d').drawImage(avant, 0, 0, 600, 300);
  assert.deepEqual(copie._instantane().coins, [[255, 255, 255, 255], [255, 255, 255, 255], [255, 255, 255, 255], [255, 255, 255, 255]]);
  assert.deepEqual(copie._instantane().graphiques.at(-1).parts, ['x', 'y']);

  env.toBlobNull = true;
  let rendu = 'non appelé';
  copie.toBlob((b) => (rendu = b));
  await attendre();
  assert.equal(rendu, null);
});

test('outillage : couleurs effectives relevées par le double de Chart.js (défauts, échelles, légende générée)', () => {
  const { document, env } = documentEquipe();
  const graphiques = creerDoubleChartDessinant(env);
  graphiques.Chart.defaults.color = SOMBRE.color;
  graphiques.Chart.defaults.borderColor = SOMBRE['--neutre-bordure'];
  const canvas = document.createElement('canvas');
  new graphiques.Chart(canvas, {
    type: 'bar',
    data: { labels: [], datasets: [] },
    options: { scales: { x: { ticks: { color: '#111111' } }, y: { grid: { color: () => '#222222' } } }, plugins: { legend: { labels: { generateLabels: () => [{ text: 'a', fontColor: '#333333' }, { text: 'b' }] } } } },
  });
  const description = canvas._graphiques.at(-1);
  assert.deepEqual(description.couleurs.textes, ['#111111', normaliserCouleur(SOMBRE.color), '#333333', normaliserCouleur(SOMBRE.color)]);
  assert.deepEqual(description.couleurs.grilles, [normaliserCouleur(SOMBRE['--neutre-bordure']), '#222222']);
});
