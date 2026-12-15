// Petit jeu « Dernière carte » : un jeu de cartes de couleurs, joué sur toute l'image du projecteur
// (une table en bois) sans suivre les repères. Chaque joueur voit sa main sur son téléphone, cachée aux autres.
// On pose une carte de la même couleur ou du même signe que celle du dessus ; ⊘ fait passer le
// suivant, ⇄ change le sens, +2 et +4 font piocher, ★ choisit la couleur. Quand il ne reste qu'une
// carte, il faut toucher « Dernière carte ! » à temps, sinon on en pioche deux. Le premier sans carte
// gagne. Seul, on joue contre deux robots. Écrit en ES5.
(function (root) {
  'use strict';

  var ARCADE = root.ARCADE;
  if (!ARCADE) return;
  var X = ARCADE.kit;
  var A = X.A;

  var COLORS = ['r', 'y', 'g', 'b'];
  var HEX = { r: '#ff5a5f', y: '#ffd23f', g: '#3ccf6b', b: '#4da3ff' };
  var NAME = { r: 'Rouge', y: 'Jaune', g: 'Vert', b: 'Bleu' };
  var SYMBOL = { S: '⊘', R: '⇄', D: '+2', J: '★', Q: '+4' };
  var BOT_COLORS = ['#f4f4f8', '#c9a2ff', '#7af0d0'];
  var HAND = 7;
  var TURN = 30; // secondes pour jouer, ensuite la manette joue toute seule
  var CALL = 2.5; // secondes pour dire « Dernière carte ! »

  var S = { seats: [], pile: [], discard: [], color: 'r', dir: 1, turn: 0, phase: 'wait', anims: [] };

  function shuffle(list) {
    for (var i = list.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = list[i];
      list[i] = list[j];
      list[j] = t;
    }
    return list;
  }

  // 108 cartes : par couleur un 0, deux de chaque chiffre de 1 à 9, deux ⊘, deux ⇄, deux +2 ;
  // et huit jokers (quatre ★, quatre +4).
  function makeDeck() {
    var deck = [];
    COLORS.forEach(function (c) {
      deck.push(c + '0');
      '123456789SRD'.split('').forEach(function (v) {
        deck.push(c + v);
        deck.push(c + v);
      });
    });
    for (var i = 0; i < 4; i++) {
      deck.push('wJ');
      deck.push('wQ');
    }
    return shuffle(deck);
  }

  function top() {
    return S.discard[S.discard.length - 1] || 'r0';
  }

  // Pioche vide : on remélange la défausse (sauf la carte du dessus).
  function draw1() {
    if (!S.pile.length && S.discard.length > 1) {
      var keep = S.discard.pop();
      S.pile = shuffle(S.discard);
      S.discard = [keep];
      if (X.Sound) X.Sound.play('card_shuffle');
    }
    return S.pile.pop() || null;
  }

  function sortHand(hand) {
    var order = 'rygbw';
    var vals = '0123456789SRDJQ';
    hand.sort(function (a, b) {
      return order.indexOf(a[0]) - order.indexOf(b[0]) || vals.indexOf(a[1]) - vals.indexOf(b[1]);
    });
  }

  function canPlay(code) {
    return code[0] === 'w' || code[0] === S.color || code[1] === top()[1];
  }

  function seatName(s) {
    return s.bot ? s.name : 'Joueur ' + s.p.n;
  }

  function seatOf(p) {
    for (var i = 0; i < S.seats.length; i++) if (S.seats[i].p === p) return S.seats[i];
    return null;
  }

  function current() {
    return S.seats[S.turn] || null;
  }

  function nextIndex(steps) {
    var n = S.seats.length;
    return (((S.turn + S.dir * steps) % n) + n) % n;
  }

  // ---------- la table : où est assis chacun ----------

  function table() {
    return { cx: A.W / 2, cy: A.H * 0.52, rx: A.W * 0.38, ry: A.H * 0.33, cw: Math.min(2.1 * A.u, A.H * 0.15) };
  }

  // Le premier joueur en bas, les autres autour de la table dans le sens des aiguilles d'une montre.
  function seatPos(i) {
    var T = table();
    var a = Math.PI / 2 + (i * Math.PI * 2) / Math.max(1, S.seats.length);
    return { x: T.cx + Math.cos(a) * T.rx, y: T.cy + Math.sin(a) * T.ry };
  }

  function pilePos() {
    var T = table();
    return { x: T.cx - T.cw * 0.9, y: T.cy };
  }

  function discardPos() {
    var T = table();
    return { x: T.cx + T.cw * 0.9, y: T.cy };
  }

  function fly(from, to, code, back) {
    S.anims.push({ x0: from.x, y0: from.y, x1: to.x, y1: to.y, t: 0, dur: 0.35, code: code, back: back });
  }

  // ---------- la partie ----------

  function newRound() {
    if (X.Sound) X.Sound.play('card_shuffle');
    var humans = A.players.slice().sort(function (a, b) { return a.n - b.n; });
    S.seats = humans.map(function (p) {
      return { p: p, bot: false, hand: [], color: p.color, called: false, sel: 0 };
    });
    // Seul, on joue contre deux robots.
    if (humans.length === 1) {
      for (var k = 1; k <= 2; k++) S.seats.push({ p: null, bot: true, name: 'Robot ' + k, hand: [], color: BOT_COLORS[k - 1], called: false, sel: 0 });
    }
    S.anims = [];
    S.callT = 0;
    S.caller = null;
    if (S.seats.length < 2) {
      S.phase = 'wait';
      return;
    }
    S.pile = makeDeck();
    S.discard = [];
    S.seats.forEach(function (s) {
      for (var i = 0; i < HAND; i++) s.hand.push(S.pile.pop());
      sortHand(s.hand);
    });
    // La première carte retournée est un chiffre.
    var first = S.pile.pop();
    while (!/[0-9]/.test(first[1])) {
      S.pile.unshift(first);
      first = S.pile.pop();
    }
    S.discard.push(first);
    S.color = first[0];
    S.dir = 1;
    S.turn = Math.floor(Math.random() * S.seats.length);
    S.phase = 'turn';
    turnStart();
  }

  function turnStart() {
    var s = current();
    S.drew = false;
    S.passT = 0;
    S.turnT = TURN;
    S.botT = 0.9 + Math.random() * 0.7;
    if (s && !s.bot) {
      s.sel = 0;
      X.emit('turn@' + s.p.src);
    }
  }

  function advance(skip) {
    if (S.phase === 'over') return;
    S.turn = nextIndex(1 + skip);
    S.phase = 'turn';
    turnStart();
  }

  function give(seat, n) {
    var from = pilePos();
    var to = seatPos(S.seats.indexOf(seat));
    for (var i = 0; i < n; i++) {
      var c = draw1();
      if (!c) break;
      seat.hand.push(c);
      fly(from, to, c, true);
    }
    sortHand(seat.hand);
    if (seat.hand.length > 1) seat.called = false;
    if (X.Sound) X.Sound.play('card_flip');
  }

  function say(seat, text) {
    X.toast(seatName(seat) + ' : ' + text, seat.color);
  }

  function playCard(seat, idx) {
    var code = seat.hand.splice(idx, 1)[0];
    fly(seatPos(S.seats.indexOf(seat)), discardPos(), code, false);
    S.discard.push(code);
    if (X.Sound) X.Sound.play('card_place');
    if (X.Sound && code[0] === 'w') X.Sound.play('twinkle');
    if (code[0] !== 'w') S.color = code[0];
    if (!seat.hand.length) {
      win(seat);
      return;
    }
    // Plus qu'une carte : il faut l'annoncer (les robots oublient parfois).
    if (seat.hand.length === 1 && !seat.called) {
      if (seat.bot && Math.random() < 0.85) {
        seat.called = true;
        say(seat, 'Dernière carte !');
      } else if (!seat.bot) {
        S.caller = seat;
        S.callT = CALL;
      } else {
        S.caller = seat;
        S.callT = 0.01; // le robot a oublié
      }
    }
    var v = code[1];
    if (v === 'J' || v === 'Q') {
      S.pendingWild = code;
      if (seat.bot) setColor(seat, bestColor(seat));
      else {
        S.phase = 'color';
        S.turnT = TURN;
      }
      return;
    }
    if (v === 'S') {
      X.toast(seatName(S.seats[nextIndex(1)]) + ' passe son tour', '#fff4c2');
      advance(1);
    } else if (v === 'R') {
      S.dir = -S.dir;
      X.toast('Changement de sens !', '#fff4c2');
      // À deux, changer de sens revient à rejouer.
      advance(S.seats.length === 2 ? 1 : 0);
    } else if (v === 'D') {
      var victim = S.seats[nextIndex(1)];
      give(victim, 2);
      X.toast(seatName(victim) + ' pioche 2 cartes', victim.color);
      advance(1);
    } else {
      advance(0);
    }
  }

  function setColor(seat, color) {
    S.color = color;
    X.toast('Couleur : ' + NAME[color], HEX[color]);
    var wild = S.pendingWild;
    S.pendingWild = null;
    S.phase = 'turn';
    if (wild === 'wQ') {
      var victim = S.seats[nextIndex(1)];
      give(victim, 4);
      X.toast(seatName(victim) + ' pioche 4 cartes', victim.color);
      advance(1);
    } else advance(0);
  }

  function bestColor(seat) {
    var count = { r: 0, y: 0, g: 0, b: 0 };
    seat.hand.forEach(function (c) { if (count[c[0]] !== undefined) count[c[0]]++; });
    return COLORS.slice().sort(function (a, b) { return count[b] - count[a]; })[0];
  }

  // Piocher : une carte. Si elle ne va pas, le tour passe tout seul ; sinon on peut la poser ou passer.
  function drawTurn(seat) {
    give(seat, 1);
    S.drew = true;
    var last = seat.hand.some(canPlay);
    if (!last) S.passT = 0.9;
  }

  function win(seat) {
    S.phase = 'over';
    S.anims = [];
    if (seat.p) seat.p.pts += 1;
    X.finish(seatName(seat) + ' gagne !', 'Plus aucune carte en main',
      seat.bot ? { label: seatName(seat), color: seat.color } : seat.p);
  }

  // ---------- les choix d'un joueur : sa main et ses boutons ----------

  function optsFor(seat) {
    var mine = current() === seat;
    var list = [];
    if (mine && S.phase === 'color') {
      COLORS.forEach(function (c) {
        list.push({ label: NAME[c], act: function () { setColor(seat, c); } });
      });
      return list;
    }
    if (mine && S.phase === 'turn' && !S.passT) {
      if (S.drew) list.push({ label: 'Passer', act: function () { advance(0); } });
      else list.push({ label: 'Piocher', act: function () { drawTurn(seat); } });
    }
    var warn = (mine && S.phase === 'turn' && seat.hand.length === 2 && seat.hand.some(canPlay)) || (S.caller === seat && S.callT > 0);
    if (warn && !seat.called) {
      list.push({
        label: 'Dernière carte !',
        act: function () {
          seat.called = true;
          if (S.caller === seat) S.caller = null;
          say(seat, 'Dernière carte !');
          if (X.Sound) X.Sound.play('chime');
        }
      });
    }
    return list;
  }

  function choose(seat, i) {
    if (S.phase === 'over' || !seat) return;
    if (i >= 100) {
      var o = optsFor(seat)[i - 100];
      if (o) o.act();
      return;
    }
    if (current() !== seat || S.phase !== 'turn' || S.passT) return;
    var code = seat.hand[i];
    if (!code) return;
    if (!canPlay(code)) {
      if (seat.p) X.emit('hurt@' + seat.p.src);
      return;
    }
    playCard(seat, i);
  }

  // Les robots : poser une carte qui va (les cartes spéciales d'abord, les jokers en dernier).
  function botAct(seat) {
    if (S.phase === 'color') {
      setColor(seat, bestColor(seat));
      return;
    }
    var best = -1;
    var score = -1;
    seat.hand.forEach(function (c, i) {
      if (!canPlay(c)) return;
      var sc = c[0] === 'w' ? 1 : /[SRD]/.test(c[1]) ? 3 : 2;
      if (sc > score) {
        score = sc;
        best = i;
      }
    });
    if (best >= 0) playCard(seat, best);
    else if (!S.drew) {
      drawTurn(seat);
      S.botT = 0.7;
    } else advance(0);
  }

  // Manette branchée au projecteur ou clavier : ◀ ▶ choisit, Tir joue, Saut pioche.
  function picks(seat) {
    var list = seat.hand.map(function (c, i) { return i; });
    optsFor(seat).forEach(function (o, k) { list.push(100 + k); });
    return list;
  }

  function keys(dt) {
    S.seats.forEach(function (s) {
      if (s.bot) return;
      var m = s.p.mask || 0;
      var hit = m & ~(s.prev || 0);
      s.prev = m;
      var list = picks(s);
      if (!list.length) return;
      var k = Math.max(0, list.indexOf(s.sel));
      if (hit & (X.KEY.LEFT | X.KEY.RIGHT)) s.usedKeys = true;
      if (hit & X.KEY.LEFT) k = (k + list.length - 1) % list.length;
      if (hit & X.KEY.RIGHT) k = (k + 1) % list.length;
      s.sel = list[Math.min(k, list.length - 1)];
    });
  }

  // ---------- dessin ----------

  function rounded(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  function drawCard(c, x, y, w, code, rot, back) {
    var h = w * 1.5;
    c.save();
    c.translate(x, y);
    c.rotate(rot || 0);
    c.shadowColor = 'rgba(0,0,0,0.35)';
    c.shadowBlur = w * 0.12;
    c.shadowOffsetY = w * 0.05;
    rounded(c, -w / 2, -h / 2, w, h, w * 0.12);
    c.fillStyle = '#ffffff';
    c.fill();
    c.shadowColor = 'transparent';
    var m = w * 0.06;
    if (back) {
      rounded(c, -w / 2 + m, -h / 2 + m, w - 2 * m, h - 2 * m, w * 0.09);
      c.fillStyle = '#2b1f63';
      c.fill();
      for (var i = 0; i < 4; i++) {
        c.fillStyle = HEX[COLORS[i]];
        c.beginPath();
        c.arc((i % 2 ? 1 : -1) * w * 0.14, (i < 2 ? -1 : 1) * w * 0.14, w * 0.13, 0, Math.PI * 2);
        c.fill();
      }
    } else {
      rounded(c, -w / 2 + m, -h / 2 + m, w - 2 * m, h - 2 * m, w * 0.09);
      if (code[0] === 'w') {
        c.save();
        c.clip();
        for (var q = 0; q < 4; q++) {
          c.fillStyle = HEX[COLORS[q]];
          c.fillRect(q % 2 ? 0 : -w / 2, q < 2 ? -h / 2 : 0, w / 2, h / 2);
        }
        c.restore();
      } else {
        c.fillStyle = HEX[code[0]];
        c.fill();
      }
      // Un rond droit avec un liseré, et le signe au milieu ; des bandes en bas, style borne d'arcade.
      c.beginPath();
      c.arc(0, -h * 0.04, w * 0.33, 0, Math.PI * 2);
      c.fillStyle = code[0] === 'w' ? '#1a1030' : '#ffffff';
      c.fill();
      c.lineWidth = w * 0.04;
      c.strokeStyle = '#1a1030';
      c.stroke();
      c.fillStyle = 'rgba(26,16,48,0.35)';
      for (var st = 0; st < 3; st++) c.fillRect(-w / 2 + m, h * (0.3 + st * 0.05), w - 2 * m, h * 0.022);
      var sym = SYMBOL[code[1]] || code[1];
      X.text(c, sym, 0, -h * 0.03, w * (sym.length > 1 ? 0.34 : 0.44), 'center', code[0] === 'w' ? '#ffffff' : HEX[code[0]], true);
      X.text(c, sym, -w * 0.3, -h * 0.36, w * 0.17, 'center', '#ffffff', true);
    }
    c.restore();
  }

  // ---------- la table en bois ----------
  // Des planches verticales brun foncé, avec leurs veines, quelques nœuds, et des coins plus sombres
  // comme sous une lampe. Dessinée une fois à la taille de l'écran, puis recopiée à chaque image.
  var WOOD = { cv: null, w: 0, h: 0 };

  function seeded(seed) {
    var s = seed;
    return function () {
      s = (s * 1664525 + 1013904223) % 4294967296;
      return s / 4294967296;
    };
  }

  function rgba(hex, a) {
    var n = parseInt(hex.slice(1), 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  function woodPlank(c, x, w, H, r) {
    c.fillStyle = 'hsl(' + (20 + r() * 9).toFixed(1) + ',' + (48 + r() * 16).toFixed(1) + '%,' + (23 + r() * 12).toFixed(1) + '%)';
    c.fillRect(x, 0, w + 1, H);
    c.save();
    c.beginPath();
    c.rect(x, 0, w, H);
    c.clip();
    // Les veines : des traits fins qui ondulent ensemble sur toute la hauteur de la planche.
    var f1 = ((2 + r() * 3) * Math.PI) / H;
    var p1 = r() * 6.3;
    var a1 = w * (0.05 + r() * 0.08);
    var f2 = ((7 + r() * 8) * Math.PI) / H;
    var p2 = r() * 6.3;
    var a2 = w * (0.01 + r() * 0.03);
    var step = H / 40;
    var lines = Math.round(w / 2.4);
    for (var i = 0; i < lines; i++) {
      var x0 = x + r() * w;
      var k = 0.5 + r();
      c.strokeStyle = r() < 0.7 ? 'rgba(35,15,5,' + (0.05 + r() * 0.13).toFixed(3) + ')' : 'rgba(255,205,150,' + (0.03 + r() * 0.07).toFixed(3) + ')';
      c.lineWidth = 0.5 + r() * 1.6;
      c.beginPath();
      for (var y = -step; y <= H + step; y += step) {
        var dx = (Math.sin(y * f1 + p1) * a1 + Math.sin(y * f2 + p2) * a2) * k;
        if (y === -step) c.moveTo(x0 + dx, y);
        else c.lineTo(x0 + dx, y);
      }
      c.stroke();
    }
    // Les nœuds : un cœur sombre, et les veines qui font le tour.
    var knots = r() < 0.4 ? 0 : r() < 0.65 ? 1 : 2;
    for (var n = 0; n < knots; n++) {
      var kx = x + w * (0.25 + r() * 0.5);
      var ky = r() * H;
      var kr = w * (0.05 + r() * 0.07);
      c.lineWidth = 1;
      for (var ring = 4; ring >= 1; ring--) {
        c.strokeStyle = 'rgba(35,15,5,' + (0.08 + 0.05 * (4 - ring)).toFixed(2) + ')';
        c.beginPath();
        c.ellipse(kx, ky, kr * (1 + ring * 0.7), kr * (1.6 + ring * 1.7), 0, 0, Math.PI * 2);
        c.stroke();
      }
      var core = c.createRadialGradient(kx, ky, 0, kx, ky, kr * 1.4);
      core.addColorStop(0, 'rgba(25,10,3,0.9)');
      core.addColorStop(0.6, 'rgba(45,20,7,0.55)');
      core.addColorStop(1, 'rgba(45,20,7,0)');
      c.fillStyle = core;
      c.beginPath();
      c.ellipse(kx, ky, kr * 1.4, kr * 1.8, 0, 0, Math.PI * 2);
      c.fill();
    }
    // Deux trous de clou en haut et en bas de certaines planches.
    if (r() < 0.45) {
      c.fillStyle = 'rgba(18,7,2,0.75)';
      [0.08 + r() * 0.05, 0.87 + r() * 0.05].forEach(function (t) {
        c.beginPath();
        c.arc(x + w * 0.5, H * t, Math.max(1.2, w * 0.035), 0, Math.PI * 2);
        c.fill();
      });
    }
    // Les bords de la planche plus sombres, pour le relief.
    var e = c.createLinearGradient(x, 0, x + w, 0);
    e.addColorStop(0, 'rgba(0,0,0,0.3)');
    e.addColorStop(0.12, 'rgba(0,0,0,0)');
    e.addColorStop(0.88, 'rgba(0,0,0,0)');
    e.addColorStop(1, 'rgba(0,0,0,0.34)');
    c.fillStyle = e;
    c.fillRect(x, 0, w, H);
    c.restore();
    // La fente entre deux planches.
    c.fillStyle = 'rgba(12,5,2,0.9)';
    c.fillRect(x + w - 1, 0, 2, H);
    c.fillStyle = 'rgba(255,215,170,0.07)';
    c.fillRect(x + 1, 0, 1, H);
  }

  function woodTable(W, H) {
    var cv = root.document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    var c = cv.getContext('2d');
    var r = seeded(20261214);
    c.fillStyle = '#2a1408';
    c.fillRect(0, 0, W, H);
    var base = Math.max(36, W / 20);
    var x = -r() * base * 0.5;
    while (x < W) {
      var w = base * (0.85 + r() * 0.3);
      woodPlank(c, x, w, H, r);
      x += w;
    }
    var M = Math.max(W, H);
    var v = c.createRadialGradient(W / 2, H / 2, M * 0.08, W / 2, H / 2, M * 0.72);
    v.addColorStop(0, 'rgba(255,170,90,0.1)');
    v.addColorStop(0.45, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(0,0,0,0.72)');
    c.fillStyle = v;
    c.fillRect(0, 0, W, H);
    return cv;
  }

  function drawWood(c) {
    var W = Math.max(1, Math.round(A.W));
    var H = Math.max(1, Math.round(A.H));
    if (!root.document || !root.document.createElement) {
      c.fillStyle = '#4a2914';
      c.fillRect(0, 0, A.W, A.H);
      return;
    }
    if (!WOOD.cv || WOOD.w !== W || WOOD.h !== H) {
      WOOD.cv = woodTable(W, H);
      WOOD.w = W;
      WOOD.h = H;
    }
    c.drawImage(WOOD.cv, 0, 0, A.W, A.H);
  }

  function drawTable(c, u) {
    var T = table();
    drawWood(c);
    var col = HEX[S.color] || '#ffffff';
    var R = Math.min(T.cw * 1.75, T.ry * 0.72);
    // La couleur demandée éclaire doucement le milieu de la table.
    var glow = c.createRadialGradient(T.cx, T.cy, R * 0.3, T.cx, T.cy, R * 1.55);
    glow.addColorStop(0, rgba(col, 0.24));
    glow.addColorStop(1, rgba(col, 0));
    c.fillStyle = glow;
    c.fillRect(T.cx - R * 1.6, T.cy - R * 1.6, R * 3.2, R * 3.2);
    // Le sens du jeu : des flèches de cette couleur qui tournent autour des cartes.
    c.save();
    c.translate(T.cx, T.cy);
    c.rotate(A.t * 0.6 * S.dir);
    c.strokeStyle = col;
    c.fillStyle = col;
    c.shadowColor = col;
    c.shadowBlur = u * 0.35;
    c.globalAlpha = 0.85;
    c.lineWidth = Math.max(2, 0.08 * u);
    for (var k = 0; k < 2; k++) {
      var a0 = k * Math.PI + 0.3;
      var a1 = a0 + Math.PI - 0.6;
      c.beginPath();
      c.arc(0, 0, R, a0, a1);
      c.stroke();
      var ax = S.dir > 0 ? a1 : a0;
      var tip = S.dir > 0 ? 1 : -1;
      c.save();
      c.rotate(ax);
      c.translate(R, 0);
      c.beginPath();
      c.moveTo(-0.22 * u, 0);
      c.lineTo(0.22 * u, 0);
      c.lineTo(0, 0.3 * u * tip);
      c.closePath();
      c.fill();
      c.restore();
    }
    c.restore();
  }

  function drawPiles(c, u) {
    var T = table();
    var p = pilePos();
    var d = discardPos();
    var n = Math.min(6, Math.ceil(S.pile.length / 12));
    for (var i = 0; i < n; i++) drawCard(c, p.x - i * 0.03 * u, p.y - i * 0.05 * u, T.cw, '', 0, true);
    X.text(c, String(S.pile.length), p.x, p.y + T.cw * 0.95, 0.3 * u, 'center', '#fff4c2');
    // La défausse : les dernières cartes un peu de travers.
    var from = Math.max(0, S.discard.length - 4);
    for (var j = from; j < S.discard.length; j++) {
      var rot = Math.sin(j * 7.3) * 0.25;
      drawCard(c, d.x + Math.sin(j * 3.1) * 0.15 * u, d.y + Math.cos(j * 2.3) * 0.1 * u, T.cw, S.discard[j], rot, false);
    }
    // La couleur demandée, rappelée sous la défausse.
    c.fillStyle = HEX[S.color];
    c.beginPath();
    c.arc(d.x, d.y + T.cw * 1.0, 0.2 * u, 0, Math.PI * 2);
    c.fill();
    X.text(c, NAME[S.color], d.x + 0.35 * u, d.y + T.cw * 1.0, 0.3 * u, 'left', HEX[S.color], true);
  }

  function drawSeats(c, u) {
    var T = table();
    var cur = current();
    S.seats.forEach(function (s, i) {
      var pos = seatPos(i);
      var mine = s === cur && S.phase !== 'over';
      var bw = 3.6 * u;
      var bh = 2.15 * u;
      c.save();
      if (mine) {
        c.shadowColor = s.color;
        c.shadowBlur = u * (0.6 + 0.3 * Math.sin(A.t * 6));
      }
      rounded(c, pos.x - bw / 2, pos.y - bh / 2, bw, bh, 0.3 * u);
      c.fillStyle = mine ? 'rgba(40,30,90,0.95)' : 'rgba(15,10,40,0.8)';
      c.fill();
      c.lineWidth = mine ? Math.max(3, 0.1 * u) : Math.max(2, 0.05 * u);
      c.strokeStyle = s.color;
      c.stroke();
      c.restore();
      X.text(c, seatName(s), pos.x, pos.y - bh / 2 + 0.38 * u, 0.32 * u, 'center', s.color, true);
      // Les cartes en éventail, faces cachées.
      var shown = Math.min(s.hand.length, 12);
      var w = Math.min(0.62 * u, T.cw * 0.4);
      for (var k = 0; k < shown; k++) {
        var off = (k - (shown - 1) / 2);
        drawCard(c, pos.x + off * w * 0.42, pos.y + 0.2 * u + Math.abs(off) * 0.02 * u, w, '', off * 0.08, true);
      }
      X.text(c, s.hand.length + (s.hand.length > 1 ? ' cartes' : ' carte'), pos.x, pos.y + bh / 2 - 0.24 * u, 0.24 * u, 'center', '#ffffff');
      if (s.hand.length === 1 && s.called) {
        X.text(c, 'Dernière carte !', pos.x, pos.y - bh / 2 - 0.35 * u, 0.32 * u, 'center', '#ff8a3d', true);
      }
      // Le temps qui reste pour jouer.
      if (mine && !s.bot) {
        var left = Math.max(0, S.turnT / TURN);
        c.fillStyle = left < 0.3 ? '#ff5a5f' : s.color;
        c.fillRect(pos.x - bw / 2 + 0.2 * u, pos.y + bh / 2 - 0.1 * u, (bw - 0.4 * u) * left, 0.06 * u);
      }
    });
  }

  function drawAnims(c) {
    var T = table();
    S.anims.forEach(function (a) {
      var k = Math.min(1, a.t / a.dur);
      var e = 1 - (1 - k) * (1 - k);
      drawCard(c, a.x0 + (a.x1 - a.x0) * e, a.y0 + (a.y1 - a.y0) * e - Math.sin(k * Math.PI) * T.cw * 0.4, T.cw * (a.back ? 0.6 : 1),
        a.code, (1 - k) * 0.6, a.back);
    });
  }

  ARCADE.add('cartes', {
    duration: 0,
    start: function () {
      newRound();
    },
    join: function (A, p) {
      if (S.phase === 'wait') newRound();
      else if (S.phase !== 'over' && !seatOf(p) && S.seats.filter(function (s) { return !s.bot; }).length < 4) {
        // Un joueur qui arrive en cours de partie prend place avec sept cartes.
        var seat = { p: p, bot: false, hand: [], color: p.color, called: false, sel: 0 };
        S.seats.push(seat);
        give(seat, HAND);
        X.toast('Joueur ' + p.n + ' s\'assied à la table', p.color);
      }
    },
    leave: function (A, p) {
      var seat = seatOf(p);
      if (!seat) return;
      var idx = S.seats.indexOf(seat);
      var wasTurn = idx === S.turn;
      S.pile = seat.hand.concat(S.pile);
      S.seats.splice(idx, 1);
      if (S.seats.length < 2) {
        S.phase = 'wait';
        return;
      }
      if (idx < S.turn) S.turn--;
      if (S.turn >= S.seats.length) S.turn = 0;
      if (wasTurn) {
        S.phase = 'turn';
        turnStart();
      }
    },
    choice: function (A, p, i) {
      choose(seatOf(p), i);
    },
    press: function (A, p, bit) {
      var seat = seatOf(p);
      if (!seat) return;
      if (bit === X.KEY.JUMP) choose(seat, 100);
      else if (bit === X.KEY.FIRE) choose(seat, seat.sel);
    },
    update: function (A, dt) {
      var i;
      for (i = 0; i < S.anims.length; i++) S.anims[i].t += dt;
      S.anims = S.anims.filter(function (a) { return a.t < a.dur; });
      if (S.phase === 'wait' || S.phase === 'over' || !dt) return;
      keys(dt);
      if (S.callT > 0) {
        S.callT -= dt;
        if (S.callT <= 0 && S.caller) {
          var late = S.caller;
          S.caller = null;
          if (!late.called && late.hand.length === 1) {
            give(late, 2);
            X.toast(seatName(late) + ' a oublié « Dernière carte ! » : +2', late.color);
          }
        }
      }
      var s = current();
      if (!s) return;
      if (S.passT) {
        S.passT -= dt;
        if (S.passT <= 0) advance(0);
        return;
      }
      if (s.bot) {
        S.botT -= dt;
        if (S.botT <= 0) {
          S.botT = 0.8;
          botAct(s);
        }
        return;
      }
      // Trop long : la manette joue toute seule (pioche, ou passe, ou choisit une couleur).
      S.turnT -= dt;
      if (S.turnT <= 0) {
        if (S.phase === 'color') setColor(s, bestColor(s));
        else if (!S.drew) drawTurn(s);
        else advance(0);
        S.turnT = TURN;
      }
    },
    draw: function (c, A, u) {
      drawTable(c, u);
      if (S.phase === 'wait') {
        X.text(c, 'Ouvre la manette sur ton téléphone pour t\'asseoir', A.W / 2, A.H / 2, 0.45 * u, 'center', '#fff4c2');
        return;
      }
      drawPiles(c, u);
      drawSeats(c, u);
      drawAnims(c);
      var cur = current();
      if (cur && S.phase === 'color') X.text(c, seatName(cur) + ' choisit une couleur…', A.W / 2, table().cy - table().cw * 1.5, 0.36 * u, 'center', '#ffffff');
    },
    hudLine: function () {
      return '';
    },
    padMsg: function () {
      var cur = current();
      if (S.phase === 'wait') return 'Il faut au moins un joueur.';
      return cur ? 'Au tour de ' + seatName(cur) + ' · couleur : ' + NAME[S.color] : '';
    },
    padFor: function (A, p) {
      var seat = seatOf(p);
      if (!seat) return { pad: 'cards', a: 'Jouer', b: 'Piocher', hand: [], opts: [], say: 'Attends la prochaine partie' };
      var mine = current() === seat;
      var turn = mine && S.phase === 'turn' && !S.passT;
      var text = S.phase === 'over' ? '' : mine && S.phase === 'color' ? 'À toi : choisis une couleur'
        : mine ? 'À toi de jouer ! Couleur : ' + NAME[S.color]
        : current() ? 'Tour de ' + seatName(current()) + ' · couleur : ' + NAME[S.color] : '';
      return {
        pad: 'cards', a: 'Jouer', b: 'Piocher', sel: seat.usedKeys ? seat.sel : -1, say: text,
        hand: seat.hand.map(function (c) { return c + (turn && canPlay(c) ? '*' : ''); }),
        opts: optsFor(seat).map(function (o) { return o.label; })
      };
    },
    state: S
  });
})(this);
