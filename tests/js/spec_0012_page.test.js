'use strict';
// SPEC-0012 : page individuelle (ECR-008) — navigation, « Mes indicateurs », « Mon équipe », « Notre département »,
// bandeau, mois non publiés, absence de boutons d'export, règles de navigation ECR-008 RN-1 à RN-3. Faux DOM écrit
// à la main (ADR-0005), double de Chart.js, horloge injectée.
//
// Interface supposée (écrite avant le code, à implémenter telle quelle) :
// - bloc de données de version `individuel` (docstring de tests/fabriques_individuel.py) :
//   { version: 'individuel',
//     meta: { date_generation, periode: { premier, dernier }, mois_non_publies, mois_table, titulaire, pole_titulaire, sources },
//     categories: [{ rang, libelle }], table: <lignes du titulaire encodées, sans id_collaborateur, nom ni est_prestataire>,
//     table_publique: <table publique encodée>, effectifs: [{ annee_mois, pole, effectif }] } ;
// - `demarrer(document, dépendances)` reconnaît la version `individuel` ; entrées de navigation `nav [data-vue]` :
//   `mes_indicateurs` (« Mes indicateurs »), `mon_equipe` (« Mon équipe »), `notre_departement` (« Notre département »),
//   entrée active `aria-current="page"` ; contenu de chaque vue `[data-vue-contenu="<même valeur>"]` ;
// - dans chaque vue, les points d'accroche de la vue réutilisée (tests/js/README.md) : Vue Collaborateur pour « Mes
//   indicateurs », Vue Département publique pour les deux autres ;
// - bandeau « PERSONNEL — destiné à <nom affiché> » : texte visible dans `header`, construit depuis `meta.titulaire`.
// Fonctionnalité non implémentée à l'écriture de ces tests : ils échouent tant que le code n'existe pas.

const test = require('node:test');
const assert = require('node:assert/strict');
const { FauxDocument, construireElement, visibles, texte, serialiser, choisir, cliquer, estVisible } = require('./faux_dom');
const { creerDoubleChart } = require('./double_chart');
const { affichage, moteur, creerHorloge, ligne, encoderTable, jh, META, ENTREES_NAVIGATION } = require('./outils');

const ILLISIBLES = 'Les données de cette page sont illisibles. Demandez un nouveau fichier à l’équipe qui le produit.';
const ENTREES = [
  ['Mes indicateurs', 'mes_indicateurs'],
  ['Mon équipe', 'mon_equipe'],
  ['Notre département', 'notre_departement'],
];
const NON_DIFFUSEE = 'Les indicateurs de l’équipe ne sont pas diffusés : elle compte moins de 3 collaborateurs.';
const HOSTILE = '<img src=x onerror=alert(1)>';
const DATE = '20/11/2026 à 14:05';
const CATEGORIES = [
  { rang: 1, libelle: 'Projets' },
  { rang: 2, libelle: 'Activités projets terminés' },
  { rang: 3, libelle: 'Autres activités' },
];

function norm(t) {
  return String(t).replace(/[\s  ]+/g, ' ').replace(/’/g, "'").trim();
}

// --- Jeu synthétique ------------------------------------------------------------------------------------

const POLE = 'A.5.2.1';
const AUTRES = 'Autres pôles';
const TITULAIRE = 'Exemple, Alice';
const ALICE = { id_collaborateur: 'a1', nom: TITULAIRE };
const PAUL = { id_collaborateur: 'm1', nom: 'Martin, Paul' };
const B3 = '3 - Chaîne 3';
const BPIN = 'PIN-1 Instance';
const CDV3 = (v) => ligne({ parent: B3, cdv: 3, groupe_activite: 'CDV', regroupement_departement: B3, ordre_regroupement: 3, ordre_parent: 3, ...v });
const PIN = (v) => ligne({ parent: BPIN, cdv: null, groupe_activite: 'PIN', regroupement_departement: 'PIN', ordre_regroupement: 20, ordre_parent: 20, ...v });
const POST = (v) =>
  ligne({ parent: 'Activités post projets', cdv: null, groupe_activite: 'Activité post projets', regroupement_departement: 'Activité post projets', ordre_regroupement: 30, ordre_parent: 30, ...v });
const PROJET = { activite: 'P26-104 Refonte', code_projet: 'P26-104', cle_projet: 'P26-104', categorie: 'Projets', libelle_projet: 'Refonte' };
const PROJET_PAUL = { activite: 'P26-300 Autre projet', code_projet: 'P26-300', cle_projet: 'P26-300', categorie: 'Projets', libelle_projet: 'Autre projet' };
const TERMINE = { activite: 'P21-138 Ancien projet', code_projet: 'P21-138', cle_projet: 'P21-138', categorie: 'Activités projets terminés', libelle_projet: 'Ancien projet' };
const AUTRE = (activite) => ({ activite, categorie: 'Autres activités' });

