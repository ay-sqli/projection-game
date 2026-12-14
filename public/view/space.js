// Vue 3D immersive : la pièce en 3D, vue depuis l'œil du spectateur.
// Les cadres de jeu sont des pans de mur. On en déduit des murs en 3D (un coin de pièce pour deux
// cadres), puis chaque point 3D est dessiné là où le rayon « œil → point » touche le mur. Depuis la
// place de l'œil, l'objet paraît en volume devant le coin : c'est le principe de l'anamorphose.
//
// Unité : la hauteur des cadres (1). Repère : X vers la droite du spectateur, Y vers le haut (0 en
// bas des cadres, 1 en haut), Z vers le spectateur. L'origine est au pied du coin, ou au milieu du
// mur s'il n'y a qu'un pan. Écrit en ES5 pour le navigateur du projecteur ; chargé aussi par Node.
(function (root) {
  'use strict';

  var isNode = typeof module !== 'undefined' && module.exports;

  // Scènes de la vue 3D. portal : le coin s'ouvre sur une salle. aquarium, espace, mur (le mur tombe
  // brique par brique) et inonde (la pièce se remplit d'eau) : view/scenes.js. lights et furniture sont
  // les anciens modes Démo et 3D.
  var SCENES = ['cube', 'portal', 'aquarium', 'espace', 'mur', 'inonde', 'lights', 'furniture'];
  var LIMITS = { side: [-5, 5], up: [-3, 4], dist: [0.5, 10], angle: [60, 180] };
  var DEFAULT_EYE = { side: 0, up: 0.5, dist: 2.5 };
  var DEFAULT_ANGLE = 90;
  var NEAR = 0.04; // on coupe ce qui passe à moins de 4 % de hauteur de cadre du plan de l'œil

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  function num(v, d) {
    return typeof v === 'number' && isFinite(v) ? v : d;
  }

  function round(v) {
    return Math.round(v * 1000) / 1000;
  }

  // Réglages de la vue, tels que le serveur les garde dans le profil.
  function cleanView(v) {
    v = v && typeof v === 'object' ? v : {};
    var e = v.eye && typeof v.eye === 'object' ? v.eye : {};
    return {
      scene: SCENES.indexOf(v.scene) >= 0 ? v.scene : 'cube',
      angle: round(clamp(num(v.angle, DEFAULT_ANGLE), LIMITS.angle[0], LIMITS.angle[1])),
      eye: {
        side: round(clamp(num(e.side, DEFAULT_EYE.side), LIMITS.side[0], LIMITS.side[1])),
        up: round(clamp(num(e.up, DEFAULT_EYE.up), LIMITS.up[0], LIMITS.up[1])),
        dist: round(clamp(num(e.dist, DEFAULT_EYE.dist), LIMITS.dist[0], LIMITS.dist[1]))
      },
      tune: v.tune === true
    };
  }

  function eyePos(view) {
    var e = cleanView(view).eye;
    return [e.side, e.up, e.dist];
  }

  // Les murs en 3D. fr : cadres de game/frame.js (ou null : toute l'image est un mur plat).
  // W, H : taille de l'écran ; angle : angle entre deux murs voisins, en degrés (90 : coin de pièce).
  // Chaque mur : gx, gw (sa place dans la bande du jeu), w (largeur en hauteurs de cadre),
  // o (pied du bord gauche), d (direction du mur, vers la droite), m (normale, vers la pièce).
  function buildRoom(fr, W, H, angle) {
    var faces = fr ? fr.faces : [{ gx: 0, gw: W }];
    var GH = fr ? fr.GH : H;
    var GW = fr ? fr.GW : W;
    var turn = (180 - clamp(num(angle, DEFAULT_ANGLE), LIMITS.angle[0], LIMITS.angle[1])) * Math.PI / 180;
    var c = Math.cos(turn);
    var s = Math.sin(turn);
    // Vus de dessus (x, z) : les murs bout à bout, en tournant vers la pièce à chaque arête.
    var pos = [0, 0];
    var dir = [1, 0];
    var raw = [];
    var i;
    for (i = 0; i < faces.length; i++) {
      var w = faces[i].gw / GH;
      raw.push({ o: pos, d: dir, w: w, gx: faces[i].gx, gw: faces[i].gw });
      pos = [pos[0] + w * dir[0], pos[1] + w * dir[1]];
      dir = [dir[0] * c - dir[1] * s, dir[0] * s + dir[1] * c];
    }
    function normal(d) {
      return [-d[1], d[0]];
    }
    // Le spectateur regarde l'arête du milieu (nombre pair de murs) ou le milieu du mur central.
    var n = raw.length;
    var anchor;
    var axis;
    if (n % 2 === 0) {
      var k = n / 2;
      anchor = raw[k].o;
      var na = normal(raw[k - 1].d);
      var nb = normal(raw[k].d);
      axis = [na[0] + nb[0], na[1] + nb[1]];
    } else {
      var mid = raw[(n - 1) / 2];
      anchor = [mid.o[0] + (mid.d[0] * mid.w) / 2, mid.o[1] + (mid.d[1] * mid.w) / 2];
      axis = normal(mid.d);
    }
    var len = Math.sqrt(axis[0] * axis[0] + axis[1] * axis[1]);
    if (!(len > 1e-9)) {
      // Murs repliés l'un sur l'autre : on regarde le premier.
      axis = normal(raw[0].d);
      len = 1;
    }
    axis = [axis[0] / len, axis[1] / len];
    var right = [axis[1], -axis[0]];
    function point(p) {
      var dx = p[0] - anchor[0];
      var dz = p[1] - anchor[1];
      return [dx * right[0] + dz * right[1], 0, dx * axis[0] + dz * axis[1]];
    }
    function vector(d) {
      return [d[0] * right[0] + d[1] * right[1], 0, d[0] * axis[0] + d[1] * axis[1]];
    }
    var walls = [];
    for (i = 0; i < n; i++) {
      var r = raw[i];
      var d = vector(r.d);
      walls.push({ index: i, gx: r.gx, gw: r.gw, w: r.w, o: point(r.o), d: d, m: [-d[2], 0, d[0]] });
    }
    // ax : position de l'origine (le coin, ou le milieu du mur) dans la bande du jeu.
    var ax = n % 2 === 0 ? raw[n / 2].gx : raw[(n - 1) / 2].gx + raw[(n - 1) / 2].gw / 2;
    return { walls: walls, GW: GW, GH: GH, ax: ax, framed: !!fr };
  }

  // Distance signée de p au plan du mur (positive côté pièce).
  function wallSide(wall, p) {
    return (p[0] - wall.o[0]) * wall.m[0] + (p[2] - wall.o[2]) * wall.m[2];
  }

  // Point 3D p vu depuis o (l'œil, ou une lampe pour les ombres), posé sur le plan du mur :
  // point de la bande du jeu [x, y], ou null si le rayon ne va pas vers le mur.
  function toBand(room, wall, o, p) {
    var m = wall.m;
    var den = (p[0] - o[0]) * m[0] + (p[2] - o[2]) * m[2];
    var h = -wallSide(wall, o); // négatif si o est devant le mur
    if (!(den < -1e-9) || !(h < 0)) return null;
    var t = h / den;
    var qx = o[0] + t * (p[0] - o[0]);
    var qy = o[1] + t * (p[1] - o[1]);
    var qz = o[2] + t * (p[2] - o[2]);
    var u = (qx - wall.o[0]) * wall.d[0] + (qz - wall.o[2]) * wall.d[2];
    return [wall.gx + u * room.GH, room.GH * (1 - qy)];
  }

  // Comme toBand, avec en plus le facteur d'agrandissement t : un petit objet de taille r en p
  // paraît sur le mur avec une taille d'environ r × t.
  function toBandT(room, wall, o, p) {
    var b = toBand(room, wall, o, p);
    if (!b) return null;
    var q = fromBand(room, wall, b);
    var dq = sub(q, o);
    var dp = sub(p, o);
    return [b[0], b[1], Math.sqrt(dot(dq, dq) / Math.max(1e-12, dot(dp, dp)))];
  }

  // Point de la bande sur un mur → point 3D sur ce mur.
  function fromBand(room, wall, b) {
    var u = (b[0] - wall.gx) / room.GH;
    return [wall.o[0] + u * wall.d[0], 1 - b[1] / room.GH, wall.o[2] + u * wall.d[2]];
  }

  // Polygone 3D coupé au plan parallèle au mur qui passe juste devant o : ce qui est derrière ne
  // touche pas le mur. Les lignes droites restent droites une fois posées sur le mur.
  function clipFront(wall, o, pts) {
    var m = wall.m;
    function sd(p) {
      return (p[0] - o[0]) * m[0] + (p[2] - o[2]) * m[2] + NEAR;
    }
    var out = [];
    for (var i = 0; i < pts.length; i++) {
      var a = pts[i];
      var b = pts[(i + 1) % pts.length];
      var da = sd(a);
      var db = sd(b);
      if (da < 0) out.push(a);
      if (da < 0 !== db < 0) {
        var t = da / (da - db);
        out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2])]);
      }
    }
    return out;
  }

  // Polygone 3D vu depuis o, sur un mur : points de la bande, ou null s'il ne s'y voit pas.
  function projectPoly(room, wall, o, pts) {
    if (wallSide(wall, o) <= 0) return null;
    var clipped = clipFront(wall, o, pts);
    if (clipped.length < 3) return null;
    var out = [];
    for (var i = 0; i < clipped.length; i++) {
      var b = toBand(room, wall, o, clipped[i]);
      if (!b) return null;
      out.push(b);
    }
    return out;
  }

  // Segment 3D vu depuis o, sur un mur : deux points de la bande, ou null.
  function projectSegment(room, wall, o, a, b) {
    if (wallSide(wall, o) <= 0) return null;
    var m = wall.m;
    var da = (a[0] - o[0]) * m[0] + (a[2] - o[2]) * m[2] + NEAR;
    var db = (b[0] - o[0]) * m[0] + (b[2] - o[2]) * m[2] + NEAR;
    if (da >= 0 && db >= 0) return null;
    if (da >= 0 || db >= 0) {
      var t = da / (da - db);
      var c = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2])];
      if (da >= 0) a = c;
      else b = c;
    }
    var pa = toBand(room, wall, o, a);
    var pb = toBand(room, wall, o, b);
    return pa && pb ? [pa, pb] : null;
  }

  // Enveloppe convexe de points 2D (chaîne monotone), dans le sens des aiguilles d'une montre à l'écran.
  function hull(pts) {
    var p = pts.slice().sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    if (p.length < 3) return p;
    function cross(o, a, b) {
      return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    }
    var lower = [];
    var upper = [];
    var i;
    for (i = 0; i < p.length; i++) {
      while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p[i]) <= 0) lower.pop();
      lower.push(p[i]);
    }
    for (i = p.length - 1; i >= 0; i--) {
      while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p[i]) <= 0) upper.pop();
      upper.push(p[i]);
    }
    lower.pop();
    upper.pop();
    return lower.concat(upper);
  }

  // Ombre d'un objet convexe (ses sommets) éclairé par une lampe ponctuelle, sur un mur :
  // polygone de la bande, ou null si l'objet n'est pas entre la lampe et le mur.
  function shadowOn(room, wall, light, verts) {
    var pts = [];
    for (var i = 0; i < verts.length; i++) {
      if (wallSide(wall, verts[i]) >= wallSide(wall, light)) return null;
      var b = toBand(room, wall, light, verts[i]);
      if (!b) return null;
      pts.push(b);
    }
    var h = hull(pts);
    return h.length >= 3 ? h : null;
  }

  // Tache de lumière d'une lampe sur un mur : le point le plus éclairé (dans la bande) et la
  // distance de la lampe au mur (en pixels de la bande). Null si la lampe est derrière le mur.
  function poolOn(room, wall, light) {
    var h = wallSide(wall, light);
    if (!(h > 0)) return null;
    var foot = [light[0] - h * wall.m[0], light[1], light[2] - h * wall.m[2]];
    var u = (foot[0] - wall.o[0]) * wall.d[0] + (foot[2] - wall.o[2]) * wall.d[2];
    return { x: wall.gx + u * room.GH, y: room.GH * (1 - foot[1]), h: h * room.GH };
  }

  // Petite algèbre 3D.
  function sub(a, b) {
    return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  }

  function dot(a, b) {
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  }

  function cross3(a, b) {
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  }

  function norm(a) {
    var l = Math.sqrt(dot(a, a)) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  }

  // Matrice de rotation (par lignes) d'angle a autour de l'axe unitaire k.
  function rotation(k, a) {
    var c = Math.cos(a);
    var s = Math.sin(a);
    var t = 1 - c;
    var x = k[0];
    var y = k[1];
    var z = k[2];
    return [
      t * x * x + c, t * x * y - s * z, t * x * z + s * y,
      t * x * y + s * z, t * y * y + c, t * y * z - s * x,
      t * x * z - s * y, t * y * z + s * x, t * z * z + c
    ];
  }

  function rotate(r, v) {
    return [
      r[0] * v[0] + r[1] * v[1] + r[2] * v[2],
      r[3] * v[0] + r[4] * v[1] + r[5] * v[2],
      r[6] * v[0] + r[7] * v[1] + r[8] * v[2]
    ];
  }

  // Cube de centre c, d'arête size, tourné par r : 8 sommets et 6 faces (indices, normale sortante).
  var CUBE_FACES = [
    { v: [0, 1, 3, 2], n: [0, 0, -1] },
    { v: [4, 6, 7, 5], n: [0, 0, 1] },
    { v: [0, 4, 5, 1], n: [0, -1, 0] },
    { v: [2, 3, 7, 6], n: [0, 1, 0] },
    { v: [0, 2, 6, 4], n: [-1, 0, 0] },
    { v: [1, 5, 7, 3], n: [1, 0, 0] }
  ];

  function cube(c, size, r) {
    var h = size / 2;
    var verts = [];
    for (var i = 0; i < 8; i++) {
      var local = [i & 1 ? h : -h, i & 2 ? h : -h, i & 4 ? h : -h];
      var p = rotate(r, local);
      verts.push([c[0] + p[0], c[1] + p[1], c[2] + p[2]]);
    }
    var faces = CUBE_FACES.map(function (f) {
      var pts = f.v.map(function (k) { return verts[k]; });
      var center = [0, 0, 0];
      pts.forEach(function (p) {
        center[0] += p[0] / 4;
        center[1] += p[1] / 4;
        center[2] += p[2] / 4;
      });
      return { pts: pts, n: rotate(r, f.n), center: center };
    });
    return { verts: verts, faces: faces };
  }

  var SPACE = {
    SCENES: SCENES,
    LIMITS: LIMITS,
    DEFAULT_EYE: DEFAULT_EYE,
    DEFAULT_ANGLE: DEFAULT_ANGLE,
    cleanView: cleanView,
    eyePos: eyePos,
    buildRoom: buildRoom,
    wallSide: wallSide,
    toBand: toBand,
    toBandT: toBandT,
    fromBand: fromBand,
    clipFront: clipFront,
    projectPoly: projectPoly,
    projectSegment: projectSegment,
    hull: hull,
    shadowOn: shadowOn,
    poolOn: poolOn,
    sub: sub,
    dot: dot,
    cross: cross3,
    norm: norm,
    rotation: rotation,
    rotate: rotate,
    cube: cube
  };

  if (isNode) module.exports = SPACE;
  else root.SPACE = SPACE;
})(this);
