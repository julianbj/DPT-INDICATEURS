'use strict';
// SPEC-0008 : règles de navigation d'ECR-006 (Vue Collaborateur), règle ECR-001 RN-6 (ouverture d'une vue depuis une
// autre vue) et critères vérifiés sur la couche DOM, contre le faux DOM écrit à la main (ADR-0005). Chart.js est
// remplacé par un double, le temps par une horloge injectée. Points d'accroche : tests/js/README.md, sections
// « Vue Collaborateur » et « Ouverture d'une vue depuis une autre vue ».
// Fonctionnalité non implémentée à l'écriture de ces tests : ils échouent tant que le code n'existe pas.

const test = require('node:test');
const assert = require('node:assert/strict');
const { FauxDocument, construireElement, visibles, texte, serialiser, choisir, cliquer, estVisible } = require('./faux_dom');
const { creerDoubleChart } = require('./double_chart');
const { affichage, moteur, creerHorloge, ligne, bloc, jh, ENTREES_NAVIGATION } = require('./outils');

const ILLISIBLES = 'Les données de cette page sont illisibles. Demandez un nouveau fichier à l’équipe qui le produit.';
const INVITE = 'Choisissez un collaborateur dans la liste.';
const HOSTILE = '<img src=x onerror=alert(1)>';
const TITRES = [
  'Évolution mensuelle',
  'Répartition par regroupement (Parent)',
  'Répartition Projets / Activités projets terminés / Autres activités',
  'Détail par regroupement (Parent)',
];
const GRAPHIQUES = ['evolution_collaborateur', 'parents_collaborateur', 'categories_collaborateur'];

function norm(t) {
  return String(t).replace(/[\s  ]+/g, ' ').replace(/’/g, "'").trim();
}

const P = 'A.5.2.1';
const Q = 'A.5.0.0';
const ALICE = { id_collaborateur: 'a1', nom: 'Exemple, Alice' };
const PAUL = { id_collaborateur: 'm1', nom: 'Martin, Paul' };
const B3 = '3 - Chaîne 3';
const BPIN = 'PIN-1 Instance';

const CDV3 = (valeurs) => ligne({ parent: B3, cdv: 3, groupe_activite: 'CDV', regroupement_departement: B3, ordre_regroupement: 3, ordre_parent: 3, ...valeurs });
const PIN = (valeurs) => ligne({ parent: BPIN, cdv: null, groupe_activite: 'PIN', regroupement_departement: 'PIN', ordre_regroupement: 20, ordre_parent: 20, ...valeurs });
const POST = (valeurs) =>
  ligne({ parent: 'Activités post projets', cdv: null, groupe_activite: 'Activité post projets', regroupement_departement: 'Activité post projets', ordre_regroupement: 30, ordre_parent: 30, ...valeurs });
const PROJET = { activite: 'P26-104 Refonte', code_projet: 'P26-104', cle_projet: 'P26-104', categorie: 'Projets', libelle_projet: 'Refonte' };
const TERMINE = { activite: 'P21-138 Ancien projet', code_projet: 'P21-138', cle_projet: 'P21-138', categorie: 'Activités projets terminés', libelle_projet: 'Ancien projet' };
const AUTRE = (activite) => ({ activite, categorie: 'Autres activités' });

/**
 * Table nominative de navigation : trois mois, deux pôles. Alice (a1) saisit dans les deux pôles ; en septembre,
 * 4 JH (3 dans le pôle Q, 1 dans le pôle P). Paul (m1) saisit dans le pôle P.
 */
const TABLE = [
  CDV3({ ...ALICE, ...PROJET, annee_mois: '2026-08', pole: P, jh_interne: 4 }),
  CDV3({ ...ALICE, ...PROJET, annee_mois: '2026-09', pole: Q, jh_interne: 2, jh_at: 1 }),
  POST({ ...ALICE, ...TERMINE, annee_mois: '2026-09', pole: P, jh_interne: 1 }),
  PIN({ ...ALICE, ...AUTRE('Réunion'), annee_mois: '2026-08', pole: Q, jh_interne: 2 }),
  PIN({ ...ALICE, ...AUTRE('Veille'), annee_mois: '2026-10', pole: P, jh_interne: 1 }),
  CDV3({ ...PAUL, ...PROJET, annee_mois: '2026-09', pole: P, jh_interne: 5 }),
  PIN({ ...PAUL, ...AUTRE('Réunion'), annee_mois: '2026-08', pole: P, jh_interne: 3 }),
];

