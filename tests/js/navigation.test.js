'use strict';
// Règles de navigation d'ECR-001 et d'ECR-002, et critères vérifiés sur la couche DOM, contre le faux DOM
// écrit à la main (ADR-0005). Chart.js est remplacé par un double, le temps par une horloge injectée.
// Fonctionnalité non implémentée à l'écriture de ces tests : ils échouent tant que le code n'existe pas.

const test = require('node:test');
const assert = require('node:assert/strict');
const { FauxDocument, construireElement, visibles, texte, serialiser, choisir, cliquer, estVisible } = require('./faux_dom');
const { creerDoubleChart } = require('./double_chart');
const { affichage, moteur, creerHorloge, ligne, bloc, jh, ENTREES_NAVIGATION } = require('./outils');

const ILLISIBLES = 'Les données de cette page sont illisibles. Demandez un nouveau fichier à l’équipe qui le produit.';
const NON_VISIBLE = "Cette ligne n'est pas visible avec les filtres actuels.";

function norm(t) {
  return String(t).replace(/[\s  ]+/g, ' ').replace(/’/g, "'").trim();
}

const P = 'P.1.0.0';
const Q = 'Q.1.0.0';
const pin = (parent, valeurs) => ligne({ parent, groupe_activite: 'PIN', regroupement_departement: 'PIN', ordre_regroupement: 20, ordre_parent: parent === 'PIN-1 Instance' ? 20 : 21, ...valeurs });
const cdv = (n, libelle, valeurs) => ligne({ parent: `${n} - ${libelle}`, cdv: n, groupe_activite: 'CDV', regroupement_departement: `${n} - ${libelle}`, ordre_regroupement: n, ordre_parent: n, ...valeurs });
const nonClasse = (valeurs) => ligne({ parent: 'RAF Exemple', groupe_activite: '', regroupement_departement: 'Non classé', ordre_regroupement: 99, ordre_parent: 99, ...valeurs });

/** Table nominative de navigation : 2 mois, 2 pôles, PIN (2 Parents), CDV 3 et 7, Non classé. */
const TABLE = [
  pin('PIN-1 Instance', { annee_mois: '2026-08', activite: 'Kappa', id_collaborateur: 'qaa_0001', nom: 'Fictif, Alpha', pole: P, jh_interne: 3 }),
  pin('PIN-1 Instance', { annee_mois: '2026-09', activite: 'Kappa', id_collaborateur: 'qaa_0001', nom: 'Fictif, Alpha', pole: P, jh_interne: 2 }),
  pin('PIN-1 Instance', { annee_mois: '2026-09', activite: 'Kappa', id_collaborateur: 'qcc_0003', nom: 'Fictif, Gamma', pole: P, jh_interne: 1.5 }),
  pin('PIN-1 Instance', { annee_mois: '2026-09', activite: 'Alpha', id_collaborateur: 'qbb_0002', nom: 'Fictif, Beta', pole: P, jh_interne: 1 }),
  pin('PIN-2 Run', { annee_mois: '2026-09', activite: 'Zeta', id_collaborateur: 'qaa_0001', nom: 'Fictif, Alpha', pole: P, jh_interne: 0.5 }),
  cdv(3, 'Trois', { annee_mois: '2026-09', activite: 'Delta', id_collaborateur: 'qbb_0002', nom: 'Fictif, Beta', pole: Q, jh_interne: 4 }),
  cdv(7, 'Sept', { annee_mois: '2026-08', activite: 'Sigma', id_collaborateur: 'qcc_0003', nom: 'Fictif, Gamma', pole: Q, jh_interne: 2 }),
  nonClasse({ annee_mois: '2026-09', activite: 'Epsilon', id_collaborateur: 'qcc_0003', nom: 'Fictif, Gamma', pole: P, jh_interne: 1 }),
  nonClasse({ annee_mois: '2026-08', activite: 'Gamma', id_collaborateur: 'qcc_0003', nom: 'Fictif, Gamma', pole: P, jh_at: 3, jh_interne: 0 }),
];
// Totaux : cumul 18 ; 2026-09 : 10.

function versionPublique(table) {
  return table.map(({ id_collaborateur, nom, est_prestataire, ...reste }) => reste);
}

