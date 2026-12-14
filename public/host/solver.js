// Utilisé par le serveur du PC et, sans PC, par la page du projecteur (navigateur).
(function (root) {
'use strict';

// Calibration 3D du projecteur.
//
// Entrée : des boîtes dont on connaît les dimensions réelles (cm) et dont les 7 sommets
// visibles ont été posés à la main sur l'image projetée (pixels).
// Sortie : l'objectif du projecteur (focale f, centre optique cx, cy) et, pour chaque boîte,
// sa position et son orientation par rapport au projecteur.
//
// Le projecteur est traité comme une caméra à l'envers. Repère du projecteur :
// x vers la droite, y vers le bas, z vers l'avant. Un point (X, Y, Z) tombe sur le pixel
// u = f·X/Z + cx, v = f·Y/Z + cy.

// ---------- algèbre 3×3 (tableaux de 9 valeurs, ligne par ligne) ----------

const mul3 = (A, B) => {
  const C = new Array(9);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) C[i * 3 + j] = A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j];
  }
  return C;
};
const det3 = (M) =>
  M[0] * (M[4] * M[8] - M[5] * M[7]) - M[1] * (M[3] * M[8] - M[5] * M[6]) + M[2] * (M[3] * M[7] - M[4] * M[6]);
const tr3 = (M) => [M[0], M[3], M[6], M[1], M[4], M[7], M[2], M[5], M[8]];
const apply3 = (M, v) => [
  M[0] * v[0] + M[1] * v[1] + M[2] * v[2],
  M[3] * v[0] + M[4] * v[1] + M[5] * v[2],
  M[6] * v[0] + M[7] * v[1] + M[8] * v[2]
];
function inv3(M) {
  const d = det3(M);
  if (Math.abs(d) < 1e-14) return null;
  const k = 1 / d;
  return [
    (M[4] * M[8] - M[5] * M[7]) * k, (M[2] * M[7] - M[1] * M[8]) * k, (M[1] * M[5] - M[2] * M[4]) * k,
    (M[5] * M[6] - M[3] * M[8]) * k, (M[0] * M[8] - M[2] * M[6]) * k, (M[2] * M[3] - M[0] * M[5]) * k,
    (M[3] * M[7] - M[4] * M[6]) * k, (M[1] * M[6] - M[0] * M[7]) * k, (M[0] * M[4] - M[1] * M[3]) * k
  ];
}

// Rotation d'axe w/|w| et d'angle |w| (formule de Rodrigues).
function expSO3(w) {
  const th = Math.hypot(w[0], w[1], w[2]);
  if (th < 1e-12) return [1, -w[2], w[1], w[2], 1, -w[0], -w[1], w[0], 1];
  const x = w[0] / th, y = w[1] / th, z = w[2] / th;
  const c = Math.cos(th), s = Math.sin(th), C = 1 - c;
  return [
    c + x * x * C, x * y * C - z * s, x * z * C + y * s,
    y * x * C + z * s, c + y * y * C, y * z * C - x * s,
    z * x * C - y * s, z * y * C + x * s, c + z * z * C
  ];
}

// Rotation la plus proche d'une matrice de déterminant positif (itération de Newton).
function nearestRotation(G) {
  let R = G;
  for (let i = 0; i < 40; i++) {
    const inv = inv3(R);
    if (!inv) return null;
    const it = tr3(inv);
    let diff = 0;
    const next = R.map((v, k) => {
      const n = 0.5 * (v + it[k]);
      diff = Math.max(diff, Math.abs(n - v));
      return n;
    });
    R = next;
    if (diff < 1e-13) break;
  }
  return R;
}

// ---------- algèbre générale ----------

// Résout A·x = b par élimination de Gauss avec pivot partiel. Renvoie null si A est singulière.
function solveLinear(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
    if (Math.abs(M[piv][col]) < 1e-300) return null;
    [M[col], M[piv]] = [M[piv], M[col]];
    for (let r = col + 1; r < n; r++) {
      const k = M[r][col] / M[col][col];
      if (!k) continue;
      for (let c = col; c <= n; c++) M[r][c] -= k * M[col][c];
    }
  }
  const x = new Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r][n];
    for (let c = r + 1; c < n; c++) s -= M[r][c] * x[c];
    x[r] = s / M[r][r];
  }
  return x.every(Number.isFinite) ? x : null;
}

