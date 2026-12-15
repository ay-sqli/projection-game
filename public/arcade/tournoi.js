// Petit jeu « Tournoi » : six combats de suite contre l'ordinateur, chaque adversaire plus fort que le
// précédent ; le dernier est le champion, deux fois plus grand. Les joueurs (un à quatre) sont dans la
// même équipe ; la vie ne revient qu'en partie entre deux combats. Moteur : arcade/combat/moteur.js. ES5.
// Règles (télécommande, A.rules) : nombre de combats (fights : 3 ou 6 ; à trois, les adversaires montent
// plus vite jusqu'au même champion), difficulté (diff : facile = adversaires moins adroits, plus faibles
// et plus lents à réagir ; normale ; difficile = plus adroits et plus forts), combattants au hasard (pick).
(function (root) {
  'use strict';

  var ARCADE = root.ARCADE;
  var M = root.COMBAT_MOTEUR;
  if (!ARCADE || !M) return;
  var X = ARCADE.kit;
  var A = X.A;
  var STAGES = 6; // règle « fights »
  var COUNT = { 3: 'Trois', 6: 'Six' };

  var T = { stage: 0, ladder: [] };

  var E = M.make({
    modes: null,
    team: 'joueurs',
    noKoPoints: true,
    sky: ['#1a0d24', '#4a1f5a', '#ffcf5a'],
    edge: '#ffd426',
    moon: '#ffe08a',
    start: function (E) {
      STAGES = E.rule('fights', 6);
    },
    pickSub: function () {
      return (COUNT[STAGES] || STAGES) + ' adversaires de plus en plus forts';
    },
    begin: function (E) {
      STAGES = E.rule('fights', 6);
      var mine = E.S.fighters.map(function (f) { return f.id; });
      var free = M.ORDER.filter(function (id) { return mine.indexOf(id) < 0; });
      T.ladder = [];
      while (T.ladder.length < STAGES && free.length) T.ladder.push(free.splice(Math.floor(Math.random() * free.length), 1)[0]);
      T.stage = 0;
      nextStage();
    },
    onKO: function (E, f) {
      E.banner(f.bot ? 'K.O. !' : f.label + ' est K.O. !', 1.2);
    },
    rules: function (E) {
      var foe = boss();
      var players = E.S.fighters.filter(function (f) { return !f.bot; });
      if (foe && !E.alive(foe)) return win();
      if (players.length && !players.some(E.alive)) return lose();
      if (E.S.roundT <= 0) {
        // Temps écoulé : on compare la vie qui reste, en proportion.
        var mine = players.reduce(function (s, f) { return s + f.hp / f.maxHp; }, 0) / Math.max(1, players.length);
        if (foe && foe.hp / foe.maxHp <= mine) win();
        else lose();
      }
    },
    drawHud: function (E, c, u) {
      E.drawBars(c, u, { timer: true });
      drawLadder(c, u);
    }
  });
  var S = E.S;

  function boss() {
    for (var i = 0; i < S.fighters.length; i++) if (S.fighters[i].bot) return S.fighters[i];
    return null;
  }

  function nextStage() {
    var i = T.stage;
    var players = S.fighters.filter(function (f) { return !f.bot; });
    var many = 1 + 0.6 * (players.length - 1);
    var last = i === STAGES - 1;
    // Le niveau de cet adversaire sur l'échelle des six : à trois combats, on monte plus vite.
    var lv = STAGES > 1 ? i * 5 / (STAGES - 1) : 5;
    S.fighters = players;
    // Entre deux combats, un peu de vie revient ; un joueur K.O. revient avec la moitié.
    players.forEach(function (f) {
      var hp = f.hp <= 0 ? f.maxHp / 2 : Math.min(f.maxHp, f.hp + 35);
      E.reset(f);
      f.hp = i === 0 ? f.maxHp : hp;
    });
    E.addBot(E.botLevel({
      id: T.ladder[i], label: last ? 'Champion' : 'Combat ' + (i + 1), team: 'tournoi', color: last ? '#ffd426' : '#f4f4f8',
      lvl: Math.min(0.95, 0.15 + lv * 0.16), power: 0.75 + lv * 0.09, hp: Math.round((70 + lv * 18) * many * (last ? 1.6 : 1)),
      scale: last ? 1.6 : 1
    }, E.rule('diff', 'normal'), true));
    var keep = players.map(function (f) { return f.hp; });
    E.resetAll();
    players.forEach(function (f, k) { f.hp = keep[k]; });
    A.round = i + 1;
    S.roundT = 90;
    E.count(last ? 'Combat final : le champion !' : 'Combat ' + (i + 1) + ' sur ' + STAGES);
  }

  function win() {
    var foe = boss();
    T.stage++;
    S.fighters.forEach(function (f) {
      if (!f.bot && f.p) f.p.pts = T.stage;
      if (!f.bot && E.alive(f)) {
        f.state = 'win';
        f.st = 0;
      }
    });
    X.Sound.play('win');
    X.Sound.play('applause');
    if (T.stage >= STAGES) {
      var players = S.fighters.filter(function (f) { return !f.bot; });
      E.after(1.5, function () {
        E.end(players.length > 1 ? 'Vous avez gagné le tournoi !' : 'Tu as gagné le tournoi !', 'Le champion ' + M.PERSOS[foe.id].label + ' est battu',
          players.length === 1 ? players[0].p : { label: 'Toute l\'équipe', color: '#ffd426', team: true });
      });
      return;
    }
    E.banner(M.PERSOS[foe.id].label + ' est battu !', 2);
    E.after(2.6, nextStage);
  }

  function lose() {
    var foe = boss();
    E.end('Éliminé au combat ' + (T.stage + 1) + ' !', (foe ? M.PERSOS[foe.id].label + ' gagne' : '') + ' · ' + T.stage + (T.stage > 1 ? ' combats gagnés' : ' combat gagné'),
      foe ? { label: M.PERSOS[foe.id].label, color: '#f4f4f8' } : false);
  }

  // Le tableau du tournoi : les adversaires en petit, ceux battus barrés, le prochain allumé.
  function drawLadder(c, u) {
    var n = T.ladder.length;
    var size = 0.9 * u;
    var x0 = A.W / 2 - (n * size * 1.2) / 2 + size * 0.6;
    var y = 3.0 * u;
    for (var i = 0; i < n; i++) {
      var x = x0 + i * size * 1.2;
      var now = i === T.stage;
      c.fillStyle = now ? 'rgba(255,212,38,0.35)' : 'rgba(0,0,0,0.4)';
      c.fillRect(x - size / 2, y - size, size, size);
      if (now) {
        c.strokeStyle = '#ffd426';
        c.lineWidth = 0.05 * u;
        c.strokeRect(x - size / 2, y - size, size, size);
      }
      E.drawSprite(c, T.ladder[i], M.PERSOS[T.ladder[i]].roles.idle, x, y - 0.05 * u, size * (i === n - 1 ? 0.95 : 0.8), -1, i < T.stage ? 0.35 : 1);
      if (i < T.stage) X.text(c, '✓', x, y - size / 2, 0.5 * u, 'center', '#2fd16a', true);
      if (i === n - 1) X.text(c, '👑', x, y - size - 0.15 * u, 0.3 * u, 'center', '#ffffff');
    }
  }

  ARCADE.add('tournoi', E.spec({ tournoi: T }));
})(this);
