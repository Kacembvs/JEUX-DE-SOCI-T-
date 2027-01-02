// Règles du jeu, sans affichage ni réseau : le même fichier sert à Android, à l'iPhone et aux tests.
(function (root) {
  'use strict';
  const COLS = 4, SIZE = 12, MAX = 15, PER_DECK = 8, LIMIT = 100, HIDDEN_AVG = 5.07;

  function shuffle(a, rnd) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  // Un paquet de 150 cartes jusqu'à 8 joueurs, deux paquets au-delà.
  function freshDeck(n = 2) {
    const d = [];
    const add = (v, n) => { while (n--) d.push(v); };
    add(-2, 5); add(-1, 10); add(0, 15);
    for (let v = 1; v <= 12; v++) add(v, 10);
    return n > PER_DECK ? d.concat(d) : d;
  }
  const newPlayer = (id, name, bot) => ({ id, name, bot: !!bot, auto: false, online: true, total: 0, scores: [], cards: [] });
  const lobby = () => ({ phase: 'lobby', round: 0, players: [], turn: 0, step: 'choose', drawn: null, deck: [], discard: [], finisher: -1, doubled: false, ev: null, evn: 0 });

  function deal(s, rnd = Math.random) {
    s.round++;
    s.deck = shuffle(freshDeck(s.players.length), rnd);
    for (const p of s.players) p.cards = s.deck.splice(0, SIZE).map(v => ({ v, up: false }));
    s.discard = [s.deck.pop()];
    s.phase = 'flip'; s.step = 'choose'; s.drawn = null; s.doubled = false;
    s.nextStart = s.round === 1 ? -1 : s.finisher;
    s.finisher = -1;
    s.ev = { n: ++s.evn, k: 'deal' };
  }
  function startGame(s, rnd) {
    s.round = 0; s.finisher = -1;
    for (const p of s.players) { p.total = 0; p.scores = []; }
    deal(s, rnd);
  }
  const visibleSum = p => p.cards.reduce((t, c) => t + (c && c.up ? c.v : 0), 0);
  const hiddenCount = p => p.cards.filter(c => c && !c.up).length;
  const colCells = pos => { const c = pos % COLS; return [c, c + COLS, c + 2 * COLS]; };

  function clearColumns(s, p) {
    const out = [];
    for (let c = 0; c < COLS; c++) {
      const cells = colCells(c), k = cells.map(i => p.cards[i]);
      if (k.every(x => x && x.up) && k[0].v === k[1].v && k[1].v === k[2].v) {
        for (const i of cells) { s.discard.push(p.cards[i].v); p.cards[i] = null; }
        out.push(c);
      }
    }
    return out;
  }
  function finishRound(s) {
    for (const p of s.players) { for (const c of p.cards) if (c) c.up = true; clearColumns(s, p); }
    const pts = s.players.map(visibleSum);
    const f = s.finisher, mine = pts[f];
    // Celui qui ferme doit être seul au plus bas, sinon ses points positifs sont doublés.
    if (mine > 0 && pts.some((x, i) => i !== f && x <= mine)) { pts[f] = mine * 2; s.doubled = true; }
    s.players.forEach((p, i) => { p.scores.push(pts[i]); p.total += pts[i]; });
    s.phase = s.players.some(p => p.total >= LIMIT) ? 'over' : 'round';
  }
  function endTurn(s, seat) {
    const p = s.players[seat];
    const cleared = clearColumns(s, p);
    if (cleared.length) s.ev.clear = cleared;
    s.step = 'choose'; s.drawn = null;
    if (s.finisher < 0 && hiddenCount(p) === 0) { s.finisher = seat; s.ev.closed = true; }
    s.turn = (seat + 1) % s.players.length;
    if (s.turn === s.finisher) finishRound(s);
  }

  // Applique un coup. Renvoie false, sans rien changer, si le coup est interdit.
  function act(s, seat, a, rnd = Math.random) {
    const p = s.players[seat];
    if (!p || !a) return false;
    const pos = a.pos, card = Number.isInteger(pos) && pos >= 0 && pos < SIZE ? p.cards[pos] : null;
    const ev = o => { s.ev = Object.assign({ n: ++s.evn, seat }, o); };

    if (s.phase === 'flip') {
      if (a.t !== 'flip' || !card || card.up || hiddenCount(p) <= SIZE - 2) return false;
      card.up = true; ev({ k: 'flip', pos });
      if (s.players.every(q => hiddenCount(q) === SIZE - 2)) {
        let st = s.nextStart;
        if (!(st >= 0)) { st = 0; s.players.forEach((q, i) => { if (visibleSum(q) > visibleSum(s.players[st])) st = i; }); }
        s.turn = st; s.phase = 'play'; s.step = 'choose';
      }
      return true;
    }
    if (s.phase !== 'play' || s.turn !== seat) return false;

    if (s.step === 'choose') {
      if (a.t === 'draw') {
        if (!s.deck.length) { const top = s.discard.pop(); s.deck = shuffle(s.discard, rnd); s.discard = [top]; }
        s.drawn = s.deck.pop(); s.step = 'drawn'; ev({ k: 'draw' });
        return true;
      }
      if (a.t === 'take' && card) {
        const v = s.discard.pop();
        s.discard.push(card.v); p.cards[pos] = { v, up: true };
        ev({ k: 'take', pos, out: card.v, in: v }); endTurn(s, seat);
        return true;
      }
      return false;
    }
    if (a.t === 'swap' && card) {
      const v = s.drawn;
      s.discard.push(card.v); p.cards[pos] = { v, up: true };
      ev({ k: 'swap', pos, out: card.v, in: v }); endTurn(s, seat);
      return true;
    }
    if (a.t === 'drop' && card && !card.up) {
      s.discard.push(s.drawn); card.up = true;
      ev({ k: 'drop', pos, out: s.drawn, in: card.v }); endTurn(s, seat);
      return true;
    }
    return false;
  }

  // ---- Robots : ils ne se servent que des cartes visibles. ----
  function gainAt(p, pos, v) {
    const c = p.cards[pos];
    if (!c) return -Infinity;
    const cur = c.up ? c.v : HIDDEN_AVG;
    let g = cur - v;
    const mates = colCells(pos).filter(i => i !== pos).map(i => p.cards[i]);
    const same = mates.filter(m => m && m.up && m.v === v).length;
    if (same === 2) g += 3 * v;
    else if (same === 1 && v > 0) g += v * 0.45;
    if (c.up && c.v > 0 && c.v !== v && mates.some(m => m.up && m.v === c.v)) g -= c.v * 0.45;
    if (!c.up) g += 0.4;
    return g;
  }
  const estimate = p => visibleSum(p) + hiddenCount(p) * HIDDEN_AVG;
  function closingPenalty(s, seat, pos, v) {
    const p = s.players[seat], c = p.cards[pos];
    if (s.finisher >= 0 || c.up || hiddenCount(p) !== 1) return 0;
    const mine = visibleSum(p) + v;
    const best = Math.min(...s.players.filter((_, i) => i !== seat).map(estimate));
    return mine < best - 2 ? -6 : 4 + Math.max(mine, 0);
  }
  function best(s, seat, v) {
    let r = { pos: -1, g: -Infinity };
    for (let i = 0; i < SIZE; i++) {
      if (!s.players[seat].cards[i]) continue;
      const g = gainAt(s.players[seat], i, v) - closingPenalty(s, seat, i, v);
      if (g > r.g) r = { pos: i, g };
    }
    return r;
  }
  function botMove(s, seat, rnd = Math.random) {
    const p = s.players[seat];
    const hidden = p.cards.map((c, i) => (c && !c.up ? i : -1)).filter(i => i >= 0);
    const pick = () => hidden[Math.floor(rnd() * hidden.length)];
    if (s.phase === 'flip') return hidden.length > SIZE - 2 ? { t: 'flip', pos: pick() } : null;
    if (s.phase !== 'play' || s.turn !== seat) return null;
    if (s.step === 'choose') {
      const b = best(s, seat, s.discard[s.discard.length - 1]);
      return b.g >= 3.2 ? { t: 'take', pos: b.pos } : { t: 'draw' };
    }
    const b = best(s, seat, s.drawn);
    if (!hidden.length) return { t: 'swap', pos: b.pos };
    const d = pick();
    const dropCost = closingPenalty(s, seat, d, HIDDEN_AVG);
    return b.g > 0.6 - dropCost ? { t: 'swap', pos: b.pos } : { t: 'drop', pos: d };
  }

  // Ce que les téléphones reçoivent : les cartes cachées n'y figurent pas.
  function view(s) {
    return {
      phase: s.phase, round: s.round, turn: s.turn, step: s.step, drawn: s.drawn,
      finisher: s.finisher, doubled: s.doubled, ev: s.ev,
      deck: s.deck.length, pile: s.discard.length, top: s.discard.length ? s.discard[s.discard.length - 1] : null,
      watchers: (s.watchers || []).map(w => ({ id: w.id, name: w.name, online: w.online, pk: w.pk, ask: (w.ask || 0) > (w.no || 0), ok: !!w.ok, no: w.no || 0 })),
      players: s.players.map(p => ({
        id: p.id, name: p.name, bot: p.bot, auto: p.auto, online: p.online, total: p.total, scores: p.scores, ack: p.ack || 0, pk: p.pk,
        cards: p.cards.map(c => (c ? (c.up ? c.v : 'h') : null))
      }))
    };
  }
  root.Engine = { MAX, LIMIT, lobby, newPlayer, startGame, deal, act, botMove, view, visibleSum, hiddenCount, freshDeck };
  if (typeof module !== 'undefined') module.exports = root.Engine;
})(typeof globalThis !== 'undefined' ? globalThis : this);
