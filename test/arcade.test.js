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
  const files = ['curves.js', 'templates.js', 'game/world.js', 'modes.js', 'art/art.js', 'arcade/arcade.js', 'arcade/outils.js', 'arcade/combat/persos.js', 'arcade/combat/moteur.js']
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
      if (rnd() < 0.3) S.ARCADE.setInput(src, Math.floor(rnd() * 64)); // ◀ ▶ Saut Tir ▲ ▼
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

test('combat : seul, on affronte l\'ordinateur, et les coups font perdre de la vie', () => {
  const S = load();
  assert.ok(S.COMBAT_ORDER.length >= 10, 'les personnages découpés sont listés');
  S.ARCADE.enter();
  const ctx = fakeContext();
  const state = { shapes: ROOM, arcade: { game: 'combat' }, game: { floor: true }, pads: 1 };
  S.ARCADE.aim('p1', 0.5, 0.5);
  let A;
  let lowest = 100;
  for (let t = 0; t < 70; t += 1 / 30) {
    const k = Math.round(t * 30);
    A = S.ARCADE.debug();
    const list = A.game ? A.game.state.fighters : [];
    const f = list.find((x) => !x.bot);
    const foe = list.find((x) => x.bot);
    // Valide le choix, puis fonce sur le robot en frappant.
    let m = k % 10 === 0 ? 8 : 0;
    if (f && foe) m |= foe.x > f.x ? 2 : 1;
    S.ARCADE.setInput('p1', m);
    S.ARCADE.frame(ctx, 1280, 720, 1 / 30, state, 1);
    if (foe) lowest = Math.min(lowest, foe.hp);
    if (A.status === 'end') break; // combat gagné : on ne relance pas une partie
  }
  const fighters = A.game.state.fighters;
  assert.strictEqual(fighters.length, 2);
  assert.ok(fighters.some((f) => f.bot), 'le robot est là');
  assert.ok(lowest < 100, 'le robot a été touché (vie la plus basse : ' + lowest + ')');
});

test('combat : à deux, on attend le joueur 2, puis pas d\'ordinateur', () => {
  const S = load();
  assert.strictEqual(S.COMBAT_ORDER.length, 31, '31 combattants');
  S.ARCADE.enter();
  const ctx = fakeContext();
  const state = { shapes: ROOM, arcade: { game: 'combat' }, game: { floor: true }, pads: 2 };
  S.ARCADE.aim('p1', 0.5, 0.5);
  const run = (seconds, inputs) => {
    for (let t = 0; t < seconds; t += 1 / 30) {
      for (const id in inputs) S.ARCADE.setInput(id, inputs[id](Math.round(t * 30)));
      S.ARCADE.frame(ctx, 1280, 720, 1 / 30, state, 1);
    }
  };
  // L'explication du jeu d'abord : J1 la passe avec Tir.
  run(1.5, { p1: () => 0 });
  const A = S.ARCADE.debug();
  assert.ok(A.intro > 0, 'l\'explication est affichée');
  run(0.3, { p1: (k) => (k < 3 ? 8 : 0) });
  assert.strictEqual(A.intro, 0, 'Tir passe l\'explication');
  run(3, { p1: () => 0 });
  const st = A.game.state;
  assert.strictEqual(st.step, 'mode');
  // J1 passe sur « contre un joueur 2 » et valide.
  run(0.5, { p1: (k) => (k < 3 ? 2 : 0) });
  run(0.5, { p1: (k) => (k < 3 ? 8 : 0) });
  assert.strictEqual(st.step, 'pick');
  assert.strictEqual(st.mode, 'duo');
  // Seul, J1 valide son combattant : le combat ne part pas sans le joueur 2, même après le compte à rebours.
  run(0.5, { p1: (k) => (k < 3 ? 8 : 0) });
  run(30, { p1: () => 0 });
  assert.strictEqual(st.phase, 'choose');
  // Le joueur 2 arrive et valide.
  S.ARCADE.aim('p2', 0.5, 0.5);
  run(0.5, { p2: (k) => (k < 3 ? 4 : 0) });
  run(0.5, { p2: (k) => (k < 3 ? 8 : 0) });
  assert.notStrictEqual(st.phase, 'choose');
  assert.strictEqual(st.fighters.length, 2);
  assert.ok(st.fighters.every((f) => !f.bot), 'pas d\'ordinateur');
});

