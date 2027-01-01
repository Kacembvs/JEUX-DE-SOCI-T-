// Liaison entre les téléphones. Pas de serveur à nous : les messages passent par des relais MQTT publics
// et gratuits. On utilise plusieurs relais en même temps, donc la partie continue si l'un d'eux tombe.
(function (root) {
  'use strict';
  const RELAYS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://test.mosquitto.org:8081/mqtt'];
  const MAX_MSG = 20000;
  const enc = new TextEncoder(), dec = new TextDecoder();
  const rid = n => { const b = crypto.getRandomValues(new Uint8Array(n)); return Array.from(b, x => (x % 36).toString(36)).join(''); };

  const str = s => { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
  function packet(head, body) {
    const len = []; let n = body.length;
    do { let b = n % 128; n = Math.floor(n / 128); if (n) b |= 128; len.push(b); } while (n);
    const out = new Uint8Array(1 + len.length + body.length);
    out[0] = head; out.set(len, 1); out.set(body, 1 + len.length);
    return out;
  }

  // Client MQTT 3.1.1 réduit au nécessaire (QoS 0).
  class Link {
    constructor(url, topic, onMsg, onChange) {
      Object.assign(this, { url, topic, onMsg, onChange, up: false, closed: false, wait: 1000 });
      this.open();
    }
    open() {
      if (this.closed) return;
      clearTimeout(this.retry);
      this.buf = new Uint8Array(0);
      let ws;
      try { ws = new WebSocket(this.url, 'mqtt'); } catch (e) { return this.later(); }
      this.ws = ws; ws.binaryType = 'arraybuffer';
      const guard = setTimeout(() => { if (!this.up && this.ws === ws) this.lost(ws); }, 9000);
      ws.onopen = () => ws.send(packet(0x10, [...str('MQTT'), 4, 2, 0, 30, ...str('kln' + rid(14))]));
      ws.onmessage = e => { if (this.ws === ws) { this.seen = Date.now(); this.feed(new Uint8Array(e.data)); } };
      ws.onclose = ws.onerror = () => { clearTimeout(guard); this.lost(ws); };
    }
    lost(ws) {
      if (this.ws !== ws) return;
      this.ws = null; clearInterval(this.ping);
      try { ws.close(); } catch (e) { /* déjà fermé */ }
      if (this.up) { this.up = false; this.onChange(); }
      this.later();
    }
    later() {
      if (this.closed) return;
      clearTimeout(this.retry);
      this.retry = setTimeout(() => this.open(), this.wait);
      this.wait = Math.min(this.wait * 1.7, 15000);
    }
    feed(chunk) {
      const b = new Uint8Array(this.buf.length + chunk.length);
      b.set(this.buf); b.set(chunk, this.buf.length);
      let at = 0;
      for (;;) {
        let i = at + 1, len = 0, mul = 1, ok = false;
        while (i < b.length && i < at + 5) { const x = b[i++]; len += (x & 127) * mul; mul *= 128; if (!(x & 128)) { ok = true; break; } }
        if (!ok || i + len > b.length) break;
        this.handle(b[at], b.subarray(i, i + len));
        at = i + len;
      }
      this.buf = b.slice(at);
    }
    handle(head, body) {
      const type = head >> 4;
      if (type === 2 && body[1] === 0) {
        this.ws.send(packet(0x82, [0, 1, ...[].concat(this.topic).flatMap(t => [...str(t), 0])]));
      } else if (type === 9) {
        this.up = true; this.wait = 1000; this.seen = Date.now();
        this.ping = setInterval(() => {
          if (Date.now() - this.seen > 45000) return this.lost(this.ws);
          try { this.ws.send(new Uint8Array([0xc0, 0])); } catch (e) { /* onclose s'en charge */ }
        }, 15000);
        this.onChange();
      } else if (type === 3) {
        const n = (body[0] << 8) | body[1];
        if (body.length - n < MAX_MSG) this.onMsg(dec.decode(body.subarray(2 + n)));
      }
    }
    send(topic, text) {
      if (this.up && this.ws && this.ws.readyState === 1) this.ws.send(packet(0x30, [...str(topic), ...enc.encode(text)]));
    }
    kick() { if (!this.up && !this.closed) { this.wait = 1000; const w = this.ws; if (w) this.lost(w); this.open(); } }
    close() { this.closed = true; clearTimeout(this.retry); clearInterval(this.ping); const w = this.ws; this.ws = null; if (w) try { w.close(); } catch (e) { /* rien */ } }
  }

  class Relay {
    constructor(sub, pub, onMsg, onStatus) {
      this.pub = pub; this.seen = new Set();
      const got = text => {
        let m; try { m = JSON.parse(text); } catch (e) { return; }
        if (!m || typeof m !== 'object' || typeof m._ !== 'string' || this.seen.has(m._)) return;
        this.seen.add(m._);
        if (this.seen.size > 600) this.seen = new Set([...this.seen].slice(-300));
        onMsg(m);
      };
      this.links = (root.KOLONN_RELAYS || RELAYS).map(u => new Link(u, sub, got, () => onStatus(this.up())));
    }
    up() { return this.links.filter(l => l.up).length; }
    send(m, topic) { const t = JSON.stringify(Object.assign({ _: rid(10) }, m)); for (const l of this.links) l.send(topic || this.pub, t); }
    kick() { for (const l of this.links) l.kick(); }
    close() { for (const l of this.links) l.close(); }
  }
  root.Net = { Relay, rid, RELAYS };
  if (typeof module !== 'undefined') module.exports = root.Net;
})(typeof globalThis !== 'undefined' ? globalThis : this);
