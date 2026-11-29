'use strict';
// Régressions issues des revues de SPEC-0010 (exports image et Excel dans le navigateur).
//
// 1. `.boutons-export { display: flex }` l'emportait sur l'attribut `hidden` : les boutons restaient visibles
//    dans la page réelle quand le code les masquait (projection OBC en mois isolé, cas limite de SPEC-0010).
//    Le faux DOM ne calcule pas les styles : la règle est donc vérifiée dans la feuille de style elle-même.
// 2. Les couleurs de l'image d'un graphique (thème clair) recopient --neutre-texte et --neutre-bordure du bloc
//    :root de style.css : elles doivent rester identiques.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { affichage, DOSSIER_SITE } = require('./outils');

const CSS = fs.readFileSync(path.join(DOSSIER_SITE, 'style.css'), 'utf8');

/** Corps de la première règle dont le sélecteur est exactement `selecteur` ; null si elle est absente. */
function regle(css, selecteur) {
  const echappe = selecteur.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp(`(?:^|[}\\s])${echappe}\\s*\\{([^}]*)\\}`).exec(css);
  return m ? m[1] : null;
}

/** Valeur d'une variable dans le premier bloc `:root` (thème clair). */
function variableRacine(css, nom) {
  const racine = /:root\s*\{([^}]*)\}/.exec(css);
  assert.ok(racine, 'bloc :root absent de style.css');
  const m = new RegExp(`${nom}\\s*:\\s*([^;]+);`).exec(racine[1]);
  assert.ok(m, `${nom} absente du bloc :root de style.css`);
  return m[1].trim().toUpperCase();
}

test('régression SPEC-0010 : des boutons d’export portant hidden ne sont pas affichés malgré display: flex', () => {
  const corps = regle(CSS, '.boutons-export[hidden]');
  assert.ok(corps !== null, 'règle .boutons-export[hidden] absente de style.css');
  assert.match(corps, /(?:^|;|\s)display\s*:\s*none\s*(?:;|$)/, corps);
  // La règle doit suivre `.boutons-export` (même spécificité ou plus, et placée après) pour l'emporter.
  assert.ok(CSS.indexOf('.boutons-export[hidden]') > CSS.search(/(?:^|\n)\.boutons-export\s*\{/), 'règle placée avant .boutons-export');
});

test('régression SPEC-0010 : les couleurs de l’image en thème clair sont celles du bloc :root de style.css', () => {
  const { COULEURS_THEME_CLAIR } = affichage();
  assert.ok(COULEURS_THEME_CLAIR, 'COULEURS_THEME_CLAIR non exportée par affichage.js');
  assert.equal(COULEURS_THEME_CLAIR.texte.toUpperCase(), variableRacine(CSS, '--neutre-texte'));
  assert.equal(COULEURS_THEME_CLAIR.grille.toUpperCase(), variableRacine(CSS, '--neutre-bordure'));
});
