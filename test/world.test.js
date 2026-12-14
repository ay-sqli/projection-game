'use strict';

// Tests du monde du jeu : terrain construit à partir des formes, physique, placement d'un niveau.
const test = require('node:test');
const assert = require('node:assert');
const WORLD = require('../public/game/world.js');

const W = 1280;
const H = 720;
const u = WORLD.unitFor(W, H, 'm');
const DT = 1 / 120;

// Formes au format du serveur : points de 0 à 1.
const rect = (id, x0, y0, x1, y1, mat) => ({
  id, type: 'surface', points: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], game: mat ? { mat } : undefined
});
const line = (id, x0, y0, x1, y1, mat) => ({ id, type: 'ligne', points: [[x0, y0], [x1, y1]], game: mat ? { mat } : undefined });

function hero(x, y) {
  return { x, y, vx: 0, vy: 0, w: 0.46 * u, h: 0.9 * u, onGround: false, floor: null };
}

function run(world, b, seconds, vx, onStep) {
  for (let t = 0; t < seconds; t += DT) {
    b.vx = vx;
    WORLD.moveBody(world, b, DT, 1);
    if (onStep) onStep(b);
  }
  return b;
}

test('le héros ne sort jamais du cadre : ni par le haut, ni par les côtés', () => {
  const world = WORLD.buildWorld([rect('sol', 0.05, 0.3, 0.95, 0.6, 'herbe')], W, H);
  // Lancé très fort vers le haut depuis un sol proche du haut de l'image.
  const b = hero(W / 2, 0.3 * H);
  b.vy = -40 * u;
  let headTop = Infinity;
  run(world, b, 1.5, 0, (x) => (headTop = Math.min(headTop, x.y - x.h)));
  assert.ok(headTop >= -0.01, `la tête reste dans le cadre (${headTop.toFixed(1)})`);
  assert.ok(b.onGround, 'il retombe sur le sol');
  // Courir contre chaque bord.
  let left = Infinity;
  let right = -Infinity;
  run(world, b, 3, -8 * u, (x) => (left = Math.min(left, x.x - x.w / 2)));
  run(world, b, 6, 8 * u, (x) => (right = Math.max(right, x.x + x.w / 2)));
  assert.ok(left >= -0.01, 'bord gauche');
  assert.ok(right <= W + 0.01, 'bord droit');
});

test('le héros tombe et se pose sur le dessus d\'une surface', () => {
  const world = WORLD.buildWorld([rect('a', 0.2, 0.6, 0.6, 0.9)], W, H);
  const b = run(world, hero(0.4 * W, 0.2 * H), 1.5, 0);
  assert.ok(b.onGround, 'posé');
  assert.ok(Math.abs(b.y - 0.6 * H) < 0.5, 'pieds sur le bord du haut : ' + b.y);
});

test('en marchant au-delà du bord, il tombe dans le vide', () => {
  const world = WORLD.buildWorld([rect('a', 0.2, 0.6, 0.6, 0.9)], W, H);
  const b = run(world, hero(0.4 * W, 0.6 * H), 0.2, 0);
  assert.ok(b.onGround);
  let fell = false;
  run(world, b, 3, 5 * u, (s) => { if (s.y > H + u) fell = true; });
  assert.ok(fell, 'parti dans le vide, y = ' + b.y);
});

test('il tient encore un peu au bord d\'un rebord', () => {
  const world = WORLD.buildWorld([rect('a', 0.2, 0.6, 0.6, 0.9)], W, H);
  const b = run(world, hero(0.6 * W - 2, 0.6 * H), 0.2, 0);
  assert.ok(b.onGround, 'le milieu des pieds est au bord, il ne tombe pas');
});

test('un bloc plus haut fait mur', () => {
  const world = WORLD.buildWorld([rect('sol', 0.05, 0.7, 0.95, 0.95), rect('mur', 0.5, 0.4, 0.6, 0.7)], W, H);
  const b = run(world, hero(0.3 * W, 0.7 * H), 0.2, 0);
  run(world, b, 3, 5 * u);
  assert.ok(b.x < 0.5 * W, 'arrêté avant le mur : x = ' + b.x);
  assert.ok(b.x > 0.5 * W - 0.4 * u, 'collé au mur : x = ' + b.x);
  assert.ok(Math.abs(b.y - 0.7 * H) < 0.5, 'toujours au sol');
});

