'use strict';
// Faux DOM minimal écrit à la main (ADR-0005), sans dépendance : il n'implémente que ce que la couche
// d'affichage a besoin d'utiliser (création de nœuds, attributs, textContent, arbre, événements,
// sélecteurs simples, scrollIntoView enregistré).
//
// M-16 (SPEC-0003 section 6, ADR-0005) : innerHTML, outerHTML, insertAdjacentHTML, document.write et
// document.writeln lèvent une erreur. Un code d'affichage qui les appelle fait échouer le test.
//
// Sélecteurs reconnus : liste (« a, b »), descendant (« a b »), enfant (« a > b ») ; composés de
// balise, #id, .classe, [attr], [attr="valeur"] ou [attr='valeur'], et « * ».

class InterditM16 extends Error {}

function interdit(nom) {
  throw new InterditM16(`${nom} est interdit (M-16) : créer des nœuds et poser du texte (textContent).`);
}

class FauxEvenement {
  constructor(type, options = {}) {
    this.type = type;
    this.bubbles = options.bubbles !== false;
    this.target = null;
    this.currentTarget = null;
    this.defaultPrevented = false;
    this._arret = false;
    Object.assign(this, options.details || {});
  }
  preventDefault() {
    this.defaultPrevented = true;
  }
  stopPropagation() {
    this._arret = true;
  }
  stopImmediatePropagation() {
    this._arret = true;
  }
}

