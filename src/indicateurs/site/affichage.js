'use strict';
// Affichage du site (SPEC-0003, SPEC-0004 ; fiches ECR-001 et ECR-002). Script classique, sans import ni
// export ES : variable globale AffichageIndicateurs dans la page, require sous Node (tests, ADR-0005).
//
// - SRV-012 : décodage du bloc de données ;
// - formats et couleurs (SPEC-0003 section 10), connus ici pour l'affichage seulement ;
// - modèle de la Vue Département : fonctions pures, le moteur d'agrégation (SRV-011) est injecté ;
// - couche DOM : crée des nœuds et pose du texte (textContent), jamais de balisage interprété (M-16) ;
//   les styles ne passent que par element.style (M-25).
//
// Aucune règle métier : la clé de regroupement et les rangs d'affichage sont calculés en Python
// (colonnes regroupement_departement, ordre_regroupement, ordre_parent).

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

  /** Couleur d'une CDV, indexée sur son numéro (palette CDV de style.css). */
  function couleurCdv(numero) {
    return `var(--cdv-${numero})`;
  }

  function hexCdv(numero) {
    return Number.isInteger(numero) && numero >= 1 && numero <= PALETTE_CDV.length ? PALETTE_CDV[numero - 1] : NEUTRE;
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

  const COLONNES_REQUISES = ['annee_mois', 'pole', 'parent', 'cdv', 'groupe_activite', 'categorie', 'activite', 'objet_cout', 'cle_projet', 'jh_interne', 'jh_at', 'regroupement_departement', 'ordre_regroupement', 'ordre_parent'];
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
      if (!parents.has(l.parent)) parents.set(l.parent, { regroupement: l.regroupement_departement, ordre: l.ordre_parent });
      if (l.id_collaborateur !== undefined) {
        const connu = noms.get(l.id_collaborateur);
        if (!connu || l.annee_mois >= connu.mois) noms.set(l.id_collaborateur, { mois: l.annee_mois, nom: l.nom });
      }
    }
    return { regroupements, parents, noms };
  }

  function modeleDepartement(donnees, etat, moteur) {
    const table = donnees.table;
    const publique = donnees.version === 'public';
    const agreger = (requete) => moteur.agreger(table, requete);
    const { regroupements, parents, noms } = reperes(table);
    const periode = etat.periode === undefined ? null : etat.periode;
    const pole = etat.pole === undefined ? null : etat.pole;

    // Filtres
    const mois = distinctsNonVides(agreger({ regrouper: ['annee_mois'] }).groupes).sort();
    const polesPresents = distinctsNonVides(agreger({ regrouper: ['pole'] }).groupes);
    const poles = polesPresents.filter((p) => !publique || p !== AUTRES_POLES).sort(comparerPoles);
    if (publique && polesPresents.includes(AUTRES_POLES)) poles.push(AUTRES_POLES);
    const valeursCdv = agreger({ regrouper: ['cdv'] }).groupes.map((g) => g.cle[0]).filter((v) => v !== null && v !== undefined);

    const base = {};
    if (periode !== null) base.annee_mois = periode;
    if (pole !== null) base.pole = pole;
    const perimetre = etat.perimetre === 'cdv' ? { cdv: valeursCdv } : etat.perimetre === 'hors_cdv' ? { cdv: [null] } : {};
    const filtresTableau = { ...base, ...perimetre };

    // Indication et mention de cumul partiel
    const indication = periode === null
      ? `Chiffres cumulés sur les ${mois.length} mois disponibles.`
      : 'Chiffres du mois sélectionné uniquement (le graphique d’évolution reste sur toute la période).';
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
          fond: estCdv ? (hexCdv(repere.cdv) === NEUTRE ? 'var(--neutre-non-classe)' : couleurCdv(repere.cdv)) : fondGroupe(cle),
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
      filtres: {
        periode: [{ valeur: null, libelle: 'Tous les mois (cumulé)' }, ...mois.map((m) => ({ valeur: m, libelle: libelleMois(m) }))],
        pole: [{ valeur: null, libelle: 'Tous les pôles OGUR' }, ...poles.map((p) => ({ valeur: p, libelle: p }))],
      },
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

  /** Vue Département : construit ses nœuds une fois, puis les met à jour à chaque changement d'état. */
  function creerVueDepartement(document, donnees, dependances) {
    const { moteur, Chart, horloge } = dependances;
    const publique = donnees.version === 'public';
    let etat = etatInitialDepartement();
    let modele = modeleDepartement(donnees, etat, moteur);
    const surlignage = { cle: null, minuterie: null };
    let minuterieMessage = null;

    const racineVue = creer(document, 'section', { class: 'vue', 'data-vue-contenu': 'departement', 'aria-labelledby': 'titre-vue-departement' });
    racineVue.appendChild(creer(document, 'h2', { id: 'titre-vue-departement', class: 'titre-vue' }, 'Vue Département'));

    // Filtres
    const listePeriode = creer(document, 'select', { id: 'filtre-periode', 'data-filtre': 'periode' });
    const listePole = creer(document, 'select', { id: 'filtre-pole', 'data-filtre': 'pole' });
    for (const [liste, options] of [[listePeriode, modele.filtres.periode], [listePole, modele.filtres.pole]]) {
      for (const o of options) liste.appendChild(creer(document, 'option', { value: o.valeur === null ? '' : o.valeur }, o.libelle));
      liste.value = '';
    }
    const boutons = [['tous', 'Tous'], ['cdv', 'CDV (1-9)'], ['hors_cdv', 'Hors CDV']].map(([valeur, libelle]) =>
      creer(document, 'button', { type: 'button', class: 'bouton-perimetre', 'data-perimetre': valeur, 'aria-pressed': valeur === 'tous' ? 'true' : 'false' }, libelle),
    );
    const indication = creer(document, 'p', { class: 'indication', 'data-indication': true });
    const mention = creer(document, 'p', { class: 'indication mention', 'data-mention-cumul': true, hidden: true });
    racineVue.appendChild(
      creer(
        document,
        'div',
        { class: 'filtres' },
        creer(document, 'div', { class: 'filtre' }, creer(document, 'label', { for: 'filtre-periode' }, 'Période'), listePeriode),
        creer(document, 'div', { class: 'filtre' }, creer(document, 'label', { for: 'filtre-pole' }, 'Pôle OGUR'), listePole),
        creer(document, 'div', { class: 'filtre', role: 'group', 'aria-label': 'Regroupements' }, creer(document, 'span', { class: 'filtre-libelle' }, 'Regroupements'), creer(document, 'div', { class: 'boutons' }, ...boutons)),
      ),
    );
    racineVue.appendChild(indication);
    racineVue.appendChild(mention);

    // Tuiles
    const TUILES = [
      ['total_jh', 'Total JH'], ['jh_interne', 'JH interne'], ['jh_at', 'JH AT (externe)'], ['part_at', 'Part AT'],
      ['effectif', 'Effectif'], ['regroupements', 'Regroupements (Parent)'], ['activites', 'Activités / projets'],
    ];
    const valeursTuiles = {};
    const tuiles = creer(document, 'div', { class: 'tuiles' });
    for (const [cle, libelle] of TUILES) {
      valeursTuiles[cle] = creer(document, 'span', { class: 'tuile-valeur', 'data-valeur': true });
      tuiles.appendChild(creer(document, 'div', { class: 'tuile', 'data-tuile': cle }, creer(document, 'span', { class: 'tuile-libelle' }, libelle), valeursTuiles[cle]));
    }
    racineVue.appendChild(tuiles);

    // Graphiques
    function carte(titre, nom, classe) {
      const canvas = creer(document, 'canvas', { 'data-graphique': nom, role: 'img', 'aria-label': titre });
      const element = creer(document, 'div', { class: `carte ${classe}` }, creer(document, 'h3', {}, titre), creer(document, 'div', { class: 'graphique-cadre' }, canvas));
      return { element, canvas };
    }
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

    function infobulleJH(contexte) {
      return `${contexte.dataset.label || contexte.label} : ${formaterJH(contexte.parsed.x !== undefined && contexte.chart.options.indexAxis === 'y' ? contexte.parsed.x : contexte.parsed.y)} JH`;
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
                generateLabels(chart) {
                  const jeu = chart.data.datasets[0] || { data: [], backgroundColor: [] };
                  return chart.data.labels.map((libelle, i) => ({
                    text: `${libelle} : ${formaterJH(jeu.data[i])} JH (${formaterPart(jeu.data[i], modele.groupes.total)})`,
                    // Chart.js dessine le texte d'une entrée avec sa fontColor : sans elle, le texte prend la
                    // couleur restée sur le canvas (noir), illisible en thème sombre.
                    fontColor: Chart.defaults ? Chart.defaults.color : undefined,
                    fillStyle: jeu.backgroundColor[i],
                    strokeStyle: jeu.backgroundColor[i],
                    hidden: typeof chart.getDataVisibility === 'function' ? !chart.getDataVisibility(i) : false,
                    index: i,
                  }));
                },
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
      const graphique = graphiques[nom];
      if (JSON.stringify(graphique.data) === JSON.stringify(donneesGraphique)) return;
      const anciens = graphique.data.labels || [];
      graphique.data = donneesGraphique;
      if (nom === 'groupes') reporterPartsMasquees(graphique, anciens);
      graphique.update();
    }

    /**
     * Chart.js garde la visibilité des parts d'un camembert par rang : quand les libellés changent, une
     * part masquée le resterait sous le nom d'un autre groupe. La visibilité est reportée par nom de groupe.
     */
    function reporterPartsMasquees(graphique, anciens) {
      if (typeof graphique.getDataVisibility !== 'function' || typeof graphique.toggleDataVisibility !== 'function') return;
      const masques = new Set(anciens.filter((_, i) => !graphique.getDataVisibility(i)));
      const nouveaux = graphique.data.labels || [];
      for (let i = 0; i < Math.max(anciens.length, nouveaux.length); i += 1) {
        const visible = i >= nouveaux.length || !masques.has(nouveaux[i]);
        if (graphique.getDataVisibility(i) !== visible) graphique.toggleDataVisibility(i);
      }
    }

    // --- Rendu ---
    function rendreFiltres() {
      listePeriode.value = etat.periode === null ? '' : etat.periode;
      listePole.value = etat.pole === null ? '' : etat.pole;
      for (const bouton of boutons) bouton.setAttribute('aria-pressed', bouton.getAttribute('data-perimetre') === etat.perimetre ? 'true' : 'false');
      indication.textContent = modele.indication;
      mention.textContent = modele.mention_cumul_partiel || '';
      mention.hidden = !modele.mention_cumul_partiel;
    }

    function rendreTuiles() {
      for (const [cle, valeur] of Object.entries(modele.tuiles)) valeursTuiles[cle].textContent = valeur;
      totalGroupes.textContent = `Total : ${formaterJH(modele.groupes.total)} JH`;
    }

    function cellule(balise, texte, attributs) {
      return creer(document, balise, attributs || {}, texte);
    }

    function cellulesMoisDOM(ligne) {
      return modele.tableau.mois.map((m) => cellule('td', ligne.mois[m], { class: 'nombre' }));
    }

    function enteteTriable(niveau, colonne, libelle) {
      const tri = triDe(etat, niveau);
      const actif = tri.colonne === colonne;
      return cellule('th', libelle, {
        scope: 'col',
        class: 'triable',
        tabindex: '0',
        'data-tri': colonne,
        'aria-sort': actif ? (tri.sens === 'asc' ? 'ascending' : 'descending') : 'none',
      });
    }

    function ligneMessage(texte, classe, largeur) {
      return creer(document, 'tr', { class: classe }, cellule('td', texte, { colspan: String(largeur), role: classe === 'alerte' ? 'alert' : null }));
    }

    function chevron(deplie) {
      return creer(document, 'span', { class: 'chevron', 'aria-hidden': 'true' }, deplie ? '▾' : '▸');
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
        if (surlignage.cle === l1.cle) tr.classList.add('surligne');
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
    function effacerSurlignage() {
      if (surlignage.minuterie !== null) horloge.clearTimeout(surlignage.minuterie);
      surlignage.minuterie = null;
      if (surlignage.cle !== null) {
        const tr = trouverLigne(tableau, '1', surlignage.cle);
        if (tr) tr.classList.remove('surligne');
      }
      surlignage.cle = null;
    }

    function effacerMessageBarre() {
      if (minuterieMessage !== null) horloge.clearTimeout(minuterieMessage);
      minuterieMessage = null;
      messageBarre.textContent = '';
      messageBarre.hidden = true;
    }

    function cliquerBarre(rang) {
      effacerSurlignage();
      effacerMessageBarre();
      const cible = cibleBarre(modele, rang);
      if (cible.message) {
        messageBarre.textContent = cible.message;
        messageBarre.hidden = false;
        minuterieMessage = horloge.setTimeout(effacerMessageBarre, DUREE_SURLIGNAGE_MS);
        return;
      }
      if (!estDeplie(etat, [cible.cle])) {
        etat = { ...etat, deplies: [...etat.deplies, [cible.cle]] };
      }
      surlignage.cle = cible.cle;
      rendre({ tableau: true });
      const tr = trouverLigne(tableau, '1', cible.cle);
      if (tr) tr.scrollIntoView({ block: 'center' });
      surlignage.minuterie = horloge.setTimeout(effacerSurlignage, DUREE_SURLIGNAGE_MS);
    }

    function basculer(chemin) {
      const deplie = estDeplie(etat, chemin);
      const deplies = deplie
        ? etat.deplies.filter((d) => !(d.length >= chemin.length && chemin.every((x, i) => d[i] === x)))
        : [...etat.deplies, chemin];
      etat = { ...etat, deplies };
      rendre({ tableau: true });
    }

    function trierPar(niveau, colonne) {
      const actuel = triDe(etat, niveau);
      const texte = colonne === 'activite' || colonne === 'objet_cout';
      const sens = actuel.colonne === colonne ? (actuel.sens === 'asc' ? 'desc' : 'asc') : texte ? 'asc' : 'desc';
      etat = { ...etat, tri: { ...etat.tri, [niveau]: { colonne, sens } } };
      rendre({ tableau: true });
    }

    function activer(cible) {
      const enTete = cible.closest('th[data-tri]');
      if (enTete) {
        const ligne = enTete.closest('tr[data-entete]');
        if (ligne) trierPar(ligne.getAttribute('data-entete'), enTete.getAttribute('data-tri'));
        return;
      }
      const tr = cible.closest('tr[data-niveau]');
      if (!tr) return;
      const niveau = tr.getAttribute('data-niveau');
      if (niveau === '1') {
        effacerSurlignage();
        basculer([tr.getAttribute('data-cle')]);
      } else if (niveau === '2' && !publique) {
        effacerSurlignage();
        basculer([tr.getAttribute('data-regroupement'), tr.getAttribute('data-cle')]);
      }
    }

    tableau.addEventListener('click', (evenement) => {
      if (evenement.target && typeof evenement.target.closest === 'function') activer(evenement.target);
    });
    tableau.addEventListener('keydown', (evenement) => {
      if (evenement.key !== 'Enter' && evenement.key !== ' ') return;
      if (!evenement.target || typeof evenement.target.closest !== 'function') return;
      evenement.preventDefault();
      activer(evenement.target);
    });
    listePeriode.addEventListener('change', () => {
      etat = { ...etat, periode: listePeriode.value === '' ? null : listePeriode.value };
      rendre(TOUT);
    });
    listePole.addEventListener('change', () => {
      etat = { ...etat, pole: listePole.value === '' ? null : listePole.value };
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

      const entree = creer(document, 'button', { type: 'button', class: 'entree-navigation', 'data-vue': 'departement', 'aria-current': 'page' }, 'Vue Département');
      entree.addEventListener('click', () => {
        // ECR-001 RN-2 : cliquer l'entrée active ne change rien (c'est la seule vue livrée).
      });
      const navigation = creer(document, 'nav', { class: 'navigation', 'aria-label': 'Vues' }, entree);
      const vue = creerVueDepartement(document, donnees, dependances);
      application.replaceChildren(navigation, vue.element);
      vue.monter();
      suivreTheme(dependances.Chart, document, vue.redessinerGraphiques);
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
