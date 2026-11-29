'use strict';
// SPEC-0009 : règles de navigation d'ECR-007 (Vue Prestataire), règle ECR-006 RN-8 (retour depuis la fiche) et
// critères vérifiés sur la couche DOM, contre le faux DOM écrit à la main (ADR-0005). Chart.js est remplacé par un
// double, le temps par une horloge injectée. Points d'accroche : tests/js/README.md, sections « Vue Prestataire » et
// « Ouverture d'une vue depuis une autre vue ».
// Fonctionnalité non implémentée à l'écriture de ces tests : ils échouent tant que le code n'existe pas.

const test = require('node:test');
const assert = require('node:assert/strict');
const { FauxDocument, construireElement, visibles, texte, serialiser, choisir, cliquer, estVisible } = require('./faux_dom');
const { creerDoubleChart } = require('./double_chart');
const { affichage, moteur, creerHorloge, ligne, bloc, jh, ENTREES_NAVIGATION } = require('./outils');

const ILLISIBLES = 'Les données de cette page sont illisibles. Demandez un nouveau fichier à l’équipe qui le produit.';
const HOSTILE = '<img src=x onerror=alert(1)>';
const INFOBULLE = 'Ouvrir la fiche collaborateur';
const GRAPHIQUES = ['parents_prestataire', 'groupes_prestataire', 'categories_prestataire', 'evolution_prestataire'];

function norm(t) {
  return String(t).replace(/[\s  ]+/g, ' ').replace(/’/g, "'").trim();
}

const P = 'A.5.2.1';
const Q = 'A.5.0.0';
const B3 = '3 - Chaîne 3';
const PRESTA = (id, nom = `Prestataire, ${id}`) => ({ id_collaborateur: id, nom, est_prestataire: true });
const INTERNE = (id = 'a1', nom = 'Exemple, Alice') => ({ id_collaborateur: id, nom, est_prestataire: false });
const CDV3 = (valeurs) => ligne({ parent: B3, cdv: 3, groupe_activite: 'CDV', regroupement_departement: B3, ordre_regroupement: 3, ordre_parent: 3, ...valeurs });
const PIN = (valeurs) => ligne({ parent: 'PIN-1 Instance', cdv: null, groupe_activite: 'PIN', regroupement_departement: 'PIN', ordre_regroupement: 20, ordre_parent: 20, ...valeurs });
const PROJET = (code, libelle = `Projet ${code}`) => ({ activite: `${code} ${libelle}`, code_projet: code, cle_projet: code, categorie: 'Projets', libelle_projet: libelle });
const AUTRE = (activite) => ({ activite, categorie: 'Autres activités' });

/**
 * Table nominative : trois mois, deux pôles. p1 (prestataire) : août 4 JH (pôle P), septembre 6 JH (pôle Q) et 2 JH
 * (pôle P) ; en août, une ligne non prestataire de 3 JH dans le pôle Q (nom alors différent). p2 : septembre 1 JH.
 * Alice (a1, interne) : P26-104 en septembre, Réunion en août et en octobre.
 */
const TABLE = [
  CDV3({ ...PRESTA('p1', 'Prestataire, xyz_at_0001'), ...PROJET('P26-104'), annee_mois: '2026-08', pole: P, jh_interne: 0, jh_at: 4 }),
  CDV3({ ...PRESTA('p1', 'Prestataire, xyz_at_0001'), ...PROJET('P26-104'), annee_mois: '2026-09', pole: Q, jh_interne: 0, jh_at: 6 }),
  PIN({ ...PRESTA('p1', 'Prestataire, xyz_at_0001'), ...AUTRE('Réunion'), annee_mois: '2026-09', pole: P, jh_interne: 0, jh_at: 2 }),
  PIN({ ...INTERNE('p1', 'Ancien, Nom'), ...AUTRE('Veille'), annee_mois: '2026-08', pole: Q, jh_interne: 3 }),
  PIN({ ...PRESTA('p2', 'Prestataire, abc_at_0002'), ...AUTRE('Réunion'), annee_mois: '2026-09', pole: P, jh_interne: 0, jh_at: 1 }),
  CDV3({ ...INTERNE(), ...PROJET('P26-104'), annee_mois: '2026-09', pole: P, jh_interne: 5 }),
  PIN({ ...INTERNE(), ...AUTRE('Réunion'), annee_mois: '2026-08', pole: P, jh_interne: 2 }),
  PIN({ ...INTERNE(), ...AUTRE('Réunion'), annee_mois: '2026-10', pole: P, jh_interne: 1 }),
];

