import { champ, h, lienCourriel } from '../dom.js';
import { Palette } from '../palettes.js';
import { demanderAnnulation } from '../annulation.js';
import { RECHERCHES, dateCourte, lienWhatsapp, motJour, phrase, titreTableau } from '../mots.js';
import { heureTexte, libelleJour } from '../paris.js';
import { messageErreur } from '../api.js';
import { aUneHeure, adresse, depuis, geste, quoiFaire } from '../taches.js';

/** Au-delà, la suite attend derrière un bouton : on règle d'abord les premières. */
const LIGNES_MIN = 5, LIGNES_MAX = 8, RELIRE_MS = 60_000, APPUI_MS = 1000;
const grand = matchMedia('(min-width: 980px)');
const calme = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const attendre = (ms) => new Promise((ok) => setTimeout(ok, calme() ? 0 : ms));
const vibrer = (v) => { try { navigator.vibrate?.(v); } catch { /* sans vibreur */ } };
const cleDe = (c) => (!c ? '' : c.type === 'tache' ? `${c.tache.quoi}:${c.tache.candidatId}:${c.tache.candidatureId ?? c.tache.titre ?? ''}` : c.type === 'plateforme' ? `plateforme:${c.plateforme.cle}` : `${c.type}:${c.reservation?.id ?? ''}`);
const phraseTache = (t) => `${t.titre ? `${t.titre}. ` : ''}${quoiFaire(t)}.`;

