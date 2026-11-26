'use strict';
// SPEC-0010, section 2 « Image d'un graphique » : CA-7 à CA-11, CA-44 (M-31), CA-45 (M-18), et règles de navigation
// communes ECR-001 RN-7, RN-8, RN-9. Le canvas, son contexte 2D, toBlob, le presse-papiers, ClipboardItem et les URL
// d'objet sont des doubles (exports_outils.js) ; Chart.js est un double qui « dessine » ; horloge injectée.
// Le « PNG » produit par le double de toBlob est un JSON : dimensions, couleur des quatre coins, textes dessinés,
// graphiques rendus (séries et parts visibles, couleurs de texte et de grille effectives).
// Fonctionnalité non implémentée à l'écriture de ces tests : ils échouent tant que le code n'existe pas.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { visibles, contenantTexte } = require('./faux_dom');
const { FICHIER_AFFICHAGE } = require('./outils');
const {
  MENTION_NOMINATIF,
  MESSAGE_COPIE_OK,
  MESSAGE_COPIE_IMPOSSIBLE,
  DUREE_MESSAGE_MS,
  SOMBRE,
  normaliserCouleur,
  couleursThemeClair,
  attendre,
  allerA,
  exportable,
  boutonExport,
  cliquerExport,
  exporterImage,
  exporterExcel,
  filtrer,
  serialiserVisible,
  empreinteGraphique,
} = require('./exports_outils');
const { monterJeu, GRAPHIQUES, ALPHA } = require('./exports_jeu');

function messageAffiche(racine, message) {
  return contenantTexte(racine, message).length > 0;
}

/** « PNG » écrit dans le presse-papiers par le dernier appel de navigator.clipboard.write. */
async function pngCopie(page) {
  const ecriture = page.env.ecritures[page.env.ecritures.length - 1];
  assert.ok(Array.isArray(ecriture), 'navigator.clipboard.write reçoit une liste de ClipboardItem');
  assert.equal(ecriture.length, 1, 'un seul ClipboardItem');
  const element = ecriture[0];
  assert.ok(element instanceof page.env.fenetre.ClipboardItem, 'un ClipboardItem de la fenêtre');
  assert.deepEqual(element.types, ['image/png']);
  const blob = await element.getType('image/png');
  assert.equal(blob.type, 'image/png');
  return JSON.parse(await blob.text());
}

function etatPage(page, v) {
  page.horloge.avancer(DUREE_MESSAGE_MS + 1000);
  return {
    dom: serialiserVisible(v),
    active: page.document.querySelectorAll('nav [data-vue][aria-current="page"]').map((e) => e.getAttribute('data-vue')),
    graphiques: page.graphiques.instances.filter((i) => !i.detruit && v.contains(i.canvas)).map(empreinteGraphique),
  };
}

// SPEC-0010 CA-7
test('« Télécharger » d’un graphique affiché en 400 × 300 produit un PNG de 800 × 600 à coins blancs opaques, par un lien download retiré, URL révoquée', async () => {
  const page = monterJeu();
  const v = allerA(page.document, 'departement');
  const affiche = page.graphiques.graphique('evolution');
  assert.equal(affiche.canvas.clientWidth, 400, 'précondition : graphique affiché en 400 pixels CSS de large');
  const directsAvant = affiche.canvas._operationsDirectes;
  const instancesAvant = new Set(page.graphiques.instances);

  const { telechargement, png, blob } = await exporterImage(page, v, 'evolution');

  assert.equal(blob.type, 'image/png');
  assert.equal(png.largeur, 800);
  assert.equal(png.hauteur, 600);
  png.coins.forEach((coin, i) => assert.deepEqual(coin, [255, 255, 255, 255], `coin ${i} blanc opaque`));
  assert.equal(telechargement.nom, 'evolution-mensuelle_2026-11-19_NOMINATIF.png');
  assert.equal(page.document.contains(telechargement.lien), false, 'le lien download est retiré du document');
  page.horloge.avancer(1000);
  await attendre();
  assert.ok(page.env.revoquees.includes(telechargement.url), 'URL d’objet révoquée');
  // Section 2 : dessin sur un canvas hors écran, détruit après usage, jamais sur le canvas affiché.
  assert.equal(affiche.canvas._operationsDirectes, directsAvant, 'rien n’est dessiné sur le canvas affiché');
  assert.ok(page.env.appelsToBlob.length >= 1 && page.env.appelsToBlob.every((c) => c !== affiche.canvas), 'toBlob est appelé sur un canvas hors écran');
  const horsEcran = page.graphiques.instances.filter((i) => !instancesAvant.has(i));
  assert.ok(horsEcran.length >= 1, 'un graphique est rendu hors écran');
  for (const i of horsEcran) {
    assert.notEqual(i.canvas, affiche.canvas);
    assert.equal(i.detruit, true, 'le graphique hors écran est détruit après usage');
  }
});

