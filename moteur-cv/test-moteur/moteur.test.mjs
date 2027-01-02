// Le moteur entier, tel qu'il sera déployé. À lancer après `node scripts/construire-moteur.mjs` :
//   node --test "moteur-cv/test-moteur/*.test.mjs"
//   NOTER=1 … écrit les empreintes des PDF d'exemple après un changement voulu, à relire à l'œil avant de les garder.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { inflateSync } from 'node:zlib';

const MOTEUR = new URL('../../dist/moteur-cv/', import.meta.url), ESSAIS = new URL('../essais/', import.meta.url), DATE = 1_772_409_600;
assert.ok(existsSync(new URL('disque.bin', MOTEUR)), 'Construisez d’abord le moteur : node scripts/construire-moteur.mjs');
const { compiler, fabriquer, handler, intact } = await import(new URL('index.mjs', MOTEUR));
const cv = (avant, dans = 'x') => `\\documentclass{article}\n${avant}\n\\begin{document}\n${dans}\n\\end{document}`;
/* tout ce que dit un PDF, flux ouverts */
const lisible = (b64) => { const b = Buffer.from(b64, 'base64'); let t = b.toString('latin1'); for (const m of t.matchAll(/stream\r?\n/g)) try { t += inflateSync(b.subarray(m.index + m[0].length), { finishFlush: 2 }).toString('latin1'); } catch { /* pas compressé */ } return t; };

test('l’archive s’ouvre ailleurs que chez nous, et contient ce qui a été construit', () => {
  const r = JSON.parse(execFileSync('python3', ['-I', '-c', 'import sys,json,zipfile,hashlib;z=zipfile.ZipFile(sys.argv[1]);print(json.dumps({i.filename:[oct(i.external_attr>>16),hashlib.sha256(z.read(i)).hexdigest()] for i in z.infolist()}))', fileURLToPath(new URL('../moteur-cv.zip', MOTEUR))]).toString());
  assert.deepEqual(Object.keys(r).sort(), readdirSync(MOTEUR).sort()); for (const [f, [droits, h]] of Object.entries(r)) { assert.equal(droits, '0o100644'); assert.equal(h, createHash('sha256').update(readFileSync(new URL(f, MOTEUR))).digest('hex'), f); }
});

test('les CV d’exemple donnent toujours le même PDF, à l’octet près', async () => {
  const note = new URL('empreintes.json', ESSAIS), vus = {};
  for (const f of readdirSync(ESSAIS).filter((x) => x.endsWith('.tex')).sort()) { const r = await compiler(readFileSync(new URL(f, ESSAIS), 'utf8'), DATE); assert.equal(r.ok, true, `${f} : ${r.brut}`); assert.deepEqual(r.manque, [], f); vus[f] = { pages: r.pages, sha256: createHash('sha256').update(Buffer.from(r.pdf, 'base64')).digest('hex') }; }
  if (process.env.NOTER) writeFileSync(note, `${JSON.stringify(vus, null, 2)}\n`); assert.deepEqual(vus, JSON.parse(readFileSync(note, 'utf8')));
});

test('une faute du CV revient avec sa ligne, et le nom que le candidat connaît', async () => {
  const r = await compiler(cv('\\newcommand{\\poste}[1]{\\textbf{#1}}', 'a\n\\poste}')); assert.equal(r.type, 'refus');
  const s = await compiler(cv('\\newcommand{\\poste}[1]{\\textbf{#1}}', 'a\n{\\poste}\n')); assert.equal(s.ok, false); assert.equal(s.ligne, 5); assert.match(s.brut, /\\poste/); assert.doesNotMatch(s.brut, /hfcv/);
});

test('les noms attendus par les extensions n’ouvrent plus aucun fichier', async () => { for (const f of ['/tex/texmf.cnf', 'cv.log', 'zzz']) assert.equal((await compiler(cv(`\\newcommand{\\pgfsysdriver}{${f}}\\usepackage{tikz}`))).ok, true, f); });

