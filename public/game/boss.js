// Boss de fin : le « Golem du coin ». Tous les 4 niveaux (mode Aventure), un géant de pierre se dresse
// derrière le coin de la pièce : son corps couvre les deux murs à la fois, une main par mur.
// Ses mains frappent le sol là où sont les héros (on peut alors sauter dessus pour le blesser),
// sa tête crache des boules de feu, et son œil est son point faible : on lui tire dessus.
// Le drapeau n'apparaît qu'une fois le golem vaincu. Module du jeu (game.js), écrit en ES5.
(function (root) {
  'use strict';
  // Réglages généraux (reglages.js) : flashs adoucis, clignotements ralentis, tremblements coupés.
  var FX = root.REGLAGES || { live: { calm: false, shake: true }, flash: function (a) { return a; }, hz: function (f) { return f; }, shake: function (v) { return v; } };

  var GAME = root.GAME;
  if (!GAME || !GAME.kit) return;
  var K = GAME.kit;
  var G = K.G;
  var WORLD = K.WORLD;

  var EVERY = 4;

  var B = null; // le boss du niveau, ou null

  // Ce que change la difficulté (world.js) : points de vie, rythme des attaques, vitesse des boules de feu.
  function rules() {
    return K.diff ? K.diff() : WORLD.difficulty(G.settings.diff);
  }

  function cornerX() {
    var fr = G.frame;
    if (fr && fr.faces.length >= 2) {
      // Le coin entre les deux faces du milieu.
      var k = Math.floor(fr.faces.length / 2);
      return fr.faces[k].gx;
    }
    return G.W / 2;
  }

  // Le sol le plus haut sous (x, y), ou le bas du monde.
  function groundBelow(x, y) {
    var hit = WORLD.floorAt(G.world, x, y, G.H + G.world.u);
    return hit ? hit.y : G.H;
  }

  function make(n) {
    var u = G.world.u;
    var cx = cornerX();
    var span = Math.min(cx, G.W - cx);
    var R = Math.min(2.1 * u, 0.17 * G.H);
    var round = Math.floor(n / EVERY);
    // Points de vie selon la difficulté (normal : 13 au premier boss, puis 3 de plus à chaque fois).
    var hp = Math.max(4, Math.round((10 + 3 * round) * rules().bossHp));
    var reach = Math.max(2.5 * u, span * 0.62);
    var b = {
      x: cx, y: Math.max(R * 1.25, G.H * 0.2), R: R, hp: hp, max: hp, hurtT: 0, dead: false, deadT: 0,
      t: 0, fireT: 2.5, intro: 2.2, rage: false, round: round,
      eye: { eagle: true, x: cx, y: 0, vx: 0, vy: 0, boss: true },
      fire: [],
      hands: []
    };
    [-1, 1].forEach(function (side) {
      var hx = cx + side * reach;
      hx = Math.max(1.2 * u, Math.min(G.W - 1.2 * u, hx));
      b.hands.push({
        side: side, home: hx, x: hx, y: b.y + R * 0.9, restY: b.y + R * 0.9, w: 1.5 * u, h: 0.9 * u,
        mode: 'idle', timer: side < 0 ? 1.2 : 2.6, vy: 0, ground: G.H, tx: hx,
        min: side < 0 ? 1 * u : cx + 0.8 * u, maxX: side < 0 ? cx - 0.8 * u : G.W - 1 * u
      });
    });
    return b;
  }

  function nearestHero(x) {
    var best = null;
    var bd = 1e9;
    K.live().forEach(function (p) {
      var d = Math.abs(p.hero.x - x);
      if (d < bd) {
        bd = d;
        best = p.hero;
      }
    });
    return best;
  }

  function damage(n, x, y) {
    if (!B || B.dead || B.hurtT > 0) return;
    B.hp -= n;
    B.hurtT = 0.45;
    G.score += 50;
    K.Sound.play('stomp');
    K.sparks(x, y, '#ffb02e', 14);
    if (!B.rage && B.hp <= B.max / 2) {
      B.rage = true;
      K.Sound.play('roar');
      K.toast('Le golem se met en colère !', '#ff8a5c');
    }
    if (B.hp <= 0) {
      B.dead = true;
      B.deadT = 0;
      B.fire = [];
      G.score += 1500;
      K.Sound.play('roar');
      K.Sound.play('explode');
      K.Sound.play('applause');
      K.toast('Golem vaincu ! Le drapeau apparaît', '#ffe066');
    }
  }

  function stepHand(hd, dt) {
    var u = G.world.u;
    var rate = rules().bossRate;
    var fast = (B.rage ? 1.45 : 1) * rate;
    hd.timer -= dt * fast;
    if (hd.mode === 'idle') {
      // Flotte doucement, puis part viser un héros de son côté du coin.
      hd.x += (hd.home - hd.x) * Math.min(1, dt * 2);
      hd.y = hd.restY + Math.sin(B.t * 2 + hd.side) * 0.15 * u;
      if (hd.timer <= 0 && B.intro <= 0) {
        var h = nearestHero(hd.home);
        hd.tx = h ? Math.max(hd.min, Math.min(hd.maxX, h.x)) : hd.home;
        hd.mode = 'aim';
        hd.timer = 1.1;
      }
    } else if (hd.mode === 'aim') {
      hd.x += (hd.tx - hd.x) * Math.min(1, dt * 5);
      hd.y += (hd.restY - 0.6 * u - hd.y) * Math.min(1, dt * 4);
      if (hd.timer <= 0) {
        hd.mode = 'slam';
        hd.vy = 0;
        hd.ground = groundBelow(hd.x, hd.y + hd.h);
      }
    } else if (hd.mode === 'slam') {
      hd.vy += 70 * u * dt;
      hd.y += hd.vy * dt;
      if (hd.y >= hd.ground) {
        hd.y = hd.ground;
        hd.mode = 'down';
        hd.timer = B.rage ? 1.3 : 1.8;
        K.Sound.play('slam');
        K.dust(hd.x - hd.w / 2, hd.y, 6);
        K.dust(hd.x + hd.w / 2, hd.y, 6);
        G.shake = 0.35;
        // L'onde de choc fait sauter les héros posés tout près.
        K.live().forEach(function (p) {
          var e = p.hero;
          if (e.onGround && Math.abs(e.x - hd.x) < hd.w * 1.3 && Math.abs(e.y - hd.y) < 0.5 * u && e.inv <= 0) {
            e.vy = -6 * u;
            e.onGround = false;
            e.floor = null;
          }
        });
      }
    } else if (hd.mode === 'down') {
      if (hd.timer <= 0) {
        hd.mode = 'up';
      }
    } else if (hd.mode === 'up') {
      hd.y -= 6 * u * dt;
      if (hd.y <= hd.restY) {
        hd.y = hd.restY;
        hd.mode = 'idle';
        hd.timer = (B.rage ? 1.4 : 2.4) + Math.random() * 1.2;
      }
    }
  }

  function stepFire(dt) {
    var u = G.world.u;
    var D = rules();
    B.fireT -= dt * (B.rage ? 1.5 : 1) * D.bossRate;
    if (B.fireT <= 0 && B.intro <= 0) {
      B.fireT = 3 + Math.random() * 1.5;
      var h = nearestHero(B.x);
      if (h) {
        var n = B.rage ? 3 : 1;
        var ox = B.x;
        var oy = B.y + B.R * 0.45;
        var dx = h.x - ox;
        var dy = h.y - 0.5 * u - oy;
        var a0 = Math.atan2(dy, dx);
        var sp = 5.5 * u * D.foe;
        for (var i = 0; i < n; i++) {
          var a = a0 + (i - (n - 1) / 2) * 0.28;
          B.fire.push({ x: ox, y: oy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 5 });
        }
        K.Sound.play('fire');
      }
    }
    for (var k = 0; k < B.fire.length; k++) {
      var f = B.fire[k];
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.life -= dt;
      if (Math.random() < 0.5) K.particle(f.x, f.y, (Math.random() - 0.5) * u, -u, 0.35, Math.random() < 0.5 ? '#ffb02e' : '#ff5a1f', 0.07 * u, 0);
      if (f.life <= 0 || f.y > G.H + u || f.x < -u || f.x > G.W + u || WORLD.insideSolid(G.world, f.x, f.y)) {
        f.dead = true;
        K.sparks(f.x, f.y, '#ff8a3d', 6);
      }
    }
    B.fire = B.fire.filter(function (f) { return !f.dead; });
  }

  function update(dt) {
    if (!B) return;
    var u = G.world.u;
    B.t += dt;
    B.hurtT = Math.max(0, B.hurtT - dt);
    if (B.dead) {
      B.deadT += dt;
      if (B.deadT < 2 && Math.random() < dt * 10) K.boom(B.x + (Math.random() - 0.5) * 3 * B.R, B.y + (Math.random() - 0.3) * 2 * B.R, 1.6 * u);
      return;
    }
    if (B.intro > 0) {
      B.intro -= dt;
      if (B.intro <= 0) K.Sound.play('roar');
    }
    B.eye.x = B.x;
    B.eye.y = B.y - B.R * 0.12;
    for (var i = 0; i < B.hands.length; i++) stepHand(B.hands[i], dt);
    stepFire(dt);
  }

  // Contacts avec les héros : boules de feu, mains qui tombent, mains posées (on saute dessus).
  function hitHero(p) {
    if (!B || B.dead) return false;
    var h = p.hero;
    var u = G.world.u;
    var i;
    for (i = 0; i < B.fire.length; i++) {
      var f = B.fire[i];
      if (h.inv <= 0 && Math.abs(f.x - h.x) < 0.4 * u && f.y > h.y - h.h - 0.1 * u && f.y < h.y + 0.1 * u) {
        f.dead = true;
        K.burn(h.x, h.y - 0.4 * u);
        K.hurt(p, f.x);
        return !p.hero;
      }
    }
    for (i = 0; i < B.hands.length; i++) {
      var hd = B.hands[i];
      var top = hd.y - hd.h;
      var inX = Math.abs(h.x - hd.x) < hd.w / 2 + h.w / 2;
      var inY = h.y > top && h.y - h.h < hd.y;
      if (!inX || !inY) continue;
      if (hd.mode === 'down' || hd.mode === 'up') {
        if (h.vy > 0 && h.y - top < 0.5 * u) {
          // Saut sur la main posée : le golem a mal.
          damage(1, h.x, top);
          h.vy = -((K.maskOf(p) & K.KEY.JUMP) ? 0.9 : 0.65) * K.JUMP_V * u;
          h.onGround = false;
          h.floor = null;
          hd.mode = 'up';
        } else if (h.inv <= 0 && hd.mode === 'up') {
          K.hurt(p, hd.x);
          return !p.hero;
        }
      } else if (hd.mode === 'slam' && h.inv <= 0) {
        K.hurt(p, hd.x);
        return !p.hero;
      }
    }
    return false;
  }

  // ---------- dessin ----------

  function stone(c, x, y, r, light) {
    var g = c.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
    g.addColorStop(0, light);
    g.addColorStop(1, '#3a3530');
    c.fillStyle = g;
  }

  // Le corps du golem passe derrière les meubles : dessiné avant le terrain.
  function drawBack(c, u) {
    if (!B) return;
    var fade = B.dead ? Math.max(0, 1 - B.deadT / 1.8) : Math.min(1, 1 - Math.max(0, B.intro - 1) / 1.2);
    if (fade <= 0) return;
    var rise = B.intro > 0 ? Math.max(0, B.intro - 0.6) * B.R : 0;
    var x = B.x;
    var y = B.y + rise;
    var R = B.R;
    c.save();
    c.globalAlpha = fade;
    // Épaules et torse, de part et d'autre du coin.
    stone(c, x, y + R * 2.2, R * 3.2, '#8b8174');
    c.beginPath();
    c.moveTo(x - R * 2.9, G.H);
    c.quadraticCurveTo(x - R * 3, y + R * 0.9, x - R * 1.1, y + R * 0.8);
    c.lineTo(x + R * 1.1, y + R * 0.8);
    c.quadraticCurveTo(x + R * 3, y + R * 0.9, x + R * 2.9, G.H);
    c.closePath();
    c.fill();
    // Bras jusqu'aux mains.
    c.strokeStyle = '#5d554b';
    c.lineCap = 'round';
    c.lineWidth = R * 0.55;
    for (var i = 0; i < B.hands.length; i++) {
      var hd = B.hands[i];
      var sx = x + hd.side * R * 1.9;
      var sy = y + R * 1.2;
      c.beginPath();
      c.moveTo(sx, sy);
      c.quadraticCurveTo(sx + hd.side * R * 0.6, (sy + hd.y) / 2 - R * 0.5, hd.x, hd.y - hd.h * 0.6);
      c.stroke();
    }
    // Fissures lumineuses (plus vives en colère).
    c.strokeStyle = B.rage ? 'rgba(255,110,40,0.9)' : 'rgba(255,190,90,0.55)';
    c.lineWidth = Math.max(1.5, 0.06 * u);
    c.beginPath();
    c.moveTo(x - R * 0.8, y + R * 1.4);
    c.lineTo(x - R * 0.4, y + R * 1.9);
    c.lineTo(x - R * 0.7, y + R * 2.5);
    c.moveTo(x + R * 0.9, y + R * 1.3);
    c.lineTo(x + R * 0.5, y + R * 2);
    c.stroke();
    // Tête.
    var shake = B.hurtT > 0 ? FX.shake(Math.sin(G.t * 60) * 0.06 * u) : 0;
    stone(c, x + shake, y, R, B.hurtT > 0 ? '#ffd0c0' : '#a39888');
    c.beginPath();
    c.moveTo(x - R + shake, y + R * 0.6);
    c.lineTo(x - R * 0.9 + shake, y - R * 0.7);
    c.lineTo(x - R * 0.3 + shake, y - R);
    c.lineTo(x + R * 0.4 + shake, y - R * 0.95);
    c.lineTo(x + R * 0.95 + shake, y - R * 0.6);
    c.lineTo(x + R + shake, y + R * 0.6);
    c.lineTo(x + shake, y + R * 0.85);
    c.closePath();
    c.fill();
    c.restore();
  }

  function drawFoes(c, u) {
    if (!B) return;
    if (B.dead && B.deadT > 1.8) return;
    var R = B.R;
    var rise = B.intro > 0 ? Math.max(0, B.intro - 0.6) * R : 0;
    // L'œil : le point faible, qui brille plus juste avant un tir.
    if (!B.dead) {
      var ex = B.eye.x;
      var ey = B.eye.y + rise;
      var charge = Math.max(0, 1 - B.fireT / 0.8);
      var g = c.createRadialGradient(ex, ey, 0, ex, ey, R * 0.7);
      g.addColorStop(0, 'rgba(255,255,200,0.95)');
      g.addColorStop(0.3, B.rage ? 'rgba(255,80,30,0.9)' : 'rgba(255,170,40,0.85)');
      g.addColorStop(1, 'rgba(255,120,0,0)');
      c.fillStyle = g;
      c.beginPath();
      c.arc(ex, ey, R * (0.45 + 0.2 * charge), 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#2a0f05';
      c.beginPath();
      c.arc(ex, ey, R * 0.11, 0, Math.PI * 2);
      c.fill();
    }
    // Mains.
    for (var i = 0; i < B.hands.length; i++) {
      var hd = B.hands[i];
      var top = hd.y - hd.h;
      var down = hd.mode === 'down';
      stone(c, hd.x, top + hd.h / 2, hd.w * 0.7, down ? '#c9b89a' : '#9c917f');
      c.beginPath();
      c.moveTo(hd.x - hd.w / 2, hd.y);
      c.lineTo(hd.x - hd.w / 2, top + hd.h * 0.3);
      c.quadraticCurveTo(hd.x, top - hd.h * 0.15, hd.x + hd.w / 2, top + hd.h * 0.3);
      c.lineTo(hd.x + hd.w / 2, hd.y);
      c.closePath();
      c.fill();
      c.strokeStyle = '#2f2a25';
      c.lineWidth = Math.max(1.5, 0.05 * u);
      c.stroke();
      // Doigts.
      for (var k = -1; k <= 1; k++) {
        c.beginPath();
        c.moveTo(hd.x + k * hd.w * 0.25, hd.y);
        c.lineTo(hd.x + k * hd.w * 0.25, hd.y - hd.h * 0.4);
        c.stroke();
      }
      if (hd.mode === 'aim') {
        // Ombre au sol : là où la main va tomber.
        var gy = groundBelow(hd.x, hd.y + hd.h);
        c.fillStyle = 'rgba(0,0,0,' + (0.25 + 0.2 * Math.sin(G.t * 20)).toFixed(2) + ')';
        c.beginPath();
        c.ellipse ? c.ellipse(hd.x, gy, hd.w * 0.6, 0.15 * u, 0, 0, Math.PI * 2) : c.arc(hd.x, gy, hd.w * 0.5, 0, Math.PI * 2);
        c.fill();
      }
      if (down) {
        // Une étoile au-dessus : « saute ici ».
        K.star(c, hd.x, top - 0.45 * u + Math.sin(G.t * 6) * 0.08 * u, 0.15 * u, '#ffe066');
      }
    }
    // Boules de feu.
    for (i = 0; i < B.fire.length; i++) {
      var f = B.fire[i];
      var fg = c.createRadialGradient(f.x, f.y, 0, f.x, f.y, 0.4 * u);
      fg.addColorStop(0, '#fff6c0');
      fg.addColorStop(0.4, '#ffa12e');
      fg.addColorStop(1, 'rgba(255,60,10,0)');
      c.fillStyle = fg;
      c.beginPath();
      c.arc(f.x, f.y, 0.4 * u, 0, Math.PI * 2);
      c.fill();
    }
  }

  function drawHud(c, u) {
    if (!B || B.dead) return;
    var w = Math.min(G.W * 0.4, 9 * u);
    var x = G.W / 2 - w / 2;
    var y = 0.35 * u;
    // Texte agrandi (réglages généraux) : la barre de vie descend d'autant sous le nom.
    var bar = y + 0.35 * u + (K.textScale ? K.textScale() - 1 : 0) * 0.3 * u;
    K.text(c, 'Golem du coin', G.W / 2, y + 0.1 * u, 0.32 * u, 'center', '#ffd8b0');
    c.fillStyle = 'rgba(0,0,0,0.5)';
    c.fillRect(x, bar, w, 0.25 * u);
    c.fillStyle = B.rage ? '#ff5a1f' : '#ffb02e';
    c.fillRect(x, bar, (w * Math.max(0, B.hp)) / B.max, 0.25 * u);
    c.strokeStyle = '#fff4c2';
    c.lineWidth = Math.max(1, 0.03 * u);
    c.strokeRect(x, bar, w, 0.25 * u);
  }

  GAME.addPart({
    level: function (n, lay) {
      B = null;
      // Réglage « Boss » de la partie : sans boss, ces niveaux restent des niveaux ordinaires.
      if (!lay || G.settings.mode !== 'aventure' || G.settings.boss === false || n % EVERY !== 0) return;
      B = make(n);
      // Pas de loups ni d'aigles pendant le boss : il suffit bien.
      G.wolves = [];
      G.eagles = [];
    },
    update: update,
    hitHero: hitHero,
    orb: function (o) {
      if (!B || B.dead) return false;
      var dx = o.x - B.eye.x;
      var dy = o.y - B.eye.y;
      if (dx * dx + dy * dy < B.R * B.R * 0.3) {
        damage(1, o.x, o.y);
        return true;
      }
      // Les mains arrêtent les tirs.
      for (var i = 0; i < B.hands.length; i++) {
        var hd = B.hands[i];
        if (Math.abs(o.x - hd.x) < hd.w / 2 && o.y < hd.y && o.y > hd.y - hd.h) {
          K.sparks(o.x, o.y, '#d9d2c5', 5);
          return true;
        }
      }
      return false;
    },
    aimAt: function (consider) {
      if (B && !B.dead && B.intro <= 0) consider(B.eye, B.eye.x, B.eye.y, true);
    },
    noGoal: function () {
      return !!B && (!B.dead || B.deadT < 1.2);
    },
    drawBack: drawBack,
    drawFoes: drawFoes,
    drawHud: drawHud,
    message: function (m) {
      if (B && G.status === 'ready') {
        m.big = 'Boss : le Golem du coin !';
        m.small = 'Tire dans son œil, ou saute sur ses mains quand elles touchent le sol.';
      }
    },
    hud: function (h) {
      if (B && !B.dead) h.boss = Math.max(0, B.hp) / B.max;
    }
  });

  GAME.boss = function () { return B; };
})(this);
