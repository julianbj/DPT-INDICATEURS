'use strict';
// Aides partagées des tests JS (SPEC-0003, SPEC-0004, SPEC-0005) : chargement des scripts du site, horloge
// injectée, lignes de table synthétiques, encodage d'un bloc de données, formats attendus.
// Interface attendue des scripts du site : voir tests/js/README.md.

const path = require('node:path');
const fs = require('node:fs');

const DOSSIER_SITE = path.join(__dirname, '..', '..', 'src', 'indicateurs', 'site');
const FICHIER_MOTEUR = path.join(DOSSIER_SITE, 'moteur.js');
const FICHIER_AFFICHAGE = path.join(DOSSIER_SITE, 'affichage.js');
const FICHIER_REFERENCE = path.join(__dirname, 'donnees', 'reference_croisee.json');

/** Charge le moteur (SRV-011) à l'appel : un fichier absent fait échouer le test, pas tout le fichier de tests. */
function moteur() {
  return require(FICHIER_MOTEUR);
}

/** Charge le code d'affichage (SRV-012, modèles de vue, couche DOM). */
function affichage() {
  return require(FICHIER_AFFICHAGE);
}

function reference() {
  return JSON.parse(fs.readFileSync(FICHIER_REFERENCE, 'utf8'));
}

/** Horloge injectée : setTimeout / clearTimeout, le temps n'avance que par `avancer(ms)`. */
function creerHorloge() {
  let maintenant = 0;
  let suivant = 1;
  const attentes = new Map();
  return {
    setTimeout(rappel, delai, ...args) {
      if (typeof rappel !== 'function') throw new Error('setTimeout avec une chaîne (M-16)');
      const id = suivant++;
      attentes.set(id, { echeance: maintenant + (Number(delai) || 0), rappel, args });
      return id;
    },
    clearTimeout(id) {
      attentes.delete(id);
    },
    setInterval() {
      throw new Error('setInterval non prévu par l’affichage');
    },
    clearInterval() {},
    avancer(ms) {
      const fin = maintenant + ms;
      for (;;) {
        const dues = [...attentes.entries()].filter(([, a]) => a.echeance <= fin).sort(([, a], [, b]) => a.echeance - b.echeance);
        if (!dues.length) break;
        const [id, attente] = dues[0];
        attentes.delete(id);
        maintenant = attente.echeance;
        attente.rappel(...attente.args);
      }
      maintenant = fin;
    },
    get enAttente() {
      return attentes.size;
    },
  };
}

const COLONNES_FAITS = [
  'annee_mois', 'id_collaborateur', 'nom', 'est_prestataire', 'pole', 'parent', 'cdv', 'groupe_activite',
  'categorie', 'activite', 'objet_cout', 'classification', 'poste_obc', 'socle', 'code_projet', 'cle_projet',
  'etude', 'jh_interne', 'jh_at',
];
const COLONNES_AFFICHAGE = ['regroupement_departement', 'ordre_regroupement', 'ordre_parent', 'libelle_activite'];

/**
 * Libellé d'activité par défaut d'une ligne synthétique (SPEC-0005 section 8) : l'activité privée de son
 * code projet de tête et de la suite d'espaces et de tirets (`-`, U+2013, U+2014) qui le suit ; l'activité
 * elle-même sans code projet, ou quand le retrait ne laisse rien. Donnée de test seulement : la page reçoit
 * cette colonne toute calculée par Python et ne la recalcule jamais.
 */
function libelleActiviteParDefaut(activite, codeProjet) {
  if (typeof activite !== 'string' || !codeProjet || !activite.startsWith(codeProjet)) return activite;
  const reste = activite.slice(codeProjet.length).replace(/^[\s\-\u2013\u2014]+/u, '');
  return reste === '' ? activite : reste;
}

/**
 * Ligne de table décodée (version nominative), avec les colonnes d'affichage calculées en Python
 * (SPEC-0004 section 7, SPEC-0005 section 8). Les valeurs par défaut décrivent une saisie hors CDV du
 * groupe « PIN ». `libelle_activite` est toujours présente : sans valeur fournie, elle est déduite de
 * `activite` et `code_projet` (`libelleActiviteParDefaut`) ; une valeur fournie dans `valeurs` est gardée
 * telle quelle.
 */