const EFFECTIFS = [
  { annee_mois: null, pole: null, effectif: 3 },
  { annee_mois: '2026-08', pole: null, effectif: 2 },
  { annee_mois: '2026-09', pole: null, effectif: 3 },
];

/** Monte une page dans le faux DOM : `#application` vide, puis le bloc `#donnees` (sauf `texteBloc === null`). */
function monter({ table = TABLE, version = 'nominatif', effectifs = EFFECTIFS, texteBloc } = {}) {
  const document = new FauxDocument();
  document.body.append(construireElement(document, 'main', { id: 'application' }));
  if (texteBloc !== null) {
    const script = construireElement(document, 'script', { type: 'application/json', id: 'donnees' });
    script.textContent = texteBloc === undefined ? bloc(table, { version, effectifs }) : texteBloc;
    document.body.append(script);
  }
  const graphiques = creerDoubleChart();
  const horloge = creerHorloge();
  affichage().demarrer(document, { moteur: moteur(), Chart: graphiques.Chart, ChartDataLabels: graphiques.ChartDataLabels, horloge });
  return { document, graphiques, horloge };
}

function vue(document) {
  const contenus = visibles(document, '[data-vue-contenu="departement"]');
  assert.equal(contenus.length, 1, 'Vue Département affichée');
  return contenus[0];
}

function liste(document, nom) {
  const selects = visibles(document, `select[data-filtre="${nom}"]`);
  assert.equal(selects.length, 1, `filtre ${nom}`);
  return selects[0];
}

function tuile(document, nom) {
  return texte(visibles(document, `[data-tuile="${nom}"] [data-valeur]`)[0]);
}

function rangee(document, niveau, cle) {
  return visibles(document, `tr[data-niveau="${niveau}"]`).find((tr) => tr.getAttribute('data-cle') === cle) || null;
}

function cles(document, niveau) {
  return visibles(document, `tr[data-niveau="${niveau}"]`).map((tr) => tr.getAttribute('data-cle'));
}

function estDepliee(tr) {
  return tr.getAttribute('aria-expanded') === 'true';
}

/** Activités affichées sous chaque ligne de niveau 1, dans l'ordre du document. */
function activitesParRegroupement(document) {
  const resultat = {};
  let courant = null;
  for (const tr of visibles(document, 'tr[data-niveau]')) {
    const niveau = tr.getAttribute('data-niveau');
    if (niveau === '1') {
      courant = tr.getAttribute('data-cle');
      resultat[courant] = [];
    } else if (niveau === '2') {
      resultat[courant].push(tr.getAttribute('data-cle'));
    }
  }
  return resultat;
}

function contientMessage(document, message) {
  return [...document.querySelectorAll('*')].some((e) => estVisible(e) && norm(e.textContent).includes(norm(message)));
}

function donneesGraphique(graphiques, nom) {
  const g = graphiques.graphique(nom);
  assert.ok(g, `graphique ${nom}`);
  return JSON.stringify(g.data);
}

function cliquerBarre(graphiques, parent) {
  const g = graphiques.graphique('parents');
  const rang = g.data.labels.indexOf(parent);
  assert.ok(rang >= 0, `barre ${parent} absente`);
  graphiques.cliquerBarre(g, rang);
}

// --- ECR-001 — Coquille du site ---------------------------------------------------------------------

// ECR-001 RN-1
// Révisions SPEC-0005 à SPEC-0009 : la navigation compte les entrées de la donnée `vues` (six en version
// nominative) ; la vue initiale reste la Vue Département.
test('ouverture avec des données décodées : Vue Département, filtres à leur valeur initiale', () => {
  const { document } = monter();
  const entrees = visibles(document, 'nav [data-vue]');
  assert.deepEqual(entrees.map((e) => texte(e)), ENTREES_NAVIGATION.nominatif.map(([libelle]) => libelle));
  assert.equal(entrees[0].getAttribute('aria-current'), 'page');
  assert.notEqual(entrees[1].getAttribute('aria-current'), 'page');
  vue(document);
  assert.equal(liste(document, 'periode').value, '');
  assert.equal(liste(document, 'pole').value, '');
  const perimetres = Object.fromEntries(visibles(document, 'button[data-perimetre]').map((b) => [b.getAttribute('data-perimetre'), b.getAttribute('aria-pressed')]));
  assert.deepEqual(Object.keys(perimetres).sort(), ['cdv', 'hors_cdv', 'tous']);
  assert.equal(perimetres.tous, 'true');
  assert.notEqual(perimetres.cdv, 'true');
  assert.notEqual(perimetres.hors_cdv, 'true');
  assert.equal(visibles(document, 'tr[aria-expanded="true"]').length, 0);
  assert.equal(visibles(document, 'tr[data-niveau="2"]').length, 0);
  assert.equal(tuile(document, 'total_jh'), jh(18));
});

