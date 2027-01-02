import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { configurationPubliee, politiqueSecurite, remplacerPolitique, validerConfiguration } from '../../scripts/coulisses-construction.mjs';
import { BANQUE, LIMITE_OCTETS, adressesEtrangeres, blocs, publiable, referencesManquantes } from '../../scripts/construction-commune.mjs';
import { portePerimee } from '../js/acces.js';

const lire = (f) => readFileSync(f, 'utf8'), json = (f) => JSON.parse(lire(f)), PROD = () => json('coulisses/config.production.json');
const erreurDe = (c) => { try { validerConfiguration(c); return null; } catch (e) { return e.message; } };
const directive = (p, nom) => p.split('; ').find((d) => d.startsWith(`${nom} `)).split(' ').slice(1);
const temporaire = () => mkdtempSync(join(tmpdir(), 'coulisses-'));
const construire = (...args) => { const dossier = join(temporaire(), 'sortie'), r = spawnSync(process.execPath, ['scripts/construire-coulisses.mjs', '--environnement', 'production', '--sortie', dossier, ...args], { encoding: 'utf8' }); return { dossier, ...r }; };
const tous = (d) => readdirSync(d, { recursive: true }).map(String).filter((f) => statSync(join(d, f)).isFile()).map((f) => f.replaceAll('\\', '/'));

test('configuration : celle du dépôt est valide, et parle à la même API et au même coffre que l’administration', () => {
  assert.equal(erreurDe(PROD()), null);
  const { api, coffre } = json('admin/config.production.json');
  assert.deepEqual(PROD(), { api, coffre });
  const compte = lire('.github/workflows/infrastructure.yml').match(/arn:aws:iam::(\d{12}):role/)[1];
  assert.ok(coffre.includes(`-${compte}.`), 'le coffre est dans le compte où l’infrastructure se déploie');
  assert.deepEqual(configurationPubliee(PROD()), { api }); // le navigateur ne reçoit que ce qu'il lit
});

test('configuration : chaque mauvaise valeur est refusée', () => {
  for (const api of ['http://api.horsfiltre.fr', 'https://api.horsfiltre.fr/', 'https://api.horsfiltre.fr.pirate.example', 'https://abc.execute-api.eu-west-3.amazonaws.com', 'https://preprod.horsfiltre.fr', '', 42, 'https://api.horsfiltre.fr; script-src *']) assert.ok(erreurDe({ ...PROD(), api }), JSON.stringify(api));
  for (const coffre of [undefined, '', 'https://*.s3.eu-west-3.amazonaws.com', 'https://s3.eu-west-3.amazonaws.com', 'https://horsfiltre-coffre-452473973922.s3.amazonaws.com', 'https://horsfiltre-preprod-coffre-452473973922.s3.eu-west-3.amazonaws.com', `${PROD().coffre}/`]) assert.ok(erreurDe({ ...PROD(), coffre }), JSON.stringify(coffre));
  assert.match(erreurDe({ ...PROD(), secret: 'x' }), /inconnue/); assert.match(erreurDe(null), /objet/); assert.match(erreurDe({ api: PROD().api }), /coffre/);
});

test('coffre : l’adresse de la configuration est exactement celle que signe le kit AWS, pour envoyer et pour lire', async () => {
  const s3 = new S3Client({ region: 'eu-west-3', credentials: { accessKeyId: 'AKIAESSAI', secretAccessKey: 'essai' } }), Bucket = new URL(PROD().coffre).hostname.split('.')[0];
  const envoi = await createPresignedPost(s3, { Bucket, Key: 'depot/x', Expires: 60 }), lecture = await getSignedUrl(s3, new GetObjectCommand({ Bucket, Key: 'photo/x' }), { expiresIn: 60 });
  assert.equal(new URL(envoi.url).origin, PROD().coffre); assert.equal(new URL(lecture).origin, PROD().coffre);
});

