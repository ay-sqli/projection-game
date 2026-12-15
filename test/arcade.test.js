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

// Petits chevaux avec des règles choisies : comme arcade.js, on range A.rules puis on (re)lance la
// partie. Renvoie de quoi jouer : lancer des dés forcés, lire et toucher les boutons de la manette.
function chevauxWith(S, rules, pads) {
  const ctx = fakeContext();
  const state = { shapes: ROOM, arcade: { game: 'chevaux' }, game: { floor: true }, pads: pads.length };
  S.ARCADE.enter();
  pads.forEach((src) => S.ARCADE.connect(src));
  const A = S.ARCADE.debug();
  const run = (sec) => { for (let t = 0; t < sec; t += 1 / 30) S.ARCADE.frame(ctx, 1280, 720, 1 / 30, state, 1); };
  run(1.2);
  S.ARCADE.choice(pads[0], 100); // passe l'explication
  run(2.6);
  A.rules = rules;
  A.game.start(A);
  const st = A.game.state;
  const opts = (seat) => A.game.padFor(A, seat.p).opts;
  const pick = (seat, start) => {
    const k = opts(seat).findIndex((o) => o.startsWith(start));
    assert.ok(k >= 0, '« ' + start + ' » dans ' + opts(seat).join(' | '));
    S.ARCADE.choice(seat.p.src, 100 + k);
  };
  const roll = (seat, a, b) => {
    st.force = [a, b];
    pick(seat, '🎲 Lancer les dés');
    run(1);
  };
  return { A, st, run, opts, pick, roll };
}

// La place des pions d'un joueur pour être sur la case abs du parcours.
const relAt = (seat, abs) => (abs - (1 + 13 * seat.k) + 52) % 52;

test('petits chevaux, règles : on sort un pion sur un 5 (Parchís), plus sur un 6', () => {
  const S = load();
  const { A, st, run, opts, roll } = chevauxWith(S, { exit: 5 }, ['pad1', 'pad2']);
  const me = st.seats[st.turn];
  roll(me, 6, 6);
  assert.strictEqual(st.phase, 'none', 'un double 6 ne fait pas sortir de pion');
  assert.strictEqual(A.game.padMsg(A), 'Pas de 5 : encore un essai');
  run(1.5);
  assert.strictEqual(st.seats[st.turn], me, 'on réessaie');
  roll(me, 5, 2);
  assert.strictEqual(opts(me).join('|'), 'Sortir un pion', 'le 5 sort un pion');
  run(4);
  assert.strictEqual(me.pawns.slice().sort((a, b) => a - b).join(), '-1,-1,-1,2', 'sorti avec le 5, avancé de 2');
});

test('petits chevaux, règles : deux pions chacun, on gagne quand les deux sont au centre', () => {
  const S = load();
  const { A, st, run, pick, roll } = chevauxWith(S, { pawns: 2 }, ['pad1', 'pad2']);
  assert.ok(st.seats.every((s) => s.pawns.length === 2), 'deux pions par joueur');
  const me = st.seats[st.turn];
  me.pawns = [56, 53];
  roll(me, 3, 2);
  pick(me, '🎲 3 pas');
  pick(me, 'Pion 2 → au centre');
  run(1.5);
  assert.strictEqual(A.status, 'end', 'les deux pions au centre : partie gagnée');
  assert.strictEqual(A.winner, me.p);
  assert.strictEqual(me.p.pts, 2);
  assert.ok(/deux pions/.test(A.endSmall), A.endSmall);
});

test('petits chevaux, règles : un barrage ne se passe pas, et un 6 doit l\'ouvrir', () => {
  const S = load();
  const { st, run, opts, pick, roll } = chevauxWith(S, { walls: true }, ['pad1', 'pad2']);
  const me = st.seats[st.turn];
  const other = st.seats[1 - st.turn];
  // Deux pions adverses sur la même case, deux cases devant mon pion : ni 2 (s'y poser) ni 4 (passer).
  const wall = (1 + 13 * me.k + 7) % 52;
  me.pawns = [5, -1, -1, -1];
  other.pawns = [relAt(other, wall), relAt(other, wall), -1, -1];
  roll(me, 2, 4);
  assert.strictEqual(st.phase, 'none', 'aucun coup possible : ' + opts(me).join(' | '));
  run(2);
  assert.strictEqual(me.pawns[0], 5, 'le pion n\'a pas bougé');
  // Mon propre barrage : avec un 6, il faut l'ouvrir (pas sortir un pion, ni avancer le pion 3).
  st.turn = st.seats.indexOf(me);
  st.phase = 'roll';
  st.counts = [];
  other.pawns = [-1, -1, -1, -1];
  me.pawns = [10, 10, 20, -1];
  roll(me, 6, 1);
  const six = opts(me);
  assert.strictEqual(six[0], '🎲 6 pas ✓');
  assert.ok(six.includes('Pion 1 → ouvre le barrage'), six.join(' | '));
  assert.ok(!six.some((o) => o.startsWith('Pion 3') || o === 'Sortir un pion'), 'le 6 doit ouvrir le barrage : ' + six.join(' | '));
  pick(me, '🎲 1 pas');
  assert.ok(opts(me).includes('Pion 3'), 'le 1 se joue où l\'on veut : ' + opts(me).join(' | '));
});

test('petits chevaux, règles : le nombre de robots, dans la limite des quatre places', () => {
  let r = chevauxWith(load(), { bots: 2 }, ['pad1']);
  assert.strictEqual(r.st.seats.length, 3, 'un joueur et deux robots');
  assert.strictEqual(r.st.seats.filter((s) => s.bot).map((s) => s.name).join(), 'Robot 1,Robot 2');
  assert.strictEqual(new Set(r.st.seats.map((s) => s.color)).size, 3, 'trois couleurs différentes');
  assert.strictEqual(new Set(r.st.seats.map((s) => s.k)).size, 3, 'trois coins différents');
  r = chevauxWith(load(), { bots: 3 }, ['pad1', 'pad2']);
  assert.strictEqual(r.st.seats.length, 4, 'deux joueurs et seulement deux robots');
  assert.strictEqual(r.st.seats.filter((s) => s.bot).length, 2);
  r = chevauxWith(load(), { bots: 0 }, ['pad1']);
  assert.strictEqual(r.st.phase, 'wait', 'seul et sans robot : on attend');
  assert.ok(/deuxième joueur/.test(r.A.game.padFor(r.A, r.A.players[0]).say));
  r = chevauxWith(load(), { bots: 'auto' }, ['pad1', 'pad2']);
  assert.ok(r.st.seats.every((s) => !s.bot), 'à deux, pas de robot (comme avant)');
  r = chevauxWith(load(), {}, ['pad1']);
  assert.strictEqual(r.st.seats.filter((s) => s.bot).map((s) => s.name).join(), 'Robot', 'seul : un robot (comme avant)');
});