// Un joueur automatique : valide les choix, fonce sur l'adversaire le plus proche et frappe.
function brawl(S, id, players, seconds) {
  const ctx = fakeContext();
  const state = { shapes: ROOM, arcade: { game: id }, game: { floor: true }, pads: players };
  S.ARCADE.enter();
  for (let i = 1; i <= players; i++) S.ARCADE.aim('p' + i, 0.5, 0.5);
  let A;
  for (let t = 0; t < seconds; t += 1 / 30) {
    const k = Math.round(t * 30);
    A = S.ARCADE.debug();
    const st = A.game && A.game.state;
    for (let i = 1; i <= players; i++) {
      let m = 0;
      const f = st && st.fighters.find((x) => x.p && x.p.src === 'p' + i);
      if (!st || st.phase === 'choose') m = (k + i * 3) % 12 === 0 ? 8 : 0;
      else if (f) {
        const foes = st.fighters.filter((o) => o !== f && !o.out && o.hp > 0 && (f.team == null || o.team !== f.team));
        foes.sort((a, b) => Math.abs(a.x - f.x) - Math.abs(b.x - f.x));
        const o = foes[0];
        if (o) {
          const dx = o.x - f.x;
          if (Math.abs(dx) > A.u * 0.9) m |= dx > 0 ? 2 : 1;
          else if (k % 4 === 0) m |= 8;
          if (o.y < f.y - A.u && k % 20 === 0) m |= 4;
        }
      }
      S.ARCADE.setInput('p' + i, m);
    }
    S.ARCADE.frame(ctx, 1280, 720, 1 / 30, state, 1);
    if (A.status === 'end') break;
  }
  return A;
}

test('jeux de combat : chacun va jusqu\'à la fin, avec un gagnant fêté', () => {
  const S = load();
  const colline = brawl(S, 'colline', 1, 200);
  assert.strictEqual(colline.status, 'end', 'roi de la colline terminé');
  assert.ok(colline.game.state.fighters.some((f) => f.score >= 25 || f.score > 0), 'des points sous la couronne');
  assert.ok(colline.winner, 'un gagnant');

  const survie = brawl(S, 'survie', 2, 400);
  assert.ok(survie.game.waves.wave >= 2, 'au moins une vague passée (vague ' + survie.game.waves.wave + ')');
  assert.ok(survie.game.waves.kills > 0, 'des ennemis battus');

  const tournoi = brawl(S, 'tournoi', 1, 400);
  assert.strictEqual(tournoi.status, 'end');
  assert.ok(tournoi.game.tournoi.ladder.length === 6, 'six adversaires');

  const ej = brawl(S, 'ejection', 1, 300);
  assert.strictEqual(ej.status, 'end', 'éjection terminée');
  assert.ok(ej.game.state.fighters.some((f) => f.out || f.lives < 3), 'quelqu\'un a été éjecté');
  assert.ok(ej.confetti && ej.confetti.length, 'la fête de fin est prête');
});

test('fin de partie : à plusieurs, le joueur qui a le plus de points est annoncé et sa manette le sait', () => {
  const S = load();
  play(S, 'quiz', ROOM, 2, 3);
  const A = S.ARCADE.debug();
  A.status = 'play';
  A.players[0].pts = 3;
  A.players[1].pts = 7;
  S.ARCADE.kit.finish('Fin du quiz !');
  assert.strictEqual(A.winner, A.players[1]);
  assert.strictEqual(A.players[1].won, true);
  assert.strictEqual(A.players.filter((p) => p.won).length, 1);
  const ctx = fakeContext();
  S.ARCADE.frame(ctx, 1280, 720, 1 / 30, { shapes: ROOM, arcade: { game: 'quiz' }, game: { floor: true }, pads: 2 }, 1);
  const hud = S.ARCADE.debug();
  assert.ok(hud.endT > 0);
});

test('manettes branchées : chacune a son joueur tout de suite, sans appuyer', () => {
  const S = load();
  const ctx = fakeContext();
  const state = { shapes: ROOM, arcade: { game: 'combat' }, game: { floor: true }, pads: 3 };
  S.ARCADE.enter();
  ['pad1', 'pad2', 'pad3'].forEach((src) => S.ARCADE.connect(src));
  S.ARCADE.frame(ctx, 1280, 720, 1 / 30, state, 1);
  const A = S.ARCADE.debug();
  assert.strictEqual(A.players.map((p) => p.src + ':' + p.n).join(' '), 'pad1:1 pad2:2 pad3:3');
  S.ARCADE.connect('pad2');
  assert.strictEqual(A.players.length, 3, 'une manette déjà là ne compte qu\'une fois');
});

