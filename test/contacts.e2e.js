// Joueurs récents : historique, messages avec accusés, absence, appels, invitations, blocage.
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const web = path.join(__dirname, '../web'), out = process.env.SHOTS;
http.createServer((q, r) => fs.readFile(path.join(web, q.url === '/' ? 'index.html' : q.url), (e, b) => { r.writeHead(e ? 404 : 200, { 'content-type': q.url.endsWith('.js') ? 'text/javascript' : q.url.endsWith('.css') ? 'text/css' : q.url === '/' ? 'text/html' : 'font/ttf' }); r.end(b); })).listen(8126);
(async () => {
  const relay = require('./mini-relay.js')(8205), wire = []; relay.spy = t => wire.push(t);
  const b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] }), errs = [];
  const open = async (w, h, ctx) => { ctx = ctx || await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, permissions: ['microphone'] }); const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.addInitScript(() => { window.KOLONN_RELAYS = ['ws://localhost:8205']; window.KOLONN_BOT_MS = 200; }); await p.goto('http://localhost:8126/'); return p; };
  const shot = (p, n) => out && p.screenshot({ path: `${out}/${n}.png` }), has = (p, s, t) => p.waitForFunction(([s, t]) => { const e = document.querySelector(s); return e && e.textContent.includes(t); }, [s, t], { timeout: 20000 });
  let K = await open(390, 800), S = await open(360, 640);
  assert.equal(await K.textContent('#friends'), '');
  await K.fill('#name', 'Kacem'); await K.tap('[data-do=create]'); const code = (await K.textContent('.bigcode')).trim();
  await S.fill('#name', 'Sofia'); await S.fill('#code', code); await S.tap('[data-do=join]'); await K.waitForFunction(() => document.querySelectorAll('.seats li').length === 3);
  await K.waitForFunction(() => !document.querySelector('[data-do=start]').disabled); await K.waitForTimeout(600); await K.tap('[data-do=start]'); await S.waitForSelector('.game');
  for (const p of [K, S]) await p.waitForFunction(() => Friends.hub.list.length === 1 && Friends.hub.online.size === 1, null, { timeout: 20000 });
  await S.tap('[data-do=menu]'); await S.tap('.sheet [data-do=quit]'); await K.tap('[data-do=menu]'); await K.tap('.sheet [data-do=quit]');
  await has(K, '#friends', 'Sofia'); await has(S, '#friends', 'Kacem'); await has(K, '#friends', 'en ligne'); await shot(K, 'c0'); console.log('historique après une partie : ok');
  // Un prénom en cours de frappe n'est pas effacé quand la liste bouge.
  await S.fill('#code', 'ABC');
  await K.tap('.who[data-f=open]'); await K.fill('#dmmsg', 'COUCOUPRIVE'); await K.tap('#dmsay button'); await has(S, '#friends em', '1'); assert.equal(await S.inputValue('#code'), 'ABC');
  await K.waitForSelector('.tick[aria-label="Reçu"]'); await S.waitForTimeout(300); assert.equal(await K.locator('.tick.read').count(), 0); await S.tap('.who[data-f=open]'); await K.waitForSelector('.tick.read', { timeout: 15000 }); console.log('reçu puis lu : ok');
  await S.fill('#dmmsg', 'Salut !'); await S.tap('#dmsay button'); await has(K, '#dmlog', 'Salut !'); await S.waitForSelector('.tick.read'); await shot(K, 'c1');
  // Sofia ferme le jeu : le message attend, puis arrive à son retour.
  const ctx = S.context(); await S.goto('about:blank'); await K.evaluate(() => { const h = Friends.hub; h.online.clear(); h.onChange(); }); await K.fill('#dmmsg', 'message en attente'); await K.tap('#dmsay button'); await K.waitForSelector('.tick[aria-label="En attente"]'); await shot(K, 'c2');
  // Kacem aussi ferme et rouvre : le message est toujours là.
  const kc = K.context(); await K.close(); K = await open(390, 800, kc); await S.close(); S = await open(360, 640, ctx); await has(S, '#friends em', '1'); await has(S, '#friends', 'message en attente'); await K.tap('.who[data-f=open]'); await K.waitForSelector('.tick[aria-label="Reçu"]', { timeout: 20000 }); assert.equal(await S.evaluate(() => Friends.hub.log(Friends.hub.list[0].id).filter(m => m.text === 'message en attente').length), 1); console.log('message à un absent : ok'); await K.tap('#dm [data-f=close]');
  // Appel : refus, puis appel réussi, micro, raccrochage, appel manqué.
  await K.waitForFunction(() => Friends.hub.online.size === 1); await K.tap('.round[data-f=call]'); await has(S, '#ring', 'Appel entrant'); await has(K, '#ring', 'Ça sonne'); await shot(S, 'c3'); await S.tap('[data-f=refuse]'); await has(K, '#toast', 'refusé'); assert.ok(await K.isHidden('#ring'));
  await S.tap('.round[data-f=call]'); await has(K, '#ring', 'Appel entrant'); await K.tap('[data-f=accept]'); for (const p of [K, S]) await p.waitForFunction(() => Friends.hub.cur && Friends.hub.cur.t0, null, { timeout: 30000 });
  const loud = p => p.waitForFunction(() => { const s = Friends.hub.cur.pc.getReceivers()[0].getSynchronizationSources()[0]; return s && s.audioLevel > 0.02; }, null, { timeout: 15000 }); await loud(K); await loud(S);
  await K.tap('[data-f=mute]'); await K.waitForFunction(() => Friends.hub.cur.mic === null); await K.tap('[data-f=mute]'); await K.waitForFunction(() => Friends.hub.cur.mic); await loud(S); await K.waitForTimeout(400); await shot(K, 'c4');
  const y = await K.evaluate(() => [document.querySelector('#ring').getBoundingClientRect().bottom, document.querySelector('#app').getBoundingClientRect().top]); assert.ok(y[1] >= y[0] - 1, 'bandeau sur le jeu'); assert.ok(await K.evaluate(() => { const B = document.querySelector('#ring').getBoundingClientRect(); return [...document.querySelectorAll('#ring i')].every(e => { const r = e.getBoundingClientRect(); return r.top >= B.top && r.bottom <= B.bottom && r.right <= B.right; }); }), 'boutons hors du bandeau'); await S.tap('[data-f=refuse]'); await has(K, '#toast', 'terminé'); assert.ok(await K.evaluate(() => !document.body.classList.contains('oncall') && !document.querySelector('audio'))); console.log('appel, refus, micro, raccrocher : ok');
  await K.tap('.round[data-f=call]'); await has(S, '#ring', 'Appel entrant'); await K.tap('[data-f=refuse]'); await has(S, '#friends', 'Appel manqué'); console.log('appel manqué : ok');
  await Promise.all([K.tap('.round[data-f=call]'), S.tap('.round[data-f=call]')]); for (const p of [K, S]) await p.waitForFunction(() => Friends.hub.cur && Friends.hub.cur.t0, null, { timeout: 30000 }); await K.tap('[data-f=refuse]'); await S.waitForFunction(() => !Friends.hub.cur); console.log('appels croisés : ok');
  // Invitation depuis l'accueil : la partie se crée, Sofia rejoint d'un appui.
  await K.tap('.mini-btn[data-f=invite]'); await S.waitForSelector('#invite:not([hidden])'); await shot(S, 'c5'); await S.tap('[data-f=joininv]'); await K.waitForFunction(() => document.querySelectorAll('.seats li').length === 3, null, { timeout: 15000 }); await S.waitForSelector('.seats'); console.log('invitation : ok');
  await S.tap('[data-do=quit]'); await K.waitForFunction(() => document.querySelector('#invites').textContent.includes('Sofia')); await shot(K, 'c6'); await K.tap('#invites [data-f=invite]'); await S.waitForSelector('#invite:not([hidden])'); await S.tap('[data-f=later]'); await K.tap('[data-do=quit]');
  // Blocage puis déblocage.
  await S.tap('.who[data-f=open]'); await S.tap('[data-f=more]'); await S.tap('[data-f=block]'); await K.waitForFunction(() => Friends.hub.online.size === 0); await K.evaluate(() => { const h = Friends.hub, i = h.list[0].id; h.online.set(i, Date.now()); h.write(i, 'tu me vois ?'); h.invite(i, 'ABCDE'); }); await S.waitForTimeout(1500);
  assert.ok(await S.evaluate(() => !Friends.hub.log(Friends.hub.list[0].id).some(m => m.text === 'tu me vois ?') && document.querySelector('#invite').hidden)); await S.tap('[data-f=all]'); await S.tap('[data-f=unblock]'); await has(S, '#friends', 'tu me vois ?'); console.log('bloquer, débloquer : ok');
  assert.ok(wire.length > 20 && !wire.some(t => /COUCOU|Salut|en attente|candidate|"invite"|"msg"/.test(t)), 'texte en clair'); console.log('rien en clair : ok');
  assert.deepEqual(errs, []); console.log('TOUT EST BON'); process.exit(0);
})().catch(e => { console.error('ÉCHEC', e.stack.slice(0, 900)); process.exit(1); });