test('petits chevaux, règles : robots faciles ou forts, avec barrages et trois pions, la partie avance', () => {
  for (const lvl of ['facile', 'fort']) {
    const S = load();
    const { A, st, run } = chevauxWith(S, { bots: 3, botLvl: lvl, walls: true, pawns: 3 }, ['pad1']);
    assert.strictEqual(st.seats.length, 4);
    assert.ok(st.seats.every((s) => s.pawns.length === 3));
    const me = st.seats.find((s) => !s.bot);
    let moved = 0;
    for (let k = 0; k < 120 * 30 / 12 && A.status !== 'end'; k++) {
      run(12 / 30);
      if (st.mover && st.mover.seat.bot) moved++;
      const v = A.game.padFor(A, me.p);
      const i = v.opts.findIndex((o) => !/ pas( ✓)?$/.test(o));
      if (i >= 0) S.ARCADE.choice(me.p.src, 100 + i);
    }
    assert.ok(moved > 0, lvl + ' : les robots jouent');
    assert.ok(st.seats.some((s) => s.bot && s.pawns.some((r) => r >= 0)), lvl + ' : un robot a sorti un pion');
  }
});

test('petits chevaux : couleurs pour daltoniens, chaque place a aussi son symbole', () => {
  const S = load();
  S.REGLAGES = { safeColors: () => true, SYMBOLS: ['●', '▲', '■', '◆'], SAFE_COLORS: ['#f0e442', '#56b4e9', '#e69f00', '#cc79a7'] };
  const { A, st, run } = chevauxWith(S, { bots: 2 }, ['pad1', 'pad2']);
  run(1); // le dessin passe avec les symboles
  const syms = st.seats.map((s, i) => {
    st.turn = i;
    st.phase = 'roll';
    return A.game.padMsg(A).charAt(0);
  });
  assert.strictEqual(syms.slice().sort().join(''), '■▲◆●'.split('').sort().join(''), 'quatre symboles différents : ' + syms.join(' '));
  const me = st.seats.find((s) => !s.bot);
  st.turn = st.seats.indexOf(me);
  assert.ok(/^[●▲■◆] À toi/.test(A.game.padFor(A, me.p).say), A.game.padFor(A, me.p).say);
  run(0.5);
});

// ---------- règles, aide et « Temps pour réagir » : quiz, course, pêche, mémoire, cibles, lampe ----------

// Une pièce pour un petit jeu, avec les réglages (règles, questions du quiz) et les manettes (aide).
function roomFor(id, settings, padInfo) {
  return { shapes: ROOM, arcade: { game: id }, game: { floor: true }, pads: 2, settings: settings || null, padInfo: padInfo || {} };
}

// Fait tourner le jeu jusqu'au départ (explication passée, décompte fini).
function untilPlay(S, state) {
  const ctx = fakeContext();
  for (let i = 0; i < 400; i++) {
    const A = S.ARCADE.debug();
    if (A.intro > 0) A.intro = 0;
    S.ARCADE.frame(ctx, 1280, 720, 1 / 30, state, 1);
    if (A.status === 'play') break;
  }
  return S.ARCADE.debug();
}

test('quiz : nombre de questions, temps, thème, questions maison et jokers de l\'aide', () => {
  const S = load();
  S.ARCADE.enter();
  S.ARCADE.connect('pad1');
  let A = untilPlay(S, roomFor('quiz'));
  let st = A.game.state;
  assert.strictEqual(st.count, 10, 'dix questions par défaut');
  assert.strictEqual(st.ask, 14, '14 s par défaut');
  assert.strictEqual(st.pool.length, 45, 'toutes les questions');
  assert.strictEqual(st.answers.length, 4);
  assert.strictEqual(A.players[0].jokers, 1, 'un joker');

  // Géographie, 5 questions de 20 s, avec « Temps pour réagir » doublé.
  const react = S.ARCADE.kit.react;
  S.ARCADE.kit.react = (t) => t * 2;
  A = untilPlay(S, roomFor('quiz', { rules: { quiz: { count: 5, time: 20, theme: 'geo' } } }));
  st = A.game.state;
  S.ARCADE.kit.react = react;
  assert.strictEqual(st.count, 5);
  assert.strictEqual(st.ask, 40, '20 s, doublées');
  assert.ok(st.t > 30, 'le chrono part du temps allongé');
  assert.ok(st.pool.some((q) => q.q === 'Quelle est la capitale du Maroc ?'));
  assert.ok(!st.pool.some((q) => q.q === 'Combien font 7 × 8 ?'), 'pas de calcul en géographie');

  // Chaque thème a au moins dix questions, et les quatre font les 45.
  let total = 0;
  for (const theme of ['geo', 'nature', 'sciences', 'culture']) {
    A = untilPlay(S, roomFor('quiz', { rules: { quiz: { theme, count: 20 } } }));
    st = A.game.state;
    assert.ok(st.pool.length >= 10, theme + ' : ' + st.pool.length + ' questions');
    assert.strictEqual(st.count, st.pool.length, '20 demandées : on s\'arrête aux questions du thème');
    total += st.pool.length;
  }
  assert.strictEqual(total, 45);

  // Mes questions : seulement elles, un meuble par réponse.
  const mine = { rules: { quiz: { theme: 'miennes' } }, questions: [{ q: 'Ma question ?', a: ['Oui', 'Non'] }, { q: 'Et celle-ci ?', a: ['A', 'B', 'C'] }] };
  A = untilPlay(S, roomFor('quiz', mine));
  st = A.game.state;
  assert.strictEqual(st.pool.length, 2);
  assert.strictEqual(st.count, 2, 'pas plus de questions qu\'on en a écrit');
  assert.ok(['Ma question ?', 'Et celle-ci ?'].includes(st.q));
  assert.strictEqual(st.zones.length, st.answers.length, 'un meuble par réponse');
  assert.ok(st.answers.length === 2 || st.answers.length === 3);
  assert.strictEqual(st.answers.filter((a) => a.good).length, 1);
  // « Tous » : elles s'ajoutent aux autres.
  A = untilPlay(S, roomFor('quiz', Object.assign({}, mine, { rules: { quiz: { theme: 'tout' } } })));
  assert.strictEqual(A.game.state.pool.length, 47);
  // « Mes questions » sans questions : toutes les autres, et on le dit au départ.
  A = untilPlay(S, roomFor('quiz', { rules: { quiz: { theme: 'miennes', count: 5 } } }));
  assert.strictEqual(A.game.state.pool.length, 45);
  assert.ok(A.toasts.some((t) => /Pas encore de questions à toi/.test(t.text)), A.toasts.map((t) => t.text).join(' | '));

  // L'aide : un ou deux jokers de plus, et toujours un seul par question.
  S.ARCADE.connect('pad2');
  A = untilPlay(S, roomFor('quiz', { rules: { quiz: { count: 15 } } }, { pad1: { help: 2 }, pad2: { help: 1 } }));
  const p1 = A.players.find((p) => p.src === 'pad1');
  const p2 = A.players.find((p) => p.src === 'pad2');
  assert.strictEqual(p1.jokers, 3);
  assert.strictEqual(p2.jokers, 2);
  A.game.press(A, p1, S.ARCADE.KEY.JUMP);
  A.game.press(A, p1, S.ARCADE.KEY.JUMP);
  assert.strictEqual(p1.jokers, 2, 'un seul joker par question');
  assert.ok(p1.double);
});