function versionPublique(table) {
  return table.map(({ id_collaborateur, nom, est_prestataire, rang_categorie, ...reste }) => reste);
}

function monter({ table = TABLE, version = 'nominatif', constructeursVues } = {}) {
  const document = new FauxDocument();
  document.body.append(construireElement(document, 'main', { id: 'application' }));
  const script = construireElement(document, 'script', { type: 'application/json', id: 'donnees' });
  script.textContent = bloc(table, { version });
  document.body.append(script);
  const graphiques = creerDoubleChart();
  const dependances = { moteur: moteur(), Chart: graphiques.Chart, ChartDataLabels: graphiques.ChartDataLabels, horloge: creerHorloge() };
  if (constructeursVues) dependances.constructeursVues = constructeursVues;
  affichage().demarrer(document, dependances);
  return { document, graphiques };
}

function entree(document, nom) {
  const e = visibles(document, `nav [data-vue="${nom}"]`)[0];
  assert.ok(e, `entrée de navigation ${nom} absente`);
  return e;
}

function allerA(document, nom) {
  cliquer(entree(document, nom));
}

function cliquerSansPropager(element) {
  try {
    cliquer(element);
  } catch {
    // L'erreur peut être relancée pour la console du navigateur (ECR-001 RN-5).
  }
}

function vueNommee(document, nom) {
  const contenus = visibles(document, `[data-vue-contenu="${nom}"]`);
  assert.equal(contenus.length, 1, `vue ${nom} affichée`);
  return contenus[0];
}

const vuePresta = (document) => vueNommee(document, 'prestataire');
const vueCollab = (document) => vueNommee(document, 'collaborateur');
const vueDep = (document) => vueNommee(document, 'departement');

function liste(vue, nom) {
  const selects = visibles(vue, `select[data-filtre="${nom}"]`);
  assert.equal(selects.length, 1, `filtre ${nom}`);
  return selects[0];
}

function monterPresta(options) {
  const page = monter(options);
  allerA(page.document, 'prestataire');
  return page;
}

function tuile(vue, nom) {
  const t = visibles(vue, `[data-tuile="${nom}"] [data-valeur]`)[0];
  assert.ok(t, `tuile ${nom}`);
  return norm(texte(t));
}

function regroupements(document, valeur) {
  const b = visibles(vuePresta(document), `button[data-regroupements="${valeur}"]`)[0];
  assert.ok(b, `bouton regroupements ${valeur}`);
  cliquer(b);
}

function lignesDetail(vue) {
  return visibles(vue, '[data-section="detail_prestataires"] tr[data-prestataire]').map((tr) => tr.getAttribute('data-prestataire'));
}

function lien(vue, id) {
  const l = visibles(vue, `[data-ouvrir-fiche="${id}"]`)[0];
  assert.ok(l, `lien vers la fiche de ${id}`);
  return l;
}

function enteteDetail(vue, colonne) {
  const th = visibles(vue, `[data-section="detail_prestataires"] th[data-colonne="${colonne}"]`)[0];
  assert.ok(th, `en-tête ${colonne}`);
  return th;
}

function cellule(tr, colonne) {
  const td = tr.querySelector(`td[data-colonne="${colonne}"]`);
  assert.ok(td, `cellule ${colonne}`);
  return td;
}

function ligneCroisement(vue, cle) {
  const tr = visibles(vue, `[data-section="croisement"] tr[data-projet="${cle}"]`)[0];
  assert.ok(tr, `ligne du croisement ${cle}`);
  return tr;
}