/** Lignes nominatives du titulaire : deux mois, trois catégories ; seul à saisir sur ses projets. */
const LIGNES_ALICE = [
  CDV3({ ...ALICE, ...PROJET, annee_mois: '2026-08', pole: POLE, jh_interne: 4 }),
  CDV3({ ...ALICE, ...PROJET, annee_mois: '2026-09', pole: POLE, jh_interne: 2, jh_at: 1 }),
  POST({ ...ALICE, ...TERMINE, annee_mois: '2026-09', pole: POLE, jh_interne: 1 }),
  PIN({ ...ALICE, ...AUTRE('Réunion'), annee_mois: '2026-08', pole: POLE, jh_interne: 2 }),
  PIN({ ...ALICE, ...AUTRE('Veille'), annee_mois: '2026-09', pole: POLE, jh_interne: 1 }),
];
/** Autre collaborateur de la page nominative, sur un autre projet. */
const LIGNES_PAUL = [
  CDV3({ ...PAUL, ...PROJET_PAUL, annee_mois: '2026-09', pole: POLE, jh_interne: 5 }),
  PIN({ ...PAUL, ...AUTRE('Réunion'), annee_mois: '2026-08', pole: POLE, jh_interne: 3 }),
];

function sansIdentite({ id_collaborateur, nom, est_prestataire, ...reste }) {
  return reste;
}

function publique(l) {
  const { rang_categorie, ...reste } = sansIdentite(l);
  return reste;
}

/** Table publique de deux mois : le pôle du titulaire publié les deux mois, plus « Autres pôles ». */
const PUBLIQUES = [
  publique(CDV3({ ...PROJET, annee_mois: '2026-08', pole: POLE, jh_interne: 4 })),
  publique(PIN({ ...AUTRE('Réunion'), annee_mois: '2026-08', pole: POLE, jh_interne: 5 })),
  publique(CDV3({ ...PROJET, annee_mois: '2026-09', pole: POLE, jh_interne: 2, jh_at: 1 })),
  publique(PIN({ ...AUTRE('Réunion'), annee_mois: '2026-09', pole: POLE, jh_interne: 2.5 })),
  publique(PIN({ ...AUTRE('Veille'), annee_mois: '2026-08', pole: AUTRES, jh_interne: 1 })),
  publique(POST({ ...TERMINE, annee_mois: '2026-09', pole: AUTRES, jh_interne: 1.5 })),
];
const EFFECTIFS = [
  { annee_mois: null, pole: null, effectif: 6 },
  { annee_mois: '2026-08', pole: null, effectif: 5 },
  { annee_mois: '2026-09', pole: null, effectif: 5 },
  { annee_mois: null, pole: POLE, effectif: 3 },
  { annee_mois: '2026-08', pole: POLE, effectif: 3 },
  { annee_mois: '2026-09', pole: POLE, effectif: 3 },
  { annee_mois: null, pole: AUTRES, effectif: 3 },
  { annee_mois: '2026-08', pole: AUTRES, effectif: 2 },
  { annee_mois: '2026-09', pole: AUTRES, effectif: 2 },
];

function contenuIndividuel({
  titulaire = TITULAIRE,
  pole = POLE,
  lignes = LIGNES_ALICE,
  publiques = PUBLIQUES,
  effectifs = EFFECTIFS,
  mois_table = ['2026-08', '2026-09'],
  mois_non_publies = [],
} = {}) {
  return {
    version: 'individuel',
    meta: {
      date_generation: DATE,
      periode: { premier: mois_table[0], dernier: mois_table[mois_table.length - 1] },
      mois_non_publies,
      mois_table,
      titulaire,
      pole_titulaire: pole,
      sources: META.sources,
    },
    categories: CATEGORIES,
    table: encoderTable(lignes.map(sansIdentite)),
    table_publique: encoderTable(publiques),
    effectifs,
  };
}

// --- Montage ----------------------------------------------------------------------------------------------

/**
 * Monte une page complète dans le faux DOM : `header` (titre, `#sous-titre`), `main#application`, `footer#pied`, bloc
 * `#donnees` (`texteBloc`, ou rien si `null`). Une exception levée par `demarrer` est rendue, pas propagée.
 */
