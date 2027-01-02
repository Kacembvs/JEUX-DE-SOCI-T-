(function () {
  'use strict';
  const $ = s => document.querySelector(s), app = $('#app');
  const E = Engine, EMO = ['👍', '😂', '😱', '😭', '🔥', '⏰'];
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem('kolonn.' + k)); } catch (e) { return null; } },
    set(k, v) { try { v == null ? localStorage.removeItem('kolonn.' + k) : localStorage.setItem('kolonn.' + k, JSON.stringify(v)); } catch (e) { /* mémoire indisponible */ } }
  };
  const me = { id: store.get('id') || 'u' + Net.rid(12), name: store.get('name') || '' };
  store.set('id', me.id);
  let sound = store.get('sound') !== false, bots = store.get('bots') || 3;
  let room = null, V = null, mode = null, link = false, hostAway = false, sheet = null, lastEv = 0, sheetTimer = 0, joining = null;

  // ---- Petits services ----
  function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), 2800); }
  let ac;
  function beep(...notes) {
    if (!sound) return;
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === 'suspended') ac.resume();
      notes.forEach((f, i) => {
        const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + i * .09;
        o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(.12, t); g.gain.exponentialRampToValueAtTime(.001, t + .16);
        o.connect(g).connect(ac.destination); o.start(t); o.stop(t + .17);
      });
    } catch (e) { /* pas de son */ }
  }
  function share(code) {
    const text = `Rejoins ma partie de Kolonn avec le code ${code}`;
    if (window.Android && Android.share) return Android.share(text);
    const ios = window.webkit && webkit.messageHandlers && webkit.messageHandlers.share;
    if (ios) return ios.postMessage(text);
    if (navigator.share) return navigator.share({ text }).catch(() => {});
    toast(`Donne ce code à tes amis : ${code}`);
  }

  // ---- Cartes ----
  const tone = v => v < 0 ? ['#10282c', '#ffc247'] : v === 0 ? ['#b7b09d', '#10282c'] : v <= 4 ? [['#9fdcf0', '#7dcbe8', '#5ab6de', '#3a9fd0'][v - 1], '#10282c'] : v <= 8 ? [['#ffd166', '#fbbd4a', '#f6a63a', '#ef8e33'][v - 5], '#10282c'] : [['#e25f4b', '#cf4150', '#b52c55', '#8f1f55'][v - 9], '#fff'];
  const glow = v => v < 0 ? '#ffd84a' : v === 0 ? '#f1f3ff' : v <= 4 ? '#3fe0ff' : v <= 8 ? '#ffa63d' : '#ff4f7b';
  const STYLES = [['zellige', 'Zellige'], ['neon', 'Néon'], ['bois', 'Bois'], ['arche', 'Arche']];
  let look = STYLES.some(x => x[0] === store.get('look')) ? store.get('look') : 'zellige';
  const BACKS = [['style', 'D\'origine'], ['nuit', 'Bleu nuit'], ['emeraude', 'Vert émeraude'], ['terre', 'Terre cuite']];
  let back = BACKS.some(x => x[0] === store.get('back')) ? store.get('back') : 'style';
  const dress = () => Object.assign($('#fly').dataset, { style: look, back });
  dress();
  const num = v => String(v).replace('-', '−');
  function card(c, o = {}) {
    const tag = o.act ? 'button' : 'div', cls = ['card', o.cls || ''];
    let inner = '', st = '', label = 'carte cachée';
    if (c === null || c === undefined) { cls.push('gone'); label = 'emplacement vide'; }
    else if (c === 'h') cls.push('back');
    else { const v = Number(c), [k, t] = tone(v); st = `--k:${k};--t:${t};--g:${glow(v)}`; inner = `<b>${num(v)}</b>`; label = `carte ${v}`; }
    return `<${tag} class="${cls.join(' ')}" style="${st}" ${o.act ? `data-do="${o.act}" data-pos="${o.pos}"` : ''} ${o.slot ? `data-slot="${o.slot}"` : ''} aria-label="${label}">${inner}</${tag}>`;
  }
  const sum = p => p.cards.reduce((t, c) => t + (typeof c === 'number' ? c : 0), 0);
  const nHid = p => p.cards.filter(c => c === 'h').length;

  // ---- Écrans ----
  function home() {
    const saved = store.get('session');
    app.innerHTML = `<main class="screen" data-style="${look}" data-back="${back}">
      <div class="hero" aria-hidden="true">${card(-2)}${card(7)}${card(7)}${card(7)}${card('h')}</div>
      <h1>Kolonn</h1>
      <p class="lead">Aligne trois cartes identiques, fais-les disparaître et finis avec le moins de points.</p>
      ${saved ? `<button class="btn main" data-do="resume">Reprendre la partie${saved.code ? ' ' + esc(saved.code) : ''}</button>` : ''}
      <label>Ton prénom<input id="name" maxlength="12" autocomplete="off" value="${esc(me.name)}" placeholder="Prénom"></label>
      ${window.KOLONN_SOLO ? '' : `<button class="btn ${saved ? '' : 'main'}" data-do="create">Créer une partie en ligne</button>
      <div class="row"><label>Code reçu d'un ami<input id="code" maxlength="5" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCDE"></label><button class="btn" data-do="join">Rejoindre</button></div>`}
      <section id="friends"></section>
      <div><p class="lead">S'entraîner contre des robots</p>
        <div class="seg">${[1, 2, 3, 4, 5, 6, 8, 10, 12, 14].map(n => `<button data-do="bots" data-n="${n}" aria-pressed="${n === bots}" aria-label="${n} robots">${n}</button>`).join('')}</div></div>
      <button class="btn line" data-do="solo">Jouer contre ${bots} robot${bots > 1 ? 's' : ''}</button>
      <button class="btn line" data-do="looks">Style des cartes : ${STYLES.find(x => x[0] === look)[1]}</button>
      <button class="link" data-do="rules">Règles du jeu</button>
    </main>` + sheetHtml();
  }
  function waiting() {
    app.innerHTML = `<main class="screen"><h2>Connexion à la partie ${esc(joining)}</h2>
      <p class="lead">${link ? 'Recherche de l\'hôte. Vérifie qu\'il a le jeu ouvert à l\'écran et que le code est le bon.' : 'Connexion à Internet en cours.'}</p>
      <button class="btn line push" data-do="quit">Annuler</button></main>`;
  }
  function lobby() {
    const host = room.isHost, n = V.players.length, old = $('.screen'), at = old ? old.scrollTop : 0;
    app.innerHTML = `<main class="screen">
      <div><p class="lead">Code de la partie</p><p class="bigcode">${esc(V.code)}</p></div>
      <button class="btn" data-do="share">Envoyer le code</button>
      ${tools(false)}
      ${link ? '' : '<p class="lead">Connexion en cours. Les amis pourront entrer dès qu\'elle sera établie.</p>'}
      <ul class="seats">${V.players.map((p, i) => `<li><span>${esc(p.name)}</span><small>${i === 0 ? 'hôte' : p.bot ? 'robot' : p.online ? 'prêt' : 'absent'}</small>${host && i ? `<button class="icon" data-do="remove" data-id="${esc(p.id)}" aria-label="Retirer ${esc(p.name)}">${ico('close')}</button>` : ''}</li>`).join('')}
      ${n < E.MAX ? `<li class="free">${E.MAX - n} place${E.MAX - n > 1 ? 's' : ''} libre${E.MAX - n > 1 ? 's' : ''}</li>` : ''}</ul>
      <section id="invites"></section>
      ${host ? `<button class="btn line" data-do="addbot" ${n >= E.MAX ? 'disabled' : ''}>Ajouter un robot</button>
        <button class="btn main push stick" data-do="start" ${n < 2 ? 'disabled' : ''}>Commencer à ${n}</button>`
      : '<p class="lead push">L\'hôte lance la partie quand tout le monde est là.</p>'}
      <button class="link" data-do="quit">Quitter</button></main>`;
    $('.screen').scrollTop = at;
  }
  const watcher = () => (V.watchers || []).find(w => w.id === me.id);
  // Barre de boutons du bas, en partie comme dans le salon.
  const tool = (d, icon, text, cls = '') => `<button class="tool ${cls}" data-do="${d}"><i>${ico(icon)}</i><span>${text}</span></button>`;
  const tools = react => `<div class="tools">${react ? tool('react', 'smile', 'Réagir') : ''}${tool('chat', 'chat', 'Messages', 'chatbtn')}<div id="calltools"></div>${react && reacting ? `<div class="picker">${EMO.map((e, i) => `<button data-do="emo" data-n="${i}" aria-label="Réaction ${e}">${e}</button>`).join('')}</div>` : ''}</div>`;
  let reacting = false, story = [];
  // Pour celui qui regarde : chaque coup raconté en une phrase.
  function tell(v, e) {
    const p = e && v.players[e.seat]; if (e && e.k === 'deal') return 'Nouvelle manche : 12 cartes chacun.'; if (!p) return '';
    const t = { flip: `${p.name} retourne une carte.`, draw: `${p.name} pioche : ${num(v.drawn)}.`, take: `${p.name} prend le ${num(e.in)} de la défausse et jette un ${num(e.out)}.`, swap: `${p.name} garde le ${num(e.in)} et jette un ${num(e.out)}.`, drop: `${p.name} jette le ${num(e.out)} et retourne un ${num(e.in)}.` }[e.k] || '';
    return t + (e.clear ? ' Trois identiques : la colonne disparaît !' : '') + (e.closed ? ' Tout est retourné : dernier tour.' : '');
  }
  const mySeat = () => V.players.findIndex(p => p.id === me.id);
  const myTurn = () => V.phase === 'play' && V.turn === mySeat();

  // Dernier tour : qui a fermé la manche, et qui a déjà joué son tour supplémentaire.
  const closing = () => V.phase === 'play' && V.finisher >= 0;
  const turnsFrom = i => (i - V.finisher + V.players.length) % V.players.length;
  const played = i => closing() && i !== V.finisher && turnsFrom(i) < turnsFrom(V.turn);
  const mark = i => (closing() ? (i === V.finisher ? ' · fini' : played(i) ? ' ✓' : '') : '');
  let revealed = new Set();

  function hint() {
    const m = V.players[mySeat()] || { cards: [] }, cur = V.players[V.turn], sees = mySeat() < 0;
    if (hostAway) return ['L\'hôte est absent. La partie reprend à son retour.', false];
    if (!link && V.code) return ['Connexion perdue, reprise en cours.', false];
    if (V.phase === 'flip') return sees ? ['Chacun retourne deux cartes', false] : nHid(m) > 10 ? [`Retourne ${nHid(m) - 10} carte${nHid(m) > 11 ? 's' : ''}`, true] : ['Les autres retournent leurs cartes', false];
    if (V.phase !== 'play') return ['Manche terminée : on retourne tout', false];
    if (!myTurn()) return [`${!sees && played(mySeat()) ? 'Dernier tour joué. ' : ''}À ${esc(cur.name)} de jouer`, false];
    if (mode === 'take') return ['Choisis la carte à remplacer', true];
    if (mode === 'drop') return ['Maintenant, retourne une carte cachée', true];
    if (V.step === 'drawn') return ['Remplace une carte ou jette-la', true];
    return [closing() ? 'À toi : c\'est ton dernier tour' : 'À toi : pioche ou prends la défausse', true];
  }
  // Au-delà de 5 adversaires, on les montre 4 par 4. L'écran suit tout seul celui qui joue.
  const PAGE = 4;
  let page = 0, pageTimer = 0, slid = false;
  const order = () => { const k = mySeat(), n = V.players.length, o = []; if (k < 0) return V.players.map((_, i) => i); for (let i = 1; i < n; i++) o.push((k + i) % n); return o; };
  const pages = () => { const n = order().length; return n <= 5 ? 1 : Math.ceil(n / PAGE); };
  const pageOf = seat => { const i = order().indexOf(seat); return pages() === 1 ? 0 : i < 0 ? page : Math.floor(i / PAGE); };
  function goPage(p) { if (p === page || !V || V.phase === 'lobby') return; slid = true; page = p; draw(); slid = false; }

  // Taille des cartes : la plus grande qui tient, mesurée sur l'écran réel. Rien ne peut se chevaucher.
  let fitKey = '', fitted = null;
  function fit() {
    const g = $('.game'); if (!g) return;
    const wide = innerWidth > innerHeight && innerHeight < 600, q = x => g.querySelector(x);
    const opps = g.querySelectorAll('.opp').length, key = [app.clientWidth, app.clientHeight, opps, pages(), !!V.code, mySeat() < 0].join();
    const set = f => { g.style.setProperty('--c', f.c + 'px'); g.style.setProperty('--m', f.m + 'px'); g.classList.toggle('tight', f.tight); };
    if (key === fitKey) return set(fitted);
    const cols = Number(q('.others').style.getPropertyValue('--n')), c0 = Math.min(q('.me').clientWidth / 4.3, 120), m0 = Math.min((q('.others').clientWidth - cols * 30) / cols / 4, c0 * .78);
    const ok = () => {
      const G = g.getBoundingClientRect(), mid = q('.mid'), h = e => e.getBoundingClientRect();
      if (q('.piles').offsetHeight + q('.hint').offsetHeight + 6 > mid.clientHeight || q('.piles').scrollWidth > mid.clientWidth) return false;
      if (h(q('.me')).bottom > G.bottom + 1 || h(q('.mid')).top < G.top - 1) return false;
      const top = h(q('.bar')).bottom - 1;
      return [...g.querySelectorAll('.opp')].every(e => h(e).top >= top && h(e).bottom <= G.bottom + 1);
    };
    let f;
    for (const tight of wide ? [true] : [false, true]) for (let k = 1; k >= (tight ? .3 : .7); k -= .02) { f = { c: Math.floor(c0 * k), m: Math.floor(m0 * (k * .7 + .3 * k * k) * 10) / 10, tight }; set(f); if (ok()) { fitKey = key; fitted = f; return; } }
    fitKey = key; fitted = f;
  }

  function table() {
    const k = mySeat(), m = V.players[k], n = V.players.length, mine = myTurn();
    const all = order(), np = pages(); page = Math.min(page, np - 1);
    const shown = np === 1 ? all : all.slice(page * PAGE, page * PAGE + PAGE), blanks = np === 1 ? 0 : PAGE - shown.length;
    const ev = V.ev && V.ev.n !== lastEv ? V.ev : null;
    const cls = (s, i) => (revealed.has(s + '-' + i) ? 'pop' : ev && V.players[s].cards[i] !== null && ev.seat === s && ev.pos === i ? (ev.k === 'flip' || ev.k === 'drop' ? 'pop' : 'hot') : '');
    const can = i => { const c = m.cards[i]; if (c === null) return false;
      if (V.phase === 'flip') return c === 'h' && nHid(m) > 10;
      if (!mine) return false;
      return mode === 'take' || (V.step === 'drawn' && (mode !== 'drop' || c === 'h')); };
    const [h, go] = hint(), w = m ? null : watcher() || {}, asks = room.isHost ? V.watchers.filter(x => x.ask && !x.ok) : [];
    const vis = shown.length + blanks, cols = vis <= 3 ? vis : vis === 4 ? 2 : 3;
    const choose = mine && V.step === 'choose', drawn = mine && V.step === 'drawn', tossed = drawn && mode === 'drop';
    app.innerHTML = `<main class="game" data-style="${look}" data-back="${back}">
      <div class="bar">${asks.length ? `<button class="btn main asks" data-do="asks">${esc(asks[0].name)} veut jouer</button>` : `<p>${closing() ? `<b class="last">Dernier tour</b> · ${V.finisher === k ? 'tu as' : esc(V.players[V.finisher].name) + ' a'} fini` : `<b>Manche ${Number(V.round)}</b>`}${V.code && !closing() ? ` · partie ${esc(V.code)}` : ''}${V.watchers.length ? ` <span class="eyes">${ico('eye')}${V.watchers.length}</span>` : ''}</p>`}<button class="icon" data-do="scores" aria-label="Scores">${ico('scores')}</button><button class="icon" data-do="menu" aria-label="Menu">${ico('menu')}</button></div>
      <section class="others mini ${slid ? 'slide' : ''}" style="--n:${cols}">${shown.map(s => { const p = V.players[s];
        return `<div class="opp ${V.phase === 'play' && V.turn === s ? 'on' : ''} ${p.online ? '' : 'off'}" data-seat="${s}"><header><b>${esc(p.name)}${mark(s)}</b><span>${num(sum(p))} / ${num(Number(p.total))}</span></header>
        <div class="grid">${p.cards.map((c, i) => card(c, { slot: s + '-' + i, cls: cls(s, i) })).join('')}</div></div>`; }).join('')}${`<div class="opp blank" aria-hidden="true"><header><b>-</b></header><div class="grid">${card('h').repeat(12)}</div></div>`.repeat(blanks)}
        ${np > 1 ? `<nav class="pages">${Array.from({ length: np }, (_, i) => { const a = i * PAGE, z = Math.min(all.length, a + PAGE), on = all.slice(a, z).includes(V.turn) && V.phase === 'play'; return `<button data-do="page" data-n="${i}" aria-pressed="${i === page}" class="${on ? 'on' : ''}" aria-label="Joueurs ${a + 1} à ${z}">${a + 1}${z > a + 1 ? '–' + z : ''}</button>`; }).join('')}</nav>` : ''}</section>
      <section class="mid"><div class="piles">
        <div class="pile">${card(V.deck || V.pile > 1 ? 'h' : null, { act: 'deck', slot: 'deck', cls: choose && !mode ? 'tap' : '' })}Pioche</div>
        ${V.drawn !== null ? `<div class="pile">${tossed ? card(null) : card(V.drawn, { slot: 'drawn', cls: drawn ? 'tap' : '' })}Piochée</div>` : ''}
        <div class="pile">${card(tossed ? V.drawn : V.top, { act: 'pile', slot: 'pile', cls: (choose && mode !== 'take') || mode || drawn ? 'tap' : '' })}Défausse</div>
        <button class="btn toss ${tossed ? 'line' : 'main'}${drawn ? '' : ' ghost'}" ${drawn ? 'data-do="pile"' : 'disabled aria-hidden="true"'}>${tossed ? 'Reprendre la carte' : 'Jeter la carte'}</button></div>
        <p class="hint ${go ? 'go' : ''}" role="status">${h}</p></section>
      ${!m ? `<section class="me watch"><header><b>Tu regardes la partie</b></header><div class="story">${story.map(x => `<p>${esc(x)}</p>`).join('')}</div>
        ${w.ok ? '<p class="lead">Accepté ! Tu joues dès la prochaine partie, à la fin de cette manche.</p>' : `<button class="btn main" data-do="ask" ${w.ask ? 'disabled' : ''}>${w.ask ? 'Demande envoyée à l\'hôte' : 'Demander à jouer'}</button>`}${tools(false)}</section>` : `<section class="me" data-seat="${k}"><header><b>${esc(m.name)}${mark(k)}</b><span>${num(sum(m))} visibles · total ${num(Number(m.total))}</span></header>
        <div class="grid">${m.cards.map((c, i) => card(c, { act: 'mine', pos: i, slot: k + '-' + i, cls: cls(k, i) + (can(i) && go ? ' tap' : '') })).join('')}</div>
        ${V.code ? tools(true) : ''}</section>`}
    </main>` + sheetHtml();
    fit();
  }

  function sheetHtml() {
    if (!sheet) return '';
    let b = '';
    if (sheet === 'rules') b = `<h2>Règles du jeu</h2><ol class="rules">
      <li>Chacun a 12 cartes cachées et en retourne 2. Les cartes vont de −2 à 12.</li>
      <li>À ton tour, prends la carte de la défausse et mets-la à la place d'une des tiennes.</li>
      <li>Ou pioche. Garde la carte à la place d'une des tiennes, ou touche « Jeter la carte » puis retourne une de tes cartes cachées.</li>
      <li>Trois cartes identiques visibles dans une colonne disparaissent.</li>
      <li>Quand un joueur a tout retourné, les autres jouent encore une seule fois. Les cartes restées cachées sont ensuite retournées et comptées.</li>
      <li>Celui qui ferme la manche double ses points s'il n'est pas seul à avoir le plus petit score.</li>
      <li>La partie s'arrête dès qu'un joueur atteint 100. Le plus petit total gagne.</li></ol>
      <p class="lead">À côté de chaque nom : points visibles / total de la partie.</p>
      <button class="btn main" data-do="close">Compris</button>`;
    if (sheet === 'menu') b = `<h2>Menu</h2><button class="btn" data-do="rules">Règles du jeu</button>
      <button class="btn" data-do="looks">Style des cartes</button>
      <button class="btn" data-do="sound">Son : ${sound ? 'activé' : 'coupé'}</button>
      ${V && V.code ? '<button class="btn" data-do="share">Renvoyer le code</button>' : ''}
      ${room && room.isHost && V.watchers.length ? `<div><p class="lead">Spectateurs</p><ul class="seats">${V.watchers.map(x => `<li><span>${esc(x.name)}</span><small>${x.ok ? 'accepté' : x.ask ? 'veut jouer' : 'regarde'}</small><button class="icon" data-do="unwatch" data-id="${esc(x.id)}" aria-label="Retirer ${esc(x.name)}">${ico('close')}</button></li>`).join('')}</ul></div>` : ''}
      <button class="btn" data-do="quit">${room && room.isHost && V.code ? 'Arrêter la partie pour tous' : 'Quitter la partie'}</button>
      <button class="btn main" data-do="close">Continuer à jouer</button>`;
    if (sheet === 'asks') {
      const w = V.watchers.find(x => x.ask && !x.ok); if (!w) return '';
      b = `<h2>${esc(w.name)} veut jouer</h2>${room.full() ? '<p class="lead">Les 15 places sont prises : personne ne peut entrer pour l\'instant.</p>' : `<p class="lead">Une nouvelle partie commence avec tout le monde, et tous les scores repartent à zéro.</p>
        <button class="btn main" data-do="admit" data-id="${esc(w.id)}" data-n="0">L'ajouter à la fin de la manche</button>
        <button class="btn" data-do="admit" data-id="${esc(w.id)}" data-n="1">Recommencer tout de suite</button>`}
        <button class="btn line" data-do="deny" data-id="${esc(w.id)}">Le laisser regarder</button><button class="link" data-do="close">Décider plus tard</button>`;
    }
    if (sheet === 'looks') b = `<h2>Style des cartes</h2><div class="styles">${STYLES.map(([id, nom]) => `<button data-do="look" data-id="${id}" aria-pressed="${id === look}"><span data-style="${id}">${card(-1)}${card(7)}${card('h')}</span>${nom}</button>`).join('')}</div>
      <h2>Dos des cartes</h2><div class="styles backs">${BACKS.map(([id, nom]) => `<button data-do="back" data-id="${id}" aria-pressed="${id === back}"><span data-style="${look}" data-back="${id}">${card('h')}</span>${nom}</button>`).join('')}</div>
      <p class="lead">Chacun choisit le sien, sans changer celui des autres.</p><button class="btn main" data-do="close">Valider</button>`;
    if (sheet === 'scores' && V) {
      const rank = V.players.map((p, i) => ({ p, i })).sort((a, b) => a.p.total - b.p.total), low = rank[0].p.total;
      const r = V.players[0].scores.length, from = Math.max(0, r - 4), over = V.phase === 'over', oks = (V.watchers || []).filter(x => x.ok), done = V.phase === 'round' || over;
      const w = rank.filter(x => x.p.total === low).map(x => esc(x.p.name));
      b = `<h2>${over ? (w.length > 1 ? `Égalité : ${w.join(' et ')}` : `${w[0]} gagne la partie`) : done ? `Fin de la manche ${Number(V.round)}` : 'Scores'}</h2>
      ${done && V.doubled ? `<p class="lead">${esc(V.players[V.finisher].name)} a fermé sans être seul au plus bas : ses points sont doublés.</p>` : ''}
      <div class="scroll"><table><tr><th>Joueur</th>${Array.from({ length: r - from }, (_, j) => `<th>M${from + j + 1}</th>`).join('')}<th>Total</th></tr>
      ${rank.map(({ p }) => `<tr class="${over && p.total === low ? 'win' : ''}"><td>${esc(p.name)}</td>${p.scores.slice(from).map(x => `<td>${num(Number(x))}</td>`).join('')}<td>${num(Number(p.total))}</td></tr>`).join('')}</table></div>
      ${done && oks.length ? `<p class="lead">${oks.map(x => esc(x.name)).join(', ')} ${oks.length > 1 ? 'entrent' : 'entre'} dans la prochaine partie. Les scores repartiront à zéro.</p>` : ''}
      ${done && room.isHost && V.watchers.some(x => x.ask && !x.ok) ? `<button class="btn main" data-do="asks">${esc(V.watchers.find(x => x.ask && !x.ok).name)} veut jouer</button>` : ''}
      ${done && room.isHost && !over && oks.length ? `<button class="btn main" data-do="start">Nouvelle partie avec ${oks.map(x => esc(x.name)).join(', ')}</button>` : ''}
      ${done ? (room.isHost ? `<button class="btn ${!over && oks.length ? 'line' : 'main'}" data-do="${over ? 'start' : 'next'}">${over ? 'Nouvelle partie' : oks.length ? 'Jouer encore une manche avant' : 'Manche suivante'}</button>` : `<p class="lead">L'hôte lance la suite.</p>`) : ''}
      <button class="btn ${done ? 'line' : 'main'}" data-do="close">${done ? 'Voir la table' : 'Fermer'}</button>`;
    }
    return b ? `<div class="sheet" data-do="veil"><div role="dialog" aria-modal="true">${b}</div></div>` : '';
  }
  function draw() { if (!room) home(); else if (!V) waiting(); else if (V.phase === 'lobby') lobby(); else table(); Panel.sync(); Friends.sync(); }

  // ---- Animation des cartes ----
  const rect = s => { const el = document.querySelector(`[data-slot="${s}"]`); return el ? el.getBoundingClientRect() : null; };
  function fly(a, b, c, delay = 0) {
    if (calm || !a || !b || !a.width || !b.width) return;
    const d = document.createElement('div'); d.innerHTML = card(c); const el = d.firstChild;
    el.style.setProperty('--w', b.width + 'px'); $('#fly').append(el);
    const t = (r, s) => `translate(${r.left}px,${r.top}px) scale(${s})`;
    el.animate([{ transform: t(a, a.width / b.width) }, { transform: t(b, 1) }], { duration: 320, delay, easing: 'cubic-bezier(.3,.7,.2,1)', fill: 'both' }).onfinish = () => el.remove();
  }
  function onView(v) {
    const prev = V, before = {};
    const fresh = v.ev && v.ev.n !== lastEv && v.phase !== 'lobby', e = v.ev;
    if (fresh && v.players.length > 6 && (!prev || e.k === 'deal')) page = 0;
    if (fresh) for (const s of ['deck', 'pile', 'drawn', e.seat + '-' + e.pos]) before[s] = rect(s);
    V = v;
    if (v.code && v.phase !== 'lobby') Friends.meet(v.players.concat(v.watchers));
    if (!myTurn() || (prev && (prev.step !== v.step || prev.turn !== v.turn))) mode = null;
    const ended = v.phase === 'round' || v.phase === 'over', was = prev && prev.phase === v.phase;
    if (!ended && prev && (prev.phase === 'round' || prev.phase === 'over')) { clearTimeout(sheetTimer); sheet = null; }
    // Rien de neuf : on ne redessine pas, pour ne pas couper un toucher en cours.
    const key = JSON.stringify([v.phase, v.ev && v.ev.n, v.turn, v.players.map(p => [p.id, p.online, p.auto, p.name]), v.watchers.map(w => [w.id, w.ask, w.ok, w.no])]);
    if (key === onView.key && prev) return;
    onView.key = key;
    if (fresh) { const x = tell(v, e); if (x) story = story.concat(x).slice(-3); }
    const pw = prev ? prev.watchers : [], mw = v.watchers.find(w => w.id === me.id);
    if (!prev && mw) toast('La partie a déjà commencé : tu peux regarder.');
    if (prev && !mw && pw.some(w => w.id === me.id)) toast('Tu joues ! Retourne deux cartes.');
    else if (prev && v.phase === 'flip' && v.round === 1 && prev.round > 0 && prev.phase !== 'flip') toast('Nouvelle partie : les scores repartent à zéro.');
    if (mw && pw.some(w => w.id === me.id && w.no !== mw.no)) toast('L\'hôte préfère que tu regardes pour l\'instant.');
    if (room && room.isHost) for (const w of v.watchers) { const o = pw.find(x => x.id === w.id); if (w.ask && !w.ok && !(o && o.ask)) { toast(`${w.name} veut jouer`); beep(523, 784); } else if (prev && !o) toast(`${w.name} regarde la partie`); }
    // Cartes restées cachées, retournées d'office au décompte : on les montre en train de se retourner.
    revealed = new Set();
    if (ended && prev && prev.phase === 'play') v.players.forEach((p, s) => p.cards.forEach((c, i) => { if (typeof c === 'number' && prev.players[s] && prev.players[s].cards[i] === 'h') revealed.add(s + '-' + i); }));
    // On reste sur la table de celui qui vient de jouer, puis on passe à celle du suivant.
    if (fresh && v.phase === 'play' && e.seat !== undefined && e.seat !== mySeat()) { const p = pageOf(e.seat); if (p !== page) { slid = true; page = p; } }
    draw(); revealed = new Set(); slid = false;
    clearTimeout(pageTimer);
    if (v.phase === 'play') pageTimer = setTimeout(() => { if (V === v || (V && V.turn === v.turn)) goPage(pageOf(V.turn)); }, e && e.k === 'flip' && !prev ? 0 : Math.min(800, (window.KOLONN_BOT_MS || 1150) * .7));
    if (ended && !was && pages() > 1) { const tour = i => { if (V && (V.phase === 'round' || V.phase === 'over') && !sheet && i < pages()) { goPage(i); pageTimer = setTimeout(() => tour(i + 1), 1500); } }; pageTimer = setTimeout(() => tour(0), 900); }
    if (ended && !was) { clearTimeout(sheetTimer); sheetTimer = setTimeout(() => { $('#toast').classList.remove('on'); sheet = 'scores'; draw(); beep(520, 660, 780); }, Math.max(4000, pages() > 1 ? 1200 + pages() * 1500 : 0)); }
    if (fresh) {
      const slot = e.seat + '-' + e.pos;
      if (e.k === 'draw') { fly(before.deck, rect('drawn'), v.drawn); beep(330); }
      if (e.k === 'swap' || e.k === 'take') { fly(before[e.k === 'swap' ? 'drawn' : 'pile'], rect(slot), e.in); fly(before[slot], rect('pile'), e.out); beep(300, 380); }
      if (e.k === 'drop') { fly(before.drawn, rect('pile'), e.out); beep(300); }
      if (e.k === 'flip') beep(420);
      if (e.clear) { beep(523, 659, 784, 1046); toast(`${v.players[e.seat].name} retire une colonne`); }
      else if (e.closed) toast(v.players[e.seat].id === me.id ? 'Tu as fini : les autres jouent encore une fois.' : mySeat() < 0 ? `${v.players[e.seat].name} a fini : dernier tour.` : `${v.players[e.seat].name} a fini : il te reste un tour.`);
      lastEv = e.n;
    }
    if (myTurn() && v.step === 'choose' && (!prev || prev.turn !== v.turn || prev.phase !== 'play')) { setTimeout(() => beep(660, 880), 350); if (navigator.vibrate) try { navigator.vibrate(40); } catch (x) { /* rien */ } }
  }
  function onEmote(seat, i) {
    const box = document.querySelector(`[data-seat="${Number(seat)}"]`); if (!EMO[i]) return; if (!box) return V && V.players[seat] && toast(`${V.players[seat].name} ${EMO[i]}`);
    const r = box.getBoundingClientRect(), b = document.createElement('div');
    b.className = 'bubble'; b.textContent = EMO[i]; b.style.left = r.left + r.width / 2 + 'px'; b.style.top = r.top + Math.min(r.height / 2, 90) + 'px';
    $('#fly').append(b); setTimeout(() => b.remove(), 1900);
  }

  // ---- Parties ----
  const onStatus = up => { if (up !== link) { link = up; draw(); } };
  function reset() { Panel.detach(); reacting = false; story = []; room = V = mode = sheet = joining = null; link = hostAway = false; lastEv = 0; onView.key = ''; clearTimeout(sheetTimer); clearTimeout(pageTimer); page = 0; fitKey = ''; }
  function host(online, saved) {
    reset(); link = !online;
    room = new Room.Host({ me, online, saved, onView: v => onView(v), onStatus, onEmote, save: d => store.set('session', Object.assign({ role: 'host' }, d)) });
    if (room.talk) Panel.attach(room.talk, toast, beep);
    draw();
    return room;
  }
  function guest(code) {
    reset(); joining = code; store.set('session', { role: 'guest', code });
    room = new Room.Guest({ me, code, onView, onStatus, onEmote,
      onHostAway: a => { if (a !== hostAway) { hostAway = a; draw(); } },
      onRefused: why => { reset(); store.set('session', null); draw(); toast({ full: 'Cette partie est complète (15 joueurs).', started: 'Cette partie a déjà commencé. L\'hôte doit installer la dernière version.', watchfull: 'Il y a déjà trop de spectateurs.', kicked: 'L\'hôte t\'a retiré de la partie.', end: 'L\'hôte a arrêté la partie.' }[why] || 'Impossible de rejoindre.'); } });
    Panel.attach(room.talk, toast, beep);
    draw();
  }
  function named() {
    const v = Room.cleanName($('#name').value);
    if (!$('#name').value.trim()) { toast('Écris d\'abord ton prénom.'); $('#name').focus(); return false; }
    me.name = v; store.set('name', v); return true;
  }
  // Garde la position dans la liste quand on change un choix.
  function redrawSheet() { const a = $('.sheet > div'), y = a ? a.scrollTop : 0; draw(); const b = $('.sheet > div'); if (b) b.scrollTop = y; }
  // Inviter un joueur récent : on crée la partie s'il n'y en a pas, puis invitation dans le jeu ou par WhatsApp, SMS…
  async function invite(id) {
    if (!room) { if (!named()) return Friends.back(); host(true); }
    const code = V && V.code; if (!code) return toast('Crée d\'abord une partie en ligne.');
    Friends.back();
    if (!await Friends.invite(id, code)) share(code);
  }
  Friends.init({ me, store, toast, beep, invite, busy: () => !!(room && room.talk && room.talk.inCall), playing: () => (room ? (room.isHost ? 'host' : 'guest') : ''), present: () => (V ? V.players.concat(V.watchers).map(p => p.id) : []),
    join(code) { if (room) room.leave(); guest(code); } });
  const actions = {
    bots(d) { bots = Number(d.n); store.set('bots', bots); me.name = $('#name').value; draw(); },
    create() { if (named()) host(true); },
    join() {
      const c = $('#code').value.toUpperCase().replace(/[^A-Z]/g, '');
      if (c.length !== 5) return toast('Le code contient 5 lettres.');
      if (named()) guest(c);
    },
    solo() { if (!$('#name').value.trim()) $('#name').value = 'Moi'; named(); const r = host(false); for (let i = 0; i < bots; i++) r.addBot(); r.start(); },
    resume() { const s = store.get('session'); if (!s) return draw(); if (s.role === 'host') host(!!s.code, s); else guest(s.code); },
    chat() { Panel.open(); }, call() { if (Friends.inCall()) return toast('Termine d\'abord ton appel en cours.'); Panel.call(); }, mic() { Panel.mic(); }, hang() { Panel.hang(); },
    react() { reacting = !reacting; draw(); },
    ask() { room.ask(); toast('Demande envoyée à l\'hôte.'); }, asks() { sheet = 'asks'; draw(); }, unwatch(d) { room.unwatch(d.id); draw(); },
    admit(d) { const w = V.watchers.find(x => x.id === d.id), now = d.n === '1'; sheet = null; if (!room.admit(d.id, now)) toast('Impossible : plus de place, ou il est parti.'); else if (!now) toast(`${w.name} entrera à la fin de la manche.`); draw(); },
    deny(d) { sheet = null; room.deny(d.id); draw(); },
    share() { share(V.code); }, addbot() { room.addBot(); }, remove(d) { room.remove(d.id); },
    start() { sheet = null; room.start(); }, next() { sheet = null; room.next(); },
    looks() { if (!room) me.name = $('#name').value; sheet = 'looks'; draw(); }, look(d) { look = d.id; store.set('look', look); dress(); redrawSheet(); }, back(d) { back = d.id; store.set('back', back); dress(); redrawSheet(); },
    rules() { if (!room) me.name = $('#name').value; sheet = 'rules'; draw(); }, menu() { sheet = 'menu'; draw(); }, scores() { sheet = 'scores'; draw(); },
    close() { sheet = null; draw(); }, sound() { sound = !sound; store.set('sound', sound); draw(); beep(660); },
    quit() { if (room) room.leave(); reset(); store.set('session', null); draw(); },
    emo(d) { const t = Date.now(); if (t - (actions.last || 0) < 700) return; actions.last = t; reacting = false; draw(); room.react(Number(d.n)); },
    page(d) { clearTimeout(pageTimer); goPage(Number(d.n)); },
    deck() { if (myTurn() && V.step === 'choose') { mode = null; room.act({ t: 'draw' }); } },
    pile() {
      if (!myTurn()) return;
      const m = V.step === 'choose' ? 'take' : 'drop';
      mode = mode === m ? null : m; draw();
    },
    mine(d) {
      const pos = Number(d.pos), c = V.players[mySeat()].cards[pos];
      if (c === null) return;
      if (V.phase === 'flip') { if (c === 'h') room.act({ t: 'flip', pos }); return; }
      if (!myTurn()) return;
      if (V.step === 'choose') return mode === 'take' ? room.act({ t: 'take', pos }) : toast('Touche d\'abord la pioche ou la défausse.');
      if (mode === 'drop') return c === 'h' ? room.act({ t: 'drop', pos }) : toast('Choisis une carte encore cachée.');
      room.act({ t: 'swap', pos });
    }
  };
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-do]'); if (!el) return;
    if (el.dataset.do === 'veil') { if (e.target === el) actions.close(); return; }
    if (actions[el.dataset.do]) actions[el.dataset.do](el.dataset);
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && room) room.wake(); });
  window.addEventListener('resize', () => fit());
  if (document.fonts) document.fonts.ready.then(() => { fitKey = ''; fit(); });
  window.addEventListener('online', () => room && room.wake());
  // Bouton Retour d'Android : vrai si le jeu l'a traité.
  window.kolonnBack = () => { if (Friends.back()) return true; if (Panel.close()) return true; if (sheet) { actions.close(); return true; } if (room && V && V.phase !== 'lobby') { actions.menu(); return true; } if (room) { actions.quit(); return true; } return false; };
  draw();
})();
