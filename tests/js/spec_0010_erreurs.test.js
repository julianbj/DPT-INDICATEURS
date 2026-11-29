'use strict';
// SPEC-0010, section 7 « Erreurs » et sécurité de la page : CA-38, CA-39 (M-16) ; règles de navigation communes
// ECR-001 RN-10 et RN-11. Une erreur est provoquée par les doubles : toBlob qui rend null (production de l'image),
// URL.createObjectURL qui lève (fin de l'écriture du classeur).
// L'exception est « relancée vers la console » : par la fenêtre (reportError), par une minuterie de l'horloge
// injectée, ou depuis le gestionnaire de clic ; jamais par une promesse rejetée laissée sans gestionnaire.
// Fonctionnalité non implémentée à l'écriture de ces tests : ils échouent tant que le code n'existe pas.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { visibles, contenantTexte, cliquer } = require('./faux_dom');
const { FICHIER_AFFICHAGE } = require('./outils');
const {
  MESSAGE_ECHEC,
  MESSAGE_COPIE_IMPOSSIBLE,
  MESSAGE_ILLISIBLE,
  DUREE_MESSAGE_MS,
  monterPage,
  allerA,
  exportable,
  boutonExport,
  cliquerExport,
  exporterExcel,
  exporterImage,
  serialiserVisible,
  empreinteGraphique,
  filtrer,
} = require('./exports_outils');
const { monterJeu, ALPHA, BETA, pin } = require('./exports_jeu');

function etat(page, v) {
  return {
    dom: serialiserVisible(v),
    active: page.document.querySelectorAll('nav [data-vue][aria-current="page"]').map((e) => e.getAttribute('data-vue')),
    graphiques: page.graphiques.instances.filter((i) => !i.detruit && v.contains(i.canvas)).map(empreinteGraphique),
  };
}

/** Clic sur un bouton d'export qui échoue : rend les fichiers produits et l'erreur relancée, d'où qu'elle vienne. */
async function exportEnEchec(page, bouton) {
  const { nouveaux, erreurSynchrone } = await cliquerExport(page, bouton);
  let erreurMinuterie = null;
  try {
    page.horloge.avancer(0);
  } catch (erreur) {
    erreurMinuterie = erreur;
  }
  return { nouveaux, relancee: erreurSynchrone || erreurMinuterie || page.env.erreursSignalees[0] || null };
}

function pasIllisible(page) {
  assert.equal(contenantTexte(page.document, MESSAGE_ILLISIBLE).length, 0, 'la page n’est pas dans l’état « données illisibles »');
  const sousTitre = page.document.getElementById('sous-titre');
  assert.ok(!sousTitre.textContent.includes('illisible'), 'sous-titre inchangé');
  assert.ok(visibles(page.document, 'nav [data-vue]').length > 0, 'navigation présente');
}

function messageDuree(page, racine) {
  assert.ok(contenantTexte(racine, MESSAGE_ECHEC).length > 0, '« L’export a échoué. » près de l’élément exporté');
  page.horloge.avancer(DUREE_MESSAGE_MS - 1);
  assert.ok(contenantTexte(racine, MESSAGE_ECHEC).length > 0, 'message encore affiché avant 2,6 s');
  page.horloge.avancer(1);
  assert.equal(contenantTexte(racine, MESSAGE_ECHEC).length, 0, 'message retiré après 2,6 s');
}

// SPEC-0010 CA-38
test('toBlob qui rend null ou écriture du classeur en erreur : vue et graphiques inchangés, pas d’état « données illisibles », « L’export a échoué. » 2,6 s', async () => {
  const page = monterJeu();
  const v = allerA(page.document, 'departement');
  page.horloge.avancer(10000);
  const avant = etat(page, v);

  page.env.toBlobNull = true;
  const carte = exportable(v, 'evolution');
  let resultat = await exportEnEchec(page, boutonExport(carte, 'telecharger'));
  assert.ok(resultat.relancee instanceof Error, 'toBlob null traité comme une exception, relancée');
  assert.equal(resultat.nouveaux.length, 0, 'aucun fichier');
  pasIllisible(page);
  messageDuree(page, carte);
  assert.deepEqual(etat(page, v), avant, 'vue et graphiques inchangés');

  page.env.toBlobNull = false;
  page.env.createObjectURLLeve = true;
  const detail = exportable(v, 'detail');
  resultat = await exportEnEchec(page, boutonExport(detail, 'excel'));
  assert.ok(resultat.relancee instanceof Error, 'erreur d’écriture relancée');
  assert.equal(resultat.nouveaux.length, 0);
  pasIllisible(page);
  messageDuree(page, detail);
  assert.deepEqual(etat(page, v), avant, 'vue inchangée');

  // Après l'échec, un export qui réussit fonctionne de nouveau.
  page.env.createObjectURLLeve = false;
  await exporterExcel(page, v, 'detail');
});

