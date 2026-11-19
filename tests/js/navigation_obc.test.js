'use strict';
// SPEC-0007 : règles de navigation d'ECR-005 (Vue OBC), donnée `vues` d'ECR-001 et critères vérifiés sur la couche
// DOM, contre le faux DOM écrit à la main (ADR-0005). Chart.js est remplacé par un double, le temps par une horloge
// injectée. Points d'accroche : tests/js/README.md, section « Vue OBC ».
// Fonctionnalité non implémentée à l'écriture de ces tests : ils échouent tant que le code n'existe pas.

const test = require('node:test');
const assert = require('node:assert/strict');
const { FauxDocument, construireElement, visibles, texte, serialiser, choisir, cliquer, estVisible } = require('./faux_dom');
const { creerDoubleChart } = require('./double_chart');
const { affichage, moteur, creerHorloge, ligne, bloc, jh, META, ENTREES_NAVIGATION } = require('./outils');

function norm(t) {
  return String(t).replace(/[\s  ]+/g, ' ').replace(/’/g, "'").replace(/−/g, '-').trim();
}

const P = 'A.5.2.1';
const Q = 'A.5.0.0';
const HS = 'Hors Socle';
const DISPONIBLE_CUMUL = 'Disponible uniquement en vue cumulée (sélectionnez « Tous les mois » pour l’afficher).';
const MENTION_NON_PUBLIES = 'Les mois non publiés comptent comme des mois sans saisie dans la prévision, les écarts et la projection.';

function O(poste, valeurs = {}) {
  return ligne({
    annee_mois: '2026-09',
    pole: P,
    objet_cout: poste === HS ? 'P26-104' : poste,
    classification: poste === HS ? HS : '',
    poste_obc: poste,
    jh_interne: 0,
    jh_at: 0,
    ...valeurs,
  });
}

const budgete = (poste, interne, at) => ({ poste_obc: poste, libelle: poste, budgete: true, hors_socle: false, budget_interne: interne, budget_at: at, budget_total: interne + at });
const nonBudgete = (poste) => ({ poste_obc: poste, libelle: poste, budgete: false, hors_socle: false, budget_interne: null, budget_at: null, budget_total: null });
const HORS_SOCLE_REF = { poste_obc: HS, libelle: 'Projets hors socle', budgete: false, hors_socle: true, budget_interne: null, budget_at: null, budget_total: null };
const POSTES = [budgete('ARCURB', 100, 20), budgete('ISGOVE', 60, 0), nonBudgete('OPESEC'), HORS_SOCLE_REF];
const BASE = { annee_reference: 2026, mois_ecoules: 9, mois_restants: 3 };

/** Jeu OBC de SPEC-0007, sur juillet à septembre, deux pôles (Q : ISGOVE 8 JH en septembre). */
const JEU = [
  O('ARCURB', { annee_mois: '2026-07', jh_interne: 33, jh_at: 9 }),
  O('ARCURB', { annee_mois: '2026-09', jh_interne: 12 }),
  O('ISGOVE', { annee_mois: '2026-08', jh_interne: 22 }),
  O('ISGOVE', { annee_mois: '2026-09', pole: Q, jh_interne: 8 }),
  O('OPESEC', { annee_mois: '2026-08', jh_interne: 5 }),
  O(HS, { annee_mois: '2026-08', jh_interne: 30 }),
  O(HS, { annee_mois: '2026-09', jh_interne: 10 }),
];

function indicateurs(base = BASE) {
  return { dernier_mois: base ? `2026-${String(base.mois_ecoules).padStart(2, '0')}` : '', lignes_projet: [], planif_sans_saisie: { nombre: 0, lignes: [] }, base_projection_obc: base };
}

function versionPublique(table) {
  return table.map(({ id_collaborateur, nom, est_prestataire, ...reste }) => reste);
}

