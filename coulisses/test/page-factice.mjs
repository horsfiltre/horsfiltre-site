// Une page de papier : juste assez de DOM pour dessiner les vrais écrans sous Node, et lire ce qu'ils disent. Aucune dépendance.
class Noeud {
  constructor(balise, texte = '') { this.balise = balise; this.texte = texte; this.enfants = []; this.attributs = {}; this.ecoutes = {}; this.dataset = {}; this.style = { setProperty() {}, removeProperty() {} }; this.className = ''; this.parent = null; }
  append(...l) { for (const x of l) { const n = x instanceof Noeud ? x : new Noeud('#texte', String(x)); if (n.balise === '#texte' && !n.texte) continue; n.parent = this; this.enfants.push(n); } }
  prepend(...l) { const garde = this.enfants; this.enfants = []; this.append(...l); this.enfants.push(...garde); }
  replaceChildren(...l) { this.enfants = []; this.append(...l); }
  remove() { if (this.parent) this.parent.enfants = this.parent.enfants.filter((x) => x !== this); this.parent = null; }
  setAttribute(k, v) { this.attributs[k] = String(v); } getAttribute(k) { return this.attributs[k] ?? null; } removeAttribute(k) { delete this.attributs[k]; }
  addEventListener(nom, f) { (this.ecoutes[nom] ??= []).push(f); } removeEventListener() {} focus() {} blur() {} scrollTo() {} scrollIntoView() {} getBoundingClientRect() { return { top: 0, bottom: 0, left: 0, width: 0 }; } animate() { return { finished: Promise.resolve() }; } getContext() { return null; }
  get firstChild() { return this.enfants[0] ?? null; } get lastChild() { return this.enfants.at(-1) ?? null; }
  get children() { return this.enfants.filter((x) => x.balise !== '#texte'); }
  get isConnected() { let n = this; while (n.parent) n = n.parent; return n === globalThis.document?.body; }
  get classList() { const l = () => this.className.split(' ').filter(Boolean); return { contains: (c) => l().includes(c), add: (c) => { if (!l().includes(c)) this.className = [...l(), c].join(' '); }, remove: (c) => { this.className = l().filter((x) => x !== c).join(' '); }, toggle: (c, oui = !l().includes(c)) => { this.className = [...l().filter((x) => x !== c), ...(oui ? [c] : [])].join(' '); } }; }
  get textContent() { return this.texte + this.enfants.map((x) => x.textContent).join(' '); }
  set textContent(t) { this.enfants = []; this.texte = String(t); }
  tous(f) { return this.enfants.flatMap((x) => [...(f(x) ? [x] : []), ...x.tous(f)]); }
  querySelectorAll(s) { const un = s.split(',').map((x) => x.trim()); return this.tous((x) => un.some((u) => (u[0] === '.' ? x.classList.contains(u.slice(1)) : x.balise === u))); }
  querySelector(s) { return this.querySelectorAll(s)[0] ?? null; }
  toucher() { for (const f of this.ecoutes.click ?? []) f({ currentTarget: this, target: this, preventDefault() {} }); }
}
export function poserPage() {
  const body = new Noeud('body'), garde = new Map(), muet = class { observe() {} unobserve() {} disconnect() {} };
  const document = { body, documentElement: new Noeud('html'), activeElement: body, hidden: false, createElement: (b) => new Noeud(b), createElementNS: (_n, b) => new Noeud(b), createTextNode: (t) => new Noeud('#texte', t), addEventListener() {}, removeEventListener() {}, querySelector: (s) => body.querySelector(s) };
  Object.assign(globalThis, { Node: Noeud, document, window: globalThis, innerHeight: 900, scrollBy() {}, IntersectionObserver: muet, ResizeObserver: muet, Audio: class extends Noeud { paused = true; pause() {} }, matchMedia: () => ({ matches: true }), addEventListener() {}, removeEventListener() {}, requestAnimationFrame() {}, scrollTo() {}, scrollY: 0, localStorage: { getItem: (k) => garde.get(k) ?? null, setItem: (k, v) => garde.set(k, v), removeItem: (k) => garde.delete(k) } });
  return body;
}
export const lu = (n) => n.textContent.replace(/[\s\u00a0]+/g, ' ').trim();