// Vecteur propre associé à la plus petite valeur propre d'une matrice symétrique (méthode de Jacobi).
function smallestEigenvector(S) {
  const n = S.length;
  const A = S.map((r) => r.slice());
  const V = A.map((_, i) => A.map((__, j) => (i === j ? 1 : 0)));
  let scale = 0;
  for (let i = 0; i < n; i++) scale += A[i][i] * A[i][i];
  for (let sweep = 0; sweep < 80; sweep++) {
    let off = 0;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) off += A[p][q] * A[p][q];
    if (off <= 1e-26 * scale) break;
    for (let p = 0; p < n - 1; p++) {
      for (let q = p + 1; q < n; q++) {
        if (A[p][q] === 0) continue;
        const theta = (A[q][q] - A[p][p]) / (2 * A[p][q]);
        const t = (theta >= 0 ? 1 : -1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1);
        const s = t * c;
        for (let k = 0; k < n; k++) {
          const akp = A[k][p], akq = A[k][q];
          A[k][p] = c * akp - s * akq;
          A[k][q] = s * akp + c * akq;
        }
        for (let k = 0; k < n; k++) {
          const apk = A[p][k], aqk = A[q][k];
          A[p][k] = c * apk - s * aqk;
          A[q][k] = s * apk + c * aqk;
        }
        for (let k = 0; k < n; k++) {
          const vkp = V[k][p], vkq = V[k][q];
          V[k][p] = c * vkp - s * vkq;
          V[k][q] = s * vkp + c * vkq;
        }
      }
    }
  }
  let best = 0;
  for (let i = 1; i < n; i++) if (A[i][i] < A[best][best]) best = i;
  return V.map((row) => row[best]);
}

// Moindres carrés non linéaires (Levenberg-Marquardt, dérivées numériques).
function levenbergMarquardt(fn, x0, maxIter = 80) {
  let x = x0.slice();
  let r = fn(x);
  let cost = r.reduce((s, v) => s + v * v, 0);
  let lambda = 1e-3;
  const n = x.length;
  for (let iter = 0; iter < maxIter; iter++) {
    const m = r.length;
    const J = Array.from({ length: m }, () => new Array(n));
    for (let j = 0; j < n; j++) {
      const keep = x[j];
      const h = 1e-6 * Math.max(1, Math.abs(keep));
      x[j] = keep + h;
      const r2 = fn(x);
      x[j] = keep;
      for (let i = 0; i < m; i++) J[i][j] = (r2[i] - r[i]) / h;
    }
    const A = Array.from({ length: n }, () => new Array(n).fill(0));
    const g = new Array(n).fill(0);
    for (let i = 0; i < m; i++) {
      const row = J[i];
      for (let a = 0; a < n; a++) {
        g[a] += row[a] * r[i];
        for (let b = a; b < n; b++) A[a][b] += row[a] * row[b];
      }
    }
    for (let a = 0; a < n; a++) for (let b = 0; b < a; b++) A[a][b] = A[b][a];

    let improved = false;
    let done = false;
    for (let attempt = 0; attempt < 10; attempt++) {
      const Al = A.map((row, a) => row.map((v, b) => (a === b ? v * (1 + lambda) + 1e-12 : v)));
      const step = solveLinear(Al, g.map((v) => -v));
      if (step) {
        const xn = x.map((v, i) => v + step[i]);
        const rn = fn(xn);
        const cn = rn.reduce((s, v) => s + v * v, 0);
        if (Number.isFinite(cn) && cn < cost) {
          done = cost - cn < 1e-12 * (1 + cost);
          x = xn;
          r = rn;
          cost = cn;
          lambda = Math.max(lambda / 5, 1e-10);
          improved = true;
          break;
        }
      }
      lambda *= 5;
    }
    if (!improved || done) break;
  }
  return { x, cost };
}

// ---------- modèle de la boîte ----------

// Sommets de la boîte dans son propre repère, dans l'ordre des points du gabarit :
// le point 0 est le coin le plus proche ; L suit l'arête 0→2, H l'arête 0→4, P l'arête 0→6.
// "mirror" (±1) retourne l'axe P : selon le côté d'où l'on voit la boîte, les points
// tournent dans un sens ou dans l'autre.
function boxModel(dims, mirror) {
  const l = dims.l, h = dims.h, p = dims.p * mirror;
  return [[0, 0, 0], [l, 0, p], [l, 0, 0], [l, h, 0], [0, h, 0], [0, h, p], [0, 0, p]];
}

// ---------- estimation ----------

