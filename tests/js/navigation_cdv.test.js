'use strict';
// SPEC-0005 : règles de navigation d'ECR-003 (Vue CDV), règle ECR-001 RN-2 révisée (une vue retrouve son état)
// et critères vérifiés sur la couche DOM, contre le faux DOM écrit à la main (ADR-0005). Chart.js est remplacé
// par un double, le temps par une horloge injectée. Points d'accroche : tests/js/README.md, « Vue CDV ».
// Fonctionnalité non implémentée à l'écriture de ces tests : ils échouent tant que le code n'existe pas.

const test = require('node:test');
const assert = require('node:assert/strict');
const { FauxDocument, construireElement, visibles, texte, serialiser, choisir, cliquer, estVisible } = require('./faux_dom');
const { creerDoubleChart } = require('./double_chart');
const { affichage, moteur, creerHorloge, ligne, bloc, jh, ENTREES_NAVIGATION } = require('./outils');

const NON_VISIBLE = "Cette CDV n'est pas visible avec les filtres actuels.";

function norm(t) {
  return String(t).replace(/[\s  ]+/g, ' ').replace(/’/g, "'").trim();
}

const P = 'P.1.0.0';
const Q = 'Q.1.0.0';
const L = (v) => ligne({ libelle_activite: v.activite, ...v });
const cdv = (n, libelle, v) => L({ parent: `${n} - ${libelle}`, cdv: n, groupe_activite: 'CDV', regroupement_departement: `${n} - ${libelle}`, ordre_regroupement: n, ordre_parent: n, ...v });
const pin = (parent, v) => L({ parent, groupe_activite: 'PIN', regroupement_departement: 'PIN', ordre_regroupement: 20, ordre_parent: parent === 'PIN-1 Instance' ? 20 : 21, ...v });
const projet = (activite, libelle, code) => ({ activite, libelle_activite: libelle, code_projet: code, cle_projet: code, categorie: 'Projets' });

const REFONTE = projet('P26-104 - Refonte portail', 'Refonte portail', 'P26-104');
const CADRAGE = projet('P26-105 Cadrage SI', 'Cadrage SI', 'P26-105');
const MIGRATION = projet('P26-200 Migration', 'Migration', 'P26-200');
const RUN = projet('P26-300 Run appli', 'Run appli', 'P26-300');
const ALPHA = { id_collaborateur: 'qaa_0001', nom: 'Fictif, Alpha' };
const BETA = { id_collaborateur: 'qbb_0002', nom: 'Fictif, Beta' };
const GAMMA = { id_collaborateur: 'qcc_0003', nom: 'Fictif, Gamma' };
const T = '3 - Trois';
const H = '8 - Huit';

/**
 * Table nominative de navigation : 2 mois, 2 pôles ; CDV 3 (4 activités, dont 2 projets), CDV 8 (socle et
 * projet), PIN-1 Instance et PIN-2 Run (transverses).
 *   CDV 3 : Refonte portail 5,5 ; Veille techno 1 ; Atelier urbanisation 0,5 ; Cadrage SI 0,25 (total 7,25)
 *   CDV 8 : Socle réseau 9,5 ; Migration 6 (total 15,5)
 *   Totaux : CDV 22,75 ; tout 27,25 ; 2026-09 CDV 11,25.
 */
const TABLE = [
  cdv(3, 'Trois', { ...REFONTE, ...ALPHA, annee_mois: '2026-08', pole: P, jh_interne: 3 }),
  cdv(3, 'Trois', { ...REFONTE, ...BETA, annee_mois: '2026-09', pole: P, jh_interne: 1, jh_at: 1 }),
  cdv(3, 'Trois', { ...REFONTE, ...GAMMA, annee_mois: '2026-09', pole: Q, jh_interne: 0, jh_at: 0.5 }),
  cdv(3, 'Trois', { activite: 'Veille techno', ...ALPHA, annee_mois: '2026-09', pole: Q, jh_interne: 1 }),
  cdv(3, 'Trois', { activite: 'Atelier urbanisation', ...GAMMA, annee_mois: '2026-09', pole: P, jh_interne: 0.5 }),
  cdv(3, 'Trois', { ...CADRAGE, ...BETA, annee_mois: '2026-09', pole: P, jh_interne: 0.25 }),
  cdv(8, 'Huit', { activite: 'Socle réseau', socle: true, ...GAMMA, annee_mois: '2026-09', pole: P, jh_interne: 7 }),
  cdv(8, 'Huit', { activite: 'Socle réseau', socle: true, ...ALPHA, annee_mois: '2026-08', pole: P, jh_interne: 0.5, jh_at: 2 }),
  cdv(8, 'Huit', { ...MIGRATION, ...ALPHA, annee_mois: '2026-08', pole: Q, jh_interne: 6 }),
  pin('PIN-1 Instance', { activite: 'Animation instance', ...BETA, annee_mois: '2026-09', pole: P, jh_interne: 2, jh_at: 1 }),
  pin('PIN-2 Run', { ...RUN, ...GAMMA, annee_mois: '2026-08', pole: P, jh_interne: 1.5 }),
];

// Ordres attendus des activités de CDV 3 (cumul).
const T_TOTAL = ['P26-104 - Refonte portail', 'Veille techno', 'Atelier urbanisation', 'P26-105 Cadrage SI'];
const T_LIBELLE_ASC = ['Atelier urbanisation', 'P26-105 Cadrage SI', 'P26-104 - Refonte portail', 'Veille techno'];
const H_TOTAL = ['Socle réseau', 'P26-200 Migration'];
const H_LIBELLE_ASC = ['P26-200 Migration', 'Socle réseau'];

function versionPublique(table) {
  return table.map(({ id_collaborateur, nom, est_prestataire, ...reste }) => reste);
}

const EFFECTIFS = [
  { annee_mois: null, pole: null, effectif: 3 },
  { annee_mois: '2026-08', pole: null, effectif: 3 },
  { annee_mois: '2026-09', pole: null, effectif: 3 },
];

function monter({ table = TABLE, version = 'nominatif', effectifs = EFFECTIFS, fenetre } = {}) {
  const document = new FauxDocument();
  if (fenetre) document.defaultView = fenetre;
  document.body.append(construireElement(document, 'main', { id: 'application' }));
  const script = construireElement(document, 'script', { type: 'application/json', id: 'donnees' });
  script.textContent = bloc(table, { version, effectifs });
  document.body.append(script);
  const graphiques = creerDoubleChart();
  const horloge = creerHorloge();
  affichage().demarrer(document, { moteur: moteur(), Chart: graphiques.Chart, ChartDataLabels: graphiques.ChartDataLabels, horloge });
  return { document, graphiques, horloge };
}

