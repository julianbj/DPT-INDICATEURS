'use strict';
// Tests de robustesse de l'affichage, issus des revues de code de SPEC-0003 et SPEC-0004. Ils ne citent pas
// de critère d'acceptation. Faux DOM écrit à la main et double de Chart.js (ADR-0005).

const test = require('node:test');
const assert = require('node:assert/strict');
const { FauxDocument, construireElement, visibles, choisir, cliquer } = require('./faux_dom');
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

// Revue de code de la Vue CDV : dans les deux vues, une série masquée par la légende le reste sous son
// libellé quand l'ordre ou la liste des séries change (Chart.js garde la visibilité par rang : un autre
// mois serait masqué à sa place), y compris quand elle disparaît puis revient.
const cdv = (n, valeurs) =>
  ligne({ parent: `${n} - CDV ${n}`, cdv: n, groupe_activite: 'CDV', regroupement_departement: `${n} - CDV ${n}`, ordre_regroupement: n, ordre_parent: n, ...valeurs });
const TABLE_CDV = [
  cdv(3, { annee_mois: '2026-08', jh_interne: 2, jh_at: 1 }),
  cdv(3, { annee_mois: '2026-09', jh_interne: 1, jh_at: 1 }),
].map((l) => ({ ...l, libelle_activite: l.activite }));
const AOUT = 'Août 2026';
const SEPTEMBRE = 'Septembre 2026';

/** Libellés des séries du graphique `nom`, et ceux des séries masquées. */
function series(graphiques, nom) {
  const graphique = graphiques.graphique(nom);
  const libelles = graphique.data.datasets.map((d) => d.label);
  return { libelles, masquees: libelles.filter((_, i) => !graphique.isDatasetVisible(i)) };
}

function monterCdv() {
  const page = monter(TABLE_CDV);
  cliquer(visibles(page.document, 'nav [data-vue="cdv"]')[0]);
  return page;
}

test('Vue CDV : un mois masqué le reste sous son libellé quand la période change, même après avoir disparu', () => {
  const { document, graphiques } = monterCdv();
  assert.deepEqual(series(graphiques, 'evolution_cdv').libelles, [AOUT, SEPTEMBRE]);
  graphiques.cliquerLegende(graphiques.graphique('evolution_cdv'), 1);
  assert.deepEqual(series(graphiques, 'evolution_cdv').masquees, [SEPTEMBRE]);

  // Septembre passe du rang 1 au rang 0 : il reste masqué.
  choisir(liste(document, 'periode'), '2026-09');
  assert.deepEqual(series(graphiques, 'evolution_cdv'), { libelles: [SEPTEMBRE], masquees: [SEPTEMBRE] });

  // Août prend le rang 0 : il n'hérite pas du masquage de Septembre.
  choisir(liste(document, 'periode'), '2026-08');
  assert.deepEqual(series(graphiques, 'evolution_cdv'), { libelles: [AOUT], masquees: [] });

  // Septembre, absent, revient : toujours masqué ; Août reste visible.
  choisir(liste(document, 'periode'), '');
  assert.deepEqual(series(graphiques, 'evolution_cdv'), { libelles: [AOUT, SEPTEMBRE], masquees: [SEPTEMBRE] });
});

test('Vue CDV : un mois masqué qui disparaît ne masque pas le mois qui prend son rang', () => {
  const { document, graphiques } = monterCdv();
  graphiques.cliquerLegende(graphiques.graphique('evolution_cdv'), 0);
  assert.deepEqual(series(graphiques, 'evolution_cdv').masquees, [AOUT]);
  choisir(liste(document, 'periode'), '2026-09');
  assert.deepEqual(series(graphiques, 'evolution_cdv'), { libelles: [SEPTEMBRE], masquees: [] });
  choisir(liste(document, 'periode'), '');
  assert.deepEqual(series(graphiques, 'evolution_cdv'), { libelles: [AOUT, SEPTEMBRE], masquees: [AOUT] });
});

test('les Vues Département et CDV gardent de la même façon une série masquée après un changement de filtre', () => {
  /** Masque la série de rang 1 par la légende, choisit `2026-09`, puis revient à tous les mois. */
  function masquerPuisFiltrer(document, graphiques, nom) {
    graphiques.cliquerLegende(graphiques.graphique(nom), 1);
    const masquee = series(graphiques, nom).masquees;
    choisir(liste(document, 'periode'), '2026-09');
    const apresFiltre = series(graphiques, nom).masquees;
    choisir(liste(document, 'periode'), '');
    return { masquee, apresFiltre, apresRetour: series(graphiques, nom).masquees };
  }
  const departement = monter(TABLE_CDV);
  const vueCdv = monterCdv();
  // Vue Département : la série JH AT ; Vue CDV : le mois Septembre 2026, qui change de rang.
  assert.deepEqual(masquerPuisFiltrer(departement.document, departement.graphiques, 'parents'), { masquee: ['JH AT'], apresFiltre: ['JH AT'], apresRetour: ['JH AT'] });
  assert.deepEqual(masquerPuisFiltrer(vueCdv.document, vueCdv.graphiques, 'evolution_cdv'), { masquee: [SEPTEMBRE], apresFiltre: [SEPTEMBRE], apresRetour: [SEPTEMBRE] });
});
