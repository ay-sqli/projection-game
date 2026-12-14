// Habillage des petits jeux : textures, matières des meubles, décors de fond et HUD façon borne.
//
// - ART.terrain(c, A, style) : les formes du monde, peintes avec une matière (roche, bois, briques…),
//   une ombre portée, un relief et un bord (herbe, neige, glace, mousse, dorure…). Mis en cache :
//   on ne repeint que si les formes, la taille ou le style changent.
// - ART.hazards(c, A) : l'eau et la lave, animées, à chaque image.
// - ART.backdrop(c, A, nom, opts) : un décor de fond peint une fois (rideau de théâtre, ciel,
//   papier peint, bitume, océan…), puis ses parties animées.
// - ART.vignette(c, A), ART.badge(c, …), ART.sprite(nom), ART.drawSprite(c, …).
// Les images sont dans art/ (textures) et art/sprites/ (découpées des planches, voir
// scripts/textures.py). Elles se chargent à la première utilisation. Écrit en ES5.
(function (root) {
  'use strict';

  var BASE = 'art/';
  var FILES = {
    roche: 'roche.jpg', mousse: 'roche-mousse.jpg', brune: 'roche-brune.jpg', ardoise: 'roche-ardoise.jpg',
    corail: 'roche-corail.jpg', pave: 'pave.jpg', bois: 'bois.jpg', boisSombre: 'bois-sombre.jpg',
    boisClair: 'bois-clair.jpg', metal: 'metal.jpg', beton: 'beton.jpg', bitume: 'bitume.jpg', sable: 'sable.jpg',
    papierNuit: 'papier-nuit.jpg', papierPrune: 'papier-prune.jpg', caustiques: 'caustiques.png', grain: 'grain.png',
    briqueRose: 'brique-rose.png', briqueSombre: 'brique-sombre.png', dalle: 'dalle.png'
  };
  var INK = '#020203';

  var imgs = {};
  var loaded = 0; // grandit à chaque image chargée : les caches se repeignent alors.

  function image(name) {
    var im = imgs[name];
    if (!im) {
      if (typeof Image === 'undefined') return null;
      im = new Image();
      im.onload = function () { im.ok = true; loaded++; };
      im.onerror = function () { im.bad = true; };
      im.src = BASE + (FILES[name] || 'sprites/' + name + '.png');
      imgs[name] = im;
    }
    return im.ok ? im : null;
  }

  // Petit générateur pseudo-aléatoire, pour que les détails ne bougent pas d'une image à l'autre.
  function rng(seed) {
    var s = (seed >>> 0) || 1;
    return function () {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      return ((s >>> 0) % 100000) / 100000;
    };
  }

  function hash(str) {
    var h = 2166136261;
    str = String(str);
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul ? Math.imul(h, 16777619) : (h * 16777619) | 0;
    }
    return h >>> 0;
  }

  function canvas(w, h) {
    var cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(w));
    cv.height = Math.max(1, Math.round(h));
    return cv;
  }

  // ---------- motifs ----------

  // Un motif où une tuile mesure size pixels (unités du jeu). La tuile est faite à la résolution
  // de l'écran (dpr) puis ramenée, pour rester nette.
  var tiles = {};
  function pattern(c, name, size, dpr, pixel) {
    var im = image(name);
    if (!im) return null;
    dpr = dpr || 1;
    var px = Math.max(4, Math.round(size * dpr));
    var key = name + '|' + px + '|' + (pixel ? 1 : 0);
    var tile = tiles[key];
    if (!tile) {
      tile = canvas(px, px);
      var t = tile.getContext('2d');
      t.imageSmoothingEnabled = !pixel;
      t.drawImage(im, 0, 0, px, px);
      tiles[key] = tile;
    }
    var p = c.createPattern(tile, 'repeat');
    if (p && p.setTransform && root.DOMMatrix) p.setTransform(new root.DOMMatrix([1 / dpr, 0, 0, 1 / dpr, 0, 0]));
    return p;
  }

  // ---------- géométrie ----------

  function path(c, pts, closed) {
    c.beginPath();
    for (var i = 0; i < pts.length; i++) {
      if (i) c.lineTo(pts[i][0], pts[i][1]);
      else c.moveTo(pts[i][0], pts[i][1]);
    }
    if (closed) c.closePath();
  }

  // Avance le long d'une ligne par pas réguliers ; fn(x, y, nx, ny, d) reçoit la normale qui pointe
  // vers l'intérieur de la forme (vers le bas sur un dessus plat).
  function walk(chain, step, fn) {
    var carry = 0;
    var dist = 0;
    for (var i = 0; i < chain.length - 1; i++) {
      var a = chain[i];
      var b = chain[i + 1];
      var dx = b[0] - a[0];
      var dy = b[1] - a[1];
      var len = Math.sqrt(dx * dx + dy * dy);
      if (!len) continue;
      var d = carry;
      while (d <= len) {
        fn(a[0] + (dx * d) / len, a[1] + (dy * d) / len, -dy / len, dx / len, dist + d);
        d += step;
      }
      carry = d - len;
      dist += len;
    }
  }

  function offset(chain, dist) {
    var n = chain.length;
    var normals = [];
    var i;
    for (i = 0; i < n - 1; i++) {
      var dx = chain[i + 1][0] - chain[i][0];
      var dy = chain[i + 1][1] - chain[i][1];
      var len = Math.sqrt(dx * dx + dy * dy) || 1;
      normals.push([-dy / len, dx / len]);
    }
    if (!normals.length) return chain.slice();
    var out = [];
    for (i = 0; i < n; i++) {
      var a = normals[Math.max(0, i - 1)];
      var b = normals[Math.min(normals.length - 1, i)];
      var nx = a[0] + b[0];
      var ny = a[1] + b[1];
      var l = Math.sqrt(nx * nx + ny * ny) || 1;
      out.push([chain[i][0] + (nx / l) * dist, chain[i][1] + (ny / l) * dist]);
    }
    return out;
  }

  // ---------- matières ----------

  // tex : la texture ; size : la taille d'une tuile, en unités u ; ink : le contour ; cap : le bord
  // du dessus ; pixel : texture en pixels (pas de lissage).
  var MATS = {
    roche: { tex: 'roche', size: 3.4, ink: '#140f0c' },
    mousse: { tex: 'mousse', size: 3.4, ink: '#11110d', cap: 'mousse' },
    herbe: { tex: 'brune', size: 3.2, ink: '#241105', cap: 'herbe' },
    brune: { tex: 'brune', size: 3.2, ink: '#241105' },
    neige: { tex: 'ardoise', size: 3.2, ink: '#0d1013', cap: 'neige' },
    glace: { tex: 'ardoise', size: 3.2, ink: '#0d1013', cap: 'glace' },
    corail: { tex: 'corail', size: 2.8, ink: '#1a0d26', cap: 'algues' },
    sableFond: { tex: 'sable', size: 3.0, ink: '#5a4020', cap: 'algues' },
    pave: { tex: 'pave', size: 3.4, ink: '#141218', cap: 'pierre' },
    bois: { tex: 'bois', size: 3.4, ink: '#2a1407', cap: 'boisBord' },
    boisSombre: { tex: 'boisSombre', size: 3.4, ink: '#120703', cap: 'vernis' },
    boisClair: { tex: 'boisClair', size: 3.2, ink: '#3a220c', cap: 'boisBord' },
    comptoir: { tex: 'bois', size: 3.0, ink: '#2a1407', cap: 'or' },
    metal: { tex: 'metal', size: 2.6, ink: '#0e1014', cap: 'acier' },
    chantier: { tex: 'metal', size: 2.6, ink: '#0e1014', cap: 'chantier' },
    beton: { tex: 'beton', size: 4.2, ink: '#17171c', cap: 'beton' },
    brique: { tex: 'briqueRose', size: 2.4, ink: '#3a221c', cap: 'dalle', pixel: true },
    briqueSombre: { tex: 'briqueSombre', size: 2.4, ink: '#121210', cap: 'dalle', pixel: true },
    dalle: { tex: 'dalle', size: 1.5, ink: '#3a2a24', pixel: true },
    podium: { tex: 'metal', size: 2.2, ink: '#05040c', cap: 'podium', tint: 'rgba(70,30,160,0.55)' },
    verre: { tex: 'metal', size: 2.2, ink: '#05040c', tint: 'rgba(8,14,48,0.8)' },
    ilot: { tex: 'beton', size: 3.0, ink: '#17171c', cap: 'bordure' },
    nuage: { fill: '#f4f8ff', ink: '#7d93b8', cap: 'nuage' },
    trampo: { fill: '#3b3346', ink: '#1d1824', cap: 'trampo' },
    tapis: { tex: 'metal', size: 2.0, ink: '#0e1014', cap: 'tapis' }
  };

  // Matière d'une forme : celle du style, sauf pour les matières qui changent le jeu (glace,
  // trampoline, tapis) qu'on garde reconnaissables ; null pour l'eau et la lave (animées à part).
  function matFor(style, pc) {
    var W = root.WORLD;
    if (W && W.HAZARD && W.HAZARD[pc.mat]) return null;
    if (style.skipFloor && pc.id === '__sol') return null;
    if (!style.keepLook) {
      if (pc.mat === 'glace') return 'glace';
      if (pc.mat === 'trampo') return 'trampo';
      if (pc.mat === 'tapis_d' || pc.mat === 'tapis_g') return 'tapis';
    }
    var m = typeof style.mat === 'function' ? style.mat(pc) : style.mat;
    if (m === 'auto') m = fromWorld(pc);
    return m;
  }

  // Les matières du jeu de plateforme, traduites.
  function fromWorld(pc) {
    switch (pc.mat) {
      case 'herbe': return 'herbe';
      case 'terre': return 'brune';
      case 'pierre': return 'roche';
      case 'bois': return 'bois';
      case 'nuage': return 'nuage';
      case 'glace': return 'glace';
      case 'trampo': return 'trampo';
      case 'fragile': return 'boisClair';
      default: return 'roche';
    }
  }

  function paintPiece(c, pc, name, u, dpr, style) {
    var m = MATS[name] || MATS.roche;
    var poly = pc.poly;
    if (!poly || poly.length < 3) return;
    var b = pc.bbox;
    // Ombre portée, franche, comme les cartes de la charte.
    if (style.shadow !== false) {
      c.save();
      c.translate(0.1 * u, 0.14 * u);
      path(c, poly, true);
      c.fillStyle = style.shadowColor || 'rgba(0,0,0,0.38)';
      c.fill();
      c.restore();
    }
    // Remplissage : texture, ou couleur.
    path(c, poly, true);
    var pat = m.tex ? pattern(c, m.tex, m.size * u, dpr, m.pixel) : null;
    c.fillStyle = pat || m.fill || '#6b6258';
    c.fill();
    c.save();
    path(c, poly, true);
    c.clip();
    if (m.tint) {
      c.fillStyle = m.tint;
      c.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
    }
    if (name === 'nuage') {
      var cg = c.createLinearGradient(0, b.y0, 0, b.y1);
      cg.addColorStop(0, 'rgba(255,255,255,0)');
      cg.addColorStop(1, 'rgba(120,150,200,0.45)');
      c.fillStyle = cg;
      c.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
    } else {
      // Relief : plus clair en haut, plus sombre en bas.
      var g = c.createLinearGradient(0, b.y0, 0, Math.max(b.y0 + u, b.y1));
      g.addColorStop(0, 'rgba(255,240,220,0.10)');
      g.addColorStop(0.5, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(0,0,10,0.34)');
      c.fillStyle = g;
      c.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
    }
    // Bord intérieur sombre : la forme prend de l'épaisseur.
    c.lineJoin = 'round';
    c.strokeStyle = 'rgba(0,0,0,0.32)';
    c.lineWidth = 0.32 * u;
    path(c, poly, true);
    c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.10)';
    c.lineWidth = 0.08 * u;
    c.save();
    c.translate(0.03 * u, 0.04 * u);
    path(c, poly, true);
    c.stroke();
    c.restore();
    c.restore();
    // Contour d'encre.
    c.lineJoin = 'round';
    c.strokeStyle = style.ink || m.ink || INK;
    c.lineWidth = Math.max(1.5, 0.055 * u);
    path(c, poly, true);
    c.stroke();
    var cap = style.cap === undefined ? m.cap : style.cap;
    if (cap) paintCap(c, pc, cap, u);
  }

  // ---------- les bords du dessus ----------

  function band(c, chain, width, color, off) {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    path(c, off ? offset(chain, off) : chain, false);
    c.stroke();
  }

  function paintCap(c, pc, cap, u) {
    var r = rng(hash(pc.id + cap));
    if (cap === 'bordure') {
      // Bordure de circuit rouge et blanche, sur tout le tour.
      paintKerb(c, pc.poly, u);
      return;
    }
    if (cap === 'podium') {
      // Un liseré lumineux en bas et en haut, comme un plateau télé.
      c.save();
      path(c, pc.poly, true);
      c.clip();
      c.strokeStyle = 'rgba(255,90,220,0.9)';
      c.lineWidth = 0.12 * u;
      path(c, pc.poly, true);
      c.stroke();
      c.restore();
    }
    for (var k = 0; k < pc.tops.length; k++) {
      var ch = pc.tops[k];
      if (ch.length < 2) continue;
      switch (cap) {
        case 'herbe': paintGrass(c, ch, u, r); break;
        case 'mousse': paintMoss(c, ch, u, r); break;
        case 'neige': paintSnow(c, ch, u, r); break;
        case 'glace': paintIce(c, ch, u, r); break;
        case 'algues': paintWeed(c, ch, u, r); break;
        case 'boisBord':
          band(c, ch, 0.16 * u, '#2a1407', 0.06 * u);
          band(c, ch, 0.09 * u, '#e0a868', 0.05 * u);
          break;
        case 'vernis':
          band(c, ch, 0.16 * u, '#120703', 0.06 * u);
          band(c, ch, 0.08 * u, '#a8683a', 0.05 * u);
          band(c, ch, 0.025 * u, '#ffd9a8', 0.02 * u);
          break;
        case 'or':
          band(c, ch, 0.24 * u, '#5a3a08', 0.1 * u);
          band(c, ch, 0.16 * u, '#e8b33a', 0.1 * u);
          band(c, ch, 0.05 * u, '#fff1b0', 0.06 * u);
          walk(ch, 0.5 * u, function (x, y, nx, ny) {
            c.fillStyle = '#5a3a08';
            c.beginPath();
            c.arc(x + nx * 0.1 * u, y + ny * 0.1 * u, 0.045 * u, 0, Math.PI * 2);
            c.fill();
          });
          break;
        case 'acier':
          band(c, ch, 0.2 * u, '#0e1014', 0.08 * u);
          band(c, ch, 0.12 * u, '#c8d0dc', 0.08 * u);
          band(c, ch, 0.03 * u, '#ffffff', 0.04 * u);
          break;
        case 'chantier': paintHazardStripe(c, ch, u); break;
        case 'tapis': paintBeltCap(c, ch, u); break;
        case 'pierre':
          band(c, ch, 0.2 * u, '#141218', 0.08 * u);
          band(c, ch, 0.13 * u, '#a7a3ae', 0.08 * u);
          band(c, ch, 0.03 * u, '#e4e0ea', 0.03 * u);
          break;
        case 'dalle':
          // Le chaperon de pierre bleu-gris des ruines.
          band(c, ch, 0.3 * u, '#2a2a30', 0.1 * u);
          band(c, ch, 0.22 * u, '#8a9aa8', 0.1 * u);
          band(c, ch, 0.06 * u, '#c8d6e0', 0.03 * u);
          break;
        case 'beton':
          band(c, ch, 0.14 * u, '#17171c', 0.05 * u);
          band(c, ch, 0.08 * u, '#b8b8c0', 0.05 * u);
          break;
        case 'nuage': paintCloudTop(c, ch, u, r); break;
        case 'trampo': paintTrampo(c, ch, u); break;
        case 'podium':
          band(c, ch, 0.18 * u, '#05040c', 0.07 * u);
          band(c, ch, 0.1 * u, '#ffd426', 0.07 * u);
          break;
      }
    }
  }

  // Herbe dessinée : une bande verte épaisse, des brins vers le haut, des gouttes sous la bande.
  function paintGrass(c, ch, u, r) {
    band(c, ch, 0.3 * u, '#1d4a12', 0.1 * u);
    band(c, ch, 0.24 * u, '#3f9b2f', 0.1 * u);
    // Gouttes d'herbe qui pendent.
    c.fillStyle = '#3f9b2f';
    walk(ch, 0.28 * u, function (x, y, nx, ny) {
      if (r() < 0.45) return;
      var len = (0.12 + r() * 0.14) * u;
      var w = (0.06 + r() * 0.05) * u;
      var cx = x + nx * (0.18 * u + len * 0.4);
      var cy = y + ny * (0.18 * u + len * 0.4);
      c.beginPath();
      if (c.ellipse) c.ellipse(cx, cy, w, len * 0.6, Math.atan2(ny, nx) - Math.PI / 2, 0, Math.PI * 2);
      else c.arc(cx, cy, w, 0, Math.PI * 2);
      c.fill();
    });
    band(c, ch, 0.13 * u, '#6cc644', 0.06 * u);
    band(c, ch, 0.04 * u, '#b4ef7a', 0.0);
    // Brins.
    walk(ch, 0.1 * u, function (x, y, nx, ny) {
      var h = (0.07 + r() * 0.17) * u;
      var lean = (r() - 0.5) * 0.08 * u;
      c.fillStyle = r() < 0.5 ? '#6cc644' : '#4caf38';
      c.beginPath();
      c.moveTo(x - 0.04 * u, y + 0.02 * u);
      c.lineTo(x + 0.04 * u, y + 0.02 * u);
      c.lineTo(x - nx * h + lean, y - ny * h);
      c.closePath();
      c.fill();
    });
    // Quelques fleurs.
    walk(ch, 0.9 * u, function (x, y, nx, ny) {
      if (r() < 0.55) return;
      var col = ['#ffffff', '#ffd426', '#ff7ad9', '#7fd7ff'][Math.floor(r() * 4)];
      var fx = x - nx * 0.18 * u + (r() - 0.5) * 0.3 * u;
      var fy = y - ny * 0.18 * u;
      c.fillStyle = col;
      for (var k = 0; k < 5; k++) {
        var a = (k / 5) * Math.PI * 2;
        c.beginPath();
        c.arc(fx + Math.cos(a) * 0.045 * u, fy + Math.sin(a) * 0.045 * u, 0.035 * u, 0, Math.PI * 2);
        c.fill();
      }
      c.fillStyle = '#ff9124';
      c.beginPath();
      c.arc(fx, fy, 0.03 * u, 0, Math.PI * 2);
      c.fill();
    });
  }

  function paintMoss(c, ch, u, r) {
    band(c, ch, 0.16 * u, '#2f5a1c', 0.05 * u);
    band(c, ch, 0.1 * u, '#6aa33a', 0.04 * u);
    c.fillStyle = '#5a9432';
    walk(ch, 0.22 * u, function (x, y, nx, ny) {
      if (r() < 0.35) return;
      var len = (0.1 + r() * 0.3) * u;
      c.beginPath();
      c.moveTo(x - 0.05 * u, y + ny * 0.05 * u);
      c.quadraticCurveTo(x + nx * len * 0.5 - 0.06 * u, y + ny * len * 0.6, x + nx * len, y + ny * len);
      c.quadraticCurveTo(x + nx * len * 0.5 + 0.06 * u, y + ny * len * 0.6, x + 0.05 * u, y + ny * 0.05 * u);
      c.fill();
    });
    c.fillStyle = '#9ad35a';
    walk(ch, 0.17 * u, function (x, y, nx, ny) {
      c.beginPath();
      c.arc(x + (r() - 0.5) * 0.08 * u, y - ny * 0.02 * u, (0.03 + r() * 0.04) * u, 0, Math.PI * 2);
      c.fill();
    });
  }

  function paintSnow(c, ch, u, r) {
    band(c, ch, 0.3 * u, '#7aa6c8', 0.09 * u);
    band(c, ch, 0.24 * u, '#f4fbff', 0.06 * u);
    c.fillStyle = '#f4fbff';
    walk(ch, 0.22 * u, function (x, y, nx, ny) {
      if (r() < 0.5) return;
      var rad = (0.05 + r() * 0.07) * u;
      c.beginPath();
      c.arc(x + nx * (0.18 * u), y + ny * (0.18 * u), rad, 0, Math.PI * 2);
      c.fill();
    });
    band(c, ch, 0.05 * u, '#ffffff', -0.03 * u);
  }

  // Glace : une bande givrée et des glaçons qui pendent, comme la roche gelée des planches.
  function paintIce(c, ch, u, r) {
    band(c, ch, 0.24 * u, '#2f7fae', 0.08 * u);
    band(c, ch, 0.18 * u, '#bfeaff', 0.07 * u);
    walk(ch, 0.2 * u, function (x, y, nx, ny) {
      var len = (0.12 + r() * (r() < 0.25 ? 0.45 : 0.2)) * u;
      var w = (0.04 + r() * 0.03) * u;
      var bx = x + nx * 0.14 * u;
      var by = y + ny * 0.14 * u;
      c.fillStyle = '#2f7fae';
      c.beginPath();
      c.moveTo(bx - w - 0.015 * u, by);
      c.lineTo(bx + w + 0.015 * u, by);
      c.lineTo(bx + nx * (len + 0.03 * u), by + ny * (len + 0.03 * u));
      c.closePath();
      c.fill();
      c.fillStyle = '#d8f6ff';
      c.beginPath();
      c.moveTo(bx - w, by);
      c.lineTo(bx + w, by);
      c.lineTo(bx + nx * len, by + ny * len);
      c.closePath();
      c.fill();
      c.fillStyle = 'rgba(255,255,255,0.9)';
      c.beginPath();
      c.moveTo(bx - w * 0.6, by);
      c.lineTo(bx - w * 0.1, by);
      c.lineTo(bx + nx * len * 0.6 - w * 0.2, by + ny * len * 0.6);
      c.closePath();
      c.fill();
    });
    band(c, ch, 0.06 * u, '#ffffff', 0.02 * u);
  }

  // Corail et algues sur les rochers du fond de l'eau.
  function paintWeed(c, ch, u, r) {
    band(c, ch, 0.2 * u, '#c9a66b', 0.07 * u);
    band(c, ch, 0.06 * u, '#f0d9a0', 0.02 * u);
    walk(ch, 0.35 * u, function (x, y, nx, ny) {
      var t = r();
      if (t < 0.35) {
        // Une algue qui ondule.
        var h = (0.4 + r() * 0.7) * u;
        c.strokeStyle = r() < 0.5 ? '#2fae6a' : '#1f8a52';
        c.lineWidth = 0.07 * u;
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(x, y);
        c.bezierCurveTo(x + 0.2 * u, y - h * 0.33, x - 0.2 * u, y - h * 0.66, x + 0.05 * u, y - h);
        c.stroke();
      } else if (t < 0.55) {
        // Un corail rose en branches.
        c.strokeStyle = '#ff7aa8';
        c.lineWidth = 0.06 * u;
        c.lineCap = 'round';
        var hh = (0.25 + r() * 0.25) * u;
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x, y - hh);
        c.moveTo(x, y - hh * 0.5);
        c.lineTo(x - 0.12 * u, y - hh * 0.85);
        c.moveTo(x, y - hh * 0.4);
        c.lineTo(x + 0.13 * u, y - hh * 0.75);
        c.stroke();
        c.fillStyle = '#ffc2d8';
        c.beginPath();
        c.arc(x, y - hh, 0.04 * u, 0, Math.PI * 2);
        c.arc(x - 0.12 * u, y - hh * 0.85, 0.035 * u, 0, Math.PI * 2);
        c.fill();
      } else if (t < 0.65) {
        // Un coquillage.
        c.fillStyle = '#ffe0c2';
        c.beginPath();
        c.arc(x, y - 0.03 * u, 0.08 * u, Math.PI, 0);
        c.fill();
        c.strokeStyle = '#c98a5a';
        c.lineWidth = 0.015 * u;
        c.stroke();
      }
    });
  }

  function paintCloudTop(c, ch, u, r) {
    c.fillStyle = '#ffffff';
    walk(ch, 0.3 * u, function (x, y, nx, ny) {
      c.beginPath();
      c.arc(x + nx * 0.05 * u, y + ny * 0.05 * u, (0.12 + r() * 0.1) * u, 0, Math.PI * 2);
      c.fill();
    });
  }

  function paintTrampo(c, ch, u) {
    var stripe = 0;
    var prev = null;
    c.lineCap = 'butt';
    c.lineWidth = 0.22 * u;
    walk(ch, 0.3 * u, function (x, y, nx, ny) {
      var q = [x + nx * 0.08 * u, y + ny * 0.08 * u];
      if (prev) {
        c.strokeStyle = stripe++ % 2 ? '#ffffff' : '#ff3f7f';
        c.beginPath();
        c.moveTo(prev[0], prev[1]);
        c.lineTo(q[0], q[1]);
        c.stroke();
      }
      prev = q;
    });
    c.strokeStyle = '#c8ccd6';
    c.lineWidth = Math.max(1, 0.04 * u);
    walk(ch, 0.5 * u, function (x, y) {
      c.beginPath();
      for (var k = 0; k <= 6; k++) {
        var yy = y + 0.22 * u + k * 0.05 * u;
        var xx = x + (k % 2 ? 0.08 : -0.08) * u;
        if (k) c.lineTo(xx, yy);
        else c.moveTo(xx, yy);
      }
      c.stroke();
    });
  }

  function paintHazardStripe(c, ch, u) {
    var stripe = 0;
    var prev = null;
    band(c, ch, 0.26 * u, INK, 0.1 * u);
    c.lineCap = 'butt';
    c.lineWidth = 0.18 * u;
    walk(ch, 0.25 * u, function (x, y, nx, ny) {
      var q = [x + nx * 0.1 * u, y + ny * 0.1 * u];
      if (prev) {
        c.strokeStyle = stripe++ % 2 ? '#1a1a1a' : '#ffd426';
        c.beginPath();
        c.moveTo(prev[0], prev[1]);
        c.lineTo(q[0], q[1]);
        c.stroke();
      }
      prev = q;
    });
  }

  function paintBeltCap(c, ch, u) {
    band(c, ch, 0.26 * u, '#0e1014', 0.1 * u);
    band(c, ch, 0.18 * u, '#2b2f38', 0.1 * u);
    c.fillStyle = '#8a93a3';
    walk(ch, 0.35 * u, function (x, y, nx, ny) {
      c.beginPath();
      c.arc(x + nx * 0.1 * u, y + ny * 0.1 * u, 0.06 * u, 0, Math.PI * 2);
      c.fill();
    });
  }

  // Bordure rouge et blanche tout autour (vibreurs de circuit).
  function paintKerb(c, poly, u) {
    var ring = poly.concat([poly[0]]);
    var stripe = 0;
    var prev = null;
    c.lineCap = 'butt';
    c.lineJoin = 'round';
    c.strokeStyle = INK;
    c.lineWidth = 0.26 * u;
    path(c, poly, true);
    c.stroke();
    c.lineWidth = 0.18 * u;
    walk(ring, 0.28 * u, function (x, y) {
      if (prev) {
        c.strokeStyle = stripe++ % 2 ? '#ffffff' : '#e8323c';
        c.beginPath();
        c.moveTo(prev[0], prev[1]);
        c.lineTo(x, y);
        c.stroke();
      }
      prev = [x, y];
    });
  }

  // ---------- le terrain en cache ----------

  var terrains = {};

  function terrain(c, A, style) {
    var w = A.world;
    if (!w) return;
    var dpr = A.dpr || 1;
    var key = style.key || 'terrain';
    var entry = terrains[key];
    var sig = w.pieces.length + '|' + A.W + '|' + A.H + '|' + dpr + '|' + loaded;
    if (!entry || entry.world !== w || entry.sig !== sig) {
      var cv = entry ? entry.cv : canvas(1, 1);
      cv.width = Math.max(1, Math.round(A.W * dpr));
      cv.height = Math.max(1, Math.round(A.H * dpr));
      var t = cv.getContext('2d');
      t.setTransform(dpr, 0, 0, dpr, 0, 0);
      t.clearRect(0, 0, A.W, A.H);
      for (var i = 0; i < w.pieces.length; i++) {
        var pc = w.pieces[i];
        var m = matFor(style, pc);
        if (m) paintPiece(t, pc, m, w.u, dpr, style);
      }
      entry = terrains[key] = { cv: cv, world: w, sig: sig };
    }
    c.drawImage(entry.cv, 0, 0, A.W, A.H);
  }

  // L'eau et la lave : vivantes, dessinées à chaque image.
  function hazards(c, A) {
    var w = A.world;
    var W = root.WORLD;
    if (!w || !W) return;
    var u = w.u;
    var t = A.t || 0;
    for (var i = 0; i < w.pieces.length; i++) {
      var pc = w.pieces[i];
      if (!W.HAZARD[pc.mat] || !pc.poly) continue;
      var b = pc.bbox;
      var lava = pc.mat === 'lave';
      c.save();
      path(c, pc.poly, true);
      var g = c.createLinearGradient(0, b.y0, 0, b.y1);
      if (lava) {
        g.addColorStop(0, '#ffd23a');
        g.addColorStop(0.25, '#ff7a1f');
        g.addColorStop(1, '#8a1a06');
      } else {
        g.addColorStop(0, 'rgba(90,200,255,0.92)');
        g.addColorStop(1, 'rgba(14,70,150,0.95)');
      }
      c.fillStyle = g;
      c.fill();
      c.clip();
      var pat = pattern(c, 'caustiques', 2.6 * u, A.dpr, false);
      if (pat) {
        c.globalCompositeOperation = lava ? 'multiply' : 'lighter';
        c.globalAlpha = lava ? 0.55 : 0.28;
        c.save();
        c.translate((t * 0.25 * u) % (2.6 * u), (t * 0.12 * u) % (2.6 * u));
        c.fillStyle = pat;
        c.fillRect(b.x0 - 3 * u, b.y0 - 3 * u, b.x1 - b.x0 + 6 * u, b.y1 - b.y0 + 6 * u);
        c.restore();
        c.globalCompositeOperation = 'source-over';
        c.globalAlpha = 1;
      }
      c.restore();
      // La surface, qui ondule.
      for (var k = 0; k < pc.tops.length; k++) {
        var ch = pc.tops[k];
        c.strokeStyle = lava ? '#fff1a0' : 'rgba(235,250,255,0.9)';
        c.lineWidth = 0.07 * u;
        c.lineCap = 'round';
        c.beginPath();
        var first = true;
        walk(ch, 0.15 * u, function (x, y, nx, ny, d) {
          var wv = Math.sin(d / u * 3 + t * (lava ? 1.5 : 3)) * 0.05 * u;
          if (first) c.moveTo(x, y + wv);
          else c.lineTo(x, y + wv);
          first = false;
        });
        c.stroke();
      }
      if (lava) {
        // Des bulles qui crèvent.
        var rr = rng(hash(pc.id));
        for (var q = 0; q < 6; q++) {
          var bx = b.x0 + rr() * (b.x1 - b.x0);
          var ph = (t * 0.7 + rr()) % 1;
          c.fillStyle = 'rgba(255,230,120,' + (0.8 * (1 - ph)).toFixed(2) + ')';
          c.beginPath();
          c.arc(bx, b.y0 + 0.1 * u - ph * 0.3 * u, (0.04 + ph * 0.08) * u, 0, Math.PI * 2);
          c.fill();
        }
      }
    }
  }

  // Ampoules de fête foraine le long des dessus (ou du tour) des formes, qui clignotent.
  function bulbs(c, A, opts) {
    var w = A.world;
    if (!w) return;
    opts = opts || {};
    var u = w.u;
    var t = A.t || 0;
    var cols = opts.colors || ['#fff4c2'];
    var n = 0;
    for (var i = 0; i < w.pieces.length; i++) {
      var pc = w.pieces[i];
      if (pc.id === '__sol' || !pc.poly) continue;
      if (root.WORLD && root.WORLD.HAZARD[pc.mat]) continue;
      var chains = opts.around ? [pc.poly.concat([pc.poly[0]])] : pc.tops;
      for (var k = 0; k < chains.length; k++) {
        walk(chains[k], opts.step || 0.45 * u, function (x, y, nx, ny) {
          n++;
          var on = Math.floor(t * (opts.speed || 4) + n) % 3 !== 0;
          var col = cols[n % cols.length];
          var px = x + nx * (opts.inset || 0.1) * u;
          var py = y + ny * (opts.inset || 0.1) * u;
          if (on) {
            c.fillStyle = col;
            c.globalAlpha = 0.25;
            c.beginPath();
            c.arc(px, py, 0.16 * u, 0, Math.PI * 2);
            c.fill();
            c.globalAlpha = 1;
          }
          c.fillStyle = on ? '#ffffff' : 'rgba(80,60,40,0.9)';
          c.beginPath();
          c.arc(px, py, 0.06 * u, 0, Math.PI * 2);
          c.fill();
          if (on) {
            c.fillStyle = col;
            c.beginPath();
            c.arc(px, py, 0.045 * u, 0, Math.PI * 2);
            c.fill();
          }
        });
      }
    }
  }

  // ---------- décors de fond ----------

  var backs = {};

  // Un décor peint une fois dans un canevas à part, puis recopié à chaque image.
  function backdrop(c, A, name, opts) {
    opts = opts || {};
    var dpr = A.dpr || 1;
    var key = name + '|' + (opts.key || '');
    var sig = A.W + '|' + A.H + '|' + dpr + '|' + loaded;
    var e = backs[key];
    if (!e || e.sig !== sig) {
      var cv = e ? e.cv : canvas(1, 1);
      cv.width = Math.max(1, Math.round(A.W * dpr));
      cv.height = Math.max(1, Math.round(A.H * dpr));
      var t = cv.getContext('2d');
      t.setTransform(dpr, 0, 0, dpr, 0, 0);
      var fn = PAINTERS[name];
      if (fn) fn(t, A.W, A.H, A.u, dpr, opts);
      e = backs[key] = { cv: cv, sig: sig };
    }
    c.drawImage(e.cv, 0, 0, A.W, A.H);
    var live = LIVE[name];
    if (live) live(c, A, opts);
  }

  function vgrad(c, W, H, stops) {
    var g = c.createLinearGradient(0, 0, 0, H);
    for (var i = 0; i < stops.length; i++) g.addColorStop(stops[i][0], stops[i][1]);
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
  }

  function fillPat(c, name, size, dpr, x, y, w, h, pixel) {
    var p = pattern(c, name, size, dpr, pixel);
    if (!p) return false;
    c.fillStyle = p;
    c.fillRect(x, y, w, h);
    return true;
  }

  function grainOn(c, W, H, u, dpr, alpha) {
    c.save();
    c.globalAlpha = alpha;
    fillPat(c, 'grain', 4 * u, dpr, 0, 0, W, H);
    c.restore();
  }

  function stars(c, W, H, n, top, seed) {
    var r = rng(seed || 7);
    for (var i = 0; i < n; i++) {
      var x = r() * W;
      var y = r() * H * top;
      var s = r() < 0.1 ? 2.2 : r() < 0.4 ? 1.5 : 1;
      c.fillStyle = 'rgba(255,255,255,' + (0.35 + r() * 0.6).toFixed(2) + ')';
      c.fillRect(x, y, s, s);
    }
  }

  // Collines en couches, au loin.
  function hills(c, W, H, base, amp, color, seed, ink) {
    var r = rng(seed);
    var f1 = 0.5 + r();
    var f2 = 1.5 + r() * 2;
    var p1 = r() * 6;
    var p2 = r() * 6;
    c.beginPath();
    c.moveTo(0, H);
    for (var x = 0; x <= W + 8; x += 8) {
      var y = base - amp * (0.6 + 0.4 * Math.sin((x / W) * Math.PI * 2 * f1 + p1) + 0.2 * Math.sin((x / W) * Math.PI * 2 * f2 + p2));
      c.lineTo(x, y);
    }
    c.lineTo(W, H);
    c.closePath();
    c.fillStyle = color;
    c.fill();
    if (ink) {
      c.strokeStyle = ink;
      c.lineWidth = 2;
      c.stroke();
    }
  }

  // Lambris en bas d'un mur : planches sombres, moulure, panneaux.
  function wainscot(c, W, H, u, dpr, top) {
    fillPat(c, 'boisSombre', 3.4 * u, dpr, 0, top, W, H - top);
    var g = c.createLinearGradient(0, top, 0, H);
    g.addColorStop(0, 'rgba(0,0,0,0.1)');
    g.addColorStop(1, 'rgba(0,0,0,0.5)');
    c.fillStyle = g;
    c.fillRect(0, top, W, H - top);
    var pw = 2.4 * u;
    for (var x = 0.3 * u; x < W; x += pw) {
      c.strokeStyle = 'rgba(0,0,0,0.45)';
      c.lineWidth = 0.06 * u;
      c.strokeRect(x + 0.03 * u, top + 0.35 * u + 0.03 * u, pw - 0.6 * u, H - top - 0.7 * u);
      c.strokeStyle = 'rgba(255,210,160,0.16)';
      c.strokeRect(x, top + 0.35 * u, pw - 0.6 * u, H - top - 0.7 * u);
    }
    c.fillStyle = '#1a0c05';
    c.fillRect(0, top - 0.06 * u, W, 0.22 * u);
    c.fillStyle = '#a8683a';
    c.fillRect(0, top - 0.02 * u, W, 0.1 * u);
    c.fillStyle = 'rgba(255,220,170,0.5)';
    c.fillRect(0, top - 0.02 * u, W, 0.025 * u);
  }

  function vignetteOn(c, W, H, k) {
    var g = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,' + k + ')');
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
  }

  var PAINTERS = {
    // Rideau de velours d'un stand de fête foraine, avec son lambrequin doré.
    rideau: function (c, W, H, u, dpr) {
      c.fillStyle = '#3a0610';
      c.fillRect(0, 0, W, H);
      var fw = 0.95 * u;
      for (var x = -fw; x < W + fw; x += fw) {
        var g = c.createLinearGradient(x, 0, x + fw, 0);
        g.addColorStop(0, '#2a040b');
        g.addColorStop(0.35, '#9a1424');
        g.addColorStop(0.55, '#d8394a');
        g.addColorStop(0.7, '#8a1020');
        g.addColorStop(1, '#2a040b');
        c.fillStyle = g;
        c.fillRect(x, 0, fw + 1, H);
      }
      grainOn(c, W, H, u, dpr, 0.35);
      vgrad(c, W, H, [[0, 'rgba(0,0,0,0.25)'], [0.4, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.55)']]);
      // Lambrequin festonné.
      var vh = 0.75 * u;
      var sw = 1.2 * u;
      c.fillStyle = '#6a0a18';
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(W, 0);
      c.lineTo(W, vh);
      for (var sx = W; sx > -sw; sx -= sw) c.arc(sx - sw / 2, vh, sw / 2, 0, Math.PI, false);
      c.closePath();
      c.fill();
      c.strokeStyle = '#e8b33a';
      c.lineWidth = 0.08 * u;
      c.beginPath();
      for (sx = W; sx > -sw; sx -= sw) {
        c.moveTo(sx, vh);
        c.arc(sx - sw / 2, vh, sw / 2, 0, Math.PI, false);
      }
      c.stroke();
      c.fillStyle = '#e8b33a';
      c.fillRect(0, vh * 0.35, W, 0.08 * u);
      // Pompons.
      for (sx = sw; sx < W; sx += sw) {
        c.fillStyle = '#e8b33a';
        c.beginPath();
        c.moveTo(sx - 0.07 * u, vh + 0.02 * u);
        c.lineTo(sx + 0.07 * u, vh + 0.02 * u);
        c.lineTo(sx + 0.1 * u, vh + 0.3 * u);
        c.lineTo(sx - 0.1 * u, vh + 0.3 * u);
        c.closePath();
        c.fill();
        c.fillStyle = '#8a5a10';
        c.fillRect(sx - 0.1 * u, vh + 0.26 * u, 0.2 * u, 0.05 * u);
      }
    },
    // Papier peint et lambris : la chambre la nuit (lampe torche) ou la vieille pièce (énigme).
    chambre: function (c, W, H, u, dpr, o) {
      if (!fillPat(c, o.prune ? 'papierPrune' : 'papierNuit', 4.5 * u, dpr, 0, 0, W, H)) {
        c.fillStyle = o.prune ? '#40223a' : '#1e2640';
        c.fillRect(0, 0, W, H);
      }
      vgrad(c, W, H, [[0, 'rgba(0,0,0,0.35)'], [0.5, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.2)']]);
      // Une frise sous le plafond.
      c.fillStyle = 'rgba(0,0,0,0.35)';
      c.fillRect(0, 0, W, 0.5 * u);
      c.fillStyle = o.prune ? '#b08a5a' : '#8fa0d0';
      c.globalAlpha = 0.5;
      c.fillRect(0, 0.42 * u, W, 0.05 * u);
      c.globalAlpha = 1;
      wainscot(c, W, H, u, dpr, H * 0.72);
      // Un cadre au mur.
      var fx = W * 0.14;
      var fy = H * 0.22;
      c.fillStyle = 'rgba(0,0,0,0.35)';
      c.fillRect(fx + 0.12 * u, fy + 0.14 * u, 1.6 * u, 1.2 * u);
      c.fillStyle = '#8a5a20';
      c.fillRect(fx, fy, 1.6 * u, 1.2 * u);
      c.fillStyle = o.prune ? '#2a3a2a' : '#22304a';
      c.fillRect(fx + 0.16 * u, fy + 0.16 * u, 1.28 * u, 0.88 * u);
      c.fillStyle = o.prune ? '#5a7a4a' : '#3a5a8a';
      c.beginPath();
      c.moveTo(fx + 0.16 * u, fy + 1.04 * u);
      c.lineTo(fx + 0.6 * u, fy + 0.5 * u);
      c.lineTo(fx + 0.9 * u, fy + 0.8 * u);
      c.lineTo(fx + 1.1 * u, fy + 0.6 * u);
      c.lineTo(fx + 1.44 * u, fy + 1.04 * u);
      c.closePath();
      c.fill();
      c.strokeStyle = '#e8b33a';
      c.lineWidth = 0.04 * u;
      c.strokeRect(fx + 0.04 * u, fy + 0.04 * u, 1.52 * u, 1.12 * u);
      grainOn(c, W, H, u, dpr, 0.25);
    },
    // Ciel de jour : soleil, collines au loin (les nuages passent à chaque image).
    ciel: function (c, W, H, u, dpr, o) {
      vgrad(c, W, H, o.soir
        ? [[0, '#3a3a8a'], [0.45, '#c86a8a'], [0.8, '#ffb070'], [1, '#ffd9a0']]
        : [[0, '#4fb0ff'], [0.55, '#a8e2ff'], [1, '#fff1d0']]);
      var sun = image('soleil');
      var sx = W * 0.82;
      var sy = H * (o.soir ? 0.55 : 0.2);
      var halo = c.createRadialGradient(sx, sy, 0, sx, sy, 3 * u);
      halo.addColorStop(0, o.soir ? 'rgba(255,200,120,0.7)' : 'rgba(255,250,210,0.8)');
      halo.addColorStop(1, 'rgba(255,240,200,0)');
      c.fillStyle = halo;
      c.fillRect(sx - 3 * u, sy - 3 * u, 6 * u, 6 * u);
      if (sun) c.drawImage(sun, sx - 0.8 * u, sy - 0.8 * u, 1.6 * u, 1.6 * u);
      hills(c, W, H, H * 0.78, H * 0.12, o.soir ? 'rgba(120,70,130,0.55)' : 'rgba(150,200,220,0.7)', 3);
      hills(c, W, H, H * 0.88, H * 0.1, o.soir ? 'rgba(80,40,90,0.8)' : 'rgba(110,190,140,0.85)', 5);
      // Des arbres au loin, à contre-jour.
      var ar = image('arbre-rouge');
      var av = image('arbre-violet');
      c.globalAlpha = 0.55;
      if (ar) c.drawImage(ar, W * 0.04, H * 0.62, 2.2 * u, 2.2 * u * (584 / 567));
      if (av) c.drawImage(av, W * 0.62, H * 0.7, 1.6 * u, 1.6 * u * (397 / 383));
      c.globalAlpha = 1;
      grainOn(c, W, H, u, dpr, 0.12);
    },
    // Crépuscule : soleil bas, silhouette d'un château au loin, étoiles.
    crepuscule: function (c, W, H, u, dpr, o) {
      var sky = o.sky || ['#1e1440', '#6a2f6a', '#ff8a5a'];
      vgrad(c, W, H, [[0, sky[0]], [0.6, sky[1]], [1, sky[2]]]);
      stars(c, W, H, 90, 0.45, 11);
      var sx = W * 0.3;
      var sy = H * 0.7;
      var halo = c.createRadialGradient(sx, sy, 0, sx, sy, 4 * u);
      halo.addColorStop(0, 'rgba(255,200,120,0.7)');
      halo.addColorStop(1, 'rgba(255,120,80,0)');
      c.fillStyle = halo;
      c.fillRect(0, 0, W, H);
      c.fillStyle = '#ffd08a';
      c.beginPath();
      c.arc(sx, sy, 1.1 * u, 0, Math.PI * 2);
      c.fill();
      hills(c, W, H, H * 0.82, H * 0.1, 'rgba(70,30,80,0.9)', 9);
      // Le château : des tours crénelées, en ombre chinoise.
      c.fillStyle = 'rgba(36,16,52,0.95)';
      var cx = W * 0.66;
      var base = H * 0.8;
      var parts = [[-2.2, 1.6, 0.8], [-1.2, 2.4, 0.7], [-0.4, 1.4, 1.6], [1.2, 2.8, 0.8], [2.0, 1.8, 0.9]];
      for (var i = 0; i < parts.length; i++) {
        var x = cx + parts[i][0] * u;
        var h = parts[i][1] * u;
        var w = parts[i][2] * u;
        c.fillRect(x, base - h, w, h + H);
        for (var k = 0; k < w / (0.2 * u) - 1; k += 2) c.fillRect(x + k * 0.2 * u, base - h - 0.18 * u, 0.2 * u, 0.2 * u);
        if (parts[i][1] > 2.3) {
          c.beginPath();
          c.moveTo(x - 0.1 * u, base - h);
          c.lineTo(x + w / 2, base - h - 0.9 * u);
          c.lineTo(x + w + 0.1 * u, base - h);
          c.fill();
          c.fillStyle = 'rgba(255,200,110,0.7)';
          c.fillRect(x + w / 2 - 0.06 * u, base - h + 0.5 * u, 0.12 * u, 0.22 * u);
          c.fillStyle = 'rgba(36,16,52,0.95)';
        }
      }
      hills(c, W, H, H * 0.94, H * 0.07, 'rgba(30,12,40,1)', 12);
      grainOn(c, W, H, u, dpr, 0.12);
    },
    // Plateau de jeu télé : mur d'écrans, sol brillant.
    studio: function (c, W, H, u, dpr) {
      vgrad(c, W, H, [[0, '#1c0f46'], [0.7, '#0b0820'], [1, '#05030f']]);
      var cw = 1.6 * u;
      var ch = 1.0 * u;
      for (var y = 0.6 * u; y < H * 0.72; y += ch + 0.12 * u) {
        for (var x = 0.2 * u; x < W; x += cw + 0.12 * u) {
          var g = c.createLinearGradient(x, y, x, y + ch);
          g.addColorStop(0, 'rgba(120,80,255,0.16)');
          g.addColorStop(1, 'rgba(255,80,200,0.06)');
          c.fillStyle = g;
          c.fillRect(x, y, cw, ch);
          c.strokeStyle = 'rgba(180,150,255,0.12)';
          c.lineWidth = 1;
          c.strokeRect(x + 0.5, y + 0.5, cw - 1, ch - 1);
        }
      }
      // Le sol du plateau : des reflets.
      var fy = H * 0.78;
      vgrad(c, W, H, [[0, 'rgba(0,0,0,0)'], [0.76, 'rgba(0,0,0,0)'], [0.78, 'rgba(40,20,90,0.9)'], [1, 'rgba(10,5,30,1)']]);
      c.strokeStyle = 'rgba(255,120,220,0.5)';
      c.lineWidth = 0.05 * u;
      c.beginPath();
      c.moveTo(0, fy);
      c.lineTo(W, fy);
      c.stroke();
      for (var k = -10; k <= 10; k++) {
        c.strokeStyle = 'rgba(150,120,255,0.12)';
        c.beginPath();
        c.moveTo(W / 2 + k * 0.6 * u, fy);
        c.lineTo(W / 2 + k * 2.4 * u, H);
        c.stroke();
      }
      grainOn(c, W, H, u, dpr, 0.1);
    },
    // Borne d'arcade : nuit, étoiles, grille en perspective vers l'horizon.
    arcade: function (c, W, H, u, dpr, o) {
      vgrad(c, W, H, [[0, '#070a24'], [0.6, '#1a0b38'], [1, '#2a0b3a']]);
      stars(c, W, H, 120, 0.6, 21);
      var hz = H * (o.horizon || 0.62);
      var sun = c.createLinearGradient(0, hz - 2.6 * u, 0, hz);
      sun.addColorStop(0, '#ffd426');
      sun.addColorStop(1, '#ff3f9f');
      c.save();
      c.beginPath();
      c.arc(W / 2, hz, 2.2 * u, Math.PI, 0);
      c.clip();
      c.fillStyle = sun;
      c.fillRect(W / 2 - 2.2 * u, hz - 2.2 * u, 4.4 * u, 2.2 * u);
      c.fillStyle = '#1a0b38';
      for (var s = 0; s < 6; s++) c.fillRect(W / 2 - 2.2 * u, hz - (0.25 + s * 0.32) * u, 4.4 * u, (0.04 + s * 0.02) * u);
      c.restore();
      c.fillStyle = '#12062a';
      c.fillRect(0, hz, W, H - hz);
      c.strokeStyle = o.grid || 'rgba(95,242,255,0.45)';
      c.lineWidth = 1.5;
      c.beginPath();
      for (var k = -24; k <= 24; k++) {
        c.moveTo(W / 2 + k * 0.4 * u, hz);
        c.lineTo(W / 2 + k * 3.2 * u, H);
      }
      for (var j = 1; j < 12; j++) {
        var y = hz + (H - hz) * Math.pow(j / 11, 2.2);
        c.moveTo(0, y);
        c.lineTo(W, y);
      }
      c.stroke();
      var glow = c.createLinearGradient(0, hz - 0.4 * u, 0, hz + 0.4 * u);
      glow.addColorStop(0, 'rgba(255,63,159,0)');
      glow.addColorStop(0.5, 'rgba(255,63,159,0.6)');
      glow.addColorStop(1, 'rgba(255,63,159,0)');
      c.fillStyle = glow;
      c.fillRect(0, hz - 0.4 * u, W, 0.8 * u);
    },
    // Hangar en béton, taché de peinture (la guerre des couleurs).
    hangar: function (c, W, H, u, dpr) {
      if (!fillPat(c, 'beton', 5 * u, dpr, 0, 0, W, H)) {
        c.fillStyle = '#5a5a62';
        c.fillRect(0, 0, W, H);
      }
      c.fillStyle = 'rgba(10,10,30,0.55)';
      c.fillRect(0, 0, W, H);
      // Joints des plaques de béton.
      c.strokeStyle = 'rgba(0,0,0,0.35)';
      c.lineWidth = 0.05 * u;
      for (var x = 0; x < W; x += 3.2 * u) {
        c.beginPath();
        c.moveTo(x, 0);
        c.lineTo(x, H);
        c.stroke();
      }
      for (var y = 0; y < H; y += 2.4 * u) {
        c.beginPath();
        c.moveTo(0, y);
        c.lineTo(W, y);
        c.stroke();
      }
      // Vieilles taches de peinture.
      var r = rng(33);
      var cols = ['#ff4a4a', '#ffd426', '#3d8bff', '#2fd16a', '#ff7ad9'];
      for (var i = 0; i < 26; i++) {
        var sx = r() * W;
        var sy = r() * H;
        var col = cols[i % cols.length];
        c.globalAlpha = 0.12 + r() * 0.12;
        c.fillStyle = col;
        var rad = (0.2 + r() * 0.5) * u;
        c.beginPath();
        c.arc(sx, sy, rad, 0, Math.PI * 2);
        c.fill();
        for (var k = 0; k < 7; k++) {
          var a = r() * Math.PI * 2;
          var d = rad * (1.1 + r() * 0.9);
          c.beginPath();
          c.arc(sx + Math.cos(a) * d, sy + Math.sin(a) * d, rad * (0.08 + r() * 0.18), 0, Math.PI * 2);
          c.fill();
        }
        // Coulure.
        c.fillRect(sx - rad * 0.12, sy, rad * 0.24, rad * (1 + r() * 2));
      }
      c.globalAlpha = 1;
      vignetteOn(c, W, H, 0.6);
    },
    // Papier d'ingénieur : crème, quadrillé, marges, tache de café.
    plan: function (c, W, H, u, dpr) {
      vgrad(c, W, H, [[0, '#fff6dc'], [1, '#f6dcb4']]);
      grainOn(c, W, H, u, dpr, 0.35);
      c.lineWidth = 1;
      c.strokeStyle = 'rgba(61,139,255,0.14)';
      c.beginPath();
      for (var x = 0; x < W; x += 0.25 * u) {
        c.moveTo(x, 0);
        c.lineTo(x, H);
      }
      for (var y = 0; y < H; y += 0.25 * u) {
        c.moveTo(0, y);
        c.lineTo(W, y);
      }
      c.stroke();
      c.strokeStyle = 'rgba(61,139,255,0.32)';
      c.beginPath();
      for (x = 0; x < W; x += u) {
        c.moveTo(x, 0);
        c.lineTo(x, H);
      }
      for (y = 0; y < H; y += u) {
        c.moveTo(0, y);
        c.lineTo(W, y);
      }
      c.stroke();
      c.strokeStyle = 'rgba(255,74,74,0.45)';
      c.lineWidth = 0.04 * u;
      c.beginPath();
      c.moveTo(1.2 * u, 0);
      c.lineTo(1.2 * u, H);
      c.stroke();
      c.strokeStyle = 'rgba(120,70,20,0.18)';
      c.lineWidth = 0.12 * u;
      c.beginPath();
      c.arc(W * 0.86, H * 0.18, 0.7 * u, 0.3, 5.9);
      c.stroke();
      vignetteOn(c, W, H, 0.25);
    },
    // Parking vu du dessus : bitume, places peintes, plaques d'égout, taches d'huile.
    parking: function (c, W, H, u, dpr) {
      if (!fillPat(c, 'bitume', 3 * u, dpr, 0, 0, W, H)) {
        c.fillStyle = '#3b3f4f';
        c.fillRect(0, 0, W, H);
      }
      var r = rng(44);
      c.fillStyle = 'rgba(0,0,0,0.25)';
      for (var i = 0; i < 10; i++) {
        c.beginPath();
        if (c.ellipse) c.ellipse(r() * W, r() * H, (0.3 + r() * 0.6) * u, (0.2 + r() * 0.4) * u, r() * 3, 0, Math.PI * 2);
        c.fill();
      }
      c.strokeStyle = 'rgba(255,255,255,0.35)';
      c.lineWidth = 0.08 * u;
      for (var x = 0.6 * u; x < W; x += 1.8 * u) {
        c.beginPath();
        c.moveTo(x, 0);
        c.lineTo(x, 1.3 * u);
        c.moveTo(x, H);
        c.lineTo(x, H - 1.3 * u);
        c.stroke();
      }
      for (i = 0; i < 3; i++) {
        var mx = r() * W;
        var my = r() * H;
        c.fillStyle = '#26272e';
        c.beginPath();
        c.arc(mx, my, 0.35 * u, 0, Math.PI * 2);
        c.fill();
        c.strokeStyle = '#4a4c56';
        c.lineWidth = 0.04 * u;
        c.stroke();
        for (var k = -2; k <= 2; k++) {
          c.beginPath();
          c.moveTo(mx - 0.25 * u, my + k * 0.1 * u);
          c.lineTo(mx + 0.25 * u, my + k * 0.1 * u);
          c.stroke();
        }
      }
      vignetteOn(c, W, H, 0.45);
    },
    // Mer : un peu de ciel, l'eau qui s'assombrit vers le fond, du sable tout en bas.
    ocean: function (c, W, H, u, dpr, o) {
      var top = o.top || H * 0.18;
      vgrad(c, W, top, [[0, '#7fd0ff'], [1, '#d8f3ff']]);
      var g = c.createLinearGradient(0, top, 0, H);
      g.addColorStop(0, '#1fb0e0');
      g.addColorStop(0.5, '#0a6aa8');
      g.addColorStop(1, '#062a5a');
      c.fillStyle = g;
      c.fillRect(0, top, W, H - top);
      var cl = image('nuage1');
      if (cl) c.drawImage(cl, W * 0.1, top * 0.15, 1.8 * u, 1.8 * u * (158 / 221));
      // Silhouettes de rochers au loin.
      c.fillStyle = 'rgba(4,40,80,0.45)';
      hills(c, W, H, H * 0.9, H * 0.12, 'rgba(4,40,80,0.4)', 61);
      fillPat(c, 'sable', 3 * u, dpr, 0, H - 0.4 * u, W, 0.4 * u);
    },
    // Ciel de nuit d'arène (les combats) : dégradé du jeu, étoiles, montagnes.
    arene: function (c, W, H, u, dpr, o) {
      var sky = o.sky || ['#140f2e', '#3b2a7a', '#ff7a59'];
      vgrad(c, W, H, [[0, sky[0]], [0.65, sky[1]], [1, sky[2]]]);
      stars(c, W, H, 110, 0.55, 5);
      var mx = W * 0.8;
      var my = H * 0.22;
      var halo = c.createRadialGradient(mx, my, 0.9 * u, mx, my, 2.6 * u);
      halo.addColorStop(0, 'rgba(255,244,194,0.35)');
      halo.addColorStop(1, 'rgba(255,244,194,0)');
      c.fillStyle = halo;
      c.fillRect(mx - 3 * u, my - 3 * u, 6 * u, 6 * u);
      c.fillStyle = o.moon || '#fff4c2';
      c.beginPath();
      c.arc(mx, my, 1.1 * u, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = 'rgba(0,0,0,0.1)';
      c.beginPath();
      c.arc(mx - 0.35 * u, my - 0.2 * u, 0.25 * u, 0, Math.PI * 2);
      c.arc(mx + 0.3 * u, my + 0.3 * u, 0.18 * u, 0, Math.PI * 2);
      c.arc(mx + 0.1 * u, my - 0.45 * u, 0.12 * u, 0, Math.PI * 2);
      c.fill();
      // Montagnes en trois plans, de plus en plus sombres.
      c.save();
      c.globalAlpha = 0.5;
      hills(c, W, H, H * 0.7, H * 0.2, sky[1], 17);
      c.globalAlpha = 0.8;
      hills(c, W, H, H * 0.82, H * 0.14, shade(sky[0], 1.1), 18);
      c.globalAlpha = 1;
      hills(c, W, H, H * 0.93, H * 0.08, shade(sky[0], 0.6), 19);
      c.restore();
      // Les colonnes d'un vieux temple, au loin.
      var col = image('colonne');
      var cass = image('colonne-cassee');
      c.globalAlpha = 0.35;
      if (col) {
        c.drawImage(col, W * 0.08, H * 0.58, 0.5 * u, 2 * u);
        c.drawImage(col, W * 0.18, H * 0.58, 0.5 * u, 2 * u);
      }
      if (cass) c.drawImage(cass, W * 0.28, H * 0.68, 0.5 * u, 1.02 * u);
      c.globalAlpha = 1;
      grainOn(c, W, H, u, dpr, 0.1);
    }
  };

  function shade(hex, k) {
    var n = parseInt(String(hex).slice(1), 16);
    if (isNaN(n)) return hex;
    var r = Math.min(255, Math.round(((n >> 16) & 255) * k));
    var g = Math.min(255, Math.round(((n >> 8) & 255) * k));
    var b = Math.min(255, Math.round((n & 255) * k));
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }

  // Les parties qui bougent, dessinées à chaque image par-dessus le décor.
  var LIVE = {
    ciel: function (c, A) {
      var u = A.u;
      var names = ['nuage1', 'nuage2', 'nuage3', 'nuage5'];
      for (var i = 0; i < 5; i++) {
        var im = image(names[i % names.length]);
        if (!im) continue;
        var w = (2 + (i % 3) * 0.8) * u;
        var h = (w * im.height) / im.width;
        var span = A.W + w * 2;
        var x = ((i * 0.27 * span + (A.t || 0) * u * (0.12 + i * 0.03)) % span) - w;
        c.globalAlpha = 0.92;
        c.drawImage(im, x, A.H * (0.06 + (i % 3) * 0.1), w, h);
      }
      c.globalAlpha = 1;
    },
    ocean: function (c, A, o) {
      var u = A.u;
      var top = o.top || A.H * 0.18;
      var cs = 5 * u;
      var pat = pattern(c, 'caustiques', cs, A.dpr, false);
      if (!pat) return;
      var t = A.t || 0;
      c.save();
      c.beginPath();
      c.rect(0, top, A.W, A.H - top);
      c.clip();
      c.globalCompositeOperation = 'lighter';
      c.fillStyle = pat;
      c.globalAlpha = 0.045;
      c.translate((t * 0.2 * u) % cs, (t * 0.07 * u) % cs);
      c.fillRect(-cs - u, top - cs - u, A.W + 2 * cs + 2 * u, A.H + 2 * cs);
      c.restore();
    }
  };

  // ---------- HUD façon borne ----------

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

  // Une étiquette : carte colorée cernée d'encre, ombre franche décalée (comme la charte).
  // align : 'left' (x à gauche), 'right' (x à droite) ou 'center'. Renvoie la largeur.
  function badge(c, x, y, str, opts) {
    opts = opts || {};
    var size = opts.size || 16;
    var font = (opts.display ? '900 ' : '700 ') + Math.round(size) + 'px ' + (opts.display ? 'Unbounded, "Arial Black", sans-serif' : '"Space Grotesk", system-ui, sans-serif');
    c.save();
    c.font = font;
    var tw = c.measureText(str).width;
    var padX = size * 0.6;
    var h = size * 1.7;
    var w = tw + padX * 2 + (opts.dot ? size * 0.9 : 0);
    var bx = opts.align === 'right' ? x - w : opts.align === 'center' ? x - w / 2 : x;
    var by = y - h / 2;
    var off = Math.max(2, size * 0.18);
    round(c, bx + off, by + off, w, h, h * 0.3);
    c.fillStyle = INK;
    c.fill();
    round(c, bx, by, w, h, h * 0.3);
    c.fillStyle = opts.bg || '#ffffff';
    c.fill();
    c.lineWidth = Math.max(1.5, size * 0.13);
    c.strokeStyle = INK;
    c.stroke();
    // Reflet en haut de la carte.
    c.save();
    round(c, bx, by, w, h, h * 0.3);
    c.clip();
    c.fillStyle = 'rgba(255,255,255,0.35)';
    c.fillRect(bx, by, w, h * 0.32);
    c.restore();
    var tx = bx + padX;
    if (opts.dot) {
      c.fillStyle = opts.dot;
      c.beginPath();
      c.arc(tx + size * 0.3, y, size * 0.3, 0, Math.PI * 2);
      c.fill();
      c.lineWidth = Math.max(1, size * 0.1);
      c.stroke();
      tx += size * 0.9;
    }
    c.fillStyle = opts.fg || INK;
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    c.fillText(str, tx, y + size * 0.04);
    c.restore();
    return w;
  }

  // ---------- objets dessinés ----------

  function rgba(hex, a) {
    var n = parseInt(String(hex).slice(1), 16);
    if (isNaN(n)) return 'rgba(255,255,255,' + a + ')';
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  // Une étincelle à quatre branches.
  function sparkle(c, x, y, s, color) {
    c.fillStyle = color || '#ffffff';
    c.beginPath();
    c.moveTo(x, y - s);
    c.quadraticCurveTo(x, y, x + s, y);
    c.quadraticCurveTo(x, y, x, y + s);
    c.quadraticCurveTo(x, y, x - s, y);
    c.quadraticCurveTo(x, y, x, y - s);
    c.fill();
  }

  // Une gemme taillée : couronne, pavillon, facettes, contour d'encre et un éclat qui scintille.
  function gem(c, x, y, s, color, t) {
    var w = s * 0.85;
    c.save();
    var g = c.createRadialGradient(x, y, 0, x, y, s * 1.8);
    g.addColorStop(0, rgba(color, 0.45));
    g.addColorStop(1, rgba(color, 0));
    c.fillStyle = g;
    c.fillRect(x - s * 1.8, y - s * 1.8, s * 3.6, s * 3.6);
    c.beginPath();
    c.moveTo(x - w, y - s * 0.25);
    c.lineTo(x - w * 0.55, y - s * 0.75);
    c.lineTo(x + w * 0.55, y - s * 0.75);
    c.lineTo(x + w, y - s * 0.25);
    c.lineTo(x, y + s);
    c.closePath();
    c.fillStyle = color;
    c.fill();
    c.fillStyle = 'rgba(255,255,255,0.45)';
    c.beginPath();
    c.moveTo(x - w * 0.55, y - s * 0.75);
    c.lineTo(x + w * 0.55, y - s * 0.75);
    c.lineTo(x + w * 0.3, y - s * 0.25);
    c.lineTo(x - w * 0.3, y - s * 0.25);
    c.closePath();
    c.fill();
    c.fillStyle = 'rgba(0,0,0,0.25)';
    c.beginPath();
    c.moveTo(x - w, y - s * 0.25);
    c.lineTo(x - w * 0.3, y - s * 0.25);
    c.lineTo(x, y + s);
    c.closePath();
    c.fill();
    c.fillStyle = 'rgba(255,255,255,0.18)';
    c.beginPath();
    c.moveTo(x + w * 0.3, y - s * 0.25);
    c.lineTo(x + w, y - s * 0.25);
    c.lineTo(x, y + s);
    c.closePath();
    c.fill();
    c.strokeStyle = INK;
    c.lineJoin = 'round';
    c.lineWidth = Math.max(1, s * 0.1);
    c.beginPath();
    c.moveTo(x - w, y - s * 0.25);
    c.lineTo(x - w * 0.55, y - s * 0.75);
    c.lineTo(x + w * 0.55, y - s * 0.75);
    c.lineTo(x + w, y - s * 0.25);
    c.lineTo(x, y + s);
    c.closePath();
    c.moveTo(x - w, y - s * 0.25);
    c.lineTo(x + w, y - s * 0.25);
    c.stroke();
    var k = 0.5 + 0.5 * Math.sin((t || 0) * 3);
    sparkle(c, x - w * 0.3, y - s * 0.55, s * 0.4 * k, '#ffffff');
    c.restore();
  }

  // Une bille de verre : reflets, spirale de couleur qui tourne avec la bille, contour d'encre.
  function marble(c, x, y, r, color, rot) {
    c.save();
    c.fillStyle = 'rgba(0,0,0,0.3)';
    c.beginPath();
    if (c.ellipse) c.ellipse(x + r * 0.2, y + r * 0.95, r * 0.8, r * 0.22, 0, 0, Math.PI * 2);
    c.fill();
    var g = c.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.05, x, y, r);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.3, color);
    g.addColorStop(1, shade(color, 0.35));
    c.fillStyle = g;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
    c.save();
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.clip();
    c.translate(x, y);
    c.rotate(rot || 0);
    c.strokeStyle = 'rgba(255,255,255,0.55)';
    c.lineWidth = r * 0.22;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(-r * 0.8, r * 0.2);
    c.bezierCurveTo(-r * 0.3, -r * 0.6, r * 0.3, r * 0.6, r * 0.8, -r * 0.2);
    c.stroke();
    c.strokeStyle = rgba('#020203', 0.25);
    c.lineWidth = r * 0.1;
    c.beginPath();
    c.moveTo(-r * 0.7, r * 0.45);
    c.bezierCurveTo(-r * 0.2, -r * 0.3, r * 0.4, r * 0.8, r * 0.85, r * 0.1);
    c.stroke();
    c.restore();
    c.fillStyle = 'rgba(255,255,255,0.85)';
    c.beginPath();
    if (c.ellipse) c.ellipse(x - r * 0.38, y - r * 0.45, r * 0.26, r * 0.15, -0.6, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = Math.max(1.2, r * 0.12);
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.stroke();
    c.restore();
  }

  // Une caisse en bois teintée (centrée sur 0, 0) : cadre, planches, entretoise en diagonale, clous.
  function crate(c, w, h, color, u, dpr) {
    var x = -w / 2;
    var y = -h / 2;
    var f = Math.min(w, h) * 0.16;
    var pat = pattern(c, 'boisClair', 1.6 * u, dpr, false);
    c.save();
    c.fillStyle = pat || '#c89a5a';
    c.fillRect(x, y, w, h);
    c.globalCompositeOperation = 'multiply';
    c.fillStyle = color;
    c.globalAlpha = 0.75;
    c.fillRect(x, y, w, h);
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
    // Le cadre, plus sombre.
    c.fillStyle = 'rgba(0,0,0,0.28)';
    c.fillRect(x, y, w, f);
    c.fillRect(x, y + h - f, w, f);
    c.fillRect(x, y, f, h);
    c.fillRect(x + w - f, y, f, h);
    // L'entretoise.
    c.save();
    c.beginPath();
    c.rect(x + f, y + f, w - 2 * f, h - 2 * f);
    c.clip();
    c.strokeStyle = 'rgba(0,0,0,0.3)';
    c.lineWidth = f * 1.1;
    c.beginPath();
    c.moveTo(x + f, y + h - f);
    c.lineTo(x + w - f, y + f);
    c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.18)';
    c.lineWidth = f * 0.25;
    c.beginPath();
    c.moveTo(x + f, y + h - f - f * 0.4);
    c.lineTo(x + w - f - f * 0.4, y + f);
    c.stroke();
    c.restore();
    c.strokeStyle = 'rgba(0,0,0,0.45)';
    c.lineWidth = Math.max(1, f * 0.15);
    c.strokeRect(x + f, y + f, w - 2 * f, h - 2 * f);
    // Reflet du haut.
    c.fillStyle = 'rgba(255,255,255,0.3)';
    c.fillRect(x, y, w, f * 0.4);
    // Clous.
    c.fillStyle = '#e8e8f0';
    var n = [[x + f / 2, y + f / 2], [x + w - f / 2, y + f / 2], [x + f / 2, y + h - f / 2], [x + w - f / 2, y + h - f / 2]];
    for (var i = 0; i < n.length; i++) {
      c.beginPath();
      c.arc(n[i][0], n[i][1], Math.max(1, f * 0.18), 0, Math.PI * 2);
      c.fill();
    }
    c.strokeStyle = INK;
    c.lineWidth = Math.max(1.2, 0.045 * u);
    c.strokeRect(x, y, w, h);
    c.restore();
  }

  // Une pièce d'or qui tourne.
  function coin(c, x, y, s, t) {
    var sx = Math.abs(Math.cos((t || 0) * 3)) * 0.85 + 0.15;
    c.save();
    c.translate(x, y);
    c.scale(sx, 1);
    c.fillStyle = '#b8791a';
    c.beginPath();
    c.arc(0, s * 0.08, s, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#ffd23f';
    c.beginPath();
    c.arc(0, 0, s, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = Math.max(1, s * 0.12);
    c.stroke();
    c.strokeStyle = '#d49a00';
    c.lineWidth = s * 0.12;
    c.beginPath();
    c.arc(0, 0, s * 0.62, 0, Math.PI * 2);
    c.stroke();
    c.fillStyle = 'rgba(255,255,255,0.6)';
    c.fillRect(-s * 0.45, -s * 0.5, s * 0.18, s * 0.6);
    c.restore();
  }

  // ---------- sprites ----------

  function sprite(name) {
    return image(name);
  }

  // Dessine un sprite posé sur (x, y) (le bas au milieu), de hauteur h. opts : flip, alpha, pixel.
  function drawSprite(c, name, x, y, h, opts) {
    var im = image(name);
    if (!im) return false;
    opts = opts || {};
    var w = (h * im.width) / im.height;
    c.save();
    if (opts.alpha != null) c.globalAlpha = opts.alpha;
    c.imageSmoothingEnabled = !opts.pixel;
    c.translate(x, y);
    if (opts.flip) c.scale(-1, 1);
    if (opts.rot) c.rotate(opts.rot);
    c.drawImage(im, -w / 2, opts.center ? -h / 2 : -h, w, h);
    c.restore();
    return true;
  }

  // ---------- interface ----------

  var ART = {
    MATS: MATS,
    image: image,
    pattern: pattern,
    terrain: terrain,
    hazards: hazards,
    bulbs: bulbs,
    backdrop: backdrop,
    badge: badge,
    round: round,
    sprite: sprite,
    drawSprite: drawSprite,
    gem: gem,
    coin: coin,
    marble: marble,
    crate: crate,
    shade: shade,
    sparkle: sparkle,
    rgba: rgba,
    walk: walk,
    offset: offset,
    path: path,
    rng: rng,
    hash: hash,
    // Assombrit les bords de l'image : l'œil va au centre, la scène a de la profondeur.
    vignette: function (c, A, k) {
      var key = 'vignette|' + (k || 0.5);
      var dpr = A.dpr || 1;
      var sig = A.W + '|' + A.H + '|' + dpr;
      var e = backs[key];
      if (!e || e.sig !== sig) {
        var cv = e ? e.cv : canvas(1, 1);
        cv.width = Math.max(1, Math.round(A.W * dpr));
        cv.height = Math.max(1, Math.round(A.H * dpr));
        var t = cv.getContext('2d');
        t.setTransform(dpr, 0, 0, dpr, 0, 0);
        vignetteOn(t, A.W, A.H, k || 0.5);
        e = backs[key] = { cv: cv, sig: sig };
      }
      c.drawImage(e.cv, 0, 0, A.W, A.H);
    },
    // Précharge une liste d'images (pour qu'elles soient prêtes au début de la partie).
    preload: function (names) {
      for (var i = 0; i < names.length; i++) image(names[i]);
    }
  };

  root.ART = ART;
})(this);