test('stick dans tous les sens : ▲ saute ou monte dans la grille, ▼ plonge, le serpent va où l\'on pousse', () => {
  const S = load();
  const K = S.ARCADE.KEY;
  const X = S.ARCADE.kit;
  assert.strictEqual(X.stickAngle(0), null, 'stick au milieu : pas de sens');
  assert.ok(Math.abs(X.stickAngle(K.UP) + Math.PI / 2) < 1e-9, '▲ : vers le haut');
  assert.ok(Math.abs(X.stickAngle(K.DOWN | K.LEFT) - (3 * Math.PI) / 4) < 1e-9, '▼◀ : en bas à gauche');
  assert.ok(Math.abs(X.turnToward(0, Math.PI / 2, 0.1) - 0.1) < 1e-9, 'on tourne petit à petit');
  assert.ok(Math.abs(X.turnToward(3, -3, 1) - (3 + 2 * Math.PI - 6)) < 1e-9, 'par le plus court chemin');

  const ctx = fakeContext();
  const room = (id) => ({ shapes: ROOM, arcade: { game: id }, game: { floor: true }, pads: 1 });
  // ▲ fait comme Saut dans les jeux où l'on saute, pas dans ceux où le stick dirige.
  S.ARCADE.enter();
  S.ARCADE.frame(ctx, 1280, 720, 1 / 30, room('bille'), 1);
  S.ARCADE.setInput('p1', K.UP);
  assert.ok(S.ARCADE.debug().players[0].mask & K.JUMP, 'bille : ▲ fait un bond');
  S.ARCADE.frame(ctx, 1280, 720, 1 / 30, room('serpent'), 1);
  S.ARCADE.setInput('p1', 0);
  S.ARCADE.setInput('p1', K.UP);
  assert.ok(!(S.ARCADE.debug().players[0].mask & K.JUMP), 'serpent : ▲ dirige, il ne fait pas sauter');
  // Le serpent finit par aller dans le sens du stick : vers le haut, puis en bas à gauche
  // (dans une pièce vide, pour qu'il ne rebondisse pas sur un meuble).
  const empty = { shapes: [], arcade: { game: 'serpent' }, game: { floor: true }, pads: 1 };
  // Le serpent apparaît au hasard : on le remet au milieu avant de mesurer, pour qu'il ne touche
  // pas un bord (il le longerait) pendant qu'il tourne.
  const heading = (mask) => {
    for (let i = 0; i < 300 && S.ARCADE.debug().status !== 'play'; i++) {
      const A = S.ARCADE.debug();
      if (A.intro > 0) A.intro = 0;
      S.ARCADE.frame(ctx, 1280, 720, 1 / 30, empty, 1);
    }
    const A = S.ARCADE.debug();
    A.game.state.snakes.p1.pts = [[A.W / 2, A.H / 2]];
    for (let i = 0; i < 45; i++) {
      S.ARCADE.setInput('p1', mask);
      S.ARCADE.frame(ctx, 1280, 720, 1 / 30, empty, 1);
    }
    const sn = S.ARCADE.debug().game.state.snakes.p1;
    return Math.atan2(Math.sin(sn.dir), Math.cos(sn.dir));
  };
  assert.ok(Math.abs(heading(K.UP) + Math.PI / 2) < 0.3, '▲ : le serpent monte');
  assert.ok(Math.abs(heading(K.DOWN | K.LEFT) - (3 * Math.PI) / 4) < 0.3, '▼◀ : il descend vers la gauche');

  // Combat : ▼ puis ▲ dans la grille des combattants, puis ▲ saute et ▼ plonge en l'air.
  const state = room('combat');
  let A;
  const step = (m) => {
    S.ARCADE.setInput('p1', m);
    A = S.ARCADE.debug();
    if (A.intro > 0) A.intro = 0;
    S.ARCADE.frame(ctx, 1280, 720, 1 / 30, state, 1);
    A = S.ARCADE.debug();
    return A.game.state;
  };
  let st = step(0);
  for (let i = 0; i < 90 && A.status !== 'play'; i++) st = step(0);
  assert.strictEqual(A.status, 'play');
  step(K.FIRE); // contre l'ordinateur
  st = step(0);
  assert.strictEqual(st.step, 'pick');
  const p = A.players[0];
  const start = p.pick;
  step(K.DOWN); step(0);
  assert.notStrictEqual(p.pick, start, '▼ descend d\'une ligne');
  step(K.UP); step(0);
  assert.strictEqual(p.pick, start, '▲ remonte d\'une ligne');
  step(K.FIRE); step(0);
  for (let i = 0; i < 200 && st.phase !== 'fight'; i++) st = step(0);
  assert.strictEqual(st.phase, 'fight');
  const me = () => st.fighters.find((f) => !f.bot);
  for (let i = 0; i < 60 && !me().onGround; i++) st = step(0);
  assert.ok(me().onGround, 'posé avant de sauter');
  st = step(K.UP);
  assert.ok(!me().onGround && me().vy < 0, '▲ : il saute');
  st = step(0);
  const vy = me().vy;
  st = step(K.DOWN);
  assert.ok(me().vy > vy + 1, '▼ en l\'air : il plonge');
  S.ARCADE.leave();
});