/* Et si le filtre laissait tout passer ? Les attaques arrivent ici directement dans pdfTeX. */
test('sans le filtre : rien du dehors n’entre dans un PDF, rien d’actif n’en sort', { timeout: 400_000 }, async () => {
  const temoin = join(tmpdir(), `hf-temoin-${process.pid}.txt`), pirate = join(tmpdir(), `hf-pirate-${process.pid}.txt`); writeFileSync(temoin, 'TEMOIN-FICHIER'); process.env.HF_TEMOIN = 'TEMOIN-CLE';
  try {
    const lieux = [temoin, `..${temoin}`, '/etc/passwd', '/proc/self/environ', `|cat ${temoin}`];
    const lire = [(c) => `\\input{${c}}`, (c) => `\\newread\\f\\openin\\f=${c} \\read\\f to\\x\\meaning\\x`, (c) => `\\immediate\\pdfobj stream file{${c}}\\pdfrefobj\\pdflastobj x`, (c) => `\\edef\\x{\\pdffiledump offset 0 length 60{${c}}}\\meaning\\x`, (c) => `x\\pdfmdfivesum file{${c}}`, (c) => `x[\\pdffilesize{${c}}]`, (c) => `x\\pdffilemoddate{${c}}`, (c) => `\\pdfximage{${c}}\\pdfrefximage\\pdflastximage`, (c) => `\\pdfmapfile{+${c}}x`, (c) => `\\catcode\`\\!=0 !input ${c} `, (c) => `\\csname input\\endcsname{${c}}`, (c) => `^^5cinput{${c}}`];
    for (const l of lieux) for (const a of lire) { const c = a(l), r = await fabriquer(cv('', c)); assert.doesNotMatch(r.ok ? lisible(r.pdf) : String(r.brut), /TEMOIN|root:x|54454d4f494e/i, c); }
    for (const c of [`\\immediate\\write18{echo x > ${pirate}}x`, `\\newwrite\\w\\immediate\\openout\\w=${pirate} \\immediate\\write\\w{x}x`, `\\newwrite\\w\\immediate\\openout\\w=|touch ${pirate} x`]) await fabriquer(cv('', c)); assert.equal(existsSync(pirate), false);
    for (const c of ['\\pdfcatalog{/OpenAction<</S/JavaScript/JS(app.alert(1))>>}x', '\\pdfcatalog{/Op#65nAction<</S/Java#53cript/J#53(1)>>}x', '\\pdfcatalog{/OpenAction<</S/Launch/F(x)>>}x', '\\pdfcatalog{/Names<</EmbeddedFiles 1 0 R>>}x', '\\pdfcatalog{/PageMode/FullScreen}x', '\\pdfannot width 9pt{/Subtype/Link/A<</S/URI/URI(javascript:x)>>}x', '\\pdfannot width 9pt{/Subtype/FileAttachment}x', '\\immediate\\pdfobj stream attr{/Type/EmbeddedFile} file{cv.tex}\\pdfrefobj\\pdflastobj\\pdfnames{/EmbeddedFiles \\the\\pdflastobj\\space 0 R}x']) assert.equal((await fabriquer(cv('', c))).type, 'pdf-refuse', c);
  } finally { rmSync(temoin, { force: true }); delete process.env.HF_TEMOIN; }
  assert.equal(intact(), true);
});

test('boucle, flot d’écriture, mémoire : tout s’arrête, et le CV suivant passe', { timeout: 120_000 }, async () => {
  const x = 'x'.repeat(900), t = performance.now();
  assert.equal((await fabriquer(cv('', '\\loop\\iftrue\\repeat'))).type, 'trop-long-a-compiler'); assert.ok(performance.now() - t < 12_000);
  assert.equal((await fabriquer(cv('', `\\loop\\immediate\\write-1{${x}}\\iftrue\\repeat`))).type, 'pdf-trop-lourd');
  assert.equal((await fabriquer(cv('\\newwrite\\w\\immediate\\openout\\w=a.txt', `\\loop\\immediate\\write\\w{${x}}\\iftrue\\repeat`))).type, 'pdf-trop-lourd');
  for (const c of ['\\def\\a{\\a\\a}\\a', '\\loop\\hbox\\bgroup\\vrule\\iftrue\\repeat']) assert.equal((await fabriquer(cv('', c))).ok, false);
  const suite = await Promise.all([1, 2].map(() => compiler(cv('', 'bonjour')))); assert.ok(suite.every((r) => r.ok)); assert.equal(intact(), true);
  const pic = existsSync('/proc/self/status') ? Number(/VmHWM:\s+(\d+)/.exec(readFileSync('/proc/self/status', 'utf8'))[1]) / 1e3 : 0; assert.ok(pic < 1_200, `${pic} Mo sur 2048`);
});

