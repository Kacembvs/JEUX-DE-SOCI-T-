// Vérifie que les vrais relais Internet transmettent un message entre deux téléphones.
const { Relay, RELAYS, rid } = require('../web/net.js');
(async () => {
  let ok = 0;
  for (const url of RELAYS) {
    globalThis.KOLONN_RELAYS = [url];
    const room = 'kolonn/test/' + rid(12), t = Date.now();
    const good = await new Promise(done => {
      const stop = v => { clearInterval(k); a.close(); b.close(); done(v); };
      const a = new Relay(room + '/h', room + '/s', m => m.t === 'hi' && a.send({ t: 'state' }), () => {});
      const b = new Relay(room + '/s', room + '/h', m => m.t === 'state' && stop(true), () => {});
      const k = setInterval(() => { b.send({ t: 'hi' }); if (Date.now() - t > 20000) stop(false); }, 500);
    });
    console.log(good ? 'OK   ' : 'ÉCHEC', url, Date.now() - t, 'ms'); ok += good;
  }
  process.exit(ok ? 0 : 1);
})();