function monter(texteBloc, dependances = {}) {
  const document = new FauxDocument();
  document.body.append(
    construireElement(
      document,
      'header',
      {},
      construireElement(document, 'h1', {}, 'Indicateurs Département d’Architecture'),
      construireElement(document, 'p', { id: 'sous-titre' }, 'Chargement des données…'),
    ),
    construireElement(document, 'main', { id: 'application' }),
    construireElement(document, 'footer', { id: 'pied' }),
  );
  if (texteBloc !== null) {
    const script = construireElement(document, 'script', { type: 'application/json', id: 'donnees' });
    script.textContent = texteBloc;
    document.body.append(script);
  }
  const graphiques = creerDoubleChart();
  let erreur = null;
  try {
    affichage().demarrer(document, {
      moteur: moteur(),
      Chart: graphiques.Chart,
      ChartDataLabels: graphiques.ChartDataLabels,
      horloge: creerHorloge(),
      ...dependances,
    });
  } catch (e) {
    erreur = e;
  }
  return { document, graphiques, erreur };
}

function monterIndividuel(options = {}, dependances = {}) {
  return monter(JSON.stringify(contenuIndividuel(options)), dependances);
}

function monterNominatif(table) {
  return monter(JSON.stringify({ version: 'nominatif', meta: META, table: encoderTable(table), categories: CATEGORIES, indicateurs: {}, budget_obc: [], postes_obc: [] }));
}

function monterPublic(publiques = PUBLIQUES, effectifs = EFFECTIFS, mois_non_publies = []) {
  return monter(
    JSON.stringify({ version: 'public', meta: { ...META, mois_non_publies }, table: encoderTable(publiques), effectifs, indicateurs: {}, budget_obc: [], postes_obc: [] }),
  );
}

function entree(document, nom) {
  const e = visibles(document, `nav [data-vue="${nom}"]`)[0];
  assert.ok(e, `entrée de navigation ${nom} absente`);
  return e;
}

function allerA(document, nom) {
  cliquer(entree(document, nom));
}

function vue(document, nom) {
  const contenus = visibles(document, `[data-vue-contenu="${nom}"]`);
  assert.equal(contenus.length, 1, `vue ${nom} affichée`);
  return contenus[0];
}

function liste(racine, nom) {
  const selects = visibles(racine, `select[data-filtre="${nom}"]`);
  assert.equal(selects.length, 1, `filtre ${nom}`);
  return selects[0];
}

function options(select) {
  return select.options.map((o) => [o.value, norm(texte(o))]);
}

function tuile(racine, nom) {
  const t = visibles(racine, `[data-tuile="${nom}"] [data-valeur]`)[0];
  assert.ok(t, `tuile ${nom}`);
  return norm(texte(t));
}

function contientMessage(racine, message) {
  return [racine, ...racine.querySelectorAll('*')].some((e) => estVisible(e) && norm(e.textContent).includes(norm(message)));
}

/** Texte visible de l'en-tête (nœuds texte des éléments visibles), normalisé. */
function texteEntete(document) {
  const entete = document.querySelector('header');
  assert.ok(entete, 'en-tête absent');
  return norm(
    [entete, ...entete.querySelectorAll('*')]
      .filter((e) => estVisible(e))
      .flatMap((e) => e.childNodes.filter((n) => n.nodeType === 3).map((n) => n.data))
      .join(' '),
  );
}

/** Graphiques vivants d'une vue : nom → { type, labels, séries }. */
function graphiquesDe(racine, graphiques) {
  const resultat = {};
  for (const canvas of visibles(racine, 'canvas[data-graphique]')) {
    const vivants = graphiques.instances.filter((i) => !i.detruit && i.canvas === canvas);
    assert.ok(vivants.length, `graphique ${canvas.getAttribute('data-graphique')} sans instance`);
    const g = vivants[vivants.length - 1];
    resultat[canvas.getAttribute('data-graphique')] = {
      type: g.type,
      labels: g.data.labels,
      series: g.data.datasets.map((d) => ({ label: d.label, data: d.data })),
    };
  }
  return resultat;
}

function tuiles(racine) {
  return Object.fromEntries(visibles(racine, '[data-tuile]').map((t) => [t.getAttribute('data-tuile'), norm(texte(t.querySelector('[data-valeur]')))]));
}

function lignesTableau(racine) {
  return visibles(racine, 'tr[data-niveau]').map((tr) => [tr.getAttribute('data-niveau'), tr.getAttribute('data-cle'), norm(texte(tr))]);
}

/** Déplie chaque ligne de niveau 1 de la vue rendue par `racineCourante()` (retrouvée après chaque rendu). */
function deplierTout(racineCourante) {
  const cles = visibles(racineCourante(), '[data-niveau="1"]').map((e) => e.getAttribute('data-cle'));
  for (const cle of cles) {
    const e = visibles(racineCourante(), '[data-niveau="1"]').find((x) => x.getAttribute('data-cle') === cle);
    if (e && e.getAttribute('aria-expanded') !== 'true') cliquer(e);
  }
}

