'use strict';
// Tests du cœur du serveur (public/host/core.js), le même code sur le PC et dans la page du projecteur.
const test = require('node:test');
const assert = require('node:assert');
const HOSTCORE = require('../public/host/core.js');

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

test('écran, télécommande et manette : état diffusé, forme ajoutée, boutons relayés au projecteur', () => {
  const host = HOSTCORE.create({ storage: memoryStorage(), version: 'v1' });
  const proj = client();
  const remote = client();
  const pad = client();
  for (const c of [proj, remote, pad]) host.connect(c);
  host.message(proj, JSON.stringify({ t: 'hello', role: 'projector', w: 1024, h: 600 }));
  host.message(remote, JSON.stringify({ t: 'hello', role: 'remote' }));
  host.message(pad, { t: 'hello', role: 'pad' });
  const st = remote.last('state').state;
  assert.strictEqual(st.profile, 'Chambre');
  assert.deepStrictEqual(st.proj, { w: 1024, h: 600 });
  assert.strictEqual(st.remotes, 1);
  assert.strictEqual(st.pads, 1);
  assert.strictEqual(st.version, 'v1');

  host.message(remote, JSON.stringify({ t: 'add', type: 'face' }));
  assert.strictEqual(proj.last('state').state.shapes[0].type, 'face');

  host.message(pad, JSON.stringify({ t: 'input', k: 5 }));
  const src = proj.last('input').src;
  assert.match(src, /^pad\d+$/, 'chaque manette a son identifiant');
  assert.deepStrictEqual(proj.last('input'), { t: 'input', src, k: 5 });
  host.disconnect(pad);
  assert.deepStrictEqual(proj.last('input'), { t: 'input', src, k: 0, gone: true }, 'manette partie : plus de bouton, son joueur quitte la partie');
  assert.strictEqual(proj.last('state').state.pads, 0);

  host.message(proj, JSON.stringify({ t: 'hud', hud: { coins: 3, score: 40, level: 1, status: 'play', players: [] }, events: ['hurt'] }));
  const pad2 = client();
  host.connect(pad2);
  host.message(pad2, JSON.stringify({ t: 'hello', role: 'pad' }));
  assert.strictEqual(pad2.last('hud').hud.score, 40, 'une manette qui arrive reçoit le score');
});

test('profils : sauvegarde différée, profil d\'exemple chargé, retour au profil précédent', async () => {
  const storage = memoryStorage({
    'Essai coin': { version: 1, shapes: [{ type: 'face', name: 'Cadre', points: [[0.1, 0.1], [0.5, 0.1], [0.5, 0.9], [0.1, 0.9]] }], view: { scene: 'portal' } }
  });
  const host = HOSTCORE.create({ storage, version: 'v1' });
  const remote = client();
  host.connect(remote);
  host.message(remote, JSON.stringify({ t: 'hello', role: 'remote' }));
  assert.ok(remote.last('state').state.profiles.includes('Essai coin'));
  host.message(remote, JSON.stringify({ t: 'add', type: 'surface' }));
  await new Promise((r) => setTimeout(r, 500));
  assert.strictEqual(storage.files.Chambre.shapes.length, 1, 'sauvegardé après un court délai');
  assert.strictEqual(storage.files.Chambre.view.tune, undefined, 'le réglage du point de vue n\'est pas gardé');

  host.message(remote, JSON.stringify({ t: 'profile', name: 'Essai coin' }));
  let st = remote.last('state').state;
  assert.strictEqual(st.profile, 'Essai coin');
  assert.strictEqual(st.view.scene, 'portal');
  assert.strictEqual(storage.readLast(), 'Essai coin');

  host.message(remote, JSON.stringify({ t: 'profile', name: 'Chambre' }));
  st = remote.last('state').state;
  assert.strictEqual(st.shapes[0].type, 'surface');
  host.message(remote, JSON.stringify({ t: 'profile', name: '../secret' }));
  assert.strictEqual(remote.last('state').state.profile, 'Chambre', 'nom de profil refusé');
  host.flush();
});

