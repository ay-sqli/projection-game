// Manette du jeu : un pouce glisse à gauche ou à droite pour courir, l'autre appuie sur Saut et Tir.
// Les appuis partent au serveur dès qu'ils changent ; le projecteur renvoie vies, pièces et score.
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const KEY = { LEFT: 1, RIGHT: 2, JUMP: 4, FIRE: 8 };
  // Couleurs des joueurs 1 à 4, les mêmes que leurs repères sur le mur.
  const COLORS = ['#ffd23f', '#ff5a5f', '#4da3ff', '#5ee07a'];

  let ws = null;
  let connected = false;
  let state = null;
  let codeVersion = null; // version du code à l'ouverture de la page
  let hud = null;
  let mask = 0;
  let sentMask = -1;
  const touches = new Map(); // pointeur → bouton (bit)
  let keyMask = 0; // clavier, pour essayer la manette sur un ordinateur

  const send = (m) => {
    if (ws && ws.readyState === 1) ws.send(JSON.stringify(m));
  };
  const vibrate = (pattern) => {
    // Le navigateur refuse de vibrer tant que l'écran n'a pas été touché une première fois.
    const active = !navigator.userActivation || navigator.userActivation.hasBeenActive;
    try {
      if (active && navigator.vibrate) navigator.vibrate(pattern);
    } catch (e) { /* pas de vibreur */ }
  };

  // ---------- connexion ----------

  function connect() {
    // Avec le PC : WebSocket vers son serveur. Sans PC : WebRTC vers la page du projecteur (net.js).
    ws = NET.socket('pad');
    ws.onopen = () => {
      connected = true;
      sentMask = -1;
      send({ t: 'hello', role: 'pad' });
      flush();
      render();
    };
    ws.onmessage = (e) => {
      let m;
      try {
        m = JSON.parse(e.data);
      } catch (err) {
        return;
      }
      if (m.t === 'state') {
        // Le code des pages a changé sur le PC : on recharge pour avoir la nouvelle version.
        if (!codeVersion) codeVersion = m.state.version;
        else if (m.state.version && m.state.version !== codeVersion) {
          location.reload();
          return;
        }
        state = m.state;
        render();
      } else if (m.t === 'hud') {
        hud = m.hud;
        for (const ev of m.events || []) {
          if (ev === 'hurt') vibrate(120);
          else if (ev === 'win') vibrate([60, 50, 60, 50, 120]);
          else if (ev === 'heart') vibrate([30, 40, 30]);
          else if (ev === 'lose') vibrate(350);
        }
        render();
      }
    };
    ws.onclose = () => {
      connected = false;
      render();
      setTimeout(connect, 1000);
    };
  }

  // ---------- affichage ----------

  const STATUS = {
    ready: '',
    play: '',
    win: 'Bravo ! Niveau suivant…',
    over: 'Partie terminée : appuie sur Saut pour rejouer.',
    pause: 'Pause : appuie sur ⏸ pour reprendre.',
    empty: 'Le monde est vide : pose des formes avec la télécommande, ou active « Sol en bas ».'
  };

  function render() {
    $('conn').classList.toggle('on', connected);
    $('conn').setAttribute('aria-label', connected ? 'Connecté' : 'Déconnecté');
    const inGame = !!state && state.app === 'game' && state.mode === 'game';
    $('banner').hidden = !connected || !state || inGame;

    const h = hud || { player: 0, lives: 0, coins: 0, score: 0, level: 1, status: '' };
    const me = h.player || 0;
    $('player').hidden = !me;
    $('player').textContent = 'Joueur ' + me;
    document.documentElement.style.setProperty('--me', me ? COLORS[me - 1] : '');
    const hearts = $('hearts');
    hearts.textContent = '';
    const slots = !me ? 0 : h.out ? 0 : Math.max(3, h.lives);
    for (let i = 0; i < slots; i++) {
      const s = document.createElement('span');
      s.textContent = '♥';
      if (i >= h.lives) s.className = 'off';
      hearts.appendChild(s);
    }
    hearts.setAttribute('aria-label', h.lives + (h.lives > 1 ? ' vies' : ' vie'));
    $('coins').textContent = h.coins;
    $('score').textContent = 'Score ' + h.score;
    $('level').textContent = 'Niveau ' + h.level;
    $('pause').textContent = h.status === 'pause' ? '▶' : '⏸';
    $('pause').setAttribute('aria-label', h.status === 'pause' ? 'Reprendre' : 'Pause');

    let msg = '';
    if (!connected) msg = NET.problem('pad') || 'Connexion au projecteur…';
    else if (inGame && h.full) msg = 'La partie est complète : 4 joueurs jouent déjà.';
    else if (inGame && !me && h.status !== 'empty') msg = 'Appuie sur Saut pour rejoindre la partie.';
    else if (inGame && h.out && h.status !== 'over') msg = 'KO : tu reviens au niveau suivant.';
    else if (inGame) msg = STATUS[h.status] || '';
    $('status').textContent = msg;
    $('status').classList.toggle('alert', h.status === 'over' || h.status === 'empty' || (inGame && !me));
    $('invite').hidden = !connected || (h.count || 0) >= 4;
  }

  // ---------- appuis ----------

  function update() {
    let m = keyMask;
    for (const bit of touches.values()) m |= bit;
    mask = m;
    document.querySelectorAll('#move .half').forEach((el) => el.classList.toggle('on', !!(mask & Number(el.dataset.k))));
    document.querySelectorAll('.act').forEach((el) => el.classList.toggle('on', !!(mask & Number(el.dataset.k))));
    flush();
  }

  function flush() {
    if (mask === sentMask) return;
    send({ t: 'input', k: mask });
    if (connected) sentMask = mask;
  }

  // Zone de déplacement : la moitié gauche court à gauche, la droite à droite ;
  // on peut glisser d'une moitié à l'autre sans lever le pouce.
  const move = $('move');
  function moveBit(e) {
    const r = move.getBoundingClientRect();
    return e.clientX < r.left + r.width / 2 ? KEY.LEFT : KEY.RIGHT;
  }
  move.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    try {
      move.setPointerCapture(e.pointerId);
    } catch (err) { /* sans capture, le glissé reste dans la zone */ }
    touches.set(e.pointerId, moveBit(e));
    update();
  });
  move.addEventListener('pointermove', (e) => {
    if (!touches.has(e.pointerId)) return;
    const bit = moveBit(e);
    if (bit !== touches.get(e.pointerId)) {
      touches.set(e.pointerId, bit);
      update();
    }
  });

  document.querySelectorAll('.act').forEach((b) => {
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try {
        b.setPointerCapture(e.pointerId);
      } catch (err) { /* capture indisponible */ }
      const bit = Number(b.dataset.k);
      touches.set(e.pointerId, bit);
      if (bit === KEY.JUMP) vibrate(12);
      update();
    });
  });

  const release = (e) => {
    if (touches.delete(e.pointerId)) update();
  };
  ['pointerup', 'pointercancel'].forEach((name) => document.addEventListener(name, release, true));
  window.addEventListener('blur', () => {
    touches.clear();
    keyMask = 0;
    update();
  });
  document.addEventListener('contextmenu', (e) => e.preventDefault());

  const KEYS = { ArrowLeft: KEY.LEFT, ArrowRight: KEY.RIGHT, ArrowUp: KEY.JUMP, ' ': KEY.JUMP, x: KEY.FIRE, X: KEY.FIRE };
  document.addEventListener('keydown', (e) => {
    if (!KEYS[e.key]) return;
    e.preventDefault();
    keyMask |= KEYS[e.key];
    update();
  });
  document.addEventListener('keyup', (e) => {
    if (!KEYS[e.key]) return;
    keyMask &= ~KEYS[e.key];
    update();
  });

  // Si un message s'est perdu (projecteur rechargé), on renvoie l'état des boutons tenus.
  setInterval(() => {
    if (mask) {
      sentMask = -1;
      flush();
    }
  }, 500);

  // ---------- boutons du haut ----------

  $('pause').onclick = () => send({ t: 'gameCmd', cmd: 'pause' });

  let confirmTimer = null;
  $('restart').onclick = () => {
    const b = $('restart');
    if (b.classList.contains('confirm')) {
      clearTimeout(confirmTimer);
      b.classList.remove('confirm');
      b.textContent = '↻';
      send({ t: 'gameCmd', cmd: 'restart' });
      return;
    }
    // Deuxième appui pour confirmer : on ne perd pas sa partie par erreur.
    b.classList.add('confirm');
    b.textContent = 'Recommencer ?';
    confirmTimer = setTimeout(() => {
      b.classList.remove('confirm');
      b.textContent = '↻';
    }, 2500);
  };

  $('fs').onclick = () => {
    const el = document.documentElement;
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!req) return;
    try {
      const p = req.call(el);
      const lock = () => {
        try {
          if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {});
        } catch (err) { /* orientation non verrouillable */ }
      };
      if (p && p.then) p.then(lock, () => {});
      else lock();
    } catch (err) { /* plein écran refusé */ }
  };

  $('startGame').onclick = () => send({ t: 'app', app: 'game', mode: 'game' });

  // Inviter un ami : il scanne le code affiché sur ce téléphone et ouvre la même manette.
  $('invite').onclick = () => {
    try {
      $('inviteQr').src = NET.qrDataUrl(location.href);
    } catch (err) { /* QR code indisponible */ }
    $('inviteBox').hidden = false;
  };
  $('inviteClose').onclick = () => {
    $('inviteBox').hidden = true;
  };

  NET.onStatus(render);
  connect();
  render();
})();
