// Quelqu'un arrive en cours de partie : il regarde, demande à jouer, l'hôte décide.
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const web = path.join(__dirname, '../web'), out = process.env.SHOTS;
http.createServer((q, r) => fs.readFile(path.join(web, q.url === '/' ? 'index.html' : q.url), (e, b) => { r.writeHead(e ? 404 : 200, { 'content-type': q.url.endsWith('.js') ? 'text/javascript' : q.url.endsWith('.css') ? 'text/css' : q.url === '/' ? 'text/html' : 'font/ttf' }); r.end(b); })).listen(8125);
(async () => {
  require('./mini-relay.js')(8204); const b = await chromium.launch(), errs = [], size = [[390, 800], [360, 640], [844, 390]];
  const open = async (i, name, ctx) => { ctx = ctx || await b.newContext({ viewport: { width: size[i][0], height: size[i][1] }, hasTouch: true, isMobile: true }); const p = await ctx.newPage(); p.on('pageerror', e => errs.push(name + ' ' + e.message)); await p.addInitScript(() => { window.KOLONN_RELAYS = ['ws://localhost:8204']; window.KOLONN_BOT_MS = 120; }); await p.goto('http://localhost:8125/'); return p; };
  const join = async (p, name, code) => { await p.fill('#name', name); await p.fill('#code', code); await p.tap('[data-do=join]'); };
  const shot = (p, n) => out && p.screenshot({ path: `${out}/${n}.png` });
  const clean = async (p, tag) => assert.deepEqual(await p.evaluate(() => { const el = [...document.querySelectorAll('.bar p, .bar .asks, .bar .icon, .opp:not(.blank), .pile, .hint, .watch > header, .story, .watch > .btn, .watch > .lead, .me .grid > .card, .tools .tool')], R = el.map(e => e.getBoundingClientRect()), o = []; R.forEach((a, i) => { if (a.left < -1 || a.top < -1 || a.right > innerWidth + 1 || a.bottom > innerHeight + 1) o.push('dehors ' + el[i].className); for (let j = i + 1; j < R.length; j++) { const c = R[j]; if (Math.min(a.right, c.right) - Math.max(a.left, c.left) > 1 && Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top) > 1) o.push(el[i].className + ' x ' + el[j].className); } }); return o; }), [], tag);
  const H = await open(0, 'hôte'); await H.fill('#name', 'Kacem'); await H.tap('[data-do=create]'); const code = (await H.textContent('.bigcode')).trim();
  for (let i = 0; i < 3; i++) await H.tap('[data-do=addbot]'); await H.tap('[data-do=start]'); await H.waitForSelector('.game');
  const step = () => H.evaluate(() => { const h = document.querySelector('.hint'); if (document.querySelector('.sheet') || !h.classList.contains('go')) return; const t = h.textContent, c = [...document.querySelectorAll('.me .card.tap')]; if (t.startsWith('À toi')) document.querySelector('[data-do=deck]').click(); else if (c.length) c[Math.floor(Math.random() * c.length)].click(); });
  const play = async (f, ms = 60000) => { const t = Date.now(); while (!await f()) { if (Date.now() - t > ms) throw Error('trop long'); await step(); await H.waitForTimeout(25); } };
  await play(() => H.evaluate(() => !!document.querySelector('.opp.on') || document.querySelector('.hint').textContent.startsWith('À')));
  const S = await open(1, 'Sofia'); await join(S, 'Sofia', code); await S.waitForSelector('.watch'); const L = await open(2, 'Omar'); await join(L, 'Omar', code); await L.waitForSelector('.watch');
  assert.equal(await S.locator('.opp:not(.blank)').count(), 4); let n = 0; await play(async () => (await S.locator('.story p').count()) === 3 && ++n > 10); await S.waitForTimeout(3000);
  await clean(S, 'spectateur'); await clean(L, 'spectateur paysage'); await shot(S, 's1'); await shot(L, 's2'); console.log('spectateurs : ok,', await S.textContent('.story p:last-child'));
  await S.tap('[data-do=ask]'); await H.waitForSelector('.asks'); await S.waitForFunction(() => document.querySelector('[data-do=ask]').disabled); await H.waitForTimeout(3000); await clean(H, 'hôte avec demande'); await shot(H, 's3');
  await H.tap('.asks'); await shot(H, 's4'); await H.tap('[data-do=deny]'); await S.waitForFunction(() => !document.querySelector('[data-do=ask]').disabled); await H.waitForTimeout(4500); assert.equal(await H.locator('.asks').count(), 0); console.log('refus, sans relance automatique : ok');
  // Accepté pour la fin de la manche.
  await S.tap('[data-do=ask]'); await H.waitForSelector('.asks'); await H.tap('.asks'); await H.tap('[data-do=admit][data-n="0"]'); await S.waitForFunction(() => document.querySelector('.watch').textContent.includes('Accepté')); await clean(S, 'accepté');
  await play(async () => !!await H.$('.sheet [data-do=start]')); await shot(H, 's5'); await H.tap('.sheet [data-do=start]'); await S.waitForSelector('.me .grid');
  assert.match(await S.textContent('.bar p'), /^Manche 1/); assert.equal(await S.locator('.opp:not(.blank)').count(), 4); assert.match(await S.textContent('.me > header'), /total 0/);
  await S.waitForFunction(() => document.querySelector('.hint').textContent.startsWith('Retourne')); for (const i of [0, 5]) await S.tap(`.me [data-pos="${i}"]`); await S.waitForFunction(() => document.querySelectorAll('.me .back').length === 10); console.log('entrée à la fin de la manche, scores à zéro : ok');
  // Omar entre tout de suite : tout repart.
  await L.tap('[data-do=ask]'); await H.waitForSelector('.asks'); await H.tap('.asks'); await H.tap('[data-do=admit][data-n="1"]'); await L.waitForSelector('.me .grid'); await S.waitForFunction(() => document.querySelectorAll('.me .back').length === 12); console.log('entrée immédiate : ok');
  // Un spectateur qui ferme et rouvre retrouve sa place, l'hôte peut le retirer.
  let N = await open(1, 'Lina'); await join(N, 'Lina', code); await N.waitForSelector('.watch'); const c = N.context(); await N.close(); N = await open(1, 'Lina', c); await N.tap('[data-do=resume]'); await N.waitForSelector('.watch');
  await H.tap('[data-do=menu]'); assert.equal(await H.locator('.sheet .seats li').count(), 1); await H.tap('[data-do=unwatch]'); await N.waitForSelector('#name'); console.log('retrait d\'un spectateur : ok');
  assert.deepEqual(errs, []); console.log('TOUT EST BON'); process.exit(0);
})().catch(e => { console.error('ÉCHEC', e.message.slice(0, 900)); process.exit(1); });
