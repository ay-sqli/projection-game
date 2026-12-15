// Météo du jeu de plateforme : pluie, neige ou vent, choisie dans la télécommande (« Auto » change
// à chaque niveau). La pluie ruisselle le long des vrais contours des formes et goutte de leurs bords,
// la neige s'entasse sur le dessus des formes (et les pas des héros y laissent des creux), le vent
// pousse les héros et emporte des feuilles. Module du jeu (game.js), écrit en ES5.
(function (root) {
  'use strict';
  // Réglages généraux (reglages.js) : flashs adoucis, clignotements ralentis, tremblements coupés.
  var FX = root.REGLAGES || { live: { calm: false, shake: true }, flash: function (a) { return a; }, hz: function (f) { return f; }, shake: function (v) { return v; } };

  var GAME = root.GAME;
  if (!GAME || !GAME.kit) return;
  var K = GAME.kit;
  var G = K.G;
  var WORLD = K.WORLD;

  var ORDER = ['clair', 'pluie', 'neige', 'vent'];
  var BIN = 0.2; // largeur d'une colonne de neige, en unités

  var M = {
    kind: 'clair',
    drops: [], // gouttes qui tombent
    runs: [], // gouttes qui ruissellent sur une forme
    flakes: [],
    leaves: [],
    snow: [], // par sol : { f, n, h: [hauteurs] }
    worldRef: null,
    gust: 0,
    gustT: 0,
    dir: 1,
    calm: 0,
    flash: 0,
    boltT: 14,
    acc: 0
  };

  // Part des gouttes, flocons et feuilles gardés selon la qualité graphique (1 en qualité haute).
  function amount() {
    var q = K.quality ? K.quality() : null;
    return q ? q.parts : 1;
  }

  function kindFor(level) {
    var s = G.settings.weather;
    if (s === 'auto') return ORDER[(Math.max(1, level) - 1) % ORDER.length];
    return ORDER.indexOf(s) >= 0 ? s : 'clair';
  }

  // Colonnes de neige le long de chaque sol du monde.
  function buildSnow() {
    var u = G.world.u;
    M.snow = G.world.floors.map(function (f) {
      var n = Math.max(1, Math.ceil((f.bx - f.ax) / (BIN * u)));
      var h = [];
      for (var i = 0; i < n; i++) h.push(0);
      return { f: f, n: n, h: h };
    });
    M.worldRef = G.world;
  }

  function snowOf(f) {
    for (var i = 0; i < M.snow.length; i++) if (M.snow[i].f === f) return M.snow[i];
    return null;
  }

  function floorY(f, x) {
    return f.bx > f.ax ? f.ay + ((f.by - f.ay) * (x - f.ax)) / (f.bx - f.ax) : f.ay;
  }

  function reset() {
    M.drops = [];
    M.runs = [];
    M.flakes = [];
    M.leaves = [];
    M.flash = 0;
    if (G.world) buildSnow();
  }

  // ---------- pluie ----------

  function stepRain(dt) {
    var u = G.world.u;
    var w = G.world;
    var f0 = amount();
    M.acc += dt * Math.min(220, (G.W / u) * 9) * f0;
    while (M.acc >= 1) {
      M.acc -= 1;
      if (M.drops.length > 260 * f0) break;
      M.drops.push({ x: Math.random() * (G.W + 4 * u) - 2 * u, y: -0.5 * u, vy: (13 + Math.random() * 4) * u, vx: (G.wind * 0.6 - 0.8) * u });
    }
    var i;
    for (i = 0; i < M.drops.length; i++) {
      var d = M.drops[i];
      var ny = d.y + d.vy * dt;
      var nx = d.x + d.vx * dt;
      var hit = WORLD.floorAt(w, nx, d.y, ny);
      if (hit) {
        d.dead = true;
        if (Math.random() < 0.35) K.particle(nx, hit.y - 0.03 * u, (Math.random() - 0.5) * 1.6 * u, -Math.random() * 1.6 * u, 0.25, 'rgba(190,220,255,0.8)', 0.035 * u, 10 * u);
        // Une partie de l'eau reste sur la forme et ruisselle vers le bas de la pente.
        if (Math.random() < 0.45 && M.runs.length < 140 * f0 && !hit.floor.oneWay) {
          var f = hit.floor;
          var slope = (f.by - f.ay) / Math.max(1, f.bx - f.ax);
          var dir = Math.abs(slope) < 0.04 ? (Math.random() < 0.5 ? -1 : 1) : slope > 0 ? 1 : -1;
          M.runs.push({ f: f, x: nx, dir: dir, sp: (0.8 + Math.abs(slope) * 5 + Math.random() * 0.6) * u, life: 6 });
        }
        continue;
      }
      if (WORLD.insideSolid(w, nx, ny) || WORLD.inHazard(w, nx, ny) || ny > G.H + u) {
        d.dead = true;
        continue;
      }
      d.x = nx;
      d.y = ny;
    }
    M.drops = M.drops.filter(function (d) { return !d.dead; });
    for (i = 0; i < M.runs.length; i++) {
      var r = M.runs[i];
      r.life -= dt;
      r.x += r.dir * r.sp * dt;
      if (r.f.piece.gone || r.life <= 0) {
        r.dead = true;
        continue;
      }
      if (r.x < r.f.ax || r.x > r.f.bx) {
        // Bout du segment : on continue sur le segment voisin s'il y en a un, sinon la goutte tombe du bord.
        var y = floorY(r.f, Math.max(r.f.ax, Math.min(r.f.bx, r.x)));
        var next = WORLD.floorAt(w, r.x, y - 0.12 * u, y + 0.12 * u);
        if (next && next.floor !== r.f) {
          r.f = next.floor;
        } else {
          r.dead = true;
          M.drops.push({ x: r.x + r.dir * 0.05 * u, y: y + 0.1 * u, vy: 2 * u, vx: r.dir * 0.4 * u, drip: true });
        }
      }
    }
    M.runs = M.runs.filter(function (r) { return !r.dead; });
    // Orage : un éclair de temps en temps.
    M.boltT -= dt;
    if (M.boltT <= 0) {
      M.boltT = 14 + Math.random() * 16;
      M.flash = 1;
      K.Sound.noise(1.6, 0.35, 260, 0.35);
    }
    M.flash = Math.max(0, M.flash - dt * 2.5);
    K.Sound.loop('rain', 0.22, 2600, 'lowpass');
  }

  // ---------- neige ----------

  function stepSnow(dt) {
    var u = G.world.u;
    var w = G.world;
    if (M.worldRef !== G.world) buildSnow();
    var f0 = amount();
    M.acc += dt * Math.min(120, (G.W / u) * 4) * f0;
    while (M.acc >= 1) {
      M.acc -= 1;
      if (M.flakes.length > 220 * f0) break;
      M.flakes.push({ x: Math.random() * G.W, y: -0.3 * u, vy: (0.9 + Math.random() * 0.8) * u, r: (0.03 + Math.random() * 0.05) * u, ph: Math.random() * 6.3 });
    }
    for (var i = 0; i < M.flakes.length; i++) {
      var f = M.flakes[i];
      var nx = f.x + (Math.sin(G.t * 1.3 + f.ph) * 0.5 + G.wind * 0.5) * u * dt;
      var ny = f.y + f.vy * dt;
      var hit = WORLD.floorAt(w, nx, f.y - 0.4 * u, ny);
      if (hit) {
        f.dead = true;
        var s = snowOf(hit.floor);
        if (s) {
          var k = Math.max(0, Math.min(s.n - 1, Math.floor((nx - hit.floor.ax) / (BIN * u))));
          // La neige s'étale un peu sur les colonnes voisines.
          s.h[k] = Math.min(0.36 * u, s.h[k] + 0.02 * u);
          if (k > 0) s.h[k - 1] = Math.min(s.h[k], s.h[k - 1] + 0.008 * u);
          if (k < s.n - 1) s.h[k + 1] = Math.min(s.h[k], s.h[k + 1] + 0.008 * u);
        }
        continue;
      }
      if (WORLD.insideSolid(w, nx, ny) || WORLD.inHazard(w, nx, ny) || ny > G.H + u) {
        f.dead = true;
        continue;
      }
      f.x = nx;
      f.y = ny;
    }
    M.flakes = M.flakes.filter(function (f) { return !f.dead; });
    // Les pas des héros tassent la neige ; elle fond sur ce qui disparaît.
    var heroes = K.live();
    for (i = 0; i < heroes.length; i++) {
      var h = heroes[i].hero;
      if (!h.onGround || !h.floor) continue;
      var sn = snowOf(h.floor);
      if (!sn) continue;
      var kk = Math.floor((h.x - h.floor.ax) / (BIN * u));
      for (var j = kk - 1; j <= kk + 1; j++) if (j >= 0 && j < sn.n) sn.h[j] *= Math.pow(0.02, dt);
    }
    for (i = 0; i < M.snow.length; i++) {
      if (M.snow[i].f.piece.gone || M.snow[i].f.piece.hot) for (var q = 0; q < M.snow[i].n; q++) M.snow[i].h[q] = 0;
    }
    K.Sound.loop('wind', 0.035, 500, 'bandpass');
  }

  // ---------- vent ----------

  function stepWind(dt) {
    var u = G.world.u;
    M.gustT -= dt;
    if (M.gustT <= 0) {
      // Nouvelle rafale ; de temps en temps, le vent tourne après un moment de calme.
      M.gustT = 2 + Math.random() * 3;
      if (Math.random() < 0.25) {
        M.dir = -M.dir;
        M.calm = 1.6;
      }
      M.target = 1.2 + Math.random() * 2.6;
    }
    M.calm = Math.max(0, M.calm - dt);
    var goal = M.calm > 0 ? 0 : M.target || 1.5;
    M.gust += (goal - M.gust) * Math.min(1, dt * 1.5);
    G.wind = M.dir * M.gust;
    if (M.leaves.length < 40 * amount() && Math.random() < dt * 8 * (0.3 + M.gust / 3)) {
      M.leaves.push({
        x: M.dir > 0 ? -0.5 * u : G.W + 0.5 * u, y: Math.random() * G.H * 0.85, vx: 0, vy: 0,
        rot: Math.random() * 6.3, spin: (Math.random() - 0.5) * 8, hue: Math.random() < 0.5 ? 90 + Math.random() * 30 : 25 + Math.random() * 20
      });
    }
    for (var i = 0; i < M.leaves.length; i++) {
      var l = M.leaves[i];
      l.vx += (G.wind * 1.8 * u - l.vx) * Math.min(1, dt * 2);
      l.vy = Math.sin(G.t * 3 + l.rot) * 0.8 * u + 0.4 * u;
      l.x += l.vx * dt;
      l.y += l.vy * dt;
      l.rot += l.spin * dt;
      if (l.x < -u || l.x > G.W + u || l.y > G.H + u) l.dead = true;
    }
    M.leaves = M.leaves.filter(function (l) { return !l.dead; });
    // Les nuages filent avec le vent.
    for (i = 0; i < G.clouds.length; i++) G.clouds[i].x += G.wind * 0.35 * u * dt;
    K.Sound.loop('wind', 0.05 + M.gust * 0.035, 380 + M.gust * 160, 'bandpass');
  }

  // ---------- dessin ----------

  function drawBack(c, u) {
    // Le ciel se couvre sous la pluie et la neige.
    if (M.kind === 'pluie') {
      c.fillStyle = 'rgba(30,40,60,0.32)';
      c.fillRect(0, 0, G.W, G.H);
    } else if (M.kind === 'neige') {
      c.fillStyle = 'rgba(200,210,225,0.18)';
      c.fillRect(0, 0, G.W, G.H);
    }
  }

  function drawMid(c, u) {
    var i;
    if (M.kind === 'neige') {
      c.fillStyle = '#f4f8ff';
      for (i = 0; i < M.snow.length; i++) {
        var s = M.snow[i];
        if (s.f.piece.gone) continue;
        var any = false;
        for (var k = 0; k < s.n; k++) if (s.h[k] > 0.01 * u) any = true;
        if (!any) continue;
        var f = s.f;
        var step = (f.bx - f.ax) / s.n;
        c.beginPath();
        c.moveTo(f.ax, floorY(f, f.ax) + 0.04 * u);
        for (k = 0; k < s.n; k++) {
          var x = f.ax + step * (k + 0.5);
          c.lineTo(x, floorY(f, x) - s.h[k]);
        }
        c.lineTo(f.bx, floorY(f, f.bx) + 0.04 * u);
        c.closePath();
        c.fill();
      }
    }
    if (M.kind === 'pluie') {
      // Filets d'eau qui suivent le dessus des formes.
      c.fillStyle = 'rgba(205,230,255,0.9)';
      for (i = 0; i < M.runs.length; i++) {
        var r = M.runs[i];
        var y = floorY(r.f, Math.max(r.f.ax, Math.min(r.f.bx, r.x)));
        c.beginPath();
        c.arc(r.x, y - 0.03 * u, 0.04 * u, 0, Math.PI * 2);
        c.fill();
      }
    }
  }

  function drawFront(c, u) {
    var i;
    if (M.kind === 'pluie') {
      c.strokeStyle = 'rgba(190,215,255,0.55)';
      c.lineWidth = Math.max(1, 0.025 * u);
      c.beginPath();
      for (i = 0; i < M.drops.length; i++) {
        var d = M.drops[i];
        var len = d.drip ? 0.08 : 0.025;
        c.moveTo(d.x, d.y);
        c.lineTo(d.x - d.vx * len * 0.5, d.y - d.vy * len);
      }
      c.stroke();
      if (M.flash > 0) {
        c.fillStyle = 'rgba(235,240,255,' + FX.flash(0.55 * M.flash).toFixed(3) + ')';
        c.fillRect(0, 0, G.W, G.H);
      }
    } else if (M.kind === 'neige') {
      c.fillStyle = 'rgba(255,255,255,0.92)';
      for (i = 0; i < M.flakes.length; i++) {
        var f = M.flakes[i];
        c.beginPath();
        c.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        c.fill();
      }
    } else if (M.kind === 'vent') {
      for (i = 0; i < M.leaves.length; i++) {
        var l = M.leaves[i];
        c.save();
        c.translate(l.x, l.y);
        c.rotate(l.rot);
        c.fillStyle = 'hsl(' + Math.round(l.hue) + ',70%,45%)';
        c.beginPath();
        c.ellipse ? c.ellipse(0, 0, 0.12 * u, 0.05 * u, 0, 0, Math.PI * 2) : c.arc(0, 0, 0.08 * u, 0, Math.PI * 2);
        c.fill();
        c.restore();
      }
      // Traits de vent.
      c.strokeStyle = 'rgba(255,255,255,' + (0.08 + 0.06 * M.gust).toFixed(3) + ')';
      c.lineWidth = Math.max(1, 0.03 * u);
      for (i = 0; i < 6; i++) {
        var y = G.H * (0.15 + 0.13 * i);
        var x = ((G.t * G.wind * 2.2 * u + i * 0.37 * G.W) % (G.W + 3 * u) + G.W + 3 * u) % (G.W + 3 * u) - 1.5 * u;
        c.beginPath();
        c.moveTo(x, y);
        c.quadraticCurveTo(x + M.dir * 0.8 * u, y - 0.15 * u, x + M.dir * 1.6 * u, y);
        c.stroke();
      }
    }
  }

  function drawHud(c, u) {
    if (M.kind !== 'vent') return;
    var x = G.W - 0.35 * u;
    // Sous le score et le niveau, qui s'écartent avec le texte agrandi (réglages généraux).
    var y = 0.35 * u + 1.0 * u * (K.textScale ? K.textScale() : 1);
    var label = 'Vent ' + (G.wind > 0.2 ? '→' : G.wind < -0.2 ? '←' : '·');
    K.text(c, label, x, y, 0.32 * u, 'right', '#d8f0ff');
  }

  GAME.addPart({
    level: function (n) {
      M.kind = kindFor(n);
      reset();
      G.wind = 0;
      M.gust = 0;
      M.gustT = 0;
      if (M.kind !== 'pluie') K.Sound.loop('rain', 0);
      if (M.kind === 'clair') K.Sound.loop('wind', 0);
    },
    always: function (dt) {
      if (!G.world) return;
      if (M.kind === 'pluie') stepRain(dt);
      else if (M.kind === 'neige') stepSnow(dt);
      if (M.kind === 'vent' && (G.status === 'play' || G.status === 'ready')) stepWind(dt);
      else if (M.kind === 'vent') G.wind = 0;
      if (M.kind !== 'vent') G.wind = 0;
    },
    drawBack: drawBack,
    drawMid: drawMid,
    drawFront: drawFront,
    drawHud: drawHud,
    hud: function (h) {
      h.weather = M.kind;
    }
  });

  GAME.weather = function () { return M; };
})(this);