// SPEC-0004 CA-38
test('boutons Regroupements de la Vue Département : « Tous », « CDV numérotées », « Hors CDV », sans « 1-9 »', () => {
  const { document } = monter();
  const boutons = visibles(vue(document), 'button[data-perimetre]');
  assert.deepEqual(boutons.map((b) => norm(texte(b))), ['Tous', 'CDV numérotées', 'Hors CDV']);
  for (const b of boutons) assert.doesNotMatch(texte(b), /1-9/);
});

// ECR-001 RN-2
test('cliquer l’entrée de navigation active ne change rien ; elle reste l’entrée active', () => {
  const { document } = monter();
  const entree = visibles(document, 'nav [data-vue]')[0];
  const avant = serialiser(document.body);
  cliquer(entree);
  assert.equal(serialiser(document.body), avant);
  assert.equal(visibles(document, 'nav [data-vue]')[0].getAttribute('aria-current'), 'page');
});

// ECR-001 RN-3
test('bloc de données absent ou illisible : message « données illisibles » à la place des vues', () => {
  for (const texteBloc of [null, '{pas du json', '{"version": "nominatif", "table": ']) {
    const { document } = monter({ texteBloc });
    assert.ok(contientMessage(document, ILLISIBLES), `message attendu (bloc : ${texteBloc})`);
    assert.equal(visibles(document, '[data-vue-contenu]').length, 0);
    assert.equal(visibles(document, 'select').length, 0);
    assert.equal(visibles(document, 'canvas').length, 0);
  }
});

// SPEC-0003 CA-37
// Révisions SPEC-0005 à SPEC-0009 : ECR-001, donnée `vues` : Département, CDV, Projet, OBC, puis Collaborateur et
// Prestataire dans la seule version nominative.
test('la navigation ne contient que les vues livrées, sans entrée désactivée', () => {
  for (const version of ['nominatif', 'public']) {
    const table = version === 'public' ? versionPublique(TABLE) : TABLE;
    const { document } = monter({ table, version });
    const entrees = document.querySelectorAll('nav [data-vue]');
    assert.deepEqual(entrees.map((e) => texte(e)), ENTREES_NAVIGATION[version].map(([libelle]) => libelle), version);
    for (const e of entrees) {
      assert.equal(e.hasAttribute('disabled'), false);
      assert.notEqual(e.getAttribute('aria-disabled'), 'true');
    }
    const nav = document.querySelector('nav');
    assert.doesNotMatch(norm(nav.textContent), /à venir/i);
  }
});

// SPEC-0003 CA-43
test('aucun bouton ni contrôle de choix du thème', () => {
  const { document } = monter();
  for (const e of document.querySelectorAll('button, select, input')) {
    const description = [texte(e), ...e.getAttributeNames().map((a) => e.getAttribute(a))].join(' ');
    assert.doesNotMatch(description, /th[èe]me|sombre|clair|dark|light/i);
  }
});

// SPEC-0003 CA-21
test('un libellé hostile s’affiche comme du texte, sans créer d’élément', () => {
  const hostile = '<img src=x onerror=alert(1)>';
  const table = [pin('PIN-1 Instance', { activite: hostile, jh_interne: 2 })];
  const { document } = monter({ table, effectifs: [] });
  cliquer(rangee(document, '1', 'PIN'));
  assert.ok(rangee(document, '2', hostile), 'l’activité hostile est une ligne de niveau 2');
  assert.ok(document.querySelectorAll('*').some((e) => e.textContent === hostile));
  assert.equal(document.querySelectorAll('img').length, 0);
});

// --- ECR-002 — Vue Département ----------------------------------------------------------------------

