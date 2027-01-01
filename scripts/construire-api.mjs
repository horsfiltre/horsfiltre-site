// Construit les archives des fonctions Lambda : dist/api.zip (l'API et ses tâches) et dist/surveillance.zip (la surveillance),
// chacune avec son code et ses dépendances dans un seul fichier.
//   npm.cmd run construire:api
// Terraform déploie ensuite ces archives (infra/terraform/environnements).
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { creerZip } from './zip.mjs';

const ARCHIVES = [
  { nom: 'api', entree: 'api/src/lambda.mts' },
  { nom: 'surveillance', entree: 'api/src/surveillance-lambda.mts' },
];

await mkdir('dist', { recursive: true });
for (const { nom, entree } of ARCHIVES) {
  const sortie = `dist/${nom}`;
  const resultat = await build({
    entryPoints: [entree],
    bundle: true,
    platform: 'node',
    target: 'node22',
    format: 'esm',
    outfile: `${sortie}/index.mjs`,
    // Certaines dépendances du kit AWS utilisent `require` : en module ES, il faut le recréer.
    banner: { js: "import { createRequire as __creerRequire } from 'node:module'; const require = __creerRequire(import.meta.url);" },
    legalComments: 'none',
    logLevel: 'warning',
    metafile: true,
  });

  const code = await readFile(`${sortie}/index.mjs`);
  const archive = creerZip([{ nom: 'index.mjs', contenu: code }]);
  await writeFile(`dist/${nom}.zip`, archive);

  const sources = Object.keys(resultat.metafile.inputs).filter((c) => !c.includes('node_modules'));
  console.log(`Fonction construite : dist/${nom}.zip`);
  console.log(`  code regroupé : ${(code.length / 1024).toFixed(0)} Ko  |  archive : ${(archive.length / 1024).toFixed(0)} Ko`);
  console.log(`  fichiers du dépôt inclus : ${sources.length}`);
  console.log(`  empreinte SHA-256 : ${createHash('sha256').update(archive).digest('hex')}`);
}