function entree(document, nom) {
  const e = visibles(document, `nav [data-vue="${nom}"]`)[0];
  assert.ok(e, `entrée de navigation ${nom} absente`);
  return e;
}

function allerA(document, nom) {
  cliquer(entree(document, nom));
}

/** Monte la page et passe à la Vue CDV. */
function monterCdv(options) {
  const page = monter(options);
  allerA(page.document, 'cdv');
  return page;
}

function vueCdv(document) {
  const contenus = visibles(document, '[data-vue-contenu="cdv"]');
  assert.equal(contenus.length, 1, 'Vue CDV affichée');
  return contenus[0];
}

function vueDep(document) {
  const contenus = visibles(document, '[data-vue-contenu="departement"]');
  assert.equal(contenus.length, 1, 'Vue Département affichée');
  return contenus[0];
}

function liste(vue, nom) {
  const selects = visibles(vue, `select[data-filtre="${nom}"]`);
  assert.equal(selects.length, 1, `filtre ${nom}`);
  return selects[0];
}

function bouton(vue, attribut, valeur) {
  const b = visibles(vue, `button[data-${attribut}="${valeur}"]`)[0];
  assert.ok(b, `bouton ${attribut}=${valeur} absent`);
  return b;
}

function choisirPerimetre(document, valeur) {
  cliquer(bouton(vueCdv(document), 'perimetre', valeur));
}

function choisirRegroupements(document, valeur) {
  cliquer(bouton(vueCdv(document), 'regroupements', valeur));
}

function tuile(vue, nom) {
  return norm(texte(visibles(vue, `[data-tuile="${nom}"] [data-valeur]`)[0]));
}

function libelleTuile(vue, nom) {
  return norm(texte(visibles(vue, `[data-tuile="${nom}"] [data-libelle]`)[0]));
}

/** En-tête du bloc d'un Parent (élément `[data-niveau="1"]`), ou null. */
function enteteBloc(vue, parent) {
  return visibles(vue, '[data-niveau="1"]').find((e) => e.getAttribute('data-cle') === parent) || null;
}

function estDeplie(e) {
  return Boolean(e) && e.getAttribute('aria-expanded') === 'true';
}

function cles(vue, niveau) {
  return visibles(vue, `[data-niveau="${niveau}"]`).map((e) => e.getAttribute('data-cle'));
}

/** Activités affichées sous chaque bloc, dans l'ordre du document. */
function activitesParBloc(vue) {
  const resultat = {};
  let courant = null;
  for (const e of visibles(vue, '[data-niveau]')) {
    const niveau = e.getAttribute('data-niveau');
    if (niveau === '1') {
      courant = e.getAttribute('data-cle');
      resultat[courant] = [];
    } else if (niveau === '2') {
      resultat[courant].push(e.getAttribute('data-cle'));
    }
  }
  return resultat;
}

/** Collaborateurs affichés sous chaque activité dépliée (clé « bloc / activité »), dans l'ordre du document. */
function collaborateursParActivite(vue) {
  const resultat = {};
  let blocCourant = null;
  let courant = null;
  for (const e of visibles(vue, '[data-niveau]')) {
    const niveau = e.getAttribute('data-niveau');
    if (niveau === '1') blocCourant = e.getAttribute('data-cle');
    else if (niveau === '2') {
      courant = `${blocCourant} / ${e.getAttribute('data-cle')}`;
      resultat[courant] = [];
    } else if (niveau === '3') resultat[courant].push(e.getAttribute('data-cle'));
  }
  return resultat;
}

function activite(vue, parent, cle) {
  let dansBloc = false;
  for (const e of visibles(vue, '[data-niveau]')) {
    const niveau = e.getAttribute('data-niveau');
    if (niveau === '1') dansBloc = e.getAttribute('data-cle') === parent;
    else if (niveau === '2' && dansBloc && e.getAttribute('data-cle') === cle) return e;
  }
  return null;
}

function enteteTri(vue, niveau, colonne) {
  const th = visibles(vue, `tr[data-entete="${niveau}"] th[data-tri="${colonne}"]`)[0];
  assert.ok(th, `en-tête triable ${colonne} du niveau ${niveau} absent`);
  return th;
}

/** Contenu d'une vue (ses enfants), sans l'attribut ou le style qui la masque quand une autre vue est affichée. */
function contenu(vue) {
  return vue.childNodes.map(serialiser).join('');
}

/** Texte de la cellule de la colonne `colonne` (en-tête `th[data-colonne]`) pour chaque ligne de niveau 2. */
function cellulesColonne(vue, colonne) {
  const resultat = [];
  let rang = -1;
  for (const tr of visibles(vue, 'tr[data-entete="2"], tr[data-niveau="2"]')) {
    const cellules = tr.childNodes.filter((n) => n.nodeType === 1);
    if (tr.hasAttribute('data-entete')) rang = cellules.findIndex((th) => th.getAttribute('data-colonne') === colonne);
    else resultat.push({ cle: tr.getAttribute('data-cle'), texte: rang >= 0 && cellules[rang] ? norm(texte(cellules[rang])) : null });
  }
  return resultat;
}

function contientMessage(racine, message) {
  return [racine, ...racine.querySelectorAll('*')].some((e) => estVisible(e) && norm(e.textContent).includes(norm(message)));
}

function donneesGraphique(graphiques, nom) {
  const g = graphiques.graphique(nom);
  assert.ok(g, `graphique ${nom}`);
  return JSON.stringify(g.data);
}

function cliquerLibelle(graphiques, nom, libelle) {
  const g = graphiques.graphique(nom);
  assert.ok(g, `graphique ${nom}`);
  const rang = g.data.labels.indexOf(libelle);
  assert.ok(rang >= 0, `${nom} : ${libelle} absent de ${JSON.stringify(g.data.labels)}`);
  graphiques.cliquerBarre(g, rang);
}

function totalGraphique(graphiques, nom) {
  const g = graphiques.graphique(nom);
  return g.data.datasets.reduce((s, d) => s + d.data.reduce((a, v) => a + (Number(v) || 0), 0), 0);
}

function couleurSerie(serie, rang = 0) {
  const c = Array.isArray(serie.backgroundColor) ? serie.backgroundColor[rang] : serie.backgroundColor;
  return String(c).toUpperCase();
}