// Pose approchée par résolution linéaire, pour un objectif supposé connu.
// "obs" est en coordonnées normalisées : ((u − cx)/f, (v − cy)/f).
function linearPose(model, obs) {
  const n = model.length;
  const c = [0, 0, 0];
  for (const X of model) for (let k = 0; k < 3; k++) c[k] += X[k] / n;
  let scale = 0;
  for (const X of model) scale += Math.hypot(X[0] - c[0], X[1] - c[1], X[2] - c[2]) / n;
  if (!(scale > 1e-9)) return null;

  const S = Array.from({ length: 12 }, () => new Array(12).fill(0));
  const add = (row) => {
    for (let a = 0; a < 12; a++) {
      if (!row[a]) continue;
      for (let b = 0; b < 12; b++) S[a][b] += row[a] * row[b];
    }
  };
  const homog = model.map((X) => [(X[0] - c[0]) / scale, (X[1] - c[1]) / scale, (X[2] - c[2]) / scale, 1]);
  for (let i = 0; i < n; i++) {
    const Xh = homog[i];
    const [x, y] = obs[i];
    add([-Xh[0], -Xh[1], -Xh[2], -1, 0, 0, 0, 0, x * Xh[0], x * Xh[1], x * Xh[2], x]);
    add([0, 0, 0, 0, -Xh[0], -Xh[1], -Xh[2], -1, y * Xh[0], y * Xh[1], y * Xh[2], y]);
  }
  let v = smallestEigenvector(S);

  // Les points doivent être devant le projecteur.
  let depth = 0;
  for (const Xh of homog) depth += v[8] * Xh[0] + v[9] * Xh[1] + v[10] * Xh[2] + v[11];
  if (depth < 0) v = v.map((a) => -a);

  const G = [v[0], v[1], v[2], v[4], v[5], v[6], v[8], v[9], v[10]];
  const k = (Math.hypot(G[0], G[1], G[2]) + Math.hypot(G[3], G[4], G[5]) + Math.hypot(G[6], G[7], G[8])) / 3;
  if (!(k > 1e-12)) return null;
  const Gn = G.map((a) => a / k);
  if (det3(Gn) <= 1e-6) return null; // forme vue "en miroir" : ce sens-là ne convient pas
  const R = nearestRotation(Gn);
  if (!R) return null;
  const Rc = apply3(R, c);
  const t = [(scale * v[3]) / k - Rc[0], (scale * v[7]) / k - Rc[1], (scale * v[11]) / k - Rc[2]];
  return { R, t };
}

const BEHIND = 1e4; // pénalité quand un point passe derrière le projecteur

function reprojectionResiduals(out, model, obs, R, t, f, cx, cy) {
  for (let i = 0; i < model.length; i++) {
    const X = apply3(R, model[i]);
    const z = X[2] + t[2];
    if (z < 1e-3) {
      out.push(BEHIND, BEHIND);
      continue;
    }
    out.push((f * (X[0] + t[0])) / z + cx - obs[i][0], (f * (X[1] + t[1])) / z + cy - obs[i][1]);
  }
}

// Affine une pose par moindres carrés, l'objectif étant fixé.
function refinePose(model, pts, start, f, cx, cy) {
  const fit = levenbergMarquardt((x) => {
    const out = [];
    reprojectionResiduals(out, model, pts, mul3(expSO3(x), start.R), [x[3], x[4], x[5]], f, cx, cy);
    return out;
  }, [0, 0, 0, start.t[0], start.t[1], start.t[2]], 40);
  return { R: mul3(expSO3(fit.x), start.R), t: [fit.x[3], fit.x[4], fit.x[5]], cost: fit.cost };
}

// ---------- surfaces : rectangles réels de dimensions connues ----------

// Coins du rectangle dans son plan, dans l'ordre des points du gabarit Surface :
// haut-gauche, haut-droite, bas-droite, bas-gauche. L = largeur (arête 0→1), H = hauteur (arête 0→3).
function rectModel(dims) {
  return [[0, 0, 0], [dims.l, 0, 0], [dims.l, dims.h, 0], [0, dims.h, 0]];
}

