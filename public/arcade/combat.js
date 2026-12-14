// Petit jeu « Combat » : deux combattants (jusqu'à quatre) s'affrontent sur les meubles de la pièce,
// qui servent d'arène. Chacun choisit d'abord son personnage (◀ ▶ puis Frapper). Ensuite : ◀ ▶ pour
// bouger, Saut (deux fois en l'air), Frapper (trois coups enchaînés : le troisième envoie loin),
// garder Frapper appuyé puis lâcher pour tirer, reculer pour se protéger. Tomber hors du mur coûte
// de la vie. Le premier à deux manches gagne. Seul, on se bat contre l'ordinateur.
// Les personnages viennent de public/arcade/combat (bandes de poses, voir persos.js). Écrit en ES5.
(function (root) {
  'use strict';

  var ARCADE = root.ARCADE;
  if (!ARCADE) return;
  var X = ARCADE.kit;
  var A = X.A;
  var WORLD = X.WORLD;
  var PERSOS = root.COMBAT_PERSOS || {};
  var ORDER = root.COMBAT_ORDER || [];

  var KEY = X.KEY;
  var WINS = 2; // manches pour gagner le combat
  var ROUND_TIME = 60;
  var CHARGE = 0.45; // garder Frapper appuyé si longtemps prépare un tir
  // step : 'mode' (contre l'ordinateur ou contre un joueur 2) puis 'pick' (le choix des combattants).
  var S = { phase: 'choose', step: 'mode', mode: 'bot', modeSel: 0, fighters: [], shots: [], t: 0, chooseT: 0, banner: '', bannerT: 0, roundT: 0, endT: 0, flash: 0 };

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

  // ---------- combattants ----------

  function bodyW() {
    return 0.7 * A.u;
  }
  function bodyH() {
    return 1.6 * A.u;
  }

  function newFighter(p, id, bot) {
    return {
      p: p, bot: !!bot, id: id, x: A.W / 2, y: A.H / 2, vx: 0, vy: 0, w: bodyW(), h: bodyH(), onGround: false, floor: null,
      face: 1, hp: 100, state: 'idle', st: 0, combo: 0, comboT: 0, hitDone: [], jumps: 0, inv: 0, hold: 0, charged: false,
      shotCd: 0, wins: 0, botT: 0, botJumpT: 0, flash: 0, label: bot ? 'Robot' : 'J' + p.n, color: bot ? '#f4f4f8' : p.color
    };
  }

  function fighterOf(p) {
    for (var i = 0; i < S.fighters.length; i++) if (S.fighters[i].p === p) return S.fighters[i];
    return null;
  }

  function enemies(f) {
    return S.fighters.filter(function (o) { return o !== f && o.hp > 0; });
  }

  function nearest(f) {
    var best = null;
    var bd = Infinity;
    enemies(f).forEach(function (o) {
      var d = Math.abs(o.x - f.x) + Math.abs(o.y - f.y) * 0.5;
      if (d < bd) {
        bd = d;
        best = o;
      }
    });
    return best;
  }

  // Les points de départ : des sols bien répartis de gauche à droite.
  function spawnPoints(n) {
    var u = A.u;
    var spots = X.spots(0.6 * u).filter(function (s) { return s.y > 2.4 * u; });
    if (!spots.length) {
      var out = [];
      for (var k = 0; k < n; k++) out.push({ x: ((k + 1) / (n + 1)) * A.W, y: A.H * 0.4 });
      return out;
    }
    spots.sort(function (a, b) { return a.x - b.x; });
    var res = [];
    for (var i = 0; i < n; i++) {
      var t = n === 1 ? 0.5 : i / (n - 1);
      // Pas tout à fait aux bords : on garde un peu de recul.
      var idx = Math.round((0.08 + 0.84 * t) * (spots.length - 1));
      res.push(spots[idx]);
    }
    return res;
  }

  function place(f, at) {
    f.x = at.x;
    f.y = at.y - 0.05 * A.u;
    f.vx = 0;
    f.vy = 0;
    f.onGround = false;
    f.floor = null;
  }

  // ---------- phases ----------

  function startChoose() {
    S.phase = 'choose';
    S.step = 'mode';
    S.modeSel = A.players.length >= 2 ? 1 : 0;
    S.chooseT = 25;
    S.fighters = [];
    S.shots = [];
    A.players.forEach(function (p, i) {
      if (p.pick == null) p.pick = (i * 5) % Math.max(1, ORDER.length);
      p.ready = false;
      p.wins = 0;
    });
  }

  function startMatch() {
    S.fighters = A.players.map(function (p) { return newFighter(p, ORDER[p.pick] || ORDER[0], false); });
    if (S.mode === 'bot') {
      // Contre l'ordinateur : il prend un autre personnage au hasard.
      var mine = S.fighters[0].id;
      var others = ORDER.filter(function (id) { return id !== mine; });
      S.fighters.push(newFighter(null, others[Math.floor(Math.random() * others.length)] || mine, true));
    }
    A.round = 1;
    startRound();
  }

  function startRound() {
    var pts = spawnPoints(S.fighters.length);
    S.fighters.forEach(function (f, i) {
      f.hp = 100;
      f.state = 'idle';
      f.st = 0;
      f.combo = 0;
      f.inv = 0;
      f.hold = 0;
      f.charged = false;
      place(f, pts[i]);
      f.face = i < S.fighters.length / 2 ? 1 : -1;
    });
    S.shots = [];
    S.phase = 'count';
    S.t = 2.4;
    S.roundT = ROUND_TIME;
    banner('Manche ' + A.round, 1.2);
  }

  function banner(text, t) {
    S.banner = text;
    S.bannerT = t;
  }

  function endRound() {
    var alive = S.fighters.filter(function (f) { return f.hp > 0; });
    var winner = null;
    if (alive.length === 1) winner = alive[0];
    else if (alive.length > 1) {
      // Temps écoulé : le plus en forme gagne la manche.
      alive.sort(function (a, b) { return b.hp - a.hp; });
      if (alive[0].hp > alive[1].hp) winner = alive[0];
    }
    S.phase = 'roundEnd';
    S.t = 2.6;
    S.winner = winner;
    if (winner) {
      winner.wins++;
      winner.state = 'win';
      winner.st = 0;
      if (winner.p) winner.p.pts += 1;
      banner((winner.bot ? 'Le robot' : winner.label + ' (' + PERSOS[winner.id].label + ')') + ' gagne la manche !', 2.4);
      X.Sound.play('win');
    } else {
      banner('Égalité !', 2.4);
      X.Sound.play('tick');
    }
  }

  function afterRound() {
    var champ = null;
    S.fighters.forEach(function (f) { if (f.wins >= WINS) champ = f; });
    if (champ) {
      S.phase = 'over';
      var name = PERSOS[champ.id].label;
      X.finish(champ.bot ? 'Le robot gagne le combat !' : champ.label + ' gagne le combat !', name + ' remporte ' + WINS + ' manches');
      return;
    }
    A.round++;
    startRound();
  }

  // Le premier joueur choisit : contre l'ordinateur, ou contre un joueur 2.
  function chooseMode() {
    var lead = A.players[0];
    if (!lead) return;
    if (A.players.length >= 3) {
      // À trois ou quatre, tout le monde se bat contre tout le monde.
      S.mode = 'duo';
      S.step = 'pick';
    } else {
      if (lead.tapL || lead.tapR) {
        S.modeSel = 1 - S.modeSel;
        X.Sound.play('tick');
      }
      if (lead.pressed & KEY.FIRE) {
        S.mode = S.modeSel ? 'duo' : 'bot';
        S.step = 'pick';
        S.chooseT = 25;
        X.Sound.play('coin');
      }
    }
    A.players.forEach(function (p) { p.pressed = 0; p.ready = false; });
  }

  function gridCols() {
    var n = ORDER.length;
    return n > 12 ? Math.ceil(n / 3) : Math.min(6, n);
  }

  // ---------- coups ----------

  function attackBox(f) {
    var u = A.u;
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

  function hurt(t, dmg, dir, kx, ky, by) {
    var u = A.u;
    if (t.inv > 0 || t.hp <= 0) return false;
    // Se protéger : sur le sol, tourné vers le coup, en reculant.
    var blocked = t.blocking && t.face === -dir;
    if (blocked) {
      dmg *= 0.2;
      kx *= 0.3;
      ky = 0;
      X.Sound.play('tick');
      X.sparks(t.x - dir * 0.3 * u, t.y - t.h * 0.6, '#ffffff', 8);
    } else {
      X.Sound.play(dmg >= 12 ? 'slam' : 'stomp');
      X.sparks(t.x - dir * 0.2 * u, t.y - t.h * 0.6, by ? by.color : '#ffffff', dmg >= 12 ? 20 : 10);
    }
    t.hp = Math.max(0, t.hp - dmg);
    // Plus on est blessé, plus on vole loin.
    var boost = 1 + (100 - t.hp) / 90;
    t.vx = dir * kx * u * boost;
    if (ky) {
      t.vy = -ky * u * boost;
      t.onGround = false;
      t.floor = null;
    }
    t.flash = 0.15;
    if (!blocked) {
      t.state = 'hurt';
      t.st = dmg >= 12 ? 0.45 : 0.22;
      // Après un gros coup, un court répit : pas d'enfermement dans les enchaînements.
      if (dmg >= 12) t.inv = Math.max(t.inv, 0.6);
      t.hold = 0;
      t.charged = false;
    }
    if (t.hp <= 0) {
      t.state = 'ko';
      t.st = 99;
      t.vy = -9 * u;
      t.onGround = false;
      t.floor = null;
      X.Sound.play('roar');
      banner('K.O. !', 1.2);
      S.flash = 0.25;
    }
    return true;
  }

  function startAttack(f) {
    if (f.state === 'hurt' || f.state === 'ko' || f.state === 'win') return;
    if (f.state === 'hit' || f.state === 'heavy' || f.state === 'air' || f.state === 'cast') {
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
    X.Sound.play('shoot');
  }

  function shoot(f) {
    var u = A.u;
    if (f.shotCd > 0 || f.state === 'hurt' || f.state === 'ko') return;
    f.state = 'cast';
    f.st = 0.38;
    f.shotCd = 1.3;
    var meta = PERSOS[f.id];
    S.shots.push({ f: f, id: f.id, x: f.x + f.face * 0.6 * u, y: f.y - f.h * 0.6, vx: f.face * 10 * u, life: 1.6, color: meta.color, img: !!meta.shot });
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

  // ---------- un pas de jeu pour un combattant ----------

  function step(f, dt, mask, pressed) {
    var u = A.u;
    f.st -= dt;
    f.inv = Math.max(0, f.inv - dt);
    f.flash = Math.max(0, f.flash - dt);
    f.shotCd = Math.max(0, f.shotCd - dt);
    f.comboT = Math.max(0, f.comboT - dt);
    var foe = nearest(f);
    var busy = f.state === 'hit' || f.state === 'heavy' || f.state === 'air' || f.state === 'cast';
    if (f.state === 'ko') {
      WORLD.moveBody(A.world, f, dt, 1);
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
    f.blocking = f.onGround && dir !== 0 && dir === -f.face && !busy && f.state !== 'hurt';
    if (f.state === 'hurt') {
      f.vx *= Math.max(0, 1 - (f.onGround ? 6 : 1.5) * dt);
      if (f.st <= 0) f.state = 'idle';
    } else {
      if (pressed & KEY.JUMP) jump(f);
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
      // Un coup vient peut-être de partir : on le garde.
      busy = f.state === 'hit' || f.state === 'heavy' || f.state === 'air' || f.state === 'cast';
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
          S.fighters.forEach(function (o) {
            if (o === f || o.hp <= 0 || f.hitDone.indexOf(o) >= 0) return;
            if (!overlaps(box, o)) return;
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
    // Tombé hors du mur : on revient d'en haut, un peu blessé.
    if (f.y - f.h > A.H + u) {
      f.hp = Math.max(0, f.hp - 25);
      X.Sound.play('splash');
      if (f.hp <= 0) {
        f.state = 'ko';
        banner('K.O. !', 1.2);
        f.y = A.H + 3 * u;
        f.vy = 0;
        return;
      }
      var at = spawnPoints(1)[0];
      place(f, { x: at.x, y: Math.min(at.y, 2.5 * u) });
      f.inv = 1.5;
      f.state = 'jump';
    }
  }

  // Deux corps ne se superposent pas : ils se repoussent doucement.
  function pushApart() {
    var u = A.u;
    for (var i = 0; i < S.fighters.length; i++) {
      for (var k = i + 1; k < S.fighters.length; k++) {
        var a = S.fighters[i];
        var b = S.fighters[k];
        if (a.hp <= 0 || b.hp <= 0 || Math.abs(a.y - b.y) > a.h * 0.8) continue;
        var dx = b.x - a.x;
        var min = 0.55 * u;
        if (Math.abs(dx) >= min) continue;
        var side = dx === 0 ? (i % 2 ? -1 : 1) : dx > 0 ? 1 : -1;
        var push = (min - Math.abs(dx)) / 2;
        a.x = Math.max(a.w / 2, Math.min(A.W - a.w / 2, a.x - side * push));
        b.x = Math.max(b.w / 2, Math.min(A.W - b.w / 2, b.x + side * push));
      }
    }
  }

  // L'ordinateur : il s'approche, frappe, saute et se protège de temps en temps.
  function botMask(f, dt) {
    var u = A.u;
    var foe = nearest(f);
    var m = 0;
    var pressed = 0;
    if (!foe) return { m: 0, pressed: 0 };
    f.botT -= dt;
    f.botJumpT -= dt;
    var dx = foe.x - f.x;
    var dy = foe.y - f.y;
    var far = Math.abs(dx) > 1.1 * u;
    if (far) m |= dx > 0 ? KEY.RIGHT : KEY.LEFT;
    else if ((foe.state === 'hit' || foe.state === 'heavy' || foe.state === 'air') && f.guard) m |= dx > 0 ? KEY.LEFT : KEY.RIGHT;
    // Il décide de temps en temps s'il se protège des prochains coups.
    if (Math.random() < dt * 2) f.guard = Math.random() < 0.45;
    if (f.botJumpT <= 0 && (dy < -1.2 * u || (far && Math.abs(f.vx) < 0.3 * u && f.onGround))) {
      pressed |= KEY.JUMP;
      f.botJumpT = 0.9;
    }
    if (!far && Math.abs(dy) < 1.2 * u && f.botT <= 0) {
      pressed |= KEY.FIRE;
      f.botT = 0.2 + Math.random() * 0.35;
    }
    if (Math.abs(dx) > 4 * u && f.shotCd <= 0 && Math.random() < dt * 0.6) {
      f.hold = CHARGE;
      f.charged = true;
    }
    if (f.charged) m &= ~KEY.FIRE;
    return { m: m, pressed: pressed };
  }

  // ---------- jeu ----------

  ARCADE.add('combat', {
    state: S, // pour les tests
    duration: 0,
    start: function () {
      preload();
      A.round = 1;
      startChoose();
    },
    join: function (A, p) {
      p.pick = (A.players.indexOf(p) * 3) % Math.max(1, ORDER.length);
      p.ready = false;
      p.wins = 0;
    },
    leave: function (A, p) {
      S.fighters = S.fighters.filter(function (f) { return f.p !== p; });
      if (S.phase !== 'choose' && S.fighters.filter(function (f) { return !f.bot; }).length < 1) startChoose();
    },
    press: function (A, p, bit) {
      p.pressed = (p.pressed || 0) | bit;
    },
    update: function (A, dt) {
      if (!dt) return;
      var i;
      S.bannerT = Math.max(0, S.bannerT - dt);
      S.flash = Math.max(0, S.flash - dt);
      // Les touches ◀ ▶ qui viennent d'être enfoncées (pour le choix du personnage).
      A.players.forEach(function (p) {
        var now = p.mask;
        p.tapL = (now & KEY.LEFT) && !((p.cPrev || 0) & KEY.LEFT);
        p.tapR = (now & KEY.RIGHT) && !((p.cPrev || 0) & KEY.RIGHT);
        p.cPrev = now;
      });
      if (S.phase === 'choose') {
        if (S.step === 'mode') {
          chooseMode();
          return;
        }
        var duo = S.mode === 'duo';
        // À deux, le compte à rebours attend que le joueur 2 soit là.
        if (!duo || A.players.length >= 2) S.chooseT -= dt;
        var cols = gridCols();
        A.players.forEach(function (p) {
          var n = ORDER.length;
          if (!p.ready && p.pressed & KEY.JUMP) {
            // Saut : une ligne plus bas dans la grille.
            p.pick = (p.pick + cols) % n;
            X.Sound.play('tick');
            p.pressed &= ~KEY.JUMP;
          }
          if (!p.ready && p.tapL) {
            p.pick = (p.pick + n - 1) % n;
            X.Sound.play('tick');
          }
          if (!p.ready && p.tapR) {
            p.pick = (p.pick + 1) % n;
            X.Sound.play('tick');
          }
          if (p.pressed & KEY.FIRE && !p.ready) {
            p.ready = true;
            X.Sound.play('coin');
          } else if (p.pressed & KEY.JUMP && p.ready) {
            p.ready = false;
            X.Sound.play('tick');
          }
          p.pressed = 0;
        });
        var enough = A.players.length >= (duo ? 2 : 1);
        var all = enough && A.players.every(function (p) { return p.ready; });
        if (all || (enough && S.chooseT <= 0)) startMatch();
        return;
      }
      if (S.phase === 'count') {
        S.t -= dt;
        A.players.forEach(function (p) { p.pressed = 0; });
        if (S.t <= 0) {
          S.phase = 'fight';
          banner('Combattez !', 0.9);
          X.Sound.play('roar');
        }
        // Les combattants se posent sur leur meuble pendant le compte.
        S.fighters.forEach(function (f) { step(f, dt, 0, 0); });
        return;
      }
      if (S.phase === 'over') return;
      var n = Math.max(1, Math.ceil(dt / 0.012));
      for (var k = 0; k < n; k++) {
        for (i = 0; i < S.fighters.length; i++) {
          var f = S.fighters[i];
          var m = 0;
          var pressed = 0;
          if (S.phase === 'fight') {
            if (f.bot) {
              var b = botMask(f, dt / n);
              m = b.m;
              pressed = b.pressed;
            } else {
              m = f.p.mask;
              pressed = k === 0 ? f.p.pressed || 0 : 0;
            }
          }
          step(f, dt / n, m, pressed);
        }
      }
      A.players.forEach(function (p) { p.pressed = 0; });
      pushApart();
      // Les tirs.
      var u = A.u;
      for (i = S.shots.length - 1; i >= 0; i--) {
        var s = S.shots[i];
        s.x += s.vx * dt;
        s.life -= dt;
        var gone = s.life <= 0 || s.x < -u || s.x > A.W + u || WORLD.insideSolid(A.world, s.x, s.y);
        for (var j = 0; j < S.fighters.length && !gone; j++) {
          var o = S.fighters[j];
          if (o === s.f || o.hp <= 0) continue;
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
      if (S.phase === 'fight') {
        S.roundT -= dt;
        var alive = S.fighters.filter(function (f) { return f.hp > 0; });
        if (alive.length <= 1 || S.roundT <= 0) {
          S.t = 1.2;
          S.phase = 'ko';
        }
      } else if (S.phase === 'ko') {
        S.t -= dt;
        if (S.t <= 0) endRound();
      } else if (S.phase === 'roundEnd') {
        S.t -= dt;
        if (S.t <= 0) afterRound();
      }
    },
    draw: function (c, A, u) {
      drawStage(c, u);
      if (S.phase === 'choose') return;
      for (var i = 0; i < S.shots.length; i++) drawShot(c, S.shots[i], u);
      for (i = 0; i < S.fighters.length; i++) drawFighter(c, S.fighters[i], u);
    },
    drawTop: function (c, A, u) {
      if (S.phase === 'choose') {
        drawChoose(c, u);
        return;
      }
      drawBars(c, u);
      if (S.bannerT > 0) {
        c.globalAlpha = Math.min(1, S.bannerT / 0.25);
        X.text(c, S.banner, A.W / 2, A.H * 0.42, Math.min(0.95 * u, A.W / (S.banner.length * 0.75)), 'center', '#ffffff', true);
        c.globalAlpha = 1;
      }
      if (S.phase === 'count' && S.bannerT <= 0) X.text(c, String(Math.ceil(S.t)), A.W / 2, A.H * 0.42, 1.3 * u, 'center', '#ffd426', true);
      if (S.flash > 0) {
        c.fillStyle = 'rgba(255,255,255,' + (S.flash * 1.6).toFixed(2) + ')';
        c.fillRect(0, 0, A.W, A.H);
      }
    },
    hudLine: function () {
      // Les barres de vie occupent le haut du mur : la manche s'affiche sous le chrono.
      return '';
    },
    padMsg: function () {
      if (S.phase === 'choose' && S.step === 'mode') return '◀ ▶ : contre l\'ordinateur ou contre un joueur 2. Frapper pour valider.';
      if (S.phase === 'choose') return '◀ ▶ pour choisir ton combattant, Saut pour descendre d\'une ligne, Frapper pour valider.';
      return 'Frapper (3 fois de suite pour envoyer loin), garde-le appuyé puis lâche pour tirer. Recule pour te protéger.';
    }
  });

  // ---------- dessin ----------

  // L'arène : un ciel de nuit, une grande lune, et les meubles en plateformes de pierre lumineuses.
  function drawStage(c, u) {
    var g = c.createLinearGradient(0, 0, 0, A.H);
    g.addColorStop(0, '#140f2e');
    g.addColorStop(0.65, '#3b2a7a');
    g.addColorStop(1, '#ff7a59');
    c.fillStyle = g;
    c.fillRect(0, 0, A.W, A.H);
    c.fillStyle = 'rgba(255,255,255,0.7)';
    for (var i = 0; i < 40; i++) {
      var sx = (i * 197.3) % A.W;
      var sy = (i * 71.9) % (A.H * 0.55);
      var tw = 0.5 + 0.5 * Math.sin(A.t * 2 + i);
      c.globalAlpha = 0.3 + 0.6 * tw;
      c.fillRect(sx, sy, 2, 2);
    }
    c.globalAlpha = 1;
    c.fillStyle = '#fff4c2';
    c.beginPath();
    c.arc(A.W * 0.8, A.H * 0.22, 1.1 * u, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = 'rgba(255,244,194,0.15)';
    c.beginPath();
    c.arc(A.W * 0.8, A.H * 0.22, 1.8 * u, 0, Math.PI * 2);
    c.fill();
    X.drawShapes(c, {
      fill: function (pc) { return WORLD.HAZARD[pc.mat] ? 'rgba(255,90,40,0.85)' : pc.mat === 'trampo' ? '#ff4a4a' : '#2a2050'; },
      stroke: '#5ff2ff', width: 0.08 * u, glow: 12
    });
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

  function drawFighter(c, f, u) {
    var meta = PERSOS[f.id];
    if (!meta) return;
    if (f.inv > 0 && Math.floor(f.inv * 12) % 2) return;
    var scale = (2.2 * u) / meta.height;
    var im = image(f.id);
    var bob = f.state === 'idle' ? Math.sin(A.t * 4 + f.x) * 0.03 * u : 0;
    // L'ombre au sol.
    if (f.onGround) {
      c.fillStyle = 'rgba(0,0,0,0.3)';
      c.beginPath();
      c.ellipse(f.x, f.y, 0.45 * u, 0.1 * u, 0, 0, Math.PI * 2);
      c.fill();
    }
    c.save();
    c.translate(f.x, f.y + bob);
    if (f.state === 'ko' && f.onGround) c.rotate(-f.face * Math.PI / 2 * 0.9);
    c.scale(f.face * scale, scale);
    if (im) {
      var idx = frameFor(f);
      var smooth = c.imageSmoothingEnabled;
      c.imageSmoothingEnabled = false;
      c.drawImage(im, idx * meta.fw, 0, meta.fw, meta.fh, -meta.footX, -meta.footY, meta.fw, meta.fh);
      if (f.flash > 0) {
        c.globalCompositeOperation = 'lighter';
        c.globalAlpha = 0.6;
        c.drawImage(im, idx * meta.fw, 0, meta.fw, meta.fh, -meta.footX, -meta.footY, meta.fw, meta.fh);
      }
      c.imageSmoothingEnabled = smooth;
    } else {
      // Image pas encore chargée : un simple corps de la couleur du personnage.
      c.fillStyle = meta.color;
      c.fillRect(-meta.height * 0.2, -meta.height, meta.height * 0.4, meta.height);
    }
    c.restore();
    // La protection : un bouclier de lumière devant soi.
    if (f.state === 'block') {
      c.save();
      c.strokeStyle = 'rgba(95,242,255,0.8)';
      c.lineWidth = 0.08 * u;
      c.beginPath();
      c.arc(f.x + f.face * 0.2 * u, f.y - f.h * 0.55, 0.85 * u, -Math.PI / 2.6 + (f.face < 0 ? Math.PI : 0), Math.PI / 2.6 + (f.face < 0 ? Math.PI : 0));
      c.stroke();
      c.restore();
    }
    // Le tir qui se charge.
    if (f.charged) {
      c.save();
      c.globalAlpha = 0.5 + 0.3 * Math.sin(A.t * 25);
      c.fillStyle = meta.color;
      c.beginPath();
      c.arc(f.x + f.face * 0.55 * u, f.y - f.h * 0.6, 0.22 * u, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }
    X.text(c, f.label, f.x, f.y - 2.45 * u, 0.28 * u, 'center', f.color);
  }

  function drawShot(c, s, u) {
    var im = s.img ? image(s.id + '-tir') : null;
    c.save();
    c.translate(s.x, s.y);
    if (s.vx < 0) c.scale(-1, 1);
    if (im) {
      var k = (0.7 * u) / Math.max(im.width, im.height);
      c.imageSmoothingEnabled = false;
      c.drawImage(im, -im.width * k / 2, -im.height * k / 2, im.width * k, im.height * k);
    } else {
      c.shadowColor = s.color;
      c.shadowBlur = 16;
      c.fillStyle = s.color;
      c.beginPath();
      c.arc(0, 0, 0.22 * u, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.arc(0.05 * u, 0, 0.1 * u, 0, Math.PI * 2);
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

  // Les barres de vie en haut, façon borne de combat : une moitié de mur par camp.
  function drawBars(c, u) {
    var n = S.fighters.length;
    if (!n) return;
    var top = 1.0 * u;
    var gap = 1.6 * u;
    var w = Math.min(5.5 * u, (A.W - gap - 0.8 * u) / n - 0.3 * u);
    var total = n * w + (n - 1) * 0.3 * u + (n === 2 ? gap - 0.3 * u : 0);
    var x = A.W / 2 - total / 2;
    for (var i = 0; i < n; i++) {
      var f = S.fighters[i];
      var right = n === 2 && i === 1;
      if (right) x += gap - 0.3 * u;
      c.fillStyle = 'rgba(0,0,0,0.55)';
      c.fillRect(x - 0.06 * u, top - 0.06 * u, w + 0.12 * u, 0.42 * u);
      var frac = f.hp / 100;
      c.fillStyle = frac > 0.5 ? '#2fd16a' : frac > 0.25 ? '#ffd426' : '#ff4a4a';
      if (right) c.fillRect(x + w * (1 - frac), top, w * frac, 0.3 * u);
      else c.fillRect(x, top, w * frac, 0.3 * u);
      var name = f.label + ' · ' + PERSOS[f.id].label;
      X.text(c, name, right ? x + w : x, top + 0.62 * u, 0.26 * u, right ? 'right' : 'left', f.color);
      // Les manches gagnées.
      for (var k = 0; k < WINS; k++) {
        var cx = right ? x + w - 0.2 * u - k * 0.35 * u : x + 0.2 * u + k * 0.35 * u;
        c.fillStyle = k < f.wins ? '#ffd426' : 'rgba(255,255,255,0.25)';
        c.beginPath();
        c.arc(cx, top + 1.0 * u, 0.12 * u, 0, Math.PI * 2);
        c.fill();
      }
      x += w + 0.3 * u;
    }
    if (S.phase === 'fight' || S.phase === 'count') {
      X.text(c, String(Math.ceil(Math.max(0, S.roundT))), A.W / 2, top + 0.15 * u, 0.5 * u, 'center', S.roundT < 10 ? '#ff8a8a' : '#ffffff', true);
    }
    X.text(c, 'Manche ' + A.round, A.W / 2, top + 0.7 * u, 0.22 * u, 'center', '#fff4c2');
  }

  // Le choix du mode : deux grandes cartes, celle choisie est allumée.
  function drawMode(c, u) {
    var w = Math.min(5.2 * u, A.W * 0.36);
    var h = 2.6 * u;
    var y = A.H * 0.42 - h / 2;
    X.text(c, 'Contre qui veux-tu te battre ?', A.W / 2, y - 0.9 * u, 0.55 * u, 'center', '#ffffff', true);
    var cards = [['🤖', 'Contre l\'ordinateur', 'Seul avec ta manette'], ['🎮', 'Contre un joueur 2', 'Une deuxième manette']];
    for (var i = 0; i < 2; i++) {
      var x = A.W / 2 + (i ? 0.3 * u : -0.3 * u - w);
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
      X.text(c, cards[i][0], x + w / 2, y + 0.75 * u, 0.8 * u, 'center', '#ffffff');
      X.text(c, cards[i][1], x + w / 2, y + 1.6 * u, Math.min(0.42 * u, w / (cards[i][1].length * 0.58)), 'center', on ? '#ffd426' : '#ffffff', true);
      X.text(c, cards[i][2], x + w / 2, y + 2.2 * u, 0.26 * u, 'center', '#fff4c2');
    }
    var lead = A.players[0];
    X.text(c, lead ? 'J' + lead.n + ' : ◀ ▶ pour choisir, Frapper pour valider' : 'Prends une manette pour jouer', A.W / 2, y + h + 0.7 * u, 0.32 * u, 'center', '#fff4c2');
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
    X.text(c, 'Choisis ton combattant', A.W / 2, y0 - 0.95 * u, 0.6 * u, 'center', '#ffffff', true);
    X.text(c, S.mode === 'bot' ? 'Contre l\'ordinateur' : A.players.length > 2 ? 'Tous contre tous' : 'Contre un joueur 2', A.W / 2, y0 - 0.35 * u, 0.3 * u, 'center', '#5ff2ff');
    for (var i = 0; i < n; i++) {
      var id = ORDER[i];
      var meta = PERSOS[id];
      var cx = x0 + (i % cols) * cell;
      var cy = y0 + Math.floor(i / cols) * cell;
      c.fillStyle = 'rgba(255,255,255,0.08)';
      c.fillRect(cx + 0.06 * u, cy + 0.06 * u, cell - 0.12 * u, cell - 0.12 * u);
      var im = image(id);
      if (im) {
        var r = meta.roles;
        var k = (cell * 0.78) / meta.height;
        c.save();
        c.imageSmoothingEnabled = false;
        c.translate(cx + cell / 2, cy + cell * 0.9);
        c.scale(k, k);
        c.drawImage(im, r.idle * meta.fw, 0, meta.fw, meta.fh, -meta.footX, -meta.footY, meta.fw, meta.fh);
        c.restore();
      }
      X.text(c, meta.label, cx + cell / 2, cy + cell * 0.95, Math.min(0.22 * u, cell / (meta.label.length * 0.6)), 'center', '#ffffff');
    }
    // Les cadres des joueurs (décalés s'ils choisissent le même).
    A.players.forEach(function (p, j) {
      var i = p.pick || 0;
      var cx = x0 + (i % cols) * cell;
      var cy = y0 + Math.floor(i / cols) * cell;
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
      X.text(c, 'J' + p.n + (p.ready ? ' ✓' : ''), cx + 0.3 * u + j * 0.05 * u, cy + 0.3 * u + j * 0.3 * u, 0.26 * u, 'left', p.color);
    });
    var waiting = A.players.filter(function (p) { return !p.ready; }).length;
    var msg = !A.players.length ? 'Prends une manette pour jouer' :
      S.mode === 'duo' && A.players.length < 2 ? 'Joueur 2 : prends une deuxième manette et appuie sur un bouton' :
      waiting ? '◀ ▶ pour choisir, Saut pour changer de ligne, Frapper pour valider · départ dans ' + Math.ceil(Math.max(0, S.chooseT)) + ' s' : 'C\'est parti !';
    X.text(c, msg, A.W / 2, y0 + rows * cell + 0.5 * u, 0.3 * u, 'center', '#fff4c2');
  }
})(this);
