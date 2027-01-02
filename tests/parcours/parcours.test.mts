// Cinq parcours de bout en bout, comme un candidat les fait, dans les deux familles de navigateurs.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Browser, BrowserContext, Page } from 'playwright';
import { NAVIGATEURS, bientot, converser, ecrire, entrer, monter, telephone, type Banc } from './banc.mts';

for (const [nom, lancer] of Object.entries(NAVIGATEURS)) {
  let n: Browser; before(async () => { n = await lancer(); }); after(() => n?.close());
  const parcours = (titre: string, faire: (x: { b: Banc; c: BrowserContext; p: Page; id: string }) => Promise<void>, avant?: (b: Banc, id: string) => Promise<unknown>) => test(`${nom} : ${titre}`, { timeout: 90_000 }, async () => {
    const b = await monter(), c = await telephone(n);
    try { const id = await b.ouvrir('Lina'); await avant?.(b, id); const p = await entrer(c, b, 'Lina'); await faire({ b, c, p, id }); assert.deepEqual((p as Page & { erreurs: string[] }).erreurs, []); } finally { await c.close(); b.arreter(); }
  });

  parcours('se connecter, puis revenir sans refaire de code', async ({ b, c, p }) => {
    await p.getByRole('heading', { name: 'Les Coulisses de Lina' }).waitFor({ state: 'attached' });
    const q = await c.newPage(); await q.goto(b.url); await q.locator('.etage').first().waitFor();
    assert.equal(await q.locator('.rideau').count(), 0);
  });

  parcours('ajouter une candidature', async ({ b, p, id }) => {
    await p.getByRole('button', { name: /^Ajouter/ }).click();
    await p.getByLabel('Entreprise').fill('Atelier Verne'); await p.getByLabel('Poste').fill('Assistante de projet'); await p.getByLabel('Lien de l’offre').fill('https://exemple.fr/offre');
    await p.getByRole('button', { name: 'Continuer' }).click();
    await p.getByRole('heading', { name: 'Le CV pour Atelier Verne.' }).waitFor();
    await p.getByRole('button', { name: 'Fermer' }).last().click();
    await p.locator('.etage .affiche', { hasText: 'Atelier Verne' }).waitFor();
    assert.deepEqual((await b.lire(id, 'candidatures')).candidatures.map((x: { entreprise: string }) => x.entreprise), ['Atelier Verne']);
  });

  parcours('recevoir un CV, le lire, le confirmer', async ({ b, p, id }) => {
    await p.getByRole('button', { name: 'Le lire' }).click();
    await p.locator('.planche canvas').first().waitFor();
    await p.getByRole('button', { name: 'C’est bien moi' }).click();
    await p.getByText('C’est confirmé.').waitFor();
    const [cv] = (await b.lire(id, 'cv')).bases; assert.equal(cv.proposee, null); assert.ok(cv.actuelle);
  }, (b, id) => b.proposerCv(id, 'Gestion de projet', ['Lina Exemple', 'Assistante de projet']));

  parcours('écrire hors ligne, puis retrouver le réseau', async ({ b, c, p, id }) => {
    await converser(p); await c.setOffline(true); await ecrire(p, 'Écrit dans le tunnel');
    await p.getByText('Partira avec le réseau').waitFor(); assert.deepEqual(await b.textes(id), []);
    await c.setOffline(false);
    await p.locator('.cv-vu', { hasText: 'Envoyé' }).waitFor(); assert.deepEqual(await b.textes(id), ['Écrit dans le tunnel']);
  });

  parcours('prendre un rendez-vous', async ({ b, p, id }) => {
    await p.getByRole('button', { name: /^Prendre rendez-vous/ }).click();
    await p.getByRole('button', { name: /^Faire le point/ }).click();
    await p.locator('.heuresR button').first().click();
    await p.getByRole('button', { name: 'Réserver' }).click();
    await p.getByRole('heading', { name: 'C’est réservé.' }).waitFor();
    await bientot(() => b.lire(id, 'rendez-vous'), (x) => x.rendezvous[0]?.etat === 'fixe', 'le rendez-vous');
  }, (b) => b.heureLibre(3 * 86_400_000));
}
