// Avec de vrais appuis du doigt : piocher, jeter, retourner une carte. Sur plusieurs écrans, à 2 et à 6.
const { chromium } = require('playwright'), assert = require('assert'), path = require('path'), out = process.env.SHOTS;
(async () => {
  const b = await chromium.launch(); let k = 0;
  for (const [w, h] of [[390, 844], [375, 667], [360, 640], [412, 915], [844, 390], [820, 1180]]) for (const bots of [1, 3, 5]) {
    const c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true }), p = await c.newPage();
    p.on('pageerror', e => { throw e; });
    await p.addInitScript(() => { window.KOLONN_BOT_MS = 120; });
    await p.goto('file://' + path.join(__dirname, '../web/index.html'));
    await p.tap(`[data-n="${bots}"]`); await p.tap('[data-do=solo]');
    for (const i of [0, 5]) await p.tap(`.me [data-pos="${i}"]`);
    const wait = s => p.waitForFunction(s => document.querySelector('.hint').textContent.startsWith(s), s);
    await wait('À toi'); await p.tap('[data-do=deck]'); await wait('Remplace'); await p.waitForTimeout(400);
    const v = await p.textContent('[data-slot=drawn]');
    const bad = () => p.evaluate(() => { const r = s => document.querySelector(s).getBoundingClientRect(), o = []; const L = innerWidth > innerHeight, t = r('.piles'), m = r('.me'), g = r('.hint'); for (const e of document.querySelectorAll('.piles > *, .hint, .me .card, .opp, .bar .icon')) { const q = e.getBoundingClientRect(); if (q.top < -1 || q.left < -1 || q.right > innerWidth + 1 || q.bottom > innerHeight + 1) o.push(e.className); } if (g.bottom > m.top + 1) o.push('hint/me ' + Math.round(g.bottom - m.top)); if (!L && r('.others').bottom > t.top + 1) o.push('autres/piles ' + Math.round(r('.others').bottom - t.top)); return o; });
    const o = await bad(); assert.deepEqual(o, [], `déborde ${w}x${h}, ${bots} robots`);
    if (out) await p.screenshot({ path: `${out}/j${k}a.png` });
    await p.tap('.toss'); await wait('Maintenant'); assert.equal(await p.textContent('[data-slot=pile]'), v);
    if (out) await p.screenshot({ path: `${out}/j${k++}b.png` });
    await p.tap('.toss'); await wait('Remplace'); await p.tap('[data-slot=pile]'); await wait('Maintenant');
    const n = await p.locator('.me .back').count(); await p.tap('.me .back >> nth=3');
    await p.waitForFunction(n => document.querySelectorAll('.me .back').length === n - 1, n); await c.close();
  }
  console.log('piocher, jeter, retourner : ok'); await b.close();
})().catch(e => { console.error('ÉCHEC', e); process.exit(1); });