function retour(vue) {
  return visibles(vue, 'button[data-action="retour-prestataire"]')[0] || null;
}

function contientMessage(racine, message) {
  return [racine, ...racine.querySelectorAll('*')].some((e) => estVisible(e) && norm(e.textContent).includes(norm(message)));
}

function donneesGraphique(graphiques, nom) {
  const g = graphiques.graphique(nom);
  assert.ok(g, `graphique ${nom}`);
  return JSON.stringify(g.data);
}

function contenu(vue) {
  return vue.childNodes.map(serialiser).join('');
}

/** Filtres et tri de la Vue Prestataire : mois, pôle, « Hors CDV » ou autre, puis tri par Pôle OGUR. */
function regler(document, { periode = '2026-09', pole = P, perimetre = 'tous', tri = 'pole' } = {}) {
  choisir(liste(vuePresta(document), 'periode'), periode);
  choisir(liste(vuePresta(document), 'pole'), pole);
  regroupements(document, perimetre);
  if (tri) cliquer(enteteDetail(vuePresta(document), tri));
}

// --- ECR-001 — Coquille du site -------------------------------------------------------------------------

// SPEC-0009 CA-1
test('navigation nominative : six entrées, Vue Prestataire en dernier ; ouverture sur la Vue Département', () => {
  const { document } = monter();
  const entrees = visibles(document, 'nav [data-vue]');
  assert.deepEqual(entrees.map((e) => [texte(e), e.getAttribute('data-vue')]), ENTREES_NAVIGATION.nominatif);
  assert.equal(entrees[0].getAttribute('aria-current'), 'page');
  vueDep(document);
  assert.equal(visibles(document, '[data-vue-contenu="prestataire"]').length, 0);
});

// SPEC-0009 CA-2 (M-15)
test('page publique : ni entrée ni élément de la Vue Prestataire, et sa construction n’est jamais appelée', () => {
  const appels = [];
  const double = (nom) => () => {
    appels.push(nom);
    throw new Error(`construction de la vue ${nom}`);
  };
  for (const constructeursVues of [undefined, { prestataire: double('prestataire'), collaborateur: double('collaborateur') }]) {
    const { document } = monter({ table: versionPublique(TABLE), version: 'public', constructeursVues });
    for (const e of visibles(document, 'nav [data-vue]')) cliquerSansPropager(e);
    assert.deepEqual(visibles(document, 'nav [data-vue]').map((e) => texte(e)), ['Vue Département', 'Vue CDV', 'Vue Projet', 'Vue OBC']);
    assert.equal(
      document.querySelectorAll('[data-vue-contenu="prestataire"], [data-vue="prestataire"], [data-section="detail_prestataires"], [data-section="croisement"], [data-ouvrir-fiche], tr[data-prestataire]').length,
      0,
    );
    for (const nom of GRAPHIQUES) assert.equal(document.querySelectorAll(`canvas[data-graphique="${nom}"]`).length, 0, nom);
    assert.ok(!contientMessage(document.body, 'Vue Prestataire'));
    assert.ok(!contientMessage(document.body, 'Détail par prestataire'));
    assert.ok(!contientMessage(document.body, ILLISIBLES), 'aucune erreur');
  }
  assert.deepEqual(appels, [], 'fonction de construction jamais appelée en public');

  const temoin = monter({ constructeursVues: { prestataire: double('prestataire') } }).document;
  cliquerSansPropager(entree(temoin, 'prestataire'));
  assert.deepEqual(appels, ['prestataire']);
});

// --- ECR-007 — Vue Prestataire -----------------------------------------------------------------------------

