// Chat, messages vocaux et appel audio entre les joueurs.
// Le chat et les vocaux passent par les relais, chiffrés avec la clé de la partie. L'appel va directement d'un téléphone à l'autre.
(function (root) {
  'use strict';
  const enc = new TextEncoder(), dec = new TextDecoder(), CURVE = { name: 'ECDH', namedCurve: 'P-256' };
  const PIECE = 14000, MAX_PIECES = 60, MAX_SEC = 30, MAX_CALL = 8, ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
  const S = () => crypto.subtle;
  function b64(buf) { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); }
  const un64 = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
  const iv = () => crypto.getRandomValues(new Uint8Array(12));
  const mem = { get() { try { return JSON.parse(localStorage.getItem('kolonn.ecdh')); } catch (e) { return null; } }, set(v) { try { localStorage.setItem('kolonn.ecdh', JSON.stringify(v)); } catch (e) { /* tant pis */ } } };

  // Une seule paire de clés par téléphone, même si deux parties du jeu la demandent en même temps.
  let pairOnce = null;
  const keyPair = () => pairOnce || (pairOnce = makePair().catch(e => { pairOnce = null; throw e; }));
  async function makePair() {
    const old = mem.get();
    if (old) try { return { pub: old.pub, priv: await S().importKey('jwk', old.jwk, CURVE, false, ['deriveKey']) }; } catch (e) { /* on en refait une */ }
    const k = await S().generateKey(CURVE, true, ['deriveKey']);
    const pub = b64(await S().exportKey('raw', k.publicKey));
    mem.set({ pub, jwk: await S().exportKey('jwk', k.privateKey) });
    return { pub, priv: k.privateKey };
  }
  const shared = async (priv, pub) => S().deriveKey({ name: 'ECDH', public: await S().importKey('raw', un64(pub), CURVE, false, []) }, priv, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const roomKey = raw => S().importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  async function seal(key, from, bytes) { const i = iv(); return { iv: b64(i), c: b64(await S().encrypt({ name: 'AES-GCM', iv: i, additionalData: enc.encode(from) }, key, bytes)) }; }
  const unseal = async (key, from, i, c) => new Uint8Array(await S().decrypt({ name: 'AES-GCM', iv: un64(i), additionalData: enc.encode(from) }, key, un64(c)));

  class Talk {
    // o : me, host, players(), send(m), sendKey(m)
    constructor(o) {
      Object.assign(this, o);
      this.log = []; this.parts = new Map(); this.members = new Map(); this.peers = new Map();
      this.pub = null; this.key = null; this.kid = 0; this.inCall = false; this.mic = null; this.onChange = () => {}; this.onNew = () => {}; this.onNote = () => {};
      this.ready = keyPair().then(async k => { this.pair = k; this.pub = k.pub; if (this.host) await this.newKey(); }).catch(() => { this.broken = true; });
      this.timer = setInterval(() => this.beat(), 4000);
    }
    close() { clearInterval(this.timer); this.leaveCall(); this.cancelRecord(); this.dead = true; for (const m of this.log) if (m.url) URL.revokeObjectURL(m.url); }
    player(id) { return this.players().find(p => p.id === id && !p.bot); }

    // ---- Clé de la partie : l'hôte la donne à chaque joueur assis ----
    async newKey() { const raw = crypto.getRandomValues(new Uint8Array(32)); this.raw = raw; this.key = await roomKey(raw); this.kid = Date.now(); this.onChange(); }
    async hello(p, m) {
      if (typeof m.pk !== 'string' || m.pk.length !== 88) return;
      await this.ready;
      if (!p.pk) p.pk = m.pk;
      if (p.pk !== m.pk || !this.key || m.k === this.kid) return;
      const kid = this.kid;
      try { this.sendKey(Object.assign({ t: 'key', to: p.id, kid, pk: this.pub }, await seal(await shared(this.pair.priv, p.pk), p.id, this.raw))); } catch (e) { /* clé invalide */ }
    }
    async gotKey(m) {
      if (m.to !== this.me.id || !Number.isInteger(m.kid) || m.kid === this.kid || (this.hostPk && this.hostPk !== m.pk)) return;
      await this.ready;
      try { this.key = await roomKey(await unseal(await shared(this.pair.priv, m.pk), this.me.id, m.iv, m.c)); this.hostPk = m.pk; this.kid = m.kid; this.onChange(); this.beat(); } catch (e) { /* pas pour nous */ }
    }

    // ---- Messages ----
    // Message privé : chiffré avec une clé propre aux deux personnes, que les autres joueurs n'ont pas.
    async pairKey(id) {
      this.pairs = this.pairs || {};
      if (!this.pairs[id]) { const p = this.player(id); await this.ready; if (!p || typeof p.pk !== 'string' || p.pk.length !== 88) return null; this.pairs[id] = await shared(this.pair.priv, p.pk); }
      return this.pairs[id];
    }
    async lockFor(to) { return to ? { key: await this.pairKey(to), tag: this.me.id + '>' + to } : { key: this.key, tag: this.me.id }; }
    async post(o, to) {
      if (!this.key || this.dead) return false;
      const k = await this.lockFor(to); if (!k.key) return false;
      this.send(Object.assign({ t: 'x', f: this.me.id }, to ? { to } : {}, await seal(k.key, k.tag, enc.encode(JSON.stringify(o))))); return true;
    }
    add(m) { m.at = Date.now(); this.log.push(m); if (this.log.length > 200) { const old = this.log.shift(); if (old.url) URL.revokeObjectURL(old.url); } this.onNew(m); this.onChange(); }
    async say(text, to = '') {
      text = String(text).trim().slice(0, 300);
      if (!text || !await this.post({ k: 'chat', text }, to)) return false;
      this.add({ conv: to, from: this.me.id, name: this.me.name, text, mine: true }); return true;
    }
    async got(m) {
      if (m.f === this.me.id || !this.key || this.dead) return;
      if (m.to !== undefined && m.to !== this.me.id) return;
      const p = this.player(m.f); if (!p) return;
      try {
        const priv = m.to === this.me.id, key = priv ? await this.pairKey(m.f) : this.key, tag = priv ? m.f + '>' + this.me.id : m.f, conv = priv ? m.f : '';
        if (!key) return;
        if (m.t === 'v') return await this.gotPiece(m, p, key, tag, conv);
        const o = JSON.parse(dec.decode(await unseal(key, tag, m.iv, m.c)));
        if (o.k === 'chat' && typeof o.text === 'string') this.add({ conv, from: p.id, name: p.name, text: o.text.slice(0, 300) });
        if (priv) return;
        if (o.k === 'call') this.gotCall(p, o);
        if (o.k === 'rtc' && o.to === this.me.id) await this.gotRtc(p, o);
      } catch (e) { /* message illisible : clé différente ou texte modifié */ }
    }

    // ---- Messages vocaux ----
    async record(to = '') {
      if (this.rec) return;
      const rec = this.rec = { chunks: [], to };
      try { rec.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); } catch (e) { this.rec = null; throw e; }
      if (this.rec !== rec) return rec.stream.getTracks().forEach(t => t.stop());
      const type = ['audio/webm;codecs=opus', 'audio/mp4'].find(t => MediaRecorder.isTypeSupported(t));
      rec.mr = new MediaRecorder(rec.stream, Object.assign({ audioBitsPerSecond: 24000 }, type ? { mimeType: type } : {}));
      rec.mr.ondataavailable = e => e.data.size && rec.chunks.push(e.data);
      rec.done = new Promise(r => { rec.mr.onstop = r; });
      rec.t0 = Date.now(); rec.mr.start(500);
      rec.limit = setTimeout(() => this.sendRecord(), MAX_SEC * 1000);
      this.onChange();
    }
    endRecord() { const r = this.rec; this.rec = null; if (!r) return null; clearTimeout(r.limit); if (r.mr && r.mr.state !== 'inactive') r.mr.stop(); if (r.stream) r.stream.getTracks().forEach(t => t.stop()); this.onChange(); return r; }
    cancelRecord() { this.endRecord(); }
    async sendRecord() {
      const r = this.endRecord(); if (!r || !r.mr) return false;
      await r.done;
      const sec = Math.max(1, Math.round((Date.now() - r.t0) / 1000)), type = (r.mr.mimeType || 'audio/mp4').split(';')[0];
      const blob = new Blob(r.chunks, { type }); if (!blob.size || !this.key) return false;
      const k = await this.lockFor(r.to); if (!k.key) { this.onNote('Vocal non envoyé : cette personne n\'est plus là.'); return false; }
      const head = enc.encode(JSON.stringify({ type, sec })), body = new Uint8Array(await blob.arrayBuffer()), all = new Uint8Array(1 + head.length + body.length);
      all[0] = head.length; all.set(head, 1); all.set(body, 1 + head.length);
      const s = await seal(k.key, k.tag, all), of = Math.ceil(s.c.length / PIECE), id = root.Net.rid(8);
      if (of > MAX_PIECES) { this.onNote('Message vocal trop lourd. Fais plus court.'); return false; }
      for (let n = 0; n < of; n++) { this.send({ t: 'v', f: this.me.id, to: r.to || undefined, id, n, of, iv: s.iv, p: s.c.slice(n * PIECE, (n + 1) * PIECE) }); await new Promise(z => setTimeout(z, 40)); }
      this.add({ conv: r.to, from: this.me.id, name: this.me.name, url: URL.createObjectURL(blob), sec, mine: true }); return true;
    }
    async gotPiece(m, p, key, tag, conv) {
      if (!Number.isInteger(m.of) || m.of < 1 || m.of > MAX_PIECES || !Number.isInteger(m.n) || m.n < 0 || m.n >= m.of || typeof m.p !== 'string' || m.p.length > PIECE) return;
      const k = m.f + ':' + m.id; let v = this.parts.get(k);
      if (!v) { if (this.parts.size > 11) this.parts.delete(this.parts.keys().next().value); v = { p: Array(m.of).fill(null), n: 0 }; this.parts.set(k, v); }
      if (v.p.length !== m.of || v.p[m.n] !== null) return;
      v.p[m.n] = m.p; if (++v.n < m.of) return;
      this.parts.delete(k);
      const all = await unseal(key, tag, m.iv, v.p.join('')), h = JSON.parse(dec.decode(all.subarray(1, 1 + all[0])));
      if (!/^audio\/(webm|mp4|ogg)$/.test(h.type)) return;
      this.add({ conv, from: p.id, name: p.name, url: URL.createObjectURL(new Blob([all.slice(1 + all[0])], { type: h.type })), sec: Math.min(99, Math.max(1, Math.round(Number(h.sec)) || 1)) });
    }

    // ---- Appel audio : chaque téléphone est relié à chacun des autres ----
    async joinCall() {
      if (this.inCall || !this.key) return false;
      if (this.members.size >= MAX_CALL) { this.onNote(`L'appel est complet (${MAX_CALL} personnes).`); return null; }
      this.inCall = true; this.sess = root.Net.rid(8); this.announce(); this.link(); this.onChange(); return true;
    }
    leaveCall() {
      if (!this.inCall) return;
      this.post({ k: 'call', on: false }); this.inCall = false; this.stopMic();
      for (const id of [...this.peers.keys()]) this.drop(id);
      this.onChange();
    }
    announce() { this.post({ k: 'call', on: true, mic: !!this.mic, s: this.sess }); }
    async setMic(on) {
      if (!on) { this.stopMic(); } else if (!this.mic) {
        const st = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
        const t = st.getAudioTracks()[0];
        if (!this.inCall || this.mic) { t.stop(); return; }
        this.mic = t; t.onended = () => { if (this.mic === t) { this.stopMic(); this.announce(); this.onChange(); } };
        for (const p of this.peers.values()) if (p.tx) p.tx.sender.replaceTrack(t).catch(() => {});
      }
      this.announce(); this.onChange();
    }
    // Micro coupé = vraiment éteint : le voyant du téléphone s'éteint aussi.
    stopMic() { const t = this.mic; this.mic = null; if (!t) return; for (const p of this.peers.values()) if (p.tx) p.tx.sender.replaceTrack(null).catch(() => {}); t.stop(); }
    beat() {
      if (this.dead) return;
      const now = Date.now(); let gone = false;
      for (const [id, m] of this.members) if (now - m.at > 13000 || !this.player(id)) { this.members.delete(id); this.drop(id); gone = true; }
      if (this.inCall) { this.announce(); this.link(); }
      if (gone) this.onChange();
    }
    gotCall(p, o) {
      const was = this.members.get(p.id);
      if (!o.on) { this.members.delete(p.id); this.drop(p.id); if (was) this.onChange(); return; }
      const first = !this.members.size && !this.inCall;
      this.members.set(p.id, { s: String(o.s), mic: !!o.mic, at: Date.now() });
      if (first) this.onNote(`${p.name} est en appel. Touche le téléphone vert pour rejoindre.`);
      if (this.inCall) { if (!was) this.announce(); this.link(); }
      if (!was || was.mic !== !!o.mic) this.onChange();
    }
    state(id) { const p = this.peers.get(id); return !p ? 'wait' : p.pc.connectionState === 'connected' ? 'ok' : (this.fails && this.fails[id] > 1) ? 'ko' : 'wait'; }
    level(id) { const p = this.peers.get(id); try { const s = p.pc.getReceivers()[0].getSynchronizationSources()[0]; return s && Date.now() - p.t0 > 0 ? s.audioLevel || 0 : 0; } catch (e) { return 0; } }
    drop(id) { const p = this.peers.get(id); if (!p) return; this.peers.delete(id); p.pc.onconnectionstatechange = null; p.pc.close(); if (p.el) { p.el.srcObject = null; p.el.remove(); } }
    // Celui dont l'identifiant est le plus petit appelle l'autre : pas de double appel.
    link() {
      for (const [id, m] of this.members) {
        const p = this.peers.get(id);
        if (p && p.s !== m.s) this.drop(id);
        if (this.me.id > id) continue;
        const q = this.peers.get(id), st = q && q.pc.connectionState;
        if (q && (st === 'connected' || (st !== 'failed' && st !== 'closed' && Date.now() - q.t0 < 15000))) continue;
        if (q) { this.fails = this.fails || {}; this.fails[id] = (this.fails[id] || 0) + 1; }
        this.call(id, m.s).catch(() => this.drop(id));
      }
    }
    peer(id, s, pid) {
      this.drop(id);
      const pc = new RTCPeerConnection({ iceServers: ICE }), p = { pc, s, pid, t0: Date.now() };
      pc.onconnectionstatechange = () => { p.t0 = Date.now(); if (pc.connectionState === 'connected' && this.fails) this.fails[id] = 0; this.onChange(); };
      pc.ontrack = e => {
        p.el = p.el || document.body.appendChild(document.createElement('audio'));
        p.el.autoplay = true; p.el.setAttribute('playsinline', ''); p.el.srcObject = new MediaStream([e.track]); p.el.play().catch(() => {});
      };
      this.peers.set(id, p); return p;
    }
    gathered(pc) { return Talk.gathered(pc); }
    static gathered(pc) { return new Promise(r => { if (pc.iceGatheringState === 'complete') return r(); const t = setTimeout(r, 2500); pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); r(); } }); }); }
    async call(id, s) {
      const p = this.peer(id, s, root.Net.rid(8));
      p.tx = p.pc.addTransceiver('audio', { direction: 'sendrecv' });
      if (this.mic) await p.tx.sender.replaceTrack(this.mic);
      await p.pc.setLocalDescription(await p.pc.createOffer()); await this.gathered(p.pc);
      if (this.peers.get(id) === p) await this.post({ k: 'rtc', to: id, s: this.sess, pid: p.pid, offer: p.pc.localDescription.sdp });
    }
    async gotRtc(from, o) {
      if (!this.inCall) return;
      if (o.offer) {
        if (this.me.id < from.id) return;
        const p = this.peer(from.id, String(o.s), o.pid);
        await p.pc.setRemoteDescription({ type: 'offer', sdp: o.offer });
        p.tx = p.pc.getTransceivers()[0]; p.tx.direction = 'sendrecv';
        if (this.mic) await p.tx.sender.replaceTrack(this.mic);
        await p.pc.setLocalDescription(await p.pc.createAnswer()); await this.gathered(p.pc);
        if (this.peers.get(from.id) === p) await this.post({ k: 'rtc', to: from.id, pid: p.pid, answer: p.pc.localDescription.sdp });
      } else if (o.answer) {
        const p = this.peers.get(from.id);
        if (p && p.pid === o.pid && p.pc.signalingState === 'have-local-offer') await p.pc.setRemoteDescription({ type: 'answer', sdp: o.answer });
      }
    }
  }
  Object.assign(Talk, { MAX_SEC, ICE, keyPair, shared, seal, unseal });
  Talk.selfTest = async () => { const k = await keyPair(), s = await shared(k.priv, k.pub), x = await seal(s, 'a', enc.encode('ok')); return dec.decode(await unseal(s, 'a', x.iv, x.c)); };
  root.Talk = Talk;
})(globalThis);
