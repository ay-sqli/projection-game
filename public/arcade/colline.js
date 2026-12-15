// Petit jeu « Roi de la colline » : une couronne de lumière se pose sur un meuble. Reste seul dessous
// pour gagner des points (à plusieurs dessous, personne ne marque). Elle change de meuble de temps en
// temps. Le premier à 25 points gagne ; un K.O. renvoie dans l'arène après un instant.
// Contre l'ordinateur (deux robots) ou contre les autres joueurs. Moteur : arcade/combat/moteur.js. ES5.
// Règles (télécommande, A.rules) : points pour gagner (goal : 15, 25 ou 40), combattants au hasard (pick).
(function (root) {
  'use strict';
  // Réglages généraux (reglages.js) : flashs adoucis, clignotements ralentis, tremblements coupés.
  var FX = root.REGLAGES || { live: { calm: false, shake: true }, flash: function (a) { return a; }, hz: function (f) { return f; }, shake: function (v) { return v; } };

  var ARCADE = root.ARCADE;
  var M = root.COMBAT_MOTEUR;
  if (!ARCADE || !M) return;
  var X = ARCADE.kit;
  var A = X.A;
  var GOAL = 25; // points pour gagner (règle « goal »)
  var MOVE = 14; // secondes avant que la couronne change de meuble
  var TIME = 150;

  var Z = { x: 0, y: 0, w: 0, t: 0, owner: null, prev: null };

  var E = M.make({
    modes: [
      { id: 'bot', icon: '🤖', title: 'Contre l\'ordinateur', sub: 'Toi contre deux robots', min: 1 },
      { id: 'duo', icon: '🎮', title: 'Entre joueurs', sub: 'Deux manettes ou plus', min: 2 }
    ],
    allAt3: 'duo',
    noKoPoints: true,
    goText: 'Prends la couronne !',
    sky: ['#1b0f33', '#5a2a7a', '#ffb347'],
    art: 'herbe',
    pickSub: function (E) {
      return E.S.mode === 'bot' ? 'Contre deux robots' : 'Entre joueurs';
    },
    fightMsg: 'Reste seul sous la couronne pour marquer. Frapper pour pousser les autres, garde-le appuyé pour tirer.',
    begin: function (E) {
      GOAL = E.rule('goal', 25);
      if (E.S.mode === 'bot') {
        var n = Math.max(1, 3 - E.S.fighters.length);
        for (var i = 0; i < n; i++) E.addBot({ label: 'Robot ' + (i + 1), lvl: 0.45 });
      }
      E.resetAll();
      E.S.roundT = TIME;
      moveZone(true);
      E.count('Roi de la colline');
    },
    // Un K.O. ne sort pas du jeu : on revient au bout d'un instant.
    onKO: function (E, f) {
      f.respawnT = 1.6;
      E.banner('K.O. !', 0.8);
    },
    botTarget: function () {
      return Z.w ? { x: Z.x, y: Z.y } : null;
    },
    tick: function (E, dt) {
      E.S.fighters.forEach(function (f) {
        if (f.state === 'ko' && f.respawnT > 0) {
          f.respawnT -= dt;
          if (f.respawnT <= 0) E.respawn(f, true);
        }
      });
    },
    rules: function (E, dt) {
      var u = A.u;
      Z.t -= dt;
      if (Z.t <= 0) moveZone(false);
      var inside = E.S.fighters.filter(function (f) {
        return E.alive(f) && f.onGround && Math.abs(f.x - Z.x) < Z.w / 2 && Math.abs(f.y - Z.y) < 0.5 * u;
      });
      Z.owner = inside.length === 1 ? inside[0] : null;
      Z.contested = inside.length > 1;
      if (Z.owner) {
        var f = Z.owner;
        var before = Math.floor(f.score);
        f.score += dt;
        if (Math.floor(f.score) > before) {
          X.Sound.play('coin');
          if (f.p) f.p.pts = Math.floor(f.score);
        }
        if (f.score >= GOAL) return finish(f);
      }
      if (E.S.roundT <= 0) {
        var best = E.S.fighters.slice().sort(function (a, b) { return b.score - a.score; })[0];
        finish(best);
      }
    },
    drawUnder: function (E, c, u) {
      if (!Z.w) return;
      var col = Z.owner ? Z.owner.color : Z.contested ? '#ff4a4a' : '#ffd426';
      var warn = Z.t < 3 && Math.floor(Z.t * FX.hz(3) * 2) % 2;
      c.save();
      // Un rayon de lumière qui tombe sur le meuble.
      var g = c.createLinearGradient(0, Z.y - 5 * u, 0, Z.y);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(1, col);
      c.globalAlpha = warn ? 0.15 : 0.35;
      c.fillStyle = g;
      c.fillRect(Z.x - Z.w / 2, Z.y - 5 * u, Z.w, 5 * u);
      c.globalAlpha = 1;
      c.strokeStyle = col;
      c.lineWidth = 0.12 * u;
      c.shadowColor = col;
      c.shadowBlur = 18;
      c.beginPath();
      c.moveTo(Z.x - Z.w / 2, Z.y);
      c.lineTo(Z.x + Z.w / 2, Z.y);
      c.stroke();
      c.restore();
      X.text(c, '👑', Z.x, Z.y - 3.1 * u + Math.sin(A.t * 3) * 0.15 * u, 0.8 * u, 'center', '#ffffff');
    },
    drawHud: function (E, c, u) {
      drawScores(c, u);
    }
  });
  var S = E.S;

  // La couronne se pose sur un autre meuble, assez loin de l'ancien.
  function moveZone(first) {
    var u = A.u;
    var spots = X.spots(0.5 * u).filter(function (s) { return s.y > 3 * u && s.floor.bx - s.floor.ax > 1.6 * u; });
    if (!spots.length) spots = [{ x: A.W / 2, y: A.H * 0.7, floor: null }];
    var far = spots.filter(function (s) { return !Z.prev || Math.abs(s.x - Z.x) > 3 * u; });
    var s = M.pick(far.length ? far : spots);
    Z.prev = s.floor;
    var len = s.floor ? s.floor.bx - s.floor.ax : 3 * u;
    Z.w = Math.min(2.4 * u, len - 0.2 * u);
    Z.x = s.floor ? Math.max(s.floor.ax + Z.w / 2, Math.min(s.floor.bx - Z.w / 2, s.x)) : s.x;
    Z.y = s.floor ? s.floor.ay + ((s.floor.by - s.floor.ay) * (Z.x - s.floor.ax)) / Math.max(1, len) : s.y;
    Z.t = MOVE;
    Z.owner = null;
    if (!first) {
      E.banner('La couronne change de meuble !', 1.2);
      X.Sound.play('twinkle');
    }
  }

  function finish(f) {
    S.fighters.forEach(function (o) { if (o.p) o.p.pts = Math.floor(o.score); });
    f.state = 'win';
    var name = f.bot ? 'Le ' + f.label.toLowerCase() : f.label;
    E.end(name + ' est roi de la colline !', M.PERSOS[f.id].label + ' · ' + Math.floor(f.score) + ' points',
      f.bot ? { label: f.label, color: f.color } : f.p);
  }

  // Les scores en haut : une jauge par combattant, qui se remplit jusqu'à la couronne ; 🛟 : joueur aidé.
  function drawScores(c, u) {
    var list = S.fighters;
    var n = list.length;
    var w = Math.min(4.6 * u, (A.W - 1.6 * u) / n - 0.4 * u);
    var x = A.W / 2 - (n * w + (n - 1) * 0.4 * u) / 2;
    var top = 1.0 * u;
    list.forEach(function (f) {
      c.fillStyle = 'rgba(0,0,0,0.55)';
      c.fillRect(x - 0.06 * u, top - 0.06 * u, w + 0.12 * u, 0.42 * u);
      c.fillStyle = f.color;
      c.fillRect(x, top, w * Math.min(1, f.score / GOAL), 0.3 * u);
      X.text(c, (f.label ? f.label + (f.help ? ' 🛟' : '') + ' · ' : '') + Math.floor(f.score) + ' / ' + GOAL, x, top + 0.62 * u, 0.26 * u, 'left', f.color);
      if (Z.owner === f) X.text(c, '👑', x + w, top + 0.1 * u, 0.4 * u, 'center', '#ffffff');
      x += w + 0.4 * u;
    });
    X.text(c, String(Math.ceil(Math.max(0, S.roundT))), A.W / 2, top + 1.25 * u, 0.4 * u, 'center', S.roundT < 15 ? '#ff8a8a' : '#ffffff', true);
  }

  ARCADE.add('colline', E.spec({ zone: Z }));
})(this);