// ECR-002 RN-1
test('changer la période ou le pôle recalcule la vue et garde dépliées les lignes qui existent encore', () => {
  const { document, graphiques } = monter();
  assert.equal(norm(texte(visibles(document, '[data-indication]')[0])), 'Chiffres cumulés sur les 2 mois disponibles.');
  const groupesAvant = donneesGraphique(graphiques, 'groupes');
  cliquer(rangee(document, '1', 'PIN'));
  assert.ok(estDepliee(rangee(document, '1', 'PIN')));

  choisir(liste(document, 'periode'), '2026-09');
  assert.equal(tuile(document, 'total_jh'), jh(10));
  assert.equal(norm(texte(visibles(document, '[data-indication]')[0])), 'Chiffres du mois sélectionné uniquement (le graphique d’évolution reste sur toute la période).'.replace(/’/g, "'"));
  assert.notEqual(donneesGraphique(graphiques, 'groupes'), groupesAvant);
  assert.ok(estDepliee(rangee(document, '1', 'PIN')), 'PIN existe encore : reste dépliée');
  assert.deepEqual(activitesParRegroupement(document).PIN.sort(), ['Alpha', 'Kappa', 'Zeta']);

  choisir(liste(document, 'pole'), Q);
  assert.equal(tuile(document, 'total_jh'), jh(4));
  assert.deepEqual(cles(document, '1'), ['3 - Trois']);
  assert.deepEqual(visibles(document, '[data-section="classement"] tr[data-collaborateur]').map((tr) => tr.getAttribute('data-collaborateur')), ['qbb_0002']);
});

// ECR-002 RN-2
test('changer le périmètre ne recalcule que le graphique par regroupement et le tableau', () => {
  const { document, graphiques } = monter();
  const tuiles = visibles(document, '[data-tuile]').map(serialiser).join('');
  const groupes = donneesGraphique(graphiques, 'groupes');
  const evolution = donneesGraphique(graphiques, 'evolution');
  const parents = donneesGraphique(graphiques, 'parents');

  cliquer(visibles(document, 'button[data-perimetre="cdv"]')[0]);
  assert.equal(visibles(document, 'button[data-perimetre="cdv"]')[0].getAttribute('aria-pressed'), 'true');
  assert.deepEqual(cles(document, '1'), ['3 - Trois', '7 - Sept']);
  assert.deepEqual([...graphiques.graphique('parents').data.labels], ['3 - Trois', '7 - Sept']);
  assert.notEqual(donneesGraphique(graphiques, 'parents'), parents);
  assert.equal(visibles(document, '[data-tuile]').map(serialiser).join(''), tuiles);
  assert.equal(donneesGraphique(graphiques, 'groupes'), groupes);
  assert.equal(donneesGraphique(graphiques, 'evolution'), evolution);

  cliquer(visibles(document, 'button[data-perimetre="hors_cdv"]')[0]);
  assert.deepEqual(cles(document, '1'), ['PIN', 'Non classé']);
});

// ECR-002 RN-3
test('cliquer une ligne de regroupement la déplie (liste à plat de ses activités) puis la replie', () => {
  const { document } = monter();
  cliquer(rangee(document, '1', 'PIN'));
  assert.ok(estDepliee(rangee(document, '1', 'PIN')));
  assert.deepEqual(activitesParRegroupement(document).PIN, ['Kappa', 'Alpha', 'Zeta']);
  cliquer(rangee(document, '1', 'PIN'));
  assert.ok(!estDepliee(rangee(document, '1', 'PIN')));
  assert.deepEqual(activitesParRegroupement(document).PIN, []);
});

// ECR-002 RN-4
test('cliquer une activité la déplie en nominatif ; en public, la ligne n’est pas cliquable', () => {
  const { document } = monter();
  cliquer(rangee(document, '1', 'PIN'));
  cliquer(rangee(document, '2', 'Kappa'));
  assert.ok(estDepliee(rangee(document, '2', 'Kappa')));
  assert.deepEqual(cles(document, '3'), ['qaa_0001', 'qcc_0003']);
  cliquer(rangee(document, '2', 'Kappa'));
  assert.deepEqual(cles(document, '3'), []);

  const publique = monter({ table: versionPublique(TABLE), version: 'public' }).document;
  cliquer(rangee(publique, '1', 'PIN'));
  const avant = serialiser(publique.body);
  cliquer(rangee(publique, '2', 'Kappa'));
  assert.equal(serialiser(publique.body), avant);
  assert.equal(publique.querySelectorAll('tr[data-niveau="3"]').length, 0);
  assert.notEqual(rangee(publique, '2', 'Kappa').getAttribute('aria-expanded'), 'true');
});