test('un client fermé ne reçoit plus rien, et un message abîmé est ignoré', () => {
  const host = HOSTCORE.create({ storage: memoryStorage(), version: 'v1' });
  const a = client();
  const b = client();
  host.connect(a);
  host.connect(b);
  b.readyState = 3;
  host.message(a, '{pas du json');
  host.message(a, JSON.stringify({ t: 'hello', role: 'remote' }));
  assert.ok(a.last('state'));
  assert.strictEqual(b.got.length, 0);
});

test('jusqu\'à 4 joueurs : chaque manette reçoit son numéro, ses vies et ses propres vibrations', () => {
  const host = HOSTCORE.create({ storage: memoryStorage(), version: 'v1' });
  const proj = client();
  host.connect(proj);
  host.message(proj, { t: 'hello', role: 'projector', w: 1024, h: 600 });
  const pads = [client(), client(), client()];
  const srcs = pads.map((p) => {
    host.connect(p);
    host.message(p, { t: 'hello', role: 'pad' });
    host.message(p, { t: 'input', k: 4 });
    return proj.last('input').src;
  });
  assert.strictEqual(new Set(srcs).size, 3, 'trois identifiants différents');

  host.message(proj, {
    t: 'hud',
    hud: {
      coins: 7, score: 120, level: 2, status: 'play',
      players: [{ n: 1, src: srcs[0], lives: 3, out: false }, { n: 2, src: srcs[1], lives: 0, out: true }]
    },
    events: ['hurt@' + srcs[1], 'win']
  });
  const h0 = pads[0].last('hud');
  assert.strictEqual(h0.hud.player, 1);
  assert.strictEqual(h0.hud.lives, 3);
  assert.strictEqual(h0.hud.score, 120, 'score de l\'équipe');
  assert.deepStrictEqual(h0.events, ['win'], 'la vibration d\'un autre joueur ne le concerne pas');
  const h1 = pads[1].last('hud');
  assert.strictEqual(h1.hud.player, 2);
  assert.strictEqual(h1.hud.out, true);
  assert.deepStrictEqual(h1.events, ['hurt', 'win']);
  const h2 = pads[2].last('hud');
  assert.strictEqual(h2.hud.player, 0, 'pas encore de héros : il doit appuyer pour rejoindre');
  assert.strictEqual(h2.hud.count, 2);
});

test('passages entre formes, petits jeux et ambiances : gardés dans le profil', async () => {
  const storage = memoryStorage();
  const host = HOSTCORE.create({ storage, version: 'v1' });
  const remote = client();
  host.connect(remote);
  host.message(remote, { t: 'hello', role: 'remote' });
  host.message(remote, { t: 'add', type: 'surface' });
  host.message(remote, { t: 'add', type: 'ligne' });
  let st = remote.last('state').state;
  const [a, b] = st.shapes.map((x) => x.id);
  host.message(remote, { t: 'world', shape: b, link: a });
  host.message(remote, { t: 'world', shape: b, mat: 'glace' });
  st = remote.last('state').state;
  assert.deepStrictEqual([st.shapes[1].game.link, st.shapes[1].game.mat], [a, 'glace'], 'le passage reste quand la matière change');
  host.message(remote, { t: 'world', shape: b, link: b });
  assert.strictEqual(remote.last('state').state.shapes[1].game.link, undefined, 'pas de passage vers soi-même');
  host.message(remote, { t: 'world', shape: b, link: a });

  host.message(remote, { t: 'arcadeSet', game: 'bille' });
  st = remote.last('state').state;
  assert.deepStrictEqual([st.app, st.mode, st.arcade.game], ['arcade', 'arcade', 'bille']);
  host.message(remote, { t: 'arcadeSet', game: 'poker' });
  assert.strictEqual(remote.last('state').state.arcade.game, 'lampe', 'petit jeu inconnu : le premier');
  host.message(remote, { t: 'ambianceSet', effect: 'feu', palette: 'froid' });
  st = remote.last('state').state;
  assert.deepStrictEqual([st.app, st.mode, st.ambiance.effect, st.ambiance.palette], ['ambiance', 'ambiance', 'feu', 'froid']);
  host.message(remote, { t: 'mode', mode: 'edit' });
  host.message(remote, { t: 'app', app: 'ambiance' });
  assert.strictEqual(remote.last('state').state.mode, 'ambiance');

  await new Promise((r) => setTimeout(r, 500));
  const saved = storage.files.Chambre;
  assert.strictEqual(saved.ambiance.effect, 'feu');
  assert.strictEqual(saved.shapes[1].game.linkIndex, 0, 'le passage est gardé par le rang de la forme');
  assert.strictEqual(saved.shapes[1].game.link, undefined);

  // Au rechargement du profil, le passage retrouve le nouvel identifiant de la forme.
  const host2 = HOSTCORE.create({ storage, version: 'v1' });
  const r2 = client();
  host2.connect(r2);
  host2.message(r2, { t: 'hello', role: 'remote' });
  const st2 = r2.last('state').state;
  assert.strictEqual(st2.shapes[1].game.link, st2.shapes[0].id);
  assert.strictEqual(st2.ambiance.palette, 'froid');
  host.flush();
});

