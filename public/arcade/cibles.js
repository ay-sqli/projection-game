// Petit jeu « Tir aux cibles » : des cibles sortent de derrière les vrais meubles (elles sont
// dessinées derrière les formes, qui les cachent en partie), restent un instant, puis replongent.
// On vise avec le téléphone et on tire. Les cibles dorées valent cher, les bombes font perdre des
// points. Six balles, Saut pour recharger. Avec l'aide, les cibles sont plus faciles à toucher pour ce
// joueur (pas les bombes). Écrit en ES5.
(function (root) {
  'use strict';
  // Réglages généraux (reglages.js) : flashs adoucis, clignotements ralentis, tremblements coupés.
  var FX = root.REGLAGES || { live: { calm: false, shake: true }, flash: function (a) { return a; }, hz: function (f) { return f; }, shake: function (v) { return v; } };

  var ARCADE = root.ARCADE;
  if (!ARCADE) return;
  var X = ARCADE.kit;
  var A = X.A;

  var AMMO = 6;
  // Aide à la visée (aide 0, 1 ou 2) : la cible compte plus large pour ce joueur.
  var AIM = [1, 1.35, 1.7];
  var S = { targets: [], spawnT: 0, holes: [] };

  function help(p) {
    return p && X.help ? Math.max(0, Math.min(2, X.help(p) || 0)) : 0;
  }
  function label(p) {
    return X.label ? X.label(p) : 'J' + p.n;
  }

  // Une cible sort de derrière le haut d'une forme (ou d'un côté, ou du bas de l'image).
  function spawn() {
    var u = A.u;
    var pieces = A.world.pieces.filter(function (pc) { return pc.tops && pc.tops.length && pc.id !== '__sol'; });
    var r = Math.random();
    var kind = r < 0.12 ? 'bombe' : r < 0.22 ? 'or' : 'cible';
    var size = (kind === 'or' ? 0.35 : 0.55) * u;
    var t = { kind: kind, r: size, t: 0, life: kind === 'or' ? 1.4 : 2 + Math.random() * 1.2, hit: 0, dir: 0 };
    if (pieces.length && Math.random() < 0.8) {
      var pc = pieces[Math.floor(Math.random() * pieces.length)];
      var chain = pc.tops[Math.floor(Math.random() * pc.tops.length)];
      var k = Math.floor(Math.random() * (chain.length - 1));
      var f = Math.random();
      var x = chain[k][0] + (chain[k + 1][0] - chain[k][0]) * f;
      var y = chain[k][1] + (chain[k + 1][1] - chain[k][1]) * f;
      // Monte de derrière le bord du meuble.
      t.x = x;
      t.y0 = y + size * 1.2;
      t.y1 = y - size * 1.3;
    } else {
      t.x = (0.1 + Math.random() * 0.8) * A.W;
      t.y0 = A.H + size * 1.3;
      t.y1 = A.H - size * 2.5;
    }
    if (t.y1 < size + 1.2 * u) t.y1 = size + 1.2 * u;
    t.y = t.y0;
    S.targets.push(t);
  }

  function rise(t) {
    // Monte vite, reste, redescend.
    var up = Math.min(1, t.t / 0.25);
    var down = Math.min(1, Math.max(0, (t.life - t.t) / 0.25));
    return Math.min(up, down);
  }

  ARCADE.add('cibles', {
    state: S, // pour les tests
    duration: 60,
    start: function () {
      S.targets = [];
      S.holes = [];
      S.spawnT = 0.5;
      A.players.forEach(function (p) {
        p.ammo = AMMO;
        p.reload = 0;
      });
    },
    join: function (A, p) {
      p.ammo = AMMO;
      p.reload = 0;
    },
    press: function (A, p, bit) {
      var u = A.u;
      if (bit === X.KEY.JUMP) {
        if (p.ammo < AMMO && p.reload <= 0) {
          p.reload = 0.6;
          X.Sound.play('reel');
        }
        return;
      }
      if (p.reload > 0) return;
      if (p.ammo <= 0) {
        X.Sound.play('click');
        X.toast(label(p) + ' : recharge (Saut) !', p.color);
        return;
      }
      p.ammo--;
      X.Sound.play('shoot');
      // La cible la plus en avant sous le viseur.
      var aim = AIM[help(p)] || 1;
      for (var i = S.targets.length - 1; i >= 0; i--) {
        var t = S.targets[i];
        if (t.hit) continue;
        var dx = p.x - t.x;
        var dy = p.y - t.y;
        // L'aide élargit les cibles, pas les bombes (elle ne doit pas faire perdre de points).
        var r = t.kind === 'bombe' ? t.r : t.r * aim;
        if (dx * dx + dy * dy > r * r) continue;
        // Une cible cachée derrière un meuble ne se touche pas : le meuble prend la balle.
        if (X.WORLD.insideSolid(A.world, p.x, p.y)) break;
        t.hit = 0.001;
        var d = Math.sqrt(dx * dx + dy * dy) / r;
        if (t.kind === 'bombe') {
          p.pts = Math.max(0, p.pts - 20);
          X.Sound.play('explode');
          X.sparks(t.x, t.y, '#ff8a3d', 24);
          X.toast('Boum ! ' + label(p) + ' −20', '#ff8a3d');
        } else {
          var pts = t.kind === 'or' ? 50 : d < 0.3 ? 30 : d < 0.65 ? 20 : 10;
          p.pts += pts;
          X.Sound.play(t.kind === 'or' ? 'chest' : 'balloon');
          X.sparks(t.x, t.y, t.kind === 'or' ? '#ffe066' : '#ffffff', 14);
          S.holes.push({ x: p.x, y: p.y, t: 0.8, text: '+' + pts, color: p.color });
        }
        return;
      }
      S.holes.push({ x: p.x, y: p.y, t: 0.4, text: '', color: p.color });
    },
    update: function (A, dt, rdt) {
      var i;
      A.players.forEach(function (p) {
        if (p.reload > 0) {
          p.reload -= rdt;
          if (p.reload <= 0) p.ammo = AMMO;
        }
      });
      for (i = 0; i < S.holes.length; i++) S.holes[i].t -= rdt;
      S.holes = S.holes.filter(function (h) { return h.t > 0; });
      if (!dt) return;
      S.spawnT -= dt;
      // Les cibles sortent de plus en plus vite au fil de la partie (quelle que soit sa durée).
      var rate = 0.9 - Math.min(0.5, ((A.dur || 60) - A.left) * 0.008);
      if (S.spawnT <= 0) {
        S.spawnT = rate * (0.6 + Math.random() * 0.8);
        if (S.targets.length < 8) spawn();
      }
      for (i = 0; i < S.targets.length; i++) {
        var t = S.targets[i];
        if (t.hit) {
          t.hit += dt;
          t.y += A.u * 6 * dt;
          continue;
        }
        t.t += dt;
        t.y = t.y0 + (t.y1 - t.y0) * rise(t);
      }
      S.targets = S.targets.filter(function (t) { return t.hit ? t.hit < 0.5 : t.t < t.life; });
    },
    draw: function (c, A, u) {
      // Un stand de fête foraine : rideau de velours rouge, lambrequin doré.
      var ART = root.ART;
      if (ART) {
        ART.backdrop(c, A, 'rideau');
      } else {
        c.fillStyle = '#3a0d14';
        c.fillRect(0, 0, A.W, A.H);
      }
      // Les cibles d'abord : les meubles (des comptoirs en bois, bord doré) passent devant.
      for (var i = 0; i < S.targets.length; i++) drawTarget(c, S.targets[i], u);
      X.drawShapes(c, {
        art: 'comptoir',
        fill: function (pc) { return pc.id === '__sol' ? '#2a1c10' : '#7a5230'; },
        stroke: '#f2c14e', width: 0.07 * u
      });
      if (ART) {
        ART.bulbs(c, A, { colors: ['#ffd426', '#ff7a59', '#fff4c2'], step: 0.55 * u, inset: 0.1 });
        ART.vignette(c, A, 0.55);
      }
    },
    drawTop: function (c, A, u) {
      for (var i = 0; i < S.holes.length; i++) {
        var h = S.holes[i];
        c.globalAlpha = Math.min(1, h.t / 0.3);
        c.fillStyle = '#111';
        c.beginPath();
        c.arc(h.x, h.y, 0.06 * u, 0, Math.PI * 2);
        c.fill();
        if (h.text) X.text(c, h.text, h.x, h.y - (1 - h.t) * u, 0.4 * u, 'center', h.color);
      }
      c.globalAlpha = 1;
      for (i = 0; i < A.players.length; i++) {
        var p = A.players[i];
        X.crosshair(c, p);
        // Balles restantes sous le viseur.
        for (var k = 0; k < AMMO; k++) {
          c.fillStyle = k < p.ammo ? p.color : 'rgba(255,255,255,0.15)';
          c.fillRect(p.x - 0.45 * u + k * 0.16 * u, p.y + 0.75 * u, 0.1 * u, 0.22 * u);
        }
        if (p.reload > 0) X.text(c, 'Recharge…', p.x, p.y + 1.2 * u, 0.26 * u, 'center', p.color);
      }
    },
    padMsg: function () {
      return 'Vise et tire ! Saut pour recharger. Pas les bombes !';
    }
  });

  function drawTarget(c, t, u) {
    var r = t.r;
    if (root.ART) {
      drawTargetArt(c, t, u, r);
      return;
    }
    // Le piquet.
    c.fillStyle = '#c9a26b';
    c.fillRect(t.x - 0.05 * u, t.y, 0.1 * u, r * 2.5);
    if (t.kind === 'bombe') {
      c.fillStyle = '#1b1b22';
      c.beginPath();
      c.arc(t.x, t.y, r * 0.85, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = '#c9a26b';
      c.lineWidth = 0.05 * u;
      c.beginPath();
      c.moveTo(t.x + r * 0.4, t.y - r * 0.7);
      c.quadraticCurveTo(t.x + r * 0.8, t.y - r * 1.2, t.x + r * 0.5, t.y - r * 1.35);
      c.stroke();
      if (Math.floor(t.t * FX.hz(6) * 2) % 2) {
        c.fillStyle = '#ffd23f';
        c.beginPath();
        c.arc(t.x + r * 0.5, t.y - r * 1.35, 0.08 * u, 0, Math.PI * 2);
        c.fill();
      }
      X.text(c, '✕', t.x, t.y, r * 0.8, 'center', '#ff5a5f');
      return;
    }
    var rings = t.kind === 'or' ? ['#fff4b0', '#ffd23f', '#d49a00'] : ['#ffffff', '#e8323c', '#ffffff', '#e8323c'];
    for (var i = 0; i < rings.length; i++) {
      c.fillStyle = rings[i];
      c.beginPath();
      c.arc(t.x, t.y, r * (1 - i / rings.length), 0, Math.PI * 2);
      c.fill();
    }
    if (t.kind === 'or') X.K.star(c, t.x, t.y, r * 0.5, '#fff8d0');
  }

  // Les cibles de stand : un piquet en bois, une cible peinte cerclée de métal, cernée d'encre ;
  // la bombe, ronde et noire, avec sa mèche qui crépite.
  function drawTargetArt(c, t, u, r) {
    var INK = '#020203';
    var lw = Math.max(1.5, 0.05 * u);
    c.save();
    c.lineJoin = 'round';
    // Le piquet.
    c.fillStyle = '#8a5a2a';
    c.fillRect(t.x - 0.07 * u, t.y, 0.14 * u, r * 2.5);
    c.fillStyle = '#c48a4a';
    c.fillRect(t.x - 0.07 * u, t.y, 0.05 * u, r * 2.5);
    c.strokeStyle = INK;
    c.lineWidth = lw;
    c.strokeRect(t.x - 0.07 * u, t.y, 0.14 * u, r * 2.5);
    // Ombre franche.
    c.fillStyle = 'rgba(0,0,0,0.4)';
    c.beginPath();
    c.arc(t.x + 0.08 * u, t.y + 0.1 * u, r, 0, Math.PI * 2);
    c.fill();
    if (t.kind === 'bombe') {
      c.fillStyle = '#23232c';
      c.beginPath();
      c.arc(t.x, t.y, r * 0.88, 0, Math.PI * 2);
      c.fill();
      c.lineWidth = lw;
      c.strokeStyle = INK;
      c.stroke();
      c.fillStyle = 'rgba(255,255,255,0.35)';
      c.beginPath();
      c.arc(t.x - r * 0.32, t.y - r * 0.35, r * 0.22, 0, Math.PI * 2);
      c.fill();
      // Le bouchon et la mèche.
      c.fillStyle = '#5a5a66';
      c.fillRect(t.x + r * 0.2, t.y - r * 0.95, r * 0.4, r * 0.3);
      c.strokeRect(t.x + r * 0.2, t.y - r * 0.95, r * 0.4, r * 0.3);
      c.strokeStyle = '#c9a26b';
      c.lineWidth = 0.05 * u;
      c.beginPath();
      c.moveTo(t.x + r * 0.4, t.y - r * 0.95);
      c.quadraticCurveTo(t.x + r * 0.8, t.y - r * 1.35, t.x + r * 0.55, t.y - r * 1.5);
      c.stroke();
      var fl = 0.6 + 0.4 * Math.sin(t.t * 40);
      root.ART.sparkle(c, t.x + r * 0.55, t.y - r * 1.5, 0.16 * u * fl, '#ffd23f');
      root.ART.sparkle(c, t.x + r * 0.55, t.y - r * 1.5, 0.08 * u * fl, '#ffffff');
      // Tête de mort.
      c.fillStyle = '#f4f0e8';
      c.beginPath();
      c.arc(t.x, t.y - r * 0.08, r * 0.32, 0, Math.PI * 2);
      c.fill();
      c.fillRect(t.x - r * 0.18, t.y + r * 0.12, r * 0.36, r * 0.18);
      c.fillStyle = '#23232c';
      c.beginPath();
      c.arc(t.x - r * 0.12, t.y - r * 0.1, r * 0.09, 0, Math.PI * 2);
      c.arc(t.x + r * 0.12, t.y - r * 0.1, r * 0.09, 0, Math.PI * 2);
      c.fill();
      c.restore();
      return;
    }
    var gold = t.kind === 'or';
    var rings = gold ? ['#fff4b0', '#ffd23f', '#d49a00', '#ffd23f'] : ['#ffffff', '#e8323c', '#ffffff', '#e8323c', '#ffd23f'];
    // Le cerclage de métal.
    c.fillStyle = gold ? '#8a5a08' : '#3a3f4a';
    c.beginPath();
    c.arc(t.x, t.y, r * 1.08, 0, Math.PI * 2);
    c.fill();
    for (var i = 0; i < rings.length; i++) {
      c.fillStyle = rings[i];
      c.beginPath();
      c.arc(t.x, t.y, r * (1 - i / rings.length), 0, Math.PI * 2);
      c.fill();
    }
    // Relief : un reflet en haut, de l'ombre en bas.
    var g = c.createLinearGradient(0, t.y - r, 0, t.y + r);
    g.addColorStop(0, 'rgba(255,255,255,0.35)');
    g.addColorStop(0.5, 'rgba(255,255,255,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.25)');
    c.fillStyle = g;
    c.beginPath();
    c.arc(t.x, t.y, r, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = lw;
    c.beginPath();
    c.arc(t.x, t.y, r * 1.08, 0, Math.PI * 2);
    c.stroke();
    // Les rivets.
    c.fillStyle = gold ? '#fff1b0' : '#c8d0dc';
    for (var k = 0; k < 8; k++) {
      var a = (k / 8) * Math.PI * 2;
      c.beginPath();
      c.arc(t.x + Math.cos(a) * r * 1.04, t.y + Math.sin(a) * r * 1.04, 0.025 * u, 0, Math.PI * 2);
      c.fill();
    }
    if (gold) {
      X.K.star(c, t.x, t.y, r * 0.45, '#fff8d0');
      root.ART.sparkle(c, t.x - r * 0.5, t.y - r * 0.55, r * 0.35 * (0.5 + 0.5 * Math.sin(t.t * 6)), '#ffffff');
    }
    c.restore();
  }
})(this);