/** Instantané d'une Vue Collaborateur affichée : tuiles, catégories, panneaux ouverts, graphiques, détail déplié. */
function instantaneCollaborateur(racineCourante, graphiques) {
  const avant = { tuiles: tuiles(racineCourante()), categories: visibles(racineCourante(), '[data-categorie]').map((c) => [c.getAttribute('data-categorie'), norm(texte(c))]) };
  for (const rang of ['1', '2', '3']) {
    const c = visibles(racineCourante(), `[data-categorie="${rang}"]`)[0];
    assert.ok(c, `tuile de catégorie ${rang}`);
    cliquer(c);
  }
  const panneaux = Object.fromEntries(
    ['1', '2', '3'].map((rang) => {
      const p = visibles(racineCourante(), `[data-panneau="${rang}"]`)[0];
      assert.ok(p, `panneau ${rang} ouvert`);
      return [rang, visibles(p, 'tr[data-ligne-panneau]').map((tr) => norm(texte(tr)))];
    }),
  );
  deplierTout(racineCourante);
  return { ...avant, panneaux, graphiques: graphiquesDe(racineCourante(), graphiques), detail: lignesTableau(racineCourante()) };
}

/** Instantané d'une Vue Département affichée : tuiles, graphiques, détail déplié au niveau 2. */
function instantaneDepartement(racineCourante, graphiques) {
  const avant = { tuiles: tuiles(racineCourante()), graphiques: graphiquesDe(racineCourante(), graphiques) };
  deplierTout(racineCourante);
  return { ...avant, detail: lignesTableau(racineCourante()) };
}

const BOUTONS_EXPORT = ['Télécharger', 'Copier', 'Exporter en Excel'];

function boutonsExport(document) {
  return document.querySelectorAll('button, [role="button"], a').filter((b) => {
    const nom = norm(b.getAttribute('aria-label') || texte(b));
    return b.hasAttribute('data-export') || BOUTONS_EXPORT.includes(nom);
  });
}

// --- Navigation ----------------------------------------------------------------------------------------

// SPEC-0012 CA-14
test('navigation : Mes indicateurs, Mon équipe, Notre département, dans cet ordre ; ouverture sur Mes indicateurs', () => {
  const { document, erreur } = monterIndividuel();
  assert.equal(erreur, null);
  const entrees = visibles(document, 'nav [data-vue]');
  assert.deepEqual(
    entrees.map((e) => [norm(texte(e)), e.getAttribute('data-vue')]),
    ENTREES,
  );
  assert.equal(entrees[0].getAttribute('aria-current'), 'page');
  vue(document, 'mes_indicateurs');
  assert.equal(visibles(document, '[data-vue-contenu]').length, 1, 'une seule vue affichée');
});

// SPEC-0012 CA-15
for (const periode of ['', '2026-09']) {
  test(`« Mes indicateurs » égale la Vue Collaborateur nominative du titulaire (période « ${periode || 'tous'} »)`, () => {
    const nominative = monterNominatif([...LIGNES_ALICE, ...LIGNES_PAUL]);
    allerA(nominative.document, 'collaborateur');
    const vueNom = () => vue(nominative.document, 'collaborateur');
    choisir(liste(vueNom(), 'collaborateur'), ALICE.id_collaborateur);
    if (periode) choisir(liste(vueNom(), 'periode'), periode);
    const attendu = instantaneCollaborateur(vueNom, nominative.graphiques);

    const individuelle = monterIndividuel();
    const vueInd = () => vue(individuelle.document, 'mes_indicateurs');
    if (periode) choisir(liste(vueInd(), 'periode'), periode);
    const obtenu = instantaneCollaborateur(vueInd, individuelle.graphiques);

    assert.deepEqual(obtenu, attendu);
    assert.ok(Object.keys(obtenu.graphiques).length === 3, JSON.stringify(Object.keys(obtenu.graphiques)));
    assert.equal(visibles(vueInd(), 'select[data-filtre="collaborateur"]').length, 0, 'ni liste Collaborateur');
    assert.ok(!contientMessage(vueInd(), 'Choisissez un collaborateur dans la liste.'));
    assert.equal(vueInd().querySelectorAll('button[data-action="retour-prestataire"]').length, 0, 'ni bouton de retour');
    assert.ok(!contientMessage(vueInd(), 'Retour à la vue Prestataire'));
  });
}

// SPEC-0012 CA-16
test('« Mes indicateurs » propose tous les mois de la table de faits, même sans saisie du titulaire', () => {
  const lignes = LIGNES_ALICE.filter((l) => l.annee_mois === '2026-08');
  const { document, graphiques } = monterIndividuel({ lignes, mois_table: ['2026-07', '2026-08', '2026-09'] });
  const v = vue(document, 'mes_indicateurs');
  assert.deepEqual(options(liste(v, 'periode')), [
    ['', 'Tous les mois (cumulé)'],
    ['2026-07', 'Juillet 2026'],
    ['2026-08', 'Août 2026'],
    ['2026-09', 'Septembre 2026'],
  ]);
  const evolution = graphiquesDe(v, graphiques).evolution_collaborateur;
  assert.ok(evolution, 'graphique d’évolution');
  assert.equal(evolution.labels.length, 3, JSON.stringify(evolution.labels));
});

