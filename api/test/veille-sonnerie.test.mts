// La ligne qui réveille : elle sonne une fois, recommence si ilert n'a pas répondu, et ne se tait que quand on sait que c'est fini.
// Aucun appel réel : ilert est toujours une fonction de ce fichier.
import assert from 'node:assert/strict';
import test from 'node:test';
import { StockageMemoire } from '../../shared/src/index.mts';
import { lireVeille, passage, veiller, type Veille } from '../src/coulisses/alertes.mts';
import { MagasinMemoire } from '../src/coulisses/magasin.mts';
import { CLES_ALERTE, creerIlert } from '../src/ilert.mts';
import { aSignaler, compter, juger, peutSonner, type EtatVeille, type Mesures, type Serie } from '../src/veille.mts';
import { lireCibles, mesurer, type Cibles } from '../src/veille-aws.mts';

const T0 = Date.parse('2027-01-20T10:00:00Z'), vide: Serie = { mois: [], cinq: [] };
type Temps = 'calme' | 'grave' | 'a_voir' | 'panne';
const mesuresA = (q: Date, quoi: Temps, x: Partial<Mesures> = {}): Mesures => {
  const il = (min: number, n: number): Serie => ({ mois: [], cinq: [{ t: new Date(+q - min * 6e4).toISOString(), n }] });
  return { demandes: il(5, 50), pannes: quoi === 'grave' ? il(5, 40) : quoi === 'a_voir' ? il(300, 9) : vide, refus: vide, limite: null, p95: 300, sortie: vide, fonctions: [], base: { lectures: [], ecritures: [], freins: vide }, courriels: { envoyes: [], rebonds: null, plaintes: null }, fichiers: { octets: 0, analyses: [], analyse: [], bloques: [], rates: [] }, journaux: [], ...x };
};
function monde(o: { sansLigne?: boolean; cleAbsente?: boolean } = {}) {
  const magasin = new MagasinMemoire(), m = { temps: 'calme' as Temps, ilert: true, sons: [] as string[], textes: [] as string[], pousses: [] as string[], journal: [] as Record<string, unknown>[], mesurees: 0, casse: new Set<string>() };
  const garde = <A extends unknown[], R>(nom: string, f: (...a: A) => Promise<R>) => async (...a: A): Promise<R> => { if (m.casse.has(nom) || m.casse.has(`${nom}:${String(a[1])}`)) throw new Error('mémoire en panne'); return f(...a); };
  const lent = { lire: garde('lire', magasin.lire.bind(magasin)), ecrire: garde('ecrire', magasin.ecrire.bind(magasin)), lister: garde('lister', magasin.lister.bind(magasin)), supprimer: magasin.supprimer.bind(magasin), echus: garde('echus', magasin.echus.bind(magasin)), cles: magasin.cles.bind(magasin) } as unknown as MagasinMemoire;
  const appeler = async (quoi: string, texte = '') => { await new Promise((r) => setImmediate(r)); if (!m.ilert) throw new Error('ilert : code 503'); m.sons.push(quoi); m.textes.push(texte); };
  const v: Veille = { budget: 5, mesurer: async (q) => { m.mesurees++; if (m.temps === 'panne') throw Object.assign(new Error('refusé'), { name: 'AccessDeniedException' }); return mesuresA(q, m.temps); }, ...(o.sansLigne ? {} : { sonner: (t: string, x: string) => appeler(t, x), cesser: () => appeler('fin'), prete: async () => !o.cleAbsente }) };
  const d = { magasin: lent, alertes: { urlAdministration: 'https://admin.exemple.fr', pousser: async (_: unknown, x: { texte: string }) => { m.pousses.push(x.texte); return 'ok'; } } } as any;
  const a = (min: number, temps?: Temps) => { if (temps) m.temps = temps; return veiller({ maintenant: new Date(T0 + min * 6e4), deps: { journal: (e: Record<string, unknown>) => { m.journal.push(e); } } } as any, d, v); };
  return { m, a, d, v, magasin, etat: () => lireVeille(magasin), abonner: () => magasin.ecrire('EQUIPE', 'alertes#abo-x', { endpoint: 'https://a' }, 0) };
}
const BLOQUES = 'Hors Filtre : des gens sont bloqués';

