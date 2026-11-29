'use strict';
// SPEC-0010 (exports image et Excel dans le navigateur), section 1 « Où se trouvent les boutons » : CA-1 à CA-6, CA-42.
// Couche DOM contre le faux DOM écrit à la main (ADR-0005), Chart.js remplacé par un double, horloge injectée.
// Points d'accroche : tests/js/README.md, section « Exports (SPEC-0010) ».
// Fonctionnalité non implémentée à l'écriture de ces tests : ils échouent tant que le code n'existe pas.

const test = require('node:test');
const assert = require('node:assert/strict');
const { visibles, texte, cliquer, saisir, contenantTexte } = require('./faux_dom');
const {
  allerA,
  exportable,
  boutonExport,
  nomAccessible,
  boutonsNommes,
  cliquerExport,
  serialiserVisible,
  empreinteGraphique,
  parCle,
  filtrer,
  norm,
  DUREE_MESSAGE_MS,
} = require('./exports_outils');
const { monterJeu, GRAPHIQUES, DETAILS, PANNEAUX, ALPHA, D } = require('./exports_jeu');

const VUES_PUBLIQUES = ['departement', 'cdv', 'projet', 'obc'];

/** Passe à la vue ; dans la Vue Collaborateur, choisit le collaborateur fictif Alpha. */
function ouvrirVue(page, nom) {
  const v = allerA(page.document, nom);
  if (nom === 'collaborateur') filtrer(v, 'collaborateur', ALPHA.id_collaborateur);
  return v;
}

function ouvrirPanneaux(v, nom) {
  for (const [, tuile] of PANNEAUX[nom] || []) {
    const elements = visibles(v, tuile);
    assert.equal(elements.length, 1, `tuile ${tuile}`);
    cliquer(elements[0]);
  }
}

/** Boutons d'export visibles de chaque élément exportable de la vue : « <id>:<types triés> », triés. */
function inventaire(v) {
  return visibles(v, '[data-exportable]')
    .map((e) => {
      const types = visibles(e, '[data-entete-export] button[data-export]')
        .map((b) => b.getAttribute('data-export'))
        .sort();
      return `${e.getAttribute('data-exportable')}:${types.join(',')}`;
    })
    .sort();
}

function inventaireAttendu(nom) {
  const attendu = GRAPHIQUES[nom].map(([id]) => `${id}:copier,telecharger`);
  attendu.push('detail:excel');
  for (const [panneau] of PANNEAUX[nom] || []) attendu.push(`panneau-${panneau}:excel`);
  return attendu.sort();
}

// SPEC-0010 CA-1
test('chaque carte de graphique des vues livrées porte « Télécharger » et « Copier » dans son en-tête, et aucun autre élément de la vue', () => {
  const page = monterJeu();
  for (const [nomVue, graphiques] of Object.entries(GRAPHIQUES)) {
    const v = ouvrirVue(page, nomVue);
    for (const [id, titre] of graphiques) {
      const carte = exportable(v, id);
      assert.equal(carte.querySelectorAll(`canvas[data-graphique="${id}"]`).length, 1, `${nomVue} : la carte ${id} contient son graphique`);
      const entetes = visibles(carte, '[data-entete-export]');
      assert.equal(entetes.length, 1, `${nomVue} : un en-tête de carte pour ${id}`);
      assert.ok(norm(texte(entetes[0])).includes(norm(titre)), `${nomVue} : l'en-tête de ${id} porte le titre « ${titre} »`);

      const telecharger = boutonExport(carte, 'telecharger');
      assert.equal(nomAccessible(telecharger), 'Télécharger', `${nomVue} ${id}`);
      assert.equal(norm(telecharger.getAttribute('title')), "Télécharger l'image (PNG)", `${nomVue} ${id}`);
      assert.ok(texte(telecharger).includes('⭳'), `${nomVue} ${id} : icône ⭳`);

      const copier = boutonExport(carte, 'copier');
      assert.equal(nomAccessible(copier), 'Copier', `${nomVue} ${id}`);
      assert.equal(norm(copier.getAttribute('title')), "Copier l'image", `${nomVue} ${id}`);
      assert.ok(texte(copier).includes('⧉'), `${nomVue} ${id} : icône ⧉`);
    }
    // Aucun autre élément de la vue ne porte ces boutons.
    assert.equal(boutonsNommes(v, ['Télécharger']).length, graphiques.length, `${nomVue} : autant de « Télécharger » que de graphiques`);
    assert.equal(boutonsNommes(v, ['Copier']).length, graphiques.length, `${nomVue} : autant de « Copier » que de graphiques`);
    assert.equal(visibles(v, 'button[data-export="telecharger"]').length, graphiques.length, nomVue);
    assert.equal(visibles(v, 'button[data-export="copier"]').length, graphiques.length, nomVue);
  }
});

