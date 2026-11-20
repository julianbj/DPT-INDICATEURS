'use strict';
// Aides des tests de SPEC-0010 (exports image et Excel dans le navigateur) : fenêtre double (thème, presse-papiers,
// URL d'objet, Blob, reportError), canvas et contexte 2D doubles qui suivent les pixels des quatre coins et les
// textes dessinés, double de Chart.js qui « dessine » (dimensionnement, effacement, crochets des extensions),
// lecteur d'archive zip STORE et de feuille SpreadsheetML minimale, montage d'une page synthétique.
//
// Interface attendue de la page : tests/js/README.md, section « Exports (SPEC-0010) ».
// Ce fichier n'est pas un fichier de tests (node --test ne le lance pas) : il est chargé par les spec_0010_*.test.js
// et par spec_0010_produire_classeur.js (appelé par tests/test_spec_0010_classeur.py).

const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { FauxDocument, FauxElement, FauxEvenement, construireElement, visibles, texte, estVisible, choisir, cliquer } = require('./faux_dom');
const { creerDoubleChart } = require('./double_chart');
const { affichage, moteur, creerHorloge, bloc, META, DOSSIER_SITE } = require('./outils');

const MENTION_NOMINATIF = 'NOMINATIF — usage interne';
const MESSAGE_COPIE_OK = 'Image copiée.';
const MESSAGE_COPIE_IMPOSSIBLE = 'Copie impossible dans ce navigateur : utilisez Télécharger.';
const MESSAGE_ECHEC = "L'export a échoué.";
const MESSAGE_ILLISIBLE = 'Les données de cette page sont illisibles.';
const DUREE_MESSAGE_MS = 2600;

// --- Couleurs ------------------------------------------------------------------------------------

const NOMMEES = { white: [255, 255, 255, 1], black: [0, 0, 0, 1], transparent: [0, 0, 0, 0] };

/** [r, g, b, a] (a entre 0 et 1) d'une couleur CSS simple ; null si elle n'est pas reconnue (comme un canvas qui l'ignore). */
function versRvba(couleur) {
  if (typeof couleur !== 'string') return null;
  const c = couleur.trim().toLowerCase();
  if (c in NOMMEES) return [...NOMMEES[c]];
  let m = /^#([0-9a-f]{3,8})$/.exec(c);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = [...h].map((x) => x + x).join('');
    if (h.length !== 6 && h.length !== 8) return null;
    const n = (i) => parseInt(h.slice(i, i + 2), 16);
    return [n(0), n(2), n(4), h.length === 8 ? n(6) / 255 : 1];
  }
  m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*(?:[,/]\s*([\d.]+%?)\s*)?\)$/.exec(c);
  if (m) {
    let a = 1;
    if (m[4] !== undefined) a = m[4].endsWith('%') ? Number(m[4].slice(0, -1)) / 100 : Number(m[4]);
    return [Number(m[1]), Number(m[2]), Number(m[3]), a];
  }
  return null;
}

/** Forme comparable d'une couleur (« #rrggbb » ou « #rrggbbaa ») ; la valeur brute si elle n'est pas reconnue. */
function normaliserCouleur(couleur) {
  const rvba = versRvba(couleur);
  if (!rvba) return couleur;
  const h = (x) => Math.round(x).toString(16).padStart(2, '0');
  return `#${h(rvba[0])}${h(rvba[1])}${h(rvba[2])}${rvba[3] === 1 ? '' : h(rvba[3] * 255)}`;
}

/** Couleurs de texte et de grille du thème clair, lues dans style.css (premières valeurs, hors bloc sombre). */
function couleursThemeClair() {
  const css = fs.readFileSync(path.join(DOSSIER_SITE, 'style.css'), 'utf8');
  const clair = css.split(/@media\s*\(\s*prefers-color-scheme\s*:\s*dark\s*\)/)[0];
  const lire = (nom) => {
    const m = new RegExp(`${nom}\\s*:\\s*(#[0-9a-fA-F]{3,8})`).exec(clair);
    assert.ok(m, `${nom} absente du thème clair de style.css`);
    return normaliserCouleur(m[1]);
  };
  return { texte: lire('--neutre-texte'), grille: lire('--neutre-bordure') };
}

const SOMBRE = { color: 'rgb(236, 236, 234)', fontFamily: 'system-ui', '--neutre-bordure': '#3A3C42', sombre: true };
const CLAIR = { color: 'rgb(26, 26, 26)', fontFamily: 'system-ui', '--neutre-bordure': '#DEDDD6', sombre: false };

// --- Canvas et contexte 2D doubles ---------------------------------------------------------------

const TRANSPARENT = [0, 0, 0, 0];

/** Composition « source-over » de deux couleurs [r, g, b, a] (a entre 0 et 1). */
function composer(dessus, dessous) {
  const a = dessus[3] + dessous[3] * (1 - dessus[3]);
  if (a === 0) return [0, 0, 0, 0];
  const canal = (i) => (dessus[i] * dessus[3] + dessous[i] * dessous[3] * (1 - dessus[3])) / a;
  return [canal(0), canal(1), canal(2), a];
}

/**
 * Contexte 2D enregistreur : suit la transformation (échelle et translation), l'état (save / restore), et
 * reporte sur le canvas les remplissages, effacements, textes et images qui touchent ses quatre pixels de coin.
 * Toute méthode inconnue est acceptée sans effet (Proxy).
 */