/** Sens d'un tri observé : 'asc' ou 'desc' selon la liste de référence croissante. */
function sens(observe, croissant) {
  if (JSON.stringify(observe) === JSON.stringify(croissant)) return 'asc';
  if (JSON.stringify(observe) === JSON.stringify([...croissant].reverse())) return 'desc';
  return null;
}

// --- ECR-001 — Coquille du site (révision SPEC-0005) ------------------------------------------------

// SPEC-0005 CA-31
// Révisions SPEC-0006 à SPEC-0009 (ECR-001, donnée `vues`) : « Vue Département » puis « Vue CDV » restent les
// deux premières entrées, suivies des vues livrées depuis.
test('la navigation contient « Vue Département » puis « Vue CDV » ; à l’ouverture, la Vue Département est affichée', () => {
  for (const version of ['nominatif', 'public']) {
    const table = version === 'public' ? versionPublique(TABLE) : TABLE;
    const { document } = monter({ table, version });
    const entrees = visibles(document, 'nav [data-vue]');
    assert.deepEqual(entrees.map((e) => texte(e)), ENTREES_NAVIGATION[version].map(([libelle]) => libelle), version);
    assert.deepEqual(entrees.map((e) => e.getAttribute('data-vue')), ENTREES_NAVIGATION[version].map(([, vue]) => vue), version);
    for (const e of entrees) {
      assert.equal(e.hasAttribute('disabled'), false);
      assert.notEqual(e.getAttribute('aria-disabled'), 'true');
    }
    assert.equal(entrees[0].getAttribute('aria-current'), 'page');
    assert.notEqual(entrees[1].getAttribute('aria-current'), 'page');
    vueDep(document);
    assert.equal(visibles(document, '[data-vue-contenu="cdv"]').length, 0, `${version} : Vue CDV non affichée à l'ouverture`);
  }
});

// ECR-001 RN-2
test('passer d’une vue à l’autre : l’entrée devient active, et chaque vue retrouve ses filtres, dépliages et tris', () => {
  const { document } = monter();
  // Vue Département : mois, périmètre, une ligne dépliée, niveau 2 trié par activité.
  choisir(liste(vueDep(document), 'periode'), '2026-09');
  cliquer(bouton(vueDep(document), 'perimetre', 'cdv'));
  cliquer(visibles(vueDep(document), 'tr[data-niveau="1"]').find((tr) => tr.getAttribute('data-cle') === T));
  const ordreDefautDep = visibles(vueDep(document), 'tr[data-niveau="2"]').map((tr) => tr.getAttribute('data-cle'));
  cliquer(visibles(vueDep(document), 'tr[data-entete="2"] th[data-tri="activite"]')[0]);
  const ordreTrieDep = visibles(vueDep(document), 'tr[data-niveau="2"]').map((tr) => tr.getAttribute('data-cle'));
  assert.notDeepEqual(ordreTrieDep, ordreDefautDep, 'le tri par activité change l’ordre');
  const depAvant = contenu(vueDep(document));

  // Première visite de la Vue CDV : état initial ; l'entrée CDV devient active.
  allerA(document, 'cdv');
  assert.equal(entree(document, 'cdv').getAttribute('aria-current'), 'page');
  assert.notEqual(entree(document, 'departement').getAttribute('aria-current'), 'page');
  assert.equal(visibles(document, '[data-vue-contenu="departement"]').length, 0, 'une seule vue affichée');
  const cdv1 = vueCdv(document);
  assert.equal(liste(cdv1, 'periode').value, '');
  assert.equal(liste(cdv1, 'pole').value, '');
  assert.equal(visibles(cdv1, '[aria-expanded="true"]').length, 0);

  // Cliquer l'entrée active ne change rien.
  const cdvAvant = serialiser(document.body);
  allerA(document, 'cdv');
  assert.equal(serialiser(document.body), cdvAvant);

  // Retour à la Vue Département : filtres, ligne dépliée et tri retrouvés.
  allerA(document, 'departement');
  assert.equal(entree(document, 'departement').getAttribute('aria-current'), 'page');
  assert.equal(visibles(document, '[data-vue-contenu="cdv"]').length, 0);
  const dep = vueDep(document);
  assert.equal(liste(dep, 'periode').value, '2026-09');
  assert.equal(bouton(dep, 'perimetre', 'cdv').getAttribute('aria-pressed'), 'true');
  assert.ok(estDeplie(visibles(dep, 'tr[data-niveau="1"]').find((tr) => tr.getAttribute('data-cle') === T)));
  assert.deepEqual(visibles(dep, 'tr[data-niveau="2"]').map((tr) => tr.getAttribute('data-cle')), ordreTrieDep);
  assert.equal(contenu(dep), depAvant);
});

// SPEC-0005 CA-41
test('Vue CDV puis Vue Département puis Vue CDV : filtres, bloc déplié et tri de la Vue CDV retrouvés', () => {
  const { document } = monterCdv();
  choisir(liste(vueCdv(document), 'periode'), '2026-09');
  choisirPerimetre(document, 'projets');
  cliquer(enteteBloc(vueCdv(document), T));
  assert.deepEqual(activitesParBloc(vueCdv(document))[T], ['P26-104 - Refonte portail', 'P26-105 Cadrage SI'], 'tri initial : Total JH décroissant');
  cliquer(enteteTri(vueCdv(document), '2', 'activite'));
  // Révision du 2026-11-23 : le premier clic sur Activité range par ordre alphabétique croissant.
  const trie = activitesParBloc(vueCdv(document))[T];
  assert.deepEqual(trie, ['P26-105 Cadrage SI', 'P26-104 - Refonte portail'], 'premier clic : libellé d’activité croissant');
  const avant = contenu(vueCdv(document));

  allerA(document, 'departement');
  vueDep(document);
  allerA(document, 'cdv');
  const vue = vueCdv(document);
  assert.equal(liste(vue, 'periode').value, '2026-09');
  assert.equal(bouton(vue, 'perimetre', 'projets').getAttribute('aria-pressed'), 'true');
  assert.ok(estDeplie(enteteBloc(vue, T)));
  assert.deepEqual(activitesParBloc(vue)[T], trie);
  assert.equal(contenu(vue), avant);
});

