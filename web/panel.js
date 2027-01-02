// Panneau de discussion. Il vit hors de la table, pour qu'un coup joué n'efface pas le message en cours d'écriture.
(function (root) {
  'use strict';
  const box = document.querySelector('#talk');
  const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  let talk = null, toast = () => {}, beep = () => {}, unread = {}, conv = '', playing = null, clock = 0;
  const shown = () => !box.hidden;
  box.innerHTML = `<div role="dialog" aria-label="Messages"><header><h2>Messages</h2><button class="icon" data-t="close" aria-label="Fermer">${ico('close')}</button></header>
    <section id="call"></section><nav id="convs" aria-label="Conversations"></nav><p id="priv" hidden></p><div id="log" role="log"></div>
    <form id="say"><input id="msg" maxlength="300" autocomplete="off" placeholder="Message" aria-label="Message" enterkeyhint="send"><button type="button" class="round" id="recbtn" data-t="rec" aria-label="Enregistrer un message vocal">${ico('mic')}</button><button class="round" id="go" aria-label="Envoyer" hidden>${ico('send')}</button></form>
    <div id="rec" hidden><button class="round plain" data-t="cancel" aria-label="Supprimer">${ico('trash')}</button><i class="dot"></i><span></span><button class="round" data-t="send" aria-label="Envoyer le vocal">${ico('send')}</button></div></div>`;
  const $ = s => box.querySelector(s);

  const why = e => toast(e && (e.name === 'NotAllowedError' || e.name === 'SecurityError') ? 'Micro refusé. Autorise-le dans les réglages du téléphone.' : 'Micro indisponible.');
  const total = () => Object.values(unread).reduce((a, b) => a + b, 0);
  const others = () => talk.players().filter(p => !p.bot && p.id !== talk.me.id);
  // Une conversation pour tous, et une privée avec chaque personne.
  function drawConvs() {
    const list = others(); if (conv && !list.some(p => p.id === conv)) conv = '';
    const nav = $('#convs'), at = nav.scrollLeft, chip = (id, name) => `<button data-t="conv" data-id="${esc(id)}" aria-pressed="${id === conv}" data-n="${unread[id] || ''}">${id ? ico('lock') : ''}${esc(name)}</button>`;
    nav.innerHTML = chip('', 'Tous') + list.map(p => chip(p.id, p.name)).join(''); nav.scrollLeft = at;
    const p = conv && talk.player(conv); $('#priv').hidden = !p; if (p) $('#priv').textContent = `Conversation privée : seuls toi et ${p.name} la voyez.`;
    $('#msg').placeholder = p ? `Message privé à ${p.name}` : 'Message à tous';
  }
  const typing = () => { const t = !!$('#msg').value.trim(); $('#go').hidden = !t; $('#recbtn').hidden = t; };
  function drawLog() {
    drawConvs();
    const log = $('#log'); log.innerHTML = '';
    if (!talk.log.some(m => m.conv === conv)) { const p = document.createElement('p'); p.className = 'lead'; p.textContent = talk.key ? 'Écris le premier message, ou enregistre un vocal.' : 'Connexion à la discussion. L\'hôte doit avoir la dernière version du jeu.'; log.append(p); }
    talk.log.forEach((m, i) => {
      if (m.conv !== conv) return;
      const d = document.createElement('div'); d.className = 'msg' + (m.mine ? ' mine' : '');
      if (!m.mine && !conv) { const b = document.createElement('b'); b.textContent = m.name; d.append(b); }
      if (m.url) { const k = document.createElement('button'); k.className = 'voice'; k.dataset.t = 'play'; k.dataset.i = i; k.innerHTML = ico(playing && playing.m === m ? 'pause' : 'play') + `<span>Message vocal, ${Number(m.sec)} s</span>`; d.append(k); }
      else { const s = document.createElement('span'); s.textContent = m.text; d.append(s); }
      log.append(d);
    });
    log.scrollTop = log.scrollHeight;
  }
  function drawCall() {
    const on = talk.inCall, n = talk.members.size;
    const who = [...talk.members].map(([id, m]) => { const p = talk.player(id); if (!p) return ''; const st = on ? talk.state(id) : 'ok';
      return `<li data-id="${esc(id)}">${ico(m.mic ? 'mic' : 'micoff')}${esc(p.name)}${st === 'wait' ? ' <small>connexion</small>' : st === 'ko' ? ' <small>réseau bloqué</small>' : ''}</li>`; }).join('');
    $('#call').innerHTML = `${n ? `<ul>${who}</ul>` : ''}${on
      ? `<div class="incall"><p><b>Appel en cours</b>${n ? '' : ' · personne d\'autre pour l\'instant'}</p><button class="round ${talk.mic ? 'on' : 'off'}" data-t="mic" aria-label="${talk.mic ? 'Couper le micro' : 'Activer le micro'}">${ico(talk.mic ? 'mic' : 'micoff')}</button><button class="round red" data-t="leave" aria-label="Raccrocher">${ico('hang')}</button></div>`
      : `<button class="btn green" data-t="join" ${talk.key ? '' : 'disabled'}>${ico('phone')} ${n ? 'Rejoindre l\'appel' : 'Appeler tout le monde'}</button>`}`;
  }
  function sync() {
    for (const b of document.querySelectorAll('.chatbtn')) b.dataset.n = talk && total() || '';
    const m = document.querySelector('#calltools'); if (!m || !talk) return;
    const b = (d, icon, text, cls) => `<button class="tool ${cls}" data-do="${d}"><i>${ico(icon)}</i><span>${text}</span></button>`;
    const h = talk.inCall ? b('mic', talk.mic ? 'mic' : 'micoff', talk.mic ? 'Micro activé' : 'Micro coupé', talk.mic ? 'on' : 'off') + b('hang', 'hang', 'Raccrocher', 'red') : b('call', 'phone', talk.members.size ? 'Rejoindre' : 'Appeler', 'green' + (talk.members.size ? ' ring' : ''));
    if (m.dataset.h !== h) { m.innerHTML = h; m.dataset.h = h; }
  }
  function change() { if (!talk) return; sync(); if (shown()) { drawCall(); drawRec(); drawConvs(); if (!talk.log.length) drawLog(); } }
  function drawRec() {
    const r = talk && talk.rec && talk.rec.t0 ? talk.rec : null;
    $('#rec').hidden = !r; $('#say').hidden = !!r; clearInterval(clock);
    if (r) { const f = () => { $('#rec span').textContent = `${Math.floor((Date.now() - r.t0) / 1000)} s / ${root.Talk.MAX_SEC} s`; }; f(); clock = setInterval(f, 500); }
  }
  function stopPlay() { if (playing) { playing.a.pause(); playing = null; } }
  const act = {
    close() { Panel.close(); },
    async rec() { if (!talk.key) return toast('La discussion n\'est pas encore connectée.'); stopPlay(); try { await talk.record(conv); } catch (e) { why(e); } },
    cancel() { talk.cancelRecord(); }, send() { talk.sendRecord(); },
    join() { talk.joinCall(); }, leave() { talk.leaveCall(); },
    async mic() { try { await talk.setMic(!talk.mic); } catch (e) { why(e); } },
    conv(d) { talk.cancelRecord(); stopPlay(); conv = d.id; delete unread[conv]; drawLog(); sync(); },
    play(d) {
      const m = talk.log[Number(d.i)], same = playing && playing.m === m; stopPlay();
      if (!same) { const a = new Audio(m.url), me = playing = { m, a }; a.onended = () => { if (playing === me) { playing = null; drawLog(); } }; a.play().catch(() => { if (playing === me) playing = null; toast('Ce téléphone ne sait pas lire ce vocal.'); drawLog(); }); }
      drawLog();
    }
  };
  box.addEventListener('click', e => { if (e.target === box) return Panel.close(); const b = e.target.closest('[data-t]'); if (b && talk) act[b.dataset.t](b.dataset); });
  $('#say').addEventListener('submit', async e => {
    e.preventDefault(); const i = $('#msg'); if (!i.value.trim()) return;
    if (await talk.say(i.value, conv)) { i.value = ''; typing(); i.focus(); } else toast('Message non envoyé : la discussion n\'est pas connectée.');
  });
  $('#msg').addEventListener('input', typing);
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
      talk = t; toast = toastFn; beep = beepFn; unread = {}; conv = '';
      t.onChange = change; t.onNote = x => { toast(x); beep(440, 660); };
      t.onNew = m => {
        root.Friends.note(m);
        const seen = shown() && m.conv === conv;
        if (!m.mine) { beep(740); if (!seen) { unread[m.conv] = (unread[m.conv] || 0) + 1; toast(`${m.name}${m.conv ? ' (en privé)' : ''} : ${m.url ? 'message vocal' : m.text.length > 60 ? m.text.slice(0, 60) + '…' : m.text}`); } }
        if (shown()) drawLog();
      };
      sync();
    },
    detach() { stopPlay(); talk = null; unread = {}; conv = ''; box.hidden = true; $('#msg').value = ''; typing(); },
    open() { if (!talk) return; delete unread[conv]; box.hidden = false; if (vv) fit(); typing(); drawLog(); drawCall(); drawRec(); sync(); },
    close() { if (!shown()) return false; if (talk) talk.cancelRecord(); stopPlay(); box.hidden = true; $('#msg').blur(); return true; },
    mic() { if (talk) return act.mic(); },
    hang() { if (talk) { talk.leaveCall(); toast('Appel terminé.'); } },
    async call() {
      if (!talk || talk.inCall) return;
      const ok = await talk.joinCall(); if (ok === null) return;
      if (!ok) return toast('L\'appel n\'est pas encore prêt. L\'hôte doit avoir la dernière version du jeu.');
      toast('Tu es dans l\'appel, micro coupé. Touche « Micro coupé » pour parler.');
    },
    sync
  };
})(globalThis);
