'use strict';
// SPEC-0004 : Vue Département, vérifiée sur le modèle de vue (fonctions pures, ADR-0005).
// Fonctionnalité non implémentée à l'écriture de ces tests : ils échouent tant que le code n'existe pas.

const test = require('node:test');
const assert = require('node:assert/strict');
const { affichage, moteur, ligne, lignePublique, donnees, jh, entier, estPourcentage, lireNombre, META } = require('./outils');

const VIDE = 'Aucune donnée pour cette sélection.';
const NON_VISIBLE = "Cette ligne n'est pas visible avec les filtres actuels.";

/** Texte comparable : espaces (y compris insécables) réduites, apostrophe typographique ramenée à « ' ». */
function norm(texte) {
  return String(texte).replace(/[\s  ]+/g, ' ').replace(/’/g, "'").trim();
}

function modele(table, etat = {}, { version = 'nominatif', effectifs = [], moteurUtilise } = {}) {
  const { modeleDepartement, etatInitialDepartement } = affichage();
  return modeleDepartement(donnees(table, { version, effectifs }), { ...etatInitialDepartement(), ...etat }, moteurUtilise || moteur());
}

function proche(reel, attendu, tolerance = 1e-9) {
  assert.ok(Math.abs(reel - attendu) <= tolerance, `${reel} ≠ ${attendu}`);
}

function somme(liste, cle = 'total') {
  return liste.reduce((s, x) => s + x[cle], 0);
}

// Lignes de niveau 1 de CDV et de groupes, avec les colonnes d'affichage telles que Python les calcule.
const CDV = (n, libelle, valeurs = {}) =>
  ligne({ parent: `${n} - ${libelle}`, cdv: n, groupe_activite: 'CDV', regroupement_departement: `${n} - ${libelle}`, ordre_regroupement: n, ordre_parent: n, ...valeurs });
const GROUPE = (groupe, parent, ordre, valeurs = {}) =>
  ligne({ parent, groupe_activite: groupe, regroupement_departement: groupe || 'Non classé', ordre_regroupement: ordre, ordre_parent: ordre, ...valeurs });

function tuilesVides(m) {
  assert.equal(m.tuiles.total_jh, jh(0));
  assert.equal(m.tuiles.jh_interne, jh(0));
  assert.equal(m.tuiles.jh_at, jh(0));
  assert.ok(estPourcentage(m.tuiles.part_at, 0), m.tuiles.part_at);
  assert.equal(m.tuiles.effectif, '0');
  assert.equal(m.tuiles.regroupements, '0');
  assert.equal(m.tuiles.activites, '0');
}

// --- Filtres ---------------------------------------------------------------------------------------

// SPEC-0004 CA-1
test('le filtre Période propose le cumul puis chaque mois, dans l’ordre chronologique, avec son année', () => {
  const m = modele([ligne({ annee_mois: '2027-01' }), ligne({ annee_mois: '2026-11' }), ligne({ annee_mois: '2026-12' })]);
  assert.deepEqual(m.filtres.periode.map((o) => o.libelle), ['Tous les mois (cumulé)', 'Novembre 2026', 'Décembre 2026', 'Janvier 2027']);
  assert.deepEqual(m.filtres.periode.map((o) => o.valeur), [null, '2026-11', '2026-12', '2027-01']);
});

// SPEC-0004 CA-2
test('deux mois de même numéro et d’années différentes sont deux options, sans mélange', () => {
  const table = [ligne({ annee_mois: '2026-01', jh_interne: 5 }), ligne({ annee_mois: '2027-01', jh_interne: 2 })];
  const m = modele(table);
  assert.deepEqual(m.filtres.periode.map((o) => o.libelle).slice(1), ['Janvier 2026', 'Janvier 2027']);
  assert.equal(modele(table, { periode: '2027-01' }).tuiles.total_jh, jh(2));
});

// SPEC-0004 CA-3
test('le filtre Pôle OGUR trie les pôles segment par segment comme des nombres', () => {
  const m = modele([ligne({ pole: 'A.5.10.0' }), ligne({ pole: 'A.5.2.1' }), ligne({ pole: 'A.5.0.0' })]);
  assert.deepEqual(m.filtres.pole.map((o) => o.libelle), ['Tous les pôles OGUR', 'A.5.0.0', 'A.5.2.1', 'A.5.10.0']);
  assert.equal(m.filtres.pole[0].valeur, null);
});

// SPEC-0004 CA-4
test('mois et pôle s’appliquent à toute la vue, sauf l’évolution qui garde tous les mois du pôle', () => {
  const table = [
    ligne({ annee_mois: '2026-08', pole: 'P.1.0.0', id_collaborateur: 'qaa_0001', jh_interne: 1 }),
    ligne({ annee_mois: '2026-09', pole: 'P.1.0.0', id_collaborateur: 'qaa_0001', jh_interne: 2, jh_at: 1 }),
    CDV(3, 'Trois', { annee_mois: '2026-09', pole: 'P.1.0.0', id_collaborateur: 'qbb_0002', jh_interne: 4 }),
    ligne({ annee_mois: '2026-09', pole: 'Q.1.0.0', id_collaborateur: 'qcc_0003', jh_interne: 8 }),
    ligne({ annee_mois: '2026-08', pole: 'Q.1.0.0', id_collaborateur: 'qcc_0003', jh_interne: 16 }),
  ];
  const m = modele(table, { periode: '2026-09', pole: 'P.1.0.0' });
  assert.equal(m.tuiles.total_jh, jh(7));
  assert.equal(m.tuiles.jh_interne, jh(6));
  assert.equal(m.tuiles.jh_at, jh(1));
  proche(m.groupes.total, 7);
  proche(somme(m.groupes.parts), 7);
  proche(m.parents.barres.reduce((s, b) => s + b.jh_interne + b.jh_at, 0), 7);
  proche(somme(m.tableau.lignes), 7);
  assert.deepEqual(m.classement.map((c) => c.id_collaborateur).sort(), ['qaa_0001', 'qbb_0002']);
  const evolution = Object.fromEntries(m.evolution.barres.map((b) => [b.annee_mois, b.jh_interne + b.jh_at]));
  proche(evolution['2026-08'], 1);
  proche(evolution['2026-09'], 7);
});

