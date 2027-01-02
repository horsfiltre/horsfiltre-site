// Deux feuilles sur la même page, un seul espace de noms. Une classe posée seule dans l'une (`.clair { … }`) s'applique aussi à tout
// élément qui porte ce nom pour une autre raison (`.conv.clair`) : c'était la bande blanche, et l'étiquette « Réservé » trop basse.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/** Tous les sélecteurs d'une feuille, y compris dans `@media`. */
export function selecteurs(texte) {
  const t = texte.replace(/\/\*[\s\S]*?\*\//g, ''), sortie = [];
  const bloc = (s) => {
    for (let p = 0; ;) {
      const a = s.indexOf('{', p); if (a < 0) return;
      let n = 1, b = a + 1; for (; n && b < s.length; b++) n += s[b] === '{' ? 1 : s[b] === '}' ? -1 : 0;
      const tete = s.slice(p, a).replace(/^[\s\S]*;/, '').trim();
      if (/^@(media|supports)/.test(tete)) bloc(s.slice(a + 1, b - 1)); else if (!tete.startsWith('@')) sortie.push(...decouper(tete));
      p = b;
    }
  };
  bloc(t); return sortie;
}
function decouper(s) { const l = ['']; let n = 0; for (const x of s) { n += x === '(' ? 1 : x === ')' ? -1 : 0; if (x === ',' && !n) l.push(''); else l[l.length - 1] += x; } return l.map((x) => x.trim()); }
const classes = (s) => [...s.matchAll(/\.([a-z][\w-]*)/gi)].map((m) => m[1]);
/** Une classe posée seule : `.clair`, `.clair:hover`, `.clair::after`. Elle touche tout ce qui porte ce nom. */
const seules = (l) => new Set(l.map((s) => s.match(/^\.([a-z][\w-]*)(::?[\w-]+(\([^)]*\))?)*$/i)?.[1]).filter(Boolean));
export function collisions(feuilles, permises = []) {
  const F = Object.entries(feuilles).map(([nom, t]) => ({ nom, l: selecteurs(t) })), trouve = [];
  for (const a of F) {
    const nues = seules(a.l);
    for (const b of F) if (a !== b) { const la = new Set(b.l.flatMap(classes)); for (const c of nues) if (la.has(c)) trouve.push(`${c} : seule dans ${a.nom}, employée dans ${b.nom}`); }
    // Dans la même feuille : `.reserve { … }` pour une jauge, et `.badge.reserve` pour une étiquette.
    for (const s of a.l) for (const x of s.replace(/\([^)]*\)/g, '').split(/[\s>+~]+/)) for (const c of classes(x).slice(1)) if (nues.has(c)) trouve.push(`${c} : seule, et ajoutée à une autre dans ${x} (${a.nom})`);
  }
  return [...new Set(trouve)].filter((x) => !permises.includes(x.split(' ')[0]));
}
const lire = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
/** Le même élément, voulu des deux côtés : la conversation et l'écran qui la porte se règlent l'un l'autre ; `.centre` ne fait que centrer. */
const PERMISES = { coulisses: ['ecran', 'croix', 'conv'], admin: ['centre'] };

test('styles : aucune classe ne veut dire deux choses sur la même page', () => {
  for (const [d, permises] of Object.entries(PERMISES)) assert.deepEqual(collisions({ 'styles.css': lire(`${d}/styles.css`), 'conversation.css': lire(`${d}/conversation.css`) }, permises), [], d);
});
test('styles : le contrôle reconnaît les défauts déjà vus, et laisse passer ce qui est juste', () => {
  assert.equal(collisions({ a: '.clair { margin-top: 22px; }', b: '.conv.clair{color:red}' }).length, 1);
  assert.equal(collisions({ a: '@media (min-width:1px){.reserve{height:22px}} .badge.reserve{color:red}' }).length, 1);
  assert.deepEqual(collisions({ a: '.pressee .clair{margin:0} .blanc:hover,.blanc{color:red}', b: '.conv.clair{color:red}' }), []);
});
test('styles : le pied de page n’habille pas la dernière phrase d’un patch', () => assert.ok(!seules(selecteurs(lire('coulisses/styles.css'))).has('fin')));
