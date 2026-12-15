// Petit jeu « Dernière carte » : un jeu de cartes de couleurs, joué sur toute l'image du projecteur
// (une table en bois) sans suivre les repères. Chaque joueur voit sa main sur son téléphone, cachée aux autres.
// On pose une carte de la même couleur ou du même signe que celle du dessus ; ⊘ fait passer le
// suivant, ⇄ change le sens, +2 et +4 font piocher, ★ choisit la couleur. Quand il ne reste qu'une
// carte, il faut toucher « Dernière carte ! » à temps, sinon on en pioche deux. Le premier sans carte
// gagne. Seul, on joue contre deux robots.
//
// Règles de la maison (écran « Règles » de la télécommande, MODES.RULES.cartes, lues dans A.rules).
// Sans y toucher, c'est le jeu d'origine :
// - Cumuler (stack) : on répond à un +2 par un +2 ou un +4, à un +4 par un +4 ; le premier qui ne
//   cumule pas pioche le tout et passe son tour.
// - Piocher jusqu'à pouvoir jouer (drawUntil) : « Piocher » tire des cartes jusqu'à une qui va.
// - 7-0 (sevenZero) : un 7 échange sa main avec le joueur choisi ; un 0 fait passer chaque main au
//   voisin, dans le sens du jeu.
// - Contester un +4 (challenge) : celui qui doit piocher peut contester. Si le joueur du +4 avait une
//   carte de la couleur d'avant, c'est lui qui pioche 4 et le contestataire joue ; sinon le
//   contestataire pioche 6 et passe son tour.
// - Cartes au départ (hand) : 5, 7 ou 10.
// - Fin de la partie (goal) : une seule manche, ou en points (100, 200) : le gagnant d'une manche
//   marque les cartes restées aux autres (un chiffre vaut sa valeur, ⊘ ⇄ +2 valent 20, ★ et +4
//   valent 50) ; les manches s'enchaînent jusqu'à ce que quelqu'un atteigne l'objectif.
// - Robots (bots) : « auto », deux robots seulement quand on est seul ; sinon le nombre choisi, dans
//   les places libres (quatre en tout). Qui arrive à une table pleine prend la place d'un robot.
// - Niveau des robots (botLvl) : facile (joue un peu au hasard, oublie souvent « Dernière carte ! »),
//   normal (le robot d'origine), fort (garde ses cartes spéciales pour le meneur, prend la couleur
//   qu'il a le plus, n'oublie jamais).
// Accessibilité : « Temps pour réagir » allonge le temps de jeu et celui pour dire « Dernière carte ! » ;
// en mode daltonien, chaque couleur a aussi son signe : rouge ♥, jaune ♦, vert ♣, bleu ♠.
// Écrit en ES5.
(function (root) {
  'use strict';

  var ARCADE = root.ARCADE;
  if (!ARCADE) return;
  var X = ARCADE.kit;
  var A = X.A;

  var COLORS = ['r', 'y', 'g', 'b'];
  var HEX = { r: '#ff5a5f', y: '#ffd23f', g: '#3ccf6b', b: '#4da3ff' };
  var NAME = { r: 'Rouge', y: 'Jaune', g: 'Vert', b: 'Bleu' };
  // Mode daltonien : le signe de chaque couleur, partout où elle se voit (cartes, couleur demandée, boutons).
  var SHAPE = { r: '♥', y: '♦', g: '♣', b: '♠' };
  var SYMBOL = { S: '⊘', R: '⇄', D: '+2', J: '★', Q: '+4' };
  var BOT_COLORS = ['#f4f4f8', '#c9a2ff', '#7af0d0'];
  var HAND = 7;
  var TURN = 30; // secondes pour jouer, ensuite la manette joue toute seule
  var CALL = 2.5; // secondes pour dire « Dernière carte ! »
  var BREAK = 8; // secondes de pause entre deux manches (partie en points)
  // La chance qu'un robot dise « Dernière carte ! » à temps, selon son niveau.
  var CALL_CHANCE = { facile: 0.55, normal: 0.85, fort: 1 };

  // debt : les cartes à piocher qui attendent le joueur (cumul de +2 / +4, ou +4 contestable) ;
  // debtTop : la dernière carte du cumul ('D' ou 'Q') ; chal : le +4 qu'on peut contester ;
  // scores : les points de chacun (partie en points) ; last : le gagnant de la dernière manche.
  var S = {
    seats: [], pile: [], discard: [], color: 'r', dir: 1, turn: 0, phase: 'wait', anims: [],
    debt: 0, debtTop: '', chal: null, scores: {}, roundNo: 0, last: null
  };

  // ---------- règles et réglages ----------

  function rules() {
    return A.rules || {};
  }

  function handSize() {
    var n = Math.round(Number(rules().hand));
    return n > 0 ? Math.min(15, n) : HAND;
  }

  // 0 : une seule manche ; sinon les points à atteindre.
  function goal() {
    var g = Number(rules().goal);
    return g > 0 ? g : 0;
  }

  function level() {
    var l = rules().botLvl;
    return l === 'facile' || l === 'fort' ? l : 'normal';
  }

  // Combien de robots à la table : « auto », deux quand on est seul ; sinon le nombre choisi, dans les
  // places libres (quatre en tout).
  function botCount(humans) {
    var b = rules().bots;
    if (b === undefined || b === null || b === 'auto') return humans === 1 ? 2 : 0;
    var n = Math.round(Number(b));
    return n > 0 ? Math.min(n, 3, Math.max(0, 4 - humans)) : 0;
  }

  // « Temps pour réagir » (accessibilité) : les temps laissés aux joueurs, allongés.
  function react(t) {
    return X.react ? X.react(t) : t;
  }

  function safe() {
    var R = root.REGLAGES;
    return !!(R && R.safeColors && R.safeColors());
  }

  // Le nom d'une couleur, avec son signe en mode daltonien.
  function colorName(c) {
    return (NAME[c] || '') + (SHAPE[c] && safe() ? ' ' + SHAPE[c] : '');
  }

  function countText(n) {
    return n + (n > 1 ? ' cartes' : ' carte');
  }

  function shuffle(list) {
    for (var i = list.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = list[i];
      list[i] = list[j];
      list[j] = t;
    }
    return list;
  }

  // 108 cartes : par couleur un 0, deux de chaque chiffre de 1 à 9, deux ⊘, deux ⇄, deux +2 ;
  // et huit jokers (quatre ★, quatre +4).
  function makeDeck() {
    var deck = [];
    COLORS.forEach(function (c) {
      deck.push(c + '0');
      '123456789SRD'.split('').forEach(function (v) {
        deck.push(c + v);
        deck.push(c + v);
      });
    });
    for (var i = 0; i < 4; i++) {
      deck.push('wJ');
      deck.push('wQ');
    }
    return shuffle(deck);
  }

  function top() {
    return S.discard[S.discard.length - 1] || 'r0';
  }

  // Pioche vide : on remélange la défausse (sauf la carte du dessus).
  function draw1() {
    if (!S.pile.length && S.discard.length > 1) {
      var keep = S.discard.pop();
      S.pile = shuffle(S.discard);
      S.discard = [keep];
      if (X.Sound) X.Sound.play('card_shuffle');
    }
    return S.pile.pop() || null;
  }

  function sortHand(hand) {
    var order = 'rygbw';
    var vals = '0123456789SRDJQ';
    hand.sort(function (a, b) {
      return order.indexOf(a[0]) - order.indexOf(b[0]) || vals.indexOf(a[1]) - vals.indexOf(b[1]);
    });
  }

  // Une carte qui va : même couleur, même signe, ou un joker. Quand un +2 ou un +4 attend le joueur
  // (règles « Cumuler » ou « Contester »), seule une carte qui cumule va : +2 ou +4 sur un +2, +4 sur un +4.
  function canPlay(code) {
    if (S.debt > 0) return !!rules().stack && (code[1] === 'Q' || (code[1] === 'D' && S.debtTop === 'D'));
    return code[0] === 'w' || code[0] === S.color || code[1] === top()[1];
  }

  // Le pseudo du joueur s'il en a un, sinon « Joueur 2 » comme avant.
  function seatName(s) {
    if (s.bot) return s.name;
    var l = X.label ? X.label(s.p) : '';
    return l && l !== 'J' + s.p.n ? l : 'Joueur ' + s.p.n;
  }

  // La couleur d'une place : celle du joueur (elle change en mode daltonien), ou celle du robot.
  function seatColor(s) {
    return s.bot || !s.p ? s.color : s.p.color || s.color;
  }

  function humanSeat(p) {
    return { p: p, bot: false, hand: [], color: p.color, called: false, sel: 0 };
  }

  function winner(s) {
    return s.bot ? { label: seatName(s), color: s.color } : s.p;
  }

  // ---------- les points (partie en plusieurs manches) ----------

  function cardPoints(c) {
    var v = c[1];
    if (/[0-9]/.test(v)) return Number(v);
    return v === 'J' || v === 'Q' ? 50 : 20;
  }

  function handPoints(hand) {
    return hand.reduce(function (n, c) { return n + cardPoints(c); }, 0);
  }

  function keyOf(s) {
    return s.bot ? 'b:' + s.name : 'p:' + s.p.src;
  }

  function total(s) {
    return S.scores[keyOf(s)] || 0;
  }

  // En points, les badges du haut de l'écran (et le classement de fin) montrent le total de chacun.
  function syncPts() {
    if (!goal()) return;
    S.seats.forEach(function (s) {
      if (!s.bot && s.p) s.p.pts = total(s);
    });
  }

  function seatOf(p) {
    for (var i = 0; i < S.seats.length; i++) if (S.seats[i].p === p) return S.seats[i];
    return null;
  }

  function current() {
    return S.seats[S.turn] || null;
  }

  function nextIndex(steps) {
    var n = S.seats.length;
    return (((S.turn + S.dir * steps) % n) + n) % n;
  }

  // ---------- la table : où est assis chacun ----------

  function table() {
    return { cx: A.W / 2, cy: A.H * 0.52, rx: A.W * 0.38, ry: A.H * 0.33, cw: Math.min(2.1 * A.u, A.H * 0.15) };
  }

  // Le premier joueur en bas, les autres autour de la table dans le sens des aiguilles d'une montre.
  function seatPos(i) {
    var T = table();
    var a = Math.PI / 2 + (i * Math.PI * 2) / Math.max(1, S.seats.length);
    return { x: T.cx + Math.cos(a) * T.rx, y: T.cy + Math.sin(a) * T.ry };
  }

  function pilePos() {
    var T = table();
    return { x: T.cx - T.cw * 0.9, y: T.cy };
  }

  function discardPos() {
    var T = table();
    return { x: T.cx + T.cw * 0.9, y: T.cy };
  }

  // delay : la carte part un peu après (plusieurs cartes piochées à la suite).
  function fly(from, to, code, back, delay) {
    S.anims.push({ x0: from.x, y0: from.y, x1: to.x, y1: to.y, t: -(delay || 0), dur: 0.35, code: code, back: back });
  }

  // ---------- la partie ----------

  function newRound() {
    if (X.Sound) X.Sound.play('card_shuffle');
    var humans = A.players.slice().sort(function (a, b) { return a.n - b.n; });
    S.seats = humans.slice(0, 4).map(humanSeat);
    // Les robots prennent les places libres (par défaut : deux robots quand on est seul).
    var bots = botCount(S.seats.length);
    for (var k = 1; k <= bots; k++) S.seats.push({ p: null, bot: true, name: 'Robot ' + k, hand: [], color: BOT_COLORS[k - 1], called: false, sel: 0 });
    S.anims = [];
    S.callT = 0;
    S.caller = null;
    S.debt = 0;
    S.debtTop = '';
    S.chal = null;
    S.chalInfo = null;
    S.pendingWild = null;
    if (S.seats.length < 2) {
      S.phase = 'wait';
      return;
    }
    S.pile = makeDeck();
    S.discard = [];
    var n = handSize();
    S.seats.forEach(function (s) {
      for (var i = 0; i < n; i++) s.hand.push(S.pile.pop());
      sortHand(s.hand);
    });
    // La première carte retournée est un chiffre.
    var first = S.pile.pop();
    while (!/[0-9]/.test(first[1])) {
      S.pile.unshift(first);
      first = S.pile.pop();
    }
    S.discard.push(first);
    S.color = first[0];
    S.dir = 1;
    S.turn = Math.floor(Math.random() * S.seats.length);
    S.phase = 'turn';
    S.roundNo++;
    syncPts();
    turnStart();
  }

  function turnStart() {
    var s = current();
    S.drew = false;
    S.passT = 0;
    S.turnT = react(TURN);
    S.botT = 0.9 + Math.random() * 0.7;
    // Un +2 / +4 attend, et rien pour cumuler ni contester : on pioche tout de suite, comme sans la règle.
    if (s && S.debt > 0 && !S.chal && !s.hand.some(canPlay)) {
      takeDebt(s);
      return;
    }
    if (s && !s.bot) {
      s.sel = 0;
      X.emit('turn@' + s.p.src);
    }
  }

  function advance(skip) {
    if (S.phase === 'over' || S.phase === 'round') return;
    S.turn = nextIndex(1 + skip);
    S.phase = 'turn';
    turnStart();
  }

  // Donne n cartes de la pioche. until : s'arrêter à la première qui va (« Piocher jusqu'à pouvoir
  // jouer ») ; les cartes partent alors l'une après l'autre. Rend le nombre de cartes données.
  function give(seat, n, until) {
    var from = pilePos();
    var to = seatPos(S.seats.indexOf(seat));
    var got = 0;
    for (var i = 0; i < n; i++) {
      var c = draw1();
      if (!c) break;
      seat.hand.push(c);
      fly(from, to, c, true, until ? i * 0.12 : 0);
      got++;
      if (until && canPlay(c)) break;
    }
    sortHand(seat.hand);
    if (seat.hand.length > 1) seat.called = false;
    if (X.Sound) X.Sound.play('card_flip');
    return got;
  }

  function say(seat, text) {
    X.toast(seatName(seat) + ' : ' + text, seatColor(seat));
  }

  function playCard(seat, idx) {
    var R = rules();
    var before = S.color;
    var code = seat.hand.splice(idx, 1)[0];
    fly(seatPos(S.seats.indexOf(seat)), discardPos(), code, false);
    S.discard.push(code);
    if (X.Sound) X.Sound.play('card_place');
    if (X.Sound && code[0] === 'w') X.Sound.play('twinkle');
    if (code[0] !== 'w') S.color = code[0];
    var v = code[1];
    if (!seat.hand.length) {
      win(seat, code);
      return;
    }
    // Règle du 7-0 : la main va changer, pas d'annonce à faire pour celle-ci.
    var swap = !!R.sevenZero && (v === '7' || v === '0');
    // Plus qu'une carte : il faut l'annoncer (les robots oublient parfois, selon leur niveau).
    if (seat.hand.length === 1 && !seat.called && !swap) {
      if (seat.bot && Math.random() < CALL_CHANCE[level()]) {
        seat.called = true;
        say(seat, 'Dernière carte !');
      } else if (!seat.bot) {
        S.caller = seat;
        S.callT = react(CALL);
      } else {
        S.caller = seat;
        S.callT = 0.01; // le robot a oublié
      }
    }
    if (v === 'J' || v === 'Q') {
      S.pendingWild = code;
      // Pour « Contester un +4 » : avait-il une carte de la couleur demandée ? (pas quand il cumule :
      // le +4 était alors sa seule réponse)
      S.chalInfo = v === 'Q' && !S.debt ? { by: seat, color: before, guilty: seat.hand.some(function (c) { return c[0] === before; }) } : null;
      if (seat.bot) setColor(seat, botColor(seat));
      else {
        S.phase = 'color';
        S.turnT = react(TURN);
      }
      return;
    }
    if (v === 'S') {
      X.toast(seatName(S.seats[nextIndex(1)]) + ' passe son tour', '#fff4c2');
      advance(1);
    } else if (v === 'R') {
      S.dir = -S.dir;
      X.toast('Changement de sens !', '#fff4c2');
      // À deux, changer de sens revient à rejouer.
      advance(S.seats.length === 2 ? 1 : 0);
    } else if (v === 'D' && R.stack) {
      // Cumuler : le suivant peut répondre par un +2 ou un +4, sinon il pioche le tout.
      S.debt += 2;
      S.debtTop = 'D';
      S.chal = null;
      if (S.debt > 2) X.toast('Cumul : +' + S.debt + ' !', '#ff8a3d');
      advance(0);
    } else if (v === 'D') {
      var victim = S.seats[nextIndex(1)];
      give(victim, 2);
      X.toast(seatName(victim) + ' pioche 2 cartes', seatColor(victim));
      advance(1);
    } else if (swap && v === '7') {
      startSwap(seat);
    } else if (swap) {
      rotateHands();
      advance(0);
    } else {
      advance(0);
    }
  }

  function setColor(seat, color) {
    var R = rules();
    S.color = color;
    X.toast('Couleur : ' + colorName(color), HEX[color]);
    var wild = S.pendingWild;
    S.pendingWild = null;
    S.phase = 'turn';
    if (wild === 'wQ' && (R.stack || R.challenge)) {
      // Le +4 attend le suivant : il pourra cumuler (« Cumuler ») ou contester (« Contester un +4 »).
      S.debt += 4;
      S.debtTop = 'Q';
      S.chal = R.challenge ? S.chalInfo : null;
      S.chalInfo = null;
      if (S.debt > 4) X.toast('Cumul : +' + S.debt + ' !', '#ff8a3d');
      advance(0);
    } else if (wild === 'wQ') {
      var victim = S.seats[nextIndex(1)];
      give(victim, 4);
      X.toast(seatName(victim) + ' pioche 4 cartes', seatColor(victim));
      advance(1);
    } else advance(0);
  }

  // Celui qui doit piocher le +2 / +4 (ou tout le cumul) pioche et passe son tour.
  function takeDebt(seat) {
    var n = S.debt;
    S.debt = 0;
    S.debtTop = '';
    S.chal = null;
    give(seat, n);
    X.toast(seatName(seat) + ' pioche ' + n + ' cartes', seatColor(seat));
    advance(0);
  }

  // Contester le +4 : si son joueur avait une carte de la couleur d'avant, c'est lui qui pioche et le
  // contestataire joue son tour ; sinon le contestataire pioche deux cartes de plus et passe son tour.
  function contest(seat) {
    var c = S.chal;
    var n = S.debt;
    if (!c || !n) return;
    S.chal = null;
    S.debt = 0;
    S.debtTop = '';
    var there = S.seats.indexOf(c.by) >= 0;
    X.toast(seatName(seat) + ' conteste le +4 !', seatColor(seat));
    if (c.guilty) {
      if (there) {
        give(c.by, n);
        X.toast(seatName(c.by) + ' avait du ' + colorName(c.color) + ' : il pioche ' + n, seatColor(c.by));
      }
      if (X.Sound) X.Sound.play('chime');
      S.phase = 'turn';
      turnStart();
    } else {
      give(seat, n + 2);
      X.toast((there ? seatName(c.by) : 'Il') + ' n\'avait pas de ' + colorName(c.color) + ' : ' + seatName(seat) + ' pioche ' + (n + 2), seatColor(seat));
      advance(0);
    }
  }

  // Règle du 7-0 : le 7 échange sa main avec un joueur au choix (tout seul s'il n'y en a qu'un).
  function startSwap(seat) {
    var others = S.seats.filter(function (o) { return o !== seat; });
    if (seat.bot || others.length === 1) {
      swapWith(seat, seat.bot ? botTarget(seat) : others[0]);
      return;
    }
    S.phase = 'swap';
    S.turnT = react(TURN);
  }

  function swapWith(seat, other) {
    S.phase = 'turn';
    if (other && other !== seat && S.seats.indexOf(other) >= 0) {
      var h = seat.hand;
      seat.hand = other.hand;
      other.hand = h;
      var a = seatPos(S.seats.indexOf(seat));
      var b = seatPos(S.seats.indexOf(other));
      fly(a, b, '', true);
      fly(b, a, '', true);
      handsMoved();
      X.toast(seatName(seat) + ' échange sa main avec ' + seatName(other), seatColor(seat));
      if (X.Sound) X.Sound.play('card_shuffle');
    }
    advance(0);
  }

  // Règle du 7-0 : le 0 fait passer chaque main au voisin, dans le sens du jeu.
  function rotateHands() {
    var n = S.seats.length;
    var hands = S.seats.map(function (s) { return s.hand; });
    S.seats.forEach(function (s, i) {
      var to = (((i + S.dir) % n) + n) % n;
      S.seats[to].hand = hands[i];
      fly(seatPos(i), seatPos(to), '', true);
    });
    handsMoved();
    X.toast('Toutes les mains tournent !', '#fff4c2');
    if (X.Sound) X.Sound.play('card_shuffle');
  }

  // Après un échange de mains : une seule carte reçue est annoncée d'office, et plus de pénalité en cours.
  function handsMoved() {
    S.seats.forEach(function (s) {
      s.called = s.hand.length === 1;
      s.sel = 0;
    });
    S.caller = null;
    S.callT = 0;
  }

  // Le joueur qui a le moins de cartes (pour le 7, quand on ne choisit pas).
  function fewest(seat) {
    var best = null;
    S.seats.forEach(function (o) {
      if (o !== seat && (!best || o.hand.length < best.hand.length)) best = o;
    });
    return best;
  }

  function bestColor(seat) {
    var count = { r: 0, y: 0, g: 0, b: 0 };
    seat.hand.forEach(function (c) { if (count[c[0]] !== undefined) count[c[0]]++; });
    return COLORS.slice().sort(function (a, b) { return count[b] - count[a]; })[0];
  }

  // Piocher : une carte (ou, avec « Piocher jusqu'à pouvoir jouer », jusqu'à une qui va). Si rien ne
  // va, le tour passe tout seul ; sinon on peut la poser ou passer.
  function drawTurn(seat) {
    if (rules().drawUntil) {
      var n = give(seat, 60, true);
      if (n > 1) X.toast(seatName(seat) + ' pioche ' + n + ' cartes', seatColor(seat));
    } else give(seat, 1);
    S.drew = true;
    var last = seat.hand.some(canPlay);
    if (!last) S.passT = 0.9;
  }

  function win(seat, code) {
    var g = goal();
    if (!g) {
      S.phase = 'over';
      S.anims = [];
      if (seat.p) seat.p.pts += 1;
      X.finish(seatName(seat) + ' gagne !', 'Plus aucune carte en main', winner(seat));
      return;
    }
    // En points : un dernier +2 / +4 fait quand même piocher le suivant, et ces cartes comptent.
    var v = code && code[1];
    if (v === 'D' || v === 'Q') give(S.seats[nextIndex(1)], (v === 'D' ? 2 : 4) + S.debt);
    S.debt = 0;
    S.debtTop = '';
    S.chal = null;
    S.caller = null;
    S.callT = 0;
    S.pendingWild = null;
    var gain = 0;
    S.seats.forEach(function (o) { if (o !== seat) gain += handPoints(o.hand); });
    S.scores[keyOf(seat)] = total(seat) + gain;
    syncPts();
    var sum = total(seat);
    if (sum >= g) {
      S.phase = 'over';
      S.anims = [];
      X.finish(seatName(seat) + ' gagne !', sum + ' points (objectif ' + g + ')', winner(seat));
      return;
    }
    // Pas encore l'objectif : le tableau des scores, puis la manche suivante.
    S.phase = 'round';
    S.roundT = react(BREAK);
    S.last = { seat: seat, gain: gain };
    X.toast(seatName(seat) + ' gagne la manche : +' + gain + ' points', seatColor(seat));
    if (X.Sound) X.Sound.play('chime');
  }

  // ---------- les choix d'un joueur : sa main et ses boutons ----------

  function optsFor(seat) {
    var mine = current() === seat;
    var list = [];
    if (S.phase === 'round') {
      if (S.roundT < react(BREAK) - 1.5) list.push({ label: 'Manche suivante', act: function () { newRound(); } });
      return list;
    }
    if (mine && S.phase === 'color') {
      COLORS.forEach(function (c) {
        list.push({ label: colorName(c), act: function () { setColor(seat, c); } });
      });
      return list;
    }
    // Le 7 (règle du 7-0) : avec qui échanger sa main.
    if (mine && S.phase === 'swap') {
      S.seats.forEach(function (o) {
        if (o === seat) return;
        list.push({ label: seatName(o) + ' · ' + countText(o.hand.length), act: function () { swapWith(seat, o); } });
      });
      return list;
    }
    if (mine && S.phase === 'turn' && !S.passT) {
      if (S.debt > 0) {
        list.push({ label: 'Piocher ' + S.debt, act: function () { takeDebt(seat); } });
        if (S.chal) list.push({ label: 'Contester le +4', act: function () { contest(seat); } });
      } else if (S.drew) list.push({ label: 'Passer', act: function () { advance(0); } });
      else list.push({ label: 'Piocher', act: function () { drawTurn(seat); } });
    }
    var warn = (mine && S.phase === 'turn' && seat.hand.length === 2 && seat.hand.some(canPlay)) || (S.caller === seat && S.callT > 0);
    if (warn && !seat.called) {
      list.push({
        label: 'Dernière carte !',
        act: function () {
          seat.called = true;
          if (S.caller === seat) S.caller = null;
          say(seat, 'Dernière carte !');
          if (X.Sound) X.Sound.play('chime');
        }
      });
    }
    return list;
  }

  function choose(seat, i) {
    if (S.phase === 'over' || !seat) return;
    if (i >= 100) {
      var o = optsFor(seat)[i - 100];
      if (o) o.act();
      return;
    }
    if (current() !== seat || S.phase !== 'turn' || S.passT) return;
    var code = seat.hand[i];
    if (!code) return;
    if (!canPlay(code)) {
      if (seat.p) X.emit('hurt@' + seat.p.src);
      return;
    }
    playCard(seat, i);
  }

  // ---------- les robots ----------

  function botAct(seat) {
    if (S.phase === 'color') {
      setColor(seat, botColor(seat));
      return;
    }
    if (S.phase === 'swap') {
      swapWith(seat, botTarget(seat));
      return;
    }
    var lvl = level();
    if (S.debt > 0) {
      // Un +2 / +4 l'attend : cumuler, contester, ou piocher.
      var k = botStack(seat, lvl);
      if (k >= 0) playCard(seat, k);
      else if (S.chal && botContests(lvl)) contest(seat);
      else takeDebt(seat);
      return;
    }
    var best = lvl === 'fort' ? botStrong(seat) : lvl === 'facile' ? botEasy(seat) : botNormal(seat);
    if (best >= 0) playCard(seat, best);
    else if (!S.drew) {
      drawTurn(seat);
      S.botT = 0.7;
    } else advance(0);
  }

  // Normal (le robot d'origine) : poser une carte qui va, les cartes spéciales d'abord, les jokers en dernier.
  function botNormal(seat) {
    var best = -1;
    var score = -1;
    seat.hand.forEach(function (c, i) {
      if (!canPlay(c)) return;
      var sc = c[0] === 'w' ? 1 : /[SRD]/.test(c[1]) ? 3 : 2;
      if (sc > score) {
        score = sc;
        best = i;
      }
    });
    return best;
  }

  // Facile : une carte qui va, le plus souvent au hasard.
  function botEasy(seat) {
    var ok = [];
    seat.hand.forEach(function (c, i) { if (canPlay(c)) ok.push(i); });
    if (!ok.length) return -1;
    return Math.random() < 0.7 ? ok[Math.floor(Math.random() * ok.length)] : botNormal(seat);
  }

  function colorCount(hand) {
    var count = { r: 0, y: 0, g: 0, b: 0, w: 0 };
    hand.forEach(function (c) { count[c[0]]++; });
    return count;
  }

  // Fort : garde ⊘ ⇄ +2 +4 pour le joueur qui va gagner (le suivant, s'il a le moins de cartes ou
  // presque plus), se débarrasse des gros chiffres, reste dans la couleur qu'il a le plus, garde ★.
  function botStrong(seat) {
    var R = rules();
    var next = S.seats[nextIndex(1)];
    var prev = S.seats[nextIndex(-1)];
    var leader = fewest(seat);
    if (!leader || !next || !prev) return botNormal(seat);
    var threat = next === leader || next.hand.length <= 2;
    var count = colorCount(seat.hand);
    var mine = seat.hand.length - 1; // ses cartes après avoir joué
    var best = -1;
    var score = -1;
    seat.hand.forEach(function (c, i) {
      if (!canPlay(c)) return;
      var v = c[1];
      var sc;
      if (R.sevenZero && v === '7') sc = leader.hand.length < mine ? 9 : 1;
      else if (R.sevenZero && v === '0') sc = prev.hand.length < mine ? 8.8 : 1;
      else if (/[0-9]/.test(v)) sc = 5 + Number(v) / 10 + count[c[0]] * 0.3;
      else if (v === 'S' || v === 'D' || v === 'R') sc = threat ? 9.5 : 2 + count[c[0]] * 0.1;
      // Le +4 sur le meneur, sauf s'il risque d'être contesté (une carte de la couleur en main).
      else if (v === 'Q') sc = threat && !(R.challenge && count[S.color] > 0) ? 9.2 : 0.8;
      else sc = 0.5;
      if (sc > score) {
        score = sc;
        best = i;
      }
    });
    return best;
  }

  // La couleur choisie avec ★ ou +4 : celle qu'il a le plus (au hasard une fois sur deux en facile).
  function botColor(seat) {
    if (level() === 'facile' && Math.random() < 0.5) return COLORS[Math.floor(Math.random() * 4)];
    return bestColor(seat);
  }

  // Le 7 : avec qui échanger. Celui qui a le moins de cartes (au hasard en facile).
  function botTarget(seat) {
    if (level() === 'facile') {
      var others = S.seats.filter(function (o) { return o !== seat; });
      return others[Math.floor(Math.random() * others.length)];
    }
    return fewest(seat);
  }

  // Cumuler un +2 / +4 : toujours (une fois sur deux en facile) ; le fort garde son +4 s'il a un +2.
  function botStack(seat, lvl) {
    if (lvl === 'facile' && Math.random() < 0.5) return -1;
    var k = -1;
    seat.hand.forEach(function (c, i) {
      if (canPlay(c) && (k < 0 || (lvl === 'fort' && c[1] === 'D'))) k = i;
    });
    return k;
  }

  // Contester un +4 : plus son joueur a de cartes, plus il avait sans doute la couleur.
  function botContests(lvl) {
    var n = S.chal && S.chal.by ? S.chal.by.hand.length : 0;
    if (lvl === 'facile') return Math.random() < 0.25;
    if (lvl === 'fort') return n >= 4;
    return n >= 5 && Math.random() < 0.5;
  }

  // Manette branchée au projecteur ou clavier : ◀ ▶ choisit, Tir joue, Saut pioche.
  function picks(seat) {
    var list = seat.hand.map(function (c, i) { return i; });
    optsFor(seat).forEach(function (o, k) { list.push(100 + k); });
    return list;
  }

  function keys(dt) {
    S.seats.forEach(function (s) {
      if (s.bot) return;
      var m = s.p.mask || 0;
      var hit = m & ~(s.prev || 0);
      s.prev = m;
      var list = picks(s);
      if (!list.length) return;
      var k = Math.max(0, list.indexOf(s.sel));
      if (hit & (X.KEY.LEFT | X.KEY.RIGHT)) s.usedKeys = true;
      if (hit & X.KEY.LEFT) k = (k + list.length - 1) % list.length;
      if (hit & X.KEY.RIGHT) k = (k + 1) % list.length;
      s.sel = list[Math.min(k, list.length - 1)];
    });
  }

  // ---------- dessin ----------

  function rounded(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  function drawCard(c, x, y, w, code, rot, back) {
    var h = w * 1.5;
    c.save();
    c.translate(x, y);
    c.rotate(rot || 0);
    c.shadowColor = 'rgba(0,0,0,0.35)';
    c.shadowBlur = w * 0.12;
    c.shadowOffsetY = w * 0.05;
    rounded(c, -w / 2, -h / 2, w, h, w * 0.12);
    c.fillStyle = '#ffffff';
    c.fill();
    c.shadowColor = 'transparent';
    var m = w * 0.06;
    if (back) {
      rounded(c, -w / 2 + m, -h / 2 + m, w - 2 * m, h - 2 * m, w * 0.09);
      c.fillStyle = '#2b1f63';
      c.fill();
      for (var i = 0; i < 4; i++) {
        c.fillStyle = HEX[COLORS[i]];
        c.beginPath();
        c.arc((i % 2 ? 1 : -1) * w * 0.14, (i < 2 ? -1 : 1) * w * 0.14, w * 0.13, 0, Math.PI * 2);
        c.fill();
      }
    } else {
      rounded(c, -w / 2 + m, -h / 2 + m, w - 2 * m, h - 2 * m, w * 0.09);
      if (code[0] === 'w') {
        c.save();
        c.clip();
        for (var q = 0; q < 4; q++) {
          c.fillStyle = HEX[COLORS[q]];
          c.fillRect(q % 2 ? 0 : -w / 2, q < 2 ? -h / 2 : 0, w / 2, h / 2);
        }
        c.restore();
      } else {
        c.fillStyle = HEX[code[0]];
        c.fill();
      }
      // Un rond droit avec un liseré, et le signe au milieu ; des bandes en bas, style borne d'arcade.
      c.beginPath();
      c.arc(0, -h * 0.04, w * 0.33, 0, Math.PI * 2);
      c.fillStyle = code[0] === 'w' ? '#1a1030' : '#ffffff';
      c.fill();
      c.lineWidth = w * 0.04;
      c.strokeStyle = '#1a1030';
      c.stroke();
      c.fillStyle = 'rgba(26,16,48,0.35)';
      for (var st = 0; st < 3; st++) c.fillRect(-w / 2 + m, h * (0.3 + st * 0.05), w - 2 * m, h * 0.022);
      var sym = SYMBOL[code[1]] || code[1];
      X.text(c, sym, 0, -h * 0.03, w * (sym.length > 1 ? 0.34 : 0.44), 'center', code[0] === 'w' ? '#ffffff' : HEX[code[0]], true);
      X.text(c, sym, -w * 0.3, -h * 0.36, w * 0.17, 'center', '#ffffff', true);
      // Mode daltonien : le signe de la couleur dans les deux coins de droite.
      if (SHAPE[code[0]] && safe()) {
        X.text(c, SHAPE[code[0]], w * 0.3, -h * 0.36, w * 0.2, 'center', '#ffffff', true);
        X.text(c, SHAPE[code[0]], w * 0.3, h * 0.36, w * 0.2, 'center', '#ffffff', true);
      }
    }
    c.restore();
  }

  // ---------- la table en bois ----------
  // Des planches verticales brun foncé, avec leurs veines, quelques nœuds, et des coins plus sombres
  // comme sous une lampe. Dessinée une fois à la taille de l'écran, puis recopiée à chaque image.
  var WOOD = { cv: null, w: 0, h: 0 };

  function seeded(seed) {
    var s = seed;
    return function () {
      s = (s * 1664525 + 1013904223) % 4294967296;
      return s / 4294967296;
    };
  }

  function rgba(hex, a) {
    var n = parseInt(hex.slice(1), 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  function woodPlank(c, x, w, H, r) {
    c.fillStyle = 'hsl(' + (20 + r() * 9).toFixed(1) + ',' + (48 + r() * 16).toFixed(1) + '%,' + (23 + r() * 12).toFixed(1) + '%)';
    c.fillRect(x, 0, w + 1, H);
    c.save();
    c.beginPath();
    c.rect(x, 0, w, H);
    c.clip();
    // Les veines : des traits fins qui ondulent ensemble sur toute la hauteur de la planche.
    var f1 = ((2 + r() * 3) * Math.PI) / H;
    var p1 = r() * 6.3;
    var a1 = w * (0.05 + r() * 0.08);
    var f2 = ((7 + r() * 8) * Math.PI) / H;
    var p2 = r() * 6.3;
    var a2 = w * (0.01 + r() * 0.03);
    var step = H / 40;
    var lines = Math.round(w / 2.4);
    for (var i = 0; i < lines; i++) {
      var x0 = x + r() * w;
      var k = 0.5 + r();
      c.strokeStyle = r() < 0.7 ? 'rgba(35,15,5,' + (0.05 + r() * 0.13).toFixed(3) + ')' : 'rgba(255,205,150,' + (0.03 + r() * 0.07).toFixed(3) + ')';
      c.lineWidth = 0.5 + r() * 1.6;
      c.beginPath();
      for (var y = -step; y <= H + step; y += step) {
        var dx = (Math.sin(y * f1 + p1) * a1 + Math.sin(y * f2 + p2) * a2) * k;
        if (y === -step) c.moveTo(x0 + dx, y);
        else c.lineTo(x0 + dx, y);
      }
      c.stroke();
    }
    // Les nœuds : un cœur sombre, et les veines qui font le tour.
    var knots = r() < 0.4 ? 0 : r() < 0.65 ? 1 : 2;
    for (var n = 0; n < knots; n++) {
      var kx = x + w * (0.25 + r() * 0.5);
      var ky = r() * H;
      var kr = w * (0.05 + r() * 0.07);
      c.lineWidth = 1;
      for (var ring = 4; ring >= 1; ring--) {
        c.strokeStyle = 'rgba(35,15,5,' + (0.08 + 0.05 * (4 - ring)).toFixed(2) + ')';
        c.beginPath();
        c.ellipse(kx, ky, kr * (1 + ring * 0.7), kr * (1.6 + ring * 1.7), 0, 0, Math.PI * 2);
        c.stroke();
      }
      var core = c.createRadialGradient(kx, ky, 0, kx, ky, kr * 1.4);
      core.addColorStop(0, 'rgba(25,10,3,0.9)');
      core.addColorStop(0.6, 'rgba(45,20,7,0.55)');
      core.addColorStop(1, 'rgba(45,20,7,0)');
      c.fillStyle = core;
      c.beginPath();
      c.ellipse(kx, ky, kr * 1.4, kr * 1.8, 0, 0, Math.PI * 2);
      c.fill();
    }
    // Deux trous de clou en haut et en bas de certaines planches.
    if (r() < 0.45) {
      c.fillStyle = 'rgba(18,7,2,0.75)';
      [0.08 + r() * 0.05, 0.87 + r() * 0.05].forEach(function (t) {
        c.beginPath();
        c.arc(x + w * 0.5, H * t, Math.max(1.2, w * 0.035), 0, Math.PI * 2);
        c.fill();
      });
    }
    // Les bords de la planche plus sombres, pour le relief.
    var e = c.createLinearGradient(x, 0, x + w, 0);
    e.addColorStop(0, 'rgba(0,0,0,0.3)');
    e.addColorStop(0.12, 'rgba(0,0,0,0)');
    e.addColorStop(0.88, 'rgba(0,0,0,0)');
    e.addColorStop(1, 'rgba(0,0,0,0.34)');
    c.fillStyle = e;
    c.fillRect(x, 0, w, H);
    c.restore();
    // La fente entre deux planches.
    c.fillStyle = 'rgba(12,5,2,0.9)';
    c.fillRect(x + w - 1, 0, 2, H);
    c.fillStyle = 'rgba(255,215,170,0.07)';
    c.fillRect(x + 1, 0, 1, H);
  }

  function woodTable(W, H) {
    var cv = root.document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    var c = cv.getContext('2d');
    var r = seeded(20261214);
    c.fillStyle = '#2a1408';
    c.fillRect(0, 0, W, H);
    var base = Math.max(36, W / 20);
    var x = -r() * base * 0.5;
    while (x < W) {
      var w = base * (0.85 + r() * 0.3);
      woodPlank(c, x, w, H, r);
      x += w;
    }
    var M = Math.max(W, H);
    var v = c.createRadialGradient(W / 2, H / 2, M * 0.08, W / 2, H / 2, M * 0.72);
    v.addColorStop(0, 'rgba(255,170,90,0.1)');
    v.addColorStop(0.45, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(0,0,0,0.72)');
    c.fillStyle = v;
    c.fillRect(0, 0, W, H);
    return cv;
  }

  function drawWood(c) {
    var W = Math.max(1, Math.round(A.W));
    var H = Math.max(1, Math.round(A.H));
    if (!root.document || !root.document.createElement) {
      c.fillStyle = '#4a2914';
      c.fillRect(0, 0, A.W, A.H);
      return;
    }
    if (!WOOD.cv || WOOD.w !== W || WOOD.h !== H) {
      WOOD.cv = woodTable(W, H);
      WOOD.w = W;
      WOOD.h = H;
    }
    c.drawImage(WOOD.cv, 0, 0, A.W, A.H);
  }

  function drawTable(c, u) {
    var T = table();
    drawWood(c);
    var col = HEX[S.color] || '#ffffff';
    var R = Math.min(T.cw * 1.75, T.ry * 0.72);
    // La couleur demandée éclaire doucement le milieu de la table.
    var glow = c.createRadialGradient(T.cx, T.cy, R * 0.3, T.cx, T.cy, R * 1.55);
    glow.addColorStop(0, rgba(col, 0.24));
    glow.addColorStop(1, rgba(col, 0));
    c.fillStyle = glow;
    c.fillRect(T.cx - R * 1.6, T.cy - R * 1.6, R * 3.2, R * 3.2);
    // Le sens du jeu : des flèches de cette couleur qui tournent autour des cartes.
    c.save();
    c.translate(T.cx, T.cy);
    c.rotate(A.t * 0.6 * S.dir);
    c.strokeStyle = col;
    c.fillStyle = col;
    c.shadowColor = col;
    c.shadowBlur = u * 0.35;
    c.globalAlpha = 0.85;
    c.lineWidth = Math.max(2, 0.08 * u);
    for (var k = 0; k < 2; k++) {
      var a0 = k * Math.PI + 0.3;
      var a1 = a0 + Math.PI - 0.6;
      c.beginPath();
      c.arc(0, 0, R, a0, a1);
      c.stroke();
      var ax = S.dir > 0 ? a1 : a0;
      var tip = S.dir > 0 ? 1 : -1;
      c.save();
      c.rotate(ax);
      c.translate(R, 0);
      c.beginPath();
      c.moveTo(-0.22 * u, 0);
      c.lineTo(0.22 * u, 0);
      c.lineTo(0, 0.3 * u * tip);
      c.closePath();
      c.fill();
      c.restore();
    }
    c.restore();
  }

  function drawPiles(c, u) {
    var T = table();
    var p = pilePos();
    var d = discardPos();
    var n = Math.min(6, Math.ceil(S.pile.length / 12));
    for (var i = 0; i < n; i++) drawCard(c, p.x - i * 0.03 * u, p.y - i * 0.05 * u, T.cw, '', 0, true);
    X.text(c, String(S.pile.length), p.x, p.y + T.cw * 0.95, 0.3 * u, 'center', '#fff4c2');
    // La défausse : les dernières cartes un peu de travers.
    var from = Math.max(0, S.discard.length - 4);
    for (var j = from; j < S.discard.length; j++) {
      var rot = Math.sin(j * 7.3) * 0.25;
      drawCard(c, d.x + Math.sin(j * 3.1) * 0.15 * u, d.y + Math.cos(j * 2.3) * 0.1 * u, T.cw, S.discard[j], rot, false);
    }
    // La couleur demandée, rappelée sous la défausse (avec son signe en mode daltonien).
    c.fillStyle = HEX[S.color];
    c.beginPath();
    c.arc(d.x, d.y + T.cw * 1.0, 0.2 * u, 0, Math.PI * 2);
    c.fill();
    if (SHAPE[S.color] && safe()) X.text(c, SHAPE[S.color], d.x, d.y + T.cw * 1.0, 0.26 * u, 'center', '#1a1030');
    X.text(c, colorName(S.color), d.x + 0.35 * u, d.y + T.cw * 1.0, 0.3 * u, 'left', HEX[S.color], true);
    // Un +2 / +4 (ou un cumul) qui attend le joueur.
    if (S.debt > 0) X.text(c, '+' + S.debt, d.x + T.cw * 0.85, d.y - T.cw * 0.85, 0.55 * u, 'center', '#ff8a3d', true);
  }

  function drawSeats(c, u) {
    var T = table();
    var cur = current();
    var g = goal();
    S.seats.forEach(function (s, i) {
      var pos = seatPos(i);
      var mine = s === cur && S.phase !== 'over' && S.phase !== 'round';
      var col = seatColor(s);
      var bw = 3.6 * u;
      var bh = 2.15 * u;
      c.save();
      if (mine) {
        c.shadowColor = col;
        c.shadowBlur = u * (0.6 + 0.3 * Math.sin(A.t * 6));
      }
      rounded(c, pos.x - bw / 2, pos.y - bh / 2, bw, bh, 0.3 * u);
      c.fillStyle = mine ? 'rgba(40,30,90,0.95)' : 'rgba(15,10,40,0.8)';
      c.fill();
      c.lineWidth = mine ? Math.max(3, 0.1 * u) : Math.max(2, 0.05 * u);
      c.strokeStyle = col;
      c.stroke();
      c.restore();
      // En mode daltonien, le signe du joueur devant son nom.
      var name = (s.p && s.p.sym && safe() ? s.p.sym + ' ' : '') + seatName(s);
      X.text(c, name, pos.x, pos.y - bh / 2 + 0.38 * u, Math.min(0.32 * u, bw / (name.length * 0.62)), 'center', col, true);
      // Les cartes en éventail, faces cachées.
      var shown = Math.min(s.hand.length, 12);
      var w = Math.min(0.62 * u, T.cw * 0.4);
      for (var k = 0; k < shown; k++) {
        var off = (k - (shown - 1) / 2);
        drawCard(c, pos.x + off * w * 0.42, pos.y + 0.2 * u + Math.abs(off) * 0.02 * u, w, '', off * 0.08, true);
      }
      // Le nombre de cartes, et le total de points dans une partie en points.
      X.text(c, countText(s.hand.length) + (g ? ' · ' + total(s) + ' pts' : ''), pos.x, pos.y + bh / 2 - 0.24 * u, 0.24 * u, 'center', '#ffffff');
      if (s.hand.length === 1 && s.called) {
        X.text(c, 'Dernière carte !', pos.x, pos.y - bh / 2 - 0.35 * u, 0.32 * u, 'center', '#ff8a3d', true);
      }
      // Le temps qui reste pour jouer.
      if (mine && !s.bot) {
        var left = Math.max(0, S.turnT / react(TURN));
        c.fillStyle = left < 0.3 ? '#ff5a5f' : col;
        c.fillRect(pos.x - bw / 2 + 0.2 * u, pos.y + bh / 2 - 0.1 * u, (bw - 0.4 * u) * left, 0.06 * u);
      }
    });
  }

  function drawAnims(c) {
    var T = table();
    S.anims.forEach(function (a) {
      if (a.t < 0) return; // pas encore partie
      var k = Math.min(1, a.t / a.dur);
      var e = 1 - (1 - k) * (1 - k);
      drawCard(c, a.x0 + (a.x1 - a.x0) * e, a.y0 + (a.y1 - a.y0) * e - Math.sin(k * Math.PI) * T.cw * 0.4, T.cw * (a.back ? 0.6 : 1),
        a.code, (1 - k) * 0.6, a.back);
    });
  }

  // Entre deux manches (partie en points) : qui a gagné la manche, et le total de chacun.
  function drawRound(c, u) {
    var T = table();
    var g = goal();
    var rows = S.seats.slice().sort(function (a, b) { return total(b) - total(a); });
    var w = Math.min(A.W * 0.6, 9 * u);
    var h = (2.1 + rows.length * 0.62) * u;
    var x0 = T.cx - w / 2;
    var y0 = T.cy - h / 2;
    var champ = S.last ? S.last.seat : null;
    c.save();
    rounded(c, x0, y0, w, h, 0.35 * u);
    c.fillStyle = 'rgba(15,10,40,0.94)';
    c.fill();
    c.lineWidth = Math.max(2, 0.06 * u);
    c.strokeStyle = champ ? seatColor(champ) : '#ffffff';
    c.stroke();
    c.restore();
    var y = y0 + 0.6 * u;
    if (champ) {
      var title = seatName(champ) + ' gagne la manche : +' + S.last.gain;
      X.text(c, title, T.cx, y, Math.min(0.4 * u, (w * 0.92) / (title.length * 0.62)), 'center', seatColor(champ), true);
    }
    y += 0.8 * u;
    rows.forEach(function (s) {
      X.text(c, seatName(s), x0 + 0.5 * u, y, 0.32 * u, 'left', seatColor(s), true);
      X.text(c, total(s) + ' / ' + g, x0 + w - 0.5 * u, y, 0.32 * u, 'right', '#ffffff', true);
      y += 0.62 * u;
    });
    X.text(c, 'Manche suivante dans ' + Math.max(0, Math.ceil(S.roundT || 0)) + ' s', T.cx, y0 + h - 0.4 * u, 0.26 * u, 'center', '#fff4c2');
  }

  // Ce que la manette d'un joueur assis affiche en haut.
  function sayFor(seat) {
    var cur = current();
    var mine = cur === seat;
    if (S.phase === 'over') return '';
    if (S.phase === 'round') {
      return S.last ? seatName(S.last.seat) + ' gagne la manche (+' + S.last.gain + '). Toi : ' + total(seat) + ' / ' + goal() + ' points' : '';
    }
    if (mine && S.phase === 'color') return 'À toi : choisis une couleur';
    if (mine && S.phase === 'swap') return 'À toi : avec qui échanger ta main ?';
    if (mine && S.debt > 0) {
      return 'À toi : +' + S.debt + ' ! ' + (rules().stack ? (S.chal ? 'Cumule, conteste ou pioche' : 'Cumule ou pioche') : 'Conteste ou pioche');
    }
    if (mine) return 'À toi de jouer ! Couleur : ' + colorName(S.color);
    return cur ? 'Tour de ' + seatName(cur) + ' · couleur : ' + colorName(S.color) : '';
  }

  ARCADE.add('cartes', {
    duration: 0,
    start: function () {
      // Une nouvelle partie : les points repartent de zéro.
      S.scores = {};
      S.roundNo = 0;
      S.last = null;
      newRound();
    },
    join: function (A, p) {
      if (S.phase === 'wait') newRound();
      else if (S.phase !== 'over' && S.phase !== 'round' && !seatOf(p)) {
        if (S.seats.length < 4) {
          // Une place libre : le joueur s'assied avec une main neuve.
          var seat = humanSeat(p);
          S.seats.push(seat);
          give(seat, handSize());
          X.toast(seatName(seat) + ' s\'assied à la table', p.color);
          return;
        }
        // Table pleine : il prend la place (et la main) d'un robot.
        var bot = null;
        for (var i = S.seats.length - 1; i >= 0 && !bot; i--) if (S.seats[i].bot) bot = S.seats[i];
        if (!bot) return;
        var was = bot.name;
        bot.p = p;
        bot.bot = false;
        bot.name = '';
        bot.color = p.color;
        bot.sel = 0;
        bot.prev = 0;
        bot.usedKeys = false;
        X.toast(seatName(bot) + ' prend la place de ' + was, p.color);
        if (current() === bot) {
          S.turnT = react(TURN);
          X.emit('turn@' + p.src);
        }
      }
    },
    leave: function (A, p) {
      var seat = seatOf(p);
      if (!seat) return;
      var idx = S.seats.indexOf(seat);
      var wasTurn = idx === S.turn;
      S.pile = seat.hand.concat(S.pile);
      S.seats.splice(idx, 1);
      if (S.caller === seat) {
        S.caller = null;
        S.callT = 0;
      }
      if (S.seats.length < 2) {
        S.phase = 'wait';
        return;
      }
      if (idx < S.turn) S.turn--;
      if (S.turn >= S.seats.length) S.turn = 0;
      if (wasTurn && S.phase !== 'over' && S.phase !== 'round') {
        // Ce qui attendait le joueur parti (couleur à choisir, cartes à piocher) est oublié.
        S.debt = 0;
        S.debtTop = '';
        S.chal = null;
        S.pendingWild = null;
        S.phase = 'turn';
        turnStart();
      }
    },
    choice: function (A, p, i) {
      choose(seatOf(p), i);
    },
    press: function (A, p, bit) {
      var seat = seatOf(p);
      if (!seat) return;
      if (bit === X.KEY.JUMP) choose(seat, 100);
      else if (bit === X.KEY.FIRE) choose(seat, seat.sel);
    },
    update: function (A, dt) {
      var i;
      for (i = 0; i < S.anims.length; i++) S.anims[i].t += dt;
      S.anims = S.anims.filter(function (a) { return a.t < a.dur; });
      if (S.phase === 'wait' || S.phase === 'over' || !dt) return;
      // Entre deux manches : le tableau des scores, puis la manche suivante.
      if (S.phase === 'round') {
        S.roundT -= dt;
        if (S.roundT <= 0) newRound();
        return;
      }
      keys(dt);
      if (S.callT > 0) {
        S.callT -= dt;
        if (S.callT <= 0 && S.caller) {
          var late = S.caller;
          S.caller = null;
          if (!late.called && late.hand.length === 1) {
            give(late, 2);
            X.toast(seatName(late) + ' a oublié « Dernière carte ! » : +2', seatColor(late));
          }
        }
      }
      var s = current();
      if (!s) return;
      if (S.passT) {
        S.passT -= dt;
        if (S.passT <= 0) advance(0);
        return;
      }
      if (s.bot) {
        S.botT -= dt;
        if (S.botT <= 0) {
          S.botT = 0.8;
          botAct(s);
        }
        return;
      }
      // Trop long : la manette joue toute seule (pioche, ou passe, ou choisit une couleur, ou échange
      // avec celui qui a le moins de cartes).
      S.turnT -= dt;
      if (S.turnT <= 0) {
        if (S.phase === 'color') setColor(s, bestColor(s));
        else if (S.phase === 'swap') swapWith(s, fewest(s));
        else if (S.debt > 0) takeDebt(s);
        else if (!S.drew) drawTurn(s);
        else advance(0);
        S.turnT = react(TURN);
      }
    },
    draw: function (c, A, u) {
      drawTable(c, u);
      if (S.phase === 'wait') {
        var alone = A.players.length === 1 ? 'Il faut un deuxième joueur, ou des robots (Règles)' : 'Ouvre la manette sur ton téléphone pour t\'asseoir';
        X.text(c, alone, A.W / 2, A.H / 2, Math.min(0.45 * u, A.W / (alone.length * 0.6)), 'center', '#fff4c2');
        return;
      }
      drawPiles(c, u);
      drawSeats(c, u);
      drawAnims(c);
      var cur = current();
      if (cur && S.phase === 'color') X.text(c, seatName(cur) + ' choisit une couleur…', A.W / 2, table().cy - table().cw * 1.5, 0.36 * u, 'center', '#ffffff');
      if (cur && S.phase === 'swap') X.text(c, seatName(cur) + ' choisit avec qui échanger sa main…', A.W / 2, table().cy - table().cw * 1.5, 0.36 * u, 'center', '#ffffff');
      if (S.phase === 'round') drawRound(c, u);
    },
    hudLine: function () {
      return goal() ? 'Manche ' + S.roundNo + ' · ' + goal() + ' points pour gagner' : '';
    },
    padMsg: function () {
      var cur = current();
      if (S.phase === 'wait') return A.players.length === 1 ? 'Il faut un deuxième joueur, ou des robots (Règles).' : 'Il faut au moins un joueur.';
      if (S.phase === 'round') return S.last ? seatName(S.last.seat) + ' gagne la manche. Objectif : ' + goal() + ' points.' : '';
      return cur ? 'Au tour de ' + seatName(cur) + ' · couleur : ' + colorName(S.color) : '';
    },
    // La main du joueur (« * » : la carte va), ses boutons et une phrase pour lui. La main reste au
    // format « r5 », « wQ* » que la manette sait lire : le signe des couleurs du mode daltonien passe
    // par les phrases et les boutons.
    padFor: function (A, p) {
      var seat = seatOf(p);
      if (!seat || S.phase === 'wait') {
        var wait = S.phase === 'round' ? 'Tu joues à la prochaine manche' : S.phase === 'wait' && A.players.length === 1 ? 'Il faut un deuxième joueur, ou des robots (Règles)' : 'Attends la prochaine partie';
        return { pad: 'cards', a: 'Jouer', b: 'Piocher', hand: [], opts: [], say: wait };
      }
      var turn = current() === seat && S.phase === 'turn' && !S.passT;
      return {
        pad: 'cards', a: 'Jouer', b: 'Piocher', sel: seat.usedKeys ? seat.sel : -1, say: sayFor(seat),
        hand: seat.hand.map(function (c) { return c + (turn && canPlay(c) ? '*' : ''); }),
        opts: optsFor(seat).map(function (o) { return o.label; })
      };
    },
    state: S
  });
})(this);
