// Ambiances : rien à gagner, des animations qui suivent les formes calées, dessinées directement à
// l'écran (comme le calage, sans cadre de jeu). Choisies dans la télécommande :
//  - néon : des lignes lumineuses parcourent le contour de chaque forme ;
//  - construction : chaque meuble se dessine trait par trait, se remplit, puis se défait en poussière ;
//  - feu : un feu de cheminée brûle sur la forme choisie (veilleuse) ;
//  - aurore : une aurore boréale et des étoiles sur les murs (ou au plafond), les meubles en ombre ;
//  - musique : les contours bougent au rythme du son (micro du téléphone ou de l'ordinateur ; sans
//    micro, un rythme de démonstration).
// Écrit en ES5.
(function (root) {
  'use strict';

  var WORLD = root.WORLD;
  var MODES = root.MODES;
  var Sound = root.GAME && root.GAME.kit ? root.GAME.kit.Sound : null;

  var AM = {
    t: 0,
    key: '',
    outlines: [],
    faces: [],
    parts: [],
    stars: [],
    audio: { v: [0, 0, 0, 0], at: -100, beat: 0, beatAt: -100, local: false, demoBeat: 0 },
    smooth: [0, 0, 0, 0],
    kick: 0,
    crackT: 0,
    lastEffect: ''
  };

  // ---------- formes à l'écran ----------

  function lengthOf(pts, closed) {
    var segs = [];
    var total = 0;
    var n = closed ? pts.length : pts.length - 1;
    for (var i = 0; i < n; i++) {
      var a = pts[i];
      var b = pts[(i + 1) % pts.length];
      var l = Math.sqrt((b[0] - a[0]) * (b[0] - a[0]) + (b[1] - a[1]) * (b[1] - a[1]));
      segs.push({ a: a, b: b, l: l, at: total });
      total += l;
    }
    return { segs: segs, total: total };
  }

  // Point à la distance d le long du contour.
  function along(o, d) {
    if (!o.total) return o.pts[0];
    d = ((d % o.total) + o.total) % o.total;
    for (var i = 0; i < o.segs.length; i++) {
      var s = o.segs[i];
      if (d <= s.at + s.l) {
        var f = s.l ? (d - s.at) / s.l : 0;
        return [s.a[0] + (s.b[0] - s.a[0]) * f, s.a[1] + (s.b[1] - s.a[1]) * f];
      }
    }
    return o.pts[o.pts.length - 1];
  }

  function ensure(state, W, H) {
    var shapes = state.shapes || [];
    var key = JSON.stringify([W, H, shapes.map(function (s) { return [s.id, s.type, s.points]; })]);
    if (key === AM.key) return;
    AM.key = key;
    AM.outlines = [];
    AM.faces = [];
    shapes.forEach(function (s, idx) {
      if (s.type === 'face') {
        AM.faces.push(s.points.map(function (p) { return [p[0] * W, p[1] * H]; }));
        return;
      }
      var o = WORLD.shapeOutline(s, W, H);
      if (!o || o.pts.length < 2) return;
      var pts = o.pts;
      var L = lengthOf(pts, o.closed);
      var cx = 0;
      var cy = 0;
      pts.forEach(function (p) {
        cx += p[0];
        cy += p[1];
      });
      cx /= pts.length;
      cy /= pts.length;
      var tops;
      if (o.closed) {
        var poly = pts.slice();
        if (WORLD.signedArea(poly) < 0) poly.reverse();
        tops = WORLD.topChains(poly);
      } else {
        tops = [pts[0][0] <= pts[pts.length - 1][0] ? pts.slice() : pts.slice().reverse()];
      }
      AM.outlines.push({ id: s.id, index: idx, pts: pts, closed: o.closed, segs: L.segs, total: L.total, cx: cx, cy: cy, tops: tops });
    });
    AM.stars = [];
    for (var i = 0; i < 160; i++) AM.stars.push({ x: Math.random() * W, y: Math.random() * H, r: 0.4 + Math.random() * 1.4, ph: Math.random() * 6 });
  }

  function path(c, pts, closed) {
    c.beginPath();
    for (var i = 0; i < pts.length; i++) {
      if (i) c.lineTo(pts[i][0], pts[i][1]);
      else c.moveTo(pts[i][0], pts[i][1]);
    }
    if (closed) c.closePath();
  }

  // ---------- couleurs ----------

  function hueFor(palette, i, t) {
    if (palette === 'chaud') return 10 + ((i * 23 + t * 8) % 45);
    if (palette === 'froid') return 175 + ((i * 31 + t * 10) % 85);
    if (palette === 'fete') return (i * 97 + Math.floor(t * 1.5) * 67) % 360;
    return (t * 18 + i * 47) % 360;
  }

  function col(h, l, a) {
    return 'hsla(' + Math.round(h) + ',100%,' + Math.round(l) + '%,' + (a == null ? 1 : a.toFixed(3)) + ')';
  }

  // ---------- qualité graphique ----------
  // Réglage « Qualité graphique » (reglages.js, « Auto » suit l'écran du projecteur). Haute : comme
  // toujours. Moyenne : lueurs (shadowBlur) divisées par deux, 60 % des particules. Basse : aucune lueur
  // floue (un trait large et transparent la remplace là où elle compte), 30 % des particules, moins
  // d'étoiles et de bandes d'aurore.
  //  glow : facteur du shadowBlur ; parts : nombre de particules ; size : leur taille (un peu plus
  //  grosses quand il y en a moins) ; stars : part des étoiles dessinées ; tail : longueur en points des
  //  comètes du néon ; step : largeur des bandes d'aurore ; layers : nombre de rideaux d'aurore.
  var QUALITY = {
    haute: { glow: 1, parts: 1, size: 1, stars: 1, tail: 14, step: 1, layers: 3 },
    moyenne: { glow: 0.5, parts: 0.6, size: 1.1, stars: 0.7, tail: 10, step: 1.5, layers: 3 },
    basse: { glow: 0, parts: 0.3, size: 1.25, stars: 0.45, tail: 6, step: 2.5, layers: 2 }
  };
  var Q = QUALITY.haute;

  function readQuality() {
    var R = root.REGLAGES;
    Q = QUALITY[R && R.quality ? R.quality() : 'haute'] || QUALITY.haute;
  }

  function glow(c, blur) {
    c.shadowBlur = blur * Q.glow;
  }

  // Nombre de particules à lancer selon la qualité (au moins une s'il en fallait).
  function many(n) {
    return n > 0 ? Math.max(1, Math.round(n * Q.parts)) : 0;
  }

  // ---------- particules ----------

  function particle(x, y, vx, vy, life, h, l, r, g) {
    if (AM.parts.length > 900 * Q.parts) return;
    AM.parts.push({ x: x, y: y, vx: vx, vy: vy, life: life, max: life, h: h, l: l, r: r, g: g || 0 });
  }

  function stepParts(dt) {
    for (var i = 0; i < AM.parts.length; i++) {
      var p = AM.parts[i];
      p.vy += p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
    }
    AM.parts = AM.parts.filter(function (p) { return p.life > 0; });
  }

  function drawParts(c, fire) {
    c.save();
    c.globalCompositeOperation = 'lighter';
    for (var i = 0; i < AM.parts.length; i++) {
      var p = AM.parts[i];
      var k = p.life / p.max;
      var h = fire ? 4 + 48 * k * k : p.h;
      var l = fire ? 22 + 55 * k * k : p.l;
      c.fillStyle = col(h, l, Math.min(1, k * 2) * (fire ? 0.32 : 0.9));
      c.beginPath();
      c.arc(p.x, p.y, p.r * Q.size * (fire ? 0.25 + 0.75 * k : 1), 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  }

  // ---------- effets ----------

  function neon(c, W, H, pal, dt) {
    var u = Math.min(W, H) / 100;
    c.save();
    c.lineJoin = 'round';
    c.lineCap = 'round';
    var n = Q.tail;
    for (var i = 0; i < AM.outlines.length; i++) {
      var o = AM.outlines[i];
      var h = hueFor(pal, i, AM.t);
      c.shadowColor = col(h, 60);
      glow(c, 2.2 * u);
      if (!Q.glow) {
        // Sans flou : un trait large et transparent sous le néon fait la lueur.
        c.strokeStyle = col(h, 60, 0.16);
        c.lineWidth = 1.8 * u;
        path(c, o.pts, o.closed);
        c.stroke();
      }
      c.strokeStyle = col(h, 55, 0.55);
      c.lineWidth = 0.45 * u;
      path(c, o.pts, o.closed);
      c.stroke();
      // Trois comètes qui font le tour (moins de points en qualité réduite, pour la même longueur).
      glow(c, 3 * u);
      for (var k = 0; k < 3; k++) {
        var head = AM.t * Math.max(80, o.total * 0.18) + (k * o.total) / 3;
        for (var j = 0; j < n; j++) {
          var f = (j * 14) / n; // position dans la queue, comme sur 14 points
          var q = along(o, head - f * 0.9 * u);
          c.fillStyle = col(h, 75 + f, 1 - f / 14);
          c.beginPath();
          c.arc(q[0], q[1], (0.65 - f * 0.035) * u, 0, Math.PI * 2);
          c.fill();
        }
      }
    }
    c.restore();
    void dt;
  }

  // Chaque forme suit son cycle, décalé des autres : tracé, remplissage, éclat, poussière, pause.
  function construction(c, W, H, pal, dt) {
    var u = Math.min(W, H) / 100;
    var CYCLE = 11;
    c.save();
    c.lineJoin = 'round';
    for (var i = 0; i < AM.outlines.length; i++) {
      var o = AM.outlines[i];
      var h = hueFor(pal, i, AM.t * 0.3);
      var ph = ((AM.t + i * 1.7) % CYCLE) / CYCLE;
      if (ph < 0.32) {
        // Le trait avance le long du contour, avec une étincelle en tête.
        var len = (ph / 0.32) * o.total;
        c.strokeStyle = col(h, 65);
        c.lineWidth = 0.35 * u;
        c.shadowColor = col(h, 60);
        glow(c, 1.5 * u);
        c.beginPath();
        var steps = Math.max(2, Math.ceil(len / (0.8 * u)));
        for (var k = 0; k <= steps; k++) {
          var q = along(o, (k / steps) * len);
          if (k) c.lineTo(q[0], q[1]);
          else c.moveTo(q[0], q[1]);
        }
        c.stroke();
        var tip = along(o, len);
        if (Math.random() < 0.6 * Q.parts) particle(tip[0], tip[1], (Math.random() - 0.5) * 12 * u, (Math.random() - 0.5) * 12 * u, 0.4, h, 80, 0.25 * u, 20 * u);
      } else if (ph < 0.75) {
        var fill = Math.min(1, (ph - 0.32) / 0.15);
        var shimmer = ph > 0.47 ? 0.15 * Math.sin(AM.t * 6 + i) : 0;
        if (o.closed) {
          var g = c.createLinearGradient(o.cx, o.cy - 20 * u, o.cx, o.cy + 20 * u);
          g.addColorStop(0, col(h, 60, (0.55 + shimmer) * fill));
          g.addColorStop(1, col((h + 40) % 360, 35, (0.35 + shimmer) * fill));
          c.fillStyle = g;
          path(c, o.pts, true);
          c.fill();
        }
        c.strokeStyle = col(h, 70);
        c.lineWidth = 0.35 * u;
        c.shadowColor = col(h, 60);
        glow(c, 1.5 * u);
        path(c, o.pts, o.closed);
        c.stroke();
        c.shadowBlur = 0;
      } else if (ph < 0.8 && !o.dusted) {
        // Tout part en poussière de lumière.
        o.dusted = true;
        for (var d = 0, dn = many(90); d < dn; d++) {
          var p = along(o, Math.random() * o.total);
          particle(p[0], p[1], (Math.random() - 0.5) * 6 * u, -Math.random() * 6 * u, 1.2 + Math.random() * 1.2, h, 70, 0.3 * u, 4 * u);
        }
      }
      if (ph < 0.75) o.dusted = false;
    }
    c.restore();
    drawParts(c, false);
    void dt;
  }

  function fire(c, W, H, state, dt) {
    var u = Math.min(W, H) / 100;
    var sel = state.sel && state.sel.shape;
    var o = AM.outlines.filter(function (x) { return x.id === sel; })[0] || AM.outlines[0];
    // Les autres formes : à peine visibles, dans la lueur du feu.
    c.save();
    c.strokeStyle = 'rgba(255,140,60,0.12)';
    c.lineWidth = 0.25 * u;
    AM.outlines.forEach(function (x) {
      if (x === o) return;
      path(c, x.pts, x.closed);
      c.stroke();
    });
    c.restore();
    if (!o) return;
    var flick = 0.8 + 0.2 * Math.sin(AM.t * 13) * Math.sin(AM.t * 7.3);
    // Lueur chaude autour du feu.
    var R = Math.max(18 * u, Math.min(W, H) * 0.35);
    var top = o.tops.length ? o.tops[0] : o.pts;
    var mid = top[Math.floor(top.length / 2)] || [o.cx, o.cy];
    var g = c.createRadialGradient(mid[0], mid[1], 0, mid[0], mid[1], R);
    g.addColorStop(0, 'rgba(255,140,40,' + (0.28 * flick).toFixed(3) + ')');
    g.addColorStop(1, 'rgba(255,80,20,0)');
    c.fillStyle = g;
    c.fillRect(mid[0] - R, mid[1] - R, 2 * R, 2 * R);
    // Les bûches : le dessus de la forme rougeoie.
    c.save();
    c.lineCap = 'round';
    c.strokeStyle = 'rgba(255,90,30,' + (0.7 * flick).toFixed(3) + ')';
    c.shadowColor = '#ff5a1f';
    glow(c, 2 * u);
    c.lineWidth = 0.6 * u;
    o.tops.forEach(function (chain) {
      path(c, chain, false);
      c.stroke();
    });
    c.restore();
    // Les flammes : des particules qui montent du dessus de la forme.
    var rate = 420 * dt * Q.parts;
    o.tops.forEach(function (chain) {
      var L = lengthOf(chain, false);
      var tmp = { pts: chain, segs: L.segs, total: L.total };
      for (var k = 0; k < rate * Math.max(0.3, L.total / (30 * u)); k++) {
        // Plus de flammes (et plus hautes) au milieu du foyer qu'aux bords.
        var f = Math.random();
        var q = along(tmp, f * L.total);
        var center = 1 - Math.abs(f - 0.5) * 1.6;
        particle(q[0] + (Math.random() - 0.5) * 0.6 * u, q[1], (Math.random() - 0.5) * 1.5 * u, -(9 + Math.random() * 14 * center) * u,
          0.45 + Math.random() * 0.6 * center, 0, 0, (0.45 + Math.random() * 0.7) * u, -6 * u);
      }
      // Escarbilles.
      if (Math.random() < dt * 6) {
        var e = along(tmp, Math.random() * L.total);
        AM.parts.push({ x: e[0], y: e[1], vx: (Math.random() - 0.5) * 8 * u, vy: -(15 + Math.random() * 15) * u, life: 1.6, max: 1.6, h: 40, l: 70, r: 0.18 * u, g: 6 * u, ember: true });
      }
    });
    // Les flammes ondulent en montant.
    AM.parts.forEach(function (p) {
      if (!p.ember) p.vx += Math.sin(AM.t * 9 + p.y * 0.05) * 6 * u * dt;
    });
    drawParts(c, true);
    // Crépitement.
    AM.crackT -= dt;
    if (Sound && AM.crackT <= 0) {
      AM.crackT = 0.05 + Math.random() * 0.4;
      Sound.noise(0.03 + Math.random() * 0.05, 0.05 + Math.random() * 0.12, 1500 + Math.random() * 3000);
    }
  }

  function aurora(c, W, H, pal) {
    var u = Math.min(W, H) / 100;
    c.save();
    // Sur les faces du coin s'il y en a, sinon sur tout l'écran.
    if (AM.faces.length) {
      c.beginPath();
      AM.faces.forEach(function (f) {
        f.forEach(function (p, i) {
          if (i) c.lineTo(p[0], p[1]);
          else c.moveTo(p[0], p[1]);
        });
        c.closePath();
      });
      c.clip();
    }
    var sky = c.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#020414');
    sky.addColorStop(1, '#06122a');
    c.fillStyle = sky;
    c.fillRect(0, 0, W, H);
    var nStars = Math.round(AM.stars.length * Q.stars);
    for (var i = 0; i < nStars; i++) {
      var s = AM.stars[i];
      var tw = 0.5 + 0.5 * Math.sin(AM.t * 2 + s.ph);
      c.fillStyle = 'rgba(255,255,255,' + (0.3 + 0.7 * tw).toFixed(3) + ')';
      c.fillRect(s.x, s.y, s.r, s.r);
    }
    // Rideaux de lumière : des bandes verticales qui ondulent. En qualité réduite, des bandes plus
    // larges (moins de dégradés à créer), et en basse deux rideaux un peu plus lumineux au lieu de trois.
    c.globalCompositeOperation = 'lighter';
    var hues = pal === 'chaud' ? [330, 20] : pal === 'fete' ? [300, 190] : pal === 'froid' ? [190, 230] : [130, 280];
    var boost = 3 / Q.layers;
    for (var layer = 0; layer < Q.layers; layer++) {
      var base = H * (0.25 + layer * 0.1);
      var hue = hues[layer % 2];
      var step = Math.max(3, W / 160) * Q.step;
      for (var x = 0; x < W; x += step) {
        var w1 = Math.sin(x * 0.004 + AM.t * 0.35 + layer * 1.7);
        var w2 = Math.sin(x * 0.011 - AM.t * 0.6 + layer);
        var y = base + (w1 * 0.08 + w2 * 0.03) * H;
        var hgt = H * (0.18 + 0.12 * (0.5 + 0.5 * Math.sin(x * 0.007 + AM.t * 0.8 + layer * 2)));
        var a = boost * (0.14 + 0.16 * (0.5 + 0.5 * Math.sin(x * 0.02 + AM.t * 1.3 + layer)) * (0.6 + 0.4 * Math.sin(x * 0.003 - AM.t * 0.2)));
        var g = c.createLinearGradient(0, y - hgt, 0, y + hgt * 0.2);
        g.addColorStop(0, col(hue + 40, 60, 0));
        g.addColorStop(0.7, col(hue, 60, a));
        g.addColorStop(1, col(hue, 70, 0));
        c.fillStyle = g;
        c.fillRect(x, y - hgt, step + 1, hgt * 1.2);
      }
    }
    c.globalCompositeOperation = 'source-over';
    // Une étoile filante de temps en temps.
    var sh = (AM.t % 9) / 9;
    if (sh < 0.08) {
      var k = sh / 0.08;
      var sx = W * (0.2 + 0.6 * ((Math.floor(AM.t / 9) * 0.37) % 1));
      var sy = H * 0.15;
      c.strokeStyle = 'rgba(255,255,255,' + (1 - k).toFixed(3) + ')';
      c.lineWidth = 0.25 * u;
      c.beginPath();
      c.moveTo(sx + k * 30 * u, sy + k * 12 * u);
      c.lineTo(sx + k * 30 * u - 8 * u, sy + k * 12 * u - 3 * u);
      c.stroke();
    }
    // Les meubles restent en ombre, avec un liseré de lune.
    c.fillStyle = '#000';
    c.strokeStyle = 'rgba(170,200,255,0.25)';
    c.lineWidth = 0.2 * u;
    AM.outlines.forEach(function (o) {
      path(c, o.pts, o.closed);
      if (o.closed) c.fill();
      c.stroke();
    });
    c.restore();
  }

  // Le son : du micro (téléphone ou ordinateur), sinon un rythme de démonstration à 116 battements par minute.
  function levels(dt) {
    var a = AM.audio;
    var live = AM.t - a.at < 1.5;
    var v;
    var beat = false;
    if (live) {
      v = a.v;
      if (a.beatAt > a.used) {
        beat = true;
        a.used = a.beatAt;
      }
    } else {
      var bpm = 116;
      var ph = (AM.t * bpm) / 60;
      var k = ph % 1;
      var bar = Math.floor(ph) % 4;
      v = [Math.pow(1 - k, 3), 0.4 + 0.3 * Math.sin(AM.t * 2.1), bar === 3 ? 0.8 * (1 - k) : 0.3 * Math.pow(1 - ((ph * 2) % 1), 2), 0.6];
      if (Math.floor(ph) !== a.demoBeat) {
        a.demoBeat = Math.floor(ph);
        beat = true;
      }
    }
    for (var i = 0; i < 4; i++) AM.smooth[i] += (v[i] - AM.smooth[i]) * Math.min(1, dt * 14);
    return { v: AM.smooth, beat: beat, live: live };
  }

  function music(c, W, H, pal, dt) {
    var u = Math.min(W, H) / 100;
    var L = levels(dt);
    var bass = L.v[0];
    var mid = L.v[1];
    var high = L.v[2];
    if (L.beat) AM.kick = 1;
    AM.kick = Math.max(0, AM.kick - dt * 3.5);
    c.save();
    c.lineJoin = 'round';
    for (var i = 0; i < AM.outlines.length; i++) {
      var o = AM.outlines[i];
      var h = hueFor(pal, i, AM.t) + mid * 60;
      // Onde du battement : le contour grandit et s'efface.
      if (AM.kick > 0) {
        var s = 1 + (1 - AM.kick) * 0.25;
        c.strokeStyle = col(h, 70, AM.kick * 0.6);
        c.lineWidth = 0.3 * u;
        c.beginPath();
        o.pts.forEach(function (p, k) {
          var x = o.cx + (p[0] - o.cx) * s;
          var y = o.cy + (p[1] - o.cy) * s;
          if (k) c.lineTo(x, y);
          else c.moveTo(x, y);
        });
        if (o.closed) c.closePath();
        c.stroke();
      }
      if (o.closed) {
        c.fillStyle = col(h, 50, 0.08 + bass * 0.3);
        path(c, o.pts, true);
        c.fill();
      }
      c.shadowColor = col(h, 60);
      glow(c, (1 + bass * 4) * u);
      c.strokeStyle = col(h, 55 + high * 30);
      c.lineWidth = (0.25 + bass * 1.1) * u;
      path(c, o.pts, o.closed);
      c.stroke();
      c.shadowBlur = 0;
      // Des étincelles sur les aigus.
      if (high > 0.55 && Math.random() < high * 0.5 * Q.parts) {
        var q = along(o, Math.random() * o.total);
        particle(q[0], q[1], (Math.random() - 0.5) * 14 * u, (Math.random() - 0.5) * 14 * u, 0.5, h, 80, 0.3 * u, 0);
      }
      if (L.beat) {
        for (var k = 0, kn = many(10); k < kn; k++) {
          var p = along(o, Math.random() * o.total);
          particle(p[0], p[1], (Math.random() - 0.5) * 20 * u, (Math.random() - 0.5) * 20 * u, 0.6, h, 75, 0.35 * u, 0);
        }
      }
    }
    c.restore();
    drawParts(c, false);
    // Égaliseur discret en bas.
    var bw = W / 48;
    for (var b = 0; b < 48; b++) {
      var lv = [bass, mid, high][Math.floor((b / 48) * 3)] * (0.6 + 0.4 * Math.sin(b * 1.7 + AM.t * 3));
      c.fillStyle = col(hueFor(pal, b, AM.t), 55, 0.35);
      c.fillRect(b * bw + 1, H - lv * H * 0.08, bw - 2, lv * H * 0.08);
    }
    if (!L.live) {
      c.fillStyle = 'rgba(255,255,255,0.35)';
      c.font = Math.round(H * 0.022) + 'px "Space Grotesk", system-ui, sans-serif';
      c.textAlign = 'center';
      c.fillText('Rythme de démonstration · active le micro sur le téléphone (ou touche M)', W / 2, H - H * 0.1);
    }
  }

  // ---------- interface ----------

  var AMBI = {
    frame: function (c, W, H, dt, state, dpr) {
      void dpr;
      readQuality();
      ensure(state, W, H);
      AM.t += dt;
      var a = MODES.cleanAmbiance(state.ambiance);
      if (a.effect !== AM.lastEffect) {
        AM.lastEffect = a.effect;
        AM.parts = [];
        if (Sound) Sound.loop('feu', 0);
      }
      stepParts(dt);
      if (!AM.outlines.length && a.effect !== 'aurore') {
        c.fillStyle = 'rgba(255,255,255,0.6)';
        c.font = Math.round(H * 0.03) + 'px "Space Grotesk", system-ui, sans-serif';
        c.textAlign = 'center';
        c.fillText('Pose des formes en mode Calage : l\'ambiance suit leurs contours.', W / 2, H / 2);
        return;
      }
      if (a.effect === 'neon') neon(c, W, H, a.palette, dt);
      else if (a.effect === 'construction') construction(c, W, H, a.palette, dt);
      else if (a.effect === 'feu') {
        fire(c, W, H, state, dt);
        if (Sound) Sound.loop('feu', 0.06, 700, 'lowpass');
      } else if (a.effect === 'aurore') aurora(c, W, H, a.palette);
      else if (a.effect === 'musique') music(c, W, H, a.palette, dt);
    },
    enter: function () {
      if (Sound) {
        Sound.unlock();
        Sound.loopsOn(true);
      }
      AM.parts = [];
      AM.lastEffect = '';
    },
    leave: function () {
      if (Sound) {
        Sound.loop('feu', 0);
        Sound.loopsOn(false);
      }
      if (AM.audio.local && root.MIC) {
        root.MIC.stop();
        AM.audio.local = false;
      }
    },
    // Niveaux du son venus d'un téléphone (ou du micro de l'ordinateur).
    audio: function (v, beat) {
      if (!v || !v.length) return;
      AM.audio.v = [0, 1, 2, 3].map(function (i) { return Math.max(0, Math.min(1, +v[i] || 0)); });
      AM.audio.at = AM.t;
      if (beat) AM.audio.beatAt = AM.t;
    },
    // Touche M sur le projecteur : le micro de l'ordinateur (localhost est une page sûre).
    toggleLocalMic: function () {
      if (!root.MIC) return;
      if (AM.audio.local) {
        root.MIC.stop();
        AM.audio.local = false;
        return;
      }
      AM.audio.local = true;
      root.MIC.start(function (lv, beat) { AMBI.audio(lv, beat); }, function () { AM.audio.local = false; });
    },
    debug: function () { return AM; }
  };
  AM.audio.used = -100;

  root.AMBI = AMBI;
})(this);
