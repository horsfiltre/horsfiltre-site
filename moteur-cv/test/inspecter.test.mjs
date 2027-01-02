// La dernière barrière : un PDF qui contient autre chose qu'une page et des liens ne sort pas du moteur.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deflateSync } from 'node:zlib';
import { inspecter } from '../src/inspecter.mjs';

const pdf = (catalogue, corps = '') => Buffer.from(`%PDF-1.5\n1 0 obj\n<</Type/Catalog/Pages 2 0 R${catalogue}>>\nendobj\n2 0 obj\n<</Type/Pages/Kids[3 0 R]/Count 1>>\nendobj\n3 0 obj\n<</Type/Page/Parent 2 0 R>>\nendobj\n${corps}trailer<</Root 1 0 R>>\n%%EOF\n`, 'latin1');
const flux = (texte, tete = '/Type/ObjStm/N 1/First 4/Filter/FlateDecode') => { const z = deflateSync(Buffer.from(texte, 'latin1')); return `9 0 obj\n<<${tete}/Length ${z.length}>>\nstream\n${z.toString('latin1')}\nendstream\nendobj\n`; };
const refuse = (nom, b, motif = /./) => { const r = inspecter(b); assert.equal(r.ok, false, `${nom} : accepté`); assert.match(r.raison, motif, nom); };

test('un PDF simple passe, avec un lien web', () => {
  assert.deepEqual(inspecter(pdf('')), { ok: true, pages: 1 });
  assert.equal(inspecter(pdf('', '4 0 obj\n<</Type/Annot/Subtype/Link/A<</S/URI/URI(https://example.org)>>>>\nendobj\n')).ok, true);
});

test('programme, lancement, pièce jointe, formulaire : refusés, même déguisés', () => {
  refuse('js', pdf('/OpenAction<</S/JavaScript/JS(x)>>')); refuse('js déguisé', pdf('/OpenAction<</S/J#61vaScript/#4aS(x)>>')); refuse('type indirect', pdf('/OpenAction<</S 7 0 R>>', '7 0 obj\n/Launch\nendobj\n'));
  refuse('dans un flux', pdf('', flux('7 0 <</S/JavaScript>>'))); refuse('sans type', pdf('', flux('7 0 <</S/JavaScript>>', '/N 1/First 4/Filter/FlateDecode'))); refuse('double filtre', pdf('', flux('7 0 <<>>', '/Type/ObjStm/N 1/First 4/Filter[/ASCIIHexDecode/FlateDecode]')));
  for (const x of ['/Names<</EmbeddedFiles 1 0 R>>', '/AcroForm<<>>', '/Encrypt 5 0 R', '/AA<<>>', '/X<</S/GoToR/F(x)>>', '/X<</S/Launch/F(x)>>']) refuse(x, pdf(x));
  refuse('après la fin', Buffer.concat([pdf(''), Buffer.from('<script>')])); refuse('longueur fausse', Buffer.from(pdf('', flux('a')).toString('latin1').replace(/Length \d+/, 'Length 3'), 'latin1'));
});

test('un lien écrit autrement qu’en clair est refusé', () => { for (const u of ['(javascript:x)', '(\\152avascript:x)', '<6a61>', '7 0 R']) refuse(u, pdf(`/A<</S/URI/URI${u}>>`), /lien/); });

test('la fenêtre du lecteur reste la sienne : ni plein écran, ni menus cachés', () => {
  for (const x of ['/PageMode/FullScreen', '/PageMode/Full#53creen', '/ViewerPreferences<</HideMenubar true>>', '/ViewerPreferences<</HideToolbar true>>', '/ViewerPreferences<</HideWindowUI true>>']) refuse(x, pdf(x), /FullScreen|Hide/);
  assert.equal(inspecter(pdf('/PageMode/UseOutlines')).ok, true);
});

test('seules les sortes d’objets d’un CV passent', () => { for (const x of ['/FileAttachment', '/Widget', '/Text', '/Stamp', '/3D', ' 7 0 R']) refuse(x, pdf('', `4 0 obj\n<</Type/Annot/Subtype${x}>>\nendobj\n`), /sorte/); });

test('une bombe ne se déplie ni chez nous, ni dans le téléphone du candidat', () => {
  const t = performance.now();
  refuse('objets', pdf('', flux('0'.repeat(30e6)))); refuse('page', pdf('', flux('0 0 m '.repeat(5e6), '/Filter/FlateDecode')), /lourd|illisible/); refuse('pages', pdf('', flux('0'.repeat(9e6), '/Filter/FlateDecode').repeat(3)), /lourd/);
  refuse('pages en nombre', pdf('', '5 0 obj\n<</Type/Page>>\nendobj\n'.repeat(6)), /pages/); assert.ok(performance.now() - t < 5_000);
});
