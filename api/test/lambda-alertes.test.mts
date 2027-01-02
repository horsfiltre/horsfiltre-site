import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import { StockageMemoire } from '../../shared/src/index.mts';
import { CLES_ALERTE } from '../src/ilert.mts';
import { creerAlarme, creerDependances, essayerSonnerie, exigerPourAlertes, type Configuration } from '../src/lambda.mts';

// Tirés au hasard : voir lambda.test.mts.
const CLE = randomBytes(18).toString('hex'), SECRET = randomBytes(36).toString('base64url'), PARAM = '/horsfiltre/essai/ilert';
const CONFIG: Configuration = { nomTable: 't', originesPubliques: ['https://a.fr'], originesAdministration: ['https://b.fr'], paramSecretJeton: '/j', paramSecretTurnstile: '/t', hotesTurnstile: undefined, courriel: undefined };
const VEILLE = JSON.stringify({ fonctions: [{ cle: 'api', nom: 'a', go: .25 }], api: ['x'], table: 't', budget: 5 });
/** `null` : le paramètre n'existe pas. */
function monde(valeur: string | null | Error = CLE) {
  const noms: string[] = [], appels: any[] = [], journal: unknown[] = [];
  const ssm = { send: async (c: any) => { const n: string[] = c.input.Names; noms.push(...n); if (n[0] === PARAM) { if (valeur instanceof Error) throw valeur; return { Parameters: valeur === null ? [] : [{ Name: PARAM, Value: valeur }] }; } return { Parameters: n.map((Name) => ({ Name, Value: SECRET })) }; } };
  const fetchImpl = (async (_: string, o: RequestInit) => { appels.push(JSON.parse(String(o.body))); return new Response('', { status: 202 }); }) as unknown as typeof fetch;
  return { noms, appels, journal, ssm, fetchImpl, deps: (env: Record<string, string>) => creerDependances(CONFIG, { ssm, stockage: new StockageMemoire(), fetchImpl, env, journal: (e) => { journal.push(e); } }), alarme: () => creerAlarme(PARAM, CLES_ALERTE.essai, { ssm, heure: () => 0, journal: (e) => { journal.push(e); }, fetchImpl }) };
}
test('alarme : sans PARAM_ALARME, rien ne peut sonner et aucune clé n’est demandée', async () => {
  const m = monde(), d = await m.deps({ VEILLE }); assert.ok(d.veille); assert.equal(d.veille!.sonner, undefined); assert.equal(d.veille!.cesser, undefined); assert.ok(!m.noms.includes(PARAM)); assert.equal(creerAlarme('  ', CLES_ALERTE.essai, {} as never), undefined);
});
test('alarme : avec PARAM_ALARME, la clé est lue au moment de sonner, sous la clé d’alerte de la plateforme, et n’est jamais journalisée', async () => {
  const m = monde(), d = await m.deps({ VEILLE, PARAM_ALARME: PARAM }); assert.ok(!m.noms.includes(PARAM)); assert.equal(await d.veille!.prete!(), true); await d.veille!.sonner!('t', 'x'); await d.veille!.cesser!();
  assert.deepEqual(m.appels.map((x) => [x.integrationKey, x.alertKey, x.eventType]), [[CLE, 'horsfiltre-plateforme', 'ALERT'], [CLE, 'horsfiltre-plateforme', 'RESOLVE']]); assert.equal(m.noms.filter((n) => n === PARAM).length, 1); assert.ok(!JSON.stringify(m.journal).includes(CLE));
});
test('alarme : une clé absente, refusée ou mal copiée se dit, sans appeler ilert ni empêcher la fonction de démarrer', async () => {
  for (const v of [null, '', 'avec un espace', Object.assign(new Error('refusé'), { name: 'AccessDeniedException' })]) { const m = monde(v), d = await m.deps({ VEILLE, PARAM_ALARME: PARAM }); assert.equal(await d.veille!.prete!(), false); await assert.rejects(d.veille!.sonner!('t', 'x'), /clé absente ou illisible/); assert.equal(m.appels.length, 0); }
});
test('veille : une configuration abîmée laisse démarrer la fonction, et se voit au journal', async () => {
  const m = monde(), d = await m.deps({ VEILLE: '{"fonctions":' }); assert.equal(d.veille, undefined); assert.deepEqual(m.journal, [{ niveau: 'erreur', evenement: 'veille_mal_configuree' }]); const n = monde(); await n.deps({}); assert.deepEqual(n.journal, []);
});
test('essai de sonnerie : une alerte à part, rien d’autre ne le déclenche, et un essai impossible est une erreur', async () => {
  const m = monde(), l = m.alarme(); for (const e of [undefined, null, {}, { source: 'aws.events', detail: {} }]) assert.equal(await essayerSonnerie(e, l), undefined); assert.equal(m.appels.length, 0);
  assert.ok(await essayerSonnerie({ essai: 'sonnerie' }, l)); assert.deepEqual(await essayerSonnerie({ essai: 'fin' }, l), { essai: 'terminé' }); assert.deepEqual(m.appels.map((x) => [x.eventType, x.alertKey]), [['ALERT', 'horsfiltre-exercice'], ['RESOLVE', 'horsfiltre-exercice']]); assert.match(m.appels[0].details, /Personne n’est bloqué/);
  await assert.rejects(essayerSonnerie({ essai: 'x' }, l), /sonnerie/); await assert.rejects(essayerSonnerie({ essai: 'sonnerie' }, undefined), /PARAM_ALARME/); await assert.rejects(essayerSonnerie({ essai: 'sonnerie' }, monde(null).alarme()), /clé absente/);
});
test('alertes : sans Coulisses ou sans e-mails, la fonction refuse de tourner à vide', () => {
  const coulisses = { pool: 'p', client: 'c', url: 'https://c.fr', essayeurs: [] }, courriel = { expediteur: 'e', ensemble: 's', copieInterne: 'i', urlSite: 'https://a.fr' };
  exigerPourAlertes({ ...CONFIG, coulisses, courriel }); for (const c of [CONFIG, { ...CONFIG, coulisses }, { ...CONFIG, courriel }]) assert.throws(() => exigerPourAlertes(c), /exigent/);
});
