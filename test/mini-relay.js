// Petit relais MQTT local, pour essayer le jeu en ligne sans Internet.
const { WebSocketServer } = require('ws');
module.exports = port => {
  const wss = new WebSocketServer({ port, handleProtocols: () => 'mqtt' });
  wss.on('connection', ws => {
    ws.on('error', () => {});
    ws.on('message', d => {
      const t = d[0] >> 4; let i = 1; while (d[i] & 128) i++; i++;
      if (t === 1) ws.send(Buffer.from([0x20, 2, 0, 0]));
      if (t === 8) { ws.topic = d.subarray(i + 4, i + 4 + d.readUInt16BE(i + 2)).toString(); ws.send(Buffer.from([0x90, 3, d[i], d[i + 1], 0])); }
      if (t === 12) ws.send(Buffer.from([0xd0, 0]));
      if (t === 3) { const top = d.subarray(i + 2, i + 2 + d.readUInt16BE(i)).toString(); for (const c of wss.clients) if (c.topic === top && c.readyState === 1) { c.send(d.subarray(0, 9)); c.send(d.subarray(9)); } }
    });
  });
  return wss;
};