// SPEC-0005 CA-6
test('les filtres de la Vue CDV et ceux de la Vue Département sont indépendants', () => {
  const { document } = monter();
  const depAvant = contenu(vueDep(document));
  allerA(document, 'cdv');
  choisir(liste(vueCdv(document), 'periode'), '2026-09');
  choisir(liste(vueCdv(document), 'pole'), P);
  const cdvApres = contenu(vueCdv(document));

  allerA(document, 'departement');
  const dep = vueDep(document);
  assert.equal(liste(dep, 'periode').value, '');
  assert.equal(liste(dep, 'pole').value, '');
  assert.equal(contenu(dep), depAvant, 'contenu de la Vue Département inchangé');

  // Inverse : choisir un mois et un pôle dans la Vue Département ne change pas la Vue CDV.
  choisir(liste(dep, 'periode'), '2026-08');
  choisir(liste(dep, 'pole'), Q);
  allerA(document, 'cdv');
  const vue = vueCdv(document);
  assert.equal(liste(vue, 'periode').value, '2026-09');
  assert.equal(liste(vue, 'pole').value, P);
  assert.equal(contenu(vue), cdvApres);
});

// --- ECR-003 — Vue CDV ------------------------------------------------------------------------------

// SPEC-0005 CA-2
test('première visite de la Vue CDV : valeurs initiales des filtres, blocs de CDV seuls, tous repliés', () => {
  const { document } = monterCdv();
  const vue = vueCdv(document);
  const periode = liste(vue, 'periode');
  assert.equal(periode.value, '');
  assert.equal(norm(texte(periode.options[periode.selectedIndex])), 'Tous les mois (cumulé)');
  const pole = liste(vue, 'pole');
  assert.equal(pole.value, '');
  assert.equal(norm(texte(pole.options[pole.selectedIndex])), 'Tous les pôles OGUR');
  const presses = (attribut) => Object.fromEntries(visibles(vue, `button[data-${attribut}]`).map((b) => [b.getAttribute(`data-${attribut}`), b.getAttribute('aria-pressed') === 'true']));
  assert.deepEqual(presses('perimetre'), { tous: true, projets: false, hors_projets: false });
  assert.deepEqual(presses('regroupements'), { tous: false, cdv: true, hors_cdv: false });
  // Révision du 2026-11-24 : l'option initiale s'intitule « CDV numérotées ».
  assert.equal(norm(texte(bouton(vue, 'regroupements', 'cdv'))), 'CDV numérotées');
  assert.deepEqual(cles(vue, '1'), [T, H]);
  assert.equal(visibles(vue, '[aria-expanded="true"]').length, 0);
  assert.equal(visibles(vue, '[data-niveau="2"]').length, 0);
  assert.equal(tuile(vue, 'total_jh'), norm(jh(22.75)));
});

// SPEC-0005 CA-44
test('intitulés sans nombre de CDV : boutons Regroupements, titre et indication du camembert', () => {
  const { document } = monterCdv();
  const vue = vueCdv(document);
  const boutons = visibles(vue, 'button[data-regroupements]');
  assert.deepEqual(boutons.map((b) => norm(texte(b))), ['Tous', 'CDV numérotées', 'Hors CDV']);

  const carte = visibles(vue, '[data-exportable="repartition_cdv"]')[0];
  assert.ok(carte, 'carte du camembert');
  const elements = [...vue.querySelectorAll('*')].filter((e) => estVisible(e));
  const titre = 'Répartition des JH entre les CDV numérotées';
  assert.ok(
    [carte, ...carte.querySelectorAll('*')].some((e) => norm(e.textContent) === titre),
    `titre « ${titre} » attendu dans : ${norm(carte.textContent)}`,
  );
  // L'emplacement de l'indication dans la vue n'est pas fixé par la spec : on la cherche dans toute la vue.
  const indication = 'Les regroupements transverses ne sont pas comptés ici (100 % = les CDV numérotées) — périmètre : ensemble des activités.';
  const porteuse = elements.find((e) => norm(e.textContent) === norm(indication));
  assert.ok(porteuse, 'indication du camembert attendue');
  assert.ok(porteuse.textContent.includes('100 %'), 'espace insécable U+00A0 entre 100 et %');

  for (const t of [...boutons.map((b) => texte(b)), carte.textContent, porteuse.textContent]) {
    assert.doesNotMatch(t, /1-9/);
    assert.doesNotMatch(t, /9 CDV/);
  }
});

// ECR-003 RN-1
test('changer la période ou le pôle recalcule la vue ; dépliages qui existent encore et tri conservés', () => {
  const { document, graphiques } = monterCdv();
  let vue = vueCdv(document);
  assert.equal(norm(texte(visibles(vue, '[data-indication]')[0])), 'Chiffres cumulés sur les 2 mois disponibles.');
  const avant = Object.fromEntries(['jh_par_cdv', 'repartition_cdv', 'focus_cdv8', 'evolution_cdv'].map((n) => [n, donneesGraphique(graphiques, n)]));
  cliquer(enteteBloc(vue, T));
  cliquer(enteteBloc(vueCdv(document), H));
  cliquer(enteteTri(vueCdv(document), '2', 'activite'));
  const s = sens(activitesParBloc(vueCdv(document))[T], T_LIBELLE_ASC);
  assert.ok(s, 'niveau 2 trié par activité');

  choisir(liste(vueCdv(document), 'periode'), '2026-09');
  vue = vueCdv(document);
  assert.equal(tuile(vue, 'total_jh'), norm(jh(11.25)));
  assert.equal(norm(texte(visibles(vue, '[data-indication]')[0])), 'Chiffres du mois sélectionné uniquement.');
  for (const n of Object.keys(avant)) assert.notEqual(donneesGraphique(graphiques, n), avant[n], `${n} recalculé`);
  assert.ok(estDeplie(enteteBloc(vue, T)), 'CDV 3 existe encore : reste dépliée');
  assert.ok(estDeplie(enteteBloc(vue, H)), 'CDV 8 existe encore : reste dépliée');
  const septembre = ['Atelier urbanisation', 'P26-105 Cadrage SI', 'P26-104 - Refonte portail', 'Veille techno'];
  assert.deepEqual(activitesParBloc(vue)[T], s === 'asc' ? septembre : [...septembre].reverse(), 'tri conservé');
  assert.deepEqual(activitesParBloc(vue)[H], ['Socle réseau']);

  choisir(liste(vue, 'pole'), Q);
  vue = vueCdv(document);
  assert.equal(tuile(vue, 'total_jh'), norm(jh(1.5)));
  assert.deepEqual(cles(vue, '1'), [T]);
  assert.ok(estDeplie(enteteBloc(vue, T)));
});

