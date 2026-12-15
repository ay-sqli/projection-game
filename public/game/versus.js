// Modes contre les amis, choisis dans la télécommande :
//  - course : le premier au drapeau gagne la manche ;
//  - loup : un joueur est le loup, il touche un autre pour le passer ; à la fin du temps, le loup perd ;
//  - lave : « le sol est de la lave », des meubles deviennent brûlants tour à tour, le dernier debout gagne ;
//  - roi : roi de la colline, rester seul sur la forme marquée d'une couronne rapporte des points.
// Pas de vies dans ces modes : un tir repousse, un saut sur la tête étourdit, une chute fait revenir.
// Chaque manche gagnée donne une étoile. Module du jeu (game.js), écrit en ES5.
(function (root) {
  'use strict';
  // Réglages généraux (reglages.js) : flashs adoucis, clignotements ralentis, tremblements coupés.
  var FX = root.REGLAGES || { live: { calm: false, shake: true }, flash: function (a) { return a; }, hz: function (f) { return f; }, shake: function (v) { return v; } };

  var GAME = root.GAME;
  if (!GAME || !GAME.kit) return;
  var K = GAME.kit;
  var G = K.G;
  var WORLD = K.WORLD;

  var TAG_TIME = 60;
  var HILL_GOAL = 20;
  var HILL_MOVE = 18;

  var V = {
    mode: 'aventure',
    timer: 0,
    hill: null,
    hillT: 0,
    lavaT: 0,
    tagCool: 0,
    done: false,
    survive: 0
  };

  function mode() {
    return G.versus ? G.settings.mode : 'aventure';
  }

  // Endroits où un héros peut se tenir : sur les sols stables, avec de la place au-dessus.
  function spots() {
    var w = G.world;
    var u = w.u;
    var out = [];
    for (var i = 0; i < w.floors.length; i++) {
      var f = w.floors[i];
      if (!f.piece || WORLD.UNSTABLE[f.piece.mat] || f.piece.gone || f.piece.hot) continue;
      var len = f.bx - f.ax;
      if (len < 0.8 * u || Math.abs(f.by - f.ay) > len * 0.7) continue;
      for (var x = f.ax + 0.4 * u; x <= f.bx - 0.4 * u; x += 0.9 * u) {
        var y = f.ay + ((f.by - f.ay) * (x - f.ax)) / len;
        if (y < 1.2 * u || y > G.H) continue;
        if (WORLD.insideSolid(w, x, y - 0.6 * u) || WORLD.inHazard(w, x, y - 0.2 * u)) continue;
        out.push({ x: x, y: y, piece: f.piece });
      }
    }
    return out;
  }

  // Le point le plus éloigné des autres héros.
  function farSpot(except) {
    var list = spots();
    if (!list.length) return null;
    var others = K.live().filter(function (p) { return p !== except; }).map(function (p) { return p.hero; });
    var best = list[Math.floor(Math.random() * list.length)];
    var bd = -1;
    for (var i = 0; i < list.length; i++) {
      var d = 1e9;
      for (var k = 0; k < others.length; k++) d = Math.min(d, Math.abs(others[k].x - list[i].x) + Math.abs(others[k].y - list[i].y));
      if (!others.length) d = Math.random();
      if (d > bd) {
        bd = d;
        best = list[i];
      }
    }
    return best;
  }

  function name(p) {
    return 'J' + p.n;
  }

  function color(p) {
    return K.PLAYER_COLORS[p.n - 1];
  }

  function roundWin(p, text) {
    if (V.done) return;
    V.done = true;
    if (p) {
      p.wins = (p.wins || 0) + 1;
      K.sparks(p.hero ? p.hero.x : G.W / 2, p.hero ? p.hero.y - G.world.u : G.H / 2, color(p), 20);
    }
    K.win(text);
  }

  // ---------- loup ----------

  function setWolf(p) {
    G.players.forEach(function (o) { o.tag = false; });
    if (p) p.tag = true;
  }

  function stepTag(dt) {
    var players = K.live();
    V.tagCool = Math.max(0, V.tagCool - dt);
    if (players.length < 2) return;
    var wolf = null;
    for (var i = 0; i < players.length; i++) if (players[i].tag) wolf = players[i];
    if (!wolf) {
      setWolf(players[Math.floor(Math.random() * players.length)]);
      return;
    }
    V.timer -= dt;
    if (V.timer <= 0) {
      // Le temps est fini : tous les autres gagnent une étoile.
      players.forEach(function (p) {
        if (p !== wolf) p.wins = (p.wins || 0) + 1;
      });
      V.done = true;
      K.win(name(wolf) + ' était le loup !');
      return;
    }
    if (Math.ceil(V.timer) !== Math.ceil(V.timer + dt) && V.timer < 5.5) K.Sound.play('tick');
    if (V.tagCool > 0 || wolf.hero.stun > 0) return;
    var u = G.world.u;
    for (i = 0; i < players.length; i++) {
      var o = players[i];
      if (o === wolf) continue;
      if (Math.abs(o.hero.x - wolf.hero.x) < 0.55 * u && Math.abs(o.hero.y - wolf.hero.y) < 0.95 * u) {
        setWolf(o);
        V.tagCool = 1.2;
        // Le nouveau loup est figé un instant : l'ancien a le temps de filer.
        o.hero.stun = 1;
        o.hero.vx = 0;
        K.Sound.play('tag');
        K.sparks(o.hero.x, o.hero.y - 0.5 * u, '#ff4f4f', 14);
        K.toast(name(o) + ' est le loup !', color(o));
        return;
      }
    }
  }

  // ---------- sol de lave ----------

  function lavaPieces() {
    return G.world.pieces.filter(function (pc) {
      return pc.tops && pc.tops.length && !WORLD.HAZARD[pc.mat] && pc.mat !== 'nuage';
    });
  }

  function stepLava(dt) {
    var u = G.world.u;
    V.survive += dt;
    V.lavaT -= dt;
    var pieces = lavaPieces();
    pieces.forEach(function (pc) {
      if (pc.warn) {
        pc.warnT -= dt;
        if (pc.warnT <= 0) {
          pc.warn = false;
          pc.hot = true;
          pc.hotT = 4 + Math.random() * 2;
          K.Sound.play('burn');
        }
      } else if (pc.hot) {
        pc.hotT -= dt;
        if (pc.hotT <= 0) pc.hot = false;
      }
    });
    if (V.lavaT <= 0) {
      // De plus en plus souvent, et de plus en plus de meubles à la fois. La difficulté (world.js) espace
      // ou rapproche les meubles brûlants, et laisse plus ou moins de temps pour fuir celui qui clignote.
      var D = K.diff ? K.diff() : WORLD.difficulty(G.settings.diff);
      V.lavaT = Math.max(2.2, 5.5 - V.survive * 0.05) * D.lavaGap;
      var calm = pieces.filter(function (pc) { return !pc.warn && !pc.hot; });
      var n = Math.min(calm.length - 1, 1 + Math.floor(V.survive / 25));
      for (var k = 0; k < n; k++) {
        var pc = calm.splice(Math.floor(Math.random() * calm.length), 1)[0];
        if (!pc) break;
        pc.warn = true;
        pc.warnT = D.lavaWarn;
      }
    }
    // Les pieds sur un meuble brûlant : éliminé.
    K.live().forEach(function (p) {
      var h = p.hero;
      if (h.onGround && h.floor && h.floor.piece && h.floor.piece.hot) {
        K.burn(h.x, h.y);
        K.Sound.play('burn');
        eliminate(p);
      }
    });
    checkLast();
    if (Math.floor(V.survive) !== Math.floor(V.survive - dt)) {
      K.live().forEach(function (p) { p.line = ' · ' + Math.floor(V.survive) + ' s'; });
    }
    void u;
  }

  function eliminate(p) {
    if (p.hero) K.boom(p.hero.x, p.hero.y - 0.4 * G.world.u, 1.2 * G.world.u);
    p.hero = null;
    p.elim = true;
    p.line = ' · éliminé';
    K.toast(name(p) + ' a touché la lave !', color(p));
  }

  function checkLast() {
    if (V.done) return;
    var alive = K.live();
    var total = G.players.filter(function (p) { return !p.out; }).length;
    if (total >= 2 && alive.length === 1) roundWin(alive[0], name(alive[0]) + ' est le dernier debout !');
    else if (!alive.length) {
      V.done = true;
      K.win(total >= 2 ? 'Tout le monde a brûlé !' : 'Tenu ' + Math.floor(V.survive) + ' s !');
    }
  }

  function drawLava(c, u) {
    var pieces = G.world.pieces;
    for (var i = 0; i < pieces.length; i++) {
      var pc = pieces[i];
      if (!pc.warn && !pc.hot) continue;
      c.save();
      K.pathPoly(c, pc.poly, true);
      if (pc.hot) {
        var g = c.createLinearGradient(0, pc.bbox.y0, 0, pc.bbox.y1);
        g.addColorStop(0, '#ffe066');
        g.addColorStop(0.3, '#ff6a1a');
        g.addColorStop(1, '#a01a08');
        c.fillStyle = g;
        c.globalAlpha = Math.min(1, pc.hotT * 2);
        c.fill();
        c.strokeStyle = 'rgba(255,240,160,0.9)';
        c.lineWidth = 0.08 * u;
        c.stroke();
        if (Math.random() < 0.3) K.particle(pc.bbox.x0 + Math.random() * (pc.bbox.x1 - pc.bbox.x0), pc.bbox.y0, 0, -1.5 * u, 0.5, '#ffb02e', 0.06 * u, 0);
      } else {
        var blink = Math.floor(G.t * FX.hz(4) * 2) % 2;
        c.strokeStyle = blink ? '#ff8a3d' : '#ffe066';
        c.lineWidth = 0.12 * u;
        c.stroke();
        c.globalAlpha = 0.25;
        c.fillStyle = '#ff6a1a';
        c.fill();
      }
      c.restore();
    }
  }

  // ---------- roi de la colline ----------

  function pickHill() {
    var u = G.world.u;
    var list = G.world.pieces.filter(function (pc) {
      return pc.tops && pc.tops.length && WORLD.SOLID[pc.mat] && !WORLD.UNSTABLE[pc.mat] && pc.id !== '__sol' &&
        pc.bbox.x1 - pc.bbox.x0 > 1.2 * u && pc !== V.hill;
    });
    if (!list.length) {
      list = G.world.pieces.filter(function (pc) { return pc.tops && pc.tops.length && !WORLD.HAZARD[pc.mat]; });
    }
    if (!list.length) return null;
    // Plutôt une forme haute, mais pas toujours la même.
    list.sort(function (a, b) { return a.bbox.y0 - b.bbox.y0; });
    var k = Math.floor(Math.random() * Math.min(list.length, 3));
    return list[k];
  }

  function stepHill(dt) {
    V.hillT -= dt;
    if (!V.hill || V.hillT <= 0) {
      var next = pickHill();
      if (next && next !== V.hill) {
        V.hill = next;
        K.Sound.play('chime');
        K.toast('La couronne change de meuble !', '#ffe066');
      }
      V.hillT = HILL_MOVE;
    }
    if (!V.hill) return;
    var on = K.live().filter(function (p) { return p.hero.onGround && p.hero.floor && p.hero.floor.piece === V.hill; });
    if (on.length === 1) {
      var p = on[0];
      var before = Math.floor(p.hillPts || 0);
      p.hillPts = (p.hillPts || 0) + dt;
      if (Math.floor(p.hillPts) !== before) {
        K.Sound.play('pop');
        p.line = ' · ' + Math.floor(p.hillPts) + '/' + HILL_GOAL;
      }
      if (p.hillPts >= HILL_GOAL) roundWin(p, name(p) + ' est le roi de la colline !');
    }
    V.contested = on.length > 1;
  }

  function drawHill(c, u) {
    var pc = V.hill;
    if (!pc) return;
    var b = pc.bbox;
    var cx = (b.x0 + b.x1) / 2;
    c.save();
    K.pathPoly(c, pc.poly, true);
    c.strokeStyle = V.contested ? 'rgba(255,120,120,0.9)' : 'rgba(255,224,102,' + (0.6 + 0.3 * Math.sin(G.t * 5)).toFixed(2) + ')';
    c.lineWidth = 0.14 * u;
    c.stroke();
    c.restore();
    // Couronne au-dessus.
    var y = b.y0 - 1.6 * u + Math.sin(G.t * 2.5) * 0.1 * u;
    var s = 0.45 * u;
    c.fillStyle = '#ffd23f';
    c.beginPath();
    c.moveTo(cx - s, y + s * 0.5);
    c.lineTo(cx - s, y - s * 0.3);
    c.lineTo(cx - s * 0.5, y + s * 0.1);
    c.lineTo(cx, y - s * 0.5);
    c.lineTo(cx + s * 0.5, y + s * 0.1);
    c.lineTo(cx + s, y - s * 0.3);
    c.lineTo(cx + s, y + s * 0.5);
    c.closePath();
    c.fill();
    c.strokeStyle = '#8a5a00';
    c.lineWidth = Math.max(1, 0.04 * u);
    c.stroke();
    K.text(c, Math.ceil(V.hillT) + ' s', cx, y - s * 1.1, 0.3 * u, 'center', '#fff4c2');
  }

  // ---------- module ----------

  GAME.addPart({
    reset: function () {
      G.players.forEach(function (p) { p.wins = 0; });
    },
    level: function (n, lay) {
      V.mode = mode();
      V.done = false;
      V.survive = 0;
      V.hill = null;
      V.hillT = 0;
      V.lavaT = 3;
      V.tagCool = 0;
      V.timer = TAG_TIME;
      G.players.forEach(function (p) {
        p.tag = false;
        p.elim = false;
        p.hillPts = 0;
        p.line = '';
      });
      if (!lay || V.mode === 'aventure') return;
      // Pas de clés, coffres ni points de reprise ; des ennemis seulement pour la course.
      G.key = null;
      G.chest = null;
      G.checkpoints = [];
      if (V.mode !== 'course') {
        G.wolves = [];
        G.eagles = [];
      }
      // Chacun part d'un endroit différent, sauf pour la course où tout le monde part ensemble.
      if (V.mode !== 'course') {
        K.live().forEach(function (p) {
          var s = farSpot(p);
          if (s) {
            p.hero.x = s.x;
            p.hero.y = s.y - 0.05 * G.world.u;
          }
        });
      }
      if (V.mode === 'loup') {
        var list = K.live();
        if (list.length >= 2) setWolf(list[Math.floor(Math.random() * list.length)]);
      }
    },
    update: function (dt) {
      if (V.mode === 'aventure' || G.status !== 'play' || V.done) return;
      if (V.mode === 'loup') stepTag(dt);
      else if (V.mode === 'lave') stepLava(dt);
      else if (V.mode === 'roi') stepHill(dt);
      if (V.mode === 'loup') {
        var wolf = G.players.filter(function (p) { return p.tag; })[0];
        G.players.forEach(function (p) { p.line = p.tag ? ' · LOUP' : ''; });
        if (wolf) wolf.line = ' · LOUP';
      }
    },
    spawnAt: function (p, spot) {
      if (V.mode === 'aventure' || V.mode === 'course') return false;
      var s = farSpot(p);
      if (!s) return false;
      spot.x = s.x;
      spot.y = s.y - 0.05 * G.world.u;
      return true;
    },
    fallOut: function (p) {
      if (V.mode !== 'lave') return false;
      eliminate(p);
      checkLast();
      return true;
    },
    goal: function (p) {
      if (V.mode !== 'course') return false;
      roundWin(p, name(p) + ' gagne la course !');
      return true;
    },
    noGoal: function () {
      return V.mode !== 'aventure' && V.mode !== 'course';
    },
    drawMid: function (c, u) {
      if (V.mode === 'lave') drawLava(c, u);
      else if (V.mode === 'roi') drawHill(c, u);
    },
    drawFront: function (c, u) {
      if (V.mode !== 'loup') return;
      // Le loup : une aura rouge et des oreilles.
      K.live().forEach(function (p) {
        if (!p.tag) return;
        var h = p.hero;
        // Aura (plus serrée en qualité graphique moyenne, absente en basse : les oreilles suffisent).
        var ar = K.glowR ? K.glowR(0.4 * u, 1.1 * u) : 1.1 * u;
        if (ar) {
          var g = c.createRadialGradient(h.x, h.y - 0.5 * u, 0, h.x, h.y - 0.5 * u, ar);
          g.addColorStop(0, 'rgba(255,60,60,0.45)');
          g.addColorStop(1, 'rgba(255,60,60,0)');
          c.fillStyle = g;
          c.fillRect(h.x - ar, h.y - 0.5 * u - ar, 2 * ar, 2 * ar);
        }
        c.fillStyle = '#7a1f1f';
        [-1, 1].forEach(function (s) {
          c.beginPath();
          c.moveTo(h.x + s * 0.12 * u, h.y - 0.95 * u);
          c.lineTo(h.x + s * 0.28 * u, h.y - 1.3 * u);
          c.lineTo(h.x + s * 0.3 * u, h.y - 0.9 * u);
          c.closePath();
          c.fill();
        });
      });
    },
    drawHud: function (c, u) {
      if (V.mode === 'loup' && G.status === 'play') {
        var players = K.live();
        var msg = players.length < 2 ? 'Il faut au moins 2 joueurs pour jouer au loup' : 'Temps : ' + Math.ceil(V.timer) + ' s';
        K.text(c, msg, G.W / 2, 0.6 * u, 0.42 * u, 'center', V.timer < 10 ? '#ff8a8a' : '#ffffff');
      }
    },
    message: function (m) {
      if (V.mode === 'aventure' || G.status !== 'ready') return;
      var tips = {
        course: 'Le premier au drapeau gagne la manche ! Tir = repousser, saut sur la tête = étourdir.',
        loup: 'Le loup touche un autre joueur pour lui passer. À la fin du temps, le loup perd !',
        lave: 'Les meubles qui clignotent vont devenir de la lave : saute ailleurs ! Le dernier debout gagne.',
        roi: 'Reste seul sur le meuble à la couronne : ' + HILL_GOAL + ' secondes pour gagner la manche.'
      };
      m.big = (WORLD.GAME_MODE_LABELS[V.mode] || '') + ' · manche ' + G.level;
      m.small = tips[V.mode] || m.small;
    },
    hud: function (h) {
      // Partie gagnée (« Fin de la partie ») : le message de fin reste.
      if (V.mode === 'aventure' || h.won) return;
      if (V.mode === 'loup') h.msg = 'Loup : ' + Math.ceil(V.timer) + ' s';
      else if (V.mode === 'roi') h.msg = 'Couronne : ' + Math.ceil(V.hillT) + ' s';
      else if (V.mode === 'lave') h.msg = 'Tenu : ' + Math.floor(V.survive) + ' s';
      else h.msg = 'Course : premier au drapeau !';
    }
  });

  GAME.versusState = function () { return V; };
})(this);
