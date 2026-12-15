// Petit jeu « Énigme de la pièce » : la pièce est plongée dans le noir. La lampe de chaque joueur
// (son viseur) révèle des symboles cachés, chacun avec un chiffre. L'énigme en haut dit dans quel
// ordre lire les symboles ; on tape le code sur le digicode (viser une touche + Appuyer, Effacer pour
// corriger). Bon code : la porte s'ouvre, on passe à la pièce suivante et on gagne du temps. Mauvais
// code : du temps perdu. Les énigmes se corsent : de gauche à droite, de haut en bas, à l'envers.
// Tout le monde joue ensemble. Écrit en ES5.
(function (root) {
  'use strict';
  // Réglages généraux (reglages.js) : flashs adoucis, clignotements ralentis, tremblements coupés.
  var FX = root.REGLAGES || { live: { calm: false, shake: true }, flash: function (a) { return a; }, hz: function (f) { return f; }, shake: function (v) { return v; } };

  var ARCADE = root.ARCADE;
  if (!ARCADE) return;
  var X = ARCADE.kit;
  var A = X.A;

  var SYMBOLS = [
    { s: '★', color: '#ffd426' }, { s: '●', color: '#ff4a4a' }, { s: '▲', color: '#2fd16a' },
    { s: '■', color: '#3d8bff' }, { s: '♥', color: '#ff7ad9' }, { s: '◆', color: '#ff9124' },
    { s: '☾', color: '#c9b8ff' }, { s: '✚', color: '#5ff2ff' }
  ];
  var KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', ''];
  var S = { marks: [], code: '', typed: '', kind: 'list', riddle: [], pad: null, open: 0, dark: null, darkCtx: null, shake: 0, wrong: 0 };

  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i];
      a[i] = a[j];
      a[j] = t;
    }
    return a;
  }

  // Le digicode, du côté du mur le moins encombré de meubles.
  function placePad() {
    var u = A.u;
    var w = Math.min(3.6 * u, A.W * 0.26);
    var h = w * 1.45;
    var y = Math.max(2.2 * u, A.H - h - 0.4 * u);
    h = Math.min(h, A.H - y - 0.3 * u);
    var sides = [0.3 * u, A.W - w - 0.3 * u].map(function (x) {
      var cover = 0;
      A.world.pieces.forEach(function (pc) {
        if (pc.id === '__sol') return;
        pc.poly.forEach(function (p) {
          if (p[0] > x && p[0] < x + w && p[1] > y && p[1] < y + h) cover++;
        });
      });
      return { x: x, cover: cover };
    });
    var x = sides[0].cover <= sides[1].cover ? sides[0].x : sides[1].x;
    return { x: x, y: y, w: w, h: h };
  }

  function keyRect(i) {
    var p = S.pad;
    var top = p.y + p.h * 0.24;
    var kw = (p.w - 0.3 * A.u) / 3;
    var kh = (p.h * 0.74 - 0.1 * A.u) / 4;
    var col = i % 3;
    var row = Math.floor(i / 3);
    return { x: p.x + 0.15 * A.u + col * kw, y: top + row * kh, w: kw - 0.1 * A.u, h: kh - 0.1 * A.u };
  }

  function keyAt(x, y) {
    for (var i = 0; i < KEYS.length; i++) {
      if (!KEYS[i]) continue;
      var r = keyRect(i);
      if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return KEYS[i];
    }
    return null;
  }

  function newRoom() {
    var u = A.u;
    var room = A.round;
    var kinds = ['list', 'list', 'gauche', 'haut', 'envers'];
    S.kind = kinds[(room - 1) % kinds.length];
    var len = room === 1 ? 3 : room < 6 ? 4 : 5;
    var hidden = S.kind === 'gauche' || S.kind === 'haut' ? len : Math.min(SYMBOLS.length, len + 2);
    S.pad = placePad();
    var digits = shuffle(['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']);
    var syms = shuffle(SYMBOLS.slice()).slice(0, hidden);
    var avoid = [];
    S.marks = [];
    for (var i = 0; i < syms.length; i++) {
      var at = null;
      for (var tries = 0; tries < 30; tries++) {
        var sp = X.freeSpot(0.9 * u, avoid, 2 * u);
        var inPad = sp.x > S.pad.x - 0.8 * u && sp.x < S.pad.x + S.pad.w + 0.8 * u && sp.y > S.pad.y - 0.8 * u;
        var inRiddle = sp.y < 2.6 * u;
        if (!inPad && !inRiddle) {
          at = sp;
          break;
        }
      }
      if (!at) at = { x: (0.2 + 0.6 * Math.random()) * A.W, y: (0.4 + 0.4 * Math.random()) * A.H };
      avoid.push(at);
      S.marks.push({ s: syms[i].s, color: syms[i].color, digit: digits[i], x: at.x, y: at.y, seen: 0 });
    }
    var used = S.marks.slice(0, len);
    if (S.kind === 'gauche') used.sort(function (a, b) { return a.x - b.x; });
    if (S.kind === 'haut') used.sort(function (a, b) { return a.y - b.y; });
    if (S.kind === 'list' || S.kind === 'envers') shuffle(used);
    S.riddle = used.slice();
    var ordered = S.kind === 'envers' ? used.slice().reverse() : used;
    S.code = ordered.map(function (m) { return m.digit; }).join('');
    S.typed = '';
  }

  function lightR() {
    return 1.7 * A.u;
  }

  function lit(x, y) {
    var R = lightR();
    for (var i = 0; i < A.players.length; i++) {
      var p = A.players[i];
      var dx = p.x - x;
      var dy = p.y - y;
      if (dx * dx + dy * dy < R * R * 0.6) return true;
    }
    return false;
  }

  function check() {
    if (S.typed === S.code) {
      S.open = 2;
      var bonus = 10 + Math.round(Math.max(0, A.left) / 10);
      A.players.forEach(function (p) { p.pts += bonus; });
      A.left += 40;
      X.Sound.play('door');
      X.Sound.play('chest');
      X.toast('La porte s\'ouvre ! +' + bonus + ' et +40 s', '#8dffb4');
    } else {
      S.wrong = 1;
      S.shake = 0.5;
      A.left = Math.max(1, A.left - 10);
      X.Sound.play('bad');
      X.toast('Mauvais code ! −10 s', '#ff8a8a');
      S.typed = '';
    }
  }

  ARCADE.add('enigme', {
    // Pour les tests : l'état et la place d'une touche du digicode.
    state: S,
    key: function (k) { return keyRect(KEYS.indexOf(k)); },
    duration: 150,
    start: function () {
      A.round = 1;
      S.open = 0;
      newRoom();
    },
    press: function (A, p, bit) {
      if (S.open > 0) return;
      if (bit === X.KEY.JUMP) {
        if (S.typed) {
          S.typed = S.typed.slice(0, -1);
          X.Sound.play('click');
        }
        return;
      }
      var k = keyAt(p.x, p.y);
      if (!k) return;
      if (k === '⌫') {
        S.typed = S.typed.slice(0, -1);
        X.Sound.play('click');
        return;
      }
      S.typed += k;
      X.Sound.play('click');
      if (S.typed.length >= S.code.length) check();
    },
    update: function (A, dt) {
      if (!dt) return;
      S.shake = Math.max(0, S.shake - dt);
      S.wrong = Math.max(0, S.wrong - dt);
      for (var i = 0; i < S.marks.length; i++) {
        if (lit(S.marks[i].x, S.marks[i].y)) {
          if (!S.marks[i].seen) X.Sound.play('secret');
          S.marks[i].seen = 1;
        }
      }
      if (S.open > 0) {
        S.open -= dt;
        if (S.open <= 0) {
          A.round++;
          newRoom();
        }
      }
    },
    timeUp: function () {
      X.finish('Le temps est écoulé !', (A.round - 1) + ' pièce' + (A.round > 2 ? 's' : '') + ' ouverte' + (A.round > 2 ? 's' : ''), false);
    },
    draw: function (c, A, u) {
      // Une vieille pièce : papier peint à motifs, meubles en bois.
      if (root.ART) {
        root.ART.backdrop(c, A, 'chambre', { prune: true, key: 'enigme' });
      } else {
        c.fillStyle = '#3a2a3a';
        c.fillRect(0, 0, A.W, A.H);
        c.fillStyle = 'rgba(255,220,180,0.06)';
        for (var x = 0; x < A.W; x += 0.9 * u) {
          for (var y = 0; y < A.H; y += 0.9 * u) {
            c.beginPath();
            c.arc(x + ((y / (0.9 * u)) % 2) * 0.45 * u, y, 0.12 * u, 0, Math.PI * 2);
            c.fill();
          }
        }
      }
      X.drawShapes(c, { art: 'boisSombre', fill: '#6b4a2e', stroke: '#2a1a10', width: 0.08 * u });
      for (var i = 0; i < S.marks.length; i++) drawMark(c, S.marks[i], u, 1);
    },
    drawTop: function (c, A, u) {
      // Le noir, percé par les lampes.
      var dpr = A.dpr || 1;
      var w = Math.round(A.W * dpr);
      var h = Math.round(A.H * dpr);
      if (!S.dark) {
        S.dark = document.createElement('canvas');
        S.darkCtx = S.dark.getContext('2d');
      }
      if (S.dark.width !== w || S.dark.height !== h) {
        S.dark.width = w;
        S.dark.height = h;
      }
      var d = S.darkCtx;
      d.setTransform(dpr, 0, 0, dpr, 0, 0);
      d.globalCompositeOperation = 'source-over';
      d.clearRect(0, 0, A.W, A.H);
      var night = A.status === 'end' ? 0.4 : S.open > 0 ? 0.97 * Math.max(0, S.open - 1) : 0.97;
      d.fillStyle = 'rgba(0,0,6,' + night.toFixed(3) + ')';
      d.fillRect(0, 0, A.W, A.H);
      d.globalCompositeOperation = 'destination-out';
      var R = lightR();
      for (var i = 0; i < A.players.length; i++) {
        var p = A.players[i];
        var lg = d.createRadialGradient(p.x, p.y, R * 0.15, p.x, p.y, R);
        lg.addColorStop(0, 'rgba(0,0,0,1)');
        lg.addColorStop(0.7, 'rgba(0,0,0,0.85)');
        lg.addColorStop(1, 'rgba(0,0,0,0)');
        d.fillStyle = lg;
        d.beginPath();
        d.arc(p.x, p.y, R, 0, Math.PI * 2);
        d.fill();
      }
      d.globalCompositeOperation = 'source-over';
      c.drawImage(S.dark, 0, 0, A.W, A.H);
      // Les symboles déjà trouvés restent un peu visibles.
      for (i = 0; i < S.marks.length; i++) if (S.marks[i].seen && !lit(S.marks[i].x, S.marks[i].y)) drawMark(c, S.marks[i], u, 0.35);
      drawRiddle(c, u);
      drawPad(c, u);
      for (i = 0; i < A.players.length; i++) X.crosshair(c, A.players[i], 0.25 * u);
      if (S.open > 0) {
        // La porte s'ouvre : un rai de lumière au centre.
        var k = Math.min(1, (2 - S.open) / 1.2);
        var dw = 2 * u * k;
        var g = c.createLinearGradient(A.W / 2 - dw, 0, A.W / 2 + dw, 0);
        g.addColorStop(0, 'rgba(255,240,180,0)');
        g.addColorStop(0.5, 'rgba(255,240,180,0.85)');
        g.addColorStop(1, 'rgba(255,240,180,0)');
        c.fillStyle = g;
        c.fillRect(A.W / 2 - dw, 0, dw * 2, A.H);
        X.text(c, 'Pièce ' + A.round + ' ouverte !', A.W / 2, A.H * 0.45, 0.8 * u, 'center', '#ffffff', true);
      }
    },
    hudLine: function () {
      return 'Pièce ' + A.round;
    },
    padMsg: function () {
      return 'Ta lampe révèle les symboles et leurs chiffres. Vise le digicode et Appuyer pour taper le code.';
    }
  });

  function drawMark(c, m, u, alpha) {
    c.save();
    c.globalAlpha = alpha;
    c.shadowColor = m.color;
    c.shadowBlur = 14;
    X.text(c, m.s, m.x, m.y, 0.75 * u, 'center', m.color);
    c.shadowBlur = 0;
    c.fillStyle = '#fff4c2';
    c.strokeStyle = '#020203';
    c.lineWidth = 0.04 * u;
    c.beginPath();
    c.arc(m.x + 0.55 * u, m.y + 0.35 * u, 0.26 * u, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.restore();
    c.globalAlpha = alpha;
    X.text(c, m.digit, m.x + 0.55 * u, m.y + 0.35 * u, 0.32 * u, 'center', '#020203');
    c.globalAlpha = 1;
  }

  function drawRiddle(c, u) {
    var size = 0.42 * u;
    var parts = S.riddle;
    var title = S.kind === 'gauche' ? 'Lis les ' + parts.length + ' symboles de gauche à droite' :
      S.kind === 'haut' ? 'Lis les ' + parts.length + ' symboles du plus haut au plus bas' :
      S.kind === 'envers' ? 'Le code, à l\'envers (commence par la fin) :' : 'Le code, dans cet ordre :';
    var showSyms = S.kind === 'list' || S.kind === 'envers';
    var w = Math.min(A.W * 0.6, Math.max(7 * u, title.length * size * 0.5 + u));
    var h = showSyms ? 1.5 * u : 0.85 * u;
    var x = A.W / 2 - w / 2;
    var y = (root.ART ? 0.95 : 0.75) * u;
    c.save();
    if (root.ART) {
      // Un vieux parchemin cloué au mur : ombre franche, bords d'encre, coins vieillis.
      c.fillStyle = 'rgba(0,0,0,0.45)';
      X.round(c, x + 0.12 * u, y + 0.14 * u, w, h, 0.18 * u);
      c.fill();
      X.round(c, x, y, w, h, 0.18 * u);
      var pg = c.createRadialGradient(A.W / 2, y + h / 2, h * 0.2, A.W / 2, y + h / 2, w * 0.6);
      pg.addColorStop(0, '#fff4d0');
      pg.addColorStop(0.7, '#f1dca4');
      pg.addColorStop(1, '#c9a46a');
      c.fillStyle = pg;
      c.fill();
      c.strokeStyle = '#020203';
      c.lineWidth = 0.06 * u;
      c.stroke();
      c.strokeStyle = 'rgba(107,74,46,0.5)';
      c.lineWidth = 0.03 * u;
      X.round(c, x + 0.12 * u, y + 0.12 * u, w - 0.24 * u, h - 0.24 * u, 0.1 * u);
      c.stroke();
      // Les deux clous.
      [x + 0.25 * u, x + w - 0.25 * u].forEach(function (nx) {
        c.fillStyle = '#5a5a66';
        c.beginPath();
        c.arc(nx, y + 0.22 * u, 0.07 * u, 0, Math.PI * 2);
        c.fill();
        c.strokeStyle = '#020203';
        c.lineWidth = 0.025 * u;
        c.stroke();
      });
    } else {
      X.round(c, x, y, w, h, 0.25 * u);
      c.fillStyle = '#fff4c2';
      c.fill();
      c.strokeStyle = '#6b4a2e';
      c.lineWidth = 0.08 * u;
      c.stroke();
    }
    c.restore();
    X.text(c, title, A.W / 2, y + 0.4 * u, size * 0.8, 'center', '#3a2a3a');
    if (showSyms) {
      for (var i = 0; i < parts.length; i++) {
        var sx = A.W / 2 + (i - (parts.length - 1) / 2) * 0.9 * u;
        X.text(c, parts[i].s, sx, y + 1.05 * u, 0.55 * u, 'center', parts[i].color);
      }
    }
  }

  function drawPad(c, u) {
    var p = S.pad;
    var dx = S.shake > 0 ? FX.shake(Math.sin(A.t * 60) * 0.08 * u) : 0;
    c.save();
    c.translate(dx, 0);
    if (root.ART) {
      // Un boîtier en métal brossé vissé au mur.
      c.fillStyle = 'rgba(0,0,0,0.5)';
      X.round(c, p.x + 0.12 * u, p.y + 0.15 * u, p.w, p.h, 0.25 * u);
      c.fill();
      X.round(c, p.x, p.y, p.w, p.h, 0.25 * u);
      c.fillStyle = root.ART.pattern(c, 'metal', 2 * u, A.dpr, false) || '#20202c';
      c.fill();
      c.fillStyle = 'rgba(20,20,34,0.55)';
      c.fill();
      c.strokeStyle = '#020203';
      c.lineWidth = 0.07 * u;
      c.stroke();
      c.strokeStyle = 'rgba(255,255,255,0.18)';
      c.lineWidth = 0.03 * u;
      X.round(c, p.x + 0.07 * u, p.y + 0.07 * u, p.w - 0.14 * u, p.h - 0.14 * u, 0.18 * u);
      c.stroke();
      // Une vis dans chaque coin.
      c.fillStyle = '#9a9aac';
      [[0, 0], [1, 0], [0, 1], [1, 1]].forEach(function (q) {
        c.beginPath();
        c.arc(p.x + 0.1 * u + q[0] * (p.w - 0.2 * u), p.y + 0.1 * u + q[1] * (p.h - 0.2 * u), 0.04 * u, 0, Math.PI * 2);
        c.fill();
      });
    } else {
      X.round(c, p.x, p.y, p.w, p.h, 0.25 * u);
      c.fillStyle = '#20202c';
      c.fill();
      c.strokeStyle = '#8a8aa0';
      c.lineWidth = 0.08 * u;
      c.stroke();
    }
    // L'écran du digicode.
    var sw = p.w - 0.3 * u;
    c.fillStyle = S.wrong > 0 ? '#5a1010' : S.open > 0 ? '#0f4a24' : '#0b2a1a';
    c.fillRect(p.x + 0.15 * u, p.y + 0.15 * u, sw, p.h * 0.17);
    var slots = '';
    for (var i = 0; i < S.code.length; i++) slots += (S.typed[i] || '_') + (i < S.code.length - 1 ? ' ' : '');
    c.restore();
    X.text(c, slots, p.x + dx + p.w / 2, p.y + 0.15 * u + p.h * 0.085, Math.min(0.5 * u, sw / (slots.length * 0.62)), 'center', S.wrong > 0 ? '#ff8a8a' : '#5ff28a');
    for (i = 0; i < KEYS.length; i++) {
      if (!KEYS[i]) continue;
      var r = keyRect(i);
      var hover = A.players.some(function (pl) { return pl.x >= r.x && pl.x <= r.x + r.w && pl.y >= r.y && pl.y <= r.y + r.h; });
      c.save();
      if (root.ART) {
        // Touche en relief : un socle sombre, le dessus bombé un peu plus haut.
        var lift = hover ? 0.02 * u : 0.07 * u;
        X.round(c, r.x + dx, r.y + 0.07 * u, r.w, r.h, 0.12 * u);
        c.fillStyle = '#020203';
        c.fill();
        X.round(c, r.x + dx, r.y + 0.07 * u - lift, r.w, r.h, 0.12 * u);
        var kg = c.createLinearGradient(0, r.y - lift, 0, r.y + r.h);
        kg.addColorStop(0, hover ? '#fff1a0' : '#5a5a70');
        kg.addColorStop(1, hover ? '#ffc400' : '#30303e');
        c.fillStyle = kg;
        c.fill();
        c.strokeStyle = '#020203';
        c.lineWidth = 0.04 * u;
        c.stroke();
      } else {
        X.round(c, r.x + dx, r.y, r.w, r.h, 0.12 * u);
        c.fillStyle = hover ? '#ffd426' : '#3a3a4c';
        c.fill();
        c.strokeStyle = '#020203';
        c.lineWidth = 0.04 * u;
        c.stroke();
      }
      c.restore();
      X.text(c, KEYS[i], r.x + dx + r.w / 2, r.y + r.h / 2, Math.min(r.h * 0.6, 0.45 * u), 'center', hover ? '#020203' : '#ffffff');
    }
  }
})(this);
