// Le banc des parcours : la vraie page et le vrai code de l'API, servis ensemble sur ce poste, avec des données inventées.
// Seuls les services d'Amazon sont remplacés : la base et les fichiers sont en mémoire, le code reçu par e-mail est toujours 12345678.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:https';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { chromium, webkit, type Browser, type BrowserContext, type Page } from 'playwright';
import { StockageMemoire, empreinteEmail, identifiantCreneau, nouvelIdentifiant } from '../../shared/src/index.mts';
import { creerGestionnaire } from '../../api/src/http.mts';
import { CoffreMemoire } from '../../api/src/coulisses/coffre.mts';
import { MagasinMemoire } from '../../api/src/coulisses/magasin.mts';
import type { Portier } from '../../api/src/coulisses/portier.mts';
import { politiqueSecurite } from '../../scripts/coulisses-construction.mjs';

const RACINE = new URL('../..', import.meta.url).pathname, CODE = '12345678', JOUR = 86_400_000;
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.woff2': 'font/woff2', '.webp': 'image/webp', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm' };

/** Un certificat jetable : le cookie de session est « Secure », et Safari ne l'accepte pas sans HTTPS, même en local. */
function certificat() {
  const d = mkdtempSync(join(tmpdir(), 'parcours-')), cle = join(d, 'cle'), cert = join(d, 'cert');
  try {
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost', '-keyout', cle, '-out', cert], { stdio: 'ignore' });
    return { key: readFileSync(cle), cert: readFileSync(cert) };
  } finally { rmSync(d, { recursive: true, force: true }); }
}
let tls: ReturnType<typeof certificat> | undefined;

/** Un vrai PDF d'une page, écrit à la main : le lecteur de la page l'ouvre comme celui du moteur. */
export function pdf(lignes: string[]) {
  const texte = `BT /F1 16 Tf 60 760 Td 24 TL ${lignes.map((l) => `(${l.replace(/[\\()]/g, '\\$&')}) Tj T*`).join(' ')} ET`, objets = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>', `<< /Length ${texte.length} >>\nstream\n${texte}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let s = '%PDF-1.4\n'; const places = objets.map((o, i) => { const la = s.length; s += `${i + 1} 0 obj\n${o}\nendobj\n`; return la; }), table = s.length;
  s += `xref\n0 ${objets.length + 1}\n0000000000 65535 f \n${places.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objets.length + 1} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF`;
  return Buffer.from(s, 'latin1').toString('base64');
}

