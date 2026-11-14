'use strict';
// SPEC-0003 section 10 : formats d'affichage, libellés de mois, couleurs CDV et contraste.
// Fonctionnalité non implémentée à l'écriture de ces tests : ils échouent tant que le code n'existe pas.

const test = require('node:test');
const assert = require('node:assert/strict');
const { affichage, moteur, ligne, donnees, estPourcentage } = require('./outils');

const PALETTE_CDV = ['#7E9BC7', '#F5AE7E', '#7FD4BD', '#F4A0C2', '#FDD37F', '#CFB4D5', '#7FB2BC', '#D8909F', '#BDD1EA'];

// SPEC-0003 CA-39
test('formats JH, entier et pourcentage avec les séparateurs fr-FR', () => {
  const { formaterJH, formaterEntier, formaterPart } = affichage();
  const milliers = new Intl.NumberFormat('fr-FR').format(1234).replace(/\d/g, '');
  assert.equal(milliers.length, 1, 'séparateur de milliers fr-FR');
  assert.equal(formaterJH(1234.56), `1${milliers}234,6`);
  assert.equal(formaterEntier(1234), `1${milliers}234`);
  assert.ok(estPourcentage(formaterPart(37.4, 100), 37), formaterPart(37.4, 100));
  assert.ok(estPourcentage(formaterPart(5, 0), 0), formaterPart(5, 0));
  assert.ok(estPourcentage(formaterPart(0, 0), 0), formaterPart(0, 0));
});

// SPEC-0003 CA-40
test('libellé de mois : nom du mois en français suivi de l’année', () => {
  const { libelleMois } = affichage();
  assert.equal(libelleMois('2026-09'), 'Septembre 2026');
  assert.equal(libelleMois('2027-01'), 'Janvier 2027');
  assert.equal(libelleMois('2026-12'), 'Décembre 2026');
});

// SPEC-0003 CA-41
test('la couleur d’une CDV est indexée sur son numéro, pas sur l’ordre des données', () => {
  const { couleurCdv, modeleDepartement, etatInitialDepartement } = affichage();
  assert.equal(couleurCdv(3), 'var(--cdv-3)');

  const cdv3 = ligne({ parent: '3 - Trois', cdv: 3, groupe_activite: 'CDV', regroupement_departement: '3 - Trois', ordre_regroupement: 3, ordre_parent: 3 });
  const avec = [
    ligne({ parent: '1 - Un', cdv: 1, groupe_activite: 'CDV', regroupement_departement: '1 - Un', ordre_regroupement: 1, ordre_parent: 1 }),
    ligne({ parent: '2 - Deux', cdv: 2, groupe_activite: 'CDV', regroupement_departement: '2 - Deux', ordre_regroupement: 2, ordre_parent: 2 }),
    cdv3,
  ];
  const fond = (table) => modeleDepartement(donnees(table), etatInitialDepartement(), moteur()).tableau.lignes.find((l) => l.cle === '3 - Trois').fond;
  assert.equal(fond(avec), fond([cdv3]));
  assert.ok(String(fond([cdv3])).includes('--cdv-3'), 'fond de la ligne de la CDV 3 : palette CDV, numéro 3');
});

// SPEC-0003 CA-42
test('contraste : texte quasi noir sur la palette CDV, blanc sur le bleu foncé', () => {
  const { contrasteTexte } = affichage();
  for (const couleur of PALETTE_CDV) assert.equal(contrasteTexte(couleur), 'quasi-noir', couleur);
  assert.equal(contrasteTexte('#154389'), 'blanc');
});