test('course : en poussant le stick vers la porte suivante, la voiture fait ses 3 tours sans rester collée à un meuble', () => {
  const S = load();
  const K = S.ARCADE.KEY;
  const ctx = fakeContext();
  const state = { shapes: ROOM, arcade: { game: 'course' }, game: { floor: true }, pads: 1 };
  S.ARCADE.enter();
  S.ARCADE.connect('p1');
  let car = null;
  let still = 0;
  let longest = 0;
  for (let i = 0; i < 180 * 30; i++) {
    const A = S.ARCADE.debug();
    if (A.intro > 0) A.intro = 0;
    if (A.status === 'end' || (car && car.done)) break;
    const G = A.game ? A.game.state : null;
    car = G ? G.cars.p1 : null;
    let m = 0;
    if (car && A.status === 'play') {
      // Comme sur le téléphone : le stick dans une des 8 directions, vers la porte suivante.
      const g = G.gates[car.next];
      const k = Math.round(Math.atan2(g.y - car.y, g.x - car.x) / (Math.PI / 4));
      const dx = Math.round(Math.cos((k * Math.PI) / 4));
      const dy = Math.round(Math.sin((k * Math.PI) / 4));
      m = (dx > 0 ? K.RIGHT : dx < 0 ? K.LEFT : 0) | (dy > 0 ? K.DOWN : dy < 0 ? K.UP : 0);
    }
    const before = car ? [car.x, car.y] : null;
    S.ARCADE.setInput('p1', m);
    S.ARCADE.frame(ctx, 1280, 720, 1 / 30, state, 1);
    if (car && before && A.status === 'play') {
      still = Math.hypot(car.x - before[0], car.y - before[1]) < 0.5 ? still + 1 : 0;
      longest = Math.max(longest, still);
    }
  }
  assert.ok(car && car.done, 'la voiture a fini la course (tours : ' + (car && car.lap) + ')');
  assert.ok(longest < 30, 'jamais bloquée plus d\'une seconde (' + longest + ' images)');
});

test('seules les manettes ouvertes sont des joueurs : pas de fantôme, ni de joueur souris avec un téléphone', () => {
  const S = load();
  const ctx = fakeContext();
  const room = (pads) => ({ shapes: ROOM, arcade: { game: 'combat' }, game: { floor: true }, pads });
  S.ARCADE.enter();
  S.ARCADE.frame(ctx, 1280, 720, 1 / 30, room(0), 1);
  const A = S.ARCADE.debug();
  S.ARCADE.mouse(300, 300, null);
  assert.strictEqual(A.players.length, 0, 'bouger la souris sur le projecteur ne crée pas de joueur');
  S.ARCADE.mouse(300, 300, true);
  assert.strictEqual(A.players.map((p) => p.src).join(' '), 'mouse', 'sans téléphone, un clic pour essayer');

  // Deux anciennes connexions d'un même téléphone, et la seule vraiment ouverte.
  ['pad1', 'pad2', 'pad3'].forEach((src) => S.ARCADE.connect(src));
  S.ARCADE.prune(['pad3']);
  assert.strictEqual(A.players.map((p) => p.src + ':' + p.n).join(' '), 'pad3:1', 'un seul téléphone : un seul joueur, le joueur 1');
  S.ARCADE.frame(ctx, 1280, 720, 1 / 30, room(1), 1);
  S.ARCADE.mouse(300, 300, true);
  assert.strictEqual(A.players.length, 1, 'avec un téléphone branché, la souris ne devient pas un joueur');
  S.ARCADE.setInput('gp0', 1);
  S.ARCADE.prune(['pad3']);
  assert.strictEqual(A.players.length, 2, 'une manette USB reste un joueur');
});

