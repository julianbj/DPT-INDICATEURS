'use strict';
// SPEC-0006 : règles de navigation d'ECR-004 (Vue Projet), navigation à quatre entrées d'ECR-001 et critères
// vérifiés sur la couche DOM, contre le faux DOM écrit à la main (ADR-0005). Chart.js est remplacé par un double,
// le temps par une horloge injectée. Points d'accroche : tests/js/README.md, section « Vue Projet ».
// Fonctionnalité non implémentée à l'écriture de ces tests : ils échouent tant que le code n'existe pas.

const test = require('node:test');
const assert = require('node:assert/strict');
const { FauxDocument, construireElement, visibles, texte, serialiser, choisir, cliquer, saisir, estVisible } = require('./faux_dom');
const { creerDoubleChart } = require('./double_chart');
const { affichage, moteur, creerHorloge, ligne, bloc, jh } = require('./outils');

function norm(t) {
  return String(t).replace(/[\s  ]+/g, ' ').replace(/’/g, "'").trim();
}

const P = 'P.1.0.0';
const Q = 'Q.1.0.0';
const D = '3 - Data';
const QU = '4 - Quatre';
const PIN = 'PIN-1 Instance';
const ALPHA = { id_collaborateur: 'qaa_0001', nom: 'Fictif, Alpha' };
const BETA = { id_collaborateur: 'qbb_0002', nom: 'Fictif, Beta' };
const GAMMA = { id_collaborateur: 'qcc_0003', nom: 'Fictif, Gamma' };
const DELTA = { id_collaborateur: 'qdd_0004', nom: 'Fictif, Delta' };

const cdv = (n, parent, v) => ligne({ parent, cdv: n, groupe_activite: 'CDV', regroupement_departement: parent, ordre_regroupement: n, ordre_parent: n, ...v });
const pin = (v) => ligne({ parent: PIN, groupe_activite: 'PIN', regroupement_departement: 'PIN', ordre_regroupement: 20, ordre_parent: 20, ...v });
const projet = (code, libelle, classification, v = {}) => ({
  activite: `${code} - ${libelle}`,
  libelle_activite: libelle,
  libelle_projet: libelle,
  code_projet: code,
  cle_projet: code,
  categorie: 'Projets',
  est_projet: true,
  objet_cout: classification === 'PRARCH' ? 'ARCH-PRARCH' : classification === 'Hors Socle' ? code : 'OBJ-1',
  classification,
  poste_obc: classification === 'Hors Socle' ? 'Hors Socle' : classification === 'PRARCH' ? 'ARCH-PRARCH' : 'OBJ-1',
  ...v,
});
const REFONTE = (v) => projet('P26-104', 'Refonte du portail', 'Hors Socle', v);
const CADRAGE = (v) => projet('P26-105', 'Cadrage', 'PRARCH', v);
const DORMANT = (v) => projet('P26-106', 'Dormant', '', v);
const ANCIEN = (v) => projet('P26-300', 'Ancien', 'Hors Socle', v);
const RESEAU = (v) => projet('P26-210', 'Réseau', 'PRARCH', v);
const ARCHIVAGE = (v) => projet('P25-001', 'Archivage', 'Hors Socle', v);
const ETUDE = '1-3 Étude X';

/**
 * Table nominative de navigation : 3 mois (2026-05, 2026-08, 2026-09), 2 pôles.
 *   3 - Data : P26-104 Refonte du portail 5,5 (Alpha 3, Beta 2, Gamma 0,5 sous Q) ; P26-300 Ancien 1 (inactif) ;
 *              P26-105 Cadrage 0,25 (nouveauté de 2026-09) ; P26-106 Dormant 0 (sans saisie) — total 6,75
 *   4 - Quatre : P26-210 Réseau 6 (sous Q) ; P26-104 Refonte du portail 2 — total 8
 *   PIN-1 Instance : P25-001 Archivage 1,5 ; une étude (2) et une animation (4) hors projet
 *   Total des lignes de projet : 16,25 ; en 2026-09 : 4,75.
 */
const TABLE = [
  cdv(3, D, REFONTE({ ...ALPHA, annee_mois: '2026-08', pole: P, jh_interne: 3 })),
  cdv(3, D, REFONTE({ ...BETA, annee_mois: '2026-09', pole: P, jh_interne: 1, jh_at: 1 })),
  cdv(3, D, REFONTE({ ...GAMMA, annee_mois: '2026-09', pole: Q, jh_interne: 0, jh_at: 0.5 })),
  cdv(3, D, CADRAGE({ ...BETA, annee_mois: '2026-09', pole: P, jh_interne: 0.25 })),
  cdv(3, D, ANCIEN({ ...ALPHA, annee_mois: '2026-05', pole: P, jh_interne: 1 })),
  cdv(3, D, DORMANT({ ...ALPHA, annee_mois: '2026-09', pole: P, jh_interne: 0 })),
  cdv(4, QU, RESEAU({ ...GAMMA, annee_mois: '2026-08', pole: Q, jh_interne: 6 })),
  cdv(4, QU, REFONTE({ ...DELTA, annee_mois: '2026-09', pole: P, jh_interne: 2 })),
  pin(ARCHIVAGE({ ...ALPHA, annee_mois: '2026-08', pole: P, jh_interne: 1.5 })),
  pin({ activite: ETUDE, etude: ETUDE, ...BETA, annee_mois: '2026-09', pole: P, jh_interne: 2 }),
  pin({ activite: 'Animation', ...GAMMA, annee_mois: '2026-09', pole: P, jh_interne: 4 }),
];

const PLANIF = {
  nombre: 2,
  lignes: [
    { wbs: '1.1', libelle: 'Tâche alpha un', code: 'OPC-011', objet_cout: 'ARCURB', rattachement: 'Programme Alpha' },
    { wbs: '3.1', libelle: 'Tâche orpheline', code: 'OPC-031', objet_cout: '', rattachement: '' },
  ],
};

function lp(cle, premiere, derniere, alerte = '') {
  return { cle_projet: cle, code_projet: cle, jh_par_mois: {}, premiere_saisie: premiere, derniere_saisie: derniere, alerte };
}

