// Écran du projecteur : l'accueil (jeu ou vue 3D), les repères (mode calage), le jeu de plateforme
// (game/game.js), la vue 3D immersive (view/view.js), les lumières 2D et la scène du meuble 3D.
// Écrit sans syntaxe récente pour tourner aussi dans le navigateur d'un projecteur Android ancien.
(function () {
  'use strict';

  var canvas = document.getElementById('c');
  var ctx = canvas.getContext('2d');
  var qrBox = document.getElementById('qr');
  var qrImg = document.getElementById('qrImg');
  var qrUrl = document.getElementById('qrUrl');
  var statusEl = document.getElementById('status');
  var padQr = document.getElementById('padQr');
  var padQrImg = document.getElementById('padQrImg');

  // Mêmes couleurs que la mini-vue de la télécommande (remote.js) : vert acide = en cours, rose = validée.
  var COLORS = { selected: '#d8ef00', locked: '#fb73ff', idle: '#8f95c9' };
  // Charte « arcade moderne » (theme.css) : couleurs et polices des écrans dessinés ici.
  var RETRO = {
    ink: '#020203', white: '#ffffff', text: '#1b1240', dim: '#463d7a', screen: '#140f2e',
    mauve: '#d9c9ff', peri: '#b9c8ff', cyan: '#a8ecff',
    red: '#ff4a4a', orange: '#ff9124', yellow: '#ffd426', green: '#2fd16a', blue: '#3d8bff', blueLo: '#1450c0'
  };
  var DISPLAY = 'Unbounded, "Arial Black", Impact, sans-serif';
  var BODY = '"Space Grotesk", system-ui, sans-serif';
  // Le canevas ne charge pas seul les polices de theme.css : on les demande tout de suite.
  if (document.fonts && document.fonts.load) {
    try {
      document.fonts.load('900 40px Unbounded');
      document.fonts.load('700 20px "Space Grotesk"');
    } catch (e) { /* sans elles, les polices du système prennent le relais */ }
  }

  // Dans l'app Android du projecteur, la page est déjà en plein écran : c'est l'app qui s'en charge.
  var inApp = !!window.ReactNativeWebView;
  if (inApp) document.getElementById('qrHint').textContent = 'Le téléphone doit être sur le même Wi-Fi.';

  var state = null;
  var codeVersion = null; // version du code à l'ouverture de la page
  var versionSent = false;
  var ws = null;
  var connected = false;
  var W = 0;
  var H = 0;
  var dpr = 1; // pixels du canevas par pixel CSS (limité par la qualité graphique)
  var deviceDpr = 1; // pixels de l'écran par pixel CSS
  // Taille de l'image en pixels de l'écran, annoncée au serveur pour le calcul de la 3D. Elle ne dépend
  // pas de la qualité graphique : changer la qualité ne refait pas le calage.
  var devW = 0;
  var devH = 0;

  // ---------- connexion ----------

  function send(msg) {
    if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg));
  }

  function connect() {
    // Avec le PC : WebSocket vers son serveur. Sans PC : le serveur tourne dans cette page (net.js).
    ws = NET.socket('projector');
    ws.onopen = function () {
      connected = true;
      versionSent = false;
      send({ t: 'hello', role: 'projector', w: devW, h: devH });
      updateOverlay();
    };
    ws.onmessage = function (e) {
      var m;
      try { m = JSON.parse(e.data); } catch (err) { return; }
      if (m.t === 'state') {
        // Le code des pages a changé sur le PC : on recharge pour avoir la nouvelle version.
        if (!codeVersion) codeVersion = m.state.version;
        else if (m.state.version && m.state.version !== codeVersion) {
          location.reload();
          return;
        }
        if (!versionSent && codeVersion) {
          // Le serveur sait ainsi que cet écran est à jour (sinon la télécommande prévient).
          versionSent = true;
          send({ t: 'version', v: codeVersion });
        }
        var prevMode = effMode();
        var prevState = state;
        state = m.state;
        var mode = effMode();
        if (mode !== prevMode) {
          leaveMode(prevMode);
          enterMode(mode);
        }
        if (stateActivity(prevState, state)) wake();
        syncPads();
        updateOverlay();
      } else if (m.t === 'input') {
        // Chaque téléphone est une manette à part : il a son héros, jusqu'à 4 joueurs.
        if (m.gone) padGone(m.src || 'tel');
        else {
          if (m.k) wake();
          setInput(m.src || 'tel', m.k);
        }
      } else if (m.t === 'gameCmd') {
        wake();
        if (effMode() === 'arcade') ARCADE.command(m.cmd);
        else GAME.command(m.cmd);
      } else if (m.t === 'choice') {
        // Jeux de table : une carte ou un bouton touché sur une manette.
        wake();
        if (window.ARCADE && effMode() === 'arcade') ARCADE.choice(m.src || 'tel', m.i);
      } else if (m.t === 'aim') {
        // Pointeur d'un téléphone (lampe, viseur, raquette). Il ne rallume pas l'écran en veille : le
        // gyroscope d'un téléphone posé sur la table en envoie sans qu'on y touche.
        if (window.ARCADE) ARCADE.aim(m.src || 'tel', m.x, m.y);
      } else if (m.t === 'gm') {
        wake();
        GAME.gm(m.src || 'tel', m);
      } else if (m.t === 'audio') {
        if (window.AMBI) AMBI.audio(m.v, m.beat);
      }
    };
    ws.onclose = function () {
      connected = false;
      updateOverlay();
      setTimeout(connect, 1000);
    };
  }

  // Chaque partie démarre et s'arrête avec son mode : le jeu, les petits jeux, les ambiances.
  var welcomedAt = 0;

  function enterMode(mode) {
    if (mode === 'game') GAME.enter();
    else if (mode === 'arcade' && window.ARCADE) ARCADE.enter();
    else if (mode === 'ambiance' && window.AMBI) AMBI.enter();
    // De retour à l'accueil : la voix souhaite la bienvenue (pas plus d'une fois toutes les 5 minutes).
    var Sound = GAME.kit && GAME.kit.Sound;
    if (mode === 'home' && Sound && Sound.voice && Date.now() - welcomedAt > 300000 && Sound.voice('bienvenue')) welcomedAt = Date.now();
  }

  function leaveMode(mode) {
    if (mode === 'game') GAME.leave();
    else if (mode === 'arcade' && window.ARCADE) ARCADE.leave();
    else if (mode === 'ambiance' && window.AMBI) AMBI.leave();
  }

  // Les boutons d'une manette vont au jeu et aux petits jeux (chacun garde ses joueurs).
  // À l'accueil, les manettes choisissent la carte : ◀ ▶ pour passer, Tir ou Saut pour lancer.
  var homePrev = {};
  function homeInput(src, mask) {
    var was = homePrev[src] || 0;
    homePrev[src] = mask;
    var hit = mask & ~was;
    var n = HOME_APPS.length;
    // ▲ ▼ changent de rangée quand les cartes sont sur deux rangées (écran étroit).
    var cols = W / H > 1.2 ? n : 2;
    if (hit & GAME.KEY.LEFT) homeSel = (homeSel + n - 1) % n;
    if (hit & GAME.KEY.RIGHT) homeSel = (homeSel + 1) % n;
    if (cols < n && (hit & (GAME.KEY.UP | GAME.KEY.DOWN))) homeSel = (homeSel + cols) % n;
    if (hit & (GAME.KEY.FIRE | GAME.KEY.JUMP)) chooseApp(homeSel);
  }

  function setInput(src, mask) {
    if (effMode() === 'home') {
      homeInput(src, mask);
      return;
    }
    GAME.setInput(src, mask);
    if (window.ARCADE && effMode() === 'arcade') ARCADE.setInput(src, mask);
  }

  // Chaque manette branchée est un joueur, dans l'ordre d'arrivée : J1, J2, J3, J4.
  function syncPads() {
    var list = state && Array.isArray(state.padList) ? state.padList : [];
    var mode = effMode();
    // Une manette revenue à temps reprend son joueur.
    list.forEach(function (src) { delete away[src]; });
    // Seules les manettes vraiment ouvertes sont des joueurs : un joueur de téléphone absent de la
    // liste (son départ s'est perdu en route) quitte la partie, sauf s'il a encore le temps de revenir.
    var keep = list.concat(Object.keys(away));
    GAME.prune(keep);
    if (window.ARCADE) ARCADE.prune(keep);
    list.forEach(function (src) {
      if (mode === 'game') GAME.connect(src);
      else if (mode === 'arcade' && window.ARCADE) ARCADE.connect(src);
    });
  }

  function releaseInput(src) {
    GAME.release(src);
    if (window.ARCADE) ARCADE.release(src);
  }

  // Un téléphone qui se coupe (écran en veille, Wi-Fi, page rechargée) garde son joueur un moment :
  // il revient avec le même identifiant (manette.js) et retrouve tout, sa couleur, ses vies, ses points,
  // ses cartes. Passé ce délai, son joueur quitte la partie. Un bandeau en haut du mur le signale.
  var PAD_GRACE = 20000;
  var away = {}; // identifiant de la manette → heure limite pour revenir
  var hudPlayers = []; // joueurs de la partie en cours (numéro et manette), pour le bandeau
  var awayEl = document.getElementById('away');
  var awayShown = '';

  function padGone(src) {
    if (!/^pad\d+$/.test(src)) {
      releaseInput(src);
      return;
    }
    GAME.setInput(src, 0);
    if (window.ARCADE) ARCADE.setInput(src, 0);
    if (!away[src]) away[src] = Date.now() + PAD_GRACE;
  }

  function checkAway() {
    var now = Date.now();
    var lines = [];
    Object.keys(away).forEach(function (src) {
      if (now >= away[src]) {
        delete away[src];
        releaseInput(src);
        return;
      }
      var p = null;
      for (var i = 0; i < hudPlayers.length; i++) if (hudPlayers[i] && hudPlayers[i].src === src) p = hudPlayers[i];
      if (p) lines.push('📵 Manette du joueur ' + p.n + ' coupée : elle a ' + Math.ceil((away[src] - now) / 1000) + ' s pour revenir');
    });
    var text = lines.join(' · ');
    if (text === awayShown || !awayEl) return;
    awayShown = text;
    if (text) awayEl.textContent = text;
    awayEl.classList.toggle('on', !!text);
  }

  // ---------- QR code et messages ----------

  // Les QR codes de la télécommande et de la manette. Avec le PC, ils mènent à son adresse sur le
  // Wi-Fi ; sans PC, à la page en ligne avec l'identifiant de ce projecteur.
  function setupQr() {
    if (NET.p2p) {
      document.getElementById('qrHint').textContent = 'Le téléphone doit avoir accès à internet. Touche F ou clique pour le plein écran.';
    }
    NET.onStatus(updateOverlay);
    NET.onLinks(function (l) {
      qrImg.src = NET.qrDataUrl(l.remote);
      qrUrl.textContent = l.label;
      padQrImg.src = NET.qrDataUrl(l.pad);
      if (GAME.setPadQr) GAME.setPadQr(padQrImg);
      if (window.ARCADE) ARCADE.setPadQr(padQrImg);
    });
  }

  // Ce que l'écran montre : l'accueil tant qu'aucune partie n'est choisie, sinon le mode en cours.
  function effMode() {
    if (!state) return null;
    return state.app === 'home' ? 'home' : state.mode;
  }

  function updateOverlay() {
    var mode = effMode();
    var game = mode === 'game' || mode === 'arcade';
    // En jeu, la manette remplace la télécommande ; l'accueil dessine lui-même son QR code ;
    // la vue 3D reste visible même sans téléphone.
    var waiting = connected && state && state.remotes === 0 && (mode === 'edit' || mode === 'demo' || mode === '3d');
    qrBox.className = waiting ? 'on' : '';
    // Avec un cadre de jeu, le QR code de la manette est dessiné dans le cadre, pas par-dessus le noir.
    var framed = game && window.FRAME && FRAME.buildFrame(state.shapes, W, H, state.calib);
    padQr.className = connected && game && !state.pads && !framed ? 'on' : '';
    statusEl.textContent = connected ? NET.problem('projector') : 'Connexion au serveur…';
  }

  // ---------- dessin ----------

  // Qualité graphique (reglages.js) : le canevas a moins de pixels sur un projecteur peu puissant.
  // Basse : 1 pixel par pixel CSS ; moyenne : 1,5 au plus ; haute : la finesse de l'écran.
  var appliedQuality = '';
  function qualityLevel() {
    var R = window.REGLAGES;
    return R && R.quality ? R.quality() : 'haute';
  }

  function capDpr(device, level) {
    if (level === 'basse') return Math.min(device, 1);
    if (level === 'moyenne') return Math.min(device, 1.5);
    return device;
  }

  function resize() {
    deviceDpr = window.devicePixelRatio || 1;
    appliedQuality = qualityLevel();
    dpr = capDpr(deviceDpr, appliedQuality);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    var w = Math.round(W * deviceDpr);
    var h = Math.round(H * deviceDpr);
    if (w !== devW || h !== devH) {
      devW = w;
      devH = h;
      send({ t: 'size', w: devW, h: devH });
    }
  }

  function pt(shape, i) {
    var p = shape.points[i];
    return [p[0] * W, p[1] * H];
  }

  function lerp(a, b, t) {
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  }

  function line(a, b) {
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.stroke();
  }

  function pixelPoints(shape) {
    var out = [];
    for (var i = 0; i < shape.points.length; i++) out.push(pt(shape, i));
    return out;
  }

  function polyline(pts, closed) {
    ctx.beginPath();
    for (var i = 0; i < pts.length; i++) {
      if (i === 0) ctx.moveTo(pts[i][0], pts[i][1]);
      else ctx.lineTo(pts[i][0], pts[i][1]);
    }
    if (closed) ctx.closePath();
  }

  function facePath(shape, face) {
    ctx.beginPath();
    for (var i = 0; i < face.length; i++) {
      var p = pt(shape, face[i]);
      if (i === 0) ctx.moveTo(p[0], p[1]);
      else ctx.lineTo(p[0], p[1]);
    }
    ctx.closePath();
  }

  function drawGrid() {
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1;
    for (var i = 1; i < 10; i++) {
      line([W * i / 10, 0], [W * i / 10, H]);
      line([0, H * i / 10], [W, H * i / 10]);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, W - 2, H - 2);
    line([W / 2 - 20, H / 2], [W / 2 + 20, H / 2]);
    line([W / 2, H / 2 - 20], [W / 2, H / 2 + 20]);
  }

  // Cadres de jeu : une grille redressée par la perspective (des carrés sur le mur si c'est juste)
  // et leur ordre de gauche à droite. Tous montrent le même monde, qui continue d'un cadre à l'autre.
  function drawFaceGrids() {
    var fr = window.FRAME ? FRAME.buildFrame(state.shapes, W, H, state.calib) : null;
    if (!fr) return;
    var n = fr.faces.length;
    ctx.save();
    ctx.strokeStyle = 'rgba(95,242,255,0.45)';
    ctx.lineWidth = 1;
    for (var k = 0; k < n; k++) {
      var f = fr.faces[k];
      var segs = FRAME.faceGrid(fr, f, 6);
      for (var i = 0; i < segs.length; i++) line(segs[i][0], segs[i][1]);
      var c = FRAME.apply(f.H, f.gx + f.gw / 2, fr.GH / 2);
      var label = n === 1 ? 'Cadre de jeu' : 'Cadre ' + (k + 1) + ' / ' + n;
      ctx.fillStyle = 'rgba(95,242,255,0.95)';
      ctx.font = '700 22px ' + BODY;
      ctx.textAlign = 'center';
      ctx.fillText(label, c[0], c[1]);
      ctx.textAlign = 'left';
    }
    ctx.restore();
  }

  function drawEdit() {
    var shapes = state.shapes;
    drawFaceGrids();
    for (var k = 0; k < shapes.length; k++) {
      var s = shapes[k];
      var tpl = TEMPLATES[s.type];
      if (!tpl) continue;
      var isSel = s.id === state.sel.shape;
      var color = s.locked ? COLORS.locked : isSel ? COLORS.selected : COLORS.idle;
      var i;

      if (isSel || s.locked) {
        ctx.fillStyle = color;
        ctx.globalAlpha = s.locked ? 0.16 : 0.08;
        for (i = 0; i < tpl.faces.length; i++) {
          facePath(s, tpl.faces[i]);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      ctx.strokeStyle = color;
      ctx.lineWidth = isSel ? 2.5 : 1.5;
      for (i = 0; i < tpl.edges.length; i++) line(pt(s, tpl.edges[i][0]), pt(s, tpl.edges[i][1]));

      // Formes courbes : l'ellipse ajustée ou la courbe lisse qui passe par les points.
      var curve = tpl.curve ? CURVES.outline(tpl, pixelPoints(s)) : null;
      if (curve) {
        if ((isSel || s.locked) && curve.closed) {
          polyline(curve.pts, true);
          ctx.fillStyle = color;
          ctx.globalAlpha = s.locked ? 0.16 : 0.08;
          ctx.fill();
          ctx.globalAlpha = 1;
        }
        polyline(curve.pts, curve.closed);
        ctx.stroke();
      }

      ctx.fillStyle = color;
      ctx.font = '600 14px ' + BODY;
      for (i = 0; i < s.points.length; i++) {
        var p = pt(s, i);
        var active = isSel && !s.locked && i === state.sel.point;
        if (active) continue;
        ctx.beginPath();
        ctx.arc(p[0], p[1], 4, 0, Math.PI * 2);
        ctx.fill();
        if (isSel && (s.points.length > 4 || s.type === 'coin' || tpl.curve)) ctx.fillText(String(i + 1), p[0] + 8, p[1] - 8);
      }

      var first = pt(s, 0);
      ctx.font = '600 16px ' + BODY;
      ctx.fillText(s.name + (s.locked ? ' ✓' : ''), first[0] + 12, first[1] + 22);

      if (isSel && tpl.axes) drawAxisLetters(s, tpl);
      if (s.type === 'boite') drawModelWire(s);
      else if (s.type === 'surface') drawSurfaceWire(s);
      else if (s.type === 'coin') drawCornerWire(s);
      if (isSel && !s.locked) drawCursor(pt(s, state.sel.point));
    }
  }

  // Lettres L, H, P sur les trois arêtes à mesurer au mètre.
  function drawAxisLetters(s, tpl) {
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 20px ' + BODY;
    for (var i = 0; i < tpl.axes.length; i++) {
      var a = pt(s, tpl.axes[i][0]);
      var b = pt(s, tpl.axes[i][1]);
      ctx.fillText(tpl.axes[i][2], (a[0] + b[0]) / 2 + 8, (a[1] + b[1]) / 2 - 8);
    }
  }

  // Viseur du point en cours : un centre vide pour voir l'arête réelle dessous.
  function drawCursor(p) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    line([p[0] - 26, p[1]], [p[0] - 6, p[1]]);
    line([p[0] + 6, p[1]], [p[0] + 26, p[1]]);
    line([p[0], p[1] - 26], [p[0], p[1] - 6]);
    line([p[0], p[1] + 6], [p[0], p[1] + 26]);
    ctx.strokeStyle = COLORS.selected;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p[0], p[1], 11, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(p[0] - 1, p[1] - 1, 2, 2);
  }

  function drawDemo(t) {
    var shapes = state.shapes;
    for (var k = 0; k < shapes.length; k++) {
      var s = shapes[k];
      var tpl = TEMPLATES[s.type];
      if (!tpl) continue;
      var hue = (k * 67 + 30) % 360;
      var i;
      for (i = 0; i < tpl.faces.length; i++) drawStripes(s, tpl.faces[i], (hue + i * 28) % 360, t + k * 0.3);
      for (i = 0; i < tpl.edges.length; i++) drawRunner(pt(s, tpl.edges[i][0]), pt(s, tpl.edges[i][1]), hue, t, i);
      if (tpl.curve) drawCurveDemo(s, tpl, hue, t + k * 0.3);
    }
  }

  // Formes courbes en démo : des ondes qui s'élargissent depuis le centre des formes fermées,
  // des traînées lumineuses qui suivent le contour, et des lucioles qui tombent des courbes.
  function drawCurveDemo(s, tpl, hue, t) {
    var c = CURVES.outline(tpl, pixelPoints(s));
    if (!c || c.pts.length < 2) return;
    var i, j;

    if (c.closed) {
      var cx = 0;
      var cy = 0;
      if (c.ellipse) {
        cx = c.ellipse.x;
        cy = c.ellipse.y;
      } else {
        for (i = 0; i < c.pts.length; i++) {
          cx += c.pts[i][0] / c.pts.length;
          cy += c.pts[i][1] / c.pts.length;
        }
      }
      polyline(c.pts, true);
      ctx.fillStyle = 'hsla(' + hue + ',85%,50%,0.14)';
      ctx.fill();
      ctx.save();
      polyline(c.pts, true);
      ctx.clip();
      ctx.lineWidth = 3;
      for (j = 0; j < 4; j++) {
        var u = ((t * 0.25) + j / 4) % 1;
        var ring = [];
        for (i = 0; i < c.pts.length; i++) ring.push([cx + (c.pts[i][0] - cx) * u, cy + (c.pts[i][1] - cy) * u]);
        ctx.strokeStyle = 'hsla(' + hue + ',90%,65%,' + (0.8 * Math.sin(Math.PI * u)).toFixed(3) + ')';
        polyline(ring, true);
        ctx.stroke();
      }
      ctx.restore();
    } else {
      // Lucioles qui se détachent de la courbe et tombent doucement.
      for (j = 0; j < 14; j++) {
        var along = (j * 0.618) % 1;
        var phase = (t * 0.3 + j * 0.37) % 1;
        var base = CURVES.pointAlong(c.pts, false, along);
        var x = base[0] + Math.sin(t * 2 + j) * 6;
        var y = base[1] + phase * 70;
        ctx.fillStyle = 'hsla(' + ((hue + 40) % 360) + ',100%,75%,' + (0.9 * (1 - phase)).toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(x, y, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.strokeStyle = 'hsla(' + hue + ',90%,60%,0.6)';
    ctx.lineWidth = 2.5;
    polyline(c.pts, c.closed);
    ctx.stroke();

    var runners = c.closed ? 3 : 2;
    for (j = 0; j < runners; j++) {
      var head = t * (c.closed ? 0.12 : 0.2) + j / runners;
      for (i = 7; i >= 0; i--) {
        var p = CURVES.pointAlong(c.pts, c.closed, c.closed ? head - i * 0.008 : (head % 1) - i * 0.008);
        if (!p) continue;
        ctx.fillStyle = i === 0 ? '#ffffff' : 'hsla(' + hue + ',100%,75%,' + (0.7 * (1 - i / 8)).toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(p[0], p[1], i === 0 ? 4 : 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Bandes lumineuses qui glissent sur une face en suivant sa déformation.
  function drawStripes(shape, face, hue, t) {
    var a = pt(shape, face[0]);
    var b = pt(shape, face[1]);
    var c = pt(shape, face[2]);
    var d = pt(shape, face[3]);
    facePath(shape, face);
    ctx.fillStyle = 'hsla(' + hue + ',85%,50%,0.16)';
    ctx.fill();
    var n = 5;
    var phase = (t * 0.22) % 1;
    ctx.lineWidth = 4;
    for (var k = 0; k < n; k++) {
      var u = (k + phase) / n;
      ctx.strokeStyle = 'hsla(' + hue + ',90%,65%,' + (0.75 * Math.sin(Math.PI * u)).toFixed(3) + ')';
      line(lerp(a, d, u), lerp(b, c, u));
    }
  }

  // Point lumineux qui parcourt une arête.
  function drawRunner(a, b, hue, t, index) {
    ctx.strokeStyle = 'hsla(' + hue + ',90%,60%,0.55)';
    ctx.lineWidth = 2;
    line(a, b);
    var u = (t * 0.35 + index * 0.37) % 1;
    var head = lerp(a, b, u);
    var tail = lerp(a, b, Math.max(0, u - 0.12));
    ctx.strokeStyle = 'hsla(' + hue + ',100%,80%,0.9)';
    ctx.lineWidth = 4;
    line(tail, head);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(head[0], head[1], 4, 0, Math.PI * 2);
    ctx.fill();
  }

  // ---------- 3D ----------
  // Le serveur fournit l'objectif du projecteur (f, cx, cy) et la pose de chaque forme (R, t, mirror).
  // Repère du projecteur : x à droite, y en bas, z vers l'avant, en centimètres.
  // Repère d'une boîte : origine au coin le plus proche, axes le long de L, H et P.
  // Repère d'une surface : origine au point 1, axes le long de la largeur L et de la hauteur H.
  // Repère d'un coin : origine au sommet, axes le long de l'arête verticale puis des deux autres.

  var BOX_EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  // Sommets de chaque face dans l'ordre du contour, et normale vers l'extérieur.
  var BOX_FACES = [
    { c: [0, 2, 6, 4], n: [-1, 0, 0] }, { c: [1, 3, 7, 5], n: [1, 0, 0] },
    { c: [0, 1, 5, 4], n: [0, -1, 0] }, { c: [2, 3, 7, 6], n: [0, 1, 0] },
    { c: [0, 1, 3, 2], n: [0, 0, -1] }, { c: [4, 5, 7, 6], n: [0, 0, 1] }
  ];
  var GRAVITY = 380; // cm/s², un peu moins que la réalité pour laisser le temps de voir

  var sims = {};
  var lastTime = 0;

  // Sommet i de la boîte : bit 0 = le long de L, bit 1 = le long de H, bit 2 = le long de P.
  function corner(d, i) {
    return [(i & 1) ? d.l : 0, (i & 2) ? d.h : 0, (i & 4) ? d.p : 0];
  }

  function poseOf(s) {
    var k = state.calib;
    return (k && k.ok && k.poses && k.poses[s.id]) || null;
  }

  function toCam(pose, p) {
    var R = pose.R, x = p[0], y = p[1], z = p[2] * pose.mirror;
    return [
      R[0] * x + R[1] * y + R[2] * z + pose.t[0],
      R[3] * x + R[4] * y + R[5] * z + pose.t[1],
      R[6] * x + R[7] * y + R[8] * z + pose.t[2]
    ];
  }

  function toLocal(pose, q) {
    var R = pose.R, x = q[0] - pose.t[0], y = q[1] - pose.t[1], z = q[2] - pose.t[2];
    return [
      R[0] * x + R[3] * y + R[6] * z,
      R[1] * x + R[4] * y + R[7] * z,
      (R[2] * x + R[5] * y + R[8] * z) * pose.mirror
    ];
  }

  function toScreen(q) {
    var k = state.calib;
    if (q[2] < 1) return null;
    return [(k.f * q[0] / q[2] + k.cx) / k.w * W, (k.f * q[1] / q[2] + k.cy) / k.h * H];
  }

  // Taille à l'écran d'un centimètre situé à la profondeur z.
  function pixelsPerCm(z) {
    return state.calib.f / state.calib.w * W / z;
  }

  // Mode calage : la boîte telle que le calcul la voit, arêtes cachées comprises.
  // Si ce tracé colle au meuble réel, la 3D est juste.
  function drawModelWire(s) {
    var pose = poseOf(s);
    if (!pose) return;
    ctx.save();
    if (ctx.setLineDash) ctx.setLineDash([6, 5]);
    ctx.strokeStyle = '#4ac8ff';
    ctx.lineWidth = 1.5;
    for (var i = 0; i < BOX_EDGES.length; i++) {
      var a = toScreen(toCam(pose, corner(s.dims, BOX_EDGES[i][0])));
      var b = toScreen(toCam(pose, corner(s.dims, BOX_EDGES[i][1])));
      if (a && b) line(a, b);
    }
    ctx.restore();
  }

  var NEAR = 5; // cm : on coupe ce qui passe plus près du projecteur

  // Segment 3D (repère du projecteur), coupé s'il passe derrière l'objectif.
  function segment3(a, b) {
    if (a[2] < NEAR && b[2] < NEAR) return;
    if (a[2] < NEAR || b[2] < NEAR) {
      var u = (NEAR - a[2]) / (b[2] - a[2]);
      var m = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, NEAR];
      if (a[2] < NEAR) a = m;
      else b = m;
    }
    var p = toScreen(a);
    var q = toScreen(b);
    if (p && q) line(p, q);
  }

  // Polygone posé dans le repère d'une forme ; null si une partie passe derrière l'objectif.
  function screenPolygon(pose, pts) {
    var out = [];
    for (var i = 0; i < pts.length; i++) {
      var q = toCam(pose, pts[i]);
      if (q[2] < NEAR) return null;
      out.push(toScreen(q));
    }
    return out;
  }

  // Point d'un plan du repère : axes i et j, coordonnées u et v.
  function onPlane(i, j, u, v) {
    var p = [0, 0, 0];
    p[i] = u;
    p[j] = v;
    return p;
  }

  function rectCorners(d) {
    return [[0, 0, 0], [d.l, 0, 0], [d.l, d.h, 0], [0, d.h, 0]];
  }

  // Mode calage : le rectangle tel que le calcul le voit.
  function drawSurfaceWire(s) {
    var pose = poseOf(s);
    if (!pose || !s.dims) return;
    var c = rectCorners(s.dims);
    ctx.save();
    if (ctx.setLineDash) ctx.setLineDash([6, 5]);
    ctx.strokeStyle = '#4ac8ff';
    ctx.lineWidth = 1.5;
    for (var i = 0; i < 4; i++) segment3(toCam(pose, c[i]), toCam(pose, c[(i + 1) % 4]));
    ctx.restore();
  }

  // Mode calage : les trois arêtes du coin prolongées. Elles doivent suivre les vrais angles des murs.
  function drawCornerWire(s) {
    var pose = poseOf(s);
    if (!pose) return;
    var len = pose.distance * 3;
    ctx.save();
    if (ctx.setLineDash) ctx.setLineDash([6, 5]);
    ctx.strokeStyle = '#4ac8ff';
    ctx.lineWidth = 1.5;
    for (var i = 0; i < 3; i++) segment3(pose.t, toCam(pose, onPlane(i, (i + 1) % 3, len, 0)));
    ctx.restore();
  }

  // ----- coin en 3D : grilles sur les deux murs et le sol, onde de lumière, lucioles -----

  var CORNER_PLANES = [
    { i: 0, j: 1, wall: true }, // mur le long de la 1re arête basse
    { i: 0, j: 2, wall: true }, // l'autre mur
    { i: 1, j: 2, wall: false } // sol ou plafond
  ];

  function cornerSim(id, unit) {
    var key = 'coin:' + id;
    var sim = sims[key];
    if (!sim || sim.unit !== unit) {
      sim = sims[key] = { unit: unit, flies: [] };
      for (var i = 0; i < 8; i++) {
        sim.flies.push({
          base: [(40 + 80 * Math.random()) * unit, (15 + 60 * Math.random()) * unit, (15 + 60 * Math.random()) * unit],
          amp: [(10 + 20 * Math.random()) * unit, (8 + 15 * Math.random()) * unit, (8 + 15 * Math.random()) * unit],
          speed: [0.3 + 0.4 * Math.random(), 0.2 + 0.3 * Math.random(), 0.2 + 0.3 * Math.random()],
          phase: [6.3 * Math.random(), 6.3 * Math.random(), 6.3 * Math.random()],
          hue: 55 + 40 * Math.random()
        });
      }
    }
    return sim;
  }

  function flyPos(fly, t) {
    var p = [0, 0, 0];
    for (var k = 0; k < 3; k++) p[k] = Math.max(4, fly.base[k] + fly.amp[k] * Math.sin(t * fly.speed[k] + fly.phase[k]));
    return p;
  }

  // Tache de lumière ronde posée dans un plan du coin, autour du point (u, v).
  function planeDisc(pose, plane, u, v, radius, color) {
    var ring = [];
    for (var k = 0; k < 16; k++) {
      var a = k / 16 * Math.PI * 2;
      // La tache s'arrête net à l'arête du mur, sans déborder sur le mur voisin.
      ring.push(onPlane(plane.i, plane.j, Math.max(0, u + Math.cos(a) * radius), Math.max(0, v + Math.sin(a) * radius)));
    }
    var poly = screenPolygon(pose, ring);
    if (!poly || poly.length < 3) return;
    polygon(poly);
    ctx.fillStyle = color;
    ctx.fill();
  }

  function drawCorner3d(c, t, sprites) {
    var pose = c.pose;
    var unit = pose.distance / 250; // échelle du décor : 1 si le coin est à 2,5 m
    var extent = pose.distance * 2.2;
    var step = 25 * unit;
    var p, i, v;

    // Grilles : plus lumineuses près du sommet, pour donner la profondeur.
    ctx.lineWidth = 1;
    for (p = 0; p < CORNER_PLANES.length; p++) {
      var plane = CORNER_PLANES[p];
      var rgb = plane.wall ? '80,190,255' : '255,170,60';
      for (v = step; v < extent; v += step) {
        ctx.strokeStyle = 'rgba(' + rgb + ',' + (0.4 * (1 - v / extent)).toFixed(3) + ')';
        segment3(toCam(pose, onPlane(plane.i, plane.j, v, 0)), toCam(pose, onPlane(plane.i, plane.j, v, extent)));
        segment3(toCam(pose, onPlane(plane.i, plane.j, 0, v)), toCam(pose, onPlane(plane.i, plane.j, extent, v)));
      }
    }

    // Onde de lumière qui part du sommet et glisse sur les trois surfaces.
    var span = extent * 0.7;
    for (var w = 0; w < 3; w++) {
      var r = ((t * 70 * unit) + w * span / 3) % span;
      var alpha = 0.85 * (1 - r / span);
      if (r < 2) continue;
      ctx.strokeStyle = 'rgba(190,240,255,' + alpha.toFixed(3) + ')';
      ctx.lineWidth = 3;
      for (p = 0; p < CORNER_PLANES.length; p++) {
        var pl = CORNER_PLANES[p];
        var prev = null;
        for (i = 0; i <= 18; i++) {
          var a = i / 18 * Math.PI / 2;
          var q = toCam(pose, onPlane(pl.i, pl.j, Math.cos(a) * r, Math.sin(a) * r));
          if (prev) segment3(prev, q);
          prev = q;
        }
      }
    }

    // Arêtes du coin, bien visibles.
    ctx.strokeStyle = 'rgba(220,245,255,0.9)';
    ctx.lineWidth = 2.5;
    for (i = 0; i < 3; i++) segment3(pose.t, toCam(pose, onPlane(i, (i + 1) % 3, extent, 0)));

    // Lucioles : leur lueur sur chaque mur et sur le sol montre où elles flottent dans le coin.
    var sim = cornerSim(c.id, unit);
    for (i = 0; i < sim.flies.length; i++) {
      var f = sim.flies[i];
      var pos = flyPos(f, t);
      for (p = 0; p < CORNER_PLANES.length; p++) {
        var pp = CORNER_PLANES[p];
        var normal = 3 - pp.i - pp.j; // l'axe perpendiculaire à ce plan
        var dist = pos[normal];
        // Plus la luciole est près de la surface, plus sa lueur y est petite et vive.
        var glow = Math.exp(-dist / (35 * unit));
        if (glow < 0.04) continue;
        planeDisc(pose, pp, pos[pp.i], pos[pp.j], 4 * unit + dist * 0.25, 'hsla(' + f.hue + ',90%,55%,' + (0.18 * glow).toFixed(3) + ')');
        planeDisc(pose, pp, pos[pp.i], pos[pp.j], 2 * unit + dist * 0.1, 'hsla(' + f.hue + ',95%,70%,' + (0.4 * glow).toFixed(3) + ')');
      }
      sprites.push({ q: toCam(pose, pos), r: 1.2 * unit, hue: f.hue, sat: 95, light: 72, glow: true });
    }
  }

  // ----- surface en 3D : le rectangle mesuré, sa grille et une onde qui part du centre -----

  function drawSurface3d(sf, t) {
    var pose = sf.pose;
    var d = sf.d;
    var outline = screenPolygon(pose, rectCorners(d));
    if (!outline) return;
    var hue = sf.hue;
    ctx.save();
    polygon(outline);
    ctx.fillStyle = 'hsla(' + hue + ',70%,12%,0.9)';
    ctx.fill();
    ctx.clip();

    var step = Math.max(d.l, d.h) / 10;
    ctx.strokeStyle = 'hsla(' + hue + ',80%,55%,0.35)';
    ctx.lineWidth = 1;
    var v;
    for (v = step; v < d.l; v += step) segment3(toCam(pose, [v, 0, 0]), toCam(pose, [v, d.h, 0]));
    for (v = step; v < d.h; v += step) segment3(toCam(pose, [0, v, 0]), toCam(pose, [d.l, v, 0]));

    var reach = 0.6 * Math.sqrt(d.l * d.l + d.h * d.h);
    for (var w = 0; w < 3; w++) {
      var r = ((t * 0.35 + w / 3) % 1) * reach;
      ctx.strokeStyle = 'hsla(' + hue + ',95%,75%,' + (0.9 * (1 - r / reach)).toFixed(3) + ')';
      ctx.lineWidth = 3;
      var prev = null;
      for (var i = 0; i <= 32; i++) {
        var a = i / 32 * Math.PI * 2;
        var q = toCam(pose, [d.l / 2 + Math.cos(a) * r, d.h / 2 + Math.sin(a) * r, 0]);
        if (prev) segment3(prev, q);
        prev = q;
      }
    }
    ctx.restore();

    polygon(outline);
    ctx.strokeStyle = 'hsl(' + hue + ',95%,72%)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  function sceneOf(s, index) {
    if (s.type !== 'boite' || !s.dims) return null;
    var pose = poseOf(s);
    if (!pose) return null;
    var d = s.dims;
    // L'axe H de la boîte pointe-t-il vers le bas de l'image ? On suppose le projecteur posé à l'endroit.
    var down = pose.R[4] >= 0 ? 1 : -1;
    return {
      id: s.id, pose: pose, d: d, down: down, top: down > 0 ? 0 : d.h,
      eye: toLocal(pose, [0, 0, 0]),
      hue: (index * 67 + 200) % 360,
      size: Math.max(d.l, d.h, d.p)
    };
  }

  function simOf(sc) {
    var key = [sc.d.l, sc.d.h, sc.d.p, sc.down].join(':');
    var sim = sims[sc.id];
    if (!sim || sim.key !== key) {
      sim = sims[sc.id] = { key: key, balls: [], trail: [] };
      var r = Math.min(5, Math.max(1.5, 0.08 * Math.min(sc.d.l, sc.d.p)));
      for (var i = 0; i < 6; i++) sim.balls.push({ r: r, wait: i * 0.55, hue: (sc.hue + 150 + i * 22) % 360, live: false });
    }
    return sim;
  }

  function spawnBall(ball, sc) {
    ball.a = sc.d.l * (0.2 + 0.6 * Math.random());
    ball.c = sc.d.p * (0.2 + 0.6 * Math.random());
    ball.b = sc.top - sc.down * (35 + 25 * Math.random());
    ball.va = (Math.random() - 0.5) * 50;
    ball.vc = (Math.random() - 0.5) * 50;
    ball.vb = 0;
    ball.live = true;
  }

  // Une bille tombe, rebondit sur le dessus de la boîte, roule jusqu'au bord et chute.
  function stepBall(ball, sc, dt) {
    if (!ball.live) {
      ball.wait -= dt;
      if (ball.wait <= 0) spawnBall(ball, sc);
      return;
    }
    var d = sc.d;
    var height = (sc.top - ball.b) * sc.down;
    ball.vb += GRAVITY * sc.down * dt;
    var na = ball.a + ball.va * dt;
    var nb = ball.b + ball.vb * dt;
    var nc = ball.c + ball.vc * dt;
    var newHeight = (sc.top - nb) * sc.down;
    var over = na >= 0 && na <= d.l && nc >= 0 && nc <= d.p;
    if (over && height >= ball.r - 0.5 && newHeight < ball.r) {
      nb = sc.top - sc.down * ball.r;
      newHeight = ball.r;
      ball.vb = ball.vb * sc.down > 45 ? -ball.vb * 0.5 : 0;
      ball.va *= 0.94;
      ball.vc *= 0.94;
      var oa = na - d.l / 2;
      var oc = nc - d.p / 2;
      var norm = Math.sqrt(oa * oa + oc * oc) || 1;
      ball.va += oa / norm * 70 * dt;
      ball.vc += oc / norm * 70 * dt;
    }
    ball.a = na;
    ball.b = nb;
    ball.c = nc;
    if (newHeight < -(d.h + 45)) {
      ball.live = false;
      ball.wait = 0.3 + Math.random();
    }
  }

  // La lampe tourne au-dessus de la boîte et éclaire ses faces.
  function lampPos(sc, t) {
    var d = sc.d;
    // Orbite large et à peine plus haute que le dessus : la lampe éclaire aussi les côtés
    // et disparaît quand elle passe derrière la boîte.
    var rad = 0.5 * Math.sqrt(d.l * d.l + d.p * d.p) + 0.45 * sc.size;
    return [d.l / 2 + Math.cos(t * 0.9) * rad, sc.top - sc.down * (0.15 * sc.size + 6), d.p / 2 + Math.sin(t * 0.9) * rad];
  }

  // Le satellite fait le tour de la boîte par-dessus, derrière et dessous.
  function satellitePos(sc, t) {
    var d = sc.d;
    var rad = 0.5 * Math.sqrt(d.h * d.h + d.p * d.p) + 0.2 * sc.size;
    return [d.l / 2, d.h / 2 + Math.cos(t * 1.3) * rad, d.p / 2 + Math.sin(t * 1.3) * rad];
  }

  // Vrai si la boîte se trouve entre le projecteur et le point : le point est alors caché.
  function hiddenBy(sc, q) {
    var p = toLocal(sc.pose, q);
    var o = sc.eye;
    var lo = [0.3, 0.3, 0.3];
    var hi = [sc.d.l - 0.3, sc.d.h - 0.3, sc.d.p - 0.3];
    var t0 = 0;
    var t1 = 1;
    for (var i = 0; i < 3; i++) {
      var dir = p[i] - o[i];
      if (Math.abs(dir) < 1e-9) {
        if (o[i] < lo[i] || o[i] > hi[i]) return false;
      } else {
        var a = (lo[i] - o[i]) / dir;
        var b = (hi[i] - o[i]) / dir;
        if (a > b) { var tmp = a; a = b; b = tmp; }
        if (a > t0) t0 = a;
        if (b < t1) t1 = b;
        if (t0 > t1) return false;
      }
    }
    return t0 < 0.995;
  }

  function polygon(points) {
    ctx.beginPath();
    for (var i = 0; i < points.length; i++) {
      if (i === 0) ctx.moveTo(points[i][0], points[i][1]);
      else ctx.lineTo(points[i][0], points[i][1]);
    }
    ctx.closePath();
  }

  function facePoints(sc, face) {
    var out = [];
    for (var i = 0; i < 4; i++) {
      var p = toScreen(toCam(sc.pose, corner(sc.d, face.c[i])));
      if (!p) return null;
      out.push(p);
    }
    return out;
  }

  function faceCenter(sc, face) {
    var c = [0, 0, 0];
    for (var i = 0; i < 4; i++) {
      var p = corner(sc.d, face.c[i]);
      c[0] += p[0] / 4; c[1] += p[1] / 4; c[2] += p[2] / 4;
    }
    return c;
  }

  function faceVisible(sc, face, center) {
    return (sc.eye[0] - center[0]) * face.n[0] + (sc.eye[1] - center[1]) * face.n[1] + (sc.eye[2] - center[2]) * face.n[2] > 0;
  }

  // Point lumineux avec un halo, de taille limitée à l'écran même tout près du projecteur.
  function drawGlow(q, radiusCm, hue) {
    var p = toScreen(q);
    if (!p) return;
    var r = Math.min(7, Math.max(2, radiusCm * pixelsPerCm(q[2])));
    var g = ctx.createRadialGradient(p[0], p[1], 0, p[0], p[1], r * 4);
    g.addColorStop(0, 'hsla(' + hue + ',100%,92%,1)');
    g.addColorStop(0.22, 'hsla(' + hue + ',100%,65%,0.8)');
    g.addColorStop(1, 'hsla(' + hue + ',100%,50%,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p[0], p[1], r * 4, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawSprite(q, radiusCm, hue, sat, light) {
    var p = toScreen(q);
    if (!p) return;
    var r = Math.max(1.5, radiusCm * pixelsPerCm(q[2]));
    var g = ctx.createRadialGradient(p[0] - r * 0.3, p[1] - r * 0.3, r * 0.1, p[0], p[1], r);
    g.addColorStop(0, 'hsl(' + hue + ',' + sat + '%,' + Math.min(96, light + 30) + '%)');
    g.addColorStop(1, 'hsl(' + hue + ',' + sat + '%,' + Math.round(light * 0.55) + '%)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p[0], p[1], r, 0, Math.PI * 2);
    ctx.fill();
  }

  function draw3d(t, dt) {
    var scenes = [];
    var corners = [];
    var surfaces = [];
    var k;
    for (k = 0; k < state.shapes.length; k++) {
      var shape = state.shapes[k];
      var sc = sceneOf(shape, k);
      if (sc) scenes.push(sc);
      var pose = poseOf(shape);
      if (!pose) continue;
      if (shape.type === 'coin') corners.push({ id: shape.id, pose: pose });
      else if (shape.type === 'surface' && shape.dims) {
        surfaces.push({ pose: pose, d: shape.dims, hue: (k * 67 + 140) % 360 });
      }
    }
    if (!scenes.length && !corners.length && !surfaces.length) {
      ctx.fillStyle = '#bbbbbb';
      ctx.font = '600 20px ' + BODY;
      ctx.textAlign = 'center';
      ctx.fillText('3D indisponible : pose un Coin, ou une Boîte ou une Surface mesurée, depuis le téléphone.', W / 2, H / 2);
      ctx.textAlign = 'start';
      return;
    }

    var faces = [];
    var sprites = [];
    var i;

    // D'abord ce qui est posé sur les murs, puis les meubles par-dessus.
    for (k = 0; k < corners.length; k++) drawCorner3d(corners[k], t, sprites);
    for (k = 0; k < surfaces.length; k++) drawSurface3d(surfaces[k], t);
    for (k = 0; k < scenes.length; k++) {
      var s = scenes[k];
      var sim = simOf(s);
      var lamp = lampPos(s, t + k * 1.7);
      s.sim = sim;

      for (i = 0; i < BOX_FACES.length; i++) {
        var face = BOX_FACES[i];
        var center = faceCenter(s, face);
        if (!faceVisible(s, face, center)) continue;
        var pts = facePoints(s, face);
        if (!pts) continue;
        var lx = lamp[0] - center[0], ly = lamp[1] - center[1], lz = lamp[2] - center[2];
        var ln = Math.sqrt(lx * lx + ly * ly + lz * lz) || 1;
        var lit = Math.max(0, (lx * face.n[0] + ly * face.n[1] + lz * face.n[2]) / ln);
        faces.push({ pts: pts, depth: toCam(s.pose, center)[2], hue: s.hue, lit: 0.18 + 0.82 * lit });
      }

      for (i = 0; i < sim.balls.length; i++) {
        var ball = sim.balls[i];
        stepBall(ball, s, dt);
        if (ball.live) sprites.push({ q: toCam(s.pose, [ball.a, ball.b, ball.c]), r: ball.r, hue: ball.hue, sat: 85, light: 55 });
      }

      sim.trail.push(lamp);
      if (sim.trail.length > 14) sim.trail.shift();
      for (i = 0; i < sim.trail.length - 1; i++) {
        sprites.push({ q: toCam(s.pose, sim.trail[i]), r: 0.6 + i * 0.1, hue: 45, sat: 90, light: 25 + i * 2 });
      }
      sprites.push({ q: toCam(s.pose, lamp), r: Math.min(5, Math.max(2, 0.05 * s.size)), hue: 45, sat: 95, light: 68 });
      sprites.push({ q: toCam(s.pose, satellitePos(s, t + k)), r: Math.min(4, Math.max(1.5, 0.04 * s.size)), hue: (s.hue + 180) % 360, sat: 90, light: 60 });
    }

    // Les faces, de la plus lointaine à la plus proche.
    faces.sort(function (a, b) { return b.depth - a.depth; });
    for (i = 0; i < faces.length; i++) {
      polygon(faces[i].pts);
      ctx.fillStyle = 'hsl(' + faces[i].hue + ',85%,' + Math.round(5 + 50 * faces[i].lit) + '%)';
      ctx.fill();
      ctx.strokeStyle = 'hsl(' + faces[i].hue + ',90%,72%)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // L'ombre de chaque bille sur le dessus de sa boîte.
    for (k = 0; k < scenes.length; k++) drawShadows(scenes[k]);

    // Billes, lampes et satellites : cachés quand une boîte est devant eux.
    sprites.sort(function (a, b) { return b.q[2] - a.q[2]; });
    for (i = 0; i < sprites.length; i++) {
      var hidden = false;
      for (k = 0; k < scenes.length && !hidden; k++) hidden = hiddenBy(scenes[k], sprites[i].q);
      if (hidden) continue;
      if (sprites[i].glow) drawGlow(sprites[i].q, sprites[i].r, sprites[i].hue);
      else drawSprite(sprites[i].q, sprites[i].r, sprites[i].hue, sprites[i].sat, sprites[i].light);
    }
  }

  function drawShadows(sc) {
    var topFace = BOX_FACES[sc.top === 0 ? 2 : 3];
    if (!faceVisible(sc, topFace, faceCenter(sc, topFace))) return;
    var outline = facePoints(sc, topFace);
    if (!outline) return;
    ctx.save();
    polygon(outline);
    ctx.clip();
    for (var i = 0; i < sc.sim.balls.length; i++) {
      var ball = sc.sim.balls[i];
      if (!ball.live) continue;
      var height = (sc.top - ball.b) * sc.down;
      if (height < 0 || height > 70) continue;
      var radius = ball.r * (1 + height / 45);
      var ring = [];
      for (var j = 0; j < 14; j++) {
        var ang = j / 14 * Math.PI * 2;
        var p = toScreen(toCam(sc.pose, [ball.a + Math.cos(ang) * radius, sc.top, ball.c + Math.sin(ang) * radius]));
        if (p) ring.push(p);
      }
      if (ring.length < 3) continue;
      polygon(ring);
      ctx.fillStyle = 'rgba(0,0,0,' + (0.6 * (1 - height / 70)).toFixed(3) + ')';
      ctx.fill();
    }
    ctx.restore();
  }

  // ---------- réglages de l'image, qualité auto, veille, temps de jeu ----------

  var stageEl = document.getElementById('stage');
  var sleepEl = document.getElementById('sleep');
  var limitEl = document.getElementById('limit');
  var warnEl = document.getElementById('playWarn');

  // Correction de l'image (« Luminosité », « Niveau du noir », « Couleur du mur », « Mode nuit ») : un
  // seul filtre CSS sur le canevas, posé seulement quand un réglage change, et aucun filtre (none) quand
  // tout est d'origine : un filtre coûte au processeur graphique à chaque image.
  //  - luminosité : brightness(0,70 à 1,30), × 0,85 en mode nuit ;
  //  - niveau du noir : contrast(1,12) ou contrast(1,25) (pivot au gris moyen) creuse les gris sombres
  //    vers le noir ; la luminosité remonte de 3 % ou 6 % pour garder les tons moyens ;
  //  - mur gris : contraste × 1,08 (un mur gris ternit l'image) ;
  //  - mur crème, jaune pâle, bleuté : gain par couleur primaire (filtres SVG #mur-… dans index.html :
  //    une rotation de teinte ne changerait pas le blanc, qui est justement ce que le mur colore), plus
  //    saturate(1,05) sur le crème et le jaune pâle, qui ternissent un peu les couleurs.
  var BLACK_CONTRAST = [1, 1.12, 1.25];
  var BLACK_LIFT = [1, 1.03, 1.06];
  var WALL_FILTER = { creme: true, jaune: true, bleu: true };
  var urlFilters = (function () {
    try {
      return !window.CSS || !CSS.supports || CSS.supports('filter', 'url(#mur-creme)');
    } catch (e) {
      return true;
    }
  })();
  var imageFilter = '';
  var imageScale = '';

  function filterFor(s) {
    var black = BLACK_CONTRAST[s.black] ? s.black : 0;
    var contrast = BLACK_CONTRAST[black] * (s.wall === 'gris' ? 1.08 : 1);
    var bright = ((s.bright || 100) / 100) * (s.night ? 0.85 : 1) * BLACK_LIFT[black];
    var out = [];
    if (Math.abs(contrast - 1) > 0.001) out.push('contrast(' + contrast.toFixed(3) + ')');
    if (Math.abs(bright - 1) > 0.001) out.push('brightness(' + bright.toFixed(3) + ')');
    if (WALL_FILTER[s.wall] && urlFilters) out.push('url(#mur-' + s.wall + ')');
    if (s.wall === 'creme' || s.wall === 'jaune') out.push('saturate(1.05)');
    return out.length ? out.join(' ') : 'none';
  }

  function applyImage(s) {
    var f = filterFor(s);
    if (f !== imageFilter) {
      imageFilter = f;
      canvas.style.filter = f;
      canvas.style.webkitFilter = f;
    }
    // « Marge au bord de l'image » : toute l'image (canevas et textes posés dessus) rétrécit autour de
    // son centre ; la souris suit grâce à canvasPoint.
    var m = s.margin || 0;
    var t = m > 0 ? 'scale(' + (1 - m / 100).toFixed(3) + ')' : 'none';
    if (t !== imageScale && stageEl) {
      imageScale = t;
      stageEl.style.transform = t;
      stageEl.style.webkitTransform = t;
    }
  }

  // Lueurs (shadowBlur, très coûteux) de l'accueil selon la qualité : moitié en moyenne, aucune en basse.
  function glowK() {
    return appliedQuality === 'basse' ? 0 : appliedQuality === 'moyenne' ? 0.5 : 1;
  }

  // Qualité « Auto » : on compte les images par seconde, comparées à la meilleure cadence que cet écran
  // a tenue sur 1 s depuis le chargement (entre 30 et 120 : un écran à 30 Hz ne descend donc pas en
  // basse pour rien). Moins de 0,67 × ce maximum pendant 3 s : un cran plus bas (haute → moyenne →
  // basse). Plus de 0,95 × ce maximum pendant 20 s : un cran plus haut. Si l'image saccade de nouveau
  // moins d'une minute après être remontée, il faut ensuite 3 fois plus longtemps (jusqu'à 5 min)
  // avant de remonter : la qualité ne fait pas le yo-yo. Le maximum se mesure tout le temps (même
  // pendant la veille, où presque rien n'est dessiné) ; les crans ne changent qu'en Auto, hors veille et
  // hors écran « temps de jeu fini ».
  var QUALITY_ORDER = ['basse', 'moyenne', 'haute'];
  var perf = { at: 0, frames: 0, best: 0, low: 0, high: 0, settle: 0, upNeed: 20, upAt: -1e9 };

  function measureFps(now, idle) {
    var R = window.REGLAGES;
    if (document.hidden) {
      perf.at = 0;
      perf.low = perf.high = 0;
      return;
    }
    if (!perf.at) {
      perf.at = now;
      perf.frames = 0;
      return;
    }
    perf.frames++;
    var span = now - perf.at;
    if (span < 1000) return;
    var fps = (perf.frames * 1000) / span;
    perf.at = now;
    perf.frames = 0;
    // Une longue coupure (onglet caché, chargement) ne dit rien de la vitesse du dessin.
    if (span > 2500) {
      perf.low = perf.high = 0;
      return;
    }
    if (fps > perf.best) perf.best = fps;
    var top = Math.max(30, Math.min(120, perf.best));
    if (!R || !R.setAuto || R.live.quality !== 'auto' || idle || now < perf.settle) {
      perf.low = perf.high = 0;
      return;
    }
    perf.low = fps < 0.67 * top ? perf.low + span / 1000 : 0;
    perf.high = fps > 0.95 * top ? perf.high + span / 1000 : 0;
    var i = QUALITY_ORDER.indexOf(R.quality());
    if (perf.low >= 3 && i > 0) {
      if (now - perf.upAt < 60000) perf.upNeed = Math.min(300, perf.upNeed * 3);
      R.setAuto(QUALITY_ORDER[i - 1]);
    } else if (perf.high >= perf.upNeed && i >= 0 && i < QUALITY_ORDER.length - 1) {
      perf.upAt = now;
      R.setAuto(QUALITY_ORDER[i + 1]);
    } else {
      return;
    }
    perf.low = perf.high = 0;
    perf.settle = now + 2000; // le temps que le canevas change de taille
  }

  // Mise en veille des ambiances (« Mise en veille des ambiances ») : sans rien de nouveau venu de la
  // télécommande ou des manettes pendant ce temps, l'image s'éteint en fondu (#sleep), les bruits
  // d'ambiance se coupent et on ne dessine plus. Le moindre changement, une touche ou un clic ici
  // rallume.
  var SLEEP_FADE = 3000; // durée du fondu au noir, la même que dans index.html
  var sleep = { last: Date.now(), on: false, since: 0, muted: false, key: '' };
  // Ce qui change dans l'état sans que personne n'y touche : taille de l'écran, téléphones qui se
  // coupent, version du code.
  var QUIET_KEYS = { proj: true, remotes: true, pads: true, padList: true, profiles: true, version: true, screens: true };

  function stateKey(s) {
    var o = {};
    for (var k in s) if (Object.prototype.hasOwnProperty.call(s, k) && !QUIET_KEYS[k]) o[k] = s[k];
    try {
      return JSON.stringify(o);
    } catch (e) {
      return String(Date.now());
    }
  }

  // Le nouvel état vient-il d'un geste de quelqu'un ? Comparé seulement dans les ambiances (ailleurs la
  // veille ne compte pas) : quelque chose a changé, ou un téléphone de plus s'est connecté.
  function stateActivity(prev, next) {
    if (!next || next.app !== 'ambiance') {
      sleep.key = '';
      return true;
    }
    var key = stateKey(next);
    var changed = key !== sleep.key;
    sleep.key = key;
    var more = !!prev && ((next.remotes || 0) > (prev.remotes || 0) || (next.pads || 0) > (prev.pads || 0));
    return changed || more;
  }

  function wake() {
    sleep.last = Date.now();
    if (!sleep.on) return;
    sleep.on = false;
    if (sleepEl) sleepEl.classList.remove('on');
    if (sleep.muted) {
      sleep.muted = false;
      // Les bruits d'ambiance reprennent (AMBI.enter les rallume et repart d'une image propre).
      if (effMode() === 'ambiance' && window.AMBI) AMBI.enter();
    }
  }

  // Vrai quand l'écran est éteint (fondu terminé) : on ne dessine plus rien.
  function checkSleep(L) {
    var minutes = L.sleep || 0;
    if (!state || state.app !== 'ambiance' || !minutes) {
      if (sleep.on) wake();
      return false;
    }
    var now = Date.now();
    if (!sleep.on && now - sleep.last >= minutes * 60000) {
      sleep.on = true;
      sleep.since = now;
      if (sleepEl) sleepEl.classList.add('on');
    }
    if (!sleep.on || now - sleep.since < SLEEP_FADE) return false;
    if (!sleep.muted) {
      sleep.muted = true;
      var Sound = GAME.kit && GAME.kit.Sound;
      if (Sound) {
        Sound.loop('feu', 0);
        if (Sound.loopsOn) Sound.loopsOn(false);
      }
    }
    return true;
  }

  // Temps de jeu par jour (« Temps de jeu par jour ») : les secondes passées à jouer (le jeu ou les
  // petits jeux avec au moins un joueur, hors pause et hors calage) sont comptées dans ce navigateur, une case par jour
  // (localStorage « pg-jeu-AAAA-MM-JJ », en secondes, date locale). Limite atteinte : le jeu se met en
  // pause sous l'écran #limit. Un réglage plus long (ou « Sans limite ») lève l'écran aussitôt ; le jeu
  // reste en pause, les joueurs le relancent. Petit bandeau 5 min puis 1 min avant la fin.
  var PLAY_PREFIX = 'pg-jeu-';
  var WARN_SHOW = 12000;
  var play = { day: '', used: 0, saved: 0, pending: 0, lastAt: 0, tickAt: 0, over: false, shown: false, settings: null, warn: { max: -1, w5: false, w1: false } };
  var warnTimer = null;

  function pad2(n) {
    return (n < 10 ? '0' : '') + n;
  }

  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function loadPlay(day) {
    try {
      var v = parseFloat(window.localStorage.getItem(PLAY_PREFIX + day));
      return isFinite(v) && v > 0 ? v : 0;
    } catch (e) {
      return 0;
    }
  }

  function savePlay() {
    if (!play.day) return;
    play.used += play.pending;
    play.pending = 0;
    try {
      window.localStorage.setItem(PLAY_PREFIX + play.day, String(Math.round(play.used)));
    } catch (e) { /* stockage plein ou interdit : le compte reste en mémoire */ }
    play.saved = play.used;
  }

  // Les jours passés ne servent plus : on les efface.
  function forgetOldDays(day) {
    try {
      var ls = window.localStorage;
      for (var i = ls.length - 1; i >= 0; i--) {
        var k = ls.key(i);
        if (k && k.indexOf(PLAY_PREFIX) === 0 && k !== PLAY_PREFIX + day) ls.removeItem(k);
      }
    } catch (e) { /* stockage interdit : rien à effacer */ }
  }

  function showWarn(text) {
    if (!warnEl) return;
    warnEl.textContent = text;
    warnEl.classList.add('on');
    clearTimeout(warnTimer);
    warnTimer = setTimeout(function () { warnEl.classList.remove('on'); }, WARN_SHOW);
  }

  // Une fois par seconde (et dès qu'un réglage change) : le jour, la sauvegarde, la limite, l'avertissement.
  function playTick(mode, L) {
    var day = today();
    if (day !== play.day) {
      if (play.day) savePlay();
      play.day = day;
      play.used = loadPlay(day);
      play.saved = play.used;
      forgetOldDays(day);
    }
    play.used += play.pending;
    play.pending = 0;
    if (play.used - play.saved >= 5) savePlay();
    var max = (L.playMax || 0) * 60;
    var over = max > 0 && play.used >= max;
    if (over && !play.over) savePlay();
    play.over = over;
    if (play.warn.max !== max) play.warn = { max: max, w5: false, w1: false };
    var left = max - play.used;
    if (max > 0 && !over && (mode === 'game' || mode === 'arcade')) {
      if (left <= 60 && !play.warn.w1) {
        play.warn.w1 = play.warn.w5 = true;
        showWarn('⏰ Plus qu\'une minute de jeu aujourd\'hui');
      } else if (left <= 300 && !play.warn.w5) {
        play.warn.w5 = true;
        showWarn('⏰ Encore ' + Math.max(1, Math.ceil(left / 60)) + ' min de jeu aujourd\'hui');
      }
    }
  }

  // Met le jeu en cours en pause (la commande « pause » des jeux bascule : seulement s'il tourne).
  function pauseForLimit(mode) {
    if (mode === 'game') {
      if (!GAME.isPaused()) GAME.command('pause');
    } else if (mode === 'arcade' && window.ARCADE && !ARCADE.isPaused()) {
      ARCADE.command('pause');
    }
  }

  // À chaque image : compte le temps de jeu ; vrai quand l'écran « temps de jeu fini » couvre le jeu.
  function playTime(mode, paused, L) {
    var now = Date.now();
    var gap = play.lastAt ? Math.min(1, Math.max(0, (now - play.lastAt) / 1000)) : 0;
    play.lastAt = now;
    var gaming = mode === 'game' || mode === 'arcade';
    // Seulement quand quelqu'un joue (au moins un joueur dans la partie), pas devant l'écran d'attente.
    if (gaming && !paused && !play.over && hudPlayers.length && !document.hidden) play.pending += gap;
    if (now - play.tickAt >= 1000 || L !== play.settings) {
      play.tickAt = now;
      play.settings = L;
      playTick(mode, L);
    }
    var block = play.over && gaming;
    if (block !== play.shown) {
      play.shown = block;
      if (limitEl) limitEl.classList.toggle('on', block);
      if (block && warnEl) warnEl.classList.remove('on');
    }
    if (block) pauseForLimit(mode);
    return block;
  }

  window.addEventListener('pagehide', savePlay);
  window.addEventListener('beforeunload', savePlay);

  // Réglages généraux (reglages.js), à chaque image : volumes de chaque piste, flashs et tremblements
  // lus par les jeux, son suspendu pendant une pause, sous-titre de la voix en bas du mur, correction de
  // l'image, qualité, veille et temps de jeu. Renvoie 'limit' ou 'sleep' quand un écran couvre tout
  // (rien d'autre à dessiner), sinon ''.
  var captionEl = document.getElementById('caption');
  var captionShown = '';
  var liveSeen = null;
  function applySettings(mode) {
    var R = window.REGLAGES;
    var Sound = GAME.kit && GAME.kit.Sound;
    if (!R || !state) return '';
    R.use(state.settings);
    var L = R.live;
    if (L !== liveSeen) {
      liveSeen = L;
      applyImage(L);
    }
    if (qualityLevel() !== appliedQuality) resize();
    var paused = (mode === 'game' && GAME.isPaused()) || (mode === 'arcade' && window.ARCADE && ARCADE.isPaused());
    var limited = playTime(mode, paused, L);
    var dark = checkSleep(L);
    if (Sound) {
      Sound.setVolumes(L);
      Sound.hold(paused || limited || dark);
      var text = L.subs && !limited && !dark ? Sound.caption() : '';
      if (text !== captionShown) {
        captionShown = text;
        if (text) captionEl.textContent = text;
        captionEl.classList.toggle('on', !!text);
      }
    }
    return limited ? 'limit' : dark ? 'sleep' : '';
  }

  function frame(now) {
    var dt = Math.min(0.04, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;
    var mode = effMode();
    // Avant de dessiner : un changement de qualité redimensionne le canevas (ce qui remet son contexte à zéro).
    var cover = applySettings(mode);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    measureFps(now, !!cover);
    checkAway();
    if (cover) {
      // Écran en veille ou temps de jeu fini : il couvre tout, rien d'autre à dessiner.
      requestAnimationFrame(frame);
      return;
    }
    if (mode === 'home') {
      drawHome(now / 1000);
    } else if (mode === 'game') {
      pollGamepad();
      GAME.frame(ctx, W, H, dt, state, dpr);
    } else if (mode === 'arcade' && window.ARCADE) {
      pollGamepad();
      ARCADE.frame(ctx, W, H, dt, state, dpr);
    } else if (mode === 'ambiance' && window.AMBI) {
      AMBI.frame(ctx, W, H, dt, state, dpr);
    } else if (mode === 'view') {
      VIEW3D.frame(ctx, W, H, dt, state, dpr);
    } else if (state) {
      if (state.grid) drawGrid();
      if (state.mode === 'demo') drawDemo(now / 1000);
      else if (state.mode === '3d') draw3d(now / 1000, dt);
      else drawEdit();
    }
    requestAnimationFrame(frame);
  }

  // ---------- accueil : le jeu ou la vue 3D ----------

  var HOME_APPS = [
    { app: 'game', title: 'Jeu', sub: 'Plateformes sur tes murs' },
    { app: 'arcade', title: 'Petits jeux', sub: '23 jeux : cartes, combat, quiz…' },
    { app: 'view', title: 'Vue 3D', sub: 'Des objets en relief' },
    { app: 'ambiance', title: 'Ambiance', sub: 'Néon, feu, aurore, musique' }
  ];
  var homeSel = 0;

  // Quatre cartes côte à côte (deux rangées sur un écran étroit).
  function homeCards() {
    var n = HOME_APPS.length;
    var wide = W / H > 1.2;
    var cols = wide ? n : 2;
    var rows = Math.ceil(n / cols);
    var cw = Math.min((W * 0.9) / cols - W * 0.02, (H * (wide ? 0.5 : 0.23)) / 0.72);
    var ch = cw * 0.72;
    var gap = cw * 0.1;
    var total = cols * cw + (cols - 1) * gap;
    var top = H * 0.47 - (rows * ch + (rows - 1) * gap) / 2;
    return HOME_APPS.map(function (a, i) {
      var col = i % cols;
      var row = Math.floor(i / cols);
      return { x: W / 2 - total / 2 + col * (cw + gap), y: top + row * (ch + gap), w: cw, h: ch, app: a };
    });
  }

  // Cible et viseur : les petits jeux.
  function drawArcadeIcon(x, y, s, t) {
    var cols = ['#ffffff', '#e8323c', '#ffffff', '#e8323c'];
    for (var i = 0; i < cols.length; i++) {
      ctx.fillStyle = cols[i];
      ctx.beginPath();
      ctx.arc(x, y, s * 0.45 * (1 - i / cols.length), 0, Math.PI * 2);
      ctx.fill();
    }
    var ax = x + Math.cos(t * 1.7) * s * 0.25;
    var ay = y + Math.sin(t * 2.3) * s * 0.18;
    ctx.strokeStyle = '#ffd23f';
    ctx.lineWidth = Math.max(2, s * 0.04);
    ctx.beginPath();
    ctx.arc(ax, ay, s * 0.14, 0, Math.PI * 2);
    ctx.moveTo(ax - s * 0.24, ay);
    ctx.lineTo(ax + s * 0.24, ay);
    ctx.moveTo(ax, ay - s * 0.24);
    ctx.lineTo(ax, ay + s * 0.24);
    ctx.stroke();
  }

  // Contours lumineux qui changent de couleur : les ambiances.
  function drawAmbianceIcon(x, y, s, t) {
    ctx.save();
    ctx.lineWidth = Math.max(2, s * 0.05);
    ctx.shadowBlur = s * 0.15 * glowK();
    var shapes = [[-0.55, -0.1, 0.5, 0.55], [0.1, -0.4, 0.45, 0.85]];
    shapes.forEach(function (r, i) {
      var hue = (t * 60 + i * 140) % 360;
      ctx.strokeStyle = 'hsl(' + hue + ',100%,62%)';
      ctx.shadowColor = ctx.strokeStyle;
      ctx.strokeRect(x + r[0] * s, y + r[1] * s, r[2] * s, r[3] * s);
    });
    ctx.restore();
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // Petite scène de plateformes : ciel, sol, une planche, une pièce, le héros qui saute.
  function drawGameIcon(x, y, s, t) {
    ctx.save();
    roundRect(x - s * 0.95, y - s * 0.55, s * 1.9, s * 1.1, s * 0.1);
    ctx.clip();
    ctx.fillStyle = '#3d86d6';
    ctx.fillRect(x - s, y - s * 0.6, s * 2, s * 1.2);
    ctx.fillStyle = '#ffffff';
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.arc(x - s * 0.45, y - s * 0.3, s * 0.1, 0, Math.PI * 2);
    ctx.arc(x - s * 0.32, y - s * 0.33, s * 0.13, 0, Math.PI * 2);
    ctx.arc(x - s * 0.18, y - s * 0.3, s * 0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#7a5230';
    ctx.fillRect(x - s, y + s * 0.3, s * 2, s * 0.3);
    ctx.fillRect(x + s * 0.1, y - s * 0.02, s * 0.5, s * 0.1);
    ctx.fillStyle = '#58b947';
    ctx.fillRect(x - s, y + s * 0.26, s * 2, s * 0.07);
    ctx.fillRect(x + s * 0.1, y - s * 0.05, s * 0.5, s * 0.05);
    ctx.fillStyle = '#ffd23f';
    ctx.beginPath();
    ctx.arc(x + s * 0.35, y - s * 0.22 + Math.sin(t * 3) * s * 0.02, s * 0.06, 0, Math.PI * 2);
    ctx.fill();
    var hop = Math.abs(Math.sin(t * 2.6)) * s * 0.28;
    ctx.fillStyle = '#eef1f5';
    ctx.fillRect(x - s * 0.5, y + s * 0.26 - s * 0.24 - hop, s * 0.14, s * 0.24);
    ctx.restore();
  }

  // Cube qui tourne, éclairé de côté.
  function drawCubeIcon(x, y, s, t) {
    var box = SPACE.cube([0, 0, 0], s * 0.62, SPACE.rotation(SPACE.norm([0.4, 1, 0.15]), t * 0.8));
    var light = SPACE.norm([0.5, 0.7, 0.6]);
    function at(v) {
      var k = 1 / (1 - v[2] / (s * 3));
      return [x + v[0] * k, y - v[1] * k];
    }
    var faces = box.faces.filter(function (f) { return f.n[2] > 0; });
    faces.sort(function (a, b) { return a.center[2] - b.center[2]; });
    faces.forEach(function (f) {
      var pts = f.pts.map(at);
      ctx.beginPath();
      pts.forEach(function (p, i) { if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); });
      ctx.closePath();
      ctx.fillStyle = 'hsl(200,68%,' + Math.round(14 + 48 * Math.max(0, SPACE.dot(f.n, light))) + '%)';
      ctx.fill();
      ctx.strokeStyle = 'hsl(195,100%,80%)';
      ctx.lineWidth = Math.max(1.5, s * 0.025);
      ctx.lineJoin = 'round';
      ctx.stroke();
    });
  }

  // Fond clair de borne : ciel mauve, bleu puis cyan, horizon blanc et grille blanche qui avance vers nous.
  function drawRetroBackdrop(t) {
    var hz = H * 0.62;
    var sky = ctx.createLinearGradient(0, 0, 0, hz);
    sky.addColorStop(0, RETRO.mauve);
    sky.addColorStop(0.6, RETRO.peri);
    sky.addColorStop(1, RETRO.cyan);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, hz);
    var floor = ctx.createLinearGradient(0, hz, 0, H);
    floor.addColorStop(0, '#c4f4ff');
    floor.addColorStop(1, RETRO.mauve);
    ctx.fillStyle = floor;
    ctx.fillRect(0, hz, W, H - hz);
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = Math.max(1, H * 0.0028);
    for (var i = -14; i <= 14; i++) {
      ctx.beginPath();
      ctx.moveTo(W / 2 + i * W * 0.022, hz);
      ctx.lineTo(W / 2 + i * W * 0.17, H);
      ctx.stroke();
    }
    var scroll = (t * 0.3) % 1;
    for (var k = 0; k < 12; k++) {
      var z = (k + scroll) / 12;
      var y = hz + (H - hz) * z * z;
      ctx.globalAlpha = Math.min(1, z * 2);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
    ctx.restore();
    var glow = ctx.createLinearGradient(0, hz - H * 0.05, 0, hz + H * 0.015);
    glow.addColorStop(0, 'rgba(255,255,255,0)');
    glow.addColorStop(0.75, 'rgba(255,255,255,0.85)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, hz - H * 0.05, W, H * 0.065);
  }

  // Le logo : chaque lettre prend une des cinq couleurs des boutons, cernée d'encre, avec un relief encre.
  function drawLogo(text, x, y, size) {
    ctx.save();
    ctx.font = '900 ' + Math.round(size) + 'px ' + DISPLAY;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    var depth = Math.max(3, Math.round(size * 0.09));
    var lw = Math.max(3, size * 0.08);
    var gap = size * 0.03;
    var cols = [RETRO.red, RETRO.orange, RETRO.yellow, RETRO.green, RETRO.blue];
    var widths = [];
    var total = 0;
    for (var i = 0; i < text.length; i++) {
      widths.push(ctx.measureText(text.charAt(i)).width);
      total += widths[i] + (i ? gap : 0);
    }
    var lx = x - total / 2;
    var xs = [];
    for (var j = 0; j < text.length; j++) {
      xs.push(lx);
      lx += widths[j] + gap;
    }
    ctx.lineWidth = lw;
    ctx.strokeStyle = RETRO.ink;
    ctx.fillStyle = RETRO.ink;
    for (var a = 0; a < text.length; a++) {
      ctx.strokeText(text.charAt(a), xs[a] + depth * 0.5, y + depth);
      for (var d = depth; d > 0; d--) ctx.fillText(text.charAt(a), xs[a] + d * 0.5, y + d);
    }
    for (var b = 0; b < text.length; b++) {
      ctx.strokeText(text.charAt(b), xs[b], y);
      ctx.fillStyle = cols[b % cols.length];
      ctx.fillText(text.charAt(b), xs[b], y);
    }
    ctx.restore();
  }

  // Une couleur de borne par application, comme sur la télécommande : [haut, bas] du dégradé.
  var APP_COLORS = {
    game: ['#ff8c8c', '#ff4a4a'],
    arcade: ['#ffbd73', '#ff9124'],
    view: ['#8fbcff', '#3d8bff'],
    ambiance: ['#86eaa8', '#2fd16a']
  };

  // Accueil : l'écran d'attente d'une borne. Chaque choix est une mini-borne colorée avec son écran animé.
  function drawHome(t) {
    drawRetroBackdrop(t);
    drawLogo('PROJECTION', W / 2, H * 0.12, Math.min(H * 0.09, W * 0.078));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = RETRO.text;
    ctx.font = '800 ' + Math.round(H * 0.028) + 'px ' + DISPLAY;
    var blink = Math.floor(t * 1.6) % 2 === 0;
    ctx.fillText((blink ? '▶ ' : '   ') + 'CHOISIS TON JEU', W / 2, H * 0.215);
    ctx.fillStyle = RETRO.dim;
    ctx.font = '600 ' + Math.round(H * 0.024) + 'px ' + BODY;
    ctx.fillText('Avec la manette : ◀ ▶ puis Tir (ou ← → puis OK)', W / 2, H * 0.258);
    homeCards().forEach(function (cd, i) {
      var on = i === homeSel;
      var lift = on ? cd.h * (0.025 + 0.02 * (Math.sin(t * 4) * 0.5 + 0.5)) : 0;
      var x = cd.x;
      var y = cd.y - lift;
      var w = cd.w;
      var h = cd.h;
      var bw = Math.max(3, h * 0.028);
      var r = h * 0.09;
      var col = APP_COLORS[cd.app.app] || APP_COLORS.view;
      // Ombre franche ; la carte choisie a un anneau jaune qui brille.
      roundRect(x, y + bw * 2.4 + lift, w, h, r);
      ctx.fillStyle = RETRO.ink;
      ctx.fill();
      if (on) {
        var ring = bw * 2.2;
        ctx.save();
        ctx.shadowColor = RETRO.yellow;
        ctx.shadowBlur = h * 0.18 * glowK();
        roundRect(x - ring, y - ring, w + ring * 2, h + ring * 2, r + ring);
        ctx.fillStyle = RETRO.yellow;
        ctx.fill();
        ctx.restore();
        roundRect(x - ring, y - ring, w + ring * 2, h + ring * 2, r + ring);
        ctx.lineWidth = bw;
        ctx.strokeStyle = RETRO.ink;
        ctx.stroke();
      }
      roundRect(x, y, w, h, r);
      var g = ctx.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, col[0]);
      g.addColorStop(0.45, col[1]);
      g.addColorStop(1, col[1]);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.lineWidth = bw;
      ctx.strokeStyle = RETRO.ink;
      ctx.stroke();
      // L'écran de la mini-borne reste sombre, pour que l'animation ressorte.
      var sx = x + w * 0.07;
      var sy = y + w * 0.07;
      var sw = w * 0.86;
      var sh = h * 0.54;
      roundRect(sx, sy, sw, sh, h * 0.06);
      ctx.fillStyle = RETRO.screen;
      ctx.fill();
      ctx.save();
      ctx.clip();
      var ix = sx + sw / 2;
      var iy = sy + sh / 2;
      if (cd.app.app === 'game') drawGameIcon(ix, iy, h * 0.4, t);
      else if (cd.app.app === 'arcade') drawArcadeIcon(ix, iy, h * 0.48, t);
      else if (cd.app.app === 'ambiance') drawAmbianceIcon(ix, iy, h * 0.48, t);
      else drawCubeIcon(ix, iy, h * 0.42, t);
      ctx.restore();
      roundRect(sx, sy, sw, sh, h * 0.06);
      ctx.lineWidth = bw;
      ctx.strokeStyle = RETRO.ink;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = RETRO.ink;
      ctx.font = '800 ' + Math.round(h * 0.1) + 'px ' + DISPLAY;
      ctx.fillText(cd.app.title.toUpperCase(), x + w / 2, y + h * 0.75);
      ctx.fillStyle = RETRO.text;
      ctx.font = '600 ' + Math.round(h * 0.068) + 'px ' + BODY;
      ctx.fillText(cd.app.sub, x + w / 2, y + h * 0.88);
    });
    // QR code de la télécommande, sur une plaque blanche en bas.
    if (qrImg.complete && qrImg.naturalWidth) {
      var q = Math.round(H * 0.15);
      var pad = Math.round(q * 0.07);
      var bw2 = Math.max(3, H * 0.004);
      var line1 = 'TÉLÉCOMMANDE';
      var line2 = 'Scanne avec ton téléphone';
      var line3 = qrUrl.textContent;
      ctx.font = '800 ' + Math.round(H * 0.03) + 'px ' + DISPLAY;
      var tw = ctx.measureText(line1).width;
      ctx.font = '600 ' + Math.round(H * 0.024) + 'px ' + BODY;
      tw = Math.max(tw, ctx.measureText(line2).width);
      ctx.font = Math.round(H * 0.022) + 'px ui-monospace, Consolas, monospace';
      tw = Math.max(tw, ctx.measureText(line3).width);
      var total = q + pad * 2 + q * 0.2 + tw;
      var gx = W / 2 - total / 2;
      var gy = H * 0.85 - q / 2;
      roundRect(gx - pad * 2, gy - pad * 2.5 + bw2 * 2, total + pad * 4, q + pad * 5, pad * 2);
      ctx.fillStyle = RETRO.ink;
      ctx.fill();
      roundRect(gx - pad * 2, gy - pad * 2.5, total + pad * 4, q + pad * 5, pad * 2);
      ctx.fillStyle = RETRO.white;
      ctx.fill();
      ctx.lineWidth = bw2;
      ctx.strokeStyle = RETRO.ink;
      ctx.stroke();
      roundRect(gx, gy - pad, q + pad * 2, q + pad * 2, pad);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.lineWidth = bw2 * 2;
      ctx.strokeStyle = RETRO.blue;
      ctx.stroke();
      ctx.drawImage(qrImg, gx + pad, gy, q, q);
      var tx = gx + q + pad * 2 + q * 0.2;
      ctx.textAlign = 'left';
      ctx.fillStyle = RETRO.ink;
      ctx.font = '800 ' + Math.round(H * 0.03) + 'px ' + DISPLAY;
      ctx.fillText(line1, tx, gy + q * 0.22);
      ctx.fillStyle = RETRO.dim;
      ctx.font = '600 ' + Math.round(H * 0.024) + 'px ' + BODY;
      ctx.fillText(line2, tx, gy + q * 0.5);
      ctx.fillStyle = RETRO.blueLo;
      ctx.font = Math.round(H * 0.022) + 'px ui-monospace, Consolas, monospace';
      ctx.fillText(line3, tx, gy + q * 0.78);
    }
  }

  function chooseApp(i) {
    homeSel = i;
    send({ t: 'app', app: HOME_APPS[i].app });
  }

  // ---------- jeu : score vers les manettes, manette branchée au projecteur ----------

  GAME.onHud = function (hud, events) {
    hudPlayers = hud && Array.isArray(hud.players) ? hud.players : [];
    send({ t: 'hud', hud: hud, events: events });
  };
  if (window.ARCADE) ARCADE.onHud = GAME.onHud;

  // Fin d'un petit jeu : le résultat part au serveur (records, parties jouées, points de la Soirée).
  // En Soirée, Tir sur l'écran de fin demande le jeu suivant.
  if (window.ARCADE) {
    ARCADE.onResult = function (res) {
      if (!res) return;
      send({ t: 'result', game: res.game, players: res.players, best: res.best, lost: !!res.lost, team: !!res.team });
    };
    ARCADE.onNext = function () {
      send({ t: 'partyNext' });
    };
  }

  // Manette (PS4 ou autre) reliée au projecteur ou au PC : croix directionnelle ou stick gauche,
  // croix ou rond pour sauter, carré, triangle ou gâchettes pour tirer, Options pour la pause.
  // Chaque manette branchée est un joueur à part.
  var padStartWas = false;
  var gamepadsSeen = {};
  function pollGamepad() {
    if (!navigator.getGamepads) return;
    var list;
    try { list = navigator.getGamepads(); } catch (err) { return; }
    var start = false;
    var seen = {};
    for (var i = 0; list && i < list.length; i++) {
      var gp = list[i];
      if (!gp || !gp.connected) continue;
      var b = gp.buttons;
      var ax = gp.axes || [];
      var on = function (k) { return !!b[k] && (b[k].pressed || b[k].value > 0.5); };
      var mask = 0;
      if (on(14) || ax[0] < -0.45) mask |= GAME.KEY.LEFT;
      if (on(15) || ax[0] > 0.45) mask |= GAME.KEY.RIGHT;
      // Haut et bas, comme le stick du téléphone (haut fait sauter dans les jeux où l'on saute).
      if (on(12) || ax[1] < -0.6) mask |= GAME.KEY.UP;
      if (on(13) || ax[1] > 0.6) mask |= GAME.KEY.DOWN;
      if (on(0) || on(1)) mask |= GAME.KEY.JUMP;
      if (on(2) || on(3) || on(5) || on(7)) mask |= GAME.KEY.FIRE;
      if (on(9)) start = true;
      var id = 'gp' + gp.index;
      seen[id] = true;
      setInput(id, mask);
    }
    Object.keys(gamepadsSeen).forEach(function (id) {
      if (!seen[id]) releaseInput(id); // manette débranchée
    });
    gamepadsSeen = seen;
    if (start && !padStartWas) {
      if (effMode() === 'arcade') ARCADE.command('pause');
      else GAME.command('pause');
    }
    padStartWas = start;
  }

  // Clavier en jeu : flèches pour courir, flèche du haut, espace ou OK pour sauter, flèche du bas pour
  // descendre d'une étagère, X pour tirer.
  var GAME_KEYS = {
    ArrowLeft: 1, ArrowRight: 2, ArrowUp: 16, ArrowDown: 32, ' ': 4, Enter: 4, x: 8, X: 8, Control: 8
  };
  var keysDown = 0;

  function gameKey(e, down) {
    var bit = GAME_KEYS[e.key];
    if (!bit) return false;
    keysDown = down ? keysDown | bit : keysDown & ~bit;
    GAME.setInput('keys', keysDown);
    return true;
  }

  document.addEventListener('keyup', function (e) {
    if (effMode() === 'game' && gameKey(e, false)) e.preventDefault();
    if (effMode() === 'arcade' && window.ARCADE && ARCADE.key(e.key, false)) e.preventDefault();
  });

  // ---------- clavier, souris, télécommande du projecteur ----------

  function fullscreen() {
    if (inApp) return;
    var el = document.documentElement;
    var req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (req && !(document.fullscreenElement || document.webkitFullscreenElement)) {
      try {
        var result = req.call(el);
        if (result && result.catch) result.catch(function () {});
      } catch (err) { /* plein écran refusé : on continue en fenêtre */ }
    }
  }

  document.addEventListener('keydown', function (e) {
    GAME.unlockAudio();
    wake();
    if (effMode() === 'home') {
      // Accueil : ← → pour choisir, OK (Entrée) pour lancer.
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        var n = HOME_APPS.length;
        homeSel = (homeSel + (e.key === 'ArrowLeft' ? n - 1 : 1)) % n;
        e.preventDefault();
        return;
      }
      if (e.key === 'Enter' || e.key === ' ') {
        chooseApp(homeSel);
        fullscreen();
        e.preventDefault();
        return;
      }
    }
    if (e.key === 'h' || e.key === 'H') {
      send({ t: 'app', app: 'home' });
      return;
    }
    if (effMode() === 'ambiance' && window.AMBI && (e.key === 'm' || e.key === 'M')) {
      AMBI.toggleLocalMic();
      return;
    }
    if (effMode() === 'arcade' && window.ARCADE) {
      if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') {
        ARCADE.command('pause');
        return;
      }
      if (e.key === 'r' || e.key === 'R') {
        ARCADE.command('restart');
        return;
      }
      if (ARCADE.key(e.key, true)) {
        e.preventDefault();
        return;
      }
    }
    if (effMode() === 'game') {
      if (gameKey(e, true)) {
        e.preventDefault();
        return;
      }
      if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') {
        GAME.command('pause');
        return;
      }
      if (e.key === 'r' || e.key === 'R') {
        GAME.command('restart');
        return;
      }
    }
    var step = (e.shiftKey ? 10 : 1);
    var handled = true;
    switch (e.key) {
      case 'ArrowLeft': send({ t: 'move', dx: -step / devW, dy: 0 }); break;
      case 'ArrowRight': send({ t: 'move', dx: step / devW, dy: 0 }); break;
      case 'ArrowUp': send({ t: 'move', dx: 0, dy: -step / devH }); break;
      case 'ArrowDown': send({ t: 'move', dx: 0, dy: step / devH }); break;
      case 'Tab': case 'n': case 'N': send({ t: 'next', dir: e.shiftKey ? -1 : 1 }); break;
      case 'p': case 'P': send({ t: 'next', dir: -1 }); break;
      case 'g': case 'G': if (state) send({ t: 'grid', on: !state.grid }); break;
      case 'd': case 'D':
        // D fait défiler les modes de la partie en cours.
        if (state && state.app !== 'home') {
          var order = state.app === 'game' ? ['edit', 'game'] : state.app === 'arcade' ? ['edit', 'arcade']
            : state.app === 'ambiance' ? ['edit', 'ambiance'] : ['edit', 'view', 'demo', '3d'];
          send({ t: 'mode', mode: order[(order.indexOf(state.mode) + 1) % order.length] });
        }
        break;
      case 'f': case 'F': case 'Enter': fullscreen(); break;
      default: handled = false;
    }
    if (handled) e.preventDefault();
  });

  // Position de la souris dans l'image (pixels CSS du canevas, comme W et H), même quand la « Marge au
  // bord de l'image » la rétrécit : getBoundingClientRect donne la place réelle du canevas à l'écran.
  function canvasPoint(e) {
    var r = canvas.getBoundingClientRect();
    return [
      r.width ? ((e.clientX - r.left) * W) / r.width : e.clientX,
      r.height ? ((e.clientY - r.top) * H) / r.height : e.clientY
    ];
  }

  // Souris sur l'écran : pointeur et tir dans les petits jeux (pour essayer sans téléphone).
  document.addEventListener('mousedown', function (e) {
    wake();
    if (effMode() === 'arcade' && window.ARCADE && e.button === 0) {
      var p = canvasPoint(e);
      ARCADE.mouse(p[0], p[1], true);
    }
  });
  document.addEventListener('mouseup', function (e) {
    if (effMode() === 'arcade' && window.ARCADE && e.button === 0) {
      var p = canvasPoint(e);
      ARCADE.mouse(p[0], p[1], false);
    }
  });
  document.addEventListener('mousemove', function (e) {
    if (effMode() === 'arcade' && window.ARCADE) {
      var p = canvasPoint(e);
      ARCADE.mouse(p[0], p[1], null);
    }
  });

  document.addEventListener('click', function (e) {
    GAME.unlockAudio();
    fullscreen();
    if (effMode() !== 'home') return;
    var p = canvasPoint(e);
    homeCards().forEach(function (cd, i) {
      if (p[0] >= cd.x && p[0] <= cd.x + cd.w && p[1] >= cd.y && p[1] <= cd.y + cd.h) chooseApp(i);
    });
  });

  var idleTimer = null;
  document.addEventListener('mousemove', function () {
    document.body.className = '';
    clearTimeout(idleTimer);
    idleTimer = setTimeout(function () { document.body.className = 'idle'; }, 2000);
  });

  window.addEventListener('resize', resize);
  resize();
  setupQr();
  connect();
  requestAnimationFrame(frame);
})();
