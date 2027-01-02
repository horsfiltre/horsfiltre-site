// Un ouvrier par CV : il naît, fabrique une page, et disparaît. pdfTeX y tourne en WebAssembly, sur un disque imaginaire.
import { parentPort, workerData } from 'node:worker_threads';
import { createRequire } from 'node:module';
const creer = createRequire(import.meta.url)('./pdftex.cjs');
const { module, index, blob, code, args, sorties, date, noter } = workerData, octets = new Uint8Array(blob);
const lus = new Set();
const M = await creer({ instantiateWasm: (imp, ok) => { const i = new WebAssembly.Instance(module, imp); ok(i, module); return i.exports; }, print: () => {}, printErr: () => {}, noInitialRun: true, stdin: () => null, quit: (s, e) => { throw e ?? { status: s }; } });
const { FS, ENV } = M, non = () => { throw new FS.ErrnoError(63); };
/* `date` n'est donnée que par la construction et les essais : un résultat comparable. Pour un vrai CV, c'est aujourd'hui. */
for (const k of Object.keys(ENV)) delete ENV[k]; Object.assign(ENV, { PATH: '/', HOME: '/cv', TEXMFCNF: '/tex', SOURCE_DATE_EPOCH: String(date ?? Math.floor(Date.now() / 1000)), FORCE_SOURCE_DATE: '1', openin_any: 'p', openout_any: 'p', shell_escape: 'f' });
FS.ignorePermissions = true;
/* le disque du moteur : en lecture seule, sans copie */
const dossiers = new Set(['/']), dossier = (d) => { if (dossiers.has(d)) return; dossier(d.slice(0, d.lastIndexOf('/')) || '/'); FS.mkdir(d, 0o555); dossiers.add(d); };
for (const [chemin, debut, taille] of index) {
  const k = chemin.lastIndexOf('/'), d = chemin.slice(0, k); dossier(d);
  const n = FS.createFile(d, chemin.slice(k + 1), {}, true, false); n.contents = octets.subarray(debut, debut + taille); n.usedBytes = taille; n.mode = 0o100444;
  n.stream_ops = { llseek: n.stream_ops.llseek, read: noter ? ((r) => (...a) => { lus.add(chemin); return r(...a); })(n.stream_ops.read) : n.stream_ops.read, write: non, allocate: non, mmap: non, msync: non }; n.node_ops = { getattr: n.node_ops.getattr, setattr: non };
}
FS.mkdir('/cv', 0o755); FS.writeFile('/cv/cv.tex', code); FS.chmod('/cv/cv.tex', 0o444); FS.chdir('/cv'); FS.ignorePermissions = false;
/* ce que le code écrit vit en mémoire : au-delà, tout s'arrête (71). Un CV écrit moins d'un mégaoctet. */
const ECRIT_MAX = 24_000_000, ecrire = FS.write; let ecrit = 0;
FS.write = (...a) => { const n = ecrire(...a); if ((ecrit += n) > ECRIT_MAX) throw { status: 71 }; return n; };
const lancer = (a) => { const p = M._malloc((a.length + 1) * 4); a.forEach((s, i) => { const n = M.lengthBytesUTF8(s) + 1, q = M._malloc(n); M.stringToUTF8(s, q, n); M.setValue(p + i * 4, q, 'i32'); }); M.setValue(p + a.length * 4, 0, 'i32'); try { return M._pdftex_main(a.length, p); } catch (e) { if (e?.name === 'ExitStatus' || typeof e?.status === 'number') return e.status; return 'plantage ' + String(e?.message ?? e).slice(0, 80); } };
const fin = lancer(['/tex/bin/pdftex', ...args]), R = {};
FS.ignorePermissions = true;
for (const f of sorties) try { const x = FS.readFile('/cv/' + f); R[f] = x.slice(0, 8_000_000); } catch { /* absent */ }
parentPort.postMessage({ lus: noter ? [...lus] : undefined, code: fin, fichiers: R, ecrit, restes: FS.readdir('/cv').filter((f) => !f.startsWith('.')) });
