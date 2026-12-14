// Cœur du serveur : il garde l'état du calage (les formes et leurs points), le diffuse à l'écran du
// projecteur et aux télécommandes, sauvegarde les profils et relaie les boutons des manettes.
// Le même code tourne à deux endroits :
// - sur le PC (server.js), avec les profils dans des fichiers et des connexions WebSocket ;
// - sans PC, dans la page du projecteur (net.js), avec les profils dans le navigateur et des
//   connexions WebRTC vers les téléphones.
// Un « client » est n'importe quel objet avec send(texte) et readyState (1 = ouvert).
(function (root) {
  'use strict';

  const isNode = typeof module !== 'undefined' && module.exports;
  const TEMPLATES = isNode ? require('../templates.js') : root.TEMPLATES;
  const CURVES = isNode ? require('../curves.js') : root.CURVES;
  const WORLD = isNode ? require('../game/world.js') : root.WORLD;
  const SPACE = isNode ? require('../view/space.js') : root.SPACE;
  const SOLVER = isNode ? require('./solver.js') : root.SOLVER;

  const DEFAULT_PROFILE = 'Chambre';
  const MAX_SHAPES = 60;
  const MODES = ['edit', 'demo', '3d', 'game', 'view'];
  // Les deux parties de l'application, choisies sur l'accueil.
  const APPS = ['home', 'game', 'view'];
  // Scène de la vue 3D → mode de l'écran du projecteur (les anciens modes Démo et 3D sont des scènes).
  const sceneMode = (scene) => (scene === 'lights' ? 'demo' : scene === 'furniture' ? '3d' : 'view');
  const VIEW_MODES = ['view', 'demo', '3d'];

  // ---------- petits outils ----------

  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const clamp01 = (v) => clamp(v, 0, 1);
  const tplOf = (type) =>
    typeof type === 'string' && Object.prototype.hasOwnProperty.call(TEMPLATES, type) ? TEMPLATES[type] : null;
  // Nombre de points accepté pour une forme : fixe, ou entre minPoints et maxPoints.
  const validCount = (tpl, n) =>
    tpl.maxPoints ? n >= tpl.minPoints && n <= tpl.maxPoints : n === tpl.points.length;
  const cleanName = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 30) : '');
  // Un nom de profil devient un nom de fichier : lettres, chiffres, espace, tiret, souligné uniquement.
  const PROFILE_RE = /^[\p{L}\p{N} _-]{1,40}$/u;
  const profileName = (v) => {
    const n = typeof v === 'string' ? v.trim() : '';
    return PROFILE_RE.test(n) ? n : null;
  };

  // Mesures réelles d'une forme, en centimètres. Boîte : trois arêtes L, H, P. Surface : largeur L
  // et hauteur H du rectangle. Face de jeu : pareil, facultatif. Coin : distance d du projecteur au
  // sommet (facultative). Renvoie null si une valeur manque ou est absurde.
  const DIM_KEYS = { boite: ['l', 'h', 'p'], surface: ['l', 'h'], face: ['l', 'h'], coin: ['d'] };
  const MEASURABLE = new Set(Object.keys(DIM_KEYS));
  const cleanDims = (type, d) => {
    const keys = DIM_KEYS[type];
    if (!keys || !d) return null;
    const out = {};
    for (const k of keys) {
      const v = Number(d[k]);
      if (!Number.isFinite(v) || v < 1 || v > 3000) return null;
      out[k] = v;
    }
    return out;
  };

  // storage : list() → noms, read(nom) → données ou null, write(nom, données), readLast(), writeLast(nom).
  function create(opts) {
    const storage = opts.storage;
    const log = opts.log || function () {};
    let appVersion = opts.version || '';

    let nextId = 0;
    let profilesCache = [];
    const clients = new Set();

    // ---------- profils ----------

    function refreshProfiles() {
      try {
        profilesCache = storage
          .list()
          .map(profileName)
          .filter(Boolean)
          .sort((a, b) => a.localeCompare(b, 'fr'));
      } catch (e) {
        profilesCache = [];
      }
    }

    function sanitizeShapes(list) {
      const out = [];
      if (!Array.isArray(list)) return out;
      for (const s of list.slice(0, MAX_SHAPES)) {
        const tpl = tplOf(s && s.type);
        if (!tpl || !Array.isArray(s.points) || !validCount(tpl, s.points.length)) continue;
        out.push({
          id: 's' + ++nextId,
          type: s.type,
          name: cleanName(s.name) || tpl.label,
          points: s.points.map((p) => [clamp01(num(p && p[0])), clamp01(num(p && p[1]))]),
          locked: !!s.locked,
          dims: MEASURABLE.has(s.type) ? cleanDims(s.type, s.dims) : undefined,
          game: WORLD.cleanShapeGame(s.type, s.game)
        });
      }
      return out;
    }

    // Un profil : les formes d'un emplacement du projecteur et les réglages du jeu et de la vue 3D.
    function loadProfile(name) {
      let data = null;
      try {
        data = storage.read(name);
      } catch (e) {
        data = null;
      }
      if (!data) return { shapes: [], game: WORLD.cleanSettings(null), view: SPACE.cleanView(null) };
      const view = SPACE.cleanView(data.view);
      view.tune = false;
      return { shapes: sanitizeShapes(data.shapes), game: WORLD.cleanSettings(data.game), view };
    }

    let saveTimer = null;

    function saveNow() {
      clearTimeout(saveTimer);
      saveTimer = null;
      try {
        const shapes = state.shapes.map((s) => ({ type: s.type, name: s.name, points: s.points, locked: s.locked, dims: s.dims, game: s.game }));
        const view = Object.assign({}, state.view);
        delete view.tune;
        storage.write(state.profile, { version: 1, shapes, game: state.game, view });
        storage.writeLast(state.profile);
        if (!profilesCache.includes(state.profile)) refreshProfiles();
      } catch (e) {
        log('Sauvegarde impossible : ' + e.message);
      }
    }

    function scheduleSave() {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(saveNow, 400);
    }

    // ---------- état ----------

    function readLastProfile() {
      try {
        return profileName(storage.readLast()) || DEFAULT_PROFILE;
      } catch (e) {
        return DEFAULT_PROFILE;
      }
    }

    const state = {
      profile: readLastProfile(),
      shapes: [],
      sel: { shape: null, point: 0 },
      app: 'home', // partie choisie sur l'accueil : 'home', 'game' (jeu) ou 'view' (vue 3D immersive)
      mode: 'edit', // 'edit' = calage, 'game' = jeu ; vue 3D : 'view' (cube…), 'demo' (lumières 2D), '3d' (meuble 3D)
      grid: false,
      calib: { ok: false, reason: 'no-object' }, // résultat du calcul 3D, refait à chaque changement
      game: WORLD.cleanSettings(null), // réglages du jeu : taille du héros, sol de secours, oiseaux, sons
      view: SPACE.cleanView(null) // vue 3D : scène, place de l'œil du spectateur, angle du coin
    };
    {
      const p = loadProfile(state.profile);
      state.shapes = p.shapes;
      state.game = p.game;
      state.view = p.view;
    }
    if (state.shapes.length) state.sel.shape = state.shapes[0].id;
    refreshProfiles();

    // Taille de l'image du projecteur en pixels, annoncée par l'écran du projecteur.
    let proj = { w: 1280, h: 720 };

    // Recalcule l'objectif du projecteur et la pose 3D des formes.
    // Les boîtes, surfaces et faces de jeu mesurées servent à calculer l'objectif ; les coins s'y calent
    // ensuite. Sans objet mesuré, les coins se calent sur un objectif supposé, de façon approchée.
    function recalibrate() {
      const toPixels = (s) => s.points.map((p) => [p[0] * proj.w, p[1] * proj.h]);
      const measured = state.shapes
        .filter((s) => (s.type === 'boite' || s.type === 'surface' || s.type === 'face') && s.dims)
        .map((s) => ({ id: s.id, type: s.type === 'face' ? 'surface' : s.type, dims: s.dims, pts: toPixels(s) }));
      const corners = state.shapes.filter((s) => s.type === 'coin');
      try {
        let calib = measured.length ? SOLVER.calibrate(measured, proj.w, proj.h) : { ok: false, reason: 'no-object' };
        if (!calib.ok && corners.length) calib = SOLVER.defaultLens(proj.w, proj.h);
        if (calib.ok) {
          for (const s of corners) {
            const pose = SOLVER.solveCorner(toPixels(s), calib, s.dims ? s.dims.d : undefined);
            if (pose) calib.poses[s.id] = pose;
          }
        }
        state.calib = calib;
      } catch (e) {
        log('Calcul 3D impossible : ' + e.message);
        state.calib = { ok: false, reason: 'error' };
      }
    }
    recalibrate();

    const selShape = () => state.shapes.find((s) => s.id === state.sel.shape) || null;

    // Un nouveau cadre de jeu part du bord de l'image (le premier), ou de la place libre à droite
    // des cadres déjà posés : il ne reste qu'à glisser ses coins sur le mur.
    function framePoints() {
      const M = 0.03;
      const box = (x0, x1) => [[x0, M], [x1, M], [x1, 1 - M], [x0, 1 - M]];
      const frames = state.shapes.filter((s) => s.type === 'face');
      if (!frames.length) return box(M, 1 - M);
      const right = Math.max.apply(null, frames.map((s) => Math.max.apply(null, s.points.map((p) => p[0]))));
      if (1 - M - right >= 0.2) return box(right, 1 - M);
      return box(0.5, 1 - M);
    }

    function addShape(type) {
      const tpl = tplOf(type);
      if (!tpl || state.shapes.length >= MAX_SHAPES) return false;
      const count = state.shapes.filter((s) => s.type === type).length;
      const shift = (state.shapes.length % 5) * 0.02;
      const points = type === 'face' ? framePoints() : tpl.points.map((p) => [clamp01(0.5 + p[0] + shift), clamp01(0.5 + p[1] + shift)]);
      const shape = {
        id: 's' + ++nextId,
        type,
        name: tpl.label + ' ' + (count + 1),
        points,
        locked: false,
        dims: MEASURABLE.has(type) ? null : undefined,
        game: WORLD.defaultShapeGame(type)
      };
      state.shapes.push(shape);
      state.sel = { shape: shape.id, point: 0 };
      state.mode = 'edit';
      return true;
    }

    function moveSelection(dx, dy, whole) {
      const s = selShape();
      if (!s || s.locked || state.mode !== 'edit') return false;
      dx = clamp(num(dx), -1, 1);
      dy = clamp(num(dy), -1, 1);
      if (!dx && !dy) return false;
      if (whole) {
        // On borne le déplacement pour que la forme entière reste dans l'image sans se déformer.
        const xs = s.points.map((p) => p[0]);
        const ys = s.points.map((p) => p[1]);
        dx = clamp(dx, -Math.min.apply(null, xs), 1 - Math.max.apply(null, xs));
        dy = clamp(dy, -Math.min.apply(null, ys), 1 - Math.max.apply(null, ys));
        for (const p of s.points) {
          p[0] += dx;
          p[1] += dy;
        }
      } else {
        const p = s.points[state.sel.point];
        if (!p) return false;
        p[0] = clamp01(p[0] + dx);
        p[1] = clamp01(p[1] + dy);
      }
      return true;
    }

    function switchProfile(name) {
      if (name === state.profile) return;
      saveNow();
      state.profile = name;
      const p = loadProfile(name);
      state.shapes = p.shapes;
      state.game = p.game;
      state.view = p.view;
      state.sel = { shape: state.shapes.length ? state.shapes[0].id : null, point: 0 };
      state.mode = 'edit';
      saveNow();
      refreshProfiles();
      recalibrate();
    }

    // ---------- messages ----------

    let lastHud = null; // score de l'équipe et liste des joueurs, envoyés par le projecteur
    let srcCount = 0;

    function sendTo(role, msg) {
      const data = JSON.stringify(msg);
      for (const c of clients) if (c.role === role && c.readyState === 1) c.send(data);
    }

    // Chaque manette a son identifiant (src) : le projecteur donne un héros à chacune, jusqu'à 4.
    function forwardInput(c, gone) {
      if (!c.src) return;
      const msg = { t: 'input', src: c.src, k: gone ? 0 : c.keys || 0 };
      if (gone) msg.gone = true;
      sendTo('projector', msg);
    }

    // Ce que voit une manette : le score de l'équipe, et ses vies à elle avec son numéro de joueur.
    function padHud(c) {
      const players = lastHud.players;
      const me = players.find((p) => p.src && p.src === c.src);
      return {
        coins: lastHud.coins, score: lastHud.score, level: lastHud.level, status: lastHud.status,
        player: me ? me.n : 0, lives: me ? me.lives : 0, out: me ? me.out : false,
        count: players.length, full: players.length >= 4 && !me
      };
    }

    function sendHud(events) {
      for (const c of clients) {
        if (c.role !== 'pad' || c.readyState !== 1) continue;
        // « hurt@pad3 » ne fait vibrer que le téléphone pad3 ; un évènement sans @ va à tous.
        const mine = events
          .filter((e) => e.indexOf('@') < 0 || e.slice(e.indexOf('@') + 1) === c.src)
          .map((e) => e.split('@')[0]);
        c.send(JSON.stringify({ t: 'hud', hud: padHud(c), events: mine }));
      }
    }

    // Applique un message reçu. Renvoie 'save' si les formes ont changé, 'store' si un autre réglage du
    // profil a changé (sans refaire le calcul 3D), 'show' si seul l'affichage change.
    function handle(ws, m) {
      if (!m || typeof m.t !== 'string') return null;
      const s = selShape();
      switch (m.t) {
        case 'version':
          // Version du code de la page, annoncée par l'écran du projecteur une fois chargé.
          ws.version = typeof m.v === 'string' ? m.v.slice(0, 40) : '';
          return 'show';
        case 'hello':
          ws.role = m.role === 'projector' || m.role === 'pad' ? m.role : 'remote';
          ws.since = Date.now();
          if (ws.role !== 'projector' && !ws.src) ws.src = (ws.role === 'pad' ? 'pad' : 'tel') + ++srcCount;
        // fallthrough : un écran de projecteur annonce aussi sa taille
        case 'size':
          if (ws.role === 'projector' && num(m.w) >= 100 && num(m.h) >= 100) {
            const next = { w: Math.round(clamp(m.w, 100, 10000)), h: Math.round(clamp(m.h, 100, 10000)) };
            if (next.w !== proj.w || next.h !== proj.h) {
              proj = next;
              recalibrate(); // les proportions de l'image ont changé
            }
          }
          return 'show';
        case 'add':
          return addShape(m.type) ? 'save' : null;
        case 'select': {
          const target = state.shapes.find((x) => x.id === m.shape);
          if (!target) return null;
          const i = Math.floor(num(m.point));
          state.sel = { shape: target.id, point: i >= 0 && i < target.points.length ? i : 0 };
          return 'show';
        }
        case 'next': {
          if (!s) return null;
          const n = s.points.length;
          state.sel.point = (state.sel.point + (m.dir < 0 ? n - 1 : 1)) % n;
          return 'show';
        }
        case 'move':
          return moveSelection(m.dx, m.dy, !!m.whole) ? 'save' : null;
        case 'lock':
          if (!s) return null;
          s.locked = !!m.locked;
          return 'save';
        case 'rename': {
          const name = cleanName(m.name);
          if (!s || !name) return null;
          s.name = name;
          return 'save';
        }
        case 'dims': {
          if (!s || !MEASURABLE.has(s.type)) return null;
          if (m.clear) {
            s.dims = null;
            return 'save';
          }
          const dims = cleanDims(s.type, m);
          if (!dims) return null;
          s.dims = dims;
          return 'save';
        }
        case 'addPoint': {
          // Courbe et Forme libre : nouveau point sur la courbe, juste après le point choisi.
          const tpl = s && tplOf(s.type);
          if (!tpl || !tpl.maxPoints || s.locked || state.mode !== 'edit' || s.points.length >= tpl.maxPoints) return null;
          const i = state.sel.point;
          const p = CURVES.insertAfter(tpl, s.points, i);
          s.points.splice(i + 1, 0, [clamp01(p[0]), clamp01(p[1])]);
          state.sel.point = i + 1;
          return 'save';
        }
        case 'removePoint': {
          const tpl = s && tplOf(s.type);
          if (!tpl || !tpl.minPoints || s.locked || state.mode !== 'edit' || s.points.length <= tpl.minPoints) return null;
          s.points.splice(state.sel.point, 1);
          state.sel.point = Math.max(0, state.sel.point - 1);
          return 'save';
        }
        case 'delete': {
          if (!s) return null;
          const i = state.shapes.indexOf(s);
          state.shapes.splice(i, 1);
          const neighbour = state.shapes[Math.max(0, i - 1)];
          state.sel = { shape: neighbour ? neighbour.id : null, point: 0 };
          return 'save';
        }
        case 'mode':
          state.mode = MODES.includes(m.mode) ? m.mode : 'edit';
          // Chaque mode appartient à une partie : le jeu, ou la vue 3D. Le calage sert aux deux.
          if (state.mode === 'game') state.app = 'game';
          else if (VIEW_MODES.includes(state.mode)) {
            state.app = 'view';
            // La scène suit le mode : lumières, meuble, ou une scène 3D (cube par défaut).
            let scene = state.mode === 'demo' ? 'lights' : 'furniture';
            if (state.mode === 'view') scene = sceneMode(state.view.scene) === 'view' ? state.view.scene : 'cube';
            state.view = SPACE.cleanView(Object.assign({}, state.view, { scene }));
          }
          return 'show';
        case 'app': {
          // Accueil : on choisit le jeu ou la vue 3D. Sans terrain, le jeu commence par le calage.
          state.app = APPS.includes(m.app) ? m.app : 'home';
          if (state.app === 'game') {
            const terrain = state.shapes.some((x) => x.type !== 'face');
            state.mode = m.mode === 'game' || terrain ? 'game' : 'edit';
          } else if (state.app === 'view') {
            state.mode = m.mode === 'edit' ? 'edit' : sceneMode(state.view.scene);
          }
          return 'show';
        }
        case 'view': {
          // Vue 3D : scène, place de l'œil (absolue ou par petits pas), angle du coin, réglage du point de vue.
          const v = SPACE.cleanView(state.view);
          if (typeof m.scene === 'string' && SPACE.SCENES.includes(m.scene)) {
            v.scene = m.scene;
            state.app = 'view';
            state.mode = sceneMode(m.scene);
          }
          // Rejouer l'animation d'entrée de la scène (le coin qui s'ouvre). Pas enregistré dans le profil.
          if (m.replay === true) state.replay = (state.replay || 0) + 1;
          if (m.eye && typeof m.eye === 'object') {
            for (const k of ['side', 'up', 'dist']) if (typeof m.eye[k] === 'number' && Number.isFinite(m.eye[k])) v.eye[k] = m.eye[k];
          }
          if (m.move && typeof m.move === 'object') {
            for (const k of ['side', 'up', 'dist']) v.eye[k] += clamp(num(m.move[k]), -2, 2);
          }
          if (typeof m.angle === 'number') v.angle = m.angle;
          if (typeof m.turn === 'number') v.angle += clamp(m.turn, -30, 30);
          if (typeof m.tune === 'boolean') v.tune = m.tune;
          if (m.reset === true) {
            v.eye = Object.assign({}, SPACE.DEFAULT_EYE);
            v.angle = SPACE.DEFAULT_ANGLE;
          }
          state.view = SPACE.cleanView(v);
          return 'store';
        }
        case 'world': {
          // Matière et décor d'une forme pour le jeu (la forme indiquée, sinon la forme choisie).
          const target = (typeof m.shape === 'string' && state.shapes.find((x) => x.id === m.shape)) || s;
          if (!target) return null;
          const next = { mat: target.game.mat, deco: Object.assign({}, target.game.deco) };
          if (typeof m.mat === 'string') next.mat = m.mat;
          if (m.deco && typeof m.deco === 'object') {
            for (const k of WORLD.DECOS) if (typeof m.deco[k] === 'boolean') next.deco[k] = m.deco[k];
          }
          target.game = WORLD.cleanShapeGame(target.type, next);
          return 'save';
        }
        case 'gameSet': {
          const next = Object.assign({}, state.game);
          if (typeof m.size === 'string') next.size = m.size;
          if (typeof m.time === 'string') next.time = m.time;
          for (const k of ['floor', 'birds', 'music', 'sfx']) if (typeof m[k] === 'boolean') next[k] = m[k];
          state.game = WORLD.cleanSettings(next);
          return 'save';
        }
        case 'input':
          // Boutons de la manette : relayés tout de suite au projecteur, sans renvoyer l'état.
          if (ws.role === 'projector') return null;
          ws.keys = Math.floor(num(m.k)) & 15;
          forwardInput(ws, false);
          return null;
        case 'gameCmd':
          if (m.cmd === 'restart' || m.cmd === 'pause') sendTo('projector', { t: 'gameCmd', cmd: m.cmd });
          return null;
        case 'hud':
          // Score et vies, envoyés par le projecteur aux manettes.
          if (ws.role !== 'projector' || !m.hud || typeof m.hud !== 'object') return null;
          lastHud = {
            coins: num(m.hud.coins), score: num(m.hud.score), level: num(m.hud.level),
            status: typeof m.hud.status === 'string' ? m.hud.status.slice(0, 12) : '',
            players: (Array.isArray(m.hud.players) ? m.hud.players : []).slice(0, 4).filter((p) => p && typeof p === 'object').map((p) => ({
              n: Math.round(clamp(num(p.n), 1, 4)), src: typeof p.src === 'string' ? p.src.slice(0, 24) : '',
              lives: Math.round(clamp(num(p.lives), 0, 9)), out: !!p.out
            }))
          };
          sendHud(Array.isArray(m.events) ? m.events.filter((e) => typeof e === 'string').map((e) => e.slice(0, 40)).slice(0, 12) : []);
          return null;
        case 'grid':
          state.grid = !!m.on;
          return 'show';
        case 'profile': {
          const name = profileName(m.name);
          if (!name) return null;
          switchProfile(name);
          return 'show';
        }
        default:
          return null;
      }
    }

    // ---------- diffusion ----------

    // Écrans de projecteur connectés, et ceux qui affichent une ancienne version de la page
    // (ouverte avant une mise à jour, sans rechargement automatique) : la télécommande prévient.
    function screensInfo() {
      let count = 0;
      let outdated = 0;
      for (const c of clients) {
        if (c.readyState !== 1 || c.role !== 'projector') continue;
        count++;
        if (c.version !== appVersion && Date.now() - (c.since || 0) > 4000) outdated++;
      }
      return { count, outdated };
    }
    let lastScreens = '';

    function broadcast() {
      let remotes = 0;
      let pads = 0;
      for (const c of clients) {
        if (c.readyState !== 1) continue;
        if (c.role === 'remote') remotes++;
        else if (c.role === 'pad') pads++;
      }
      const screens = screensInfo();
      lastScreens = JSON.stringify(screens);
      // Le profil en cours figure toujours dans la liste, même avant sa première sauvegarde.
      const profiles = profilesCache.includes(state.profile) ? profilesCache : profilesCache.concat([state.profile]);
      const msg = JSON.stringify({
        t: 'state',
        state: Object.assign({}, state, { proj, remotes, pads, profiles, version: appVersion, screens })
      });
      for (const c of clients) if (c.readyState === 1) c.send(msg);
    }

    return {
      state,
      connect(client) {
        client.role = null;
        clients.add(client);
      },
      // Un message d'un client, en texte JSON (ou déjà décodé).
      message(client, raw) {
        let m = raw;
        if (typeof raw === 'string') {
          try {
            m = JSON.parse(raw);
          } catch (e) {
            return;
          }
        }
        if (!m || typeof m !== 'object') return;
        const result = handle(client, m);
        // Une manette qui arrive reçoit tout de suite le score en cours.
        if (m.t === 'hello' && client.role === 'pad' && lastHud && client.readyState === 1) {
          client.send(JSON.stringify({ t: 'hud', hud: padHud(client), events: [] }));
        }
        if (!result) return;
        if (result === 'save') {
          scheduleSave();
          recalibrate();
        } else if (result === 'store') {
          scheduleSave(); // réglage du profil qui ne change pas les formes : pas de nouveau calcul 3D
        }
        broadcast();
      },
      disconnect(client) {
        if (!clients.delete(client)) return;
        // Manette partie : ses boutons ne restent pas appuyés, et son joueur quitte la partie.
        if (client.role === 'pad') forwardInput(client, true);
        broadcast();
      },
      broadcast,
      // Nouvelle version du code des pages : les pages ouvertes se rechargent.
      setVersion(v) {
        appVersion = v;
        broadcast();
      },
      // À appeler de temps en temps : prévient la télécommande quand un écran reste en retard.
      tick() {
        if (JSON.stringify(screensInfo()) !== lastScreens) broadcast();
      },
      flush() {
        if (saveTimer) saveNow();
      },
      clients
    };
  }

  const HOSTCORE = { create, profileName, sceneMode, DEFAULT_PROFILE };
  if (isNode) module.exports = HOSTCORE;
  else root.HOSTCORE = HOSTCORE;
})(this);