class FauxContexte2D {
  constructor(canvas) {
    this.canvas = canvas;
    this._pile = [];
    this._chemin = [];
    this._reinitialiser();
  }
  _reinitialiser() {
    this._etat = {
      fillStyle: '#000000',
      strokeStyle: '#000000',
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
      font: '10px sans-serif',
      textAlign: 'start',
      textBaseline: 'alphabetic',
      lineWidth: 1,
      matrice: [1, 0, 0, 1, 0, 0],
    };
    this._pile = [];
    this._chemin = [];
  }
  get fillStyle() {
    return this._etat.fillStyle;
  }
  set fillStyle(v) {
    if (typeof v !== 'string' || versRvba(v)) this._etat.fillStyle = v;
  }
  get strokeStyle() {
    return this._etat.strokeStyle;
  }
  set strokeStyle(v) {
    if (typeof v !== 'string' || versRvba(v)) this._etat.strokeStyle = v;
  }
  get globalAlpha() {
    return this._etat.globalAlpha;
  }
  set globalAlpha(v) {
    this._etat.globalAlpha = Number(v);
  }
  get globalCompositeOperation() {
    return this._etat.globalCompositeOperation;
  }
  set globalCompositeOperation(v) {
    this._etat.globalCompositeOperation = String(v);
  }
  get font() {
    return this._etat.font;
  }
  set font(v) {
    this._etat.font = String(v);
  }
  get textAlign() {
    return this._etat.textAlign;
  }
  set textAlign(v) {
    this._etat.textAlign = String(v);
  }
  get textBaseline() {
    return this._etat.textBaseline;
  }
  set textBaseline(v) {
    this._etat.textBaseline = String(v);
  }
  get lineWidth() {
    return this._etat.lineWidth;
  }
  set lineWidth(v) {
    this._etat.lineWidth = Number(v);
  }
  save() {
    this._pile.push({ ...this._etat, matrice: [...this._etat.matrice] });
  }
  restore() {
    if (this._pile.length) this._etat = this._pile.pop();
  }
  setTransform(a, b, c, d, e, f) {
    if (typeof a === 'object' && a !== null) this._etat.matrice = [a.a ?? 1, a.b ?? 0, a.c ?? 0, a.d ?? 1, a.e ?? 0, a.f ?? 0];
    else this._etat.matrice = [a, b, c, d, e, f].map(Number);
  }
  resetTransform() {
    this._etat.matrice = [1, 0, 0, 1, 0, 0];
  }
  getTransform() {
    const [a, b, c, d, e, f] = this._etat.matrice;
    return { a, b, c, d, e, f };
  }
  transform(a, b, c, d, e, f) {
    const [a0, , , d0, e0, f0] = this._etat.matrice;
    this._etat.matrice = [a0 * a, 0, 0, d0 * d, a0 * e + e0, d0 * f + f0];
    void b;
    void c;
  }
  scale(x, y) {
    const m = this._etat.matrice;
    this._etat.matrice = [m[0] * x, m[1], m[2], m[3] * y, m[4], m[5]];
  }
  translate(x, y) {
    const m = this._etat.matrice;
    this._etat.matrice = [m[0], m[1], m[2], m[3], m[4] + m[0] * x, m[5] + m[3] * y];
  }
  rotate() {}
  /** Rectangle en pixels du canvas après transformation. */
  _versPixels(x, y, l, h) {
    const [a, , , d, e, f] = this._etat.matrice;
    const x0 = a * x + e;
    const x1 = a * (x + l) + e;
    const y0 = d * y + f;
    const y1 = d * (y + h) + f;
    return [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)];
  }
  fillRect(x, y, l, h) {
    this.canvas._peindre(this._versPixels(x, y, l, h), versRvba(this._etat.fillStyle) || [0, 0, 0, 1], this._etat);
  }
  clearRect(x, y, l, h) {
    this.canvas._effacer(this._versPixels(x, y, l, h));
  }
  strokeRect() {}
  beginPath() {
    this._chemin = [];
  }
  rect(x, y, l, h) {
    this._chemin.push(this._versPixels(x, y, l, h));
  }
  roundRect(x, y, l, h) {
    this._chemin.push(this._versPixels(x, y, l, h));
  }
  fill() {
    for (const r of this._chemin) this.canvas._peindre(r, versRvba(this._etat.fillStyle) || [0, 0, 0, 1], this._etat);
  }
  fillText(t, x, y) {
    this.canvas._ecrire(String(t), this._etat.fillStyle, 'fill', x, y);
  }
  strokeText(t, x, y) {
    this.canvas._ecrire(String(t), this._etat.strokeStyle, 'stroke', x, y);
  }
  measureText(t) {
    const largeur = String(t).length * 6;
    return { width: largeur, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2, actualBoundingBoxLeft: 0, actualBoundingBoxRight: largeur };
  }
  drawImage(source, ...args) {
    this.canvas._dessinerImage(source, args, this);
  }
  createLinearGradient() {
    return { addColorStop() {} };
  }
  createRadialGradient() {
    return { addColorStop() {} };
  }
  createPattern() {
    return null;
  }
  getImageData(x, y, l, h) {
    return { width: l, height: h, data: new Uint8ClampedArray(Math.max(0, l * h * 4)) };
  }
  putImageData() {}
}

function contexteAvecProxy(canvas) {
  const contexte = new FauxContexte2D(canvas);
  return new Proxy(contexte, {
    get(cible, cle, recepteur) {
      if (cle in cible) {
        const valeur = Reflect.get(cible, cle, recepteur);
        return typeof valeur === 'function' ? valeur.bind(cible) : valeur;
      }
      if (typeof cle === 'string' && !cle.startsWith('_')) return () => undefined;
      return undefined;
    },
    set(cible, cle, valeur) {
      if (cle in cible) cible[cle] = valeur;
      else cible[cle] = valeur;
      return true;
    },
  });
}

/**
 * Transforme un élément canvas du faux DOM en canvas double :
 * - `width` / `height` (300 × 150 par défaut ; les poser efface le canvas et réinitialise le contexte, comme un navigateur) ;
 * - attaché au document : affiché en `env.largeurCss` × `env.hauteurCss` pixels CSS (clientWidth, getBoundingClientRect) ;
 *   détaché (canvas hors écran) : 0 × 0 ;
 * - `getContext('2d')` : contexte enregistreur ; `toBlob(rappel, type)` : « PNG » double (Blob de type demandé,
 *   contenu JSON : dimensions, couleur des quatre coins, textes dessinés, graphiques rendus), rendu de façon
 *   asynchrone ; rend `null` si `env.toBlobNull` est vrai.
 */
