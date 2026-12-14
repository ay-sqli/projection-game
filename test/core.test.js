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