test('explication avant le jeu : elle passe seule, les manettes savent qu\'elles doivent clignoter, et on ne la revoit pas en rejouant', () => {
  const S = load();
  const ctx = fakeContext();
  const state = { shapes: ROOM, arcade: { game: 'quiz' }, game: { floor: true }, pads: 2 };
  S.ARCADE.enter();
  S.ARCADE.connect('pad1');
  S.ARCADE.connect('pad2');
  let hud = null;
  S.ARCADE.onHud = (h) => { hud = h; };
  S.ARCADE.frame(ctx, 1280, 720, 1 / 30, state, 1);
  const A = S.ARCADE.debug();
  assert.ok(A.intro > 5, 'le temps de lire');
  for (let t = 0; t < 1; t += 1 / 30) S.ARCADE.frame(ctx, 1280, 720, 1 / 30, state, 1);
  assert.strictEqual(hud.status, 'intro', 'les manettes clignotent');
  assert.ok(hud.msg.length > 20, 'la règle arrive aussi sur la manette');
  for (let t = 0; t < 20; t += 1 / 30) S.ARCADE.frame(ctx, 1280, 720, 1 / 30, state, 1);
  assert.strictEqual(A.intro, 0, 'elle passe toute seule');
  assert.strictEqual(A.status, 'play');
  S.ARCADE.command('restart');
  assert.strictEqual(A.intro, 0, 'pas d\'explication quand on rejoue');
  S.ARCADE.frame(ctx, 1280, 720, 1 / 30, Object.assign({}, state, { arcade: { game: 'serpent' } }), 1);
  assert.ok(A.intro > 0, 'un autre jeu : nouvelle explication');
});

// Joue une table : passe l'explication, puis laisse jouer chaque manette avec une petite règle.
function tableGame(S, id, pads, seconds, act) {
  const ctx = fakeContext();
  const state = { shapes: ROOM, arcade: { game: id }, game: { floor: true }, pads: pads.length };
  S.ARCADE.enter();
  pads.forEach((src) => S.ARCADE.connect(src));
  const A = S.ARCADE.debug();
  for (let t = 0; t < seconds; t += 1 / 30) {
    S.ARCADE.frame(ctx, 1280, 720, 1 / 30, state, 1);
    if (A.intro > 0 && t > 1) S.ARCADE.choice(pads[0], 100);
    if (A.status === 'play' && Math.round(t * 30) % 12 === 0) {
      A.players.forEach((p) => {
        const view = A.game.padFor(A, p);
        const i = act(view);
        if (i >= 0) S.ARCADE.choice(p.src, i);
      });
    }
    if (A.status === 'end') break;
  }
  return A;
}

test('dernière carte : seul contre deux robots, chacun sa main cachée, la partie va jusqu\'au gagnant', () => {
  const S = load();
  let seenHand = 0;
  const A = tableGame(S, 'cartes', ['pad1'], 900, (view) => {
    if (!seenHand) seenHand = view.hand.length;
    const k = view.opts.indexOf('Dernière carte !');
    if (k >= 0) return 100 + k;
    const play = view.hand.findIndex((c) => c.endsWith('*'));
    if (play >= 0) return play;
    return view.opts.length ? 100 : -1;
  });
  assert.strictEqual(A.W, 1280, 'à plat sur tout l\'écran, sans les repères');
  assert.strictEqual(A.frame, null);
  assert.strictEqual(seenHand, 7, 'sept cartes en main au départ, sur la manette');
  const st = A.game.state;
  assert.strictEqual(st.seats.length, 3, 'un joueur et deux robots');
  assert.strictEqual(A.status, 'end', 'la partie se termine');
  assert.ok(A.winner, 'un gagnant est fêté');
  assert.ok(st.seats.some((s) => s.hand.length === 0), 'le gagnant n\'a plus de carte');
});

