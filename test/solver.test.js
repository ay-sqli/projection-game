'use strict';

// Vérifie le solveur sur des scènes simulées : on choisit un projecteur et une boîte,
// on calcule où tombent les 7 sommets, puis on demande au solveur de retrouver le tout.

const test = require('node:test');
const assert = require('node:assert/strict');
const { calibrate, defaultLens, solveCorner, boxModel, rectModel, expSO3, mul3, apply3 } = require('../public/host/solver.js');

const W = 1280;
const H = 720;

function project(lens, R, t, X) {
  const c = apply3(R, X);
  const z = c[2] + t[2];
  return [(lens.f * (c[0] + t[0])) / z + lens.cx, (lens.f * (c[1] + t[1])) / z + lens.cy];
}

// Générateur pseudo-aléatoire reproductible, pour un bruit identique à chaque exécution.
function noiseSource(seed) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296 - 0.5;
  };
}

function makeBox(id, lens, dims, mirror, yaw, pitch, t, noise) {
  const R = mul3(expSO3([pitch, 0, 0]), expSO3([0, yaw, 0]));
  // Garde-fou : la scène doit respecter le gabarit, dont le point 0 est le coin commun
  // aux trois faces visibles (ses trois arêtes s'éloignent du projecteur).
  for (const axis of [[1, 0, 0], [0, 1, 0], [0, 0, mirror]]) {
    const d = apply3(R, axis);
    assert.ok(d[0] * t[0] + d[1] * t[1] + d[2] * t[2] > 0, 'scène de test irréaliste pour ' + id);
  }
  const pts = boxModel(dims, mirror).map((X) => {
    const p = project(lens, R, t, X);
    return noise ? [p[0] + noise() * 2, p[1] + noise() * 2] : p;
  });
  const hidden = project(lens, R, t, [dims.l, dims.h, dims.p * mirror]);
  return { box: { id, dims, pts }, hidden };
}