function equiperCanvas(canvas, document, env) {
  let largeur = 300;
  let hauteur = 150;
  let contexte = null;
  canvas._estDouble = true;
  canvas._coins = [TRANSPARENT, TRANSPARENT, TRANSPARENT, TRANSPARENT];
  canvas._textes = [];
  canvas._graphiques = [];
  canvas._operationsDirectes = 0;
  env.canvas.push(canvas);
  const effacerTout = () => {
    canvas._coins = [TRANSPARENT, TRANSPARENT, TRANSPARENT, TRANSPARENT];
    canvas._textes = [];
    canvas._graphiques = [];
    if (contexte) contexte._reinitialiser();
  };
  Object.defineProperty(canvas, 'width', {
    configurable: true,
    get: () => largeur,
    set(v) {
      largeur = Math.max(0, Math.floor(Number(v) || 0));
      effacerTout();
    },
  });
  Object.defineProperty(canvas, 'height', {
    configurable: true,
    get: () => hauteur,
    set(v) {
      hauteur = Math.max(0, Math.floor(Number(v) || 0));
      effacerTout();
    },
  });
  const poserAttribut = canvas.setAttribute.bind(canvas);
  canvas.setAttribute = (nom, valeur) => {
    poserAttribut(nom, valeur);
    if (String(nom).toLowerCase() === 'width') canvas.width = valeur;
    if (String(nom).toLowerCase() === 'height') canvas.height = valeur;
  };
  const affiche = () => document.contains(canvas);
  Object.defineProperty(canvas, 'clientWidth', { configurable: true, get: () => (affiche() ? env.largeurCss : 0) });
  Object.defineProperty(canvas, 'clientHeight', { configurable: true, get: () => (affiche() ? env.hauteurCss : 0) });
  Object.defineProperty(canvas, 'offsetWidth', { configurable: true, get: () => (affiche() ? env.largeurCss : 0) });
  Object.defineProperty(canvas, 'offsetHeight', { configurable: true, get: () => (affiche() ? env.hauteurCss : 0) });
  canvas.getBoundingClientRect = () => {
    const l = affiche() ? env.largeurCss : 0;
    const h = affiche() ? env.hauteurCss : 0;
    return { x: 0, y: 0, left: 0, top: 0, width: l, height: h, right: l, bottom: h };
  };
  canvas.getContext = (type) => {
    if (type !== '2d') return null;
    if (!contexte) contexte = contexteAvecProxy(canvas);
    return contexte;
  };
  const coinsPixels = () => [
    [0.5, 0.5],
    [largeur - 0.5, 0.5],
    [0.5, hauteur - 0.5],
    [largeur - 0.5, hauteur - 0.5],
  ];
  const noterDirect = () => {
    if (!env.enRendu.has(canvas)) canvas._operationsDirectes += 1;
  };
  canvas._peindre = ([x0, y0, x1, y1], couleur, etat) => {
    noterDirect();
    const source = [couleur[0], couleur[1], couleur[2], couleur[3] * (etat.globalAlpha ?? 1)];
    coinsPixels().forEach(([cx, cy], i) => {
      if (cx < x0 || cx >= x1 || cy < y0 || cy >= y1) return;
      const op = etat.globalCompositeOperation;
      if (op === 'destination-over') canvas._coins[i] = composer(canvas._coins[i], source);
      else if (op === 'copy') canvas._coins[i] = source;
      else canvas._coins[i] = composer(source, canvas._coins[i]);
    });
  };
  canvas._effacer = ([x0, y0, x1, y1]) => {
    noterDirect();
    let couverts = 0;
    coinsPixels().forEach(([cx, cy], i) => {
      if (cx < x0 || cx >= x1 || cy < y0 || cy >= y1) return;
      canvas._coins[i] = TRANSPARENT;
      couverts += 1;
    });
    if (couverts === 4) {
      canvas._textes = [];
      canvas._graphiques = [];
    }
  };
  canvas._ecrire = (t, couleur, mode, x, y) => {
    noterDirect();
    const trace = { texte: t, couleur: normaliserCouleur(couleur), mode, x, y };
    canvas._textes.push(trace);
    env.textesDessines.push({ ...trace, canvas });
  };
  canvas._dessinerImage = (source, args, ctx) => {
    noterDirect();
    if (!source || !source._estDouble) return;
    let [sx, sy, sl, sh] = [0, 0, source.width, source.height];
    let dx;
    let dy;
    let dl;
    let dh;
    if (args.length >= 8) [sx, sy, sl, sh, dx, dy, dl, dh] = args;
    else if (args.length >= 4) [dx, dy, dl, dh] = args;
    else [dx, dy, dl, dh] = [args[0], args[1], source.width, source.height];
    const [x0, y0, x1, y1] = ctx._versPixels(dx, dy, dl, dh);
    coinsPixels().forEach(([cx, cy], i) => {
      if (cx < x0 || cx >= x1 || cy < y0 || cy >= y1) return;
      const u = sx + ((cx - x0) / (x1 - x0)) * sl;
      const v = sy + ((cy - y0) / (y1 - y0)) * sh;
      const coin = (v < source.height / 2 ? 0 : 2) + (u < source.width / 2 ? 0 : 1);
      const couleur = source._coins[coin];
      canvas._coins[i] = composer([couleur[0], couleur[1], couleur[2], couleur[3] * (ctx._etat.globalAlpha ?? 1)], canvas._coins[i]);
    });
    canvas._textes.push(...source._textes);
    canvas._graphiques.push(...source._graphiques);
  };
  canvas._instantane = () => ({
    largeur,
    hauteur,
    coins: canvas._coins.map(([r, g, b, a]) => [Math.round(r), Math.round(g), Math.round(b), Math.round(a * 255)]),
    textes: canvas._textes.map(({ texte: t, couleur, mode }) => ({ texte: t, couleur, mode })),
    graphiques: canvas._graphiques,
  });
  canvas.toBlob = (rappel, type) => {
    env.appelsToBlob.push(canvas);
    const instantane = canvas._instantane();
    const nul = env.toBlobNull;
    queueMicrotask(() => {
      if (nul) rappel(null);
      else rappel(new Blob([JSON.stringify(instantane)], { type: type || 'image/png' }));
    });
  };
  canvas.toDataURL = () => {
    throw new Error('toDataURL : SPEC-0010 demande toBlob');
  };
  return canvas;
}