// SPEC-0004 CA-5
test('le périmètre de regroupements ne s’applique qu’au graphique par regroupement et au tableau', () => {
  const table = [CDV(3, 'Trois', { jh_interne: 4 }), GROUPE('PIN', 'PIN-1 Instance', 20, { jh_interne: 6 })];
  const tous = modele(table);
  const cdv = modele(table, { perimetre: 'cdv' });
  const hors = modele(table, { perimetre: 'hors_cdv' });
  assert.deepEqual(cdv.parents.barres.map((b) => b.parent), ['3 - Trois']);
  assert.deepEqual(cdv.tableau.lignes.map((l) => l.cle), ['3 - Trois']);
  assert.deepEqual(hors.parents.barres.map((b) => b.parent), ['PIN-1 Instance']);
  assert.deepEqual(hors.tableau.lignes.map((l) => l.cle), ['PIN']);
  for (const m of [cdv, hors]) {
    assert.deepEqual(m.tuiles, tous.tuiles);
    assert.deepEqual(m.groupes, tous.groupes);
  }
  // Révision du 2026-11-23/24 : « CDV numérotées » retient toute ligne de `cdv` non vide, CDV 10 comprise.
  const avecDix = [...table, CDV(10, 'Dix', { jh_interne: 2 })];
  assert.deepEqual(modele(avecDix, { perimetre: 'cdv' }).parents.barres.map((b) => b.parent).sort(), ['10 - Dix', '3 - Trois']);
  assert.deepEqual(modele(avecDix, { perimetre: 'hors_cdv' }).parents.barres.map((b) => b.parent), ['PIN-1 Instance']);
});

// --- Tuiles ----------------------------------------------------------------------------------------

// SPEC-0004 CA-6
test('les tuiles affichent les totaux, la part AT, l’effectif et les comptes au format attendu', () => {
  const table = [
    GROUPE('PIN', 'PIN-1 Instance', 20, { id_collaborateur: 'qaa_0001', activite: 'X', jh_interne: 2, jh_at: 1 }),
    CDV(3, 'Trois', { id_collaborateur: 'qbb_0002', activite: 'Y', jh_interne: 1.5, jh_at: 0 }),
    GROUPE('Rituels internes opérationnels', 'RI-1 Rituels', 30, { id_collaborateur: 'qcc_at_0003', est_prestataire: true, activite: 'X', jh_interne: 0, jh_at: 3.5 }),
  ];
  const t = modele(table).tuiles;
  assert.equal(t.total_jh, jh(8));
  assert.equal(t.jh_interne, jh(3.5));
  assert.equal(t.jh_at, jh(4.5));
  assert.ok(estPourcentage(t.part_at, 56), t.part_at);
  assert.equal(t.effectif, entier(3));
  assert.equal(t.regroupements, entier(3));
  assert.equal(t.activites, entier(2));
});

// SPEC-0004 CA-7
test('un même identifiant sous deux noms compte pour un collaborateur', () => {
  const table = [
    ligne({ id_collaborateur: 'qaa_0001', nom: 'Exemple, Alice' }),
    ligne({ id_collaborateur: 'qaa_0001', nom: 'EXEMPLE Alice', activite: 'Autre' }),
  ];
  assert.equal(modele(table).tuiles.effectif, '1');
});

// SPEC-0004 CA-8
test('en version publique, la tuile Effectif est l’effectif précalculé de la combinaison choisie', () => {
  const table = [
    lignePublique({ annee_mois: '2026-08', pole: 'A.5.1.0', jh_interne: 3 }),
    lignePublique({ annee_mois: '2026-09', pole: 'A.5.1.0', jh_interne: 2 }),
    lignePublique({ annee_mois: '2026-09', pole: 'A.5.3.0', jh_interne: 1 }),
  ];
  const effectifs = [
    { annee_mois: null, pole: null, effectif: 17 },
    { annee_mois: '2026-09', pole: null, effectif: 11 },
    { annee_mois: '2026-08', pole: null, effectif: 9 },
    { annee_mois: '2026-09', pole: 'A.5.1.0', effectif: 4 },
    { annee_mois: null, pole: 'A.5.1.0', effectif: 6 },
    { annee_mois: '2026-09', pole: 'A.5.3.0', effectif: 5 },
    { annee_mois: null, pole: 'A.5.3.0', effectif: 5 },
    { annee_mois: '2026-08', pole: 'A.5.1.0', effectif: 3 },
  ];
  const opts = { version: 'public', effectifs };
  assert.equal(modele(table, {}, opts).tuiles.effectif, entier(17));
  assert.equal(modele(table, { periode: '2026-09' }, opts).tuiles.effectif, entier(11));
  assert.equal(modele(table, { periode: '2026-09', pole: 'A.5.1.0' }, opts).tuiles.effectif, entier(4));
  assert.equal(modele(table, { pole: 'A.5.1.0' }, opts).tuiles.effectif, entier(6));
});