test('course : nombre de tours, robot toujours ou jamais, et l\'aide donne un peu de vitesse', () => {
  const S = load();
  S.ARCADE.enter();
  S.ARCADE.connect('pad1');
  let A = untilPlay(S, roomFor('course'));
  let G = A.game.state;
  assert.strictEqual(G.laps, 3, 'trois tours par défaut');
  assert.ok(G.bot, 'seul : contre le robot');
  A = untilPlay(S, roomFor('course', { rules: { course: { bot: 'jamais' } } }));
  assert.strictEqual(A.game.state.bot, null, 'robot : jamais');

  S.ARCADE.connect('pad2');
  // Pose la voiture de J1 sur la ligne d'arrivée, à la fin de son premier tour.
  const finishLap = (state) => {
    A = untilPlay(S, state);
    G = A.game.state;
    const car = G.cars.pad1;
    car.x = G.gates[0].x;
    car.y = G.gates[0].y;
    car.next = 0;
    car.v = 0;
    car.bump = 0;
    S.ARCADE.frame(fakeContext(), 1280, 720, 1 / 30, state, 1);
    return car;
  };
  let car = finishLap(roomFor('course', { rules: { course: { bot: 'toujours', laps: 1 } } }, { pad1: { help: 2 } }));
  assert.ok(G.bot, 'à deux, le robot court quand même');
  assert.strictEqual(G.laps, 1);
  assert.strictEqual(car.lap, 1);
  assert.ok(car.done, 'un seul tour : la course est finie');
  assert.ok(Math.abs(car.fast - 1.16) < 1e-9, 'aide 2 : +16 % de vitesse de pointe (' + car.fast + ')');
  assert.strictEqual(G.cars.pad2.fast, 1, 'sans aide : vitesse normale');
  car = finishLap(roomFor('course', { rules: { course: { laps: 5 } } }));
  assert.strictEqual(G.bot, null, 'à deux, robot « seulement si on est seul » : pas de robot');
  assert.strictEqual(car.lap, 1);
  assert.ok(!car.done, 'cinq tours : il en reste quatre');
});

test('course : le robot facile, normal ou fort finit la course, et le plus fort va le plus vite', () => {
  const times = {};
  for (const lvl of ['facile', 'normal', 'fort']) {
    const S = load();
    S.ARCADE.enter();
    const state = roomFor('course', { rules: { course: { bot: 'toujours', botLvl: lvl } } });
    const ctx = fakeContext();
    let t = 0;
    for (; t < 120; t += 1 / 30) {
      const A = S.ARCADE.debug();
      if (A.intro > 0) A.intro = 0;
      S.ARCADE.frame(ctx, 1280, 720, 1 / 30, state, 1);
      if (A.game && A.game.state.bot && A.game.state.bot.done) break;
    }
    times[lvl] = Math.round(t);
  }
  assert.ok(times.facile < 120, 'le robot facile finit aussi : ' + JSON.stringify(times));
  assert.ok(times.fort < times.normal && times.normal < times.facile, JSON.stringify(times));
});

test('pêche : « Temps pour réagir » et l\'aide laissent plus de temps pour ferrer', () => {
  const S = load();
  S.ARCADE.enter();
  S.ARCADE.connect('pad1');
  S.ARCADE.connect('pad2');
  const state = roomFor('peche', null, { pad2: { help: 2 } });
  const A = untilPlay(S, state);
  const G = A.game.state;
  // Un petit poisson juste sous l'hameçon de ce joueur : il mord tout de suite.
  const bite = (src) => {
    for (const k in G.lines) {
      G.lines[k].state = 'idle';
      G.lines[k].fish = null;
    }
    const p = A.players.find((q) => q.src === src);
    const l = G.lines[src];
    l.state = 'wait';
    l.hx = p.x = A.W / 2;
    l.hy = p.y = A.H * 0.6;
    G.fish = [{ kind: 'petit', x: l.hx, y: l.hy, y0: l.hy, vx: A.u, ph: 0, size: 0.3 * A.u, flee: 0, shy: 0 }];
    G.spawnT = 99;
    S.ARCADE.frame(fakeContext(), 1280, 720, 1 / 30, state, 1);
    assert.strictEqual(l.state, 'bite', src + ' : ça mord');
    return l.t;
  };
  const base = bite('pad1');
  assert.ok(Math.abs(base - (0.65 - 1 / 30)) < 1e-6, 'comme avant : ' + base);
  assert.ok(Math.abs(bite('pad2') - (1.3 - 1 / 30)) < 1e-6, 'aide 2 : deux fois plus de temps');
  S.ARCADE.kit.react = (t) => t * 1.5;
  assert.ok(Math.abs(bite('pad1') - (0.975 - 1 / 30)) < 1e-6, '« Temps pour réagir » : plus long');
});

