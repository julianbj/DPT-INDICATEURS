(function () {
  "use strict";

  var MONTH_NAMES = ["", "Janvier", "Février", "Mars", "Avril", "Mai", "Juin",
    "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];

  var COLOR_INTERNE = getCssVar("--series-interne");
  var COLOR_AT = getCssVar("--series-at");
  var COLOR_SOCLE = getCssVar("--series-socle");
  var COLOR_AUTRES = getCssVar("--series-autres");
  var COLOR_HORS_SOCLE = getCssVar("--series-hors-socle");
  var COLOR_PRARCH = getCssVar("--series-prarch");
  var COLOR_GRIDLINE = getCssVar("--gridline");
  var COLOR_MUTED = getCssVar("--text-muted");
  var COLOR_TEXT = getCssVar("--text-secondary");

  function getCssVar(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }

  // Fond opaque derriere chaque graphique : sans ca, un PNG exporte/copie a un
  // fond transparent et devient illisible colle sur une diapositive foncee.
  Chart.register({
    id: "opaqueBackground",
    beforeDraw: function (chart) {
      var ctx = chart.ctx;
      ctx.save();
      ctx.globalCompositeOperation = "destination-over";
      ctx.fillStyle = getCssVar("--surface-1") || "#ffffff";
      ctx.fillRect(0, 0, chart.width, chart.height);
      ctx.restore();
    },
  });

  // Rendu a densite de pixels superieure : les PNG exportes restent nets une
  // fois agrandis dans une presentation, meme sur un ecran non-retina.
  Chart.defaults.devicePixelRatio = 2;

  // ---------- Data labels (chartjs-plugin-datalabels, vendorise) ----------

  // Plugin volontairement PAS enregistre globalement (Chart.register) : il
  // n'est passe que dans le tableau `plugins` des graphiques qui en ont
  // besoin (camemberts + histogrammes mensuels), pour ne jamais affecter les
  // autres graphiques (Focus CDV8, repartition Hors Socle/PRARCH, OBC...).
  //
  // Reglage simple pour desactiver les labels par famille si une slide
  // devient trop chargee - une seule ligne a changer, pas de plomberie.
  var DATALABELS_CONFIG = {
    enabled: { pie: true, histogram: true },
    // Part masquee sous ce seuil (releguee a la legende/l'infobulle) pour
    // eviter le chevauchement des textes sur les petites parts.
    piePercentThreshold: 0.03,
    // Nombre max de labels affichables sur un histogramme avant qu'ils ne
    // deviennent illisibles (barres qui se chevauchent) : au-dela, masques
    // silencieusement, l'infobulle au survol reste le seul recours. Choisi
    // pour correspondre exactement a la distinction "un mois isole (9 CDV)"
    // vs "tous les mois (jusqu'a 9 CDV x 12 mois)" de l'evolution CDV - voir
    // CLAUDE.md.
    histogramMaxLabels: 12,
  };

  var DATALABELS_FONT = { family: "system-ui, -apple-system, 'Segoe UI', sans-serif", size: 11, weight: "600" };

  // Resout n'importe quelle couleur CSS (hex, rgb, mais aussi color-mix(), cf.
  // charte graphique) en RGB reel via un canvas 1x1 - getComputedStyle ne
  // "flatten" pas color-mix() mais un contexte 2D sait le rasteriser (verifie
  // en headless, voir CLAUDE.md). Necessaire pour choisir un texte de label
  // lisible sur les teintes derivees (groupe d'activite, degrade mensuel...).
  var _colorProbeCtx = null;
  function resolveRgb(colorString) {
    if (!_colorProbeCtx) _colorProbeCtx = document.createElement("canvas").getContext("2d");
    _colorProbeCtx.clearRect(0, 0, 1, 1);
    _colorProbeCtx.fillStyle = colorString;
    _colorProbeCtx.fillRect(0, 0, 1, 1);
    var d = _colorProbeCtx.getImageData(0, 0, 1, 1).data;
    return { r: d[0], g: d[1], b: d[2] };
  }

  function relativeLuminance(rgb) {
    function lin(c) { var s = c / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); }
    return 0.2126 * lin(rgb.r) + 0.7152 * lin(rgb.g) + 0.0722 * lin(rgb.b);
  }

  // Choisit le texte blanc ou quasi-noir (memes tokens que --text-on-*-accent
  // du CSS) qui offre le MEILLEUR contraste WCAG sur le fond recu - jamais un
  // seuil arbitraire, la comparaison directe des deux ratios garantit le
  // meilleur choix sur toute teinte de charte (claire ou foncee).
  var LABEL_TEXT_LIGHT = getCssVar("--text-on-dark-accent") || "#ffffff";
  var LABEL_TEXT_DARK = getCssVar("--text-on-light-accent") || "#0b0b0b";
  function contrastTextColor(bgColor) {
    if (!bgColor) return LABEL_TEXT_DARK;
    var L = relativeLuminance(resolveRgb(bgColor));
    var withWhite = 1.05 / (L + 0.05);
    var withBlack = (L + 0.05) / 0.05;
    return withWhite >= withBlack ? LABEL_TEXT_LIGHT : LABEL_TEXT_DARK;
  }

  // Camemberts/donuts : valeur + pourcentage sur chaque part, masques sous
  // DATALABELS_CONFIG.piePercentThreshold (petites parts reguees a la
  // legende/l'infobulle, jamais de texte superpose illisible). `colors` =
  // couleurs de fond du dataset dans le meme ordre que ses valeurs.
  function pieDatalabelsOptions(colors, total, formatValue) {
    formatValue = formatValue || fmt;
    return {
      display: function (ctx) {
        if (!DATALABELS_CONFIG.enabled.pie || !total) return false;
        // ctx.dataset peut etre transitoirement absent lors d'un
        // resize/update interne a Chart.js (ex. juste apres un destroy() +
        // recreation rapide sur changement de filtre) - jamais en usage
        // normal une fois le graphique stabilise.
        var value = ctx.dataset && ctx.dataset.data ? ctx.dataset.data[ctx.dataIndex] : null;
        if (value == null) return false;
        return (value / total) >= DATALABELS_CONFIG.piePercentThreshold;
      },
      color: function (ctx) { return contrastTextColor(colors[ctx.dataIndex]); },
      font: DATALABELS_FONT,
      textAlign: "center",
      formatter: function (value) { return formatValue(value) + "\n(" + pct(value, total) + ")"; },
    };
  }

  // Histogrammes a barres groupees (non empilees, ex. evolution CDV) : une
  // valeur au-dessus de CHAQUE barre - jamais sur une teinte de fond (le
  // label est positionne hors de la barre, sur le fond du graphique), donc
  // COLOR_TEXT convient toujours, pas besoin de contrastTextColor ici.
  function barDatalabelsOptions(nbLabels, formatValue) {
    formatValue = formatValue || fmt;
    return {
      display: DATALABELS_CONFIG.enabled.histogram && nbLabels <= DATALABELS_CONFIG.histogramMaxLabels,
      anchor: "end", align: "end", offset: 2,
      color: COLOR_TEXT, font: DATALABELS_FONT,
      formatter: function (value) { return value ? formatValue(value) : ""; },
    };
  }

  // Teinte "projetee" (Vue OBC, Focus projection annuelle) : MEME couleur que
  // le segment "reel" correspondant, eclaircie via color-mix() - jamais une
  // couleur generique unique pour tous les OBC (le rythme mensuel projete
  // reste immediatement rattachable a son OBC d'origine par la teinte).
  // Meme mecanisme que l'eclaircissement --status-critical/--series-interne
  // en mode sombre (color-mix(..., white)) - couleurs de charte FIXES,
  // jamais recalculees selon le theme, donc "white" convient telle quelle.
  function lightenForProjection(color) {
    return "color-mix(in srgb, " + color + " 45%, white)";
  }

  // Histogrammes a barres EMPILEES (ex. consommé par mois, nb projets par
  // mois) : un seul total au sommet de la pile (porte par le dataset du
  // dessus), jamais un label par segment - le detail interne/AT reste dans
  // l'infobulle, un label par segment aurait ete redondant et plus charge.
  function stackedTotalDatalabelsOptions(totals, formatValue) {
    formatValue = formatValue || fmt;
    return {
      display: DATALABELS_CONFIG.enabled.histogram && totals.length <= DATALABELS_CONFIG.histogramMaxLabels,
      anchor: "end", align: "end", offset: 2,
      color: COLOR_TEXT, font: DATALABELS_FONT,
      formatter: function (value, ctx) {
        var total = totals[ctx.dataIndex];
        return total ? formatValue(total) : "";
      },
    };
  }

  // ---------- Version publique / nominative ----------

  // KPI_DATA.mode ("nominatif" | "public") vient du fichier de donnees charge
  // (data_nominatif.js ou data_public.js, voir les deux fichiers HTML
  // d'entree du site) - jamais devine depuis le nom du fichier HTML lui-meme.
  // PUBLIC_MODE pilote tout l'affichage conditionnel (nav, sections, colonnes/
  // depliages nominatifs) : le code des vues reste commun aux deux versions,
  // seule la PRESENCE des donnees et ce flag different. En version publique,
  // data_public.js ne contient AUCUNE colonne nominative (voir
  // scripts/export_data.py::build_payload) - jamais un nom masque/anonymise.
  var PUBLIC_MODE = KPI_DATA.mode === "public";

  // ---------- Normalize raw compact rows into readable objects ----------

  // Le tuple compact differe entre les deux modes (voir build_payload cote
  // export) : "nomIdx" et "estPrestataire" sont absents des lignes publiques
  // (colonnes decalees d'autant), jamais un simple champ vide/masque. `nom`
  // reste `null`/`estPrestataire` reste `false` sur l'objet JS en memoire
  // (forme commune necessaire pour que le moteur d'agregation partage - byParent,
  // byActivite, sumJH... - fonctionne sans branchement pour les deux modes) :
  // ce n'est qu'une commodite d'execution, ces valeurs ne proviennent jamais
  // du fichier de donnees public et ne sont jamais affichees en mode public
  // (toutes les vues/fonctions qui liraient `.nom` pour l'afficher - Vue
  // Collaborateur, Vue Prestataire, les depliages "qui a saisi" - sont
  // simplement jamais appelees quand PUBLIC_MODE est vrai).
  var allRows = KPI_DATA.rows.map(function (r) {
    if (PUBLIC_MODE) {
      return {
        mois: r[0],
        nom: null,
        parent: KPI_DATA.parents[r[1]],
        activite: KPI_DATA.activites[r[2]],
        objetCout: r[3],
        activiteCAEI: r[4],
        poleOgur: r[5],
        secteur: r[6],
        jhInterne: r[7],
        jhAt: r[8],
        type: r[9],
        classification: r[10],
        socle: r[11],
        groupeActivite: r[12],
        estPrestataire: false,
      };
    }
    return {
      mois: r[0],
      nom: KPI_DATA.collaborators[r[1]],
      parent: KPI_DATA.parents[r[2]],
      activite: KPI_DATA.activites[r[3]],
      objetCout: r[4],
      activiteCAEI: r[5],
      poleOgur: r[6],
      secteur: r[7],
      jhInterne: r[8],
      jhAt: r[9],
      type: r[10],
      classification: r[11],
      socle: r[12],
      groupeActivite: r[13],
      estPrestataire: r[14],
    };
  });

  // Pole OGUR "actuel" d'un collaborateur : celui de sa ligne la plus recente
  // (mois le plus eleve). Sur les donnees actuelles un collaborateur n'a
  // jamais qu'un seul pole sur la periode, mais cette regle reste valable si
  // un reclassement en cours d'annee apparait un jour (comme les bascules
  // manuelles de code existantes).
  var poleByCollaborator = (function () {
    var map = {};
    var latestMoisByNom = {};
    allRows.forEach(function (r) {
      if (!r.poleOgur) return;
      if (!(r.nom in latestMoisByNom) || r.mois > latestMoisByNom[r.nom]) {
        latestMoisByNom[r.nom] = r.mois;
        map[r.nom] = r.poleOgur;
      }
    });
    return map;
  })();

  // Ligne "Activités Post Projets" (suivi de securite post-cloture, ex.
  // "Terminé_Pxx-xxx ...") - categorie A PART depuis la decision du
  // 2026-09-03 (voir CLAUDE.md, "Activités projets terminés") : plus des
  // projets, jamais comptees dans la Vue Projet ni dans le KPI "Nombre de
  // projets"/"Autres activités" de la Vue Collaborateur. Identifiee par
  // groupeActivite (deja calcule cote export), PAS par le Parent brut ni par
  // objetCout==="OPESEC" (source de verite metier, verifiee 1:1 avec ces deux
  // autres champs sur les donnees actuelles - voir echange de validation).
  function isPostProjetRow(r) {
    return r.groupeActivite === "Activité post projets";
  }

  // Codes "projet" PROVISOIRES reconnus en plus des vrais codes Sciforma
  // (Pxx-xxx, chiffres) - voir PROVISIONAL_PROJECT_CODES/PROJECT_CODE_RE dans
  // scripts/export_data.py pour le detail complet (meme elargissement du
  // 2026-10-21, applique ici a l'identique pour que la Vue Projet et la
  // recherche globale cote site reconnaissent exactement les memes codes que
  // l'export). [0-9A-Za-z] couvre la forme "PXX-YYY" (lettres a la place des
  // chiffres) ; PROVISIONAL_PROJECT_CODES couvre les codes qui ne respectent
  // meme pas cette forme (ex. "Pxxx-DAOS-01"), un par un, jamais une regle
  // generale.
  var PROVISIONAL_PROJECT_CODES = ["Pxxx-DAOS-01"];
  function escapeRegExp(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
  var PROVISIONAL_CODES_ALT = PROVISIONAL_PROJECT_CODES.map(escapeRegExp).join("|");

  // Lignes brutes par ligne projet (KPI_DATA.projectLines), reconstituees en
  // reproduisant EXACTEMENT la regle de regroupement de
  // scripts/export_data.py::build_project_lines - code projet trouve n'importe
  // ou dans le champ Activite (recherche, pas ancre en debut de chaine,
  // contrairement a PROJECT_CODE_RE ci-dessous qui sert a un autre usage),
  // lignes "Activités Post Projets" exclues (ce ne sont plus des projets).
  // Cle exportee sous `groupKey` sur chaque ligne projet pour une jointure
  // exacte, sans reimplementer une correspondance approximative par
  // libelle/code affiche.
  var PROJECT_CODE_SEARCH_RE = new RegExp("P[0-9A-Za-z]{2}-[0-9A-Za-z]{3}|" + PROVISIONAL_CODES_ALT);

  // Un vrai code Sciforma (chiffres) est unique par construction ; un code
  // PROVISOIRE (lettres a la place des chiffres, ou PROVISIONAL_PROJECT_CODES)
  // ne l'est pas - confirme le 2026-10-27, "PXX-YYY" reemploye comme
  // placeholder generique par 2 projets reels distincts (GUCCI et POEX).
  // Miroir EXACT de project_group_key (scripts/export_data.py) - a garder
  // synchronise, c'est cette cle qui determine quelles lignes brutes
  // appartiennent a quel `groupKey` de KPI_DATA.projectLines.
  var REAL_PROJECT_CODE_RE = /^P\d{2}-\d{3}$/;
  function projectGroupKey(code, activite, matchEnd) {
    if (REAL_PROJECT_CODE_RE.test(code)) return code;
    var rest = activite.slice(matchEnd).replace(/^\s+/, "");
    var m = /^\S+/.exec(rest);
    var nextWord = m ? m[0] : "";
    return (code + " " + nextWord).trim();
  }

  var projectRowsByGroupKey = (function () {
    var map = {};
    allRows.forEach(function (r) {
      if (isPostProjetRow(r)) return;
      var activite = r.activite || "";
      var m = PROJECT_CODE_SEARCH_RE.exec(activite);
      var code = m ? m[0] : null;
      if (code === null) return;
      var key = projectGroupKey(code, activite, m.index + code.length);
      (map[key] || (map[key] = [])).push(r);
    });
    return map;
  })();

  // Nombre de collaborateurs DISTINCTS ayant saisi JH > 0 sur une ligne
  // projet, sur la periode filtree (mois/pole actifs) - les lignes
  // "Generique" sont deja exclues en amont de allRows (export), donc jamais
  // comptees ici.
  function projetLineCollabCount(line, monthFilter, poleFilter) {
    var rows = projectRowsByGroupKey[line.groupKey] || [];
    var set = new Set();
    rows.forEach(function (r) {
      if (monthFilter && r.mois !== monthFilter) return;
      if (poleFilter && r.poleOgur !== poleFilter) return;
      if ((r.jhInterne + r.jhAt) > 0) set.add(r.nom);
    });
    return set.size;
  }

  // ---------- Aggregation helpers ----------

  function sumJH(rows) {
    var interne = 0, at = 0;
    for (var i = 0; i < rows.length; i++) {
      interne += rows[i].jhInterne;
      at += rows[i].jhAt;
    }
    return { interne: interne, at: at, total: interne + at };
  }

  function byMonth(rows) {
    return KPI_DATA.months.map(function (m) {
      var sub = rows.filter(function (r) { return r.mois === m; });
      var s = sumJH(sub);
      return { mois: m, label: MONTH_NAMES[m] || ("Mois " + m), interne: s.interne, at: s.at, total: s.total };
    });
  }

  function groupSum(rows, keyFn) {
    var map = new Map();
    rows.forEach(function (r) {
      var key = keyFn(r);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(r);
    });
    var out = [];
    map.forEach(function (groupRows, key) {
      var s = sumJH(groupRows);
      out.push({ key: key, rows: groupRows, interne: s.interne, at: s.at, total: s.total });
    });
    out.sort(function (a, b) { return b.total - a.total; });
    return out;
  }

  function byParent(rows) {
    // Contrairement aux autres regroupements (activite, collaborateur), les
    // CDV/Parent s'affichent toujours en ordre numerique croissant (1 a 9)
    // puis les regroupements transverses - jamais par volume decroissant
    // (voir compareCdvOrder). C'est le seul consommateur de groupSum dont le
    // tri par defaut (total decroissant) est explicitement ecrase.
    var out = groupSum(rows, function (r) { return r.parent; });
    out.sort(function (a, b) { return compareCdvOrder(a.key, b.key); });
    return out;
  }

  // Regroupement pour le tableau "Detail par regroupement (Parent)" de la
  // Vue Departement : les CDV (1 a 9) restent DETAILLEES individuellement
  // (jamais consolidees, ordre numerique croissant, meme comportement que
  // byParent), mais les Parents NON-CDV sont desormais consolides par groupe
  // d'activite - EXACTEMENT la meme classification que le camembert
  // "Repartition par groupe d'activite" (champ r.groupeActivite, deja
  // calcule cote export via la table de prefixes GROUPES_ACTIVITE avec la
  // regle du prefixe le plus long - jamais un second regroupement divergent).
  // PIN-1/PIN-2/PIN-3 deviennent ainsi une seule ligne "PIN", etc. Ordre :
  // les 9 CDV, puis les groupes non-CDV dans l'ordre de la table de
  // reference (KPI_DATA.groupesActiviteOrder, "CDV" exclu puisque les CDV
  // restent detaillees), puis "Non classé" en dernier (deja garanti par la
  // position de "Non classé" dans groupesActiviteOrder).
  function byParentGroupedForDept(rows) {
    var cdvRows = rows.filter(function (r) { return isCDVParent(r.parent); });
    var nonCdvRows = rows.filter(function (r) { return !isCDVParent(r.parent); });

    var cdvData = byParent(cdvRows);

    var order = (KPI_DATA.groupesActiviteOrder || []).filter(function (g) { return g !== "CDV"; });
    var rowsByGroupe = {};
    nonCdvRows.forEach(function (r) {
      var groupe = r.groupeActivite || "Non classé";
      (rowsByGroupe[groupe] || (rowsByGroupe[groupe] = [])).push(r);
    });
    var nonCdvData = order.map(function (groupe) {
      var groupRows = rowsByGroupe[groupe] || [];
      var s = sumJH(groupRows);
      return { key: groupe, rows: groupRows, interne: s.interne, at: s.at, total: s.total };
    });

    return cdvData.concat(nonCdvData).filter(function (d) { return d.total > 0; });
  }

  function byActivite(rows) {
    return groupSum(rows, function (r) { return r.activite; });
  }

  function byCollaborator(rows) {
    return groupSum(rows, function (r) { return r.nom; });
  }

  // Ordre croissant du code pole OGUR (ex. "A.5.0.0" < "A.5.1.0" < "A.5.2.1"),
  // segment par segment plutot qu'un tri de chaine brut (qui fonctionnerait
  // par chance ici mais casserait si un segment depassait un chiffre).
  function comparePoleOrder(a, b) {
    var segsA = (a || "").split(".");
    var segsB = (b || "").split(".");
    var len = Math.max(segsA.length, segsB.length);
    for (var i = 0; i < len; i++) {
      var sa = segsA[i], sb = segsB[i];
      if (sa === sb) continue;
      if (sa === undefined) return -1;
      if (sb === undefined) return 1;
      var na = Number(sa), nb = Number(sb);
      if (!isNaN(na) && !isNaN(nb)) {
        if (na !== nb) return na - nb;
      } else if (sa !== sb) {
        return sa < sb ? -1 : 1;
      }
    }
    return 0;
  }

  // Regroupe par pole OGUR "actuel" du collaborateur (poleByCollaborator, pas
  // le champ brut de la ligne), toujours en ordre croissant de code - jamais
  // par volume, comme byParent() pour les CDV.
  function byPole(rows) {
    var out = groupSum(rows, function (r) { return poleByCollaborator[r.nom] || "Non renseigné"; });
    out.sort(function (a, b) { return comparePoleOrder(a.key, b.key); });
    return out;
  }

  var CDV_PARENT_RE = /^\d+\s*-/;

  function isCDVParent(parent) {
    return CDV_PARENT_RE.test(parent || "");
  }

  var CDV8_PARENT_RE = /^8\s*-/;

  function isCDV8Parent(parent) {
    return CDV8_PARENT_RE.test(parent || "");
  }

  // Ordre de reference canonique pour l'affichage des CDV sur tout le site :
  // CDV 1 a 9 par ordre numerique croissant, puis les regroupements
  // transverses dans un ordre stable (leur position dans KPI_DATA.parents,
  // deja trie alphabetiquement cote export) - jamais un tri par volume de
  // charge decroissant ni par ordre d'arrivee des donnees. Utilise par
  // byParent() et renderCdvHistoryChart() : toute nouvelle vue/graphique
  // listant des CDV doit passer par compareCdvOrder plutot que par un tri
  // sur le total ou sur la chaine du Parent.
  function cdvNumber(parent) {
    var m = /^(\d+)/.exec(parent || "");
    return m ? parseInt(m[1], 10) : null;
  }

  function cdvSortIndex(parent) {
    var n = cdvNumber(parent);
    if (n !== null) return n;
    return 100 + KPI_DATA.parents.indexOf(parent);
  }

  function compareCdvOrder(a, b) {
    return cdvSortIndex(a) - cdvSortIndex(b);
  }

  function distinctProjectCount(rows) {
    var set = new Set();
    rows.forEach(function (r) { if (r.type === "Projet") set.add(r.activite); });
    return set.size;
  }

  // Meme elargissement "codes provisoires" que PROJECT_CODE_SEARCH_RE
  // ci-dessus (voir son commentaire) - ancre en debut de chaine ici (usage :
  // separer code/libelle pour l'affichage, pas une recherche dans tout le
  // texte).
  var PROJECT_CODE_RE = new RegExp("^(P[0-9A-Za-z]{2}-[0-9A-Za-z]{3}|" + PROVISIONAL_CODES_ALT + ")");

  function projectCode(activite) {
    var m = PROJECT_CODE_RE.exec(activite || "");
    return m ? m[1] : "";
  }

  function projectLabel(activite) {
    var code = projectCode(activite);
    return code ? (activite || "").slice(code.length).replace(/^[\s-]+/, "") : (activite || "");
  }

  // `month` accepte aussi un tableau de mois (ex. janvier..mois choisi pour le
  // cumul de la presentation .pptx) - reste retro-compatible avec l'appel
  // habituel a un mois isole ou a null (tous les mois).
  function filterByMonth(rows, month) {
    if (!month) return rows;
    if (Array.isArray(month)) {
      var set = new Set(month);
      return rows.filter(function (r) { return set.has(r.mois); });
    }
    return rows.filter(function (r) { return r.mois === month; });
  }

  function filterByCdv(rows, mode) {
    if (mode === "cdv") return rows.filter(function (r) { return isCDVParent(r.parent); });
    if (mode === "hors-cdv") return rows.filter(function (r) { return !isCDVParent(r.parent); });
    return rows;
  }

  // Perimetre Vue CDV : projets ("Pxx-xxx", flag Excel Projets) vs le reste de
  // l'activite (socles, etudes, rituels, OPESEC...) vs tout confondu.
  function filterByPerimetre(rows, perimetre) {
    if (perimetre === "projets") return rows.filter(function (r) { return r.type === "Projet"; });
    if (perimetre === "hors-projets") return rows.filter(function (r) { return r.type !== "Projet"; });
    return rows;
  }

  // Objets de cout "socle" (recurrents) : les lignes classees "Hors Socle" sont
  // regroupees a part (elles ne portent pas de budget annuel dedie).
  function socleBuckets(rows) {
    return groupSum(rows, function (r) {
      return r.classification === "Hors Socle" ? "Hors Socle" : (r.objetCout || "Non renseigné");
    });
  }

  // ---------- Formatting ----------

  function fmt(n, decimals) {
    if (decimals === undefined) decimals = 1;
    return (n || 0).toLocaleString("fr-FR", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  }

  function fmtInt(n) {
    return Math.round(n || 0).toLocaleString("fr-FR");
  }

  function pct(part, total) {
    if (!total) return "0 %";
    return Math.round((part / total) * 100) + " %";
  }

  // ---------- Stat tiles ----------

  // parentTile : optionnel, remplace la 5e tuile ("Regroupements (Parent)"
  // par defaut) - utilise par la Vue Collaborateur pour y substituer "Nombre
  // de projets" sans affecter la Vue Département (seul autre appelant).
  // activitesTile : optionnel, remplace la 6e tuile ("Activités / projets"
  // par defaut) - utilise par la Vue Collaborateur pour y substituer "Autres
  // activités" (voir renderCollabDetailLevel), sans affecter la Vue Département.
  // moreTiles : optionnel, tableau de tuiles ADDITIONNELLES ajoutees a la
  // suite des 6 tuiles de base (pas un remplacement) - utilise par la Vue
  // Collaborateur pour "Activités projets terminés" (7e tuile).
  function renderStatTiles(container, rows, extraLabel, parentTile, activitesTile, moreTiles) {
    var s = sumJH(rows);
    var nbParents = new Set(rows.map(function (r) { return r.parent; })).size;
    var nbActivites = new Set(rows.map(function (r) { return r.activite; })).size;

    var tiles = [
      { label: "Total JH", value: fmt(s.total), cls: "" },
      { label: "JH interne", value: fmt(s.interne), cls: "series-interne" },
      { label: "JH AT (externe)", value: fmt(s.at), cls: "series-at" },
      { label: "Part AT", value: pct(s.at, s.total), cls: "" },
      parentTile || { label: "Regroupements (Parent)", value: fmtInt(nbParents), cls: "" },
      activitesTile || { label: "Activités / projets", value: fmtInt(nbActivites), cls: "" },
    ];
    if (extraLabel) tiles.unshift(extraLabel);
    if (moreTiles) tiles = tiles.concat(moreTiles);

    // id/clickable optionnels par tuile (ex. "Nombre de projets" de la Vue
    // Collaborateur) - meme mecanique que les tuiles cliquables de la Vue
    // Projet (stat-tile--clickable + id, cable par l'appelant apres coup).
    container.innerHTML = tiles.map(function (t) {
      var idAttr = t.id ? ' id="' + t.id + '"' : "";
      var cls = "stat-tile" + (t.clickable ? " stat-tile--clickable" : "");
      return '<div class="' + cls + '"' + idAttr + '><p class="stat-tile-label">' + escapeHtml(t.label) +
        '</p><p class="stat-tile-value ' + (t.cls || "") + '">' + t.value + "</p></div>";
    }).join("");
  }

  // ---------- Charts ----------

  var chartRegistry = {};

  function destroyChart(canvasId) {
    if (chartRegistry[canvasId]) {
      chartRegistry[canvasId].destroy();
      delete chartRegistry[canvasId];
    }
  }

  function renderMonthlyChart(canvasId, rows) {
    destroyChart(canvasId);
    var data = byMonth(rows);
    var totals = data.map(function (d) { return round2(d.total); });
    var canvas = document.getElementById(canvasId);
    chartRegistry[canvasId] = new Chart(canvas, {
      type: "bar",
      data: {
        labels: data.map(function (d) { return d.label; }),
        datasets: [
          {
            label: "JH interne",
            data: data.map(function (d) { return round2(d.interne); }),
            backgroundColor: COLOR_INTERNE,
            borderColor: getCssVar("--surface-1"),
            borderWidth: 2,
            borderRadius: 4,
            maxBarThickness: 40,
            stack: "jh",
            datalabels: { display: false },
          },
          {
            label: "JH AT",
            data: data.map(function (d) { return round2(d.at); }),
            backgroundColor: COLOR_AT,
            borderColor: getCssVar("--surface-1"),
            borderWidth: 2,
            borderRadius: 4,
            maxBarThickness: 40,
            stack: "jh",
            // Seul le dataset du dessus de la pile porte le label : un
            // total unique au sommet de la barre, pas un label par segment.
            datalabels: stackedTotalDatalabelsOptions(totals),
          },
        ],
      },
      plugins: [ChartDataLabels],
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: {
          legend: { position: "bottom", labels: { color: COLOR_TEXT, boxWidth: 10, boxHeight: 10 } },
          tooltip: {
            callbacks: {
              label: function (ctx) { return ctx.dataset.label + " : " + fmt(ctx.parsed.y) + " JH"; },
            },
          },
        },
        scales: {
          x: { stacked: true, grid: { display: false }, ticks: { color: COLOR_MUTED } },
          y: {
            stacked: true, beginAtZero: true,
            grid: { color: COLOR_GRIDLINE },
            ticks: { color: COLOR_MUTED },
            title: { display: true, text: "Jours (JH)", color: COLOR_MUTED },
          },
        },
      },
    });
  }

  // onBarClick (optionnel) : callback(d) appele avec le groupe complet
  // { key, rows, interne, at, total } (issu de byParent) de la barre
  // cliquee - voir renderGroupedBarChart ci-dessous. Seul l'appel depuis la
  // Vue Département (dept-parent-chart) le fournit a ce jour ; Vue CDV/Vue
  // Collaborateur/PPT ne le passent pas, ce graphique reste donc non
  // cliquable pour eux, comportement inchange.
  function renderParentChart(canvasId, wrapId, rows, onBarClick) {
    var data = byParent(rows).filter(function (d) { return d.total > 0; });
    renderGroupedBarChart(canvasId, wrapId, data, onBarClick);
  }

  // Barre horizontale empilee (JH interne/AT) generique a partir de groupes
  // deja calcules et deja tries dans l'ordre d'affichage voulu (compareCdvOrder
  // pour byParent, comparePoleOrder pour byPole) - la fonction elle-meme ne
  // trie rien, elle affiche l'ordre recu.
  //
  // onBarClick (optionnel) : callback(d) invoque avec data[index] lorsqu'une
  // barre est cliquee (curseur "pointer" au survol d'une barre, curseur
  // normal ailleurs sur le canvas) - utilise par renderParentChart pour
  // naviguer vers "Détail par regroupement (Parent)" de la Vue Département
  // (voir son appelant). Recupere l'element cliqué via les `elements`
  // fournis nativement par le callback onClick de Chart.js (equivalent a
  // getElementsAtEventForMode, deja resolu par Chart.js lui-meme).
  function renderGroupedBarChart(canvasId, wrapId, data, onBarClick) {
    destroyChart(canvasId);
    var wrap = document.getElementById(wrapId);
    wrap.style.height = Math.max(260, data.length * 30 + 40) + "px";
    var canvas = document.getElementById(canvasId);
    chartRegistry[canvasId] = new Chart(canvas, {
      type: "bar",
      data: {
        labels: data.map(function (d) { return d.key; }),
        datasets: [
          {
            label: "JH interne",
            data: data.map(function (d) { return round2(d.interne); }),
            backgroundColor: COLOR_INTERNE,
            borderColor: getCssVar("--surface-1"),
            borderWidth: 2,
            borderRadius: 4,
            maxBarThickness: 20,
            stack: "jh",
          },
          {
            label: "JH AT",
            data: data.map(function (d) { return round2(d.at); }),
            backgroundColor: COLOR_AT,
            borderColor: getCssVar("--surface-1"),
            borderWidth: 2,
            borderRadius: 4,
            maxBarThickness: 20,
            stack: "jh",
          },
        ],
      },
      options: {
        indexAxis: "y",
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        onClick: !onBarClick ? undefined : function (evt, elements) {
          if (!elements.length) return;
          var d = data[elements[0].index];
          if (d) onBarClick(d);
        },
        onHover: !onBarClick ? undefined : function (evt, elements) {
          evt.native.target.style.cursor = elements.length ? "pointer" : "";
        },
        plugins: {
          legend: { position: "bottom", labels: { color: COLOR_TEXT, boxWidth: 10, boxHeight: 10 } },
          tooltip: {
            callbacks: {
              label: function (ctx) { return ctx.dataset.label + " : " + fmt(ctx.parsed.x) + " JH"; },
            },
          },
        },
        scales: {
          x: {
            stacked: true, beginAtZero: true,
            grid: { color: COLOR_GRIDLINE },
            ticks: { color: COLOR_MUTED },
            title: { display: true, text: "Jours (JH)", color: COLOR_MUTED },
          },
          y: { stacked: true, grid: { display: false }, ticks: { color: COLOR_MUTED } },
        },
      },
    });
  }

  function round2(n) { return Math.round(n * 100) / 100; }

  // ---------- Vue CDV : Focus CDV 8 (socles vs autres activités) ----------

  function renderCdv8FocusChart(canvasId, rows) {
    destroyChart(canvasId);
    var cdv8Rows = rows.filter(function (r) { return isCDV8Parent(r.parent); });
    var socle = sumJH(cdv8Rows.filter(function (r) { return r.socle === "Socle"; }));
    var autres = sumJH(cdv8Rows.filter(function (r) { return r.socle !== "Socle"; }));
    var total = socle.total + autres.total;

    var canvas = document.getElementById(canvasId);
    chartRegistry[canvasId] = new Chart(canvas, {
      type: "bar",
      data: {
        labels: ["CDV 8"],
        datasets: [
          {
            label: "Socles",
            data: [round2(socle.total)],
            backgroundColor: COLOR_SOCLE,
            borderColor: getCssVar("--surface-1"),
            borderWidth: 2,
            borderRadius: 4,
            maxBarThickness: 60,
            stack: "focus",
          },
          {
            label: "Autres activités",
            data: [round2(autres.total)],
            backgroundColor: COLOR_AUTRES,
            borderColor: getCssVar("--surface-1"),
            borderWidth: 2,
            borderRadius: 4,
            maxBarThickness: 60,
            stack: "focus",
          },
        ],
      },
      options: {
        indexAxis: "y",
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: {
          legend: { position: "bottom", labels: { color: COLOR_TEXT, boxWidth: 10, boxHeight: 10 } },
          tooltip: {
            callbacks: {
              label: function (ctx) {
                return ctx.dataset.label + " : " + fmt(ctx.parsed.x) + " JH (" + pct(ctx.parsed.x, total) + ")";
              },
            },
          },
        },
        scales: {
          x: {
            stacked: true, beginAtZero: true,
            grid: { color: COLOR_GRIDLINE },
            ticks: { color: COLOR_MUTED },
            title: { display: true, text: "Jours (JH)", color: COLOR_MUTED },
          },
          y: { stacked: true, grid: { display: false }, ticks: { color: COLOR_MUTED } },
        },
      },
    });

    var legend = document.getElementById("cdv8-focus-legend");
    if (total === 0) {
      legend.innerHTML = '<span class="muted">Aucune donnée CDV 8 pour cette sélection.</span>';
      return;
    }
    legend.innerHTML =
      '<span><span class="legend-swatch" style="background:' + COLOR_SOCLE + '"></span>Socles : ' +
      fmt(socle.total) + " JH (" + pct(socle.total, total) + ")</span>" +
      '<span><span class="legend-swatch" style="background:' + COLOR_AUTRES + '"></span>Autres activités : ' +
      fmt(autres.total) + " JH (" + pct(autres.total, total) + ")</span>";
  }

  // ---------- Vue CDV : évolution des CDV (histogramme groupé CDV × mois) ----------

  // Palette categorielle fixe (9 teintes de la charte graphique, une par
  // CDV) - SOURCE DE VERITE UNIQUE pour toute couleur CDV du projet (voir
  // --series-cdv-1..9 dans style.css, la seule definition de ces 9 couleurs :
  // aucune autre affectation CDV-couleur ne doit exister ailleurs, tout doit
  // lire ce tableau, directement ou via PPTX_CDV_COLORS). Indexee sur le
  // NUMERO de CDV (cdvNumber(parent) - 1), jamais sur l'ordre d'arrivee des
  // donnees.
  var CDV_LINE_COLORS = [
    getCssVar("--series-cdv-1"), getCssVar("--series-cdv-2"), getCssVar("--series-cdv-3"),
    getCssVar("--series-cdv-4"), getCssVar("--series-cdv-5"), getCssVar("--series-cdv-6"),
    getCssVar("--series-cdv-7"), getCssVar("--series-cdv-8"), getCssVar("--series-cdv-9"),
  ];

  function cdvLineColor(parent) {
    var n = cdvNumber(parent);
    return n ? CDV_LINE_COLORS[(n - 1) % CDV_LINE_COLORS.length] : null;
  }

  // Regroupements TRANSVERSES (hors CDV 1..9) : couleurs prises dans le reste
  // de la charte (--series-transverse-1..5 dans style.css), jamais parmi les
  // 9 couleurs CDV. Indexee sur la position stable dans KPI_DATA.parents
  // (meme source d'ordre que compareCdvOrder/byParent), jamais l'ordre
  // d'arrivee des lignes - cycle si plus de regroupements que de teintes (17
  // regroupements transverses realises actuellement, 5 teintes ici).
  var TRANSVERSE_GROUP_COLORS = [
    getCssVar("--series-transverse-1"), getCssVar("--series-transverse-2"), getCssVar("--series-transverse-3"),
    getCssVar("--series-transverse-4"), getCssVar("--series-transverse-5"),
  ];

  var transverseParentsOrder = KPI_DATA.parents.filter(function (p) { return !isCDVParent(p); }).sort(compareCdvOrder);

  function transverseGroupColor(parent) {
    var idx = transverseParentsOrder.indexOf(parent);
    if (idx === -1) return null;
    return TRANSVERSE_GROUP_COLORS[idx % TRANSVERSE_GROUP_COLORS.length];
  }

  // Couleur de reference d'un regroupement quel qu'il soit (CDV ou
  // transverse) - null pour "Sans CDV"/valeurs inconnues (pas un
  // regroupement reel de KPI_DATA.parents).
  function groupReferenceColor(parent) {
    return isCDVParent(parent) ? cdvLineColor(parent) : transverseGroupColor(parent);
  }

  // Attributs HTML partages pour un en-tete/ligne de regroupement colore par
  // sa couleur de reference (CDV ou transverse) - utilise par les 4 vues
  // affichant un detail par regroupement (Vue Departement, Vue CDV, Vue
  // Collaborateur, Vue Projet, voir CLAUDE.md). Classe "group-accent" +
  // proprietes --row-accent-bg/--row-accent-text lues par style.css ;
  // textColor est aussi retourne pour re-utilisation directe (ex. swatch).
  // Rien (chaines vides) pour "Sans CDV"/regroupements sans couleur de
  // reference - garde le traitement neutre existant.
  function groupAccentAttrs(parent) {
    var color = groupReferenceColor(parent);
    if (!color) return { className: "", style: "", color: null, textColor: null };
    var textColor = contrastTextColor(color);
    return {
      className: " group-accent",
      style: ' style="--row-accent-bg:' + color + ";--row-accent-text:" + textColor + '"',
      color: color,
      textColor: textColor,
    };
  }

  // Comme groupAccentAttrs, mais pour les lignes du tableau "Detail par
  // regroupement (Parent)" de la Vue Departement APRES consolidation par
  // groupe d'activite (voir byParentGroupedForDept) : une ligne CDV garde sa
  // couleur CDV habituelle (cdvLineColor, meme reference que partout
  // ailleurs), une ligne de groupe consolide (PIN, TRF, "Non classé"...)
  // reprend la couleur du camembert "Repartition par groupe d'activite"
  // (GROUPE_ACTIVITE_COLORS, meme classification - coherence visuelle directe
  // entre le tableau et le camembert) plutot que la palette "transverse"
  // (indexee sur des Parents INDIVIDUELS comme "PIN-1", non pertinente une
  // fois les Parents fusionnes en un seul groupe "PIN").
  function deptGroupAccentAttrs(d) {
    var color = isCDVParent(d.key) ? cdvLineColor(d.key) : (GROUPE_ACTIVITE_COLORS[d.key] || null);
    if (!color) return { className: "", style: "", color: null, textColor: null };
    var textColor = contrastTextColor(color);
    return {
      className: " group-accent",
      style: ' style="--row-accent-bg:' + color + ";--row-accent-text:" + textColor + '"',
      color: color,
      textColor: textColor,
    };
  }

  // Une teinte bleue fixe par mois calendaire (index 1 = janvier ... 12 =
  // decembre) : un mois donne garde toujours la meme couleur quel que soit le
  // nombre de mois affiches (jamais une teinte relative au rang parmi les mois
  // visibles, qui changerait de sens a chaque filtre).
  var MONTH_COLORS = [
    null,
    getCssVar("--seq-month-1"), getCssVar("--seq-month-2"), getCssVar("--seq-month-3"),
    getCssVar("--seq-month-4"), getCssVar("--seq-month-5"), getCssVar("--seq-month-6"),
    getCssVar("--seq-month-7"), getCssVar("--seq-month-8"), getCssVar("--seq-month-9"),
    getCssVar("--seq-month-10"), getCssVar("--seq-month-11"), getCssVar("--seq-month-12"),
  ];

  function monthColor(mois) {
    return MONTH_COLORS[mois] || COLOR_MUTED;
  }

  // Histogramme groupe GENERIQUE : axe X = une liste d'entites (CDV ou OBC),
  // une couleur par MOIS (MONTH_COLORS), un groupe de barres par entite, une
  // barre par mois disponible dans l'ordre chronologique - meme rendu/options
  // pour "Evolution des CDV depuis janvier" (Vue CDV) et "Evolution mensuelle
  // des OBC" (Vue OBC), factorise ici pour ne jamais diverger (memes axes,
  // meme legende cliquable par mois, meme comportement au survol, meme
  // format). `entities` = [{ key, label, title }] dans l'ordre d'affichage
  // (title = libelle du tooltip, peut differer du label court affiche en
  // abscisse - ex. CDV : label "CDV 3", title "3 - Offres & Services..." ;
  // OBC : label = title = obcDisplayLabel). `grid[key][mois]` = JH, `totalsByKey[key]`
  // = JH total sur l'integralite de "rows" tel que fourni par l'appelant (deja
  // filtre mois/pole - un mois isole degenere naturellement vers 100%, un
  // total cumule donne "part du mois dans l'annee de cette entite").
  // `unitPhrase` alimente "X JH (Y % <unitPhrase>)" dans le tooltip (ex.
  // "de la CDV" / "de l'OBC").
  //
  // Repli a prevoir si les donnees depassent un jour 12 mois (plus d'une
  // annee) : regrouper par trimestre plutot qu'empiler les mois (perdrait la
  // comparaison mois a mois) ou faire defiler horizontalement (aucun pattern
  // de scroll ailleurs sur ce site statique) - non implemente tant que ce cas
  // ne se presente pas.
  function renderMonthlyBarByEntityChart(canvasId, monthsToShow, entities, grid, totalsByKey, unitPhrase) {
    destroyChart(canvasId);

    // Nombre total de barres effectivement dessinees (mois affiches x nb
    // entites) - determine si les labels par barre restent lisibles (voir
    // DATALABELS_CONFIG.histogramMaxLabels) : un seul mois isole = une barre
    // par entite (labels visibles), "tous les mois" = jusqu'a entites x 12
    // (masques au-dela du seuil).
    var nbBarsShown = monthsToShow.length * entities.length;
    var barLabels = barDatalabelsOptions(nbBarsShown);

    var datasets = monthsToShow.map(function (m) {
      return {
        label: MONTH_NAMES[m] || ("Mois " + m),
        data: entities.map(function (e) { return round2((grid[e.key] && grid[e.key][m]) || 0); }),
        backgroundColor: monthColor(m),
        borderColor: getCssVar("--surface-1"),
        borderWidth: 1,
        borderRadius: 3,
        maxBarThickness: 16,
        datalabels: barLabels,
      };
    });

    var canvas = document.getElementById(canvasId);
    chartRegistry[canvasId] = new Chart(canvas, {
      type: "bar",
      data: {
        labels: entities.map(function (e) { return e.label; }),
        datasets: datasets,
      },
      plugins: [ChartDataLabels],
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: {
          legend: { position: "bottom", labels: { color: COLOR_TEXT, boxWidth: 10, boxHeight: 10 } },
          tooltip: {
            callbacks: {
              title: function (items) { return entities[items[0].dataIndex].title; },
              label: function (ctx) {
                var entity = entities[ctx.dataIndex];
                var total = round2(totalsByKey[entity.key] || 0);
                return ctx.dataset.label + " : " + fmt(ctx.parsed.y) + " JH (" + pct(ctx.parsed.y, total) + " " + unitPhrase + ")";
              },
            },
          },
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: COLOR_MUTED, autoSkip: false } },
          y: {
            beginAtZero: true,
            grid: { color: COLOR_GRIDLINE },
            ticks: { color: COLOR_MUTED },
            title: { display: true, text: "Jours (JH)", color: COLOR_MUTED },
          },
        },
      },
    });
  }

  // "Evolution des CDV depuis janvier" (Vue CDV) : les 9 CDV numerotees en
  // abscisse (ordre numerique croissant, jamais par volume) ; les
  // regroupements transverses sont exclus (comme le camembert) - leur volume
  // (~3x la plus grosse CDV) ecraserait l'echelle Y et empecherait de
  // comparer les CDV entre elles.
  function renderCdvHistoryChart(canvasId, rows, monthFilter) {
    var cdvParents = KPI_DATA.parents.filter(isCDVParent).sort(compareCdvOrder);
    // monthFilter accepte aussi un tableau de mois (ex. janvier..mois choisi
    // pour la presentation .pptx), en plus d'un mois isole ou de null (tous
    // les mois) - reutilise tel quel par la Vue CDV et le generateur .pptx.
    var monthsToShow = Array.isArray(monthFilter) ? monthFilter : (monthFilter ? [monthFilter] : KPI_DATA.months);

    // Une seule passe sur les lignes : grid[parent][mois] = total JH, et le
    // total par CDV (tous mois confondus dans "rows") pour la part du tooltip.
    var grid = {};
    var totalsByKey = {};
    cdvParents.forEach(function (p) { grid[p] = {}; totalsByKey[p] = 0; });
    rows.forEach(function (r) {
      if (!(r.parent in grid)) return;
      grid[r.parent][r.mois] = (grid[r.parent][r.mois] || 0) + r.jhInterne + r.jhAt;
      totalsByKey[r.parent] += r.jhInterne + r.jhAt;
    });

    var entities = cdvParents.map(function (p) { return { key: p, label: "CDV " + cdvNumber(p), title: p }; });
    renderMonthlyBarByEntityChart(canvasId, monthsToShow, entities, grid, totalsByKey, "de la CDV");
  }

  // ---------- Vue Département : ranking table ----------

  // Lignes de classement collaborateur (nom, JH interne/AT/total, barre de
  // repartition), cliquables - partagees par le classement Vue Département et
  // la liste des collaborateurs d'un pole (Vue Collaborateur, niveau pole).
  function renderCollaboratorRankingRows(tbody, data, onRowClick) {
    var maxTotal = data.reduce(function (m, d) { return Math.max(m, d.total); }, 0) || 1;

    tbody.innerHTML = data.map(function (d) {
      var interneWidth = (d.interne / maxTotal) * 100;
      var atWidth = (d.at / maxTotal) * 100;
      return '<tr data-nom="' + escapeHtml(d.key) + '">' +
        "<td>" + escapeHtml(d.key) + "</td>" +
        '<td class="num">' + fmt(d.interne) + "</td>" +
        '<td class="num">' + fmt(d.at) + "</td>" +
        '<td class="num">' + fmt(d.total) + "</td>" +
        '<td class="bar-col"><div class="cell-bar-track">' +
        '<div class="cell-bar-seg--interne" style="width:' + interneWidth.toFixed(1) + '%"></div>' +
        '<div class="cell-bar-seg--at" style="width:' + atWidth.toFixed(1) + '%"></div>' +
        "</div></td>" +
        "</tr>";
    }).join("");

    tbody.querySelectorAll("tr").forEach(function (tr) {
      tr.addEventListener("click", function () { onRowClick(tr.getAttribute("data-nom")); });
    });
  }

  function renderRankingTable(rows) {
    var tbody = document.querySelector("#dept-ranking-table tbody");
    renderCollaboratorRankingRows(tbody, byCollaborator(rows), goToCollaborator);
  }

  // ---------- Vue Département : détail par Parent (CDV / Hors CDV), arborescence Parent > Activité > Collaborateur ----------

  // Etat de depliage (persiste tant que la ligne existe, y compris a travers
  // les changements de filtre mois/CDV) et de tri, partages par tous les
  // niveaux 2/3 actuellement ouverts (un seul critere de tri global par
  // niveau, plutot qu'un tri independant par groupe deplie).
  var deptParentTableRows = []; // dernier jeu de lignes filtrees, pour re-rendre au clic sans re-appeler les filtres
  var deptExpandedParents = new Set();
  var deptExpandedActivites = new Set(); // cles "parent␟activite"
  var deptActiviteSort = { col: "total", dir: "desc" }; // defaut : JH decroissantes
  var deptCollabSort = { col: "total", dir: "desc" };

  function activiteKey(parent, activite) { return parent + "␟" + activite; }

  var TREE_COL_COUNT = 9; // Regroupement/Activite/Collaborateur, Nature, Detail, Objet de cout, Effectif, Part, Interne, AT, Total

  function sortGroups(list, sortState, getters) {
    var getter = getters[sortState.col] || getters.total;
    var mult = sortState.dir === "asc" ? 1 : -1;
    var copy = list.slice();
    copy.sort(function (x, y) {
      var vx = getter(x), vy = getter(y);
      if (typeof vx === "string") return mult * vx.localeCompare(vy);
      return mult * (vx - vy);
    });
    return copy;
  }

  function sortHeaderCell(cols, sortState, dataAttr) {
    return cols.map(function (c) {
      var active = c.sortable && sortState.col === c.key;
      var cls = (c.num ? "num " : "") + (active ? "sort-active" : "");
      var arrow = active ? (sortState.dir === "asc" ? " ▲" : " ▼") : "";
      return "<th" + (cls.trim() ? ' class="' + cls.trim() + '"' : "") +
        (c.sortable ? " data-" + dataAttr + "=\"" + c.key + "\"" : "") + ">" + escapeHtml(c.label) + arrow + "</th>";
    }).join("");
  }

  function monthCellsHtml(rows, monthsToShow) {
    return monthsToShow.map(function (m) {
      var total = sumJH(rows.filter(function (r) { return r.mois === m; })).total;
      return '<td class="num">' + (total ? fmt(total) : "–") + "</td>";
    }).join("");
  }

  function renderParentTableHead(monthsToShow) {
    var monthHeaders = monthsToShow.map(function (m) {
      return '<th class="num">' + escapeHtml(MONTH_NAMES[m] || ("M" + m)) + "</th>";
    }).join("");
    document.querySelector("#dept-parent-table thead").innerHTML =
      "<tr><th>Regroupement / Activité / Collaborateur</th><th>Nature</th><th>Détail</th>" +
      '<th>Objet de coût</th><th class="num">Effectif</th><th class="num">Part</th>' +
      '<th class="num">JH interne</th><th class="num">JH AT</th><th class="num">Total JH</th>' +
      monthHeaders + "</tr>";
  }

  var ACTIVITE_SORT_COLS = [
    { key: "label", label: "Activité", sortable: true },
    { key: "", label: "Nature", sortable: false },
    { key: "", label: "Détail", sortable: false },
    { key: "objetCout", label: "Objet de coût", sortable: true },
    // Effectif (nombre de collaborateurs distincts) : version publique -
    // colonne gardee pour l'alignement avec les 9 colonnes fixes du niveau 1
    // (voir TREE_COL_COUNT), mais son CONTENU disparait ("—", jamais triable) -
    // voir buildActiviteLevelHtml.
    { key: "nbCollab", label: "Effectif", sortable: !PUBLIC_MODE, num: true },
    { key: "", label: "Part", sortable: false, num: true },
    { key: "interne", label: "JH interne", sortable: true, num: true },
    { key: "at", label: "JH AT", sortable: true, num: true },
    { key: "total", label: "Total JH", sortable: true, num: true },
  ];
  var ACTIVITE_SORT_GETTERS = {
    label: function (a) { return a.key.toLowerCase(); },
    objetCout: function (a) { return (a.rows[0].objetCout || "").toLowerCase(); },
    nbCollab: function (a) { return new Set(a.rows.map(function (r) { return r.nom; })).size; },
    interne: function (a) { return a.interne; },
    at: function (a) { return a.at; },
    total: function (a) { return a.total; },
  };

  var COLLAB_SORT_COLS = [
    { key: "label", label: "Collaborateur", sortable: true },
    { key: "poleOgur", label: "Pôle OGUR", sortable: true },
    { key: "", label: "Détail", sortable: false },
    { key: "", label: "Objet de coût", sortable: false },
    { key: "", label: "Effectif", sortable: false, num: true },
    { key: "", label: "Part", sortable: false, num: true },
    { key: "interne", label: "JH interne", sortable: true, num: true },
    { key: "at", label: "JH AT", sortable: true, num: true },
    { key: "total", label: "Total JH", sortable: true, num: true },
  ];
  var COLLAB_SORT_GETTERS = {
    label: function (c) { return c.key.toLowerCase(); },
    poleOgur: function (c) { return (c.rows[0].poleOgur || "").toLowerCase(); },
    interne: function (c) { return c.interne; },
    at: function (c) { return c.at; },
    total: function (c) { return c.total; },
  };

  function mismatchRowHtml(label, sumValue, refValue, monthsToShow) {
    if (Math.abs(sumValue - refValue) <= 0.01) return "";
    return '<tr class="tree-mismatch-row"><td colspan="' + (TREE_COL_COUNT + monthsToShow.length) + '" class="tree-mismatch">' +
      "⚠ Écart de cohérence : " + escapeHtml(label) + " (" + fmt(sumValue) + " JH) ≠ " + fmt(refValue) + " JH attendu." +
      "</td></tr>";
  }

  // Niveau 3 : collaborateurs ayant saisi (JH > 0) sur une activite donnee.
  function buildCollabLevelHtml(activiteGroup, monthsToShow) {
    var collabs = byCollaborator(activiteGroup.rows).filter(function (c) { return c.total > 0; });
    collabs = sortGroups(collabs, deptCollabSort, COLLAB_SORT_GETTERS);
    var activiteTotal = round2(activiteGroup.total);

    var subheader = '<tr class="tree-subheader">' +
      sortHeaderCell(COLLAB_SORT_COLS, deptCollabSort, "sort-collab") +
      monthsToShow.map(function () { return '<th class="num"></th>'; }).join("") +
      "</tr>";

    var rows = collabs.map(function (c) {
      var monthCells = monthCellsHtml(c.rows, monthsToShow);
      return '<tr class="tree-row tree-row--collab">' +
        '<td><span class="tree-toggle"></span>' + escapeHtml(c.key) + "</td>" +
        "<td>" + escapeHtml(c.rows[0].poleOgur || "—") + "</td>" +
        "<td>—</td><td>—</td>" +
        '<td class="num">—</td>' +
        '<td class="num">' + pct(c.total, activiteTotal) + "</td>" +
        '<td class="num">' + fmt(c.interne) + "</td>" +
        '<td class="num">' + fmt(c.at) + "</td>" +
        '<td class="num">' + fmt(c.total) + "</td>" +
        monthCells + "</tr>";
    }).join("");

    var sumCheck = round2(collabs.reduce(function (s, c) { return s + c.total; }, 0));
    return subheader + rows + mismatchRowHtml("somme des collaborateurs de l'activité", sumCheck, activiteTotal, monthsToShow);
  }

  // Niveau 2 : activites/projets composant un Parent.
  function buildActiviteLevelHtml(parentGroup, monthsToShow) {
    var activites = sortGroups(byActivite(parentGroup.rows), deptActiviteSort, ACTIVITE_SORT_GETTERS);
    var parentTotal = round2(parentGroup.total);

    var subheader = '<tr class="tree-subheader">' +
      sortHeaderCell(ACTIVITE_SORT_COLS, deptActiviteSort, "sort-activite") +
      monthsToShow.map(function () { return '<th class="num"></th>'; }).join("") +
      "</tr>";

    var rows = activites.map(function (a) {
      var key = activiteKey(parentGroup.key, a.key);
      var isOpen = !PUBLIC_MODE && deptExpandedActivites.has(key);
      var repRow = a.rows[0];
      var isProjet = repRow.type === "Projet";
      var code = isProjet ? projectCode(a.key) : "";
      // Effectif (collaborateurs distincts) et niveau 3 (buildCollabLevelHtml) :
      // nominatifs, absents en version publique - "—" plutot qu'un chevron/
      // depliage qui ne menerait nulle part.
      var nbCollabCell = PUBLIC_MODE ? "—" : fmtInt(new Set(a.rows.map(function (r) { return r.nom; })).size);
      var toggleAttrs = PUBLIC_MODE ? "" :
        ' data-toggle="activite" data-parent="' + escapeHtml(parentGroup.key) + '" data-activite="' + escapeHtml(a.key) + '"';
      var chevron = PUBLIC_MODE ? "" : '<span class="tree-toggle">▸</span>';
      var monthCells = monthCellsHtml(a.rows, monthsToShow);

      var rowHtml = '<tr class="tree-row tree-row--activite' + (isOpen ? " tree-row--open" : "") + '"' + toggleAttrs + '>' +
        "<td>" + chevron + escapeHtml(a.key) + "</td>" +
        '<td><span class="badge ' + (isProjet ? "badge--projet" : "") + '">' + (isProjet ? "Projet" : "Hors projet") + "</span></td>" +
        "<td>" + (code ? escapeHtml(code) : "—") + "</td>" +
        "<td>" + escapeHtml(repRow.objetCout || "—") + "</td>" +
        '<td class="num">' + nbCollabCell + "</td>" +
        '<td class="num">—</td>' +
        '<td class="num">' + fmt(a.interne) + "</td>" +
        '<td class="num">' + fmt(a.at) + "</td>" +
        '<td class="num">' + fmt(a.total) + "</td>" +
        monthCells + "</tr>";

      if (isOpen) rowHtml += buildCollabLevelHtml(a, monthsToShow);
      return rowHtml;
    }).join("");

    var sumCheck = round2(activites.reduce(function (s, a) { return s + a.total; }, 0));
    return subheader + rows + mismatchRowHtml("somme des activités du regroupement", sumCheck, parentTotal, monthsToShow);
  }

  function renderParentTable(rows) {
    deptParentTableRows = rows;
    var monthsToShow = deptMonthFilter ? [deptMonthFilter] : KPI_DATA.months;
    renderParentTableHead(monthsToShow);

    var tbody = document.querySelector("#dept-parent-table tbody");
    // Les CDV restent detaillees individuellement, les Parents non-CDV sont
    // consolides par groupe d'activite (meme classification que le camembert
    // "Repartition par groupe d'activite") - voir byParentGroupedForDept.
    var data = byParentGroupedForDept(rows);

    if (data.length === 0) {
      tbody.innerHTML = '<tr><td colspan="' + (TREE_COL_COUNT + monthsToShow.length) + '" class="empty-state">Aucune donnée pour cette sélection.</td></tr>';
      return;
    }

    // Controle de coherence : somme des lignes affichees (CDV detaillees +
    // groupes non-CDV + "Non classé") = total departement sur le meme filtre
    // (les lignes "Générique" sont deja exclues en amont, des l'export - voir
    // scripts/export_data.py - donc deja absentes de `rows` ici).
    var sumLignes = round2(data.reduce(function (s, d) { return s + d.total; }, 0));
    var totalDeptCheck = round2(sumJH(rows).total);
    if (Math.abs(sumLignes - totalDeptCheck) > 0.01) {
      console.error("Incohérence Vue Département (Détail par regroupement) : somme des lignes affichées (" +
        sumLignes + " JH) différente du total département sur le même filtre (" + totalDeptCheck + " JH).");
    }

    tbody.innerHTML = data.map(function (d) {
      var isOpen = deptExpandedParents.has(d.key);
      var cdv = isCDVParent(d.key);
      var nbProjets = distinctProjectCount(d.rows);
      var monthCells = monthCellsHtml(d.rows, monthsToShow);
      // Couleur de reference du regroupement (CDV ou groupe d'activite),
      // voir deptGroupAccentAttrs.
      var accent = deptGroupAccentAttrs(d);

      var rowHtml = '<tr class="tree-row tree-row--parent' + accent.className +
        (isOpen ? " tree-row--open" : "") + '"' + accent.style + ' ' +
        'data-toggle="parent" data-parent="' + escapeHtml(d.key) + '">' +
        '<td><span class="tree-toggle">▸</span>' + escapeHtml(d.key) + "</td>" +
        '<td><span class="badge ' + (cdv ? "badge--projet" : "") + '">' + (cdv ? "CDV" : "Transverse") + "</span></td>" +
        "<td>—</td><td>—</td>" +
        '<td class="num">' + fmtInt(nbProjets) + "</td>" +
        '<td class="num">—</td>' +
        '<td class="num">' + fmt(d.interne) + "</td>" +
        '<td class="num">' + fmt(d.at) + "</td>" +
        '<td class="num">' + fmt(d.total) + "</td>" +
        monthCells + "</tr>";

      if (isOpen) rowHtml += buildActiviteLevelHtml(d, monthsToShow);
      return rowHtml;
    }).join("");

    wireDeptTreeEvents(tbody);
  }

  function wireDeptTreeEvents(tbody) {
    tbody.querySelectorAll("[data-toggle]").forEach(function (tr) {
      tr.addEventListener("click", function () {
        var type = tr.getAttribute("data-toggle");
        if (type === "parent") {
          var pKey = tr.getAttribute("data-parent");
          if (deptExpandedParents.has(pKey)) deptExpandedParents.delete(pKey);
          else deptExpandedParents.add(pKey);
        } else if (type === "activite") {
          var key = activiteKey(tr.getAttribute("data-parent"), tr.getAttribute("data-activite"));
          if (deptExpandedActivites.has(key)) deptExpandedActivites.delete(key);
          else deptExpandedActivites.add(key);
        }
        renderParentTable(deptParentTableRows);
      });
    });

    tbody.querySelectorAll("[data-sort-activite]").forEach(function (th) {
      th.addEventListener("click", function () {
        var col = th.getAttribute("data-sort-activite");
        if (deptActiviteSort.col === col) deptActiviteSort.dir = deptActiviteSort.dir === "asc" ? "desc" : "asc";
        else { deptActiviteSort.col = col; deptActiviteSort.dir = (col === "label" || col === "objetCout") ? "asc" : "desc"; }
        renderParentTable(deptParentTableRows);
      });
    });

    tbody.querySelectorAll("[data-sort-collab]").forEach(function (th) {
      th.addEventListener("click", function () {
        var col = th.getAttribute("data-sort-collab");
        if (deptCollabSort.col === col) deptCollabSort.dir = deptCollabSort.dir === "asc" ? "desc" : "asc";
        else { deptCollabSort.col = col; deptCollabSort.dir = (col === "label" || col === "poleOgur") ? "asc" : "desc"; }
        renderParentTable(deptParentTableRows);
      });
    });
  }

  // Trouve la ligne "Détail par regroupement (Parent)" par un IDENTIFIANT
  // fiable (l'attribut data-parent, jamais la position dans le tableau).
  function findDeptParentRow(key) {
    var rows = document.querySelectorAll('#dept-parent-table tbody tr[data-toggle="parent"]');
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].getAttribute("data-parent") === key) return rows[i];
    }
    return null;
  }

  // Navigation graphique -> tableau, depuis une barre cliquee sur "Répartition
  // par regroupement (Parent)" (dept-parent-chart) : deplie (si besoin),
  // defile et surligne la ligne correspondante du tableau "Détail par
  // regroupement (Parent)". `d` = groupe issu de byParent(parentRows), memes
  // lignes que celles du graphique - MAIS le tableau, lui, consolide les
  // Parents non-CDV par groupe d'activite (byParentGroupedForDept, voir
  // CLAUDE.md) : une barre "PIN-1" individuelle du graphique correspond donc
  // a la ligne consolidee "PIN" du tableau, jamais a une ligne "PIN-1"
  // propre qui n'existe pas dans ce tableau - d'ou la resolution par
  // groupeActivite pour tout Parent non-CDV (la cle du graphique elle-meme,
  // d.key, reste le bon identifiant pour les CDV, qui restent individuelles
  // dans les deux).
  function navigateToDeptParentRow(d) {
    var key = isCDVParent(d.key) ? d.key : ((d.rows[0] && d.rows[0].groupeActivite) || "Non classé");
    var row = findDeptParentRow(key);
    if (!row) {
      showToast("Cette ligne n'est pas visible avec les filtres actuels.");
      return;
    }
    if (!deptExpandedParents.has(key)) {
      deptExpandedParents.add(key);
      renderParentTable(deptParentTableRows);
      row = findDeptParentRow(key); // renderParentTable recree le DOM - la reference precedente est perimee
      if (!row) return;
    }
    row.scrollIntoView({ behavior: "smooth", block: "center" });
    flashHighlightRow(row);
  }

  // ---------- Vue CDV : toute l'activité rattachée (projets et hors projet) par regroupement ----------

  var cdvFilter = "cdv"; // "all" | "cdv" | "hors-cdv" — par defaut, seulement les 9 CDV numerotees
  var cdvMonthFilter = null; // null = tous les mois (cumulé)
  var cdvPoleFilter = null; // null = tous les pôles OGUR
  var cdvPerimetre = "all"; // "all" | "projets" | "hors-projets"

  // Etat de depliage du "Détail par CDV" (accordeon <details>/<summary>) - par
  // defaut natif, <details> ne persiste PAS son etat ouvert/ferme a travers un
  // re-rendu (container.innerHTML recree des elements neufs a chaque appel).
  // Trace desormais explicitement quelles CDV sont ouvertes (cdvExpandedParents)
  // pour que le depliage d'une ACTIVITE (qui redessine tout le conteneur, voir
  // plus bas) ne referme pas la CDV en cours de consultation - synchronise via
  // l'evenement natif "toggle" (clic sur <summary>), jamais par un data-toggle
  // manuel comme les autres accordeons du site (ce niveau reste <details>
  // natif, seul le niveau activite en dessous utilise le data-toggle/Set).
  var cdvExpandedParents = new Set();

  // Lignes ACTIVITE repliees par defaut (Set vide) - cle = activiteKey(parent,
  // activite), meme convention que le niveau Activite de la Vue Département.
  // Plusieurs activites depliables simultanement ; l'etat persiste a travers
  // les changements de filtre tant que l'activite reste visible (jamais
  // reinitialise ailleurs que par un clic).
  var cdvExpandedActivites = new Set();

  // Dernier jeu de "parents" rendu par renderCdvDrilldown - permet de re-rendre
  // le conteneur au clic sur une activite sans recalculer depuis renderCdvView
  // (memes filtres, memes donnees, juste un changement d'etat de depliage).
  var cdvDrilldownParents = [];

  // Libelles/suffixes derives du perimetre courant, reutilises par les tuiles,
  // titres de graphiques et textes d'aide pour que toute la vue reste coherente
  // avec le selecteur, sans dupliquer la logique a chaque endroit.
  function cdvPerimetreLabel() {
    if (cdvPerimetre === "projets") return "Projets uniquement";
    if (cdvPerimetre === "hors-projets") return "Hors projets";
    return "Ensemble des activités";
  }

  function cdvPerimetreSuffix() {
    if (cdvPerimetre === "projets") return " (projets)";
    if (cdvPerimetre === "hors-projets") return " (hors projets)";
    return "";
  }

  function renderCdvView() {
    var baseRows = filterByMonth(allRows, cdvMonthFilter);
    if (cdvPoleFilter) baseRows = baseRows.filter(function (r) { return r.poleOgur === cdvPoleFilter; });
    var perimeterRows = filterByPerimetre(baseRows, cdvPerimetre);
    var rows = filterByCdv(perimeterRows, cdvFilter);
    var s = sumJH(rows);
    var nbActivites = new Set(rows.map(function (r) { return r.activite; })).size;
    var parents = byParent(rows).filter(function (p) { return p.total > 0; });

    var suffix = cdvPerimetreSuffix();
    var tiles = [
      { label: cdvPerimetre === "projets" ? "Projets distincts" : "Activités distinctes", value: fmtInt(nbActivites), cls: "" },
      { label: "Regroupements concernés", value: fmtInt(parents.length), cls: "" },
      { label: "JH interne" + suffix, value: fmt(s.interne), cls: "series-interne" },
      { label: "JH AT" + suffix, value: fmt(s.at), cls: "series-at" },
      { label: "Total JH" + suffix, value: fmt(s.total), cls: "" },
    ];
    document.getElementById("cdv-tiles").innerHTML = tiles.map(function (t) {
      return '<div class="stat-tile"><p class="stat-tile-label">' + escapeHtml(t.label) +
        '</p><p class="stat-tile-value ' + (t.cls || "") + '">' + t.value + "</p></div>";
    }).join("");

    // Reconciliation : perimetre "Ensemble" + regroupement "Tous" doit
    // retomber exactement sur le total departement (mois/pole confondus,
    // lignes "Générique" deja exclues a l'export) - sinon une regression a
    // ete introduite dans un des filtres ci-dessus.
    if (cdvPerimetre === "all" && cdvFilter === "all") {
      var totalDepartement = sumJH(baseRows).total;
      if (Math.abs(totalDepartement - s.total) > 0.01) {
        console.warn(
          "Vue CDV : le total \"Ensemble des activités\" (" + s.total + " JH) ne se réconcilie pas avec " +
          "le total département sur le même filtre mois/pôle (" + totalDepartement + " JH)."
        );
      }
    }

    renderParentChart("cdv-chart", "cdv-chart-wrap", rows);
    // Toujours restreint aux 9 CDV numerotees, quel que soit le segmented cdvFilter
    // (le camembert n'a pas de sens en mode "Hors CDV") - respecte en revanche
    // le perimetre et les filtres mois/pole OGUR.
    renderCdvPieChart("cdv-pie-chart", filterByCdv(perimeterRows, "cdv"));
    // Focus CDV8 et evolution depuis janvier gardent leur propre exemption du
    // filtre mois/pole (toujours cumules/tous mois), mais suivent desormais
    // le perimetre comme demande.
    renderCdv8FocusChart("cdv8-focus-chart", filterByCdv(filterByPerimetre(allRows, cdvPerimetre), cdvFilter));
    // Contrairement au Focus CDV8, ce graphique suit desormais aussi les
    // filtres mois/pole OGUR (comme demande) - il reutilise perimeterRows,
    // deja filtre par baseRows (mois/pole) + perimetre. Toujours restreint aux
    // 9 CDV numerotees (transverse exclu, comme le camembert).
    renderCdvHistoryChart("cdv-evolution-chart", filterByCdv(perimeterRows, "cdv"), cdvMonthFilter);
    renderCdvDrilldown(document.getElementById("cdv-drilldown"), parents);

    document.getElementById("cdv-chart-title").textContent = "JH par CDV" + suffix;
    document.getElementById("cdv-drilldown-title").textContent = "Détail par CDV" + suffix;
    document.getElementById("cdv-drilldown-hint").textContent = cdvPerimetre === "projets"
      ? "Cliquez sur un regroupement pour voir la liste de ses projets (code, collaborateurs, jours par mois)."
      : "Cliquez sur un regroupement pour voir le détail de ses activités (code, nature, collaborateurs, jours par mois).";
    document.getElementById("cdv-pie-hint").textContent = "Les regroupements transverses ne sont pas comptés ici " +
      "(100% = les 9 CDV numérotées) — périmètre : " + cdvPerimetreLabel().toLowerCase() + ".";
    document.getElementById("cdv8-focus-hint").textContent = "Répartition du temps passé sur la CDV 8 (" +
      cdvPerimetreLabel().toLowerCase() + ") entre les activités \"Socle\" et le reste.";
    document.getElementById("cdv-evolution-hint").textContent = cdvPerimetreLabel() + " (regroupements transverses " +
      "non comptés), JH par mois — un groupe de barres par CDV (1 à 9), une barre par mois. Cliquez sur la légende " +
      "pour isoler ou masquer un mois.";

    var hint = document.getElementById("cdv-month-hint");
    hint.textContent = cdvMonthFilter
      ? "Chiffres du mois sélectionné uniquement (Focus CDV 8 reste sur toute la période)."
      : "Chiffres cumulés sur les " + KPI_DATA.months.length + " mois disponibles.";
  }

  // Camembert (donut) de repartition des JH entre les 9 CDV numerotees, dans
  // l'ordre horaire 1 a 9 (Chart.js dessine les parts dans l'ordre du tableau
  // "data", en partant de midi) - jamais trie par taille. Les regroupements
  // transverses sont exclus (pas une part "Transverse") : le titre du
  // graphique definit un perimetre ferme aux 9 CDV, cf. CLAUDE.md.
  function renderCdvPieChart(canvasId, rows) {
    destroyChart(canvasId);
    var data = byParent(rows).filter(function (d) { return d.total > 0; });
    var total = data.reduce(function (s, d) { return s + d.total; }, 0);

    var surface = getCssVar("--surface-1");
    var colors = data.map(function (d) { return cdvLineColor(d.key); });
    // Chaque CDV a sa propre teinte de charte (voir CDV_LINE_COLORS) : un
    // lisere uniforme suffit desormais a separer les parts, plus besoin de
    // traitement special pour la CDV 9.
    var borderColors = data.map(function () { return surface; });
    var borderWidths = data.map(function () { return 2; });

    var canvas = document.getElementById(canvasId);
    chartRegistry[canvasId] = new Chart(canvas, {
      type: "doughnut",
      data: {
        labels: data.map(function (d) { return d.key; }),
        datasets: [{
          data: data.map(function (d) { return round2(d.total); }),
          backgroundColor: colors,
          borderColor: borderColors,
          borderWidth: borderWidths,
        }],
      },
      plugins: [ChartDataLabels],
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        // Navigation part cliquee -> "Détail par CDV" (voir
        // navigateToCdvParentRow) : recupere l'element cliqué via les
        // `elements` fournis nativement par Chart.js (equivalent a
        // getElementsAtEventForMode, deja resolu par Chart.js lui-meme).
        onClick: function (evt, elements) {
          if (!elements.length) return;
          var d = data[elements[0].index];
          if (d) navigateToCdvParentRow(d.key);
        },
        onHover: function (evt, elements) {
          evt.native.target.style.cursor = elements.length ? "pointer" : "";
        },
        plugins: {
          legend: { position: "bottom", labels: { color: COLOR_TEXT, boxWidth: 10, boxHeight: 10 } },
          tooltip: {
            callbacks: {
              label: function (ctx) {
                return ctx.label + " : " + fmt(ctx.parsed) + " JH (" + pct(ctx.parsed, total) + ")";
              },
            },
          },
          datalabels: pieDatalabelsOptions(colors, total),
        },
      },
    });

    // Ligne de rappel sous le graphique : JH representees + perimetre/filtres
    // actifs, pour qu'une diapositive exportee reste lisible hors contexte du
    // site (le lecteur n'a pas les selecteurs sous les yeux).
    var caption = document.getElementById("cdv-pie-total");
    if (caption) {
      var contextParts = [
        cdvPerimetreLabel(),
        cdvMonthFilter ? (MONTH_NAMES[cdvMonthFilter] || "Mois " + cdvMonthFilter) : "Tous les mois",
      ];
      if (cdvPoleFilter) contextParts.push("pôle " + cdvPoleFilter);
      caption.innerHTML = "<span>" + fmt(total) + " JH représentées</span><span>" +
        escapeHtml(contextParts.join(" · ")) + "</span>";
    }
  }

  // ---------- Vue Département : répartition par groupe d'activité ----------

  // Palette dediee (voir --groupe-* dans style.css), volontairement distincte
  // de CDV_LINE_COLORS pour ne jamais laisser croire qu'une part de ce
  // camembert correspond a une CDV precise (la part "CDV" agrege les 9).
  var GROUPE_ACTIVITE_COLORS = {
    "CDV": getCssVar("--groupe-cdv"),
    "PIN": getCssVar("--groupe-pin"),
    "Activité post projets": getCssVar("--groupe-post-projets"),
    "TRF": getCssVar("--groupe-trf"),
    "Veille": getCssVar("--groupe-veille"),
    "Activité MASSENA": getCssVar("--groupe-massena"),
    "Activité MEGA": getCssVar("--groupe-mega"),
    "AIE": getCssVar("--groupe-aie"),
    "Activité RUN": getCssVar("--groupe-run"),
    "Activité diverses": getCssVar("--groupe-diverses"),
    "Rituels internes opérationnels": getCssVar("--groupe-rituels-op"),
    "Activité de MANAGEMENT": getCssVar("--groupe-management"),
    "Rituels internes RH": getCssVar("--groupe-rituels-rh"),
    "Gouvernance du département": getCssVar("--groupe-gouvernance"),
    "Non classé": getCssVar("--groupe-non-classe"),
  };

  // Totaux JH par groupe d'activite, dans l'ordre fixe de la table de
  // reference (jamais trie par taille - "Non classé" toujours en dernier,
  // deja garanti par l'ordre de groupesActiviteOrder) ; un groupe a 0 JH sous
  // le filtre actif disparait, plutot que d'afficher une part vide. Extrait
  // de renderGroupeActiviteChart pour etre reutilise tel quel par les notes
  // d'analyse du PPT (buildActiviteSlideNote) - jamais un second calcul.
  function groupeActiviteTotals(rows) {
    var order = KPI_DATA.groupesActiviteOrder || [];
    var totalsByGroupe = {};
    rows.forEach(function (r) {
      var groupe = r.groupeActivite || "Non classé";
      var s = totalsByGroupe[groupe] || (totalsByGroupe[groupe] = 0);
      totalsByGroupe[groupe] = s + r.jhInterne + r.jhAt;
    });
    return order.map(function (groupe) {
      return { key: groupe, total: totalsByGroupe[groupe] || 0 };
    }).filter(function (d) { return d.total > 0; });
  }

  function renderGroupeActiviteChart(canvasId, rows) {
    destroyChart(canvasId);

    var data = groupeActiviteTotals(rows);
    var total = data.reduce(function (s, d) { return s + d.total; }, 0);
    var colors = data.map(function (d) { return GROUPE_ACTIVITE_COLORS[d.key] || COLOR_MUTED; });

    var canvas = document.getElementById(canvasId);
    chartRegistry[canvasId] = new Chart(canvas, {
      type: "doughnut",
      data: {
        labels: data.map(function (d) { return d.key; }),
        datasets: [{
          data: data.map(function (d) { return round2(d.total); }),
          backgroundColor: colors,
          borderColor: getCssVar("--surface-1"),
          borderWidth: 2,
        }],
      },
      plugins: [ChartDataLabels],
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: {
          legend: { position: "bottom", labels: { color: COLOR_TEXT, boxWidth: 10, boxHeight: 10 } },
          tooltip: {
            callbacks: {
              label: function (ctx) {
                return ctx.label + " : " + fmt(ctx.parsed) + " JH (" + pct(ctx.parsed, total) + ")";
              },
            },
          },
          datalabels: pieDatalabelsOptions(colors, total),
        },
      },
    });

    var caption = document.getElementById("dept-groupe-total");
    if (caption) {
      var contextParts = [deptMonthFilter ? (MONTH_NAMES[deptMonthFilter] || "Mois " + deptMonthFilter) : "Tous les mois"];
      if (deptPoleFilter) contextParts.push("pôle " + deptPoleFilter);
      caption.innerHTML = "<span>" + fmt(total) + " JH représentées</span><span>" +
        escapeHtml(contextParts.join(" · ")) + "</span>";
    }
  }

  // Colonnes fixes du tableau "Détail par CDV" (Code, Activité, Nature, Objet
  // de coût, Collaborateurs, Interne, AT, Total) - le nombre de colonnes mois
  // s'y ajoute (KPI_DATA.months.length), utilise pour le colspan de la ligne
  // collaborateurs depliee.
  var CDV_DRILLDOWN_FIXED_COLS = 8;

  // Collaborateurs distincts ayant saisi JH > 0 sur UNE activite (au sens de
  // byActivite), sur le perimetre deja applique a act.rows par renderCdvView
  // (mois/pole/perimetre/CDV) - act.rows sont deja des lignes brutes filtrees,
  // pas besoin de rejoindre via un groupKey comme la Vue Projet. Reutilise
  // byCollaborator (= groupSum par nom, deja trie JH decroissant), ne garde
  // que les collaborateurs a JH total > 0 - les lignes "Générique" sont deja
  // exclues en amont de allRows a l'export, jamais presentes ici.
  function cdvActivityCollaborators(activiteGroup) {
    return byCollaborator(activiteGroup.rows).filter(function (c) { return c.total > 0; });
  }

  // HTML du panneau collaborateurs deplie sous une ligne activite - meme
  // principe que buildProjetCollabDetailHtml (Vue Projet) : une ligne <tr>
  // pleine largeur, classe "tree-row tree-row--collab" (accordeon deja
  // utilise ailleurs, aucun nouveau composant), contenant les collaborateurs
  // avec leur pôle OGUR, JH interne/AT/total et detail mensuel coherent avec
  // le filtre mois actif (un seul mois si filtre, tous les mois sinon).
  function buildCdvActivityCollabDetailHtml(act, colspan) {
    var collabs = cdvActivityCollaborators(act);

    // Controle de cohérence : le nombre de collaborateurs deplies ici doit
    // correspondre EXACTEMENT a la colonne "Collaborateurs" deja affichee sur
    // la ligne activite (nbCollab, meme perimetre) - signale plutot que
    // d'ignorer un eventuel ecart (ex. une ligne brute a 0 JH exactement,
    // comptee dans nbCollab mais pas ici puisqu'elle ne represente aucune
    // saisie reelle).
    if (collabs.length !== act.nbCollab) {
      console.error("Vue CDV : incohérence collaborateurs pour l'activité " +
        act.key + " - liste dépliée (" + collabs.length +
        ") différente de la colonne Collaborateurs (" + act.nbCollab + ").");
    }

    if (collabs.length === 0) {
      return '<tr class="tree-row tree-row--collab"><td colspan="' + colspan + '">' +
        '<span class="muted">Aucun collaborateur avec saisie sur cette sélection.</span></td></tr>';
    }

    var monthsToShow = cdvMonthFilter ? [cdvMonthFilter] : KPI_DATA.months;
    var monthHeaders = monthsToShow.map(function (m) {
      return '<th class="num">' + escapeHtml(MONTH_NAMES[m] || ("M" + m)) + "</th>";
    }).join("");

    var rowsHtml = collabs.map(function (c) {
      var monthCells = monthCellsHtml(c.rows, monthsToShow);
      return "<tr>" +
        "<td>" + escapeHtml(c.key) + "</td>" +
        "<td>" + escapeHtml(c.rows[0].poleOgur || "—") + "</td>" +
        '<td class="num">' + fmt(c.interne) + "</td>" +
        '<td class="num">' + fmt(c.at) + "</td>" +
        '<td class="num">' + fmt(c.total) + "</td>" +
        monthCells +
        "</tr>";
    }).join("");

    return '<tr class="tree-row tree-row--collab"><td colspan="' + colspan + '">' +
      '<div class="parent-group-table-wrap"><table>' +
      "<thead><tr><th>Collaborateur</th><th>Pôle OGUR</th>" +
      '<th class="num">Interne</th><th class="num">AT</th><th class="num">Total</th>' +
      monthHeaders +
      "</tr></thead><tbody>" + rowsHtml + "</tbody></table></div>" +
      "</td></tr>";
  }

  function renderCdvDrilldown(container, parents) {
    cdvDrilldownParents = parents;

    if (parents.length === 0) {
      container.innerHTML = '<p class="empty-state">' +
        (cdvPerimetre === "projets" ? "Aucun projet" : "Aucune activité") + " pour cette sélection.</p>";
      return;
    }

    var monthCols = KPI_DATA.months.map(function (m) { return MONTH_NAMES[m] || ("M" + m); });
    var monthHeaders = monthCols.map(function (label) { return '<th class="num">' + escapeHtml(label) + "</th>"; }).join("");
    // Colonne "Collaborateurs" + son depliage : nominatifs, absents en
    // version publique - totalCols reduit d'autant (jamais de colspan
    // desaligne entre thead et tbody).
    var totalCols = (PUBLIC_MODE ? CDV_DRILLDOWN_FIXED_COLS - 1 : CDV_DRILLDOWN_FIXED_COLS) + monthCols.length;

    container.innerHTML = parents.map(function (p) {
      var activites = byActivite(p.rows);
      var rowsHtml = activites.map(function (act) {
        var repRow = act.rows[0];
        var isProjet = repRow.type === "Projet";
        // Code reste une colonne propre aux projets : "—" pour les activites
        // hors projet plutot que masquer la colonne. Collaborateurs, en
        // revanche, est desormais affiche pour TOUTE activite (projet ou non) -
        // chaque ligne activite est cliquable et deplie ses collaborateurs,
        // afficher "—" ici serait incohérent avec ce depliage possible.
        var code = isProjet ? projectCode(act.key) : "";
        var label = isProjet ? projectLabel(act.key) : act.key;
        var monthTotals = byMonth(act.rows);
        var monthCells = monthTotals.map(function (m) {
          return '<td class="num">' + (m.total ? fmt(m.total) : "–") + "</td>";
        }).join("");

        var actKey = activiteKey(p.key, act.key);
        var isActOpen = !PUBLIC_MODE && cdvExpandedActivites.has(actKey);
        var toggleAttrs = PUBLIC_MODE ? "" :
          ' data-toggle="activite" data-parent="' + escapeHtml(p.key) + '" data-activite="' + escapeHtml(act.key) + '"';
        var chevron = PUBLIC_MODE ? "" : '<span class="tree-toggle">▸</span>';
        var collabCell = "";
        if (!PUBLIC_MODE) {
          act.nbCollab = new Set(act.rows.map(function (r) { return r.nom; })).size;
          collabCell = '<td class="num">' + fmtInt(act.nbCollab) + "</td>";
        }
        var actRow = '<tr class="' + (isActOpen ? "tree-row--open" : "") + '"' + toggleAttrs + '>' +
          "<td>" + chevron + (code ? escapeHtml(code) : "—") + "</td>" +
          "<td>" + escapeHtml(label) + "</td>" +
          '<td><span class="badge ' + (isProjet ? "badge--projet" : "") + '">' + (isProjet ? "Projet" : "Hors projet") + "</span></td>" +
          "<td>" + escapeHtml(repRow.objetCout || "") + "</td>" +
          collabCell +
          '<td class="num">' + fmt(act.interne) + "</td>" +
          '<td class="num">' + fmt(act.at) + "</td>" +
          '<td class="num">' + fmt(act.total) + "</td>" +
          monthCells +
          "</tr>";

        if (isActOpen) actRow += buildCdvActivityCollabDetailHtml(act, totalCols);
        return actRow;
      }).join("");

      var cdv = isCDVParent(p.key);
      var unite = cdvPerimetre === "projets" ? " projet(s)" : " activité(s)";
      // Couleur de reference du regroupement (CDV ou transverse), identique
      // aux 3 autres vues - voir groupAccentAttrs/CLAUDE.md.
      var accent = groupAccentAttrs(p.key);
      var isCdvOpen = cdvExpandedParents.has(p.key);
      return '<details class="parent-group" data-parent="' + escapeHtml(p.key) + '"' + (isCdvOpen ? " open" : "") + '>' +
        "<summary class=\"" + accent.className.trim() + "\"" + accent.style + ">" +
        '<span class="parent-group-name">' + escapeHtml(p.key) +
        ' <span class="badge ' + (cdv ? "badge--projet" : "") + '">' + (cdv ? "CDV" : "Transverse") + "</span></span>" +
        '<span class="parent-group-total">' + fmt(p.total) + " JH — " + activites.length + unite + "</span>" +
        "</summary>" +
        '<div class="parent-group-table-wrap"><table>' +
        "<thead><tr><th>Code</th><th>Activité</th><th>Nature</th><th>Objet de coût</th>" +
        (PUBLIC_MODE ? "" : '<th class="num">Collaborateurs</th>') +
        '<th class="num">Interne</th><th class="num">AT</th><th class="num">Total</th>' +
        monthHeaders +
        "</tr></thead><tbody>" + rowsHtml + "</tbody></table></div>" +
        "</details>";
    }).join("");

    wireCdvDrilldownEvents(container);
  }

  function wireCdvDrilldownEvents(container) {
    // Niveau CDV (<details> natif) : pas de re-rendu au clic (le navigateur
    // gere l'ouverture/fermeture visuelle lui-meme), seulement une
    // synchronisation de l'etat pour qu'un re-rendu ULTERIEUR (declenche par
    // le depliage d'une activite, ou un changement de filtre) sache quelles
    // CDV etaient ouvertes et les rouvre a l'identique.
    container.querySelectorAll("details.parent-group").forEach(function (details, idx) {
      var key = cdvDrilldownParents[idx] ? cdvDrilldownParents[idx].key : null;
      if (!key) return;
      details.addEventListener("toggle", function () {
        if (details.open) cdvExpandedParents.add(key);
        else cdvExpandedParents.delete(key);
      });
    });

    // Niveau activite : clic -> depliage collaborateurs, re-rendu complet du
    // conteneur (l'etat CDV ci-dessus est prealablement synchronise, donc
    // preserve a travers ce re-rendu).
    container.querySelectorAll('tr[data-toggle="activite"]').forEach(function (tr) {
      tr.addEventListener("click", function () {
        var key = activiteKey(tr.getAttribute("data-parent"), tr.getAttribute("data-activite"));
        if (cdvExpandedActivites.has(key)) cdvExpandedActivites.delete(key);
        else cdvExpandedActivites.add(key);
        renderCdvDrilldown(container, cdvDrilldownParents);
      });
    });
  }

  // Navigation graphique -> tableau, depuis une part cliquee sur
  // "Répartition des JH entre les 9 CDV" (cdv-pie-chart) : deplie (si
  // besoin), defile et surligne le groupe correspondant du tableau "Détail
  // par CDV" (accordéon <details>, identifie par IDENTIFIANT fiable
  // data-parent="<Parent>", jamais par position). Contrairement a la Vue
  // Département, aucune resolution par groupeActivite necessaire ici : le
  // camembert ne montre que les 9 CDV numerotees (jamais de Parent
  // transverse), qui restent toujours individuelles dans le tableau -
  // correspondance 1:1 directe sur la cle brute. Si le tableau est filtre
  // sur "Hors CDV" (aucune CDV visible), la ligne est introuvable -
  // signalee proprement, pas d'erreur.
  function navigateToCdvParentRow(key) {
    var detailsEls = document.querySelectorAll("#cdv-drilldown details.parent-group");
    var target = null;
    for (var i = 0; i < detailsEls.length; i++) {
      if (detailsEls[i].getAttribute("data-parent") === key) { target = detailsEls[i]; break; }
    }
    if (!target) {
      showToast("Cette CDV n'est pas visible avec les filtres actuels.");
      return;
    }
    if (!target.open) target.open = true; // declenche le "toggle" natif -> cdvExpandedParents deja mis a jour par wireCdvDrilldownEvents
    var summary = target.querySelector(":scope > summary");
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    flashHighlightRow(summary || target);
  }

  // ---------- Vue Collaborateur : drilldown Parent > Activité ----------

  function badgeFor(row) {
    var out = "";
    if (row.type === "Projet") out += '<span class="badge badge--projet">Projet</span>';
    if (row.type === "Etude") out += '<span class="badge badge--etude">Étude</span>';
    if (row.classification) out += '<span class="badge">' + escapeHtml(row.classification) + "</span>";
    if (row.socle) out += '<span class="badge">' + escapeHtml(row.socle) + "</span>";
    return out;
  }

  function renderDrilldown(container, rows) {
    var parents = byParent(rows).filter(function (p) { return p.total > 0; });

    if (parents.length === 0) {
      container.innerHTML = '<p class="empty-state">Aucune donnée pour ce collaborateur.</p>';
      return;
    }

    var monthCols = KPI_DATA.months.map(function (m) { return MONTH_NAMES[m] || ("M" + m); });

    var html = parents.map(function (p) {
      var activites = byActivite(p.rows);
      var rowsHtml = activites.map(function (a) {
        var monthTotals = byMonth(a.rows);
        var repRow = a.rows[0];
        var monthCells = monthTotals.map(function (m) {
          return '<td class="num">' + (m.total ? fmt(m.total) : "–") + "</td>";
        }).join("");
        return "<tr>" +
          "<td>" + escapeHtml(a.key) + badgeFor(repRow) + "</td>" +
          "<td>" + escapeHtml(repRow.objetCout || "") + "</td>" +
          '<td class="num">' + fmt(a.interne) + "</td>" +
          '<td class="num">' + fmt(a.at) + "</td>" +
          '<td class="num">' + fmt(a.total) + "</td>" +
          monthCells +
          "</tr>";
      }).join("");

      var monthHeaders = monthCols.map(function (label) { return '<th class="num">' + escapeHtml(label) + "</th>"; }).join("");
      // Couleur de reference du regroupement (CDV ou transverse), identique
      // aux 3 autres vues - voir groupAccentAttrs/CLAUDE.md.
      var accent = groupAccentAttrs(p.key);

      return '<details class="parent-group">' +
        "<summary class=\"" + accent.className.trim() + "\"" + accent.style + ">" +
        '<span class="parent-group-name">' + escapeHtml(p.key) + "</span>" +
        '<span class="parent-group-total">' + fmt(p.total) + " JH (" + fmt(p.interne) + " int. / " + fmt(p.at) + " AT)</span>" +
        "</summary>" +
        '<div class="parent-group-table-wrap"><table>' +
        "<thead><tr>" +
        "<th>Activité / projet</th><th>Objet de coût</th>" +
        '<th class="num">Interne</th><th class="num">AT</th><th class="num">Total</th>' +
        monthHeaders +
        "</tr></thead><tbody>" + rowsHtml + "</tbody></table></div>" +
        "</details>";
    }).join("");

    container.innerHTML = html;
  }

  function escapeHtml(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  // ---------- Export des graphiques (PNG) pour les présentations ----------

  var ICON_DOWNLOAD = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="M7 10l5 5 5-5"/>' +
    '<path d="M5 21h14"/></svg>';
  var ICON_COPY = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="1.5"/>' +
    '<path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>';

  function slug(s) {
    return String(s == null ? "" : s)
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase();
  }

  function todayStamp() {
    return new Date().toISOString().slice(0, 10);
  }

  function currentFilenameFor(canvasId) {
    switch (canvasId) {
      case "dept-monthly-chart":
        return "departement_evolution-mensuelle_" + todayStamp();
      case "dept-parent-chart":
        return "departement_repartition-parent_" + deptCdvFilter +
          (deptMonthFilter ? "_" + slug(MONTH_NAMES[deptMonthFilter]) : "_cumule") + "_" + todayStamp();
      case "dept-groupe-chart":
        return "departement_repartition-groupe-activite_" +
          (deptMonthFilter ? slug(MONTH_NAMES[deptMonthFilter]) : "cumule") +
          (deptPoleFilter ? "_" + slug(deptPoleFilter) : "") + "_" + todayStamp();
      case "collab-monthly-chart":
        return "collaborateur_" + slug(collabSelectedNom) + "_evolution-mensuelle_" + todayStamp();
      case "collab-parent-chart":
        return "collaborateur_" + slug(collabSelectedNom) + "_repartition-parent_" + todayStamp();
      case "collab-projets-chart":
        return "collaborateur_" + slug(collabSelectedNom) + "_repartition-projets-autres_" + todayStamp();
      case "collab-poles-chart":
        return "collaborateurs_repartition-par-pole_" +
          (collabMonthFilter ? slug(MONTH_NAMES[collabMonthFilter]) : "cumule") + "_" + todayStamp();
      case "collab-pole-parent-chart":
        return "collaborateurs_pole-" + slug(collabSelectedPole) + "_repartition-parent_" + todayStamp();
      case "cdv-chart":
        return "cdv_repartition-par-regroupement_" + slug(cdvPerimetre) + "_" + cdvFilter + "_" + todayStamp();
      case "cdv-pie-chart":
        return "cdv_repartition-9-cdv_" + slug(cdvPerimetre) + "_" +
          (cdvMonthFilter ? slug(MONTH_NAMES[cdvMonthFilter]) : "cumule") +
          (cdvPoleFilter ? "_" + slug(cdvPoleFilter) : "") + "_" + todayStamp();
      case "cdv8-focus-chart":
        return "cdv_focus-cdv8-socles-vs-autres_" + slug(cdvPerimetre) + "_" + cdvFilter + "_" + todayStamp();
      case "cdv-evolution-chart":
        var moisRange = cdvMonthFilter
          ? slug(MONTH_NAMES[cdvMonthFilter])
          : slug(MONTH_NAMES[KPI_DATA.months[0]]) + "-a-" + slug(MONTH_NAMES[KPI_DATA.months[KPI_DATA.months.length - 1]]);
        return "cdv_evolution-par-mois_" + slug(cdvPerimetre) + "_" + moisRange +
          (cdvPoleFilter ? "_" + slug(cdvPoleFilter) : "") + "_" + todayStamp();
      case "obc-chart":
        return "obc_consomme-vs-prevision_" + (obcMonthFilter ? slug(MONTH_NAMES[obcMonthFilter]) : "cumule") +
          (obcPoleFilter ? "_" + slug(obcPoleFilter) : "") + "_" + todayStamp();
      case "obc-projection-chart":
        return "obc_projection-annuelle" + (obcPoleFilter ? "_" + slug(obcPoleFilter) : "") + "_" + todayStamp();
      case "projet-nb-chart":
        return "projet_repartition-nombre_" + projetCdvSlug() + "_" + todayStamp();
      case "projet-consomme-chart":
        return "projet_repartition-consomme_" + projetCdvSlug() + "_" + todayStamp();
      case "projet-nb-mois-chart":
        return "projet_nombre-par-mois_" + projetCdvSlug() + "_" + todayStamp();
      case "projet-mois-chart":
        return "projet_consomme-par-mois_" + projetCdvSlug() + "_" + todayStamp();
      case "prestataire-cdv-chart":
        return "prestataire_repartition-cdv_" + prestataireCdvFilter + "_" +
          (prestataireMonthFilter ? slug(MONTH_NAMES[prestataireMonthFilter]) : "cumule") +
          (prestatairePoleFilter ? "_" + slug(prestatairePoleFilter) : "") + "_" + todayStamp();
      case "prestataire-groupe-chart":
        return "prestataire_repartition-groupe-activite_" + prestataireCdvFilter + "_" +
          (prestataireMonthFilter ? slug(MONTH_NAMES[prestataireMonthFilter]) : "cumule") +
          (prestatairePoleFilter ? "_" + slug(prestatairePoleFilter) : "") + "_" + todayStamp();
      case "prestataire-evolution-chart":
        return "prestataire_evolution-mensuelle_" + prestataireCdvFilter +
          (prestatairePoleFilter ? "_" + slug(prestatairePoleFilter) : "") + "_" + todayStamp();
      case "prestataire-projets-chart":
        return "prestataire_repartition-projets-autres_" + prestataireCdvFilter + "_" +
          (prestataireMonthFilter ? slug(MONTH_NAMES[prestataireMonthFilter]) : "cumule") +
          (prestatairePoleFilter ? "_" + slug(prestatairePoleFilter) : "") + "_" + todayStamp();
      default:
        return "graphique_" + todayStamp();
    }
  }

  function showToast(message) {
    var toast = document.getElementById("toast");
    if (!toast) {
      toast = document.createElement("div");
      toast.id = "toast";
      toast.className = "toast";
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.add("visible");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(function () { toast.classList.remove("visible"); }, 2200);
  }

  // Surlignage temporaire d'une ligne/en-tete apres navigation depuis un
  // graphique cliquable (voir renderGroupedBarChart/renderCdvPieChart) :
  // disparait seul apres quelques secondes (fin d'animation CSS,
  // .row-flash-highlight) OU au prochain clic ailleurs sur la page - le
  // clic sur l'element lui-meme ne le retire pas (evite de le faire
  // disparaitre par le clic qui vient de l'ouvrir). Un seul surlignage actif
  // a la fois : en relancer un second retire proprement le premier.
  var flashHighlightCleanup = null;
  function flashHighlightRow(el) {
    if (!el) return;
    if (flashHighlightCleanup) flashHighlightCleanup();

    function cleanup() {
      el.classList.remove("row-flash-highlight");
      clearTimeout(timer);
      document.removeEventListener("click", onDocClick, true);
      if (flashHighlightCleanup === cleanup) flashHighlightCleanup = null;
    }
    function onDocClick(e) {
      if (el === e.target || el.contains(e.target)) return;
      cleanup();
    }

    // Force le redemarrage de l'animation meme si la classe etait deja
    // presente sur CET element (reflow force via un retrait/ajout sur la
    // frame suivante), au cas ou le meme element serait recliqué avant la
    // fin de l'animation precedente.
    el.classList.remove("row-flash-highlight");
    void el.offsetWidth;
    el.classList.add("row-flash-highlight");
    var timer = setTimeout(cleanup, 2700);
    document.addEventListener("click", onDocClick, true);
    flashHighlightCleanup = cleanup;
  }

  // Image PNG haute resolution d'un chart - une seule fonction, reutilisee par
  // le bouton Telecharger, le bouton Copier, ET le generateur de presentation
  // .pptx (voir buildPresentation), pour ne jamais dupliquer cette logique.
  function chartToPngDataUrl(chart) {
    return chart.toBase64Image("image/png", 1);
  }

  function downloadChartPNG(canvasId) {
    var chart = chartRegistry[canvasId];
    if (!chart) return;
    var a = document.createElement("a");
    a.href = chartToPngDataUrl(chart);
    a.download = currentFilenameFor(canvasId) + ".png";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    showToast("Image téléchargée.");
  }

  function copyChartPNG(canvasId) {
    var chart = chartRegistry[canvasId];
    if (!chart) return;
    if (!navigator.clipboard || typeof window.ClipboardItem === "undefined") {
      showToast("Copie non prise en charge par ce navigateur — utilisez le téléchargement.");
      return;
    }
    chart.canvas.toBlob(function (blob) {
      if (!blob) { showToast("Échec de la copie."); return; }
      navigator.clipboard.write([new window.ClipboardItem({ "image/png": blob })]).then(function () {
        showToast("Image copiée — collez-la (Ctrl+V) dans votre présentation.");
      }).catch(function () {
        showToast("Échec de la copie — utilisez le téléchargement.");
      });
    });
  }

  function initChartToolbars() {
    document.querySelectorAll(".chart-toolbar").forEach(function (el) {
      var canvasId = el.getAttribute("data-canvas");
      el.innerHTML =
        '<button type="button" class="icon-btn" data-action="download" title="Télécharger en PNG">' + ICON_DOWNLOAD + "</button>" +
        '<button type="button" class="icon-btn" data-action="copy" title="Copier l\'image">' + ICON_COPY + "</button>";
      el.querySelector('[data-action="download"]').addEventListener("click", function () { downloadChartPNG(canvasId); });
      el.querySelector('[data-action="copy"]').addEventListener("click", function () { copyChartPNG(canvasId); });
    });
  }

  // ---------- Export Excel des tableaux "Détail" ----------

  // Detecte AUTOMATIQUEMENT tout <h2> dont le texte commence par "Détail"
  // (dans toutes les vues), lui accole un bouton d'export .xlsx - un futur
  // tableau "Détail..." en beneficie donc sans code supplementaire. Genere
  // via SheetJS (site/js/vendor/xlsx.full.min.js, vendorise, aucune
  // dependance reseau - fonctionne en file://).
  var ICON_EXCEL = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/>' +
    '<path d="M3 9h18M3 15h18M9 3v18M15 3v18"/></svg>';

  // Convertit le texte affiche d'une cellule "num" (deja formate fr-FR :
  // espace insecable en separateur de milliers, virgule decimale, signe "+",
  // "%", "–"/"—" pour une valeur nulle) en NOMBRE JS exploitable dans Excel -
  // jamais du texte pour une colonne numerique, comme demande. Retourne null
  // (valeur non convertible ou vide) si le texte n'est manifestement pas un
  // nombre - la cellule d'origine est alors gardee telle quelle.
  function parseNumericCellText(text) {
    var t = String(text || "").trim();
    if (t === "" || t === "-" || t === "–" || t === "—") return null;
    t = t.replace(/[\s\u00a0\u202f]/g, "").replace(/%$/, "").replace(",", ".");
    if (!/^[+-]?\d+(\.\d+)?$/.test(t)) return null;
    var n = parseFloat(t);
    return isNaN(n) ? null : n;
  }

  // Un element est "visible" (donc dans le perimetre "niveau visible" de
  // l'export) si le navigateur le rend effectivement a l'ecran - fonctionne
  // aussi bien pour un <details> ferme que pour n'importe quel autre
  // mecanisme de masquage, sans avoir a connaitre lequel est utilise.
  function isVisibleEl(el) {
    return !!(el && el.offsetParent !== null);
  }

  // Texte d'une cellule, sans le chevron d'ouverture/fermeture
  // (<span class="tree-toggle">▸</span>, purement visuel/navigation - jamais
  // une donnee) qui serait sinon concatene au libelle de la ligne.
  function cellExportText(td) {
    var clone = td.cloneNode(true);
    Array.prototype.forEach.call(clone.querySelectorAll(".tree-toggle, .goto-arrow"), function (el) { el.remove(); });
    return clone.textContent.trim().replace(/\s+/g, " ");
  }

  // Parcourt un <table> (et ses eventuels sous-tableaux imbriques) pour en
  // extraire des BLOCS exportables : un bloc = un tableau visible, ses
  // propres en-tetes (thead), ses lignes visibles. Colonne "Niveau" ajoutee
  // automatiquement si le tableau distingue Parent/Activite/Collaborateur
  // (classes tree-row--parent/tree-row--activite/tree-row--collab) - sinon
  // toutes les lignes restent implicitement au meme niveau (tableaux plats).
  // Deux formes de niveau "Collaborateur" coexistent sur le site (verifie par
  // inspection directe du DOM) : soit des lignes soeurs de meme structure que
  // Parent/Activite (Vue Département, `tree-row--collab` avec les memes
  // colonnes) - traitees ici comme des lignes de donnees Niveau 3 - soit une
  // <tr> avec un <td colspan> contenant un <table> imbrique a colonnes
  // dediees (Vue CDV/Vue Projet) - qui forme alors son PROPRE bloc, avec un
  // intitule de contexte repris de la ligne qui l'a ouvert (toujours son
  // frere precedent immediat dans le DOM). Les lignes "tree-subheader"
  // (en-tete de tri inline pour un sous-niveau, pas une donnee) sont ignorees.
  // Libelle(s) de colonne d'un <thead>, GENERIQUE qu'il tienne sur une seule
  // ligne (cas general : tout <thead th> dans l'ordre suffit) ou sur
  // plusieurs lignes avec colspan/rowspan (ex. Vue OBC, chapeaux "JH
  // consommé"/"JH validé" au-dessus des colonnes detaillees) - reconstruit
  // une grille logique ligne x colonne (un colspan remplit N colonnes sur sa
  // ligne, un rowspan remplit N lignes sur sa colonne), puis combine pour
  // chaque colonne finale les libelles distincts rencontres de haut en bas
  // ("Chapeau - Detail", ou juste l'un des deux si l'autre niveau n'a pas de
  // cellule propre a cette colonne - ex. une colonne a rowspan="2"). Retire
  // l'indicateur de tri actif ("▲"/"▼", concatene directement au libelle par
  // sortHeaderCell - pas dans un element isolable) - purement visuel, jamais
  // une donnee.
  function theadColumnHeaders(table) {
    var theadRows = Array.prototype.slice.call(table.querySelectorAll("thead tr"));
    function cleanLabel(th) { return th.textContent.trim().replace(/\s*[▲▼]\s*$/, ""); }
    if (theadRows.length <= 1) {
      return Array.prototype.map.call(table.querySelectorAll("thead th"), cleanLabel);
    }
    var grid = [];
    theadRows.forEach(function (tr, rowIdx) {
      grid[rowIdx] = grid[rowIdx] || [];
      var colIdx = 0;
      Array.prototype.forEach.call(tr.children, function (th) {
        while (grid[rowIdx][colIdx] !== undefined) colIdx++;
        var label = cleanLabel(th);
        var rowspan = th.rowSpan || 1, colspan = th.colSpan || 1;
        for (var r = 0; r < rowspan; r++) {
          grid[rowIdx + r] = grid[rowIdx + r] || [];
          for (var c = 0; c < colspan; c++) grid[rowIdx + r][colIdx + c] = label;
        }
        colIdx += colspan;
      });
    });
    var nbCols = grid[grid.length - 1].length;
    var headers = [];
    for (var c = 0; c < nbCols; c++) {
      var parts = [];
      for (var r = 0; r < grid.length; r++) {
        var v = grid[r][c];
        if (v && parts.indexOf(v) === -1) parts.push(v);
      }
      headers.push(parts.join(" - "));
    }
    return headers;
  }

  function collectTableBlocks(table, caption, blocks) {
    if (!isVisibleEl(table)) return;
    var headers = theadColumnHeaders(table);
    var hasLevels = false;
    var rows = [];
    Array.prototype.forEach.call(table.querySelectorAll("tbody > tr"), function (tr) {
      if (!isVisibleEl(tr)) return;
      if (tr.classList.contains("tree-subheader")) return;
      var nested = tr.querySelector("table");
      if (nested) {
        var ctxCell = tr.previousElementSibling ? tr.previousElementSibling.querySelector("td") : null;
        var ctx = ctxCell ? cellExportText(ctxCell) : "";
        collectTableBlocks(nested, (caption ? caption + " / " : "") + ctx, blocks);
        return;
      }
      var level = 1;
      if (tr.classList.contains("tree-row--parent")) { level = 1; hasLevels = true; }
      else if (tr.classList.contains("tree-row--activite")) { level = 2; hasLevels = true; }
      else if (tr.classList.contains("tree-row--collab")) { level = 3; hasLevels = true; }
      // Un <td colspan="N"> compte pour N colonnes (ex. en-tetes de groupe
      // fusionnant "Code"+"Projet") - insere des cellules vides a la suite
      // pour garder l'alignement avec les en-tetes, sinon les valeurs des
      // colonnes suivantes se decaleraient d'un cran.
      var cells = [];
      Array.prototype.forEach.call(tr.querySelectorAll("td"), function (td) {
        cells.push({ text: cellExportText(td), num: td.classList.contains("num") });
        for (var i = 1; i < (td.colSpan || 1); i++) cells.push({ text: "", num: false });
      });
      if (cells.length) rows.push({ level: level, cells: cells });
    });
    if (rows.length) blocks.push({ caption: caption, headers: headers, rows: rows, hasLevels: hasLevels });
  }

  // Point d'entree : soit un ou plusieurs accordeons <details> de haut niveau
  // (Vue CDV, Vue Collaborateur - un bloc par groupe OUVERT, les fermes sont
  // exclus car non visibles), soit une table directe (plate ou arborescente
  // Parent/Activite/Collaborateur dans la meme table - Vue Département, Vue
  // Projet, Vue Pole, Vue OBC, Vue Prestataire).
  function collectExportBlocks(cardEl) {
    var blocks = [];
    var detailsEls = cardEl.querySelectorAll("details");
    if (detailsEls.length) {
      Array.prototype.forEach.call(detailsEls, function (det) {
        if (!det.open) return;
        var summary = det.querySelector("summary");
        var caption = summary ? summary.textContent.trim().replace(/\s+/g, " ") : "";
        var innerTable = det.querySelector("table");
        if (innerTable) collectTableBlocks(innerTable, caption, blocks);
      });
      return blocks;
    }
    var table = cardEl.querySelector("table");
    if (table) collectTableBlocks(table, "", blocks);
    return blocks;
  }

  // Nom de feuille Excel : 31 caracteres max, sans \ / ? * [ ] : (contrainte
  // du format .xlsx).
  function sanitizeSheetName(name) {
    var s = String(name || "Détail").replace(/[\\/?*[\]:]/g, " ").replace(/\s+/g, " ").trim();
    return (s || "Détail").slice(0, 31);
  }

  function buildDetailWorkbook(blocks, sheetTitle) {
    var aoa = [[sheetTitle], []];
    blocks.forEach(function (block, i) {
      if (i > 0) aoa.push([]);
      if (block.caption) aoa.push([block.caption]);
      var headers = block.hasLevels ? ["Niveau"].concat(block.headers) : block.headers.slice();
      aoa.push(headers);
      block.rows.forEach(function (row) {
        var line = row.cells.map(function (c) {
          if (!c.num) return c.text;
          var n = parseNumericCellText(c.text);
          return n === null ? c.text : n;
        });
        if (block.hasLevels) line.unshift("Niveau " + row.level);
        aoa.push(line);
      });
    });
    var wb = XLSX.utils.book_new();
    var ws = XLSX.utils.aoa_to_sheet(aoa);
    XLSX.utils.book_append_sheet(wb, ws, sanitizeSheetName(sheetTitle));
    return wb;
  }

  // Filtres actifs de la vue courante, lus GENERIQUEMENT sur les controles
  // deja presents dans le DOM (jamais un acces direct aux variables de filtre
  // de chaque vue, qui obligerait a du code specifique par vue) : tout
  // <select> avec une valeur non vide (une valeur vide signifie "tous/
  // toutes"), tout groupe .segmented dont la selection n'est plus la
  // premiere option (consideree comme le choix par defaut).
  function activeFiltersLabels(viewSection) {
    var parts = [];
    if (!viewSection) return parts;
    Array.prototype.forEach.call(viewSection.querySelectorAll("select"), function (sel) {
      if (!sel.value) return;
      var opt = sel.options[sel.selectedIndex];
      if (opt && opt.textContent.trim()) parts.push(opt.textContent.trim());
    });
    Array.prototype.forEach.call(viewSection.querySelectorAll(".segmented[data-value]"), function (seg) {
      var val = seg.getAttribute("data-value");
      var firstBtn = seg.querySelector(".segmented-btn");
      var defaultVal = firstBtn ? firstBtn.getAttribute("data-value") : null;
      if (!val || val === defaultVal) return;
      var activeBtn = seg.querySelector('.segmented-btn[data-value="' + val + '"]');
      if (activeBtn) parts.push(activeBtn.textContent.trim());
    });
    return parts;
  }

  function exportDetailTableToExcel(h2El) {
    var cardEl = h2El.closest(".table-card") || h2El.parentElement;
    var blocks = collectExportBlocks(cardEl);
    if (!blocks.length) {
      showToast("Rien à exporter pour cette sélection.");
      return;
    }
    var titleText = h2El.textContent.trim().replace(/\s+/g, " ");
    var filterParts = activeFiltersLabels(h2El.closest(".view"));
    var sheetTitle = titleText + (filterParts.length ? " — " + filterParts.join(", ") : "");
    var wb = buildDetailWorkbook(blocks, sheetTitle);
    var filenameParts = [slug(titleText)].concat(filterParts.map(slug), [todayStamp()]).filter(Boolean);
    XLSX.writeFile(wb, filenameParts.join("_") + ".xlsx");
  }

  // Injecte le bouton sur tout <h2> dont le texte commence par "Détail",
  // dans toutes les vues - SAUF, en version publique, les tableaux des vues
  // Collaborateur/Prestataire (vues entierement absentes de la navigation
  // publique, voir showView - jamais atteignables, jamais de fuite possible
  // meme si leur HTML reste physiquement present dans ce fichier).
  function initDetailExportButtons() {
    document.querySelectorAll("h2").forEach(function (h2) {
      if (h2.textContent.trim().indexOf("Détail") !== 0) return;
      if (PUBLIC_MODE && h2.closest("#view-collab, #view-prestataire")) return;
      if (h2.parentElement && h2.parentElement.classList.contains("table-card-header")) return;

      var header = document.createElement("div");
      header.className = "table-card-header";
      h2.parentNode.insertBefore(header, h2);
      header.appendChild(h2);

      var toolbar = document.createElement("div");
      toolbar.className = "chart-toolbar";
      toolbar.innerHTML = '<button type="button" class="icon-btn" data-action="export-excel" title="Exporter en Excel">' + ICON_EXCEL + "</button>";
      header.appendChild(toolbar);
      toolbar.querySelector('[data-action="export-excel"]').addEventListener("click", function () {
        exportDetailTableToExcel(h2);
      });
    });
  }

  // ---------- Consommé vs budget annuel (utilisé par la Vue "État du consommé par OBC") ----------

  // computeObcItems/renderConsommeVsPrevisionChart/renderConsommeVsPrevisionTable
  // etaient a l'origine partages avec la Vue Socle (supprimee) ; ils ne servent
  // plus qu'a la Vue OBC, mais restent generiques (rows + nbMois en parametres)
  // au cas ou une autre vue budgetaire en aurait besoin.
  function computeObcItems(rows, nbMois) {
    var budgetByObjet = new Map(KPI_DATA.budget.objets.map(function (o) { return [o.objetCout, o]; }));
    return socleBuckets(rows).map(function (b) {
      var budget = budgetByObjet.get(b.key) || null;
      var prevision = budget ? round2(budget.validTotal * nbMois / 12) : null;
      var ecart = prevision !== null ? round2(b.total - prevision) : null;
      // Budget interne/AT (validInterne/validAt) : remontes tels quels depuis
      // la source (load_budget, colonnes "JH INT"/"JH EXT" du fichier retenu
      // dans Export_OBC/ - voir CLAUDE.md, "Budget OBC : bascule vers
      // Export_OBC/"), jamais recalcules.
      // Prevision/ecart par composante suivent EXACTEMENT la meme formule que
      // le total (prorata nbMois/12), juste appliquee a chaque composante.
      var previsionInterne = budget ? round2(budget.validInterne * nbMois / 12) : null;
      var previsionAt = budget ? round2(budget.validAt * nbMois / 12) : null;
      var ecartInterne = previsionInterne !== null ? round2(b.interne - previsionInterne) : null;
      var ecartAt = previsionAt !== null ? round2(b.at - previsionAt) : null;
      var pctBudget = budget && budget.validTotal ? (b.total / budget.validTotal) * 100 : null;
      return {
        key: b.key, interne: b.interne, at: b.at, total: b.total, budget: budget,
        prevision: prevision, previsionInterne: previsionInterne, previsionAt: previsionAt,
        ecart: ecart, ecartInterne: ecartInterne, ecartAt: ecartAt, pctBudget: pctBudget,
      };
    });
  }

  // Projection annuelle du consommé, par OBC, au rythme mensuel moyen constate
  // depuis janvier - INDEPENDANTE du filtre mois de la Vue OBC (toujours
  // calculee sur l'integralite des mois disponibles, comme les graphiques
  // d'evolution du site) : `rows` doit deja etre filtre par pole OGUR
  // uniquement, jamais par mois (une projection filtree sur un seul mois
  // n'aurait pas de sens - voir CLAUDE.md, section Vue OBC).
  //
  // "Mois ecoules" = DERNIER_MOIS_DISPONIBLE (dernier mois PRESENT DANS LES
  // DONNEES, jamais new Date()/l'annee en cours - meme reference que l'alerte
  // "Inactif depuis 3 mois+" de la Vue Projet, pour qu'une projection reste
  // identique quelle que soit la date de consultation du site) - GLOBAL,
  // jamais recalcule par OBC individuellement : un mois sans aucune saisie
  // pour un OBC precis reste un mois ECOULE (compte comme un reel 0), pas un
  // mois "pas encore atteint" pour cet OBC - sinon un OBC a activite
  // intermittente serait artificiellement avantage par une moyenne calculee
  // sur moins de mois que les autres.
  //
  // Formule (voir CLAUDE.md) : moyenne mensuelle = consomme reel / mois
  // ecoules ; projection annuelle = consomme reel + (moyenne x mois
  // restants) = moyenne x 12 - calculee SEPAREMENT pour l'interne et pour
  // l'externe (AT), jamais sur le total combine, pour que le graphique
  // "Projection à l'année" (renderObcProjectionChart) puisse distinguer les
  // 4 segments Interne/Externe x Réel/Projeté. Garde-fou : si aucun mois
  // n'est disponible (DERNIER_MOIS_DISPONIBLE undefined), aucune projection
  // n'est calculee - jamais de division par zero.
  function computeObcProjection(rows) {
    if (!DERNIER_MOIS_DISPONIBLE) return { byKey: {}, moisEcoules: 0, moisRestants: 0 };
    var moisEcoules = DERNIER_MOIS_DISPONIBLE;
    var moisRestants = 12 - moisEcoules;
    var budgetByObjet = new Map(KPI_DATA.budget.objets.map(function (o) { return [o.objetCout, o]; }));
    var byKey = {};
    socleBuckets(rows).forEach(function (b) {
      var moyenneInterne = b.interne / moisEcoules;
      var moyenneAt = b.at / moisEcoules;
      var projInterne = round2(b.interne + moyenneInterne * moisRestants);
      var projAt = round2(b.at + moyenneAt * moisRestants);
      var projectionAnnuelle = round2(projInterne + projAt);
      var budget = budgetByObjet.get(b.key) || null;
      var ecartProjete = budget ? round2(projectionAnnuelle - budget.validTotal) : null;
      byKey[b.key] = {
        moyenneInterne: round2(moyenneInterne), moyenneAt: round2(moyenneAt),
        projInterne: projInterne, projAt: projAt,
        projectionAnnuelle: projectionAnnuelle, ecartProjete: ecartProjete,
      };
    });
    return { byKey: byKey, moisEcoules: moisEcoules, moisRestants: moisRestants };
  }

  // Libelle d'affichage : le bucket "Hors Socle" de socleBuckets (projets et
  // etudes ponctuels, sans budget dedie) est renomme ici uniquement pour la
  // lisibilite - la cle interne reste "Hors Socle" (utilisee telle quelle par
  // socleBuckets/computeObcItems et par scripts/verif_indicateurs.py).
  function obcDisplayLabel(key) {
    return key === "Hors Socle" ? "Projets hors socle" : key;
  }

  // Couleur "reelle" de reference d'un OBC : "Projets hors socle" (jamais
  // budgete) reprend la teinte deja utilisee pour cette meme classification
  // dans la Vue Projet (COLOR_HORS_SOCLE) - stable et immediatement
  // reconnaissable ; tous les autres OBC restent sur COLOR_INTERNE. Partagee
  // par renderConsommeVsPrevisionChart et renderObcProjectionChart (la
  // seconde en derive aussi sa teinte "projetee", voir lightenForProjection).
  function obcBaseColor(key) {
    return key === "Hors Socle" ? COLOR_HORS_SOCLE : COLOR_INTERNE;
  }

  function renderConsommeVsPrevisionChart(canvasId, wrapId, items) {
    destroyChart(canvasId);
    var wrap = document.getElementById(wrapId);
    wrap.style.height = Math.max(260, items.length * 42 + 60) + "px";
    var canvas = document.getElementById(canvasId);
    var muted = getCssVar("--text-muted");

    // Sa barre "Prevision" reste a null (Chart.js n'affiche alors aucune
    // barre pour ce point plutot que d'inventer une prevision).
    var consommeColors = items.map(function (d) { return obcBaseColor(d.key); });

    chartRegistry[canvasId] = new Chart(canvas, {
      type: "bar",
      data: {
        labels: items.map(function (d) { return obcDisplayLabel(d.key); }),
        datasets: [
          {
            label: "Consommé",
            data: items.map(function (d) { return round2(d.total); }),
            backgroundColor: consommeColors,
            borderRadius: 4,
            maxBarThickness: 16,
          },
          {
            label: "Prévision au rythme",
            data: items.map(function (d) { return d.prevision; }),
            backgroundColor: COLOR_GRIDLINE,
            borderColor: muted,
            borderWidth: 1,
            borderRadius: 4,
            maxBarThickness: 16,
          },
        ],
      },
      options: {
        indexAxis: "y",
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: {
          legend: { position: "bottom", labels: { color: COLOR_TEXT, boxWidth: 10, boxHeight: 10 } },
          tooltip: {
            callbacks: { label: function (ctx) { return ctx.dataset.label + " : " + fmt(ctx.parsed.x) + " JH"; } },
          },
        },
        scales: {
          x: {
            beginAtZero: true,
            grid: { color: COLOR_GRIDLINE },
            ticks: { color: COLOR_MUTED },
            title: { display: true, text: "Jours (JH)", color: COLOR_MUTED },
          },
          y: { grid: { display: false }, ticks: { color: COLOR_MUTED } },
        },
      },
    });
  }

  // Projection à l'année - 4 segments empilés par OBC (ordre = ordre
  // d'empilement le long de l'axe JH, "bas en haut" au sens d'une pile
  // horizontale) : Interne réel, Externe (AT) réel, Interne projeté,
  // Externe (AT) projeté. Couleurs : les MEMES teintes deja utilisees
  // partout ailleurs pour Interne/AT (COLOR_INTERNE/COLOR_AT), les parts
  // "projete" reprenant la meme teinte eclaircie (lightenForProjection,
  // meme mecanisme color-mix() que l'ancienne version a 2 segments) - la
  // couleur encode desormais Interne/Externe (jamais plus "quel OBC", deja
  // porte par l'axe Y). Un seul label (total projete = reel + projete) au
  // sommet de la pile, porte par le dernier dataset (Externe projete) - meme
  // convention que les autres histogrammes empiles du site (voir
  // stackedTotalDatalabelsOptions).
  function renderObcProjectionChart(canvasId, wrapId, items) {
    destroyChart(canvasId);
    var wrap = document.getElementById(wrapId);
    wrap.style.height = Math.max(260, items.length * 42 + 60) + "px";
    var canvas = document.getElementById(canvasId);

    var interneReelColor = COLOR_INTERNE;
    var atReelColor = COLOR_AT;
    var interneProjColor = lightenForProjection(COLOR_INTERNE);
    var atProjColor = lightenForProjection(COLOR_AT);

    var interneReel = items.map(function (d) { return round2(d.interne); });
    var atReel = items.map(function (d) { return round2(d.at); });
    // Part projetee = SEULEMENT le complement des mois restants (projInterne/
    // projAt incluent deja le reel) - jamais la projection totale par
    // categorie, qui doublerait le segment reel deja empile en-dessous.
    var interneProj = items.map(function (d) { return round2(Math.max(0, (d.projInterne || 0) - d.interne)); });
    var atProj = items.map(function (d) { return round2(Math.max(0, (d.projAt || 0) - d.at)); });
    var totals = items.map(function (d) { return round2(d.projectionAnnuelle); });

    chartRegistry[canvasId] = new Chart(canvas, {
      type: "bar",
      data: {
        labels: items.map(function (d) { return obcDisplayLabel(d.key); }),
        datasets: [
          {
            label: "Interne réel",
            data: interneReel,
            backgroundColor: interneReelColor,
            borderRadius: 4,
            maxBarThickness: 16,
            stack: "jh",
            datalabels: { display: false },
          },
          {
            label: "Externe (AT) réel",
            data: atReel,
            backgroundColor: atReelColor,
            borderRadius: 4,
            maxBarThickness: 16,
            stack: "jh",
            datalabels: { display: false },
          },
          {
            label: "Interne projeté",
            data: interneProj,
            backgroundColor: interneProjColor,
            borderRadius: 4,
            maxBarThickness: 16,
            stack: "jh",
            datalabels: { display: false },
          },
          {
            label: "Externe (AT) projeté",
            data: atProj,
            backgroundColor: atProjColor,
            borderRadius: 4,
            maxBarThickness: 16,
            stack: "jh",
            datalabels: stackedTotalDatalabelsOptions(totals),
          },
        ],
      },
      plugins: [ChartDataLabels],
      options: {
        indexAxis: "y",
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: {
          legend: { position: "bottom", labels: { color: COLOR_TEXT, boxWidth: 10, boxHeight: 10 } },
          tooltip: {
            // Titre d'infobulle par defaut = le libelle de la barre (l'OBC,
            // deja dans `labels`) - la categorie (interne/externe, reel/
            // projete) et le JH viennent du libelle + de la valeur du dataset.
            callbacks: { label: function (ctx) { return ctx.dataset.label + " : " + fmt(ctx.parsed.x) + " JH"; } },
          },
        },
        scales: {
          x: {
            stacked: true, beginAtZero: true,
            grid: { color: COLOR_GRIDLINE },
            ticks: { color: COLOR_MUTED },
            title: { display: true, text: "Jours (JH)", color: COLOR_MUTED },
          },
          y: { stacked: true, grid: { display: false }, ticks: { color: COLOR_MUTED } },
        },
      },
    });
  }

  // Couleur stable par OBC pour "Évolution mensuelle des OBC" (axe X = les
  // mois, l'identite de chaque serie doit donc etre portee par sa couleur -
  // contrairement aux autres graphiques Vue OBC, ou l'axe X liste deja les
  // OBC et une seule teinte suffit, voir obcBaseColor). Indexee sur la
  // position STABLE d'un OBC dans KPI_DATA.budget.objets (meme principe que
  // TRANSVERSE_GROUP_COLORS - jamais l'ordre d'arrivee des lignes), reutilise
  // directement cette meme palette (5 teintes, cycle si plus d'OBC que de
  // teintes - 9 OBC budgetes actuellement) : Vue OBC et regroupements
  // transverses n'apparaissent jamais sur le meme graphique, aucune ambiguite
  // possible. "Projets hors socle" reprend COLOR_HORS_SOCLE, comme partout
  // ailleurs dans cette vue.
  // "Évolution mensuelle des OBC" (Vue OBC) : CALQUE EXACT de "Évolution des
  // CDV depuis janvier" (meme fonction de rendu, renderMonthlyBarByEntityChart) -
  // les OBC budgétés (+ "Projets hors socle") remplacent les CDV en abscisse,
  // une couleur par mois comme sur le graphique CDV. JH interne + AT
  // confondus (pas de distinction ici). Respecte le filtre mois (`rows` deja
  // filtre mois/pole par l'appelant, comme pour la Vue CDV - un mois isole
  // degenere naturellement vers 100% dans le tooltip, exactement comme la
  // CDV) et exclut les lignes "Générique" (deja exclues en amont de allRows).
  // Reutilise socleBuckets/obcDisplayLabel deja utilises par le reste de la
  // Vue OBC pour rester rigoureusement coherent (meme regroupement "Projets
  // hors socle", memes libelles) - jamais un second regroupement divergent.
  // Seuls les OBC budgetes (KPI_DATA.budget.objets) + "Projets hors socle"
  // sont traces, comme les deux autres graphiques de cette vue (Consommé vs
  // prévision, Projection à l'année) ; un OBC sans aucun JH sur la periode
  // affichee n'est pas trace (barres a plat sans interet).
  function renderObcHistoryChart(canvasId, rows, monthFilter) {
    var monthsToShow = monthFilter ? [monthFilter] : KPI_DATA.months;
    var keysOrder = KPI_DATA.budget.objets.map(function (o) { return o.objetCout; }).concat(["Hors Socle"]);

    // Une seule passe : socleBuckets(rows) donne directement le total par OBC
    // (tous mois confondus dans "rows", pour la part du tooltip - meme
    // semantique que totalsByKey cote CDV), puis ventilation par mois a
    // partir des lignes brutes du bucket.
    var grid = {};
    var totalsByKey = {};
    keysOrder.forEach(function (k) { grid[k] = {}; totalsByKey[k] = 0; });
    socleBuckets(rows).forEach(function (b) {
      if (!(b.key in grid)) return;
      totalsByKey[b.key] = b.total;
      b.rows.forEach(function (r) {
        grid[b.key][r.mois] = (grid[b.key][r.mois] || 0) + r.jhInterne + r.jhAt;
      });
    });

    var entities = keysOrder.filter(function (key) {
      return monthsToShow.some(function (m) { return (grid[key][m] || 0) > 0; });
    }).map(function (key) {
      var label = obcDisplayLabel(key);
      return { key: key, label: label, title: label };
    });

    renderMonthlyBarByEntityChart(canvasId, monthsToShow, entities, grid, totalsByKey, "de l'OBC");
  }

  // `showProjection` (voir renderObcView) : faux quand un mois isole est
  // filtre (la projection n'a de sens qu'en vue cumulee, voir CLAUDE.md) -
  // les 2 colonnes de projection affichent alors "—" comme les colonnes
  // budget/prevision/ecart le font deja pour un OBC sans budget.
  function obcRowHtml(d, showProjection) {
    var hasBudget = !!d.budget;
    var ecartCls = !hasBudget ? "muted" : (d.ecart > 0 ? "delta-bad" : "delta-good");
    var ecartInterneCls = !hasBudget ? "muted" : (d.ecartInterne > 0 ? "delta-bad" : "delta-good");
    var ecartAtCls = !hasBudget ? "muted" : (d.ecartAt > 0 ? "delta-bad" : "delta-good");
    var hasProjection = showProjection && d.projectionAnnuelle != null;
    var hasEcartProjete = hasProjection && hasBudget && d.ecartProjete != null;
    var ecartProjeteCls = !hasEcartProjete ? "muted" : (d.ecartProjete > 0 ? "delta-bad" : "delta-good");
    return "<tr>" +
      "<td>" + escapeHtml(obcDisplayLabel(d.key)) + "</td>" +
      '<td class="num">' + fmt(d.interne) + "</td>" +
      '<td class="num">' + fmt(d.at) + "</td>" +
      '<td class="num">' + fmt(d.total) + "</td>" +
      '<td class="num">' + (hasProjection ? fmt(d.projectionAnnuelle) : "—") + "</td>" +
      '<td class="num">' + (hasBudget ? fmt(d.budget.validInterne) : "—") + "</td>" +
      '<td class="num">' + (hasBudget ? fmt(d.budget.validAt) : "—") + "</td>" +
      '<td class="num">' + (hasBudget ? fmt(d.budget.validTotal) : "—") + "</td>" +
      '<td class="num">' + (hasBudget ? fmt(d.prevision) : "—") + "</td>" +
      '<td class="num ' + ecartCls + '">' + (hasBudget ? (d.ecart >= 0 ? "+" : "") + fmt(d.ecart) : "—") + "</td>" +
      '<td class="num ' + ecartInterneCls + '">' + (hasBudget ? (d.ecartInterne >= 0 ? "+" : "") + fmt(d.ecartInterne) : "—") + "</td>" +
      '<td class="num ' + ecartAtCls + '">' + (hasBudget ? (d.ecartAt >= 0 ? "+" : "") + fmt(d.ecartAt) : "—") + "</td>" +
      '<td class="num ' + ecartProjeteCls + '">' + (hasEcartProjete ? (d.ecartProjete >= 0 ? "+" : "") + fmt(d.ecartProjete) : "—") + "</td>" +
      '<td class="num">' + (hasBudget ? Math.round(d.pctBudget) + " %" : "—") + "</td>" +
      "</tr>";
  }

  // Table a 14 colonnes (Objet de cout, JH interne, JH AT, Total consommé,
  // Projection fin d'année, Budget interne, Budget AT, Budget total,
  // Prévision, Écart, Écart interne, Écart AT, Écart projeté, % budget) -
  // voir site/Indicateurs département ARCH.html#obc-table.
  var OBC_TABLE_COLS = 14;

  // "Projets hors socle" (bucket "Hors Socle" de socleBuckets) rendu comme
  // une section A PART, sous un en-tete dedie - jamais mele/trie parmi les
  // OBC socle/RUN budgetes, meme s'il pourrait sinon s'intercaler entre deux
  // d'entre eux par valeur decroissante (ex. entre ARCURB et PRARCH).
  function renderConsommeVsPrevisionTable(tableId, items, showProjection) {
    var tbody = document.querySelector("#" + tableId + " tbody");
    var socleItems = items.filter(function (d) { return d.key !== "Hors Socle"; });
    var horsSocleItem = items.find(function (d) { return d.key === "Hors Socle"; });

    var html = socleItems.map(function (d) { return obcRowHtml(d, showProjection); }).join("");
    if (horsSocleItem) {
      html += '<tr class="table-section-header"><td colspan="' + OBC_TABLE_COLS + '">' +
        '<span class="legend-swatch" style="background:' + COLOR_HORS_SOCLE + '"></span>Projets hors socle' +
        "</td></tr>" + obcRowHtml(horsSocleItem, showProjection);
    }
    tbody.innerHTML = html;
  }

  // ---------- Vue "État du consommé par OBC" ----------

  var obcMonthFilter = null; // null = tous les mois (cumulé)
  var obcPoleFilter = null; // null = tous les pôles OGUR

  function renderObcView() {
    // Lignes filtrees par POLE UNIQUEMENT (jamais par mois) : source commune
    // du "reel" existant (rows, filtre mois en plus) et de la projection
    // (poleRows, toujours l'integralite des mois - voir computeObcProjection).
    var poleRows = obcPoleFilter ? allRows.filter(function (r) { return r.poleOgur === obcPoleFilter; }) : allRows;
    var rows = filterByMonth(poleRows, obcMonthFilter);

    // Un mois isolé se compare a 1/12 du budget annuel ; "tous les mois" reste
    // la lecture cumulee au rythme (nbMoisEcoules/12).
    var nbMois = obcMonthFilter ? 1 : KPI_DATA.months.length;
    var items = computeObcItems(rows, nbMois);

    // Controle de cohérence : budget interne + budget AT doit reconstituer
    // exactement le budget total validé de l'OBC (les 2 valeurs viennent
    // telles quelles de la source - colonnes "JH INT"/"JH EXT" du fichier
    // retenu dans Export_OBC/, voir CLAUDE.md - le total est recalculé comme
    // JH INT + JH EXT, ce fichier n'a pas de colonne "Total" dédiée) - signale
    // toute incohérence de saisie source plutôt que de l'ignorer silencieusement.
    items.forEach(function (it) {
      if (!it.budget) return;
      var sommeComposantes = round2(it.budget.validInterne + it.budget.validAt);
      if (Math.abs(sommeComposantes - it.budget.validTotal) > 0.01) {
        console.error("Vue OBC : incohérence budget \"" + it.key + "\" - Interne (" + it.budget.validInterne +
          ") + AT (" + it.budget.validAt + ") = " + sommeComposantes + " JH ≠ Budget total validé (" +
          it.budget.validTotal + " JH).");
      }
    });

    // Projection à l'année : toujours calculee sur l'integralite des mois
    // (poleRows), jamais restreinte par obcMonthFilter - une projection
    // annuelle filtree sur un seul mois n'aurait pas de sens (voir CLAUDE.md).
    // Affichee uniquement en vue cumulee (showProjection) ; le pole OGUR,
    // lui, s'applique normalement dans les deux cas.
    var projection = computeObcProjection(poleRows);
    var showProjection = !obcMonthFilter && projection.moisEcoules > 0;
    items.forEach(function (it) {
      var p = projection.byKey[it.key];
      it.projectionAnnuelle = p ? p.projectionAnnuelle : null;
      it.ecartProjete = p ? p.ecartProjete : null;
      it.projInterne = p ? p.projInterne : null;
      it.projAt = p ? p.projAt : null;
    });

    var totalBudget = KPI_DATA.budget.objets.reduce(function (s, o) { return s + o.validTotal; }, 0);
    var totalPrevision = round2(totalBudget * nbMois / 12);
    var horsSocleItem = items.find(function (i) { return i.key === "Hors Socle"; });
    var horsSocleTotal = horsSocleItem ? horsSocleItem.total : 0;
    // "Consommé (objets suivis)" reste le consommé des SEULS OBC socle/RUN
    // (comparable a un budget) - Projets hors socle est une categorie a part,
    // sans budget, jamais fondue dans ce total ni dans l'ecart au budget.
    var totalConsomme = items.filter(function (i) { return i.key !== "Hors Socle"; })
      .reduce(function (s, i) { return s + i.total; }, 0);
    var totalEcart = round2(totalConsomme - totalPrevision);

    var tiles = [
      { label: "Consommé (objets suivis)", value: fmt(totalConsomme), cls: "" },
      { label: "Budget annuel validé", value: fmt(totalBudget), cls: "" },
      { label: obcMonthFilter ? "Prévision (1/12 du budget annuel)" : "Prévision au rythme (" + nbMois + "/12 mois)", value: fmt(totalPrevision), cls: "" },
      { label: "Écart", value: (totalEcart >= 0 ? "+" : "") + fmt(totalEcart), cls: totalEcart > 0 ? "delta-bad" : "delta-good" },
      { label: "Projets hors socle (JH)", value: fmt(horsSocleTotal), cls: "" },
    ];
    document.getElementById("obc-tiles").innerHTML = tiles.map(function (t) {
      return '<div class="stat-tile"><p class="stat-tile-label">' + escapeHtml(t.label) +
        '</p><p class="stat-tile-value ' + (t.cls || "") + '">' + t.value + "</p></div>";
    }).join("");

    // Le graphique reprend les OBC socle/RUN budgetes, PLUS "Projets hors
    // socle" (couleur distincte, sans barre de prevision) - jamais fondu
    // dans un OBC existant, toujours affiche meme sans budget.
    var chartItems = items.filter(function (i) { return i.budget; });
    if (horsSocleItem) chartItems = chartItems.concat([horsSocleItem]);
    renderConsommeVsPrevisionChart("obc-chart", "obc-chart-wrap", chartItems);
    renderConsommeVsPrevisionTable("obc-table", items, showProjection);

    // Projection à l'année : carte visible dans les deux cas (jamais retiree
    // du DOM), mais son CONTENU bascule entre le graphique (vue cumulee) et
    // un message explicite (mois isole) - plus transparent qu'une simple
    // disparition silencieuse. Toolbar Télécharger/Copier masquee avec le
    // graphique (rien a exporter tant qu'aucun chart n'existe pour ce canvas).
    var projToolbar = document.getElementById("obc-projection-toolbar");
    var projChartWrap = document.getElementById("obc-projection-chart-wrap");
    var projUnavailable = document.getElementById("obc-projection-unavailable");
    var projHint = document.getElementById("obc-projection-hint");
    if (showProjection) {
      if (projToolbar) projToolbar.hidden = false;
      if (projChartWrap) projChartWrap.hidden = false;
      if (projUnavailable) projUnavailable.hidden = true;
      renderObcProjectionChart("obc-projection-chart", "obc-projection-chart-wrap", chartItems);
      if (projHint) {
        projHint.textContent = "Extrapolation au rythme moyen constaté depuis janvier (" + projection.moisEcoules +
          " mois écoulés, " + projection.moisRestants + " restants jusqu'à décembre) — une hypothèse de tendance, " +
          "pas une prévision certaine.";
      }
    } else {
      destroyChart("obc-projection-chart");
      if (projToolbar) projToolbar.hidden = true;
      if (projChartWrap) projChartWrap.hidden = true;
      var unavailableText = projection.moisEcoules === 0
        ? "Projection indisponible : aucun mois de données."
        : "Disponible uniquement en vue cumulée (sélectionnez « Tous les mois » pour l'afficher).";
      if (projUnavailable) {
        projUnavailable.hidden = false;
        projUnavailable.textContent = unavailableText;
      }
      if (projHint) projHint.textContent = unavailableText;
    }

    // "Évolution mensuelle des OBC" : `rows` deja filtre mois+pole (meme
    // convention que renderCdvHistoryChart, qui recoit aussi des lignes deja
    // filtrees par l'appelant) - contrairement à la projection ci-dessus,
    // TOUJOURS affichée (pas de mode "indisponible").
    renderObcHistoryChart("obc-history-chart", rows, obcMonthFilter);

    // Controle de cohérence : OBC socle/RUN + Projets hors socle doit
    // reconstituer exactement le total département sur le même filtre
    // mois/pôle (hors lignes "Générique", déjà exclues de allRows à
    // l'export) - confirme qu'il ne manque rien et qu'il n'y a pas de
    // double comptage entre les deux catégories.
    var sommeCategories = round2(items.reduce(function (s, i) { return s + i.total; }, 0));
    var totalDepartement = round2(sumJH(rows).total);
    if (Math.round((sommeCategories - totalDepartement) * 100) !== 0) {
      console.warn("Vue OBC : somme des catégories (OBC socle + Projets hors socle = " + sommeCategories +
        " JH) différente du total département (" + totalDepartement + " JH).");
    }

    // Controle de cohérence : la projection annuelle ne peut jamais etre
    // inferieure au consomme reel deja constate (mois restants >= 0 par
    // construction) - signale toute regression du calcul plutot que
    // d'afficher silencieusement une projection incoherente. Verifie aussi,
    // pour le graphique a 4 segments (renderObcProjectionChart) : la somme
    // des 2 segments "reel" doit egaler le consomme reel deja affiche, et la
    // somme des 4 segments doit egaler la projection annuelle totale.
    if (showProjection) {
      items.forEach(function (it) {
        if (it.projectionAnnuelle == null) return;
        var totalReel = round2(it.total);
        if (it.projectionAnnuelle < totalReel - 0.01) {
          console.error("Vue OBC : projection annuelle incohérente pour \"" + it.key + "\" (" +
            it.projectionAnnuelle + " JH) inférieure au consommé réel (" + totalReel + " JH).");
        }
        var sommeReel = round2((it.interne || 0) + (it.at || 0));
        if (Math.abs(sommeReel - totalReel) > 0.01) {
          console.error("Vue OBC : incohérence \"" + it.key + "\" - somme Interne réel + Externe réel (" +
            sommeReel + " JH) différente du consommé réel (" + totalReel + " JH).");
        }
        var interneProj = round2(Math.max(0, (it.projInterne || 0) - it.interne));
        var atProj = round2(Math.max(0, (it.projAt || 0) - it.at));
        var sommeQuatreSegments = round2(it.interne + it.at + interneProj + atProj);
        if (Math.abs(sommeQuatreSegments - it.projectionAnnuelle) > 0.01) {
          console.error("Vue OBC : incohérence \"" + it.key + "\" - somme des 4 segments du graphique (" +
            sommeQuatreSegments + " JH) différente de la projection annuelle (" + it.projectionAnnuelle + " JH).");
        }
      });
    }

    var hint = document.getElementById("obc-month-hint");
    hint.textContent = obcMonthFilter
      ? "Chiffres du mois sélectionné uniquement, comparés à 1/12 du budget annuel."
      : "Chiffres cumulés sur les " + KPI_DATA.months.length + " mois disponibles.";
  }

  // ---------- Vue Projet ----------

  // Code projet (ex. "P23-225") recherche n'importe ou dans l'Activite, comme
  // cote export (scripts/export_data.py::PROJECT_CODE_RE). Les lignes
  // "Activités Post Projets" sont explicitement exclues du perimetre Vue
  // Projet (categorie a part - voir isPostProjetRow), meme si leur intitule
  // contient un code Pxx-xxx. Meme elargissement "codes provisoires" que
  // PROJECT_CODE_SEARCH_RE plus haut (voir son commentaire).
  var PROJECT_SCOPE_RE = new RegExp("P[0-9A-Za-z]{2}-[0-9A-Za-z]{3}|" + PROVISIONAL_CODES_ALT);

  function isProjectScopeRow(r) {
    return !isPostProjetRow(r) && PROJECT_SCOPE_RE.test(r.activite || "");
  }

  function sumArray(arr) {
    return arr.reduce(function (a, b) { return a + b; }, 0);
  }

  // Dernier mois PRESENT DANS LES DONNEES (pas le mois calendaire reel) :
  // reference unique pour le seuil d'alerte "inactif depuis 3 mois", afin que
  // deux personnes consultant le site a des dates differentes voient
  // exactement les memes lignes rouges/oranges pour un meme export - aucune
  // dependance a `new Date()` ni a une annee "courante".
  var DERNIER_MOIS_DISPONIBLE = KPI_DATA.months[KPI_DATA.months.length - 1];

  // Ecart en MOIS DE SAISIE (identifiants de mois 1-12, jamais en jours ni en
  // dates) entre `moisAnterieur` et `moisReference`. Formule modulo 12 : gere
  // nativement le passage decembre (12) -> janvier (1) sans avoir besoin d'un
  // champ annee (absent des donnees), tant que l'ecart reste < 12 mois - ce
  // qui est le cas ici puisque moisAnterieur est toujours <= moisReference
  // chronologiquement (une derniere saisie ne peut pas etre posterieure au
  // dernier mois disponible). Teste unitairement dans verif_indicateurs.py
  // (2 mois, 3 mois, ligne vide, decembre -> janvier).
  function moisEcart(moisReference, moisAnterieur) {
    return (moisReference - moisAnterieur + 12) % 12;
  }

  // Seuil d'alerte calcule par rapport a la derniere saisie CONNUE de la
  // ligne et au dernier mois disponible dans les donnees (jamais une fenetre
  // calendaire fixe, jamais la date du jour) : une ligne est signalee des que
  // 3 mois de saisie se sont ecoules, quelle que soit la date a laquelle on
  // consulte le site. Reference UNIQUE : les tuiles de tete de Vue Projet et
  // la coloration du tableau "Détails des projets" appellent toutes les deux
  // cette meme fonction (jamais deux calculs distincts) - voir le controle de
  // coherence dans renderProjetView.
  function projetAlertStatus(line) {
    if (line.derniereSaisie === null) return "sans-saisie";
    if (moisEcart(DERNIER_MOIS_DISPONIBLE, line.derniereSaisie) >= 3) return "inactif";
    return null;
  }

  var projetMonthFilter = null; // null = tous les mois (cumulé)
  var projetPoleFilter = null; // null = tous les pôles OGUR

  // Filtre CDV de PREMIER NIVEAU de la Vue Projet : "all" (Toutes les CDV,
  // defaut), un Parent exact (une CDV numerotee ou un regroupement
  // transverse precis), ou le sentinel ci-dessous pour les lignes projet
  // sans aucun rattachement Parent. Conditionne tout le contenu de la vue ;
  // les filtres secondaires (mois, pole OGUR) s'appliquent EN PLUS, a
  // l'interieur de ce perimetre.
  var PROJET_SANS_CDV = "__sans_cdv__";
  var projetCdvSelection = "all";

  // Options du selecteur CDV : "all" en tete, puis les CDV 1-9 realises
  // parmi les lignes projet (ordre numerique croissant), puis les
  // regroupements transverses realises (ordre stable compareCdvOrder),
  // puis "Sans CDV" en dernier - construites depuis les donnees reelles
  // (comme poleOgurValues) plutot que codees en dur, pour ne jamais lister
  // une CDV vide et ne jamais en oublier une nouvelle.
  function projetCdvOptions() {
    var parents = Array.from(new Set(KPI_DATA.projectLines.map(function (l) { return l.parent; }).filter(Boolean)));
    parents.sort(compareCdvOrder);
    return [{ value: "all", label: "Toutes les CDV" }]
      .concat(parents.map(function (p) {
        return { value: p, label: isCDVParent(p) ? ("CDV " + cdvNumber(p)) : p };
      }))
      .concat([{ value: PROJET_SANS_CDV, label: "Sans CDV" }]);
  }

  function projetLineMatchesSelection(line) {
    if (projetCdvSelection === "all") return true;
    if (projetCdvSelection === PROJET_SANS_CDV) return !line.parent;
    return line.parent === projetCdvSelection;
  }

  function projetRowMatchesSelection(row) {
    if (projetCdvSelection === "all") return true;
    if (projetCdvSelection === PROJET_SANS_CDV) return !row.parent;
    return row.parent === projetCdvSelection;
  }

  function projetCdvSlug() {
    if (projetCdvSelection === "all") return "toutes-cdv";
    if (projetCdvSelection === PROJET_SANS_CDV) return "sans-cdv";
    return isCDVParent(projetCdvSelection) ? "cdv-" + cdvNumber(projetCdvSelection) : slug(projetCdvSelection);
  }

  function filterProjectLines(lines) {
    var out = lines.filter(projetLineMatchesSelection);
    if (projetPoleFilter) out = out.filter(function (l) { return l.poleOgur === projetPoleFilter; });
    return out;
  }

  // JH d'une ligne pour la selection courante : mois isole si un filtre mois
  // est actif (comme la Vue Département), sinon cumule sur toute la periode.
  // monthFilter accepte un mois isole, un tableau de mois (cumul janvier..mois
  // choisi pour la presentation .pptx), ou null (cumule sur toute la periode).
  function projetLineJH(line, monthFilter) {
    if (!monthFilter) return { interne: sumArray(line.jhInterne), at: sumArray(line.jhAt) };
    if (Array.isArray(monthFilter)) {
      var interne = 0, at = 0;
      monthFilter.forEach(function (m) {
        var i = KPI_DATA.months.indexOf(m);
        interne += line.jhInterne[i] || 0;
        at += line.jhAt[i] || 0;
      });
      return { interne: interne, at: at };
    }
    var idx = KPI_DATA.months.indexOf(monthFilter);
    return { interne: line.jhInterne[idx] || 0, at: line.jhAt[idx] || 0 };
  }

  // ---------- Panneaux dépliants des tuiles KPI cliquables ----------

  // Composant UNIQUE, réutilisé par les tuiles cliquables de la Vue Projet
  // ("Sans aucune saisie (planif)", "Inactifs depuis 3 mois+", "Études") ET
  // par "Nombre de projets" de la Vue Collaborateur : replié par défaut, état
  // conservé à travers les re-rendus de la vue (changement de filtre mois/
  // pôle/CDV) tant que l'utilisateur ne reclique pas la tuile.
  // `columns` = tableau de `{ value: fn(r), num: bool }` (ordre = ordre des
  // <th> déjà statiques dans index.html, pas régénérés ici) ; `expectedCount`
  // = valeur déjà affichée sur la tuile, comparée au nombre réel de lignes
  // pour détecter tout écart plutôt que l'ignorer.
  //
  // `rowDrilldown` (optionnel) ajoute un NIVEAU 2 de dépliage par ligne
  // (chevron sur la 1re colonne, accordéon "tree-row--open"/"tree-row--collab"
  // - même composant que les autres dépliages du site, Vue Projet/Vue CDV,
  // jamais un nouveau) : `{ key: fn(r), expanded: Set, buildDetail: fn(r,
  // colspan) -> html, rerender: fn }`. Sans ce paramètre, une ligne reste une
  // simple <tr> non cliquable (comportement inchangé pour les autres tuiles).
  //
  // `groupBy` (optionnel) insère un en-tête de regroupement coloré au-dessus
  // de sous-ensembles de lignes (ex. "Nombre de projets" de la Vue
  // Collaborateur, groupé par CDV) : `fn(rows) -> [{ label, accent, rows }]`,
  // deja partitionne/trie/colore par l'appelant (accent = objet retourné par
  // groupAccentAttrs, ou `{className:"", style:""}` pour un groupe neutre).
  // Simple repartition de `rows` (aucune ligne ajoutee/perdue), donc le
  // controle de cohérence `expectedCount` ci-dessus reste valable tel quel.
  // Sans ce paramètre, comportement inchangé (liste plate).
  // exportSubLevel (optionnel, 10e param) : { label, headers, columns,
  // parentLabel, getRows } - active le bouton d'export Excel du panneau AVEC
  // un second niveau exporté (voir exportKpiPanelToExcel ci-dessous). Absent
  // (undefined) pour les panneaux sans sous-niveau nominatif (export alors
  // limite au niveau principal, deja affiche par `columns`).
  function renderKpiDetailPanel(cardId, tableId, isOpen, kpiLabel, expectedCount, rows, columns, rowDrilldown, groupBy, exportSubLevel) {
    var card = document.getElementById(cardId);
    if (!card) return;

    if (expectedCount !== rows.length) {
      console.error("Incohérence \"" + kpiLabel + "\" - compteur affiché sur la tuile (" +
        expectedCount + ") différent du nombre de lignes de la liste dépliée (" + rows.length + ").");
    }

    // Bouton d'export Excel : injecte une fois (au premier rendu de ce
    // panneau) un en-tete .table-card-header + .chart-toolbar (memes classes
    // que les tableaux "Détail", meme bouton ICON_EXCEL) autour du <h2>
    // existant - jamais recree aux rendus suivants (juste un changement de
    // filtre/etat). Contrairement au bouton des tableaux "Détail"
    // (collectExportBlocks, lit le DOM VISIBLE), celui-ci exporte
    // TOUJOURS l'integralite de `rows`/`exportSubLevel` directement depuis
    // les donnees JS deja calculees ici - jamais depuis l'etat deplie/replie
    // a l'ecran. Les parametres d'export courants (qui changent a chaque
    // changement de filtre) sont stockes sur la carte et relus au clic,
    // jamais figes dans la closure du listener (branche une seule fois).
    var h2 = card.querySelector("h2");
    if (h2) {
      var header = h2.closest(".table-card-header");
      if (!header) {
        header = document.createElement("div");
        header.className = "table-card-header";
        h2.parentNode.insertBefore(header, h2);
        header.appendChild(h2);
        var toolbar = document.createElement("div");
        toolbar.className = "chart-toolbar";
        toolbar.innerHTML = '<button type="button" class="icon-btn" data-action="export-excel" title="Exporter en Excel">' + ICON_EXCEL + "</button>";
        header.appendChild(toolbar);
        toolbar.querySelector('[data-action="export-excel"]').addEventListener("click", function () {
          var p = card._kpiExportParams;
          if (p) exportKpiPanelToExcel(p.tableId, p.kpiLabel, p.rows, p.columns, p.exportSubLevel, p.viewEl);
        });
      }
      card._kpiExportParams = {
        tableId: tableId, kpiLabel: kpiLabel, rows: rows, columns: columns,
        exportSubLevel: exportSubLevel, viewEl: card.closest(".view"),
      };
    }

    card.hidden = !isOpen;
    if (!isOpen) return;

    var tbody = document.querySelector("#" + tableId + " tbody");
    if (rows.length === 0) {
      tbody.innerHTML = '<tr><td colspan="' + columns.length + '" class="empty-state">Aucune ligne.</td></tr>';
      return;
    }

    function renderRow(r) {
      var cells = columns.map(function (col, i) {
        var v = col.value(r);
        var content = v ? escapeHtml(v) : "—";
        if (rowDrilldown && i === 0) content = '<span class="tree-toggle">▸</span>' + content;
        return '<td' + (col.num ? ' class="num"' : "") + ">" + content + "</td>";
      }).join("");

      if (!rowDrilldown) return "<tr>" + cells + "</tr>";

      var key = rowDrilldown.key(r);
      var isRowOpen = rowDrilldown.expanded.has(key);
      var rowHtml = '<tr class="' + (isRowOpen ? "tree-row--open" : "") + '" data-detail-key="' + escapeHtml(key) + '">' + cells + "</tr>";
      if (isRowOpen) rowHtml += rowDrilldown.buildDetail(r, columns.length);
      return rowHtml;
    }

    if (groupBy) {
      tbody.innerHTML = groupBy(rows).map(function (g) {
        var accent = g.accent || { className: "", style: "" };
        var header = '<tr class="table-section-header' + accent.className + '"' + accent.style + '>' +
          '<td colspan="' + columns.length + '">' + escapeHtml(g.label) + "</td></tr>";
        return header + g.rows.map(renderRow).join("");
      }).join("");
    } else {
      tbody.innerHTML = rows.map(renderRow).join("");
    }

    if (rowDrilldown) {
      tbody.querySelectorAll("tr[data-detail-key]").forEach(function (tr) {
        tr.addEventListener("click", function () {
          var key = tr.getAttribute("data-detail-key");
          if (rowDrilldown.expanded.has(key)) rowDrilldown.expanded.delete(key);
          else rowDrilldown.expanded.add(key);
          rowDrilldown.rerender();
        });
      });
    }
  }

  // Export Excel COMPLET d'un panneau KPI cliquable (renderKpiDetailPanel) -
  // TOUJOURS l'integralite des lignes de `rows` (le niveau principal, deja
  // affiche par `columns`) ET, si `exportSubLevel` est fourni, l'integralite
  // du sous-niveau POUR CHAQUE ligne (`exportSubLevel.getRows(r)`), jamais
  // seulement les lignes/sous-niveaux actuellement deplies a l'ecran -
  // contrairement a l'export des tableaux "Détail" (collectExportBlocks, qui
  // lit le DOM visible par design). Reutilise le MEME mecanisme .xlsx
  // (XLSX.utils, sanitizeSheetName, todayStamp, slug, parseNumericCellText)
  // que les tableaux "Détail" - un seul mecanisme d'export sur tout le site,
  // jamais un second. `columns`/`exportSubLevel.columns` sont les memes
  // objets `{ value, num }` que ceux passes a renderKpiDetailPanel : la
  // valeur exportee est donc rigoureusement celle affichee a l'ecran, jamais
  // un second calcul divergent. Une colonne "Niveau" ("Ligne"/label du
  // sous-niveau, ex. "Collaborateur") distingue parent et enfants a plat
  // dans une unique feuille des que exportSubLevel est fourni ; le
  // controle de cohérence "nombre exporté = chiffre affiché sur le KPI" est
  // deja assure par renderKpiDetailPanel lui-meme (expectedCount !== rows.length),
  // reutilise tel quel puisque `rows` est exactement le meme tableau.
  function exportKpiPanelToExcel(tableId, kpiLabel, rows, columns, exportSubLevel, viewEl) {
    // Combinateurs ">" stricts (thead DIRECT de CETTE table) - sinon, si une
    // ligne a son accordeon collaborateurs actuellement ouvert a l'ecran
    // (buildInactifCollabDetailHtml/buildEtudeCollabDetailHtml y injectent un
    // <table> imbriqué avec son PROPRE <thead>), un simple "thead th" non
    // scope remonterait AUSSI les en-tetes de ce sous-tableau imbriqué (deja
    // rencontre avec "tbody tr" lors de l'export des tableaux "Détail") et
    // polluerait la ligne d'en-tete exportee, independamment de l'etat de
    // depliage a l'ecran qui ne doit influencer ni les donnees ni les en-tetes.
    var headerCells = document.querySelectorAll("#" + tableId + " > thead > tr > th");
    var topHeaders = Array.prototype.map.call(headerCells, function (th) {
      return th.textContent.trim().replace(/\s*[▲▼]\s*$/, "");
    });

    function rowValues(cols, obj) {
      return cols.map(function (c) {
        var text = c.value(obj);
        if (!c.num) return text;
        var n = parseNumericCellText(text);
        return n === null ? text : n;
      });
    }

    var hasSub = !!exportSubLevel;
    var fullHeaders = hasSub
      ? ["Niveau", "Ligne parente"].concat(topHeaders, exportSubLevel.headers)
      : topHeaders;

    var aoaRows = [];
    rows.forEach(function (r) {
      var topLine = rowValues(columns, r);
      if (!hasSub) {
        aoaRows.push(topLine);
        return;
      }
      aoaRows.push(["Ligne", ""].concat(topLine, exportSubLevel.headers.map(function () { return ""; })));
      var subRows = exportSubLevel.getRows(r) || [];
      subRows.forEach(function (sr) {
        aoaRows.push(
          [exportSubLevel.label, exportSubLevel.parentLabel(r)]
            .concat(topHeaders.map(function () { return ""; }), rowValues(exportSubLevel.columns, sr))
        );
      });
    });

    var filterParts = activeFiltersLabels(viewEl);
    var sheetTitle = kpiLabel + (filterParts.length ? " — " + filterParts.join(", ") : "");

    var aoa = [[sheetTitle], [], fullHeaders].concat(aoaRows);
    var wb = XLSX.utils.book_new();
    var ws = XLSX.utils.aoa_to_sheet(aoa);
    XLSX.utils.book_append_sheet(wb, ws, sanitizeSheetName(sheetTitle));

    var filenameParts = [slug(kpiLabel)].concat(filterParts.map(slug), [todayStamp()]).filter(Boolean);
    XLSX.writeFile(wb, filenameParts.join("_") + ".xlsx");
  }

  // Libellé CDV/rattachement coherent avec le reste du site (badge de filtre
  // CDV, en-tetes de tableau...) : "CDV N" pour une CDV numerotee, le Parent
  // brut tel quel pour un regroupement transverse, vide si aucun rattachement.
  function projetParentLabel(parent) {
    if (!parent) return "";
    return isCDVParent(parent) ? "CDV " + cdvNumber(parent) : parent;
  }

  var projetSansSaisiePlanifOpen = false;
  var projetInactifsOpen = false;
  var projetEtudesOpen = false;
  var projetNouveautesOpen = false;

  // Pas de sous-niveau collaborateurs pour ce KPI (pas de rowDrilldown, pas
  // d'exportSubLevel) - une ligne planif est deja un chapeau unique, jamais
  // dépliable a l'ecran ni a l'export (decision explicite, comme "Inactifs
  // depuis 3 mois+" ci-dessous - voir son commentaire).
  function renderProjetSansSaisiePlanif() {
    var data = KPI_DATA.sansSaisiePlanif || { count: 0, lignes: [] };
    renderKpiDetailPanel(
      "projet-sans-saisie-planif-card", "projet-sans-saisie-planif-table",
      projetSansSaisiePlanifOpen, "Sans aucune saisie (planif)", data.count, data.lignes,
      [
        { value: function (l) { return l.code; } },
        { value: function (l) { return l.libelle; } },
        { value: function (l) { return l.objetCout; } },
        { value: function (l) { return l.rattachement; } },
      ]
    );
  }

  // "Nouveauté du mois" : projets dont la PREMIERE saisie (premier mois avec
  // JH > 0 sur tout l'historique, TOUJOURS calculee sur l'integralite de
  // l'historique quel que soit le filtre - voir `premiereSaisie`, calculee
  // cote export_data.py de façon symetrique a `derniereSaisie`) est egale au
  // MOIS DE REFERENCE. Le mois de reference, lui, depend du filtre mois de
  // la vue (decision du 2026-09-24, evolution du comportement initial) :
  // - aucun filtre actif (projetMonthFilter == null) : le DERNIER MOIS
  //   DISPONIBLE dans les donnees (jamais la date du jour) - comportement
  //   d'origine inchange, deux personnes consultant le site a des dates
  //   differentes voient les memes nouveautes pour un meme export ;
  // - un mois precis filtre : CE mois devient la reference - permet de voir
  //   "qu'est-ce qui a demarre en Mars" pour n'importe quel mois passe, pas
  //   seulement le dernier. Un seul mois peut etre selectionne a la fois
  //   dans ce filtre (`projet-month-select`, `<select>` simple, jamais un
  //   choix multiple - `projetMonthFilter` est toujours soit `null` soit un
  //   `Number` unique, jamais un tableau ; le cas "plusieurs mois
  //   selectionnes" ne peut donc pas se produire avec l'UI actuelle).
  // Calcule une seule fois dans renderProjetView (`moisReferenceNouveautes =
  // projetMonthFilter || DERNIER_MOIS_DISPONIBLE`) et transmis en parametre
  // ici - jamais recalcule divergemment.
  //
  // Reutilise `linesAll` (memes lignes deja filtrees CDV/pole que les autres
  // tuiles de tete de vue, jamais un second perimetre divergent). Ne
  // considere que les lignes avec un code projet (`l.code`, toujours vrai en
  // pratique aujourd'hui - voir build_project_lines - mais garde explicite
  // pour rester fidele a la demande metier). Regroupee par CDV (ordre
  // numerique croissant, "Sans CDV" en dernier) via le 5e parametre groupBy
  // de renderKpiDetailPanel - meme principe que "Nombre de projets" (Vue
  // Collaborateur, renderCollabProjetsDetail) ; chaque LIGNE est elle-meme
  // dépliable (4e parametre rowDrilldown, chevron + accordéon - meme
  // principe que "Inactifs depuis 3 mois+" juste en dessous, reutilise
  // EXACTEMENT le meme composant) : groupBy et rowDrilldown coexistent sans
  // conflit dans renderKpiDetailPanel (deja verifie par sa propre logique).
  // Pas d'exportSubLevel en revanche (export Excel inchange, chapeau seul) :
  // decision identique a "Inactifs", jamais demandee ici non plus - voir
  // buildNouveauteCollabDetailHtml.
  //
  // Coherence avec "Inactifs"/"Sans aucune saisie" (voir CLAUDE.md) :
  // GARANTIE uniquement quand le mois de reference == DERNIER_MOIS_DISPONIBLE
  // (aucun filtre actif, ou filtre pointant justement sur le dernier mois) -
  // demontre par construction (premiereSaisie <= derniereSaisie toujours, et
  // derniereSaisie ne peut jamais depasser le dernier mois du jeu de
  // donnees) : si premiereSaisie == DERNIER_MOIS_DISPONIBLE, alors
  // derniereSaisie == DERNIER_MOIS_DISPONIBLE aussi, donc `projetAlertStatus`
  // ne peut renvoyer ni "inactif" ni "sans-saisie". Cette garantie ne tient
  // PLUS pour un mois de reference ANTERIEUR (filtre sur un mois passe) : un
  // projet demarre ce mois-la peut tres bien etre devenu inactif depuis
  // (aucune saisie sur les mois suivants) - ce n'est alors PAS une
  // incoherence, juste la consequence normale de regarder un mois passe. Le
  // controle defensif ci-dessous n'est donc applique QUE quand le mois de
  // reference est le dernier mois disponible, seul cas ou la garantie tient.
  var projetNouveautesExpanded = new Set();

  // Detail collaborateurs d'une ligne "Nouveauté du mois" : reutilise
  // EXACTEMENT le meme patron que buildInactifCollabDetailHtml juste en
  // dessous (projetLineCollaborators/projetLineCollabCount, monthFilter
  // force a null - TOUJOURS l'integralite de l'historique du projet, jamais
  // restreint au seul mois de premiere saisie : un projet "nouveauté" peut
  // tres bien avoir aussi des saisies APRES ce mois si on consulte le site
  // plus tard dans le mois suivant sans avoir regenere les donnees - le
  // dépliage doit rester correct dans ce cas, pas juste au moment ou la
  // nouveauté vient d'apparaitre). Le pole OGUR actif reste respecte. Meme
  // composant .tree-row--collab / .parent-group-table-wrap que partout
  // ailleurs (Inactifs, Détails des projets, Études, CDV, Département) -
  // aucun nouveau composant d'accordeon.
  function buildNouveauteCollabDetailHtml(l, colspan) {
    var collabs = projetLineCollaborators(l, null, projetPoleFilter);

    var expectedCount = projetLineCollabCount(l, null, projetPoleFilter);
    if (collabs.length !== expectedCount) {
      console.error("Vue Projet : incohérence collaborateurs (Nouveautés) pour la ligne " +
        (l.code || l.nom) + " - liste dépliée (" + collabs.length + ") différente du décompte attendu (" + expectedCount + ").");
    }

    if (collabs.length === 0) {
      return '<tr class="tree-row tree-row--collab"><td colspan="' + colspan + '">' +
        '<span class="muted">Aucun collaborateur avec saisie sur cette sélection.</span></td></tr>';
    }

    // Tous les mois disponibles (jamais projetMonthFilter) - meme principe
    // que buildInactifCollabDetailHtml : on veut voir l'integralite des
    // saisies du projet, pas une fenetre restreinte au mois de nouveauté.
    var monthsToShow = KPI_DATA.months;
    var monthHeaders = monthsToShow.map(function (m) {
      return '<th class="num">' + escapeHtml(MONTH_NAMES[m] || ("M" + m)) + "</th>";
    }).join("");

    var rowsHtml = collabs.map(function (c) {
      var monthCells = monthCellsHtml(c.rows, monthsToShow);
      var derniereSaisie = lastSaisieMonth(c.rows);
      return "<tr>" +
        "<td>" + escapeHtml(c.key) + "</td>" +
        "<td>" + escapeHtml(c.rows[0].poleOgur || "—") + "</td>" +
        '<td class="num">' + fmt(c.total) + "</td>" +
        "<td>" + (derniereSaisie ? escapeHtml(MONTH_NAMES[derniereSaisie] || ("Mois " + derniereSaisie)) : "—") + "</td>" +
        monthCells +
        "</tr>";
    }).join("");

    return '<tr class="tree-row tree-row--collab"><td colspan="' + colspan + '">' +
      '<div class="parent-group-table-wrap"><table>' +
      "<thead><tr><th>Collaborateur</th><th>Pôle OGUR</th>" +
      '<th class="num">JH</th><th>Dernière saisie</th>' +
      monthHeaders +
      "</tr></thead><tbody>" + rowsHtml + "</tbody></table></div></td></tr>";
  }

  function renderProjetNouveautesDetail(linesAll, nbNouveautes, kpiLabel, moisReference) {
    var rows = linesAll.filter(function (l) {
      return l.code && l.premiereSaisie === moisReference;
    });

    // Voir commentaire ci-dessus : la garantie "jamais aussi inactif/sans
    // saisie" ne tient que si le mois de reference est le dernier mois
    // disponible - un mois de reference anterieur (filtre passe) rendrait ce
    // controle faussement positif sur des cas parfaitement normaux.
    if (moisReference === DERNIER_MOIS_DISPONIBLE) {
      rows.forEach(function (l) {
        var status = projetAlertStatus(l);
        if (status) {
          console.error("Incohérence \"Nouveauté du mois\" - le projet '" + l.code +
            "' est signalé comme nouveauté ET comme \"" + status + "\", ce qui ne devrait jamais arriver.");
        }
      });
    }

    renderKpiDetailPanel(
      "projet-nouveautes-card", "projet-nouveautes-table",
      projetNouveautesOpen, kpiLabel, nbNouveautes, rows,
      [
        { value: function (l) { return l.code; } },
        { value: function (l) { return l.nom; } },
        { value: function (l) { return projetParentLabel(l.parent); } },
        { value: function (l) { return l.objetCout; } },
        {
          value: function (l) {
            var jh = projetLineJH(l, moisReference);
            return fmt(jh.interne + jh.at);
          },
          num: true,
        },
      ],
      PUBLIC_MODE ? undefined : {
        key: function (l) { return l.groupKey; },
        expanded: projetNouveautesExpanded,
        buildDetail: buildNouveauteCollabDetailHtml,
        rerender: function () { renderProjetNouveautesDetail(linesAll, nbNouveautes, kpiLabel, moisReference); },
      },
      function (groupRows) {
        var byParentMap = new Map();
        groupRows.forEach(function (l) {
          var key = l.parent || null;
          if (!byParentMap.has(key)) byParentMap.set(key, []);
          byParentMap.get(key).push(l);
        });
        var keys = Array.from(byParentMap.keys()).filter(function (k) { return k !== null; }).sort(compareCdvOrder);
        if (byParentMap.has(null)) keys.push(null);
        return keys.map(function (key) {
          return {
            label: key ? projetParentLabel(key) : "Sans CDV",
            accent: key ? groupAccentAttrs(key) : null,
            rows: byParentMap.get(key),
          };
        });
      }
    );
  }

  var projetInactifsExpanded = new Set();

  // Dernier mois avec JH > 0 parmi des lignes brutes d'un collaborateur (ou
  // null si aucune) - reutilise par buildInactifCollabDetailHtml (affichage)
  // et son export Excel (memes lignes, meme calcul, jamais divergent).
  function lastSaisieMonth(rows) {
    return rows.reduce(function (max, r) {
      return (r.jhInterne + r.jhAt) > 0 && r.mois > max ? r.mois : max;
    }, 0) || null;
  }

  // Detail collaborateurs d'une ligne "Inactif depuis 3 mois+" : reutilise
  // EXACTEMENT projetLineCollaborators/projetLineCollabCount (memes
  // fonctions que le depliage d'une ligne dans le tableau "Détails des
  // projets" ci-dessous, meme composant .tree-row--collab / .parent-group-table-wrap,
  // aucun nouveau composant d'accordeon), avec monthFilter=null - TOUJOURS
  // l'integralite de l'historique (jamais restreint au mois actif de la
  // Vue Projet) : une ligne inactive n'a par definition aucune saisie
  // recente, un filtre mois viderait systematiquement le panneau alors que
  // le but est justement de voir qui a pointe historiquement. Le pole OGUR
  // actif reste respecte, comme partout ailleurs dans cette vue. Les lignes
  // "Générique" sont deja exclues en amont de allRows a l'export, jamais
  // presentes dans projectRowsByGroupKey.
  function buildInactifCollabDetailHtml(l, colspan) {
    var collabs = projetLineCollaborators(l, null, projetPoleFilter);

    // Controle de cohérence, meme principe que buildProjetCollabDetailHtml :
    // le nombre de collaborateurs deplies doit correspondre exactement au
    // decompte recalcule avec le meme perimetre (mois=null, pole actif).
    var expectedCount = projetLineCollabCount(l, null, projetPoleFilter);
    if (collabs.length !== expectedCount) {
      console.error("Vue Projet : incohérence collaborateurs (Inactifs) pour la ligne " +
        (l.code || l.nom) + " - liste dépliée (" + collabs.length + ") différente du décompte attendu (" + expectedCount + ").");
    }

    if (collabs.length === 0) {
      return '<tr class="tree-row tree-row--collab"><td colspan="' + colspan + '">' +
        '<span class="muted">Aucun collaborateur avec saisie sur cette sélection.</span></td></tr>';
    }

    // Toujours tous les mois disponibles (jamais projetMonthFilter) - c'est
    // justement l'historique complet qu'on veut voir sur une ligne inactive.
    var monthsToShow = KPI_DATA.months;
    var monthHeaders = monthsToShow.map(function (m) {
      return '<th class="num">' + escapeHtml(MONTH_NAMES[m] || ("M" + m)) + "</th>";
    }).join("");

    var rowsHtml = collabs.map(function (c) {
      var monthCells = monthCellsHtml(c.rows, monthsToShow);
      var derniereSaisie = lastSaisieMonth(c.rows);
      return "<tr>" +
        "<td>" + escapeHtml(c.key) + "</td>" +
        "<td>" + escapeHtml(c.rows[0].poleOgur || "—") + "</td>" +
        '<td class="num">' + fmt(c.total) + "</td>" +
        "<td>" + (derniereSaisie ? escapeHtml(MONTH_NAMES[derniereSaisie] || ("Mois " + derniereSaisie)) : "—") + "</td>" +
        monthCells +
        "</tr>";
    }).join("");

    return '<tr class="tree-row tree-row--collab"><td colspan="' + colspan + '">' +
      '<div class="parent-group-table-wrap"><table>' +
      "<thead><tr><th>Collaborateur</th><th>Pôle OGUR</th>" +
      '<th class="num">JH</th><th>Dernière saisie</th>' +
      monthHeaders +
      "</tr></thead><tbody>" + rowsHtml + "</tbody></table></div>" +
      "</td></tr>";
  }

  // "Inactifs depuis 3 mois+" : reutilise EXACTEMENT linesAll (memes lignes
  // que le compteur nbInactifs de renderProjetView) et projetAlertStatus
  // (meme fonction que la coloration orange du tableau) - jamais un second
  // calcul divergent. Les lignes "Générique" sont deja exclues en amont de
  // KPI_DATA.projectLines a l'export, jamais presentes ici. Chaque ligne est
  // elle-meme depliable a l'ECRAN (chevron + accordeon, 4e parametre
  // rowDrilldown de renderKpiDetailPanel - meme principe que la tuile
  // "Études" juste en dessous) : plusieurs lignes depliables simultanement,
  // nominatif donc absent en version publique.
  //
  // Export Excel (decision explicite) : volontairement limite au NIVEAU
  // CHAPEAU (une ligne exportee = une ligne inactive, memes colonnes que la
  // liste), sans le sous-niveau collaborateurs - contrairement a "Études"
  // juste en dessous, qui exporte bien son sous-niveau. Le detail
  // collaborateurs reste consultable a l'ecran (rowDrilldown ci-dessus,
  // inchange) ; seul l'export l'omet. Materialise en ne fournissant PAS de
  // 10e parametre (exportSubLevel) a renderKpiDetailPanel - son absence EST
  // le signal qui limite l'export au chapeau (voir exportKpiPanelToExcel).
  function renderProjetInactifsDetail(linesAll, nbInactifs) {
    var rows = linesAll.filter(function (l) { return projetAlertStatus(l) === "inactif"; });
    renderKpiDetailPanel(
      "projet-inactifs-card", "projet-inactifs-table",
      projetInactifsOpen, "Inactifs depuis 3 mois+", nbInactifs, rows,
      [
        { value: function (l) { return l.nom; } },
        { value: function (l) { return l.code; } },
        { value: function (l) { return l.objetCout; } },
        { value: function (l) { return projetParentLabel(l.parent); } },
        { value: function (l) { return l.derniereSaisie ? (MONTH_NAMES[l.derniereSaisie] || ("Mois " + l.derniereSaisie)) : "—"; } },
      ],
      PUBLIC_MODE ? undefined : {
        key: function (l) { return l.groupKey; },
        expanded: projetInactifsExpanded,
        buildDetail: buildInactifCollabDetailHtml,
        rerender: function () { renderProjetInactifsDetail(linesAll, nbInactifs); },
      }
    );
  }

  // Niveau 2 de la tuile "Études" : collaborateurs distincts ayant saisi
  // JH > 0 sur UNE étude (g.rows = lignes brutes deja filtrees mois/CDV/pole
  // par renderProjetView, meme perimetre que la colonne JH deja affichee sur
  // la ligne niveau 1 - jamais un second filtrage divergent). Meme principe
  // que cdvActivityCollaborators (Vue CDV) : g.rows sont deja des lignes
  // brutes, pas besoin de jointure par groupKey (contrairement aux lignes
  // PROJET de la Vue Projet, qui sont des agregats).
  var projetEtudesExpanded = new Set();

  function buildEtudeCollabDetailHtml(g, colspan) {
    var collabs = byCollaborator(g.rows).filter(function (c) { return c.total > 0; });

    // Coherence stricte demandee : la somme des JH des collaborateurs
    // deplies doit egaler le JH total de l'etude (g.total, deja affiche sur
    // la ligne niveau 1) - signale tout ecart plutot que de l'arrondir/l'ignorer.
    var sumCollabs = round2(collabs.reduce(function (s, c) { return s + c.total; }, 0));
    var expectedTotal = round2(g.total);
    if (Math.abs(sumCollabs - expectedTotal) > 0.01) {
      console.error("Vue Projet : incohérence collaborateurs pour l'étude \"" + g.key +
        "\" - somme des JH dépliés (" + sumCollabs + ") différente du JH total de l'étude (" + expectedTotal + ").");
    }

    if (collabs.length === 0) {
      return '<tr class="tree-row tree-row--collab"><td colspan="' + colspan + '">' +
        '<span class="muted">Aucun collaborateur avec saisie sur cette sélection.</span></td></tr>';
    }

    // Detail mensuel coherent avec le filtre mois actif - meme principe que
    // les autres dépliages collaborateurs du site (Vue Projet/Vue CDV).
    var monthsToShow = projetMonthFilter ? [projetMonthFilter] : KPI_DATA.months;
    var monthHeaders = monthsToShow.map(function (m) {
      return '<th class="num">' + escapeHtml(MONTH_NAMES[m] || ("M" + m)) + "</th>";
    }).join("");

    var rowsHtml = collabs.map(function (c) {
      var monthCells = monthCellsHtml(c.rows, monthsToShow);
      return "<tr>" +
        "<td>" + escapeHtml(c.key) + "</td>" +
        "<td>" + escapeHtml(c.rows[0].poleOgur || "—") + "</td>" +
        '<td class="num">' + fmt(c.total) + "</td>" +
        monthCells +
        "</tr>";
    }).join("");

    return '<tr class="tree-row tree-row--collab"><td colspan="' + colspan + '">' +
      '<div class="parent-group-table-wrap"><table>' +
      "<thead><tr><th>Collaborateur</th><th>Pôle OGUR</th>" +
      '<th class="num">JH</th>' +
      monthHeaders +
      "</tr></thead><tbody>" + rowsHtml + "</tbody></table></div>" +
      "</td></tr>";
  }

  // Cache du dernier perimetre calcule par renderProjetView (etudeRows/
  // nbEtudes/totalJH), pour que le clic sur une etude (niveau 2) puisse
  // re-rendre le panneau SANS recalculer depuis renderProjetView - memes
  // filtres, memes donnees, juste un changement d'etat de depliage (meme
  // principe que cdvDrilldownParents, Vue CDV).
  var projetEtudesRowsCache = [];
  var projetEtudesCountCache = 0;
  var projetEtudesTotalJHCache = 0;

  // "Études" : reutilise le meme regroupement par activite distincte que le
  // calcul de la tuile (Set de r.activite sur les lignes deja filtrees mois/
  // CDV/pole/type==="Etude") - un objet groupSum par activite distincte pour
  // recuperer ses colonnes d'identification (repRow = premiere ligne brute
  // du groupe), jamais un second perimetre de filtrage divergent.
  function renderProjetEtudesDetail(etudeRows, nbEtudes, totalJH) {
    if (etudeRows !== undefined) {
      projetEtudesRowsCache = etudeRows;
      projetEtudesCountCache = nbEtudes;
      projetEtudesTotalJHCache = totalJH;
    }
    var groups = groupSum(projetEtudesRowsCache, function (r) { return r.activite; });

    // Coherence stricte demandee : le total JH affiche sur la tuile
    // (projetEtudesTotalJHCache, somme directe sur etudeRows - voir
    // renderProjetView) doit egaler la somme des JH de chaque etude listee
    // au niveau 1 (deja regroupees par activite distincte ici) - deux calculs
    // independants sur les memes lignes brutes, signale tout ecart plutot
    // que de l'arrondir/l'ignorer.
    var sumGroupsJH = round2(groups.reduce(function (s, g) { return s + g.total; }, 0));
    if (Math.abs(sumGroupsJH - round2(projetEtudesTotalJHCache)) > 0.01) {
      console.error("Vue Projet : incohérence \"Études\" - total JH affiché sur la tuile (" +
        round2(projetEtudesTotalJHCache) + ") différent de la somme des JH de la liste (" + sumGroupsJH + ").");
    }

    // Niveau 2 (collaborateurs ayant saisi sur une etude) : nominatif, absent
    // en version publique - liste d'etudes seule (niveau 1), sans depliage.
    renderKpiDetailPanel(
      "projet-etudes-card", "projet-etudes-table",
      projetEtudesOpen, "Études", projetEtudesCountCache, groups,
      [
        { value: function (g) { return g.key; } },
        { value: function (g) { return projetParentLabel(g.rows[0].parent); } },
        { value: function (g) { return fmt(g.total); }, num: true },
        { value: function (g) { return g.rows[0].objetCout; } },
      ],
      PUBLIC_MODE ? undefined : {
        key: function (g) { return g.key; },
        expanded: projetEtudesExpanded,
        buildDetail: buildEtudeCollabDetailHtml,
        rerender: function () { renderProjetEtudesDetail(); },
      },
      undefined,
      // Export Excel : sous-niveau "Collaborateur" - memes fonctions/perimetre
      // que buildEtudeCollabDetailHtml (byCollaborator sur g.rows, detail
      // mensuel selon projetMonthFilter comme a l'ecran), pour TOUTES les
      // études, pas seulement celles actuellement depliees.
      PUBLIC_MODE ? undefined : {
        label: "Collaborateur",
        parentLabel: function (g) { return g.key; },
        headers: ["Collaborateur", "Pôle OGUR", "JH"].concat(
          (projetMonthFilter ? [projetMonthFilter] : KPI_DATA.months).map(function (m) { return MONTH_NAMES[m] || ("M" + m); })
        ),
        columns: [
          { value: function (c) { return c.key; } },
          { value: function (c) { return c.rows[0].poleOgur || "—"; } },
          { value: function (c) { return fmt(c.total); }, num: true },
        ].concat((projetMonthFilter ? [projetMonthFilter] : KPI_DATA.months).map(function (m) {
          return {
            value: function (c) { var t = sumJH(c.rows.filter(function (r) { return r.mois === m; })).total; return t ? fmt(t) : "–"; },
            num: true,
          };
        })),
        getRows: function (g) { return byCollaborator(g.rows).filter(function (c) { return c.total > 0; }); },
      }
    );
  }

  function renderProjetView() {
    var linesAll = filterProjectLines(KPI_DATA.projectLines);
    // "Projets distincts" (tuile) : en cumule, on garde les lignes a 0 JH
    // (necessaire pour reperer "sans saisie") ; sur un mois isole, on ne
    // compte que les lignes actives ce mois-la, comme le fait deja la Vue
    // Département pour son classement.
    var lines = linesAll.map(function (l) {
      var jh = projetLineJH(l, projetMonthFilter);
      return { line: l, interne: jh.interne, at: jh.at, total: jh.interne + jh.at };
    });
    if (projetMonthFilter) lines = lines.filter(function (l) { return l.total > 0; });

    // Tableau "Détails des projets" : TOUJOURS a partir de linesAll (jamais
    // filtre par mois), pour que la coloration rouge/orange reste identique
    // aux tuiles de tete de vue (une ligne "sans saisie" a 0 JH sur TOUS les
    // mois et disparaitrait sinon du tableau des qu'un mois est filtre, alors
    // que la tuile continuerait a la compter - voir le controle de coherence
    // plus bas). Les colonnes JH restent scopees au mois filtre.
    var tableLines = linesAll.map(function (l) {
      var jh = projetLineJH(l, projetMonthFilter);
      return {
        line: l, interne: jh.interne, at: jh.at, total: jh.interne + jh.at,
        // Nominatif, jamais calcule/affiche en version publique (colonne
        // "Collaborateurs" absente de PROJET_TABLE_COLS, voir plus bas).
        nbCollab: PUBLIC_MODE ? 0 : projetLineCollabCount(l, projetMonthFilter, projetPoleFilter),
      };
    });

    var scopeRows = allRows.filter(isProjectScopeRow).filter(projetRowMatchesSelection);
    if (projetPoleFilter) scopeRows = scopeRows.filter(function (r) { return r.poleOgur === projetPoleFilter; });
    var scopeRowsMonth = filterByMonth(scopeRows, projetMonthFilter);

    var s = sumJH(scopeRowsMonth);
    // Lignes brutes "Étude" du périmètre filtré (mois/CDV/pôle) - reutilisees
    // telles quelles par la tuile (Set de r.activite distincts) ET par le
    // panneau deplie (renderProjetEtudesDetail, plus bas) : meme perimetre,
    // jamais un second filtrage divergent.
    var etudeRows = filterByMonth(allRows, projetMonthFilter)
      .filter(projetRowMatchesSelection)
      .filter(function (r) { return r.type === "Etude" && (!projetPoleFilter || r.poleOgur === projetPoleFilter); });
    var nbEtudes = new Set(etudeRows.map(function (r) { return r.activite; })).size;
    // Total JH sur l'ensemble des etudes du perimetre filtre - affiche a cote
    // du nombre sur la tuile (voir tiles ci-dessous) ; controle de coherence
    // contre la somme des JH de la liste niveau 1 dans renderProjetEtudesDetail.
    var totalEtudesJH = round2(sumJH(etudeRows).total);
    // Reference UNIQUE : projetAlertStatus, aussi utilisee par renderProjetTable
    // pour le badge/la coloration ROUGE ("sans-saisie") et ORANGE ("inactif")
    // des lignes du tableau "Détails des projets", et par les notes/slides
    // du PPT (buildProjetsSlideNote, buildPresentationSlides) - jamais un
    // second calcul divergent. nbSansSaisie n'alimente plus de tuile dans
    // cette vue (retiree - voir "Sans aucune saisie (planif)" ci-dessous pour
    // le nouvel indicateur affiche a sa place), mais reste calculee ici pour
    // le controle de coherence avec le tableau (plus bas).
    var nbSansSaisie = linesAll.filter(function (l) { return projetAlertStatus(l) === "sans-saisie"; }).length;
    var nbInactifs = linesAll.filter(function (l) { return projetAlertStatus(l) === "inactif"; }).length;

    // "Sans aucune saisie (planif)" : indicateur INDEPENDANT, base sur le
    // fichier planif (Export_planif/, colonne "Charge finale"), deja calcule
    // cote export (KPI_DATA.sansSaisiePlanif) - jamais recalcule ici, jamais
    // mele au calcul ci-dessus (nbSansSaisie, base sur la source Sciforma/
    // projetAlertStatus). Tuile cliquable (id dedie + classe "clickable") :
    // voir renderProjetSansSaisiePlanif pour le panneau deplie en dessous.
    var sansSaisiePlanif = KPI_DATA.sansSaisiePlanif || { count: 0, lignes: [] };

    // "Nouveauté du mois" : voir renderProjetNouveautesDetail pour la
    // definition complete. Mois de reference : le mois filtre s'il y en a
    // un, sinon le dernier mois disponible (jamais la date du jour) -
    // decision du 2026-09-24. moisNouveautesLabel alimente a la fois le
    // libelle de la tuile et kpiLabel du panneau/export Excel (ex.
    // "Nouveautés — Mars" quand Mars est filtre).
    var moisReferenceNouveautes = projetMonthFilter || DERNIER_MOIS_DISPONIBLE;
    var nbNouveautes = linesAll.filter(function (l) {
      return l.code && l.premiereSaisie === moisReferenceNouveautes;
    }).length;
    var moisNouveautesLabel = MONTH_NAMES[moisReferenceNouveautes] || ("Mois " + moisReferenceNouveautes);
    var kpiLabelNouveautes = "Nouveautés — " + moisNouveautesLabel;

    var tiles = [
      { label: "Projets distincts", value: fmtInt(lines.length), cls: "" },
      { label: "Total JH", value: fmt(s.total), cls: "" },
      { label: "JH interne", value: fmt(s.interne), cls: "series-interne" },
      { label: "JH AT", value: fmt(s.at), cls: "series-at" },
      {
        label: kpiLabelNouveautes, value: fmtInt(nbNouveautes), cls: "",
        id: "projet-tile-nouveautes", clickable: true,
      },
      {
        label: "Études distinctes",
        value: fmtInt(nbEtudes) + '<span class="stat-tile-value-sub"> • ' + fmt(totalEtudesJH) + ' JH</span>',
        cls: "", id: "projet-tile-etudes", clickable: true,
      },
      {
        label: "Inactifs depuis 3 mois+", value: fmtInt(nbInactifs), cls: nbInactifs ? "delta-bad" : "",
        id: "projet-tile-inactifs", clickable: true,
      },
      {
        label: "Sans aucune saisie (planif)", value: fmtInt(sansSaisiePlanif.count),
        cls: sansSaisiePlanif.count ? "delta-bad" : "", id: "projet-tile-sans-saisie-planif", clickable: true,
      },
    ];
    document.getElementById("projet-tiles").innerHTML = tiles.map(function (t) {
      var idAttr = t.id ? ' id="' + t.id + '"' : "";
      var cls = "stat-tile" + (t.clickable ? " stat-tile--clickable" : "");
      return '<div class="' + cls + '"' + idAttr + '><p class="stat-tile-label">' + escapeHtml(t.label) +
        '</p><p class="stat-tile-value ' + (t.cls || "") + '">' + t.value + "</p></div>";
    }).join("");

    var nouveautesTile = document.getElementById("projet-tile-nouveautes");
    if (nouveautesTile) {
      nouveautesTile.addEventListener("click", function () {
        projetNouveautesOpen = !projetNouveautesOpen;
        renderProjetNouveautesDetail(linesAll, nbNouveautes, kpiLabelNouveautes, moisReferenceNouveautes);
      });
    }
    renderProjetNouveautesDetail(linesAll, nbNouveautes, kpiLabelNouveautes, moisReferenceNouveautes);

    var etudesTile = document.getElementById("projet-tile-etudes");
    if (etudesTile) {
      etudesTile.addEventListener("click", function () {
        projetEtudesOpen = !projetEtudesOpen;
        renderProjetEtudesDetail(etudeRows, nbEtudes, totalEtudesJH);
      });
    }
    renderProjetEtudesDetail(etudeRows, nbEtudes, totalEtudesJH);

    var inactifsTile = document.getElementById("projet-tile-inactifs");
    if (inactifsTile) {
      inactifsTile.addEventListener("click", function () {
        projetInactifsOpen = !projetInactifsOpen;
        renderProjetInactifsDetail(linesAll, nbInactifs);
      });
    }
    renderProjetInactifsDetail(linesAll, nbInactifs);

    var planifTile = document.getElementById("projet-tile-sans-saisie-planif");
    if (planifTile) {
      planifTile.addEventListener("click", function () {
        projetSansSaisiePlanifOpen = !projetSansSaisiePlanifOpen;
        renderProjetSansSaisiePlanif();
      });
    }
    renderProjetSansSaisiePlanif();

    renderProjetRepartitionChart("projet-nb-chart", "projet-nb-legend", lines, false);
    renderProjetRepartitionChart("projet-consomme-chart", "projet-consomme-legend", lines, true);
    renderProjetMonthlyCountChart("projet-nb-mois-chart", linesAll);
    renderMonthlyChart("projet-mois-chart", scopeRows);
    renderProjetTable(tableLines);
    updateProjetCdvContext();

    // Controle de cohérence : le nombre de lignes rouges/oranges rendues dans
    // le tableau doit correspondre EXACTEMENT au recalcul independant
    // ci-dessus (nbSansSaisie/nbInactifs, sur linesAll) - meme fonction
    // (projetAlertStatus), deux jeux de lignes construits separement
    // (linesAll/tableLines), donc egalite garantie par construction ; verifie
    // quand meme explicitement pour detecter toute regression future (ex. un
    // futur filtre ajoute a l'un sans l'autre). Le cote "sans saisie" n'a
    // plus de tuile correspondante dans cette vue (retiree), mais reste
    // verifie ici car nbSansSaisie conditionne toujours la coloration ROUGE
    // du tableau et les notes/slides du PPT.
    var nbRougeTable = tableLines.filter(function (l) { return projetAlertStatus(l.line) === "sans-saisie"; }).length;
    var nbOrangeTable = tableLines.filter(function (l) { return projetAlertStatus(l.line) === "inactif"; }).length;
    if (nbRougeTable !== nbSansSaisie || nbOrangeTable !== nbInactifs) {
      console.warn("Vue Projet : compteurs d'alerte incohérents entre le recalcul indépendant (" +
        nbSansSaisie + " sans saisie / " + nbInactifs + " inactifs) et le tableau (" +
        nbRougeTable + " / " + nbOrangeTable + ").");
    }

    // Controle de cohérence : la somme des JH par sélection individuelle
    // (chaque CDV + chaque regroupement transverse + Sans CDV) doit
    // reconstituer exactement le total "Toutes les CDV" sur le même filtre
    // mois/pôle - jamais de ligne projet perdue ou comptée deux fois par la
    // partition du sélecteur.
    var baseScopeRows = filterByMonth(allRows.filter(isProjectScopeRow), projetMonthFilter);
    if (projetPoleFilter) baseScopeRows = baseScopeRows.filter(function (r) { return r.poleOgur === projetPoleFilter; });
    var partitionTotal = projetCdvOptions().filter(function (o) { return o.value !== "all"; })
      .reduce(function (sum, o) {
        var subset = o.value === PROJET_SANS_CDV
          ? baseScopeRows.filter(function (r) { return !r.parent; })
          : baseScopeRows.filter(function (r) { return r.parent === o.value; });
        return sum + sumJH(subset).total;
      }, 0);
    var baseTotal = sumJH(baseScopeRows).total;
    if (Math.round((partitionTotal - baseTotal) * 100) !== 0) {
      console.warn("Vue Projet : somme des sélections CDV (" + partitionTotal.toFixed(2) +
        " JH) différente du total \"Toutes les CDV\" (" + baseTotal.toFixed(2) + " JH).");
    }

    var hint = document.getElementById("projet-month-hint");
    hint.textContent = projetMonthFilter
      ? "Chiffres du mois sélectionné uniquement (les graphiques par mois restent sur toute la période)."
      : "Chiffres cumulés sur les " + KPI_DATA.months.length + " mois disponibles.";
  }

  // Rappelle la sélection CDV active (badge coloré + titres des graphiques de
  // répartition, qui changent de sens en mode par-projet - voir
  // renderProjetRepartitionChart).
  function updateProjetCdvContext() {
    var badge = document.getElementById("projet-cdv-badge");
    var nbTitle = document.getElementById("projet-nb-title");
    var consommeTitle = document.getElementById("projet-consomme-title");
    if (!badge) return;

    if (projetCdvSelection === "all") {
      badge.innerHTML = "";
      nbTitle.textContent = "Répartition du nombre de projets";
      consommeTitle.textContent = "Répartition du consommé";
      return;
    }

    var label = projetCdvSelection === PROJET_SANS_CDV
      ? "Sans CDV"
      : (isCDVParent(projetCdvSelection) ? "CDV " + cdvNumber(projetCdvSelection) : projetCdvSelection);
    var color = projetCdvSelection === PROJET_SANS_CDV
      ? COLOR_MUTED
      : (groupReferenceColor(projetCdvSelection) || COLOR_MUTED);
    badge.innerHTML = '<span class="legend-swatch" style="background:' + color + '"></span>' + escapeHtml(label);
    nbTitle.textContent = "Projets de " + label + " — nombre de mois actifs";
    consommeTitle.textContent = "Projets de " + label + " — JH consommé";
  }

  // #14 (nb projets) / #15 (consommé) : repartition Hors Socle vs PRARCH,
  // meme forme que le Focus CDV8 (barre empilee horizontale, pas de camembert
  // a 2 tranches). Les lignes sans classification (ex. suivi OPESEC sans
  // aucun code projet) ne portent ni "Hors Socle" ni "PRARCH" et sont exclues
  // de ce graphique uniquement (elles restent visibles dans le tableau).
  //
  // Des qu'une CDV/regroupement precis est selectionne (pas "Toutes les
  // CDV"), ce split peut devenir degenere - verifie sur les vraies donnees :
  // la CDV9 est composee a 100% de projets "Hors Socle", et "Activités Post
  // Projets" est a 100% non classee. Une part unique a 100% n'apportant
  // aucune information, on bascule alors sur une repartition PAR PROJET
  // (voir renderProjetParProjetChart) plutot que de garder ce split.
  // `lines` recoit desormais le tableau de wrappers {line, interne, at,
  // total} deja filtre par projetMonthFilter (voir renderProjetView - meme
  // source EXACTE que les tuiles "Projets distincts"/"Total JH"/"JH
  // interne"/"JH AT", jamais un second calcul divergent ni les lignes brutes
  // non filtrees de KPI_DATA.projectLines) - corrige le bug ou ce graphique
  // restait sur le cumul annuel quel que soit le mois filtre (voir CLAUDE.md).
  function renderProjetRepartitionChart(canvasId, legendId, lines, byConsomme) {
    var wrapId = canvasId + "-wrap";
    if (projetCdvSelection !== "all") {
      renderProjetParProjetChart(canvasId, legendId, wrapId, lines, byConsomme);
      return;
    }
    var wrap = document.getElementById(wrapId);
    if (wrap) wrap.style.height = ""; // revient a la hauteur CSS par defaut (mode "Toutes les CDV")

    destroyChart(canvasId);
    var horsSocle = lines.filter(function (w) { return w.line.classification === "Hors Socle"; });
    var prarch = lines.filter(function (w) { return w.line.classification === "PRARCH"; });
    var valueHorsSocle = byConsomme ? horsSocle.reduce(function (s, w) { return s + w.total; }, 0) : horsSocle.length;
    var valuePrarch = byConsomme ? prarch.reduce(function (s, w) { return s + w.total; }, 0) : prarch.length;
    var total = valueHorsSocle + valuePrarch;
    var unit = byConsomme ? " JH" : "";

    var canvas = document.getElementById(canvasId);
    chartRegistry[canvasId] = new Chart(canvas, {
      type: "bar",
      data: {
        labels: ["Projets"],
        datasets: [
          {
            label: "Hors Socle",
            data: [round2(valueHorsSocle)],
            backgroundColor: COLOR_HORS_SOCLE,
            borderColor: getCssVar("--surface-1"),
            borderWidth: 2,
            borderRadius: 4,
            maxBarThickness: 60,
            stack: "repartition",
          },
          {
            label: "PRARCH",
            data: [round2(valuePrarch)],
            backgroundColor: COLOR_PRARCH,
            borderColor: getCssVar("--surface-1"),
            borderWidth: 2,
            borderRadius: 4,
            maxBarThickness: 60,
            stack: "repartition",
          },
        ],
      },
      options: {
        indexAxis: "y",
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: {
          legend: { position: "bottom", labels: { color: COLOR_TEXT, boxWidth: 10, boxHeight: 10 } },
          tooltip: {
            callbacks: {
              label: function (ctx) {
                return ctx.dataset.label + " : " + (byConsomme ? fmt(ctx.parsed.x) : fmtInt(ctx.parsed.x)) + unit +
                  " (" + pct(ctx.parsed.x, total) + ")";
              },
            },
          },
        },
        scales: {
          x: {
            stacked: true, beginAtZero: true,
            grid: { color: COLOR_GRIDLINE },
            ticks: { color: COLOR_MUTED },
            title: { display: true, text: byConsomme ? "Jours (JH)" : "Nombre de projets", color: COLOR_MUTED },
          },
          y: { stacked: true, grid: { display: false }, ticks: { color: COLOR_MUTED } },
        },
      },
    });

    var legend = document.getElementById(legendId);
    if (total === 0) {
      legend.innerHTML = '<span class="muted">Aucune donnée pour cette sélection.</span>';
      return;
    }
    legend.innerHTML =
      '<span><span class="legend-swatch" style="background:' + COLOR_HORS_SOCLE + '"></span>Hors Socle : ' +
      (byConsomme ? fmt(valueHorsSocle) : fmtInt(valueHorsSocle)) + unit + " (" + pct(valueHorsSocle, total) + ")</span>" +
      '<span><span class="legend-swatch" style="background:' + COLOR_PRARCH + '"></span>PRARCH : ' +
      (byConsomme ? fmt(valuePrarch) : fmtInt(valuePrarch)) + unit + " (" + pct(valuePrarch, total) + ")</span>";
  }

  // Adapte une ligne projet (jhInterne/jhAt en tableaux mensuels) au format
  // attendu par sumJH (qui lit des totaux scalaires par ligne).
  function toRowLike(line) {
    return { jhInterne: sumArray(line.jhInterne), jhAt: sumArray(line.jhAt) };
  }

  // Nombre de mois actifs d'une ligne projet SUR LE PERIMETRE FILTRE - sans
  // filtre mois, identique a l'ancien comportement (compte sur l'integralite
  // de l'annee) ; avec un mois filtre (toujours un mois isole sur la Vue
  // Projet, jamais un tableau - voir projetMonthFilter), se reduit
  // naturellement a 0 ou 1 (actif ce mois-la ou non), coherent avec le reste
  // de la vue qui bascule aussi sur le seul mois selectionne.
  function projetLineMoisActifs(line, monthFilter) {
    if (!monthFilter) {
      return line.jhInterne.reduce(function (n, v, idx) { return n + ((v + line.jhAt[idx]) > 0 ? 1 : 0); }, 0);
    }
    var jh = projetLineJH(line, monthFilter);
    return (jh.interne + jh.at) > 0 ? 1 : 0;
  }

  function classificationColor(classification) {
    if (classification === "Hors Socle") return COLOR_HORS_SOCLE;
    if (classification === "PRARCH") return COLOR_PRARCH;
    return COLOR_MUTED;
  }

  // Repartition PAR PROJET a l'interieur de la CDV/regroupement selectionne
  // (voir renderProjetRepartitionChart) : "nb" devient le nombre de mois
  // actifs par projet (garde un sens de comptage sans etre trivialement 1
  // partout), "consommé" devient le JH interne/AT empile par projet - trie
  // par valeur decroissante, une barre horizontale par projet. Hauteur de
  // canvas proportionnelle au nombre de projets (defilement plutot que de
  // tasser illisiblement des dizaines de barres, ex. CDV8 = 37 projets).
  // `lines` recoit le meme tableau de wrappers {line, interne, at, total}
  // deja filtre par projetMonthFilter que renderProjetRepartitionChart
  // ci-dessus (jamais un second filtrage divergent) - corrige le meme bug
  // (cumul annuel figé) pour le mode "une CDV precise selectionnee".
  function renderProjetParProjetChart(canvasId, legendId, wrapId, lines, byConsomme) {
    destroyChart(canvasId);

    var items = lines.map(function (w) {
      var l = w.line;
      return {
        label: l.code ? (l.code + " — " + l.nom) : l.nom,
        interne: w.interne, at: w.at, total: w.total,
        moisActifs: projetLineMoisActifs(l, projetMonthFilter),
        classification: l.classification,
      };
    });
    items.sort(function (a, b) { return byConsomme ? (b.total - a.total) : (b.moisActifs - a.moisActifs); });

    var wrap = document.getElementById(wrapId);
    if (wrap) wrap.style.height = Math.max(260, items.length * 22 + 40) + "px";

    var datasets;
    if (byConsomme) {
      datasets = [
        {
          label: "JH interne", data: items.map(function (it) { return round2(it.interne); }),
          backgroundColor: COLOR_INTERNE, borderColor: getCssVar("--surface-1"), borderWidth: 2, borderRadius: 3, stack: "jh",
        },
        {
          label: "JH AT", data: items.map(function (it) { return round2(it.at); }),
          backgroundColor: COLOR_AT, borderColor: getCssVar("--surface-1"), borderWidth: 2, borderRadius: 3, stack: "jh",
        },
      ];
    } else {
      datasets = [{
        label: "Mois actifs",
        data: items.map(function (it) { return it.moisActifs; }),
        backgroundColor: items.map(function (it) { return classificationColor(it.classification); }),
        borderColor: getCssVar("--surface-1"),
        borderWidth: 2,
        borderRadius: 3,
      }];
    }

    var canvas = document.getElementById(canvasId);
    chartRegistry[canvasId] = new Chart(canvas, {
      type: "bar",
      data: { labels: items.map(function (it) { return it.label; }), datasets: datasets },
      options: {
        indexAxis: "y",
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: {
          legend: { display: byConsomme, position: "bottom", labels: { color: COLOR_TEXT, boxWidth: 10, boxHeight: 10 } },
          tooltip: {
            callbacks: {
              label: function (ctx) {
                return byConsomme
                  ? ctx.dataset.label + " : " + fmt(ctx.parsed.x) + " JH"
                  : "Mois actifs : " + fmtInt(ctx.parsed.x) + " / " + (projetMonthFilter ? 1 : KPI_DATA.months.length);
              },
            },
          },
        },
        scales: {
          x: {
            stacked: byConsomme, beginAtZero: true,
            grid: { color: COLOR_GRIDLINE },
            ticks: byConsomme ? { color: COLOR_MUTED } : { color: COLOR_MUTED, precision: 0 },
            title: { display: true, text: byConsomme ? "Jours (JH)" : "Nombre de mois actifs", color: COLOR_MUTED },
          },
          y: { stacked: byConsomme, grid: { display: false }, ticks: { color: COLOR_MUTED } },
        },
      },
    });

    var legend = document.getElementById(legendId);
    if (items.length === 0) {
      legend.innerHTML = '<span class="muted">Aucun projet pour cette sélection.</span>';
      return;
    }
    legend.innerHTML = byConsomme
      ? '<span><span class="legend-swatch" style="background:' + COLOR_INTERNE + '"></span>JH interne</span>' +
        '<span><span class="legend-swatch" style="background:' + COLOR_AT + '"></span>JH AT</span>'
      : '<span><span class="legend-swatch" style="background:' + COLOR_HORS_SOCLE + '"></span>Hors Socle</span>' +
        '<span><span class="legend-swatch" style="background:' + COLOR_PRARCH + '"></span>PRARCH</span>' +
        '<span><span class="legend-swatch" style="background:' + COLOR_MUTED + '"></span>Non classé</span>';
  }

  // #16 : nombre de projets actifs (JH > 0 ce mois-la) par mois, Hors Socle
  // vs PRARCH empiles.
  function renderProjetMonthlyCountChart(canvasId, lines) {
    destroyChart(canvasId);
    var horsSocle = lines.filter(function (l) { return l.classification === "Hors Socle"; });
    var prarch = lines.filter(function (l) { return l.classification === "PRARCH"; });
    var labels = KPI_DATA.months.map(function (m) { return MONTH_NAMES[m] || ("Mois " + m); });

    function countActive(group, idx) {
      return group.filter(function (l) { return (l.jhInterne[idx] || 0) + (l.jhAt[idx] || 0) > 0; }).length;
    }

    var horsSocleCounts = KPI_DATA.months.map(function (m, idx) { return countActive(horsSocle, idx); });
    var prarchCounts = KPI_DATA.months.map(function (m, idx) { return countActive(prarch, idx); });
    var totals = horsSocleCounts.map(function (n, idx) { return n + prarchCounts[idx]; });

    var canvas = document.getElementById(canvasId);
    chartRegistry[canvasId] = new Chart(canvas, {
      type: "bar",
      data: {
        labels: labels,
        datasets: [
          {
            label: "Hors Socle",
            data: horsSocleCounts,
            backgroundColor: COLOR_HORS_SOCLE,
            borderColor: getCssVar("--surface-1"),
            borderWidth: 2,
            borderRadius: 4,
            maxBarThickness: 40,
            stack: "jh",
            datalabels: { display: false },
          },
          {
            label: "PRARCH",
            data: prarchCounts,
            backgroundColor: COLOR_PRARCH,
            borderColor: getCssVar("--surface-1"),
            borderWidth: 2,
            borderRadius: 4,
            maxBarThickness: 40,
            stack: "jh",
            datalabels: stackedTotalDatalabelsOptions(totals, fmtInt),
          },
        ],
      },
      plugins: [ChartDataLabels],
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: {
          legend: { position: "bottom", labels: { color: COLOR_TEXT, boxWidth: 10, boxHeight: 10 } },
          tooltip: {
            callbacks: { label: function (ctx) { return ctx.dataset.label + " : " + fmtInt(ctx.parsed.y) + " projet(s)"; } },
          },
        },
        scales: {
          x: { stacked: true, grid: { display: false }, ticks: { color: COLOR_MUTED } },
          y: {
            stacked: true, beginAtZero: true,
            grid: { color: COLOR_GRIDLINE },
            ticks: { color: COLOR_MUTED, precision: 0 },
            title: { display: true, text: "Nombre de projets", color: COLOR_MUTED },
          },
        },
      },
    });
  }

  // Tri applique A L'INTERIEUR de chaque groupe CDV (jamais entre groupes -
  // l'ordre des CDV reste toujours numerique croissant, voir groupOrder dans
  // renderProjetTable). Reutilise sortGroups/sortHeaderCell (memes helpers
  // que le tableau Parent de la Vue Département), pas un nouveau composant.
  var projetTableSort = { col: "total", dir: "desc" }; // defaut : consommé décroissant
  var projetTableRows = [];

  // CDV repliees par defaut (Set vide) - un clic sur un en-tete de CDV ajoute
  // sa cle a cet ensemble ; plusieurs CDV peuvent etre depliees en meme temps.
  // Reutilise les memes valeurs que projetCdvOptions()/PROJET_SANS_CDV.
  var projetExpandedGroups = new Set();

  // Lignes PROJET repliees par defaut (Set vide) - cle = line.groupKey (identique
  // a projectRowsByGroupKey, jamais le code affiche qui peut etre null pour les
  // lignes OPESEC sans code). Plusieurs projets peuvent etre deplies en meme
  // temps ; l'etat persiste a travers les changements de filtre mois/pole/CDV
  // (jamais reinitialise ailleurs que par un clic), tant que la ligne reste
  // visible - meme principe que projetExpandedGroups.
  var projetExpandedProjects = new Set();

  // Recherche par code ET nom de projet (texte brut tel que saisi, normalise
  // a la comparaison - insensible casse/accents/espaces superflus, meme
  // fonction normalizeSearchText que les deux champs) : s'applique EN PLUS
  // des filtres mois/pole/perimetre, jamais a leur place - purement cote
  // client sur les lignes deja chargees (aucune dependance reseau).
  var projetSearchTerm = "";

  function normalizeSearchText(s) {
    return String(s == null ? "" : s)
      .trim().toLowerCase()
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/\s+/g, " ");
  }

  // Normalisation ALIGNEE (meme longueur que le texte source, caractere par
  // caractere) : minuscule + suppression des accents (NFD - un caractere
  // accentue precompose se decompose toujours en base + 1 seule marque, donc
  // la longueur est preservee), SANS trim() ni compression des espaces
  // multiples (contrairement a normalizeSearchText). Necessaire pour
  // retrouver une position de match reutilisable telle quelle sur le texte
  // BRUT (slice) : les codes projet sont de l'ASCII simple sans espace
  // interne (jamais concernes), mais les NOMS de projet peuvent contenir des
  // espaces multiples irreguliers (verifie sur des donnees reelles) - une
  // normalisation qui les compresserait decalerait tous les index suivants
  // et pourrait couper le texte au mauvais endroit.
  function normalizeForPosition(s) {
    return String(s == null ? "" : s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  }

  function highlightMatch(text, term) {
    var normTerm = normalizeSearchText(term);
    if (!normTerm) return escapeHtml(text);
    var normText = normalizeForPosition(text);
    var idx = normText.indexOf(normTerm);
    if (idx === -1) return escapeHtml(text);
    var before = text.slice(0, idx), match = text.slice(idx, idx + normTerm.length), after = text.slice(idx + normTerm.length);
    return escapeHtml(before) + '<mark class="search-highlight">' + escapeHtml(match) + "</mark>" + escapeHtml(after);
  }

  function projetSearchMatches(line) {
    var term = normalizeSearchText(projetSearchTerm);
    if (!term) return true;
    // Reutilise textMatchesSearch (definie plus bas, "Recherche globale") -
    // meme logique de correspondance que la recherche globale, jamais deux
    // implementations divergentes.
    return textMatchesSearch(term, [line.code, line.nom]);
  }

  function updateProjetSearchCount(searchActive, count) {
    var el = document.getElementById("projet-search-count");
    if (!el) return;
    el.textContent = searchActive ? (fmtInt(count) + " projet(s) trouvé(s)") : "";
  }

  // Nombre de collaborateurs DISTINCTS sur l'ensemble d'un groupe CDV (union
  // des lignes du groupe, pas la somme des comptes par projet - un meme
  // collaborateur peut contribuer a plusieurs projets d'une meme CDV).
  function projetGroupCollabCount(groupLines, monthFilter, poleFilter) {
    var set = new Set();
    groupLines.forEach(function (l) {
      var rows = projectRowsByGroupKey[l.line.groupKey] || [];
      rows.forEach(function (r) {
        if (monthFilter && r.mois !== monthFilter) return;
        if (poleFilter && r.poleOgur !== poleFilter) return;
        if ((r.jhInterne + r.jhAt) > 0) set.add(r.nom);
      });
    });
    return set.size;
  }

  // Collaborateurs distincts ayant saisi JH > 0 sur UNE ligne projet, sur le
  // perimetre filtre (mois/pole actifs de la Vue Projet) - detail depliable
  // sous la ligne projet (voir buildProjetCollabDetailHtml). Reutilise
  // projectRowsByGroupKey (comme projetLineCollabCount/projetGroupCollabCount
  // ci-dessus) : les lignes "Générique" sont deja exclues en amont de allRows
  // a l'export (scripts/export_data.py), donc jamais presentes ici - inutile
  // de refiltrer sur le libelle. Regroupe par nom (groupSum, deja trie par
  // total JH decroissant) puis ne garde que les collaborateurs a JH total > 0
  // sur le perimetre - equivalent au test "au moins une ligne brute > 0" de
  // projetLineCollabCount puisque les JH ne sont jamais negatifs.
  function projetLineCollaborators(line, monthFilter, poleFilter) {
    var rows = (projectRowsByGroupKey[line.groupKey] || []).filter(function (r) {
      if (monthFilter && r.mois !== monthFilter) return false;
      if (poleFilter && r.poleOgur !== poleFilter) return false;
      return true;
    });
    return groupSum(rows, function (r) { return r.nom; }).filter(function (g) { return g.total > 0; });
  }

  // HTML du panneau collaborateurs deplie sous une ligne projet - une seule
  // ligne <tr> de largeur pleine (colspan = nb de colonnes de PROJET_TABLE_COLS),
  // contenant une table imbriquee independante (meme composant que les
  // drilldowns Vue CDV/Vue Collaborateur, .parent-group-table-wrap) avec ses
  // propres colonnes (Collaborateur, Pôle OGUR, Interne/AT/Total, detail
  // mensuel). Classe "tree-row tree-row--collab" reutilisee telle quelle
  // (meme fond/indentation/cursor que le niveau 3 de la Vue Département,
  // aucun nouveau composant d'accordeon cree).
  function buildProjetCollabDetailHtml(l, monthFilter, poleFilter) {
    var collabs = projetLineCollaborators(l.line, monthFilter, poleFilter);

    // Controle de cohérence : le nombre de collaborateurs deplies ici doit
    // correspondre EXACTEMENT a la colonne "Collaborateurs" deja affichee sur
    // la ligne projet (l.nbCollab, calculee par projetLineCollabCount avec les
    // memes filtres) - signale plutot que d'ignorer un eventuel ecart.
    if (collabs.length !== l.nbCollab) {
      console.error("Vue Projet : incohérence collaborateurs pour le projet " +
        (l.line.code || l.line.nom) + " - liste dépliée (" + collabs.length +
        ") différente de la colonne Collaborateurs (" + l.nbCollab + ").");
    }

    var colspan = PROJET_TABLE_COLS.length;
    if (collabs.length === 0) {
      return '<tr class="tree-row tree-row--collab"><td colspan="' + colspan + '">' +
        '<span class="muted">Aucun collaborateur avec saisie sur cette sélection.</span></td></tr>';
    }

    // Detail mensuel coherent avec le filtre mois actif : un seul mois si
    // filtre, tous les mois disponibles sinon - meme principe que le niveau
    // Collaborateur de la Vue Département (monthsToShow/monthCellsHtml).
    var monthsToShow = monthFilter ? [monthFilter] : KPI_DATA.months;
    var monthHeaders = monthsToShow.map(function (m) {
      return '<th class="num">' + escapeHtml(MONTH_NAMES[m] || ("M" + m)) + "</th>";
    }).join("");

    var rowsHtml = collabs.map(function (c) {
      var monthCells = monthCellsHtml(c.rows, monthsToShow);
      return "<tr>" +
        "<td>" + escapeHtml(c.key) + "</td>" +
        "<td>" + escapeHtml(c.rows[0].poleOgur || "—") + "</td>" +
        '<td class="num">' + fmt(c.interne) + "</td>" +
        '<td class="num">' + fmt(c.at) + "</td>" +
        '<td class="num">' + fmt(c.total) + "</td>" +
        monthCells +
        "</tr>";
    }).join("");

    return '<tr class="tree-row tree-row--collab"><td colspan="' + colspan + '">' +
      '<div class="parent-group-table-wrap"><table>' +
      "<thead><tr><th>Collaborateur</th><th>Pôle OGUR</th>" +
      '<th class="num">Interne</th><th class="num">AT</th><th class="num">Total</th>' +
      monthHeaders +
      "</tr></thead><tbody>" + rowsHtml + "</tbody></table></div>" +
      "</td></tr>";
  }

  // Colonne "Collaborateurs" nominative, absente en version publique - table
  // independante (contrairement a "Effectif" de la Vue Département, jamais
  // reutilisee a un autre niveau), donc simplement retiree du tableau (pas
  // seulement videe) : PROJET_TABLE_COLS.length pilote deja tous les colspan
  // du tableau, aucun autre ajustement necessaire.
  var PROJET_TABLE_COLS = [
    { key: "code", label: "Code", sortable: true },
    { key: "nom", label: "Projet", sortable: true },
    { key: "objetCout", label: "Objet de coût", sortable: true },
  ]
    .concat(PUBLIC_MODE ? [] : [{ key: "nbCollab", label: "Collaborateurs", sortable: true, num: true }])
    .concat([
      { key: "", label: "Statut", sortable: false },
      { key: "total", label: "Total", sortable: true, num: true },
      { key: "interne", label: "Interne", sortable: true, num: true },
      { key: "at", label: "AT", sortable: true, num: true },
      { key: "derniereSaisie", label: "Dernière saisie", sortable: true },
    ]);
  var PROJET_TABLE_GETTERS = {
    code: function (e) { return (e.line.code || "").toLowerCase(); },
    nom: function (e) { return (e.line.nom || "").toLowerCase(); },
    objetCout: function (e) { return (e.line.objetCout || "").toLowerCase(); },
    nbCollab: function (e) { return e.nbCollab; },
    interne: function (e) { return e.interne; },
    at: function (e) { return e.at; },
    total: function (e) { return e.total; },
    derniereSaisie: function (e) { return e.line.derniereSaisie || 0; },
  };

  function renderProjetTable(lines) {
    projetTableRows = lines;
    var thead = document.querySelector("#projet-table thead");
    var tbody = document.querySelector("#projet-table tbody");
    thead.innerHTML = "<tr>" + sortHeaderCell(PROJET_TABLE_COLS, projetTableSort, "sort-projet") + "</tr>";

    var searchActive = normalizeSearchText(projetSearchTerm) !== "";
    var filteredLines = searchActive ? lines.filter(function (l) { return projetSearchMatches(l.line); }) : lines;
    updateProjetSearchCount(searchActive, filteredLines.length);

    if (lines.length === 0) {
      tbody.innerHTML = '<tr><td colspan="' + PROJET_TABLE_COLS.length + '" class="empty-state">Aucun projet pour cette sélection.</td></tr>';
      return;
    }
    if (searchActive && filteredLines.length === 0) {
      tbody.innerHTML = '<tr><td colspan="' + PROJET_TABLE_COLS.length + '" class="empty-state">Aucun projet trouvé.</td></tr>';
      return;
    }

    // Regroupement par CDV (ordre numerique croissant 1-9, puis regroupements
    // transverses, puis "Sans CDV") : reutilise projetCdvOptions(), seule
    // source de verite pour cet ordre (deja partagee avec le sélecteur de
    // premier niveau de la vue). En mode recherche, seuls les groupes
    // contenant au moins un projet correspondant subsistent (byGroup est
    // construit sur filteredLines, pas lines).
    var byGroup = new Map();
    filteredLines.forEach(function (l) {
      var key = l.line.parent || PROJET_SANS_CDV;
      if (!byGroup.has(key)) byGroup.set(key, []);
      byGroup.get(key).push(l);
    });
    var groupOrder = projetCdvOptions().filter(function (o) { return o.value !== "all" && byGroup.has(o.value); });

    tbody.innerHTML = groupOrder.map(function (o) {
      var groupLines = sortGroups(byGroup.get(o.value), projetTableSort, PROJET_TABLE_GETTERS);
      // Repliees par defaut (Set vide au chargement) ; toujours depliees
      // pendant une recherche active, sans modifier l'etat manuel stocke.
      var isOpen = searchActive || projetExpandedGroups.has(o.value);
      var groupJH = sumJH(groupLines.map(function (l) { return { jhInterne: l.interne, jhAt: l.at }; }));
      // Nominatif, jamais calcule/affiche en version publique.
      var groupCollab = PUBLIC_MODE ? 0 : projetGroupCollabCount(groupLines, projetMonthFilter, projetPoleFilter);

      // Fond d'en-tete = la couleur PROPRE de ce regroupement (voir
      // groupAccentAttrs, meme reference que partout ailleurs sur le
      // site/PPT, cf. CLAUDE.md) ; "Sans CDV" garde le fond beige clair
      // generique. Le swatch reprend cette meme couleur de reference (pas le
      // texte de la ligne : desormais toujours fonce depuis le passage a une
      // palette CDV pale, ce qui rendrait le carre uniformement noir quelle
      // que soit la CDV) avec un liseré noir fin pour rester visible/detache
      // sur un fond de la meme teinte pale.
      var accent = groupAccentAttrs(o.value);
      var swatchColor = accent.color || COLOR_MUTED;
      // Le libelle de regroupement (potentiellement long, ex. noms de CDV)
      // s'etend desormais sur "Code" + "Projet" (colspan=2) plutot que sur la
      // seule colonne "Code" : la sinon, son contenu forcerait cette colonne
      // a sa largeur (l'algorithme de mise en page auto du tableau dimensionne
      // chaque colonne sur son contenu le plus large, toutes lignes confondues,
      // y compris les lignes d'en-tete de regroupement) et empecherait tout
      // resserrement entre "Code" et "Projet" sur les lignes projet.
      var header = '<tr class="projet-group-header' + accent.className +
        (isOpen ? " tree-row--open" : "") + '"' + accent.style + ' data-toggle="group" data-key="' + escapeHtml(o.value) + '">' +
        '<td colspan="2"><span class="tree-toggle">▸</span><span class="legend-swatch" style="background:' + swatchColor +
        ";border:1px solid #000\"></span>" + escapeHtml(o.label) + "</td>" +
        '<td class="muted">' + fmtInt(groupLines.length) + " projet(s)</td>" +
        (PUBLIC_MODE ? "" : '<td class="num">' + fmtInt(groupCollab) + "</td>") +
        "<td>—</td>" +
        '<td class="num">' + fmt(groupJH.total) + "</td>" +
        '<td class="num">' + fmt(groupJH.interne) + "</td>" +
        '<td class="num">' + fmt(groupJH.at) + "</td>" +
        "<td>—</td>" +
        "</tr>";

      if (!isOpen) return header;

      var rows = groupLines.map(function (l) {
        var line = l.line;
        var alert = projetAlertStatus(line);
        var badges = "";
        if (line.classification) badges += '<span class="badge">' + escapeHtml(line.classification) + "</span>";
        if (line.etude) badges += '<span class="badge badge--etude">Étude</span>';
        // Priorite : une ligne sans aucune saisie est ROUGE, jamais orange.
        // Marqueur textuel (pas seulement la couleur) pour l'accessibilite et
        // pour l'export PNG en niveaux de gris.
        if (alert === "sans-saisie") badges += '<span class="badge badge--alert">Sans saisie</span>';
        else if (alert === "inactif") badges += '<span class="badge badge--alert-warning">Inactif &gt; 3 mois</span>';

        var derniereSaisieLabel = line.derniereSaisie ? (MONTH_NAMES[line.derniereSaisie] || ("Mois " + line.derniereSaisie)) : "—";
        var rowClass = alert === "sans-saisie" ? "row-alert--danger" : (alert === "inactif" ? "row-alert--warning" : "");
        var codeCell = searchActive ? highlightMatch(line.code || "—", projetSearchTerm) : escapeHtml(line.code || "—");
        var nomCell = searchActive ? highlightMatch(line.nom || "", projetSearchTerm) : escapeHtml(line.nom);

        // Ligne projet cliquable (chevron + accordeon, meme principe que les
        // en-tetes de groupe CDV juste au-dessus) : deplie sous elle la liste
        // des collaborateurs ayant saisi sur ce projet (voir
        // buildProjetCollabDetailHtml). Cle = groupKey (jamais line.code, qui
        // peut etre null pour les lignes OPESEC sans code). Nominatif : ni
        // chevron ni depliage en version publique - ligne statique.
        var projKey = line.groupKey;
        var isProjOpen = !PUBLIC_MODE && projetExpandedProjects.has(projKey);
        var projRowClass = (rowClass + (isProjOpen ? " tree-row--open" : "")).trim();
        var projToggleAttrs = PUBLIC_MODE ? "" : ' data-toggle="projet" data-key="' + escapeHtml(projKey) + '"';
        var projChevron = PUBLIC_MODE ? "" : '<span class="tree-toggle">▸</span>';

        var projRow = '<tr class="' + projRowClass + '"' + projToggleAttrs + '>' +
          "<td>" + projChevron + codeCell + "</td>" +
          "<td>" + nomCell + "</td>" +
          "<td>" + escapeHtml(line.objetCout || "") + "</td>" +
          (PUBLIC_MODE ? "" : '<td class="num">' + fmtInt(l.nbCollab) + "</td>") +
          "<td>" + badges + "</td>" +
          '<td class="num">' + fmt(l.total) + "</td>" +
          '<td class="num">' + fmt(l.interne) + "</td>" +
          '<td class="num">' + fmt(l.at) + "</td>" +
          "<td>" + escapeHtml(derniereSaisieLabel) + "</td>" +
          "</tr>";

        if (isProjOpen) projRow += buildProjetCollabDetailHtml(l, projetMonthFilter, projetPoleFilter);
        return projRow;
      }).join("");

      return header + rows;
    }).join("");

    wireProjetTableEvents(thead, tbody, searchActive);
  }

  function wireProjetTableEvents(thead, tbody, searchActive) {
    thead.querySelectorAll("[data-sort-projet]").forEach(function (th) {
      th.addEventListener("click", function () {
        var col = th.getAttribute("data-sort-projet");
        if (projetTableSort.col === col) {
          projetTableSort.dir = projetTableSort.dir === "asc" ? "desc" : "asc";
        } else {
          projetTableSort.col = col;
          projetTableSort.dir = (col === "code" || col === "nom" || col === "objetCout" || col === "derniereSaisie") ? "asc" : "desc";
        }
        renderProjetTable(projetTableRows);
      });
    });

    // Depliage collaborateurs (niveau projet) : reste actif MEME pendant une
    // recherche, contrairement au depliage des groupes CDV ci-dessous - un
    // projet trouve par la recherche doit pouvoir se deplier comme n'importe
    // quel autre.
    tbody.querySelectorAll('tr[data-toggle="projet"]').forEach(function (tr) {
      tr.addEventListener("click", function () {
        var key = tr.getAttribute("data-key");
        if (projetExpandedProjects.has(key)) projetExpandedProjects.delete(key);
        else projetExpandedProjects.add(key);
        renderProjetTable(projetTableRows);
      });
    });

    // Pendant une recherche, l'etat deplie des GROUPES CDV est force (voir
    // renderProjetTable) et ne doit pas etre modifiable au clic - sinon un
    // clic pendant la recherche resterait applique silencieusement une fois
    // la recherche effacee.
    if (searchActive) return;
    tbody.querySelectorAll('tr[data-toggle="group"]').forEach(function (tr) {
      tr.addEventListener("click", function () {
        var key = tr.getAttribute("data-key");
        if (projetExpandedGroups.has(key)) projetExpandedGroups.delete(key);
        else projetExpandedGroups.add(key);
        renderProjetTable(projetTableRows);
      });
    });
  }

  // ---------- View rendering ----------

  var deptMonthFilter = null; // null = tous les mois (cumulé)
  var deptCdvFilter = "all"; // "all" | "cdv" | "hors-cdv"
  var deptPoleFilter = null; // null = tous les pôles OGUR

  function renderDepartmentView() {
    var poleRows = deptPoleFilter ? allRows.filter(function (r) { return r.poleOgur === deptPoleFilter; }) : allRows;
    var monthRows = filterByMonth(poleRows, deptMonthFilter);
    var parentRows = filterByCdv(monthRows, deptCdvFilter);

    renderStatTiles(document.getElementById("dept-tiles"), monthRows);
    renderMonthlyChart("dept-monthly-chart", poleRows);
    renderParentChart("dept-parent-chart", "dept-parent-chart-wrap", parentRows, navigateToDeptParentRow);
    renderParentTable(parentRows);
    if (!PUBLIC_MODE) renderRankingTable(monthRows);
    renderGroupeActiviteChart("dept-groupe-chart", monthRows);

    var hint = document.getElementById("dept-month-hint");
    if (deptMonthFilter) {
      hint.textContent = "Chiffres du mois sélectionné uniquement (le graphique d'évolution reste sur toute la période).";
    } else {
      hint.textContent = "Chiffres cumulés sur les " + KPI_DATA.months.length + " mois disponibles.";
    }
  }

  // ---------- Vue Prestataire ----------

  // Identification : champ "estPrestataire" calcule cote export
  // (scripts/export_data.py::is_prestataire_row - sous-chaine "prestataire"
  // insensible casse/accents dans Nom, meme mecanisme que
  // is_generic_placeholder_row) - jamais recalcule cote site, reutilise tel
  // quel depuis allRows. Les lignes "Générique" sont deja exclues en amont a
  // l'export, jamais presentes ici (aucun chevauchement observe entre les
  // deux marqueurs au 2026-08-08).
  var prestataireMonthFilter = null; // null = tous les mois (cumulé)
  var prestatairePoleFilter = null; // null = tous les pôles OGUR
  var prestataireCdvFilter = "all"; // "all" | "cdv" | "hors-cdv"

  var prestataireTableSort = { col: "total", dir: "desc" }; // defaut : JH décroissantes
  var prestataireTableRows = [];

  var PRESTATAIRE_TABLE_COLS = [
    { key: "nom", label: "Prestataire", sortable: true },
    { key: "pole", label: "Pôle OGUR", sortable: true },
    { key: "", label: "CDV / rattachement principal", sortable: false },
    { key: "nbProjets", label: "Nombre de projets", sortable: true, num: true },
    { key: "total", label: "JH", sortable: true, num: true },
  ];
  var PRESTATAIRE_TABLE_GETTERS = {
    nom: function (p) { return p.key.toLowerCase(); },
    pole: function (p) { return (p.rows[0].poleOgur || "").toLowerCase(); },
    nbProjets: function (p) { return p.nbProjets; },
    total: function (p) { return p.total; },
  };

  // CDV/rattachement DOMINANT d'un prestataire (celui qui porte le plus de
  // JH parmi ses lignes, sur le perimetre filtre) - groupSum trie deja par
  // total decroissant, le premier groupe est donc le dominant. Reutilise
  // projetParentLabel (Vue Projet) - libelle "CDV N"/Parent brut, deja
  // generique, aucune redefinition necessaire.
  function dominantParentLabel(rows) {
    var byP = groupSum(rows, function (r) { return r.parent; });
    return byP.length ? projetParentLabel(byP[0].key) : null;
  }

  function renderPrestataireTable(rows) {
    prestataireTableRows = rows;
    var thead = document.querySelector("#prestataire-table thead");
    var tbody = document.querySelector("#prestataire-table tbody");
    thead.innerHTML = "<tr>" + sortHeaderCell(PRESTATAIRE_TABLE_COLS, prestataireTableSort, "sort-prestataire") + "</tr>";

    if (rows.length === 0) {
      tbody.innerHTML = '<tr><td colspan="' + PRESTATAIRE_TABLE_COLS.length + '" class="empty-state">Aucun prestataire pour cette sélection.</td></tr>';
      return;
    }

    var prestataires = byCollaborator(rows);
    prestataires.forEach(function (p) {
      // Nombre de PROJETS distincts (type === "Projet", colonne calculee
      // "Code projet" non vide) - meme fonction que la colonne homonyme de
      // la Vue CDV (distinctProjectCount), pas un decompte d'activites.
      p.nbProjets = distinctProjectCount(p.rows);
      p.dominantParent = dominantParentLabel(p.rows);
    });
    var sorted = sortGroups(prestataires, prestataireTableSort, PRESTATAIRE_TABLE_GETTERS);

    // Plus aucun contenu propre sous la ligne : le seul devenir d'un
    // prestataire est sa fiche complete dans la Vue Collaborateur (nom
    // cliquable, fleche de redirection) - pas d'accordeon/depliage ici.
    tbody.innerHTML = sorted.map(function (p) {
      return '<tr>' +
        "<td><button type=\"button\" class=\"name-link\" data-goto-collab=\"" +
        escapeHtml(p.key) + "\" title=\"Ouvrir la fiche collaborateur\">" + escapeHtml(p.key) +
        ' <span class="goto-arrow">→</span></button></td>' +
        "<td>" + escapeHtml(p.rows[0].poleOgur || "—") + "</td>" +
        "<td>" + (p.dominantParent || "—") + "</td>" +
        '<td class="num">' + fmtInt(p.nbProjets) + "</td>" +
        '<td class="num">' + fmt(p.total) + "</td>" +
        "</tr>";
    }).join("");

    wirePrestataireTableEvents(thead, tbody);
  }

  function wirePrestataireTableEvents(thead, tbody) {
    thead.querySelectorAll("[data-sort-prestataire]").forEach(function (th) {
      th.addEventListener("click", function () {
        var col = th.getAttribute("data-sort-prestataire");
        if (prestataireTableSort.col === col) {
          prestataireTableSort.dir = prestataireTableSort.dir === "asc" ? "desc" : "asc";
        } else {
          prestataireTableSort.col = col;
          prestataireTableSort.dir = (col === "nom" || col === "pole") ? "asc" : "desc";
        }
        renderPrestataireTable(prestataireTableRows);
      });
    });

    // Nom cliquable -> fiche collaborateur complete (Vue Collaborateur).
    tbody.querySelectorAll("[data-goto-collab]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        goToCollaboratorFromPrestataire(btn.getAttribute("data-goto-collab"));
      });
    });
  }

  // Croisement prestataire x projet (e) : pour chaque ligne projet
  // (KPI_DATA.projectLines), part des JH prestataires dans son JH total, sur
  // le perimetre filtre (mois/pôle/CDV). Numerateur ET denominateur calcules
  // depuis EXACTEMENT le meme sous-ensemble de lignes brutes
  // (projectRowsByGroupKey[line.groupKey], deja filtrees mois/pole - meme
  // source que le depliage collaborateurs de la Vue Projet) pour rester
  // coherents entre eux (jamais projetLineJH pour le total ici, qui ne sait
  // pas filtrer par pole). Trie par part decroissante pour faire remonter les
  // projets les plus portes par de l'externe.
  function renderPrestataireCroisementTable() {
    var scopedLines = KPI_DATA.projectLines.filter(function (line) {
      if (prestataireCdvFilter === "cdv") return isCDVParent(line.parent);
      if (prestataireCdvFilter === "hors-cdv") return !isCDVParent(line.parent);
      return true;
    });

    var items = scopedLines.map(function (line) {
      var rawRows = (projectRowsByGroupKey[line.groupKey] || []).filter(function (r) {
        if (prestataireMonthFilter && r.mois !== prestataireMonthFilter) return false;
        if (prestatairePoleFilter && r.poleOgur !== prestatairePoleFilter) return false;
        return true;
      });
      var total = round2(sumJH(rawRows).total);
      var prestataireJH = round2(sumJH(rawRows.filter(function (r) { return r.estPrestataire; })).total);
      return {
        line: line, total: total, prestataireJH: prestataireJH,
        pctPrestataire: total > 0 ? (prestataireJH / total) * 100 : 0,
      };
    }).filter(function (it) { return it.total > 0; });

    items.sort(function (a, b) { return b.pctPrestataire - a.pctPrestataire; });

    var tbody = document.querySelector("#prestataire-croisement-table tbody");
    if (items.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" class="empty-state">Aucun projet pour cette sélection.</td></tr>';
      return;
    }
    // Colonnes "Projet"/"CDV / rattachement" tronquees (ellipsis CSS,
    // #prestataire-croisement-table td.truncate) avec le libelle complet en
    // infobulle (title) - largeur des autres colonnes reduite au strict
    // necessaire (voir style.css).
    tbody.innerHTML = items.map(function (it) {
      var line = it.line;
      var parentLabel = projetParentLabel(line.parent) || "—";
      return "<tr>" +
        "<td>" + (line.code ? escapeHtml(line.code) : "—") + "</td>" +
        '<td class="truncate" title="' + escapeHtml(line.nom) + '">' + escapeHtml(line.nom) + "</td>" +
        '<td class="truncate" title="' + escapeHtml(parentLabel) + '">' + escapeHtml(parentLabel) + "</td>" +
        '<td class="num">' + fmt(it.total) + "</td>" +
        '<td class="num">' + fmt(it.prestataireJH) + "</td>" +
        '<td class="num">' + Math.round(it.pctPrestataire) + " %</td>" +
        "</tr>";
    }).join("");
  }

  // Repartition par CDV (Vue Prestataire) : une barre par regroupement (CDV
  // ou transverse), coloree par sa couleur de reference (groupReferenceColor,
  // qui pour une CDV renvoie cdvLineColor - EXACTEMENT la meme source que le
  // tableau "Detail par regroupement (Parent)" de la Vue Departement,
  // deptGroupAccentAttrs, jamais une palette locale redefinie ici) plutot que
  // le decoupage interne/AT generique de renderParentChart : le JH
  // prestataire est exclusivement du JH AT par construction (voir
  // "Identification des prestataires"), un decoupage interne/AT serait donc
  // toujours degenere (100% AT) et sans interet visuel sur cette vue.
  function renderPrestataireCdvChart(canvasId, wrapId, rows) {
    destroyChart(canvasId);
    var data = byParent(rows).filter(function (d) { return d.total > 0; });
    var wrap = document.getElementById(wrapId);
    wrap.style.height = Math.max(260, data.length * 30 + 40) + "px";
    var colors = data.map(function (d) { return groupReferenceColor(d.key) || COLOR_MUTED; });
    var canvas = document.getElementById(canvasId);
    chartRegistry[canvasId] = new Chart(canvas, {
      type: "bar",
      data: {
        labels: data.map(function (d) { return d.key; }),
        datasets: [
          {
            label: "JH",
            data: data.map(function (d) { return round2(d.total); }),
            backgroundColor: colors,
            borderColor: getCssVar("--surface-1"),
            borderWidth: 2,
            borderRadius: 4,
            maxBarThickness: 20,
            datalabels: barDatalabelsOptions(data.length),
          },
        ],
      },
      plugins: [ChartDataLabels],
      options: {
        indexAxis: "y",
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: function (ctx) { return fmt(ctx.parsed.x) + " JH"; },
            },
          },
        },
        scales: {
          x: {
            beginAtZero: true,
            grid: { color: COLOR_GRIDLINE },
            ticks: { color: COLOR_MUTED },
            title: { display: true, text: "Jours (JH)", color: COLOR_MUTED },
          },
          y: { grid: { display: false }, ticks: { color: COLOR_MUTED } },
        },
      },
    });
  }

  function renderPrestataireView() {
    var baseRows = allRows.filter(function (r) { return r.estPrestataire; });
    var monthRows = filterByMonth(baseRows, prestataireMonthFilter);
    if (prestatairePoleFilter) monthRows = monthRows.filter(function (r) { return r.poleOgur === prestatairePoleFilter; });
    var rows = filterByCdv(monthRows, prestataireCdvFilter);

    var s = sumJH(rows);
    var nbPrestataires = new Set(rows.map(function (r) { return r.nom; })).size;

    // "Projets suivis" (deux valeurs cote a cote, meme composant que la
    // tuile homonyme de la Vue Collaborateur) : projets distincts
    // (type === "Projet", meme regle que distinctProjectCount) et JH total
    // sur ces seuls projets, sur le meme perimetre filtre.
    var nbProjets = distinctProjectCount(rows);
    var projJH = sumJH(rows.filter(function (r) { return r.type === "Projet"; })).total;

    // Total departement sur le MEME perimetre mois/pole/CDV mais TOUS
    // collaborateurs confondus (pas seulement les prestataires), pour situer
    // la part de charge portee par l'externe - meme principe que "Part AT"
    // de la Vue Département.
    var deptScopeRows = filterByMonth(allRows, prestataireMonthFilter);
    if (prestatairePoleFilter) deptScopeRows = deptScopeRows.filter(function (r) { return r.poleOgur === prestatairePoleFilter; });
    deptScopeRows = filterByCdv(deptScopeRows, prestataireCdvFilter);
    var deptTotal = sumJH(deptScopeRows).total;

    var tiles = [
      { label: "Prestataires distincts", value: fmtInt(nbPrestataires), cls: "" },
      { label: "Total JH", value: fmt(s.total), cls: "" },
      {
        label: "Projets suivis",
        value: fmtInt(nbProjets) + '<span class="stat-tile-value-sub"> • ' + fmt(projJH) + " JH</span>",
        cls: "",
      },
      { label: "Part du département", value: pct(s.total, deptTotal), cls: "" },
    ];
    document.getElementById("prestataire-tiles").innerHTML = tiles.map(function (t) {
      return '<div class="stat-tile"><p class="stat-tile-label">' + escapeHtml(t.label) +
        '</p><p class="stat-tile-value ' + (t.cls || "") + '">' + t.value + "</p></div>";
    }).join("");

    // c) Répartition par CDV (ordre numérique croissant, couleurs de
    // référence CDV - voir renderPrestataireCdvChart) et par groupe
    // d'activité - ce dernier reutilise directement la fonction de rendu de
    // la Vue Département, restreinte aux lignes prestataires deja filtrees.
    renderPrestataireCdvChart("prestataire-cdv-chart", "prestataire-cdv-chart-wrap", rows);
    renderGroupeActiviteChart("prestataire-groupe-chart", rows);
    renderProjetsRepartitionChart("prestataire-projets-chart", rows, "Vue Prestataire");

    // d) Évolution mensuelle depuis janvier - toujours tous les mois (comme
    // le graphique d'évolution des autres vues), mais respecte pôle/CDV.
    var evolRows = filterByCdv(
      prestatairePoleFilter ? baseRows.filter(function (r) { return r.poleOgur === prestatairePoleFilter; }) : baseRows,
      prestataireCdvFilter
    );
    renderMonthlyChart("prestataire-evolution-chart", evolRows);

    // a) Tableau principal
    renderPrestataireTable(rows);

    // Controle de cohérence : somme des JH du tableau (un prestataire = une
    // ligne) doit egaler le total JH affiche sur le KPI, sur le meme filtre -
    // recalcul independant (byCollaborator, comme le tableau, mais appele
    // separement ici) pour detecter toute regression future.
    var sommeTableau = round2(byCollaborator(rows).reduce(function (sum, p) { return sum + p.total; }, 0));
    var totalKpi = round2(s.total);
    if (Math.abs(sommeTableau - totalKpi) > 0.01) {
      console.error("Vue Prestataire : incohérence - somme des JH du tableau (" + sommeTableau +
        ") différente du total JH affiché sur le KPI (" + totalKpi + ").");
    }

    // e) Croisement prestataire x projet
    renderPrestataireCroisementTable();

    var hint = document.getElementById("prestataire-month-hint");
    hint.textContent = prestataireMonthFilter
      ? "Chiffres du mois sélectionné uniquement (l'évolution mensuelle reste sur toute la période)."
      : "Chiffres cumulés sur les " + KPI_DATA.months.length + " mois disponibles.";
  }

  // ---------- Vue Collaborateur : niveaux Pôle OGUR > Collaborateur ----------

  var collabMonthFilter = null; // null = tous les mois (cumulé)
  var collabCdvFilter = "all"; // "all" | "cdv" | "hors-cdv"
  var collabSelectedPole = null; // null = niveau 1 (liste des pôles)
  var collabSelectedNom = null; // null = niveau 1 ou 1-selectionne (pas encore de collaborateur)

  // Vrai uniquement si la fiche actuellement affichee a ete ouverte depuis la
  // Vue Prestataire (goToCollaboratorFromPrestataire) - remis a false par
  // TOUTE autre navigation Vue Collaborateur (goToPole/goToPoleCollaborator/
  // goToCollaborator generique/fil d'ariane), pour que le bouton "Retour à la
  // vue Prestataire" ne reste jamais affiche apres une navigation normale.
  var collabCameFromPrestataire = false;

  function renderCollabSection() {
    var rows = filterByCdv(filterByMonth(allRows, collabMonthFilter), collabCdvFilter);

    document.getElementById("collab-level-poles").classList.toggle("active", !collabSelectedPole);
    document.getElementById("collab-level-pole").classList.toggle("active", !!collabSelectedPole && !collabSelectedNom);
    document.getElementById("collab-level-detail").classList.toggle("active", !!collabSelectedNom);

    renderCollabBreadcrumb();

    if (!collabSelectedPole) {
      renderCollabPolesLevel(rows);
    } else if (!collabSelectedNom) {
      renderCollabPoleLevel(collabSelectedPole, rows);
    } else {
      renderCollabDetailLevel(collabSelectedNom, rows);
    }

    var hint = document.getElementById("collab-month-hint");
    hint.textContent = collabMonthFilter
      ? "Chiffres du mois sélectionné uniquement (l'évolution mensuelle d'un collaborateur reste sur toute la période)."
      : "Chiffres cumulés sur les " + KPI_DATA.months.length + " mois disponibles.";

    // Comme showView(), mais pour un changement de niveau a l'interieur de la
    // meme vue (les .collab-level masques ont des canvas de taille nulle).
    requestAnimationFrame(function () {
      document.querySelectorAll("#view-collab canvas").forEach(function (canvas) {
        var chart = chartRegistry[canvas.id];
        if (chart) chart.resize();
      });
    });
  }

  function renderCollabBreadcrumb() {
    var parts = ['<button type="button" class="breadcrumb-item" data-nav="poles">Tous les pôles</button>'];
    if (collabSelectedPole) {
      parts.push('<span class="breadcrumb-sep">›</span>');
      if (collabSelectedNom) {
        parts.push('<button type="button" class="breadcrumb-item" data-nav="pole">' + escapeHtml(collabSelectedPole) + "</button>");
      } else {
        parts.push('<span class="breadcrumb-item breadcrumb-item--current">' + escapeHtml(collabSelectedPole) + "</span>");
      }
    }
    if (collabSelectedNom) {
      parts.push('<span class="breadcrumb-sep">›</span>');
      parts.push('<span class="breadcrumb-item breadcrumb-item--current">' + escapeHtml(collabSelectedNom) + "</span>");
    }
    document.getElementById("collab-breadcrumb").innerHTML = parts.join("");
  }

  // Niveau 1 : tous les pôles OGUR, ordre croissant de code (jamais par volume).
  function renderCollabPolesLevel(rows) {
    var groups = byPole(rows).filter(function (g) { return g.total > 0; });
    var s = sumJH(rows);
    var nbCollab = new Set(rows.map(function (r) { return r.nom; })).size;

    var tiles = [
      { label: "Total JH", value: fmt(s.total), cls: "" },
      { label: "JH interne", value: fmt(s.interne), cls: "series-interne" },
      { label: "JH AT", value: fmt(s.at), cls: "series-at" },
      { label: "Collaborateurs", value: fmtInt(nbCollab), cls: "" },
      { label: "Pôles OGUR", value: fmtInt(groups.length), cls: "" },
    ];
    document.getElementById("collab-poles-tiles").innerHTML = tiles.map(function (t) {
      return '<div class="stat-tile"><p class="stat-tile-label">' + escapeHtml(t.label) +
        '</p><p class="stat-tile-value ' + (t.cls || "") + '">' + t.value + "</p></div>";
    }).join("");

    renderGroupedBarChart("collab-poles-chart", "collab-poles-chart-wrap", groups);

    var tbody = document.querySelector("#collab-poles-table tbody");
    if (groups.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" class="empty-state">Aucune donnée pour cette sélection.</td></tr>';
      return;
    }
    tbody.innerHTML = groups.map(function (g) {
      var nb = new Set(g.rows.map(function (r) { return r.nom; })).size;
      return '<tr data-pole="' + escapeHtml(g.key) + '">' +
        "<td>" + escapeHtml(g.key) + "</td>" +
        '<td class="num">' + fmtInt(nb) + "</td>" +
        '<td class="num">' + fmt(g.interne) + "</td>" +
        '<td class="num">' + fmt(g.at) + "</td>" +
        '<td class="num">' + fmt(g.total) + "</td>" +
        "</tr>";
    }).join("");
    tbody.querySelectorAll("tr[data-pole]").forEach(function (tr) {
      tr.addEventListener("click", function () { goToPole(tr.getAttribute("data-pole")); });
    });
  }

  // Niveau 1 sélectionné : détail du pôle (répartition Parent/CDV) + ses collaborateurs.
  function renderCollabPoleLevel(pole, rows) {
    var poleRows = rows.filter(function (r) { return poleByCollaborator[r.nom] === pole; });
    var s = sumJH(poleRows);
    var collabs = byCollaborator(poleRows);

    var tiles = [
      { label: "Total JH", value: fmt(s.total), cls: "" },
      { label: "JH interne", value: fmt(s.interne), cls: "series-interne" },
      { label: "JH AT", value: fmt(s.at), cls: "series-at" },
      { label: "Collaborateurs", value: fmtInt(collabs.length), cls: "" },
    ];
    document.getElementById("collab-pole-tiles").innerHTML = tiles.map(function (t) {
      return '<div class="stat-tile"><p class="stat-tile-label">' + escapeHtml(t.label) +
        '</p><p class="stat-tile-value ' + (t.cls || "") + '">' + t.value + "</p></div>";
    }).join("");

    renderParentChart("collab-pole-parent-chart", "collab-pole-parent-chart-wrap", poleRows);

    var tbody = document.querySelector("#collab-pole-collabs-table tbody");
    if (collabs.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" class="empty-state">Aucun collaborateur pour cette sélection.</td></tr>';
      return;
    }
    renderCollaboratorRankingRows(tbody, collabs, goToPoleCollaborator);
  }

  // Repartition d'un ensemble de lignes entre PROJETS (type === "Projet",
  // colonne calculee "Code projet" non vide, hors "Activités Post Projets"),
  // ACTIVITÉS PROJETS TERMINÉS (isPostProjetRow - categorie a part depuis le
  // 2026-09-03, voir CLAUDE.md) et AUTRES ACTIVITÉS (le reste), sur le
  // perimetre deja filtre passe par l'appelant. Camembert (3 parts) : meme
  // composant que les autres camemberts du site (pieDatalabelsOptions affiche
  // deja valeur + pourcentage sur chaque part). Partagee par la Vue
  // Collaborateur (`rows` = les lignes d'UN collaborateur) et la Vue
  // Prestataire (`rows` = toutes les lignes prestataire filtrees) - jamais
  // dupliquee ; `contextLabel` identifie l'appelant dans le message d'erreur
  // de cohérence uniquement.
  function renderProjetsRepartitionChart(canvasId, rows, contextLabel) {
    destroyChart(canvasId);
    var projetRows = rows.filter(function (r) { return !isPostProjetRow(r) && r.type === "Projet"; });
    var projetTermineRows = rows.filter(isPostProjetRow);
    var autresRows = rows.filter(function (r) { return !isPostProjetRow(r) && r.type !== "Projet"; });
    var projetJH = round2(sumJH(projetRows).total);
    var projetTermineJH = round2(sumJH(projetTermineRows).total);
    var autresJH = round2(sumJH(autresRows).total);
    var total = round2(projetJH + projetTermineJH + autresJH);

    // Coherence : les trois parts doivent reconstituer exactement le total JH
    // du perimetre (rows exclut deja "Générique", filtre en amont des
    // l'export) - signale tout ecart reel.
    var totalCheck = round2(sumJH(rows).total);
    if (Math.abs(total - totalCheck) > 0.01) {
      console.error(contextLabel + " : incohérence répartition Projets/Activités projets terminés/Autres activités - " +
        "somme des trois parts (" + total + " JH) différente du total JH (" + totalCheck + " JH).");
    }

    var colors = [getCssVar("--series-projets"), getCssVar("--series-projets-termines"), getCssVar("--series-autres-activites")];
    var surface = getCssVar("--surface-1");

    var canvas = document.getElementById(canvasId);
    chartRegistry[canvasId] = new Chart(canvas, {
      type: "doughnut",
      data: {
        labels: ["Projets", "Activités projets terminés", "Autres activités"],
        datasets: [{
          data: [projetJH, projetTermineJH, autresJH],
          backgroundColor: colors,
          borderColor: [surface, surface, surface],
          borderWidth: 2,
        }],
      },
      plugins: [ChartDataLabels],
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: {
          legend: { position: "bottom", labels: { color: COLOR_TEXT, boxWidth: 10, boxHeight: 10 } },
          tooltip: {
            callbacks: {
              label: function (ctx) { return ctx.label + " : " + fmt(ctx.parsed) + " JH (" + pct(ctx.parsed, total) + ")"; },
            },
          },
          datalabels: pieDatalabelsOptions(colors, total),
        },
      },
    });
  }

  var collabProjetsOpen = false;
  var collabAutresActivitesOpen = false;
  var collabProjetTermineOpen = false;

  // Panneau deplie du KPI "Nombre de projets" (Vue Collaborateur) : projets
  // distincts du collaborateur (type === "Projet", meme regle que
  // distinctProjectCount deja utilisee pour le chiffre affiche sur la tuile -
  // jamais un second perimetre de filtrage divergent), regroupes par CDV/
  // rattachement - CDV en ordre numerique croissant, puis regroupements
  // transverses (compareCdvOrder, meme ordre que le tableau "Details des
  // projets" de la Vue Projet), puis "Sans CDV" en dernier. Chaque groupe
  // reste trie par JH decroissant (byActivite trie deja globalement par
  // total decroissant ; une repartition stable par Parent preserve cet ordre
  // a l'interieur de chaque groupe). Reutilise renderKpiDetailPanel (meme
  // composant que les tuiles cliquables de la Vue Projet), via son parametre
  // `groupBy` - pas de rowDrilldown ici, on est deja au niveau d'UN
  // collaborateur, il n'y a rien de plus a deplier sous un projet.
  function renderCollabProjetsDetail(rows, nbProjets) {
    var projetRows = rows.filter(function (r) { return r.type === "Projet"; });
    var projects = byActivite(projetRows);

    // Detail mensuel coherent avec le filtre actif (un seul mois si filtre,
    // tous les mois sinon) - le nombre de colonnes variant, le thead est
    // reconstruit ici (renderKpiDetailPanel ne touche jamais le thead, voir
    // son commentaire : colonnes normalement statiques dans index.html).
    var monthsToShow = collabMonthFilter ? [collabMonthFilter] : KPI_DATA.months;
    var thead = document.querySelector("#collab-projets-table thead");
    if (thead) {
      var monthHeaders = monthsToShow.map(function (m) {
        return '<th class="num">' + escapeHtml(MONTH_NAMES[m] || ("M" + m)) + "</th>";
      }).join("");
      thead.innerHTML = "<tr><th>Code</th><th>Projet</th><th class=\"num\">JH</th>" + monthHeaders + "</tr>";
    }

    var columns = [
      { value: function (p) { return projectCode(p.key); } },
      { value: function (p) { var code = projectCode(p.key); return code ? p.key.slice(code.length).trim() : p.key; } },
      { value: function (p) { return fmt(p.total); }, num: true },
    ].concat(monthsToShow.map(function (m) {
      return {
        value: function (p) {
          var t = sumJH(p.rows.filter(function (r) { return r.mois === m; })).total;
          return t ? fmt(t) : "–";
        },
        num: true,
      };
    }));

    renderKpiDetailPanel(
      "collab-projets-card", "collab-projets-table",
      collabProjetsOpen, "Nombre de projets", nbProjets, projects,
      columns, undefined,
      function (groupRows) {
        var byParentMap = new Map();
        groupRows.forEach(function (p) {
          var key = p.rows[0].parent || null;
          if (!byParentMap.has(key)) byParentMap.set(key, []);
          byParentMap.get(key).push(p);
        });
        var keys = Array.from(byParentMap.keys()).filter(function (k) { return k !== null; }).sort(compareCdvOrder);
        if (byParentMap.has(null)) keys.push(null);
        return keys.map(function (key) {
          return {
            label: key ? projetParentLabel(key) : "Sans CDV",
            accent: key ? groupAccentAttrs(key) : null,
            rows: byParentMap.get(key),
          };
        });
      }
    );
  }

  // Panneau deplie du KPI "Autres activités" (Vue Collaborateur) : lignes du
  // collaborateur SANS code projet ET hors "Activités Post Projets" (categorie
  // a part depuis la decision du 2026-09-03 - voir isPostProjetRow/
  // renderCollabProjetTermineDetail ci-dessous), une ligne par activite
  // distincte, triee par JH decroissant (ordre par defaut de groupSum/
  // byActivite). Liste plate avec le regroupement (Parent/CDV) en COLONNE
  // (contrairement a "Nombre de projets", pas de groupBy ici) - pas de niveau 2 :
  // on est deja au niveau d'UN collaborateur, rien de plus a deplier en dessous.
  // Trois categories PROJETS/ACTIVITÉS PROJETS TERMINÉS/AUTRES ACTIVITÉS sont
  // desormais EXCLUSIVES (voir renderCollabDetailLevel, controle de coherence).
  function renderCollabAutresActivitesDetail(rows, nbActivites, totalJH) {
    var autresRows = rows.filter(function (r) { return !isPostProjetRow(r) && r.type !== "Projet"; });
    var activites = byActivite(autresRows);

    // Controle de cohérence strict : le total JH affiché sur la tuile
    // (totalJH, somme directe sur autresRows) doit égaler la somme des JH de
    // chaque activité listée (déjà regroupées par activité distincte ici) -
    // deux calculs indépendants sur les mêmes lignes brutes, signale tout
    // écart plutôt que de l'arrondir/l'ignorer (même principe que "Études",
    // Vue Projet).
    var sumActivitesJH = round2(activites.reduce(function (s, a) { return s + a.total; }, 0));
    if (Math.abs(sumActivitesJH - round2(totalJH)) > 0.01) {
      console.error("Vue Collaborateur : incohérence \"Autres activités\" - total JH affiché sur la tuile (" +
        round2(totalJH) + ") différent de la somme des JH de la liste (" + sumActivitesJH + ").");
    }

    // Detail mensuel coherent avec le filtre actif (un seul mois si filtre,
    // tous les mois sinon) - thead reconstruit ici, meme principe que
    // renderCollabProjetsDetail juste au-dessus.
    var monthsToShow = collabMonthFilter ? [collabMonthFilter] : KPI_DATA.months;
    var thead = document.querySelector("#collab-autres-activites-table thead");
    if (thead) {
      var monthHeaders = monthsToShow.map(function (m) {
        return '<th class="num">' + escapeHtml(MONTH_NAMES[m] || ("M" + m)) + "</th>";
      }).join("");
      thead.innerHTML = "<tr><th>Activité</th><th>Regroupement (CDV / rattachement)</th><th class=\"num\">JH</th>" + monthHeaders + "</tr>";
    }

    var columns = [
      { value: function (a) { return a.key; } },
      { value: function (a) { return projetParentLabel(a.rows[0].parent); } },
      { value: function (a) { return fmt(a.total); }, num: true },
    ].concat(monthsToShow.map(function (m) {
      return {
        value: function (a) {
          var t = sumJH(a.rows.filter(function (r) { return r.mois === m; })).total;
          return t ? fmt(t) : "–";
        },
        num: true,
      };
    }));

    renderKpiDetailPanel(
      "collab-autres-activites-card", "collab-autres-activites-table",
      collabAutresActivitesOpen, "Autres activités", nbActivites, activites,
      columns
    );
  }

  // Panneau deplie du KPI "Activités projets terminés" (Vue Collaborateur) :
  // lignes "Activités Post Projets" (isPostProjetRow, categorie a part depuis
  // le 2026-09-03 - suivi de securite post-cloture, ex. "Terminé_Pxx-xxx ..." -
  // voir CLAUDE.md), meme structure/composant que "Autres activités" ci-dessus
  // (liste plate, regroupement en colonne, triee JH decroissant, pas de
  // niveau 2).
  function renderCollabProjetTermineDetail(rows, nbLignes, totalJH) {
    var projetTermineRows = rows.filter(isPostProjetRow);
    var activites = byActivite(projetTermineRows);

    // Controle de cohérence strict, meme principe que "Autres activités".
    var sumActivitesJH = round2(activites.reduce(function (s, a) { return s + a.total; }, 0));
    if (Math.abs(sumActivitesJH - round2(totalJH)) > 0.01) {
      console.error("Vue Collaborateur : incohérence \"Activités projets terminés\" - total JH affiché sur la tuile (" +
        round2(totalJH) + ") différent de la somme des JH de la liste (" + sumActivitesJH + ").");
    }

    var monthsToShow = collabMonthFilter ? [collabMonthFilter] : KPI_DATA.months;
    var thead = document.querySelector("#collab-projet-termine-table thead");
    if (thead) {
      var monthHeaders = monthsToShow.map(function (m) {
        return '<th class="num">' + escapeHtml(MONTH_NAMES[m] || ("M" + m)) + "</th>";
      }).join("");
      thead.innerHTML = "<tr><th>Activité</th><th>Regroupement (CDV / rattachement)</th><th class=\"num\">JH</th>" + monthHeaders + "</tr>";
    }

    var columns = [
      { value: function (a) { return a.key; } },
      { value: function (a) { return projetParentLabel(a.rows[0].parent); } },
      { value: function (a) { return fmt(a.total); }, num: true },
    ].concat(monthsToShow.map(function (m) {
      return {
        value: function (a) {
          var t = sumJH(a.rows.filter(function (r) { return r.mois === m; })).total;
          return t ? fmt(t) : "–";
        },
        num: true,
      };
    }));

    renderKpiDetailPanel(
      "collab-projet-termine-card", "collab-projet-termine-table",
      collabProjetTermineOpen, "Activités projets terminés", nbLignes, activites,
      columns
    );
  }

  // Niveau 2 : detail complet d'un collaborateur (comme avant la restructuration).
  function renderCollabDetailLevel(nom, filteredRows) {
    var rows = filteredRows.filter(function (r) { return r.nom === nom; });
    // L'evolution mensuelle reste sur toute la periode/tous regroupements,
    // comme le graphique d'evolution de la Vue Département.
    var allNomRows = allRows.filter(function (r) { return r.nom === nom; });

    var backBtn = document.getElementById("collab-back-to-prestataire-btn");
    if (backBtn) backBtn.hidden = !collabCameFromPrestataire;

    // Classification EXCLUSIVE en 3 categories (decision du 2026-09-03, voir
    // CLAUDE.md "Activités projets terminés") : PROJETS (code projet non
    // vide, hors Activités Post Projets), ACTIVITÉS PROJETS TERMINÉS
    // (isPostProjetRow, priorite sur PROJETS - aucun chevauchement observe a
    // ce jour mais la priorite reste explicite), AUTRES ACTIVITÉS (le reste).
    // "Nombre de projets" (deux valeurs cote a cote, meme composant que la
    // tuile "Études" de la Vue Projet) remplace ici "Regroupements (Parent)".
    var collabProjectRows = rows.filter(function (r) { return !isPostProjetRow(r) && r.type === "Projet"; });
    var collabNbProjets = new Set(collabProjectRows.map(function (r) { return r.activite; })).size;
    var collabProjectsJH = sumJH(collabProjectRows).total;

    // "Activités projets terminés" (meme composant) : lignes "Activités Post
    // Projets" (categorie a part, plus comptees comme projets ni comme
    // autres activites - voir isPostProjetRow).
    var collabProjetTermineRows = rows.filter(isPostProjetRow);
    var collabNbProjetTermine = new Set(collabProjetTermineRows.map(function (r) { return r.activite; })).size;
    var collabProjetTermineJH = sumJH(collabProjetTermineRows).total;

    // "Autres activités" (meme composant) remplace ici "Activités / projets" :
    // le reste (ni PROJETS ni ACTIVITÉS PROJETS TERMINÉS).
    var collabAutresActivitesRows = rows.filter(function (r) { return !isPostProjetRow(r) && r.type !== "Projet"; });
    var collabNbAutresActivites = new Set(collabAutresActivitesRows.map(function (r) { return r.activite; })).size;
    var collabAutresActivitesJH = sumJH(collabAutresActivitesRows).total;

    // Controle de cohérence : les 3 categories doivent reconstituer
    // exactement l'ensemble des lignes du collaborateur (hors "Générique",
    // deja exclues de allRows a l'export) - aucune ligne comptee deux fois ni
    // oubliee. Signale tout ecart plutot que de l'ignorer.
    var sommeLignes = collabProjectRows.length + collabProjetTermineRows.length + collabAutresActivitesRows.length;
    if (sommeLignes !== rows.length) {
      console.error("Vue Collaborateur : incohérence de partition - Projets (" + collabProjectRows.length +
        ") + Activités projets terminés (" + collabProjetTermineRows.length + ") + Autres activités (" +
        collabAutresActivitesRows.length + ") = " + sommeLignes + " ligne(s) différent du total (" + rows.length + ").");
    }
    var sommeJH = round2(collabProjectsJH + collabProjetTermineJH + collabAutresActivitesJH);
    var totalJH = round2(sumJH(rows).total);
    if (Math.abs(sommeJH - totalJH) > 0.01) {
      console.error("Vue Collaborateur : incohérence de partition JH - Projets (" + fmt(collabProjectsJH) +
        ") + Activités projets terminés (" + fmt(collabProjetTermineJH) + ") + Autres activités (" +
        fmt(collabAutresActivitesJH) + ") = " + fmt(sommeJH) + " JH différent du total (" + fmt(totalJH) + " JH).");
    }

    renderStatTiles(document.getElementById("collab-tiles"), rows, null, {
      label: "Nombre de projets",
      value: fmtInt(collabNbProjets) + '<span class="stat-tile-value-sub"> • ' + fmt(collabProjectsJH) + " JH</span>",
      cls: "", id: "collab-tile-projets", clickable: true,
    }, {
      label: "Autres activités",
      value: fmtInt(collabNbAutresActivites) + '<span class="stat-tile-value-sub"> • ' + fmt(collabAutresActivitesJH) + " JH</span>",
      cls: "", id: "collab-tile-autres-activites", clickable: true,
    }, [{
      label: "Activités projets terminés",
      value: fmtInt(collabNbProjetTermine) + '<span class="stat-tile-value-sub"> • ' + fmt(collabProjetTermineJH) + " JH</span>",
      cls: "", id: "collab-tile-projet-termine", clickable: true,
    }]);
    var projetsTile = document.getElementById("collab-tile-projets");
    if (projetsTile) {
      projetsTile.addEventListener("click", function () {
        collabProjetsOpen = !collabProjetsOpen;
        renderCollabProjetsDetail(rows, collabNbProjets);
      });
    }
    renderCollabProjetsDetail(rows, collabNbProjets);
    var autresActivitesTile = document.getElementById("collab-tile-autres-activites");
    if (autresActivitesTile) {
      autresActivitesTile.addEventListener("click", function () {
        collabAutresActivitesOpen = !collabAutresActivitesOpen;
        renderCollabAutresActivitesDetail(rows, collabNbAutresActivites, collabAutresActivitesJH);
      });
    }
    renderCollabAutresActivitesDetail(rows, collabNbAutresActivites, collabAutresActivitesJH);
    var projetTermineTile = document.getElementById("collab-tile-projet-termine");
    if (projetTermineTile) {
      projetTermineTile.addEventListener("click", function () {
        collabProjetTermineOpen = !collabProjetTermineOpen;
        renderCollabProjetTermineDetail(rows, collabNbProjetTermine, collabProjetTermineJH);
      });
    }
    renderCollabProjetTermineDetail(rows, collabNbProjetTermine, collabProjetTermineJH);

    renderMonthlyChart("collab-monthly-chart", allNomRows);
    renderParentChart("collab-parent-chart", "collab-parent-chart-wrap", rows);
    renderProjetsRepartitionChart("collab-projets-chart", rows, "Vue Collaborateur");
    renderDrilldown(document.getElementById("collab-drilldown"), rows);
  }

  // ---------- Export individuel (fichier HTML autonome par collaborateur) ----------

  // Fonctionnalite NOMINATIVE (jamais disponible en version publique - voir
  // wiring dans init()) : genere un fichier HTML totalement autonome
  // (file://, aucune dependance a site/) pour UN collaborateur, contenant
  // (1) ses propres indicateurs et (2) les indicateurs AGREGES (jamais le
  // detail ligne-a-ligne) de son pole OGUR. Voir CLAUDE.md, "Export
  // individuel", pour l'architecture complete (embarquement des assets,
  // etancheite, controle anti-fuite).
  //
  // Exclut les prestataires de la liste ("un collaborateur" au sens de cette
  // fonctionnalite) : leur "nom" est un code de mission, pas une identite au
  // sens ou l'entend cette fonctionnalite (transmission a une personne) - ils
  // ont deja leur propre Vue Prestataire.
  function individualExportCollaborators() {
    var noms = new Set();
    allRows.forEach(function (r) { if (!r.estPrestataire) noms.add(r.nom); });
    return Array.from(noms).sort(function (a, b) { return a.localeCompare(b, "fr", { sensitivity: "base" }); });
  }

  // Meme mecanisme que _fold_text cote Python (scripts/export_data.py) :
  // minuscule, accents retires (NFKD), espaces multiples reduits - pour une
  // comparaison de noms insensible casse/accents.
  function foldTextJs(s) {
    return String(s || "").trim().toLowerCase()
      .normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
      .replace(/\s+/g, " ");
  }

  // Controle anti-fuite (impératif, voir CLAUDE.md) : verifie qu'AUCUN nom de
  // collaborateur autre que le titulaire n'apparait dans le texte HTML final
  // (valeurs, cles, libelles confondus - la fonction scanne l'integralite du
  // texte, pas seulement le payload JSON). Meme principe que
  // scan_public_payload_for_names cote export_data.py : sous-chaine EXACTE
  // ET sous-chaine repliee (insensible casse/accents), un nom detecte par
  // l'une ou l'autre compte comme une fuite.
  function scanHtmlForOtherNames(html, titulaireNom) {
    var folded = foldTextJs(html);
    var detections = [];
    KPI_DATA.collaborators.forEach(function (nom) {
      if (nom === titulaireNom) return;
      if (html.indexOf(nom) !== -1 || folded.indexOf(foldTextJs(nom)) !== -1) detections.push(nom);
    });
    return detections;
  }

  // Empeche une chaine embarquee (librairie vendorisee, JSON de donnees) de
  // clore prematurement son <script> hote si elle contient litteralement la
  // sequence "</script" - le parseur HTML la reconnait meme a l'interieur
  // d'une chaine JS, AVANT que le JS ne soit execute. Precaution standard,
  // jamais observee dans les librairies vendorisees actuelles mais gratuite
  // a appliquer systematiquement (donnees textuelles Sciforma incluses).
  function safeScriptEmbed(text) {
    return String(text).replace(/<\/script/gi, "<\\/script");
  }

  function sanitizeForFilename(s) {
    return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  }

  function individualExportPeriodeLabel() {
    if (!KPI_DATA.months.length) return "periode";
    var first = MONTH_NAMES[KPI_DATA.months[0]], last = MONTH_NAMES[KPI_DATA.months[KPI_DATA.months.length - 1]];
    return first === last ? slug(first) : slug(first) + "-a-" + slug(last);
  }

  function individualExportFilename(nom) {
    return "Indicateurs_" + sanitizeForFilename(nom) + "_" + individualExportPeriodeLabel() + ".html";
  }

  // Construit le payload embarque pour UN collaborateur : ses propres lignes
  // (nominatives - c'est son fichier, sur SES donnees), champ "nom" exclu
  // (implicite, redondant) ; le pole OGUR n'expose QUE des agregats (aucune
  // ligne brute d'un autre collaborateur, meme non affichee) - filtrage a la
  // SOURCE, pas un masquage a l'affichage.
  // Regroupement par groupe d'activite AVEC ventilation mensuelle - variante
  // de groupeActiviteTotals (qui ne porte aucun `rows`/`byMonth`, utilisee
  // partout ailleurs sur le site sans besoin de cette granularite) :
  // necessaire ici pour que le filtre "Periode" (export individuel, voir
  // CLAUDE.md "Export individuel") puisse recalculer les totaux par groupe
  // sur un sous-ensemble de mois sans avoir a reembarquer de lignes brutes
  // pole/departement (deja exclues du payload par construction, voir
  // buildIndividualExportPayload ci-dessous).
  function groupeActiviteTotalsByMonth(rows) {
    var order = KPI_DATA.groupesActiviteOrder || [];
    var rowsByGroupe = {};
    rows.forEach(function (r) {
      var groupe = r.groupeActivite || "Non classé";
      (rowsByGroupe[groupe] || (rowsByGroupe[groupe] = [])).push(r);
    });
    return order.map(function (groupe) {
      var sub = rowsByGroupe[groupe] || [];
      var byMonth = KPI_DATA.months.map(function (m) {
        var s = sumJH(sub.filter(function (r) { return r.mois === m; }));
        return { mois: m, total: round2(s.total) };
      });
      var total = byMonth.reduce(function (acc, m) { return acc + m.total; }, 0);
      return { groupe: groupe, total: round2(total), byMonth: byMonth };
    }).filter(function (d) { return d.total > 0; });
  }

  function buildIndividualExportPayload(nom) {
    var titulaireRowsRaw = allRows.filter(function (r) { return r.nom === nom; });
    // Nature du collaborateur (interne/prestataire) - meme regle que
    // estPrestataire deja calculee par ligne cote export (is_prestataire_row,
    // mot "prestataire" dans le nom), jamais recalculee ici : toutes les
    // lignes d'un meme nom partagent la meme valeur, celle de la premiere
    // suffit. Utilisee par individual-export-renderer.js pour n'afficher que
    // le KPI JH interne OU JH AT pertinent (voir CLAUDE.md, "Export individuel").
    var estPrestataire = titulaireRowsRaw.length > 0 && !!titulaireRowsRaw[0].estPrestataire;
    var pole = poleByCollaborator[nom] || null;
    if (!pole) throw new Error("pôle OGUR introuvable pour ce collaborateur");
    var poleRowsRaw = allRows.filter(function (r) { return poleByCollaborator[r.nom] === pole; });

    var titulaireRows = titulaireRowsRaw.map(function (r) {
      return {
        mois: r.mois, parent: r.parent, activite: r.activite, objetCout: r.objetCout,
        jhInterne: r.jhInterne, jhAt: r.jhAt, type: r.type, classification: r.classification, socle: r.socle,
      };
    });

    var nbCollaborateursPole = new Set(poleRowsRaw.map(function (r) { return r.nom; })).size;
    var poleTotals = sumJH(poleRowsRaw);
    // byMonth par Parent/groupe - permet au filtre "Periode" de l'export
    // individuel de recalculer ces repartitions sur un sous-ensemble de mois
    // (voir CLAUDE.md "Export individuel") sans reembarquer de lignes brutes :
    // seules des sommes JH par mois, jamais un champ nom.
    var poleByParentAgg = byParent(poleRowsRaw).filter(function (p) { return p.total > 0; }).map(function (p) {
      var byMonth = KPI_DATA.months.map(function (m) {
        var s = sumJH(p.rows.filter(function (r) { return r.mois === m; }));
        return { mois: m, interne: round2(s.interne), at: round2(s.at), total: round2(s.total) };
      });
      return { parent: p.key, interne: round2(p.interne), at: round2(p.at), total: round2(p.total), byMonth: byMonth };
    });
    var poleByGroupeAgg = groupeActiviteTotalsByMonth(poleRowsRaw);
    var poleByMonthAgg = KPI_DATA.months.map(function (m) {
      var s = sumJH(poleRowsRaw.filter(function (r) { return r.mois === m; }));
      return { mois: m, interne: round2(s.interne), at: round2(s.at), total: round2(s.total) };
    });

    // "Détail par regroupement et activité / projet" du pôle - AGRÉGÉ à la
    // source : chaque objet ne porte que des sommes (interne/at/total, par
    // activité puis par mois), jamais un champ identifiant une ligne
    // individuelle (r.nom n'est lu nulle part ci-dessous) - les lignes brutes
    // de poleRowsRaw ne quittent jamais cette fonction. S'arrête au niveau
    // activité/projet, jamais de niveau collaborateur (voir CLAUDE.md).
    var poleByParentActiviteAgg = byParent(poleRowsRaw).filter(function (p) { return p.total > 0; }).map(function (p) {
      var activites = byActivite(p.rows).map(function (a) {
        var rep = a.rows[0];
        var monthTotals = KPI_DATA.months.map(function (m) {
          var s = sumJH(a.rows.filter(function (r) { return r.mois === m; }));
          return { mois: m, interne: round2(s.interne), at: round2(s.at), total: round2(s.total) };
        });
        return {
          activite: a.key, objetCout: rep.objetCout, type: rep.type, classification: rep.classification, socle: rep.socle,
          interne: round2(a.interne), at: round2(a.at), total: round2(a.total), byMonth: monthTotals,
        };
      });
      return { parent: p.key, interne: round2(p.interne), at: round2(p.at), total: round2(p.total), activites: activites };
    });

    // "Notre département" - agrégats département entier, jamais restreints au
    // pôle du titulaire ni à ses collègues en particulier : mêmes fonctions
    // d'agrégation que la version publique du site (byParent/
    // groupeActiviteTotals sur allRows), non nominatif par construction
    // (aucun champ nom n'existe dans ces sorties). Pas de bloc OBC ici (voir
    // CLAUDE.md, "Export individuel") : la comparaison consommé/budget par
    // objet de coût est hors périmètre de cet export, retirée volontairement.
    var deptTotals = sumJH(allRows);
    var nbCollaborateursDept = new Set(allRows.filter(function (r) { return !r.estPrestataire; }).map(function (r) { return r.nom; })).size;
    var deptByParentAgg = byParent(allRows).filter(function (p) { return p.total > 0; }).map(function (p) {
      var byMonth = KPI_DATA.months.map(function (m) {
        var s = sumJH(p.rows.filter(function (r) { return r.mois === m; }));
        return { mois: m, interne: round2(s.interne), at: round2(s.at), total: round2(s.total) };
      });
      return { parent: p.key, interne: round2(p.interne), at: round2(p.at), total: round2(p.total), byMonth: byMonth };
    });
    var deptByGroupeAgg = groupeActiviteTotalsByMonth(allRows);
    var deptByMonthAgg = KPI_DATA.months.map(function (m) {
      var s = sumJH(allRows.filter(function (r) { return r.mois === m; }));
      return { mois: m, interne: round2(s.interne), at: round2(s.at), total: round2(s.total) };
    });

    return {
      meta: {
        titulaireNom: nom,
        estPrestataire: estPrestataire,
        pole: pole,
        generatedAt: new Date().toISOString(),
        sourceFile: KPI_DATA.meta.sourceFile,
        months: KPI_DATA.months,
        // Ordre stable des regroupements transverses (labels de Parent, PAS
        // des noms de personnes) - necessaire pour que le renderer autonome
        // reproduise EXACTEMENT les memes couleurs que le site (voir
        // transverseGroupColor cote site ET cote individual-export-renderer.js).
        transverseParentsOrder: transverseParentsOrder,
      },
      titulaire: { rows: titulaireRows },
      pole: {
        nbCollaborateurs: nbCollaborateursPole,
        totals: { interne: round2(poleTotals.interne), at: round2(poleTotals.at), total: round2(poleTotals.total) },
        byParent: poleByParentAgg,
        byGroupeActivite: poleByGroupeAgg,
        byMonth: poleByMonthAgg,
        byParentActivite: poleByParentActiviteAgg,
      },
      departement: {
        nbCollaborateurs: nbCollaborateursDept,
        totals: { interne: round2(deptTotals.interne), at: round2(deptTotals.at), total: round2(deptTotals.total) },
        byParent: deptByParentAgg,
        byGroupeActivite: deptByGroupeAgg,
        byMonth: deptByMonthAgg,
      },
    };
  }

  // Substitution litterale d'un marqueur de gabarit - split/join plutot que
  // String.replace(token, value) : replace() interprete specialement les
  // sequences "$&"/"$1"/"$$"/... si VALUE en contient (CSS/JS vendorise/JSON
  // embarques pourraient par hasard en contenir), ce qui corromprait
  // silencieusement le fichier genere. split/join reste une substitution
  // litterale, jamais interpretee.
  function replaceTemplateToken(text, token, value) {
    return text.split(token).join(value);
  }

  // Assemble le fichier HTML autonome complet a partir du gabarit COMMUN
  // site/js/individual-export-template.html (embarque tel quel via
  // INDIVIDUAL_EXPORT_ASSETS.template, voir scripts/build_individual_export_assets.py)
  // - EXACTEMENT le meme fichier gabarit que celui lu directement par
  // scripts/export_data.py pour la generation automatique cote Python (voir
  // CLAUDE.md, "Export individuel") : un seul texte de gabarit, jamais deux
  // maintenus separement. Puis lance le controle anti-fuite - leve une
  // exception (jamais de fichier produit) si un nom d'un AUTRE collaborateur
  // est detecte.
  function buildIndividualExportHtml(nom) {
    var payload = buildIndividualExportPayload(nom);
    var dataJson = safeScriptEmbed(JSON.stringify(payload));

    var html = INDIVIDUAL_EXPORT_ASSETS.template;
    html = replaceTemplateToken(html, "__INDIV_TITULAIRE__", escapeHtml(nom));
    html = replaceTemplateToken(html, "__INDIV_CSS__", safeScriptEmbed(INDIVIDUAL_EXPORT_ASSETS.css));
    html = replaceTemplateToken(html, "__INDIV_CHARTJS__", safeScriptEmbed(INDIVIDUAL_EXPORT_ASSETS.chartJs));
    html = replaceTemplateToken(html, "__INDIV_DATALABELS__", safeScriptEmbed(INDIVIDUAL_EXPORT_ASSETS.datalabelsJs));
    html = replaceTemplateToken(html, "__INDIV_DATA_JSON__", dataJson);
    html = replaceTemplateToken(html, "__INDIV_RENDERER__", safeScriptEmbed(INDIVIDUAL_EXPORT_ASSETS.rendererJs));

    var detections = scanHtmlForOtherNames(html, nom);
    if (detections.length > 0) {
      throw new Error(detections.length + " nom(s) détecté(s) : " + detections.join(", "));
    }
    return html;
  }

  function downloadTextFile(filename, text, mimeType) {
    var blob = new Blob([text], { type: mimeType || "text/plain" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  function generateOneIndividualExport(nom) {
    var status = document.getElementById("individual-export-status");
    try {
      var html = buildIndividualExportHtml(nom);
      downloadTextFile(individualExportFilename(nom), html, "text/html");
      if (status) status.textContent = "Fichier généré pour " + nom + ".";
      showToast("Fichier individuel généré.");
    } catch (e) {
      if (status) status.textContent = "Échec pour " + nom + " : " + e.message;
      console.error("Export individuel : échec pour \"" + nom + "\" - " + e.message);
      showToast("Échec de la génération — voir le message affiché.");
    }
  }

  // ---------- Archive .zip (STORE, non compresse) ----------

  // Ecrit maison, sans dependance externe : format ZIP "STORE" (methode de
  // compression 0, donnees stockees telles quelles) - parfaitement valide et
  // lisible par n'importe quel dezippeur, juste plus volumineux qu'un ZIP
  // compresse (DEFLATE). Choix assume : aucune librairie tierce a vendoriser/
  // auditer pour cette seule fonctionnalite.
  var CRC32_TABLE = (function () {
    var table = [];
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      table[n] = c >>> 0;
    }
    return table;
  })();
  function crc32(bytes) {
    var crc = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }
  function dosDateTime(date) {
    return {
      time: ((date.getHours() & 0x1F) << 11) | ((date.getMinutes() & 0x3F) << 5) | ((date.getSeconds() >> 1) & 0x1F),
      date: (((date.getFullYear() - 1980) & 0x7F) << 9) | (((date.getMonth() + 1) & 0xF) << 5) | (date.getDate() & 0x1F),
    };
  }

  // files: [{ name, content (string) }] -> Blob "application/zip".
  function buildZipStore(files) {
    var encoder = new TextEncoder();
    var localParts = [], centralParts = [];
    var offset = 0;
    var dt = dosDateTime(new Date());
    var UTF8_FLAG = 0x0800;

    files.forEach(function (f) {
      var nameBytes = encoder.encode(f.name);
      var dataBytes = encoder.encode(f.content);
      var crc = crc32(dataBytes);

      var local = new Uint8Array(30 + nameBytes.length);
      var lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, UTF8_FLAG, true);
      lv.setUint16(8, 0, true);
      lv.setUint16(10, dt.time, true);
      lv.setUint16(12, dt.date, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, dataBytes.length, true);
      lv.setUint32(22, dataBytes.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      local.set(nameBytes, 30);
      localParts.push(local, dataBytes);

      var central = new Uint8Array(46 + nameBytes.length);
      var cv = new DataView(central.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, UTF8_FLAG, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, dt.time, true);
      cv.setUint16(14, dt.date, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, dataBytes.length, true);
      cv.setUint32(24, dataBytes.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      central.set(nameBytes, 46);
      centralParts.push(central);

      offset += local.length + dataBytes.length;
    });

    var centralSize = centralParts.reduce(function (s, p) { return s + p.length; }, 0);
    var eocd = new Uint8Array(22);
    var ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);

    return new Blob(localParts.concat(centralParts).concat([eocd]), { type: "application/zip" });
  }

  function generateAllIndividualExports() {
    var status = document.getElementById("individual-export-status");
    var noms = individualExportCollaborators();
    var files = [], errors = [];
    noms.forEach(function (nom) {
      try {
        files.push({ name: individualExportFilename(nom), content: buildIndividualExportHtml(nom) });
      } catch (e) {
        errors.push(nom + " : " + e.message);
      }
    });

    if (files.length === 0) {
      if (status) status.textContent = "Aucun fichier généré (" + errors.length + " échec(s), voir la console).";
      console.error("Export individuel (tous) : aucun fichier généré.\n" + errors.join("\n"));
      showToast("Aucun fichier généré — voir la console.");
      return;
    }

    var blob = buildZipStore(files);
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "Indicateurs_individuels_" + individualExportPeriodeLabel() + ".zip";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);

    if (errors.length > 0) {
      console.error("Export individuel (tous) : " + errors.length + " échec(s) sur " + noms.length + " :\n" + errors.join("\n"));
      if (status) status.textContent = files.length + " fichier(s) dans le zip, " + errors.length + " échec(s) (voir la console).";
      showToast(files.length + " fichier(s) générés, " + errors.length + " échec(s) — voir la console.");
    } else {
      if (status) status.textContent = files.length + " fichier(s) générés dans l'archive .zip.";
      showToast(files.length + " fichiers individuels générés (zip).");
    }
  }

  // ---------- Navigation ----------

  function showView(viewName) {
    // Garde-fou (defense en profondeur, jamais le seul rempart) : ces deux
    // vues n'ont de toute facon plus de bouton de nav ni de donnees
    // nominatives en version publique (data_public.js n'en contient aucune -
    // voir scripts/export_data.py) - repli sur "dept" si jamais atteint.
    if (PUBLIC_MODE && (viewName === "collab" || viewName === "prestataire")) viewName = "dept";
    document.querySelectorAll(".view").forEach(function (el) { el.classList.remove("active"); });
    var section = document.getElementById("view-" + viewName);
    section.classList.add("active");
    document.querySelectorAll(".view-nav-btn").forEach(function (btn) {
      btn.classList.toggle("active", btn.getAttribute("data-view") === viewName);
    });
    window.scrollTo({ top: 0, behavior: "instant" in window ? "instant" : "auto" });

    // Les graphiques crees pendant que leur section etait display:none ont un
    // canvas de taille nulle tant qu'on ne force pas un resize apres affichage.
    requestAnimationFrame(function () {
      section.querySelectorAll("canvas").forEach(function (canvas) {
        var chart = chartRegistry[canvas.id];
        if (chart) chart.resize();
      });
    });
  }

  function goToPole(pole) {
    collabCameFromPrestataire = false;
    collabSelectedPole = pole;
    collabSelectedNom = null;
    renderCollabSection();
  }

  function goToPoleCollaborator(nom) {
    collabCameFromPrestataire = false;
    collabSelectedNom = nom;
    document.getElementById("collab-select").value = nom;
    renderCollabSection();
  }

  // Acces direct a un collaborateur (classement Vue Département, ou
  // selecteur "Accès direct" de la Vue Collaborateur) : retrouve son pôle
  // pour que le fil d'ariane reste cohérent, sans passer par un clic niveau 1.
  function goToCollaborator(nom) {
    collabCameFromPrestataire = false;
    collabSelectedPole = poleByCollaborator[nom] || null;
    collabSelectedNom = nom;
    document.getElementById("collab-select").value = nom;
    renderCollabSection();
    showView("collab");
  }

  // Acces a la fiche collaborateur DEPUIS la Vue Prestataire (clic sur un nom
  // de prestataire) : meme fiche complete que goToCollaborator (TOUTES les
  // lignes du collaborateur via allRows, pas seulement ses lignes
  // prestataire), mais reprend en plus le filtre mois actif de la Vue
  // Prestataire (le pôle OGUR n'a pas besoin d'etre synchronise a part - la
  // navigation choisit deja directement le niveau pole du collaborateur) et
  // memorise la provenance (collabCameFromPrestataire) pour afficher le
  // bouton "Retour à la vue Prestataire". Un prestataire est identifie par
  // son `nom` Sciforma, exactement la meme cle que Vue Collaborateur - un nom
  // present dans les lignes prestataire (donc dans allRows) a TOUJOURS une
  // entree Vue Collaborateur, sauf pole OGUR introuvable sur toutes ses
  // lignes (cas limite signale explicitement plutot que d'ouvrir une fiche
  // vide/incohérente).
  function goToCollaboratorFromPrestataire(nom) {
    var pole = poleByCollaborator[nom];
    if (!pole) {
      showToast("Impossible d'ouvrir la fiche de \"" + nom + "\" : pôle OGUR introuvable pour ce collaborateur.");
      return;
    }
    collabCameFromPrestataire = true;
    collabMonthFilter = prestataireMonthFilter;
    var collabMonthSelect = document.getElementById("collab-month-select");
    if (collabMonthSelect) collabMonthSelect.value = collabMonthFilter ? String(collabMonthFilter) : "";
    collabSelectedPole = pole;
    collabSelectedNom = nom;
    document.getElementById("collab-select").value = nom;
    renderCollabSection();
    showView("collab");
  }

  // ---------- Recherche globale (projet / étude / ligne d'activité) ----------

  // Correspondance partagee avec la recherche existante de la Vue Projet (voir
  // projetSearchMatches, ci-dessus) - jamais une seconde logique de
  // normalisation/correspondance divergente.
  function textMatchesSearch(term, fields) {
    return fields.some(function (f) { return normalizeSearchText(f || "").indexOf(term) !== -1; });
  }

  var GLOBAL_SEARCH_MAX_RESULTS = 50;

  // Index construit une seule fois (pas a chaque frappe), a partir des memes
  // donnees deja chargees (KPI_DATA.projectLines, allRows) - aucune requete
  // reseau, fonctionne en file://. Toujours calcule sur l'INTEGRALITE des
  // donnees, jamais restreint aux filtres actifs de la vue courante (une
  // recherche globale doit pouvoir retrouver n'importe quelle ligne depuis
  // n'importe quelle vue). Trois familles, jamais un second calcul divergent
  // de ce qui existe deja par vue :
  // - "projet" : directement KPI_DATA.projectLines (deja agrege par code,
  //   exclut deja les lignes "Activités Post Projets" - voir
  //   build_project_lines cote export) ;
  // - "etude"/"post-projet"/"activite" : allRows hors lignes projet,
  //   regroupees par activite brute (meme granularite que la tuile "Etudes"/
  //   le tableau Departement) - "Activités Post Projets" recoit sa propre
  //   etiquette (isPostProjetRow), coherent avec le reste du site qui la
  //   traite comme une 3e categorie a part, jamais fondue dans "Autre
  //   activite" (voir CLAUDE.md, "Activités projets terminés"). Les lignes
  //   "Générique" sont deja exclues en amont de allRows a l'export, jamais
  //   presentes ici.
  var globalSearchIndex = null;

  function buildGlobalSearchIndex() {
    var items = [];

    KPI_DATA.projectLines.forEach(function (l) {
      items.push({
        type: "projet",
        label: l.nom,
        code: l.code,
        parent: l.parent,
        objetCout: l.objetCout,
        jh: round2(sumArray(l.jhInterne) + sumArray(l.jhAt)),
        nav: { kind: "projet", groupKey: l.groupKey, parent: l.parent },
      });
    });

    var nonProjectRows = allRows.filter(function (r) { return r.type !== "Projet"; });
    groupSum(nonProjectRows, function (r) { return r.activite; }).forEach(function (g) {
      var rep = g.rows[0];
      var type = rep.type === "Etude" ? "etude" : (isPostProjetRow(rep) ? "post-projet" : "activite");
      items.push({
        type: type,
        label: g.key,
        code: null,
        parent: rep.parent,
        objetCout: rep.objetCout,
        jh: round2(g.total),
        nav: { kind: type === "etude" ? "etude" : "activite", activite: g.key, parent: rep.parent, groupeActivite: rep.groupeActivite },
      });
    });

    return items;
  }

  var GLOBAL_SEARCH_TYPE_LABELS = { projet: "Projet", etude: "Étude", "post-projet": "Activité post projets", activite: "Autre activité" };

  function globalSearchQuery(rawTerm) {
    var term = normalizeSearchText(rawTerm);
    if (!term) return { results: [], total: 0 };
    if (!globalSearchIndex) globalSearchIndex = buildGlobalSearchIndex();
    var matches = globalSearchIndex.filter(function (item) {
      return textMatchesSearch(term, [item.code, item.label, item.objetCout]);
    });
    matches.sort(function (a, b) { return b.jh - a.jh; });
    return { results: matches.slice(0, GLOBAL_SEARCH_MAX_RESULTS), total: matches.length };
  }

  // Libelle CDV/rattachement d'un resultat - meme fonction que partout
  // ailleurs sur le site (Vue Projet/Vue Collaborateur), pas une redefinition.
  function globalSearchParentLabel(parent) {
    return parent ? projetParentLabel(parent) : "Sans CDV";
  }

  function closeGlobalSearchResults() {
    var panel = document.getElementById("global-search-results");
    if (panel) { panel.hidden = true; panel.innerHTML = ""; }
  }

  function renderGlobalSearchResults(rawTerm) {
    var panel = document.getElementById("global-search-results");
    var clearBtn = document.getElementById("global-search-clear");
    if (!panel || !clearBtn) return;
    clearBtn.hidden = !rawTerm;

    if (!rawTerm) { closeGlobalSearchResults(); return; }

    var q = globalSearchQuery(rawTerm);
    panel.hidden = false;

    if (q.results.length === 0) {
      panel.innerHTML = '<p class="global-search-empty">Aucun résultat pour « ' + escapeHtml(rawTerm) + ' ».</p>';
      return;
    }

    var countLabel = q.total === 1 ? "1 résultat" : fmtInt(q.total) + " résultats";
    var html = '<p class="global-search-count">' + countLabel + "</p>";
    html += q.results.map(function (item, idx) {
      var metaParts = [];
      if (item.code) metaParts.push(escapeHtml(item.code));
      metaParts.push(escapeHtml(globalSearchParentLabel(item.parent)));
      metaParts.push('<span class="global-search-result-type">' + escapeHtml(GLOBAL_SEARCH_TYPE_LABELS[item.type]) + "</span>");
      metaParts.push(fmt(item.jh) + " JH");
      return '<button type="button" class="global-search-result" data-result-index="' + idx + '">' +
        '<span class="global-search-result-label">' + highlightMatch(item.label, rawTerm) + "</span>" +
        '<span class="global-search-result-meta">' + metaParts.join('<span aria-hidden="true"> · </span>') + "</span>" +
        "</button>";
    }).join("");

    if (q.total > q.results.length) {
      html += '<p class="global-search-more">Affinez la recherche pour voir les ' +
        fmtInt(q.total - q.results.length) + " résultat(s) supplémentaire(s).</p>";
    }

    panel.innerHTML = html;
    panel.querySelectorAll(".global-search-result").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var item = q.results[Number(btn.getAttribute("data-result-index"))];
        closeGlobalSearchResults();
        navigateToGlobalSearchResult(item);
      });
    });
  }

  // Navigation depuis un resultat de recherche globale : contrairement a
  // navigateToDeptParentRow/navigateToCdvParentRow (clic depuis un graphique
  // DEJA a l'interieur d'une vue filtree, ou un message suffit si la ligne
  // n'est pas visible), une recherche globale doit pouvoir amener n'importe
  // quelle ligne depuis n'importe quelle vue : les filtres propres de la vue
  // de destination sont donc reinitialises automatiquement (CDV/pole/mois)
  // avant de deplier/surligner, jamais un simple message d'echec - decision
  // explicite (voir CLAUDE.md, "Recherche globale"). S'arrete au niveau de la
  // ligne elle-meme (deplie son groupe/CDV pour la rendre visible), jamais le
  // panneau collaborateurs en dessous - meme principe que
  // navigateToDeptParentRow/navigateToCdvParentRow.
  function navigateToGlobalSearchResult(item) {
    if (item.nav.kind === "projet") navigateToGlobalSearchProjet(item.nav);
    else if (item.nav.kind === "etude") navigateToGlobalSearchEtude(item.nav);
    else navigateToGlobalSearchActivite(item.nav);
  }

  function navigateToGlobalSearchProjet(nav) {
    projetCdvSelection = "all";
    projetPoleFilter = null;
    var cdvSelect = document.getElementById("projet-cdv-select");
    if (cdvSelect) cdvSelect.value = "all";
    var poleSelect = document.getElementById("projet-pole-select");
    if (poleSelect) poleSelect.value = "";
    renderProjetView();
    showView("projet");

    var groupKey = nav.parent || PROJET_SANS_CDV;
    if (!projetExpandedGroups.has(groupKey)) {
      projetExpandedGroups.add(groupKey);
      renderProjetTable(projetTableRows);
    }
    var row = document.querySelector('#projet-table tr[data-toggle="projet"][data-key="' + CSS.escape(nav.groupKey) + '"]');
    if (!row) { showToast("Impossible de localiser ce projet."); return; }
    row.scrollIntoView({ behavior: "smooth", block: "center" });
    flashHighlightRow(row);
  }

  function navigateToGlobalSearchEtude(nav) {
    projetCdvSelection = "all";
    projetPoleFilter = null;
    projetMonthFilter = null;
    var cdvSelect = document.getElementById("projet-cdv-select");
    if (cdvSelect) cdvSelect.value = "all";
    var poleSelect = document.getElementById("projet-pole-select");
    if (poleSelect) poleSelect.value = "";
    var monthSelect = document.getElementById("projet-month-select");
    if (monthSelect) monthSelect.value = "";
    renderProjetView();
    showView("projet");

    if (!projetEtudesOpen) {
      projetEtudesOpen = true;
      renderProjetEtudesDetail();
    }
    var row = document.querySelector('#projet-etudes-table tr[data-detail-key="' + CSS.escape(nav.activite) + '"]');
    if (!row) { showToast("Impossible de localiser cette étude."); return; }
    row.scrollIntoView({ behavior: "smooth", block: "center" });
    flashHighlightRow(row);
  }

  function navigateToGlobalSearchActivite(nav) {
    deptMonthFilter = null;
    deptPoleFilter = null;
    deptCdvFilter = "all";
    var monthSelect = document.getElementById("dept-month-select");
    if (monthSelect) monthSelect.value = "";
    var poleSelect = document.getElementById("dept-pole-select");
    if (poleSelect) poleSelect.value = "";
    document.querySelectorAll("#dept-cdv-filter .segmented-btn").forEach(function (b, idx) {
      b.classList.toggle("active", idx === 0);
    });
    renderDepartmentView();
    showView("dept");

    var parentKey = isCDVParent(nav.parent) ? nav.parent : (nav.groupeActivite || "Non classé");
    if (!deptExpandedParents.has(parentKey)) {
      deptExpandedParents.add(parentKey);
      renderParentTable(deptParentTableRows);
    }
    var row = findDeptParentRow(parentKey);
    if (!row) { showToast("Impossible de localiser ce regroupement."); return; }

    var actKey = activiteKey(parentKey, nav.activite);
    if (!deptExpandedActivites.has(actKey)) {
      deptExpandedActivites.add(actKey);
      renderParentTable(deptParentTableRows);
    }
    var actRow = document.querySelector('#dept-parent-table tr[data-toggle="activite"][data-parent="' + CSS.escape(parentKey) + '"][data-activite="' + CSS.escape(nav.activite) + '"]');
    if (!actRow) { showToast("Impossible de localiser cette activité."); return; }
    actRow.scrollIntoView({ behavior: "smooth", block: "center" });
    flashHighlightRow(actRow);
  }

  function initGlobalSearch() {
    var input = document.getElementById("global-search-input");
    var clearBtn = document.getElementById("global-search-clear");
    var wrap = document.getElementById("global-search");
    if (!input || !clearBtn || !wrap) return;

    input.addEventListener("input", function () { renderGlobalSearchResults(input.value); });
    input.addEventListener("focus", function () { if (input.value) renderGlobalSearchResults(input.value); });
    clearBtn.addEventListener("click", function () {
      input.value = "";
      closeGlobalSearchResults();
      clearBtn.hidden = true;
      input.focus();
    });
    document.addEventListener("click", function (e) {
      if (!wrap.contains(e.target)) closeGlobalSearchResults();
    }, true);
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") closeGlobalSearchResults();
    });
  }

  // ---------- Génération de la présentation PowerPoint (.pptx) ----------

  // Variables CSS forcees en "theme clair" pendant la generation des
  // graphiques de la presentation, quel que soit le theme (clair/sombre) de
  // la machine qui genere le fichier - un rapport imprime/projete doit
  // rester lisible partout, jamais avec un fond quasi-noir. Reutilise le
  // plugin Chart.js "opaqueBackground" deja enregistre globalement (qui lit
  // --surface-1 en direct a chaque rendu) en substituant temporairement ces
  // variables plutot que de dupliquer la logique de fond/texte des graphiques.
  var PPTX_LIGHT_THEME_VARS = {
    "--surface-1": "#fcfcfb",
    "--page-plane": "#f9f9f7",
    "--text-primary": "#0b0b0b",
    "--text-secondary": "#52514e",
    "--text-muted": "#898781",
    "--gridline": "#e1e0d9",
  };

  function withLightTheme(fn) {
    var root = document.documentElement;
    var previous = {};
    Object.keys(PPTX_LIGHT_THEME_VARS).forEach(function (k) {
      previous[k] = root.style.getPropertyValue(k);
      root.style.setProperty(k, PPTX_LIGHT_THEME_VARS[k]);
    });
    function restore() {
      Object.keys(PPTX_LIGHT_THEME_VARS).forEach(function (k) {
        if (previous[k]) root.style.setProperty(k, previous[k]);
        else root.style.removeProperty(k);
      });
    }
    return Promise.resolve().then(fn).then(
      function (v) { restore(); return v; },
      function (e) { restore(); throw e; }
    );
  }

  // Laisse le temps a Chart.js de finaliser son (re)dimensionnement
  // responsive avant de capturer l'image. Un setTimeout (pas
  // requestAnimationFrame) : rAF peut ne jamais se declencher sur un onglet
  // en arriere-plan ou dans certains navigateurs headless, ce qui bloquerait
  // indefiniment la generation de la presentation.
  function nextPaint() {
    return new Promise(function (resolve) { setTimeout(resolve, 60); });
  }

  // Rend un graphique sur un canvas HORS-ECRAN dedie (jamais les canvas des
  // vues normales, pour ne pas perturber ce que l'utilisateur a actuellement
  // sous les yeux ni dependre de ses filtres actifs), capture son image PNG
  // via chartToPngDataUrl (meme fonction que le bouton Telecharger existant -
  // aucune logique d'export dupliquee), puis le detruit. renderFn reçoit
  // (canvasId, wrapId) et doit appeler la MEME fonction de rendu que la vue
  // live correspondante (renderGroupeActiviteChart, renderCdvPieChart, etc.).
  function captureOffscreenChart(id, widthPx, heightPx, renderFn) {
    var wrap = document.createElement("div");
    wrap.id = id + "-wrap";
    wrap.style.position = "fixed";
    wrap.style.left = "-99999px";
    wrap.style.top = "0";
    wrap.style.width = widthPx + "px";
    wrap.style.height = heightPx + "px";
    document.body.appendChild(wrap);

    var canvas = document.createElement("canvas");
    canvas.id = id;
    wrap.appendChild(canvas);

    renderFn(id, id + "-wrap");

    return nextPaint().then(function () {
      var chart = chartRegistry[id];
      var dataUrl = chart ? chartToPngDataUrl(chart) : null;
      destroyChart(id);
      wrap.remove();
      return dataUrl;
    });
  }

  function pptxHex(cssColor) {
    return (cssColor || "").replace("#", "") || "000000";
  }

  // ---------- Charte graphique appliquee a la presentation .pptx ----------

  // Reprend les memes constantes de couleur deja calculees plus haut depuis
  // le CSS (COLOR_*, CDV_LINE_COLORS - charte graphique du site), converties
  // au format hex sans "#" attendu par PptxGenJS (pptxHex) - jamais de valeur
  // dupliquee/hardcodee qui pourrait diverger du CSS si la charte change un
  // jour. Roles coherents avec le site : --color-primary (bleu fonce,
  // titres/bandeaux), --color-secondary (bleu moyen, accent),
  // --color-surface-alt-1/2 (bleu gris/beige clair, fonds clairs).
  var PPTX_COLOR_PRIMARY = pptxHex(getCssVar("--color-primary"));
  var PPTX_COLOR_ACCENT = pptxHex(getCssVar("--color-secondary"));
  var PPTX_COLOR_SURFACE_ALT_1 = pptxHex(getCssVar("--color-surface-alt-1"));
  var PPTX_COLOR_SURFACE_ALT_2 = pptxHex(getCssVar("--color-surface-alt-2"));

  // Palette CDV 1..9 : EXACTEMENT CDV_LINE_COLORS (meme tableau que la Vue
  // CDV / les camemberts / l'evolution mensuelle) - une CDV donnee garde la
  // meme teinte a l'ecran et dans le PPT. Aucune slide actuelle n'affiche de
  // repartition par CDV coloree individuellement (renderParentChart, utilise
  // en slide 2, reste sur COLOR_INTERNE/COLOR_AT) ; ce tableau est defini ici
  // pour qu'un futur ajout de slide reste automatiquement synchronise.
  var PPTX_CDV_COLORS = CDV_LINE_COLORS.map(pptxHex);

  // Alertes Vue Projet (rouge "sans saisie" / orange "inactif > 3 mois"),
  // INCHANGEES - les teintes de charte brutes (--bordeaux/--orange), pas les
  // variantes --status-critical/--status-warning (celles-ci passent par
  // color-mix() pour rester lisibles en TEXTE selon le theme du site, ce qui
  // n'a pas de sens ici : le PPT est toujours rendu sur fond clair fixe).
  // Non utilisees dans les slides actuelles - definies pour coherence si un
  // futur slide affiche ces alertes.
  var PPTX_STATUS_CRITICAL = pptxHex(getCssVar("--bordeaux"));
  var PPTX_STATUS_WARNING = pptxHex(getCssVar("--orange"));

  // Police : Arial, deja utilisee partout dans ce generateur - une police
  // standard largement installee, garantissant un rendu fidele une fois le
  // .pptx ouvert sur un poste tiers (pas de police custom non garantie).
  var PPTX_FONT = "Arial";

  // Logo (site/assets/logo.png) affiche en tete de chaque slide, ratio
  // respecte - charge une seule fois par generation via un <img> hors-ecran
  // (necessaire pour connaitre ses dimensions naturelles et deduire la
  // hauteur a largeur fixee, PptxGenJS n'infere pas le ratio lui-meme).
  // Si le fichier est absent (404), la generation continue sans logo plutot
  // que d'echouer - pas de dependance dure a un asset qui peut ne pas encore
  // exister.
  var PPTX_LOGO_PATH = "assets/logo.png";
  var PPTX_LOGO_WIDTH_IN = 1.0;

  function loadPptxLogo() {
    return new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () {
        var canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        canvas.getContext("2d").drawImage(img, 0, 0);
        resolve({
          dataUrl: canvas.toDataURL("image/png"),
          ratio: img.naturalHeight / img.naturalWidth,
        });
      };
      img.onerror = function () { resolve(null); };
      img.src = PPTX_LOGO_PATH;
    });
  }

  var PPTX_TABLE_HEADER_OPTS = { bold: true, fill: { color: PPTX_COLOR_SURFACE_ALT_2 }, color: "0B0B0B" };

  function pptxHeaderCell(text) {
    return { text: text, options: PPTX_TABLE_HEADER_OPTS };
  }

  // Construit les 5 slides (titre, Département, CDV, Projet, OBC) - chaque
  // chiffre est calcule avec les MEMES fonctions d'agregation que les vues
  // correspondantes (byParent, computeObcItems, projetLineJH,
  // projetAlertStatus...), jamais un second calcul divergent. Perimetre
  // toujours "Toutes les CDV" / tous les pôles (ignore les filtres actifs à
  // l'écran) - seuls le mois et le mode isolé/cumul sont paramétrables.
  // Repartition PRARCH / Hors Socle / Non classe (3 parts) des lignes projet -
  // utilisee UNIQUEMENT par la presentation .pptx (slide "Indicateurs sur les
  // projets") : la Vue Projet en direct n'affiche que 2 parts (PRARCH/Hors
  // Socle, voir renderProjetRepartitionChart) et ignore les lignes non
  // classees plutot que d'inventer une 3e categorie - la presentation les
  // signale explicitement au lieu de les repartir au hasard (6 lignes
  // actuellement, toutes des lignes OPESEC post-cloture sans classification -
  // voir echange de validation). Memes champs/fonctions que partout ailleurs
  // (classification, sumJH, toRowLike, COLOR_PRARCH/COLOR_HORS_SOCLE).
  function renderPptxPrarchSplitChart(canvasId, lines, byConsomme) {
    destroyChart(canvasId);
    var groups = { "PRARCH": [], "Hors Socle": [], "Non classé": [] };
    lines.forEach(function (l) {
      var key = l.classification === "PRARCH" ? "PRARCH" : (l.classification === "Hors Socle" ? "Hors Socle" : "Non classé");
      groups[key].push(l);
    });
    var order = ["PRARCH", "Hors Socle", "Non classé"];
    var colors = { "PRARCH": COLOR_PRARCH, "Hors Socle": COLOR_HORS_SOCLE, "Non classé": COLOR_MUTED };
    var data = order.map(function (key) {
      var groupLines = groups[key];
      var value = byConsomme ? sumJH(groupLines.map(toRowLike)).total : groupLines.length;
      return { key: key, value: value };
    }).filter(function (d) { return d.value > 0; });

    var total = data.reduce(function (s, d) { return s + d.value; }, 0);
    var sliceColors = data.map(function (d) { return colors[d.key]; });
    var canvas = document.getElementById(canvasId);
    chartRegistry[canvasId] = new Chart(canvas, {
      type: "doughnut",
      data: {
        labels: data.map(function (d) { return d.key; }),
        datasets: [{
          data: data.map(function (d) { return round2(d.value); }),
          backgroundColor: sliceColors,
          borderColor: getCssVar("--surface-1"),
          borderWidth: 2,
        }],
      },
      plugins: [ChartDataLabels],
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: {
          legend: { position: "bottom", labels: { color: COLOR_TEXT, boxWidth: 10, boxHeight: 10 } },
          tooltip: {
            callbacks: {
              label: function (ctx) {
                var unit = byConsomme ? " JH" : "";
                var val = byConsomme ? fmt(ctx.parsed) : fmtInt(ctx.parsed);
                return ctx.label + " : " + val + unit + " (" + pct(ctx.parsed, total) + ")";
              },
            },
          },
          datalabels: pieDatalabelsOptions(sliceColors, total, byConsomme ? fmt : fmtInt),
        },
      },
    });
  }

  // ---------- Comparaison trimestrielle (slides PPT additionnelles, 2026-10-15) ----------

  // Decoupage calendaire fixe (T1=janv-mars, T2=avr-juin, T3=juil-sept,
  // T4=oct-dec) - jamais derive des donnees. Toujours calculee sur
  // l'integralite de allRows (KPI_DATA.months), INDEPENDANTE du mois/cumul
  // choisi pour les slides mensuelles : comparer T1 vs T2 vs T3 n'a de sens
  // qu'en vue d'ensemble sur l'annee disponible (decision du 2026-10-15).
  var QUARTERS_REF = [
    { key: "T1", months: [1, 2, 3] },
    { key: "T2", months: [4, 5, 6] },
    { key: "T3", months: [7, 8, 9] },
    { key: "T4", months: [10, 11, 12] },
  ];

  // Un trimestre sans aucun mois present dans les donnees est omis
  // entierement (jamais compare a l'aveugle) ; un trimestre partiel
  // (certains de ses mois manquent) est conserve mais marque `isPartial`
  // (voir quarterChartLabel/quarterMonthsCaption) - jamais presente comme
  // equivalent a un trimestre complet. `rows` reutilise filterByMonth tel
  // quel (accepte deja un tableau de mois, meme mecanisme que le mode
  // cumul de la presentation) - jamais un second calcul de filtrage.
  function buildQuarterScopes(rows) {
    return QUARTERS_REF.map(function (q) {
      var present = q.months.filter(function (m) { return KPI_DATA.months.indexOf(m) !== -1; });
      return { key: q.key, monthsAll: q.months, monthsPresent: present, isPartial: present.length > 0 && present.length < q.months.length };
    }).filter(function (q) { return q.monthsPresent.length > 0; })
      .map(function (q) {
        return { key: q.key, monthsPresent: q.monthsPresent, isPartial: q.isPartial, rows: filterByMonth(rows, q.monthsPresent) };
      });
  }

  // Libelle COURT (legende/axe) : juste le trimestre, "(partiel)" si
  // incomplet - jamais le detail des mois ici (reserve a
  // quarterMonthsCaption ci-dessous) pour garder les graphiques nets,
  // conformement a la demande ("graphiques nets en projection").
  function quarterChartLabel(q) {
    return q.isPartial ? q.key + " (partiel)" : q.key;
  }

  // Legende textuelle complete ("T1 = Janvier-Mars · ... · T4 = Octobre
  // (partiel)") placee en caption sous les slides de comparaison - le detail
  // precis des mois couverts, pour ne jamais induire en erreur sur ce qu'un
  // trimestre partiel represente reellement.
  function quarterMonthsCaption(quarterScopes) {
    return quarterScopes.map(function (q) {
      var names = q.monthsPresent.map(function (m) { return MONTH_NAMES[m]; });
      var range = names.length > 1 ? (names[0] + "-" + names[names.length - 1]) : names[0];
      return q.key + " = " + range + (q.isPartial ? " (partiel)" : "");
    }).join("  ·  ");
  }

  // Couleur stable par trimestre : 4 teintes prises dans le degrade mensuel
  // deja existant (MONTH_COLORS, voir Charte graphique) plutot qu'une
  // nouvelle variable CSS pour un seul usage PPT - T1 reprend la teinte du
  // mois de mars, T2 juin, T3 septembre, T4 decembre (progression coherente
  // avec l'ordre des trimestres).
  var QUARTER_COLORS = [MONTH_COLORS[3], MONTH_COLORS[6], MONTH_COLORS[9], MONTH_COLORS[12]];
  function quarterColor(index) { return QUARTER_COLORS[index % QUARTER_COLORS.length]; }

  // Histogramme groupe GENERIQUE pour la comparaison trimestrielle : axe X =
  // une liste d'entites (CDV ou OBC), une couleur par TRIMESTRE, un groupe de
  // barres par entite - meme principe que renderMonthlyBarByEntityChart (axe
  // X = entites, serie = periode), decline ici sur le trimestre plutot que le
  // mois. Fonction dediee plutot qu'une adaptation de
  // renderMonthlyBarByEntityChart (deja utilisee par 2 vues live du site,
  // jamais modifiee pour un besoin PPT-only) - meme logique de factorisation
  // que renderPptxPrarchSplitChart, deja une fonction PPT-only separee.
  function renderQuarterlyEntityChart(canvasId, quarterScopes, entities, grid, totalsByEntity, unitPhrase) {
    destroyChart(canvasId);
    var nbBars = quarterScopes.length * entities.length;
    var barLabels = barDatalabelsOptions(nbBars);

    var datasets = quarterScopes.map(function (q, idx) {
      return {
        label: quarterChartLabel(q),
        data: entities.map(function (e) { return round2((grid[q.key] && grid[q.key][e.key]) || 0); }),
        backgroundColor: quarterColor(idx),
        borderColor: getCssVar("--surface-1"), borderWidth: 1, borderRadius: 3, maxBarThickness: 16,
        datalabels: barLabels,
      };
    });

    chartRegistry[canvasId] = new Chart(document.getElementById(canvasId), {
      type: "bar",
      data: { labels: entities.map(function (e) { return e.label; }), datasets: datasets },
      plugins: [ChartDataLabels],
      options: {
        responsive: true, maintainAspectRatio: false, animation: false,
        plugins: {
          legend: { position: "bottom", labels: { color: COLOR_TEXT, boxWidth: 10, boxHeight: 10 } },
          tooltip: {
            callbacks: {
              title: function (items) { return entities[items[0].dataIndex].title; },
              label: function (ctx) {
                var entity = entities[ctx.dataIndex];
                var total = round2(totalsByEntity[entity.key] || 0);
                return ctx.dataset.label + " : " + fmt(ctx.parsed.y) + " JH (" + pct(ctx.parsed.y, total) + " " + unitPhrase + ")";
              },
            },
          },
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: COLOR_MUTED, autoSkip: false } },
          y: { beginAtZero: true, grid: { color: COLOR_GRIDLINE }, ticks: { color: COLOR_MUTED }, title: { display: true, text: "Jours (JH)", color: COLOR_MUTED } },
        },
      },
    });
  }

  // Slide "Comparaison trimestrielle — Charges par CDV" : axe X = les 9 CDV
  // numerotees (transverses exclus, meme convention que renderCdvHistoryChart
  // - leur volume ecraserait l'echelle), serie = trimestre. JH interne+AT
  // confondus (pas de split, pour rester net - deja porte par la slide
  // mensuelle equivalente).
  function renderQuarterlyCdvChart(canvasId, quarterScopes) {
    var cdvParents = KPI_DATA.parents.filter(isCDVParent).sort(compareCdvOrder);
    var entities = cdvParents.map(function (p) { return { key: p, label: "CDV " + cdvNumber(p), title: p }; });
    var grid = {}, totalsByEntity = {};
    entities.forEach(function (e) { totalsByEntity[e.key] = 0; });
    quarterScopes.forEach(function (q) {
      grid[q.key] = {};
      entities.forEach(function (e) {
        var total = sumJH(q.rows.filter(function (r) { return r.parent === e.key; })).total;
        grid[q.key][e.key] = total;
        totalsByEntity[e.key] += total;
      });
    });
    renderQuarterlyEntityChart(canvasId, quarterScopes, entities, grid, totalsByEntity, "de la CDV");
  }

  // Slide "Comparaison trimestrielle — Consommé par OBC" : axe X = les
  // objets de cout budgetes + "Projets hors socle" (socleBuckets, meme
  // regroupement que computeObcItems/renderObcHistoryChart), serie =
  // trimestre. Consomme reel uniquement (le budget/prevision reste porte par
  // la slide OBC mensuelle, concept distinct d'une comparaison trimestrielle).
  function renderQuarterlyObcChart(canvasId, quarterScopes) {
    var keysOrder = KPI_DATA.budget.objets.map(function (o) { return o.objetCout; }).concat(["Hors Socle"]);
    var grid = {}, totalsByEntity = {};
    keysOrder.forEach(function (k) { totalsByEntity[k] = 0; });
    quarterScopes.forEach(function (q) {
      grid[q.key] = {};
      keysOrder.forEach(function (k) { grid[q.key][k] = 0; });
      socleBuckets(q.rows).forEach(function (b) {
        if (!(b.key in grid[q.key])) return;
        grid[q.key][b.key] = b.total;
        totalsByEntity[b.key] += b.total;
      });
    });
    var entities = keysOrder.filter(function (key) { return totalsByEntity[key] > 0; }).map(function (key) {
      var label = obcDisplayLabel(key);
      return { key: key, label: label, title: label };
    });
    renderQuarterlyEntityChart(canvasId, quarterScopes, entities, grid, totalsByEntity, "de l'OBC");
  }

  // Slide "Comparaison trimestrielle — Groupe d'activité" : axe X = les
  // trimestres (4 au plus), chaque barre EMPILEE par groupe d'activite
  // (14 + Non classé) - orientation inversee par rapport aux 2 graphiques
  // ci-dessus (14 series sur l'axe CDV serait illisible) ; couleurs = la
  // palette groupe d'activite deja existante (GROUPE_ACTIVITE_COLORS), pas
  // les couleurs trimestre - l'encodage couleur porte ici le groupe, pas la
  // periode (la periode est deja portee par l'axe X).
  function renderQuarterlyGroupeChart(canvasId, quarterScopes) {
    destroyChart(canvasId);
    var order = KPI_DATA.groupesActiviteOrder || [];
    var grid = {}, totalsByGroupe = {};
    order.forEach(function (g) { grid[g] = {}; totalsByGroupe[g] = 0; });
    quarterScopes.forEach(function (q) {
      groupeActiviteTotals(q.rows).forEach(function (d) {
        grid[d.key][q.key] = d.total;
        totalsByGroupe[d.key] += d.total;
      });
    });
    var activeGroups = order.filter(function (g) { return totalsByGroupe[g] > 0; });
    var quarterTotals = quarterScopes.map(function (q) { return round2(sumJH(q.rows).total); });

    var datasets = activeGroups.map(function (g) {
      return {
        label: g,
        data: quarterScopes.map(function (q) { return round2(grid[g][q.key] || 0); }),
        backgroundColor: GROUPE_ACTIVITE_COLORS[g] || COLOR_MUTED,
        borderColor: getCssVar("--surface-1"), borderWidth: 1, borderRadius: 3, maxBarThickness: 90, stack: "jh",
      };
    });
    if (datasets.length) datasets[datasets.length - 1].datalabels = stackedTotalDatalabelsOptions(quarterTotals);

    chartRegistry[canvasId] = new Chart(document.getElementById(canvasId), {
      type: "bar",
      data: { labels: quarterScopes.map(function (q) { return quarterChartLabel(q); }), datasets: datasets },
      plugins: [ChartDataLabels],
      options: {
        responsive: true, maintainAspectRatio: false, animation: false,
        plugins: {
          legend: { position: "bottom", labels: { color: COLOR_TEXT, boxWidth: 9, boxHeight: 9 } },
          tooltip: {
            callbacks: {
              label: function (ctx) {
                var qTotal = quarterTotals[ctx.dataIndex];
                return ctx.dataset.label + " : " + fmt(ctx.parsed.y) + " JH (" + pct(ctx.parsed.y, qTotal) + " du trimestre)";
              },
            },
          },
        },
        scales: {
          x: { stacked: true, grid: { display: false }, ticks: { color: COLOR_MUTED } },
          y: { stacked: true, beginAtZero: true, grid: { color: COLOR_GRIDLINE }, ticks: { color: COLOR_MUTED }, title: { display: true, text: "Jours (JH)", color: COLOR_MUTED } },
        },
      },
    });
  }

  // Slide "Comparaison trimestrielle — Indicateurs projets" : une barre par
  // trimestre (consomme JH), couleur = trimestre (coherent avec les slides
  // CDV/OBC trimestrielles) - les 2 autres indicateurs (nombre de projets,
  // etudes) sont donnes dans le tableau accompagnant cette slide, pas dans ce
  // graphique (3 metriques sur 1 seul histogramme aurait exige un axe double
  // peu lisible en projection).
  function renderQuarterlyProjetsChart(canvasId, quarterProjetsData) {
    destroyChart(canvasId);
    var barLabels = barDatalabelsOptions(quarterProjetsData.length);
    chartRegistry[canvasId] = new Chart(document.getElementById(canvasId), {
      type: "bar",
      data: {
        labels: quarterProjetsData.map(function (q) { return q.label; }),
        datasets: [{
          label: "Consommé",
          data: quarterProjetsData.map(function (q) { return round2(q.consomme); }),
          backgroundColor: quarterProjetsData.map(function (q, idx) { return quarterColor(idx); }),
          borderRadius: 4, maxBarThickness: 70, datalabels: barLabels,
        }],
      },
      plugins: [ChartDataLabels],
      options: {
        responsive: true, maintainAspectRatio: false, animation: false,
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { label: function (ctx) { return fmt(ctx.parsed.y) + " JH"; } } },
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: COLOR_MUTED } },
          y: { beginAtZero: true, grid: { color: COLOR_GRIDLINE }, ticks: { color: COLOR_MUTED }, title: { display: true, text: "Jours (JH)", color: COLOR_MUTED } },
        },
      },
    });
  }

  // ---------- Notes d'analyse automatiques (volet Notes du PPT, jamais sur les slides visibles) ----------

  // Les notes reprennent TOUJOURS les memes fonctions d'agregation que les
  // slides visibles correspondantes (byParent, groupeActiviteTotals,
  // renderPptxPrarchSplitChart/toRowLike, computeObcItems, projetAlertStatus)
  // - jamais un second calcul divergent des chiffres affiches. Style inspire
  // de docs/analyse_precedente.md (notes de commentaires du PPT precedent) :
  // phrases factuelles chiffrees ("on remarque que...", "il est a noter
  // que..."), anomalies signalees explicitement, jamais de commentaire sur la
  // performance individuelle d'un collaborateur meme si son nom figure dans
  // les donnees.

  function pptxPeriodePhrase(moisLabel, referenceYear, cumul) {
    return cumul
      ? "en cumul depuis janvier jusqu'à " + moisLabel + " " + referenceYear
      : "sur " + moisLabel + " " + referenceYear;
  }

  // ---- Perspective temporelle : mois selectionne vs mois precedent vs
  // moyenne des mois ecoules depuis janvier - infrastructure commune aux 4
  // notes. Toujours calculee sur le MOIS ISOLE selectionne (parametre `mois`),
  // independamment du mode cumul/isole choisi pour le contenu visible de la
  // slide - la tendance mensuelle n'a de sens qu'a granularite mensuelle. ----

  // Dernier mois du jeu de donnees : si le mois analyse est ce dernier mois,
  // les saisies peuvent etre encore incompletes (utilisateurs n'ayant pas
  // fini de renseigner le mois courant) - a signaler comme LIMITE, jamais
  // interprete comme une vraie variation.
  function isDernierMoisDataset(mois) {
    return mois === KPI_DATA.months[KPI_DATA.months.length - 1];
  }

  // Tendance generique : valueFn(mois) -> nombre, pour n'importe quelle
  // grandeur mensuelle (JH d'un sous-ensemble de lignes, nombre de projets
  // actifs, consomme d'un OBC...). Moyenne calculee sur les mois STRICTEMENT
  // anterieurs au mois selectionne (le mois lui-meme est exclu, pour rester
  // une reference exterieure independante).
  function genericMonthlyTrend(valueFn, mois) {
    var idx = KPI_DATA.months.indexOf(mois);
    var current = valueFn(mois);
    var prevMois = idx > 0 ? KPI_DATA.months[idx - 1] : null;
    var prevValue = prevMois !== null ? valueFn(prevMois) : null;
    var priorMonths = KPI_DATA.months.slice(0, idx);
    var avgPrior = priorMonths.length > 0
      ? priorMonths.reduce(function (s, m) { return s + valueFn(m); }, 0) / priorMonths.length
      : null;
    return { current: current, prevMois: prevMois, prevValue: prevValue, avgPrior: avgPrior, nbPriorMonths: priorMonths.length };
  }

  // Cas particulier : rows deja filtrees au perimetre voulu (une CDV, un
  // groupe d'activite...), tous mois confondus - somme JH interne+AT par mois.
  function monthlyTrend(rows, mois) {
    return genericMonthlyTrend(function (m) {
      return sumJH(rows.filter(function (r) { return r.mois === m; })).total;
    }, mois);
  }

  // Phrase d'ecart chiffree ("+12,4 JH (+16 %)") entre une valeur courante et
  // une reference - null si aucune reference disponible (premier mois de la
  // periode) ou si la reference est nulle (variation en % non calculable).
  function deltaPhrase(current, ref, formatFn, unit) {
    formatFn = formatFn || fmt;
    unit = unit === undefined ? " JH" : unit;
    if (ref === null || ref === undefined || ref === 0) return null;
    var diff = current - ref;
    var pctDiff = Math.round((diff / ref) * 100);
    var diffStr = (diff > 0 ? "+" : "") + formatFn(diff) + unit;
    var pctStr = (pctDiff > 0 ? "+" : "") + pctDiff + " %";
    return diffStr + " (" + pctStr + ")";
  }

  function pointDeVigilancePhrase(parts) {
    return parts.length ? "Point de vigilance : " + parts.join(" ; ") + "." : null;
  }

  var PPTX_NOTE_CONTEXTE_PLACEHOLDER = "À compléter (contexte métier) : ";

  // Slide 2 : repartition par CDV + Focus CDV 8.
  function buildCdvSlideNote(scopedRows, mois, moisLabel, referenceYear, cumul) {
    var periode = pptxPeriodePhrase(moisLabel, referenceYear, cumul);
    var cdvRowsAllMonths = filterByCdv(allRows, "cdv");
    var cdvData = byParent(filterByCdv(scopedRows, "cdv")).filter(function (d) { return d.total > 0; });
    var totalCdv = cdvData.reduce(function (s, d) { return s + d.total; }, 0);
    var lines = [];

    if (totalCdv === 0) {
      lines.push("Aucune donnée sur les 9 CDV numérotées " + periode + ".");
      lines.push(PPTX_NOTE_CONTEXTE_PLACEHOLDER);
      return lines.join("\n\n");
    }

    var sorted = cdvData.slice().sort(function (a, b) { return b.total - a.total; });
    var top = sorted[0];
    var topPct = Math.round((top.total / totalCdv) * 100);
    var topTrend = monthlyTrend(cdvRowsAllMonths.filter(function (r) { return r.parent === top.key; }), mois);
    var topDeltaPrev = deltaPhrase(topTrend.current, topTrend.prevValue);

    // -- Constat principal --
    var constat = "La CDV " + cdvNumber(top.key) + " domine la répartition " + periode + " avec " + fmt(top.total) +
      " JH (" + topPct + " % du consommé sur les 9 CDV)";
    constat += topDeltaPrev
      ? ", " + (topTrend.current >= topTrend.prevValue ? "en hausse" : "en baisse") + " de " + topDeltaPrev +
        " sur le seul mois de " + moisLabel + " par rapport à " + (MONTH_NAMES[topTrend.prevMois] || topTrend.prevMois) + "."
      : " (premier mois de la période disponible, pas de comparaison possible avec un mois antérieur).";
    lines.push(constat);

    // -- Detail : hierarchie et concentration --
    var top3 = sorted.slice(0, 3);
    var top3Total = top3.reduce(function (s, d) { return s + d.total; }, 0);
    var top3Pct = Math.round((top3Total / totalCdv) * 100);
    var hierarchie = top3.map(function (d) {
      return "CDV " + cdvNumber(d.key) + " (" + Math.round((d.total / totalCdv) * 100) + " %)";
    }).join(", ");
    lines.push("Les 3 CDV les plus consommatrices (" + hierarchie + ") concentrent à elles seules " + top3Pct +
      " % de la charge sur les 9 CDV " + periode + ".");

    // -- Detail : CDV en hausse/baisse notable (mois isole vs moyenne depuis janvier, seuil ±20 %) --
    var moverPhrases = [];
    cdvData.forEach(function (d) {
      var t = monthlyTrend(cdvRowsAllMonths.filter(function (r) { return r.parent === d.key; }), mois);
      if (!t.avgPrior) return;
      var pctChange = Math.round(((t.current - t.avgPrior) / t.avgPrior) * 100);
      if (pctChange >= 20) {
        moverPhrases.push("progression de la CDV " + cdvNumber(d.key) + " (" + fmt(t.current) + " JH sur " + moisLabel +
          ", +" + pctChange + " % vs moyenne des mois précédents)");
      } else if (pctChange <= -20) {
        moverPhrases.push("recul de la CDV " + cdvNumber(d.key) + " (" + fmt(t.current) + " JH sur " + moisLabel +
          ", " + pctChange + " % vs moyenne des mois précédents)");
      }
    });
    if (moverPhrases.length) {
      lines.push("Mouvements notables sur le mois : " + moverPhrases.join(" ; ") + ".");
    }

    // -- Focus CDV 8 : socle vs autres, + tendance du volume global de la CDV 8 --
    var cdv8Rows = scopedRows.filter(function (r) { return isCDV8Parent(r.parent); });
    var socle = sumJH(cdv8Rows.filter(function (r) { return r.socle === "Socle"; }));
    var autres = sumJH(cdv8Rows.filter(function (r) { return r.socle !== "Socle"; }));
    var totalCdv8 = socle.total + autres.total;
    if (totalCdv8 > 0) {
      var pctSocle = Math.round((socle.total / totalCdv8) * 100);
      var cdv8Trend = monthlyTrend(cdvRowsAllMonths.filter(function (r) { return isCDV8Parent(r.parent); }), mois);
      var cdv8DeltaAvg = deltaPhrase(cdv8Trend.current, cdv8Trend.avgPrior);
      var focusSentence = "Sur la CDV 8, les activités \"Socle\" représentent " + fmt(socle.total) + " JH (" + pctSocle +
        " %) du temps passé " + periode + ", contre " + fmt(autres.total) + " JH (" + (100 - pctSocle) + " %) pour le reste.";
      if (cdv8DeltaAvg) {
        focusSentence += " Le volume global de la CDV 8 sur le seul mois de " + moisLabel + " est " +
          (cdv8Trend.current >= cdv8Trend.avgPrior ? "au-dessus" : "en retrait") + " de sa moyenne depuis janvier (" + cdv8DeltaAvg + ").";
      }
      lines.push(focusSentence);
    }

    // -- Points de vigilance --
    var attention = [];
    var smallest = sorted[sorted.length - 1];
    if (smallest.key !== top.key) {
      var smallestPct = Math.round((smallest.total / totalCdv) * 100);
      if (smallestPct <= 5) {
        attention.push("la CDV " + cdvNumber(smallest.key) + " ne représente que " + smallestPct + " % du total (" +
          fmt(smallest.total) + " JH) sur cette période");
      }
    }
    if (isDernierMoisDataset(mois)) {
      attention.push("les données de " + moisLabel + " étant potentiellement le dernier mois disponible, les saisies peuvent encore être en cours (chiffres susceptibles d'évoluer)");
    }
    var vigilance = pointDeVigilancePhrase(attention);
    if (vigilance) lines.push(vigilance);

    lines.push(PPTX_NOTE_CONTEXTE_PLACEHOLDER);
    return lines.join("\n\n");
  }

  // Slide 3 : repartition par groupe d'activite.
  function buildActiviteSlideNote(scopedRows, mois, moisLabel, referenceYear, cumul) {
    var periode = pptxPeriodePhrase(moisLabel, referenceYear, cumul);
    var data = groupeActiviteTotals(scopedRows);
    var total = data.reduce(function (s, d) { return s + d.total; }, 0);
    if (total === 0) return "Aucune donnée d'activité " + periode + ".\n\n" + PPTX_NOTE_CONTEXTE_PLACEHOLDER;

    function rowsForGroupe(key) {
      return allRows.filter(function (r) { return (r.groupeActivite || "Non classé") === key; });
    }

    var sorted = data.slice().sort(function (a, b) { return b.total - a.total; });
    var top = sorted[0];
    var topPct = Math.round((top.total / total) * 100);
    var topTrend = monthlyTrend(rowsForGroupe(top.key), mois);
    var topDeltaAvg = deltaPhrase(topTrend.current, topTrend.avgPrior);

    var lines = [];
    var constat = "Le groupe \"" + top.key + "\" concentre la plus grosse part de l'activité du département " + periode +
      ", avec " + fmt(top.total) + " JH (" + topPct + " % du total)";
    constat += topDeltaAvg
      ? ", " + (topTrend.current >= topTrend.avgPrior ? "au-dessus" : "en retrait") + " de sa moyenne depuis janvier sur le seul mois de " + moisLabel + " (" + topDeltaAvg + ")."
      : ".";
    lines.push(constat);

    // -- Detail : groupes en hausse/baisse notable (seuil ±20 % vs moyenne), parmi les groupes representant au moins 5 % du total --
    var moverPhrases = [];
    sorted.forEach(function (d) {
      if ((d.total / total) < 0.05) return; // groupe marginal : variation non significative, bruit statistique
      var t = monthlyTrend(rowsForGroupe(d.key), mois);
      if (!t.avgPrior) return;
      var pctChange = Math.round(((t.current - t.avgPrior) / t.avgPrior) * 100);
      if (pctChange >= 20) {
        moverPhrases.push("le groupe \"" + d.key + "\" progresse (" + fmt(t.current) + " JH sur " + moisLabel + ", +" + pctChange + " % vs moyenne)");
      } else if (pctChange <= -20) {
        moverPhrases.push("le groupe \"" + d.key + "\" recule (" + fmt(t.current) + " JH sur " + moisLabel + ", " + pctChange + " % vs moyenne)");
      }
    });
    if (moverPhrases.length) {
      lines.push("Sur le seul mois de " + moisLabel + ", " + moverPhrases.join(" ; ") + ".");
    } else if (sorted[1]) {
      var second = sorted[1];
      var secondPct = Math.round((second.total / total) * 100);
      lines.push("Le groupe \"" + second.key + "\" suit, avec " + fmt(second.total) + " JH (" + secondPct +
        " %) ; aucun mouvement notable (±20 % ou plus vs moyenne) détecté sur les autres groupes significatifs ce mois-ci.");
    }

    // -- Points de vigilance --
    var attention = [];
    // Signale "Non classé" seulement s'il pese reellement dans la
    // repartition (meme seuil que les labels de camembert masques sous
    // DATALABELS_CONFIG.piePercentThreshold) - un residu de quelques JH ne
    // constitue pas une anomalie a signaler.
    var nonClasse = data.find(function (d) { return d.key === "Non classé"; });
    if (nonClasse && (nonClasse.total / total) >= DATALABELS_CONFIG.piePercentThreshold) {
      var ncPct = Math.round((nonClasse.total / total) * 100);
      attention.push("le volume \"Non classé\" représente " + fmt(nonClasse.total) + " JH (" + ncPct +
        " %) — des lignes dont le regroupement (Parent) ne correspond à aucun des groupes de la table de référence");
    }
    if (isDernierMoisDataset(mois)) {
      attention.push("les données de " + moisLabel + " étant potentiellement le dernier mois disponible, les saisies peuvent encore être en cours");
    }
    var vigilance = pointDeVigilancePhrase(attention);
    if (vigilance) lines.push(vigilance);

    lines.push(PPTX_NOTE_CONTEXTE_PLACEHOLDER);
    return lines.join("\n\n");
  }

  // Slide 4 : indicateurs sur les projets.
  function buildProjetsSlideNote(linesInScope, totalInterne, totalAt, moisRange, mois, moisLabel, referenceYear, cumul) {
    var periode = pptxPeriodePhrase(moisLabel, referenceYear, cumul);
    var lines = [];

    function activeLinesForMonth(m) {
      return KPI_DATA.projectLines.filter(function (l) { var jh = projetLineJH(l, m); return (jh.interne + jh.at) > 0; });
    }
    function activeCountForMonth(m) { return activeLinesForMonth(m).length; }
    function consommeForMonth(m) {
      return activeLinesForMonth(m).reduce(function (s, l) {
        var jh = projetLineJH(l, m);
        return s + jh.interne + jh.at;
      }, 0);
    }

    var nbTrend = genericMonthlyTrend(activeCountForMonth, mois);
    var consoTrend = genericMonthlyTrend(consommeForMonth, mois);
    var nbDeltaPrev = deltaPhrase(nbTrend.current, nbTrend.prevValue, fmtInt, "");
    var consoDeltaAvg = deltaPhrase(consoTrend.current, consoTrend.avgPrior);

    // -- Constat principal --
    var constat = fmtInt(linesInScope.length) + " projets sont suivis " + periode + ", pour un consommé total de " +
      fmt(totalInterne + totalAt) + " JH (" + fmt(totalInterne) + " JH interne, " + fmt(totalAt) + " JH AT).";
    lines.push(constat);

    // -- Detail : dynamique du seul mois selectionne (nb de projets actifs +
    // consomme) - en mode cumul, mois selectionne != perimetre affiche sur la
    // slide (janvier..mois), donc les deux chiffres different et meritent
    // d'etre restates ; en mode mois isole, ce sont EXACTEMENT les memes
    // chiffres que le constat principal - ne repeter que l'ecart, jamais le
    // chiffre deja donne (voir garde-fou "jamais de remplissage").
    var dynamiqueParts = [];
    if (cumul) {
      dynamiqueParts.push(fmtInt(nbTrend.current) + " projets actifs sur le seul mois de " + moisLabel +
        (nbDeltaPrev ? " (" + nbDeltaPrev + " vs " + (MONTH_NAMES[nbTrend.prevMois] || nbTrend.prevMois) + ")" : ""));
      dynamiqueParts.push(fmt(consoTrend.current) + " JH consommés ce même mois" +
        (consoDeltaAvg ? " (" + consoDeltaAvg + " vs moyenne des mois précédents)" : ""));
      lines.push("Dynamique du mois : " + dynamiqueParts.join(", ") + ".");
    } else {
      if (nbDeltaPrev) dynamiqueParts.push("nombre de projets actifs " + nbDeltaPrev + " vs " + (MONTH_NAMES[nbTrend.prevMois] || nbTrend.prevMois));
      if (consoDeltaAvg) dynamiqueParts.push("consommé " + consoDeltaAvg + " vs moyenne des mois précédents");
      if (dynamiqueParts.length) lines.push("Par rapport aux mois antérieurs : " + dynamiqueParts.join(" ; ") + ".");
    }

    // -- Detail : etudes, avec tendance --
    function etudesCountForMonth(m) {
      return new Set(filterByMonth(allRows, m).filter(function (r) { return r.type === "Etude"; }).map(function (r) { return r.activite; })).size;
    }
    var nbEtudes = new Set(
      filterByMonth(allRows, moisRange).filter(function (r) { return r.type === "Etude"; }).map(function (r) { return r.activite; })
    ).size;
    var etudesTrend = genericMonthlyTrend(etudesCountForMonth, mois);
    var etudesDelta = deltaPhrase(etudesTrend.current, etudesTrend.avgPrior, fmtInt, "");
    var etudesDetail = etudesDelta
      ? (cumul
          ? " (" + fmtInt(etudesTrend.current) + " sur le seul mois de " + moisLabel + ", " + etudesDelta + " vs moyenne)"
          : " (" + etudesDelta + " vs moyenne des mois précédents)")
      : "";
    lines.push(fmtInt(nbEtudes) + " études distinctes ont été suivies " + periode + etudesDetail + ".");

    // -- Repartition PRARCH / Hors Socle / Non classe (nb + consomme), avec evolution de la part hors socle --
    var groups = { "PRARCH": [], "Hors Socle": [], "Non classé": [] };
    linesInScope.forEach(function (l) {
      var key = l.classification === "PRARCH" ? "PRARCH" : (l.classification === "Hors Socle" ? "Hors Socle" : "Non classé");
      groups[key].push(l);
    });
    var nbTotal = linesInScope.length;
    var consommeParGroupe = {};
    Object.keys(groups).forEach(function (k) { consommeParGroupe[k] = sumJH(groups[k].map(toRowLike)).total; });
    var consommeTotalClasse = consommeParGroupe["PRARCH"] + consommeParGroupe["Hors Socle"] + consommeParGroupe["Non classé"];

    if (nbTotal > 0) {
      var pctNbPrarch = Math.round((groups["PRARCH"].length / nbTotal) * 100);
      var pctNbHorsSocle = Math.round((groups["Hors Socle"].length / nbTotal) * 100);
      lines.push("En nombre de projets, " + pctNbHorsSocle + " % sont classés \"Hors Socle\" et " + pctNbPrarch + " % \"PRARCH\".");
    }
    if (consommeTotalClasse > 0) {
      var pctConsHorsSocle = Math.round((consommeParGroupe["Hors Socle"] / consommeTotalClasse) * 100);
      var pctConsPrarch = Math.round((consommeParGroupe["PRARCH"] / consommeTotalClasse) * 100);
      lines.push("Côté consommé en revanche, les projets \"Hors Socle\" pèsent " + pctConsHorsSocle + " % du JH (contre " +
        pctConsPrarch + " % pour PRARCH) : le consommé est donc concentré sur un nombre plus restreint de projets hors socle de grande ampleur.");
    }
    if (groups["Non classé"].length > 0) {
      lines.push(fmtInt(groups["Non classé"].length) + " ligne(s) restent \"Non classées\" (" +
        fmt(consommeParGroupe["Non classé"]) + " JH) — sans classification PRARCH/Hors Socle reconstruite.");
    }

    // -- Alertes : compte + concentration par CDV/regroupement, PAS de trend
    // (projetAlertStatus se base sur la derniere saisie connue et le dernier
    // mois disponible dans les donnees, jamais sur la periode affichee - un
    // seul instantane, pas une serie temporelle : impossible de dire si "ca
    // s'aggrave" sans historique de generations precedentes - le signaler
    // comme LIMITE plutot que d'inventer une tendance). Meme reference que
    // les tuiles de la Vue Projet.
    var alertLines = KPI_DATA.projectLines.filter(function (l) { return projetAlertStatus(l) !== null; });
    var nbSansSaisie = alertLines.filter(function (l) { return projetAlertStatus(l) === "sans-saisie"; }).length;
    var nbInactifs = alertLines.filter(function (l) { return projetAlertStatus(l) === "inactif"; }).length;
    if (nbSansSaisie > 0 || nbInactifs > 0) {
      lines.push("À signaler : " + fmtInt(nbSansSaisie) + " ligne(s) sans aucune saisie sur toute la période disponible, et " +
        fmtInt(nbInactifs) + " ligne(s) inactive(s) depuis 3 mois ou plus (par rapport au dernier mois de saisie connu de chaque ligne).");

      var alertsByParent = {};
      alertLines.forEach(function (l) {
        var key = l.parent || "Sans CDV";
        alertsByParent[key] = (alertsByParent[key] || 0) + 1;
      });
      var alertsRanked = Object.keys(alertsByParent).map(function (k) { return { key: k, count: alertsByParent[k] }; })
        .sort(function (a, b) { return b.count - a.count; });
      if (alertsRanked.length) {
        var topAlert = alertsRanked[0];
        var topAlertLabel = isCDVParent(topAlert.key) ? "CDV " + cdvNumber(topAlert.key) : topAlert.key;
        lines.push("Le regroupement qui concentre le plus de lignes en alerte est " + topAlertLabel + " (" +
          fmtInt(topAlert.count) + " sur " + fmtInt(alertLines.length) + " au total). Cet instantané ne permet pas de dire si la situation s'aggrave ou se résorbe : seule une comparaison avec une génération antérieure du PPT le permettrait.");
      }
    }

    // -- Points de vigilance --
    var attention = [];
    if (isDernierMoisDataset(mois)) {
      attention.push("les données de " + moisLabel + " étant potentiellement le dernier mois disponible, les saisies peuvent encore être en cours (nombre de projets actifs et consommé du mois susceptibles d'évoluer)");
    }
    var vigilance = pointDeVigilancePhrase(attention);
    if (vigilance) lines.push(vigilance);

    lines.push(PPTX_NOTE_CONTEXTE_PLACEHOLDER);
    return lines.join("\n\n");
  }

  // Slide 5 : etat du consomme par code OBC.
  function buildObcSlideNote(items2, horsSocleItem2, mois, moisLabel, referenceYear, cumul) {
    var periode = pptxPeriodePhrase(moisLabel, referenceYear, cumul);
    var socleItems = items2.filter(function (i) { return i.key !== "Hors Socle"; });
    var budgeted = socleItems.filter(function (i) { return i.budget; });
    var lines = [];

    function obcMonthlyValue(key, m) {
      var bucket = socleBuckets(filterByMonth(allRows, m)).find(function (b) { return b.key === key; });
      return bucket ? bucket.total : 0;
    }

    var overBudget = budgeted.filter(function (i) { return i.pctBudget !== null && i.pctBudget > 100; })
      .sort(function (a, b) { return b.pctBudget - a.pctBudget; });
    if (overBudget.length > 0) {
      var worst = overBudget[0];
      var worstTrend = genericMonthlyTrend(function (m) { return obcMonthlyValue(worst.key, m); }, mois);
      var worstDelta = deltaPhrase(worstTrend.current, worstTrend.avgPrior);
      var worstDetail = worstDelta
        ? (cumul ? ", " + fmt(worstTrend.current) + " JH sur le seul mois de " + moisLabel + " (" + worstDelta + " vs moyenne)"
                 : ", " + worstDelta + " vs moyenne des mois précédents")
        : "";
      lines.push("L'OBC " + worst.key + " dépasse son budget annuel validé " + periode + " : " + fmt(worst.total) +
        " JH consommés pour " + fmt(worst.budget.validTotal) + " JH validés (" + Math.round(worst.pctBudget) +
        " % du budget, écart de " + (worst.ecart >= 0 ? "+" : "") + fmt(worst.ecart) + " JH)" + worstDetail + ".");
      if (overBudget.length > 1) {
        lines.push("D'autres OBC dépassent également leur budget sur cette période : " +
          overBudget.slice(1).map(function (i) { return i.key + " (" + Math.round(i.pctBudget) + " %)"; }).join(", ") + ".");
      }
    } else if (budgeted.length > 0) {
      lines.push("Aucun OBC ne dépasse son budget annuel validé " + periode + ".");
    }

    var topConsomme = budgeted.slice().sort(function (a, b) { return b.total - a.total; })[0];
    if (topConsomme && (overBudget.length === 0 || topConsomme.key !== overBudget[0].key)) {
      var topTrend = genericMonthlyTrend(function (m) { return obcMonthlyValue(topConsomme.key, m); }, mois);
      var topDelta = deltaPhrase(topTrend.current, topTrend.avgPrior);
      var topDetail = topDelta
        ? (cumul ? " (" + fmt(topTrend.current) + " JH sur le seul mois de " + moisLabel + ", " + topDelta + " vs moyenne)"
                 : " (" + topDelta + " vs moyenne des mois précédents)")
        : "";
      lines.push("L'OBC " + topConsomme.key + " reste le plus consommateur en volume sur cette période, avec " +
        fmt(topConsomme.total) + " JH" + topDetail + ".");
    }

    if (horsSocleItem2 && horsSocleItem2.total > 0) {
      var totalGeneral = socleItems.reduce(function (s, i) { return s + i.total; }, 0) + horsSocleItem2.total;
      var pctHorsSocle = Math.round((horsSocleItem2.total / totalGeneral) * 100);
      var horsSocleTrend = genericMonthlyTrend(function (m) { return obcMonthlyValue("Hors Socle", m); }, mois);
      var horsSocleDelta = deltaPhrase(horsSocleTrend.current, horsSocleTrend.avgPrior);
      lines.push("Les projets hors socle représentent " + fmt(horsSocleItem2.total) + " JH " + periode + ", soit " +
        pctHorsSocle + " % du consommé total (OBC budgétés + hors socle), sans budget annuel dédié" +
        (horsSocleDelta ? " (" + horsSocleDelta + " sur le seul mois de " + moisLabel + " vs moyenne des mois précédents)" : "") + ".");
    }

    // -- Points de vigilance --
    var attention = [];
    var noBudget = socleItems.filter(function (i) { return !i.budget; });
    if (noBudget.length > 0) {
      attention.push(fmtInt(noBudget.length) + " objet(s) de coût sans budget annuel validé renseigné (" +
        noBudget.map(function (i) { return i.key; }).join(", ") + ") — écart non calculable pour ces lignes");
    }
    if (isDernierMoisDataset(mois)) {
      attention.push("les données de " + moisLabel + " étant potentiellement le dernier mois disponible, les saisies peuvent encore être en cours");
    }
    var vigilance = pointDeVigilancePhrase(attention);
    if (vigilance) lines.push(vigilance);

    lines.push(PPTX_NOTE_CONTEXTE_PLACEHOLDER);
    return lines.join("\n\n");
  }

  // ---------- Notes d'analyse automatiques - slides de comparaison trimestrielle (2026-10-15) ----------
  //
  // Meme ton/structure que les 4 notes mensuelles ci-dessus (constat
  // principal -> detail chiffre -> points de vigilance -> placeholder), mais
  // la comparaison se fait trimestre vs trimestre PRECEDENT (parmi les
  // trimestres affiches) plutot que mois vs mois precedent - quarterlyTrend
  // est le pendant de genericMonthlyTrend/monthlyTrend pour cet axe.

  function quarterlyTrend(valueFn, quarterScopes, currentIdx) {
    var current = valueFn(quarterScopes[currentIdx]);
    var prevQ = currentIdx > 0 ? quarterScopes[currentIdx - 1] : null;
    var prevValue = prevQ ? valueFn(prevQ) : null;
    return { current: current, prevQ: prevQ, prevValue: prevValue };
  }

  function buildQuarterlyCdvNote(quarterScopes) {
    var lines = [];
    if (quarterScopes.length < 2) {
      lines.push("Un seul trimestre disponible à ce jour (" + quarterScopes[0].key + ") : pas encore de comparaison trimestrielle possible.");
      lines.push(PPTX_NOTE_CONTEXTE_PLACEHOLDER);
      return lines.join("\n\n");
    }
    var cdvParents = KPI_DATA.parents.filter(isCDVParent).sort(compareCdvOrder);
    var quarterTotals = quarterScopes.map(function (q) { return round2(sumJH(filterByCdv(q.rows, "cdv")).total); });
    var maxIdx = quarterTotals.indexOf(Math.max.apply(null, quarterTotals));
    var topQ = quarterScopes[maxIdx];

    lines.push("Sur l'année disponible, " + topQ.key + " concentre la charge la plus importante sur les 9 CDV (" +
      fmt(quarterTotals[maxIdx]) + " JH)" + (topQ.isPartial ? ", trimestre encore partiel à ce jour." : "."));

    var lastIdx = quarterScopes.length - 1;
    var moverPhrases = [];
    cdvParents.forEach(function (p) {
      var t = quarterlyTrend(function (q) { return sumJH(q.rows.filter(function (r) { return r.parent === p; })).total; }, quarterScopes, lastIdx);
      if (!t.prevValue) return;
      var pctChange = Math.round(((t.current - t.prevValue) / t.prevValue) * 100);
      if (pctChange >= 20) {
        moverPhrases.push("CDV " + cdvNumber(p) + " en hausse (" + fmt(t.current) + " JH, +" + pctChange + " % vs " + t.prevQ.key + ")");
      } else if (pctChange <= -20) {
        moverPhrases.push("CDV " + cdvNumber(p) + " en baisse (" + fmt(t.current) + " JH, " + pctChange + " % vs " + t.prevQ.key + ")");
      }
    });
    if (moverPhrases.length) {
      lines.push("Entre " + quarterScopes[lastIdx - 1].key + " et " + quarterScopes[lastIdx].key + ", mouvements notables : " + moverPhrases.join(" ; ") + ".");
    }

    var attention = [];
    if (quarterScopes[lastIdx].isPartial) {
      attention.push(quarterScopes[lastIdx].key + " n'est que partiellement couvert à ce jour (" +
        quarterScopes[lastIdx].monthsPresent.length + " mois sur 3) : sa comparaison avec un trimestre complet reste indicative");
    }
    var vigilance = pointDeVigilancePhrase(attention);
    if (vigilance) lines.push(vigilance);

    lines.push(PPTX_NOTE_CONTEXTE_PLACEHOLDER);
    return lines.join("\n\n");
  }

  function buildQuarterlyGroupeNote(quarterScopes) {
    var lines = [];
    if (quarterScopes.length < 2) {
      lines.push("Un seul trimestre disponible à ce jour (" + quarterScopes[0].key + ") : pas encore de comparaison trimestrielle possible.");
      lines.push(PPTX_NOTE_CONTEXTE_PLACEHOLDER);
      return lines.join("\n\n");
    }
    var order = KPI_DATA.groupesActiviteOrder || [];
    function rowsForGroupe(key) { return allRows.filter(function (r) { return (r.groupeActivite || "Non classé") === key; }); }
    var totalsByGroupe = {};
    order.forEach(function (g) { totalsByGroupe[g] = round2(sumJH(rowsForGroupe(g)).total); });
    var grandTotal = order.reduce(function (s, g) { return s + totalsByGroupe[g]; }, 0);
    var sorted = order.filter(function (g) { return totalsByGroupe[g] > 0; }).sort(function (a, b) { return totalsByGroupe[b] - totalsByGroupe[a]; });
    var top = sorted[0];
    lines.push("Sur l'année disponible, le groupe \"" + top + "\" domine la répartition de l'activité (" +
      fmt(totalsByGroupe[top]) + " JH, " + Math.round((totalsByGroupe[top] / grandTotal) * 100) + " % du total).");

    var lastIdx = quarterScopes.length - 1;
    var moverPhrases = [];
    sorted.forEach(function (g) {
      if ((totalsByGroupe[g] / grandTotal) < 0.05) return; // groupe marginal : variation non significative
      var t = quarterlyTrend(function (q) { return sumJH(rowsForGroupe(g).filter(function (r) { return q.monthsPresent.indexOf(r.mois) !== -1; })).total; }, quarterScopes, lastIdx);
      if (!t.prevValue) return;
      var pctChange = Math.round(((t.current - t.prevValue) / t.prevValue) * 100);
      if (pctChange >= 20) {
        moverPhrases.push("\"" + g + "\" progresse (" + fmt(t.current) + " JH, +" + pctChange + " % vs " + t.prevQ.key + ")");
      } else if (pctChange <= -20) {
        moverPhrases.push("\"" + g + "\" recule (" + fmt(t.current) + " JH, " + pctChange + " % vs " + t.prevQ.key + ")");
      }
    });
    if (moverPhrases.length) {
      lines.push("Entre " + quarterScopes[lastIdx - 1].key + " et " + quarterScopes[lastIdx].key + " : " + moverPhrases.join(" ; ") + ".");
    }

    var attention = [];
    if (quarterScopes[lastIdx].isPartial) {
      attention.push(quarterScopes[lastIdx].key + " n'est que partiellement couvert à ce jour (" +
        quarterScopes[lastIdx].monthsPresent.length + " mois sur 3) : sa comparaison avec un trimestre complet reste indicative");
    }
    var vigilance = pointDeVigilancePhrase(attention);
    if (vigilance) lines.push(vigilance);

    lines.push(PPTX_NOTE_CONTEXTE_PLACEHOLDER);
    return lines.join("\n\n");
  }

  function buildQuarterlyProjetsNote(quarterProjetsData) {
    var lines = [];
    if (quarterProjetsData.length < 2) {
      lines.push("Un seul trimestre disponible à ce jour (" + quarterProjetsData[0].key + ") : pas encore de comparaison trimestrielle possible.");
      lines.push(PPTX_NOTE_CONTEXTE_PLACEHOLDER);
      return lines.join("\n\n");
    }
    var lastIdx = quarterProjetsData.length - 1;
    var last = quarterProjetsData[lastIdx];
    var prev = quarterProjetsData[lastIdx - 1];
    var deltaConsomme = deltaPhrase(last.consomme, prev.consomme);
    var deltaProjets = deltaPhrase(last.nbProjets, prev.nbProjets, fmtInt, "");

    lines.push("Sur " + last.key + (last.isPartial ? " (partiel)" : "") + ", le département a consommé " + fmt(last.consomme) +
      " JH sur " + fmtInt(last.nbProjets) + " projet(s) actif(s)" +
      (deltaConsomme ? ", contre " + fmt(prev.consomme) + " JH sur " + prev.key + " (" + deltaConsomme + ")." : "."));

    if (deltaProjets) {
      lines.push("Le nombre de projets actifs évolue de " + deltaProjets + " entre " + prev.key + " et " + last.key + ".");
    }

    var etudesSorted = quarterProjetsData.slice().sort(function (a, b) { return b.nbEtudes - a.nbEtudes; });
    lines.push("Études distinctes par trimestre : " + quarterProjetsData.map(function (q) { return q.key + " = " + fmtInt(q.nbEtudes); }).join(", ") +
      " (maximum : " + etudesSorted[0].key + ").");

    lines.push("Point de vigilance : les alertes \"sans saisie\"/\"inactif > 3 mois\" (voir slide \"Indicateurs sur les projets\") restent calculées sur l'ensemble de l'historique, jamais par trimestre — elles ne sont donc pas déclinées ici." +
      (last.isPartial ? " " + last.key + " n'est par ailleurs que partiellement couvert à ce jour." : ""));

    lines.push(PPTX_NOTE_CONTEXTE_PLACEHOLDER);
    return lines.join("\n\n");
  }

  function buildQuarterlyObcNote(quarterScopes) {
    var lines = [];
    if (quarterScopes.length < 2) {
      lines.push("Un seul trimestre disponible à ce jour (" + quarterScopes[0].key + ") : pas encore de comparaison trimestrielle possible.");
      lines.push(PPTX_NOTE_CONTEXTE_PLACEHOLDER);
      return lines.join("\n\n");
    }
    var budgetedKeys = KPI_DATA.budget.objets.map(function (o) { return o.objetCout; });
    var lastIdx = quarterScopes.length - 1;

    var moverPhrases = [];
    budgetedKeys.forEach(function (key) {
      var t = quarterlyTrend(function (q) {
        var b = socleBuckets(q.rows).find(function (x) { return x.key === key; });
        return b ? b.total : 0;
      }, quarterScopes, lastIdx);
      if (!t.prevValue) return;
      var pctChange = Math.round(((t.current - t.prevValue) / t.prevValue) * 100);
      if (Math.abs(pctChange) >= 20) {
        moverPhrases.push(key + " " + (pctChange > 0 ? "en hausse" : "en baisse") + " (" + fmt(t.current) + " JH, " +
          (pctChange > 0 ? "+" : "") + pctChange + " % vs " + t.prevQ.key + ")");
      }
    });
    if (moverPhrases.length) {
      lines.push("Entre " + quarterScopes[lastIdx - 1].key + " et " + quarterScopes[lastIdx].key + ", mouvements notables sur le consommé par OBC : " +
        moverPhrases.join(" ; ") + ".");
    } else {
      lines.push("Aucun OBC budgété ne présente de mouvement notable (±20 % ou plus) entre " + quarterScopes[lastIdx - 1].key + " et " + quarterScopes[lastIdx].key + ".");
    }

    var horsSocleTrend = quarterlyTrend(function (q) {
      var b = socleBuckets(q.rows).find(function (x) { return x.key === "Hors Socle"; });
      return b ? b.total : 0;
    }, quarterScopes, lastIdx);
    var horsSocleDelta = deltaPhrase(horsSocleTrend.current, horsSocleTrend.prevValue);
    if (horsSocleDelta) {
      lines.push("Les projets hors socle évoluent de " + horsSocleDelta + " entre " + quarterScopes[lastIdx - 1].key + " et " + quarterScopes[lastIdx].key + ".");
    }

    var attention = [];
    if (quarterScopes[lastIdx].isPartial) {
      attention.push(quarterScopes[lastIdx].key + " n'est que partiellement couvert à ce jour (" +
        quarterScopes[lastIdx].monthsPresent.length + " mois sur 3) : sa comparaison avec un trimestre complet reste indicative");
    }
    var vigilance = pointDeVigilancePhrase(attention);
    if (vigilance) lines.push(vigilance);

    lines.push(PPTX_NOTE_CONTEXTE_PLACEHOLDER);
    return lines.join("\n\n");
  }

  function buildPresentationSlides(mois, moisRange, cumul, moisLabel, referenceYear) {
    var pptx = new window.PptxGenJS();
    pptx.defineLayout({ name: "PPTX_16x9", width: 13.333, height: 7.5 });
    pptx.layout = "PPTX_16x9";

    var scopedRows = filterByMonth(allRows, moisRange);
    var cdvChargesImg, cdv8FocusImg, groupeActiviteImg, prarchNbImg, prarchConsommeImg, obcImg;
    var quarterlyCdvImg, quarterlyGroupeImg, quarterlyProjetsImg, quarterlyObcImg;

    // ---- Comparaison trimestrielle (slides 6-9) - TOUJOURS sur l'annee
    // complete disponible (allRows/KPI_DATA.months), independamment du
    // mois/cumul choisi ci-dessous pour les slides 2-5 (decision du
    // 2026-10-15 : comparer T1 vs T2 vs T3 n'a de sens qu'en vue d'ensemble).
    var quarterScopes = buildQuarterScopes(allRows);
    var quarterProjetsData = quarterScopes.map(function (q) {
      var qLines = KPI_DATA.projectLines.filter(function (l) {
        var jh = projetLineJH(l, q.monthsPresent);
        return (jh.interne + jh.at) > 0;
      });
      var qInterne = 0, qAt = 0;
      qLines.forEach(function (l) {
        var jh = projetLineJH(l, q.monthsPresent);
        qInterne += jh.interne; qAt += jh.at;
      });
      var qEtudes = new Set(q.rows.filter(function (r) { return r.type === "Etude"; }).map(function (r) { return r.activite; })).size;
      return { key: q.key, label: quarterChartLabel(q), isPartial: q.isPartial, nbProjets: qLines.length, consomme: round2(qInterne + qAt), nbEtudes: qEtudes };
    });
    var TOTAL_SLIDES = 5 + (quarterScopes.length > 0 ? 4 : 0);

    // Chiffres clés partagés entre plusieurs slides (bandeau de cartes) -
    // calcules une seule fois ici, jamais un second calcul divergent des
    // chiffres deja affiches ailleurs (memes fonctions que les vues live et
    // que les notes d'analyse : projetLineJH, projetAlertStatus...).
    var linesInScope = KPI_DATA.projectLines.filter(function (l) {
      var jh = projetLineJH(l, moisRange);
      return (jh.interne + jh.at) > 0;
    });
    var totalInterne = 0, totalAt = 0;
    linesInScope.forEach(function (l) {
      var jh = projetLineJH(l, moisRange);
      totalInterne += jh.interne; totalAt += jh.at;
    });
    var nbEtudesAll = new Set(
      filterByMonth(allRows, moisRange).filter(function (r) { return r.type === "Etude"; }).map(function (r) { return r.activite; })
    ).size;
    // Alertes : TOUJOURS sur l'ensemble des lignes projet, independamment du
    // mois/cumul choisi (projetAlertStatus se base sur la derniere saisie
    // connue et le dernier mois disponible dans les donnees, jamais sur la
    // periode affichee - meme reference que les tuiles de la Vue Projet et
    // les notes d'analyse).
    var nbSansSaisieAll = KPI_DATA.projectLines.filter(function (l) { return projetAlertStatus(l) === "sans-saisie"; }).length;
    var nbInactifsAll = KPI_DATA.projectLines.filter(function (l) { return projetAlertStatus(l) === "inactif"; }).length;
    // JH "Activités Post Projets" (categorie a part, plus des lignes projet -
    // voir isPostProjetRow) sur la periode selectionnee - calcule directement
    // depuis allRows (jamais affiche ailleurs sur le site a ce jour, hormis
    // ici et le KPI "Activités projets terminés" de la Vue Collaborateur).
    var opesecTotal = sumJH(filterByMonth(allRows.filter(isPostProjetRow), moisRange)).total;
    var generatedDateStr = "Généré le " + new Date().toLocaleDateString("fr-FR") + " à " +
      new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

    return loadPptxLogo().then(function (logo) {
      // Logo en tete de CHAQUE slide (coin haut-droit), ratio respecte -
      // absent silencieusement si site/assets/logo.png n'existe pas encore
      // (voir loadPptxLogo). Titre reduit a w:10.9 (au lieu de 12.5) pour lui
      // laisser sa place sans jamais se chevaucher.
      function addLogo(slide) {
        if (!logo) return;
        var w = PPTX_LOGO_WIDTH_IN, h = w * logo.ratio;
        slide.addImage({ data: logo.dataUrl, x: 13.333 - 0.4 - w, y: 0.25, w: w, h: h });
      }

      function addSlideTitle(slide, text) {
        slide.addText(text, { x: 0.4, y: 0.3, w: 10.9, h: 0.6, fontSize: 22, bold: true, color: PPTX_COLOR_PRIMARY, fontFace: PPTX_FONT });
        addLogo(slide);
      }

      // Bandeau de cartes "chiffres cles" (fond plein + gros chiffre +
      // libelle), meme esprit que les stat-tiles du site - remplit l'espace
      // sous le titre au lieu de laisser une slide clairsemee. Fonds alternes
      // --color-surface-alt-1/2 (bleu gris / beige clair, charte), texte
      // fonce par defaut (lisible sur ces deux fonds clairs) ; valueColor
      // optionnel par carte pour les cartes d'alerte (rouge/orange statut).
      function addKpiCards(slide, cards, x, y, w, h) {
        var gap = 0.14;
        var cardW = (w - gap * (cards.length - 1)) / cards.length;
        cards.forEach(function (card, i) {
          var cx = x + i * (cardW + gap);
          var fill = i % 2 === 0 ? PPTX_COLOR_SURFACE_ALT_1 : PPTX_COLOR_SURFACE_ALT_2;
          slide.addShape(pptx.ShapeType.roundRect, {
            x: cx, y: y, w: cardW, h: h, rectRadius: 0.06,
            fill: { color: fill }, line: { type: "none" },
          });
          slide.addText(card.value, {
            x: cx + 0.05, y: y + 0.08, w: cardW - 0.1, h: h * 0.55,
            fontSize: cards.length > 5 ? 18 : 22, bold: true, align: "center", valign: "bottom",
            color: card.valueColor || "0B0B0B", fontFace: PPTX_FONT,
          });
          slide.addText(card.label, {
            x: cx + 0.05, y: y + h * 0.6, w: cardW - 0.1, h: h * 0.38,
            fontSize: 9.5, align: "center", valign: "top",
            color: "52514E", fontFace: PPTX_FONT,
          });
        });
      }

      // Pied de slide discret (source, periode, date de generation, numero) -
      // sur TOUTES les slides sauf la slide de titre (qui a deja sa propre
      // date/periode bien plus visible en plein milieu de la slide).
      // `periodeOverride` (slides 6-9 uniquement) : les slides de comparaison
      // trimestrielle ne sont jamais scopees par le mois/cumul choisi pour
      // les slides 2-5 (voir plus haut) - le pied de page doit donc le dire
      // explicitement plutot que de reafficher un mois trompeur.
      function addSlideFooter(slide, slideNum, periodeOverride) {
        var periodeText = periodeOverride || (moisLabel + " " + referenceYear + (cumul ? " (cumul depuis janvier)" : ""));
        slide.addText(
          "Source : export Sciforma · " + periodeText + " · " + generatedDateStr,
          { x: 0.4, y: 7.08, w: 10.6, h: 0.3, fontSize: 8.5, italic: true, color: "898781", fontFace: PPTX_FONT }
        );
        slide.addText(slideNum + " / " + TOTAL_SLIDES, { x: 11.9, y: 7.08, w: 1.0, h: 0.3, fontSize: 8.5, italic: true, color: "898781", align: "right", fontFace: PPTX_FONT });
      }

      // ---- Slide 1 : Titre ----
      var titleSlide = pptx.addSlide();
      titleSlide.background = { color: "FFFFFF" };
      addLogo(titleSlide);
      titleSlide.addText("Indicateurs Département d'Architecture", { x: 0.7, y: 2.15, w: 12, h: 0.9, fontSize: 34, bold: true, color: PPTX_COLOR_PRIMARY, fontFace: PPTX_FONT });
      titleSlide.addText(moisLabel + " " + referenceYear + (cumul ? " — cumul depuis janvier" : ""),
        { x: 0.7, y: 3.05, w: 12, h: 0.6, fontSize: 20, color: "52514E", fontFace: PPTX_FONT });
      titleSlide.addShape(pptx.ShapeType.rect, { x: 0.7, y: 3.75, w: 2.6, h: 0.035, fill: { color: PPTX_COLOR_ACCENT }, line: { type: "none" } });
      addKpiCards(titleSlide, [
        { value: fmt(sumJH(scopedRows).total), label: "Total JH (département)" },
        { value: fmtInt(linesInScope.length), label: "Projets suivis" },
        { value: fmtInt(nbSansSaisieAll + nbInactifsAll), label: "Alertes projet (sans saisie + inactif)" },
      ], 1.9, 4.15, 9.53, 1.35);
      titleSlide.addText(generatedDateStr, { x: 0.7, y: 6.9, w: 12, h: 0.4, fontSize: 11, italic: true, color: "898781", fontFace: PPTX_FONT });

      return captureOffscreenChart("pptx-tmp-cdv-charges-chart", 700, 480, function (canvasId, wrapId) {
        renderParentChart(canvasId, wrapId, filterByCdv(scopedRows, "cdv"));
      }).then(function (img) {
        cdvChargesImg = img;
        return captureOffscreenChart("pptx-tmp-cdv8-focus-chart", 550, 480, function (canvasId) {
          renderCdv8FocusChart(canvasId, scopedRows);
        });
      }).then(function (img) {
        cdv8FocusImg = img;
        return captureOffscreenChart("pptx-tmp-groupe-chart", 900, 520, function (canvasId) {
          renderGroupeActiviteChart(canvasId, scopedRows);
        });
      }).then(function (img) {
        groupeActiviteImg = img;
        return captureOffscreenChart("pptx-tmp-prarch-nb-chart", 620, 400, function (canvasId) {
          renderPptxPrarchSplitChart(canvasId, linesInScope, false);
        }).then(function (img) {
          prarchNbImg = img;
          return captureOffscreenChart("pptx-tmp-prarch-conso-chart", 620, 400, function (canvasId) {
            renderPptxPrarchSplitChart(canvasId, linesInScope, true);
          });
        });
      }).then(function (img) {
        prarchConsommeImg = img;
        var obcRows = filterByMonth(allRows, moisRange);
        var nbMois = Array.isArray(moisRange) ? moisRange.length : 1;
        var items = computeObcItems(obcRows, nbMois);
        var horsSocleItem = items.find(function (i) { return i.key === "Hors Socle"; });
        var chartItems = items.filter(function (i) { return i.budget; });
        if (horsSocleItem) chartItems = chartItems.concat([horsSocleItem]);
        return captureOffscreenChart("pptx-tmp-obc-chart", 700, 513, function (canvasId, wrapId) {
          renderConsommeVsPrevisionChart(canvasId, wrapId, chartItems);
        });
      }).then(function (img) {
        obcImg = img;
        if (quarterScopes.length === 0) return null;
        return captureOffscreenChart("pptx-tmp-quarterly-cdv-chart", 900, 480, function (canvasId) {
          renderQuarterlyCdvChart(canvasId, quarterScopes);
        });
      }).then(function (img) {
        quarterlyCdvImg = img;
        if (quarterScopes.length === 0) return null;
        return captureOffscreenChart("pptx-tmp-quarterly-groupe-chart", 900, 480, function (canvasId) {
          renderQuarterlyGroupeChart(canvasId, quarterScopes);
        });
      }).then(function (img) {
        quarterlyGroupeImg = img;
        if (quarterScopes.length === 0) return null;
        return captureOffscreenChart("pptx-tmp-quarterly-projets-chart", 700, 420, function (canvasId) {
          renderQuarterlyProjetsChart(canvasId, quarterProjetsData);
        });
      }).then(function (img) {
        quarterlyProjetsImg = img;
        if (quarterScopes.length === 0) return null;
        return captureOffscreenChart("pptx-tmp-quarterly-obc-chart", 900, 480, function (canvasId) {
          renderQuarterlyObcChart(canvasId, quarterScopes);
        });
      }).then(function (img) {
        quarterlyObcImg = img;

        // ---- Slide 2 : Répartition des charges par CDV + Focus CDV 8 ----
        var s2 = pptx.addSlide();
        addSlideTitle(s2, "Répartition des charges par CDV — " + moisLabel + " " + referenceYear);
        if (cdvChargesImg) s2.addImage({ data: cdvChargesImg, x: 0.3, y: 1.1, w: 7.6, h: 5.8 });
        if (cdv8FocusImg) s2.addImage({ data: cdv8FocusImg, x: 8.1, y: 1.4, w: 4.9, h: 4.4 });
        s2.addText("Focus CDV 8 — socles vs autres activités", { x: 8.1, y: 5.9, w: 4.9, h: 0.4, fontSize: 12, italic: true, color: "898781", fontFace: PPTX_FONT });
        s2.addNotes(buildCdvSlideNote(scopedRows, mois, moisLabel, referenceYear, cumul));

        // ---- Slide 3 : Répartition des charges par activités ----
        var s3 = pptx.addSlide();
        addSlideTitle(s3, "Répartition des charges par activités — " + moisLabel + " " + referenceYear);
        var groupeTotals = groupeActiviteTotals(scopedRows);
        var groupeTotalAll = groupeTotals.reduce(function (s, d) { return s + d.total; }, 0);
        var groupeDominant = groupeTotals.slice().sort(function (a, b) { return b.total - a.total; })[0];
        addKpiCards(s3, [
          { value: fmt(groupeTotalAll), label: "Total JH réparti" },
          { value: groupeDominant ? groupeDominant.key : "—", label: "Groupe dominant" },
          { value: fmtInt(groupeTotals.length), label: "Groupes actifs" },
        ], 0.4, 1.1, 12.53, 1.0);
        if (groupeActiviteImg) s3.addImage({ data: groupeActiviteImg, x: 0.4, y: 2.2, w: 6.3, h: 4.3 });
        var groupeTableRows = [[pptxHeaderCell("Groupe d'activité"), pptxHeaderCell("JH"), pptxHeaderCell("Part")]];
        groupeTotals.forEach(function (d) {
          groupeTableRows.push([{ text: d.key }, { text: fmt(d.total) }, { text: pct(d.total, groupeTotalAll) }]);
        });
        s3.addTable(groupeTableRows, { x: 6.95, y: 2.2, w: 5.98, h: 4.3, fontSize: 9.5, fontFace: PPTX_FONT, border: { type: "solid", color: "E1E0D9", pt: 0.5 }, autoPage: false });
        s3.addText(
          groupeDominant
            ? "Lecture : « " + groupeDominant.key + " » concentre " + pct(groupeDominant.total, groupeTotalAll) + " de la charge (" + fmt(groupeDominant.total) + " JH) sur " + groupeTotals.length + " groupe(s) actif(s)."
            : "Aucune donnée sur ce périmètre.",
          { x: 0.4, y: 6.6, w: 12.53, h: 0.4, fontSize: 10.5, italic: true, color: "52514E", fontFace: PPTX_FONT }
        );
        addSlideFooter(s3, 3);
        s3.addNotes(buildActiviteSlideNote(scopedRows, mois, moisLabel, referenceYear, cumul));

        // ---- Slide 4 : Indicateurs sur les projets ----
        var s4 = pptx.addSlide();
        addSlideTitle(s4, "Indicateurs sur les projets — " + moisLabel + " " + referenceYear);
        // KPI "Sans saisie" retire de cette diapo (doublon avec la tuile
        // "Sans aucune saisie (planif)" desormais mise en avant sur le site) -
        // nbSansSaisieAll reste calcule plus haut car toujours utilise par la
        // slide 1 ("Alertes projet"), non concernee par ce retrait. addKpiCards
        // repartit automatiquement la largeur disponible entre les cartes
        // restantes (voir sa signature) : passer 5 cartes au lieu de 6 suffit
        // a combler l'espace, sans trou ni recalcul de mise en page manuel.
        addKpiCards(s4, [
          { value: fmtInt(linesInScope.length), label: "Projets actifs" },
          { value: fmt(totalInterne + totalAt), label: "Consommé (JH)" },
          { value: fmtInt(nbEtudesAll), label: "Études distinctes" },
          { value: fmt(opesecTotal), label: "Activités projets terminés (JH)" },
          { value: fmtInt(nbInactifsAll), label: "Inactif > 3 mois", valueColor: PPTX_STATUS_WARNING },
        ], 0.4, 1.1, 12.53, 1.0);

        // Legendes AU-DESSUS des graphiques (jamais superposees a l'image :
        // une addText a la MEME position qu'une addImage se dessinerait par
        // dessus son coin, chevauchement que l'on evite ici sciemment).
        s4.addText("Répartition du nombre de projets", { x: 0.4, y: 2.2, w: 6.0, h: 0.3, fontSize: 11.5, italic: true, color: "898781", fontFace: PPTX_FONT });
        s4.addText("Répartition du consommé (JH)", { x: 6.75, y: 2.2, w: 6.0, h: 0.3, fontSize: 11.5, italic: true, color: "898781", fontFace: PPTX_FONT });
        if (prarchNbImg) s4.addImage({ data: prarchNbImg, x: 0.4, y: 2.55, w: 6.0, h: 4.0 });
        if (prarchConsommeImg) s4.addImage({ data: prarchConsommeImg, x: 6.75, y: 2.55, w: 6.0, h: 4.0 });
        s4.addText("Lecture : " + fmtInt(nbInactifsAll) +
          " ligne(s) inactive(s) depuis 3 mois+ (toutes périodes confondues). \"Non classé\" : lignes sans classification PRARCH/Hors Socle reconstruite.",
          { x: 0.4, y: 6.6, w: 12.53, h: 0.4, fontSize: 10, italic: true, color: "52514E", fontFace: PPTX_FONT });
        addSlideFooter(s4, 4);
        s4.addNotes(buildProjetsSlideNote(linesInScope, totalInterne, totalAt, moisRange, mois, moisLabel, referenceYear, cumul));

        // ---- Slide 5 : État du consommé par code OBC ----
        var obcRows2 = filterByMonth(allRows, moisRange);
        var nbMois2 = Array.isArray(moisRange) ? moisRange.length : 1;
        var items2 = computeObcItems(obcRows2, nbMois2);
        var socleItems = items2.filter(function (i) { return i.key !== "Hors Socle"; });
        var horsSocleItem2 = items2.find(function (i) { return i.key === "Hors Socle"; });
        // Memes formules que les tuiles de renderObcView() - jamais un second
        // calcul divergent.
        var totalBudgetObc = KPI_DATA.budget.objets.reduce(function (s, o) { return s + (o.validTotal || 0); }, 0);
        var totalPrevisionObc = Math.round(totalBudgetObc * nbMois2 / 12 * 100) / 100;
        var totalConsommeObc = items2.filter(function (i) { return i.key !== "Hors Socle"; }).reduce(function (s, i) { return s + i.total; }, 0);
        var totalEcartObc = Math.round((totalConsommeObc - totalPrevisionObc) * 100) / 100;
        var horsSocleTotalObc = horsSocleItem2 ? horsSocleItem2.total : 0;

        var s5 = pptx.addSlide();
        addSlideTitle(s5, "État du consommé par code OBC — " + moisLabel + " " + referenceYear);
        addKpiCards(s5, [
          { value: fmt(totalConsommeObc), label: "Consommé (objets suivis)" },
          { value: fmt(totalBudgetObc), label: "Budget annuel validé" },
          { value: (totalEcartObc >= 0 ? "+" : "") + fmt(totalEcartObc), label: "Écart vs prévision", valueColor: totalEcartObc > 0 ? PPTX_STATUS_WARNING : "0B0B0B" },
          { value: fmt(horsSocleTotalObc), label: "Projets hors socle (JH)" },
        ], 0.4, 1.1, 12.53, 1.0);
        if (obcImg) s5.addImage({ data: obcImg, x: 0.4, y: 2.2, w: 6.0, h: 4.3 });
        var obcTableRows = [[pptxHeaderCell("Objet de coût"), pptxHeaderCell("Consommé"), pptxHeaderCell("Budget"), pptxHeaderCell("Écart")]];
        socleItems.forEach(function (d) {
          obcTableRows.push([
            { text: d.key }, { text: fmt(d.total) },
            { text: d.budget ? fmt(d.budget.validTotal) : "—" },
            { text: d.budget ? ((d.ecart >= 0 ? "+" : "") + fmt(d.ecart)) : "—" },
          ]);
        });
        if (horsSocleItem2) {
          obcTableRows.push([{ text: "Projets hors socle", options: { colspan: 4, bold: true, fill: { color: pptxHex(COLOR_HORS_SOCLE) }, color: "FFFFFF" } }]);
          obcTableRows.push([
            { text: obcDisplayLabel(horsSocleItem2.key) }, { text: fmt(horsSocleItem2.total) },
            { text: "—" }, { text: "—" },
          ]);
        }
        s5.addTable(obcTableRows, { x: 6.55, y: 2.2, w: 6.38, h: 4.3, fontSize: 9, fontFace: PPTX_FONT, border: { type: "solid", color: "E1E0D9", pt: 0.5 }, autoPage: false });
        s5.addText(
          "Lecture : écart de " + (totalEcartObc >= 0 ? "+" : "") + fmt(totalEcartObc) + " JH vs la prévision au rythme (" + fmt(totalPrevisionObc) + " JH), hors " +
          fmt(horsSocleTotalObc) + " JH de projets hors socle sans budget dédié.",
          { x: 0.4, y: 6.6, w: 12.53, h: 0.4, fontSize: 10.5, italic: true, color: "52514E", fontFace: PPTX_FONT }
        );
        addSlideFooter(s5, 5);
        s5.addNotes(buildObcSlideNote(items2, horsSocleItem2, mois, moisLabel, referenceYear, cumul));

        // ---- Slides 6-9 : Comparaison trimestrielle (T1 vs T2 vs T3 vs T4,
        // omises entierement si aucun trimestre n'a de donnees - cas limite
        // d'un jeu de donnees totalement vide) ----
        if (quarterScopes.length > 0) {
          var periodeTrimestrielle = "Comparaison trimestrielle (année complète)";
          var captionTrimestres = "Période couverte par trimestre — " + quarterMonthsCaption(quarterScopes) + ".";

          // ---- Slide 6 : Charges par CDV ----
          var s6 = pptx.addSlide();
          addSlideTitle(s6, "Comparaison trimestrielle — Charges par CDV");
          if (quarterlyCdvImg) s6.addImage({ data: quarterlyCdvImg, x: 0.6, y: 1.1, w: 12.1, h: 5.3 });
          s6.addText(captionTrimestres, { x: 0.4, y: 6.5, w: 12.53, h: 0.5, fontSize: 10, italic: true, color: "52514E", fontFace: PPTX_FONT });
          addSlideFooter(s6, 6, periodeTrimestrielle);
          s6.addNotes(buildQuarterlyCdvNote(quarterScopes));

          // ---- Slide 7 : Groupe d'activité ----
          var s7 = pptx.addSlide();
          addSlideTitle(s7, "Comparaison trimestrielle — Groupe d'activité");
          if (quarterlyGroupeImg) s7.addImage({ data: quarterlyGroupeImg, x: 0.6, y: 1.1, w: 12.1, h: 5.3 });
          s7.addText(captionTrimestres, { x: 0.4, y: 6.5, w: 12.53, h: 0.5, fontSize: 10, italic: true, color: "52514E", fontFace: PPTX_FONT });
          addSlideFooter(s7, 7, periodeTrimestrielle);
          s7.addNotes(buildQuarterlyGroupeNote(quarterScopes));

          // ---- Slide 8 : Indicateurs projets ----
          var s8 = pptx.addSlide();
          addSlideTitle(s8, "Comparaison trimestrielle — Indicateurs projets");
          if (quarterlyProjetsImg) s8.addImage({ data: quarterlyProjetsImg, x: 0.4, y: 1.15, w: 6.6, h: 4.6 });
          var projetsTableRows = [[
            pptxHeaderCell("Trimestre"), pptxHeaderCell("Projets actifs"), pptxHeaderCell("Consommé (JH)"), pptxHeaderCell("Études distinctes"),
          ]];
          quarterProjetsData.forEach(function (q) {
            projetsTableRows.push([{ text: q.label }, { text: fmtInt(q.nbProjets) }, { text: fmt(q.consomme) }, { text: fmtInt(q.nbEtudes) }]);
          });
          s8.addTable(projetsTableRows, { x: 7.3, y: 1.4, w: 5.63, h: 2.0, fontSize: 10, fontFace: PPTX_FONT, border: { type: "solid", color: "E1E0D9", pt: 0.5 }, autoPage: false });
          s8.addText(
            captionTrimestres + " Les alertes « sans saisie »/« inactif > 3 mois » (slide \"Indicateurs sur les projets\") restent globales sur tout l'historique, jamais déclinées par trimestre.",
            { x: 0.4, y: 6.5, w: 12.53, h: 0.5, fontSize: 10, italic: true, color: "52514E", fontFace: PPTX_FONT }
          );
          addSlideFooter(s8, 8, periodeTrimestrielle);
          s8.addNotes(buildQuarterlyProjetsNote(quarterProjetsData));

          // ---- Slide 9 : Consommé par OBC ----
          var s9 = pptx.addSlide();
          addSlideTitle(s9, "Comparaison trimestrielle — Consommé par OBC");
          if (quarterlyObcImg) s9.addImage({ data: quarterlyObcImg, x: 0.6, y: 1.1, w: 12.1, h: 5.3 });
          s9.addText(
            captionTrimestres + " Consommé réel uniquement (budget/prévision : voir \"État du consommé par code OBC\").",
            { x: 0.4, y: 6.5, w: 12.53, h: 0.5, fontSize: 10, italic: true, color: "52514E", fontFace: PPTX_FONT }
          );
          addSlideFooter(s9, 9, periodeTrimestrielle);
          s9.addNotes(buildQuarterlyObcNote(quarterScopes));
        }

        return pptx;
      });
    });
  }

  function setPptxStatus(text) {
    var el = document.getElementById("pptx-status");
    if (el) el.textContent = text;
  }

  function generatePresentation() {
    var btn = document.getElementById("pptx-generate-btn");
    var moisSelect = document.getElementById("pptx-month-select");
    var cumulCheckbox = document.getElementById("pptx-cumul-checkbox");
    var mois = Number(moisSelect.value);
    var cumul = cumulCheckbox.checked;
    var moisRange = cumul ? KPI_DATA.months.filter(function (m) { return m <= mois; }) : mois;
    var moisLabel = MONTH_NAMES[mois] || ("Mois " + mois);
    var referenceYear = new Date(KPI_DATA.meta.generatedAt).getFullYear();

    btn.disabled = true;
    setPptxStatus("Génération en cours…");

    withLightTheme(function () {
      return buildPresentationSlides(mois, moisRange, cumul, moisLabel, referenceYear);
    }).then(function (pptx) {
      var filename = "Presentation_Departement_" + referenceYear + "-" + (mois < 10 ? "0" + mois : mois) + ".pptx";
      return pptx.writeFile({ fileName: filename });
    }).then(function () {
      setPptxStatus("Présentation téléchargée.");
      showToast("Présentation téléchargée.");
    }).catch(function (e) {
      console.error("Génération de la présentation échouée :", e);
      setPptxStatus("Échec de la génération.");
      showToast("Échec de la génération de la présentation.");
    }).then(function () {
      btn.disabled = false;
    });
  }

  function initPptxControls() {
    var select = document.getElementById("pptx-month-select");
    if (!select) return;
    select.innerHTML = KPI_DATA.months.map(function (m) {
      return '<option value="' + m + '">' + (MONTH_NAMES[m] || ("Mois " + m)) + "</option>";
    }).join("");
    select.value = String(KPI_DATA.months[KPI_DATA.months.length - 1]);

    document.getElementById("pptx-generate-btn").addEventListener("click", generatePresentation);
  }

  // ---------- Init ----------

  function init() {
    var subtitle = document.getElementById("meta-subtitle");
    var genDate = new Date(KPI_DATA.meta.generatedAt);
    subtitle.textContent = KPI_DATA.meta.rowCount.toLocaleString("fr-FR") + " lignes — données générées le " +
      genDate.toLocaleDateString("fr-FR") + " à " + genDate.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
    document.getElementById("meta-source").textContent = KPI_DATA.meta.sourceFile;

    // ---- Version publique : retire les vues/elements nominatifs de la
    // navigation et des tableaux, une seule fois au demarrage. Le HTML est
    // strictement identique entre les deux fichiers d'entree du site (voir
    // CLAUDE.md) - seul ce bloc decide, a l'execution, de ce qui reste visible. ----
    if (PUBLIC_MODE) {
      var collabNavBtn = document.querySelector('.view-nav-btn[data-view="collab"]');
      if (collabNavBtn) collabNavBtn.remove();
      var prestataireNavBtn = document.querySelector('.view-nav-btn[data-view="prestataire"]');
      if (prestataireNavBtn) prestataireNavBtn.remove();
      var rankingCard = document.getElementById("dept-ranking-card");
      if (rankingCard) rankingCard.remove();
      // Export individuel : nominatif uniquement (voir CLAUDE.md) - retire
      // aussi le controle, INDIVIDUAL_EXPORT_ASSETS n'est de toute facon
      // meme pas charge par le fichier HTML public (pas de <script src=
      // "js/individual-export-assets.js">, voir la version nominative).
      var individualExportControls = document.getElementById("individual-export-controls");
      if (individualExportControls) individualExportControls.remove();

      var deptParentHint = document.getElementById("dept-parent-hint");
      if (deptParentHint) deptParentHint.textContent = "Cliquez sur un regroupement pour déplier ses activités.";
      var cdvHint = document.getElementById("cdv-drilldown-hint");
      if (cdvHint) cdvHint.textContent = "Cliquez sur un regroupement pour voir le détail de ses activités (code, nature, jours par mois).";
      var etudesHint = document.getElementById("projet-etudes-hint");
      if (etudesHint) {
        etudesHint.textContent = "Activités distinctes identifiées comme étude (colonne calculée \"Étude\", " +
          "motif ^.-3), sur le périmètre filtré (mois / pôle OGUR / CDV).";
      }
    } else {
      var select = document.getElementById("collab-select");
      select.innerHTML = '<option value="">— choisir —</option>' + KPI_DATA.collaborators.map(function (nom) {
        return '<option value="' + escapeHtml(nom) + '">' + escapeHtml(nom) + "</option>";
      }).join("");
      select.addEventListener("change", function () {
        if (select.value) goToCollaborator(select.value);
      });

      // Export individuel (voir plus haut) : liste hors prestataires
      // (individualExportCollaborators), sélection par défaut vide (choix
      // explicite requis avant de générer).
      var individualExportSelect = document.getElementById("individual-export-select");
      if (individualExportSelect) {
        individualExportSelect.innerHTML = '<option value="">— choisir —</option>' +
          individualExportCollaborators().map(function (nom) {
            return '<option value="' + escapeHtml(nom) + '">' + escapeHtml(nom) + "</option>";
          }).join("");
      }
      var individualExportOneBtn = document.getElementById("individual-export-one-btn");
      if (individualExportOneBtn) {
        individualExportOneBtn.addEventListener("click", function () {
          if (!individualExportSelect.value) {
            document.getElementById("individual-export-status").textContent = "Choisissez d'abord un collaborateur.";
            return;
          }
          generateOneIndividualExport(individualExportSelect.value);
        });
      }
      var individualExportAllBtn = document.getElementById("individual-export-all-btn");
      if (individualExportAllBtn) {
        individualExportAllBtn.addEventListener("click", generateAllIndividualExports);
      }
    }

    var monthSelect = document.getElementById("dept-month-select");
    monthSelect.innerHTML = '<option value="">Tous les mois (cumulé)</option>' +
      KPI_DATA.months.map(function (m) {
        return '<option value="' + m + '">' + (MONTH_NAMES[m] || ("Mois " + m)) + "</option>";
      }).join("");
    monthSelect.addEventListener("change", function () {
      deptMonthFilter = monthSelect.value ? Number(monthSelect.value) : null;
      renderDepartmentView();
    });

    document.querySelectorAll("#dept-cdv-filter .segmented-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        deptCdvFilter = btn.getAttribute("data-value");
        document.querySelectorAll("#dept-cdv-filter .segmented-btn").forEach(function (b) {
          b.classList.toggle("active", b === btn);
        });
        renderDepartmentView();
      });
    });

    document.querySelectorAll("#cdv-filter .segmented-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        cdvFilter = btn.getAttribute("data-value");
        document.querySelectorAll("#cdv-filter .segmented-btn").forEach(function (b) {
          b.classList.toggle("active", b === btn);
        });
        renderCdvView();
      });
    });

    document.querySelectorAll("#cdv-perimetre-filter .segmented-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        cdvPerimetre = btn.getAttribute("data-value");
        document.querySelectorAll("#cdv-perimetre-filter .segmented-btn").forEach(function (b) {
          b.classList.toggle("active", b === btn);
        });
        renderCdvView();
      });
    });

    var obcMonthSelect = document.getElementById("obc-month-select");
    obcMonthSelect.innerHTML = '<option value="">Tous les mois (cumulé)</option>' +
      KPI_DATA.months.map(function (m) {
        return '<option value="' + m + '">' + (MONTH_NAMES[m] || ("Mois " + m)) + "</option>";
      }).join("");
    obcMonthSelect.addEventListener("change", function () {
      obcMonthFilter = obcMonthSelect.value ? Number(obcMonthSelect.value) : null;
      renderObcView();
    });

    var poleOgurValues = Array.from(new Set(allRows.map(function (r) { return r.poleOgur; }).filter(Boolean))).sort(comparePoleOrder);

    var deptPoleSelect = document.getElementById("dept-pole-select");
    deptPoleSelect.innerHTML = '<option value="">Tous les pôles OGUR</option>' +
      poleOgurValues.map(function (p) {
        return '<option value="' + escapeHtml(p) + '">' + escapeHtml(p) + "</option>";
      }).join("");
    deptPoleSelect.addEventListener("change", function () {
      deptPoleFilter = deptPoleSelect.value || null;
      renderDepartmentView();
    });

    var obcPoleSelect = document.getElementById("obc-pole-select");
    obcPoleSelect.innerHTML = '<option value="">Tous les pôles OGUR</option>' +
      poleOgurValues.map(function (p) {
        return '<option value="' + escapeHtml(p) + '">' + escapeHtml(p) + "</option>";
      }).join("");
    obcPoleSelect.addEventListener("change", function () {
      obcPoleFilter = obcPoleSelect.value || null;
      renderObcView();
    });

    var cdvMonthSelect = document.getElementById("cdv-month-select");
    cdvMonthSelect.innerHTML = '<option value="">Tous les mois (cumulé)</option>' +
      KPI_DATA.months.map(function (m) {
        return '<option value="' + m + '">' + (MONTH_NAMES[m] || ("Mois " + m)) + "</option>";
      }).join("");
    cdvMonthSelect.addEventListener("change", function () {
      cdvMonthFilter = cdvMonthSelect.value ? Number(cdvMonthSelect.value) : null;
      renderCdvView();
    });

    var cdvPoleSelect = document.getElementById("cdv-pole-select");
    cdvPoleSelect.innerHTML = '<option value="">Tous les pôles OGUR</option>' +
      poleOgurValues.map(function (p) {
        return '<option value="' + escapeHtml(p) + '">' + escapeHtml(p) + "</option>";
      }).join("");
    cdvPoleSelect.addEventListener("change", function () {
      cdvPoleFilter = cdvPoleSelect.value || null;
      renderCdvView();
    });

    var projetMonthSelect = document.getElementById("projet-month-select");
    projetMonthSelect.innerHTML = '<option value="">Tous les mois (cumulé)</option>' +
      KPI_DATA.months.map(function (m) {
        return '<option value="' + m + '">' + (MONTH_NAMES[m] || ("Mois " + m)) + "</option>";
      }).join("");
    projetMonthSelect.addEventListener("change", function () {
      projetMonthFilter = projetMonthSelect.value ? Number(projetMonthSelect.value) : null;
      renderProjetView();
    });

    var projetPoleSelect = document.getElementById("projet-pole-select");
    projetPoleSelect.innerHTML = '<option value="">Tous les pôles OGUR</option>' +
      poleOgurValues.map(function (p) {
        return '<option value="' + escapeHtml(p) + '">' + escapeHtml(p) + "</option>";
      }).join("");
    projetPoleSelect.addEventListener("change", function () {
      projetPoleFilter = projetPoleSelect.value || null;
      renderProjetView();
    });

    var projetCdvSelect = document.getElementById("projet-cdv-select");
    projetCdvSelect.innerHTML = projetCdvOptions().map(function (o) {
      return '<option value="' + escapeHtml(o.value) + '">' + escapeHtml(o.label) + "</option>";
    }).join("");
    projetCdvSelect.addEventListener("change", function () {
      projetCdvSelection = projetCdvSelect.value;
      renderProjetView();
    });

    var projetSearchInput = document.getElementById("projet-search-input");
    projetSearchInput.addEventListener("input", function () {
      projetSearchTerm = projetSearchInput.value;
      // Champ vide = retour a l'etat replie par defaut (pas a l'etat manuel
      // qui precedait la recherche).
      if (normalizeSearchText(projetSearchTerm) === "") projetExpandedGroups = new Set();
      renderProjetTable(projetTableRows);
    });

    document.getElementById("projet-search-clear").addEventListener("click", function () {
      projetSearchInput.value = "";
      projetSearchTerm = "";
      projetExpandedGroups = new Set();
      renderProjetTable(projetTableRows);
      projetSearchInput.focus();
    });

    document.getElementById("projet-expand-all").addEventListener("click", function () {
      projetExpandedGroups = new Set(projetCdvOptions().filter(function (o) { return o.value !== "all"; }).map(function (o) { return o.value; }));
      renderProjetTable(projetTableRows);
    });

    document.getElementById("projet-collapse-all").addEventListener("click", function () {
      projetExpandedGroups = new Set();
      renderProjetTable(projetTableRows);
    });

    // Filtres/navigation propres a la Vue Collaborateur et a la Vue
    // Prestataire : cables uniquement en mode nominatif (les deux vues sont
    // retirees de la navigation en version publique, voir plus haut - inutile
    // de cabler des controles inaccessibles).
    if (!PUBLIC_MODE) {
      var collabMonthSelect = document.getElementById("collab-month-select");
      collabMonthSelect.innerHTML = '<option value="">Tous les mois (cumulé)</option>' +
        KPI_DATA.months.map(function (m) {
          return '<option value="' + m + '">' + (MONTH_NAMES[m] || ("Mois " + m)) + "</option>";
        }).join("");
      collabMonthSelect.addEventListener("change", function () {
        collabMonthFilter = collabMonthSelect.value ? Number(collabMonthSelect.value) : null;
        renderCollabSection();
      });

      document.querySelectorAll("#collab-cdv-filter .segmented-btn").forEach(function (btn) {
        btn.addEventListener("click", function () {
          collabCdvFilter = btn.getAttribute("data-value");
          document.querySelectorAll("#collab-cdv-filter .segmented-btn").forEach(function (b) {
            b.classList.toggle("active", b === btn);
          });
          renderCollabSection();
        });
      });

      document.getElementById("collab-breadcrumb").addEventListener("click", function (e) {
        var btn = e.target.closest("[data-nav]");
        if (!btn) return;
        collabCameFromPrestataire = false;
        if (btn.getAttribute("data-nav") === "poles") {
          collabSelectedPole = null;
          collabSelectedNom = null;
        } else if (btn.getAttribute("data-nav") === "pole") {
          collabSelectedNom = null;
        }
        renderCollabSection();
      });

      // Bouton "Retour à la vue Prestataire" (voir goToCollaboratorFromPrestataire) :
      // ne change AUCUN etat de la Vue Prestataire (jamais touche depuis l'arrivee
      // sur la fiche), donc la reafficher suffit a retrouver exactement les
      // memes filtres/tri/selection - pas de re-rendu necessaire, juste showView.
      var backToPrestataireBtn = document.getElementById("collab-back-to-prestataire-btn");
      if (backToPrestataireBtn) {
        backToPrestataireBtn.addEventListener("click", function () {
          showView("prestataire");
        });
      }

      var prestataireMonthSelect = document.getElementById("prestataire-month-select");
      prestataireMonthSelect.innerHTML = '<option value="">Tous les mois (cumulé)</option>' +
        KPI_DATA.months.map(function (m) {
          return '<option value="' + m + '">' + (MONTH_NAMES[m] || ("Mois " + m)) + "</option>";
        }).join("");
      prestataireMonthSelect.addEventListener("change", function () {
        prestataireMonthFilter = prestataireMonthSelect.value ? Number(prestataireMonthSelect.value) : null;
        renderPrestataireView();
      });

      var prestatairePoleSelect = document.getElementById("prestataire-pole-select");
      prestatairePoleSelect.innerHTML = '<option value="">Tous les pôles OGUR</option>' +
        poleOgurValues.map(function (p) {
          return '<option value="' + escapeHtml(p) + '">' + escapeHtml(p) + "</option>";
        }).join("");
      prestatairePoleSelect.addEventListener("change", function () {
        prestatairePoleFilter = prestatairePoleSelect.value || null;
        renderPrestataireView();
      });

      document.querySelectorAll("#prestataire-cdv-filter .segmented-btn").forEach(function (btn) {
        btn.addEventListener("click", function () {
          prestataireCdvFilter = btn.getAttribute("data-value");
          document.querySelectorAll("#prestataire-cdv-filter .segmented-btn").forEach(function (b) {
            b.classList.toggle("active", b === btn);
          });
          renderPrestataireView();
        });
      });
    }

    document.querySelectorAll(".view-nav-btn").forEach(function (btn) {
      btn.addEventListener("click", function () { showView(btn.getAttribute("data-view")); });
    });

    // Wrap ids for the "Parent" charts (dynamic height target) — add missing wrapper ids in DOM.
    document.getElementById("dept-parent-chart").closest(".chart-canvas-wrap").id = "dept-parent-chart-wrap";
    document.getElementById("collab-parent-chart").closest(".chart-canvas-wrap").id = "collab-parent-chart-wrap";
    document.getElementById("prestataire-cdv-chart").closest(".chart-canvas-wrap").id = "prestataire-cdv-chart-wrap";

    initChartToolbars();
    initDetailExportButtons();
    initPptxControls();
    initGlobalSearch();

    renderDepartmentView();
    renderCdvView();
    renderProjetView();
    renderObcView();
    if (!PUBLIC_MODE) {
      renderCollabSection();
      renderPrestataireView();
    }
    showView("dept");
  }

  document.addEventListener("DOMContentLoaded", init);
})();
