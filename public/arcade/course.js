// Petit jeu « Course autour des meubles » : des petites voitures vues du dessus font trois tours
// d'un circuit tracé entre les meubles, en passant les portes dans l'ordre. Elles accélèrent
// toutes seules : la voiture va où l'on pousse le stick, Turbo (la jauge se recharge), Saut pour passer
// par-dessus un meuble. On glisse le long des meubles et des bords (de face, on rebondit), la lave et
// l'eau ralentissent. Seul, on court contre un robot. Règles (modes.js) : le nombre de tours, le robot
// (seulement si on est seul, toujours, jamais) et son niveau. Avec l'aide, la voiture va un peu plus vite.
// Écrit en ES5.
(function (root) {
  'use strict';

  var ARCADE = root.ARCADE;
  if (!ARCADE) return;
  var X = ARCADE.kit;
  var A = X.A;
  var WORLD = X.WORLD;

  var LAPS = 3;
  var GATES = 6;
  // Le robot selon son niveau. pace : son temps qui passe (0,9 : un peu plus lent que les joueurs) ;
  // gain : la force du volant ; look : à quelle distance il voit un meuble ; wobble : il zigzague un
  // peu ; cut : il coupe les virages en visant un peu après le centre de la porte (cut × u), vers la
  // porte d'après ; turbo : il s'en sert dans les lignes droites ; unstick : au bout de combien de
  // secondes sans passer de porte il freine et saute. « normal » est le robot d'origine : il ne se
  // débloque qu'au bout de 10 s, quand il est vraiment coincé (avant, il tournait en rond pour toujours).
  var BOT_LVL = {
    facile: { pace: 0.75, gain: 2.5, look: 1.2, wobble: 0.45, cut: 0, turbo: false, unstick: 4 },
    normal: { pace: 0.9, gain: 2.5, look: 1.2, wobble: 0, cut: 0, turbo: false, unstick: 10 },
    fort: { pace: 1, gain: 3.2, look: 1.2, wobble: 0, cut: 0.3, turbo: true, unstick: 4 }
  };
  var S = { gates: [], cars: {}, bot: null, order: [], finishT: 0, skid: [], laps: LAPS, botRule: 'auto', lvl: BOT_LVL.normal };

  function help(p) {
    return p && X.help ? Math.max(0, Math.min(2, X.help(p) || 0)) : 0;
  }
  function label(p) {
    return X.label ? X.label(p) : 'J' + p.n;
  }

  function blocked(x, y) {
    return WORLD.insideSolid(A.world, x, y);
  }

  // Les portes, dans le sens des aiguilles d'une montre autour du centre, sur des endroits libres.
  function buildGates() {
    var u = A.u;
    var cx = A.W / 2;
    var cy = A.H / 2 + 0.3 * u;
    var rx = A.W * 0.36;
    var ry = Math.max(1.5 * u, A.H * 0.3);
    var out = [];
    for (var k = 0; k < GATES; k++) {
      var a = -Math.PI / 2 + (k / GATES) * Math.PI * 2;
      var placed = null;
      // On cherche un endroit libre en rapprochant ou en éloignant la porte du centre.
      var tries = [1, 0.85, 1.12, 0.7, 0.55, 1.25, 0.4];
      for (var t = 0; t < tries.length && !placed; t++) {
        var x = cx + Math.cos(a) * rx * tries[t];
        var y = cy + Math.sin(a) * ry * tries[t];
        x = Math.max(0.9 * u, Math.min(A.W - 0.9 * u, x));
        y = Math.max(1.9 * u, Math.min(A.H - 0.7 * u, y));
        if (!blocked(x, y) && !WORLD.inHazard(A.world, x, y)) placed = { x: x, y: y };
      }
      if (!placed) placed = { x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry };
      out.push(placed);
    }
    // L'orientation de chaque porte : face au chemin entre la précédente et la suivante.
    for (k = 0; k < out.length; k++) {
      var prev = out[(k + out.length - 1) % out.length];
      var next = out[(k + 1) % out.length];
      out[k].ang = Math.atan2(next.y - prev.y, next.x - prev.x);
      out[k].n = k;
    }
    return out;
  }

  function newCar(slot, color) {
    var u = A.u;
    var g0 = S.gates[0];
    var back = 0.9 * u + Math.floor(slot / 2) * 0.8 * u;
    var side = (slot % 2 ? 1 : -1) * 0.35 * u;
    var x = g0.x - Math.cos(g0.ang) * back - Math.sin(g0.ang) * side;
    var y = g0.y - Math.sin(g0.ang) * back + Math.cos(g0.ang) * side;
    if (blocked(x, y)) {
      x = g0.x;
      y = g0.y;
    }
    return { x: x, y: y, dir: g0.ang, v: 0, next: 1, lap: 0, hop: 0, hopCd: 0, boost: 1, done: 0, color: color, bump: 0 };
  }

  function carOf(p) {
    var car = S.cars[p.src];
    if (!car) car = S.cars[p.src] = newCar(p.n - 1, p.color);
    return car;
  }

  // Une voiture avance : virage, accélération, chocs sur les meubles et les bords, portes.
  function drive(car, steer, turbo, dt, who) {
    var u = A.u;
    car.hop = Math.max(0, car.hop - dt);
    car.hopCd = Math.max(0, car.hopCd - dt);
    car.bump = Math.max(0, car.bump - dt);
    if (car.done) {
      car.v *= Math.max(0, 1 - 2 * dt);
    } else if (car.bump > 0) {
      // Juste après un choc de face : la voiture recule un peu avant de repartir (avant, elle
      // repartait aussitôt vers le meuble et restait collée contre lui).
      car.v += (0 - car.v) * Math.min(1, dt * 2.5);
    } else {
      var top = (turbo && car.boost > 0 ? 9 * u : 6 * u) * (car.fast || 1);
      if (turbo && car.boost > 0) car.boost = Math.max(0, car.boost - dt * 0.5);
      else car.boost = Math.min(1, car.boost + dt * 0.12);
      var slow = !car.hop && WORLD.inHazard(A.world, car.x, car.y);
      if (slow) top *= 0.45;
      car.v += (top - car.v) * Math.min(1, dt * (car.v < top ? 1.6 : 3));
    }
    car.dir += steer * (2.6 + 0.6 * (1 - car.v / (9 * u))) * dt;
    var nx = car.x + Math.cos(car.dir) * car.v * dt;
    var ny = car.y + Math.sin(car.dir) * car.v * dt;
    // Retombée d'un saut sur un meuble : on peut en sortir en roulant.
    if (!car.hop && blocked(nx, ny) && !blocked(car.x, car.y)) {
      if (car.v <= 0) {
        car.v = 0; // en reculant contre un autre meuble : on s'arrête là
        return;
      }
      // De biais : la voiture glisse le long du meuble, du côté où l'on veut aller, en freinant un peu.
      var pref = car.want != null && Math.sin(car.want - car.dir) < 0 ? -1 : 1;
      var step = car.v * dt;
      var slid = false;
      for (var k = 1; k <= 4 && !slid; k++) {
        for (var side = 0; side < 2 && !slid; side++) {
          var a = car.dir + (side ? -pref : pref) * (k * Math.PI) / 8;
          var sx = car.x + Math.cos(a) * step;
          var sy = car.y + Math.sin(a) * step;
          if (!blocked(sx, sy) && !blocked(car.x + Math.cos(a) * 0.3 * u, car.y + Math.sin(a) * 0.3 * u)) {
            car.dir = a;
            car.v *= 1 - 0.06 * k;
            nx = sx;
            ny = sy;
            slid = true;
          }
        }
      }
      if (!slid) {
        // De face : on rebondit en arrière et on perd sa vitesse.
        car.v = -Math.max(1.2 * u, 0.3 * Math.abs(car.v));
        car.bump = 0.35;
        if (who) X.Sound.play('skid');
        if (who) X.Sound.play('bonk');
        return;
      }
    }
    // Bords de l'image. Stick poussé : on longe le bord du côté où l'on veut aller. Sans stick, on
    // rebondit (sinon la voiture resterait coincée dans un coin).
    var m0 = 0.3 * u;
    var held = car.want != null;
    if (nx < m0 || nx > A.W - m0) {
      if (!held) {
        car.dir = Math.PI - car.dir;
        car.v *= 0.7;
      } else {
        var wy = Math.abs(Math.sin(car.want)) > 0.3 ? Math.sin(car.want) : Math.sin(car.dir);
        if (Math.abs(Math.cos(car.dir)) > 0.35) car.dir = wy < 0 ? -Math.PI / 2 : Math.PI / 2;
        car.v *= 1 - 1.5 * dt;
      }
      nx = Math.max(m0, Math.min(A.W - m0, nx));
    }
    if (ny < m0 || ny > A.H - m0) {
      if (!held) {
        car.dir = -car.dir;
        car.v *= 0.7;
      } else {
        var wx = Math.abs(Math.cos(car.want)) > 0.3 ? Math.cos(car.want) : Math.cos(car.dir);
        if (Math.abs(Math.sin(car.dir)) > 0.35) car.dir = wx < 0 ? Math.PI : 0;
        car.v *= 1 - 1.5 * dt;
      }
      ny = Math.max(m0, Math.min(A.H - m0, ny));
    }
    car.x = nx;
    car.y = ny;
    if (car.done) return;
    var g = S.gates[car.next];
    var dx = car.x - g.x;
    var dy = car.y - g.y;
    if (dx * dx + dy * dy < 0.85 * u * 0.85 * u) {
      if (car.next === 0) {
        car.lap++;
        if (car.lap >= S.laps) {
          car.done = A.t;
          S.order.push(car);
          if (who) {
            var place = S.order.filter(function (c) { return c !== S.bot; }).length;
            var gain = [15, 9, 5, 3][Math.min(3, place - 1)];
            who.pts += gain;
            X.toast(label(who) + ' arrive ' + (S.order.length === 1 ? '1er' : S.order.length + 'e') + ' ! +' + gain, who.color);
            X.Sound.play('win');
          } else {
            X.toast('Le robot a fini la course !', '#ffffff');
          }
          if (!S.finishT) S.finishT = 15;
        } else if (who) {
          X.toast(label(who) + ' : tour ' + (car.lap + 1) + ' / ' + S.laps, who.color);
          X.Sound.play('oneup');
        }
      } else if (who) {
        who.pts += 1;
        X.Sound.play('coin');
      }
      car.next = (car.next + 1) % S.gates.length;
    }
  }

  // Le point que vise le robot : le centre de la porte suivante, ou (robot fort) son bord du côté de
  // la porte d'après, pour couper le virage.
  function botTarget(car) {
    var g = S.gates[car.next];
    var k = S.lvl.cut;
    if (!k) return g;
    var n = S.gates[(car.next + 1) % S.gates.length];
    var d = Math.sqrt((n.x - g.x) * (n.x - g.x) + (n.y - g.y) * (n.y - g.y)) || 1;
    var x = g.x + ((n.x - g.x) / d) * k * A.u;
    var y = g.y + ((n.y - g.y) / d) * k * A.u;
    return blocked(x, y) ? g : { x: x, y: y };
  }

  // Le robot vise la porte suivante, en contournant grossièrement les meubles.
  function botSteer(car) {
    var u = A.u;
    var lvl = S.lvl;
    var g = botTarget(car);
    var want = Math.atan2(g.y - car.y, g.x - car.x);
    var look = lvl.look * u;
    // En plein saut, il file droit sur la porte sans contourner.
    if (!car.hop && blocked(car.x + Math.cos(car.dir) * look, car.y + Math.sin(car.dir) * look)) {
      var l = blocked(car.x + Math.cos(car.dir - 0.6) * look, car.y + Math.sin(car.dir - 0.6) * look);
      want = car.dir + (l ? 1.2 : -1.2);
    }
    var d = want - car.dir;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    // Robot facile : il louvoie un peu dans les lignes droites (pas près d'une porte : il tournerait
    // autour sans la passer).
    var far = (g.x - car.x) * (g.x - car.x) + (g.y - car.y) * (g.y - car.y) > 6 * u * u;
    if (lvl.wobble && far) d += Math.sin(A.t * 1.7) * lvl.wobble;
    car.straight = Math.abs(d) < 0.25;
    if (car.bump > 0) return 1;
    return Math.max(-1, Math.min(1, d * lvl.gain));
  }

  // Le robot est-il en course ? « auto » : seulement quand on est seul (ou personne).
  function wantBot() {
    if (S.botRule === 'toujours') return true;
    if (S.botRule === 'jamais') return false;
    return A.players.length <= 1;
  }

  // Les voitures se poussent un peu entre elles.
  function pushApart(list) {
    var u = A.u;
    for (var i = 0; i < list.length; i++) {
      for (var k = i + 1; k < list.length; k++) {
        var a = list[i];
        var b = list[k];
        var dx = b.x - a.x;
        var dy = b.y - a.y;
        var d = Math.sqrt(dx * dx + dy * dy);
        var min = 0.5 * u;
        if (d > 0 && d < min && !a.hop && !b.hop) {
          var push = (min - d) / 2;
          var ax = a.x - (dx / d) * push;
          var ay = a.y - (dy / d) * push;
          var bx = b.x + (dx / d) * push;
          var by = b.y + (dy / d) * push;
          if (!blocked(ax, ay)) {
            a.x = ax;
            a.y = ay;
          }
          if (!blocked(bx, by)) {
            b.x = bx;
            b.y = by;
          }
        }
      }
    }
  }

  ARCADE.add('course', {
    duration: 180,
    start: function () {
      var R = A.rules || {};
      S.laps = R.laps > 0 ? R.laps : LAPS;
      S.botRule = R.bot || 'auto';
      S.lvl = BOT_LVL[R.botLvl] || BOT_LVL.normal;
      X.Sound.play('engine');
      S.gates = buildGates();
      S.cars = {};
      S.order = [];
      S.finishT = 0;
      S.skid = [];
      A.players.forEach(function (p) { carOf(p); });
      // Le robot part derrière les joueurs (seul, à la place du joueur 2 comme avant).
      S.bot = wantBot() ? newCar(Math.max(1, A.players.length), '#f4f4f8') : null;
      if (S.bot) S.bot.v = 0;
    },
    join: function (A, p) {
      carOf(p);
      if (!wantBot()) S.bot = null;
    },
    leave: function (A, p) {
      delete S.cars[p.src];
    },
    state: S, // pour les tests
    dirs: true, // ▲ ▼ dirigent la voiture (ils ne font pas sauter)
    press: function (A, p, bit) {
      var car = carOf(p);
      if (bit === X.KEY.JUMP && car.hopCd <= 0 && !car.done) {
        car.hop = 0.6;
        car.hopCd = 1.4;
        X.Sound.play('jump');
      }
    },
    update: function (A, dt) {
      if (!dt) return;
      var list = [];
      for (var i = 0; i < A.players.length; i++) {
        var p = A.players[i];
        var car = carOf(p);
        var m = p.mask;
        // La voiture tourne vers le sens où l'on pousse le stick (haut, bas, côtés, diagonales),
        // de moins en moins fort en approchant, pour ne pas zigzaguer.
        var want = X.stickAngle(m);
        var steer = 0;
        if (want !== null) {
          var gap = Math.atan2(Math.sin(want - car.dir), Math.cos(want - car.dir));
          steer = Math.max(-1, Math.min(1, gap / 0.3));
        }
        car.want = want;
        // Avec l'aide, la vitesse de pointe monte un peu (+8 % ou +16 %).
        car.fast = 1 + 0.08 * help(p);
        drive(car, steer, !!(m & X.KEY.FIRE), dt, p);
        if (Math.abs(steer) > 0.6 && car.v > 5 * A.u && Math.random() < 0.5) S.skid.push({ x: car.x, y: car.y, t: 1.2 });
        list.push(car);
      }
      if (S.bot) {
        var bg = S.gates[S.bot.next];
        S.bot.want = Math.atan2(bg.y - S.bot.y, bg.x - S.bot.x);
        // Le robot, sans passer de porte depuis un moment : il tourne en rond autour d'elle
        // (trop vite pour tourner assez court) ou autour d'un meuble. Il freine quand la porte est sur le
        // côté, et saute de temps en temps.
        if (S.bot.next !== S.bot.seen) {
          S.bot.seen = S.bot.next;
          S.bot.stuck = 0;
        }
        S.bot.stuck = (S.bot.stuck || 0) + dt * S.lvl.pace;
        var after = S.lvl.unstick;
        if (S.bot.stuck > after && !S.bot.done) {
          var off = Math.atan2(Math.sin(S.bot.want - S.bot.dir), Math.cos(S.bot.want - S.bot.dir));
          if (Math.abs(off) > 0.9 && S.bot.v > 0) S.bot.v *= Math.max(0, 1 - 3 * dt);
          if (S.bot.stuck > after + 2 && S.bot.hopCd <= 0) {
            S.bot.hop = 0.6;
            S.bot.hopCd = 1.4;
            S.bot.stuck = after + 0.5;
            X.Sound.play('jump');
          }
        }
        var bs = botSteer(S.bot);
        // Robot fort : turbo dans les lignes droites, dès que sa jauge est assez pleine et jusqu'à la vider.
        var bt = S.lvl.turbo && S.bot.straight && S.bot.boost > (S.bot.boosting ? 0 : 0.35);
        S.bot.boosting = bt;
        drive(S.bot, bs, bt, dt * S.lvl.pace, null);
        list.push(S.bot);
      }
      pushApart(list);
      for (i = S.skid.length - 1; i >= 0; i--) {
        S.skid[i].t -= dt;
        if (S.skid[i].t <= 0) S.skid.splice(i, 1);
      }
      var racers = A.players.map(carOf);
      if (racers.length && racers.every(function (c) { return c.done; })) S.finishT = Math.min(S.finishT || 1, 1);
      if (S.finishT) {
        S.finishT -= dt;
        if (S.finishT <= 0) {
          var first = S.order[0];
          // Le gagnant de la fête : le premier arrivé (même s'il a moins de points en tout).
          var winner = null;
          A.players.forEach(function (p) { if (S.cars[p.src] === first) winner = p; });
          X.finish(first === S.bot ? 'Le robot gagne !' : 'Course terminée !', '', first === S.bot ? { label: 'Le robot', color: '#f4f4f8' } : winner || undefined);
        }
      }
    },
    draw: function (c, A, u) {
      // Un parking vu du dessus : bitume, places peintes, plaques d'égout, taches d'huile.
      if (root.ART) {
        root.ART.backdrop(c, A, 'parking');
      } else {
        c.fillStyle = '#3b3f4f';
        c.fillRect(0, 0, A.W, A.H);
      }
      // Le tracé conseillé, en pointillés.
      c.save();
      c.setLineDash([0.35 * u, 0.3 * u]);
      c.strokeStyle = 'rgba(255,255,255,0.35)';
      c.lineWidth = 0.08 * u;
      c.beginPath();
      for (var k = 0; k <= S.gates.length; k++) {
        var g = S.gates[k % S.gates.length];
        if (k) c.lineTo(g.x, g.y);
        else c.moveTo(g.x, g.y);
      }
      c.stroke();
      c.restore();
      for (k = 0; k < S.skid.length; k++) {
        c.fillStyle = 'rgba(0,0,0,' + (0.3 * S.skid[k].t) + ')';
        c.fillRect(S.skid[k].x - 0.06 * u, S.skid[k].y - 0.06 * u, 0.12 * u, 0.12 * u);
      }
      // Les meubles : des blocs de béton bordés de vibreurs rouges et blancs.
      X.drawShapes(c, {
        art: 'ilot', keepLook: true,
        fill: function (pc) { return WORLD.HAZARD[pc.mat] ? (pc.mat === 'eau' ? '#2a7fd4' : '#e0521f') : '#6b6f85'; },
        stroke: '#ffd426', width: 0.1 * u
      });
      for (k = 0; k < S.gates.length; k++) drawGate(c, S.gates[k], u);
      if (S.bot) drawCar(c, S.bot, u, 'R');
      A.players.forEach(function (p) {
        var car = S.cars[p.src];
        if (car) drawCar(c, car, u, String(p.n));
      });
    },
    drawTop: function (c, A, u) {
      // Sous chaque voiture : son tour et sa jauge de turbo.
      A.players.forEach(function (p) {
        var car = S.cars[p.src];
        if (!car) return;
        var tag = car.done ? 'Arrivé !' : 'Tour ' + Math.min(S.laps, car.lap + 1) + '/' + S.laps;
        X.text(c, tag, car.x, car.y + 0.7 * u, 0.24 * u, 'center', p.color);
        c.fillStyle = 'rgba(0,0,0,0.5)';
        c.fillRect(car.x - 0.4 * u, car.y + 0.9 * u, 0.8 * u, 0.1 * u);
        c.fillStyle = '#5ff2ff';
        c.fillRect(car.x - 0.4 * u, car.y + 0.9 * u, 0.8 * u * car.boost, 0.1 * u);
        // Une flèche vers sa prochaine porte.
        if (!car.done) {
          var g = S.gates[car.next];
          var a = Math.atan2(g.y - car.y, g.x - car.x);
          c.fillStyle = p.color;
          c.beginPath();
          c.moveTo(car.x + Math.cos(a) * 0.75 * u, car.y + Math.sin(a) * 0.75 * u);
          c.lineTo(car.x + Math.cos(a + 0.35) * 0.5 * u, car.y + Math.sin(a + 0.35) * 0.5 * u);
          c.lineTo(car.x + Math.cos(a - 0.35) * 0.5 * u, car.y + Math.sin(a - 0.35) * 0.5 * u);
          c.closePath();
          c.fill();
        }
      });
    },
    hudLine: function () {
      return S.bot ? 'Contre le robot' : '';
    },
    padMsg: function () {
      return 'Pousse le stick là où tu veux aller, Turbo pour foncer, Saut pour passer au-dessus d\'un meuble. ' + S.laps + (S.laps > 1 ? ' tours !' : ' tour !');
    }
  });

  function drawGate(c, g, u) {
    var half = 0.85 * u;
    var px = -Math.sin(g.ang) * half;
    var py = Math.cos(g.ang) * half;
    c.save();
    c.lineWidth = 0.12 * u;
    if (g.n === 0) {
      // Ligne d'arrivée en damier.
      for (var i = 0; i < 8; i++) {
        var t0 = i / 8;
        var t1 = (i + 1) / 8;
        c.strokeStyle = i % 2 ? '#020203' : '#ffffff';
        c.beginPath();
        c.moveTo(g.x - px + 2 * px * t0, g.y - py + 2 * py * t0);
        c.lineTo(g.x - px + 2 * px * t1, g.y - py + 2 * py * t1);
        c.stroke();
      }
    } else {
      c.strokeStyle = 'rgba(255,255,255,0.4)';
      c.lineWidth = 0.05 * u;
      c.beginPath();
      c.moveTo(g.x - px, g.y - py);
      c.lineTo(g.x + px, g.y + py);
      c.stroke();
    }
    var COLS = ['#ff4a4a', '#ff9124', '#ffd426', '#2fd16a', '#3d8bff', '#c77dff'];
    c.fillStyle = COLS[g.n % COLS.length];
    c.strokeStyle = '#020203';
    c.lineWidth = 0.04 * u;
    c.beginPath();
    c.arc(g.x - px, g.y - py, 0.14 * u, 0, Math.PI * 2);
    c.arc(g.x + px, g.y + py, 0.14 * u, 0, Math.PI * 2);
    c.fill();
    c.restore();
    X.text(c, g.n === 0 ? '🏁' : String(g.n), g.x + px * 1.4, g.y + py * 1.4, 0.26 * u, 'center', '#ffffff');
  }

  function drawCar(c, car, u, label) {
    var lift = car.hop > 0 ? Math.sin((1 - car.hop / 0.6) * Math.PI) : 0;
    var s = 1 + lift * 0.35;
    c.save();
    // L'ombre reste au sol pendant le saut.
    c.fillStyle = 'rgba(0,0,0,0.35)';
    c.beginPath();
    c.ellipse(car.x + lift * 0.2 * u, car.y + lift * 0.25 * u, 0.4 * u, 0.25 * u, car.dir, 0, Math.PI * 2);
    c.fill();
    c.translate(car.x, car.y);
    c.rotate(car.dir);
    c.scale(s, s);
    c.fillStyle = '#111';
    c.fillRect(-0.3 * u, -0.27 * u, 0.18 * u, 0.08 * u);
    c.fillRect(0.12 * u, -0.27 * u, 0.18 * u, 0.08 * u);
    c.fillRect(-0.3 * u, 0.19 * u, 0.18 * u, 0.08 * u);
    c.fillRect(0.12 * u, 0.19 * u, 0.18 * u, 0.08 * u);
    X.round(c, -0.38 * u, -0.2 * u, 0.76 * u, 0.4 * u, 0.1 * u);
    c.fillStyle = car.color;
    c.fill();
    c.strokeStyle = '#020203';
    c.lineWidth = 0.04 * u;
    c.stroke();
    c.fillStyle = 'rgba(160,220,255,0.9)';
    c.fillRect(0.02 * u, -0.14 * u, 0.14 * u, 0.28 * u);
    if (root.ART) {
      // Bandes de course, reflet, phares et aileron.
      c.fillStyle = 'rgba(255,255,255,0.85)';
      c.fillRect(-0.36 * u, -0.06 * u, 0.36 * u, 0.04 * u);
      c.fillRect(-0.36 * u, 0.02 * u, 0.36 * u, 0.04 * u);
      c.fillStyle = 'rgba(255,255,255,0.35)';
      c.fillRect(-0.3 * u, -0.17 * u, 0.6 * u, 0.05 * u);
      c.fillStyle = '#fff4c2';
      c.fillRect(0.33 * u, -0.17 * u, 0.05 * u, 0.08 * u);
      c.fillRect(0.33 * u, 0.09 * u, 0.05 * u, 0.08 * u);
      c.fillStyle = '#020203';
      c.fillRect(-0.44 * u, -0.22 * u, 0.08 * u, 0.44 * u);
      c.strokeStyle = '#020203';
      c.lineWidth = 0.03 * u;
      c.strokeRect(0.02 * u, -0.14 * u, 0.14 * u, 0.28 * u);
    }
    c.restore();
    X.text(c, label, car.x, car.y - 0.5 * u - lift * 0.2 * u, 0.24 * u, 'center', car.color);
  }
})(this);