// SPEC-0012 CA-17
test('bandeau « PERSONNEL — destiné à <nom> » sur les trois vues ; aucun mot NOMINATIF', () => {
  const { document } = monterIndividuel();
  for (const [, nom] of ENTREES) {
    allerA(document, nom);
    vue(document, nom);
    assert.ok(texteEntete(document).includes(`PERSONNEL — destiné à ${TITULAIRE}`), `${nom} : ${texteEntete(document)}`);
    assert.ok(!norm(document.body.textContent).toUpperCase().includes('NOMINATIF'), nom);
  }
});

// SPEC-0012 CA-18
test('aucun bouton Télécharger, Copier ni Exporter en Excel, sur aucune vue', () => {
  const { document } = monterIndividuel();
  for (const [, nom] of ENTREES) {
    allerA(document, nom);
    vue(document, nom);
    assert.deepEqual(boutonsExport(document).map((b) => norm(texte(b))), [], nom);
    assert.equal(document.querySelectorAll('[data-export], [data-exportable] [data-entete-export] button').length, 0, nom);
  }
});

// SPEC-0012 CA-19 (affichage ; les données sont vérifiées en Python)
test('la page affiche la date de génération, la période et l’empreinte de chaque source', () => {
  const { document } = monterIndividuel();
  const pied = norm(texte(document.getElementById('pied')));
  const traces = `${texteEntete(document)} ${pied}`;
  assert.ok(traces.includes(DATE), traces);
  for (const source of Object.values(META.sources)) assert.ok(pied.includes(source.sha256), `${source.sha256} absente du pied`);
  assert.ok(norm(texte(document.getElementById('sous-titre'))).includes('Août 2026'), texte(document.getElementById('sous-titre')));
  assert.ok(norm(texte(document.getElementById('sous-titre'))).includes('Septembre 2026'));
});

// SPEC-0012 CA-22 (M-16)
test('activité hostile du titulaire : texte tel quel dans le détail et le panneau, aucun élément img', () => {
  const lignes = [...LIGNES_ALICE, PIN({ ...ALICE, ...AUTRE(HOSTILE), annee_mois: '2026-09', pole: POLE, jh_interne: 1 })];
  const { document } = monterIndividuel({ lignes });
  const v = () => vue(document, 'mes_indicateurs');
  cliquer(visibles(v(), '[data-categorie="3"]')[0]);
  const panneau = visibles(v(), '[data-panneau="3"]')[0];
  assert.ok(panneau, 'panneau Autres activités ouvert');
  assert.ok(visibles(panneau, 'tr[data-ligne-panneau]').some((tr) => texte(tr).includes(HOSTILE)), 'ligne du panneau');
  deplierTout(v);
  const activite = visibles(v(), 'tr[data-niveau="2"]').find((tr) => tr.getAttribute('data-cle') === HOSTILE);
  assert.ok(activite, 'ligne d’activité du détail');
  assert.ok(texte(activite).includes(HOSTILE));
  assert.equal(document.querySelectorAll('img').length, 0);
});

// --- « Mon équipe » et « Notre département » ---------------------------------------------------------------

// SPEC-0012 CA-23
for (const periode of ['', '2026-08']) {
  test(`« Mon équipe » égale la Vue Département publique sur le pôle du titulaire (période « ${periode || 'tous'} »)`, () => {
    const page = monterPublic();
    const vuePub = () => vue(page.document, 'departement');
    choisir(liste(vuePub(), 'pole'), POLE);
    if (periode) choisir(liste(vuePub(), 'periode'), periode);
    const attendu = instantaneDepartement(vuePub, page.graphiques);

    const individuelle = monterIndividuel();
    allerA(individuelle.document, 'mon_equipe');
    const equipe = () => vue(individuelle.document, 'mon_equipe');
    if (periode) choisir(liste(equipe(), 'periode'), periode);
    const obtenu = instantaneDepartement(equipe, individuelle.graphiques);

    assert.deepEqual(obtenu, attendu);
    assert.equal(equipe().querySelectorAll('select[data-filtre="pole"]').length, 0, 'pas de filtre Pôle');
    assert.equal(equipe().querySelectorAll('[data-section="classement"]').length, 0, 'pas de classement');
    assert.equal(equipe().querySelectorAll('tr[data-niveau="3"], tr[data-entete="3"]').length, 0, 'pas de niveau collaborateur');
  });
}