// SPEC-0010 CA-47
test('« Copier » quand l’image ne peut être produite : « L’export a échoué. », même si le presse-papiers refuse ; aucun téléchargement', async () => {
  for (const presse of ['disponible', 'refus']) {
    const page = monterJeu({ presse });
    const v = allerA(page.document, 'departement');
    page.env.toBlobNull = true;
    const carte = exportable(v, 'evolution');
    const { nouveaux } = await exportEnEchec(page, boutonExport(carte, 'copier'));
    assert.equal(nouveaux.length, 0, `${presse} : aucun fichier`);
    assert.equal(page.env.telechargements.length, 0, `${presse} : aucun téléchargement`);
    assert.ok(contenantTexte(carte, MESSAGE_ECHEC).length > 0, `${presse} : « L’export a échoué. »`);
    assert.equal(contenantTexte(carte, MESSAGE_COPIE_IMPOSSIBLE).length, 0, `${presse} : pas « Copie impossible… »`);
  }
});

// SPEC-0010 CA-39
test('M-16 : le code d’export n’insère pas de balisage ; un libellé hostile dans un nom de fichier ou une cellule n’ajoute aucun élément', async () => {
  const source = fs.readFileSync(FICHIER_AFFICHAGE, 'utf8');
  assert.doesNotMatch(source, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\s*\(|new\s+Function\b/);

  const hostile = '<img src=x onerror=alert(1)>';
  const table = [
    pin({ activite: hostile, ...ALPHA, annee_mois: '2026-09', pole: hostile, jh_interne: 1 }),
    pin({ activite: 'Animation', ...BETA, annee_mois: '2026-09', pole: hostile, jh_interne: 2 }),
  ];
  const page = monterPage({ table });
  const v = allerA(page.document, 'departement');
  filtrer(v, 'pole', hostile);
  cliquer(visibles(v, 'tr[data-niveau="1"][data-cle="PIN"]')[0]);
  const elements = page.document.querySelectorAll('*').length;

  const excel = await exporterExcel(page, v, 'detail');
  const image = await exporterImage(page, v, 'evolution');

  assert.equal(page.document.querySelectorAll('*').length, elements, 'aucun élément ajouté au document');
  assert.equal(page.document.querySelectorAll('img').length, 0);
  assert.equal(page.document.querySelectorAll('[onerror]').length, 0);
  for (const nom of [excel.telechargement.nom, image.telechargement.nom]) assert.match(nom, /^[a-z0-9-]+(?:_[a-z0-9-]+)*_\d{4}-\d{2}-\d{2}_NOMINATIF\.(?:png|xlsx)$/);
  assert.ok(excel.classeur.valeurs.flat().includes(hostile), 'le libellé est exporté comme du texte');
  assert.ok(excel.classeur.valeurs[1][0].includes(hostile), 'la ligne de contexte porte le libellé du filtre comme du texte');
  assert.ok(!excel.classeur.xmlFeuille.includes('<img'), 'libellé échappé dans le XML');
});

// ECR-001 RN-10
test('clic sur « Exporter en Excel » : même vue, même état (dépliages, panneaux), et le navigateur reçoit le .xlsx sous le nom des exports', async () => {
  const page = monterJeu();
  const v = allerA(page.document, 'collaborateur');
  filtrer(v, 'collaborateur', ALPHA.id_collaborateur);
  cliquer(visibles(v, '[data-categorie="1"]')[0]);
  cliquer(visibles(v, '[data-niveau="1"]')[0]);
  page.horloge.avancer(10000);
  const avant = etat(page, v);
  for (const id of ['detail', 'panneau-1']) {
    const { telechargement, octets } = await exporterExcel(page, v, id);
    assert.match(telechargement.nom, /^[a-z0-9-]+(?:_[a-z0-9-]+)*_2026-11-19_NOMINATIF\.xlsx$/);
    assert.deepEqual([...octets.subarray(0, 4)], [0x50, 0x4b, 0x03, 0x04]);
    page.horloge.avancer(10000);
    assert.deepEqual(etat(page, v), avant, `${id} : état inchangé`);
  }
});

// ECR-001 RN-11
test('clic sur un bouton d’export qui échoue : même vue, contenu et graphiques inchangés, « L’export a échoué. », pas de RN-5', async () => {
  const page = monterJeu();
  const v = allerA(page.document, 'cdv');
  page.horloge.avancer(10000);
  const avant = etat(page, v);
  page.env.toBlobNull = true;
  const carte = exportable(v, 'evolution_cdv');
  const { relancee } = await exportEnEchec(page, boutonExport(carte, 'telecharger'));
  assert.ok(relancee instanceof Error);
  pasIllisible(page);
  messageDuree(page, carte);
  assert.deepEqual(etat(page, v), avant);

  const prest = allerA(page.document, 'prestataire');
  page.horloge.avancer(10000);
  const avantPrest = etat(page, prest);
  page.env.toBlobNull = false;
  page.env.createObjectURLLeve = true;
  const detail = exportable(prest, 'detail');
  await exportEnEchec(page, boutonExport(detail, 'excel'));
  pasIllisible(page);
  messageDuree(page, detail);
  assert.deepEqual(etat(page, prest), avantPrest);
});
