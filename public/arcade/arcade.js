// Petits jeux sur les formes calées : lampe torche, tir aux cibles, bille, défense de base et
// casse-briques. Ce fichier est le moteur commun : le monde (les formes devenues sol et murs, comme
// dans le jeu de plateforme), les joueurs et leurs pointeurs, les manches, les scores, les effets,
// et le dessin à plat posé ensuite sur les murs (comme le jeu). Chaque petit jeu est dans arcade/*.js
// et s'ajoute avec ARCADE.add(id, jeu). Écrit en ES5 (projecteurs et vieux navigateurs).
(function (root) {
  'use strict';

  var WORLD = root.WORLD;
  var GAME = root.GAME;
  var K = GAME && GAME.kit;
  var Sound = K ? K.Sound : null;
  var MODES = root.MODES;
  var R = root.REGLAGES || null;
  // ▲ ▼ : le stick de la manette va dans tous les sens. Sauf pour un jeu qui s'en sert lui-même
  // (dirs), ▲ fait comme Saut ; un jeu peut aussi réagir à ▼ (down).
  var KEY = { LEFT: 1, RIGHT: 2, JUMP: 4, FIRE: 8, UP: 16, DOWN: 32 };
  var COLORS = ['#ffd23f', '#ff5a5f', '#4da3ff', '#5ee07a'];
  var MAX = 4;

  var games = {};

  var A = {
    KEY: KEY,
    COLORS: COLORS,
    W: 0,
    H: 0,
    u: 40,
    t: 0,
    world: null,
    frame: null,
    players: [],
    status: 'ready', // ready, play, end
    intro: 0, // secondes d'explication qui restent avant le décompte (0 : pas d'explication)
    introMax: 0,
    wantIntro: true,
    paused: false,
    timer: 0,
    left: 0, // temps restant de la manche
    round: 1,
    id: null,
    game: null,
    parts: [],
    toasts: [],
    events: [],
    endText: '',
    endSmall: '',
    view: null,
    viewCtx: null,
    geoKey: '',
    stateRef: null,
    settings: null,
    hudKey: '',
    hudAt: 0,
    noPad: true,
    rules: {}, // règles du jeu en cours (écran « Règles » de la télécommande, voir modes.js)
    rulesKey: '',
    dur: 0, // durée de la partie (le chrono du jeu, allongé ou raccourci par la règle « Durée »)
    padInfo: {}, // pseudo, couleur choisie et aide de chaque manette
    padOrder: [], // ordre des manettes (écran « Qui joue ? »)
    party: null // mode Soirée : plusieurs jeux à la suite, avec un classement qui s'additionne
  };

  // ---------- pseudo, couleur, symbole et aide de chaque joueur ----------

  function safeColors() {
    return !!(R && R.safeColors && R.safeColors());
  }

  function infoOf(p) {
    return (A.padInfo && A.padInfo[p.src]) || {};
  }

  // Le nom d'un joueur : son pseudo s'il en a un, sinon J1, J2…
  function label(p) {
    return p.name || 'J' + p.n;
  }

  // Couleurs : en mode daltonien, une palette qu'on distingue sans voir le rouge et le vert ; sinon la
  // couleur choisie sur la manette si personne avant ne l'a prise, sinon la première couleur libre.
  function paint() {
    var safe = safeColors();
    var used = [];
    A.players.forEach(function (p, i) {
      var info = infoOf(p);
      p.name = info.name || '';
      p.help = info.help > 0 ? Math.min(2, info.help) : 0;
      p.sym = (R && R.SYMBOLS ? R.SYMBOLS : ['●', '▲', '■', '◆'])[(p.n - 1) % 4];
      var col = null;
      if (safe) col = (R.SAFE_COLORS || COLORS)[(p.n - 1) % 4];
      else if (info.color && used.indexOf(info.color) < 0) col = info.color;
      if (!col) {
        col = COLORS[(p.n - 1) % COLORS.length];
        for (var k = 0; used.indexOf(col) >= 0 && k < COLORS.length; k++) col = COLORS[k];
      }
      p.color = col;
      used.push(col);
    });
  }

  // ---------- joueurs ----------

  function playerOf(src) {
    for (var i = 0; i < A.players.length; i++) if (A.players[i].src === src) return A.players[i];
    return null;
  }

  function join(src) {
    var p = playerOf(src);
    if (p) return p;
    if (A.players.length >= MAX) return null;
    var used = A.players.map(function (o) { return o.n; });
    var n = 1;
    while (used.indexOf(n) >= 0) n++;
    p = { n: n, src: src, color: COLORS[n - 1], x: A.W / 2 + (n - 2.5) * A.u, y: A.H / 2, mask: 0, latch: 0, prev: 0, pts: 0, seen: A.t, name: '', help: 0, sym: '●' };
    A.players.push(p);
    A.players.sort(function (a, b) { return a.n - b.n; });
    paint();
    if (A.game && A.game.join) A.game.join(A, p);
    // Un joueur qui arrive en pleine partie : la voix l'accueille.
    if (A.status === 'play' && A.players.length > 1) say('nouveau_joueur');
    return p;
  }

  function release(src) {
    var p = playerOf(String(src));
    if (!p) return;
    A.players.splice(A.players.indexOf(p), 1);
    if (A.game && A.game.leave) A.game.leave(A, p);
  }

  // ---------- monde ----------

  function ensure(state, W, H, dpr) {
    if (state === A.stateRef && W === A.sw && H === A.sh && dpr === A.dpr) return;
    A.stateRef = state;
    A.sw = W;
    A.sh = H;
    A.dpr = dpr;
    A.settings = WORLD.cleanSettings(state.game);
    if (Sound) Sound.setVolumes(state.settings);
    A.padInfo = state.padInfo && typeof state.padInfo === 'object' ? state.padInfo : {};
    A.padOrder = Array.isArray(state.padList) ? state.padList : [];
    A.party = state.party && state.party.list ? state.party : null;
    A.saved = state.settings || null;
    // Un record vient d'être battu dans ce jeu : l'écran de fin le fête (pas un ancien, au chargement).
    var rec = state.newRecord;
    if (rec && rec.n !== A.recSeen) {
      if (A.recSeen !== undefined && rec.game === A.id && A.status === 'end') A.newRec = true;
      A.recSeen = rec.n;
    } else if (!rec && A.recSeen === undefined) A.recSeen = 0;
    paint();
    var all = state.shapes || [];
    // Les jeux de table (cartes, petits chevaux) ne suivent pas les repères : tout l'écran, à plat.
    var info = MODES.ARCADE[MODES.cleanArcade(state.arcade).game];
    var flat = !!(info && info.flat);
    var fr = !flat && root.FRAME ? root.FRAME.buildFrame(all, W, H, state.calib) : null;
    A.frame = fr;
    var shapes = flat ? [] : fr ? root.FRAME.gameShapes(fr, all) : all.filter(function (s) { return s.type !== 'face'; });
    A.W = fr ? fr.GW : W;
    A.H = fr ? fr.GH : H;
    var id = MODES.cleanArcade(state.arcade).game;
    var geo = JSON.stringify([A.W, A.H, A.settings.size, A.settings.floor, shapes.map(function (s) {
      return [s.id, s.type, s.points, WORLD.cleanShapeGame(s.type, s.game).mat];
    })]);
    var changed = geo !== A.geoKey;
    if (changed) {
      A.geoKey = geo;
      A.world = WORLD.buildWorld(shapes, A.W, A.H, A.settings);
      A.u = A.world.u;
      A.terrain = null;
    }
    // L'explication passe quand on change de jeu ou qu'on revient aux petits jeux, pas quand on rejoue.
    if (id !== A.id || changed) start(id, id !== A.id || A.wantIntro);
    // Les règles du jeu ont changé sur la télécommande : la partie recommence avec les nouvelles.
    else if (rulesKeyOf(id) !== A.rulesKey) start(id, false);
  }

  function savedRules(id) {
    var all = A.saved && A.saved.rules ? A.saved.rules : {};
    return MODES.cleanRules ? MODES.cleanRules(id, all[id]) : {};
  }

  function rulesKeyOf(id) {
    return JSON.stringify(savedRules(id));
  }

  // ---------- manches ----------

  // L'explication du jeu, avec les règles choisies.
  function hintOf(id) {
    return MODES.hintFor ? MODES.hintFor(id, savedRulesRaw(id)) : (MODES.ARCADE[id] || {}).hint || '';
  }

  function savedRulesRaw(id) {
    return A.saved && A.saved.rules ? A.saved.rules[id] : null;
  }

  // Le temps de lire l'explication : plus elle est longue, plus elle reste (on peut la passer avec Tir).
  function introLength(id) {
    var info = MODES.ARCADE[id];
    return info ? Math.min(16, 7 + hintOf(id).length / 30) : 0;
  }

  // La voix off du présentateur (voir Sound.voice dans game/game.js et scripts/voix.js).
  function say(name, delay) {
    return !!(Sound && Sound.voice && Sound.voice(name, delay));
  }

  // Qui la voix annonce à la fin : un joueur, le robot, toute l'équipe, sinon « fin de la partie ».
  function winnerVoice() {
    var w = A.winner;
    if (!w) return 'fin';
    if (w.team) return 'gagne_equipe';
    if (w.n >= 1 && w.n <= 4 && !w.label) return 'gagne_j' + w.n;
    if (/robot/i.test(w.label || '')) return 'gagne_robot';
    return 'bravo';
  }

  function start(id, intro) {
    A.paused = false;
    A.wantIntro = false;
    A.saidGo = false;
    A.saidTen = false;
    A.intro = intro ? introLength(id) : 0;
    A.introMax = A.intro;
    A.introAt = Date.now();
    A.id = id;
    A.game = games[id] || null;
    A.parts = [];
    A.toasts = [];
    A.status = 'ready';
    A.timer = 2.2;
    A.endText = '';
    A.endSmall = '';
    A.winner = null;
    A.lost = false;
    A.confetti = null;
    A.sentResult = false;
    A.newRec = false;
    A.rules = savedRules(id);
    A.rulesKey = JSON.stringify(A.rules);
    // L'ordre des manettes choisi dans « Qui joue ? » (la souris et le clavier à la fin).
    var order = A.padOrder || [];
    A.players.sort(function (a, b) {
      var ia = order.indexOf(a.src);
      var ib = order.indexOf(b.src);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.n - b.n;
    });
    A.players.forEach(function (p, i) {
      // Chaque manche renumérote les joueurs 1, 2, 3… dans leur ordre d'arrivée : une manette partie
      // ne laisse pas de trou (un seul téléphone est toujours le joueur 1).
      p.n = i + 1;
      p.pts = 0;
      p.latch = 0;
      p.won = false;
      // Les vies sont propres à chaque jeu (la mémoire, la survie) : on repart sans.
      p.lives = undefined;
    });
    paint();
    var factor = MODES.LEN_FACTOR && A.rules.len ? MODES.LEN_FACTOR[A.rules.len] || 1 : 1;
    A.dur = A.game && A.game.duration ? Math.round(A.game.duration * factor) : 0;
    A.left = A.dur;
    if (A.game && A.world) A.game.start(A);
    // Avec l'explication, la voix annonce le jeu.
    if (A.intro > 0) say('jeu_' + id);
  }

  function restart() {
    if (A.id) start(A.id);
  }

  // Après la fin : en Soirée, on passe au jeu suivant (le serveur change de jeu) ; sinon on rejoue.
  function again() {
    if (A.party && ARCADE.onNext) {
      ARCADE.onNext();
      A.timer = 1; // le temps que le serveur change de jeu : pas de double appui
      return;
    }
    restart();
  }

  // Fin de la manche : le texte en grand, puis on rejoue avec Tir.
  // Fin de partie. who : le gagnant (un joueur, ou { label, color, team }) ; sans who, c'est le joueur
  // qui a le plus de points quand on est plusieurs ; who à false : pas de gagnant à fêter.
  // lost : l'équipe a perdu (jeux où l'on joue tous ensemble) : pas de fête, la voix dit « perdu ».
  function finish(text, small, who, lost) {
    if (A.status === 'end') return;
    A.status = 'end';
    A.timer = 2;
    A.lost = !!lost;
    if (A.lost) who = false;
    A.endText = text || '';
    var best = A.players.slice().sort(function (a, b) { return b.pts - a.pts; });
    var lead = best.length > 1 && best[0].pts > best[1].pts ? best[0] : null;
    A.winner = who || (who === false ? null : lead);
    if (!small && A.winner) small = A.winner === lead ? lead.pts + (lead.pts > 1 ? ' points' : ' point') : '';
    else if (!small && best.length) small = best.length > 1 ? 'Égalité !' : best[0].pts + ' points';
    A.endSmall = small || '';
    A.players.forEach(function (p) { p.won = wonBy(A.winner, p); });
    startParty();
    if (Sound) Sound.play(A.lost ? 'lose' : 'win');
    if (Sound && !A.lost) Sound.play('applause');
    say(A.lost ? 'perdu' : winnerVoice(), 0.5);
    A.events.push(A.lost ? 'lose' : 'win');
    sendResult();
  }

  // Le joueur p a-t-il gagné ? Un gagnant d'équipe (team) fête tous ses membres (members), ou tout le
  // monde quand on jouait tous ensemble.
  function wonBy(w, p) {
    if (!w) return false;
    if (w === p) return true;
    if (!w.team) return false;
    return Array.isArray(w.members) ? w.members.indexOf(p) >= 0 : true;
  }

  // Le résultat de la partie part vers le serveur : records, parties jouées, et classement de la Soirée.
  function sendResult() {
    if (A.sentResult || !ARCADE.onResult || !A.id) return;
    A.sentResult = true;
    var rank = A.players.slice().sort(function (a, b) { return b.pts - a.pts; });
    var places = [];
    rank.forEach(function (p, i) {
      var place = i === 0 || p.pts < rank[i - 1].pts ? i + 1 : places[i - 1];
      places.push(place);
    });
    var top = rank[0];
    var w = A.winner;
    var best = null;
    if (top && top.pts > 0 && !A.lost) best = { label: top.name || 'Joueur ' + top.n, pts: top.pts };
    ARCADE.onResult({
      game: A.id,
      lost: !!A.lost,
      team: !!(w && w.team),
      players: rank.map(function (p, i) {
        // Gagnant désigné par le jeu (combat, course…) : il passe premier même à points égaux.
        var won = wonBy(w, p);
        return { src: p.src, name: label(p), color: p.color, pts: p.pts, place: won && !w.team ? 1 : places[i], won: won };
      }),
      best: best
    });
  }

  // ---------- entrées ----------

  function setInput(src, mask) {
    src = String(src);
    var p = playerOf(src);
    if (!p) {
      if (!mask) return;
      p = join(src);
      if (!p) return;
    }
    mask &= 63;
    if ((mask & KEY.UP) && !(A.game && A.game.dirs)) mask |= KEY.JUMP;
    p.latch |= mask & ~p.mask;
    p.mask = mask;
    p.seen = A.t;
  }

  function aim(src, x, y) {
    var p = join(String(src));
    if (!p) return;
    p.x = Math.max(0, Math.min(1, x)) * A.W;
    p.y = Math.max(0, Math.min(1, y)) * A.H;
    p.seen = A.t;
  }

  function update(dt) {
    A.t += dt;
    var i;
    for (i = 0; i < A.players.length; i++) {
      var p = A.players[i];
      var pressed = p.latch;
      p.latch = 0;
      if (!pressed) continue;
      if (A.intro > 0) {
        // N'importe quel joueur passe l'explication (pas dans la première seconde : un appui en trop).
        var waited = A.introMax - A.intro > 0.8 || Date.now() - A.introAt > 800; // même si l'écran rame
        if (waited && (pressed & (KEY.FIRE | KEY.JUMP))) A.intro = 0;
        continue;
      }
      if (A.status === 'end') {
        if (A.timer <= 0 && (pressed & (KEY.FIRE | KEY.JUMP))) again();
        continue;
      }
      if (A.status === 'play' && !A.paused && A.game) {
        if (A.game.press && (pressed & KEY.FIRE)) A.game.press(A, p, KEY.FIRE);
        if (A.game.press && (pressed & KEY.JUMP)) A.game.press(A, p, KEY.JUMP);
        if (A.game.up && (pressed & KEY.UP)) A.game.up(A, p);
        if (A.game.down && (pressed & KEY.DOWN)) A.game.down(A, p);
      }
    }
    if (A.status === 'ready' && A.intro > 0) {
      A.intro = Math.max(0, A.intro - dt);
    } else if (A.status === 'ready') {
      // Le compte à rebours commence : « Prêts ? Partez ! »
      if (!A.saidGo) {
        A.saidGo = true;
        say('partez');
        if (Sound) Sound.play('beep');
      }
      // Un bip à chaque seconde du compte à rebours, puis le signal du départ.
      var beat = Math.ceil(A.timer - dt);
      if (Sound && beat > 0 && beat < Math.ceil(A.timer)) Sound.play('beep');
      A.timer -= dt;
      if (A.timer <= 0) {
        A.status = 'play';
        if (Sound) Sound.play('go');
      }
    } else if (A.status === 'play') {
      if (A.game && A.dur) {
        A.left -= dt;
        if (!A.saidTen && A.dur >= 30 && A.left <= 10) {
          A.saidTen = true;
          say('dix_secondes');
        }
        if (A.left <= 0) {
          A.left = 0;
          if (A.game.timeUp) A.game.timeUp(A);
          else finish('Temps écoulé !');
        }
      }
    } else if (A.status === 'end') {
      A.timer -= dt;
      partyTick(dt);
    }
    if (A.game && A.game.update && A.status !== 'ready') A.game.update(A, A.status === 'play' ? dt : 0, dt);
    for (i = 0; i < A.parts.length; i++) {
      var q = A.parts[i];
      q.vy += q.g * dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.life -= dt;
    }
    A.parts = A.parts.filter(function (q) { return q.life > 0; });
    for (i = 0; i < A.toasts.length; i++) A.toasts[i].t -= dt;
    A.toasts = A.toasts.filter(function (q) { return q.t > 0; });
  }

  // ---------- effets ----------

  function particle(x, y, vx, vy, life, color, r, g) {
    var q = R && R.quality ? R.quality() : 'haute';
    if (A.parts.length > (q === 'basse' ? 150 : q === 'moyenne' ? 300 : 500)) return;
    A.parts.push({ x: x, y: y, vx: vx, vy: vy, life: life, max: life, color: color, r: r, g: g || 0 });
  }

  function sparks(x, y, color, n) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2;
      var s = (1 + Math.random() * 3) * A.u;
      particle(x, y, Math.cos(a) * s, Math.sin(a) * s, 0.5 + Math.random() * 0.3, color, 0.06 * A.u, 6 * A.u);
    }
  }

  function toast(str, color) {
    A.toasts.push({ text: str, color: color || '#ffffff', t: 2.2 });
    if (A.toasts.length > 3) A.toasts.shift();
  }

  function text(c, str, x, y, size, align, color, display) {
    if (K) K.text(c, str, x, y, size, align, color, display);
  }

  // Les formes du monde, dessinées avec le style demandé ; le dessin le plus courant est mis en cache.
  // style.art : une matière texturée (voir art/art.js), par exemple { art: 'roche' } ou
  // { art: function (pc) { … } } ; style.over : un contour (lumineux) dessiné par-dessus. Sans le
  // module art (les tests), on retombe sur fill et stroke.
  function drawShapes(c, style) {
    var w = A.world;
    if (!w) return;
    if (style.art && root.ART) {
      root.ART.terrain(c, A, {
        key: A.id + '|' + (style.key || ''), mat: style.art, cap: style.cap, skipFloor: style.skipFloor,
        shadow: style.shadow, shadowColor: style.shadowColor, ink: style.ink, keepLook: style.keepLook
      });
      if (style.hazards !== false) root.ART.hazards(c, A);
      if (!style.over) return;
      style = style.over;
    }
    c.save();
    for (var i = 0; i < w.pieces.length; i++) {
      var pc = w.pieces[i];
      if (style.skipFloor && pc.id === '__sol') continue;
      var pts = pc.poly;
      c.beginPath();
      for (var k = 0; k < pts.length; k++) {
        if (k) c.lineTo(pts[k][0], pts[k][1]);
        else c.moveTo(pts[k][0], pts[k][1]);
      }
      c.closePath();
      if (style.fill) {
        c.fillStyle = typeof style.fill === 'function' ? style.fill(pc) : style.fill;
        c.fill();
      }
      if (style.stroke) {
        c.strokeStyle = typeof style.stroke === 'function' ? style.stroke(pc) : style.stroke;
        c.lineWidth = style.width || Math.max(1.5, 0.06 * A.u);
        c.lineJoin = 'round';
        if (style.glow) {
          c.shadowColor = c.strokeStyle;
          c.shadowBlur = style.glow;
        }
        c.stroke();
        c.shadowBlur = 0;
      }
    }
    c.restore();
  }

  // Endroits où l'on peut poser quelque chose sur les sols (pas trop près du bord, de la place au-dessus).
  function spots(step) {
    var w = A.world;
    var u = A.u;
    var out = [];
    for (var i = 0; i < w.floors.length; i++) {
      var f = w.floors[i];
      var len = f.bx - f.ax;
      if (len < 0.6 * u || Math.abs(f.by - f.ay) > len * 0.8) continue;
      for (var x = f.ax + 0.3 * u; x <= f.bx - 0.3 * u; x += step || u) {
        var y = f.ay + ((f.by - f.ay) * (x - f.ax)) / len;
        if (y < 0.8 * u || y > A.H) continue;
        if (WORLD.insideSolid(w, x, y - 0.5 * u) || WORLD.inHazard(w, x, y - 0.2 * u)) continue;
        out.push({ x: x, y: y, floor: f });
      }
    }
    return out;
  }

  function crosshair(c, p, r) {
    var u = A.u;
    r = r || 0.45 * u;
    c.save();
    c.strokeStyle = p.color;
    c.lineWidth = Math.max(2, 0.06 * u);
    c.shadowColor = p.color;
    c.shadowBlur = 8;
    c.beginPath();
    c.arc(p.x, p.y, r, 0, Math.PI * 2);
    c.moveTo(p.x - r * 1.5, p.y);
    c.lineTo(p.x - r * 0.5, p.y);
    c.moveTo(p.x + r * 0.5, p.y);
    c.lineTo(p.x + r * 1.5, p.y);
    c.moveTo(p.x, p.y - r * 1.5);
    c.lineTo(p.x, p.y - r * 0.5);
    c.moveTo(p.x, p.y + r * 0.5);
    c.lineTo(p.x, p.y + r * 1.5);
    c.stroke();
    c.restore();
    text(c, safeColors() ? p.sym : String(p.n), p.x + r * 1.1, p.y - r * 1.1, 0.3 * u, 'center', p.color);
  }

  // ---------- dessin ----------

  function draw(c) {
    var u = A.u;
    var i;
    if (!A.world) return;
    if (A.game) A.game.draw(c, A, u);
    for (i = 0; i < A.parts.length; i++) {
      var q = A.parts[i];
      c.globalAlpha = Math.max(0, q.life / q.max);
      c.fillStyle = q.color;
      c.beginPath();
      c.arc(q.x, q.y, q.r, 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;
    if (A.game && A.game.drawTop) A.game.drawTop(c, A, u);
    drawHud(c, u);
    for (i = 0; i < A.toasts.length; i++) {
      var tt = A.toasts[i];
      c.globalAlpha = Math.min(1, tt.t / 0.4);
      text(c, tt.text, A.W / 2, 1.4 * u + i * 0.55 * u, Math.min(0.4 * u, A.W / (tt.text.length * 0.6)), 'center', tt.color);
    }
    c.globalAlpha = 1;
    drawMessage(c, u);
    if (A.frame && A.noPad) drawPadQr(c, u);
    if (Sound && Sound.blocked() && A.settings && A.settings.sfx) {
      text(c, 'Clique sur cet écran (ou appuie sur une touche) pour activer le son', A.W / 2, A.H - 0.4 * u, 0.28 * u, 'center', '#ffffff');
    }
  }

  // Étiquette d'un joueur en haut de l'écran : son symbole (mode daltonien), son nom, 🛟 s'il a de l'aide.
  function badgeName(p) {
    return (safeColors() ? p.sym + ' ' : '') + label(p) + (p.help ? ' 🛟' : '');
  }

  function drawHud(c, u) {
    var pad = 0.35 * u;
    var x = pad;
    var ART = root.ART;
    if (ART) {
      // Des étiquettes façon borne : la couleur du joueur, cernée d'encre, ombre franche.
      var bs = 0.28 * u;
      var by = pad + 0.3 * u;
      for (var j = 0; j < A.players.length; j++) {
        var pj = A.players[j];
        x += ART.badge(c, x, by, badgeName(pj) + '  ' + pj.pts, { bg: pj.color, size: bs, display: true }) + 0.18 * u;
      }
      var inf = MODES.ARCADE[A.id];
      if (inf) ART.badge(c, A.W - pad, by, inf.icon + ' ' + inf.label, { size: bs * 0.9, align: 'right' });
      if (A.game && A.dur && A.status !== 'end') {
        ART.badge(c, A.W - pad, by + 0.62 * u, '⏱ ' + Math.ceil(A.left) + ' s', {
          size: bs, align: 'right', display: true, bg: A.left < 10 ? '#ff4a4a' : '#ffd426'
        });
      }
      if (A.game && A.game.hudLine) {
        var ln = A.game.hudLine(A);
        if (ln) ART.badge(c, A.W / 2, by, ln, { size: bs, align: 'center', bg: '#fff4c2' });
      }
      return;
    }
    for (var i = 0; i < A.players.length; i++) {
      var p = A.players[i];
      text(c, badgeName(p) + ' ' + p.pts, x, pad + 0.25 * u, 0.4 * u, 'left', p.color);
      x += 2.2 * u;
    }
    var info = MODES.ARCADE[A.id];
    text(c, info ? info.icon + ' ' + info.label : '', A.W - pad, pad + 0.25 * u, 0.36 * u, 'right');
    if (A.game && A.dur && A.status !== 'end') {
      text(c, Math.ceil(A.left) + ' s', A.W - pad, pad + 0.8 * u, 0.4 * u, 'right', A.left < 10 ? '#ff8a8a' : '#fff4c2');
    }
    if (A.game && A.game.hudLine) {
      var line = A.game.hudLine(A);
      if (line) text(c, line, A.W / 2, pad + 0.25 * u, 0.38 * u, 'center', '#fff4c2');
    }
  }

  function drawMessage(c, u) {
    var big = null;
    var small = null;
    var info = MODES.ARCADE[A.id];
    if (!A.world || !A.game) {
      big = 'Petit jeu indisponible';
    } else if (A.intro > 0) {
      drawIntro(c, u, info);
      return;
    } else if (A.status === 'ready') {
      big = info ? info.icon + ' ' + info.label : '';
      small = info ? hintOf(A.id) : '';
    } else if (A.status === 'end') {
      drawParty(c, u);
      return;
    } else if (A.paused) {
      big = 'Pause';
      small = 'Appuie sur ⏸ pour reprendre';
    }
    if (!big) return;
    c.save();
    c.fillStyle = 'rgba(0,0,0,0.45)';
    c.fillRect(0, A.H * 0.4 - 1.2 * u, A.W, 2.9 * u);
    text(c, big, A.W / 2, A.H * 0.4, Math.min(0.95 * u, A.W / (big.length * 0.85)), 'center', null, true);
    if (small) text(c, small, A.W / 2, A.H * 0.4 + 1.1 * u, Math.min(0.42 * u, A.W / (small.length * 0.55)), 'center', '#fff4c2');
    c.restore();
  }

  // ---------- la fête de fin : le gagnant en grand, des confettis et des feux d'artifice ----------

  function winnerName() {
    var w = A.winner;
    if (!w) return '';
    return w.label || w.name || 'Joueur ' + w.n;
  }

  function startParty() {
    var w = A.winner;
    var cols = w ? [w.color || '#ffd426', '#ffd426', '#ffffff', w.color || '#5ff2ff'] : ['#5ff2ff', '#ffd426', '#ff7ad9', '#5ee07a'];
    A.endT = 0;
    A.fwT = 0.2;
    A.confetti = [];
    if (A.lost) return; // l'équipe a perdu : ni confettis ni feux d'artifice
    for (var i = 0; i < 120; i++) {
      A.confetti.push({
        x: Math.random(), y: -Math.random() * 1.2, vy: 0.12 + Math.random() * 0.18, f: 2 + Math.random() * 3, ph: Math.random() * 6.3,
        amp: 0.01 + Math.random() * 0.02, s: 0.08 + Math.random() * 0.1, color: cols[i % cols.length]
      });
    }
  }

  function partyTick(dt) {
    A.endT = (A.endT || 0) + dt;
    // Des feux d'artifice pendant les premières secondes.
    A.fwT -= dt;
    if (A.fwT <= 0 && A.endT < 5 && A.world && !A.lost) {
      A.fwT = 0.45 + Math.random() * 0.3;
      var col = A.winner && Math.random() < 0.6 ? A.winner.color || '#ffd426' : ['#ffd426', '#ffffff', '#5ff2ff', '#ff7ad9'][Math.floor(Math.random() * 4)];
      sparks(A.W * (0.12 + Math.random() * 0.76), A.H * (0.12 + Math.random() * 0.3), col, 28);
      if (Sound && A.endT < 3) Sound.tone('triangle', 500 + Math.random() * 500, 1400, 0.18, 0.03);
    }
  }

  // Une entrée qui rebondit : grossit un peu trop, puis se pose.
  function pop(t) {
    if (t <= 0) return 0;
    if (t > 0.9) return 1;
    return 1 - Math.exp(-7 * t) * Math.cos(11 * t);
  }

  function drawParty(c, u) {
    var t = A.endT || 0;
    var w = A.winner;
    var col = w ? w.color || '#ffd426' : '#5ff2ff';
    var cx = A.W / 2;
    var cy = A.H * 0.42;
    var i;
    c.save();
    c.fillStyle = 'rgba(8,6,24,' + Math.min(0.6, t * 1.5).toFixed(2) + ')';
    c.fillRect(0, 0, A.W, A.H);
    // Des rayons de la couleur du gagnant, qui tournent doucement.
    if (w) {
      c.save();
      c.translate(cx, cy);
      c.rotate(t * 0.35);
      c.globalAlpha = Math.min(0.22, t * 0.4);
      c.fillStyle = col;
      var R = Math.max(A.W, A.H);
      for (i = 0; i < 14; i++) {
        var a = (i / 14) * Math.PI * 2;
        c.beginPath();
        c.moveTo(0, 0);
        c.lineTo(Math.cos(a - 0.1) * R, Math.sin(a - 0.1) * R);
        c.lineTo(Math.cos(a + 0.1) * R, Math.sin(a + 0.1) * R);
        c.fill();
      }
      c.restore();
    }
    // Les confettis qui tombent en se balançant.
    if (A.confetti) {
      for (i = 0; i < A.confetti.length; i++) {
        var q = A.confetti[i];
        var y = ((q.y + q.vy * t) % 1.25) * A.H;
        if (y < -u) continue;
        var x = (q.x + Math.sin(t * q.f + q.ph) * q.amp) * A.W;
        c.save();
        c.translate(x, y);
        c.rotate(t * q.f + q.ph);
        c.scale(1, Math.abs(Math.sin(t * q.f * 1.3 + q.ph)) + 0.2);
        c.fillStyle = q.color;
        c.fillRect(-q.s * u / 2, -q.s * u / 4, q.s * u, q.s * u / 2);
        c.restore();
      }
    }
    // Le titre : « Joueur 2 gagne ! » (ou le texte du jeu s'il nomme déjà le gagnant).
    var big = A.endText;
    var lines = [];
    if (w && !/gagn|roi|champion|bravo|victoire/i.test(big)) {
      if (big) lines.push(big);
      big = winnerName() + ' gagne !';
    }
    if (A.endSmall) lines.push(A.endSmall);
    if (A.newRec) lines.unshift('🏅 Nouveau record !');
    if (w) {
      var b = Math.sin(t * 5) * 0.08 * u;
      c.save();
      c.translate(cx, cy - 1.75 * u + b);
      var sc = pop(t - 0.15);
      c.scale(sc, sc);
      text(c, w.team ? '🎉' : '🏆', 0, 0, 1.3 * u, 'center', '#ffffff');
      c.restore();
    }
    c.save();
    c.translate(cx, cy);
    var s = pop(t);
    c.scale(s, s);
    text(c, big, 0, 0, Math.min(1.05 * u, A.W / (big.length * 0.78)), 'center', w ? col : '#ffffff', true);
    c.restore();
    for (i = 0; i < lines.length; i++) {
      c.globalAlpha = Math.min(1, Math.max(0, (t - 0.4 - i * 0.2) * 3));
      text(c, lines[i], cx, cy + (1.05 + i * 0.6) * u, Math.min(0.42 * u, A.W / (lines[i].length * 0.55)), 'center', '#fff4c2');
    }
    // Le classement quand on est plusieurs.
    if (A.players.length > 1) {
      var rank = A.players.slice().sort(function (p, q) { return q.pts - p.pts; });
      var ry = cy + (1.25 + lines.length * 0.6) * u;
      var cw = Math.min(3 * u, (A.W * 0.8) / rank.length);
      var rx = cx - (rank.length * cw) / 2 + cw / 2;
      c.globalAlpha = Math.min(1, Math.max(0, (t - 0.9) * 3));
      for (i = 0; i < rank.length; i++) {
        var p = rank[i];
        var place = i === 0 || p.pts < rank[i - 1].pts ? i + 1 : rank[i - 1].place;
        p.place = place;
        text(c, (place === 1 ? '🥇' : place === 2 ? '🥈' : place === 3 ? '🥉' : place + 'e') + ' ' + badgeName(p) + ' · ' + p.pts, rx + i * cw, ry, 0.32 * u, 'center', p.color);
      }
    }
    drawPartyTotals(c, u, cx);
    if (A.timer <= 0) {
      c.globalAlpha = 0.6 + 0.4 * Math.sin(t * 5);
      var onPhone = MODES.ARCADE[A.id] && MODES.ARCADE[A.id].pad === 'cards';
      var next = A.party ? (A.party.done ? 'finir la Soirée' : 'le jeu suivant') : 'rejouer';
      text(c, onPhone ? 'Touche « ' + (A.party ? 'Suivant' : 'Rejouer') + ' » sur ton téléphone' : 'Tir pour ' + next, cx, A.H - 0.9 * u, 0.36 * u, 'center', '#ffffff');
    }
    c.restore();
  }

  // Mode Soirée : le classement qui s'additionne d'un jeu à l'autre, en bas de l'écran de fin.
  function drawPartyTotals(c, u, cx) {
    var P = A.party;
    if (!P || !P.totals || !P.totals.length) return;
    var t = A.endT || 0;
    c.globalAlpha = Math.min(1, Math.max(0, (t - 1.3) * 3));
    var y = A.H - 2.3 * u;
    var title = P.done ? '🏁 Fin de la Soirée !' : '🎉 Soirée : jeu ' + Math.min(P.i + 1, P.list.length) + ' sur ' + P.list.length;
    text(c, title, cx, y - 0.55 * u, 0.34 * u, 'center', '#ffd426');
    var list = P.totals.slice(0, 6);
    var cw = Math.min(3.2 * u, (A.W * 0.86) / list.length);
    var x0 = cx - (list.length * cw) / 2 + cw / 2;
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      var medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : (i + 1) + 'e';
      text(c, medal + ' ' + e.name + ' · ' + e.pts, x0 + i * cw, y, 0.3 * u, 'center', e.color || '#ffffff');
    }
    c.globalAlpha = 1;
  }

  // ---------- l'explication avant le jeu : la règle, les boutons, et la couleur de chaque joueur ----------

  function drawIntro(c, u, info) {
    if (!K || !K.intro) return;
    var moves = info.pad === 'aim' ? '🎯 Vise en glissant le doigt' : info.stick || '🕹️ Stick dans tous les sens';
    var controls = info.pad === 'cards' ? '📱 Tout se joue sur ton téléphone : touche une carte ou un bouton'
      : moves + '   ·   Tir : ' + (info.a || 'Tir') + '   ·   Saut : ' + (info.b || 'Saut');
    K.intro(c, {
      W: A.W, H: A.H, u: u, t: A.t, left: A.intro, max: A.introMax,
      icon: info.icon, label: info.label, sub: info.sub, hint: hintOf(A.id),
      controls: controls,
      skip: info.pad === 'cards' ? 'Touche « Passer l\'explication » sur ton téléphone' : '',
      players: A.players
    });
  }

  function drawPadQr(c, u) {
    var im = A.padQr;
    if (!im || !im.complete || !im.naturalWidth) return;
    var wide = A.frame.faces.reduce(function (a, f) { return f.gw > a.gw ? f : a; });
    var s = Math.min(2.6 * u, A.H * 0.3);
    var x = wide.gx + wide.gw / 2 - s / 2;
    var y = A.H - s - 0.9 * u;
    c.fillStyle = '#ffffff';
    c.fillRect(x - 0.12 * u, y - 0.12 * u, s + 0.24 * u, s + 0.24 * u);
    c.drawImage(im, x, y, s, s);
    text(c, 'Manette : scanne-moi', x + s / 2, y - 0.4 * u, 0.3 * u, 'center');
  }

  function hud() {
    return {
      coins: 0, score: A.players.reduce(function (s, p) { return s + p.pts; }, 0), level: A.round,
      status: A.intro > 0 ? 'intro' : A.status === 'end' ? 'over' : A.paused ? 'pause' : A.status,
      mode: 'arcade',
      msg: A.intro > 0 && MODES.ARCADE[A.id] ? hintOf(A.id) : A.status === 'end' ? (A.winner ? '🏆 ' + winnerName() + ' a gagné ! ' : '') +
        (MODES.ARCADE[A.id] && MODES.ARCADE[A.id].pad === 'cards' ? 'Touche « Rejouer ».' : 'Appuie sur Tir pour rejouer.') : A.game && A.game.padMsg ? A.game.padMsg(A) : '',
      players: A.players.map(function (p) {
        // Un jeu peut donner une manette différente à un joueur (le piégeur vise, les autres courent).
        var own = A.game && A.game.padFor ? A.game.padFor(A, p) : null;
        var kind = (own && own.pad) || (MODES.ARCADE[A.id] && MODES.ARCADE[A.id].pad);
        if (kind === 'cards' && A.intro > 0) {
          own = { pad: 'cards', hand: [], opts: ['Passer l\'explication'], say: 'Tu es le joueur ' + p.n };
        } else if (kind === 'cards' && A.status === 'end') {
          own = { pad: 'cards', hand: [], opts: A.timer <= 0 ? [A.party ? 'Suivant' : 'Rejouer'] : [], say: A.winner ? '🏆 ' + winnerName() + ' a gagné !' : 'Partie terminée' };
        }
        return {
          n: p.n, src: p.src, color: p.color, lives: p.lives > 0 ? p.lives : 0, out: p.lives === 0, pts: p.pts, tag: false, won: !!p.won,
          pad: own ? own.pad : '', a: own ? own.a : '', b: own ? own.b : '',
          hand: own && own.hand ? own.hand : [], opts: own && own.opts ? own.opts : [], sel: own && own.sel != null ? own.sel : -1,
          say: own && own.say ? own.say : ''
        };
      })
    };
  }

  // ---------- interface ----------

  var ARCADE = {
    KEY: KEY,
    add: function (id, game) {
      games[id] = game;
    },
    onHud: null,
    // Appelés par l'écran du projecteur : résultat d'une partie (records, Soirée) et « jeu suivant » en Soirée.
    onResult: null,
    onNext: null,
    frame: function (c, W, H, dt, state, dpr) {
      ensure(state, W, H, dpr || 1);
      A.noPad = !state.pads;
      update(A.paused ? 0 : Math.min(dt, 0.05));
      if (A.frame && root.WARP) {
        var vw = Math.round(A.W * A.dpr);
        var vh = Math.round(A.H * A.dpr);
        if (!A.view) {
          A.view = document.createElement('canvas');
          A.viewCtx = A.view.getContext('2d');
        }
        if (A.view.width !== vw || A.view.height !== vh) {
          A.view.width = vw;
          A.view.height = vh;
        }
        A.viewCtx.setTransform(A.dpr, 0, 0, A.dpr, 0, 0);
        A.viewCtx.clearRect(0, 0, A.W, A.H);
        draw(A.viewCtx);
        root.WARP.draw(c, A.view, A.frame, A.dpr);
      } else {
        draw(c);
      }
      var key = JSON.stringify(hud());
      var now = Date.now();
      if (ARCADE.onHud && (A.events.length || (key !== A.hudKey && now - A.hudAt > 150))) {
        A.hudKey = key;
        A.hudAt = now;
        ARCADE.onHud(hud(), A.events.splice(0, A.events.length));
      }
    },
    enter: function () {
      A.wantIntro = true;
      if (Sound) {
        Sound.unlock();
        Sound.loopsOn(true);
        // Musique de fond des petits jeux : celle choisie dans les réglages (ou aucune).
        if (Sound.background) Sound.background(true);
      }
      A.geoKey = '';
      A.stateRef = null;
    },
    leave: function () {
      if (Sound) Sound.loopsOn(false);
      if (Sound && Sound.background) Sound.background(false);
      A.players.forEach(function (p) {
        p.mask = 0;
        p.latch = 0;
      });
      if (A.game && A.game.stop) A.game.stop(A);
    },
    setInput: setInput,
    release: release,
    // Jeux de table : la carte (0, 1, 2…) ou le bouton (100, 101…) touché sur la manette.
    choice: function (src, i) {
      var p = playerOf(String(src));
      if (!p || !A.game) return;
      // Les manettes « cartes » n'ont pas de bouton Tir : leurs boutons passent l'explication et relancent.
      if (A.intro > 0) {
        if (A.introMax - A.intro > 0.8 || Date.now() - A.introAt > 800) A.intro = 0;
        return;
      }
      if (A.status === 'end') {
        if (A.timer <= 0) again();
        return;
      }
      if (A.status !== 'play' || A.paused || !A.game.choice) return;
      A.game.choice(A, p, Math.round(Number(i) || 0));
    },
    // Une manette vient de se brancher : elle a tout de suite son joueur.
    connect: function (src) {
      join(String(src));
    },
    // Seules les manettes ouvertes sont des joueurs : un joueur de téléphone absent de la liste part,
    // et la souris du projecteur laisse sa place dès qu'un téléphone est branché.
    prune: function (list) {
      var gone = 0;
      A.players.slice().forEach(function (p) {
        var phone = /^(pad|tel)\d+$/.test(p.src);
        if ((phone && list.indexOf(p.src) < 0) || (p.src === 'mouse' && list.length)) {
          release(p.src);
          gone++;
        }
      });
      // Pendant l'explication ou le décompte, on relance la manche : les joueurs restants sont
      // renumérotés tout de suite. En pleine partie, ce sera à la manche suivante.
      if (gone && A.id && A.status === 'ready') start(A.id, A.intro > 0);
    },
    aim: aim,
    // Souris sur l'écran du projecteur (pour essayer sans téléphone) : coordonnées de l'écran.
    // Elle ne devient un joueur qu'au clic, et seulement quand aucun téléphone n'est branché.
    mouse: function (sx, sy, down) {
      if (!A.world) return;
      var g = A.frame && root.FRAME ? root.FRAME.toGame(A.frame, sx, sy) : [sx, sy];
      var p = playerOf('mouse');
      if (!p) {
        if (!down || !A.noPad) return;
        p = join('mouse');
      }
      if (!p) return;
      p.x = g[0];
      p.y = g[1];
      if (down != null) setInput('mouse', down ? (p.mask | KEY.FIRE) : (p.mask & ~KEY.FIRE));
    },
    // Clavier de l'ordinateur : flèches pour viser (ou rouler), espace pour Tir, Entrée pour Saut.
    key: function (key, down) {
      var bits = { ' ': KEY.FIRE, x: KEY.FIRE, X: KEY.FIRE, Enter: KEY.JUMP, b: KEY.JUMP, B: KEY.JUMP, ArrowUp: KEY.JUMP, ArrowLeft: KEY.LEFT, ArrowRight: KEY.RIGHT };
      var info = MODES.ARCADE[A.id];
      var p;
      if (info && info.pad === 'aim' && /^Arrow/.test(key)) {
        if (!down) return true;
        p = join('keys');
        if (!p) return true;
        var d = 0.6 * A.u;
        if (key === 'ArrowLeft') p.x = Math.max(0, p.x - d);
        if (key === 'ArrowRight') p.x = Math.min(A.W, p.x + d);
        if (key === 'ArrowUp') p.y = Math.max(0, p.y - d);
        if (key === 'ArrowDown') p.y = Math.min(A.H, p.y + d);
        return true;
      }
      var bit = bits[key];
      if (!bit) return false;
      p = playerOf('keys') || (down ? join('keys') : null);
      if (!p) return true;
      setInput('keys', down ? p.mask | bit : p.mask & ~bit);
      return true;
    },
    command: function (cmd) {
      if (cmd === 'restart') restart();
      else if (cmd === 'pause' && A.status === 'play') {
        A.paused = !A.paused;
      }
    },
    isPaused: function () {
      return !!A.paused && A.status === 'play';
    },
    setPadQr: function (img) {
      A.padQr = img;
    },
    debug: function () { return A; }
  };

  // Le sens où pousse le stick, en angle (0 : vers la droite, y vers le bas), ou null s'il est au milieu.
  function stickAngle(mask) {
    var x = ((mask & KEY.RIGHT) ? 1 : 0) - ((mask & KEY.LEFT) ? 1 : 0);
    var y = ((mask & KEY.DOWN) ? 1 : 0) - ((mask & KEY.UP) ? 1 : 0);
    return x || y ? Math.atan2(y, x) : null;
  }

  // Tourne l'angle dir vers target, d'au plus step, par le plus court chemin.
  function turnToward(dir, target, step) {
    var d = Math.atan2(Math.sin(target - dir), Math.cos(target - dir));
    return dir + Math.max(-step, Math.min(step, d));
  }

  // Ce dont les petits jeux ont besoin.
  ARCADE.kit = {
    stickAngle: stickAngle, turnToward: turnToward,
    A: A, WORLD: WORLD, Sound: Sound, KEY: KEY, K: K,
    particle: particle, sparks: sparks, toast: toast, text: text, finish: finish, restart: restart,
    drawShapes: drawShapes, spots: spots, crosshair: crosshair, playerOf: playerOf,
    emit: function (ev) { A.events.push(ev); },
    // Les règles choisies pour ce jeu (voir modes.js) ; aussi dans A.rules.
    rules: function () { return A.rules || {}; },
    // L'aide donnée à un joueur dans « Qui joue ? » : 0 aucune, 1 un peu, 2 beaucoup.
    help: function (p) { return p && p.help ? p.help : 0; },
    // Un temps pour réagir, allongé par le réglage « Temps pour réagir ».
    react: function (t) { return R && R.react ? R.react(t) : t; },
    // Le nom d'un joueur : son pseudo, sinon J1, J2…
    label: label,
    // Les réglages généraux (par exemple les questions ajoutées au quiz).
    settings: function () { return A.saved || {}; }
  };

  root.ARCADE = ARCADE;
})(this);