/** Table publique où le pôle du titulaire n'est publié qu'en 2026-08 (deux collaborateurs en 2026-09). */
const PUBLIQUES_AOUT = [
  publique(CDV3({ ...PROJET, annee_mois: '2026-08', pole: POLE, jh_interne: 4 })),
  publique(PIN({ ...AUTRE('Réunion'), annee_mois: '2026-08', pole: POLE, jh_interne: 5 })),
  publique(CDV3({ ...PROJET, annee_mois: '2026-09', pole: AUTRES, jh_interne: 2, jh_at: 1 })),
  publique(PIN({ ...AUTRE('Veille'), annee_mois: '2026-09', pole: AUTRES, jh_interne: 2 })),
];
const EFFECTIFS_AOUT = [
  { annee_mois: null, pole: null, effectif: 5 },
  { annee_mois: '2026-08', pole: null, effectif: 3 },
  { annee_mois: '2026-09', pole: null, effectif: 4 },
  { annee_mois: null, pole: POLE, effectif: 3 },
  { annee_mois: '2026-08', pole: POLE, effectif: 3 },
  { annee_mois: null, pole: AUTRES, effectif: 4 },
  { annee_mois: '2026-09', pole: AUTRES, effectif: 4 },
];

// SPEC-0012 CA-25 (M-15)
test('« Mon équipe » ne propose que les mois où le pôle est publié, et le dit', () => {
  const { document } = monterIndividuel({ publiques: PUBLIQUES_AOUT, effectifs: EFFECTIFS_AOUT });
  allerA(document, 'mon_equipe');
  const equipe = vue(document, 'mon_equipe');
  assert.deepEqual(options(liste(equipe, 'periode')), [
    ['', 'Tous les mois (cumulé)'],
    ['2026-08', 'Août 2026'],
  ]);
  assert.equal(tuile(equipe, 'total_jh'), jh(9));
  const mention = visibles(equipe, '[data-mention-cumul]')[0];
  assert.ok(mention, 'mention de cumul limité');
  assert.equal(norm(texte(mention)), 'Cumul limité aux mois publiés pour ce pôle (Août 2026)');
});

// SPEC-0012 CA-26 (M-15)
test('pôle jamais publié : « Mon équipe » n’affiche que le message, l’entrée reste présente', () => {
  const { document } = monterIndividuel({ pole: 'B.8.8.0' });
  assert.deepEqual(visibles(document, 'nav [data-vue]').map((e) => e.getAttribute('data-vue')), ENTREES.map(([, v]) => v));
  allerA(document, 'mon_equipe');
  const equipe = vue(document, 'mon_equipe');
  assert.ok(contientMessage(equipe, NON_DIFFUSEE), norm(texte(equipe)));
  // Révision du 2026-11-24 : apostrophe typographique U+2019 dans « l’équipe ».
  assert.ok(equipe.textContent.includes('Les indicateurs de l’équipe ne sont pas diffusés'), equipe.textContent);
  for (const selecteur of ['select', '[data-filtre]', '[data-tuile]', 'canvas', 'table', 'tr', 'button[data-perimetre]']) {
    assert.equal(visibles(equipe, selecteur).length, 0, `aucun élément ${selecteur}`);
  }
});

// SPEC-0012 CA-27
for (const periode of ['', '2026-09']) {
  test(`« Notre département » égale la Vue Département publique, tous les pôles (période « ${periode || 'tous'} »)`, () => {
    const page = monterPublic();
    const vuePub = () => vue(page.document, 'departement');
    if (periode) choisir(liste(vuePub(), 'periode'), periode);
    const attendu = instantaneDepartement(vuePub, page.graphiques);

    const individuelle = monterIndividuel();
    allerA(individuelle.document, 'notre_departement');
    const dep = () => vue(individuelle.document, 'notre_departement');
    if (periode) choisir(liste(dep(), 'periode'), periode);
    const obtenu = instantaneDepartement(dep, individuelle.graphiques);

    assert.deepEqual(obtenu, attendu);
    assert.equal(dep().querySelectorAll('select[data-filtre="pole"]').length, 0, 'pas de filtre Pôle');
    assert.ok(visibles(dep(), 'button[data-perimetre]').length > 0, 'filtre Regroupements présent');
    assert.equal(dep().querySelectorAll('[data-section="classement"]').length, 0, 'pas de classement');
    assert.equal(dep().querySelectorAll('tr[data-niveau="3"], tr[data-entete="3"]').length, 0, 'pas de niveau collaborateur');
    const obc = individuelle.document.querySelectorAll(
      '[data-vue-contenu="obc"], canvas[data-graphique="consomme_vs_prevision"], canvas[data-graphique="projection"], canvas[data-graphique="evolution_obc"], [data-poste]',
    );
    assert.equal(obc.length, 0, 'aucun élément de la Vue OBC');
  });
}

