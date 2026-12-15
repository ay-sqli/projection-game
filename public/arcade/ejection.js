// Petit jeu « Éjection » : les coups ne font pas perdre de vie, ils font monter un pourcentage. Plus il
// est haut, plus on vole loin : on perd une vie en tombant hors du mur, ou en étant projeté très fort
// contre un de ses bords. Trois vies chacun ; le dernier dans l'arène gagne.
// Contre l'ordinateur ou contre un joueur 2 (tous contre tous à trois ou quatre). Moteur : arcade/combat/moteur.js. ES5.
(function (root) {
  'use strict';
  // Réglages généraux (reglages.js) : flashs adoucis, clignotements ralentis, tremblements coupés.
  var FX = root.REGLAGES || { live: { calm: false, shake: true }, flash: function (a) { return a; }, hz: function (f) { return f; }, shake: function (v) { return v; } };

  var ARCADE = root.ARCADE;
  var M = root.COMBAT_MOTEUR;
  if (!ARCADE || !M) return;
  var X = ARCADE.kit;
  var A = X.A;
  var LIVES = 3;

  var E = M.make({
    modes: M.DUEL,
    allAt3: 'duo',
    percent: true,
    lives: LIVES,
    goText: 'Éjectez-vous !',
    sky: ['#0a1630', '#20307a', '#5ff2ff'],
    art: 'neige',
    edge: '#ff7ad9',
    moon: '#d8f6ff',
    pickSub: function (E) {
      return E.S.mode === 'bot' ? 'Contre l\'ordinateur' : A.players.length > 2 ? 'Tous contre tous' : 'Contre un joueur 2';
    },
    fightMsg: 'Plus ton adversaire a de %, plus il vole loin. Sors-le du mur ! Frapper 3 fois pour un gros coup, garde appuyé pour tirer.',
    begin: function (E) {
      if (E.S.mode === 'bot') E.addBot({ lvl: 0.55 });
      E.S.fighters.forEach(function (f) {
        f.maxLives = LIVES;
        f.lives = LIVES;
      });
      E.resetAll();
      E.S.roundT = 180;
      E.count('Trois vies chacun');
    },
    onFall: function (E, f) {
      f.lives--;
      var by = f.lastBy;
      if (by && by.p && by !== f) by.p.pts += 1;
      E.S.flash = 0.2;
      if (f.lives <= 0) {
        f.out = true;
        E.banner(f.label + ' est éjecté pour de bon !', 1.6);
      } else {
        E.banner(f.label + ' est éjecté !', 1.2);
        E.respawn(f, true);
        f.inv = 2;
        f.lastBy = null;
      }
      return true;
    },
    rules: function (E) {
      var left = E.S.fighters.filter(function (f) { return !f.out; });
      if (E.S.roundT <= 0 && left.length > 1) {
        // Temps écoulé : le plus de vies, puis le plus petit pourcentage.
        left.sort(function (a, b) { return b.lives - a.lives || a.pct - b.pct; });
        E.banner('Temps écoulé !', 1.4);
        left.slice(1).forEach(function (f) { f.out = true; });
        left = left.slice(0, 1);
      }
      if (left.length <= 1) {
        var w = left[0];
        if (!w) return E.end('Personne ne reste !', '', false);
        w.state = 'win';
        w.st = 0;
        E.after(1.4, function () {
          E.end((w.bot ? 'Le robot' : w.label) + ' gagne l\'éjection !', M.PERSOS[w.id].label + ' reste seul dans l\'arène',
            w.bot ? { label: 'Le robot', color: '#f4f4f8' } : w.p);
        });
      }
    },
    drawHud: function (E, c, u) {
      drawCards(c, u);
    }
  });
  var S = E.S;

  // En haut : pour chacun, son pourcentage en grand (blanc, puis jaune, puis rouge) et ses vies.
  function drawCards(c, u) {
    var list = S.fighters;
    var n = list.length;
    var w = Math.min(3.4 * u, (A.W - 1.6 * u) / n - 0.4 * u);
    var x = A.W / 2 - (n * w + (n - 1) * 0.4 * u) / 2;
    var top = 0.9 * u;
    list.forEach(function (f) {
      c.globalAlpha = f.out ? 0.35 : 1;
      c.fillStyle = 'rgba(0,0,0,0.5)';
      c.fillRect(x, top, w, 1.5 * u);
      c.fillStyle = f.color;
      c.fillRect(x, top, 0.1 * u, 1.5 * u);
      E.drawSprite(c, f.id, M.PERSOS[f.id].roles.idle, x + 0.6 * u, top + 1.4 * u, 1.2 * u, 1);
      var p = Math.round(f.pct);
      var col = p < 50 ? '#ffffff' : p < 100 ? '#ffd426' : '#ff4a4a';
      var shake = p >= 100 && f.flash > 0 ? FX.shake(Math.sin(A.t * 60) * 0.05 * u) : 0;
      X.text(c, f.out ? '—' : p + '%', x + w * 0.62 + shake, top + 0.6 * u, 0.6 * u, 'center', col, true);
      for (var k = 0; k < LIVES; k++) {
        c.fillStyle = k < f.lives ? '#ff4a6a' : 'rgba(255,255,255,0.25)';
        c.beginPath();
        c.arc(x + w * 0.62 + (k - 1) * 0.35 * u, top + 1.2 * u, 0.11 * u, 0, Math.PI * 2);
        c.fill();
      }
      X.text(c, f.label, x + w - 0.15 * u, top + 0.25 * u, 0.22 * u, 'right', f.color);
      c.globalAlpha = 1;
      x += w + 0.4 * u;
    });
    if (S.phase === 'fight' && S.roundT < 30) X.text(c, String(Math.ceil(Math.max(0, S.roundT))), A.W / 2, 2.9 * u, 0.45 * u, 'center', '#ff8a8a', true);
  }

  ARCADE.add('ejection', E.spec({}));
})(this);