// SPEC-0009 CA-7
test('les filtres et le tri de la Vue Prestataire n’altèrent pas les autres vues et sont retrouvés au retour', () => {
  const { document } = monter();
  const autres = {};
  for (const nom of ['departement', 'cdv', 'projet', 'obc', 'collaborateur']) {
    allerA(document, nom);
    autres[nom] = contenu(vueNommee(document, nom));
  }
  allerA(document, 'prestataire');
  regler(document, { perimetre: 'hors_cdv' });
  const avant = contenu(vuePresta(document));
  for (const nom of Object.keys(autres)) {
    allerA(document, nom);
    assert.equal(contenu(vueNommee(document, nom)), autres[nom], `${nom} inchangée`);
  }
  allerA(document, 'departement');
  allerA(document, 'prestataire');
  const vue = vuePresta(document);
  assert.equal(liste(vue, 'periode').value, '2026-09');
  assert.equal(liste(vue, 'pole').value, P);
  assert.equal(visibles(vue, 'button[data-regroupements="hors_cdv"]')[0].getAttribute('aria-pressed'), 'true');
  assert.equal(contenu(vue), avant, 'filtres et tri retrouvés');
});

// SPEC-0009 CA-4
test('boutons Regroupements de la Vue Prestataire : « Tous » (pressé à l’ouverture), « CDV numérotées », « Hors CDV », sans « 1-9 »', () => {
  const { document } = monterPresta();
  const boutons = visibles(vuePresta(document), 'button[data-regroupements]');
  assert.deepEqual(boutons.map((b) => norm(texte(b))), ['Tous', 'CDV numérotées', 'Hors CDV']);
  assert.deepEqual(boutons.map((b) => b.getAttribute('aria-pressed') === 'true'), [true, false, false]);
  for (const b of boutons) assert.doesNotMatch(texte(b), /1-9/);
});

// SPEC-0009 CA-18 (couche DOM) et ECR-007 RN-3
test('tri du détail : Prestataire croissant puis inversé, Nombre de projets et JH décroissants ; CDV / rattachement principal non triable ; aucune ligne dépliable', () => {
  const { document } = monterPresta();
  assert.deepEqual(lignesDetail(vuePresta(document)), ['p1', 'p2'], 'JH décroissant à l’état initial');
  cliquer(enteteDetail(vuePresta(document), 'nom'));
  assert.deepEqual(lignesDetail(vuePresta(document)), ['p2', 'p1'], 'abc_at_0002 avant xyz_at_0001');
  cliquer(enteteDetail(vuePresta(document), 'nom'));
  assert.deepEqual(lignesDetail(vuePresta(document)), ['p1', 'p2']);
  cliquer(enteteDetail(vuePresta(document), 'total'));
  assert.deepEqual(lignesDetail(vuePresta(document)), ['p1', 'p2'], 'premier clic sur JH : décroissant');
  cliquer(enteteDetail(vuePresta(document), 'total'));
  assert.deepEqual(lignesDetail(vuePresta(document)), ['p2', 'p1']);
  cliquer(enteteDetail(vuePresta(document), 'projets'));
  assert.deepEqual(lignesDetail(vuePresta(document)), ['p1', 'p2'], 'premier clic sur Nombre de projets : décroissant');
  cliquer(enteteDetail(vuePresta(document), 'pole'));
  assert.deepEqual(lignesDetail(vuePresta(document)), ['p1', 'p2'], 'premier clic sur Pôle OGUR : croissant (A.5.0.0, … avant A.5.2.1)');
  for (const colonne of ['nom', 'pole', 'projets', 'total']) assert.ok(enteteDetail(vuePresta(document), colonne).hasAttribute('data-tri'), colonne);
  assert.ok(!enteteDetail(vuePresta(document), 'rattachement').hasAttribute('data-tri'));
  const avant = contenu(vuePresta(document));
  cliquer(enteteDetail(vuePresta(document), 'rattachement'));
  assert.equal(contenu(vuePresta(document)), avant, 'en-tête non triable : sans effet');
  for (const tr of visibles(vuePresta(document), '[data-section="detail_prestataires"] tr[data-prestataire]')) {
    cliquer(cellule(tr, 'pole'));
    assert.notEqual(tr.getAttribute('aria-expanded'), 'true');
  }
  assert.equal(contenu(vuePresta(document)), avant, 'aucune ligne ne se déplie');
  assert.equal(entree(document, 'prestataire').getAttribute('aria-current'), 'page');
});

