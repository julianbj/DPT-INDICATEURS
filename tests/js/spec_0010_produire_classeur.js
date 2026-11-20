'use strict';
// Produit, par le code JS de la page, le classeur exporté d'un jeu synthétique, pour sa relecture par openpyxl
// (tests/test_spec_0010_classeur.py, SPEC-0010 CA-27, CA-28, CA-29 ; ADR-0007 « Testabilité »).
// Page nominative, Vue Département, regroupement PIN déplié : six activités de 1 JH aux libellés hostiles.
// Usage : node tests/js/spec_0010_produire_classeur.js <fichier de sortie>. Ce n'est pas un fichier de tests.

const fs = require('node:fs');
const { visibles, cliquer } = require('./faux_dom');
const { monterPage, allerA, exporterExcel } = require('./exports_outils');
const { ALPHA, BETA, pin } = require('./exports_jeu');

const LIBELLES = ['=1+1', '+1', '-1', '@SOMME(A1)', '=HYPERLINK("http://exemple.invalid")', 'a<b>&"c\u0001d'];

async function principal(sortie) {
  if (!sortie) throw new Error('fichier de sortie attendu en argument');
  const table = LIBELLES.map((activite, i) => pin({ activite, ...(i % 2 ? ALPHA : BETA), annee_mois: '2026-09', jh_interne: 1 }));
  const page = monterPage({ table });
  const v = allerA(page.document, 'departement');
  const ligne = visibles(v, 'tr[data-niveau="1"][data-cle="PIN"]')[0];
  if (!ligne) throw new Error('ligne du regroupement PIN absente du tableau « Détail par regroupement (Parent) »');
  cliquer(ligne);
  const { octets } = await exporterExcel(page, v, 'detail');
  fs.writeFileSync(sortie, octets);
}

principal(process.argv[2]).catch((erreur) => {
  process.stderr.write(`${(erreur && erreur.stack) || erreur}\n`);
  process.exitCode = 1;
});
