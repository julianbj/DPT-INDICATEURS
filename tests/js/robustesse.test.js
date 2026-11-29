'use strict';
// Tests de robustesse de l'affichage, issus des revues de code de SPEC-0003 et SPEC-0004. Ils ne citent pas
// de critère d'acceptation. Faux DOM écrit à la main et double de Chart.js (ADR-0005).

const test = require('node:test');
const assert = require('node:assert/strict');
const { FauxDocument, construireElement, visibles, choisir, cliquer } = require('./faux_dom');
const { creerDoubleChart } = require('./double_chart');
const { affichage, moteur, creerHorloge, ligne, bloc, donnees } = require('./outils');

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

// --- Vue Projet : conservation des dépliages (SPEC-0006 section 7, ECR-004 RN-2) ----------------------

// Revue de code : « les dépliages qui existent encore sont conservés » ; un projet qui disparaît de la
// sélection (changement de pôle) perd donc son dépliage (`modele.existants`), et revient replié quand il
// réapparaît. Le bloc, toujours présent, reste déplié.
test('Vue Projet : un projet déplié qui disparaît après un changement de pôle revient replié', () => {
  const D = '3 - Data';
  const projetD = (code, libelle, pole) =>
    ligne({
      parent: D, cdv: 3, groupe_activite: 'CDV', regroupement_departement: D, ordre_regroupement: 3, ordre_parent: 3,
      annee_mois: '2026-09', pole, jh_interne: 1, categorie: 'Projets', est_projet: true,
      activite: `${code} - ${libelle}`, libelle_activite: libelle, libelle_projet: libelle, code_projet: code, cle_projet: code,
      objet_cout: code, classification: 'Hors Socle', poste_obc: 'Hors Socle',
    });
  const table = [projetD('P26-104', 'Refonte', 'P.1.0.0'), projetD('P26-105', 'Cadrage', 'Q.1.0.0')];
  const lp = (cle) => ({ cle_projet: cle, code_projet: cle, jh_par_mois: {}, premiere_saisie: '2026-09', derniere_saisie: '2026-09', alerte: '' });
  const indicateurs = { dernier_mois: '2026-09', lignes_projet: [lp('P26-104'), lp('P26-105')], planif_sans_saisie: { nombre: 0, lignes: [] } };

  const document = new FauxDocument();
  document.body.append(construireElement(document, 'main', { id: 'application' }));
  const script = construireElement(document, 'script', { type: 'application/json', id: 'donnees' });
  script.textContent = bloc(table, { indicateurs });
  document.body.append(script);
  const graphiques = creerDoubleChart();
  affichage().demarrer(document, { moteur: moteur(), Chart: graphiques.Chart, ChartDataLabels: graphiques.ChartDataLabels, horloge: creerHorloge() });
  cliquer(visibles(document, 'nav [data-vue="projet"]')[0]);

  const vue = () => visibles(document, '[data-vue-contenu="projet"]')[0];
  const parCle = (selecteur, cle) => visibles(vue(), selecteur).find((e) => e.getAttribute('data-cle') === cle);
  const enteteBloc = () => parCle('[data-niveau="1"]', D);
  const projet = (cle) => parCle('tr[data-niveau="2"]', cle);
  const pole = (valeur) => choisir(visibles(vue(), 'select[data-filtre="pole"]')[0], valeur);

  cliquer(enteteBloc());
  cliquer(projet('P26-104'));
  assert.equal(projet('P26-104').getAttribute('aria-expanded'), 'true');

  pole('Q.1.0.0');
  assert.equal(projet('P26-104'), undefined, 'P26-104 absent du pôle Q');
  pole('');

  assert.equal(enteteBloc().getAttribute('aria-expanded'), 'true', 'bloc toujours déplié');
  assert.equal(projet('P26-104').getAttribute('aria-expanded'), 'false', 'projet revenu replié');
  assert.equal(visibles(vue(), 'tr[data-niveau="3"]').length, 0, 'aucun collaborateur affiché');
});

// --- Vue OBC : étiquettes de valeur non rognées (revue de code de SPEC-0007) ----------------------------

// Revue de code : l'étiquette posée au bout de la pile de projection (axe horizontal) et celle posée au-dessus
// de la plus haute barre d'évolution sortaient de la zone de tracé ; une marge les garde visibles.
test('Vue OBC : marges de mise en page pour les étiquettes de projection et d’évolution', () => {
  const postes = [{ poste_obc: 'ARCURB', libelle: 'ARCURB', budgete: true, hors_socle: false, budget_interne: 100, budget_at: 0, budget_total: 100 }];
  const table = [ligne({ annee_mois: '2026-09', objet_cout: 'ARCURB', poste_obc: 'ARCURB', jh_interne: 12 })];
  const indicateurs = { dernier_mois: '2026-09', lignes_projet: [], planif_sans_saisie: { nombre: 0, lignes: [] }, base_projection_obc: { annee_reference: 2026, mois_ecoules: 9, mois_restants: 3 } };
  const document = new FauxDocument();
  document.body.append(construireElement(document, 'main', { id: 'application' }));
  const script = construireElement(document, 'script', { type: 'application/json', id: 'donnees' });
  script.textContent = bloc(table, { indicateurs, postes_obc: postes });
  document.body.append(script);
  const graphiques = creerDoubleChart();
  affichage().demarrer(document, { moteur: moteur(), Chart: graphiques.Chart, ChartDataLabels: graphiques.ChartDataLabels, horloge: creerHorloge() });
  cliquer(visibles(document, 'nav [data-vue="obc"]')[0]);

  const projection = graphiques.graphique('projection');
  const evolution = graphiques.graphique('evolution_obc');
  assert.ok(projection && evolution, 'graphiques OBC construits');
  assert.ok(((projection.options.layout || {}).padding || {}).right >= 48, 'marge droite de la projection');
  assert.ok(((evolution.options.layout || {}).padding || {}).top >= 22, 'marge haute de l’évolution');
});

