// Petit jeu « Guerre des couleurs » : chaque joueur fait rouler une bille qui peint de sa couleur
// le dessus des meubles qu'elle touche. On peut repeindre ce qu'un autre a peint. Des pots de
// peinture apparaissent : les attraper éclabousse tout autour. À la fin du temps, la couleur qui
// couvre le plus de surface gagne. ◀ ▶ pour rouler, Saut pour bondir, Frein pour ralentir. ES5.
(function (root) {
  'use strict';

  var ARCADE = root.ARCADE;
  if (!ARCADE) return;
  var X = ARCADE.kit;
  var A = X.A;
  var WORLD = X.WORLD;

  var S = { tiles: [], balls: {}, pots: [], potT: 0, splats: [] };

  // Petits morceaux de surface à peindre, posés le long de tous les sols.
  function buildTiles() {
    var u = A.u;
    var out = [];
    var step = 0.32 * u;
    A.world.floors.forEach(function (f) {
      var dx = f.bx - f.ax;
      var dy = f.by - f.ay;
      var len = Math.sqrt(dx * dx + dy * dy);
      if (len < step) return;
      var n = Math.floor(len / step);
      for (var i = 0; i < n; i++) {
        var t = (i + 0.5) / n;
        var x = f.ax + dx * t;
        var y = f.ay + dy * t;
        if (x < 0 || x > A.W || y < 0 || y > A.H + 0.2 * u) continue;
        out.push({ x: x, y: y, ux: dx / len, uy: dy / len, half: len / n / 2, owner: 0 });
      }
    });
    return out;
  }

  function ballOf(p) {
    var b = S.balls[p.src];
    if (!b) b = S.balls[p.src] = drop(p, {});
    return b;
  }

  // Pose la bille au-dessus d'un sol libre, loin des autres.
  function drop(p, b) {
    var u = A.u;
    var spots = X.spots(1.2 * u);
    var others = [];
    for (var k in S.balls) if (S.balls[k] !== b) others.push(S.balls[k]);
    var best = null;
    var bestD = -1;
    for (var i = 0; i < spots.length; i++) {
      var d = Infinity;
      for (var j = 0; j < others.length; j++) d = Math.min(d, Math.abs(others[j].x - spots[i].x) + Math.abs(others[j].y - spots[i].y));
      d += Math.random() * u;
      if (d > bestD) {
        bestD = d;
        best = spots[i];
      }
    }
    b.x = best ? best.x : A.W / 2;
    b.y = best ? best.y - 0.5 * u : A.H / 3;
    b.vx = 0;
    b.vy = 0;
    b.w = 0.56 * u;
    b.h = 0.56 * u;
    b.onGround = false;
    b.floor = null;
    b.rot = 0;
    return b;
  }

  function paint(p, x, y, radius) {
    var gained = 0;
    for (var i = 0; i < S.tiles.length; i++) {
      var t = S.tiles[i];
      if (t.owner === p.n) continue;
      if (Math.abs(t.x - x) < radius && Math.abs(t.y - y) < radius * 0.8) {
        t.owner = p.n;
        gained++;
      }
    }
    return gained;
  }

  function counts() {
    var c = [0, 0, 0, 0, 0];
    for (var i = 0; i < S.tiles.length; i++) c[S.tiles[i].owner]++;
    return c;
  }

  function stepBall(p, b, dt) {
    var u = A.u;
    var m = p.mask;
    var push = ((m & X.KEY.RIGHT) ? 1 : 0) - ((m & X.KEY.LEFT) ? 1 : 0);
    b.vx += push * (b.onGround ? 10 : 5) * u * dt;
    if (b.onGround && b.floor) {
      var f = b.floor;
      var s = (f.by - f.ay) / Math.max(1e-6, f.bx - f.ax);
      b.vx += 32 * u * (5 / 7) * (s / (1 + s * s)) * dt;
      var fric = f.piece && f.piece.mat === 'glace' ? 0.05 : (m & (X.KEY.FIRE | X.KEY.DOWN)) ? 5 : 0.7; // Frein, ou stick vers le bas
      b.vx -= b.vx * Math.min(1, fric * dt);
    }
    b.vx = Math.max(-13 * u, Math.min(13 * u, b.vx));
    var vxBefore = b.vx;
    var wasAir = !b.onGround;
    var ev = WORLD.moveBody(A.world, b, dt, 1);
    if (ev.wall || ev.edge) b.vx = -vxBefore * 0.5;
    if (ev.landed && wasAir && b.floor && b.floor.piece && b.floor.piece.mat === 'trampo') {
      b.vy = -1.15 * X.K.JUMP_V * u;
      b.onGround = false;
      b.floor = null;
      X.Sound.play('boing');
    }
    if (ev.landed && wasAir) {
      // Atterrissage : une grosse tache.
      if (paint(p, b.x, b.y, 0.7 * u)) S.splats.push({ x: b.x, y: b.y, color: p.color, t: 0.5 });
    }
    b.rot += (b.vx / (b.w / 2)) * dt;
    if (b.onGround) paint(p, b.x, b.y, 0.3 * u);
    var hz = WORLD.hazardAt(A.world, b.x, b.y - 0.1 * u);
    if (hz || b.y - b.h > A.H + 0.3 * u) {
      X.Sound.play(hz === 'lave' ? 'burn' : 'splash');
      drop(p, b);
    }
    // Pots de peinture.
    for (var i = S.pots.length - 1; i >= 0; i--) {
      var pot = S.pots[i];
      if (Math.abs(pot.x - b.x) < 0.55 * u && Math.abs(pot.y - (b.y - b.h / 2)) < 0.65 * u) {
        S.pots.splice(i, 1);
        var n = paint(p, pot.x, pot.y, 2.2 * u);
        X.Sound.play('splash');
        X.sparks(pot.x, pot.y, p.color, 30);
        X.toast('J' + p.n + ' : SPLASH ! +' + n, p.color);
      }
    }
  }

  ARCADE.add('couleurs', {
    duration: 90,
    start: function () {
      S.tiles = buildTiles();
      S.balls = {};
      S.pots = [];
      S.potT = 6;
      S.splats = [];
      A.players.forEach(function (p) { ballOf(p); });
    },
    join: function (A, p) {
      ballOf(p);
    },
    leave: function (A, p) {
      delete S.balls[p.src];
      S.tiles.forEach(function (t) { if (t.owner === p.n) t.owner = 0; });
    },
    press: function (A, p, bit) {
      var b = ballOf(p);
      if (bit === X.KEY.JUMP && b.onGround) {
        b.vy = -0.7 * X.K.JUMP_V * A.u;
        b.onGround = false;
        b.floor = null;
        X.Sound.play('jump');
      }
    },
    update: function (A, dt) {
      var i;
      for (i = 0; i < S.splats.length; i++) S.splats[i].t -= dt;
      S.splats = S.splats.filter(function (s) { return s.t > 0; });
      if (!dt) return;
      var n = Math.max(1, Math.ceil(dt / 0.01));
      for (var k = 0; k < n; k++) {
        for (i = 0; i < A.players.length; i++) stepBall(A.players[i], ballOf(A.players[i]), dt / n);
      }
      // Les points : la surface couverte, en pourcentage.
      var c = counts();
      var total = Math.max(1, S.tiles.length);
      A.players.forEach(function (p) { p.pts = Math.round((c[p.n] / total) * 100); });
      S.potT -= dt;
      if (S.potT <= 0) {
        S.potT = 7 + Math.random() * 5;
        var spots = X.spots(1.5 * A.u);
        if (spots.length && S.pots.length < 2) {
          var sp = spots[Math.floor(Math.random() * spots.length)];
          S.pots.push({ x: sp.x, y: sp.y - 0.45 * A.u, t: 0 });
        }
      }
      for (i = 0; i < S.pots.length; i++) S.pots[i].t += dt;
    },
    timeUp: function () {
      var best = A.players.slice().sort(function (a, b) { return b.pts - a.pts; });
      if (best.length > 1 && best[0].pts > best[1].pts) X.finish('Joueur ' + best[0].n + ' a tout repeint !', best[0].pts + ' % des meubles à sa couleur');
      else X.finish('Temps écoulé !', best.length ? best[0].pts + ' % de surface peinte' : '');
    },
    draw: function (c, A, u) {
      // Un hangar en béton taché de peinture ; les meubles sont des blocs de béton à repeindre.
      if (root.ART) {
        root.ART.backdrop(c, A, 'hangar');
      } else {
        var g = c.createLinearGradient(0, 0, 0, A.H);
        g.addColorStop(0, '#191932');
        g.addColorStop(1, '#0b0b18');
        c.fillStyle = g;
        c.fillRect(0, 0, A.W, A.H);
      }
      X.drawShapes(c, { art: 'beton', fill: '#2a2a44', stroke: '#4a4a6a', width: 0.05 * u });
      // La peinture, en bandes épaisses sur le dessus des meubles.
      c.save();
      c.lineCap = 'round';
      c.lineWidth = 0.22 * u;
      for (var i = 0; i < S.tiles.length; i++) {
        var t = S.tiles[i];
        c.strokeStyle = t.owner ? A.COLORS[t.owner - 1] : 'rgba(255,255,255,0.18)';
        c.beginPath();
        c.moveTo(t.x - t.ux * t.half, t.y - t.uy * t.half - 0.06 * u);
        c.lineTo(t.x + t.ux * t.half, t.y + t.uy * t.half - 0.06 * u);
        c.stroke();
      }
      c.restore();
      for (i = 0; i < S.splats.length; i++) {
        var s = S.splats[i];
        c.globalAlpha = s.t / 0.5;
        c.fillStyle = s.color;
        for (var k = 0; k < 6; k++) {
          var a = k * 1.05 + s.x;
          c.beginPath();
          c.arc(s.x + Math.cos(a) * (1 - s.t) * 1.4 * u, s.y - 0.2 * u + Math.sin(a) * (1 - s.t) * 0.6 * u, 0.1 * u, 0, Math.PI * 2);
          c.fill();
        }
      }
      c.globalAlpha = 1;
      for (i = 0; i < S.pots.length; i++) drawPot(c, S.pots[i], u);
      A.players.forEach(function (p) {
        var b = S.balls[p.src];
        if (b) drawBall(c, b, p, u);
      });
    },
    drawTop: function (c, A, u) {
      // Barre de répartition des couleurs.
      var cnt = counts();
      var total = Math.max(1, S.tiles.length);
      var x = A.W * 0.25;
      var w = A.W * 0.5;
      var y = 0.95 * u;
      c.fillStyle = 'rgba(255,255,255,0.15)';
      c.fillRect(x, y, w, 0.22 * u);
      var at = x;
      for (var n = 1; n <= 4; n++) {
        var part = (cnt[n] / total) * w;
        if (!part) continue;
        c.fillStyle = A.COLORS[n - 1];
        c.fillRect(at, y, part, 0.22 * u);
        at += part;
      }
    },
    hudLine: function () {
      return '';
    },
    padMsg: function () {
      return '◀ ▶ pour rouler et peindre, Saut pour bondir. Attrape les pots de peinture !';
    }
  });

  function drawPot(c, pot, u) {
    var x = pot.x;
    var y = pot.y + Math.sin(pot.t * 3) * 0.06 * u;
    var hue = Math.round((pot.t * 120) % 360);
    if (root.ART) {
      drawPaintCan(c, x, y, hue, u);
      return;
    }
    c.save();
    c.shadowColor = 'hsl(' + hue + ',90%,60%)';
    c.shadowBlur = 18;
    c.fillStyle = '#e8e8f0';
    c.fillRect(x - 0.28 * u, y - 0.3 * u, 0.56 * u, 0.6 * u);
    c.shadowBlur = 0;
    c.fillStyle = 'hsl(' + hue + ',90%,60%)';
    c.fillRect(x - 0.28 * u, y - 0.3 * u, 0.56 * u, 0.2 * u);
    c.strokeStyle = '#020203';
    c.lineWidth = 0.05 * u;
    c.strokeRect(x - 0.28 * u, y - 0.3 * u, 0.56 * u, 0.6 * u);
    c.restore();
  }

  // Un pot de peinture en métal : couvercle, anse, étiquette, la peinture qui déborde et coule.
  function drawPaintCan(c, x, y, hue, u) {
    var col = 'hsl(' + hue + ',90%,58%)';
    var w = 0.56 * u;
    var h = 0.6 * u;
    var x0 = x - w / 2;
    var y0 = y - h / 2;
    c.save();
    c.shadowColor = col;
    c.shadowBlur = 20;
    var g = c.createLinearGradient(x0, 0, x0 + w, 0);
    g.addColorStop(0, '#8a93a3');
    g.addColorStop(0.35, '#eef2f8');
    g.addColorStop(1, '#6a7383');
    c.fillStyle = g;
    c.fillRect(x0, y0, w, h);
    c.shadowBlur = 0;
    // L'étiquette.
    c.fillStyle = col;
    c.fillRect(x0, y0 + h * 0.3, w, h * 0.42);
    c.fillStyle = 'rgba(255,255,255,0.85)';
    c.beginPath();
    c.arc(x, y0 + h * 0.51, h * 0.12, 0, Math.PI * 2);
    c.fill();
    // La peinture qui coule du bord.
    c.fillStyle = col;
    c.beginPath();
    if (c.ellipse) c.ellipse(x, y0, w / 2, 0.08 * u, 0, 0, Math.PI * 2);
    c.fill();
    c.fillRect(x0 + w * 0.15, y0, 0.07 * u, h * 0.28);
    c.beginPath();
    c.arc(x0 + w * 0.15 + 0.035 * u, y0 + h * 0.28, 0.035 * u, 0, Math.PI * 2);
    c.fill();
    c.fillRect(x0 + w * 0.7, y0, 0.06 * u, h * 0.18);
    c.strokeStyle = '#020203';
    c.lineWidth = Math.max(1.2, 0.04 * u);
    c.strokeRect(x0, y0, w, h);
    c.beginPath();
    if (c.ellipse) c.ellipse(x, y0, w / 2, 0.08 * u, 0, 0, Math.PI * 2);
    c.stroke();
    // L'anse.
    c.beginPath();
    c.arc(x, y0, w * 0.45, Math.PI * 1.1, Math.PI * 1.9);
    c.stroke();
    c.restore();
  }

  function drawBall(c, b, p, u) {
    var r = b.w / 2;
    var cx = b.x;
    var cy = b.y - r;
    if (root.ART) {
      root.ART.marble(c, cx, cy, r, p.color, b.rot);
      X.text(c, String(p.n), cx, cy - r - 0.25 * u, 0.26 * u, 'center', p.color);
      return;
    }
    var g = c.createRadialGradient(cx - r * 0.35, cy - r * 0.35, r * 0.1, cx, cy, r);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.4, p.color);
    g.addColorStop(1, '#1a1a22');
    c.fillStyle = g;
    c.beginPath();
    c.arc(cx, cy, r, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.6)';
    c.lineWidth = Math.max(1, 0.04 * u);
    c.beginPath();
    c.arc(cx, cy, r * 0.65, b.rot, b.rot + 1.2);
    c.stroke();
    X.text(c, String(p.n), cx, cy - r - 0.25 * u, 0.26 * u, 'center', p.color);
  }
})(this);
