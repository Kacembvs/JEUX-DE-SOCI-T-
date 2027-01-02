// Six téléphones simulés jouent ensemble : salon, parties, coupure, retour, arrêt.
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const relay = require('./mini-relay.js'), web = path.join(__dirname, '../web'), out = process.env.SHOTS;
const srv = http.createServer((q, r) => { const f = path.join(web, q.url === '/' ? 'index.html' : q.url.split('?')[0]); fs.readFile(f, (e, b) => { r.writeHead(e ? 404 : 200, { 'content-type': f.endsWith('.html') ? 'text/html' : f.endsWith('.js') ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : 'font/ttf' }); r.end(b); }); }).listen(8123);
(async () => {
  let r1 = relay(8201); const r2 = relay(8202);
  const br = await chromium.launch(), errs = [];
  const sizes = [[390, 844], [375, 667], [360, 640], [412, 915], [844, 390], [820, 1180]];
  const open = async (i, ctx) => {
    ctx = ctx || await br.newContext({ viewport: { width: sizes[i][0], height: sizes[i][1] }, hasTouch: true });
    const p = await ctx.newPage();
    p.on('pageerror', e => errs.push(i + ': ' + e.message));
    await p.addInitScript(() => { window.KOLONN_RELAYS = ['ws://localhost:8201', 'ws://localhost:8202']; window.KOLONN_BOT_MS = 60; });
    await p.goto('http://localhost:8123/'); return p;
  };
  const shot = (p, n) => out && p.screenshot({ path: `${out}/${n}.png` });
  const P = []; for (let i = 0; i < 6; i++) P.push(await open(i));
  await shot(P[0], 'accueil'); await shot(P[2], 'accueil-petit');
  await P[0].fill('#name', 'Kacem'); await P[0].click('[data-do=create]');
  const code = (await P[0].textContent('.bigcode')).trim(); assert.match(code, /^[A-Z]{5}$/);
  const names = ['', '<b>Ikra', 'Yassine', 'Sofia', 'Mehdi'];
  for (let i = 1; i < 5; i++) { await P[i].fill('#name', names[i]); await P[i].fill('#code', code.toLowerCase()); await P[i].click('[data-do=join]'); await P[i].waitForSelector('.seats'); }
  await P[0].click('[data-do=addbot]'); await P[1].waitForFunction(() => document.querySelectorAll('.seats li').length === 7);
  await shot(P[0], 'salon');
  await P[0].evaluate(() => { Engine.MAX = 6; }); // pour essayer une partie complète sans 15 téléphones
  await P[5].fill('#name', 'Trop'); await P[5].fill('#code', code); await P[5].click('[data-do=join]');
  await P[5].waitForFunction(() => document.querySelector('#toast').textContent.includes('complète'));
  await P[0].click('[data-do=start]');
  for (let i = 0; i < 5; i++) await P[i].waitForSelector('.game');

  // Un pas de jeu au hasard pour un téléphone, par de vrais touchers.
  const step = p => p.evaluate(() => {
    const q = s => [...document.querySelectorAll(s)], any = a => a[Math.floor(Math.random() * a.length)];
    if (document.querySelector('.sheet')) { const n = q('.sheet [data-do=next]')[0]; if (n) { window.__w = (window.__w || 0) + 1; if (window.__w > 40) { window.__w = 0; n.click(); } } return 'feuille'; }
    const h = document.querySelector('.hint'); if (!h || !h.classList.contains('go')) return '';
    const t = h.textContent, mine = q('.me .card.tap');
    if (t.startsWith('Retourne')) any(mine).click();
    else if (t.startsWith('À toi')) q(Math.random() < .3 ? '[data-do=pile]' : '[data-do=deck]')[0].click();
    else if (t.startsWith('Remplace')) Math.random() < .6 ? q('[data-do=pile]')[0].click() : any(mine).click();
    else any(mine).click();
    return t;
  });
  const overflow = async tag => { for (let i = 0; i < P.length; i++) { const o = await P[i].evaluate(() => { const g = document.querySelector('.game'); if (!g) return null; const bad = []; for (const e of document.querySelectorAll('.me .card,.emo button,.opp,.pile,.hint,.bar')) { const r = e.getBoundingClientRect(); if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) bad.push(e.className + Math.round(r.bottom)); } const a = document.querySelector('.others').getBoundingClientRect(), b = document.querySelector('.piles').getBoundingClientRect(), h = document.querySelector('.hint').getBoundingClientRect(), m = document.querySelector('.me').getBoundingClientRect(); if (innerHeight > innerWidth && (a.bottom > b.top + 1 || h.bottom > m.top + 1)) bad.push('chevauchement'); return bad; }); if (o && o.length) console.log(tag, sizes[i], o.slice(0, 4)); } };
  const play = async (until, max = 40000) => { const t0 = Date.now(); for (let n = 0; n < max; n++) { if (Date.now() - t0 > 90000) { for (const p of P.slice(0, 5)) if (!p.isClosed()) { console.log(await p.evaluate(() => [document.querySelector('.hint')?.textContent, document.querySelector('.bar p')?.textContent, document.querySelector('.sheet')?.textContent.slice(0, 150), document.querySelectorAll('.me .back').length, document.querySelectorAll('.opp .back').length].join(' | '))); } throw new Error('bloqué : ' + until); } for (const p of P.slice(0, 5)) if (!p.isClosed()) await step(p); if (await until(n)) return n; await new Promise(r => setTimeout(r, 15)); } throw new Error('délai dépassé : ' + until); };
  await play(n => n > 25); await overflow('à 6');
  for (let i = 0; i < 5; i++) await shot(P[i], 'table-' + i);

  // Un relais tombe : la partie continue sur l'autre.
  for (const c of r1.clients) c.terminate(); r1.close(); await play(n => n > 15); console.log('relais coupé : ok');
  // Un joueur ferme l'application puis la rouvre.
  const ctx = P[2].context(); await P[2].close(); P[2] = await open(2, ctx); await P[2].click('[data-do=resume]'); await P[2].waitForSelector('.game'); console.log('retour invité : ok');
  // L'hôte ferme l'application puis la rouvre.
  const c0 = P[0].context(), before = await P[1].textContent('.bar p'); await P[0].close(); P[0] = await open(0, c0); await P[0].click('[data-do=resume]'); await P[0].waitForSelector('.game');
  assert.equal(await P[0].textContent('.bar p'), before); console.log('retour hôte : ok');
  await P[1].click('[data-do=react]'); await P[1].click('.picker [data-do=emo]');
  await play(async () => (await P[1].$('.sheet')) !== null && /Fin|gagne|Égalité/.test(await P[1].textContent('.sheet h2'))); await shot(P[1], 'scores');
  await play(async () => (await P[1].$('.sheet')) && /gagne|Égalité/.test(await P[1].textContent('.sheet h2'))); await shot(P[1], 'fin');
  const t = await Promise.all([0, 1, 2, 3, 4].map(async i => { if (!await P[i].$('.sheet')) await P[i].click('[data-do=scores]'); return P[i].textContent('.sheet table'); }));
  assert.ok(t.every(x => x === t[0]), 'scores différents'); console.log('partie complète, mêmes scores partout : ok');
  // Un joueur disparaît : un robot prend sa place après 30 s.
  await P[0].click('.sheet [data-do=start]'); await P[1].waitForFunction(() => document.querySelector('.bar p').textContent.startsWith('Manche 1'));
  await P[4].context().setOffline(true); await P[4].close(); P[4] = { isClosed: () => true };
  await P[0].waitForFunction(() => document.querySelectorAll('.opp.off').length === 1, null, { timeout: 40000 });
  const t0 = Date.now(); await play(async () => (await P[1].$('.sheet')) !== null, 1e5); console.log('joueur parti, manche finie : ok', Math.round((Date.now() - t0) / 1000) + ' s');
  await P[0].click('.sheet [data-do=close]').catch(() => {}); await P[0].click('[data-do=menu]'); await P[0].click('.sheet [data-do=quit]');
  await P[1].waitForFunction(() => document.querySelector('#toast').textContent.includes('arrêté')); await P[1].waitForSelector('#name'); console.log('arrêt par l\'hôte : ok');
  // Seul contre les robots, toutes tailles d'écran.
  P.length = 0; for (let i = 0; i < 6; i++) { const p = await open(i); P.push(p); await p.click(`[data-do=bots][data-n="${[1, 2, 3, 4, 5, 5][i]}"]`); await p.click('[data-do=solo]'); await p.waitForSelector('.game'); }
  for (let n = 0; n < 14; n++) for (const p of P) await step(p);
  await P[0].waitForTimeout(500); await overflow('solo'); for (let i = 0; i < 6; i++) await shot(P[i], 'solo-' + i);
  assert.deepEqual(errs, []); console.log('TOUT EST BON');
  await br.close(); srv.close(); r2.close(); process.exit(0);
})().catch(e => { console.error('ÉCHEC', e); process.exit(1); });