// --- Mois non publiés --------------------------------------------------------------------------------------

// SPEC-0012 CA-28 (M-15)
test('mois non publié : dans « Mes indicateurs » seulement, et mentionné dans l’en-tête', () => {
  const publiques = PUBLIQUES.filter((l) => l.annee_mois === '2026-08');
  const effectifs = EFFECTIFS.filter((e) => e.annee_mois !== '2026-09');
  const { document } = monterIndividuel({ publiques, effectifs, mois_non_publies: ['2026-09'] });

  const mes = vue(document, 'mes_indicateurs');
  assert.ok(options(liste(mes, 'periode')).some(([v, l]) => v === '2026-09' && l === 'Septembre 2026'));
  const totalAlice = LIGNES_ALICE.reduce((s, l) => s + l.jh_interne + l.jh_at, 0);
  assert.equal(tuile(mes, 'total_jh'), jh(totalAlice));

  const totaux = { mon_equipe: 9, notre_departement: 10 };
  for (const [nom, total] of Object.entries(totaux)) {
    allerA(document, nom);
    const v = vue(document, nom);
    assert.ok(!options(liste(v, 'periode')).some(([valeur]) => valeur === '2026-09'), nom);
    assert.equal(tuile(v, 'total_jh'), jh(total), nom);
  }
  assert.ok(texteEntete(document).includes('Mois non publiés : Septembre 2026'), texteEntete(document));
});

// --- Mesures du modèle de menaces --------------------------------------------------------------------------

const NOM_HOSTILE = 'Exemple</title><meta http-equiv="refresh" content="0;url=http://exemple.invalid">';

// SPEC-0012 CA-43 (M-35)
test('nom hostile : le bandeau l’a pour texte, aucun élément n’est créé à partir de lui', () => {
  const { document, erreur } = monterIndividuel({ titulaire: NOM_HOSTILE });
  assert.equal(erreur, null);
  const bandeaux = [document.querySelector('header'), ...document.querySelector('header').querySelectorAll('*')].filter(
    (e) => estVisible(e) && e.childNodes.some((n) => n.nodeType === 3 && n.data.includes('PERSONNEL')),
  );
  assert.equal(bandeaux.length, 1, 'un bandeau');
  assert.equal(norm(texte(bandeaux[0])), norm(`PERSONNEL — destiné à ${NOM_HOSTILE}`));
  for (const balise of ['meta', 'title', 'img']) assert.equal(document.querySelectorAll(balise).length, 0, balise);
  for (const e of document.querySelectorAll('*')) {
    for (const attribut of e.getAttributeNames()) {
      assert.ok(!String(e.getAttribute(attribut)).includes('exemple.invalid'), `${e.tagName} ${attribut}`);
    }
  }
});

// SPEC-0012 CA-39 (navigation des pages nominative et publique inchangée)
test('pages nominative et publique : navigation inchangée', () => {
  const nominative = monterNominatif([...LIGNES_ALICE, ...LIGNES_PAUL]).document;
  assert.deepEqual(visibles(nominative, 'nav [data-vue]').map((e) => [norm(texte(e)), e.getAttribute('data-vue')]), ENTREES_NAVIGATION.nominatif);
  const pub = monterPublic().document;
  assert.deepEqual(visibles(pub, 'nav [data-vue]').map((e) => [norm(texte(e)), e.getAttribute('data-vue')]), ENTREES_NAVIGATION.public);
  for (const document of [nominative, pub]) {
    assert.ok(!norm(document.body.textContent).includes('PERSONNEL — destiné à'));
    assert.equal(document.querySelectorAll('[data-vue="mes_indicateurs"], [data-vue="mon_equipe"], [data-vue="notre_departement"]').length, 0);
  }
});

// --- Règles de navigation d'ECR-008 ------------------------------------------------------------------------

// ECR-008 RN-1
test('ouverture : « Mes indicateurs », fiche du titulaire, tous les mois, panneaux fermés, blocs repliés', () => {
  const { document } = monterIndividuel();
  assert.equal(entree(document, 'mes_indicateurs').getAttribute('aria-current'), 'page');
  const v = vue(document, 'mes_indicateurs');
  assert.equal(liste(v, 'periode').value, '');
  assert.ok(visibles(v, '[data-tuile="total_jh"] [data-valeur]').length === 1, 'fiche affichée dès l’ouverture');
  assert.equal(visibles(v, '[data-categorie]').length, 3);
  assert.equal(visibles(v, '[data-panneau]').length, 0, 'panneaux fermés');
  assert.ok(visibles(v, '[data-niveau="1"]').length > 0);
  assert.equal(visibles(v, '[data-niveau="1"][aria-expanded="true"]').length, 0, 'blocs repliés');
  assert.equal(visibles(v, 'tr[data-niveau="2"]').length, 0);
  assert.ok(!norm(texte(document.getElementById('sous-titre'))).includes('Chargement'));
});