export async function monter(el, ctx) {
  const titre = h('h2', { class: 'grand' }, 'À traiter');
  const tableau = h('div', { class: 'tableau' });
  const calmeEl = h('div', { class: 'repos', 'aria-hidden': 'true', hidden: true }, h('canvas'));
  const autres = h('button', { type: 'button', class: 'lien autres', hidden: true, onclick: () => { tout = true; afficher(); } });
  const fiche = h('dialog', { class: 'fiche', 'aria-labelledby': 'fiche-titre' });
  el.append(h('div', { class: 'gauche' }, titre, ctx.boutonAlertes(), tableau, autres, calmeEl), fiche);

  let tout = false, choses = [], prochainLibre = null, ouverte = '', occupe = false;
  const lignes = [];
  const defileJour = ['LUNDI', 'MARDI', 'JEUDI', 'HIER', 'DEMAIN', 'SAMEDI'];

  function ligne() {
    const jour = h('span', { class: 'palette', 'aria-hidden': 'true' }), nom = h('span', { class: 'palette nom', 'aria-hidden': 'true' }), quoi = h('span', { class: 'quoi' });
    const bouton = h('button', { type: 'button', class: 'rang vide', onclick: () => { if (!l.chose) return; if (l.chose.type === 'tache' && !grand.matches) { vibrer(8); location.hash = adresse(l.chose.tache.candidatId, l.chose.tache); } else ouvrir(l.chose); } }, jour, nom, quoi, h('span', { class: 'fleche', 'aria-hidden': 'true' }));
    const l = { bouton, quoi, jour: new Palette(jour, defileJour, 6), nom: new Palette(nom, ['BONJOUR', 'AGENDA', 'ÉCHANGE', 'DEMAIN'], 9), chose: null };
    tableau.append(bouton);
    lignes.push(l);
    return l;
  }

  function afficher() {
    titre.textContent = titreTableau(choses.length);
    ctx.compter(choses.length, choses.some((c) => c.urgent));
    const n = Math.max(LIGNES_MIN, tout ? choses.length : Math.min(choses.length, LIGNES_MAX)), reste = choses.length - n;
    autres.hidden = reste <= 0; autres.textContent = reste === 1 ? 'Voir la dernière' : `Voir les ${reste} autres`;
    while (lignes.length < n) ligne();
    while (lignes.length > n) lignes.pop().bouton.remove();
    lignes.forEach((l, i) => {
      const c = choses[i] ?? null, t = c?.tache, texte = t ? phraseTache(t) : c?.plateforme ? c.plateforme.phrase : c ? phrase(c, prochainLibre) : '', nom = t ? t.prenom : c?.plateforme ? 'Plateforme' : c ? (c.reservation?.prenom ?? 'Agenda') : '';
      const change = cleDe(l.chose) !== cleDe(c);
      l.chose = c;
      l.bouton.className = `rang${c ? '' : ' vide'}${c?.urgent ? ' urgent' : ''}${c && cleDe(c) === ouverte ? ' ici' : ''}`;
      l.bouton.disabled = !c;
      l.quoi.textContent = texte;
      l.bouton.setAttribute('aria-label', c ? `${nom}. ${c.reservation ? `${libelleJour(c.reservation.debut)}. ` : ''}${texte}` : 'Ligne vide');
      const coupe = nom.length > 15 ? `${nom.slice(0, 14)}…` : nom;
      setTimeout(() => {
        l.jour.vers(c ? (t ? motJour(t.depuis) : c.reservation ? motJour(c.reservation.debut) : c.plateforme ? 'AUJ.' : '7 JOURS') : ' ', change ? 5 : 1);
        l.nom.vers(c ? coupe.toLocaleUpperCase('fr') : ' ', change ? 6 : 1);
      }, calme() ? 0 : i * 110);
    });
    const vide = !choses.length;
    if (vide && calmeEl.hidden) { el.classList.add('fini'); calmeEl.hidden = false; asseoir(calmeEl.firstChild); }
    if (!vide) { el.classList.remove('fini'); calmeEl.hidden = true; }
  }

  async function relire() {
    const r = await ctx.api.get('/v1/admin/a-traiter');
    ctx.coulisses(r.coulisses); choses = r.choses; prochainLibre = r.prochainLibre;
    afficher();
    if (ouverte && !choses.some((c) => cleDe(c) === ouverte)) fermer();
  }

  // ------------------------------------------------------------------------------------------ la fiche

  function fermer() {
    ouverte = '';
    if (fiche.open) fiche.close();
    for (const l of lignes) l.bouton.classList.remove('ici');
  }
  fiche.addEventListener('close', () => { if (ouverte && !fiche.open) fermer(); }); // l'événement arrive en retard : la fiche a pu se rouvrir
  const fermerAuClavier = (e) => { if (e.key === 'Escape' && fiche.open && grand.matches && !document.querySelector('#dialogue[open]')) fermer(); };
  addEventListener('keydown', fermerAuClavier);

  function ouvrir(c, { focus = true } = {}) {
    if (occupe) return;
    vibrer(8);
    ouverte = cleDe(c);
    for (const l of lignes) l.bouton.classList.toggle('ici', cleDe(l.chose) === ouverte);
    remplir(c);
    // Sur ordinateur, la fiche vit à côté du tableau ; sur téléphone, elle le recouvre.
    if (!fiche.open) { if (grand.matches) fiche.show(); else fiche.showModal(); }
    fiche.scrollTop = 0;
    if (focus) fiche.querySelector('h3').focus({ preventScroll: true });
    if (!calme()) [...fiche.querySelectorAll('.corps > *')].forEach((e, i) => e.animate([{ transform: 'translateY(34px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 620, delay: i * 55, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' }));
  }

  /** Enregistre, le dit sur le bouton, puis laisse le tableau tourner. */
  async function regler(c, bouton, corps, fait, { revenir, envoi, apres } = {}) {
    if (occupe) return;
    occupe = true;
    fiche.querySelectorAll('button').forEach((b) => { b.disabled = true; });
    const avant = bouton.textContent;
    try {
      await (envoi ? envoi() : ctx.api.post(`/v1/admin/reservations/${c.reservation.id}/suivi`, corps));
      vibrer([10, 40, 20]);
      bouton.classList.add('fait');
      bouton.textContent = fait;
      await attendre(800);
      occupe = false;
      fermer();
      await relire();
      if (revenir) ctx.annoncer(`C’est noté pour ${c.reservation.prenom}.`, { libelle: 'Revenir', action: async () => { await ctx.api.post(`/v1/admin/reservations/${c.reservation.id}/suivi`, { issue: null }); await relire(); } });
      if (apres) ctx.annoncer(apres);
      // Un oui ouvre aussitôt la suite : lui donner son accès aux Coulisses.
      const suite = corps?.issue === 'accompagne' && choses.find((x) => x.type === 'acces' && x.reservation.id === c.reservation.id);
      if (suite) ouvrir(suite);
      else if (!choses.length) titre.textContent = 'Tout est fait.';
      else if (grand.matches) ouvrir(choses[0], { focus: false });
    } catch (e) {
      occupe = false;
      fiche.querySelectorAll('button').forEach((b) => { b.disabled = false; });
      bouton.textContent = avant;
      const erreur = envoi && fiche.querySelector('.fiche-erreur');
      if (erreur) { erreur.textContent = messageErreur(e); return; } // on garde ce qui a été corrigé
      fermer();
      ctx.signaler(e);
    }
  }

  const principal = (texte, onclick) => h('button', { type: 'button', class: 'principal', onclick }, texte);
  const second = (texte, onclick) => h('button', { type: 'button', class: 'lien', onclick }, texte);
  const sortie = (texte, href) => h('a', { class: 'principal', href, target: '_blank', rel: 'noopener noreferrer' }, texte);
  const annuler = (r) => second('Annuler cet échange…', () => demanderAnnulation(r, ctx, async () => { fermer(); await relire(); }));

  /** Garder appuyé une seconde : on n'accepte pas quelqu'un par erreur. Au clavier et au lecteur d'écran, un simple appui suffit. */
  function aTenir(texte, accepter) {
    const b = h('button', { type: 'button', class: 'principal tenir' }, h('span', {}, texte));
    let debut = 0;
    const suivre = (t) => {
      if (!debut) return;
      const v = Math.min(1, (t - debut) / APPUI_MS);
      b.style.setProperty('--v', v);
      if (v >= 1) { debut = 0; accepter(b); return; }
      requestAnimationFrame(suivre);
    };
    const lacher = () => { debut = 0; b.style.setProperty('--v', 0); };
    b.addEventListener('pointerdown', (e) => { if (e.button === 0) { debut = performance.now(); vibrer(8); requestAnimationFrame(suivre); } });
    for (const nom of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(nom, lacher);
    b.addEventListener('contextmenu', (e) => e.preventDefault());
    b.addEventListener('click', (e) => { if (e.detail === 0 && !occupe) accepter(b); });
    return b;
  }

  function remplir(c) {
    const r = c.reservation, whatsapp = r && lienWhatsapp(r.whatsapp);
    const visio = /^https:\/\/meet\.google\.com\/[a-z0-9-]+$/.test(c.accompagnant?.lienVisio ?? '') ? c.accompagnant.lienVisio : null;
    const faits = (...lignesFiche) => h('dl', { class: 'faits' }, lignesFiche.filter(Boolean).map(([nom, valeur]) => h('div', {}, h('dt', {}, nom), h('dd', {}, valeur))));
    const personne = () => [
      faits(['Cherche', RECHERCHES[r.recherche] ?? r.recherche], ['Par', r.canal === 'whatsapp' ? 'WhatsApp' : 'Visio'], c.accompagnant && ['Avec', c.accompagnant.prenom], ['E-mail', lienCourriel(r.email)], whatsapp && ['WhatsApp', h('a', { href: whatsapp, target: '_blank', rel: 'noopener noreferrer' }, r.whatsapp)]),
      r.motivation ? h('blockquote', {}, h('small', {}, `Ce que ${r.prenom} vous a écrit`), r.motivation) : null,
    ];
    const quand = r && `${libelleJour(r.debut)}, ${heureTexte(r.debut)}`;
    const acces = () => {
      const prenom = h('input', { value: r.prenom, autocomplete: 'off', maxlength: '40' }), email = h('input', { type: 'email', value: r.email, autocomplete: 'off', inputmode: 'email' });
      const envoi = () => ctx.api.post('/v1/admin/candidats', { reservationId: r.id, prenom: prenom.value, email: email.value });
      return { haut: 'Les Coulisses', titre: `Ouvrir Les Coulisses à ${r.prenom} ?`,
        corps: [h('p', { class: 'sous' }, 'Vérifiez, puis envoyez. Un e-mail part avec le lien pour entrer, rien d’autre à faire.'), h('div', { class: 'saisie' }, champ('Prénom', prenom), champ('E-mail', email)), faits(['Parcours', RECHERCHES[r.recherche] ?? r.recherche]), h('p', { class: 'fiche-erreur', role: 'alert' })],
        pied: [principal('Envoyer son invitation', (e) => regler(c, e.currentTarget, null, 'C’est parti', { envoi, apres: `L’invitation de ${prenom.value} est partie.` })), second('Plus tard', fermer)] };
    };
    const modele = {
      acces,
      tache: () => { const t = c.tache; return { haut: t.prenom, titre: t.titre ? `${t.titre}. ${quoiFaire(t)}.` : `${quoiFaire(t)}.`, corps: [faits(t.poste && ['Poste', t.poste], [aUneHeure(t) ? 'Le' : 'Depuis', depuis(t)])],
        pied: [h('a', { class: 'principal', href: adresse(t.candidatId, t) }, geste(t)), t.candidatureId ? second('Plus tard, dans deux heures', (e) => regler(c, e.currentTarget, null, 'À tout à l’heure', { envoi: () => ctx.api.put(`/v1/admin/candidats/${t.candidatId}/m/candidatures/plus-tard`, { id: t.candidatureId }) })) : null] }; },
      plateforme: () => ({ haut: c.plateforme.nom, titre: c.plateforme.phrase, corps: [c.plateforme.faire ? h('p', { class: 'sous' }, c.plateforme.faire) : null], pied: [h('a', { class: 'principal', href: '#pilotage/plateforme' }, 'Voir la plateforme')] }),
      nouvelle: () => ({ haut: 'Nouvelle réservation', titre: `${r.prenom}, ${libelleJour(r.debut)} à ${heureTexte(r.debut)}.`, corps: personne(),
        pied: [principal('C’est vu', (e) => regler(c, e.currentTarget, { vue: true }, 'Vu')), annuler(r)] }),
      echange: () => ({ haut: quand, titre: Date.parse(r.debut) <= Date.now() ? `${r.prenom} est avec vous.` : `${r.prenom}, ${motJour(r.debut) === 'AUJ.' ? 'aujourd’hui' : 'demain'} à ${heureTexte(r.debut)}.`, corps: personne(),
        pied: [r.canal === 'whatsapp' ? (whatsapp && sortie('Ouvrir WhatsApp', whatsapp)) : (visio && sortie('Ouvrir la visio', visio)), annuler(r)] }),
      decision: () => ({ haut: `Échange du ${quand}`, titre: `On accompagne ${r.prenom} ?`, corps: personne(),
        pied: [aTenir('Gardez appuyé pour dire oui', (b) => regler(c, b, { issue: 'accompagne' }, 'C’est oui', { revenir: true })),
          h('div', { class: 'deux' }, second('Pas cette fois', (e) => regler(c, e.currentTarget, { issue: 'sans_suite' }, 'Noté', { revenir: true })), second('Échange manqué', (e) => regler(c, e.currentTarget, { issue: 'absent' }, 'Noté', { revenir: true })))] }),
      injoignable: () => ({ haut: quand, titre: `${r.prenom} ne reçoit pas vos e-mails.`, corps: [h('p', { class: 'sous' }, whatsapp ? 'Ni lien, ni rappel. Écrivez-lui sur WhatsApp, sinon son heure reste prise pour rien.' : 'Ni lien, ni rappel, et aucun numéro. L’adresse est sans doute fausse : annuler rend l’heure à quelqu’un d’autre.'), ...personne()],
        pied: [whatsapp ? sortie('Écrire sur WhatsApp', whatsapp) : null, second('C’est fait, la personne est prévenue', (e) => regler(c, e.currentTarget, { joint: true, vue: true }, 'Noté')), annuler(r)] }),
      conflit: () => ({ haut: quand, titre: `${c.accompagnant?.prenom ?? 'L’équipe'} n’est plus disponible.`, corps: [h('p', { class: 'sous' }, `${r.prenom} a réservé avant le changement. Son rendez-vous tient toujours : à vous de choisir.`), ...personne()],
        pied: [principal('On garde ce rendez-vous', (e) => regler(c, e.currentTarget, { garde: true, vue: true }, 'Gardé')), annuler(r)] }),
      agenda: () => ({ haut: 'Votre agenda', titre: prochainLibre ? `La prochaine place est le ${dateCourte(prochainLibre)}.` : 'Plus aucune place.', corps: [h('p', { class: 'sous' }, 'Une personne qui vient sur le site cette semaine ne peut pas vous parler. Ajoutez une heure, ou une habitude chaque semaine.')],
        pied: [h('a', { class: 'principal', href: '#creneaux' }, 'Ouvrir une heure'), h('a', { class: 'lien', href: '#disponibilites' }, 'Régler les habitudes')] }),
    }[c.type]();
    fiche.replaceChildren(
      h('div', { class: 'haut' }, h('span', {}, modele.haut), h('button', { type: 'button', class: 'lien', onclick: fermer }, 'Fermer')),
      h('div', { class: 'corps' }, h('h3', { id: 'fiche-titre', tabindex: '-1', autofocus: true }, modele.titre), modele.corps, h('div', { class: 'pied' }, modele.pied.filter(Boolean))));
  }

  // ------------------------------------------------------------------------------------------ vie de l'écran

  await relire();
  if (grand.matches && choses.length) setTimeout(() => { if (!ouverte && el.isConnected && tableau.isConnected) ouvrir(choses[0], { focus: false }); }, calme() ? 0 : 1300);
  // Le tableau se tient à jour seul, sauf quand on est en train de décider.
  const actualiser = () => { if (!document.hidden && !occupe && !document.querySelector('#dialogue[open]')) relire().catch(ctx.signaler); };
  const minuteur = setInterval(actualiser, RELIRE_MS);
  document.addEventListener('visibilitychange', actualiser);
  return () => { clearInterval(minuteur); document.removeEventListener('visibilitychange', actualiser); removeEventListener('keydown', fermerAuClavier); };
}

/** Plus rien à faire : deux chaises se tournent l'une vers l'autre. Les images ne se chargent qu'à ce moment-là. */
async function asseoir(toile) {
  const images = await Promise.all(Array.from({ length: 23 }, (_, i) => new Promise((ok) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => ok(null); im.src = `/objets/chaises-${String(i).padStart(2, '0')}.webp`; })));
  const suite = images.filter(Boolean);
  if (!suite.length) return;
  toile.width = suite[0].naturalWidth; toile.height = suite[0].naturalHeight;
  const x = toile.getContext('2d'), t0 = performance.now();
  const dessiner = (t) => {
    const i = calme() ? suite.length - 1 : Math.max(0, Math.min(suite.length - 1, Math.floor((t - t0) / 62)));
    x.clearRect(0, 0, toile.width, toile.height); x.drawImage(suite[i], 0, 0);
    if (i < suite.length - 1 && toile.isConnected) requestAnimationFrame(dessiner);
  };
  dessiner(t0);
}