// ECR-002 RN-5
test('cliquer un en-tête triable trie tous les niveaux dépliés de même rang, puis inverse l’ordre', () => {
  const { document } = monter();
  cliquer(rangee(document, '1', 'PIN'));
  cliquer(rangee(document, '1', 'Non classé'));
  assert.deepEqual(activitesParRegroupement(document).PIN, ['Kappa', 'Alpha', 'Zeta'], 'tri initial : Total JH décroissant');
  assert.deepEqual(activitesParRegroupement(document)['Non classé'], ['Gamma', 'Epsilon']);

  const enTete = () => visibles(document, 'tr[data-entete="2"] th[data-tri="activite"]')[0];
  cliquer(enTete());
  const premier = activitesParRegroupement(document);
  const croissant = { PIN: ['Alpha', 'Kappa', 'Zeta'], 'Non classé': ['Epsilon', 'Gamma'] };
  const decroissant = { PIN: ['Zeta', 'Kappa', 'Alpha'], 'Non classé': ['Gamma', 'Epsilon'] };
  const sens = JSON.stringify(premier.PIN) === JSON.stringify(croissant.PIN) ? croissant : decroissant;
  assert.deepEqual({ PIN: premier.PIN, 'Non classé': premier['Non classé'] }, sens, 'les deux listes sont triées par activité, dans le même sens');

  cliquer(enTete());
  const second = activitesParRegroupement(document);
  const inverse = sens === croissant ? decroissant : croissant;
  assert.deepEqual({ PIN: second.PIN, 'Non classé': second['Non classé'] }, inverse);
});

// ECR-002 RN-6
test('cliquer une barre déplie la ligne, la fait défiler et la surligne 2,6 s ou jusqu’au clic suivant', () => {
  const { document, graphiques, horloge } = monter();
  cliquerBarre(graphiques, 'PIN-2 Run');
  const ligne1 = rangee(document, '1', 'PIN');
  assert.ok(estDepliee(ligne1));
  assert.ok(ligne1.appelsScrollIntoView.length >= 1, 'la ligne défile jusqu’à être visible');
  assert.ok(ligne1.classList.contains('surligne'));
  horloge.avancer(2599);
  assert.ok(rangee(document, '1', 'PIN').classList.contains('surligne'));
  horloge.avancer(1);
  assert.ok(!rangee(document, '1', 'PIN').classList.contains('surligne'), 'surlignage retiré à 2,6 s');

  cliquerBarre(graphiques, 'PIN-1 Instance');
  assert.ok(estDepliee(rangee(document, '1', 'PIN')), 'un clic de barre ne replie jamais la ligne');
  assert.ok(rangee(document, '1', 'PIN').classList.contains('surligne'));
  cliquerBarre(graphiques, '3 - Trois');
  assert.ok(!rangee(document, '1', 'PIN').classList.contains('surligne'), 'surlignage retiré au clic suivant');
  assert.ok(rangee(document, '1', '3 - Trois').classList.contains('surligne'));
  assert.ok(estDepliee(rangee(document, '1', '3 - Trois')));
});

// ECR-002 RN-7
test('cliquer une barre dont la ligne n’existe pas avec les filtres actifs affiche le message', () => {
  const table = [
    pin('PIN-1 Instance', { jh_interne: 5 }),
    pin('PIN-2 Run', { jh_interne: -5 }),
    cdv(3, 'Trois', { jh_interne: 2 }),
  ];
  const { document, graphiques } = monter({ table, effectifs: [] });
  assert.equal(rangee(document, '1', 'PIN'), null, 'regroupement de total nul : pas de ligne');
  assert.ok(!contientMessage(document, NON_VISIBLE));
  cliquerBarre(graphiques, 'PIN-1 Instance');
  assert.ok(contientMessage(document, NON_VISIBLE));
});