// SPEC-0009 CA-20 (formats affichés)
test('croisement : Total JH, JH prestataires et part affichés au format du site', () => {
  const { document } = monterPresta();
  const tr = ligneCroisement(vuePresta(document), 'P26-104');
  // Tous les mois, tous les pôles : 4 + 6 (p1) + 5 (Alice) = 15 JH, dont 10 de prestataire.
  assert.equal(norm(texte(cellule(tr, 'total'))), norm(jh(15)));
  assert.equal(norm(texte(cellule(tr, 'jh_prestataires'))), norm(jh(10)));
  assert.equal(norm(texte(cellule(tr, 'part'))), '67 %');
});

// SPEC-0009 CA-23
test('cellules Projet et CDV / rattachement du croisement : texte complet en infobulle', () => {
  const { document } = monterPresta();
  const tr = ligneCroisement(vuePresta(document), 'P26-104');
  assert.equal(cellule(tr, 'projet').getAttribute('title'), 'Projet P26-104');
  assert.equal(cellule(tr, 'rattachement').getAttribute('title'), 'CDV 3');
  assert.ok(norm(texte(cellule(tr, 'projet'))).includes('Projet P26-104'));
});

// SPEC-0009 CA-28 (M-16)
test('libellés hostiles (nom de prestataire, libellé de projet) affichés comme du texte ; aucun élément img', () => {
  const table = [CDV3({ ...PRESTA('p1', HOSTILE), ...PROJET('P26-104', HOSTILE), jh_at: 2, jh_interne: 0 })];
  const { document } = monterPresta({ table });
  assert.ok(texte(lien(vuePresta(document), 'p1')).includes(HOSTILE));
  const tr = ligneCroisement(vuePresta(document), 'P26-104');
  assert.ok(texte(cellule(tr, 'projet')).includes(HOSTILE));
  assert.equal(cellule(tr, 'projet').getAttribute('title'), HOSTILE);
  assert.equal(document.querySelectorAll('img').length, 0);
});

// SPEC-0009 CA-29 (couche DOM)
test('le lien d’un prestataire porte son nom affiché tel quel, suivi de « → »', () => {
  const { document } = monterPresta();
  const tr = visibles(vuePresta(document), '[data-section="detail_prestataires"] tr[data-prestataire="p1"]')[0];
  assert.equal(norm(texte(lien(vuePresta(document), 'p1'))).replace(/\s*→$/, ''), 'Prestataire, xyz_at_0001');
  assert.ok(/^Prestataire, xyz_at_0001 ?→$/.test(norm(texte(cellule(tr, 'nom')))), texte(cellule(tr, 'nom')));
});

// SPEC-0009 CA-31
test('libellés : titres, tuiles, en-têtes du croisement et infobulle du lien', () => {
  const { document } = monterPresta();
  const vue = vuePresta(document);
  for (const titre of [
    'Répartition par regroupement',
    "Répartition par groupe d'activité",
    'Répartition Projets / Activités projets terminés / Autres activités',
    'Évolution mensuelle',
    'Détail par prestataire',
    'Croisement prestataire × projet',
  ]) {
    assert.ok(contientMessage(vue, titre), titre);
  }
  const libelles = Object.fromEntries(
    ['prestataires', 'total_jh', 'projets_suivis', 'part_departement'].map((t) => [t, norm(texte(visibles(vue, `[data-tuile="${t}"] [data-libelle]`)[0]))]),
  );
  assert.deepEqual(libelles, { prestataires: 'Prestataires distincts', total_jh: 'Total JH', projets_suivis: 'Projets suivis', part_departement: 'Part du département' });
  assert.deepEqual(
    visibles(vue, '[data-section="croisement"] th[data-colonne]').map((th) => norm(texte(th))),
    ['Code', 'Projet', 'CDV / rattachement', 'Total JH', 'JH prestataires', 'Part prestataires'],
  );
  assert.equal(visibles(vue, '[data-section="croisement"] th[data-tri]').length, 0, 'en-têtes du croisement non triables');
  assert.equal(lien(vue, 'p1').getAttribute('title'), INFOBULLE);
});