// Pose approchée d'un objet plat, tirée de l'homographie entre son plan et l'image.
// "obs" est en coordonnées normalisées : ((u − cx)/f, (v − cy)/f).
function planarPose(model, obs) {
  const n = model.length;
  let cX = 0;
  let cY = 0;
  for (const X of model) {
    cX += X[0] / n;
    cY += X[1] / n;
  }
  let s = 0;
  for (const X of model) s += Math.hypot(X[0] - cX, X[1] - cY) / n;
  if (!(s > 1e-9)) return null;

  const S = Array.from({ length: 9 }, () => new Array(9).fill(0));
  const add = (row) => {
    for (let a = 0; a < 9; a++) {
      if (!row[a]) continue;
      for (let b = 0; b < 9; b++) S[a][b] += row[a] * row[b];
    }
  };
  for (let i = 0; i < n; i++) {
    const X = (model[i][0] - cX) / s;
    const Y = (model[i][1] - cY) / s;
    const [x, y] = obs[i];
    add([X, Y, 1, 0, 0, 0, -x * X, -x * Y, -x]);
    add([0, 0, 0, X, Y, 1, -y * X, -y * Y, -y]);
  }
  // Retour aux coordonnées du modèle : H = Hn · T, T centrant et réduisant le modèle.
  const Hm = mul3(smallestEigenvector(S), [1 / s, 0, -cX / s, 0, 1 / s, -cY / s, 0, 0, 1]);
  const c1 = [Hm[0], Hm[3], Hm[6]];
  const c2 = [Hm[1], Hm[4], Hm[7]];
  const c3 = [Hm[2], Hm[5], Hm[8]];
  let k = 2 / (Math.hypot(c1[0], c1[1], c1[2]) + Math.hypot(c2[0], c2[1], c2[2]));
  if (!Number.isFinite(k)) return null;
  if (c3[2] * k < 0) k = -k; // le plan doit être devant le projecteur
  const r1 = c1.map((v) => v * k);
  const r2 = c2.map((v) => v * k);
  const r3 = cross(r1, r2);
  const R = nearestRotation([r1[0], r2[0], r3[0], r1[1], r2[1], r3[1], r1[2], r2[2], r3[2]]);
  return R ? { R, t: c3.map((v) => v * k) } : null;
}

// ---------- pose initiale d'un objet mesuré ----------

// Boîte : on essaie les deux sens (mirror ±1). Surface : un seul sens suffit, un rectangle
// vu de dos donnant l'ordre inverse des points.
function initPose(obj, f, cx, cy) {
  const obs = obj.pts.map((p) => [(p[0] - cx) / f, (p[1] - cy) / f]);
  if (obj.type === 'surface') {
    const model = rectModel(obj.dims);
    const lin = planarPose(model, obs);
    if (!lin) return null;
    const fit = refinePose(model, obj.pts, lin, f, cx, cy);
    return { mirror: 1, model, R: fit.R, t: fit.t, cost: fit.cost };
  }
  let best = null;
  for (const mirror of [1, -1]) {
    const model = boxModel(obj.dims, mirror);
    const lin = linearPose(model, obs);
    if (!lin) continue;
    const { R, t, cost } = refinePose(model, obj.pts, lin, f, cx, cy);
    // Par construction du gabarit, le point 0 est le coin où se rejoignent les trois faces
    // visibles : ses trois arêtes s'éloignent donc du projecteur. De loin, une boîte
    // "retournée comme un gant" donne presque la même image ; à écart comparable, on garde
    // la solution qui respecte cette règle.
    const away = (x, y, z) => x * t[0] + y * t[1] + z * t[2] > 0;
    const convex =
      away(R[0], R[3], R[6]) && away(R[1], R[4], R[7]) && away(R[2] * mirror, R[5] * mirror, R[8] * mirror);
    const score = convex ? cost : cost * 4 + 2 * model.length;
    if (!best || score < best.score) best = { mirror, model, R, t, cost, score };
  }
  return best;
}

// Rapport de projection (distance / largeur d'image) typique d'un mini-projecteur.
// Sert de valeur de rappel quand les points ne suffisent pas à fixer la focale,
// et d'objectif supposé quand rien n'est mesuré.
const TYPICAL_THROW = 1.3;
const PRIOR_FOCAL = 2; // pixels de pénalité par facteur e d'écart sur la focale
const PRIOR_CENTER = 2; // pixels de pénalité par image entière d'écart du centre optique

