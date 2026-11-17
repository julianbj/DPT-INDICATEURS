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

  const COLONNES_REQUISES = ['annee_mois', 'pole', 'parent', 'cdv', 'groupe_activite', 'categorie', 'activite', 'libelle_activite', 'objet_cout', 'code_projet', 'socle', 'cle_projet', 'jh_interne', 'jh_at', 'regroupement_departement', 'ordre_regroupement', 'ordre_parent'];
  const COLONNES_NOMINATIVES = ['id_collaborateur', 'nom'];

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

  /** Bloc de données (texte JSON) → { version, meta, table, effectifs, indicateurs, budget_obc }. */
  function decoder(texte) {
    if (typeof texte !== 'string') throw illisible('absent');
    const brut = JSON.parse(texte);
    if (!estObjet(brut)) throw illisible('racine');
    if (brut.version !== 'nominatif' && brut.version !== 'public') throw illisible('version');
    if (!estObjet(brut.meta)) throw illisible('métadonnées');
    const table = decoderTable(brut.table);
    const requises = brut.version === 'nominatif' ? [...COLONNES_REQUISES, ...COLONNES_NOMINATIVES] : COLONNES_REQUISES;
    for (const c of requises) {
      if (!brut.table.colonnes.includes(c)) throw illisible('colonne absente');
    }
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
   * publique, pôle choisi en cumul).
   */
  function filtresCommuns(agreger, publique, etat) {
    const periode = etat.periode === undefined ? null : etat.periode;
    const pole = etat.pole === undefined ? null : etat.pole;
    const mois = distinctsNonVides(agreger({ regrouper: ['annee_mois'] }).groupes).sort();
    const polesPresents = distinctsNonVides(agreger({ regrouper: ['pole'] }).groupes);
    const poles = polesPresents.filter((p) => !publique || p !== AUTRES_POLES).sort(comparerPoles);
    if (publique && polesPresents.includes(AUTRES_POLES)) poles.push(AUTRES_POLES);
    const valeursCdv = agreger({ regrouper: ['cdv'] }).groupes.map((g) => g.cle[0]).filter((v) => v !== null && v !== undefined);

    const base = {};
    if (periode !== null) base.annee_mois = periode;
    if (pole !== null) base.pole = pole;

    let mention = null;
    if (publique && periode === null && pole !== null) {
      const publies = distinctsNonVides(agreger({ filtres: { pole }, regrouper: ['annee_mois'] }).groupes).sort();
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
      options: {
        periode: [{ valeur: null, libelle: 'Tous les mois (cumulé)' }, ...mois.map((m) => ({ valeur: m, libelle: libelleMois(m) }))],
        pole: [{ valeur: null, libelle: 'Tous les pôles OGUR' }, ...poles.map((p) => ({ valeur: p, libelle: p }))],
      },
    };
  }

  function modeleDepartement(donnees, etat, moteur) {
    const table = donnees.table;
    const publique = donnees.version === 'public';
    const agreger = (requete) => moteur.agreger(table, requete);
    const { regroupements, parents, noms } = reperes(table);
    const { periode, pole, mois, valeursCdv, base, mention, options } = filtresCommuns(agreger, publique, etat);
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
    const parGroupe = agreger({ filtres: base, regrouper: ['groupe_activite'] });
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
      groupes: { parts, total: totalGroupes },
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
        indication_repartition: `Les regroupements transverses ne sont pas comptés ici (100% = les 9 CDV numérotées) — périmètre : ${libellePerimetre.toLowerCase()}.`,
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
  }

  /** Version publique : « Mois non publiés : … » dans l'en-tête, si la liste n'est pas vide (ECR-001, ADR-0006). */
  function afficherMoisNonPublies(document, donnees, sousTitre) {
    const mois = donnees.version === 'public' && Array.isArray(donnees.meta.mois_non_publies) ? donnees.meta.mois_non_publies : [];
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

  function creerCarte(document, titre, nom, classe) {
    const canvas = creer(document, 'canvas', { 'data-graphique': nom, role: 'img', 'aria-label': titre });
    const entete = creer(document, 'h3', {}, titre);
    const element = creer(document, 'div', { class: `carte ${classe}` }, entete, creer(document, 'div', { class: 'graphique-cadre' }, canvas));
    return { element, canvas, titre: entete };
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

  /** Vue Département : construit ses nœuds une fois, puis les met à jour à chaque changement d'état. */
  function creerVueDepartement(document, donnees, dependances) {
    const { moteur, Chart, horloge } = dependances;
    const publique = donnees.version === 'public';
    let etat = etatInitialDepartement();
    let modele = modeleDepartement(donnees, etat, moteur);
    const outils = outilsTableau(document);
    const { cellule, ligneMessage, chevron } = outils;
    const enteteTriable = (niveau, colonne, libelle) => outils.enteteTriable(etat, niveau, colonne, libelle);

    const racineVue = creer(document, 'section', { class: 'vue', 'data-vue-contenu': 'departement', 'aria-labelledby': 'titre-vue-departement' });
    racineVue.appendChild(creer(document, 'h2', { id: 'titre-vue-departement', class: 'titre-vue' }, 'Vue Département'));

    // Filtres
    const listePeriode = creerListe(document, 'filtre-periode', 'periode', modele.filtres.periode);
    const listePole = creerListe(document, 'filtre-pole', 'pole', modele.filtres.pole);
    const boutons = creerBoutons(document, 'perimetre', [['tous', 'Tous'], ['cdv', 'CDV (1-9)'], ['hors_cdv', 'Hors CDV']], etat.perimetre);
    const indication = creer(document, 'p', { class: 'indication', 'data-indication': true });
    const mention = creer(document, 'p', { class: 'indication mention', 'data-mention-cumul': true, hidden: true });
    racineVue.appendChild(
      creer(
        document,
        'div',
        { class: 'filtres' },
        filtreListe(document, listePeriode, 'Période'),
        filtreListe(document, listePole, 'Pôle OGUR'),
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
    const carte = (titre, nom, classe) => creerCarte(document, titre, nom, classe);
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
    racineVue.appendChild(
      creer(
        document,
        'section',
        { class: 'carte carte-tableau', 'data-section': 'detail' },
        creer(document, 'h3', {}, 'Détail par regroupement (Parent)'),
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
      listePole.value = etat.pole === null ? '' : etat.pole;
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
            { 'data-collaborateur': c.id_collaborateur },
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
      modele = modeleDepartement(donnees, etat, moteur);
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
    listePeriode.addEventListener('change', () => {
      etat = { ...etat, periode: valeurListe(listePeriode) };
      rendre(TOUT);
    });
    listePole.addEventListener('change', () => {
      etat = { ...etat, pole: valeurListe(listePole) };
      rendre(TOUT);
    });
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
    const outils = outilsTableau(document);
    const { cellule, ligneMessage, chevron } = outils;

    const racineVue = creer(document, 'section', { class: 'vue', 'data-vue-contenu': 'cdv', 'aria-labelledby': 'titre-vue-cdv' });
    racineVue.appendChild(creer(document, 'h2', { id: 'titre-vue-cdv', class: 'titre-vue' }, 'Vue CDV'));

    // Filtres
    const listePeriode = creerListe(document, 'cdv-filtre-periode', 'periode', modele.filtres.periode);
    const listePole = creerListe(document, 'cdv-filtre-pole', 'pole', modele.filtres.pole);
    const boutonsPerimetre = creerBoutons(document, 'perimetre', Object.entries(PERIMETRES_CDV).map(([valeur, p]) => [valeur, p.libelle]), etat.perimetre);
    const boutonsRegroupements = creerBoutons(document, 'regroupements', [['tous', 'Tous'], ['cdv', 'CDV (1-9)'], ['hors_cdv', 'Hors CDV']], etat.regroupements);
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
    const carteBarres = creerCarte(document, 'JH par CDV', 'jh_par_cdv', 'carte-parents');
    const messageBarre = texte('message-barre', { role: 'status', hidden: true });
    carteBarres.element.appendChild(messageBarre);
    const carteRepartition = creerCarte(document, 'Répartition des JH entre les 9 CDV', 'repartition_cdv', 'carte-groupes');
    const legendeRepartition = texte('total-graphique');
    const contexteRepartition = texte('legende-graphique');
    const indicationRepartition = texte('indication');
    const messagePart = texte('message-barre', { role: 'status', hidden: true });
    carteRepartition.element.append(legendeRepartition, contexteRepartition, messagePart, indicationRepartition);
    const carteFocus = creerCarte(document, 'Focus CDV 8', 'focus_cdv8', 'carte-focus');
    const messageFocus = texte('legende-graphique', { hidden: true });
    const indicationFocus = texte('indication');
    carteFocus.element.append(messageFocus, indicationFocus);
    const carteEvolution = creerCarte(document, 'Évolution des CDV', 'evolution_cdv', 'carte-evolution');
    const indicationEvolution = texte('indication');
    carteEvolution.element.appendChild(indicationEvolution);
    racineVue.appendChild(creer(document, 'div', { class: 'graphiques' }, carteBarres.element, carteRepartition.element, carteFocus.element, carteEvolution.element));

    // Détail par CDV
    const titreDetail = creer(document, 'h3', {});
    const indicationDetail = texte('indication');
    const tableau = creer(document, 'table', { class: 'tableau-detail tableau-cdv' });
    racineVue.appendChild(
      creer(document, 'section', { class: 'carte carte-tableau', 'data-section': 'detail-cdv' }, titreDetail, indicationDetail, creer(document, 'div', { class: 'tableau-defilant' }, tableau)),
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

  const VUES = [
    { nom: 'departement', libelle: 'Vue Département', creer: creerVueDepartement },
    { nom: 'cdv', libelle: 'Vue CDV', creer: creerVueCdv },
  ];

  /**
   * Navigation entre les vues (ECR-001 RN-1 et RN-2) : la Vue Département à l'ouverture ; une vue est
   * construite à sa première visite, puis seulement masquée quand on en sort, pour retrouver ses filtres,
   * dépliages et tris quand on y revient.
   */
  function monterNavigation(document, application, donnees, dependances) {
    const vues = {};
    let active = null;
    const entrees = VUES.map(({ nom, libelle }) => creer(document, 'button', { type: 'button', class: 'entree-navigation', 'data-vue': nom }, libelle));
    const navigation = creer(document, 'nav', { class: 'navigation', 'aria-label': 'Vues' }, ...entrees);
    application.replaceChildren(navigation);

    function afficher(nom) {
      if (nom === active) return;
      let vue = vues[nom];
      if (!vue) {
        vue = VUES.find((v) => v.nom === nom).creer(document, donnees, dependances);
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

    entrees.forEach((entree) => {
      entree.addEventListener('click', () => {
        try {
          afficher(entree.getAttribute('data-vue'));
        } catch (erreur) {
          // Même état que RN-5 si la construction d'une vue échoue : aucune vue, même partielle.
          afficherIllisible(document, application);
          throw erreur;
        }
      });
    });
    afficher(VUES[0].nom);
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
    demarrer,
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
