// Petit jeu « Fenêtre magique » : le mur s'ouvre sur un autre monde, en profondeur (collines,
// montagnes, ciel). Les meubles deviennent des cadres de fenêtre en bois, devant ce monde : les
// créatures passent derrière. Chacune demande quelque chose dans une bulle (fruit, poisson ou
// étoile). On choisit avec Changer, on vise la créature et on Lance : plus elle est loin, plus ça
// rapporte. Mauvais cadeau : elle boude. Écrit en ES5.
(function (root) {
  'use strict';

  var ARCADE = root.ARCADE;
  if (!ARCADE) return;
  var X = ARCADE.kit;
  var A = X.A;

  var FOODS = ['fruit', 'poisson', 'etoile'];
  var FOOD_NAMES = { fruit: 'Fruit', poisson: 'Poisson', etoile: 'Étoile' };
  var CREATURE_COLORS = ['#ff9124', '#2fd16a', '#c77dff', '#3d8bff', '#ff7ad9', '#ffd426'];
  var S = { beings: [], shots: [], spawnT: 0, clouds: [], hills: [] };

  // Profondeur z : 0 tout près, 1 à l'horizon. L'horizon est au tiers du mur.
  function horizon() {
    return A.H * 0.36;
  }
  function groundY(z) {
    var hz = horizon();
    return hz + (A.H - hz) * Math.pow(1 - z, 1.6);
  }
  function scaleAt(z) {
    return 1.15 - 0.75 * z;
  }
  // Profondeur d'un point visé à l'écran (au-dessus de l'horizon : au loin, en l'air).
  function zAt(y) {
    var hz = horizon();
    if (y <= hz) return 1;
    return Math.max(0, 1 - Math.pow((y - hz) / (A.H - hz), 1 / 1.6));
  }

  function spawn() {
    var u = A.u;
    var fly = Math.random() < 0.25;
    var z = 0.1 + Math.random() * 0.65;
    var left = Math.random() < 0.5;
    S.beings.push({
      x: left ? -u : A.W + u, z: z, fly: fly, alt: fly ? (1.2 + Math.random() * 2) * u : 0,
      vx: (left ? 1 : -1) * (0.6 + Math.random() * 0.9) * u, want: FOODS[Math.floor(Math.random() * FOODS.length)],
      color: CREATURE_COLORS[Math.floor(Math.random() * CREATURE_COLORS.length)], ph: Math.random() * 6,
      happy: 0, grumpy: 0, gone: false
    });
    S.beings.sort(function (a, b) { return b.z - a.z; });
  }

  function beingY(b) {
    var s = scaleAt(b.z);
    return groundY(b.z) - (b.fly ? b.alt * s + Math.sin(b.ph * 2) * 0.2 * A.u * s : Math.abs(Math.sin(b.ph * 3)) * 0.12 * A.u * s);
  }

  ARCADE.add('fenetre', {
    // Pour les tests : l'état et le centre d'une créature à l'écran.
    state: S,
    target: function (b) { return { x: b.x, y: beingY(b) - 0.7 * A.u * scaleAt(b.z) }; },
    duration: 90,
    start: function () {
      var u = A.u;
      S.beings = [];
      S.shots = [];
      S.spawnT = 0;
      for (var i = 0; i < 5; i++) {
        spawn();
        S.beings[S.beings.length - 1].x = Math.random() * A.W;
      }
      S.beings.sort(function (a, b) { return b.z - a.z; });
      S.clouds = [];
      for (i = 0; i < 6; i++) S.clouds.push({ x: Math.random() * A.W, y: Math.random() * horizon() * 0.8, s: 0.6 + Math.random() });
      S.hills = [];
      for (i = 0; i < 3; i++) S.hills.push({ ph: Math.random() * 6, amp: (0.3 + i * 0.25) * u, f: 1.2 - i * 0.3 });
      A.players.forEach(function (p) { p.food = 0; });
    },
    join: function (A, p) {
      p.food = 0;
    },
    press: function (A, p, bit) {
      if (bit === X.KEY.JUMP) {
        p.food = ((p.food || 0) + 1) % FOODS.length;
        X.Sound.play('click');
        return;
      }
      if (S.shots.filter(function (s) { return s.p === p; }).length >= 2) return;
      S.shots.push({ p: p, food: FOODS[p.food || 0], x0: p.x, y0: A.H + 0.5 * A.u, tx: p.x, ty: p.y, z: zAt(p.y), t: 0, dur: 0.45 + zAt(p.y) * 0.4 });
      X.Sound.play('whoosh');
    },
    update: function (A, dt) {
      if (!dt) return;
      var u = A.u;
      var i;
      S.spawnT -= dt;
      if (S.spawnT <= 0) {
        S.spawnT = 1.6;
        if (S.beings.filter(function (b) { return !b.gone; }).length < 5 + A.players.length) spawn();
      }
      for (i = 0; i < S.clouds.length; i++) {
        S.clouds[i].x += 0.15 * u * dt;
        if (S.clouds[i].x > A.W + 2 * u) S.clouds[i].x = -2 * u;
      }
      for (i = S.beings.length - 1; i >= 0; i--) {
        var b = S.beings[i];
        b.ph += dt;
        b.happy = Math.max(0, b.happy - dt);
        b.grumpy = Math.max(0, b.grumpy - dt);
        var sp = b.happy > 0 ? 0 : b.gone ? 3 : 1;
        b.x += b.vx * scaleAt(b.z) * sp * dt;
        if (b.gone && b.happy <= 0) b.alt += 2 * u * dt;
        if (b.x < -2 * u || b.x > A.W + 2 * u || b.alt > 8 * u) S.beings.splice(i, 1);
      }
      // Les cadeaux volent en s'éloignant, puis tombent sur qui est là.
      for (i = S.shots.length - 1; i >= 0; i--) {
        var s = S.shots[i];
        s.t += dt;
        if (s.t < s.dur) continue;
        S.shots.splice(i, 1);
        var hit = null;
        var best = Infinity;
        for (var k = 0; k < S.beings.length; k++) {
          var bb = S.beings[k];
          if (bb.gone || bb.happy > 0) continue;
          var sc = scaleAt(bb.z);
          var dx = Math.abs(bb.x - s.tx);
          // Le corps est un rond de rayon 0,7 u à cette distance.
          var dy = Math.abs(beingY(bb) - 0.7 * u * sc - s.ty);
          if (dx < 0.9 * u * sc + 0.15 * u && dy < 1.0 * u * sc + 0.15 * u && dx + dy < best) {
            best = dx + dy;
            hit = bb;
          }
        }
        if (!hit) {
          X.sparks(s.tx, s.ty, '#ffffff', 5);
          continue;
        }
        if (hit.want === s.food) {
          var pts = 3 + Math.round(hit.z * 10);
          s.p.pts += pts;
          hit.happy = 1.2;
          hit.gone = true;
          X.Sound.play('chomp');
          X.Sound.play('chime');
          X.sparks(s.tx, s.ty, '#ff7ad9', 16);
          X.toast('Miam ! J' + s.p.n + ' +' + pts, s.p.color);
        } else {
          hit.grumpy = 1.2;
          X.Sound.play('bad');
        }
      }
    },
    draw: function (c, A, u) {
      var hz = horizon();
      // Le ciel de l'autre monde.
      var sky = c.createLinearGradient(0, 0, 0, hz);
      sky.addColorStop(0, '#7b5cff');
      sky.addColorStop(1, '#ffb4d9');
      c.fillStyle = sky;
      c.fillRect(0, 0, A.W, hz + 2);
      // Deux soleils.
      c.fillStyle = '#fff4c2';
      c.beginPath();
      c.arc(A.W * 0.78, hz * 0.45, 0.9 * u, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = 'rgba(255,244,194,0.6)';
      c.beginPath();
      c.arc(A.W * 0.86, hz * 0.3, 0.45 * u, 0, Math.PI * 2);
      c.fill();
      for (var i = 0; i < S.clouds.length; i++) {
        var cl = S.clouds[i];
        var cim = root.ART && root.ART.image('nuage' + ((i % 5) + 1));
        if (cim) {
          // Les nuages dessinés à la main, un peu teintés par le ciel rose.
          var cw = 1.6 * u * cl.s;
          c.globalAlpha = 0.85;
          c.drawImage(cim, cl.x - cw / 2, cl.y - cw * 0.3, cw, (cw * cim.height) / cim.width);
          c.globalAlpha = 1;
          continue;
        }
        c.fillStyle = 'rgba(255,255,255,0.75)';
        c.beginPath();
        c.arc(cl.x, cl.y, 0.5 * u * cl.s, 0, Math.PI * 2);
        c.arc(cl.x + 0.5 * u * cl.s, cl.y + 0.1 * u, 0.4 * u * cl.s, 0, Math.PI * 2);
        c.arc(cl.x - 0.5 * u * cl.s, cl.y + 0.1 * u, 0.35 * u * cl.s, 0, Math.PI * 2);
        c.fill();
      }
      // Montagnes lointaines puis collines, du plus loin au plus près.
      var LAYERS = ['#8f7cd9', '#5fc9a8', '#3fae6a'];
      for (i = 0; i < S.hills.length; i++) {
        var hl = S.hills[i];
        var base = hz + i * 0.35 * u;
        c.fillStyle = LAYERS[i];
        c.beginPath();
        c.moveTo(0, A.H);
        for (var x = 0; x <= A.W + 0.4 * u; x += 0.4 * u) {
          var y = base - hl.amp * (1.5 + Math.sin(x / u * 0.35 * hl.f + hl.ph) + 0.5 * Math.sin(x / u * 0.9 * hl.f + hl.ph * 2));
          c.lineTo(x, y);
        }
        c.lineTo(A.W, A.H);
        c.closePath();
        c.fill();
        if (root.ART) {
          // Un trait d'encre sur la crête et une lumière douce sur le haut, comme une illustration.
          var hg = c.createLinearGradient(0, base - hl.amp * 3, 0, base + 0.8 * u);
          hg.addColorStop(0, 'rgba(255,244,214,0.28)');
          hg.addColorStop(1, 'rgba(255,244,214,0)');
          c.fillStyle = hg;
          c.fill();
          c.strokeStyle = 'rgba(27,18,64,' + (0.25 + i * 0.2) + ')';
          c.lineWidth = Math.max(1, 0.035 * u);
          c.stroke();
        }
      }
      // Le pré, qui descend vers nous.
      var g = c.createLinearGradient(0, hz, 0, A.H);
      g.addColorStop(0, '#5fd47a');
      g.addColorStop(1, '#2a9a4a');
      c.fillStyle = g;
      c.fillRect(0, hz + 0.9 * u, A.W, A.H);
      // Lignes de profondeur dans l'herbe.
      c.strokeStyle = 'rgba(255,255,255,0.12)';
      c.lineWidth = 1;
      for (var z = 0.1; z < 0.95; z += 0.15) {
        c.beginPath();
        c.moveTo(0, groundY(z));
        c.lineTo(A.W, groundY(z));
        c.stroke();
      }
      if (root.ART) drawMeadow(c, u);
      for (i = 0; i < S.beings.length; i++) drawBeing(c, S.beings[i], u);
      // Les meubles : des cadres de fenêtre en bois, devant le paysage.
      X.drawShapes(c, { art: 'bois', fill: '#8a5a32', stroke: '#4a2c14', width: 0.14 * u });
      if (!root.ART) X.drawShapes(c, { stroke: '#c48a52', width: 0.05 * u });
      // Les cadeaux en vol, par-dessus tout (ils partent de chez nous).
      for (i = 0; i < S.shots.length; i++) {
        var s = S.shots[i];
        var k = s.t / s.dur;
        var sx = s.x0 + (s.tx - s.x0) * k;
        var sy = s.y0 + (s.ty - s.y0) * k - Math.sin(k * Math.PI) * 2 * u * (0.5 + s.z);
        var size = (1 - k * (1 - scaleAt(s.z))) * 0.35 * u;
        drawFood(c, s.food, sx, sy, size, A.t * 8);
      }
    },
    drawTop: function (c, A, u) {
      A.players.forEach(function (p) {
        X.crosshair(c, p, 0.3 * u);
        var food = FOODS[p.food || 0];
        drawFood(c, food, p.x + 0.65 * u, p.y + 0.6 * u, 0.22 * u, 0);
        X.text(c, FOOD_NAMES[food], p.x, p.y + 1.05 * u, 0.24 * u, 'center', p.color);
      });
    },
    hudLine: function () {
      return '';
    },
    padMsg: function () {
      return 'Lance à chaque créature ce qu\'elle demande dans sa bulle. Changer : fruit, poisson ou étoile.';
    }
  });

  // Le pré : des touffes d'herbe et des fleurs, plus grandes près de nous (toujours au même
  // endroit, tirées d'une graine fixe).
  function drawMeadow(c, u) {
    var rnd = root.ART.rng(4242);
    var FLOWERS = ['#fff4c2', '#ff7ad9', '#ffd426', '#ffffff'];
    for (var n = 0; n < 70; n++) {
      var z = Math.pow(rnd(), 0.7) * 0.92;
      var gx = rnd() * A.W;
      var gy = groundY(z);
      var s = scaleAt(z) * 0.22 * u;
      c.strokeStyle = 'rgba(20,90,40,' + (0.75 - z * 0.4) + ')';
      c.lineWidth = Math.max(1, s * 0.18);
      c.beginPath();
      for (var b = -2; b <= 2; b++) {
        c.moveTo(gx + b * s * 0.25, gy);
        c.quadraticCurveTo(gx + b * s * 0.35, gy - s * 0.6, gx + b * s * 0.55 + Math.sin(A.t * 1.5 + n) * s * 0.1, gy - s * (1 - Math.abs(b) * 0.15));
      }
      c.stroke();
      if (n % 4 === 0) {
        c.fillStyle = FLOWERS[n % FLOWERS.length];
        c.beginPath();
        c.arc(gx + s * 0.4, gy - s * 1.05, s * 0.22, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = '#ff9124';
        c.beginPath();
        c.arc(gx + s * 0.4, gy - s * 1.05, s * 0.08, 0, Math.PI * 2);
        c.fill();
      }
    }
  }

  function drawFood(c, food, x, y, s, rot) {
    c.save();
    c.translate(x, y);
    if (food === 'fruit') {
      c.fillStyle = '#ff4a4a';
      c.beginPath();
      c.arc(0, 0, s, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#2fd16a';
      c.beginPath();
      c.ellipse(s * 0.35, -s * 0.95, s * 0.4, s * 0.18, -0.5, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = 'rgba(255,255,255,0.6)';
      c.beginPath();
      c.arc(-s * 0.35, -s * 0.3, s * 0.25, 0, Math.PI * 2);
      c.fill();
    } else if (food === 'poisson') {
      c.rotate(rot * 0.2);
      c.fillStyle = '#3d8bff';
      c.beginPath();
      c.ellipse(0, 0, s * 1.1, s * 0.6, 0, 0, Math.PI * 2);
      c.fill();
      c.beginPath();
      c.moveTo(-s * 0.9, 0);
      c.lineTo(-s * 1.6, -s * 0.6);
      c.lineTo(-s * 1.6, s * 0.6);
      c.closePath();
      c.fill();
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.arc(s * 0.5, -s * 0.1, s * 0.18, 0, Math.PI * 2);
      c.fill();
    } else {
      c.rotate(rot * 0.3);
      X.K.star(c, 0, 0, s * 1.2, '#ffd426');
    }
    c.restore();
  }

  function drawBeing(c, b, u) {
    var s = scaleAt(b.z);
    var x = b.x;
    var y = beingY(b);
    var r = 0.7 * u * s;
    var fog = b.z * 0.45;
    c.save();
    // L'ombre au sol.
    c.fillStyle = 'rgba(0,0,0,' + (0.25 * (1 - fog)) + ')';
    c.beginPath();
    c.ellipse(x, groundY(b.z), r * 0.9, r * 0.25, 0, 0, Math.PI * 2);
    c.fill();
    c.globalAlpha = 1 - fog * 0.5;
    var dir = b.vx >= 0 ? 1 : -1;
    // Le corps tout rond, deux oreilles (ou des ailes pour ceux qui volent).
    c.fillStyle = b.color;
    if (b.fly) {
      var flap = Math.sin(b.ph * 14) * 0.6;
      c.beginPath();
      c.ellipse(x - r * 0.8, y - r * 1.1, r * 0.7, r * 0.3, -0.5 - flap, 0, Math.PI * 2);
      c.ellipse(x + r * 0.8, y - r * 1.1, r * 0.7, r * 0.3, 0.5 + flap, 0, Math.PI * 2);
      c.fill();
    } else {
      c.beginPath();
      c.ellipse(x - r * 0.45, y - r * 1.75, r * 0.2, r * 0.45, -0.2, 0, Math.PI * 2);
      c.ellipse(x + r * 0.45, y - r * 1.75, r * 0.2, r * 0.45, 0.2, 0, Math.PI * 2);
      c.fill();
    }
    c.beginPath();
    c.arc(x, y - r, r, 0, Math.PI * 2);
    c.fill();
    if (root.ART) {
      // Un ventre plus clair, un reflet, des joues roses et un vrai contour d'encre.
      var bg = c.createRadialGradient(x - r * 0.35, y - r * 1.35, r * 0.1, x, y - r, r * 1.05);
      bg.addColorStop(0, 'rgba(255,255,255,0.25)');
      bg.addColorStop(0.6, 'rgba(255,255,255,0)');
      bg.addColorStop(1, 'rgba(0,0,0,0.22)');
      c.fillStyle = bg;
      c.fill();
      c.save();
      c.clip();
      c.fillStyle = 'rgba(255,255,255,0.22)';
      c.beginPath();
      c.ellipse(x, y - r * 0.3, r * 0.6, r * 0.42, 0, 0, Math.PI * 2);
      c.fill();
      c.restore();
      c.fillStyle = 'rgba(255,255,255,0.55)';
      c.beginPath();
      c.ellipse(x - r * 0.45, y - r * 1.5, r * 0.22, r * 0.12, -0.6, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = 'rgba(255,90,140,0.45)';
      c.beginPath();
      c.arc(x + dir * r * 0.25 - r * 0.5, y - r * 0.85, r * 0.13, 0, Math.PI * 2);
      c.arc(x + dir * r * 0.25 + r * 0.5, y - r * 0.85, r * 0.13, 0, Math.PI * 2);
      c.fill();
      c.beginPath();
      c.arc(x, y - r, r, 0, Math.PI * 2);
      c.strokeStyle = '#1b1240';
      c.lineWidth = Math.max(1, 0.06 * u * s);
    } else {
      c.strokeStyle = 'rgba(0,0,0,0.35)';
      c.lineWidth = Math.max(1, 0.04 * u * s);
    }
    c.stroke();
    // Les yeux et la bouche selon l'humeur.
    var ex = x + dir * r * 0.25;
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.arc(ex - r * 0.28, y - r * 1.15, r * 0.22, 0, Math.PI * 2);
    c.arc(ex + r * 0.28, y - r * 1.15, r * 0.22, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#1b1240';
    c.beginPath();
    c.arc(ex - r * 0.25 + dir * r * 0.06, y - r * 1.12, r * 0.1, 0, Math.PI * 2);
    c.arc(ex + r * 0.31 + dir * r * 0.06, y - r * 1.12, r * 0.1, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#1b1240';
    c.lineWidth = Math.max(1, 0.05 * u * s);
    c.beginPath();
    if (b.happy > 0) c.arc(ex, y - r * 0.8, r * 0.3, 0.1 * Math.PI, 0.9 * Math.PI);
    else if (b.grumpy > 0) c.arc(ex, y - r * 0.45, r * 0.25, 1.15 * Math.PI, 1.85 * Math.PI);
    else {
      c.moveTo(ex - r * 0.15, y - r * 0.7);
      c.lineTo(ex + r * 0.15, y - r * 0.7);
    }
    c.stroke();
    c.restore();
    // La bulle : ce qu'elle veut (ou un cœur si elle est contente).
    if (b.gone && b.happy <= 0) return;
    var bx = x + r * 0.9;
    var by = y - r * 2.6;
    var br = Math.max(0.22 * u, 0.42 * u * s);
    c.save();
    c.fillStyle = 'rgba(255,255,255,0.92)';
    c.strokeStyle = '#1b1240';
    c.lineWidth = Math.max(1, 0.035 * u);
    c.beginPath();
    c.arc(bx, by, br, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.beginPath();
    c.arc(bx - br * 0.9, by + br * 1.1, br * 0.18, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.restore();
    if (b.happy > 0) X.text(c, '♥', bx, by, br * 1.3, 'center', '#ff4a7a');
    else if (b.grumpy > 0) X.text(c, '✗', bx, by, br * 1.2, 'center', '#ff4a4a');
    else drawFood(c, b.want, bx, by, br * 0.55, 0);
  }
})(this);
