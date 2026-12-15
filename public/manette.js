// Manette du jeu : un pouce glisse à gauche ou à droite pour courir, l'autre appuie sur Saut et Tir.
// Les appuis partent au serveur dès qu'ils changent ; le projecteur renvoie vies, pièces et score.
// Deux autres dispositions : le maître du jeu (la carte du niveau, on y pose des pièges du doigt) et
// le viseur des petits jeux (un pavé tactile, ou le gyroscope du téléphone, déplace un pointeur).
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const KEY = { LEFT: 1, RIGHT: 2, JUMP: 4, FIRE: 8, UP: 16, DOWN: 32 };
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
  let gmOn = false; // ce téléphone est le maître du jeu
  let gmTool = 'loup';
  let gmTerrain = null; // formes du niveau, gardées entre deux envois
  let layout = 'play';
  const aim = { x: 0.5, y: 0.5, sentX: -1, sentY: -1, at: 0 };

  const send = (m) => {
    if (ws && ws.readyState === 1) ws.send(JSON.stringify(m));
  };
  let wonBefore = false;
  let mySrc = '';
  let introBefore = false;

  // Réglages propres à ce téléphone, gardés dans son navigateur.
  const lsGet = (k) => {
    try { return localStorage.getItem(k); } catch (e) { return null; }
  };
  const lsSet = (k, v) => {
    try { localStorage.setItem(k, v); } catch (e) { /* stockage interdit */ }
  };

  // Vibration : coupée, douce, normale ou forte. Un téléphone ne sait pas vibrer plus ou moins fort :
  // on raccourcit ou on allonge chaque secousse.
  const VIBE_KEY = 'pg-vibration';
  const VIBES = [['off', 'Non'], ['doux', 'Douce'], ['normal', 'Normale'], ['fort', 'Forte']];
  const VIBE_SCALE = { off: 0, doux: 0.45, normal: 1, fort: 1.8 };
  let vibe = VIBE_SCALE[lsGet(VIBE_KEY)] !== undefined ? lsGet(VIBE_KEY) : 'normal';

  const vibrate = (pattern) => {
    const k = VIBE_SCALE[vibe];
    if (!k) return;
    // Le navigateur refuse de vibrer tant que l'écran n'a pas été touché une première fois.
    const active = !navigator.userActivation || navigator.userActivation.hasBeenActive;
    // Les secousses sont aux places paires du motif, les pauses aux places impaires.
    const scaled = Array.isArray(pattern) ? pattern.map((v, i) => (i % 2 ? v : Math.max(5, Math.round(v * k)))) : Math.max(5, Math.round(pattern * k));
    try {
      if (active && navigator.vibrate) navigator.vibrate(scaled);
    } catch (e) { /* pas de vibreur */ }
  };

  // Une valeur gardée dans le téléphone, si elle fait partie des choix permis ; sinon celle d'origine.
  function pick(map, v, def) {
    return typeof v === 'string' && Object.prototype.hasOwnProperty.call(map, v) ? v : def;
  }

  // Profil du joueur : son pseudo (12 lettres au plus ; vide = « Joueur N ») et sa couleur (une de
  // REGLAGES.PLAYER_COLORS ; vide = automatique). Gardés dans ce téléphone, envoyés au projecteur.
  var NAME_KEY = 'pg-pseudo';
  var COLOR_KEY = 'pg-couleur';
  var PALETTE = window.REGLAGES && Array.isArray(REGLAGES.PLAYER_COLORS) ? REGLAGES.PLAYER_COLORS : [];
  function cleanName(v) {
    return String(v || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 12).replace(/[\ud800-\udbff]$/, '').trim();
  }
  function paletteColor(v) {
    if (typeof v !== 'string') return '';
    for (var i = 0; i < PALETTE.length; i++) if (PALETTE[i][0].toLowerCase() === v.toLowerCase()) return PALETTE[i][0];
    return '';
  }
  var pseudo = cleanName(lsGet(NAME_KEY));
  var couleur = paletteColor(lsGet(COLOR_KEY));
  var sentInfo = ''; // pseudo et couleur déjà connus du projecteur

  // Commandes : Tir et Saut échangés, pupitre en miroir (stick à droite), sensibilité du viseur et zone
  // morte du stick. Les valeurs d'origine gardent la manette telle qu'elle était.
  var SWAP_KEY = 'pg-inverser';
  var MIRROR_KEY = 'pg-stick-droite';
  var SENS_KEY = 'pg-viseur';
  var DEAD_KEY = 'pg-zone-morte';
  var SENS = { basse: 0.6, normale: 1, haute: 1.6 }; // multiplie les mouvements du viseur
  var DEAD = { petite: 0.05, normale: 0.1, grande: 0.18 }; // rayon du milieu sans direction, en part de la zone
  var swapAB = lsGet(SWAP_KEY) === '1';
  var mirror = lsGet(MIRROR_KEY) === '1';
  var sens = pick(SENS, lsGet(SENS_KEY), 'normale');
  var dead = pick(DEAD, lsGet(DEAD_KEY), 'normale');

  // Sur le banc : la manette est branchée mais ne joue pas (le projecteur l'a retirée des joueurs, ou
  // les nouvelles manettes sont bloquées pendant la partie). Aucun appui ne part tant qu'on y est.
  var bench = false;
  var joinAt = 0; // moment où l'on a demandé à rejoindre la partie

  // Identifiant de cette manette, gardé le temps de l'onglet : après une coupure (veille, Wi-Fi, page
  // rechargée), elle le redonne au projecteur et retrouve son joueur, sa couleur et sa place.
  const padId = (() => {
    const KEY = 'pg-pad-id';
    let id = null;
    try { id = sessionStorage.getItem(KEY); } catch (e) { /* pas de stockage */ }
    if (!/^\d{6,12}$/.test(id || '')) {
      const r = new Uint32Array(1);
      crypto.getRandomValues(r);
      id = String(100000000 + (r[0] % 900000000));
      try { sessionStorage.setItem(KEY, id); } catch (e) { /* identifiant gardé le temps de la page */ }
    }
    return id;
  })();

  // ---------- connexion ----------

  function connect() {
    // Avec le PC : WebSocket vers son serveur. Sans PC : WebRTC vers la page du projecteur (net.js).
    ws = NET.socket('pad');
    ws.onopen = () => {
      connected = true;
      sentMask = -1;
      // Le pseudo et la couleur partent avec le bonjour : le projecteur les a dès l'arrivée.
      send({ t: 'hello', role: 'pad', id: padId, name: pseudo, color: couleur });
      sentInfo = pseudo + '|' + couleur;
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
      } else if (m.t === 'you') {
        mySrc = m.src;
        setBench(m.bench === true);
        render();
      } else if (m.t === 'hud') {
        hud = m.hud;
        for (const ev of m.events || []) {
          if (ev === 'hurt') vibrate(120);
          else if (ev === 'win') vibrate([60, 50, 60, 50, 120]);
          else if (ev === 'heart') vibrate([30, 40, 30]);
          else if (ev === 'lose') vibrate(350);
          else if (ev === 'turn') vibrate([40, 60, 40]);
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
    // « Réduire les flashs » (réglages de la télécommande) : l'écran du téléphone ne clignote plus.
    document.body.classList.toggle('calm', !!(state && state.settings && state.settings.calm));
    $('conn').classList.toggle('on', connected);
    $('conn').setAttribute('aria-label', connected ? 'Connecté' : 'Déconnecté');
    const inGame = !!state && state.app === 'game' && state.mode === 'game';
    const inArcade = !!state && state.mode === 'arcade' && state.app === 'arcade';
    const arcade = inArcade && window.MODES ? MODES.ARCADE[(state.arcade && state.arcade.game) || 'lampe'] : null;
    // Sur le banc : un écran « Tu regardes la partie » par-dessus tout (pas pour le maître du jeu,
    // qui n'est pas un joueur mais garde sa carte).
    var benchNow = connected && bench && !gmOn;
    $('benchBox').hidden = !benchNow;
    if (benchNow) renderBench();
    // À l'accueil, la manette sert à choisir dans le menu : pas de bandeau par-dessus.
    $('banner').hidden = !connected || !state || inGame || inArcade || (state.app || 'home') === 'home' || benchNow;
    if (gmOn && !inGame) setGm(false);

    const h = hud || { player: 0, lives: 0, coins: 0, score: 0, level: 1, status: '' };
    if (h.gmTaken && gmOn) setGm(false);
    // Le gagnant d'un petit jeu sent la victoire dans sa main.
    const wonNow = inArcade && h.status === 'over' && !!h.won;
    if (wonNow && !wonBefore) vibrate([80, 60, 80, 60, 220]);
    wonBefore = wonNow;
    // Disposition : maître du jeu, viseur des petits jeux, ou manette du jeu de plateforme.
    // Certains petits jeux donnent à un joueur une autre manette que celle du jeu (h.pad).
    const padKind = arcade ? h.pad || arcade.pad : '';
    const next = gmOn ? 'gm' : padKind === 'aim' ? 'aim' : padKind === 'cards' ? 'cards' : 'play';
    if (next !== layout) {
      layout = next;
      touches.clear();
      update();
    }
    document.querySelector('main').hidden = layout !== 'play';
    $('gmPanel').hidden = layout !== 'gm';
    $('aimPanel').hidden = layout !== 'aim';
    $('cardPanel').hidden = layout !== 'cards';
    if (layout === 'cards') renderCards(h);
    $('gmBtn').hidden = !connected || !inGame || (!!h.gmTaken && !gmOn);
    $('gmBtn').classList.toggle('on', gmOn);
    $('gmBtn').textContent = gmOn ? '🎮 Jouer' : '🎭 Maître';
    if (arcade) {
      const la = h.a || arcade.a;
      const lb = h.b || arcade.b;
      $('fire').textContent = la;
      $('jump').textContent = lb;
      $('aimA').textContent = la;
      $('aimB').textContent = lb;
    } else {
      $('fire').textContent = 'Tir';
      $('jump').textContent = 'Saut';
    }
    if (layout === 'gm') drawGm(h.gm);
    if (layout === 'aim') placeDot();
    // Mon numéro : celui du jeu en cours, sinon ma place dans la liste des manettes branchées.
    const order = state && Array.isArray(state.padList) ? state.padList.indexOf(mySrc) : -1;
    const me = inGame || inArcade ? h.player || 0 : 0;
    // Sur le banc, on n'est pas un joueur : pas de numéro, pas de clignotement.
    const badge = benchNow ? 0 : me || (order >= 0 && order < 4 ? order + 1 : 0);
    // Même repère et même couleur que sur le mur : le pseudo (sinon « Joueur N »), la couleur choisie
    // (sinon celle du numéro), et 🛟 quand l'hôte donne un coup de pouce à ce joueur.
    var info = myInfo();
    var meName = info.name || 'Joueur ' + badge;
    $('player').hidden = !badge;
    $('player').textContent = meName + (info.help > 0 ? ' 🛟' : '');
    $('player').setAttribute('aria-label', 'Tu es le joueur ' + badge + (info.name ? ', ' + info.name : '') + (info.help > 0 ? ', avec un coup de pouce' : ''));
    // Dans les petits jeux, la couleur vraiment donnée par le projecteur (doublon, mode daltonien).
    document.documentElement.style.setProperty('--me', badge ? (inArcade && h.color) || info.color || COLORS[badge - 1] : '');
    document.body.classList.toggle('hasMe', !!badge);
    // Explication avant un petit jeu : la manette clignote de sa couleur, avec son nom en grand.
    const introNow = (inArcade || inGame) && h.status === 'intro' && !!badge;
    document.body.classList.toggle('introFlash', introNow);
    $('flashName').textContent = meName;
    if (introNow && !introBefore) vibrate([60, 80, 60]);
    introBefore = introNow;
    const hearts = $('hearts');
    hearts.textContent = '';
    // Contre les amis et dans les petits jeux, pas de cœurs : des étoiles ou des points.
    const versus = inArcade || (h.mode && h.mode !== 'aventure');
    // Un petit jeu à vies (la mémoire lumineuse) montre aussi ses cœurs.
    const slots = !me ? 0 : inArcade ? (h.lives > 0 ? Math.max(3, h.lives) : 0) : versus || h.out ? 0 : Math.max(3, h.lives);
    for (let i = 0; i < slots; i++) {
      const s = document.createElement('span');
      s.textContent = '♥';
      if (i >= h.lives) s.className = 'off';
      hearts.appendChild(s);
    }
    hearts.setAttribute('aria-label', h.lives + (h.lives > 1 ? ' vies' : ' vie'));
    if (versus && me) {
      const s = document.createElement('span');
      s.textContent = (inArcade ? '' : '★ ') + (h.pts || 0) + (inArcade ? ' pts' : '') + (h.tag ? ' · LOUP' : '');
      s.className = 'pts';
      hearts.appendChild(s);
    }
    $('coins').hidden = versus;
    $('coins').textContent = h.coins;
    // Petits jeux : le nom du jeu (sa consigne est plus bas) ; contre les amis : qui mène.
    // Score sur six chiffres, comme sur une borne d'arcade.
    $('score').textContent = inArcade ? (arcade ? arcade.icon + ' ' + arcade.label : '') : versus ? h.msg || '' : 'Score ' + String(h.score || 0).padStart(6, '0');
    $('level').textContent = inArcade ? '' : (versus ? 'Manche ' : 'Niveau ') + h.level;
    $('pause').textContent = h.status === 'pause' ? '▶' : '⏸';
    $('pause').setAttribute('aria-label', h.status === 'pause' ? 'Reprendre' : 'Pause');

    const atHome = !!state && (state.app || 'home') === 'home';
    // Le bouton Menu quitte la partie ; à l'accueil, il n'a rien à quitter.
    $('menu').hidden = !connected || atHome;
    $('pause').hidden = atHome;
    $('restart').hidden = atHome;

    let msg = '';
    if (!connected) msg = NET.problem('pad') || 'Connexion au projecteur…';
    else if (atHome) msg = 'Menu : le stick pour choisir, Tir pour lancer.';
    else if (layout === 'gm') msg = 'Maître du jeu : choisis un piège, puis touche la carte pour le poser.';
    else if ((inArcade || inGame) && h.status === 'intro' && badge) msg = 'Tu es ' + (info.name ? info.name + ' (joueur ' + badge + ')' : 'le joueur ' + badge) + ' ! ' + (h.msg || (arcade ? arcade.hint : '')) + (layout === 'cards' ? '' : ' Appuie sur Tir pour passer.');
    else if (inArcade && arcade && h.status === 'over' && h.won) msg = '🏆 Tu as gagné ! Bravo ! ' + (layout === 'cards' ? 'Touche « Rejouer ».' : 'Appuie sur Tir pour rejouer.');
    else if (inGame && h.status === 'over' && h.won) msg = h.msg || '🏆 Partie gagnée ! Bravo !';
    else if (inArcade && arcade && h.status === 'pause') msg = STATUS.pause;
    else if (inArcade && arcade) msg = h.msg || arcade.label + ' : ' + arcade.hint;
    else if (inGame && h.full) msg = 'La partie est complète : 4 joueurs jouent déjà.';
    else if (inGame && !me && h.status !== 'empty') msg = 'Appuie sur Saut pour rejoindre la partie.';
    else if (inGame && h.out && h.status !== 'over') msg = 'KO : tu reviens au niveau suivant.';
    else if (inGame) msg = STATUS[h.status] || '';
    $('status').textContent = msg;
    $('status').classList.toggle('alert', h.status === 'over' || h.status === 'empty' || (inGame && !me));
    $('invite').hidden = !connected || (h.count || 0) >= 4;
  }

  // Mon pseudo, ma couleur et mon aide tels que le projecteur les connaît (state.padInfo) ; avant qu'il
  // les ait (ou avec un serveur plus ancien), ceux choisis sur ce téléphone.
  function myInfo() {
    var all = state && state.padInfo && typeof state.padInfo === 'object' ? state.padInfo : null;
    var e = all && mySrc && all[mySrc] && typeof all[mySrc] === 'object' ? all[mySrc] : null;
    if (!e) return { name: pseudo, color: couleur, help: 0 };
    return {
      name: typeof e.name === 'string' ? cleanName(e.name) : '',
      color: typeof e.color === 'string' && /^#[0-9a-f]{6}$/i.test(e.color) ? e.color : '',
      help: typeof e.help === 'number' && e.help > 0 ? e.help : 0
    };
  }

  // Écran du banc : « Rejoindre la partie », ou l'explication quand les nouvelles manettes sont bloquées.
  function renderBench() {
    var locked = !!(state && state.lockJoin);
    var waiting = !!joinAt && Date.now() - joinAt < 2500;
    $('benchJoin').hidden = locked;
    $('benchJoin').disabled = waiting;
    $('benchJoin').textContent = waiting ? 'Un instant…' : 'Rejoindre la partie';
    $('benchLock').hidden = !locked;
  }

  // Le projecteur dit si cette manette est sur le banc ({ t: 'you', bench }). En y allant comme en en
  // sortant, on lâche tout : rien ne reste appuyé, et l'état des boutons repart au retour.
  function setBench(on) {
    if (on === bench) return;
    bench = on;
    joinAt = 0;
    touches.clear();
    keyMask = 0;
    sentMask = -1;
    update();
    if (!on) vibrate([40, 50, 40]); // de retour dans la partie
  }

  // ---------- jeux de table : la main et les choix ----------

  const CARD_SYMBOL = { S: '⊘', R: '⇄', D: '+2', J: '★', Q: '+4' };
  const CARD_NAME = { r: 'rouge', y: 'jaune', g: 'verte', b: 'bleue', w: 'joker' };
  // Petits chevaux : le nombre de pas choisi (coché ✓) en jaune, les autres nombres de pas en orange, les pions en bleu.
  const OPT_CLASS = [[/✓/, 'c-yellow'], [/ pas$/, 'c-orange'],
    [/rouge/i, 'c-red'], [/jaune/i, 'c-yellow'], [/vert/i, 'c-green'], [/bleu/i, 'c-blue'], [/dé|lancer/i, 'c-green'],
    [/dernière/i, 'c-orange'], [/pioch|passe/i, 'c-blue']];
  const CARD_HEX = { r: '#ff5a5f', y: '#ffd23f', g: '#3ccf6b', b: '#4da3ff' };
  let handKey = '';
  let optsKey = '';

  // Mode daltonien (réglage de l'hôte) : chaque couleur de carte a aussi son signe, comme sur le mur.
  var CARD_SUIT = { r: '♥', y: '♦', g: '♣', b: '♠' };
  function safeCards() {
    return !!(state && state.settings && state.settings.colors === 'daltonien');
  }

  // La même carte que sur la table du projecteur (drawCard dans arcade/cartes.js) : bord blanc, fond
  // de couleur (quatre quarts pour un joker), un rond au milieu avec le signe, le signe en petit dans
  // le coin, trois bandes en bas. Dessinée en SVG (100 × 150), elle reste nette à toutes les tailles.
  function cardSvg(color, v, i) {
    const ink = '#1a1030';
    const sym = CARD_SYMBOL[v] || v;
    const wild = color === 'w';
    const label = (x, y, size, fill) =>
      `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" stroke="#020203" stroke-width="${(size * 0.24).toFixed(1)}"` +
      ` stroke-linejoin="round" paint-order="stroke" text-anchor="middle" dominant-baseline="central">${sym}</text>`;
    let face = `<rect x="7" y="7" width="86" height="136" rx="8" fill="${CARD_HEX[color] || ink}"/>`;
    if (wild) {
      face = `<clipPath id="cc${i}"><rect x="7" y="7" width="86" height="136" rx="8"/></clipPath><g clip-path="url(#cc${i})">` +
        `<rect x="7" y="7" width="43" height="68" fill="${CARD_HEX.r}"/><rect x="50" y="7" width="43" height="68" fill="${CARD_HEX.y}"/>` +
        `<rect x="7" y="75" width="43" height="68" fill="${CARD_HEX.g}"/><rect x="50" y="75" width="43" height="68" fill="${CARD_HEX.b}"/></g>`;
    }
    const suit = (c) => {
      if (!safeCards() || !CARD_SUIT[c]) return '';
      const one = (x, y) => `<text x="${x}" y="${y}" font-size="19" fill="#ffffff" stroke="#020203" stroke-width="4.5"` +
        ` stroke-linejoin="round" paint-order="stroke" text-anchor="middle" dominant-baseline="central">${CARD_SUIT[c]}</text>`;
      return one(80, 21) + one(80, 129);
    };
    let stripes = '';
    for (let k = 0; k < 3; k++) stripes += `<rect x="7" y="${120 + k * 7.5}" width="86" height="3.3" fill="rgba(26,16,48,0.35)"/>`;
    return `<svg viewBox="0 0 100 150" aria-hidden="true">` +
      `<rect x="1.5" y="1.5" width="97" height="147" rx="12" fill="#ffffff" stroke="${ink}" stroke-width="3"/>` +
      face + stripes +
      `<circle cx="50" cy="69" r="33" fill="${wild ? ink : '#ffffff'}" stroke="${ink}" stroke-width="4"/>` +
      label(50, 70.5, sym.length > 1 ? 34 : 44, wild ? '#ffffff' : CARD_HEX[color]) +
      label(20, 21, 17, '#ffffff') +
      suit(color) +
      `</svg>`;
  }

  function renderCards(h) {
    const say = h.say || '';
    $('cardSay').textContent = say;
    $('cardSay').classList.toggle('mine', /^à toi/i.test(say));
    const hand = h.hand || [];
    const opts = h.opts || [];
    const sel = typeof h.sel === 'number' ? h.sel : -1;
    const hk = hand.join(',') + '|' + sel + '|' + safeCards();
    if (hk !== handKey) {
      handKey = hk;
      const box = $('hand');
      box.textContent = '';
      box.style.setProperty('--n', String(Math.max(1, hand.length)));
      hand.forEach((code, i) => {
        const ok = code.endsWith('*');
        const color = code[0];
        const v = code[1];
        const b = document.createElement('button');
        b.className = 'card ' + color + (ok ? ' ok' : hand.some((c) => c.endsWith('*')) ? ' no' : '') + (i === sel ? ' sel' : '');
        b.innerHTML = cardSvg(color, v, i);
        b.setAttribute('aria-label', 'Carte ' + CARD_NAME[color] + ' ' + (CARD_SYMBOL[v] || v) + (ok ? ', jouable' : ''));
        b.onclick = () => {
          send({ t: 'choice', i });
          vibrate(20);
        };
        box.appendChild(b);
      });
    }
    const ok = opts.join('|') + '|' + sel;
    if (ok !== optsKey) {
      optsKey = ok;
      const box = $('opts');
      box.textContent = '';
      opts.forEach((label, k) => {
        const b = document.createElement('button');
        const cls = OPT_CLASS.find((x) => x[0].test(label));
        b.className = (cls ? cls[1] : 'c-blue') + (sel === 100 + k ? ' sel' : '');
        b.textContent = label;
        b.onclick = () => {
          send({ t: 'choice', i: 100 + k });
          vibrate(20);
        };
        box.appendChild(b);
      });
    }
  }

  // ---------- appuis ----------

  function update() {
    let m = layout === 'gm' ? 0 : keyMask;
    for (const bit of touches.values()) m |= bit;
    mask = m;
    document.querySelectorAll('#move .dir').forEach((el) => el.classList.toggle('on', !!(mask & Number(el.dataset.k))));
    // Le levier du joystick penche du côté appuyé, diagonales comprises.
    $('move').classList.toggle('l', !!(mask & KEY.LEFT) && !(mask & KEY.RIGHT));
    $('move').classList.toggle('r', !!(mask & KEY.RIGHT) && !(mask & KEY.LEFT));
    $('move').classList.toggle('u', !!(mask & KEY.UP) && !(mask & KEY.DOWN));
    $('move').classList.toggle('d', !!(mask & KEY.DOWN) && !(mask & KEY.UP));
    document.querySelectorAll('.act').forEach((el) => el.classList.toggle('on', !!(mask & Number(el.dataset.k))));
    flush();
  }

  function flush() {
    if (mask === sentMask) return;
    if (bench) return; // sur le banc : aucun appui ne part au jeu
    send({ t: 'input', k: mask });
    if (connected) sentMask = mask;
  }

  // Zone du joystick : la direction se lit depuis son milieu, dans tous les sens (◀ ▶ ▲ ▼ et les
  // diagonales) ; on peut glisser d'un sens à l'autre sans lever le pouce. Au tout milieu, rien.
  // Les côtés sont un peu plus larges que les diagonales : on court sans sauter par mégarde.
  const move = $('move');
  function moveBit(e) {
    const r = move.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2);
    const dy = e.clientY - (r.top + r.height / 2);
    const ax = Math.abs(dx);
    const ay = Math.abs(dy);
    // Zone morte (réglage « Zone morte du stick ») : un dixième de la zone d'origine.
    if (Math.hypot(dx, dy) < Math.min(r.width, r.height) * DEAD[dead]) return 0;
    let bits = 0;
    if (ay < ax * 1.8) bits |= dx < 0 ? KEY.LEFT : KEY.RIGHT; // à moins de 61° de l'horizontale
    if (ay > ax * 0.6) bits |= dy < 0 ? KEY.UP : KEY.DOWN; // à plus de 31° de l'horizontale
    return bits;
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
  // On écrit son pseudo : l'espace, la lettre x et les flèches vont dans le champ, pas dans le jeu.
  function typing(e) {
    var t = e.target;
    return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA');
  }
  document.addEventListener('contextmenu', (e) => {
    if (!typing(e)) e.preventDefault();
  });

  const KEYS = { ArrowLeft: KEY.LEFT, ArrowRight: KEY.RIGHT, ArrowUp: KEY.UP, ArrowDown: KEY.DOWN, ' ': KEY.JUMP, x: KEY.FIRE, X: KEY.FIRE };
  const AIM_KEYS = { ArrowLeft: [-0.04, 0], ArrowRight: [0.04, 0], ArrowUp: [0, -0.05], ArrowDown: [0, 0.05] };
  document.addEventListener('keydown', (e) => {
    if (typing(e)) return;
    if (layout === 'aim' && AIM_KEYS[e.key]) {
      // Viseur au clavier, pour essayer sur un ordinateur.
      e.preventDefault();
      moveAim(AIM_KEYS[e.key][0], AIM_KEYS[e.key][1]);
      return;
    }
    if (!KEYS[e.key]) return;
    e.preventDefault();
    keyMask |= KEYS[e.key];
    update();
  });
  document.addEventListener('keyup', (e) => {
    if (!KEYS[e.key]) return; // même en écrivant : lâcher une touche ne fait jamais de mal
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

  // Signe de vie : sans nouvelles pendant quelques secondes, le projecteur retire ce joueur
  // (téléphone en veille, page fermée). Au retour sur la page, on se signale tout de suite.
  setInterval(() => {
    if (connected) send({ t: 'ping' });
  }, 2000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && connected) send({ t: 'ping' });
  });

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

  // Quitter la partie et revenir au menu de l'accueil (deuxième appui pour confirmer).
  let menuTimer = null;
  $('menu').onclick = () => {
    const b = $('menu');
    if (b.classList.contains('confirm')) {
      clearTimeout(menuTimer);
      b.classList.remove('confirm');
      b.textContent = '☰ Menu';
      send({ t: 'app', app: 'home' });
      return;
    }
    b.classList.add('confirm');
    b.textContent = 'Quitter ?';
    menuTimer = setTimeout(() => {
      b.classList.remove('confirm');
      b.textContent = '☰ Menu';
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

  // Réglages de la manette : la vibration de ce téléphone.
  function renderVibes() {
    document.querySelectorAll('#vibeSeg button').forEach((b) => {
      b.classList.toggle('on', b.dataset.vibe === vibe);
      b.setAttribute('aria-pressed', b.dataset.vibe === vibe ? 'true' : 'false');
    });
  }
  for (const [key, label] of VIBES) {
    const b = document.createElement('button');
    b.dataset.vibe = key;
    b.textContent = label;
    b.onclick = () => {
      vibe = key;
      lsSet(VIBE_KEY, key);
      renderVibes();
      vibrate([60, 50, 60]); // pour sentir la force choisie
    };
    $('vibeSeg').appendChild(b);
  }

  // Pseudo et couleur changés : le projecteur l'apprend tout de suite (s'il n'est pas joignable, le
  // prochain bonjour les porte).
  function sendInfo() {
    var key = pseudo + '|' + couleur;
    if (!connected || key === sentInfo) return;
    sentInfo = key;
    send({ t: 'padInfo', name: pseudo, color: couleur });
  }

  // Pseudo : pris un instant après la dernière lettre, ou tout de suite avec Entrée ou en fermant.
  var nameIn = $('nameIn');
  var nameTimer = null;
  function takeName() {
    clearTimeout(nameTimer);
    var v = cleanName(nameIn.value);
    if (v === pseudo) return;
    pseudo = v;
    lsSet(NAME_KEY, v);
    sendInfo();
    render();
  }
  nameIn.value = pseudo;
  nameIn.addEventListener('input', function () {
    clearTimeout(nameTimer);
    nameTimer = setTimeout(takeName, 600);
  });
  nameIn.addEventListener('change', takeName);
  nameIn.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    takeName();
    nameIn.blur(); // range le clavier du téléphone
  });

  // Couleur : « Auto » (celle du numéro de joueur) ou une des huit couleurs des joueurs.
  var colorButtons = [];
  function renderColors() {
    colorButtons.forEach(function (x) {
      var on = x.hex === couleur;
      x.b.classList.toggle('on', on);
      x.b.setAttribute('aria-pressed', on ? 'true' : 'false');
      x.b.textContent = x.hex ? (on ? '✓' : '') : on ? '✓ Auto' : 'Auto';
    });
  }
  function addColor(hex, name) {
    var b = document.createElement('button');
    if (hex) b.style.background = hex;
    else b.className = 'auto';
    b.setAttribute('aria-label', hex ? name : 'Couleur automatique');
    b.title = name;
    b.onclick = function () {
      couleur = hex;
      lsSet(COLOR_KEY, hex);
      renderColors();
      sendInfo();
      render();
      vibrate(15);
    };
    $('colorGrid').appendChild(b);
    colorButtons.push({ hex: hex, b: b });
  }
  addColor('', 'Auto');
  PALETTE.forEach(function (c) { addColor(c[0], c[1]); });

  // Gaucher : Tir et Saut échangés, stick à droite. Seule la place des boutons change, pas leur rôle.
  function applyHands() {
    document.body.classList.toggle('padSwap', swapAB);
    document.body.classList.toggle('padMirror', mirror);
    [['swapBtn', swapAB], ['mirrorBtn', mirror]].forEach(function (x) {
      $(x[0]).classList.toggle('on', x[1]);
      $(x[0]).setAttribute('aria-pressed', x[1] ? 'true' : 'false');
    });
  }
  $('swapBtn').onclick = function () {
    swapAB = !swapAB;
    lsSet(SWAP_KEY, swapAB ? '1' : '0');
    applyHands();
  };
  $('mirrorBtn').onclick = function () {
    mirror = !mirror;
    lsSet(MIRROR_KEY, mirror ? '1' : '0');
    applyHands();
  };
  applyHands();

  // Barre de choix : un bouton par valeur, celui choisi en jaune.
  function makeSeg(boxId, opts, get, set) {
    var buttons = [];
    function paint() {
      buttons.forEach(function (x) {
        var on = x.v === get();
        x.b.classList.toggle('on', on);
        x.b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }
    opts.forEach(function (o) {
      var b = document.createElement('button');
      b.textContent = o[1];
      b.onclick = function () {
        set(o[0]);
        paint();
      };
      $(boxId).appendChild(b);
      buttons.push({ v: o[0], b: b });
    });
    paint();
  }
  makeSeg('sensSeg', [['basse', 'Basse'], ['normale', 'Normale'], ['haute', 'Haute']],
    function () { return sens; },
    function (v) { sens = v; lsSet(SENS_KEY, v); });
  makeSeg('deadSeg', [['petite', 'Petite'], ['normale', 'Normale'], ['grande', 'Grande']],
    function () { return dead; },
    function (v) { dead = v; lsSet(DEAD_KEY, v); });

  function openSettings() {
    renderVibes();
    renderColors();
    if (document.activeElement !== nameIn) nameIn.value = pseudo;
    $('setBox').hidden = false;
    $('setBox').scrollTop = 0;
  }
  $('setBtn').onclick = openSettings;
  $('benchSet').onclick = openSettings;
  $('setClose').onclick = () => {
    takeName();
    nameIn.blur();
    $('setBox').hidden = true;
  };

  // Rejoindre la partie depuis le banc. Le projecteur répond par { t: 'you', bench: false }.
  $('benchJoin').onclick = function () {
    if (!bench || (state && state.lockJoin)) return;
    send({ t: 'join' });
    joinAt = Date.now();
    vibrate(20);
    render();
    setTimeout(render, 2600);
  };

  // ---------- maître du jeu ----------

  const GM_COLORS = {
    herbe: '#4caf50', terre: '#8d6e63', pierre: '#9e9e9e', bois: '#a1887f', nuage: '#e0e0e0', eau: '#2196f3',
    glace: '#a8e6ff', trampo: '#ff4f8b', tapis_d: '#56606e', tapis_g: '#6e5660', fragile: '#d8b27a', lave: '#ff5a1f'
  };

  function setGm(on) {
    if (gmOn === on) return;
    gmOn = on;
    send({ t: 'gm', on });
    touches.clear();
    keyMask = 0;
    update();
    render();
  }
  $('gmBtn').onclick = () => setGm(!gmOn);
  document.querySelectorAll('#gmPalette button').forEach((b) => {
    b.classList.toggle('sel', b.dataset.gm === gmTool);
    b.onclick = () => {
      gmTool = b.dataset.gm;
      document.querySelectorAll('#gmPalette button').forEach((o) => o.classList.toggle('sel', o === b));
      vibrate(10);
    };
  });

  function drawGm(g) {
    const cv = $('gmMap');
    const box = $('gmMapBox').getBoundingClientRect();
    if (!g) {
      $('gmInfo').textContent = 'En attente du jeu…';
      return;
    }
    if (g.terrain) gmTerrain = g.terrain;
    const aspect = g.aspect || 2;
    let w = box.width;
    let hh = w / aspect;
    if (hh > box.height) {
      hh = box.height;
      w = hh * aspect;
    }
    const dpr = window.devicePixelRatio || 1;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(hh * dpr)) {
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(hh * dpr);
      cv.style.width = w + 'px';
      cv.style.height = hh + 'px';
    }
    const c = cv.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, hh);
    for (const t of gmTerrain || []) {
      if (!t.p.length) continue;
      c.beginPath();
      t.p.forEach((q, i) => (i ? c.lineTo(q[0] * w, q[1] * hh) : c.moveTo(q[0] * w, q[1] * hh)));
      c.closePath();
      c.fillStyle = GM_COLORS[t.m] || '#777';
      c.globalAlpha = 0.75;
      c.fill();
      c.globalAlpha = 1;
    }
    for (const f of g.foes || []) {
      c.fillStyle = f[2] === 2 ? '#ffb02e' : '#b38cff';
      c.beginPath();
      c.arc(f[0] * w, f[1] * hh, 4, 0, Math.PI * 2);
      c.fill();
    }
    for (const p of g.heroes || []) {
      c.fillStyle = COLORS[(p[2] || 1) - 1];
      c.beginPath();
      c.arc(p[0] * w, p[1] * hh - 5, 6, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#111';
      c.font = 'bold 9px system-ui';
      c.textAlign = 'center';
      c.fillText(String(p[2]), p[0] * w, p[1] * hh - 2);
    }
    $('gmEnergy').firstElementChild.style.width = Math.round((100 * g.energy) / (g.max || 10)) + '%';
    $('gmInfo').innerHTML = '';
    const pts = document.createElement('b');
    pts.textContent = g.score + ' pts';
    $('gmInfo').append(pts, document.createTextNode(' · ⚡ ' + Math.floor(g.energy) + (g.msg ? ' · ' + g.msg : '')));
  }

  $('gmMap').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const r = $('gmMap').getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    send({ t: 'gm', place: gmTool, x, y });
    vibrate(15);
  });

  // ---------- viseur des petits jeux ----------

  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  function moveAim(dx, dy) {
    aim.x = clamp01(aim.x + dx);
    aim.y = clamp01(aim.y + dy);
    placeDot();
  }
  function placeDot() {
    const dot = $('aimDot');
    dot.style.left = aim.x * 100 + '%';
    dot.style.top = aim.y * 100 + '%';
  }

  // Pavé tactile : on glisse comme sur celui d'un ordinateur portable (déplacement relatif).
  const pad = $('aimPad');
  const drags = new Map();
  pad.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    try {
      pad.setPointerCapture(e.pointerId);
    } catch (err) { /* sans capture */ }
    drags.set(e.pointerId, [e.clientX, e.clientY]);
  });
  pad.addEventListener('pointermove', (e) => {
    const last = drags.get(e.pointerId);
    if (!last) return;
    const r = pad.getBoundingClientRect();
    // « Sensibilité du viseur » : × 0,6, × 1 ou × 1,6.
    var k = 1.4 * SENS[sens];
    moveAim(((e.clientX - last[0]) / r.width) * k, ((e.clientY - last[1]) / r.height) * k);
    drags.set(e.pointerId, [e.clientX, e.clientY]);
  });
  ['pointerup', 'pointercancel'].forEach((n) => pad.addEventListener(n, (e) => drags.delete(e.pointerId)));

  // Gyroscope : on vise en tournant le téléphone (pages en https seulement, comme sur GitHub Pages).
  let gyroOn = false;
  let gyroRef = null;
  let gyroLast = null;
  function onOrient(e) {
    if (e.alpha == null) return;
    gyroLast = [e.alpha, e.beta];
    if (!gyroRef) gyroRef = gyroLast.slice();
    let da = e.alpha - gyroRef[0];
    if (da > 180) da -= 360;
    if (da < -180) da += 360;
    // « Sensibilité du viseur » : il faut tourner le téléphone moins (Haute) ou plus (Basse).
    var k = SENS[sens];
    aim.x = clamp01(0.5 - (da * k) / 50);
    aim.y = clamp01(0.5 - ((e.beta - gyroRef[1]) * k) / 35);
    placeDot();
  }
  $('gyro').hidden = !window.isSecureContext || !('DeviceOrientationEvent' in window);
  $('gyro').onclick = async () => {
    if (gyroOn) {
      gyroOn = false;
      window.removeEventListener('deviceorientation', onOrient);
    } else {
      try {
        if (DeviceOrientationEvent.requestPermission) {
          const r = await DeviceOrientationEvent.requestPermission();
          if (r !== 'granted') return;
        }
      } catch (err) {
        return;
      }
      gyroOn = true;
      gyroRef = null;
      window.addEventListener('deviceorientation', onOrient);
    }
    $('gyro').classList.toggle('on', gyroOn);
    pad.dataset.hint = gyroOn ? 'Tourne le téléphone pour viser' : 'Glisse le doigt pour viser';
  };
  $('recenter').onclick = () => {
    gyroRef = gyroLast ? gyroLast.slice() : null;
    aim.x = 0.5;
    aim.y = 0.5;
    placeDot();
  };

  // Le pointeur part au projecteur jusqu'à 30 fois par seconde, seulement quand il bouge.
  function aimLoop() {
    requestAnimationFrame(aimLoop);
    if (layout !== 'aim' || !connected || bench) return;
    const now = performance.now();
    const moved = Math.abs(aim.x - aim.sentX) > 0.001 || Math.abs(aim.y - aim.sentY) > 0.001;
    if ((moved && now - aim.at > 33) || now - aim.at > 1000) {
      aim.at = now;
      aim.sentX = aim.x;
      aim.sentY = aim.y;
      send({ t: 'aim', x: Math.round(aim.x * 1000) / 1000, y: Math.round(aim.y * 1000) / 1000 });
    }
  }
  requestAnimationFrame(aimLoop);
  window.addEventListener('resize', render);

  NET.onStatus(render);
  connect();
  render();
})();
