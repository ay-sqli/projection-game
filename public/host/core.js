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
  const MODESLIST = isNode ? require('../modes.js') : root.MODES;
  const REGLAGES = isNode ? require('../reglages.js') : root.REGLAGES;
  const PLANS = isNode ? require('../plans.js') : root.PLANS;

  const DEFAULT_PROFILE = 'Chambre';
  const MAX_SHAPES = 60;
  const MODES = ['edit', 'demo', '3d', 'game', 'view', 'arcade', 'ambiance'];
  // Les parties de l'application, choisies sur l'accueil : le jeu de plateforme, les petits jeux,
  // la vue 3D immersive et les ambiances.
  const APPS = ['home', 'game', 'arcade', 'view', 'ambiance'];
  // Mode de l'écran des parties qui n'ont qu'un mode en dehors du calage.
  const APP_MODE = { game: 'game', arcade: 'arcade', ambiance: 'ambiance' };
  // Scène de la vue 3D → mode de l'écran du projecteur (les anciens modes Démo et 3D sont des scènes).
  const sceneMode = (scene) => (scene === 'lights' ? 'demo' : scene === 'furniture' ? '3d' : 'view');
  const VIEW_MODES = ['view', 'demo', '3d'];
  // Messages qui changent les formes d'un plan tout prêt : le profil n'est plus ce plan tel quel.
  const PLAN_EDITS = new Set(['add', 'move', 'addPoint', 'removePoint', 'delete', 'rename', 'dims', 'world']);
  // Une manette donne signe de vie toutes les 2 s. Sans nouvelles depuis plus longtemps que ça
  // (téléphone en veille, page rechargée ou fermée sans que la connexion le dise), elle ne compte
  // plus : son joueur quitte la partie, et revient dès que la manette reparle.
  const PAD_TIMEOUT = 7000;
  // Identifiant qu'une manette se donne pour la durée de son onglet : des chiffres seulement, pour que
  // son nom de joueur reste « pad » suivi de chiffres.
  const PAD_ID_RE = /^\d{6,12}$/;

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

  // storage : list() → noms, read(nom) → données ou null, write(nom, données), readLast(), writeLast(nom),
  // et, s'ils existent, readSettings() / writeSettings(données) pour les réglages généraux.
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

    // Les identifiants des formes changent à chaque chargement : dans le fichier, un passage vers une
    // autre forme est gardé par le rang de cette forme dans la liste (linkIndex), retrouvé ici.
    function sanitizeShapes(list) {
      const out = [];
      if (!Array.isArray(list)) return out;
      const src = list.slice(0, MAX_SHAPES);
      const kept = []; // rang dans le fichier → rang dans la liste gardée, ou -1
      for (const s of src) {
        const tpl = tplOf(s && s.type);
        if (!tpl || !Array.isArray(s.points) || !validCount(tpl, s.points.length)) {
          kept.push(-1);
          continue;
        }
        kept.push(out.length);
        out.push({
          id: 's' + ++nextId,
          type: s.type,
          name: cleanName(s.name) || tpl.label,
          points: s.points.map((p) => [clamp01(num(p && p[0])), clamp01(num(p && p[1]))]),
          locked: !!s.locked,
          dims: MEASURABLE.has(s.type) ? cleanDims(s.type, s.dims) : undefined,
          game: WORLD.cleanShapeGame(s.type, s.game && typeof s.game === 'object' ? Object.assign({}, s.game, { link: null }) : s.game)
        });
      }
      src.forEach((s, i) => {
        const to = s && s.game && Number.isInteger(s.game.linkIndex) ? kept[s.game.linkIndex] : -1;
        if (kept[i] < 0 || to === undefined || to < 0 || to === kept[i]) return;
        out[kept[i]].game.link = out[to].id;
      });
      return out;
    }

    // Un profil : les formes d'un emplacement du projecteur et les réglages du jeu, des petits jeux,
    // de la vue 3D et des ambiances.
    function loadProfile(name) {
      let data = null;
      try {
        data = storage.read(name);
      } catch (e) {
        data = null;
      }
      if (!data) {
        return {
          shapes: [], game: WORLD.cleanSettings(null), view: SPACE.cleanView(null),
          arcade: MODESLIST.cleanArcade(null), ambiance: MODESLIST.cleanAmbiance(null), plan: ''
        };
      }
      const view = SPACE.cleanView(data.view);
      view.tune = false;
      return {
        shapes: sanitizeShapes(data.shapes), game: WORLD.cleanSettings(data.game), view,
        arcade: MODESLIST.cleanArcade(data.arcade), ambiance: MODESLIST.cleanAmbiance(data.ambiance),
        // Plan tout prêt dont viennent les formes, tant qu'on ne les a pas retouchées ('' sinon).
        plan: typeof data.plan === 'string' && PLANS.byId(data.plan) ? data.plan : ''
      };
    }

    // Profil où ouvrir un plan sans toucher au calage fait à la main : « Mur blanc », ou « Mur blanc 2 »…
    // si ce profil-là a lui aussi des formes posées à la main.
    function planProfile() {
      for (let n = 1; n < 100; n++) {
        const name = PLANS.PROFILE + (n > 1 ? ' ' + n : '');
        if (name === state.profile) return name;
        const p = loadProfile(name);
        if (!p.shapes.length || p.plan) return name;
      }
      return null;
    }

    // Une forme telle qu'on l'écrit dans le fichier : son passage vers une autre forme par son rang.
    function savedShape(s) {
      const game = Object.assign({}, s.game);
      delete game.link;
      const to = s.game && s.game.link ? state.shapes.findIndex((x) => x.id === s.game.link) : -1;
      if (to >= 0) game.linkIndex = to;
      return { type: s.type, name: s.name, points: s.points, locked: s.locked, dims: s.dims, game };
    }

    let saveTimer = null;

    function saveNow() {
      clearTimeout(saveTimer);
      saveTimer = null;
      try {
        const shapes = state.shapes.map(savedShape);
        const view = Object.assign({}, state.view);
        delete view.tune;
        const data = { version: 1, shapes, game: state.game, view, arcade: state.arcade, ambiance: state.ambiance };
        if (state.plan) data.plan = state.plan;
        storage.write(state.profile, data);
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
      view: SPACE.cleanView(null), // vue 3D : scène, place de l'œil du spectateur, angle du coin
      arcade: MODESLIST.cleanArcade(null), // petit jeu choisi
      ambiance: MODESLIST.cleanAmbiance(null), // ambiance choisie et ses couleurs
      plan: '', // plan tout prêt (mur blanc) dont viennent les formes, '' pour un calage fait à la main
      lockJoin: false, // nouvelles manettes bloquées (elles regardent sans jouer)
      party: null, // mode Soirée : { list, i, totals, done, scored }
      newRecord: null // dernier record battu : { game, n } (l'écran de fin le fête)
    };
    function applyProfile(p) {
      state.plan = p.plan;
      state.shapes = p.shapes;
      state.game = p.game;
      state.view = p.view;
      state.arcade = p.arcade;
      state.ambiance = p.ambiance;
    }
    applyProfile(loadProfile(state.profile));
    if (state.shapes.length) state.sel.shape = state.shapes[0].id;
    refreshProfiles();

    // Réglages généraux (son, sous-titres, flashs, tremblements) : les mêmes pour tous les profils.
    // La première fois, ils reprennent les interrupteurs « Musique » et « Sons » du profil ouvert.
    function loadSettings() {
      let data = null;
      try {
        data = storage.readSettings ? storage.readSettings() : null;
      } catch (e) {
        data = null;
      }
      return data ? REGLAGES.clean(data) : REGLAGES.fromGame(state.game);
    }
    let settingsTimer = null;
    function writeSettingsNow() {
      clearTimeout(settingsTimer);
      settingsTimer = null;
      try {
        if (storage.writeSettings) storage.writeSettings(state.settings);
      } catch (e) {
        log('Réglages non sauvegardés : ' + e.message);
      }
    }
    function saveSettings() {
      clearTimeout(settingsTimer);
      settingsTimer = setTimeout(writeSettingsNow, 400);
    }
    state.settings = loadSettings();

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
      applyProfile(loadProfile(name));
      state.sel = { shape: state.shapes.length ? state.shapes[0].id : null, point: 0 };
      state.mode = 'edit';
      saveNow();
      refreshProfiles();
      recalibrate();
    }

    // ---------- messages ----------

    let lastHud = null; // score de l'équipe et liste des joueurs, envoyés par le projecteur
    let srcCount = 0;
    // Rang d'arrivée de chaque manette, par identifiant : une manette qui revient garde son rang.
    let arrivals = 0;
    const padSince = new Map();
    // Pseudo et couleur choisis sur chaque manette, l'aide donnée par l'hôte, et les manettes mises sur
    // le banc (elles regardent sans jouer), par identifiant : une manette qui revient les retrouve.
    const padMeta = new Map();
    function meta(src) {
      if (!padMeta.has(src)) padMeta.set(src, { name: '', color: '', help: 0, bench: false });
      return padMeta.get(src);
    }
    function benched(c) {
      return !!(c && c.src && padMeta.has(c.src) && padMeta.get(c.src).bench);
    }
    const COLOR_SET = new Set(REGLAGES.PLAYER_COLORS.map((x) => x[0]));
    function padName(v) {
      return typeof v === 'string' ? v.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 12) : '';
    }
    function sendYou(c) {
      if (c && c.readyState === 1 && c.src) c.send(JSON.stringify({ t: 'you', src: c.src, bench: benched(c) }));
    }
    function padClients(src) {
      return [...clients].filter((c) => c.role === 'pad' && c.src === src && c.readyState === 1);
    }

    // Points de la Soirée selon la place : 3 au premier, 2 au deuxième, 1 au troisième.
    function partyScore(res) {
      const P = state.party;
      if (!P || P.done || res.game !== P.list[P.i] || P.scored.includes(P.i)) return;
      P.scored.push(P.i);
      const many = res.players.length > 1;
      for (const r of res.players) {
        let pts = 0;
        if (res.lost) pts = 0;
        else if (res.team) pts = r.won ? 3 : 0;
        else if (many) pts = Math.max(0, 4 - r.place);
        else pts = r.pts > 0 ? 3 : 0;
        let e = P.totals.find((x) => x.key === r.src);
        if (!e) {
          e = { key: r.src, name: r.name, color: r.color, pts: 0 };
          P.totals.push(e);
        }
        e.name = r.name;
        e.color = r.color;
        e.pts += pts;
      }
      P.totals.sort((a, b) => b.pts - a.pts);
      if (P.i >= P.list.length - 1) P.done = true;
    }

    function cleanResult(m) {
      const players = (Array.isArray(m.players) ? m.players : []).slice(0, 8).filter((x) => x && typeof x === 'object').map((x) => ({
        src: typeof x.src === 'string' ? x.src.slice(0, 24) : '',
        name: padName(x.name) || 'Joueur',
        color: typeof x.color === 'string' && /^#[0-9a-f]{6}$/i.test(x.color) ? x.color : '#ffffff',
        pts: Math.round(clamp(num(x.pts), -99999, 99999)),
        place: Math.round(clamp(num(x.place), 1, 8)),
        won: !!x.won
      }));
      const best = m.best && typeof m.best === 'object' ? { label: padName(m.best.label) || 'Joueur', pts: Math.round(clamp(num(m.best.pts), 0, 999999)) } : null;
      return { game: typeof m.game === 'string' ? m.game : '', players, best, lost: !!m.lost, team: !!m.team };
    }

    // Une manette se reconnecte (téléphone sorti de veille, Wi-Fi coupé, page rechargée) avec
    // l'identifiant qu'elle s'est donné : elle reprend sa place, donc son joueur. Une ancienne connexion
    // encore ouverte avec le même identifiant ne compte plus (elle ne joue plus et ne fait plus partir
    // le joueur en se fermant).
    function adoptPadId(ws, src) {
      for (const c of clients) {
        if (c === ws || c.src !== src) continue;
        if (c.gm || c.wasGm) ws.wasGm = true;
        c.src = null;
        c.gm = false;
        c.wasGm = false;
        c.role = 'replaced';
      }
      ws.src = src;
      const first = padSince.get(src);
      if (first) {
        ws.since = first.since;
        ws.order = first.order;
      } else {
        padSince.set(src, { since: ws.since, order: ws.order });
      }
      if (ws.wasGm) revive(ws);
    }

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

    // Manettes sans nouvelles depuis PAD_TIMEOUT : leur joueur quitte la partie comme si elles
    // étaient débranchées. Renvoie true si au moins une est partie.
    function dropSilentPads(now) {
      let dropped = false;
      for (const c of clients) {
        if (c.role !== 'pad' || c.readyState !== 1 || c.stale || !c.beats) continue;
        if (now - (c.seen || c.since || now) <= PAD_TIMEOUT) continue;
        c.stale = true;
        c.keys = 0;
        forwardInput(c, true);
        if (c.gm) {
          c.wasGm = true;
          c.gm = false;
          sendTo('projector', { t: 'gm', src: c.src, on: false });
        }
        dropped = true;
      }
      return dropped;
    }

    // Une manette muette qui reparle : elle redevient un joueur (ou le maître du jeu qu'elle était).
    function revive(c) {
      c.stale = false;
      if (c.wasGm) {
        c.wasGm = false;
        c.gm = true;
        sendTo('projector', { t: 'gm', src: c.src, on: true });
      }
    }

    // Ce que voit une manette : le score de l'équipe, et ses vies à elle avec son numéro de joueur.
    function padHud(c) {
      const players = lastHud.players;
      const me = players.find((p) => p.src && p.src === c.src);
      const gm = lastHud.gm;
      return {
        coins: lastHud.coins, score: lastHud.score, level: lastHud.level, status: lastHud.status,
        player: me ? me.n : 0, color: me ? me.color : '', lives: me ? me.lives : 0, out: me ? me.out : false,
        pts: me ? me.pts : 0, tag: me ? me.tag : false, won: me ? !!me.won : false,
        // Manette propre à ce joueur dans certains petits jeux (le piégeur vise, les autres courent).
        pad: me ? me.pad : '', a: me ? me.a : '', b: me ? me.b : '',
        hand: me ? me.hand : [], opts: me ? me.opts : [], sel: me ? me.sel : -1, say: me ? me.say : '',
        count: players.length, full: players.length >= 4 && !me,
        mode: lastHud.mode, msg: lastHud.msg,
        // Maître du jeu : seul son téléphone reçoit les positions des héros et son énergie.
        gm: gm && gm.src === c.src ? gm : null, gmTaken: !!gm && !!gm.src && gm.src !== c.src
      };
    }

    // Nettoyage des informations du maître du jeu envoyées par le projecteur.
    function cleanGm(g) {
      if (!g || typeof g !== 'object' || typeof g.src !== 'string') return null;
      const pts = (list, n) => (Array.isArray(list) ? list : []).slice(0, n).filter(Array.isArray)
        .map((p) => [clamp01(num(p[0])), clamp01(num(p[1])), Math.round(clamp(num(p[2]), 0, 9))]);
      const out = {
        src: g.src.slice(0, 24), energy: clamp(num(g.energy), 0, 99), max: clamp(num(g.max), 1, 99),
        score: Math.round(clamp(num(g.score), 0, 9999)), msg: typeof g.msg === 'string' ? g.msg.slice(0, 40) : '',
        aspect: clamp(num(g.aspect) || 1, 0.2, 10), heroes: pts(g.heroes, 4), foes: pts(g.foes, 40)
      };
      // Les formes du niveau, en petit : au plus 30 formes de 40 points.
      if (Array.isArray(g.terrain)) {
        out.terrain = g.terrain.slice(0, 30).filter((t) => t && Array.isArray(t.p)).map((t) => ({
          m: typeof t.m === 'string' ? t.m.slice(0, 10) : '',
          p: t.p.slice(0, 40).filter(Array.isArray).map((q) => [Math.round(clamp(num(q[0]), -0.5, 1.5) * 1000) / 1000, Math.round(clamp(num(q[1]), -0.5, 1.5) * 1000) / 1000])
        }));
      }
      return out;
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
          ws.order = ++arrivals;
          if (ws.role === 'pad' && typeof m.id === 'string' && PAD_ID_RE.test(m.id)) {
            // Une manette inconnue qui arrive alors que les arrivées sont bloquées : elle regarde.
            if (state.lockJoin && !padSince.has('pad' + m.id)) meta('pad' + m.id).bench = true;
            adoptPadId(ws, 'pad' + m.id);
          }
          if (ws.role !== 'projector' && !ws.src) {
            ws.src = (ws.role === 'pad' ? 'pad' : 'tel') + ++srcCount;
            if (ws.role === 'pad' && state.lockJoin) meta(ws.src).bench = true;
          }
          if (ws.role === 'pad') {
            const info = meta(ws.src);
            if (typeof m.name === 'string') info.name = padName(m.name);
            if (typeof m.color === 'string') info.color = COLOR_SET.has(m.color) ? m.color : '';
          }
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
          // Chaque mode appartient à une partie : le jeu, les petits jeux, la vue 3D ou les ambiances.
          // Le calage sert à toutes.
          if (APP_MODE[state.mode]) state.app = state.mode;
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
          } else if (state.app === 'arcade' || state.app === 'ambiance') {
            state.mode = m.mode === 'edit' ? 'edit' : APP_MODE[state.app];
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
          const next = { mat: target.game.mat, deco: Object.assign({}, target.game.deco), link: target.game.link };
          if (typeof m.mat === 'string') next.mat = m.mat;
          if (m.deco && typeof m.deco === 'object') {
            for (const k of WORLD.DECOS) if (typeof m.deco[k] === 'boolean') next.deco[k] = m.deco[k];
          }
          // Passage vers une autre forme du terrain ('' : plus de passage).
          if (typeof m.link === 'string') {
            const to = state.shapes.find((x) => x.id === m.link && x.id !== target.id && x.type !== 'face');
            next.link = to ? to.id : null;
          }
          target.game = WORLD.cleanShapeGame(target.type, next);
          return 'save';
        }
        case 'gameSet': {
          const next = Object.assign({}, state.game);
          for (const k of ['size', 'time', 'mode', 'weather']) if (typeof m[k] === 'string') next[k] = m[k];
          for (const k of ['floor', 'birds', 'music', 'sfx', 'travel']) if (typeof m[k] === 'boolean') next[k] = m[k];
          // Règles de la partie (difficulté, vies, fin après N niveaux…) : voir WORLD.PLAY_CHOICES.
          for (const ch of WORLD.PLAY_CHOICES || []) if (['number', 'string', 'boolean'].includes(typeof m[ch.k])) next[ch.k] = m[ch.k];
          state.game = WORLD.cleanSettings(next);
          return 'save';
        }
        case 'settingsSet': {
          // Réglages généraux : un volume ({ vol: { music: 6 } }), un interrupteur, un choix, les règles
          // d'un petit jeu, un favori, un jeu masqué, une question du quiz, ou tout remettre.
          const next = m.reset === true ? REGLAGES.reset(state.settings) : JSON.parse(JSON.stringify(state.settings));
          if (m.vol && typeof m.vol === 'object') {
            for (const k of REGLAGES.VOLUMES) if (typeof m.vol[k] === 'number') next.vol[k] = m.vol[k];
          }
          for (const k of REGLAGES.TOGGLES) if (typeof m[k] === 'boolean') next[k] = m[k];
          for (const ch of REGLAGES.CHOICES) if (['number', 'string'].includes(typeof m[ch.k])) next[ch.k] = m[ch.k];
          if (typeof m.track === 'string') next.track = m.track; // musique de fond choisie
          // Règles d'un petit jeu : { rules: { game, k, v } }, ou { rulesReset: game }.
          if (m.rules && typeof m.rules === 'object' && typeof m.rules.game === 'string' && MODESLIST.RULES[m.rules.game] && typeof m.rules.k === 'string') {
            const g = m.rules.game;
            next.rules[g] = Object.assign({}, next.rules[g], { [m.rules.k]: m.rules.v });
          }
          if (typeof m.rulesReset === 'string') delete next.rules[m.rulesReset];
          // Favori ou jeu masqué : { fav: 'quiz' } ou { hide: 'quiz' } ajoute ou retire.
          for (const [key, list] of [['fav', 'fav'], ['hide', 'hidden']]) {
            if (typeof m[key] !== 'string') continue;
            const i = next[list].indexOf(m[key]);
            if (i >= 0) next[list].splice(i, 1);
            else next[list].push(m[key]);
          }
          // Questions du quiz : { qAdd: { q, a: [bonne, autres…] } } ou { qDel: rang }.
          if (m.qAdd && typeof m.qAdd === 'object') next.questions.push(m.qAdd);
          if (typeof m.qDel === 'number') next.questions.splice(Math.round(m.qDel), 1);
          state.settings = REGLAGES.clean(next);
          saveSettings();
          return 'show';
        }
        case 'result': {
          // Fin d'un petit jeu (envoyée par le projecteur) : record, parties jouées, points de la Soirée.
          if (ws.role !== 'projector') return null;
          const res = cleanResult(m);
          if (!MODESLIST.ARCADE[res.game]) return null;
          const next = JSON.parse(JSON.stringify(state.settings));
          const rec = next.records[res.game] || { best: 0, by: '', at: 0, plays: 0 };
          rec.plays++;
          if (res.best && res.best.pts > rec.best) {
            rec.best = res.best.pts;
            rec.by = res.best.label;
            rec.at = Date.now();
            state.newRecord = { game: res.game, n: (state.newRecord ? state.newRecord.n : 0) + 1 };
          }
          next.records[res.game] = rec;
          state.settings = REGLAGES.clean(next);
          saveSettings();
          partyScore(res);
          return 'show';
        }
        case 'partyStart': {
          // Mode Soirée : plusieurs petits jeux à la suite, avec un classement qui s'additionne.
          const list = (Array.isArray(m.list) ? m.list : []).filter((id) => typeof id === 'string' && MODESLIST.ARCADE[id]).slice(0, 12);
          if (list.length < 2) return null;
          state.party = { list, i: 0, totals: [], done: false, scored: [] };
          state.arcade = MODESLIST.cleanArcade(Object.assign({}, state.arcade, { game: list[0] }));
          state.app = 'arcade';
          state.mode = 'arcade';
          return 'store';
        }
        case 'partyNext': {
          const P = state.party;
          if (!P) return null;
          if (P.done) {
            state.party = null;
            return 'show';
          }
          P.i = Math.min(P.i + 1, P.list.length - 1);
          state.arcade = MODESLIST.cleanArcade(Object.assign({}, state.arcade, { game: P.list[P.i] }));
          state.app = 'arcade';
          state.mode = 'arcade';
          return 'store';
        }
        case 'partyStop':
          state.party = null;
          return 'show';
        case 'padInfo': {
          // Pseudo et couleur choisis sur la manette.
          if (ws.role !== 'pad' || !ws.src) return null;
          const info = meta(ws.src);
          if (typeof m.name === 'string') info.name = padName(m.name);
          if (typeof m.color === 'string') info.color = COLOR_SET.has(m.color) ? m.color : '';
          return 'show';
        }
        case 'join':
          // Une manette qui regardait demande à jouer (refusé tant que les arrivées sont bloquées).
          if (ws.role !== 'pad' || !ws.src || state.lockJoin) return null;
          meta(ws.src).bench = false;
          padClients(ws.src).forEach(sendYou);
          return 'show';
        case 'padKick':
        case 'padBack':
        case 'padHelp':
        case 'padMove': {
          // Écran « Qui joue ? » de la télécommande : retirer ou remettre une manette, son aide, son rang.
          if (ws.role === 'pad' || ws.role === 'projector' || typeof m.src !== 'string') return null;
          const info = meta(m.src);
          if (m.t === 'padKick' || m.t === 'padBack') {
            info.bench = m.t === 'padKick';
            for (const c of padClients(m.src)) {
              c.keys = 0;
              forwardInput(c, false); // ses boutons ne restent pas appuyés
              sendYou(c);
            }
          } else if (m.t === 'padHelp') {
            info.help = Math.round(clamp(num(m.help), 0, 2));
          } else {
            // Échange de rang avec la manette d'à côté.
            const list = padOrderList();
            const i = list.indexOf(m.src);
            const j = i + (num(m.dir) < 0 ? -1 : 1);
            if (i < 0 || j < 0 || j >= list.length) return null;
            const a = padSince.get(list[i]);
            const b = padSince.get(list[j]);
            if (!a || !b) return null;
            const t = a.order;
            a.order = b.order;
            b.order = t;
            for (const c of clients) if (c.src && padSince.has(c.src)) c.order = padSince.get(c.src).order;
          }
          return 'show';
        }
        case 'lockJoin':
          if (ws.role === 'pad' || ws.role === 'projector') return null;
          state.lockJoin = !!m.on;
          return 'show';
        case 'arcadeSet':
          // Petit jeu choisi : on y va tout de suite.
          state.arcade = MODESLIST.cleanArcade(Object.assign({}, state.arcade, { game: m.game }));
          state.app = 'arcade';
          state.mode = 'arcade';
          return 'store';
        case 'ambianceSet': {
          const next = Object.assign({}, state.ambiance);
          if (typeof m.effect === 'string') next.effect = m.effect;
          if (typeof m.palette === 'string') next.palette = m.palette;
          state.ambiance = MODESLIST.cleanAmbiance(next);
          state.app = 'ambiance';
          state.mode = 'ambiance';
          return 'store';
        }
        case 'choice':
          // Jeux de table : la carte ou le bouton touché sur la manette (son numéro).
          if (ws.role === 'projector' || !ws.src || benched(ws)) return null;
          sendTo('projector', { t: 'choice', src: ws.src, i: Math.round(clamp(num(m.i), 0, 199)) });
          return null;
        case 'aim':
          // Pointeur d'un téléphone (lampe, viseur, raquette) : position de 0 à 1 dans le jeu.
          if (ws.role === 'projector' || !ws.src || benched(ws)) return null;
          sendTo('projector', { t: 'aim', src: ws.src, x: clamp01(num(m.x)), y: clamp01(num(m.y)) });
          return null;
        case 'gm': {
          // Maître du jeu : il ne joue pas, il pose des ennemis et des pièges pendant la partie.
          if (ws.role !== 'pad' || !ws.src) return null;
          const out = { t: 'gm', src: ws.src };
          if (typeof m.on === 'boolean') {
            ws.gm = m.on;
            out.on = m.on;
          }
          if (typeof m.place === 'string') {
            out.place = m.place.slice(0, 12);
            out.x = clamp01(num(m.x));
            out.y = clamp01(num(m.y));
          }
          sendTo('projector', out);
          return null;
        }
        case 'audio':
          // Niveaux du son capté par le micro d'un téléphone : graves, médiums, aigus, volume.
          if (ws.role === 'projector' || !Array.isArray(m.v)) return null;
          sendTo('projector', { t: 'audio', v: m.v.slice(0, 4).map((v) => clamp01(num(v))), beat: !!m.beat });
          return null;
        case 'input':
          // Boutons de la manette : relayés tout de suite au projecteur, sans renvoyer l'état.
          if (ws.role === 'projector') return null;
          if (benched(ws)) return null; // une manette sur le banc regarde sans jouer
          ws.keys = Math.floor(num(m.k)) & 63; // ◀ ▶ Saut Tir ▲ ▼
          forwardInput(ws, false);
          return null;
        case 'gameCmd':
          // Recommencer ou mettre en pause : le jeu ou le petit jeu en cours.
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
              color: typeof p.color === 'string' && /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : '',
              lives: Math.round(clamp(num(p.lives), 0, 9)), out: !!p.out,
              pts: Math.round(clamp(num(p.pts), -99999, 99999)), tag: !!p.tag, won: !!p.won,
              pad: p.pad === 'aim' || p.pad === 'move' || p.pad === 'cards' ? p.pad : '',
              a: typeof p.a === 'string' ? p.a.slice(0, 14) : '', b: typeof p.b === 'string' ? p.b.slice(0, 14) : '',
              // Jeux de table : la main du joueur (cartes, « * » si jouable), ses choix et une phrase pour lui.
              // Seule sa manette les reçoit.
              hand: (Array.isArray(p.hand) ? p.hand : []).slice(0, 60).filter((x) => typeof x === 'string' && /^[rygbw][0-9SRDJQ]\*?$/.test(x)),
              opts: (Array.isArray(p.opts) ? p.opts : []).slice(0, 8).filter((x) => typeof x === 'string').map((x) => x.slice(0, 24)),
              sel: Math.round(clamp(num(p.sel), -1, 199)),
              say: typeof p.say === 'string' ? p.say.slice(0, 80) : ''
            })),
            mode: typeof m.hud.mode === 'string' ? m.hud.mode.slice(0, 20) : '',
            msg: typeof m.hud.msg === 'string' ? m.hud.msg.slice(0, 240) : '',
            gm: cleanGm(m.hud.gm)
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
        case 'plan': {
          // Mur blanc : les formes d'un plan tout prêt remplacent celles du profil. Avec own: true (le
          // profil en cours garde un calage fait à la main), le plan s'ouvre dans le profil « Mur blanc ».
          const plan = PLANS.byId(m.id);
          if (!plan) return null;
          if (m.own === true && state.shapes.length && !state.plan) {
            const name = planProfile();
            if (!name) return null;
            switchProfile(name);
          }
          state.shapes = sanitizeShapes(plan.shapes);
          state.plan = plan.id;
          // Le moment de la journée et la météo qui vont avec le plan (la neige sur la banquise…).
          state.game = WORLD.cleanSettings(Object.assign({}, state.game, plan.game));
          state.sel = { shape: state.shapes.length ? state.shapes[0].id : null, point: 0 };
          // On voit tout de suite le plan dans la partie choisie (jeu, petits jeux, ambiance).
          if (APP_MODE[state.app]) state.mode = APP_MODE[state.app];
          return 'save';
        }
        default:
          return null;
      }
    }

    // Les manettes qui jouent, dans l'ordre choisi (arrivée, ou écran « Qui joue ? »).
    function padOrderList() {
      const list = [];
      for (const c of clients) {
        if (c.readyState !== 1 || c.role !== 'pad' || c.stale || !c.src || c.gm || benched(c)) continue;
        list.push({ src: c.src, order: c.order || 0 });
      }
      list.sort((a, b) => a.order - b.order);
      return list.map((p) => p.src);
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
      // Les manettes branchées, dans l'ordre d'arrivée : le projecteur en fait les joueurs 1, 2, 3, 4
      // sans attendre un appui (le maître du jeu n'est pas un joueur).
      const bench = [];
      for (const c of clients) {
        if (c.readyState !== 1) continue;
        if (c.role === 'remote') remotes++;
        else if (c.role === 'pad' && !c.stale) {
          if (benched(c)) {
            if (!bench.some((b) => b.src === c.src)) bench.push({ src: c.src, name: meta(c.src).name });
          } else pads++;
        }
      }
      const padList = padOrderList();
      // Pseudo, couleur et aide de chaque manette qui joue.
      const padInfo = {};
      for (const src of padList) {
        const info = meta(src);
        padInfo[src] = { name: info.name, color: info.color, help: info.help };
      }
      const screens = screensInfo();
      lastScreens = JSON.stringify(screens);
      // Le profil en cours figure toujours dans la liste, même avant sa première sauvegarde.
      const profiles = profilesCache.includes(state.profile) ? profilesCache : profilesCache.concat([state.profile]);
      const msg = JSON.stringify({
        t: 'state',
        state: Object.assign({}, state, { proj, remotes, pads, padList, padInfo, bench, profiles, version: appVersion, screens })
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
        // Tout message (même { t: 'ping' }, qui n'a rien d'autre à faire) prouve que la manette est là.
        client.seen = Date.now();
        if (m.t === 'ping') client.beats = true; // une ancienne page de manette n'en envoie pas : on ne la retire pas
        const back = !!client.stale;
        if (back) revive(client);
        const result = handle(client, m);
        // Une manette qui arrive reçoit tout de suite le score en cours.
        if (m.t === 'hello' && client.role === 'pad' && client.readyState === 1) {
          // La manette apprend qui elle est : elle trouve son numéro de joueur dans la liste des manettes.
          sendYou(client);
          if (lastHud) client.send(JSON.stringify({ t: 'hud', hud: padHud(client), events: [] }));
        }
        if (!result) {
          if (back) broadcast(); // la manette revenue retrouve sa place dans la liste
          return;
        }
        if (result === 'save') {
          if (PLAN_EDITS.has(m.t)) state.plan = '';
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
        if (client.gm) sendTo('projector', { t: 'gm', src: client.src, on: false });
        broadcast();
      },
      broadcast,
      // Nouvelle version du code des pages : les pages ouvertes se rechargent.
      setVersion(v) {
        appVersion = v;
        broadcast();
      },
      // À appeler de temps en temps : retire les manettes muettes, et prévient la télécommande quand
      // un écran reste en retard. now : l'heure (pour les tests).
      tick(now) {
        if (dropSilentPads(now || Date.now()) || JSON.stringify(screensInfo()) !== lastScreens) broadcast();
      },
      flush() {
        if (saveTimer) saveNow();
        if (settingsTimer) writeSettingsNow();
      },
      clients
    };
  }

  const HOSTCORE = { create, profileName, sceneMode, DEFAULT_PROFILE, APPS, MODES };
  if (isNode) module.exports = HOSTCORE;
  else root.HOSTCORE = HOSTCORE;
})(this);
