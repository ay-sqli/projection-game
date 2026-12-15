// Petit jeu « Lampe torche » : la pièce est plongée dans le noir, le pointeur de chaque téléphone est
// un faisceau de lumière. On cherche les gemmes cachées sur et autour des meubles (Tir pour les
// ramasser) et on attrape les fantômes en les gardant dans sa lumière. Saut : un éclair qui illumine
// tout un instant (et fige les fantômes). Avec l'aide, la lampe du joueur éclaire plus large et il
// attrape de plus loin. Écrit en ES5.
(function (root) {
  'use strict';
  // Réglages généraux (reglages.js) : flashs adoucis, clignotements ralentis, tremblements coupés.
  var FX = root.REGLAGES || { live: { calm: false, shake: true }, flash: function (a) { return a; }, hz: function (f) { return f; }, shake: function (v) { return v; } };

  var ARCADE = root.ARCADE;
  if (!ARCADE) return;
  var X = ARCADE.kit;
  var A = X.A;
  var WORLD = X.WORLD;

  var GEM_COLORS = ['#ff5ad1', '#5affc8', '#ffd25a', '#7aa8ff', '#ff7a5a'];
  var S = { gems: [], ghosts: [], flash: 0, dark: null, darkCtx: null, spawnT: 0, creakT: 5 };
  // Aide à la visée (aide 0, 1 ou 2) : la lumière et la prise de ce joueur sont plus larges.
  var AIM = [1, 1.35, 1.7];

  function help(p) {
    return p && X.help ? Math.max(0, Math.min(2, X.help(p) || 0)) : 0;
  }
  function aim(p) {
    return AIM[help(p)] || 1;
  }
  function label(p) {
    return X.label ? X.label(p) : 'J' + p.n;
  }

  // Le rayon de la lumière d'un joueur (sans joueur : celui d'une lampe ordinaire).
  function beam(p) {
    return 2.3 * A.u * (p ? aim(p) : 1);
  }

  function freeSpot() {
    var u = A.u;
    for (var k = 0; k < 40; k++) {
      var x = (0.05 + Math.random() * 0.9) * A.W;
      var y = (0.12 + Math.random() * 0.8) * A.H;
      if (!WORLD.insideSolid(A.world, x, y) && !WORLD.inHazard(A.world, x, y)) return { x: x, y: y };
    }
    return { x: A.W / 2, y: A.H / 2 - u };
  }

  function placeGems(n) {
    var list = X.spots(0.8 * A.u);
    S.gems = [];
    for (var i = 0; i < n; i++) {
      var s;
      // Deux gemmes sur trois posées sur un meuble, les autres flottent dans un coin sombre.
      if (list.length && i % 3) {
        s = list.splice(Math.floor(Math.random() * list.length), 1)[0];
        s = { x: s.x, y: s.y - 0.35 * A.u };
      } else s = freeSpot();
      S.gems.push({ x: s.x, y: s.y, color: GEM_COLORS[i % GEM_COLORS.length], got: false, ph: Math.random() * 6 });
    }
  }

  function addGhost() {
    var s = freeSpot();
    S.ghosts.push({
      x: s.x, y: s.y, vx: 0, vy: 0, tx: s.x, ty: s.y, lit: 0, litBy: null, caught: 0, hue: Math.random() * 360,
      ph: Math.random() * 6, moan: 0, freeze: 0
    });
  }

  // Le faisceau qui éclaire le plus ce point (null s'il est dans le noir).
  function lightAt(x, y) {
    var best = null;
    var bd = Infinity;
    for (var i = 0; i < A.players.length; i++) {
      var p = A.players[i];
      var R = beam(p);
      var d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
      if (d < R * R && d < bd) {
        bd = d;
        best = p;
      }
    }
    return best;
  }

  ARCADE.add('lampe', {
    state: S, // pour les tests
    duration: 90,
    start: function () {
      S.flash = 0;
      S.ghosts = [];
      S.spawnT = 6;
      placeGems(9);
      for (var i = 0; i < 3; i++) addGhost();
      A.players.forEach(function (p) { p.flashCool = 0; });
    },
    press: function (A, p, bit) {
      // La distance de prise : plus grande avec l'aide.
      var u = A.u * aim(p);
      if (bit === X.KEY.FIRE) {
        for (var i = 0; i < S.gems.length; i++) {
          var g = S.gems[i];
          if (!g.got && Math.abs(g.x - p.x) < 0.8 * u && Math.abs(g.y - p.y) < 0.8 * u) {
            g.got = true;
            p.pts += 10;
            X.Sound.play('coin');
            X.sparks(g.x, g.y, g.color, 12);
            return;
          }
        }
        // Un fantôme bien éclairé s'attrape aussi d'un coup.
        for (i = 0; i < S.ghosts.length; i++) {
          var gh = S.ghosts[i];
          if (!gh.caught && gh.lit > 0.35 && Math.abs(gh.x - p.x) < 0.9 * u && Math.abs(gh.y - p.y) < 0.9 * u) {
            catchGhost(gh, p);
            return;
          }
        }
        X.Sound.tone('sine', 300, 200, 0.06, 0.05);
      } else if (bit === X.KEY.JUMP) {
        if ((p.flashCool || 0) > 0) return;
        p.flashCool = 7;
        S.flash = 0.45;
        X.Sound.play('zap');
        S.ghosts.forEach(function (g) { g.freeze = 1.6; });
      }
    },
    update: function (A, dt, rdt) {
      var u = A.u;
      S.flash = Math.max(0, S.flash - rdt);
      A.players.forEach(function (p) { p.flashCool = Math.max(0, (p.flashCool || 0) - dt); });
      if (!dt) return;
      if (S.gems.every(function (g) { return g.got; })) {
        X.toast('Toutes les gemmes ! Nouvelles cachettes…', '#ffe066');
        placeGems(9);
      }
      S.spawnT -= dt;
      if (S.spawnT <= 0) {
        S.spawnT = 9;
        if (S.ghosts.filter(function (g) { return !g.caught; }).length < 6) addGhost();
      }
      S.creakT -= dt;
      if (S.creakT <= 0) {
        // Un craquement dans le noir, de temps en temps.
        S.creakT = 6 + Math.random() * 8;
        X.Sound.play('door');
      }
      for (var i = 0; i < S.ghosts.length; i++) {
        var g = S.ghosts[i];
        if (g.caught) {
          g.caught += dt;
          continue;
        }
        g.ph += dt;
        g.freeze = Math.max(0, g.freeze - dt);
        var by = lightAt(g.x, g.y);
        if (by && g.freeze <= 0) {
          g.lit += dt;
          if (g.litBy !== by) g.litBy = by;
          if (g.moan <= 0) {
            g.moan = 2.5;
            X.Sound.play('ghost');
          }
          // Il fuit la lumière, sans aller très vite.
          var dx = g.x - by.x;
          var dy = g.y - by.y;
          var d = Math.sqrt(dx * dx + dy * dy) || 1;
          g.vx += (dx / d) * 6 * u * dt;
          g.vy += (dy / d) * 6 * u * dt;
          if (g.lit >= 1.3) catchGhost(g, by);
        } else {
          g.lit = Math.max(0, g.lit - dt * 0.6);
          if (Math.abs(g.x - g.tx) < u && Math.abs(g.y - g.ty) < u) {
            var s = freeSpot();
            g.tx = s.x;
            g.ty = s.y;
          }
          g.vx += Math.sign(g.tx - g.x) * 2 * u * dt;
          g.vy += Math.sign(g.ty - g.y) * 2 * u * dt;
        }
        g.moan = Math.max(0, g.moan - dt);
        if (g.freeze > 0) {
          g.vx *= 0.8;
          g.vy *= 0.8;
        }
        var sp = Math.sqrt(g.vx * g.vx + g.vy * g.vy);
        var max = 2.2 * u;
        if (sp > max) {
          g.vx *= max / sp;
          g.vy *= max / sp;
        }
        g.x = Math.max(0.5 * u, Math.min(A.W - 0.5 * u, g.x + g.vx * dt));
        g.y = Math.max(0.8 * u, Math.min(A.H - 0.5 * u, g.y + g.vy * dt));
      }
      S.ghosts = S.ghosts.filter(function (g) { return !g.caught || g.caught < 0.8; });
    },
    draw: function (c, A, u) {
      // La pièce : papier peint bleu nuit et lambris, des meubles en bois sombre verni.
      var ART = root.ART;
      if (ART) {
        ART.backdrop(c, A, 'chambre');
      } else {
        var g = c.createLinearGradient(0, 0, 0, A.H);
        g.addColorStop(0, '#1b2238');
        g.addColorStop(1, '#0d1018');
        c.fillStyle = g;
        c.fillRect(0, 0, A.W, A.H);
      }
      X.drawShapes(c, { art: 'bois', fill: '#5a3f2a', stroke: '#2a1a10', width: 0.08 * u });
      var i;
      for (i = 0; i < S.gems.length; i++) {
        var gm = S.gems[i];
        if (gm.got) continue;
        var s = 0.28 * u;
        var y = gm.y + Math.sin(A.t * 2 + gm.ph) * 0.06 * u;
        if (ART) {
          ART.gem(c, gm.x, y, s, gm.color, A.t + gm.ph);
          continue;
        }
        c.fillStyle = gm.color;
        c.beginPath();
        c.moveTo(gm.x, y - s);
        c.lineTo(gm.x + s * 0.75, y - s * 0.2);
        c.lineTo(gm.x, y + s);
        c.lineTo(gm.x - s * 0.75, y - s * 0.2);
        c.closePath();
        c.fill();
        c.fillStyle = 'rgba(255,255,255,0.6)';
        c.beginPath();
        c.moveTo(gm.x, y - s);
        c.lineTo(gm.x + s * 0.3, y - s * 0.2);
        c.lineTo(gm.x - s * 0.3, y - s * 0.2);
        c.closePath();
        c.fill();
      }
      for (i = 0; i < S.ghosts.length; i++) drawGhost(c, S.ghosts[i], u, 1);
    },
    drawTop: function (c, A, u) {
      // Le noir, percé par les faisceaux des lampes.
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
      var night = A.status === 'end' ? 0.5 : 0.97 - FX.flash(S.flash * 1.6);
      d.fillStyle = 'rgba(0,0,6,' + Math.max(0.15, night).toFixed(3) + ')';
      d.fillRect(0, 0, A.W, A.H);
      d.globalCompositeOperation = 'destination-out';
      var R;
      for (var i = 0; i < A.players.length; i++) {
        var p = A.players[i];
        R = beam(p);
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
      // Lumière chaude de chaque lampe, et les yeux des fantômes qui brillent dans le noir.
      for (i = 0; i < A.players.length; i++) {
        var q = A.players[i];
        R = beam(q);
        var wg = c.createRadialGradient(q.x, q.y, 0, q.x, q.y, R);
        wg.addColorStop(0, 'rgba(255,240,200,0.12)');
        wg.addColorStop(1, 'rgba(255,240,200,0)');
        c.fillStyle = wg;
        c.beginPath();
        c.arc(q.x, q.y, R, 0, Math.PI * 2);
        c.fill();
        c.strokeStyle = q.color;
        c.globalAlpha = 0.5;
        c.lineWidth = Math.max(1, 0.04 * u);
        c.stroke();
        c.globalAlpha = 1;
      }
      for (i = 0; i < S.ghosts.length; i++) {
        var gh = S.ghosts[i];
        if (gh.caught || lightAt(gh.x, gh.y)) continue;
        var blink = Math.sin(A.t * 1.3 + gh.ph * 3) > -0.9 ? 1 : 0;
        if (!blink) continue;
        c.fillStyle = 'rgba(255,60,60,0.75)';
        c.beginPath();
        c.arc(gh.x - 0.12 * u, gh.y - 0.1 * u, 0.045 * u, 0, Math.PI * 2);
        c.arc(gh.x + 0.12 * u, gh.y - 0.1 * u, 0.045 * u, 0, Math.PI * 2);
        c.fill();
      }
    },
    hudLine: function () {
      var left = S.gems.filter(function (g) { return !g.got; }).length;
      return '💎 ' + left + '  👻 ' + S.ghosts.filter(function (g) { return !g.caught; }).length;
    },
    padMsg: function () {
      return 'Vise une gemme et appuie sur Attraper ; garde un fantôme dans ta lumière.';
    }
  });

  function catchGhost(g, p) {
    if (g.caught) return;
    g.caught = 0.001;
    p.pts += 25;
    X.Sound.play('secret');
    X.sparks(g.x, g.y, '#e8f4ff', 18);
    X.toast(label(p) + ' attrape un fantôme ! +25', p.color);
  }

  function drawGhost(c, g, u, alpha) {
    var s = 0.55 * u;
    var y = g.y + Math.sin(g.ph * 2) * 0.1 * u;
    var fade = g.caught ? Math.max(0, 1 - g.caught / 0.8) : 1;
    var scale = g.caught ? 1 - g.caught / 0.9 : 1;
    c.save();
    c.globalAlpha = alpha * fade * 0.85;
    c.translate(g.x, y);
    c.scale(scale, scale);
    c.fillStyle = g.lit > 0 ? 'hsl(' + Math.round(g.hue) + ',60%,' + Math.round(85 + g.lit * 8) + '%)' : '#e8eef8';
    c.beginPath();
    c.arc(0, -s * 0.2, s * 0.6, Math.PI, 0);
    c.lineTo(s * 0.6, s * 0.6);
    for (var k = 0; k < 4; k++) {
      var x0 = s * 0.6 - ((k + 0.5) * s * 1.2) / 4;
      c.quadraticCurveTo(x0, s * (k % 2 ? 0.75 : 0.35) + Math.sin(g.ph * 6 + k) * 0.04 * u, s * 0.6 - ((k + 1) * s * 1.2) / 4, s * 0.6);
    }
    c.closePath();
    c.fill();
    c.fillStyle = '#1a1a2a';
    c.beginPath();
    c.ellipse ? c.ellipse(-s * 0.2, -s * 0.25, s * 0.09, s * 0.14, 0, 0, Math.PI * 2) : c.arc(-s * 0.2, -s * 0.25, s * 0.1, 0, Math.PI * 2);
    c.fill();
    c.beginPath();
    c.ellipse ? c.ellipse(s * 0.2, -s * 0.25, s * 0.09, s * 0.14, 0, 0, Math.PI * 2) : c.arc(s * 0.2, -s * 0.25, s * 0.1, 0, Math.PI * 2);
    c.fill();
    // Jauge : plus il reste dans la lumière, plus elle se remplit.
    if (g.lit > 0 && !g.caught) {
      c.strokeStyle = '#ffe066';
      c.lineWidth = 0.06 * u;
      c.beginPath();
      c.arc(0, 0, s * 0.95, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * g.lit) / 1.3);
      c.stroke();
    }
    c.restore();
  }
})(this);
