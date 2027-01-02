// Construit le moteur de CV (ADR-0028) : dist/moteur-cv.zip, à partir de sources publiques épinglées par empreinte.
//   npm run construire:moteur            Linux x86_64, Ubuntu 24.04, avec gcc, make, perl, python3 et dpkg-deb
//   npm run construire:moteur -- --noter   écrit moteur-cv/empreintes.json après un changement voulu
// Chaque étape garde son résultat dans dist/moteur/, et rien n'y est cru sur parole : tout est recomparé à une empreinte rangée dans le dépôt.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { composerCarte, composerCnf, composerDisque, lireListe } from '../moteur-cv/construction/disque.mjs';
import { ranger } from '../moteur-cv/construction/archive.mjs';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..'), MOTEUR = join(RACINE, 'moteur-cv'), ICI = join(MOTEUR, 'construction'), TRAVAIL = join(RACINE, 'dist/moteur'), SORTIE = join(RACINE, 'dist/moteur-cv');
const NOTER = process.argv.includes('--noter'), DATE = 1_772_409_600; // 2 mars 2026 : la date de TeX Live 2026, pour un format toujours identique
const ATTENDU = JSON.parse(readFileSync(join(MOTEUR, 'empreintes.json'), 'utf8')), { depots, sources } = JSON.parse(readFileSync(join(ICI, 'sources.json'), 'utf8'));
const sha = (b) => createHash('sha256').update(b).digest('hex'), dire = (s) => console.log(s);
const shaFichier = async (f) => { const h = createHash('sha256'); await pipeline(createReadStream(f), h); return h.digest('hex'); };
/* ce qui n'est pas lisible dans le dépôt doit être, octet pour octet, ce qui a été essayé */
const comparer = (nom, contenu) => { const vu = sha(contenu); if (NOTER) ATTENDU[nom] = vu; else if (ATTENDU[nom] !== vu) throw new Error(`${nom} : empreinte ${vu}, attendue ${ATTENDU[nom]}. Ce n'est pas ce qui a été essayé : rien n'est livré.`); };

/* 1. Les sources : téléchargées une fois, jamais utilisées sans leur empreinte. Deux adresses par dépôt. */
async function obtenir(s) {
  const f = join(TRAVAIL, 'paquets', s.chemin.split('/').pop());
  if (existsSync(f) && statSync(f).size === s.octets && await shaFichier(f) === s.sha256) return f;
  mkdirSync(dirname(f), { recursive: true });
  const fautes = [];
  for (const d of depots[s.depot]) for (let essai = 0; essai < 2; essai++) {
    try {
      const r = await fetch(d + s.chemin, { signal: AbortSignal.timeout(300_000) });
      if (!r.ok) throw new Error(`réponse ${r.status}`);
      await pipeline(Readable.fromWeb(r.body), createWriteStream(`${f}.partiel`));
      const vu = await shaFichier(`${f}.partiel`); if (vu !== s.sha256) throw new Error(`empreinte ${vu}`);
      renameSync(`${f}.partiel`, f); dire(`  ${s.nom} ${s.version}`); return f;
    } catch (e) { rmSync(`${f}.partiel`, { force: true }); fautes.push(`${new URL(d).host} : ${e.cause?.code ?? e.message}`); }
  }
  throw new Error(`${s.nom} introuvable ou modifié (${fautes.join(' ; ')})`);
}
/* un paquet Debian ou une archive tar, ouvert dans un dossier neuf */
const ouvrir = (f, vers, garder = []) => {
  mkdirSync(vers, { recursive: true });
  if (f.endsWith('.deb')) execFileSync('dpkg-deb', ['-x', f, vers]); else execFileSync('tar', ['-xJf', f, '-C', vers, '--no-same-owner', ...garder]);
};

/* 2. La toile : pdfTeX en WebAssembly. Gardée d'une fois sur l'autre, si son empreinte est la bonne. */
async function toile() {
  const d = join(TRAVAIL, 'toile'), wasm = join(d, 'pdftex.wasm'), cjs = join(d, 'pdftex.cjs');
  const bon = () => existsSync(wasm) && existsSync(cjs) && sha(readFileSync(wasm)) === ATTENDU['pdftex.wasm'] && sha(readFileSync(cjs)) === ATTENDU['pdftex.cjs'];
  if (!bon()) {
    dire('Toile : pdfTeX en WebAssembly (plusieurs minutes)');
    const t = join(TRAVAIL, 'compilation'), chaine = join(t, 'chaine'), src = join(t, 'src'); rmSync(t, { recursive: true, force: true });
    for (const s of sources.filter((x) => x.role === 'toile')) {
      const f = await obtenir(s); if (s.depot === 'ubuntu') { ouvrir(f, chaine); continue; }
      const h = 'texlive-20260301-source/'; ouvrir(f, src, ['--strip-components=1', ...['texk/web2c', 'texk/kpathsea', 'libs/zlib', 'libs/libpng', 'libs/xpdf', 'build-aux', 'm4', 'version.ac', 'tardate.ac'].map((x) => h + x)]);
    }
    execFileSync('patch', ['-d', src, '-p1', '--fuzz=0', '--no-backup-if-mismatch', '-i', join(ICI, 'sfd.patch')]);
    execFileSync('bash', [join(ICI, 'toile.sh'), t, chaine, process.execPath, ICI], { stdio: 'inherit' });
    mkdirSync(d, { recursive: true }); for (const [a, b] of [['pdftex.wasm', wasm], ['pdftex.js', cjs]]) writeFileSync(b, readFileSync(join(t, 'w/texk/web2c', a)));
    rmSync(t, { recursive: true, force: true });
  }
  return { 'pdftex.wasm': readFileSync(wasm), 'pdftex.cjs': readFileSync(cjs) };
}

