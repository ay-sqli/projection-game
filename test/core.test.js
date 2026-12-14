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
  assert.deepStrictEqual(proj.last('input'), { t: 'input', k: 5 });
  host.disconnect(pad);
  assert.deepStrictEqual(proj.last('input'), { t: 'input', k: 0 }, 'manette partie : plus de bouton appuyé');
  assert.strictEqual(proj.last('state').state.pads, 0);

  host.message(proj, JSON.stringify({ t: 'hud', hud: { lives: 2, coins: 3, score: 40, level: 1, status: 'play' }, events: ['hurt'] }));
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
