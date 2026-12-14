'use strict';
// Tests du cadre du jeu : faces de jeu sur les murs d'un coin, perspective, passage écran ↔ jeu.
const test = require('node:test');
const assert = require('node:assert');
const FRAME = require('../public/game/frame.js');
const WORLD = require('../public/game/world.js');

const W = 1280;
const H = 720;
const f = 1.3 * W;
const lens = { ok: true, w: W, h: H, f, cx: W / 2, cy: H / 2 };

// Coin de pièce vu de face : le sommet à 400 cm, les deux murs s'éloignent vers l'arrière à 45°.
// Mur gauche : 100 cm de large ; mur droit : 80 cm ; tous deux 80 cm de haut (de -40 à +40).
const Z0 = 400;
const dl = [-Math.SQRT1_2, 0, -Math.SQRT1_2];
const dr = [Math.SQRT1_2, 0, -Math.SQRT1_2];
function project(P, K = lens) {
  return [K.f * P[0] / P[2] + K.cx, K.f * P[1] / P[2] + K.cy];
}
function onWall(d, s, y) {
  return [d[0] * s, y, Z0 + d[2] * s];
}
const norm = (p) => [p[0] / W, p[1] / H];

// Face gauche : coin haut-gauche = bord extérieur du mur gauche ; la face droite commence au coin.
const leftFace = {
  id: 'fL', type: 'face', name: 'Face gauche',
  points: [onWall(dl, 100, -40), onWall(dl, 0, -40), onWall(dl, 0, 40), onWall(dl, 100, 40)].map((P) => norm(project(P)))
};
const rightFace = {
  id: 'fR', type: 'face', name: 'Face droite',
  points: [onWall(dr, 0, -40), onWall(dr, 80, -40), onWall(dr, 80, 40), onWall(dr, 0, 40)].map((P) => norm(project(P)))
};