// Ajuste ensemble l'objectif et les poses de tous les objets mesurés.
function jointRefine(objects, inits, f0, cy0, W, H) {
  const freeCx = objects.length >= 2; // un seul objet ne suffit pas à situer le centre horizontal
  const x0 = [Math.log(f0 / W)];
  if (freeCx) x0.push(0.5);
  x0.push(cy0 / H);
  const base = x0.length;
  for (const init of inits) x0.push(0, 0, 0, init.t[0], init.t[1], init.t[2]);

  const unpack = (x) => {
    let k = 1;
    const cx = freeCx ? W * x[k++] : W / 2;
    const cy = H * x[k++];
    return { f: W * Math.exp(x[0]), cx, cy };
  };
  const poseOf = (x, i) => {
    const o = base + i * 6;
    return { R: mul3(expSO3([x[o], x[o + 1], x[o + 2]]), inits[i].R), t: [x[o + 3], x[o + 4], x[o + 5]] };
  };

  const fit = levenbergMarquardt((x) => {
    const { f, cx, cy } = unpack(x);
    const out = [];
    for (let i = 0; i < objects.length; i++) {
      const pose = poseOf(x, i);
      reprojectionResiduals(out, inits[i].model, objects[i].pts, pose.R, pose.t, f, cx, cy);
    }
    out.push(PRIOR_FOCAL * (x[0] - Math.log(TYPICAL_THROW)));
    out.push(PRIOR_CENTER * (cy / H - 0.5));
    if (freeCx) out.push(4 * PRIOR_CENTER * (cx / W - 0.5));
    return out;
  }, x0, 100);

  const lens = unpack(fit.x);
  const result = { cost: fit.cost, ...lens, poses: {} };
  let sum = 0;
  let count = 0;
  for (let i = 0; i < objects.length; i++) {
    const pose = poseOf(fit.x, i);
    const res = [];
    reprojectionResiduals(res, inits[i].model, objects[i].pts, pose.R, pose.t, lens.f, lens.cx, lens.cy);
    const sq = res.reduce((s, v) => s + v * v, 0);
    sum += sq;
    count += res.length / 2;
    result.poses[objects[i].id] = {
      type: objects[i].type || 'boite',
      R: pose.R,
      t: pose.t,
      mirror: inits[i].mirror,
      rms: Math.sqrt(sq / (res.length / 2))
    };
  }
  result.rms = Math.sqrt(sum / count);
  return result;
}

// objects : objets mesurés, [{ id, type: 'boite' | 'surface', dims, pts }]
//   boîte : dims { l, h, p } en cm et 7 points ; surface : dims { l, h } en cm et 4 points.
// W, H : taille de l'image projetée en pixels.
function calibrate(objects, W, H) {
  if (!objects.length) return { ok: false, reason: 'no-object' };
  let best = null;
  // Plusieurs points de départ : la focale et le décalage vertical de l'objectif sont inconnus.
  for (const throwRatio of [0.8, 1.1, 1.4, 1.9, 2.6]) {
    for (const cyRatio of [0.5, 0.95, 0.05]) {
      const f0 = throwRatio * W;
      const cy0 = cyRatio * H;
      const inits = objects.map((o) => initPose(o, f0, W / 2, cy0));
      if (inits.some((i) => !i)) continue;
      const sol = jointRefine(objects, inits, f0, cy0, W, H);
      const sane = Number.isFinite(sol.cost) && sol.f > 0.2 * W && sol.f < 8 * W && sol.cost < BEHIND * BEHIND;
      if (sane && (!best || sol.cost < best.cost)) best = sol;
    }
  }
  if (!best) return { ok: false, reason: 'no-solution' };
  return {
    ok: true,
    lensSource: 'measured',
    w: W,
    h: H,
    f: best.f,
    cx: best.cx,
    cy: best.cy,
    throwRatio: best.f / W,
    rms: best.rms,
    poses: best.poses
  };
}

// Objectif supposé, quand aucun objet n'est mesuré : de quoi caler des coins de façon approchée.
function defaultLens(W, H) {
  return {
    ok: true,
    lensSource: 'default',
    w: W,
    h: H,
    f: TYPICAL_THROW * W,
    cx: W / 2,
    cy: H / 2,
    throwRatio: TYPICAL_THROW,
    poses: {}
  };
}

// ---------- coins de pièce ----------

const DEFAULT_CORNER_DISTANCE = 250; // cm, distance supposée du projecteur au sommet

function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function normalize(v) {
  const n = Math.hypot(v[0], v[1], v[2]);
  return n > 1e-12 ? [v[0] / n, v[1] / n, v[2] / n] : null;
}