// ECR-002 RN-8
test('cliquer une entrée de légende masque puis réaffiche la série ou la part, sans toucher tuiles ni tableau', () => {
  const { document, graphiques } = monter();
  for (const nom of ['groupes', 'parents', 'evolution']) {
    const avant = serialiser(vue(document));
    graphiques.cliquerLegende(graphiques.graphique(nom), 0);
    assert.equal(graphiques.estVisible(graphiques.graphique(nom), 0), false, `${nom} : masquée`);
    assert.equal(serialiser(vue(document)), avant, `${nom} : tuiles et tableau inchangés`);
    graphiques.cliquerLegende(graphiques.graphique(nom), 0);
    assert.equal(graphiques.estVisible(graphiques.graphique(nom), 0), true, `${nom} : réaffichée`);
  }
});

// ECR-002 RN-10 (remplace ECR-002 RN-9, retirée par SPEC-0008 : le clic sur une ligne du classement était sans effet)
test('cliquer une ligne du classement ouvre la fiche du collaborateur avec la période choisie ; la Vue Département garde son état', () => {
  for (const id of ['qaa_0001', 'qbb_0002', 'qcc_0003']) {
    const { document } = monter();
    choisir(liste(document, 'periode'), '2026-09');
    cliquer(rangee(document, '1', 'PIN'));
    const avant = serialiser(vue(document));
    const ligneClassement = visibles(document, `[data-section="classement"] tr[data-collaborateur="${id}"]`)[0];
    assert.ok(ligneClassement, `ligne du classement ${id}`);
    cliquer(ligneClassement);
    const entreeCollab = visibles(document, 'nav [data-vue="collaborateur"]')[0];
    assert.equal(entreeCollab.getAttribute('aria-current'), 'page', `${id} : Vue Collaborateur active`);
    assert.equal(visibles(document, '[data-vue-contenu="departement"]').length, 0, `${id} : Vue Département masquée`);
    const collab = visibles(document, '[data-vue-contenu="collaborateur"]')[0];
    assert.ok(collab, `${id} : Vue Collaborateur affichée`);
    assert.equal(visibles(collab, 'select[data-filtre="collaborateur"]')[0].value, id);
    assert.equal(visibles(collab, 'select[data-filtre="periode"]')[0].value, '2026-09');
    cliquer(visibles(document, 'nav [data-vue="departement"]')[0]);
    assert.equal(serialiser(vue(document)), avant, `${id} : filtres et dépliages de la Vue Département conservés`);
  }
});

// SPEC-0004 CA-22
test('une ligne dépliée le reste après un changement de mois si elle existe encore', () => {
  const { document } = monter();
  cliquer(rangee(document, '1', 'PIN'));
  cliquer(rangee(document, '1', '7 - Sept'));
  choisir(liste(document, 'periode'), '2026-08');
  assert.ok(estDepliee(rangee(document, '1', 'PIN')));
  assert.ok(estDepliee(rangee(document, '1', '7 - Sept')));
  assert.deepEqual(activitesParRegroupement(document).PIN, ['Kappa']);
  choisir(liste(document, 'periode'), '2026-09');
  assert.ok(estDepliee(rangee(document, '1', 'PIN')));
  assert.equal(rangee(document, '1', '7 - Sept'), null);
});

// SPEC-0004 CA-25
test('la page publique n’affiche ni le classement ni le niveau collaborateur', () => {
  const nominative = monter().document;
  assert.equal(visibles(nominative, '[data-section="classement"]').length, 1);
  assert.ok(contientMessage(nominative, 'Classement des collaborateurs'));

  const { document } = monter({ table: versionPublique(TABLE), version: 'public' });
  assert.equal(document.querySelectorAll('[data-section="classement"]').length, 0);
  assert.ok(!contientMessage(document, 'Classement des collaborateurs'));
  cliquer(rangee(document, '1', 'PIN'));
  for (const tr of visibles(document, 'tr[data-niveau="2"]')) cliquer(tr);
  assert.equal(document.querySelectorAll('tr[data-niveau="3"], tr[data-entete="3"]').length, 0);
});

// --- ECR-001 — révision du 2026-11-13 (ADR-0006) : en-tête, mois non publiés, erreur au premier rendu ---

const { encoderTable, META } = require('./outils');
const CHARGEMENT = 'Chargement des données…';

