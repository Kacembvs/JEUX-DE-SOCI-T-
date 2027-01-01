// À l'écran : un robot ferme, le joueur a encore son tour complet (pioche comprise), puis le décompte.
const { chromium } = require('playwright'), assert = require('assert'), path = require('path'), out = process.env.SHOTS;
(async () => {
  const b = await chromium.launch(); let seen = 0;
  for (let g = 0; g < 14 && seen < 5; g++) {
    const p = await (await b.newContext({ viewport: { width: [390, 360][g % 2], height: [844, 640][g % 2] }, hasTouch: true, isMobile: true })).newPage();
    p.on('pageerror', e => { throw e; });
    await p.addInitScript(() => { window.KOLONN_BOT_MS = 90; });
    await p.goto('file://' + path.join(__dirname, '../web/index.html')); await p.tap(`[data-n="${[3, 5][g % 2]}"]`); await p.tap('[data-do=solo]');
    for (const i of [0, 5]) await p.tap(`.me [data-pos="${i}"]`);
    for (let t = 0; t < 400; t++) {
      await p.waitForFunction(() => document.querySelector('.hint').classList.contains('go') || /terminée/.test(document.querySelector('.hint').textContent));
      const h = await p.textContent('.hint'); if (/terminée/.test(h)) break;
      if (h.includes('ton dernier tour')) {
        seen++; assert.match(await p.textContent('.bar p'), /Dernier tour .* a fini/);
        if (out) await p.screenshot({ path: `${out}/d${seen}a.png` });
        await p.tap('[data-do=deck]'); await p.waitForSelector('.toss');
        const hid = await p.locator('.me .back').count();
        await p.tap(hid ? '.me .back >> nth=0' : '.me .card.tap >> nth=0');
        await p.waitForFunction(() => /Dernier tour joué|terminée/.test(document.querySelector('.hint').textContent));
        if (out) await p.screenshot({ path: `${out}/d${seen}b.png` });
        await p.waitForFunction(() => /terminée/.test(document.querySelector('.hint').textContent));
        assert.equal(await p.locator('.card.back').count(), 1 /* la pioche */);
        if (out) { await p.waitForTimeout(500); await p.screenshot({ path: `${out}/d${seen}c.png` }); }
        await p.waitForSelector('.sheet table', { timeout: 6000 }); break;
      }
      // Jeu lent : on remplace une carte visible, pour laisser un robot fermer.
      await p.tap('[data-do=deck]'); await p.waitForSelector('.toss'); await p.tap('.me .card.tap:not(.back) >> nth=0');
      await p.waitForFunction(() => !document.querySelector('.toss:not(.ghost)'));
    }
    await p.context().close();
  }
  assert.ok(seen >= 3, 'dernier tour pas assez vu : ' + seen); console.log('dernier tour complet avant le décompte : ok', seen, 'fois'); await b.close();
})().catch(e => { console.error('ÉCHEC', e); process.exit(1); });