test('sonnerie : elle part au premier contrôle grave, une seule fois, dit quoi faire, et s’arrête au deuxième contrôle calme', async () => {
  const { m, a, etat } = monde(); await a(0); assert.deepEqual(m.sons, []);
  await a(10, 'grave'); assert.deepEqual(m.sons, [BLOQUES]); assert.match(m.textes[0]!, /ont échoué en un quart d’heure/); assert.match(m.textes[0]!, /https:\/\/admin\.exemple\.fr\/#pilotage\/plateforme/);
  await a(15); await a(20); await a(30); assert.equal(m.sons.length, 1, 'une panne, une sonnerie');
  await a(40, 'calme'); assert.equal(m.sons.length, 1, 'un seul contrôle calme ne prouve rien'); await a(50); assert.deepEqual(m.sons, [BLOQUES, 'fin']); await a(60); await a(70); assert.equal(m.sons.length, 2);
  await a(80, 'grave'); assert.equal(m.sons.length, 3, 'une nouvelle panne sonne de nouveau'); assert.equal((await etat())!.alarme!.calmes, 0);
});
test('sonnerie : après la panne, « à voir » pendant 24 heures n’entretient pas l’alarme, et ne la coupe pas au premier contrôle', async () => {
  const { m, a } = monde(); await a(0, 'grave'); await a(10, 'a_voir'); assert.equal(m.sons.length, 1); await a(20, 'grave'); await a(30, 'a_voir'); assert.deepEqual(m.sons, [BLOQUES], 'ça clignote : la même alarme'); await a(40); assert.deepEqual(m.sons, [BLOQUES, 'fin']);
});
test('sonnerie : ilert ne répond pas, on réessaie cinq minutes plus tard, sans refaire de mesure, et pour la fin aussi', async () => {
  const { m, a } = monde(); m.ilert = false; assert.equal((await a(0, 'grave')).jointe, false); assert.equal(m.mesurees, 1);
  m.ilert = true; assert.equal((await a(5)).jointe, true); assert.equal(m.mesurees, 1); assert.deepEqual(m.sons, [BLOQUES]);
  await a(10, 'calme'); m.ilert = false; await a(20); m.ilert = true; assert.equal(m.sons.length, 1); await a(25); assert.deepEqual(m.sons, [BLOQUES, 'fin']);
  assert.ok(m.journal.some((e) => e.evenement === 'sonnerie_en_echec') && m.journal.some((e) => e.evenement === 'fin_de_sonnerie_en_echec'));
});
test('sonnerie : ilert revient quand la panne se calme déjà, on ne réveille personne pour rien', async () => {
  const { m, a } = monde(); m.ilert = false; await a(0, 'grave'); m.ilert = true; await a(10, 'calme'); await a(20); assert.deepEqual(m.sons, []); await a(30, 'grave'); assert.deepEqual(m.sons, [BLOQUES]);
});
test('sonnerie : la fonction meurt après avoir réservé l’appel, le passage suivant sonne quand même', async () => {
  const { m, a, magasin } = monde(); await magasin.ecrire('VEILLE', 'sonnerie', { active: false, le: new Date(T0).toISOString(), essaiLe: new Date(T0).toISOString() }, 0);
  await a(1, 'grave'); assert.equal(m.sons.length, 0, 'un autre passage est en train d’appeler'); await a(6); assert.equal(m.sons.length, 1);
});
test('sonnerie : deux passages en même temps n’appellent qu’une fois, pour sonner comme pour finir', async () => {
  const { m, a } = monde(); await Promise.all([a(0, 'grave'), a(0)]); assert.deepEqual(m.sons, [BLOQUES]); await a(10, 'calme'); await Promise.all([a(20), a(20), a(20)]); assert.deepEqual(m.sons, [BLOQUES, 'fin']);
});
test('sonnerie : une mémoire en panne ne fait jamais taire l’alarme, ni ne l’arrête', async () => {
  for (const casse of [['lire'], ['ecrire'], ['lire', 'ecrire', 'lister'], ['lire:etat'], ['lire:sonnerie'], ['ecrire:sonnerie']]) { const { m, a } = monde(); m.casse = new Set(casse); await a(0, 'grave').catch(() => {}); assert.deepEqual(m.sons, [BLOQUES], casse.join()); }
  for (const casse of [['lire'], ['lire:etat'], ['lire:sonnerie']]) { const { m, a } = monde(); await a(0, 'grave'); m.casse = new Set(casse); for (const t of [10, 20, 30]) await a(t, 'calme').catch(() => {}); assert.deepEqual(m.sons, [BLOQUES], casse.join()); }
});
test('sonnerie : un état abîmé est refait, et il faut toujours deux contrôles calmes pour finir', async () => {
  for (const abime of [null, 'x', {}, { vuLe: 3 }, { vuLe: '2027-01-20T10:00:00Z', voyants: [] }]) {
    const { m, a, magasin, etat } = monde(); await a(0, 'grave'); await magasin.ecrire('VEILLE', 'etat', abime, 1); assert.equal(await etat(), undefined);
    await a(10, 'calme'); assert.equal(m.sons.length, 1, JSON.stringify(abime)); assert.ok(await etat()); await a(20); assert.deepEqual(m.sons, [BLOQUES, 'fin']);
  }
});
test('sonnerie : l’écran ne promet une sonnerie que si la clé se lit et si la veille tourne', async () => {
  const q = (min: number) => new Date(T0 + min * 6e4), pret = monde(); await pret.a(0); assert.equal(peutSonner(await pret.etat(), q(5)), true); assert.equal(peutSonner(await pret.etat(), q(26)), false, 'une veille arrêtée ne sonnera pas');
  for (const o of [{ sansLigne: true }, { cleAbsente: true }]) { const { a, etat } = monde(o); await a(0); assert.equal(peutSonner(await etat(), q(1)), false); } assert.equal(peutSonner(undefined, q(0)), false);
});
test('sans sonnerie : ce qui s’aggrave prévient quand même le téléphone, une fois, même la nuit', async () => {
  const { m, a, abonner } = monde({ sansLigne: true }), nuit = 12 * 60; await abonner(); await a(0, 'a_voir'); await a(10); assert.equal(m.pousses.length, 1);
  await a(nuit, 'grave'); await a(nuit + 10); assert.equal(m.pousses.length, 2); assert.match(m.pousses[1]!, /quart d’heure/); await a(nuit + 20, 'a_voir'); await a(24 * 60); await a(24 * 60 + 10); assert.equal(m.pousses.length, 2, 'le même incident, redevenu moins grave');
});
test('nuit : une panne nocturne ne fait pas répéter au matin ce qui était déjà connu', async () => {
  const { m, a, d, v, abonner } = monde(); await abonner(); let cher = true; const avant = v.mesurer; v.mesurer = async (q) => ({ ...(await avant(q)), p95: cher ? 9000 : 300, demandes: mesuresA(q, 'calme').demandes });
  await a(0); await a(10); assert.equal(m.pousses.length, 1, 'trop lente'); await a(12 * 60, 'grave'); assert.equal(m.pousses.length, 2); await a(12 * 60 + 10, 'calme'); await a(12 * 60 + 20); await a(22 * 60); assert.equal(m.pousses.length, 2); cher = false; assert.ok(d);
});

test('aveugle : trois lectures ratées de suite se disent, sans sonner ; l’heure affichée reste celle de la dernière vraie mesure', async () => {
  const { m, a, etat, abonner } = monde(); await abonner(); await a(0); const vraie = (await etat())!.vuLe;
  await a(10, 'panne'); await a(15); assert.equal(aSignaler(await etat()).length, 0); assert.equal(m.pousses.length, 0);
  await a(20); const e = (await etat())!; assert.deepEqual(aSignaler(e).map((x) => x.cle), ['mesure']); assert.equal(e.vuLe, vraie); assert.equal(e.suivis.mesure!.depuis, new Date(T0 + 6e5).toISOString()); assert.equal(m.pousses.length, 1); assert.match(m.pousses[0]!, /ne répondent plus/);
  await a(25); await a(30); assert.equal(m.pousses.length, 1, 'une seule fois'); assert.equal(m.sons.length, 0); assert.ok(m.journal.some((x) => x.evenement === 'veille_aveugle' && x.erreur === 'AccessDeniedException'));
  await a(35, 'calme'); const f = (await etat())!; assert.equal(f.muets, 0); assert.ok(!f.voyants.some((x) => x.cle === 'mesure')); assert.equal(f.passe[0]!.cle, 'mesure');
});
test('aveugle : une alarme en cours ne s’arrête pas parce qu’on ne voit plus rien', async () => {
  const { m, a } = monde(); await a(0, 'grave'); for (const t of [10, 15, 20, 25, 60]) await a(t, 'panne'); assert.deepEqual(m.sons, [BLOQUES]); await a(70, 'calme'); assert.equal(m.sons.length, 1); await a(80); assert.deepEqual(m.sons, [BLOQUES, 'fin']);
});
test('aveugle dès l’installation : aucun zéro n’est présenté comme une mesure, et l’équipe est prévenue', async () => {
  const { m, a, etat, abonner } = monde(); await abonner(); for (const t of [0, 5, 10]) await a(t, 'panne'); assert.equal(await etat(), undefined); assert.equal(m.pousses.length, 1); await a(15, 'calme'); assert.equal((await etat())!.muets, 0);
});

const passer = (w: ReturnType<typeof monde>, min: number, plus: object = {}) => passage({ stockage: new StockageMemoire(), maintenant: () => new Date(T0 + min * 6e4), journal: (e: Record<string, unknown>) => { w.m.journal.push(e); }, coulisses: w.d, veille: w.v, ...plus } as any);
test('passage : la veille passe avant tout, même si la liste des candidats ne se lit plus', async () => {
  const w = monde(); w.m.temps = 'grave'; w.m.casse = new Set(['lister']); await assert.rejects(passer(w, 0)); assert.deepEqual(w.m.sons, [BLOQUES]);
});
test('passage : la preuve de passage n’est laissée que s’il est allé au bout et si la ligne répond', async () => {
  const w = monde(), notes: string[] = [], plus = { noterPassageAlertes: async (le: string) => { notes.push(le); } }; await passer(w, 0, plus); assert.deepEqual(notes, [new Date(T0).toISOString()]);
  w.m.temps = 'grave'; w.m.ilert = false; await passer(w, 10, plus); assert.equal(notes.length, 1, 'ilert coupé'); w.m.ilert = true; await passer(w, 15, plus); assert.equal(notes.length, 2);
  w.m.casse = new Set(['lister']); await assert.rejects(passer(w, 30, plus)); assert.equal(notes.length, 2); w.m.casse.clear();
  assert.equal((await passer(w, 40, { noterPassageAlertes: async () => { throw new Error('refusé'); } })).echecs, 1, 'une preuve refusée se voit, sans rien casser');
});

test('ilert : chaque source a sa clé, et la clé d’intégration ne sort que dans le corps de la demande', async () => {
  assert.equal(new Set(Object.values(CLES_ALERTE)).size, Object.keys(CLES_ALERTE).length); const vus: { url: string; corps: any; o: RequestInit }[] = [], cle = 'cle-imprevisible-de-test';
  const f = (statut: number) => (async (url: string, o: RequestInit) => { vus.push({ url, corps: JSON.parse(String(o.body)), o }); return new Response('', { status: statut }); }) as unknown as typeof fetch;
  for (const k of [CLES_ALERTE.site, CLES_ALERTE.plateforme]) { const l = creerIlert(async () => cle, k, f(202)); await l.sonner('t', 'x'); await l.cesser(); } assert.deepEqual(vus.map((x) => `${x.corps.eventType} ${x.corps.alertKey}`), ['ALERT horsfiltre-production', 'RESOLVE horsfiltre-production', 'ALERT horsfiltre-plateforme', 'RESOLVE horsfiltre-plateforme']);
  assert.ok(vus.every((x) => !x.url.includes(cle) && !JSON.stringify(x.o.headers).includes(cle))); await assert.rejects(creerIlert(cle, CLES_ALERTE.site, f(401)).sonner('t', 'x'), (e: Error) => /401/.test(e.message) && !e.message.includes(cle));
  const n = vus.length; await assert.rejects(creerIlert(async () => undefined, CLES_ALERTE.plateforme, f(202)).sonner('t', 'x'), /clé absente/); assert.equal(vus.length, n, 'sans clé, aucun appel');
});

const QUATRE: Cibles = { fonctions: [{ cle: 'api', nom: 'horsfiltre-api', go: .25 }, { cle: 'coulisses', nom: 'horsfiltre-coulisses', go: .5 }, { cle: 'alertes', nom: 'horsfiltre-alertes', go: .25 }, { cle: 'moteur', nom: 'horsfiltre-moteur-cv', go: 2 }], api: ['x'], table: 't', index: ['GSI2', 'GSI3', 'GSI5'], ensemble: 'e', seau: 's', antivirus: 'v', budget: 5, limite: 10 };
test('configuration : plusieurs fonctions, et une limite lue, jamais devinée', () => {
  assert.deepEqual(lireCibles(JSON.stringify(QUATRE)), QUATRE);
  for (const limite of [0, -1, 1.5, '10', null]) assert.equal(lireCibles(JSON.stringify({ ...QUATRE, limite }))!.limite, undefined, String(limite));
  for (const f of [{ cle: 'autre', nom: 'x', go: 1 }, { cle: 'api', nom: '', go: 1 }, { cle: 'api', nom: 'x', go: 0 }, { cle: 'constructor', nom: 'x', go: 1 }]) assert.equal(lireCibles(JSON.stringify({ ...QUATRE, fonctions: [f] })), undefined, f.cle); assert.equal(lireCibles(JSON.stringify({ ...QUATRE, fonctions: [QUATRE.fonctions[0], QUATRE.fonctions[0]] })), undefined, 'deux fois la même');
});
test('plusieurs fonctions : les pannes de chacune comptent, les alertes ont leur question, et le coût dit qui', () => {
  const q = new Date(T0), s = (n: number): Serie => ({ mois: [{ jour: '2027-01-19', n: n * 1e6 }], cinq: [{ t: new Date(T0 - 36e5).toISOString(), n }] });
  const avec = (erreurs: Partial<Record<string, number>>) => { const m = mesuresA(q, 'calme', { fonctions: QUATRE.fonctions.map((f) => ({ cle: f.cle, go: f.go, appels: s(100), erreurs: s(erreurs[f.cle] ?? 0), duree: s(1) })), demandes: s(100) }), c = compter(m, 5, q); return { c, v: Object.fromEntries(juger(m, c, q).map((x) => [x.cle, x.niveau])) as Record<string, string> }; };
  assert.equal(avec({}).v.repond, 'ok'); assert.equal(avec({ coulisses: 5 }).v.repond, 'a_voir'); assert.equal(avec({ api: 2, coulisses: 2 }).v.repond, 'a_voir', 'elles s’additionnent');
  const a = avec({ alertes: 5 }).v; assert.deepEqual([a.repond, a.alertes, a.moteur], ['ok', 'a_voir', 'ok']); assert.equal(avec({ alertes: 2 }).v.alertes, 'ok');
  assert.deepEqual(avec({}).c.lignes.map((x) => x.nom).filter((n) => !/journaux/.test(n)).sort(), ['Fabriquer les CV', 'Le site et la réservation', 'Les Coulisses et l’administration', 'Les alertes', 'Recevoir les demandes']);
});
test('plusieurs fonctions : chacune est lue sous son nom, et le nombre de lectures reste gratuit', async () => {
  const lues: string[] = [], m = await mesurer({ send: async (c: any) => { lues.push(`${c.input.MetricName} ${(c.input.Dimensions ?? []).map((x: any) => x.Value).join()}`); return { Datapoints: [] }; } } as any, QUATRE, new Date(T0)); assert.equal(m.limite, 10);
  for (const f of QUATRE.fonctions) assert.ok(lues.includes(`Errors ${f.nom}`), f.nom); assert.ok(!lues.includes('Throttles horsfiltre-alertes'), 'une alerte retardée n’est pas une foule'); assert.ok(lues.length <= 60, String(lues.length)); assert.ok(lues.length * 6 * 24 * 31 < 300_000);
});
test('état : celui d’une version plus ancienne, sans alarme, se reprend sans erreur', async () => {
  const { m, a, magasin } = monde(); await a(0); const e = (await magasin.lire<EtatVeille>('VEILLE', 'etat'))!; delete e.valeur.alarme; delete e.valeur.sonne; await magasin.ecrire('VEILLE', 'etat', e.valeur, e.version); await a(10, 'grave'); assert.deepEqual(m.sons, [BLOQUES]);
});