class FauxNoeud {
  constructor(document, nodeType) {
    this.ownerDocument = document;
    this.nodeType = nodeType;
    this.parentNode = null;
    this.childNodes = [];
    this._ecouteurs = new Map();
  }
  get parentElement() {
    return this.parentNode && this.parentNode.nodeType === 1 ? this.parentNode : null;
  }
  get firstChild() {
    return this.childNodes[0] || null;
  }
  get lastChild() {
    return this.childNodes[this.childNodes.length - 1] || null;
  }
  get nextSibling() {
    if (!this.parentNode) return null;
    const freres = this.parentNode.childNodes;
    return freres[freres.indexOf(this) + 1] || null;
  }
  get previousSibling() {
    if (!this.parentNode) return null;
    const freres = this.parentNode.childNodes;
    return freres[freres.indexOf(this) - 1] || null;
  }
  get textContent() {
    return this.childNodes.map((n) => n.textContent).join('');
  }
  set textContent(valeur) {
    for (const n of this.childNodes) n.parentNode = null;
    this.childNodes = [];
    const texte = valeur === null || valeur === undefined ? '' : String(valeur);
    if (texte !== '') this.appendChild(this.ownerDocument.createTextNode(texte));
  }
  _detacher(noeud) {
    if (noeud.nodeType === 11) return [...noeud.childNodes];
    if (noeud.parentNode) noeud.parentNode.removeChild(noeud);
    return [noeud];
  }
  appendChild(noeud) {
    for (const n of this._detacher(noeud)) {
      if (noeud.nodeType === 11) noeud.childNodes = [];
      n.parentNode = this;
      this.childNodes.push(n);
    }
    return noeud;
  }
  insertBefore(noeud, reference) {
    if (reference === null || reference === undefined) return this.appendChild(noeud);
    const enfants = this._detacher(noeud);
    if (noeud.nodeType === 11) noeud.childNodes = [];
    const position = this.childNodes.indexOf(reference);
    if (position < 0) throw new Error('insertBefore : la référence n’est pas un enfant');
    for (const n of enfants) n.parentNode = this;
    this.childNodes.splice(position, 0, ...enfants);
    return noeud;
  }
  removeChild(noeud) {
    const position = this.childNodes.indexOf(noeud);
    if (position < 0) throw new Error('removeChild : le nœud n’est pas un enfant');
    this.childNodes.splice(position, 1);
    noeud.parentNode = null;
    return noeud;
  }
  replaceChild(nouveau, ancien) {
    this.insertBefore(nouveau, ancien);
    return this.removeChild(ancien);
  }
  _convertir(n) {
    return typeof n === 'string' ? this.ownerDocument.createTextNode(n) : n;
  }
  append(...noeuds) {
    for (const n of noeuds) this.appendChild(this._convertir(n));
  }
  prepend(...noeuds) {
    const premier = this.firstChild;
    for (const n of noeuds) this.insertBefore(this._convertir(n), premier);
  }
  replaceChildren(...noeuds) {
    for (const n of this.childNodes) n.parentNode = null;
    this.childNodes = [];
    this.append(...noeuds);
  }
  remove() {
    if (this.parentNode) this.parentNode.removeChild(this);
  }
  replaceWith(...noeuds) {
    const parent = this.parentNode;
    if (!parent) return;
    for (const n of noeuds) parent.insertBefore(this._convertir(n), this);
    parent.removeChild(this);
  }
  before(...noeuds) {
    const parent = this.parentNode;
    if (parent) for (const n of noeuds) parent.insertBefore(this._convertir(n), this);
  }
  after(...noeuds) {
    const parent = this.parentNode;
    if (!parent) return;
    const suivant = this.nextSibling;
    for (const n of noeuds) parent.insertBefore(this._convertir(n), suivant);
  }
  contains(noeud) {
    for (let n = noeud; n; n = n.parentNode) if (n === this) return true;
    return false;
  }
  hasChildNodes() {
    return this.childNodes.length > 0;
  }
  addEventListener(type, ecouteur) {
    if (typeof ecouteur !== 'function' && !(ecouteur && typeof ecouteur.handleEvent === 'function')) return;
    if (!this._ecouteurs.has(type)) this._ecouteurs.set(type, []);
    this._ecouteurs.get(type).push(ecouteur);
  }
  removeEventListener(type, ecouteur) {
    const liste = this._ecouteurs.get(type);
    if (liste) this._ecouteurs.set(type, liste.filter((e) => e !== ecouteur));
  }
  dispatchEvent(evenement) {
    evenement.target = evenement.target || this;
    const chemin = [];
    for (let n = this; n; n = n.parentNode) chemin.push(n);
    for (const n of evenement.bubbles ? chemin : [this]) {
      evenement.currentTarget = n;
      for (const e of [...(n._ecouteurs.get(evenement.type) || [])]) {
        if (typeof e === 'function') e.call(n, evenement);
        else e.handleEvent(evenement);
      }
      const propriete = n['on' + evenement.type];
      if (typeof propriete === 'function') propriete.call(n, evenement);
      if (evenement._arret) break;
    }
    return !evenement.defaultPrevented;
  }
}

class FauxTexte extends FauxNoeud {
  constructor(document, texte) {
    super(document, 3);
    this.data = String(texte);
    this.nodeName = '#text';
  }
  get textContent() {
    return this.data;
  }
  set textContent(valeur) {
    this.data = String(valeur);
  }
  get nodeValue() {
    return this.data;
  }
  set nodeValue(valeur) {
    this.data = String(valeur);
  }
}

class FauxFragment extends FauxNoeud {
  constructor(document) {
    super(document, 11);
    this.nodeName = '#document-fragment';
  }
  get children() {
    return this.childNodes.filter((n) => n.nodeType === 1);
  }
  querySelector(selecteur) {
    return this.querySelectorAll(selecteur)[0] || null;
  }
  querySelectorAll(selecteur) {
    return chercher(this, selecteur);
  }
}

// Propriétés reflétées par un attribut : nom de propriété → [attribut, booléen].
const REFLETS = {
  id: ['id', false],
  className: ['class', false],
  title: ['title', false],
  type: ['type', false],
  name: ['name', false],
  role: ['role', false],
  scope: ['scope', false],
  htmlFor: ['for', false],
  lang: ['lang', false],
  colSpan: ['colspan', false],
  rowSpan: ['rowspan', false],
  tabIndex: ['tabindex', false],
  hidden: ['hidden', true],
  disabled: ['disabled', true],
  checked: ['checked', true],
};

