// Aucune donnée d'essai ne part en ligne : ni candidat inventé, ni compte ou adresse d'essai. Les tests, eux, peuvent en avoir.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';

const RACINE = new URL('../..', import.meta.url).pathname;
const IGNORE = /(^|\/)(test|node_modules|pdf|film|fonts|\.terraform)(\/|$)/, TEXTE = /\.(html|css|js|mjs|mts|json|tf|tfvars|txt|xml|svg)$/;
const ESSAI = /\bLina\b|Marie-Charlotte|Maison Verne|Atelier Nord|Festival Lumen|Studio Loire|Groupe Delta|Ateliers du Port|Élan (?:&|&amp;) Fils|Boutique Exemple|Association Exemple|lina@|01ESSA1|horsfiltre-essai|execute-api\.eu-west-3\.amazonaws\.com\/v1|\b(?:suh29nid58|ij4vimyma9)\b/;
const lire = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => { const f = join(d, e.name), r = relative(RACINE, f); return IGNORE.test(r) ? [] : e.isDirectory() ? lire(f) : TEXTE.test(r) ? [f] : []; });

test('rien d’essai dans ce qui part en ligne', () => {
  const fichiers = ['public', 'admin', 'coulisses', 'api/src', 'infra'].flatMap((d) => lire(join(RACINE, d)));
  assert.ok(fichiers.length > 60, `trop peu de fichiers lus : ${fichiers.length}`);
  const fautes = fichiers.flatMap((f) => { const m = readFileSync(f, 'utf8').match(ESSAI); return m ? [`${relative(RACINE, f)} : ${m[0]}`] : []; });
  assert.deepEqual(fautes, []);
});
