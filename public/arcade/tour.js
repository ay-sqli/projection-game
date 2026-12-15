// Petit jeu « Tour en équilibre » : une grue passe au-dessus du meuble le plus large, un bloc
// pendu à son câble. Chacun son tour, on lâche le bloc pour bâtir la tour la plus haute. Un bloc dont
// le centre dépasse de celui du dessous bascule et tombe : la tour perd une vie (trois pour l'équipe).
// Atteindre la ligne d'arrivée fait passer au chantier suivant, avec des blocs plus étroits. ◀ ▶
// déplacent la grue, Lâcher fait tomber le bloc, Tourner le met debout. Écrit en ES5.
(function (root) {
  'use strict';

  var ARCADE = root.ARCADE;
  if (!ARCADE) return;
  var X = ARCADE.kit;
  var A = X.A;
  var WORLD = X.WORLD;

  var LIVES = 3;
  var S = { turnT: 10, base: null, blocks: [], falling: null, lost: [], crane: 0, dir: 1, turn: 0, hang: null, lives: LIVES, goal: 0, wait: 0, msg: [] };

  // Le meuble le plus large et presque plat, assez bas pour laisser de la place au-dessus.
  function findBase() {
    var u = A.u;
    var best = null;
    A.world.floors.forEach(function (f) {
      var len = f.bx - f.ax;
      if (len < 1.4 * u || Math.abs(f.by - f.ay) > len * 0.12) return;
      var y = Math.max(f.ay, f.by);
      if (y < A.H * 0.45) return;
      var x0 = Math.max(f.ax, 0.4 * u);
      var x1 = Math.min(f.bx, A.W - 0.4 * u);
      if (x1 - x0 < 1.4 * u) return;
      // Un vrai meuble passe avant le sol.
      var score = Math.min(x1 - x0, 4 * u) + (f.piece && f.piece.id !== '__sol' ? 10 * u : 0);
      if (!best || score > best.score) best = { x0: x0, x1: x1, y: Math.min(f.ay, f.by), piece: f.piece, score: score };
    });
    if (!best) best = { x0: A.W / 2 - 1.5 * u, x1: A.W / 2 + 1.5 * u, y: A.H - 0.5 * u, piece: null };
    // Un socle trop large rend le jeu trop facile : on le réduit à 4 unités au plus.
    if (best.x1 - best.x0 > 4 * u) {
      var mid = (best.x0 + best.x1) / 2;
      best.x0 = mid - 2 * u;
      best.x1 = mid + 2 * u;
    }
    return best;
  }

  function size() {
    var u = A.u;
    return { w: Math.max(0.7 * u, 1.7 * u - (A.round - 1) * 0.2 * u), h: 0.5 * u };
  }

  function current() {
    if (!A.players.length) return null;
    return A.players[S.turn % A.players.length];
  }

  function newHang() {
    var s = size();
    var p = current();
    S.hang = { w: s.w, h: s.h, color: p ? p.color : '#ffd426', owner: p, swing: 0 };
    S.turnT = 10;
  }

  function release() {
    var h = S.hang;
    S.falling = { x: S.crane + Math.sin(h.swing) * 0.25 * A.u, y: craneY() + 0.9 * A.u + h.h, vy: 0, vx: 0, w: h.w, h: h.h, color: h.color, owner: h.owner };
    S.hang = null;
    X.Sound.play('whoosh');
  }

  function newSite() {
    var u = A.u;
    S.base = findBase();
    S.blocks = [];
    S.falling = null;
    S.lost = [];
    S.crane = (S.base.x0 + S.base.x1) / 2;
    // L'arrivée : six à huit blocs plus haut, sans sortir du cadre.
    S.goal = Math.max(2.6 * u, S.base.y - (6 + Math.min(2, A.round - 1)) * 0.5 * u);
    newHang();
  }

  function towerTop() {
    var y = S.base.y;
    for (var i = 0; i < S.blocks.length; i++) y = Math.min(y, S.blocks[i].y - S.blocks[i].h);
    return y;
  }

  function nextTurn() {
    S.turn++;
    newHang();
  }

  // Ce sur quoi le bloc tombe : le bloc le plus haut qui le chevauche, le socle, ou rien.
  function support(b) {
    var best = null;
    for (var i = 0; i < S.blocks.length; i++) {
      var o = S.blocks[i];
      if (Math.abs(o.x - b.x) >= (o.w + b.w) / 2) continue;
      var top = o.y - o.h;
      if (!best || top < best.top) best = { top: top, x0: o.x - o.w / 2, x1: o.x + o.w / 2, block: o };
    }
    var base = S.base;
    if (b.x + b.w / 2 > base.x0 && b.x - b.w / 2 < base.x1) {
      if (!best || base.y < best.top) best = { top: base.y, x0: base.x0, x1: base.x1, block: null };
    }
    return best;
  }

  function topple(b, side) {
    b.vr = side * (2 + Math.random());
    b.rot = 0;
    b.vy = Math.min(b.vy, 0) - 1.5 * A.u;
    b.vx = side * 2.5 * A.u;
    S.lost.push(b);
    S.lives--;
    X.Sound.play('fall');
    X.toast(S.lives > 0 ? 'Le bloc tombe ! Plus que ' + S.lives + ' vie' + (S.lives > 1 ? 's' : '') : 'La tour s\'écroule !', '#ff8a8a');
    if (S.lives <= 0) {
      X.finish('La tour s\'écroule !', 'Chantier ' + A.round + ' · ' + S.blocks.length + ' blocs posés', false, true);
    }
  }

  function land(b) {
    var u = A.u;
    var sup = support(b);
    var p = b.owner;
    if (!sup) {
      // Raté le socle : le bloc file jusqu'au sol.
      b.vx = 0;
      topple(b, b.x < (S.base.x0 + S.base.x1) / 2 ? -1 : 1);
      return;
    }
    if (b.x < sup.x0 || b.x > sup.x1) {
      b.y = sup.top;
      topple(b, b.x < (sup.x0 + sup.x1) / 2 ? -1 : 1);
      return;
    }
    b.y = sup.top;
    S.blocks.push(b);
    var off = sup.block ? Math.abs(b.x - sup.block.x) : 0;
    var perfect = sup.block && off < 0.08 * u;
    if (perfect) b.x = sup.block.x;
    if (p) {
      p.pts += perfect ? 3 : 1;
      if (perfect) X.toast('Parfait ! J' + p.n + ' +3', p.color);
    }
    X.Sound.play('blocks');
    if (perfect) X.Sound.play('chime');
    X.sparks(b.x, b.y, perfect ? '#ffe066' : b.color, perfect ? 18 : 6);
    if (towerTop() <= S.goal) {
      A.players.forEach(function (o) { o.pts += 5; });
      X.Sound.play('win');
      X.toast('Chantier ' + A.round + ' terminé ! +5 pour tous', '#8dffb4');
      S.wait = 1.6;
    }
  }

  ARCADE.add('tour', {
    duration: 0,
    start: function () {
      A.round = 1;
      S.turn = 0;
      S.lives = LIVES;
      S.wait = 0;
      newSite();
    },
    join: function () {
      if (!S.hang && !S.falling && S.base) newHang();
    },
    leave: function () {
      if (S.hang && S.hang.owner && A.players.indexOf(S.hang.owner) < 0) newHang();
    },
    press: function (A, p, bit) {
      if (!S.hang || S.wait > 0) return;
      var me = current();
      if (me !== p && A.players.length > 1) return;
      if (bit === X.KEY.FIRE) {
        release();
      } else if (bit === X.KEY.JUMP) {
        var t = S.hang.w;
        S.hang.w = S.hang.h;
        S.hang.h = t;
        X.Sound.play('click');
      }
    },
    // Stick vers le bas : on lâche le bloc, comme avec Lâcher (▲ le tourne, comme Tourner).
    down: function (A, p) {
      this.press(A, p, X.KEY.FIRE);
    },
    update: function (A, dt) {
      if (!dt) return;
      var u = A.u;
      if (S.wait > 0) {
        S.wait -= dt;
        if (S.wait <= 0) {
          A.round++;
          newSite();
          nextTurn();
        }
        return;
      }
      // La grue : elle va et vient d'elle-même, ◀ ▶ la pilotent.
      var me = current();
      var m = me ? me.mask : 0;
      var steer = ((m & X.KEY.RIGHT) ? 1 : 0) - ((m & X.KEY.LEFT) ? 1 : 0);
      var span0 = S.base.x0 - 1.2 * u;
      var span1 = S.base.x1 + 1.2 * u;
      var speed = (1.6 + A.round * 0.35) * u;
      if (steer) S.crane += steer * 3 * u * dt;
      else S.crane += S.dir * speed * dt;
      if (S.crane < span0) {
        S.crane = span0;
        S.dir = 1;
      }
      if (S.crane > span1) {
        S.crane = span1;
        S.dir = -1;
      }
      if (S.hang) {
        S.hang.swing = Math.sin(A.t * 2.2) * 0.5;
        // Personne ne joue : le bloc tombe tout seul, pour ne pas bloquer les autres.
        S.turnT -= dt;
        if (S.turnT <= 0 && A.players.length) release();
      }
      var b = S.falling;
      if (b) {
        b.vy += 30 * u * dt;
        var ny = b.y + b.vy * dt;
        var sup = support(b);
        var stop = sup ? sup.top : A.H + 2 * u;
        if (ny >= stop) {
          b.y = stop;
          S.falling = null;
          land(b);
          if (A.status === 'play' && S.wait <= 0) nextTurn();
        } else {
          b.y = ny;
        }
      }
      for (var i = S.lost.length - 1; i >= 0; i--) {
        var l = S.lost[i];
        l.vy += 30 * u * dt;
        l.x += l.vx * dt;
        l.y += l.vy * dt;
        l.rot += l.vr * dt;
        if (l.y > A.H + 3 * u) S.lost.splice(i, 1);
      }
    },
    draw: function (c, A, u) {
      // Un chantier en fin d'après-midi : ciel chaud, meubles en poutres de métal.
      if (root.ART) {
        root.ART.backdrop(c, A, 'ciel', { key: 'tour', soir: true });
      } else {
        var g = c.createLinearGradient(0, 0, 0, A.H);
        g.addColorStop(0, '#5fb6ff');
        g.addColorStop(1, '#ffd9a0');
        c.fillStyle = g;
        c.fillRect(0, 0, A.W, A.H);
      }
      X.drawShapes(c, { art: 'chantier', fill: 'rgba(90,70,60,0.55)', stroke: '#3a2a20', width: 0.05 * u });
      // Le socle, en planches jaunes et noires de chantier.
      var bs = S.base;
      if (bs) {
        c.save();
        c.fillStyle = '#ffd426';
        c.fillRect(bs.x0, bs.y, bs.x1 - bs.x0, 0.25 * u);
        c.beginPath();
        c.rect(bs.x0, bs.y, bs.x1 - bs.x0, 0.25 * u);
        c.clip();
        c.fillStyle = '#020203';
        for (var sx = bs.x0 - u; sx < bs.x1 + u; sx += 0.5 * u) {
          c.beginPath();
          c.moveTo(sx, bs.y + 0.25 * u);
          c.lineTo(sx + 0.25 * u, bs.y);
          c.lineTo(sx + 0.45 * u, bs.y);
          c.lineTo(sx + 0.2 * u, bs.y + 0.25 * u);
          c.closePath();
          c.fill();
        }
        c.restore();
        // La ligne d'arrivée.
        c.save();
        c.setLineDash([0.3 * u, 0.2 * u]);
        c.strokeStyle = '#ffffff';
        c.lineWidth = 0.06 * u;
        c.beginPath();
        c.moveTo(bs.x0 - 1.2 * u, S.goal);
        c.lineTo(bs.x1 + 1.2 * u, S.goal);
        c.stroke();
        c.restore();
        X.text(c, '🏁 Arrivée', bs.x1 + 1.2 * u, S.goal - 0.3 * u, 0.3 * u, 'right', '#ffffff');
      }
      for (var i = 0; i < S.blocks.length; i++) drawBlock(c, S.blocks[i], u, 0);
      if (S.falling) drawBlock(c, S.falling, u, 0);
      for (i = 0; i < S.lost.length; i++) drawBlock(c, S.lost[i], u, S.lost[i].rot);
      drawCrane(c, u);
    },
    drawTop: function (c, A, u) {
      var hearts = '';
      for (var k = 0; k < LIVES; k++) hearts += k < S.lives ? '♥ ' : '· ';
      X.text(c, hearts, A.W / 2, 0.6 * u, 0.4 * u, 'center', '#ff4a4a');
      var p = current();
      if (p && A.players.length > 1 && S.hang) X.text(c, 'Au tour de J' + p.n + (S.turnT < 4 ? ' · ' + Math.ceil(S.turnT) : ''), A.W / 2, 1.15 * u, 0.38 * u, 'center', p.color, true);
    },
    hudLine: function () {
      return '';
    },
    padMsg: function () {
      var p = current();
      return (p && A.players.length > 1 ? 'Au tour de J' + p.n + '. ' : '') + '◀ ▶ déplacent la grue, Lâcher fait tomber le bloc, Tourner le met debout.';
    }
  });

  function craneY() {
    return 1.6 * A.u;
  }

  function drawCrane(c, u) {
    var y = craneY();
    c.save();
    // Le rail, d'un bord à l'autre.
    c.fillStyle = '#ff9124';
    c.fillRect(0, y - 0.18 * u, A.W, 0.18 * u);
    c.strokeStyle = '#b35600';
    c.lineWidth = 0.04 * u;
    c.beginPath();
    for (var x = 0; x < A.W; x += 0.36 * u) {
      c.moveTo(x, y);
      c.lineTo(x + 0.18 * u, y - 0.18 * u);
      c.lineTo(x + 0.36 * u, y);
    }
    c.stroke();
    // Le chariot et le câble.
    c.fillStyle = '#020203';
    c.fillRect(S.crane - 0.3 * u, y - 0.05 * u, 0.6 * u, 0.22 * u);
    var h = S.hang;
    if (h) {
      var bx = S.crane + Math.sin(h.swing) * 0.25 * u;
      var by = y + 0.9 * u;
      c.strokeStyle = '#333';
      c.lineWidth = 0.04 * u;
      c.beginPath();
      c.moveTo(S.crane, y + 0.15 * u);
      c.lineTo(bx, by);
      c.stroke();
      drawBlock(c, { x: bx, y: by + h.h, w: h.w, h: h.h, color: h.color }, u, 0);
      // Où il tombera.
      c.strokeStyle = 'rgba(255,255,255,0.45)';
      c.setLineDash([0.1 * u, 0.15 * u]);
      c.beginPath();
      c.moveTo(bx, by + h.h);
      c.lineTo(bx, towerTop());
      c.stroke();
    }
    c.restore();
  }

  function drawBlock(c, b, u, rot) {
    c.save();
    c.translate(b.x, b.y - b.h / 2);
    if (rot) c.rotate(rot);
    if (root.ART) {
      // Une caisse en bois à la couleur du joueur, avec son ombre franche.
      c.fillStyle = 'rgba(0,0,0,0.3)';
      c.fillRect(-b.w / 2 + 0.06 * u, -b.h / 2 + 0.08 * u, b.w, b.h);
      root.ART.crate(c, b.w, b.h, b.color, u, A.dpr);
      c.restore();
      return;
    }
    c.fillStyle = b.color;
    c.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
    c.fillStyle = 'rgba(255,255,255,0.35)';
    c.fillRect(-b.w / 2, -b.h / 2, b.w, b.h * 0.18);
    c.strokeStyle = '#020203';
    c.lineWidth = 0.05 * u;
    c.strokeRect(-b.w / 2, -b.h / 2, b.w, b.h);
    c.restore();
  }
})(this);
