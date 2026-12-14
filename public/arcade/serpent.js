// Petit jeu « Serpent de lumière » : chaque joueur guide un serpent lumineux qui glisse sans
// s'arrêter. ◀ ▶ pour tourner, Turbo pour filer (il raccourcit un peu), Saut pour bondir par-dessus
// un serpent. Les étincelles naissent sur le bord des meubles : en manger fait grandir. Toucher le
// corps d'un serpent (ou le sien) fait exploser la tête : on repart petit, et le propriétaire du corps
// marque des points. Les meubles font rebondir. Écrit en ES5.
(function (root) {
  'use strict';

  var ARCADE = root.ARCADE;
  if (!ARCADE) return;
  var X = ARCADE.kit;
  var A = X.A;
  var WORLD = X.WORLD;

  var S = { snakes: {}, food: [], foodT: 0 };
  var BASE = 3; // longueur de départ, en unités

  function snakeOf(p) {
    var s = S.snakes[p.src];
    if (!s) s = S.snakes[p.src] = spawn(p, null);
    return s;
  }

  function heads() {
    var out = [];
    for (var k in S.snakes) if (S.snakes[k].pts.length) out.push({ x: S.snakes[k].pts[0][0], y: S.snakes[k].pts[0][1] });
    return out;
  }

  function spawn(p, old) {
    var u = A.u;
    var at = X.freeSpot(1.5 * u, heads(), 3 * u);
    var s = old || {};
    s.pts = [[at.x, at.y]];
    s.dir = Math.atan2(A.H / 2 - at.y, A.W / 2 - at.x);
    s.len = BASE * u;
    s.dead = 0;
    s.inv = 2;
    s.hop = 0;
    s.hopCd = 0;
    return s;
  }

  // Une étincelle sur le dessus d'un meuble (ou au hasard dans le vide s'il n'y en a pas).
  function addFood() {
    var u = A.u;
    var gold = Math.random() < 0.12;
    var pcs = A.world.pieces.filter(function (pc) { return pc.tops && pc.tops.length; });
    for (var tries = 0; tries < 12; tries++) {
      var x;
      var y;
      if (pcs.length && Math.random() < 0.75) {
        var pc = pcs[Math.floor(Math.random() * pcs.length)];
        var ch = pc.tops[Math.floor(Math.random() * pc.tops.length)];
        if (ch.length < 2) continue;
        var k = Math.floor(Math.random() * (ch.length - 1));
        var f = Math.random();
        x = ch[k][0] + (ch[k + 1][0] - ch[k][0]) * f;
        y = ch[k][1] + (ch[k + 1][1] - ch[k][1]) * f - 0.45 * u;
      } else {
        var sp = X.freeSpot(u);
        x = sp.x;
        y = sp.y;
      }
      if (x < 0.5 * u || x > A.W - 0.5 * u || y < 1.2 * u || y > A.H - 0.4 * u) continue;
      if (WORLD.insideSolid(A.world, x, y)) continue;
      S.food.push({ x: x, y: y, gold: gold, t: 0 });
      return;
    }
  }

  // Distance d'un point au segment [a, b].
  function segDist(px, py, a, b) {
    var q = X.phys.closest({ ax: a[0], ay: a[1], bx: b[0], by: b[1] }, px, py);
    var dx = px - q.x;
    var dy = py - q.y;
    return Math.sqrt(dx * dx + dy * dy);
  }

  function crash(p, s, by, why) {
    var u = A.u;
    var h = s.pts[0];
    X.sparks(h[0], h[1], p.color, 26);
    X.Sound.play('slam');
    // Le corps se transforme en étincelles à manger.
    for (var i = 6; i < s.pts.length; i += 6) S.food.push({ x: s.pts[i][0], y: s.pts[i][1], gold: false, t: 0, crumb: true });
    if (by && by !== p) {
      by.pts += 5;
      X.toast('J' + by.n + ' coupe J' + p.n + ' ! +5', by.color);
    } else {
      X.toast(why || 'J' + p.n + ' s\'est mordu la queue !', p.color);
    }
    s.pts = [];
    s.dead = 1.5;
    s.len = BASE * u;
  }

  function stepSnake(p, s, dt) {
    var u = A.u;
    if (s.dead > 0) {
      s.dead -= dt;
      if (s.dead <= 0) spawn(p, s);
      return;
    }
    s.inv = Math.max(0, s.inv - dt);
    s.hop = Math.max(0, s.hop - dt);
    s.hopCd = Math.max(0, s.hopCd - dt);
    var m = p.mask;
    var turn = ((m & X.KEY.RIGHT) ? 1 : 0) - ((m & X.KEY.LEFT) ? 1 : 0);
    s.dir += turn * 3.3 * dt;
    var turbo = (m & X.KEY.FIRE) && s.len > BASE * u * 1.2;
    var speed = (turbo ? 7.5 : 4.2) * u;
    if (turbo) s.len -= 0.5 * u * dt;
    var h = s.pts[0];
    var nx = h[0] + Math.cos(s.dir) * speed * dt;
    var ny = h[1] + Math.sin(s.dir) * speed * dt;
    // Rebond sur les bords du cadre.
    if (nx < 0.3 * u || nx > A.W - 0.3 * u) {
      s.dir = Math.PI - s.dir;
      nx = Math.max(0.3 * u, Math.min(A.W - 0.3 * u, nx));
    }
    if (ny < 0.3 * u || ny > A.H - 0.3 * u) {
      s.dir = -s.dir;
      ny = Math.max(0.3 * u, Math.min(A.H - 0.3 * u, ny));
    }
    // Rebond sur les meubles : on repart en tournant.
    if (WORLD.insideSolid(A.world, nx, ny) && !s.hop) {
      s.dir += Math.PI * (0.55 + Math.random() * 0.3) * (turn || 1);
      X.Sound.tone('triangle', 500, 300, 0.05, 0.05);
      return;
    }
    if (WORLD.inHazard(A.world, nx, ny) && !s.hop && !s.inv) {
      crash(p, s, null, 'J' + p.n + ' tombe dans un piège !');
      return;
    }
    s.pts.unshift([nx, ny]);
    // Raccourcir la queue à la bonne longueur.
    var total = 0;
    for (var i = 1; i < s.pts.length; i++) {
      var dx = s.pts[i][0] - s.pts[i - 1][0];
      var dy = s.pts[i][1] - s.pts[i - 1][1];
      total += Math.sqrt(dx * dx + dy * dy);
      if (total > s.len) {
        s.pts.length = i + 1;
        break;
      }
    }
    // Manger.
    for (var f = S.food.length - 1; f >= 0; f--) {
      var fd = S.food[f];
      if (Math.abs(fd.x - nx) < 0.45 * u && Math.abs(fd.y - ny) < 0.45 * u) {
        S.food.splice(f, 1);
        s.len += (fd.gold ? 1.6 : fd.crumb ? 0.3 : 0.6) * u;
        p.pts += fd.gold ? 5 : 1;
        X.Sound.play(fd.gold ? 'chime' : 'coin');
        X.sparks(fd.x, fd.y, fd.gold ? '#ffe066' : p.color, fd.gold ? 14 : 6);
      }
    }
  }

  function collisions(list) {
    var u = A.u;
    for (var i = 0; i < list.length; i++) {
      var a = list[i];
      if (a.s.dead > 0 || a.s.inv > 0 || a.s.hop > 0 || !a.s.pts.length) continue;
      var h = a.s.pts[0];
      for (var k = 0; k < list.length; k++) {
        var b = list[k];
        if (b.s.dead > 0) continue;
        var pts = b.s.pts;
        var from = b === a ? 14 : 1; // sa propre tête ne compte pas
        var hit = false;
        for (var j = from; j < pts.length - 1 && !hit; j++) {
          if (segDist(h[0], h[1], pts[j], pts[j + 1]) < 0.22 * u) hit = true;
        }
        if (hit) {
          crash(a.p, a.s, b.p);
          break;
        }
      }
    }
  }

  ARCADE.add('serpent', {
    duration: 90,
    start: function () {
      S.snakes = {};
      S.food = [];
      S.foodT = 0;
      A.players.forEach(function (p) { snakeOf(p); });
      for (var i = 0; i < 10; i++) addFood();
    },
    join: function (A, p) {
      snakeOf(p);
    },
    leave: function (A, p) {
      delete S.snakes[p.src];
    },
    press: function (A, p, bit) {
      var s = snakeOf(p);
      if (bit === X.KEY.JUMP && !s.dead && s.hopCd <= 0) {
        s.hop = 0.55;
        s.hopCd = 1.6;
        X.Sound.play('jump');
      }
    },
    update: function (A, dt) {
      if (!dt) return;
      var list = A.players.map(function (p) { return { p: p, s: snakeOf(p) }; });
      for (var i = 0; i < list.length; i++) stepSnake(list[i].p, list[i].s, dt);
      collisions(list);
      S.foodT -= dt;
      if (S.foodT <= 0) {
        S.foodT = 0.7;
        if (S.food.length < 14 + A.players.length * 3) addFood();
      }
      for (i = 0; i < S.food.length; i++) S.food[i].t += dt;
    },
    draw: function (c, A, u) {
      c.fillStyle = '#05060f';
      c.fillRect(0, 0, A.W, A.H);
      // Grille discrète, façon écran d'arcade.
      c.strokeStyle = 'rgba(80,110,200,0.12)';
      c.lineWidth = 1;
      c.beginPath();
      for (var gx = 0; gx < A.W; gx += u) {
        c.moveTo(gx, 0);
        c.lineTo(gx, A.H);
      }
      for (var gy = 0; gy < A.H; gy += u) {
        c.moveTo(0, gy);
        c.lineTo(A.W, gy);
      }
      c.stroke();
      // Les meubles : contours néon qui changent doucement de couleur.
      var hue = Math.round((A.t * 25) % 360);
      X.drawShapes(c, {
        fill: '#0d1024',
        stroke: function (pc) { return WORLD.HAZARD[pc.mat] ? '#ff8a3d' : 'hsl(' + hue + ',90%,62%)'; },
        width: 0.08 * u, glow: 14
      });
      for (var i = 0; i < S.food.length; i++) {
        var fd = S.food[i];
        var pulse = 0.8 + 0.2 * Math.sin(fd.t * 6 + i);
        c.save();
        c.shadowColor = fd.gold ? '#ffd426' : '#9fe8ff';
        c.shadowBlur = 12;
        c.fillStyle = fd.gold ? '#ffe066' : fd.crumb ? '#c9d6ff' : '#e9fbff';
        c.beginPath();
        c.arc(fd.x, fd.y, (fd.gold ? 0.2 : fd.crumb ? 0.09 : 0.13) * u * pulse, 0, Math.PI * 2);
        c.fill();
        c.restore();
      }
      A.players.forEach(function (p) {
        var s = S.snakes[p.src];
        if (s && s.pts.length) drawSnake(c, p, s, u);
      });
    },
    hudLine: function () {
      var best = A.players.slice().sort(function (a, b) {
        var la = S.snakes[a.src] ? S.snakes[a.src].len : 0;
        var lb = S.snakes[b.src] ? S.snakes[b.src].len : 0;
        return lb - la;
      })[0];
      return best && S.snakes[best.src] ? 'Le plus long : J' + best.n + ' (' + Math.round(S.snakes[best.src].len / A.u) + ')' : '';
    },
    padMsg: function () {
      return '◀ ▶ pour tourner, Turbo pour foncer, Saut pour passer au-dessus d\'un serpent.';
    }
  });

  function drawSnake(c, p, s, u) {
    var pts = s.pts;
    var lift = s.hop > 0 ? Math.sin((1 - s.hop / 0.55) * Math.PI) * 0.35 * u : 0;
    c.save();
    c.lineCap = 'round';
    c.lineJoin = 'round';
    if (s.inv > 0 && Math.floor(s.inv * 8) % 2) c.globalAlpha = 0.45;
    c.shadowColor = p.color;
    c.shadowBlur = 16;
    c.strokeStyle = p.color;
    c.lineWidth = 0.3 * u;
    c.beginPath();
    for (var i = 0; i < pts.length; i++) {
      var y = pts[i][1] - (i < 10 ? lift * (1 - i / 10) : 0);
      if (i) c.lineTo(pts[i][0], y);
      else c.moveTo(pts[i][0], y);
    }
    c.stroke();
    c.shadowBlur = 0;
    c.strokeStyle = 'rgba(255,255,255,0.55)';
    c.lineWidth = 0.08 * u;
    c.stroke();
    // La tête et ses yeux.
    var h = pts[0];
    var hy = h[1] - lift;
    c.fillStyle = p.color;
    c.beginPath();
    c.arc(h[0], hy, 0.24 * u, 0, Math.PI * 2);
    c.fill();
    for (var e = -1; e <= 1; e += 2) {
      var ex = h[0] + Math.cos(s.dir + e * 0.6) * 0.13 * u;
      var ey = hy + Math.sin(s.dir + e * 0.6) * 0.13 * u;
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.arc(ex, ey, 0.07 * u, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#111';
      c.beginPath();
      c.arc(ex + Math.cos(s.dir) * 0.025 * u, ey + Math.sin(s.dir) * 0.025 * u, 0.035 * u, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
    X.text(c, String(p.n), h[0], hy - 0.5 * u, 0.26 * u, 'center', p.color);
  }
})(this);