function predictHidden(calib, box) {
  const pose = calib.poses[box.id];
  return project(calib, pose.R, pose.t, [box.dims.l, box.dims.h, box.dims.p * pose.mirror]);
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

test('retrouve l\'objectif et la pose avec des points exacts', () => {
  const lens = { f: 1.6 * W, cx: W / 2, cy: 700 };
  const { box, hidden } = makeBox('a', lens, { l: 80, h: 25, p: 30 }, 1, -0.6, 0.4, [-20, 30, 220]);
  const calib = calibrate([box], W, H);
  assert.equal(calib.ok, true);
  assert.ok(calib.rms < 0.3, 'erreur de reprojection ' + calib.rms);
  assert.ok(Math.abs(calib.f / lens.f - 1) < 0.03, 'focale ' + calib.f + ' au lieu de ' + lens.f);
  assert.ok(Math.abs(calib.cy - lens.cy) < 20, 'centre vertical ' + calib.cy);
  assert.equal(calib.poses.a.mirror, 1);
  assert.ok(dist(predictHidden(calib, box), hidden) < 3, 'le sommet caché est mal prédit');
});

test('accepte une boîte vue dans l\'autre sens', () => {
  const lens = { f: 1.2 * W, cx: W / 2, cy: H / 2 };
  const { box, hidden } = makeBox('a', lens, { l: 60, h: 40, p: 35 }, -1, -2.3, 0.35, [15, -10, 180]);
  const calib = calibrate([box], W, H);
  assert.equal(calib.ok, true);
  assert.equal(calib.poses.a.mirror, -1);
  assert.ok(calib.rms < 0.3, 'erreur de reprojection ' + calib.rms);
  assert.ok(dist(predictHidden(calib, box), hidden) < 3);
});

test('reste stable avec des points posés à 1 pixel près', () => {
  const lens = { f: 1.35 * W, cx: W / 2, cy: 0.8 * H };
  const { box, hidden } = makeBox('a', lens, { l: 90, h: 20, p: 28 }, 1, -0.5, 0.3, [10, 20, 260], noiseSource(7));
  const calib = calibrate([box], W, H);
  assert.equal(calib.ok, true);
  assert.ok(calib.rms < 2, 'erreur de reprojection ' + calib.rms);
  assert.ok(dist(predictHidden(calib, box), hidden) < 12, 'sommet caché à ' + dist(predictHidden(calib, box), hidden));
});

test('une petite boîte lointaine n\'est pas retournée comme un gant', () => {
  // De loin la perspective est faible : seule la règle "le point 0 est le plus proche" tranche.
  const lens = { f: 1.3 * W, cx: W / 2, cy: H / 2 };
  for (const mirror of [1, -1]) {
    const { box, hidden } = makeBox('a', lens, { l: 40, h: 15, p: 20 }, mirror, mirror > 0 ? -0.55 : -2.4, 0.3, [5, 10, 420], noiseSource(11));
    const calib = calibrate([box], W, H);
    assert.equal(calib.ok, true);
    assert.equal(calib.poses.a.mirror, mirror);
    assert.ok(dist(predictHidden(calib, box), hidden) < 15, 'sommet caché à ' + dist(predictHidden(calib, box), hidden));
  }
});

test('deux boîtes affinent ensemble le même objectif, centre horizontal compris', () => {
  const lens = { f: 1.4 * W, cx: 700, cy: 650 };
  const a = makeBox('a', lens, { l: 80, h: 25, p: 30 }, 1, -0.6, 0.35, [-60, 40, 230]);
  // La seconde est vue par en dessous, comme une étagère en hauteur.
  const b = makeBox('b', lens, { l: 50, h: 120, p: 45 }, -1, 0.7, 2.75, [70, -20, 310]);
  const calib = calibrate([a.box, b.box], W, H);
  assert.equal(calib.ok, true);
  assert.ok(calib.rms < 0.5, 'erreur de reprojection ' + calib.rms);
  assert.ok(Math.abs(calib.f / lens.f - 1) < 0.03, 'focale ' + calib.f);
  assert.ok(Math.abs(calib.cx - lens.cx) < 15, 'centre horizontal ' + calib.cx);
  assert.ok(dist(predictHidden(calib, a.box), a.hidden) < 4);
  assert.ok(dist(predictHidden(calib, b.box), b.hidden) < 4);
});

test('ne plante pas sur le gabarit par défaut, pas encore calé', () => {
  // Les points du gabarit tel qu'il apparaît à l'ajout d'une boîte.
  const offsets = [[0, 0.02], [0, -0.16], [0.14, -0.08], [0.14, 0.1], [0, 0.18], [-0.14, 0.1], [-0.14, -0.08]];
  const box = { id: 'a', dims: { l: 60, h: 20, p: 25 }, pts: offsets.map((o) => [(0.5 + o[0]) * W, (0.5 + o[1]) * H]) };
  const calib = calibrate([box], W, H);
  assert.equal(typeof calib.ok, 'boolean');
  if (calib.ok) assert.ok(Number.isFinite(calib.rms));
});

test('un point mal posé donne un grand écart, pas une absence de solution', () => {
  const lens = { f: 1.3 * W, cx: W / 2, cy: H / 2 };
  const { box } = makeBox('a', lens, { l: 80, h: 25, p: 30 }, 1, -0.6, 0.4, [-20, 30, 220]);
  box.pts[3] = [box.pts[3][0] + 60, box.pts[3][1] - 45];
  const calib = calibrate([box], W, H);
  assert.equal(calib.ok, true);
  assert.ok(calib.rms > 5, 'écart ' + calib.rms);
});

test('sans boîte, pas de calibration', () => {
  assert.deepEqual(calibrate([], W, H), { ok: false, reason: 'no-object' });
});

test('le calcul est assez rapide pour suivre le doigt', () => {
  const lens = { f: 1.4 * W, cx: W / 2, cy: 650 };
  const a = makeBox('a', lens, { l: 80, h: 25, p: 30 }, 1, -0.6, 0.35, [-60, 40, 230], noiseSource(3));
  const b = makeBox('b', lens, { l: 50, h: 120, p: 45 }, -1, 0.7, 2.75, [70, -20, 310], noiseSource(5));
  const start = process.hrtime.bigint();
  calibrate([a.box, b.box], W, H);
  const ms = Number(process.hrtime.bigint() - start) / 1e6;
  console.log('    calibration de deux boîtes : ' + ms.toFixed(1) + ' ms');
  assert.ok(ms < 400, ms + ' ms');
});

// ---------- surfaces et coins ----------

function makeRect(id, lens, dims, yaw, pitch, t, noise) {
  const R = mul3(expSO3([pitch, 0, 0]), expSO3([0, yaw, 0]));
  const pts = rectModel(dims).map((X) => {
    const p = project(lens, R, t, X);
    return noise ? [p[0] + noise() * 2, p[1] + noise() * 2] : p;
  });
  return { box: { id, type: 'surface', dims, pts }, R, t };
}

test('une boîte et un tableau mesuré calibrent ensemble l\'objectif', () => {
  const lens = { f: 1.45 * W, cx: 660, cy: 600 };
  const a = makeBox('a', lens, { l: 80, h: 25, p: 30 }, 1, -0.6, 0.35, [-60, 40, 230]);
  const r = makeRect('r', lens, { l: 90, h: 60 }, 0.4, -0.15, [20, -50, 280]);
  const calib = calibrate([a.box, r.box], W, H);
  assert.equal(calib.ok, true);
  assert.equal(calib.lensSource, 'measured');
  assert.ok(Math.abs(calib.f / lens.f - 1) < 0.03, 'focale ' + calib.f);
  assert.equal(calib.poses.r.type, 'surface');
  assert.ok(calib.poses.r.rms < 0.5, 'écart du tableau ' + calib.poses.r.rms);
  const t = calib.poses.r.t;
  assert.ok(Math.hypot(t[0] - 20, t[1] + 50, t[2] - 280) < 6, 'position du tableau ' + t.map((v) => v.toFixed(1)));
});

test('un tableau mesuré seul suffit à estimer l\'objectif', () => {
  const lens = { f: 1.5 * W, cx: W / 2, cy: 0.6 * H };
  const r = makeRect('r', lens, { l: 120, h: 80 }, 0.5, -0.3, [-30, -20, 260]);
  const calib = calibrate([r.box], W, H);
  assert.equal(calib.ok, true);
  assert.ok(calib.rms < 1, 'écart ' + calib.rms);
  console.log('    tableau seul : focale estimée ' + (calib.f / lens.f * 100).toFixed(1) + ' % de la vraie');
  assert.ok(Math.abs(calib.f / lens.f - 1) < 0.15, 'focale ' + calib.f);
});

// Une chambre : y vers le haut, coin au sol à l'origine, murs le long de +X et +Z.
// Le projecteur est dans la pièce et regarde le point visé.
function cameraLookingAt(C, target) {
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const norm = (v) => { const n = Math.hypot(...v); return v.map((c) => c / n); };
  const crossV = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const F = norm(sub(target, C));
  const right = norm(crossV(F, [0, 1, 0]));
  const down = crossV(F, right);
  const R = [...right, ...down, ...F]; // monde → projecteur (x à droite, y en bas, z devant)
  const t = apply3(R, C).map((v) => -v);
  return { R, t, toCam: (X) => apply3(R, X).map((v, i) => v + t[i]) };
}

function cornerScene(lens, C, vertex, ends, noise) {
  const cam = cameraLookingAt(C, vertex);
  const proj = (X) => {
    const c = cam.toCam(X);
    const p = [(lens.f * c[0]) / c[2] + lens.cx, (lens.f * c[1]) / c[2] + lens.cy];
    return noise ? [p[0] + noise() * 2, p[1] + noise() * 2] : p;
  };
  const pts = [vertex, ...ends].map(proj);
  const dirs = ends.map((E) => {
    const d = apply3(cam.R, [E[0] - vertex[0], E[1] - vertex[1], E[2] - vertex[2]]);
    const n = Math.hypot(...d);
    return d.map((c) => c / n);
  });
  return { pts, dirs, vertexCam: cam.toCam(vertex) };
}

const column = (R, j) => [R[j], R[3 + j], R[6 + j]];
const angleDeg = (a, b) => (Math.acos(Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) * 180) / Math.PI;

test('un coin au sol est retrouvé, sans mesure', () => {
  const lens = { f: 1.3 * W, cx: W / 2, cy: 0.6 * H };
  const scene = cornerScene(lens, [190, 130, 240], [0, 0, 0], [[0, 70, 0], [70, 0, 0], [0, 0, 70]]);
  const pose = solveCorner(scene.pts, lens);
  assert.ok(pose, 'coin non résolu');
  assert.equal(pose.floor, true);
  assert.equal(pose.distanceMeasured, false);
  for (let i = 0; i < 3; i++) assert.ok(angleDeg(column(pose.R, i), scene.dirs[i]) < 0.2, 'arête ' + i);
});

test('avec la distance mesurée, le sommet est à la bonne place', () => {
  const lens = { f: 1.3 * W, cx: W / 2, cy: 0.6 * H };
  const scene = cornerScene(lens, [190, 130, 240], [0, 0, 0], [[0, 70, 0], [70, 0, 0], [0, 0, 70]]);
  const distance = Math.hypot(...scene.vertexCam);
  const pose = solveCorner(scene.pts, lens, distance);
  assert.equal(pose.distanceMeasured, true);
  assert.ok(Math.hypot(...pose.t.map((v, i) => v - scene.vertexCam[i])) < 0.5);
});

test('un coin au plafond est reconnu comme tel', () => {
  const lens = { f: 1.3 * W, cx: W / 2, cy: 0.5 * H };
  const top = [0, 250, 0];
  const scene = cornerScene(lens, [200, 120, 230], top, [[0, 180, 0], [70, 250, 0], [0, 250, 70]]);
  const pose = solveCorner(scene.pts, lens);
  assert.ok(pose, 'coin non résolu');
  assert.equal(pose.floor, false);
  for (let i = 0; i < 3; i++) assert.ok(angleDeg(column(pose.R, i), scene.dirs[i]) < 0.2, 'arête ' + i);
});

test('un coin posé à 1 pixel près reste juste à quelques degrés', () => {
  const lens = { f: 1.3 * W, cx: W / 2, cy: 0.6 * H };
  const scene = cornerScene(lens, [190, 130, 240], [0, 0, 0], [[0, 90, 0], [90, 0, 0], [0, 0, 90]], noiseSource(13));
  const pose = solveCorner(scene.pts, lens);
  assert.ok(pose, 'coin non résolu');
  for (let i = 0; i < 3; i++) {
    const err = angleDeg(column(pose.R, i), scene.dirs[i]);
    assert.ok(err < 4, 'arête ' + i + ' à ' + err.toFixed(2) + '°');
  }
});

test('un coin se cale aussi avec l\'objectif supposé', () => {
  const lens = defaultLens(W, H);
  assert.equal(lens.lensSource, 'default');
  const scene = cornerScene(lens, [190, 130, 240], [0, 0, 0], [[0, 70, 0], [70, 0, 0], [0, 0, 70]]);
  const pose = solveCorner(scene.pts, lens);
  assert.ok(pose && pose.floor);
});

test('trois points alignés ou confondus ne font pas planter le calcul du coin', () => {
  const lens = defaultLens(W, H);
  assert.equal(solveCorner([[600, 400], [600, 400], [500, 450], [700, 450]], lens), null);
  const flat = solveCorner([[600, 400], [700, 400], [500, 400], [800, 400]], lens);
  assert.ok(flat === null || typeof flat.floor === 'boolean');
});