/** Lien `download` espionné : chaque clic (click() ou dispatchEvent) est enregistré comme un téléchargement. */
function equiperLien(lien, document, env) {
  const envoyer = lien.dispatchEvent.bind(lien);
  lien.dispatchEvent = (evenement) => {
    if (evenement && evenement.type === 'click') {
      const nom = lien.download ?? lien.getAttribute('download');
      const url = lien.href ?? lien.getAttribute('href');
      if (nom !== null && nom !== undefined) {
        const objet = env.urls.find((u) => u.url === url);
        env.telechargements.push({ lien, nom: String(nom), url, blob: objet ? objet.blob : null, dansDocumentAuClic: document.contains(lien) });
      }
    }
    return envoyer(evenement);
  };
  return lien;
}

// Écouteurs « paste » enregistrés sur un nœud du faux DOM (M-31, CA-44).
const ajouterEcouteur = Object.getPrototypeOf(FauxElement.prototype).addEventListener;
if (!ajouterEcouteur._espionPaste) {
  const espion = function (type, ecouteur, options) {
    if (type === 'paste') {
      const document = this.nodeType === 9 ? this : this.ownerDocument;
      if (document && document._envExport) document._envExport.ecouteursPaste.push({ noeud: this, ecouteur });
    }
    return ajouterEcouteur.call(this, type, ecouteur, options);
  };
  espion._espionPaste = true;
  Object.getPrototypeOf(FauxElement.prototype).addEventListener = espion;
}

/**
 * Fenêtre double (`document.defaultView`) et journal des effets :
 * - thème : `getComputedStyle`, `matchMedia` (comme regression_theme.test.js) ;
 * - `Blob`, `URL.createObjectURL` / `revokeObjectURL` (journal `urls`, `revoquees`) ;
 * - `navigator.clipboard.write` (journal `ecritures`), `read` / `readText` qui lèvent (journal `lectures`), `ClipboardItem` ;
 *   `presse` : 'disponible' | 'refus' (write rejette) | 'sans-write' | 'sans-clipboard' | 'sans-item' ;
 * - `reportError` (journal `erreursSignalees`) ; `devicePixelRatio` 1,5.
 */
function creerEnvironnement({ theme = CLAIR, presse = 'disponible' } = {}) {
  const env = {
    theme,
    largeurCss: 400,
    hauteurCss: 300,
    canvas: [],
    urls: [],
    revoquees: [],
    telechargements: [],
    ecritures: [],
    lectures: [],
    erreursSignalees: [],
    ecouteursPaste: [],
    textesDessines: [],
    appelsToBlob: [],
    enRendu: new Set(),
    toBlobNull: false,
    createObjectURLLeve: false,
  };
  class ClipboardItemDouble {
    constructor(donnees) {
      this.donnees = donnees;
      this.types = Object.keys(donnees);
    }
    getType(type) {
      return Promise.resolve(this.donnees[type]);
    }
  }
  const clipboard = {
    write(elements) {
      env.ecritures.push(elements);
      if (presse === 'refus') return Promise.reject(new Error('NotAllowedError : écriture refusée (double)'));
      return Promise.resolve();
    },
    read() {
      env.lectures.push('read');
      throw new Error('lecture du presse-papiers interdite (M-31)');
    },
    readText() {
      env.lectures.push('readText');
      throw new Error('lecture du presse-papiers interdite (M-31)');
    },
  };
  if (presse === 'sans-write') delete clipboard.write;
  const navigator = presse === 'sans-clipboard' ? {} : { clipboard };
  const fenetre = {
    devicePixelRatio: 1.5,
    getComputedStyle() {
      const t = env.theme;
      return { color: t.color, fontFamily: t.fontFamily, getPropertyValue: (nom) => t[nom] || '' };
    },
    matchMedia(requete) {
      return { media: requete, matches: Boolean(env.theme.sombre), addEventListener() {}, removeEventListener() {} };
    },
    Blob,
    URL: {
      createObjectURL(objet) {
        if (env.createObjectURLLeve) throw new Error('createObjectURL : échec simulé');
        const url = `blob:test/${env.urls.length + 1}`;
        env.urls.push({ url, blob: objet });
        return url;
      },
      revokeObjectURL(url) {
        env.revoquees.push(url);
      },
    },
    navigator,
    reportError(erreur) {
      env.erreursSignalees.push(erreur);
    },
    addEventListener(type, ecouteur) {
      if (type === 'paste') env.ecouteursPaste.push({ noeud: fenetre, ecouteur });
    },
    removeEventListener() {},
  };
  if (presse !== 'sans-item') fenetre.ClipboardItem = ClipboardItemDouble;
  env.fenetre = fenetre;
  return env;
}

function equiperDocument(document, env) {
  document._envExport = env;
  document.defaultView = env.fenetre;
  env.fenetre.document = document;
  const creerOrigine = document.createElement.bind(document);
  document.createElement = (balise) => {
    const element = creerOrigine(balise);
    const nom = String(balise).toLowerCase();
    if (nom === 'canvas') equiperCanvas(element, document, env);
    if (nom === 'a') equiperLien(element, document, env);
    return element;
  };
}

