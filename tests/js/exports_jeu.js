'use strict';
// Jeu synthétique commun aux tests de SPEC-0010 : une table nominative qui alimente les six vues (CDV 3 et 8,
// projets, étude, prestataire, trois catégories, postes OBC), sa version publique, les indicateurs et le référentiel
// OBC. Aucune donnée réelle : noms et identifiants fictifs. Chargé par les spec_0010_*.test.js (pas un fichier de tests).

const { ligne, META } = require('./outils');
const { monterPage } = require('./exports_outils');

const P = 'A.5.1.0';
const Q = 'A.5.2.0';
const ALPHA = { id_collaborateur: 'qaa_0001', nom: 'Fictif, Alpha' };
const BETA = { id_collaborateur: 'qbb_0002', nom: 'Fictif, Beta' };
const GAMMA = { id_collaborateur: 'qcc_0003', nom: 'Fictif, Gamma' };
const DELTA = { id_collaborateur: 'qdd_0004', nom: 'Prestataire, Delta', est_prestataire: true };
const PERSONNES = [ALPHA, BETA, GAMMA, DELTA];

const D = '3 - Data';
const S = '8 - Socles';
const PIN = 'PIN-1 Instance';
const VEILLE = 'Veille techno';
const ETUDE = '1-3 Étude X';

const cdv = (n, parent, v) => ligne({ parent, cdv: n, groupe_activite: 'CDV', regroupement_departement: parent, ordre_regroupement: n, ordre_parent: n, ...v });
const pin = (v) => ligne({ parent: PIN, groupe_activite: 'PIN', regroupement_departement: 'PIN', ordre_regroupement: 20, ordre_parent: 20, ...v });
const veille = (v) => ligne({ parent: VEILLE, groupe_activite: 'Veille', regroupement_departement: 'Veille', ordre_regroupement: 30, ordre_parent: 30, ...v });

function projet(code, libelle, classification, v = {}) {
  return {
    activite: `${code} - ${libelle}`,
    libelle_activite: libelle,
    libelle_projet: libelle,
    code_projet: code,
    cle_projet: code,
    categorie: 'Projets',
    est_projet: true,
    objet_cout: classification === 'PRARCH' ? 'ARCH-PRARCH' : classification === 'Hors Socle' ? code : 'OBJ-1',
    classification,
    poste_obc: classification === 'Hors Socle' ? 'Hors Socle' : classification === 'PRARCH' ? 'ARCH-PRARCH' : 'OBJ-1',
    ...v,
  };
}
const REFONTE = (v) => projet('P26-104', 'Refonte du portail', 'Hors Socle', v);
const CADRAGE = (v) => projet('P26-105', 'Cadrage', 'PRARCH', v);
const ANCIEN = (v) => projet('P26-300', 'Ancien', 'Hors Socle', v);
const ARCHIVAGE = (v) => projet('P25-001', 'Archivage', 'PRARCH', v);

/** Table nominative : cinq mois (mai, août, septembre 2026), deux pôles, quatre personnes dont un prestataire. */
const TABLE = [
  cdv(3, D, REFONTE({ ...ALPHA, annee_mois: '2026-08', pole: P, jh_interne: 3 })),
  cdv(3, D, REFONTE({ ...BETA, annee_mois: '2026-09', pole: P, jh_interne: 1, jh_at: 1 })),
  cdv(3, D, REFONTE({ ...DELTA, annee_mois: '2026-09', pole: P, jh_interne: 0, jh_at: 2 })),
  cdv(3, D, CADRAGE({ ...BETA, annee_mois: '2026-09', pole: P, jh_interne: 0.25 })),
  cdv(3, D, ANCIEN({ ...ALPHA, annee_mois: '2026-05', pole: P, jh_interne: 1 })),
  cdv(8, S, { activite: 'Socle réseau', socle: true, ...GAMMA, annee_mois: '2026-09', pole: Q, jh_interne: 2 }),
  cdv(8, S, { activite: 'Accompagnement', ...GAMMA, annee_mois: '2026-08', pole: Q, jh_interne: 1 }),
  pin(ARCHIVAGE({ ...ALPHA, annee_mois: '2026-08', pole: P, jh_interne: 1.5 })),
  pin({ activite: 'P24-009 - Clôture', code_projet: 'P24-009', cle_projet: 'P24-009', categorie: 'Activités projets terminés', ...ALPHA, annee_mois: '2026-09', pole: P, jh_interne: 0.5 }),
  pin({ activite: ETUDE, etude: ETUDE, ...BETA, annee_mois: '2026-09', pole: P, jh_interne: 2 }),
  pin({ activite: 'Animation', ...GAMMA, annee_mois: '2026-09', pole: P, jh_interne: 4 }),
  pin({ activite: 'Animation', ...DELTA, annee_mois: '2026-09', pole: P, jh_interne: 0, jh_at: 3 }),
  veille({ activite: 'Veille IA', ...ALPHA, annee_mois: '2026-09', pole: P, jh_interne: 1 }),
];

function versionPublique(table) {
  return table.map(({ id_collaborateur, nom, est_prestataire, rang_categorie, ...reste }) => reste);
}

const EFFECTIFS = [
  { annee_mois: null, pole: null, effectif: 4 },
  { annee_mois: '2026-05', pole: null, effectif: 1 },
  { annee_mois: '2026-08', pole: null, effectif: 3 },
  { annee_mois: '2026-09', pole: null, effectif: 4 },
];

const lp = (cle, premiere, derniere, alerte = '') => ({ cle_projet: cle, code_projet: cle, jh_par_mois: {}, premiere_saisie: premiere, derniere_saisie: derniere, alerte });

