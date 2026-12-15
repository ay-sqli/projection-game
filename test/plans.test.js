'use strict';
// Plans tout prêts pour un mur blanc (public/plans.js) : des formes valides, des niveaux jouables dans
// les deux sens, et le serveur qui les pose sans jamais écraser un calage fait à la main.
const test = require('node:test');
const assert = require('node:assert');
const PLANS = require('../public/plans.js');
const TEMPLATES = require('../public/templates.js');
const WORLD = require('../public/game/world.js');
const HOSTCORE = require('../public/host/core.js');

const W = 1280;
const H = 720;
// Mêmes valeurs que game/game.js : vitesse de course et saut, en unités (taille du héros).
const RUN = 5.2;
const JUMP_V = 13.4;
const DT = 1 / 120;

test('40 plans rangés par thème, chacun avec des formes valides, des matières connues et un nom', () => {
  assert.strictEqual(PLANS.list.length, 40);
  const ids = new Set(PLANS.list.map((p) => p.id));
  assert.strictEqual(ids.size, 40, 'identifiants uniques');
  assert.strictEqual(new Set(PLANS.list.map((p) => p.name)).size, 40, 'noms uniques');
  const groups = PLANS.groups.map((g) => g.id);
  for (const g of groups) assert.ok(PLANS.list.some((p) => p.group === g), 'thème ' + g + ' non vide');
  for (const plan of PLANS.list) {
    assert.ok(groups.includes(plan.group), plan.id + ' : thème connu');
    assert.ok(plan.name && plan.hint, plan.id + ' : nom et phrase');
    assert.strictEqual(PLANS.byId(plan.id), plan);
    assert.deepStrictEqual(WORLD.cleanSettings(Object.assign({}, plan.game)), Object.assign({}, WORLD.cleanSettings(null), plan.game),
      plan.id + ' : moment et météo valides');
    assert.ok(plan.shapes.length >= 5 && plan.shapes.length <= 16, plan.id + ' : nombre de formes');
    for (const s of plan.shapes) {
      const tpl = TEMPLATES[s.type];
      assert.ok(tpl, plan.id + ' / ' + s.name + ' : type connu');
      const n = s.points.length;
      assert.ok(tpl.maxPoints ? n >= tpl.minPoints && n <= tpl.maxPoints : n === tpl.points.length, s.name + ' : nombre de points');
      for (const p of s.points) assert.ok(p[0] >= 0 && p[0] <= 1 && p[1] >= 0 && p[1] <= 1, s.name + ' : point dans l\'image');
      assert.ok(WORLD.MATERIALS.includes(s.game.mat) && s.game.mat !== 'aucun', s.name + ' : matière');
      for (const k of Object.keys(s.game.deco)) assert.ok(WORLD.DECOS.includes(k), s.name + ' : décor ' + k);
      assert.ok(s.name.length <= 30, s.name + ' : nom pas trop long');
    }
  }
  assert.strictEqual(PLANS.byId('rien'), null);
});

