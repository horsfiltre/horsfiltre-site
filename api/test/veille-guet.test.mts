import assert from 'node:assert/strict';
import test from 'node:test';
import { creerGuet, creerMarque, guetter, type DependancesGuet, type Marque } from '../src/guet.mts';

const T0 = Date.parse('2027-01-20T10:00:00Z'), le = (min: number) => new Date(T0 + min * 6e4).toISOString();
function monde(depart?: Marque) {
  const m = { ligne: depart, minute: 0, mails: [] as { sujet: string; texte: string }[], casse: new Set<string>() }, essai = (n: string) => { if (m.casse.has(n)) throw new Error(n); };
  const d: DependancesGuet = { lire: async () => { essai('lire'); return m.ligne && { ...m.ligne }; }, dire: async (q) => { essai('dire'); if (!m.ligne || m.ligne.ditLe) return false; m.ligne.ditLe = q; return true; }, oublier: async () => { if (!m.ligne?.ditLe) return false; delete m.ligne.ditLe; return true; }, envoyer: async (e) => { essai('mail'); m.mails.push(e); }, destinataire: 'equipe@exemple.fr', maintenant: () => new Date(T0 + m.minute * 6e4), journal: () => {} };
  return { m, a: (min: number) => { m.minute = min; return guetter(d); } };
}
test('guet : tant que les alertes ne sont pas installées, rien n’est dit', async () => { for (const l of [undefined, {}]) { const { m, a } = monde(l); assert.equal(await a(999), 'rien'); assert.equal(m.mails.length, 0); } });
test('guet : un e-mail après 25 minutes de silence, un seul, puis un autre quand elles reviennent', async () => {
  const { m, a } = monde({ vuLe: le(0) }); assert.equal(await a(25), 'rien'); assert.equal(await a(26), 'muettes'); for (const t of [27, 60, 600]) assert.equal(await a(t), 'rien'); assert.equal(m.mails.length, 1); assert.match(m.mails[0]!.texte, /20 janvier.*11 h 00/);
  m.ligne!.vuLe = le(601); assert.equal(await a(602), 'revenues'); assert.equal(await a(603), 'rien'); assert.equal(m.mails.length, 2); assert.equal(await a(700), 'muettes');
});
test('guet : une date illisible compte comme un silence', async () => { const { m, a } = monde({ vuLe: 'hier' }); assert.equal(await a(0), 'muettes'); assert.match(m.mails[0]!.texte, /inconnu/); });
test('guet : un e-mail raté est retenté, une mémoire en panne n’en envoie pas un par minute, et rien ne lève', async () => {
  const { m, a } = monde({ vuLe: le(0) }); m.casse.add('mail'); assert.equal(await a(30), 'echec'); assert.equal(m.ligne!.ditLe, undefined); m.casse.clear(); assert.equal(await a(31), 'muettes');
  const b = monde({ vuLe: le(0) }); b.m.casse.add('dire'); for (const t of [30, 31, 32]) assert.equal(await b.a(t), 'echec'); assert.equal(b.m.mails.length, 0); b.m.casse.add('lire'); assert.equal(await b.a(33), 'echec');
});
test('guet : chacun n’écrit que sa part de la ligne, et le second passage simultané s’efface', async () => {
  const vus: any[] = [], client = { send: async (c: any) => { vus.push(c.input); return {}; } } as any; await creerMarque(client, 't')(le(0));
  assert.deepEqual([vus[0].TableName, vus[0].Key, vus[0].UpdateExpression], ['t', { id: 'alertes' }, 'SET vuLe = :v']); const g = creerGuet(client, 't'); assert.equal(await g.dire(le(1)), true); assert.match(vus[1].ConditionExpression, /attribute_not_exists\(ditLe\)/); await g.oublier(); assert.equal(vus[2].UpdateExpression, 'REMOVE ditLe');
  const refuse = creerGuet({ send: async () => { throw Object.assign(new Error(), { name: 'ConditionalCheckFailedException' }); } } as any, 't'); assert.equal(await refuse.dire(le(1)), false); assert.equal(await refuse.oublier(), false);
});