test('mémoire : l\'aide donne des cœurs en plus, « Temps pour réagir » laisse plus de temps', () => {
  const S = load();
  S.ARCADE.enter();
  S.ARCADE.connect('pad1');
  S.ARCADE.connect('pad2');
  const state = roomFor('memoire', null, { pad1: { help: 1 }, pad2: { help: 2 } });
  let A = untilPlay(S, state);
  assert.strictEqual(A.players.map((p) => p.lives).join(','), '4,5', 'trois cœurs, plus un ou deux');
  const inputTime = () => {
    for (let i = 0; i < 600 && A.game.state.phase !== 'input'; i++) S.ARCADE.frame(fakeContext(), 1280, 720, 1 / 30, state, 1);
    return A.game.state.t;
  };
  const normal = inputTime();
  assert.ok(normal > 7 && normal <= 7.4, 'deux lumières : 7,4 s pour répondre (' + normal + ')');
  S.ARCADE.kit.react = (t) => t * 2;
  S.ARCADE.command('restart');
  A = untilPlay(S, state);
  assert.ok(inputTime() > 14, 'temps doublé');
});

test('cibles et lampe : l\'aide élargit la visée du joueur aidé (pas les bombes)', () => {
  const S = load();
  const K = S.ARCADE.KEY;
  S.ARCADE.enter();
  S.ARCADE.connect('pad1');
  S.ARCADE.connect('pad2');
  let A = untilPlay(S, roomFor('cibles', null, { pad2: { help: 2 } }));
  const G = A.game.state;
  // Une cible posée dans le vide, et un tir à une fois et demie son rayon.
  const shoot = (src, kind) => {
    const p = A.players.find((q) => q.src === src);
    const r = 0.55 * A.u;
    const t = { kind: kind || 'cible', r, t: 1, life: 99, hit: 0, x: A.W * 0.2, y: A.H * 0.3, y0: A.H * 0.3, y1: A.H * 0.3 };
    G.targets = [t];
    p.x = t.x + 1.5 * r;
    p.y = t.y;
    p.ammo = 6;
    p.reload = 0;
    A.game.press(A, p, K.FIRE);
    return t.hit > 0;
  };
  assert.strictEqual(shoot('pad1'), false, 'sans aide : à côté');
  assert.strictEqual(shoot('pad2'), true, 'avec l\'aide : touchée');
  assert.strictEqual(shoot('pad2', 'bombe'), false, 'l\'aide n\'agrandit pas les bombes');

  const lstate = roomFor('lampe', null, { pad2: { help: 2 } });
  A = untilPlay(S, lstate);
  const L = A.game.state;
  const p1 = A.players.find((q) => q.src === 'pad1');
  const p2 = A.players.find((q) => q.src === 'pad2');
  const grab = (p) => {
    L.gems = [{ x: A.W / 2, y: A.H / 2, color: '#ffffff', got: false, ph: 0 }];
    L.ghosts = [];
    p.x = A.W / 2 + 1.1 * A.u;
    p.y = A.H / 2;
    A.game.press(A, p, K.FIRE);
    return L.gems[0].got;
  };
  assert.strictEqual(grab(p1), false, 'sans aide : trop loin');
  assert.strictEqual(grab(p2), true, 'avec l\'aide : attrapée');
  // La lumière du joueur aidé porte plus loin : un fantôme à 3 cases est éclairé par elle.
  p1.x = A.W * 0.1;
  p1.y = A.H * 0.1;
  p2.x = A.W / 2;
  p2.y = A.H / 2;
  L.ghosts = [{ x: A.W / 2 + 3 * A.u, y: A.H / 2, vx: 0, vy: 0, tx: A.W / 2 + 3 * A.u, ty: A.H / 2, lit: 0, litBy: null, caught: 0, hue: 0, ph: 0, moan: 1, freeze: 0 }];
  S.ARCADE.frame(fakeContext(), 1280, 720, 1 / 30, lstate, 1);
  assert.strictEqual(L.ghosts[0].litBy, p2);
});

test('quiz : un pseudo trop long est raccourci sous la question, pour ne pas toucher le voisin', () => {
  const S = load();
  S.ARCADE.enter();
  ['pad1', 'pad2', 'pad3', 'pad4'].forEach((src) => S.ARCADE.connect(src));
  const A = untilPlay(S, roomFor('quiz', null, { pad1: { name: 'Bérénice-Alexandra la Grande' }, pad2: { name: 'Zoé' } }));
  const seen = [];
  S.GAME.kit.text = (c, str) => seen.push(String(str));
  A.game.drawTop(fakeContext(), A, A.u);
  const max = 1.45 * A.u;
  const tags = seen.filter((s) => /^(Bér|Zoé|J\d)/.test(s));
  assert.ok(tags.some((s) => s.includes('…')), 'le long pseudo est coupé : ' + tags.join(' | '));
  assert.ok(tags.includes('Zoé'), 'un pseudo court reste entier');
  // Le faux canevas mesure 10 px par lettre.
  tags.forEach((s) => assert.ok(s.length * 10 <= max, s + ' tient dans ' + Math.round(max) + ' px'));
});

// ---------- jeux de combat : règles, deux contre deux, aide, même personnage deux fois ----------

// Une pièce pour un jeu de combat, avec ses règles (settings.rules) et l'aide des manettes (padInfo).
function fightRoom(id, rules, padInfo, pads) {
  return { shapes: ROOM, arcade: { game: id }, game: { floor: true }, pads: pads || 2, settings: { rules: { [id]: rules || {} } }, padInfo: padInfo || {} };
}

// Quelques secondes de jeu (l'explication est sautée) ; input(k, A) règle les manettes à chaque image.
function fightRun(S, state, seconds, input) {
  const ctx = fakeContext();
  for (let t = 0; t < seconds; t += 1 / 30) {
    const A = S.ARCADE.debug();
    if (A.intro > 0) A.intro = 0;
    if (input) input(Math.round(t * 30), A);
    S.ARCADE.frame(ctx, 1280, 720, 1 / 30, state, 1);
  }
  return S.ARCADE.debug();
}

// Joue jusqu'à ce que ok(état du jeu, A) soit vrai.
function fightUntil(S, state, ok) {
  const ctx = fakeContext();
  for (let i = 0; i < 900; i++) {
    const A = S.ARCADE.debug();
    if (A.intro > 0) A.intro = 0;
    if (A.game && A.game.state && ok(A.game.state, A)) return A;
    S.ARCADE.frame(ctx, 1280, 720, 1 / 30, state, 1);
  }
  return S.ARCADE.debug();
}

