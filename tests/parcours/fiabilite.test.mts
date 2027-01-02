// Ce qui casse quand le réseau, la session ou un second onglet s'en mêlent. Chaque essai reproduit une panne relevée le 2 janvier 2027.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Browser, BrowserContext, Page } from 'playwright';
import { NAVIGATEURS, bientot, converser, ecrire, entrer, monter, passerLaPorte, revenirApres, telephone, type Banc } from './banc.mts';

const attendre = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const candidature = (b: Banc, id: string, entreprise: string) => b.equipe('POST', `/candidats/${id}/m/candidatures`, { entreprise, poste: 'Assistante de projet', lien: 'https://exemple.fr/offre', etape: 'envoyee' });
/** Le candidat ajoute lui-même une candidature déjà envoyée, par l'API de sa page. */
const ajouterParApi = (p: Page, entreprise: string) => p.evaluate(async (e) => (await fetch('/v1/coulisses/m/candidatures', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ entreprise: e, poste: 'Assistante de projet', lien: 'https://exemple.fr/offre', etape: 'envoyee' }) })).json(), entreprise);
void candidature;

for (const [nom, lancer] of Object.entries(NAVIGATEURS)) {
  let n: Browser; before(async () => { n = await lancer(); }); after(() => n?.close());
  const essai = (titre: string, faire: (x: { b: Banc; c: BrowserContext; id: string }) => Promise<void>) => test(`${nom} : ${titre}`, { timeout: 90_000 }, async () => {
    const b = await monter(), c = await telephone(n);
    try { await faire({ b, c, id: await b.ouvrir('Lina') }); } finally { await c.close(); b.arreter(); }
  });

  // ------------------------------------------------------------------------------------------------ 1. la fin de session
  essai('session finie, retour sur la page : une seule porte, et une seule connexion suffit', async ({ b, c }) => {
    const p = await entrer(c, b, 'Lina'); b.finirSessions(); await revenirApres(p, 120_000);
    await p.getByLabel('Votre e-mail').first().waitFor(); await attendre(1000);
    assert.equal(await p.locator('.rideau').count(), 1);
    await p.getByText('Votre session est finie.').waitFor();
    await passerLaPorte(p, 'Lina'); await attendre(500); assert.equal(await p.locator('.rideau').count(), 0);
  });
  essai('session finie, conversation ouverte : plus une seule demande derrière la porte, puis on revient dans la conversation', async ({ b, c }) => {
    const p = await entrer(c, b, 'Lina'); await converser(p); await p.locator('.conv textarea').fill('Une phrase commencée'); b.finirSessions();
    await p.getByLabel('Votre e-mail').first().waitFor(); await attendre(800); b.vus.length = 0; await attendre(7000);
    assert.deepEqual(b.vus, []); assert.equal(await p.locator('.rideau').count(), 1); assert.equal(await p.locator('.conv').count(), 0);
    await passerLaPorte(p, 'Lina'); await p.locator('.conv').waitFor(); assert.equal(await p.locator('.conv textarea').inputValue(), 'Une phrase commencée');
  });
  essai('session finie dans un dossier : on y revient ; une autre personne, elle, arrive sur sa propre scène', async ({ b, c }) => {
    await b.ouvrir('Sam'); const p = await entrer(c, b, 'Lina'); await ajouterParApi(p, 'Maison Verne'); await p.reload();
    const carte = p.locator('.etage .affiche', { hasText: 'Maison Verne' }); await carte.click(); await p.locator('.ecran').waitFor();
    b.finirSessions(); await revenirApres(p, 120_000); await passerLaPorte(p, 'Lina');
    await p.locator('.ecran').getByRole('heading', { name: 'Maison Verne' }).waitFor();
    b.finirSessions(); await revenirApres(p, 120_000); await passerLaPorte(p, 'Sam'); await attendre(400);
    assert.equal(await p.locator('.ecran').count(), 0); assert.equal(await p.getByText('Maison Verne').count(), 0);
    assert.equal(await p.evaluate(() => JSON.stringify(localStorage).includes('Maison Verne')), false);
  });
  essai('se déconnecter sans réseau : la porte reste fermée une fois le réseau revenu', async ({ b, c }) => {
    const p = await entrer(c, b, 'Lina'); await c.setOffline(true); await p.getByRole('button', { name: 'Se déconnecter de cet appareil' }).click();
    await p.getByText('Vérifiez votre réseau').waitFor(); await c.setOffline(false); await p.goto(b.url);
    await p.getByLabel('Votre e-mail').waitFor(); assert.equal(await p.locator('.etage').count(), 0);
  });

  // ------------------------------------------------------------------------------------------------ 2. les messages en attente
  essai('deux onglets : le message écrit hors ligne dans le premier survit à l’envoi du second, et à sa fermeture', async ({ b, c, id }) => {
    const un = await entrer(c, b, 'Lina'), deux = await c.newPage(); await deux.goto(b.url); await deux.locator('.etage').first().waitFor();
    await converser(un); await converser(deux);
    await un.route('**/v1/**', (r) => r.abort()); await ecrire(un, 'Du premier onglet'); await un.getByText('Partira avec le réseau').waitFor();
    await ecrire(deux, 'Du second onglet'); await un.close();
    const tous = await bientot(() => b.textes(id), (l) => l.length >= 2, 'les deux messages');
    assert.deepEqual([...tous].sort(), ['Du premier onglet', 'Du second onglet']);
  });
  essai('page fermée hors ligne : le message part à la visite suivante, une seule fois, sans même ouvrir la conversation', async ({ b, c, id }) => {
    const p = await entrer(c, b, 'Lina'); await converser(p); await c.setOffline(true); await ecrire(p, 'Avant de fermer'); await p.getByText('Partira avec le réseau').waitFor(); await p.close();
    await c.setOffline(false); const q = await c.newPage(); await q.goto(b.url); await q.locator('.etage').first().waitFor();
    await bientot(() => b.textes(id), (l) => l.length > 0, 'le message'); await attendre(1500); assert.deepEqual(await b.textes(id), ['Avant de fermer']);
  });
  essai('session finie pendant qu’un message attend, page fermée : il part après la reconnexion', async ({ b, c, id }) => {
    const p = await entrer(c, b, 'Lina'); await converser(p); await c.setOffline(true); await ecrire(p, 'Avant la fin de session'); await p.getByText('Partira avec le réseau').waitFor();
    b.finirSessions(); await c.setOffline(false); await p.getByLabel('Votre e-mail').first().waitFor(); await p.close();
    await entrer(c, b, 'Lina'); assert.deepEqual(await bientot(() => b.textes(id), (l) => l.length > 0, 'le message'), ['Avant la fin de session']);
  });
  essai('réponse perdue en route : le message arrivé n’est pas doublé', async ({ b, c, id }) => {
    const p = await entrer(c, b, 'Lina'); await converser(p); let coupes = 0;
    await p.route('**/m/messages', async (r) => { if (r.request().method() !== 'POST' || coupes++) return r.continue(); await r.fetch(); return r.abort(); });
    await ecrire(p, 'Une seule fois'); await p.locator('.cv-vu', { hasText: 'Envoyé' }).waitFor(); await attendre(3500);
    assert.ok(coupes >= 2); assert.deepEqual(await b.textes(id), ['Une seule fois']);
  });
  essai('téléphone prêté : une autre personne n’envoie jamais le message en attente, qui part quand son auteur revient', async ({ b, c, id }) => {
    const sam = await b.ouvrir('Sam'), p = await entrer(c, b, 'Lina'); await converser(p); await c.setOffline(true); await ecrire(p, 'À moi seule'); await p.getByText('Partira avec le réseau').waitFor();
    b.finirSessions(); await c.setOffline(false); await p.getByLabel('Votre e-mail').first().waitFor(); await passerLaPorte(p, 'Sam'); await converser(p); await attendre(3500);
    assert.deepEqual(await b.textes(sam), []); assert.equal(await p.getByText('À moi seule').count(), 0);
    b.finirSessions(); await p.getByLabel('Votre e-mail').first().waitFor(); await passerLaPorte(p, 'Lina');
    assert.deepEqual(await bientot(() => b.textes(id), (l) => l.length > 0, 'le message'), ['À moi seule']); assert.deepEqual(await b.textes(sam), []);
  });
  essai('déconnexion volontaire : rien ne reste sur l’appareil, et l’autre onglet se ferme aussi', async ({ b, c, id }) => {
    const sam = await b.ouvrir('Sam'), p = await entrer(c, b, 'Lina'), autre = await c.newPage(); await autre.goto(b.url); await autre.locator('.etage').first().waitFor(); await converser(autre);
    await autre.route('**/v1/**', (r) => r.abort()); await p.route('**/m/messages', (r) => r.abort());
    await ecrire(autre, 'À oublier'); await autre.getByText('Partira avec le réseau').waitFor(); await autre.unroute('**/v1/**');
    await autre.route('**/m/messages', (r) => r.abort());
    await p.getByRole('button', { name: 'Se déconnecter de cet appareil' }).click(); await p.getByLabel('Votre e-mail').waitFor(); await autre.getByLabel('Votre e-mail').waitFor();
    assert.equal(await p.evaluate(() => JSON.stringify(localStorage).includes('À oublier')), false);
    await autre.unroute('**/m/messages'); await p.unroute('**/m/messages'); await passerLaPorte(p, 'Sam'); await autre.locator('.etage').first().waitFor(); await converser(autre); await attendre(3500);
    assert.deepEqual([await b.textes(id), await b.textes(sam)], [[], []]);
  });
  essai('stockage plein : la copie du dossier laisse sa place au message', async ({ b, c, id }) => {
    const p = await entrer(c, b, 'Lina'); await converser(p);
    await p.evaluate(() => { localStorage.setItem('hf:lu:cv:', JSON.stringify('x'.repeat(200_000))); let t = 'y'.repeat(500_000), i = 0; while (t.length) { try { localStorage.setItem(`plein${i++}`, t); } catch { t = t.slice(0, Math.floor(t.length / 2)); } } });
    await c.setOffline(true); await ecrire(p, `Un long message. ${'Encore. '.repeat(60)}`); await p.getByText('Partira avec le réseau').waitFor(); await p.close();
    await c.setOffline(false); const q = await c.newPage(); await q.goto(b.url); await q.locator('.etage').first().waitFor(); await converser(q);
    assert.match((await bientot(() => b.textes(id), (l) => l.length > 0, 'le message'))[0]!, /^Un long message/);
  });
  essai('stockage refusé : on le dit, et le message survit à l’écran fermé comme à la fin de session', async ({ b, c, id }) => {
    await c.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('refusé', 'SecurityError'); } }); });
    const p = await entrer(c, b, 'Lina'); await converser(p); await c.setOffline(true); await ecrire(p, 'Gardé dans la page'); await p.getByText('Gardez cette page ouverte').waitFor();
    await p.getByRole('button', { name: 'Fermer' }).last().click(); await p.locator('.conv').waitFor({ state: 'detached' }); await converser(p); await p.getByText('Gardé dans la page').waitFor();
    b.finirSessions(); await c.setOffline(false); await p.getByLabel('Votre e-mail').waitFor(); await passerLaPorte(p, 'Lina');
    assert.deepEqual(await bientot(() => b.textes(id), (l) => l.length > 0, 'le message'), ['Gardé dans la page']);
  });

  // ------------------------------------------------------------------------------------------------ 3. les conflits
  essai('conflit sur une étape : l’écran se relit, et le second essai passe', async ({ b, c, id }) => {
    const p = await entrer(c, b, 'Lina'), x = await ajouterParApi(p, 'Maison Verne'); await p.reload();
    await p.locator('.etage .affiche', { hasText: 'Maison Verne' }).click(); await p.getByRole('button', { name: /Où en êtes-vous/ }).click();
    await p.evaluate(async ({ id: i, version }) => { await fetch('/v1/coulisses/m/candidatures/etape', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: i, etape: 'relancee', version }) }); }, x);
    await p.getByRole('button', { name: 'Entretien', exact: true }).click(); await p.locator('.mot').waitFor();
    await p.locator('.ecran .tete', { hasText: 'Relancée' }).waitFor(); // le dossier, relu
    await p.getByRole('button', { name: /Où en êtes-vous/ }).click(); await p.getByRole('button', { name: 'Entretien', exact: true }).click();
    await bientot(() => b.lire(id, 'candidatures'), (d) => d.candidatures[0].etape === 'entretien', 'l’étape');
  });
  essai('conflit sur un texte : il reste à l’écran, et repart au second appui', async ({ b, c, id }) => {
    const p = await entrer(c, b, 'Lina'), x = await ajouterParApi(p, 'Maison Verne');
    await b.equipe('PUT', `/candidats/${id}/m/entretiens`, { candidatureId: x.id, type: 'rh', debut: new Date(Date.now() + 3_600_000).toISOString(), lieu: '', questions: '' });
    const [e] = (await b.lire(id, 'entretiens')).entretiens; await p.clock.install({ time: new Date(Date.now() + 3 * 3_600_000) }); await p.reload();
    await p.getByRole('button', { name: 'Raconter' }).click(); await p.getByRole('button', { name: 'Bien', exact: true }).click(); await p.getByRole('button', { name: 'Pas dit' }).click();
    await p.locator('#mot').fill('Une question m’a surprise.');
    await b.equipe('PUT', `/candidats/${id}/m/entretiens`, { id: e.id, version: e.version, type: 'rh', debut: e.debut, lieu: 'Au 3e étage', questions: '' });
    await p.getByRole('button', { name: 'Envoyer' }).click(); await p.locator('.mot').waitFor(); assert.equal(await p.locator('#mot').inputValue(), 'Une question m’a surprise.');
    await attendre(500); await p.getByRole('button', { name: 'Envoyer' }).click();
    const apres = (await bientot(() => b.lire(id, 'entretiens'), (d) => d.entretiens[0].retour, 'le retour')).entretiens[0]; assert.equal(apres.retour.mot, 'Une question m’a surprise.'); assert.equal(apres.lieu, 'Au 3e étage');
  });

  // ------------------------------------------------------------------------------------------------ 4. la scène apprend
  essai('scène ouverte : la pastille arrive seule, pour trois demandes par minute au plus', async ({ b, c, id }) => {
    const p = await entrer(c, b, 'Lina'); await p.clock.install(); await p.reload(); await p.locator('.etage').first().waitFor(); await attendre(500); b.vus.length = 0;
    await b.ecrire(id, 'Regardez ça'); await p.clock.runFor(31_000); await p.locator('.rond.neuf').waitFor(); await attendre(300);
    for (let i = 0; i < 9; i++) { await p.clock.runFor(30_000); await attendre(150); }
    assert.ok(b.vus.length <= 15, `${b.vus.length} demandes en cinq minutes`);
    for (let i = 0; i < 24; i++) await p.clock.runFor(30_000); await attendre(300); b.vus.length = 0; // plus personne devant l'écran
    for (let i = 0; i < 10; i++) await p.clock.runFor(30_000); await attendre(300); assert.deepEqual(b.vus, []);
  });
  essai('retour sur la page : un nouveau message se voit tout de suite', async ({ b, c, id }) => {
    const p = await entrer(c, b, 'Lina'); await b.ecrire(id, 'Regardez ça'); await revenirApres(p, 20_000); await p.locator('.rond.neuf').waitFor({ timeout: 4000 });
  });

  // ------------------------------------------------------------------------------------------------ 5. hors ligne
  essai('hors ligne : la scène dit de quand datent ses informations, puis se tait', async ({ b, c }) => {
    const p = await entrer(c, b, 'Lina'); await attendre(300); await c.setOffline(true);
    await p.getByText(/^Pas de réseau\. Dernière mise à jour : aujourd’hui, \d+\sh/).waitFor(); await c.setOffline(false); await p.getByText('Dernière mise à jour').waitFor({ state: 'detached' });
  });
}