// --- Vues Collaborateur et Prestataire (revue de code de SPEC-0008 et SPEC-0009) -----------------------

/** Les trois catégories embarquées par SRV-007 dans le bloc nominatif (clé `categories`). */
const CATEGORIES = [
  { rang: 1, libelle: 'Projets' },
  { rang: 2, libelle: 'Activités projets terminés' },
  { rang: 3, libelle: 'Autres activités' },
];
const SEULEMENT_AUTRES = [ligne({ id_collaborateur: 'a1', nom: 'Fictif, Alpha', jh_interne: 2 })];

/** Page nominative dont le bloc porte des clés en plus de celles que pose `bloc` ; `Chart` remplaçable. */
function monterAvec(table, ajouts, Chart) {
  const document = new FauxDocument();
  document.body.append(construireElement(document, 'main', { id: 'application' }));
  const script = construireElement(document, 'script', { type: 'application/json', id: 'donnees' });
  script.textContent = JSON.stringify({ ...JSON.parse(bloc(table)), ...ajouts });
  document.body.append(script);
  const graphiques = creerDoubleChart();
  affichage().demarrer(document, { moteur: moteur(), Chart: Chart || graphiques.Chart, ChartDataLabels: graphiques.ChartDataLabels, horloge: creerHorloge() });
  return { document, graphiques };
}

// Revue de code : SPEC-0008 section 4 et ECR-006 annoncent trois tuiles de catégorie ; elles étaient déduites
// des catégories présentes dans la table. La liste vient du bloc nominatif (`categories`, SRV-007).
test('Vue Collaborateur : trois catégories même quand la table n’en contient qu’une', () => {
  const m = affichage().modeleCollaborateur({ ...donnees(SEULEMENT_AUTRES), categories: CATEGORIES }, { ...affichage().etatInitialCollaborateur(), collaborateur: 'a1' }, moteur());
  assert.deepEqual(m.categories.map((c) => [c.rang, c.libelle]), CATEGORIES.map((c) => [c.rang, c.libelle]));

  const { document } = monterAvec(SEULEMENT_AUTRES, { categories: CATEGORIES });
  cliquer(visibles(document, 'nav [data-vue="collaborateur"]')[0]);
  choisir(visibles(document, 'select[data-filtre="collaborateur"]')[0], 'a1');
  assert.deepEqual(visibles(document, '[data-categorie]').map((t) => t.getAttribute('data-categorie')), ['1', '2', '3']);
});

// Revue de code : la version nominative se décode sans `rang_categorie` ni `est_prestataire`, colonnes dont les
// Vues Collaborateur et Prestataire dépendent ; elles sont requises comme les autres.
test('décodage : la version nominative exige rang_categorie et est_prestataire', () => {
  for (const colonne of ['rang_categorie', 'est_prestataire']) {
    const table = [ligne()].map((l) => {
      const copie = { ...l };
      delete copie[colonne];
      return copie;
    });
    assert.throws(() => affichage().decoder(bloc(table)), /illisible/, colonne);
  }
});

// Revue de code : les graphiques de la fiche étaient créés au premier choix d'un collaborateur, hors de la
// garde de la navigation : une erreur y laissait une vue partielle au lieu de « données illisibles » (ECR-001 RN-5).
test('Vue Collaborateur : une erreur à la création d’un graphique mène à « données illisibles »', () => {
  const double = creerDoubleChart();
  class ChartQuiLeve extends double.Chart {
    constructor(cible, config) {
      if (cible && typeof cible.getAttribute === 'function' && cible.getAttribute('data-graphique') === 'parents_collaborateur') throw new Error('graphique impossible');
      super(cible, config);
    }
  }
  const { document } = monterAvec(SEULEMENT_AUTRES, {}, ChartQuiLeve);
  const action = () => {
    cliquer(visibles(document, 'nav [data-vue="collaborateur"]')[0]);
    const liste = visibles(document, 'select[data-filtre="collaborateur"]')[0];
    if (liste) choisir(liste, 'a1');
  };
  try {
    action();
  } catch {
    // L'erreur peut être relancée pour la console du navigateur (ECR-001 RN-5).
  }
  assert.equal(visibles(document, '[data-vue-contenu]').length, 0, 'aucune vue, même partielle');
  assert.ok(document.body.textContent.includes('illisibles'), 'état « données illisibles »');
});

// Revue de code : un total du périmètre presque nul (somme flottante) donnait une part démesurée au lieu de 0.
test('Vue Prestataire : part du département à 0 % quand le total du périmètre est nul', () => {
  const table = [
    ligne({ id_collaborateur: 'p1', nom: 'Fictif, Presta', est_prestataire: true, jh_interne: 0.1 }),
    ligne({ id_collaborateur: 'p1', nom: 'Fictif, Presta', est_prestataire: true, jh_interne: 0.2 }),
    ligne({ id_collaborateur: 'i1', nom: 'Fictif, Interne', jh_interne: -0.3 }),
  ];
  const m = affichage().modelePrestataire(donnees(table), affichage().etatInitialPrestataire(), moteur());
  assert.equal(m.tuiles.part_departement.replace(/\s/g, ' '), '0 %');
});