// Démarre un jeu de combat : manettes branchées, J1 valide la carte « contre qui ».
function fightStart(S, id, rules, padInfo, pads) {
  S.ARCADE.enter();
  for (let i = 1; i <= pads; i++) S.ARCADE.connect('pad' + i);
  const state = fightRoom(id, rules, padInfo, pads);
  fightUntil(S, state, (s, A) => A.status === 'play');
  if (fightStep(S) === 'mode') fightRun(S, state, 0.3, (k) => S.ARCADE.setInput('pad1', k < 2 ? 8 : 0));
  return state;
}
function fightStep(S) {
  const A = S.ARCADE.debug();
  return A.game && A.game.state ? A.game.state.step : null;
}

test('combat, règles : une manche, sans chrono, 150 points de vie, au hasard ; l\'aide donne plus de vie', () => {
  const S = load();
  const state = fightStart(S, 'combat', { rounds: 1, time: 0, hp: 150, pick: 'hasard' }, { pad2: { help: 2 } }, 2);
  let A = S.ARCADE.debug();
  const st = A.game.state;
  assert.notStrictEqual(st.phase, 'choose', 'au hasard : pas d\'écran de choix');
  assert.strictEqual(st.mode, 'duo');
  const f1 = st.fighters.find((f) => f.p.src === 'pad1');
  const f2 = st.fighters.find((f) => f.p.src === 'pad2');
  assert.notStrictEqual(f1.id, f2.id, 'deux combattants différents');
  assert.strictEqual(f1.maxHp, 150);
  assert.strictEqual(f2.maxHp, 225, 'beaucoup d\'aide : +50 % de vie');
  assert.ok(Math.abs(f2.take - 0.6) < 1e-9, 'et 40 % de coups en moins');
  A = fightUntil(S, state, (s) => s.phase === 'fight');
  assert.strictEqual(st.roundT, Infinity, 'sans chrono');
  fightRun(S, state, 2);
  assert.strictEqual(st.phase, 'fight', 'la manche ne s\'arrête pas toute seule');
  f2.hp = 0;
  f2.state = 'ko';
  A = fightRun(S, state, 6);
  assert.strictEqual(A.status, 'end', 'une seule manche suffit');
  assert.strictEqual(A.winner.src, 'pad1');
});

