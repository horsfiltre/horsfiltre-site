// Regroupe PostHog (version épinglée) et ses réglages dans deux fichiers servis par notre site : aucun script d'un autre serveur.
//   npm run construire:mesure
import { build } from 'esbuild';
import { pathToFileURL } from 'node:url';

export const FICHIERS = { 'public/assets/js/posthog.js': 'mesure/source.js', 'public/assets/js/posthog-accord.js': 'mesure/source-accord.js' };
export async function construire(entree) {
  const r = await build({ entryPoints: [entree], bundle: true, minify: true, format: 'iife', target: 'es2020', legalComments: 'none', write: false });
  return r.outputFiles[0].text;
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { writeFileSync } = await import('node:fs');
  const { brotliCompressSync } = await import('node:zlib');
  for (const [sortie, entree] of Object.entries(FICHIERS)) {
    const code = await construire(entree);
    writeFileSync(sortie, code);
    console.log(`${sortie} : ${Math.round(code.length / 1024)} Ko, ${Math.round(brotliCompressSync(code).length / 1024)} Ko compressés`);
  }
}
