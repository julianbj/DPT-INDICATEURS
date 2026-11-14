'use strict';
// Tests de robustesse de l'affichage, issus des revues de code de SPEC-0003 et SPEC-0004. Ils ne citent pas
// de critère d'acceptation. Faux DOM écrit à la main et double de Chart.js (ADR-0005).

const test = require('node:test');
const assert = require('node:assert/strict');
const { FauxDocument, construireElement, visibles, choisir } = require('./faux_dom');
const { creerDoubleChart } = require('./double_chart');
const { affichage, moteur, creerHorloge, ligne, bloc } = require('./outils');

const pin = (valeurs) => ligne({ parent: 'PIN-1 Instance', groupe_activite: 'PIN', regroupement_departement: 'PIN', ordre_regroupement: 20, ordre_parent: 20, ...valeurs });
const veille = (valeurs) => ligne({ parent: 'VRD Veille', groupe_activite: 'Veille', regroupement_departement: 'Veille', ordre_regroupement: 45, ordre_parent: 45, ...valeurs });

/** PIN saisi en 2026-08 seulement, Veille en 2026-08 et en 2026-09 ; PIN dans le pôle P seulement. */
const TABLE = [
  pin({ annee_mois: '2026-08', pole: 'P.1.0.0', jh_interne: 3 }),
  veille({ annee_mois: '2026-08', pole: 'Q.1.0.0', jh_interne: 2 }),
  veille({ annee_mois: '2026-09', pole: 'Q.1.0.0', jh_interne: 1 }),
];

function monter(table = TABLE) {
  const document = new FauxDocument();
  document.body.append(construireElement(document, 'main', { id: 'application' }));
  const script = construireElement(document, 'script', { type: 'application/json', id: 'donnees' });
  script.textContent = bloc(table);
  document.body.append(script);
  const graphiques = creerDoubleChart();
  affichage().demarrer(document, { moteur: moteur(), Chart: graphiques.Chart, ChartDataLabels: graphiques.ChartDataLabels, horloge: creerHorloge() });
  return { document, graphiques };
}

function liste(document, nom) {
  const [select] = visibles(document, `select[data-filtre="${nom}"]`);
  assert.ok(select, `filtre ${nom}`);
  return select;
}

/** Libellés des parts masquées du camembert. */
function partsMasquees(graphiques) {
  const camembert = graphiques.graphique('groupes');
  return camembert.data.labels.filter((_, i) => !camembert.getDataVisibility(i));
}

// Le rappel par défaut de la légende de Chart.js bascule la part de rang `index` de l'entrée cliquée : cet
// index doit être le rang de la part (revue de code, règle ECR-002 RN-8).
test('chaque entrée de légende du camembert porte le rang de sa part', () => {
  const { graphiques } = monter();
  const camembert = graphiques.graphique('groupes');
  const generer = camembert.options.plugins.legend.labels.generateLabels;
  const entrees = generer(camembert);
  assert.equal(entrees.length, camembert.data.labels.length);
  entrees.forEach((entree, i) => assert.equal(entree.index, i));
});

// Revue de code : Chart.js garde la visibilité des parts par rang ; quand les libellés changent, une part
// masquée ne doit pas passer à un autre groupe.
test('une part masquée ne masque pas un autre groupe quand les libellés du camembert changent', () => {
  const { document, graphiques } = monter();
  assert.deepEqual(graphiques.graphique('groupes').data.labels, ['PIN', 'Veille']);
  graphiques.cliquerLegende(graphiques.graphique('groupes'), 0);
  assert.deepEqual(partsMasquees(graphiques), ['PIN']);

  choisir(liste(document, 'periode'), '2026-09');
  assert.deepEqual(graphiques.graphique('groupes').data.labels, ['Veille']);
  assert.deepEqual(partsMasquees(graphiques), [], 'Veille, au rang 0, reste visible');
});

test('une part masquée le reste, sous son nom, quand elle change de rang', () => {
  const { document, graphiques } = monter();
  graphiques.cliquerLegende(graphiques.graphique('groupes'), 1);
  assert.deepEqual(partsMasquees(graphiques), ['Veille']);

  choisir(liste(document, 'pole'), 'Q.1.0.0');
  assert.deepEqual(graphiques.graphique('groupes').data.labels, ['Veille']);
  assert.deepEqual(partsMasquees(graphiques), ['Veille']);
});