/**
 * Monte la coquille complète dans le faux DOM : `header` (titre, `#sous-titre` « Chargement des données… »),
 * `main#application`, `footer#pied` et le bloc `#donnees`. `dependances` remplace celles de `demarrer`.
 * Une exception levée par `demarrer` est rendue, pas propagée : seul l'état du document est jugé.
 */
function monterCoquille({ table = TABLE, version = 'nominatif', effectifs = EFFECTIFS, meta = META, dependances = {} } = {}) {
  const document = new FauxDocument();
  document.body.append(
    construireElement(
      document,
      'header',
      {},
      construireElement(document, 'h1', {}, 'Indicateurs Département d’Architecture'),
      construireElement(document, 'p', { id: 'sous-titre' }, CHARGEMENT),
    ),
    construireElement(document, 'main', { id: 'application' }),
    construireElement(document, 'footer', { id: 'pied' }),
  );
  const contenu = { version, meta, table: encoderTable(table), indicateurs: {}, budget_obc: [] };
  if (version === 'public') contenu.effectifs = effectifs;
  const script = construireElement(document, 'script', { type: 'application/json', id: 'donnees' });
  script.textContent = JSON.stringify(contenu);
  document.body.append(script);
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
  return { document, erreur };
}

function sousTitre(document) {
  return norm(texte(document.getElementById('sous-titre')));
}

/** Texte visible de l'en-tête (`header`), normalisé. */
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

// ECR-001 RN-5
test('erreur pendant le premier rendu : même message que des données illisibles, aucune vue même partielle', () => {
  class ChartDefaillant {
    constructor() {
      throw new Error('échec simulé du rendu d’un graphique (test)');
    }
    static register() {}
  }
  const moteurDefaillant = {
    agreger() {
      throw new Error('échec simulé du moteur (test)');
    },
  };
  for (const [cas, dependances] of [
    ['moteur', { moteur: moteurDefaillant }],
    ['graphique', { Chart: ChartDefaillant }],
  ]) {
    const { document } = monterCoquille({ dependances });
    assert.ok(contientMessage(document, ILLISIBLES), `${cas} : message « données illisibles » attendu`);
    assert.equal(visibles(document, '[data-vue-contenu]').length, 0, `${cas} : aucune vue`);
    assert.equal(visibles(document, 'select').length, 0, `${cas} : aucun filtre`);
    assert.equal(visibles(document, 'canvas').length, 0, `${cas} : aucun graphique`);
    assert.equal(visibles(document, 'tr[data-niveau]').length, 0, `${cas} : aucune ligne de tableau`);
    assert.equal(visibles(document, '[data-tuile]').length, 0, `${cas} : aucune tuile`);
    assert.ok(!sousTitre(document).includes(CHARGEMENT), `${cas} : le sous-titre ne dit plus « ${CHARGEMENT} »`);
  }
});

// --- Révision du 2026-11-17 : erreur au premier rendu d'une vue ouverte après le démarrage -----------

/**
 * Double du moteur : délègue au vrai moteur, sauf au premier appel qui suit `armer()`, qui lève. Armé juste
 * avant le premier clic sur « Vue CDV », il lève donc au premier rendu de la Vue CDV, et seulement là.
 */
function moteurQuiLeveUneFois() {
  const reel = moteur();
  const etat = { arme: false, leves: 0 };
  const double = Object.assign(Object.create(reel), {
    agreger(...args) {
      if (etat.arme) {
        etat.arme = false;
        etat.leves += 1;
        throw new Error('échec simulé du premier rendu de la Vue CDV (test)');
      }
      return reel.agreger(...args);
    },
  });
  return { double, etat, armer: () => { etat.arme = true; } };
}

/** Éléments propres aux Vues Département et CDV, masqués ou non (points d'accroche du README). */
const ELEMENTS_DES_VUES = [
  '[data-vue-contenu]',
  'select[data-filtre]',
  'canvas',
  '[data-graphique]',
  '[data-niveau]',
  '[data-entete]',
  '[data-tuile]',
  'button[data-perimetre]',
  'button[data-regroupements]',
  '[data-section]',
  '[data-indication]',
];