// Simulation des sauts avec la physique du jeu : depuis chaque endroit où l'on tient debout, on marche,
// on se laisse tomber ou on saute (en courant, sur place, en tenant Saut plus ou moins longtemps).
function playable(plan, size) {
  const shapes = plan.shapes.map((s, i) => Object.assign({ id: 's' + (i + 1) }, s));
  const world = WORLD.buildWorld(shapes, W, H, { size });
  const u = world.u;
  const spots = WORLD.spots(world);
  const lay = WORLD.layout(world, 1);
  // Les endroits rangés par colonnes d'une unité de large, pour trouver vite le plus proche.
  const cols = new Map();
  spots.forEach((p, i) => {
    const k = Math.floor(p.x / u);
    if (!cols.has(k)) cols.set(k, []);
    cols.get(k).push(i);
  });
  const nearest = (x, y) => {
    let best = -1;
    let bd = Infinity;
    const k = Math.floor(x / u);
    for (let c = k - 1; c <= k + 1; c++) {
      for (const i of cols.get(c) || []) {
        const dx = Math.abs(spots[i].x - x);
        const dy = Math.abs(spots[i].y - y);
        if (dx <= 0.6 * u && dy <= 0.4 * u && dx + dy < bd) {
          bd = dx + dy;
          best = i;
        }
      }
    }
    return best;
  };

  function sim(from, o) {
    const sp = spots[from];
    const b = { x: sp.x, y: sp.y, vx: o.vx0 * RUN * u, vy: 0, w: 0.46 * u, h: 0.9 * u, onGround: true, floor: sp.floor, drop: 0 };
    let left = false;
    if (o.drop) {
      if (!WORLD.dropThrough(b)) return -1;
      left = true;
    }
    if (o.jump) {
      b.vy = -JUMP_V * u;
      b.onGround = false;
      b.floor = null;
      left = true;
    }
    for (let t = DT; t < (o.limit || 3); t += DT) {
      const move = t >= (o.delay || 0) ? o.move : 0;
      const mat = b.onGround && b.floor && b.floor.piece ? b.floor.piece.mat : null;
      const acc = (b.onGround ? (mat === 'glace' ? (move ? 6 : 1.6) : move ? 40 : 52) : 24) * u * DT;
      const target = move * RUN * u;
      b.vx = b.vx < target ? Math.min(target, b.vx + acc) : Math.max(target, b.vx - acc);
      const grav = b.vy < 0 ? (o.jump && t < (o.hold || 9) ? 1 : 2.6) : 1.2;
      const wasAir = !b.onGround;
      const ev = WORLD.moveBody(world, b, DT, grav);
      if (ev.wall) b.vx = 0;
      if (WORLD.inHazard(world, b.x, b.y - 0.3 * u) || b.y > H + u) return -1;
      if (!b.onGround) left = true;
      if (ev.landed && wasAir && b.floor && b.floor.piece.mat === 'trampo') {
        b.vy = -(o.jump ? 1.5 : 1.18) * JUMP_V * u;
        b.onGround = false;
        b.floor = null;
        continue;
      }
      if (o.walk && t >= o.walk) return b.onGround ? nearest(b.x, b.y) : -1;
      if (left && b.onGround) return nearest(b.x, b.y);
    }
    return -1;
  }

  const actions = [{ move: 0, vx0: 0, jump: true }, { move: 0, vx0: 0, drop: true }];
  for (const d of [-1, 1]) {
    // Se laisser tomber d'un bord : depuis les endroits à moins de 2 s de marche du bord.
    actions.push({ move: d, vx0: d, walk: 0.1 }, { move: d, vx0: d, limit: 2 }, { move: d, vx0: 0, drop: true });
    for (const hold of [0.12, 0.25, 9]) actions.push({ move: d, vx0: d, jump: true, hold });
    for (const delay of [0, 0.2, 0.35, 0.5]) actions.push({ move: d, vx0: 0, jump: true, delay });
  }
  const next = spots.map((_, i) => {
    const out = new Set();
    for (const a of actions) {
      const j = sim(i, a);
      if (j >= 0 && j !== i) out.add(j);
    }
    return out;
  });
  const reach = (from) => {
    const seen = new Set([from]);
    const queue = [from];
    while (queue.length) for (const j of next[queue.shift()]) if (!seen.has(j)) seen.add(j) && queue.push(j);
    return seen;
  };
  const indexOf = (q) => spots.findIndex((p) => p.x === q.x && p.y === q.y);
  const start = indexOf(lay.start);
  const goal = indexOf(lay.goal);
  assert.ok(start >= 0 && goal >= 0, plan.id + ' : départ et arrivée');
  const fromStart = reach(start);
  // Les formes où l'on tient debout mais qu'on n'atteint jamais (le trampoline renvoie en l'air : exclu).
  const lonely = shapes
    .filter((s) => s.game.mat !== 'trampo' && spots.some((p) => p.floor.piece.id === s.id))
    .filter((s) => !spots.some((p, i) => p.floor.piece.id === s.id && fromStart.has(i)))
    .map((s) => s.name);
  return { there: fromStart.has(goal), back: reach(goal).has(start), lonely, span: (lay.goal.x - lay.start.x) / W };
}

test('chaque plan se joue dans les deux sens, et chaque plateforme est atteignable, quelle que soit la taille du héros', () => {
  for (const size of ['s', 'm', 'l']) {
    for (const plan of PLANS.list) {
      const r = playable(plan, size);
      const where = plan.id + ' (taille ' + size + ')';
      assert.ok(r.span > 0.9, where + ' : départ et arrivée aux deux bouts du mur');
      assert.ok(r.there, where + ' : on va du départ à l\'arrivée');
      assert.ok(r.back, where + ' : et de l\'arrivée au départ (niveau suivant)');
      assert.deepStrictEqual(r.lonely, [], where + ' : plateformes inaccessibles');
    }
  }
});

function memoryStorage(initial) {
  const files = Object.assign({}, initial);
  let last = null;
  return {
    files,
    list: () => Object.keys(files),
    read: (name) => (files[name] ? JSON.parse(JSON.stringify(files[name])) : null),
    write: (name, data) => { files[name] = JSON.parse(JSON.stringify(data)); },
    readLast: () => last,
    writeLast: (name) => { last = name; }
  };
}