function ligne(valeurs = {}) {
  const base = {
    annee_mois: '2026-09',
    id_collaborateur: 'qaa_0001',
    nom: 'Fictif, Alpha',
    est_prestataire: false,
    pole: 'A.5.1.0',
    parent: 'PIN-1 Instance',
    cdv: null,
    groupe_activite: 'PIN',
    categorie: 'Autres activités',
    activite: 'Activité fictive',
    objet_cout: 'OBJ-1',
    classification: '',
    poste_obc: 'OBJ-1',
    socle: false,
    code_projet: '',
    cle_projet: '',
    etude: '',
    jh_interne: 1,
    jh_at: 0,
    regroupement_departement: 'PIN',
    ordre_regroupement: 10,
    ordre_parent: 10,
    ...valeurs,
  };
  if (!('libelle_activite' in valeurs)) base.libelle_activite = libelleActiviteParDefaut(base.activite, base.code_projet);
  return base;
}

/** Ligne de la table publique : sans `id_collaborateur`, `nom` ni `est_prestataire` (SPEC-0003 section 4). */
function lignePublique(valeurs = {}) {
  const l = ligne(valeurs);
  delete l.id_collaborateur;
  delete l.nom;
  delete l.est_prestataire;
  return l;
}

/** Données décodées telles que les rend `decoder` (SRV-012). */
function donnees(table, { version = 'nominatif', effectifs = [] } = {}) {
  return {
    version,
    meta: META,
    table,
    effectifs: version === 'public' ? effectifs : undefined,
    indicateurs: {},
    budget_obc: [],
  };
}

const META = {
  date_generation: '13/11/2026 à 14:05',
  periode: { premier: '2026-08', dernier: '2026-09' },
  sources: {
    charges: { sha256: 'a'.repeat(64), date_modification: '2026-10-05' },
    planif: { sha256: 'b'.repeat(64), date_modification: '2026-10-01' },
    budget_obc: { sha256: 'c'.repeat(64), date_modification: '2026-10-02' },
    bascules: { sha256: 'd'.repeat(64), date_modification: '2026-10-03' },
  },
};

/** Encode une table selon le format du bloc de données (tests/js/README.md) : dictionnaire par colonne texte. */
function encoderTable(lignes) {
  const colonnes = lignes.length ? Object.keys(lignes[0]) : [...COLONNES_FAITS, ...COLONNES_AFFICHAGE];
  const dictionnaires = {};
  for (const c of colonnes) {
    if (lignes.some((l) => typeof l[c] === 'string')) dictionnaires[c] = [...new Set(lignes.map((l) => l[c]))];
  }
  return {
    colonnes,
    dictionnaires,
    lignes: lignes.map((l) => colonnes.map((c) => (c in dictionnaires ? dictionnaires[c].indexOf(l[c]) : l[c]))),
  };
}

/** Bloc de données complet (JSON) d'une page, pour la couche DOM. */
function bloc(table, { version = 'nominatif', effectifs = [] } = {}) {
  const contenu = { version, meta: META, table: encoderTable(table), indicateurs: {}, budget_obc: [] };
  if (version === 'public') contenu.effectifs = effectifs;
  return JSON.stringify(contenu);
}

// --- Formats attendus (SPEC-0003 section 10) ------------------------------------------------------

const formatJH = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const formatEntier = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });

function jh(valeur) {
  return formatJH.format(valeur);
}

function entier(valeur) {
  return formatEntier.format(valeur);
}

/** Pourcentage : entier, une espace (ordinaire, insécable ou fine insécable), puis « % ». */
function estPourcentage(texte, valeur) {
  return new RegExp(`^${valeur}[\\u0020\\u00a0\\u202f]%$`).test(String(texte));
}

/** Lit un nombre affiché au format fr-FR (`1 234,5`). */
function lireNombre(texte) {
  return Number(String(texte).replace(/[\s  ]/g, '').replace(',', '.'));
}

module.exports = {
  DOSSIER_SITE,
  FICHIER_MOTEUR,
  FICHIER_AFFICHAGE,
  FICHIER_REFERENCE,
  COLONNES_FAITS,
  COLONNES_AFFICHAGE,
  META,
  moteur,
  affichage,
  reference,
  creerHorloge,
  libelleActiviteParDefaut,
  ligne,
  lignePublique,
  donnees,
  encoderTable,
  bloc,
  jh,
  entier,
  estPourcentage,
  lireNombre,
};