// SPEC-0010 CA-1 (cas limite de la section « Cas limites » : projection OBC en mois isolé)
test('la carte de la projection OBC n’affiche aucun bouton tant que le graphique est remplacé par son message (mois isolé)', () => {
  const page = monterJeu();
  const v = allerA(page.document, 'obc');
  filtrer(v, 'periode', '2026-09');
  assert.equal(visibles(v, '[data-exportable="projection"] button[data-export]').length, 0);
  assert.equal(visibles(v, 'canvas[data-graphique="projection"]').length, 0);
  filtrer(v, 'periode', '');
  boutonExport(exportable(v, 'projection'), 'telecharger');
  boutonExport(exportable(v, 'projection'), 'copier');
});

// SPEC-0010 CA-52
test('Vue OBC, mois choisi : la carte « Projection à l’année » affiche son message sans « Télécharger » ni « Copier » ; en cumul, les deux reviennent', () => {
  const page = monterJeu();
  const v = allerA(page.document, 'obc');
  filtrer(v, 'periode', '2026-09');
  const cartes = v.querySelectorAll('[data-exportable="projection"]');
  const visiblesBoutons = cartes.flatMap((c) => visibles(c, 'button[data-export]'));
  assert.deepEqual(visiblesBoutons, [], 'aucun bouton visible sur la carte de projection');
  assert.ok(contenantTexte(v, 'Disponible uniquement en vue cumulée').length > 0, 'message de la carte affiché');
  filtrer(v, 'periode', '');
  const carte = exportable(v, 'projection');
  assert.equal(visibles(carte, 'button[data-export="telecharger"]').length, 1);
  assert.equal(visibles(carte, 'button[data-export="copier"]').length, 1);
});

// SPEC-0010 CA-2
test('chacun des six tableaux « Détail… » porte « Exporter en Excel » dans son en-tête, et aucun tableau « Détail… » n’en est dépourvu', () => {
  const page = monterJeu();
  for (const [nomVue, titre] of Object.entries(DETAILS)) {
    const v = ouvrirVue(page, nomVue);
    const titres = visibles(v, 'h2, h3, h4, caption').filter((e) => norm(texte(e)).startsWith('Détail'));
    assert.ok(titres.length >= 1, `${nomVue} : un titre « Détail… »`);
    for (const t of titres) {
      const conteneur = t.closest('[data-exportable]');
      assert.ok(conteneur, `${nomVue} : le tableau « ${texte(t)} » est déclaré exportable`);
      const bouton = boutonExport(conteneur, 'excel');
      assert.equal(nomAccessible(bouton), 'Exporter en Excel', nomVue);
      assert.ok(conteneur.querySelector('table'), `${nomVue} : l'élément exportable contient le tableau`);
    }
    const detail = exportable(v, 'detail');
    assert.ok(norm(texte(visibles(detail, '[data-entete-export]')[0])).startsWith(norm(titre)), `${nomVue} : l'en-tête porte « ${titre} »`);
    assert.equal(visibles(detail, '[data-entete-export] button[data-export="excel"]').length, 1, nomVue);
  }
});

