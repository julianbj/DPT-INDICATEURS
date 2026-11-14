'use strict';
// SRV-011 — Agréger la table (SPEC-0003 section 8). Script classique, sans import ni export ES : chargé par
// une balise script dans la page (variable globale MoteurIndicateurs) et par require sous Node (tests).
//
// Quatre opérations, et aucune autre : filtrer (égalité stricte, ou appartenance à un tableau de valeurs),
// regrouper sur une ou plusieurs colonnes, sommer jh_interne et jh_at, compter les valeurs distinctes non
// vides d'une colonne. Le moteur ne connaît aucun libellé ni aucune règle métier : toute colonne qui demande
// une décision est calculée par la génération Python (ADR-0002).
//
// agreger(lignes, requete) → { total: { jh_interne, jh_at, distincts }, groupes: [{ cle, jh_interne, jh_at, distincts }] }
//   requete : { filtres?: { colonne: valeur | valeur[] }, regrouper?: colonne[], distincts?: colonne[] }
//   Les comptes ignorent "", null et undefined. Une colonne inconnue lève une exception.

(function (racine) {
  function estVide(valeur) {
    return valeur === '' || valeur === null || valeur === undefined;
  }

  function controlerColonnes(lignes, colonnes) {
    if (!lignes.length) return;
    const premiere = lignes[0];
    for (const colonne of colonnes) {
      if (!Object.prototype.hasOwnProperty.call(premiere, colonne)) {
        throw new Error('SRV-011 : colonne inconnue « ' + colonne + ' »');
      }
    }
  }

  function retenue(ligne, conditions) {
    for (const [colonne, attendu] of conditions) {
      const valeur = ligne[colonne];
      if (attendu instanceof Set) {
        if (!attendu.has(valeur)) return false;
      } else if (valeur !== attendu) {
        return false;
      }
    }
    return true;
  }

  function nouvelleMesure(aCompter) {
    const ensembles = {};
    for (const colonne of aCompter) ensembles[colonne] = new Set();
    return { jh_interne: 0, jh_at: 0, ensembles };
  }

  function cumuler(mesure, ligne, aCompter) {
    mesure.jh_interne += ligne.jh_interne;
    mesure.jh_at += ligne.jh_at;
    for (const colonne of aCompter) {
      const valeur = ligne[colonne];
      if (!estVide(valeur)) mesure.ensembles[colonne].add(valeur);
    }
  }

  function comptes(mesure) {
    const distincts = {};
    for (const [colonne, ensemble] of Object.entries(mesure.ensembles)) distincts[colonne] = ensemble.size;
    return distincts;
  }

  function agreger(lignes, requete) {
    const demande = requete || {};
    const filtres = demande.filtres || {};
    const regrouper = demande.regrouper || [];
    const aCompter = demande.distincts || [];
    controlerColonnes(lignes, [...Object.keys(filtres), ...regrouper, ...aCompter]);

    const conditions = Object.entries(filtres).map(([colonne, attendu]) => [colonne, Array.isArray(attendu) ? new Set(attendu) : attendu]);
    const total = nouvelleMesure(aCompter);
    const groupes = new Map();
    for (const ligne of lignes) {
      if (!retenue(ligne, conditions)) continue;
      cumuler(total, ligne, aCompter);
      if (!regrouper.length) continue;
      const cle = regrouper.map((colonne) => ligne[colonne]);
      const identifiant = JSON.stringify(cle);
      let groupe = groupes.get(identifiant);
      if (!groupe) {
        groupe = { cle, mesure: nouvelleMesure(aCompter) };
        groupes.set(identifiant, groupe);
      }
      cumuler(groupe.mesure, ligne, aCompter);
    }
    return {
      total: { jh_interne: total.jh_interne, jh_at: total.jh_at, distincts: comptes(total) },
      groupes: [...groupes.values()].map((g) => ({
        cle: g.cle,
        jh_interne: g.mesure.jh_interne,
        jh_at: g.mesure.jh_at,
        distincts: comptes(g.mesure),
      })),
    };
  }

  const MoteurIndicateurs = { agreger };
  if (typeof module !== 'undefined' && module.exports) module.exports = MoteurIndicateurs;
  else racine.MoteurIndicateurs = MoteurIndicateurs;
})(typeof globalThis !== 'undefined' ? globalThis : this);
