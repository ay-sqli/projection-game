// Petit jeu « Bille à guider » : chaque joueur a une bille qui roule sur les vraies formes. Elle
// prend de la vitesse dans les pentes, rebondit sur les trampolines, glisse sur la glace. ◀ ▶ pour
// pousser, Tir pour freiner, Saut pour un petit bond. Le premier qui met sa bille dans le panier gagne
// la manche ; les étoiles en chemin rapportent des points. Écrit en ES5.
(function (root) {
  'use strict';

  var ARCADE = root.ARCADE;
  if (!ARCADE) return;
  var X = ARCADE.kit;
  var A = X.A;
  var WORLD = X.WORLD;

  var S = { lay: null, stars: [], balls: {}, done: 0, first: null, level: 0 };

  function ballOf(p) {
    var b = S.balls[p.src];
    if (!b && S.lay) {
      b = S.balls[p.src] = makeBall(p);
    }
    return b;
  }

  function makeBall(p) {
    var u = A.u;
    var off = ((p.n - 1) % 4 - 1.5) * 0.35 * u;
    return {
      x: S.lay.start.x + off, y: S.lay.start.y - 0.05 * u, vx: 0, vy: 0, w: 0.56 * u, h: 0.56 * u,
      onGround: false, floor: null, rot: 0, done: false, trail: []
    };
  }

  ARCADE.add('bille', {
    duration: 120,
    start: function () {
      S.level++;
      S.lay = WORLD.layout(A.world, S.level);
      S.balls = {};
      S.done = 0;
      S.first = null;
      S.stars = S.lay ? S.lay.coins.map(function (c) { return { x: c.x, y: c.y, got: false }; }) : [];
      A.players.forEach(function (p) { ballOf(p); });
    },
    join: function (A, p) {
      ballOf(p);
    },
    leave: function (A, p) {
      delete S.balls[p.src];
    },
    press: function (A, p, bit) {
      var b = ballOf(p);
      if (!b || b.done) return;
      if (bit === X.KEY.JUMP && b.onGround) {
        b.vy = -0.62 * X.K.JUMP_V * A.u;
        b.onGround = false;
        b.floor = null;
        X.Sound.play('jump');
      }
    },
    update: function (A, dt) {
      if (!dt || !S.lay) return;
      var u = A.u;
      var list = A.players.map(function (p) { return { p: p, b: ballOf(p) }; }).filter(function (o) { return o.b; });
      var n = Math.max(1, Math.ceil(dt / 0.008));
      var sdt = dt / n;
      for (var step = 0; step < n; step++) {
        for (var i = 0; i < list.length; i++) stepBall(list[i].p, list[i].b, sdt, u);
        // Les billes se cognent entre elles.
        for (i = 0; i < list.length; i++) {
          for (var k = i + 1; k < list.length; k++) {
            var a = list[i].b;
            var c = list[k].b;
            var dx = c.x - a.x;
            var dy = c.y - a.y;
            var d = Math.sqrt(dx * dx + dy * dy);
            var min = (a.w + c.w) / 2;
            if (d > 0 && d < min) {
              var push = (min - d) / 2;
              a.x -= (dx / d) * push;
              c.x += (dx / d) * push;
              var rv = (c.vx - a.vx) * (dx / d);
              if (rv < 0) {
                a.vx += rv * (dx / d);
                c.vx -= rv * (dx / d);
              }
            }
          }
        }
      }
      for (i = 0; i < list.length; i++) {
        var o = list[i];
        var bb = o.b;
        // Étoiles.
        for (var s = 0; s < S.stars.length; s++) {
          var st = S.stars[s];
          if (!st.got && Math.abs(st.x - bb.x) < 0.5 * u && Math.abs(st.y - (bb.y - bb.h / 2)) < 0.55 * u) {
            st.got = true;
            o.p.pts += 5;
            X.Sound.play('coin');
            X.sparks(st.x, st.y, '#ffe066', 8);
          }
        }
        // Panier.
        var g = S.lay.goal;
        if (!bb.done && Math.abs(bb.x - g.x) < 0.55 * u && Math.abs(bb.y - g.y) < 0.7 * u) {
          bb.done = true;
          S.done++;
          var pts = S.done === 1 ? 30 : Math.max(5, 20 - 5 * S.done);
          o.p.pts += pts;
          X.Sound.play(S.done === 1 ? 'win' : 'chime');
          X.sparks(g.x, g.y - 0.6 * u, o.p.color, 24);
          X.toast('Joueur ' + o.p.n + ' : dans le panier ! +' + pts, o.p.color);
          if (S.done === 1) S.first = o.p;
        }
      }
      if (S.done && (S.done >= list.length || S.first)) {
        if (S.done >= list.length) X.finish('Toutes les billes sont au panier !');
        else if (!S.wait) S.wait = 5;
      }
      if (S.wait) {
        S.wait -= dt;
        if (S.wait <= 0) {
          S.wait = 0;
          X.finish('Joueur ' + S.first.n + ' gagne la manche !', '', S.first);
        }
      }
    },
    timeUp: function () {
      X.finish('Temps écoulé !');
    },
    draw: function (c, A, u) {
      // Un ciel de jour qui défile ; les formes gardent la matière choisie pour le jeu
      // (herbe, terre, pierre, bois, glace…), dessinée comme dans le jeu de plateforme.
      if (root.ART) {
        root.ART.backdrop(c, A, 'ciel');
      } else {
        var g = c.createLinearGradient(0, 0, 0, A.H);
        g.addColorStop(0, '#173a5e');
        g.addColorStop(1, '#0b1626');
        c.fillStyle = g;
        c.fillRect(0, 0, A.W, A.H);
      }
      X.drawShapes(c, {
        art: 'auto',
        fill: function (pc) { return WORLD.MATERIAL_COLORS && WORLD.MATERIAL_COLORS[pc.mat] ? shade(WORLD.MATERIAL_COLORS[pc.mat]) : '#2d4e6e'; },
        stroke: function (pc) { return WORLD.HAZARD[pc.mat] ? '#ff8a3d' : '#7fd7ff'; },
        width: 0.07 * u, glow: 10
      });
      if (!S.lay) return;
      for (var i = 0; i < S.stars.length; i++) {
        var st = S.stars[i];
        if (!st.got) X.K.star(c, st.x, st.y + Math.sin(A.t * 3 + i) * 0.05 * u, 0.22 * u, '#ffe066');
      }
      drawBasket(c, S.lay.goal, u);
      // Départ.
      c.strokeStyle = 'rgba(255,255,255,0.4)';
      c.lineWidth = 0.05 * u;
      c.beginPath();
      c.arc(S.lay.start.x, S.lay.start.y - 0.3 * u, 0.5 * u, 0, Math.PI * 2);
      c.stroke();
      A.players.forEach(function (p) {
        var b = S.balls[p.src];
        if (b) drawBall(c, b, p, u);
      });
    },
    hudLine: function () {
      return S.lay ? '⭐ ' + S.stars.filter(function (s) { return !s.got; }).length : 'Pose des formes pour jouer';
    },
    padMsg: function () {
      return '◀ ▶ pour pousser ta bille, Saut pour un bond, Frein pour ralentir.';
    }
  });

  function shade(hex) {
    // Couleur de la matière, assombrie.
    var n = parseInt(hex.slice(1), 16);
    var r = (n >> 16) & 255;
    var gg = (n >> 8) & 255;
    var b = n & 255;
    return 'rgb(' + Math.round(r * 0.45) + ',' + Math.round(gg * 0.45) + ',' + Math.round(b * 0.5) + ')';
  }

  function stepBall(p, b, dt, u) {
    if (b.done) {
      // Dans le panier : elle tourne doucement en attendant.
      b.rot += dt * 2;
      return;
    }
    var m = p.mask;
    var push = ((m & X.KEY.RIGHT) ? 1 : 0) - ((m & X.KEY.LEFT) ? 1 : 0);
    b.vx += push * (b.onGround ? 9 : 4) * u * dt;
    if (b.onGround && b.floor) {
      var f = b.floor;
      var s = (f.by - f.ay) / Math.max(1e-6, f.bx - f.ax);
      // Dans une pente, la bille prend de la vitesse (5/7 de la gravité pour une bille qui roule).
      b.vx += 32 * u * (5 / 7) * (s / (1 + s * s)) * dt;
      var mat = f.piece ? f.piece.mat : '';
      var fric = mat === 'glace' ? 0.05 : (m & (X.KEY.FIRE | X.KEY.DOWN)) ? 4 : 0.6; // Frein, ou stick vers le bas
      b.vx -= b.vx * Math.min(1, fric * dt);
    }
    var max = 14 * u;
    b.vx = Math.max(-max, Math.min(max, b.vx));
    var wasAir = !b.onGround;
    var vxBefore = b.vx;
    var ev = WORLD.moveBody(A.world, b, dt, 1);
    if (ev.wall || ev.edge) {
      // Rebond contre un mur.
      b.vx = -vxBefore * 0.5;
      if (Math.abs(vxBefore) > 4 * u) X.Sound.tone('triangle', 400, 300, 0.05, 0.05);
    }
    if (ev.landed && wasAir) {
      if (b.floor && b.floor.piece && b.floor.piece.mat === 'trampo') {
        b.vy = -1.15 * X.K.JUMP_V * u;
        b.onGround = false;
        b.floor = null;
        X.Sound.play('boing');
      } else if (b.lastVy > 9 * u) {
        // Petit rebond après une grande chute.
        b.vy = -b.lastVy * 0.3;
        b.onGround = false;
        b.floor = null;
        X.Sound.tone('triangle', 300, 200, 0.06, 0.07);
      }
    }
    b.lastVy = b.vy;
    b.rot += (b.vx / (b.w / 2)) * dt;
    var hz = WORLD.hazardAt(A.world, b.x, b.y - 0.1 * u);
    if (hz || b.y - b.h > A.H + 0.3 * u) {
      X.sparks(b.x, Math.min(b.y, A.H), hz === 'lave' ? '#ff8a3d' : '#9fd8ff', 12);
      X.Sound.play(hz === 'lave' ? 'burn' : 'splash');
      var fresh = makeBall(p);
      b.x = fresh.x;
      b.y = fresh.y;
      b.vx = 0;
      b.vy = 0;
      b.onGround = false;
      b.floor = null;
    }
    if (A.t - (b.trailT || 0) > 0.03) {
      b.trailT = A.t;
      b.trail.push([b.x, b.y - b.h / 2]);
      if (b.trail.length > 14) b.trail.shift();
    }
  }

  function drawBall(c, b, p, u) {
    var r = b.w / 2;
    for (var i = 0; i < b.trail.length; i++) {
      c.globalAlpha = (i / b.trail.length) * 0.35;
      c.fillStyle = p.color;
      c.beginPath();
      c.arc(b.trail[i][0], b.trail[i][1], r * (0.4 + (0.6 * i) / b.trail.length), 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;
    var cx = b.x;
    var cy = b.y - r;
    if (root.ART) {
      root.ART.marble(c, cx, cy, r, p.color, b.rot);
      X.text(c, String(p.n), cx, cy - r - 0.25 * u, 0.26 * u, 'center', p.color);
      return;
    }
    var g = c.createRadialGradient(cx - r * 0.35, cy - r * 0.35, r * 0.1, cx, cy, r);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.35, p.color);
    g.addColorStop(1, '#1a1a22');
    c.fillStyle = g;
    c.beginPath();
    c.arc(cx, cy, r, 0, Math.PI * 2);
    c.fill();
    // Un trait qui tourne : on voit la bille rouler.
    c.strokeStyle = 'rgba(255,255,255,0.6)';
    c.lineWidth = Math.max(1, 0.04 * u);
    c.beginPath();
    c.arc(cx, cy, r * 0.65, b.rot, b.rot + 1.2);
    c.stroke();
    X.text(c, String(p.n), cx, cy - r - 0.25 * u, 0.26 * u, 'center', p.color);
  }

  function drawBasket(c, g, u) {
    var x = g.x;
    var y = g.y;
    var w = 0.9 * u;
    c.save();
    c.strokeStyle = '#ff9a3d';
    c.lineWidth = 0.1 * u;
    c.beginPath();
    c.ellipse ? c.ellipse(x, y - 0.75 * u, w / 2, 0.14 * u, 0, 0, Math.PI * 2) : c.arc(x, y - 0.75 * u, w / 2, 0, Math.PI * 2);
    c.stroke();
    // Filet.
    c.strokeStyle = 'rgba(255,255,255,0.7)';
    c.lineWidth = Math.max(1, 0.03 * u);
    for (var i = 0; i <= 4; i++) {
      var tx = x - w / 2 + (i * w) / 4;
      c.beginPath();
      c.moveTo(tx, y - 0.75 * u);
      c.lineTo(x - w * 0.3 + (i * w * 0.6) / 4, y);
      c.stroke();
    }
    var glow = c.createRadialGradient(x, y - 0.5 * u, 0, x, y - 0.5 * u, 1.4 * u);
    glow.addColorStop(0, 'rgba(255,200,90,' + (0.25 + 0.1 * Math.sin(A.t * 4)).toFixed(2) + ')');
    glow.addColorStop(1, 'rgba(255,200,90,0)');
    c.fillStyle = glow;
    c.fillRect(x - 1.4 * u, y - 1.9 * u, 2.8 * u, 2.8 * u);
    c.restore();
  }
})(this);
