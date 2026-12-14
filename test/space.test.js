'use strict';
// Tests de la vue 3D immersive : murs en 3D tirés des cadres, projection vue depuis l'œil.
const test = require('node:test');
const assert = require('node:assert');
const FRAME = require('../public/game/frame.js');
const SPACE = require('../public/view/space.js');

const W = 1280;
const H = 720;
const f = 1.3 * W;
const lens = { ok: true, w: W, h: H, f, cx: W / 2, cy: H / 2 };
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg} : ${a} au lieu de ${b}`);

// Même coin simulé que pour le cadre du jeu : sommet à 400 cm du projecteur, murs à 45°,
// mur gauche 100 cm, mur droit 80 cm, 80 cm de haut (y de -40 à +40, l'axe y vers le bas).
const Z0 = 400;
const dl = [-Math.SQRT1_2, 0, -Math.SQRT1_2];
const dr = [Math.SQRT1_2, 0, -Math.SQRT1_2];
const project = (P) => [f * P[0] / P[2] + lens.cx, f * P[1] / P[2] + lens.cy];
const onWall = (d, s, y) => [d[0] * s, y, Z0 + d[2] * s];
const norm = (p) => [p[0] / W, p[1] / H];
const leftFace = {
  id: 'fL', type: 'face', name: 'Face gauche',
  points: [onWall(dl, 100, -40), onWall(dl, 0, -40), onWall(dl, 0, 40), onWall(dl, 100, 40)].map((P) => norm(project(P)))
};
const rightFace = {
  id: 'fR', type: 'face', name: 'Face droite',
  points: [onWall(dr, 0, -40), onWall(dr, 80, -40), onWall(dr, 80, 40), onWall(dr, 0, 40)].map((P) => norm(project(P)))
};
const fr = FRAME.buildFrame([leftFace, rightFace], W, H, lens);

// Repère de la pièce simulée (cm, vu du projecteur) → repère de la vue 3D
// (hauteur de cadre = 1, origine au pied du coin, X à droite, Y vers le haut, Z vers le spectateur).
const toRoom = (P) => [P[0] / 80, (40 - P[1]) / 80, (Z0 - P[2]) / 80];

// Ce que l'œil voit vraiment : le rayon œil → point touche un des deux murs réels.
function trueScreen(E, P) {
  for (const [d, width] of [[dl, 100], [dr, 80]]) {
    const n = [-d[2], 0, d[0]];
    const A = [0, 0, Z0];
    const v = [P[0] - E[0], P[1] - E[1], P[2] - E[2]];
    const den = v[0] * n[0] + v[2] * n[2];
    if (Math.abs(den) < 1e-9) continue;
    const t = ((A[0] - E[0]) * n[0] + (A[2] - E[2]) * n[2]) / den;
    if (t <= 0) continue;
    const Q = [E[0] + t * v[0], E[1] + t * v[1], E[2] + t * v[2]];
    const s = (Q[0] - A[0]) * d[0] + (Q[2] - A[2]) * d[2];
    if (s >= 0 && s <= width && Q[1] >= -40 && Q[1] <= 40) return project(Q);
  }
  return null;
}

// Ce que la vue 3D dessine : le point de la bande sur le bon mur, posé sur l'écran par son cadre.
function ourScreen(room, E, P) {
  const hits = [];
  for (const wall of room.walls) {
    const b = SPACE.toBand(room, wall, E, P);
    if (!b || b[0] < wall.gx || b[0] > wall.gx + wall.gw || b[1] < 0 || b[1] > room.GH) continue;
    hits.push(FRAME.apply(fr.faces[wall.index].H, b[0], b[1]));
  }
  return hits;
}

test('réglages de la vue : valeurs par défaut, bornes, scène inconnue refusée', () => {
  const v = SPACE.cleanView(null);
  assert.deepStrictEqual(v, { scene: 'cube', angle: 90, eye: { side: 0, up: 0.5, dist: 2.5 }, tune: false });
  const w = SPACE.cleanView({ scene: 'nope', angle: 400, eye: { side: -99, up: 'x', dist: 0 }, tune: true });
  assert.strictEqual(w.scene, 'cube');
  assert.strictEqual(w.angle, 180);
  assert.deepStrictEqual(w.eye, { side: -5, up: 0.5, dist: 0.5 });
  assert.strictEqual(w.tune, true);
  assert.deepStrictEqual(SPACE.eyePos({ eye: { side: 0.3, up: 1, dist: 2 } }), [0.3, 1, 2]);
});

test('sans cadre : toute l\'image est un mur plat, face au spectateur', () => {
  const room = SPACE.buildRoom(null, 1024, 600, 90);
  assert.strictEqual(room.walls.length, 1);
  const wall = room.walls[0];
  close(wall.m[2], 1, 1e-9, 'normale vers le spectateur');
  close(wall.o[0], -1024 / 600 / 2, 1e-9, 'mur centré');
  // Un point posé sur le mur se dessine au même endroit, d'où qu'on le regarde.
  const P = [0.2, 0.7, 0];
  for (const E of [[0, 0.5, 2.5], [-1.5, 1.8, 1], [2, -0.4, 4]]) {
    const b = SPACE.toBand(room, wall, E, P);
    close(b[0], 512 + 0.2 * 600, 1e-6, 'x');
    close(b[1], 600 * 0.3, 1e-6, 'y');
  }
});

test('coin : deux murs perpendiculaires qui se rejoignent à l\'origine, l\'arête face au spectateur', () => {
  const room = SPACE.buildRoom(fr, W, H, 90);
  const [L, R] = room.walls;
  close(L.o[0] + L.w * L.d[0], 0, 1e-9, 'le mur gauche finit au coin (x)');
  close(L.o[2] + L.w * L.d[2], 0, 1e-9, 'le mur gauche finit au coin (z)');
  close(R.o[0], 0, 1e-9, 'le mur droit part du coin');
  close(SPACE.dot(L.m, R.m), 0, 1e-9, 'murs perpendiculaires');
  close(L.m[0], R.m[0] * -1, 1e-9, 'symétriques autour de l\'axe du regard');
  assert.ok(L.m[2] > 0 && R.m[2] > 0, 'les deux murs regardent le spectateur');
  close(L.w, 1.25, 0.01, 'largeur du mur gauche, en hauteurs de cadre');
  // Angle de 180° : les deux cadres sont sur le même mur plat.
  const flat = SPACE.buildRoom(fr, W, H, 180);
  close(SPACE.dot(flat.walls[0].m, flat.walls[1].m), 1, 1e-9, 'même plan');
});

test('anamorphose : chaque point 3D est dessiné exactement là où l\'œil le voit sur le vrai mur', () => {
  const room = SPACE.buildRoom(fr, W, H, 90);
  const eyes = [[30, 10, 0], [-60, -20, 100], [80, 30, 40]];
  const points = [[10, 5, 330], [-25, -15, 350], [5, 20, 300], [40, -30, 370], [-50, 30, 360]];
  let checked = 0;
  for (const E of eyes) {
    for (const P of points) {
      const truth = trueScreen(E, P);
      const ours = ourScreen(room, toRoom(E), toRoom(P));
      if (!truth) {
        assert.strictEqual(ours.length, 0, 'point hors des murs : rien n\'est dessiné');
        continue;
      }
      assert.strictEqual(ours.length, 1, 'un seul mur montre le point');
      close(ours[0][0], truth[0], 0.5, 'écran x');
      close(ours[0][1], truth[1], 0.5, 'écran y');
      checked++;
    }
  }
  assert.ok(checked >= 10, checked + ' points vérifiés');
});

test('aller-retour bande → mur → bande, et rayon œil-point-mur bien aligné', () => {
  const room = SPACE.buildRoom(fr, W, H, 90);
  const E = [0.4, 0.6, 2.2];
  const P = [0.1, 0.45, 0.6];
  for (const wall of room.walls) {
    const b = SPACE.toBand(room, wall, E, P);
    const Q = SPACE.fromBand(room, wall, b);
    close(SPACE.wallSide(wall, Q), 0, 1e-9, 'sur le plan du mur');
    const c = SPACE.cross(SPACE.sub(P, E), SPACE.sub(Q, E));
    close(Math.hypot(...c), 0, 1e-9, 'œil, point et mur alignés');
  }
});

test('ce qui passe derrière l\'œil est coupé avant d\'être posé sur le mur', () => {
  const room = SPACE.buildRoom(null, 1000, 500, 90);
  const wall = room.walls[0];
  const E = [0, 0.5, 2];
  const poly = [[-0.2, 0.3, 1], [0.2, 0.3, 1], [0.2, 0.3, 3], [-0.2, 0.3, 3]];
  const clipped = SPACE.clipFront(wall, E, poly);
  assert.ok(clipped.length >= 3, 'il en reste une partie');
  for (const p of clipped) assert.ok(p[2] < 2, 'devant l\'œil');
  assert.ok(SPACE.projectPoly(room, wall, E, poly), 'la partie visible se projette');
  assert.strictEqual(SPACE.projectPoly(room, wall, E, poly.map((p) => [p[0], p[1], p[2] + 2])), null, 'entièrement derrière');
  assert.strictEqual(SPACE.projectSegment(room, wall, E, [0, 0, 3], [0, 1, 4]), null, 'segment derrière');
  assert.ok(SPACE.projectSegment(room, wall, E, [0, 0.5, 1], [0, 0.5, 5]), 'segment coupé');
});

test('ombre et lumière : le cube fait une ombre sur le mur derrière lui, au pied de la lampe', () => {
  const room = SPACE.buildRoom(null, 1000, 500, 90);
  const wall = room.walls[0];
  const light = [0, 0.5, 2];
  const box = SPACE.cube([0, 0.5, 1], 0.3, SPACE.rotation([0, 1, 0], 0));
  const sh = SPACE.shadowOn(room, wall, light, box.verts);
  assert.ok(sh && sh.length === 4, 'ombre carrée');
  // Lampe dans l'axe : l'ombre est centrée sur le pied de la lampe. Son contour vient de la face
  // avant du cube (à 1,15 du mur, 0,85 de la lampe), agrandie de 2 / 0,85.
  const pool = SPACE.poolOn(room, wall, light);
  close(pool.x, 500, 1e-6, 'pied de la lampe x');
  close(pool.y, 250, 1e-6, 'pied de la lampe y');
  close(pool.h, 1000, 1e-6, 'distance au mur');
  const xs = sh.map((p) => p[0]);
  close(Math.max(...xs) - Math.min(...xs), 0.3 * (2 / 0.85) * 500, 1e-6, 'largeur de l\'ombre');
  close((Math.max(...xs) + Math.min(...xs)) / 2, 500, 1e-6, 'ombre centrée');
  // Cube derrière la lampe : pas d'ombre sur ce mur.
  assert.strictEqual(SPACE.shadowOn(room, wall, [0, 0.5, 0.5], box.verts), null);
});

test('cube : 8 sommets à la bonne distance du centre, normales sortantes', () => {
  const r = SPACE.rotation(SPACE.norm([0.3, 1, 0.2]), 0.8);
  const c = [0.1, 0.5, 0.7];
  const box = SPACE.cube(c, 0.4, r);
  assert.strictEqual(box.verts.length, 8);
  for (const v of box.verts) close(Math.hypot(...SPACE.sub(v, c)), Math.sqrt(3) * 0.2, 1e-9, 'demi-diagonale');
  for (const face of box.faces) {
    assert.ok(SPACE.dot(face.n, SPACE.sub(face.center, c)) > 0.19, 'normale sortante');
  }
});
