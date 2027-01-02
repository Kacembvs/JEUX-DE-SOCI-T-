// Aucun texte, bouton ou carte ne doit en toucher un autre, en ligne, sur tous les écrans, de 2 à 15 joueurs.
const { chromium } = require('playwright'), assert = require('assert'), path = require('path'), out = process.env.SHOTS;
const check = () => {
  const el = [...document.querySelectorAll('.bar p, .bar .icon, .opp:not(.blank), .pages button, .pile, .toss:not(.ghost), .hint, .me > header, .me .grid > .card, .tools .tool')], bad = [];
  const R = el.map(e => e.getBoundingClientRect()), nm = e => e.className || e.tagName + (e.textContent || '').slice(0, 12);
  R.forEach((a, i) => { if (a.left < -1 || a.top < -1 || a.right > innerWidth + 1 || a.bottom > innerHeight + 1) bad.push('dehors ' + nm(el[i])); for (let j = i + 1; j < R.length; j++) { const b = R[j]; if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) bad.push(nm(el[i]) + ' x ' + nm(el[j])); } });
  const h = document.querySelector('.hint'); if (h.scrollWidth > h.clientWidth + 1) bad.push('consigne coupée : ' + h.textContent);
  return [...new Set(bad)];
};
(async () => {
  const b = await chromium.launch(), errs = []; let small = 999;
  for (const [w, h] of [[360, 592], [360, 640], [375, 667], [360, 740], [390, 760], [393, 800], [412, 860], [430, 932], [740, 360], [844, 390], [915, 412], [820, 1180]]) for (const n of [2, 3, 4, 5, 6, 7, 10, 15]) {
    const c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true }), p = await c.newPage(), tag = `${w}x${h} à ${n}`;
    p.on('pageerror', e => errs.push(tag + ' ' + e.message));
    await p.addInitScript(() => { window.KOLONN_RELAYS = []; window.KOLONN_BOT_MS = 60; });
    await p.goto('file://' + path.join(__dirname, '../web/index.html')); await p.fill('#name', 'Abdelkarim M'); await p.tap('[data-do=create]');
    for (let i = 1; i < n; i++) await p.evaluate(() => document.querySelector('[data-do=addbot]').click());
    await p.evaluate(() => document.querySelector('[data-do=start]').click()); await p.waitForSelector('.game');
    const t = async s => { const o = await p.evaluate(check); assert.deepEqual(o, [], `${tag}, ${s}`); };
    await p.evaluate(() => document.fonts.ready); await t('début');
    for (const i of [0, 5]) await p.tap(`.me [data-pos="${i}"]`);
    // le lien est coupé exprès : la consigne affiche « Connexion perdue », on joue quand même
    await p.waitForFunction(() => document.querySelector('.pile .tap') && !document.querySelector('.opp.on'), null, { timeout: 15000 }); await p.waitForTimeout(80); await t('mon tour');
    await p.tap('[data-do=deck]'); await p.waitForSelector('.toss:not(.ghost)'); await t('piochée'); const cw = await p.evaluate(() => document.querySelector('.me .card').offsetWidth); small = Math.min(small, cw);
    if (out && ((w === 360 && h === 640) || (w === 393) || w === 844)) await p.screenshot({ path: `${out}/e${w}-${n}.png` });
    await p.tap('.toss'); await p.waitForFunction(() => document.querySelector('.toss').textContent.includes('Reprendre')); await t('jetée'); await c.close();
  }
  assert.deepEqual(errs, []); console.log('96 écrans sans chevauchement, plus petite carte :', small, 'px');
  // La table affichée suit celui qui joue, sans toucher l'écran.
  const p = await (await b.newContext({ viewport: { width: 393, height: 800 }, hasTouch: true, isMobile: true })).newPage(); await p.addInitScript(() => { window.KOLONN_BOT_MS = 400; });
  await p.goto('file://' + path.join(__dirname, '../web/index.html')); await p.tap('[data-do=bots][data-n="14"]'); await p.tap('[data-do=solo]'); for (const i of [0, 5]) await p.tap(`.me [data-pos="${i}"]`);
  const seen = new Set(); let follow = 0, all = 0, t0 = Date.now();
  while (Date.now() - t0 < 30000 && seen.size < 4) {
    const s = await p.evaluate(() => ({ go: document.querySelector('.hint').classList.contains('go'), page: document.querySelector('.pages [aria-pressed=true]').dataset.n, turn: (document.querySelector('.pages .on') || { dataset: {} }).dataset.n }));
    if (s.go && await p.$('.toss.ghost')) await p.tap('[data-do=deck]').catch(() => {}); else if (s.go) await p.tap('.me .card.tap >> nth=0').catch(() => {});
    if (s.turn !== undefined) { all++; if (s.page === s.turn) { follow++; seen.add(s.page); } } await p.waitForTimeout(60);
  }
  assert.equal(seen.size, 4); assert.ok(follow / all > .6, 'suivi ' + follow / all); console.log('les 4 pages défilent seules, bonne table affichée', Math.round(100 * follow / all), '% du temps');
  process.exit(0);
})().catch(e => { console.error('ÉCHEC', e.message, JSON.stringify(e.actual || '')); process.exit(1); });