// SPEC-0010 CA-8
test('en thème sombre, l’image est produite avec les couleurs de texte et de grille du thème clair, et le graphique affiché reste identique', async () => {
  const clair = couleursThemeClair();
  const page = monterJeu({ theme: SOMBRE });
  const v = allerA(page.document, 'departement');
  const { Chart } = page.graphiques;
  for (const id of ['evolution', 'groupes']) {
    const affiche = page.graphiques.graphique(id);
    const renduAffiche = affiche.canvas._graphiques[affiche.canvas._graphiques.length - 1];
    assert.ok(renduAffiche.couleurs.textes.every((c) => c === normaliserCouleur(SOMBRE.color)), `précondition : ${id} affiché en thème sombre`);
    const avant = empreinteGraphique(affiche);
    const defautsAvant = { color: Chart.defaults.color, borderColor: Chart.defaults.borderColor };

    const { png } = await exporterImage(page, v, id);

    const rendu = png.graphiques[png.graphiques.length - 1];
    assert.ok(rendu, `${id} : un graphique est rendu dans l’image`);
    assert.ok(rendu.couleurs.textes.length > 0, `${id} : des textes dans l’image`);
    for (const c of rendu.couleurs.textes) assert.equal(c, clair.texte, `${id} : texte du thème clair`);
    for (const c of rendu.couleurs.grilles) assert.equal(c, clair.grille, `${id} : grille du thème clair`);
    if (id === 'evolution') assert.ok(rendu.couleurs.grilles.length > 0, 'evolution : des grilles dans l’image');
    assert.deepEqual(empreinteGraphique(affiche), avant, `${id} : options, données et séries masquées du graphique affiché inchangées`);
    assert.deepEqual({ color: Chart.defaults.color, borderColor: Chart.defaults.borderColor }, defautsAvant, `${id} : thème de la page inchangé`);
  }
});

// SPEC-0010 CA-9
test('une série ou une part masquée par la légende est absente de l’image ; réaffichée, elle y figure', async () => {
  const page = monterJeu();
  const v = allerA(page.document, 'departement');
  const { cliquerLegende, estVisible, graphique } = page.graphiques;

  const evolution = graphique('evolution');
  const [premiere, seconde] = evolution.data.datasets.map((d) => d.label);
  cliquerLegende(evolution, 1);
  assert.equal(estVisible(evolution, 1), false, 'précondition : série masquée');
  let rendu = (await exporterImage(page, v, 'evolution')).png.graphiques.at(-1);
  assert.ok(!rendu.series.includes(seconde), 'série masquée absente');
  assert.ok(rendu.series.includes(premiere), 'autre série présente');
  cliquerLegende(evolution, 1);
  rendu = (await exporterImage(page, v, 'evolution')).png.graphiques.at(-1);
  assert.ok(rendu.series.includes(seconde), 'série réaffichée présente');

  const groupes = graphique('groupes');
  const part = groupes.data.labels[0];
  cliquerLegende(groupes, 0);
  assert.equal(estVisible(groupes, 0), false, 'précondition : part masquée');
  rendu = (await exporterImage(page, v, 'groupes')).png.graphiques.at(-1);
  assert.ok(!rendu.parts.includes(part), 'part masquée absente');
  assert.ok(rendu.parts.length > 0, 'les autres parts restent');
  cliquerLegende(groupes, 0);
  rendu = (await exporterImage(page, v, 'groupes')).png.graphiques.at(-1);
  assert.ok(rendu.parts.includes(part), 'part réaffichée présente');
});

// SPEC-0010 CA-10
test('« Copier » écrit un seul ClipboardItem image/png, le même PNG que « Télécharger », affiche « Image copiée. » 2,6 s, sans téléchargement', async () => {
  const page = monterJeu();
  const v = allerA(page.document, 'departement');
  const carte = exportable(v, 'groupes');
  const { png: telecharge } = await exporterImage(page, v, 'groupes');
  const telechargementsAvant = page.env.telechargements.length;

  await cliquerExport(page, boutonExport(carte, 'copier'));

  assert.equal(page.env.ecritures.length, 1, 'une écriture dans le presse-papiers');
  assert.deepEqual(await pngCopie(page), telecharge, 'même PNG que Télécharger');
  assert.equal(page.env.telechargements.length, telechargementsAvant, 'aucun téléchargement');
  assert.ok(messageAffiche(carte, MESSAGE_COPIE_OK), 'message « Image copiée. » près du graphique');
  page.horloge.avancer(DUREE_MESSAGE_MS - 1);
  assert.ok(messageAffiche(carte, MESSAGE_COPIE_OK), 'encore affiché avant 2,6 s');
  page.horloge.avancer(1);
  assert.ok(!messageAffiche(carte, MESSAGE_COPIE_OK), 'retiré après 2,6 s');
});

