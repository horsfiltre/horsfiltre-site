// La construction du moteur, sans rien télécharger : des sources épinglées, des résultats toujours identiques.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ranger } from '../construction/archive.mjs';
import { composerCarte, composerCnf, composerDisque, lireListe } from '../construction/disque.mjs';

const lire = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

test('chaque source a une empreinte, une taille, et deux adresses en https', () => {
  const { depots, sources } = JSON.parse(lire('construction/sources.json'));
  for (const d of Object.values(depots)) { assert.ok(d.length >= 2); for (const u of d) assert.match(u, /^https:\/\/.+\/$/); }
  for (const s of sources) { assert.match(s.sha256, /^[0-9a-f]{64}$/, s.nom); assert.ok(Number.isInteger(s.octets) && s.octets > 0 && depots[s.depot] && s.version && !s.chemin.includes('..'), s.nom); assert.ok(['toile', 'disque'].includes(s.role)); }
  assert.equal(new Set(sources.map((s) => s.chemin.split('/').pop())).size, sources.length);
});

test('ce qui ne se lit pas dans le dépôt est comparé à une empreinte', () => {
  const e = JSON.parse(lire('empreintes.json')); assert.deepEqual(Object.keys(e).sort(), ['disque.bin', 'disque.json', 'pdftex.cjs', 'pdftex.wasm']); for (const v of Object.values(e)) assert.match(v, /^[0-9a-f]{64}$/);
});

test('la liste des fichiers de TeX : sans double, sans programme', () => {
  const l = lireListe(lire('construction/fichiers.txt')); assert.ok(l.length > 1_500); assert.ok(l.every((c) => /^(?:tex|fonts)\//.test(c) && !/\.(?:sh|pl|py|exe)$/.test(c)));
  assert.throws(() => lireListe('a/\n  b b\n')); assert.throws(() => lireListe('a/\n  ../b\n'));
});

test('nos réglages remplacent ceux de TeX Live, lignes coupées comprises', () => {
  const r = composerCnf('openin_any=p\nshell_escape=f\n', 'shell_escape = p\nTEXMFHOME = a \\\n  b\nmain_memory = 5\nopenin_any = a\n'); assert.equal(r, 'openin_any=p\nshell_escape=f\nmain_memory = 5\n');
  assert.match(lire('construction/texmf.cnf'), /^openin_any=p$/m); assert.match(lire('construction/texmf.cnf'), /^shell_escape=f$/m);
});

test('la carte ne cite que des polices présentes, et dessine EC avec Latin Modern', () => {
  const f = new Map(['a/x.pfb', 'a/lmr10.pfb', 'a/lm-ec.enc', 'a/ecrm1000.tfm'].map((c) => [c, '']));
  assert.equal(composerCarte(['% rien\nx X <x.pfb\ny Y <y.pfb\nec-lmr10 LM " enc " <lm-ec.enc <lmr10.pfb'], f).toString(), 'ec-lmr10 LM " enc " <lm-ec.enc <lmr10.pfb\necrm1000 LM " enc " <lm-ec.enc <lmr10.pfb\nx X <x.pfb\n');
});

test('même contenu, mêmes octets : le disque ne dépend pas de l’ordre, et l’archive non plus', () => {
  const a = composerDisque([['/t', 'tête']], new Map([['b/2', 'deux'], ['a/1', 'un']])), b = composerDisque([['/t', 'tête']], new Map([['a/1', 'un'], ['b/2', 'deux']])); assert.deepEqual(a, b);
  const [nom, debut, taille] = a.index[1]; assert.equal(nom, '/tex/texmf/a/1'); assert.equal(Buffer.from(a.blob).subarray(debut, debut + taille).toString(), 'un');
  const z = ranger([{ nom: 'index.mjs', contenu: Buffer.from('bonjour') }, { nom: 'deux.txt', contenu: Buffer.alloc(3, 97) }]); assert.deepEqual(z, ranger([{ nom: 'index.mjs', contenu: Buffer.from('bonjour') }, { nom: 'deux.txt', contenu: Buffer.alloc(3, 97) }]));
});

test('aucun fichier du moteur ne cite une personne ou une clé', () => { for (const f of ['ORIGINE.md', 'construction/toile.sh', 'src/index.mjs', 'src/ouvrier.mjs']) assert.doesNotMatch(lire(f), /AKIA[0-9A-Z]{16}|@gmail\.|\+33 ?[1-9]/, f); });
