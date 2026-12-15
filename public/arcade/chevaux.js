// Petit jeu « Petits chevaux » : le jeu de plateau en croix, de 2 à 4 joueurs, sur toute l'image du
// projecteur (il ne suit pas les repères), avec les règles du Parchís. Chacun lance deux dés sur son
// téléphone ; chaque dé est un nombre de pas : on choisit le nombre de pas, puis le pion (les deux dés
// sur le même pion ou sur deux pions). Un 6 fait sortir un pion, un double fait rejouer (trois doubles
// de suite : on passe son tour). Prendre un pion adverse le renvoie à la maison et donne 20 pas de
// bonus, faire arriver un pion au centre en donne 10 : on choisit quel pion les fait. On fait le tour
// du plateau puis on monte dans sa colonne jusqu'au centre, au chiffre exact ; les cases étoile
// protègent. Le premier avec tous ses pions au centre gagne. Seul, on joue contre un robot.
//
// Les règles au choix (A.rules, voir RULES.chevaux dans modes.js ; les valeurs par défaut donnent le
// jeu d'origine, à l'identique) :
// - exit : le dé qui fait sortir un pion, 6 (d'origine) ou 5 (comme au vrai Parchís). Il faut qu'un
//   des deux dés montre ce chiffre (la somme des deux dés ne compte pas).
// - walls : les barrages. Deux pions d'un même joueur sur la même case du parcours font un mur :
//   personne (même pas lui) ne peut le passer ni s'y poser, donc on n'y prend pas de pion. Les colonnes
//   d'arrivée n'ont pas de barrage. Quand un dé fait 6, le joueur doit d'abord ouvrir un de ses
//   barrages (avancer un des deux pions) s'il le peut ; sinon le 6 se joue comme d'habitude.
// - pawns : 2, 3 ou 4 pions chacun (4 d'origine) ; on gagne quand ils sont tous au centre.
// - bots : 'auto' (d'origine : un robot seulement quand on est seul), ou 0 à 3 robots en plus des
//   joueurs, dans la limite des 4 places. Il faut toujours au moins un joueur.
// - botLvl : 'facile' (joue surtout au hasard), 'normal' (le robot d'origine), 'fort' (prend, s'abrite,
//   fait des barrages et évite de laisser un pion à portée d'un adversaire).
// Couleurs pour daltoniens (REGLAGES.safeColors()) : chaque couleur a aussi son symbole ● ▲ ■ ◆, qui
// donne sa forme au pion et se voit dans la maison, au centre et devant le nom. Écrit en ES5.
(function (root) {
  'use strict';

  var ARCADE = root.ARCADE;
  if (!ARCADE) return;
  var X = ARCADE.kit;
  var A = X.A;

  // Des couleurs vives sur le plateau : celle de chaque joueur, en plus franc. Les coins sans joueur
  // prennent les couleurs qui restent, comme sur un vrai plateau.
  var VIVID = { '#ffd23f': '#ffcc12', '#ff5a5f': '#ff3346', '#4da3ff': '#2b86ff', '#5ee07a': '#1fd35c' };
  var PALETTE = ['#ffcc12', '#ff3346', '#2b86ff', '#1fd35c'];
  var IDLE = '#a69cd0';
  var INK = '#1a1030';
  var TURN = 30; // secondes pour jouer, ensuite la manette joue toute seule
  var HOP = 0.14; // durée d'un saut de case
  var LAST = 56; // le centre : 51 cases de tour, 5 cases de colonne, puis l'arrivée

  // Le parcours : 52 cases autour de la croix (grille de 15 × 15), dans le sens des aiguilles d'une montre.
  var TRACK = [];
  (function () {
    var c, r;
    for (c = 0; c <= 5; c++) TRACK.push([c, 6]);
    for (r = 5; r >= 0; r--) TRACK.push([6, r]);
    TRACK.push([7, 0]);
    for (r = 0; r <= 5; r++) TRACK.push([8, r]);
    for (c = 9; c <= 14; c++) TRACK.push([c, 6]);
    TRACK.push([14, 7]);
    for (c = 14; c >= 9; c--) TRACK.push([c, 8]);
    for (r = 9; r <= 14; r++) TRACK.push([8, r]);
    TRACK.push([7, 14]);
    for (r = 14; r >= 9; r--) TRACK.push([6, r]);
    for (c = 5; c >= 0; c--) TRACK.push([c, 8]);
    TRACK.push([0, 7]);
  })();

  // Chaque coin k (0 en haut à gauche, puis dans le sens des aiguilles d'une montre) : sa case de
  // départ sur le parcours, sa colonne d'arrivée, sa maison.
  var START = [1, 14, 27, 40];
  var HOME = [
    [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
    [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
    [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]],
    [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]]
  ];
  var YARD = [[0, 0], [9, 0], [9, 9], [0, 9]];
  var SAFE = [1, 9, 14, 22, 27, 35, 40, 48]; // les cases de départ et les étoiles
  var FINISH = [[6.75, 7.5], [7.5, 6.75], [8.25, 7.5], [7.5, 8.25]];

  var PRISE = 20; // pas de bonus pour un pion pris
  var ARRIVEE = 10; // pas de bonus pour un pion arrivé au centre
  var SYMBOLS = ['●', '▲', '■', '◆']; // comme REGLAGES.SYMBOLS : rond, triangle, carré, losange
  var WORDS = { 2: 'deux', 3: 'trois', 4: 'quatre' };

  // counts : les nombres de pas qui restent à jouer ce tour (chaque dé, puis les bonus gagnés) ;
  // pick : celui qu'on a choisi ; list : les coups possibles avec lui ; rules : les règles de la partie.
  var S = {
    seats: [], turn: 0, phase: 'wait', dice: [1, 1], shown: [1, 1], counts: [], pick: 0, list: [], mover: null,
    rules: { exit: 6, walls: false, pawns: 4, bots: 'auto', botLvl: 'normal' }
  };

  // Les règles de la partie (A.rules, rangées par arcade.js avant chaque partie), sinon celles d'origine.
  function readRules() {
    var R = A.rules || {};
    var bots = R.bots === 'auto' || R.bots == null || R.bots === '' ? NaN : Number(R.bots);
    var pawns = Number(R.pawns);
    return {
      exit: Number(R.exit) === 5 ? 5 : 6,
      walls: R.walls === true || R.walls === 'true',
      pawns: pawns === 2 || pawns === 3 ? pawns : 4,
      bots: bots >= 0 && bots <= 3 ? Math.floor(bots) : 'auto',
      botLvl: R.botLvl === 'facile' || R.botLvl === 'fort' ? R.botLvl : 'normal'
    };
  }

  // Le temps laissé à un joueur (« Temps pour réagir » des réglages : × 1, 1,5 ou 2).
  function react(t) {
    return X.react ? X.react(t) : t;
  }

  // ---------- couleurs pour daltoniens ----------

  function safeMode() {
    var R = root.REGLAGES;
    return !!(R && R.safeColors && R.safeColors());
  }

  // Le rang du symbole d'une couleur : celui de la couleur (jaune ●, rouge ▲, bleu ■, vert ◆, comme les
  // joueurs 1 à 4, et pareil pour les couleurs pour daltoniens) ; k, le coin, si la couleur est inconnue.
  function symIndex(col, k) {
    var R = root.REGLAGES;
    var lists = [PALETTE, Object.keys(VIVID), (R && R.SAFE_COLORS) || []];
    for (var i = 0; i < lists.length; i++) {
      var j = lists[i].indexOf(col);
      if (j >= 0 && j < 4) return j;
    }
    return k % 4;
  }

  function symList() {
    var R = root.REGLAGES;
    return R && R.SYMBOLS && R.SYMBOLS.length >= 4 ? R.SYMBOLS : SYMBOLS;
  }

  // Le rang du symbole d'une place : celui du joueur (p.sym, donné par arcade.js, le même que sur sa
  // manette), sinon celui de sa couleur (les robots).
  function seatSym(seat) {
    var j = seat.p && seat.p.sym ? symList().indexOf(seat.p.sym) : -1;
    return j >= 0 && j < 4 ? j : symIndex(seat.color, seat.k);
  }

  function symOf(seat) {
    return symList()[seatSym(seat)];
  }

  // Les couleurs des robots et des coins vides : celles du plateau, ou celles pour daltoniens si les
  // joueurs les ont déjà.
  function paletteFor(used) {
    var R = root.REGLAGES;
    var safe = R && R.SAFE_COLORS;
    if (safe && used.some(function (c) { return safe.indexOf(c) >= 0; })) return safe;
    return PALETTE;
  }

  function playerName(p) {
    return X.label ? X.label(p) : 'Joueur ' + p.n;
  }

  // Le nom d'une place, avec son symbole devant en couleurs pour daltoniens.
  function seatName(s) {
    var name = s.bot ? s.name : playerName(s.p);
    return safeMode() ? symOf(s) + ' ' + name : name;
  }

  function seatOf(p) {
    for (var i = 0; i < S.seats.length; i++) if (S.seats[i].p === p) return S.seats[i];
    return null;
  }

  function current() {
    return S.seats[S.turn] || null;
  }

  function quadSeat(k) {
    for (var i = 0; i < S.seats.length; i++) if (S.seats[i].k === k) return S.seats[i];
    return null;
  }

  // La case d'un pion sur le parcours commun (-1 : à la maison, dans sa colonne ou arrivé).
  function absOf(seat, rel) {
    return rel >= 0 && rel <= 50 ? (START[seat.k] + rel) % 52 : -1;
  }

  // La place du pion i dans la maison (et au centre) : avec deux pions, en diagonale.
  function slotOf(n, i) {
    return n === 2 ? (i ? 3 : 0) : i;
  }

  // Centre de la case d'un pion, en cases (la grille fait 15 de côté).
  function cellOf(seat, rel, i) {
    i = slotOf(seat.pawns.length, i);
    if (rel < 0) {
      var o = YARD[seat.k];
      return { x: o[0] + (i % 2 ? 4.1 : 1.9), y: o[1] + (i < 2 ? 1.9 : 4.1) };
    }
    if (rel <= 50) {
      var t = TRACK[(START[seat.k] + rel) % 52];
      return { x: t[0] + 0.5, y: t[1] + 0.5 };
    }
    if (rel < LAST) {
      var h = HOME[seat.k][rel - 51];
      return { x: h[0] + 0.5, y: h[1] + 0.5 };
    }
    var f = FINISH[seat.k];
    return { x: f[0] + ((i % 2) - 0.5) * 0.4, y: f[1] + ((i < 2 ? 0 : 1) - 0.5) * 0.4 };
  }

  // Les pions adverses sur une case du parcours (une case étoile protège).
  function victims(seat, abs) {
    var list = [];
    if (abs < 0 || SAFE.indexOf(abs) >= 0) return list;
    S.seats.forEach(function (o) {
      if (o === seat) return;
      o.pawns.forEach(function (rel, j) {
        if (absOf(o, rel) === abs) list.push({ seat: o, pawn: j });
      });
    });
    return list;
  }

  // Le nombre de pions d'un joueur sur une case du parcours.
  function countAt(o, abs) {
    var n = 0;
    o.pawns.forEach(function (rel) { if (absOf(o, rel) === abs) n++; });
    return n;
  }

  // Règle des barrages : deux pions d'un même joueur sur une case du parcours font un mur.
  function wallAt(abs) {
    if (!S.rules.walls || abs < 0) return null;
    for (var i = 0; i < S.seats.length; i++) if (countAt(S.seats[i], abs) >= 2) return S.seats[i];
    return null;
  }

  // Un mur sur le chemin d'un pion, de la case après from jusqu'à to (sur le parcours commun ; pour
  // sortir, from = -1 : la case de départ compte).
  function blocked(seat, from, to) {
    if (!S.rules.walls) return false;
    for (var r = Math.max(0, from + 1); r <= Math.min(to, 50); r++) if (wallAt(absOf(seat, r))) return true;
    return false;
  }

  // Le coup avance un pion d'un barrage du joueur (il l'ouvre), ou le pose sur son autre pion (il en fait un).
  function opensWall(seat, m) {
    return S.rules.walls && m.from >= 0 && m.from <= 50 && countAt(seat, absOf(seat, m.from)) >= 2;
  }

  function makesWall(seat, m) {
    return S.rules.walls && m.to <= 50 && countAt(seat, absOf(seat, m.to)) === 1;
  }

  // Les coups possibles avec d pas : sortir un pion (un dé qui fait 6, ou 5 selon les règles, pas un
  // bonus), ou avancer un pion sans dépasser le centre (ni passer un barrage).
  function movesFor(seat, d, canExit) {
    var list = [];
    var out = false;
    seat.pawns.forEach(function (rel, i) {
      if (rel < 0) {
        if (canExit && d === S.rules.exit && !out && !blocked(seat, -1, 0)) {
          out = true;
          list.unshift({ pawn: i, from: -1, to: 0 });
        }
      } else if (rel < LAST && rel + d <= LAST && !blocked(seat, rel, rel + d) && !list.some(function (m) { return m.from === rel; })) {
        list.push({ pawn: i, from: rel, to: rel + d });
      }
    });
    return list;
  }

  // ---------- les nombres de pas ----------

  function movesOf(seat, cnt) {
    if (!cnt) return [];
    var list = movesFor(seat, cnt.n, cnt.kind === 'dé');
    // Barrages : un dé qui fait 6 doit d'abord ouvrir un barrage du joueur, s'il le peut.
    if (S.rules.walls && cnt.kind === 'dé' && cnt.n === 6) {
      var open = list.filter(function (m) { return opensWall(seat, m); });
      if (open.length) return open;
    }
    return list;
  }

  // Un nombre de pas qu'aucun pion ne peut faire tout de suite reste en attente jusqu'à la fin du tour :
  // avec un 6 et un 3, le 3 sert au pion qu'on vient de sortir avec le 6.
  function usable(seat, c) {
    return movesOf(seat, c).length > 0;
  }

  function anyUsable(seat) {
    return S.counts.some(function (c) { return usable(seat, c); });
  }

  function countLabel(c) {
    return (c.kind === 'dé' ? '🎲 ' : c.kind === 'prise' ? '⭐ ' : '🏁 ') + c.n + ' pas';
  }

  // Les nombres de pas proposés sur la manette : ceux qu'un pion peut faire maintenant, sans doublon
  // (un double 4 ne montre qu'un « 4 pas »).
  function countChoices() {
    var seen = {};
    var out = [];
    var s = current();
    S.counts.forEach(function (c, i) {
      var key = c.kind + c.n;
      if (!seen[key] && usable(s, c)) {
        seen[key] = true;
        out.push(i);
      }
    });
    return out;
  }

  // Combien de boutons « nombre de pas » la manette montre avant les pions (aucun s'il n'y a qu'un choix).
  function countButtons() {
    var n = countChoices().length;
    return n > 1 ? n : 0;
  }

  function setPick(i) {
    S.pick = i;
    S.list = movesOf(current(), S.counts[i]);
  }

  // « Pion 2 » sur le téléphone, c'est le pion marqué 2 sur le plateau.
  function label(m) {
    if (m.from < 0) return 'Sortir un pion';
    var cur = current();
    var txt = 'Pion ' + (m.pawn + 1);
    if (m.to === LAST) return txt + ' → au centre';
    if (cur && m.to <= 50 && victims(cur, absOf(cur, m.to)).length) return txt + ' → prend un pion';
    if (cur && opensWall(cur, m)) return txt + ' → ouvre le barrage';
    if (cur && makesWall(cur, m)) return txt + ' → barrage';
    return txt;
  }

  function vivid(col) {
    return VIVID[col] || col;
  }

  // ---------- la partie ----------

  // Les pions d'une place, tous à la maison.
  function homePawns() {
    var list = [];
    for (var i = 0; i < S.rules.pawns; i++) list.push(-1);
    return list;
  }

  // Le nom d'un robot qui arrive : « Robot », ou « Robot 2 », « Robot 3 »… s'il y en a déjà un.
  function nextBotName(self) {
    var names = S.seats.filter(function (s) { return s.bot && s !== self; }).map(function (s) { return s.name; });
    if (!names.length) return 'Robot';
    for (var k = 2; ; k++) if (names.indexOf('Robot ' + k) < 0) return 'Robot ' + k;
  }

  // Deux places de la même couleur (un joueur arrive avec la couleur d'un robot) : le robot en change.
  function fixColors() {
    S.seats.forEach(function (s, i) {
      if (!s.bot) return;
      var clash = S.seats.some(function (o, j) { return o !== s && o.color === s.color && (!o.bot || j < i); });
      if (!clash) return;
      var used = S.seats.map(function (o) { return o.color; });
      var free = paletteFor(used).filter(function (c) { return used.indexOf(c) < 0; });
      if (free.length) s.color = free[0];
    });
  }

  function newGame() {
    S.rules = readRules();
    var humans = A.players.slice().sort(function (a, b) { return a.n - b.n; }).slice(0, 4);
    S.seats = humans.map(function (p) {
      return { p: p, bot: false, color: vivid(p.color), k: 0, pawns: homePawns(), sel: 100 };
    });
    // Les robots : un seul quand on est seul (« auto », d'origine), sinon le nombre choisi dans les
    // règles, dans la limite des 4 places. Sans joueur, pas de robot.
    var nb = S.rules.bots === 'auto' ? (humans.length === 1 ? 1 : 0) : Math.min(S.rules.bots, 4 - humans.length);
    if (!humans.length) nb = 0;
    var used = humans.map(function (p) { return vivid(p.color); });
    var free = paletteFor(used).filter(function (c) { return used.indexOf(c) < 0; });
    for (var j = 0; j < nb; j++) {
      S.seats.push({ p: null, bot: true, name: nb > 1 ? 'Robot ' + (j + 1) : 'Robot', color: free[j] || IDLE, k: 0, pawns: homePawns(), sel: 100 });
    }
    S.mover = null;
    S.list = [];
    if (S.seats.length < 2) {
      S.phase = 'wait';
      return;
    }
    // À deux, face à face ; à trois ou quatre, tout autour.
    var corners = S.seats.length === 2 ? [0, 2] : [0, 1, 2, 3];
    S.seats.forEach(function (s, i) { s.k = corners[i]; });
    S.turn = Math.floor(Math.random() * S.seats.length);
    startTurn();
  }

  function startTurn() {
    S.doubles = 0;
    S.tries = 0;
    rollPrompt();
  }

  function rollPrompt() {
    S.phase = 'roll';
    S.list = [];
    S.counts = [];
    S.turnT = react(TURN);
    S.botT = 0.8 + Math.random() * 0.5;
    var s = current();
    if (s) s.sel = 100;
    if (s && !s.bot) X.emit('turn@' + s.p.src);
  }

  function nextTurn() {
    S.turn = (S.turn + 1) % S.seats.length;
    startTurn();
  }

  function roll() {
    if (S.phase !== 'roll') return;
    S.phase = 'rolling';
    S.rollT = 0.75;
    for (var k = 0; k < 2; k++) S.dice[k] = S.force && S.force.length ? S.force.shift() : 1 + Math.floor(Math.random() * 6);
    if (X.Sound) X.Sound.play('dice');
  }

  function rolled() {
    var s = current();
    S.shown = S.dice.slice();
    S.double = S.dice[0] === S.dice[1];
    if (S.double) S.doubles++;
    if (S.doubles >= 3) {
      X.toast('Trois doubles de suite : ' + seatName(s) + ' passe son tour', s.color);
      nextTurn();
      return;
    }
    S.counts = [{ n: S.dice[0], kind: 'dé', d: 0 }, { n: S.dice[1], kind: 'dé', d: 1 }];
    if (!anyUsable(s)) {
      S.counts = [];
      // Aucun pion dehors : trois essais pour faire un 6. Un double sans coup fait quand même rejouer.
      var waiting = s.pawns.every(function (r) { return r < 0 || r === LAST; });
      S.phase = 'none';
      S.noSix = waiting && S.tries < 2;
      S.retry = S.noSix || S.double;
      if (S.noSix) S.tries++;
      S.autoT = S.retry ? 0.9 : 1.3;
      return;
    }
    choosePhase();
  }

  // On choisit le nombre de pas puis le pion. D'abord le bonus qu'on vient de gagner, sinon le premier dé.
  function choosePhase() {
    var s = current();
    var ch = countChoices();
    var bonus = -1;
    ch.forEach(function (i) { if (S.counts[i].kind !== 'dé') bonus = i; });
    setPick(bonus >= 0 ? bonus : ch[0]);
    S.phase = 'move';
    S.turnT = react(TURN);
    // Un seul nombre de pas et un seul coup possible : il se joue tout seul.
    S.autoT = countChoices().length === 1 && S.list.length === 1 ? react(0.9) : 0;
    s.sel = 100 + countButtons();
    S.botT = 0.6 + Math.random() * 0.4;
  }

  function doMove(m) {
    if (S.phase !== 'move' || !m) return;
    var cnt = S.counts.splice(S.pick, 1)[0];
    S.phase = 'moving';
    S.mover = { seat: current(), m: m, t: 0, steps: m.from < 0 ? 1 : m.to - m.from, cnt: cnt };
  }

  function landed() {
    var s = S.mover.seat;
    var m = S.mover.m;
    S.mover = null;
    s.pawns[m.pawn] = m.to;
    var at = cellOf(s, m.to, m.pawn);
    var g = geo();
    victims(s, absOf(s, m.to)).forEach(function (v) {
      v.seat.pawns[v.pawn] = -1;
      S.counts.push({ n: PRISE, kind: 'prise' });
      X.toast(seatName(s) + ' prend un pion de ' + seatName(v.seat) + ' : ' + PRISE + ' pas de bonus !', s.color);
      X.sparks(g.x0 + at.x * g.s, g.y0 + at.y * g.s, v.seat.color, 26);
      if (X.Sound) X.Sound.play('tag');
      if (X.Sound) X.Sound.play('neigh');
      if (v.seat.p) X.emit('hurt@' + v.seat.p.src);
    });
    if (m.to === LAST) {
      var home = s.pawns.filter(function (r) { return r === LAST; }).length;
      if (s.p) s.p.pts = home;
      X.sparks(g.x0 + at.x * g.s, g.y0 + at.y * g.s, s.color, 30);
      if (X.Sound) X.Sound.play('chime');
      if (X.Sound) X.Sound.play('applause');
      if (home === s.pawns.length) {
        win(s);
        return;
      }
      S.counts.push({ n: ARRIVEE, kind: 'arrivée' });
      X.toast('Un pion de ' + seatName(s) + ' est arrivé (' + home + '/' + s.pawns.length + ') : ' + ARRIVEE + ' pas de bonus !', s.color);
    } else if (X.Sound) X.Sound.play('gallop');
    // Encore des pas à jouer ? Sinon un double fait rejouer, et c'est au suivant.
    if (anyUsable(s)) choosePhase();
    else if (S.double) rollPrompt();
    else nextTurn();
  }

  function win(seat) {
    S.phase = 'over';
    var n = seat.pawns.length;
    X.finish(seatName(seat) + ' gagne !', 'Ses ' + (WORDS[n] || n) + ' pions sont arrivés au centre',
      seat.bot ? { label: seatName(seat), color: seat.color } : seat.p);
  }

  // ---------- les robots ----------

  // Le robot d'origine (niveau normal) : prendre un pion, arriver, sortir, monter dans sa colonne, se
  // mettre à l'abri.
  function score(s, m) {
    var sc = m.to / 10;
    var abs = absOf(s, m.to);
    if (victims(s, abs).length) sc += 100;
    if (m.to === LAST) sc += 80;
    else if (m.to > 50) sc += 40;
    if (m.from < 0) sc += 30;
    if (abs >= 0 && SAFE.indexOf(abs) >= 0) sc += 15;
    return sc;
  }

  // La menace sur un pion posé à rel : chaque adversaire derrière lui peut l'atteindre au prochain tour
  // (3 s'il est à 6 cases ou moins, 1 entre 7 et 12). Rien sur une étoile, à la maison ou dans sa colonne.
  function threat(seat, rel) {
    var abs = absOf(seat, rel);
    if (abs < 0 || SAFE.indexOf(abs) >= 0) return 0;
    var t = 0;
    S.seats.forEach(function (o) {
      if (o === seat) return;
      o.pawns.forEach(function (r) {
        if (r < 0 || r > 50) return;
        var d = (abs - absOf(o, r) + 52) % 52;
        if (d < 1 || r + d > 50) return;
        t += d <= 6 ? 3 : d <= 12 ? 1 : 0;
      });
    });
    return t;
  }

  // Le robot fort, en plus : mettre à l'abri un pion menacé, ne pas en laisser un à portée, faire des
  // barrages (un pion dans un barrage ne peut pas être pris) et ne pas les ouvrir sans raison.
  function smart(s, m) {
    var opens = opensWall(s, m);
    var makes = makesWall(s, m);
    var sc = 6 * ((opens ? 0 : threat(s, m.from)) - (makes ? 0 : threat(s, m.to)));
    if (makes) sc += 8 + 6 * threat(s, m.to); // son autre pion est à l'abri aussi
    if (opens) sc -= 6 * threat(s, m.from); // le pion qui reste se retrouve seul
    return sc;
  }

  // Le robot choisit le nombre de pas et le pion. Facile : le plus souvent au hasard parmi les coups
  // permis ; normal : le robot d'origine ; fort : le robot d'origine qui fait aussi attention.
  function botPick() {
    var s = current();
    var lvl = S.rules.botLvl;
    var all = [];
    S.counts.forEach(function (cnt, ci) {
      movesOf(s, cnt).forEach(function (m) { all.push({ ci: ci, m: m }); });
    });
    if (!all.length) return null;
    if (lvl === 'facile' && Math.random() < 0.7) return all[Math.floor(Math.random() * all.length)];
    var best = null;
    var top = -Infinity;
    all.forEach(function (o) {
      var sc = score(s, o.m) + (lvl === 'fort' ? smart(s, o.m) : 0);
      if (sc > top) {
        top = sc;
        best = o;
      }
    });
    return best;
  }

  // ---------- les choix sur la manette ----------

  // Sur la manette : d'abord les nombres de pas (celui choisi est coché), puis les pions qui peuvent les faire.
  function optsFor(seat) {
    if (current() !== seat) return [];
    if (S.phase === 'roll') return ['🎲 Lancer les dés'];
    if (S.phase !== 'move') return [];
    var ch = countButtons() ? countChoices() : [];
    return ch.map(function (i) { return countLabel(S.counts[i]) + (i === S.pick ? ' ✓' : ''); }).concat(S.list.map(label));
  }

  function choose(seat, i) {
    if (!seat || current() !== seat || i < 100) return;
    if (S.phase === 'roll' && i === 100) roll();
    else if (S.phase === 'move') {
      var nc = countButtons();
      var k = i - 100;
      if (k < nc) {
        setPick(countChoices()[k]);
        S.autoT = 0;
        seat.sel = 100 + nc; // la manette branchée passe aux pions
      } else doMove(S.list[k - nc]);
    }
  }

  // Manette branchée au projecteur ou clavier : ◀ ▶ choisit, Tir ou Saut valide.
  function keys() {
    S.seats.forEach(function (s) {
      if (s.bot || !s.p) return;
      var m = s.p.mask || 0;
      var hit = m & ~(s.prev || 0);
      s.prev = m;
      var n = optsFor(s).length;
      if (!n) return;
      var k = Math.max(0, Math.min(n - 1, s.sel - 100));
      if (hit & (X.KEY.LEFT | X.KEY.RIGHT)) s.usedKeys = true;
      if (hit & X.KEY.LEFT) k = (k + n - 1) % n;
      if (hit & X.KEY.RIGHT) k = (k + 1) % n;
      s.sel = 100 + k;
    });
  }

  // ---------- dessin ----------

  // Le plateau à gauche, le dé et les joueurs à droite (ou le dé au centre sur un écran étroit).
  function geo() {
    var u = A.u;
    var B = Math.max(6 * u, Math.min(A.H - 1.2 * u, A.W * 0.68));
    var P = Math.min(Math.max(0, A.W - B - 0.6 * u), 6.5 * u);
    var side = P >= 3.2 * u;
    var total = B + (side ? P + 0.4 * u : 0);
    var x0 = (A.W - total) / 2;
    var y0 = Math.max(0.9 * u, (A.H - B) / 2);
    return { x0: x0, y0: y0, B: B, s: B / 15, side: side, px: x0 + B + 0.4 * u + P / 2, P: P };
  }

  function rounded(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  function quadColor(k) {
    var s = quadSeat(k);
    if (s) return s.color;
    var used = S.seats.map(function (x) { return x.color; });
    var free = paletteFor(used).filter(function (c) { return used.indexOf(c) < 0; });
    var empty = [0, 1, 2, 3].filter(function (q) { return !quadSeat(q); });
    return free.length ? free[empty.indexOf(k) % free.length] : IDLE;
  }

  // Le symbole d'un coin (couleurs pour daltoniens) : celui de sa place, sinon celui de sa couleur.
  function quadSym(k) {
    var s = quadSeat(k);
    return s ? seatSym(s) : symIndex(quadColor(k), k);
  }

  // Le contour d'un symbole centré en (x, y), d'à peu près r de rayon : 0 rond, 1 triangle, 2 carré,
  // 3 losange (dans l'ordre de SYMBOLS). Le rond blanc du numéro (r × 0,64) tient dans chacun.
  function shapePath(c, x, y, r, k) {
    c.beginPath();
    if (k === 1) {
      c.moveTo(x, y - r * 1.4);
      c.lineTo(x + r * 1.3, y + r * 0.9);
      c.lineTo(x - r * 1.3, y + r * 0.9);
      c.closePath();
    } else if (k === 2) {
      c.rect(x - r * 0.9, y - r * 0.9, r * 1.8, r * 1.8);
    } else if (k === 3) {
      c.moveTo(x, y - r * 1.25);
      c.lineTo(x + r * 1.25, y);
      c.lineTo(x, y + r * 1.25);
      c.lineTo(x - r * 1.25, y);
      c.closePath();
    } else c.arc(x, y, r, 0, Math.PI * 2);
  }

  function drawBoard(c, g, u) {
    var s = g.s;
    var i;
    var safe = safeMode();
    var nPawns = S.rules.pawns;
    c.save();
    c.translate(g.x0, g.y0);
    c.shadowColor = 'rgba(0,0,0,0.45)';
    c.shadowBlur = u * 0.8;
    rounded(c, -0.15 * s, -0.15 * s, 15.3 * s, 15.3 * s, 0.4 * s);
    c.fillStyle = '#ffffff';
    c.fill();
    c.shadowColor = 'transparent';
    c.lineWidth = Math.max(3, 0.12 * s);
    c.strokeStyle = INK;
    c.stroke();
    // Les quatre maisons.
    for (var k = 0; k < 4; k++) {
      var o = YARD[k];
      var col = quadColor(k);
      c.fillStyle = col;
      c.fillRect(o[0] * s, o[1] * s, 6 * s, 6 * s);
      rounded(c, (o[0] + 0.8) * s, (o[1] + 0.8) * s, 4.4 * s, 4.4 * s, 0.4 * s);
      c.fillStyle = '#ffffff';
      c.fill();
      c.lineWidth = Math.max(2, 0.06 * s);
      c.strokeStyle = INK;
      c.stroke();
      // Les places des pions (en couleurs pour daltoniens : de la forme du symbole, et le symbole au milieu).
      var sk = safe ? quadSym(k) : 0;
      for (i = 0; i < nPawns; i++) {
        var q = slotOf(nPawns, i);
        shapePath(c, (o[0] + (q % 2 ? 4.1 : 1.9)) * s, (o[1] + (q < 2 ? 1.9 : 4.1)) * s, 0.55 * s, sk);
        c.globalAlpha = 0.55;
        c.fillStyle = col;
        c.fill();
        c.globalAlpha = 1;
        c.stroke();
      }
      if (safe) {
        shapePath(c, (o[0] + 3) * s, (o[1] + 3) * s, 0.5 * s, sk);
        c.fillStyle = col;
        c.fill();
        c.stroke();
      }
      // Les colonnes d'arrivée.
      HOME[k].forEach(function (h) {
        c.fillStyle = col;
        c.fillRect(h[0] * s, h[1] * s, s, s);
      });
    }
    // Les cases du parcours.
    c.lineWidth = Math.max(1, 0.04 * s);
    c.strokeStyle = 'rgba(26,16,48,0.6)';
    TRACK.forEach(function (t, idx) {
      var q = START.indexOf(idx);
      c.fillStyle = q >= 0 ? quadColor(q) : '#ffffff';
      c.fillRect(t[0] * s, t[1] * s, s, s);
      c.strokeRect(t[0] * s, t[1] * s, s, s);
      if (q < 0 && SAFE.indexOf(idx) >= 0) X.text(c, '★', (t[0] + 0.5) * s, (t[1] + 0.52) * s, 0.7 * s, 'center', '#ff9f1c');
      if (q >= 0) X.text(c, '➜', (t[0] + 0.5) * s, (t[1] + 0.52) * s, 0.5 * s, 'center', INK);
    });
    for (k = 0; k < 4; k++) {
      HOME[k].forEach(function (h) { c.strokeRect(h[0] * s, h[1] * s, s, s); });
    }
    // Le centre : quatre triangles, un par couleur.
    var tri = [[[6, 6], [6, 9]], [[6, 6], [9, 6]], [[9, 6], [9, 9]], [[6, 9], [9, 9]]];
    for (k = 0; k < 4; k++) {
      c.beginPath();
      c.moveTo(tri[k][0][0] * s, tri[k][0][1] * s);
      c.lineTo(tri[k][1][0] * s, tri[k][1][1] * s);
      c.lineTo(7.5 * s, 7.5 * s);
      c.closePath();
      c.fillStyle = quadColor(k);
      c.fill();
      c.lineWidth = Math.max(2, 0.06 * s);
      c.strokeStyle = INK;
      c.stroke();
      // Couleurs pour daltoniens : le symbole du coin, en blanc, dans son triangle.
      if (safe) {
        shapePath(c, (tri[k][0][0] + tri[k][1][0] + 7.5) / 3 * s, (tri[k][0][1] + tri[k][1][1] + 7.5) / 3 * s, 0.28 * s, quadSym(k));
        c.fillStyle = '#ffffff';
        c.fill();
        c.stroke();
      }
    }
    c.restore();
  }

  // Les barrages (deux pions d'un même joueur sur une case) : la case encadrée de noir, teintée de sa couleur.
  function drawWalls(c, g) {
    if (!S.rules.walls) return;
    var s = g.s;
    var done = {};
    S.seats.forEach(function (seat) {
      seat.pawns.forEach(function (rel) {
        var abs = absOf(seat, rel);
        if (abs < 0 || done[abs] || countAt(seat, abs) < 2) return;
        done[abs] = true;
        var t = TRACK[abs];
        c.globalAlpha = 0.55;
        c.fillStyle = seat.color;
        c.fillRect(g.x0 + t[0] * s, g.y0 + t[1] * s, s, s);
        c.globalAlpha = 1;
        c.lineWidth = Math.max(3, 0.14 * s);
        c.strokeStyle = INK;
        c.strokeRect(g.x0 + (t[0] + 0.07) * s, g.y0 + (t[1] + 0.07) * s, 0.86 * s, 0.86 * s);
      });
    });
  }

  // sym : la forme du pion (voir shapePath) ; un rond d'habitude, le symbole en couleurs pour daltoniens.
  function drawPawn(c, x, y, r, color, n, ring, sym) {
    sym = sym || 0;
    if (ring) {
      c.beginPath();
      c.arc(x, y, r * ((sym ? 1.6 : 1.35) + 0.12 * Math.sin(A.t * 8)), 0, Math.PI * 2);
      c.lineWidth = Math.max(2, r * (ring > 1 ? 0.35 : 0.2));
      c.strokeStyle = '#ffffff';
      c.stroke();
    }
    shapePath(c, x, y + r * 0.18, r, sym);
    c.fillStyle = 'rgba(0,0,0,0.3)';
    c.fill();
    shapePath(c, x, y, r, sym);
    c.fillStyle = color;
    c.fill();
    c.lineWidth = Math.max(2, r * 0.16);
    c.strokeStyle = INK;
    c.stroke();
    // Le numéro, bien lisible : un chiffre foncé sur un rond blanc, sans contour qui l'épaissit.
    c.beginPath();
    c.arc(x, y, r * 0.64, 0, Math.PI * 2);
    c.fillStyle = '#ffffff';
    c.fill();
    c.font = '900 ' + Math.round(r * 1.02) + 'px Unbounded, "Arial Black", Impact, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = INK;
    c.fillText(String(n), x, y + r * 0.05);
  }

  function drawPawns(c, g) {
    var s = g.s;
    var cur = current();
    var choosing = S.phase === 'move' && cur;
    var safe = safeMode();
    var spots = {};
    var list = [];
    drawWalls(c, g);
    S.seats.forEach(function (seat) {
      seat.pawns.forEach(function (rel, i) {
        var mv = S.mover && S.mover.seat === seat && S.mover.m.pawn === i ? S.mover : null;
        var pos;
        var lift = 0;
        if (mv) {
          var step = Math.min(mv.steps, Math.floor(mv.t / HOP));
          var frac = Math.min(1, (mv.t - step * HOP) / HOP);
          var a = cellOf(seat, mv.m.from < 0 ? -1 : mv.m.from + step, i);
          var b = step < mv.steps ? cellOf(seat, mv.m.from < 0 ? 0 : mv.m.from + step + 1, i) : a;
          pos = { x: a.x + (b.x - a.x) * frac, y: a.y + (b.y - a.y) * frac };
          lift = step < mv.steps ? Math.sin(frac * Math.PI) * 0.45 : 0;
        } else pos = cellOf(seat, rel, i);
        var key = Math.round(pos.x * 4) + ',' + Math.round(pos.y * 4);
        var ring = 0;
        if (choosing && seat === cur) {
          var nc = countButtons();
          S.list.forEach(function (m, k) {
            if (m.pawn === i || (m.from < 0 && rel < 0)) ring = Math.max(ring, seat.sel === 100 + nc + k && (seat.usedKeys || S.list.length === 1) ? 2 : 1);
          });
        }
        list.push({ seat: seat, i: i, x: pos.x, y: pos.y - lift, key: key, ring: ring, top: !!mv });
        spots[key] = (spots[key] || 0) + 1;
      });
    });
    // Plusieurs pions sur la même case : on les décale un peu.
    var seen = {};
    list.sort(function (a, b) { return (a.top ? 1 : 0) - (b.top ? 1 : 0); });
    list.forEach(function (it) {
      var n = spots[it.key];
      var k = seen[it.key] || 0;
      seen[it.key] = k + 1;
      var dx = n > 1 ? (k - (n - 1) / 2) * 0.22 : 0;
      drawPawn(c, g.x0 + (it.x + dx) * s, g.y0 + it.y * s, s * (n > 1 ? 0.32 : 0.4), it.seat.color, it.i + 1, it.ring,
        safe ? seatSym(it.seat) : 0);
    });
  }

  var PIPS = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
    5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] };

  function drawDie(c, x, y, size, value, color, rot) {
    c.save();
    c.translate(x, y);
    c.rotate(rot || 0);
    c.shadowColor = 'rgba(0,0,0,0.45)';
    c.shadowBlur = size * 0.2;
    c.shadowOffsetY = size * 0.06;
    rounded(c, -size / 2, -size / 2, size, size, size * 0.18);
    c.fillStyle = '#ffffff';
    c.fill();
    c.shadowColor = 'transparent';
    c.lineWidth = Math.max(3, size * 0.07);
    c.strokeStyle = color;
    c.stroke();
    c.fillStyle = INK;
    (PIPS[value] || PIPS[1]).forEach(function (p) {
      c.beginPath();
      c.arc(p[0] * size * 0.26, p[1] * size * 0.26, size * 0.085, 0, Math.PI * 2);
      c.fill();
    });
    c.restore();
  }

  // En attente parce qu'on est seul sans robot (règle « Robots : aucun ») : il faut un deuxième joueur.
  function waitText() {
    return S.seats.length === 1 && !S.seats[0].bot ? 'Il faut un deuxième joueur (ou un robot, dans les règles)' : '';
  }

  function statusText() {
    var cur = current();
    if (!cur) return '';
    var who = seatName(cur);
    if (S.phase === 'roll') return who + ' lance les dés';
    if (S.phase === 'rolling') return 'Les dés roulent…';
    if (S.phase === 'move') {
      var live = S.counts.filter(function (c) { return usable(cur, c); });
      if (live.length === 1) {
        var one = live[0];
        return who + ' : ' + one.n + ' pas' + (one.kind !== 'dé' ? ' de bonus' : '') + ', quel pion ?';
      }
      return who + ' : ' + live.map(function (c) { return c.n; }).join(' et ') + ' pas à jouer';
    }
    if (S.phase === 'moving') return who + ' avance';
    if (S.phase === 'none') return S.noSix ? 'Pas de ' + S.rules.exit + ' : encore un essai' : S.retry ? 'Double : on rejoue' : 'Pas de coup possible';
    return '';
  }

  // Les deux dés côte à côte. Pas encore lancés : pâles. Un dé déjà joué pâlit aussi ; celui qu'on a
  // choisi (quand il y a le choix) clignote d'un cadre blanc.
  function drawDice(c, cx, cy, dsz, col) {
    var rolling = S.phase === 'rolling';
    var choosing = S.phase === 'move' && countButtons() > 0;
    var picked = S.counts[S.pick];
    for (var k = 0; k < 2; k++) {
      var x = cx + (k ? 1 : -1) * dsz * 0.62;
      var face = rolling ? 1 + Math.floor((A.t * (k ? 17 : 13) + k * 3) % 6) : S.shown[k];
      var wob = rolling ? Math.sin(A.t * 30 + k * 2) * 0.3 : 0;
      var used = (S.phase === 'move' || S.phase === 'moving') &&
        !S.counts.some(function (cnt) { return cnt.kind === 'dé' && cnt.d === k; });
      if (choosing && picked && picked.kind === 'dé' && picked.d === k) {
        c.save();
        rounded(c, x - dsz * 0.62, cy - dsz * 0.62, dsz * 1.24, dsz * 1.24, dsz * 0.26);
        c.lineWidth = Math.max(3, dsz * 0.09);
        c.strokeStyle = '#ffffff';
        c.globalAlpha = 0.6 + 0.4 * Math.sin(A.t * 8);
        c.stroke();
        c.restore();
      }
      c.globalAlpha = S.phase === 'roll' ? 0.4 : used ? 0.3 : 1;
      drawDie(c, x, cy, dsz, face, col, wob);
      c.globalAlpha = 1;
    }
  }

  // Les bonus qui attendent d'être joués : « ⭐ +20 » pour un pion pris, « 🏁 +10 » pour un pion
  // arrivé. Celui qu'on a choisi a un bord blanc. Renvoie la hauteur prise (0 s'il n'y en a pas).
  function drawBonus(c, cx, y, h) {
    var list = [];
    S.counts.forEach(function (cnt, i) { if (cnt.kind !== 'dé') list.push(i); });
    if (!list.length) return 0;
    var w = h * 2.7;
    var gap = h * 0.3;
    var x = cx - (list.length * w + (list.length - 1) * gap) / 2;
    list.forEach(function (i) {
      var cnt = S.counts[i];
      var on = S.phase === 'move' && i === S.pick && countButtons() > 0;
      rounded(c, x, y - h / 2, w, h, h / 2);
      c.fillStyle = cnt.kind === 'prise' ? '#ffcc12' : '#1fd35c';
      c.fill();
      c.lineWidth = Math.max(2, h * (on ? 0.16 : 0.08));
      c.strokeStyle = on ? '#ffffff' : INK;
      c.stroke();
      X.text(c, (cnt.kind === 'prise' ? '⭐ +' : '🏁 +') + cnt.n, x + w / 2, y, h * 0.5, 'center', '#ffffff', true);
      x += w + gap;
    });
    return h;
  }

  function drawSide(c, g, u) {
    var cur = current();
    var col = cur ? cur.color : '#ffffff';
    if (g.side) {
      var dsz = Math.min(g.P * 0.34, 1.9 * u);
      var y = g.y0 + g.B * 0.3;
      if (cur) X.text(c, seatName(cur), g.px, y - dsz * 1.05, Math.min(0.5 * u, g.P / 6), 'center', cur.color, true);
      drawDice(c, g.px, y, dsz, col);
      var bsz = Math.min(dsz * 0.5, g.P / 6);
      var by = y + dsz * 0.6 + bsz * 0.85;
      var bh = drawBonus(c, g.px, by, bsz);
      var ty = bh ? by + bh * 0.5 + 0.45 * u : y + dsz * 0.85;
      X.text(c, statusText(), g.px, ty, Math.min(0.32 * u, g.P / 11), 'center', '#fff4c2');
      // Les joueurs et leurs pions arrivés.
      var ly = ty + 1.1 * u;
      S.seats.forEach(function (s) {
        var home = s.pawns.filter(function (r) { return r === LAST; }).length;
        var on = s === cur;
        var dots = '';
        for (var d = 0; d < s.pawns.length; d++) dots += d < home ? '●' : '○';
        c.globalAlpha = on ? 1 : 0.75;
        X.text(c, (on ? '▶ ' : '') + seatName(s), g.px - g.P * 0.42, ly, Math.min(0.32 * u, g.P / 12), 'left', s.color, on);
        X.text(c, dots, g.px + g.P * 0.42, ly, Math.min(0.32 * u, g.P / 12), 'right', s.color);
        ly += 0.6 * u;
      });
      c.globalAlpha = 1;
    } else {
      // Écran étroit : les dés au centre du plateau, les bonus et la phrase au-dessus.
      drawDice(c, g.x0 + 7.5 * g.s, g.y0 + 7.5 * g.s, 1.25 * g.s, col);
      var sy = Math.max(0.5 * u, g.y0 - 0.35 * u);
      X.text(c, statusText(), A.W / 2, sy, 0.32 * u, 'center', '#fff4c2');
      drawBonus(c, A.W / 2, sy + 0.7 * u, 0.6 * u);
    }
  }

  ARCADE.add('chevaux', {
    duration: 0,
    start: function () {
      newGame();
    },
    join: function (A, p) {
      if (S.phase === 'wait') {
        newGame();
        return;
      }
      if (S.phase === 'over' || seatOf(p)) return;
      // Un joueur qui arrive prend la place d'un robot (de préférence celui de sa couleur), ou un coin
      // libre. Avec un nombre de robots choisi dans les règles, les robots gardent leur place tant qu'il
      // reste un coin libre.
      var bots = S.seats.filter(function (s) { return s.bot; });
      var bot = bots.filter(function (s) { return s.color === vivid(p.color); })[0] || bots[0];
      if (bot && !(S.rules.bots !== 'auto' && S.seats.length < 4)) {
        var was = bot.name === 'Robot' ? 'du robot' : 'de ' + bot.name;
        bot.bot = false;
        bot.p = p;
        bot.color = vivid(p.color);
        fixColors();
        X.toast(playerName(p) + ' prend la place ' + was, p.color);
        return;
      }
      if (S.seats.length >= 4) return;
      var cur = current();
      var used = S.seats.map(function (s) { return s.k; });
      var k = [0, 1, 2, 3].filter(function (q) { return used.indexOf(q) < 0; })[0];
      S.seats.push({ p: p, bot: false, color: vivid(p.color), k: k, pawns: homePawns(), sel: 100 });
      S.seats.sort(function (a, b) { return a.k - b.k; });
      S.turn = Math.max(0, S.seats.indexOf(cur));
      fixColors();
      X.toast(playerName(p) + ' rejoint la partie', p.color);
    },
    leave: function (A, p) {
      var seat = seatOf(p);
      if (!seat) return;
      // Sa place passe à un robot, pour que la partie continue.
      seat.bot = true;
      seat.p = null;
      seat.name = nextBotName(seat);
      if (!S.seats.some(function (s) { return !s.bot; })) S.phase = 'wait';
    },
    choice: function (A, p, i) {
      choose(seatOf(p), i);
    },
    press: function (A, p, bit) {
      var seat = seatOf(p);
      if (seat) choose(seat, seat.sel);
    },
    update: function (A, dt) {
      if (S.phase === 'wait' || S.phase === 'over' || !dt) return;
      keys();
      var s = current();
      if (!s) return;
      if (S.phase === 'rolling') {
        S.rollT -= dt;
        if (S.rollT <= 0) rolled();
        return;
      }
      if (S.phase === 'moving') {
        S.mover.t += dt;
        if (S.mover.t >= S.mover.steps * HOP + 0.12) landed();
        return;
      }
      if (S.phase === 'none') {
        S.autoT -= dt;
        if (S.autoT <= 0) {
          if (S.retry) rollPrompt();
          else nextTurn();
        }
        return;
      }
      if (s.bot) {
        S.botT -= dt;
        if (S.botT <= 0) {
          if (S.phase === 'roll') roll();
          else if (S.phase === 'move') {
            var b = botPick();
            if (b) {
              setPick(b.ci);
              doMove(b.m);
            }
          }
        }
        return;
      }
      if (S.phase === 'move' && S.autoT > 0) {
        S.autoT -= dt;
        if (S.autoT <= 0) doMove(S.list[0]);
        return;
      }
      // Trop long : la manette joue toute seule.
      S.turnT -= dt;
      if (S.turnT <= 0) {
        if (S.phase === 'roll') roll();
        else if (S.phase === 'move') doMove(S.list[0]);
      }
    },
    draw: function (c, A, u) {
      var bg = c.createRadialGradient(A.W / 2, A.H / 2, 0, A.W / 2, A.H / 2, Math.max(A.W, A.H) * 0.7);
      bg.addColorStop(0, '#2a2470');
      bg.addColorStop(1, '#0b0820');
      c.fillStyle = bg;
      c.fillRect(0, 0, A.W, A.H);
      var g = geo();
      drawBoard(c, g, u);
      if (S.phase === 'wait') {
        X.text(c, waitText() || 'Ouvre la manette sur ton téléphone pour jouer', A.W / 2, A.H / 2, 0.45 * u, 'center', '#ffffff', true);
        return;
      }
      drawPawns(c, g);
      drawSide(c, g, u);
    },
    hudLine: function () {
      return '';
    },
    padMsg: function () {
      return statusText();
    },
    padFor: function (A, p) {
      var seat = seatOf(p);
      if (!seat) return { pad: 'cards', a: 'Choisir', b: 'Lancer', hand: [], opts: [], say: 'Attends la prochaine partie' };
      var mine = current() === seat;
      var text = '';
      if (S.phase === 'wait') text = waitText();
      else if (S.phase !== 'over' && current()) {
        if (mine && S.phase === 'roll') text = 'À toi : lance le dé !';
        else if (mine && S.phase === 'move') {
          var cnt = S.counts[S.pick];
          text = countButtons()
            ? 'À toi : choisis le nombre de pas, puis le pion'
            : 'À toi : ' + cnt.n + ' pas' + (cnt.kind !== 'dé' ? ' de bonus' : '') + ', choisis un pion';
        }
        else text = statusText();
        // Couleurs pour daltoniens : son propre symbole devant « À toi ».
        if (mine && text && safeMode() && text.indexOf('À toi') === 0) text = symOf(seat) + ' ' + text;
      }
      return {
        pad: 'cards', a: 'Choisir', b: 'Lancer', hand: [], say: text, opts: optsFor(seat),
        sel: seat.usedKeys ? seat.sel : -1
      };
    },
    state: S
  });
})(this);
