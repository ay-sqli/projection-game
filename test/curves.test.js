// Formes courbes : ellipse ajustée sur des points posés au bord, courbe lisse, insertion de point.
const test = require('node:test');
const assert = require('node:assert');
const CURVES = require('../public/curves.js');
const TEMPLATES = require('../public/templates.js');

function onEllipse(e, angles) {
  return angles.map((t) => {
    const u = e.a * Math.cos(t);
    const w = e.b * Math.sin(t);
    return [e.x + u * Math.cos(e.angle) - w * Math.sin(e.angle), e.y + u * Math.sin(e.angle) + w * Math.cos(e.angle)];
  });
}

const sameAngle = (a, b) => {
  const d = Math.abs(((a - b) % Math.PI) + Math.PI) % Math.PI;
  return Math.min(d, Math.PI - d);
};

test('retrouve une ellipse inclinée à partir de 5 points de son bord', () => {
  const truth = { x: 640, y: 360, a: 180, b: 70, angle: 0.5 };
  const fit = CURVES.fitEllipse(onEllipse(truth, [0.2, 1.4, 2.5, 3.9, 5.1]));
  assert.ok(fit, 'pas d\'ellipse');
  assert.ok(Math.hypot(fit.x - truth.x, fit.y - truth.y) < 0.01);
  // Les demi-axes peuvent être échangés si l'angle tourne d'un quart de tour.
  const swapped = Math.abs(fit.a - truth.b) < 0.01;
  assert.ok(swapped ? Math.abs(fit.b - truth.a) < 0.01 : Math.abs(fit.a - truth.a) < 0.01 && Math.abs(fit.b - truth.b) < 0.01);
  assert.ok(sameAngle(fit.angle + (swapped ? Math.PI / 2 : 0), truth.angle) < 1e-4);
});

test('un vrai cercle reste un cercle, même avec les points serrés d\'un côté', () => {
  const truth = { x: 0.5, y: 0.4, a: 0.1, b: 0.1, angle: 0 };
  const fit = CURVES.fitEllipse(onEllipse(truth, [0, 0.6, 1.3, 2.0, 2.9]));
  assert.ok(fit);
  assert.ok(Math.abs(fit.a - 0.1) < 1e-6 && Math.abs(fit.b - 0.1) < 1e-6);
});

test('des points qui ne forment pas une ellipse sont refusés', () => {
  assert.equal(CURVES.fitEllipse([[0, 0], [1, 1], [2, 2], [3, 3], [4, 4]]), null);
  // Deux branches d'hyperbole.
  assert.equal(CURVES.fitEllipse([[1, 1], [2, 0.5], [4, 0.25], [-1, -1], [-2, -0.5]]), null);
  assert.equal(CURVES.fitEllipse([[0, 0], [1, 0], [0, 1], [1, 1]]), null);
});

test('le gabarit Cercle par défaut donne une ellipse', () => {
  const o = CURVES.outline(TEMPLATES.cercle, TEMPLATES.cercle.points);
  assert.ok(o.ellipse, 'gabarit non elliptique');
  assert.equal(o.closed, true);
});

test('une ellipse impossible se dessine quand même, sans croisement', () => {
  const o = CURVES.outline(TEMPLATES.cercle, [[0, 0], [1, 1], [2, 2], [3, 3], [4, 4]]);
  assert.equal(o.ellipse, null);
  assert.ok(o.pts.length > 5);
});

test('la courbe passe par chacun de ses points', () => {
  const pts = [[0, 0], [10, 5], [20, -3], [35, 8]];
  const poly = CURVES.spline(pts, false, 10);
  for (const p of pts) assert.ok(poly.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 1e-6), 'point manquant ' + p);
  const closed = CURVES.spline(pts, true, 10);
  assert.equal(closed.length, 40);
});

test('un point ajouté se place sur la courbe, entre ses voisins', () => {
  const pts = TEMPLATES.courbe.points;
  const p = CURVES.insertAfter(TEMPLATES.courbe, pts, 1);
  const poly = CURVES.spline(pts, false, 200);
  const nearest = Math.min(...poly.map((q) => Math.hypot(q[0] - p[0], q[1] - p[1])));
  assert.ok(nearest < 1e-3, 'hors de la courbe : ' + nearest);
  assert.ok(p[0] > pts[1][0] && p[0] < pts[2][0]);
  // Après le dernier point d'une courbe ouverte : dans son prolongement.
  const end = CURVES.insertAfter(TEMPLATES.courbe, pts, pts.length - 1);
  assert.ok(end[0] > pts[pts.length - 1][0]);
});

test('la position le long du contour fait le tour complet', () => {
  const square = [[0, 0], [10, 0], [10, 10], [0, 10]];
  assert.deepEqual(CURVES.pointAlong(square, true, 0), [0, 0]);
  assert.deepEqual(CURVES.pointAlong(square, true, 0.5), [10, 10]);
  assert.deepEqual(CURVES.pointAlong(square, false, 1), [0, 10]);
});
