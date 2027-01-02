// Le salon. Le téléphone qui crée la partie (l'hôte) tient le jeu ; les autres envoient leurs coups.
(function (root) {
  'use strict';
  const E = root.Engine, N = root.Net;
  const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ';
  const BOTS = ['Nora', 'Hugo', 'Maya', 'Léon', 'Zoé', 'Sami', 'Inès', 'Paul', 'Aya', 'Tom', 'Lina', 'Omar', 'Rose', 'Karim', 'Julie'];
  const MAX_WATCH = 10, AWAY = 14000, TAKEOVER = 30000;
  const topic = (code, way) => `kolonn/v1/${code}/${way}`;
  const makeCode = () => Array.from(crypto.getRandomValues(new Uint8Array(5)), b => LETTERS[b % LETTERS.length]).join('');
  const cleanName = n => String(n == null ? '' : n).replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 12) || 'Joueur';
  const cleanId = i => (typeof i === 'string' && /^[a-z0-9]{6,20}$/.test(i) ? i : null);

  class Host {
    // opts : me {id,name}, online, saved, onView, onStatus, onEmote, save
    constructor(o) {
      Object.assign(this, o);
      this.seen = {}; this.banned = new Set(); this.isHost = true;
      if (o.saved) { this.code = o.saved.code; this.s = o.saved.s; this.rev = o.saved.rev + 50; }
      else { this.code = o.online ? makeCode() : null; this.s = E.lobby(); this.rev = 1; this.s.players.push(E.newPlayer(o.me.id, cleanName(o.me.name))); }
      this.s.watchers = this.s.watchers || [];
      const now = Date.now();
      for (const p of this.people()) this.seen[p.id] = now;
      if (this.code) this.relay = new N.Relay([topic(this.code, 'h'), topic(this.code, 't')], topic(this.code, 's'), m => this.got(m), n => { this.onStatus(n > 0); this.push(); });
      if (this.code) this.talk = new root.Talk({ me: this.me, host: true, players: () => this.people(), send: m => this.relay && this.relay.send(m, topic(this.code, 't')), sendKey: m => this.relay && this.relay.send(m) });
      if (this.talk) this.talk.ready.then(() => { const p = this.s.players[this.seat(this.me.id)]; if (p && this.talk.pub) { p.pk = this.talk.pub; this.push(); } });
      this.beat = setInterval(() => this.presence(), 4000);
      this.ticker = setInterval(() => this.tick(), root.KOLONN_BOT_MS || 1150);
      this.push();
    }
    people() { return this.s.players.concat(this.s.watchers); }
    seat(id) { return this.s.players.findIndex(p => p.id === id); }
    push() {
      this.rev++;
      if (this.s.turn !== this.lastTurn) { this.lastTurn = this.s.turn; this.turnAt = Date.now(); }
      const v = Object.assign(E.view(this.s), { t: 'state', rev: this.rev, code: this.code });
      if (this.relay) this.relay.send(v);
      this.save({ code: this.code, s: this.s, rev: this.rev });
      this.onView(v);
    }
    got(m) {
      if (m.t === 'x' || m.t === 'v') return this.talk.got(m);
      const id = cleanId(m.id);
      if (!id || id === this.me.id) return;
      let k = this.seat(id);
      if (m.t === 'hi') {
        if (this.banned.has(id)) return this.relay.send({ t: 'no', to: id, why: 'kicked' });
        if (k < 0) {
          if (this.s.phase !== 'lobby') return this.watch(id, m);
          if (this.s.players.length >= E.MAX) return this.relay.send({ t: 'no', to: id, why: 'full' });
          this.s.players.push(E.newPlayer(id, cleanName(m.name)));
          this.seen[id] = Date.now();
          this.talk.hello(this.s.players[this.s.players.length - 1], m);
          return this.push();
        }
        this.talk.hello(this.s.players[k], m);
        const p = this.s.players[k], back = !p.online || p.auto;
        this.seen[id] = Date.now();
        if (back) { p.online = true; p.auto = false; }
        if (back || m.need) this.push();
        return;
      }
      if (k < 0) { if (m.t === 'bye') { this.s.watchers = this.s.watchers.filter(w => w.id !== id); this.push(); } return; }
      this.seen[id] = Date.now();
      const p = this.s.players[k];
      if (m.t === 'bye') {
        if (this.s.phase === 'lobby') this.s.players.splice(k, 1); else { p.online = false; p.auto = true; this.seen[id] = 0; }
        return this.push();
      }
      if (m.t === 'act' && Number.isInteger(m.aid)) {
        if (m.aid > (p.ack || 0)) { p.ack = m.aid; E.act(this.s, k, m.a); }
        return this.push();
      }
      if (m.t === 'emo') this.emote(k, m.i);
    }
    // ---- Spectateurs : on entre en cours de partie pour regarder, et l'hôte décide si on joue ----
    watch(id, m) {
      let w = this.s.watchers.find(x => x.id === id), news = !w || !w.online || m.need;
      if (!w) {
        if (this.s.watchers.length >= MAX_WATCH) return this.relay.send({ t: 'no', to: id, why: 'watchfull' });
        w = { id, name: cleanName(m.name) }; this.s.watchers.push(w);
      }
      w.online = true; this.seen[id] = Date.now();
      this.talk.hello(w, m);
      // « ask » est l'heure de la demande : une demande refusée ne revient pas toute seule.
      if (Number.isInteger(m.ask) && m.ask > (w.ask || 0)) { w.ask = m.ask; news = true; }
      if (news) this.push();
    }
    // Toutes les places prises : un robot laisse la sienne.
    room4(w) {
      if (this.s.players.length < E.MAX) return true;
      const b = this.s.players.map(p => p.bot).lastIndexOf(true);
      if (b < 0) return false;
      this.s.players.splice(b, 1); return true;
    }
    seatWatchers() {
      for (const w of this.s.watchers.filter(x => x.ok)) {
        if (!this.room4(w)) break;
        this.s.watchers = this.s.watchers.filter(x => x !== w);
        this.s.players.push(Object.assign(E.newPlayer(w.id, w.name), { pk: w.pk, online: w.online }));
      }
    }
    full() { return this.s.players.length >= E.MAX && !this.s.players.some(p => p.bot); }
    admit(id, now) {
      const w = this.s.watchers.find(x => x.id === id); if (!w || this.full()) return false;
      w.ok = true;
      if (now) { this.seatWatchers(); E.startGame(this.s); }
      this.push(); return true;
    }
    deny(id) { const w = this.s.watchers.find(x => x.id === id); if (w) { w.no = w.ask || Date.now(); w.ok = false; this.push(); } }
    unwatch(id) {
      if (!this.s.watchers.some(x => x.id === id)) return;
      this.banned.add(id); this.relay.send({ t: 'no', to: id, why: 'kicked' });
      this.s.watchers = this.s.watchers.filter(x => x.id !== id); this.talk.newKey(); this.push();
    }
    emote(k, i) {
      if (!Number.isInteger(i)) return;
      if (this.relay) this.relay.send({ t: 'emo', seat: k, i });
      this.onEmote(k, i);
    }
    presence() {
      if (!this.relay) return;
      const now = Date.now();
      for (const p of this.s.players) {
        if (p.bot || p.id === this.me.id) continue;
        const gap = now - (this.seen[p.id] || 0);
        if (gap > AWAY) p.online = false;
        if (gap > TAKEOVER && this.s.phase !== 'lobby') p.auto = true;
      }
      for (const w of this.s.watchers) w.online = now - (this.seen[w.id] || 0) <= AWAY;
      this.s.watchers = this.s.watchers.filter(w => now - (this.seen[w.id] || 0) < 90000);
      this.push();
    }
    tick() {
      const s = this.s;
      if (s.phase === 'flip') {
        let moved = false;
        s.players.forEach((p, i) => { if (p.bot || p.auto) { const a = E.botMove(s, i); if (a) moved = E.act(s, i, a) || moved; } });
        if (moved) this.push();
      } else if (s.phase === 'play') {
        // À plus de 6, l'écran change de table : on laisse le temps de la voir arriver.
        if (s.players.length > 6 && Date.now() - this.turnAt < (root.KOLONN_BOT_MS || 1150) * 1.3) return;
        const p = s.players[s.turn];
        if (p.bot || p.auto) { const a = E.botMove(s, s.turn); if (a && E.act(s, s.turn, a)) this.push(); }
      }
    }
    // Le téléphone de l'hôte revient de veille : les absences mesurées pendant ce temps ne comptent pas.
    wake() { const now = Date.now(); for (const p of this.people()) if (p.online) this.seen[p.id] = now; if (this.relay) this.relay.kick(); this.push(); }
    act(a) { if (E.act(this.s, this.seat(this.me.id), a)) this.push(); }
    react(i) { this.emote(this.seat(this.me.id), i); }
    addBot() {
      if (this.s.phase !== 'lobby' || this.s.players.length >= E.MAX) return;
      const used = this.s.players.map(p => p.name);
      this.s.players.push(E.newPlayer('bot' + N.rid(6), BOTS.find(n => !used.includes(n)) || 'Robot', true));
      this.push();
    }
    remove(id) {
      const k = this.seat(id);
      if (this.s.phase !== 'lobby' || k < 1) return;
      if (!this.s.players[k].bot) { this.banned.add(id); this.relay.send({ t: 'no', to: id, why: 'kicked' }); this.talk.newKey(); }
      this.s.players.splice(k, 1); this.push();
    }
    start() {
      const s = this.s, fresh = s.phase === 'round' && s.watchers.some(w => w.ok);
      if (s.players.length < 2 || !(s.phase === 'lobby' || s.phase === 'over' || fresh)) return;
      this.seatWatchers(); E.startGame(s); this.push();
    }
    next() { if (this.s.phase === 'round') { E.deal(this.s); this.push(); } }
    leave() { if (this.relay) this.relay.send({ t: 'end' }); this.stop(); }
    stop() { if (this.talk) this.talk.close(); clearInterval(this.beat); clearInterval(this.ticker); const r = this.relay; if (r) setTimeout(() => r.close(), 300); this.relay = null; }
  }

  class Guest {
    // opts : me, code, onView, onStatus, onEmote, onRefused, onHostAway
    constructor(o) {
      Object.assign(this, o);
      this.isHost = false; this.rev = 0; this.aid = Date.now(); this.last = 0; this.pending = null;
      this.players = [];
      this.talk = new root.Talk({ me: this.me, host: false, players: () => this.players, send: m => this.relay.send(m, topic(o.code, 't')) });
      this.relay = new N.Relay([topic(o.code, 's'), topic(o.code, 't')], topic(o.code, 'h'), m => this.got(m), n => { this.onStatus(n > 0); if (n) this.hi(true); });
      this.beat = setInterval(() => { this.hi(!this.last); this.onHostAway(this.last > 0 && Date.now() - this.last > AWAY); }, 4000);
      this.retry = setInterval(() => { if (this.pending) this.relay.send(this.pending); }, 1800);
    }
    hi(need) { this.relay.send({ t: 'hi', id: this.me.id, name: cleanName(this.me.name), need: !!need, pk: this.talk.pub, k: this.talk.kid, ask: this.want });
    }
    ask() { this.want = Date.now(); this.hi(true); }
    got(m) {
      if (m.t === 'x' || m.t === 'v') return this.talk.got(m);
      if (m.t === 'key') return this.talk.gotKey(m);
      if (m.t === 'state' && Number.isInteger(m.rev) && Array.isArray(m.players)) {
        this.last = Date.now();
        if (m.rev <= this.rev) return;
        this.rev = m.rev; m.watchers = Array.isArray(m.watchers) ? m.watchers : []; this.players = m.players.concat(m.watchers);
        const mine = this.players.find(p => p.id === this.me.id);
        if (!mine) return;
        if (this.pending && mine.ack >= this.pending.aid) this.pending = null;
        this.onHostAway(false); this.onView(m);
      } else if (m.t === 'no' && m.to === this.me.id) { this.stop(); this.onRefused(m.why); }
      else if (m.t === 'end') { this.stop(); this.onRefused('end'); }
      else if (m.t === 'emo') this.onEmote(m.seat, m.i);
    }
    act(a) { this.pending = { t: 'act', id: this.me.id, aid: ++this.aid, a }; this.relay.send(this.pending); }
    react(i) { this.relay.send({ t: 'emo', id: this.me.id, i }); }
    wake() { this.relay.kick(); this.hi(true); }
    leave() { this.relay.send({ t: 'bye', id: this.me.id }); this.stop(); }
    stop() { this.talk.close(); clearInterval(this.beat); clearInterval(this.retry); const r = this.relay; setTimeout(() => r.close(), 300); }
  }
  root.Room = { Host, Guest, cleanName, LETTERS };
})(globalThis);