class FauxStyle {
  setProperty(nom, valeur) {
    this[nom] = String(valeur);
  }
  removeProperty(nom) {
    delete this[nom];
  }
  getPropertyValue(nom) {
    return this[nom] === undefined ? '' : this[nom];
  }
}

class FauxElement extends FauxNoeud {
  constructor(document, balise) {
    super(document, 1);
    this.tagName = String(balise).toUpperCase();
    this.nodeName = this.tagName;
    this._attributs = new Map();
    this.style = new FauxStyle();
    this.appelsScrollIntoView = [];
    this._valeur = null;
    this._selectionne = null;
    const element = this;
    this.dataset = new Proxy(
      {},
      {
        get(_, cle) {
          return typeof cle === 'string' ? element.getAttribute('data-' + versTiret(cle)) ?? undefined : undefined;
        },
        set(_, cle, valeur) {
          element.setAttribute('data-' + versTiret(cle), valeur);
          return true;
        },
        deleteProperty(_, cle) {
          element.removeAttribute('data-' + versTiret(cle));
          return true;
        },
        has(_, cle) {
          return element.hasAttribute('data-' + versTiret(cle));
        },
        ownKeys() {
          return [...element._attributs.keys()].filter((a) => a.startsWith('data-')).map((a) => versChameau(a.slice(5)));
        },
        getOwnPropertyDescriptor(_, cle) {
          const valeur = element.getAttribute('data-' + versTiret(cle));
          return valeur === null ? undefined : { value: valeur, enumerable: true, configurable: true };
        },
      },
    );
    const classes = () => (this.getAttribute('class') || '').split(/\s+/).filter(Boolean);
    const poser = (liste) => this.setAttribute('class', [...new Set(liste)].join(' '));
    this.classList = {
      add: (...c) => poser([...classes(), ...c]),
      remove: (...c) => poser(classes().filter((x) => !c.includes(x))),
      contains: (c) => classes().includes(c),
      toggle: (c, force) => {
        const present = classes().includes(c);
        const garder = force === undefined ? !present : Boolean(force);
        if (garder) poser([...classes(), c]);
        else poser(classes().filter((x) => x !== c));
        return garder;
      },
      get length() {
        return classes().length;
      },
      [Symbol.iterator]: () => classes()[Symbol.iterator](),
    };
  }

  // --- M-16 : équivalents de innerHTML, interdits -------------------------------------------------
  get innerHTML() {
    return interdit('innerHTML');
  }
  set innerHTML(_) {
    interdit('innerHTML');
  }
  get outerHTML() {
    return interdit('outerHTML');
  }
  set outerHTML(_) {
    interdit('outerHTML');
  }
  insertAdjacentHTML() {
    interdit('insertAdjacentHTML');
  }

  // --- Attributs ---------------------------------------------------------------------------------
  setAttribute(nom, valeur) {
    this._attributs.set(String(nom).toLowerCase(), String(valeur));
  }
  getAttribute(nom) {
    const valeur = this._attributs.get(String(nom).toLowerCase());
    return valeur === undefined ? null : valeur;
  }
  hasAttribute(nom) {
    return this._attributs.has(String(nom).toLowerCase());
  }
  removeAttribute(nom) {
    this._attributs.delete(String(nom).toLowerCase());
  }
  toggleAttribute(nom, force) {
    const garder = force === undefined ? !this.hasAttribute(nom) : Boolean(force);
    if (garder) this.setAttribute(nom, '');
    else this.removeAttribute(nom);
    return garder;
  }
  getAttributeNames() {
    return [...this._attributs.keys()];
  }

