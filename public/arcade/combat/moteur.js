// Le moteur commun des jeux de combat (Combat, Roi de la colline, Survie, Tournoi, Éjection).
// COMBAT_MOTEUR.make(cfg) donne un moteur E avec son propre état : choix de l'adversaire et des
// combattants, coups, tirs, protection, l'ordinateur, le dessin de l'arène et des combattants.
// Chaque jeu y ajoute ses règles par des crochets (begin, rules, tick, onKO, onFall, drawUnder, drawHud…).
// Les personnages viennent de public/arcade/combat (bandes de poses, voir persos.js). Écrit en ES5.
// Ce que le moteur fait aussi pour tous les jeux de combat :
// - les règles choisies sur la télécommande (A.rules, voir MODES.RULES) : E.rule(k, def) les lit, avec
//   la valeur d'origine si elle manque ; « pick: hasard » saute le choix des combattants (chacun en reçoit
//   un tiré au sort, tous différents) ; cfg.teamRule + « teams » : à quatre, deux contre deux (J1 + J3
//   contre J2 + J4), on ne peut pas toucher son équipier, anneau et cadre de barre à la couleur de l'équipe ;
// - le niveau de l'ordinateur (E.botLevel : facile, normal tel quel, fort / difficile) ;
// - l'aide donnée à un joueur (X.help) : +25 % de vie et −20 % de coups reçus par cran, +1 vie par cran
//   dans les jeux à vies, et 🛟 à côté de son nom ;
// - deux combattants avec le même personnage : le second a d'autres couleurs (bande de poses recolorée).
(function (root) {
  'use strict';
  // Réglages généraux (reglages.js) : flashs adoucis, clignotements ralentis, tremblements coupés.
  var FX = root.REGLAGES || { live: { calm: false, shake: true }, flash: function (a) { return a; }, hz: function (f) { return f; }, shake: function (v) { return v; } };

  var ARCADE = root.ARCADE;
  if (!ARCADE) return;
  var X = ARCADE.kit;
  var A = X.A;
  var WORLD = X.WORLD;
  var KEY = X.KEY;
  var PERSOS = root.COMBAT_PERSOS || {};
  var ORDER = root.COMBAT_ORDER || [];
  var CHARGE = 0.45; // garder Frapper appuyé si longtemps prépare un tir

  // Les deux cartes du début : contre l'ordinateur, ou contre un joueur 2.
  var DUEL = [
    { id: 'bot', icon: '🤖', title: 'Contre l\'ordinateur', sub: 'Seul avec ta manette', min: 1 },
    { id: 'duo', icon: '🎮', title: 'Contre un joueur 2', sub: 'Une deuxième manette', min: 2 }
  ];

  // ---------- images ----------

  var IMG = {};
  function image(id) {
    if (typeof Image === 'undefined') return null;
    if (!IMG[id]) {
      IMG[id] = new Image();
      IMG[id].src = 'arcade/combat/' + id + '.png';
    }
    var im = IMG[id];
    return im.complete && im.naturalWidth ? im : null;
  }
  function preload() {
    for (var i = 0; i < ORDER.length; i++) {
      image(ORDER[i]);
      if (PERSOS[ORDER[i]].shot) image(ORDER[i] + '-tir');
    }
  }

  // Deux combattants avec le même personnage : le second (puis le troisième…) a d'autres couleurs. La
  // bande de poses est recolorée une seule fois (teinte tournée, plus un léger voile de la couleur du
  // joueur pour les personnages gris), puis gardée : rien de plus à calculer à chaque image.
  var HUES = [0, 180, 100, 260];
  var VARIANTS = {};
  function sheet(id, alt, tint) {
    var im = image(id);
    if (!alt || !im) return im;
    var key = id + '|' + alt + '|' + (tint || '');
    if (VARIANTS[key] === undefined) VARIANTS[key] = recolor(im, HUES[alt % HUES.length], tint);
    return VARIANTS[key] || im;
  }

  function recolor(im, deg, tint) {
    if (typeof document === 'undefined' || !document.createElement) return null;
    try {
      var cv = document.createElement('canvas');
      cv.width = im.naturalWidth || im.width;
      cv.height = im.naturalHeight || im.height;
      var g = cv.getContext('2d');
      g.drawImage(im, 0, 0);
      try {
        var data = g.getImageData(0, 0, cv.width, cv.height);
        hueRotate(data.data, deg);
        g.putImageData(data, 0, 0);
      } catch (e) {
        // Image illisible (page ouverte comme un fichier) : seulement le voile de couleur.
      }
      if (tint) {
        g.globalCompositeOperation = 'source-atop';
        g.globalAlpha = 0.22;
        g.fillStyle = tint;
        g.fillRect(0, 0, cv.width, cv.height);
      }
      return cv;
    } catch (e2) {
      return null;
    }
  }

  // Tourne la teinte de chaque pixel (comme le filtre CSS hue-rotate) ; les gris ne changent pas.
  function hueRotate(d, deg) {
    var a = deg * Math.PI / 180;
    var cs = Math.cos(a);
    var sn = Math.sin(a);
    var m0 = 0.213 + cs * 0.787 - sn * 0.213;
    var m1 = 0.715 - cs * 0.715 - sn * 0.715;
    var m2 = 0.072 - cs * 0.072 + sn * 0.928;
    var m3 = 0.213 - cs * 0.213 + sn * 0.143;
    var m4 = 0.715 + cs * 0.285 + sn * 0.140;
    var m5 = 0.072 - cs * 0.072 - sn * 0.283;
    var m6 = 0.213 - cs * 0.213 - sn * 0.787;
    var m7 = 0.715 - cs * 0.715 + sn * 0.715;
    var m8 = 0.072 + cs * 0.928 + sn * 0.072;
    for (var i = 0; i < d.length; i += 4) {
      if (!d[i + 3]) continue;
      var r = d[i];
      var g = d[i + 1];
      var b = d[i + 2];
      d[i] = r * m0 + g * m1 + b * m2;
      d[i + 1] = r * m3 + g * m4 + b * m5;
      d[i + 2] = r * m6 + g * m7 + b * m8;
    }
  }

  // ---------- règles, aide, niveau de l'ordinateur ----------

  // Une règle du jeu en cours (écran « Règles » de la télécommande, voir MODES.RULES) ; def si elle
  // manque (tests, vieilles pages).
  function rule(k, def) {
    var r = A.rules;
    return r && r[k] != null ? r[k] : def;
  }

  function randomPick() {
    return rule('pick', 'choix') === 'hasard';
  }

  // Le nom d'un joueur : son pseudo, sinon J1, J2…
  function playerLabel(p) {
    return X.label ? X.label(p) : 'J' + p.n;
  }

  // L'aide donnée à un joueur sur la télécommande : 0 aucune, 1 un peu, 2 beaucoup.
  function helpOf(p) {
    var h = p && X.help ? +X.help(p) || 0 : 0;
    return Math.max(0, Math.min(2, Math.round(h)));
  }

  // Le niveau de l'ordinateur (règle « cpu », ou « diff » pour les vagues et le tournoi). « normal » garde
  // les réglages du jeu tels quels ; facile : moins adroit, frappe moins fort, réagit en retard ;
  // fort (ou difficile) : plus adroit et plus fort. withHp : la vie des adversaires suit aussi.
  var LEVELS = {
    facile: { lvl: 0.45, add: 0, power: 0.75, hp: 0.8, react: 0.32 },
    fort: { lvl: 1.3, add: 0.15, power: 1.15, hp: 1.2, react: 0 }
  };
  LEVELS.difficile = LEVELS.fort;
  function botLevel(opts, level, withHp) {
    opts = opts || {};
    var k = LEVELS[level];
    if (!k) return opts;
    var lvl = opts.lvl != null ? opts.lvl : 0.5;
    opts.lvl = Math.min(0.98, lvl * k.lvl + k.add);
    opts.power = (opts.power || 1) * k.power;
    if (withHp && opts.hp) opts.hp = Math.max(1, Math.round(opts.hp * k.hp));
    if (k.react) opts.react = k.react;
    return opts;
  }

  // « Au hasard » : un combattant tiré au sort, différent de ceux déjà pris tant qu'il en reste.
  function drawPick(taken) {
    var free = [];
    for (var i = 0; i < ORDER.length; i++) if (taken.indexOf(i) < 0) free.push(i);
    var k = free.length ? pickRandom(free) : Math.floor(Math.random() * Math.max(1, ORDER.length));
    taken.push(k);
    return k;
  }

  function gridCols() {
    var n = ORDER.length;
    return n > 12 ? Math.ceil(n / 3) : Math.min(6, n);
  }

  function pickRandom(list) {
    return list[Math.floor(Math.random() * list.length)];
  }

  function make(cfg) {
    var S = {
      phase: 'choose', step: 'mode', mode: cfg.modes ? cfg.modes[0].id : 'team', modeSel: 0,
      fighters: [], shots: [], t: 0, next: null, live: false, chooseT: 0, banner: '', bannerT: 0, flash: 0, roundT: 0
    };
    var E = { S: S, cfg: cfg, PERSOS: PERSOS, ORDER: ORDER, image: image };

    // ---------- combattants ----------

    // opts : bot, team, lvl (adresse de l'ordinateur, 0 à 1), power (force des coups), react (temps de
    // réaction de l'ordinateur), scale (taille), hp, label, color.
    // Un joueur aidé (X.help) a plus de vie (+25 % par cran), encaisse moins (take) et a des vies en plus.
    // cfg.lives : vies de chacun (nombre, ou fonction (E) qui lit les règles).
    function fighter(p, id, opts) {
      opts = opts || {};
      var sc = opts.scale || 1;
      var help = opts.bot ? 0 : helpOf(p);
      var hp = Math.round((opts.hp || 100) * (1 + 0.25 * help));
      var lives = (typeof cfg.lives === 'function' ? cfg.lives(E) : cfg.lives) || 0;
      if (lives && !opts.bot) lives += help;
      // Déjà pris par un autre combattant : une autre couleur (alt 1, 2…).
      var alt = 0;
      for (var i = 0; i < S.fighters.length; i++) if (S.fighters[i].id === id) alt++;
      var f = {
        p: p, bot: !!opts.bot, id: id, team: opts.team != null ? opts.team : null,
        x: A.W / 2, y: A.H / 2, vx: 0, vy: 0, w: 0.7 * A.u * sc, h: 1.6 * A.u * sc, onGround: false, floor: null,
        scale: sc, maxHp: hp, hp: hp, pct: 0, lives: lives, maxLives: lives, out: false, score: 0,
        lvl: opts.lvl != null ? opts.lvl : 0.5, power: opts.power || 1, react: opts.react || 0,
        help: help, take: 1 - 0.2 * help, alt: alt,
        face: 1, state: 'idle', st: 0, combo: 0, comboT: 0, hitDone: [], jumps: 0, inv: 0, hold: 0, charged: false,
        shotCd: 0, wins: 0, botT: 0, botJumpT: 0, flash: 0, respawnT: 0,
        label: opts.label != null ? opts.label : opts.bot ? 'Robot' : playerLabel(p),
        color: opts.color || (opts.bot ? '#f4f4f8' : p.color)
      };
      S.fighters.push(f);
      return f;
    }

    // Un combattant de l'ordinateur, avec un personnage pas encore pris.
    function addBot(opts) {
      opts = opts || {};
      var used = S.fighters.map(function (f) { return f.id; });
      var free = ORDER.filter(function (id) { return used.indexOf(id) < 0; });
      opts.bot = true;
      return fighter(null, opts.id || pickRandom(free.length ? free : ORDER), opts);
    }

    function alive(f) {
      return !f.out && f.hp > 0;
    }

    function foes(f) {
      return S.fighters.filter(function (o) {
        return o !== f && alive(o) && (f.team == null || o.team !== f.team);
      });
    }

    function nearest(f) {
      var best = null;
      var bd = Infinity;
      foes(f).forEach(function (o) {
        var d = Math.abs(o.x - f.x) + Math.abs(o.y - f.y) * 0.5;
        if (d < bd) {
          bd = d;
          best = o;
        }
      });
      return best;
    }

    function humans() {
      return S.fighters.filter(function (f) { return !f.bot; });
    }

    // ---------- deux contre deux ----------

    // La règle « teams » (Combat, Éjection : cfg.teamRule) : seulement à quatre joueurs, sans ordinateur.
    function teamsPlanned() {
      return !!(cfg.teamRule && rule('teams', false) && S.mode !== 'bot' && A.players.length === 4);
    }

    function teamMembers(n) {
      return S.fighters.filter(function (f) { return f.team === n && !f.bot; });
    }

    function teamColor(n) {
      for (var i = 0; S.teams && i < S.teams.length; i++) if (S.teams[i].n === n) return S.teams[i].color;
      return '#ffffff';
    }

    // « L'équipe 1 (J1 + J3) »
    function teamTitle(n) {
      return 'L\'équipe ' + n + ' (' + teamMembers(n).map(function (f) { return f.label; }).join(' + ') + ')';
    }

    // Le gagnant donné à la fin de partie : toute l'équipe (team) est fêtée.
    function teamWho(n) {
      return { label: 'Équipe ' + n, color: teamColor(n), team: true, members: teamMembers(n).map(function (f) { return f.p; }) };
    }

    // Le nombre de camps parmi ces combattants : en deux contre deux, une équipe compte pour un ;
    // sinon chacun pour soi.
    function sides(list) {
      var keys = [];
      list.forEach(function (f, i) {
        var k = S.teams && f.team != null ? 'T' + f.team : 'F' + i;
        if (keys.indexOf(k) < 0) keys.push(k);
      });
      return keys.length;
    }

    // Les combattants rangés équipe par équipe (barres de vie, places de départ).
    function byTeam(list) {
      if (!S.teams) return list;
      return list.slice().sort(function (a, b) {
        return (a.team || 0) - (b.team || 0) || S.fighters.indexOf(a) - S.fighters.indexOf(b);
      });
    }

    // Les points de départ : des sols bien répartis de gauche à droite.
    function spawnPoints(n) {
      var u = A.u;
      var spots = X.spots(0.6 * u).filter(function (s) { return s.y > 2.4 * u; });
      var res = [];
      if (!spots.length) {
        for (var k = 0; k < n; k++) res.push({ x: ((k + 1) / (n + 1)) * A.W, y: A.H * 0.4 });
        return res;
      }
      spots.sort(function (a, b) { return a.x - b.x; });
      for (var i = 0; i < n; i++) {
        var t = n === 1 ? 0.5 : i / (n - 1);
        res.push(spots[Math.round((0.08 + 0.84 * t) * (spots.length - 1))]);
      }
      return res;
    }

    function randomSpot() {
      var spots = X.spots(0.6 * A.u).filter(function (s) { return s.y > 2.4 * A.u; });
      return spots.length ? pickRandom(spots) : { x: A.W * (0.2 + 0.6 * Math.random()), y: A.H * 0.4 };
    }

    function place(f, at) {
      f.x = at.x;
      f.y = at.y - 0.05 * A.u;
      f.vx = 0;
      f.vy = 0;
      f.onGround = false;
      f.floor = null;
    }

    function reset(f) {
      f.hp = f.maxHp;
      f.pct = 0;
      f.state = 'idle';
      f.st = 0;
      f.combo = 0;
      f.inv = 0;
      f.hold = 0;
      f.charged = false;
      f.respawnT = 0;
    }

    // Tout le monde remis en forme et à sa place, face à face (en deux contre deux, chaque équipe de son côté).
    function resetAll() {
      var list = byTeam(S.fighters.filter(function (f) { return !f.out; }));
      var pts = spawnPoints(list.length);
      list.forEach(function (f, i) {
        reset(f);
        place(f, pts[i]);
        f.face = i < list.length / 2 ? 1 : -1;
      });
      S.shots = [];
    }

    // Revenir dans l'arène par le haut, quelques instants intouchable.
    function respawn(f, full) {
      var at = randomSpot();
      if (full) reset(f);
      f.state = 'jump';
      f.st = 0;
      place(f, { x: at.x, y: Math.min(at.y, 2.5 * A.u) });
      f.inv = 1.5;
    }

    // ---------- phases ----------

    function banner(text, t) {
      S.banner = text;
      S.bannerT = t || 1.6;
    }

    function count(text) {
      S.phase = 'count';
      S.t = 2.4;
      S.shots = [];
      if (text) banner(text, 1.2);
    }

    // Attendre un moment puis continuer ; live : les joueurs peuvent bouger pendant l'attente.
    function after(t, fn, live) {
      S.phase = 'wait';
      S.t = t;
      S.next = fn;
      S.live = !!live;
    }

    // who : le joueur (ou { label, color }) qui gagne, false s'il n'y a pas de gagnant.
    function end(big, small, who) {
      S.phase = 'over';
      X.finish(big, small, who);
    }

    function startChoose() {
      S.phase = 'choose';
      S.step = cfg.modes ? 'mode' : 'pick';
      S.modeSel = cfg.modes && A.players.length >= 2 ? 1 : 0;
      S.mode = cfg.modes ? cfg.modes[0].id : 'team';
      S.chooseT = 25;
      S.fighters = [];
      S.shots = [];
      S.teams = null;
      A.players.forEach(function (p, i) {
        if (p.pick == null) p.pick = (i * 5) % Math.max(1, ORDER.length);
        p.ready = false;
      });
    }

    function minPlayers() {
      if (!cfg.modes) return 1;
      for (var i = 0; i < cfg.modes.length; i++) if (cfg.modes[i].id === S.mode) return cfg.modes[i].min || 1;
      return 1;
    }

    // cfg.hp : la vie de départ des joueurs (nombre, ou fonction (E) qui lit les règles ; 100 sinon).
    function startMatch() {
      S.fighters = [];
      S.teams = teamsPlanned() ? [{ n: 1, color: A.players[0].color }, { n: 2, color: A.players[1].color }] : null;
      var hp = typeof cfg.hp === 'function' ? cfg.hp(E) : cfg.hp;
      A.players.forEach(function (p, i) {
        var t = S.teams ? S.teams[i % 2] : null;
        var f = fighter(p, ORDER[p.pick] || ORDER[0], { team: t ? t.n : cfg.team ? cfg.team : null, hp: hp });
        if (t) f.teamColor = t.color;
      });
      A.round = 1;
      cfg.begin(E);
    }

    function chooseMode() {
      var lead = A.players[0];
      if (!lead) return;
      var cards = cfg.modes;
      if (A.players.length >= 3 && cfg.allAt3) {
        // À trois ou quatre, tout le monde se bat contre tout le monde.
        S.mode = cfg.allAt3;
        S.step = 'pick';
      } else {
        if (lead.tapL) {
          S.modeSel = (S.modeSel + cards.length - 1) % cards.length;
          X.Sound.play('click');
        }
        if (lead.tapR) {
          S.modeSel = (S.modeSel + 1) % cards.length;
          X.Sound.play('click');
        }
        if (lead.pressed & KEY.FIRE) {
          S.mode = cards[S.modeSel].id;
          S.step = 'pick';
          S.chooseT = 25;
          X.Sound.play('coin');
        }
      }
      A.players.forEach(function (p) {
        p.pressed = 0;
        p.ready = false;
      });
    }

    function choosePick(dt) {
      var need = minPlayers();
      if (randomPick()) {
        // Combattants au hasard : pas de grille, on part dès qu'il y a assez de joueurs.
        A.players.forEach(function (p) { p.pressed = 0; });
        if (A.players.length >= need) {
          var taken = [];
          A.players.forEach(function (p) { p.pick = drawPick(taken); });
          startMatch();
        }
        return;
      }
      // À deux, le compte à rebours attend que le joueur 2 soit là.
      if (A.players.length >= need) S.chooseT -= dt;
      var cols = gridCols();
      var n = ORDER.length;
      A.players.forEach(function (p) {
        if (!p.ready && p.pressed & (KEY.JUMP | KEY.DOWN)) {
          // Saut ou ▼ : une ligne plus bas dans la grille.
          p.pick = (p.pick + cols) % n;
          X.Sound.play('click');
          p.pressed &= ~KEY.JUMP;
        }
        if (!p.ready && p.pressed & KEY.UP) {
          // ▲ : une ligne plus haut.
          p.pick = (p.pick + n - cols % n) % n;
          X.Sound.play('click');
        }
        if (!p.ready && p.tapL) {
          p.pick = (p.pick + n - 1) % n;
          X.Sound.play('click');
        }
        if (!p.ready && p.tapR) {
          p.pick = (p.pick + 1) % n;
          X.Sound.play('click');
        }
        if (p.pressed & KEY.FIRE && !p.ready) {
          p.ready = true;
          X.Sound.play('powerup');
        } else if (p.pressed & KEY.JUMP && p.ready) {
          p.ready = false;
          X.Sound.play('click');
        }
        p.pressed = 0;
      });
      var enough = A.players.length >= need;
      var all = enough && A.players.every(function (p) { return p.ready; });
      if (all || (enough && S.chooseT <= 0)) startMatch();
    }

    // ---------- coups ----------

    function attackBox(f) {
      var u = A.u * f.scale;
      var reach = f.state === 'heavy' ? 1.25 * u : f.state === 'air' ? 1.0 * u : 0.95 * u;
      var x0 = f.x + f.face * 0.05 * u;
      var x1 = f.x + f.face * reach;
      return {
        x0: Math.min(x0, x1), x1: Math.max(x0, x1),
        y0: f.y - f.h * (f.state === 'air' ? 0.8 : 0.95), y1: f.y - f.h * (f.state === 'air' ? -0.1 : 0.2)
      };
    }

    function overlaps(b, o) {
      return b.x1 > o.x - o.w / 2 && b.x0 < o.x + o.w / 2 && b.y1 > o.y - o.h && b.y0 < o.y;
    }

    function ko(t, by) {
      t.hp = 0;
      t.state = 'ko';
      t.st = 99;
      t.vy = -9 * A.u;
      t.onGround = false;
      t.floor = null;
      t.charged = false;
      X.Sound.play('hit');
      X.Sound.play('fall');
      S.flash = 0.2;
      if (by && by.p && !cfg.noKoPoints) by.p.pts += 1;
      if (cfg.onKO) cfg.onKO(E, t, by);
      else banner('K.O. !', 1.2);
    }

    function hurt(t, dmg, dir, kx, ky, by) {
      var u = A.u;
      if (t.inv > 0 || !alive(t)) return false;
      if (by) dmg *= by.power;
      var big = dmg >= 12;
      // Un joueur aidé encaisse moins : dégâts et recul réduits (le répit après un gros coup reste).
      if (t.take < 1) {
        dmg *= t.take;
        kx *= t.take;
        ky *= t.take;
      }
      // Se protéger : sur le sol, tourné vers le coup, en reculant.
      var blocked = t.blocking && t.face === -dir;
      if (blocked) {
        dmg *= 0.2;
        kx *= 0.3;
        ky = 0;
        X.Sound.play('bonk');
        X.sparks(t.x - dir * 0.3 * u, t.y - t.h * 0.6, '#ffffff', 8);
      } else {
        X.Sound.play(big ? 'hit' : 'punch');
        X.sparks(t.x - dir * 0.2 * u, t.y - t.h * 0.6, by ? by.color : '#ffffff', big ? 20 : 10);
      }
      var boost;
      if (cfg.percent) {
        // Éjection : les coups ne font pas perdre de vie, ils font monter le pourcentage ; plus il est haut, plus on vole loin.
        t.pct += dmg;
        boost = 1 + t.pct / 45;
      } else {
        t.hp = Math.max(0, t.hp - dmg);
        boost = 1 + (t.maxHp - t.hp) / (0.9 * t.maxHp);
      }
      boost /= Math.sqrt(t.scale);
      t.vx = dir * kx * u * boost;
      if (ky) {
        t.vy = -ky * u * boost;
        t.onGround = false;
        t.floor = null;
      }
      t.flash = 0.15;
      if (!blocked) {
        t.state = 'hurt';
        t.st = big ? 0.45 : 0.22;
        if (cfg.percent) t.st += Math.min(0.5, t.pct / 400);
        // Après un gros coup, un court répit : pas d'enfermement dans les enchaînements.
        if (big) t.inv = Math.max(t.inv, 0.6);
        t.hold = 0;
        t.charged = false;
      }
      t.lastBy = by;
      if (t.hp <= 0) ko(t, by);
      return true;
    }

    function busyState(f) {
      return f.state === 'hit' || f.state === 'heavy' || f.state === 'air' || f.state === 'cast';
    }

    function startAttack(f) {
      if (f.state === 'hurt' || f.state === 'ko' || f.state === 'win') return;
      if (busyState(f)) {
        // Le coup suivant s'enchaîne s'il est demandé pendant le coup en cours.
        if (f.st < 0.12) f.queued = true;
        return;
      }
      f.hitDone = [];
      if (!f.onGround) {
        f.state = 'air';
        f.st = 0.34;
      } else {
        f.combo = f.comboT > 0 ? f.combo + 1 : 1;
        if (f.combo >= 3) {
          f.state = 'heavy';
          f.st = 0.42;
          f.combo = 0;
          f.vx = f.face * 3 * A.u;
        } else {
          f.state = 'hit';
          f.st = 0.26;
        }
      }
      f.comboT = 0.55;
      X.Sound.play('whoosh');
    }

    function shoot(f) {
      var u = A.u;
      if (f.shotCd > 0 || f.state === 'hurt' || f.state === 'ko') return;
      f.state = 'cast';
      f.st = 0.38;
      f.shotCd = 1.3;
      var meta = PERSOS[f.id];
      S.shots.push({ f: f, id: f.id, x: f.x + f.face * 0.6 * u * f.scale, y: f.y - f.h * 0.6, vx: f.face * 10 * u, life: 1.6, color: meta.color, img: !!meta.shot, big: f.scale });
      X.Sound.play('zap');
    }

    function jump(f) {
      if (f.state === 'hurt' || f.state === 'ko' || f.state === 'win') return;
      if (f.onGround) f.jumps = 0;
      if (f.jumps >= 2) return;
      f.jumps++;
      f.vy = -X.K.JUMP_V * A.u * (f.jumps === 1 ? 1 : 0.85);
      f.onGround = false;
      f.floor = null;
      X.Sound.play('jump');
    }

    // Stick vers le bas : on traverse la plateforme fine sous ses pieds ; en l'air, on plonge.
    function dive(f) {
      if (f.state === 'hurt' || f.state === 'ko' || f.state === 'win') return;
      if (WORLD.dropThrough(f)) return;
      if (!f.onGround) f.vy = Math.max(f.vy, 0.75 * X.K.JUMP_V * A.u);
    }

    // Sorti de l'arène (tombé en bas, ou envoyé dans un bord du mur en Éjection).
    function fall(f) {
      X.Sound.play(cfg.percent ? 'explode' : 'splash');
      if (cfg.onFall && cfg.onFall(E, f)) return;
      f.hp = Math.max(0, f.hp - 25 * (f.take || 1));
      if (f.hp <= 0) {
        ko(f, f.lastBy);
        f.y = A.H + 3 * A.u;
        f.vy = 0;
        return;
      }
      respawn(f, false);
    }

    // ---------- un pas de jeu pour un combattant ----------

    function step(f, dt, mask, pressed) {
      var u = A.u;
      if (f.out) return;
      f.st -= dt;
      f.inv = Math.max(0, f.inv - dt);
      f.flash = Math.max(0, f.flash - dt);
      f.shotCd = Math.max(0, f.shotCd - dt);
      f.comboT = Math.max(0, f.comboT - dt);
      var foe = nearest(f);
      var busy = busyState(f);
      if (f.state === 'ko') {
        if (f.y - f.h < A.H + u) WORLD.moveBody(A.world, f, dt, 1);
        f.vx *= Math.max(0, 1 - 3 * dt);
        return;
      }
      if (f.state === 'win') {
        WORLD.moveBody(A.world, f, dt, 1);
        f.vx = 0;
        return;
      }
      // Toujours tourné vers l'adversaire le plus proche (sauf pendant un coup ou un saut en l'air).
      if (foe && !busy && f.state !== 'hurt' && f.onGround) f.face = foe.x >= f.x ? 1 : -1;
      var dir = ((mask & KEY.RIGHT) ? 1 : 0) - ((mask & KEY.LEFT) ? 1 : 0);
      f.blocking = !!foe && f.onGround && dir !== 0 && dir === -f.face && !busy && f.state !== 'hurt';
      if (f.state === 'hurt') {
        f.vx *= Math.max(0, 1 - (f.onGround ? 6 : 1.5) * dt);
        if (f.st <= 0) f.state = 'idle';
      } else {
        if (pressed & (KEY.JUMP | KEY.UP)) jump(f);
        if (pressed & KEY.DOWN) dive(f);
        if (pressed & KEY.FIRE) startAttack(f);
        // Garder Frapper : on charge un tir, lâcher le lance.
        if (mask & KEY.FIRE) {
          f.hold += dt;
          if (f.hold >= CHARGE && !f.charged && f.shotCd <= 0) {
            f.charged = true;
            X.Sound.tone('sine', 300, 900, 0.25, 0.06);
          }
        } else {
          if (f.charged) shoot(f);
          f.hold = 0;
          f.charged = false;
        }
        busy = busyState(f);
        var speed = (f.blocking ? 2.2 : 4.8) * u;
        if (busy && f.onGround) {
          f.vx *= Math.max(0, 1 - 10 * dt);
        } else {
          var want = dir * speed;
          f.vx += (want - f.vx) * Math.min(1, dt * (f.onGround ? 14 : 5));
          if (!f.onGround && dir) f.face = dir;
        }
        if (busy) {
          // Le coup touche pendant sa partie active.
          var total = f.state === 'heavy' ? 0.42 : f.state === 'air' ? 0.34 : f.state === 'cast' ? 0.38 : 0.26;
          var elapsed = total - f.st;
          if (f.state !== 'cast' && elapsed > 0.07 && elapsed < total - 0.06) {
            var box = attackBox(f);
            foes(f).forEach(function (o) {
              if (f.hitDone.indexOf(o) >= 0 || !overlaps(box, o)) return;
              f.hitDone.push(o);
              if (f.state === 'heavy') hurt(o, 14, f.face, 7, 6, f);
              else if (f.state === 'air') hurt(o, 10, f.face, 4, 3, f);
              else hurt(o, 7, f.face, 2.2, 0, f);
            });
          }
          if (f.st <= 0) {
            f.state = 'idle';
            if (f.queued) {
              f.queued = false;
              startAttack(f);
            }
          }
        } else if (f.state !== 'hurt') {
          f.state = !f.onGround ? 'jump' : f.blocking ? 'block' : Math.abs(f.vx) > 0.6 * u ? 'walk' : 'idle';
        }
      }
      var wasAir = !f.onGround;
      var hard = Math.sqrt(f.vx * f.vx + f.vy * f.vy) > 13 * u && f.state === 'hurt';
      var ev = WORLD.moveBody(A.world, f, dt, 1);
      if (ev.landed) f.jumps = 0;
      if (ev.landed && wasAir && f.floor && f.floor.piece && f.floor.piece.mat === 'trampo') {
        f.vy = -1.2 * X.K.JUMP_V * u;
        f.onGround = false;
        f.floor = null;
        X.Sound.play('boing');
      }
      if (WORLD.inHazard(A.world, f.x, f.y - 0.1 * u) && f.inv <= 0) {
        hurt(f, 10, f.vx >= 0 ? -1 : 1, 2, 9, null);
        f.inv = 0.8;
        X.Sound.play('burn');
      }
      // Éjection : projeté très fort contre un bord du mur, on sort de l'arène.
      if (cfg.percent && hard && (f.x <= f.w / 2 + 2 || f.x >= A.W - f.w / 2 - 2 || f.y - f.h <= 2)) {
        X.sparks(f.x, f.y - f.h / 2, '#ffffff', 30);
        fall(f);
        return;
      }
      if (f.y - f.h > A.H + u) fall(f);
    }

    // Deux corps ne se superposent pas : ils se repoussent doucement.
    function pushApart() {
      var u = A.u;
      for (var i = 0; i < S.fighters.length; i++) {
        for (var k = i + 1; k < S.fighters.length; k++) {
          var a = S.fighters[i];
          var b = S.fighters[k];
          if (!alive(a) || !alive(b) || Math.abs(a.y - b.y) > Math.min(a.h, b.h) * 0.8) continue;
          var dx = b.x - a.x;
          var min = 0.55 * u * (a.scale + b.scale) / 2;
          if (Math.abs(dx) >= min) continue;
          var side = dx === 0 ? (i % 2 ? -1 : 1) : dx > 0 ? 1 : -1;
          var push = (min - Math.abs(dx)) / 2;
          a.x = Math.max(a.w / 2, Math.min(A.W - a.w / 2, a.x - side * push));
          b.x = Math.max(b.w / 2, Math.min(A.W - b.w / 2, b.x + side * push));
        }
      }
    }

    // L'ordinateur : il s'approche, frappe, saute et se protège ; lvl règle son adresse.
    // cfg.botTarget peut lui donner un endroit où aller (la couronne du Roi de la colline).
    // react (ordinateur facile) : il ne décide qu'une fois de temps en temps et garde sa direction entre-temps.
    function botMask(f, dt) {
      if (!(f.react > 0)) return botThink(f, dt);
      f.botWait = (f.botWait || 0) + dt;
      f.botNext = (f.botNext || 0) - dt;
      if (f.botNext > 0) return { m: f.botM || 0, pressed: 0 };
      f.botNext = f.react * (0.6 + 0.8 * Math.random());
      var b = botThink(f, f.botWait);
      f.botWait = 0;
      f.botM = b.m;
      return b;
    }

    function botThink(f, dt) {
      var u = A.u;
      var foe = nearest(f);
      var goal = cfg.botTarget ? cfg.botTarget(E, f) : null;
      var m = 0;
      var pressed = 0;
      f.botT -= dt;
      f.botJumpT -= dt;
      var lvl = f.lvl;
      var dx = foe ? foe.x - f.x : 0;
      var dy = foe ? foe.y - f.y : 0;
      var reach = 1.1 * u * f.scale;
      var far = !foe || Math.abs(dx) > reach;
      if (goal && (!foe || Math.abs(dx) > 2.5 * u)) {
        // Aller à l'endroit voulu tant que personne n'est tout près.
        var gx = goal.x - f.x;
        if (Math.abs(gx) > 0.3 * u) m |= gx > 0 ? KEY.RIGHT : KEY.LEFT;
        if (f.botJumpT <= 0 && f.onGround && (goal.y < f.y - 1.0 * u || (Math.abs(gx) > 0.5 * u && Math.abs(f.vx) < 0.3 * u))) {
          pressed |= KEY.JUMP;
          f.botJumpT = 0.9;
        }
        return { m: m, pressed: pressed };
      }
      if (!foe) return { m: 0, pressed: 0 };
      if (far) m |= dx > 0 ? KEY.RIGHT : KEY.LEFT;
      else if (busyState(foe) && f.guard) m |= dx > 0 ? KEY.LEFT : KEY.RIGHT;
      // Il décide de temps en temps s'il se protège des prochains coups.
      if (Math.random() < dt * 2) f.guard = Math.random() < 0.2 + 0.45 * lvl;
      if (f.botJumpT <= 0 && (dy < -1.2 * u || (far && Math.abs(f.vx) < 0.3 * u && f.onGround))) {
        pressed |= KEY.JUMP;
        f.botJumpT = 0.9;
      }
      if (!far && Math.abs(dy) < 1.2 * u * f.scale && f.botT <= 0) {
        pressed |= KEY.FIRE;
        f.botT = (0.2 + Math.random() * 0.35) * (1.6 - lvl);
      }
      if (Math.abs(dx) > 4 * u && f.shotCd <= 0 && Math.random() < dt * (0.3 + 0.6 * lvl)) {
        f.hold = CHARGE;
        f.charged = true;
      }
      return { m: m, pressed: pressed };
    }

    function updateShots(dt) {
      var u = A.u;
      for (var i = S.shots.length - 1; i >= 0; i--) {
        var s = S.shots[i];
        s.x += s.vx * dt;
        s.life -= dt;
        var gone = s.life <= 0 || s.x < -u || s.x > A.W + u || WORLD.insideSolid(A.world, s.x, s.y);
        var targets = foes(s.f);
        for (var j = 0; j < targets.length && !gone; j++) {
          var o = targets[j];
          if (Math.abs(o.x - s.x) < o.w / 2 + 0.2 * u && s.y > o.y - o.h && s.y < o.y) {
            hurt(o, 12, s.vx > 0 ? 1 : -1, 4, 4, s.f);
            gone = true;
          }
        }
        if (gone) {
          X.sparks(s.x, s.y, s.color, 10);
          S.shots.splice(i, 1);
        }
      }
    }

    // ---------- la boucle ----------

    function update(A, dt) {
      if (!dt) return;
      var i;
      S.bannerT = Math.max(0, S.bannerT - dt);
      S.flash = Math.max(0, S.flash - dt);
      // Les touches ◀ ▶ qui viennent d'être enfoncées (pour les choix).
      A.players.forEach(function (p) {
        var now = p.mask;
        p.tapL = (now & KEY.LEFT) && !((p.cPrev || 0) & KEY.LEFT);
        p.tapR = (now & KEY.RIGHT) && !((p.cPrev || 0) & KEY.RIGHT);
        p.cPrev = now;
      });
      if (S.phase === 'choose') {
        if (S.step === 'mode') chooseMode();
        else choosePick(dt);
        return;
      }
      if (S.phase === 'over') return;
      // Un pseudo changé en cours de partie s'affiche tout de suite.
      for (i = 0; i < S.fighters.length; i++) {
        if (S.fighters[i].p && !S.fighters[i].bot) S.fighters[i].label = playerLabel(S.fighters[i].p);
      }
      var fighting = S.phase === 'fight' || (S.phase === 'wait' && S.live);
      var n = Math.max(1, Math.ceil(dt / 0.012));
      for (var k = 0; k < n; k++) {
        for (i = 0; i < S.fighters.length; i++) {
          var f = S.fighters[i];
          var m = 0;
          var pressed = 0;
          if (fighting && f.state !== 'win') {
            if (f.bot) {
              var b = botMask(f, dt / n);
              m = b.m;
              pressed = b.pressed;
            } else if (f.p) {
              m = f.p.mask;
              pressed = k === 0 ? f.p.pressed || 0 : 0;
            }
          }
          step(f, dt / n, m, pressed);
        }
      }
      A.players.forEach(function (p) { p.pressed = 0; });
      pushApart();
      updateShots(dt);
      if (cfg.tick) cfg.tick(E, dt);
      if (S.phase === 'count') {
        S.t -= dt;
        if (S.t <= 0) {
          S.phase = 'fight';
          banner(cfg.goText || 'Combattez !', 0.9);
          X.Sound.play('whistle');
        }
      } else if (S.phase === 'fight') {
        S.roundT -= dt;
        cfg.rules(E, dt);
      } else if (S.phase === 'wait') {
        S.t -= dt;
        if (S.t <= 0) {
          var next = S.next;
          S.next = null;
          S.live = false;
          if (next) next();
        }
      }
    }

    // ---------- dessin ----------

    // L'arène : un ciel de nuit, une grande lune, et les meubles en plateformes lumineuses.
    function drawStage(c, u) {
      var sky = cfg.sky || ['#140f2e', '#3b2a7a', '#ff7a59'];
      if (root.ART) {
        // Le ciel peint (étoiles, lune, montagnes, colonnes d'un vieux temple), puis les meubles
        // en vraies plateformes de pierre, d'herbe ou de glace selon l'arène, liseré lumineux en plus.
        root.ART.backdrop(c, A, 'arene', { key: A.id, sky: sky, moon: cfg.moon });
        X.drawShapes(c, { art: cfg.art || 'pave', key: 'arene' });
        drawRims(c, u);
        return;
      }
      var g = c.createLinearGradient(0, 0, 0, A.H);
      g.addColorStop(0, sky[0]);
      g.addColorStop(0.65, sky[1]);
      g.addColorStop(1, sky[2]);
      c.fillStyle = g;
      c.fillRect(0, 0, A.W, A.H);
      c.fillStyle = 'rgba(255,255,255,0.7)';
      for (var i = 0; i < 40; i++) {
        var sx = (i * 197.3) % A.W;
        var sy = (i * 71.9) % (A.H * 0.55);
        c.globalAlpha = 0.3 + 0.3 * (1 + Math.sin(A.t * 2 + i));
        c.fillRect(sx, sy, 2, 2);
      }
      c.globalAlpha = 1;
      c.fillStyle = cfg.moon || '#fff4c2';
      c.beginPath();
      c.arc(A.W * 0.8, A.H * 0.22, 1.1 * u, 0, Math.PI * 2);
      c.fill();
      c.globalAlpha = 0.15;
      c.beginPath();
      c.arc(A.W * 0.8, A.H * 0.22, 1.8 * u, 0, Math.PI * 2);
      c.fill();
      c.globalAlpha = 1;
      X.drawShapes(c, {
        fill: function (pc) { return WORLD.HAZARD[pc.mat] ? 'rgba(255,90,40,0.85)' : pc.mat === 'trampo' ? '#ff4a4a' : '#2a2050'; },
        stroke: cfg.edge || '#5ff2ff', width: 0.08 * u, glow: 12
      });
    }

    // Un liseré lumineux à la couleur de l'arène, seulement sur le dessus des plateformes
    // (là où l'on se bat), pas autour de l'eau ni du sol de secours.
    function drawRims(c, u) {
      var w = A.world;
      if (!w) return;
      c.save();
      c.strokeStyle = cfg.edge || '#5ff2ff';
      c.shadowColor = c.strokeStyle;
      c.shadowBlur = 10;
      c.lineWidth = Math.max(1.5, 0.045 * u);
      c.lineCap = 'round';
      c.lineJoin = 'round';
      c.globalAlpha = 0.8;
      for (var i = 0; i < w.pieces.length; i++) {
        var pc = w.pieces[i];
        if (pc.id === '__sol' || WORLD.HAZARD[pc.mat] || pc.gone) continue;
        for (var k = 0; k < pc.tops.length; k++) {
          var ch = pc.tops[k];
          if (ch.length < 2) continue;
          c.beginPath();
          c.moveTo(ch[0][0], ch[0][1] + 0.02 * u);
          for (var j = 1; j < ch.length; j++) c.lineTo(ch[j][0], ch[j][1] + 0.02 * u);
          c.stroke();
        }
      }
      c.restore();
    }

    function frameFor(f) {
      var r = PERSOS[f.id].roles;
      switch (f.state) {
        case 'walk': return r.walk[Math.floor(A.t * 8) % r.walk.length];
        case 'jump': return r.jump;
        case 'hit': return r.hit;
        case 'heavy': return r.heavy;
        case 'air': return r.heavy;
        case 'cast': return r.cast;
        case 'hurt': return r.hurt;
        case 'ko': return r.hurt;
        case 'win': return r.win;
        case 'block': return r.block != null ? r.block : r.idle;
        default: return r.idle;
      }
    }

    // alt, tint : les autres couleurs d'un personnage pris deux fois (voir sheet).
    function drawSprite(c, id, frame, x, y, height, face, alpha, alt, tint) {
      var meta = PERSOS[id];
      var im = sheet(id, alt, tint);
      var k = height / meta.height;
      c.save();
      if (alpha != null) c.globalAlpha = alpha;
      c.translate(x, y);
      c.scale(face * k, k);
      if (im) {
        c.imageSmoothingEnabled = false;
        c.drawImage(im, frame * meta.fw, 0, meta.fw, meta.fh, -meta.footX, -meta.footY, meta.fw, meta.fh);
      } else {
        c.fillStyle = meta.color;
        c.fillRect(-meta.height * 0.2, -meta.height, meta.height * 0.4, meta.height);
      }
      c.restore();
    }

    function drawFighter(c, f, u) {
      var meta = PERSOS[f.id];
      if (!meta || f.out) return;
      if (f.inv > 0 && f.state !== 'ko' && Math.floor(f.inv * FX.hz(6) * 2) % 2) return;
      var scale = (2.2 * u * f.scale) / meta.height;
      var im = sheet(f.id, f.alt, f.color);
      var bob = f.state === 'idle' ? Math.sin(A.t * 4 + f.x) * 0.03 * u : 0;
      if (f.onGround) {
        c.fillStyle = 'rgba(0,0,0,0.3)';
        c.beginPath();
        c.ellipse(f.x, f.y, 0.45 * u * f.scale, 0.1 * u, 0, 0, Math.PI * 2);
        c.fill();
        if (f.teamColor && f.state !== 'ko') {
          // Deux contre deux : un anneau à la couleur de l'équipe sous les pieds.
          c.strokeStyle = f.teamColor;
          c.lineWidth = 0.07 * u;
          c.beginPath();
          c.ellipse(f.x, f.y, 0.58 * u * f.scale, 0.16 * u, 0, 0, Math.PI * 2);
          c.stroke();
        }
      }
      c.save();
      c.translate(f.x, f.y + bob);
      if (f.state === 'ko' && f.onGround) c.rotate(-f.face * Math.PI / 2 * 0.9);
      c.scale(f.face * scale, scale);
      if (im) {
        var idx = frameFor(f);
        c.imageSmoothingEnabled = false;
        c.drawImage(im, idx * meta.fw, 0, meta.fw, meta.fh, -meta.footX, -meta.footY, meta.fw, meta.fh);
        if (f.flash > 0) {
          c.globalCompositeOperation = 'lighter';
          c.globalAlpha = 0.6;
          c.drawImage(im, idx * meta.fw, 0, meta.fw, meta.fh, -meta.footX, -meta.footY, meta.fw, meta.fh);
        }
      } else {
        c.fillStyle = f.alt ? f.color : meta.color;
        c.fillRect(-meta.height * 0.2, -meta.height, meta.height * 0.4, meta.height);
      }
      c.restore();
      // La protection : un bouclier de lumière devant soi.
      if (f.state === 'block') {
        c.save();
        c.strokeStyle = 'rgba(95,242,255,0.8)';
        c.lineWidth = 0.08 * u;
        c.beginPath();
        var a0 = f.face < 0 ? Math.PI : 0;
        c.arc(f.x + f.face * 0.2 * u, f.y - f.h * 0.55, 0.85 * u * f.scale, a0 - Math.PI / 2.6, a0 + Math.PI / 2.6);
        c.stroke();
        c.restore();
      }
      if (f.charged) {
        c.save();
        c.globalAlpha = 0.5 + 0.3 * Math.sin(A.t * FX.hz(4) * 6.283);
        c.fillStyle = meta.color;
        c.beginPath();
        c.arc(f.x + f.face * 0.55 * u * f.scale, f.y - f.h * 0.6, 0.22 * u, 0, Math.PI * 2);
        c.fill();
        c.restore();
      }
      if (f.label) {
        var ly = f.y - 2.45 * u * f.scale;
        X.text(c, f.label, f.x, ly, 0.28 * u, 'center', f.color);
        if (f.teamColor) {
          // Et un trait à la couleur de l'équipe sous le nom.
          c.fillStyle = f.teamColor;
          c.fillRect(f.x - 0.3 * u, ly + 0.2 * u, 0.6 * u, 0.07 * u);
        }
      }
      if (cfg.drawOver) cfg.drawOver(E, c, f, u);
    }

    function drawShot(c, s, u) {
      var im = s.img ? image(s.id + '-tir') : null;
      var big = s.big || 1;
      c.save();
      c.translate(s.x, s.y);
      if (s.vx < 0) c.scale(-1, 1);
      if (im) {
        var k = (0.7 * u * big) / Math.max(im.width, im.height);
        c.imageSmoothingEnabled = false;
        c.drawImage(im, -im.width * k / 2, -im.height * k / 2, im.width * k, im.height * k);
      } else {
        c.shadowColor = s.color;
        c.shadowBlur = 16;
        c.fillStyle = s.color;
        c.beginPath();
        c.arc(0, 0, 0.22 * u * big, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = '#ffffff';
        c.beginPath();
        c.arc(0.05 * u, 0, 0.1 * u * big, 0, Math.PI * 2);
        c.fill();
        c.globalAlpha = 0.4;
        c.fillStyle = s.color;
        c.beginPath();
        c.arc(-0.3 * u, 0, 0.14 * u, 0, Math.PI * 2);
        c.arc(-0.55 * u, 0, 0.08 * u, 0, Math.PI * 2);
        c.fill();
      }
      c.restore();
    }

    // Les barres de vie en haut, façon borne de combat. opts : wins (manches à gagner), timer, list (combattants montrés).
    // En deux contre deux, rangées par équipe, avec un cadre à la couleur de l'équipe ; 🛟 : joueur aidé.
    function drawBars(c, u, opts) {
      opts = opts || {};
      var list = byTeam(opts.list || S.fighters);
      var n = list.length;
      if (!n) return;
      var top = opts.top || 1.0 * u;
      var gap = 1.6 * u;
      var w = Math.min(5.5 * u, (A.W - gap - 0.8 * u) / n - 0.3 * u);
      var total = n * w + (n - 1) * 0.3 * u + (n === 2 ? gap - 0.3 * u : 0);
      var x = A.W / 2 - total / 2;
      for (var i = 0; i < n; i++) {
        var f = list[i];
        var right = n === 2 && i === 1;
        if (right) x += gap - 0.3 * u;
        c.globalAlpha = f.out ? 0.35 : 1;
        c.fillStyle = 'rgba(0,0,0,0.55)';
        c.fillRect(x - 0.06 * u, top - 0.06 * u, w + 0.12 * u, 0.42 * u);
        if (f.teamColor) {
          c.strokeStyle = f.teamColor;
          c.lineWidth = 0.07 * u;
          c.strokeRect(x - 0.06 * u, top - 0.06 * u, w + 0.12 * u, 0.42 * u);
        }
        var frac = Math.max(0, f.hp / f.maxHp);
        c.fillStyle = frac > 0.5 ? '#2fd16a' : frac > 0.25 ? '#ffd426' : '#ff4a4a';
        if (right) c.fillRect(x + w * (1 - frac), top, w * frac, 0.3 * u);
        else c.fillRect(x, top, w * frac, 0.3 * u);
        var name = (f.label ? f.label + (f.help ? ' 🛟' : '') + ' · ' : '') + PERSOS[f.id].label;
        X.text(c, name, right ? x + w : x, top + 0.62 * u, 0.26 * u, right ? 'right' : 'left', f.color);
        // Les points sous la barre : manches gagnées, ou vies qui restent.
        var dots = opts.wins ? opts.wins : opts.lives ? f.maxLives || 3 : 0;
        for (var k = 0; k < dots; k++) {
          var on = opts.wins ? k < f.wins : k < f.lives;
          var cx = right ? x + w - 0.2 * u - k * 0.35 * u : x + 0.2 * u + k * 0.35 * u;
          c.fillStyle = on ? (opts.wins ? '#ffd426' : '#ff4a6a') : 'rgba(255,255,255,0.25)';
          c.beginPath();
          c.arc(cx, top + 1.0 * u, 0.12 * u, 0, Math.PI * 2);
          c.fill();
        }
        c.globalAlpha = 1;
        x += w + 0.3 * u;
      }
      if (opts.timer && (S.phase === 'fight' || S.phase === 'count')) {
        X.text(c, String(Math.ceil(Math.max(0, S.roundT))), A.W / 2, top + 0.15 * u, 0.5 * u, 'center', S.roundT < 10 ? '#ff8a8a' : '#ffffff', true);
      }
      if (opts.caption) X.text(c, opts.caption, A.W / 2, top + 0.7 * u, 0.22 * u, 'center', '#fff4c2');
    }

    // Le choix du mode : de grandes cartes, celle choisie est allumée.
    function drawMode(c, u) {
      var cards = cfg.modes;
      var nb = cards.length;
      var w = Math.min(5.2 * u, (A.W * 0.8) / nb - 0.6 * u);
      var h = 2.6 * u;
      var y = A.H * 0.42 - h / 2;
      X.text(c, cfg.modeTitle || 'Contre qui veux-tu te battre ?', A.W / 2, y - 0.9 * u, 0.55 * u, 'center', '#ffffff', true);
      var x0 = A.W / 2 - (nb * w + (nb - 1) * 0.6 * u) / 2;
      for (var i = 0; i < nb; i++) {
        var x = x0 + i * (w + 0.6 * u);
        var on = S.modeSel === i;
        c.save();
        c.fillStyle = on ? 'rgba(95,242,255,0.18)' : 'rgba(255,255,255,0.06)';
        c.fillRect(x, y, w, h);
        c.strokeStyle = on ? '#5ff2ff' : 'rgba(255,255,255,0.25)';
        c.lineWidth = (on ? 0.1 : 0.04) * u;
        if (on) {
          c.shadowColor = '#5ff2ff';
          c.shadowBlur = 20;
        }
        c.strokeRect(x, y, w, h);
        c.restore();
        X.text(c, cards[i].icon, x + w / 2, y + 0.75 * u, 0.8 * u, 'center', '#ffffff');
        X.text(c, cards[i].title, x + w / 2, y + 1.6 * u, Math.min(0.42 * u, w / (cards[i].title.length * 0.58)), 'center', on ? '#ffd426' : '#ffffff', true);
        X.text(c, cards[i].sub, x + w / 2, y + 2.2 * u, Math.min(0.26 * u, w / (cards[i].sub.length * 0.5)), 'center', '#fff4c2');
      }
      var lead = A.players[0];
      X.text(c, lead ? playerLabel(lead) + ' : ◀ ▶ pour choisir, Frapper pour valider' : 'Prends une manette pour jouer', A.W / 2, y + h + 0.7 * u, 0.32 * u, 'center', '#fff4c2');
    }

    // L'écran de choix : tous les personnages en vignettes, un cadre par joueur.
    function drawChoose(c, u) {
      c.fillStyle = 'rgba(10,8,30,0.55)';
      c.fillRect(0, 0, A.W, A.H);
      if (S.step === 'mode') {
        drawMode(c, u);
        return;
      }
      var n = ORDER.length;
      var cols = gridCols();
      var rows = Math.ceil(n / cols);
      var cell = Math.min(2.2 * u, (A.W * 0.9) / cols, (A.H * 0.6) / rows);
      var x0 = A.W / 2 - (cols * cell) / 2;
      var y0 = A.H * 0.24;
      var hasard = randomPick();
      X.text(c, hasard ? 'Combattants tirés au hasard' : 'Choisis ton combattant', A.W / 2, y0 - 0.95 * u, 0.6 * u, 'center', '#ffffff', true);
      var sub = cfg.pickSub ? cfg.pickSub(E) : '';
      if (sub) X.text(c, sub, A.W / 2, y0 - 0.35 * u, 0.3 * u, 'center', '#5ff2ff');
      for (var i = 0; i < n; i++) {
        var id = ORDER[i];
        var meta = PERSOS[id];
        var cx = x0 + (i % cols) * cell;
        var cy = y0 + Math.floor(i / cols) * cell;
        c.fillStyle = 'rgba(255,255,255,0.08)';
        c.fillRect(cx + 0.06 * u, cy + 0.06 * u, cell - 0.12 * u, cell - 0.12 * u);
        drawSprite(c, id, meta.roles.idle, cx + cell / 2, cy + cell * 0.9, cell * 0.78, 1);
        X.text(c, meta.label, cx + cell / 2, cy + cell * 0.95, Math.min(0.22 * u, cell / (meta.label.length * 0.6)), 'center', '#ffffff');
      }
      // Les cadres des joueurs (décalés s'ils choisissent le même) ; pas de cadre au hasard.
      if (hasard) {
        var who = !A.players.length ? 'Prends une manette pour jouer' :
          'Joueur ' + (A.players.length + 1) + ' : prends une deuxième manette et appuie sur un bouton';
        X.text(c, who, A.W / 2, y0 + rows * cell + 0.5 * u, 0.3 * u, 'center', '#fff4c2');
        return;
      }
      A.players.forEach(function (p, j) {
        var k = p.pick || 0;
        var cx = x0 + (k % cols) * cell;
        var cy = y0 + Math.floor(k / cols) * cell;
        var inset = 0.04 * u + j * 0.07 * u;
        c.save();
        c.strokeStyle = p.color;
        c.lineWidth = 0.08 * u;
        if (p.ready) {
          c.shadowColor = p.color;
          c.shadowBlur = 18;
        }
        c.strokeRect(cx + inset, cy + inset, cell - inset * 2, cell - inset * 2);
        c.restore();
        X.text(c, playerLabel(p) + (p.ready ? ' ✓' : ''), cx + 0.3 * u + j * 0.05 * u, cy + 0.3 * u + j * 0.3 * u, 0.26 * u, 'left', p.color);
      });
      var waiting = A.players.filter(function (p) { return !p.ready; }).length;
      var need = minPlayers();
      var msg = !A.players.length ? 'Prends une manette pour jouer' :
        A.players.length < need ? 'Joueur ' + (A.players.length + 1) + ' : prends une deuxième manette et appuie sur un bouton' :
        waiting ? '◀ ▶ pour choisir, Saut pour changer de ligne, Frapper pour valider · départ dans ' + Math.ceil(Math.max(0, S.chooseT)) + ' s' : 'C\'est parti !';
      X.text(c, msg, A.W / 2, y0 + rows * cell + 0.5 * u, 0.3 * u, 'center', '#fff4c2');
    }

    // ---------- le petit jeu ----------

    // Ce que le jeu donne à ARCADE.add ; extra complète ou remplace.
    function spec(extra) {
      var g = {
        state: S, // pour les tests
        duration: 0,
        start: function () {
          preload();
          A.round = 1;
          if (cfg.start) cfg.start(E);
          startChoose();
        },
        join: function (A, p) {
          p.pick = (A.players.indexOf(p) * 5) % Math.max(1, ORDER.length);
          if (randomPick()) p.pick = drawPick(S.fighters.map(function (f) { return ORDER.indexOf(f.id); }));
          p.ready = false;
          // Arrivé en plein combat d'équipe : il entre dans l'arène.
          if (S.phase !== 'choose' && S.phase !== 'over' && cfg.team) {
            var f = fighter(p, ORDER[p.pick], { team: cfg.team });
            respawn(f, true);
          }
        },
        leave: function (A, p) {
          S.fighters = S.fighters.filter(function (f) { return f.p !== p; });
          if (S.phase !== 'choose' && !humans().length) startChoose();
        },
        press: function (A, p, bit) {
          p.pressed = (p.pressed || 0) | bit;
        },
        // Le stick dans tous les sens : ▲ saute (ou monte d'une ligne dans la grille des combattants),
        // ▼ descend à travers une plateforme fine, ou plonge en l'air.
        dirs: true,
        up: function (A, p) {
          p.pressed = (p.pressed || 0) | KEY.UP;
        },
        down: function (A, p) {
          p.pressed = (p.pressed || 0) | KEY.DOWN;
        },
        update: update,
        draw: function (c, A, u) {
          drawStage(c, u);
          if (S.phase === 'choose') return;
          if (cfg.drawUnder) cfg.drawUnder(E, c, u);
          for (var i = 0; i < S.shots.length; i++) drawShot(c, S.shots[i], u);
          for (i = 0; i < S.fighters.length; i++) drawFighter(c, S.fighters[i], u);
        },
        drawTop: function (c, A, u) {
          if (S.phase === 'choose') {
            drawChoose(c, u);
            return;
          }
          if (cfg.drawHud) cfg.drawHud(E, c, u);
          else drawBars(c, u);
          if (S.bannerT > 0) {
            c.globalAlpha = Math.min(1, S.bannerT / 0.25);
            X.text(c, S.banner, A.W / 2, A.H * 0.42, Math.min(0.95 * u, A.W / (S.banner.length * 0.75)), 'center', '#ffffff', true);
            c.globalAlpha = 1;
          }
          if (S.phase === 'count' && S.bannerT <= 0) X.text(c, String(Math.ceil(S.t)), A.W / 2, A.H * 0.42, 1.3 * u, 'center', '#ffd426', true);
          if (S.flash > 0) {
            c.fillStyle = 'rgba(255,255,255,' + FX.flash(S.flash * 1.6).toFixed(2) + ')';
            c.fillRect(0, 0, A.W, A.H);
          }
        },
        hudLine: function () {
          return '';
        },
        padMsg: function () {
          if (S.phase === 'choose' && S.step === 'mode') return '◀ ▶ pour choisir, Frapper pour valider.';
          if (S.phase === 'choose' && randomPick()) return 'Les combattants sont tirés au hasard.';
          if (S.phase === 'choose') return '◀ ▶ pour choisir ton combattant, Saut pour descendre d\'une ligne, Frapper pour valider.';
          return cfg.fightMsg || 'Frapper (3 fois de suite pour envoyer loin), garde-le appuyé puis lâche pour tirer. Recule pour te protéger.';
        }
      };
      for (var k in extra) if (Object.prototype.hasOwnProperty.call(extra, k)) g[k] = extra[k];
      return g;
    }

    E.fighter = fighter;
    E.addBot = addBot;
    E.alive = alive;
    E.foes = foes;
    E.humans = humans;
    E.spawnPoints = spawnPoints;
    E.randomSpot = randomSpot;
    E.place = place;
    E.reset = reset;
    E.resetAll = resetAll;
    E.respawn = respawn;
    E.banner = banner;
    E.count = count;
    E.after = after;
    E.end = end;
    E.hurt = hurt;
    E.ko = ko;
    E.drawBars = drawBars;
    E.drawSprite = drawSprite;
    E.spec = spec;
    E.rule = rule;
    E.botLevel = botLevel;
    E.playerLabel = playerLabel;
    E.teamsPlanned = teamsPlanned;
    E.teamMembers = teamMembers;
    E.teamColor = teamColor;
    E.teamTitle = teamTitle;
    E.teamWho = teamWho;
    E.sides = sides;
    E.byTeam = byTeam;
    return E;
  }

  root.COMBAT_MOTEUR = { make: make, DUEL: DUEL, PERSOS: PERSOS, ORDER: ORDER, image: image, pick: pickRandom, rule: rule, botLevel: botLevel };
})(this);
