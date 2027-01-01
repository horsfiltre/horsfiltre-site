// Les messages avec l'accompagnant : on écrit, ça part, et un réseau qui coupe n'envoie jamais deux fois.
import { h } from '../../js/dom.js';
import { calme, vibrer } from '../../js/gestes.js';
import { titre } from '../../js/pieces.js';
import { depuis, lHeure } from '../../js/mots.js';

const RELIRE_MS = 20_000;
export const signal = (ctx, d) => d.nouveaux;
export function affiches(ctx, d) {
  const dernier = d.messages.findLast((m) => m.de === 'equipe');
  return d.nouveaux && dernier ? [{ rang: 30, haut: `${ctx.moi.accompagnant} vous a écrit`, titre: d.nouveaux > 1 ? `${d.nouveaux} messages.` : 'Un message.', texte: dernier.texte.length > 90 ? `${dernier.texte.slice(0, 88).trimEnd()}…` : dernier.texte, bouton: 'Répondre', etoffe: 1, nom: 'Messages', geste: () => ouvrir(ctx, d) }] : [];
}
export const gestes = { ouvrir: (ctx, d) => ouvrir(ctx, d) };
const bulle = (m) => h('div', { class: `bulle${m.de === 'candidat' ? ' moi' : ''}` }, m.texte, h('time', { datetime: m.le }, `${depuis(m.le)}, ${lHeure(m.le)}`));

export function ouvrir(ctx, d) {
  const connus = new Set(), fil = h('div', { class: 'fils', role: 'log' }, titre(ctx.moi.accompagnant), h('p', { class: 'quand' }, 'Réponse dans la journée, en semaine.'));
  const poser = (m, bouge) => { if (connus.has(m.id)) return; connus.add(m.id); const b = bulle(m); fil.append(b); if (bouge) { if (!calme()) b.animate([{ transform: 'translateY(40px) scale(.94)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 460, easing: 'cubic-bezier(.16,1,.3,1)' }); b.scrollIntoView({ block: 'end', behavior: calme() ? 'instant' : 'smooth' }); } };
  d.messages.forEach((m) => poser(m));
  const champ = h('input', { placeholder: `Écrire à ${ctx.moi.accompagnant}`, 'aria-label': `Écrire à ${ctx.moi.accompagnant}`, maxlength: '4000', autocomplete: 'off', enterkeyhint: 'send' }), ok = h('button', { 'aria-label': 'Envoyer' }, h('i', { 'aria-hidden': 'true' }));
  champ.value = ctx.memoire.lire('brouillon') ?? '';
  champ.addEventListener('input', () => ctx.memoire.ecrire('brouillon', champ.value));
  let envoi = '';
  const envoyer = async (e) => {
    e.preventDefault();
    const texte = champ.value.trim(); if (!texte || ok.disabled) return;
    ok.disabled = true; envoi ||= crypto.randomUUID(); // le même numéro tant que ce message n'est pas arrivé
    try { poser(await ctx.api('POST', '', { texte, envoi }), true); envoi = ''; champ.value = ''; ctx.memoire.oublier('brouillon'); vibrer(8); } catch (x) { ctx.dire(x.message); } finally { ok.disabled = false; }
  };
  const lire = async () => { if (document.hidden) return; try { const r = await ctx.api('GET'); r.messages.forEach((m) => poser(m, true)); if (r.nouveaux) await ctx.api('PUT', '/lu', {}); } catch { /* on réessaie au prochain tour */ } };
  const minuteur = setInterval(lire, RELIRE_MS);
  const el = ctx.ouvrir('Messages', [fil, h('form', { class: 'saisir', onsubmit: envoyer }, champ, ok)], { enFermant: () => { clearInterval(minuteur); ctx.relire(); } });
  el.scrollTop = el.scrollHeight;
  if (d.nouveaux) ctx.api('PUT', '/lu', {}).catch(() => {});
}