const INDICATEURS = {
  dernier_mois: '2026-09',
  lignes_projet: [lp('P25-001', '2026-08', '2026-08'), lp('P26-104', '2026-08', '2026-09'), lp('P26-105', '2026-09', '2026-09'), lp('P26-300', '2026-05', '2026-05', 'inactif')],
  planif_sans_saisie: {
    nombre: 2,
    lignes: [
      { wbs: '1.1', libelle: 'Tâche alpha un', code: 'OPC-011', objet_cout: 'ARCURB', rattachement: 'Programme Alpha' },
      { wbs: '3.1', libelle: 'Tâche orpheline', code: 'OPC-031', objet_cout: '', rattachement: '' },
    ],
  },
  base_projection_obc: { annee_reference: 2026, mois_ecoules: 9, mois_restants: 3 },
};

const budgete = (poste, interne, at) => ({ poste_obc: poste, libelle: poste, budgete: true, hors_socle: false, budget_interne: interne, budget_at: at, budget_total: interne + at });
const HORS_SOCLE_REF = { poste_obc: 'Hors Socle', libelle: 'Projets hors socle', budgete: false, hors_socle: true, budget_interne: null, budget_at: null, budget_total: null };
const POSTES_OBC = [budgete('OBJ-1', 100, 20), budgete('ARCH-PRARCH', 50, 0), HORS_SOCLE_REF];

const META_JEU = { ...META, periode: { premier: '2026-05', dernier: '2026-09' } };
const META_PUBLIC = { ...META_JEU, mois_non_publies: [] };

/** Page montée sur le jeu commun, version nominative ou publique ; mêmes options que monterPage. */
function monterJeu({ version = 'nominatif', table, ...options } = {}) {
  const publique = version === 'public';
  return monterPage({
    table: table || (publique ? versionPublique(TABLE) : TABLE),
    version,
    effectifs: publique ? EFFECTIFS : [],
    indicateurs: INDICATEURS,
    postes_obc: POSTES_OBC,
    meta: publique ? META_PUBLIC : META_JEU,
    ...options,
  });
}

/** Graphiques exportables de chaque vue (SPEC-0010 section 1) : valeur de data-graphique et début du titre. */
const GRAPHIQUES = {
  departement: [
    ['groupes', "Répartition par groupe d'activité"],
    ['parents', 'Répartition par regroupement (Parent)'],
    ['evolution', 'Évolution mensuelle'],
  ],
  cdv: [
    ['jh_par_cdv', 'JH par CDV'],
    // Révision du 2026-11-24 (SPEC-0005 CA-44, SPEC-0010 section 1) : titre sans nombre de CDV.
    ['repartition_cdv', 'Répartition des JH entre les CDV numérotées'],
    ['focus_cdv8', 'Focus CDV 8'],
    ['evolution_cdv', 'Évolution des CDV'],
  ],
  projet: [
    ['repartition_nombre', 'Répartition du nombre de projets'],
    ['repartition_consomme', 'Répartition du consommé'],
    ['projets_actifs_mois', 'Nombre de projets actifs par mois'],
    ['consomme_mois', 'Consommé projets par mois'],
  ],
  obc: [
    ['consomme_vs_prevision', 'Consommé vs prévision'],
    ['projection', "Projection à l'année"],
    ['evolution_obc', 'Évolution mensuelle des OBC'],
  ],
  collaborateur: [
    ['evolution_collaborateur', 'Évolution mensuelle'],
    ['parents_collaborateur', 'Répartition par regroupement (Parent)'],
    ['categories_collaborateur', 'Répartition Projets / Activités projets terminés / Autres activités'],
  ],
  prestataire: [
    ['parents_prestataire', 'Répartition par regroupement'],
    ['groupes_prestataire', "Répartition par groupe d'activité"],
    ['categories_prestataire', 'Répartition Projets / Activités projets terminés / Autres activités'],
    ['evolution_prestataire', 'Évolution mensuelle'],
  ],
};

/** Titre de chaque tableau « Détail… » (SPEC-0010 section 1). */
const DETAILS = {
  departement: 'Détail par regroupement (Parent)',
  cdv: 'Détail par CDV',
  projet: 'Détails des projets',
  obc: 'Détail par objet de coût',
  collaborateur: 'Détail par regroupement (Parent)',
  prestataire: 'Détail par prestataire',
};

/** Panneaux de tuile cliquable : vue → [[valeur de data-panneau, sélecteur de la tuile qui l'ouvre]]. */
const PANNEAUX = {
  projet: [
    ['nouveautes', '[data-tuile="nouveautes"]'],
    ['etudes', '[data-tuile="etudes"]'],
    ['inactifs', '[data-tuile="inactifs"]'],
    ['planif', '[data-tuile="planif"]'],
  ],
  collaborateur: [
    ['1', '[data-categorie="1"]'],
    ['2', '[data-categorie="2"]'],
    ['3', '[data-categorie="3"]'],
  ],
};

module.exports = {
  P,
  Q,
  ALPHA,
  BETA,
  GAMMA,
  DELTA,
  PERSONNES,
  D,
  S,
  PIN,
  VEILLE,
  ETUDE,
  cdv,
  pin,
  veille,
  projet,
  REFONTE,
  CADRAGE,
  ANCIEN,
  ARCHIVAGE,
  TABLE,
  versionPublique,
  EFFECTIFS,
  INDICATEURS,
  POSTES_OBC,
  HORS_SOCLE_REF,
  budgete,
  META_JEU,
  META_PUBLIC,
  monterJeu,
  GRAPHIQUES,
  DETAILS,
  PANNEAUX,
};