  // --- Arbre -------------------------------------------------------------------------------------
  get children() {
    return this.childNodes.filter((n) => n.nodeType === 1);
  }
  get firstElementChild() {
    return this.children[0] || null;
  }
  get lastElementChild() {
    const enfants = this.children;
    return enfants[enfants.length - 1] || null;
  }
  get childElementCount() {
    return this.children.length;
  }
  get nextElementSibling() {
    for (let n = this.nextSibling; n; n = n.nextSibling) if (n.nodeType === 1) return n;
    return null;
  }
  get previousElementSibling() {
    for (let n = this.previousSibling; n; n = n.previousSibling) if (n.nodeType === 1) return n;
    return null;
  }
  matches(selecteur) {
    return analyser(selecteur).some((chaine) => correspondChaine(this, chaine));
  }
  closest(selecteur) {
    for (let n = this; n && n.nodeType === 1; n = n.parentNode) if (n.matches(selecteur)) return n;
    return null;
  }
  querySelector(selecteur) {
    return this.querySelectorAll(selecteur)[0] || null;
  }
  querySelectorAll(selecteur) {
    return chercher(this, selecteur);
  }
  getElementsByTagName(balise) {
    return chercher(this, balise);
  }
  getElementsByClassName(classe) {
    return chercher(this, '.' + classe);
  }

  // --- Comportements -----------------------------------------------------------------------------
  click() {
    if (this.disabled) return;
    this.dispatchEvent(new FauxEvenement('click'));
  }
  focus() {}
  blur() {}
  scrollIntoView(options) {
    this.appelsScrollIntoView.push(options === undefined ? null : options);
  }
  getContext() {
    if (this.tagName !== 'CANVAS') return null;
    return { canvas: this };
  }

  // --- Contrôles de formulaire (select, option, input, button) ------------------------------------
  get options() {
    return chercher(this, 'option');
  }
  get selectedIndex() {
    const options = this.options;
    const choisie = options.findIndex((o) => o.selected);
    return choisie >= 0 ? choisie : options.length ? 0 : -1;
  }
  set selectedIndex(rang) {
    this.options.forEach((o, i) => (o._selectionne = i === rang));
  }
  get selected() {
    if (this._selectionne !== null) return this._selectionne;
    return this.hasAttribute('selected');
  }
  set selected(valeur) {
    if (valeur && this.parentNode) {
      const select = this.closest('select');
      if (select) for (const o of select.options) o._selectionne = false;
    }
    this._selectionne = Boolean(valeur);
  }
  get value() {
    if (this.tagName === 'SELECT') {
      const option = this.options[this.selectedIndex];
      return option ? option.value : '';
    }
    if (this.tagName === 'OPTION') {
      const valeur = this.getAttribute('value');
      return valeur === null ? this.textContent : valeur;
    }
    if (this._valeur !== null) return this._valeur;
    return this.getAttribute('value') ?? '';
  }
  set value(valeur) {
    const texte = valeur === null || valeur === undefined ? '' : String(valeur);
    if (this.tagName === 'SELECT') {
      for (const o of this.options) o._selectionne = o.value === texte;
    } else if (this.tagName === 'OPTION') {
      this.setAttribute('value', texte);
    } else {
      this._valeur = texte;
    }
  }
}

for (const [propriete, [attribut, booleen]] of Object.entries(REFLETS)) {
  Object.defineProperty(FauxElement.prototype, propriete, {
    get() {
      if (booleen) return this.hasAttribute(attribut);
      const valeur = this.getAttribute(attribut);
      if (propriete === 'colSpan' || propriete === 'rowSpan') return valeur === null ? 1 : Number(valeur);
      if (propriete === 'tabIndex') return valeur === null ? -1 : Number(valeur);
      return valeur === null ? '' : valeur;
    },
    set(valeur) {
      if (booleen) {
        if (valeur) this.setAttribute(attribut, '');
        else this.removeAttribute(attribut);
      } else {
        this.setAttribute(attribut, valeur);
      }
    },
  });
}

