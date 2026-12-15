'use strict';
// Tests des réglages généraux (public/reglages.js) et de leur passage par le cœur du serveur, et de la
// manette qui retrouve sa place après une coupure.
const test = require('node:test');
const assert = require('node:assert');
const REGLAGES = require('../public/reglages.js');
const HOSTCORE = require('../public/host/core.js');

function memoryStorage(initial, settings) {
  const files = Object.assign({}, initial);
  let last = null;
  const store = {
    files,
    settings: settings || null,
    list: () => Object.keys(files),
    read: (name) => (files[name] ? JSON.parse(JSON.stringify(files[name])) : null),
    write: (name, data) => { files[name] = JSON.parse(JSON.stringify(data)); },
    readLast: () => last,
    writeLast: (name) => { last = name; },
    readSettings: () => (store.settings ? JSON.parse(JSON.stringify(store.settings)) : null),
    writeSettings: (data) => { store.settings = JSON.parse(JSON.stringify(data)); }
  };
  return store;
}

function client() {
  const c = { readyState: 1, got: [] };
  c.send = (d) => c.got.push(JSON.parse(d));
  c.last = (t) => c.got.filter((m) => m.t === t).pop();
  return c;
}

test('réglages : valeurs par défaut, nettoyage, volume d\'origine à 8', () => {
  const d = REGLAGES.clean(null);
  assert.deepStrictEqual(d.vol, { master: 8, music: 8, sfx: 8, voice: 8, amb: 8 });
  assert.strictEqual(d.subs, false);
  assert.strictEqual(d.calm, false);
  assert.strictEqual(d.shake, true);
  const c = REGLAGES.clean({ vol: { music: 42, sfx: -3, voice: 4.6, amb: 'fort' }, subs: 'oui', calm: true });
  assert.deepStrictEqual(c.vol, { master: 8, music: 10, sfx: 0, voice: 5, amb: 8 }, 'volumes ramenés entre 0 et 10');
  assert.strictEqual(c.subs, false, 'un interrupteur qui n\'est pas vrai ou faux garde sa valeur par défaut');
  assert.strictEqual(c.calm, true);
  assert.strictEqual(REGLAGES.gain(d, 'music'), 1, 'au volume 8, le son garde son volume d\'origine');
  assert.strictEqual(REGLAGES.gain(c, 'sfx'), 0);
  assert.strictEqual(REGLAGES.gain(c, 'music'), 1.25);
});

test('réglages : repris des anciens interrupteurs Musique et Sons du profil', () => {
  assert.strictEqual(REGLAGES.fromGame({ music: false, sfx: true }).vol.music, 0);
  const noSfx = REGLAGES.fromGame({ music: true, sfx: false });
  assert.deepStrictEqual(noSfx.vol, { master: 8, music: 8, sfx: 0, voice: 0, amb: 0 });

  const storage = memoryStorage({ Chambre: { version: 1, shapes: [], game: { music: false } } });
  const host = HOSTCORE.create({ storage, version: 'v1' });
  assert.strictEqual(host.state.settings.vol.music, 0, 'première fois : la musique coupée le reste');
});

test('réglages : flashs adoucis, clignotements ralentis, tremblements coupés', () => {
  REGLAGES.use(null);
  assert.strictEqual(REGLAGES.flash(0.5), 0.5);
  assert.strictEqual(REGLAGES.hz(6), 6);
  assert.strictEqual(REGLAGES.shake(3), 3);
  REGLAGES.use({ calm: true, shake: false });
  assert.ok(REGLAGES.flash(0.5) < 0.1, 'un flash blanc devient un léger voile');
  assert.ok(REGLAGES.hz(6) <= 1.5, 'au plus 1,5 clignotement par seconde');
  assert.strictEqual(REGLAGES.hz(1), 1);
  assert.strictEqual(REGLAGES.shake(3), 0);
  REGLAGES.use(null);
});

