// Les prochaines heures vraiment libres, sur l'accueil (ADR-0016). Deux heures réelles et différentes, puis « Un autre moment ».
// Rien n'est jamais inventé : tant que l'agenda n'a pas répondu, ou s'il ne répond pas, seul le dernier bouton est proposé.
import { creneaux } from './api.js';
import { cleJour, enParis, heure, jour, jourRelatif, majuscule } from './temps.js';

/** Le moment de la journée, comme on le dirait : c'est lui qui fait qu'une heure convient ou non. */
export function moment(date) {
  const h = enParis(date).heure;
  return h < 12 ? 'matin' : h < 14 ? 'midi' : h < 18 ? 'après-midi' : 'soir';
}
const fin = (date) => /samedi|dimanche/.test(enParis(date).semaine);
/** Plus loin que cela, une heure différente n'aide plus : on préfère un jour proche. */
const LOIN_MS = 10 * 864e5;

/**
 * La plus proche, puis une heure vraiment différente : un autre jour ET un autre moment de la journée. Quelqu'un qui n'est jamais
 * libre le soir ne doit pas voir deux soirées. À défaut, le week-end contre la semaine, puis simplement un autre jour.
 * Deux heures du même jour ne sont pas un choix : on n'en montre alors qu'une.
 */
export function choisirDeux(liste) {
  const libres = liste.filter((c) => c.disponible).sort((a, b) => a.debut.localeCompare(b.debut));
  // Minuit est une heure réservable si l'équipe l'ouvre, mais pas celle que l'on met en avant, sauf s'il n'y a rien d'autre.
  const jour = libres.filter((c) => { const h = enParis(new Date(c.debut)).heure; return h >= 7 && h < 23; }), montrables = jour.length ? jour : libres;
  const [un] = montrables;
  if (!un) return { heures: [], autres: 0 };
  const d = new Date(un.debut), ailleurs = montrables.filter((c) => cleJour(new Date(c.debut)) !== cleJour(d)), proches = ailleurs.filter((c) => new Date(c.debut) - d <= LOIN_MS);
  const deux = proches.find((c) => moment(new Date(c.debut)) !== moment(d)) ?? proches.find((c) => fin(new Date(c.debut)) !== fin(d)) ?? ailleurs[0];
  const heures = deux ? [un, deux] : [un];
  return { heures, autres: new Set(libres.map((c) => c.debut)).size - heures.length };
}

/** « Ce soir », « Demain », ou le jour en entier. */
export function libelle(date, maintenant = new Date()) {
  const r = jourRelatif(date, maintenant);
  if (r === 'aujourd’hui') return enParis(date).heure >= 18 ? 'Ce soir' : 'Aujourd’hui';
  return majuscule(r).replace(/ 1 /, ' 1er ') || majuscule(jour(date));
}

const signaler = (evenement) => window.dispatchEvent(new CustomEvent('hf:mesure', { detail: { evenement } }));

async function afficher(boite) {
  const autre = boite.querySelector('[data-autre]');
  autre.addEventListener('click', () => signaler('accueil_autre'));
  const finir = () => { boite.removeAttribute('aria-busy'); for (const v of boite.querySelectorAll('.attente')) v.remove(); };
  let choix;
  try { choix = choisirDeux((await creneaux()).creneaux); } catch { finir(); return; }
  finir();
  if (!choix.heures.length) {
    // Une vraie information vaut mieux qu'une liste vide.
    autre.querySelector('span').textContent = 'Nous écrire';
    autre.querySelector('b').textContent = '';
    autre.href = 'mailto:contact@horsfiltre.fr';
    autre.insertAdjacentElement('beforebegin', Object.assign(document.createElement('p'), { className: 'plein', textContent: 'Toutes les heures sont prises pour l’instant. Écrivez-nous : on vous en trouve une.' }));
    return;
  }
  for (const c of choix.heures) {
    const a = document.createElement('a'), s = document.createElement('span'), b = document.createElement('b'), d = new Date(c.debut);
    a.href = `/reserver/?creneau=${encodeURIComponent(c.id)}`;
    s.textContent = libelle(d); b.textContent = heure(d); a.append(s, b);
    a.addEventListener('click', () => signaler('accueil_heure'));
    autre.before(a);
  }
  if (choix.autres) autre.querySelector('b').textContent = `${choix.autres} heure${choix.autres > 1 ? 's' : ''} libre${choix.autres > 1 ? 's' : ''}`;
}

if (typeof document !== 'undefined') {
  const boite = document.querySelector('[data-prochaines-heures]');
  // À l'approche du bloc seulement : l'agenda n'est pas interrogé pour quelqu'un qui repart aussitôt, et il est frais quand on le lit.
  if (boite) new IntersectionObserver((e, o) => { if (e.some((x) => x.isIntersecting)) { o.disconnect(); afficher(boite); } }, { rootMargin: '900px' }).observe(boite);
}
