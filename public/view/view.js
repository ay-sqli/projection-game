// Vue 3D immersive sur l'écran du projecteur. La scène 3D est dessinée à plat sur la bande des
// cadres, un morceau par mur, vue depuis l'œil du spectateur (view/space.js). Elle est ensuite
// posée sur les murs avec leur perspective (game/warp.js). Sans cadre, toute l'image est un mur plat.
// Scène « cube flottant » : un cube tourne devant le coin, éclairé par une lampe qui se balance ;
// son ombre glisse sur les murs. Scène « coin ouvert » : voir view/portal.js. Écrit en ES5 pour le
// navigateur du projecteur.
(function (root) {
  'use strict';

  var CUBE_SIZE = 0.32; // en hauteurs de cadre
  var CUBE_AT = [0, 0.55, 0.75]; // devant le coin, à mi-hauteur des cadres

  var V = {
    stateRef: null, W: 0, H: 0, fr: null, room: null, view: null, band: null, bandCtx: null, t: 0, warpMode: '',
    portalStart: 0, scene: '', replay: null
  };

  function ensure(state, W, H) {
    if (state === V.stateRef && W === V.W && H === V.H) return;
    V.stateRef = state;
    V.W = W;
    V.H = H;
    V.view = SPACE.cleanView(state.view);
    // Le coin s'ouvre à chaque fois qu'on arrive sur la scène, ou quand on demande de rejouer.
    var replay = state.replay || 0;
    if (V.view.scene !== V.scene || replay !== V.replay) {
      if (V.view.scene === 'portal' && (V.scene !== 'portal' || V.replay !== null)) V.portalStart = V.t;
      V.scene = V.view.scene;
      V.replay = replay;
    }
    V.fr = root.FRAME ? root.FRAME.buildFrame(state.shapes, W, H, state.calib) : null;
    V.room = SPACE.buildRoom(V.fr, W, H, V.view.angle);
  }

  // Position du cube, de la lampe et couleur à l'instant t. En réglage du point de vue, tout est
  // immobile et le cube est de face : ses arêtes servent de repère.
  function cubeScene(view, t) {
    var tune = view.tune;
    var c = [CUBE_AT[0], CUBE_AT[1] + (tune ? 0 : 0.035 * Math.sin(t * 1.3)), CUBE_AT[2]];
    var r = tune ? SPACE.rotation([0, 1, 0], 0) : SPACE.rotation(SPACE.norm([0.35, 1, 0.2]), t * 0.45);
    var phi = tune ? 0.5 : 0.95 * Math.sin(t * 0.33);
    var light = [c[0] + 1.25 * Math.sin(phi), c[1] + 0.85, c[2] + 1.15 * Math.cos(phi)];
    return { center: c, box: SPACE.cube(c, CUBE_SIZE, r), light: light, hue: 195 + 45 * Math.sin(t * 0.21) };
  }

  function path(c, pts) {
    c.beginPath();
    for (var i = 0; i < pts.length; i++) {
      if (i) c.lineTo(pts[i][0], pts[i][1]);
      else c.moveTo(pts[i][0], pts[i][1]);
    }
    c.closePath();
  }

  // Le mur : presque noir, avec la tache de lumière de la lampe et des carreaux visibles dans la lumière.
  function drawWall(c, room, wall, sc, lw) {
    var GH = room.GH;
    c.fillStyle = '#05070d';
    c.fillRect(wall.gx, 0, wall.gw, GH);
    var pool = SPACE.poolOn(room, wall, sc.light);
    if (pool) {
      var R = 3 * pool.h;
      var g = c.createRadialGradient(pool.x, pool.y, 0, pool.x, pool.y, R);
      // Éclairement d'une lampe ponctuelle : cos θ / r², soit 1 / (1 + (ρ/h)²)^1,5.
      for (var k = 0; k <= 6; k++) {
        var rho = (3 * k) / 6;
        var I = Math.pow(1 + rho * rho, -1.5);
        g.addColorStop(k / 6, 'rgba(255,236,206,' + (0.85 * I).toFixed(3) + ')');
      }
      c.fillStyle = g;
      c.fillRect(wall.gx, 0, wall.gw, GH);
    }
    var step = GH / 6;
    c.strokeStyle = 'rgba(0,0,0,0.32)';
    c.lineWidth = 1.5 * lw;
    c.beginPath();
    var first = room.ax + Math.ceil((wall.gx - room.ax) / step) * step;
    for (var x = first; x < wall.gx + wall.gw; x += step) {
      c.moveTo(x, 0);
      c.lineTo(x, GH);
    }
    for (var y = step; y < GH - 0.5; y += step) {
      c.moveTo(wall.gx, y);
      c.lineTo(wall.gx + wall.gw, y);
    }
    c.stroke();
  }

  // Ombre douce du cube : trois passages, du plus large et plus pâle au plus net.
  function drawShadow(c, room, wall, sc) {
    var sh = SPACE.shadowOn(room, wall, sc.light, sc.box.verts);
    if (!sh) return;
    var cx = 0;
    var cy = 0;
    sh.forEach(function (p) {
      cx += p[0] / sh.length;
      cy += p[1] / sh.length;
    });
    [[1.09, 0.16], [1.045, 0.24], [1, 0.5]].forEach(function (pass) {
      c.fillStyle = 'rgba(0,0,0,' + pass[1] + ')';
      path(c, sh.map(function (p) { return [cx + (p[0] - cx) * pass[0], cy + (p[1] - cy) * pass[0]]; }));
      c.fill();
    });
  }

  function dist2(a, b) {
    var d = SPACE.sub(a, b);
    return SPACE.dot(d, d);
  }

  // Le cube vu depuis l'œil : faces tournées vers l'œil, de la plus lointaine à la plus proche,
  // éclairées par la lampe, arêtes lumineuses.
  function drawCube(c, room, wall, e, sc, lw, tune) {
    var faces = sc.box.faces.filter(function (f) { return SPACE.dot(f.n, SPACE.sub(e, f.center)) > 0; });
    faces.sort(function (a, b) { return dist2(b.center, e) - dist2(a.center, e); });
    var hue = Math.round(sc.hue);
    c.lineJoin = 'round';
    for (var i = 0; i < faces.length; i++) {
      var f = faces[i];
      var pts = SPACE.projectPoly(room, wall, e, f.pts);
      if (!pts) continue;
      var diff = Math.max(0, SPACE.dot(f.n, SPACE.norm(SPACE.sub(sc.light, f.center))));
      path(c, pts);
      c.fillStyle = 'hsl(' + hue + ',68%,' + Math.round(12 + 50 * diff) + '%)';
      c.fill();
      c.strokeStyle = 'hsla(' + hue + ',100%,70%,0.35)';
      c.lineWidth = 5 * lw;
      c.stroke();
      c.strokeStyle = tune ? '#ffffff' : 'hsl(' + hue + ',100%,82%)';
      c.lineWidth = 1.6 * lw;
      c.stroke();
    }
  }

  // Repères du réglage : la ligne à hauteur des yeux, et un tapis quadrillé horizontal sous le cube.
  // Depuis la bonne place, le tapis paraît carré et plat, et la ligne est à hauteur des yeux.
  function drawTuneAids(c, room, wall, e, sc, lw, last) {
    drawHorizon(c, room, wall, e, lw, last);
    var y0 = sc.center[1] - CUBE_SIZE / 2 - 0.12;
    var cz = sc.center[2];
    var half = 0.45;
    var n = 6;
    c.strokeStyle = 'rgba(95,211,255,0.9)';
    c.lineWidth = 1.3 * lw;
    c.beginPath();
    for (var k = 0; k <= n; k++) {
      var a = -half + (2 * half * k) / n;
      [[[a, y0, cz - half], [a, y0, cz + half]], [[-half, y0, cz + a], [half, y0, cz + a]]].forEach(function (s) {
        var seg = SPACE.projectSegment(room, wall, e, s[0], s[1]);
        if (!seg) return;
        c.moveTo(seg[0][0], seg[0][1]);
        c.lineTo(seg[1][0], seg[1][1]);
      });
    }
    c.stroke();
  }

  // La ligne pointillée à hauteur des yeux.
  function drawHorizon(c, room, wall, e, lw, last) {
    var GH = room.GH;
    if (e[1] > 0 && e[1] < 1) {
      var y = GH * (1 - e[1]);
      c.save();
      c.setLineDash([8 * lw, 6 * lw]);
      c.strokeStyle = 'rgba(255,190,80,0.95)';
      c.lineWidth = 1.6 * lw;
      c.beginPath();
      c.moveTo(wall.gx, y);
      c.lineTo(wall.gx + wall.gw, y);
      c.stroke();
      c.restore();
      if (last) {
        c.fillStyle = 'rgba(255,190,80,0.95)';
        c.font = Math.round(GH * 0.04) + 'px "Space Grotesk", system-ui, sans-serif';
        c.textAlign = 'right';
        c.textBaseline = 'bottom';
        c.fillText('hauteur de tes yeux', wall.gx + wall.gw - GH * 0.03, y - GH * 0.01);
      }
    }
  }

  // Scène « coin ouvert » (view/portal.js). En réglage du point de vue, la salle est grande ouverte et
  // immobile, avec la ligne à hauteur des yeux : les dalles du sol doivent paraître droites et carrées.
  function drawPortal(c, room, view, t) {
    var e = SPACE.eyePos(view);
    var lw = Math.max(1, room.GH / 320);
    var since = view.tune ? 1e3 : t - V.portalStart;
    var fd = root.PORTAL.prepare(room, e, view.tune ? 0 : t, since);
    for (var i = 0; i < room.walls.length; i++) {
      var wall = room.walls[i];
      c.save();
      c.beginPath();
      c.rect(wall.gx, 0, wall.gw, room.GH);
      c.clip();
      root.PORTAL.drawWall(c, room, wall, fd, lw);
      if (view.tune) drawHorizon(c, room, wall, e, lw, i === room.walls.length - 1);
      c.restore();
    }
  }

  function drawScene(c, room, view, t) {
    if (view.scene === 'portal' && root.PORTAL) {
      drawPortal(c, room, view, t);
      return;
    }
    // Aquarium, espace, mur qui tombe, pièce inondée : view/scenes.js. En réglage, l'horizon par-dessus.
    var other = root.SCENES3D && root.SCENES3D[view.scene];
    if (other) {
      var lw0 = Math.max(1, room.GH / 320);
      other(c, room, view, view.tune ? 0 : t, lw0);
      if (view.tune) {
        var e0 = SPACE.eyePos(view);
        room.walls.forEach(function (wall, i) {
          c.save();
          c.beginPath();
          c.rect(wall.gx, 0, wall.gw, room.GH);
          c.clip();
          drawHorizon(c, room, wall, e0, lw0, i === room.walls.length - 1);
          c.restore();
        });
      }
      return;
    }
    var e = SPACE.eyePos(view);
    var sc = cubeScene(view, t);
    var lw = Math.max(1, room.GH / 320);
    for (var i = 0; i < room.walls.length; i++) {
      var wall = room.walls[i];
      c.save();
      c.beginPath();
      c.rect(wall.gx, 0, wall.gw, room.GH);
      c.clip();
      drawWall(c, room, wall, sc, lw);
      drawShadow(c, room, wall, sc);
      if (view.tune) drawTuneAids(c, room, wall, e, sc, lw, i === room.walls.length - 1);
      drawCube(c, room, wall, e, sc, lw, view.tune);
      c.restore();
    }
  }

  var VIEW3D = {
    // Une image de la vue 3D. c : contexte de l'écran, à l'échelle des pixels CSS.
    frame: function (c, W, H, dt, state, dpr) {
      ensure(state, W, H);
      // De retour sur la vue 3D après une pause (autre mode, accueil) : le coin se rouvre.
      var now = Date.now();
      if (now - (V.lastNow || 0) > 1500) V.portalStart = V.t;
      V.lastNow = now;
      V.t += Math.min(dt, 0.05);
      var room = V.room;
      if (V.fr && root.WARP) {
        var bw = Math.round(room.GW * dpr);
        var bh = Math.round(room.GH * dpr);
        if (!V.band) {
          V.band = document.createElement('canvas');
          V.bandCtx = V.band.getContext('2d');
        }
        if (V.band.width !== bw || V.band.height !== bh) {
          V.band.width = bw;
          V.band.height = bh;
        }
        V.bandCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        V.bandCtx.clearRect(0, 0, room.GW, room.GH);
        drawScene(V.bandCtx, room, V.view, V.t);
        V.warpMode = root.WARP.draw(c, V.band, V.fr, dpr);
      } else {
        V.warpMode = 'none';
        drawScene(c, room, V.view, V.t);
      }
    },
    debug: function () {
      return V;
    }
  };

  root.VIEW3D = VIEW3D;
})(this);
