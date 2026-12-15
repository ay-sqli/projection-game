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

test('règles des petits jeux, favoris, jeux masqués et questions du quiz', () => {
  const MODES = require('../public/modes.js');
  const host = HOSTCORE.create({ storage: memoryStorage(), version: 'v1' });
  const remote = client();
  host.connect(remote);
  host.message(remote, { t: 'hello', role: 'remote' });
  host.message(remote, { t: 'settingsSet', rules: { game: 'combat', k: 'rounds', v: 3 } });
  host.message(remote, { t: 'settingsSet', rules: { game: 'combat', k: 'hp', v: 12345 } });
  host.message(remote, { t: 'settingsSet', rules: { game: 'inconnu', k: 'x', v: 1 } });
  let st = remote.last('state').state;
  assert.deepStrictEqual(st.settings.rules.combat, Object.assign(MODES.cleanRules('combat', {}), { rounds: 3 }), 'une valeur non permise garde celle d\'origine');
  assert.strictEqual(st.settings.rules.inconnu, undefined);
  host.message(remote, { t: 'settingsSet', rulesReset: 'combat' });
  assert.strictEqual(remote.last('state').state.settings.rules.combat, undefined, 'valeurs d\'origine');

  host.message(remote, { t: 'settingsSet', fav: 'quiz' });
  host.message(remote, { t: 'settingsSet', hide: 'lampe' });
  host.message(remote, { t: 'settingsSet', fav: 'pasunjeu' });
  st = remote.last('state').state;
  assert.deepStrictEqual(st.settings.fav, ['quiz']);
  assert.deepStrictEqual(st.settings.hidden, ['lampe']);
  host.message(remote, { t: 'settingsSet', fav: 'quiz' });
  assert.deepStrictEqual(remote.last('state').state.settings.fav, [], 'un deuxième appui retire le favori');

  host.message(remote, { t: 'settingsSet', qAdd: { q: 'Couleur du ciel ?', a: ['Bleu', 'Vert', ''] } });
  host.message(remote, { t: 'settingsSet', qAdd: { q: 'Sans réponse', a: ['Seule'] } });
  st = remote.last('state').state;
  assert.deepStrictEqual(st.settings.questions, [{ q: 'Couleur du ciel ?', a: ['Bleu', 'Vert'] }]);

  // « Rétablir par défaut » garde les règles, les favoris, les records et les questions.
  host.message(remote, { t: 'settingsSet', calm: true, react: 'double', bright: 115 });
  host.message(remote, { t: 'settingsSet', reset: true });
  st = remote.last('state').state;
  assert.strictEqual(st.settings.calm, false);
  assert.strictEqual(st.settings.react, 'normal');
  assert.deepStrictEqual(st.settings.hidden, ['lampe']);
  assert.strictEqual(st.settings.questions.length, 1);
});

test('fin d\'un petit jeu : record, parties jouées, Soirée qui additionne les points', () => {
  const host = HOSTCORE.create({ storage: memoryStorage(), version: 'v1' });
  const proj = client();
  const remote = client();
  host.connect(proj);
  host.connect(remote);
  host.message(proj, { t: 'hello', role: 'projector', w: 1280, h: 720 });
  host.message(remote, { t: 'hello', role: 'remote' });
  const players = (a, b) => [
    { src: 'pad111111', name: 'Léa', color: '#ffd23f', pts: a, place: a >= b ? 1 : 2 },
    { src: 'pad222222', name: 'Sam', color: '#4da3ff', pts: b, place: b > a ? 1 : 2 }
  ];

  host.message(remote, { t: 'partyStart', list: ['cibles', 'quiz', 'pasunjeu'] });
  let st = proj.last('state').state;
  assert.deepStrictEqual(st.party.list, ['cibles', 'quiz']);
  assert.strictEqual(st.arcade.game, 'cibles');
  assert.strictEqual(st.app, 'arcade');

  host.message(remote, { t: 'result', game: 'cibles', players: players(12, 5), best: { label: 'Léa', pts: 12 } });
  assert.strictEqual(proj.last('state').state.settings.records.cibles, undefined, 'seul le projecteur envoie un résultat');
  host.message(proj, { t: 'result', game: 'cibles', players: players(12, 5), best: { label: 'Léa', pts: 12 } });
  host.message(proj, { t: 'result', game: 'cibles', players: players(12, 5), best: { label: 'Léa', pts: 12 } });
  st = proj.last('state').state;
  assert.strictEqual(st.settings.records.cibles.best, 12);
  assert.strictEqual(st.settings.records.cibles.by, 'Léa');
  assert.strictEqual(st.settings.records.cibles.plays, 2);
  assert.deepStrictEqual(st.newRecord, { game: 'cibles', n: 1 });
  assert.deepStrictEqual(st.party.totals.map((e) => [e.name, e.pts]), [['Léa', 3], ['Sam', 2]], 'un seul compte par jeu');

  host.message(proj, { t: 'partyNext' });
  st = proj.last('state').state;
  assert.strictEqual(st.arcade.game, 'quiz');
  host.message(proj, { t: 'result', game: 'quiz', players: players(1, 9), best: { label: 'Sam', pts: 9 } });
  st = proj.last('state').state;
  assert.strictEqual(st.party.done, true);
  const total = {};
  for (const e of st.party.totals) total[e.name] = e.pts;
  assert.deepStrictEqual(total, { Léa: 5, Sam: 5 }, '3 + 2 et 2 + 3');
  host.message(proj, { t: 'partyNext' });
  assert.strictEqual(proj.last('state').state.party, null, 'après le dernier jeu, Tir finit la Soirée');
});

