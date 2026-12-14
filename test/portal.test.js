'use strict';
// Tests de la scène « coin ouvert » : la salle derrière les murs, l'épaisseur du mur, l'ouverture.
const test = require('node:test');
const assert = require('node:assert');
const FRAME = require('../public/game/frame.js');
const SPACE = require('../public/view/space.js');
const PORTAL = require('../public/view/portal.js');

const W = 1280;
const H = 720;
const f = 1.3 * W;
const lens = { ok: true, w: W, h: H, f, cx: W / 2, cy: H / 2 };
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg} : ${a} au lieu de ${b}`);

// Même coin simulé que dans space.test.js : sommet à 400 cm, murs de 100 et 80 cm, 80 cm de haut.
const Z0 = 400;
const dl = [-Math.SQRT1_2, 0, -Math.SQRT1_2];
const dr = [Math.SQRT1_2, 0, -Math.SQRT1_2];
const project = (P) => [f * P[0] / P[2] + lens.cx, f * P[1] / P[2] + lens.cy];
const onWall = (d, s, y) => [d[0] * s, y, Z0 + d[2] * s];
const norm = (p) => [p[0] / W, p[1] / H];
const faces = [
  { id: 'fL', type: 'face', points: [onWall(dl, 100, -40), onWall(dl, 0, -40), onWall(dl, 0, 40), onWall(dl, 100, 40)].map((P) => norm(project(P))) },
  { id: 'fR', type: 'face', points: [onWall(dr, 0, -40), onWall(dr, 80, -40), onWall(dr, 80, 40), onWall(dr, 0, 40)].map((P) => norm(project(P))) }
];
const fr = FRAME.buildFrame(faces, W, H, lens);
const room = SPACE.buildRoom(fr, W, H, 90);
const toRoom = (P) => [P[0] / 80, (40 - P[1]) / 80, (Z0 - P[2]) / 80];
const fromRoom = (p) => [p[0] * 80, 40 - p[1] * 80, Z0 - p[2] * 80];

// Ce que l'œil voit vraiment : le premier mur réel que traverse le rayon œil → point, et à quelle
// fraction du rayon (t < 1 : le point est derrière le mur).
function trueHit(E, P) {
  for (const [d, width] of [[dl, 100], [dr, 80]]) {
    const n = [-d[2], 0, d[0]];
    const v = [P[0] - E[0], P[1] - E[1], P[2] - E[2]];
    const den = v[0] * n[0] + v[2] * n[2];
    if (Math.abs(den) < 1e-9) continue;
    const t = ((0 - E[0]) * n[0] + (Z0 - E[2]) * n[2]) / den;
    if (t <= 0) continue;
    const Q = [E[0] + t * v[0], E[1] + t * v[1], E[2] + t * v[2]];
    const s = Q[0] * d[0] + (Q[2] - Z0) * d[2];
    if (s >= 0 && s <= width && Q[1] >= -40 && Q[1] <= 40) return { screen: project(Q), t };
  }
  return null;
}

test('salle derrière le coin : flammes et piliers dessinés là où l\'œil les voit à travers le mur', () => {
  const eyes = [[0, 0, 0], [-60, -20, 100], [70, 25, 60]].map(toRoom);
  const points = [];
  PORTAL.PILLARS.forEach((p) => {
    points.push([p[0], 1.1, p[1] + PORTAL.PILLAR_HALF + 0.07]);
    points.push([p[0], 0.4, p[1]]);
  });
  points.push([0, 0.5, PORTAL.HALL.back], [0.3, PORTAL.HALL.floor, -2]);
  let checked = 0;
  for (const e of eyes) {
    for (const p of points) {
      const truth = trueHit(fromRoom(e), fromRoom(p));
      const hits = [];
      for (const wall of room.walls) {
        const b = SPACE.toBand(room, wall, e, p);
        if (!b || b[0] < wall.gx || b[0] > wall.gx + wall.gw || b[1] < 0 || b[1] > room.GH) continue;
        hits.push(FRAME.apply(fr.faces[wall.index].H, b[0], b[1]));
      }
      if (!truth) {
        assert.strictEqual(hits.length, 0, 'invisible par les murs : rien n\'est dessiné');
        continue;
      }
      assert.ok(truth.t < 1, 'le point est bien derrière le mur');
      assert.strictEqual(hits.length, 1, 'un seul mur montre le point');
      close(hits[0][0], truth.screen[0], 0.5, 'écran x');
      close(hits[0][1], truth.screen[1], 0.5, 'écran y');
      checked++;
    }
  }
  assert.ok(checked >= 12, checked + ' points vérifiés');
});

test('épaisseur du mur : bord avant sur les murs, bord arrière juste derrière, y compris au coin', () => {
  const rev = PORTAL.buildReveals(room);
  const T = PORTAL.OPEN.thick;
  const [L, R] = room.walls;
  const top = rev[0].pts;
  const half = top.length / 2;
  const front = top.slice(0, half);
  const back = top.slice(half).reverse();
  assert.strictEqual(front.length, 3, 'deux bords et l\'arête du coin');
  close(SPACE.wallSide(L, front[0]), 0, 1e-9, 'bord gauche sur le mur gauche');
  close(SPACE.wallSide(L, front[1]), 0, 1e-9, 'arête sur le mur gauche');
  close(SPACE.wallSide(R, front[1]), 0, 1e-9, 'arête sur le mur droit');
  close(SPACE.wallSide(R, front[2]), 0, 1e-9, 'bord droit sur le mur droit');
  close(SPACE.wallSide(L, back[0]), -T, 1e-9, 'derrière le mur gauche');
  close(SPACE.wallSide(L, back[1]), -T, 1e-9, 'coin arrière derrière le mur gauche');
  close(SPACE.wallSide(R, back[1]), -T, 1e-9, 'coin arrière derrière le mur droit');
  close(SPACE.wallSide(R, back[2]), -T, 1e-9, 'derrière le mur droit');
  for (const p of top) close(p[1], 1 - PORTAL.OPEN.top, 1e-12, 'haut de l\'ouverture');
  for (const p of rev[1].pts) close(p[1], PORTAL.OPEN.sill, 1e-12, 'bas de l\'ouverture');
});

test('pas de trou : tout ce qu\'on voit par l\'ouverture est dans la salle, même avec des murs larges', () => {
  const wide = SPACE.buildRoom({
    faces: [{ gx: 0, gw: 900 }, { gx: 900, gw: 1100 }], GH: 300, GW: 2000
  }, 2000, 300, 90);
  for (const r of [room, wide]) {
    const box = PORTAL.hallBox(r);
    const op = PORTAL.opening(r, 1);
    for (const wall of r.walls) {
      for (let k = 0; k <= 20; k++) {
        const x = wall.gx + (wall.gw * k) / 20;
        if (x < op.X0 || x > op.X1) continue;
        for (const y of [op.y0, (op.y0 + op.y1) / 2, op.y1]) {
          const Q = SPACE.fromBand(r, wall, [x, y]);
          assert.ok(Math.abs(Q[0]) < box.x && Q[2] < box.front, 'point du mur dans l\'ouverture de la salle');
          assert.ok(Q[1] > PORTAL.HALL.floor && Q[1] < PORTAL.HALL.ceil, 'entre le sol et le plafond');
        }
      }
    }
    // Les piliers restent hors de la pièce : derrière au moins un des murs (la pièce est devant tous).
    for (const p of PORTAL.PILLARS) {
      for (const dx of [-PORTAL.PILLAR_HALF, PORTAL.PILLAR_HALF]) {
        const q = [p[0] + dx, 0, p[1] + PORTAL.PILLAR_HALF];
        assert.ok(Math.min(...r.walls.map((w) => SPACE.wallSide(w, q))) < 0, 'pilier derrière les murs');
      }
    }
  }
});

test('ouverture : fermée au début, puis la fente s\'élargit depuis l\'arête jusqu\'aux bords', () => {
  const O = PORTAL.OPEN;
  assert.strictEqual(PORTAL.openAmount(0), 0);
  assert.strictEqual(PORTAL.openAmount(O.delay), 0);
  assert.strictEqual(PORTAL.openAmount(O.delay + O.dur + 1), 1);
  let last = 0;
  for (let s = 0; s <= O.delay + O.dur; s += 0.1) {
    const p = PORTAL.openAmount(s);
    assert.ok(p >= last - 1e-12, 'jamais en arrière');
    last = p;
  }
  const shut = PORTAL.opening(room, 0);
  close(shut.lo, room.ax, 1e-9, 'fermée : bord gauche sur l\'arête');
  close(shut.hi, room.ax, 1e-9, 'fermée : bord droit sur l\'arête');
  const open = PORTAL.opening(room, 1);
  close(open.lo, open.X0, 1e-9, 'ouverte à gauche');
  close(open.hi, open.X1, 1e-9, 'ouverte à droite');
  close(room.ax, room.walls[1].gx, 1e-9, 'l\'arête est entre les deux cadres');
});

test('dessin : chaque mur se dessine sans erreur, fermé, en ouverture et ouvert', () => {
  const calls = { fill: 0, arc: 0 };
  const grad = { addColorStop() {} };
  const ctx = new Proxy({}, {
    get(target, k) {
      if (k in target) return target[k];
      if (k === 'createRadialGradient' || k === 'createLinearGradient') return () => grad;
      if (k === 'fill') return () => { calls.fill++; };
      if (k === 'arc') return () => { calls.arc++; };
      return () => {};
    },
    set(target, k, v) {
      target[k] = v;
      return true;
    }
  });
  const eye = SPACE.eyePos(SPACE.cleanView(null));
  for (const since of [0.5, 2, 10]) {
    const fd = PORTAL.prepare(room, eye, 3.2, since);
    for (let i = 1; i < fd.items.length; i++) assert.ok(fd.items[i - 1].d >= fd.items[i].d, 'du plus loin au plus proche');
    for (const wall of room.walls) PORTAL.drawWall(ctx, room, wall, fd, 1);
  }
  assert.ok(calls.fill > 200, calls.fill + ' formes remplies');
  assert.ok(calls.arc > 20, 'braises, lucioles et soleil');
});