// ECR-003 RN-2
test('changer le périmètre recalcule tout, libellés et suffixes compris ; dépliages et tri conservés', () => {
  const { document, graphiques } = monterCdv();
  cliquer(enteteBloc(vueCdv(document), T));
  cliquer(enteteTri(vueCdv(document), '2', 'activite'));
  const s = sens(activitesParBloc(vueCdv(document))[T], T_LIBELLE_ASC);
  assert.ok(s);
  const avant = Object.fromEntries(['jh_par_cdv', 'repartition_cdv', 'focus_cdv8', 'evolution_cdv'].map((n) => [n, donneesGraphique(graphiques, n)]));

  choisirPerimetre(document, 'projets');
  const vue = vueCdv(document);
  assert.equal(bouton(vue, 'perimetre', 'projets').getAttribute('aria-pressed'), 'true');
  assert.equal(libelleTuile(vue, 'activites'), 'Projets distincts');
  assert.equal(libelleTuile(vue, 'total_jh'), 'Total JH (projets)');
  assert.equal(tuile(vue, 'total_jh'), norm(jh(11.75)));
  assert.ok(contientMessage(vue, 'JH par CDV (projets)'), 'titre du graphique JH par CDV suffixé');
  assert.ok(contientMessage(vue, 'Détail par CDV (projets)'), 'titre du détail suffixé');
  for (const n of Object.keys(avant)) assert.notEqual(donneesGraphique(graphiques, n), avant[n], `${n} recalculé`);
  assert.ok(estDeplie(enteteBloc(vue, T)));
  const projets = ['P26-105 Cadrage SI', 'P26-104 - Refonte portail'];
  assert.deepEqual(activitesParBloc(vue)[T], s === 'asc' ? projets : [...projets].reverse(), 'tri conservé');

  choisirPerimetre(document, 'hors_projets');
  assert.equal(libelleTuile(vueCdv(document), 'total_jh'), 'Total JH (hors projets)');
  assert.equal(libelleTuile(vueCdv(document), 'activites'), 'Activités distinctes');
});

// ECR-003 RN-3
test('changer les regroupements recalcule tuiles, JH par CDV, Focus et détail ; camembert et évolution inchangés', () => {
  const { document, graphiques } = monterCdv();
  const tuiles = visibles(vueCdv(document), '[data-tuile]').map(serialiser).join('');
  const repartition = donneesGraphique(graphiques, 'repartition_cdv');
  const evolution = donneesGraphique(graphiques, 'evolution_cdv');
  const barres = donneesGraphique(graphiques, 'jh_par_cdv');
  assert.ok(totalGraphique(graphiques, 'focus_cdv8') > 0);

  choisirRegroupements(document, 'hors_cdv');
  const vue = vueCdv(document);
  assert.equal(bouton(vue, 'regroupements', 'hors_cdv').getAttribute('aria-pressed'), 'true');
  assert.notEqual(visibles(vue, '[data-tuile]').map(serialiser).join(''), tuiles);
  assert.equal(tuile(vue, 'total_jh'), norm(jh(4.5)));
  assert.notEqual(donneesGraphique(graphiques, 'jh_par_cdv'), barres);
  assert.deepEqual([...graphiques.graphique('jh_par_cdv').data.labels], ['PIN-1 Instance', 'PIN-2 Run']);
  assert.equal(totalGraphique(graphiques, 'focus_cdv8'), 0);
  assert.ok(contientMessage(vue, 'Aucune donnée CDV 8 pour cette sélection.'));
  assert.deepEqual(cles(vue, '1'), ['PIN-1 Instance', 'PIN-2 Run']);
  assert.equal(donneesGraphique(graphiques, 'repartition_cdv'), repartition);
  assert.equal(donneesGraphique(graphiques, 'evolution_cdv'), evolution);

  choisirRegroupements(document, 'tous');
  assert.deepEqual(cles(vueCdv(document), '1'), [T, H, 'PIN-1 Instance', 'PIN-2 Run']);
  assert.equal(donneesGraphique(graphiques, 'repartition_cdv'), repartition);
});

// ECR-003 RN-4
test('cliquer l’en-tête d’un bloc le déplie (ses activités par Total JH décroissant) puis le replie', () => {
  const { document } = monterCdv();
  cliquer(enteteBloc(vueCdv(document), T));
  assert.ok(estDeplie(enteteBloc(vueCdv(document), T)));
  assert.deepEqual(activitesParBloc(vueCdv(document))[T], T_TOTAL);
  assert.deepEqual(activitesParBloc(vueCdv(document))[H], []);
  cliquer(enteteBloc(vueCdv(document), T));
  assert.ok(!estDeplie(enteteBloc(vueCdv(document), T)));
  assert.deepEqual(activitesParBloc(vueCdv(document))[T], []);
});

// ECR-003 RN-5
test('cliquer une activité déplie ses collaborateurs en nominatif, les autres restant dépliées ; en public, rien', () => {
  const { document } = monterCdv();
  cliquer(enteteBloc(vueCdv(document), T));
  assert.ok(activite(vueCdv(document), T, 'Veille techno').querySelector('[data-chevron]'), 'chevron sur une activité dépliable');
  cliquer(activite(vueCdv(document), T, 'P26-104 - Refonte portail'));
  cliquer(activite(vueCdv(document), T, 'Veille techno'));
  const vue = vueCdv(document);
  assert.ok(estDeplie(activite(vue, T, 'P26-104 - Refonte portail')));
  assert.ok(estDeplie(activite(vue, T, 'Veille techno')));
  const collab = collaborateursParActivite(vue);
  assert.deepEqual(collab[`${T} / P26-104 - Refonte portail`], ['qaa_0001', 'qbb_0002', 'qcc_0003']);
  assert.deepEqual(collab[`${T} / Veille techno`], ['qaa_0001']);
  cliquer(activite(vue, T, 'Veille techno'));
  const apres = collaborateursParActivite(vueCdv(document));
  assert.deepEqual(apres[`${T} / Veille techno`], []);
  assert.deepEqual(apres[`${T} / P26-104 - Refonte portail`], ['qaa_0001', 'qbb_0002', 'qcc_0003'], 'l’autre activité reste dépliée');

  const publique = monterCdv({ table: versionPublique(TABLE), version: 'public' }).document;
  cliquer(enteteBloc(vueCdv(publique), T));
  const avant = serialiser(publique.body);
  cliquer(activite(vueCdv(publique), T, 'P26-104 - Refonte portail'));
  assert.equal(serialiser(publique.body), avant);
  assert.notEqual(activite(vueCdv(publique), T, 'P26-104 - Refonte portail').getAttribute('aria-expanded'), 'true');
});