test('pointeurs, maître du jeu et micro : relayés au projecteur, nettoyés', () => {
  const host = HOSTCORE.create({ storage: memoryStorage(), version: 'v1' });
  const proj = client();
  const pad = client();
  const gm = client();
  const remote = client();
  for (const c of [proj, pad, gm, remote]) host.connect(c);
  host.message(proj, { t: 'hello', role: 'projector', w: 1024, h: 600 });
  host.message(pad, { t: 'hello', role: 'pad' });
  host.message(gm, { t: 'hello', role: 'pad' });
  host.message(remote, { t: 'hello', role: 'remote' });

  host.message(pad, { t: 'aim', x: 1.7, y: 'n' });
  const aim = proj.last('aim');
  assert.match(aim.src, /^pad\d+$/);
  assert.deepStrictEqual([aim.x, aim.y], [1, 0], 'position ramenée entre 0 et 1');

  host.message(gm, { t: 'gm', on: true });
  const on = proj.last('gm');
  assert.strictEqual(on.on, true);
  host.message(gm, { t: 'gm', place: 'loup-très-très-long', x: 0.5, y: 0.4 });
  assert.strictEqual(proj.last('gm').place.length, 12);
  host.message(remote, { t: 'gm', on: true });
  assert.strictEqual(proj.got.filter((m) => m.t === 'gm').length, 2, 'seule une manette peut être maître du jeu');

  host.message(remote, { t: 'audio', v: [0.5, 2, -1, 0.25, 9], beat: 1 });
  assert.deepStrictEqual(proj.last('audio'), { t: 'audio', v: [0.5, 1, 0, 0.25], beat: true });

  host.message(proj, {
    t: 'hud',
    hud: {
      coins: 0, score: 0, level: 1, status: 'play', mode: 'loup', msg: 'Le loup : J1',
      players: [{ n: 1, src: aim.src, lives: 3, pts: 2, tag: true }],
      gm: { src: on.src, energy: 6, max: 10, score: 1, msg: '', aspect: 2, heroes: [[0.5, 0.5, 1]], foes: [], terrain: [{ m: 'bois', p: [[0, 0], [1, 1]] }] }
    },
    events: []
  });
  const hp = pad.last('hud').hud;
  assert.strictEqual(hp.tag, true);
  assert.ok(!hp.gm, 'la carte du maître du jeu ne va qu\'à lui');
  const hg = gm.last('hud').hud;
  assert.strictEqual(hg.gm.energy, 6);
  assert.deepStrictEqual(hg.gm.terrain[0], { m: 'bois', p: [[0, 0], [1, 1]] });
  host.disconnect(gm);
  assert.strictEqual(proj.last('gm').on, false, 'maître du jeu parti');
});