// SPEC-0010 CA-3
test('dans les Vues Projet et Collaborateur, un panneau ouvert porte « Exporter en Excel » dans son en-tête ; un panneau fermé n’en affiche aucun', () => {
  const page = monterJeu();
  for (const [nomVue, panneaux] of Object.entries(PANNEAUX)) {
    const v = ouvrirVue(page, nomVue);
    for (const [nom, tuile] of panneaux) {
      const id = `panneau-${nom}`;
      assert.equal(visibles(v, `[data-exportable="${id}"] button[data-export="excel"]`).length, 0, `${nomVue} : ${nom} fermé, sans bouton`);
      cliquer(visibles(v, tuile)[0]);
      const panneau = exportable(v, id);
      assert.ok(
        panneau.matches(`[data-panneau="${nom}"]`) || panneau.querySelector(`[data-panneau="${nom}"]`) || panneau.closest(`[data-panneau="${nom}"]`),
        `${nomVue} : l'élément exportable ${id} est le panneau ${nom}`,
      );
      assert.equal(nomAccessible(boutonExport(panneau, 'excel')), 'Exporter en Excel', `${nomVue} ${nom}`);
      cliquer(visibles(v, tuile)[0]);
      assert.equal(visibles(v, `[data-exportable="${id}"] button[data-export="excel"]`).length, 0, `${nomVue} : ${nom} refermé, sans bouton`);
    }
  }
});

// SPEC-0010 CA-4
test('la page publique porte les mêmes boutons d’export que la page nominative dans les quatre vues publiques, et aucun des vues nominatives', () => {
  const inventaires = {};
  for (const version of ['nominatif', 'public']) {
    const page = monterJeu({ version });
    inventaires[version] = {};
    let total = 0;
    for (const nom of VUES_PUBLIQUES) {
      const v = allerA(page.document, nom);
      ouvrirPanneaux(v, nom);
      inventaires[version][nom] = inventaire(v);
      total += v.querySelectorAll('[data-export]').length;
    }
    if (version === 'public') {
      const document = page.document;
      assert.equal(document.querySelectorAll('[data-vue-contenu="collaborateur"], [data-vue-contenu="prestataire"]').length, 0);
      const nominatifs = [...GRAPHIQUES.collaborateur, ...GRAPHIQUES.prestataire].map(([id]) => id);
      const ids = document.querySelectorAll('[data-exportable]').map((e) => e.getAttribute('data-exportable'));
      for (const id of nominatifs) assert.ok(!ids.includes(id), `aucun élément exportable ${id} dans la page publique`);
      assert.equal(document.querySelectorAll('[data-export]').length, total, 'aucun bouton d’export hors des quatre vues publiques');
    }
  }
  for (const nom of VUES_PUBLIQUES) {
    assert.deepEqual(inventaires.nominatif[nom], inventaireAttendu(nom), `page nominative, vue ${nom}`);
    assert.deepEqual(inventaires.public[nom], inventaires.nominatif[nom], `page publique, vue ${nom}`);
  }
});

// SPEC-0010 CA-5
test('Vue Collaborateur : aucun bouton d’export sans collaborateur choisi ; après le choix, les trois graphiques et le détail portent leurs boutons', () => {
  const page = monterJeu();
  const v = allerA(page.document, 'collaborateur');
  assert.equal(visibles(v, '[data-export]').length, 0);
  assert.equal(boutonsNommes(v).length, 0);
  filtrer(v, 'collaborateur', ALPHA.id_collaborateur);
  for (const [id] of GRAPHIQUES.collaborateur) {
    boutonExport(exportable(v, id), 'telecharger');
    boutonExport(exportable(v, id), 'copier');
  }
  const detail = exportable(v, 'detail');
  assert.ok(norm(texte(visibles(detail, '[data-entete-export]')[0])).startsWith('Détail par regroupement (Parent)'));
  boutonExport(detail, 'excel');
});

/** État observable de la vue : DOM visible (filtres, dépliages, tris, panneaux), recherche, graphiques, vue active. */
function etatVue(page, v) {
  page.horloge.avancer(DUREE_MESSAGE_MS + 1000);
  const recherche = v.querySelector('input[data-recherche]');
  return {
    dom: serialiserVisible(v),
    recherche: recherche ? recherche.value : null,
    active: page.document.querySelectorAll('nav [data-vue][aria-current="page"]').map((e) => e.getAttribute('data-vue')),
    graphiques: page.graphiques.instances.filter((i) => !i.detruit && v.contains(i.canvas)).map(empreinteGraphique),
  };
}

