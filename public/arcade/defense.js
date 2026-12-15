// Petit jeu « Défense de base » : un cristal est posé sur un meuble ; des monstres arrivent par
// vagues et marchent le long des vraies formes pour l'atteindre (ils sautent les marches), des
// chauves-souris volent droit dessus. On vise un sol avec le téléphone et on appuie sur Poser pour
// construire une tour (Changer : arc, givre ou canon) ; Poser sur une tour l'améliore. L'or est
// commun à l'équipe ; les points vont au joueur dont la tour a vaincu le monstre. Écrit en ES5.
(function (root) {
  'use strict';

  var ARCADE = root.ARCADE;
  if (!ARCADE) return;
  var X = ARCADE.kit;
  var A = X.A;
  var WORLD = X.WORLD;

  var TOWERS = {
    arc: { label: 'Arc', cost: 40, range: 3.6, rate: 0.75, dmg: 1, color: '#ffd23f' },
    givre: { label: 'Givre', cost: 50, range: 2.6, rate: 1, dmg: 0.4, slow: true, color: '#8fe3ff' },
    canon: { label: 'Canon', cost: 70, range: 3.1, rate: 1.7, dmg: 2.2, splash: 1.1, ground: true, color: '#ff8a3d' }
  };
  var ORDER = ['arc', 'givre', 'canon'];
  var UPGRADE = 50;
  var WAVES = 10;
  var CRYSTAL = 20;

  var S = {};

  function reset() {
    S.lay = WORLD.layout(A.world, 1);
    S.gold = 120;
    S.hp = CRYSTAL;
    S.wave = 0;
    S.toSpawn = 0;
    S.spawnT = 0;
    S.breakT = 4;
    S.foes = [];
    S.towers = [];
    S.shots = [];
    S.spawns = [];
    if (!S.lay) return;
    var c = S.lay.goal;
    S.crystal = { x: c.x, y: c.y };
    // Départs des monstres : les sols les plus éloignés du cristal.
    var list = X.spots(0.8 * A.u).filter(function (s) { return Math.abs(s.x - c.x) > A.W * 0.3; });
    list.sort(function (a, b) { return Math.abs(b.x - c.x) - Math.abs(a.x - c.x); });
    S.spawns = list.slice(0, 4);
    if (!S.spawns.length) S.spawns = [{ x: c.x < A.W / 2 ? A.W - A.u : A.u, y: A.H * 0.3 }];
  }

  function spawnFoe() {
    var u = A.u;
    var w = S.wave;
    var r = Math.random();
    var kind = w >= 2 && r < 0.25 ? 'chauve' : w >= 3 && r < 0.45 ? 'costaud' : 'gobelin';
    var sp = S.spawns[Math.floor(Math.random() * S.spawns.length)];
    var hpBase = { gobelin: 3, costaud: 9, chauve: 2 }[kind] * (1 + w * 0.12);
    var f = {
      kind: kind, x: sp.x, y: sp.y - 0.05 * u, vx: 0, vy: 0, w: (kind === 'costaud' ? 0.8 : 0.5) * u, h: (kind === 'costaud' ? 0.9 : 0.6) * u,
      onGround: false, floor: null, hp: hpBase, max: hpBase, speed: { gobelin: 1.5, costaud: 0.95, chauve: 1.7 }[kind] * u,
      slow: 0, age: 0, ph: Math.random() * 6, fly: kind === 'chauve', stuck: 0, lastX: sp.x
    };
    if (f.fly) f.y = Math.max(u, sp.y - 2 * u);
    S.foes.push(f);
    for (var i = 0; i < 8; i++) X.particle(f.x, f.y - 0.3 * u, (Math.random() - 0.5) * 2 * u, -Math.random() * 2 * u, 0.6, '#b38cff', 0.08 * u, 0);
  }

  function towerAt(x, y) {
    for (var i = 0; i < S.towers.length; i++) {
      var t = S.towers[i];
      if (Math.abs(t.x - x) < 0.6 * A.u && y > t.y - 1.4 * A.u && y < t.y + 0.4 * A.u) return t;
    }
    return null;
  }

  // Où la tour se poserait sous le pointeur : le premier sol en dessous.
  function siteFor(p) {
    var u = A.u;
    var hit = WORLD.floorAt(A.world, p.x, p.y - 0.4 * u, A.H + u);
    if (!hit) return { ok: false };
    var x = p.x;
    var y = hit.y;
    var ok = !WORLD.inHazard(A.world, x, y - 0.2 * u) && !WORLD.insideSolid(A.world, x, y - 0.6 * u);
    for (var i = 0; ok && i < S.towers.length; i++) if (Math.abs(S.towers[i].x - x) < 0.9 * u && Math.abs(S.towers[i].y - y) < u) ok = false;
    if (S.crystal && Math.abs(S.crystal.x - x) < 0.9 * u && Math.abs(S.crystal.y - y) < u) ok = false;
    return { ok: ok, x: x, y: y };
  }

  function kill(f, owner) {
    f.dead = true;
    var bonus = f.kind === 'costaud' ? 15 : 6;
    S.gold += bonus;
    if (owner) owner.pts += f.kind === 'costaud' ? 30 : 10;
    X.sparks(f.x, f.y - f.h / 2, f.kind === 'chauve' ? '#b38cff' : '#7dff8a', 12);
    X.Sound.play('explode8');
  }

  function stepFoe(f, dt) {
    var u = A.u;
    var c = S.crystal;
    f.age += dt;
    f.ph += dt;
    f.slow = Math.max(0, f.slow - dt);
    var speed = f.speed * (f.slow > 0 ? 0.45 : 1);
    // Un monstre coincé trop longtemps se met à voler : la vague finit toujours.
    if (!f.fly && f.age > 14) f.fly = true;
    if (f.fly) {
      var dx = c.x - f.x;
      var dy = c.y - 0.5 * u - f.y;
      var d = Math.sqrt(dx * dx + dy * dy) || 1;
      f.x += (dx / d) * speed * dt;
      f.y += (dy / d) * speed * dt + Math.sin(f.ph * 5) * 0.6 * u * dt;
    } else {
      var dir = c.x > f.x ? 1 : -1;
      f.vx = dir * speed;
      var ev = WORLD.moveBody(A.world, f, dt, 1);
      if ((ev.wall || Math.abs(f.x - f.lastX) < 0.002 * u) && f.onGround) {
        f.stuck += dt;
        if (f.stuck > 0.15) {
          f.vy = -0.85 * X.K.JUMP_V * u;
          f.onGround = false;
          f.floor = null;
          f.stuck = 0;
        }
      } else f.stuck = 0;
      f.lastX = f.x;
      if (WORLD.inHazard(A.world, f.x, f.y - 0.1 * u) || f.y - f.h > A.H + u) {
        // Tombé dans l'eau ou dans le vide : il repart d'un point de départ.
        var sp = S.spawns[Math.floor(Math.random() * S.spawns.length)];
        f.x = sp.x;
        f.y = sp.y - 0.05 * u;
        f.vx = f.vy = 0;
        f.onGround = false;
        f.floor = null;
      }
    }
    if (Math.abs(f.x - c.x) < 0.7 * u && Math.abs(f.y - f.h / 2 - (c.y - 0.6 * u)) < 1 * u) {
      f.dead = true;
      S.hp -= f.kind === 'costaud' ? 3 : 1;
      X.Sound.play('hurt');
      X.sparks(c.x, c.y - 0.6 * u, '#ff5a5f', 16);
      X.emit('hurt');
    }
  }

  function stepTower(t, dt) {
    var u = A.u;
    var def = TOWERS[t.kind];
    t.cool -= dt;
    var range = (def.range + 0.5 * (t.lvl - 1)) * u;
    if (def.slow) {
      S.foes.forEach(function (f) {
        if (!f.dead && Math.abs(f.x - t.x) < range && Math.abs(f.y - t.y) < range) f.slow = 0.4;
      });
    }
    if (t.cool > 0) return;
    var best = null;
    var bd = range * range;
    for (var i = 0; i < S.foes.length; i++) {
      var f = S.foes[i];
      if (f.dead || (def.ground && f.kind === 'chauve')) continue;
      var dx = f.x - t.x;
      var dy = f.y - f.h / 2 - (t.y - 1.1 * u);
      var d = dx * dx + dy * dy;
      if (d < bd) {
        bd = d;
        best = f;
      }
    }
    if (!best) return;
    t.cool = def.rate;
    t.aim = Math.atan2(best.y - best.h / 2 - (t.y - 1.1 * u), best.x - t.x);
    S.shots.push({
      x: t.x, y: t.y - 1.1 * u, target: best, kind: t.kind, dmg: def.dmg * Math.pow(1.5, t.lvl - 1), splash: def.splash ? def.splash * u : 0,
      speed: (t.kind === 'canon' ? 7 : 12) * u, owner: t.owner, life: 2
    });
    X.Sound.tone(t.kind === 'canon' ? 'sawtooth' : 'triangle', t.kind === 'canon' ? 160 : 900, t.kind === 'canon' ? 60 : 500, 0.08, 0.04);
  }

  function stepShot(s, dt) {
    var u = A.u;
    var f = s.target;
    s.life -= dt;
    if (!f || f.dead || s.life <= 0) {
      s.dead = true;
      return;
    }
    var dx = f.x - s.x;
    var dy = f.y - f.h / 2 - s.y;
    var d = Math.sqrt(dx * dx + dy * dy) || 1;
    if (d < s.speed * dt + 0.2 * u) {
      s.dead = true;
      var hit = s.splash ? S.foes.filter(function (o) { return !o.dead && Math.abs(o.x - f.x) < s.splash && Math.abs(o.y - f.y) < s.splash; }) : [f];
      hit.forEach(function (o) {
        o.hp -= s.dmg;
        if (s.kind === 'givre') o.slow = 1.5;
        if (o.hp <= 0) kill(o, s.owner);
      });
      if (s.splash) X.sparks(f.x, f.y - f.h / 2, '#ff8a3d', 10);
      return;
    }
    s.x += (dx / d) * s.speed * dt;
    s.y += (dy / d) * s.speed * dt;
  }

  ARCADE.add('defense', {
    start: function () {
      reset();
      A.players.forEach(function (p) { p.tower = p.tower || 'arc'; });
    },
    join: function (A, p) {
      p.tower = 'arc';
    },
    press: function (A, p, bit) {
      if (!S.lay) return;
      if (bit === X.KEY.JUMP) {
        p.tower = ORDER[(ORDER.indexOf(p.tower || 'arc') + 1) % ORDER.length];
        X.Sound.play('click');
        return;
      }
      var t = towerAt(p.x, p.y);
      if (t) {
        if (t.lvl >= 3) return X.toast('Tour déjà au maximum', '#ffd0a0');
        if (S.gold < UPGRADE) return X.toast('Pas assez d\'or (' + UPGRADE + ')', '#ffd0a0');
        S.gold -= UPGRADE;
        t.lvl++;
        X.Sound.play('powerup');
        X.sparks(t.x, t.y - 1.1 * A.u, '#ffe066', 12);
        return;
      }
      var def = TOWERS[p.tower || 'arc'];
      var site = siteFor(p);
      if (!site.ok) {
        X.Sound.play('bad');
        return;
      }
      if (S.gold < def.cost) {
        X.toast('Pas assez d\'or : ' + def.label + ' coûte ' + def.cost, '#ffd0a0');
        X.Sound.play('bad');
        return;
      }
      S.gold -= def.cost;
      S.towers.push({ x: site.x, y: site.y, kind: p.tower || 'arc', lvl: 1, cool: 0, owner: p, aim: -Math.PI / 2 });
      X.Sound.play('blocks');
      X.sparks(site.x, site.y - 0.5 * A.u, def.color, 10);
    },
    update: function (A, dt) {
      if (!dt || !S.lay) return;
      var i;
      if (S.toSpawn > 0) {
        S.spawnT -= dt;
        if (S.spawnT <= 0) {
          S.spawnT = Math.max(0.5, 1.3 - S.wave * 0.06);
          S.toSpawn--;
          spawnFoe();
        }
      } else if (!S.foes.length) {
        if (S.wave >= WAVES) {
          X.finish('Victoire ! Le cristal est sauvé', 'Les ' + WAVES + ' vagues sont repoussées',
            A.players.length > 1 ? { label: 'L\'équipe', color: '#ffd426', team: true } : undefined);
          return;
        }
        S.breakT -= dt;
        if (S.breakT <= 0) {
          S.wave++;
          S.toSpawn = 4 + S.wave * 2;
          S.spawnT = 0;
          S.breakT = 6;
          S.gold += 20;
          X.toast('Vague ' + S.wave + ' !', '#ff8a8a');
          X.Sound.play('roar');
        }
      }
      for (i = 0; i < S.foes.length; i++) if (!S.foes[i].dead) stepFoe(S.foes[i], dt);
      for (i = 0; i < S.towers.length; i++) stepTower(S.towers[i], dt);
      for (i = 0; i < S.shots.length; i++) stepShot(S.shots[i], dt);
      S.foes = S.foes.filter(function (f) { return !f.dead; });
      S.shots = S.shots.filter(function (s) { return !s.dead; });
      if (S.hp <= 0) {
        S.hp = 0;
        X.finish('Le cristal est détruit…', 'Vous avez tenu jusqu\'à la vague ' + S.wave, false, true);
      }
    },
    draw: function (c, A, u) {
      // Au crépuscule, devant un château : les meubles sont des rochers moussus.
      if (root.ART) {
        root.ART.backdrop(c, A, 'crepuscule');
      } else {
        var g = c.createLinearGradient(0, 0, 0, A.H);
        g.addColorStop(0, '#2b1d3a');
        g.addColorStop(1, '#3a2a1c');
        c.fillStyle = g;
        c.fillRect(0, 0, A.W, A.H);
      }
      X.drawShapes(c, {
        art: 'mousse',
        fill: function (pc) { return WORLD.HAZARD[pc.mat] ? (pc.mat === 'lave' ? '#a8320f' : '#1f5a8a') : '#5b5b66'; },
        stroke: '#2c2c33', width: 0.08 * u
      });
      if (!S.lay) return;
      var i;
      // Départs : des portails violets.
      for (i = 0; i < S.spawns.length; i++) {
        var sp = S.spawns[i];
        var pg = c.createRadialGradient(sp.x, sp.y - 0.6 * u, 0, sp.x, sp.y - 0.6 * u, 0.8 * u);
        pg.addColorStop(0, 'rgba(200,150,255,0.6)');
        pg.addColorStop(1, 'rgba(120,60,200,0)');
        c.fillStyle = pg;
        c.fillRect(sp.x - 0.8 * u, sp.y - 1.4 * u, 1.6 * u, 1.6 * u);
      }
      drawCrystal(c, u);
      for (i = 0; i < S.towers.length; i++) drawTower(c, S.towers[i], u);
      for (i = 0; i < S.foes.length; i++) drawFoe(c, S.foes[i], u);
      for (i = 0; i < S.shots.length; i++) {
        var s = S.shots[i];
        c.fillStyle = TOWERS[s.kind].color;
        c.beginPath();
        c.arc(s.x, s.y, (s.kind === 'canon' ? 0.13 : 0.07) * u, 0, Math.PI * 2);
        c.fill();
      }
    },
    drawTop: function (c, A, u) {
      if (!S.lay) return;
      for (var i = 0; i < A.players.length; i++) {
        var p = A.players[i];
        var def = TOWERS[p.tower || 'arc'];
        var over = towerAt(p.x, p.y);
        if (!over) {
          var site = siteFor(p);
          if (site.x != null) {
            c.globalAlpha = 0.45;
            c.strokeStyle = site.ok && S.gold >= def.cost ? def.color : '#ff5a5f';
            c.lineWidth = 0.06 * u;
            c.strokeRect(site.x - 0.3 * u, site.y - 1.1 * u, 0.6 * u, 1.1 * u);
            c.beginPath();
            c.arc(site.x, site.y - 1.1 * u, def.range * u, 0, Math.PI * 2);
            c.stroke();
            c.globalAlpha = 1;
          }
        }
        X.crosshair(c, p, 0.3 * u);
        X.text(c, over ? 'Améliorer (' + UPGRADE + ')' : def.label + ' ' + def.cost, p.x, p.y + 0.7 * u, 0.26 * u, 'center', p.color);
      }
    },
    hudLine: function () {
      if (!S.lay) return 'Pose des formes pour jouer';
      return '💰 ' + S.gold + '   💎 ' + S.hp + '/' + CRYSTAL + '   Vague ' + S.wave + '/' + WAVES +
        (S.toSpawn === 0 && !S.foes.length && S.wave < WAVES ? ' · prochaine dans ' + Math.ceil(S.breakT) + ' s' : '');
    },
    padMsg: function () {
      return S.lay ? 'Or ' + S.gold + ' · cristal ' + S.hp + ' · vague ' + S.wave : '';
    }
  });

  function drawCrystal(c, u) {
    var x = S.crystal.x;
    var y = S.crystal.y;
    var hurt = S.hp / CRYSTAL;
    var glow = c.createRadialGradient(x, y - 0.7 * u, 0, x, y - 0.7 * u, 1.6 * u);
    glow.addColorStop(0, 'rgba(120,230,255,' + (0.35 * hurt + 0.1).toFixed(2) + ')');
    glow.addColorStop(1, 'rgba(120,230,255,0)');
    c.fillStyle = glow;
    c.fillRect(x - 1.6 * u, y - 2.3 * u, 3.2 * u, 3.2 * u);
    var h = 1.3 * u;
    var w = 0.45 * u;
    var bob = Math.sin(A.t * 2) * 0.06 * u;
    c.fillStyle = hurt > 0.3 ? '#7fe6ff' : '#ff9a9a';
    c.beginPath();
    c.moveTo(x, y - h + bob);
    c.lineTo(x + w, y - h * 0.45 + bob);
    c.lineTo(x, y - 0.05 * u + bob);
    c.lineTo(x - w, y - h * 0.45 + bob);
    c.closePath();
    c.fill();
    if (root.ART) {
      c.strokeStyle = '#020203';
      c.lineWidth = Math.max(1.5, 0.05 * u);
      c.lineJoin = 'round';
      c.stroke();
      c.fillStyle = 'rgba(0,40,80,0.25)';
      c.beginPath();
      c.moveTo(x, y - h + bob);
      c.lineTo(x + w, y - h * 0.45 + bob);
      c.lineTo(x, y - 0.05 * u + bob);
      c.closePath();
      c.fill();
      root.ART.sparkle(c, x - w * 0.35, y - h * 0.7 + bob, 0.2 * u * (0.5 + 0.5 * Math.sin(A.t * 3)), '#ffffff');
    }
    c.fillStyle = 'rgba(255,255,255,0.55)';
    c.beginPath();
    c.moveTo(x, y - h + bob);
    c.lineTo(x + w * 0.4, y - h * 0.45 + bob);
    c.lineTo(x, y - h * 0.3 + bob);
    c.closePath();
    c.fill();
  }

  // Une tour de pierre : briques des ruines, créneaux, chaperon, l'arme qui vise, un drapeau.
  function drawTowerArt(c, t, u) {
    var ART = root.ART;
    var def = TOWERS[t.kind];
    var x = t.x;
    var y = t.y;
    var w = 0.62 * u;
    var h = 1.0 * u;
    var INK = '#020203';
    c.save();
    c.fillStyle = 'rgba(0,0,0,0.35)';
    c.fillRect(x - w / 2 + 0.08 * u, y - h + 0.1 * u, w, h);
    var pat = ART.pattern(c, 'briqueSombre', 1.1 * u, A.dpr, true);
    c.fillStyle = pat || '#6e655a';
    c.fillRect(x - w / 2, y - h, w, h);
    var g = c.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
    g.addColorStop(0, 'rgba(255,255,255,0.18)');
    g.addColorStop(0.6, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.35)');
    c.fillStyle = g;
    c.fillRect(x - w / 2, y - h, w, h);
    // Créneaux.
    c.fillStyle = '#8a9aa8';
    for (var k = 0; k < 3; k++) c.fillRect(x - w / 2 - 0.04 * u + k * 0.27 * u, y - h - 0.2 * u, 0.18 * u, 0.22 * u);
    c.fillRect(x - w / 2 - 0.06 * u, y - h - 0.04 * u, w + 0.12 * u, 0.1 * u);
    c.strokeStyle = INK;
    c.lineWidth = Math.max(1.2, 0.04 * u);
    c.strokeRect(x - w / 2, y - h, w, h);
    for (k = 0; k < 3; k++) c.strokeRect(x - w / 2 - 0.04 * u + k * 0.27 * u, y - h - 0.2 * u, 0.18 * u, 0.22 * u);
    // Une fenêtre éclairée.
    c.fillStyle = '#1a1020';
    c.fillRect(x - 0.07 * u, y - h * 0.62, 0.14 * u, 0.24 * u);
    c.fillStyle = 'rgba(255,200,110,' + (0.6 + 0.3 * Math.sin(A.t * 5 + x)).toFixed(2) + ')';
    c.fillRect(x - 0.05 * u, y - h * 0.6, 0.1 * u, 0.2 * u);
    // L'arme qui vise.
    c.translate(x, y - h - 0.05 * u);
    c.rotate(t.aim);
    c.fillStyle = INK;
    c.fillRect(-0.02 * u, -0.1 * u, 0.48 * u, 0.2 * u);
    c.fillStyle = def.color;
    c.fillRect(0, -0.07 * u, 0.44 * u, 0.14 * u);
    c.fillStyle = 'rgba(255,255,255,0.5)';
    c.fillRect(0, -0.07 * u, 0.44 * u, 0.04 * u);
    c.restore();
    // Le fanion du joueur qui l'a construite, et ses étoiles de niveau.
    var col = t.owner ? t.owner.color : '#ffffff';
    c.strokeStyle = INK;
    c.lineWidth = Math.max(1, 0.03 * u);
    c.beginPath();
    c.moveTo(x + w / 2 - 0.05 * u, y - h - 0.2 * u);
    c.lineTo(x + w / 2 - 0.05 * u, y - h - 0.7 * u);
    c.stroke();
    var wave = Math.sin(A.t * 6 + x) * 0.04 * u;
    c.fillStyle = col;
    c.beginPath();
    c.moveTo(x + w / 2 - 0.05 * u, y - h - 0.7 * u);
    c.lineTo(x + w / 2 + 0.3 * u, y - h - 0.6 * u + wave);
    c.lineTo(x + w / 2 - 0.05 * u, y - h - 0.48 * u);
    c.closePath();
    c.fill();
    c.stroke();
    for (k = 0; k < t.lvl; k++) X.K.star(c, x - 0.18 * u + k * 0.18 * u, y - 0.25 * u, 0.09 * u, col);
  }

  function drawTower(c, t, u) {
    if (root.ART) {
      drawTowerArt(c, t, u);
      return;
    }
    var def = TOWERS[t.kind];
    var x = t.x;
    var y = t.y;
    c.fillStyle = '#8a7f72';
    c.fillRect(x - 0.28 * u, y - 0.95 * u, 0.56 * u, 0.95 * u);
    c.fillStyle = '#6e655a';
    for (var k = 0; k < 3; k++) c.fillRect(x - 0.33 * u + k * 0.24 * u, y - 1.1 * u, 0.18 * u, 0.18 * u);
    c.save();
    c.translate(x, y - 1.1 * u);
    c.rotate(t.aim);
    c.fillStyle = def.color;
    c.fillRect(0, -0.07 * u, 0.4 * u, 0.14 * u);
    c.restore();
    c.fillStyle = t.owner ? t.owner.color : '#fff';
    for (k = 0; k < t.lvl; k++) X.K.star(c, x - 0.2 * u + k * 0.2 * u, y - 0.45 * u, 0.08 * u, t.owner ? t.owner.color : '#fff');
  }

  // Les monstres des planches (pixels, sans lissage) : gobelin, orc costaud, chauve-souris.
  var FOE_SPRITES = { gobelin: 'm-gobelin', costaud: 'm-orc-grand', chauve: 'm-chauve-souris' };

  function drawFoeArt(c, f, u) {
    var ART = root.ART;
    var name = FOE_SPRITES[f.kind] || 'm-gobelin';
    if (!ART.sprite(name)) return false;
    var x = f.x;
    var y = f.y;
    var bob = f.fly ? Math.sin(f.ph * 10) * 0.08 * u : -Math.abs(Math.sin(f.ph * 8)) * 0.05 * u;
    var h = f.kind === 'costaud' ? 1.05 * u : f.fly ? 0.75 * u : 0.75 * u;
    // Ombre au sol.
    if (!f.fly) {
      c.fillStyle = 'rgba(0,0,0,0.35)';
      c.beginPath();
      if (c.ellipse) c.ellipse(x, y, f.w * 0.55, 0.08 * u, 0, 0, Math.PI * 2);
      c.fill();
    }
    var flip = (f.vx || 0) < 0;
    if (f.slow > 0) {
      c.save();
      c.shadowColor = '#bff2ff';
      c.shadowBlur = 12;
      ART.drawSprite(c, name, x, y + bob, h, { flip: flip, pixel: true });
      c.restore();
      c.fillStyle = 'rgba(190,240,255,0.35)';
      c.fillRect(x - f.w / 2, y - h + bob, f.w, h);
    } else {
      ART.drawSprite(c, name, x, y + bob, h, { flip: flip, pixel: true });
    }
    // Barre de vie, cernée d'encre.
    var bw = 0.6 * u;
    var by = y - h - 0.22 * u + bob;
    c.fillStyle = '#020203';
    c.fillRect(x - bw / 2 - 1.5, by - 1.5, bw + 3, 0.09 * u + 3);
    c.fillStyle = '#3a1218';
    c.fillRect(x - bw / 2, by, bw, 0.09 * u);
    c.fillStyle = f.hp / f.max > 0.4 ? '#2fd16a' : '#ff9124';
    c.fillRect(x - bw / 2, by, (bw * Math.max(0, f.hp)) / f.max, 0.09 * u);
    return true;
  }

  function drawFoe(c, f, u) {
    if (root.ART && drawFoeArt(c, f, u)) return;
    var x = f.x;
    var y = f.y;
    if (f.kind === 'chauve' || f.fly) {
      var flap = Math.sin(f.ph * 18) * 0.25 * u;
      c.fillStyle = f.kind === 'chauve' ? '#6b3fa0' : '#3fa05a';
      c.beginPath();
      c.moveTo(x, y - 0.2 * u);
      c.quadraticCurveTo(x - 0.4 * u, y - 0.5 * u - flap, x - 0.6 * u, y - 0.1 * u);
      c.quadraticCurveTo(x - 0.3 * u, y - 0.15 * u, x, y);
      c.quadraticCurveTo(x + 0.3 * u, y - 0.15 * u, x + 0.6 * u, y - 0.1 * u);
      c.quadraticCurveTo(x + 0.4 * u, y - 0.5 * u - flap, x, y - 0.2 * u);
      c.fill();
    } else {
      var bob = Math.abs(Math.sin(f.ph * 8)) * 0.06 * u;
      c.fillStyle = f.kind === 'costaud' ? '#b8443a' : '#4caf50';
      c.beginPath();
      c.ellipse ? c.ellipse(x, y - f.h / 2 - bob, f.w / 2, f.h / 2, 0, 0, Math.PI * 2) : c.arc(x, y - f.h / 2, f.w / 2, 0, Math.PI * 2);
      c.fill();
    }
    if (f.slow > 0) {
      c.strokeStyle = '#bff2ff';
      c.lineWidth = 0.04 * u;
      c.strokeRect(x - f.w / 2, y - f.h, f.w, f.h);
    }
    c.fillStyle = '#fff';
    c.beginPath();
    c.arc(x - 0.1 * u, y - f.h * 0.6, 0.06 * u, 0, Math.PI * 2);
    c.arc(x + 0.1 * u, y - f.h * 0.6, 0.06 * u, 0, Math.PI * 2);
    c.fill();
    // Barre de vie.
    c.fillStyle = 'rgba(0,0,0,0.5)';
    c.fillRect(x - 0.3 * u, y - f.h - 0.2 * u, 0.6 * u, 0.07 * u);
    c.fillStyle = '#7dff8a';
    c.fillRect(x - 0.3 * u, y - f.h - 0.2 * u, (0.6 * u * Math.max(0, f.hp)) / f.max, 0.07 * u);
  }
})(this);