// ECR-003 RN-6
test('cliquer une part du camembert déplie le bloc, le fait défiler et le surligne 2,6 s ou jusqu’au clic suivant', () => {
  const { document, graphiques, horloge } = monterCdv();
  cliquerLibelle(graphiques, 'repartition_cdv', H);
  let e = enteteBloc(vueCdv(document), H);
  assert.ok(estDeplie(e));
  assert.ok(e.appelsScrollIntoView.length >= 1, 'le bloc défile jusqu’à être visible');
  assert.ok(e.classList.contains('surligne'));
  horloge.avancer(2599);
  assert.ok(enteteBloc(vueCdv(document), H).classList.contains('surligne'));
  horloge.avancer(1);
  assert.ok(!enteteBloc(vueCdv(document), H).classList.contains('surligne'), 'surlignage retiré à 2,6 s');

  cliquerLibelle(graphiques, 'repartition_cdv', H);
  assert.ok(estDeplie(enteteBloc(vueCdv(document), H)), 'un clic de part ne replie jamais le bloc');
  cliquerLibelle(graphiques, 'repartition_cdv', T);
  e = enteteBloc(vueCdv(document), T);
  assert.ok(estDeplie(e));
  assert.ok(e.classList.contains('surligne'));
  assert.ok(!enteteBloc(vueCdv(document), H).classList.contains('surligne'), 'surlignage retiré au clic suivant');
});

// ECR-003 RN-7
test('cliquer une part dont le bloc n’existe pas avec les filtres actifs affiche le message', () => {
  const { document, graphiques } = monterCdv();
  choisirRegroupements(document, 'hors_cdv');
  assert.equal(enteteBloc(vueCdv(document), T), null);
  assert.ok(!contientMessage(vueCdv(document), NON_VISIBLE));
  cliquerLibelle(graphiques, 'repartition_cdv', T);
  assert.ok(contientMessage(document.body, NON_VISIBLE));
  assert.equal(enteteBloc(vueCdv(document), T), null);
});

// SPEC-0005 CA-30
test('le clic sur une part désigne son bloc ; avec « Hors CDV », le message est rendu', () => {
  const { document, graphiques } = monterCdv();
  cliquerLibelle(graphiques, 'repartition_cdv', T);
  assert.ok(estDeplie(enteteBloc(vueCdv(document), T)));
  assert.ok(enteteBloc(vueCdv(document), T).classList.contains('surligne'));
  choisirRegroupements(document, 'hors_cdv');
  cliquerLibelle(graphiques, 'repartition_cdv', H);
  assert.equal(enteteBloc(vueCdv(document), H), null);
  assert.ok(contientMessage(document.body, NON_VISIBLE));
});

// ECR-003 RN-8
test('cliquer une entrée de légende masque puis réaffiche la série, la part ou le mois, sans toucher tuiles ni détail', () => {
  const { document, graphiques } = monterCdv();
  cliquer(enteteBloc(vueCdv(document), T));
  for (const nom of ['jh_par_cdv', 'repartition_cdv', 'focus_cdv8', 'evolution_cdv']) {
    const avant = serialiser(vueCdv(document));
    graphiques.cliquerLegende(graphiques.graphique(nom), 0);
    assert.equal(graphiques.estVisible(graphiques.graphique(nom), 0), false, `${nom} : masquée`);
    assert.equal(serialiser(vueCdv(document)), avant, `${nom} : tuiles et détail inchangés`);
    graphiques.cliquerLegende(graphiques.graphique(nom), 0);
    assert.equal(graphiques.estVisible(graphiques.graphique(nom), 0), true, `${nom} : réaffichée`);
  }
});

// ECR-003 RN-9
test('cliquer une barre de JH par CDV déplie le bloc, le fait défiler et le surligne 2,6 s ou jusqu’au clic suivant', () => {
  const { document, graphiques, horloge } = monterCdv();
  choisirRegroupements(document, 'tous');
  cliquerLibelle(graphiques, 'jh_par_cdv', 'PIN-1 Instance');
  const e = enteteBloc(vueCdv(document), 'PIN-1 Instance');
  assert.ok(estDeplie(e));
  assert.ok(e.appelsScrollIntoView.length >= 1);
  assert.ok(e.classList.contains('surligne'));
  horloge.avancer(2599);
  assert.ok(enteteBloc(vueCdv(document), 'PIN-1 Instance').classList.contains('surligne'));
  horloge.avancer(1);
  assert.ok(!enteteBloc(vueCdv(document), 'PIN-1 Instance').classList.contains('surligne'));

  cliquerLibelle(graphiques, 'jh_par_cdv', 'PIN-1 Instance');
  assert.ok(estDeplie(enteteBloc(vueCdv(document), 'PIN-1 Instance')), 'jamais replié par ce clic');
  cliquerLibelle(graphiques, 'jh_par_cdv', T);
  assert.ok(enteteBloc(vueCdv(document), T).classList.contains('surligne'));
  assert.ok(!enteteBloc(vueCdv(document), 'PIN-1 Instance').classList.contains('surligne'), 'surlignage retiré au clic suivant');
});

// SPEC-0005 CA-38
test('chaque barre de JH par CDV désigne un bloc de même Parent, déplié même s’il l’était déjà, pour chaque filtre Regroupements', () => {
  const { document, graphiques } = monterCdv();
  for (const regroupements of ['cdv', 'tous', 'hors_cdv']) {
    choisirRegroupements(document, regroupements);
    const libelles = [...graphiques.graphique('jh_par_cdv').data.labels];
    assert.ok(libelles.length > 0, regroupements);
    for (const parent of libelles) {
      assert.ok(enteteBloc(vueCdv(document), parent), `${regroupements} : bloc ${parent} absent`);
      cliquerLibelle(graphiques, 'jh_par_cdv', parent);
      assert.ok(estDeplie(enteteBloc(vueCdv(document), parent)), `${regroupements} : ${parent} déplié`);
      cliquerLibelle(graphiques, 'jh_par_cdv', parent);
      assert.ok(estDeplie(enteteBloc(vueCdv(document), parent)), `${regroupements} : ${parent} encore déplié`);
    }
  }
});

