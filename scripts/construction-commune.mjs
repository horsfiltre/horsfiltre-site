// Ce que l'administration et Les Coulisses ont en commun quand on les construit : la politique de sécurité de la messagerie,
// la liste de ce qui se publie, et les contrôles relus sur le résultat. Fonctions pures, sans accès au disque.
import { posix, sep } from 'node:path';

/** Un chemin avec des barres obliques, quel que soit le système : les messages et les comparaisons ne dépendent pas de Windows. */
export const versPosix = (chemin, separateur = sep) => chemin.split(separateur).join('/');

// Une origine, et rien d'autre : pas de chemin, pas de barre finale, pas de port. C'est ce que la politique de sécurité attend.
export const ORIGINE_HTTPS = /^https:\/\/[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/i;
// L'adresse que le kit AWS signe pour un seau à Paris (envoi et lecture) : le nom du seau, puis la région. Jamais un joker.
const COFFRE = /^https:\/\/horsfiltre-coffre-\d{12}\.s3\.eu-west-3\.amazonaws\.com$/;
/** La banque de GIF : ses résultats viennent de l'une, ses images et ses vidéos de sous-domaines qu'elle choisit. */
export const BANQUE = { api: 'https://api.klipy.com', medias: 'https://*.klipy.com' };

/** Les contrôles de forme communs : un objet, toutes les clés, aucune en trop. */
export function verifierCles(config, cles, facultatives = []) {
  if (typeof config !== 'object' || config === null || Array.isArray(config)) throw new Error('La configuration doit être un objet.');
  const manquantes = cles.filter((k) => !(k in config));
  if (manquantes.length) throw new Error(`Configuration incomplète, clé(s) manquante(s) : ${manquantes.join(', ')}.`);
  const inconnues = Object.keys(config).filter((k) => !cles.includes(k) && !facultatives.includes(k));
  if (inconnues.length) throw new Error(`Clé(s) inconnue(s) : ${inconnues.join(', ')} (une faute de frappe, probablement).`);
}
export function verifierOrigine(config, cle) {
  if (typeof config[cle] !== 'string' || !ORIGINE_HTTPS.test(config[cle])) throw new Error(`« ${cle} » doit être une origine https sans chemin ni barre finale, par exemple https://exemple.fr (reçu : ${JSON.stringify(config[cle])}).`);
}
export function verifierApiProduction(api) {
  const hote = new URL(api).hostname;
  if (!hote.endsWith('.horsfiltre.fr')) throw new Error(`En production, l'API doit être sur un nom de domaine de horsfiltre.fr (reçu : ${hote}).`);
  if (hote.includes('execute-api')) throw new Error("En production, l'API ne doit pas être appelée par l'adresse d'API Gateway : elle est fermée.");
  if (/preprod/i.test(api)) throw new Error('En production, aucune adresse de préproduction.');
}
export function verifierCoffre(coffre) {
  if (typeof coffre !== 'string' || !COFFRE.test(coffre)) throw new Error(`« coffre » doit être l'adresse exacte du seau, https://horsfiltre-coffre-<compte>.s3.eu-west-3.amazonaws.com (reçu : ${JSON.stringify(coffre)}).`);
}

/**
 * La politique d'une page qui porte la messagerie. Chaque adresse a sa raison : l'API, le coffre (envoyer, puis voir et écouter), la
 * banque de GIF. `data:` et `blob:` ne servent qu'aux images et aux sons que la page fabrique elle-même.
 */
export function politiqueMessagerie({ api, cognito, coffre }) {
  const serre = (...sources) => sources.filter(Boolean).join(' ');
  return [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self'",
    serre("img-src 'self' data: blob:", coffre, BANQUE.medias),
    serre('media-src blob:', coffre, BANQUE.medias),
    "font-src 'self'",
    serre("connect-src 'self'", api, cognito, coffre, BANQUE.api),
    "manifest-src 'self'",
    "worker-src 'self'",
    "form-action 'none'",
    "base-uri 'none'",
    "object-src 'none'",
    "frame-ancestors 'none'",
  ].join('; ');
}

/** Les blocs d'un fichier _headers, tels que Cloudflare Pages les lit : un motif, puis ses lignes en retrait. */
export function blocs(texte) {
  const sortie = [];
  for (const [n, l] of texte.split('\n').entries()) {
    if (!l.trim() || l.trim().startsWith('#')) continue;
    if (/^\S/.test(l)) sortie.push({ motif: l.trim(), lignes: [] });
    else if (sortie.length) sortie.at(-1).lignes.push({ n, texte: l.trim() });
  }
  return sortie;
}
const POLITIQUE = 'Content-Security-Policy';

/**
 * Remplace la politique du bloc général, et seulement elle. Les règles de _headers s'ajoutent : deux politiques reçues ensemble se
 * croisent, et la plus stricte gagne. Un autre bloc ne peut donc en porter une que s'il retire d'abord la générale (« ! »).
 */
export function remplacerPolitique(texteEntetes, politique) {
  const lignes = texteEntetes.split('\n'), tous = blocs(texteEntetes), de = (b) => b.lignes.filter((l) => l.texte.startsWith(`${POLITIQUE}:`));
  const generaux = tous.filter((b) => b.motif === '/*').flatMap(de);
  if (generaux.length !== 1) throw new Error(`Le fichier d'en-têtes doit contenir exactement une ligne Content-Security-Policy pour « /* » (trouvé : ${generaux.length}).`);
  for (const b of tous.filter((x) => x.motif !== '/*')) {
    const siennes = de(b); if (!siennes.length) continue;
    if (siennes.length > 1) throw new Error(`« ${b.motif} » doit contenir exactement une ligne Content-Security-Policy (trouvé : ${siennes.length}).`);
    if (!b.lignes.some((l) => l.texte === `! ${POLITIQUE}` && l.n < siennes[0].n)) throw new Error(`« ${b.motif} » doit retirer la politique générale (« ! ${POLITIQUE} ») avant d'écrire la sienne.`);
  }
  lignes[generaux[0].n] = `  ${POLITIQUE}: ${politique}`;
  // Cloudflare ignore sans rien dire une ligne de plus de 2 000 caractères : la page partirait sans cet en-tête.
  if (lignes.some((l) => l.length > 2000)) throw new Error("Une ligne d'en-tête dépasse 2 000 caractères : Cloudflare l'ignorerait.");
  return lignes.join('\n');
}

// -------------------------------------------------------------------------------------------- ce qui se publie

/** Les seules sortes de fichiers qui se publient. Une sorte nouvelle se décide ici, elle ne part pas par accident. */
const PUBLIABLES = new Set(['.html', '.css', '.js', '.mjs', '.json', '.webmanifest', '.svg', '.png', '.ico', '.webp', '.woff2', '.wasm', '.onnx']);
const LICENCES = new Set(['LICENSE', 'LICENCES-POLICES.txt']);
/** La documentation reste dans le dépôt ; les licences, elles, accompagnent ce qu'elles couvrent. */
export const aCopier = (nom) => !nom.endsWith('.md');
export const publiable = (chemin) => { const nom = posix.basename(chemin); return chemin === '_headers' || LICENCES.has(nom) || (!nom.startsWith('.') && PUBLIABLES.has(posix.extname(nom))); };
/** La limite de Cloudflare Pages, par fichier. */
export const LIMITE_OCTETS = 25 * 1024 * 1024;

/** Ce que la production ne doit jamais contenir, où que ce soit dans l'interface construite. */
export const INTERDITS_EN_PRODUCTION = ['localhost', '127.0.0.1', 'preprod', 'execute-api', 'pf1k43c6r3'];
/** Les adresses des candidats et des offres inventés pour les essais. */
export const DONNEES_D_ESSAI = ['exemple.fr', 'exemple.com', 'example.com'];

/**
 * Cherche ces mots dans le contenu de l'interface construite. `contenus` : [{ chemin, texte }]. Rend chaque trouvaille, avec un
 * chemin en barres obliques : le message est le même sous Windows et sous Linux. `separateur` ne sert qu'aux essais.
 */
export function interditsTrouves(contenus, separateur = sep, mots = INTERDITS_EN_PRODUCTION) {
  return contenus.flatMap(({ chemin, texte }) => mots.filter((mot) => texte.includes(mot)).map((interdit) => ({ chemin: versPosix(chemin, separateur), interdit })));
}
/** Une adresse d'Amazon qui n'est pas dans la configuration : un seau, une API ou une page de connexion d'un autre compte. */
export function adressesEtrangeres(contenus, permises) {
  const connues = new Set(permises.filter(Boolean).map((o) => new URL(o).hostname));
  return contenus.flatMap(({ chemin, texte }) => [...new Set(texte.match(/[a-z0-9][a-z0-9.-]*\.(?:amazonaws|amazoncognito)\.com/gi) ?? [])].filter((a) => !connues.has(a)).map((interdit) => ({ chemin, interdit })));
}

/** Chaque fichier nommé par un autre existe-t-il ? `textes` : [{ chemin, texte }], `presents` : tous les chemins publiés. */
export function referencesManquantes(textes, presents) {
  const la = new Set(presents), sortie = [];
  for (const { chemin, texte } of textes) {
    const noms = [], vers = (x) => noms.push(x.startsWith('/') ? x.slice(1) : posix.join(posix.dirname(chemin), x));
    if (/\.m?js$/.test(chemin)) {
      for (const [, x] of texte.matchAll(/(?:\bfrom|\bimport|\bnew URL)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g)) vers(x);
      for (const [, x] of texte.matchAll(/['"](\/[\w./-]+\.(?:js|mjs|json|css|webp|png|svg|woff2))['"]/g)) vers(x);
    } else if (chemin.endsWith('.css')) { for (const [, x] of texte.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)) if (!x.startsWith('data:')) vers(x); }
    else if (chemin.endsWith('.html')) { for (const [, x] of texte.matchAll(/\s(?:href|src)="(\/[^"#]+)"/g)) vers(x); }
    else if (chemin.endsWith('.webmanifest')) { for (const i of JSON.parse(texte).icons ?? []) vers(i.src); }
    for (const n of new Set(noms)) if (!la.has(n)) sortie.push({ chemin, absent: n });
  }
  return sortie;
}