// SPEC-0009 section 4 : les tuiles ne sont pas cliquables.
test('cliquer une tuile de la Vue Prestataire est sans effet', () => {
  const { document } = monterPresta();
  const avant = contenu(vuePresta(document));
  for (const t of visibles(vuePresta(document), '[data-tuile]')) cliquer(t);
  assert.equal(contenu(vuePresta(document)), avant);
});

// ECR-007 RN-1
test('changer la période ou le pôle : tout recalculé ; le pôle recalcule l’évolution, pas la période ; tri conservé', () => {
  const { document, graphiques } = monterPresta();
  cliquer(enteteDetail(vuePresta(document), 'nom'));
  const evolution = donneesGraphique(graphiques, 'evolution_prestataire');
  const parents = donneesGraphique(graphiques, 'parents_prestataire');
  const indication = norm(texte(visibles(vuePresta(document), '[data-indication]')[0]));
  choisir(liste(vuePresta(document), 'periode'), '2026-09');
  assert.equal(tuile(vuePresta(document), 'total_jh'), norm(jh(9)));
  assert.equal(donneesGraphique(graphiques, 'evolution_prestataire'), evolution, 'la période ne change pas l’évolution');
  assert.notEqual(donneesGraphique(graphiques, 'parents_prestataire'), parents);
  assert.notEqual(norm(texte(visibles(vuePresta(document), '[data-indication]')[0])), indication);
  assert.deepEqual(lignesDetail(vuePresta(document)), ['p2', 'p1'], 'tri par nom conservé');
  choisir(liste(vuePresta(document), 'pole'), P);
  assert.equal(tuile(vuePresta(document), 'total_jh'), norm(jh(3)));
  assert.notEqual(donneesGraphique(graphiques, 'evolution_prestataire'), evolution, 'le pôle recalcule l’évolution');
  assert.deepEqual(lignesDetail(vuePresta(document)), ['p2', 'p1']);
  assert.equal(entree(document, 'prestataire').getAttribute('aria-current'), 'page');
});

// ECR-007 RN-2
test('changer le périmètre de regroupements : tout recalculé, évolution comprise ; tri conservé', () => {
  const { document, graphiques } = monterPresta();
  cliquer(enteteDetail(vuePresta(document), 'nom'));
  const evolution = donneesGraphique(graphiques, 'evolution_prestataire');
  regroupements(document, 'hors_cdv');
  const vue = vuePresta(document);
  assert.equal(visibles(vue, 'button[data-regroupements="hors_cdv"]')[0].getAttribute('aria-pressed'), 'true');
  assert.equal(tuile(vue, 'total_jh'), norm(jh(3)));
  assert.notEqual(donneesGraphique(graphiques, 'evolution_prestataire'), evolution);
  assert.deepEqual(lignesDetail(vue), ['p2', 'p1']);
  assert.equal(visibles(vue, '[data-section="croisement"] tr[data-projet]').length, 0, 'P26-104 n’est saisi que sous une CDV');
});

// ECR-007 RN-5
test('clic sur une entrée de légende : série ou part masquée puis réaffichée, tuiles et tableaux inchangés', () => {
  const { document, graphiques } = monterPresta();
  for (const nom of GRAPHIQUES) {
    const avant = contenu(vuePresta(document));
    graphiques.cliquerLegende(graphiques.graphique(nom), 0);
    assert.equal(graphiques.estVisible(graphiques.graphique(nom), 0), false, `${nom} : masquée`);
    assert.equal(contenu(vuePresta(document)), avant, `${nom} : tuiles et tableaux inchangés`);
    graphiques.cliquerLegende(graphiques.graphique(nom), 0);
    assert.equal(graphiques.estVisible(graphiques.graphique(nom), 0), true, `${nom} : réaffichée`);
  }
});