// --- Double de Chart.js qui dessine ---------------------------------------------------------------

const CROCHETS = ['beforeRender', 'beforeDraw', 'beforeDatasetsDraw', 'afterDatasetsDraw', 'afterDraw', 'afterRender'];

/** Valeur d'une option scriptable ou indexable, résolue comme Chart.js le ferait pour le premier élément. */
function resoudre(valeur, chart) {
  if (typeof valeur === 'function') return valeur({ chart, index: 0, dataIndex: 0, datasetIndex: 0, tick: { value: 0 }, scale: {} });
  if (Array.isArray(valeur)) return valeur[0];
  return valeur;
}

/**
 * Double de Chart.js (double_chart.js) complété d'un rendu : à la construction et à chaque update(), le graphique
 * dimensionne son canvas comme Chart.js (non responsive : taille des attributs du canvas ; responsive : taille
 * affichée, sinon celle des attributs ; canvas = taille CSS × devicePixelRatio, contexte mis à l'échelle), efface le
 * canvas, appelle les crochets de dessin des extensions (config.plugins et extensions enregistrées), puis consigne sur
 * le canvas la description de ce qu'il dessine : séries et parts visibles, couleurs de texte et de grille effectives.
 */
function creerDoubleChartDessinant(env) {
  const base = creerDoubleChart();
  const Base = base.Chart;
  class Chart extends Base {
    constructor(cible, config) {
      super(cible, config);
      this._dimensionner();
      this._dessiner();
    }
    get ctx() {
      return this.canvas && typeof this.canvas.getContext === 'function' ? this.canvas.getContext('2d') : null;
    }
    update(...args) {
      super.update(...args);
      this._dessiner();
    }
    render() {
      this._dessiner();
    }
    draw() {
      this._dessiner();
    }
    _ratio() {
      const o = this.options || {};
      return o.devicePixelRatio ?? (env.fenetre.devicePixelRatio || 1);
    }
    _dimensionner() {
      const canvas = this.canvas;
      if (!canvas || !canvas._estDouble) return;
      const o = this.options || {};
      let l;
      let h;
      if (o.responsive !== false && canvas.clientWidth > 0) {
        l = canvas.clientWidth;
        h = canvas.clientHeight;
      } else {
        l = canvas.width;
        h = canvas.height;
      }
      this.width = l;
      this.height = h;
      const ratio = this._ratio();
      canvas.width = Math.floor(l * ratio);
      canvas.height = Math.floor(h * ratio);
    }
    _extensions() {
      const enLigne = (this.config && this.config.plugins) || [];
      return [...base.enregistres, ...enLigne].filter((p) => p && typeof p === 'object');
    }
    _description() {
      const o = this.options || {};
      const defauts = Base.defaults;
      const texteGlobal = o.color ?? defauts.color;
      const bordureGlobale = o.borderColor ?? defauts.borderColor;
      const textes = [];
      const grilles = [];
      const echelles = Object.entries(o.scales || {});
      const camembert = this.type === 'pie' || this.type === 'doughnut';
      if (!camembert && echelles.length === 0) {
        textes.push(texteGlobal, texteGlobal);
        grilles.push(bordureGlobale, bordureGlobale);
      }
      for (const [, echelle] of echelles) {
        if (!echelle || echelle.display === false) continue;
        const ticks = echelle.ticks || {};
        if (ticks.display !== false) textes.push(resoudre(ticks.color, this) ?? texteGlobal);
        const grille = echelle.grid || {};
        if (grille.display !== false) grilles.push(resoudre(grille.color, this) ?? bordureGlobale);
        if (echelle.title && echelle.title.display) textes.push(resoudre(echelle.title.color, this) ?? texteGlobal);
      }
      const legende = (o.plugins && o.plugins.legend) || {};
      if (legende.display !== false) {
        const etiquettes = legende.labels || {};
        if (typeof etiquettes.generateLabels === 'function') {
          for (const entree of etiquettes.generateLabels(this) || []) textes.push(entree.fontColor ?? resoudre(etiquettes.color, this) ?? texteGlobal);
        } else {
          textes.push(resoudre(etiquettes.color, this) ?? texteGlobal);
        }
      }
      const jeux = (this.data && this.data.datasets) || [];
      const series = jeux.filter((d, i) => d && !d.hidden && this.isDatasetVisible(i)).map((d) => d.label ?? null);
      const libelles = (this.data && this.data.labels) || [];
      const parts = camembert ? libelles.filter((_, i) => this.getDataVisibility(i)) : null;
      return {
        type: this.type,
        series,
        parts,
        libelles: [...libelles],
        couleurs: { textes: textes.map(normaliserCouleur), grilles: grilles.map(normaliserCouleur) },
      };
    }
    _dessiner() {
      const canvas = this.canvas;
      if (!canvas || !canvas._estDouble || this.detruit) return;
      const ctx = canvas.getContext('2d');
      env.enRendu.add(canvas);
      try {
        const ratio = this._ratio();
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        ctx.clearRect(0, 0, this.width, this.height);
        const extensions = this._extensions();
        const options = (this.options && this.options.plugins) || {};
        const appeler = (crochet) => {
          for (const p of extensions) if (typeof p[crochet] === 'function') p[crochet](this, { cancelable: true }, options[p.id] || {});
        };
        appeler('beforeRender');
        appeler('beforeDraw');
        appeler('beforeDatasetsDraw');
        canvas._graphiques.push(this._description());
        appeler('afterDatasetsDraw');
        appeler('afterDraw');
        appeler('afterRender');
      } finally {
        env.enRendu.delete(canvas);
      }
    }
  }
  return { ...base, Chart };
}

