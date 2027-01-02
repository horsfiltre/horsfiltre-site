// Le moteur LaTeX des Coulisses : un code entre, un PDF ou une erreur sort.
// 1. filtre : seules les commandes d'un CV. 2. boîte : pdfTeX en WebAssembly, sans accès au dehors, un ouvrier neuf par CV. 3. inspection du PDF.
import { Worker } from 'node:worker_threads'; import { readFileSync } from 'node:fs'; import { createHash } from 'node:crypto';
import { filtrer, rendreNoms } from './filtre.mjs'; import { inspecter } from './inspecter.mjs';
const ici = (f) => new URL(f, import.meta.url), DELAI = 8_000, PDF_MAX = 4_000_000;
const module = new WebAssembly.Module(readFileSync(ici('./pdftex.wasm'))), index = JSON.parse(readFileSync(ici('./disque.json'), 'utf8')), disque = readFileSync(ici('./disque.bin'));
const blob = new SharedArrayBuffer(disque.length); new Uint8Array(blob).set(disque);
const empreinte = () => createHash('sha256').update(new Uint8Array(blob)).digest('hex'), EMPREINTE = empreinte();
const passer = (code, date) => new Promise((ok) => {
  const w = new Worker(ici('./ouvrier.mjs'), { env: {}, argv: [], execArgv: [], stdin: false, stdout: true, stderr: true, resourceLimits: { maxOldGenerationSizeMb: 192, maxYoungGenerationSizeMb: 32, stackSizeMb: 4 }, workerData: { module, index, blob, code, date, args: ['-progname=pdflatex', '-fmt=pdflatex', '-no-shell-escape', '-interaction=nonstopmode', '-halt-on-error', '-file-line-error', 'cv.tex'], sorties: ['cv.log', 'cv.pdf'] } });
  const fin = (r) => { clearTimeout(m); w.terminate(); ok(r); }, m = setTimeout(() => fin({ tard: true }), DELAI);
  w.once('message', fin); w.once('error', (e) => fin({ panne: String(e?.code ?? e?.message ?? 'inconnue').slice(0, 80) })); w.once('exit', () => fin({ panne: 'fin' }));
});
/* séparé pour les essais : ici, le filtre est déjà passé */
export const fabriquer = async (code, date) => {
  const r = await passer(code, date);
  if (r.tard) return { ok: false, type: 'trop-long-a-compiler' };
  if (r.panne || typeof r.code !== 'number') return { ok: false, type: 'arrete', brut: r.panne ?? r.code };
  if (r.code === 71) return { ok: false, type: 'pdf-trop-lourd' };
  const log = Buffer.from(r.fichiers['cv.log'] ?? '').toString('utf8');
  if (r.code !== 0) { const m = log.match(/^(?:\.\/)?cv\.tex:(\d+): (.+)$/m), g = log.match(/^! (.+)$/m); return { ok: false, type: 'erreur', ligne: m ? Number(m[1]) : null, brut: rendreNoms(m?.[2] ?? g?.[1] ?? 'Erreur inconnue').slice(0, 300) }; }
  const pdf = Buffer.from(r.fichiers['cv.pdf'] ?? ''); if (!pdf.length) return { ok: false, type: 'page-vide' };
  if (pdf.length > PDF_MAX) return { ok: false, type: 'pdf-trop-lourd' };
  const vu = inspecter(pdf); if (!vu.ok) return { ok: false, type: 'pdf-refuse', brut: vu.raison };
  return { ok: true, pages: vu.pages, manque: [...new Set([...log.matchAll(/Missing character: There is no (.+?) (?:\(|in font)/g)].map((x) => x[1]))].slice(0, 10), pdf: pdf.toString('base64') };
};
/* `date` (secondes) fige le résultat : pour les essais seulement, l'appelant de la fonction ne peut pas la donner */
export const compiler = async (code, date) => { const p = filtrer(code); return p.ok ? fabriquer(p.code, date) : p; };
export const intact = () => empreinte() === EMPREINTE;
export const handler = async (e) => {
  const t = Date.now(), r = await compiler(e?.code);
  /* le journal ne garde ni le code, ni le PDF, ni le message d'erreur */
  console.log(JSON.stringify({ ok: r.ok, type: r.type ?? 'pdf', ms: Date.now() - t }));
  return r;
};
