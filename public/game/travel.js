// Le passage vers la salle 3D : à la fin d'un niveau, le coin s'ouvre comme dans la vue 3D
// (view/portal.js, vu depuis la place du spectateur), les héros sautent dans l'ouverture et partent
// au fond de la salle, vers la porte du coucher de soleil. Puis le niveau suivant commence.
// Réglage « Passage 3D » de la télécommande (activé par défaut). Pas dans les modes contre les amis.
// Écrit en ES5.
(function (root) {
  'use strict';

  var GAME = root.GAME;
  if (!GAME || !GAME.addPart) return;
  var K = GAME.kit;
  var G = K.G;
  var Sound = K.Sound;

  var DUR = 5.8; // durée totale, en secondes
  var JUMP_AT = 2.3; // les héros sautent quand le coin est à moitié ouvert
  var JUMP_DUR = 2.2;

  var T = { on: false, t: 0, room: null, roomOf: null, fd: null, eye: null, jumpers: [], door: null, sill: null, played: false };

  function available() {
    return G.settings && G.settings.travel && !G.versus && G.frame && root.PORTAL && root.SPACE;
  }

  function room() {
    var view = (G.stateRef && G.stateRef.view) || {};
    var key = G.frame;
    if (T.roomOf !== key || T.viewKey !== JSON.stringify(view)) {
      T.roomOf = key;
      T.viewKey = JSON.stringify(view);
      T.room = root.SPACE.buildRoom(G.frame, G.sw, G.sh, root.SPACE.cleanView(view).angle);
      T.eye = root.SPACE.eyePos(view);
    }
    return T.room;
  }

  // Un point de la salle, vu depuis la place du spectateur, sur le mur où il tombe.
  function bandPoint(rm, p) {
    for (var i = 0; i < rm.walls.length; i++) {
      var w = rm.walls[i];
      var q = root.SPACE.toBandT(rm, w, T.eye, p);
      if (q && q[0] >= w.gx - 1 && q[0] <= w.gx + w.gw + 1) return q;
    }
    return null;
  }

  function smooth(x) {
    x = Math.max(0, Math.min(1, x));
    return x * x * (3 - 2 * x);
  }

  GAME.addPart({
    reset: function () {
      T.on = false;
    },
    level: function () {
      T.on = false;
    },
    won: function () {
      if (!available()) return;
      var rm = room();
      T.on = true;
      T.t = 0;
      T.played = false;
      G.timer = DUR;
      var H = root.PORTAL.HALL;
      // Le seuil (bas de l'ouverture, à l'arête) et la porte du fond de la salle.
      var op = root.PORTAL.OPEN;
      T.sill = { x: rm.ax, y: rm.GH * (1 - op.sill) };
      var door = bandPoint(rm, [0, H.floor + 0.25, H.back + 0.2]);
      T.door = door ? { x: door[0], y: door[1], k: door[2] } : { x: rm.ax, y: rm.GH * 0.55, k: 0.2 };
      T.jumpers = [];
      G.players.forEach(function (p, i) {
        if (!p.hero) return;
        T.jumpers.push({ p: p, x: p.hero.x, y: p.hero.y, delay: i * 0.18 });
      });
      Sound.play('secret');
    },
    always: function (dt) {
      if (!T.on) return;
      if (G.status !== 'win') {
        T.on = false;
        return;
      }
      T.t += dt;
      if (!T.played && T.t > JUMP_AT) {
        T.played = true;
        Sound.play('warp');
      }
      // Les fusées du niveau gagné attendent : on regarde le coin.
      G.fwTimer = 1;
    },
    hideHeroes: function () {
      return T.on;
    },
    // La salle derrière le terrain : seulement dans la fente qui s'ouvre.
    drawBack: function (c) {
      if (!T.on) return;
      var rm = room();
      var since = T.t;
      T.fd = root.PORTAL.prepare(rm, T.eye, G.t, since);
      var op = T.fd.open;
      var lw = Math.max(1, rm.GH / 320);
      var pad = 12 * lw;
      for (var i = 0; i < rm.walls.length; i++) {
        var w = rm.walls[i];
        var x0 = Math.max(w.gx, op.lo - pad);
        var x1 = Math.min(w.gx + w.gw, op.hi + pad);
        if (x1 - x0 < 0.5) continue;
        c.save();
        c.beginPath();
        c.rect(x0, op.y0 - pad, x1 - x0, op.y1 - op.y0 + 2 * pad);
        c.clip();
        // Fondu à l'entrée, pour ne pas couper le décor d'un coup.
        c.globalAlpha = smooth(since / 0.6);
        root.PORTAL.drawWall(c, rm, w, T.fd, lw);
        c.restore();
      }
    },
    drawFront: function (c) {
      if (!T.on) return;
      drawJumpers(c);
      // Fondu au blanc avant le niveau suivant.
      var end = DUR - G.timer;
      var f = smooth((end - (DUR - 0.7)) / 0.5);
      if (f > 0) {
        c.fillStyle = 'rgba(255,244,225,' + f.toFixed(3) + ')';
        c.fillRect(0, 0, G.W, G.H);
      }
    }
  });

  // Un saut en arc jusqu'au seuil, puis la course vers la porte du fond, de plus en plus petit.
  // Devant le terrain (sinon les collines du bas les cachent) ; une fois entrés, coupés à l'ouverture.
  function drawJumpers(c) {
    var u = G.world.u;
    T.jumpers.forEach(function (j) {
      var p = j.p;
      if (!p.hero) return;
      var k = (T.t - JUMP_AT - j.delay) / JUMP_DUR;
      var x;
      var y;
      var s = 1;
      var into = false;
      if (k <= 0) {
        x = j.x;
        y = j.y;
      } else if (k < 0.45) {
        var a = k / 0.45;
        x = j.x + (T.sill.x - j.x) * a;
        var top = Math.min(j.y, T.sill.y) - 2.5 * u;
        y = (1 - a) * (1 - a) * j.y + 2 * a * (1 - a) * top + a * a * T.sill.y;
      } else {
        var b = smooth((k - 0.45) / 0.55);
        into = true;
        x = T.sill.x + (T.door.x - T.sill.x) * b;
        y = T.sill.y + (T.door.y - T.sill.y) * b - Math.abs(Math.sin(b * Math.PI * 4)) * 0.3 * u * (1 - b);
        s = 1 + (Math.max(0.12, T.door.k / 1) - 1) * b;
        if (k >= 1) s = Math.max(0, s * (1 - (k - 1) * 3));
      }
      if (s <= 0.01) return;
      var h = p.hero;
      h.face = (into ? T.door.x : T.sill.x) >= x ? 1 : -1;
      h.inv = 0;
      c.save();
      if (into && T.fd) {
        var op = T.fd.open;
        c.beginPath();
        c.rect(op.lo, op.y0, op.hi - op.lo, op.y1 - op.y0);
        c.clip();
      }
      c.translate(x, y);
      c.scale(s, s);
      c.translate(-h.x, -h.y);
      K.drawHero(c, u, p);
      c.restore();
    });
  }

  GAME.travelState = function () {
    return T;
  };
})(this);