// SPEC-0010 CA-11
test('« Copier » sans clipboard.write, sans ClipboardItem ou refusé : « Copie impossible… », aucun téléchargement, puis « Télécharger » fonctionne', async () => {
  for (const presse of ['sans-write', 'sans-clipboard', 'sans-item', 'refus']) {
    const page = monterJeu({ presse });
    const v = allerA(page.document, 'departement');
    const carte = exportable(v, 'groupes');
    const { erreurSynchrone } = await cliquerExport(page, boutonExport(carte, 'copier'));
    assert.equal(erreurSynchrone, null, `${presse} : aucune exception hors du gestionnaire`);
    assert.ok(messageAffiche(carte, MESSAGE_COPIE_IMPOSSIBLE), `${presse} : message de copie impossible`);
    assert.ok(!messageAffiche(carte, MESSAGE_COPIE_OK), `${presse} : pas de « Image copiée. »`);
    assert.equal(page.env.telechargements.length, 0, `${presse} : aucun téléchargement automatique`);
    const { telechargement, png } = await exporterImage(page, v, 'groupes');
    assert.ok(telechargement.nom.endsWith('.png'), presse);
    assert.equal(png.largeur, 800, presse);
  }
});

// SPEC-0010 CA-44
test('la page écrit dans le presse-papiers sans jamais le lire ni écouter « paste »', async () => {
  const source = fs.readFileSync(FICHIER_AFFICHAGE, 'utf8');
  assert.doesNotMatch(source, /clipboard\s*\.\s*read(?:Text)?\b/);
  assert.doesNotMatch(source, /\breadText\b/);
  assert.doesNotMatch(source, /addEventListener\s*\(\s*['"`]paste['"`]/);
  assert.doesNotMatch(source, /\bonpaste\b/);

  const page = monterJeu();
  const v = allerA(page.document, 'departement');
  for (const [id] of GRAPHIQUES.departement) await cliquerExport(page, boutonExport(exportable(v, id), 'copier'));
  assert.equal(page.env.ecritures.length, GRAPHIQUES.departement.length, 'chaque clic écrit l’image');
  assert.deepEqual(page.env.lectures, [], 'ni read ni readText');
  assert.deepEqual(page.env.ecouteursPaste, [], 'aucun écouteur « paste »');
  const avecOnpaste = page.document.querySelectorAll('*').filter((e) => typeof e.onpaste === 'function');
  assert.deepEqual(avecOnpaste, [], 'aucun gestionnaire onpaste');
});

// SPEC-0010 CA-45
test('page nominative : la mention « NOMINATIF — usage interne » est dessinée dans l’image téléchargée comme copiée ; aucune en page publique', async () => {
  const clair = couleursThemeClair();
  const nominative = monterJeu({ theme: SOMBRE });
  let v = allerA(nominative.document, 'departement');
  const { png: telecharge } = await exporterImage(nominative, v, 'evolution');
  await cliquerExport(nominative, boutonExport(exportable(v, 'evolution'), 'copier'));
  const copie = await pngCopie(nominative);
  for (const [nom, png] of [['téléchargée', telecharge], ['copiée', copie]]) {
    const mentions = png.textes.filter((t) => t.texte.includes(MENTION_NOMINATIF));
    assert.ok(mentions.length >= 1, `image ${nom} : mention dessinée`);
    for (const m of mentions) assert.equal(m.couleur, clair.texte, `image ${nom} : mention dans la couleur de texte du thème clair`);
    assert.equal(png.largeur, 800, `image ${nom}`);
    assert.equal(png.hauteur, 600, `image ${nom}`);
  }
  const dessins = nominative.env.textesDessines.filter((t) => t.texte.includes(MENTION_NOMINATIF));
  assert.ok(dessins.length >= 2);
  for (const d of dessins) assert.equal(nominative.document.contains(d.canvas), false, 'mention dessinée sur un canvas hors écran');

  const publique = monterJeu({ version: 'public' });
  v = allerA(publique.document, 'departement');
  const { png: telechargePublic } = await exporterImage(publique, v, 'evolution');
  await cliquerExport(publique, boutonExport(exportable(v, 'evolution'), 'copier'));
  const copiePublique = await pngCopie(publique);
  for (const png of [telechargePublic, copiePublique]) {
    assert.ok(!png.textes.some((t) => t.texte.includes('NOMINATIF')), 'aucune mention dans une image de la page publique');
    assert.equal(png.largeur, 800);
  }
  assert.deepEqual(publique.env.textesDessines.filter((t) => t.texte.includes('NOMINATIF')), [], 'aucun dessin de la mention en page publique');
});

// SPEC-0010 CA-50
test('page en thème sombre : toute image exportée a les couleurs de texte et de grille du thème clair, légendes personnalisées comprises', async () => {
  const clair = couleursThemeClair();
  const page = monterJeu({ theme: SOMBRE });
  let personnalisees = 0;
  for (const nomVue of ['departement', 'cdv', 'projet', 'obc', 'collaborateur', 'prestataire']) {
    const v = allerA(page.document, nomVue);
    if (nomVue === 'collaborateur') filtrer(v, 'collaborateur', ALPHA.id_collaborateur);
    for (const [id] of GRAPHIQUES[nomVue]) {
      const affiche = page.graphiques.graphique(id);
      if (!affiche) continue;
      const etiquettes = affiche.options?.plugins?.legend?.labels;
      const personnalisee = typeof etiquettes?.generateLabels === 'function';
      const { png } = await exporterImage(page, v, id);
      const rendu = png.graphiques.at(-1);
      assert.ok(rendu, `${nomVue}/${id} : un graphique rendu dans l’image`);
      if (personnalisee && rendu.couleurs.textes.length > 0) personnalisees += 1;
      for (const c of rendu.couleurs.textes) assert.equal(c, clair.texte, `${nomVue}/${id} : texte du thème clair`);
      for (const c of rendu.couleurs.grilles) assert.equal(c, clair.grille, `${nomVue}/${id} : grille du thème clair`);
    }
  }
  assert.ok(personnalisees > 0, 'précondition : au moins une légende produite par un generateLabels personnalisé');
});

// SPEC-0010 CA-51
test('le code d’affichage n’écrit pas « NOMINATIF » en capitales ; la page nominative porte NOMINATIF dans l’image, l’Excel et le nom des fichiers', async () => {
  const code = fs.readFileSync(FICHIER_AFFICHAGE, 'utf8');
  assert.doesNotMatch(code, /NOMINATIF/, 'mot construit à l’exécution (décision n° 18)');

  const page = monterJeu();
  const v = allerA(page.document, 'departement');
  const image = await exporterImage(page, v, 'evolution');
  assert.ok(image.png.textes.some((t) => t.texte.includes(MENTION_NOMINATIF)), 'mention dans l’image');
  assert.ok(image.telechargement.nom.endsWith('_NOMINATIF.png'), image.telechargement.nom);
  const excel = await exporterExcel(page, v, 'detail');
  assert.equal(excel.classeur.valeurs[0][0], MENTION_NOMINATIF, 'première ligne de l’Excel');
  assert.ok(excel.telechargement.nom.endsWith('_NOMINATIF.xlsx'), excel.telechargement.nom);
});

// ECR-001 RN-7
test('clic sur « Télécharger » : la page reste sur la vue, dans le même état, et le navigateur reçoit le PNG sous le nom des exports', async () => {
  const page = monterJeu();
  const v = allerA(page.document, 'cdv');
  const avant = etatPage(page, v);
  const { telechargement, blob } = await exporterImage(page, v, 'jh_par_cdv');
  assert.equal(blob.type, 'image/png');
  assert.equal(telechargement.nom, 'jh-par-cdv_2026-11-19_NOMINATIF.png');
  assert.deepEqual(etatPage(page, v), avant);
});

// ECR-001 RN-8
test('clic sur « Copier », presse-papiers disponible : même vue, même état, PNG dans le presse-papiers, « Image copiée. », aucun téléchargement', async () => {
  const page = monterJeu();
  const v = allerA(page.document, 'obc');
  const avant = etatPage(page, v);
  const carte = exportable(v, 'evolution_obc');
  await cliquerExport(page, boutonExport(carte, 'copier'));
  const png = await pngCopie(page);
  assert.equal(png.largeur, 800);
  assert.ok(messageAffiche(carte, MESSAGE_COPIE_OK));
  assert.equal(page.env.telechargements.length, 0);
  assert.deepEqual(etatPage(page, v), avant);
});

// ECR-001 RN-9
test('clic sur « Copier », écriture refusée : même vue, même état, « Copie impossible… », aucun téléchargement, « Télécharger » reste disponible', async () => {
  const page = monterJeu({ presse: 'refus' });
  const v = allerA(page.document, 'projet');
  const avant = etatPage(page, v);
  const carte = exportable(v, 'consomme_mois');
  await cliquerExport(page, boutonExport(carte, 'copier'));
  assert.ok(messageAffiche(carte, MESSAGE_COPIE_IMPOSSIBLE));
  assert.equal(page.env.telechargements.length, 0);
  assert.equal(visibles(carte, '[data-entete-export] button[data-export="telecharger"]').length, 1);
  assert.deepEqual(etatPage(page, v), avant);
  const { telechargement } = await exporterImage(page, v, 'consomme_mois');
  assert.equal(telechargement.nom, 'consomme-projets-par-mois_2026-11-19_NOMINATIF.png');
});