// ECR-008 RN-2
test('navigation : entrée active, clic sur l’entrée active sans effet, état retrouvé, première visite à l’état initial', () => {
  const { document } = monterIndividuel();
  const mes = () => vue(document, 'mes_indicateurs');
  choisir(liste(mes(), 'periode'), '2026-08');
  cliquer(visibles(mes(), '[data-categorie="1"]')[0]);
  assert.ok(visibles(mes(), '[data-panneau="1"]').length === 1);

  allerA(document, 'mon_equipe');
  assert.equal(entree(document, 'mon_equipe').getAttribute('aria-current'), 'page');
  assert.notEqual(entree(document, 'mes_indicateurs').getAttribute('aria-current'), 'page');
  assert.equal(visibles(document, '[data-vue-contenu="mes_indicateurs"]').length, 0, 'vue quittée masquée');
  const avant = serialiser(document.getElementById('application'));
  allerA(document, 'mon_equipe');
  assert.equal(serialiser(document.getElementById('application')), avant, 'clic sur l’entrée active sans effet');

  allerA(document, 'notre_departement');
  assert.equal(liste(vue(document, 'notre_departement'), 'periode').value, '', 'première visite : état initial');
  choisir(liste(vue(document, 'notre_departement'), 'periode'), '2026-09');

  allerA(document, 'mes_indicateurs');
  assert.equal(liste(mes(), 'periode').value, '2026-08', 'période retrouvée');
  assert.equal(visibles(mes(), '[data-panneau="1"]').length, 1, 'panneau retrouvé');
  allerA(document, 'notre_departement');
  assert.equal(liste(vue(document, 'notre_departement'), 'periode').value, '2026-09');
});

/** Éléments des vues, masqués ou non : aucun ne doit rester en « données illisibles ». */
const ELEMENTS_DES_VUES = ['[data-vue-contenu]', 'select[data-filtre]', 'canvas', '[data-graphique]', '[data-niveau]', '[data-tuile]', '[data-categorie]', '[data-panneau]'];

function assertIllisible(document, cas) {
  assert.ok(contientMessage(document, ILLISIBLES), `${cas} : message « données illisibles » attendu`);
  for (const selecteur of ELEMENTS_DES_VUES) {
    assert.equal(document.querySelectorAll(selecteur).length, 0, `${cas} : aucun élément ${selecteur}, même masqué`);
  }
  assert.ok(!norm(texte(document.getElementById('sous-titre'))).includes('Chargement'), `${cas} : sous-titre`);
}

// ECR-008 RN-3
test('bloc absent ou illisible, ou erreur au premier rendu : toute la page en « données illisibles »', () => {
  // Témoin : le même bloc, avec le vrai moteur, s'affiche (sans lui, le dernier cas passerait sans le comportement).
  const sain = monterIndividuel();
  assert.equal(sain.erreur, null);
  assert.ok(!contientMessage(sain.document, ILLISIBLES), 'le bloc individuel est lisible');
  vue(sain.document, 'mes_indicateurs');

  assertIllisible(monter(null).document, 'bloc absent');
  assertIllisible(monter('{"version": "individuel", ').document, 'bloc illisible');
  const moteurDefaillant = {
    agreger() {
      throw new Error('échec simulé du moteur (test)');
    },
  };
  assertIllisible(monterIndividuel({}, { moteur: moteurDefaillant }).document, 'premier rendu de « Mes indicateurs »');
});

// ECR-008 RN-3
for (const nom of ['mon_equipe', 'notre_departement']) {
  test(`erreur au premier rendu de « ${nom} », à sa première ouverture : toute la page en « données illisibles »`, () => {
    const reel = moteur();
    const etat = { arme: false, leves: 0 };
    const double = Object.assign(Object.create(reel), {
      agreger(...args) {
        if (etat.arme) {
          etat.arme = false;
          etat.leves += 1;
          throw new Error('échec simulé du premier rendu (test)');
        }
        return reel.agreger(...args);
      },
    });
    const { document, erreur } = monterIndividuel({}, { moteur: double });
    assert.equal(erreur, null, 'le démarrage ne lève pas');
    vue(document, 'mes_indicateurs');
    etat.arme = true;
    try {
      allerA(document, nom);
    } catch {
      // Seul l'état du document est jugé.
    }
    assert.equal(etat.leves, 1, 'le double doit avoir levé au premier rendu de la vue');
    assertIllisible(document, nom);
  });
}