function monter({ table = JEU, version = 'nominatif', effectifs = [], postes = POSTES, base = BASE, meta = META, fenetre } = {}) {
  const document = new FauxDocument();
  if (fenetre) document.defaultView = fenetre;
  document.body.append(construireElement(document, 'main', { id: 'application' }));
  const script = construireElement(document, 'script', { type: 'application/json', id: 'donnees' });
  script.textContent = bloc(table, { version, effectifs, indicateurs: indicateurs(base), postes_obc: postes, meta });
  document.body.append(script);
  const graphiques = creerDoubleChart();
  affichage().demarrer(document, { moteur: moteur(), Chart: graphiques.Chart, ChartDataLabels: graphiques.ChartDataLabels, horloge: creerHorloge() });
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

function monterObc(options) {
  const page = monter(options);
  allerA(page.document, 'obc');
  return page;
}

function vueObc(document) {
  const contenus = visibles(document, '[data-vue-contenu="obc"]');
  assert.equal(contenus.length, 1, 'Vue OBC affichée');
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

function filtrer(document, nom, valeur) {
  choisir(liste(vueObc(document), nom), valeur);
}

function tuile(vue, nom) {
  return norm(texte(visibles(vue, `[data-tuile="${nom}"] [data-valeur]`)[0]));
}

function libelleTuile(vue, nom) {
  return norm(texte(visibles(vue, `[data-tuile="${nom}"] [data-libelle]`)[0]));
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

function tableau(vue) {
  return visibles(vue, 'tr[data-poste]').map((tr) => tr.getAttribute('data-poste'));
}

const GRAPHIQUES = ['consomme_vs_prevision', 'projection', 'evolution_obc'];

// --- ECR-001 — Coquille du site ---------------------------------------------------------------------

// SPEC-0007 CA-29
// ECR-001 : donnée `vues` (révisions SPEC-0006 à SPEC-0009) — six entrées en nominatif, quatre en public.
test('la navigation contient Vue Département, Vue CDV, Vue Projet puis Vue OBC (puis Collaborateur et Prestataire en nominatif) ; ouverture sur la Vue Département', () => {
  for (const version of ['nominatif', 'public']) {
    const table = version === 'public' ? versionPublique(JEU) : JEU;
    const { document } = monter({ table, version });
    const entrees = visibles(document, 'nav [data-vue]');
    assert.deepEqual(entrees.slice(0, 4).map((e) => texte(e)), ['Vue Département', 'Vue CDV', 'Vue Projet', 'Vue OBC'], version);
    assert.deepEqual(entrees.map((e) => [texte(e), e.getAttribute('data-vue')]), ENTREES_NAVIGATION[version], version);
    for (const e of entrees) {
      assert.equal(e.hasAttribute('disabled'), false);
      assert.notEqual(e.getAttribute('aria-disabled'), 'true');
    }
    assert.equal(entrees[0].getAttribute('aria-current'), 'page');
    vueDep(document);
    assert.equal(visibles(document, '[data-vue-contenu="obc"]').length, 0, `${version} : Vue OBC non affichée à l'ouverture`);
  }
});

// ECR-001 RN-2
test('Vue OBC : première visite dans l’état initial, entrée active ; au retour, ses filtres sont retrouvés', () => {
  const { document } = monter();
  allerA(document, 'obc');
  assert.equal(entree(document, 'obc').getAttribute('aria-current'), 'page');
  assert.equal(visibles(document, '[data-vue-contenu="departement"]').length, 0, 'une seule vue affichée');
  filtrer(document, 'periode', '2026-08');
  filtrer(document, 'pole', P);
  const avant = contenu(vueObc(document));
  allerA(document, 'departement');
  allerA(document, 'obc');
  const vue = vueObc(document);
  assert.equal(liste(vue, 'periode').value, '2026-08');
  assert.equal(liste(vue, 'pole').value, P);
  assert.equal(contenu(vue), avant);
});

// --- ECR-005 — Vue OBC ------------------------------------------------------------------------------

// SPEC-0007 CA-3
// SPEC-0007 CA-35 (couche DOM)
test('première visite : tous les mois (cumulé), tous les pôles ; titre avec l’année, entrée « Vue OBC »', () => {
  const { document } = monterObc();
  const vue = vueObc(document);
  for (const [nom, libelle] of [['periode', 'Tous les mois (cumulé)'], ['pole', 'Tous les pôles OGUR']]) {
    const l = liste(vue, nom);
    assert.equal(l.value, '', nom);
    assert.equal(norm(texte(l.options[l.selectedIndex])), libelle, nom);
  }
  assert.equal(norm(texte(visibles(vue, '[data-titre-vue]')[0])), 'État du consommé par OBC — 2026');
  assert.equal(texte(entree(document, 'obc')), 'Vue OBC');
  assert.equal(tuile(vue, 'consomme_suivi'), norm(jh(84)));
  const vide = monterObc({ table: [], base: null }).document;
  assert.equal(norm(texte(visibles(vueObc(vide), '[data-titre-vue]')[0])), 'État du consommé par OBC');
});

// ECR-005 RN-1
test('changer la période : tuiles (sauf Budget), graphiques, tableau et indication recalculés ; projection remplacée puis rétablie', () => {
  const { document, graphiques } = monterObc();
  const avant = { cv: donneesGraphique(graphiques, 'consomme_vs_prevision'), evolution: donneesGraphique(graphiques, 'evolution_obc') };
  const tableauAvant = visibles(vueObc(document), 'tr[data-poste]').map(serialiser).join('');
  assert.equal(libelleTuile(vueObc(document), 'prevision'), 'Prévision au rythme (9/12 mois)');
  assert.ok(contientMessage(vueObc(document), 'Chiffres cumulés sur les 3 mois disponibles.'));

  filtrer(document, 'periode', '2026-09');
  let vue = vueObc(document);
  assert.equal(libelleTuile(vue, 'prevision'), 'Prévision (1/12 du budget annuel)');
  assert.equal(tuile(vue, 'prevision'), norm(jh(15)));
  assert.equal(tuile(vue, 'budget_total'), norm(jh(180)));
  assert.equal(tuile(vue, 'consomme_suivi'), norm(jh(20)));
  assert.ok(contientMessage(vue, 'Chiffres du mois sélectionné uniquement.'));
  assert.notEqual(donneesGraphique(graphiques, 'consomme_vs_prevision'), avant.cv);
  assert.notEqual(donneesGraphique(graphiques, 'evolution_obc'), avant.evolution);
  assert.notEqual(visibles(vue, 'tr[data-poste]').map(serialiser).join(''), tableauAvant);
  assert.ok(contientMessage(vue, DISPONIBLE_CUMUL), 'message de disponibilité de la projection');
  assert.equal(visibles(vue, 'canvas[data-graphique="projection"]').length, 0, 'graphique de projection remplacé');

  filtrer(document, 'periode', '');
  vue = vueObc(document);
  assert.ok(!contientMessage(vue, DISPONIBLE_CUMUL));
  assert.equal(visibles(vue, 'canvas[data-graphique="projection"]').length, 1, 'projection rétablie en cumul');
  assert.equal(libelleTuile(vue, 'prevision'), 'Prévision au rythme (9/12 mois)');
});

// ECR-005 RN-1 (mention des mois non publiés)
test('en public, la mention des mois non publiés disparaît pour un mois isolé et revient en cumul', () => {
  const meta = { ...META, periode: { premier: '2026-06', dernier: '2026-08' }, mois_non_publies: ['2026-07'] };
  const table = versionPublique([O('ARCURB', { annee_mois: '2026-06', jh_interne: 2 }), O('ARCURB', { annee_mois: '2026-08', jh_interne: 3 })]);
  const { document } = monterObc({ table, version: 'public', meta, base: { annee_reference: 2026, mois_ecoules: 8, mois_restants: 4 } });
  assert.ok(contientMessage(vueObc(document), MENTION_NON_PUBLIES));
  filtrer(document, 'periode', '2026-08');
  assert.ok(!contientMessage(vueObc(document), MENTION_NON_PUBLIES));
  filtrer(document, 'periode', '');
  assert.ok(contientMessage(vueObc(document), MENTION_NON_PUBLIES));
});

// ECR-005 RN-2
test('changer le pôle recalcule tout sauf le Budget annuel validé, projection comprise', () => {
  const { document, graphiques } = monterObc();
  const avant = Object.fromEntries(GRAPHIQUES.map((n) => [n, donneesGraphique(graphiques, n)]));
  filtrer(document, 'pole', Q);
  const vue = vueObc(document);
  assert.equal(tuile(vue, 'consomme_suivi'), norm(jh(8)));
  assert.equal(tuile(vue, 'hors_socle'), norm(jh(0)));
  assert.equal(tuile(vue, 'budget_total'), norm(jh(180)));
  for (const n of GRAPHIQUES) assert.notEqual(donneesGraphique(graphiques, n), avant[n], `${n} recalculé`);
  assert.deepEqual(tableau(vue), ['ISGOVE', 'ARCURB']);
});

// ECR-005 RN-3
test('cliquer une entrée de légende masque puis réaffiche la série, sans toucher tuiles ni tableau', () => {
  const { document, graphiques } = monterObc();
  for (const nom of GRAPHIQUES) {
    const avant = serialiser(vueObc(document));
    graphiques.cliquerLegende(graphiques.graphique(nom), 0);
    assert.equal(graphiques.estVisible(graphiques.graphique(nom), 0), false, `${nom} : masquée`);
    assert.equal(serialiser(vueObc(document)), avant, `${nom} : tuiles et tableau inchangés`);
    graphiques.cliquerLegende(graphiques.graphique(nom), 0);
    assert.equal(graphiques.estVisible(graphiques.graphique(nom), 0), true, `${nom} : réaffichée`);
  }
});

// SPEC-0007 CA-5
test('les filtres de la Vue OBC et ceux des autres vues sont indépendants', () => {
  const { document } = monter();
  const depAvant = contenu(vueDep(document));
  allerA(document, 'obc');
  filtrer(document, 'periode', '2026-09');
  filtrer(document, 'pole', P);
  const obcApres = contenu(vueObc(document));
  allerA(document, 'departement');
  assert.equal(liste(vueDep(document), 'periode').value, '');
  assert.equal(contenu(vueDep(document)), depAvant);
  choisir(liste(vueDep(document), 'periode'), '2026-08');
  choisir(liste(vueDep(document), 'pole'), Q);
  allerA(document, 'obc');
  const vue = vueObc(document);
  assert.equal(liste(vue, 'periode').value, '2026-09');
  assert.equal(liste(vue, 'pole').value, P);
  assert.equal(contenu(vue), obcApres);
});

// SPEC-0007 CA-17 (couche DOM)
test('tableau : postes triés puis la section « Projets hors socle » ; ni en-tête triable ni ligne dépliable', () => {
  const { document } = monterObc();
  const vue = vueObc(document);
  assert.deepEqual(tableau(vue), ['ARCURB', 'ISGOVE', 'OPESEC', HS]);
  const section = visibles(vue, '[data-section="hors_socle"]')[0];
  assert.ok(section, 'en-tête de section Projets hors socle');
  assert.equal(norm(texte(section)), 'Projets hors socle');
  assert.equal(visibles(vue, 'th[data-tri]').length, 0);
  assert.equal(visibles(vue, '[data-chevron], tr[aria-expanded]').length, 0);
  const avant = serialiser(vue);
  for (const tr of visibles(vue, 'tr[data-poste]')) cliquer(tr);
  for (const th of visibles(vue, 'th')) cliquer(th);
  assert.equal(serialiser(vueObc(document)), avant);
});

// SPEC-0007 CA-10 et CA-15 (couche DOM)
test('sur le canvas : Consommé #006FB8 / #056B7D ; projection Interne réel #006FB8, Externe (AT) réel #00A97A', () => {
  const { graphiques } = monterObc();
  const cv = graphiques.graphique('consomme_vs_prevision');
  assert.deepEqual([...cv.data.labels], ['ARCURB', 'ISGOVE', 'Projets hors socle']);
  const consomme = cv.data.datasets.find((d) => d.label === 'Consommé');
  assert.ok(consomme, 'série Consommé');
  const couleurs = Array.isArray(consomme.backgroundColor) ? consomme.backgroundColor : [consomme.backgroundColor, consomme.backgroundColor, consomme.backgroundColor];
  assert.deepEqual(couleurs.map((c) => String(c).toUpperCase()), ['#006FB8', '#006FB8', '#056B7D']);
  const projection = graphiques.graphique('projection');
  assert.deepEqual([...projection.data.labels], ['ARCURB', 'ISGOVE', 'Projets hors socle']);
  assert.deepEqual(projection.data.datasets.map((d) => d.label), ['Interne réel', 'Externe (AT) réel', 'Interne projeté', 'Externe (AT) projeté']);
  assert.equal(String(projection.data.datasets[0].backgroundColor).toUpperCase(), '#006FB8');
  assert.equal(String(projection.data.datasets[1].backgroundColor).toUpperCase(), '#00A97A');
});

// SPEC-0007 CA-33 — M-16
test('un objet de coût hostile s’affiche comme du texte dans le tableau, l’axe des graphiques et les infobulles', () => {
  const hostile = '<img src=x onerror=alert(1)>';
  const postes = [budgete(hostile, 10, 0), HORS_SOCLE_REF];
  const { document, graphiques } = monterObc({ table: [O(hostile, { jh_interne: 4 })], postes });
  const vue = vueObc(document);
  const tr = visibles(vue, 'tr[data-poste]').find((e) => e.getAttribute('data-poste') === hostile);
  assert.ok(tr, 'ligne du poste hostile');
  assert.ok(tr.querySelectorAll('td, th').some((td) => td.textContent === hostile), 'cellule : texte tel quel');
  for (const nom of GRAPHIQUES) {
    const g = graphiques.graphique(nom);
    assert.ok([...g.data.labels].includes(hostile), `${nom} : axe`);
    const titre = g.options && g.options.plugins && g.options.plugins.tooltip && g.options.plugins.tooltip.callbacks && g.options.plugins.tooltip.callbacks.title;
    if (typeof titre === 'function') {
      const rang = g.data.labels.indexOf(hostile);
      const element = { label: hostile, dataIndex: rang, datasetIndex: 0, chart: g, dataset: g.data.datasets[0], raw: g.data.datasets[0].data[rang], parsed: {}, formattedValue: '' };
      assert.ok([].concat(titre.call({ chart: g }, [element])).join(' ').includes(hostile), `${nom} : infobulle`);
    }
  }
  assert.equal(document.querySelectorAll('img').length, 0);
});

// Régression préventive de la règle de thème (SPEC-0003 section 10, ECR-001 « Thème ») appliquée aux
// graphiques de la Vue OBC : texte des légendes posé sur le fond de la page (Chart.js lit `fontColor`).
test('en thème sombre, les légendes des graphiques de la Vue OBC prennent la couleur de texte du thème', () => {
  const SOMBRE = { color: 'rgb(236, 236, 234)', '--neutre-bordure': '#3A3C42' };
  const fenetre = {
    getComputedStyle: () => ({ color: SOMBRE.color, getPropertyValue: (nom) => SOMBRE[nom] || '' }),
    matchMedia: (requete) => ({ media: requete, matches: true, addEventListener() {}, removeEventListener() {} }),
  };
  const { graphiques } = monterObc({ fenetre });
  for (const nom of GRAPHIQUES) {
    const g = graphiques.graphique(nom);
    assert.ok(g, nom);
    const generer = g.options && g.options.plugins && g.options.plugins.legend && g.options.plugins.legend.labels && g.options.plugins.legend.labels.generateLabels;
    if (typeof generer !== 'function') continue;
    for (const entreeLegende of generer(g)) assert.equal(entreeLegende.fontColor, SOMBRE.color, `${nom} : ${entreeLegende.text}`);
  }
});
