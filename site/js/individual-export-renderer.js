// Rendu du fichier HTML autonome "Indicateurs individuels" (genere par la
// Vue Collaborateur du site nominatif, voir CLAUDE.md - "Export individuel").
// Ce script tourne DANS le fichier genere lui-meme, sans aucune dependance a
// site/js/app.js (qui n'est pas embarque) : reimplementation volontairement
// compacte des seuls helpers necessaires aux deux blocs (Individuel / Equipe),
// pas un import du site complet. Attend deux globales deja definies par le
// fichier genere : Chart/ChartDataLabels (vendorises, voir
// individual-export-assets.js) et DATA (payload embarque, voir
// site/js/app.js::buildIndividualExportPayload).
(function () {
  "use strict";

  var MONTH_NAMES = ["", "Janvier", "Février", "Mars", "Avril", "Mai", "Juin",
    "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];

  function getCssVar(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }

  var COLOR_INTERNE = getCssVar("--series-interne");
  var COLOR_AT = getCssVar("--series-at");
  var COLOR_PROJETS = getCssVar("--series-projets");
  var COLOR_AUTRES_ACTIVITES = getCssVar("--series-autres-activites");
  var COLOR_PROJETS_TERMINES = getCssVar("--series-projets-termines");
  var COLOR_GRIDLINE = getCssVar("--gridline");
  var COLOR_MUTED = getCssVar("--text-muted");
  var COLOR_TEXT = getCssVar("--text-secondary");
  var COLOR_SURFACE = getCssVar("--surface-1");

  function escapeHtml(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function fmt(n, decimals) {
    if (decimals === undefined) decimals = 1;
    return (n || 0).toLocaleString("fr-FR", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  }
  function fmtInt(n) { return Math.round(n || 0).toLocaleString("fr-FR"); }
  function round2(n) { return Math.round(n * 100) / 100; }
  function pct(part, total) { return !total ? "0 %" : Math.round((part / total) * 100) + " %"; }

  // ---------- Ordre/couleurs CDV (voir CLAUDE.md, "Charte graphique") ----------

  function cdvNumber(parent) {
    var m = /^(\d+)/.exec(parent || "");
    return m ? parseInt(m[1], 10) : null;
  }
  function isCDVParent(parent) { return cdvNumber(parent) !== null; }
  function cdvSortIndex(parent) {
    var n = cdvNumber(parent);
    if (n !== null) return n;
    return 100 + (DATA.meta.transverseParentsOrder || []).indexOf(parent);
  }
  function compareCdvOrder(a, b) { return cdvSortIndex(a) - cdvSortIndex(b); }

  var CDV_LINE_COLORS = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (n) { return getCssVar("--series-cdv-" + n); });
  function cdvLineColor(parent) {
    var n = cdvNumber(parent);
    return n ? CDV_LINE_COLORS[(n - 1) % CDV_LINE_COLORS.length] : null;
  }
  var TRANSVERSE_GROUP_COLORS = [1, 2, 3, 4, 5].map(function (n) { return getCssVar("--series-transverse-" + n); });
  function transverseGroupColor(parent) {
    var idx = (DATA.meta.transverseParentsOrder || []).indexOf(parent);
    return idx === -1 ? null : TRANSVERSE_GROUP_COLORS[idx % TRANSVERSE_GROUP_COLORS.length];
  }
  function groupReferenceColor(parent) {
    return isCDVParent(parent) ? cdvLineColor(parent) : transverseGroupColor(parent);
  }

  var GROUPE_ACTIVITE_COLORS = {
    "CDV": getCssVar("--groupe-cdv"), "PIN": getCssVar("--groupe-pin"),
    "Activité post projets": getCssVar("--groupe-post-projets"), "TRF": getCssVar("--groupe-trf"),
    "Veille": getCssVar("--groupe-veille"), "Activité MASSENA": getCssVar("--groupe-massena"),
    "Activité MEGA": getCssVar("--groupe-mega"), "AIE": getCssVar("--groupe-aie"),
    "Activité RUN": getCssVar("--groupe-run"), "Activité diverses": getCssVar("--groupe-diverses"),
    "Rituels internes opérationnels": getCssVar("--groupe-rituels-op"),
    "Activité de MANAGEMENT": getCssVar("--groupe-management"),
    "Rituels internes RH": getCssVar("--groupe-rituels-rh"),
    "Gouvernance du département": getCssVar("--groupe-gouvernance"),
    "Non classé": getCssVar("--groupe-non-classe"),
  };

  // ---------- Contraste texte (voir CLAUDE.md, meme technique que app.js) ----------

  var _probeCtx = null;
  function resolveRgb(color) {
    if (!_probeCtx) _probeCtx = document.createElement("canvas").getContext("2d");
    _probeCtx.clearRect(0, 0, 1, 1);
    _probeCtx.fillStyle = color;
    _probeCtx.fillRect(0, 0, 1, 1);
    var d = _probeCtx.getImageData(0, 0, 1, 1).data;
    return { r: d[0], g: d[1], b: d[2] };
  }
  function relativeLuminance(rgb) {
    function lin(c) { var s = c / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); }
    return 0.2126 * lin(rgb.r) + 0.7152 * lin(rgb.g) + 0.0722 * lin(rgb.b);
  }
  var TEXT_LIGHT = getCssVar("--text-on-dark-accent") || "#ffffff";
  var TEXT_DARK = getCssVar("--text-on-light-accent") || "#0b0b0b";
  function contrastTextColor(bg) {
    if (!bg) return TEXT_DARK;
    var L = relativeLuminance(resolveRgb(bg));
    return (1.05 / (L + 0.05)) >= ((L + 0.05) / 0.05) ? TEXT_LIGHT : TEXT_DARK;
  }

  function groupAccentAttrs(parent) {
    var color = groupReferenceColor(parent);
    if (!color) return { className: "", style: "" };
    return { className: " group-accent", style: ' style="--row-accent-bg:' + color + ";--row-accent-text:" + contrastTextColor(color) + '"' };
  }

  // ---------- Agregation generique ----------

  function groupSum(rows, keyFn) {
    var map = new Map();
    rows.forEach(function (r) {
      var key = keyFn(r);
      if (!map.has(key)) map.set(key, { key: key, rows: [], interne: 0, at: 0, total: 0 });
      var g = map.get(key);
      g.rows.push(r);
      g.interne += r.jhInterne; g.at += r.jhAt; g.total += r.jhInterne + r.jhAt;
    });
    return Array.from(map.values()).sort(function (a, b) { return b.total - a.total; });
  }
  function sumJH(rows) {
    var interne = 0, at = 0;
    rows.forEach(function (r) { interne += r.jhInterne; at += r.jhAt; });
    return { interne: interne, at: at, total: interne + at };
  }
  function byParent(rows) {
    return groupSum(rows, function (r) { return r.parent; }).sort(function (a, b) { return compareCdvOrder(a.key, b.key); });
  }
  function byActivite(rows) { return groupSum(rows, function (r) { return r.activite; }); }
  // `monthsList` optionnel (defaut : tous les mois) - utilise par le filtre
  // "Periode" (voir section dediee plus bas) pour restreindre les colonnes
  // mensuelles affichees sans dupliquer cette fonction.
  function byMonthOf(rows, monthsList) {
    return (monthsList || DATA.meta.months).map(function (m) {
      var mRows = rows.filter(function (r) { return r.mois === m; });
      var s = sumJH(mRows);
      return { mois: m, interne: s.interne, at: s.at, total: s.total };
    });
  }
  // Somme JH interne/AT/total depuis un tableau byMonth deja calcule (pole/
  // departement, voir DATA.pole.byParent[].byMonth etc.) sur un
  // sous-ensemble de mois - evite de recalculer depuis des lignes brutes
  // qui ne sont de toute facon jamais embarquees pour le pole/departement.
  function sumMonthlyTotals(byMonthArr, months) {
    var interne = 0, at = 0, total = 0;
    byMonthArr.forEach(function (m) {
      if (months.indexOf(m.mois) !== -1) { interne += m.interne; at += m.at; total += m.total; }
    });
    return { interne: round2(interne), at: round2(at), total: round2(total) };
  }

  // ---------- Datalabels (chartjs-plugin-datalabels) ----------

  var DL_FONT = { family: "system-ui, -apple-system, 'Segoe UI', sans-serif", size: 11, weight: "600" };
  function pieDatalabels(colors, total) {
    return {
      display: function (ctx) {
        var v = ctx.dataset && ctx.dataset.data ? ctx.dataset.data[ctx.dataIndex] : null;
        return v != null && total > 0 && (v / total) >= 0.03;
      },
      color: function (ctx) { return contrastTextColor(colors[ctx.dataIndex]); },
      font: DL_FONT, textAlign: "center",
      formatter: function (v) { return fmt(v) + "\n(" + pct(v, total) + ")"; },
    };
  }
  function stackedTotalDatalabels(totals) {
    return {
      display: totals.length <= 12,
      anchor: "end", align: "end", offset: 2, color: COLOR_TEXT, font: DL_FONT,
      formatter: function (v, ctx) { var t = totals[ctx.dataIndex]; return t ? fmt(t) : ""; },
    };
  }

  var chartRegistry = {};
  function destroyChart(id) { if (chartRegistry[id]) { chartRegistry[id].destroy(); delete chartRegistry[id]; } }

  // ---------- Graphiques ----------

  // Barres empilees interne/AT par regroupement (Parent) - meme rendu que
  // renderParentChart de app.js (couleurs generiques interne/AT, pas de
  // couleur par CDV : coherent avec le meme graphique deja affiche pour le
  // collaborateur cote site).
  function renderParentBarChart(canvasId, wrapId, rows) {
    destroyChart(canvasId);
    var data = byParent(rows).filter(function (d) { return d.total > 0; });
    document.getElementById(wrapId).style.height = Math.max(220, data.length * 30 + 40) + "px";
    chartRegistry[canvasId] = new Chart(document.getElementById(canvasId), {
      type: "bar",
      data: {
        labels: data.map(function (d) { return d.key; }),
        datasets: [
          { label: "JH interne", data: data.map(function (d) { return round2(d.interne); }), backgroundColor: COLOR_INTERNE, borderColor: COLOR_SURFACE, borderWidth: 2, borderRadius: 4, maxBarThickness: 20, stack: "jh" },
          { label: "JH AT", data: data.map(function (d) { return round2(d.at); }), backgroundColor: COLOR_AT, borderColor: COLOR_SURFACE, borderWidth: 2, borderRadius: 4, maxBarThickness: 20, stack: "jh" },
        ],
      },
      options: {
        indexAxis: "y", responsive: true, maintainAspectRatio: false, animation: false,
        plugins: {
          legend: { position: "bottom", labels: { color: COLOR_TEXT, boxWidth: 10, boxHeight: 10 } },
          tooltip: { callbacks: { label: function (ctx) { return ctx.dataset.label + " : " + fmt(ctx.parsed.x) + " JH"; } } },
        },
        scales: {
          x: { stacked: true, beginAtZero: true, grid: { color: COLOR_GRIDLINE }, ticks: { color: COLOR_MUTED }, title: { display: true, text: "Jours (JH)", color: COLOR_MUTED } },
          y: { stacked: true, grid: { display: false }, ticks: { color: COLOR_MUTED } },
        },
      },
    });
  }

  // Evolution mensuelle (barres empilees interne/AT par mois) - meme rendu
  // que renderMonthlyChart de app.js.
  function renderMonthlyBarChart(canvasId, monthRows) {
    destroyChart(canvasId);
    var totals = monthRows.map(function (m) { return round2(m.total); });
    chartRegistry[canvasId] = new Chart(document.getElementById(canvasId), {
      type: "bar",
      data: {
        labels: monthRows.map(function (m) { return MONTH_NAMES[m.mois] || ("M" + m.mois); }),
        datasets: [
          { label: "JH interne", data: monthRows.map(function (m) { return round2(m.interne); }), backgroundColor: COLOR_INTERNE, borderColor: COLOR_SURFACE, borderWidth: 2, borderRadius: 4, maxBarThickness: 40, stack: "jh", datalabels: { display: false } },
          { label: "JH AT", data: monthRows.map(function (m) { return round2(m.at); }), backgroundColor: COLOR_AT, borderColor: COLOR_SURFACE, borderWidth: 2, borderRadius: 4, maxBarThickness: 40, stack: "jh", datalabels: stackedTotalDatalabels(totals) },
        ],
      },
      plugins: [ChartDataLabels],
      options: {
        responsive: true, maintainAspectRatio: false, animation: false,
        plugins: {
          legend: { position: "bottom", labels: { color: COLOR_TEXT, boxWidth: 10, boxHeight: 10 } },
          tooltip: { callbacks: { label: function (ctx) { return ctx.dataset.label + " : " + fmt(ctx.parsed.y) + " JH"; } } },
        },
        scales: {
          x: { stacked: true, grid: { display: false }, ticks: { color: COLOR_MUTED } },
          y: { stacked: true, beginAtZero: true, grid: { color: COLOR_GRIDLINE }, ticks: { color: COLOR_MUTED }, title: { display: true, text: "Jours (JH)", color: COLOR_MUTED } },
        },
      },
    });
  }

  // Ligne "Activités Post Projets" (categorie a part depuis le 2026-09-03,
  // voir CLAUDE.md "Activités projets terminés") - identifiee par le Parent
  // brut (deja present dans DATA.titulaire.rows, pas besoin d'embarquer
  // groupeActivite en plus - les deux sont 1:1 sur ce regroupement).
  function isPostProjetRow(r) {
    return r.parent === "Activités Post Projets";
  }

  // Camembert Projets / Activites projets termines / Autres activites - meme
  // rendu que renderProjetsRepartitionChart de app.js (couleurs dediees).
  function renderProjetsDonut(canvasId, rows) {
    destroyChart(canvasId);
    var projetRows = rows.filter(function (r) { return !isPostProjetRow(r) && r.type === "Projet"; });
    var projetTermineRows = rows.filter(isPostProjetRow);
    var autresRows = rows.filter(function (r) { return !isPostProjetRow(r) && r.type !== "Projet"; });
    var projetJH = round2(sumJH(projetRows).total);
    var projetTermineJH = round2(sumJH(projetTermineRows).total);
    var autresJH = round2(sumJH(autresRows).total);
    var total = round2(projetJH + projetTermineJH + autresJH);
    var colors = [COLOR_PROJETS, COLOR_PROJETS_TERMINES, COLOR_AUTRES_ACTIVITES];
    chartRegistry[canvasId] = new Chart(document.getElementById(canvasId), {
      type: "doughnut",
      data: { labels: ["Projets", "Activités projets terminés", "Autres activités"], datasets: [{ data: [projetJH, projetTermineJH, autresJH], backgroundColor: colors, borderColor: [COLOR_SURFACE, COLOR_SURFACE, COLOR_SURFACE], borderWidth: 2 }] },
      plugins: [ChartDataLabels],
      options: {
        responsive: true, maintainAspectRatio: false, animation: false,
        plugins: {
          legend: { position: "bottom", labels: { color: COLOR_TEXT, boxWidth: 10, boxHeight: 10 } },
          tooltip: { callbacks: { label: function (ctx) { return ctx.label + " : " + fmt(ctx.parsed) + " JH (" + pct(ctx.parsed, total) + ")"; } } },
          datalabels: pieDatalabels(colors, total),
        },
      },
    });
  }

  // Camembert par groupe d'activite (bloc Equipe uniquement, deja agrege) -
  // meme rendu/palette que renderGroupeActiviteChart de app.js.
  function renderGroupeActiviteDonut(canvasId, items) {
    destroyChart(canvasId);
    var data = items.filter(function (d) { return d.total > 0; });
    var total = data.reduce(function (s, d) { return s + d.total; }, 0);
    var colors = data.map(function (d) { return GROUPE_ACTIVITE_COLORS[d.groupe] || COLOR_MUTED; });
    chartRegistry[canvasId] = new Chart(document.getElementById(canvasId), {
      type: "doughnut",
      data: { labels: data.map(function (d) { return d.groupe; }), datasets: [{ data: data.map(function (d) { return round2(d.total); }), backgroundColor: colors, borderColor: COLOR_SURFACE, borderWidth: 2 }] },
      plugins: [ChartDataLabels],
      options: {
        responsive: true, maintainAspectRatio: false, animation: false,
        plugins: {
          legend: { position: "bottom", labels: { color: COLOR_TEXT, boxWidth: 10, boxHeight: 10 } },
          tooltip: { callbacks: { label: function (ctx) { return ctx.label + " : " + fmt(ctx.parsed) + " JH (" + pct(ctx.parsed, total) + ")"; } } },
          datalabels: pieDatalabels(colors, total),
        },
      },
    });
  }

  // ---------- Tuiles / tableau ----------

  // t.id/t.clickable optionnels par tuile (meme convention que
  // renderStatTiles cote site/js/app.js) - permet a une tuile d'etre
  // ciblee par un id et stylee "stat-tile--clickable" (classe deja definie
  // dans site/css/style.css, embarquee ici comme partout ailleurs), sans
  // rien changer pour les tuiles qui ne passent pas ces options.
  function renderTiles(containerId, tiles) {
    document.getElementById(containerId).innerHTML = tiles.map(function (t) {
      var idAttr = t.id ? ' id="' + t.id + '"' : "";
      var cls = "stat-tile" + (t.clickable ? " stat-tile--clickable" : "");
      return '<div class="' + cls + '"' + idAttr + '><p class="stat-tile-label">' + escapeHtml(t.label) +
        '</p><p class="stat-tile-value ' + (t.cls || "") + '">' + t.value + "</p></div>";
    }).join("");
  }

  function badgeFor(row) {
    var out = "";
    if (row.type === "Projet") out += '<span class="badge badge--projet">Projet</span>';
    if (row.type === "Etude") out += '<span class="badge badge--etude">Étude</span>';
    if (row.classification) out += '<span class="badge">' + escapeHtml(row.classification) + "</span>";
    if (row.socle) out += '<span class="badge">' + escapeHtml(row.socle) + "</span>";
    return out;
  }

  // Detail par regroupement (Parent) puis activite - meme structure que
  // renderDrilldown (Vue Collaborateur) : <details> par Parent, CDV en ordre
  // numerique croissant puis transverses, en-tete colore (groupAccentAttrs).
  function renderTitulaireDrilldown(containerId, rows, months) {
    var container = document.getElementById(containerId);
    var activeMonths = months || DATA.meta.months;
    var parents = byParent(rows).filter(function (p) { return p.total > 0; });
    if (parents.length === 0) {
      container.innerHTML = '<p class="empty-state">Aucune donnée.</p>';
      return;
    }
    var monthHeaders = activeMonths.map(function (m) { return '<th class="num">' + escapeHtml(MONTH_NAMES[m] || ("M" + m)) + "</th>"; }).join("");

    container.innerHTML = parents.map(function (p) {
      var activites = byActivite(p.rows);
      var rowsHtml = activites.map(function (a) {
        var monthTotals = byMonthOf(a.rows, activeMonths);
        var repRow = a.rows[0];
        var monthCells = monthTotals.map(function (m) { return '<td class="num">' + (m.total ? fmt(m.total) : "–") + "</td>"; }).join("");
        return '<tr data-activite="' + escapeHtml(a.key) + '"><td>' + escapeHtml(a.key) + badgeFor(repRow) + "</td><td>" + escapeHtml(repRow.objetCout || "") + "</td>" +
          '<td class="num">' + fmt(a.interne) + '</td><td class="num">' + fmt(a.at) + '</td><td class="num">' + fmt(a.total) + "</td>" +
          monthCells + "</tr>";
      }).join("");
      var accent = groupAccentAttrs(p.key);
      return '<details class="parent-group"><summary class="' + accent.className.trim() + '"' + accent.style + '>' +
        '<span class="parent-group-name">' + escapeHtml(p.key) + "</span>" +
        '<span class="parent-group-total">' + fmt(p.total) + " JH (" + fmt(p.interne) + " int. / " + fmt(p.at) + " AT)</span>" +
        "</summary>" +
        '<div class="parent-group-table-wrap"><table><thead><tr><th>Activité / projet</th><th>Objet de coût</th>' +
        '<th class="num">Interne</th><th class="num">AT</th><th class="num">Total</th>' + monthHeaders + "</tr></thead><tbody>" +
        rowsHtml + "</tbody></table></div></details>";
    }).join("");
  }

  // Extrait code + libelle depuis le champ Activite brut (qui porte le code
  // en prefixe, ex. "P24-224  Athéma - Evolution..."), meme regex que
  // PROJECT_CODE_RE cote site/js/app.js/scripts/export_data.py - y compris le
  // meme elargissement "codes provisoires" du 2026-10-21 (PXX-YYY, et la
  // liste explicite de codes hors-forme comme "Pxxx-DAOS-01"). Reimplantation
  // compacte locale (pas de champ "code" separe dans DATA.titulaire.rows,
  // qui ne porte que les colonnes brutes deja necessaires aux autres blocs -
  // voir buildIndividualExportPayload) : le code reste toujours retrouvable
  // depuis Activite, pas besoin d'elargir le payload pour cette seule
  // fonctionnalite.
  var PROVISIONAL_PROJECT_CODES = ["Pxxx-DAOS-01"];
  function escapeRegExp(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
  var PROVISIONAL_CODES_ALT = PROVISIONAL_PROJECT_CODES.map(escapeRegExp).join("|");
  var PROJECT_CODE_RE = new RegExp("^(P[0-9A-Za-z]{2}-[0-9A-Za-z]{3}|" + PROVISIONAL_CODES_ALT + ")");
  function projectCodeAndLabel(activite) {
    var text = activite || "";
    var m = PROJECT_CODE_RE.exec(text);
    if (!m) return { code: "", label: text };
    var rest = text.slice(m[0].length).replace(/^[\s_-]+/, "");
    return { code: m[1], label: rest || text };
  }

  // Bascule generique visibilite tuile cliquable <-> panneau detail
  // (decision du 2026-09-24/25) : reutilisee par "Nombre de projets",
  // "Études" et "Activités projets terminés" - le clic ne fait que basculer
  // `hidden` ; le CONTENU du panneau, lui, est recalcule a chaque
  // changement du filtre "Periode" (voir renderIndividuelBlock) qu'il soit
  // visible ou non a cet instant, pour rester a jour s'il est reouvert.
  function wireClickableTilePanel(tileId, cardId) {
    var tile = document.getElementById(tileId);
    var card = document.getElementById(cardId);
    if (tile && card) {
      tile.addEventListener("click", function () {
        card.hidden = !card.hidden;
      });
    }
  }

  // Liste plate cliquable (Libellé / CDV-rattachement / JH), triee par JH
  // decroissant - reutilisee par "Études" et "Activités projets terminés"
  // (decision du 2026-09-25) : memes colonnes que leurs equivalents cote
  // site (Vue Projet "Études" ; pas d'equivalent Vue Collaborateur pour
  // "Activités projets terminés" au niveau lignes, seul le KPI existe
  // cote site - meme filtre `isPostProjetRow` neanmoins reutilise ici).
  // Regroupe par `activite` BRUTE (meme cle que le Set utilise pour le
  // compte de la tuile) : garantit par construction que le nombre de
  // lignes listees egale le chiffre affiche, comme pour "Nombre de
  // projets" - le controle defensif ci-dessous ne devrait donc jamais se
  // declencher. CDV/rattachement affiche le Parent BRUT tel quel (pas de
  // conversion "CDV N", coherent avec le reste de ce renderer - voir
  // renderTitulaireDrilldown/renderPoleDrilldown, qui font de meme).
  function renderFlatDetailList(containerId, rows, kpiLabel, expectedCount) {
    var byActiviteMap = new Map();
    rows.forEach(function (r) {
      if (!byActiviteMap.has(r.activite)) byActiviteMap.set(r.activite, { activite: r.activite, parent: r.parent, total: 0 });
      byActiviteMap.get(r.activite).total += r.jhInterne + r.jhAt;
    });
    var items = Array.from(byActiviteMap.values());

    if (items.length !== expectedCount) {
      console.error("Export individuel : incohérence \"" + kpiLabel + "\" - liste dépliée (" +
        items.length + ") différente du chiffre affiché sur la tuile (" + expectedCount + ").");
    }

    var container = document.getElementById(containerId);
    if (items.length === 0) {
      container.innerHTML = '<p class="empty-state">Aucune ligne.</p>';
      return;
    }
    var sorted = items.slice().sort(function (a, b) { return b.total - a.total; });
    var rowsHtml = sorted.map(function (it) {
      return '<tr data-activite="' + escapeHtml(it.activite) + '"><td>' + escapeHtml(it.activite) + "</td><td>" + escapeHtml(it.parent || "—") + "</td>" +
        '<td class="num">' + fmt(it.total) + "</td></tr>";
    }).join("");
    container.innerHTML = '<div class="table-scroll"><table class="ranking-table"><thead><tr><th>Libellé</th>' +
      '<th>CDV / rattachement</th><th class="num">JH</th></tr></thead><tbody>' + rowsHtml + "</tbody></table></div>";
  }

  // Detail du KPI "Nombre de projets" (bloc Individuel) - liste des projets
  // du titulaire (meme critere que la tuile : type "Projet" ET hors
  // "Activités Post Projets", voir isPostProjetRow/nbProjets dans render())
  // groupes par CDV/rattachement, meme gabarit visuel <details class=
  // "parent-group"> que renderTitulaireDrilldown/renderPoleDrilldown -
  // aucun nouveau composant. Regroupe par `activite` BRUTE (pas par code
  // extrait) - EXACTEMENT la meme cle que le Set utilise pour compter
  // nbProjets ci-dessous : garantit par construction que le nombre de
  // projets listes egale le chiffre de la tuile (pas seulement verifie a
  // posteriori), le controle defensif ci-dessous ne devrait donc jamais se
  // declencher.
  function renderTitulaireProjetsDetail(containerId, rows, nbProjetsAttendu) {
    var container = document.getElementById(containerId);
    var projetRows = rows.filter(function (r) { return !isPostProjetRow(r) && r.type === "Projet"; });

    var byActiviteMap = new Map();
    projetRows.forEach(function (r) {
      if (!byActiviteMap.has(r.activite)) byActiviteMap.set(r.activite, { activite: r.activite, parent: r.parent, total: 0 });
      byActiviteMap.get(r.activite).total += r.jhInterne + r.jhAt;
    });
    var projects = Array.from(byActiviteMap.values()).map(function (g) {
      var cl = projectCodeAndLabel(g.activite);
      return { code: cl.code, label: cl.label, parent: g.parent, total: g.total, activite: g.activite };
    });

    if (projects.length !== nbProjetsAttendu) {
      console.error("Export individuel : incohérence \"Nombre de projets\" - liste dépliée (" +
        projects.length + ") différente du chiffre affiché sur la tuile (" + nbProjetsAttendu + ").");
    }

    if (projects.length === 0) {
      container.innerHTML = '<p class="empty-state">Aucun projet.</p>';
      return;
    }

    var byParentMap = new Map();
    projects.forEach(function (p) {
      var key = p.parent || null;
      if (!byParentMap.has(key)) byParentMap.set(key, []);
      byParentMap.get(key).push(p);
    });
    var keys = Array.from(byParentMap.keys()).filter(function (k) { return k !== null; }).sort(compareCdvOrder);
    if (byParentMap.has(null)) keys.push(null);

    container.innerHTML = keys.map(function (key) {
      var groupProjects = byParentMap.get(key).slice().sort(function (a, b) { return b.total - a.total; });
      var groupTotal = groupProjects.reduce(function (s, p) { return s + p.total; }, 0);
      var accent = key ? groupAccentAttrs(key) : { className: "", style: "" };
      var label = key || "Sans CDV";
      var rowsHtml = groupProjects.map(function (p) {
        return '<tr data-activite="' + escapeHtml(p.activite) + '"><td>' + escapeHtml(p.code || "—") + "</td><td>" + escapeHtml(p.label) + "</td>" +
          '<td class="num">' + fmt(p.total) + "</td></tr>";
      }).join("");
      return '<details class="parent-group"><summary class="' + accent.className.trim() + '"' + accent.style + '>' +
        '<span class="parent-group-name">' + escapeHtml(label) + "</span>" +
        '<span class="parent-group-total">' + fmt(groupTotal) + " JH</span>" +
        "</summary>" +
        '<div class="parent-group-table-wrap"><table><thead><tr><th>Code</th><th>Libellé</th><th class="num">JH</th></tr></thead><tbody>' +
        rowsHtml + "</tbody></table></div></details>";
    }).join("");
  }

  // Detail par regroupement (Parent) puis activite du POLE - deja agrege a la
  // generation (DATA.pole.byParentActivite, voir
  // app.js::buildIndividualExportPayload) : aucune reconstruction depuis des
  // lignes individuelles ici, juste un rendu de la structure recue. Meme
  // gabarit visuel que renderTitulaireDrilldown, mais s'arrete au niveau
  // activite/projet - pas de niveau supplementaire (jamais de "qui a saisi").
  function renderPoleDrilldown(containerId, byParentActivite, months) {
    var container = document.getElementById(containerId);
    var activeMonths = months || DATA.meta.months;
    var parents = byParentActivite.slice().sort(function (a, b) { return compareCdvOrder(a.parent, b.parent); });
    if (parents.length === 0) {
      container.innerHTML = '<p class="empty-state">Aucune donnée.</p>';
      return;
    }
    var monthHeaders = activeMonths.map(function (m) { return '<th class="num">' + escapeHtml(MONTH_NAMES[m] || ("M" + m)) + "</th>"; }).join("");

    container.innerHTML = parents.map(function (p) {
      var rowsHtml = p.activites.map(function (a) {
        var monthCells = a.byMonth.filter(function (m) { return activeMonths.indexOf(m.mois) !== -1; })
          .map(function (m) { return '<td class="num">' + (m.total ? fmt(m.total) : "–") + "</td>"; }).join("");
        return "<tr><td>" + escapeHtml(a.activite) + badgeFor(a) + "</td><td>" + escapeHtml(a.objetCout || "") + "</td>" +
          '<td class="num">' + fmt(a.interne) + '</td><td class="num">' + fmt(a.at) + '</td><td class="num">' + fmt(a.total) + "</td>" +
          monthCells + "</tr>";
      }).join("");
      var accent = groupAccentAttrs(p.parent);
      return '<details class="parent-group"><summary class="' + accent.className.trim() + '"' + accent.style + '>' +
        '<span class="parent-group-name">' + escapeHtml(p.parent) + "</span>" +
        '<span class="parent-group-total">' + fmt(p.total) + " JH (" + fmt(p.interne) + " int. / " + fmt(p.at) + " AT)</span>" +
        "</summary>" +
        '<div class="parent-group-table-wrap"><table><thead><tr><th>Activité / projet</th><th>Objet de coût</th>' +
        '<th class="num">Interne</th><th class="num">AT</th><th class="num">Total</th>' + monthHeaders + "</tr></thead><tbody>" +
        rowsHtml + "</tbody></table></div></details>";
    }).join("");
  }

  // ---------- Graphique "Répartition par regroupement (Parent)" (pôle ET
  // département, deja agreges - voir DATA.pole.byParent/DATA.departement.byParent)
  // ----------

  function renderParentStackedChart(canvasId, wrapId, byParentData) {
    destroyChart(canvasId);
    var data = byParentData.slice().sort(function (a, b) { return compareCdvOrder(a.parent, b.parent); });
    document.getElementById(wrapId).style.height = Math.max(220, data.length * 30 + 40) + "px";
    chartRegistry[canvasId] = new Chart(document.getElementById(canvasId), {
      type: "bar",
      data: {
        labels: data.map(function (d) { return d.parent; }),
        datasets: [
          { label: "JH interne", data: data.map(function (d) { return round2(d.interne); }), backgroundColor: COLOR_INTERNE, borderColor: COLOR_SURFACE, borderWidth: 2, borderRadius: 4, maxBarThickness: 20, stack: "jh" },
          { label: "JH AT", data: data.map(function (d) { return round2(d.at); }), backgroundColor: COLOR_AT, borderColor: COLOR_SURFACE, borderWidth: 2, borderRadius: 4, maxBarThickness: 20, stack: "jh" },
        ],
      },
      options: {
        indexAxis: "y", responsive: true, maintainAspectRatio: false, animation: false,
        plugins: {
          legend: { position: "bottom", labels: { color: COLOR_TEXT, boxWidth: 10, boxHeight: 10 } },
          tooltip: { callbacks: { label: function (ctx) { return ctx.dataset.label + " : " + fmt(ctx.parsed.x) + " JH"; } } },
        },
        scales: {
          x: { stacked: true, beginAtZero: true, grid: { color: COLOR_GRIDLINE }, ticks: { color: COLOR_MUTED }, title: { display: true, text: "Jours (JH)", color: COLOR_MUTED } },
          y: { stacked: true, grid: { display: false }, ticks: { color: COLOR_MUTED } },
        },
      },
    });
  }

  // ---------- Navigation a 3 vues ----------

  function showIndividualView(name) {
    document.querySelectorAll(".view").forEach(function (el) { el.classList.remove("active"); });
    var section = document.getElementById("view-" + name);
    section.classList.add("active");
    document.querySelectorAll(".view-nav-btn").forEach(function (btn) {
      btn.classList.toggle("active", btn.getAttribute("data-view") === name);
    });
    window.scrollTo({ top: 0, behavior: "instant" in window ? "instant" : "auto" });
    // Les canvas Chart.js crees pendant que leur section etait display:none
    // ont une taille nulle tant qu'on ne force pas un resize a l'affichage -
    // meme technique que showView() cote site (site/js/app.js).
    requestAnimationFrame(function () {
      section.querySelectorAll("canvas").forEach(function (canvas) {
        var chart = chartRegistry[canvas.id];
        if (chart) chart.resize();
      });
    });
  }

  function initTabs() {
    document.querySelectorAll(".view-nav-btn").forEach(function (btn) {
      btn.addEventListener("click", function () { showIndividualView(btn.getAttribute("data-view")); });
    });
  }

  // ---------- Recherche (perimetre strictement limite aux donnees du titulaire) ----------

  // Memes normalisation/correspondance que la recherche globale du site
  // (site/js/app.js, section "Recherche globale") - reimplantees ici de
  // facon compacte (ce fichier n'embarque pas app.js, voir en-tete du
  // fichier) plutot que dupliquees avec une logique divergente. L'index est
  // construit UNIQUEMENT depuis DATA.titulaire.rows (jamais DATA.pole/
  // DATA.departement, qui ne sont que des agregats de contexte, pas des
  // lignes a fouiller) - le fichier ne contenant de toute facon aucune
  // ligne individuelle appartenant a quelqu'un d'autre que le titulaire
  // (voir buildIndividualExportPayload/build_individual_export_payload), la
  // recherche ne peut par construction rien exposer de plus que ce que le
  // fichier contient deja.
  function normalizeSearchText(s) {
    return String(s == null ? "" : s).trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ");
  }
  function normalizeForPosition(s) {
    return String(s == null ? "" : s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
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
  function textMatchesSearch(term, fields) {
    return fields.some(function (f) { return normalizeSearchText(f || "").indexOf(term) !== -1; });
  }

  // Surlignage temporaire d'une ligne apres navigation depuis un resultat -
  // reimplantation compacte de flashHighlightRow (site/js/app.js), meme
  // classe CSS .row-flash-highlight (deja embarquee via le CSS complet du
  // site, voir INDIVIDUAL_EXPORT_ASSETS.css).
  var individuelFlashCleanup = null;
  function flashHighlightRow(el) {
    if (!el) return;
    if (individuelFlashCleanup) individuelFlashCleanup();
    function cleanup() {
      el.classList.remove("row-flash-highlight");
      clearTimeout(timer);
      document.removeEventListener("click", onDocClick, true);
      if (individuelFlashCleanup === cleanup) individuelFlashCleanup = null;
    }
    function onDocClick(e) {
      if (el === e.target || el.contains(e.target)) return;
      cleanup();
    }
    el.classList.remove("row-flash-highlight");
    void el.offsetWidth;
    el.classList.add("row-flash-highlight");
    var timer = setTimeout(cleanup, 2700);
    document.addEventListener("click", onDocClick, true);
    individuelFlashCleanup = cleanup;
  }

  // Index construit une seule fois (pas a chaque frappe), par regroupement
  // d'activite BRUTE (meme cle que renderTitulaireProjetsDetail/
  // renderFlatDetailList) - une seule passe suffit ici (contrairement au
  // site, qui separe KPI_DATA.projectLines des autres lignes) puisque le
  // "type" d'une activite est deja fige par ligne (jamais mixte au sein
  // d'un meme groupe). 4 categories, memes libelles que la recherche
  // globale du site : "projet" (type Projet, hors Activites Post Projets),
  // "etude" (type Etude), "post-projet" (isPostProjetRow, meme fonction qui
  // exclut deja ces lignes de "projet" - exclusivite garantie par
  // construction), "activite" (le reste).
  var INDIV_SEARCH_MAX_RESULTS = 50;
  var INDIV_SEARCH_TYPE_LABELS = { projet: "Projet", etude: "Étude", "post-projet": "Activité post projets", activite: "Autre activité" };
  var individuelSearchIndex = null;

  function buildIndividuelSearchIndex(rows) {
    var byActiviteMap = new Map();
    rows.forEach(function (r) {
      if (!byActiviteMap.has(r.activite)) {
        byActiviteMap.set(r.activite, {
          activite: r.activite, parent: r.parent, objetCout: r.objetCout, type: r.type,
          isPostProjet: isPostProjetRow(r), total: 0,
        });
      }
      byActiviteMap.get(r.activite).total += r.jhInterne + r.jhAt;
    });

    var items = [];
    byActiviteMap.forEach(function (g) {
      var isProjet = !g.isPostProjet && g.type === "Projet";
      var isEtude = !g.isPostProjet && g.type === "Etude";
      var kind = isProjet ? "projet" : (isEtude ? "etude" : (g.isPostProjet ? "post-projet" : "activite"));
      var cl = isProjet ? projectCodeAndLabel(g.activite) : { code: "", label: g.activite };
      items.push({
        kind: kind, activite: g.activite, label: cl.label, code: cl.code,
        parent: g.parent, objetCout: g.objetCout, jh: round2(g.total),
      });
    });
    return items;
  }

  function individuelSearchParentLabel(parent) {
    return parent || "Sans CDV";
  }

  function individuelSearchQuery(rawTerm, rows) {
    var term = normalizeSearchText(rawTerm);
    if (!term) return { results: [], total: 0 };
    if (!individuelSearchIndex) individuelSearchIndex = buildIndividuelSearchIndex(rows);
    var matches = individuelSearchIndex.filter(function (item) {
      return textMatchesSearch(term, [item.code, item.label, item.objetCout]);
    });
    matches.sort(function (a, b) { return b.jh - a.jh; });
    return { results: matches.slice(0, INDIV_SEARCH_MAX_RESULTS), total: matches.length };
  }

  function closeIndividuelSearchResults() {
    var panel = document.getElementById("individuel-search-results");
    if (panel) { panel.hidden = true; panel.innerHTML = ""; }
  }

  function renderIndividuelSearchResults(rawTerm, rows) {
    var panel = document.getElementById("individuel-search-results");
    var clearBtn = document.getElementById("individuel-search-clear");
    if (!panel || !clearBtn) return;
    clearBtn.hidden = !rawTerm;
    if (!rawTerm) { closeIndividuelSearchResults(); return; }

    var q = individuelSearchQuery(rawTerm, rows);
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
      metaParts.push(escapeHtml(individuelSearchParentLabel(item.parent)));
      metaParts.push('<span class="global-search-result-type">' + escapeHtml(INDIV_SEARCH_TYPE_LABELS[item.kind]) + "</span>");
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
        closeIndividuelSearchResults();
        navigateToIndividuelSearchResult(item);
      });
    });
  }

  // Navigation depuis un resultat : bascule sur "Mes indicateurs" (seule vue
  // concernee, puisque la recherche ne porte que sur les donnees du
  // titulaire), ouvre le panneau/la ligne correspondante et la surligne -
  // reutilise flashHighlightRow ci-dessus, jamais un nouveau mecanisme.
  // Reinitialise d'abord le filtre "Periode" sur "tous les mois" s'il est
  // restreint - meme principe que la recherche globale du site, qui
  // reinitialise les filtres de la vue de destination pour garantir que le
  // clic aboutit toujours (voir CLAUDE.md, "Recherche globale") : une
  // activite exclue par le filtre "Periode" courant n'a tout simplement
  // aucune ligne dans le DOM tant qu'on ne revient pas sur "tous les mois".
  function navigateToIndividuelSearchResult(item) {
    resetPeriodeFilterIfNeeded();
    if (item.kind === "projet") {
      navigateToIndividuelProjet(item);
    } else if (item.kind === "etude") {
      navigateToIndividuelFlatRow(item, "individuel-etudes-detail-card", "individuel-etudes-detail");
    } else if (item.kind === "post-projet") {
      navigateToIndividuelFlatRow(item, "individuel-post-projets-detail-card", "individuel-post-projets-detail");
    } else {
      navigateToIndividuelActivite(item);
    }
  }

  function navigateToIndividuelProjet(item) {
    showIndividualView("mes-indicateurs");
    var card = document.getElementById("individuel-projets-detail-card");
    if (card) card.hidden = false;
    var row = document.querySelector('#individuel-projets-detail tr[data-activite="' + CSS.escape(item.activite) + '"]');
    if (!row) return;
    var details = row.closest("details");
    if (details) details.open = true;
    row.scrollIntoView({ behavior: "smooth", block: "center" });
    flashHighlightRow(row);
  }

  function navigateToIndividuelFlatRow(item, cardId, containerId) {
    showIndividualView("mes-indicateurs");
    var card = document.getElementById(cardId);
    if (card) card.hidden = false;
    var row = document.querySelector("#" + containerId + ' tr[data-activite="' + CSS.escape(item.activite) + '"]');
    if (!row) return;
    row.scrollIntoView({ behavior: "smooth", block: "center" });
    flashHighlightRow(row);
  }

  function navigateToIndividuelActivite(item) {
    showIndividualView("mes-indicateurs");
    var row = document.querySelector('#individuel-drilldown tr[data-activite="' + CSS.escape(item.activite) + '"]');
    if (!row) return;
    var details = row.closest("details");
    if (details) details.open = true;
    row.scrollIntoView({ behavior: "smooth", block: "center" });
    flashHighlightRow(row);
  }

  function initIndividuelGlobalSearch(rows) {
    var input = document.getElementById("individuel-search-input");
    var clearBtn = document.getElementById("individuel-search-clear");
    var wrap = document.getElementById("individuel-search");
    if (!input || !clearBtn || !wrap) return;

    input.addEventListener("input", function () { renderIndividuelSearchResults(input.value, rows); });
    input.addEventListener("focus", function () { if (input.value) renderIndividuelSearchResults(input.value, rows); });
    clearBtn.addEventListener("click", function () {
      input.value = "";
      closeIndividuelSearchResults();
      clearBtn.hidden = true;
      input.focus();
    });
    document.addEventListener("click", function (e) {
      if (!wrap.contains(e.target)) closeIndividuelSearchResults();
    }, true);
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") closeIndividuelSearchResults();
    });
  }

  // ---------- Filtre "Période" (decision du 2026-10-06, voir CLAUDE.md
  // "Export individuel") ----------
  //
  // Case a cocher par mois disponible, selection multiple, "tous les mois"
  // coche par defaut - s'applique aux 3 vues (tuiles/tableaux/graphiques,
  // SAUF les graphiques "Evolution mensuelle" qui restent toujours sur
  // l'integralite de l'annee, comme partout ailleurs sur le site : voir
  // CLAUDE.md, les nombreuses mentions "le graphique d'evolution mensuelle
  // reste sur toute la periode"). Remplace l'ancien filtre local a une
  // seule tuile ("Nombre de projets", mois unique) retire a cette occasion -
  // desormais couvert, et depasse, par ce filtre global multi-mois.
  //
  // Bloc "Mes indicateurs" : recalcule directement depuis DATA.titulaire.rows
  // (lignes individuelles disponibles). Blocs "Mon equipe"/"Notre
  // departement" : DATA.pole/DATA.departement ne contiennent QUE des
  // agregats (aucune ligne brute, par construction - voir
  // buildIndividualExportPayload/build_individual_export_payload), donc
  // recalcules depuis les ventilations mensuelles deja embarquees
  // (byParent[].byMonth, byGroupeActivite[].byMonth, byParentActivite[].
  // activites[].byMonth) plutot que depuis des lignes qui n'existent pas ici -
  // memes sommes, jamais un second calcul divergent de celles utilisees pour
  // l'affichage "tous les mois" (reutilisees telles quelles quand le filtre
  // couvre l'integralite de la periode, pour eviter tout ecart d'arrondi).
  //
  // Effectifs (pole.nbCollaborateurs/departement.nbCollaborateurs) : PAS
  // filtrables par ce controle (le payload ne contient pas de decompte
  // nominatif par mois, et ne doit pas en contenir - voir CLAUDE.md
  // "Etancheite et controle anti-fuite") - restent sur l'ensemble de la
  // periode quel que soit le filtre, annotes comme tels sur leur tuile.

  function sumMonthlyTotalOnly(byMonthArr, months) {
    var total = 0;
    byMonthArr.forEach(function (m) { if (months.indexOf(m.mois) !== -1) total += m.total; });
    return round2(total);
  }

  function filterByParentAgg(aggArray, months, isFull) {
    return aggArray.map(function (item) {
      var f = isFull ? { interne: item.interne, at: item.at, total: item.total } : sumMonthlyTotals(item.byMonth, months);
      return { parent: item.parent, interne: f.interne, at: f.at, total: f.total };
    }).filter(function (item) { return item.total > 0; });
  }

  function filterByGroupeAgg(aggArray, months, isFull) {
    return aggArray.map(function (item) {
      var total = isFull ? item.total : sumMonthlyTotalOnly(item.byMonth, months);
      return { groupe: item.groupe, total: total };
    }).filter(function (item) { return item.total > 0; });
  }

  function filterByParentActiviteAgg(byParentActivite, months, isFull) {
    return byParentActivite.map(function (p) {
      var activites = p.activites.map(function (a) {
        var f = isFull ? { interne: a.interne, at: a.at, total: a.total } : sumMonthlyTotals(a.byMonth, months);
        return {
          activite: a.activite, objetCout: a.objetCout, type: a.type, classification: a.classification, socle: a.socle,
          interne: f.interne, at: f.at, total: f.total, byMonth: a.byMonth,
        };
      }).filter(function (a) { return a.total > 0; });
      var pf = activites.reduce(function (s, a) { return { interne: s.interne + a.interne, at: s.at + a.at, total: s.total + a.total }; }, { interne: 0, at: 0, total: 0 });
      return { parent: p.parent, interne: round2(pf.interne), at: round2(pf.at), total: round2(pf.total), activites: activites };
    }).filter(function (p) { return p.total > 0; });
  }

  // Bloc "Mes indicateurs" - identique au contenu precedemment en dur dans
  // render(), parametre par `months` (liste de mois coches). Le graphique
  // "Evolution mensuelle" seul continue d'utiliser DATA.titulaire.rows en
  // entier (jamais `rows`, la version filtree) - voir note ci-dessus.
  function renderIndividuelBlock(months) {
    var emptyEl = document.getElementById("periode-empty-individuel");
    var contentEl = document.getElementById("individuel-content");
    if (months.length === 0) { emptyEl.hidden = false; contentEl.hidden = true; return; }
    emptyEl.hidden = true; contentEl.hidden = false;

    var allRows = DATA.titulaire.rows;
    var isFull = months.length === DATA.meta.months.length;
    var rows = isFull ? allRows : allRows.filter(function (r) { return months.indexOf(r.mois) !== -1; });

    var s = sumJH(rows);
    var projetRows = rows.filter(function (r) { return !isPostProjetRow(r) && r.type === "Projet"; });
    var nbProjets = new Set(projetRows.map(function (r) { return r.activite; })).size;
    var projetsJH = round2(sumJH(projetRows).total);

    // "Études" : meme filtre que la Vue Projet (r.type === "Etude", colonne
    // calculee cote export sur le motif ^.-3 - voir CLAUDE.md "Colonnes
    // reconstruites depuis les données brutes") ; "Générique" deja exclue
    // en amont (jamais presente dans DATA.titulaire.rows).
    var etudeRows = rows.filter(function (r) { return r.type === "Etude"; });
    var nbEtudes = new Set(etudeRows.map(function (r) { return r.activite; })).size;
    var etudesJH = round2(sumJH(etudeRows).total);

    // "Activités projets terminés" : meme filtre que la 2e des 3 categories
    // EXCLUSIVES deja en place cote site (Vue Collaborateur, voir CLAUDE.md
    // "Activités projets terminés") - `isPostProjetRow`, la MEME fonction
    // que celle qui EXCLUT deja ces lignes de `projetRows`/`nbProjets`
    // ci-dessus : l'exclusivite entre "Nombre de projets" et ce KPI est
    // donc garantie par construction.
    var postProjetRows = rows.filter(isPostProjetRow);
    var nbPostProjets = new Set(postProjetRows.map(function (r) { return r.activite; })).size;
    var postProjetsJH = round2(sumJH(postProjetRows).total);

    // KPI JH interne / JH AT selon la nature du collaborateur (decision du
    // 2026-09-24) : un seul des deux est affiche, l'autre serait de toute
    // facon a zero pour ce collaborateur (personnel externe = uniquement du
    // JH AT, voir CLAUDE.md "Identification des prestataires" ; interne =
    // uniquement du JH interne en pratique) - meme regle de detection que
    // estPrestataire cote site (mot "prestataire" dans le nom), deja
    // calculee UNE FOIS par personne cote export (DATA.meta.estPrestataire,
    // voir buildIndividualExportPayload/build_individual_export_payload) -
    // jamais recalculee ici.
    //
    // "Part AT" masque pour un collaborateur interne (decision du
    // 2026-09-25) : cette part n'a de sens que si le collaborateur a de
    // l'AT a comparer au reste - garde uniquement pour un prestataire
    // (100% AT par construction, mais la tuile reste alors coherente avec
    // le reste du site qui l'affiche systematiquement pour un prestataire,
    // voir Vue Prestataire). Aucun autre KPI n'est masque pour un interne.
    var estPrestataire = !!DATA.meta.estPrestataire;
    var tilesIndividuel = [
      { label: "Total JH", value: fmt(s.total), cls: "" },
    ];
    if (estPrestataire) {
      tilesIndividuel.push({ label: "JH AT (externe)", value: fmt(s.at), cls: "series-at" });
      tilesIndividuel.push({ label: "Part AT", value: pct(s.at, s.total), cls: "" });
    } else {
      tilesIndividuel.push({ label: "JH interne", value: fmt(s.interne), cls: "series-interne" });
    }
    tilesIndividuel.push({
      label: "Nombre de projets",
      value: fmtInt(nbProjets) + '<span class="stat-tile-value-sub"> • ' + fmt(projetsJH) + " JH</span>",
      cls: "", id: "individuel-tile-projets", clickable: true,
    });
    tilesIndividuel.push({
      label: "Études",
      value: fmtInt(nbEtudes) + '<span class="stat-tile-value-sub"> • ' + fmt(etudesJH) + " JH</span>",
      cls: "", id: "individuel-tile-etudes", clickable: true,
    });
    tilesIndividuel.push({
      label: "Activités projets terminés",
      value: fmtInt(nbPostProjets) + '<span class="stat-tile-value-sub"> • ' + fmt(postProjetsJH) + " JH</span>",
      cls: "", id: "individuel-tile-post-projets", clickable: true,
    });
    renderTiles("individuel-tiles", tilesIndividuel);

    // KPI cliquables : chaque tuile bascule la visibilite de son panneau
    // detail (wireClickableTilePanel) - le CONTENU, lui, est recalcule a
    // chaque changement de filtre (voir plus haut), qu'il soit visible ou
    // non a cet instant. Memes lignes/filtres que les tuiles ci-dessus,
    // jamais un second perimetre divergent.
    renderTitulaireProjetsDetail("individuel-projets-detail", rows, nbProjets);
    wireClickableTilePanel("individuel-tile-projets", "individuel-projets-detail-card");

    renderFlatDetailList("individuel-etudes-detail", etudeRows, "Études", nbEtudes);
    wireClickableTilePanel("individuel-tile-etudes", "individuel-etudes-detail-card");

    renderFlatDetailList("individuel-post-projets-detail", postProjetRows, "Activités projets terminés", nbPostProjets);
    wireClickableTilePanel("individuel-tile-post-projets", "individuel-post-projets-detail-card");

    renderMonthlyBarChart("individuel-monthly-chart", byMonthOf(allRows));
    renderParentBarChart("individuel-parent-chart", "individuel-parent-chart-wrap", rows);
    renderProjetsDonut("individuel-projets-chart", rows);
    renderTitulaireDrilldown("individuel-drilldown", rows, months);
  }

  // Bloc "Mon équipe" (pôle) - recalcule depuis les agregats deja embarques
  // (voir note en tete de section).
  function renderEquipeBlock(months) {
    var emptyEl = document.getElementById("periode-empty-equipe");
    var contentEl = document.getElementById("equipe-content");
    if (months.length === 0) { emptyEl.hidden = false; contentEl.hidden = true; return; }
    emptyEl.hidden = true; contentEl.hidden = false;

    var pole = DATA.pole;
    var isFull = months.length === DATA.meta.months.length;
    var totals = isFull ? pole.totals : sumMonthlyTotals(pole.byMonth, months);
    var moyenneParPersonne = pole.nbCollaborateurs ? round2(totals.total / pole.nbCollaborateurs) : 0;

    renderTiles("equipe-tiles", [
      { label: "Collaborateurs du pôle", value: fmtInt(pole.nbCollaborateurs) + '<span class="stat-tile-value-sub"> (période complète)</span>', cls: "" },
      { label: "Total JH du pôle", value: fmt(totals.total), cls: "" },
      { label: "Charge moyenne / personne", value: fmt(moyenneParPersonne), cls: "" },
    ]);

    var poleParentData = filterByParentAgg(pole.byParent, months, isFull).sort(function (a, b) { return compareCdvOrder(a.parent, b.parent); });
    renderParentStackedChart("equipe-parent-chart", "equipe-parent-chart-wrap", poleParentData);
    renderGroupeActiviteDonut("equipe-groupe-chart", filterByGroupeAgg(pole.byGroupeActivite, months, isFull));
    renderMonthlyBarChart("equipe-monthly-chart", pole.byMonth);
    renderPoleDrilldown("equipe-drilldown", filterByParentActiviteAgg(pole.byParentActivite, months, isFull), months);
  }

  // Bloc "Notre département" - meme principe que renderEquipeBlock.
  function renderDeptBlock(months) {
    var emptyEl = document.getElementById("periode-empty-dept");
    var contentEl = document.getElementById("dept-content");
    if (months.length === 0) { emptyEl.hidden = false; contentEl.hidden = true; return; }
    emptyEl.hidden = true; contentEl.hidden = false;

    var dept = DATA.departement;
    var isFull = months.length === DATA.meta.months.length;
    var totals = isFull ? dept.totals : sumMonthlyTotals(dept.byMonth, months);

    renderTiles("dept-tiles", [
      { label: "Total JH", value: fmt(totals.total), cls: "" },
      { label: "JH interne", value: fmt(totals.interne), cls: "series-interne" },
      { label: "JH AT (externe)", value: fmt(totals.at), cls: "series-at" },
      { label: "Collaborateurs", value: fmtInt(dept.nbCollaborateurs) + '<span class="stat-tile-value-sub"> (période complète)</span>', cls: "" },
    ]);

    var deptParentData = filterByParentAgg(dept.byParent, months, isFull).sort(function (a, b) { return compareCdvOrder(a.parent, b.parent); });
    renderParentStackedChart("dept-parent-chart", "dept-parent-chart-wrap", deptParentData);
    renderGroupeActiviteDonut("dept-groupe-chart", filterByGroupeAgg(dept.byGroupeActivite, months, isFull));
    renderMonthlyBarChart("dept-monthly-chart", dept.byMonth);
  }

  var periodeCheckedMonths = (DATA.meta.months || []).slice();

  function periodeActiveLabel(months) {
    if (months.length === DATA.meta.months.length) return "tous les mois";
    if (months.length === 0) return "aucun mois sélectionné";
    return months.slice().sort(function (a, b) { return a - b; })
      .map(function (m) { return MONTH_NAMES[m] || ("M" + m); }).join(", ");
  }

  function applyPeriodeFilter() {
    var label = document.getElementById("periode-filter-active");
    if (label) label.textContent = periodeActiveLabel(periodeCheckedMonths);
    renderIndividuelBlock(periodeCheckedMonths);
    renderEquipeBlock(periodeCheckedMonths);
    renderDeptBlock(periodeCheckedMonths);
    // Memes canvas Chart.js que showIndividualView() : un graphique recree
    // pendant que sa section est display:none garde une taille nulle tant
    // qu'on ne force pas un resize.
    requestAnimationFrame(function () {
      document.querySelectorAll(".view.active canvas").forEach(function (canvas) {
        var chart = chartRegistry[canvas.id];
        if (chart) chart.resize();
      });
    });
  }

  // Reinitialise le filtre "Periode" sur "tous les mois" s'il est restreint -
  // utilise par la navigation depuis un resultat de recherche (voir plus
  // haut), pour garantir qu'une activite trouvee par la recherche a bien une
  // ligne dans le DOM au moment de la surligner.
  function resetPeriodeFilterIfNeeded() {
    if (periodeCheckedMonths.length === DATA.meta.months.length) return;
    document.querySelectorAll('#periode-filter-months input[type="checkbox"]').forEach(function (cb) { cb.checked = true; });
    var toggleAll = document.getElementById("periode-filter-toggle-all");
    if (toggleAll) toggleAll.checked = true;
    periodeCheckedMonths = DATA.meta.months.slice();
    applyPeriodeFilter();
  }

  // Liste deroulante a selection multiple (decision du 2026-10-06) : fermee
  // par defaut, un bouton affiche la selection active et ouvre/ferme un
  // panneau contenant les cases par mois + un toggle "Tout selectionner /
  // Tout deselectionner" - reste ouverte pendant qu'on coche plusieurs
  // mois (chaque case recalcule immediatement, meme principe "live" que le
  // reste du site), se ferme au clic sur le bouton, en dehors du panneau,
  // ou via Echap.
  function initPeriodeFilter() {
    var toggleBtn = document.getElementById("periode-filter-toggle");
    var panel = document.getElementById("periode-filter-panel");
    var monthsContainer = document.getElementById("periode-filter-months");
    var toggleAll = document.getElementById("periode-filter-toggle-all");
    if (!toggleBtn || !panel || !monthsContainer || !toggleAll) return;

    monthsContainer.innerHTML = DATA.meta.months.map(function (m) {
      return '<label class="periode-filter-month"><input type="checkbox" value="' + m + '" checked> ' +
        escapeHtml(MONTH_NAMES[m] || ("Mois " + m)) + "</label>";
    }).join("");
    var checkboxes = Array.prototype.slice.call(monthsContainer.querySelectorAll('input[type="checkbox"]'));

    function syncFromCheckboxes() {
      periodeCheckedMonths = checkboxes.filter(function (cb) { return cb.checked; }).map(function (cb) { return Number(cb.value); });
      toggleAll.checked = periodeCheckedMonths.length === checkboxes.length;
      applyPeriodeFilter();
    }
    checkboxes.forEach(function (cb) { cb.addEventListener("change", syncFromCheckboxes); });

    toggleAll.addEventListener("change", function () {
      checkboxes.forEach(function (cb) { cb.checked = toggleAll.checked; });
      syncFromCheckboxes();
    });

    function openPanel() { panel.hidden = false; toggleBtn.setAttribute("aria-expanded", "true"); }
    function closePanel() { panel.hidden = true; toggleBtn.setAttribute("aria-expanded", "false"); }
    toggleBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      if (panel.hidden) openPanel(); else closePanel();
    });
    document.addEventListener("click", function (e) {
      if (!panel.hidden && !panel.contains(e.target) && e.target !== toggleBtn) closePanel();
    }, true);
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !panel.hidden) closePanel();
    });

    applyPeriodeFilter();
  }

  // ---------- Orchestration ----------

  function render() {
    document.getElementById("meta-titulaire").textContent = DATA.meta.titulaireNom;
    document.getElementById("meta-pole").textContent = DATA.meta.pole || "—";
    document.getElementById("meta-generated").textContent = new Date(DATA.meta.generatedAt).toLocaleDateString("fr-FR") +
      " à " + new Date(DATA.meta.generatedAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
    document.getElementById("meta-source").textContent = DATA.meta.sourceFile || "";

    initTabs();
    initIndividuelGlobalSearch(DATA.titulaire.rows);
    initPeriodeFilter();
    showIndividualView("mes-indicateurs");
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", render);
  else render();
})();