function client() {
  const c = { readyState: 1, got: [] };
  c.send = (d) => c.got.push(JSON.parse(d));
  c.last = (t) => c.got.filter((m) => m.t === t).pop();
  return c;
}

function setup(files) {
  const storage = memoryStorage(files);
  const host = HOSTCORE.create({ storage, version: 'v1' });
  const remote = client();
  host.connect(remote);
  host.message(remote, { t: 'hello', role: 'remote' });
  return { storage, host, remote, state: () => remote.last('state').state };
}

test('poser un plan : ses formes, son moment et sa météo, gardés dans le profil, puis un autre plan sans question', () => {
  const { storage, host, remote, state } = setup();
  host.message(remote, { t: 'app', app: 'game' });
  assert.strictEqual(state().mode, 'edit', 'sans terrain, le jeu commence par le calage');
  host.message(remote, { t: 'plan', id: 'banquise' });
  let st = state();
  assert.strictEqual(st.profile, 'Chambre');
  assert.strictEqual(st.plan, 'banquise');
  assert.strictEqual(st.shapes.length, PLANS.byId('banquise').shapes.length);
  assert.deepStrictEqual(st.shapes.map((s) => s.name), PLANS.byId('banquise').shapes.map((s) => s.name));
  assert.ok(st.shapes.every((s) => s.locked), 'formes validées : on ne les déplace pas par erreur');
  assert.strictEqual(st.game.weather, 'neige');
  assert.strictEqual(st.mode, 'game', 'on voit tout de suite le plan dans le jeu');
  host.flush();
  assert.strictEqual(storage.files.Chambre.plan, 'banquise');

  // Les points du plan sont copiés : déplacer une forme ne change pas le plan lui-même.
  host.message(remote, { t: 'mode', mode: 'edit' });
  host.message(remote, { t: 'lock', locked: false });
  const before = JSON.stringify(PLANS.byId('banquise').shapes);
  host.message(remote, { t: 'plan', id: 'volcan' });
  st = state();
  assert.strictEqual(st.plan, 'volcan', 'déverrouiller ne retouche rien : on change de plan sans question');
  assert.strictEqual(st.game.weather, 'clair');
  assert.strictEqual(st.game.time, 'night');
  host.message(remote, { t: 'mode', mode: 'edit' });
  host.message(remote, { t: 'lock', locked: false });
  host.message(remote, { t: 'move', dx: 0.05, dy: 0 });
  assert.strictEqual(JSON.stringify(PLANS.byId('banquise').shapes), before);
  assert.strictEqual(state().plan, '', 'forme déplacée : ce n\'est plus le plan tel quel');

  // Un plan inconnu ne change rien.
  host.message(remote, { t: 'plan', id: 'nulle-part' });
  assert.strictEqual(state().shapes.length, PLANS.byId('volcan').shapes.length);
});

test('un calage fait à la main reste intact : le plan s\'ouvre dans « Mur blanc », puis « Mur blanc 2 »', () => {
  const hand = { version: 1, shapes: [{ type: 'ligne', name: 'Étagère', points: [[0.2, 0.5], [0.4, 0.5]], locked: true, game: { mat: 'bois' } }] };
  const { storage, host, remote, state } = setup({ Chambre: hand });
  assert.strictEqual(state().shapes.length, 1);
  host.message(remote, { t: 'plan', id: 'prairie', own: true });
  let st = state();
  assert.strictEqual(st.profile, 'Mur blanc');
  assert.strictEqual(st.plan, 'prairie');
  host.flush();
  assert.deepStrictEqual(storage.files.Chambre.shapes.map((s) => s.name), ['Étagère'], 'la chambre garde son calage');
  assert.strictEqual(storage.files['Mur blanc'].plan, 'prairie');

  // Mur blanc retouché à la main, puis un plan demandé depuis la chambre : un deuxième profil.
  host.message(remote, { t: 'world', mat: 'pierre' });
  assert.strictEqual(state().plan, '');
  host.message(remote, { t: 'profile', name: 'Chambre' });
  host.message(remote, { t: 'plan', id: 'grotte', own: true });
  st = state();
  assert.strictEqual(st.profile, 'Mur blanc 2');
  assert.strictEqual(st.plan, 'grotte');
  host.flush();
  assert.strictEqual(storage.files['Mur blanc'].shapes[0].game.mat, 'pierre', 'les retouches de Mur blanc sont gardées');

  // Sans own, la télécommande a demandé de remplacer : on remplace dans le profil en cours.
  host.message(remote, { t: 'profile', name: 'Chambre' });
  host.message(remote, { t: 'plan', id: 'arene' });
  assert.strictEqual(state().profile, 'Chambre');
  assert.strictEqual(state().plan, 'arene');
});
