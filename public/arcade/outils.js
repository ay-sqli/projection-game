// Outils partagés par les petits jeux ajoutés ensuite : les bords des formes vus comme des segments,
// une bille qui rebondit dessus (et sur des segments en plus, comme des planches posées), les zones
// « meubles » où l'on vise (quiz, mémoire), un point libre au hasard, le texte sur plusieurs lignes.
// Écrit en ES5.
(function (root) {
  'use strict';

  var ARCADE = root.ARCADE;
  if (!ARCADE) return;
  var X = ARCADE.kit;
  var A = X.A;
  var WORLD = X.WORLD;

  // Les cinq couleurs des boutons de borne, pour les zones et les décors.
  var ZONE_COLORS = ['#ff4a4a', '#ff9124', '#3d8bff', '#2fd16a', '#ffd426', '#c77dff'];
  var FONT = '"Space Grotesk", system-ui, sans-serif';

  var cache = { world: null, segs: [] };

  // Tous les bords des formes, en segments { ax, ay, bx, by, piece }.
  function segs() {
    var w = A.world;
    if (!w) return [];
    if (cache.world === w) return cache.segs;
    var out = [];
    for (var i = 0; i < w.pieces.length; i++) {
      var pc = w.pieces[i];
      var p = pc.poly;
      if (!p || p.length < 2) continue;
      for (var k = 0; k < p.length; k++) {
        var a = p[k];
        var b = p[(k + 1) % p.length];
        if (a[0] === b[0] && a[1] === b[1]) continue;
        out.push({ ax: a[0], ay: a[1], bx: b[0], by: b[1], piece: pc });
      }
    }
    cache.world = w;
    cache.segs = out;
    return out;
  }

  // Point d'un segment le plus proche de (x, y).
  function closest(s, x, y) {
    var dx = s.bx - s.ax;
    var dy = s.by - s.ay;
    var l2 = dx * dx + dy * dy;
    var t = l2 > 0 ? ((x - s.ax) * dx + (y - s.ay) * dy) / l2 : 0;
    t = Math.max(0, Math.min(1, t));
    return { x: s.ax + dx * t, y: s.ay + dy * t, t: t };
  }

  // Une bille { x, y, vx, vy, r } : gravité, rebonds sur les formes, sur opt.extra (segments en plus,
  // avec .bounce et .owner facultatifs) et sur les bords du cadre si opt.walls. Renvoie le dernier choc.
  function ball(b, dt, opt) {
    opt = opt || {};
    var u = A.u;
    var g = opt.g == null ? 32 * u : opt.g;
    var sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
    var n = Math.min(16, Math.max(1, Math.ceil((sp * dt) / (b.r * 0.4))));
    var sdt = dt / n;
    var list = opt.extra && opt.extra.length ? segs().concat(opt.extra) : segs();
    var hit = null;
    for (var step = 0; step < n; step++) {
      var px = b.x;
      var py = b.y;
      b.vy += g * sdt;
      b.x += b.vx * sdt;
      b.y += b.vy * sdt;
      for (var i = 0; i < list.length; i++) {
        var s = list[i];
        if (s.piece && s.piece.gone) continue;
        var q = closest(s, b.x, b.y);
        var dx = b.x - q.x;
        var dy = b.y - q.y;
        var d2 = dx * dx + dy * dy;
        if (d2 >= b.r * b.r) continue;
        var d = Math.sqrt(d2);
        var nx;
        var ny;
        if (d < 1e-6) {
          // Pile sur le trait : on sort du côté d'où l'on venait.
          nx = -(s.by - s.ay);
          ny = s.bx - s.ax;
          var nl = Math.sqrt(nx * nx + ny * ny) || 1;
          nx /= nl;
          ny /= nl;
          if ((px - q.x) * nx + (py - q.y) * ny < 0) {
            nx = -nx;
            ny = -ny;
          }
        } else {
          nx = dx / d;
          ny = dy / d;
        }
        b.x = q.x + nx * b.r;
        b.y = q.y + ny * b.r;
        var vn = b.vx * nx + b.vy * ny;
        if (vn < 0) {
          var rest = s.bounce != null ? s.bounce : s.piece && s.piece.mat === 'trampo' ? 1.05 : opt.rest != null ? opt.rest : 0.3;
          b.vx -= (1 + rest) * vn * nx;
          b.vy -= (1 + rest) * vn * ny;
          // Frottement le long de la surface (presque rien sur la glace).
          var fr = s.piece && s.piece.mat === 'glace' ? 0.02 : opt.fric != null ? opt.fric : 0.6;
          var tx = -ny;
          var ty = nx;
          var vt = b.vx * tx + b.vy * ty;
          var cut = vt * Math.min(1, fr * sdt * 4);
          b.vx -= cut * tx;
          b.vy -= cut * ty;
          hit = { seg: s, nx: nx, ny: ny, vn: -vn };
        }
      }
      // Passée à travers une forme pleine malgré tout : on revient en arrière.
      if (WORLD.insideSolid(A.world, b.x, b.y)) {
        b.x = px;
        b.y = py;
        b.vx *= -0.3;
        b.vy *= -0.3;
      }
      if (opt.walls) {
        if (b.x < b.r) {
          b.x = b.r;
          b.vx = Math.abs(b.vx) * 0.6;
        }
        if (b.x > A.W - b.r) {
          b.x = A.W - b.r;
          b.vx = -Math.abs(b.vx) * 0.6;
        }
        if (b.y < b.r && opt.ceiling) {
          b.y = b.r;
          b.vy = Math.abs(b.vy) * 0.6;
        }
      }
    }
    return hit;
  }

  // Les meubles où l'on vise : les plus grandes formes (sans le sol de secours), complétées par des
  // ronds dessinés si la pièce en a trop peu. Chaque zone : { x, y, r, piece, color }.
  function zones(n) {
    var w = A.world;
    var u = A.u;
    var out = [];
    if (!w) return out;
    var list = w.pieces.filter(function (pc) { return pc.id !== '__sol' && pc.poly && pc.poly.length >= 2; });
    list = list.map(function (pc) {
      var x0 = Infinity;
      var y0 = Infinity;
      var x1 = -Infinity;
      var y1 = -Infinity;
      pc.poly.forEach(function (p) {
        x0 = Math.min(x0, p[0]);
        y0 = Math.min(y0, p[1]);
        x1 = Math.max(x1, p[0]);
        y1 = Math.max(y1, p[1]);
      });
      return { pc: pc, x: (x0 + x1) / 2, y: (y0 + y1) / 2, area: Math.max(x1 - x0, u) * Math.max(y1 - y0, u) };
    });
    list.sort(function (a, b) { return b.area - a.area; });
    for (var i = 0; i < list.length && out.length < n; i++) {
      var o = list[i];
      var tooClose = out.some(function (z) { return Math.abs(z.x - o.x) < 1.6 * u && Math.abs(z.y - o.y) < 1.2 * u; });
      if (tooClose) continue;
      out.push({ x: o.x, y: Math.max(1.6 * u, Math.min(A.H - 0.8 * u, o.y)), r: 1.1 * u, piece: o.pc });
    }
    // Pas assez de meubles : des ronds répartis dans les coins libres.
    var spots = [[0.2, 0.35], [0.8, 0.35], [0.2, 0.75], [0.8, 0.75], [0.5, 0.55], [0.5, 0.85]];
    for (var k = 0; k < spots.length && out.length < n; k++) {
      var sx = spots[k][0] * A.W;
      var sy = spots[k][1] * A.H;
      var near = out.some(function (z) { return Math.abs(z.x - sx) < 2.2 * u && Math.abs(z.y - sy) < 1.8 * u; });
      if (near) continue;
      out.push({ x: sx, y: sy, r: Math.min(1.3 * u, A.W * 0.1), piece: null });
    }
    out.forEach(function (z, j) { z.color = ZONE_COLORS[j % ZONE_COLORS.length]; z.i = j; });
    return out;
  }

  // La zone sous ce point, ou null.
  function zoneAt(list, x, y) {
    var best = null;
    var bd = Infinity;
    for (var i = 0; i < list.length; i++) {
      var z = list[i];
      var dx = x - z.x;
      var dy = y - z.y;
      var d = Math.sqrt(dx * dx + dy * dy);
      var inside = z.piece && z.piece.poly && z.piece.poly.length >= 3 && WORLD.pointInPoly(z.piece.poly, x, y);
      if ((inside || d < z.r) && d < bd) {
        best = z;
        bd = d;
      }
    }
    return best;
  }

  // Dessine la forme d'une zone (le meuble ou le rond).
  function zonePath(c, z) {
    c.beginPath();
    if (z.piece && z.piece.poly && z.piece.poly.length >= 3) {
      var p = z.piece.poly;
      for (var i = 0; i < p.length; i++) {
        if (i) c.lineTo(p[i][0], p[i][1]);
        else c.moveTo(p[i][0], p[i][1]);
      }
      c.closePath();
    } else {
      c.arc(z.x, z.y, z.r, 0, Math.PI * 2);
    }
  }

  // Un point libre au hasard (hors des formes pleines et des dangers), loin du bord.
  function freeSpot(margin, avoid, minDist) {
    var u = A.u;
    margin = margin == null ? 0.8 * u : margin;
    for (var tries = 0; tries < 60; tries++) {
      var x = margin + Math.random() * Math.max(1, A.W - 2 * margin);
      var y = margin + 0.6 * u + Math.random() * Math.max(1, A.H - 2 * margin - 0.6 * u);
      if (WORLD.insideSolid(A.world, x, y) || WORLD.inHazard(A.world, x, y)) continue;
      if (avoid && minDist) {
        var ok = true;
        for (var i = 0; i < avoid.length; i++) {
          var dx = avoid[i].x - x;
          var dy = avoid[i].y - y;
          if (dx * dx + dy * dy < minDist * minDist) ok = false;
        }
        if (!ok) continue;
      }
      return { x: x, y: y };
    }
    return { x: A.W / 2, y: A.H / 2 };
  }

  // Coupe un texte en lignes qui tiennent dans maxW (police du texte courant, en gras).
  function wrap(c, str, maxW, size) {
    c.save();
    c.font = '700 ' + Math.round(size) + 'px ' + FONT;
    var words = String(str).split(' ');
    var lines = [];
    var line = '';
    for (var i = 0; i < words.length; i++) {
      var test = line ? line + ' ' + words[i] : words[i];
      if (line && c.measureText(test).width > maxW) {
        lines.push(line);
        line = words[i];
      } else {
        line = test;
      }
    }
    if (line) lines.push(line);
    c.restore();
    return lines;
  }

  // Rectangle aux coins arrondis.
  function round(c, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  X.ZONE_COLORS = ZONE_COLORS;
  X.phys = { segs: segs, closest: closest, ball: ball };
  X.zones = zones;
  X.zoneAt = zoneAt;
  X.zonePath = zonePath;
  X.freeSpot = freeSpot;
  X.wrap = wrap;
  X.round = round;
})(this);
