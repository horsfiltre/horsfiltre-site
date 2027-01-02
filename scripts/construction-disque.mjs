// Assembler une interface à publier : copier ce qui sert au navigateur, et rien d'autre, puis relire ce qui a été écrit.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, relative } from 'node:path';
import { DONNEES_D_ESSAI, LIMITE_OCTETS, aCopier, adressesEtrangeres, interditsTrouves, publiable, referencesManquantes, versPosix } from './construction-commune.mjs';

// Le code des autres (le lecteur de PDF, le moteur de découpe) : ses chemins internes et ses exemples ne sont pas les nôtres.
const DES_AUTRES = /^(?:js\/pdf|detourage)\/.*(?<!ouvrier\.js)$/;

export const option = (nom) => { const i = process.argv.indexOf(nom); return i >= 0 ? process.argv[i + 1] : undefined; };
export const refuser = (quoi) => (message) => { console.error(`Construction ${quoi} refusée : ${message}`); process.exit(1); };

const lister = (dossier, d = dossier) => readdirSync(d).flatMap((nom) => { const c = join(d, nom); return statSync(c).isDirectory() ? lister(dossier, c) : [versPosix(relative(dossier, c))]; });

/**
 * `fichiers` et `dossiers` : ce qui se publie, à la racine. `gardes` : ce qui reste dans le dépôt. Un nom qui n'est dans aucune liste
 * arrête tout : sans cela, un fichier nouveau manquerait en production sans que personne ne le sache.
 * `partages` : des dossiers pris ailleurs, { nom: chemin }.
 */
export function assembler({ source, sortie, fichiers, dossiers, gardes, partages = {}, config, entetes, production, permises, echec }) {
  const inconnus = readdirSync(source).filter((n) => ![...fichiers, ...dossiers, ...gardes, '_headers'].includes(n));
  if (inconnus.length) echec(`${inconnus.join(', ')} : ni publié, ni gardé. Dites-le dans le script de construction.`);
  rmSync(sortie, { recursive: true, force: true });
  mkdirSync(sortie, { recursive: true });
  const abandonner = (message) => { rmSync(sortie, { recursive: true, force: true }); echec(message); }; // une construction refusée ne laisse rien qu'on puisse publier par mégarde
  const filtre = (c) => aCopier(basename(c));
  for (const f of fichiers) { if (!existsSync(join(source, f))) abandonner(`${f} est absent.`); cpSync(join(source, f), join(sortie, f)); }
  for (const [nom, d] of [...dossiers.map((x) => [x, join(source, x)]), ...Object.entries(partages)]) { if (!existsSync(d)) abandonner(`${nom}/ est absent.`); cpSync(d, join(sortie, nom), { recursive: true, filter: filtre }); }
  writeFileSync(join(sortie, 'config.json'), `${JSON.stringify(config, null, 2)}\n`);
  writeFileSync(join(sortie, '_headers'), entetes);

  // Le contrôle final : on relit ce qui a été écrit, on ne se fie pas à ce qu'on croit avoir écrit.
  const ecrits = lister(sortie), contenus = ecrits.map((chemin) => ({ chemin, texte: readFileSync(join(sortie, chemin), 'utf8') })), dire = (l) => l.map((t) => `« ${t.interdit ?? t.absent} » dans ${t.chemin}`).join(' ; ');
  const etranges = ecrits.filter((c) => !publiable(c)); if (etranges.length) abandonner(`${etranges.join(', ')} : cette sorte de fichier ne se publie pas.`);
  const lourds = ecrits.filter((c) => statSync(join(sortie, c)).size > LIMITE_OCTETS); if (lourds.length) abandonner(`${lourds.join(', ')} : plus de 25 Mo, Cloudflare Pages le refuserait.`);
  const notres = contenus.filter((c) => !DES_AUTRES.test(c.chemin));
  const absents = referencesManquantes(notres, ecrits); if (absents.length) abandonner(`${dire(absents)} : le fichier n'existe pas.`);
  if (production) {
    const trouves = [...interditsTrouves(contenus, '/'), ...interditsTrouves(notres, '/', DONNEES_D_ESSAI), ...adressesEtrangeres(contenus, permises)];
    if (trouves.length) abandonner(`${dire(trouves)} : la production ne doit pas le contenir.`);
  }
  return { fichiers: ecrits.length, octets: ecrits.reduce((s, c) => s + statSync(join(sortie, c)).size, 0) };
}
