// Affichage des joueurs récents : liste de l'accueil, conversation, invitation reçue, écran d'appel.
(function (root) {
  'use strict';
  const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`), $ = s => document.querySelector(s);
  const dm = $('#dm'), ring = $('#ring'), inv = $('#invite'), S = root.Hub.ST;
  let hub = null, o = {}, open = null, all = false, more = false, asked = null, tone = 0, clock = 0; const sentTo = {};
  dm.innerHTML = `<div role="dialog" aria-label="Conversation"><header><button class="icon" data-f="close" aria-label="Fermer">${ico('close')}</button><span id="dmwho"></span><button class="round" data-f="call" aria-label="Appeler">${ico('phone')}</button><button class="icon" data-f="more" aria-label="Options">${ico('more')}</button></header>
    <div id="dmmore"></div><div id="dmlog" role="log"></div><form id="dmsay"><input id="dmmsg" maxlength="500" autocomplete="off" placeholder="Message" aria-label="Message" enterkeyhint="send"><button class="round" aria-label="Envoyer">${ico('send')}</button></form></div>`;

  const day = t => new Date(t).toDateString(), two = n => String(n).padStart(2, '0'), hour = t => { const d = new Date(t); return `${two(d.getHours())}:${two(d.getMinutes())}`; };
  const when = t => (!t ? '' : day(t) === day(Date.now()) ? `à ${hour(t)}` : day(t) === day(Date.now() - 864e5) ? 'hier' : `le ${new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}`);
  const state = c => (c.blocked ? 'bloqué' : hub.isOn(c.id) ? (c.busy ? 'en partie' : 'en ligne') : c.seen ? `vu ${when(c.seen)}` : 'hors ligne');
  const face = c => `<i class="av ${hub.isOn(c.id) ? 'on' : ''}">${esc([...c.name][0].toUpperCase())}</i>`;
  const tick = m => (!m.mine || m.st === null || m.st === undefined ? '' : `<span class="tick ${m.st === S.READ ? 'read' : ''}" role="img" aria-label="${['En attente', 'Envoyé', 'Reçu', 'Lu'][m.st]}">${ico(['clock', 'tick', 'ticks', 'ticks'][m.st])}</span>`);

  function rows() {
    const box = $('#friends'); if (!box) return;
    const ok = hub.list.filter(c => !c.blocked), no = hub.list.filter(c => c.blocked), show = all ? ok.concat(no) : ok.slice(0, 4);
    if (!hub.list.length) { box.innerHTML = ''; return; }
    box.innerHTML = `<h2>Joueurs récents</h2><ul class="pals">${show.map(c => {
      const l = hub.log(c.id), m = l[l.length - 1], sub = c.unread && m ? esc(m.info || m.text) : state(c);
      return c.blocked ? `<li><span class="who">${face(c)}<span><b>${esc(c.name)}</b><small>bloqué</small></span></span><button class="mini-btn" data-f="unblock" data-id="${c.id}">Débloquer</button></li>`
        : `<li><button class="who" data-f="open" data-id="${c.id}" aria-label="Écrire à ${esc(c.name)}">${face(c)}<span><b>${esc(c.name)}</b><small class="${c.unread ? 'new' : ''}">${sub}</small></span>${c.unread ? `<em>${c.unread}</em>` : ''}</button><button class="round small" data-f="call" data-id="${c.id}" aria-label="Appeler ${esc(c.name)}">${ico('phone')}</button><button class="mini-btn" data-f="invite" data-id="${c.id}">Inviter</button></li>`; }).join('')}</ul>
      ${hub.list.length > show.length || all ? `<button class="link" data-f="all">${all ? 'Réduire la liste' : `Voir tous les joueurs (${hub.list.length})`}</button>` : ''}`;
  }
  // Dans le salon : inviter sans quitter l'écran.
  function lobbyRows() {
    const box = $('#invites'); if (!box) return;
    const here = o.present(), l = hub.list.filter(c => !c.blocked && !here.includes(c.id)).slice(0, 6);
    box.innerHTML = l.length ? `<p class="lead">Inviter un joueur récent</p><ul class="pals">${l.map(c => `<li><span class="who">${face(c)}<span><b>${esc(c.name)}</b><small>${state(c)}</small></span></span><button class="mini-btn" data-f="invite" data-id="${c.id}">${Date.now() - (sentTo[c.id] || 0) < 20000 ? 'Invité' : 'Inviter'}</button></li>`).join('')}</ul>` : '';
  }
  function talkBox() {
    const c = open && hub.find(open); if (!c) { dm.hidden = true; open = null; return; }
    $('#dmwho').innerHTML = `${face(c)}<span><b>${esc(c.name)}</b><small>${state(c)}</small></span>`;
    $('#dmmore').innerHTML = more ? `<button class="mini-btn" data-f="invite">Inviter à jouer</button><button class="mini-btn" data-f="remove">Supprimer</button><button class="mini-btn red" data-f="block">Bloquer</button>` : '';
    const l = hub.log(c.id), log = $('#dmlog'); let d = '';
    const html = (l.length ? '' : `<p class="lead">Écris à ${esc(c.name)}. Si son jeu est fermé, le message part dès que vous avez tous les deux le jeu ouvert.</p>`) + l.map(m => {
      const head = day(m.at) !== d ? `<p class="day">${day(m.at) === day(Date.now()) ? 'Aujourd\'hui' : when(m.at).replace(/^le /, '')}</p>` : ''; d = day(m.at);
      return head + (m.info ? `<p class="day">${esc(m.info)}, ${hour(m.at)}</p>` : `<div class="msg ${m.mine ? 'mine' : ''}"><span>${esc(m.text)}</span><small>${hour(m.at)}${tick(m)}</small></div>`); }).join('')
      + (l.some(m => m.mine && m.st === S.WAIT) ? `<p class="day">En attente : ${esc(c.name)} n'a pas le jeu ouvert.</p>` : '');
    if (log.dataset.h !== html) { log.innerHTML = html; log.dataset.h = html; log.scrollTop = log.scrollHeight; }
    if (!document.hidden) hub.seen(c.id);
  }
  function callBox() {
    const x = hub.cur, c = x && hub.find(x.id); clearInterval(clock); clearInterval(tone);
    const mini = !!x && x.st === 'on', was = document.body.classList.contains('oncall');
    document.body.classList.toggle('oncall', mini); ring.className = mini ? 'mini-call' : ''; ring.hidden = !c;
    if (mini !== was) root.dispatchEvent(new Event('resize'));
    if (!c) { ring.innerHTML = ''; return; }
    const b = (f, icon, text, cls) => `<button class="bigcall ${cls}" data-f="${f}"><i>${ico(icon)}</i>${mini ? '' : `<span>${text}</span>`}</button>`.replace('<button', `<button aria-label="${text}"`);
    const line = () => (x.st === 'in' ? 'Appel entrant' : x.st === 'out' ? (x.rings ? 'Ça sonne' : 'Appel en cours') : x.lost ? 'Réseau instable' : !x.t0 ? 'Connexion' : `${Math.floor((Date.now() - x.t0) / 60000)}:${two(Math.floor((Date.now() - x.t0) / 1000) % 60)}`);
    ring.innerHTML = `<div>${mini ? '' : `<i class="av big">${esc([...c.name][0].toUpperCase())}</i>`}<p><b>${esc(c.name)}</b><small>${line()}</small></p><nav>${x.st === 'in' ? b('refuse', 'hang', 'Refuser', 'red') + b('accept', 'phone', 'Répondre', 'green') : x.st === 'out' ? b('refuse', 'hang', 'Raccrocher', 'red') : b('mute', x.mic || !x.tx ? 'mic' : 'micoff', x.mic || !x.tx ? 'Couper le micro' : 'Activer le micro', x.mic || !x.tx ? 'on' : 'off') + b('refuse', 'hang', 'Raccrocher', 'red')}</nav></div>`;
    if (x.st === 'on') clock = setInterval(() => { const s = ring.querySelector('small'); if (s) s.textContent = line(); }, 500);
    else { const play = x.st === 'in' ? () => { o.beep(880, 660, 880, 660); if (navigator.vibrate) try { navigator.vibrate([300, 150, 300]); } catch (e) { /* rien */ } } : () => o.beep(440, 440); play(); tone = setInterval(play, 2200); }
  }
  function inviteBox() {
    const c = asked && hub.find(asked.id); inv.hidden = !c; if (!c) { inv.innerHTML = ''; return; }
    const r = o.playing();
    inv.innerHTML = `<div role="alertdialog" aria-label="Invitation"><p><b>${esc(c.name)} t'invite à jouer</b>${r ? `<small>${r === 'host' ? 'Ta partie en cours sera arrêtée pour tous.' : 'Tu quitteras ta partie en cours.'}</small>` : ''}</p><button class="btn line" data-f="later">Plus tard</button><button class="btn main" data-f="joininv">Rejoindre</button></div>`;
  }
  const why = e => o.toast(e && e.name === 'NotAllowedError' ? 'Micro refusé. Autorise-le dans les réglages du téléphone.' : 'Micro indisponible.');
  const act = {
    open(id) { open = id; more = false; dm.hidden = false; fitKb(); talkBox(); },
    close() { Friends.back(); }, more() { more = !more; talkBox(); }, all() { all = !all; rows(); },
    async call(id) {
      const c = hub.find(id || open); if (!c) return;
      if (hub.cur || o.busy()) return o.toast('Termine d\'abord ton appel en cours.');
      if (!hub.isOn(c.id)) return o.toast(`${c.name} n'a pas le jeu ouvert. Écris-lui ou invite-le.`);
      try { await hub.call(c.id); } catch (e) { why(e); }
    },
    async accept() { try { await hub.accept(); } catch (e) { why(e); } }, refuse() { hub.hang(); }, async mute() { try { await hub.mute(); } catch (e) { why(e); } },
    invite(id) { o.invite(id || open); }, unblock(id) { hub.block(id, false); },
    remove() { const c = hub.find(open); Friends.back(); hub.remove(c.id); o.toast(`${c.name} est supprimé de ta liste.`); },
    block() { const c = hub.find(open); Friends.back(); hub.block(c.id, true); o.toast(`${c.name} est bloqué : plus de messages, d'appels ni d'invitations.`); },
    later() { asked = null; inviteBox(); }, joininv() { const a = asked; asked = null; inviteBox(); Friends.back(); o.join(a.code); }
  };
  document.addEventListener('click', e => { if (e.target === dm) return Friends.back(); const b = e.target.closest('[data-f]'); if (b && hub) act[b.dataset.f](b.dataset.id); });
  $('#dmsay').addEventListener('submit', e => { e.preventDefault(); const i = $('#dmmsg'); if (hub.write(open, i.value)) { i.value = ''; i.focus(); } });
  const vv = root.visualViewport, fitKb = () => { if (vv && !dm.hidden) { dm.style.top = vv.offsetTop + 'px'; dm.style.height = vv.height + 'px'; } };
  if (vv) { vv.addEventListener('resize', fitKb); vv.addEventListener('scroll', fitKb); }

  const Friends = root.Friends = {
    // opts : me, store, toast, beep, busy(), playing(), present(), invite(id), join(code)
    init(opts) {
      o = opts; if (root.KOLONN_SOLO) return;
      hub = this.hub = new root.Hub({ me: o.me, store: o.store, busy: o.busy, playing: o.playing, onNote: t => o.toast(t), onCall: callBox, onChange: () => this.sync(),
        onMsg: (c, m) => { if (open === c.id && !document.hidden) return o.beep(740); o.beep(740, 880); o.toast(`${c.name} : ${m.info || (m.text.length > 60 ? m.text.slice(0, 60) + '…' : m.text)}`); },
        onInvite: (c, code) => { if (asked && asked.code === code) return; asked = { id: c.id, code }; inviteBox(); o.beep(523, 659, 784); } });
      document.addEventListener('visibilitychange', () => { if (document.hidden) hub.sleep(); else { hub.wake(); this.sync(); } });
      root.addEventListener('online', () => hub.wake());
    },
    sync() { if (!hub) return; hub.status(); rows(); lobbyRows(); if (open) talkBox(); },
    meet(people) { if (hub) hub.meet(people); },
    note(m) { if (hub && m.conv && m.text) hub.note(m.conv, { text: m.text, mine: !!m.mine }); },
    inCall() { return !!(hub && hub.cur); },
    // Invitation dans le jeu si la personne l'a ouvert ; sinon l'appelant passe par le partage du téléphone.
    async invite(id, code) { const ok = await hub.invite(id, code), c = hub.find(id); if (ok) { sentTo[id] = Date.now(); o.toast(`Invitation envoyée à ${c.name}.`); lobbyRows(); } return ok; },
    back() { if (dm.hidden) return false; dm.hidden = true; open = null; $('#dmmsg').value = ''; $('#dmmsg').blur(); this.sync(); return true; }
  };
})(globalThis);
