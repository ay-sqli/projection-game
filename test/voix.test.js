'use strict';

// La voix off : chaque phrase que le jeu demande existe dans la liste de scripts/voix.js.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { lines } = require('../scripts/voix.js');
const MODES = require('../public/modes.js');

const ROOT = path.join(__dirname, '..', 'public');
const SOURCES = ['arcade/arcade.js', 'game/game.js', 'projector.js'].map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');

test('voix off : chaque phrase demandée par le jeu est dans la liste à générer', () => {
  const all = lines();
  const asked = new Set();
  // Les noms écrits en clair : say('partez'), Sound.voice('perdu', 0.5), voice(n > 1 ? 'a' : 'b'), return 'fin'…
  for (const m of SOURCES.matchAll(/(?:say|voice)\(([^;]*?)\)/g)) {
    for (const q of m[1].matchAll(/'([a-z_0-9]+)'/g)) asked.add(q[1]);
  }
  const winner = SOURCES.slice(SOURCES.indexOf('function winnerVoice'), SOURCES.indexOf('function start(id'));
  for (const q of winner.matchAll(/return '([a-z_0-9]+)'/g)) asked.add(q[1]);
  for (let n = 1; n <= 4; n++) asked.add('gagne_j' + n);
  MODES.ARCADE_ORDER.forEach((id) => asked.add('jeu_' + id));
  asked.delete('jeu_'); // le préfixe de say('jeu_' + id)
  asked.delete('gagne_j');
  assert.ok(asked.size > 20, 'les noms ont bien été trouvés (' + asked.size + ')');
  const missing = [...asked].filter((n) => !all[n]);
  assert.deepStrictEqual(missing, [], 'phrases manquantes : ' + missing.join(', '));
});

test('voix off : le fichier voix.json du jeu ne cite que des phrases de la liste, et leurs fichiers existent', () => {
  const file = path.join(ROOT, 'voix', 'voix.json');
  if (!fs.existsSync(file)) return; // pas encore générées : le jeu reste muet, sans erreur
  const manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
  const all = lines();
  Object.keys(manifest).forEach((n) => {
    assert.ok(all[n], n + ' est dans la liste');
    assert.ok(fs.existsSync(path.join(ROOT, 'voix', manifest[n].file)), manifest[n].file + ' existe');
  });
});