function versionPublique(table) {
  return table.map(({ id_collaborateur, nom, est_prestataire, rang_categorie, ...reste }) => reste);
}

/** Monte une page ; `constructeursVues` remplace la fonction qui construit une vue (README, « Navigation »). */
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

/** Un clic qui peut lever (construction d'une vue remplacée par un double qui lève) : seul l'état du document est jugé. */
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

const vueCollab = (document) => vueNommee(document, 'collaborateur');
const vueDep = (document) => vueNommee(document, 'departement');

function liste(vue, nom) {
  const selects = visibles(vue, `select[data-filtre="${nom}"]`);
  assert.equal(selects.length, 1, `filtre ${nom}`);
  return selects[0];
}

function monterCollab(options) {
  const page = monter(options);
  allerA(page.document, 'collaborateur');
  return page;
}

function choisirCollaborateur(document, id, periode) {
  if (periode !== undefined) choisir(liste(vueCollab(document), 'periode'), periode);
  choisir(liste(vueCollab(document), 'collaborateur'), id);
}

function tuile(vue, nom) {
  const t = visibles(vue, `[data-tuile="${nom}"] [data-valeur]`)[0];
  assert.ok(t, `tuile ${nom}`);
  return norm(texte(t));
}

function tuileCategorie(vue, rang) {
  const t = visibles(vue, `[data-categorie="${rang}"]`)[0];
  assert.ok(t, `tuile de catégorie ${rang}`);
  return t;
}

function panneau(vue, rang) {
  return visibles(vue, `[data-panneau="${rang}"]`)[0] || null;
}

function enteteBloc(vue, parent) {
  return visibles(vue, `[data-niveau="1"]`).find((e) => e.getAttribute('data-cle') === parent) || null;
}

function activites(vue) {
  return visibles(vue, 'tr[data-niveau="2"]').map((tr) => tr.getAttribute('data-cle'));
}

function estDeplie(e) {
  return e.getAttribute('aria-expanded') === 'true';
}

function retour(vue) {
  return visibles(vue, 'button[data-action="retour-prestataire"]')[0] || null;
}