const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg} : ${a} au lieu de ${b}`);

test('homographie : les 4 coins tombent juste, et l\'inverse revient au départ', () => {
  const src = [[0, 0], [10, 0], [10, 5], [0, 5]];
  const dst = [[100, 80], [400, 120], [380, 330], [90, 300]];
  const Hm = FRAME.homography(src, dst);
  for (let i = 0; i < 4; i++) {
    const p = FRAME.apply(Hm, src[i][0], src[i][1]);
    close(p[0], dst[i][0], 1e-6, 'x');
    close(p[1], dst[i][1], 1e-6, 'y');
  }
  const inv = FRAME.invert(Hm);
  const back = FRAME.apply(inv, ...FRAME.apply(Hm, 3.3, 1.7));
  close(back[0], 3.3, 1e-6, 'retour x');
  close(back[1], 1.7, 1e-6, 'retour y');
});

test('les coins d\'une face sont remis dans l\'ordre, quel que soit l\'ordre de pose', () => {
  const q = [[300, 310], [100, 90], [90, 300], [400, 100]];
  assert.deepStrictEqual(FRAME.orderQuad(q), [[100, 90], [400, 100], [300, 310], [90, 300]]);
});

test('proportions réelles d\'un mur vu en biais, retrouvées par la perspective', () => {
  const qL = FRAME.orderQuad(leftFace.points.map((p) => [p[0] * W, p[1] * H]));
  const qR = FRAME.orderQuad(rightFace.points.map((p) => [p[0] * W, p[1] * H]));
  close(FRAME.rectAspect(qL, lens), 100 / 80, 1e-6, 'mur gauche');
  close(FRAME.rectAspect(qR, lens), 80 / 80, 1e-6, 'mur droit');
});

test('cadre sur un coin : deux bandes côte à côte, de gauche à droite, raccord au coin', () => {
  const fr = FRAME.buildFrame([rightFace, leftFace, { id: 'x', type: 'surface', points: [[0, 0], [1, 0], [1, 1], [0, 1]] }], W, H, lens);
  assert.ok(fr, 'cadre construit');
  assert.deepStrictEqual(fr.faces.map((x) => x.id), ['fL', 'fR'], 'faces triées de gauche à droite');
  const [L, R] = fr.faces;
  close(L.gw / fr.GH, 1.25, 0.01, 'bande gauche');
  close(R.gw / fr.GH, 1.0, 0.01, 'bande droite');
  assert.strictEqual(R.gx, L.gw, 'la bande droite suit la gauche');
  assert.strictEqual(fr.GW, L.gw + R.gw);

  // Milieu du mur gauche (50 cm du coin, à mi-hauteur) → milieu de la bande gauche.
  const m = project(onWall(dl, 50, 0));
  const g = FRAME.toGame(fr, m[0], m[1]);
  close(g[0], L.gw / 2, 1, 'milieu gauche x');
  close(g[1], fr.GH / 2, 1, 'milieu gauche y');
  // Un point du mur droit, à 20 cm du coin et 10 cm sous le haut.
  const r = project(onWall(dr, 20, -30));
  const gr = FRAME.toGame(fr, r[0], r[1]);
  close(gr[0], L.gw + R.gw * 0.25, 1, 'mur droit x');
  close(gr[1], fr.GH * 10 / 80, 1, 'mur droit y');
  // Le coin lui-même : la même abscisse dans le jeu, vu depuis l'une ou l'autre face.
  const c = project(onWall(dl, 0, 0));
  close(FRAME.toGame(fr, c[0] - 0.5, c[1])[0], L.gw, 2, 'coin vu de gauche');
  close(FRAME.toGame(fr, c[0] + 0.5, c[1])[0], L.gw, 2, 'coin vu de droite');
  // Et retour vers l'écran.
  const s = FRAME.toScreen(fr, g[0], g[1]);
  close(s[0], m[0], 1e-3, 'retour écran x');
  close(s[1], m[1], 1e-3, 'retour écran y');
});

test('les mesures entrées pour une face priment sur l\'estimation', () => {
  const measured = Object.assign({}, leftFace, { dims: { l: 200, h: 80 } });
  const fr = FRAME.buildFrame([measured], W, H, null);
  close(fr.faces[0].gw / fr.GH, 2.5, 0.01, 'rapport des mesures');
});

test('le terrain posé sur les murs passe dans l\'espace du jeu et devient un sol', () => {
  const fr = FRAME.buildFrame([leftFace, rightFace], W, H, lens);
  // Une planche le long du mur gauche, à 20 cm au-dessus du bas, de 90 à 10 cm du coin.
  const plank = {
    id: 'p', type: 'ligne', game: { mat: 'bois' },
    points: [norm(project(onWall(dl, 90, 20))), norm(project(onWall(dl, 10, 20)))]
  };
  // Un point posé hors des faces (au sol, sous le mur droit) est ramené au bord de la face.
  const low = { id: 'q', type: 'ligne', game: { mat: 'bois' }, points: [norm(project(onWall(dr, 40, 70))), norm(project(onWall(dr, 60, 70)))] };
  const shapes = FRAME.gameShapes(fr, [leftFace, plank, low]);
  assert.strictEqual(shapes.length, 2, 'les faces ne font pas partie du terrain');
  const p0 = [shapes[0].points[0][0] * fr.GW, shapes[0].points[0][1] * fr.GH];
  const p1 = [shapes[0].points[1][0] * fr.GW, shapes[0].points[1][1] * fr.GH];
  close(p0[1], fr.GH * 60 / 80, 1, 'planche horizontale dans le jeu (début)');
  close(p1[1], fr.GH * 60 / 80, 1, 'planche horizontale dans le jeu (fin)');
  close(p1[0] - p0[0], fr.faces[0].gw * 0.8, 1, 'longueur de la planche');
  for (const p of shapes[1].points) close(p[1] * fr.GH, fr.GH, 1, 'point hors face ramené en bas');
  const world = WORLD.buildWorld(shapes, fr.GW, fr.GH);
  assert.ok(WORLD.floorAt(world, (p0[0] + p1[0]) / 2, p0[1] - 5, p0[1] + 5), 'la planche porte le héros');
});

test('grille de vérification et cas sans face', () => {
  const fr = FRAME.buildFrame([leftFace], W, H, lens);
  const segs = FRAME.faceGrid(fr, fr.faces[0], 4);
  assert.ok(segs.length >= 8, 'des lignes dans les deux sens');
  for (const [a, b] of segs) assert.ok([a, b].every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])));
  assert.strictEqual(FRAME.buildFrame([], W, H, lens), null);
  assert.strictEqual(FRAME.buildFrame([{ type: 'face', points: [[0.1, 0.1], [0.1, 0.1], [0.1, 0.1], [0.1, 0.1]] }], W, H, lens), null, 'face aplatie ignorée');
});
