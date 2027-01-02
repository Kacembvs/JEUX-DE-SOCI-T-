// Trois téléphones : chat, vocal, appel. Le relais espion vérifie que rien ne passe en clair.
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const web = path.join(__dirname, '../web'), out = process.env.SHOTS;
const srv = http.createServer((q, r) => fs.readFile(path.join(web, q.url === '/' ? 'index.html' : q.url), (e, b) => { r.writeHead(e ? 404 : 200, { 'content-type': q.url.endsWith('.js') ? 'text/javascript' : q.url.endsWith('.css') ? 'text/css' : q.url === '/' ? 'text/html' : 'font/ttf' }); r.end(b); })).listen(8124);
(async () => {
  const relay = require('./mini-relay.js')(8203), wire = []; relay.spy = t => wire.push(t);
  const b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] }), errs = [], P = [];
  const open = async (i, ctx) => { ctx = ctx || await b.newContext({ viewport: { width: [390, 360, 412][i], height: [844, 640, 915][i] }, hasTouch: true, isMobile: true, permissions: ['microphone'] }); const p = await ctx.newPage(); p.on('pageerror', e => errs.push(i + ' ' + e.message)); await p.addInitScript(() => { window.KOLONN_RELAYS = ['ws://localhost:8203']; window.KOLONN_BOT_MS = 300; const R = window.Room; Object.defineProperty(window, 'Talk', { configurable: true, set(T) { Object.defineProperty(window, 'Talk', { value: class extends T { constructor(o) { super(o); window.__t = this; } }, writable: true }); } }); }); await p.goto('http://localhost:8124/'); return p; };
  for (let i = 0; i < 3; i++) P.push(await open(i));
  await P[0].fill('#name', 'Kacem'); await P[0].tap('[data-do=create]'); const code = (await P[0].textContent('.bigcode')).trim();
  for (const i of [1, 2]) { await P[i].fill('#name', ['', 'Yassine', 'Sofia'][i]); await P[i].fill('#code', code); await P[i].tap('[data-do=join]'); await P[i].waitForSelector('.seats'); }
  for (const p of P) await p.waitForFunction(() => window.__t && __t.key, null, { timeout: 15000 });
  console.log('clé partagée : ok');
  await P[1].tap('.chatbtn'); await P[1].fill('#msg', 'SALUTSECRET <img src=x onerror=alert(1)>'); await P[1].tap('#go');
  await P[0].waitForFunction(() => document.querySelector('.chatbtn').dataset.n === '1'); if (out) await P[0].screenshot({ path: out + '/t0.png' });
  await P[0].tap('.chatbtn'); await P[0].waitForFunction(() => document.querySelector('.msg span').textContent.includes('SALUTSECRET <img'));
  // La table se redessine sans effacer le texte en cours.
  await P[0].fill('#msg', 'brouillon'); await P[0].evaluate(() => document.querySelector('[data-do=start]').click()); await P[0].waitForSelector('.game'); await P[1].waitForSelector('.game'); assert.equal(await P[0].inputValue('#msg'), 'brouillon'); await P[0].tap('#go');
  await P[2].waitForFunction(() => document.querySelector('.chatbtn').dataset.n === '2'); console.log('chat : ok');
  // Message privé de Yassine à Sofia : Kacem ne doit rien voir, même dans ce qu'il reçoit.
  const id2 = await P[2].evaluate(() => __t.me.id); await P[1].tap(`#convs [data-id="${id2}"]`); await P[1].fill('#msg', 'POURTOISEULE'); await P[1].tap('#go');
  await P[2].waitForFunction(() => __t.log.some(m => m.text === 'POURTOISEULE' && m.conv)); await P[2].tap('.chatbtn');
  assert.ok(!(await P[2].textContent('#log')).includes('POURTOISEULE'), 'privé mélangé au groupe');
  await P[2].tap('#convs [data-n="1"]'); await P[2].waitForFunction(() => document.querySelector('#log').textContent.includes('POURTOISEULE')); await P[2].fill('#msg', 'bien reçu'); if (out) await P[2].screenshot({ path: out + '/t4.png' }); await P[2].tap('#go');
  await P[1].waitForFunction(() => document.querySelector('#log').textContent.includes('bien reçu'));
  await P[1].tap('[data-t=rec]'); await P[1].waitForSelector('#rec:not([hidden])'); await P[1].waitForTimeout(1500); await P[1].tap('[data-t=send]'); await P[2].waitForSelector('.voice');
  await P[0].waitForTimeout(500); assert.ok(await P[0].evaluate(() => !__t.log.some(m => m.conv || m.url)), 'le privé a fui'); console.log('messages et vocaux privés : ok');
  await P[1].tap('#convs [data-id=""]'); await P[2].tap('#convs [data-id=""]'); await P[2].tap('[data-t=close]');
  await P[1].tap('[data-t=rec]'); await P[1].waitForSelector('#rec:not([hidden])'); await P[1].waitForTimeout(3200); if (out) await P[1].screenshot({ path: out + '/t1.png' }); await P[1].tap('[data-t=send]');
  for (const p of P) { if (!await p.isVisible('#talk')) await p.tap('.chatbtn'); await p.waitForSelector('.voice', { timeout: 10000 }); }
  const dur = await P[2].evaluate(async () => { const a = new Audio(__t.log.filter(m => m.url).pop().url); await a.play(); await new Promise(r => setTimeout(r, 1500)); return a.currentTime; }); assert.ok(dur > 1, 'vocal illisible ' + dur); console.log('vocal envoyé et lu : ok');
  for (const p of P) await p.tap('[data-t=join]');
  for (const p of P) await p.waitForFunction(() => [...__t.peers.values()].filter(x => x.pc.connectionState === 'connected').length === 2, null, { timeout: 30000 });
  await P[1].waitForTimeout(1500); assert.ok(await P[0].evaluate(() => [...__t.peers.keys()].every(i => __t.level(i) < 0.001)), 'son sans micro');
  await P[1].tap('[data-t=mic]');
  for (const i of [0, 2]) await P[i].waitForFunction(() => __t.level(__t.players()[1].id) > 0.02, null, { timeout: 15000 });
  await P[0].tap('[data-t=mic]'); await P[1].waitForFunction(() => __t.level(__t.players()[0].id) > 0.02, null, { timeout: 15000 }); if (out) { await P[0].screenshot({ path: out + '/t2.png' }); }
  await P[2].tap('[data-t=close]'); await P[2].waitForFunction(() => document.querySelector('.opp.talks')); if (out) await P[2].screenshot({ path: out + '/t3.png' });
  console.log('appel à trois, micros à la demande : ok');
  await P[1].tap('[data-t=mic]'); assert.equal(await P[1].evaluate(() => __t.mic), null); await P[2].waitForFunction(() => [...__t.members].filter(([, m]) => m.mic).length === 1);
  // Yassine relance l'application : il retrouve la clé et peut revenir dans l'appel.
  const c = P[1].context(); await P[1].close(); P[1] = await open(1, c); await P[1].tap('[data-do=resume]'); await P[1].waitForFunction(() => window.__t && __t.key, null, { timeout: 15000 }); await P[1].tap('[data-do=call]');
  for (const p of P) await p.waitForFunction(() => [...__t.peers.values()].filter(x => x.pc.connectionState === 'connected').length === 2, null, { timeout: 40000 }); console.log('retour dans l\'appel : ok');
  const w = await P[1].evaluate(() => { const o = []; for (const e of document.querySelectorAll('.bar *, .emo button, .me .card')) { const r = e.getBoundingClientRect(); if (r.left < 0 || r.right > innerWidth || r.bottom > innerHeight) o.push(e.className); } return o; }); assert.deepEqual(w, []);
  await P[2].tap('[data-do=menu]'); await P[2].tap('.sheet [data-do=quit]'); await P[0].waitForFunction(() => __t.peers.size === 1); console.log('quitter coupe l\'appel : ok');
  assert.ok(wire.length > 20 && !wire.some(t => /SALUTSECRET|brouillon|candidate|POURTOI|bien re/.test(t)), 'texte en clair sur le relais'); console.log('rien en clair sur le relais : ok');
  assert.deepEqual(errs, []); console.log('TOUT EST BON'); process.exit(0);
})().catch(e => { console.error('ÉCHEC', e); process.exit(1); });
