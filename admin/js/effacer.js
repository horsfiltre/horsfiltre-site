// Effacer un candidat (ADR-0029). Une action rare : on dit ce qui disparaît, on demande le prénom, puis on montre le travail jusqu'au bout.
// Le serveur efface par lots ; cette page le rappelle. Fermée en route, elle reprend ici, ou se termine seule : rien ne se perd.
import { h, champ } from './dom.js';
import { ErreurApi, messageErreur } from './api.js';
import { heureTexte, libelleCourt } from './paris.js';

const nombre = (n) => n.toLocaleString('fr-FR'), jourAn = (iso) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso));
const ligne = (nom, valeur) => h('div', {}, h('dt', {}, nom), h('dd', {}, valeur));
const pause = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
const qui = (r) => (r.origine === 'personne' ? 'La personne' : 'L’équipe');

/** Un reçu : rien de personnel dedans, il peut se garder. */
export const faitsDuRecu = (r) => h('dl', { class: 'faits' },
  ligne('Demandé par', qui(r)), ligne('Fini le', `${libelleCourt(r.finiLe)}, ${heureTexte(r.finiLe)}`), ligne('Lignes effacées', nombre(r.elements)), ligne('Fichiers effacés', nombre(r.fichiers)),
  ligne('Contrôle', r.stickersGardes ? 'Rien d’autre ne reste' : 'Il ne reste rien'), ligne('Second contrôle', !r.revu ? 'Dans une heure' : r.revu.trouves ? `Fait, ${nombre(r.revu.trouves)} de plus` : 'Fait, rien trouvé'),
  r.stickersGardes ? ligne('Stickers gardés par vous', nombre(r.stickersGardes)) : null, r.reservationJusqua ? ligne('Sa réservation', `Gardée jusqu’au ${jourAn(r.reservationJusqua)}`) : null, ligne('Reçu', r.numero));

/** Ce que cet onglet avait encore en mémoire : des brouillons pour cette personne. */
function oublierBrouillons(id) { try { for (const k of Object.keys(sessionStorage)) if (k.includes(id)) sessionStorage.removeItem(k); } catch { /* rien à oublier */ } }

