// Joueurs récents : présence, messages individuels avec accusés, invitations et appels à deux, hors partie.
// Chaque téléphone a une boîte à son identifiant sur les relais. Tout y est chiffré avec une clé propre aux deux personnes.
// Sans serveur : un message attend sur le téléphone de l'expéditeur tant que l'autre n'a pas ouvert le jeu.
(function (root) {
  'use strict';
  const N = root.Net, enc = new TextEncoder(), dec = new TextDecoder();
  const box = id => `kolonn/v1/u/${id}`;
  const HERE = 40000, GONE = 100000, FRESH = 120000, KEEP = 200, MAX = 60, RING = 40000;
  // État d'un message envoyé
  const WAIT = 0, SENT = 1, GOT = 2, READ = 3;
  const okId = i => typeof i === 'string' && /^[a-z0-9]{6,20}$/.test(i);
  const mid = i => typeof i === 'string' && /^[a-z0-9]{4,16}$/.test(i);

  class Hub {
    // o : me, store, busy(), playing(), onChange(), onMsg(c, m), onInvite(c, code), onCall(), onNote(texte)
    constructor(o) {
      Object.assign(this, o);
      this.list = (o.store.get('friends') || []).filter(c => c && okId(c.id));
      this.logs = {}; this.online = new Map(); this.keys = {}; this.flushed = {}; this.rings = new Set(); this.cur = null; this.up = false; this.last = 0;
      setInterval(() => this.beat(), 5000);
      this.start();
    }
    start() {
      if (this.relay || !this.list.some(c => !c.blocked)) return;
      this.relay = new N.Relay(box(this.me.id), box(this.me.id), m => this.got(m), n => { const was = this.up, more = n > (this.links || 0); this.links = n; this.up = n > 0; if (more) this.hello(true); if (was !== this.up) this.onChange(); });
    }
    find(id) { return this.list.find(c => c.id === id); }
    save() { this.store.set('friends', this.list); }
    log(id) { return this.logs[id] || (this.logs[id] = this.store.get('dm.' + id) || []); }
    saveLog(id) { this.logs[id] = this.log(id).slice(-KEEP); this.store.set('dm.' + id, this.logs[id]); }
    isOn(id) { return this.up && this.online.has(id); }
    unread() { return this.list.reduce((t, c) => t + (c.blocked ? 0 : c.unread || 0), 0); }

    // ---- Carnet ----
    meet(people) {
      const now = Date.now(); let dirty = false;
      for (const p of people) {
        if (p.bot || p.id === this.me.id || !okId(p.id) || typeof p.pk !== 'string' || p.pk.length !== 88) continue;
        const c = this.find(p.id);
        if (!c) { this.list.push({ id: p.id, name: root.Room.cleanName(p.name), pk: p.pk, last: now, unread: 0, read: 0 }); dirty = true; }
        else if (now - c.last > 60000) { c.last = now; if (!c.blocked) c.name = root.Room.cleanName(p.name); dirty = true; }
      }
      if (!dirty) return;
      this.list.sort((a, b) => b.last - a.last);
      for (const c of this.list.splice(MAX)) this.store.set('dm.' + c.id, null);
      this.save(); this.start(); this.hello(true); this.onChange();
    }
    remove(id) { this.send(id, { k: 'bye' }); this.list = this.list.filter(c => c.id !== id); delete this.logs[id]; this.online.delete(id); this.store.set('dm.' + id, null); this.save(); this.onChange(); }
    async block(id, on) { const c = this.find(id); if (!c) return; if (on) { if (this.cur && this.cur.id === id) this.hang(); await this.send(id, { k: 'bye' }); this.online.delete(id); } c.blocked = on; this.save(); if (!on) { this.start(); this.hello(true); } this.onChange(); }

    // ---- Envoi et réception chiffrés ----
    async key(c) {
      if (!this.keys[c.id]) { const k = await root.Talk.keyPair(); this.keys[c.id] = await root.Talk.shared(k.priv, c.pk); }
      return this.keys[c.id];
    }
    async send(id, o) {
      const c = this.find(id); if (!c || c.blocked || !this.relay || !this.up) return false;
      try { o.ts = Date.now(); const s = await root.Talk.seal(await this.key(c), `dm ${this.me.id}>${id}`, enc.encode(JSON.stringify(o))); this.relay.send(Object.assign({ t: 'd', f: this.me.id }, s), box(id)); return true; } catch (e) { return false; }
    }
    async got(m) {
      const c = m.t === 'd' && this.find(m.f); if (!c || c.blocked) return;
      let o; try { o = JSON.parse(dec.decode(await root.Talk.unseal(await this.key(c), `dm ${c.id}>${this.me.id}`, m.iv, m.c))); } catch (e) { return; }
      const fresh = Math.abs(Date.now() - o.ts) < FRESH;
      if (o.k === 'msg') return this.gotMsg(c, o);
      if (o.k === 'got' && Array.isArray(o.ids)) { let ch = false; for (const x of this.log(c.id)) if (x.mine && x.st < GOT && o.ids.includes(x.id)) { x.st = GOT; ch = true; } if (ch) { this.saveLog(c.id); this.onChange(); } return; }
      if (!fresh) return;
      if (o.k === 'here') return this.gotHere(c, o);
      if (o.k === 'bye') { this.online.delete(c.id); c.seen = Date.now(); this.save(); return this.onChange(); }
      if (o.k === 'invite' && typeof o.code === 'string' && /^[A-Z]{5}$/.test(o.code)) return this.onInvite(c, o.code);
      if (typeof o.c === 'string') this.gotCall(c, o).catch(() => this.end('Appel impossible.'));
    }

    // ---- Présence ----
    here(c, q) { return this.send(c.id, { k: 'here', n: this.me.name, g: !!this.playing(), r: c.read || 0, q: !!q }); }
    hello(q) { this.last = Date.now(); if (!document.hidden) for (const c of this.list.slice(0, 40)) if (!c.blocked) this.here(c, q); }
    gotHere(c, o) {
      const before = JSON.stringify([this.online.has(c.id), c.busy, c.name]);
      this.online.set(c.id, Date.now()); c.seen = Date.now(); c.busy = !!o.g; if (typeof o.n === 'string' && o.n.trim()) c.name = root.Room.cleanName(o.n);
      let read = false;
      for (const x of this.log(c.id)) if (x.mine && x.st === GOT && x.at <= o.r) { x.st = READ; read = true; }
      if (read) this.saveLog(c.id);
      if (o.q) this.here(c);
      this.flush(c);
      if (read || before !== JSON.stringify([true, c.busy, c.name])) { this.save(); this.onChange(); }
    }
    beat() {
      if (!this.relay) return;
      const now = Date.now(); let ch = false;
      for (const [id, t] of this.online) if (now - t > GONE) { this.online.delete(id); ch = true; }
      if (now - this.last > HERE) this.hello();
      for (const id of this.online.keys()) this.flush(this.find(id));
      if (ch) this.onChange();
    }
    // « en partie » ou « en ligne » : dit tout de suite quand ça change.
    status() { const g = !!this.playing(); if (g !== this.was) { this.was = g; if (this.up) this.hello(); } }
    wake() { if (!this.relay) return; this.relay.kick(); this.hello(true); }
    sleep() { if (!this.relay || this.cur) return; for (const c of this.list.slice(0, 40)) if (!c.blocked) this.send(c.id, { k: 'bye' }); }

    // ---- Messages ----
    write(id, text) {
      text = String(text).trim().slice(0, 500); const c = this.find(id); if (!text || !c || c.blocked) return false;
      const l = this.log(id), at = Math.max(Date.now(), l.length ? l[l.length - 1].at + 1 : 0);
      l.push({ id: N.rid(10), text, at, mine: true, st: WAIT }); this.saveLog(id); delete this.flushed[id]; this.flush(c); this.onChange(); return true;
    }
    async flush(c) {
      if (!c || !this.isOn(c.id) || Date.now() - (this.flushed[c.id] || 0) < 4000) return;
      const todo = this.log(c.id).filter(x => x.mine && x.st < GOT).slice(0, 20); if (!todo.length) return;
      this.flushed[c.id] = Date.now();
      for (const x of todo) if (await this.send(c.id, { k: 'msg', id: x.id, text: x.text, at: x.at }) && x.st === WAIT) x.st = SENT;
      this.saveLog(c.id); this.onChange();
    }
    gotMsg(c, o) {
      if (!mid(o.id) || typeof o.text !== 'string' || !Number.isFinite(o.at)) return;
      this.send(c.id, { k: 'got', ids: [o.id] });
      const l = this.log(c.id); if (l.some(x => x.id === o.id)) return;
      const m = { id: o.id, text: o.text.slice(0, 500), at: Math.min(o.at, Date.now() + FRESH) };
      l.push(m); l.sort((a, b) => a.at - b.at); this.saveLog(c.id); this.arrived(c, m);
    }
    arrived(c, m) { c.last = Date.now(); c.unread = (c.unread || 0) + 1; this.list.sort((a, b) => b.last - a.last); this.save(); this.onMsg(c, m); this.onChange(); }
    // Ligne d'information ou message privé déjà échangé pendant une partie : gardé ici, rien n'est renvoyé.
    note(id, x, loud) { const c = this.find(id); if (!c || c.blocked) return; const l = this.log(id), m = Object.assign({ id: N.rid(10), at: Math.max(Date.now(), l.length ? l[l.length - 1].at + 1 : 0), st: null }, x); l.push(m); this.saveLog(id); if (loud) this.arrived(c, m); else this.onChange(); }
    seen(id) {
      const c = this.find(id); if (!c) return;
      const top = this.log(id).reduce((t, x) => (x.mine ? t : Math.max(t, x.at)), 0);
      if (!c.unread && top <= (c.read || 0)) return;
      c.unread = 0; c.read = Math.max(c.read || 0, top); this.save(); if (this.isOn(id)) this.here(c); this.onChange();
    }
    invite(id, code) { return this.isOn(id) ? this.send(id, { k: 'invite', code }) : false; }

    // ---- Appel à deux : cur = { id, c, st: 'out' | 'in' | 'on', pc, mic } ----
    pc(x) {
      const pc = x.pc = new RTCPeerConnection({ iceServers: root.Talk.ICE });
      pc.ontrack = e => { const a = x.el = x.el || document.body.appendChild(document.createElement('audio')); a.autoplay = true; a.setAttribute('playsinline', ''); a.srcObject = new MediaStream([e.track]); a.play().catch(() => {}); };
      pc.onconnectionstatechange = () => {
        if (this.cur !== x) return;
        if (pc.connectionState === 'connected') { clearTimeout(x.dead); clearInterval(x.again); x.t0 = x.t0 || Date.now(); x.lost = false; this.onCall(); }
        if (pc.connectionState === 'failed') { this.send(x.id, { k: 'hang', c: x.c }); this.end(x.t0 ? 'Appel coupé : réseau perdu.' : 'Appel impossible sur ce réseau. Essayez en Wi-Fi.'); }
        if (pc.connectionState === 'disconnected') { x.lost = true; this.onCall(); }
      };
      return pc;
    }
    async micro() { return (await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })).getAudioTracks()[0]; }
    async call(id) {
      if (this.cur || !this.isOn(id)) return false;
      const x = this.cur = { id, c: N.rid(10), st: 'out' }; this.onCall();
      try { x.mic = await this.micro(); } catch (e) { if (this.cur === x) this.end(); throw e; }
      if (this.cur !== x) return x.mic.stop();
      const pc = this.pc(x); x.tx = pc.addTransceiver(x.mic, { direction: 'sendrecv' });
      await pc.setLocalDescription(await pc.createOffer()); await root.Talk.gathered(pc);
      if (this.cur !== x) return;
      const go = () => this.send(id, { k: 'ring', c: x.c, sdp: pc.localDescription.sdp });
      go(); x.again = setInterval(() => { if (x.st === 'out' && !x.rings) go(); }, 3000);
      x.dead = setTimeout(() => { if (this.cur === x && x.st === 'out') { this.send(id, { k: 'hang', c: x.c }); this.note(id, { info: 'Appel sans réponse', mine: true }); this.end('Pas de réponse.'); } }, RING);
      return true;
    }
    async gotCall(c, o) {
      const x = this.cur, mine = x && x.id === c.id && x.c === o.c;
      if (o.k === 'ring' && typeof o.sdp === 'string') {
        if (mine) return this.send(c.id, { k: 'rings', c: o.c });
        if (this.rings.has(o.c)) return; this.rings.add(o.c);
        // Les deux s'appellent en même temps : un seul des deux appels est gardé, et il est décroché.
        const both = x && x.id === c.id && x.st === 'out';
        if (both && this.me.id < c.id) return;
        if (both) this.end(); else if (x || this.busy()) { this.note(c.id, { info: 'Appel manqué' }, true); return this.send(c.id, { k: 'busy', c: o.c }); }
        const y = this.cur = { id: c.id, c: o.c, st: 'in', sdp: o.sdp };
        this.send(c.id, { k: 'rings', c: o.c }); y.dead = setTimeout(() => { if (this.cur === y && y.st === 'in') this.missed(y); }, RING + 5000);
        this.onCall(); if (both) return this.accept();
        return;
      }
      if (!mine) return;
      if (o.k === 'rings') { x.rings = true; return this.onCall(); }
      if (o.k === 'busy') return this.end('Déjà en appel.');
      if (o.k === 'hang') { if (x.st === 'in') return this.missed(x); return this.end(x.st === 'out' ? 'Appel refusé.' : 'Appel terminé.'); }
      if (o.k === 'answer' && typeof o.sdp === 'string' && x.st === 'out') {
        x.st = 'on'; clearTimeout(x.dead); clearInterval(x.again); this.limit(x); this.onCall(); await x.pc.setRemoteDescription({ type: 'answer', sdp: o.sdp });
      }
    }
    limit(x) { x.dead = setTimeout(() => { if (this.cur === x && !x.t0) { this.send(x.id, { k: 'hang', c: x.c }); this.end('Appel impossible sur ce réseau. Essayez en Wi-Fi.'); } }, 25000); }
    missed(x) { const id = x.id; this.end(); this.note(id, { info: 'Appel manqué' }, true); }
    async accept() {
      const x = this.cur; if (!x || x.st !== 'in') return;
      x.st = 'on'; clearTimeout(x.dead); this.onCall();
      try { x.mic = await this.micro(); } catch (e) { if (this.cur === x) { this.send(x.id, { k: 'hang', c: x.c }); this.end(); } throw e; }
      if (this.cur !== x) return x.mic.stop();
      const pc = this.pc(x); await pc.setRemoteDescription({ type: 'offer', sdp: x.sdp });
      x.tx = pc.getTransceivers()[0]; x.tx.direction = 'sendrecv'; await x.tx.sender.replaceTrack(x.mic);
      await pc.setLocalDescription(await pc.createAnswer()); await root.Talk.gathered(pc);
      if (this.cur !== x) return;
      const go = () => this.send(x.id, { k: 'answer', c: x.c, sdp: pc.localDescription.sdp });
      go(); x.again = setInterval(go, 3000); this.limit(x);
    }
    async mute() {
      const x = this.cur; if (!x || x.st !== 'on' || !x.tx) return;
      if (x.mic) { const t = x.mic; x.mic = null; await x.tx.sender.replaceTrack(null); t.stop(); } else { const t = await this.micro(); if (this.cur !== x) return t.stop(); x.mic = t; await x.tx.sender.replaceTrack(t); }
      this.onCall();
    }
    hang() { const x = this.cur; if (!x) return; this.send(x.id, { k: 'hang', c: x.c }); this.end(); }
    end(text) {
      const x = this.cur; this.cur = null; if (!x) return;
      clearTimeout(x.dead); clearInterval(x.again); if (x.mic) x.mic.stop(); if (x.pc) { x.pc.onconnectionstatechange = null; x.pc.close(); } if (x.el) { x.el.srcObject = null; x.el.remove(); }
      if (text) this.onNote(text); this.onCall();
    }
  }
  Hub.ST = { WAIT, SENT, GOT, READ };
  root.Hub = Hub;
})(globalThis);
