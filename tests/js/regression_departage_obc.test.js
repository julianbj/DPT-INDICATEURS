'use strict';
// Régression : départage du tableau de la Vue OBC à consommé égal (SPEC-0007, SPEC-0011 CA-53).
// Python (`presentation_donnees`) compare les consommés arrondis à 6 décimales ; le JS comparait les totaux
// bruts, si bien que 0,1 + 0,2 (0,30000000000000004) passait devant 0,3 au lieu d'être départagé par libellé.

const test = require('node:test');
const assert = require('node:assert/strict');
const { affichage, moteur, ligne, donnees, META } = require('./outils');

const BASE = { annee_reference: 2026, mois_ecoules: 9, mois_restants: 3 };

function nonBudgete(poste) {
  return { poste_obc: poste, libelle: poste, budgete: false, hors_socle: false, budget_interne: null, budget_at: null, budget_total: null };
}

function O(poste, jhInterne) {
  return ligne({ annee_mois: '2026-09', pole: 'A.5.2.1', objet_cout: poste, classification: '', poste_obc: poste, jh_interne: jhInterne, jh_at: 0 });
}

test('à consommé égal aux erreurs d’arrondi près (0,1 + 0,2 contre 0,3), le libellé départage, comme en Python', () => {
  const { modeleObc, etatInitialObc } = affichage();
  const table = [O('ZZZPOSTE', 0.1), O('ZZZPOSTE', 0.2), O('AAAPOSTE', 0.3)];
  const d = donnees(table, {
    version: 'nominatif',
    effectifs: [],
    indicateurs: { dernier_mois: '2026-09', lignes_projet: [], planif_sans_saisie: { nombre: 0, lignes: [] }, base_projection_obc: BASE },
    postes_obc: [nonBudgete('AAAPOSTE'), nonBudgete('ZZZPOSTE')],
    meta: META,
  });
  const m = modeleObc(d, etatInitialObc(), moteur());
  assert.deepEqual(m.tableau.lignes.map((l) => l.poste_obc), ['AAAPOSTE', 'ZZZPOSTE']);
});