/* 3. Les textes de TeX : extensions, polices, mesures. */
async function textes() {
  const d = join(TRAVAIL, 'textes'); rmSync(d, { recursive: true, force: true }); const racines = [];
  for (const s of sources.filter((x) => x.role === 'disque')) { ouvrir(await obtenir(s), join(d, s.nom)); racines.push(...['', 'usr/share/texlive/texmf-dist', 'usr/share/texmf'].map((x) => join(d, s.nom, x)).filter((x) => existsSync(join(x, 'tex')))); }
  /* un même nom dans deux paquets ne se choisit pas au hasard */
  const trouver = (chemin) => { const v = racines.map((r) => join(r, chemin)).filter(existsSync); if (v.length !== 1) throw new Error(`${chemin} : trouvé ${v.length} fois`); if (!realpathSync(v[0]).startsWith(realpathSync(d) + '/')) throw new Error(`${chemin} : un lien qui sort du paquet`); return readFileSync(v[0]); };
  const sous = (dossier) => racines.flatMap((r) => { const p = join(r, dossier); return existsSync(p) ? readdirSync(p, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => relative(r, join(e.parentPath, e.name))) : []; }).sort();
  return { trouver, sous };
}

/* 4. Le format : LaTeX déjà lu, photographié par le moteur lui-même. */
const format = ({ trouver, sous }, { wasm, cnf }) => new Promise((ok, non) => {
  const dossiers = ['tex/plain', 'tex/generic/hyphen', 'tex/generic/hyph-utf8', 'tex/generic/unicode-data', 'tex/generic/tex-ini-files', 'tex/generic/babel', 'tex/generic/iftex', 'tex/generic/pdftex', 'tex/latex/base', 'tex/latex/l3kernel', 'tex/latex/l3backend', 'tex/latex/tex-ini-files', 'tex/latex/firstaid', 'tex/latex/graphics-def', 'fonts/tfm/public/cm', 'fonts/tfm/public/latex-fonts'];
  const fichiers = new Map(dossiers.flatMap(sous).map((c) => [c, trouver(c)])); fichiers.set('tex/generic/config/language.dat', readFileSync(join(ICI, 'language.dat')));
  const d = composerDisque([['/tex/texmf.cnf', cnf], ['/tex/bin/pdftex', cnf]], fichiers);
  const w = new Worker(pathToFileURL(join(SORTIE, 'ouvrier.mjs')), { env: {}, workerData: { module: new WebAssembly.Module(wasm), index: d.index, blob: d.blob, code: '', date: DATE, args: ['-ini', '-jobname=pdflatex', '-progname=pdflatex', '-interaction=nonstopmode', '-halt-on-error', '*pdflatex.ini'], sorties: ['pdflatex.fmt', 'pdflatex.log'] } });
  w.once('error', non); w.once('message', (m) => { w.terminate(); if (m.code !== 0) { non(new Error(`format : code ${m.code}\n${Buffer.from(m.fichiers['pdflatex.log'] ?? '').toString('latin1').slice(-1500)}`)); return; } ok(Buffer.from(m.fichiers['pdflatex.fmt'])); });
});

const debut = Date.now();
rmSync(SORTIE, { recursive: true, force: true }); rmSync(`${SORTIE}.zip`, { force: true }); mkdirSync(SORTIE, { recursive: true });
const entrees = [], poser = (nom, contenu) => { writeFileSync(join(SORTIE, nom), contenu); entrees.push({ nom, contenu }); };
for (const f of ['index.mjs', 'ouvrier.mjs', 'filtre.mjs', 'inspecter.mjs']) poser(f, readFileSync(join(MOTEUR, 'src', f)));
const t = await toile(); for (const [nom, contenu] of Object.entries(t)) { comparer(nom, contenu); poser(nom, contenu); }
dire('Disque : extensions, polices et format');
const T = await textes(), cnf = composerCnf(readFileSync(join(ICI, 'texmf.cnf'), 'utf8'), T.trouver('web2c/texmf.cnf').toString('utf8')), fmt = await format(T, { wasm: t['pdftex.wasm'], cnf });
const fichiers = new Map(lireListe(readFileSync(join(ICI, 'fichiers.txt'), 'utf8')).map((c) => [c, T.trouver(c)]));
fichiers.set('fonts/map/pdftex/pdftex.map', composerCarte(['amsfonts/cm.map', 'lm/lm.map', 'fontawesome5/fontawesome5.map'].map((c) => T.trouver(`fonts/map/dvips/${c}`).toString('latin1')), fichiers));
const { index, blob } = composerDisque([['/tex/fmt/pdflatex.fmt', fmt], ['/tex/texmf.cnf', cnf], ['/tex/bin/pdftex', cnf]], fichiers);
for (const [nom, contenu] of [['disque.json', Buffer.from(JSON.stringify(index))], ['disque.bin', Buffer.from(blob)]]) { comparer(nom, contenu); poser(nom, contenu); }
if (NOTER) writeFileSync(join(MOTEUR, 'empreintes.json'), `${JSON.stringify(ATTENDU, null, 2)}\n`);
const archive = ranger(entrees); writeFileSync(`${SORTIE}.zip`, archive); rmSync(join(TRAVAIL, 'textes'), { recursive: true, force: true });
dire(`Moteur construit : dist/moteur-cv.zip\n  ${index.length} fichiers de TeX, ${(archive.length / 1e6).toFixed(1)} Mo, ${Math.round((Date.now() - debut) / 1000)} s\n  empreinte SHA-256 : ${sha(archive)}`);