function versTiret(cle) {
  return String(cle).replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());
}

function versChameau(nom) {
  return nom.replace(/-([a-z])/g, (_, l) => l.toUpperCase());
}

// --- Sélecteurs ----------------------------------------------------------------------------------

function analyserCompose(texte) {
  const compose = { balise: null, id: null, classes: [], attributs: [] };
  const motif = /^(\*|[a-zA-Z][\w-]*)|#([\w-]+)|\.([\w-]+)|\[\s*([\w-]+)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\]\s]+))\s*)?\]/g;
  let fin = 0;
  let m;
  while ((m = motif.exec(texte)) !== null) {
    if (m.index !== fin) throw new Error(`faux DOM : sélecteur non pris en charge « ${texte} »`);
    fin = motif.lastIndex;
    if (m[1] && m[1] !== '*') compose.balise = m[1].toUpperCase();
    else if (m[2]) compose.id = m[2];
    else if (m[3]) compose.classes.push(m[3]);
    else if (m[4]) compose.attributs.push([m[4].toLowerCase(), m[5] ?? m[6] ?? m[7] ?? null]);
  }
  if (fin !== texte.length) throw new Error(`faux DOM : sélecteur non pris en charge « ${texte} »`);
  return compose;
}

function analyser(selecteur) {
  return String(selecteur)
    .split(',')
    .map((partie) => {
      const jetons = partie.trim().replace(/\s*>\s*/g, ' > ').split(/\s+/).filter(Boolean);
      const chaine = [];
      let lien = ' ';
      for (const jeton of jetons) {
        if (jeton === '>') {
          lien = '>';
          continue;
        }
        chaine.push({ lien, compose: analyserCompose(jeton) });
        lien = ' ';
      }
      return chaine;
    });
}

function correspondCompose(element, c) {
  if (element.nodeType !== 1) return false;
  if (c.balise && element.tagName !== c.balise) return false;
  if (c.id && element.getAttribute('id') !== c.id) return false;
  for (const classe of c.classes) if (!element.classList.contains(classe)) return false;
  for (const [nom, valeur] of c.attributs) {
    if (!element.hasAttribute(nom)) return false;
    if (valeur !== null && element.getAttribute(nom) !== valeur) return false;
  }
  return true;
}

function correspondChaine(element, chaine, rang = chaine.length - 1) {
  if (!correspondCompose(element, chaine[rang].compose)) return false;
  if (rang === 0) return true;
  const lien = chaine[rang].lien;
  for (let parent = element.parentNode; parent && parent.nodeType === 1; parent = parent.parentNode) {
    if (correspondChaine(parent, chaine, rang - 1)) return true;
    if (lien === '>') return false;
  }
  return false;
}

function descendants(racine) {
  const liste = [];
  const parcourir = (n) => {
    for (const e of n.childNodes) {
      if (e.nodeType === 1) {
        liste.push(e);
        parcourir(e);
      }
    }
  };
  parcourir(racine);
  return liste;
}

function chercher(racine, selecteur) {
  const chaines = analyser(selecteur);
  return descendants(racine).filter((e) => chaines.some((c) => correspondChaine(e, c)));
}

// --- Document ------------------------------------------------------------------------------------

class FauxDocument extends FauxNoeud {
  constructor() {
    super(null, 9);
    this.ownerDocument = this;
    this.nodeName = '#document';
    this.documentElement = new FauxElement(this, 'html');
    this.head = new FauxElement(this, 'head');
    this.body = new FauxElement(this, 'body');
    this.appendChild(this.documentElement);
    this.documentElement.appendChild(this.head);
    this.documentElement.appendChild(this.body);
    this.readyState = 'complete';
    this.title = '';
  }
  createElement(balise) {
    return new FauxElement(this, balise);
  }
  createTextNode(texte) {
    return new FauxTexte(this, texte);
  }
  createDocumentFragment() {
    return new FauxFragment(this);
  }
  getElementById(id) {
    return descendants(this).find((e) => e.getAttribute('id') === id) || null;
  }
  querySelector(selecteur) {
    return this.querySelectorAll(selecteur)[0] || null;
  }
  querySelectorAll(selecteur) {
    return chercher(this, selecteur);
  }
  write() {
    interdit('document.write');
  }
  writeln() {
    interdit('document.writeln');
  }
}

