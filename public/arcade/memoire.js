// Petit jeu « Mémoire lumineuse » : les meubles s'allument un par un, chacun avec sa note. Ensuite,
// chaque joueur vise et touche les meubles dans le même ordre. Bonne suite : des points et la suite
// s'allonge d'une lumière. Erreur ou trop lent : un cœur de perdu (trois chacun). La partie finit
// quand tout le monde a perdu ses cœurs. Revoir : rejoue la suite (−2 points). « Temps pour réagir »
// ralentit la suite et laisse plus de temps pour répondre ; l'aide donne un ou deux cœurs de plus.
// Écrit en ES5.
(function (root) {
  'use strict';
  // Réglages généraux (reglages.js) : flashs adoucis, clignotements ralentis, tremblements coupés.
  var FX = root.REGLAGES || { live: { calm: false, shake: true }, flash: function (a) { return a; }, hz: function (f) { return f; }, shake: function (v) { return v; } };

  var ARCADE = root.ARCADE;
  if (!ARCADE) return;
  var X = ARCADE.kit;
  var A = X.A;

  var NOTES = [262, 330, 392, 523, 659, 784];
  var LIVES = 3;
  var S = { zones: [], seq: [], phase: 'show', t: 0, idx: 0, lit: -1, litT: 0, flash: [] };

  function react(t) {
    return X.react ? X.react(t) : t;
  }
  function help(p) {
    return p && X.help ? Math.max(0, Math.min(2, X.help(p) || 0)) : 0;
  }
  function label(p) {
    return X.label ? X.label(p) : 'J' + p.n;
  }

  // Les cœurs d'un joueur au départ : trois, plus un ou deux avec l'aide.
  function giveLives(p) {
    p.maxLives = LIVES + help(p);
    p.lives = p.maxLives;
  }

  function speed() {
    // Avec « Réduire les flashs », chaque lumière reste allumée plus longtemps (moins de 3 éclats par seconde).
    // « Temps pour réagir » ralentit encore toute la suite.
    return react(Math.max(FX.live.calm ? 0.45 : 0.28, 0.62 - S.seq.length * 0.025));
  }

  function beginShow() {
    S.phase = 'show';
    S.idx = 0;
    S.t = 0.9;
    S.lit = -1;
    A.players.forEach(function (p) {
      p.step = 0;
      p.done = false;
      p.fail = false;
    });
  }

  function grow() {
    S.seq.push(Math.floor(Math.random() * S.zones.length));
    A.round = S.seq.length;
    beginShow();
  }

  function light(i, by) {
    S.lit = i;
    S.litT = 0.35;
    var z = S.zones[i];
    if (!z) return;
    X.Sound.tone('triangle', NOTES[i % NOTES.length], NOTES[i % NOTES.length], 0.3, 0.14);
    if (by) X.sparks(z.x, z.y, by.color, 8);
  }

  function alive() {
    return A.players.filter(function (p) { return p.lives > 0; });
  }

  function endInput() {
    var players = alive();
    var ok = 0;
    players.forEach(function (p) {
      if (p.done && !p.fail) {
        ok++;
        p.pts += S.seq.length;
      } else {
        p.lives--;
        X.toast(label(p) + ' perd un cœur' + (p.lives > 0 ? '' : ' : éliminé !'), p.color);
      }
    });
    if (A.players.length && !alive().length) {
      X.finish('Mémoire épuisée !', 'Suite la plus longue : ' + (S.seq.length - 1) + ' lumières');
      return;
    }
    X.Sound.play(ok ? 'chime' : 'bad');
    S.flash.push({ text: ok ? 'Bravo ! Une lumière de plus' : 'Raté… on continue', t: 1.4, good: !!ok });
    S.phase = 'pause';
    S.t = 1.3;
  }

  ARCADE.add('memoire', {
    state: S, // pour les tests
    duration: 0,
    start: function () {
      S.zones = X.zones(Math.min(6, Math.max(4, A.world.pieces.length - 1)));
      S.seq = [];
      S.flash = [];
      A.players.forEach(giveLives);
      // On commence avec deux lumières.
      S.seq = [Math.floor(Math.random() * S.zones.length), Math.floor(Math.random() * S.zones.length)];
      A.round = 2;
      beginShow();
    },
    join: function (A, p) {
      giveLives(p);
      p.step = 0;
      p.done = false;
      p.fail = S.phase === 'input';
    },
    press: function (A, p, bit) {
      if (p.lives <= 0) return;
      if (bit === X.KEY.JUMP) {
        if (S.phase !== 'input') return;
        p.pts = Math.max(0, p.pts - 2);
        X.toast(label(p) + ' revoit la suite (−2)', p.color);
        beginShow();
        return;
      }
      if (S.phase !== 'input' || p.done || p.fail) return;
      var z = X.zoneAt(S.zones, p.x, p.y);
      if (!z) return;
      light(z.i, p);
      if (z.i === S.seq[p.step]) {
        p.step++;
        if (p.step >= S.seq.length) {
          p.done = true;
          X.Sound.play('coin');
        }
      } else {
        p.fail = true;
        X.Sound.play('bad');
        X.sparks(z.x, z.y, '#ff4a4a', 16);
      }
      var players = alive();
      if (players.length && players.every(function (o) { return o.done || o.fail; })) S.t = Math.min(S.t, 0.5);
    },
    update: function (A, dt) {
      if (!dt) return;
      S.litT -= dt;
      if (S.litT <= 0 && S.phase !== 'show') S.lit = -1;
      for (var i = 0; i < S.flash.length; i++) S.flash[i].t -= dt;
      S.flash = S.flash.filter(function (f) { return f.t > 0; });
      S.t -= dt;
      if (S.phase === 'show') {
        if (S.t <= 0) {
          if (S.lit >= 0) {
            // Éteint un instant entre deux lumières.
            S.lit = -1;
            S.t = speed() * 0.45;
          } else if (S.idx < S.seq.length) {
            light(S.seq[S.idx], null);
            S.litT = 9;
            S.idx++;
            S.t = speed();
          } else {
            S.phase = 'input';
            S.t = react(5 + S.seq.length * 1.2);
            X.Sound.play('go');
          }
        }
      } else if (S.phase === 'input') {
        if (!alive().length) {
          // Personne ne joue encore : on remontre la suite de temps en temps.
          if (S.t <= 0) beginShow();
        } else if (S.t <= 0) {
          endInput();
        }
      } else if (S.phase === 'pause' && S.t <= 0) {
        var won = A.players.some(function (p) { return p.done && !p.fail; });
        if (won || !A.players.length) grow();
        else beginShow();
      }
    },
    draw: function (c, A, u) {
      if (root.ART) {
        root.ART.backdrop(c, A, 'arcade', { key: 'memoire', horizon: 0.78, grid: 'rgba(199,125,255,0.35)' });
      } else {
        c.fillStyle = '#07071a';
        c.fillRect(0, 0, A.W, A.H);
      }
      // Les meubles : des panneaux de métal sombre ; les zones s'y allument comme des vitraux.
      X.drawShapes(c, { art: 'verre', fill: '#111129', stroke: 'rgba(255,255,255,0.12)', width: 0.04 * u });
      for (var i = 0; i < S.zones.length; i++) {
        var z = S.zones[i];
        var on = S.lit === i;
        c.save();
        X.zonePath(c, z);
        c.fillStyle = z.color;
        c.globalAlpha = on ? (FX.live.calm ? 0.7 : 1) : 0.22;
        if (on) {
          c.shadowColor = z.color;
          c.shadowBlur = FX.live.calm ? 18 : 60;
        }
        c.fill();
        c.globalAlpha = 1;
        c.shadowBlur = 0;
        c.lineWidth = (on ? 0.14 : 0.07) * u;
        c.strokeStyle = on ? '#ffffff' : z.color;
        c.stroke();
        c.restore();
      }
    },
    drawTop: function (c, A, u) {
      var msg = S.phase === 'show' ? 'Regarde bien…' : S.phase === 'input' ? 'À toi ! Touche les meubles dans l\'ordre' : '';
      if (msg) X.text(c, msg, A.W / 2, (root.ART ? 1.5 : 1.1) * u, 0.48 * u, 'center', S.phase === 'show' ? '#c9b8ff' : '#ffffff', true);
      if (S.phase === 'input' && alive().length) {
        X.text(c, Math.ceil(Math.max(0, S.t)) + ' s', A.W / 2, (root.ART ? 2.15 : 1.75) * u, 0.36 * u, 'center', S.t < 3 ? '#ff8a8a' : '#fff4c2');
      }
      for (var i = 0; i < S.flash.length; i++) {
        var f = S.flash[i];
        c.globalAlpha = Math.min(1, f.t / 0.3);
        X.text(c, f.text, A.W / 2, A.H * 0.5, 0.7 * u, 'center', f.good ? '#8dffb4' : '#ff8a8a', true);
      }
      c.globalAlpha = 1;
      for (i = 0; i < A.players.length; i++) {
        var p = A.players[i];
        if (p.lives <= 0) continue;
        X.crosshair(c, p);
        // Avancée dans la suite et cœurs, sous le viseur.
        var hearts = '';
        for (var k = 0; k < (p.maxLives || LIVES); k++) hearts += k < p.lives ? '♥' : '·';
        X.text(c, hearts + (S.phase === 'input' ? '  ' + p.step + '/' + S.seq.length : ''), p.x, p.y + 0.9 * u, 0.28 * u, 'center', p.done ? '#8dffb4' : p.fail ? '#ff8a8a' : p.color);
      }
    },
    hudLine: function () {
      return 'Suite : ' + S.seq.length + ' lumières';
    },
    padMsg: function () {
      return S.phase === 'input' ? 'Touche les meubles dans l\'ordre ! Revoir rejoue la suite (−2).' : 'Regarde le mur : retiens l\'ordre des lumières.';
    }
  });
})(this);