test('manettes branchées : la liste dans l\'ordre d\'arrivée, chaque manette sait qui elle est, Menu ramène à l\'accueil', () => {
  const host = HOSTCORE.create({ storage: memoryStorage(), version: 'v1' });
  const proj = client();
  host.connect(proj);
  host.message(proj, { t: 'hello', role: 'projector', w: 1024, h: 600 });
  const pads = [client(), client(), client()];
  pads.forEach((p) => {
    host.connect(p);
    host.message(p, { t: 'hello', role: 'pad' });
  });
  const srcs = pads.map((p) => p.last('you').src);
  assert.deepStrictEqual(proj.last('state').state.padList, srcs, 'J1, J2, J3 dans l\'ordre où les manettes sont arrivées');
  host.disconnect(pads[1]);
  assert.deepStrictEqual(proj.last('state').state.padList, [srcs[0], srcs[2]]);

  host.message(pads[0], { t: 'app', app: 'arcade' });
  assert.strictEqual(proj.last('state').state.app, 'arcade');
  host.message(pads[0], { t: 'app', app: 'home' });
  assert.strictEqual(proj.last('state').state.app, 'home', 'le bouton Menu de la manette revient à l\'accueil');
});

test('manette muette : elle ne compte plus au bout de quelques secondes, et revient quand elle reparle', () => {
  const host = HOSTCORE.create({ storage: memoryStorage(), version: 'v1' });
  const proj = client();
  host.connect(proj);
  host.message(proj, { t: 'hello', role: 'projector', w: 1024, h: 600 });
  const a = client();
  const b = client();
  const old = client(); // une ancienne page de manette, qui n'envoie pas de signe de vie
  for (const p of [a, b, old]) {
    host.connect(p);
    host.message(p, { t: 'hello', role: 'pad' });
  }
  const [sa, sb, so] = [a, b, old].map((p) => p.last('you').src);
  host.message(a, { t: 'ping' });
  host.message(b, { t: 'ping' });
  host.tick(Date.now() + 3000);
  assert.deepStrictEqual(proj.last('state').state.padList, [sa, sb, so], 'quelques secondes sans nouvelles : rien ne bouge');

  host.tick(Date.now() + 8000);
  const st = proj.last('state').state;
  assert.deepStrictEqual(st.padList, [so], 'les manettes muettes ne sont plus des joueurs ; l\'ancienne page reste');
  assert.strictEqual(st.pads, 1);
  assert.ok(proj.got.some((m) => m.t === 'input' && m.src === sb && m.gone), 'le projecteur retire leur joueur');

  host.message(a, { t: 'ping' });
  assert.deepStrictEqual(proj.last('state').state.padList, [sa, so], 'la manette qui reparle retrouve sa place');
});

test('jeux de table : chaque manette ne reçoit que sa main, et ses choix vont au projecteur', () => {
  const host = HOSTCORE.create({ storage: memoryStorage(), version: 'v1' });
  const proj = client();
  host.connect(proj);
  host.message(proj, { t: 'hello', role: 'projector', w: 1024, h: 600 });
  const p1 = client();
  const p2 = client();
  [p1, p2].forEach((p) => { host.connect(p); host.message(p, { t: 'hello', role: 'pad' }); });
  const s1 = p1.last('you').src;
  const s2 = p2.last('you').src;
  host.message(proj, { t: 'hud', hud: { status: 'play', players: [
    { n: 1, src: s1, pad: 'cards', hand: ['r7*', 'wJ', '<script>', 'x9'], opts: ['Piocher'], say: 'À toi de jouer !' },
    { n: 2, src: s2, pad: 'cards', hand: ['b1'], opts: [] }
  ] }, events: [] });
  assert.deepStrictEqual(p1.last('hud').hud.hand, ['r7*', 'wJ'], 'sa main, sans ce qui n\'est pas une carte');
  assert.deepStrictEqual(p1.last('hud').hud.opts, ['Piocher']);
  assert.strictEqual(p1.last('hud').hud.pad, 'cards');
  assert.deepStrictEqual(p2.last('hud').hud.hand, ['b1'], 'le joueur 2 ne voit pas la main du joueur 1');
  host.message(p1, { t: 'choice', i: 3 });
  assert.deepStrictEqual(proj.last('choice'), { t: 'choice', src: s1, i: 3 });
});