export type Banc = Awaited<ReturnType<typeof monter>>;
export async function monter() {
  tls ??= certificat();
  const stockage = new StockageMemoire(), magasin = new MagasinMemoire(), vus: string[] = [], origines: string[] = [], originesAdmin: string[] = [], pages = new Map<string, string>();
  const portier: Portier = {
    inviter: async () => {}, suspendre: async () => {}, rouvrir: async () => {}, preparerCle: async () => ({}), enregistrerCle: async () => {},
    commencer: async () => ({ session: 's' }), verifier: async (_e, session, p) => ('code' in p && p.code === CODE ? { acces: 'jeton' } : { session }),
  };
  await stockage.ecrireAccompagnant({ id: 'ilyas', prenom: 'Ilyas', lienVisio: 'https://meet.google.com/abc-defg-hij', actif: true });
  const g = creerGestionnaire({
    stockage, maintenant: () => new Date(), secretJeton: 'secret-de-test-assez-long-pour-aller', verifierTurnstile: async () => 'valide' as never, prenomDe: async () => 'Ilyas',
    originesAutorisees: [], originesAdministration: originesAdmin, originesCoulisses: origines, journal: () => {},
    coulisses: { magasin, portier, urlCoulisses: 'https://coulisses.exemple.fr', coffre: new CoffreMemoire(), inviter: async () => true, fabrique: async (code) => ({ ok: true, pages: 1, manque: [], pdf: pages.get(code) ?? pdf(['Un CV']) }) },
  });

  const servir = (dossier: 'coulisses' | 'admin') => {
    const s = createServer(tls!, async (q, r) => {
      const base = `https://localhost:${(s.address() as AddressInfo).port}`, u = new URL(q.url ?? '/', base);
      if (u.pathname.startsWith('/v1/')) {
        let corps = ''; for await (const x of q) corps += x;
        vus.push(`${q.method} ${u.pathname}`);
        const x = await g({ methode: q.method!, chemin: u.pathname, requete: Object.fromEntries(u.searchParams), entetes: q.headers as Record<string, string>, corps: corps || null, cookies: (q.headers.cookie ?? '').split(';').map((c) => c.trim()), ip: '203.0.113.5', idRequete: 'parcours', ...(dossier === 'admin' ? { identite: { sub: 'a', groupes: ['administrateurs'] } } : {}) });
        r.writeHead(x.statut, { ...x.entetes, ...(x.cookies ? { 'set-cookie': [...x.cookies] } : {}) }); r.end(x.corps); return;
      }
      if (u.pathname === '/config.json') { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify({ api: base })); return; }
      // La connexion de l'équipe passe par Cognito : ici, elle est déjà faite. Son vrai code a ses propres essais (admin/test/).
      if (dossier === 'admin' && u.pathname === '/js/connexion.js') { r.writeHead(200, { 'content-type': 'text/javascript' }); r.end("export const defiDepuis = async (t) => `d-${t.length}`; export const creerSession = () => ({ demarrer: async () => 'connecte', revendications: () => ({ groupes: ['administrateurs'], courriel: 'equipe@exemple.fr' }), jeton: async () => 'j', rafraichir: async () => false, reconnecter() { window.reconnexions = (window.reconnexions ?? 0) + 1; }, deconnecter() {} });"); return; }
      const f = join(RACINE, dossier, normalize(u.pathname === '/' ? '/index.html' : u.pathname));
      if (!f.startsWith(join(RACINE, dossier)) || !existsSync(f) || !statSync(f).isFile()) { r.writeHead(404); r.end(); return; }
      r.writeHead(200, { 'content-type': TYPES[extname(f)] ?? 'text/plain', 'cache-control': 'no-cache', ...(dossier === 'coulisses' ? { 'content-security-policy': politiqueSecurite({ api: base, coffre: base }) } : {}) }); r.end(readFileSync(f));
    });
    return new Promise<{ url: string; arreter: () => void }>((ok) => { s.listen(0, '127.0.0.1', () => ok({ url: `https://localhost:${(s.address() as AddressInfo).port}`, arreter: () => { s.closeAllConnections(); s.close(); } })); });
  };
  const c = await servir('coulisses'), a = await servir('admin'); origines.push(c.url); originesAdmin.push(a.url);

  const equipe = async (methode: string, chemin: string, corps?: unknown) => {
    const r = await g({ methode, chemin: `/v1/admin${chemin}`, requete: {}, entetes: { origin: a.url, 'content-type': 'application/json' }, corps: corps === undefined ? null : JSON.stringify(corps), cookies: [], ip: '203.0.113.9', idRequete: 'equipe', identite: { sub: 'a', groupes: ['administrateurs'] } });
    const json = JSON.parse(r.corps || 'null'); if (r.statut >= 400) throw new Error(`${methode} ${chemin} : ${r.statut} ${r.corps}`); return json;
  };
  return {
    url: c.url, urlAdmin: a.url, vus, equipe, arreter: () => { c.arreter(); a.arreter(); },
    /** Ouvre un accès à quelqu'un d'inventé, et rend son numéro. */
    async ouvrir(prenom: string) {
      const id = nouvelIdentifiant(), email = `${prenom.toLowerCase()}@exemple.fr`, hier = Date.now() - JOUR;
      stockage.reservations.set(id, { id, creneauId: 'C', accompagnantId: 'ilyas', debut: new Date(hier).toISOString(), fin: new Date(hier + 18e5).toISOString(), statut: 'confirmee', prenom, email, empreinteEmail: empreinteEmail(email), recherche: 'alternance', canal: 'visio', whatsapp: null, motivation: null, fuseau: 'Europe/Paris', creeLe: new Date(hier - JOUR).toISOString(), issue: 'accompagne' } as never);
      await equipe('POST', '/candidats', { reservationId: id }); return id;
    },
    async heureLibre(dans: number) { const debut = new Date(Math.ceil((Date.now() + dans) / 18e5) * 18e5).toISOString(), id = identifiantCreneau('ilyas', debut); await stockage.ecrireCreneaux([{ id, accompagnantId: 'ilyas', debut, fin: new Date(Date.parse(debut) + 18e5).toISOString(), statut: 'libre', origine: 'ponctuel', regleId: null, reservationId: null } as never]); return debut; },
    /** L'équipe écrit un CV, et le propose. */
    async proposerCv(id: string, domaine: string, lignes: string[]) {
      const code = `\\documentclass{article}\n\\begin{document}\n${lignes.join('\n')}\n\\end{document}`; pages.set(code, pdf(lignes));
      const { empreinte } = await equipe('POST', `/candidats/${id}/m/cv/fabriquer`, { code }); await equipe('PUT', `/candidats/${id}/m/cv/proposer`, { domaine, empreinte, version: 0 });
    },
    lire: (id: string, module: string) => equipe('GET', `/candidats/${id}/m/${module}`),
    textes: async (id: string): Promise<string[]> => (await equipe('GET', `/candidats/${id}/m/messages`)).messages.map((m: { texte: string }) => m.texte),
    ecrire: (id: string, texte: string) => equipe('POST', `/candidats/${id}/m/messages`, { texte, envoi: nouvelIdentifiant() }),
    /** Toutes les sessions s'arrêtent, comme au bout de trente jours. */
    finirSessions() { const t = (magasin as unknown as { tiroirs: Map<string, unknown> }).tiroirs; for (const k of [...t.keys()]) if (k.startsWith('SESSION#')) t.delete(k); },
  };
}

