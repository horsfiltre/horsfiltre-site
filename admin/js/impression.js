// L'offre imprimée. L'équipe ouvre l'annonce, l'imprime en PDF et la dépose ici : le candidat pourra la relire, même retirée du site.
import { h } from './dom.js';
import { messageErreur } from './api.js';
import { feuille, lire } from './page.js';

const MORCEAU = 90_000, MAX = 5_000_000, TEXTE_MAX = 20_000;
const base64 = async (f) => { const u = new Uint8Array(await f.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 32_768) s += String.fromCharCode(...u.subarray(i, i + 32_768)); return btoa(s); };
const empreinteDe = async (t) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map((x) => x.toString(16).padStart(2, '0')).join('').slice(0, 40);
/** Le texte de la page, ligne par ligne : c'est lui que lit « Face à l'offre ». */
export function texteDe(mots) { const l = []; let d; for (const m of mots) { if (d && d.page === m.page && Math.abs(d.y - m.y) < 3) l[l.length - 1] += ` ${m.t}`; else l.push(m.t); d = m; } return l.join('\n').slice(0, TEXTE_MAX); }

/** @param {{ titre: string, sous: string, prenom: string, lien: string | null, impression: any, lire: () => Promise<string>, envoyer: (o: { empreinte: string, morceaux: string[], pages: number, texte: string }, suivre: (part: number) => void) => Promise<any>, fermer: () => unknown }} o */
export function imprimer(o) {
  const etat = h('p', { class: 'etat-l', role: 'status' }), lieu = h('div', { class: 'page-l vueA', tabindex: '0', role: 'region', 'aria-label': 'L’offre' }), erreur = h('p', { class: 'fiche-erreur', role: 'alert' }), ok = h('button', { type: 'button', class: 'principal', disabled: true }, `Mettre chez ${o.prenom}`);
  const fichier = h('input', { type: 'file', class: 'invisible', accept: 'application/pdf,.pdf', onchange: () => { prendre(fichier.files[0]); fichier.value = ''; } }), choisir = h('label', { class: 'depot' }, h('b', {}, 'Déposez le PDF ici'), h('span', {}, 'ou touchez pour le choisir'), fichier), autre = h('label', { class: 'lien autre-f', hidden: true }, 'Changer de fichier', h('input', { type: 'file', class: 'invisible', accept: 'application/pdf,.pdf', onchange: (e) => { prendre(e.target.files[0]); e.target.value = ''; } }));
  const boite = h('dialog', { class: 'ecrire impression', 'aria-label': `L’offre : ${o.titre}` },
    h('header', {}, h('div', {}, h('h2', {}, o.titre), h('p', {}, o.sous)), h('button', { type: 'button', class: 'lien', onclick: () => boite.close() }, 'Fermer')),
    h('div', { class: 'gestes-i' }, o.lien ? h('a', { class: 'secondaire', href: o.lien, target: '_blank', rel: 'noopener noreferrer' }, 'Ouvrir l’offre') : null, autre), etat, lieu, h('footer', {}, erreur, h('div', {}, ok)));
  let doc = null, pret = null, vivant = true;
  const montrer = (d) => { doc?.fermer(); doc = d; const f = feuille(d, { nom: 'L’offre', zoom: false }); lieu.replaceChildren(f.el); lieu.scrollTop = 0; autre.hidden = false; };
  async function prendre(f) {
    if (!f) return; erreur.textContent = ''; pret = null; ok.disabled = true;
    if (f.size > MAX) { erreur.textContent = 'Ce PDF est trop lourd : 5 Mo au plus. Imprimez seulement les pages de l’offre.'; return; }
    etat.textContent = 'On lit la page…';
    try {
      const b = await base64(f); if (!b.startsWith('JVBERi')) throw new Error('pas_pdf');
      const d = await lire(b, { etranger: true }); if (!vivant) { d.fermer(); return; }
      if (d.pages.length > 40) { d.fermer(); erreur.textContent = 'Quarante pages au plus. Imprimez seulement l’offre.'; etat.textContent = ''; return; }
      montrer(d); const texte = texteDe(d.mots), n = d.pages.length;
      pret = { empreinte: await empreinteDe(b), morceaux: b.match(new RegExp(`.{1,${MORCEAU}}`, 'g')), pages: n, texte }; ok.disabled = false; ok.textContent = o.impression ? 'Remplacer' : `Mettre chez ${o.prenom}`;
      etat.textContent = `${n > 1 ? `${n} pages` : 'Une page'}. ${texte.length > 200 ? 'Vérifiez que toute l’offre y est.' : 'Cette page est une image : elle se relit, mais son texte ne pourra pas servir face au CV.'}`;
    } catch { etat.textContent = ''; erreur.textContent = 'Ce fichier n’est pas un PDF lisible. Réimprimez la page en PDF.'; }
  }
  ok.addEventListener('click', async () => {
    ok.disabled = true; erreur.textContent = ''; ok.textContent = 'Envoi…';
    try { await o.envoyer(pret, (p) => { ok.textContent = `Envoi, ${Math.round(p * 100)} %`; }); boite.close(); } catch (e) { erreur.textContent = messageErreur(e); ok.disabled = false; ok.textContent = 'Réessayer'; }
  });
  boite.addEventListener('dragover', (e) => { e.preventDefault(); boite.classList.add('survol'); });
  boite.addEventListener('dragleave', (e) => { if (!boite.contains(e.relatedTarget)) boite.classList.remove('survol'); });
  boite.addEventListener('drop', (e) => { e.preventDefault(); boite.classList.remove('survol'); prendre(e.dataTransfer.files[0]); });
  boite.addEventListener('close', () => { vivant = false; doc?.fermer(); boite.remove(); Promise.resolve(o.fermer()).catch(() => {}); });
  lieu.append(choisir); document.body.append(boite); boite.showModal();
  if (o.impression) { etat.textContent = 'L’offre arrive…'; ok.textContent = `C’est chez ${o.prenom}`; o.lire().then((b) => lire(b, { etranger: true })).then((d) => { if (!vivant || pret) { d.fermer(); return; } montrer(d); etat.textContent = `${o.prenom} peut la relire quand il faut.`; }).catch((e) => { etat.textContent = ''; erreur.textContent = messageErreur(e); }); }
  else etat.textContent = o.lien ? 'Ouvrez l’offre, imprimez-la, choisissez « Enregistrer au format PDF ».' : 'Pas de lien pour cette offre. Vous pouvez quand même déposer un PDF.';
}
