// Petit jeu « Survie » : tous les joueurs dans la même équipe, contre des vagues d'ennemis qui tombent
// du haut du mur, de plus en plus nombreux et forts. Chaque joueur a trois vies. On tient le plus de
// vagues possible. On peut jouer seul. Moteur : arcade/combat/moteur.js. Écrit en ES5.
// Règles (télécommande, A.rules) : vies de chacun (lives : 1, 3 ou 5 ; un joueur aidé en a une ou deux
// de plus), difficulté des vagues (diff : facile = ennemis moins nombreux, plus faibles et plus lents à
// réagir ; normale ; difficile = plus nombreux, plus forts), combattants au hasard (pick).
(function (root) {
  'use strict';

  var ARCADE = root.ARCADE;
  var M = root.COMBAT_MOTEUR;
  if (!ARCADE || !M) return;
  var X = ARCADE.kit;
  var A = X.A;
  var LIVES = 3;
  // Difficulté des vagues : nombre d'ennemis par vague, et combien à la fois (normale : tel quel).
  var DIFF = { facile: { many: 0.7, cap: 0 }, normal: { many: 1, cap: 0 }, difficile: { many: 1.35, cap: 1 } };

  var W = { wave: 0, queue: 0, spawnT: 0, kills: 0 };

  var E = M.make({
    modes: null, // tout le monde ensemble
    team: 'joueurs',
    lives: function (E) {
      return E.rule('lives', LIVES);
    },
    goText: 'Vague 1 !',
    sky: ['#0d1a2b', '#1f4a5a', '#ff6a3a'],
    art: 'mousse',
    edge: '#ff8a5f',
    pickSub: function () {
      return 'Tous ensemble contre les vagues d\'ennemis';
    },
    fightMsg: 'Tenez ensemble contre les vagues ! Frapper (3 fois pour envoyer loin), garde-le appuyé pour tirer. Recule pour te protéger.',
    begin: function () {
      W.wave = 0;
      W.kills = 0;
      // Les vies viennent des règles (cfg.lives), plus celles de l'aide pour un joueur aidé.
      E.S.fighters.forEach(function (f) {
        if (f.p) f.p.lives = f.lives;
      });
      E.resetAll();
      nextWave(true);
    },
    onKO: function (E, f, by) {
      if (f.bot) {
        // Un ennemi battu disparaît peu après.
        W.kills++;
        f.respawnT = 1.0;
        return;
      }
      f.lives--;
      if (f.p) f.p.lives = Math.max(0, f.lives);
      E.banner(f.lives > 0 ? f.label + ' est K.O. !' : f.label + ' est éliminé !', 1.2);
      f.respawnT = f.lives > 0 ? 2 : 0;
      if (f.lives <= 0) f.gone = 1.2;
    },
    onFall: function (E, f) {
      if (f.bot) {
        f.out = true;
        W.kills++;
        return true;
      }
      return false;
    },
    tick: function (E, dt) {
      E.S.fighters.forEach(function (f) {
        if (f.state !== 'ko') return;
        if (f.bot || f.gone) {
          f.respawnT -= dt;
          if (f.gone) f.gone -= dt;
          if ((f.bot && f.respawnT <= 0) || (f.gone && f.gone <= 0)) {
            f.out = true;
            if (f.bot) X.sparks(f.x, f.y - f.h / 2, '#ffffff', 14);
          }
        } else if (f.respawnT > 0) {
          f.respawnT -= dt;
          if (f.respawnT <= 0) E.respawn(f, true);
        }
      });
      // On garde la liste courte : les ennemis sortis sont oubliés.
      E.S.fighters = E.S.fighters.filter(function (f) { return !(f.bot && f.out); });
    },
    rules: function (E, dt) {
      var players = E.S.fighters.filter(function (f) { return !f.bot; });
      if (players.length && players.every(function (f) { return f.out; })) return gameOver();
      var foes = E.S.fighters.filter(function (f) { return f.bot && !f.out; });
      // Les ennemis arrivent un par un, jamais trop à la fois.
      W.spawnT -= dt;
      var cap = 2 + players.length + diff().cap;
      if (W.queue > 0 && W.spawnT <= 0 && foes.length < cap) {
        spawnFoe();
        W.queue--;
        W.spawnT = Math.max(0.5, 1.6 - W.wave * 0.08);
      }
      if (W.queue <= 0 && !foes.length) {
        players.forEach(function (f) {
          if (f.p && !f.out) f.p.pts += 1;
          if (!f.out && f.state !== 'ko') f.hp = Math.min(f.maxHp, f.hp + 30);
        });
        E.banner('Vague ' + W.wave + ' réussie !', 2);
        X.Sound.play('win');
        X.Sound.play('applause');
        E.after(2.6, function () { nextWave(false); }, true);
      }
    },
    drawHud: function (E, c, u) {
      var players = E.S.fighters.filter(function (f) { return !f.bot; });
      E.drawBars(c, u, { list: players, lives: true });
      var foes = E.S.fighters.filter(function (f) { return f.bot && !f.out; }).length + W.queue;
      X.text(c, 'Vague ' + W.wave, A.W / 2, 2.35 * u, 0.42 * u, 'center', '#ffd426', true);
      X.text(c, foes + (foes > 1 ? ' ennemis' : ' ennemi'), A.W / 2, 2.85 * u, 0.26 * u, 'center', '#ffb0a0');
    },
    // Une petite marque rouge au-dessus des ennemis.
    drawOver: function (E, c, f, u) {
      if (!f.bot || f.state === 'ko') return;
      c.fillStyle = '#ff4a4a';
      c.beginPath();
      var y = f.y - f.h - 0.55 * u;
      c.moveTo(f.x - 0.15 * u, y - 0.15 * u);
      c.lineTo(f.x + 0.15 * u, y - 0.15 * u);
      c.lineTo(f.x, y + 0.05 * u);
      c.fill();
      if (f.hp < f.maxHp) {
        c.fillStyle = 'rgba(0,0,0,0.5)';
        c.fillRect(f.x - 0.4 * u, y - 0.4 * u, 0.8 * u, 0.1 * u);
        c.fillStyle = '#ff4a4a';
        c.fillRect(f.x - 0.4 * u, y - 0.4 * u, 0.8 * u * f.hp / f.maxHp, 0.1 * u);
      }
    }
  });
  var S = E.S;

  function diff() {
    return DIFF[E.rule('diff', 'normal')] || DIFF.normal;
  }

  function nextWave(first) {
    W.wave++;
    A.round = W.wave;
    W.queue = Math.max(1, Math.round((1 + W.wave + Math.floor(W.wave / 2)) * diff().many));
    W.spawnT = 0.5;
    if (first) E.count('Vague 1');
    else {
      S.phase = 'fight';
      E.banner('Vague ' + W.wave + ' !', 1.2);
      X.Sound.play('roar');
    }
  }

  function spawnFoe() {
    var w = W.wave;
    var f = E.addBot(E.botLevel({
      label: '', team: 'ennemis', color: '#ff8a8a',
      hp: 30 + w * 8, lvl: Math.min(0.9, 0.1 + w * 0.08), power: Math.min(1.3, 0.55 + w * 0.06)
    }, E.rule('diff', 'normal'), true));
    E.respawn(f, true);
    f.inv = 0.6;
    X.Sound.play('warp');
  }

  function gameOver() {
    var done = W.wave - 1;
    var best = S.fighters.filter(function (f) { return !f.bot && f.p; }).sort(function (a, b) { return b.p.pts - a.p.pts; });
    var many = best.length > 1;
    E.end(done > 0 ? 'Vous avez tenu ' + done + (done > 1 ? ' vagues' : ' vague') + ' !' : 'Les ennemis ont gagné…',
      W.kills + ' ennemis battus' + (many ? ' · meilleur : ' + best[0].label : ''),
      many ? undefined : false);
  }

  ARCADE.add('survie', E.spec({ waves: W }));
})(this);
