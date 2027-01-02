// Construit l'interface d'administration pour un environnement, dans dist/admin (ou le dossier donné par --sortie).
//
//   node scripts/construire-admin.mjs --environnement production
//   node scripts/construire-admin.mjs --environnement preprod --sortie /tmp/essai
//
// Seul ce qui sert au navigateur est copié : ni les tests, ni la documentation, ni la configuration d'un autre environnement.
// La configuration et la politique de sécurité sont celles de l'environnement demandé. Le résultat est vérifié avant d'être rendu :
// en production, il ne doit contenir aucune trace de la préproduction ni du poste de développement.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { remplacerPolitique, validerConfiguration } from './admin-construction.mjs';
import { assembler, option, refuser } from './construction-disque.mjs';

const echec = refuser("de l'administration");
const environnement = option('--environnement');
if (!environnement) echec('indiquez --environnement production ou --environnement preprod.');
// --source : un autre dossier que admin/ (les essais y glissent ce que la production doit refuser).
const source = option('--source') ?? 'admin';
// --config : un autre fichier de configuration (les essais s'en servent pour vérifier que les refus refusent).
const fichierConfig = option('--config') ?? { production: join(source, 'config.production.json'), preprod: join(source, 'config.json') }[environnement];
if (!fichierConfig) echec(`environnement inconnu : « ${environnement} ».`);
const sortie = option('--sortie') ?? 'dist/admin';

let config, entetes;
try {
  config = validerConfiguration(JSON.parse(readFileSync(fichierConfig, 'utf8')), environnement);
} catch (e) {
  echec(`${fichierConfig} : ${e.message}`);
}
try { entetes = remplacerPolitique(readFileSync(join(source, '_headers'), 'utf8'), config); } catch (e) { echec(`_headers : ${e.message}`); }

const { fichiers } = assembler({
  source, sortie, config, entetes, echec,
  fichiers: ['index.html', '404.html', 'styles.css', 'conversation.css', 'sw.js', 'manifeste.webmanifest', 'icone-512.png', 'apple-touch-icon.png', 'favicon.ico', 'favicon.svg'],
  dossiers: ['js', 'fonts', 'objets', 'mondes'],
  gardes: ['test', 'README.md', 'package.json', 'config.json', 'config.production.json'],
  partages: { detourage: 'coulisses/detourage' }, // 16 Mo, un seul exemplaire dans le dépôt
  production: environnement === 'production', permises: [config.api, config.cognito, config.coffre],
});

console.log(`Administration construite pour « ${environnement} » : ${sortie}`);
console.log(`  fichiers : ${fichiers}`);
console.log(`  API : ${config.api}   connexion : ${config.cognito}   coffre : ${config.coffre ?? 'aucun'}`);
console.log('  politique : ces adresses, la banque de GIF, et rien d’autre');
