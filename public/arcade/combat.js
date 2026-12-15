// Petit jeu « Combat » : deux combattants (jusqu'à quatre) s'affrontent sur les meubles de la pièce,
// qui servent d'arène. Au début, J1 choisit : contre l'ordinateur ou contre un joueur 2 ; puis chacun
// choisit son personnage. Ensuite : ◀ ▶ pour bouger, Saut (deux fois en l'air), Frapper (trois coups
// enchaînés : le troisième envoie loin), garder Frapper appuyé puis lâcher pour tirer, reculer pour se
// protéger. Tomber hors du mur coûte de la vie. Le premier à deux manches gagne.
// Le moteur commun est dans arcade/combat/moteur.js. Écrit en ES5.
(function (root) {
  'use strict';

  var ARCADE = root.ARCADE;
  var M = root.COMBAT_MOTEUR;
  if (!ARCADE || !M) return;
  var X = ARCADE.kit;
  var A = X.A;
  var WINS = 2; // manches pour gagner le combat

  var E = M.make({
    modes: M.DUEL,
    allAt3: 'duo',
    pickSub: function (E) {
      return E.S.mode === 'bot' ? 'Contre l\'ordinateur' : A.players.length > 2 ? 'Tous contre tous' : 'Contre un joueur 2';
    },
    begin: function (E) {
      if (E.S.mode === 'bot') E.addBot();
      startRound();
    },
    rules: function (E) {
      var alive = E.S.fighters.filter(E.alive);
      if (alive.length <= 1 || E.S.roundT <= 0) E.after(1.2, endRound);
    },
    drawHud: function (E, c, u) {
      E.drawBars(c, u, { wins: WINS, timer: true, caption: 'Manche ' + A.round });
    }
  });
  var S = E.S;

  function startRound() {
    E.resetAll();
    S.roundT = 60;
    E.count('Manche ' + A.round);
  }

  function endRound() {
    var alive = S.fighters.filter(E.alive);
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

  function afterRound() {
    var champ = null;
    S.fighters.forEach(function (f) { if (f.wins >= WINS) champ = f; });
    if (champ) {
      var name = M.PERSOS[champ.id].label;
      E.end(champ.bot ? 'Le robot gagne le combat !' : champ.label + ' gagne le combat !', name + ' remporte ' + WINS + ' manches',
        champ.bot ? { label: 'Le robot', color: '#f4f4f8' } : champ.p);
      return;
    }
    A.round++;
    startRound();
  }

  ARCADE.add('combat', E.spec({}));
})(this);
