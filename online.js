/* Jogo em sala: o celular que cria manda no jogo; os outros espelham a tela e enviam os toques. */
(() => {
  const $ = id => document.getElementById(id);
  const LIB = 'https://cdnjs.cloudflare.com/ajax/libs/peerjs/1.5.4/peerjs.min.js';
  const PREFIX = 'trilha-do-saber-sala-';
  let myId;
  try { myId = sessionStorage.getItem('tds_id'); } catch (e) {}
  if (!myId) { myId = Math.random().toString(36).slice(2, 10); try { sessionStorage.setItem('tds_id', myId); } catch (e) {} }

  let role = null, peer = null, conn = null, code = '', seats = [], started = false;
  let modalVersion = 0, duelActor = null, remote = false, timer = null, dropTimer = null, mySeat = -1, view = null, shown = {};

  const loadLib = () => window.Peer ? Promise.resolve() : new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = LIB; s.onload = ok; s.onerror = () => { s.remove(); fail(); };
    document.head.appendChild(s);
  });

  /* ---------- telas ---------- */
  const box = document.createElement('div');
  box.id = 'onlineBox'; box.className = 'hidden';
  document.body.appendChild(box);
  const open = html => { box.innerHTML = `<div class="ol-panel">${html}<button type="button" class="ol-link" data-ol="leave">Sair</button></div>`; box.classList.remove('hidden'); };
  const hide = () => box.classList.add('hidden');
  const msg = t => { const el = $('olMsg'); if (el) el.textContent = t; };

  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'secondary'; btn.textContent = '📶 JOGAR EM REDE';
  btn.onclick = () => open(`<h2 class="ol-title">🧭 Jogar em rede</h2>
    <label for="olHostName">Seu nome</label><input id="olHostName" maxlength="16" autocomplete="off">
    <button type="button" class="ol-orange" data-ol="create">CRIAR SALA</button>
    <button type="button" class="ol-green" data-ol="joinForm">ENTRAR NA SALA</button><p id="olMsg"></p>`);
  document.querySelector('.lobby-cta-row').appendChild(btn);

  const joinForm = () => open(`<p>Celular dos outros</p><h2 class="ol-title">🔎 ENTRAR NA SALA</h2>
    <label for="olCode">Código da sala 🎒</label><input id="olCode" inputmode="numeric" maxlength="4" autocomplete="off">
    <label for="olName">Seu nome</label><input id="olName" maxlength="16" autocomplete="off">
    <button type="button" class="ol-green" data-ol="join">ENTRAR ➜</button>
    <p id="olMsg">Depois é só esperar o início</p>`);

  function hostRoom() {
    const rows = seats.map((s, i) => `<div class="ol-row">${esc(s.name)}${i ? '' : ' (você)'}<span>${s.online ? '✔' : '…'}</span></div>`).join('');
    open(`<p>Celular de quem cria</p><h2 class="ol-title">🎒 SUA SALA</h2>
      <div class="ol-code">Código da Sala:<b>${code}</b></div>${rows}
      ${seats.length < 8 ? '<div class="ol-row ol-wait">Aguardando...<span>⏱</span></div>' : ''}
      <button type="button" class="ol-orange" data-ol="start">INICIAR PARTIDA</button><p id="olMsg"></p>`);
  }

  /* ---------- quem cria ---------- */
  async function create() {
    const name = $('olHostName').value.trim() || 'Jogador 1';
    msg('Conectando...');
    try { await loadLib(); } catch (e) { return msg('Sem internet. Ligue os dados e tente de novo.'); }
    if (peer) peer.destroy();
    code = String(Math.floor(1000 + Math.random() * 9000));
    peer = new Peer(PREFIX + code);
    peer.on('open', () => { role = 'host'; seats = [{ id: myId, name, online: true }]; hostRoom(); });
    peer.on('error', e => e.type === 'unavailable-id' ? create() : msg('Falha na conexão. Tente de novo.'));
    peer.on('disconnected', () => { if (!peer.destroyed) setTimeout(() => peer && !peer.destroyed && peer.reconnect(), 2000); });
    peer.on('connection', c => {
      c.on('data', d => onHostData(c, d));
      c.on('close', () => drop(c));
    });
  }

  function onHostData(c, d) {
    if (d.t === 'join') {
      let i = seats.findIndex(s => s.id === d.id);
      if (i < 0) {
        if (started || seats.length >= 8) return c.send({ t: 'no', why: started ? 'A partida já começou.' : 'Sala cheia.' });
        let name = String(d.name || '').trim().slice(0, 16) || `Jogador ${seats.length + 1}`;
        if (seats.some(s => s.name.toLowerCase() === name.toLowerCase())) name = `${name.slice(0, 14)} ${seats.length + 1}`;
        i = seats.push({ id: d.id, name }) - 1;
      }
      Object.assign(seats[i], { conn: c, online: true });
      c.send({ t: 'seat', seat: i });
      if (started) { c.send(snapshot()); watchDrop(); } else { hostRoom(); tellLobby(); }
      return;
    }
    const seat = seats.findIndex(s => s.conn === c);
    if (d.t === 'click' && started && seat === actor() && d.mv === modalVersion) press(d);
  }

  function drop(c) {
    const i = seats.findIndex(s => s.conn === c);
    if (i < 0) return;
    seats[i].online = false;
    if (!started) { seats.splice(i, 1); hostRoom(); tellLobby(); seats.forEach((s, n) => s.conn && s.conn.send({ t: 'seat', seat: n })); }
    else { toast(`${seats[i].name} caiu. 30 s para voltar.`); watchDrop(); }
  }

  function watchDrop() {
    const s = seats[actor()];
    if (!s || s.online) { clearTimeout(dropTimer); dropTimer = null; return; }
    if (dropTimer) return;
    const who = actor();
    dropTimer = setTimeout(() => {
      dropTimer = null;
      if (actor() !== who || seats[who].online) return;
      clearInterval(timerInterval); duelState = null; duelActor = null; closeModal(); advanceTurn();
    }, 30000);
  }

  const send = d => seats.forEach(s => s.online && s.conn && s.conn.send(d));
  const tellLobby = () => send({ t: 'lobby', names: seats.map(s => s.name) });
  const actor = () => (duelState && duelActor !== null) ? duelActor : turn;

  function start() {
    if (seats.length < 2) return msg('Espere pelo menos mais um jogador.');
    $('playerCount').value = seats.length;
    renderLobbyCards();
    seats.forEach((s, i) => { lobbySlots[i].name = s.name; });
    started = true; hide(); startGame(); publish();
  }

  const snapshot = () => ({
    t: 'state', mv: modalVersion, actor: actor(),
    game: { players, turn, round, qcount, totalTiles },
    lobby: $('gameScreen').classList.contains('hidden'),
    modal: $('modalBackdrop').classList.contains('show') ? $('modalContent').innerHTML : null,
    flip: $('flipOverlay').classList.contains('hidden') ? '' : $('flipOverlay').innerHTML,
    toast: $('toastBanner').classList.contains('hidden') ? '' : $('toastBanner').textContent,
    winner: $('victoryScreen').classList.contains('hidden') ? null : players.findIndex(p => p.pos >= totalTiles)
  });

  function publish() {
    if (role !== 'host' || !started || timer) return;
    timer = setTimeout(() => { timer = null; watchDrop(); send(snapshot()); }, 80);
  }
  const watcher = new MutationObserver(publish);
  ['modalBackdrop', 'flipOverlay', 'gameScreen', 'toastBanner', 'victoryScreen'].forEach(id =>
    watcher.observe($(id), { subtree: true, childList: true, attributes: true, characterData: true }));

  const originalModal = window.modal;
  window.modal = html => { modalVersion++; originalModal(html); };
  const originalDuel = window.renderDuelTurn;
  window.renderDuelTurn = i => { duelActor = i; originalDuel(i); };

  /* ---------- toques ---------- */
  const SELECTOR = '#modalContent button, #modalContent [onclick], #playBtn, #useCardShortcutBtn, #cardsHand .tactical-card';
  function locate(el) {
    if (el.id === 'playBtn' || el.id === 'useCardShortcutBtn') return { id: el.id };
    const root = el.closest('#modalContent, #cardsHand');
    return { root: root.id, i: [...root.querySelectorAll('button, [onclick]')].indexOf(el) };
  }

  function press(d) {
    if (d.id && d.id !== 'playBtn' && d.id !== 'useCardShortcutBtn') return;
    if (d.root && d.root !== 'modalContent' && d.root !== 'cardsHand') return;
    const el = d.id ? $(d.id) : $(d.root).querySelectorAll('button, [onclick]')[d.i];
    const openModal = $('modalBackdrop').classList.contains('show');
    if (!el || el.disabled || !$('flipOverlay').classList.contains('hidden')) return;
    if (openModal !== (d.root === 'modalContent')) return;
    if (/returnToLobby|confirmRestart/.test(el.getAttribute('onclick') || '')) return;
    Object.entries(d.values || {}).forEach(([id, v]) => { const f = $(id); if (f && $('modalContent').contains(f)) f.value = v; });
    remote = true; try { el.click(); } finally { remote = false; }
  }

  document.addEventListener('click', e => {
    const ol = e.target.closest('[data-ol]');
    if (ol) {
      const a = ol.dataset.ol;
      if (a === 'create') create(); else if (a === 'joinForm') joinForm();
      else if (a === 'join') join(); else if (a === 'start') start(); else location.reload();
      return;
    }
    if (!role || remote) return;
    if (role === 'guest' && e.target.closest('.victory-again, [onclick*="confirmRestart"]')) {
      e.stopPropagation(); e.preventDefault(); location.reload(); return;
    }
    const el = e.target.closest(SELECTOR);
    if (!el || (role === 'host' && !started)) return;
    if (role === 'host') {
      if (actor() === 0) return;
      e.stopPropagation(); e.preventDefault(); toast(`Aguarde: vez de ${players[actor()].name}.`); return;
    }
    e.stopPropagation(); e.preventDefault();
    if (!view || view.actor !== mySeat) return toast('Aguarde a sua vez.');
    const values = {};
    $('modalContent').querySelectorAll('input[id], select[id]').forEach(f => { values[f.id] = f.value; });
    conn.send({ t: 'click', mv: view.mv, values, ...locate(el) });
  }, true);

  /* ---------- convidados ---------- */
  async function join() {
    const room = $('olCode').value.trim(), name = $('olName').value.trim();
    if (!/^\d{4}$/.test(room)) return msg('Digite os 4 números do código.');
    msg('Conectando...');
    try { await loadLib(); } catch (e) { return msg('Sem internet. Ligue os dados e tente de novo.'); }
    if (peer) peer.destroy();
    peer = new Peer();
    peer.on('error', () => msg('Sala não encontrada ou sem conexão.'));
    peer.on('open', () => {
      conn = peer.connect(PREFIX + room, { reliable: true });
      conn.on('open', () => { role = 'guest'; conn.send({ t: 'join', id: myId, name }); });
      conn.on('data', onGuestData);
      conn.on('close', () => { joinForm(); $('olCode').value = room; $('olName').value = name; msg('Conexão caiu. Toque em ENTRAR.'); });
    });
  }

  function onGuestData(d) {
    if (d.t === 'seat') { mySeat = d.seat; return; }
    if (d.t === 'no') return msg(d.why);
    if (d.t === 'lobby') return open(`<h2 class="ol-title">🎒 NA SALA</h2>${d.names.map(n => `<div class="ol-row">${esc(n)}<span>✔</span></div>`).join('')}<p>Espere o criador iniciar.</p>`);
    if (d.t !== 'state') return;
    view = d;
    if (d.lobby) { $('victoryScreen').classList.add('hidden'); return open('<p>O criador voltou ao lobby. Espere o início.</p>'); }
    hide();
    $('startGate') && $('startGate').classList.add('hidden');
    $('lobbyScreen').classList.add('hidden');
    $('gameScreen').classList.remove('hidden');
    const state = JSON.stringify(d.game);
    if (state !== shown.state) {
      shown.state = state;
      ({ players, turn, round, qcount, totalTiles } = d.game);
      $('modeBadge').textContent = `${totalTiles} CASAS`;
      renderAll();
    }
    if (d.modal === null) { closeModal(); shown.modal = null; }
    else if (d.modal !== shown.modal) { shown.modal = d.modal; originalModal(d.modal); }
    if (d.flip !== shown.flip) {
      shown.flip = d.flip;
      $('flipOverlay').innerHTML = d.flip;
      $('flipOverlay').classList.toggle('hidden', !d.flip);
      const inner = $('flipOverlay').querySelector('.flip-inner');
      if (inner) requestAnimationFrame(() => requestAnimationFrame(() => inner.classList.add('turn')));
    }
    if (d.toast && d.toast !== shown.toast) toast(d.toast);
    shown.toast = d.toast;
    if (d.winner === null) { $('victoryScreen').classList.add('hidden'); shown.won = false; }
    else if (!shown.won) { shown.won = true; showVictory(players[d.winner]); }
  }
})();