export const NAVIGATEURS = { chromium: () => chromium.launch({ args: ['--ignore-certificate-errors'] }), webkit: () => webkit.launch() } as const;
const TELEPHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, ignoreHTTPSErrors: true, reducedMotion: 'reduce', locale: 'fr-FR', timezoneId: 'Europe/Paris' } as const;
export const telephone = (n: Browser) => n.newContext(TELEPHONE);

/** Passer la porte, comme quelqu'un : son adresse, son code, puis la scène. */
export async function passerLaPorte(p: Page, prenom: string) {
  await p.getByLabel('Votre e-mail').fill(`${prenom.toLowerCase()}@exemple.fr`); await p.getByRole('button', { name: 'Recevoir mon code' }).click();
  await p.getByLabel('Le code reçu par e-mail, huit chiffres').fill(CODE);
  await p.addLocatorHandler(p.getByRole('button', { name: 'Plus tard' }), (b) => b.click(), { times: 1 }); // « Ensuite, un regard suffit » : selon l'appareil
  await p.locator('.etage').first().waitFor(); await p.locator('.rideau').waitFor({ state: 'detached' });
}
export async function entrer(c: BrowserContext, b: Banc, prenom: string) {
  const p = await c.newPage(), erreurs: string[] = []; p.on('pageerror', (e) => erreurs.push(e.message)); (p as Page & { erreurs: string[] }).erreurs = erreurs;
  await p.goto(b.url); await passerLaPorte(p, prenom); return p;
}
export async function converser(p: Page) { await p.locator('.rond').click(); await p.locator('.conv').waitFor(); }
export async function ecrire(p: Page, texte: string) { await p.locator('.conv textarea').fill(texte); await p.getByRole('button', { name: 'Envoyer', exact: true }).click(); }
/** Attendre qu'une chose devienne vraie, sans jamais attendre plus qu'il ne faut. */
export async function bientot<T>(lire: () => Promise<T> | T, vrai: (x: T) => boolean, quoi: string, ms = 12_000): Promise<T> {
  const fin = Date.now() + ms; let x = await lire();
  while (!vrai(x)) { if (Date.now() > fin) throw new Error(`${quoi} : toujours ${JSON.stringify(x)}`); await new Promise((ok) => setTimeout(ok, 100)); x = await lire(); }
  return x;
}
/** La page part, puis revient, `ms` plus tard. */
export const revenirApres = (p: Page, ms: number) => p.evaluate((d) => {
  const cacher = (v: boolean) => { Object.defineProperty(document, 'hidden', { value: v, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, vrai = Date.now;
  cacher(true); Date.now = () => vrai() + d; cacher(false);
}, ms);