// --- Lecture d'une archive zip STORE et d'un classeur ----------------------------------------------

let TABLE_CRC = null;
function crc32(octets) {
  if (!TABLE_CRC) {
    TABLE_CRC = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      TABLE_CRC[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (const o of octets) crc = TABLE_CRC[(crc ^ o) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

const UTF8 = new TextDecoder('utf-8', { fatal: true });

/** Entrées d'une archive zip, lues par le répertoire central puis par l'en-tête local de chacune. */
function lireZip(octets) {
  const dv = new DataView(octets.buffer, octets.byteOffset, octets.byteLength);
  let fin = -1;
  for (let i = octets.length - 22; i >= Math.max(0, octets.length - 22 - 65535); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) {
      fin = i;
      break;
    }
  }
  if (fin < 0) throw new Error('archive zip : fin du répertoire central introuvable');
  const nombre = dv.getUint16(fin + 10, true);
  let p = dv.getUint32(fin + 16, true);
  const entrees = [];
  for (let k = 0; k < nombre; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('archive zip : entrée du répertoire central invalide');
    const drapeaux = dv.getUint16(p + 8, true);
    const methode = dv.getUint16(p + 10, true);
    const crc = dv.getUint32(p + 16, true) >>> 0;
    const tailleCompressee = dv.getUint32(p + 20, true);
    const tailleDecompressee = dv.getUint32(p + 24, true);
    const lnNom = dv.getUint16(p + 28, true);
    const lnExtra = dv.getUint16(p + 30, true);
    const lnCommentaire = dv.getUint16(p + 32, true);
    const decalage = dv.getUint32(p + 42, true);
    const nom = UTF8.decode(octets.subarray(p + 46, p + 46 + lnNom));
    p += 46 + lnNom + lnExtra + lnCommentaire;
    if (dv.getUint32(decalage, true) !== 0x04034b50) throw new Error(`archive zip : en-tête local invalide pour ${nom}`);
    const drapeauxLocaux = dv.getUint16(decalage + 6, true);
    const methodeLocale = dv.getUint16(decalage + 8, true);
    const crcLocal = dv.getUint32(decalage + 14, true) >>> 0;
    const lnNomLocal = dv.getUint16(decalage + 26, true);
    const lnExtraLocal = dv.getUint16(decalage + 28, true);
    const nomLocal = UTF8.decode(octets.subarray(decalage + 30, decalage + 30 + lnNomLocal));
    const debut = decalage + 30 + lnNomLocal + lnExtraLocal;
    const donnees = octets.subarray(debut, debut + tailleCompressee);
    let crcDescripteur = null;
    if (drapeauxLocaux & 0x8) {
      const q = debut + tailleCompressee;
      crcDescripteur = (dv.getUint32(q, true) === 0x08074b50 ? dv.getUint32(q + 4, true) : dv.getUint32(q, true)) >>> 0;
    }
    entrees.push({
      nom,
      nomLocal,
      drapeaux,
      drapeauxLocaux,
      methode,
      methodeLocale,
      crc,
      crcLocal,
      crcDescripteur,
      tailleCompressee,
      tailleDecompressee,
      donnees,
      crcCalcule: crc32(donnees),
    });
  }
  return entrees;
}

function desechapper(t) {
  return t
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function indexColonne(lettres) {
  let n = 0;
  for (const l of lettres) n = n * 26 + (l.charCodeAt(0) - 64);
  return n - 1;
}

/**
 * Lignes d'une feuille SpreadsheetML : tableau de lignes (rang 0 = ligne 1), chaque ligne un tableau de cellules
 * { type: 'texte' | 'nombre' | 'vide' | 'autre', valeur, t, formule } placées selon leur référence (A1…).
 */
function lireFeuille(xml) {
  const lignes = [];
  let rangImplicite = 0;
  for (const m of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const r = /\br="(\d+)"/.exec(m[1]);
    const numero = r ? Number(r[1]) : rangImplicite + 1;
    rangImplicite = numero;
    const cellules = [];
    let colonne = 0;
    for (const c of (m[2] || '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = /\br="([A-Z]+)(\d+)"/.exec(c[1]);
      const index = ref ? indexColonne(ref[1]) : colonne;
      colonne = index + 1;
      const t = (/\bt="([^"]*)"/.exec(c[1]) || [])[1] ?? null;
      const contenu = c[2] || '';
      let cellule;
      if (t === 'inlineStr') {
        const morceaux = [...contenu.matchAll(/<t\b[^>]*?(?:\/>|>([\s\S]*?)<\/t>)/g)].map((x) => desechapper(x[1] || ''));
        cellule = { type: 'texte', valeur: morceaux.join(''), t };
      } else if (/<v>/.test(contenu)) {
        const v = /<v>([\s\S]*?)<\/v>/.exec(contenu)[1];
        cellule = t === null || t === 'n' ? { type: 'nombre', valeur: Number(v), t: 'n' } : { type: 'autre', valeur: desechapper(v), t };
      } else {
        cellule = { type: 'vide', valeur: null, t };
      }
      cellule.formule = /<f\b/.test(contenu);
      cellules[index] = cellule;
    }
    lignes[numero - 1] = cellules;
  }
  for (let i = 0; i < lignes.length; i++) if (!lignes[i]) lignes[i] = [];
  return lignes.map((l) => Array.from(l, (c) => c || { type: 'vide', valeur: null, t: null, formule: false }));
}

/** Classeur lu depuis les octets du fichier : entrées zip, textes des parties, nom de la feuille, lignes. */
function lireClasseur(octets) {
  const entrees = lireZip(octets);
  const parties = {};
  for (const e of entrees) parties[e.nom] = UTF8.decode(e.donnees);
  const feuilleXml = parties['xl/worksheets/sheet1.xml'];
  assert.ok(feuilleXml !== undefined, 'partie xl/worksheets/sheet1.xml absente');
  const classeur = parties['xl/workbook.xml'] || '';
  const nomFeuille = ((/<sheet\b[^>]*\bname="([^"]*)"/.exec(classeur) || [])[1] ?? null);
  const lignes = lireFeuille(feuilleXml);
  return {
    entrees,
    parties,
    xmlFeuille: feuilleXml,
    nomFeuille: nomFeuille === null ? null : desechapper(nomFeuille),
    lignes,
    /** Valeurs de chaque ligne : texte, nombre ou null (cellule vide ou absente, texte vide). */
    valeurs: lignes.map((l) => l.map((c) => (c.type === 'vide' || (c.type === 'texte' && c.valeur === '') ? null : c.valeur))),
  };
}

// --- Montage d'une page ---------------------------------------------------------------------------

/** Horloge injectée de la page, complétée de `Date` : la date du jour vaut `[annee, mois, jour, heure, minute]` (heure locale). */
function horlogeAuJour([annee, mois, jour, heure = 0, minute = 30]) {
  const horloge = creerHorloge();
  const instant = new Date(annee, mois - 1, jour, heure, minute).getTime();
  class DateFixe extends Date {
    constructor(...args) {
      if (args.length === 0) super(instant);
      else super(...args);
    }
    static now() {
      return instant;
    }
  }
  horloge.Date = DateFixe;
  return horloge;
}

const JOUR_EXPORT = [2026, 11, 19, 0, 30];

/**
 * Monte une page synthétique dans le faux DOM, avec la fenêtre double, les canvas doubles et le double de Chart.js
 * qui dessine ; rend { document, graphiques, horloge, env }.
 */
function monterPage({ table, version = 'nominatif', effectifs = [], indicateurs = {}, postes_obc = [], meta = META, theme = CLAIR, presse = 'disponible', jour = JOUR_EXPORT, moteurInjecte = null } = {}) {
  const document = new FauxDocument();
  const env = creerEnvironnement({ theme, presse });
  equiperDocument(document, env);
  const entete = construireElement(document, 'header', {}, construireElement(document, 'p', { id: 'sous-titre' }, 'Chargement des données…'));
  document.body.append(entete, construireElement(document, 'main', { id: 'application' }), construireElement(document, 'footer', { id: 'pied' }));
  const script = construireElement(document, 'script', { type: 'application/json', id: 'donnees' });
  script.textContent = bloc(table, { version, effectifs, indicateurs, postes_obc, meta });
  document.body.append(script);
  const graphiques = creerDoubleChartDessinant(env);
  const horloge = horlogeAuJour(jour);
  affichage().demarrer(document, { moteur: moteurInjecte || moteur(), Chart: graphiques.Chart, ChartDataLabels: graphiques.ChartDataLabels, horloge });
  return { document, graphiques, horloge, env };
}

/** Laisse s'exécuter les promesses et rappels en attente (toBlob, presse-papiers) ; aucun temps d'horloge ne passe. */
async function attendre() {
  for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
}

// --- Navigation et points d'accroche ------------------------------------------------------------

function norm(t) {
  return String(t ?? '')
    .replace(/[\s  ]+/g, ' ')
    .replace(/’/g, "'")
    .trim();
}

function allerA(document, nom) {
  const entree = visibles(document, `nav [data-vue="${nom}"]`)[0];
  assert.ok(entree, `entrée de navigation ${nom} absente`);
  cliquer(entree);
  return vue(document, nom);
}

function vue(document, nom) {
  const contenus = visibles(document, `[data-vue-contenu="${nom}"]`);
  assert.equal(contenus.length, 1, `vue ${nom} affichée`);
  return contenus[0];
}

/** Élément exportable visible `[data-exportable="<id>"]` (une carte de graphique, un tableau « Détail… », un panneau). */
function exportable(racine, id) {
  const elements = visibles(racine, `[data-exportable="${id}"]`);
  assert.equal(elements.length, 1, `élément exportable ${id} affiché une fois`);
  return elements[0];
}

/** Bouton d'export visible de type `telecharger` | `copier` | `excel`, dans l'en-tête de l'élément exportable. */
function boutonExport(element, type) {
  const boutons = visibles(element, `[data-entete-export] button[data-export="${type}"]`);
  assert.equal(boutons.length, 1, `bouton d'export ${type} dans l'en-tête de ${element.getAttribute('data-exportable')}`);
  return boutons[0];
}

/** Nom accessible d'un bouton : aria-label, sinon son texte. */
function nomAccessible(bouton) {
  const etiquette = bouton.getAttribute('aria-label');
  return norm(etiquette !== null && etiquette !== '' ? etiquette : texte(bouton));
}

/** Tous les boutons visibles de la racine dont le nom accessible est l'un des noms d'export. */
function boutonsNommes(racine, noms = ['Télécharger', 'Copier', 'Exporter en Excel']) {
  return visibles(racine, 'button').filter((b) => noms.includes(nomAccessible(b)));
}

/** Clique un bouton d'export, laisse finir les promesses ; rend les téléchargements produits par ce clic. */
async function cliquerExport(page, bouton) {
  const avant = page.env.telechargements.length;
  let erreurSynchrone = null;
  try {
    bouton.click();
  } catch (erreur) {
    erreurSynchrone = erreur;
  }
  await attendre();
  return { nouveaux: page.env.telechargements.slice(avant), erreurSynchrone };
}

/** Exporte en Excel l'élément exportable `id` de la racine et rend { telechargement, classeur }. */
async function exporterExcel(page, racine, id) {
  const { nouveaux, erreurSynchrone } = await cliquerExport(page, boutonExport(exportable(racine, id), 'excel'));
  if (erreurSynchrone) throw erreurSynchrone;
  assert.equal(nouveaux.length, 1, `un téléchargement après « Exporter en Excel » sur ${id}`);
  const telechargement = nouveaux[0];
  assert.ok(telechargement.blob, 'le lien de téléchargement pointe vers une URL d’objet créée par la page');
  const octets = new Uint8Array(await telechargement.blob.arrayBuffer());
  return { telechargement, classeur: lireClasseur(octets), octets };
}

/** Télécharge l'image de la carte `id` et rend { telechargement, png } (png : contenu du double). */
async function exporterImage(page, racine, id) {
  const { nouveaux, erreurSynchrone } = await cliquerExport(page, boutonExport(exportable(racine, id), 'telecharger'));
  if (erreurSynchrone) throw erreurSynchrone;
  assert.equal(nouveaux.length, 1, `un téléchargement après « Télécharger » sur ${id}`);
  const telechargement = nouveaux[0];
  assert.ok(telechargement.blob, 'le lien de téléchargement pointe vers une URL d’objet créée par la page');
  return { telechargement, png: JSON.parse(await telechargement.blob.text()), blob: telechargement.blob };
}

/** Rang de la ligne des en-têtes de colonnes : 3e ligne en page nominative, 2e en page publique (CA-33). */
function rangEntetes(version) {
  return version === 'nominatif' ? 2 : 1;
}

/** En-têtes de colonnes et lignes de données d'un classeur exporté. */
function tableExportee(classeur, version) {
  const r = rangEntetes(version);
  return { entetes: classeur.valeurs[r] || [], lignes: classeur.valeurs.slice(r + 1) };
}

/** Texte d'une cellule d'écran : sans chevron, flèche de tri ni flèche de navigation. */
function texteEcran(element) {
  return norm(texte(element).replace(/[▸▾▴▲▼△▽↑↓↕⇅⬍⏶⏷→]/g, ''));
}

/** Libellé d'une ligne de tableau à l'écran : `.libelle` s'il existe, sinon sa première cellule. */
function libelleLigne(tr) {
  const libelle = tr.querySelector('.libelle');
  if (libelle) return texteEcran(libelle);
  const cellule = tr.querySelector('td, th');
  return cellule ? texteEcran(cellule) : texteEcran(tr);
}

/** Normalisation des noms de fichier (SPEC-0010 section 5), écrite d'après la spec pour calculer les noms attendus. */
function normaliserNom(t) {
  return String(t)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Représentation stable des seuls éléments visibles (comme serialiser, en omettant les éléments masqués). */
function serialiserVisible(noeud) {
  if (noeud.nodeType === 3) return JSON.stringify(noeud.data);
  if (noeud.nodeType !== 1) return '';
  if (!estVisible(noeud)) return '';
  const attributs = noeud
    .getAttributeNames()
    .sort()
    .map((a) => [a, noeud.getAttribute(a)]);
  const styles = Object.entries(noeud.style).sort(([a], [b]) => (a < b ? -1 : 1));
  const valeur = noeud.tagName === 'SELECT' || noeud.tagName === 'INPUT' ? `=${noeud.value}` : '';
  const enfants = noeud.childNodes.map(serialiserVisible).join('');
  return `<${noeud.tagName}${valeur} ${JSON.stringify(attributs)} ${JSON.stringify(styles)}>${enfants}</${noeud.tagName}>`;
}

/** Empreinte d'un graphique affiché : type, données, options (fonctions par identité), séries et parts masquées. */
function empreinteGraphique(instance) {
  const fonctions = new Map();
  const vus = new WeakSet();
  const json = JSON.stringify({ type: instance.type, data: instance.data, options: instance.options }, (cle, valeur) => {
    if (typeof valeur === 'function') {
      if (!fonctions.has(valeur)) fonctions.set(valeur, fonctions.size);
      return `[fonction ${fonctions.get(valeur)}]`;
    }
    if (valeur && typeof valeur === 'object') {
      if (vus.has(valeur)) return '[déjà vu]';
      vus.add(valeur);
    }
    return valeur;
  });
  const masques = (instance.data.datasets || []).map((_, i) => instance.isDatasetVisible(i));
  const parts = (instance.data.labels || []).map((_, i) => instance.getDataVisibility(i));
  return { json, masques, parts, detruit: instance.detruit };
}

/**
 * Éléments visibles qui correspondent au sélecteur et dont `data-cle` vaut `cle` (le faux DOM n'accepte pas d'espace
 * dans une valeur d'attribut de sélecteur).
 */
function parCle(racine, selecteur, cle) {
  return visibles(racine, selecteur).filter((e) => e.getAttribute('data-cle') === cle);
}

/** Choisit une option d'un filtre liste de la vue. */
function filtrer(racine, nom, valeur) {
  const listes = visibles(racine, `select[data-filtre="${nom}"]`);
  assert.equal(listes.length, 1, `filtre ${nom}`);
  choisir(listes[0], valeur);
}

module.exports = {
  MENTION_NOMINATIF,
  MESSAGE_COPIE_OK,
  MESSAGE_COPIE_IMPOSSIBLE,
  MESSAGE_ECHEC,
  MESSAGE_ILLISIBLE,
  DUREE_MESSAGE_MS,
  SOMBRE,
  CLAIR,
  JOUR_EXPORT,
  FauxEvenement,
  versRvba,
  normaliserCouleur,
  couleursThemeClair,
  creerEnvironnement,
  equiperDocument,
  creerDoubleChartDessinant,
  crc32,
  lireZip,
  lireFeuille,
  lireClasseur,
  horlogeAuJour,
  monterPage,
  attendre,
  norm,
  allerA,
  vue,
  exportable,
  boutonExport,
  nomAccessible,
  boutonsNommes,
  cliquerExport,
  exporterExcel,
  exporterImage,
  rangEntetes,
  tableExportee,
  texteEcran,
  libelleLigne,
  normaliserNom,
  serialiserVisible,
  empreinteGraphique,
  parCle,
  filtrer,
};