test('politique : au plus juste, chaque adresse à sa place', () => {
  const p = politiqueSecurite(PROD()), { api, coffre } = PROD();
  assert.deepEqual(directive(p, 'connect-src'), ["'self'", api, coffre, 'https://api.klipy.com']);
  assert.deepEqual(directive(p, 'img-src'), ["'self'", 'data:', 'blob:', coffre, 'https://*.klipy.com']);
  assert.deepEqual(directive(p, 'media-src'), ['blob:', coffre, 'https://*.klipy.com']);
  for (const d of ['script-src', 'style-src', 'font-src', 'worker-src', 'manifest-src']) assert.deepEqual(directive(p, d), ["'self'"], d);
  for (const d of ['default-src', 'form-action', 'base-uri', 'object-src', 'frame-ancestors']) assert.deepEqual(directive(p, d), ["'none'"], d);
  assert.doesNotMatch(p, /unsafe|http:/);
  assert.equal(new URL(lire('coulisses/js/banque.js').match(/ADRESSE = '([^']+)'/)[1]).origin, BANQUE.api, 'la banque appelée est celle qui est permise');
});

test('en-têtes : le fichier du dépôt et la version fabriquée ne divergent pas', () => assert.equal(remplacerPolitique(lire('coulisses/_headers'), PROD()), lire('coulisses/_headers')));

test('en-têtes : le détourage retire la politique générale avant d’écrire la sienne, et lui seul peut lancer du wasm', () => {
  for (const f of ['coulisses/_headers', 'admin/_headers']) {
    const b = blocs(lire(f)); assert.deepEqual(b.map((x) => x.motif), ['/*', '/detourage/*'], f);
    const l = b[1].lignes.map((x) => x.texte), avant = (a, c) => l.indexOf(a) >= 0 && l.indexOf(a) < l.findIndex((x) => x.startsWith(c));
    assert.ok(avant('! Content-Security-Policy', 'Content-Security-Policy:') && avant('! Cache-Control', 'Cache-Control:'), f);
    assert.match(l.join('\n'), /script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'/); assert.ok(l.includes('Cache-Control: public, max-age=31536000, immutable'));
    assert.doesNotMatch(b[0].lignes.map((x) => x.texte).join('\n'), /wasm/, f);
  }
  const sans = lire('coulisses/_headers').replace('  ! Content-Security-Policy\n', '');
  assert.throws(() => remplacerPolitique(sans, PROD()), /doit retirer la politique générale/);
  assert.throws(() => remplacerPolitique(`/*\n  Content-Security-Policy: x\n  X: ${'a'.repeat(2000)}`, PROD()), /2 000/);
});

test('en-têtes : le micro pour la page, rien d’autre ; fermées aux moteurs de recherche ; HTTPS imposé par paliers', () => {
  const palier = (t) => Number(t.match(/Strict-Transport-Security: max-age=(\d+)/)[1]), site = palier(lire('public/_headers'));
  for (const f of ['coulisses/_headers', 'admin/_headers']) {
    const t = lire(f), droits = t.match(/Permissions-Policy: (.+)/)[1].split(', ');
    assert.deepEqual(droits.filter((d) => !d.endsWith('=()')), ['microphone=(self)'], f);
    for (const d of ['camera', 'geolocation', 'payment', 'usb']) assert.ok(droits.includes(`${d}=()`), `${f} ${d}`);
    for (const l of ['X-Content-Type-Options: nosniff', 'X-Frame-Options: DENY', 'Referrer-Policy: no-referrer', 'Cross-Origin-Opener-Policy: same-origin', 'Cross-Origin-Resource-Policy: same-origin', 'X-Robots-Tag: noindex, nofollow', '! Access-Control-Allow-Origin']) assert.ok(t.includes(`\n  ${l}\n`), `${f} ${l}`);
    assert.ok([86_400, 604_800, 2_592_000, 15_552_000].includes(palier(t)) && palier(t) <= site, `${f} : un palier connu, jamais devant le site public`);
    assert.doesNotMatch(t, /preload|includeSubDomains/);
  }
});

test('script : la production est complète, et ne contient que ce qui sert au navigateur', () => {
  const r = construire();
  try {
    assert.equal(r.status, 0, r.stderr);
    const f = tous(r.dossier);
    for (const x of ['index.html', '404.html', 'sw.js', 'manifeste.webmanifest', '_headers', 'config.json', 'js/main.js', 'js/acces.js', 'modules/messages/vue.js', 'fonts/geist.woff2', 'detourage/1/ort.wasm', 'detourage/1/detoure.onnx']) assert.ok(f.includes(x), x);
    assert.deepEqual(f.filter((x) => /test|\.md$|config\.production|\.map$/.test(x)), []);
    assert.deepEqual(json(join(r.dossier, 'config.json')), { api: 'https://api.horsfiltre.fr' });
    for (const x of f) { assert.ok(statSync(join(r.dossier, x)).size < LIMITE_OCTETS, x); const t = lire(join(r.dossier, x)); for (const mot of ['localhost', '127.0.0.1', 'preprod', 'execute-api', 'pf1k43c6r3', 'exemple.fr']) assert.ok(!t.includes(mot), `« ${mot} » dans ${x}`); }
  } finally { rmSync(join(r.dossier, '..'), { recursive: true, force: true }); }
});

test('script : ce que la production doit refuser est refusé, et rien ne reste à publier', () => {
  const cas = {
    'une trace du poste': [(d) => appendFileSync(join(d, 'js/main.js'), '\n// http://localhost:8791\n'), /localhost.*js\/main\.js/],
    'une donnée d’essai': [(d) => appendFileSync(join(d, 'js/mots.js'), "\n// lina@exemple.fr\n"), /exemple\.fr.*js\/mots\.js/],
    'un seau d’un autre compte': [(d) => appendFileSync(join(d, 'js/mots.js'), '\n// https://horsfiltre-coffre-111111111111.s3.eu-west-3.amazonaws.com\n'), /111111111111.*js\/mots\.js/],
    'un fichier inconnu à la racine': [(d) => writeFileSync(join(d, 'notes.txt'), 'x'), /notes\.txt/],
    'une sorte de fichier inconnue': [(d) => writeFileSync(join(d, 'js/main.js.map'), '{}'), /main\.js\.map/],
    'un fichier qui manque': [(d) => rmSync(join(d, 'js/video.js')), /js\/video\.js/],
    'un fichier trop lourd': [(d) => writeFileSync(join(d, 'mondes/lourd.webp'), Buffer.alloc(LIMITE_OCTETS + 1)), /25 Mo/],
  };
  for (const [nom, [abimer, motif]] of Object.entries(cas)) {
    const d = temporaire(); cpSync('coulisses', d, { recursive: true }); abimer(d);
    const r = construire('--source', d);
    try { assert.notEqual(r.status, 0, nom); assert.match(r.stderr, motif, nom); assert.ok(!existsSync(r.dossier), `${nom} : rien à publier`); } finally { rmSync(d, { recursive: true, force: true }); }
  }
  assert.notEqual(spawnSync(process.execPath, ['scripts/construire-coulisses.mjs']).status, 0, 'sans environnement');
});

test('contrôles : références, sortes de fichiers et adresses étrangères', () => {
  const t = [{ chemin: 'js/a.js', texte: "import './b.js'; const x = () => import('../c.js'); new Worker('/d/e.js');" }, { chemin: 's.css', texte: 'a{mask:url(/f.svg)}b{background:url(data:x)}' }];
  assert.deepEqual(referencesManquantes(t, ['js/b.js']).map((x) => x.absent), ['c.js', 'd/e.js', 'f.svg']);
  assert.deepEqual(['a.js', '.env', 'x/.DS_Store', 'lire.md', 'js/pdf/LICENSE', 'cle.pem', '_headers'].filter(publiable), ['a.js', 'js/pdf/LICENSE', '_headers']);
  assert.deepEqual(adressesEtrangeres([{ chemin: 'a', texte: `${PROD().coffre}/x https://autre.auth.eu-west-3.amazoncognito.com` }], [PROD().coffre]).map((x) => x.interdit), ['autre.auth.eu-west-3.amazoncognito.com']);
});

test('porte : le manifeste voyage avec le passage de Cloudflare Access, et le téléphone ne garde jamais la porte elle-même', () => {
  for (const d of ['coulisses', 'admin']) assert.match(lire(`${d}/index.html`), /<link rel="manifest" href="\/manifeste\.webmanifest" crossorigin="use-credentials">/, d);
  assert.match(lire('coulisses/sw.js'), /startsWith\('\/cdn-cgi\/'\)/); assert.match(lire('coulisses/sw.js'), /r\.ok && !r\.redirected/);
  assert.equal(lire('coulisses/js/acces.js'), lire('admin/js/acces.js'));
});
test('porte : un passage expiré se reconnaît, et une panne de réseau n’en est pas un', async () => {
  for (const [r, attendu] of [[{ type: 'opaqueredirect', status: 0 }, true], [{ type: 'basic', status: 401 }, true], [{ type: 'basic', status: 403 }, true], [{ type: 'basic', status: 200 }, false], [{ type: 'basic', status: 500 }, false]]) assert.equal(await portePerimee(async () => r), attendu, JSON.stringify(r));
  assert.equal(await portePerimee(async () => { throw new TypeError('réseau'); }), false);
});

test('pipeline : aucune étape qui publie Les Coulisses ne se passe de la variable, ni de la porte', () => {
  const t = lire('.github/workflows/pipeline.yml'), etapes = t.slice(t.indexOf('\n  deploy:')).split(/\n      - /).filter((e) => /coulisses/i.test(e.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n')));
  assert.equal(etapes.length, 3);
  for (const e of etapes) assert.ok(e.includes("if: github.event_name == 'push' && vars.COULISSES_EN_LIGNE == 'oui'"), e.split('\n')[0]);
  assert.match(etapes[0], /cloudflareaccess/); assert.match(etapes.at(-1), /pages deploy dist\/coulisses/);
});