// --- Graphiques ------------------------------------------------------------------------------------

// SPEC-0004 CA-9
test('le camembert a une part par groupe non nul, dans l’ordre de la table, puis « Non classé »', () => {
  const table = [
    GROUPE('', 'RAF Exemple', 99, { jh_interne: 1 }),
    GROUPE('Gouvernance du département', 'RI-4 Gouvernance', 60, { jh_interne: 2 }),
    GROUPE('TRF', 'TRF Transfert', 40, { jh_interne: 3 }),
    GROUPE('Veille', 'VRD Veille', 45, { jh_interne: 0, jh_at: 0 }),
    CDV(5, 'Cinq', { jh_interne: 4 }),
    GROUPE('PIN', 'PIN-1 Instance', 20, { jh_interne: 5, jh_at: 1 }),
  ];
  const m = modele(table);
  assert.deepEqual(m.groupes.parts.map((p) => p.groupe), ['CDV', 'PIN', 'TRF', 'Gouvernance du département', 'Non classé']);
  proche(somme(m.groupes.parts), 16);
  proche(m.groupes.total, 16);
  assert.equal(m.tuiles.total_jh, jh(16));
});

// SPEC-0004 CA-10
test('l’étiquette d’une part sous 3 % est masquée, celle d’une part de 3 % ou plus affichée', () => {
  const partDe = (pin, trf) => {
    const parts = modele([GROUPE('PIN', 'PIN-1 Instance', 20, { jh_interne: pin }), GROUPE('TRF', 'TRF Transfert', 40, { jh_interne: trf })]).groupes.parts;
    return Object.fromEntries(parts.map((p) => [p.groupe, p.etiquette]));
  };
  assert.deepEqual(partDe(97, 3), { PIN: true, TRF: true });
  assert.deepEqual(partDe(97.1, 2.9), { PIN: true, TRF: false });
});

// SPEC-0004 CA-11
test('un groupe et une CDV gardent leur couleur quelle que soit la sélection', () => {
  const trf = GROUPE('TRF', 'TRF Transfert', 40, { jh_interne: 3 });
  const cdv7 = CDV(7, 'Sept', { jh_interne: 2 });
  const autres = [
    CDV(1, 'Un'), CDV(2, 'Deux'), GROUPE('PIN', 'PIN-1 Instance', 20), GROUPE('Activité post projets', 'Activités post projets', 25),
    GROUPE('Veille', 'VRD Veille', 45), GROUPE('Activité MASSENA', 'AMA x', 46), GROUPE('Activité MEGA', 'AME x', 47),
    GROUPE('AIE', 'AIE x', 48), GROUPE('Activité RUN', 'Activités type RUN', 49), GROUPE('Activité diverses', 'Activités diverses', 50),
    GROUPE('Rituels internes opérationnels', 'RI-1 Rituels', 51), GROUPE('Activité de MANAGEMENT', 'RI-2 Management', 52),
    GROUPE('Rituels internes RH', 'RI-3 RH', 53), GROUPE('Gouvernance du département', 'RI-4 Gouvernance', 54), GROUPE('', 'RAF Exemple', 99),
  ];
  const seul = modele([trf, cdv7]);
  const tous = modele([...autres, trf, cdv7]);
  const couleurPart = (m, g) => m.groupes.parts.find((p) => p.groupe === g).couleur;
  const fond = (m, cle) => m.tableau.lignes.find((l) => l.cle === cle).fond;
  assert.equal(couleurPart(tous, 'TRF'), couleurPart(seul, 'TRF'));
  assert.equal(fond(tous, 'TRF'), fond(seul, 'TRF'));
  assert.equal(fond(tous, '7 - Sept'), fond(seul, '7 - Sept'));
  assert.notEqual(couleurPart(tous, 'TRF'), couleurPart(tous, 'PIN'));
});

// SPEC-0004 CA-12
test('le graphique par regroupement suit ordre_parent : la CDV 2 avant la CDV 10', () => {
  const table = [
    GROUPE('PIN', 'PIN-1 Instance', 20, { ordre_parent: 3, jh_interne: 1 }),
    ligne({ parent: '10 - Dix', cdv: 10, groupe_activite: 'CDV', regroupement_departement: '10 - Dix', ordre_regroupement: 10, ordre_parent: 2, jh_interne: 1 }),
    GROUPE('PIN', 'PIN-2 Zéro', 20, { ordre_parent: 4, jh_interne: 0, jh_at: 0 }),
    ligne({ parent: '2 - Deux', cdv: 2, groupe_activite: 'CDV', regroupement_departement: '2 - Deux', ordre_regroupement: 2, ordre_parent: 1, jh_interne: 1 }),
  ];
  assert.deepEqual(modele(table).parents.barres.map((b) => b.parent), ['2 - Deux', '10 - Dix', 'PIN-1 Instance']);
});