// SPEC-0009 CA-11 (couche DOM : une seule série)
test('répartition par regroupement : une seule série', () => {
  const { graphiques } = monterPresta();
  assert.equal(graphiques.graphique('parents_prestataire').data.datasets.length, 1);
});

// --- Ouverture de la fiche et retour (SPEC-0009 section 8) -------------------------------------------------------

// ECR-007 RN-4
test('clic sur le nom d’un prestataire : Vue Collaborateur active, prestataire et période choisis, bouton de retour ; la Vue Prestataire garde son état', () => {
  const { document } = monterPresta();
  regler(document, { pole: P });
  const avant = contenu(vuePresta(document));
  cliquer(lien(vuePresta(document), 'p1'));
  assert.equal(entree(document, 'collaborateur').getAttribute('aria-current'), 'page');
  assert.equal(visibles(document, '[data-vue-contenu="prestataire"]').length, 0);
  const vue = vueCollab(document);
  assert.equal(liste(vue, 'collaborateur').value, 'p1');
  assert.equal(liste(vue, 'periode').value, '2026-09');
  assert.ok(retour(vue), 'bouton « ← Retour à la vue Prestataire »');
  assert.equal(norm(texte(retour(vue))), '← Retour à la vue Prestataire');
  allerA(document, 'prestataire');
  assert.equal(contenu(vuePresta(document)), avant);
});

// SPEC-0009 CA-24
test('fiche ouverte depuis la Vue Prestataire (Août 2026, pôle A.5.2.1) : identique au choix dans la liste, toutes ses lignes', () => {
  const depuis = monterPresta();
  choisir(liste(vuePresta(depuis.document), 'periode'), '2026-08');
  choisir(liste(vuePresta(depuis.document), 'pole'), P);
  cliquer(lien(vuePresta(depuis.document), 'p1'));
  assert.equal(entree(depuis.document, 'collaborateur').getAttribute('aria-current'), 'page');
  const vue = vueCollab(depuis.document);
  assert.equal(liste(vue, 'collaborateur').value, 'p1');
  assert.equal(liste(vue, 'periode').value, '2026-08');
  // Août : 4 JH de prestataire dans le pôle P et 3 JH non prestataire dans le pôle Q.
  assert.equal(norm(texte(visibles(vue, '[data-tuile="total_jh"] [data-valeur]')[0])), norm(jh(7)));

  const choisie = monter();
  allerA(choisie.document, 'collaborateur');
  choisir(liste(vueCollab(choisie.document), 'periode'), '2026-08');
  choisir(liste(vueCollab(choisie.document), 'collaborateur'), 'p1');
  // Seul le bouton de retour distingue les deux fiches.
  const sansRetour = (v) => contenu(v).replace(/<BUTTON[^>]*retour-prestataire[\s\S]*?<\/BUTTON>/g, '');
  assert.equal(sansRetour(vue), sansRetour(vueCollab(choisie.document)));
  for (const nom of ['evolution_collaborateur', 'parents_collaborateur', 'categories_collaborateur']) {
    assert.equal(donneesGraphique(depuis.graphiques, nom), donneesGraphique(choisie.graphiques, nom), nom);
  }
});

// SPEC-0009 CA-30 (fiche)
test('la fiche d’une personne dont une seule ligne est de prestataire porte sur toutes ses lignes', () => {
  const table = [
    PIN({ ...PRESTA('p3', 'Prestataire, p3'), annee_mois: '2026-09', jh_interne: 0, jh_at: 4 }),
    PIN({ ...INTERNE('p3', 'Exemple, Paula'), annee_mois: '2026-10', jh_interne: 6 }),
  ];
  const { document } = monterPresta({ table });
  const tr = visibles(vuePresta(document), '[data-section="detail_prestataires"] tr[data-prestataire="p3"]')[0];
  assert.equal(norm(texte(cellule(tr, 'total'))), norm(jh(4)));
  cliquer(lien(vuePresta(document), 'p3'));
  assert.equal(norm(texte(visibles(vueCollab(document), '[data-tuile="total_jh"] [data-valeur]')[0])), norm(jh(10)));
});

