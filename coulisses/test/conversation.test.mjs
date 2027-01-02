import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import test from 'node:test';
import { MONDES, chercherEmojis, enBref, minutes, onde, poids, heureDe, jourDe, morceaux, ranger, seuls, suggestions } from '../js/conversation.js';
import { EMOJIS } from '../js/emojis.js';
import { createHash } from 'node:crypto';
import { lireResultat } from '../js/banque.js';
import { sansLieu } from '../js/video.js';
import { cadre, decoupee } from '../js/stickers.js';

const EMPREINTES = {
  'ort.mjs': 'cace3b98bee45c1c40ed04e07b984fb66012acacb702e6aecd9008239bf35e99',
  'ort.wasm': '45eaee27761ad883742a8d4b8fce1538d60ce43b51adf1726fafccc59b8c1a15',
  'detoure.onnx': '309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8',
};
const lire = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
test('conversation : l’administration et le téléphone partagent exactement le même écran', () => {
  for (const f of ['js/conversation.js', 'js/emojis.js', 'js/stickers.js', 'js/banque.js', 'js/video.js', 'conversation.css']) assert.equal(lire(`../${f}`), lire(`../../admin/${f}`), f);
});
test('un message fait d’emojis seulement s’affiche en grand', () => {
  for (const [t, n] of [['😂', 1], ['😮‍💨💪', 2], ['👍🏽', 1], ['🇫🇷', 1], ['❤️ 🔥', 2], ['😂😂😂😂😂', 0], ['ok 😂', 0], ['12', 0], ['', 0]]) assert.equal(seuls(t), n, t);
});
test('les emojis se trouvent en français, sans accent, et en argot', () => {
  assert.equal(chercherEmojis(EMOJIS, 'mdr')[0], '😂'); assert.ok(chercherEmojis(EMOJIS, 'cafe').includes('☕️') || chercherEmojis(EMOJIS, 'café').includes('☕')); assert.deepEqual(chercherEmojis(EMOJIS, 'zzzzqq'), []);
  assert.ok(suggestions('Je suis trop stressé').length); assert.deepEqual(suggestions('ok'), []);
});
test('un lien se touche seulement s’il est en https, et la ponctuation reste dehors', () => {
  assert.deepEqual(morceaux('Voir https://exemple.fr/a. Merci'), [{ texte: 'Voir ' }, { texte: 'https://exemple.fr/a', lien: 'https://exemple.fr/a' }, { texte: '.' }, { texte: ' Merci' }]);
  for (const t of ['javascript:alert(1)', 'http://exemple.fr', 'https://banque.fr@exemple.fr']) assert.ok(morceaux(t).every((x) => !x.lien), t);
});
test('ce qui attend le réseau se range après, et disparaît une fois arrivé', () => {
  const le = '2027-01-01T10:00:00.000Z', recus = [{ id: `${le}-abcdefgh`, de: 'candidat', texte: 'A', le }], attente = [{ envoi: 'abcdefgh', texte: 'A', le }, { envoi: 'ijklmnop', texte: 'B', le }];
  assert.deepEqual(ranger(recus, attente, 'candidat').map((m) => m.texte), ['A', 'B']);
});
test('les jours et les heures sont ceux de Paris', () => {
  const n = new Date('2027-01-01T23:30:00Z');
  assert.equal(heureDe('2027-01-01T22:05:00Z'), '23\u00a0h\u00a005'); assert.equal(jourDe('2027-01-01T23:10:00Z', n), 'Aujourd’hui'); assert.equal(jourDe('2027-01-01T22:10:00Z', n), 'Hier'); assert.match(jourDe('2026-12-01T12:00:00Z', n), /^Mardi 1er décembre$/);
});
test('mondes : le blanc se lit sur chaque bulle, les images sont là des deux côtés, et restent légères', () => {
  const lum = (x) => { const [r, v, b] = [1, 3, 5].map((i) => parseInt(x.slice(i, i + 2), 16) / 255).map((c) => (c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4)); return .2126 * r + .7152 * v + .0722 * b; };
  for (const [id, [nom, ...couleurs]] of Object.entries(MONDES)) {
    for (const c of couleurs) assert.ok(1.05 / (lum(c) + .05) >= 4.5, `${nom} ${c}`);
    for (const [f, max] of [[`${id}.webp`, 130_000], [`${id}-petit.webp`, 16_000]]) { const u = (d) => new URL(`../../${d}/mondes/${f}`, import.meta.url); assert.ok(statSync(u('coulisses')).size < max, `${f} ${statSync(u('coulisses')).size}`); assert.ok(readFileSync(u('coulisses')).equals(readFileSync(u('admin')))); }
  }
});
test('pièces : l’onde a toujours la même longueur, et un fichier se dit en quelques mots', () => {
  for (const l of [[], [.1], Array(7).fill(.2), Array.from({ length: 900 }, (_, i) => i / 900)]) { const o = onde(l); assert.equal(o.length, 40); assert.ok(o.every((x) => x >= 8 && x <= 100)); }
  assert.deepEqual([minutes(9), minutes(75.6)], ['0:09', '1:15']); assert.deepEqual([poids(300), poids(1_450_000)], ['1\u00a0Ko', '1,5\u00a0Mo'.replace('1,5', (1.45).toFixed(1).replace('.', ','))]);
  assert.deepEqual([enBref({ piece: { nature: 'voix', duree: 9 } }), enBref({ piece: { nature: 'photo' } }), enBref({ piece: { nature: 'sticker' } }), enBref({ piece: { nature: 'document', nom: 'CV.pdf' } }), enBref({ supprime: true }), enBref({ texte: 'Oui' })], ['Vocal, 0:09', 'Photo', 'Sticker', 'CV.pdf', 'Message supprimé', 'Oui']);
});
test('stickers : la boîte colle au sujet, et un fond déjà parti se reconnaît', () => {
  const d = new Uint8ClampedArray(10 * 10 * 4); for (const [x, y] of [[2, 3], [6, 7]]) d[(y * 10 + x) * 4 + 3] = 255;
  assert.deepEqual(cadre(d, 10, 10), { x: 2, y: 3, l: 5, h: 5 }); assert.equal(cadre(new Uint8ClampedArray(400), 10, 10), null);
  assert.equal(decoupee(d), true); assert.equal(decoupee(new Uint8ClampedArray(400).fill(255)), false);
});
test('stickers : le moteur de découpe est exactement celui dont on connaît l’origine', () => {
  for (const [f, e] of Object.entries(EMPREINTES)) assert.equal(createHash('sha256').update(readFileSync(new URL(`../detourage/1/${f}`, import.meta.url))).digest('hex'), e, f);
});
test('vidéos : le lieu et l’appareil disparaissent, l’image et le son ne bougent pas', async () => {
  const boite = (nom, ...c) => { const d = Buffer.concat(c.map((x) => Buffer.from(x))), t = Buffer.alloc(8); t.writeUInt32BE(d.length + 8); t.write(nom, 4, 'latin1'); return Buffer.concat([t, d]); };
  const lieu = '+48.7900+002.3600/', avant = Buffer.concat([boite('ftyp', 'qt  '), boite('mdat', 'udta dans l’image, à laisser'), boite('moov', boite('mvhd', 'a'), boite('trak', boite('tkhd', 'b'), boite('udta', lieu)), boite('meta', lieu)), boite('uuid', lieu)]);
  const apres = Buffer.from(await (await sansLieu(new Blob([avant]))).arrayBuffer());
  assert.equal(apres.length, avant.length); assert.equal(apres.toString('latin1').split('free').length - 1, 3); assert.ok(apres.includes('udta dans l’image')); assert.ok(!/(udta|meta|uuid)/.test(apres.toString('latin1').replace('udta dans', '')));
  for (const x of [Buffer.from('pas une vidéo du tout'), Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 1]), avant.subarray(0, 50), Buffer.alloc(0)]) assert.deepEqual(Buffer.from(await (await sansLieu(new Blob([x]))).arrayBuffer()), x);
});
test('banque : on prend la bonne taille, et une publicité ou un format inconnu ne casse rien', () => {
  const f = (n, l) => ({ [n]: { webp: { url: `https://static.klipy.com/${n}.webp`, width: l, height: l } } }), x = { slug: 'a', title: 'Bravo', type: 'sticker', file: { ...f('hd', 498), ...f('md', 320), ...f('sm', 160), ...f('xs', 90) } };
  const r = lireResultat(x, 'stickers'); assert.match(r.url, /md/); assert.match(r.vue, /sm/); assert.equal(r.l, 320);
  const c = lireResultat({ slug: 'b', title: 'x', file: { mp4: 'https://static.klipy.com/b.mp4', webp: 'https://static.klipy.com/b.webp' }, file_meta: { mp4: { width: 640, height: 360 } } }, 'clips'); assert.deepEqual([c.l, c.h], [640, 360]);
  for (const y of [null, {}, { type: 'ad', slug: 'p', file: {} }, { slug: 'z', file: {} }, { slug: 'z', file: { hd: null } }]) assert.equal(lireResultat(y, 'gifs'), null);
});