// SPEC-0004 CA-13
test('l’évolution a une barre par mois, chronologique ; totaux au sommet affichés à 12 barres, masqués à 13', () => {
  const mois = [];
  for (let i = 0; i < 13; i += 1) {
    const date = new Date(Date.UTC(2025, 9 + i, 1));
    mois.push(`${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  const douze = mois.slice(0, 12).reverse().map((m) => ligne({ annee_mois: m }));
  const m12 = modele(douze);
  assert.deepEqual(m12.evolution.barres.map((b) => b.annee_mois), mois.slice(0, 12));
  assert.equal(m12.evolution.totaux_affiches, true);
  const m13 = modele([...douze, ligne({ annee_mois: mois[12] })]);
  assert.equal(m13.evolution.barres.length, 13);
  assert.equal(m13.evolution.totaux_affiches, false);
});

// --- Tableau ---------------------------------------------------------------------------------------

// SPEC-0004 CA-15
test('les Parents d’un même groupe forment une ligne ; deux CDV forment deux lignes', () => {
  const table = [
    GROUPE('PIN', 'PIN-1 Instance', 20, { jh_interne: 1, jh_at: 0.5 }),
    GROUPE('PIN', 'PIN-2 Run', 20, { jh_interne: 2, jh_at: 0.25 }),
    CDV(3, 'Trois', { jh_interne: 4 }),
    CDV(7, 'Sept', { jh_interne: 5 }),
  ];
  const lignes = modele(table).tableau.lignes;
  assert.deepEqual(lignes.map((l) => l.cle), ['3 - Trois', '7 - Sept', 'PIN']);
  const pin = lignes.find((l) => l.cle === 'PIN');
  proche(pin.jh_interne, 3);
  proche(pin.jh_at, 0.75);
  proche(pin.total, 3.75);
  assert.equal(lignes.find((l) => l.cle === '3 - Trois').nature, 'CDV');
  assert.equal(pin.nature, 'Transverse');
});

// SPEC-0004 CA-16
test('ordre du niveau 1 par ordre_regroupement ; total nul omis, total négatif affiché', () => {
  const table = [
    GROUPE('', 'RAF Exemple', 99, { jh_interne: 1 }),
    GROUPE('Gouvernance du département', 'RI-4 Gouvernance', 60, { jh_interne: 2 }),
    GROUPE('TRF', 'TRF Plus', 40, { jh_interne: 2 }),
    GROUPE('TRF', 'TRF Moins', 40, { jh_interne: -2 }),
    GROUPE('Veille', 'VRD Veille', 45, { jh_interne: -1.5 }),
    GROUPE('PIN', 'PIN-1 Instance', 20, { jh_interne: 3 }),
    CDV(7, 'Sept', { jh_interne: 1 }),
    CDV(3, 'Trois', { jh_interne: 1 }),
  ];
  const m = modele(table);
  assert.deepEqual(m.tableau.lignes.map((l) => l.cle), ['3 - Trois', '7 - Sept', 'PIN', 'Veille', 'Gouvernance du département', 'Non classé']);
  proche(m.tableau.lignes.find((l) => l.cle === 'Veille').total, -1.5);
  proche(somme(m.tableau.lignes), 6.5);
});

// SPEC-0004 CA-17
test('Projets distincts compte les clés projet non vides distinctes', () => {
  const table = [
    GROUPE('PIN', 'PIN-1 Instance', 20, { activite: 'P26-104 Lot 1', cle_projet: 'P26-104' }),
    GROUPE('PIN', 'PIN-2 Run', 20, { activite: 'P26-104 Lot 2', cle_projet: 'P26-104' }),
    GROUPE('PIN', 'PIN-2 Run', 20, { activite: 'Hors projet', cle_projet: '' }),
  ];
  assert.equal(modele(table).tableau.lignes[0].projets, 1);
});

// SPEC-0004 CA-18
test('déplier PIN donne la liste à plat des activités de ses Parents, par Total JH décroissant', () => {
  const table = [
    GROUPE('PIN', 'PIN-1 Instance', 20, { activite: 'A', jh_interne: 3 }),
    GROUPE('PIN', 'PIN-2 Run', 20, { activite: 'B', jh_interne: 5 }),
    GROUPE('PIN', 'PIN-2 Run', 20, { activite: 'A', jh_interne: 1 }),
    GROUPE('PIN', 'PIN-2 Run', 20, { activite: 'C', jh_interne: 0.5 }),
  ];
  const pin = modele(table, { deplies: [['PIN']] }).tableau.lignes[0];
  assert.equal(pin.deplie, true);
  assert.deepEqual(pin.activites.map((a) => a.activite), ['B', 'A', 'C']);
  proche(pin.activites[1].total, 4);
  const replie = modele(table).tableau.lignes[0];
  assert.ok(!replie.deplie && !replie.activites);
});

// SPEC-0004 CA-19
test('colonnes de mois : tous les mois en cumul, le seul mois choisi sinon ; « – » sans JH', () => {
  const table = [
    CDV(3, 'Trois', { annee_mois: '2026-08', jh_interne: 1 }),
    CDV(3, 'Trois', { annee_mois: '2026-09', jh_interne: 2 }),
    GROUPE('PIN', 'PIN-1 Instance', 20, { annee_mois: '2026-07', jh_interne: 4 }),
  ];
  const cumul = modele(table).tableau;
  assert.deepEqual(cumul.mois, ['2026-07', '2026-08', '2026-09']);
  const cdv3 = cumul.lignes.find((l) => l.cle === '3 - Trois');
  assert.equal(cdv3.mois['2026-07'], '–');
  assert.equal(cdv3.mois['2026-09'], jh(2));
  assert.deepEqual(modele(table, { periode: '2026-08' }).tableau.mois, ['2026-08']);
});

// SPEC-0004 CA-20
test('niveau collaborateur en nominatif seulement ; en public, activité non dépliable et Effectif « — »', () => {
  const nominatif = [
    GROUPE('PIN', 'PIN-1 Instance', 20, { activite: 'A', id_collaborateur: 'qaa_0001', jh_interne: 1 }),
    GROUPE('PIN', 'PIN-1 Instance', 20, { activite: 'A', id_collaborateur: 'qbb_0002', jh_interne: 3 }),
    GROUPE('PIN', 'PIN-1 Instance', 20, { activite: 'A', id_collaborateur: 'qcc_0003', jh_interne: 0 }),
  ];
  const deplies = [['PIN'], ['PIN', 'A']];
  const activite = modele(nominatif, { deplies }).tableau.lignes[0].activites[0];
  assert.equal(activite.depliable, true);
  assert.deepEqual(activite.collaborateurs.map((c) => c.id_collaborateur), ['qbb_0002', 'qaa_0001']);
  assert.ok(estPourcentage(activite.collaborateurs[0].part, 75), activite.collaborateurs[0].part);
  assert.ok(estPourcentage(activite.collaborateurs[1].part, 25), activite.collaborateurs[1].part);

  const publique = [lignePublique({ activite: 'A', jh_interne: 4 })];
  const effectifs = [{ annee_mois: null, pole: null, effectif: 3 }];
  const activitePublique = modele(publique, { deplies }, { version: 'public', effectifs }).tableau.lignes[0].activites[0];
  assert.equal(activitePublique.depliable, false);
  assert.ok(!activitePublique.collaborateurs);
  assert.equal(activitePublique.effectif, '—');
});

// SPEC-0004 CA-21
test('un écart entre la somme des lignes et le total devient une ligne d’alerte visible', () => {
  const table = [CDV(3, 'Trois', { jh_interne: 2 }), GROUPE('PIN', 'PIN-1 Instance', 20, { jh_interne: 5 })];
  assert.equal(modele(table).tableau.alerte, null, 'données cohérentes : aucune alerte');

  const vrai = moteur();
  const fausse = {
    ...vrai,
    agreger(lignes, requete) {
      const resultat = vrai.agreger(lignes, requete);
      if ((requete.regrouper || []).includes('regroupement_departement') && resultat.groupes.length) {
        resultat.groupes[0] = { ...resultat.groupes[0], jh_interne: resultat.groupes[0].jh_interne + 0.5 };
      }
      return resultat;
    },
  };
  const alerte = modele(table, {}, { moteurUtilise: fausse }).tableau.alerte;
  const m = /^Écart de cohérence : somme des lignes \((.+) JH\) ≠ total \((.+) JH\)\.$/.exec(norm(alerte || ''));
  assert.ok(m, `ligne d'alerte attendue, obtenu : ${alerte}`);
  proche(lireNombre(m[1]), 7.5, 0.05);
  proche(lireNombre(m[2]), 7, 0.05);
});

// SPEC-0004 CA-23
test('une sélection sans ligne affiche le message vide et des tuiles à 0', () => {
  const table = [ligne({ annee_mois: '2026-08', pole: 'Q.1.0.0' }), ligne({ annee_mois: '2026-09', pole: 'P.1.0.0' })];
  const m = modele(table, { periode: '2026-09', pole: 'Q.1.0.0' });
  assert.equal(norm(m.tableau.message), VIDE);
  assert.deepEqual(m.tableau.lignes, []);
  tuilesVides(m);
  assert.deepEqual(m.classement, []);
});

// --- Classement et version publique -----------------------------------------------------------------

// SPEC-0004 CA-24
test('le classement a une ligne par collaborateur, prestataires compris, par Total JH décroissant', () => {
  const table = [
    ligne({ id_collaborateur: 'qaa_0001', jh_interne: 5 }),
    ligne({ id_collaborateur: 'qbb_at_0002', nom: 'Prestataire, qbb_at_0002', est_prestataire: true, jh_at: 9, jh_interne: 0 }),
    ligne({ id_collaborateur: 'qcc_0003', jh_interne: 1 }),
    ligne({ id_collaborateur: 'qaa_0001', activite: 'Autre', jh_interne: 0.5 }),
  ];
  const classement = modele(table).classement;
  assert.deepEqual(classement.map((c) => c.id_collaborateur), ['qbb_at_0002', 'qaa_0001', 'qcc_0003']);
  proche(classement[1].total, 5.5);
  assert.equal(modele(table.map(({ id_collaborateur, nom, est_prestataire, ...reste }) => reste), {}, { version: 'public' }).classement, null);
});

// SPEC-0004 CA-26
test('le clic sur une barre désigne la ligne de même regroupement, ou rend le message de ligne non visible', () => {
  const { cibleBarre } = affichage();
  const table = [
    GROUPE('PIN', 'PIN-1 Instance', 20, { ordre_parent: 20, jh_interne: 5 }),
    GROUPE('PIN', 'PIN-2 Run', 20, { ordre_parent: 21, jh_interne: -5 }),
    CDV(3, 'Trois', { jh_interne: 2 }),
  ];
  const m = modele(table);
  const rang = (parent) => m.parents.barres.findIndex((b) => b.parent === parent);
  assert.deepEqual(cibleBarre(m, rang('3 - Trois')), { cle: '3 - Trois' });
  const absente = cibleBarre(m, rang('PIN-1 Instance'));
  assert.equal(norm(absente.message), NON_VISIBLE);
  assert.equal(absente.cle, undefined);
});

// --- Règles complémentaires -------------------------------------------------------------------------

// SPEC-0004 CA-27
test('un collaborateur dont la seule ligne vaut 0 JH compte dans l’effectif', () => {
  const table = [ligne({ id_collaborateur: 'qaa_0001', jh_interne: 1 }), ligne({ id_collaborateur: 'qbb_0002', jh_interne: 0, jh_at: 0 })];
  assert.equal(modele(table).tuiles.effectif, '2');
});

// SPEC-0004 CA-28
test('la colonne Part est remplie aux trois niveaux, relative au niveau supérieur', () => {
  const table = [
    GROUPE('PIN', 'PIN-1 Instance', 20, { activite: 'Z', id_collaborateur: 'qpp_0009', jh_interne: 30 }),
    CDV(3, 'Trois', { activite: 'A', id_collaborateur: 'qxx_0001', jh_interne: 7 }),
    CDV(3, 'Trois', { activite: 'A', id_collaborateur: 'qyy_0002', jh_interne: 7 }),
    CDV(3, 'Trois', { activite: 'B', id_collaborateur: 'qzz_0003', jh_interne: 56 }),
  ];
  const lignes = modele(table, { deplies: [['3 - Trois'], ['3 - Trois', 'A']] }).tableau.lignes;
  const pin = lignes.find((l) => l.cle === 'PIN');
  const cdv3 = lignes.find((l) => l.cle === '3 - Trois');
  assert.ok(estPourcentage(pin.part, 30), pin.part);
  assert.ok(estPourcentage(cdv3.part, 70), cdv3.part);
  const a = cdv3.activites.find((x) => x.activite === 'A');
  assert.ok(estPourcentage(a.part, 20), a.part);
  assert.ok(estPourcentage(a.collaborateurs.find((c) => c.id_collaborateur === 'qxx_0001').part, 50));
});

// SPEC-0004 CA-29
test('Nature d’une activité = sa catégorie ; Objet de coût unique ou « plusieurs »', () => {
  const table = [
    GROUPE('PIN', 'PIN-1 Instance', 20, { activite: 'P26-104 Lot 1', categorie: 'Projets', objet_cout: 'OBJ-1' }),
    GROUPE('PIN', 'PIN-1 Instance', 20, { activite: 'P26-104 Lot 1', categorie: 'Projets', objet_cout: 'OBJ-1' }),
    GROUPE('PIN', 'PIN-1 Instance', 20, { activite: 'Mixte', categorie: 'Autres activités', objet_cout: 'OBJ-1' }),
    GROUPE('PIN', 'PIN-2 Run', 20, { activite: 'Mixte', categorie: 'Autres activités', objet_cout: 'OBJ-2' }),
    GROUPE('PIN', 'PIN-2 Run', 20, { activite: 'Avec vide', categorie: 'Autres activités', objet_cout: 'OBJ-3' }),
    GROUPE('PIN', 'PIN-2 Run', 20, { activite: 'Avec vide', categorie: 'Autres activités', objet_cout: '' }),
  ];
  const activites = Object.fromEntries(modele(table, { deplies: [['PIN']] }).tableau.lignes[0].activites.map((a) => [a.activite, a]));
  assert.equal(activites['P26-104 Lot 1'].nature, 'Projets');
  assert.equal(activites.Mixte.nature, 'Autres activités');
  assert.equal(activites['P26-104 Lot 1'].objet_cout, 'OBJ-1');
  assert.equal(activites.Mixte.objet_cout, 'plusieurs');
  assert.equal(activites['Avec vide'].objet_cout, 'OBJ-3');
});

// SPEC-0004 CA-30
test('nom affiché : le nom de la saisie la plus récente de toute la table, même filtré sur un mois antérieur', () => {
  const table = [
    ligne({ annee_mois: '2026-09', id_collaborateur: 'qaa_0001', nom: 'Exemple, Alice', activite: 'A' }),
    ligne({ annee_mois: '2026-10', id_collaborateur: 'qaa_0001', nom: 'EXEMPLE Alice', activite: 'A' }),
  ];
  for (const periode of [null, '2026-09']) {
    const m = modele(table, { periode, deplies: [['PIN'], ['PIN', 'A']] });
    assert.deepEqual(m.classement.map((c) => c.nom), ['EXEMPLE Alice'], String(periode));
    assert.deepEqual(m.tableau.lignes[0].activites[0].collaborateurs.map((c) => c.nom), ['EXEMPLE Alice'], String(periode));
  }
});

// --- Version publique et seuil mensuel des petits pôles -----------------------------------------------

// SPEC-0004 CA-31
test('en public, la tuile Effectif affiche « — » pour « Autres pôles », en cumul comme pour un mois', () => {
  const table = [
    lignePublique({ annee_mois: '2026-08', pole: 'Autres pôles', jh_interne: 2 }),
    lignePublique({ annee_mois: '2026-09', pole: 'Autres pôles', jh_interne: 3 }),
    lignePublique({ annee_mois: '2026-09', pole: 'A.5.1.0', jh_interne: 1 }),
  ];
  const effectifs = [
    { annee_mois: null, pole: null, effectif: 9 },
    { annee_mois: '2026-08', pole: null, effectif: 3 },
    { annee_mois: '2026-09', pole: null, effectif: 8 },
    { annee_mois: '2026-09', pole: 'A.5.1.0', effectif: 4 },
    { annee_mois: null, pole: 'A.5.1.0', effectif: 4 },
  ];
  const opts = { version: 'public', effectifs };
  assert.equal(modele(table, { pole: 'Autres pôles' }, opts).tuiles.effectif, '—');
  assert.equal(modele(table, { pole: 'Autres pôles', periode: '2026-09' }, opts).tuiles.effectif, '—');
});

// SPEC-0004 CA-32
test('en public, un pôle publié un seul mois reste proposé, « Autres pôles » en dernier ; hors de ce mois, sélection vide', () => {
  const table = [
    lignePublique({ annee_mois: '2026-08', pole: 'A.5.2.1', jh_interne: 2 }),
    lignePublique({ annee_mois: '2026-08', pole: 'A.5.1.0', jh_interne: 1 }),
    lignePublique({ annee_mois: '2026-09', pole: 'A.5.1.0', jh_interne: 1 }),
    lignePublique({ annee_mois: '2026-09', pole: 'Autres pôles', jh_interne: 3 }),
  ];
  const effectifs = [
    { annee_mois: null, pole: null, effectif: 9 },
    { annee_mois: '2026-08', pole: null, effectif: 6 },
    { annee_mois: '2026-09', pole: null, effectif: 7 },
    { annee_mois: '2026-08', pole: 'A.5.2.1', effectif: 3 },
    { annee_mois: null, pole: 'A.5.2.1', effectif: 3 },
    { annee_mois: '2026-08', pole: 'A.5.1.0', effectif: 3 },
    { annee_mois: '2026-09', pole: 'A.5.1.0', effectif: 3 },
    { annee_mois: null, pole: 'A.5.1.0', effectif: 3 },
  ];
  const opts = { version: 'public', effectifs };
  assert.deepEqual(modele(table, {}, opts).filtres.pole.map((o) => o.libelle), ['Tous les pôles OGUR', 'A.5.1.0', 'A.5.2.1', 'Autres pôles']);
  const m = modele(table, { pole: 'A.5.2.1', periode: '2026-09' }, opts);
  assert.equal(norm(m.tableau.message), VIDE);
  tuilesVides(m);
});

// SPEC-0004 CA-33
// Jeu précisé le 2026-11-13 : 2026-09 est un mois publié (4 collaborateurs dans le département, k = 3), et ses
// lignes de libellé vide sont celles d'un collaborateur seul dans un petit pôle (SPEC-0003 CA-57).
test('en public, le libellé vide n’est jamais proposé et ses JH comptent dans « Tous les pôles OGUR »', () => {
  const table = [
    lignePublique({ annee_mois: '2026-08', pole: 'Autres pôles', jh_interne: 2 }),
    lignePublique({ annee_mois: '2026-08', pole: 'A.5.1.0', jh_interne: 1 }),
    lignePublique({ annee_mois: '2026-09', pole: 'A.5.1.0', jh_interne: 1 }),
    lignePublique({ annee_mois: '2026-09', pole: '', jh_interne: 4 }),
  ];
  const effectifs = [
    { annee_mois: null, pole: null, effectif: 7 },
    { annee_mois: '2026-08', pole: null, effectif: 6 },
    { annee_mois: '2026-09', pole: null, effectif: 4 },
    { annee_mois: '2026-08', pole: 'A.5.1.0', effectif: 3 },
    { annee_mois: '2026-09', pole: 'A.5.1.0', effectif: 3 },
    { annee_mois: null, pole: 'A.5.1.0', effectif: 3 },
  ];
  const opts = { version: 'public', effectifs };
  const options = modele(table, {}, opts).filtres.pole;
  assert.ok(options.every((o) => o.valeur !== '' && norm(o.libelle) !== ''), JSON.stringify(options));
  const autres = modele(table, { pole: 'Autres pôles', periode: '2026-09' }, opts);
  assert.equal(norm(autres.tableau.message), VIDE);
  assert.equal(autres.tuiles.effectif, '—', 'aucun effectif embarqué pour « Autres pôles »');
  for (const tuile of ['total_jh', 'jh_interne', 'jh_at']) assert.equal(autres.tuiles[tuile], jh(0), tuile);
  assert.ok(estPourcentage(autres.tuiles.part_at, 0), autres.tuiles.part_at);
  assert.equal(autres.tuiles.regroupements, '0');
  assert.equal(autres.tuiles.activites, '0');
  assert.ok(modele(table, {}, opts).filtres.periode.some((o) => o.valeur === '2026-09'), '2026-09 est un mois publié');
  const tous = modele(table, { periode: '2026-09' }, opts);
  assert.equal(tous.tuiles.total_jh, jh(5), 'Total JH de 2026-09 : 1 (A.5.1.0) + 4 (collaborateur au libellé vide)');
  assert.equal(tous.tuiles.effectif, entier(4));
});

// SPEC-0004 CA-34
test('en public, le cumul d’un pôle non publié tous les mois porte la mention de cumul partiel', () => {
  const table = [
    ...['2026-07', '2026-08', '2026-09', '2026-10'].map((m) => lignePublique({ annee_mois: m, pole: 'A.5.1.0' })),
    lignePublique({ annee_mois: '2026-08', pole: 'A.5.2.1' }),
    lignePublique({ annee_mois: '2026-09', pole: 'A.5.2.1' }),
    lignePublique({ annee_mois: '2026-07', pole: 'A.5.3.0' }),
    lignePublique({ annee_mois: '2026-09', pole: 'A.5.3.0' }),
  ];
  const opts = { version: 'public', effectifs: [] };
  assert.equal(norm(modele(table, { pole: 'A.5.2.1' }, opts).mention_cumul_partiel), 'Cumul limité aux mois publiés pour ce pôle (Août 2026 à Septembre 2026)');
  assert.equal(norm(modele(table, { pole: 'A.5.3.0' }, opts).mention_cumul_partiel), 'Cumul limité aux mois publiés pour ce pôle (2 mois sur 4)');
});

// SPEC-0004 CA-35
test('la mention de cumul partiel est absente avec tous les pôles, un mois isolé, un pôle publié partout, en nominatif', () => {
  const publique = [
    ...['2026-07', '2026-08', '2026-09', '2026-10'].map((m) => lignePublique({ annee_mois: m, pole: 'A.5.1.0' })),
    lignePublique({ annee_mois: '2026-08', pole: 'A.5.2.1' }),
    lignePublique({ annee_mois: '2026-09', pole: 'A.5.2.1' }),
  ];
  const opts = { version: 'public', effectifs: [] };
  assert.equal(modele(publique, {}, opts).mention_cumul_partiel, null);
  assert.equal(modele(publique, { pole: 'A.5.2.1', periode: '2026-08' }, opts).mention_cumul_partiel, null);
  assert.equal(modele(publique, { pole: 'A.5.1.0' }, opts).mention_cumul_partiel, null);
  const nominative = [
    ...['2026-07', '2026-08', '2026-09', '2026-10'].map((m) => ligne({ annee_mois: m, pole: 'A.5.1.0' })),
    ligne({ annee_mois: '2026-08', pole: 'A.5.2.1' }),
  ];
  assert.equal(modele(nominative, { pole: 'A.5.2.1' }).mention_cumul_partiel, null);
  assert.equal(modele(nominative, { pole: 'A.5.1.0' }).mention_cumul_partiel, null);
});

// --- Révision du 2026-11-13 ------------------------------------------------------------------------------

// SPEC-0004 CA-36
test('au niveau 2, une activité de total nul dans la sélection est absente ; une activité de total négatif apparaît', () => {
  const pin = (activite, valeurs) => GROUPE('PIN', 'PIN-1 Instance', 20, { activite, ...valeurs });
  const table = [
    pin('Positive', { jh_interne: 3 }),
    pin('Négative', { jh_interne: -1 }),
    // Lignes non nulles qui se compensent : 2 JH interne et -2 JH AT.
    pin('Compensée', { jh_interne: 2, jh_at: 0 }),
    pin('Compensée', { jh_interne: 0, jh_at: -2 }),
    // Nulle en 2026-09 seulement (+1 et -1), non nulle en 2026-08.
    pin('Mensuelle', { annee_mois: '2026-08', jh_interne: 1 }),
    pin('Mensuelle', { annee_mois: '2026-09', jh_interne: 1 }),
    pin('Mensuelle', { annee_mois: '2026-09', jh_interne: -1 }),
  ];
  const activites = (etat) => {
    const lignes = modele(table, { deplies: [['PIN']], ...etat }).tableau.lignes;
    assert.equal(lignes.length, 1);
    return lignes[0].activites.map((a) => a.activite).sort();
  };
  assert.deepEqual(activites({}), ['Mensuelle', 'Négative', 'Positive']);
  assert.deepEqual(activites({ periode: '2026-09' }), ['Négative', 'Positive']);
});

// SPEC-0004 CA-37
test('en public, un mois non publié n’est proposé ni dans le filtre Période ni dans les graphiques', () => {
  const table = [
    lignePublique({ annee_mois: '2026-07', pole: 'A.5.1.0', jh_interne: 2 }),
    lignePublique({ annee_mois: '2026-08', pole: 'A.5.1.0', jh_interne: 3 }),
  ];
  const effectifs = [
    { annee_mois: null, pole: null, effectif: 4 },
    { annee_mois: '2026-07', pole: null, effectif: 3 },
    { annee_mois: '2026-08', pole: null, effectif: 4 },
    { annee_mois: null, pole: 'A.5.1.0', effectif: 4 },
    { annee_mois: '2026-07', pole: 'A.5.1.0', effectif: 3 },
    { annee_mois: '2026-08', pole: 'A.5.1.0', effectif: 4 },
  ];
  // La table de faits compte aussi 2026-09, non publié : il n'est cité que par les métadonnées.
  const meta = { ...META, periode: { premier: '2026-07', dernier: '2026-08' }, mois_non_publies: ['2026-09'] };
  const { modeleDepartement, etatInitialDepartement } = affichage();
  const donneesPubliques = { version: 'public', meta, table, effectifs, indicateurs: {}, budget_obc: [] };
  const m = modeleDepartement(donneesPubliques, etatInitialDepartement(), moteur());

  assert.deepEqual(m.filtres.periode.map((o) => o.libelle), ['Tous les mois (cumulé)', 'Juillet 2026', 'Août 2026']);
  assert.equal(norm(m.indication), 'Chiffres cumulés sur les 2 mois disponibles.');
  assert.deepEqual(m.evolution.barres.map((b) => b.annee_mois), ['2026-07', '2026-08']);
  assert.deepEqual(m.tableau.mois, ['2026-07', '2026-08']);
});
