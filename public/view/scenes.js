// Nouvelles scènes de la vue 3D, dessinées pour l'œil du spectateur (view/space.js), comme le coin
// ouvert (view/portal.js) :
//  - aquarium : les murs deviennent la vitre d'un grand aquarium, poissons, algues et bulles derrière ;
//  - espace : une fenêtre de vaisseau sur les étoiles, une planète à anneaux, des astéroïdes qui passent ;
//  - mur : le mur tombe brique par brique vers la pièce et laisse voir la salle cachée, puis se reconstruit ;
//  - inonde : la pièce se remplit d'eau (un canard flotte), puis se vide.
// Ce qui est derrière le plan d'un mur n'est dessiné que sur ce mur ; ce qui est devant (les briques
// qui tombent, l'eau, le canard) est dessiné sur tous les murs, chacun coupé à son cadre.
// Écrit en ES5 pour le navigateur du projecteur.
(function (root) {
  'use strict';

  var SPACE = root.SPACE;

  function rand(k) {
    var x = Math.sin(k * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  }

  function add(a, b) {
    return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  }

  function mul(a, k) {
    return [a[0] * k, a[1] * k, a[2] * k];
  }

  function path(c, pts, closed) {
    c.beginPath();
    for (var i = 0; i < pts.length; i++) {
      if (i) c.lineTo(pts[i][0], pts[i][1]);
      else c.moveTo(pts[i][0], pts[i][1]);
    }
    if (closed !== false) c.closePath();
  }

  // Étendue des murs (vus de dessus) : sert à construire ce qu'il y a derrière.
  function extent(room) {
    var maxX = 0;
    var maxZ = 0;
    room.walls.forEach(function (w) {
      [w.o, [w.o[0] + w.w * w.d[0], 0, w.o[2] + w.w * w.d[2]]].forEach(function (p) {
        maxX = Math.max(maxX, Math.abs(p[0]));
        maxZ = Math.max(maxZ, p[2]);
      });
    });
    return { x: maxX, z: maxZ };
  }

  function behind(wall, p) {
    return SPACE.wallSide(wall, p) < -0.005;
  }

  // Chaque mur, coupé à son cadre.
  function eachWall(c, room, fn) {
    for (var i = 0; i < room.walls.length; i++) {
      var wall = room.walls[i];
      c.save();
      c.beginPath();
      c.rect(wall.gx, 0, wall.gw, room.GH);
      c.clip();
      fn(wall, i);
      c.restore();
    }
  }

  function poly3(c, room, wall, e, pts) {
    var q = SPACE.projectPoly(room, wall, e, pts);
    if (!q) return false;
    path(c, q);
    return true;
  }

  // Une boîte (brique, astéroïde) : centre, trois demi-axes. Faces tournées vers l'œil, de la plus
  // lointaine à la plus proche, éclairées d'en haut à gauche.
  var LIGHT = SPACE.norm([-0.4, 0.8, 0.5]);
  function drawBox(c, room, wall, e, ctr, ax, color, edge) {
    var faces = [];
    for (var k = 0; k < 3; k++) {
      for (var s = -1; s <= 1; s += 2) {
        var n = mul(ax[k], s);
        var a = ax[(k + 1) % 3];
        var b = ax[(k + 2) % 3];
        var fc = add(ctr, n);
        var pts = [add(add(fc, a), b), add(add(fc, a), mul(b, -1)), add(add(fc, mul(a, -1)), mul(b, -1)), add(add(fc, mul(a, -1)), b)];
        var nn = SPACE.norm(n);
        if (SPACE.dot(nn, SPACE.sub(e, fc)) <= 0) continue;
        faces.push({ pts: pts, n: nn, c: fc });
      }
    }
    faces.sort(function (p, q) {
      var dp = SPACE.sub(p.c, e);
      var dq = SPACE.sub(q.c, e);
      return SPACE.dot(dq, dq) - SPACE.dot(dp, dp);
    });
    for (var i = 0; i < faces.length; i++) {
      var f = faces[i];
      if (!poly3(c, room, wall, e, f.pts)) continue;
      var lum = 0.45 + 0.55 * Math.max(0, SPACE.dot(f.n, LIGHT));
      c.fillStyle = 'rgb(' + Math.round(color[0] * lum) + ',' + Math.round(color[1] * lum) + ',' + Math.round(color[2] * lum) + ')';
      c.fill();
      if (edge) {
        c.strokeStyle = edge;
        c.lineWidth = 1;
        c.stroke();
      }
    }
  }

  // Cadre de hublot / de vitre autour d'un mur, avec rivets et reflet.
  function windowFrame(c, room, wall, lw, color, rivets) {
    var GH = room.GH;
    var b = GH * 0.035;
    c.strokeStyle = color;
    c.lineWidth = b * 2;
    c.strokeRect(wall.gx, 0, wall.gw, GH);
    c.strokeStyle = 'rgba(255,255,255,0.12)';
    c.lineWidth = 1.5 * lw;
    c.strokeRect(wall.gx + b, b, wall.gw - 2 * b, GH - 2 * b);
    if (rivets) {
      c.fillStyle = 'rgba(255,255,255,0.35)';
      for (var x = wall.gx + b * 2; x < wall.gx + wall.gw - b; x += GH * 0.12) {
        c.beginPath();
        c.arc(x, b * 0.5, b * 0.18, 0, Math.PI * 2);
        c.arc(x, GH - b * 0.5, b * 0.18, 0, Math.PI * 2);
        c.fill();
      }
    }
    // Reflet en biais sur la vitre.
    var g = c.createLinearGradient(wall.gx, 0, wall.gx + wall.gw, GH);
    g.addColorStop(0.2, 'rgba(255,255,255,0)');
    g.addColorStop(0.27, 'rgba(255,255,255,0.05)');
    g.addColorStop(0.32, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(wall.gx, 0, wall.gw, GH);
  }

  // ---------- aquarium ----------

  var AQ = null;

  function buildAquarium(room) {
    var ex = extent(room);
    var X = ex.x + 0.6;
    var back = -2.8;
    var fish = [];
    var plants = [];
    var rocks = [];
    var k;
    for (k = 0; k < 18; k++) {
      fish.push({
        y: 0.18 + rand(k * 3.1) * 0.7, z: back + 0.3 + rand(k * 5.7) * 2.2, sp: (0.12 + rand(k * 1.3) * 0.25) * (rand(k * 9.1) < 0.5 ? -1 : 1),
        off: rand(k * 7.7) * 20, len: 0.06 + rand(k * 2.9) * 0.1, hue: [20, 45, 200, 320, 180, 60][k % 6], wig: rand(k) * 6
      });
    }
    for (k = 0; k < 40; k++) {
      var p = [(rand(k * 4.3) * 2 - 1) * X, 0, back + 0.1 + rand(k * 8.1) * 2.6];
      if (room.walls.every(function (w) { return behind(w, p); })) plants.push({ p: p, h: 0.15 + rand(k * 6.6) * 0.45, ph: rand(k * 2.2) * 6, hue: 100 + rand(k) * 50 });
    }
    for (k = 0; k < 25; k++) {
      var q = [(rand(k * 3.3 + 1) * 2 - 1) * X, 0, back + 0.1 + rand(k * 5.1 + 2) * 2.6];
      if (room.walls.every(function (w) { return behind(w, q); })) rocks.push({ p: q, r: 0.03 + rand(k * 1.7) * 0.07, tone: 70 + rand(k * 4.4) * 50 });
    }
    return { X: X, back: back, front: ex.z + 0.3, fish: fish, plants: plants, rocks: rocks, key: room };
  }

  function aquarium(c, room, view, t, lw) {
    if (!AQ || AQ.key !== room) AQ = buildAquarium(room);
    var e = SPACE.eyePos(view);
    var GH = room.GH;
    var X = AQ.X;
    var back = AQ.back;
    var front = AQ.front;
    eachWall(c, room, function (wall) {
      var g = c.createLinearGradient(0, 0, 0, GH);
      g.addColorStop(0, '#0b5a86');
      g.addColorStop(1, '#03203a');
      c.fillStyle = g;
      c.fillRect(wall.gx, 0, wall.gw, GH);
      // Fond, côtés et sable de l'aquarium.
      var top = 1.4;
      if (poly3(c, room, wall, e, [[-X, -0.05, back], [X, -0.05, back], [X, top, back], [-X, top, back]])) {
        var bg = c.createLinearGradient(0, 0, 0, GH);
        bg.addColorStop(0, '#0e4f78');
        bg.addColorStop(1, '#062a45');
        c.fillStyle = bg;
        c.fill();
      }
      [-1, 1].forEach(function (s) {
        if (poly3(c, room, wall, e, [[s * X, -0.05, back], [s * X, -0.05, front], [s * X, top, front], [s * X, top, back]])) {
          c.fillStyle = '#073554';
          c.fill();
        }
      });
      if (poly3(c, room, wall, e, [[-X, 0, front], [X, 0, front], [X, 0, back], [-X, 0, back]])) {
        c.fillStyle = '#b89b62';
        c.fill();
      }
      // Rides du sable, plus serrées au loin.
      c.strokeStyle = 'rgba(80,60,30,0.35)';
      c.lineWidth = lw;
      for (var z = back; z < front; z += 0.25) {
        var seg = SPACE.projectSegment(room, wall, e, [-X, 0.001, z], [X, 0.001, z]);
        if (!seg || !behind(wall, [0, 0, z]) && z > 0) continue;
        c.beginPath();
        c.moveTo(seg[0][0], seg[0][1]);
        c.lineTo(seg[1][0], seg[1][1]);
        c.stroke();
      }
      // Cailloux et algues.
      AQ.rocks.forEach(function (r) {
        var q = SPACE.toBandT(room, wall, e, r.p);
        if (!q || !behind(wall, r.p)) return;
        c.fillStyle = 'rgb(' + Math.round(r.tone) + ',' + Math.round(r.tone * 0.95) + ',' + Math.round(r.tone * 0.9) + ')';
        c.beginPath();
        c.ellipse ? c.ellipse(q[0], q[1], r.r * q[2] * GH * 1.4, r.r * q[2] * GH, 0, Math.PI, 0) : c.arc(q[0], q[1], r.r * q[2] * GH, Math.PI, 0);
        c.fill();
      });
      AQ.plants.forEach(function (pl) {
        if (!behind(wall, pl.p)) return;
        var pts = [];
        for (var k = 0; k <= 6; k++) {
          var f = k / 6;
          var sway = Math.sin(t * 1.4 + pl.ph + f * 2.5) * 0.05 * f;
          var q = SPACE.toBandT(room, wall, e, [pl.p[0] + sway, pl.h * f, pl.p[2]]);
          if (!q) return;
          pts.push(q);
        }
        c.strokeStyle = 'hsl(' + Math.round(pl.hue) + ',55%,32%)';
        c.lineCap = 'round';
        c.lineWidth = Math.max(1, 0.018 * pts[0][2] * GH);
        path(c, pts, false);
        c.stroke();
      });
      // Poissons, du plus lointain au plus proche.
      var list = AQ.fish.map(function (f) {
        var span = 2 * X;
        var x = (((f.off + t * f.sp) % span) + span) % span - X;
        var p = [x, f.y + Math.sin(t * 0.7 + f.wig) * 0.04, f.z];
        return { f: f, p: p, d: SPACE.dot(SPACE.sub(p, e), SPACE.sub(p, e)) };
      });
      list.sort(function (a, b) { return b.d - a.d; });
      list.forEach(function (o) {
        if (!behind(wall, o.p)) return;
        var q = SPACE.toBandT(room, wall, e, o.p);
        var ahead = SPACE.toBand(room, wall, e, [o.p[0] + (o.f.sp > 0 ? 0.05 : -0.05), o.p[1], o.p[2]]);
        if (!q || !ahead) return;
        drawFish(c, q[0], q[1], o.f.len * q[2] * GH, Math.atan2(ahead[1] - q[1], ahead[0] - q[0]), o.f.hue, t * 8 + o.f.wig);
      });
      // Bulles.
      c.strokeStyle = 'rgba(220,240,255,0.7)';
      c.lineWidth = lw;
      for (var b = 0; b < 30; b++) {
        var bx = (rand(b * 3.7) * 2 - 1) * X * 0.6;
        var bz = back + 0.4 + rand(b * 1.9) * 1.8;
        var by = ((t * (0.08 + rand(b) * 0.1) + rand(b * 7.3)) % 1.2) - 0.05;
        var bp = [bx + Math.sin(t * 2 + b) * 0.02, by, bz];
        if (!behind(wall, bp)) continue;
        var bq = SPACE.toBandT(room, wall, e, bp);
        if (!bq) continue;
        c.beginPath();
        c.arc(bq[0], bq[1], Math.max(1, 0.008 * bq[2] * GH), 0, Math.PI * 2);
        c.stroke();
      }
      // Rayons de lumière venus de la surface, et reflets qui dansent.
      c.save();
      c.globalCompositeOperation = 'lighter';
      for (var r = 0; r < 5; r++) {
        var rx = wall.gx + ((r * 0.23 + t * 0.01) % 1) * wall.gw;
        var rg = c.createLinearGradient(rx, 0, rx + GH * 0.3, GH);
        rg.addColorStop(0, 'rgba(150,220,255,0.10)');
        rg.addColorStop(1, 'rgba(150,220,255,0)');
        c.fillStyle = rg;
        c.beginPath();
        c.moveTo(rx, 0);
        c.lineTo(rx + GH * 0.12, 0);
        c.lineTo(rx + GH * 0.45, GH);
        c.lineTo(rx + GH * 0.25, GH);
        c.closePath();
        c.fill();
      }
      c.restore();
      windowFrame(c, room, wall, lw, '#1c2b33', false);
    });
  }

  function drawFish(c, x, y, len, ang, hue, ph) {
    if (len < 1.5) return;
    c.save();
    c.translate(x, y);
    c.rotate(ang);
    var flip = Math.abs(ang) > Math.PI / 2;
    if (flip) c.scale(1, -1);
    var g = c.createLinearGradient(0, -len * 0.4, 0, len * 0.4);
    g.addColorStop(0, 'hsl(' + hue + ',90%,65%)');
    g.addColorStop(1, 'hsl(' + hue + ',80%,38%)');
    c.fillStyle = g;
    c.beginPath();
    c.ellipse ? c.ellipse(0, 0, len * 0.5, len * 0.25, 0, 0, Math.PI * 2) : c.arc(0, 0, len * 0.3, 0, Math.PI * 2);
    c.fill();
    var tail = Math.sin(ph) * len * 0.08;
    c.beginPath();
    c.moveTo(-len * 0.4, 0);
    c.lineTo(-len * 0.75, -len * 0.25 + tail);
    c.lineTo(-len * 0.75, len * 0.25 + tail);
    c.closePath();
    c.fill();
    c.fillStyle = 'rgba(255,255,255,0.5)';
    c.fillRect(-len * 0.05, -len * 0.24, len * 0.06, len * 0.48);
    c.fillStyle = '#111';
    c.beginPath();
    c.arc(len * 0.3, -len * 0.05, len * 0.05, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }

  // ---------- espace ----------

  var SP = null;

  function buildSpace(room) {
    var stars = [];
    for (var k = 0; k < 500; k++) {
      // Directions vers l'arrière, à grande distance : elles bougent à peine quand l'œil bouge.
      var a = rand(k * 1.1) * Math.PI * 2;
      var u = rand(k * 2.3) * 2 - 1;
      var r = Math.sqrt(1 - u * u);
      var dir = [r * Math.cos(a), u * 0.8 + 0.3, -Math.abs(r * Math.sin(a)) - 0.3];
      var dist = 15 + rand(k * 3.7) * 40;
      stars.push({ p: mul(SPACE.norm(dir), dist), b: rand(k * 5.9), ph: rand(k * 7.1) * 6, hue: rand(k * 8.3) < 0.2 ? 30 : rand(k) < 0.2 ? 210 : 0 });
    }
    var rocks = [];
    for (k = 0; k < 7; k++) {
      rocks.push({ y: 0.2 + rand(k * 4.1) * 0.8, z: -1.2 - rand(k * 6.3) * 5, sp: 0.15 + rand(k * 2.7) * 0.3, off: rand(k * 9.3) * 30, s: 0.04 + rand(k * 3.9) * 0.08, axis: SPACE.norm([rand(k), rand(k + 1), rand(k + 2)]), spin: 0.5 + rand(k * 1.9) });
    }
    return { stars: stars, rocks: rocks, X: extent(room).x + 3, key: room };
  }

  function space(c, room, view, t, lw) {
    if (!SP || SP.key !== room) SP = buildSpace(room);
    var e = SPACE.eyePos(view);
    var GH = room.GH;
    var planet = [2.6, 1.7, -18];
    eachWall(c, room, function (wall) {
      c.fillStyle = '#01020a';
      c.fillRect(wall.gx, 0, wall.gw, GH);
      // Nébuleuses.
      [[[-6, 3, -30], 9, 'rgba(120,60,200,'], [[8, 1, -35], 11, 'rgba(30,120,200,'], [[0, 6, -40], 8, 'rgba(200,60,120,']].forEach(function (n) {
        var q = SPACE.toBandT(room, wall, e, n[0]);
        if (!q || !behind(wall, n[0])) return;
        var R = n[1] * q[2] * GH;
        var g = c.createRadialGradient(q[0], q[1], 0, q[0], q[1], R);
        g.addColorStop(0, n[2] + '0.22)');
        g.addColorStop(1, n[2] + '0)');
        c.fillStyle = g;
        c.fillRect(q[0] - R, q[1] - R, 2 * R, 2 * R);
      });
      SP.stars.forEach(function (s) {
        if (!behind(wall, s.p)) return;
        var q = SPACE.toBand(room, wall, e, s.p);
        if (!q) return;
        var tw = 0.6 + 0.4 * Math.sin(t * (1 + s.b * 2) + s.ph);
        c.fillStyle = s.hue ? 'hsla(' + s.hue + ',80%,80%,' + (tw * (0.4 + 0.6 * s.b)).toFixed(2) + ')' : 'rgba(255,255,255,' + (tw * (0.4 + 0.6 * s.b)).toFixed(2) + ')';
        var r = (0.8 + s.b * 1.8) * lw;
        c.fillRect(q[0] - r / 2, q[1] - r / 2, r, r);
      });
      // Planète à anneaux, et sa lune qui tourne.
      if (behind(wall, planet)) {
        var pq = SPACE.toBandT(room, wall, e, planet);
        if (pq) {
          var R = 1.5 * pq[2] * GH;
          ring(c, pq, R, t, true);
          var pg = c.createRadialGradient(pq[0] - R * 0.4, pq[1] - R * 0.4, R * 0.1, pq[0], pq[1], R);
          pg.addColorStop(0, '#f3d39a');
          pg.addColorStop(0.6, '#c7813f');
          pg.addColorStop(1, '#3a1d0c');
          c.fillStyle = pg;
          c.beginPath();
          c.arc(pq[0], pq[1], R, 0, Math.PI * 2);
          c.fill();
          // Bandes de nuages.
          c.save();
          c.beginPath();
          c.arc(pq[0], pq[1], R, 0, Math.PI * 2);
          c.clip();
          c.strokeStyle = 'rgba(255,230,190,0.18)';
          c.lineWidth = R * 0.08;
          for (var b = -3; b <= 3; b++) {
            c.beginPath();
            c.ellipse ? c.ellipse(pq[0] + Math.sin(t * 0.1 + b) * R * 0.05, pq[1] + b * R * 0.25, R * 1.1, R * 0.05, 0.1, 0, Math.PI * 2) : c.arc(pq[0], pq[1] + b * R * 0.25, R, 0, Math.PI * 2);
            c.stroke();
          }
          c.restore();
          ring(c, pq, R, t, false);
        }
      }
      var moon = [planet[0] + Math.cos(t * 0.15) * 4, planet[1] + Math.sin(t * 0.15) * 0.8, planet[2] + Math.sin(t * 0.15) * 4];
      if (behind(wall, moon)) {
        var mq = SPACE.toBandT(room, wall, e, moon);
        if (mq) {
          var mr = 0.32 * mq[2] * GH;
          var mg = c.createRadialGradient(mq[0] - mr * 0.3, mq[1] - mr * 0.3, 0, mq[0], mq[1], mr);
          mg.addColorStop(0, '#e6e6ee');
          mg.addColorStop(1, '#4a4a58');
          c.fillStyle = mg;
          c.beginPath();
          c.arc(mq[0], mq[1], mr, 0, Math.PI * 2);
          c.fill();
        }
      }
      // Astéroïdes qui passent, en 3D.
      SP.rocks.forEach(function (r, i) {
        var span = 2 * SP.X;
        var x = (((r.off + t * r.sp) % span) + span) % span - SP.X;
        var ctr = [x, r.y, r.z];
        if (!behind(wall, ctr)) return;
        var rot = SPACE.rotation(r.axis, t * r.spin);
        var ax = [[r.s, 0, 0], [0, r.s * 0.8, 0], [0, 0, r.s * 0.9]].map(function (v) { return SPACE.rotate(rot, v); });
        drawBox(c, room, wall, e, ctr, ax, [150 - i * 6, 130 - i * 5, 115], 'rgba(0,0,0,0.4)');
      });
      // Étoile filante.
      var sh = (t % 7) / 7;
      if (sh < 0.1) {
        var k = sh / 0.1;
        var a = [-4 + Math.floor(t / 7) % 3 * 3 + k * 6, 2.5 - k * 1.5, -8];
        var bpt = [a[0] - 0.8, a[1] + 0.25, a[2]];
        var seg = behind(wall, a) ? SPACE.projectSegment(room, wall, e, a, bpt) : null;
        if (seg) {
          var lg = c.createLinearGradient(seg[0][0], seg[0][1], seg[1][0], seg[1][1]);
          lg.addColorStop(0, 'rgba(255,255,255,' + (1 - k).toFixed(2) + ')');
          lg.addColorStop(1, 'rgba(255,255,255,0)');
          c.strokeStyle = lg;
          c.lineWidth = 2 * lw;
          c.beginPath();
          c.moveTo(seg[0][0], seg[0][1]);
          c.lineTo(seg[1][0], seg[1][1]);
          c.stroke();
        }
      }
      windowFrame(c, room, wall, lw, '#2a2f3a', true);
    });
  }

  // Anneaux : la moitié arrière avant la planète, la moitié avant après.
  function ring(c, q, R, t, backHalf) {
    c.save();
    c.translate(q[0], q[1]);
    c.rotate(-0.35);
    c.strokeStyle = 'rgba(230,200,150,0.55)';
    c.lineWidth = R * 0.12;
    c.beginPath();
    if (c.ellipse) c.ellipse(0, 0, R * 1.8, R * 0.42, 0, backHalf ? Math.PI : 0, backHalf ? 2 * Math.PI : Math.PI);
    c.stroke();
    c.strokeStyle = 'rgba(200,170,120,0.35)';
    c.lineWidth = R * 0.05;
    c.beginPath();
    if (c.ellipse) c.ellipse(0, 0, R * 2.05, R * 0.5, 0, backHalf ? Math.PI : 0, backHalf ? 2 * Math.PI : Math.PI);
    c.stroke();
    c.restore();
    void t;
  }

  // ---------- le mur qui tombe brique par brique ----------

  var BR = null;
  var CYCLE = 42;

  function buildBricks(room) {
    var list = [];
    var bh = 1 / 10;
    var bw = 0.24;
    room.walls.forEach(function (w, wi) {
      for (var r = 0; r < 10; r++) {
        var off = r % 2 ? bw / 2 : 0;
        for (var u0 = -off; u0 < w.w - 1e-6; u0 += bw) {
          var a = Math.max(0, u0);
          var b = Math.min(w.w, u0 + bw);
          if (b - a < 0.02) continue;
          var um = (a + b) / 2;
          var ym = (r + 0.5) * bh;
          // Distance au coin (ou au milieu) : les briques tombent du coin vers les bords.
          var p = [w.o[0] + um * w.d[0], ym, w.o[2] + um * w.d[2]];
          var order = Math.sqrt(p[0] * p[0] + Math.pow(ym - 0.5, 2) * 0.5) + rand(list.length * 3.3) * 0.5;
          list.push({ wall: wi, u: um, y: ym, hw: (b - a) / 2 - 0.004, hh: bh / 2 - 0.004, order: order, tone: 150 + rand(list.length) * 40, crack: rand(list.length * 1.7) });
        }
      }
    });
    var max = 0;
    list.forEach(function (b) { max = Math.max(max, b.order); });
    list.forEach(function (b) { b.start = 3 + (b.order / (max || 1)) * 20; });
    return { list: list, key: room };
  }

  function brickWall(c, room, view, t, lw) {
    if (!BR || BR.key !== room) BR = buildBricks(room);
    var e = SPACE.eyePos(view);
    var GH = room.GH;
    var ct = t % CYCLE;
    // Au retour (33-38 s), les briques reviennent dans l'ordre inverse.
    var back = ct > 33;
    function fallAge(b) {
      if (!back) return ct - b.start;
      var k = (ct - 33) / 5;
      var revStart = (1 - (b.start - 3) / 20) * 0.8;
      return Math.max(-1, 1.6 * (1 - Math.min(1, Math.max(0, (k - revStart) / 0.2))));
    }
    var fd = root.PORTAL ? root.PORTAL.prepare(room, e, t, 1e3) : null;
    var falling = [];
    eachWall(c, room, function (wall, wi) {
      // Derrière : la salle cachée du coin ouvert.
      if (fd) root.PORTAL.drawWall(c, room, wall, fd, lw);
      else {
        c.fillStyle = '#05070d';
        c.fillRect(wall.gx, 0, wall.gw, GH);
      }
      BR.list.forEach(function (b) {
        if (b.wall !== wi) return;
        var age = fallAge(b);
        var x0 = wall.gx + (b.u - b.hw) * GH;
        var y0 = GH * (1 - b.y - b.hh);
        if (age > 0) {
          if (age < 1.6) falling.push({ b: b, age: age });
          // Le trou laissé par la brique : un bord sombre.
          return;
        }
        var shake = age > -0.6 ? Math.sin(t * 60 + b.u * 10) * lw * 1.2 * (1 + age / 0.6) : 0;
        c.fillStyle = 'rgb(' + Math.round(b.tone) + ',' + Math.round(b.tone * 0.48) + ',' + Math.round(b.tone * 0.35) + ')';
        c.fillRect(x0 + shake, y0, b.hw * 2 * GH, b.hh * 2 * GH);
        c.fillStyle = 'rgba(255,255,255,0.08)';
        c.fillRect(x0 + shake, y0, b.hw * 2 * GH, b.hh * 0.5 * GH);
        // Fissures juste avant la chute.
        if (age > -1.5 && b.crack > 0.4) {
          c.strokeStyle = 'rgba(30,10,5,0.8)';
          c.lineWidth = lw;
          c.beginPath();
          c.moveTo(x0 + b.hw * GH * 0.6, y0);
          c.lineTo(x0 + b.hw * GH, y0 + b.hh * GH);
          c.lineTo(x0 + b.hw * GH * 0.8, y0 + b.hh * 2 * GH);
          c.stroke();
        }
      });
      // Joints de mortier.
      c.strokeStyle = 'rgba(40,30,25,0.6)';
      c.lineWidth = lw;
    });
    // Les briques qui tombent vers la pièce, en 3D, sur tous les murs.
    falling.sort(function (a, b) { return a.age - b.age; });
    eachWall(c, room, function (wall) {
      falling.forEach(function (f) {
        var b = f.b;
        var w = room.walls[b.wall];
        var a = f.age;
        var p0 = [w.o[0] + b.u * w.d[0], b.y, w.o[2] + b.u * w.d[2]];
        var ctr = add(add(p0, mul(w.m, 0.05 + 0.5 * a)), [0, -1.1 * a * a, 0]);
        var rot = SPACE.rotation(w.d, -a * 2.2 * (b.crack > 0.5 ? 1 : -0.7));
        var ax = [mul(w.d, b.hw), [0, b.hh, 0], mul(w.m, 0.05)].map(function (v) { return SPACE.rotate(rot, v); });
        drawBox(c, room, wall, e, ctr, ax, [b.tone, b.tone * 0.48, b.tone * 0.35], 'rgba(0,0,0,0.25)');
      });
    });
  }

  // ---------- la pièce se remplit d'eau ----------

  function waterLevel(t) {
    var ct = t % 40;
    if (ct < 4) return 0;
    if (ct < 20) return 0.72 * Math.sin(((ct - 4) / 16) * Math.PI / 2);
    if (ct < 30) return 0.72 + 0.01 * Math.sin(ct * 2);
    if (ct < 37) return 0.72 * (1 - (ct - 30) / 7);
    return 0;
  }

  function flood(c, room, view, t, lw) {
    var e = SPACE.eyePos(view);
    var GH = room.GH;
    var L = waterLevel(t);
    eachWall(c, room, function (wall) {
      // Mur carrelé de salle de bain.
      c.fillStyle = '#7d939c';
      c.fillRect(wall.gx, 0, wall.gw, GH);
      var step = GH / 8;
      c.strokeStyle = 'rgba(40,55,62,0.6)';
      c.lineWidth = 1.2 * lw;
      c.beginPath();
      var first = room.ax + Math.ceil((wall.gx - room.ax) / step) * step;
      for (var x = first; x < wall.gx + wall.gw; x += step) {
        c.moveTo(x, 0);
        c.lineTo(x, GH);
      }
      for (var y = step; y < GH; y += step) {
        c.moveTo(wall.gx, y);
        c.lineTo(wall.gx + wall.gw, y);
      }
      c.stroke();
      if (L <= 0.001) return;
      // L'eau : le mur vu à travers l'eau, sous la ligne de flottaison.
      var wy = GH * (1 - L);
      var g = c.createLinearGradient(0, wy, 0, GH);
      g.addColorStop(0, 'rgba(40,150,210,0.55)');
      g.addColorStop(1, 'rgba(5,40,90,0.85)');
      c.fillStyle = g;
      c.fillRect(wall.gx, wy, wall.gw, GH - wy);
      // Reflets qui dansent sur le mur, sous l'eau.
      c.save();
      c.beginPath();
      c.rect(wall.gx, wy, wall.gw, GH - wy);
      c.clip();
      c.globalCompositeOperation = 'lighter';
      c.strokeStyle = 'rgba(160,230,255,0.10)';
      c.lineWidth = 3 * lw;
      for (var k = 0; k < 14; k++) {
        c.beginPath();
        for (var s = 0; s <= 20; s++) {
          var xx = wall.gx + (s / 20) * wall.gw;
          var yy = wy + (k + 0.5) * (GH - wy) / 14 + Math.sin(xx * 0.03 + t * 1.5 + k) * GH * 0.012;
          if (s) c.lineTo(xx, yy);
          else c.moveTo(xx, yy);
        }
        c.stroke();
      }
      c.restore();
      // La surface de l'eau dans la pièce : des vaguelettes de plus en plus près de l'œil.
      c.strokeStyle = 'rgba(220,245,255,0.5)';
      for (var r = 0; r < 7; r++) {
        var dz = 0.12 + r * r * 0.06;
        var pts = [];
        for (var u = 0; u <= wall.w + 1e-6; u += wall.w / 24) {
          var p = [wall.o[0] + u * wall.d[0] + dz * wall.m[0], L + Math.sin(u * 9 + t * 2 + r) * 0.006, wall.o[2] + u * wall.d[2] + dz * wall.m[2]];
          var q = SPACE.toBand(room, wall, e, p);
          if (q) pts.push(q);
        }
        if (pts.length < 2) continue;
        c.globalAlpha = Math.max(0.1, 0.6 - r * 0.07);
        c.lineWidth = (1.2 + r * 0.4) * lw;
        path(c, pts, false);
        c.stroke();
      }
      c.globalAlpha = 1;
      // La ligne de flottaison, bien nette.
      c.strokeStyle = 'rgba(230,250,255,0.9)';
      c.lineWidth = 2 * lw;
      c.beginPath();
      for (var sx = 0; sx <= 30; sx++) {
        var lx = wall.gx + (sx / 30) * wall.gw;
        var ly = wy + Math.sin(lx * 0.05 + t * 3) * lw * 1.5;
        if (sx) c.lineTo(lx, ly);
        else c.moveTo(lx, ly);
      }
      c.stroke();
    });
    if (L <= 0.05) return;
    // Un canard jaune flotte au milieu de la pièce, et quelques bulles montent.
    var duck = [Math.sin(t * 0.25) * 0.5, L + Math.sin(t * 2) * 0.01, 0.6 + Math.cos(t * 0.2) * 0.25];
    eachWall(c, room, function (wall) {
      for (var b = 0; b < 16; b++) {
        var bp = [(rand(b * 2.1) - 0.5) * 1.6, ((t * 0.15 + rand(b * 5.3)) % 1) * L, 0.2 + rand(b * 3.9) * 0.9];
        var bq = SPACE.toBandT(room, wall, e, bp);
        if (!bq) continue;
        c.strokeStyle = 'rgba(230,250,255,0.6)';
        c.lineWidth = lw;
        c.beginPath();
        c.arc(bq[0], bq[1], Math.max(1, 0.01 * bq[2] * GH), 0, Math.PI * 2);
        c.stroke();
      }
      var q = SPACE.toBandT(room, wall, e, duck);
      if (q) drawDuck(c, q[0], q[1], 0.14 * q[2] * GH, Math.sin(t * 1.3) * 0.1);
    });
  }

  function drawDuck(c, x, y, s, tilt) {
    c.save();
    c.translate(x, y);
    c.rotate(tilt);
    c.fillStyle = '#ffd23f';
    c.beginPath();
    c.ellipse ? c.ellipse(0, -s * 0.25, s * 0.75, s * 0.35, 0, 0, Math.PI * 2) : c.arc(0, -s * 0.25, s * 0.6, 0, Math.PI * 2);
    c.fill();
    c.beginPath();
    c.arc(s * 0.4, -s * 0.75, s * 0.3, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#ff8a1f';
    c.beginPath();
    c.moveTo(s * 0.65, -s * 0.78);
    c.lineTo(s * 0.98, -s * 0.7);
    c.lineTo(s * 0.65, -s * 0.62);
    c.closePath();
    c.fill();
    c.fillStyle = '#111';
    c.beginPath();
    c.arc(s * 0.48, -s * 0.85, s * 0.05, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = 'rgba(200,240,255,0.5)';
    c.fillRect(-s * 0.8, -s * 0.02, s * 1.6, s * 0.05);
    c.restore();
  }

  root.SCENES3D = {
    aquarium: aquarium,
    espace: space,
    mur: brickWall,
    inonde: flood,
    waterLevel: waterLevel
  };
})(this);