/** La demande. `commence` reçoit la première réponse du serveur : l'effacement est lancé. */
export async function demanderEffacement(ctx, c, commence) {
  const chemin = `/v1/admin/candidats/${encodeURIComponent(c.id)}/effacement`, v = await ctx.api.get(chemin);
  const comptes = [['Candidatures', v.candidatures], ['CV', v.cv], ['Entretiens', v.entretiens], ['Rendez-vous', v.rendezVous], ['Messages', v.messages], ['Fichiers', v.fichiers]].filter(([, n]) => n);
  const origine = h('select', { required: true }, h('option', { value: '' }, 'Choisissez'), h('option', { value: 'personne' }, c.prenom), h('option', { value: 'equipe' }, 'Nous'));
  const stickers = h('select', {}, h('option', { value: 'non' }, 'Garder'), h('option', { value: 'oui' }, 'Effacer aussi'));
  const prenom = h('input', { required: true, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', maxlength: '60' }), erreur = h('p', { class: 'fiche-erreur', role: 'alert', id: 'effacer-erreur' }), ok = h('button', { class: 'danger' }, 'Effacer pour toujours');
  const refuser = (controle, texte) => { erreur.textContent = texte; controle.setAttribute('aria-invalid', 'true'); controle.setAttribute('aria-describedby', 'effacer-erreur'); controle.focus(); erreur.scrollIntoView({ block: 'center' }); };
  const fermer = ctx.dialogue(`Effacer le dossier de ${c.prenom} ?`,
    h('p', { class: 'sous' }, 'C’est définitif : vous ne pourrez pas revenir en arrière. Son accès se ferme tout de suite.'),
    comptes.length ? h('dl', { class: 'faits' }, comptes.map(([nom, n]) => ligne(nom, nombre(n)))) : null,
    h('p', { class: 'bandeau info' }, `Son compte et ses alertes partent aussi. Ses heures réservées redeviennent libres. ${v.reservationJusqua ? `La réservation de son premier échange reste jusqu’au ${jourAn(v.reservationJusqua)}. ` : ''}Les sauvegardes gardent une copie 35\u00a0jours, puis l’oublient.`),
    h('form', { class: 'saisie', novalidate: true, onsubmit: async (e) => {
      e.preventDefault(); erreur.textContent = ''; for (const x of [origine, prenom]) { x.removeAttribute('aria-invalid'); x.removeAttribute('aria-describedby'); }
      if (!origine.value) { refuser(origine, 'Dites qui le demande.'); return; }
      if (!prenom.value.trim()) { refuser(prenom, 'Écrivez son prénom pour confirmer.'); return; }
      ok.disabled = true;
      try { const r = await ctx.api.post(chemin, { prenom: prenom.value, origine: origine.value, stickers: stickers.value === 'oui' }); fermer(); commence(r); }
      catch (x) { if (x instanceof ErreurApi && x.erreurs.prenom) refuser(prenom, x.erreurs.prenom); else erreur.textContent = messageErreur(x); ok.disabled = false; }
    } }, champ('Qui le demande ?', origine), v.stickers ? champ(v.stickers > 1 ? `${v.stickers} de vos stickers viennent de ${c.prenom}` : `Un de vos stickers vient de ${c.prenom}`, stickers) : null,
    champ(`Pour confirmer, écrivez son prénom : ${c.prenom}`, prenom), erreur, h('div', { class: 'actions' }, h('button', { type: 'button', class: 'lien', onclick: () => fermer() }, 'Ne rien effacer'), ok)));
}

/** Le travail, puis le résultat. `r` : une première réponse, s'il vient d'être lancé. Rend de quoi arrêter de regarder. */
export function suivreEffacement(el, ctx, c, r) {
  const chemin = `/v1/admin/candidats/${encodeURIComponent(c.id)}/effacement`; let regarde = true;
  const titre = h('h2', { class: 'grand centre' }, 'On efface tout.'), ou = h('p', { class: 'sous centre', role: 'status' }, 'Son accès est fermé.'), corps = h('div', { class: 'offre-o' }), note = h('p', { class: 'discret centre' }, 'Vous pouvez quitter cette page : l’effacement reprendra où il en est.');
  el.replaceChildren(h('a', { class: 'lien retour', href: '#candidats' }, 'Tous les candidats'), titre, ou, corps, note); el.focus({ preventScroll: true }); scrollTo(0, 0);
  const dire = (t) => { if (ou.textContent !== t) ou.textContent = t; };
  function finir(recu) {
    oublierBrouillons(c.id); titre.textContent = 'C’est effacé.'; const n = recu.stickersGardes; dire(!n ? 'Il ne reste rien dans Les Coulisses.' : n === 1 ? 'Il ne reste qu’un sticker, gardé par vous.' : `Il ne reste que ${nombre(n)} stickers, gardés par vous.`); el.focus({ preventScroll: true }); scrollTo(0, 0);
    corps.replaceChildren(h('section', { class: 'bloc' }, h('h3', {}, 'Le reçu.'), h('p', { class: 'sous' }, 'Il ne contient ni nom, ni adresse. Vous le retrouvez en bas de la liste des candidats.'), faitsDuRecu(recu)), h('div', { class: 'apres-o' }, h('p', {}, 'Dans vos e-mails, les messages qui parlent de cette personne sont à effacer à la main.'), h('a', { class: 'principal', href: '#candidats' }, 'Revenir aux candidats')));
    note.remove(); ctx.actualiserConflits();
  }
  async function travailler() {
    corps.replaceChildren(); note.hidden = false;
    for (let rates = 0; regarde;) {
      try { r ??= await ctx.api.post(chemin, {}); rates = 0; } catch (e) {
        if (!regarde) return; if (e.statut === 401) { ctx.signaler(e); return; }
        // Un réseau qui hésite : trois essais, de plus en plus espacés, puis on rend la main.
        if (++rates <= 3) { dire('La connexion hésite. On réessaie.'); await pause(1500 * rates); continue; }
        dire('L’effacement est en pause. Rien n’est perdu.'); note.hidden = true; corps.replaceChildren(h('p', { class: 'fiche-erreur centre', role: 'alert' }, messageErreur(e)), h('div', { class: 'apres-o' }, h('button', { type: 'button', class: 'principal', onclick: () => travailler() }, 'Reprendre'))); return;
      }
      if (!regarde) return; if (r.fini) { finir(r.recu); return; }
      dire(r.faits < r.total || !r.attendre ? `${nombre(r.faits)} sur ${nombre(r.total)}` : 'Presque fini. On attend que ses derniers appareils se taisent, puis on vérifie.');
      const attendre = r.attendre; r = undefined; await pause(attendre * 1000);
    }
  }
  travailler();
  return () => { regarde = false; };
}
