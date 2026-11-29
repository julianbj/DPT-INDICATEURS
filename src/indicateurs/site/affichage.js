'use strict';
// Affichage du site (SPEC-0003, SPEC-0004, SPEC-0005 ; fiches ECR-001, ECR-002 et ECR-003). Script
// classique, sans import ni export ES : variable globale AffichageIndicateurs dans la page, require sous Node
// (tests, ADR-0005).
//
// - SRV-012 : décodage du bloc de données ;
// - formats et couleurs (SPEC-0003 section 10), connus ici pour l'affichage seulement ;
// - modèles de la Vue Département et de la Vue CDV : fonctions pures, le moteur d'agrégation (SRV-011) est
//   injecté ;
// - couche DOM : crée des nœuds et pose du texte (textContent), jamais de balisage interprété (M-16) ;
//   les styles ne passent que par element.style (M-25). Chaque vue garde son état quand on la quitte
//   (ECR-001 RN-2).
//
// Aucune règle métier : la clé de regroupement, les rangs d'affichage et le libellé d'activité sans code
// projet sont calculés en Python (colonnes regroupement_departement, ordre_regroupement, ordre_parent,
// libelle_activite), comme la CDV, le code projet et le socle d'une ligne (cdv, code_projet, socle).

(function (racine) {
  // --- Libellés ----------------------------------------------------------------------------------

  const AUTRES_POLES = 'Autres pôles';
  const NON_CLASSE = 'Non classé';
  const TIRET_CADRATIN = '—';
  const TIRET_DEMI = '–';
  const MESSAGE_VIDE = 'Aucune donnée pour cette sélection.';
  const MESSAGE_NON_VISIBLE = "Cette ligne n'est pas visible avec les filtres actuels.";
  const MESSAGE_ILLISIBLE = 'Les données de cette page sont illisibles. Demandez un nouveau fichier à l’équipe qui le produit.';
  const DUREE_SURLIGNAGE_MS = 2600;
  const SEUIL_ETIQUETTE = 0.03;
  const BARRES_MAX_TOTAUX = 12;
  const ECART_TOLERE = 0.01;

  const MOIS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];

  // Ordre de la table des groupes d'activité de SPEC-0001 (affichage seulement).
  const GROUPES = [
    'CDV', 'PIN', 'Activité post projets', 'TRF', 'Veille', 'Activité MASSENA', 'Activité MEGA', 'AIE', 'Activité RUN',
    'Activité diverses', 'Rituels internes opérationnels', 'Activité de MANAGEMENT', 'Rituels internes RH',
    'Gouvernance du département',
  ];

  // --- Couleurs (SPEC-0003 section 10) ------------------------------------------------------------
  // Valeurs des 16 couleurs de marque et de la palette CDV, identiques à style.css : le canvas des
  // graphiques ne lit pas les variables CSS.

  const MARQUE = {
    jaune: '#FBAA00', orange: '#EE7326', 'rose-vif': '#EA528E', violet: '#A877B2', bordeaux: '#B32340',
    'bleu-petrole': '#056B7D', 'vert-turquoise': '#00A97A', 'bleu-fonce': '#154389', 'bleu-moyen': '#006FB8',
    'bleu-acier': '#7BA3D6', 'bleu-gris': '#C9D7EC', 'vert-eau-clair': '#41BCA0', taupe: '#A89263',
    'beige-dore': '#BD9973', 'beige-rose': '#DDB788', 'beige-clair': '#E9DACA',
  };
  // Les 14 couleurs de marque autres que le bleu foncé et le bleu moyen, dans l'ordre de la charte :
  // une par groupe, dans l'ordre de GROUPES, assombrie de 15 % (color-mix(in srgb, couleur 85%, black)).
  const MARQUE_GROUPES = [
    'jaune', 'orange', 'rose-vif', 'violet', 'bordeaux', 'bleu-petrole', 'vert-turquoise', 'bleu-acier', 'bleu-gris',
    'vert-eau-clair', 'taupe', 'beige-dore', 'beige-rose', 'beige-clair',
  ];
  const PALETTE_CDV = ['#7E9BC7', '#F5AE7E', '#7FD4BD', '#F4A0C2', '#FDD37F', '#CFB4D5', '#7FB2BC', '#D8909F', '#BDD1EA'];
  const NEUTRE = '#8C8C8C';
  const BLANC = '#FFFFFF';
  const QUASI_NOIR = '#1A1A1A';
  const SERIE_INTERNE = MARQUE['bleu-moyen'];
  const SERIE_AT = MARQUE['vert-turquoise'];

  function versRvb(hex) {
    const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(hex).trim());
    if (!m) throw new Error('couleur hexadécimale attendue');
    return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
  }

  function versHex(rvb) {
    return '#' + rvb.map((c) => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, '0').toUpperCase()).join('');
  }

  function assombrir(hex, proportion) {
    return versHex(versRvb(hex).map((c) => c * proportion));
  }

  function luminance(hex) {
    const [r, v, b] = versRvb(hex).map((c) => {
      const s = c / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * v + 0.0722 * b;
  }

  function contraste(a, b) {
    const [claire, sombre] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (claire + 0.05) / (sombre + 0.05);
  }

  /** Couleur de texte au meilleur contraste WCAG sur `fond` : "blanc" ou "quasi-noir". */
  function contrasteTexte(fond) {
    return contraste(fond, BLANC) >= contraste(fond, QUASI_NOIR) ? 'blanc' : 'quasi-noir';
  }

  function estNumeroPalette(numero) {
    return Number.isInteger(numero) && numero >= 1 && numero <= PALETTE_CDV.length;
  }

  /** Couleur d'une CDV, indexée sur son numéro (palette CDV de style.css) ; ton neutre hors de 1 à 9. */
  function couleurCdv(numero) {
    return estNumeroPalette(numero) ? `var(--cdv-${numero})` : 'var(--neutre-non-classe)';
  }

  function hexCdv(numero) {
    return estNumeroPalette(numero) ? PALETTE_CDV[numero - 1] : NEUTRE;
  }

  /** Couleur (hexadécimale, utilisable par le canvas) d'un groupe d'activité, indexée sur son nom. */
  function couleurGroupe(nom) {
    const rang = GROUPES.indexOf(nom);
    return rang < 0 ? NEUTRE : assombrir(MARQUE[MARQUE_GROUPES[rang]], 0.85);
  }

  function fondGroupe(nom) {
    const rang = GROUPES.indexOf(nom);
    return rang < 0 ? 'var(--neutre-non-classe)' : `var(--groupe-${rang + 1})`;
  }

  function texteSur(hex) {
    return contrasteTexte(hex) === 'blanc' ? 'var(--texte-sur-fonce)' : 'var(--texte-sur-clair)';
  }

  // --- Formats (SPEC-0003 section 10) ------------------------------------------------------------

  const FORMAT_JH = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: 'negative' });
  const FORMAT_ENTIER = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0, signDisplay: 'negative' });

  function formaterJH(valeur) {
    return FORMAT_JH.format(valeur);
  }

  function formaterEntier(valeur) {
    return FORMAT_ENTIER.format(valeur);
  }

  /** Part entière de `valeur` dans `total`, suivie d'une espace insécable et de « % » ; « 0 % » si le total est nul. */
  function formaterPart(valeur, total) {
    const part = total ? Math.round((valeur / total) * 100) : 0;
    return `${formaterEntier(part)} %`;
  }

  /** `2026-09` → `Septembre 2026` : un mois n'est jamais affiché sans son année. */
  function libelleMois(anneeMois) {
    const m = /^(\d{4})-(\d{2})$/.exec(String(anneeMois));
    if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return String(anneeMois);
    return `${MOIS[Number(m[2]) - 1]} ${m[1]}`;
  }

  // --- Décodage (SRV-012) ------------------------------------------------------------------------

  const COLONNES_REQUISES = [
    'annee_mois', 'pole', 'parent', 'cdv', 'groupe_activite', 'categorie', 'activite', 'libelle_activite', 'objet_cout', 'classification',
    'poste_obc', 'code_projet', 'socle', 'cle_projet', 'etude', 'jh_interne', 'jh_at', 'regroupement_departement', 'ordre_regroupement',
    'ordre_parent', 'est_projet', 'libelle_projet',
  ];
  // `rang_categorie` et `est_prestataire` : colonnes Python dont dépendent les Vues Collaborateur et Prestataire.
  const COLONNES_NOMINATIVES = ['id_collaborateur', 'nom', 'est_prestataire', 'rang_categorie'];
  // Troisième version du gabarit : la page individuelle (SPEC-0012, ECR-008).
  const VERSION_INDIVIDUELLE = 'individuel';

  function illisible(raison) {
    return new Error(`bloc de données illisible : ${raison}`);
  }

  function estObjet(valeur) {
    return valeur !== null && typeof valeur === 'object' && !Array.isArray(valeur);
  }

  /** Table encodée par dictionnaires → une ligne (objet) par élément, dans l'ordre. */
  function decoderTable(table) {
    if (!estObjet(table) || !Array.isArray(table.colonnes) || !estObjet(table.dictionnaires) || !Array.isArray(table.lignes)) {
      throw illisible('table');
    }
    const colonnes = table.colonnes;
    for (const c of colonnes) {
      if (typeof c !== 'string' || c === '__proto__') throw illisible('colonne');
    }
    const dictionnaires = colonnes.map((c) => {
      if (!Object.prototype.hasOwnProperty.call(table.dictionnaires, c)) return null;
      const valeurs = table.dictionnaires[c];
      if (!Array.isArray(valeurs)) throw illisible('dictionnaire');
      return valeurs;
    });
    return table.lignes.map((cellules) => {
      if (!Array.isArray(cellules) || cellules.length !== colonnes.length) throw illisible('ligne');
      const ligne = {};
      colonnes.forEach((colonne, i) => {
        const dictionnaire = dictionnaires[i];
        const cellule = cellules[i];
        if (dictionnaire) {
          if (!Number.isInteger(cellule) || cellule < 0 || cellule >= dictionnaire.length) throw illisible('indice');
          ligne[colonne] = dictionnaire[cellule];
        } else {
          ligne[colonne] = cellule;
        }
      });
      return ligne;
    });
  }

  /** Catégories du bloc nominatif (SPEC-0008 section 4) : `[{ rang, libelle }]` ; absentes : `[]`. */
  function decoderCategories(categories) {
    if (categories === undefined) return [];
    if (!Array.isArray(categories)) throw illisible('catégories');
    for (const c of categories) {
      if (!estObjet(c) || !Number.isInteger(c.rang) || typeof c.libelle !== 'string') throw illisible('catégorie');
    }
    return categories.map((c) => ({ rang: c.rang, libelle: c.libelle }));
  }

  function exigerColonnes(table, requises) {
    for (const c of requises) {
      if (!table.colonnes.includes(c)) throw illisible('colonne absente');
    }
  }

  /**
   * Bloc de la page individuelle (SPEC-0012 section 4, ECR-008) : lignes du titulaire (sans identifiant ni nom),
   * table publique et effectifs tels que la page publique les embarque, titulaire, pôle et mois de la table.
   */
  function decoderIndividuel(brut) {
    const meta = brut.meta;
    if (typeof meta.titulaire !== 'string' || typeof meta.pole_titulaire !== 'string') throw illisible('titulaire');
    if (!Array.isArray(meta.mois_table) || !meta.mois_table.every((m) => typeof m === 'string')) throw illisible('mois de la table');
    if (!Array.isArray(meta.mois_non_publies)) throw illisible('mois non publiés');
    const table = decoderTable(brut.table);
    exigerColonnes(brut.table, [...COLONNES_REQUISES, 'rang_categorie']);
    const tablePublique = decoderTable(brut.table_publique);
    exigerColonnes(brut.table_publique, COLONNES_REQUISES);
    if (!Array.isArray(brut.effectifs)) throw illisible('effectifs');
    return {
      version: VERSION_INDIVIDUELLE,
      meta,
      table,
      table_publique: tablePublique,
      effectifs: brut.effectifs,
      indicateurs: {},
      budget_obc: [],
      postes_obc: [],
      categories: decoderCategories(brut.categories),
    };
  }

  /**
   * Bloc de données (texte JSON) → { version, meta, table, effectifs, indicateurs, budget_obc, postes_obc, categories } ;
   * version `individuel` : voir decoderIndividuel.
   */
  function decoder(texte) {
    if (typeof texte !== 'string') throw illisible('absent');
    const brut = JSON.parse(texte);
    if (!estObjet(brut)) throw illisible('racine');
    if (brut.version !== 'nominatif' && brut.version !== 'public' && brut.version !== VERSION_INDIVIDUELLE) throw illisible('version');
    if (!estObjet(brut.meta)) throw illisible('métadonnées');
    if (brut.version === VERSION_INDIVIDUELLE) return decoderIndividuel(brut);
    const table = decoderTable(brut.table);
    exigerColonnes(brut.table, brut.version === 'nominatif' ? [...COLONNES_REQUISES, ...COLONNES_NOMINATIVES] : COLONNES_REQUISES);
    let effectifs;
    if (brut.version === 'public') {
      if (!Array.isArray(brut.effectifs)) throw illisible('effectifs');
      effectifs = brut.effectifs;
    }
    return {
      version: brut.version,
      meta: brut.meta,
      table,
      effectifs,
      indicateurs: estObjet(brut.indicateurs) ? brut.indicateurs : {},
      budget_obc: Array.isArray(brut.budget_obc) ? brut.budget_obc : [],
      postes_obc: Array.isArray(brut.postes_obc) ? brut.postes_obc : [],
      categories: brut.version === 'nominatif' ? decoderCategories(brut.categories) : [],
    };
  }

  // --- Modèle de la Vue Département (fonctions pures, SPEC-0004) ---------------------------------

  function etatInitialDepartement() {
    return { periode: null, pole: null, perimetre: 'tous', deplies: [], tri: {} };
  }

  const comparateurTexte = new Intl.Collator('fr', { sensitivity: 'base', numeric: true });

  function comparerTexte(a, b) {
    return comparateurTexte.compare(String(a), String(b));
  }

  /** Pôles triés segment par segment, comme des nombres quand les segments en sont. */
  function comparerPoles(a, b) {
    const sa = String(a).split('.');
    const sb = String(b).split('.');
    for (let i = 0; i < Math.max(sa.length, sb.length); i += 1) {
      if (sa[i] === undefined) return -1;
      if (sb[i] === undefined) return 1;
      const na = /^\d+$/.test(sa[i]) ? Number(sa[i]) : NaN;
      const nb = /^\d+$/.test(sb[i]) ? Number(sb[i]) : NaN;
      const ecart = !Number.isNaN(na) && !Number.isNaN(nb) ? na - nb : comparerTexte(sa[i], sb[i]);
      if (ecart) return ecart;
    }
    return 0;
  }

  function estNul(valeur) {
    return Math.abs(valeur) < 1e-9;
  }

  function total(mesure) {
    return mesure.jh_interne + mesure.jh_at;
  }

  function cellulesMois(moisColonnes, groupes, index) {
    const parMois = {};
    for (const m of moisColonnes) parMois[m] = TIRET_DEMI;
    for (const g of groupes) {
      const m = g.cle[index];
      if (m in parMois && !estNul(total(g))) parMois[m] = formaterJH(total(g));
    }
    return parMois;
  }

  function alerteEcart(somme, attendu) {
    if (Math.abs(somme - attendu) <= ECART_TOLERE) return null;
    return `Écart de cohérence : somme des lignes (${formaterJH(somme)} JH) ≠ total (${formaterJH(attendu)} JH).`;
  }

  function triDe(etat, niveau) {
    const tri = etat.tri && etat.tri[niveau];
    return tri && tri.colonne ? tri : { colonne: 'total', sens: 'desc' };
  }

  function trier(lignes, tri, libelle) {
    const signe = tri.sens === 'asc' ? 1 : -1;
    const texte = typeof (lignes[0] || {})[tri.colonne] === 'string';
    return [...lignes].sort((a, b) => {
      const ecart = texte ? comparerTexte(a[tri.colonne], b[tri.colonne]) : a[tri.colonne] - b[tri.colonne];
      return signe * ecart || comparerTexte(a[libelle], b[libelle]);
    });
  }

  function estDeplie(etat, chemin) {
    return (etat.deplies || []).some((d) => Array.isArray(d) && d.length === chemin.length && d.every((x, i) => x === chemin[i]));
  }

  function distinctsNonVides(groupes) {
    return groupes.map((g) => g.cle[0]).filter((v) => v !== '' && v !== null && v !== undefined);
  }

  /** Repères tirés des lignes (aucune règle : ce sont des colonnes calculées en Python). */
  function reperes(table) {
    const regroupements = new Map();
    const parents = new Map();
    const noms = new Map();
    for (const l of table) {
      const r = regroupements.get(l.regroupement_departement) || { ordre: l.ordre_regroupement, cdv: null };
      if (r.cdv === null && l.cdv !== null && l.cdv !== undefined) r.cdv = l.cdv;
      regroupements.set(l.regroupement_departement, r);
      if (!parents.has(l.parent)) {
        parents.set(l.parent, { regroupement: l.regroupement_departement, ordre: l.ordre_parent, cdv: l.cdv === undefined ? null : l.cdv, groupe: l.groupe_activite || '' });
      }
      if (l.id_collaborateur !== undefined) {
        const connu = noms.get(l.id_collaborateur);
        if (!connu || l.annee_mois >= connu.mois) noms.set(l.id_collaborateur, { mois: l.annee_mois, nom: l.nom });
      }
    }
    return { regroupements, parents, noms };
  }

  /**
   * Filtres Période et Pôle OGUR, communs aux vues (SPEC-0004 section 1, SPEC-0005 section 1) : mois de la
   * table, options des deux listes, filtres de base de la sélection et mention de cumul partiel (version
   * publique, pôle choisi en cumul). `garderMois` restreint les mois proposés (Vue OBC : année de référence).
   * `moisImposes` remplace les mois de la table (page individuelle : tous les mois de la table de faits, SPEC-0012).
   */
  function filtresCommuns(agreger, publique, etat, garderMois, moisImposes) {
    const periode = etat.periode === undefined ? null : etat.periode;
    const pole = etat.pole === undefined ? null : etat.pole;
    const retenu = typeof garderMois === 'function' ? garderMois : () => true;
    const moisTable = Array.isArray(moisImposes) ? moisImposes.map(String) : distinctsNonVides(agreger({ regrouper: ['annee_mois'] }).groupes);
    const mois = [...new Set(moisTable)].filter(retenu).sort();
    const polesPresents = distinctsNonVides(agreger({ regrouper: ['pole'] }).groupes);
    const poles = polesPresents.filter((p) => !publique || p !== AUTRES_POLES).sort(comparerPoles);
    if (publique && polesPresents.includes(AUTRES_POLES)) poles.push(AUTRES_POLES);
    const valeursCdv = agreger({ regrouper: ['cdv'] }).groupes.map((g) => g.cle[0]).filter((v) => v !== null && v !== undefined);

    const base = {};
    if (periode !== null) base.annee_mois = periode;
    if (pole !== null) base.pole = pole;

    // Mois où le pôle choisi a des lignes (version publique : mois où il est publié) ; null sans pôle.
    const moisPublies = pole === null ? null : distinctsNonVides(agreger({ filtres: { pole }, regrouper: ['annee_mois'] }).groupes).filter(retenu).sort();
    let mention = null;
    if (publique && periode === null && pole !== null) {
      const publies = moisPublies;
      if (publies.length < mois.length) {
        const rangs = publies.map((m) => mois.indexOf(m));
        const suivis = rangs.length > 0 && rangs[rangs.length - 1] - rangs[0] + 1 === rangs.length;
        let detail;
        if (suivis && publies.length === 1) detail = libelleMois(publies[0]);
        else if (suivis) detail = `${libelleMois(publies[0])} à ${libelleMois(publies[publies.length - 1])}`;
        else detail = `${publies.length} mois sur ${mois.length}`;
        mention = `Cumul limité aux mois publiés pour ce pôle (${detail})`;
      }
    }
    return {
      periode,
      pole,
      mois,
      valeursCdv,
      base,
      mention,
      moisPublies,
      options: {
        periode: [{ valeur: null, libelle: 'Tous les mois (cumulé)' }, ...mois.map((m) => ({ valeur: m, libelle: libelleMois(m) }))],
        pole: [{ valeur: null, libelle: 'Tous les pôles OGUR' }, ...poles.map((p) => ({ valeur: p, libelle: p }))],
      },
    };
  }

  /**
   * Camembert par groupe d'activité (SPEC-0004 section 3) des lignes qui passent `filtres` : groupes dans
   * l'ordre de la table de SPEC-0001, puis les autres, « Non classé » en dernier ; parts non nulles. Partagé
   * avec la Vue Prestataire (SPEC-0009 section 5).
   */
  function repartitionGroupes(agreger, filtres) {
    const parGroupe = agreger({ filtres, regrouper: ['groupe_activite'] });
    const totalGroupes = total(parGroupe.total);
    const totaux = new Map(parGroupe.groupes.map((g) => [g.cle[0] || '', total(g)]));
    const ordreGroupes = [
      ...GROUPES,
      ...[...totaux.keys()].filter((g) => g !== '' && !GROUPES.includes(g)).sort(comparerTexte),
      '',
    ];
    const parts = ordreGroupes
      .filter((g) => totaux.has(g) && !estNul(totaux.get(g)))
      .map((g) => {
        const valeur = totaux.get(g);
        return {
          groupe: g === '' ? NON_CLASSE : g,
          total: valeur,
          etiquette: totalGroupes > 0 && valeur / totalGroupes >= SEUIL_ETIQUETTE - 1e-12,
          couleur: g === '' ? NEUTRE : couleurGroupe(g),
        };
      });
    return { parts, total: totalGroupes };
  }

  /**
   * `contexte.poleFixe` (page individuelle, « Mon équipe », SPEC-0012 section 5) : le pôle remplace celui de
   * l'état, et la liste Période ne propose que les mois où ce pôle est publié (lignes de son libellé public).
   */
  function modeleDepartement(donnees, etat, moteur, contexte) {
    const table = donnees.table;
    const publique = donnees.version === 'public';
    const agreger = (requete) => moteur.agreger(table, requete);
    const poleFixe = contexte && typeof contexte.poleFixe === 'string' ? contexte.poleFixe : null;
    const { regroupements, parents, noms } = reperes(table);
    const communs = filtresCommuns(agreger, publique, poleFixe === null ? etat : { ...etat, pole: poleFixe });
    const { periode, pole, mois, valeursCdv, base, mention } = communs;
    let options = communs.options;
    if (poleFixe !== null) {
      const publies = new Set(communs.moisPublies);
      options = { ...options, periode: options.periode.filter((o) => o.valeur === null || publies.has(o.valeur)) };
    }
    const perimetre = etat.perimetre === 'cdv' ? { cdv: valeursCdv } : etat.perimetre === 'hors_cdv' ? { cdv: [null] } : {};
    const filtresTableau = { ...base, ...perimetre };

    // Indication sous les filtres
    const indication = periode === null
      ? `Chiffres cumulés sur les ${mois.length} mois disponibles.`
      : 'Chiffres du mois sélectionné uniquement (le graphique d’évolution reste sur toute la période).';

    // Tuiles
    const aCompter = ['parent', 'activite', 'annee_mois'];
    if (!publique) aCompter.push('id_collaborateur');
    const selection = agreger({ filtres: base, distincts: aCompter });
    const totalSelection = total(selection.total);
    const selectionVide = selection.total.distincts.annee_mois === 0;
    let effectif;
    if (!publique) {
      effectif = formaterEntier(selection.total.distincts.id_collaborateur);
    } else if (pole === AUTRES_POLES) {
      effectif = TIRET_CADRATIN;
    } else {
      const trouve = (donnees.effectifs || []).find((e) => e.annee_mois === periode && e.pole === pole);
      effectif = trouve ? formaterEntier(trouve.effectif) : selectionVide ? formaterEntier(0) : TIRET_CADRATIN;
    }
    const tuiles = {
      total_jh: formaterJH(totalSelection),
      jh_interne: formaterJH(selection.total.jh_interne),
      jh_at: formaterJH(selection.total.jh_at),
      part_at: formaterPart(selection.total.jh_at, totalSelection),
      effectif,
      regroupements: formaterEntier(selection.total.distincts.parent),
      activites: formaterEntier(selection.total.distincts.activite),
    };

    // Répartition par groupe d'activité
    const groupes = repartitionGroupes(agreger, base);

    // Répartition par regroupement (Parent)
    const barresParents = agreger({ filtres: filtresTableau, regrouper: ['parent'] })
      .groupes.filter((g) => !estNul(total(g)))
      .map((g) => {
        const repere = parents.get(g.cle[0]) || { regroupement: '', ordre: Infinity };
        return { parent: g.cle[0], regroupement_departement: repere.regroupement, jh_interne: g.jh_interne, jh_at: g.jh_at, ordre: repere.ordre };
      })
      .sort((a, b) => a.ordre - b.ordre || comparerTexte(a.parent, b.parent))
      .map(({ ordre, ...barre }) => barre);

    // Évolution mensuelle : filtrée par pôle seulement
    const parMois = new Map(agreger({ filtres: pole !== null ? { pole } : {}, regrouper: ['annee_mois'] }).groupes.map((g) => [g.cle[0], g]));
    const evolution = {
      barres: mois.map((m) => ({
        annee_mois: m,
        libelle: libelleMois(m),
        jh_interne: parMois.has(m) ? parMois.get(m).jh_interne : 0,
        jh_at: parMois.has(m) ? parMois.get(m).jh_at : 0,
      })),
      totaux_affiches: mois.length <= BARRES_MAX_TOTAUX,
    };

    // Tableau « Détail par regroupement (Parent) »
    const moisColonnes = periode === null ? mois : [periode];
    const niveau1 = agreger({ filtres: filtresTableau, regrouper: ['regroupement_departement'], distincts: ['cle_projet'] });
    const niveau1Mois = agreger({ filtres: filtresTableau, regrouper: ['regroupement_departement', 'annee_mois'] }).groupes;
    const totalTableau = total(niveau1.total);
    const sommeLignes = niveau1.groupes.reduce((s, g) => s + total(g), 0);
    const lignes = niveau1.groupes
      .filter((g) => !estNul(total(g)))
      .map((g) => {
        const cle = g.cle[0];
        const repere = regroupements.get(cle) || { ordre: Infinity, cdv: null };
        return { g, cle, repere };
      })
      .sort((a, b) => a.repere.ordre - b.repere.ordre || comparerTexte(a.cle, b.cle))
      .map(({ g, cle, repere }) => {
        const estCdv = repere.cdv !== null;
        const hex = estCdv ? hexCdv(repere.cdv) : couleurGroupe(cle === NON_CLASSE ? '' : cle);
        const deplie = estDeplie(etat, [cle]);
        const ligne = {
          cle,
          libelle: cle,
          nature: estCdv ? 'CDV' : 'Transverse',
          projets: g.distincts.cle_projet,
          jh_interne: g.jh_interne,
          jh_at: g.jh_at,
          total: total(g),
          part: formaterPart(total(g), totalTableau),
          mois: cellulesMois(moisColonnes, niveau1Mois.filter((x) => x.cle[0] === cle), 1),
          fond: estCdv ? couleurCdv(repere.cdv) : fondGroupe(cle),
          texte: texteSur(hex),
          deplie,
          alerte: null,
          activites: null,
        };
        if (deplie) {
          const sousFiltres = { ...filtresTableau, regroupement_departement: cle };
          const activites = modeleActivites(agreger, sousFiltres, moisColonnes, ligne.total, publique, etat, cle, noms);
          ligne.activites = activites.lignes;
          ligne.alerte = activites.alerte;
        }
        return ligne;
      });

    const tableau = {
      mois: moisColonnes,
      message: lignes.length ? null : MESSAGE_VIDE,
      alerte: alerteEcart(sommeLignes, totalTableau),
      lignes,
    };

    // Classement des collaborateurs (version nominative seulement)
    let classement = null;
    if (!publique) {
      classement = trier(
        agreger({ filtres: base, regrouper: ['id_collaborateur'] }).groupes.map((g) => ({
          id_collaborateur: g.cle[0],
          nom: (noms.get(g.cle[0]) || { nom: g.cle[0] }).nom,
          jh_interne: g.jh_interne,
          jh_at: g.jh_at,
          total: total(g),
        })),
        { colonne: 'total', sens: 'desc' },
        'nom',
      );
    }

    return {
      version: donnees.version,
      filtres: options,
      indication,
      mention_cumul_partiel: mention,
      tuiles,
      groupes,
      parents: { barres: barresParents },
      evolution,
      tableau,
      classement,
    };
  }

  function valeurUnique(groupes, activite) {
    const valeurs = groupes.filter((g) => g.cle[0] === activite).map((g) => g.cle[1]).filter((v) => v !== '' && v !== null && v !== undefined);
    const distinctes = [...new Set(valeurs)];
    if (distinctes.length > 1) return 'plusieurs';
    return distinctes.length ? distinctes[0] : '';
  }

  function modeleActivites(agreger, filtres, moisColonnes, totalRegroupement, publique, etat, cle, noms) {
    const parActivite = agreger({ filtres, regrouper: ['activite'], distincts: publique ? [] : ['id_collaborateur'] }).groupes;
    const parMois = agreger({ filtres, regrouper: ['activite', 'annee_mois'] }).groupes;
    const objets = agreger({ filtres, regrouper: ['activite', 'objet_cout'] }).groupes;
    const categories = agreger({ filtres, regrouper: ['activite', 'categorie'] }).groupes;
    const brutes = parActivite.map((g) => ({
      activite: g.cle[0],
      nature: valeurUnique(categories, g.cle[0]),
      objet_cout: valeurUnique(objets, g.cle[0]),
      effectif: publique ? null : g.distincts.id_collaborateur,
      jh_interne: g.jh_interne,
      jh_at: g.jh_at,
      total: total(g),
    }));
    const somme = brutes.reduce((s, a) => s + a.total, 0);
    // SPEC-0004 CA-36 : une activité de total nul dans la sélection n'est pas affichée (total négatif : oui).
    const affichees = brutes.filter((a) => !estNul(a.total));
    const lignes = trier(affichees, triDe(etat, '2'), 'activite').map((a) => {
      const deplie = !publique && estDeplie(etat, [cle, a.activite]);
      const ligne = {
        activite: a.activite,
        nature: a.nature,
        objet_cout: a.objet_cout,
        effectif: publique ? TIRET_CADRATIN : formaterEntier(a.effectif),
        jh_interne: a.jh_interne,
        jh_at: a.jh_at,
        total: a.total,
        part: formaterPart(a.total, totalRegroupement),
        mois: cellulesMois(moisColonnes, parMois.filter((g) => g.cle[0] === a.activite), 1),
        depliable: !publique,
        deplie,
        alerte: null,
        collaborateurs: null,
      };
      if (deplie) {
        const collaborateurs = modeleCollaborateurs(agreger, { ...filtres, activite: a.activite }, moisColonnes, a.total, etat, noms);
        ligne.collaborateurs = collaborateurs.lignes;
        ligne.alerte = collaborateurs.alerte;
      }
      return ligne;
    });
    return { lignes, alerte: alerteEcart(somme, totalRegroupement) };
  }

  function modeleCollaborateurs(agreger, filtres, moisColonnes, totalActivite, etat, noms) {
    const parCollaborateur = agreger({ filtres, regrouper: ['id_collaborateur'] }).groupes;
    const parMois = agreger({ filtres, regrouper: ['id_collaborateur', 'annee_mois'] }).groupes;
    const parPole = agreger({ filtres, regrouper: ['id_collaborateur', 'pole'] }).groupes;
    const somme = parCollaborateur.reduce((s, g) => s + total(g), 0);
    const brutes = parCollaborateur
      .filter((g) => !estNul(total(g)))
      .map((g) => {
        const id = g.cle[0];
        const polesDuCollaborateur = parPole.filter((p) => p.cle[0] === id).map((p) => p.cle[1]).filter((p) => p !== '').sort(comparerPoles);
        return {
          id_collaborateur: id,
          nom: (noms.get(id) || { nom: id }).nom,
          pole: [...new Set(polesDuCollaborateur)].join(', '),
          jh_interne: g.jh_interne,
          jh_at: g.jh_at,
          total: total(g),
        };
      });
    const lignes = trier(brutes, triDe(etat, '3'), 'nom').map((c) => ({
      ...c,
      part: formaterPart(c.total, totalActivite),
      mois: cellulesMois(moisColonnes, parMois.filter((g) => g.cle[0] === c.id_collaborateur), 1),
    }));
    return { lignes, alerte: alerteEcart(somme, totalActivite) };
  }

  /** Clic sur la barre de rang `rang` du graphique par regroupement (SPEC-0004 CA-26). */
  function cibleBarre(modele, rang) {
    const barre = modele.parents.barres[rang];
    if (barre && modele.tableau.lignes.some((l) => l.cle === barre.regroupement_departement)) {
      return { cle: barre.regroupement_departement };
    }
    return { message: MESSAGE_NON_VISIBLE };
  }

  // --- Modèle de la Vue CDV (fonctions pures, SPEC-0005) ----------------------------------------
  // Une CDV est une ligne de `cdv` non vide, un projet une ligne de `code_projet` non vide, un socle une
  // ligne de `socle` vrai : colonnes calculées en Python. Le numéro 8 du Focus est une constante
  // d'affichage de la vue, jamais connue du moteur.

  const CDV_FOCUS = 8;
  const MESSAGE_VIDE_ACTIVITES = 'Aucune activité pour cette sélection.';
  const MESSAGE_VIDE_PROJETS = 'Aucun projet pour cette sélection.';
  const MESSAGE_FOCUS_VIDE = 'Aucune donnée CDV 8 pour cette sélection.';
  const MESSAGE_CDV_NON_VISIBLE = "Cette CDV n'est pas visible avec les filtres actuels.";
  const PERIMETRES_CDV = {
    tous: { libelle: 'Ensemble des activités', suffixe: '' },
    projets: { libelle: 'Projets uniquement', suffixe: ' (projets)' },
    hors_projets: { libelle: 'Hors projets', suffixe: ' (hors projets)' },
  };
  // Dégradé mensuel de l'évolution : du bleu gris (janvier) au bleu foncé (décembre).
  const MOIS_JANVIER = MARQUE['bleu-gris'];
  const MOIS_DECEMBRE = MARQUE['bleu-fonce'];
  const SERIE_SOCLES = MARQUE.orange;
  const SERIE_AUTRES = MARQUE.violet;

  function etatInitialCdv() {
    return { periode: null, pole: null, perimetre: 'tous', regroupements: 'cdv', deplies: [], tri: {} };
  }

  /** Couleur d'un mois `AAAA-MM` : interpolation linéaire sRVB de proportion (m − 1) / 11, arrondie. */
  function couleurMois(anneeMois) {
    const numero = Number(String(anneeMois).slice(5, 7));
    const p = numero >= 1 && numero <= 12 ? (numero - 1) / 11 : 0;
    const debut = versRvb(MOIS_JANVIER);
    const fin = versRvb(MOIS_DECEMBRE);
    return versHex(debut.map((d, i) => d + (fin[i] - d) * p));
  }

  /** Valeur de la colonne de rang `rang` d'une activité : « plusieurs » si elle en a plusieurs non vides. */
  function valeurActivite(groupes, activite, rang) {
    const valeurs = groupes.filter((g) => g.cle[0] === activite).map((g) => g.cle[rang]).filter((v) => v !== '' && v !== null && v !== undefined);
    const distinctes = [...new Set(valeurs)];
    if (distinctes.length > 1) return 'plusieurs';
    return distinctes.length ? distinctes[0] : '';
  }

  function parOrdre(parents) {
    return (a, b) => (parents.get(a) || { ordre: Infinity }).ordre - (parents.get(b) || { ordre: Infinity }).ordre || comparerTexte(a, b);
  }

  function modeleCdv(donnees, etat, moteur) {
    const table = donnees.table;
    const publique = donnees.version === 'public';
    const agreger = (requete) => moteur.agreger(table, requete);
    const { parents, noms } = reperes(table);
    const { periode, pole, mois, valeursCdv, base, mention, options } = filtresCommuns(agreger, publique, etat);
    const perimetre = PERIMETRES_CDV[etat.perimetre] ? etat.perimetre : 'tous';
    const { libelle: libellePerimetre, suffixe } = PERIMETRES_CDV[perimetre];
    const projets = perimetre === 'projets';

    // Sélections : `selection` (période, pôle, périmètre) ; `filtresVue` y ajoute les regroupements ;
    // `filtresCdv`, toujours les lignes de CDV (camembert et évolution).
    const codesProjet = distinctsNonVides(agreger({ regrouper: ['code_projet'] }).groupes);
    const filtrePerimetre = projets ? { code_projet: codesProjet } : perimetre === 'hors_projets' ? { code_projet: ['', null] } : {};
    const filtreRegroupements = etat.regroupements === 'cdv' ? { cdv: valeursCdv } : etat.regroupements === 'hors_cdv' ? { cdv: [null] } : {};
    const selection = { ...base, ...filtrePerimetre };
    const filtresVue = { ...selection, ...filtreRegroupements };
    const filtresCdv = { ...selection, cdv: valeursCdv };
    const moisAffiches = periode === null ? mois : [periode];
    const libellePeriode = periode === null ? 'Tous les mois' : libelleMois(periode);

    const indication = periode === null ? `Chiffres cumulés sur les ${mois.length} mois disponibles.` : 'Chiffres du mois sélectionné uniquement.';

    // Niveau 1 : un regroupement par `parent` de total non nul (tuiles, JH par CDV, blocs du détail).
    const niveau1 = agreger({ filtres: filtresVue, regrouper: ['parent'], distincts: ['activite', 'cle_projet'] });
    const totalSelection = total(niveau1.total);
    const groupesParents = niveau1.groupes.filter((g) => !estNul(total(g))).sort((a, b) => parOrdre(parents)(a.cle[0], b.cle[0]));

    const tuiles = {
      activites: formaterEntier(projets ? niveau1.total.distincts.cle_projet : niveau1.total.distincts.activite),
      regroupements: formaterEntier(groupesParents.length),
      jh_interne: formaterJH(niveau1.total.jh_interne),
      jh_at: formaterJH(niveau1.total.jh_at),
      total_jh: formaterJH(totalSelection),
    };
    const libelles = {
      activites: projets ? 'Projets distincts' : 'Activités distinctes',
      regroupements: 'Regroupements concernés',
      jh_interne: `JH interne${suffixe}`,
      jh_at: `JH AT${suffixe}`,
      total_jh: `Total JH${suffixe}`,
    };

    const barres = groupesParents.map((g) => ({ parent: g.cle[0], jh_interne: g.jh_interne, jh_at: g.jh_at }));

    // Répartition entre les CDV : parts strictement positives, transverses exclus.
    const parCdv = agreger({ filtres: filtresCdv, regrouper: ['parent'] });
    const positives = parCdv.groupes.filter((g) => total(g) > 1e-9).sort((a, b) => parOrdre(parents)(a.cle[0], b.cle[0]));
    const sommeParts = positives.reduce((s, g) => s + total(g), 0);
    const parts = positives.map((g) => {
      const numero = (parents.get(g.cle[0]) || { cdv: null }).cdv;
      return {
        parent: g.cle[0],
        cdv: numero,
        total: total(g),
        etiquette: sommeParts > 0 && total(g) / sommeParts >= SEUIL_ETIQUETTE - 1e-12,
        couleur: hexCdv(numero),
      };
    });
    const repartition = {
      parts,
      total: total(parCdv.total),
      somme_parts: sommeParts,
      legende: `${formaterJH(sommeParts)} JH représentées`,
      contexte: `${libellePerimetre} · ${libellePeriode}${pole !== null ? ` · pôle ${pole}` : ''}`,
    };

    // Focus CDV 8 : mêmes filtres que la vue ; vide si les regroupements excluent la CDV 8.
    const focusPossible = !Array.isArray(filtreRegroupements.cdv) || filtreRegroupements.cdv.includes(CDV_FOCUS);
    let socles = 0;
    let autres = 0;
    if (focusPossible) {
      for (const g of agreger({ filtres: { ...selection, cdv: CDV_FOCUS }, regrouper: ['socle'] }).groupes) {
        if (g.cle[0] === true) socles += total(g);
        else autres += total(g);
      }
    }
    const totalFocus = socles + autres;
    const focusVide = estNul(totalFocus);
    const focus = {
      socles,
      autres,
      couleurs: { socles: SERIE_SOCLES, autres: SERIE_AUTRES },
      legende: focusVide
        ? null
        : [`Socles : ${formaterJH(socles)} JH (${formaterPart(socles, totalFocus)})`, `Autres activités : ${formaterJH(autres)} JH (${formaterPart(autres, totalFocus)})`],
      message: focusVide ? MESSAGE_FOCUS_VIDE : null,
    };

    // Évolution : axe des Parents de CDV de toute la table, une série par mois affiché.
    const axe = [...parents.entries()]
      .filter(([, r]) => r.cdv !== null)
      .map(([parent]) => parent)
      .sort(parOrdre(parents))
      .map((parent) => ({ parent, libelle: `CDV ${parents.get(parent).cdv}` }));
    const valeurs = new Map();
    for (const g of agreger({ filtres: filtresCdv, regrouper: ['parent', 'annee_mois'] }).groupes) {
      valeurs.set(JSON.stringify(g.cle), total(g));
    }
    const valeur = (parent, m) => valeurs.get(JSON.stringify([parent, m])) || 0;
    const totauxAxe = axe.map((a) => moisAffiches.reduce((s, m) => s + valeur(a.parent, m), 0));
    const evolution = {
      axe,
      series: moisAffiches.map((m) => {
        const serie = axe.map((a) => valeur(a.parent, m));
        return {
          annee_mois: m,
          libelle: libelleMois(m),
          couleur: couleurMois(m),
          valeurs: serie,
          infobulles: serie.map((v, i) => `${libelleMois(m)} : ${formaterJH(v)} JH (${formaterPart(v, totauxAxe[i])} de la CDV)`),
        };
      }),
      etiquettes: moisAffiches.length * axe.length <= BARRES_MAX_TOTAUX,
    };

    // Détail par CDV : blocs, activités, collaborateurs ; chaque niveau prend ses totaux dans sa requête.
    const nombreLignes = new Map();
    for (const g of agreger({ filtres: filtresVue, regrouper: ['parent', 'activite'] }).groupes) {
      if (!estNul(total(g))) nombreLignes.set(g.cle[0], (nombreLignes.get(g.cle[0]) || 0) + 1);
    }
    const unite = projets ? 'projet(s)' : 'activité(s)';
    const blocs = groupesParents.map((g) => {
      const cle = g.cle[0];
      const repere = parents.get(cle) || { cdv: null, groupe: '' };
      const estCdv = repere.cdv !== null;
      const hex = estCdv ? hexCdv(repere.cdv) : couleurGroupe(repere.groupe);
      const deplie = estDeplie(etat, [cle]);
      const bloc = {
        cle,
        badge: estCdv ? 'CDV' : 'Transverse',
        resume: `${formaterJH(total(g))} JH — ${formaterEntier(nombreLignes.get(cle) || 0)} ${unite}`,
        nombre: nombreLignes.get(cle) || 0,
        jh_interne: g.jh_interne,
        jh_at: g.jh_at,
        total: total(g),
        fond: estCdv ? couleurCdv(repere.cdv) : fondGroupe(repere.groupe),
        texte: texteSur(hex),
        deplie,
        alerte: null,
        activites: null,
      };
      if (deplie) {
        const activites = modeleActivitesCdv(agreger, { ...filtresVue, parent: cle }, moisAffiches, bloc.total, publique, etat, cle, noms);
        bloc.activites = activites.lignes;
        bloc.alerte = activites.alerte;
      }
      return bloc;
    });

    return {
      version: donnees.version,
      filtres: options,
      indication,
      mention_cumul_partiel: mention,
      tuiles,
      libelles,
      textes: {
        jh_par_cdv: `JH par CDV${suffixe}`,
        detail: `Détail par CDV${suffixe}`,
        indication_repartition: `Les regroupements transverses ne sont pas comptés ici (100 % = les CDV numérotées) — périmètre : ${libellePerimetre.toLowerCase()}.`,
        indication_focus: `Répartition du temps passé sur la CDV 8 (${libellePerimetre.toLowerCase()}) entre les activités "Socle" et le reste.`,
        indication_evolution: `${libellePerimetre} (regroupements transverses non comptés), JH par mois — un groupe de barres par CDV, une barre par mois. Cliquez sur la légende pour isoler ou masquer un mois.`,
        indication_detail: projets
          ? 'Cliquez sur un regroupement pour voir la liste de ses projets (code, collaborateurs, jours par mois).'
          : 'Cliquez sur un regroupement pour voir le détail de ses activités (code, nature, collaborateurs, jours par mois).',
      },
      parents: { barres },
      repartition,
      focus,
      evolution,
      tableau: {
        mois: moisAffiches,
        message: blocs.length ? null : projets ? MESSAGE_VIDE_PROJETS : MESSAGE_VIDE_ACTIVITES,
        libelle_nombre: projets ? 'Projets' : 'Activités',
        alerte: alerteEcart(niveau1.groupes.reduce((s, x) => s + total(x), 0), totalSelection),
        blocs,
      },
    };
  }

  function modeleActivitesCdv(agreger, filtres, moisColonnes, totalBloc, publique, etat, parent, noms) {
    const parActivite = agreger({ filtres, regrouper: ['activite'], distincts: publique ? [] : ['id_collaborateur'] }).groupes;
    const parMois = agreger({ filtres, regrouper: ['activite', 'annee_mois'] }).groupes;
    const objets = agreger({ filtres, regrouper: ['activite', 'objet_cout'] }).groupes;
    const descriptions = agreger({ filtres, regrouper: ['activite', 'code_projet', 'libelle_activite', 'categorie'] }).groupes;
    const somme = parActivite.reduce((s, g) => s + total(g), 0);
    const brutes = parActivite
      .filter((g) => !estNul(total(g)))
      .map((g) => {
        const cle = g.cle[0];
        return {
          cle,
          code: valeurActivite(descriptions, cle, 1),
          activite: valeurActivite(descriptions, cle, 2),
          nature: valeurActivite(descriptions, cle, 3),
          objet_cout: valeurActivite(objets, cle, 1),
          effectif: publique ? null : g.distincts.id_collaborateur,
          jh_interne: g.jh_interne,
          jh_at: g.jh_at,
          total: total(g),
        };
      });
    const lignes = trier(brutes, triDe(etat, '2'), 'activite').map((a) => {
      const deplie = !publique && estDeplie(etat, [parent, a.cle]);
      const ligne = {
        cle: a.cle,
        code: a.code || TIRET_CADRATIN,
        activite: a.activite,
        nature: a.nature,
        objet_cout: a.objet_cout,
        effectif: publique ? TIRET_CADRATIN : formaterEntier(a.effectif),
        jh_interne: a.jh_interne,
        jh_at: a.jh_at,
        total: a.total,
        mois: cellulesMois(moisColonnes, parMois.filter((g) => g.cle[0] === a.cle), 1),
        depliable: !publique,
        deplie,
        alerte: null,
        collaborateurs: null,
      };
      if (deplie) {
        const collaborateurs = modeleCollaborateurs(agreger, { ...filtres, activite: a.cle }, moisColonnes, a.total, etat, noms);
        ligne.collaborateurs = collaborateurs.lignes;
        ligne.alerte = collaborateurs.alerte;
      }
      return ligne;
    });
    return { lignes, alerte: alerteEcart(somme, totalBloc) };
  }

  function cibleBloc(modele, parent) {
    if (parent !== undefined && modele.tableau.blocs.some((b) => b.cle === parent)) return { cle: parent };
    return { message: MESSAGE_CDV_NON_VISIBLE };
  }

  /** Clic sur la part de rang `rang` du camembert (SPEC-0005 CA-30, ECR-003 RN-6 et RN-7). */
  function ciblePart(modele, rang) {
    return cibleBloc(modele, (modele.repartition.parts[rang] || {}).parent);
  }

  /** Clic sur la barre de rang `rang` du graphique JH par CDV (SPEC-0005 CA-38, ECR-003 RN-9). */
  function cibleBarreCdv(modele, rang) {
    return cibleBloc(modele, (modele.parents.barres[rang] || {}).parent);
  }

  // --- Briques communes aux Vues Projet et OBC ---------------------------------------------------

  const COULEUR_CRITIQUE = 'var(--status-critical)';
  const COULEUR_AVERTISSEMENT = 'var(--status-warning)';
  // Couleurs de texte posées sur la surface, définies pour chaque thème (contraste d'au moins 4,5:1) :
  // écarts de la Vue OBC (SPEC-0007 CA-41) et valeurs non nulles des tuiles d'alerte de la Vue Projet
  // (SPEC-0006 CA-57). `--status-critical` reste réservé aux fonds (badges, lignes d'alerte).
  const COULEUR_FAVORABLE = 'var(--ecart-favorable)';
  const COULEUR_DEFAVORABLE = 'var(--ecart-defavorable)';
  const COULEUR_TUILE_ALERTE = 'var(--tuile-alerte)';
  const FOND_NEUTRE = 'var(--neutre-non-classe)';
  const PLUSIEURS = 'plusieurs';
  const MESSAGE_AUCUN_COLLABORATEUR = 'Aucun collaborateur avec saisie sur cette sélection.';

  /** Couleur éclaircie `color-mix(in srgb, <couleur> 45%, white)`, calculée pour le canvas. */
  function eclaircir(hex) {
    return versHex(versRvb(hex).map((c) => c * 0.45 + 255 * 0.55));
  }

  /** Libellé d'option d'un `parent` : « CDV <n> » pour un Parent de CDV, le `parent` sinon. */
  function libelleParent(parent, repere) {
    return repere && repere.cdv !== null && repere.cdv !== undefined ? `CDV ${repere.cdv}` : parent;
  }

  /** Couleur d'un `parent` : celle de sa CDV, sinon celle de son groupe (règle des en-têtes de bloc de la Vue CDV). */
  function couleurParent(repere) {
    if (!repere) return { fond: FOND_NEUTRE, hex: NEUTRE };
    if (repere.cdv !== null && repere.cdv !== undefined) return { fond: couleurCdv(repere.cdv), hex: hexCdv(repere.cdv) };
    return { fond: fondGroupe(repere.groupe), hex: couleurGroupe(repere.groupe) };
  }

  /** Valeur unique non vide de la colonne de rang 1 d'une clé, « plusieurs » s'il y en a plusieurs, vide sinon. */
  function valeursParCle(groupes) {
    const valeurs = new Map();
    for (const g of groupes) {
      if (!valeurs.has(g.cle[0])) valeurs.set(g.cle[0], new Set());
      const v = g.cle[1];
      if (v !== '' && v !== null && v !== undefined) valeurs.get(g.cle[0]).add(v);
    }
    return valeurs;
  }

  function uniqueOuPlusieurs(ensemble) {
    if (!ensemble || ensemble.size === 0) return '';
    return ensemble.size > 1 ? PLUSIEURS : [...ensemble][0];
  }

  function ouTiret(texte) {
    return texte === '' || texte === null || texte === undefined ? TIRET_CADRATIN : String(texte);
  }

  /** Écart signé : « + » devant une valeur affichée positive ou nulle ; couleur défavorable si elle est strictement positive. */
  function ecartAffiche(valeur) {
    const texte = formaterJH(valeur);
    if (/^[-−]/.test(texte)) return { texte, couleur: COULEUR_FAVORABLE };
    return { texte: `+${texte}`, couleur: texte === formaterJH(0) ? COULEUR_FAVORABLE : COULEUR_DEFAVORABLE };
  }

  // --- Modèle de la Vue Projet (fonctions pures, SPEC-0006) --------------------------------------
  // Une ligne de projet est une ligne de `est_projet` vrai, un projet une `cle_projet`, son libellé
  // `libelle_projet` : colonnes calculées en Python. Alertes, première et dernière saisie, dernier mois et liste
  // planif sont lus dans les indicateurs (SPEC-0002), jamais recalculés. Les valeurs `Hors Socle` et `PRARCH`
  // de `classification` ne sont connues que comme constantes d'affichage (séries et couleurs). Seul seuil
  // appliqué ici : celui du mois actif (SPEC-0006 section 9), qui dépend de la CDV et du pôle choisis.

  const SERIES_CLASSIFICATION = [
    { libelle: 'Hors Socle', cle: 'hors_socle', couleur: MARQUE['bleu-petrole'] },
    { libelle: 'PRARCH', cle: 'prarch', couleur: MARQUE.jaune },
  ];
  const ALERTES_PROJET = {
    'sans saisie': { badge: 'Sans saisie', couleur: COULEUR_CRITIQUE },
    inactif: { badge: 'Inactif > 3 mois', couleur: COULEUR_AVERTISSEMENT },
  };
  const PANNEAUX_PROJET = ['nouveautes', 'etudes', 'inactifs', 'planif'];
  const MESSAGE_AUCUNE_LIGNE = 'Aucune ligne.';
  const MESSAGE_AUCUN_TROUVE = 'Aucun projet trouvé.';
  const COLONNES_TEXTE_PROJET = ['code', 'projet', 'objet_cout'];

  function etatInitialProjet() {
    return { cdv: null, periode: null, pole: null, panneaux: [], panneaux_deplies: [], deplies: [], tri: {}, recherche: '' };
  }

  /** Mois actif : Total JH strictement positif après arrondi à 4 décimales (seuil de SPEC-0002, section 2). */
  function estActif(valeur) {
    return Math.round(valeur * 1e4) / 1e4 > 0;
  }

  /**
   * Texte normalisé pour la recherche (minuscules, accents retirés, espaces de bord retirées, suites d'espaces
   * réduites) et, pour chaque unité du texte normalisé, sa plage dans le texte d'origine (surlignage).
   */
  function normaliser(texte) {
    const source = String(texte === null || texte === undefined ? '' : texte);
    let norme = '';
    const origines = [];
    let apresEspace = true;
    for (let i = 0; i < source.length; ) {
      const caractere = String.fromCodePoint(source.codePointAt(i));
      const plage = [i, i + caractere.length];
      if (/\s/u.test(caractere)) {
        if (!apresEspace) {
          norme += ' ';
          origines.push(plage);
          apresEspace = true;
        }
      } else {
        const plie = caractere.normalize('NFD').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
        for (let k = 0; k < plie.length; k += 1) origines.push(plage);
        norme += plie;
        if (plie.length) apresEspace = false;
      }
      i += caractere.length;
    }
    if (norme.endsWith(' ')) {
      norme = norme.slice(0, -1);
      origines.pop();
    }
    return { norme, origines };
  }

  /** Segments d'un texte, la partie trouvée marquée `surligne` (toutes les occurrences, sans chevauchement). */
  function segmenter(texte, terme) {
    const source = String(texte === null || texte === undefined ? '' : texte);
    if (!source) return [];
    if (!terme) return [{ texte: source, surligne: false }];
    const { norme, origines } = normaliser(source);
    const plages = [];
    for (let rang = norme.indexOf(terme); rang >= 0; rang = norme.indexOf(terme, rang + terme.length)) {
      plages.push([origines[rang][0], origines[rang + terme.length - 1][1]]);
    }
    const segments = [];
    let position = 0;
    for (const [debut, fin] of plages) {
      if (debut > position) segments.push({ texte: source.slice(position, debut), surligne: false });
      segments.push({ texte: source.slice(debut, fin), surligne: true });
      position = fin;
    }
    if (position < source.length) segments.push({ texte: source.slice(position), surligne: false });
    return segments;
  }

  function cheminDans(liste, chemin) {
    return (liste || []).some((d) => Array.isArray(d) && d.length === chemin.length && d.every((x, i) => x === chemin[i]));
  }

  /** Tri des projets d'un bloc : `{}` = Total JH décroissant ; Dernière saisie chronologique, vides en dernier. */
  function trierProjets(projets, tri) {
    const colonne = tri && tri.colonne ? tri.colonne : 'total';
    const signe = tri && tri.colonne && tri.sens === 'asc' ? 1 : -1;
    const comparer = (a, b) => {
      if (colonne === 'derniere_saisie') {
        const vides = (a.tri_derniere === '' ? 1 : 0) - (b.tri_derniere === '' ? 1 : 0);
        return vides || (a.tri_derniere < b.tri_derniere ? -1 : a.tri_derniere > b.tri_derniere ? 1 : 0);
      }
      if (colonne === 'effectif') return a.tri_effectif - b.tri_effectif;
      if (COLONNES_TEXTE_PROJET.includes(colonne)) return comparerTexte(a[colonne], b[colonne]);
      return a[colonne] - b[colonne];
    };
    return [...projets].sort((a, b) => signe * comparer(a, b) || comparerTexte(a.cle, b.cle));
  }

  /** Collaborateurs d'un projet ou d'une étude (SPEC-0006 section 4) : total non nul, Total JH décroissant. */
  function collaborateursPanneau(agreger, filtres, moisColonnes, totalAttendu, noms, avecMois) {
    const resultat = modeleCollaborateurs(agreger, filtres, moisColonnes, totalAttendu, {}, noms);
    const lignes = resultat.lignes.map((c) => {
      const ligne = { id_collaborateur: c.id_collaborateur, nom: c.nom, pole: c.pole, total: c.total };
      if (avecMois) ligne.mois = c.mois;
      else {
        const saisis = moisColonnes.filter((m) => c.mois[m] !== TIRET_DEMI);
        ligne.derniere_saisie = saisis.length ? libelleMois(saisis[saisis.length - 1]) : TIRET_CADRATIN;
      }
      return ligne;
    });
    return { lignes, alerte: resultat.alerte };
  }

  function modeleProjet(donnees, etat, moteur) {
    const table = donnees.table;
    const publique = donnees.version === 'public';
    const agreger = (requete) => moteur.agreger(table, requete);
    const { parents, noms } = reperes(table);
    const { periode, pole, mois, base, mention, options } = filtresCommuns(agreger, publique, etat);
    const cdv = etat.cdv === undefined ? null : etat.cdv;
    const indicateurs = donnees.indicateurs || {};
    const lignesProjet = new Map((indicateurs.lignes_projet || []).map((lp) => [lp.cle_projet, lp]));
    const indicateur = (cle) => lignesProjet.get(cle) || { premiere_saisie: '', derniere_saisie: '', alerte: '' };
    const libelle = (parent) => libelleParent(parent, parents.get(parent));
    const panneauxOuverts = Array.isArray(etat.panneaux) ? etat.panneaux : [];
    const panneauDeplie = (panneau, cle) => !publique && cheminDans(etat.panneaux_deplies, [panneau, cle]);
    const terme = normaliser(etat.recherche || '').norme;

    // Sélections : `projetsCdvPole` (CDV et pôle, tous mois) ; `projetsSelection` y ajoute la période.
    const filtreCdv = cdv === null ? {} : { parent: cdv };
    const filtrePole = pole === null ? {} : { pole };
    const projetsCdvPole = { est_projet: true, ...filtreCdv, ...filtrePole };
    const projetsSelection = { ...projetsCdvPole, ...(periode === null ? {} : { annee_mois: periode }) };
    const moisAffiches = periode === null ? mois : [periode];

    // Code et libellé d'un projet, identiques quels que soient les filtres (colonnes Python).
    const descriptions = new Map();
    for (const g of agreger({ filtres: { est_projet: true }, regrouper: ['cle_projet', 'code_projet', 'libelle_projet'] }).groupes) {
      if (!descriptions.has(g.cle[0])) descriptions.set(g.cle[0], { code: g.cle[1] || '', libelle: g.cle[2] || '' });
    }
    const decrire = (cle) => descriptions.get(cle) || { code: '', libelle: '' };

    // Filtre CDV et badge
    const parentsProjet = distinctsNonVides(agreger({ filtres: { est_projet: true }, regrouper: ['parent'] }).groupes).sort(parOrdre(parents));
    const filtres = { cdv: [{ valeur: null, libelle: 'Toutes les CDV' }, ...parentsProjet.map((p) => ({ valeur: p, libelle: libelle(p) }))], ...options };
    const couleurBadge = couleurParent(parents.get(cdv));
    const badge = cdv === null ? null : { libelle: libelle(cdv), couleur: couleurBadge.fond, texte: texteSur(couleurBadge.hex) };

    const indication = periode === null
      ? `Chiffres cumulés sur les ${mois.length} mois disponibles.`
      : 'Chiffres du mois sélectionné uniquement (les graphiques par mois restent sur toute la période).';

    // Tuiles
    const selection = agreger({ filtres: projetsSelection, distincts: ['cle_projet'] }).total;
    const clesCdvPole = distinctsNonVides(agreger({ filtres: projetsCdvPole, regrouper: ['cle_projet'] }).groupes).sort(comparerTexte);
    const moisReference = periode !== null ? periode : indicateurs.dernier_mois || '';
    const nouveautes = moisReference ? clesCdvPole.filter((c) => indicateur(c).premiere_saisie === moisReference) : [];
    const inactifs = clesCdvPole.filter((c) => indicateur(c).alerte === 'inactif');
    const valeursEtude = distinctsNonVides(agreger({ regrouper: ['etude'] }).groupes);
    const filtresEtudes = { ...filtreCdv, ...base, etude: valeursEtude };
    const etudes = agreger({ filtres: filtresEtudes, regrouper: ['etude'] });
    const groupesEtudes = etudes.groupes.filter((g) => g.cle[0] !== '' && g.cle[0] !== null && g.cle[0] !== undefined);
    const totalEtudes = total(etudes.total);
    const planif = indicateurs.planif_sans_saisie || { nombre: 0, lignes: [] };
    const nombrePlanif = Number(planif.nombre) || 0;
    const libelleNouveautes = moisReference ? `Nouveautés — ${libelleMois(moisReference)}` : 'Nouveautés';
    const tuiles = {
      projets: formaterEntier(selection.distincts.cle_projet),
      total_jh: formaterJH(total(selection)),
      jh_interne: formaterJH(selection.jh_interne),
      jh_at: formaterJH(selection.jh_at),
      nouveautes: formaterEntier(nouveautes.length),
      etudes: formaterEntier(groupesEtudes.length),
      etudes_jh: `${formaterJH(totalEtudes)} JH`,
      inactifs: formaterEntier(inactifs.length),
      planif: formaterEntier(nombrePlanif),
    };
    const couleurs = { inactifs: inactifs.length ? COULEUR_TUILE_ALERTE : null, planif: nombrePlanif ? COULEUR_TUILE_ALERTE : null };

    // Panneaux (calculés seulement quand ils sont ouverts)
    function rattachementsEtObjets(filtresLignes, colonne) {
      return {
        parents: valeursParCle(agreger({ filtres: filtresLignes, regrouper: [colonne, 'parent'] }).groupes),
        objets: valeursParCle(agreger({ filtres: filtresLignes, regrouper: [colonne, 'objet_cout'] }).groupes),
      };
    }
    const rattachement = (ensemble) => {
      const valeur = uniqueOuPlusieurs(ensemble);
      return valeur === '' || valeur === PLUSIEURS ? valeur : libelle(valeur);
    };
    const panneaux = { nouveautes: null, etudes: null, inactifs: null, planif: null };
    const ouvert = (nom) => panneauxOuverts.includes(nom);

    if (ouvert('nouveautes') || ouvert('inactifs')) {
      const { parents: parentsDe, objets } = rattachementsEtObjets(projetsCdvPole, 'cle_projet');
      const ligneProjetPanneau = (nom, cle, extra) => {
        const deplie = panneauDeplie(nom, cle);
        const ligne = {
          cle,
          code: ouTiret(decrire(cle).code),
          projet: ouTiret(decrire(cle).libelle),
          rattachement: ouTiret(rattachement(parentsDe.get(cle))),
          objet_cout: ouTiret(uniqueOuPlusieurs(objets.get(cle))),
          ...extra,
          depliable: !publique,
          deplie,
          collaborateurs: null,
        };
        if (deplie) {
          const filtresProjet = { ...projetsCdvPole, cle_projet: cle };
          const attendu = total(agreger({ filtres: filtresProjet }).total);
          ligne.collaborateurs = collaborateursPanneau(agreger, filtresProjet, mois, attendu, noms, false).lignes;
        }
        return ligne;
      };
      if (ouvert('nouveautes')) {
        const jhMois = new Map(
          moisReference ? agreger({ filtres: { ...projetsCdvPole, annee_mois: moisReference }, regrouper: ['cle_projet'] }).groupes.map((g) => [g.cle[0], total(g)]) : [],
        );
        const parGroupe = new Map();
        for (const cle of nouveautes) {
          const ensemble = parentsDe.get(cle);
          const groupe = uniqueOuPlusieurs(ensemble);
          if (!parGroupe.has(groupe)) parGroupe.set(groupe, []);
          parGroupe.get(groupe).push(ligneProjetPanneau('nouveautes', cle, { jh: jhMois.get(cle) || 0 }));
        }
        const ordre = [...parGroupe.keys()].filter((g) => g !== PLUSIEURS).sort(parOrdre(parents));
        if (parGroupe.has(PLUSIEURS)) ordre.push(PLUSIEURS);
        const groupes = ordre.map((g) => {
          const couleur = g === PLUSIEURS ? { fond: FOND_NEUTRE, hex: NEUTRE } : couleurParent(parents.get(g));
          return { libelle: g === PLUSIEURS ? PLUSIEURS : libelle(g), fond: couleur.fond, texte: texteSur(couleur.hex), lignes: parGroupe.get(g) };
        });
        panneaux.nouveautes = { titre: libelleNouveautes, message: groupes.length ? null : MESSAGE_AUCUNE_LIGNE, groupes };
      }
      if (ouvert('inactifs')) {
        const lignes = inactifs.map((cle) => {
          const derniere = indicateur(cle).derniere_saisie;
          return ligneProjetPanneau('inactifs', cle, { derniere_saisie: derniere ? libelleMois(derniere) : TIRET_CADRATIN });
        });
        panneaux.inactifs = { titre: 'Inactifs depuis 3 mois+', message: lignes.length ? null : MESSAGE_AUCUNE_LIGNE, lignes };
      }
    }

    if (ouvert('etudes')) {
      const { parents: parentsDe, objets } = rattachementsEtObjets(filtresEtudes, 'etude');
      const lignes = groupesEtudes
        .map((g) => ({ cle: g.cle[0], jh: total(g) }))
        .sort((a, b) => b.jh - a.jh || comparerTexte(a.cle, b.cle))
        .map(({ cle, jh }) => {
          const deplie = panneauDeplie('etudes', cle);
          const ligne = {
            cle,
            libelle: cle,
            rattachement: ouTiret(rattachement(parentsDe.get(cle))),
            jh,
            objet_cout: ouTiret(uniqueOuPlusieurs(objets.get(cle))),
            depliable: !publique,
            deplie,
            alerte: null,
            collaborateurs: null,
          };
          if (deplie) {
            const resultat = collaborateursPanneau(agreger, { ...filtresEtudes, etude: cle }, moisAffiches, jh, noms, true);
            ligne.collaborateurs = resultat.lignes;
            ligne.alerte = resultat.alerte;
          }
          return ligne;
        });
      panneaux.etudes = {
        titre: 'Études distinctes',
        message: lignes.length ? null : MESSAGE_AUCUNE_LIGNE,
        alerte: alerteEcart(groupesEtudes.reduce((s, g) => s + total(g), 0), totalEtudes),
        mois: moisAffiches,
        lignes,
      };
    }

    if (ouvert('planif')) {
      const lignes = (planif.lignes || []).map((l, rang) => ({
        cle: String(rang),
        code: ouTiret(l.code),
        libelle: ouTiret(l.libelle),
        objet_cout: ouTiret(l.objet_cout),
        rattachement: ouTiret(l.rattachement),
        depliable: false,
      }));
      panneaux.planif = { titre: 'Sans aucune saisie (planif)', message: lignes.length ? null : MESSAGE_AUCUNE_LIGNE, lignes };
    }

    // Répartitions : partage Hors Socle / PRARCH, ou une barre par projet avec un `parent` choisi.
    let repartitions;
    if (cdv === null) {
      const parClassification = new Map(
        agreger({ filtres: projetsSelection, regrouper: ['classification'], distincts: ['cle_projet'] }).groupes.map((g) => [g.cle[0], g]),
      );
      const repartition = (titre, valeur, texteValeur) => {
        const series = SERIES_CLASSIFICATION.map((s) => ({ libelle: s.libelle, valeur: parClassification.has(s.libelle) ? valeur(parClassification.get(s.libelle)) : 0, couleur: s.couleur }));
        const somme = series.reduce((x, s) => x + s.valeur, 0);
        const textes = series.map((s) => `${s.libelle} : ${texteValeur(s.valeur)} (${formaterPart(s.valeur, somme)})`);
        const vide = estNul(somme);
        return { titre, series, legende: vide ? null : textes, infobulles: textes, message: vide ? MESSAGE_VIDE : null };
      };
      repartitions = {
        mode: 'classification',
        nombre: repartition('Répartition du nombre de projets', (g) => g.distincts.cle_projet, formaterEntier),
        consomme: repartition('Répartition du consommé', total, (v) => `${formaterJH(v)} JH`),
      };
    } else {
      const parProjet = agreger({ filtres: projetsSelection, regrouper: ['cle_projet'] }).groupes;
      const moisActifs = new Map();
      for (const g of agreger({ filtres: projetsSelection, regrouper: ['cle_projet', 'annee_mois'] }).groupes) {
        if (estActif(total(g))) moisActifs.set(g.cle[0], (moisActifs.get(g.cle[0]) || 0) + 1);
      }
      const classifications = new Map();
      for (const g of agreger({ filtres: projetsSelection, regrouper: ['cle_projet', 'classification'] }).groupes) {
        if (!classifications.has(g.cle[0])) classifications.set(g.cle[0], new Set());
        classifications.get(g.cle[0]).add(g.cle[1] || '');
      }
      const couleurProjet = (cle) => {
        const ensemble = classifications.get(cle) || new Set();
        const serie = ensemble.size === 1 ? SERIES_CLASSIFICATION.find((s) => s.libelle === [...ensemble][0]) : null;
        return serie ? serie.couleur : NEUTRE;
      };
      const intitule = (cle) => `${decrire(cle).code} — ${decrire(cle).libelle}`;
      const nomCdv = libelle(cdv);
      repartitions = {
        mode: 'projet',
        nombre: {
          titre: `Projets de ${nomCdv} — nombre de mois actifs`,
          barres: parProjet
            .map((g) => ({ cle: g.cle[0], libelle: intitule(g.cle[0]), valeur: moisActifs.get(g.cle[0]) || 0, couleur: couleurProjet(g.cle[0]) }))
            .sort((a, b) => b.valeur - a.valeur || comparerTexte(a.cle, b.cle)),
        },
        consomme: {
          titre: `Projets de ${nomCdv} — JH consommé`,
          barres: parProjet
            .map((g) => ({ cle: g.cle[0], libelle: intitule(g.cle[0]), jh_interne: g.jh_interne, jh_at: g.jh_at }))
            .sort((a, b) => b.jh_interne + b.jh_at - (a.jh_interne + a.jh_at) || comparerTexte(a.cle, b.cle)),
        },
      };
    }

    // Graphiques par mois : CDV et pôle, jamais la période.
    const actifsParMois = new Map();
    for (const g of agreger({ filtres: projetsCdvPole, regrouper: ['annee_mois', 'classification', 'cle_projet'] }).groupes) {
      const serie = SERIES_CLASSIFICATION.find((s) => s.libelle === g.cle[1]);
      if (!serie || !estActif(total(g))) continue;
      const compte = actifsParMois.get(g.cle[0]) || { hors_socle: 0, prarch: 0 };
      compte[serie.cle] += 1;
      actifsParMois.set(g.cle[0], compte);
    }
    const consommeParMois = new Map(agreger({ filtres: projetsCdvPole, regrouper: ['annee_mois'] }).groupes.map((g) => [g.cle[0], g]));
    const projetsActifsMois = {
      barres: mois.map((m) => ({ annee_mois: m, libelle: libelleMois(m), ...(actifsParMois.get(m) || { hors_socle: 0, prarch: 0 }) })),
      totaux_affiches: mois.length <= BARRES_MAX_TOTAUX,
    };
    const consommeMois = {
      barres: mois.map((m) => {
        const g = consommeParMois.get(m);
        return { annee_mois: m, libelle: libelleMois(m), jh_interne: g ? g.jh_interne : 0, jh_at: g ? g.jh_at : 0 };
      }),
      totaux_affiches: mois.length <= BARRES_MAX_TOTAUX,
    };

    // Détails des projets : couples (parent, cle_projet) de la sélection CDV et pôle, tous mois confondus ;
    // JH et Collaborateurs sur la période. Chaque niveau prend ses totaux dans sa propre requête.
    const couples = agreger({ filtres: projetsCdvPole, regrouper: ['parent', 'cle_projet'] }).groupes.map((g) => [g.cle[0], g.cle[1]]);
    const niveauBlocs = agreger({ filtres: projetsSelection, regrouper: ['parent'], distincts: publique ? [] : ['id_collaborateur'] });
    const totalTableau = total(niveauBlocs.total);
    const mesuresBlocs = new Map(niveauBlocs.groupes.map((g) => [g.cle[0], g]));
    const mesuresProjets = new Map(
      agreger({ filtres: projetsSelection, regrouper: ['parent', 'cle_projet'], distincts: publique ? [] : ['id_collaborateur'] }).groupes.map((g) => [JSON.stringify(g.cle), g]),
    );
    const objetsProjets = new Map();
    const classesProjets = new Map();
    for (const [colonne, cible] of [['objet_cout', objetsProjets], ['classification', classesProjets]]) {
      for (const g of agreger({ filtres: projetsCdvPole, regrouper: ['parent', 'cle_projet', colonne] }).groupes) {
        const cle = JSON.stringify([g.cle[0], g.cle[1]]);
        if (!cible.has(cle)) cible.set(cle, new Set());
        if (g.cle[2] !== '' && g.cle[2] !== null && g.cle[2] !== undefined) cible.get(cle).add(g.cle[2]);
      }
    }
    const trouve = (cle) => {
      if (!terme) return true;
      const { code, libelle: libelleProjet } = decrire(cle);
      return normaliser(code).norme.includes(terme) || normaliser(libelleProjet).norme.includes(terme);
    };
    const parBloc = new Map();
    for (const [parent, cle] of couples) {
      if (!parBloc.has(parent)) parBloc.set(parent, []);
      parBloc.get(parent).push(cle);
    }
    const ordreBlocs = [...parBloc.keys()].sort(parOrdre(parents));
    let nombreTrouves = 0;
    const blocs = [];
    for (const parent of ordreBlocs) {
      const cles = parBloc.get(parent);
      const trouves = cles.filter(trouve);
      nombreTrouves += trouves.length;
      if (terme && !trouves.length) continue;
      const mesure = mesuresBlocs.get(parent) || { jh_interne: 0, jh_at: 0, distincts: { id_collaborateur: 0 } };
      const couleur = couleurParent(parents.get(parent));
      const deplie = terme ? true : estDeplie(etat, [parent]);
      const bloc = {
        cle: parent,
        libelle: libelle(parent),
        resume: `${formaterEntier(cles.length)} projet(s)`,
        nombre: cles.length,
        effectif: publique ? TIRET_CADRATIN : formaterEntier(mesure.distincts.id_collaborateur || 0),
        jh_interne: mesure.jh_interne,
        jh_at: mesure.jh_at,
        total: total(mesure),
        fond: couleur.fond,
        texte: texteSur(couleur.hex),
        deplie,
        projets: null,
      };
      if (deplie) {
        const projets = trouves.map((cle) => {
          const cleCouple = JSON.stringify([parent, cle]);
          const m = mesuresProjets.get(cleCouple) || { jh_interne: 0, jh_at: 0, distincts: { id_collaborateur: 0 } };
          const ind = indicateur(cle);
          const alerte = ALERTES_PROJET[ind.alerte] || null;
          const { code, libelle: libelleProjet } = decrire(cle);
          const effectif = publique ? 0 : m.distincts.id_collaborateur || 0;
          const classes = [...(classesProjets.get(cleCouple) || [])];
          const projet = {
            cle,
            code,
            projet: libelleProjet,
            objet_cout: uniqueOuPlusieurs(objetsProjets.get(cleCouple)),
            effectif: publique ? TIRET_CADRATIN : formaterEntier(effectif),
            classifications: [
              ...SERIES_CLASSIFICATION.map((s) => s.libelle).filter((c) => classes.includes(c)),
              ...classes.filter((c) => !SERIES_CLASSIFICATION.some((s) => s.libelle === c)).sort(comparerTexte),
            ],
            badge_alerte: alerte ? alerte.badge : null,
            couleur_alerte: alerte ? alerte.couleur : null,
            jh_interne: m.jh_interne,
            jh_at: m.jh_at,
            total: total(m),
            derniere_saisie: ind.derniere_saisie ? libelleMois(ind.derniere_saisie) : TIRET_CADRATIN,
            segments: { code: segmenter(code, terme), projet: segmenter(libelleProjet, terme) },
            depliable: !publique,
            deplie: !publique && estDeplie(etat, [parent, cle]),
            alerte: null,
            collaborateurs: null,
            tri_effectif: effectif,
            tri_derniere: ind.derniere_saisie || '',
          };
          return projet;
        });
        bloc.projets = trierProjets(projets, etat.tri).map(({ tri_effectif, tri_derniere, ...projet }) => {
          if (projet.deplie) {
            const resultat = modeleCollaborateurs(agreger, { ...projetsSelection, parent, cle_projet: projet.cle }, moisAffiches, projet.total, {}, noms);
            projet.collaborateurs = resultat.lignes.map(({ part, ...c }) => c);
            projet.alerte = resultat.alerte;
          }
          return projet;
        });
      }
      blocs.push(bloc);
    }

    let message = null;
    if (!couples.length) message = MESSAGE_VIDE_PROJETS;
    else if (terme && !blocs.length) message = MESSAGE_AUCUN_TROUVE;

    return {
      version: donnees.version,
      filtres,
      badge,
      indication,
      mention_cumul_partiel: mention,
      tuiles,
      libelles: { nouveautes: libelleNouveautes },
      couleurs,
      panneaux,
      repartitions,
      projets_actifs_mois: projetsActifsMois,
      consomme_mois: consommeMois,
      tableau: {
        mois: moisAffiches,
        message,
        alerte: alerteEcart(niveauBlocs.groupes.reduce((s, g) => s + total(g), 0), totalTableau),
        compteur: terme ? `${formaterEntier(nombreTrouves)} projet(s) trouvé(s)` : null,
        blocs,
      },
      // Éléments existants, quel que soit l'affichage (conservation des dépliages, SPEC-0006 section 7).
      existants: { blocs: ordreBlocs, projets: couples },
    };
  }

  // --- Modèle de la Vue OBC (fonctions pures, SPEC-0007) -----------------------------------------
  // Le poste d'une ligne (`poste_obc`), le référentiel des postes (`postes_obc` : libellé, budget, `budgete`,
  // `hors_socle`) et la base de projection sont des données Python. Le JS n'applique que les formules de
  // prévision et de projection de SPEC-0007 (sections 3 à 6), qui dépendent du pôle choisi.

  const TITRE_OBC = 'État du consommé par OBC';
  const MESSAGE_DISPONIBLE_CUMUL = 'Disponible uniquement en vue cumulée (sélectionnez « Tous les mois » pour l’afficher).';
  const MESSAGE_PROJECTION_INDISPONIBLE = 'Projection indisponible : aucun mois de données.';
  const MENTION_MOIS_NON_PUBLIES = 'Les mois non publiés comptent comme des mois sans saisie dans la prévision, les écarts et la projection.';
  const SEGMENTS_PROJECTION = [
    { libelle: 'Interne réel', couleur: SERIE_INTERNE },
    { libelle: 'Externe (AT) réel', couleur: SERIE_AT },
    { libelle: 'Interne projeté', couleur: eclaircir(SERIE_INTERNE) },
    { libelle: 'Externe (AT) projeté', couleur: eclaircir(SERIE_AT) },
  ];
  const SERIE_HORS_SOCLE_OBC = MARQUE['bleu-petrole'];

  // En-têtes du détail par objet de coût (SPEC-0007), communs à l'écran et à l'export (SPEC-0010 CA-17).
  const ENTETES_OBC = [
    'Objet de coût', 'JH interne', 'JH AT', 'Total consommé', 'Projection fin d’année', 'Budget interne', 'Budget AT', 'Budget annuel validé', 'Prévision',
    'Écart', 'Écart interne', 'Écart AT', 'Écart projeté', '% budget',
  ];

  function etatInitialObc() {
    return { periode: null, pole: null };
  }

  function modeleObc(donnees, etat, moteur) {
    const table = donnees.table;
    const publique = donnees.version === 'public';
    const agreger = (requete) => moteur.agreger(table, requete);
    const baseProjection = (donnees.indicateurs || {}).base_projection_obc || null;
    const annee = baseProjection ? String(baseProjection.annee_reference) : null;
    const dansAnnee = (m) => annee !== null && String(m).startsWith(`${annee}-`);
    const { periode, pole, mois, mention, options } = filtresCommuns(agreger, publique, etat, dansAnnee);
    const ecoules = baseProjection ? Number(baseProjection.mois_ecoules) : 0;
    const restants = baseProjection ? Number(baseProjection.mois_restants) : 0;
    const prorata = periode === null ? ecoules / 12 : 1 / 12;
    const disponible = Boolean(baseProjection) && periode === null;

    const filtrePole = pole === null ? {} : { pole };
    const selection = { annee_mois: periode !== null ? periode : mois, ...filtrePole };
    const filtresProjection = { annee_mois: mois, ...filtrePole };
    const moisAffiches = periode === null ? mois : [periode];

    const referentiel = Array.isArray(donnees.postes_obc) ? donnees.postes_obc : [];
    const budgetes = referentiel.filter((p) => p.budgete);
    const horsSocle = referentiel.find((p) => p.hors_socle) || null;
    const connus = new Set(referentiel.map((p) => p.poste_obc));

    // Mesures par poste : sélection (période et pôle) et projection (pôle, tous les mois de l'année).
    const parPoste = agreger({ filtres: selection, regrouper: ['poste_obc'] });
    const mesures = new Map(parPoste.groupes.map((g) => [g.cle[0], g]));
    const projections = new Map(disponible ? agreger({ filtres: filtresProjection, regrouper: ['poste_obc'] }).groupes.map((g) => [g.cle[0], g]) : []);
    const mesure = (poste) => mesures.get(poste) || { jh_interne: 0, jh_at: 0 };
    const projeter = (valeur) => (ecoules ? valeur + (valeur / ecoules) * restants : valeur);
    const projection = (poste) => {
      const g = projections.get(poste) || { jh_interne: 0, jh_at: 0 };
      return { jh_interne: g.jh_interne, jh_at: g.jh_at, interne: projeter(g.jh_interne), at: projeter(g.jh_at) };
    };

    // Tuiles
    const consommeSuivi = total(agreger({ filtres: { ...selection, poste_obc: budgetes.map((p) => p.poste_obc) } }).total);
    const consommeHorsSocle = horsSocle ? total(agreger({ filtres: { ...selection, poste_obc: horsSocle.poste_obc } }).total) : 0;
    const budgetTotal = budgetes.reduce((s, p) => s + (Number(p.budget_total) || 0), 0);
    const prevision = budgetTotal * prorata;
    const ecart = ecartAffiche(consommeSuivi - prevision);
    const tuiles = {
      consomme_suivi: formaterJH(consommeSuivi),
      budget_total: formaterJH(budgetTotal),
      prevision: baseProjection ? formaterJH(prevision) : TIRET_CADRATIN,
      ecart: baseProjection ? ecart.texte : TIRET_CADRATIN,
      hors_socle: formaterJH(consommeHorsSocle),
    };
    const libelles = {
      prevision: periode !== null ? 'Prévision (1/12 du budget annuel)' : baseProjection ? `Prévision au rythme (${ecoules}/12 mois)` : 'Prévision au rythme',
    };

    // Détail par objet de coût : 14 colonnes affichées.
    function ligneTableau(poste) {
      const m = mesure(poste.poste_obc);
      const reel = total(m);
      const p = projection(poste.poste_obc);
      const projete = p.interne + p.at;
      const cellules = [poste.libelle, formaterJH(m.jh_interne), formaterJH(m.jh_at), formaterJH(reel), disponible ? formaterJH(projete) : TIRET_CADRATIN];
      const couleursLigne = Array(14).fill(null);
      if (poste.budgete) {
        const bi = Number(poste.budget_interne) || 0;
        const bat = Number(poste.budget_at) || 0;
        const bt = Number(poste.budget_total) || 0;
        cellules.push(formaterJH(bi), formaterJH(bat), formaterJH(bt));
        if (baseProjection) {
          const ecarts = [reel - bt * prorata, m.jh_interne - bi * prorata, m.jh_at - bat * prorata].map(ecartAffiche);
          cellules.push(formaterJH(bt * prorata), ...ecarts.map((e) => e.texte));
          ecarts.forEach((e, i) => (couleursLigne[9 + i] = e.couleur));
        } else {
          cellules.push(TIRET_CADRATIN, TIRET_CADRATIN, TIRET_CADRATIN, TIRET_CADRATIN);
        }
        if (disponible) {
          const e = ecartAffiche(projete - bt);
          cellules.push(e.texte);
          couleursLigne[12] = e.couleur;
        } else cellules.push(TIRET_CADRATIN);
        cellules.push(estNul(bt) ? TIRET_CADRATIN : formaterPart(reel, bt));
      } else {
        while (cellules.length < 14) cellules.push(TIRET_CADRATIN);
      }
      return { poste_obc: poste.poste_obc, libelle: poste.libelle, cellules, couleurs: couleursLigne, total: reel, budgete: Boolean(poste.budgete) };
    }
    const nonBudgetes = [
      ...referentiel.filter((p) => !p.budgete && !p.hors_socle),
      ...[...mesures.keys()].filter((p) => !connus.has(p)).map((p) => ({ poste_obc: p, libelle: String(p), budgete: false, hors_socle: false })),
    ].filter((p) => !estNul(total(mesure(p.poste_obc))));
    // Consommés arrondis à 6 décimales avant comparaison, comme en Python (SPEC-0011 CA-53) : un écart d'arrondi
    // flottant (0,1 + 0,2 contre 0,3) ne doit pas empêcher le départage par libellé.
    const arrondi6 = (valeur) => Math.round(valeur * 1e6) / 1e6;
    const lignes = [...budgetes, ...nonBudgetes]
      .map(ligneTableau)
      .sort((a, b) => arrondi6(b.total) - arrondi6(a.total) || comparerTexte(a.libelle, b.libelle));
    const ligneHorsSocle = horsSocle && mesures.has(horsSocle.poste_obc) ? ligneTableau(horsSocle) : null;
    const tableau = {
      alerte: alerteEcart(parPoste.groupes.reduce((s, g) => s + total(g), 0), total(parPoste.total)),
      lignes: lignes.map(({ total: _, budgete, ...l }) => l),
      hors_socle: ligneHorsSocle ? (({ total: _, budgete, ...l }) => l)(ligneHorsSocle) : null,
    };

    // Consommé vs prévision et projection : postes budgétés dans l'ordre du tableau, puis Projets hors socle.
    const postesGraphiques = [
      ...lignes.filter((l) => l.budgete).map((l) => referentiel.find((p) => p.poste_obc === l.poste_obc)),
      ...(ligneHorsSocle ? [horsSocle] : []),
    ];
    const consommePrevision = {
      lignes: postesGraphiques.map((p) => ({
        poste_obc: p.poste_obc,
        libelle: p.libelle,
        consomme: total(mesure(p.poste_obc)),
        prevision: p.budgete && baseProjection ? (Number(p.budget_total) || 0) * prorata : null,
        couleur: p.hors_socle ? SERIE_HORS_SOCLE_OBC : SERIE_INTERNE,
      })),
    };
    const message = !baseProjection ? MESSAGE_PROJECTION_INDISPONIBLE : periode !== null ? MESSAGE_DISPONIBLE_CUMUL : null;
    const dernierPublie = baseProjection ? `${annee}-${String(ecoules).padStart(2, '0')}` : '';
    const moisNonPublies = publique && Array.isArray((donnees.meta || {}).mois_non_publies) ? donnees.meta.mois_non_publies : [];
    const projectionModele = {
      message,
      indication: message || `Extrapolation au rythme moyen constaté depuis janvier (${ecoules} mois écoulés, ${restants} restants jusqu’à décembre) — une hypothèse de tendance, pas une prévision certaine.`,
      mention_mois_non_publies: disponible && moisNonPublies.some((m) => dansAnnee(m) && String(m) < dernierPublie) ? MENTION_MOIS_NON_PUBLIES : null,
      legende: SEGMENTS_PROJECTION.map((s) => s.libelle),
      piles: disponible
        ? postesGraphiques.map((p) => {
            const proj = projection(p.poste_obc);
            const valeurs = [proj.jh_interne, proj.jh_at, proj.interne - proj.jh_interne, proj.at - proj.jh_at];
            return {
              poste_obc: p.poste_obc,
              libelle: p.libelle,
              total: proj.interne + proj.at,
              segments: SEGMENTS_PROJECTION.map((s, i) => ({ libelle: s.libelle, valeur: valeurs[i], couleur: s.couleur, infobulle: `${s.libelle} : ${formaterJH(valeurs[i])} JH` })),
            };
          })
        : [],
    };

    // Évolution mensuelle des OBC : calque de l'évolution des CDV.
    const valeursMois = new Map();
    for (const g of agreger({ filtres: { annee_mois: moisAffiches, ...filtrePole }, regrouper: ['poste_obc', 'annee_mois'] }).groupes) {
      valeursMois.set(JSON.stringify(g.cle), total(g));
    }
    const valeurMois = (poste, m) => valeursMois.get(JSON.stringify([poste, m])) || 0;
    const axe = [...budgetes, ...(horsSocle ? [horsSocle] : [])]
      .filter((p) => moisAffiches.some((m) => valeurMois(p.poste_obc, m) > 1e-9))
      .map((p) => ({ poste_obc: p.poste_obc, libelle: p.libelle }));
    const totauxAxe = axe.map((a) => moisAffiches.reduce((s, m) => s + valeurMois(a.poste_obc, m), 0));
    const evolution = {
      axe,
      series: moisAffiches.map((m) => {
        const valeurs = axe.map((a) => valeurMois(a.poste_obc, m));
        return {
          annee_mois: m,
          libelle: libelleMois(m),
          couleur: couleurMois(m),
          valeurs,
          infobulles: valeurs.map((v, i) => `${libelleMois(m)} : ${formaterJH(v)} JH (${formaterPart(v, totauxAxe[i])} de l’OBC)`),
        };
      }),
      etiquettes: moisAffiches.length * axe.length <= BARRES_MAX_TOTAUX,
    };

    return {
      version: donnees.version,
      titre: baseProjection ? `${TITRE_OBC} — ${annee}` : TITRE_OBC,
      filtres: options,
      indication: periode === null ? `Chiffres cumulés sur les ${mois.length} mois disponibles.` : 'Chiffres du mois sélectionné uniquement.',
      mention_cumul_partiel: mention,
      tuiles,
      libelles,
      couleurs: { ecart: baseProjection ? ecart.couleur : null },
      consomme_prevision: consommePrevision,
      projection: projectionModele,
      evolution,
      tableau,
    };
  }

  // --- Briques communes aux Vues Collaborateur et Prestataire -------------------------------------
  // Les catégories exclusives sont lues dans `categorie` et rangées par `rang_categorie` (colonne Python de
  // la table nominative, SPEC-0008 section 9) : le JS ne connaît aucun libellé de catégorie, seulement la
  // couleur d'affichage de chaque rang.

  const COULEURS_CATEGORIES = { 1: 'var(--rose-vif)', 2: 'var(--taupe)', 3: 'var(--bleu-acier)' };
  const HEX_CATEGORIES = { 1: MARQUE['rose-vif'], 2: MARQUE.taupe, 3: MARQUE['bleu-acier'] };

  /** Catégories de la table, ordre `rang_categorie` : libellé (`categorie`) et vrai si leurs lignes sont des lignes de projet. */
  function categoriesDeLaTable(agreger) {
    const parRang = new Map();
    for (const g of agreger({ regrouper: ['rang_categorie', 'categorie', 'est_projet'] }).groupes) {
      const [rang, libelle, estProjet] = g.cle;
      if (!Number.isInteger(rang)) continue;
      const connue = parRang.get(rang);
      if (!connue) parRang.set(rang, { rang, libelle: libelle === null || libelle === undefined ? '' : String(libelle), projets: estProjet === true });
      else if (estProjet === true) connue.projets = true;
    }
    return [...parRang.values()].sort((a, b) => a.rang - b.rang);
  }

  /**
   * Catégories de la fiche d'un collaborateur : toujours la liste embarquée (`donnees.categories`, trois entrées,
   * SPEC-0008 section 4), complétée des rangs de la table ; le libellé lu dans `categorie` prime sur celui de la liste.
   */
  function categoriesCollaborateur(donnees, agreger) {
    const parRang = new Map(categoriesDeLaTable(agreger).map((c) => [c.rang, c]));
    for (const c of Array.isArray(donnees.categories) ? donnees.categories : []) {
      if (!parRang.has(c.rang)) parRang.set(c.rang, { rang: c.rang, libelle: c.libelle, projets: false });
    }
    return [...parRang.values()].sort((a, b) => a.rang - b.rang);
  }

  /** Camembert des catégories (SPEC-0008 section 6) : parts strictement positives, ordre `rang_categorie`. */
  function repartitionCategories(agreger, filtres, categories) {
    const resultat = agreger({ filtres, regrouper: ['rang_categorie'] });
    const valeurs = new Map(resultat.groupes.map((g) => [g.cle[0], total(g)]));
    const totalSelection = total(resultat.total);
    const parts = categories
      .filter((c) => (valeurs.get(c.rang) || 0) > 1e-9)
      .map((c) => {
        const valeur = valeurs.get(c.rang);
        return {
          rang: c.rang,
          libelle: c.libelle,
          total: valeur,
          etiquette: totalSelection > 0 && valeur / totalSelection >= SEUIL_ETIQUETTE - 1e-12,
          couleur: COULEURS_CATEGORIES[c.rang] || FOND_NEUTRE,
        };
      });
    return { parts, total: totalSelection };
  }

  /** Barres JH interne / JH AT par `annee_mois` de la table (`mois`), total au sommet masqué au-delà de 12 barres. */
  function evolutionMensuelle(agreger, filtres, mois) {
    const parMois = new Map(agreger({ filtres, regrouper: ['annee_mois'] }).groupes.map((g) => [g.cle[0], g]));
    return {
      barres: mois.map((m) => {
        const g = parMois.get(m);
        return { annee_mois: m, libelle: libelleMois(m), jh_interne: g ? g.jh_interne : 0, jh_at: g ? g.jh_at : 0 };
      }),
      totaux_affiches: mois.length <= BARRES_MAX_TOTAUX,
    };
  }

  /** Rattachement d'un ensemble de `parent` : « CDV <n> », le `parent`, « plusieurs », ou vide. */
  function libelleRattachement(ensemble, parents) {
    const valeur = uniqueOuPlusieurs(ensemble);
    return valeur === '' || valeur === PLUSIEURS ? valeur : libelleParent(valeur, parents.get(valeur));
  }

  // --- Modèle de la Vue Collaborateur (fonctions pures, SPEC-0008) -------------------------------

  const OPTION_CHOISIR_COLLABORATEUR = '— Choisir un collaborateur —';
  const MESSAGE_CHOISIR_COLLABORATEUR = 'Choisissez un collaborateur dans la liste.';

  function etatInitialCollaborateur() {
    return { collaborateur: null, periode: null, panneaux: [], deplies: [], provenance: null };
  }

  /** Options de la liste : nom affiché (saisie la plus récente), homonymes suivis de leur identifiant. */
  function optionsCollaborateur(noms) {
    const occurrences = new Map();
    for (const { nom } of noms.values()) occurrences.set(nom, (occurrences.get(nom) || 0) + 1);
    const options = [...noms.entries()]
      .map(([id, { nom }]) => ({ valeur: id, libelle: occurrences.get(nom) > 1 ? `${nom} (${id})` : String(nom) }))
      .sort((a, b) => comparerTexte(a.libelle, b.libelle) || comparerTexte(a.valeur, b.valeur));
    return [{ valeur: null, libelle: OPTION_CHOISIR_COLLABORATEUR }, ...options];
  }

  /** Panneau d'une tuile de catégorie (SPEC-0008 section 5) ; ses lignes viennent d'une requête filtrée sur `rang_categorie`. */
  function panneauCategorie(agreger, selection, categorie, attendu, moisColonnes, parents) {
    const filtres = { ...selection, rang_categorie: categorie.rang };
    const colonne = categorie.projets ? 'cle_projet' : 'activite';
    const groupes = agreger({ filtres, regrouper: [colonne] }).groupes;
    const parMois = agreger({ filtres, regrouper: [colonne, 'annee_mois'] }).groupes;
    const parentsDe = valeursParCle(agreger({ filtres, regrouper: [colonne, 'parent'] }).groupes);
    const somme = groupes.reduce((s, g) => s + total(g), 0);
    const trierLignes = (lignes) => lignes.sort((a, b) => b.total - a.total || comparerTexte(a.cle, b.cle));
    const panneau = {
      titre: categorie.libelle,
      projets: categorie.projets,
      message: groupes.length ? null : MESSAGE_AUCUNE_LIGNE,
      alerte: alerteEcart(somme, attendu),
      mois: moisColonnes,
    };
    if (!categorie.projets) {
      panneau.lignes = trierLignes(
        groupes.map((g) => ({
          cle: g.cle[0],
          activite: g.cle[0],
          regroupement: libelleRattachement(parentsDe.get(g.cle[0]), parents),
          total: total(g),
          mois: cellulesMois(moisColonnes, parMois.filter((x) => x.cle[0] === g.cle[0]), 1),
        })),
      );
      return panneau;
    }
    const descriptions = new Map();
    for (const g of agreger({ filtres, regrouper: ['cle_projet', 'code_projet', 'libelle_projet'] }).groupes) {
      if (!descriptions.has(g.cle[0])) descriptions.set(g.cle[0], { code: g.cle[1] || '', libelle: g.cle[2] || '' });
    }
    const parGroupe = new Map();
    for (const g of groupes) {
      const cle = g.cle[0];
      const rattachement = uniqueOuPlusieurs(parentsDe.get(cle));
      const description = descriptions.get(cle) || { code: '', libelle: '' };
      if (!parGroupe.has(rattachement)) parGroupe.set(rattachement, []);
      parGroupe.get(rattachement).push({
        cle,
        code: description.code,
        projet: description.libelle,
        total: total(g),
        mois: cellulesMois(moisColonnes, parMois.filter((x) => x.cle[0] === cle), 1),
      });
    }
    const ordre = [...parGroupe.keys()].filter((r) => r !== PLUSIEURS).sort(parOrdre(parents));
    if (parGroupe.has(PLUSIEURS)) ordre.push(PLUSIEURS);
    panneau.groupes = ordre.map((r) => {
      const couleur = r === PLUSIEURS ? { fond: FOND_NEUTRE, hex: NEUTRE } : couleurParent(parents.get(r));
      return { libelle: r === PLUSIEURS ? PLUSIEURS : libelleParent(r, parents.get(r)), fond: couleur.fond, texte: texteSur(couleur.hex), lignes: trierLignes(parGroupe.get(r)) };
    });
    return panneau;
  }

  function modeleCollaborateur(donnees, etat, moteur) {
    const table = donnees.table;
    const agreger = (requete) => moteur.agreger(table, requete);
    const { parents, noms } = reperes(table);
    const { periode, mois, options } = filtresCommuns(agreger, donnees.version === 'public', { periode: etat.periode }, undefined, donnees.mois_table);
    const choisi = etat.collaborateur !== null && etat.collaborateur !== undefined && noms.has(etat.collaborateur) ? etat.collaborateur : null;
    const modele = {
      version: donnees.version,
      filtres: { collaborateur: optionsCollaborateur(noms), periode: options.periode },
      indication: periode === null
        ? `Chiffres cumulés sur les ${mois.length} mois disponibles.`
        : 'Chiffres du mois sélectionné uniquement (l’évolution mensuelle d’un collaborateur reste sur toute la période).',
      message: choisi === null ? MESSAGE_CHOISIR_COLLABORATEUR : null,
      retour_prestataire: choisi !== null && etat.provenance === 'prestataire',
      tuiles: null,
      categories: null,
      evolution: null,
      parents: null,
      repartition: null,
      tableau: null,
    };
    if (choisi === null) return modele;

    const filtreCollaborateur = { id_collaborateur: choisi };
    const selection = periode === null ? filtreCollaborateur : { ...filtreCollaborateur, annee_mois: periode };
    const moisColonnes = periode === null ? mois : [periode];

    // Tuiles
    const totalSelection = agreger({ filtres: selection }).total;
    modele.tuiles = {
      total_jh: formaterJH(total(totalSelection)),
      jh_interne: formaterJH(totalSelection.jh_interne),
      jh_at: formaterJH(totalSelection.jh_at),
      part_at: formaterPart(totalSelection.jh_at, total(totalSelection)),
    };

    // Tuiles de catégorie et leurs panneaux : N en cle_projet (catégorie des lignes de projet) ou en activités.
    const categories = categoriesCollaborateur(donnees, agreger);
    const parRang = new Map(agreger({ filtres: selection, regrouper: ['rang_categorie'], distincts: ['cle_projet', 'activite'] }).groupes.map((g) => [g.cle[0], g]));
    const ouverts = Array.isArray(etat.panneaux) ? etat.panneaux : [];
    modele.categories = categories.map((c) => {
      const g = parRang.get(c.rang);
      const nombre = g ? (c.projets ? g.distincts.cle_projet : g.distincts.activite) : 0;
      const valeur = g ? total(g) : 0;
      const ouvert = ouverts.includes(c.rang);
      return {
        rang: c.rang,
        libelle: c.libelle,
        valeur: `${formaterEntier(nombre)} • ${formaterJH(valeur)} JH`,
        ouvert,
        panneau: ouvert ? panneauCategorie(agreger, selection, c, valeur, moisColonnes, parents) : null,
      };
    });

    // Graphiques : l'évolution porte sur tous les mois, les répartitions sur la sélection.
    modele.evolution = evolutionMensuelle(agreger, filtreCollaborateur, mois);
    const niveau1 = agreger({ filtres: selection, regrouper: ['parent'] });
    const groupesParents = niveau1.groupes.filter((g) => !estNul(total(g))).sort((a, b) => parOrdre(parents)(a.cle[0], b.cle[0]));
    modele.parents = { barres: groupesParents.map((g) => ({ parent: g.cle[0], jh_interne: g.jh_interne, jh_at: g.jh_at })) };
    modele.repartition = repartitionCategories(agreger, selection, categories);

    // Détail par regroupement : blocs (requête par `parent`), puis activités (requête par `activite`).
    const deplies = Array.isArray(etat.deplies) ? etat.deplies : [];
    const blocs = groupesParents.map((g) => {
      const cle = g.cle[0];
      const couleur = couleurParent(parents.get(cle));
      const deplie = deplies.includes(cle);
      const bloc = {
        cle,
        libelle: cle,
        resume: `${formaterJH(total(g))} JH (${formaterJH(g.jh_interne)} int. / ${formaterJH(g.jh_at)} AT)`,
        jh_interne: g.jh_interne,
        jh_at: g.jh_at,
        total: total(g),
        fond: couleur.fond,
        texte: texteSur(couleur.hex),
        deplie,
        alerte: null,
        activites: null,
      };
      if (deplie) {
        const filtresBloc = { ...selection, parent: cle };
        const parActivite = agreger({ filtres: filtresBloc, regrouper: ['activite'] }).groupes;
        const parMois = agreger({ filtres: filtresBloc, regrouper: ['activite', 'annee_mois'] }).groupes;
        const objets = agreger({ filtres: filtresBloc, regrouper: ['activite', 'objet_cout'] }).groupes;
        bloc.alerte = alerteEcart(parActivite.reduce((s, x) => s + total(x), 0), bloc.total);
        bloc.activites = parActivite
          .filter((x) => !estNul(total(x)))
          .map((x) => ({
            cle: x.cle[0],
            activite: x.cle[0],
            objet_cout: valeurUnique(objets, x.cle[0]),
            jh_interne: x.jh_interne,
            jh_at: x.jh_at,
            total: total(x),
            mois: cellulesMois(moisColonnes, parMois.filter((y) => y.cle[0] === x.cle[0]), 1),
          }))
          .sort((a, b) => b.total - a.total || comparerTexte(a.activite, b.activite));
      }
      return bloc;
    });
    modele.tableau = {
      mois: moisColonnes,
      message: blocs.length ? null : MESSAGE_VIDE,
      alerte: alerteEcart(niveau1.groupes.reduce((s, g) => s + total(g), 0), total(niveau1.total)),
      blocs,
    };
    return modele;
  }

  // --- Modèle de la Vue Prestataire (fonctions pures, SPEC-0009) ---------------------------------
  // Une ligne de prestataire est une ligne de `est_prestataire` vrai (colonne Python). Seules déterminations
  // faites ici, parce qu'elles dépendent des filtres : rattachement principal, règle « plusieurs », part.

  const MESSAGE_AUCUN_PRESTATAIRE = 'Aucun prestataire pour cette sélection.';
  const COLONNES_TEXTE_PRESTATAIRE = ['nom', 'pole'];

  function etatInitialPrestataire() {
    return { periode: null, pole: null, regroupements: 'tous', tri: {} };
  }

  /** Rattachement principal : `parent` de plus grand Total JH strictement positif, le premier en `ordre_parent` à égalité. */
  function rattachementPrincipal(groupes, parents) {
    let meilleur = null;
    for (const g of groupes) {
      const valeur = total(g);
      if (valeur <= 1e-9) continue;
      if (meilleur === null || valeur > meilleur.valeur + 1e-9 || (Math.abs(valeur - meilleur.valeur) <= 1e-9 && parOrdre(parents)(g.cle[1], meilleur.parent) < 0)) {
        meilleur = { parent: g.cle[1], valeur };
      }
    }
    return meilleur === null ? TIRET_CADRATIN : libelleParent(meilleur.parent, parents.get(meilleur.parent));
  }

  function trierPrestataires(lignes, tri) {
    const colonne = tri && tri.colonne ? tri.colonne : 'total';
    const signe = tri && tri.colonne ? (tri.sens === 'asc' ? 1 : -1) : -1;
    const comparer = (a, b) => (COLONNES_TEXTE_PRESTATAIRE.includes(colonne) ? comparerTexte(a[colonne], b[colonne]) : a[colonne] - b[colonne]);
    return [...lignes].sort((a, b) => signe * comparer(a, b) || comparerTexte(a.nom, b.nom) || comparerTexte(a.id_collaborateur, b.id_collaborateur));
  }

  function modelePrestataire(donnees, etat, moteur) {
    const table = donnees.table;
    const agreger = (requete) => moteur.agreger(table, requete);
    const { parents, noms } = reperes(table);
    const { periode, pole, mois, valeursCdv, base, options } = filtresCommuns(agreger, donnees.version === 'public', etat);
    const filtreRegroupements = etat.regroupements === 'cdv' ? { cdv: valeursCdv } : etat.regroupements === 'hors_cdv' ? { cdv: [null] } : {};
    // `perimetre` : toutes les lignes qui passent les trois filtres (dénominateurs) ; `selection` : leurs lignes de prestataire.
    const perimetre = { ...base, ...filtreRegroupements };
    const selection = { ...perimetre, est_prestataire: true };

    // Tuiles
    const totalSelection = agreger({ filtres: selection, distincts: ['id_collaborateur'] }).total;
    const projetsSuivis = agreger({ filtres: { ...selection, est_projet: true }, distincts: ['cle_projet'] }).total;
    const totalPerimetre = agreger({ filtres: perimetre }).total;
    const tuiles = {
      prestataires: formaterEntier(totalSelection.distincts.id_collaborateur),
      total_jh: formaterJH(total(totalSelection)),
      projets_suivis: `${formaterEntier(projetsSuivis.distincts.cle_projet)} • ${formaterJH(total(projetsSuivis))} JH`,
      // Total du périmètre nul (somme flottante comprise) : part à 0, comme le prévoit formaterPart.
      part_departement: formaterPart(total(totalSelection), estNul(total(totalPerimetre)) ? 0 : total(totalPerimetre)),
    };

    // Graphiques
    const barres = agreger({ filtres: selection, regrouper: ['parent'] })
      .groupes.filter((g) => !estNul(total(g)))
      .sort((a, b) => parOrdre(parents)(a.cle[0], b.cle[0]))
      .map((g) => {
        const couleur = couleurParent(parents.get(g.cle[0]));
        return { parent: g.cle[0], total: total(g), couleur: couleur.fond, hex: couleur.hex };
      });
    const filtresEvolution = { ...(pole === null ? {} : { pole }), ...filtreRegroupements, est_prestataire: true };

    // Détail par prestataire : une ligne par `id_collaborateur` de la sélection, ligne à 0 JH comprise.
    const parPrestataire = agreger({ filtres: selection, regrouper: ['id_collaborateur'] }).groupes;
    const projetsPar = new Map(
      agreger({ filtres: { ...selection, est_projet: true }, regrouper: ['id_collaborateur'], distincts: ['cle_projet'] }).groupes.map((g) => [g.cle[0], g.distincts.cle_projet]),
    );
    const polesPar = valeursParCle(agreger({ filtres: selection, regrouper: ['id_collaborateur', 'pole'] }).groupes);
    const parentsPar = agreger({ filtres: selection, regrouper: ['id_collaborateur', 'parent'] }).groupes;
    const lignesDetail = parPrestataire.map((g) => {
      const id = g.cle[0];
      return {
        id_collaborateur: id,
        nom: (noms.get(id) || { nom: id }).nom,
        pole: [...(polesPar.get(id) || [])].sort(comparerPoles).join(', '),
        rattachement: rattachementPrincipal(parentsPar.filter((x) => x.cle[0] === id), parents),
        projets: projetsPar.get(id) || 0,
        total: total(g),
      };
    });
    const detail = {
      message: lignesDetail.length ? null : MESSAGE_AUCUN_PRESTATAIRE,
      alerte: alerteEcart(parPrestataire.reduce((s, g) => s + total(g), 0), total(totalSelection)),
      lignes: trierPrestataires(lignesDetail, etat.tri),
    };

    // Croisement prestataire × projet : même périmètre au numérateur et au dénominateur.
    const filtresProjets = { ...perimetre, est_projet: true };
    const prestatairesPar = new Map(agreger({ filtres: { ...filtresProjets, est_prestataire: true }, regrouper: ['cle_projet'] }).groupes.map((g) => [g.cle[0], total(g)]));
    const parentsDe = valeursParCle(agreger({ filtres: filtresProjets, regrouper: ['cle_projet', 'parent'] }).groupes);
    const descriptions = new Map();
    for (const g of agreger({ filtres: filtresProjets, regrouper: ['cle_projet', 'code_projet', 'libelle_projet'] }).groupes) {
      if (!descriptions.has(g.cle[0])) descriptions.set(g.cle[0], { code: g.cle[1] || '', libelle: g.cle[2] || '' });
    }
    const lignesCroisement = agreger({ filtres: filtresProjets, regrouper: ['cle_projet'] })
      .groupes.filter((g) => g.cle[0] !== '' && g.cle[0] !== null && total(g) > 1e-9)
      .map((g) => {
        const cle = g.cle[0];
        const valeur = total(g);
        const prestataires = prestatairesPar.get(cle) || 0;
        const description = descriptions.get(cle) || { code: '', libelle: '' };
        return {
          cle,
          code: description.code,
          projet: description.libelle,
          rattachement: libelleRattachement(parentsDe.get(cle), parents),
          total: valeur,
          jh_prestataires: prestataires,
          part: formaterPart(prestataires, valeur),
          rapport: prestataires / valeur,
        };
      })
      .sort((a, b) => (Math.abs(a.rapport - b.rapport) > 1e-12 ? b.rapport - a.rapport : 0) || b.total - a.total || comparerTexte(a.cle, b.cle))
      .map(({ rapport, ...ligne }) => ligne);

    return {
      version: donnees.version,
      filtres: options,
      indication: periode === null ? `Chiffres cumulés sur les ${mois.length} mois disponibles.` : 'Chiffres du mois sélectionné uniquement (l’évolution mensuelle reste sur toute la période).',
      tuiles,
      parents: { barres },
      groupes: repartitionGroupes(agreger, selection),
      repartition: repartitionCategories(agreger, selection, categoriesDeLaTable(agreger)),
      evolution: evolutionMensuelle(agreger, filtresEvolution, mois),
      detail,
      croisement: { message: lignesCroisement.length ? null : MESSAGE_VIDE_PROJETS, lignes: lignesCroisement },
    };
  }

  // --- Exports (SPEC-0010, SRV-013 et SRV-014) : fonctions pures -----------------------------------
  // Le contenu d'un export vient des modèles de vue (jamais du DOM, ADR-0007) ; le classeur est un .xlsx
  // minimal écrit à la main (zip STORE, cellules texte inlineStr, aucune formule : M-22).

  // Marque de la version nominative : le nom de la version lu dans le bloc de données (SRV-012), en capitales.
  // Elle n'est pas écrite en toutes lettres ici : ce script est embarqué tel quel dans la page publique, qui ne
  // doit pas contenir ce mot (SPEC-0003, M-18).
  const VERSION_NOMINATIVE = 'nominatif';
  const MARQUE_NOMINATIVE = VERSION_NOMINATIVE.toUpperCase();
  const MENTION_NOMINATIVE = `${MARQUE_NOMINATIVE} — usage interne`;
  const MESSAGE_IMAGE_COPIEE = 'Image copiée.';
  const MESSAGE_COPIE_IMPOSSIBLE = 'Copie impossible dans ce navigateur : utilisez Télécharger.';
  const MESSAGE_EXPORT_ECHOUE = "L'export a échoué.";
  const TYPE_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const LONGUEUR_NOM_MAX = 100;
  const LONGUEUR_FEUILLE_MAX = 31;
  // Couleurs de texte et de grille du thème clair, identiques à style.css (--neutre-texte, --neutre-bordure) :
  // l'image d'un graphique est toujours produite en thème clair, sur fond blanc (SPEC-0010 section 2).
  // Exportées (COULEURS_THEME_CLAIR) pour qu'un test les compare au bloc :root de style.css.
  const TEXTE_THEME_CLAIR = '#1A1A1A';
  const GRILLE_THEME_CLAIR = '#DEDDD6';
  const COULEURS_THEME_CLAIR = Object.freeze({ texte: TEXTE_THEME_CLAIR, grille: GRILLE_THEME_CLAIR });
  // « CDV numérotées » : toute ligne dont `cdv` est non vide, quel que soit le numéro (SPEC-0005 section 1).
  const CHOIX_REGROUPEMENTS = [['tous', 'Tous'], ['cdv', 'CDV numérotées'], ['hors_cdv', 'Hors CDV']];

  /** Normalisation d'un titre ou d'un libellé pour un nom de fichier : a-z, 0-9 et « - » seulement (section 5). */
  function normaliserNomFichier(texte) {
    return String(texte)
      .normalize('NFD')
      .replace(/[\u{300}-\u{36F}]/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  /** Date du jour `AAAA-MM-JJ`, à l'heure locale, lue sur l'horloge injectée (dans la page : window.Date). */
  function dateDuJour(horloge) {
    const Horodate = horloge && typeof horloge.Date === 'function' ? horloge.Date : Date;
    const maintenant = new Horodate();
    const deux = (n) => String(n).padStart(2, '0');
    return `${maintenant.getFullYear()}-${deux(maintenant.getMonth() + 1)}-${deux(maintenant.getDate())}`;
  }

  /**
   * `<titre>_<filtres>_<AAAA-MM-JJ>[_<marque nominative>].<ext>` : un libellé vide après normalisation est omis avec son
   * séparateur (M-30) ; `<titre>_<filtres>` est tronqué à 100 caractères, sans « - » ni « _ » final.
   */
  function nomFichierExport(titre, filtres, date, nominatif, extension) {
    const parties = [titre, ...filtres.map((f) => f.option)].map(normaliserNomFichier).filter((p) => p !== '');
    const base = parties.join('_').slice(0, LONGUEUR_NOM_MAX).replace(/[-_]+$/, '') || 'export';
    return `${base}_${date}${nominatif ? `_${MARQUE_NOMINATIVE}` : ''}.${extension}`;
  }

  /** Ligne de contexte de l'Excel (M-19) : titre, filtres actifs, période des données, date de génération. */
  function ligneContexte(titre, filtres, meta) {
    const texteFiltres = filtres.length ? filtres.map((f) => `${f.filtre} : ${f.option}`).join(' ; ') : 'aucun filtre';
    const periode = (meta && meta.periode) || {};
    const donnees = periode.premier ? `données de ${libelleMois(periode.premier)} à ${libelleMois(periode.dernier)}` : 'données : aucune donnée';
    return `${titre} — ${texteFiltres} — ${donnees} — page générée le ${(meta && meta.date_generation) || ''}`;
  }

  /**
   * Filtres actifs d'une vue, dans l'ordre d'affichage : ceux dont la valeur diffère de l'état initial.
   * `definitions` : [[clé de l'état, libellé du filtre, options [{ valeur, libelle }]]].
   */
  function filtresActifs(etat, initial, definitions) {
    return definitions
      .filter(([cle]) => etat[cle] !== initial[cle])
      .map(([cle, filtre, options]) => {
        const option = (options || []).find((o) => o.valeur === etat[cle]);
        return { filtre, option: option ? String(option.libelle) : String(etat[cle]) };
      });
  }

  /** Choix fermés [[valeur, libellé]] sous la forme des options de liste. */
  function optionsDeChoix(choix) {
    return choix.map(([valeur, libelle]) => ({ valeur, libelle }));
  }

  /** Nom de la feuille : le titre sans `\ / ? * [ ] :`, tronqué à 31 caractères. */
  function nomFeuille(titre) {
    const nom = String(titre)
      .replace(/[\\/?*[\]:]/g, '')
      .slice(0, LONGUEUR_FEUILLE_MAX)
      .replace(/^'+|'+$/g, '');
    return nom || 'Feuille1';
  }

  /**
   * Valeur de cellule d'une valeur affichée : une colonne numérique donne un nombre (« 1 234,5 » → 1234.5,
   * « 25 % » → 25, « +12,0 » → 12) ou une cellule vide (« – ») ; tout autre texte reste du texte (« — »).
   */
  function versCellule(valeur, numerique) {
    if (valeur === null || valeur === undefined) return null;
    if (typeof valeur === 'number') return Number.isFinite(valeur) ? valeur : null;
    const texte = String(valeur);
    if (texte === '') return null;
    if (!numerique) return texte;
    if (texte.trim() === TIRET_DEMI) return null;
    const m = /^([+\-−]?)(\d{1,3}(?:\s\d{3})+|\d+)(?:,(\d+))?\s?%?$/.exec(texte.trim());
    if (!m) return texte;
    const nombre = Number(`${m[2].replace(/\s/g, '')}.${m[3] || '0'}`);
    return m[1] === '' || m[1] === '+' ? nombre : -nombre;
  }

  /** Tableau à un niveau : `colonnes` = [[en-tête, numérique]] ; `lignes` = [valeurs affichées] ou { message }. */
  function tableauSimple(colonnes, lignes) {
    return {
      entetes: colonnes.map((c) => c[0]),
      lignes: lignes.map((l) => (Array.isArray(l) ? colonnes.map((c, i) => versCellule(l[i], c[1])) : [l.message, ...colonnes.slice(1).map(() => null)])),
    };
  }

  /**
   * Tableau à plat de plusieurs niveaux (section 3) : « Niveau », « Ligne parente », puis une bande de colonnes
   * par niveau, vide sur les lignes des autres niveaux. `niveaux` = [{ nom, colonnes: [[en-tête, numérique]] }] ;
   * `lignes` = { niveau: rang, parente, valeurs } ou { message }.
   */
  function tableauAPlat(niveaux, lignes) {
    const debuts = [];
    let largeur = 2;
    for (const niveau of niveaux) {
      debuts.push(largeur);
      largeur += niveau.colonnes.length;
    }
    return {
      entetes: ['Niveau', 'Ligne parente', ...niveaux.flatMap((n) => n.colonnes.map((c) => c[0]))],
      lignes: lignes.map((l) => {
        const rangee = new Array(largeur).fill(null);
        if (l.message !== undefined) {
          rangee[0] = l.message;
          return rangee;
        }
        const niveau = niveaux[l.niveau];
        rangee[0] = niveau.nom;
        rangee[1] = l.parente === null || l.parente === undefined || l.parente === '' ? null : String(l.parente);
        niveau.colonnes.forEach((c, i) => {
          rangee[debuts[l.niveau] + i] = versCellule(l.valeurs[i], c[1]);
        });
        return rangee;
      }),
    };
  }

  const colonnesMois = (mois) => mois.map((m) => [libelleMois(m), true]);
  const valeursMois = (mois, ligne) => mois.map((m) => ligne.mois[m]);
  const JH = (valeur) => formaterJH(valeur);
  const message = (texte) => ({ message: texte });

  /** Détail par regroupement (Parent) de la Vue Département, niveau visible. */
  function exportDepartement(modele, publique) {
    const mois = modele.tableau.mois;
    const niveaux = [
      { nom: 'Regroupement', colonnes: [['Regroupement', false], ['Nature', false], ['Projets distincts', true], ['JH interne', true], ['JH AT', true], ['Total JH', true], ['Part', true], ...colonnesMois(mois)] },
      { nom: 'Activité', colonnes: [['Activité', false], ['Nature', false], ['Objet de coût', false], ['Effectif', true], ['JH interne', true], ['JH AT', true], ['Total JH', true], ['Part', true], ...colonnesMois(mois)] },
    ];
    if (!publique) niveaux.push({ nom: 'Collaborateur', colonnes: [['Collaborateur', false], ['Pôle OGUR', false], ['Part', true], ['JH interne', true], ['JH AT', true], ['Total JH', true], ...colonnesMois(mois)] });
    const lignes = [];
    if (modele.tableau.alerte) lignes.push(message(modele.tableau.alerte));
    if (modele.tableau.message) lignes.push(message(modele.tableau.message));
    for (const l1 of modele.tableau.lignes) {
      lignes.push({ niveau: 0, parente: null, valeurs: [l1.libelle, l1.nature, formaterEntier(l1.projets), JH(l1.jh_interne), JH(l1.jh_at), JH(l1.total), l1.part, ...valeursMois(mois, l1)] });
      if (!l1.activites) continue;
      if (l1.alerte) lignes.push(message(l1.alerte));
      for (const l2 of l1.activites) {
        lignes.push({ niveau: 1, parente: l1.libelle, valeurs: [l2.activite, l2.nature, l2.objet_cout, l2.effectif, JH(l2.jh_interne), JH(l2.jh_at), JH(l2.total), l2.part, ...valeursMois(mois, l2)] });
        if (!l2.collaborateurs || publique) continue;
        if (l2.alerte) lignes.push(message(l2.alerte));
        for (const l3 of l2.collaborateurs) {
          lignes.push({ niveau: 2, parente: l2.activite, valeurs: [l3.nom, l3.pole, l3.part, JH(l3.jh_interne), JH(l3.jh_at), JH(l3.total), ...valeursMois(mois, l3)] });
        }
      }
    }
    return tableauAPlat(niveaux, lignes);
  }

  /** Détail par CDV de la Vue CDV, niveau visible ; un en-tête de bloc est une ligne « Bloc ». */
  function exportCdv(modele, publique) {
    const mois = modele.tableau.mois;
    const niveaux = [
      { nom: 'Bloc', colonnes: [['Regroupement', false], ['Nature', false], ['Total JH', true], [modele.tableau.libelle_nombre || 'Activités', true]] },
      { nom: 'Activité', colonnes: [['Code', false], ['Activité', false], ['Nature', false], ['Objet de coût', false], ['Collaborateurs', true], ['JH interne', true], ['JH AT', true], ['Total JH', true], ...colonnesMois(mois)] },
    ];
    if (!publique) niveaux.push({ nom: 'Collaborateur', colonnes: [['Collaborateur', false], ['Pôle OGUR', false], ['JH interne', true], ['JH AT', true], ['Total JH', true], ...colonnesMois(mois)] });
    const lignes = [];
    if (modele.tableau.alerte) lignes.push(message(modele.tableau.alerte));
    if (modele.tableau.message) lignes.push(message(modele.tableau.message));
    for (const bloc of modele.tableau.blocs) {
      lignes.push({ niveau: 0, parente: null, valeurs: [bloc.cle, bloc.badge, JH(bloc.total), formaterEntier(bloc.nombre || 0)] });
      if (!bloc.activites) continue;
      if (bloc.alerte) lignes.push(message(bloc.alerte));
      for (const a of bloc.activites) {
        lignes.push({ niveau: 1, parente: bloc.cle, valeurs: [a.code, a.activite, a.nature, a.objet_cout, a.effectif, JH(a.jh_interne), JH(a.jh_at), JH(a.total), ...valeursMois(mois, a)] });
        if (!a.collaborateurs || publique) continue;
        if (a.alerte) lignes.push(message(a.alerte));
        for (const c of a.collaborateurs) {
          lignes.push({ niveau: 2, parente: a.activite, valeurs: [c.nom, c.pole, JH(c.jh_interne), JH(c.jh_at), JH(c.total), ...valeursMois(mois, c)] });
        }
      }
    }
    return tableauAPlat(niveaux, lignes);
  }

  /** Détails des projets de la Vue Projet, niveau visible (blocs dépliés ou trouvés par la recherche). */
  function exportProjet(modele, publique) {
    const mois = modele.tableau.mois;
    const niveaux = [
      { nom: 'Bloc', colonnes: [['Regroupement', false], ['Projets', true], ['Collaborateurs', true], ['JH interne', true], ['JH AT', true], ['Total JH', true]] },
      {
        nom: 'Projet',
        colonnes: [['Code', false], ['Projet', false], ['Objet de coût', false], ['Collaborateurs', true], ['Statut', false], ['JH interne', true], ['JH AT', true], ['Total JH', true], ['Dernière saisie', false]],
      },
    ];
    if (!publique) niveaux.push({ nom: 'Collaborateur', colonnes: [['Collaborateur', false], ['Pôle OGUR', false], ['JH interne', true], ['JH AT', true], ['Total JH', true], ...colonnesMois(mois)] });
    const lignes = [];
    if (modele.tableau.alerte) lignes.push(message(modele.tableau.alerte));
    if (modele.tableau.message) lignes.push(message(modele.tableau.message));
    for (const bloc of modele.tableau.blocs) {
      lignes.push({ niveau: 0, parente: null, valeurs: [bloc.libelle, formaterEntier(bloc.nombre || 0), bloc.effectif, JH(bloc.jh_interne), JH(bloc.jh_at), JH(bloc.total)] });
      for (const p of bloc.projets || []) {
        const statut = [...p.classifications, ...(p.badge_alerte ? [p.badge_alerte] : [])].join(', ');
        lignes.push({ niveau: 1, parente: bloc.libelle, valeurs: [p.code, p.projet, p.objet_cout, p.effectif, statut, JH(p.jh_interne), JH(p.jh_at), JH(p.total), p.derniere_saisie] });
        if (!p.collaborateurs || publique) continue;
        if (p.alerte) lignes.push(message(p.alerte));
        if (!p.collaborateurs.length) lignes.push(message(MESSAGE_AUCUN_COLLABORATEUR));
        for (const c of p.collaborateurs) {
          lignes.push({ niveau: 2, parente: p.code || p.projet, valeurs: [c.nom, c.pole, JH(c.jh_interne), JH(c.jh_at), JH(c.total), ...valeursMois(mois, c)] });
        }
      }
    }
    return tableauAPlat(niveaux, lignes);
  }

  /** Panneau d'une tuile cliquable de la Vue Projet (section 4) : liste complète, premier niveau. */
  function exportPanneauProjet(nom, panneau, publique) {
    const vide = (colonnes) => tableauSimple(colonnes, [message(MESSAGE_AUCUNE_LIGNE)]);
    if (nom === 'nouveautes') {
      const colonnes = [['Code', false], ['Projet', false], ['Rattachement', false], ['Objet de coût', false], ['JH du mois', true]];
      if (panneau.message) return vide(colonnes);
      return tableauSimple(colonnes, panneau.groupes.flatMap((g) => g.lignes.map((l) => [l.code, l.projet, l.rattachement, l.objet_cout, JH(l.jh)])));
    }
    if (nom === 'etudes') {
      const colonnesEtude = [['Libellé', false], ['Rattachement', false], ['JH', true], ['Objet de coût', false]];
      const valeurs = (l) => [l.libelle, l.rattachement, JH(l.jh), l.objet_cout];
      if (publique) return panneau.message ? vide(colonnesEtude) : tableauSimple(colonnesEtude, panneau.lignes.map(valeurs));
      const niveaux = [
        { nom: 'Étude', colonnes: colonnesEtude },
        { nom: 'Collaborateur', colonnes: [['Collaborateur', false], ['Pôle OGUR', false], ['Total JH', true], ...colonnesMois(panneau.mois || [])] },
      ];
      if (panneau.message) return tableauAPlat(niveaux, [message(MESSAGE_AUCUNE_LIGNE)]);
      const lignes = [];
      for (const l of panneau.lignes) {
        lignes.push({ niveau: 0, parente: null, valeurs: valeurs(l) });
        if (l.alerte) lignes.push(message(l.alerte));
        if (!l.collaborateurs) continue;
        if (!l.collaborateurs.length) lignes.push(message(MESSAGE_AUCUN_COLLABORATEUR));
        for (const c of l.collaborateurs) lignes.push({ niveau: 1, parente: l.libelle, valeurs: [c.nom, c.pole, JH(c.total), ...valeursMois(panneau.mois || [], c)] });
      }
      return tableauAPlat(niveaux, lignes);
    }
    if (nom === 'inactifs') {
      const colonnes = [['Projet', false], ['Code', false], ['Objet de coût', false], ['Rattachement', false], ['Dernière saisie', false]];
      return panneau.message ? vide(colonnes) : tableauSimple(colonnes, panneau.lignes.map((l) => [l.projet, l.code, l.objet_cout, l.rattachement, l.derniere_saisie]));
    }
    const colonnes = [['Code', false], ['Libellé', false], ['Objet de coût', false], ['Rattachement', false]];
    return panneau.message ? vide(colonnes) : tableauSimple(colonnes, panneau.lignes.map((l) => [l.code, l.libelle, l.objet_cout, l.rattachement]));
  }

  /** Détail par objet de coût de la Vue OBC : 14 colonnes, postes puis section « Projets hors socle ». */
  function exportObc(modele) {
    const colonnes = ENTETES_OBC.map((e, i) => [e, i > 0]);
    const lignes = [];
    if (modele.tableau.alerte) lignes.push(message(modele.tableau.alerte));
    for (const l of modele.tableau.lignes) lignes.push(l.cellules);
    if (modele.tableau.hors_socle) {
      lignes.push(message('Projets hors socle'));
      lignes.push(modele.tableau.hors_socle.cellules);
    }
    return tableauSimple(colonnes, lignes);
  }

  /** Détail par regroupement (Parent) de la Vue Collaborateur : blocs, activités des blocs dépliés. */
  function exportCollaborateur(modele) {
    const mois = modele.tableau.mois;
    const niveaux = [
      { nom: 'Bloc', colonnes: [['Regroupement', false], ['Total JH', true], ['JH interne', true], ['JH AT', true]] },
      { nom: 'Activité', colonnes: [['Activité', false], ['Objet de coût', false], ['JH interne', true], ['JH AT', true], ['Total JH', true], ...colonnesMois(mois)] },
    ];
    const lignes = [];
    if (modele.tableau.alerte) lignes.push(message(modele.tableau.alerte));
    if (modele.tableau.message) lignes.push(message(modele.tableau.message));
    for (const bloc of modele.tableau.blocs) {
      lignes.push({ niveau: 0, parente: null, valeurs: [bloc.libelle, JH(bloc.total), JH(bloc.jh_interne), JH(bloc.jh_at)] });
      if (!bloc.activites) continue;
      if (bloc.alerte) lignes.push(message(bloc.alerte));
      for (const a of bloc.activites) lignes.push({ niveau: 1, parente: bloc.libelle, valeurs: [a.activite, a.objet_cout, JH(a.jh_interne), JH(a.jh_at), JH(a.total), ...valeursMois(mois, a)] });
    }
    return tableauAPlat(niveaux, lignes);
  }

  /** Panneau d'une tuile de catégorie de la Vue Collaborateur : à plat, « Rattachement » en tête pour Projets. */
  function exportPanneauCategorie(panneau) {
    const mois = panneau.mois || [];
    if (panneau.projets) {
      const colonnes = [['Rattachement', false], ['Code', false], ['Projet', false], ['Total JH', true], ...colonnesMois(mois)];
      if (panneau.message) return tableauSimple(colonnes, [message(MESSAGE_AUCUNE_LIGNE)]);
      return tableauSimple(colonnes, panneau.groupes.flatMap((g) => g.lignes.map((l) => [g.libelle, l.code, l.projet, JH(l.total), ...valeursMois(mois, l)])));
    }
    const colonnes = [['Activité', false], ['Regroupement', false], ['Total JH', true], ...colonnesMois(mois)];
    if (panneau.message) return tableauSimple(colonnes, [message(MESSAGE_AUCUNE_LIGNE)]);
    return tableauSimple(colonnes, panneau.lignes.map((l) => [l.activite, l.regroupement, JH(l.total), ...valeursMois(mois, l)]));
  }

  /** Détail par prestataire de la Vue Prestataire : un niveau, nom sans la flèche de navigation. */
  function exportPrestataire(modele) {
    const colonnes = [['Prestataire', false], ['Pôle OGUR', false], ['CDV / rattachement principal', false], ['Nombre de projets', true], ['JH', true]];
    const d = modele.detail;
    const lignes = [];
    if (d.alerte) lignes.push(message(d.alerte));
    if (d.message) lignes.push(message(d.message));
    for (const l of d.lignes) lignes.push([l.nom, l.pole, l.rattachement, formaterEntier(l.projets), JH(l.total)]);
    return tableauSimple(colonnes, lignes);
  }

  // Classeur .xlsx minimal (section 6) : cinq parties, sans docProps ni feuille de styles.

  /** Texte échappé pour XML 1.0, privé des caractères de contrôle interdits. */
  function texteXml(texte) {
    return String(texte)
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u{FFFE}\u{FFFF}]/gu, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function lettresColonne(rang) {
    let n = rang + 1;
    let lettres = '';
    while (n > 0) {
      const reste = (n - 1) % 26;
      lettres = String.fromCharCode(65 + reste) + lettres;
      n = Math.floor((n - 1) / 26);
    }
    return lettres;
  }

  /** Feuille SpreadsheetML : nombres en <v>, textes en inlineStr, jamais d'élément <f> (M-22). */
  function feuilleXml(lignes) {
    const rangees = lignes.map((ligne, i) => {
      const r = i + 1;
      const cellules = ligne
        .map((valeur, j) => {
          const ref = `${lettresColonne(j)}${r}`;
          if (typeof valeur === 'number' && Number.isFinite(valeur)) return `<c r="${ref}"><v>${String(valeur)}</v></c>`;
          if (valeur === null || valeur === undefined || valeur === '') return '';
          return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${texteXml(valeur)}</t></is></c>`;
        })
        .join('');
      return `<row r="${r}">${cellules}</row>`;
    });
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rangees.join('')}</sheetData></worksheet>`;
  }

  const ENTETE_XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const RELATIONS = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const TYPES_RELATIONS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

  /** Parties du classeur : [nom, texte XML], dans l'ordre de l'archive. */
  function partiesClasseur(nom, lignes) {
    return [
      [
        '[Content_Types].xml',
        `${ENTETE_XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
      ],
      ['_rels/.rels', `${ENTETE_XML}<Relationships xmlns="${RELATIONS}"><Relationship Id="rId1" Type="${TYPES_RELATIONS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      [
        'xl/workbook.xml',
        `${ENTETE_XML}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${TYPES_RELATIONS}"><sheets><sheet name="${texteXml(nomFeuille(nom))}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
      ],
      ['xl/_rels/workbook.xml.rels', `${ENTETE_XML}<Relationships xmlns="${RELATIONS}"><Relationship Id="rId1" Type="${TYPES_RELATIONS}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`],
      ['xl/worksheets/sheet1.xml', feuilleXml(lignes)],
    ];
  }

  let tableCrc = null;
  function crc32(octets) {
    if (!tableCrc) {
      tableCrc = new Uint32Array(256);
      for (let n = 0; n < 256; n += 1) {
        let c = n;
        for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        tableCrc[n] = c >>> 0;
      }
    }
    let crc = 0xffffffff;
    for (let i = 0; i < octets.length; i += 1) crc = tableCrc[(crc ^ octets[i]) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  }

  /** Archive zip sans compression (STORE), noms et contenus en UTF-8, CRC32 exact pour chaque partie. */
  function archiveZip(parties) {
    const encodeur = new TextEncoder();
    const DRAPEAU_UTF8 = 0x0800;
    const DATE_DOS = 0x0021; // 1er janvier 1980 : aucune date réelle dans le fichier.
    const morceaux = [];
    const central = [];
    let decalage = 0;
    for (const [nom, texte] of parties) {
      const n = encodeur.encode(nom);
      const d = encodeur.encode(texte);
      const crc = crc32(d);
      const local = new DataView(new ArrayBuffer(30));
      local.setUint32(0, 0x04034b50, true);
      local.setUint16(4, 20, true);
      local.setUint16(6, DRAPEAU_UTF8, true);
      local.setUint16(8, 0, true);
      local.setUint16(10, 0, true);
      local.setUint16(12, DATE_DOS, true);
      local.setUint32(14, crc, true);
      local.setUint32(18, d.length, true);
      local.setUint32(22, d.length, true);
      local.setUint16(26, n.length, true);
      local.setUint16(28, 0, true);
      morceaux.push(new Uint8Array(local.buffer), n, d);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true);
      c.setUint16(4, 20, true);
      c.setUint16(6, 20, true);
      c.setUint16(8, DRAPEAU_UTF8, true);
      c.setUint16(10, 0, true);
      c.setUint16(12, 0, true);
      c.setUint16(14, DATE_DOS, true);
      c.setUint32(16, crc, true);
      c.setUint32(20, d.length, true);
      c.setUint32(24, d.length, true);
      c.setUint16(28, n.length, true);
      c.setUint32(42, decalage, true);
      central.push(new Uint8Array(c.buffer), n);
      decalage += 30 + n.length + d.length;
    }
    const tailleCentral = central.reduce((s, m) => s + m.length, 0);
    const fin = new DataView(new ArrayBuffer(22));
    fin.setUint32(0, 0x06054b50, true);
    fin.setUint16(8, parties.length, true);
    fin.setUint16(10, parties.length, true);
    fin.setUint32(12, tailleCentral, true);
    fin.setUint32(16, decalage, true);
    const tout = [...morceaux, ...central, new Uint8Array(fin.buffer)];
    const octets = new Uint8Array(tout.reduce((s, m) => s + m.length, 0));
    let p = 0;
    for (const m of tout) {
      octets.set(m, p);
      p += m.length;
    }
    return octets;
  }

  /**
   * Octets du classeur d'un tableau exporté : mention nominative (version nominative), ligne de contexte,
   * en-têtes de colonnes, puis lignes (SPEC-0010 section 6).
   */
  function ecrireClasseur(titre, contexte, nominatif, tableau) {
    const lignes = [...(nominatif ? [[MENTION_NOMINATIVE]] : []), [contexte], tableau.entetes, ...tableau.lignes];
    return archiveZip(partiesClasseur(titre, lignes));
  }

  // --- Couche DOM --------------------------------------------------------------------------------

  /** Élément avec attributs (posés un à un) et enfants (nœuds, ou textes posés comme texte). */
  function creer(document, balise, attributs, ...enfants) {
    const element = document.createElement(balise);
    for (const [nom, valeur] of Object.entries(attributs || {})) {
      if (valeur === false || valeur === null || valeur === undefined) continue;
      element.setAttribute(nom, valeur === true ? '' : String(valeur));
    }
    for (const enfant of enfants) {
      if (enfant === null || enfant === undefined) continue;
      element.appendChild(typeof enfant === 'string' ? document.createTextNode(enfant) : enfant);
    }
    return element;
  }

  function lignesDe(conteneur, niveau) {
    return conteneur.querySelectorAll(`tr[data-niveau="${niveau}"]`);
  }

  function trouverLigne(conteneur, niveau, cle) {
    return lignesDe(conteneur, niveau).find((tr) => tr.getAttribute('data-cle') === cle) || null;
  }

  function remplirEntete(document, donnees) {
    const sousTitre = document.getElementById('sous-titre');
    if (sousTitre) {
      const periode = donnees.meta.periode || {};
      const texte = periode.premier
        ? `Données de ${libelleMois(periode.premier)} à ${libelleMois(periode.dernier)}`
        : 'Période : aucune donnée';
      sousTitre.textContent = `${texte} · Générée le ${donnees.meta.date_generation || ''}`;
    }
    afficherMoisNonPublies(document, donnees, sousTitre);
    afficherTitulaire(document, donnees);
  }

  /**
   * Page individuelle : bandeau « PERSONNEL — destiné à <nom> » dans l'en-tête, visible sur les trois vues
   * (ECR-008, M-35). Le nom est posé comme texte (nœud texte), jamais dans un attribut ni comme balisage.
   */
  function afficherTitulaire(document, donnees) {
    const entete = document.querySelector('header');
    if (donnees.version !== VERSION_INDIVIDUELLE || !entete) return;
    entete.appendChild(creer(document, 'p', { class: 'bandeau-version bandeau-personnel', role: 'note', 'data-bandeau-titulaire': true }, `PERSONNEL — destiné à ${donnees.meta.titulaire}`));
  }

  /**
   * Versions publique et individuelle : « Mois non publiés : … » dans l'en-tête, si la liste n'est pas vide
   * (ECR-001, ECR-008, ADR-0006).
   */
  function afficherMoisNonPublies(document, donnees, sousTitre) {
    const avecMention = donnees.version === 'public' || donnees.version === VERSION_INDIVIDUELLE;
    const mois = avecMention && Array.isArray(donnees.meta.mois_non_publies) ? donnees.meta.mois_non_publies : [];
    const entete = document.querySelector('header');
    if (!mois.length || !entete) return;
    const libelles = [...mois].map(String).sort().map(libelleMois);
    const mention = creer(document, 'p', { class: 'sous-titre mois-non-publies', 'data-mois-non-publies': true }, `Mois non publiés : ${libelles.join(', ')}`);
    if (sousTitre && entete.contains(sousTitre)) sousTitre.after(mention);
    else entete.appendChild(mention);
  }

  const LIBELLES_SOURCES = [
    ['charges', 'Charges'],
    ['planif', 'Planification'],
    ['budget_obc', 'Budget OBC'],
    ['bascules', 'Table des bascules de pôle'],
  ];

  function remplirPied(document, donnees) {
    const pied = document.getElementById('pied');
    if (!pied) return;
    const nominatif = donnees.version === 'nominatif';
    const sources = donnees.meta.sources || {};
    const entetes = ['Source', ...(nominatif ? ['Fichier'] : []), 'Modifié le', 'Empreinte SHA-256'];
    const corps = creer(document, 'tbody', {});
    for (const [cle, libelle] of LIBELLES_SOURCES) {
      const source = sources[cle];
      if (!source) continue;
      corps.appendChild(
        creer(
          document,
          'tr',
          {},
          creer(document, 'th', { scope: 'row' }, libelle),
          nominatif ? creer(document, 'td', {}, String(source.fichier || '')) : null,
          creer(document, 'td', {}, String(source.date_modification || '')),
          creer(document, 'td', {}, creer(document, 'code', {}, String(source.sha256 || ''))),
        ),
      );
    }
    pied.replaceChildren(
      creer(document, 'h2', {}, 'Traçabilité'),
      creer(
        document,
        'p',
        {},
        `Générée le ${donnees.meta.date_generation || ''}. Sources retenues par la génération : la page peut être confrontée à une régénération sur les mêmes sources.`,
      ),
      creer(document, 'table', { class: 'tableau-sources' }, creer(document, 'thead', {}, creer(document, 'tr', {}, ...entetes.map((e) => creer(document, 'th', { scope: 'col' }, e)))), corps),
    );
  }

  function afficherIllisible(document, application) {
    const sousTitre = document.getElementById('sous-titre');
    if (sousTitre) sousTitre.textContent = 'Données illisibles';
    application.replaceChildren(creer(document, 'p', { class: 'message-etat', role: 'alert' }, MESSAGE_ILLISIBLE));
  }

  /**
   * Couleurs des graphiques posées sur le fond de la page (graduations, légendes, total des piles, grilles) :
   * celles du thème courant, lues dans les styles calculés, car le canvas ne lit pas les variables CSS. Les
   * valeurs par défaut de Chart.js sont prévues pour un fond clair (texte et grilles sombres).
   */
  function optionsGraphiques(Chart, document) {
    const vue = document.defaultView;
    if (vue && typeof vue.getComputedStyle === 'function' && document.body && Chart.defaults) {
      const style = vue.getComputedStyle(document.body);
      Chart.defaults.color = style.color;
      const bordure = typeof style.getPropertyValue === 'function' ? style.getPropertyValue('--neutre-bordure').trim() : '';
      if (bordure) Chart.defaults.borderColor = bordure;
      if (style.fontFamily && Chart.defaults.font) Chart.defaults.font.family = style.fontFamily;
    }
  }

  /** Relit le thème quand le réglage clair / sombre du système change pendant que la page est ouverte. */
  function suivreTheme(Chart, document, redessiner) {
    const vue = document.defaultView;
    if (!vue || typeof vue.matchMedia !== 'function') return;
    const requete = vue.matchMedia('(prefers-color-scheme: dark)');
    if (!requete || typeof requete.addEventListener !== 'function') return;
    requete.addEventListener('change', () => {
      optionsGraphiques(Chart, document);
      redessiner();
    });
  }

  // --- Briques DOM communes aux vues (Vue Département, Vue CDV) ----------------------------------

  function creerListe(document, id, nom, options) {
    const liste = creer(document, 'select', { id, 'data-filtre': nom });
    for (const o of options) liste.appendChild(creer(document, 'option', { value: o.valeur === null ? '' : o.valeur }, o.libelle));
    liste.value = '';
    return liste;
  }

  function filtreListe(document, liste, libelle) {
    return creer(document, 'div', { class: 'filtre' }, creer(document, 'label', { for: liste.getAttribute('id') }, libelle), liste);
  }

  function valeurListe(liste) {
    return liste.value === '' ? null : liste.value;
  }

  /** Boutons d'un choix fermé, portant `data-<attribut>` ; le bouton actif a aria-pressed="true". */
  function creerBoutons(document, attribut, choix, actif) {
    return choix.map(([valeur, libelle]) =>
      creer(document, 'button', { type: 'button', class: 'bouton-perimetre', [`data-${attribut}`]: valeur, 'aria-pressed': valeur === actif ? 'true' : 'false' }, libelle),
    );
  }

  function filtreBoutons(document, libelle, boutons) {
    return creer(document, 'div', { class: 'filtre', role: 'group', 'aria-label': libelle }, creer(document, 'span', { class: 'filtre-libelle' }, libelle), creer(document, 'div', { class: 'boutons' }, ...boutons));
  }

  function marquerBoutons(boutons, attribut, valeur) {
    for (const bouton of boutons) bouton.setAttribute('aria-pressed', bouton.getAttribute(`data-${attribut}`) === valeur ? 'true' : 'false');
  }

  /** Tuiles : `definitions` = [[clé, libellé]] ; rend l'élément, les valeurs et les libellés par clé. */
  function creerTuiles(document, definitions) {
    const valeurs = {};
    const libelles = {};
    const element = creer(document, 'div', { class: 'tuiles' });
    for (const [cle, libelle] of definitions) {
      libelles[cle] = creer(document, 'span', { class: 'tuile-libelle', 'data-libelle': true }, libelle);
      valeurs[cle] = creer(document, 'span', { class: 'tuile-valeur', 'data-valeur': true });
      element.appendChild(creer(document, 'div', { class: 'tuile', 'data-tuile': cle }, libelles[cle], valeurs[cle]));
    }
    return { element, valeurs, libelles };
  }

  /**
   * Carte de graphique : titre et boutons d'export dans l'en-tête (SPEC-0010 section 1), puis le canvas.
   * `boutons` : groupe des boutons d'export, à masquer quand le graphique n'est pas affiché.
   */
  function creerCarte(document, titre, nom, classe, exporteur) {
    const canvas = creer(document, 'canvas', { 'data-graphique': nom, role: 'img', 'aria-label': titre });
    const entete = creer(document, 'h3', {}, titre);
    const tete = creer(document, 'div', { class: 'entete-export', 'data-entete-export': true }, entete);
    const element = creer(document, 'div', { class: `carte ${classe}`, 'data-exportable': nom }, tete, creer(document, 'div', { class: 'graphique-cadre' }, canvas));
    const boutons = exporteur ? exporteur.graphique(element, tete, canvas, () => entete.textContent) : null;
    return { element, canvas, titre: entete, boutons };
  }

  /** Cellules des tableaux à niveaux : texte posé comme texte, en-têtes triables (SPEC-0004 section 6). */
  function outilsTableau(document) {
    function cellule(balise, texte, attributs) {
      return creer(document, balise, attributs || {}, texte);
    }
    function ligneMessage(texte, classe, largeur) {
      return creer(document, 'tr', { class: classe }, cellule('td', texte, { colspan: String(largeur), role: classe === 'alerte' ? 'alert' : null }));
    }
    function chevron(deplie) {
      return creer(document, 'span', { class: 'chevron', 'aria-hidden': 'true', 'data-chevron': true }, deplie ? '▾' : '▸');
    }
    function enteteTriable(etat, niveau, colonne, libelle, attributs) {
      const tri = triDe(etat, niveau);
      const actif = tri.colonne === colonne;
      const { classe, ...autres } = attributs || {};
      return cellule('th', libelle, {
        scope: 'col',
        class: classe ? `triable ${classe}` : 'triable',
        tabindex: '0',
        'data-colonne': colonne,
        'data-tri': colonne,
        'aria-sort': actif ? (tri.sens === 'asc' ? 'ascending' : 'descending') : 'none',
        ...autres,
      });
    }
    return { cellule, ligneMessage, chevron, enteteTriable };
  }

  // Tri et dépliage : nouveaux états, sans effet de bord (SPEC-0004 section 6, SPEC-0005 section 7).
  const COLONNES_TEXTE = ['code', 'activite', 'nature', 'objet_cout', 'nom', 'pole'];

  /** Clic sur un en-tête : tri par la colonne, ordre inversé si elle était déjà la colonne de tri. */
  function etatTrie(etat, niveau, colonne) {
    const actuel = triDe(etat, niveau);
    const sens = actuel.colonne === colonne ? (actuel.sens === 'asc' ? 'desc' : 'asc') : COLONNES_TEXTE.includes(colonne) ? 'asc' : 'desc';
    return { ...etat, tri: { ...etat.tri, [niveau]: { colonne, sens } } };
  }

  /** Déplie `chemin`, ou le replie avec tout ce qu'il contient. */
  function etatBascule(etat, chemin) {
    const deplies = estDeplie(etat, chemin)
      ? etat.deplies.filter((d) => !(d.length >= chemin.length && chemin.every((x, i) => d[i] === x)))
      : [...etat.deplies, chemin];
    return { ...etat, deplies };
  }

  /** Déplie `chemin` s'il ne l'est pas ; ne replie jamais (clic sur une barre ou une part). */
  function etatDeplie(etat, chemin) {
    return estDeplie(etat, chemin) ? etat : { ...etat, deplies: [...etat.deplies, chemin] };
  }

  /** Surlignage d'une ligne de niveau 1, retiré après 2,6 s ou au clic suivant. */
  function creerSurlignage(horloge, trouver) {
    let cle = null;
    let minuterie = null;
    function effacer() {
      if (minuterie !== null) horloge.clearTimeout(minuterie);
      minuterie = null;
      if (cle !== null) {
        const element = trouver(cle);
        if (element) element.classList.remove('surligne');
      }
      cle = null;
    }
    function poser(nouvelle) {
      effacer();
      cle = nouvelle;
      minuterie = horloge.setTimeout(effacer, DUREE_SURLIGNAGE_MS);
    }
    return { effacer, poser, estSurligne: (c) => cle !== null && cle === c };
  }

  /** Message temporaire (ligne ou CDV non visible), retiré après 2,6 s ou au clic suivant. */
  function creerMessageTemporaire(horloge, element) {
    let minuterie = null;
    function effacer() {
      if (minuterie !== null) horloge.clearTimeout(minuterie);
      minuterie = null;
      element.textContent = '';
      element.hidden = true;
    }
    function afficher(texte) {
      effacer();
      element.textContent = texte;
      element.hidden = false;
      minuterie = horloge.setTimeout(effacer, DUREE_SURLIGNAGE_MS);
    }
    return { effacer, afficher };
  }

  /** Clic et touches Entrée / Espace sur un tableau, délégués à `activer(cible)`. */
  function brancherActivation(tableau, activer) {
    tableau.addEventListener('click', (evenement) => {
      if (evenement.target && typeof evenement.target.closest === 'function') activer(evenement.target);
    });
    tableau.addEventListener('keydown', (evenement) => {
      if (evenement.key !== 'Enter' && evenement.key !== ' ') return;
      if (!evenement.target || typeof evenement.target.closest !== 'function') return;
      evenement.preventDefault();
      activer(evenement.target);
    });
  }

  // --- Exports : couche DOM (SPEC-0010 sections 1, 2, 5 et 7) --------------------------------------
  // Les API du navigateur (Blob, URL, presse-papiers, ClipboardItem, reportError) sont lues sur
  // document.defaultView ; la date du jour sur l'horloge injectée. La page écrit dans le presse-papiers
  // sans jamais le lire (M-31).

  /** Copie d'une configuration : objets simples et tableaux copiés, fonctions et autres objets partagés. */
  function copieProfonde(valeur) {
    if (Array.isArray(valeur)) return valeur.map(copieProfonde);
    if (valeur && typeof valeur === 'object') {
      const prototype = Object.getPrototypeOf(valeur);
      if (prototype !== Object.prototype && prototype !== null) return valeur;
      const copie = {};
      for (const [cle, v] of Object.entries(valeur)) copie[cle] = copieProfonde(v);
      return copie;
    }
    return valeur;
  }

  function avecMargeHaute(marge, ajout) {
    if (typeof marge === 'number') return { top: marge + ajout, right: marge, bottom: marge, left: marge };
    const objet = marge && typeof marge === 'object' ? marge : {};
    return { ...objet, top: (Number(objet.top) || 0) + ajout };
  }

  /**
   * Configuration du graphique de l'image : celle du graphique affiché, aux couleurs de texte et de grille du
   * thème clair, sans animation ni interaction, à l'échelle 2, sur fond blanc ; en version nominative, la
   * mention nominative (MENTION_NOMINATIVE) est dessinée en haut à droite (M-18), dans une marge réservée.
   */
  function configurationImage(Chart, graphique, nominatif) {
    const source = graphique.config || {};
    const type = source.type || graphique.type;
    const options = copieProfonde(source.options || {});
    options.responsive = false;
    options.maintainAspectRatio = false;
    options.animation = false;
    options.devicePixelRatio = 2;
    options.events = [];
    delete options.onClick;
    options.color = TEXTE_THEME_CLAIR;
    options.borderColor = GRILLE_THEME_CLAIR;
    if (type !== 'pie' && type !== 'doughnut') {
      options.scales = options.scales || {};
      for (const axe of ['x', 'y']) if (!options.scales[axe]) options.scales[axe] = {};
      for (const echelle of Object.values(options.scales)) {
        if (!echelle || typeof echelle !== 'object') continue;
        echelle.ticks = { ...(echelle.ticks || {}), color: TEXTE_THEME_CLAIR };
        echelle.grid = { ...(echelle.grid || {}), color: GRILLE_THEME_CLAIR };
        echelle.border = { ...(echelle.border || {}), color: GRILLE_THEME_CLAIR };
        echelle.title = { ...(echelle.title || {}), color: TEXTE_THEME_CLAIR };
      }
    }
    options.plugins = options.plugins || {};
    const legende = (options.plugins.legend = options.plugins.legend || {});
    legende.labels = { ...(legende.labels || {}), color: TEXTE_THEME_CLAIR };
    const generer = legende.labels.generateLabels;
    // Piège Chart.js : une entrée de légende sans fontColor est dessinée en noir ; ici, texte du thème clair.
    if (typeof generer === 'function') legende.labels.generateLabels = (chart) => (generer(chart) || []).map((e) => ({ ...e, fontColor: TEXTE_THEME_CLAIR }));
    const etiquettes = options.plugins.datalabels;
    if (etiquettes && typeof etiquettes === 'object' && etiquettes.color === undefined) etiquettes.color = TEXTE_THEME_CLAIR;
    if (nominatif) options.layout = { ...(options.layout || {}), padding: avecMargeHaute(options.layout && options.layout.padding, 18) };
    const famille = Chart.defaults && Chart.defaults.font && Chart.defaults.font.family ? Chart.defaults.font.family : 'sans-serif';
    const extensionImage = {
      id: 'exportImage',
      beforeDraw(chart) {
        const ctx = chart.ctx;
        ctx.save();
        ctx.fillStyle = BLANC;
        ctx.fillRect(0, 0, chart.width, chart.height);
        ctx.restore();
      },
      afterDraw(chart) {
        if (!nominatif) return;
        const ctx = chart.ctx;
        ctx.save();
        ctx.fillStyle = TEXTE_THEME_CLAIR;
        ctx.font = `bold 11px ${famille}`;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'top';
        ctx.fillText(MENTION_NOMINATIVE, chart.width - 4, 3);
        ctx.restore();
      },
    };
    return { type, data: copieProfonde(source.data || graphique.data), options, plugins: [...(source.plugins || []), extensionImage] };
  }

  /**
   * PNG d'un graphique affiché (SRV-013) : nouveau graphique sur un canvas hors écran, jamais attaché, de deux
   * fois la taille affichée, séries et parts masquées reportées, détruit après toBlob. `null` est une erreur.
   */
  function produireImage(document, Chart, graphique, nominatif) {
    return new Promise((resoudre, rejeter) => {
      let copie = null;
      try {
        const affiche = graphique.canvas;
        const largeur = Math.round((affiche && affiche.clientWidth) || graphique.width || 0);
        const hauteur = Math.round((affiche && affiche.clientHeight) || graphique.height || 0);
        if (!largeur || !hauteur) throw new Error('graphique sans dimensions affichées');
        const canvas = document.createElement('canvas');
        canvas.width = largeur;
        canvas.height = hauteur;
        const configuration = configurationImage(Chart, graphique, nominatif);
        copie = new Chart(canvas, configuration);
        if (configuration.type === 'pie' || configuration.type === 'doughnut') {
          (configuration.data.labels || []).forEach((_, i) => {
            if (!graphique.getDataVisibility(i) && copie.getDataVisibility(i)) copie.toggleDataVisibility(i);
          });
        } else {
          (configuration.data.datasets || []).forEach((_, i) => copie.setDatasetVisibility(i, graphique.isDatasetVisible(i)));
        }
        copie.update();
        const produite = copie;
        canvas.toBlob((blob) => {
          produite.destroy();
          if (blob) resoudre(blob);
          else rejeter(new Error('toBlob a rendu null'));
        }, 'image/png');
      } catch (erreur) {
        if (copie) copie.destroy();
        rejeter(erreur);
      }
    });
  }

  /** Propose un Blob au téléchargement par un lien `download` créé puis retiré aussitôt ; URL révoquée ensuite. */
  function telechargerBlob(document, horloge, fenetre, blob, nom) {
    const url = fenetre.URL.createObjectURL(blob);
    const lien = document.createElement('a');
    lien.href = url;
    lien.download = nom;
    lien.hidden = true;
    (document.body || document.documentElement).appendChild(lien);
    try {
      lien.click();
    } finally {
      lien.remove();
      horloge.setTimeout(() => fenetre.URL.revokeObjectURL(url), 1000);
    }
  }

  /**
   * Boutons d'export d'une vue. `filtres()` rend les filtres actifs de la vue ({ filtre, option }). Une erreur
   * d'export affiche « L'export a échoué. » près de l'élément, puis est relancée vers la console hors de toute
   * promesse ; elle ne passe jamais par l'état « données illisibles » de la navigation (ECR-001 RN-11).
   */
  function creerExporteur(document, donnees, dependances, filtres) {
    const { Chart, horloge } = dependances;
    const nominatif = donnees.version === VERSION_NOMINATIVE;
    const fenetre = () => document.defaultView || {};

    function signaler(erreur) {
      const f = fenetre();
      if (typeof f.reportError === 'function') f.reportError(erreur);
      else
        horloge.setTimeout(() => {
          throw erreur;
        }, 0);
    }

    function bouton(type, icone, nom, infobulle) {
      return creer(document, 'button', { type: 'button', class: 'bouton-export', 'data-export': type, 'aria-label': nom, title: infobulle }, icone);
    }

    function zoneMessage() {
      const zone = creer(document, 'p', { class: 'message-export', role: 'status', hidden: true });
      const temporaire = creerMessageTemporaire(horloge, zone);
      return {
        zone,
        afficher: temporaire.afficher,
        echec(erreur) {
          temporaire.afficher(MESSAGE_EXPORT_ECHOUE);
          signaler(erreur);
        },
      };
    }

    function nom(titre, extension) {
      return nomFichierExport(titre, filtres(), dateDuJour(horloge), nominatif, extension);
    }

    /** « Télécharger » et « Copier » d'une carte de graphique (section 2) ; rend le groupe de boutons. */
    function graphique(element, tete, canvas, titre) {
      const telecharger = bouton('telecharger', '⭳', 'Télécharger', "Télécharger l'image (PNG)");
      const copier = bouton('copier', '⧉', 'Copier', "Copier l'image");
      const groupe = creer(document, 'div', { class: 'boutons-export' }, telecharger, copier);
      tete.appendChild(groupe);
      const message = zoneMessage();
      element.appendChild(message.zone);
      const image = () => {
        const affiche = typeof Chart.getChart === 'function' ? Chart.getChart(canvas) : null;
        if (!affiche) return Promise.reject(new Error('graphique introuvable'));
        return produireImage(document, Chart, affiche, nominatif);
      };
      telecharger.addEventListener('click', () => {
        const nomFichier = nom(titre(), 'png');
        image()
          .then((blob) => telechargerBlob(document, horloge, fenetre(), blob, nomFichier))
          .catch((erreur) => message.echec(erreur));
      });
      copier.addEventListener('click', () => {
        const f = fenetre();
        const presse = f.navigator && f.navigator.clipboard;
        const Element = f.ClipboardItem;
        if (!presse || typeof presse.write !== 'function' || typeof Element !== 'function') {
          message.afficher(MESSAGE_COPIE_IMPOSSIBLE);
          return;
        }
        // Le ClipboardItem reçoit la promesse de l'image, créée dans le geste de l'utilisateur.
        const production = image();
        let ecriture;
        try {
          ecriture = Promise.resolve(presse.write([new Element({ 'image/png': production })]));
        } catch (erreur) {
          ecriture = Promise.reject(erreur);
        }
        Promise.allSettled([production, ecriture]).then(([p, e]) => {
          if (p.status === 'rejected') message.echec(p.reason);
          else if (e.status === 'rejected') message.afficher(MESSAGE_COPIE_IMPOSSIBLE);
          else message.afficher(MESSAGE_IMAGE_COPIEE);
        });
      });
      return groupe;
    }

    /**
     * « Exporter en Excel » d'un tableau « Détail… » ou d'un panneau (sections 3 et 4) : `titre` est l'élément
     * de titre affiché, `produire()` rend le tableau exporté depuis le modèle de vue. Rend l'en-tête (titre et
     * bouton) et la zone de message, à placer dans l'élément exportable.
     */
    function tableau(titre, produire) {
      const excel = bouton('excel', 'Exporter en Excel', 'Exporter en Excel', 'Exporter en Excel (.xlsx)');
      const tete = creer(document, 'div', { class: 'entete-export', 'data-entete-export': true }, titre, creer(document, 'div', { class: 'boutons-export' }, excel));
      const message = zoneMessage();
      excel.addEventListener('click', () => {
        try {
          const texteTitre = titre.textContent;
          const actifs = filtres();
          const octets = ecrireClasseur(texteTitre, ligneContexte(texteTitre, actifs, donnees.meta), nominatif, produire());
          const f = fenetre();
          telechargerBlob(document, horloge, f, new f.Blob([octets], { type: TYPE_XLSX }), nomFichierExport(texteTitre, actifs, dateDuJour(horloge), nominatif, 'xlsx'));
        } catch (erreur) {
          message.echec(erreur);
        }
      });
      return { tete, message: message.zone };
    }

    return { graphique, tableau };
  }

  /**
   * Entrées de légende d'un camembert. Chart.js dessine le texte d'une entrée avec sa fontColor : sans elle,
   * le texte prend la couleur restée sur le canvas (noir), illisible en thème sombre.
   */
  function legendeCamembert(Chart, texte) {
    return (chart) => {
      const jeu = chart.data.datasets[0] || { data: [], backgroundColor: [] };
      return chart.data.labels.map((libelle, i) => ({
        text: texte(libelle, jeu.data[i]),
        fontColor: Chart.defaults ? Chart.defaults.color : undefined,
        fillStyle: jeu.backgroundColor[i],
        strokeStyle: jeu.backgroundColor[i],
        hidden: typeof chart.getDataVisibility === 'function' ? !chart.getDataVisibility(i) : false,
        index: i,
      }));
    };
  }

  function estCamembert(graphique) {
    const type = (graphique.config && graphique.config.type) || graphique.type;
    return type === 'pie' || type === 'doughnut';
  }

  /**
   * Libellés masqués par la légende, par graphique. Ils sont retenus même quand le libellé disparaît des
   * données (un mois hors de la période choisie), pour être masqués de nouveau s'il revient.
   */
  const libellesMasques = new WeakMap();

  /**
   * Chart.js garde la visibilité des parts d'un camembert par rang : quand les libellés changent, une
   * part masquée le resterait sous le nom d'un autre groupe. La visibilité est reportée par libellé.
   */
  function reporterPartsMasquees(graphique, anciens, masques) {
    if (typeof graphique.getDataVisibility !== 'function' || typeof graphique.toggleDataVisibility !== 'function') return;
    anciens.forEach((libelle, i) => (graphique.getDataVisibility(i) ? masques.delete(libelle) : masques.add(libelle)));
    const nouveaux = graphique.data.labels || [];
    for (let i = 0; i < Math.max(anciens.length, nouveaux.length); i += 1) {
      const visible = i >= nouveaux.length || !masques.has(nouveaux[i]);
      if (graphique.getDataVisibility(i) !== visible) graphique.toggleDataVisibility(i);
    }
  }

  /** Même report pour les séries (un mois de l'évolution des CDV, JH interne ou JH AT). */
  function reporterSeriesMasquees(graphique, anciennes, masques) {
    if (typeof graphique.isDatasetVisible !== 'function' || typeof graphique.setDatasetVisibility !== 'function') return;
    anciennes.forEach((serie, i) => (graphique.isDatasetVisible(i) ? masques.delete(serie.label) : masques.add(serie.label)));
    const nouvelles = graphique.data.datasets || [];
    nouvelles.forEach((serie, i) => graphique.setDatasetVisibility(i, !masques.has(serie.label)));
  }

  /**
   * Remplace les données d'un graphique s'il y a lieu. Parts d'un camembert et séries : une entrée masquée
   * par la légende le reste sous son libellé, dans les deux vues, même après avoir disparu un temps.
   */
  function mettreAJourDonnees(graphique, donneesGraphique) {
    if (JSON.stringify(graphique.data) === JSON.stringify(donneesGraphique)) return;
    if (!libellesMasques.has(graphique)) libellesMasques.set(graphique, new Set());
    const masques = libellesMasques.get(graphique);
    const anciens = graphique.data.labels || [];
    const anciennes = graphique.data.datasets || [];
    graphique.data = donneesGraphique;
    if (estCamembert(graphique)) reporterPartsMasquees(graphique, anciens, masques);
    else reporterSeriesMasquees(graphique, anciennes, masques);
    graphique.update();
  }

  function infobulleJH(contexte) {
    return `${contexte.dataset.label || contexte.label} : ${formaterJH(contexte.parsed.x !== undefined && contexte.chart.options.indexAxis === 'y' ? contexte.parsed.x : contexte.parsed.y)} JH`;
  }

  /**
   * Remplaçant de l'exporteur pour une vue sans bouton d'export (page individuelle, SPEC-0012 section 4) : mêmes
   * en-têtes de carte et de tableau, sans bouton ni zone de message.
   */
  function sansExport(document) {
    return {
      graphique: () => null,
      tableau: (titre) => ({ tete: creer(document, 'div', { class: 'entete-export', 'data-entete-export': true }, titre), message: null }),
    };
  }

  /**
   * Vue Département : construit ses nœuds une fois, puis les met à jour à chaque changement d'état.
   * `reglages` (page individuelle, ECR-008) : `nom` de la vue (data-vue-contenu, préfixe des identifiants), `titre`,
   * `poleFixe` (« Mon équipe »), `sansPole` (pas de filtre Pôle), `sansExport` (aucun bouton d'export).
   */
  function creerVueDepartement(document, donnees, dependances, reglages) {
    const { moteur, Chart, horloge } = dependances;
    const params = reglages || {};
    const nomVue = params.nom || 'departement';
    const prefixe = params.nom ? `${params.nom}-` : '';
    const contexte = { poleFixe: params.poleFixe };
    const publique = donnees.version === 'public';
    let etat = etatInitialDepartement();
    let modele = modeleDepartement(donnees, etat, moteur, contexte);
    const exporteur = params.sansExport
      ? sansExport(document)
      : creerExporteur(document, donnees, dependances, () =>
          filtresActifs(etat, etatInitialDepartement(), [
            ['periode', 'Période', modele.filtres.periode],
            ['pole', 'Pôle OGUR', modele.filtres.pole],
            ['perimetre', 'Regroupements', optionsDeChoix(CHOIX_REGROUPEMENTS)],
          ]),
        );
    const outils = outilsTableau(document);
    const { cellule, ligneMessage, chevron } = outils;
    const enteteTriable = (niveau, colonne, libelle) => outils.enteteTriable(etat, niveau, colonne, libelle);

    const racineVue = creer(document, 'section', { class: 'vue', 'data-vue-contenu': nomVue, 'aria-labelledby': `titre-vue-${nomVue}` });
    racineVue.appendChild(creer(document, 'h2', { id: `titre-vue-${nomVue}`, class: 'titre-vue' }, params.titre || 'Vue Département'));

    // Filtres
    const listePeriode = creerListe(document, `${prefixe}filtre-periode`, 'periode', modele.filtres.periode);
    const listePole = params.sansPole ? null : creerListe(document, 'filtre-pole', 'pole', modele.filtres.pole);
    const boutons = creerBoutons(document, 'perimetre', CHOIX_REGROUPEMENTS, etat.perimetre);
    const indication = creer(document, 'p', { class: 'indication', 'data-indication': true });
    const mention = creer(document, 'p', { class: 'indication mention', 'data-mention-cumul': true, hidden: true });
    racineVue.appendChild(
      creer(
        document,
        'div',
        { class: 'filtres' },
        filtreListe(document, listePeriode, 'Période'),
        listePole ? filtreListe(document, listePole, 'Pôle OGUR') : null,
        filtreBoutons(document, 'Regroupements', boutons),
      ),
    );
    racineVue.appendChild(indication);
    racineVue.appendChild(mention);

    // Tuiles
    const TUILES = [
      ['total_jh', 'Total JH'], ['jh_interne', 'JH interne'], ['jh_at', 'JH AT (externe)'], ['part_at', 'Part AT'],
      ['effectif', 'Effectif'], ['regroupements', 'Regroupements (Parent)'], ['activites', 'Activités / projets'],
    ];
    const tuiles = creerTuiles(document, TUILES);
    const valeursTuiles = tuiles.valeurs;
    racineVue.appendChild(tuiles.element);

    // Graphiques
    const carte = (titre, nom, classe) => creerCarte(document, titre, nom, classe, exporteur);
    const carteGroupes = carte("Répartition par groupe d'activité", 'groupes', 'carte-groupes');
    const totalGroupes = creer(document, 'p', { class: 'total-graphique' });
    carteGroupes.element.appendChild(totalGroupes);
    const carteParents = carte('Répartition par regroupement (Parent)', 'parents', 'carte-parents');
    const messageBarre = creer(document, 'p', { class: 'message-barre', role: 'status', 'data-message-barre': true, hidden: true });
    carteParents.element.appendChild(messageBarre);
    const carteEvolution = carte('Évolution mensuelle', 'evolution', 'carte-evolution');
    racineVue.appendChild(creer(document, 'div', { class: 'graphiques' }, carteGroupes.element, carteParents.element, carteEvolution.element));

    // Tableau
    const tableau = creer(document, 'table', { class: 'tableau-detail' });
    const exportDetail = exporteur.tableau(creer(document, 'h3', {}, 'Détail par regroupement (Parent)'), () => exportDepartement(modele, publique));
    racineVue.appendChild(
      creer(
        document,
        'section',
        { class: 'carte carte-tableau', 'data-section': 'detail', 'data-exportable': 'detail' },
        exportDetail.tete,
        exportDetail.message,
        creer(document, 'div', { class: 'tableau-defilant' }, tableau),
      ),
    );

    // Classement (version nominative seulement : absent du DOM public)
    let corpsClassement = null;
    if (!publique) {
      corpsClassement = creer(document, 'tbody', {});
      racineVue.appendChild(
        creer(
          document,
          'section',
          { class: 'carte carte-classement', 'data-section': 'classement' },
          creer(document, 'h3', {}, 'Classement des collaborateurs'),
          creer(
            document,
            'div',
            { class: 'tableau-defilant' },
            creer(
              document,
              'table',
              { class: 'tableau-classement' },
              creer(document, 'thead', {}, creer(document, 'tr', {}, ...['Collaborateur', 'JH interne', 'JH AT', 'Total JH', 'Répartition interne / AT'].map((e) => creer(document, 'th', { scope: 'col' }, e)))),
              corpsClassement,
            ),
          ),
        ),
      );
    }

    // --- Graphiques Chart.js ---
    const graphiques = {};

    function donneesGroupes() {
      return {
        labels: modele.groupes.parts.map((p) => p.groupe),
        datasets: [{ data: modele.groupes.parts.map((p) => p.total), backgroundColor: modele.groupes.parts.map((p) => p.couleur), borderWidth: 1 }],
      };
    }

    function donneesParents() {
      const barres = modele.parents.barres;
      return {
        labels: barres.map((b) => b.parent),
        datasets: [
          { label: 'JH interne', data: barres.map((b) => b.jh_interne), backgroundColor: SERIE_INTERNE },
          { label: 'JH AT', data: barres.map((b) => b.jh_at), backgroundColor: SERIE_AT },
        ],
      };
    }

    function donneesEvolution() {
      const barres = modele.evolution.barres;
      return {
        labels: barres.map((b) => b.libelle),
        datasets: [
          { label: 'JH interne', data: barres.map((b) => b.jh_interne), backgroundColor: SERIE_INTERNE },
          { label: 'JH AT', data: barres.map((b) => b.jh_at), backgroundColor: SERIE_AT },
        ],
      };
    }

    function creerGraphiques() {
      graphiques.groupes = new Chart(carteGroupes.canvas, {
        type: 'pie',
        data: donneesGroupes(),
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: false,
          plugins: {
            legend: {
              position: 'bottom',
              labels: {
                generateLabels: legendeCamembert(Chart, (libelle, valeur) => `${libelle} : ${formaterJH(valeur)} JH (${formaterPart(valeur, modele.groupes.total)})`),
              },
            },
            tooltip: { callbacks: { label: (c) => `${c.label} : ${formaterJH(c.parsed)} JH (${formaterPart(c.parsed, modele.groupes.total)})` } },
            datalabels: {
              display: (c) => Boolean((modele.groupes.parts[c.dataIndex] || {}).etiquette),
              formatter: (valeur) => `${formaterJH(valeur)}\n${formaterPart(valeur, modele.groupes.total)}`,
              color: (c) => (contrasteTexte((modele.groupes.parts[c.dataIndex] || { couleur: NEUTRE }).couleur) === 'blanc' ? BLANC : QUASI_NOIR),
              textAlign: 'center',
              font: { weight: 'bold' },
            },
          },
        },
      });
      graphiques.parents = new Chart(carteParents.canvas, {
        type: 'bar',
        data: donneesParents(),
        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,
          animation: false,
          scales: { x: { stacked: true }, y: { stacked: true } },
          onClick: (evenement, elements) => {
            if (elements && elements.length) cliquerBarre(elements[0].index);
          },
          plugins: { tooltip: { callbacks: { label: infobulleJH } }, datalabels: { display: false } },
        },
      });
      graphiques.evolution = new Chart(carteEvolution.canvas, {
        type: 'bar',
        data: donneesEvolution(),
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: false,
          scales: { x: { stacked: true }, y: { stacked: true } },
          plugins: {
            tooltip: { callbacks: { label: infobulleJH } },
            datalabels: {
              // Un seul total, au sommet de chaque pile ; masqué au-delà de 12 barres.
              display: (c) => modele.evolution.totaux_affiches && c.datasetIndex === c.chart.data.datasets.length - 1,
              formatter: (_, c) => {
                const barre = modele.evolution.barres[c.dataIndex];
                return barre ? formaterJH(barre.jh_interne + barre.jh_at) : '';
              },
              anchor: 'end',
              align: 'end',
              font: { weight: 'bold' },
            },
          },
        },
      });
    }

    function mettreAJourGraphique(nom, donneesGraphique) {
      mettreAJourDonnees(graphiques[nom], donneesGraphique);
    }

    // --- Rendu ---
    function rendreFiltres() {
      listePeriode.value = etat.periode === null ? '' : etat.periode;
      if (listePole) listePole.value = etat.pole === null ? '' : etat.pole;
      marquerBoutons(boutons, 'perimetre', etat.perimetre);
      indication.textContent = modele.indication;
      mention.textContent = modele.mention_cumul_partiel || '';
      mention.hidden = !modele.mention_cumul_partiel;
    }

    function rendreTuiles() {
      for (const [cle, valeur] of Object.entries(modele.tuiles)) valeursTuiles[cle].textContent = valeur;
      totalGroupes.textContent = `Total : ${formaterJH(modele.groupes.total)} JH`;
    }

    function cellulesMoisDOM(ligne) {
      return modele.tableau.mois.map((m) => cellule('td', ligne.mois[m], { class: 'nombre' }));
    }

    function rendreTableau() {
      const largeur = 8 + modele.tableau.mois.length;
      const moisEntetes = modele.tableau.mois.map((m) => cellule('th', libelleMois(m), { scope: 'col', class: 'nombre' }));
      const entete = creer(
        document,
        'thead',
        {},
        creer(
          document,
          'tr',
          {},
          cellule('th', 'Regroupement', { scope: 'col' }),
          cellule('th', 'Nature', { scope: 'col' }),
          cellule('th', 'Projets distincts', { scope: 'col', colspan: '2', class: 'nombre' }),
          cellule('th', 'JH interne', { scope: 'col', class: 'nombre' }),
          cellule('th', 'JH AT', { scope: 'col', class: 'nombre' }),
          cellule('th', 'Total JH', { scope: 'col', class: 'nombre' }),
          cellule('th', 'Part', { scope: 'col', class: 'nombre' }),
          ...moisEntetes,
        ),
      );
      const corps = creer(document, 'tbody', {});
      if (modele.tableau.alerte) corps.appendChild(ligneMessage(modele.tableau.alerte, 'alerte', largeur));
      if (modele.tableau.message) corps.appendChild(ligneMessage(modele.tableau.message, 'vide', largeur));
      for (const l1 of modele.tableau.lignes) {
        const tr = creer(
          document,
          'tr',
          { class: 'niveau-1', 'data-niveau': '1', 'data-cle': l1.cle, 'aria-expanded': l1.deplie ? 'true' : 'false', tabindex: '0' },
          creer(document, 'td', {}, chevron(l1.deplie), creer(document, 'span', { class: 'libelle' }, l1.libelle)),
          cellule('td', l1.nature),
          cellule('td', formaterEntier(l1.projets), { colspan: '2', class: 'nombre' }),
          cellule('td', formaterJH(l1.jh_interne), { class: 'nombre' }),
          cellule('td', formaterJH(l1.jh_at), { class: 'nombre' }),
          cellule('td', formaterJH(l1.total), { class: 'nombre' }),
          cellule('td', l1.part, { class: 'nombre' }),
          ...cellulesMoisDOM(l1),
        );
        tr.style.backgroundColor = l1.fond;
        tr.style.color = l1.texte;
        if (surlignage.estSurligne(l1.cle)) tr.classList.add('surligne');
        corps.appendChild(tr);
        if (!l1.activites) continue;
        if (l1.alerte) corps.appendChild(ligneMessage(l1.alerte, 'alerte', largeur));
        corps.appendChild(
          creer(
            document,
            'tr',
            { class: 'entete-niveau', 'data-entete': '2' },
            enteteTriable('2', 'activite', 'Activité'),
            cellule('th', 'Nature', { scope: 'col' }),
            enteteTriable('2', 'objet_cout', 'Objet de coût'),
            publique ? cellule('th', 'Effectif', { scope: 'col', class: 'nombre' }) : enteteTriable('2', 'effectif', 'Effectif'),
            enteteTriable('2', 'jh_interne', 'JH interne'),
            enteteTriable('2', 'jh_at', 'JH AT'),
            enteteTriable('2', 'total', 'Total JH'),
            cellule('th', 'Part', { scope: 'col', class: 'nombre' }),
            ...modele.tableau.mois.map((m) => cellule('th', libelleMois(m), { scope: 'col', class: 'nombre' })),
          ),
        );
        for (const l2 of l1.activites) {
          const attributs = { class: 'niveau-2', 'data-niveau': '2', 'data-cle': l2.activite, 'data-regroupement': l1.cle };
          if (l2.depliable) {
            attributs['aria-expanded'] = l2.deplie ? 'true' : 'false';
            attributs.tabindex = '0';
          }
          corps.appendChild(
            creer(
              document,
              'tr',
              attributs,
              creer(document, 'td', {}, l2.depliable ? chevron(l2.deplie) : null, creer(document, 'span', { class: 'libelle' }, l2.activite)),
              cellule('td', l2.nature),
              cellule('td', l2.objet_cout),
              cellule('td', l2.effectif, { class: 'nombre' }),
              cellule('td', formaterJH(l2.jh_interne), { class: 'nombre' }),
              cellule('td', formaterJH(l2.jh_at), { class: 'nombre' }),
              cellule('td', formaterJH(l2.total), { class: 'nombre' }),
              cellule('td', l2.part, { class: 'nombre' }),
              ...cellulesMoisDOM(l2),
            ),
          );
          if (!l2.collaborateurs) continue;
          if (l2.alerte) corps.appendChild(ligneMessage(l2.alerte, 'alerte', largeur));
          corps.appendChild(
            creer(
              document,
              'tr',
              { class: 'entete-niveau', 'data-entete': '3' },
              cellule('th', 'Collaborateur', { scope: 'col', colspan: '2' }),
              cellule('th', 'Pôle OGUR', { scope: 'col' }),
              cellule('th', 'Part', { scope: 'col', class: 'nombre' }),
              enteteTriable('3', 'jh_interne', 'JH interne'),
              enteteTriable('3', 'jh_at', 'JH AT'),
              enteteTriable('3', 'total', 'Total JH'),
              cellule('th', '', { scope: 'col' }),
              ...modele.tableau.mois.map((m) => cellule('th', libelleMois(m), { scope: 'col', class: 'nombre' })),
            ),
          );
          for (const l3 of l2.collaborateurs) {
            corps.appendChild(
              creer(
                document,
                'tr',
                { class: 'niveau-3', 'data-niveau': '3', 'data-cle': l3.id_collaborateur },
                cellule('td', l3.nom, { colspan: '2' }),
                cellule('td', l3.pole),
                cellule('td', l3.part, { class: 'nombre' }),
                cellule('td', formaterJH(l3.jh_interne), { class: 'nombre' }),
                cellule('td', formaterJH(l3.jh_at), { class: 'nombre' }),
                cellule('td', formaterJH(l3.total), { class: 'nombre' }),
                cellule('td', ''),
                ...cellulesMoisDOM(l3),
              ),
            );
          }
        }
      }
      tableau.replaceChildren(entete, corps);
    }

    function rendreClassement() {
      if (!corpsClassement) return;
      const lignes = modele.classement || [];
      const maximum = lignes.reduce((m, c) => Math.max(m, Math.abs(c.total)), 0);
      corpsClassement.replaceChildren(
        ...lignes.map((c) => {
          const interne = creer(document, 'span', { class: 'barre-interne' });
          const at = creer(document, 'span', { class: 'barre-at' });
          interne.style.width = `${maximum ? (Math.max(c.jh_interne, 0) / maximum) * 100 : 0}%`;
          at.style.width = `${maximum ? (Math.max(c.jh_at, 0) / maximum) * 100 : 0}%`;
          return creer(
            document,
            'tr',
            { class: 'ligne-cliquable', 'data-collaborateur': c.id_collaborateur, tabindex: '0', title: 'Ouvrir la fiche collaborateur' },
            cellule('td', c.nom),
            cellule('td', formaterJH(c.jh_interne), { class: 'nombre' }),
            cellule('td', formaterJH(c.jh_at), { class: 'nombre' }),
            cellule('td', formaterJH(c.total), { class: 'nombre' }),
            creer(document, 'td', {}, creer(document, 'div', { class: 'barre-repartition', role: 'img', 'aria-label': `JH interne ${formaterJH(c.jh_interne)}, JH AT ${formaterJH(c.jh_at)}` }, interne, at)),
          );
        }),
      );
    }

    /** Ne garde dépliées que les lignes qui existent encore (SPEC-0004 section 6). */
    function elaguerDeplies() {
      const existants = [];
      for (const l1 of modele.tableau.lignes) {
        if (l1.deplie) existants.push([l1.cle]);
        for (const l2 of l1.activites || []) if (l2.deplie) existants.push([l1.cle, l2.activite]);
      }
      etat = { ...etat, deplies: existants };
    }

    function recalculer() {
      modele = modeleDepartement(donnees, etat, moteur, contexte);
      elaguerDeplies();
    }

    function rendre(parties) {
      recalculer();
      if (parties.filtres) rendreFiltres();
      if (parties.tuiles) rendreTuiles();
      if (parties.groupes) mettreAJourGraphique('groupes', donneesGroupes());
      if (parties.parents) mettreAJourGraphique('parents', donneesParents());
      if (parties.evolution) mettreAJourGraphique('evolution', donneesEvolution());
      if (parties.tableau) rendreTableau();
      if (parties.classement) rendreClassement();
    }

    const TOUT = { filtres: true, tuiles: true, groupes: true, parents: true, evolution: true, tableau: true, classement: true };

    // --- Interactions ---
    const surlignage = creerSurlignage(horloge, (cle) => trouverLigne(tableau, '1', cle));
    const messageTemporaire = creerMessageTemporaire(horloge, messageBarre);

    function cliquerBarre(rang) {
      surlignage.effacer();
      messageTemporaire.effacer();
      const cible = cibleBarre(modele, rang);
      if (cible.message) {
        messageTemporaire.afficher(cible.message);
        return;
      }
      etat = etatDeplie(etat, [cible.cle]);
      surlignage.poser(cible.cle);
      rendre({ tableau: true });
      const tr = trouverLigne(tableau, '1', cible.cle);
      if (tr) tr.scrollIntoView({ block: 'center' });
    }

    function activer(cible) {
      const enTete = cible.closest('th[data-tri]');
      if (enTete) {
        const ligne = enTete.closest('tr[data-entete]');
        if (ligne) {
          etat = etatTrie(etat, ligne.getAttribute('data-entete'), enTete.getAttribute('data-tri'));
          rendre({ tableau: true });
        }
        return;
      }
      const tr = cible.closest('tr[data-niveau]');
      if (!tr) return;
      const niveau = tr.getAttribute('data-niveau');
      if (niveau === '1') {
        surlignage.effacer();
        etat = etatBascule(etat, [tr.getAttribute('data-cle')]);
        rendre({ tableau: true });
      } else if (niveau === '2' && !publique) {
        surlignage.effacer();
        etat = etatBascule(etat, [tr.getAttribute('data-regroupement'), tr.getAttribute('data-cle')]);
        rendre({ tableau: true });
      }
    }

    brancherActivation(tableau, activer);
    if (corpsClassement && typeof dependances.ouvrirVue === 'function') {
      // ECR-002 RN-10 : une ligne du classement ouvre la fiche du collaborateur, avec la période choisie ici.
      brancherActivation(corpsClassement, (cible) => {
        const tr = cible.closest('tr[data-collaborateur]');
        if (tr) dependances.ouvrirVue('collaborateur', { collaborateur: tr.getAttribute('data-collaborateur'), periode: etat.periode, provenance: null });
      });
    }
    listePeriode.addEventListener('change', () => {
      etat = { ...etat, periode: valeurListe(listePeriode) };
      rendre(TOUT);
    });
    if (listePole) {
      listePole.addEventListener('change', () => {
        etat = { ...etat, pole: valeurListe(listePole) };
        rendre(TOUT);
      });
    }
    for (const bouton of boutons) {
      bouton.addEventListener('click', () => {
        const perimetre = bouton.getAttribute('data-perimetre');
        if (perimetre === etat.perimetre) return;
        etat = { ...etat, perimetre };
        rendre({ filtres: true, parents: true, tableau: true });
      });
    }

    // Premier rendu : les canvas doivent être dans le document avant la création des graphiques.
    function monter() {
      recalculer();
      rendreFiltres();
      rendreTuiles();
      rendreTableau();
      rendreClassement();
      creerGraphiques();
    }

    function redessinerGraphiques() {
      for (const graphique of Object.values(graphiques)) graphique.update();
    }

    return { element: racineVue, monter, redessinerGraphiques };
  }

  /** Vue CDV (ECR-003) : même construction que la Vue Département, avec ses filtres et son état propres. */
  function creerVueCdv(document, donnees, dependances) {
    const { moteur, Chart, horloge } = dependances;
    const publique = donnees.version === 'public';
    let etat = etatInitialCdv();
    let modele = modeleCdv(donnees, etat, moteur);
    const exporteur = creerExporteur(document, donnees, dependances, () =>
      filtresActifs(etat, etatInitialCdv(), [
        ['periode', 'Période', modele.filtres.periode],
        ['pole', 'Pôle OGUR', modele.filtres.pole],
        ['perimetre', 'Périmètre', Object.entries(PERIMETRES_CDV).map(([valeur, p]) => ({ valeur, libelle: p.libelle }))],
        ['regroupements', 'Regroupements', optionsDeChoix(CHOIX_REGROUPEMENTS)],
      ]),
    );
    const outils = outilsTableau(document);
    const { cellule, ligneMessage, chevron } = outils;

    const racineVue = creer(document, 'section', { class: 'vue', 'data-vue-contenu': 'cdv', 'aria-labelledby': 'titre-vue-cdv' });
    racineVue.appendChild(creer(document, 'h2', { id: 'titre-vue-cdv', class: 'titre-vue' }, 'Vue CDV'));

    // Filtres
    const listePeriode = creerListe(document, 'cdv-filtre-periode', 'periode', modele.filtres.periode);
    const listePole = creerListe(document, 'cdv-filtre-pole', 'pole', modele.filtres.pole);
    const boutonsPerimetre = creerBoutons(document, 'perimetre', Object.entries(PERIMETRES_CDV).map(([valeur, p]) => [valeur, p.libelle]), etat.perimetre);
    const boutonsRegroupements = creerBoutons(document, 'regroupements', CHOIX_REGROUPEMENTS, etat.regroupements);
    const indication = creer(document, 'p', { class: 'indication', 'data-indication': true });
    const mention = creer(document, 'p', { class: 'indication mention', 'data-mention-cumul': true, hidden: true });
    racineVue.appendChild(
      creer(
        document,
        'div',
        { class: 'filtres' },
        filtreListe(document, listePeriode, 'Période'),
        filtreListe(document, listePole, 'Pôle OGUR'),
        filtreBoutons(document, 'Périmètre', boutonsPerimetre),
        filtreBoutons(document, 'Regroupements', boutonsRegroupements),
      ),
    );
    racineVue.appendChild(indication);
    racineVue.appendChild(mention);

    // Tuiles
    const tuiles = creerTuiles(document, ['activites', 'regroupements', 'jh_interne', 'jh_at', 'total_jh'].map((cle) => [cle, modele.libelles[cle]]));
    racineVue.appendChild(tuiles.element);

    // Graphiques
    function texte(classe, attributs) {
      return creer(document, 'p', { class: classe, ...(attributs || {}) });
    }
    const carteBarres = creerCarte(document, 'JH par CDV', 'jh_par_cdv', 'carte-parents', exporteur);
    const messageBarre = texte('message-barre', { role: 'status', hidden: true });
    carteBarres.element.appendChild(messageBarre);
    const carteRepartition = creerCarte(document, 'Répartition des JH entre les CDV numérotées', 'repartition_cdv', 'carte-groupes', exporteur);
    const legendeRepartition = texte('total-graphique');
    const contexteRepartition = texte('legende-graphique');
    const indicationRepartition = texte('indication');
    const messagePart = texte('message-barre', { role: 'status', hidden: true });
    carteRepartition.element.append(legendeRepartition, contexteRepartition, messagePart, indicationRepartition);
    const carteFocus = creerCarte(document, 'Focus CDV 8', 'focus_cdv8', 'carte-focus', exporteur);
    const messageFocus = texte('legende-graphique', { hidden: true });
    const indicationFocus = texte('indication');
    carteFocus.element.append(messageFocus, indicationFocus);
    const carteEvolution = creerCarte(document, 'Évolution des CDV', 'evolution_cdv', 'carte-evolution', exporteur);
    const indicationEvolution = texte('indication');
    carteEvolution.element.appendChild(indicationEvolution);
    racineVue.appendChild(creer(document, 'div', { class: 'graphiques' }, carteBarres.element, carteRepartition.element, carteFocus.element, carteEvolution.element));

    // Détail par CDV
    const titreDetail = creer(document, 'h3', {});
    const indicationDetail = texte('indication');
    const tableau = creer(document, 'table', { class: 'tableau-detail tableau-cdv' });
    const exportDetail = exporteur.tableau(titreDetail, () => exportCdv(modele, publique));
    racineVue.appendChild(
      creer(
        document,
        'section',
        { class: 'carte carte-tableau', 'data-section': 'detail-cdv', 'data-exportable': 'detail' },
        exportDetail.tete,
        exportDetail.message,
        indicationDetail,
        creer(document, 'div', { class: 'tableau-defilant' }, tableau),
      ),
    );

    // --- Graphiques Chart.js ---
    const graphiques = {};

    function donneesBarres() {
      const barres = modele.parents.barres;
      return {
        labels: barres.map((b) => b.parent),
        datasets: [
          { label: 'JH interne', data: barres.map((b) => b.jh_interne), backgroundColor: SERIE_INTERNE },
          { label: 'JH AT', data: barres.map((b) => b.jh_at), backgroundColor: SERIE_AT },
        ],
      };
    }

    function donneesRepartition() {
      const parts = modele.repartition.parts;
      return {
        labels: parts.map((p) => p.parent),
        datasets: [{ data: parts.map((p) => p.total), backgroundColor: parts.map((p) => p.couleur), borderWidth: 1 }],
      };
    }

    function donneesFocus() {
      const { socles, autres, couleurs } = modele.focus;
      return {
        labels: [`CDV ${CDV_FOCUS}`],
        datasets: [
          { label: 'Socles', data: [socles], backgroundColor: couleurs.socles },
          { label: 'Autres activités', data: [autres], backgroundColor: couleurs.autres },
        ],
      };
    }

    function donneesEvolution() {
      return {
        labels: modele.evolution.axe.map((a) => a.libelle),
        datasets: modele.evolution.series.map((s) => ({ label: s.libelle, data: s.valeurs, backgroundColor: s.couleur })),
      };
    }

    const partRepresentee = (valeur) => formaterPart(valeur, modele.repartition.somme_parts);

    function creerGraphiques() {
      const communes = { responsive: true, maintainAspectRatio: false, animation: false };
      graphiques.jh_par_cdv = new Chart(carteBarres.canvas, {
        type: 'bar',
        data: donneesBarres(),
        options: {
          ...communes,
          indexAxis: 'y',
          scales: { x: { stacked: true }, y: { stacked: true } },
          onClick: (evenement, elements) => {
            if (elements && elements.length) designer(cibleBarreCdv(modele, elements[0].index), messageBarreTemporaire);
          },
          plugins: { tooltip: { callbacks: { label: infobulleJH } }, datalabels: { display: false } },
        },
      });
      graphiques.repartition_cdv = new Chart(carteRepartition.canvas, {
        type: 'pie',
        data: donneesRepartition(),
        options: {
          ...communes,
          onClick: (evenement, elements) => {
            if (elements && elements.length) designer(ciblePart(modele, elements[0].index), messagePartTemporaire);
          },
          plugins: {
            legend: {
              position: 'bottom',
              labels: { generateLabels: legendeCamembert(Chart, (libelle, valeur) => `${libelle} : ${formaterJH(valeur)} JH (${partRepresentee(valeur)})`) },
            },
            tooltip: { callbacks: { label: (c) => `${c.label} : ${formaterJH(c.parsed)} JH (${partRepresentee(c.parsed)})` } },
            datalabels: {
              display: (c) => Boolean((modele.repartition.parts[c.dataIndex] || {}).etiquette),
              formatter: (valeur) => `${formaterJH(valeur)}\n${partRepresentee(valeur)}`,
              color: (c) => (contrasteTexte((modele.repartition.parts[c.dataIndex] || { couleur: NEUTRE }).couleur) === 'blanc' ? BLANC : QUASI_NOIR),
              textAlign: 'center',
              font: { weight: 'bold' },
            },
          },
        },
      });
      graphiques.focus_cdv8 = new Chart(carteFocus.canvas, {
        type: 'bar',
        data: donneesFocus(),
        options: {
          ...communes,
          indexAxis: 'y',
          scales: { x: { stacked: true }, y: { stacked: true } },
          plugins: {
            legend: {
              position: 'bottom',
              labels: {
                // Légende « Socles : X JH (Y %) » ; vide quand le message « Aucune donnée CDV 8… » la remplace.
                generateLabels(chart) {
                  if (!modele.focus.legende) return [];
                  return chart.data.datasets.map((jeu, i) => ({
                    text: modele.focus.legende[i] || jeu.label,
                    fontColor: Chart.defaults ? Chart.defaults.color : undefined,
                    fillStyle: jeu.backgroundColor,
                    strokeStyle: jeu.backgroundColor,
                    hidden: typeof chart.isDatasetVisible === 'function' ? !chart.isDatasetVisible(i) : false,
                    datasetIndex: i,
                  }));
                },
              },
            },
            tooltip: { callbacks: { label: infobulleJH } },
            datalabels: { display: false },
          },
        },
      });
      graphiques.evolution_cdv = new Chart(carteEvolution.canvas, {
        type: 'bar',
        data: donneesEvolution(),
        options: {
          ...communes,
          plugins: {
            legend: { position: 'bottom' },
            tooltip: {
              callbacks: {
                title: (elements) => (elements.length ? (modele.evolution.axe[elements[0].dataIndex] || { parent: '' }).parent : ''),
                label: (c) => (modele.evolution.series[c.datasetIndex] || { infobulles: [] }).infobulles[c.dataIndex] || '',
              },
            },
            datalabels: {
              display: () => modele.evolution.etiquettes,
              formatter: (valeur) => formaterJH(valeur),
              anchor: 'end',
              align: 'end',
              font: { weight: 'bold' },
            },
          },
        },
      });
    }

    // --- Rendu ---
    function rendreFiltres() {
      listePeriode.value = etat.periode === null ? '' : etat.periode;
      listePole.value = etat.pole === null ? '' : etat.pole;
      marquerBoutons(boutonsPerimetre, 'perimetre', etat.perimetre);
      marquerBoutons(boutonsRegroupements, 'regroupements', etat.regroupements);
      indication.textContent = modele.indication;
      mention.textContent = modele.mention_cumul_partiel || '';
      mention.hidden = !modele.mention_cumul_partiel;
    }

    function rendreTuiles() {
      for (const [cle, valeur] of Object.entries(modele.tuiles)) tuiles.valeurs[cle].textContent = valeur;
      for (const [cle, libelle] of Object.entries(modele.libelles)) tuiles.libelles[cle].textContent = libelle;
    }

    function rendreTextes() {
      carteBarres.titre.textContent = modele.textes.jh_par_cdv;
      legendeRepartition.textContent = modele.repartition.legende;
      contexteRepartition.textContent = modele.repartition.contexte;
      indicationRepartition.textContent = modele.textes.indication_repartition;
      messageFocus.textContent = modele.focus.message || '';
      messageFocus.hidden = !modele.focus.message;
      indicationFocus.textContent = modele.textes.indication_focus;
      indicationEvolution.textContent = modele.textes.indication_evolution;
      titreDetail.textContent = modele.textes.detail;
      indicationDetail.textContent = modele.textes.indication_detail;
    }

    // Colonnes du niveau 2 ; le niveau 3 les recouvre : Collaborateur (3 colonnes), Pôle OGUR (2), JH.
    const COLONNES_2 = [
      ['code', 'Code'], ['activite', 'Activité'], ['nature', 'Nature'], ['objet_cout', 'Objet de coût'], ['effectif', 'Collaborateurs'],
      ['jh_interne', 'JH interne'], ['jh_at', 'JH AT'], ['total', 'Total JH'],
    ];
    const COLONNES_3 = [['nom', 'Collaborateur', 3], ['pole', 'Pôle OGUR', 2], ['jh_interne', 'JH interne', 1], ['jh_at', 'JH AT', 1], ['total', 'Total JH', 1]];
    const NUMERIQUES = ['effectif', 'jh_interne', 'jh_at', 'total'];

    function rendreTableau() {
      const moisColonnes = modele.tableau.mois;
      const largeur = COLONNES_2.length + moisColonnes.length;
      const entetesMois = () => moisColonnes.map((m) => cellule('th', libelleMois(m), { scope: 'col', class: 'nombre', 'data-mois': m }));
      const cellulesMoisDOM = (ligne) => moisColonnes.map((m) => cellule('td', ligne.mois[m], { class: 'nombre' }));
      const nombre = (valeur) => cellule('td', formaterJH(valeur), { class: 'nombre' });
      const corps = creer(document, 'tbody', {});
      if (modele.tableau.alerte) corps.appendChild(ligneMessage(modele.tableau.alerte, 'alerte', largeur));
      if (modele.tableau.message) corps.appendChild(ligneMessage(modele.tableau.message, 'vide', largeur));
      for (const bloc of modele.tableau.blocs) {
        const tr = creer(
          document,
          'tr',
          { class: 'niveau-1 bloc-cdv', 'data-niveau': '1', 'data-cle': bloc.cle, 'aria-expanded': bloc.deplie ? 'true' : 'false', tabindex: '0' },
          creer(
            document,
            'td',
            { colspan: String(largeur) },
            chevron(bloc.deplie),
            creer(document, 'span', { class: 'libelle' }, bloc.cle),
            creer(document, 'span', { class: 'badge' }, bloc.badge),
            creer(document, 'span', { class: 'resume' }, bloc.resume),
          ),
        );
        tr.style.backgroundColor = bloc.fond;
        tr.style.color = bloc.texte;
        if (surlignage.estSurligne(bloc.cle)) tr.classList.add('surligne');
        corps.appendChild(tr);
        if (!bloc.activites) continue;
        if (bloc.alerte) corps.appendChild(ligneMessage(bloc.alerte, 'alerte', largeur));
        corps.appendChild(
          creer(
            document,
            'tr',
            { class: 'entete-niveau', 'data-entete': '2' },
            ...COLONNES_2.map(([colonne, libelle]) => {
              const classe = NUMERIQUES.includes(colonne) ? 'nombre' : null;
              if (colonne === 'effectif' && publique) return cellule('th', libelle, { scope: 'col', class: classe, 'data-colonne': colonne });
              return outils.enteteTriable(etat, '2', colonne, libelle, { classe });
            }),
            ...entetesMois(),
          ),
        );
        for (const activite of bloc.activites) {
          const attributs = { class: 'niveau-2', 'data-niveau': '2', 'data-cle': activite.cle, 'data-parent': bloc.cle };
          if (activite.depliable) {
            attributs['aria-expanded'] = activite.deplie ? 'true' : 'false';
            attributs.tabindex = '0';
          }
          corps.appendChild(
            creer(
              document,
              'tr',
              attributs,
              creer(document, 'td', {}, activite.depliable ? chevron(activite.deplie) : null, activite.code),
              cellule('td', activite.activite),
              cellule('td', activite.nature),
              cellule('td', activite.objet_cout),
              cellule('td', activite.effectif, { class: 'nombre' }),
              nombre(activite.jh_interne),
              nombre(activite.jh_at),
              nombre(activite.total),
              ...cellulesMoisDOM(activite),
            ),
          );
          if (!activite.collaborateurs) continue;
          if (activite.alerte) corps.appendChild(ligneMessage(activite.alerte, 'alerte', largeur));
          corps.appendChild(
            creer(
              document,
              'tr',
              { class: 'entete-niveau', 'data-entete': '3' },
              ...COLONNES_3.map(([colonne, libelle, colonnes]) =>
                outils.enteteTriable(etat, '3', colonne, libelle, { classe: NUMERIQUES.includes(colonne) ? 'nombre' : null, colspan: colonnes > 1 ? String(colonnes) : null }),
              ),
              ...entetesMois(),
            ),
          );
          for (const collaborateur of activite.collaborateurs) {
            corps.appendChild(
              creer(
                document,
                'tr',
                { class: 'niveau-3', 'data-niveau': '3', 'data-cle': collaborateur.id_collaborateur },
                cellule('td', collaborateur.nom, { colspan: '3' }),
                cellule('td', collaborateur.pole, { colspan: '2' }),
                nombre(collaborateur.jh_interne),
                nombre(collaborateur.jh_at),
                nombre(collaborateur.total),
                ...cellulesMoisDOM(collaborateur),
              ),
            );
          }
        }
      }
      tableau.replaceChildren(corps);
    }

    /** Ne garde dépliés que les blocs et activités qui existent encore (SPEC-0005 section 7). */
    function elaguerDeplies() {
      const existants = [];
      for (const bloc of modele.tableau.blocs) {
        if (bloc.deplie) existants.push([bloc.cle]);
        for (const activite of bloc.activites || []) if (activite.deplie) existants.push([bloc.cle, activite.cle]);
      }
      etat = { ...etat, deplies: existants };
    }

    function recalculer() {
      modele = modeleCdv(donnees, etat, moteur);
      elaguerDeplies();
    }

    function rendre(parties) {
      recalculer();
      if (parties.filtres) rendreFiltres();
      if (parties.tuiles) rendreTuiles();
      if (parties.textes) rendreTextes();
      if (parties.graphiques) {
        mettreAJourDonnees(graphiques.jh_par_cdv, donneesBarres());
        mettreAJourDonnees(graphiques.repartition_cdv, donneesRepartition());
        mettreAJourDonnees(graphiques.focus_cdv8, donneesFocus());
        mettreAJourDonnees(graphiques.evolution_cdv, donneesEvolution());
      }
      if (parties.tableau) rendreTableau();
    }

    const TOUT = { filtres: true, tuiles: true, textes: true, graphiques: true, tableau: true };

    // --- Interactions ---
    const surlignage = creerSurlignage(horloge, (cle) => trouverLigne(tableau, '1', cle));
    const messageBarreTemporaire = creerMessageTemporaire(horloge, messageBarre);
    const messagePartTemporaire = creerMessageTemporaire(horloge, messagePart);

    /** Clic sur une barre ou une part : déplie le bloc (jamais replié), le fait défiler et le surligne. */
    function designer(cible, message) {
      surlignage.effacer();
      messageBarreTemporaire.effacer();
      messagePartTemporaire.effacer();
      if (cible.message) {
        message.afficher(cible.message);
        return;
      }
      etat = etatDeplie(etat, [cible.cle]);
      surlignage.poser(cible.cle);
      rendre({ tableau: true });
      const tr = trouverLigne(tableau, '1', cible.cle);
      if (tr) tr.scrollIntoView({ block: 'center' });
    }

    function activer(cible) {
      const enTete = cible.closest('th[data-tri]');
      if (enTete) {
        const ligne = enTete.closest('tr[data-entete]');
        if (ligne) {
          etat = etatTrie(etat, ligne.getAttribute('data-entete'), enTete.getAttribute('data-tri'));
          rendre({ tableau: true });
        }
        return;
      }
      const tr = cible.closest('tr[data-niveau]');
      if (!tr) return;
      const niveau = tr.getAttribute('data-niveau');
      if (niveau === '1') {
        surlignage.effacer();
        etat = etatBascule(etat, [tr.getAttribute('data-cle')]);
        rendre({ tableau: true });
      } else if (niveau === '2' && !publique) {
        // ECR-003 RN-5 : en version publique, une activité ne se déplie pas.
        surlignage.effacer();
        etat = etatBascule(etat, [tr.getAttribute('data-parent'), tr.getAttribute('data-cle')]);
        rendre({ tableau: true });
      }
    }

    brancherActivation(tableau, activer);
    listePeriode.addEventListener('change', () => {
      etat = { ...etat, periode: valeurListe(listePeriode) };
      rendre(TOUT);
    });
    listePole.addEventListener('change', () => {
      etat = { ...etat, pole: valeurListe(listePole) };
      rendre(TOUT);
    });
    for (const [boutons, cle] of [[boutonsPerimetre, 'perimetre'], [boutonsRegroupements, 'regroupements']]) {
      for (const bouton of boutons) {
        bouton.addEventListener('click', () => {
          const valeur = bouton.getAttribute(`data-${cle}`);
          if (valeur === etat[cle]) return;
          etat = { ...etat, [cle]: valeur };
          rendre(TOUT);
        });
      }
    }

    // Premier rendu : les canvas doivent être dans le document avant la création des graphiques.
    function monter() {
      recalculer();
      rendreFiltres();
      rendreTuiles();
      rendreTextes();
      rendreTableau();
      creerGraphiques();
    }

    function redessinerGraphiques() {
      for (const graphique of Object.values(graphiques)) graphique.update();
    }

    return { element: racineVue, monter, redessinerGraphiques };
  }

  /** Entrées de légende posées sur le fond de la page : la couleur du texte suit le thème (fontColor). */
  function entreeLegende(Chart, texte, couleur, rang, visible) {
    return { text: texte, fontColor: Chart.defaults ? Chart.defaults.color : undefined, fillStyle: couleur, strokeStyle: couleur, hidden: !visible, datasetIndex: rang };
  }

  function visibiliteSerie(chart, rang) {
    return typeof chart.isDatasetVisible === 'function' ? chart.isDatasetVisible(rang) : true;
  }

  /** Total au sommet d'une pile verticale : un seul, porté par la dernière série, masqué au-delà de 12 barres. */
  function totalAuSommet(affiche, valeur) {
    return {
      display: (c) => affiche() && c.datasetIndex === c.chart.data.datasets.length - 1,
      formatter: (_, c) => valeur(c.dataIndex),
      anchor: 'end',
      align: 'end',
      font: { weight: 'bold' },
    };
  }

  /** Vue Projet (ECR-004) : filtres, tuiles cliquables et panneaux, répartitions, graphiques par mois, détail. */
  function creerVueProjet(document, donnees, dependances) {
    const { moteur, Chart } = dependances;
    const publique = donnees.version === 'public';
    let etat = etatInitialProjet();
    let modele = modeleProjet(donnees, etat, moteur);
    // Le terme de recherche n'est pas un filtre : il n'entre ni dans le nom ni dans la ligne de contexte.
    const exporteur = creerExporteur(document, donnees, dependances, () =>
      filtresActifs(etat, etatInitialProjet(), [
        ['cdv', 'CDV', modele.filtres.cdv],
        ['periode', 'Période', modele.filtres.periode],
        ['pole', 'Pôle OGUR', modele.filtres.pole],
      ]),
    );
    const outils = outilsTableau(document);
    const { cellule, ligneMessage, chevron } = outils;
    const texte = (classe, attributs, contenu) => creer(document, 'p', { class: classe, ...(attributs || {}) }, contenu);

    const racineVue = creer(document, 'section', { class: 'vue', 'data-vue-contenu': 'projet', 'aria-labelledby': 'titre-vue-projet' });
    racineVue.appendChild(creer(document, 'h2', { id: 'titre-vue-projet', class: 'titre-vue' }, 'Vue Projet'));

    // Filtres : CDV (premier niveau) et son badge, Période, Pôle OGUR.
    const listeCdv = creerListe(document, 'projet-filtre-cdv', 'cdv', modele.filtres.cdv);
    const listePeriode = creerListe(document, 'projet-filtre-periode', 'periode', modele.filtres.periode);
    const listePole = creerListe(document, 'projet-filtre-pole', 'pole', modele.filtres.pole);
    const badge = creer(document, 'span', { class: 'badge-cdv', 'data-badge-cdv': true, hidden: true });
    const filtreCdv = filtreListe(document, listeCdv, 'CDV');
    filtreCdv.appendChild(badge);
    const indication = texte('indication', { 'data-indication': true });
    const mention = texte('indication mention', { 'data-mention-cumul': true, hidden: true });
    racineVue.append(
      creer(document, 'div', { class: 'filtres' }, filtreCdv, filtreListe(document, listePeriode, 'Période'), filtreListe(document, listePole, 'Pôle OGUR')),
      indication,
      mention,
    );

    // Tuiles : quatre simples, quatre cliquables (boutons qui ouvrent ou ferment leur panneau).
    const tuiles = creerTuiles(document, [['projets', 'Projets distincts'], ['total_jh', 'Total JH'], ['jh_interne', 'JH interne'], ['jh_at', 'JH AT']]);
    const CLIQUABLES = [['nouveautes', 'Nouveautés'], ['etudes', 'Études distinctes'], ['inactifs', 'Inactifs depuis 3 mois+'], ['planif', 'Sans aucune saisie (planif)']];
    const boutonsTuiles = {};
    const etudesNombre = creer(document, 'span', {});
    const etudesJh = creer(document, 'span', { class: 'tuile-valeur-secondaire' });
    for (const [cle, libelle] of CLIQUABLES) {
      tuiles.libelles[cle] = creer(document, 'span', { class: 'tuile-libelle', 'data-libelle': true }, libelle);
      tuiles.valeurs[cle] = cle === 'etudes' ? creer(document, 'span', { class: 'tuile-valeur', 'data-valeur': true }, etudesNombre, ' • ', etudesJh) : creer(document, 'span', { class: 'tuile-valeur', 'data-valeur': true });
      boutonsTuiles[cle] = creer(document, 'button', { type: 'button', class: 'tuile tuile-cliquable', 'data-tuile': cle, 'aria-expanded': 'false' }, tuiles.libelles[cle], tuiles.valeurs[cle]);
      tuiles.element.appendChild(boutonsTuiles[cle]);
    }
    racineVue.appendChild(tuiles.element);
    const zonePanneaux = creer(document, 'div', { class: 'panneaux' });
    racineVue.appendChild(zonePanneaux);

    // Graphiques
    const carteNombre = creerCarte(document, 'Répartition du nombre de projets', 'repartition_nombre', 'carte-repartition', exporteur);
    const messageNombre = texte('legende-graphique', { hidden: true });
    carteNombre.element.appendChild(messageNombre);
    const carteConsomme = creerCarte(document, 'Répartition du consommé', 'repartition_consomme', 'carte-repartition', exporteur);
    const messageConsomme = texte('legende-graphique', { hidden: true });
    carteConsomme.element.appendChild(messageConsomme);
    const carteActifs = creerCarte(document, 'Nombre de projets actifs par mois', 'projets_actifs_mois', 'carte-evolution', exporteur);
    const carteMois = creerCarte(document, 'Consommé projets par mois', 'consomme_mois', 'carte-evolution', exporteur);
    racineVue.appendChild(creer(document, 'div', { class: 'graphiques' }, carteNombre.element, carteConsomme.element, carteActifs.element, carteMois.element));

    // Détails des projets : boutons, recherche, tableau.
    const champRecherche = creer(document, 'input', { type: 'search', class: 'champ-recherche', 'data-recherche': true, placeholder: 'Rechercher un code ou un libellé de projet', 'aria-label': 'Rechercher un projet' });
    champRecherche.value = '';
    const compteur = creer(document, 'span', { class: 'compteur-recherche', 'data-compteur-recherche': true, role: 'status', hidden: true });
    const boutonDeplier = creer(document, 'button', { type: 'button', class: 'bouton-perimetre', 'data-action': 'tout-deplier' }, 'Tout déplier');
    const boutonReplier = creer(document, 'button', { type: 'button', class: 'bouton-perimetre', 'data-action': 'tout-replier' }, 'Tout replier');
    const tableau = creer(document, 'table', { class: 'tableau-detail tableau-projets' });
    const exportDetail = exporteur.tableau(creer(document, 'h3', {}, 'Détails des projets'), () => exportProjet(modele, publique));
    racineVue.appendChild(
      creer(
        document,
        'section',
        { class: 'carte carte-tableau', 'data-section': 'detail-projets', 'data-exportable': 'detail' },
        exportDetail.tete,
        exportDetail.message,
        creer(document, 'div', { class: 'barre-outils' }, creer(document, 'div', { class: 'boutons' }, boutonDeplier, boutonReplier), champRecherche, compteur),
        creer(document, 'div', { class: 'tableau-defilant' }, tableau),
      ),
    );

    // --- Graphiques Chart.js ---
    const graphiques = {};
    const repartitions = () => modele.repartitions;

    function hauteurRepartition() {
      const barres = repartitions().mode === 'projet' ? repartitions().nombre.barres.length : 1;
      return `${Math.max(320, 60 + 28 * barres)}px`;
    }

    function donneesNombre() {
      const r = repartitions();
      if (r.mode === 'classification') {
        return { labels: ['Projets'], datasets: r.nombre.series.map((s) => ({ label: s.libelle, data: [s.valeur], backgroundColor: s.couleur })) };
      }
      return { labels: r.nombre.barres.map((b) => b.libelle), datasets: [{ label: 'Mois actifs', data: r.nombre.barres.map((b) => b.valeur), backgroundColor: r.nombre.barres.map((b) => b.couleur) }] };
    }

    function donneesConsomme() {
      const r = repartitions();
      if (r.mode === 'classification') {
        return { labels: ['Projets'], datasets: r.consomme.series.map((s) => ({ label: s.libelle, data: [s.valeur], backgroundColor: s.couleur })) };
      }
      const barres = r.consomme.barres;
      return {
        labels: barres.map((b) => b.libelle),
        datasets: [
          { label: 'JH interne', data: barres.map((b) => b.jh_interne), backgroundColor: SERIE_INTERNE },
          { label: 'JH AT', data: barres.map((b) => b.jh_at), backgroundColor: SERIE_AT },
        ],
      };
    }

    function donneesActifs() {
      const barres = modele.projets_actifs_mois.barres;
      return {
        labels: barres.map((b) => b.libelle),
        datasets: SERIES_CLASSIFICATION.map((s) => ({ label: s.libelle, data: barres.map((b) => b[s.cle]), backgroundColor: s.couleur })),
      };
    }

    function donneesMois() {
      const barres = modele.consomme_mois.barres;
      return {
        labels: barres.map((b) => b.libelle),
        datasets: [
          { label: 'JH interne', data: barres.map((b) => b.jh_interne), backgroundColor: SERIE_INTERNE },
          { label: 'JH AT', data: barres.map((b) => b.jh_at), backgroundColor: SERIE_AT },
        ],
      };
    }

    /** Légende des répartitions : « Hors Socle : X (Y %) » en mode classification, séries JH en mode projet. */
    function legendeRepartition(nom) {
      return (chart) => {
        const r = repartitions();
        const jeux = chart.data.datasets || [];
        if (r.mode === 'classification') {
          const textes = r[nom].legende;
          if (!textes) return [];
          return jeux.map((jeu, i) => entreeLegende(Chart, textes[i] || jeu.label, jeu.backgroundColor, i, visibiliteSerie(chart, i)));
        }
        if (nom === 'nombre') return [];
        return jeux.map((jeu, i) => entreeLegende(Chart, jeu.label, jeu.backgroundColor, i, visibiliteSerie(chart, i)));
      };
    }

    function infobulleRepartition(nom) {
      return (c) => {
        const r = repartitions();
        if (r.mode === 'classification') return r[nom].infobulles[c.datasetIndex] || '';
        if (nom === 'nombre') return `Mois actifs : ${formaterEntier(c.parsed.x)}`;
        return infobulleJH(c);
      };
    }

    function creerGraphiques() {
      const communes = { responsive: true, maintainAspectRatio: false, animation: false };
      for (const [nom, carte, donneesGraphique] of [['nombre', carteNombre, donneesNombre], ['consomme', carteConsomme, donneesConsomme]]) {
        graphiques[nom] = new Chart(carte.canvas, {
          type: 'bar',
          data: donneesGraphique(),
          options: {
            ...communes,
            indexAxis: 'y',
            scales: { x: { stacked: true }, y: { stacked: true } },
            plugins: {
              legend: { position: 'bottom', labels: { generateLabels: legendeRepartition(nom) } },
              tooltip: { callbacks: { title: (elements) => (elements.length ? String(elements[0].label) : ''), label: infobulleRepartition(nom) } },
              datalabels: { display: false },
            },
          },
        });
      }
      graphiques.actifs = new Chart(carteActifs.canvas, {
        type: 'bar',
        data: donneesActifs(),
        options: {
          ...communes,
          layout: { padding: { top: 22 } },
          scales: { x: { stacked: true }, y: { stacked: true } },
          plugins: {
            legend: { position: 'bottom' },
            tooltip: { callbacks: { label: (c) => `${c.dataset.label} : ${formaterEntier(c.parsed.y)}` } },
            datalabels: totalAuSommet(
              () => modele.projets_actifs_mois.totaux_affiches,
              (rang) => {
                const barre = modele.projets_actifs_mois.barres[rang];
                return barre ? formaterEntier(barre.hors_socle + barre.prarch) : '';
              },
            ),
          },
        },
      });
      graphiques.mois = new Chart(carteMois.canvas, {
        type: 'bar',
        data: donneesMois(),
        options: {
          ...communes,
          layout: { padding: { top: 22 } },
          scales: { x: { stacked: true }, y: { stacked: true } },
          plugins: {
            legend: { position: 'bottom' },
            tooltip: { callbacks: { label: infobulleJH } },
            datalabels: totalAuSommet(
              () => modele.consomme_mois.totaux_affiches,
              (rang) => {
                const barre = modele.consomme_mois.barres[rang];
                return barre ? formaterJH(barre.jh_interne + barre.jh_at) : '';
              },
            ),
          },
        },
      });
    }

    function rendreGraphiques() {
      const r = repartitions();
      carteNombre.titre.textContent = r.nombre.titre;
      carteConsomme.titre.textContent = r.consomme.titre;
      for (const [carte, message, contenu] of [[carteNombre, messageNombre, r.nombre], [carteConsomme, messageConsomme, r.consomme]]) {
        const texteMessage = r.mode === 'classification' ? contenu.message : contenu.barres.length ? null : MESSAGE_VIDE;
        message.textContent = texteMessage || '';
        message.hidden = !texteMessage;
        carte.canvas.parentNode.style.height = hauteurRepartition();
      }
    }

    function mettreAJourGraphiques() {
      mettreAJourDonnees(graphiques.nombre, donneesNombre());
      mettreAJourDonnees(graphiques.consomme, donneesConsomme());
      mettreAJourDonnees(graphiques.actifs, donneesActifs());
      mettreAJourDonnees(graphiques.mois, donneesMois());
    }

    // --- Rendu ---
    function rendreFiltres() {
      listeCdv.value = etat.cdv === null ? '' : etat.cdv;
      listePeriode.value = etat.periode === null ? '' : etat.periode;
      listePole.value = etat.pole === null ? '' : etat.pole;
      badge.textContent = modele.badge ? modele.badge.libelle : '';
      badge.hidden = !modele.badge;
      if (modele.badge) {
        badge.style.backgroundColor = modele.badge.couleur;
        badge.style.color = modele.badge.texte;
      }
      indication.textContent = modele.indication;
      mention.textContent = modele.mention_cumul_partiel || '';
      mention.hidden = !modele.mention_cumul_partiel;
    }

    function rendreTuiles() {
      for (const cle of ['projets', 'total_jh', 'jh_interne', 'jh_at', 'nouveautes', 'inactifs', 'planif']) tuiles.valeurs[cle].textContent = modele.tuiles[cle];
      etudesNombre.textContent = modele.tuiles.etudes;
      etudesJh.textContent = modele.tuiles.etudes_jh;
      tuiles.libelles.nouveautes.textContent = modele.libelles.nouveautes;
      for (const cle of ['inactifs', 'planif']) tuiles.valeurs[cle].style.color = modele.couleurs[cle] || '';
      for (const [cle] of CLIQUABLES) boutonsTuiles[cle].setAttribute('aria-expanded', modele.panneaux[cle] ? 'true' : 'false');
    }

    /** Collaborateurs dépliés sous une ligne de panneau, dans une ligne qui couvre toute la largeur. */
    function sousTableauPanneau(collaborateurs, colonnes, cellulesCollaborateur, largeur) {
      const corps = creer(document, 'tbody', {});
      if (!collaborateurs.length) corps.appendChild(ligneMessage(MESSAGE_AUCUN_COLLABORATEUR, 'vide', colonnes.length));
      for (const c of collaborateurs) corps.appendChild(creer(document, 'tr', { class: 'niveau-3', 'data-collaborateur': true, 'data-cle': c.id_collaborateur }, ...cellulesCollaborateur(c)));
      const sousTableau = creer(document, 'table', { class: 'sous-tableau' }, creer(document, 'thead', {}, creer(document, 'tr', {}, ...colonnes.map((e) => cellule('th', e[0], { scope: 'col', class: e[1] || null })))), corps);
      return creer(document, 'tr', { class: 'sous-lignes' }, creer(document, 'td', { colspan: String(largeur) }, sousTableau));
    }

    function lignePanneau(nom, ligne, cellules) {
      const attributs = { class: 'ligne-panneau', 'data-ligne-panneau': true, 'data-cle': ligne.cle };
      if (ligne.depliable) {
        attributs['aria-expanded'] = ligne.deplie ? 'true' : 'false';
        attributs.tabindex = '0';
      }
      const [premiere, ...autres] = cellules;
      return creer(document, 'tr', attributs, creer(document, 'td', {}, ligne.depliable ? chevron(ligne.deplie) : null, premiere), ...autres.map((t) => (typeof t === 'string' ? cellule('td', t) : t)));
    }

    const nombreTd = (valeur) => cellule('td', formaterJH(valeur), { class: 'nombre' });

    function rendrePanneau(nom) {
      const p = modele.panneaux[nom];
      const conteneur = creer(document, 'section', { class: 'carte panneau', 'data-panneau': nom, 'data-exportable': `panneau-${nom}` });
      const exportPanneau = exporteur.tableau(creer(document, 'h3', {}, p.titre), () => exportPanneauProjet(nom, panneauExporte(nom), publique));
      conteneur.append(exportPanneau.tete, exportPanneau.message);
      if (p.alerte) conteneur.appendChild(texte('message-alerte', { role: 'alert' }, p.alerte));
      if (p.message) {
        conteneur.appendChild(texte('legende-graphique', {}, p.message));
        return conteneur;
      }
      const corps = creer(document, 'tbody', {});
      let entetes;
      if (nom === 'nouveautes') {
        entetes = ['Code', 'Projet', 'Rattachement', 'Objet de coût', `JH du mois`];
        for (const groupe of p.groupes) {
          const tr = creer(document, 'tr', { class: 'groupe-panneau' }, cellule('td', groupe.libelle, { colspan: '5' }));
          tr.style.backgroundColor = groupe.fond;
          tr.style.color = groupe.texte;
          corps.appendChild(tr);
          for (const l of groupe.lignes) {
            corps.appendChild(lignePanneau(nom, l, [l.code, l.projet, l.rattachement, l.objet_cout, nombreTd(l.jh)]));
            if (l.collaborateurs) corps.appendChild(sousTableauCollaborateursProjet(l.collaborateurs, 5));
          }
        }
      } else if (nom === 'etudes') {
        entetes = ['Libellé', 'Rattachement', 'JH', 'Objet de coût'];
        for (const l of p.lignes) {
          corps.appendChild(lignePanneau(nom, l, [l.libelle, l.rattachement, nombreTd(l.jh), l.objet_cout]));
          if (l.alerte) corps.appendChild(ligneMessage(l.alerte, 'alerte', 4));
          if (l.collaborateurs) {
            corps.appendChild(
              sousTableauPanneau(
                l.collaborateurs,
                [['Collaborateur'], ['Pôle OGUR'], ['Total JH', 'nombre'], ...p.mois.map((m) => [libelleMois(m), 'nombre'])],
                (c) => [cellule('td', c.nom), cellule('td', c.pole), nombreTd(c.total), ...p.mois.map((m) => cellule('td', c.mois[m], { class: 'nombre' }))],
                4,
              ),
            );
          }
        }
      } else if (nom === 'inactifs') {
        entetes = ['Projet', 'Code', 'Objet de coût', 'Rattachement', 'Dernière saisie'];
        for (const l of p.lignes) {
          corps.appendChild(lignePanneau(nom, l, [l.projet, l.code, l.objet_cout, l.rattachement, l.derniere_saisie]));
          if (l.collaborateurs) corps.appendChild(sousTableauCollaborateursProjet(l.collaborateurs, 5));
        }
      } else {
        entetes = ['Code', 'Libellé', 'Objet de coût', 'Rattachement'];
        for (const l of p.lignes) corps.appendChild(lignePanneau(nom, l, [l.code, l.libelle, l.objet_cout, l.rattachement]));
      }
      conteneur.appendChild(
        creer(
          document,
          'div',
          { class: 'tableau-defilant' },
          creer(document, 'table', { class: 'tableau-detail tableau-panneau' }, creer(document, 'thead', {}, creer(document, 'tr', {}, ...entetes.map((e) => cellule('th', e, { scope: 'col' })))), corps),
        ),
      );
      return conteneur;
    }

    /**
     * Panneau exporté, liste complète (SPEC-0010 section 4) : pour Études distinctes en version nominative, le
     * modèle est recalculé avec toutes les études dépliées, par la fonction du dépliage de l'écran.
     */
    function panneauExporte(nom) {
      if (nom !== 'etudes' || publique || !modele.panneaux.etudes) return modele.panneaux[nom];
      const toutes = modele.panneaux.etudes.lignes.map((l) => ['etudes', l.cle]);
      return modeleProjet(donnees, { ...etat, panneaux_deplies: [...(etat.panneaux_deplies || []).filter(([n]) => n !== 'etudes'), ...toutes] }, moteur).panneaux.etudes;
    }

    function sousTableauCollaborateursProjet(collaborateurs, largeur) {
      return sousTableauPanneau(
        collaborateurs,
        [['Collaborateur'], ['Pôle OGUR'], ['Total JH', 'nombre'], ['Dernière saisie']],
        (c) => [cellule('td', c.nom), cellule('td', c.pole), nombreTd(c.total), cellule('td', c.derniere_saisie)],
        largeur,
      );
    }

    function rendrePanneaux() {
      zonePanneaux.replaceChildren(...PANNEAUX_PROJET.filter((nom) => modele.panneaux[nom]).map(rendrePanneau));
    }

    // Colonnes d'une ligne projet (SPEC-0006 section 7) ; Statut n'est pas triable, ni Collaborateurs en public.
    const COLONNES = [
      ['code', 'Code'], ['projet', 'Projet'], ['objet_cout', 'Objet de coût'], ['effectif', 'Collaborateurs'], ['statut', 'Statut'],
      ['jh_interne', 'JH interne'], ['jh_at', 'JH AT'], ['total', 'Total JH'], ['derniere_saisie', 'Dernière saisie'],
    ];
    const NUMERIQUES = ['effectif', 'jh_interne', 'jh_at', 'total'];

    function enteteColonne(colonne, libelle) {
      const classe = NUMERIQUES.includes(colonne) ? 'nombre' : null;
      if (colonne === 'statut' || (colonne === 'effectif' && publique)) return cellule('th', libelle, { scope: 'col', class: classe, 'data-colonne': colonne });
      const tri = etat.tri && etat.tri.colonne ? etat.tri : { colonne: 'total', sens: 'desc' };
      return cellule('th', libelle, {
        scope: 'col',
        class: classe ? `triable ${classe}` : 'triable',
        tabindex: '0',
        'data-colonne': colonne,
        'data-tri': colonne,
        'aria-sort': tri.colonne === colonne ? (tri.sens === 'asc' ? 'ascending' : 'descending') : 'none',
      });
    }

    function segmentsDOM(segments) {
      return segments.map((s) => (s.surligne ? creer(document, 'mark', { class: 'surlignage', 'data-surligne': true }, s.texte) : document.createTextNode(s.texte)));
    }

    function rendreTableau() {
      const largeur = COLONNES.length;
      const corps = creer(document, 'tbody', {});
      if (modele.tableau.alerte) corps.appendChild(ligneMessage(modele.tableau.alerte, 'alerte', largeur));
      if (modele.tableau.message) corps.appendChild(ligneMessage(modele.tableau.message, 'vide', largeur));
      for (const bloc of modele.tableau.blocs) {
        const tr = creer(
          document,
          'tr',
          { class: 'niveau-1 bloc-projets', 'data-niveau': '1', 'data-cle': bloc.cle, 'aria-expanded': bloc.deplie ? 'true' : 'false', tabindex: '0' },
          creer(document, 'td', {}, chevron(bloc.deplie), creer(document, 'span', { class: 'libelle' }, bloc.libelle)),
          cellule('td', bloc.resume),
          cellule('td', ''),
          cellule('td', bloc.effectif, { class: 'nombre' }),
          cellule('td', ''),
          nombreTd(bloc.jh_interne),
          nombreTd(bloc.jh_at),
          nombreTd(bloc.total),
          cellule('td', ''),
        );
        tr.style.backgroundColor = bloc.fond;
        tr.style.color = bloc.texte;
        corps.appendChild(tr);
        for (const projet of bloc.projets || []) {
          const attributs = { class: 'niveau-2', 'data-niveau': '2', 'data-cle': projet.cle, 'data-parent': bloc.cle };
          if (projet.badge_alerte) attributs.class += projet.couleur_alerte === COULEUR_CRITIQUE ? ' alerte-critique' : ' alerte-avertissement';
          if (projet.depliable) {
            attributs['aria-expanded'] = projet.deplie ? 'true' : 'false';
            attributs.tabindex = '0';
          }
          const badges = projet.classifications.map((c) => creer(document, 'span', { class: c === 'PRARCH' ? 'badge badge-prarch' : 'badge badge-hors-socle' }, c));
          if (projet.badge_alerte) badges.push(creer(document, 'span', { class: projet.couleur_alerte === COULEUR_CRITIQUE ? 'badge badge-critique' : 'badge badge-avertissement' }, projet.badge_alerte));
          corps.appendChild(
            creer(
              document,
              'tr',
              attributs,
              creer(document, 'td', {}, projet.depliable ? chevron(projet.deplie) : null, ...segmentsDOM(projet.segments.code)),
              creer(document, 'td', {}, ...segmentsDOM(projet.segments.projet)),
              cellule('td', projet.objet_cout),
              cellule('td', projet.effectif, { class: 'nombre' }),
              creer(document, 'td', { class: 'statut' }, ...badges),
              nombreTd(projet.jh_interne),
              nombreTd(projet.jh_at),
              nombreTd(projet.total),
              cellule('td', projet.derniere_saisie),
            ),
          );
          if (!projet.collaborateurs) continue;
          if (projet.alerte) corps.appendChild(ligneMessage(projet.alerte, 'alerte', largeur));
          const mois = modele.tableau.mois;
          const sousCorps = creer(document, 'tbody', {});
          if (!projet.collaborateurs.length) sousCorps.appendChild(ligneMessage(MESSAGE_AUCUN_COLLABORATEUR, 'vide', 5 + mois.length));
          for (const c of projet.collaborateurs) {
            sousCorps.appendChild(
              creer(
                document,
                'tr',
                { class: 'niveau-3', 'data-niveau': '3', 'data-cle': c.id_collaborateur },
                cellule('td', c.nom),
                cellule('td', c.pole),
                nombreTd(c.jh_interne),
                nombreTd(c.jh_at),
                nombreTd(c.total),
                ...mois.map((m) => cellule('td', c.mois[m], { class: 'nombre' })),
              ),
            );
          }
          const entete3 = creer(
            document,
            'tr',
            { class: 'entete-niveau', 'data-entete': '3' },
            ...[['Collaborateur'], ['Pôle OGUR'], ['JH interne', 'nombre'], ['JH AT', 'nombre'], ['Total JH', 'nombre']].map(([e, c]) => cellule('th', e, { scope: 'col', class: c || null })),
            ...mois.map((m) => cellule('th', libelleMois(m), { scope: 'col', class: 'nombre', 'data-mois': m })),
          );
          corps.appendChild(
            creer(document, 'tr', { class: 'sous-lignes' }, creer(document, 'td', { colspan: String(largeur) }, creer(document, 'table', { class: 'sous-tableau' }, creer(document, 'thead', {}, entete3), sousCorps))),
          );
        }
      }
      tableau.replaceChildren(creer(document, 'thead', {}, creer(document, 'tr', { class: 'entete-niveau', 'data-entete': '2' }, ...COLONNES.map(([c, l]) => enteteColonne(c, l)))), corps);
      compteur.textContent = modele.tableau.compteur || '';
      compteur.hidden = !modele.tableau.compteur;
    }

    /** Ne garde que les dépliages d'éléments qui existent encore (SPEC-0006 section 7). */
    function elaguer() {
      const blocs = new Set(modele.existants.blocs);
      const projets = new Set(modele.existants.projets.map((c) => JSON.stringify(c)));
      const deplies = (etat.deplies || []).filter((d) => (d.length === 1 ? blocs.has(d[0]) : projets.has(JSON.stringify(d))));
      const lignesOuvertes = {};
      for (const nom of PANNEAUX_PROJET) {
        const p = modele.panneaux[nom];
        if (p) lignesOuvertes[nom] = new Set((p.groupes ? p.groupes.flatMap((g) => g.lignes) : p.lignes).map((l) => l.cle));
      }
      const panneauxDeplies = (etat.panneaux_deplies || []).filter(([nom, cle]) => !lignesOuvertes[nom] || lignesOuvertes[nom].has(cle));
      etat = { ...etat, deplies, panneaux_deplies: panneauxDeplies };
    }

    function recalculer() {
      modele = modeleProjet(donnees, etat, moteur);
      elaguer();
    }

    function rendre(parties) {
      recalculer();
      if (parties.filtres) rendreFiltres();
      if (parties.tuiles) rendreTuiles();
      if (parties.panneaux) rendrePanneaux();
      if (parties.graphiques) {
        rendreGraphiques();
        mettreAJourGraphiques();
      }
      if (parties.tableau) rendreTableau();
    }

    const TOUT = { filtres: true, tuiles: true, panneaux: true, graphiques: true, tableau: true };

    // --- Interactions ---
    function basculer(liste, chemin) {
      return cheminDans(liste, chemin) ? liste.filter((d) => !(d.length === chemin.length && d.every((x, i) => x === chemin[i]))) : [...liste, chemin];
    }

    function activerTableau(cible) {
      const enTete = cible.closest('th[data-tri]');
      if (enTete) {
        const colonne = enTete.getAttribute('data-tri');
        const actuel = etat.tri && etat.tri.colonne ? etat.tri : { colonne: 'total', sens: 'desc' };
        const sens = actuel.colonne === colonne ? (actuel.sens === 'asc' ? 'desc' : 'asc') : NUMERIQUES.includes(colonne) ? 'desc' : 'asc';
        etat = { ...etat, tri: { colonne, sens } };
        rendre({ tableau: true });
        return;
      }
      const tr = cible.closest('tr[data-niveau]');
      if (!tr) return;
      const niveau = tr.getAttribute('data-niveau');
      if (niveau === '1') {
        // Pendant une recherche, le bloc reste affiché déplié : le clic ne change que l'état retrouvé (RN-5).
        etat = { ...etat, deplies: basculer(etat.deplies, [tr.getAttribute('data-cle')]) };
        rendre({ tableau: true });
      } else if (niveau === '2' && !publique) {
        etat = { ...etat, deplies: basculer(etat.deplies, [tr.getAttribute('data-parent'), tr.getAttribute('data-cle')]) };
        rendre({ tableau: true });
      }
    }

    function activerPanneau(cible) {
      if (publique) return;
      const tr = cible.closest('tr[data-ligne-panneau]');
      const panneau = cible.closest('[data-panneau]');
      if (!tr || !panneau || !tr.hasAttribute('aria-expanded')) return;
      const nom = panneau.getAttribute('data-panneau');
      etat = { ...etat, panneaux_deplies: basculer(etat.panneaux_deplies, [nom, tr.getAttribute('data-cle')]) };
      rendre({ panneaux: true });
    }

    brancherActivation(tableau, activerTableau);
    brancherActivation(zonePanneaux, activerPanneau);
    for (const [cle] of CLIQUABLES) {
      boutonsTuiles[cle].addEventListener('click', () => {
        const panneaux = etat.panneaux.includes(cle) ? etat.panneaux.filter((p) => p !== cle) : [...etat.panneaux, cle];
        etat = { ...etat, panneaux };
        rendre({ tuiles: true, panneaux: true });
      });
    }
    boutonDeplier.addEventListener('click', () => {
      const ouverts = etat.deplies.filter((d) => d.length > 1);
      etat = { ...etat, deplies: [...modele.existants.blocs.map((b) => [b]), ...ouverts] };
      rendre({ tableau: true });
    });
    boutonReplier.addEventListener('click', () => {
      etat = { ...etat, deplies: etat.deplies.filter((d) => d.length > 1) };
      rendre({ tableau: true });
    });
    champRecherche.addEventListener('input', () => {
      etat = { ...etat, recherche: champRecherche.value };
      rendre({ tableau: true });
    });
    for (const [liste, cle] of [[listeCdv, 'cdv'], [listePeriode, 'periode'], [listePole, 'pole']]) {
      liste.addEventListener('change', () => {
        etat = { ...etat, [cle]: valeurListe(liste) };
        rendre(TOUT);
      });
    }

    // Premier rendu : les canvas doivent être dans le document avant la création des graphiques.
    function monter() {
      recalculer();
      rendreFiltres();
      rendreTuiles();
      rendrePanneaux();
      rendreGraphiques();
      rendreTableau();
      creerGraphiques();
    }

    function redessinerGraphiques() {
      for (const graphique of Object.values(graphiques)) graphique.update();
    }

    return { element: racineVue, monter, redessinerGraphiques };
  }

  /** Vue OBC (ECR-005) : état du consommé par objet de coût de l'année de référence. */
  function creerVueObc(document, donnees, dependances) {
    const { moteur, Chart } = dependances;
    let etat = etatInitialObc();
    let modele = modeleObc(donnees, etat, moteur);
    const exporteur = creerExporteur(document, donnees, dependances, () =>
      filtresActifs(etat, etatInitialObc(), [
        ['periode', 'Période', modele.filtres.periode],
        ['pole', 'Pôle OGUR', modele.filtres.pole],
      ]),
    );
    const { cellule, ligneMessage } = outilsTableau(document);
    const texte = (classe, attributs) => creer(document, 'p', { class: classe, ...(attributs || {}) });

    const racineVue = creer(document, 'section', { class: 'vue', 'data-vue-contenu': 'obc', 'aria-labelledby': 'titre-vue-obc' });
    const titre = creer(document, 'h2', { id: 'titre-vue-obc', class: 'titre-vue', 'data-titre-vue': true });
    racineVue.appendChild(titre);

    const listePeriode = creerListe(document, 'obc-filtre-periode', 'periode', modele.filtres.periode);
    const listePole = creerListe(document, 'obc-filtre-pole', 'pole', modele.filtres.pole);
    const indication = texte('indication', { 'data-indication': true });
    const mention = texte('indication mention', { 'data-mention-cumul': true, hidden: true });
    racineVue.append(creer(document, 'div', { class: 'filtres' }, filtreListe(document, listePeriode, 'Période'), filtreListe(document, listePole, 'Pôle OGUR')), indication, mention);

    const tuiles = creerTuiles(document, [
      ['consomme_suivi', 'Consommé (objets suivis)'], ['budget_total', 'Budget annuel validé'], ['prevision', ''], ['ecart', 'Écart'], ['hors_socle', 'Projets hors socle (JH)'],
    ]);
    racineVue.appendChild(tuiles.element);

    const carteCv = creerCarte(document, 'Consommé vs prévision', 'consomme_vs_prevision', 'carte-obc', exporteur);
    const carteProjection = creerCarte(document, 'Projection à l’année', 'projection', 'carte-obc', exporteur);
    const messageProjection = texte('legende-graphique', { hidden: true });
    const indicationProjection = texte('indication');
    const mentionProjection = texte('indication mention', { hidden: true });
    carteProjection.element.append(messageProjection, indicationProjection, mentionProjection);
    const carteEvolution = creerCarte(document, 'Évolution mensuelle des OBC', 'evolution_obc', 'carte-evolution', exporteur);
    racineVue.appendChild(creer(document, 'div', { class: 'graphiques' }, carteCv.element, carteProjection.element, carteEvolution.element));

    const tableau = creer(document, 'table', { class: 'tableau-detail tableau-obc' });
    const indicationTableau = texte('indication');
    const exportDetail = exporteur.tableau(creer(document, 'h3', {}, 'Détail par objet de coût'), () => exportObc(modele));
    racineVue.appendChild(
      creer(
        document,
        'section',
        { class: 'carte carte-tableau', 'data-section': 'detail-obc', 'data-exportable': 'detail' },
        exportDetail.tete,
        exportDetail.message,
        indicationTableau,
        creer(document, 'div', { class: 'tableau-defilant' }, tableau),
      ),
    );

    // --- Graphiques Chart.js ---
    const graphiques = {};
    const PREVISION_FOND = eclaircir(NEUTRE);

    function donneesCv() {
      const lignes = modele.consomme_prevision.lignes;
      return {
        labels: lignes.map((l) => l.libelle),
        datasets: [
          { label: 'Consommé', data: lignes.map((l) => l.consomme), backgroundColor: lignes.map((l) => l.couleur) },
          { label: 'Prévision au rythme', data: lignes.map((l) => l.prevision), backgroundColor: PREVISION_FOND, borderColor: NEUTRE, borderWidth: 1 },
        ],
      };
    }

    function donneesProjection() {
      const piles = modele.projection.piles;
      return {
        labels: piles.map((p) => p.libelle),
        datasets: SEGMENTS_PROJECTION.map((s, i) => ({ label: s.libelle, data: piles.map((p) => p.segments[i].valeur), backgroundColor: s.couleur })),
      };
    }

    function donneesEvolution() {
      return {
        labels: modele.evolution.axe.map((a) => a.libelle),
        datasets: modele.evolution.series.map((s) => ({ label: s.libelle, data: s.valeurs, backgroundColor: s.couleur })),
      };
    }

    const titreInfobulle = (elements) => (elements.length ? String(elements[0].label) : '');

    function creerGraphiques() {
      const communes = { responsive: true, maintainAspectRatio: false, animation: false };
      graphiques.cv = new Chart(carteCv.canvas, {
        type: 'bar',
        data: donneesCv(),
        options: {
          ...communes,
          indexAxis: 'y',
          plugins: { legend: { position: 'bottom' }, tooltip: { callbacks: { title: titreInfobulle, label: infobulleJH } }, datalabels: { display: false } },
        },
      });
      graphiques.projection = new Chart(carteProjection.canvas, {
        type: 'bar',
        data: donneesProjection(),
        options: {
          ...communes,
          indexAxis: 'y',
          // Marge droite : l'étiquette du total, placée au bout de la pile, n'est pas rognée.
          layout: { padding: { right: 48 } },
          scales: { x: { stacked: true }, y: { stacked: true } },
          plugins: {
            legend: { position: 'bottom' },
            tooltip: {
              callbacks: {
                title: titreInfobulle,
                label: (c) => {
                  const pile = modele.projection.piles[c.dataIndex];
                  return pile && pile.segments[c.datasetIndex] ? pile.segments[c.datasetIndex].infobulle : '';
                },
              },
            },
            datalabels: {
              display: (c) => c.datasetIndex === c.chart.data.datasets.length - 1,
              formatter: (_, c) => {
                const pile = modele.projection.piles[c.dataIndex];
                return pile ? formaterJH(pile.total) : '';
              },
              anchor: 'end',
              align: 'end',
              font: { weight: 'bold' },
            },
          },
        },
      });
      graphiques.evolution = new Chart(carteEvolution.canvas, {
        type: 'bar',
        data: donneesEvolution(),
        options: {
          ...communes,
          // Marge haute : l'étiquette posée au-dessus de la plus haute barre n'est pas rognée.
          layout: { padding: { top: 22 } },
          plugins: {
            legend: { position: 'bottom' },
            tooltip: {
              callbacks: {
                title: titreInfobulle,
                label: (c) => (modele.evolution.series[c.datasetIndex] || { infobulles: [] }).infobulles[c.dataIndex] || '',
              },
            },
            datalabels: { display: () => modele.evolution.etiquettes, formatter: (valeur) => formaterJH(valeur), anchor: 'end', align: 'end', font: { weight: 'bold' } },
          },
        },
      });
    }

    // --- Rendu ---
    function rendreEntete() {
      titre.textContent = modele.titre;
      listePeriode.value = etat.periode === null ? '' : etat.periode;
      listePole.value = etat.pole === null ? '' : etat.pole;
      indication.textContent = modele.indication;
      mention.textContent = modele.mention_cumul_partiel || '';
      mention.hidden = !modele.mention_cumul_partiel;
      for (const [cle, valeur] of Object.entries(modele.tuiles)) tuiles.valeurs[cle].textContent = valeur;
      tuiles.libelles.prevision.textContent = modele.libelles.prevision;
      tuiles.valeurs.ecart.style.color = modele.couleurs.ecart || '';
      const p = modele.projection;
      carteProjection.canvas.parentNode.hidden = Boolean(p.message);
      // Pas d'export tant que la projection est remplacée par son message (SPEC-0010, cas limites).
      carteProjection.boutons.hidden = Boolean(p.message);
      messageProjection.textContent = p.message || '';
      messageProjection.hidden = !p.message;
      indicationProjection.textContent = p.message ? '' : p.indication;
      indicationProjection.hidden = Boolean(p.message);
      mentionProjection.textContent = p.mention_mois_non_publies || '';
      mentionProjection.hidden = !p.mention_mois_non_publies;
      indicationTableau.textContent = p.indication;
    }

    const ENTETES = ENTETES_OBC;

    function lignePoste(ligne) {
      const tr = creer(
        document,
        'tr',
        { class: 'ligne-obc', 'data-poste': ligne.poste_obc },
        ...ligne.cellules.map((t, i) => {
          const td = cellule(i === 0 ? 'th' : 'td', t, i === 0 ? { scope: 'row' } : { class: 'nombre' });
          if (ligne.couleurs[i]) td.style.color = ligne.couleurs[i];
          return td;
        }),
      );
      return tr;
    }

    function rendreTableau() {
      const corps = creer(document, 'tbody', {});
      if (modele.tableau.alerte) corps.appendChild(ligneMessage(modele.tableau.alerte, 'alerte', ENTETES.length));
      for (const ligne of modele.tableau.lignes) corps.appendChild(lignePoste(ligne));
      if (modele.tableau.hors_socle) {
        corps.appendChild(
          creer(
            document,
            'tr',
            { class: 'section-hors-socle' },
            creer(document, 'td', { colspan: String(ENTETES.length), 'data-section': 'hors_socle' }, creer(document, 'span', { class: 'pastille pastille-hors-socle', 'aria-hidden': 'true' }), 'Projets hors socle'),
          ),
        );
        corps.appendChild(lignePoste(modele.tableau.hors_socle));
      }
      tableau.replaceChildren(creer(document, 'thead', {}, creer(document, 'tr', {}, ...ENTETES.map((e, i) => cellule('th', e, { scope: 'col', class: i ? 'nombre' : null })))), corps);
    }

    function rendre() {
      modele = modeleObc(donnees, etat, moteur);
      rendreEntete();
      rendreTableau();
      mettreAJourDonnees(graphiques.cv, donneesCv());
      mettreAJourDonnees(graphiques.projection, donneesProjection());
      mettreAJourDonnees(graphiques.evolution, donneesEvolution());
    }

    for (const [liste, cle] of [[listePeriode, 'periode'], [listePole, 'pole']]) {
      liste.addEventListener('change', () => {
        etat = { ...etat, [cle]: valeurListe(liste) };
        rendre();
      });
    }

    function monter() {
      rendreEntete();
      rendreTableau();
      creerGraphiques();
    }

    function redessinerGraphiques() {
      for (const graphique of Object.values(graphiques)) graphique.update();
    }

    return { element: racineVue, monter, redessinerGraphiques };
  }

  // --- Briques DOM des Vues Collaborateur et Prestataire -----------------------------------------

  /** Graphique en camembert : légende au texte du thème (fontColor), étiquettes masquées sous 3 %. */
  function creerCamembert(Chart, canvas, donneesGraphique, lire) {
    return new Chart(canvas, {
      type: 'pie',
      data: donneesGraphique(),
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: {
          legend: {
            position: 'bottom',
            labels: { generateLabels: legendeCamembert(Chart, (libelle, valeur) => `${libelle} : ${formaterJH(valeur)} JH (${formaterPart(valeur, lire().total)})`) },
          },
          tooltip: { callbacks: { label: (c) => `${c.label} : ${formaterJH(c.parsed)} JH (${formaterPart(c.parsed, lire().total)})` } },
          datalabels: {
            display: (c) => Boolean((lire().parts[c.dataIndex] || {}).etiquette),
            formatter: (valeur) => `${formaterJH(valeur)}\n${formaterPart(valeur, lire().total)}`,
            color: (c) => {
              const fond = (c.dataset.backgroundColor || [])[c.dataIndex] || NEUTRE;
              return contrasteTexte(fond) === 'blanc' ? BLANC : QUASI_NOIR;
            },
            textAlign: 'center',
            font: { weight: 'bold' },
          },
        },
      },
    });
  }

  /** Barres empilées JH interne / JH AT par mois, total au sommet (masqué au-delà de 12 barres). */
  function creerEvolution(Chart, canvas, donneesGraphique, lire) {
    return new Chart(canvas, {
      type: 'bar',
      data: donneesGraphique(),
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        layout: { padding: { top: 22 } },
        scales: { x: { stacked: true }, y: { stacked: true } },
        plugins: {
          legend: { position: 'bottom' },
          tooltip: { callbacks: { label: infobulleJH } },
          datalabels: totalAuSommet(
            () => lire().totaux_affiches,
            (rang) => {
              const barre = lire().barres[rang];
              return barre ? formaterJH(barre.jh_interne + barre.jh_at) : '';
            },
          ),
        },
      },
    });
  }

  function donneesEvolutionMensuelle(evolution) {
    return {
      labels: evolution.barres.map((b) => b.libelle),
      datasets: [
        { label: 'JH interne', data: evolution.barres.map((b) => b.jh_interne), backgroundColor: SERIE_INTERNE },
        { label: 'JH AT', data: evolution.barres.map((b) => b.jh_at), backgroundColor: SERIE_AT },
      ],
    };
  }

  function donneesCategories(repartition) {
    return {
      labels: repartition.parts.map((p) => p.libelle),
      datasets: [{ data: repartition.parts.map((p) => p.total), backgroundColor: repartition.parts.map((p) => HEX_CATEGORIES[p.rang] || NEUTRE), borderWidth: 1 }],
    };
  }

  /** Hauteur d'un graphique en barres horizontales : croît avec le nombre de barres. */
  function hauteurBarres(nombre) {
    return `${Math.max(260, 60 + 28 * nombre)}px`;
  }

  /**
   * Vue Collaborateur (ECR-006). `reglages` (page individuelle, « Mes indicateurs », ECR-008) : `nom` de la vue
   * (data-vue-contenu), `titre`, `titulaire` (identifiant fixé : ni liste Collaborateur, ni invitation, ni bouton
   * de retour) et `sansExport` (aucun bouton d'export).
   */
  function creerVueCollaborateur(document, donnees, dependances, reglages) {
    const { moteur, Chart } = dependances;
    const params = reglages || {};
    const nomVue = params.nom || 'collaborateur';
    const fixe = typeof params.titulaire === 'string';
    const ouvrirVue = typeof dependances.ouvrirVue === 'function' ? dependances.ouvrirVue : () => {};
    const etatInitial = () => (fixe ? { ...etatInitialCollaborateur(), collaborateur: params.titulaire } : etatInitialCollaborateur());
    let etat = etatInitial();
    let modele = modeleCollaborateur(donnees, etat, moteur);
    // Le collaborateur choisi est un filtre actif : son nom entre dans le nom des fichiers (M-30 (b)).
    const exporteur = params.sansExport
      ? sansExport(document)
      : creerExporteur(document, donnees, dependances, () =>
          filtresActifs(etat, etatInitialCollaborateur(), [
            ['collaborateur', 'Collaborateur', modele.filtres.collaborateur],
            ['periode', 'Période', modele.filtres.periode],
          ]),
        );
    const categories = categoriesCollaborateur(donnees, (requete) => moteur.agreger(donnees.table, requete));
    const { cellule, ligneMessage, chevron } = outilsTableau(document);
    const texte = (classe, attributs, contenu) => creer(document, 'p', { class: classe, ...(attributs || {}) }, contenu);

    const racineVue = creer(document, 'section', { class: 'vue', 'data-vue-contenu': nomVue, 'aria-labelledby': `titre-vue-${nomVue}` });
    racineVue.appendChild(creer(document, 'h2', { id: `titre-vue-${nomVue}`, class: 'titre-vue' }, params.titre || 'Vue Collaborateur'));

    // Bouton de retour (SPEC-0009 section 8), filtres, indication, invitation ; titulaire fixé : Période seule.
    const boutonRetour = fixe ? null : creer(document, 'button', { type: 'button', class: 'bouton-retour', 'data-action': 'retour-prestataire', hidden: true }, '← Retour à la vue Prestataire');
    const listeCollaborateur = fixe ? null : creerListe(document, 'collaborateur-filtre-collaborateur', 'collaborateur', modele.filtres.collaborateur);
    const listePeriode = creerListe(document, `${nomVue}-filtre-periode`, 'periode', modele.filtres.periode);
    const indication = texte('indication', { 'data-indication': true });
    const invitation = texte('message-etat', { 'data-invitation': true }, MESSAGE_CHOISIR_COLLABORATEUR);
    racineVue.append(
      ...[
        boutonRetour,
        creer(document, 'div', { class: 'filtres' }, listeCollaborateur ? filtreListe(document, listeCollaborateur, 'Collaborateur') : null, filtreListe(document, listePeriode, 'Période')),
        indication,
        fixe ? null : invitation,
      ].filter((e) => e !== null),
    );

    // Fiche : masquée tant qu'aucun collaborateur n'est choisi.
    const fiche = creer(document, 'div', { class: 'fiche', hidden: true });
    racineVue.appendChild(fiche);
    const tuiles = creerTuiles(document, [['total_jh', 'Total JH'], ['jh_interne', 'JH interne'], ['jh_at', 'JH AT (externe)'], ['part_at', 'Part AT']]);
    const boutonsCategories = new Map();
    for (const c of categories) {
      const libelle = creer(document, 'span', { class: 'tuile-libelle', 'data-libelle': true }, c.libelle);
      const valeur = creer(document, 'span', { class: 'tuile-valeur', 'data-valeur': true });
      const bouton = creer(document, 'button', { type: 'button', class: 'tuile tuile-cliquable tuile-categorie', 'data-categorie': String(c.rang), 'aria-expanded': 'false' }, libelle, valeur);
      bouton.style.borderTopColor = COULEURS_CATEGORIES[c.rang] ? `var(--serie-categorie-${c.rang})` : FOND_NEUTRE;
      boutonsCategories.set(c.rang, { bouton, valeur });
      tuiles.element.appendChild(bouton);
    }
    const zonePanneaux = creer(document, 'div', { class: 'panneaux' });
    const carteEvolution = creerCarte(document, 'Évolution mensuelle', 'evolution_collaborateur', 'carte-evolution', exporteur);
    const carteParents = creerCarte(document, 'Répartition par regroupement (Parent)', 'parents_collaborateur', 'carte-parents', exporteur);
    const carteCategories = creerCarte(document, 'Répartition Projets / Activités projets terminés / Autres activités', 'categories_collaborateur', 'carte-groupes', exporteur);
    const tableau = creer(document, 'table', { class: 'tableau-detail tableau-collaborateur' });
    const exportDetail = exporteur.tableau(creer(document, 'h3', {}, 'Détail par regroupement (Parent)'), () => exportCollaborateur(modele));
    fiche.append(
      tuiles.element,
      zonePanneaux,
      creer(document, 'div', { class: 'graphiques' }, carteEvolution.element, carteParents.element, carteCategories.element),
      creer(
        document,
        'section',
        { class: 'carte carte-tableau', 'data-section': 'detail', 'data-exportable': 'detail' },
        exportDetail.tete,
        exportDetail.message,
        creer(document, 'div', { class: 'tableau-defilant' }, tableau),
      ),
    );

    // --- Graphiques Chart.js : créés au montage, fiche encore masquée (comme la Vue Prestataire), pour qu'une
    // erreur de création passe par la garde de la navigation (ECR-001 RN-5) ; sans collaborateur, données vides.
    const graphiques = {};
    const EVOLUTION_VIDE = { barres: [], totaux_affiches: true };
    const REPARTITION_VIDE = { parts: [], total: 0 };
    const evolutionAffichee = () => modele.evolution || EVOLUTION_VIDE;
    const repartitionAffichee = () => modele.repartition || REPARTITION_VIDE;

    function donneesParents() {
      const barres = modele.parents ? modele.parents.barres : [];
      return {
        labels: barres.map((b) => b.parent),
        datasets: [
          { label: 'JH interne', data: barres.map((b) => b.jh_interne), backgroundColor: SERIE_INTERNE },
          { label: 'JH AT', data: barres.map((b) => b.jh_at), backgroundColor: SERIE_AT },
        ],
      };
    }

    function creerGraphiques() {
      graphiques.evolution = creerEvolution(Chart, carteEvolution.canvas, () => donneesEvolutionMensuelle(evolutionAffichee()), evolutionAffichee);
      graphiques.parents = new Chart(carteParents.canvas, {
        type: 'bar',
        data: donneesParents(),
        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,
          animation: false,
          scales: { x: { stacked: true }, y: { stacked: true } },
          plugins: { legend: { position: 'bottom' }, tooltip: { callbacks: { label: infobulleJH } }, datalabels: { display: false } },
        },
      });
      graphiques.categories = creerCamembert(Chart, carteCategories.canvas, () => donneesCategories(repartitionAffichee()), repartitionAffichee);
    }

    // --- Rendu ---
    function rendreTuiles() {
      for (const [cle, valeur] of Object.entries(modele.tuiles)) tuiles.valeurs[cle].textContent = valeur;
      for (const c of modele.categories) {
        const tuile = boutonsCategories.get(c.rang);
        if (!tuile) continue;
        tuile.valeur.textContent = c.valeur;
        tuile.bouton.setAttribute('aria-expanded', c.ouvert ? 'true' : 'false');
      }
    }

    function enteteMois(mois) {
      return mois.map((m) => cellule('th', libelleMois(m), { scope: 'col', class: 'nombre', 'data-mois': m }));
    }

    function rendrePanneau(c) {
      const p = c.panneau;
      const exportPanneau = exporteur.tableau(creer(document, 'h3', {}, p.titre), () => exportPanneauCategorie(p));
      const conteneur = creer(document, 'section', { class: 'carte panneau', 'data-panneau': String(c.rang), 'data-exportable': `panneau-${c.rang}` }, exportPanneau.tete, exportPanneau.message);
      if (p.alerte) conteneur.appendChild(texte('message-alerte', { role: 'alert' }, p.alerte));
      if (p.message) {
        conteneur.appendChild(texte('legende-graphique', {}, p.message));
        return conteneur;
      }
      const moisTd = (l) => p.mois.map((m) => cellule('td', l.mois[m], { class: 'nombre' }));
      const nombre = (v) => cellule('td', formaterJH(v), { class: 'nombre' });
      const corps = creer(document, 'tbody', {});
      let entetes;
      if (p.groupes) {
        entetes = [cellule('th', 'Code', { scope: 'col' }), cellule('th', 'Projet', { scope: 'col' }), cellule('th', 'Total JH', { scope: 'col', class: 'nombre' })];
        for (const groupe of p.groupes) {
          const td = cellule('td', groupe.libelle, { colspan: String(3 + p.mois.length) });
          td.style.backgroundColor = groupe.fond;
          td.style.color = groupe.texte;
          corps.appendChild(creer(document, 'tr', { class: 'groupe-categorie' }, td));
          for (const l of groupe.lignes) {
            corps.appendChild(creer(document, 'tr', { class: 'ligne-panneau', 'data-ligne-panneau': true, 'data-cle': l.cle }, cellule('td', l.code), cellule('td', l.projet), nombre(l.total), ...moisTd(l)));
          }
        }
      } else {
        entetes = [cellule('th', 'Activité', { scope: 'col' }), cellule('th', 'Regroupement', { scope: 'col' }), cellule('th', 'Total JH', { scope: 'col', class: 'nombre' })];
        for (const l of p.lignes) {
          corps.appendChild(creer(document, 'tr', { class: 'ligne-panneau', 'data-ligne-panneau': true, 'data-cle': l.cle }, cellule('td', l.activite), cellule('td', l.regroupement), nombre(l.total), ...moisTd(l)));
        }
      }
      conteneur.appendChild(
        creer(
          document,
          'div',
          { class: 'tableau-defilant' },
          creer(document, 'table', { class: 'tableau-detail tableau-panneau' }, creer(document, 'thead', {}, creer(document, 'tr', {}, ...entetes, ...enteteMois(p.mois))), corps),
        ),
      );
      return conteneur;
    }

    function rendreTableau() {
      const mois = modele.tableau.mois;
      const largeur = 5 + mois.length;
      const corps = creer(document, 'tbody', {});
      if (modele.tableau.alerte) corps.appendChild(ligneMessage(modele.tableau.alerte, 'alerte', largeur));
      if (modele.tableau.message) corps.appendChild(ligneMessage(modele.tableau.message, 'vide', largeur));
      for (const bloc of modele.tableau.blocs) {
        const tr = creer(
          document,
          'tr',
          { class: 'niveau-1 bloc-cdv', 'data-niveau': '1', 'data-cle': bloc.cle, 'aria-expanded': bloc.deplie ? 'true' : 'false', tabindex: '0' },
          creer(document, 'td', { colspan: String(largeur) }, chevron(bloc.deplie), creer(document, 'span', { class: 'libelle' }, bloc.libelle), creer(document, 'span', { class: 'resume' }, bloc.resume)),
        );
        tr.style.backgroundColor = bloc.fond;
        tr.style.color = bloc.texte;
        corps.appendChild(tr);
        if (!bloc.activites) continue;
        if (bloc.alerte) corps.appendChild(ligneMessage(bloc.alerte, 'alerte', largeur));
        corps.appendChild(
          creer(
            document,
            'tr',
            { class: 'entete-niveau', 'data-entete': '2' },
            ...[['Activité'], ['Objet de coût'], ['JH interne', 'nombre'], ['JH AT', 'nombre'], ['Total JH', 'nombre']].map(([e, c]) => cellule('th', e, { scope: 'col', class: c || null })),
            ...enteteMois(mois),
          ),
        );
        for (const a of bloc.activites) {
          corps.appendChild(
            creer(
              document,
              'tr',
              { class: 'niveau-2', 'data-niveau': '2', 'data-cle': a.cle, 'data-parent': bloc.cle },
              cellule('td', a.activite),
              cellule('td', a.objet_cout),
              cellule('td', formaterJH(a.jh_interne), { class: 'nombre' }),
              cellule('td', formaterJH(a.jh_at), { class: 'nombre' }),
              cellule('td', formaterJH(a.total), { class: 'nombre' }),
              ...mois.map((m) => cellule('td', a.mois[m], { class: 'nombre' })),
            ),
          );
        }
      }
      tableau.replaceChildren(corps);
    }

    /** Ne garde ouverts que les panneaux et dépliés que les blocs qui existent encore (SPEC-0008 section 7). */
    function elaguer() {
      if (!modele.tableau) return;
      const rangs = new Set(modele.categories.map((c) => c.rang));
      const blocs = new Set(modele.tableau.blocs.map((b) => b.cle));
      etat = { ...etat, panneaux: etat.panneaux.filter((r) => rangs.has(r)), deplies: etat.deplies.filter((p) => blocs.has(p)) };
    }

    function rendre() {
      modele = modeleCollaborateur(donnees, etat, moteur);
      elaguer();
      if (listeCollaborateur) listeCollaborateur.value = etat.collaborateur === null ? '' : etat.collaborateur;
      listePeriode.value = etat.periode === null ? '' : etat.periode;
      indication.textContent = modele.indication;
      if (boutonRetour) boutonRetour.hidden = !modele.retour_prestataire;
      // L'invitation est retirée du document, et non masquée : son texte ne doit rester dans aucun élément affiché.
      if (modele.message && !invitation.parentNode) indication.after(invitation);
      if (!modele.message) invitation.remove();
      fiche.hidden = !modele.tuiles;
      if (!modele.tuiles) return;
      rendreTuiles();
      zonePanneaux.replaceChildren(...modele.categories.filter((c) => c.panneau).map(rendrePanneau));
      rendreTableau();
      carteParents.canvas.parentNode.style.height = hauteurBarres(modele.parents.barres.length);
      mettreAJourDonnees(graphiques.evolution, donneesEvolutionMensuelle(modele.evolution));
      mettreAJourDonnees(graphiques.parents, donneesParents());
      mettreAJourDonnees(graphiques.categories, donneesCategories(modele.repartition));
    }

    // --- Interactions ---
    if (listeCollaborateur) {
      listeCollaborateur.addEventListener('change', () => {
        etat = { ...etat, collaborateur: valeurListe(listeCollaborateur), provenance: null };
        rendre();
      });
    }
    listePeriode.addEventListener('change', () => {
      etat = { ...etat, periode: valeurListe(listePeriode) };
      rendre();
    });
    for (const [rang, { bouton }] of boutonsCategories) {
      bouton.addEventListener('click', () => {
        etat = { ...etat, panneaux: etat.panneaux.includes(rang) ? etat.panneaux.filter((r) => r !== rang) : [...etat.panneaux, rang] };
        rendre();
      });
    }
    brancherActivation(tableau, (cible) => {
      const tr = cible.closest('tr[data-niveau="1"]');
      if (!tr) return;
      const parent = tr.getAttribute('data-cle');
      etat = { ...etat, deplies: etat.deplies.includes(parent) ? etat.deplies.filter((p) => p !== parent) : [...etat.deplies, parent] };
      rendre();
    });
    if (boutonRetour) boutonRetour.addEventListener('click', () => ouvrirVue('prestataire'));

    /** Arrivée depuis une autre vue (ECR-006 RN-6) : collaborateur, période et provenance transmis ; le reste est gardé. */
    function recevoir(transmis) {
      etat = {
        ...etat,
        collaborateur: transmis && transmis.collaborateur !== undefined ? transmis.collaborateur : null,
        periode: transmis && transmis.periode !== undefined ? transmis.periode : null,
        provenance: transmis && transmis.provenance === 'prestataire' ? 'prestataire' : null,
      };
      rendre();
    }

    function redessinerGraphiques() {
      for (const graphique of Object.values(graphiques)) graphique.update();
    }

    function monter() {
      creerGraphiques();
      rendre();
    }

    return { element: racineVue, monter, recevoir, redessinerGraphiques };
  }

  /** Vue Prestataire (ECR-007) : le personnel externe, version nominative seulement. */
  function creerVuePrestataire(document, donnees, dependances) {
    const { moteur, Chart } = dependances;
    const ouvrirVue = typeof dependances.ouvrirVue === 'function' ? dependances.ouvrirVue : () => {};
    let etat = etatInitialPrestataire();
    let modele = modelePrestataire(donnees, etat, moteur);
    const exporteur = creerExporteur(document, donnees, dependances, () =>
      filtresActifs(etat, etatInitialPrestataire(), [
        ['periode', 'Période', modele.filtres.periode],
        ['pole', 'Pôle OGUR', modele.filtres.pole],
        ['regroupements', 'Regroupements', optionsDeChoix(CHOIX_REGROUPEMENTS)],
      ]),
    );
    const { cellule, ligneMessage } = outilsTableau(document);

    const racineVue = creer(document, 'section', { class: 'vue', 'data-vue-contenu': 'prestataire', 'aria-labelledby': 'titre-vue-prestataire' });
    racineVue.appendChild(creer(document, 'h2', { id: 'titre-vue-prestataire', class: 'titre-vue' }, 'Vue Prestataire'));

    const listePeriode = creerListe(document, 'prestataire-filtre-periode', 'periode', modele.filtres.periode);
    const listePole = creerListe(document, 'prestataire-filtre-pole', 'pole', modele.filtres.pole);
    const boutons = creerBoutons(document, 'regroupements', CHOIX_REGROUPEMENTS, etat.regroupements);
    const indication = creer(document, 'p', { class: 'indication', 'data-indication': true });
    racineVue.append(
      creer(document, 'div', { class: 'filtres' }, filtreListe(document, listePeriode, 'Période'), filtreListe(document, listePole, 'Pôle OGUR'), filtreBoutons(document, 'Regroupements', boutons)),
      indication,
    );

    const tuiles = creerTuiles(document, [['prestataires', 'Prestataires distincts'], ['total_jh', 'Total JH'], ['projets_suivis', 'Projets suivis'], ['part_departement', 'Part du département']]);
    racineVue.appendChild(tuiles.element);

    const carteParents = creerCarte(document, 'Répartition par regroupement', 'parents_prestataire', 'carte-parents', exporteur);
    const carteGroupes = creerCarte(document, "Répartition par groupe d'activité", 'groupes_prestataire', 'carte-groupes', exporteur);
    const carteCategories = creerCarte(document, 'Répartition Projets / Activités projets terminés / Autres activités', 'categories_prestataire', 'carte-groupes', exporteur);
    const carteEvolution = creerCarte(document, 'Évolution mensuelle', 'evolution_prestataire', 'carte-evolution', exporteur);
    racineVue.appendChild(creer(document, 'div', { class: 'graphiques' }, carteParents.element, carteGroupes.element, carteCategories.element, carteEvolution.element));

    const tableauDetail = creer(document, 'table', { class: 'tableau-detail tableau-prestataires' });
    const tableauCroisement = creer(document, 'table', { class: 'tableau-detail tableau-croisement' });
    const exportDetail = exporteur.tableau(creer(document, 'h3', {}, 'Détail par prestataire'), () => exportPrestataire(modele));
    racineVue.append(
      creer(
        document,
        'section',
        { class: 'carte carte-tableau', 'data-section': 'detail_prestataires', 'data-exportable': 'detail' },
        exportDetail.tete,
        exportDetail.message,
        creer(document, 'div', { class: 'tableau-defilant' }, tableauDetail),
      ),
      creer(document, 'section', { class: 'carte carte-tableau', 'data-section': 'croisement' }, creer(document, 'h3', {}, 'Croisement prestataire × projet'), creer(document, 'div', { class: 'tableau-defilant' }, tableauCroisement)),
    );

    // --- Graphiques Chart.js ---
    const graphiques = {};

    function donneesParents() {
      const barres = modele.parents.barres;
      return { labels: barres.map((b) => b.parent), datasets: [{ label: 'Total JH', data: barres.map((b) => b.total), backgroundColor: barres.map((b) => b.hex) }] };
    }

    function donneesGroupes() {
      const parts = modele.groupes.parts;
      return { labels: parts.map((p) => p.groupe), datasets: [{ data: parts.map((p) => p.total), backgroundColor: parts.map((p) => p.couleur), borderWidth: 1 }] };
    }

    function creerGraphiques() {
      graphiques.parents = new Chart(carteParents.canvas, {
        type: 'bar',
        data: donneesParents(),
        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,
          animation: false,
          plugins: {
            // Une seule série aux couleurs des Parents : pastille neutre dans la légende, texte du thème.
            legend: { position: 'bottom', labels: { generateLabels: (chart) => [entreeLegende(Chart, 'Total JH', NEUTRE, 0, visibiliteSerie(chart, 0))] } },
            tooltip: { callbacks: { label: infobulleJH } },
            datalabels: { display: false },
          },
        },
      });
      graphiques.groupes = creerCamembert(Chart, carteGroupes.canvas, donneesGroupes, () => modele.groupes);
      graphiques.categories = creerCamembert(Chart, carteCategories.canvas, () => donneesCategories(modele.repartition), () => modele.repartition);
      graphiques.evolution = creerEvolution(Chart, carteEvolution.canvas, () => donneesEvolutionMensuelle(modele.evolution), () => modele.evolution);
    }

    // --- Rendu ---
    const COLONNES_DETAIL = [['nom', 'Prestataire', true], ['pole', 'Pôle OGUR', true], ['rattachement', 'CDV / rattachement principal', false], ['projets', 'Nombre de projets', true], ['total', 'JH', true]];
    const NUMERIQUES = ['projets', 'total'];
    const COLONNES_CROISEMENT = [['code', 'Code'], ['projet', 'Projet'], ['rattachement', 'CDV / rattachement'], ['total', 'Total JH'], ['jh_prestataires', 'JH prestataires'], ['part', 'Part prestataires']];

    function enteteDetail(colonne, libelle, triable) {
      const classe = NUMERIQUES.includes(colonne) ? 'nombre' : null;
      if (!triable) return cellule('th', libelle, { scope: 'col', 'data-colonne': colonne });
      const tri = etat.tri && etat.tri.colonne ? etat.tri : { colonne: 'total', sens: 'desc' };
      return cellule('th', libelle, {
        scope: 'col',
        class: classe ? `triable ${classe}` : 'triable',
        tabindex: '0',
        'data-colonne': colonne,
        'data-tri': colonne,
        'aria-sort': tri.colonne === colonne ? (tri.sens === 'asc' ? 'ascending' : 'descending') : 'none',
      });
    }

    function rendreDetail() {
      const d = modele.detail;
      const corps = creer(document, 'tbody', {});
      if (d.alerte) corps.appendChild(ligneMessage(d.alerte, 'alerte', COLONNES_DETAIL.length));
      if (d.message) corps.appendChild(ligneMessage(d.message, 'vide', COLONNES_DETAIL.length));
      for (const l of d.lignes) {
        const lien = creer(document, 'button', { type: 'button', class: 'lien-fiche', 'data-ouvrir-fiche': l.id_collaborateur, title: 'Ouvrir la fiche collaborateur' }, l.nom, creer(document, 'span', { class: 'fleche', 'aria-hidden': 'true' }, ' →'));
        corps.appendChild(
          creer(
            document,
            'tr',
            { 'data-prestataire': l.id_collaborateur },
            creer(document, 'td', { 'data-colonne': 'nom' }, lien),
            cellule('td', l.pole, { 'data-colonne': 'pole' }),
            cellule('td', l.rattachement, { 'data-colonne': 'rattachement' }),
            cellule('td', formaterEntier(l.projets), { class: 'nombre', 'data-colonne': 'projets' }),
            cellule('td', formaterJH(l.total), { class: 'nombre', 'data-colonne': 'total' }),
          ),
        );
      }
      tableauDetail.replaceChildren(creer(document, 'thead', {}, creer(document, 'tr', {}, ...COLONNES_DETAIL.map(([c, l, t]) => enteteDetail(c, l, t)))), corps);
    }

    function rendreCroisement() {
      const c = modele.croisement;
      const corps = creer(document, 'tbody', {});
      if (c.message) corps.appendChild(ligneMessage(c.message, 'vide', COLONNES_CROISEMENT.length));
      for (const l of c.lignes) {
        corps.appendChild(
          creer(
            document,
            'tr',
            { 'data-projet': l.cle },
            cellule('td', l.code, { 'data-colonne': 'code' }),
            cellule('td', l.projet, { class: 'tronque', 'data-colonne': 'projet', title: l.projet }),
            cellule('td', l.rattachement, { class: 'tronque', 'data-colonne': 'rattachement', title: l.rattachement }),
            cellule('td', formaterJH(l.total), { class: 'nombre', 'data-colonne': 'total' }),
            cellule('td', formaterJH(l.jh_prestataires), { class: 'nombre', 'data-colonne': 'jh_prestataires' }),
            cellule('td', l.part, { class: 'nombre', 'data-colonne': 'part' }),
          ),
        );
      }
      const entetes = COLONNES_CROISEMENT.map(([colonne, libelle]) => cellule('th', libelle, { scope: 'col', class: ['total', 'jh_prestataires', 'part'].includes(colonne) ? 'nombre' : null, 'data-colonne': colonne }));
      tableauCroisement.replaceChildren(creer(document, 'thead', {}, creer(document, 'tr', {}, ...entetes)), corps);
    }

    function rendre() {
      modele = modelePrestataire(donnees, etat, moteur);
      listePeriode.value = etat.periode === null ? '' : etat.periode;
      listePole.value = etat.pole === null ? '' : etat.pole;
      marquerBoutons(boutons, 'regroupements', etat.regroupements);
      indication.textContent = modele.indication;
      for (const [cle, valeur] of Object.entries(modele.tuiles)) tuiles.valeurs[cle].textContent = valeur;
      carteParents.canvas.parentNode.style.height = hauteurBarres(modele.parents.barres.length);
      rendreDetail();
      rendreCroisement();
      if (!graphiques.parents) return;
      mettreAJourDonnees(graphiques.parents, donneesParents());
      mettreAJourDonnees(graphiques.groupes, donneesGroupes());
      mettreAJourDonnees(graphiques.categories, donneesCategories(modele.repartition));
      mettreAJourDonnees(graphiques.evolution, donneesEvolutionMensuelle(modele.evolution));
    }

    // --- Interactions ---
    for (const [liste, cle] of [[listePeriode, 'periode'], [listePole, 'pole']]) {
      liste.addEventListener('change', () => {
        etat = { ...etat, [cle]: valeurListe(liste) };
        rendre();
      });
    }
    for (const bouton of boutons) {
      bouton.addEventListener('click', () => {
        const regroupements = bouton.getAttribute('data-regroupements');
        if (regroupements === etat.regroupements) return;
        etat = { ...etat, regroupements };
        rendre();
      });
    }
    brancherActivation(tableauDetail, (cible) => {
      const lien = cible.closest('[data-ouvrir-fiche]');
      if (lien) {
        // ECR-007 RN-4 : la fiche reçoit le prestataire et la période ; la Vue Prestataire garde son état.
        ouvrirVue('collaborateur', { collaborateur: lien.getAttribute('data-ouvrir-fiche'), periode: etat.periode, provenance: 'prestataire' });
        return;
      }
      const enTete = cible.closest('th[data-tri]');
      if (!enTete) return;
      const colonne = enTete.getAttribute('data-tri');
      const actuel = etat.tri && etat.tri.colonne ? etat.tri : { colonne: 'total', sens: 'desc' };
      const sens = actuel.colonne === colonne ? (actuel.sens === 'asc' ? 'desc' : 'asc') : NUMERIQUES.includes(colonne) ? 'desc' : 'asc';
      etat = { ...etat, tri: { colonne, sens } };
      rendre();
    });

    function monter() {
      rendre();
      creerGraphiques();
    }

    function redessinerGraphiques() {
      for (const graphique of Object.values(graphiques)) graphique.update();
    }

    return { element: racineVue, monter, redessinerGraphiques };
  }

  // Vues de la navigation, dans l'ordre (ECR-001, donnée `vues`) ; `nominative` : absente de la page publique,
  // jamais construite (ADR-0004, SPEC-0008 section 1).
  const VUES = [
    { nom: 'departement', libelle: 'Vue Département', creer: creerVueDepartement },
    { nom: 'cdv', libelle: 'Vue CDV', creer: creerVueCdv },
    { nom: 'projet', libelle: 'Vue Projet', creer: creerVueProjet },
    { nom: 'obc', libelle: 'Vue OBC', creer: creerVueObc },
    { nom: 'collaborateur', libelle: 'Vue Collaborateur', creer: creerVueCollaborateur, nominative: true },
    { nom: 'prestataire', libelle: 'Vue Prestataire', creer: creerVuePrestataire, nominative: true },
  ];

  // Page individuelle (SPEC-0012 section 4, ECR-008) : identifiant fixe posé sur les lignes du titulaire pour la
  // Vue Collaborateur réutilisée ; le bloc n'en contient aucun.
  const ID_TITULAIRE = 'titulaire';
  const MESSAGE_EQUIPE_NON_DIFFUSEE = 'Les indicateurs de l’équipe ne sont pas diffusés : elle compte moins de 3 collaborateurs.';

  /**
   * « Mon équipe » (SPEC-0012 section 5) : la Vue Département publique, pôle fixé à celui du titulaire, sans filtre
   * Pôle ; si ce pôle n'a aucune ligne sous son code dans la table publique (jamais publié), le seul message.
   */
  function creerVueEquipe(document, donnees, dependances, pole) {
    const diffusee = pole !== '' && pole !== AUTRES_POLES && dependances.moteur.agreger(donnees.table, { filtres: { pole }, regrouper: ['annee_mois'] }).groupes.length > 0;
    if (diffusee) return creerVueDepartement(document, donnees, dependances, { nom: 'mon_equipe', titre: 'Mon équipe', poleFixe: pole, sansPole: true, sansExport: true });
    const element = creer(
      document,
      'section',
      { class: 'vue', 'data-vue-contenu': 'mon_equipe', 'aria-labelledby': 'titre-vue-mon_equipe' },
      creer(document, 'h2', { id: 'titre-vue-mon_equipe', class: 'titre-vue' }, 'Mon équipe'),
      creer(document, 'p', { class: 'message-etat', 'data-equipe-non-diffusee': true }, MESSAGE_EQUIPE_NON_DIFFUSEE),
    );
    return { element, monter() {}, redessinerGraphiques() {} };
  }

  /**
   * Vues de la page individuelle, dans l'ordre (ECR-008, donnée `vues`) : « Mes indicateurs » sur les lignes du
   * titulaire et tous les mois de la table de faits ; « Mon équipe » et « Notre département » sur la composition
   * publique, comme la Vue Département de la page publique. Aucune n'a de bouton d'export.
   */
  function vuesIndividuelles(donnees) {
    const meta = donnees.meta;
    const titulaire = {
      ...donnees,
      table: donnees.table.map((l) => ({ ...l, id_collaborateur: ID_TITULAIRE, nom: meta.titulaire })),
      mois_table: meta.mois_table,
    };
    const publiques = { version: 'public', meta, table: donnees.table_publique, effectifs: donnees.effectifs, indicateurs: {}, budget_obc: [], postes_obc: [], categories: [] };
    return [
      {
        nom: 'mes_indicateurs',
        libelle: 'Mes indicateurs',
        creer: (document, _, dependances) => creerVueCollaborateur(document, titulaire, dependances, { nom: 'mes_indicateurs', titre: 'Mes indicateurs', titulaire: ID_TITULAIRE, sansExport: true }),
      },
      {
        nom: 'mon_equipe',
        libelle: 'Mon équipe',
        creer: (document, _, dependances) => creerVueEquipe(document, publiques, dependances, meta.pole_titulaire),
      },
      {
        nom: 'notre_departement',
        libelle: 'Notre département',
        creer: (document, _, dependances) => creerVueDepartement(document, publiques, dependances, { nom: 'notre_departement', titre: 'Notre département', sansPole: true, sansExport: true }),
      },
    ];
  }

  /**
   * Navigation entre les vues (ECR-001 RN-1 et RN-2, ECR-008 RN-1 et RN-2) : la première vue à l'ouverture ;
   * une vue est construite à sa première visite, puis seulement masquée quand on en sort, pour retrouver ses
   * filtres, dépliages et tris quand on y revient.
   */
  function monterNavigation(document, application, donnees, dependances) {
    const vues = {};
    let active = null;
    // Page publique : les vues nominatives n'ont ni entrée ni élément, et ne sont jamais construites.
    const disponibles =
      donnees.version === VERSION_INDIVIDUELLE ? vuesIndividuelles(donnees) : VUES.filter((v) => !v.nominative || donnees.version === 'nominatif');
    const constructeurs = dependances.constructeursVues || {};
    const entrees = disponibles.map(({ nom, libelle }) => creer(document, 'button', { type: 'button', class: 'entree-navigation', 'data-vue': nom }, libelle));
    const navigation = creer(document, 'nav', { class: 'navigation', 'aria-label': 'Vues' }, ...entrees);
    application.replaceChildren(navigation);
    const dependancesVues = { ...dependances, ouvrirVue: (nom, transmis) => executer(() => ouvrir(nom, transmis)) };

    /** Même état que RN-5 si la construction ou le rendu d'une vue échoue : aucune vue, même partielle. */
    function executer(action) {
      try {
        action();
      } catch (erreur) {
        afficherIllisible(document, application);
        throw erreur;
      }
    }

    function afficher(nom) {
      if (nom === active) return;
      let vue = vues[nom];
      if (!vue) {
        const definition = disponibles.find((v) => v.nom === nom);
        const construire = typeof constructeurs[nom] === 'function' ? constructeurs[nom] : definition.creer;
        vue = construire(document, donnees, dependancesVues);
        vues[nom] = vue;
        application.appendChild(vue.element);
        vue.monter();
      }
      if (active !== null) vues[active].element.hidden = true;
      vue.element.hidden = false;
      for (const entree of entrees) {
        if (entree.getAttribute('data-vue') === nom) entree.setAttribute('aria-current', 'page');
        else entree.removeAttribute('aria-current');
      }
      active = nom;
    }

    /**
     * ECR-001 RN-6 : une vue en ouvre une autre en lui transmettant un état (`transmis`) ; la vue cible devient
     * la vue active et garde le reste de son état, la vue d'origine est masquée et garde le sien.
     */
    function ouvrir(nom, transmis) {
      if (!disponibles.some((v) => v.nom === nom)) return;
      afficher(nom);
      if (transmis !== undefined && typeof vues[nom].recevoir === 'function') vues[nom].recevoir(transmis);
    }

    entrees.forEach((entree) => {
      entree.addEventListener('click', () => executer(() => afficher(entree.getAttribute('data-vue'))));
    });
    afficher(disponibles[0].nom);
    return () => {
      for (const vue of Object.values(vues)) vue.redessinerGraphiques();
    };
  }

  /** Lit #donnees, décode, puis rend la navigation et la Vue Département dans #application (ECR-001). */
  function demarrer(document, dependances) {
    const application = document.getElementById('application');
    if (!application) return null;
    let donnees;
    try {
      const bloc = document.getElementById('donnees');
      if (!bloc) throw illisible('absent');
      donnees = decoder(bloc.textContent);
    } catch (erreur) {
      // ECR-001 RN-3 : état « données illisibles », aucune vue affichée.
      afficherIllisible(document, application);
      return null;
    }
    try {
      const { Chart, ChartDataLabels } = dependances;
      if (ChartDataLabels && typeof Chart.register === 'function') Chart.register(ChartDataLabels);
      optionsGraphiques(Chart, document);
      remplirEntete(document, donnees);
      remplirPied(document, donnees);

      const redessiner = monterNavigation(document, application, donnees, dependances);
      suivreTheme(dependances.Chart, document, redessiner);
    } catch (erreur) {
      // ECR-001 RN-5 : même état que des données illisibles, sans vue même partielle ; l'erreur est
      // relancée pour rester visible dans la console du navigateur.
      afficherIllisible(document, application);
      throw erreur;
    }
    return { donnees };
  }

  const AffichageIndicateurs = {
    decoder,
    decoderTable,
    formaterJH,
    formaterEntier,
    formaterPart,
    libelleMois,
    couleurCdv,
    couleurGroupe,
    contrasteTexte,
    etatInitialDepartement,
    modeleDepartement,
    cibleBarre,
    etatInitialCdv,
    modeleCdv,
    ciblePart,
    cibleBarreCdv,
    etatInitialProjet,
    modeleProjet,
    etatInitialObc,
    modeleObc,
    etatInitialCollaborateur,
    modeleCollaborateur,
    etatInitialPrestataire,
    modelePrestataire,
    demarrer,
    COULEURS_THEME_CLAIR,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = AffichageIndicateurs;
  } else {
    racine.AffichageIndicateurs = AffichageIndicateurs;
    if (racine.document && racine.MoteurIndicateurs && racine.Chart) {
      demarrer(racine.document, { moteur: racine.MoteurIndicateurs, Chart: racine.Chart, ChartDataLabels: racine.ChartDataLabels, horloge: racine });
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