test('combat, règles : à quatre en deux contre deux, on ne touche pas son équipier, l\'équipe gagne', () => {
  const S = load();
  const state = fightStart(S, 'combat', { rounds: 1, teams: true, pick: 'hasard' }, {}, 4);
  let A = fightUntil(S, state, (s) => s.phase === 'fight');
  const st = A.game.state;
  const by = (src) => st.fighters.find((f) => f.p.src === src);
  const [j1, j2, j3, j4] = ['pad1', 'pad2', 'pad3', 'pad4'].map(by);
  assert.deepStrictEqual([j1.team, j2.team, j3.team, j4.team], [1, 2, 1, 2], 'J1 + J3 contre J2 + J4');
  assert.strictEqual(j3.teamColor, j1.color, 'l\'équipe 1 a la couleur de J1');
  assert.strictEqual(j4.teamColor, j2.color);
  // J2 et J3 collés devant J1, qui frappe : seul l'adversaire est touché.
  for (let k = 0; k < 30; k++) {
    for (const f of [j2, j3]) {
      f.x = j1.x + 0.5 * A.u;
      f.y = j1.y;
      f.vx = 0;
      f.inv = 0;
    }
    j1.face = 1;
    fightRun(S, state, 1 / 30, () => S.ARCADE.setInput('pad1', k % 6 === 0 ? 8 : 0));
  }
  assert.ok(j2.hp < j2.maxHp, 'l\'adversaire est touché (' + j2.hp + ')');
  assert.strictEqual(j3.hp, j3.maxHp, 'l\'équipier ne l\'est pas');
  j2.hp = 0;
  j2.state = 'ko';
  j4.hp = 0;
  j4.state = 'ko';
  A = fightRun(S, state, 6);
  assert.strictEqual(A.status, 'end');
  assert.match(A.endText, /L'équipe 1 \(J1 \+ J3\) gagne/);
  assert.strictEqual(A.winner.team, true);
  assert.strictEqual(A.winner.label, 'Équipe 1');
  assert.strictEqual(A.winner.color, j1.color);
});

test('combat : les règles par défaut ne changent rien, et un personnage pris deux fois change de couleurs', () => {
  const S = load();
  const state = fightStart(S, 'combat', {}, {}, 2);
  const A = S.ARCADE.debug();
  const st = A.game.state;
  assert.strictEqual(st.step, 'pick', 'chacun choisit son combattant');
  A.players[1].pick = A.players[0].pick;
  fightRun(S, state, 0.3, (k) => {
    S.ARCADE.setInput('pad1', k < 2 ? 8 : 0);
    S.ARCADE.setInput('pad2', k < 2 ? 8 : 0);
  });
  assert.strictEqual(st.fighters.length, 2);
  assert.strictEqual(st.fighters[0].id, st.fighters[1].id, 'le même personnage');
  assert.strictEqual(st.fighters.map((f) => f.alt).join(','), '0,1', 'le second a d\'autres couleurs');
  assert.strictEqual(st.fighters.map((f) => f.maxHp).join(','), '100,100');
  assert.strictEqual(st.roundT, 60, 'manche de 60 s');
  assert.strictEqual(st.teams, null);
});

test('éjection, règles : vies, vies en plus de l\'aide, et niveau de l\'ordinateur', () => {
  const seen = {};
  for (const cpu of ['facile', 'normal', 'fort']) {
    const S = load();
    fightStart(S, 'ejection', { lives: 1, cpu, pick: 'hasard' }, { pad1: { help: 2 } }, 1);
    const st = S.ARCADE.debug().game.state;
    const me = st.fighters.find((f) => !f.bot);
    const bot = st.fighters.find((f) => f.bot);
    assert.ok(bot, 'seul : contre l\'ordinateur');
    assert.strictEqual(bot.lives, 1, 'une vie');
    assert.strictEqual(me.lives, 3, 'une vie, plus deux pour l\'aide');
    seen[cpu] = bot;
  }
  assert.strictEqual(seen.normal.lvl, 0.55, 'normal : comme avant');
  assert.strictEqual(seen.normal.power, 1);
  assert.strictEqual(seen.normal.react, 0);
  assert.ok(seen.facile.lvl < seen.normal.lvl && seen.facile.power < 1 && seen.facile.react > 0, 'facile : plus maladroit et plus lent');
  assert.ok(seen.fort.lvl > seen.normal.lvl && seen.fort.power > 1, 'fort : plus adroit et plus fort');
});

test('colline, survie, tournoi : points pour gagner, vies, difficulté des vagues, nombre de combats', () => {
  // Roi de la colline à 15 points.
  let S = load();
  let state = fightStart(S, 'colline', { goal: 15, pick: 'hasard' }, {}, 2);
  let A = fightUntil(S, state, (s) => s.phase === 'fight');
  const st = A.game.state;
  const Z = A.game.zone;
  const f1 = st.fighters.find((f) => f.p.src === 'pad1');
  st.fighters.find((f) => f.p.src === 'pad2').out = true;
  Z.t = 99;
  f1.score = 14.2;
  f1.x = Z.x;
  f1.y = Z.y - 0.3 * A.u;
  f1.vx = 0;
  f1.vy = 0;
  A = fightRun(S, state, 3);
  assert.strictEqual(A.status, 'end', 'gagné à 15 points (score ' + f1.score.toFixed(1) + ')');

  // Survie : cinq vies (plus une pour l'aide), vagues faciles, normales ou difficiles.
  const waves = {};
  for (const diff of ['facile', 'normal', 'difficile']) {
    S = load();
    state = fightStart(S, 'survie', { lives: 5, diff, pick: 'hasard' }, { pad1: { help: 1 } }, 1);
    A = fightUntil(S, state, (s) => s.phase === 'count');
    const queue = A.game.waves.queue;
    const me = A.game.state.fighters.find((f) => !f.bot);
    assert.strictEqual(me.lives, 6);
    assert.strictEqual(me.maxHp, 125, 'un peu d\'aide : +25 % de vie');
    A = fightUntil(S, state, (s) => s.fighters.some((f) => f.bot));
    waves[diff] = { queue, foe: A.game.state.fighters.find((f) => f.bot) };
  }
  assert.strictEqual(waves.normal.queue, 2, 'vague 1 normale : comme avant');
  assert.strictEqual(waves.normal.foe.maxHp, 38);
  assert.ok(waves.facile.queue < 2 && waves.difficile.queue > 2);
  assert.ok(waves.facile.foe.maxHp < 38 && waves.difficile.foe.maxHp > 38);

  // Tournoi en trois combats, facile, puis six combats normaux comme avant.
  S = load();
  state = fightStart(S, 'tournoi', { fights: 3, diff: 'facile', pick: 'hasard' }, {}, 1);
  A = fightUntil(S, state, (s) => s.phase === 'count');
  assert.strictEqual(A.game.tournoi.ladder.length, 3);
  const easy = A.game.state.fighters.find((f) => f.bot);
  S = load();
  state = fightStart(S, 'tournoi', { pick: 'hasard' }, {}, 1);
  A = fightUntil(S, state, (s) => s.phase === 'count');
  assert.strictEqual(A.game.tournoi.ladder.length, 6);
  const normal = A.game.state.fighters.find((f) => f.bot);
  assert.strictEqual(normal.maxHp, 70);
  assert.strictEqual(normal.lvl, 0.15);
  assert.ok(easy.maxHp < normal.maxHp && easy.lvl < normal.lvl);
});

// ---------- dernière carte : règles de la maison, robots et accessibilité ----------

// Une table de « Dernière carte » avec des règles choisies (rangées comme celles de la télécommande),
// prête à jouer. Renvoie de quoi préparer les mains, lire et toucher la manette de chaque place.
function cartesWith(S, rules, pads, padInfo) {
  const ctx = fakeContext();
  const state = {
    shapes: ROOM, arcade: { game: 'cartes' }, game: { floor: true }, pads: pads.length,
    settings: { rules: { cartes: rules } }, padInfo: padInfo || {}
  };
  S.ARCADE.enter();
  pads.forEach((src) => S.ARCADE.connect(src));
  const A = S.ARCADE.debug();
  const run = (sec) => { for (let t = 0; t < sec; t += 1 / 30) S.ARCADE.frame(ctx, 1280, 720, 1 / 30, state, 1); };
  run(1.2);
  S.ARCADE.choice(pads[0], 100); // passe l'explication
  run(2.6);
  const st = A.game.state;
  const view = (seat) => A.game.padFor(A, seat.p);
  // Touche le bouton dont le libellé commence par… (comme sur le téléphone).
  const pick = (seat, start) => {
    const k = view(seat).opts.findIndex((o) => o.startsWith(start));
    assert.ok(k >= 0, '« ' + start + ' » dans ' + view(seat).opts.join(' | '));
    S.ARCADE.choice(seat.p.src, 100 + k);
  };
  // Touche la carte code dans la main de ce joueur.
  const put = (seat, code) => {
    const i = seat.hand.indexOf(code);
    assert.ok(i >= 0, code + ' dans ' + seat.hand.join());
    S.ARCADE.choice(seat.p.src, i);
  };
  // Prépare la table : au tour de la première place, la carte du dessus, la main de chacun.
  const deal = (top, hands) => {
    Object.assign(st, { turn: 0, dir: 1, discard: [top], color: top[0], phase: 'turn', drew: false, passT: 0, debt: 0, chal: null, pendingWild: null });
    hands.forEach((h, i) => {
      st.seats[i].hand = h.slice();
      st.seats[i].called = false;
    });
  };
  return { A, st, run, view, pick, put, deal };
}

test('dernière carte, règles : cartes au départ, nombre de robots (quatre places), un joueur qui arrive prend la place d\'un robot', () => {
  const S = load();
  let r = cartesWith(S, { hand: 5, bots: 3 }, ['pad1']);
  assert.strictEqual(r.st.seats.length, 4, 'un joueur et trois robots');
  assert.strictEqual(r.st.seats.filter((s) => s.bot).map((s) => s.name).join(), 'Robot 1,Robot 2,Robot 3');
  assert.ok(r.st.seats.every((s) => s.hand.length === 5), 'cinq cartes chacun : ' + r.st.seats.map((s) => s.hand.length).join());
  const robot = r.st.seats[3];
  S.ARCADE.connect('pad2');
  assert.strictEqual(r.st.seats.length, 4, 'table pleine : toujours quatre places');
  assert.strictEqual(robot.p.src, 'pad2', 'le nouveau prend la place du dernier robot');
  assert.ok(!robot.bot && robot.hand.length === 5, 'et garde sa main');
  r = cartesWith(load(), { hand: 10, bots: 3 }, ['pad1', 'pad2']);
  assert.strictEqual(r.st.seats.length, 4, 'deux joueurs et seulement deux robots');
  assert.strictEqual(r.st.seats.filter((s) => s.bot).length, 2);
  assert.strictEqual(r.view(r.st.seats[0]).hand.length, 10, 'dix cartes sur la manette');
  r = cartesWith(load(), { bots: 1 }, ['pad1', 'pad2']);
  assert.strictEqual(r.st.seats.length, 3, 'deux joueurs et un robot');
  r = cartesWith(load(), { bots: 0 }, ['pad1']);
  assert.strictEqual(r.st.phase, 'wait', 'seul et sans robot : on attend');
  assert.ok(/deuxième joueur/.test(r.A.game.padFor(r.A, r.A.players[0]).say));
  r = cartesWith(load(), {}, ['pad1', 'pad2']);
  assert.ok(r.st.seats.every((s) => !s.bot && s.hand.length === 7), 'à deux : pas de robot, sept cartes (comme avant)');
  r = cartesWith(load(), {}, ['pad1']);
  assert.strictEqual(r.st.seats.filter((s) => s.bot).map((s) => s.name).join(), 'Robot 1,Robot 2', 'seul : deux robots (comme avant)');
});

test('dernière carte, règles : on cumule les +2 et les +4, le premier qui ne cumule pas pioche le tout', () => {
  const { st, view, pick, put, deal } = cartesWith(load(), { stack: true }, ['pad1', 'pad2', 'pad3']);
  const [a, b, c] = st.seats;
  deal('r3', [['rD', 'g5', 'g6'], ['bD', 'y1', 'y2'], ['g1', 'g2', 'g3']]);
  put(a, 'rD');
  assert.strictEqual(st.seats[st.turn], b, 'le +2 attend le suivant');
  assert.strictEqual(view(b).opts[0], 'Piocher 2');
  assert.ok(view(b).hand.includes('bD*') && !view(b).hand.includes('y1*'), 'seul son +2 peut cumuler : ' + view(b).hand.join());
  put(b, 'bD');
  assert.strictEqual(c.hand.length, 7, 'le troisième n\'a ni +2 ni +4 : il pioche 2 + 2 tout de suite');
  assert.strictEqual(st.debt, 0);
  assert.strictEqual(st.seats[st.turn], a, 'et passe son tour');
  // Un +4 sur un +2 : le suivant ne peut plus cumuler qu'un +4.
  deal('r3', [['rD', 'g5', 'g6'], ['wQ', 'y1', 'y2'], ['gD', 'wQ', 'g3']]);
  put(a, 'rD');
  put(b, 'wQ');
  pick(b, 'Bleu');
  assert.strictEqual(st.debt, 6);
  assert.ok(view(c).hand.includes('wQ*') && !view(c).hand.includes('gD*'), 'sur un +4, seul un +4 cumule : ' + view(c).hand.join());
  pick(c, 'Piocher 6');
  assert.strictEqual(c.hand.length, 9);
  assert.strictEqual(st.seats[st.turn], a);
  // Sans la règle (comme avant) : le +2 fait piocher le suivant tout de suite, qui passe son tour.
  const d = cartesWith(load(), {}, ['pad1', 'pad2', 'pad3']);
  d.deal('r3', [['rD', 'g5', 'g6'], ['bD', 'y1', 'y2'], ['g1', 'g2', 'g3']]);
  d.put(d.st.seats[0], 'rD');
  assert.strictEqual(d.st.seats[1].hand.length, 5);
  assert.strictEqual(d.st.seats[d.st.turn], d.st.seats[2]);
});

test('dernière carte, règles : piocher jusqu\'à pouvoir jouer', () => {
  const { st, view, pick, deal } = cartesWith(load(), { drawUntil: true }, ['pad1', 'pad2']);
  const a = st.seats[0];
  deal('r3', [['g1', 'g2', 'y4'], ['b1', 'b2']]);
  st.pile = ['b5', 'r5', 'b9', 'y7', 'g8']; // la pioche se tire par la fin
  pick(a, 'Piocher');
  assert.strictEqual(a.hand.length, 7, 'trois cartes qui ne vont pas, puis le 5 rouge');
  assert.strictEqual(st.pile.join(), 'b5', 'on s\'arrête à la première qui va');
  assert.strictEqual(view(a).opts[0], 'Passer');
  assert.ok(view(a).hand.includes('r5*'), view(a).hand.join());
  // Sans la règle (comme avant) : une seule carte.
  const d = cartesWith(load(), {}, ['pad1', 'pad2']);
  d.deal('r3', [['g1', 'g2', 'y4'], ['b1', 'b2']]);
  d.st.pile = ['b5', 'r5', 'b9', 'y7', 'g8'];
  d.pick(d.st.seats[0], 'Piocher');
  assert.strictEqual(d.st.seats[0].hand.length, 4);
});

test('dernière carte, règles : le 7 échange sa main avec le joueur choisi, le 0 fait tourner toutes les mains', () => {
  const { st, view, pick, put, deal } = cartesWith(load(), { sevenZero: true }, ['pad1', 'pad2', 'pad3']);
  const [a, b, c] = st.seats;
  deal('r3', [['r7', 'g1', 'g2'], ['b1'], ['y1', 'y2', 'y3', 'y4']]);
  b.called = true;
  put(a, 'r7');
  assert.strictEqual(st.phase, 'swap');
  assert.strictEqual(view(a).opts.join('|'), 'Joueur 2 · 1 carte|Joueur 3 · 4 cartes');
  pick(a, 'Joueur 2');
  assert.strictEqual(a.hand.join(), 'b1', 'il prend la main du joueur 2');
  assert.strictEqual(b.hand.join(), 'g1,g2', 'qui reçoit la sienne');
  assert.ok(a.called, 'une seule carte reçue : « Dernière carte ! » d\'office');
  assert.strictEqual(st.seats[st.turn], b);
  b.hand = ['r0', 'y9', 'y8'];
  put(b, 'r0');
  assert.strictEqual(c.hand.join(), 'y9,y8', 'chaque main passe au suivant');
  assert.strictEqual(a.hand.join(), 'y1,y2,y3,y4');
  assert.strictEqual(b.hand.join(), 'b1');
  assert.strictEqual(st.seats[st.turn], c);
});

test('dernière carte, règles : contester un +4', () => {
  const { st, view, pick, put, deal } = cartesWith(load(), { challenge: true }, ['pad1', 'pad2']);
  const [a, b] = st.seats;
  // a avait du rouge : contesté avec raison, c'est lui qui pioche 4, et b joue.
  deal('r3', [['wQ', 'r1', 'g2'], ['b1', 'b2', 'y3']]);
  put(a, 'wQ');
  pick(a, 'Bleu');
  assert.strictEqual(st.seats[st.turn], b);
  assert.strictEqual(view(b).opts.join('|'), 'Piocher 4|Contester le +4');
  pick(b, 'Contester');
  assert.strictEqual(a.hand.length, 6, 'le joueur du +4 pioche 4');
  assert.strictEqual(b.hand.length, 3);
  assert.strictEqual(st.seats[st.turn], b, 'le contestataire joue');
  assert.ok(view(b).hand.includes('b1*'), 'dans la couleur choisie');
  // a n'avait pas de rouge : contesté à tort, b pioche 6 et passe son tour.
  deal('r3', [['wQ', 'g1', 'g2'], ['b1', 'b2', 'y3']]);
  put(a, 'wQ');
  pick(a, 'Vert');
  pick(b, 'Contester');
  assert.strictEqual(b.hand.length, 9);
  assert.strictEqual(a.hand.length, 2);
  assert.strictEqual(st.seats[st.turn], a);
  // Sans contester : il pioche 4 et passe son tour, comme sans la règle.
  deal('r3', [['wQ', 'g1', 'g2'], ['b1', 'b2', 'y3']]);
  put(a, 'wQ');
  pick(a, 'Vert');
  pick(b, 'Piocher 4');
  assert.strictEqual(b.hand.length, 7);
  assert.strictEqual(st.seats[st.turn], a);
});

test('dernière carte, règles : partie en points, les manches s\'enchaînent jusqu\'à l\'objectif', () => {
  const { A, st, run, view, put, deal } = cartesWith(load(), { goal: 100 }, ['pad1', 'pad2']);
  const [a] = st.seats;
  deal('r3', [['r5'], ['wJ', 'bD', 'g7']]);
  a.called = true;
  put(a, 'r5');
  assert.strictEqual(st.phase, 'round', 'la manche est finie, pas la partie');
  assert.strictEqual(A.status, 'play');
  assert.strictEqual(a.p.pts, 77, '★ 50 + (+2) 20 + 7');
  assert.ok(/77 \/ 100/.test(view(a).say), view(a).say);
  assert.ok(/^Manche 1/.test(A.game.hudLine(A)), A.game.hudLine(A));
  run(8.5);
  assert.strictEqual(st.phase, 'turn', 'la manche suivante commence toute seule');
  assert.ok(st.seats.every((s) => s.hand.length === 7));
  assert.ok(/^Manche 2/.test(A.game.hudLine(A)));
  assert.strictEqual(a.p.pts, 77, 'les points restent');
  const a2 = st.seats[0];
  deal('y3', [['y5'], ['wQ']]);
  a2.called = true;
  put(a2, 'y5');
  assert.strictEqual(A.status, 'end', '127 points : la partie est gagnée');
  assert.strictEqual(A.winner, a2.p);
  assert.strictEqual(a2.p.pts, 127);
  assert.ok(/127 points/.test(A.endSmall), A.endSmall);
  // Une seule manche (comme avant) : le premier sans carte gagne la partie.
  const d = cartesWith(load(), {}, ['pad1', 'pad2']);
  d.deal('r3', [['r5'], ['wJ']]);
  d.st.seats[0].called = true;
  d.put(d.st.seats[0], 'r5');
  assert.strictEqual(d.A.status, 'end');
  assert.strictEqual(d.st.seats[0].p.pts, 1);
});

test('dernière carte, règles : robots faciles, normaux ou forts, avec toutes les règles, la partie va jusqu\'au bout', () => {
  for (const lvl of ['facile', 'normal', 'fort']) {
    const S = load();
    const { A, st, run, view } = cartesWith(S, { bots: 3, botLvl: lvl, stack: true, drawUntil: true, sevenZero: true, challenge: true, hand: 5 }, ['pad1']);
    const me = st.seats.find((s) => !s.bot);
    for (let k = 0; k < (900 * 30) / 12 && A.status !== 'end'; k++) {
      run(12 / 30);
      const v = view(me);
      let i = v.opts.indexOf('Dernière carte !');
      if (i >= 0) i += 100;
      else i = v.hand.findIndex((c) => c.endsWith('*'));
      if (i < 0 && v.opts.length) i = 100;
      if (i >= 0) S.ARCADE.choice(me.p.src, i);
    }
    assert.strictEqual(A.status, 'end', lvl + ' : la partie se termine');
    assert.ok(A.winner, lvl + ' : un gagnant est fêté');
  }
});

test('dernière carte : en mode daltonien chaque couleur a son signe, « Temps pour réagir » laisse plus de temps, et le pseudo s\'affiche', () => {
  const S = load();
  S.REGLAGES = { safeColors: () => true };
  const { A, st, run, view, put, deal } = cartesWith(S, {}, ['pad1', 'pad2'], { pad2: { name: 'Zoé' } });
  const [a, b] = st.seats;
  deal('r3', [['wJ', 'g1', 'g2'], ['b1', 'b2', 'b4']]);
  assert.strictEqual(view(a).say, 'À toi de jouer ! Couleur : Rouge ♥');
  put(a, 'wJ');
  assert.strictEqual(view(a).opts.join('|'), 'Rouge ♥|Jaune ♦|Vert ♣|Bleu ♠');
  assert.ok(view(a).hand.every((c) => /^[rygbw][0-9SRDJQ]\*?$/.test(c)), 'la main garde le format que la manette sait lire');
  run(0.5); // le dessin passe avec les signes
  S.ARCADE.kit.react = (t) => t * 2;
  deal('r3', [['r1', 'r2'], ['b1', 'b2', 'b4']]);
  put(a, 'r1');
  assert.strictEqual(st.callT, 5, '« Dernière carte ! » : 5 s au lieu de 2,5');
  assert.strictEqual(st.turnT, 60, '60 s pour jouer au lieu de 30');
  assert.strictEqual(st.seats[st.turn], b);
  assert.strictEqual(view(a).say, 'Tour de Zoé · couleur : Rouge ♥');
});