// Coin intérieur d'une pièce : trois plans perpendiculaires (deux murs et le sol ou le plafond).
// pts : 4 points en pixels. Point 0 : le sommet. Point 1 : sur l'arête verticale.
// Points 2 et 3 : sur les deux autres arêtes. lens : { f, cx, cy }.
// distance : distance réelle du projecteur au sommet en cm (facultative, elle fixe l'échelle).
//
// Chaque arête vue à l'image définit un plan passant par le projecteur ; on cherche trois
// directions perpendiculaires, chacune dans son plan. Avec la direction d1 paramétrée par
// un angle dans le premier plan, d2 et d3 en découlent : il reste une équation à une inconnue.
function solveCorner(pts, lens, distance) {
  const ray = (p) => [(p[0] - lens.cx) / lens.f, (p[1] - lens.cy) / lens.f, 1];
  const v0 = ray(pts[0]);
  const normals = [1, 2, 3].map((i) => normalize(cross(v0, ray(pts[i]))));
  if (normals.some((n) => !n)) return null; // un point posé sur le sommet
  const e1 = normalize(v0);
  const e2 = normalize(cross(normals[0], e1));

  const dirsAt = (a) => {
    const d1 = [0, 1, 2].map((k) => Math.cos(a) * e1[k] + Math.sin(a) * e2[k]);
    const d2 = normalize(cross(d1, normals[1]));
    if (!d2) return null;
    return [d1, d2, normalize(cross(d1, d2))];
  };
  const g = (a) => {
    const d = dirsAt(a);
    return d && d[2] ? dot(normals[2], d[2]) : NaN;
  };

  // g est périodique de période π : on cherche ses zéros sur [0, π).
  const roots = [];
  const N = 720;
  let a0 = 0;
  let g0 = g(0);
  for (let k = 1; k <= N; k++) {
    const a1 = (Math.PI * k) / N;
    const g1 = g(a1);
    if (Number.isFinite(g0) && Number.isFinite(g1) && g0 * g1 <= 0 && g0 !== g1) {
      let lo = a0;
      let hi = a1;
      let glo = g0;
      for (let it = 0; it < 60; it++) {
        const mid = (lo + hi) / 2;
        const gm = g(mid);
        if (!Number.isFinite(gm)) break;
        if (glo * gm <= 0) hi = mid;
        else {
          lo = mid;
          glo = gm;
        }
      }
      const root = (lo + hi) / 2;
      if (Math.abs(g(root)) < 1e-6) roots.push(root); // écarte les sauts de signe sans zéro
    }
    a0 = a1;
    g0 = g1;
  }

  let best = null;
  for (const root of roots) {
    const dirs = dirsAt(root);
    if (!dirs || !dirs[2]) continue;
    // Sens de chaque arête : en partant du sommet, elle doit aller vers le point posé.
    for (let i = 0; i < 3; i++) {
      const d = dirs[i];
      const target = ray(pts[i + 1]);
      const P = [v0[0] + 1e-3 * d[0], v0[1] + 1e-3 * d[1], v0[2] + 1e-3 * d[2]];
      const img = [P[0] / P[2] - v0[0], P[1] / P[2] - v0[1]];
      if (img[0] * (target[0] - v0[0]) + img[1] * (target[1] - v0[1]) < 0) dirs[i] = [-d[0], -d[1], -d[2]];
    }
    // Coin intérieur : le projecteur est dans la pièce, du côté où partent les trois arêtes.
    // L'autre solution, presque identique à l'image, serait l'angle saillant d'un meuble.
    const margin = Math.min(...dirs.map((d) => -dot(e1, d)));
    if (margin > 0 && (!best || margin > best.margin)) best = { dirs, margin };
  }
  if (!best) return null;

  const measured = Number.isFinite(distance) && distance > 0;
  const dist = measured ? distance : DEFAULT_CORNER_DISTANCE;
  const [d1, d2, d3] = best.dirs;
  return {
    type: 'coin',
    // Repère du coin : x le long de l'arête verticale, y et z le long des deux autres.
    R: [d1[0], d2[0], d3[0], d1[1], d2[1], d3[1], d1[2], d2[2], d3[2]],
    t: e1.map((c) => c * dist),
    mirror: 1,
    floor: d1[1] < 0, // l'arête verticale monte depuis le sommet : coin au sol
    distance: dist,
    distanceMeasured: measured
  };
}

const SOLVER = { calibrate, defaultLens, solveCorner, boxModel, rectModel, expSO3, mul3, apply3 };
if (typeof module !== 'undefined' && module.exports) module.exports = SOLVER;
else root.SOLVER = SOLVER;
})(this);
