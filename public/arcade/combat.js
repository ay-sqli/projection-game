// Petit jeu « Combat » : deux combattants (jusqu'à quatre) s'affrontent sur les meubles de la pièce,
// qui servent d'arène. Au début, J1 choisit : contre l'ordinateur ou contre un joueur 2 ; puis chacun
// choisit son personnage. Ensuite : ◀ ▶ pour bouger, Saut (deux fois en l'air), Frapper (trois coups
// enchaînés : le troisième envoie loin), garder Frapper appuyé puis lâcher pour tirer, reculer pour se
// protéger. Tomber hors du mur coûte de la vie. Le premier à deux manches gagne.
// Règles (télécommande, A.rules) : manches pour gagner (rounds, 2), chrono de chaque manche (time, 60 s ;
// 0 : sans chrono, la manche ne finit que par K.O.), points de vie (hp, 100), niveau de l'ordinateur
// (cpu), deux contre deux à quatre (teams : J1 + J3 contre J2 + J4, la dernière équipe debout gagne la
// manche), combattants au hasard (pick).
// Le moteur commun est dans arcade/combat/moteur.js. Écrit en ES5.
(function (root) {
  'use strict';

  var ARCADE = root.ARCADE;
  var M = root.COMBAT_MOTEUR;
  if (!ARCADE || !M) return;
  var X = ARCADE.kit;
  var A = X.A;
  var WINS = 2; // manches pour gagner le combat (règle « rounds »)
  var TIME = 60; // secondes par manche (règle « time » ; 0 : sans chrono)

  var E = M.make({
    modes: M.DUEL,
    allAt3: 'duo',
    teamRule: true,
    hp: function (E) {
      return E.rule('hp', 100);
    },
    pickSub: function (E) {
      if (E.S.mode !== 'bot' && E.teamsPlanned()) {
        var l = A.players.map(E.playerLabel);
        return 'Deux contre deux : ' + l[0] + ' + ' + l[2] + ' contre ' + l[1] + ' + ' + l[3];
      }
      return E.S.mode === 'bot' ? 'Contre l\'ordinateur' : A.players.length > 2 ? 'Tous contre tous' : 'Contre un joueur 2';
    },
    begin: function (E) {
      WINS = E.rule('rounds', 2);
      TIME = E.rule('time', 60);
      if (E.S.mode === 'bot') E.addBot(E.botLevel({ hp: E.rule('hp', 100) }, E.rule('cpu', 'normal')));
      startRound();
    },
    rules: function (E) {
      var alive = E.S.fighters.filter(E.alive);
      if (E.sides(alive) <= 1 || E.S.roundT <= 0) E.after(1.2, endRound);
    },
    drawHud: function (E, c, u) {
      E.drawBars(c, u, { wins: WINS, timer: TIME > 0, caption: 'Manche ' + A.round });
    }
  });
  var S = E.S;

  function startRound() {
    E.resetAll();
    S.roundT = TIME > 0 ? TIME : Infinity;
    E.count(S.teams && A.round === 1 ? 'Deux contre deux !' : 'Manche ' + A.round);
  }

  function endRound() {
    var alive = S.fighters.filter(E.alive);
    if (S.teams) return endTeamRound(alive);
    var winner = null;
    if (alive.length === 1) winner = alive[0];
    else if (alive.length > 1) {
      // Temps écoulé : le plus en forme gagne la manche.
      alive.sort(function (a, b) { return b.hp - a.hp; });
      if (alive[0].hp > alive[1].hp) winner = alive[0];
    }
    if (winner) {
      winner.wins++;
      winner.state = 'win';
      winner.st = 0;
      if (winner.p) winner.p.pts += 1;
      E.banner((winner.bot ? 'Le robot' : winner.label + ' (' + M.PERSOS[winner.id].label + ')') + ' gagne la manche !', 2.4);
      X.Sound.play('win');
      X.Sound.play('applause');
    } else {
      E.banner('Égalité !', 2.4);
      X.Sound.play('whistle');
    }
    E.after(2.6, afterRound);
  }

  // Deux contre deux : la dernière équipe debout gagne la manche ; au bout du chrono, celle à qui il
  // reste le plus de vie (en proportion, pour ne pas désavantager un joueur aidé).
  function endTeamRound(alive) {
    var left = {};
    alive.forEach(function (f) { left[f.team] = (left[f.team] || 0) + f.hp / f.maxHp; });
    var teams = Object.keys(left).sort(function (a, b) { return left[b] - left[a]; });
    var win = null;
    if (teams.length === 1 || (teams.length > 1 && left[teams[0]] > left[teams[1]])) win = +teams[0];
    if (win) {
      E.teamMembers(win).forEach(function (f) {
        f.wins++;
        if (f.p) f.p.pts += 1;
        if (E.alive(f)) {
          f.state = 'win';
          f.st = 0;
        }
      });
      E.banner(E.teamTitle(win) + ' gagne la manche !', 2.4);
      X.Sound.play('win');
      X.Sound.play('applause');
    } else {
      E.banner('Égalité !', 2.4);
      X.Sound.play('whistle');
    }
    E.after(2.6, afterRound);
  }

  function afterRound() {
    var champ = null;
    S.fighters.forEach(function (f) { if (f.wins >= WINS) champ = f; });
    var many = WINS > 1 ? ' manches' : ' manche';
    if (champ && S.teams) {
      var team = E.teamMembers(champ.team).map(function (f) { return f.label + ' (' + M.PERSOS[f.id].label + ')'; });
      E.end(E.teamTitle(champ.team) + ' gagne le combat !', team.join(' et ') + ' remportent ' + WINS + many, E.teamWho(champ.team));
      return;
    }
    if (champ) {
      var name = M.PERSOS[champ.id].label;
      E.end(champ.bot ? 'Le robot gagne le combat !' : champ.label + ' gagne le combat !', name + ' remporte ' + WINS + many,
        champ.bot ? { label: 'Le robot', color: '#f4f4f8' } : champ.p);
      return;
    }
    A.round++;
    startRound();
  }

  ARCADE.add('combat', E.spec({}));
})(this);
