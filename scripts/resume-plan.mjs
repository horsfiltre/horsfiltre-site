// Résume un plan Terraform sans rien révéler : les journaux de ce dépôt sont publics. On n'affiche que l'adresse de chaque
// ressource, l'action prévue et, pour une modification, le nom des réglages qui changent : jamais une valeur. L'empreinte lie ce résumé au code exact : on n'applique que ce qui a été relu.
//   terraform show -json prod.tfplan | node scripts/resume-plan.mjs --commit <sha> [--attendu <empreinte>]
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const NOMS = { create: 'ajouter', update: 'modifier', delete: 'SUPPRIMER', read: 'lire' };

/** Les noms des réglages qui diffèrent, sans leurs valeurs. Une valeur connue seulement après application compte comme différente. */
function reglages(avant, apres, inconnu, chemin = '') {
  const objet = (v) => v !== null && typeof v === 'object';
  if (inconnu === true) return [chemin];
  if (!objet(avant) && !objet(apres)) return avant === apres ? [] : [chemin];
  const cles = new Set([avant, apres, inconnu].flatMap((v) => (objet(v) ? Object.keys(v) : [])));
  const trouves = [...cles].flatMap((c) => reglages(avant?.[c], apres?.[c], inconnu?.[c], /^\d+$/.test(c) ? chemin : [chemin, c].filter(Boolean).join('.')));
  return trouves.length || JSON.stringify(avant ?? null) === JSON.stringify(apres ?? null) ? [...new Set(trouves)].sort() : [chemin];
}

export function resumer(plan, commit) {
  const lignes = (plan.resource_changes ?? [])
    .map((r) => ({ adresse: r.address, actions: r.change.actions.filter((a) => a !== 'no-op' && a !== 'read'), change: r.change }))
    .filter((r) => r.actions.length)
    .map((r) => `${r.actions.map((a) => NOMS[a] ?? a).join(' puis ')} : ${r.adresse}${r.actions.includes('update') ? ` (${reglages(r.change.before, r.change.after, r.change.after_unknown).join(', ')})` : ''}`)
    .sort();
  const suppressions = lignes.filter((l) => l.includes('SUPPRIMER'));
  return { lignes, suppressions, empreinte: createHash('sha256').update([commit, ...lignes].join('\n')).digest('hex').slice(0, 16) };
}

/** Une raison de refuser, ou rien. Une suppression ne passe jamais par ce chemin : elle se fait à la main, après discussion. */
export function refus(resume, attendu) {
  if (resume.suppressions.length) return `Ce plan supprime quelque chose : ${resume.suppressions.join(' ; ')}`;
  if (attendu !== undefined && attendu !== resume.empreinte) return `Empreinte attendue ${attendu || '(vide)'}, obtenue ${resume.empreinte} : le plan a changé, il faut le relire`;
  return undefined;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const option = (nom) => { const i = process.argv.indexOf(nom); return i < 0 ? undefined : process.argv[i + 1] ?? ''; };
  const commit = option('--commit');
  if (!commit) throw new Error('--commit est obligatoire');
  let texte = '';
  for await (const morceau of process.stdin) texte += morceau;
  const resume = resumer(JSON.parse(texte), commit);
  console.log(`### Plan de la production\n\n${resume.lignes.length ? resume.lignes.map((l) => `- ${l}`).join('\n') : 'Rien à changer.'}\n\nEmpreinte : \`${resume.empreinte}\``);
  const raison = refus(resume, option('--attendu'));
  if (raison) { console.error(raison); process.exit(1); }
}
