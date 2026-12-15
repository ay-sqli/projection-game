// Petit jeu « Casse-briques » : des briques en haut du mur, une raquette par joueur en bas (on la
// déplace avec le pointeur du téléphone), et une balle qui rebondit sur les briques… et sur les
// vrais meubles calés. Lancer : envoie la balle posée sur la raquette. Bouclier : une barrière
// au fond pendant quelques secondes. L'équipe a 3 balles. Écrit en ES5.
(function (root) {
  'use strict';
  // Réglages généraux (reglages.js) : flashs adoucis, clignotements ralentis, tremblements coupés.
  var FX = root.REGLAGES || { live: { calm: false, shake: true }, flash: function (a) { return a; }, hz: function (f) { return f; }, shake: function (v) { return v; } };

  var ARCADE = root.ARCADE;
  if (!ARCADE) return;
  var X = ARCADE.kit;
  var A = X.A;
  var WORLD = X.WORLD;

  var LIVES = 3;
  var S = { balls: [], bricks: [], drops: [], lives: LIVES, level: 0, shield: 0, shieldCool: 0 };

  function paddleY() {
    return A.H - 0.9 * A.u;
  }

  function buildBricks() {
    var u = A.u;
    S.bricks = [];
    var rows = Math.min(6, 3 + S.level);
    var bw = 1.2 * u;
    var bh = 0.45 * u;
    var cols = Math.floor((A.W - 0.6 * u) / bw);
    var x0 = (A.W - cols * bw) / 2;
    var top = 1.4 * u;
    for (var r = 0; r < rows; r++) {
      for (var k = 0; k < cols; k++) {
        var x = x0 + k * bw;
        var y = top + r * bh;
        // Pas de brique là où il y a déjà un meuble.
        if (WORLD.insideSolid(A.world, x + bw / 2, y + bh / 2) || WORLD.inHazard(A.world, x + bw / 2, y + bh / 2)) continue;
        var hard = S.level >= 2 && Math.random() < 0.15;
        S.bricks.push({ x: x + 0.03 * u, y: y + 0.03 * u, w: bw - 0.06 * u, h: bh - 0.06 * u, hp: hard ? 2 : 1, hue: (r * 40 + k * 4) % 360, hard: hard });
      }
    }
  }

  // Une balle neuve attend sur la raquette d'un joueur (true : le premier joueur qui arrive).
  function newBall(p) {
    S.balls.push({ x: p ? p.padX : A.W / 2, y: paddleY() - 0.3 * A.u, vx: 0, vy: 0, r: 0.18 * A.u, held: p || true, trail: [] });
  }

  function paddleW(p) {
    return (p.wide > 0 ? 3.4 : 2.3) * A.u;
  }

  // Collision d'un cercle avec un polygone : point le plus proche du contour.
  function hitPoly(b, poly) {
    var best = null;
    var bd = b.r * b.r;
    for (var i = 0; i < poly.length; i++) {
      var a = poly[i];
      var c = poly[(i + 1) % poly.length];
      var ex = c[0] - a[0];
      var ey = c[1] - a[1];
      var l2 = ex * ex + ey * ey || 1;
      var t = Math.max(0, Math.min(1, ((b.x - a[0]) * ex + (b.y - a[1]) * ey) / l2));
      var qx = a[0] + ex * t;
      var qy = a[1] + ey * t;
      var dx = b.x - qx;
      var dy = b.y - qy;
      var d = dx * dx + dy * dy;
      if (d < bd) {
        bd = d;
        best = [qx, qy, dx, dy];
      }
    }
    return best;
  }

  function bounce(b, nx, ny) {
    var dot = b.vx * nx + b.vy * ny;
    if (dot < 0) {
      b.vx -= 2 * dot * nx;
      b.vy -= 2 * dot * ny;
    }
  }

  function stepBall(b, dt) {
    var u = A.u;
    if (b.held) {
      b.x = b.held === true ? A.W / 2 : b.held.padX;
      b.y = paddleY() - 0.3 * u;
      return;
    }
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    // Bords du mur.
    if (b.x < b.r) {
      b.x = b.r;
      b.vx = Math.abs(b.vx);
    }
    if (b.x > A.W - b.r) {
      b.x = A.W - b.r;
      b.vx = -Math.abs(b.vx);
    }
    if (b.y < b.r) {
      b.y = b.r;
      b.vy = Math.abs(b.vy);
    }
    // Les vrais meubles : la balle rebondit dessus.
    var pieces = A.world.pieces;
    for (var i = 0; i < pieces.length; i++) {
      var pc = pieces[i];
      if (pc.id === '__sol') continue;
      var bb = pc.bbox;
      if (b.x < bb.x0 - b.r || b.x > bb.x1 + b.r || b.y < bb.y0 - b.r || b.y > bb.y1 + b.r) continue;
      var inside = pc.poly && pc.poly.length > 2 && WORLD.pointInPoly(pc.poly, b.x, b.y);
      var h = hitPoly(b, pc.poly);
      if (!h && !inside) continue;
      if (!h) continue;
      var d = Math.sqrt(h[2] * h[2] + h[3] * h[3]) || 1;
      var nx = h[2] / d;
      var ny = h[3] / d;
      if (inside) {
        nx = -nx;
        ny = -ny;
      }
      b.x = h[0] + nx * b.r * 1.01;
      b.y = h[1] + ny * b.r * 1.01;
      bounce(b, nx, ny);
      if (A.t - (b.tick || 0) > 0.08) {
        b.tick = A.t;
        X.Sound.tone('triangle', 520, 420, 0.05, 0.06);
        X.sparks(b.x, b.y, '#9fe8ff', 3);
      }
    }
    // Briques.
    for (i = 0; i < S.bricks.length; i++) {
      var br = S.bricks[i];
      if (br.dead) continue;
      var cx = Math.max(br.x, Math.min(br.x + br.w, b.x));
      var cy = Math.max(br.y, Math.min(br.y + br.h, b.y));
      var dx = b.x - cx;
      var dy = b.y - cy;
      if (dx * dx + dy * dy > b.r * b.r) continue;
      if (Math.abs(dx) > Math.abs(dy)) b.vx = dx > 0 ? Math.abs(b.vx) : -Math.abs(b.vx);
      else b.vy = dy > 0 ? Math.abs(b.vy) : -Math.abs(b.vy);
      br.hp--;
      if (br.hp <= 0) {
        br.dead = true;
        if (b.last) b.last.pts += br.hard ? 20 : 10;
        X.Sound.play(br.hard ? 'glass' : 'pop');
        for (var k = 0; k < 8; k++) X.particle(br.x + Math.random() * br.w, br.y + Math.random() * br.h, (Math.random() - 0.5) * 3 * u, Math.random() * 2 * u, 0.6, 'hsl(' + br.hue + ',80%,60%)', 0.07 * u, 12 * u);
        if (Math.random() < 0.12) S.drops.push({ x: br.x + br.w / 2, y: br.y + br.h / 2, kind: Math.random() < 0.5 ? 'multi' : 'large' });
      } else X.Sound.tone('square', 300, 300, 0.05, 0.06);
      break;
    }
    // Raquettes.
    var py = paddleY();
    for (i = 0; i < A.players.length; i++) {
      var p = A.players[i];
      var w = paddleW(p);
      if (b.vy > 0 && b.y + b.r > py && b.y - b.r < py + 0.25 * u && b.x > p.padX - w / 2 - b.r && b.x < p.padX + w / 2 + b.r) {
        // L'angle dépend de l'endroit où la balle touche la raquette.
        var off = (b.x - p.padX) / (w / 2);
        var sp = Math.min(13 * u, Math.sqrt(b.vx * b.vx + b.vy * b.vy) * 1.02);
        var ang = -Math.PI / 2 + off * 1.05;
        b.vx = Math.cos(ang) * sp;
        b.vy = Math.sin(ang) * sp;
        b.y = py - b.r;
        b.last = p;
        X.Sound.tone('square', 660, 660, 0.05, 0.07);
      }
    }
    // Bouclier au fond.
    if (S.shield > 0 && b.y + b.r > A.H - 0.3 * u && b.vy > 0) {
      b.vy = -Math.abs(b.vy);
      X.Sound.tone('sine', 900, 600, 0.08, 0.07);
    }
    // Vitesse minimale verticale : pas de balle qui file à l'horizontale à l'infini.
    var spd = Math.sqrt(b.vx * b.vx + b.vy * b.vy) || 1;
    if (Math.abs(b.vy) < spd * 0.25) b.vy = (b.vy < 0 ? -1 : 1) * spd * 0.25;
    if (b.y - b.r > A.H) b.dead = true;
  }

  ARCADE.add('briques', {
    start: function () {
      S.level = 1;
      S.lives = LIVES;
      S.balls = [];
      S.drops = [];
      S.shield = 0;
      S.shieldCool = 0;
      buildBricks();
      A.players.forEach(function (p) {
        p.padX = p.x || A.W / 2;
        p.wide = 0;
      });
      newBall(A.players[0] || null);
    },
    join: function (A, p) {
      p.padX = p.x;
      p.wide = 0;
      if (!S.balls.length) newBall(p);
      S.balls.forEach(function (b) {
        if (b.held === true) b.held = p;
      });
    },
    leave: function (A, p) {
      S.balls.forEach(function (b) {
        if (b.held === p) b.held = null;
      });
    },
    press: function (A, p, bit) {
      var u = A.u;
      if (bit === X.KEY.FIRE) {
        var held = S.balls.filter(function (b) { return b.held === p; })[0] || S.balls.filter(function (b) { return b.held; })[0];
        if (held) {
          held.held = null;
          held.x = p.padX;
          held.vx = (Math.random() - 0.5) * 4 * u;
          held.vy = -8 * u;
          held.last = p;
          X.Sound.play('shoot');
        }
      } else if (bit === X.KEY.JUMP) {
        if (S.shieldCool > 0) return;
        S.shield = 3;
        S.shieldCool = 15;
        X.Sound.play('freeze');
      }
    },
    update: function (A, dt, rdt) {
      var u = A.u;
      var i;
      // Les raquettes suivent le pointeur, en douceur.
      A.players.forEach(function (p) {
        if (p.padX == null) p.padX = p.x;
        var w = paddleW(p);
        var target = Math.max(w / 2, Math.min(A.W - w / 2, p.x));
        p.padX += (target - p.padX) * Math.min(1, rdt * 18);
        p.wide = Math.max(0, (p.wide || 0) - dt);
      });
      if (!dt) {
        S.balls.forEach(function (b) { if (b.held) stepBall(b, 0); });
        return;
      }
      S.shield = Math.max(0, S.shield - dt);
      S.shieldCool = Math.max(0, S.shieldCool - dt);
      // Pas de joueur : la balle attend sur une raquette imaginaire au milieu.
      if (!A.players.length) return;
      S.balls.forEach(function (b) {
        if (b.held && (b.held === true || A.players.indexOf(b.held) < 0)) b.held = A.players[0];
      });
      var n = 4;
      for (var s = 0; s < n; s++) for (i = 0; i < S.balls.length; i++) stepBall(S.balls[i], dt / n);
      for (i = 0; i < S.balls.length; i++) {
        var b = S.balls[i];
        b.trail.push([b.x, b.y]);
        if (b.trail.length > 8) b.trail.shift();
      }
      S.balls = S.balls.filter(function (b) { return !b.dead; });
      if (!S.balls.length) {
        S.lives--;
        X.Sound.play('hurt');
        X.emit('hurt');
        if (S.lives <= 0) {
          X.finish('Plus de balle !', 'Niveau ' + S.level + ' atteint', false, true);
          return;
        }
        X.toast('Balle perdue : plus que ' + S.lives, '#ff8a8a');
        newBall(A.players[0]);
      }
      // Bonus qui tombent.
      var py = paddleY();
      for (i = 0; i < S.drops.length; i++) {
        var d = S.drops[i];
        d.y += 3 * u * dt;
        A.players.forEach(function (p) {
          if (!d.dead && Math.abs(d.x - p.padX) < paddleW(p) / 2 && Math.abs(d.y - py) < 0.4 * u) {
            d.dead = true;
            X.Sound.play('powerup');
            if (d.kind === 'large') p.wide = 12;
            else {
              var src = S.balls.filter(function (o) { return !o.held; })[0];
              if (src) {
                for (var k = 0; k < 2; k++) {
                  S.balls.push({ x: src.x, y: src.y, vx: src.vx * (k ? 0.8 : -0.8) + (k ? 2 : -2) * u, vy: src.vy, r: src.r, held: null, trail: [], last: p });
                }
              }
            }
          }
        });
        if (d.y > A.H + u) d.dead = true;
      }
      S.drops = S.drops.filter(function (d) { return !d.dead; });
      if (!S.bricks.some(function (br) { return !br.dead; })) {
        S.level++;
        X.toast('Niveau ' + S.level + ' !', '#ffe066');
        X.Sound.play('win');
        X.Sound.play('applause');
        buildBricks();
        S.balls = [];
        newBall(A.players[0]);
      }
    },
    draw: function (c, A, u) {
      var ART = root.ART;
      if (ART) {
        ART.backdrop(c, A, 'arcade', { horizon: 0.7 });
      } else {
        var g = c.createLinearGradient(0, 0, 0, A.H);
        g.addColorStop(0, '#0b0f2a');
        g.addColorStop(1, '#1b0b2a');
        c.fillStyle = g;
        c.fillRect(0, 0, A.W, A.H);
      }
      // Les meubles : des panneaux de borne en métal sombre, bordés de néon.
      X.drawShapes(c, {
        art: 'verre', skipFloor: true, over: { stroke: '#4fd7ff', width: 0.06 * u, glow: 12, skipFloor: true },
        fill: 'rgba(40,180,255,0.18)', stroke: '#4fd7ff', width: 0.08 * u, glow: 12
      });
      var i;
      for (i = 0; i < S.bricks.length; i++) {
        var br = S.bricks[i];
        if (br.dead) continue;
        if (ART) {
          drawBrick(c, br, u);
          continue;
        }
        c.fillStyle = br.hard ? (br.hp > 1 ? '#c0c4d0' : '#8a8e99') : 'hsl(' + br.hue + ',80%,58%)';
        c.fillRect(br.x, br.y, br.w, br.h);
        c.fillStyle = 'rgba(255,255,255,0.3)';
        c.fillRect(br.x, br.y, br.w, br.h * 0.3);
      }
      for (i = 0; i < S.drops.length; i++) {
        var d = S.drops[i];
        c.fillStyle = d.kind === 'multi' ? '#5ee07a' : '#4da3ff';
        c.beginPath();
        c.arc(d.x, d.y, 0.22 * u, 0, Math.PI * 2);
        c.fill();
        X.text(c, d.kind === 'multi' ? '×3' : '↔', d.x, d.y, 0.22 * u, 'center', '#fff');
      }
      var py = paddleY();
      A.players.forEach(function (p) {
        if (p.padX == null) return;
        var w = paddleW(p);
        if (ART) {
          // Une raquette en gélule : couleur du joueur, reflet, contour d'encre, halo.
          c.save();
          c.shadowColor = p.color;
          c.shadowBlur = 16;
          ART.round(c, p.padX - w / 2, py, w, 0.26 * u, 0.13 * u);
          c.fillStyle = p.color;
          c.fill();
          c.shadowBlur = 0;
          c.fillStyle = 'rgba(255,255,255,0.5)';
          ART.round(c, p.padX - w / 2 + 0.08 * u, py + 0.04 * u, w - 0.16 * u, 0.07 * u, 0.035 * u);
          c.fill();
          c.strokeStyle = '#020203';
          c.lineWidth = Math.max(1.5, 0.045 * u);
          ART.round(c, p.padX - w / 2, py, w, 0.26 * u, 0.13 * u);
          c.stroke();
          c.restore();
          return;
        }
        c.fillStyle = p.color;
        c.shadowColor = p.color;
        c.shadowBlur = 10;
        c.fillRect(p.padX - w / 2, py, w, 0.22 * u);
        c.shadowBlur = 0;
      });
      if (S.shield > 0) {
        c.fillStyle = 'rgba(120,230,255,' + (0.4 + 0.2 * Math.sin(A.t * FX.hz(3.2) * 6.283)).toFixed(2) + ')';
        c.fillRect(0, A.H - 0.3 * u, A.W, 0.12 * u);
      }
      for (i = 0; i < S.balls.length; i++) {
        var b = S.balls[i];
        for (var k = 0; k < b.trail.length; k++) {
          c.globalAlpha = (k / b.trail.length) * 0.4;
          c.fillStyle = '#ffffff';
          c.beginPath();
          c.arc(b.trail[k][0], b.trail[k][1], b.r * 0.8, 0, Math.PI * 2);
          c.fill();
        }
        c.globalAlpha = 1;
        c.fillStyle = '#ffffff';
        c.shadowColor = '#9fe8ff';
        c.shadowBlur = 12;
        c.beginPath();
        c.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        c.fill();
        c.shadowBlur = 0;
      }
    },
    hudLine: function () {
      var held = S.balls.some(function (b) { return b.held; });
      return '● ' + S.lives + '   Niveau ' + S.level + (held ? '   · Tir pour lancer' : '');
    },
    padMsg: function () {
      return 'Bouge ta raquette, Lancer pour envoyer la balle, Bouclier en secours.';
    }
  });

  // Une brique en relief : biseau clair en haut à gauche, sombre en bas à droite, contour d'encre.
  // Les briques dures sont en métal riveté, fendues quand elles ont pris un coup.
  function drawBrick(c, br, u) {
    var ART = root.ART;
    var x = br.x;
    var y = br.y;
    var w = br.w;
    var h = br.h;
    var bv = Math.min(h * 0.22, 0.08 * u);
    c.save();
    if (br.hard) {
      var pat = ART.pattern(c, 'metal', 1.2 * u, A.dpr, false);
      c.fillStyle = pat || '#8a8e99';
      c.fillRect(x, y, w, h);
      if (br.hp <= 1) {
        c.fillStyle = 'rgba(0,0,0,0.25)';
        c.fillRect(x, y, w, h);
        c.strokeStyle = '#020203';
        c.lineWidth = Math.max(1, 0.025 * u);
        c.beginPath();
        c.moveTo(x + w * 0.35, y);
        c.lineTo(x + w * 0.45, y + h * 0.45);
        c.lineTo(x + w * 0.38, y + h * 0.7);
        c.lineTo(x + w * 0.5, y + h);
        c.stroke();
      }
    } else {
      c.fillStyle = 'hsl(' + br.hue + ',85%,56%)';
      c.fillRect(x, y, w, h);
      // Un petit motif de briques à l'intérieur, comme une vraie brique de mur.
      c.fillStyle = 'hsla(' + br.hue + ',85%,40%,0.35)';
      c.fillRect(x + w * 0.5 - 0.01 * u, y + bv, 0.02 * u, h - 2 * bv);
    }
    c.fillStyle = 'rgba(255,255,255,0.45)';
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + w, y);
    c.lineTo(x + w - bv, y + bv);
    c.lineTo(x + bv, y + bv);
    c.lineTo(x + bv, y + h - bv);
    c.lineTo(x, y + h);
    c.closePath();
    c.fill();
    c.fillStyle = 'rgba(0,0,0,0.35)';
    c.beginPath();
    c.moveTo(x + w, y);
    c.lineTo(x + w, y + h);
    c.lineTo(x, y + h);
    c.lineTo(x + bv, y + h - bv);
    c.lineTo(x + w - bv, y + h - bv);
    c.lineTo(x + w - bv, y + bv);
    c.closePath();
    c.fill();
    c.strokeStyle = '#020203';
    c.lineWidth = Math.max(1, 0.03 * u);
    c.strokeRect(x, y, w, h);
    c.restore();
  }
})(this);
