// Petit jeu « Réaction en chaîne » : un distributeur lâche des billes en haut du mur. Elles
// rebondissent sur les vrais meubles. Les joueurs posent des planches (trois chacun) pour les guider
// jusqu'à la cloche. Les étoiles traversées rapportent des points. Trois coups de cloche : niveau
// suivant, avec une cloche ailleurs. Vise et Poser (sur une planche : l'enlever), Tourner pour
// l'incliner. Écrit en ES5.
(function (root) {
  'use strict';

  var ARCADE = root.ARCADE;
  if (!ARCADE) return;
  var X = ARCADE.kit;
  var A = X.A;
  var WORLD = X.WORLD;

  var PER_PLAYER = 3;
  var RINGS = 3;
  var ANGLES = [0, 0.35, 0.7, -0.7, -0.35];
  var S = { planks: [], balls: [], stars: [], drop: null, bell: null, dropT: 0, rings: 0, ringT: 0 };

  function plankLen() {
    return 1.7 * A.u;
  }

  function plankSeg(x, y, ang, owner) {
    var h = plankLen() / 2;
    var cx = Math.cos(ang) * h;
    var cy = Math.sin(ang) * h;
    return { ax: x - cx, ay: y - cy, bx: x + cx, by: y + cy, x: x, y: y, ang: ang, owner: owner, bounce: 0.25 };
  }

  // Le distributeur d'un côté, la cloche de l'autre côté sur un meuble (ou au sol), des étoiles entre.
  function newLevel() {
    var u = A.u;
    var spots = X.spots(0.8 * u).filter(function (s) { return s.y > 2.5 * u && s.x > 1.3 * u && s.x < A.W - 1.3 * u; });
    var left = A.round % 2 === 1;
    var x0 = left ? 0.12 * A.W : 0.88 * A.W;
    S.drop = { x: x0, y: 1.6 * u };
    // La cloche : un endroit loin du distributeur, plutôt sur un meuble.
    var best = null;
    var bestScore = -Infinity;
    spots.forEach(function (s) {
      var away = Math.abs(s.x - x0);
      var onFurniture = s.floor.piece && s.floor.piece.id !== '__sol' ? 2 * u : 0;
      var score = away + onFurniture + Math.random() * 1.5 * u - (s.y < 3 * u ? 5 * u : 0);
      if (away > A.W * 0.35 && score > bestScore) {
        bestScore = score;
        best = s;
      }
    });
    if (best) S.bell = { x: best.x, y: best.y - 0.55 * u, r: 0.5 * u, swing: 0 };
    else S.bell = { x: left ? 0.85 * A.W : 0.15 * A.W, y: A.H - 0.9 * u, r: 0.5 * u, swing: 0 };
    S.planks = [];
    S.balls = [];
    S.rings = 0;
    S.stars = [];
    for (var i = 0; i < 4; i++) {
      var t = (i + 1) / 5;
      var sx = S.drop.x + (S.bell.x - S.drop.x) * t + (Math.random() - 0.5) * 1.5 * u;
      var sy = S.drop.y + (S.bell.y - S.drop.y) * t + (Math.random() - 0.5) * 1.5 * u + u;
      if (WORLD.insideSolid(A.world, sx, sy)) continue;
      S.stars.push({ x: sx, y: Math.max(2.4 * u, Math.min(A.H - u, sy)), got: false, ph: Math.random() * 6 });
    }
    S.dropT = 1;
  }

  function planksOf(p) {
    return S.planks.filter(function (k) { return k.owner === p; });
  }

  function nearPlank(x, y) {
    var best = null;
    var bd = 0.4 * A.u;
    for (var i = 0; i < S.planks.length; i++) {
      var q = X.phys.closest(S.planks[i], x, y);
      var d = Math.sqrt((q.x - x) * (q.x - x) + (q.y - y) * (q.y - y));
      if (d < bd) {
        bd = d;
        best = S.planks[i];
      }
    }
    return best;
  }

  function ring(b) {
    S.rings++;
    S.bell.swing = 1;
    X.Sound.play('chime');
    X.Sound.tone('sine', 1320, 1320, 0.8, 0.12, 0.05);
    X.sparks(S.bell.x, S.bell.y, '#ffe066', 30);
    var who = b.last;
    A.players.forEach(function (p) { p.pts += p === who ? 10 : 3; });
    X.toast((who ? 'Ding ! J' + who.n + ' +10' : 'Ding !') + ' (' + S.rings + '/' + RINGS + ')', who ? who.color : '#ffe066');
    if (S.rings >= RINGS) {
      S.ringT = 1.8;
      X.toast('Niveau ' + A.round + ' réussi !', '#8dffb4');
    }
    b.dead = true;
  }

  ARCADE.add('chaine', {
    duration: 150,
    start: function () {
      A.round = 1;
      A.players.forEach(function (p) { p.ang = 0; });
      newLevel();
    },
    join: function (A, p) {
      p.ang = 0;
    },
    leave: function (A, p) {
      S.planks = S.planks.filter(function (k) { return k.owner !== p; });
    },
    press: function (A, p, bit) {
      if (bit === X.KEY.JUMP) {
        p.ang = ((p.ang || 0) + 1) % ANGLES.length;
        X.Sound.play('click');
        return;
      }
      var hit = nearPlank(p.x, p.y);
      if (hit) {
        S.planks.splice(S.planks.indexOf(hit), 1);
        X.Sound.play('pop');
        return;
      }
      if (WORLD.insideSolid(A.world, p.x, p.y)) {
        X.Sound.play('bad');
        return;
      }
      var mine = planksOf(p);
      if (mine.length >= PER_PLAYER) S.planks.splice(S.planks.indexOf(mine[0]), 1);
      S.planks.push(plankSeg(p.x, p.y, ANGLES[p.ang || 0], p));
      X.Sound.play('blocks');
    },
    update: function (A, dt) {
      if (!dt) return;
      var u = A.u;
      if (S.bell.swing > 0) S.bell.swing = Math.max(0, S.bell.swing - dt * 0.8);
      if (S.ringT > 0) {
        S.ringT -= dt;
        if (S.ringT <= 0) {
          A.round++;
          newLevel();
        }
        return;
      }
      S.dropT -= dt;
      if (S.dropT <= 0 && S.balls.length < 6) {
        S.dropT = 2.4;
        S.balls.push({ x: S.drop.x + (Math.random() - 0.5) * 0.2 * u, y: S.drop.y + 0.5 * u, vx: (Math.random() - 0.5) * u, vy: 0, r: 0.2 * u, age: 0, still: 0, last: null, hue: Math.floor(Math.random() * 5) });
        X.Sound.play('pop');
      }
      for (var i = S.balls.length - 1; i >= 0; i--) {
        var b = S.balls[i];
        b.age += dt;
        var hit = X.phys.ball(b, dt, { extra: S.planks, walls: true, rest: 0.35 });
        if (hit && hit.seg.owner) b.last = hit.seg.owner;
        if (hit && hit.vn > 3 * u) X.Sound.tone('triangle', 700 + Math.random() * 300, 500, 0.04, 0.04);
        var dx = b.x - S.bell.x;
        var dy = b.y - S.bell.y;
        if (dx * dx + dy * dy < (S.bell.r + b.r) * (S.bell.r + b.r)) ring(b);
        for (var k = 0; k < S.stars.length; k++) {
          var st = S.stars[k];
          if (st.got) continue;
          if (Math.abs(st.x - b.x) < 0.45 * u && Math.abs(st.y - b.y) < 0.45 * u) {
            st.got = true;
            if (b.last) b.last.pts += 3;
            X.Sound.play('coin');
            X.sparks(st.x, st.y, '#ffe066', 10);
          }
        }
        var sp = Math.abs(b.vx) + Math.abs(b.vy);
        b.still = sp < 0.6 * u ? b.still + dt : 0;
        if (WORLD.inHazard(A.world, b.x, b.y)) {
          X.sparks(b.x, b.y, '#ff8a3d', 10);
          X.Sound.play('burn');
          b.dead = true;
        }
        if (b.dead || b.y > A.H + u || b.age > 30 || b.still > 2.5) {
          if (!b.dead && b.y <= A.H + u) X.sparks(b.x, b.y, '#ffffff', 6);
          S.balls.splice(i, 1);
        }
      }
    },
    draw: function (c, A, u) {
      // Papier quadrillé d'ingénieur ; les meubles sont des pièces en métal riveté.
      if (root.ART) {
        root.ART.backdrop(c, A, 'plan');
      } else {
        var g = c.createLinearGradient(0, 0, 0, A.H);
        g.addColorStop(0, '#fff3d6');
        g.addColorStop(1, '#ffd0a8');
        c.fillStyle = g;
        c.fillRect(0, 0, A.W, A.H);
      }
      X.drawShapes(c, {
        art: 'metal', shadowColor: 'rgba(40,30,80,0.3)',
        fill: function (pc) { return WORLD.HAZARD[pc.mat] ? 'rgba(255,90,40,0.6)' : pc.mat === 'trampo' ? 'rgba(255,74,74,0.5)' : 'rgba(80,60,120,0.35)'; },
        stroke: '#3a2a60', width: 0.06 * u
      });
      drawDispenser(c, u);
      drawBell(c, u);
      for (var i = 0; i < S.stars.length; i++) {
        var st = S.stars[i];
        if (st.got) continue;
        X.K.star(c, st.x, st.y + Math.sin(A.t * 3 + st.ph) * 0.06 * u, 0.28 * u, '#ffd426');
      }
      for (i = 0; i < S.planks.length; i++) drawPlank(c, S.planks[i], u, 1);
      var COLS = ['#ff4a4a', '#ff9124', '#3d8bff', '#2fd16a', '#c77dff'];
      for (i = 0; i < S.balls.length; i++) {
        var b = S.balls[i];
        if (root.ART) {
          root.ART.marble(c, b.x, b.y, b.r, COLS[b.hue], (b.x + b.y) / (b.r * 2));
          continue;
        }
        c.fillStyle = COLS[b.hue];
        c.beginPath();
        c.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        c.fill();
        c.strokeStyle = '#020203';
        c.lineWidth = 0.04 * u;
        c.stroke();
        c.fillStyle = 'rgba(255,255,255,0.7)';
        c.beginPath();
        c.arc(b.x - b.r * 0.35, b.y - b.r * 0.35, b.r * 0.3, 0, Math.PI * 2);
        c.fill();
      }
    },
    drawTop: function (c, A, u) {
      for (var i = 0; i < A.players.length; i++) {
        var p = A.players[i];
        var over = nearPlank(p.x, p.y);
        if (!over) drawPlank(c, plankSeg(p.x, p.y, ANGLES[p.ang || 0], p), u, 0.4);
        X.crosshair(c, p, 0.3 * u);
        var left = PER_PLAYER - planksOf(p).length;
        X.text(c, over ? 'Enlever' : left + ' planche' + (left > 1 ? 's' : ''), p.x, p.y + 0.75 * u, 0.24 * u, 'center', p.color);
      }
      var bells = '';
      for (i = 0; i < RINGS; i++) bells += i < S.rings ? '🔔' : '○';
      X.text(c, bells, A.W / 2, (root.ART ? 1.35 : 1.0) * u, 0.4 * u, 'center', '#3a2a60');
    },
    hudLine: function () {
      return 'Niveau ' + A.round;
    },
    padMsg: function () {
      return 'Pose des planches pour guider les billes jusqu\'à la cloche. Tourner pour les incliner.';
    }
  });

  function drawPlank(c, k, u, alpha) {
    c.save();
    c.globalAlpha = alpha;
    c.lineCap = 'round';
    c.strokeStyle = '#020203';
    c.lineWidth = 0.24 * u;
    c.beginPath();
    c.moveTo(k.ax, k.ay);
    c.lineTo(k.bx, k.by);
    c.stroke();
    if (root.ART) {
      // Une planche de bois, une bande à la couleur du joueur, un reflet sur le dessus.
      c.strokeStyle = '#b07a3a';
      c.lineWidth = 0.17 * u;
      c.stroke();
      c.strokeStyle = 'rgba(255,220,170,0.55)';
      c.lineWidth = 0.04 * u;
      c.beginPath();
      c.moveTo(k.ax, k.ay - 0.05 * u);
      c.lineTo(k.bx, k.by - 0.05 * u);
      c.stroke();
      c.strokeStyle = k.owner ? k.owner.color : '#c08a4a';
      c.lineWidth = 0.05 * u;
      c.beginPath();
      c.moveTo(k.ax, k.ay + 0.03 * u);
      c.lineTo(k.bx, k.by + 0.03 * u);
      c.stroke();
      c.fillStyle = '#e8e8f0';
      c.beginPath();
      c.arc(k.ax + (k.bx - k.ax) * 0.12, k.ay + (k.by - k.ay) * 0.12, 0.03 * u, 0, Math.PI * 2);
      c.arc(k.bx - (k.bx - k.ax) * 0.12, k.by - (k.by - k.ay) * 0.12, 0.03 * u, 0, Math.PI * 2);
      c.fill();
      c.restore();
      return;
    }
    c.strokeStyle = k.owner ? k.owner.color : '#c08a4a';
    c.lineWidth = 0.15 * u;
    c.stroke();
    c.restore();
  }

  function drawDispenser(c, u) {
    var d = S.drop;
    c.save();
    c.fillStyle = '#3d8bff';
    c.strokeStyle = '#020203';
    c.lineWidth = 0.06 * u;
    c.beginPath();
    c.moveTo(d.x - 0.6 * u, d.y - 0.5 * u);
    c.lineTo(d.x + 0.6 * u, d.y - 0.5 * u);
    c.lineTo(d.x + 0.25 * u, d.y + 0.3 * u);
    c.lineTo(d.x - 0.25 * u, d.y + 0.3 * u);
    c.closePath();
    c.fill();
    c.stroke();
    // La prochaine bille, qui attend.
    var f = Math.max(0, Math.min(1, 1 - S.dropT / 2.4));
    c.fillStyle = '#ffd426';
    c.fillRect(d.x - 0.5 * u, d.y - 0.75 * u, u * f, 0.12 * u);
    c.restore();
  }

  function drawBell(c, u) {
    var b = S.bell;
    var a = Math.sin(A.t * 18) * 0.35 * b.swing;
    c.save();
    c.translate(b.x, b.y - b.r);
    c.rotate(a);
    c.shadowColor = '#ffd426';
    c.shadowBlur = 20 + 20 * b.swing;
    c.fillStyle = '#ffd426';
    c.strokeStyle = '#020203';
    c.lineWidth = 0.06 * u;
    c.beginPath();
    c.moveTo(-0.15 * u, 0);
    c.quadraticCurveTo(-0.5 * u, 0.2 * u, -0.55 * u, b.r * 1.7);
    c.lineTo(0.55 * u, b.r * 1.7);
    c.quadraticCurveTo(0.5 * u, 0.2 * u, 0.15 * u, 0);
    c.closePath();
    c.fill();
    c.shadowBlur = 0;
    c.stroke();
    c.fillStyle = '#b35600';
    c.beginPath();
    c.arc(0, b.r * 1.8, 0.12 * u, 0, Math.PI * 2);
    c.fill();
    if (root.ART) {
      // Reflets dorés et anneau du haut.
      c.strokeStyle = 'rgba(255,255,255,0.7)';
      c.lineWidth = 0.06 * u;
      c.beginPath();
      c.moveTo(-0.22 * u, 0.25 * u);
      c.quadraticCurveTo(-0.4 * u, b.r, -0.42 * u, b.r * 1.5);
      c.stroke();
      c.fillStyle = '#d49a00';
      c.fillRect(-0.58 * u, b.r * 1.62, 1.16 * u, 0.12 * u);
      c.strokeStyle = '#020203';
      c.lineWidth = 0.04 * u;
      c.strokeRect(-0.58 * u, b.r * 1.62, 1.16 * u, 0.12 * u);
      c.beginPath();
      c.arc(0, -0.08 * u, 0.1 * u, 0, Math.PI * 2);
      c.stroke();
    }
    c.restore();
  }
})(this);
