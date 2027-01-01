// Petit relais MQTT local, pour essayer le jeu en ligne sans Internet.
const { WebSocketServer } = require('ws');
module.exports = port => {
  const wss = new WebSocketServer({ port, handleProtocols: () => 'mqtt' });
  wss.on('connection', ws => {
    ws.on('error', () => {});
    ws.on('message', d => {
      const t = d[0] >> 4; let i = 1; while (d[i] & 128) i++; i++;
      if (t === 1) ws.send(Buffer.from([0x20, 2, 0, 0]));
      if (t === 8) { ws.topics = []; for (let k = i + 2; k < d.length;) { const n = d.readUInt16BE(k); ws.topics.push(d.subarray(k + 2, k + 2 + n).toString()); k += n + 3; } ws.send(Buffer.from([0x90, 3, d[i], d[i + 1], 0])); }
      if (t === 12) ws.send(Buffer.from([0xd0, 0]));
      if (t === 3) { if (wss.spy) wss.spy(d.toString('latin1')); const top = d.subarray(i + 2, i + 2 + d.readUInt16BE(i)).toString(); for (const c of wss.clients) if (c.topics && c.topics.includes(top) && c.readyState === 1) { c.send(d.subarray(0, 9)); c.send(d.subarray(9)); } }
    });
  });
  return wss;
};