test('réglages : changés depuis la télécommande, diffusés, gardés à part des profils', async () => {
  const storage = memoryStorage();
  const host = HOSTCORE.create({ storage, version: 'v1' });
  const proj = client();
  const remote = client();
  host.connect(proj);
  host.connect(remote);
  host.message(proj, { t: 'hello', role: 'projector', w: 1280, h: 720 });
  host.message(remote, { t: 'hello', role: 'remote' });

  host.message(remote, { t: 'settingsSet', vol: { music: 3, bidon: 9 }, subs: true });
  let st = proj.last('state').state;
  assert.strictEqual(st.settings.vol.music, 3);
  assert.strictEqual(st.settings.vol.sfx, 8);
  assert.strictEqual(st.settings.subs, true);
  assert.strictEqual(st.settings.vol.bidon, undefined, 'une piste inconnue est ignorée');

  host.message(remote, { t: 'settingsSet', calm: true, shake: false });
  host.flush();
  assert.deepStrictEqual(storage.settings, Object.assign(REGLAGES.defaults(), {
    vol: { master: 8, music: 3, sfx: 8, voice: 8, amb: 8 }, subs: true, calm: true, shake: false
  }));
  await new Promise((r) => setTimeout(r, 500));
  assert.strictEqual(storage.files.Chambre && storage.files.Chambre.settings, undefined, 'pas dans le profil');

  // Un autre profil garde les mêmes réglages.
  host.message(remote, { t: 'profile', name: 'Salon' });
  assert.strictEqual(remote.last('state').state.settings.vol.music, 3);

  host.message(remote, { t: 'settingsSet', reset: true });
  st = remote.last('state').state;
  assert.deepStrictEqual(st.settings, REGLAGES.defaults(), 'rétablir par défaut');

  // Au redémarrage, les réglages enregistrés reviennent.
  host.message(remote, { t: 'settingsSet', vol: { voice: 0 } });
  host.flush();
  const again = HOSTCORE.create({ storage, version: 'v1' });
  assert.strictEqual(again.state.settings.vol.voice, 0);
  again.flush();
});

test('manette coupée puis revenue avec son identifiant : même joueur, même rang, l\'ancienne connexion ne compte plus', () => {
  const host = HOSTCORE.create({ storage: memoryStorage(), version: 'v1' });
  const proj = client();
  const a = client();
  const b = client();
  for (const c of [proj, a, b]) host.connect(c);
  host.message(proj, { t: 'hello', role: 'projector', w: 1280, h: 720 });
  host.message(a, { t: 'hello', role: 'pad', id: '123456789' });
  host.message(b, { t: 'hello', role: 'pad', id: '987654321' });
  assert.deepStrictEqual(proj.last('state').state.padList, ['pad123456789', 'pad987654321']);
  assert.strictEqual(a.last('you').src, 'pad123456789');

  // Le téléphone A se reconnecte (nouvelle connexion) avant que l'ancienne ne soit fermée.
  const a2 = client();
  host.connect(a2);
  host.message(a2, { t: 'hello', role: 'pad', id: '123456789' });
  assert.strictEqual(a2.last('you').src, 'pad123456789', 'il retrouve son identifiant');
  assert.deepStrictEqual(proj.last('state').state.padList, ['pad123456789', 'pad987654321'], 'il garde son rang (joueur 1)');
  assert.strictEqual(proj.last('state').state.pads, 2, 'l\'ancienne connexion ne compte plus');

  // L'ancienne connexion se ferme enfin : le joueur ne part pas.
  const before = proj.got.length;
  host.disconnect(a);
  assert.ok(!proj.got.slice(before).some((m) => m.t === 'input' && m.gone), 'pas de départ envoyé au projecteur');
  host.message(a, { t: 'input', k: 5 });
  host.message(a2, { t: 'input', k: 4 });
  assert.deepStrictEqual(proj.last('input'), { t: 'input', src: 'pad123456789', k: 4 });

  // Un identifiant mal formé est ignoré : la manette reçoit un numéro neuf.
  const c = client();
  host.connect(c);
  host.message(c, { t: 'hello', role: 'pad', id: 'pad1; rm' });
  assert.match(c.last('you').src, /^pad\d+$/);
  assert.notStrictEqual(c.last('you').src, 'pad1; rm');
});