// --- Aides pour les tests ------------------------------------------------------------------------

/** Élément fabriqué par le test : balise, attributs, texte et enfants. */
function construireElement(document, balise, attributs = {}, ...enfants) {
  const element = document.createElement(balise);
  for (const [nom, valeur] of Object.entries(attributs)) element.setAttribute(nom, valeur);
  for (const enfant of enfants) element.append(enfant);
  return element;
}

/** Vrai si l'élément et tous ses ancêtres sont affichés (ni `hidden`, ni `display: none`). */
function estVisible(element) {
  for (let n = element; n && n.nodeType === 1; n = n.parentNode) {
    if (n.hasAttribute('hidden') || n.style.display === 'none') return false;
  }
  return true;
}

/** Éléments visibles qui correspondent au sélecteur. */
function visibles(racine, selecteur) {
  return racine.querySelectorAll(selecteur).filter(estVisible);
}

/** Texte normalisé d'un nœud : espaces (y compris insécables) réduites à une seule, sans espace en tête ni en fin. */
function texte(noeud) {
  return noeud ? noeud.textContent.replace(/[\s  ]+/g, ' ').trim() : '';
}

/** Éléments visibles dont le texte normalisé contient `cherche`. */
function contenantTexte(racine, cherche) {
  return descendants(racine).filter((e) => estVisible(e) && texte(e).includes(cherche));
}

/** Représentation textuelle stable de l'arbre (balises, attributs triés, styles, textes) : pour comparer deux états. */
function serialiser(noeud) {
  if (noeud.nodeType === 3) return JSON.stringify(noeud.data);
  const attributs = [...noeud._attributs.entries()].sort(([a], [b]) => (a < b ? -1 : 1));
  const styles = Object.entries(noeud.style).sort(([a], [b]) => (a < b ? -1 : 1));
  const valeur = noeud.tagName === 'SELECT' ? `=${noeud.value}` : '';
  const enfants = noeud.childNodes.map(serialiser).join('');
  return `<${noeud.tagName}${valeur} ${JSON.stringify(attributs)} ${JSON.stringify(styles)}>${enfants}</${noeud.tagName}>`;
}

/** Choisit une valeur dans une liste (select) et déclenche `change`, comme un utilisateur. */
function choisir(select, valeur) {
  if (!select.options.some((o) => o.value === valeur)) {
    throw new Error(`option « ${valeur} » absente de la liste`);
  }
  select.value = valeur;
  select.dispatchEvent(new FauxEvenement('input'));
  select.dispatchEvent(new FauxEvenement('change'));
}

/**
 * Saisie dans un champ texte (recherche de la Vue Projet, SPEC-0006) : pose la valeur et déclenche `input`,
 * comme une frappe de l'utilisateur. Vider le champ : `saisir(champ, '')`.
 */
function saisir(champ, valeur) {
  champ.value = valeur;
  champ.dispatchEvent(new FauxEvenement('input'));
}

/** Clic sur un élément : l'événement part de sa première cellule (ou de lui-même) et remonte. */
function cliquer(element) {
  const cible = element.tagName === 'TR' ? element.querySelector('td, th') || element : element;
  cible.dispatchEvent(new FauxEvenement('click'));
}

module.exports = {
  FauxDocument,
  FauxElement,
  FauxEvenement,
  InterditM16,
  construireElement,
  estVisible,
  visibles,
  texte,
  contenantTexte,
  serialiser,
  choisir,
  cliquer,
  saisir,
};
