// Petit jeu « Le piégeur » : à chaque manche, un joueur devient le piégeur. Son téléphone passe en
// viseur : il pose des pics, fait tomber des rochers ou souffle du vent (Changer choisit, Piège pose ;
// les pièges se rechargent). Les autres courent sur les meubles, comme dans le jeu de plateforme,
// du départ jusqu'au drapeau (◀ ▶, Saut, Sprint en gardant Tir appuyé). Coureur arrivé : des points ;
// coureur touché : il repart du début et le piégeur marque. Seul, c'est l'ordinateur qui piège.
// Écrit en ES5.
(function (root) {
  'use strict';
  // Réglages généraux (reglages.js) : flashs adoucis, clignotements ralentis, tremblements coupés.
  var FX = root.REGLAGES || { live: { calm: false, shake: true }, flash: function (a) { return a; }, hz: function (f) { return f; }, shake: function (v) { return v; } };

  var ARCADE = root.ARCADE;
  if (!ARCADE) return;
  var X = ARCADE.kit;
  var A = X.A;
  var WORLD = X.WORLD;

  var TRAPS = [
    { id: 'pics', name: 'Pics' },
    { id: 'rocher', name: 'Rocher' },
    { id: 'vent', name: 'Vent' }
  ];
  var ROUND_TIME = 40;
  var MAX_CHARGES = 3;
  var S = { start: null, goal: null, runners: {}, traps: [], rocks: [], trapper: null, charges: 0, chargeT: 0, kind: 0, roundT: 0, arrived: 0, between: 0, botT: 0, rounds: 0 };

  // Le piégeur de la manche : chacun son tour. Seul, personne (l'ordinateur pose les pièges).
  function pickTrapper() {
    if (A.players.length < 2) return null;
    return A.players[(A.round - 1) % A.players.length];
  }

  function totalRounds() {
    return A.players.length < 2 ? 5 : A.players.length * 2;
  }

  function newRound() {
    var u = A.u;
    var lay = WORLD.layout(A.world, A.round);
    S.start = lay ? { x: lay.start.x, y: lay.start.y } : { x: 1.2 * u, y: A.H - 0.2 * u };
    S.goal = lay ? { x: lay.goal.x, y: lay.goal.y } : { x: A.W - 1.2 * u, y: A.H - 0.2 * u };
    S.trapper = pickTrapper();
    S.traps = [];
    S.rocks = [];
    S.charges = MAX_CHARGES;
    S.chargeT = 0;
    S.roundT = ROUND_TIME;
    S.arrived = 0;
    S.between = 0;
    S.botT = 2;
    S.runners = {};
    A.players.forEach(function (p) { if (p !== S.trapper) runnerOf(p); });
    if (S.trapper) X.toast('Manche ' + A.round + ' : J' + S.trapper.n + ' est le piégeur !', S.trapper.color);
    else X.toast('Manche ' + A.round + ' : l\'ordinateur pose les pièges !', '#ff8a8a');
  }

  function runnerOf(p) {
    var r = S.runners[p.src];
    if (!r) {
      r = S.runners[p.src] = { x: 0, y: 0, vx: 0, vy: 0, w: 0.5 * A.u, h: 0.8 * A.u, onGround: false, floor: null, face: 1, dead: 0, safe: false, inv: 0 };
      respawn(r, p);
    }
    return r;
  }

  function respawn(r, p) {
    var u = A.u;
    r.x = S.start.x + ((p.n % 4) - 1.5) * 0.25 * u;
    r.y = S.start.y - 0.05 * u;
    r.vx = 0;
    r.vy = 0;
    r.onGround = false;
    r.floor = null;
    r.dead = 0;
    r.inv = 1.5;
  }

  function isRunner(p) {
    return p !== S.trapper;
  }

  function hit(p, r, why) {
    if (r.dead || r.inv > 0 || r.safe) return;
    r.dead = 1;
    X.sparks(r.x, r.y - r.h / 2, p.color, 22);
    X.Sound.play('tag');
    if (S.trapper && why !== 'monde') {
      S.trapper.pts += 2;
      X.toast('Piégé ! J' + S.trapper.n + ' +2', S.trapper.color);
    }
  }

  // Pose d'un piège au point visé.
  function place(x, y, kind) {
    var u = A.u;
    if (Math.abs(x - S.start.x) < 1.6 * u && Math.abs(y - S.start.y) < 2.5 * u) return false;
    if (kind === 'pics') {
      var f = WORLD.floorAt(A.world, x, y - 0.3 * u, A.H + u);
      if (!f) return false;
      S.traps.push({ kind: 'pics', x: x, y: f.y, w: 1.1 * u, t: 0, life: 9 });
    } else if (kind === 'rocher') {
      S.rocks.push({ x: x, y: -0.5 * u, vx: (Math.random() - 0.5) * u, vy: 0, r: 0.38 * u, life: 7, warn: 0.7, tx: x });
    } else {
      S.traps.push({ kind: 'vent', x: x, y: y, w: 2.2 * u, t: 0, life: 4.5, dir: S.goal.x > S.start.x ? -1 : 1 });
    }
    return true;
  }

  function stepRunner(p, r, dt) {
    var u = A.u;
    r.inv = Math.max(0, r.inv - dt);
    if (r.dead) {
      r.dead -= dt;
      if (r.dead <= 0) respawn(r, p);
      return;
    }
    if (r.safe) return;
    var m = p.mask;
    var dir = ((m & X.KEY.RIGHT) ? 1 : 0) - ((m & X.KEY.LEFT) ? 1 : 0);
    var top = ((m & X.KEY.FIRE) ? 7 : 4.6) * u;
    if (dir) r.face = dir;
    var want = dir * top;
    r.vx += (want - r.vx) * Math.min(1, dt * (r.onGround ? 12 : 5));
    // Le vent pousse.
    for (var i = 0; i < S.traps.length; i++) {
      var t = S.traps[i];
      if (t.kind === 'vent' && t.t > 0.4 && Math.abs(r.x - t.x) < t.w / 2 && r.y > t.y - 3 * u && r.y < t.y + 3 * u) {
        r.vx += t.dir * 18 * u * dt;
        r.vy -= 8 * u * dt;
      }
    }
    var ev = WORLD.moveBody(A.world, r, dt, 1);
    if (ev.landed && r.floor && r.floor.piece && r.floor.piece.mat === 'trampo') {
      r.vy = -1.25 * X.K.JUMP_V * u;
      r.onGround = false;
      r.floor = null;
      X.Sound.play('boing');
    }
    if (WORLD.inHazard(A.world, r.x, r.y - 0.1 * u)) hit(p, r, 'monde');
    if (r.y - r.h > A.H + u) {
      hit(p, r, 'monde');
      r.dead = 0.6;
    }
    // Les pièges.
    for (i = 0; i < S.traps.length; i++) {
      var tr = S.traps[i];
      if (tr.kind === 'pics' && tr.t > 0.6 && Math.abs(r.x - tr.x) < tr.w / 2 + r.w / 3 && Math.abs(r.y - tr.y) < 0.4 * u) hit(p, r, 'piege');
    }
    for (i = 0; i < S.rocks.length; i++) {
      var rk = S.rocks[i];
      if (rk.warn > 0) continue;
      var dx = rk.x - r.x;
      var dy = rk.y - (r.y - r.h / 2);
      if (dx * dx + dy * dy < (rk.r + r.w / 2) * (rk.r + r.w / 2) * 1.2) hit(p, r, 'piege');
    }
    // Arrivée au drapeau.
    if (Math.abs(r.x - S.goal.x) < 0.6 * u && Math.abs(r.y - S.goal.y) < 1.2 * u) {
      r.safe = true;
      S.arrived++;
      var gain = [10, 7, 5][Math.min(2, S.arrived - 1)];
      p.pts += gain;
      X.Sound.play('win');
      X.toast('J' + p.n + ' atteint le drapeau ! +' + gain, p.color);
    }
  }

  // L'ordinateur pose un piège devant le coureur le plus avancé.
  function botTraps(dt) {
    var u = A.u;
    S.botT -= dt;
    if (S.botT > 0) return;
    S.botT = 2.2 + Math.random() * 1.5;
    var list = A.players.filter(isRunner).map(runnerOf).filter(function (r) { return !r.dead && !r.safe; });
    if (!list.length) return;
    var r = list[Math.floor(Math.random() * list.length)];
    var ahead = S.goal.x > S.start.x ? 1 : -1;
    var x = r.x + ahead * (1.5 + Math.random() * 2) * u;
    var kind = TRAPS[Math.floor(Math.random() * TRAPS.length)].id;
    place(Math.max(u, Math.min(A.W - u, x)), r.y - 0.5 * u, kind);
  }

  function endRound() {
    S.between = 2.5;
    if (A.round >= totalRounds()) {
      X.finish('Fin des manches !');
      return;
    }
    X.Sound.play('chime');
  }

  ARCADE.add('piegeur', {
    state: S, // pour les tests
    duration: 0,
    start: function () {
      A.round = 1;
      newRound();
    },
    join: function (A, p) {
      if (A.players.length === 2 && !S.trapper) {
        // Le deuxième joueur arrive : la manche repart avec un vrai piégeur.
        newRound();
        return;
      }
      if (isRunner(p)) runnerOf(p);
    },
    leave: function (A, p) {
      delete S.runners[p.src];
      if (p === S.trapper) newRound();
    },
    padFor: function (A, p) {
      if (p === S.trapper) return { pad: 'aim', a: 'Piège', b: 'Changer' };
      return null;
    },
    press: function (A, p, bit) {
      var u = A.u;
      if (S.between > 0) return;
      if (p === S.trapper) {
        if (bit === X.KEY.JUMP) {
          S.kind = (S.kind + 1) % TRAPS.length;
          X.Sound.play('click');
          return;
        }
        if (S.charges < 1) {
          X.Sound.play('bad');
          return;
        }
        if (place(p.x, p.y, TRAPS[S.kind].id)) {
          S.charges--;
          X.Sound.play('card_place');
        } else {
          X.Sound.play('bad');
        }
        return;
      }
      var r = runnerOf(p);
      if (bit === X.KEY.JUMP && r.onGround && !r.dead && !r.safe) {
        r.vy = -X.K.JUMP_V * u;
        r.onGround = false;
        r.floor = null;
        X.Sound.play('jump');
      }
    },
    // Stick vers le bas : le coureur descend à travers l'étagère sous ses pieds.
    down: function (A, p) {
      if (S.between > 0 || p === S.trapper) return;
      var r = runnerOf(p);
      if (r && !r.dead && !r.safe) WORLD.dropThrough(r);
    },
    update: function (A, dt) {
      if (!dt) return;
      var u = A.u;
      var i;
      if (S.between > 0) {
        S.between -= dt;
        if (S.between <= 0) {
          A.round++;
          newRound();
        }
        return;
      }
      S.roundT -= dt;
      if (S.charges < MAX_CHARGES) {
        S.chargeT += dt;
        if (S.chargeT >= 2) {
          S.chargeT = 0;
          S.charges++;
        }
      }
      if (!S.trapper) botTraps(dt);
      for (i = S.traps.length - 1; i >= 0; i--) {
        S.traps[i].t += dt;
        if (S.traps[i].t > S.traps[i].life) S.traps.splice(i, 1);
      }
      for (i = S.rocks.length - 1; i >= 0; i--) {
        var rk = S.rocks[i];
        if (rk.warn > 0) {
          rk.warn -= dt;
          continue;
        }
        rk.life -= dt;
        X.phys.ball(rk, dt, { rest: 0.25, fric: 0.2 });
        if (rk.life <= 0 || rk.y > A.H + 2 * u) S.rocks.splice(i, 1);
      }
      var runners = A.players.filter(isRunner);
      runners.forEach(function (p) {
        var r = runnerOf(p);
        var n = Math.max(1, Math.ceil(dt / 0.012));
        for (var k = 0; k < n; k++) stepRunner(p, r, dt / n);
      });
      var allSafe = runners.length && runners.every(function (p) { return runnerOf(p).safe; });
      if (allSafe || S.roundT <= 0) {
        if (!allSafe && S.trapper) {
          var left = runners.filter(function (p) { return !runnerOf(p).safe; }).length;
          S.trapper.pts += left * 3;
          X.toast('Temps écoulé ! Le piégeur J' + S.trapper.n + ' +' + left * 3, S.trapper.color);
        }
        endRound();
      }
    },
    draw: function (c, A, u) {
      if (root.ART) {
        // Les ruines d'un temple au coucher du soleil.
        root.ART.backdrop(c, A, 'arene', { key: 'piegeur', sky: ['#3b2a7a', '#a85ad6', '#ff9e6b'], moon: '#ffe3a0' });
      } else {
        var g = c.createLinearGradient(0, 0, 0, A.H);
        g.addColorStop(0, '#ff9e6b');
        g.addColorStop(0.6, '#a85ad6');
        g.addColorStop(1, '#3b2a7a');
        c.fillStyle = g;
        c.fillRect(0, 0, A.W, A.H);
      }
      X.drawShapes(c, {
        art: 'brique',
        fill: function (pc) { return WORLD.HAZARD[pc.mat] ? 'rgba(255,90,40,0.85)' : pc.mat === 'trampo' ? '#ff4a4a' : '#4a3a8a'; },
        stroke: '#ffd426', width: 0.07 * u
      });
      if (!S.start) return;
      // Départ et drapeau.
      if (root.ART) {
        drawStartArt(c, u);
        drawFlagArt(c, u);
      } else {
        c.fillStyle = 'rgba(255,255,255,0.35)';
        c.fillRect(S.start.x - 0.6 * u, S.start.y - 0.08 * u, 1.2 * u, 0.08 * u);
        X.text(c, 'Départ', S.start.x, S.start.y - 1.3 * u, 0.26 * u, 'center', '#ffffff');
        c.strokeStyle = '#ffffff';
        c.lineWidth = 0.06 * u;
        c.beginPath();
        c.moveTo(S.goal.x, S.goal.y);
        c.lineTo(S.goal.x, S.goal.y - 1.4 * u);
        c.stroke();
        c.fillStyle = '#2fd16a';
        c.beginPath();
        c.moveTo(S.goal.x, S.goal.y - 1.4 * u);
        c.lineTo(S.goal.x + 0.7 * u * (1 + Math.sin(A.t * 6) * 0.08), S.goal.y - 1.15 * u);
        c.lineTo(S.goal.x, S.goal.y - 0.9 * u);
        c.closePath();
        c.fill();
      }
      for (var i = 0; i < S.traps.length; i++) drawTrap(c, S.traps[i], u);
      for (i = 0; i < S.rocks.length; i++) drawRock(c, S.rocks[i], u);
      A.players.forEach(function (p) {
        if (!isRunner(p)) return;
        var r = S.runners[p.src];
        if (r) drawRunner(c, r, p, u);
      });
    },
    drawTop: function (c, A, u) {
      var tp = S.trapper;
      if (tp) {
        // Le viseur du piégeur, avec le piège choisi et ses charges.
        X.crosshair(c, tp, 0.35 * u);
        var label = TRAPS[S.kind].name + ' ';
        for (var i = 0; i < MAX_CHARGES; i++) label += i < S.charges ? '●' : '○';
        X.text(c, label, tp.x, tp.y + 0.9 * u, 0.26 * u, 'center', tp.color);
      }
      var secs = Math.ceil(Math.max(0, S.roundT));
      if (root.ART) {
        // Même étiquette que le chrono des autres jeux, sous le nom du jeu.
        root.ART.badge(c, A.W - 0.35 * u, 1.27 * u, '⏱ ' + secs + ' s', {
          size: 0.28 * u, align: 'right', display: true, bg: S.roundT < 8 ? '#ff4a4a' : '#ffd426'
        });
      } else {
        X.text(c, secs + ' s', A.W - 0.35 * A.u, 1.15 * u, 0.4 * u, 'right', S.roundT < 8 ? '#ff8a8a' : '#fff4c2');
      }
    },
    hudLine: function () {
      return 'Manche ' + A.round + '/' + totalRounds() + ' · ' + (S.trapper ? 'Piégeur : J' + S.trapper.n : 'Piégeur : l\'ordinateur');
    },
    padMsg: function () {
      return S.trapper ? 'Le piégeur pose des pièges au viseur ; les autres courent jusqu\'au drapeau.' :
        'Cours jusqu\'au drapeau (◀ ▶, Saut, garde Sprint appuyé) en évitant les pièges !';
    }
  });

  // La ligne de départ : une dalle damier posée au sol, avec son panneau.
  function drawStartArt(c, u) {
    var x = S.start.x;
    var y = S.start.y;
    var w = 1.2 * u;
    var sq = w / 8;
    c.save();
    c.fillStyle = 'rgba(0,0,0,0.35)';
    c.fillRect(x - w / 2 + 0.05 * u, y - 0.08 * u, w, 0.14 * u);
    for (var i = 0; i < 8; i++) {
      for (var j = 0; j < 2; j++) {
        c.fillStyle = (i + j) % 2 ? '#020203' : '#fff4c2';
        c.fillRect(x - w / 2 + i * sq, y - 0.14 * u + j * 0.07 * u, sq, 0.07 * u);
      }
    }
    c.strokeStyle = '#020203';
    c.lineWidth = 0.03 * u;
    c.strokeRect(x - w / 2, y - 0.14 * u, w, 0.14 * u);
    c.restore();
    root.ART.badge(c, x, y - 1.3 * u, 'Départ', { size: 0.24 * u, bg: '#fff4c2', align: 'center' });
  }

  // L'arrivée : un mât en bois et un drapeau à damier qui claque au vent.
  function drawFlagArt(c, u) {
    var x = S.goal.x;
    var y = S.goal.y;
    var top = y - 1.5 * u;
    // Près du bord droit, le drapeau flotte vers la gauche pour rester visible.
    var side = x > A.W - 1.1 * u ? -1 : 1;
    c.save();
    c.fillStyle = 'rgba(0,0,0,0.3)';
    c.beginPath();
    c.ellipse(x + 0.05 * u, y, 0.25 * u, 0.06 * u, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#8a5a32';
    c.strokeStyle = '#020203';
    c.lineWidth = 0.035 * u;
    c.fillRect(x - 0.04 * u, top, 0.08 * u, y - top);
    c.strokeRect(x - 0.04 * u, top, 0.08 * u, y - top);
    c.fillStyle = '#ffd426';
    c.beginPath();
    c.arc(x, top, 0.08 * u, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    // Le drapeau ondule : chaque colonne du damier monte et descend un peu.
    var cols = 6;
    var rows = 4;
    var fw = 0.85 * u;
    var fh = 0.55 * u;
    for (var i = 0; i < cols; i++) {
      var wave = Math.sin(A.t * 6 - i * 0.9) * 0.05 * u * (i / cols);
      for (var j = 0; j < rows; j++) {
        c.fillStyle = (i + j) % 2 ? '#020203' : '#ffffff';
        var fx = side > 0 ? x + 0.04 * u + (i * fw) / cols : x - 0.04 * u - ((i + 1) * fw) / cols;
        c.fillRect(fx, top + 0.05 * u + wave + (j * fh) / rows, fw / cols + 0.5, fh / rows + 0.5);
      }
    }
    c.strokeStyle = '#020203';
    c.lineWidth = 0.03 * u;
    c.strokeRect(side > 0 ? x + 0.04 * u : x - 0.04 * u - fw, top + 0.05 * u, fw, fh);
    c.restore();
  }

  function drawTrap(c, t, u) {
    if (t.kind === 'pics') {
      var on = t.t > 0.6;
      var blink = !on && Math.floor(t.t * FX.hz(5) * 2) % 2;
      c.save();
      c.globalAlpha = on ? 1 : blink ? 0.7 : 0.25;
      c.fillStyle = '#e8e8f0';
      if (root.ART) {
        // Des pics d'acier : clairs d'un côté, sombres de l'autre.
        var sg = c.createLinearGradient(t.x - t.w / 2, 0, t.x + t.w / 2, 0);
        sg.addColorStop(0, '#f4f4fa');
        sg.addColorStop(0.5, '#a8a8bc');
        sg.addColorStop(1, '#f4f4fa');
        c.fillStyle = '#5a5a6a';
        c.fillRect(t.x - t.w / 2, t.y - 0.06 * u, t.w, 0.06 * u);
        c.fillStyle = sg;
      }
      c.strokeStyle = '#020203';
      c.lineWidth = 0.035 * u;
      var n = 5;
      var h = (on ? 0.4 : 0.2) * u;
      for (var i = 0; i < n; i++) {
        var x0 = t.x - t.w / 2 + (t.w / n) * i;
        c.beginPath();
        c.moveTo(x0, t.y);
        c.lineTo(x0 + t.w / n / 2, t.y - h);
        c.lineTo(x0 + t.w / n, t.y);
        c.closePath();
        c.fill();
        c.stroke();
      }
      c.restore();
    } else {
      // Le vent : des traits qui filent.
      c.save();
      c.strokeStyle = 'rgba(255,255,255,' + (t.t < 0.4 ? 0.2 : 0.6) + ')';
      c.lineWidth = 0.05 * u;
      for (var k = 0; k < 7; k++) {
        var yy = t.y - 2.5 * u + k * 0.75 * u;
        var off = ((A.t * 3 + k * 0.37) % 1) * t.w;
        var x = t.dir > 0 ? t.x - t.w / 2 + off : t.x + t.w / 2 - off;
        c.beginPath();
        c.moveTo(x, yy);
        c.lineTo(x + t.dir * 0.6 * u, yy);
        c.stroke();
      }
      c.restore();
    }
  }

  function drawRock(c, rk, u) {
    if (rk.warn > 0) {
      // L'ombre qui prévient : un rocher arrive.
      c.save();
      c.globalAlpha = 0.5 + 0.4 * Math.sin(A.t * 20);
      X.text(c, '▼', rk.tx, 0.9 * u, 0.5 * u, 'center', '#ff4a4a');
      c.restore();
      return;
    }
    c.save();
    c.translate(rk.x, rk.y);
    c.rotate(rk.x / rk.r);
    c.fillStyle = '#8a8098';
    c.strokeStyle = '#2a2438';
    c.lineWidth = 0.05 * u;
    c.beginPath();
    for (var i = 0; i < 8; i++) {
      var a = (i / 8) * Math.PI * 2;
      var rr = rk.r * (i % 2 ? 0.88 : 1);
      if (i) c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      else c.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    c.closePath();
    c.fill();
    if (root.ART) {
      // La texture de roche, puis l'ombre du bas et le contour d'encre.
      var pat = root.ART.pattern(c, 'roche', 2.4 * u, A.dpr, false);
      if (pat) {
        c.fillStyle = pat;
        c.fill();
      }
      c.save();
      c.rotate(-rk.x / rk.r);
      var rg = c.createRadialGradient(-rk.r * 0.35, -rk.r * 0.4, rk.r * 0.1, 0, 0, rk.r * 1.1);
      rg.addColorStop(0, 'rgba(255,255,255,0.25)');
      rg.addColorStop(0.6, 'rgba(0,0,0,0)');
      rg.addColorStop(1, 'rgba(0,0,0,0.45)');
      c.fillStyle = rg;
      c.fill();
      c.restore();
      c.strokeStyle = '#020203';
      c.lineWidth = 0.06 * u;
    }
    c.stroke();
    c.restore();
  }

  function drawRunner(c, r, p, u) {
    if (r.dead > 0) return;
    if (r.inv > 0 && Math.floor(r.inv * FX.hz(5) * 2) % 2) return;
    var x = r.x;
    var y = r.y;
    c.save();
    if (root.ART) {
      // Ombre au sol, ombre franche décalée, puis le corps avec un reflet.
      c.fillStyle = 'rgba(0,0,0,0.3)';
      c.beginPath();
      c.ellipse(x, y, r.w * 0.6, 0.06 * u, 0, 0, Math.PI * 2);
      c.fill();
      X.round(c, x - r.w / 2 + 0.06 * u, y - r.h + 0.06 * u, r.w, r.h, 0.18 * u);
      c.fillStyle = 'rgba(2,2,3,0.55)';
      c.fill();
    }
    X.round(c, x - r.w / 2, y - r.h, r.w, r.h, 0.18 * u);
    c.fillStyle = p.color;
    c.fill();
    if (root.ART) {
      var bg = c.createLinearGradient(x - r.w / 2, 0, x + r.w / 2, 0);
      bg.addColorStop(0, 'rgba(255,255,255,0.3)');
      bg.addColorStop(0.5, 'rgba(255,255,255,0)');
      bg.addColorStop(1, 'rgba(0,0,0,0.25)');
      c.fillStyle = bg;
      c.fill();
    }
    c.strokeStyle = '#020203';
    c.lineWidth = 0.05 * u;
    c.stroke();
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.arc(x + r.face * 0.1 * u, y - r.h * 0.68, 0.1 * u, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#020203';
    c.beginPath();
    c.arc(x + r.face * 0.14 * u, y - r.h * 0.68, 0.05 * u, 0, Math.PI * 2);
    c.fill();
    c.restore();
    X.text(c, r.safe ? 'J' + p.n + ' ✓' : 'J' + p.n, x, y - r.h - 0.3 * u, 0.24 * u, 'center', p.color);
  }
})(this);
