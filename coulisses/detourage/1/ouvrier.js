// Enlever le fond d'une photo, ici, dans le téléphone : la photo ne part nulle part pour cela.
//
// Ce fichier tourne à part (un « worker »). C'est lui, et lui seul, qui a le droit de lancer le moteur : ses en-têtes autorisent
// `wasm-unsafe-eval`, la page garde les siens, stricts. Et l'écran ne se fige pas pendant le calcul.
import * as ort from './ort.mjs';

const N = 320, MOYENNE = [.485, .456, .406], ECART = [.229, .224, .225];
let moteur = null;
const preparer = () => (moteur ??= (async () => {
  const [w, m] = await Promise.all(['ort.wasm', 'detoure.onnx'].map(async (f) => { const r = await fetch(new URL(f, import.meta.url)); if (!r.ok) throw new Error(f); return r.arrayBuffer(); }));
  ort.env.wasm.numThreads = 1; ort.env.wasm.wasmBinary = w;
  return ort.InferenceSession.create(m, { executionProviders: ['wasm'] });
})().catch((e) => { moteur = null; throw e; }));

/** Ce que le modèle voit : une carte de 320 par 320, entre 0 et 1. */
async function regarder(petite) {
  const s = await preparer(), x = new Float32Array(3 * N * N); let max = 1;
  for (let i = 0; i < petite.length; i++) if (i % 4 < 3 && petite[i] > max) max = petite[i];
  for (let i = 0; i < N * N; i++) for (let k = 0; k < 3; k++) x[k * N * N + i] = (petite[i * 4 + k] / max - MOYENNE[k]) / ECART[k];
  const y = (await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, N, N]) }))[s.outputNames[0]].data;
  let a = Infinity, b = -Infinity; for (const v of y) { if (v < a) a = v; if (v > b) b = v; }
  return b - a < 1e-6 ? new Float32Array(N * N) : Float32Array.from(y, (v) => (v - a) / (b - a));
}
/** Les miettes oubliées autour du sujet s'en vont. Rien qui se détache : on le dit. */
function sansMiettes(m) {
  const vu = new Int32Array(N * N), tailles = [0];
  for (let i = 0; i < m.length; i++) {
    if (vu[i] || m[i] < .45) continue;
    const n = tailles.length, pile = [i]; vu[i] = n; let t = 0;
    while (pile.length) { const q = pile.pop(), u = q % N; t++; for (const z of [u ? q - 1 : -1, u < N - 1 ? q + 1 : -1, q - N, q + N]) if (z >= 0 && z < m.length && !vu[z] && m[z] >= .45) { vu[z] = n; pile.push(z); } }
    tailles.push(t);
  }
  const grand = Math.max(...tailles); if (grand < N * N * .006) return null;
  const garde = Uint8Array.from(vu, (v) => (v && tailles[v] >= grand * .07 ? 1 : 0)), r = 3, large = new Uint8Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (garde[y * N + x]) for (let j = Math.max(0, y - r); j <= Math.min(N - 1, y + r); j++) large.fill(1, j * N + Math.max(0, x - r), j * N + Math.min(N - 1, x + r) + 1);
  return m.map((v, i) => (large[i] ? v : 0));
}
const agrandir = (m, l, h) => {
  const r = new Float32Array(l * h);
  for (let y = 0; y < h; y++) { const v = Math.max(0, Math.min(N - 1, (y + .5) * N / h - .5)), a = Math.floor(v), b = Math.min(N - 1, a + 1), fy = v - a; for (let x = 0; x < l; x++) { const u = Math.max(0, Math.min(N - 1, (x + .5) * N / l - .5)), c = Math.floor(u), d = Math.min(N - 1, c + 1), fx = u - c; r[y * l + x] = (m[a * N + c] * (1 - fx) + m[a * N + d] * fx) * (1 - fy) + (m[b * N + c] * (1 - fx) + m[b * N + d] * fx) * fy; } }
  return r;
};
/** Moyenne autour de chaque point, en deux passages. */
function flou(s, l, h, r) {
  const t = new Float32Array(l * h), o = new Float32Array(l * h);
  for (let y = 0; y < h; y++) { let S = 0, n = 0; for (let x = -r; x < l; x++) { if (x + r < l) { S += s[y * l + x + r]; n++; } if (x - r - 1 >= 0) { S -= s[y * l + x - r - 1]; n--; } if (x >= 0) t[y * l + x] = S / n; } }
  for (let x = 0; x < l; x++) { let S = 0, n = 0; for (let y = -r; y < h; y++) { if (y + r < h) { S += t[(y + r) * l + x]; n++; } if (y - r - 1 >= 0) { S -= t[(y - r - 1) * l + x]; n--; } if (y >= 0) o[y * l + x] = S / n; } }
  return o;
}
/** Le bord du masque suit le vrai bord de la photo (filtre guidé), au lieu de celui, grossier, de la petite carte. */
function affiner(masque, image, l, h) {
  const r = Math.max(3, Math.round(Math.max(l, h) / 80)), g = new Float32Array(l * h); for (let i = 0; i < g.length; i++) g[i] = (.299 * image[i * 4] + .587 * image[i * 4 + 1] + .114 * image[i * 4 + 2]) / 255;
  const mg = flou(g, l, h, r), mp = flou(masque, l, h, r), gp = flou(g.map((v, i) => v * masque[i]), l, h, r), gg = flou(g.map((v) => v * v), l, h, r);
  const a = g.map((_, i) => (gp[i] - mg[i] * mp[i]) / (gg[i] - mg[i] * mg[i] + 4e-4)), b = mp.map((v, i) => v - a[i] * mg[i]), ma = flou(a, l, h, r), mb = flou(b, l, h, r);
  return g.map((v, i) => ma[i] * v + mb[i]);
}

/** Rend l'opacité de chaque point (0 à 255), ou rien si aucun sujet ne se détache. */
async function detourer({ petite, image, l, h }) {
  const m = sansMiettes(await regarder(petite)); if (!m) return null;
  const fin = affiner(agrandir(m, l, h), image, l, h);
  return Uint8ClampedArray.from(fin, (v) => { const t = Math.min(1, Math.max(0, (v - .34) / .32)); return 255 * t * t * (3 - 2 * t); });
}

self.addEventListener('message', async ({ data }) => {
  try { if (data.petite) { const masque = await detourer(data); self.postMessage({ id: data.id, masque }, masque ? [masque.buffer] : []); } else { await preparer(); self.postMessage({ id: data.id }); } }
  catch { self.postMessage({ id: data.id, erreur: true }); }
});
