// Scène « coin ouvert » de la vue 3D. L'arête du coin se fend, le mur s'ouvre, et derrière apparaît
// une salle ancienne en 3D : dalles, piliers, torches, et au fond une porte sur un coucher de soleil.
// Tout est dessiné pour l'œil du spectateur (view/space.js) ; tout se trouve derrière le plan des murs.
// L'épaisseur du mur (les bords de l'ouverture) change selon la place de l'œil : c'est elle qui donne
// l'impression d'un vrai trou dans le mur. Écrit en ES5 pour le navigateur du projecteur.
(function (root) {
  'use strict';

  var SPACE = root.SPACE || (typeof require === 'function' ? require('./space.js') : null);

  // Ouverture dans les cadres, en hauteurs de cadre : marge sur les bords extérieurs, en haut et en bas ;
  // épaisseur du mur ; attente avant l'ouverture et durée de l'ouverture, en secondes.
  var OPEN = { side: 0.1, top: 0.08, sill: 0.1, thick: 0.12, delay: 0.8, dur: 2.6 };
  // Salle : demi-largeur, sol, plafond, mur du fond, avant (caché derrière les murs), dalles, rangées de
  // pierres, porte du fond (demi-largeur, haut, épaisseur du mur).
  var HALL = {
    x: 2.6, floor: -0.22, ceil: 2.0, back: -6, front: 1.05, col: 0.65, deep: 0.7, row: 0.555,
    door: 0.65, doorTop: 1.445, doorDepth: 0.3
  };
  var PILLARS = [[-1.25, -1.0], [1.25, -1.0], [-1.25, -2.5], [1.25, -2.5], [-1.25, -4.0], [1.25, -4.0]];
  var PILLAR_HALF = 0.16;
  var STONE = [0.62, 0.56, 0.5];
  var AMBIENT = [0.08, 0.085, 0.13];
  var FOG = [0.03, 0.03, 0.065];
  var TORCH = [1.0, 0.6, 0.28];
  var SUNSET = [1.0, 0.6, 0.45];

  function rand(k) {
    var x = Math.sin(k * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  }

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  function center(pts) {
    var c = [0, 0, 0];
    for (var i = 0; i < pts.length; i++) {
      c[0] += pts[i][0] / pts.length;
      c[1] += pts[i][1] / pts.length;
      c[2] += pts[i][2] / pts.length;
    }
    return c;
  }

  function face(pts, n, tone, dark) {
    return { pts: pts, n: n, tone: tone, dark: !!dark, center: center(pts), color: '#000' };
  }

  // Les joints : chaque dalle ou pierre est un peu rétrécie autour de son centre.
  function shrink(pts, k) {
    var c = center(pts);
    return pts.map(function (p) {
      return [c[0] + (p[0] - c[0]) * (1 - k), c[1] + (p[1] - c[1]) * (1 - k), c[2] + (p[2] - c[2]) * (1 - k)];
    });
  }

  // Pierres d'une rangée entre a0 et a1, décalées d'une demi-pierre une rangée sur deux.
  function courses(a0, a1, step, offset) {
    var out = [];
    for (var b = a0 - offset; b < a1 - 1e-6; b += step) {
      var lo = Math.max(b, a0);
      var hi = Math.min(b + step, a1);
      if (hi - lo > 0.05) out.push([lo, hi]);
    }
    return out;
  }

  // ---------- la salle, construite pour les murs ----------

  // Taille de la salle pour ces murs : assez large et assez profonde vers l'avant pour que tout ce
  // qu'on voit par l'ouverture soit dans la salle, quelle que soit la largeur des murs.
  function hallBox(room) {
    var maxX = 0;
    var maxZ = 0;
    room.walls.forEach(function (w) {
      [w.o, [w.o[0] + w.w * w.d[0], 0, w.o[2] + w.w * w.d[2]]].forEach(function (p) {
        maxX = Math.max(maxX, Math.abs(p[0]));
        maxZ = Math.max(maxZ, p[2]);
      });
    });
    return { x: Math.max(HALL.x, maxX + 0.8), front: Math.max(HALL.front, maxZ + 0.3) };
  }

  function buildHall(room) {
    var box = hallBox(room);
    var H = {};
    for (var key in HALL) H[key] = HALL[key];
    H.x = box.x;
    H.front = box.front;
    var backing = []; // fond sombre des joints
    var stones = [];
    var door = [];
    var i;
    var j;
    var rows = [];
    for (var y = H.floor; y < H.ceil - 1e-6; y += H.row) rows.push([y, Math.min(y + H.row, H.ceil)]);
    var seed = 1;

    // Sol : des dalles qui couvrent exactement toute la salle.
    backing.push(face([[-H.x, H.floor, H.back], [H.x, H.floor, H.back], [H.x, H.floor, H.front], [-H.x, H.floor, H.front]], [0, 1, 0], 1, true));
    var nx = Math.max(1, Math.round((2 * H.x) / H.col));
    var nz = Math.max(1, Math.round((H.front - H.back) / H.deep));
    var cw = (2 * H.x) / nx;
    var cd = (H.front - H.back) / nz;
    for (i = 0; i < nx; i++) {
      for (j = 0; j < nz; j++) {
        var x0 = -H.x + i * cw;
        var z0 = H.back + j * cd;
        stones.push(face(shrink([[x0, H.floor, z0], [x0 + cw, H.floor, z0], [x0 + cw, H.floor, z0 + cd], [x0, H.floor, z0 + cd]], 0.05),
          [0, 1, 0], 0.82 + 0.3 * rand(seed++)));
      }
    }
    // Murs de côté.
    [-1, 1].forEach(function (s) {
      var x = s * H.x;
      backing.push(face([[x, H.floor, H.back], [x, H.floor, H.front], [x, H.ceil, H.front], [x, H.ceil, H.back]], [-s, 0, 0], 1, true));
      rows.forEach(function (r, k) {
        courses(H.back, H.front, H.deep * 1.4, (k % 2) * H.deep * 0.7).forEach(function (c) {
          stones.push(face(shrink([[x, r[0], c[0]], [x, r[0], c[1]], [x, r[1], c[1]], [x, r[1], c[0]]], 0.06),
            [-s, 0, 0], 0.8 + 0.3 * rand(seed++)));
        });
      });
    });
    // Plafond.
    backing.push(face([[-H.x, H.ceil, H.back], [H.x, H.ceil, H.back], [H.x, H.ceil, H.front], [-H.x, H.ceil, H.front]], [0, -1, 0], 0.7, true));
    for (i = 0; i < 4; i++) {
      for (j = 0; j < 5; j++) {
        var cx0 = -H.x + (i * 2 * H.x) / 4;
        var cz0 = H.back + (j * (H.front - H.back)) / 5;
        stones.push(face(shrink([[cx0, H.ceil, cz0], [cx0 + H.x / 2, H.ceil, cz0], [cx0 + H.x / 2, H.ceil, cz0 + (H.front - H.back) / 5],
          [cx0, H.ceil, cz0 + (H.front - H.back) / 5]], 0.04), [0, -1, 0], 0.55 + 0.15 * rand(seed++)));
      }
    }
    // Mur du fond, percé d'une porte.
    var zb = H.back;
    backing.push(face([[-H.x, H.floor, zb], [-H.door, H.floor, zb], [-H.door, H.ceil, zb], [-H.x, H.ceil, zb]], [0, 0, 1], 1, true));
    backing.push(face([[H.door, H.floor, zb], [H.x, H.floor, zb], [H.x, H.ceil, zb], [H.door, H.ceil, zb]], [0, 0, 1], 1, true));
    backing.push(face([[-H.door, H.doorTop, zb], [H.door, H.doorTop, zb], [H.door, H.ceil, zb], [-H.door, H.ceil, zb]], [0, 0, 1], 1, true));
    rows.forEach(function (r, k) {
      courses(-H.x, H.x, H.col * 1.4, (k % 2) * H.col * 0.7).forEach(function (c) {
        var pieces = [c];
        if (r[1] <= H.doorTop + 1e-6) {
          pieces = [];
          if (c[0] < -H.door) pieces.push([c[0], Math.min(c[1], -H.door)]);
          if (c[1] > H.door) pieces.push([Math.max(c[0], H.door), c[1]]);
        }
        pieces.forEach(function (pc) {
          if (pc[1] - pc[0] < 0.05) return;
          stones.push(face(shrink([[pc[0], r[0], zb], [pc[1], r[0], zb], [pc[1], r[1], zb], [pc[0], r[1], zb]], 0.06),
            [0, 0, 1], 0.8 + 0.3 * rand(seed++)));
        });
      });
    });
    // Épaisseur de la porte : montants, linteau, seuil.
    var zd = zb - H.doorDepth;
    door.push(face([[-H.door, H.floor, zd], [-H.door, H.floor, zb], [-H.door, H.doorTop, zb], [-H.door, H.doorTop, zd]], [1, 0, 0], 0.9));
    door.push(face([[H.door, H.floor, zb], [H.door, H.floor, zd], [H.door, H.doorTop, zd], [H.door, H.doorTop, zb]], [-1, 0, 0], 0.9));
    door.push(face([[-H.door, H.doorTop, zd], [H.door, H.doorTop, zd], [H.door, H.doorTop, zb], [-H.door, H.doorTop, zb]], [0, -1, 0], 0.8));
    door.push(face([[-H.door, H.floor, zd], [H.door, H.floor, zd], [H.door, H.floor, zb], [-H.door, H.floor, zb]], [0, 1, 0], 0.9));

    // Piliers : quatre faces, chacune en trois blocs ; une torche sur la face tournée vers le spectateur.
    var pillars = PILLARS.map(function (pp, k) {
      var h = PILLAR_HALF;
      var x0 = pp[0] - h;
      var x1 = pp[0] + h;
      var z0 = pp[1] - h;
      var z1 = pp[1] + h;
      var faces = [];
      var segs = 3;
      for (var s = 0; s < segs; s++) {
        var y0 = H.floor + ((H.ceil - H.floor) * s) / segs;
        var y1 = H.floor + ((H.ceil - H.floor) * (s + 1)) / segs;
        var tone = 0.9 + 0.2 * rand(500 + k * 10 + s);
        faces.push(face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], tone));
        faces.push(face([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1], tone));
        faces.push(face([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0], tone));
        faces.push(face([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], tone));
      }
      return { center: [pp[0], 0.8, pp[1]], faces: faces, flame: [pp[0], 1.1, z1 + 0.07], index: k };
    });

    // Dehors, au-delà de la porte : montagnes au loin.
    var mountains = [];
    for (var mx = -30; mx <= 30.01; mx += 2) {
      var hgt = 0.5 + 0.55 * Math.sin(mx * 0.37 + 1.3) + 0.35 * Math.sin(mx * 0.91 + 0.4) + 0.25 * rand(900 + mx);
      mountains.push([mx, H.floor + Math.max(0.15, hgt), -27]);
    }
    mountains.push([30, H.floor - 1, -27], [-30, H.floor - 1, -27]);

    return { backing: backing, stones: stones, door: door, pillars: pillars, mountains: mountains, box: box };
  }

  // ---------- l'épaisseur du mur autour de l'ouverture, d'après les murs ----------

  // Point où se rejoignent, derrière l'arête entre deux murs, les faces arrière du mur (épaisseur t).
  function offsetCorner(c, w1, w2, t) {
    var p1 = [c[0] - t * w1.m[0], c[2] - t * w1.m[2]];
    var p2 = [c[0] - t * w2.m[0], c[2] - t * w2.m[2]];
    var d1 = [w1.d[0], w1.d[2]];
    var d2 = [w2.d[0], w2.d[2]];
    var den = d1[0] * d2[1] - d1[1] * d2[0];
    if (Math.abs(den) < 1e-6) return [p2[0], 0, p2[1]];
    var s = ((p2[0] - p1[0]) * d2[1] - (p2[1] - p1[1]) * d2[0]) / den;
    return [p1[0] + s * d1[0], 0, p1[1] + s * d1[1]];
  }

  function buildReveals(room) {
    var W = room.walls;
    var n = W.length;
    var T = OPEN.thick;
    function along(w, u) {
      return [w.o[0] + u * w.d[0], 0, w.o[2] + u * w.d[2]];
    }
    function inward(p, w) {
      return [p[0] - T * w.m[0], 0, p[2] - T * w.m[2]];
    }
    var A = along(W[0], OPEN.side);
    var B = along(W[n - 1], W[n - 1].w - OPEN.side);
    var front = [A];
    var back = [inward(A, W[0])];
    for (var k = 1; k < n; k++) {
      front.push(W[k].o);
      back.push(offsetCorner(W[k].o, W[k - 1], W[k], T));
    }
    front.push(B);
    back.push(inward(B, W[n - 1]));
    var top = 1 - OPEN.top;
    var sill = OPEN.sill;
    function at(y) {
      return function (p) { return [p[0], y, p[2]]; };
    }
    var ring = function (y) { return front.map(at(y)).concat(back.slice().reverse().map(at(y))); };
    var Ab = back[0];
    var Bb = back[back.length - 1];
    var dl = W[0].d;
    var dr = W[n - 1].d;
    return [
      face(ring(top), [0, -1, 0], 1.1),
      face(ring(sill), [0, 1, 0], 1.1),
      face([[A[0], sill, A[2]], [A[0], top, A[2]], [Ab[0], top, Ab[2]], [Ab[0], sill, Ab[2]]], [dl[0], 0, dl[2]], 1.0),
      face([[B[0], sill, B[2]], [Bb[0], sill, Bb[2]], [Bb[0], top, Bb[2]], [B[0], top, B[2]]], [-dr[0], 0, -dr[2]], 1.0)
    ];
  }

  // ---------- lumière ----------

  function lights(t) {
    var L = PILLARS.map(function (p, i) {
      var f = 1 + 0.12 * Math.sin(t * 13 + i * 1.7) + 0.08 * Math.sin(t * 27.3 + i * 2.9);
      return { p: [p[0], 1.1, p[1] + PILLAR_HALF + 0.07], c: TORCH, i: 1.3 * f, r2: 1.1 };
    });
    L.push({ p: [0, 0.9, -6.6], c: SUNSET, i: 2.4, r2: 5 });
    // Un peu de lumière de la salle sur les bords de l'ouverture.
    L.push({ p: [0, 0.55, -0.9], c: [1, 0.78, 0.55], i: 0.35, r2: 1.5 });
    return L;
  }

  function channel(x) {
    return Math.round(255 * Math.min(1, Math.pow(Math.max(0, x), 0.72)));
  }

  // Pierre éclairée par les torches et la porte, voilée par la brume selon la distance à l'œil.
  function shade(f, L, eye) {
    var p = f.center;
    var n = f.n;
    var r = AMBIENT[0];
    var g = AMBIENT[1];
    var b = AMBIENT[2];
    for (var k = 0; k < L.length; k++) {
      var vx = L[k].p[0] - p[0];
      var vy = L[k].p[1] - p[1];
      var vz = L[k].p[2] - p[2];
      var d2 = vx * vx + vy * vy + vz * vz;
      var ndl = (n[0] * vx + n[1] * vy + n[2] * vz) / Math.sqrt(d2);
      if (ndl <= 0) continue;
      var a = (L[k].i * ndl) / (1 + d2 / L[k].r2);
      r += L[k].c[0] * a;
      g += L[k].c[1] * a;
      b += L[k].c[2] * a;
    }
    var tone = f.tone * (f.dark ? 0.28 : 1);
    r *= STONE[0] * tone;
    g *= STONE[1] * tone;
    b *= STONE[2] * tone;
    var ex = p[0] - eye[0];
    var ey = p[1] - eye[1];
    var ez = p[2] - eye[2];
    var fog = 1 - Math.exp(-0.1 * Math.sqrt(ex * ex + ey * ey + ez * ez));
    return 'rgb(' + channel(r * (1 - fog) + FOG[0] * fog) + ',' + channel(g * (1 - fog) + FOG[1] * fog) + ',' +
      channel(b * (1 - fog) + FOG[2] * fog) + ')';
  }

  // ---------- particules : braises, poussière dans la lumière, lucioles ----------

  function particles(t) {
    var out = [];
    var k;
    PILLARS.forEach(function (p, i) {
      for (var e = 0; e < 4; e++) {
        var age = (t * 0.45 + rand(i * 10 + e)) % 1;
        out.push({
          p: [p[0] + 0.05 * Math.sin(t * 2 + e * 3 + i), 1.16 + age * 0.45, p[1] + PILLAR_HALF + 0.07 + 0.04 * Math.cos(t * 1.7 + e)],
          r: 0.008, rgb: '255,170,80', a: 1 - age, glow: 3
        });
      }
    });
    for (k = 0; k < 28; k++) {
      var s = rand(100 + k);
      out.push({
        p: [-0.8 + 1.6 * rand(200 + k) + 0.15 * Math.sin(t * 0.21 + s * 6),
          0.05 + 1.4 * rand(300 + k) + 0.1 * Math.sin(t * 0.17 + s * 9),
          -5.6 + 4.2 * rand(400 + k) + 0.12 * Math.cos(t * 0.13 + s * 4)],
        r: 0.006, rgb: '255,215,170', a: 0.35 + 0.3 * Math.sin(t * 0.9 + s * 7), glow: 0
      });
    }
    for (k = 0; k < 4; k++) {
      out.push({
        p: [1.8 * Math.sin(0.21 * t + k * 1.7), 0.75 + 0.35 * Math.sin(0.37 * t + k), -3.0 + 2.1 * Math.sin(0.16 * t + k * 2.3)],
        r: 0.022, rgb: '150,255,215', a: 0.9, glow: 4
      });
    }
    return out;
  }

  // ---------- l'ouverture dans la bande des cadres ----------

  function smooth(x) {
    x = clamp(x, 0, 1);
    return x * x * (3 - 2 * x);
  }

  // Part de l'ouverture visible (de 0 à 1), depuis le début de la scène.
  function openAmount(since) {
    return smooth((since - OPEN.delay) / OPEN.dur);
  }

  function opening(room, p) {
    var GH = room.GH;
    var n = room.walls.length;
    var last = room.walls[n - 1];
    var X0 = room.walls[0].gx + OPEN.side * GH;
    var X1 = last.gx + last.gw - OPEN.side * GH;
    var ax = clamp(room.ax, X0, X1);
    return { X0: X0, X1: X1, ax: ax, lo: ax - p * (ax - X0), hi: ax + p * (X1 - ax), y0: GH * OPEN.top, y1: GH * (1 - OPEN.sill) };
  }

  // ---------- dessin ----------

  function dist2(a, b) {
    var x = a[0] - b[0];
    var y = a[1] - b[1];
    var z = a[2] - b[2];
    return x * x + y * y + z * z;
  }

  var hall = null;
  var reveals = null;
  var roomKey = null;
  var roomSig = '';

  // Signature des murs : la salle n'est reconstruite que si les murs changent, pas à chaque pas de l'œil.
  function signature(room) {
    return room.walls.map(function (w) {
      return [w.o[0], w.o[2], w.d[0], w.d[2], w.w].map(function (v) { return v.toFixed(4); }).join(',');
    }).join(';');
  }

  // Ce qui ne dépend que de l'instant : couleurs, particules, ordre de dessin. Une fois par image.
  function prepare(room, eye, t, since) {
    if (roomKey !== room) {
      roomKey = room;
      var sig = signature(room);
      if (sig !== roomSig || !hall) {
        roomSig = sig;
        hall = buildHall(room);
        reveals = buildReveals(room);
      }
    }
    var L = lights(t);
    var all = hall.backing.concat(hall.stones, hall.door, reveals);
    for (var i = 0; i < all.length; i++) all[i].color = shade(all[i], L, eye);
    var items = [];
    hall.pillars.forEach(function (p) {
      p.faces.forEach(function (f) { f.color = shade(f, L, eye); });
      p.flicker = 1 + 0.15 * Math.sin(t * 17 + p.index * 2.1) + 0.1 * Math.sin(t * 31 + p.index);
      items.push({ d: dist2(p.center, eye), pillar: p });
    });
    particles(t).forEach(function (pt) {
      items.push({ d: dist2(pt.p, eye), particle: pt });
    });
    items.sort(function (a, b) { return b.d - a.d; });
    var p = openAmount(since);
    return { eye: eye, t: t, since: since, items: items, open: opening(room, p), p: p };
  }

  function path(c, pts) {
    c.beginPath();
    for (var i = 0; i < pts.length; i++) {
      if (i) c.lineTo(pts[i][0], pts[i][1]);
      else c.moveTo(pts[i][0], pts[i][1]);
    }
    c.closePath();
  }

  // Une face de la salle sur un mur, si elle est tournée vers l'œil.
  function fillFace(c, room, wall, eye, f, box) {
    if ((eye[0] - f.center[0]) * f.n[0] + (eye[1] - f.center[1]) * f.n[1] + (eye[2] - f.center[2]) * f.n[2] <= 0) return;
    var pts = SPACE.projectPoly(room, wall, eye, f.pts);
    if (!pts) return;
    var minX = Infinity;
    var maxX = -Infinity;
    var minY = Infinity;
    var maxY = -Infinity;
    for (var i = 0; i < pts.length; i++) {
      if (pts[i][0] < minX) minX = pts[i][0];
      if (pts[i][0] > maxX) maxX = pts[i][0];
      if (pts[i][1] < minY) minY = pts[i][1];
      if (pts[i][1] > maxY) maxY = pts[i][1];
    }
    if (maxX < box[0] || minX > box[2] || maxY < box[1] || minY > box[3]) return;
    path(c, pts);
    c.fillStyle = f.color;
    c.fill();
  }

  function glowAt(c, x, y, rad, rgb, a) {
    var g = c.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, 'rgba(' + rgb + ',' + a.toFixed(3) + ')');
    g.addColorStop(1, 'rgba(' + rgb + ',0)');
    c.fillStyle = g;
    c.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }

  // Dehors, par la porte du fond : ciel du soir, soleil, montagnes, sol.
  function drawOutside(c, room, wall, eye) {
    var GH = room.GH;
    var sky = SPACE.projectPoly(room, wall, eye, [[-40, HALL.floor - 1, -30], [40, HALL.floor - 1, -30], [40, 22, -30], [-40, 22, -30]]);
    if (!sky) return;
    var top = SPACE.toBand(room, wall, eye, [0, 9, -30]);
    var bottom = SPACE.toBand(room, wall, eye, [0, HALL.floor, -30]);
    if (top && bottom) {
      var g = c.createLinearGradient(top[0], top[1], bottom[0], bottom[1]);
      g.addColorStop(0, '#1b1540');
      g.addColorStop(0.5, '#6c3466');
      g.addColorStop(0.82, '#ff8a52');
      g.addColorStop(1, '#ffd08a');
      c.fillStyle = g;
    } else {
      c.fillStyle = '#6c3466';
    }
    path(c, sky);
    c.fill();
    var sun = SPACE.toBandT(room, wall, eye, [1.4, 0.75, -29]);
    if (sun) {
      var r = 1.1 * sun[2] * GH;
      glowAt(c, sun[0], sun[1], r * 3, '255,190,120', 0.55);
      c.fillStyle = '#fff1c8';
      c.beginPath();
      c.arc(sun[0], sun[1], r * 0.45, 0, Math.PI * 2);
      c.fill();
    }
    var mts = SPACE.projectPoly(room, wall, eye, hall.mountains);
    if (mts) {
      path(c, mts);
      c.fillStyle = '#2b1838';
      c.fill();
    }
    var ground = SPACE.projectPoly(room, wall, eye,
      [[-40, HALL.floor, -6.3], [40, HALL.floor, -6.3], [40, HALL.floor, -30], [-40, HALL.floor, -30]]);
    if (ground) {
      path(c, ground);
      c.fillStyle = '#170d1f';
      c.fill();
    }
  }

  function drawPillar(c, room, wall, eye, p, box, lw) {
    for (var i = 0; i < p.faces.length; i++) fillFace(c, room, wall, eye, p.faces[i], box);
    var q = SPACE.toBandT(room, wall, eye, p.flame);
    if (!q) return;
    var s = q[2] * room.GH;
    glowAt(c, q[0], q[1], 0.32 * s * p.flicker, '255,150,60', 0.45);
    glowAt(c, q[0], q[1] - 0.01 * s, 0.07 * s * p.flicker, '255,230,170', 0.95);
  }

  function drawParticle(c, room, wall, eye, pt) {
    var q = SPACE.toBandT(room, wall, eye, pt.p);
    if (!q) return;
    var rad = Math.max(0.3, pt.r * q[2] * room.GH);
    var a = clamp(pt.a, 0, 1);
    if (pt.glow) glowAt(c, q[0], q[1], rad * pt.glow * 2, pt.rgb, 0.5 * a);
    c.fillStyle = 'rgba(' + pt.rgb + ',' + a.toFixed(3) + ')';
    c.beginPath();
    c.arc(q[0], q[1], rad, 0, Math.PI * 2);
    c.fill();
  }

  // Un mur : le mur réel autour de l'ouverture reste noir ; dans l'ouverture, la salle.
  function drawWall(c, room, wall, fd, lw) {
    var GH = room.GH;
    var eye = fd.eye;
    var op = fd.open;
    c.fillStyle = '#000';
    c.fillRect(wall.gx, 0, wall.gw, GH);
    var x0 = Math.max(wall.gx, op.X0);
    var x1 = Math.min(wall.gx + wall.gw, op.X1);
    if (x1 - x0 < 0.5) return;
    var y0 = op.y0;
    var y1 = op.y1;
    // Lumière de la salle qui déborde sur le mur autour de l'ouverture.
    if (fd.p > 0) {
      c.strokeStyle = 'rgba(255,170,95,' + (0.07 * fd.p).toFixed(3) + ')';
      [26, 14, 6].forEach(function (w) {
        c.lineWidth = w * lw;
        c.strokeRect(x0, y0, x1 - x0, y1 - y0);
      });
    }
    // Le mur encore fermé : des carreaux sombres.
    c.fillStyle = '#0d0e14';
    c.fillRect(x0, y0, x1 - x0, y1 - y0);
    c.strokeStyle = 'rgba(255,255,255,0.05)';
    c.lineWidth = lw;
    c.beginPath();
    var step = GH / 6;
    for (var gx = room.ax + Math.ceil((x0 - room.ax) / step) * step; gx < x1; gx += step) {
      c.moveTo(gx, y0);
      c.lineTo(gx, y1);
    }
    for (var gy = step; gy < GH; gy += step) {
      if (gy <= y0 || gy >= y1) continue;
      c.moveTo(x0, gy);
      c.lineTo(x1, gy);
    }
    c.stroke();
    // La fente qui s'élargit depuis l'arête.
    var lo = Math.max(x0, op.lo);
    var hi = Math.min(x1, op.hi);
    if (hi - lo > 0.2) {
      var box = [lo, y0, hi, y1];
      c.save();
      c.beginPath();
      c.rect(lo, y0, hi - lo, y1 - y0);
      c.clip();
      drawOutside(c, room, wall, eye);
      var i;
      for (i = 0; i < hall.door.length; i++) fillFace(c, room, wall, eye, hall.door[i], box);
      for (i = 0; i < hall.backing.length; i++) fillFace(c, room, wall, eye, hall.backing[i], box);
      for (i = 0; i < hall.stones.length; i++) fillFace(c, room, wall, eye, hall.stones[i], box);
      for (i = 0; i < fd.items.length; i++) {
        var it = fd.items[i];
        if (it.pillar) drawPillar(c, room, wall, eye, it.pillar, box, lw);
        else drawParticle(c, room, wall, eye, it.particle);
      }
      for (i = 0; i < reveals.length; i++) fillFace(c, room, wall, eye, reveals[i], box);
      c.restore();
    }
    // Bords lumineux de la fente pendant l'ouverture ; avant, un filet de lumière sur l'arête.
    var edges = [];
    if (fd.p > 0 && fd.p < 1) edges = [op.lo, op.hi];
    else if (fd.p === 0 && fd.since > 0.15) edges = [op.ax];
    var glow = fd.p === 0 ? clamp(fd.since / OPEN.delay, 0, 1) * (0.7 + 0.3 * Math.sin(fd.t * 40)) : 1 - fd.p;
    edges.forEach(function (ex) {
      if (ex < x0 - 1 || ex > x1 + 1) return;
      c.strokeStyle = 'rgba(255,190,110,' + (0.35 * glow).toFixed(3) + ')';
      c.lineWidth = 10 * lw;
      c.beginPath();
      c.moveTo(ex, y0);
      c.lineTo(ex, y1);
      c.stroke();
      c.strokeStyle = 'rgba(255,245,220,' + (0.95 * glow).toFixed(3) + ')';
      c.lineWidth = 2.5 * lw;
      c.stroke();
    });
  }

  var PORTAL = {
    OPEN: OPEN,
    HALL: HALL,
    PILLARS: PILLARS,
    PILLAR_HALF: PILLAR_HALF,
    prepare: prepare,
    drawWall: drawWall,
    buildHall: buildHall,
    buildReveals: buildReveals,
    hallBox: hallBox,
    opening: opening,
    openAmount: openAmount
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = PORTAL;
  else root.PORTAL = PORTAL;
})(this);