test('« Qui joue ? » : pseudo, couleur, aide, ordre, retirer, bloquer les arrivées', () => {
  const host = HOSTCORE.create({ storage: memoryStorage(), version: 'v1' });
  const proj = client();
  const remote = client();
  const a = client();
  const b = client();
  for (const c of [proj, remote, a, b]) host.connect(c);
  host.message(proj, { t: 'hello', role: 'projector', w: 1280, h: 720 });
  host.message(remote, { t: 'hello', role: 'remote' });
  host.message(a, { t: 'hello', role: 'pad', id: '111111111', name: '  Léa la championne ', color: '#ff5a5f' });
  host.message(b, { t: 'hello', role: 'pad', id: '222222222', color: '#123456' });
  let st = proj.last('state').state;
  assert.deepStrictEqual(st.padInfo.pad111111111, { name: 'Léa la champ', color: '#ff5a5f', help: 0 });
  assert.deepStrictEqual(st.padInfo.pad222222222, { name: '', color: '', help: 0 }, 'une couleur hors palette est ignorée');

  host.message(b, { t: 'padInfo', name: 'Sam', color: '#4da3ff' });
  host.message(remote, { t: 'padHelp', src: 'pad222222222', help: 2 });
  host.message(remote, { t: 'padMove', src: 'pad222222222', dir: -1 });
  st = proj.last('state').state;
  assert.deepStrictEqual(st.padInfo.pad222222222, { name: 'Sam', color: '#4da3ff', help: 2 });
  assert.deepStrictEqual(st.padList, ['pad222222222', 'pad111111111'], 'Sam passe joueur 1');

  // Retirer Léa : elle regarde, ses boutons ne comptent plus.
  host.message(remote, { t: 'padKick', src: 'pad111111111' });
  st = proj.last('state').state;
  assert.deepStrictEqual(st.padList, ['pad222222222']);
  assert.deepStrictEqual(st.bench, [{ src: 'pad111111111', name: 'Léa la champ' }]);
  assert.strictEqual(a.last('you').bench, true);
  const before = proj.got.length;
  host.message(a, { t: 'input', k: 8 });
  assert.ok(!proj.got.slice(before).some((m) => m.t === 'input'), 'une manette sur le banc ne joue pas');

  // Arrivées bloquées : une nouvelle manette regarde, Léa ne peut pas revenir seule.
  host.message(remote, { t: 'lockJoin', on: true });
  const c = client();
  host.connect(c);
  host.message(c, { t: 'hello', role: 'pad', id: '333333333' });
  assert.strictEqual(c.last('you').bench, true);
  host.message(a, { t: 'join' });
  assert.deepStrictEqual(proj.last('state').state.padList, ['pad222222222']);
  // Une manette déjà là qui se reconnecte garde sa place malgré le blocage.
  const b2 = client();
  host.connect(b2);
  host.message(b2, { t: 'hello', role: 'pad', id: '222222222' });
  assert.strictEqual(b2.last('you').bench, false);
  host.message(remote, { t: 'padBack', src: 'pad111111111' });
  host.message(remote, { t: 'lockJoin', on: false });
  host.message(c, { t: 'join' });
  st = proj.last('state').state;
  assert.deepStrictEqual(st.padList, ['pad222222222', 'pad111111111', 'pad333333333']);
  assert.strictEqual(c.last('you').bench, false);
});

test('l\'explication de chaque jeu suit ses règles, et reste la même par défaut', () => {
  const MODES = require('../public/modes.js');
  for (const id of Object.keys(MODES.ARCADE)) assert.strictEqual(MODES.hintFor(id, {}), MODES.ARCADE[id].hint, id);
  assert.match(MODES.hintFor('course', { laps: 1 }), /^Un tour de circuit/);
  assert.match(MODES.hintFor('combat', { rounds: 3 }), /Trois manches pour gagner/);
  assert.match(MODES.hintFor('chevaux', { exit: 5, pawns: 2 }), /Un 5 fait sortir un pion.*ses deux pions/);
});