async function cliquerChaqueExport(page, v, nomVue) {
  const boutons = visibles(v, '[data-exportable] [data-entete-export] button[data-export]').map((b) => [b.closest('[data-exportable]').getAttribute('data-exportable'), b.getAttribute('data-export')]);
  assert.ok(boutons.length > 0, `${nomVue} : des boutons d'export`);
  for (const [id, type] of boutons) {
    const avant = etatVue(page, v);
    await cliquerExport(page, boutonExport(exportable(v, id), type));
    assert.deepEqual(etatVue(page, v), avant, `${nomVue} : état inchangé après « ${type} » sur ${id}`);
  }
}

// SPEC-0010 CA-6
test('après un clic sur n’importe quel bouton d’export, l’état de la vue est celui d’avant le clic et la vue active ne change pas', async () => {
  // Vue Département : filtre, périmètre, dépliage, tri, série masquée.
  const page = monterJeu();
  const dep = allerA(page.document, 'departement');
  filtrer(dep, 'periode', '2026-09');
  cliquer(visibles(dep, 'button[data-perimetre="hors_cdv"]')[0]);
  cliquer(visibles(dep, `tr[data-niveau="1"][data-cle="PIN"]`)[0]);
  cliquer(visibles(dep, 'tr[data-entete="2"] th[data-tri="activite"]')[0]);
  page.graphiques.cliquerLegende(page.graphiques.graphique('evolution'), 1);

  // Vue Projet (seconde page) : filtre, panneaux ouverts dont une ligne dépliée, bloc déplié, tri, recherche, série masquée.
  const pageProjet = monterJeu();
  const proj = allerA(pageProjet.document, 'projet');
  filtrer(proj, 'periode', '2026-09');
  cliquer(visibles(proj, '[data-tuile="nouveautes"]')[0]);
  cliquer(visibles(proj, '[data-tuile="etudes"]')[0]);
  const ligneEtude = visibles(proj, '[data-panneau="etudes"] tr[data-ligne-panneau]')[0];
  assert.ok(ligneEtude, 'une étude dans le panneau');
  cliquer(ligneEtude);
  assert.ok(visibles(proj, '[data-panneau="etudes"] tr[data-collaborateur]').length > 0, 'précondition : étude dépliée');
  cliquer(parCle(proj, '[data-niveau="1"]', D)[0]);
  cliquer(visibles(proj, 'tr[data-entete="2"] th[data-tri="code"]')[0]);
  saisir(visibles(proj, 'input[data-recherche]')[0], 'Refonte');
  pageProjet.graphiques.cliquerLegende(pageProjet.graphiques.graphique('consomme_mois'), 1);
  assert.equal(pageProjet.graphiques.estVisible(pageProjet.graphiques.graphique('consomme_mois'), 1), false, 'précondition : série masquée');

  await cliquerChaqueExport(page, dep, 'departement');
  await cliquerChaqueExport(pageProjet, proj, 'projet');
});

// SPEC-0010 CA-42
test('le classement des collaborateurs et le croisement prestataire × projet ne portent aucun bouton d’export', () => {
  const page = monterJeu();
  const dep = allerA(page.document, 'departement');
  const classement = visibles(dep, '[data-section="classement"]');
  assert.equal(classement.length, 1, 'classement affiché (page nominative)');
  assert.equal(classement[0].querySelectorAll('[data-export]').length, 0);
  assert.equal(boutonsNommes(classement[0]).length, 0);
  assert.equal(classement[0].closest('[data-exportable]'), null);
  assert.equal(classement[0].querySelectorAll('[data-exportable]').length, 0);

  const prest = allerA(page.document, 'prestataire');
  const croisement = visibles(prest, '[data-section="croisement"]');
  assert.equal(croisement.length, 1, 'croisement affiché');
  assert.equal(croisement[0].querySelectorAll('[data-export]').length, 0);
  assert.equal(boutonsNommes(croisement[0]).length, 0);
  assert.equal(croisement[0].closest('[data-exportable]'), null);
  assert.equal(croisement[0].querySelectorAll('[data-exportable]').length, 0);
});