// ECR-003 RN-10
test('cliquer un en-tête triable trie tous les niveaux de même rang de tous les blocs, inverse l’ordre, survit aux filtres', () => {
  const { document } = monterCdv();
  cliquer(enteteBloc(vueCdv(document), T));
  cliquer(enteteBloc(vueCdv(document), H));
  assert.deepEqual(activitesParBloc(vueCdv(document))[T], T_TOTAL);
  assert.deepEqual(activitesParBloc(vueCdv(document))[H], H_TOTAL);

  cliquer(enteteTri(vueCdv(document), '2', 'activite'));
  let a = activitesParBloc(vueCdv(document));
  const s1 = sens(a[T], T_LIBELLE_ASC);
  // Révision du 2026-11-23 (sens du premier clic) : colonne de texte → ordre croissant.
  assert.equal(s1, 'asc', `CDV 3 triée par libellé d'activité croissant : ${a[T]}`);
  assert.equal(sens(a[H], H_LIBELLE_ASC), s1, 'CDV 8 triée dans le même sens');

  cliquer(enteteTri(vueCdv(document), '2', 'activite'));
  a = activitesParBloc(vueCdv(document));
  const s2 = sens(a[T], T_LIBELLE_ASC);
  assert.equal(s2, s1 === 'asc' ? 'desc' : 'asc', 'nouveau clic : ordre inversé');
  assert.equal(sens(a[H], H_LIBELLE_ASC), s2);

  choisir(liste(vueCdv(document), 'pole'), P);
  a = activitesParBloc(vueCdv(document));
  const pole = ['Atelier urbanisation', 'P26-105 Cadrage SI', 'P26-104 - Refonte portail'];
  assert.equal(sens(a[T], pole), s2, 'tri en vigueur après un changement de filtre');
});

// SPEC-0005 CA-39
test('tri par Activité : libellé d’activité, tous les blocs dépliés, y compris un bloc déplié après le clic, conservé au changement de mois', () => {
  const { document } = monterCdv();
  cliquer(enteteBloc(vueCdv(document), T));
  cliquer(enteteTri(vueCdv(document), '2', 'activite'));
  const s = sens(activitesParBloc(vueCdv(document))[T], T_LIBELLE_ASC);
  // Révision du 2026-11-23 : premier clic = ordre alphabétique croissant de libelle_activite.
  assert.equal(s, 'asc', 'rangé par libelle_activite croissant (« Cadrage SI » avant « Refonte portail »), et non par activite');
  cliquer(enteteBloc(vueCdv(document), H));
  assert.equal(sens(activitesParBloc(vueCdv(document))[H], H_LIBELLE_ASC), s, 'bloc déplié après le clic : même tri');
  cliquer(enteteTri(vueCdv(document), '2', 'activite'));
  const inverse = s === 'asc' ? 'desc' : 'asc';
  assert.equal(sens(activitesParBloc(vueCdv(document))[T], T_LIBELLE_ASC), inverse);
  assert.equal(sens(activitesParBloc(vueCdv(document))[H], H_LIBELLE_ASC), inverse);
  choisir(liste(vueCdv(document), 'periode'), '2026-09');
  const septembre = ['Atelier urbanisation', 'P26-105 Cadrage SI', 'P26-104 - Refonte portail', 'Veille techno'];
  assert.equal(sens(activitesParBloc(vueCdv(document))[T], septembre), inverse, 'tri conservé après un changement de mois');
});

// SPEC-0005 CA-40
test('tri du niveau 3 par JH AT sur toutes les activités dépliées ; colonnes de mois et Collaborateurs publique non triables', () => {
  const { document } = monterCdv();
  cliquer(enteteBloc(vueCdv(document), T));
  cliquer(enteteBloc(vueCdv(document), H));
  cliquer(activite(vueCdv(document), T, 'P26-104 - Refonte portail'));
  cliquer(activite(vueCdv(document), H, 'Socle réseau'));
  const refonte = `${T} / P26-104 - Refonte portail`;
  const socle = `${H} / Socle réseau`;
  assert.deepEqual(collaborateursParActivite(vueCdv(document))[refonte], ['qaa_0001', 'qbb_0002', 'qcc_0003']);
  assert.deepEqual(collaborateursParActivite(vueCdv(document))[socle], ['qcc_0003', 'qaa_0001']);

  // JH AT : Refonte qaa 0, qcc 0,5, qbb 1 ; Socle réseau qcc 0, qaa 2.
  cliquer(enteteTri(vueCdv(document), '3', 'jh_at'));
  let c = collaborateursParActivite(vueCdv(document));
  const s1 = sens(c[refonte], ['qaa_0001', 'qcc_0003', 'qbb_0002']);
  assert.ok(s1, `rangés par JH AT : ${c[refonte]}`);
  assert.equal(sens(c[socle], ['qcc_0003', 'qaa_0001']), s1, 'même tri sur l’autre activité dépliée');
  cliquer(enteteTri(vueCdv(document), '3', 'jh_at'));
  c = collaborateursParActivite(vueCdv(document));
  const s2 = sens(c[refonte], ['qaa_0001', 'qcc_0003', 'qbb_0002']);
  assert.equal(s2, s1 === 'asc' ? 'desc' : 'asc');
  assert.equal(sens(c[socle], ['qcc_0003', 'qaa_0001']), s2);

  // Colonnes de mois : présentes, non triables, et un clic ne change rien.
  const mois = visibles(vueCdv(document), 'tr[data-entete="2"] th[data-mois], tr[data-entete="3"] th[data-mois]');
  assert.ok(mois.length >= 2, 'en-têtes de mois présents aux niveaux 2 et 3');
  for (const th of mois) assert.equal(th.hasAttribute('data-tri'), false, th.getAttribute('data-mois'));
  const avant = serialiser(vueCdv(document));
  cliquer(mois[0]);
  assert.equal(serialiser(vueCdv(document)), avant);

  // En nominatif, Collaborateurs est triable ; en public, non.
  assert.ok(enteteTri(vueCdv(document), '2', 'effectif'));
  const publique = monterCdv({ table: versionPublique(TABLE), version: 'public' }).document;
  cliquer(enteteBloc(vueCdv(publique), T));
  const vue = vueCdv(publique);
  assert.equal(visibles(vue, 'th[data-tri="effectif"]').length, 0);
  const colonne = visibles(vue, 'tr[data-entete="2"] th[data-colonne="effectif"]');
  assert.equal(colonne.length >= 1, true, 'colonne Collaborateurs présente en public');
  const avantPublic = serialiser(vue);
  cliquer(colonne[0]);
  assert.equal(serialiser(vueCdv(publique)), avantPublic);
});

