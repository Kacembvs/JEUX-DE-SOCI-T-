// Panneau de discussion. Il vit hors de la table, pour qu'un coup joué n'efface pas le message en cours d'écriture.
(function (root) {
  'use strict';
  const box = document.querySelector('#talk');
  const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  let talk = null, toast = () => {}, beep = () => {}, unread = 0, playing = null, clock = 0;
  const shown = () => !box.hidden;
  box.innerHTML = `<div role="dialog" aria-label="Discussion"><header><h2>Discussion</h2><button class="icon" data-t="close" aria-label="Fermer">✕</button></header>
    <section id="call"></section><div id="log" role="log"></div>
    <form id="say"><input id="msg" maxlength="300" autocomplete="off" placeholder="Ton message" aria-label="Ton message" enterkeyhint="send"><button type="button" class="icon" data-t="rec" aria-label="Enregistrer un message vocal">🎙️</button><button class="btn main" id="go">Envoyer</button></form>
    <div id="rec" hidden><span></span><button class="btn line" data-t="cancel">Annuler</button><button class="btn main" data-t="send">Envoyer</button></div></div>`;
  const $ = s => box.querySelector(s);

  const why = e => toast(e && (e.name === 'NotAllowedError' || e.name === 'SecurityError') ? 'Micro refusé. Autorise-le dans les réglages du téléphone.' : 'Micro indisponible.');
  function drawLog() {
    const log = $('#log'); log.innerHTML = '';
    if (!talk.log.length) { const p = document.createElement('p'); p.className = 'lead'; p.textContent = talk.key ? 'Écris le premier message, ou enregistre un vocal.' : 'Connexion à la discussion. L\'hôte doit avoir la dernière version du jeu.'; log.append(p); }
    talk.log.forEach((m, i) => {
      const d = document.createElement('div'); d.className = 'msg' + (m.mine ? ' mine' : '');
      if (!m.mine) { const b = document.createElement('b'); b.textContent = m.name; d.append(b); }
      if (m.url) { const k = document.createElement('button'); k.className = 'voice'; k.dataset.t = 'play'; k.dataset.i = i; k.textContent = `${playing && playing.m === m ? '⏸' : '▶'} Vocal · ${m.sec} s`; d.append(k); }
      else { const s = document.createElement('span'); s.textContent = m.text; d.append(s); }
      log.append(d);
    });
    log.scrollTop = log.scrollHeight;
  }
  function drawCall() {
    const on = talk.inCall, n = talk.members.size;
    const who = [...talk.members].map(([id, m]) => { const p = talk.player(id); if (!p) return ''; const st = on ? talk.state(id) : 'ok';
      return `<li data-id="${esc(id)}">${m.mic ? '🎙️' : '🔇'} ${esc(p.name)}${st === 'wait' ? ' <small>connexion</small>' : st === 'ko' ? ' <small>réseau bloqué</small>' : ''}</li>`; }).join('');
    $('#call').innerHTML = `${n ? `<ul>${who}</ul>` : ''}${on
      ? `<div class="row2"><button class="btn ${talk.mic ? 'main' : 'line'}" data-t="mic">${talk.mic ? '🎙️ Couper mon micro' : '🔇 Activer mon micro'}</button><button class="btn line" data-t="leave">Quitter l'appel</button></div>${n ? '' : '<p class="lead">Tu es seul dans l\'appel pour l\'instant.</p>'}`
      : `<button class="btn line" data-t="join" ${talk.key ? '' : 'disabled'}>📞 ${n ? 'Rejoindre l\'appel' : 'Lancer un appel audio'}</button>`}`;
  }
  function sync() {
    for (const b of document.querySelectorAll('.chatbtn')) b.dataset.n = unread || '';
    const m = document.querySelector('#micro'); if (!m || !talk) return;
    const big = m.classList.contains('btn'), ic = !talk.inCall ? '📞' : talk.mic ? '🎙️' : '🔇', tx = !talk.inCall ? (talk.members.size ? 'Rejoindre' : 'Appel audio') : talk.mic ? 'Micro activé' : 'Micro coupé';
    m.textContent = big ? `${ic} ${tx}` : ic; m.setAttribute('aria-label', tx); m.classList.toggle('live', talk.inCall ? !!talk.mic : talk.members.size > 0);
  }
  function change() { if (!talk) return; sync(); if (shown()) { drawCall(); drawRec(); if (!talk.log.length) drawLog(); } }
  function drawRec() {
    const r = talk && talk.rec && talk.rec.t0 ? talk.rec : null;
    $('#rec').hidden = !r; $('#say').hidden = !!r; clearInterval(clock);
    if (r) { const f = () => { $('#rec span').textContent = `🔴 ${Math.floor((Date.now() - r.t0) / 1000)} s / ${root.Talk.MAX_SEC} s`; }; f(); clock = setInterval(f, 500); }
  }
  function stopPlay() { if (playing) { playing.a.pause(); playing = null; } }
  const act = {
    close() { Panel.close(); },
    async rec() { if (!talk.key) return toast('La discussion n\'est pas encore connectée.'); stopPlay(); try { await talk.record(); } catch (e) { why(e); } },
    cancel() { talk.cancelRecord(); }, send() { talk.sendRecord(); },
    join() { talk.joinCall(); }, leave() { talk.leaveCall(); },
    async mic() { try { await talk.setMic(!talk.mic); } catch (e) { why(e); } },
    play(d) {
      const m = talk.log[Number(d.i)], same = playing && playing.m === m; stopPlay();
      if (!same) { const a = new Audio(m.url), me = playing = { m, a }; a.onended = () => { if (playing === me) { playing = null; drawLog(); } }; a.play().catch(() => { if (playing === me) playing = null; toast('Ce téléphone ne sait pas lire ce vocal.'); drawLog(); }); }
      drawLog();
    }
  };
  box.addEventListener('click', e => { if (e.target === box) return Panel.close(); const b = e.target.closest('[data-t]'); if (b && talk) act[b.dataset.t](b.dataset); });
  $('#say').addEventListener('submit', async e => {
    e.preventDefault(); const i = $('#msg'); if (!i.value.trim()) return;
    if (await talk.say(i.value)) { i.value = ''; i.focus(); } else toast('Message non envoyé : la discussion n\'est pas connectée.');
  });
  // Au-dessus du clavier de l'iPhone.
  const vv = root.visualViewport, fit = () => { if (shown()) { box.style.top = vv.offsetTop + 'px'; box.style.height = vv.height + 'px'; } };
  if (vv) { vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit); }
  // Contour autour de celui qui parle, gardé un instant entre deux syllabes.
  const heard = {};
  setInterval(() => {
    if (!talk || !talk.inCall) { for (const e of document.querySelectorAll('.talks')) e.classList.remove('talks'); return; }
    for (const [id] of talk.members) { if (talk.level(id) > 0.02) heard[id] = Date.now(); const loud = Date.now() - (heard[id] || 0) < 450, n = talk.players().findIndex(p => p.id === id);
      for (const e of [document.querySelector(`.opp[data-seat="${n}"]`), $(`#call li[data-id="${id}"]`)]) if (e) e.classList.toggle('talks', loud); }
  }, 70);

  const Panel = root.Panel = {
    attach(t, toastFn, beepFn) {
      talk = t; toast = toastFn; beep = beepFn; unread = 0;
      t.onChange = change; t.onNote = x => { toast(x); beep(440, 660); };
      t.onNew = m => { if (shown()) drawLog(); if (!m.mine) { beep(740); if (!shown()) { unread++; toast(`${m.name} : ${m.url ? 'message vocal' : m.text.length > 60 ? m.text.slice(0, 60) + '…' : m.text}`); } } };
      sync();
    },
    detach() { stopPlay(); talk = null; unread = 0; box.hidden = true; $('#msg').value = ''; },
    open() { if (!talk) return; unread = 0; box.hidden = false; if (vv) fit(); drawLog(); drawCall(); drawRec(); sync(); },
    close() { if (!shown()) return false; if (talk) talk.cancelRecord(); stopPlay(); box.hidden = true; $('#msg').blur(); return true; },
    async micro() {
      if (!talk) return;
      if (talk.inCall) return act.mic();
      const ok = await talk.joinCall(); if (ok === null) return;
      if (!ok) return toast('L\'appel n\'est pas encore prêt. L\'hôte doit avoir la dernière version du jeu.');
      toast('Tu es dans l\'appel, micro coupé. Touche 🔇 pour parler.');
    },
    sync
  };
})(globalThis);
