// Copie le lecteur de PDF (version épinglée) dans les Coulisses et l'administration : aucun script d'un autre serveur.
//   npm run construire:pdf
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const source = join(dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json')), 'legacy/build');
export const FICHIERS = Object.fromEntries(['coulisses', 'admin'].flatMap((d) => [[`${d}/js/pdf/pdf.js`, 'pdf.min.mjs'], [`${d}/js/pdf/pdf.worker.js`, 'pdf.worker.min.mjs']]));
export const lire = (nom) => readFileSync(join(source, nom), 'utf8').replace(/\n\/\/# sourceMappingURL=.*\s*$/, '\n');
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) for (const [sortie, nom] of Object.entries(FICHIERS)) writeFileSync(sortie, lire(nom));