function ligneClassement(document, id) {
  const tr = visibles(vueDep(document), `[data-section="classement"] tr[data-collaborateur="${id}"]`)[0];
  assert.ok(tr, `ligne du classement ${id}`);
  return tr;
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

/** Ouvre la fiche d'un collaborateur depuis le classement de la Vue Département (ECR-002 RN-10). */
function ouvrirDepuisClassement(document, id) {
  cliquer(ligneClassement(document, id));
}

// --- ECR-001 — Coquille du site ----------------------------------------------------------------------

// SPEC-0008 CA-1
test('navigation nominative : Département, CDV, Projet, OBC puis Collaborateur ; ouverture sur la Vue Département', () => {
  const { document } = monter();
  const entrees = visibles(document, 'nav [data-vue]');
  assert.deepEqual(entrees.slice(0, 5).map((e) => [texte(e), e.getAttribute('data-vue')]), ENTREES_NAVIGATION.nominatif.slice(0, 5));
  assert.equal(entrees[0].getAttribute('aria-current'), 'page');
  assert.notEqual(entree(document, 'collaborateur').getAttribute('aria-current'), 'page');
  vueDep(document);
  assert.equal(visibles(document, '[data-vue-contenu="collaborateur"]').length, 0);
});

// SPEC-0008 CA-2 (M-15)
test('page publique : ni entrée ni élément de la Vue Collaborateur, et sa construction n’est jamais appelée', () => {
  const appels = [];
  const double = (nom) => () => {
    appels.push(nom);
    throw new Error(`construction de la vue ${nom}`);
  };
  for (const constructeursVues of [undefined, { collaborateur: double('collaborateur'), prestataire: double('prestataire') }]) {
    const { document } = monter({ table: versionPublique(TABLE), version: 'public', constructeursVues });
    for (const e of visibles(document, 'nav [data-vue]')) cliquerSansPropager(e);
    assert.deepEqual(visibles(document, 'nav [data-vue]').map((e) => texte(e)), ['Vue Département', 'Vue CDV', 'Vue Projet', 'Vue OBC']);
    assert.equal(
      document.querySelectorAll('[data-vue-contenu="collaborateur"], [data-vue="collaborateur"], select[data-filtre="collaborateur"], [data-categorie], button[data-action="retour-prestataire"]').length,
      0,
    );
    for (const nom of GRAPHIQUES) assert.equal(document.querySelectorAll(`canvas[data-graphique="${nom}"]`).length, 0, nom);
    assert.ok(!contientMessage(document.body, 'Vue Collaborateur'));
    assert.ok(!contientMessage(document.body, INVITE));
    assert.ok(!contientMessage(document.body, ILLISIBLES), 'aucune erreur');
  }
  assert.deepEqual(appels, [], 'fonction de construction jamais appelée en public');

  // Témoin : en nominatif, le même double est bien celui qu'appelle la première ouverture de la vue.
  const temoin = monter({ constructeursVues: { collaborateur: double('collaborateur') } }).document;
  cliquerSansPropager(entree(temoin, 'collaborateur'));
  assert.deepEqual(appels, ['collaborateur']);
});

// ECR-001 RN-6
test('ouverture d’une vue depuis une autre : vue cible active avec l’état transmis, le reste de son état et celui de la vue d’origine gardés', () => {
  const { document } = monter();
  // État propre de la Vue Collaborateur : un panneau ouvert.
  allerA(document, 'collaborateur');
  choisirCollaborateur(document, 'm1');
  cliquer(tuileCategorie(vueCollab(document), 3));
  // État de la Vue Département : pôle, période, une ligne dépliée.
  allerA(document, 'departement');
  choisir(liste(vueDep(document), 'periode'), '2026-09');
  cliquer(visibles(vueDep(document), 'tr[data-niveau="1"]').find((tr) => tr.getAttribute('data-cle') === B3));
  const departementAvant = contenu(vueDep(document));

  ouvrirDepuisClassement(document, 'a1');
  assert.equal(entree(document, 'collaborateur').getAttribute('aria-current'), 'page');
  assert.notEqual(entree(document, 'departement').getAttribute('aria-current'), 'page');
  assert.equal(visibles(document, '[data-vue-contenu="departement"]').length, 0, 'une seule vue affichée');
  const vue = vueCollab(document);
  assert.equal(liste(vue, 'collaborateur').value, 'a1', 'état transmis : collaborateur');
  assert.equal(liste(vue, 'periode').value, '2026-09', 'état transmis : période');
  assert.ok(panneau(vue, 3), 'le reste de l’état de la vue cible est gardé (panneau ouvert)');

  allerA(document, 'departement');
  assert.equal(contenu(vueDep(document)), departementAvant, 'la vue d’origine garde son état');
});

// ECR-001 RN-6 (erreur à la construction de la vue cible : ECR-001 RN-5)
test('ouverture d’une vue depuis une autre : une erreur à la construction de la vue cible fait passer la page en « données illisibles »', () => {
  const { document } = monter({
    constructeursVues: {
      collaborateur: () => {
        throw new Error('construction impossible');
      },
    },
  });
  cliquerSansPropager(ligneClassement(document, 'a1'));
  assert.ok(contientMessage(document.body, ILLISIBLES));
  assert.equal(visibles(document, '[data-vue-contenu]').length, 0, 'aucune vue, même partielle');
});

// --- ECR-006 — Vue Collaborateur ---------------------------------------------------------------------------

// SPEC-0008 CA-6
test('première ouverture : aucun collaborateur, période cumulée, invitation sans tuile, graphique ni détail ; l’option initiale y ramène', () => {
  const { document, graphiques } = monterCollab();
  const vue = vueCollab(document);
  const collaborateurs = liste(vue, 'collaborateur');
  assert.equal(collaborateurs.value, '');
  assert.equal(norm(texte(collaborateurs.options[0])), '— Choisir un collaborateur —');
  const periode = liste(vue, 'periode');
  assert.equal(periode.value, '');
  assert.equal(norm(texte(periode.options[periode.selectedIndex])), 'Tous les mois (cumulé)');
  const sansFiche = (v) => {
    assert.ok(contientMessage(v, INVITE));
    assert.equal(visibles(v, '[data-tuile], [data-categorie], [data-panneau], canvas, table, tr').length, 0, 'ni tuile, ni graphique, ni détail');
  };
  sansFiche(vue);
  for (const nom of GRAPHIQUES) {
    const g = graphiques.graphique(nom);
    assert.ok(!g || !estVisible(g.canvas), `${nom} : aucun graphique affiché`);
  }

  choisirCollaborateur(document, 'a1');
  assert.ok(!contientMessage(vueCollab(document), INVITE));
  assert.ok(visibles(vueCollab(document), '[data-tuile]').length > 0);
  choisir(liste(vueCollab(document), 'collaborateur'), '');
  sansFiche(vueCollab(document));
});

// SPEC-0008 CA-29
test('exactement deux filtres : la liste Collaborateur (select natif) et la Période ; ni pôle, ni regroupements, ni champ de saisie', () => {
  const { document } = monterCollab();
  for (const etape of ['sans collaborateur', 'avec collaborateur']) {
    if (etape === 'avec collaborateur') choisirCollaborateur(document, 'a1');
    const vue = vueCollab(document);
    const filtres = vue.querySelectorAll('[data-filtre]');
    assert.deepEqual(filtres.map((f) => [f.tagName, f.getAttribute('data-filtre')]), [['SELECT', 'collaborateur'], ['SELECT', 'periode']], etape);
    assert.equal(vue.querySelectorAll('select').length, 2, etape);
    assert.equal(vue.querySelectorAll('input, textarea').length, 0, etape);
    assert.equal(vue.querySelectorAll('[data-perimetre], [data-regroupements]').length, 0, etape);
  }
});

// SPEC-0008 CA-30
test('titres de la vue avec un collaborateur choisi', () => {
  const { document } = monterCollab();
  choisirCollaborateur(document, 'a1');
  for (const titre of TITRES) assert.ok(contientMessage(vueCollab(document), titre), titre);
});

// SPEC-0008 CA-10
test('l’état de la Vue Collaborateur est retrouvé après un passage par la Vue Département, qui n’a pas changé', () => {
  const { document } = monter();
  const departementAvant = contenu(vueDep(document));
  allerA(document, 'collaborateur');
  choisirCollaborateur(document, 'a1', '2026-09');
  cliquer(tuileCategorie(vueCollab(document), 1));
  cliquer(enteteBloc(vueCollab(document), B3));
  const avant = contenu(vueCollab(document));
  allerA(document, 'departement');
  assert.equal(contenu(vueDep(document)), departementAvant, 'filtres et contenu de la Vue Département inchangés');
  allerA(document, 'collaborateur');
  const vue = vueCollab(document);
  assert.equal(liste(vue, 'collaborateur').value, 'a1');
  assert.equal(liste(vue, 'periode').value, '2026-09');
  assert.ok(panneau(vue, 1), 'panneau ouvert');
  assert.ok(estDeplie(enteteBloc(vue, B3)), 'bloc déplié');
  assert.equal(contenu(vue), avant);
});

// SPEC-0008 CA-14
test('une tuile de catégorie ouvre son panneau sous les tuiles, un second clic le ferme ; trois panneaux ouverts à la fois ; aucune ligne ne se déplie', () => {
  const { document } = monterCollab();
  choisirCollaborateur(document, 'a1');
  cliquer(tuileCategorie(vueCollab(document), 1));
  const p1 = panneau(vueCollab(document), 1);
  assert.ok(p1, 'panneau ouvert');
  const tuiles = visibles(vueCollab(document), '[data-tuile], [data-categorie]');
  const ordre = [...vueCollab(document).querySelectorAll('*')];
  assert.ok(ordre.indexOf(p1) > Math.max(...tuiles.map((t) => ordre.indexOf(t))), 'panneau placé après les tuiles');
  cliquer(tuileCategorie(vueCollab(document), 1));
  assert.equal(panneau(vueCollab(document), 1), null, 'second clic : fermé');
  for (const rang of [1, 2, 3]) cliquer(tuileCategorie(vueCollab(document), rang));
  for (const rang of [1, 2, 3]) assert.ok(panneau(vueCollab(document), rang), `panneau ${rang} ouvert`);
  const lignes = visibles(vueCollab(document), '[data-panneau] tr[data-ligne-panneau]');
  assert.ok(lignes.length >= 3, 'lignes de panneau');
  const avant = contenu(vueCollab(document));
  for (const tr of lignes) cliquer(tr);
  assert.equal(contenu(vueCollab(document)), avant, 'aucune ligne de panneau ne se déplie');
});

// SPEC-0008 CA-27 (M-16)
test('libellés hostiles (nom, activité) affichés comme du texte dans la liste, le panneau et le détail ; aucun élément img', () => {
  const table = [PIN({ id_collaborateur: 'a1', nom: HOSTILE, ...AUTRE(HOSTILE), jh_interne: 2 }), PIN({ ...PAUL, ...AUTRE('Réunion') })];
  const { document } = monterCollab({ table });
  const option = liste(vueCollab(document), 'collaborateur').options.find((o) => o.value === 'a1');
  assert.equal(texte(option), HOSTILE);
  choisirCollaborateur(document, 'a1');
  cliquer(tuileCategorie(vueCollab(document), 3));
  const lignePanneau = visibles(vueCollab(document), '[data-panneau="3"] tr[data-ligne-panneau]');
  assert.equal(lignePanneau.length, 1);
  assert.ok(texte(lignePanneau[0]).includes(HOSTILE));
  cliquer(enteteBloc(vueCollab(document), BPIN));
  const activite = visibles(vueCollab(document), 'tr[data-niveau="2"]');
  assert.equal(activite.length, 1);
  assert.equal(activite[0].getAttribute('data-cle'), HOSTILE);
  assert.ok(texte(activite[0]).includes(HOSTILE));
  assert.equal(document.querySelectorAll('img').length, 0);
});

// ECR-006 RN-1
test('choisir un collaborateur : fiche recalculée ; panneaux ouverts et blocs dépliés qui existent encore le restent', () => {
  const { document } = monterCollab();
  choisirCollaborateur(document, 'a1');
  assert.equal(tuile(vueCollab(document), 'total_jh'), norm(jh(11)));
  cliquer(tuileCategorie(vueCollab(document), 2));
  cliquer(enteteBloc(vueCollab(document), B3));
  cliquer(enteteBloc(vueCollab(document), 'Activités post projets'));
  choisir(liste(vueCollab(document), 'collaborateur'), 'm1');
  const vue = vueCollab(document);
  assert.equal(entree(document, 'collaborateur').getAttribute('aria-current'), 'page', 'reste sur la vue');
  assert.equal(tuile(vue, 'total_jh'), norm(jh(8)));
  assert.ok(panneau(vue, 2), 'le panneau ouvert le reste (catégorie toujours affichée)');
  assert.ok(estDeplie(enteteBloc(vue, B3)), 'bloc existant : toujours déplié');
  assert.equal(enteteBloc(vue, 'Activités post projets'), null, 'bloc sans ligne pour Paul : absent');
  assert.deepEqual(activites(vue), ['P26-104 Refonte']);
});

// ECR-006 RN-2
test('changer la période : tout recalculé sauf l’évolution, indication mise à jour, états gardés ; sans collaborateur, seule l’indication change', () => {
  const { document, graphiques } = monterCollab();
  const indication = (v) => norm(texte(visibles(v, '[data-indication]')[0]));
  const sans = vueCollab(document);
  const indicationCumul = indication(sans);
  choisir(liste(sans, 'periode'), '2026-09');
  assert.notEqual(indication(vueCollab(document)), indicationCumul);
  assert.ok(contientMessage(vueCollab(document), INVITE));
  assert.equal(visibles(vueCollab(document), '[data-tuile]').length, 0);
  choisir(liste(vueCollab(document), 'periode'), '');

  choisirCollaborateur(document, 'a1');
  cliquer(tuileCategorie(vueCollab(document), 1));
  cliquer(enteteBloc(vueCollab(document), B3));
  const evolution = donneesGraphique(graphiques, 'evolution_collaborateur');
  const parents = donneesGraphique(graphiques, 'parents_collaborateur');
  choisir(liste(vueCollab(document), 'periode'), '2026-09');
  const vue = vueCollab(document);
  assert.equal(tuile(vue, 'total_jh'), norm(jh(4)));
  assert.equal(indication(vue), norm("Chiffres du mois sélectionné uniquement (l'évolution mensuelle d'un collaborateur reste sur toute la période)."));
  assert.equal(donneesGraphique(graphiques, 'evolution_collaborateur'), evolution, 'évolution inchangée');
  assert.notEqual(donneesGraphique(graphiques, 'parents_collaborateur'), parents, 'répartition recalculée');
  assert.ok(panneau(vue, 1), 'panneau gardé');
  assert.ok(estDeplie(enteteBloc(vue, B3)), 'bloc gardé');
});

// ECR-006 RN-3
test('clic sur une tuile de catégorie : son panneau s’ouvre ou se ferme, les autres gardent leur état', () => {
  const { document } = monterCollab();
  choisirCollaborateur(document, 'a1');
  cliquer(tuileCategorie(vueCollab(document), 3));
  cliquer(tuileCategorie(vueCollab(document), 1));
  assert.ok(panneau(vueCollab(document), 1));
  assert.ok(panneau(vueCollab(document), 3));
  assert.equal(panneau(vueCollab(document), 2), null);
  cliquer(tuileCategorie(vueCollab(document), 1));
  assert.equal(panneau(vueCollab(document), 1), null);
  assert.ok(panneau(vueCollab(document), 3), 'l’autre panneau reste ouvert');
  assert.equal(entree(document, 'collaborateur').getAttribute('aria-current'), 'page');
});

// ECR-006 RN-4
test('clic sur l’en-tête d’un bloc : ses activités se déplient, puis se replient', () => {
  const { document } = monterCollab();
  choisirCollaborateur(document, 'a1');
  assert.deepEqual(activites(vueCollab(document)), [], 'blocs repliés à l’état initial');
  cliquer(enteteBloc(vueCollab(document), BPIN));
  assert.ok(estDeplie(enteteBloc(vueCollab(document), BPIN)));
  assert.deepEqual(activites(vueCollab(document)), ['Réunion', 'Veille']);
  cliquer(enteteBloc(vueCollab(document), BPIN));
  assert.ok(!estDeplie(enteteBloc(vueCollab(document), BPIN)));
  assert.deepEqual(activites(vueCollab(document)), []);
});

// ECR-006 RN-5
test('clic sur une entrée de légende : série ou part masquée puis réaffichée, tuiles et détail inchangés', () => {
  const { document, graphiques } = monterCollab();
  choisirCollaborateur(document, 'a1');
  for (const nom of GRAPHIQUES) {
    const avant = contenu(vueCollab(document));
    graphiques.cliquerLegende(graphiques.graphique(nom), 0);
    assert.equal(graphiques.estVisible(graphiques.graphique(nom), 0), false, `${nom} : masquée`);
    assert.equal(contenu(vueCollab(document)), avant, `${nom} : tuiles et détail inchangés`);
    graphiques.cliquerLegende(graphiques.graphique(nom), 0);
    assert.equal(graphiques.estVisible(graphiques.graphique(nom), 0), true, `${nom} : réaffichée`);
  }
});

// ECR-006 RN-6
test('arrivée depuis le classement : vue affichée, collaborateur et période de la vue d’origine, fiche identique au choix dans la liste, sans bouton de retour', () => {
  const { document, graphiques } = monter();
  choisir(liste(vueDep(document), 'periode'), '2026-08');
  ouvrirDepuisClassement(document, 'm1');
  const vue = vueCollab(document);
  assert.equal(liste(vue, 'collaborateur').value, 'm1');
  assert.equal(liste(vue, 'periode').value, '2026-08');
  assert.equal(retour(vue), null, 'pas de bouton de retour hors Vue Prestataire');
  const depuisClassement = { vue: contenu(vue), graphiques: GRAPHIQUES.map((n) => donneesGraphique(graphiques, n)) };

  const autre = monterCollab();
  choisirCollaborateur(autre.document, 'm1', '2026-08');
  assert.equal(contenu(vueCollab(autre.document)), depuisClassement.vue);
  assert.deepEqual(GRAPHIQUES.map((n) => donneesGraphique(autre.graphiques, n)), depuisClassement.graphiques);
});

// ECR-006 RN-7
test('choisir l’option initiale : état « aucun collaborateur choisi », période conservée', () => {
  const { document } = monterCollab();
  choisirCollaborateur(document, 'a1', '2026-09');
  cliquer(tuileCategorie(vueCollab(document), 1));
  choisir(liste(vueCollab(document), 'collaborateur'), '');
  const vue = vueCollab(document);
  assert.equal(entree(document, 'collaborateur').getAttribute('aria-current'), 'page');
  assert.ok(contientMessage(vue, INVITE));
  assert.equal(visibles(vue, '[data-tuile], [data-categorie], [data-panneau], canvas, tr').length, 0);
  assert.equal(liste(vue, 'periode').value, '2026-09', 'période conservée');
  assert.equal(retour(vue), null);
});

// --- Ouverture de la fiche depuis la Vue Département (SPEC-0008 section 8) -----------------------------------

// SPEC-0008 CA-24
test('clic sur la ligne du classement d’a1 avec « Août 2026 » : Vue Collaborateur active, a1 et « Août 2026 » choisis', () => {
  const { document } = monter();
  choisir(liste(vueDep(document), 'periode'), '2026-08');
  ouvrirDepuisClassement(document, 'a1');
  assert.equal(entree(document, 'collaborateur').getAttribute('aria-current'), 'page');
  assert.notEqual(entree(document, 'departement').getAttribute('aria-current'), 'page');
  const vue = vueCollab(document);
  assert.equal(liste(vue, 'collaborateur').value, 'a1');
  const periode = liste(vue, 'periode');
  assert.equal(periode.value, '2026-08');
  assert.equal(norm(texte(periode.options[periode.selectedIndex])), 'Août 2026');
  assert.equal(tuile(vue, 'total_jh'), norm(jh(6)));
});

// SPEC-0008 CA-25
test('fiche ouverte depuis le classement filtré par pôle = fiche choisie dans la liste, avec les lignes de tous les pôles', () => {
  const depuis = monter();
  choisir(liste(vueDep(depuis.document), 'pole'), P);
  choisir(liste(vueDep(depuis.document), 'periode'), '2026-09');
  ouvrirDepuisClassement(depuis.document, 'a1');
  const vue = vueCollab(depuis.document);
  // En septembre, Alice a 1 JH dans le pôle P et 3 JH dans le pôle Q : la fiche les comprend tous.
  assert.equal(tuile(vue, 'total_jh'), norm(jh(4)));

  const liste_ = monterCollab();
  choisirCollaborateur(liste_.document, 'a1', '2026-09');
  assert.equal(contenu(vueCollab(liste_.document)), contenu(vue));
  for (const nom of GRAPHIQUES) assert.equal(donneesGraphique(liste_.graphiques, nom), donneesGraphique(depuis.graphiques, nom), nom);
});

/** Déplie tous les niveaux 1 puis 2 de la vue affichée et rend ses lignes de collaborateur (niveau 3). */
function lignesNiveau3(document, nom) {
  for (const tr of visibles(vueNommee(document, nom), '[data-niveau="1"]')) cliquer(tr);
  for (const tr of visibles(vueNommee(document, nom), 'tr[data-niveau="2"]')) cliquer(tr);
  return visibles(vueNommee(document, nom), 'tr[data-niveau="3"]');
}

// SPEC-0008 CA-28
test('une ligne de collaborateur d’un dépliage (Département niveau 3, CDV, Projet) n’ouvre pas la fiche', () => {
  const { document } = monterCollab();
  choisirCollaborateur(document, 'm1');
  for (const nom of ['departement', 'cdv', 'projet']) {
    allerA(document, nom);
    const lignes = lignesNiveau3(document, nom);
    assert.ok(lignes.some((tr) => tr.getAttribute('data-cle') === 'a1'), `${nom} : ligne de collaborateur a1`);
    for (const tr of lignes) cliquer(tr);
    assert.equal(entree(document, nom).getAttribute('aria-current'), 'page', `${nom} : la même vue reste active`);
    vueNommee(document, nom);
    assert.equal(visibles(document, '[data-vue-contenu="collaborateur"]').length, 0, nom);
  }
  allerA(document, 'collaborateur');
  assert.equal(liste(vueCollab(document), 'collaborateur').value, 'm1', 'collaborateur choisi inchangé');
});