test('il suit une pente douce en montant et en descendant', () => {
  // Dessus incliné : de (0,2 ; 0,7) à (0,8 ; 0,55).
  const slope = { id: 'p', type: 'surface', points: [[0.2, 0.7], [0.8, 0.55], [0.8, 0.95], [0.2, 0.95]] };
  const world = WORLD.buildWorld([slope], W, H);
  const b = run(world, hero(0.25 * W, 0.6 * H), 0.4, 0);
  assert.ok(b.onGround);
  let lost = 0;
  run(world, b, 1.2, 4 * u, (s) => { if (!s.onGround) lost++; });
  const expected = 0.7 * H + ((0.55 - 0.7) * H * (b.x - 0.2 * W)) / (0.6 * W);
  assert.ok(Math.abs(b.y - expected) < 1, 'sur la pente : ' + b.y + ' attendu ' + expected);
  run(world, b, 0.8, -4 * u, (s) => { if (!s.onGround) lost++; });
  assert.strictEqual(lost, 0, 'jamais décollé de la pente');
});

test('une ligne se traverse par en dessous et porte par au-dessus', () => {
  const world = WORLD.buildWorld([rect('sol', 0.05, 0.8, 0.95, 0.95), line('pont', 0.3, 0.62, 0.7, 0.62)], W, H);
  const b = run(world, hero(0.5 * W, 0.8 * H), 0.2, 0);
  assert.ok(b.onGround);
  // Saut : assez haut pour passer la planche (0,18 H = 130 px au-dessus du sol).
  b.vy = -13.4 * u;
  b.onGround = false;
  let wentAbove = false;
  run(world, b, 1.5, 0, (s) => { if (s.y < 0.62 * H - 5) wentAbove = true; });
  assert.ok(wentAbove, 'il est passé à travers la planche');
  assert.ok(b.onGround && Math.abs(b.y - 0.62 * H) < 0.5, 'retombé sur la planche : ' + b.y);
});

test('un saut sous un bloc plein se cogne la tête', () => {
  const world = WORLD.buildWorld([rect('sol', 0.05, 0.8, 0.95, 0.95), rect('plafond', 0.4, 0.55, 0.6, 0.62)], W, H);
  const b = run(world, hero(0.5 * W, 0.8 * H), 0.2, 0);
  b.vy = -13.4 * u;
  b.onGround = false;
  let minY = Infinity;
  run(world, b, 1.5, 0, (s) => { minY = Math.min(minY, s.y); });
  assert.ok(minY - b.h >= 0.62 * H - 6, 'la tête reste sous le bloc : ' + (minY - b.h));
  assert.ok(b.onGround && Math.abs(b.y - 0.8 * H) < 0.5, 'retombé au sol');
});

test('le dessus d\'un cercle porte le héros', () => {
  const circle = { id: 'c', type: 'cercle', points: [] };
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i / 5) * Math.PI * 2;
    circle.points.push([0.5 + Math.cos(a) * 0.15, 0.6 + Math.sin(a) * 0.2]);
  }
  const world = WORLD.buildWorld([circle], W, H);
  const b = run(world, hero(0.5 * W, 0.1 * H), 1.5, 0);
  assert.ok(b.onGround);
  assert.ok(Math.abs(b.y - 0.4 * H) < 2, 'au sommet du cercle : ' + b.y);
});

test('l\'eau est un danger et pas un sol, la matière « aucune » est ignorée', () => {
  const world = WORLD.buildWorld([rect('eau', 0.2, 0.6, 0.6, 0.9, 'eau'), rect('rien', 0.6, 0.3, 0.9, 0.5, 'aucun')], W, H);
  assert.ok(WORLD.inHazard(world, 0.4 * W, 0.7 * H));
  assert.strictEqual(world.floors.length, 0);
  assert.strictEqual(world.pieces.length, 1);
});

test('un nuage porte par au-dessus mais ne fait pas mur', () => {
  const world = WORLD.buildWorld([rect('sol', 0.05, 0.8, 0.95, 0.95), rect('nuage', 0.5, 0.65, 0.7, 0.75, 'nuage')], W, H);
  assert.strictEqual(WORLD.insideSolid(world, 0.6 * W, 0.7 * H), false);
  const b = run(world, hero(0.3 * W, 0.8 * H), 0.2, 0);
  run(world, b, 3, 5 * u);
  assert.ok(b.x > 0.75 * W, 'il passe sous le nuage');
});

