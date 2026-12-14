// Cadre du jeu : les « faces de jeu » calées sur les murs (par exemple les deux murs d'un coin).
// Le jeu est dessiné à plat dans un rectangle, l'espace du jeu. Chaque face en reçoit une bande,
// de gauche à droite, posée sur le mur par une homographie (une transformation de perspective) :
// le dessin paraît droit sur chaque mur, même si le projecteur le voit de biais.
// Hors des faces, rien n'est projeté.
// Partagé par l'écran du projecteur et les tests. Écrit en ES5.
(function (root) {
  'use strict';

  var isNode = typeof module !== 'undefined' && module.exports;

  var DEFAULT_THROW = 1.3; // rapport de projection supposé, comme dans host/solver.js
  var MIN_ASPECT = 0.15;
  var MAX_ASPECT = 8;

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function dist(a, b) {
    var dx = b[0] - a[0];
    var dy = b[1] - a[1];
    return Math.sqrt(dx * dx + dy * dy);
  }

  // Résout A x = b par élimination de Gauss avec pivot partiel. Renvoie null si le système est dégénéré.
  function solve(A, b) {
    var n = b.length;
    var M = [];
    var i;
    var j;
    var k;
    for (i = 0; i < n; i++) M.push(A[i].slice().concat([b[i]]));
    for (k = 0; k < n; k++) {
      var piv = k;
      for (i = k + 1; i < n; i++) if (Math.abs(M[i][k]) > Math.abs(M[piv][k])) piv = i;
      if (Math.abs(M[piv][k]) < 1e-12) return null;
      var tmp = M[k];
      M[k] = M[piv];
      M[piv] = tmp;
      for (i = k + 1; i < n; i++) {
        var f = M[i][k] / M[k][k];
        for (j = k; j <= n; j++) M[i][j] -= f * M[k][j];
      }
    }
    var x = new Array(n);
    for (i = n - 1; i >= 0; i--) {
      var s = M[i][n];
      for (j = i + 1; j < n; j++) s -= M[i][j] * x[j];
      x[i] = s / M[i][i];
    }
    return x;
  }

  // Homographie qui envoie les 4 points src sur les 4 points dst. Matrice 3 × 3 en ligne : [h0 … h8].
  function homography(src, dst) {
    var A = [];
    var b = [];
    for (var i = 0; i < 4; i++) {
      var x = src[i][0];
      var y = src[i][1];
      var X = dst[i][0];
      var Y = dst[i][1];
      A.push([x, y, 1, 0, 0, 0, -x * X, -y * X]);
      b.push(X);
      A.push([0, 0, 0, x, y, 1, -x * Y, -y * Y]);
      b.push(Y);
    }
    var h = solve(A, b);
    if (!h) return null;
    for (var k = 0; k < 8; k++) if (!isFinite(h[k])) return null;
    return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
  }

  function apply(m, x, y) {
    var w = m[6] * x + m[7] * y + m[8];
    return [(m[0] * x + m[1] * y + m[2]) / w, (m[3] * x + m[4] * y + m[5]) / w];
  }

  function invert(m) {
    var a = m[0], b = m[1], c = m[2], d = m[3], e = m[4], f = m[5], g = m[6], h = m[7], i = m[8];
    var A = e * i - f * h;
    var B = -(d * i - f * g);
    var C = d * h - e * g;
    var det = a * A + b * B + c * C;
    if (!isFinite(det) || Math.abs(det) < 1e-14) return null;
    var inv = [
      A, -(b * i - c * h), b * f - c * e,
      B, a * i - c * g, -(a * f - c * d),
      C, -(a * h - b * g), a * e - b * d
    ];
    var s = inv[8] !== 0 ? inv[8] : det;
    for (var k = 0; k < 9; k++) inv[k] /= s;
    return inv;
  }

  // Les 4 coins dans l'ordre haut-gauche, haut-droite, bas-droite, bas-gauche, quel que soit l'ordre de pose.
  function orderQuad(pts) {
    var cx = 0;
    var cy = 0;
    var i;
    for (i = 0; i < 4; i++) {
      cx += pts[i][0] / 4;
      cy += pts[i][1] / 4;
    }
    // Tri par angle autour du centre : avec y vers le bas, l'ordre croissant tourne dans le sens horaire.
    var s = pts.slice().sort(function (p, q) {
      return Math.atan2(p[1] - cy, p[0] - cx) - Math.atan2(q[1] - cy, q[0] - cx);
    });
    var start = 0;
    for (i = 1; i < 4; i++) if (s[i][0] + s[i][1] < s[start][0] + s[start][1]) start = i;
    return [s[start], s[(start + 1) % 4], s[(start + 2) % 4], s[(start + 3) % 4]];
  }

  function cross(o, a, b) {
    return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  }

  function pointInQuad(q, x, y) {
    var p = [x, y];
    var sign = 0;
    for (var i = 0; i < 4; i++) {
      var c = cross(q[i], q[(i + 1) % 4], p);
      if (c === 0) continue;
      var s = c > 0 ? 1 : -1;
      if (!sign) sign = s;
      else if (s !== sign) return false;
    }
    return true;
  }

  // Point le plus proche de (x, y) sur le bord du quadrilatère.
  function nearestOnQuad(q, x, y) {
    var best = null;
    var bestD = Infinity;
    for (var i = 0; i < 4; i++) {
      var a = q[i];
      var b = q[(i + 1) % 4];
      var dx = b[0] - a[0];
      var dy = b[1] - a[1];
      var l2 = dx * dx + dy * dy;
      var t = l2 ? clamp(((x - a[0]) * dx + (y - a[1]) * dy) / l2, 0, 1) : 0;
      var p = [a[0] + dx * t, a[1] + dy * t];
      var d = (p[0] - x) * (p[0] - x) + (p[1] - y) * (p[1] - y);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return { p: best, d: Math.sqrt(bestD) };
  }

  // Objectif du projecteur, en pixels de l'écran : celui calculé en 3D s'il existe, sinon un objectif courant.
  function lensFor(calib, W, H) {
    if (calib && calib.ok && calib.w > 0 && calib.h > 0 && calib.f > 0) {
      return { f: calib.f * (W / calib.w), cx: calib.cx * (W / calib.w), cy: calib.cy * (H / calib.h) };
    }
    return { f: DEFAULT_THROW * W, cx: W / 2, cy: H / 2 };
  }

  // Rapport largeur / hauteur réel d'un rectangle vu en perspective par le projecteur.
  // H envoie le carré unité sur le quadrilatère : K⁻¹ H est proportionnel à [w·r1, h·r2, t],
  // donc w / h est le rapport des longueurs de ses deux premières colonnes.
  function rectAspect(quad, lens) {
    var m = homography([[0, 0], [1, 0], [1, 1], [0, 1]], quad);
    if (!m) return null;
    function col(j) {
      var a = m[j];
      var b = m[3 + j];
      var c = m[6 + j];
      var x = (a - lens.cx * c) / lens.f;
      var y = (b - lens.cy * c) / lens.f;
      return Math.sqrt(x * x + y * y + c * c);
    }
    var n1 = col(0);
    var n2 = col(1);
    if (!(n1 > 0 && n2 > 0) || !isFinite(n1 / n2)) return null;
    return n1 / n2;
  }

  // Le cadre : les faces de gauche à droite, chacune avec sa bande dans l'espace du jeu.
  // shapes : formes du serveur (points de 0 à 1) ; W, H : taille de l'écran ; calib : calcul 3D du serveur.
  // Renvoie null s'il n'y a aucune face utilisable.
  function buildFrame(shapes, W, H, calib) {
    var faces = [];
    var i;
    for (i = 0; i < (shapes || []).length; i++) {
      var s = shapes[i];
      if (!s || s.type !== 'face' || !s.points || s.points.length !== 4) continue;
      var quad = orderQuad(s.points.map(function (p) { return [p[0] * W, p[1] * H]; }));
      var area = Math.abs(cross(quad[0], quad[1], quad[2])) + Math.abs(cross(quad[0], quad[2], quad[3]));
      if (area < 100) continue;
      faces.push({ id: s.id, name: s.name, quad: quad, dims: s.dims || null });
    }
    if (!faces.length) return null;
    faces.sort(function (a, b) {
      return (a.quad[0][0] + a.quad[1][0] + a.quad[2][0] + a.quad[3][0]) - (b.quad[0][0] + b.quad[1][0] + b.quad[2][0] + b.quad[3][0]);
    });
    var lens = lensFor(calib, W, H);
    var GH = 0;
    for (i = 0; i < faces.length; i++) {
      var f = faces[i];
      var q = f.quad;
      var aspect = f.dims && f.dims.l > 0 && f.dims.h > 0 ? f.dims.l / f.dims.h : rectAspect(q, lens);
      if (!aspect) aspect = (dist(q[0], q[1]) + dist(q[3], q[2])) / Math.max(1, dist(q[0], q[3]) + dist(q[1], q[2]));
      f.aspect = clamp(aspect, MIN_ASPECT, MAX_ASPECT);
      GH = Math.max(GH, (dist(q[0], q[3]) + dist(q[1], q[2])) / 2);
    }
    GH = Math.round(clamp(GH, 240, 1400));
    var x = 0;
    var out = [];
    for (i = 0; i < faces.length; i++) {
      var fc = faces[i];
      var gw = Math.max(8, Math.round(fc.aspect * GH));
      var rect = [[x, 0], [x + gw, 0], [x + gw, GH], [x, GH]];
      var Hm = homography(rect, fc.quad);
      var Hinv = Hm ? invert(Hm) : null;
      if (!Hinv) continue;
      fc.gx = x;
      fc.gw = gw;
      fc.H = Hm;
      fc.Hinv = Hinv;
      fc.index = out.length;
      out.push(fc);
      x += gw;
    }
    if (!out.length) return null;
    return { faces: out, GW: x, GH: GH, W: W, H: H };
  }

  // Point de l'écran → point de l'espace du jeu. Un point hors des faces est ramené sur le bord
  // de la face la plus proche.
  function toGame(fr, x, y) {
    var face = null;
    var p = [x, y];
    var bestD = Infinity;
    for (var i = 0; i < fr.faces.length; i++) {
      var f = fr.faces[i];
      if (pointInQuad(f.quad, x, y)) {
        face = f;
        p = [x, y];
        break;
      }
      var n = nearestOnQuad(f.quad, x, y);
      if (n.d < bestD) {
        bestD = n.d;
        face = f;
        p = n.p;
      }
    }
    var g = apply(face.Hinv, p[0], p[1]);
    return [clamp(g[0], face.gx, face.gx + face.gw), clamp(g[1], 0, fr.GH)];
  }

  // Point de l'espace du jeu → point de l'écran, par la face qui contient cette abscisse.
  function toScreen(fr, gx, gy) {
    var face = fr.faces[fr.faces.length - 1];
    for (var i = 0; i < fr.faces.length; i++) {
      if (gx <= fr.faces[i].gx + fr.faces[i].gw) {
        face = fr.faces[i];
        break;
      }
    }
    return apply(face.H, gx, gy);
  }

  // Formes du terrain ramenées dans l'espace du jeu, points de 0 à 1 sur GW × GH. Les faces n'en font pas partie.
  function gameShapes(fr, shapes) {
    var out = [];
    for (var i = 0; i < (shapes || []).length; i++) {
      var s = shapes[i];
      if (!s || s.type === 'face' || !s.points) continue;
      out.push({
        id: s.id,
        type: s.type,
        name: s.name,
        game: s.game,
        points: s.points.map(function (p) {
          var g = toGame(fr, p[0] * fr.W, p[1] * fr.H);
          return [g[0] / fr.GW, g[1] / fr.GH];
        })
      });
    }
    return out;
  }

  // Grille de vérification d'une face, en segments de l'écran : des carrés réguliers sur le mur
  // si la perspective est juste. Une homographie garde les droites droites : on relie les bouts.
  function faceGrid(fr, f, rows) {
    var step = fr.GH / (rows || 6);
    var segs = [];
    var x;
    for (x = 0; x <= f.gw + 0.5; x += step) {
      var gx = f.gx + Math.min(x, f.gw);
      segs.push([apply(f.H, gx, 0), apply(f.H, gx, fr.GH)]);
    }
    if (f.gw - (x - step) > step * 0.25) segs.push([apply(f.H, f.gx + f.gw, 0), apply(f.H, f.gx + f.gw, fr.GH)]);
    for (var y = 0; y <= fr.GH + 0.5; y += step) {
      segs.push([apply(f.H, f.gx, y), apply(f.H, f.gx + f.gw, y)]);
    }
    return segs;
  }

  var FRAME = {
    homography: homography,
    apply: apply,
    invert: invert,
    orderQuad: orderQuad,
    pointInQuad: pointInQuad,
    lensFor: lensFor,
    rectAspect: rectAspect,
    buildFrame: buildFrame,
    toGame: toGame,
    toScreen: toScreen,
    gameShapes: gameShapes,
    faceGrid: faceGrid
  };
  if (isNode) module.exports = FRAME;
  else root.FRAME = FRAME;
})(this);