// SPEC-0009 CA-25
test('bouton de retour : affiché sur la fiche ouverte depuis la Vue Prestataire, gardé après un changement de période ; il rouvre la Vue Prestataire inchangée', () => {
  const { document } = monterPresta();
  regler(document, { perimetre: 'cdv', pole: Q });
  const avant = contenu(vuePresta(document));
  cliquer(lien(vuePresta(document), 'p1'));
  choisir(liste(vueCollab(document), 'periode'), '2026-08');
  assert.ok(retour(vueCollab(document)), 'toujours affiché après un changement de période');
  cliquer(retour(vueCollab(document)));
  assert.equal(entree(document, 'prestataire').getAttribute('aria-current'), 'page');
  assert.equal(contenu(vuePresta(document)), avant, 'filtres et tri inchangés');
});

// SPEC-0009 CA-26
test('bouton de retour absent : fiche ouverte depuis le classement, fiche choisie dans la liste, autre collaborateur choisi', () => {
  const classement = monter();
  cliquer(visibles(vueDep(classement.document), '[data-section="classement"] tr[data-collaborateur="p1"]')[0]);
  assert.equal(retour(vueCollab(classement.document)), null, 'depuis le classement');

  const listeSeule = monter();
  allerA(listeSeule.document, 'collaborateur');
  choisir(liste(vueCollab(listeSeule.document), 'collaborateur'), 'p1');
  assert.equal(retour(vueCollab(listeSeule.document)), null, 'choisie dans la liste');

  const autre = monterPresta();
  cliquer(lien(vuePresta(autre.document), 'p1'));
  assert.ok(retour(vueCollab(autre.document)));
  choisir(liste(vueCollab(autre.document), 'collaborateur'), 'a1');
  assert.equal(retour(vueCollab(autre.document)), null, 'autre collaborateur choisi');

  // Section 8 : il disparaît aussi quand la fiche est ensuite ouverte depuis une autre vue.
  const ensuite = monterPresta();
  cliquer(lien(vuePresta(ensuite.document), 'p1'));
  allerA(ensuite.document, 'departement');
  cliquer(visibles(vueDep(ensuite.document), '[data-section="classement"] tr[data-collaborateur="p1"]')[0]);
  assert.equal(retour(vueCollab(ensuite.document)), null, 'fiche rouverte depuis le classement');
});

// SPEC-0009 CA-32
test('bouton de retour : gardé après un passage par la Vue Département et un retour par la navigation ; absent après l’option initiale', () => {
  const { document } = monterPresta();
  cliquer(lien(vuePresta(document), 'p1'));
  allerA(document, 'departement');
  allerA(document, 'collaborateur');
  assert.ok(retour(vueCollab(document)), 'toujours affiché');
  choisir(liste(vueCollab(document), 'collaborateur'), '');
  assert.equal(retour(vueCollab(document)), null);
});

// ECR-006 RN-8
test('clic sur « ← Retour à la vue Prestataire » : Vue Prestataire active dans son état ; la Vue Collaborateur garde sa fiche', () => {
  const { document } = monterPresta();
  regler(document, { perimetre: 'hors_cdv' });
  const avant = contenu(vuePresta(document));
  cliquer(lien(vuePresta(document), 'p2'));
  const fiche = contenu(vueCollab(document));
  cliquer(retour(vueCollab(document)));
  assert.equal(entree(document, 'prestataire').getAttribute('aria-current'), 'page');
  assert.notEqual(entree(document, 'collaborateur').getAttribute('aria-current'), 'page');
  assert.equal(visibles(document, '[data-vue-contenu="collaborateur"]').length, 0);
  assert.equal(contenu(vuePresta(document)), avant);
  allerA(document, 'collaborateur');
  assert.equal(liste(vueCollab(document), 'collaborateur').value, 'p2');
  assert.equal(contenu(vueCollab(document)), fiche, 'la Vue Collaborateur garde sa fiche (bouton compris)');
});