// SPEC-0005 CA-27
test('un bloc et une activité dépliés le restent après un changement de mois, de pôle ou de périmètre s’ils existent encore', () => {
  const { document } = monterCdv();
  cliquer(enteteBloc(vueCdv(document), T));
  cliquer(activite(vueCdv(document), T, 'P26-104 - Refonte portail'));
  const refonte = `${T} / P26-104 - Refonte portail`;
  const verifier = (etape) => {
    const vue = vueCdv(document);
    assert.ok(estDeplie(enteteBloc(vue, T)), `${etape} : bloc déplié`);
    assert.ok(estDeplie(activite(vue, T, 'P26-104 - Refonte portail')), `${etape} : activité dépliée`);
    assert.ok(collaborateursParActivite(vue)[refonte].length > 0, `${etape} : collaborateurs affichés`);
  };
  choisir(liste(vueCdv(document), 'periode'), '2026-09');
  verifier('mois');
  choisir(liste(vueCdv(document), 'pole'), P);
  verifier('pôle');
  choisirPerimetre(document, 'projets');
  verifier('périmètre');
  choisirPerimetre(document, 'hors_projets');
  assert.equal(activite(vueCdv(document), T, 'P26-104 - Refonte portail'), null, 'l’activité projet n’existe plus');
  assert.ok(estDeplie(enteteBloc(vueCdv(document), T)), 'le bloc existe encore : reste déplié');
});

// SPEC-0005 CA-32
test('en public, aucune activité dépliable ni chevron, Collaborateurs « — », aucun élément du niveau collaborateur', () => {
  const { document } = monterCdv({ table: versionPublique(TABLE), version: 'public' });
  choisirRegroupements(document, 'tous');
  for (const parent of [T, H, 'PIN-1 Instance', 'PIN-2 Run']) cliquer(enteteBloc(vueCdv(document), parent));
  const vue = vueCdv(document);
  const lignes = visibles(vue, 'tr[data-niveau="2"]');
  assert.ok(lignes.length >= 6);
  for (const tr of lignes) {
    assert.equal(tr.querySelectorAll('[data-chevron]').length, 0, tr.getAttribute('data-cle'));
    assert.notEqual(tr.getAttribute('aria-expanded'), 'true');
  }
  const collaborateurs = cellulesColonne(vue, 'effectif');
  assert.equal(collaborateurs.length, lignes.length);
  for (const c of collaborateurs) assert.equal(c.texte, '—', `${c.cle} : Collaborateurs « — »`);
  for (const tr of lignes) cliquer(tr);
  assert.equal(document.querySelectorAll('[data-niveau="3"], tr[data-entete="3"]').length, 0);
  // Témoin : la page nominative a bien des chevrons et un niveau collaborateur.
  const nominative = monterCdv().document;
  cliquer(enteteBloc(vueCdv(nominative), T));
  assert.ok(visibles(vueCdv(nominative), 'tr[data-niveau="2"] [data-chevron]').length > 0);
});

// SPEC-0005 CA-37
test('un Parent et une activité hostiles s’affichent comme du texte, sans créer d’élément', () => {
  const hostile = '<img src=x onerror=alert(1)>';
  const table = [L({ parent: hostile, cdv: 3, groupe_activite: 'CDV', regroupement_departement: hostile, ordre_regroupement: 3, ordre_parent: 3, activite: hostile, jh_interne: 2 })];
  const { document } = monterCdv({ table, effectifs: [] });
  const entete = enteteBloc(vueCdv(document), hostile);
  assert.ok(entete, 'bloc du Parent hostile');
  assert.ok([entete, ...entete.querySelectorAll('*')].some((e) => e.textContent === hostile), 'en-tête : texte tel quel');
  cliquer(entete);
  const tr = activite(vueCdv(document), hostile, hostile);
  assert.ok(tr, 'activité hostile en niveau 2');
  assert.ok(tr.querySelectorAll('td, th').some((td) => td.textContent === hostile), 'cellule Activité : texte tel quel');
  assert.equal(document.querySelectorAll('img').length, 0);
});

// SPEC-0005 CA-12
test('sur le canvas, la part de la CDV 3 a la couleur #7FD4BD', () => {
  const { graphiques } = monterCdv();
  const camembert = graphiques.graphique('repartition_cdv');
  assert.equal(couleurSerie(camembert.data.datasets[0], camembert.data.labels.indexOf(T)), '#7FD4BD');
});

// SPEC-0005 CA-14
test('sur le canvas, le Focus CDV 8 est une barre « CDV 8 » à deux séries colorées #EE7326 et #A877B2', () => {
  const { graphiques } = monterCdv();
  const focus = graphiques.graphique('focus_cdv8');
  assert.deepEqual([...focus.data.labels], ['CDV 8']);
  const series = Object.fromEntries(focus.data.datasets.map((d) => [d.label, d]));
  assert.deepEqual(Object.keys(series).sort(), ['Autres activités', 'Socles']);
  assert.equal(couleurSerie(series.Socles), '#EE7326');
  assert.equal(couleurSerie(series['Autres activités']), '#A877B2');
  assert.equal(Number(series.Socles.data[0]), 9.5);
  assert.equal(Number(series['Autres activités'].data[0]), 6);
});

// Régression préventive de la règle de thème (SPEC-0003 section 10, ECR-001 « Thème ») appliquée aux
// graphiques de la Vue CDV : texte des légendes posé sur le fond de la page (Chart.js lit `fontColor`).
test('en thème sombre, les légendes des graphiques de la Vue CDV prennent la couleur de texte du thème', () => {
  const SOMBRE = { color: 'rgb(236, 236, 234)', '--neutre-bordure': '#3A3C42' };
  const fenetre = {
    getComputedStyle: () => ({ color: SOMBRE.color, getPropertyValue: (nom) => SOMBRE[nom] || '' }),
    matchMedia: (requete) => ({ media: requete, matches: true, addEventListener() {}, removeEventListener() {} }),
  };
  const { graphiques } = monterCdv({ fenetre });
  assert.equal(graphiques.Chart.defaults.color, SOMBRE.color);
  for (const nom of ['jh_par_cdv', 'repartition_cdv', 'focus_cdv8', 'evolution_cdv']) {
    const g = graphiques.graphique(nom);
    assert.ok(g, nom);
    const generer = g.options && g.options.plugins && g.options.plugins.legend && g.options.plugins.legend.labels && g.options.plugins.legend.labels.generateLabels;
    if (typeof generer !== 'function') continue;
    for (const entreeLegende of generer(g)) assert.equal(entreeLegende.fontColor, SOMBRE.color, `${nom} : ${entreeLegende.text}`);
  }
});