test('le sol de secours rattrape le héros en bas de l\'image', () => {
  const world = WORLD.buildWorld([], W, H, { floor: true });
  const b = run(world, hero(0.5 * W, 0.2 * H), 2, 0);
  assert.ok(b.onGround && Math.abs(b.y - (H - 0.55 * u)) < 0.5);
});

test('placement d\'un niveau : départ, arrivée, pièces et loups sur des sols', () => {
  const shapes = [
    rect('a', 0.02, 0.75, 0.35, 0.95),
    rect('b', 0.42, 0.6, 0.62, 0.7),
    line('c', 0.68, 0.5, 0.98, 0.5),
    rect('d', 0.7, 0.8, 0.98, 0.95)
  ];
  const world = WORLD.buildWorld(shapes, W, H);
  const lv1 = WORLD.layout(world, 1);
  assert.ok(lv1, 'niveau construit');
  assert.ok(lv1.start.x < 0.36 * W && lv1.goal.x > 0.68 * W, 'départ à gauche, arrivée à droite');
  assert.ok(lv1.coins.length > 0);
  for (const c of lv1.coins) assert.ok(!WORLD.insideSolid(world, c.x, c.y), 'pièce dans le vide');
  for (const w of lv1.wolves) {
    assert.ok(WORLD.floorAt(world, w.x, w.y - 1, w.y + 1), 'loup posé sur un sol');
    assert.ok(Math.abs(w.x - lv1.start.x) >= 3.2 * u, 'pas de loup près du départ');
  }
  assert.strictEqual(lv1.eagles.length, 0, 'pas d\'aigle au niveau 1');
  const lv2 = WORLD.layout(world, 2);
  assert.ok(lv2.start.x > lv2.goal.x, 'le niveau 2 se joue dans l\'autre sens');
  assert.strictEqual(lv2.eagles.length, 1);
  assert.strictEqual(WORLD.layout(WORLD.buildWorld([], W, H), 1), null, 'pas de niveau sans sol');
});

test('des cœurs à ramasser, loin du départ et sans pièce collée dessus', () => {
  const shapes = [
    rect('a', 0.02, 0.75, 0.35, 0.95),
    rect('b', 0.42, 0.6, 0.62, 0.7),
    line('c', 0.68, 0.5, 0.98, 0.5),
    rect('d', 0.7, 0.8, 0.98, 0.95)
  ];
  const world = WORLD.buildWorld(shapes, W, H);
  for (const level of [1, 2, 3, 4]) {
    const lv = WORLD.layout(world, level);
    assert.strictEqual(lv.hearts.length, level >= 3 ? 2 : 1, 'nombre de cœurs au niveau ' + level);
    for (const p of lv.hearts) {
      assert.ok(Math.abs(p.x - lv.start.x) > 3 * u, 'cœur loin du départ');
      assert.ok(!WORLD.insideSolid(world, p.x, p.y), 'cœur dans le vide');
      assert.ok(WORLD.floorAt(world, p.x, p.y, p.y + 1.2 * u), 'un sol sous le cœur, à portée de main');
      for (const c of lv.coins) assert.ok(Math.hypot(c.x - p.x, c.y - p.y) >= 0.8 * u || Math.abs(c.x - p.x) >= 0.8 * u, 'pas de pièce sur un cœur');
    }
  }
});

test('nettoyage des réglages et des matières reçus du réseau', () => {
  assert.deepStrictEqual(WORLD.cleanShapeGame('surface', { mat: 'lave', deco: { arbres: true, bombe: true } }), {
    mat: 'herbe', deco: { arbres: true }
  });
  assert.deepStrictEqual(WORLD.cleanShapeGame('ligne'), { mat: 'bois', deco: {} });
  assert.strictEqual(WORLD.cleanShapeGame('coin').mat, 'aucun');
  const s = WORLD.cleanSettings({ size: 'xl', floor: 'oui', birds: false });
  assert.strictEqual(s.size, 'm');
  assert.strictEqual(s.floor, false);
  assert.strictEqual(s.birds, false);
  assert.strictEqual(s.time, 'auto', 'moment de la journée : auto par défaut');
  assert.strictEqual(WORLD.cleanSettings({ time: 'night' }).time, 'night');
  assert.strictEqual(WORLD.cleanSettings({ time: 'minuit' }).time, 'auto', 'moment inconnu refusé');
});
