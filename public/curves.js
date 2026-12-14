// Géométrie des formes courbes, partagée par le serveur, l'écran du projecteur et la télécommande.
// - Cercle : l'ellipse qui passe au mieux par les points posés sur le bord d'un objet rond.
//   Un cercle vu de biais (ou incliné) donne une ellipse à l'image : elle s'ajuste quelle que soit l'inclinaison.
// - Courbe et Forme libre : une courbe lisse (Catmull-Rom centripète) qui passe par chaque point.
// Écrit en ES5 pour les vieux navigateurs Android.
(function (root) {
  // Plus petit vecteur propre d'une matrice symétrique (méthode de Jacobi).
  function smallestEigenvector(S) {
    var n = S.length;
    var A = S.map(function (row) { return row.slice(); });
    var V = [];
    var i, j, k;
    for (i = 0; i < n; i++) {
      V.push([]);
      for (j = 0; j < n; j++) V[i].push(i === j ? 1 : 0);
    }
    for (var sweep = 0; sweep < 60; sweep++) {
      var off = 0;
      for (i = 0; i < n; i++) for (j = i + 1; j < n; j++) off += A[i][j] * A[i][j];
      if (off < 1e-24) break;
      for (var p = 0; p < n; p++) {
        for (var q = p + 1; q < n; q++) {
          if (Math.abs(A[p][q]) < 1e-30) continue;
          var theta = (A[q][q] - A[p][p]) / (2 * A[p][q]);
          var t = (theta >= 0 ? 1 : -1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
          var c = 1 / Math.sqrt(t * t + 1);
          var s = t * c;
          for (k = 0; k < n; k++) {
            var akp = A[k][p];
            var akq = A[k][q];
            A[k][p] = c * akp - s * akq;
            A[k][q] = s * akp + c * akq;
          }
          for (k = 0; k < n; k++) {
            var apk = A[p][k];
            var aqk = A[q][k];
            A[p][k] = c * apk - s * aqk;
            A[q][k] = s * apk + c * aqk;
          }
          for (k = 0; k < n; k++) {
            var vkp = V[k][p];
            var vkq = V[k][q];
            V[k][p] = c * vkp - s * vkq;
            V[k][q] = s * vkp + c * vkq;
          }
        }
      }
    }
    var best = 0;
    for (i = 1; i < n; i++) if (A[i][i] < A[best][best]) best = i;
    return V.map(function (row) { return row[best]; });
  }

  // Ellipse passant au mieux par les points (5 suffisent ; davantage sont ajustés au mieux).
  // Renvoie { x, y, a, b, angle } (centre, demi-axes, inclinaison en radians), ou null
  // si les points ne dessinent pas une ellipse (alignés, ou formant une hyperbole).
  function fitEllipse(pts) {
    var n = pts.length;
    if (n < 5) return null;
    var mx = 0;
    var my = 0;
    var i;
    for (i = 0; i < n; i++) {
      mx += pts[i][0] / n;
      my += pts[i][1] / n;
    }
    var sc = 0;
    for (i = 0; i < n; i++) sc += Math.sqrt(Math.pow(pts[i][0] - mx, 2) + Math.pow(pts[i][1] - my, 2)) / n;
    if (!(sc > 1e-9)) return null;

    var S = [];
    for (i = 0; i < 6; i++) S.push([0, 0, 0, 0, 0, 0]);
    for (i = 0; i < n; i++) {
      var x = (pts[i][0] - mx) / sc;
      var y = (pts[i][1] - my) / sc;
      var r = [x * x, x * y, y * y, x, y, 1];
      for (var a = 0; a < 6; a++) for (var b = 0; b < 6; b++) S[a][b] += r[a] * r[b];
    }
    var v = smallestEigenvector(S);
    var A = v[0], B = v[1], C = v[2], D = v[3], E = v[4], F = v[5];
    var disc = B * B - 4 * A * C;
    if (!(disc < -1e-12)) return null;

    // Centre : là où le gradient de la conique s'annule.
    var x0 = (B * E - 2 * C * D) / (4 * A * C - B * B);
    var y0 = (B * D - 2 * A * E) / (4 * A * C - B * B);
    var F0 = A * x0 * x0 + B * x0 * y0 + C * y0 * y0 + D * x0 + E * y0 + F;
    var angle = 0.5 * Math.atan2(B, A - C);
    var cs = Math.cos(angle);
    var sn = Math.sin(angle);
    var Ap = A * cs * cs + B * cs * sn + C * sn * sn;
    var Cp = A * sn * sn - B * sn * cs + C * cs * cs;
    var ra = -F0 / Ap;
    var rb = -F0 / Cp;
    if (!(ra > 0 && rb > 0)) return null;
    return { x: mx + x0 * sc, y: my + y0 * sc, a: Math.sqrt(ra) * sc, b: Math.sqrt(rb) * sc, angle: angle };
  }

  function ellipsePoints(e, count) {
    var out = [];
    var cs = Math.cos(e.angle);
    var sn = Math.sin(e.angle);
    for (var i = 0; i < count; i++) {
      var t = (i / count) * Math.PI * 2;
      var u = e.a * Math.cos(t);
      var w = e.b * Math.sin(t);
      out.push([e.x + u * cs - w * sn, e.y + u * sn + w * cs]);
    }
    return out;
  }

  function dist(a, b) {
    return Math.sqrt((a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1]));
  }

  // Point d'un segment de Catmull-Rom centripète entre p1 et p2, pour u entre 0 et 1.
  function crPoint(p0, p1, p2, p3, u) {
    var t0 = 0;
    var t1 = t0 + Math.sqrt(dist(p0, p1)) + 1e-6;
    var t2 = t1 + Math.sqrt(dist(p1, p2)) + 1e-6;
    var t3 = t2 + Math.sqrt(dist(p2, p3)) + 1e-6;
    var t = t1 + (t2 - t1) * u;
    function mix(a, b, ta, tb) {
      var k = (t - ta) / (tb - ta);
      return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
    }
    var A1 = mix(p0, p1, t0, t1);
    var A2 = mix(p1, p2, t1, t2);
    var A3 = mix(p2, p3, t2, t3);
    var B1 = mix(A1, A2, t0, t2);
    var B2 = mix(A2, A3, t1, t3);
    return mix(B1, B2, t1, t2);
  }

  // Les quatre points qui encadrent le segment i → i+1.
  function controlPoints(pts, closed, i) {
    var n = pts.length;
    function at(k) {
      if (closed) return pts[(k + n) % n];
      if (k < 0) return [2 * pts[0][0] - pts[1][0], 2 * pts[0][1] - pts[1][1]];
      if (k >= n) return [2 * pts[n - 1][0] - pts[n - 2][0], 2 * pts[n - 1][1] - pts[n - 2][1]];
      return pts[k];
    }
    return [at(i - 1), at(i), at(i + 1), at(i + 2)];
  }

  // Courbe lisse passant par tous les points, échantillonnée en polyligne.
  function spline(pts, closed, perSegment) {
    var n = pts.length;
    if (n < 2) return pts.slice();
    var segments = closed ? n : n - 1;
    var out = [];
    for (var i = 0; i < segments; i++) {
      var c = controlPoints(pts, closed, i);
      for (var k = 0; k < perSegment; k++) out.push(crPoint(c[0], c[1], c[2], c[3], k / perSegment));
    }
    if (!closed) out.push(pts[n - 1].slice());
    return out;
  }

  // Points triés autour de leur centre, pour un contour de secours sans croisement.
  function aroundCentre(pts) {
    var mx = 0;
    var my = 0;
    for (var i = 0; i < pts.length; i++) {
      mx += pts[i][0] / pts.length;
      my += pts[i][1] / pts.length;
    }
    return pts.slice().sort(function (p, q) {
      return Math.atan2(p[1] - my, p[0] - mx) - Math.atan2(q[1] - my, q[0] - mx);
    });
  }

  // Contour à dessiner pour une forme courbe : { pts, closed, ellipse }, ou null si la forme
  // n'est pas courbe. "pts" est dans les mêmes coordonnées que les points donnés.
  function outline(tpl, pts) {
    if (!tpl || !tpl.curve) return null;
    if (tpl.curve === 'ellipse') {
      var e = fitEllipse(pts);
      if (e) return { pts: ellipsePoints(e, 72), closed: true, ellipse: e };
      return { pts: spline(aroundCentre(pts), true, 10), closed: true, ellipse: null };
    }
    return { pts: spline(pts, !!tpl.closed, 14), closed: !!tpl.closed, ellipse: null };
  }

  // Nouveau point à insérer après le point i : au milieu de la courbe jusqu'au suivant,
  // ou dans le prolongement pour le dernier point d'une courbe ouverte.
  function insertAfter(tpl, pts, i) {
    var n = pts.length;
    if (!tpl.closed && i >= n - 1) {
      var last = pts[n - 1];
      var prev = pts[n - 2];
      return [last[0] + (last[0] - prev[0]) * 0.5, last[1] + (last[1] - prev[1]) * 0.5];
    }
    var c = controlPoints(pts, !!tpl.closed, i);
    return crPoint(c[0], c[1], c[2], c[3], 0.5);
  }

  // Point situé à la fraction u (0 à 1) de la longueur d'une polyligne.
  function pointAlong(poly, closed, u) {
    var n = poly.length;
    if (!n) return null;
    var count = closed ? n : n - 1;
    var total = 0;
    var i;
    for (i = 0; i < count; i++) total += dist(poly[i], poly[(i + 1) % n]);
    // Contour fermé : on boucle. Courbe ouverte : 0 au début, 1 au bout.
    var frac = closed ? ((u % 1) + 1) % 1 : Math.min(1, Math.max(0, u));
    var target = frac * total;
    for (i = 0; i < count; i++) {
      var a = poly[i];
      var b = poly[(i + 1) % n];
      var d = dist(a, b);
      if (target <= d || i === count - 1) {
        var k = d > 0 ? Math.min(1, target / d) : 0;
        return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
      }
      target -= d;
    }
    return poly[n - 1].slice();
  }

  var CURVES = {
    fitEllipse: fitEllipse,
    ellipsePoints: ellipsePoints,
    spline: spline,
    outline: outline,
    insertAfter: insertAfter,
    pointAlong: pointAlong
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = CURVES;
  else root.CURVES = CURVES;
})(this);
