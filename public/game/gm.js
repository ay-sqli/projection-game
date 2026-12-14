// Maître du jeu : un téléphone ne joue pas, il voit le niveau en petit et pose du doigt, pendant la
// partie, des loups, des aigles, des pics et des rochers. Chaque pose coûte de l'énergie, qui revient
// avec le temps. Il marque des points quand ses pièges touchent un héros.
// Messages venus du téléphone : { on: true/false } puis { place, x, y } (x, y de 0 à 1 dans le jeu).
// Module du jeu (game.js), écrit en ES5.
(function (root) {
  'use strict';

  var GAME = root.GAME;
  if (!GAME || !GAME.kit) return;
  var K = GAME.kit;
  var G = K.G;
  var WORLD = K.WORLD;

  var MAX = 10;
  var REGEN = 0.8; // énergie par seconde
  var COST = { loup: 3, aigle: 4, pics: 2, rocher: 2 };

  var M = {
    energy: MAX,
    score: 0,
    traps: [], // pics : { x, y, w, t, life }
    rocks: [], // rochers : { x, y, vy, warn, r }
    marks: [], // ronds de pose : { x, y, t, ok }
    msg: '',
    msgT: 0,
    terrainAt: 0,
    terrainKey: '',
    terrain: null
  };

  function say(str) {
    M.msg = str;
    M.msgT = 2.5;
  }

  function nearHero(x, y, dist) {
    var list = K.live();
    for (var i = 0; i < list.length; i++) {
      var h = list[i].hero;
      if (Math.abs(h.x - x) < dist && Math.abs(h.y - 0.5 * G.world.u - y) < dist) return true;
    }
    return false;
  }

  function groundBelow(x, y) {
    var u = G.world.u;
    var hit = WORLD.floorAt(G.world, x, y - 0.3 * u, G.H + u);
    return hit && !hit.floor.oneWay ? hit : hit;
  }

  function place(kind, nx, ny) {
    if (!G.world || (G.status !== 'play' && G.status !== 'ready')) return;
    var u = G.world.u;
    var x = Math.max(0.3 * u, Math.min(G.W - 0.3 * u, nx * G.W));
    var y = Math.max(0, Math.min(G.H, ny * G.H));
    var cost = COST[kind];
    if (!cost) return;
    if (M.energy < cost) {
      say('Pas assez d\'énergie');
      M.marks.push({ x: x, y: y, t: 0.6, ok: false });
      return;
    }
    if (kind !== 'aigle' && kind !== 'rocher' && nearHero(x, y, 2.2 * u)) {
      say('Trop près d\'un héros');
      M.marks.push({ x: x, y: y, t: 0.6, ok: false });
      return;
    }
    var hit;
    if (kind === 'loup') {
      hit = groundBelow(x, y);
      if (!hit || WORLD.inHazard(G.world, x, hit.y - 0.2 * u)) {
        say('Pas de sol ici');
        return;
      }
      var target = K.live()[0];
      var w = K.makeWolf(x, hit.y, target && target.hero.x < x ? -1 : 1);
      w.gm = true;
      G.wolves.push(w);
      smoke(x, hit.y - 0.4 * u);
    } else if (kind === 'aigle') {
      var e = K.makeEagle(Math.max(1.2 * u, Math.min(G.H * 0.7, y)), x < G.W / 2 ? 1 : -1, (4 + Math.random()) * u, 0);
      e.gm = true;
      G.eagles.push(e);
    } else if (kind === 'pics') {
      hit = groundBelow(x, y);
      if (!hit) {
        say('Pas de sol ici');
        return;
      }
      M.traps.push({ x: x, y: hit.y, w: 1.1 * u, t: 0, life: 22, floor: hit.floor });
      smoke(x, hit.y - 0.2 * u);
    } else if (kind === 'rocher') {
      M.rocks.push({ x: x, y: -0.6 * u, vy: 0, warn: 0.9, r: 0.45 * u, spin: 0 });
    }
    M.energy -= cost;
    M.marks.push({ x: x, y: y, t: 0.6, ok: true });
    K.Sound.play('pop');
  }

  function smoke(x, y) {
    var u = G.world.u;
    for (var i = 0; i < 12; i++) {
      K.particle(x + (Math.random() - 0.5) * 0.6 * u, y, (Math.random() - 0.5) * 2 * u, -Math.random() * 2 * u, 0.7, i % 2 ? '#b38cff' : '#6b4fa0', 0.12 * u, -1 * u);
    }
  }

  function step(dt) {
    if (!G.gmSrc || !G.world) return;
    var u = G.world.u;
    M.energy = Math.min(MAX, M.energy + REGEN * dt);
    M.msgT = Math.max(0, M.msgT - dt);
    var i;
    for (i = 0; i < M.traps.length; i++) {
      var t = M.traps[i];
      t.t += dt;
      t.life -= dt;
      if (t.floor && t.floor.piece && t.floor.piece.gone) t.life = 0;
    }
    M.traps = M.traps.filter(function (t) { return t.life > 0; });
    for (i = 0; i < M.rocks.length; i++) {
      var r = M.rocks[i];
      if (r.warn > 0) {
        r.warn -= dt;
        continue;
      }
      r.vy += 30 * u * dt;
      var ny = r.y + r.vy * dt;
      var hit = WORLD.floorAt(G.world, r.x, r.y + r.r, ny + r.r);
      r.spin += dt * 6;
      if (hit || ny > G.H + u || WORLD.insideSolid(G.world, r.x, ny + r.r)) {
        r.dead = true;
        K.dust(r.x, hit ? hit.y : ny, 8);
        K.Sound.play('crumble');
        for (var k = 0; k < 6; k++) K.particle(r.x, (hit ? hit.y : ny) - 0.1 * u, (Math.random() - 0.5) * 4 * u, -Math.random() * 4 * u, 0.7, '#7c746a', 0.09 * u, 18 * u);
        continue;
      }
      r.y = ny;
    }
    M.rocks = M.rocks.filter(function (r) { return !r.dead; });
  }

  function always(dt) {
    for (var i = 0; i < M.marks.length; i++) M.marks[i].t -= dt;
    M.marks = M.marks.filter(function (m) { return m.t > 0; });
  }

  function hitHero(p) {
    if (!G.gmSrc) return false;
    var h = p.hero;
    var u = G.world.u;
    if (h.inv > 0) return false;
    var i;
    for (i = 0; i < M.traps.length; i++) {
      var t = M.traps[i];
      if (t.t < 0.8) continue; // les pics sortent du sol avant de piquer
      if (Math.abs(h.x - t.x) < t.w / 2 + h.w / 2 && Math.abs(h.y - t.y) < 0.4 * u) {
        M.score += 1;
        K.hurt(p, t.x);
        return !p.hero;
      }
    }
    for (i = 0; i < M.rocks.length; i++) {
      var r = M.rocks[i];
      if (r.warn > 0) continue;
      if (Math.abs(h.x - r.x) < r.r + h.w / 2 && r.y + r.r > h.y - h.h && r.y - r.r < h.y) {
        r.dead = true;
        M.score += 1;
        K.boom(r.x, r.y, 1.2 * u);
        K.hurt(p, r.x);
        return !p.hero;
      }
    }
    return false;
  }

  // Un héros touché par un ennemi posé par le maître du jeu rapporte aussi un point.
  function hurtBy(p) {
    if (!G.gmSrc || !p.hero) return;
    var u = G.world.u;
    var h = p.hero;
    var near = G.wolves.concat(G.eagles).some(function (e) {
      return e.gm && !e.dead && Math.abs(e.x - h.x) < 1.2 * u && Math.abs(e.y - h.y) < 1.5 * u;
    });
    if (near) M.score += 1;
  }

  // ---------- dessin ----------

  function drawMid(c, u) {
    var i;
    for (i = 0; i < M.traps.length; i++) {
      var t = M.traps[i];
      var out = Math.min(1, t.t / 0.8);
      var n = 5;
      c.fillStyle = out < 1 ? 'rgba(200,200,215,0.6)' : '#c8ccd6';
      c.strokeStyle = '#4a4f5a';
      c.lineWidth = Math.max(1, 0.03 * u);
      if (t.life < 2 && Math.floor(G.t * 10) % 2) continue;
      for (var k = 0; k < n; k++) {
        var x0 = t.x - t.w / 2 + (k * t.w) / n;
        c.beginPath();
        c.moveTo(x0, t.y);
        c.lineTo(x0 + t.w / n / 2, t.y - 0.35 * u * out);
        c.lineTo(x0 + t.w / n, t.y);
        c.closePath();
        c.fill();
        c.stroke();
      }
    }
  }

  function drawFront(c, u) {
    var i;
    for (i = 0; i < M.rocks.length; i++) {
      var r = M.rocks[i];
      if (r.warn > 0) {
        // Avertissement : une flèche qui clignote en haut.
        if (Math.floor(G.t * 10) % 2) K.text(c, '▼', r.x, 0.4 * u, 0.5 * u, 'center', '#ff8a5c');
        continue;
      }
      c.save();
      c.translate(r.x, r.y);
      c.rotate(r.spin);
      c.fillStyle = '#8a8178';
      c.beginPath();
      for (var k = 0; k < 7; k++) {
        var a = (k / 7) * Math.PI * 2;
        var rr = r.r * (0.85 + 0.15 * Math.sin(k * 2.7));
        if (k) c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
        else c.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      c.closePath();
      c.fill();
      c.strokeStyle = '#4b453f';
      c.lineWidth = Math.max(1, 0.04 * u);
      c.stroke();
      c.restore();
    }
    for (i = 0; i < M.marks.length; i++) {
      var m = M.marks[i];
      var a2 = m.t / 0.6;
      c.strokeStyle = m.ok ? 'rgba(179,140,255,' + a2.toFixed(2) + ')' : 'rgba(255,90,90,' + a2.toFixed(2) + ')';
      c.lineWidth = 0.08 * u;
      c.beginPath();
      c.arc(m.x, m.y, (1 - a2) * 1.2 * u + 0.2 * u, 0, Math.PI * 2);
      c.stroke();
    }
    // Les ennemis du maître du jeu ont un petit halo violet.
    G.wolves.concat(G.eagles).forEach(function (e) {
      if (!e.gm || e.dead || e.delay > 0) return;
      c.fillStyle = 'rgba(179,140,255,0.5)';
      c.beginPath();
      c.arc(e.x, e.y - (e.eagle ? 0.6 : 0.9) * u, 0.08 * u, 0, Math.PI * 2);
      c.fill();
    });
  }

  function drawHud(c, u) {
    if (!G.gmSrc) return;
    var x = G.W / 2;
    var y = G.H - 0.45 * u;
    K.text(c, 'Maître du jeu : ' + M.score + ' pts', x, y, 0.32 * u, 'center', '#d6c2ff');
  }

  // Le niveau en petit pour le téléphone du maître du jeu : les formes, en points de 0 à 1.
  function terrain() {
    var key = G.geoKey;
    if (M.terrain && M.terrainKey === key) return M.terrain;
    M.terrainKey = key;
    M.terrain = G.world.pieces.slice(0, 30).map(function (pc) {
      var pts = pc.poly;
      var stepN = Math.max(1, Math.ceil(pts.length / 30));
      var out = [];
      for (var i = 0; i < pts.length; i += stepN) out.push([Math.round((pts[i][0] / G.W) * 1000) / 1000, Math.round((pts[i][1] / G.H) * 1000) / 1000]);
      return { m: pc.mat, p: out };
    });
    return M.terrain;
  }

  function hud(h) {
    if (!G.gmSrc || !G.world) return;
    var r2 = function (v) { return Math.round(v * 100) / 100; };
    var gm = {
      src: G.gmSrc, energy: Math.floor(M.energy * 10) / 10, max: MAX, score: M.score, msg: M.msgT > 0 ? M.msg : '',
      aspect: Math.round((G.W / G.H) * 1000) / 1000,
      heroes: K.live().map(function (p) { return [r2(p.hero.x / G.W), r2(p.hero.y / G.H), p.n]; }),
      foes: G.wolves.concat(G.eagles).filter(function (e) { return !e.dead && !(e.delay > 0); }).slice(0, 30)
        .map(function (e) { return [r2(e.x / G.W), r2(e.y / G.H), e.eagle ? 2 : 1]; })
    };
    // Les formes ne sont renvoyées que de temps en temps (le téléphone les garde).
    // (pendant une demi-seconde toutes les 4 secondes, pour être sûr qu'un envoi les emporte).
    var now = Date.now();
    if (now - M.terrainAt > 4000) M.terrainAt = now;
    if (now - M.terrainAt < 500) gm.terrain = terrain();
    h.gm = gm;
  }

  GAME.addPart({
    gm: function (src, msg) {
      if (msg.on === true) {
        if (G.gmSrc && G.gmSrc !== src) return; // un seul maître du jeu à la fois
        G.gmSrc = src;
        M.energy = MAX;
        M.score = 0;
        M.terrainAt = 0;
        K.toast('Un maître du jeu prépare des pièges…', '#d6c2ff');
      } else if (msg.on === false) {
        if (G.gmSrc === src) {
          G.gmSrc = null;
          M.traps = [];
          M.rocks = [];
        }
      }
      if (msg.place && G.gmSrc === src) place(msg.place, msg.x, msg.y);
    },
    level: function () {
      M.traps = [];
      M.rocks = [];
      M.energy = Math.max(M.energy, MAX / 2);
      M.terrainAt = 0;
    },
    step: function (dt) {
      // step est appelé à chaque sous-pas : on n'avance qu'une fois par image dans update.
      void dt;
    },
    update: step,
    always: always,
    hitHero: hitHero,
    hurtBy: hurtBy,
    drawMid: drawMid,
    drawFront: drawFront,
    drawHud: drawHud,
    hud: hud
  });

  GAME.gmState = function () { return M; };
})(this);