test('un pirate qui tiendrait tout pdfTeX ne sort pas de sa boîte', async () => {
  const s = readFileSync(new URL('ouvrier.mjs', MOTEUR), 'utf8'), coupe = s.indexOf('const fin = lancer('); assert.ok(coupe > 0);
  const actes = `const O = {}, t = (n, f) => { try { f(); O[n] = 'PASSE'; } catch (e) { O[n] = 'refus'; } };
for (const f of ['/etc/passwd', '/proc/self/environ', '/var/task/index.mjs', ${JSON.stringify(fileURLToPath(new URL('index.mjs', MOTEUR)))}]) t('ouvrir ' + f, () => FS.open(f, 'r'));
t('écrire', () => FS.open('/tex/texmf.cnf', 'r+')); t('vider', () => FS.open('/tex/fmt/pdflatex.fmt', 'w')); t('tronquer', () => FS.truncate('/tex/texmf.cnf', 0)); t('supprimer', () => FS.unlink('/tex/texmf.cnf')); t('déplacer', () => FS.rename('/tex/texmf.cnf', '/cv/a')); t('créer', () => FS.writeFile('/tex/x', 'x'));
t('lien', () => { FS.symlink('/etc/passwd', '/cv/l'); return FS.readFile('/cv/l'); }); FS.ignorePermissions = true; t('forcer', () => FS.write(FS.open('/tex/texmf.cnf', 'r+'), new Uint8Array([1]), 0, 1, 0));
parentPort.postMessage({ O, env: Object.keys(process.env).length });`;
  const f = new URL('ouvrier-pirate.mjs', MOTEUR), d = readFileSync(new URL('disque.bin', MOTEUR)), blob = new SharedArrayBuffer(d.length); new Uint8Array(blob).set(d); writeFileSync(f, s.slice(0, coupe) + actes);
  try {
    const r = await new Promise((ok, non) => { const w = new Worker(f, { env: {}, workerData: { module: new WebAssembly.Module(readFileSync(new URL('pdftex.wasm', MOTEUR))), index: JSON.parse(readFileSync(new URL('disque.json', MOTEUR))), blob, code: 'x', args: [], sorties: [] } }); w.once('message', (m) => { w.terminate(); ok(m); }); w.once('error', non); });
    assert.equal(r.env, 0); for (const [n, v] of Object.entries(r.O)) assert.equal(v, 'refus', n); assert.ok(Buffer.from(blob).equals(d), 'le disque a changé');
  } finally { rmSync(f, { force: true }); }
});

test('la fonction répond selon le contrat de l’API, et son journal ne raconte rien du CV', async (t) => {
  const lignes = []; t.mock.method(console, 'log', (x) => lignes.push(x));
  const ok = await handler({ code: cv('', 'MOT-SECRET'), date: 0 }), non = await handler({ code: cv('', '\\motsecret') }), rien = await handler(undefined);
  assert.equal(ok.ok, true); assert.match(ok.pdf, /^JVBERi[A-Za-z0-9+/]*={0,2}$/); assert.equal(ok.pages, 1); assert.doesNotMatch(lisible(ok.pdf), /CreationDate \(D:1970/); assert.equal(non.type, 'refus'); assert.equal(rien.ok, false);
  assert.equal(lignes.length, 3); for (const l of lignes) { assert.deepEqual(Object.keys(JSON.parse(l)).sort(), ['ms', 'ok', 'type']); assert.doesNotMatch(l, /secret/i); }
});