test('petits chevaux (Parchís) : deux dés, on choisit les pas puis le pion, un pion pris donne 20 pas', () => {
  const S = load();
  const ctx = fakeContext();
  const state = { shapes: ROOM, arcade: { game: 'chevaux' }, game: { floor: true }, pads: 2 };
  S.ARCADE.enter();
  S.ARCADE.connect('pad1');
  S.ARCADE.connect('pad2');
  const A = S.ARCADE.debug();
  const run = (sec) => { for (let t = 0; t < sec; t += 1 / 30) S.ARCADE.frame(ctx, 1280, 720, 1 / 30, state, 1); };
  run(1.2);
  S.ARCADE.choice('pad1', 100); // passe l'explication
  run(2.6);
  const st = A.game.state;
  assert.strictEqual(st.seats.length, 2);
  assert.deepStrictEqual(st.seats.map((s) => s.k).join(), '0,2', 'à deux, face à face');
  const me = st.seats[st.turn];
  const other = st.seats[1 - st.turn];
  const opts = () => A.game.padFor(A, me.p).opts;
  // Touche le bouton dont le libellé commence par… (comme sur le téléphone).
  const pick = (start) => {
    const k = opts().findIndex((o) => o.startsWith(start));
    assert.ok(k >= 0, '« ' + start + ' » dans ' + opts().join(' | '));
    S.ARCADE.choice(me.p.src, 100 + k);
  };
  const roll = (a, b) => {
    st.force = [a, b];
    pick('🎲 Lancer les dés');
    run(1);
  };
  // Un double 6 : on sort un pion avec chaque dé, puis on rejoue.
  roll(6, 6);
  assert.strictEqual(opts().join('|'), 'Sortir un pion', 'un seul nombre de pas (6) : pas de bouton de pas');
  pick('Sortir un pion');
  run(1);
  pick('Sortir un pion');
  run(1);
  assert.strictEqual(me.pawns.filter((r) => r === 0).length, 2, 'deux pions sur la case de départ');
  assert.strictEqual(st.seats[st.turn], me, 'un double fait rejouer');
  assert.strictEqual(st.phase, 'roll');
  // Un pion adverse trois cases plus loin. Avec 3 et 1, on choisit d'abord le nombre de pas.
  const target = (1 + 13 * me.k + 3) % 52;
  other.pawns[0] = (target - (1 + 13 * other.k) + 52) % 52;
  roll(3, 1);
  assert.strictEqual(opts().slice(0, 2).join('|'), '🎲 3 pas ✓|🎲 1 pas', 'les deux nombres de pas, le premier choisi');
  pick('🎲 1 pas');
  assert.strictEqual(opts()[1], '🎲 1 pas ✓', 'on peut changer de nombre de pas');
  pick('🎲 3 pas');
  pick('Pion 1 → prend un pion');
  run(1.5);
  assert.strictEqual(other.pawns[0], -1, 'le pion pris rentre à la maison');
  assert.ok(opts().includes('⭐ 20 pas ✓'), 'un pion pris donne 20 pas de bonus, déjà choisis : ' + opts().join(' | '));
  assert.ok(opts().includes('🎲 1 pas'), 'le dé de 1 reste à jouer');
  // Les 20 pas : on choisit le pion qui les fait (le pion 2, encore sur la case de départ).
  pick('Pion 2');
  run(4);
  assert.strictEqual(me.pawns.slice().sort((a, b) => a - b).join(), '-1,-1,3,20', 'le pion 2 a fait les 20 pas');
  // Reste le 1 : il se joue sur l'un des pions, puis c'est au tour de l'autre (pas de double).
  pick('Pion');
  run(1);
  assert.strictEqual(st.counts.length, 0, 'plus rien à jouer');
  assert.strictEqual(st.seats[st.turn], other, 'sans double, c\'est au suivant');
  // Un pion arrivé au centre donne 10 pas de bonus.
  st.turn = st.seats.indexOf(me);
  st.phase = 'roll';
  me.pawns = [53, 10, -1, -1];
  roll(3, 5);
  pick('🎲 3 pas');
  pick('Pion 1 → au centre');
  run(1.5);
  assert.ok(opts().includes('🏁 10 pas ✓'), 'arriver au centre donne 10 pas : ' + opts().join(' | '));
  // Victoire : trois pions arrivés, le dernier à trois cases du centre.
  st.turn = st.seats.indexOf(me);
  st.phase = 'roll';
  st.counts = [];
  me.pawns = [56, 56, 56, 53];
  roll(3, 2);
  pick('🎲 3 pas');
  pick('Pion 4 → au centre');
  run(1.5);
  assert.strictEqual(A.status, 'end', 'quatre pions au centre : partie gagnée');
  assert.strictEqual(A.winner, me.p);
  assert.strictEqual(me.p.pts, 4);
});

