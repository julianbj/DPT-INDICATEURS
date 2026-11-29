'use strict';
// Régression : textes des graphiques illisibles en thème sombre (SPEC-0003 section 10, ECR-001 « Thème »).
// Règle de contraste : un texte posé sur une part colorée prend la couleur au meilleur contraste ; un texte
// posé sur le fond de la page prend la couleur de texte du thème courant.
//
// Le thème est injecté par `document.defaultView` (getComputedStyle, matchMedia), comme dans un navigateur :
// voir tests/js/README.md, section « Thème ».

const test = require('node:test');
const assert = require('node:assert/strict');
const { FauxDocument, construireElement } = require('./faux_dom');
const { creerDoubleChart } = require('./double_chart');
const { affichage, moteur, creerHorloge, ligne, bloc } = require('./outils');

const SOMBRE = { color: 'rgb(236, 236, 234)', fontFamily: 'system-ui', '--neutre-bordure': '#3A3C42' };
const CLAIR = { color: 'rgb(28, 28, 30)', fontFamily: 'system-ui', '--neutre-bordure': '#D9D8D4' };

/** Fenêtre minimale : styles calculés du thème courant et requête média `prefers-color-scheme`. */
function creerFenetre(theme) {
  const fenetre = {
    theme,
    ecouteurs: [],
    getComputedStyle() {
      const t = fenetre.theme;
      return { color: t.color, fontFamily: t.fontFamily, getPropertyValue: (nom) => t[nom] || '' };
    },
    matchMedia(requete) {
      return {
        media: requete,
        get matches() {
          return fenetre.theme === SOMBRE;
        },
        addEventListener: (type, ecouteur) => type === 'change' && fenetre.ecouteurs.push(ecouteur),
        removeEventListener() {},
      };
    },
    basculer(nouveau) {
      fenetre.theme = nouveau;
      for (const e of fenetre.ecouteurs) e({ matches: nouveau === SOMBRE });
    },
  };
  return fenetre;
}

const TABLE = [
  ligne({ parent: 'PIN-1 Instance', groupe_activite: 'PIN', regroupement_departement: 'PIN', ordre_regroupement: 20, ordre_parent: 20, annee_mois: '2026-08', jh_interne: 6 }),
  ligne({ parent: 'Veille techno', groupe_activite: 'Veille', regroupement_departement: 'Veille', ordre_regroupement: 30, ordre_parent: 30, annee_mois: '2026-09', jh_interne: 3, jh_at: 1 }),
  ligne({ parent: 'RAF Exemple', groupe_activite: '', regroupement_departement: 'Non classé', ordre_regroupement: 99, ordre_parent: 99, annee_mois: '2026-09', jh_interne: 2 }),
];

function monter(theme) {
  const document = new FauxDocument();
  const fenetre = creerFenetre(theme);
  document.defaultView = fenetre;
  document.body.append(construireElement(document, 'main', { id: 'application' }));
  const script = construireElement(document, 'script', { type: 'application/json', id: 'donnees' });
  script.textContent = bloc(TABLE);
  document.body.append(script);
  const graphiques = creerDoubleChart();
  affichage().demarrer(document, { moteur: moteur(), Chart: graphiques.Chart, ChartDataLabels: graphiques.ChartDataLabels, horloge: creerHorloge() });
  return { fenetre, graphiques };
}

/** Entrées de légende du camembert telles que Chart.js les dessine (couleur du texte : `fontColor`). */
function legendeCamembert(graphiques) {
  const camembert = graphiques.graphique('groupes');
  return camembert.options.plugins.legend.labels.generateLabels(camembert);
}

test('en thème sombre, le texte de la légende du camembert prend la couleur de texte du thème', () => {
  const { graphiques } = monter(SOMBRE);
  const entrees = legendeCamembert(graphiques);
  assert.ok(entrees.length > 0);
  for (const entree of entrees) assert.equal(entree.fontColor, SOMBRE.color, entree.text);
});

test('en thème sombre, graduations, légendes, étiquettes de total et grilles suivent le thème', () => {
  const { graphiques } = monter(SOMBRE);
  const { defaults } = graphiques.Chart;
  // Couleur par défaut des textes Chart.js (graduations, légendes des barres) et de chartjs-plugin-datalabels
  // (total au sommet des piles de l'évolution, sans couleur propre).
  assert.equal(defaults.color, SOMBRE.color);
  assert.equal(graphiques.graphique('evolution').options.plugins.datalabels.color, undefined);
  // Lignes de grille et bordures d'axe : ton de bordure du thème, pas le gris sur fond clair de Chart.js.
  assert.equal(defaults.borderColor, SOMBRE['--neutre-bordure']);
});

test('les étiquettes posées sur les parts gardent la couleur choisie par contraste, quel que soit le thème', () => {
  const { contrasteTexte } = affichage();
  for (const theme of [SOMBRE, CLAIR]) {
    const { graphiques } = monter(theme);
    const camembert = graphiques.graphique('groupes');
    const couleur = camembert.options.plugins.datalabels.color;
    camembert.data.datasets[0].backgroundColor.forEach((fond, i) => {
      assert.equal(couleur({ dataIndex: i, chart: camembert }), contrasteTexte(fond) === 'blanc' ? '#FFFFFF' : '#1A1A1A');
    });
  }
});

test('un changement de thème pendant que la page est ouverte est repris par les graphiques', () => {
  const { fenetre, graphiques } = monter(CLAIR);
  assert.equal(legendeCamembert(graphiques)[0].fontColor, CLAIR.color);
  const avant = ['groupes', 'parents', 'evolution'].map((nom) => graphiques.graphique(nom).misesAJour);

  fenetre.basculer(SOMBRE);

  assert.equal(graphiques.Chart.defaults.color, SOMBRE.color);
  assert.equal(graphiques.Chart.defaults.borderColor, SOMBRE['--neutre-bordure']);
  for (const entree of legendeCamembert(graphiques)) assert.equal(entree.fontColor, SOMBRE.color);
  ['groupes', 'parents', 'evolution'].forEach((nom, i) => assert.ok(graphiques.graphique(nom).misesAJour > avant[i], `${nom} redessiné`));
});