// SPEC-0003 CA-82
// ECR-001 RN-5
test('erreur au premier rendu de la Vue CDV, au premier clic : toute la page passe en « données illisibles »', () => {
  const { double, etat, armer } = moteurQuiLeveUneFois();
  const { document, erreur } = monterCoquille({ dependances: { moteur: double } });

  // Précondition : la page s'est ouverte sur la Vue Département, sans erreur.
  assert.equal(erreur, null, 'le démarrage ne lève pas');
  assert.equal(visibles(document, '[data-vue-contenu="departement"]').length, 1, 'Vue Département affichée');
  assert.ok(!contientMessage(document, ILLISIBLES), 'pas de message d’erreur avant le clic');
  const entreeCdv = visibles(document, 'nav [data-vue="cdv"]')[0];
  assert.ok(entreeCdv, 'entrée « Vue CDV » absente');

  armer();
  try {
    cliquer(entreeCdv);
  } catch {
    // Seul l'état du document est jugé : une exception propagée par le gestionnaire ne fait pas le résultat.
  }
  assert.equal(etat.leves, 1, 'le double doit avoir levé au premier rendu de la Vue CDV');

  assert.ok(contientMessage(document, ILLISIBLES), 'message « données illisibles » attendu');
  for (const selecteur of ELEMENTS_DES_VUES) {
    assert.equal(document.querySelectorAll(selecteur).length, 0, `aucun élément ${selecteur}, même masqué`);
  }
  assert.ok(!sousTitre(document).includes(CHARGEMENT), `le sous-titre ne dit pas « ${CHARGEMENT} »`);
});

// SPEC-0003 CA-62
test('en public, l’en-tête affiche « Mois non publiés : » suivi des mois, dans l’ordre chronologique', () => {
  const table = versionPublique(TABLE);
  const un = monterCoquille({ table, version: 'public', meta: { ...META, mois_non_publies: ['2026-10'] } }).document;
  assert.ok(texteEntete(un).includes('Mois non publiés : Octobre 2026'), texteEntete(un));

  const deux = monterCoquille({ table, version: 'public', meta: { ...META, mois_non_publies: ['2026-07', '2026-10'] } }).document;
  assert.ok(texteEntete(deux).includes('Mois non publiés : Juillet 2026, Octobre 2026'), texteEntete(deux));
});

// SPEC-0003 CA-62
test('sans mois non publié, et toujours en nominatif, aucun texte « Mois non publiés »', () => {
  const publique = monterCoquille({ table: versionPublique(TABLE), version: 'public', meta: { ...META, mois_non_publies: [] } }).document;
  assert.ok(!contientMessage(publique, 'Mois non publiés'));
  assert.equal(norm(publique.body.textContent).includes('Mois non publiés'), false);

  const nominative = monterCoquille().document;
  assert.equal(norm(nominative.body.textContent).includes('Mois non publiés'), false);
});

// SPEC-0003 CA-76
test('la période de l’en-tête est celle des métadonnées : premier et dernier mois publiés en public', () => {
  const table = versionPublique(TABLE).filter((l) => l.annee_mois === '2026-08');
  const meta = { ...META, periode: { premier: '2026-08', dernier: '2026-08' }, mois_non_publies: ['2026-09'] };
  const { document, erreur } = monterCoquille({ table, version: 'public', meta, effectifs: [{ annee_mois: null, pole: null, effectif: 3 }, { annee_mois: '2026-08', pole: null, effectif: 3 }] });
  assert.equal(erreur, null);
  const periode = sousTitre(document);
  assert.ok(periode.includes('Août 2026'), periode);
  assert.ok(!periode.includes('Septembre 2026'), periode);
  assert.ok(!periode.includes(CHARGEMENT), periode);
});

// SPEC-0003 CA-77
test('sans mois publié, la période de l’en-tête est « aucune donnée » et la mention liste tous les mois', () => {
  const meta = { ...META, periode: { premier: '', dernier: '' }, mois_non_publies: ['2026-08', '2026-09'] };
  const { document } = monterCoquille({ table: [], version: 'public', meta, effectifs: [] });
  assert.ok(sousTitre(document).includes('aucune donnée'), sousTitre(document));
  assert.ok(texteEntete(document).includes('Mois non publiés : Août 2026, Septembre 2026'), texteEntete(document));
});
