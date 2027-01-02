// Construit Les Coulisses pour la production, dans dist/coulisses (ou le dossier donné par --sortie).
//
//   node scripts/construire-coulisses.mjs --environnement production
//
// Les mêmes règles que l'administration : seul ce qui sert au navigateur est copié, la politique de sécurité vient de la
// configuration, et le résultat est relu avant d'être rendu. L'essai a sa propre construction, hors du dépôt.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { configurationPubliee, remplacerPolitique, validerConfiguration } from './coulisses-construction.mjs';
import { assembler, option, refuser } from './construction-disque.mjs';

const echec = refuser('des Coulisses');
if (option('--environnement') !== 'production') echec('indiquez --environnement production.');
// --source et --config ne servent qu'aux essais : ils y glissent ce que la production doit refuser.
const source = option('--source') ?? 'coulisses', fichierConfig = option('--config') ?? join(source, 'config.production.json'), sortie = option('--sortie') ?? 'dist/coulisses';

let config, entetes;
try { config = validerConfiguration(JSON.parse(readFileSync(fichierConfig, 'utf8'))); } catch (e) { echec(`${fichierConfig} : ${e.message}`); }
try { entetes = remplacerPolitique(readFileSync(join(source, '_headers'), 'utf8'), config); } catch (e) { echec(`_headers : ${e.message}`); }

const { fichiers, octets } = assembler({
  source, sortie, config: configurationPubliee(config), entetes, echec,
  fichiers: ['index.html', '404.html', 'styles.css', 'conversation.css', 'sw.js', 'manifeste.webmanifest', 'icone-512.png', 'apple-touch-icon.png', 'favicon.ico', 'favicon.svg', 'combine.svg', 'fleche.svg'],
  dossiers: ['js', 'modules', 'fonts', 'mondes', 'detourage'],
  gardes: ['test', 'README.md', 'config.json', 'config.production.json'],
  production: true, permises: [config.api, config.coffre],
});
console.log(`Les Coulisses construites pour la production : ${sortie}`);
console.log(`  fichiers : ${fichiers}, ${(octets / 1048576).toFixed(1)} Mo`);
console.log(`  API : ${config.api}   coffre : ${config.coffre}`);
console.log('  politique : ces adresses, la banque de GIF, et rien d’autre');
