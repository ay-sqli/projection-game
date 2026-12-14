'use strict';
// Tests des petits jeux : chacun tourne une minute simulée, avec trois joueurs qui appuient au hasard,
// sur une pièce avec quelques meubles, puis sur une pièce vide. Aucun ne doit planter, et les points
// restent des nombres. Les fichiers du navigateur sont chargés tels quels dans un bac à sable.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const PUB = path.join(__dirname, '..', 'public');

// Un faux canevas : toutes les fonctions de dessin existent et ne font rien.
function fakeContext() {
  const store = {};
  const grad = { addColorStop() {} };
  return new Proxy(store, {
    get(target, key) {
      if (key in target) return target[key];
      if (key === 'measureText') return (s) => ({ width: String(s).length * 10 });
      if (key === 'createLinearGradient' || key === 'createRadialGradient' || key === 'createPattern') return () => grad;
      if (key === 'getImageData') return () => ({ data: new Uint8ClampedArray(4) });
      return () => {};
    },
    set(target, key, value) {
      target[key] = value;
      return true;
    }
  });
}

function fakeCanvas() {
  const ctx = fakeContext();
  return { width: 0, height: 0, getContext: () => ctx };
}

function load() {
  // Un faux son : toutes ses fonctions existent et ne font rien (blocked dit que le son marche).
  const sound = new Proxy({}, { get: (t, key) => (key === 'blocked' ? () => false : () => {}) });
  const kit = { Sound: sound, JUMP_V: 13.4, text() {}, star() {} };
  const sandbox = {
    console, Math, JSON, Date,
    document: { createElement: () => fakeCanvas() },
    GAME: { kit }
  };
  vm.createContext(sandbox);
  const files = ['curves.js', 'templates.js', 'game/world.js', 'modes.js', 'arcade/arcade.js', 'arcade/outils.js']
    .concat(fs.readdirSync(path.join(PUB, 'arcade')).filter((f) => f.endsWith('.js') && f !== 'arcade.js' && f !== 'outils.js').map((f) => 'arcade/' + f));
  for (const f of files) vm.runInContext(fs.readFileSync(path.join(PUB, f), 'utf8'), sandbox, { filename: f });
  return sandbox;
}

const rect = (id, x0, y0, x1, y1, mat) => ({ id, type: 'surface', points: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], game: mat ? { mat } : undefined });
const line = (id, x0, y0, x1, y1, mat) => ({ id, type: 'ligne', points: [[x0, y0], [x1, y1]], game: mat ? { mat } : undefined });

const ROOM = [
  rect('meuble', 0.08, 0.55, 0.3, 0.95, 'bois'),
  line('etagere', 0.4, 0.45, 0.7, 0.45, 'bois'),
  line('etagere2', 0.55, 0.25, 0.85, 0.28, 'pierre'),
  rect('table', 0.62, 0.7, 0.92, 0.78, 'herbe'),
  line('trampo', 0.32, 0.85, 0.42, 0.85, 'trampo')
];

function play(S, id, shapes, seconds, seed) {
  let r = seed;
  const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
  const ctx = fakeContext();
  const state = { shapes, arcade: { game: id }, game: { floor: true }, pads: 1 };
  S.ARCADE.enter();
  const dt = 1 / 30;
  for (let t = 0; t < seconds; t += dt) {
    for (const src of ['p1', 'p2', 'p3']) {
      if (rnd() < 0.3) S.ARCADE.setInput(src, Math.floor(rnd() * 16));
      if (rnd() < 0.5) S.ARCADE.aim(src, rnd(), rnd());
    }
    S.ARCADE.frame(ctx, 1280, 720, dt, state, 1);
  }
  const A = S.ARCADE.debug();
  S.ARCADE.leave();
  return A;
}

test('chaque petit jeu tourne une minute avec trois joueurs, sans planter', () => {
  const S = load();
  const ids = S.MODES.ARCADE_ORDER;
  assert.ok(ids.length >= 16, 'tous les petits jeux sont listés');
  for (const id of ids) {
    const A = play(S, id, ROOM, 60, 12345);
    assert.strictEqual(A.id, id, id + ' est bien lancé');
    assert.ok(A.game, id + ' est enregistré par son fichier');
    for (const p of A.players) assert.ok(Number.isFinite(p.pts), id + ' : points de J' + p.n + ' = ' + p.pts);
  }
});

test('chaque petit jeu supporte une pièce sans meubles (sol de secours seulement)', () => {
  const S = load();
  for (const id of S.MODES.ARCADE_ORDER) {
    const A = play(S, id, [], 20, 777);
    assert.strictEqual(A.id, id);
  }
});

test('le piégeur donne le viseur à un seul joueur, les autres courent', () => {
  const S = load();
  play(S, 'piegeur', ROOM, 5, 99);
  const A = S.ARCADE.debug();
  const pads = A.players.map((p) => (A.game.padFor(A, p) || S.MODES.ARCADE.piegeur).pad);
  assert.strictEqual(pads.filter((k) => k === 'aim').length, 1, pads.join(','));
  assert.ok(pads.filter((k) => k === 'move').length >= 1);
});