test('petits chevaux : avec un 6 et un 3, le 6 sort un pion et le 3 le fait avancer', () => {
  const S = load();
  const ctx = fakeContext();
  const state = { shapes: ROOM, arcade: { game: 'chevaux' }, game: { floor: true }, pads: 2 };
  S.ARCADE.enter();
  S.ARCADE.connect('pad1');
  S.ARCADE.connect('pad2');
  const A = S.ARCADE.debug();
  const run = (sec) => { for (let t = 0; t < sec; t += 1 / 30) S.ARCADE.frame(ctx, 1280, 720, 1 / 30, state, 1); };
  run(1.2);
  S.ARCADE.choice('pad1', 100);
  run(2.6);
  const st = A.game.state;
  const me = st.seats[st.turn];
  st.force = [6, 3];
  S.ARCADE.choice(me.p.src, 100);
  run(1);
  // Tous les pions à la maison : seul le 6 sert d'abord (il se joue tout seul), puis le 3 sur ce pion.
  assert.strictEqual(A.game.padFor(A, me.p).opts.join('|'), 'Sortir un pion');
  run(4);
  assert.strictEqual(me.pawns.slice().sort((a, b) => a - b).join(), '-1,-1,-1,3', 'sorti avec le 6, avancé de 3');
  assert.notStrictEqual(st.seats[st.turn], me, 'puis c\'est au suivant');
});

test('petits chevaux : trois doubles de suite, on passe son tour', () => {
  const S = load();
  const ctx = fakeContext();
  const state = { shapes: ROOM, arcade: { game: 'chevaux' }, game: { floor: true }, pads: 2 };
  S.ARCADE.enter();
  S.ARCADE.connect('pad1');
  S.ARCADE.connect('pad2');
  const A = S.ARCADE.debug();
  const run = (sec) => { for (let t = 0; t < sec; t += 1 / 30) S.ARCADE.frame(ctx, 1280, 720, 1 / 30, state, 1); };
  run(1.2);
  S.ARCADE.choice('pad1', 100);
  run(2.6);
  const st = A.game.state;
  const me = st.seats[st.turn];
  // Un pion très loin, dans sa colonne : un double 1 se joue tout seul (un seul coup possible).
  me.pawns = [40, -1, -1, -1];
  for (let k = 0; k < 2; k++) {
    st.force = [1, 1];
    S.ARCADE.choice(me.p.src, 100);
    run(4.5);
    assert.strictEqual(st.seats[st.turn], me, 'double ' + (k + 1) + ' : on rejoue');
    assert.strictEqual(st.phase, 'roll', 'double ' + (k + 1) + ' joué, on relance');
  }
  st.force = [1, 1];
  S.ARCADE.choice(me.p.src, 100);
  run(1.5);
  assert.notStrictEqual(st.seats[st.turn], me, 'au troisième double, on passe son tour');
  assert.strictEqual(me.pawns[0], 44, 'les deux premiers doubles ont été joués (4 pas), pas le troisième');
});

test('petits chevaux : seul, un robot joue en face et la partie avance', () => {
  const S = load();
  // Le joueur touche le premier pion proposé (pas un bouton « nombre de pas »).
  const A = tableGame(S, 'chevaux', ['pad1'], 240, (view) => {
    const k = view.opts.findIndex((o) => !/ pas( ✓)?$/.test(o));
    return k >= 0 ? 100 + k : -1;
  });
  const st = A.game.state;
  assert.strictEqual(st.seats.length, 2);
  assert.ok(st.seats.some((s) => s.bot), 'un robot');
  assert.ok(st.seats.every((s) => s.pawns.some((r) => r >= 0)), 'les deux ont sorti des pions');
});