const INDICATEURS = {
  dernier_mois: '2026-09',
  lignes_projet: [
    lp('P25-001', '2026-08', '2026-08'),
    lp('P26-104', '2026-08', '2026-09'),
    lp('P26-105', '2026-09', '2026-09'),
    lp('P26-106', '', '', 'sans saisie'),
    lp('P26-210', '2026-08', '2026-08'),
    lp('P26-300', '2026-05', '2026-05', 'inactif'),
  ],
  planif_sans_saisie: PLANIF,
  base_projection_obc: { annee_reference: 2026, mois_ecoules: 9, mois_restants: 3 },
};

function versionPublique(table) {
  return table.map(({ id_collaborateur, nom, est_prestataire, ...reste }) => reste);
}

const EFFECTIFS = [
  { annee_mois: null, pole: null, effectif: 4 },
  { annee_mois: '2026-05', pole: null, effectif: 3 },
  { annee_mois: '2026-08', pole: null, effectif: 3 },
  { annee_mois: '2026-09', pole: null, effectif: 4 },
];

function monter({ table = TABLE, version = 'nominatif', effectifs = EFFECTIFS, indicateurs = INDICATEURS, fenetre } = {}) {
  const document = new FauxDocument();
  if (fenetre) document.defaultView = fenetre;
  document.body.append(construireElement(document, 'main', { id: 'application' }));
  const script = construireElement(document, 'script', { type: 'application/json', id: 'donnees' });
  script.textContent = bloc(table, { version, effectifs, indicateurs });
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

/** Monte la page et passe à la Vue Projet. */
function monterProjet(options) {
  const page = monter(options);
  allerA(page.document, 'projet');
  return page;
}

function vueProjet(document) {
  const contenus = visibles(document, '[data-vue-contenu="projet"]');
  assert.equal(contenus.length, 1, 'Vue Projet affichée');
  return contenus[0];
}

function vueDep(document) {
  const contenus = visibles(document, '[data-vue-contenu="departement"]');
  assert.equal(contenus.length, 1, 'Vue Département affichée');
  return contenus[0];
}

function vueCdv(document) {
  const contenus = visibles(document, '[data-vue-contenu="cdv"]');
  assert.equal(contenus.length, 1, 'Vue CDV affichée');
  return contenus[0];
}

function liste(vue, nom) {
  const selects = visibles(vue, `select[data-filtre="${nom}"]`);
  assert.equal(selects.length, 1, `filtre ${nom}`);
  return selects[0];
}

/** Choisit une valeur d'un filtre de la Vue Projet (le DOM peut être reconstruit : on le relit à chaque fois). */
function filtrer(document, nom, valeur) {
  choisir(liste(vueProjet(document), nom), valeur);
}

function tuileElement(vue, nom) {
  const t = visibles(vue, `[data-tuile="${nom}"]`)[0];
  assert.ok(t, `tuile ${nom} absente`);
  return t;
}

function tuile(vue, nom) {
  return norm(texte(visibles(tuileElement(vue, nom), '[data-valeur]')[0]));
}

function libelleTuile(vue, nom) {
  return norm(texte(visibles(tuileElement(vue, nom), '[data-libelle]')[0]));
}

function cliquerTuile(document, nom) {
  cliquer(tuileElement(vueProjet(document), nom));
}

function panneau(vue, nom) {
  return visibles(vue, `[data-panneau="${nom}"]`)[0] || null;
}

function lignesDuPanneau(p) {
  return visibles(p, 'tr[data-ligne-panneau]');
}

function lignePanneau(document, nom, cle) {
  const p = panneau(vueProjet(document), nom);
  assert.ok(p, `panneau ${nom} fermé`);
  const l = lignesDuPanneau(p).find((tr) => tr.getAttribute('data-cle') === cle);
  assert.ok(l, `ligne ${cle} absente du panneau ${nom}`);
  return l;
}

/** Collaborateurs affichés sous chaque ligne d'un panneau, dans l'ordre du document. */
function collaborateursDuPanneau(p) {
  const resultat = {};
  let courant = null;
  for (const tr of visibles(p, 'tr[data-ligne-panneau], tr[data-collaborateur]')) {
    if (tr.hasAttribute('data-ligne-panneau')) {
      courant = tr.getAttribute('data-cle');
      resultat[courant] = [];
    } else resultat[courant].push(tr.getAttribute('data-cle'));
  }
  return resultat;
}

function enteteBloc(vue, parent) {
  return visibles(vue, '[data-niveau="1"]').find((e) => e.getAttribute('data-cle') === parent) || null;
}

function estDeplie(e) {
  return Boolean(e) && e.getAttribute('aria-expanded') === 'true';
}

function blocs(vue) {
  return visibles(vue, '[data-niveau="1"]').map((e) => e.getAttribute('data-cle'));
}

/** Projets affichés sous chaque bloc, dans l'ordre du document. */
function projetsParBloc(vue) {
  const resultat = {};
  let courant = null;
  for (const e of visibles(vue, '[data-niveau]')) {
    const niveau = e.getAttribute('data-niveau');
    if (niveau === '1') {
      courant = e.getAttribute('data-cle');
      resultat[courant] = [];
    } else if (niveau === '2') resultat[courant].push(e.getAttribute('data-cle'));
  }
  return resultat;
}

/** Collaborateurs affichés sous chaque projet déplié (clé « bloc / projet »), dans l'ordre du document. */
function collaborateursParProjet(vue) {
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

function ligneProjet(vue, parent, cle) {
  let dansBloc = false;
  for (const e of visibles(vue, '[data-niveau]')) {
    const niveau = e.getAttribute('data-niveau');
    if (niveau === '1') dansBloc = e.getAttribute('data-cle') === parent;
    else if (niveau === '2' && dansBloc && e.getAttribute('data-cle') === cle) return e;
  }
  return null;
}

function enteteTri(vue, colonne) {
  const th = visibles(vue, `tr[data-entete="2"] th[data-tri="${colonne}"]`)[0];
  assert.ok(th, `en-tête triable ${colonne} absent`);
  return th;
}

function champ(vue) {
  const c = visibles(vue, 'input[data-recherche]')[0];
  assert.ok(c, 'champ de recherche absent');
  return c;
}

function rechercher(document, terme) {
  saisir(champ(vueProjet(document)), terme);
}

function compteur(vue) {
  const c = visibles(vue, '[data-compteur-recherche]')[0];
  return c ? norm(texte(c)) : '';
}

function bouton(vue, action) {
  const b = visibles(vue, `button[data-action="${action}"]`)[0];
  assert.ok(b, `bouton ${action} absent`);
  return b;
}

function contenu(vue) {
  return vue.childNodes.map(serialiser).join('');
}

function contientMessage(racine, message) {
  return [racine, ...racine.querySelectorAll('*')].some((e) => estVisible(e) && norm(e.textContent).includes(norm(message)));
}

function donneesGraphique(graphiques, nom) {
  const g = graphiques.graphique(nom);
  assert.ok(g, `graphique ${nom}`);
  return JSON.stringify(g.data);
}

function libellesGraphique(graphiques, nom) {
  const g = graphiques.graphique(nom);
  assert.ok(g, `graphique ${nom}`);
  return [...g.data.labels];
}

/** Textes des éléments visibles sans enfant élément, dans l'ordre du document (cellules, badges…). */
function feuilles(racine) {
  return [racine, ...racine.querySelectorAll('*')].filter((e) => estVisible(e) && e.children.length === 0).map((e) => norm(e.textContent)).filter(Boolean);
}

/** Texte de la cellule de la colonne `colonne` (en-tête `th[data-colonne]`) pour chaque ligne projet. */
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

const GRAPHIQUES = ['repartition_nombre', 'repartition_consomme', 'projets_actifs_mois', 'consomme_mois'];

// --- ECR-001 — Coquille du site (révision SPEC-0006) ------------------------------------------------

// SPEC-0006 CA-46
test('la navigation contient « Vue Département », « Vue CDV » puis « Vue Projet » ; à l’ouverture, la Vue Département est affichée', () => {
  for (const version of ['nominatif', 'public']) {
    const table = version === 'public' ? versionPublique(TABLE) : TABLE;
    const { document } = monter({ table, version });
    const entrees = visibles(document, 'nav [data-vue]');
    assert.deepEqual(entrees.slice(0, 3).map((e) => texte(e)), ['Vue Département', 'Vue CDV', 'Vue Projet'], version);
    assert.deepEqual(entrees.slice(0, 3).map((e) => e.getAttribute('data-vue')), ['departement', 'cdv', 'projet'], version);
    assert.equal(entrees[0].getAttribute('aria-current'), 'page');
    vueDep(document);
    assert.equal(visibles(document, '[data-vue-contenu="projet"]').length, 0, `${version} : Vue Projet non affichée à l'ouverture`);
  }
});

// ECR-001 RN-2
test('Vue Projet : première visite dans l’état initial, entrée active ; cliquer l’entrée active ne change rien', () => {
  const { document } = monter();
  allerA(document, 'projet');
  assert.equal(entree(document, 'projet').getAttribute('aria-current'), 'page');
  assert.notEqual(entree(document, 'departement').getAttribute('aria-current'), 'page');
  assert.equal(visibles(document, '[data-vue-contenu="departement"]').length, 0, 'une seule vue affichée');
  const avant = serialiser(document.body);
  allerA(document, 'projet');
  assert.equal(serialiser(document.body), avant);
});

// --- ECR-004 — Vue Projet ---------------------------------------------------------------------------

// SPEC-0006 CA-4
test('première visite : Toutes les CDV, tous les mois, tous les pôles, aucun badge, panneaux fermés, blocs repliés, recherche vide', () => {
  const { document } = monterProjet();
  const vue = vueProjet(document);
  const valeurInitiale = (nom, libelle) => {
    const l = liste(vue, nom);
    assert.equal(l.value, '', nom);
    assert.equal(norm(texte(l.options[l.selectedIndex])), libelle, nom);
  };
  valeurInitiale('cdv', 'Toutes les CDV');
  valeurInitiale('periode', 'Tous les mois (cumulé)');
  valeurInitiale('pole', 'Tous les pôles OGUR');
  assert.equal(visibles(vue, '[data-badge-cdv]').length, 0);
  for (const nom of ['nouveautes', 'etudes', 'inactifs', 'planif']) assert.equal(panneau(vue, nom), null, nom);
  assert.deepEqual(blocs(vue), [D, QU, PIN]);
  assert.equal(visibles(vue, '[aria-expanded="true"]').length, 0);
  assert.equal(visibles(vue, '[data-niveau="2"]').length, 0);
  assert.equal(champ(vue).value, '');
  assert.equal(compteur(vue), '');
  assert.equal(tuile(vue, 'total_jh'), norm(jh(16.25)));
});

// SPEC-0006 CA-52 (champ)
test('le champ de recherche vide affiche le texte indicatif « Rechercher un code ou un libellé de projet »', () => {
  const c = champ(vueProjet(monterProjet().document));
  assert.equal(c.getAttribute('placeholder') ?? c.placeholder, 'Rechercher un code ou un libellé de projet');
});

// ECR-004 RN-1
test('changer de CDV recalcule badge, tuiles, répartitions (par projet), graphiques et tableau ; dépliages, tri et recherche conservés', () => {
  const { document, graphiques } = monterProjet();
  assert.deepEqual(libellesGraphique(graphiques, 'repartition_nombre'), ['Projets']);
  const avant = Object.fromEntries(GRAPHIQUES.map((n) => [n, donneesGraphique(graphiques, n)]));
  cliquer(enteteBloc(vueProjet(document), D));
  cliquer(enteteTri(vueProjet(document), 'code'));
  const s = projetsParBloc(vueProjet(document))[D];
  const croissant = ['P26-104', 'P26-105', 'P26-106', 'P26-300'];
  assert.ok(JSON.stringify(s) === JSON.stringify(croissant) || JSON.stringify(s) === JSON.stringify([...croissant].reverse()), `tri par code : ${s}`);

  filtrer(document, 'cdv', D);
  let vue = vueProjet(document);
  assert.equal(norm(texte(visibles(vue, '[data-badge-cdv]')[0])), 'CDV 3');
  assert.equal(tuile(vue, 'total_jh'), norm(jh(6.75)));
  assert.equal(tuile(vue, 'planif'), '2', 'Sans aucune saisie (planif) inchangée');
  for (const n of GRAPHIQUES) assert.notEqual(donneesGraphique(graphiques, n), avant[n], `${n} recalculé`);
  assert.deepEqual(libellesGraphique(graphiques, 'repartition_nombre').sort(), ['P26-104 — Refonte du portail', 'P26-105 — Cadrage', 'P26-106 — Dormant', 'P26-300 — Ancien']);
  assert.deepEqual(blocs(vue), [D]);
  assert.ok(estDeplie(enteteBloc(vue, D)), 'bloc encore déplié');
  assert.deepEqual(projetsParBloc(vue)[D], s, 'tri conservé');

  rechercher(document, 'refonte');
  filtrer(document, 'cdv', QU);
  vue = vueProjet(document);
  assert.equal(champ(vue).value, 'refonte', 'terme de recherche conservé');
  assert.equal(compteur(vue), '1 projet(s) trouvé(s)');
  assert.deepEqual(projetsParBloc(vue), { [QU]: ['P26-104'] });

  rechercher(document, '');
  filtrer(document, 'cdv', '');
  vue = vueProjet(document);
  assert.equal(visibles(vue, '[data-badge-cdv]').length, 0);
  assert.deepEqual(libellesGraphique(graphiques, 'repartition_nombre'), ['Projets'], 'retour au partage Hors Socle / PRARCH');
});

// ECR-004 RN-2
test('changer la période ou le pôle : tuiles, Nouveautés, répartitions, JH recalculés ; graphiques par mois, Inactifs et projets listés suivent le seul pôle', () => {
  const { document, graphiques } = monterProjet();
  cliquer(enteteBloc(vueProjet(document), D));
  cliquer(enteteTri(vueProjet(document), 'code'));
  const s = projetsParBloc(vueProjet(document))[D];
  const parMois = { projets_actifs_mois: donneesGraphique(graphiques, 'projets_actifs_mois'), consomme_mois: donneesGraphique(graphiques, 'consomme_mois') };
  const repartition = donneesGraphique(graphiques, 'repartition_consomme');
  assert.equal(norm(texte(visibles(vueProjet(document), '[data-indication]')[0])), 'Chiffres cumulés sur les 3 mois disponibles.');
  assert.equal(libelleTuile(vueProjet(document), 'nouveautes'), 'Nouveautés — Septembre 2026');

  filtrer(document, 'periode', '2026-08');
  let vue = vueProjet(document);
  assert.equal(tuile(vue, 'total_jh'), norm(jh(10.5)));
  assert.equal(libelleTuile(vue, 'nouveautes'), 'Nouveautés — Août 2026');
  assert.equal(tuile(vue, 'nouveautes'), '3', 'P25-001, P26-104 et P26-210 ont pour première saisie 2026-08');
  assert.equal(tuile(vue, 'inactifs'), '1', 'la période ne change pas la tuile Inactifs');
  assert.equal(norm(texte(visibles(vue, '[data-indication]')[0])), 'Chiffres du mois sélectionné uniquement (les graphiques par mois restent sur toute la période).');
  assert.notEqual(donneesGraphique(graphiques, 'repartition_consomme'), repartition);
  for (const [n, d] of Object.entries(parMois)) assert.equal(donneesGraphique(graphiques, n), d, `${n} : la période ne change rien`);
  assert.ok(estDeplie(enteteBloc(vue, D)));
  assert.deepEqual(projetsParBloc(vue)[D], s, 'mêmes projets listés, tri conservé');

  filtrer(document, 'periode', '');
  filtrer(document, 'pole', Q);
  vue = vueProjet(document);
  assert.equal(tuile(vue, 'total_jh'), norm(jh(6.5)));
  assert.equal(tuile(vue, 'inactifs'), '0', 'le projet inactif n’a de ligne que sous P');
  for (const [n, d] of Object.entries(parMois)) assert.notEqual(donneesGraphique(graphiques, n), d, `${n} suit le pôle`);
  assert.ok(estDeplie(enteteBloc(vue, D)));
  assert.deepEqual(projetsParBloc(vue)[D], ['P26-104']);
  // P26-210 a une ligne sous Q : le bloc 4 - Quatre existe (SPEC-0006 section 7), replié, sans projet affiché.
  assert.ok(enteteBloc(vue, QU), 'bloc 4 - Quatre présent avec le pôle Q');
  assert.ok(!estDeplie(enteteBloc(vue, QU)), 'bloc 4 - Quatre replié');
  assert.deepEqual(projetsParBloc(vue)[QU], [], 'aucun projet affiché sous un bloc replié');
});

// ECR-004 RN-3
// SPEC-0006 CA-17
test('cliquer une tuile cliquable ouvre son panneau sous les tuiles, un second clic le ferme ; les autres gardent leur état', () => {
  const { document } = monterProjet();
  cliquerTuile(document, 'inactifs');
  assert.ok(panneau(vueProjet(document), 'inactifs'), 'panneau Inactifs ouvert');
  assert.equal(lignesDuPanneau(panneau(vueProjet(document), 'inactifs')).length, 1);
  cliquerTuile(document, 'nouveautes');
  cliquerTuile(document, 'etudes');
  const vue = vueProjet(document);
  for (const nom of ['inactifs', 'nouveautes', 'etudes']) assert.ok(panneau(vue, nom), `${nom} ouvert`);
  assert.equal(panneau(vue, 'planif'), null);
  // Sous les tuiles : le panneau suit la dernière tuile dans l'ordre du document.
  const elements = [...vue.querySelectorAll('[data-tuile], [data-panneau]')];
  const derniereTuile = elements.map((e) => e.hasAttribute('data-tuile')).lastIndexOf(true);
  assert.ok(elements.indexOf(panneau(vue, 'inactifs')) > derniereTuile, 'panneau placé après les tuiles');

  cliquerTuile(document, 'inactifs');
  assert.equal(panneau(vueProjet(document), 'inactifs'), null, 'second clic : fermé');
  assert.ok(panneau(vueProjet(document), 'nouveautes'), 'Nouveautés reste ouvert');
  assert.ok(panneau(vueProjet(document), 'etudes'), 'Études reste ouvert');
  cliquerTuile(document, 'planif');
  assert.equal(lignesDuPanneau(panneau(vueProjet(document), 'planif')).length, 2);
});

// ECR-004 RN-4
test('cliquer une ligne de panneau déplie ses collaborateurs (nominatif), les autres restant dépliées ; planif et public : rien', () => {
  const { document } = monterProjet();
  for (const nom of ['nouveautes', 'etudes', 'inactifs', 'planif']) cliquerTuile(document, nom);
  cliquer(lignePanneau(document, 'nouveautes', 'P26-105'));
  cliquer(lignePanneau(document, 'inactifs', 'P26-300'));
  cliquer(lignePanneau(document, 'etudes', ETUDE));
  const vue = vueProjet(document);
  assert.deepEqual(collaborateursDuPanneau(panneau(vue, 'nouveautes'))['P26-105'], ['qbb_0002']);
  assert.deepEqual(collaborateursDuPanneau(panneau(vue, 'inactifs'))['P26-300'], ['qaa_0001']);
  assert.deepEqual(collaborateursDuPanneau(panneau(vue, 'etudes'))[ETUDE], ['qbb_0002']);
  assert.ok(lignePanneau(document, 'nouveautes', 'P26-105').querySelector('[data-chevron]'), 'chevron');

  cliquer(lignePanneau(document, 'nouveautes', 'P26-105'));
  assert.deepEqual(collaborateursDuPanneau(panneau(vueProjet(document), 'nouveautes'))['P26-105'], [], 'replié');
  assert.deepEqual(collaborateursDuPanneau(panneau(vueProjet(document), 'inactifs'))['P26-300'], ['qaa_0001'], 'les autres restent dépliées');

  const planif = panneau(vueProjet(document), 'planif');
  assert.equal(planif.querySelectorAll('[data-chevron]').length, 0);
  const avantPlanif = serialiser(vueProjet(document));
  cliquer(lignesDuPanneau(planif)[0]);
  assert.equal(serialiser(vueProjet(document)), avantPlanif, 'une ligne planif n’est jamais dépliable');

  const publique = monterProjet({ table: versionPublique(TABLE), version: 'public' }).document;
  cliquerTuile(publique, 'nouveautes');
  const avant = serialiser(publique.body);
  cliquer(lignePanneau(publique, 'nouveautes', 'P26-105'));
  assert.equal(serialiser(publique.body), avant);
});

// ECR-004 RN-5
test('cliquer l’en-tête d’un bloc le déplie puis le replie ; pendant une recherche, le clic ne change que l’état retrouvé', () => {
  const { document } = monterProjet();
  cliquer(enteteBloc(vueProjet(document), D));
  assert.ok(estDeplie(enteteBloc(vueProjet(document), D)));
  assert.deepEqual(projetsParBloc(vueProjet(document))[D], ['P26-104', 'P26-300', 'P26-105', 'P26-106'], 'Total JH décroissant');
  assert.deepEqual(projetsParBloc(vueProjet(document))[QU], []);
  cliquer(enteteBloc(vueProjet(document), D));
  assert.ok(!estDeplie(enteteBloc(vueProjet(document), D)));
  assert.deepEqual(projetsParBloc(vueProjet(document))[D], []);

  rechercher(document, 'p26');
  assert.ok(estDeplie(enteteBloc(vueProjet(document), D)));
  cliquer(enteteBloc(vueProjet(document), D));
  assert.ok(estDeplie(enteteBloc(vueProjet(document), D)), 'pendant la recherche, le bloc reste affiché déplié');
  rechercher(document, '');
  assert.ok(estDeplie(enteteBloc(vueProjet(document), D)), 'état retrouvé : déplié par le clic');
  assert.ok(!estDeplie(enteteBloc(vueProjet(document), QU)));
});

// ECR-004 RN-6
// SPEC-0006 CA-36
test('« Tout déplier » déplie tous les blocs, « Tout replier » les replie tous', () => {
  const { document } = monterProjet();
  cliquer(bouton(vueProjet(document), 'tout-deplier'));
  for (const b of [D, QU, PIN]) assert.ok(estDeplie(enteteBloc(vueProjet(document), b)), b);
  assert.equal(norm(texte(bouton(vueProjet(document), 'tout-deplier'))), 'Tout déplier');
  cliquer(bouton(vueProjet(document), 'tout-replier'));
  for (const b of [D, QU, PIN]) assert.ok(!estDeplie(enteteBloc(vueProjet(document), b)), b);
  assert.equal(norm(texte(bouton(vueProjet(document), 'tout-replier'))), 'Tout replier');
  assert.equal(visibles(vueProjet(document), '[data-niveau="2"]').length, 0);
});

// ECR-004 RN-7
test('saisir un terme : projets trouvés seuls, blocs dépliés, partie trouvée surlignée, compteur ; « Aucun projet trouvé. » sinon', () => {
  const { document } = monterProjet();
  rechercher(document, 'réseau');
  let vue = vueProjet(document);
  assert.deepEqual(projetsParBloc(vue), { [QU]: ['P26-210'] });
  assert.ok(estDeplie(enteteBloc(vue, QU)));
  assert.equal(compteur(vue), '1 projet(s) trouvé(s)');
  const surligne = visibles(ligneProjet(vue, QU, 'P26-210'), '[data-surligne]').map((e) => texte(e));
  assert.deepEqual(surligne, ['Réseau']);

  rechercher(document, 'zzz');
  vue = vueProjet(document);
  assert.ok(contientMessage(vue, 'Aucun projet trouvé.'));
  assert.equal(compteur(vue), '0 projet(s) trouvé(s)');
  assert.deepEqual(blocs(vue), []);
});

// ECR-004 RN-8
// SPEC-0006 CA-38
test('vider le champ rend tous les projets et l’état choisi à la main de chaque bloc ; le compteur disparaît', () => {
  const { document } = monterProjet();
  cliquer(enteteBloc(vueProjet(document), PIN));
  rechercher(document, 'refonte');
  let vue = vueProjet(document);
  assert.deepEqual(blocs(vue), [D, QU]);
  assert.ok(estDeplie(enteteBloc(vue, D)), 'bloc replié à la main affiché déplié pendant la recherche');
  rechercher(document, '');
  vue = vueProjet(document);
  assert.deepEqual(blocs(vue), [D, QU, PIN]);
  assert.ok(!estDeplie(enteteBloc(vue, D)), 'de nouveau replié');
  assert.ok(!estDeplie(enteteBloc(vue, QU)));
  assert.ok(estDeplie(enteteBloc(vue, PIN)), 'déplié à la main avant la recherche : de nouveau déplié');
  assert.equal(compteur(vue), '');
});

// ECR-004 RN-9
test('cliquer une ligne projet déplie ses collaborateurs (nominatif), les autres restant dépliés, y compris pendant une recherche', () => {
  const { document } = monterProjet();
  cliquer(enteteBloc(vueProjet(document), D));
  cliquer(ligneProjet(vueProjet(document), D, 'P26-104'));
  cliquer(ligneProjet(vueProjet(document), D, 'P26-105'));
  let c = collaborateursParProjet(vueProjet(document));
  assert.deepEqual(c[`${D} / P26-104`], ['qaa_0001', 'qbb_0002', 'qcc_0003']);
  assert.deepEqual(c[`${D} / P26-105`], ['qbb_0002']);
  assert.ok(ligneProjet(vueProjet(document), D, 'P26-104').querySelector('[data-chevron]'), 'chevron');

  rechercher(document, 'refonte');
  assert.deepEqual(collaborateursParProjet(vueProjet(document))[`${D} / P26-104`], ['qaa_0001', 'qbb_0002', 'qcc_0003'], 'reste déplié pendant la recherche');
  cliquer(ligneProjet(vueProjet(document), QU, 'P26-104'));
  assert.deepEqual(collaborateursParProjet(vueProjet(document))[`${QU} / P26-104`], ['qdd_0004'], 'dépliage possible pendant la recherche');
  rechercher(document, '');
  cliquer(ligneProjet(vueProjet(document), D, 'P26-104'));
  c = collaborateursParProjet(vueProjet(document));
  assert.deepEqual(c[`${D} / P26-104`], []);
  assert.deepEqual(c[`${D} / P26-105`], ['qbb_0002']);

  const publique = monterProjet({ table: versionPublique(TABLE), version: 'public' }).document;
  cliquer(enteteBloc(vueProjet(publique), D));
  const avant = serialiser(publique.body);
  cliquer(ligneProjet(vueProjet(publique), D, 'P26-104'));
  assert.equal(serialiser(publique.body), avant);
});

// ECR-004 RN-10
test('cliquer un en-tête triable trie les projets de chaque bloc, inverse l’ordre, garde l’ordre des blocs et survit aux filtres', () => {
  const { document } = monterProjet();
  cliquer(bouton(vueProjet(document), 'tout-deplier'));
  const codeD = ['P26-104', 'P26-105', 'P26-106', 'P26-300'];
  const codeQ = ['P26-104', 'P26-210'];
  const sens = (observe, croissant) => (JSON.stringify(observe) === JSON.stringify(croissant) ? 'asc' : JSON.stringify(observe) === JSON.stringify([...croissant].reverse()) ? 'desc' : null);
  cliquer(enteteTri(vueProjet(document), 'code'));
  let p = projetsParBloc(vueProjet(document));
  const s1 = sens(p[D], codeD);
  assert.ok(s1, `trié par code : ${p[D]}`);
  assert.equal(sens(p[QU], codeQ), s1, 'même tri dans tous les blocs');
  assert.deepEqual(blocs(vueProjet(document)), [D, QU, PIN]);
  cliquer(enteteTri(vueProjet(document), 'code'));
  p = projetsParBloc(vueProjet(document));
  const s2 = sens(p[D], codeD);
  assert.equal(s2, s1 === 'asc' ? 'desc' : 'asc');
  assert.deepEqual(blocs(vueProjet(document)), [D, QU, PIN]);
  filtrer(document, 'periode', '2026-09');
  assert.equal(sens(projetsParBloc(vueProjet(document))[D], codeD), s2, 'tri en vigueur après un changement de filtre');
});

// ECR-004 RN-11
test('cliquer une entrée de légende masque puis réaffiche la série, sans toucher tuiles ni tableau', () => {
  const { document, graphiques } = monterProjet();
  cliquer(enteteBloc(vueProjet(document), D));
  for (const nom of GRAPHIQUES) {
    const avant = serialiser(vueProjet(document));
    graphiques.cliquerLegende(graphiques.graphique(nom), 0);
    assert.equal(graphiques.estVisible(graphiques.graphique(nom), 0), false, `${nom} : masquée`);
    assert.equal(serialiser(vueProjet(document)), avant, `${nom} : tuiles et tableau inchangés`);
    graphiques.cliquerLegende(graphiques.graphique(nom), 0);
    assert.equal(graphiques.estVisible(graphiques.graphique(nom), 0), true, `${nom} : réaffichée`);
  }
});

// SPEC-0006 CA-7
test('les filtres de la Vue Projet et ceux des Vues Département et CDV sont indépendants', () => {
  const { document } = monter();
  const depAvant = contenu(vueDep(document));
  allerA(document, 'cdv');
  const cdvAvant = contenu(vueCdv(document));
  allerA(document, 'projet');
  filtrer(document, 'periode', '2026-09');
  filtrer(document, 'pole', P);
  filtrer(document, 'cdv', D);
  const projetApres = contenu(vueProjet(document));

  allerA(document, 'departement');
  assert.equal(liste(vueDep(document), 'periode').value, '');
  assert.equal(contenu(vueDep(document)), depAvant, 'Vue Département inchangée');
  allerA(document, 'cdv');
  assert.equal(liste(vueCdv(document), 'pole').value, '');
  assert.equal(contenu(vueCdv(document)), cdvAvant, 'Vue CDV inchangée');

  // Inverse : choisir un mois et un pôle dans la Vue CDV et dans la Vue Département ne change pas la Vue Projet.
  choisir(liste(vueCdv(document), 'periode'), '2026-08');
  allerA(document, 'departement');
  choisir(liste(vueDep(document), 'pole'), Q);
  allerA(document, 'projet');
  const vue = vueProjet(document);
  assert.equal(liste(vue, 'periode').value, '2026-09');
  assert.equal(liste(vue, 'pole').value, P);
  assert.equal(liste(vue, 'cdv').value, D);
  assert.equal(contenu(vue), projetApres);
});

// SPEC-0006 CA-41
test('bloc, projet, panneau ouverts et tri survivent aux changements de filtre ; après la Vue Département, filtres et recherche retrouvés', () => {
  const { document } = monterProjet();
  cliquer(enteteBloc(vueProjet(document), D));
  cliquer(ligneProjet(vueProjet(document), D, 'P26-104'));
  cliquerTuile(document, 'inactifs');
  cliquer(lignePanneau(document, 'inactifs', 'P26-300'));
  cliquer(enteteTri(vueProjet(document), 'code'));
  const ordre = projetsParBloc(vueProjet(document))[D];
  const verifier = (etape) => {
    const vue = vueProjet(document);
    assert.ok(estDeplie(enteteBloc(vue, D)), `${etape} : bloc déplié`);
    assert.ok(collaborateursParProjet(vue)[`${D} / P26-104`].length > 0, `${etape} : projet déplié`);
    assert.ok(panneau(vue, 'inactifs'), `${etape} : panneau ouvert`);
    assert.deepEqual(collaborateursDuPanneau(panneau(vue, 'inactifs'))['P26-300'], ['qaa_0001'], `${etape} : ligne de panneau dépliée`);
  };
  filtrer(document, 'periode', '2026-08');
  verifier('mois');
  assert.deepEqual(projetsParBloc(vueProjet(document))[D], ordre, 'mois : tri conservé');
  filtrer(document, 'pole', P);
  verifier('pôle');
  filtrer(document, 'cdv', D);
  verifier('CDV');
  rechercher(document, 'refonte');
  const avant = contenu(vueProjet(document));

  allerA(document, 'departement');
  vueDep(document);
  allerA(document, 'projet');
  const vue = vueProjet(document);
  assert.equal(liste(vue, 'periode').value, '2026-08');
  assert.equal(liste(vue, 'pole').value, P);
  assert.equal(liste(vue, 'cdv').value, D);
  assert.equal(champ(vue).value, 'refonte');
  assert.equal(contenu(vue), avant);
});

// SPEC-0006 CA-29 (couche DOM)
test('en-tête de bloc : « CDV 4 », « 2 projet(s) », puis JH interne, JH AT et Total JH (« 120,0 ») dans cet ordre', () => {
  const table = [
    cdv(4, QU, REFONTE({ annee_mois: '2026-09', jh_interne: 70, jh_at: 20 })),
    cdv(4, QU, CADRAGE({ annee_mois: '2026-09', jh_interne: 30 })),
  ];
  const indicateurs = { ...INDICATEURS, lignes_projet: [lp('P26-104', '2026-09', '2026-09'), lp('P26-105', '2026-09', '2026-09')] };
  const { document } = monterProjet({ table, indicateurs, effectifs: [] });
  const textes = feuilles(enteteBloc(vueProjet(document), QU));
  assert.ok(textes.includes('CDV 4'), JSON.stringify(textes));
  assert.ok(textes.includes('2 projet(s)'), JSON.stringify(textes));
  const rangs = [jh(100), jh(20), jh(120)].map((v) => textes.indexOf(norm(v)));
  assert.ok(rangs.every((r) => r >= 0) && rangs[0] < rangs[1] && rangs[1] < rangs[2], `ordre JH interne, JH AT, Total JH : ${JSON.stringify(textes)}`);
});

// SPEC-0006 CA-31 (couche DOM)
// SPEC-0006 CA-35 (couche DOM)
test('colonnes d’une ligne projet dans l’ordre ; Statut non triable ; tri par Dernière saisie chronologique, vides en dernier, puis inversé', () => {
  const { document } = monterProjet();
  cliquer(enteteBloc(vueProjet(document), D));
  const vue = vueProjet(document);
  const colonnes = visibles(vue, 'tr[data-entete="2"] th[data-colonne]').map((th) => th.getAttribute('data-colonne'));
  assert.deepEqual(colonnes, ['code', 'projet', 'objet_cout', 'effectif', 'statut', 'jh_interne', 'jh_at', 'total', 'derniere_saisie']);
  const triables = visibles(vue, 'tr[data-entete="2"] th[data-tri]').map((th) => th.getAttribute('data-tri'));
  assert.deepEqual(triables.sort(), ['code', 'derniere_saisie', 'effectif', 'jh_at', 'jh_interne', 'objet_cout', 'projet', 'total']);
  assert.deepEqual(cellulesColonne(vue, 'projet').find((c) => c.cle === 'P26-104').texte, 'Refonte du portail');
  assert.deepEqual(cellulesColonne(vue, 'derniere_saisie').find((c) => c.cle === 'P26-106').texte, '—');
  assert.deepEqual(cellulesColonne(vue, 'derniere_saisie').find((c) => c.cle === 'P26-300').texte, 'Mai 2026');
  const statut = cellulesColonne(vue, 'statut');
  assert.ok(statut.find((c) => c.cle === 'P26-106').texte.includes('Sans saisie'));
  assert.ok(statut.find((c) => c.cle === 'P26-300').texte.includes('Inactif > 3 mois'));
  assert.ok(statut.find((c) => c.cle === 'P26-300').texte.includes('Hors Socle'));

  cliquer(enteteTri(vueProjet(document), 'derniere_saisie'));
  let ordre = projetsParBloc(vueProjet(document))[D];
  const croissant = ordre[0] === 'P26-300';
  if (!croissant) assert.equal(ordre[0], 'P26-106', `ordre décroissant : vides en tête : ${ordre}`);
  else assert.equal(ordre[3], 'P26-106', `ordre croissant : vides en dernier : ${ordre}`);
  cliquer(enteteTri(vueProjet(document), 'derniere_saisie'));
  ordre = projetsParBloc(vueProjet(document))[D];
  assert.equal(ordre[0], croissant ? 'P26-106' : 'P26-300', `ordre inversé : ${ordre}`);
  assert.equal(ordre[3], croissant ? 'P26-300' : 'P26-106', `ordre inversé : ${ordre}`);
});

// SPEC-0006 CA-23 (couche DOM)
test('sur le canvas, la répartition du nombre de projets a les séries Hors Socle (#056B7D) et PRARCH (#FBAA00)', () => {
  const { graphiques } = monterProjet();
  for (const nom of ['repartition_nombre', 'repartition_consomme']) {
    const g = graphiques.graphique(nom);
    const series = Object.fromEntries(g.data.datasets.map((d) => [d.label, d]));
    assert.deepEqual(Object.keys(series).sort(), ['Hors Socle', 'PRARCH'], nom);
    assert.equal(String(series['Hors Socle'].backgroundColor).toUpperCase(), '#056B7D', nom);
    assert.equal(String(series.PRARCH.backgroundColor).toUpperCase(), '#FBAA00', nom);
  }
  const nombre = Object.fromEntries(graphiques.graphique('repartition_nombre').data.datasets.map((d) => [d.label, Number(d.data[0])]));
  assert.deepEqual(nombre, { 'Hors Socle': 3, PRARCH: 2 });
});

// SPEC-0006 CA-47 — M-15
test('en public : ni chevron ni dépliage, Collaborateurs « — » non triable, aucun élément collaborateur ; les quatre panneaux s’ouvrent', () => {
  const { document } = monterProjet({ table: versionPublique(TABLE), version: 'public' });
  cliquer(bouton(vueProjet(document), 'tout-deplier'));
  for (const nom of ['nouveautes', 'etudes', 'inactifs', 'planif']) {
    cliquerTuile(document, nom);
    assert.ok(panneau(vueProjet(document), nom), `${nom} ouvert en public`);
  }
  const vue = vueProjet(document);
  const projets = visibles(vue, 'tr[data-niveau="2"]');
  assert.ok(projets.length >= 7);
  const lignesPanneaux = visibles(vue, 'tr[data-ligne-panneau]');
  assert.ok(lignesPanneaux.length >= 4);
  for (const tr of [...projets, ...lignesPanneaux]) {
    assert.equal(tr.querySelectorAll('[data-chevron]').length, 0, tr.getAttribute('data-cle'));
    assert.notEqual(tr.getAttribute('aria-expanded'), 'true');
  }
  for (const c of cellulesColonne(vue, 'effectif')) assert.equal(c.texte, '—', `${c.cle} : Collaborateurs « — »`);
  assert.equal(visibles(vue, 'th[data-tri="effectif"]').length, 0);
  assert.equal(visibles(vue, 'tr[data-entete="2"] th[data-colonne="effectif"]').length >= 1, true, 'colonne présente');
  for (const b of [D, QU, PIN]) assert.ok(feuilles(enteteBloc(vue, b)).includes('—'), `${b} : Collaborateurs « — » dans l'en-tête`);
  for (const tr of [...projets, ...lignesPanneaux]) cliquer(tr);
  assert.equal(document.querySelectorAll('[data-niveau="3"], tr[data-entete="3"], tr[data-collaborateur]').length, 0);
  // Témoin : la page nominative a bien des chevrons et un niveau collaborateur.
  const nominative = monterProjet().document;
  cliquer(bouton(vueProjet(nominative), 'tout-deplier'));
  assert.ok(visibles(vueProjet(nominative), 'tr[data-niveau="2"] [data-chevron]').length > 0);
});

// SPEC-0006 CA-51 — M-16
test('un libellé de projet, une étude et un terme de recherche hostiles s’affichent comme du texte, surlignage compris', () => {
  const hostile = '<img src=x onerror=alert(1)>';
  const table = [
    cdv(3, D, REFONTE({ libelle_projet: hostile, annee_mois: '2026-09', jh_interne: 2 })),
    cdv(3, D, { activite: hostile, etude: hostile, annee_mois: '2026-09', jh_interne: 1 }),
  ];
  const indicateurs = { ...INDICATEURS, lignes_projet: [lp('P26-104', '2026-09', '2026-09')] };
  const { document } = monterProjet({ table, indicateurs, effectifs: [] });
  cliquer(enteteBloc(vueProjet(document), D));
  const tr = ligneProjet(vueProjet(document), D, 'P26-104');
  assert.ok(tr.querySelectorAll('td, th').some((td) => td.textContent === hostile), 'cellule Projet : texte tel quel');
  cliquerTuile(document, 'etudes');
  cliquerTuile(document, 'nouveautes');
  assert.ok(contientMessage(panneau(vueProjet(document), 'etudes'), hostile), 'étude : texte tel quel');
  assert.ok(contientMessage(panneau(vueProjet(document), 'nouveautes'), hostile), 'nouveauté : texte tel quel');
  rechercher(document, hostile);
  const vue = vueProjet(document);
  assert.equal(compteur(vue), '1 projet(s) trouvé(s)');
  assert.deepEqual(visibles(ligneProjet(vue, D, 'P26-104'), '[data-surligne]').map((e) => e.textContent), [hostile]);
  assert.equal(document.querySelectorAll('img').length, 0);
});

// Régression préventive de la règle de thème (SPEC-0003 section 10, ECR-001 « Thème ») appliquée aux
// graphiques de la Vue Projet : texte des légendes posé sur le fond de la page (Chart.js lit `fontColor`).
test('en thème sombre, les légendes des graphiques de la Vue Projet prennent la couleur de texte du thème', () => {
  const SOMBRE = { color: 'rgb(236, 236, 234)', '--neutre-bordure': '#3A3C42' };
  const fenetre = {
    getComputedStyle: () => ({ color: SOMBRE.color, getPropertyValue: (nom) => SOMBRE[nom] || '' }),
    matchMedia: (requete) => ({ media: requete, matches: true, addEventListener() {}, removeEventListener() {} }),
  };
  const { graphiques } = monterProjet({ fenetre });
  assert.equal(graphiques.Chart.defaults.color, SOMBRE.color);
  for (const nom of GRAPHIQUES) {
    const g = graphiques.graphique(nom);
    assert.ok(g, nom);
    const generer = g.options && g.options.plugins && g.options.plugins.legend && g.options.plugins.legend.labels && g.options.plugins.legend.labels.generateLabels;
    if (typeof generer !== 'function') continue;
    for (const entreeLegende of generer(g)) assert.equal(entreeLegende.fontColor, SOMBRE.color, `${nom} : ${entreeLegende.text}`);
  }
});
