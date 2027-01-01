const test = require('node:test'), assert = require('node:assert');
const E = require('../web/engine.js');
const game = n => { const s = E.lobby(); for (let i = 0; i < n; i++) s.players.push(E.newPlayer('p' + i, 'J' + i, true)); return s; };
const count = s => s.deck.length + s.discard.length + (s.drawn === null ? 0 : 1) + s.players.reduce((t, p) => t + p.cards.filter(Boolean).length, 0);
const up = a => a.map(v => ({ v, up: true }));

test('paquet de 150 cartes', () => { assert.equal(E.freshDeck(8).length, 150); assert.equal(E.freshDeck(9).length, 300); });

test('des parties complètes de 2 à 6 joueurs se terminent, sans perdre de carte', () => {
  let rounds = 0, turns = 0;
  for (let n = 2; n <= 6; n++) for (let g = 0; g < 150; g++) {
    const s = game(n); E.startGame(s); let guard = 0;
    while (s.phase !== 'over') {
      assert.ok(++guard < 20000, 'partie sans fin');
      assert.equal(count(s), 150);
      if (s.phase === 'round') { E.deal(s); rounds++; continue; }
      const seat = s.phase === 'flip' ? s.players.findIndex(p => E.hiddenCount(p) > 10) : s.turn;
      assert.ok(E.act(s, seat, E.botMove(s, seat)), 'coup de robot refusé'); turns++;
    }
    assert.ok(s.players.some(p => p.total >= 100));
  }
  console.log('tours moyens par joueur et par manche ~', (turns / (rounds + 750) / 4).toFixed(1));
});
test('colonne de trois identiques retirée', () => {
  const s = game(2); E.startGame(s); s.phase = 'play'; s.turn = 0;
  s.players[0].cards = up([7, 1, 2, 3, 7, 4, 5, 6, 9, 8, 9, 10]); s.players[0].cards[3].up = false;
  s.discard = [7];
  assert.ok(E.act(s, 0, { t: 'take', pos: 8 }));
  assert.deepEqual([0, 4, 8].map(i => s.players[0].cards[i]), [null, null, null]);
  assert.deepEqual(s.discard, [9, 7, 7, 7]);
});
test('fermeture : les autres jouent une fois, points doublés si pas seul au plus bas', () => {
  for (const [other, expected, dbl] of [[1, 24, true], [0, 24, true], [5, 12, false]]) {
    const s = game(2); E.startGame(s); s.phase = 'play'; s.turn = 0; s.round = 1;
    s.players[0].cards = up([1, 2, 0, 1, 2, 0, 1, 2, 0, 1, 2, 0]); s.players[0].cards[11].up = false;
    const o = other === 1 ? [0, 2, 1, 1, 2, 0, 0, 2, 1, 1, 2, 0] : other === 0 ? [0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1] : Array(12).fill(0).map((_, i) => 5 + i % 3);
    s.players[1].cards = up(o); s.players[1].cards[0].up = false;
    s.deck.push(0); E.act(s, 0, { t: 'draw' }); E.act(s, 0, { t: 'drop', pos: 11 });
    assert.equal(s.finisher, 0); assert.equal(s.phase, 'play'); assert.equal(s.turn, 1);
    s.deck.push(o[1]); E.act(s, 1, { t: 'draw' }); assert.ok(E.act(s, 1, { t: 'swap', pos: 1 }));
    assert.notEqual(s.phase, 'play'); assert.equal(s.players[0].scores[0], expected); assert.equal(s.doubled, dbl);
  }
});
test('coups interdits refusés et cartes cachées jamais envoyées', () => {
  const s = game(3); E.startGame(s);
  assert.equal(E.act(s, 0, { t: 'draw' }), false);
  for (let i = 0; i < 3; i++) { E.act(s, i, { t: 'flip', pos: 0 }); E.act(s, i, { t: 'flip', pos: 1 }); }
  assert.equal(s.phase, 'play');
  const t = s.turn, no = (t + 1) % 3;
  assert.equal(E.act(s, no, { t: 'draw' }), false);
  for (const a of [null, {}, { t: 'take' }, { t: 'take', pos: 99 }, { t: 'take', pos: '0' }, { t: 'swap', pos: 1 }, { t: 'drop', pos: 5 }]) assert.equal(E.act(s, t, a), false);
  const v = E.view(s);
  assert.equal(typeof v.deck, 'number');
  assert.equal(v.players[0].cards.filter(c => c === 'h').length, 10);
});
test('pioche vide : la défausse est remélangée', () => {
  const s = game(2); E.startGame(s); s.phase = 'play'; s.turn = 0;
  s.discard = s.deck.splice(0).concat(s.discard); const top = s.discard.at(-1);
  assert.ok(E.act(s, 0, { t: 'draw' })); assert.deepEqual(s.discard, [top]); assert.equal(count(s), 150);
});

test('après la fermeture, chaque autre joueur joue exactement une fois', () => {
  for (let n = 2; n <= 6; n++) for (let g = 0; g < 60; g++) {
    const s = game(n); E.startGame(s); let extra = null;
    while (s.phase === 'flip' || s.phase === 'play') {
      const seat = s.phase === 'flip' ? s.players.findIndex(p => E.hiddenCount(p) > 10) : s.turn;
      const closed = s.finisher >= 0, n0 = s.turn;
      E.act(s, seat, E.botMove(s, seat));
      if (closed && (s.turn !== n0 || s.phase !== 'play')) extra[seat]++;
      if (!closed && s.finisher >= 0) extra = Array(n).fill(0);
    }
    assert.deepEqual(extra, extra.map((_, i) => (i === s.finisher ? 0 : 1)));
  }
});

test('grandes tables de 7 à 15 joueurs', () => {
  for (let n = 7; n <= 15; n++) for (let g = 0; g < 15; g++) {
    const s = game(n); E.startGame(s); let guard = 0;
    while (s.phase !== 'over') {
      assert.ok(++guard < 40000); assert.equal(count(s), n > 8 ? 300 : 150);
      if (s.phase === 'round') { E.deal(s); continue; }
      const seat = s.phase === 'flip' ? s.players.findIndex(p => E.hiddenCount(p) > 10) : s.turn;
      assert.ok(E.act(s, seat, E.botMove(s, seat)));
    }
  }
});
