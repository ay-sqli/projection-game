// Monde du jeu de plateforme : transforme les formes calées en terrain (sol, plateformes, eau),
// calcule la physique des personnages, et place départ, arrivée, pièces et ennemis.
// Partagé par l'écran du projecteur, le serveur (listes de matières) et les tests. Écrit en ES5.
//
// Repère : pixels de l'image projetée, x vers la droite, y vers le bas. Un personnage est repéré
// par le milieu de ses pieds (x, y). Toutes les distances du jeu sont en « unités » u : la taille
// du héros, proportionnelle à la hauteur de l'image.
(function (root) {
  'use strict';

  var isNode = typeof module !== 'undefined' && module.exports;
  var CURVES_ = isNode ? require('../curves.js') : root.CURVES;
  var TEMPLATES_ = isNode ? require('../templates.js') : root.TEMPLATES;

  // ---------- matières et décor ----------

  // Matières spéciales : la glace fait glisser, le trampoline fait rebondir, les tapis roulants
  // emportent ce qui est posé dessus, une plateforme fragile s'effondre peu après qu'on y a marché
  // (puis revient), la lave brûle comme l'eau noie.
  var MATERIALS = ['herbe', 'terre', 'pierre', 'bois', 'nuage', 'eau', 'glace', 'trampo', 'tapis_d', 'tapis_g', 'fragile', 'lave', 'aucun'];
  var MATERIAL_LABELS = {
    herbe: 'Herbe', terre: 'Terre', pierre: 'Pierre', bois: 'Bois', nuage: 'Nuage', eau: 'Eau',
    glace: 'Glace', trampo: 'Trampoline', tapis_d: 'Tapis →', tapis_g: 'Tapis ←', fragile: 'Fragile', lave: 'Lave',
    aucun: 'Aucune'
  };
  var MATERIAL_COLORS = {
    herbe: '#79b829', terre: '#8a5a2e', pierre: '#6f7680', bois: '#a8743f', nuage: '#e9f2fb', eau: '#3d9eff',
    glace: '#a8e6ff', trampo: '#ff4f8b', tapis_d: '#56606e', tapis_g: '#6e5660', fragile: '#d8b27a', lave: '#ff5a1f',
    aucun: '#3a3a44'
  };
  var DECOS = ['arbres', 'buissons', 'fleurs', 'rochers', 'champignons'];
  var DECO_LABELS = {
    arbres: 'Arbres', buissons: 'Buissons', fleurs: 'Fleurs', rochers: 'Rochers', champignons: 'Champignons'
  };
  var SOLID = { herbe: true, terre: true, pierre: true, bois: true, glace: true, trampo: true, tapis_d: true, tapis_g: true, fragile: true };
  // Le décor ne pousse que sur les matières qui restent en place.
  var DECORABLE = { herbe: true, terre: true, pierre: true, bois: true, glace: true };
  // Matières où l'on tombe : l'eau noie, la lave brûle.
  var HAZARD = { eau: true, lave: true };
  // Vitesse des tapis roulants, en unités par seconde.
  var BELT = { tapis_d: 2.4, tapis_g: -2.4 };
  // Ni départ, ni arrivée, ni loup sur ce qui bouge ou fait rebondir.
  var UNSTABLE = { fragile: true, trampo: true, tapis_d: true, tapis_g: true };
  // Épaisseur dessinée d'une plateforme tracée par une ligne ou une courbe, en unités.
  var THICK = {
    herbe: 0.5, terre: 0.5, pierre: 0.45, bois: 0.3, nuage: 0.42, eau: 0.32,
    glace: 0.42, trampo: 0.32, tapis_d: 0.36, tapis_g: 0.36, fragile: 0.3, lave: 0.32
  };
  var SIZES = { s: 0.75, m: 1, l: 1.35 };

  // Matière et décor par défaut d'une forme qui vient d'être posée.
  function defaultShapeGame(type) {
    if (type === 'coin' || type === 'face') return { mat: 'aucun', deco: {} };
    if (type === 'ligne') return { mat: 'bois', deco: {} };
    return { mat: 'herbe', deco: { buissons: true, fleurs: true } };
  }

  function cleanShapeGame(type, g) {
    var d = defaultShapeGame(type);
    if (!g || typeof g !== 'object') return d;
    var out = { mat: MATERIALS.indexOf(g.mat) >= 0 ? g.mat : d.mat, deco: {} };
    var src = g.deco && typeof g.deco === 'object' ? g.deco : d.deco;
    for (var i = 0; i < DECOS.length; i++) if (src[DECOS[i]] === true) out.deco[DECOS[i]] = true;
    // Passage : un téléporteur vers une autre forme (son identifiant).
    if (typeof g.link === 'string' && /^s\d{1,7}$/.test(g.link)) out.link = g.link;
    return out;
  }

  // Réglages communs du jeu, sauvegardés avec le profil.
  var DEFAULT_SETTINGS = {
    size: 'm', floor: false, birds: true, music: true, sfx: true, time: 'auto',
    mode: 'aventure', weather: 'clair', travel: true,
    diff: 'normal', lives: 3, levels: 0, boss: true, aim: true, resume: false
  };

  // Réglages de la partie montrés par la télécommande : chacun a sa liste de [valeur, libellé] et sa valeur
  // d'origine (celle d'avant ces réglages). Valeurs simples (texte, nombre, oui/non) : elles passent par le réseau.
  var YES_NO = [[false, 'Non'], [true, 'Oui']];
  var PLAY_CHOICES = [
    {
      k: 'diff', label: 'Difficulté', def: 'normal',
      opts: [['facile', 'Facile'], ['normal', 'Normale'], ['difficile', 'Difficile']],
      hint: 'Facile : ennemis plus lents et moins nombreux, plus de cœurs. Difficile : plus d\'ennemis, plus rapides.'
    },
    {
      k: 'lives', label: 'Cœurs au départ', def: 3,
      opts: [[3, '3 cœurs'], [5, '5 cœurs'], [7, '7 cœurs']],
      hint: 'Les cœurs de chaque joueur au début de la partie, et quand il revient après un KO.'
    },
    {
      k: 'levels', label: 'Fin de la partie', def: 0,
      opts: [[0, 'Sans fin'], [3, 'Après 3 niveaux'], [5, 'Après 5 niveaux'], [10, 'Après 10 niveaux']],
      hint: 'Après le dernier niveau, la partie est gagnée : le score final s\'affiche.'
    },
    {
      k: 'boss', label: 'Boss', def: true, opts: YES_NO,
      hint: 'Le Golem du coin garde un niveau sur quatre (mode Aventure).'
    },
    {
      k: 'aim', label: 'Visée automatique', def: true, opts: YES_NO,
      hint: 'Les boules visent toutes seules l\'ennemi le plus proche. Sinon, elles partent tout droit.'
    },
    {
      k: 'resume', label: 'Reprendre au dernier niveau', def: false, opts: YES_NO,
      hint: 'Une nouvelle partie repart du niveau atteint la dernière fois sur ce projecteur.'
    }
  ];

  // Ce que change la difficulté. « normal » est le jeu d'origine.
  //  foe : vitesse des loups, des aigles et des boules de feu du boss ;
  //  wolves, eagles : ennemis en plus (ou en moins) à chaque niveau, au plus maxWolves et maxEagles ;
  //  hearts : cœurs posés dans un niveau, avant le niveau 3 puis à partir du niveau 3 ;
  //  warn : temps entre le « ! » d'un aigle et son plongeon ; rest : repos d'un aigle entre deux plongeons ;
  //  inv : invincibilité après un coup ; drop : chance qu'un aigle abattu lâche un cœur ;
  //  bossHp, bossRate : points de vie et rythme des attaques du boss ;
  //  lavaWarn, lavaGap : mode « sol de lave », temps avant qu'un meuble brûle et entre deux meubles.
  var DIFFICULTY = {
    facile: {
      foe: 0.7, wolves: -1, maxWolves: 4, eagles: -1, maxEagles: 2, hearts: [2, 3], warn: 0.9, rest: 1.4,
      inv: 2.4, drop: 0.9, bossHp: 0.7, bossRate: 0.75, lavaWarn: 2.5, lavaGap: 1.3
    },
    normal: {
      foe: 1, wolves: 0, maxWolves: 6, eagles: 0, maxEagles: 3, hearts: [1, 2], warn: 0.55, rest: 1,
      inv: 1.6, drop: 0.6, bossHp: 1, bossRate: 1, lavaWarn: 1.8, lavaGap: 1
    },
    difficile: {
      foe: 1.25, wolves: 1, maxWolves: 8, eagles: 1, maxEagles: 4, hearts: [1, 1], warn: 0.4, rest: 0.75,
      inv: 1.1, drop: 0.4, bossHp: 1.3, bossRate: 1.25, lavaWarn: 1.3, lavaGap: 0.8
    }
  };

  function difficulty(name) {
    return DIFFICULTY[name] || DIFFICULTY.normal;
  }
  // Moment de la journée : « auto » change à chaque niveau (jour, après-midi, fin de journée, nuit).
  var TIMES = ['auto', 'day', 'afternoon', 'sunset', 'night'];
  // Règles de la partie : l'aventure à plusieurs, ou un mode où les joueurs s'affrontent.
  var GAME_MODES = ['aventure', 'course', 'loup', 'lave', 'roi'];
  var GAME_MODE_LABELS = {
    aventure: 'Aventure', course: 'Course au drapeau', loup: 'Loup touche-touche', lave: 'Le sol est de la lave', roi: 'Roi de l\'étagère'
  };
  // Météo : « auto » change à chaque niveau.
  var WEATHERS = ['clair', 'pluie', 'neige', 'vent', 'auto'];
  var WEATHER_LABELS = { clair: 'Beau temps', pluie: 'Pluie', neige: 'Neige', vent: 'Vent', auto: 'Auto' };
  var BOOL_SETTINGS = ['floor', 'birds', 'music', 'sfx', 'travel'];

  function cleanSettings(s) {
    var out = {};
    for (var k in DEFAULT_SETTINGS) if (DEFAULT_SETTINGS.hasOwnProperty(k)) out[k] = DEFAULT_SETTINGS[k];
    if (s && typeof s === 'object') {
      if (SIZES.hasOwnProperty(s.size)) out.size = s.size;
      if (TIMES.indexOf(s.time) >= 0) out.time = s.time;
      if (GAME_MODES.indexOf(s.mode) >= 0) out.mode = s.mode;
      if (WEATHERS.indexOf(s.weather) >= 0) out.weather = s.weather;
      for (var i = 0; i < BOOL_SETTINGS.length; i++) {
        if (typeof s[BOOL_SETTINGS[i]] === 'boolean') out[BOOL_SETTINGS[i]] = s[BOOL_SETTINGS[i]];
      }
      // Réglages de la partie : seulement une des valeurs de leur liste.
      for (var c = 0; c < PLAY_CHOICES.length; c++) {
        var ch = PLAY_CHOICES[c];
        for (var o = 0; o < ch.opts.length; o++) if (ch.opts[o][0] === s[ch.k]) out[ch.k] = s[ch.k];
      }
    }
    return out;
  }

  // Taille du héros en pixels : environ 7,5 % de la hauteur de l'image.
  function unitFor(W, H, size) {
    return Math.max(24, Math.min(160, H * 0.075 * (SIZES[size] || 1)));
  }

  // ---------- géométrie ----------

  function signedArea(p) {
    var a = 0;
    for (var i = 0; i < p.length; i++) {
      var j = (i + 1) % p.length;
      a += p[i][0] * p[j][1] - p[j][0] * p[i][1];
    }
    return a / 2;
  }

  // Enveloppe convexe (chaîne monotone) : le contour d'une boîte vue en perspective.
  function hull(points) {
    var pts = points.slice().sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    if (pts.length < 3) return pts;
    function cross(o, a, b) { return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); }
    var lower = [];
    var upper = [];
    var i;
    for (i = 0; i < pts.length; i++) {
      while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], pts[i]) <= 0) lower.pop();
      lower.push(pts[i]);
    }
    for (i = pts.length - 1; i >= 0; i--) {
      while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], pts[i]) <= 0) upper.pop();
      upper.push(pts[i]);
    }
    upper.pop();
    lower.pop();
    return lower.concat(upper);
  }

  function pointInPoly(poly, x, y) {
    var inside = false;
    for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      var xi = poly[i][0];
      var yi = poly[i][1];
      var xj = poly[j][0];
      var yj = poly[j][1];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }

  function bbox(poly) {
    var b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    for (var i = 0; i < poly.length; i++) {
      if (poly[i][0] < b.x0) b.x0 = poly[i][0];
      if (poly[i][0] > b.x1) b.x1 = poly[i][0];
      if (poly[i][1] < b.y0) b.y0 = poly[i][1];
      if (poly[i][1] > b.y1) b.y1 = poly[i][1];
    }
    return b;
  }

  // Contour d'une forme en pixels : { pts, closed }.
  function shapeOutline(s, W, H) {
    var tpl = TEMPLATES_[s.type];
    if (!tpl || !s.points) return null;
    var pts = s.points.map(function (p) { return [p[0] * W, p[1] * H]; });
    if (tpl.curve) {
      var c = CURVES_.outline(tpl, pts);
      return c ? { pts: c.pts, closed: c.closed } : null;
    }
    if (s.type === 'surface') return { pts: pts, closed: true };
    if (s.type === 'boite') return { pts: hull(pts), closed: true };
    if (s.type === 'ligne') return { pts: pts, closed: false };
    // Coin : les deux arêtes du sol (ou du plafond), qui se rejoignent au sommet.
    if (s.type === 'coin') return { pts: [pts[2], pts[0], pts[3]], closed: false };
    return null;
  }

  // Une arête est un sol si elle penche de moins de 53° environ.
  var WALK = 0.6;

  // Parties « dessus » d'un contour fermé (orienté à aire positive) : suites d'arêtes praticables.
  // Avec cette orientation, une arête du dessus va de gauche à droite.
  function topChains(poly) {
    var n = poly.length;
    var walk = [];
    var i;
    for (i = 0; i < n; i++) {
      var a = poly[i];
      var b = poly[(i + 1) % n];
      var len = Math.sqrt((b[0] - a[0]) * (b[0] - a[0]) + (b[1] - a[1]) * (b[1] - a[1]));
      walk.push(len > 0 && (b[0] - a[0]) / len >= WALK);
    }
    var startAt = walk.indexOf(false);
    if (startAt < 0) return [];
    var chains = [];
    var cur = null;
    for (var k = 1; k <= n; k++) {
      i = (startAt + k) % n;
      if (walk[i]) {
        if (!cur) cur = [poly[i]];
        cur.push(poly[(i + 1) % n]);
      } else if (cur) {
        chains.push(cur);
        cur = null;
      }
    }
    if (cur) chains.push(cur);
    return chains;
  }

  // Bande d'épaisseur t sous une ligne qui va de gauche à droite : le dessin d'une plateforme fine.
  function strip(line, t) {
    var n = line.length;
    var normals = [];
    var i;
    for (i = 0; i < n - 1; i++) {
      var dx = line[i + 1][0] - line[i][0];
      var dy = line[i + 1][1] - line[i][1];
      var len = Math.sqrt(dx * dx + dy * dy) || 1;
      normals.push([-dy / len, dx / len]);
    }
    var bottom = [];
    for (i = 0; i < n; i++) {
      var a = normals[Math.max(0, i - 1)];
      var b = normals[Math.min(normals.length - 1, i)];
      var nx = a[0] + b[0];
      var ny = a[1] + b[1];
      var nl = Math.sqrt(nx * nx + ny * ny) || 1;
      bottom.push([line[i][0] + (nx / nl) * t, line[i][1] + (ny / nl) * t]);
    }
    return line.concat(bottom.reverse());
  }

  // ---------- construction du monde ----------

  function addPiece(world, piece) {
    piece.bbox = bbox(piece.poly);
    world.pieces.push(piece);
    if (HAZARD[piece.mat]) {
      world.hazards.push(piece);
      return;
    }
    var oneWay = piece.mat === 'nuage' || !piece.closed;
    if (SOLID[piece.mat] && piece.closed) world.solids.push(piece);
    for (var c = 0; c < piece.tops.length; c++) {
      var chain = piece.tops[c];
      for (var i = 0; i < chain.length - 1; i++) {
        var a = chain[i];
        var b = chain[i + 1];
        var dx = b[0] - a[0];
        var len = Math.sqrt(dx * dx + (b[1] - a[1]) * (b[1] - a[1]));
        if (!len || Math.abs(dx) / len < WALK) continue;
        var l = dx > 0 ? a : b;
        var r = dx > 0 ? b : a;
        world.floors.push({ ax: l[0], ay: l[1], bx: r[0], by: r[1], oneWay: oneWay, piece: piece });
      }
    }
  }

  // shapes : les formes du serveur (points de 0 à 1, champ "game" pour la matière et le décor).
  function buildWorld(shapes, W, H, settings) {
    settings = cleanSettings(settings);
    var u = unitFor(W, H, settings.size);
    var world = { W: W, H: H, u: u, pieces: [], solids: [], floors: [], hazards: [] };
    for (var i = 0; i < shapes.length; i++) {
      var s = shapes[i];
      var g = cleanShapeGame(s.type, s.game);
      if (g.mat === 'aucun') continue;
      var o = shapeOutline(s, W, H);
      if (!o || o.pts.length < 2) continue;
      var piece = { id: s.id, mat: g.mat, deco: g.deco, link: g.link || null, closed: o.closed, poly: null, tops: [], line: null, gone: false };
      if (o.closed) {
        if (o.pts.length < 3) continue;
        var poly = o.pts.slice();
        if (signedArea(poly) < 0) poly.reverse();
        piece.poly = poly;
        piece.tops = topChains(poly);
      } else {
        var line = o.pts.slice();
        if (line[line.length - 1][0] < line[0][0]) line.reverse();
        piece.line = line;
        piece.poly = strip(line, u * THICK[g.mat]);
        piece.tops = [line];
      }
      addPiece(world, piece);
    }
    if (settings.floor) {
      // Sol de secours tout en bas de l'image.
      var top = H - 0.55 * u;
      var ground = [[-u, top], [W + u, top], [W + u, H + 2 * u], [-u, H + 2 * u]];
      addPiece(world, {
        id: '__sol', mat: 'herbe', deco: { buissons: true, fleurs: true }, closed: true,
        poly: ground, tops: topChains(ground), line: null
      });
    }
    return world;
  }

  // ---------- requêtes physiques ----------

  // Sol le plus haut sous x dont la hauteur est entre yTop et yBottom : { y, floor } ou null.
  // through : on ignore les sols qu'on peut traverser (étagères, nuages), pour descendre à travers.
  function floorAt(world, x, yTop, yBottom, through) {
    var best = null;
    for (var i = 0; i < world.floors.length; i++) {
      var f = world.floors[i];
      if (x < f.ax || x > f.bx || f.piece.gone || (through && f.oneWay)) continue;
      var y = f.bx > f.ax ? f.ay + ((f.by - f.ay) * (x - f.ax)) / (f.bx - f.ax) : Math.min(f.ay, f.by);
      if (y < yTop || y > yBottom) continue;
      if (!best || y < best.y) best = { y: y, floor: f };
    }
    return best;
  }

  function insideAny(list, x, y) {
    for (var i = 0; i < list.length; i++) {
      if (list[i].gone) continue;
      var b = list[i].bbox;
      if (x < b.x0 || x > b.x1 || y < b.y0 || y > b.y1) continue;
      if (pointInPoly(list[i].poly, x, y)) return list[i];
    }
    return null;
  }

  function insideSolid(world, x, y) {
    return !!insideAny(world.solids, x, y);
  }

  function inHazard(world, x, y) {
    return !!insideAny(world.hazards, x, y);
  }

  // La matière dangereuse sous ce point (eau ou lave), ou null.
  function hazardAt(world, x, y) {
    var p = insideAny(world.hazards, x, y);
    return p ? p.mat : null;
  }

  // Forme pleine qui contient ce point, ou null.
  function solidAt(world, x, y) {
    return insideAny(world.solids, x, y);
  }

  // ---------- physique d'un personnage ----------

  var G = 32; // gravité, en unités par seconde au carré
  var MAX_FALL = 18;

  // Sol sous un personnage : au milieu de ses pieds, sinon sur un bord (on tient au bord d'un rebord).
  function findFloor(world, b, yTop, yBottom) {
    var through = b.drop > 0;
    var f = floorAt(world, b.x, yTop, yBottom, through);
    if (f) return f;
    var l = floorAt(world, b.x - b.w * 0.42, yTop, yBottom, through);
    var r = floorAt(world, b.x + b.w * 0.42, yTop, yBottom, through);
    if (l && r) return l.y < r.y ? l : r;
    return l || r;
  }

  // Un mur devant ? On teste le côté qui avance, à mi-hauteur et près de la tête :
  // les pieds restent libres pour monter les pentes douces.
  function blocked(world, b, nx) {
    var side = nx > b.x ? 1 : nx < b.x ? -1 : 0;
    if (!side) return false;
    var x = nx + (side * b.w) / 2;
    return insideSolid(world, x, b.y - b.h * 0.35) || insideSolid(world, x, b.y - b.h * 0.8);
  }

  function headBlocked(world, b, ny) {
    var y = ny - b.h;
    return insideSolid(world, b.x, y) || insideSolid(world, b.x - b.w * 0.3, y) || insideSolid(world, b.x + b.w * 0.3, y);
  }

  // Avance un personnage d'un petit pas dt. Le code appelant a réglé vx (et vy pour un saut).
  // b : { x, y, vx, vy, w, h, onGround, floor }. gravity : facteur de gravité (saut relâché, etc.).
  // Renvoie les événements du pas : landed, head, wall, edge.
  function moveBody(world, b, dt, gravity) {
    var u = world.u;
    var ev = { landed: false, head: false, wall: false, edge: false };
    if (b.drop > 0) b.drop = Math.max(0, b.drop - dt);

    // Horizontal, borné aux bords de l'image. Un tapis roulant emporte ce qui est posé dessus.
    var belt = b.onGround && b.floor && b.floor.piece ? (BELT[b.floor.piece.mat] || 0) * u : 0;
    var want = b.x + (b.vx + belt) * dt;
    var nx = Math.max(b.w / 2, Math.min(world.W - b.w / 2, want));
    if (nx !== want) ev.edge = true;
    if (blocked(world, b, nx)) {
      nx = b.x;
      ev.wall = true;
    }
    var dx = nx - b.x;
    b.x = nx;

    // Au sol : on suit le relief (pentes, courbes) tant qu'il reste à portée.
    if (b.onGround) {
      var reach = 0.22 * b.h + Math.abs(dx) * 1.5;
      var f = b.vy >= 0 ? findFloor(world, b, b.y - reach, b.y + reach) : null;
      if (f) {
        b.y = f.y;
        b.vy = 0;
        b.floor = f.floor;
      } else {
        b.onGround = false;
        b.floor = null;
      }
    }

    if (!b.onGround) {
      b.vy = Math.min(b.vy + G * u * (gravity || 1) * dt, MAX_FALL * u);
      var ny = b.y + b.vy * dt;
      if (b.vy < 0) {
        if (headBlocked(world, b, ny)) {
          ev.head = true;
          b.vy = 0;
          ny = b.y;
        } else if (ny - b.h < 0) {
          // Le haut de l'image (ou du cadre de jeu) est un plafond : la tête ne sort pas du cadre.
          ev.head = true;
          b.vy = 0;
          ny = Math.max(ny, b.h);
        }
      } else {
        // On ne se pose que si les pieds étaient au-dessus du sol : on traverse les plateformes par en dessous.
        var f2 = findFloor(world, b, b.y - 1 - Math.abs(dx) * 1.5, ny);
        if (f2) {
          ny = f2.y;
          b.vy = 0;
          b.onGround = true;
          b.floor = f2.floor;
          ev.landed = true;
        }
      }
      b.y = ny;
    }

    // Pieds entrés dans une pente en sautant contre elle : on remonte sur la surface.
    if (insideSolid(world, b.x, b.y - 1)) {
      var up = floorAt(world, b.x, b.y - 0.45 * b.h, b.y + 1);
      if (up) {
        b.y = up.y;
        if (b.vy >= 0) {
          if (!b.onGround) ev.landed = true;
          b.vy = 0;
          b.onGround = true;
          b.floor = up.floor;
        }
      }
    }

    // Coincé dans un bloc (formes déplacées pendant la partie) : on ressort par le dessus.
    if (insideSolid(world, b.x, b.y - b.h * 0.5)) {
      var best = null;
      for (var i = 0; i < world.floors.length; i++) {
        var fl = world.floors[i];
        if (b.x < fl.ax || b.x > fl.bx || fl.piece.gone) continue;
        var y = fl.ay + ((fl.by - fl.ay) * (b.x - fl.ax)) / (fl.bx - fl.ax || 1);
        if (y < b.y - b.h * 0.5 && y > b.y - 6 * u && !insideSolid(world, b.x, y - b.h * 0.5)) {
          if (!best || y > best.y) best = { y: y, floor: fl };
        }
      }
      if (best) {
        b.y = best.y;
        b.vy = 0;
        b.onGround = true;
        b.floor = best.floor;
      }
    }
    return ev;
  }

  // Stick vers le bas : posé sur un sol qu'on peut traverser (étagère, nuage), on passe à travers et on
  // tombe en dessous. Renvoie true si c'est le cas (le sol de secours et les meubles pleins portent).
  function dropThrough(b) {
    if (!b.onGround || !b.floor || !b.floor.oneWay) return false;
    b.drop = 0.22;
    b.onGround = false;
    b.floor = null;
    b.vy = Math.max(b.vy || 0, 0);
    return true;
  }

  // ---------- placement d'un niveau ----------

  function rng(seed) {
    var s = (seed >>> 0) || 1;
    return function () {
      s = (Math.imul ? Math.imul(s, 1664525) + 1013904223 : (s * 1664525 + 1013904223)) >>> 0;
      return s / 4294967296;
    };
  }

  function hashStr(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul ? Math.imul(h, 16777619) : (h * 16777619) >>> 0;
    }
    return h >>> 0;
  }

  // Endroits où un personnage peut se tenir debout, tous les demi-u le long des sols.
  function spots(world) {
    var u = world.u;
    var out = [];
    for (var k = 0; k < world.floors.length; k++) {
      var f = world.floors[k];
      var len = f.bx - f.ax;
      var n = Math.max(1, Math.floor(len / (0.5 * u)));
      for (var i = 0; i <= n; i++) {
        var x = f.ax + (len * i) / n;
        if (x < 0.4 * u || x > world.W - 0.4 * u) continue;
        var y = f.ay + ((f.by - f.ay) * (x - f.ax)) / (len || 1);
        if (y < 1.1 * u || y > world.H - 0.05 * u) continue;
        if (insideSolid(world, x, y - 0.5 * u) || insideSolid(world, x, y - 1.05 * u)) continue;
        if (inHazard(world, x, y - 0.3 * u)) continue;
        out.push({ x: x, y: y, floor: f });
      }
    }
    return out;
  }

  function shuffle(list, r) {
    for (var i = list.length - 1; i > 0; i--) {
      var j = Math.floor(r() * (i + 1));
      var t = list[i];
      list[i] = list[j];
      list[j] = t;
    }
    return list;
  }

  // Niveau n : départ et arrivée aux deux bouts du monde (inversés un niveau sur deux),
  // pièces au-dessus des sols, loups sur les sols assez larges, aigles à partir du niveau 2,
  // et des cœurs qui rendent une vie. diff : la difficulté ('facile', 'normal' par défaut, 'difficile').
  function layout(world, level, diff) {
    var u = world.u;
    var D = difficulty(diff);
    var all = spots(world);
    if (!all.length) return null;
    var r = rng(level * 7919 + 13);
    all.sort(function (a, b) { return a.x - b.x; });
    var flip = level % 2 === 0;
    // Départ et arrivée sur un sol stable (pas sur un trampoline, un tapis ou une planche fragile).
    var steady = all.filter(function (p) { return !UNSTABLE[p.floor.piece.mat]; });
    if (!steady.length) steady = all;
    var start = flip ? steady[steady.length - 1] : steady[0];
    var goal = flip ? steady[0] : steady[steady.length - 1];
    var near = function (a, b, dx, dy) { return Math.abs(a.x - b.x) < dx && Math.abs(a.y - b.y) < dy; };

    var coins = [];
    var maxCoins = Math.min(30, 10 + level * 3);
    for (var i = 0; i < all.length && coins.length < maxCoins; i++) {
      var sp = all[i];
      if (near(sp, start, 1.4 * u, 2 * u) || near(sp, goal, 1.1 * u, 2 * u)) continue;
      if (r() < 0.4) continue;
      var c = { x: sp.x, y: sp.y - 0.75 * u };
      var crowded = false;
      for (var k = 0; k < coins.length; k++) {
        if (Math.abs(coins[k].x - c.x) < 0.9 * u && Math.abs(coins[k].y - c.y) < 0.9 * u) crowded = true;
      }
      if (!crowded) coins.push(c);
    }

    var wolves = [];
    var nWolves = Math.min(D.maxWolves, level + 1 + D.wolves);
    var cands = shuffle(steady.filter(function (p) {
      if (Math.abs(p.x - start.x) < 3.2 * u) return false;
      if (near(p, goal, 1.3 * u, 2 * u)) return false;
      return !!floorAt(world, p.x - 0.9 * u, p.y - 0.4 * u, p.y + 0.4 * u) &&
        !!floorAt(world, p.x + 0.9 * u, p.y - 0.4 * u, p.y + 0.4 * u);
    }), r);
    for (i = 0; i < cands.length && wolves.length < nWolves; i++) {
      var ok = true;
      for (k = 0; k < wolves.length; k++) if (near(cands[i], wolves[k], 2.5 * u, 1.5 * u)) ok = false;
      if (ok) wolves.push({ x: cands[i].x, y: cands[i].y, dir: r() < 0.5 ? -1 : 1 });
    }

    var eagles = [];
    for (i = 0; i < Math.min(D.maxEagles, level - 1 + D.eagles); i++) {
      eagles.push({
        y: world.H * (0.14 + 0.36 * r()),
        dir: r() < 0.5 ? -1 : 1,
        delay: 2 + i * 3.5 + r() * 2,
        speed: (2.2 + level * 0.2) * u * D.foe
      });
    }

    // Cœurs à ramasser : un par niveau, deux à partir du niveau 3 (selon la difficulté), loin du départ.
    var hearts = [];
    var nHearts = D.hearts[level >= 3 ? 1 : 0];
    var hc = shuffle(all.filter(function (p) {
      return Math.abs(p.x - start.x) > 3 * u && !near(p, goal, 1.5 * u, 2 * u);
    }), r);
    if (!hc.length) hc = all.filter(function (p) { return p !== start && p !== goal; });
    for (i = 0; i < hc.length && hearts.length < nHearts; i++) {
      var hp = { x: hc[i].x, y: hc[i].y - 0.8 * u };
      var close = false;
      for (k = 0; k < hearts.length; k++) if (near(hp, hearts[k], 3 * u, 2 * u)) close = true;
      if (!close) hearts.push(hp);
    }
    // Pas de pièce collée à un cœur.
    coins = coins.filter(function (c) {
      for (var j = 0; j < hearts.length; j++) if (near(c, hearts[j], 0.8 * u, 0.8 * u)) return false;
      return true;
    });

    var extra = extras(world, level, all, steady, start, goal, r);
    // Pas de pièce sur une clé, un coffre, une porte ou un point de reprise.
    var taken = extra.checkpoints.concat(extra.chest ? [extra.chest] : [], extra.key ? [extra.key] : [], extra.doors);
    coins = coins.filter(function (c) {
      for (var j = 0; j < taken.length; j++) if (near(c, taken[j], 0.7 * u, 1.2 * u)) return false;
      return true;
    });

    return {
      start: start, goal: goal, coins: coins, wolves: wolves, eagles: eagles, hearts: hearts,
      checkpoints: extra.checkpoints, key: extra.key, chest: extra.chest, doors: extra.doors
    };
  }

  // L'endroit de la liste le plus proche de x (et assez loin des endroits à éviter), ou null.
  function spotNear(list, x, avoid, minDist) {
    var best = null;
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      var ok = true;
      for (var k = 0; k < avoid.length; k++) {
        if (Math.abs(p.x - avoid[k].x) < minDist && Math.abs(p.y - avoid[k].y) < 2 * minDist) ok = false;
      }
      if (ok && (!best || Math.abs(p.x - x) < Math.abs(best.x - x))) best = p;
    }
    return best;
  }

  // Points de reprise entre le départ et l'arrivée, clé et coffre (à partir du niveau 2), portes des
  // passages posés sur les formes, et un passage secret qui raccourcit le niveau (à partir du niveau 3).
  function extras(world, level, all, steady, start, goal, r) {
    var u = world.u;
    var span = Math.abs(goal.x - start.x);
    var dir = goal.x >= start.x ? 1 : -1;
    var checkpoints = [];
    var n = span > 14 * u ? 2 : span > 8 * u ? 1 : 0;
    for (var i = 1; i <= n; i++) {
      var cp = spotNear(steady, start.x + (dir * span * i) / (n + 1), [start, goal].concat(checkpoints), 2.5 * u);
      if (cp) checkpoints.push({ x: cp.x, y: cp.y });
    }

    var key = null;
    var chest = null;
    if (level >= 2) {
      var far = shuffle(all.filter(function (p) {
        return Math.abs(p.x - start.x) > 4 * u && Math.abs(p.x - goal.x) > 1.5 * u;
      }), r);
      if (far.length) key = { x: far[0].x, y: far[0].y - 0.8 * u };
      for (i = 1; i < far.length && key; i++) {
        var c = far[i];
        if (UNSTABLE[c.floor.piece.mat] || Math.abs(c.x - key.x) < 4 * u) continue;
        chest = { x: c.x, y: c.y };
        break;
      }
      if (!chest) key = null;
    }

    // Portes : une par forme reliée à une autre forme ; chaque paire sert dans les deux sens.
    var doors = [];
    var byPiece = {};
    var avoid = [start, goal].concat(checkpoints);
    function doorOn(piece) {
      if (byPiece[piece.id] !== undefined) return byPiece[piece.id];
      var mine = all.filter(function (p) { return p.floor.piece === piece && !UNSTABLE[piece.mat]; });
      if (!mine.length) mine = all.filter(function (p) { return p.floor.piece === piece; });
      if (!mine.length) return (byPiece[piece.id] = -1);
      var mid = (piece.bbox.x0 + piece.bbox.x1) / 2;
      var sp = spotNear(mine, mid, avoid, 1.2 * u) || spotNear(mine, mid, [], 0);
      doors.push({ x: sp.x, y: sp.y, to: -1, pair: 0, secret: false });
      avoid.push(sp);
      return (byPiece[piece.id] = doors.length - 1);
    }
    var pairs = 0;
    for (i = 0; i < world.pieces.length; i++) {
      var a = world.pieces[i];
      if (!a.link || a.link === a.id) continue;
      var b = null;
      for (var k = 0; k < world.pieces.length; k++) if (world.pieces[k].id === a.link) b = world.pieces[k];
      if (!b) continue;
      var da = doorOn(a);
      var db = doorOn(b);
      if (da < 0 || db < 0 || da === db || doors[da].to >= 0 || doors[db].to >= 0) continue;
      doors[da].to = db;
      doors[db].to = da;
      doors[da].pair = doors[db].pair = pairs++;
    }
    doors = doors.filter(function (d) { return d.to >= 0; });
    // Les numéros ont pu changer en retirant les portes seules : on relie de nouveau par paire.
    for (i = 0; i < doors.length; i++) {
      for (k = 0; k < doors.length; k++) if (k !== i && doors[k].pair === doors[i].pair) doors[i].to = k;
    }

    if (level >= 3 && span > 10 * u) {
      var sa = spotNear(steady, start.x + dir * 2.5 * u, avoid, 1.2 * u);
      var sb = spotNear(steady, goal.x - dir * 3 * u, avoid.concat(sa ? [sa] : []), 1.2 * u);
      if (sa && sb && Math.abs(sb.x - sa.x) > 5 * u) {
        var ia = doors.length;
        doors.push({ x: sa.x, y: sa.y, to: ia + 1, pair: pairs, secret: true });
        doors.push({ x: sb.x, y: sb.y, to: ia, pair: pairs, secret: true });
      }
    }
    return { checkpoints: checkpoints, key: key, chest: chest, doors: doors };
  }

  var WORLD = {
    MATERIALS: MATERIALS,
    MATERIAL_LABELS: MATERIAL_LABELS,
    MATERIAL_COLORS: MATERIAL_COLORS,
    DECOS: DECOS,
    DECO_LABELS: DECO_LABELS,
    SOLID: SOLID,
    DECORABLE: DECORABLE,
    HAZARD: HAZARD,
    BELT: BELT,
    UNSTABLE: UNSTABLE,
    THICK: THICK,
    SIZES: SIZES,
    DEFAULT_SETTINGS: DEFAULT_SETTINGS,
    PLAY_CHOICES: PLAY_CHOICES,
    DIFFICULTY: DIFFICULTY,
    difficulty: difficulty,
    TIMES: TIMES,
    GAME_MODES: GAME_MODES,
    GAME_MODE_LABELS: GAME_MODE_LABELS,
    WEATHERS: WEATHERS,
    WEATHER_LABELS: WEATHER_LABELS,
    G: G,
    defaultShapeGame: defaultShapeGame,
    cleanShapeGame: cleanShapeGame,
    cleanSettings: cleanSettings,
    unitFor: unitFor,
    signedArea: signedArea,
    hull: hull,
    pointInPoly: pointInPoly,
    shapeOutline: shapeOutline,
    topChains: topChains,
    buildWorld: buildWorld,
    floorAt: floorAt,
    insideSolid: insideSolid,
    inHazard: inHazard,
    hazardAt: hazardAt,
    solidAt: solidAt,
    moveBody: moveBody,
    dropThrough: dropThrough,
    spots: spots,
    layout: layout,
    rng: rng,
    hashStr: hashStr
  };
  if (isNode) module.exports = WORLD;
  else root.WORLD = WORLD;
})(this);
