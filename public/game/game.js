// Jeu de plateforme projeté sur la pièce : le monde est fait des formes calées,
// le reste de l'image devient un ciel. Dessin, personnages, pièces, ennemis et sons.
// Écrit en ES5 pour les vieux navigateurs Android.
(function (root) {
  'use strict';
  // Réglages généraux (reglages.js) : flashs adoucis, clignotements ralentis, tremblements coupés.
  var FX = root.REGLAGES || { live: { calm: false, shake: true }, flash: function (a) { return a; }, hz: function (f) { return f; }, shake: function (v) { return v; } };

  // « Taille du texte sur le mur » des réglages généraux : 1, 1,25 ou 1,5.
  function textScale() {
    var R = root.REGLAGES;
    var s = R && R.textScale ? R.textScale() : 1;
    return typeof s === 'number' && s > 0 ? s : 1;
  }

  // « Qualité graphique » des réglages généraux. parts : part des particules gardées ; max : nombre de
  // particules à l'écran au plus (0 : sans limite) ; glow : force des halos (0 : aucun halo).
  // « haute » est le jeu d'origine.
  var QUALITY = {
    basse: { parts: 0.35, max: 210, glow: 0 },
    moyenne: { parts: 0.65, max: 390, glow: 0.5 },
    haute: { parts: 1, max: 0, glow: 1 }
  };
  function quality() {
    var R = root.REGLAGES;
    return QUALITY[R && R.quality ? R.quality() : 'haute'] || QUALITY.haute;
  }

  // Nombre de particules d'une gerbe, selon la qualité graphique.
  function many(n) {
    var f = quality().parts;
    return f >= 1 ? n : Math.round(n * f);
  }

  // Rayon d'un halo autour d'un objet (de inner, le bord de l'objet, à outer) : entier en qualité haute,
  // qui dépasse moitié moins en qualité moyenne. 0 en qualité basse : pas de halo du tout.
  function glowR(inner, outer) {
    var g = quality().glow;
    if (g >= 1) return outer;
    return g > 0 ? inner + (outer - inner) * g : 0;
  }

  var WORLD = root.WORLD;
  var KEY = { LEFT: 1, RIGHT: 2, JUMP: 4, FIRE: 8, UP: 16, DOWN: 32 };

  // Réglages, en unités (u = taille du héros) et en secondes.
  var RUN = 5.2;
  var JUMP_V = 13.4; // environ 2,8 u de haut
  var COYOTE = 0.1; // on peut encore sauter un instant après avoir quitté un bord
  var BUFFER = 0.13; // un saut demandé juste avant d'atterrir part à l'atterrissage
  var START_LIVES = 3;
  var MAX_LIVES = 5;
  var STEP = 1 / 120;
  var MAX_PLAYERS = 4;
  // Couleur de chaque joueur : repère au-dessus de la tête, cœurs du tableau des scores, manette.
  var PLAYER_COLORS = ['#ffd23f', '#ff5a5f', '#4da3ff', '#5ee07a'];

  // ---------- images ----------

  var atlas = {};
  var img = {};
  var G; // état du jeu, défini plus bas

  (function loadAssets() {
    var xhr = new XMLHttpRequest();
    xhr.open('GET', 'game/assets/atlas.json');
    xhr.onload = function () {
      try { atlas = JSON.parse(xhr.responseText); } catch (e) { return; }
      Object.keys(atlas).forEach(function (name) {
        var im = new Image();
        im.onload = function () {
          im.ok = true;
          if (G) G.paintedKey = ''; // le décor se redessine avec la nouvelle image
        };
        im.src = 'game/assets/' + atlas[name].file;
        img[name] = im;
      });
    };
    xhr.send();
  })();

  function has(name) {
    return !!(img[name] && img[name].ok);
  }

  // Le chevalier teinté à la couleur du joueur (le joueur 1 garde le chevalier blanc).
  function heroSheet(n) {
    if (n <= 1 || !has('hero')) return 'hero';
    var name = 'hero' + n;
    if (img[name] && img[name].src0 === img.hero.src) return name;
    var src = img.hero;
    var cv = document.createElement('canvas');
    cv.width = src.naturalWidth || src.width;
    cv.height = src.naturalHeight || src.height;
    var c = cv.getContext('2d');
    c.drawImage(src, 0, 0);
    c.globalCompositeOperation = 'multiply';
    if (c.globalCompositeOperation !== 'multiply') {
      // Vieux navigateur : simple voile de couleur sur le dessin.
      c.globalCompositeOperation = 'source-atop';
      c.globalAlpha = 0.45;
    }
    c.fillStyle = PLAYER_COLORS[n - 1];
    c.fillRect(0, 0, cv.width, cv.height);
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'destination-in';
    c.drawImage(src, 0, 0);
    cv.ok = true;
    cv.src0 = src.src;
    atlas[name] = atlas.hero;
    img[name] = cv;
    return name;
  }

  // ---------- sons ----------
  // Fichiers de /game/sounds listés dans sounds.json ; à défaut, des sons synthétisés.

  var Sound = (function () {
    var ctx = null;
    var master = null;
    var buffers = {};
    var opts = {};
    var loading = {};
    var musicNode = null; // { src, gain, name }
    var ambNode = null;
    var musicName = 'music'; // musique du moment de la journée
    var ambName = null; // ambiance du moment (oiseaux, cigales, grillons…)
    // Pistes allumées (volume au-dessus de 0), d'après les réglages généraux (reglages.js).
    var prefs = { sfx: true, music: true, voice: true, amb: true };
    var wantMusic = false; // vrai pendant la partie
    var wantBg = false; // vrai pendant les petits jeux : la musique de fond seule, sans l'ambiance
    var lastTrack = null; // musique de fond choisie dans les réglages, au dernier passage
    // Une piste par sorte de son, chacune avec son volume : musique, bruitages, voix, ambiance
    // (sons du moment de la journée, pluie, vent, feu). Toutes passent par le volume général.
    var MASTER = 0.7; // volume général d'origine
    var bus = {};
    var levels = { master: 1, music: 1, sfx: 1, voice: 1, amb: 1 };
    var held = false; // partie en pause : tout le son est suspendu

    function init() {
      if (ctx) return;
      var AC = root.AudioContext || root.webkitAudioContext;
      if (!AC) return;
      try { ctx = new AC(); } catch (e) { return; }
      master = ctx.createGain();
      master.gain.value = MASTER * levels.master;
      master.connect(ctx.destination);
      ['music', 'sfx', 'voice', 'amb'].forEach(function (k) {
        bus[k] = ctx.createGain();
        bus[k].gain.value = levels[k];
        bus[k].connect(master);
      });
      var xhr = new XMLHttpRequest();
      xhr.open('GET', 'game/sounds/sounds.json');
      xhr.onload = function () {
        var list;
        try { list = JSON.parse(xhr.responseText); } catch (e) { return; }
        Object.keys(list).forEach(function (name) {
          // Chaque entrée est un nom de fichier, ou { file, vol, start, end, loopEnd, lazy }.
          // « lazy » : chargé seulement quand on en a besoin (musiques et ambiances des autres moments).
          var o = typeof list[name] === 'string' ? { file: list[name] } : list[name];
          if (!o || !o.file) return;
          opts[name] = o;
          if (!o.lazy) load(name, o.file);
        });
        updateMusic();
      };
      xhr.send();
      loadVoices();
    }

    // ---------- la voix off ----------
    // Les phrases du présentateur : voix/voix.json (nom → fichier), fichiers générés avec Gemini par
    // scripts/voix.js. Une seule phrase à la fois ; la musique et l'ambiance baissent pendant qu'elle parle.
    var voiceBufs = {};
    var voiceNode = null;
    // Le texte de chaque phrase, pour les sous-titres, et la phrase sous-titrée en ce moment.
    var voiceText = {};
    var caption = { text: '', from: 0, until: 0 };

    function loadVoices() {
      var xhr = new XMLHttpRequest();
      xhr.open('GET', 'voix/voix.json');
      xhr.onload = function () {
        var list;
        try { list = JSON.parse(xhr.responseText); } catch (e) { return; }
        Object.keys(list || {}).forEach(function (name) {
          var file = typeof list[name] === 'string' ? list[name] : list[name] && list[name].file;
          if (list[name] && typeof list[name].text === 'string') voiceText[name] = list[name].text;
          if (file) loadVoice(name, file);
        });
      };
      xhr.send();
    }

    function loadVoice(name, file) {
      var xhr = new XMLHttpRequest();
      xhr.open('GET', 'voix/' + encodeURIComponent(file));
      xhr.responseType = 'arraybuffer';
      xhr.onload = function () {
        if (xhr.status !== 200) return;
        ctx.decodeAudioData(xhr.response, function (buf) { voiceBufs[name] = buf; }, function () {});
      };
      xhr.send();
    }

    // Dit une phrase (après delay secondes) ; faux si elle n'est pas là ou si la voix est coupée.
    // Son sous-titre s'affiche même quand la voix est coupée (s'il est demandé dans les réglages).
    function voice(name, delay) {
      var buf = voiceBufs[name];
      if (voiceText[name]) {
        var now = Date.now();
        var from = now + (delay || 0) * 1000;
        caption = { text: voiceText[name], from: from, until: from + ((buf ? buf.duration : 1.6) + 0.8) * 1000 };
      }
      if (!prefs.voice || !running() || !buf) return false;
      var t0 = ctx.currentTime + (delay || 0);
      if (voiceNode) {
        try { voiceNode.stop(t0); } catch (e) { /* déjà finie */ }
      }
      var src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(bus.voice);
      src.start(t0);
      voiceNode = src;
      [musicNode, ambNode].forEach(function (n) {
        if (!n) return;
        var g = n.gain.gain;
        g.cancelScheduledValues(t0);
        g.setTargetAtTime(n.vol * 0.3, t0, 0.08);
        g.setTargetAtTime(n.vol, t0 + buf.duration + 0.15, 0.35);
      });
      return true;
    }

    function need(name) {
      if (!ctx || !name || buffers[name] || loading[name] || !opts[name]) return;
      load(name, opts[name].file);
    }

    function load(name, file) {
      loading[name] = true;
      var xhr = new XMLHttpRequest();
      xhr.open('GET', 'game/sounds/' + encodeURIComponent(file));
      xhr.responseType = 'arraybuffer';
      xhr.onload = function () {
        if (xhr.status !== 200) return;
        ctx.decodeAudioData(xhr.response, function (buf) {
          buffers[name] = buf;
          updateMusic();
        }, function () {});
      };
      xhr.send();
    }

    function running() {
      return !!ctx && ctx.state === 'running';
    }

    function unlock() {
      init();
      if (ctx && ctx.state === 'suspended' && !held) {
        try {
          var p = ctx.resume();
          if (p && p.then) p.then(updateMusic, function () {});
        } catch (e) { /* refusé sans geste de l'utilisateur */ }
      }
      updateMusic();
    }

    function env(gainNode, t0, vol, dur) {
      gainNode.gain.setValueAtTime(0.0001, t0);
      gainNode.gain.exponentialRampToValueAtTime(vol, t0 + 0.008);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    }

    function tone(type, f0, f1, dur, vol, delay) {
      var t0 = ctx.currentTime + (delay || 0);
      var o = ctx.createOscillator();
      var g = ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f0, t0);
      if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
      env(g, t0, vol, dur);
      o.connect(g);
      g.connect(bus.sfx);
      o.start(t0);
      o.stop(t0 + dur + 0.02);
    }

    function noise(dur, vol, freq, delay) {
      var t0 = ctx.currentTime + (delay || 0);
      var len = Math.floor(ctx.sampleRate * dur);
      var buf = ctx.createBuffer(1, len, ctx.sampleRate);
      var d = buf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      var src = ctx.createBufferSource();
      src.buffer = buf;
      var f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = freq;
      var g = ctx.createGain();
      env(g, t0, vol, dur);
      src.connect(f);
      f.connect(g);
      g.connect(bus.sfx);
      src.start(t0);
    }

    var SYNTH = {
      jump: function () { tone('square', 240, 560, 0.16, 0.09); },
      coin: function () { tone('triangle', 1400, 1400, 0.07, 0.16); tone('triangle', 2100, 2100, 0.2, 0.13, 0.06); },
      stomp: function () { noise(0.12, 0.3, 900); tone('sine', 190, 55, 0.18, 0.32); },
      hurt: function () { tone('sawtooth', 460, 120, 0.38, 0.12); },
      shoot: function () { tone('square', 1300, 320, 0.12, 0.06); },
      splash: function () { noise(0.45, 0.28, 1600); },
      oneup: function () { [660, 880, 1320].forEach(function (f, i) { tone('triangle', f, f, 0.14, 0.14, i * 0.09); }); },
      win: function () {
        [523, 659, 784, 1047].forEach(function (f, i) { tone('triangle', f, f, 0.16, 0.16, i * 0.12); });
        tone('triangle', 1047, 1047, 0.6, 0.12, 0.5);
      },
      lose: function () { [392, 330, 262, 196].forEach(function (f, i) { tone('sawtooth', f, f * 0.98, 0.22, 0.08, i * 0.2); }); },
      boing: function () { tone('sine', 160, 620, 0.22, 0.22); tone('triangle', 320, 900, 0.14, 0.06, 0.03); },
      warp: function () { tone('sine', 300, 1500, 0.28, 0.13); tone('triangle', 1500, 400, 0.3, 0.08, 0.2); },
      burn: function () { noise(0.5, 0.32, 3200); tone('sawtooth', 220, 70, 0.4, 0.1); },
      chime: function () { [988, 1319, 1760].forEach(function (f, i) { tone('sine', f, f, 0.35, 0.12, i * 0.07); }); },
      key: function () { [1568, 2093].forEach(function (f, i) { tone('triangle', f, f, 0.16, 0.13, i * 0.08); }); },
      chest: function () { [523, 659, 784, 1047, 1319].forEach(function (f, i) { tone('triangle', f, f, 0.18, 0.13, i * 0.07); }); },
      crumble: function () { noise(0.35, 0.25, 700); },
      secret: function () { [784, 988, 1175, 1568].forEach(function (f, i) { tone('sine', f, f * 1.01, 0.2, 0.12, i * 0.1); }); },
      roar: function () { tone('sawtooth', 110, 55, 0.9, 0.18); noise(0.8, 0.22, 500); },
      slam: function () { noise(0.4, 0.45, 400); tone('sine', 90, 35, 0.45, 0.4); },
      fire: function () { noise(0.25, 0.18, 2200); tone('sawtooth', 500, 160, 0.25, 0.05); },
      tick: function () { tone('square', 1200, 1200, 0.04, 0.05); },
      tag: function () { tone('square', 660, 330, 0.18, 0.1); tone('square', 990, 990, 0.08, 0.06, 0.1); },
      zap: function () { tone('sawtooth', 900, 200, 0.2, 0.08); },
      pop: function () { tone('sine', 700, 1400, 0.08, 0.14); },
      bad: function () { tone('square', 200, 120, 0.3, 0.12); },
      ghost: function () { tone('sine', 520, 380, 0.6, 0.07); tone('sine', 530, 390, 0.6, 0.05, 0.05); }
    };

    // Bruits qui durent (pluie, vent, feu) : du bruit filtré qui tourne en boucle.
    var loops = {};
    function setLoop(name, vol, freq, filterType) {
      if (!ctx) return;
      var want = vol > 0.001 && prefs.amb && wantLoops && running();
      var L = loops[name];
      if (!want) {
        if (L) {
          fadeOut(L);
          delete loops[name];
        }
        return;
      }
      if (!L) {
        var len = Math.floor(ctx.sampleRate * 2);
        var buf = ctx.createBuffer(1, len, ctx.sampleRate);
        var d = buf.getChannelData(0);
        var last = 0;
        for (var i = 0; i < len; i++) {
          // Bruit un peu adouci : moins strident que du bruit blanc pur.
          last = last * 0.6 + (Math.random() * 2 - 1) * 0.4;
          d[i] = last * 2;
        }
        var src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        var f = ctx.createBiquadFilter();
        f.type = filterType || 'lowpass';
        f.frequency.value = freq;
        var g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, ctx.currentTime);
        g.gain.linearRampToValueAtTime(vol, ctx.currentTime + 1);
        src.connect(f);
        f.connect(g);
        g.connect(bus.amb);
        src.start();
        loops[name] = { src: src, gain: g, filter: f, name: name };
        return;
      }
      L.gain.gain.setTargetAtTime(vol, ctx.currentTime, 0.25);
      L.filter.frequency.setTargetAtTime(freq, ctx.currentTime, 0.25);
    }
    var wantLoops = false;

    function play(name) {
      if (!prefs.sfx || !running()) return;
      if (buffers[name]) {
        var buf = buffers[name];
        var o = opts[name] || {};
        var vol = typeof o.vol === 'number' ? o.vol : 0.9;
        var start = Math.max(0, Math.min(buf.duration, o.start || 0));
        var end = o.end > start ? Math.min(buf.duration, o.end) : buf.duration;
        var t0 = ctx.currentTime;
        var src = ctx.createBufferSource();
        src.buffer = buf;
        var g = ctx.createGain();
        g.gain.setValueAtTime(vol, t0);
        if (end < buf.duration) {
          // Fondu court avant la coupe, pour éviter un clic.
          var fade = Math.min(0.04, (end - start) / 3);
          g.gain.setValueAtTime(vol, t0 + (end - start) - fade);
          g.gain.linearRampToValueAtTime(0.0001, t0 + (end - start));
        }
        src.connect(g);
        g.connect(bus.sfx);
        src.start(t0, start, end - start);
        return;
      }
      need(name); // son chargé à la demande : il jouera la prochaine fois
      if (SYNTH[name]) SYNTH[name]();
    }

    // Une boucle (musique ou ambiance) qui arrive en fondu, sur sa piste (track : 'music' ou 'amb').
    function loopNode(name, defVol, track) {
      var o = opts[name] || {};
      var buf = buffers[name];
      var src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      if (o.loopEnd > 0 && o.loopEnd < buf.duration) {
        src.loopStart = o.loopStart > 0 && o.loopStart < o.loopEnd ? o.loopStart : 0;
        src.loopEnd = o.loopEnd;
      }
      var g = ctx.createGain();
      var vol = typeof o.vol === 'number' ? o.vol : defVol;
      var t = ctx.currentTime;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + 1.2);
      src.connect(g);
      g.connect(bus[track]);
      src.start();
      return { src: src, gain: g, name: name, vol: vol };
    }

    function fadeOut(node) {
      try {
        var t = ctx.currentTime;
        node.gain.gain.cancelScheduledValues(t);
        node.gain.gain.setValueAtTime(node.gain.gain.value, t);
        node.gain.gain.linearRampToValueAtTime(0.0001, t + 1.2);
        node.src.stop(t + 1.3);
      } catch (e) { /* déjà arrêtée */ }
    }

    // La musique à jouer : celle du moment de la journée, ou celle choisie dans les réglages
    // (« Musique de fond »), ou aucune quand elle est désactivée (null).
    function currentMusic() {
      var R = root.REGLAGES;
      return R && R.musicFor ? R.musicFor(R.live, musicName) : musicName;
    }

    function updateMusic() {
      if (!ctx) return;
      var name = currentMusic();
      // La musique joue pendant la partie, et aussi pendant les petits jeux (wantBg).
      var want = (wantMusic || wantBg) && prefs.music && !!name;
      if (want) need(name);
      var on = want && running() && !!buffers[name];
      if (musicNode && (!on || musicNode.name !== name)) {
        fadeOut(musicNode);
        musicNode = null;
      }
      if (on && !musicNode) musicNode = loopNode(name, 0.3, 'music');
      // L'ambiance du moment (oiseaux, cigales, grillons…) a sa propre piste.
      var amb = wantMusic && prefs.amb ? ambName : null;
      if (amb) need(amb);
      var ambOn = !!amb && running() && !!buffers[amb];
      if (ambNode && (!ambOn || ambNode.name !== amb)) {
        fadeOut(ambNode);
        ambNode = null;
      }
      if (ambOn && !ambNode) ambNode = loopNode(amb, 0.25, 'amb');
    }

    return {
      unlock: unlock,
      play: play,
      voice: voice,
      // Le son ne part qu'après un geste sur cette page (clic ou touche) : règle des navigateurs.
      blocked: function () { return !running(); },
      music: function (on) {
        wantMusic = on;
        wantLoops = on;
        if (!on) Object.keys(loops).forEach(function (k) { setLoop(k, 0); });
        updateMusic();
      },
      // Bruit continu (pluie, vent, feu…) : volume 0 pour l'arrêter.
      loop: function (name, vol, freq, filterType) {
        setLoop(name, vol, freq, filterType);
      },
      // Pour les petits jeux et les ambiances : sons sans la musique du jeu de plateforme.
      loopsOn: function (on) {
        wantLoops = on;
        if (!on) Object.keys(loops).forEach(function (k) { setLoop(k, 0); });
      },
      // Musique de fond seule (sans l'ambiance du moment), pour les petits jeux.
      background: function (on) {
        wantBg = !!on;
        updateMusic();
      },
      tone: function (type, f0, f1, dur, vol, delay) {
        if (prefs.sfx && running()) tone(type, f0, f1, dur, vol, delay);
      },
      noise: function (dur, vol, freq, delay) {
        if (prefs.sfx && running()) noise(dur, vol, freq, delay);
      },
      // Volumes des réglages généraux (reglages.js) : { vol: { master, music, sfx, voice, amb } }, de 0 à 10.
      setVolumes: function (settings) {
        var R = root.REGLAGES;
        if (!R) return;
        var changed = false;
        ['master', 'music', 'sfx', 'voice', 'amb'].forEach(function (k) {
          var v = R.gain(settings, k);
          if (v !== levels[k]) changed = true;
          levels[k] = v;
        });
        // Autre musique de fond choisie (ou désactivée) : on change de musique en fondu.
        var track = settings && settings.track;
        if (track !== lastTrack) {
          lastTrack = track;
          changed = true;
        }
        if (!changed) return;
        prefs.music = levels.master > 0 && levels.music > 0;
        prefs.sfx = levels.master > 0 && levels.sfx > 0;
        prefs.voice = levels.master > 0 && levels.voice > 0;
        prefs.amb = levels.master > 0 && levels.amb > 0;
        if (ctx) {
          var t = ctx.currentTime;
          master.gain.setTargetAtTime(MASTER * levels.master, t, 0.05);
          Object.keys(bus).forEach(function (k) { bus[k].gain.setTargetAtTime(levels[k], t, 0.05); });
          if (!prefs.amb) Object.keys(loops).forEach(function (k) { setLoop(k, 0); });
          if (!prefs.voice && voiceNode) {
            try { voiceNode.stop(); } catch (e) { /* déjà finie */ }
          }
        }
        updateMusic();
      },
      // Pause : tout le son s'arrête net (musique, ambiance, pluie…) et repart d'où il en était.
      hold: function (on) {
        on = !!on;
        if (on === held) return;
        held = on;
        if (!ctx) return;
        try {
          var p = on ? ctx.suspend() : ctx.resume();
          if (!on && p && p.then) p.then(updateMusic, function () {});
        } catch (e) { /* le navigateur refuse : sans importance */ }
      },
      // Sous-titre de la phrase que dit la voix en ce moment ('' s'il n'y en a pas).
      caption: function () {
        var now = Date.now();
        return now >= caption.from && now < caption.until ? caption.text : '';
      },
      // Musique et ambiance du moment de la journée ; elles changent en fondu.
      setTheme: function (music, amb) {
        musicName = music || 'music';
        ambName = amb || null;
        updateMusic();
      }
    };
  })();

  // ---------- moments de la journée ----------
  // Chaque moment a son ciel, son soleil ou sa lune, ses nuages, la couleur du terrain et de l'eau,
  // ses petites bêtes (oiseaux, lucioles), sa musique et son ambiance sonore.

  var TIME_ORDER = ['day', 'afternoon', 'sunset', 'night'];
  var TIMES = {
    day: {
      label: 'Jour',
      sky: [[0, '#3aa6f2'], [0.6, '#8fd2fb'], [1, '#d4f0ff']],
      sun: { x: 0.86, y: 0.15, r: 0.55, color: '#fff6cf', glow: '255,245,200' },
      hills: ['rgba(140,200,190,0.35)', 'rgba(120,190,160,0.32)'],
      cloud: '#ffffff', cloudShade: 'rgba(150,186,222,0.6)', cloudAlpha: 1,
      tint: null, water: ['rgba(90,185,255,0.95)', 'rgba(25,100,205,0.95)', '#d4f0ff'],
      birds: true, stars: 0, flies: 0, light: 0,
      music: 'music', amb: 'amb_day'
    },
    afternoon: {
      label: 'Après-midi',
      sky: [[0, '#2f8fe0'], [0.5, '#93cbf0'], [0.82, '#f3e0b2'], [1, '#ffd796']],
      sun: { x: 0.6, y: 0.3, r: 0.62, color: '#fff0b8', glow: '255,222,150' },
      hills: ['rgba(176,190,138,0.42)', 'rgba(150,172,104,0.4)'],
      cloud: '#fffaf0', cloudShade: 'rgba(214,176,132,0.55)', cloudAlpha: 1,
      tint: 'rgba(255,180,80,0.1)', water: ['rgba(98,178,238,0.95)', 'rgba(36,100,186,0.95)', '#f6ecd2'],
      birds: true, stars: 0, flies: 0, light: 0,
      music: 'music', amb: 'amb_afternoon'
    },
    sunset: {
      label: 'Fin de journée',
      sky: [[0, '#2a2d6e'], [0.36, '#7a4a9a'], [0.64, '#ec7868'], [0.85, '#ffb067'], [1, '#ffd98e']],
      sun: { x: 0.2, y: 0.8, r: 1.0, color: '#ffd07c', glow: '255,140,70' },
      hills: ['rgba(120,62,112,0.55)', 'rgba(84,40,92,0.62)'],
      cloud: '#ffc6b0', cloudShade: 'rgba(168,78,128,0.65)', cloudAlpha: 0.92,
      tint: 'rgba(255,96,56,0.2)', water: ['rgba(238,140,122,0.92)', 'rgba(86,58,140,0.95)', '#ffd4b4'],
      birds: true, stars: 0.35, flies: 6, light: 0.4,
      music: 'music_night', amb: 'amb_sunset'
    },
    night: {
      label: 'Nuit',
      sky: [[0, '#03081c'], [0.55, '#0d1b45'], [1, '#1d3268']],
      moon: { x: 0.8, y: 0.17, r: 0.6 },
      hills: ['rgba(32,48,98,0.78)', 'rgba(18,30,70,0.85)'],
      cloud: '#5d6a96', cloudShade: 'rgba(20,30,70,0.6)', cloudAlpha: 0.5,
      tint: 'rgba(8,16,56,0.5)', water: ['rgba(40,82,152,0.95)', 'rgba(10,25,70,0.95)', '#a8bfff'],
      birds: false, stars: 1, flies: 16, light: 1,
      music: 'music_night', amb: 'amb_night', owl: true
    }
  };

  // « Auto » : le moment change à chaque niveau, du jour à la nuit, puis recommence.
  function timeName() {
    var t = G.settings.time;
    return TIMES[t] ? t : TIME_ORDER[(Math.max(1, G.level) - 1) % TIME_ORDER.length];
  }

  function theme() {
    return TIMES[G.timeName] || TIMES.day;
  }

  function applyTime() {
    var name = timeName();
    if (name === G.timeName) return;
    G.timeName = name;
    G.skyKey = '';
    if (G.world) makeCloudSprites();
    Sound.setTheme(theme().music, theme().amb);
  }

  // ---------- état ----------

  // Un seul monde. Avec des cadres de jeu, ce sont des façades de ce même monde : il est dessiné
  // à plat sur une bande (les cadres côte à côte), puis posé sur chaque cadre avec sa perspective.
  G = {
    stateRef: null,
    W: 0, // taille du monde : l'écran entier, ou la bande des cadres
    H: 0,
    sw: 0, // taille de l'écran
    sh: 0,
    dpr: 1,
    frame: null, // cadres de jeu (game/frame.js), ou null : le jeu occupe tout l'écran
    view: null, // canvas où le jeu est dessiné à plat avant d'être posé sur les cadres
    viewCtx: null,
    settings: WORLD.cleanSettings(null),
    intro: 0, // secondes d'explication qui restent avant de jouer
    introMax: 0,
    world: null,
    geoKey: '',
    decoKey: '',
    paintedKey: '',
    terrain: null,
    sky: null,
    skyKey: '',
    clouds: [],
    cloudSprites: [],
    birds: [],
    stars: [],
    flies: [],
    owlT: 12,
    timeName: '',
    level: 1,
    score: 0,
    coins: 0,
    // Joueurs, de 1 à 4 : { n, src, hero, lives, out }. src est la manette qui le commande
    // (téléphone, manette branchée, clavier) ; null tant que personne n'a appuyé sur un bouton.
    players: [],
    toasts: [],
    status: 'empty', // ready, play, win, over, pause, empty
    paused: false,
    timer: 0,
    fwTimer: 0,
    start: null,
    goal: null,
    wolves: [],
    eagles: [],
    coinList: [],
    hearts: [],
    orbs: [],
    booms: [],
    parts: [],
    doors: [], // passages : { x, y, to, pair, secret, found }
    checkpoints: [], // points de reprise : { x, y, on }
    respawn: null, // dernier point de reprise touché
    key: null, // clé du coffre : { x, y, got }
    chest: null, // coffre : { x, y, open }
    hasKey: false,
    fragiles: [], // planches fragiles du monde (pièces du terrain)
    wind: 0, // vent en unités par seconde (game/weather.js)
    versus: false, // vrai dans les modes où les joueurs s'affrontent (game/versus.js)
    t: 0,
    hudKey: '',
    hudAt: 0
  };

  // ---------- modules du jeu ----------
  // Météo, boss, modes contre les amis, maître du jeu et voyage en 3D vivent dans leurs propres
  // fichiers (game/*.js). Chacun s'ajoute avec GAME.addPart et reçoit les moments clés du jeu.

  var mods = [];

  function call(name, a, b, c) {
    for (var i = 0; i < mods.length; i++) if (mods[i][name]) mods[i][name](a, b, c);
  }

  // Vrai dès qu'un module répond vrai (il prend la main sur ce moment du jeu).
  function ask(name, a, b) {
    for (var i = 0; i < mods.length; i++) if (mods[i][name] && mods[i][name](a, b)) return true;
    return false;
  }

  // ---------- réglages de la partie (télécommande) ----------

  // Ce que change la difficulté choisie (world.js).
  function diff() {
    return WORLD.difficulty(G.settings.diff);
  }

  // Cœurs de chaque joueur au départ (et au retour après un KO), et le plus qu'on peut en avoir.
  function startLives() {
    return G.settings.lives || START_LIVES;
  }
  function maxLives() {
    return Math.max(MAX_LIVES, startLives());
  }

  // Fin de la partie choisie : gagnée après ce niveau (0 : sans fin).
  function lastLevel() {
    var n = G.settings.levels;
    return n > 0 && G.level >= n;
  }

  // « Reprendre au dernier niveau » : le niveau atteint la dernière fois, gardé dans le navigateur du
  // projecteur, pour chaque profil.
  function levelKey() {
    return 'pg-niveau:' + ((G.stateRef && G.stateRef.profile) || '');
  }
  function savedLevel() {
    var n = 1;
    try { n = parseInt(root.localStorage.getItem(levelKey()), 10); } catch (e) { /* pas de stockage */ }
    return n > 1 && n < 1000 ? n : 1;
  }
  function saveLevel(n) {
    try {
      if (n > 1) root.localStorage.setItem(levelKey(), String(n));
      else root.localStorage.removeItem(levelKey());
    } catch (e) { /* stockage plein ou interdit */ }
  }

  // ---------- manettes et joueurs ----------
  // Chaque source (un téléphone, une manette branchée, le clavier) envoie ses boutons. Une source
  // qui appuie sur un bouton sans avoir de héros rejoint la partie, jusqu'à 4 joueurs.

  var input = { sources: {}, latch: {} };

  function setInput(src, mask) {
    src = String(src);
    mask = mask & 63;
    // Stick vers le haut : on saute, comme avec Saut (et la croix d'une manette USB).
    if (mask & KEY.UP) mask |= KEY.JUMP;
    var old = input.sources[src] || 0;
    input.sources[src] = mask;
    // Un appui bref (appuyé puis relâché entre deux images) compte quand même.
    input.latch[src] = (input.latch[src] || 0) | (mask & ~old);
  }

  function maskOf(p) {
    return p.src ? input.sources[p.src] || 0 : 0;
  }

  function playerOf(src) {
    for (var i = 0; i < G.players.length; i++) if (G.players[i].src === src) return G.players[i];
    return null;
  }

  // Joueurs qui ont un héros en jeu.
  function live() {
    return G.players.filter(function (p) { return !!p.hero; });
  }

  function heroAlive(h) {
    return !!h && G.players.some(function (p) { return p.hero === h; });
  }

  function addPlayer(src) {
    var used = G.players.map(function (p) { return p.n; });
    var n = 1;
    while (used.indexOf(n) >= 0) n++;
    var p = { n: n, src: src, hero: null, lives: startLives(), out: false };
    G.players.push(p);
    G.players.sort(function (a, b) { return a.n - b.n; });
    return p;
  }

  // Une manette partie (téléphone fermé, manette débranchée) : son joueur quitte la partie.
  function release(src) {
    src = String(src);
    delete input.sources[src];
    delete input.latch[src];
    var p = playerOf(src);
    if (!p) return;
    if (G.players.length > 1) {
      if (p.hero && G.world) dust(p.hero.x, p.hero.y, 8);
      G.players.splice(G.players.indexOf(p), 1);
      checkAllOut();
    } else {
      p.src = null; // le dernier héros reste, en attendant qu'une manette le reprenne
    }
  }

  // Nouvelles manettes : la première reprend le héros sans manette, les suivantes rejoignent la
  // partie en cours. L'appui qui fait rejoindre ne compte pas comme un saut.
  function joinNew(pressed) {
    Object.keys(pressed).forEach(function (src) {
      // Les appuis des joueurs déjà là (et du maître du jeu) restent : saut, tir, rejouer.
      if (!pressed[src] || playerOf(src) || src === G.gmSrc) return;
      joinOne(src);
      delete pressed[src];
    });
  }

  // Une manette devient un joueur : elle reprend le héros sans manette, sinon elle rejoint la partie.
  function joinOne(src) {
    if (playerOf(src) || src === G.gmSrc) return;
    var free = null;
    for (var i = 0; i < G.players.length; i++) {
      if (!G.players[i].src) {
        free = G.players[i];
        break;
      }
    }
    if (free) {
      free.src = src;
    } else {
      if (G.players.length >= MAX_PLAYERS) return;
      var p = addPlayer(src);
      if (G.world && G.start && (G.status === 'ready' || G.status === 'play' || G.status === 'win' || G.status === 'pause')) {
        p.hero = spawnHero(p);
        p.hero.inv = 1.6;
        toast('Joueur ' + p.n + ' rejoint la partie !', PLAYER_COLORS[p.n - 1]);
        Sound.play('oneup');
      }
    }
  }

  // Un héros apparaît à côté d'un coéquipier posé sur un sol, sinon au dernier point de reprise
  // touché, sinon au départ du niveau. Dans les modes contre les amis, jamais à côté d'un autre.
  function spawnHero(p) {
    var h = makeHero();
    if (G.respawn) {
      h.x = G.respawn.x;
      h.y = G.respawn.y - 0.05 * G.world.u;
    }
    var spot = { x: h.x, y: h.y };
    if (ask('spawnAt', p, spot)) {
      h.x = spot.x;
      h.y = spot.y;
      return h;
    }
    for (var i = 0; i < G.players.length; i++) {
      var o = G.players[i].hero;
      if (G.players[i] !== p && o && o.onGround && o.inv <= 0 && !(o.floor && o.floor.piece && (o.floor.piece.gone || o.floor.piece.hot))) {
        h.x = o.x;
        h.y = o.y - 0.05 * G.world.u;
        h.face = o.face;
        break;
      }
    }
    return h;
  }

  function toast(str, color) {
    G.toasts.push({ text: str, color: color || '#ffffff', t: 2.6 });
    if (G.toasts.length > 3) G.toasts.shift();
  }

  var events = []; // pour les manettes : vibrations. « hurt@pad3 » ne va qu'au téléphone pad3.

  function emit(ev, p) {
    events.push(p && p.src ? ev + '@' + p.src : ev);
  }

  // ---------- monde et niveaux ----------

  function ensure(state, W, H, dpr) {
    if (state === G.stateRef && W === G.sw && H === G.sh && dpr === G.dpr) return;
    G.stateRef = state;
    G.sw = W;
    G.sh = H;
    G.dpr = dpr;
    G.settings = WORLD.cleanSettings(state.game);
    Sound.setVolumes(state.settings);
    // Nouvelles règles choisies sur la télécommande : on les explique avant de jouer.
    if (G.introMode !== undefined && G.settings.mode !== G.introMode) {
      if (G.intro <= 0) {
        G.intro = G.introMax = 9;
        G.introAt = Date.now();
      }
      G.introMode = G.settings.mode;
    }
    var all = state.shapes || [];
    // Avec des cadres de jeu, le terrain est ramené à plat dans la bande des cadres : un seul monde,
    // que le héros parcourt librement d'un cadre à l'autre.
    var fr = root.FRAME ? root.FRAME.buildFrame(all, W, H, state.calib) : null;
    G.frame = fr;
    var shapes = fr ? root.FRAME.gameShapes(fr, all) : all.filter(function (s) { return s.type !== 'face'; });
    G.W = fr ? fr.GW : W;
    G.H = fr ? fr.GH : H;
    var games = shapes.map(function (s) { return WORLD.cleanShapeGame(s.type, s.game); });
    var geo = JSON.stringify([G.W, G.H, G.settings.size, G.settings.floor, shapes.map(function (s, i) {
      return [s.id, s.type, s.points, games[i].mat];
    })]);
    G.decoKey = geo + JSON.stringify([dpr, games.map(function (g) { return g.deco; })]);
    if (geo !== G.geoKey) {
      G.geoKey = geo;
      G.world = WORLD.buildWorld(shapes, G.W, G.H, G.settings);
      makeAmbience();
      // Le terrain a changé : on reprend le niveau en cours (score et vies conservés). Pas quand une
      // nouvelle partie va commencer juste après (elle démarre elle-même son premier niveau).
      if (G.status !== 'over' && !G.newPending) startLevel(G.level);
    }
    applyTime();
  }

  function newGame() {
    G.newPending = false;
    // L'explication quand on arrive dans le jeu ou qu'on change de règles, pas quand on rejoue.
    if (G.wantIntro || G.introMode !== G.settings.mode) {
      G.intro = G.introMax = 9;
      G.introAt = Date.now();
      G.introMode = G.settings.mode;
    }
    G.wantIntro = false;
    G.score = 0;
    G.coins = 0;
    G.players.forEach(function (p, i) {
      // Nouvelle partie : les joueurs sont renumérotés 1, 2, 3… dans leur ordre d'arrivée (une manette
      // partie ne laisse pas de trou).
      p.n = i + 1;
      p.lives = startLives();
      p.out = false;
      p.wins = 0;
    });
    call('reset');
    // « Reprendre au dernier niveau » (aventure seulement : les manches des autres modes ne se suivent pas).
    var first = G.settings.resume && G.settings.mode === 'aventure' ? savedLevel() : 1;
    if (G.settings.levels > 0) first = Math.min(first, G.settings.levels);
    G.resumeLevel = first > 1 ? first : 0;
    startLevel(first);
  }

  function startLevel(n) {
    G.level = n;
    G.victory = false;
    applyTime();
    G.orbs = [];
    G.booms = [];
    G.parts = [];
    G.doors = [];
    G.checkpoints = [];
    G.respawn = null;
    G.key = null;
    G.chest = null;
    G.hasKey = false;
    G.winText = '';
    G.versus = G.settings.mode !== 'aventure';
    // Les planches fragiles et la lave du mode « sol de lave » reviennent à chaque niveau.
    G.fragiles = [];
    if (G.world) {
      G.world.pieces.forEach(function (pc) {
        pc.gone = false;
        pc.hot = false;
        pc.warn = false;
        pc.crumble = 0;
        pc.back = 0;
        if (pc.mat === 'fragile') G.fragiles.push(pc);
      });
    }
    var lay = G.world ? WORLD.layout(G.world, n, G.settings.diff) : null;
    if (!G.players.length) addPlayer(null);
    if (!lay) {
      G.status = 'empty';
      G.players.forEach(function (p) { p.hero = null; });
      G.wolves = [];
      G.eagles = [];
      G.coinList = [];
      G.hearts = [];
      G.goal = null;
      call('level', n, null);
      return;
    }
    var u = G.world.u;
    G.start = { x: lay.start.x, y: lay.start.y };
    G.goal = { x: lay.goal.x, y: lay.goal.y };
    // Tous les joueurs partent ensemble, un peu décalés. Un joueur KO revient avec ses cœurs du départ.
    var count = G.players.length;
    G.players.forEach(function (p, i) {
      if (p.out) {
        p.out = false;
        p.lives = startLives();
      }
      p.hero = makeHero();
      p.hero.x += (i - (count - 1) / 2) * 0.22 * u;
    });
    G.coinList = lay.coins.map(function (c, i) { return { x: c.x, y: c.y, phase: i * 0.7, got: false }; });
    G.hearts = (lay.hearts || []).map(function (p, i) {
      return { x: p.x, y: p.y, phase: i * 1.3, got: false, drop: false, life: 0, vy: 0, landed: true };
    });
    G.wolves = lay.wolves.map(function (w) {
      return makeWolf(w.x, w.y, w.dir);
    });
    G.eagles = lay.eagles.map(function (e) {
      return makeEagle(e.y, e.dir, e.speed, e.delay);
    });
    G.checkpoints = (lay.checkpoints || []).map(function (c) { return { x: c.x, y: c.y, on: false }; });
    G.key = lay.key ? { x: lay.key.x, y: lay.key.y, got: false } : null;
    G.chest = lay.chest ? { x: lay.chest.x, y: lay.chest.y, open: false, warnT: 0 } : null;
    G.doors = (lay.doors || []).map(function (d) {
      return { x: d.x, y: d.y, to: d.to, pair: d.pair, secret: d.secret, found: !d.secret, glow: 0 };
    });
    G.status = G.paused ? 'pause' : 'ready';
    G.timer = 1.8;
    // Une partie reprise au dernier niveau commence par « Partez ! », pas par « Niveau suivant ».
    if (!G.paused && G.players.length) Sound.voice(n > 1 && n !== G.resumeLevel ? 'niveau_suivant' : 'partez');
    call('level', n, lay);
  }

  function makeWolf(x, y, dir) {
    var u = G.world.u;
    return {
      x: x, y: y, vx: 0, vy: 0, w: 0.95 * u, h: 0.58 * u, dir: dir, onGround: true, floor: null,
      anim: Math.random() * 6, speed: (1.5 + 0.15 * Math.min(G.level, 6)) * u * diff().foe, dead: false
    };
  }

  function makeEagle(y, dir, speed, delay) {
    var u = G.world.u;
    return {
      x: dir > 0 ? -2 * u : G.W + 2 * u, y0: y, y: y, dir: dir, speed: speed,
      delay: delay, t: 0, dead: false, eagle: true,
      mode: 'fly', timer: 0, cool: 1.5 + Math.random() * 1.5, vx: 0, vy: 0, ty: 0
    };
  }

  function makeHero() {
    var u = G.world.u;
    return {
      x: G.start.x, y: G.start.y, vx: 0, vy: 0, w: 0.46 * u, h: 0.9 * u, onGround: false, floor: null,
      face: G.goal.x >= G.start.x ? 1 : -1, coyote: 0, buf: 0, inv: 0, shootT: 0, cool: 0, anim: 0,
      stun: 0, doorLock: null
    };
  }

  // ---------- mise à jour ----------

  function update(dt) {
    G.t += dt;
    var pressed = input.latch;
    input.latch = {};
    updateAmbience(dt);
    updateFx(dt);
    joinNew(pressed);
    G.toasts = G.toasts.filter(function (t) {
      t.t -= dt;
      return t.t > 0;
    });
    var any = 0;
    Object.keys(pressed).forEach(function (k) { any |= pressed[k]; });
    if (G.intro > 0) {
      var waited = G.introMax - G.intro > 0.8 || Date.now() - (G.introAt || 0) > 800; // même si l'écran rame
      if (waited && (any & (KEY.JUMP | KEY.FIRE))) G.intro = 0;
      else G.intro = Math.max(0, G.intro - dt);
      return;
    }
    if (G.status === 'pause' || G.status === 'empty' || !G.world) return;
    G.shake = Math.max(0, (G.shake || 0) - dt);
    call('always', dt);
    if (G.status === 'over') {
      G.timer -= dt;
      if (G.victory) {
        // Partie gagnée : le feu d'artifice continue derrière le score final.
        G.fwTimer -= dt;
        if (G.fwTimer <= 0) {
          G.fwTimer = 0.6;
          firework();
        }
      }
      if (G.timer <= 0 && (any & (KEY.JUMP | KEY.FIRE))) newGame();
      return;
    }
    var heroes = live();
    // Sans héros (tous éliminés au « sol de lave ») : la manche gagnée va quand même à son terme.
    if (!heroes.length && G.status !== 'win') return;
    var frozen = G.status === 'win';
    if (G.status === 'win') {
      G.timer -= dt;
      G.fwTimer -= dt;
      if (G.fwTimer <= 0) {
        G.fwTimer = 0.35;
        firework();
      }
      if (G.timer <= 0) {
        if (lastLevel()) {
          victory();
        } else {
          startLevel(G.level + 1);
          // Le niveau atteint, pour « Reprendre au dernier niveau ».
          if (!G.versus) saveLevel(G.level);
        }
        return;
      }
    } else {
      if (G.status === 'ready') {
        G.timer -= dt;
        if (G.timer <= 0) G.status = 'play';
      }
      heroes.forEach(function (p) {
        var k = p.src ? pressed[p.src] || 0 : 0;
        if (p.hero.stun > 0) return;
        if (k & KEY.JUMP) p.hero.buf = BUFFER;
        if (k & KEY.FIRE) shoot(p.hero, p);
        // Stick vers le bas : on descend à travers l'étagère ou le nuage sous ses pieds.
        if (k & KEY.DOWN) WORLD.dropThrough(p.hero);
      });
    }
    var n = Math.max(1, Math.ceil(dt / STEP));
    var sdt = dt / n;
    for (var i = 0; i < n; i++) {
      for (var j = 0; j < heroes.length; j++) if (heroes[j].hero) stepHero(heroes[j], sdt, frozen);
      if (!frozen) {
        stepWolves(sdt);
        stepOrbs(sdt);
        call('step', sdt);
      }
    }
    heroes.forEach(function (p) {
      var h = p.hero;
      if (!h) return;
      h.inv = Math.max(0, h.inv - dt);
      h.shootT = Math.max(0, h.shootT - dt);
      h.cool = Math.max(0, h.cool - dt);
      h.stun = Math.max(0, h.stun - dt);
    });
    if (G.chest && G.chest.warnT > 0) G.chest.warnT -= dt;
    for (var dk = 0; dk < G.doors.length; dk++) G.doors[dk].glow = Math.max(0, G.doors[dk].glow - dt * 1.5);
    if (!frozen) {
      stepFragiles(dt);
      stepEagles(dt);
      stepHearts(dt);
      collide();
      if (G.status === 'play' || G.status === 'ready') call('update', dt);
    }
  }

  // Planches fragiles : elles tremblent dès qu'on y marche, tombent, puis reviennent un peu plus tard
  // (quand plus personne ne se tient à leur place).
  function stepFragiles(dt) {
    var u = G.world.u;
    for (var i = 0; i < G.fragiles.length; i++) {
      var pc = G.fragiles[i];
      if (pc.gone) {
        pc.back -= dt;
        if (pc.back <= 0 && !bodyIn(pc)) {
          pc.gone = false;
          pc.crumble = 0;
          sparks((pc.bbox.x0 + pc.bbox.x1) / 2, pc.bbox.y0, '#ffe7b0', 6);
        }
        continue;
      }
      if (pc.crumble > 0) {
        pc.crumble -= dt;
        if (pc.crumble <= 0) {
          pc.gone = true;
          pc.back = 3.8;
          Sound.play('crumble');
          var nk = many(14);
          for (var k = 0; k < nk; k++) {
            var x = pc.bbox.x0 + Math.random() * (pc.bbox.x1 - pc.bbox.x0);
            var y = pc.bbox.y0 + Math.random() * (pc.bbox.y1 - pc.bbox.y0);
            particle(x, y, (Math.random() - 0.5) * 2 * u, Math.random() * u, 0.9, '#c9a26b', 0.1 * u, 16 * u);
          }
          // Ce qui était posé dessus tombe.
          live().forEach(function (p) {
            if (p.hero.floor && p.hero.floor.piece === pc) {
              p.hero.onGround = false;
              p.hero.floor = null;
            }
          });
        }
      }
    }
  }

  // Un héros ou un loup se trouve-t-il à l'emplacement de cette pièce ?
  function bodyIn(pc) {
    var b = pc.bbox;
    var u = G.world.u;
    var list = live().map(function (p) { return p.hero; }).concat(G.wolves.filter(function (w) { return !w.dead; }));
    for (var i = 0; i < list.length; i++) {
      var h = list[i];
      if (h.x > b.x0 - 0.3 * u && h.x < b.x1 + 0.3 * u && h.y > b.y0 && h.y - 0.9 * u < b.y1) return true;
    }
    return false;
  }

  function stepHero(p, dt, frozen) {
    var h = p.hero;
    var u = G.world.u;
    var m = frozen || h.stun > 0 ? 0 : maskOf(p);
    var move = ((m & KEY.RIGHT) ? 1 : 0) - ((m & KEY.LEFT) ? 1 : 0);
    var mat = h.onGround && h.floor && h.floor.piece ? h.floor.piece.mat : null;
    // Le vent pousse, un peu moins quand on a les pieds au sol.
    var target = move * RUN * u + (frozen ? 0 : G.wind * u * (h.onGround ? 0.55 : 1));
    // Sur la glace, on accélère et on freine à peine : on glisse.
    var acc = (h.onGround ? (mat === 'glace' ? (move ? 6 : 1.6) : (move ? 40 : 52)) : 24) * u * dt;
    if (h.vx < target) h.vx = Math.min(target, h.vx + acc);
    else if (h.vx > target) h.vx = Math.max(target, h.vx - acc);
    if (move) h.face = move;
    // Une planche fragile commence à trembler dès qu'on pose le pied dessus.
    if (mat === 'fragile' && !h.floor.piece.crumble) h.floor.piece.crumble = 0.55;
    h.coyote = h.onGround ? COYOTE : h.coyote - dt;
    h.buf -= dt;
    if (h.buf > 0 && h.coyote > 0) {
      h.vy = -JUMP_V * u;
      h.onGround = false;
      h.floor = null;
      h.coyote = 0;
      h.buf = 0;
      Sound.play('jump');
    }
    // Saut relâché tôt : petit saut. En descente : un peu plus vite, plus nerveux.
    var grav = h.vy < 0 ? ((m & KEY.JUMP) ? 1 : 2.6) : 1.2;
    var wasAir = !h.onGround;
    var ev = WORLD.moveBody(G.world, h, dt, grav);
    if (ev.wall) h.vx = 0;
    if (ev.landed && wasAir && h.floor && h.floor.piece && h.floor.piece.mat === 'trampo') {
      // Trampoline : on rebondit, encore plus haut en tenant Saut.
      h.vy = -((m & KEY.JUMP) ? 1.5 : 1.18) * JUMP_V * u;
      h.onGround = false;
      h.floor = null;
      h.coyote = 0;
      h.buf = 0;
      Sound.play('boing');
      sparks(h.x, h.y, '#ff9ec0', 6);
      return;
    }
    if (ev.landed && wasAir) dust(h.x, h.y, 5);
    if (h.onGround && Math.abs(h.vx) > 0.2 * u) h.anim += (Math.abs(h.vx) / u) * dt * 2.1;
  }

  function stepWolves(dt) {
    var u = G.world.u;
    for (var i = 0; i < G.wolves.length; i++) {
      var w = G.wolves[i];
      if (w.dead) continue;
      // Demi-tour au bord d'un sol plutôt que de tomber.
      var wasOnGround = w.onGround;
      if (w.onGround) {
        var ax = w.x + w.dir * (w.w / 2 + 0.08 * u);
        if (!WORLD.floorAt(G.world, ax, w.y - 0.3 * u, w.y + 0.3 * u)) w.dir = -w.dir;
      }
      var px = w.x;
      var py = w.y;
      w.vx = w.dir * w.speed;
      var ev = WORLD.moveBody(G.world, w, dt, 1);
      if (ev.wall || ev.edge) w.dir = -w.dir;
      // Sur une forme très courbe, le sol peut se dérober : le loup recule au lieu de tomber.
      if (wasOnGround && !w.onGround) {
        w.x = px;
        w.y = py;
        w.vy = 0;
        w.onGround = true;
        w.dir = -w.dir;
      }
      if (w.y > G.H + 2 * u) w.dead = true;
      w.anim += (w.speed / u) * dt * 2.4;
    }
  }

  // Un aigle vole en ondulant. Quand il passe au-dessus du héros, il s'arrête un instant
  // (un « ! » prévient), plonge sur lui, puis remonte : c'est là qu'on peut lui sauter dessus.
  function stepEagles(dt) {
    var u = G.world.u;
    var heroes = live();
    for (var i = 0; i < G.eagles.length; i++) {
      var e = G.eagles[i];
      if (e.dead) continue;
      if (e.delay > 0) {
        e.delay -= dt;
        continue;
      }
      var px = e.x;
      var py = e.y;
      e.t += dt;
      e.cool = Math.max(0, e.cool - dt);
      if (e.mode === 'warn') {
        e.timer -= dt;
        if (e.timer <= 0) {
          var h = heroAlive(e.prey) ? e.prey : null; // le héros visé, s'il est toujours là
          var tx = h ? h.x : e.x;
          var ty = h ? h.y - 0.5 * u : e.y + 3 * u;
          var dx = tx - e.x;
          var dy = ty - e.y;
          var d = Math.sqrt(dx * dx + dy * dy) || 1;
          var sp = (7 + 0.4 * Math.min(G.level, 6)) * u * diff().foe;
          e.dvx = (dx / d) * sp;
          e.dvy = (dy / d) * sp;
          if (Math.abs(dx) > 0.1 * u) e.dir = dx > 0 ? 1 : -1;
          e.ty = ty;
          e.timer = d / sp + 0.15;
          e.mode = 'dive';
        }
      } else if (e.mode === 'dive') {
        e.x += e.dvx * dt;
        e.y += e.dvy * dt;
        e.timer -= dt;
        if (e.timer <= 0 || e.y >= e.ty || WORLD.insideSolid(G.world, e.x, e.y + 0.3 * u)) e.mode = 'climb';
      } else if (e.mode === 'climb') {
        e.x += e.dir * e.speed * dt;
        e.y -= 3.4 * u * dt;
        if (e.y <= e.y0) {
          e.y = e.y0;
          e.t = 0;
          e.mode = 'fly';
          e.cool = (3 + Math.random() * 2.5) * diff().rest;
        }
      } else {
        e.x += e.dir * e.speed * dt;
        e.y = e.y0 + Math.sin(e.t * 2.1) * 0.55 * u;
        if (G.status === 'play' && e.cool <= 0 && e.x > 0 && e.x < G.W) {
          for (var j = 0; j < heroes.length; j++) {
            var ph = heroes[j].hero;
            var ahead = (ph.x - e.x) * e.dir;
            if (ahead > 0.5 * u && ahead < 4.5 * u && ph.y - 0.5 * u > e.y + 1.2 * u) {
              e.mode = 'warn';
              e.timer = diff().warn;
              e.prey = ph;
              break;
            }
          }
        }
      }
      e.vx = (e.x - px) / dt;
      e.vy = (e.y - py) / dt;
      if (e.mode !== 'fly' && e.mode !== 'climb') continue;
      if ((e.dir > 0 && e.x > G.W + 2.5 * u) || (e.dir < 0 && e.x < -2.5 * u)) {
        e.delay = 2.5 + Math.random() * 3;
        e.dir = Math.random() < 0.5 ? -1 : 1;
        e.x = e.dir > 0 ? -2 * u : G.W + 2 * u;
        e.y0 = G.H * (0.14 + 0.36 * Math.random());
        e.y = e.y0;
        e.t = 0;
        e.mode = 'fly';
      }
    }
  }

  // Cœurs lâchés par un aigle : ils descendent doucement jusqu'au sol, puis disparaissent au bout d'un moment.
  function stepHearts(dt) {
    var u = G.world.u;
    for (var i = 0; i < G.hearts.length; i++) {
      var p = G.hearts[i];
      if (p.got || !p.drop) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.got = true;
        continue;
      }
      if (p.landed) continue;
      var ny = p.y + p.vy * dt;
      p.vy = Math.min(3 * u, p.vy + 6 * u * dt);
      var f = WORLD.floorAt(G.world, p.x, p.y + 0.3 * u, ny + 0.3 * u);
      if (f) {
        p.y = f.y - 0.3 * u;
        p.landed = true;
      } else {
        p.y = ny;
      }
      if (p.y > G.H + u || WORLD.inHazard(G.world, p.x, p.y)) p.got = true;
    }
    G.hearts = G.hearts.filter(function (p) { return !p.got; });
  }

  function stepOrbs(dt) {
    var u = G.world.u;
    for (var i = 0; i < G.orbs.length; i++) {
      var o = G.orbs[i];
      if (o.dead) continue;
      // Tir visé : la boule s'oriente un peu vers sa cible pendant le vol.
      var t = o.target;
      if (t && !t.dead && t.delay <= 0) {
        var want = Math.atan2(t.y - o.y, t.x - o.x);
        var cur = Math.atan2(o.vy, o.vx);
        var diff = Math.atan2(Math.sin(want - cur), Math.cos(want - cur));
        var turn = Math.max(-5 * dt, Math.min(5 * dt, diff));
        var sp = Math.sqrt(o.vx * o.vx + o.vy * o.vy);
        o.vx = Math.cos(cur + turn) * sp;
        o.vy = Math.sin(cur + turn) * sp;
      }
      o.x += o.vx * dt;
      o.y += o.vy * dt;
      o.life -= dt;
      if (o.life <= 0 || o.x < -u || o.x > G.W + u || o.y < -u || o.y > G.H + u || WORLD.insideSolid(G.world, o.x, o.y)) {
        o.dead = true;
        sparks(o.x, o.y, '#9ff6ff', 6);
        continue;
      }
      // Un tir sur un passage secret le révèle.
      for (var k = 0; k < G.doors.length; k++) {
        var d = G.doors[k];
        if (d.secret && !d.found && Math.abs(o.x - d.x) < 0.5 * u && o.y > d.y - 1.3 * u && o.y < d.y) {
          revealSecret(d);
          o.dead = true;
        }
      }
      if (!o.dead && ask('orb', o)) {
        o.dead = true;
        continue;
      }
      // Contre les amis : un tir repousse et étourdit un peu l'adversaire touché.
      if (!o.dead && G.versus) {
        var list = live();
        for (var j = 0; j < list.length; j++) {
          var h = list[j].hero;
          if (list[j] === o.owner || h.inv > 0) continue;
          if (Math.abs(o.x - h.x) < 0.35 * u && o.y > h.y - h.h && o.y < h.y) {
            o.dead = true;
            h.vx = (o.vx > 0 ? 1 : -1) * 7 * u;
            h.vy = -4 * u;
            h.onGround = false;
            h.floor = null;
            h.stun = 0.45;
            sparks(o.x, o.y, '#9ff6ff', 8);
            Sound.play('zap');
            break;
          }
        }
      }
    }
    G.orbs = G.orbs.filter(function (o) { return !o.dead; });
  }

  function revealSecret(d) {
    var u = G.world.u;
    var other = G.doors[d.to];
    d.found = true;
    if (other) other.found = true;
    G.score += 150;
    Sound.play('secret');
    toast('Passage secret découvert !', '#ffe58a');
    sparks(d.x, d.y - 0.6 * u, '#ffe58a', 16);
    if (other) sparks(other.x, other.y - 0.6 * u, '#ffe58a', 16);
  }

  // Cible du tir : le loup ou l'aigle le plus proche devant le héros.
  // Les loups comptent s'ils sont à peu près à sa hauteur ; les aigles, même haut dans le ciel.
  function aimTarget(ox, oy, face) {
    var u = G.world.u;
    var best = null;
    var bestD = 11 * u;
    function consider(e, ex, ey, flyer) {
      var dx = ex - ox;
      var dy = ey - oy;
      if (dx * face < -0.2 * u) return;
      if (!flyer && Math.abs(dy) > 1.2 * u) return;
      // Pas plus raide que 80° au-dessus ou au-dessous de l'horizontale.
      if (flyer && Math.abs(dx) < Math.abs(dy) * 0.18) return;
      var d = Math.sqrt(dx * dx + dy * dy);
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    var i;
    for (i = 0; i < G.wolves.length; i++) {
      var w = G.wolves[i];
      if (!w.dead) consider(w, w.x, w.y - 0.3 * u, false);
    }
    for (i = 0; i < G.eagles.length; i++) {
      var e = G.eagles[i];
      if (!e.dead && e.delay <= 0) consider(e, e.x, e.y, true);
    }
    // D'autres cibles : le point faible du boss.
    call('aimAt', consider);
    return best;
  }

  function shoot(h, owner) {
    if (!h || h.cool > 0) return;
    var u = G.world.u;
    var ox = h.x + h.face * 0.4 * u;
    var oy = h.y - 0.52 * u;
    var sp = 11 * u;
    var vx = h.face * sp;
    var vy = 0;
    // Visée automatique (réglage de la partie) : sans elle, la boule part tout droit devant le héros.
    var target = G.versus || G.settings.aim === false ? null : aimTarget(ox, oy, h.face);
    if (target && target.eagle) {
      // On vise là où l'aigle sera quand la boule arrivera.
      var lead = Math.sqrt((target.x - ox) * (target.x - ox) + (target.y - oy) * (target.y - oy)) / sp;
      var ax = target.x + (target.vx || 0) * lead - ox;
      var ay = target.y + (target.vy || 0) * lead - oy;
      var d = Math.sqrt(ax * ax + ay * ay) || 1;
      vx = (ax / d) * sp;
      vy = (ay / d) * sp;
    }
    G.orbs.push({ x: ox, y: oy, vx: vx, vy: vy, life: target && target.eagle ? 1.3 : 0.85, target: target, dead: false, owner: owner || null });
    h.cool = 0.3;
    h.shootT = 0.32;
    Sound.play('shoot');
  }

  function wolfBox(w) {
    var u = G.world.u;
    return [w.x - 0.45 * u, w.y - 0.6 * u, w.x + 0.45 * u, w.y];
  }

  // Le corps de l'aigle, au centre du dessin (ailes comprises en partie).
  function eagleBox(e) {
    var u = G.world.u;
    return [e.x - 0.42 * u, e.y - 0.3 * u, e.x + 0.42 * u, e.y + 0.3 * u];
  }

  function collide() {
    var u = G.world.u;
    var i;
    var foes = [];
    for (i = 0; i < G.wolves.length; i++) if (!G.wolves[i].dead) foes.push({ e: G.wolves[i], box: wolfBox(G.wolves[i]) });
    for (i = 0; i < G.eagles.length; i++) {
      if (!G.eagles[i].dead && G.eagles[i].delay <= 0) foes.push({ e: G.eagles[i], box: eagleBox(G.eagles[i]) });
    }
    // Boules contre ennemis : une seule fois, quel que soit le joueur qui a tiré.
    for (i = 0; i < foes.length; i++) {
      var f = foes[i];
      for (var k = 0; k < G.orbs.length; k++) {
        var o = G.orbs[k];
        if (!o.dead && !f.e.dead && o.x > f.box[0] - 0.1 * u && o.x < f.box[2] + 0.1 * u && o.y > f.box[1] - 0.1 * u && o.y < f.box[3] + 0.1 * u) {
          o.dead = true;
          defeat(f.e, f.box);
        }
      }
    }
    var list = live();
    for (i = 0; i < list.length; i++) {
      collideHero(list[i], foes, u);
      if (G.status === 'over' || G.status === 'win') return;
    }
  }

  function collideHero(p, foes, u) {
    var h = p.hero;
    var i;

    for (i = 0; i < G.coinList.length; i++) {
      var c = G.coinList[i];
      if (c.got) continue;
      var dx = c.x - h.x;
      var dy = c.y - (h.y - 0.45 * u);
      if (dx * dx + dy * dy < 0.55 * 0.55 * u * u) {
        c.got = true;
        G.coins++;
        G.score += 10;
        Sound.play('coin');
        sparks(c.x, c.y, '#ffe066', 8);
        if (G.coins % 50 === 0 && p.lives < maxLives()) {
          p.lives++;
          Sound.play('oneup');
        }
      }
    }

    for (i = 0; i < G.hearts.length; i++) {
      var ht = G.hearts[i];
      if (ht.got) continue;
      var hx = ht.x - h.x;
      var hy = ht.y - (h.y - 0.45 * u);
      if (hx * hx + hy * hy < 0.6 * 0.6 * u * u) {
        ht.got = true;
        sparks(ht.x, ht.y, '#ff7a93', 12);
        if (p.lives < maxLives()) {
          p.lives++;
          emit('heart', p);
          Sound.play('oneup');
        } else {
          // Déjà toutes les vies : le cœur rapporte des points.
          G.score += 200;
          Sound.play('coin');
        }
      }
    }

    var hb = [h.x - h.w / 2, h.y - h.h, h.x + h.w / 2, h.y];
    for (i = 0; i < foes.length; i++) {
      var f = foes[i];
      if (f.e.dead) continue;
      if (hb[0] < f.box[2] && hb[2] > f.box[0] && hb[1] < f.box[3] && hb[3] > f.box[1]) {
        if (h.vy > 0 && h.y - f.box[1] < 0.45 * u) {
          defeat(f.e, f.box);
          h.vy = -((maskOf(p) & KEY.JUMP) ? 0.85 : 0.55) * JUMP_V * u;
          h.onGround = false;
        } else if (h.inv <= 0) {
          hurt(p, f.e.x);
          if (!p.hero || G.status === 'over') return;
        }
      }
    }

    var hz = WORLD.hazardAt(G.world, h.x, h.y - 0.15 * u);
    if (hz === 'lave') {
      burn(h.x, h.y);
      lose(p, 'burn');
      return;
    }
    if (hz) {
      splash(h.x, h.y);
      lose(p, 'splash');
      return;
    }
    if (h.y - h.h > G.H + 0.3 * u) {
      lose(p, 'hurt');
      return;
    }

    // Points de reprise : le dernier touché sert de départ à qui tombe.
    for (i = 0; i < G.checkpoints.length; i++) {
      var cp = G.checkpoints[i];
      if (!cp.on && Math.abs(h.x - cp.x) < 0.45 * u && Math.abs(h.y - cp.y) < 1.2 * u) {
        G.checkpoints.forEach(function (o) { o.current = false; });
        cp.on = true;
        cp.current = true;
        G.respawn = { x: cp.x, y: cp.y };
        Sound.play('chime');
        sparks(cp.x, cp.y - 1.2 * u, '#7dffa8', 12);
        toast('Point de reprise !', '#7dffa8');
      }
    }

    // Clé, puis coffre : il ne s'ouvre qu'avec la clé.
    if (G.key && !G.key.got && Math.abs(h.x - G.key.x) < 0.5 * u && Math.abs(h.y - 0.45 * u - G.key.y) < 0.65 * u) {
      G.key.got = true;
      G.hasKey = true;
      G.score += 50;
      Sound.play('key');
      sparks(G.key.x, G.key.y, '#ffe066', 12);
      toast('Clé trouvée : cherche le coffre !', '#ffe066');
    }
    if (G.chest && !G.chest.open && Math.abs(h.x - G.chest.x) < 0.6 * u && Math.abs(h.y - G.chest.y) < 0.6 * u) {
      if (G.hasKey) openChest();
      else if (G.chest.warnT <= 0) {
        G.chest.warnT = 3;
        toast('Ce coffre est fermé : il faut la clé !', '#ffd0a0');
      }
    }

    // Passages : on entre dans une porte en marchant dedans, on ressort par l'autre porte de la paire.
    if (h.doorLock && (Math.abs(h.x - h.doorLock.x) > 0.6 * u || Math.abs(h.y - h.doorLock.y) > 0.8 * u)) h.doorLock = null;
    for (i = 0; i < G.doors.length; i++) {
      var d = G.doors[i];
      var close = Math.abs(h.x - d.x) < 0.3 * u && Math.abs(h.y - d.y) < 0.35 * u;
      if (d.secret && !d.found) {
        if (Math.abs(h.x - d.x) < 0.9 * u && Math.abs(h.y - d.y) < 1 * u) revealSecret(d);
        continue;
      }
      if (!close || !h.onGround || h.doorLock === d) continue;
      var to = G.doors[d.to];
      if (!to) continue;
      sparks(h.x, h.y - 0.5 * u, doorColor(d), 12);
      h.x = to.x;
      h.y = to.y;
      h.vx = 0;
      h.vy = 0;
      h.onGround = false;
      h.floor = null;
      h.doorLock = to;
      d.glow = to.glow = 1;
      Sound.play('warp');
      sparks(h.x, h.y - 0.5 * u, doorColor(to), 12);
      break;
    }

    // Contre les amis : sauter sur la tête d'un autre l'étourdit un instant.
    if (G.versus) {
      var others = live();
      for (i = 0; i < others.length; i++) {
        var o = others[i].hero;
        if (others[i] === p || !o || o.inv > 0) continue;
        if (h.vy > 0 && Math.abs(h.x - o.x) < 0.42 * u && h.y > o.y - o.h - 0.05 * u && h.y < o.y - o.h + 0.35 * u) {
          o.stun = 0.9;
          o.vx = 0;
          h.vy = -0.7 * JUMP_V * u;
          h.onGround = false;
          Sound.play('stomp');
          sparks(o.x, o.y - o.h, '#ffffff', 8);
          call('stomped', p, others[i]);
        }
      }
    }

    if (ask('hitHero', p)) return;
    if (!p.hero) return;

    // Le premier joueur qui touche le drapeau fait gagner toute l'équipe.
    if (G.goal && !ask('noGoal') && Math.abs(h.x - G.goal.x) < 0.45 * u && h.y > G.goal.y - 2.7 * u && h.y < G.goal.y + 0.3 * u) {
      if (!ask('goal', p)) win();
    }
  }

  function openChest() {
    var c = G.chest;
    var u = G.world.u;
    c.open = true;
    G.hasKey = false;
    G.score += 300;
    Sound.play('chest');
    boom(c.x, c.y - 0.5 * u, 1.4 * u);
    toast('Trésor ! +300', '#ffe066');
    // Une gerbe de pièces au-dessus du coffre, et souvent un cœur.
    for (var i = 0; i < 7; i++) {
      var a = Math.PI * (0.15 + 0.7 * (i / 6));
      G.coinList.push({ x: c.x - Math.cos(a) * 1.3 * u, y: c.y - 0.8 * u - Math.sin(a) * 1.1 * u, phase: i, got: false });
    }
    G.hearts.push({ x: c.x, y: c.y - 0.9 * u, phase: 0, got: false, drop: true, life: 12, vy: -2 * u, landed: false });
  }

  function doorColor(d) {
    return d.secret ? '#ffe58a' : 'hsl(' + ((d.pair * 97 + 190) % 360) + ',90%,70%)';
  }

  // Brûlure dans la lave : des flammèches et de la fumée.
  function burn(x, y) {
    var u = G.world.u;
    var n = many(18);
    for (var i = 0; i < n; i++) {
      var hot = i % 3 ? '#ffb02e' : '#ff4a1a';
      particle(x + (Math.random() - 0.5) * 0.5 * u, y - 0.2 * u, (Math.random() - 0.5) * 3 * u, -(2 + Math.random() * 4) * u,
        0.6, i % 4 ? hot : 'rgba(80,70,70,0.8)', 0.09 * u, 4 * u);
    }
  }

  function defeat(e, box) {
    e.dead = true;
    var u = G.world.u;
    var cx = (box[0] + box[2]) / 2;
    var cy = (box[1] + box[3]) / 2;
    boom(cx, cy, 1.5 * u);
    G.score += e.eagle ? 200 : 100;
    Sound.play('stomp');
    // Un aigle abattu lâche souvent un cœur, qui descend doucement (plus souvent en facile).
    if (e.eagle && Math.random() < diff().drop) {
      G.hearts.push({
        x: Math.max(0.5 * u, Math.min(G.W - 0.5 * u, cx)), y: cy, phase: Math.random() * 6,
        got: false, drop: true, life: 10, vy: -1.5 * u, landed: false
      });
    }
  }

  function hurt(p, fromX) {
    var h = p.hero;
    var u = G.world.u;
    call('hurtBy', p);
    if (G.versus) {
      // Contre les amis, pas de vies : on est seulement repoussé et étourdi.
      emit('hurt', p);
      Sound.play('hurt');
      h.inv = 1.2;
      h.stun = 0.5;
      h.vx = (h.x < fromX ? -1 : 1) * 5 * u;
      h.vy = -7 * u;
      h.onGround = false;
      return;
    }
    p.lives--;
    emit('hurt', p);
    Sound.play('hurt');
    if (p.lives <= 0) {
      knockOut(p);
      return;
    }
    h.inv = diff().inv; // invincible un moment après un coup (plus longtemps en facile)
    h.vx = (h.x < fromX ? -1 : 1) * 5 * u;
    h.vy = -7 * u;
    h.onGround = false;
  }

  // Chute dans le vide ou dans l'eau : une vie de moins, retour à côté d'un coéquipier ou au départ.
  function lose(p, sound) {
    call('hurtBy', p);
    if (G.versus) {
      emit('hurt', p);
      Sound.play(sound);
      // Le mode « sol de lave » élimine ; les autres modes font simplement revenir le héros.
      if (ask('fallOut', p)) return;
      p.hero = null;
      p.hero = spawnHero(p);
      p.hero.inv = 1.6;
      return;
    }
    p.lives--;
    emit('hurt', p);
    Sound.play(sound);
    if (p.lives <= 0) {
      knockOut(p);
      return;
    }
    p.hero = null;
    p.hero = spawnHero(p);
    p.hero.inv = diff().inv;
  }

  // Plus de vie : le joueur est KO jusqu'au niveau suivant. La partie s'arrête quand tous le sont.
  function knockOut(p) {
    if (p.hero) boom(p.hero.x, p.hero.y - 0.45 * G.world.u, 1.3 * G.world.u);
    p.hero = null;
    p.lives = 0;
    p.out = true;
    checkAllOut();
    if (G.status !== 'over') toast('Joueur ' + p.n + ' est KO : il revient au niveau suivant', PLAYER_COLORS[p.n - 1]);
  }

  function checkAllOut() {
    if (G.status === 'over' || G.status === 'empty') return;
    if (G.players.length && G.players.every(function (p) { return p.out; })) gameOver();
  }

  function gameOver() {
    G.status = 'over';
    G.victory = false;
    G.timer = 1.2;
    Sound.play('lose');
    Sound.voice('perdu', 0.5);
    emit('lose');
  }

  // Le joueur qui a gagné le plus de manches (modes contre les amis), ou null en cas d'égalité.
  function bestPlayer() {
    var best = null;
    var tie = false;
    G.players.forEach(function (p) {
      var w = p.wins || 0;
      if (!best || w > (best.wins || 0)) {
        best = p;
        tie = false;
      } else if (w === (best.wins || 0)) {
        tie = true;
      }
    });
    return best && !tie && (best.wins || 0) > 0 ? best : null;
  }

  // Dernier niveau gagné (réglage « Fin de la partie ») : la partie est gagnée. Écran du score final,
  // feu d'artifice, et Tir pour rejouer.
  function victory() {
    G.status = 'over';
    G.victory = true;
    G.timer = 2.5; // un appui de la fin du niveau ne relance pas tout de suite une partie
    G.fwTimer = 0;
    var best = G.versus ? bestPlayer() : null;
    G.winner = best ? best.n : 0;
    Sound.play('applause');
    Sound.voice(best ? 'gagne_j' + best.n : G.versus ? 'bravo' : 'gagne_equipe', 0.4);
    emit('win');
    // La partie est finie : la prochaine repart du niveau 1, même avec « Reprendre au dernier niveau ».
    if (!G.versus) saveLevel(1);
  }

  function win(text) {
    G.status = 'win';
    G.timer = 3.6;
    G.fwTimer = 0;
    G.winText = text || '';
    if (!G.versus) G.score += 500;
    Sound.play('win');
    Sound.voice('niveau_reussi', 0.6);
    emit('win');
    call('won');
  }

  // ---------- effets ----------

  function boom(x, y, size) {
    G.booms.push({ x: x, y: y, size: size, t: 0, dur: 0.65 });
  }

  // Une particule. Qualité graphique basse ou moyenne : pas plus de quality().max à l'écran.
  function particle(x, y, vx, vy, life, color, r, grav) {
    var q = quality();
    if (q.max && G.parts.length >= q.max) return;
    G.parts.push({ x: x, y: y, vx: vx, vy: vy, life: life, max: life, color: color, r: r, g: grav });
  }

  // Pour les modules (boss, météo, maître du jeu…), qui lancent leurs particules une par une : en qualité
  // basse ou moyenne, seule une partie d'entre elles part.
  function someParticle(x, y, vx, vy, life, color, r, grav) {
    var f = quality().parts;
    if (f < 1 && Math.random() > f) return;
    particle(x, y, vx, vy, life, color, r, grav);
  }

  // Les gerbes (étincelles, poussière, éclaboussures…) ont moins de particules en qualité basse ou moyenne.
  function sparks(x, y, color, n) {
    var u = G.world ? G.world.u : 40;
    n = many(n);
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2;
      var s = (1.5 + Math.random() * 2.5) * u;
      particle(x, y, Math.cos(a) * s, Math.sin(a) * s, 0.35 + Math.random() * 0.25, color, 0.06 * u, 6 * u);
    }
  }

  function dust(x, y, n) {
    var u = G.world.u;
    n = many(n);
    for (var i = 0; i < n; i++) {
      particle(x + (Math.random() - 0.5) * 0.4 * u, y - 0.05 * u, (Math.random() - 0.5) * 2 * u, -Math.random() * 1.2 * u,
        0.35, 'rgba(240,230,210,0.8)', 0.07 * u, 2 * u);
    }
  }

  function splash(x, y) {
    var u = G.world.u;
    var n = many(16);
    for (var i = 0; i < n; i++) {
      particle(x + (Math.random() - 0.5) * 0.5 * u, y - 0.2 * u, (Math.random() - 0.5) * 4 * u, -(2 + Math.random() * 4) * u,
        0.7, '#9fdcff', 0.08 * u, 14 * u);
    }
  }

  function firework() {
    var u = G.world.u;
    var x = G.W * (0.15 + Math.random() * 0.7);
    var y = G.H * (0.12 + Math.random() * 0.35);
    boom(x, y, (1.4 + Math.random()) * u);
    var colors = ['#ffd23f', '#ff6b8b', '#7ff3ff', '#b388ff', '#9cff6b'];
    var col = colors[Math.floor(Math.random() * colors.length)];
    var n = many(18);
    for (var i = 0; i < n; i++) {
      var a = (i / n) * Math.PI * 2;
      var s = (2.5 + Math.random()) * u;
      particle(x, y, Math.cos(a) * s, Math.sin(a) * s, 0.9, col, 0.07 * u, 3 * u);
    }
  }

  function updateFx(dt) {
    var i;
    for (i = 0; i < G.booms.length; i++) G.booms[i].t += dt;
    G.booms = G.booms.filter(function (b) { return b.t < b.dur; });
    for (i = 0; i < G.parts.length; i++) {
      var p = G.parts[i];
      p.vy += p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
    }
    G.parts = G.parts.filter(function (p) { return p.life > 0; });
  }

  // ---------- ciel, nuages, oiseaux ----------

  function makeCloudSprite(u, dpr, seed, th) {
    var r = WORLD.rng(seed);
    var w = (2.6 + r() * 1.8) * u;
    var h = w * 0.5;
    var cv = document.createElement('canvas');
    cv.width = Math.ceil(w * dpr);
    cv.height = Math.ceil(h * dpr);
    var c = cv.getContext('2d');
    c.scale(dpr, dpr);
    c.fillStyle = th.cloud;
    var n = 4 + Math.floor(r() * 3);
    var i;
    for (i = 0; i < n; i++) {
      var k = i / (n - 1);
      var pr = h * (0.2 + r() * 0.12) * (1.25 - Math.abs(k - 0.5));
      var px = w * (0.2 + 0.6 * k);
      c.beginPath();
      c.arc(px, h * 0.66 - pr * 0.55, pr, 0, Math.PI * 2);
      c.fill();
    }
    for (i = 0; i < 6; i++) {
      c.beginPath();
      c.arc(w * (0.16 + 0.68 * (i / 5)), h * 0.72, h * 0.17, 0, Math.PI * 2);
      c.fill();
    }
    c.globalCompositeOperation = 'source-atop';
    var g = c.createLinearGradient(0, h * 0.35, 0, h * 0.9);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(1, th.cloudShade);
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    return { cv: cv, w: w, h: h };
  }

  function makeCloudSprites() {
    G.cloudSprites = [];
    for (var i = 0; i < 3; i++) G.cloudSprites.push(makeCloudSprite(G.world.u, G.dpr, 101 + i * 37, theme()));
  }

  function makeAmbience() {
    var u = G.world.u;
    makeCloudSprites();
    var i;
    var r = WORLD.rng(7);
    G.clouds = [];
    var n = Math.max(3, Math.round(G.W / (4 * u)));
    for (i = 0; i < n; i++) {
      G.clouds.push({
        x: r() * G.W, y: G.H * (0.04 + 0.42 * r()), sprite: i % 3,
        speed: (0.12 + r() * 0.25) * u, scale: 0.7 + r() * 0.6
      });
    }
    G.birds = [];
    for (i = 0; i < 3; i++) {
      G.birds.push({ x: r() * G.W, y: G.H * (0.08 + 0.25 * r()), dir: r() < 0.5 ? -1 : 1, speed: (0.9 + r() * 0.6) * u, phase: r() * 10 });
    }
    // Étoiles (fin de journée et nuit) et lucioles qui flottent au-dessus du terrain.
    G.stars = [];
    var ns = Math.max(30, Math.round(G.W * G.H / (2.2 * u * u)));
    for (i = 0; i < Math.min(ns, 160); i++) {
      G.stars.push({ x: r() * G.W, y: r() * G.H * 0.62, s: (0.025 + r() * 0.05) * u, ph: r() * 6.3, sp: 0.8 + r() * 2.2 });
    }
    G.flies = [];
    for (i = 0; i < 16; i++) {
      G.flies.push({ x: r() * G.W, y: G.H * (0.3 + 0.6 * r()), ph: r() * 6.3, vx: (r() - 0.5) * 0.7 * u, vy: (r() - 0.5) * 0.35 * u });
    }
  }

  function updateAmbience(dt) {
    if (!G.world) return;
    var u = G.world.u;
    var i;
    for (i = 0; i < G.clouds.length; i++) {
      var c = G.clouds[i];
      var sp = G.cloudSprites[c.sprite];
      c.x += c.speed * dt;
      if (sp && c.x > G.W + 0.2 * u) c.x = -sp.w * c.scale;
    }
    for (i = 0; i < G.birds.length; i++) {
      var b = G.birds[i];
      b.x += b.dir * b.speed * dt;
      if (b.x > G.W + u) b.x = -u;
      if (b.x < -u) b.x = G.W + u;
    }
    var th = theme();
    for (i = 0; i < Math.min(th.flies, G.flies.length); i++) {
      var f = G.flies[i];
      f.x += (f.vx + Math.sin(G.t * 0.9 + f.ph) * 0.4 * u) * dt;
      f.y += (f.vy + Math.cos(G.t * 1.3 + f.ph) * 0.3 * u) * dt;
      if (f.x < -u) f.x = G.W + u;
      if (f.x > G.W + u) f.x = -u;
      if (f.y < G.H * 0.2 || f.y > G.H * 0.95) f.vy = -f.vy;
    }
    // La nuit, un hibou hulule de temps en temps.
    if (th.owl && (G.status === 'play' || G.status === 'ready')) {
      G.owlT -= dt;
      if (G.owlT <= 0) {
        G.owlT = 14 + Math.random() * 16;
        Sound.play('owl');
      }
    }
  }

  function paintSky() {
    var key = [G.W, G.H, G.dpr, G.world ? G.world.u : 0, G.timeName].join(',');
    if (key === G.skyKey && G.sky) return;
    G.skyKey = key;
    var cv = G.sky || document.createElement('canvas');
    cv.width = Math.round(G.W * G.dpr);
    cv.height = Math.round(G.H * G.dpr);
    var c = cv.getContext('2d');
    c.setTransform(G.dpr, 0, 0, G.dpr, 0, 0);
    var W = G.W;
    var H = G.H;
    var u = G.world ? G.world.u : H * 0.075;
    var th = theme();
    var g = c.createLinearGradient(0, 0, 0, H);
    for (var i = 0; i < th.sky.length; i++) g.addColorStop(th.sky[i][0], th.sky[i][1]);
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    var gr;
    if (th.sun) {
      // Soleil, avec un halo plus large quand il est bas.
      var sx = W * th.sun.x;
      var sy = H * th.sun.y;
      var sr = th.sun.r * u;
      gr = 4 * sr;
      var glow = c.createRadialGradient(sx, sy, 0, sx, sy, gr);
      glow.addColorStop(0, 'rgba(' + th.sun.glow + ',0.95)');
      glow.addColorStop(0.3, 'rgba(' + th.sun.glow + ',0.45)');
      glow.addColorStop(1, 'rgba(' + th.sun.glow + ',0)');
      c.fillStyle = glow;
      c.fillRect(sx - gr, sy - gr, 2 * gr, 2 * gr);
      c.fillStyle = th.sun.color;
      c.beginPath();
      c.arc(sx, sy, sr, 0, Math.PI * 2);
      c.fill();
    }
    if (th.moon) {
      // Lune pleine, avec son halo et quelques taches.
      var mx = W * th.moon.x;
      var my = H * th.moon.y;
      var mr = th.moon.r * u;
      gr = 3.2 * mr;
      var mg = c.createRadialGradient(mx, my, 0, mx, my, gr);
      mg.addColorStop(0, 'rgba(200,215,255,0.4)');
      mg.addColorStop(1, 'rgba(200,215,255,0)');
      c.fillStyle = mg;
      c.fillRect(mx - gr, my - gr, 2 * gr, 2 * gr);
      c.fillStyle = '#f4f1dc';
      c.beginPath();
      c.arc(mx, my, mr, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = 'rgba(178,172,150,0.45)';
      [[-0.3, -0.2, 0.22], [0.25, 0.1, 0.16], [-0.05, 0.38, 0.12], [0.35, -0.35, 0.09]].forEach(function (k) {
        c.beginPath();
        c.arc(mx + k[0] * mr, my + k[1] * mr, k[2] * mr, 0, Math.PI * 2);
        c.fill();
      });
    }
    // Collines lointaines, pâles pour ne pas ressembler à des plateformes.
    hills(c, W, H, 0.17, 0.035, 1.3, th.hills[0]);
    hills(c, W, H, 0.1, 0.025, 2.1, th.hills[1]);
    G.sky = cv;
  }

  function hills(c, W, H, height, amp, freq, color) {
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(0, H);
    for (var x = 0; x <= W; x += 8) {
      var k = x / W;
      c.lineTo(x, H - H * (height + amp * Math.sin(k * Math.PI * 2 * freq + freq) + amp * 0.4 * Math.sin(k * 23 + freq)));
    }
    c.lineTo(W, H);
    c.closePath();
    c.fill();
  }

  // ---------- terrain : remplissages, herbe et décor, dessinés une fois ----------

  function pathPoly(c, pts, closed) {
    c.beginPath();
    for (var i = 0; i < pts.length; i++) {
      if (i) c.lineTo(pts[i][0], pts[i][1]);
      else c.moveTo(pts[i][0], pts[i][1]);
    }
    if (closed) c.closePath();
  }

  // Avance le long d'une ligne (de gauche à droite) par pas réguliers.
  // fn(x, y, nx, ny) reçoit la normale qui pointe vers le sol (vers le bas sur un sol plat).
  function walkChain(chain, step, fn) {
    var carry = 0;
    for (var i = 0; i < chain.length - 1; i++) {
      var a = chain[i];
      var b = chain[i + 1];
      var dx = b[0] - a[0];
      var dy = b[1] - a[1];
      var len = Math.sqrt(dx * dx + dy * dy);
      if (!len) continue;
      var d = carry;
      while (d <= len) {
        fn(a[0] + (dx * d) / len, a[1] + (dy * d) / len, -dy / len, dx / len);
        d += step;
      }
      carry = d - len;
    }
  }

  function offsetChain(chain, dist) {
    var n = chain.length;
    var normals = [];
    var i;
    for (i = 0; i < n - 1; i++) {
      var dx = chain[i + 1][0] - chain[i][0];
      var dy = chain[i + 1][1] - chain[i][1];
      var len = Math.sqrt(dx * dx + dy * dy) || 1;
      normals.push([-dy / len, dx / len]);
    }
    var out = [];
    for (i = 0; i < n; i++) {
      var a = normals[Math.max(0, i - 1)];
      var b = normals[Math.min(normals.length - 1, i)];
      var nx = a[0] + b[0];
      var ny = a[1] + b[1];
      var l = Math.sqrt(nx * nx + ny * ny) || 1;
      out.push([chain[i][0] + (nx / l) * dist, chain[i][1] + (ny / l) * dist]);
    }
    return out;
  }

  function makePattern(c, name, tileW, tileH, draw) {
    if (!has(name)) return null;
    var cv = document.createElement('canvas');
    cv.width = Math.max(4, Math.round(tileW * G.dpr));
    cv.height = Math.max(4, Math.round(tileH * G.dpr));
    var t = cv.getContext('2d');
    t.scale(G.dpr, G.dpr);
    draw(t, img[name], tileW, tileH);
    var p = c.createPattern(cv, 'repeat');
    // Le motif est à la résolution de l'écran : on le ramène en pixels CSS.
    if (p && p.setTransform && root.DOMMatrix) p.setTransform(new root.DOMMatrix([1 / G.dpr, 0, 0, 1 / G.dpr, 0, 0]));
    return p;
  }

  // Terre sans raccord, dans le style des tuiles : brun chaud et taches rondes. Les taches qui
  // débordent sont redessinées de l'autre côté, pour que le motif se répète sans couture.
  function dirtPattern(c, u) {
    var size = 2.4 * u;
    var cv = document.createElement('canvas');
    cv.width = cv.height = Math.max(8, Math.round(size * G.dpr));
    var t = cv.getContext('2d');
    t.scale(G.dpr, G.dpr);
    t.fillStyle = '#8d5a2c';
    t.fillRect(0, 0, size, size);
    var r = WORLD.rng(42);
    function dot(x, y, rad, color) {
      t.fillStyle = color;
      for (var ox = -1; ox <= 1; ox++) {
        for (var oy = -1; oy <= 1; oy++) {
          t.beginPath();
          t.arc(x + ox * size, y + oy * size, rad, 0, Math.PI * 2);
          t.fill();
        }
      }
    }
    var i;
    for (i = 0; i < 14; i++) dot(r() * size, r() * size, (0.12 + r() * 0.2) * u, 'rgba(160,104,60,0.35)');
    for (i = 0; i < 10; i++) dot(r() * size, r() * size, (0.04 + r() * 0.08) * u, 'rgba(66,36,15,0.6)');
    for (i = 0; i < 16; i++) dot(r() * size, r() * size, (0.015 + r() * 0.025) * u, 'rgba(205,150,100,0.5)');
    var p = c.createPattern(cv, 'repeat');
    if (p && p.setTransform && root.DOMMatrix) p.setTransform(new root.DOMMatrix([1 / G.dpr, 0, 0, 1 / G.dpr, 0, 0]));
    return p;
  }

  var FALLBACK = { herbe: '#8a5a2e', terre: '#8a5a2e', pierre: '#5d636b', bois: '#a8743f' };
  var RIM = {
    herbe: ['rgba(60,30,10,0.45)', '#4a2a12'], terre: ['rgba(60,30,10,0.45)', '#4a2a12'],
    pierre: ['rgba(10,12,18,0.5)', '#25282e'], bois: ['rgba(50,25,8,0.4)', '#4a2c12']
  };

  function paintTerrain() {
    var cv = G.terrain || document.createElement('canvas');
    cv.width = Math.round(G.W * G.dpr);
    cv.height = Math.round(G.H * G.dpr);
    var c = cv.getContext('2d');
    c.setTransform(G.dpr, 0, 0, G.dpr, 0, 0);
    c.clearRect(0, 0, G.W, G.H);
    G.terrain = cv;
    G.paintedKey = G.decoKey + '|' + G.timeName;
    var w = G.world;
    if (!w) return;
    var u = w.u;
    var pats = {
      dirt: dirtPattern(c, u),
      stone: makePattern(c, 'stone', 3.2 * u, 3.2 * u * (278 / 376), function (t, im, a, b) { t.drawImage(im, 0, 0, a, b); }),
      plank: makePattern(c, 'plank', 3.2 * u, 0.84 * u, function (t, im, a, b) {
        t.drawImage(im, 0, 0, a, b / 2);
        t.drawImage(im, -a / 2, b / 2, a, b / 2);
        t.drawImage(im, a / 2, b / 2, a, b / 2);
      })
    };
    var i;
    for (i = 0; i < w.pieces.length; i++) paintDecos(c, w.pieces[i], u, 'back');
    for (i = 0; i < w.pieces.length; i++) paintPiece(c, w.pieces[i], u, pats);
    for (i = 0; i < w.pieces.length; i++) paintDecos(c, w.pieces[i], u, 'front');
    // Lumière du moment : chaude l'après-midi, orangée le soir, bleue et sombre la nuit.
    var tint = theme().tint;
    if (tint) {
      c.globalCompositeOperation = 'source-atop';
      c.fillStyle = tint;
      c.fillRect(0, 0, G.W, G.H);
      c.globalCompositeOperation = 'source-over';
    }
  }

  function paintPiece(c, p, u, pats) {
    // L'eau, la lave et les planches fragiles bougent : dessinées à chaque image.
    if (WORLD.HAZARD[p.mat] || p.mat === 'fragile') return;
    if (p.mat === 'nuage') {
      paintCloudPiece(c, p, u);
      return;
    }
    if (p.mat === 'glace') {
      paintIce(c, p, u);
      return;
    }
    if (p.mat === 'trampo') {
      paintTrampo(c, p, u);
      return;
    }
    if (WORLD.BELT[p.mat]) {
      paintBelt(c, p, u);
      return;
    }
    var fill = p.mat === 'pierre' ? pats.stone : p.mat === 'bois' ? pats.plank : pats.dirt;
    pathPoly(c, p.poly, true);
    c.fillStyle = fill || FALLBACK[p.mat];
    c.fill();
    // Bord intérieur plus sombre, puis contour : la forme se détache du ciel.
    c.save();
    pathPoly(c, p.poly, true);
    c.clip();
    c.lineJoin = 'round';
    c.strokeStyle = RIM[p.mat][0];
    c.lineWidth = 0.3 * u;
    pathPoly(c, p.poly, true);
    c.stroke();
    c.restore();
    c.strokeStyle = RIM[p.mat][1];
    c.lineWidth = Math.max(1.5, 0.045 * u);
    c.lineJoin = 'round';
    pathPoly(c, p.poly, true);
    c.stroke();
    for (var i = 0; i < p.tops.length; i++) {
      if (p.mat === 'herbe') paintGrass(c, p.tops[i], u);
      else paintTopLine(c, p.tops[i], u, p.mat === 'pierre' ? '#c9d0d6' : p.mat === 'bois' ? '#d6a46a' : '#b07a45');
    }
  }

  // Glace : bleu translucide, reflets en biais, dessus givré.
  function paintIce(c, p, u) {
    var b = p.bbox;
    var g = c.createLinearGradient(0, b.y0, 0, b.y1);
    g.addColorStop(0, '#d8f6ff');
    g.addColorStop(0.5, '#8fd6f2');
    g.addColorStop(1, '#4f9fd0');
    pathPoly(c, p.poly, true);
    c.fillStyle = g;
    c.fill();
    c.save();
    pathPoly(c, p.poly, true);
    c.clip();
    c.strokeStyle = 'rgba(255,255,255,0.45)';
    c.lineWidth = 0.07 * u;
    for (var x = b.x0 - (b.y1 - b.y0); x < b.x1; x += 0.9 * u) {
      c.beginPath();
      c.moveTo(x, b.y1);
      c.lineTo(x + (b.y1 - b.y0) * 0.8, b.y0);
      c.stroke();
    }
    c.strokeStyle = 'rgba(40,110,160,0.5)';
    c.lineWidth = 0.2 * u;
    pathPoly(c, p.poly, true);
    c.stroke();
    c.restore();
    c.strokeStyle = '#2f7fae';
    c.lineWidth = Math.max(1.5, 0.045 * u);
    c.lineJoin = 'round';
    pathPoly(c, p.poly, true);
    c.stroke();
    for (var i = 0; i < p.tops.length; i++) {
      c.lineCap = 'round';
      c.strokeStyle = '#ffffff';
      c.lineWidth = 0.13 * u;
      pathPoly(c, offsetChain(p.tops[i], 0.05 * u), false);
      c.stroke();
      // Petits glaçons sous le bord du dessus.
      c.fillStyle = 'rgba(235,252,255,0.9)';
      var r = WORLD.rng(WORLD.hashStr(p.id + 'ice' + i));
      walkChain(p.tops[i], 0.35 * u, function (x, y, nx, ny) {
        var len = (0.1 + r() * 0.16) * u;
        c.beginPath();
        c.moveTo(x - 0.05 * u, y + 0.1 * u);
        c.lineTo(x + 0.05 * u, y + 0.1 * u);
        c.lineTo(x + nx * len, y + 0.1 * u + ny * len);
        c.closePath();
        c.fill();
      });
    }
  }

  // Trampoline : un socle sombre, des ressorts et une toile rayée rouge et blanc sur le dessus.
  function paintTrampo(c, p, u) {
    pathPoly(c, p.poly, true);
    c.fillStyle = '#3b3346';
    c.fill();
    c.strokeStyle = '#1d1824';
    c.lineWidth = Math.max(1.5, 0.05 * u);
    c.stroke();
    for (var i = 0; i < p.tops.length; i++) {
      var chain = p.tops[i];
      // Ressorts.
      c.strokeStyle = '#c8ccd6';
      c.lineWidth = Math.max(1, 0.04 * u);
      walkChain(chain, 0.5 * u, function (x, y) {
        c.beginPath();
        for (var k = 0; k <= 6; k++) {
          var yy = y + 0.14 * u + k * 0.05 * u;
          var xx = x + (k % 2 ? 0.08 : -0.08) * u;
          if (k) c.lineTo(xx, yy);
          else c.moveTo(xx, yy);
        }
        c.stroke();
      });
      // Toile : bandes alternées le long du dessus.
      var stripe = 0;
      var prev = null;
      c.lineCap = 'butt';
      c.lineWidth = 0.2 * u;
      walkChain(chain, 0.3 * u, function (x, y, nx, ny) {
        var q = [x + nx * 0.06 * u, y + ny * 0.06 * u];
        if (prev) {
          c.strokeStyle = stripe++ % 2 ? '#ffffff' : '#ff3f7f';
          c.beginPath();
          c.moveTo(prev[0], prev[1]);
          c.lineTo(q[0], q[1]);
          c.stroke();
        }
        prev = q;
      });
    }
  }

  // Tapis roulant : une bande de caoutchouc sur des rouleaux ; les flèches qui défilent sont
  // dessinées à chaque image (drawBelts).
  function paintBelt(c, p, u) {
    pathPoly(c, p.poly, true);
    c.fillStyle = '#4a4f5a';
    c.fill();
    c.strokeStyle = '#23262d';
    c.lineWidth = Math.max(1.5, 0.05 * u);
    c.stroke();
    for (var i = 0; i < p.tops.length; i++) {
      c.strokeStyle = '#1b1d22';
      c.lineCap = 'round';
      c.lineWidth = 0.2 * u;
      pathPoly(c, offsetChain(p.tops[i], 0.08 * u), false);
      c.stroke();
      walkChain(p.tops[i], 0.55 * u, function (x, y, nx, ny) {
        var cx = x + nx * 0.3 * u;
        var cy = y + ny * 0.3 * u;
        c.fillStyle = '#9aa1ad';
        c.beginPath();
        c.arc(cx, cy, 0.1 * u, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = '#5d636e';
        c.beginPath();
        c.arc(cx, cy, 0.035 * u, 0, Math.PI * 2);
        c.fill();
      });
    }
  }

  function paintTopLine(c, chain, u, color) {
    c.lineJoin = 'round';
    c.lineCap = 'round';
    c.strokeStyle = color;
    c.lineWidth = 0.08 * u;
    pathPoly(c, offsetChain(chain, 0.04 * u), false);
    c.stroke();
  }

  function paintGrass(c, chain, u) {
    if (chain.length < 2) return;
    c.lineJoin = 'round';
    c.lineCap = 'round';
    c.strokeStyle = '#4e8a1d';
    c.lineWidth = 0.34 * u;
    pathPoly(c, offsetChain(chain, 0.15 * u), false);
    c.stroke();
    c.strokeStyle = '#72b52a';
    c.lineWidth = 0.28 * u;
    pathPoly(c, offsetChain(chain, 0.11 * u), false);
    c.stroke();
    // Bord inférieur festonné, comme sur les tuiles.
    c.fillStyle = '#4e8a1d';
    walkChain(chain, 0.22 * u, function (x, y, nx, ny) {
      c.beginPath();
      c.arc(x + nx * 0.28 * u, y + ny * 0.28 * u, 0.085 * u, 0, Math.PI * 2);
      c.fill();
    });
    c.fillStyle = '#72b52a';
    walkChain(chain, 0.22 * u, function (x, y, nx, ny) {
      c.beginPath();
      c.arc(x + nx * 0.25 * u, y + ny * 0.25 * u, 0.085 * u, 0, Math.PI * 2);
      c.fill();
    });
    c.strokeStyle = '#a9db4a';
    c.lineWidth = 0.09 * u;
    pathPoly(c, offsetChain(chain, 0.035 * u), false);
    c.stroke();
    // Brins d'herbe au-dessus du sol.
    var r = WORLD.rng(Math.round(chain[0][0] * 7 + chain[0][1] * 13));
    c.strokeStyle = '#8fcb3c';
    c.lineWidth = Math.max(1, 0.035 * u);
    c.beginPath();
    walkChain(chain, 0.16 * u, function (x, y, nx, ny) {
      var hgt = (0.05 + r() * 0.09) * u;
      var lean = (r() - 0.5) * 0.06 * u;
      c.moveTo(x, y + 0.02 * u);
      c.lineTo(x - nx * hgt + lean, y - ny * hgt);
    });
    c.stroke();
  }

  function paintCloudPiece(c, p, u) {
    var outline = p.poly.concat([p.poly[0]]);
    c.fillStyle = 'rgba(160,190,225,0.9)';
    walkChain(outline, 0.3 * u, function (x, y) {
      c.beginPath();
      c.arc(x, y + 0.06 * u, 0.24 * u, 0, Math.PI * 2);
      c.fill();
    });
    pathPoly(c, p.poly, true);
    c.fill();
    c.fillStyle = '#ffffff';
    walkChain(outline, 0.3 * u, function (x, y) {
      c.beginPath();
      c.arc(x, y, 0.22 * u, 0, Math.PI * 2);
      c.fill();
    });
    pathPoly(c, p.poly, true);
    c.fill();
  }

  // Endroits réguliers, un peu aléatoires mais stables, le long des dessus presque plats d'une forme.
  function decoSpots(p, kind, spacing, max, u) {
    var pts = [];
    for (var i = 0; i < p.tops.length; i++) {
      walkChain(p.tops[i], 0.1 * u, function (x, y, nx, ny) {
        if (ny > 0.88 && x > 0 && x < G.W) pts.push([x, y]);
      });
    }
    // Au moins un élément quand le décor est demandé et que le dessus est assez long.
    var length = pts.length * 0.1 * u;
    var n = Math.min(max, Math.max(length >= 1.2 * u ? 1 : 0, Math.floor(length / spacing)));
    var r = WORLD.rng(WORLD.hashStr(p.id + ':' + kind));
    var out = [];
    for (var k = 0; k < n; k++) {
      var frac = (k + 0.2 + 0.6 * r()) / n;
      var q = pts[Math.min(pts.length - 1, Math.floor(frac * pts.length))];
      out.push({ x: q[0], y: q[1], r: r(), s: r() });
    }
    return out;
  }

  function drawBase(c, name, x, y, hgt, flip) {
    if (!has(name)) return;
    var im = img[name];
    var w = (hgt * im.width) / im.height;
    if (flip) {
      c.save();
      c.translate(x, y);
      c.scale(-1, 1);
      c.drawImage(im, -w / 2, -hgt, w, hgt);
      c.restore();
    } else {
      c.drawImage(im, x - w / 2, y - hgt, w, hgt);
    }
  }

  var FLOWER_COLORS = ['#ff6b8b', '#ffd23f', '#ffffff', '#b388ff', '#ff9f43', '#6be0ff'];

  function paintDecos(c, p, u, layer) {
    if (!p.deco || !WORLD.DECORABLE[p.mat]) return;
    var d = p.deco;
    if (layer === 'back') {
      if (d.arbres) {
        decoSpots(p, 'arbres', 4.5 * u, 4, u).forEach(function (s) {
          drawBase(c, s.r < 0.5 ? 'tree1' : 'tree2', s.x, s.y + 0.12 * u, (2.4 + s.s * 0.9) * u, s.s < 0.5);
        });
      }
      if (d.rochers) {
        decoSpots(p, 'rochers', 5 * u, 3, u).forEach(function (s) {
          var name = s.r < 0.3 ? 'rock1' : s.r < 0.6 ? 'rock2' : s.r < 0.85 ? 'rock3' : 'rock_white';
          var hgt = name === 'rock1' ? 1.15 * u : name === 'rock_white' ? 0.45 * u : 0.7 * u;
          drawBase(c, name, s.x, s.y + 0.1 * u, hgt * (0.85 + s.s * 0.3), s.s < 0.5);
        });
      }
      if (d.buissons) {
        decoSpots(p, 'buissons', 2.2 * u, 6, u).forEach(function (s) {
          var name = ['bush1', 'bush2', 'bush3', 'bush4'][Math.floor(s.r * 4)];
          drawBase(c, name, s.x, s.y + 0.1 * u, (0.45 + s.s * 0.25) * u, s.s < 0.5);
        });
      }
      return;
    }
    if (d.champignons) {
      decoSpots(p, 'champignons', 3 * u, 5, u).forEach(function (s) {
        drawBase(c, s.r < 0.5 ? 'mush_pink' : 'mush_red', s.x, s.y + 0.05 * u, (0.26 + s.s * 0.1) * u, false);
      });
    }
    if (d.fleurs) {
      decoSpots(p, 'fleurs', 0.6 * u, 24, u).forEach(function (s) {
        var hgt = (0.16 + s.s * 0.14) * u;
        var x = s.x;
        var top = s.y - hgt;
        var sway = (s.r - 0.5) * 0.08 * u;
        c.strokeStyle = '#3f8a24';
        c.lineWidth = Math.max(1, 0.03 * u);
        c.beginPath();
        c.moveTo(x, s.y + 0.04 * u);
        c.quadraticCurveTo(x, s.y - hgt * 0.5, x + sway, top);
        c.stroke();
        c.fillStyle = FLOWER_COLORS[Math.floor(s.r * FLOWER_COLORS.length)];
        for (var k = 0; k < 5; k++) {
          var a = (k / 5) * Math.PI * 2;
          c.beginPath();
          c.arc(x + sway + Math.cos(a) * 0.05 * u, top + Math.sin(a) * 0.05 * u, 0.045 * u, 0, Math.PI * 2);
          c.fill();
        }
        c.fillStyle = '#ffcf33';
        c.beginPath();
        c.arc(x + sway, top, 0.03 * u, 0, Math.PI * 2);
        c.fill();
      });
    }
  }

  // ---------- dessin à chaque image ----------

  // Image i d'une bande d'animation, en bas au centre de (x, y), haute de h.
  function drawFrame(c, name, i, x, y, h, flip, center) {
    if (!has(name)) return false;
    var m = atlas[name];
    var s = h / m.fh;
    var dw = m.fw * s;
    c.save();
    c.translate(x, center ? y + h / 2 : y);
    if (flip) c.scale(-1, 1);
    c.drawImage(img[name], (i % m.frames) * m.fw, 0, m.fw, m.fh, -dw / 2, -h, dw, h);
    c.restore();
    return true;
  }

  function drawWater(c, u) {
    var w = G.world;
    var wc = theme().water;
    for (var i = 0; i < w.hazards.length; i++) {
      var p = w.hazards[i];
      var lava = p.mat === 'lave';
      var g = c.createLinearGradient(0, p.bbox.y0, 0, p.bbox.y1);
      g.addColorStop(0, lava ? '#ffd23f' : wc[0]);
      g.addColorStop(lava ? 0.35 : 1, lava ? '#ff6a1a' : wc[1]);
      if (lava) g.addColorStop(1, '#9e1b08');
      c.fillStyle = g;
      pathPoly(c, p.poly, true);
      c.fill();
      if (lava) drawLavaGlow(c, p, u);
      c.strokeStyle = lava ? '#fff1a0' : wc[2];
      c.lineWidth = 0.07 * u;
      c.lineCap = 'round';
      for (var k = 0; k < p.tops.length; k++) {
        c.beginPath();
        var first = true;
        walkChain(p.tops[k], 0.12 * u, function (x, y, nx, ny) {
          var wave = Math.sin(G.t * 3 + x / (0.35 * u)) * 0.05 * u + 0.06 * u;
          if (first) c.moveTo(x + nx * wave, y + ny * wave);
          else c.lineTo(x + nx * wave, y + ny * wave);
          first = false;
        });
        c.stroke();
      }
    }
  }

  // Lave : des taches qui bouillonnent et un halo chaud autour.
  function drawLavaGlow(c, p, u) {
    var b = p.bbox;
    c.save();
    pathPoly(c, p.poly, true);
    c.clip();
    var r = WORLD.rng(WORLD.hashStr(p.id + 'lave'));
    for (var k = 0; k < 10; k++) {
      var bx = b.x0 + r() * (b.x1 - b.x0);
      var by = b.y0 + r() * (b.y1 - b.y0);
      var ph = (G.t * (0.4 + r() * 0.5) + r()) % 1;
      var rad = (0.15 + 0.3 * ph) * u;
      c.fillStyle = 'rgba(255,230,120,' + (0.45 * (1 - ph)).toFixed(3) + ')';
      c.beginPath();
      c.arc(bx, by, rad, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
    // Halo chaud autour de la lave (plus fin en qualité moyenne, aucun en basse).
    var hw = glowR(0, 0.35 * u);
    if (!hw) return;
    c.strokeStyle = 'rgba(255,120,40,' + (0.25 + 0.1 * Math.sin(G.t * 3)).toFixed(3) + ')';
    c.lineWidth = hw;
    pathPoly(c, p.poly, true);
    c.stroke();
  }

  // Planches fragiles : elles tremblent avant de tomber ; tombées, seul un contour pâle reste,
  // qui clignote juste avant leur retour.
  function drawFragiles(c, u) {
    for (var i = 0; i < G.fragiles.length; i++) {
      var p = G.fragiles[i];
      if (p.gone) {
        if (p.back < 1 && Math.floor(G.t * FX.hz(5) * 2) % 2) continue;
        c.save();
        if (c.setLineDash) c.setLineDash([0.15 * u, 0.12 * u]);
        c.strokeStyle = 'rgba(255,230,180,0.35)';
        c.lineWidth = Math.max(1, 0.04 * u);
        pathPoly(c, p.poly, true);
        c.stroke();
        c.restore();
        continue;
      }
      var shake = p.crumble > 0 ? FX.shake(Math.sin(G.t * 70) * 0.05 * u) : 0;
      c.save();
      c.translate(shake, 0);
      pathPoly(c, p.poly, true);
      c.fillStyle = '#c99a5e';
      c.fill();
      c.save();
      pathPoly(c, p.poly, true);
      c.clip();
      // Planches et fissures.
      c.strokeStyle = 'rgba(90,55,20,0.55)';
      c.lineWidth = Math.max(1, 0.03 * u);
      for (var x = p.bbox.x0 + 0.6 * u; x < p.bbox.x1; x += 0.8 * u) {
        c.beginPath();
        c.moveTo(x, p.bbox.y0);
        c.lineTo(x + 0.1 * u, p.bbox.y1);
        c.stroke();
      }
      c.strokeStyle = 'rgba(60,35,10,0.7)';
      var r = WORLD.rng(WORLD.hashStr(p.id + 'crack'));
      for (var k = 0; k < 4; k++) {
        var cx = p.bbox.x0 + r() * (p.bbox.x1 - p.bbox.x0);
        var cy = p.bbox.y0 + r() * (p.bbox.y1 - p.bbox.y0);
        c.beginPath();
        c.moveTo(cx, cy);
        c.lineTo(cx + 0.15 * u, cy + 0.1 * u);
        c.lineTo(cx + 0.1 * u, cy + 0.25 * u);
        c.stroke();
      }
      c.restore();
      c.strokeStyle = p.crumble > 0 ? '#ff7a3d' : '#5e3a16';
      c.lineWidth = Math.max(1.5, 0.05 * u);
      pathPoly(c, p.poly, true);
      c.stroke();
      for (var t = 0; t < p.tops.length; t++) paintTopLine(c, p.tops[t], u, '#f0cf98');
      c.restore();
    }
  }

  // Flèches qui défilent sur les tapis roulants, dans le sens où ils emportent.
  function drawBelts(c, u) {
    var w = G.world;
    for (var i = 0; i < w.pieces.length; i++) {
      var p = w.pieces[i];
      var speed = WORLD.BELT[p.mat];
      if (!speed) continue;
      var dir = speed > 0 ? 1 : -1;
      for (var k = 0; k < p.tops.length; k++) {
        var chain = p.tops[k];
        var len = 0;
        for (var j = 0; j < chain.length - 1; j++) len += Math.sqrt(Math.pow(chain[j + 1][0] - chain[j][0], 2) + Math.pow(chain[j + 1][1] - chain[j][1], 2));
        var gap = 0.7 * u;
        var off = ((G.t * Math.abs(speed) * u) % gap) * dir;
        c.strokeStyle = 'rgba(255,214,90,0.85)';
        c.lineWidth = Math.max(1.5, 0.05 * u);
        c.lineCap = 'round';
        for (var d = off - gap; d < len + gap; d += gap) {
          if (d < 0.15 * u || d > len - 0.15 * u) continue;
          var q = CURVE_AT(chain, d);
          if (!q) continue;
          var x = q[0];
          var y = q[1] + 0.08 * u;
          c.beginPath();
          c.moveTo(x - dir * 0.08 * u, y - 0.06 * u);
          c.lineTo(x + dir * 0.04 * u, y);
          c.lineTo(x - dir * 0.08 * u, y + 0.06 * u);
          c.stroke();
        }
      }
    }
  }

  // Point d'une ligne brisée à la distance d de son début.
  function CURVE_AT(chain, d) {
    for (var i = 0; i < chain.length - 1; i++) {
      var dx = chain[i + 1][0] - chain[i][0];
      var dy = chain[i + 1][1] - chain[i][1];
      var l = Math.sqrt(dx * dx + dy * dy);
      if (d <= l) return [chain[i][0] + (dx * d) / (l || 1), chain[i][1] + (dy * d) / (l || 1)];
      d -= l;
    }
    return null;
  }

  // Porte d'un passage : une arche de pierre et un tourbillon de la couleur de sa paire.
  // Un passage secret pas encore trouvé ne laisse voir que quelques reflets.
  function drawDoors(c, u) {
    for (var i = 0; i < G.doors.length; i++) {
      var d = G.doors[i];
      var x = d.x;
      var y = d.y;
      if (d.secret && !d.found) {
        for (var k = 0; k < 3; k++) {
          var a = 0.5 + 0.5 * Math.sin(G.t * 2.3 + k * 2.1 + i);
          if (a < 0.75) continue;
          star(c, x + (k - 1) * 0.25 * u, y - (0.4 + 0.3 * k) * u, 0.06 * u * a, 'rgba(255,240,170,' + (0.5 * a).toFixed(2) + ')');
        }
        continue;
      }
      var w = 0.4 * u;
      var top = y - 1.25 * u;
      var col = doorColor(d);
      c.save();
      c.beginPath();
      c.moveTo(x - w, y);
      c.lineTo(x - w, top + w);
      c.arc(x, top + w, w, Math.PI, 0);
      c.lineTo(x + w, y);
      c.closePath();
      var g = c.createRadialGradient(x, y - 0.6 * u, 0, x, y - 0.6 * u, 0.9 * u);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.25, col);
      g.addColorStop(1, '#120a26');
      c.fillStyle = g;
      c.fill();
      c.clip();
      // Tourbillon.
      c.fillStyle = 'rgba(255,255,255,0.7)';
      for (var s = 0; s < 14; s++) {
        var ang = G.t * 2.4 + s * 0.9;
        var rad = (0.06 + (s / 14) * 0.38) * u;
        c.beginPath();
        c.arc(x + Math.cos(ang) * rad, y - 0.6 * u + Math.sin(ang) * rad * 1.3, 0.03 * u, 0, Math.PI * 2);
        c.fill();
      }
      c.restore();
      c.strokeStyle = '#8b8f9a';
      c.lineWidth = 0.1 * u;
      c.beginPath();
      c.moveTo(x - w, y);
      c.lineTo(x - w, top + w);
      c.arc(x, top + w, w, Math.PI, 0);
      c.lineTo(x + w, y);
      c.stroke();
      var glr = d.glow > 0 ? glowR(0.5 * u, 1.6 * u) : 0;
      if (glr) {
        var gl = c.createRadialGradient(x, y - 0.6 * u, 0, x, y - 0.6 * u, glr);
        gl.addColorStop(0, 'rgba(255,255,255,' + (0.6 * d.glow).toFixed(2) + ')');
        gl.addColorStop(1, 'rgba(255,255,255,0)');
        c.fillStyle = gl;
        c.fillRect(x - glr, y - 0.6 * u - glr, 2 * glr, 2 * glr);
      }
    }
  }

  // Points de reprise : un petit mât avec une bannière, grise puis verte une fois touchée.
  function drawCheckpoints(c, u) {
    for (var i = 0; i < G.checkpoints.length; i++) {
      var cp = G.checkpoints[i];
      var x = cp.x;
      var y = cp.y;
      var top = y - 1.5 * u;
      var cr = cp.current ? glowR(0.4 * u, 1.2 * u) : 0;
      if (cr) {
        var g = c.createRadialGradient(x, y - 0.8 * u, 0, x, y - 0.8 * u, cr);
        g.addColorStop(0, 'rgba(125,255,168,0.35)');
        g.addColorStop(1, 'rgba(125,255,168,0)');
        c.fillStyle = g;
        c.fillRect(x - cr, y - 0.8 * u - cr, 2 * cr, 2 * cr);
      }
      c.strokeStyle = '#d9dde4';
      c.lineWidth = 0.07 * u;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x, top);
      c.stroke();
      c.fillStyle = cp.on ? '#3ddc6e' : '#8a8f99';
      c.beginPath();
      var wave = cp.on ? Math.sin(G.t * 6) * 0.05 * u : 0;
      c.moveTo(x, top + 0.05 * u);
      c.lineTo(x + 0.6 * u, top + 0.2 * u + wave);
      c.lineTo(x, top + 0.45 * u);
      c.closePath();
      c.fill();
      c.fillStyle = '#5a5f69';
      c.fillRect(x - 0.18 * u, y - 0.12 * u, 0.36 * u, 0.12 * u);
    }
  }

  // Clé dorée qui flotte, et coffre (fermé, ou ouvert avec un rayon de lumière).
  function drawKey(c, x, y, s, glow) {
    var kr = glow ? glowR(s, s * 2.2) : 0;
    if (kr) {
      var g = c.createRadialGradient(x, y, 0, x, y, kr);
      g.addColorStop(0, 'rgba(255,230,100,0.45)');
      g.addColorStop(1, 'rgba(255,230,100,0)');
      c.fillStyle = g;
      c.fillRect(x - kr, y - kr, 2 * kr, 2 * kr);
    }
    c.save();
    c.translate(x, y);
    c.rotate(-0.5);
    c.strokeStyle = '#ffcf3a';
    c.fillStyle = '#ffcf3a';
    c.lineWidth = s * 0.22;
    c.beginPath();
    c.arc(-s * 0.45, 0, s * 0.3, 0, Math.PI * 2);
    c.stroke();
    c.fillRect(-s * 0.18, -s * 0.1, s * 0.95, s * 0.2);
    c.fillRect(s * 0.5, s * 0.08, s * 0.13, s * 0.25);
    c.fillRect(s * 0.68, s * 0.08, s * 0.1, s * 0.18);
    c.restore();
  }

  function drawChest(c, u) {
    var ch = G.chest;
    var x = ch.x;
    var y = ch.y;
    var w = 0.85 * u;
    var h = 0.55 * u;
    if (ch.open) {
      var g = c.createLinearGradient(0, y - 3 * u, 0, y - h);
      g.addColorStop(0, 'rgba(255,240,160,0)');
      g.addColorStop(1, 'rgba(255,240,160,0.45)');
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(x - w * 0.4, y - h);
      c.lineTo(x + w * 0.4, y - h);
      c.lineTo(x + w * 0.9, y - 3 * u);
      c.lineTo(x - w * 0.9, y - 3 * u);
      c.closePath();
      c.fill();
    }
    c.fillStyle = '#7a4a1e';
    c.fillRect(x - w / 2, y - h, w, h);
    c.strokeStyle = '#f2c14e';
    c.lineWidth = 0.06 * u;
    c.strokeRect(x - w / 2, y - h, w, h);
    c.fillStyle = '#f2c14e';
    c.fillRect(x - 0.07 * u, y - h * 0.75, 0.14 * u, 0.18 * u);
    // Couvercle.
    c.fillStyle = '#8f5826';
    if (ch.open) {
      c.fillRect(x - w / 2, y - h - 0.42 * u, w, 0.14 * u);
    } else {
      c.beginPath();
      c.moveTo(x - w / 2, y - h);
      c.quadraticCurveTo(x, y - h - 0.4 * u, x + w / 2, y - h);
      c.closePath();
      c.fill();
      c.stroke();
    }
  }

  function drawCoin(c, x, y, r, spin) {
    var s = spin === undefined ? 1 : Math.max(0.15, Math.abs(Math.cos(spin)));
    c.save();
    c.translate(x, y);
    var gr = glowR(r, r * 2.2);
    if (gr) {
      var glow = c.createRadialGradient(0, 0, 0, 0, 0, gr);
      glow.addColorStop(0, 'rgba(255,220,80,0.35)');
      glow.addColorStop(1, 'rgba(255,220,80,0)');
      c.fillStyle = glow;
      c.fillRect(-gr, -gr, 2 * gr, 2 * gr);
    }
    c.scale(s, 1);
    var g = c.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
    g.addColorStop(0, '#fff6b0');
    g.addColorStop(0.55, '#f7c51e');
    g.addColorStop(1, '#c4860c');
    c.fillStyle = g;
    c.beginPath();
    c.arc(0, 0, r, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#d99a10';
    c.lineWidth = r * 0.16;
    c.beginPath();
    c.arc(0, 0, r * 0.66, 0, Math.PI * 2);
    c.stroke();
    c.fillStyle = 'rgba(255,255,255,0.85)';
    c.beginPath();
    c.arc(-r * 0.32, -r * 0.34, r * 0.16, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }

  // Cœur à ramasser : l'image des vies, avec un halo rose pour qu'on le voie de loin.
  function drawHeart(c, x, y, size) {
    var gr = glowR(size * 0.5, size * 1.1);
    if (gr) {
      var glow = c.createRadialGradient(x, y, 0, x, y, gr);
      glow.addColorStop(0, 'rgba(255,140,170,0.55)');
      glow.addColorStop(1, 'rgba(255,140,170,0)');
      c.fillStyle = glow;
      c.fillRect(x - gr, y - gr, 2 * gr, 2 * gr);
    }
    var s = size * (1 + 0.06 * Math.sin(G.t * 5));
    if (has('heart')) {
      c.drawImage(img.heart, x - s / 2, y - s / 2, s, s);
      return;
    }
    c.fillStyle = '#ff3b5c';
    c.beginPath();
    c.moveTo(x, y + s * 0.4);
    c.bezierCurveTo(x - s * 0.7, y - s * 0.05, x - s * 0.35, y - s * 0.6, x, y - s * 0.2);
    c.bezierCurveTo(x + s * 0.35, y - s * 0.6, x + s * 0.7, y - s * 0.05, x, y + s * 0.4);
    c.fill();
  }

  function star(c, x, y, r, color) {
    c.fillStyle = color;
    c.beginPath();
    for (var i = 0; i < 10; i++) {
      var a = -Math.PI / 2 + (i * Math.PI) / 5;
      var rr = i % 2 ? r * 0.45 : r;
      if (i) c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      else c.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    c.closePath();
    c.fill();
  }

  function drawGoal(c, u) {
    var x = G.goal.x;
    var y = G.goal.y;
    var top = y - 2.6 * u;
    var gr = glowR(0.8 * u, 2 * u);
    if (gr) {
      var glow = c.createRadialGradient(x, y - 1.3 * u, 0, x, y - 1.3 * u, gr);
      glow.addColorStop(0, 'rgba(255,240,170,0.35)');
      glow.addColorStop(1, 'rgba(255,240,170,0)');
      c.fillStyle = glow;
      c.fillRect(x - gr, y - 1.3 * u - gr, 2 * gr, 2 * gr);
    }
    c.fillStyle = '#6b6f78';
    c.fillRect(x - 0.28 * u, y - 0.22 * u, 0.56 * u, 0.24 * u);
    c.strokeStyle = '#e6ebf1';
    c.lineWidth = 0.09 * u;
    c.beginPath();
    c.moveTo(x, y - 0.2 * u);
    c.lineTo(x, top);
    c.stroke();
    c.fillStyle = '#ffd23f';
    c.beginPath();
    c.arc(x, top, 0.13 * u, 0, Math.PI * 2);
    c.fill();
    // Drapeau qui flotte, tourné vers le centre de l'image.
    var dir = x > G.W / 2 ? -1 : 1;
    var fw = 1.15 * u;
    var fh = 0.72 * u;
    c.fillStyle = '#ff6b3d';
    c.beginPath();
    var steps = 10;
    var i;
    for (i = 0; i <= steps; i++) {
      var k = i / steps;
      var wave = Math.sin(G.t * 6 - k * 4) * 0.08 * u * k;
      var px = x + dir * k * fw;
      if (i) c.lineTo(px, top + 0.12 * u + wave);
      else c.moveTo(px, top + 0.12 * u + wave);
    }
    for (i = steps; i >= 0; i--) {
      var k2 = i / steps;
      var wave2 = Math.sin(G.t * 6 - k2 * 4) * 0.08 * u * k2;
      c.lineTo(x + dir * k2 * fw, top + 0.12 * u + fh * (1 - 0.15 * k2) + wave2);
    }
    c.closePath();
    c.fill();
    star(c, x + dir * fw * 0.45, top + 0.12 * u + fh * 0.45 + Math.sin(G.t * 6 - 1.8) * 0.035 * u, 0.2 * u, '#fff4d6');
  }

  function drawHero(c, u, p) {
    var h = p.hero;
    var multi = G.players.length > 1;
    if (multi) {
      // Repère du joueur au-dessus de la tête : un petit triangle et son numéro, à sa couleur.
      var color = PLAYER_COLORS[p.n - 1];
      var top = h.y - 1.32 * u + Math.sin(G.t * 4 + p.n) * 0.04 * u;
      c.fillStyle = color;
      c.beginPath();
      c.moveTo(h.x - 0.13 * u, top);
      c.lineTo(h.x + 0.13 * u, top);
      c.lineTo(h.x, top + 0.15 * u);
      c.closePath();
      c.fill();
      text(c, 'J' + p.n, h.x, top - 0.2 * u, 0.3 * u, 'center', color);
    }
    var light = theme().light;
    var lr = light ? glowR(0.5 * u, 1.7 * u) : 0;
    if (lr) {
      var cy = h.y - 0.5 * u;
      var lg = c.createRadialGradient(h.x, cy, 0, h.x, cy, lr);
      lg.addColorStop(0, 'rgba(255,226,160,' + (0.3 * light).toFixed(2) + ')');
      lg.addColorStop(1, 'rgba(255,226,160,0)');
      c.fillStyle = lg;
      c.fillRect(h.x - lr, cy - lr, 2 * lr, 2 * lr);
    }
    if (h.inv > 0 && Math.floor(G.t * FX.hz(6) * 2) % 2 === 0) return;
    if (h.onGround) {
      c.fillStyle = 'rgba(0,0,0,0.22)';
      c.save();
      c.translate(h.x, h.y);
      c.scale(1, 0.3);
      c.beginPath();
      c.arc(0, 0, 0.3 * u, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }
    var shooting = h.shootT > 0;
    var f;
    if (!h.onGround) f = h.vy < 0 ? (shooting ? 14 : 6) : (shooting ? 15 : 7);
    else if (Math.abs(h.vx) > 0.3 * u) f = (shooting ? 8 : 0) + (Math.floor(h.anim) % 6);
    else f = shooting ? 8 : 0;
    if (!drawFrame(c, heroSheet(p.n), f, h.x, h.y + 0.02 * u, 1.06 * u, h.face < 0)) {
      c.fillStyle = p.n > 1 ? PLAYER_COLORS[p.n - 1] : '#e8f4ff';
      c.fillRect(h.x - h.w / 2, h.y - h.h, h.w, h.h);
    }
  }

  function drawFlies(c, u) {
    var n = Math.min(theme().flies, G.flies.length);
    for (var i = 0; i < n; i++) {
      var f = G.flies[i];
      var a = 0.5 + 0.5 * Math.sin(G.t * 2.4 + f.ph * 3);
      if (a < 0.08) continue;
      // Qualité basse : un simple point lumineux, sans halo.
      var r = glowR(0.06 * u, 0.32 * u);
      if (!r) {
        c.fillStyle = 'rgba(230,255,150,' + (0.95 * a).toFixed(2) + ')';
        c.fillRect(f.x - 0.04 * u, f.y - 0.04 * u, 0.08 * u, 0.08 * u);
        continue;
      }
      var g = c.createRadialGradient(f.x, f.y, 0, f.x, f.y, r);
      g.addColorStop(0, 'rgba(230,255,150,' + (0.95 * a).toFixed(2) + ')');
      g.addColorStop(0.25, 'rgba(200,255,110,' + (0.45 * a).toFixed(2) + ')');
      g.addColorStop(1, 'rgba(200,255,110,0)');
      c.fillStyle = g;
      c.fillRect(f.x - r, f.y - r, 2 * r, 2 * r);
    }
  }

  function drawOrbs(c, u) {
    for (var i = 0; i < G.orbs.length; i++) {
      var o = G.orbs[i];
      var g = c.createRadialGradient(o.x, o.y, 0, o.x, o.y, 0.3 * u);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.35, 'rgba(127,243,255,0.9)');
      g.addColorStop(1, 'rgba(127,243,255,0)');
      c.fillStyle = g;
      c.fillRect(o.x - 0.3 * u, o.y - 0.3 * u, 0.6 * u, 0.6 * u);
    }
  }

  function fontOf(size, display) {
    return display
      ? '900 ' + Math.round(size) + 'px Unbounded, "Arial Black", Impact, sans-serif'
      : '700 ' + Math.round(size) + 'px "Space Grotesk", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  }

  // Largeur de l'image où l'on dessine, dans les unités du dessin en cours (pixels CSS, ou plus petites
  // dans un dessin agrandi).
  function viewWidth(c) {
    var cv = c.canvas;
    if (!cv || !cv.width) return 0;
    var sx = 0;
    if (c.getTransform) {
      var m = c.getTransform();
      sx = Math.sqrt(m.a * m.a + m.b * m.b);
    }
    if (!sx) sx = G.dpr || root.devicePixelRatio || 1;
    return cv.width / sx;
  }

  // Textes sur le mur, aux polices de la charte (theme.css). display : les grands titres, en Unbounded
  // cerné d'encre ; sinon Space Grotesk, plus étroite, pour le score et les messages.
  // La taille suit « Taille du texte sur le mur » (réglages généraux) ; un texte agrandi qui ne tiendrait
  // plus dans l'image est ramené à sa largeur (jamais plus petit que sa taille d'origine).
  function text(c, str, x, y, size, align, color, display) {
    var S = textScale();
    if (S !== 1) {
      var base = size;
      size *= S;
      var room = viewWidth(c) * 0.94;
      if (S > 1 && room > 0) {
        c.font = fontOf(size, display);
        var w = c.measureText(str).width;
        if (w > room) size = Math.max(base, (size * room) / w);
      }
    }
    c.font = fontOf(size, display);
    c.textAlign = align;
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    c.lineWidth = Math.max(2, size * (display ? 0.24 : 0.2));
    c.strokeStyle = display ? '#020203' : 'rgba(10,30,60,0.75)';
    c.strokeText(str, x, y);
    c.fillStyle = color || '#ffffff';
    c.fillText(str, x, y);
  }

  function drawHud(c, u) {
    var pad = 0.35 * u;
    var multi = G.players.length > 1;
    // Seul : une rangée de cœurs, comme avant. À plusieurs : une rangée plus petite par joueur.
    var hs = (multi ? 0.36 : 0.5) * u;
    // Texte agrandi (réglages généraux) : les lignes s'écartent d'autant.
    var S = textScale();
    var y = pad;
    for (var j = 0; j < G.players.length; j++) {
      var p = G.players[j];
      var x = pad;
      if (multi) {
        text(c, 'J' + p.n, x, y + hs / 2, 0.3 * u, 'left', PLAYER_COLORS[p.n - 1]);
        x += 0.5 * u * S;
      }
      if (G.versus) {
        text(c, (multi ? '' : 'J' + p.n + ' ') + '★ ' + (p.wins || 0) + (p.line || ''), x, y + hs / 2, 0.32 * u, 'left', PLAYER_COLORS[p.n - 1]);
      } else if (p.out) {
        text(c, 'KO', x, y + hs / 2, 0.3 * u, 'left', '#c9c9d1');
      } else {
        var slots = Math.max(startLives(), p.lives);
        for (var i = 0; i < slots; i++) {
          c.globalAlpha = i < p.lives ? 1 : 0.22;
          if (has('heart')) c.drawImage(img.heart, x + i * hs * 1.15, y, hs, hs);
        }
        c.globalAlpha = 1;
      }
      y += hs * 1.2 * (multi ? S : 1);
    }
    if (G.versus) {
      text(c, WORLD.GAME_MODE_LABELS[G.settings.mode] || '', G.W - pad, pad + 0.25 * u * S, 0.4 * u, 'right');
      text(c, 'Manche ' + G.level + (G.settings.levels > 0 ? ' / ' + G.settings.levels : ''), G.W - pad, pad + 0.8 * u * S, 0.34 * u, 'right', '#fff4c2');
      return;
    }
    drawCoin(c, pad + 0.24 * u, y + 0.42 * u - 0.2 * u, 0.2 * u);
    text(c, '× ' + G.coins, pad + 0.56 * u, y + 0.44 * u - 0.2 * u, 0.4 * u, 'left');
    if (G.hasKey) drawKey(c, pad + 1.9 * u * S, y + 0.22 * u, 0.3 * u, false);
    text(c, 'Score ' + G.score, G.W - pad, pad + 0.25 * u * S, 0.42 * u, 'right');
    text(c, 'Niveau ' + G.level + (G.settings.levels > 0 ? ' / ' + G.settings.levels : ''), G.W - pad, pad + 0.8 * u * S, 0.34 * u, 'right', '#fff4c2');
  }

  // ---------- l'explication avant de jouer (aussi utilisée par les petits jeux) ----------

  // Coupe un texte en lignes d'au plus n caractères, sans couper les mots.
  function wrapLines(str, n) {
    var words = String(str || '').split(' ');
    var lines = [];
    var cur = '';
    for (var i = 0; i < words.length; i++) {
      var next = cur ? cur + ' ' + words[i] : words[i];
      if (next.length > n && cur) {
        lines.push(cur);
        cur = words[i];
      } else cur = next;
    }
    if (cur) lines.push(cur);
    return lines;
  }

  // o : { W, H, u, t, left, max, icon, label, sub, hint, controls, players: [{ n, color }] }.
  // Les cartes des joueurs clignotent deux fois par seconde, au rythme de leurs manettes.
  function drawIntro(c, o) {
    var cx = o.W / 2;
    var i;
    // Texte agrandi (« Taille du texte sur le mur ») : text() agrandit chaque ligne de S, la mise en page
    // s'écarte d'autant. U est l'unité de la mise en page, u celle des tailles données à text() (U = u × S).
    var S = textScale();
    // Tout tient dans la zone de jeu, même basse : la taille suit la place disponible.
    var U = o.u * S;
    var lines = [];
    for (var pass = 0; pass < 2; pass++) {
      var width = Math.min(o.W * 0.86, 22 * U);
      lines = wrapLines(o.hint, Math.max(18, Math.floor(width / (0.4 * U * 0.52))));
      U = Math.min(o.u * S, o.H / (7.6 + 0.52 * lines.length), o.W / 14);
    }
    var u = U / S;
    var total = 7.2 + 0.52 * lines.length;
    var y = Math.max(0.2 * U, (o.H - total * U) / 2);
    c.save();
    c.fillStyle = 'rgba(8,6,24,0.95)';
    c.fillRect(0, 0, o.W, o.H);
    c.globalAlpha = Math.min(1, (o.max - o.left) * 3);
    if (o.icon) text(c, o.icon, cx, y + 0.6 * U, 1 * u, 'center', '#ffffff');
    text(c, o.label, cx, y + 1.65 * U, Math.min(0.9 * u, o.W / (o.label.length * 0.8)), 'center', '#ffd426', true);
    if (o.sub) text(c, o.sub, cx, y + 2.35 * U, 0.34 * u, 'center', '#5ff2ff');
    y += 3.1 * U;
    for (i = 0; i < lines.length; i++) text(c, lines[i], cx, y + i * 0.52 * U, 0.4 * u, 'center', '#fff4c2');
    y += lines.length * 0.52 * U + 0.25 * U;
    if (o.controls) text(c, o.controls, cx, y, Math.min(0.32 * u, o.W / (o.controls.length * 0.55)), 'center', '#ffffff');
    y += 0.95 * U;
    var list = (o.players || []).filter(function (p) { return p.n; });
    if (list.length) {
      var cw = Math.min(3 * U, (o.W * 0.86) / list.length);
      var x0 = cx - (list.length * cw) / 2;
      var on = Math.floor(o.t * FX.hz(2) * 2) % 2 === 0;
      for (i = 0; i < list.length; i++) {
        var p = list[i];
        var color = p.color || PLAYER_COLORS[p.n - 1];
        var bx = x0 + i * cw + 0.1 * U;
        // Le pseudo (petits jeux), avec le symbole du joueur en mode daltonien.
        var label = (p.sym && root.REGLAGES && root.REGLAGES.safeColors && root.REGLAGES.safeColors() ? p.sym + ' ' : '') + (p.name || 'Joueur ' + p.n);
        // Texte agrandi : le nom reste dans sa carte (sans devenir plus petit qu'à la taille normale).
        var ts = S > 1 ? Math.max(0.34 * u / S, Math.min(0.34 * u, (cw - 0.3 * U) / (label.length * 0.75 * S))) : 0.34 * u;
        c.fillStyle = on ? color : 'rgba(255,255,255,0.08)';
        c.strokeStyle = color;
        c.lineWidth = Math.max(2, 0.06 * U);
        c.fillRect(bx, y - 0.38 * U, cw - 0.2 * U, 0.76 * U);
        c.strokeRect(bx, y - 0.38 * U, cw - 0.2 * U, 0.76 * U);
        text(c, label, bx + (cw - 0.2 * U) / 2, y + 0.02 * U, ts, 'center', on ? '#1a1030' : color, true);
      }
      text(c, 'Ta manette clignote de ta couleur', cx, y + 0.7 * U, 0.26 * u, 'center', '#c9c2ff');
    } else {
      text(c, 'Ouvre la manette sur ton téléphone pour jouer', cx, y, 0.32 * u, 'center', '#ff8a8a');
    }
    y += 1.4 * U;
    var bw = Math.min(o.W * 0.5, 10 * U);
    c.fillStyle = 'rgba(255,255,255,0.15)';
    c.fillRect(cx - bw / 2, y + 0.35 * U, bw, 0.12 * U);
    c.fillStyle = '#5ff2ff';
    c.fillRect(cx - bw / 2, y + 0.35 * U, (bw * o.left) / (o.max || 1), 0.12 * U);
    c.globalAlpha = 0.65 + 0.35 * Math.sin(o.t * 5);
    text(c, o.skip || 'Appuie sur Tir pour passer', cx, y, 0.32 * u, 'center', '#ffffff');
    c.restore();
  }

  // La règle de chaque mode, et ses boutons.
  var MODE_HINTS = {
    aventure: 'On joue ensemble : sautez de meuble en meuble jusqu\'au drapeau, ramassez les pièces et évitez les loups.',
    course: 'Course au drapeau : le premier qui touche le drapeau gagne la manche.',
    loup: 'Le loup touche un autre joueur pour lui passer le rôle. À la fin du temps, celui qui est le loup a perdu.',
    lave: 'Les meubles rougissent puis brûlent : saute vite sur un autre ! Le dernier debout gagne.',
    roi: 'Reste seul sur la forme couronnée pour marquer : 20 secondes pour gagner.'
  };

  // La règle du mode, avec ce que changent les réglages de la partie (boss, fin de la partie).
  function modeHint() {
    var mode = G.settings.mode;
    var hint = MODE_HINTS[mode] || '';
    if (mode === 'aventure' && G.settings.boss) hint += ' Tous les 4 niveaux, un boss garde le coin.';
    var n = G.settings.levels;
    if (n > 0) hint += mode === 'aventure' ? ' Gagnez ' + n + ' niveaux pour gagner la partie !' : ' La partie se joue en ' + n + ' manches.';
    return hint;
  }

  function introInfo() {
    var mode = G.settings.mode;
    return {
      icon: mode === 'aventure' ? '🏁' : '⚔️', label: WORLD.GAME_MODE_LABELS[mode] || 'Jeu',
      sub: mode === 'aventure' ? 'Tous ensemble' : 'Chacun pour soi', hint: modeHint()
    };
  }

  // Fin de la partie gagnée : le score de l'équipe, ou le classement des manches dans les modes contre
  // les amis, sur un feu d'artifice. Tir pour rejouer.
  function drawVictory(c, u) {
    var S = textScale();
    var cx = G.W / 2;
    var rows = [];
    var title;
    if (G.versus) {
      var best = null;
      for (var k = 0; k < G.players.length; k++) if (G.players[k].n === G.winner) best = G.players[k];
      title = best ? 'J' + best.n + ' gagne la partie !' : 'Égalité !';
      var rank = G.players.slice().sort(function (a, b) { return (b.wins || 0) - (a.wins || 0) || a.n - b.n; });
      var place = 0;
      for (var r = 0; r < rank.length; r++) {
        if (!r || (rank[r].wins || 0) < (rank[r - 1].wins || 0)) place = r + 1;
        var medal = place === 1 ? '🥇' : place === 2 ? '🥈' : place === 3 ? '🥉' : place + 'e';
        rows.push({ text: medal + ' J' + rank[r].n + '  ·  ★ ' + (rank[r].wins || 0), color: PLAYER_COLORS[rank[r].n - 1] });
      }
    } else {
      title = 'Victoire !';
      rows.push({ text: 'Score final : ' + G.score, color: '#ffffff', big: true });
      rows.push({ text: G.level + ' niveaux gagnés  ·  ' + G.coins + ' pièces', color: '#fff4c2' });
      var who = G.players.map(function (p) { return 'J' + p.n; }).join('  ');
      if (G.players.length > 1) rows.push({ text: 'Bravo ' + who + ' !', color: '#5ff2ff' });
    }
    // Hauteur de l'ensemble, en unités : tout tient dans l'image, même avec le texte agrandi.
    var units = 1.35 + 1.15 + 0.9 + 0.6;
    for (var j = 0; j < rows.length; j++) units += rows[j].big ? 0.85 : 0.65;
    var V = Math.min(u * S, (G.H * 0.92) / units); // unité de la mise en page
    var su = V / S; // unité des tailles données à text(), qui les agrandit de S
    var y = Math.max(0.5 * V, (G.H - units * V) / 2 + 0.55 * V);
    c.save();
    c.fillStyle = 'rgba(8,6,24,0.55)';
    c.fillRect(0, 0, G.W, G.H);
    c.globalAlpha = Math.min(1, (2.5 - G.timer) * 2 + 0.3);
    text(c, '🏆', cx, y, 1.1 * su, 'center', '#ffffff');
    y += 1.35 * V;
    text(c, title, cx, y, Math.min(1.0 * su, G.W / (title.length * 0.85)), 'center', '#ffd426', true);
    y += 1.15 * V;
    for (var i = 0; i < rows.length; i++) {
      var size = rows[i].big ? 0.6 * su : 0.42 * su;
      text(c, rows[i].text, cx, y, Math.min(size, G.W / (rows[i].text.length * 0.6)), 'center', rows[i].color);
      y += (rows[i].big ? 0.85 : 0.65) * V;
    }
    if (G.timer <= 0) {
      c.globalAlpha = 0.65 + 0.35 * Math.sin(G.t * 5);
      text(c, 'Tir pour rejouer', cx, y + 0.35 * V, 0.45 * su, 'center', '#ffffff');
    }
    c.restore();
  }

  function drawMessage(c, u) {
    if (G.intro > 0) {
      var info = introInfo();
      drawIntro(c, {
        W: G.W, H: G.H, u: u, t: G.t, left: G.intro, max: G.introMax, icon: info.icon, label: info.label, sub: info.sub,
        hint: info.hint, controls: '◀ ▶ pour courir   ·   Saut pour sauter   ·   Tir pour lancer une boule',
        players: G.players.map(function (p) { return { n: p.n, color: PLAYER_COLORS[p.n - 1] }; })
      });
      return;
    }
    if (G.status === 'over' && G.victory) {
      drawVictory(c, u);
      return;
    }
    var big = null;
    var small = null;
    var alpha = 1;
    if (G.status === 'ready') {
      big = (G.versus ? 'Manche ' : 'Niveau ') + G.level + ' · ' + theme().label;
      small = G.players.length < MAX_PLAYERS
        ? 'Rejoins le drapeau ! Pour jouer à plusieurs, appuie sur un bouton d\'une autre manette.'
        : 'Rejoignez le drapeau !';
      // Partie reprise au dernier niveau atteint (« Reprendre au dernier niveau »).
      if (G.resumeLevel && G.resumeLevel === G.level && !G.versus) small = 'On reprend au niveau ' + G.level + ', là où vous en étiez !';
      alpha = Math.min(1, G.timer / 0.5);
    } else if (G.status === 'win') {
      big = G.winText || 'Bravo !';
      small = !lastLevel() ? 'Niveau suivant…' : G.versus ? 'Dernière manche jouée !' : 'Dernier niveau gagné !';
    } else if (G.status === 'over') {
      big = 'Partie terminée';
      small = 'Score ' + G.score + ' · appuie sur Saut pour rejouer';
    } else if (G.status === 'pause') {
      big = 'Pause';
      small = 'Appuie sur ⏸ pour reprendre';
    } else if (G.status === 'empty') {
      big = 'Le monde est vide';
      small = 'Pose des formes en mode Calage, ou active « Sol en bas » dans la télécommande.';
    }
    var m = { big: big, small: small };
    call('message', m);
    big = m.big;
    small = m.small;
    if (!big) return;
    c.save();
    c.globalAlpha = alpha;
    text(c, big, G.W / 2, G.H * 0.4, Math.min(1.0 * u, G.W / (big.length * 0.85)), 'center', null, true);
    if (small) text(c, small, G.W / 2, G.H * 0.4 + 1.1 * u * textScale(), Math.min(0.45 * u, G.W / (small.length * 0.58)), 'center', '#fff4c2');
    c.restore();
  }

  function draw(c) {
    var u = G.world ? G.world.u : G.H * 0.075;
    var i;
    drawBackdrop(c, u);
    if (!G.world) return;
    // Secousse (coup du boss) : tout le monde tremble un court instant.
    var shaking = G.shake > 0 && FX.live.shake;
    if (shaking) {
      c.save();
      c.translate(Math.sin(G.t * 90) * G.shake * 0.2 * u, Math.cos(G.t * 77) * G.shake * 0.2 * u);
    }
    call('drawBack', c, u);
    if (G.paintedKey !== G.decoKey + '|' + G.timeName) paintTerrain();
    c.drawImage(G.terrain, 0, 0, G.W, G.H);
    drawFragiles(c, u);
    drawWater(c, u);
    drawBelts(c, u);
    call('drawMid', c, u);
    drawFlies(c, u);
    drawDoors(c, u);
    drawCheckpoints(c, u);
    if (G.chest) drawChest(c, u);
    if (G.goal && G.status !== 'empty' && !ask('noGoal')) drawGoal(c, u);
    for (i = 0; i < G.coinList.length; i++) {
      var co = G.coinList[i];
      if (!co.got) drawCoin(c, co.x, co.y + Math.sin(G.t * 2 + co.phase) * 0.05 * u, 0.22 * u, G.t * 3 + co.phase);
    }
    if (G.key && !G.key.got) drawKey(c, G.key.x, G.key.y + Math.sin(G.t * 2.2) * 0.08 * u, 0.42 * u, true);
    for (i = 0; i < G.hearts.length; i++) {
      var hp = G.hearts[i];
      if (hp.got) continue;
      if (hp.drop && hp.life < 3 && Math.floor(G.t * FX.hz(4) * 2) % 2 === 0) continue; // clignote avant de disparaître
      drawHeart(c, hp.x, hp.y + (hp.landed ? Math.sin(G.t * 2.5 + hp.phase) * 0.07 * u : 0), 0.52 * u);
    }
    for (i = 0; i < G.wolves.length; i++) {
      var w = G.wolves[i];
      if (!w.dead) drawFrame(c, 'wolf', Math.floor(w.anim), w.x, w.y + 0.03 * u, 0.8 * u, w.dir < 0);
    }
    for (i = 0; i < G.eagles.length; i++) {
      var e = G.eagles[i];
      if (e.dead || e.delay > 0) continue;
      drawFrame(c, 'eagle', Math.floor(e.t * (e.mode === 'warn' ? 26 : 14)), e.x, e.y, 1.0 * u, e.dir < 0, true);
      if (e.mode === 'warn') {
        var pulse = 1 + 0.15 * Math.sin(G.t * 30);
        text(c, '!', e.x, e.y - 0.8 * u, 0.6 * u * pulse, 'center', '#ffd23f');
      }
    }
    call('drawFoes', c, u);
    drawOrbs(c, u);
    // Partie perdue : plus de héros. Partie gagnée : ils restent là, sous le feu d'artifice.
    if ((G.status !== 'over' || G.victory) && !ask('hideHeroes')) {
      for (i = 0; i < G.players.length; i++) if (G.players[i].hero) drawHero(c, u, G.players[i]);
    }
    for (i = 0; i < G.booms.length; i++) {
      var bm = G.booms[i];
      drawFrame(c, 'boom', Math.floor((bm.t / bm.dur) * 16), bm.x, bm.y - bm.size / 2, bm.size, false, true);
    }
    for (i = 0; i < G.parts.length; i++) {
      var p = G.parts[i];
      c.globalAlpha = Math.max(0, p.life / p.max);
      c.fillStyle = p.color;
      c.beginPath();
      c.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;
    call('drawFront', c, u);
    if (shaking) c.restore();
    if (G.status !== 'empty') {
      drawHud(c, u);
      call('drawHud', c, u);
    }
    // Avec un cadre de jeu, le QR code de la manette est dessiné dans le jeu (rien hors du cadre).
    if (G.frame && G.noPad) drawPadQr(c, u);
    var ts = textScale();
    for (i = 0; i < G.toasts.length; i++) {
      var tt = G.toasts[i];
      c.globalAlpha = Math.min(1, tt.t / 0.4);
      text(c, tt.text, G.W / 2, (0.55 * u + i * 0.55 * u) * ts, Math.min(0.4 * u, G.W / (tt.text.length * 0.6)), 'center', tt.color);
    }
    c.globalAlpha = 1;
    if (!ask('drawOver', c, u)) drawMessage(c, u);
    if (Sound.blocked() && (G.settings.sfx || G.settings.music)) {
      text(c, 'Clique sur cet écran (ou appuie sur une touche) pour activer le son', G.W / 2, G.H - 0.4 * u, 0.28 * u, 'center', '#ffffff');
    }
  }

  function drawPadQr(c, u) {
    var im = G.padQr;
    if (!im || !im.complete || !im.naturalWidth) return;
    // Centré sur le plus large des cadres, pour ne pas être plié sur l'arête d'un coin.
    var cx = G.W / 2;
    var span = G.W;
    if (G.frame) {
      var wide = G.frame.faces.reduce(function (a, f) { return f.gw > a.gw ? f : a; });
      cx = wide.gx + wide.gw / 2;
      span = wide.gw;
    }
    var q = Math.min(2.6 * u, G.H * 0.3, span * 0.3);
    var pad = 0.1 * q;
    var x = cx - q / 2;
    var y = 0.3 * u;
    var ts = Math.max(9, 0.11 * q);
    c.fillStyle = 'rgba(8,20,40,0.72)';
    c.fillRect(x - pad, y - pad, q + 2 * pad, q + 2 * pad + 1.6 * ts);
    c.fillStyle = '#ffffff';
    c.fillRect(x, y, q, q);
    c.drawImage(im, x + 0.04 * q, y + 0.04 * q, 0.92 * q, 0.92 * q);
    text(c, 'Manette : scanne pour jouer', cx, y + q + pad + 0.7 * ts, ts, 'center');
  }

  function drawBackdrop(c, u) {
    paintSky();
    c.drawImage(G.sky, 0, 0, G.W, G.H);
    var th = theme();
    var i;
    if (th.stars) {
      c.fillStyle = '#ffffff';
      for (i = 0; i < G.stars.length; i++) {
        var st = G.stars[i];
        c.globalAlpha = th.stars * (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(G.t * st.sp + st.ph)));
        c.fillRect(st.x - st.s / 2, st.y - st.s / 2, st.s, st.s);
      }
      c.globalAlpha = 1;
    }
    c.globalAlpha = th.cloudAlpha;
    for (i = 0; i < G.clouds.length; i++) {
      var cl = G.clouds[i];
      var sp = G.cloudSprites[cl.sprite];
      if (sp) c.drawImage(sp.cv, cl.x, cl.y, sp.w * cl.scale, sp.h * cl.scale);
    }
    c.globalAlpha = 1;
    if (G.settings.birds && th.birds) {
      c.globalAlpha = 0.5;
      for (i = 0; i < G.birds.length; i++) {
        var b = G.birds[i];
        drawFrame(c, 'eagle', Math.floor(G.t * 10 + b.phase), b.x, b.y, 0.38 * u, b.dir < 0, true);
      }
      c.globalAlpha = 1;
    }
  }

  // ---------- informations pour la manette ----------

  function hud() {
    var h = {
      coins: G.coins, score: G.score, level: G.level, status: G.intro > 0 ? 'intro' : G.status, time: G.timeName, mode: G.settings.mode,
      msg: G.intro > 0 ? modeHint() : G.status === 'over' && G.victory ? '🏆 Partie gagnée ! Score ' + G.score + '. Appuie sur Tir pour rejouer.' : '',
      players: G.players.map(function (p) {
        return { n: p.n, src: p.src || '', lives: p.lives, out: p.out, pts: p.wins || 0, tag: !!p.tag };
      })
    };
    // Partie gagnée (« Fin de la partie ») : comme les petits jeux, won dit que la fin est une victoire.
    if (G.status === 'over' && G.victory) h.won = true;
    call('hud', h);
    return h;
  }

  // ---------- interface ----------

  var GAME = {
    KEY: KEY,
    // Ajoute un module du jeu (météo, boss, modes contre les amis…).
    addPart: function (part) {
      mods.push(part);
    },
    // Maître du jeu : messages de son téléphone ({ on } ou { place, x, y }).
    gm: function (src, msg) {
      src = String(src);
      if (msg.on === true) release(src);
      call('gm', src, msg);
    },
    onHud: null, // function (hud, events)
    // Une image du jeu. state : l'état du serveur (formes, réglages). Le contexte est déjà
    // à l'échelle de l'écran (pixels CSS).
    frame: function (c, W, H, dt, state, dpr) {
      ensure(state, W, H, dpr || 1);
      // La partie demandée en entrant dans le jeu démarre ici, une fois les réglages du profil lus
      // (« Reprendre au dernier niveau », cœurs au départ…).
      if (G.newPending) newGame();
      G.noPad = !state.pads;
      update(Math.min(dt, 0.05));
      if (G.frame && root.WARP) {
        // Le jeu est dessiné à plat, puis posé sur chaque cadre avec sa perspective.
        var vw = Math.round(G.W * G.dpr);
        var vh = Math.round(G.H * G.dpr);
        if (!G.view) {
          G.view = document.createElement('canvas');
          G.viewCtx = G.view.getContext('2d');
        }
        if (G.view.width !== vw || G.view.height !== vh) {
          G.view.width = vw;
          G.view.height = vh;
        }
        G.viewCtx.setTransform(G.dpr, 0, 0, G.dpr, 0, 0);
        G.viewCtx.clearRect(0, 0, G.W, G.H);
        draw(G.viewCtx);
        G.warpMode = root.WARP.draw(c, G.view, G.frame, G.dpr);
      } else {
        draw(c);
      }
      var key = JSON.stringify(hud());
      var now = Date.now();
      if (GAME.onHud && (events.length || (key !== G.hudKey && now - G.hudAt > 120))) {
        G.hudKey = key;
        G.hudAt = now;
        GAME.onHud(hud(), events.splice(0, events.length));
      }
    },
    setInput: setInput,
    // Une manette vient de se brancher : elle a tout de suite son joueur.
    connect: function (src) {
      joinOne(String(src));
    },
    // Les joueurs de téléphone dont la manette n'est plus dans la liste des manettes ouvertes partent
    // (la manette USB et le clavier du projecteur restent).
    prune: function (list) {
      G.players.slice().forEach(function (p) {
        if (p.src && /^(pad|tel)\d+$/.test(p.src) && list.indexOf(p.src) < 0) release(p.src);
      });
    },
    enter: function () {
      Sound.unlock();
      Sound.music(true);
      G.paused = false;
      G.wantIntro = true;
      // La nouvelle partie démarre à la prochaine image, après la lecture des réglages du profil.
      G.newPending = true;
    },
    leave: function () {
      Sound.music(false);
      // Les joueurs restent (leurs manettes aussi) ; seuls les boutons tenus sont relâchés.
      Object.keys(input.sources).forEach(function (k) { input.sources[k] = 0; });
      input.latch = {};
    },
    release: release,
    MAX_PLAYERS: MAX_PLAYERS,
    PLAYER_COLORS: PLAYER_COLORS,
    isPaused: function () {
      return !!G.paused && G.status === 'pause';
    },
    command: function (cmd) {
      if (cmd === 'restart') {
        G.paused = false;
        newGame();
      } else if (cmd === 'pause') {
        if (G.status === 'pause') {
          G.paused = false;
          G.status = live().length ? 'play' : 'empty';
        } else if (G.status === 'play' || G.status === 'ready') {
          G.paused = true;
          G.status = 'pause';
        }
      }
    },
    // Image du QR code de la manette, dessinée dans le jeu quand il est limité à des cadres.
    setPadQr: function (img) {
      G.padQr = img;
    },
    framed: function () {
      return !!G.frame;
    },
    unlockAudio: function () {
      Sound.unlock();
    },
    hud: hud,
    // Pour les essais depuis la console : l'état interne du jeu.
    debug: function () { return G; }
  };

  // Ce dont les modules du jeu ont besoin.
  GAME.kit = {
    G: G, KEY: KEY, WORLD: WORLD, Sound: Sound, JUMP_V: JUMP_V, START_LIVES: START_LIVES, MAX_LIVES: MAX_LIVES,
    PLAYER_COLORS: PLAYER_COLORS, TIME_ORDER: TIME_ORDER,
    diff: diff, startLives: startLives, maxLives: maxLives, quality: quality, glowR: glowR, many: many, textScale: textScale,
    live: live, heroAlive: heroAlive, playerOf: playerOf, maskOf: maskOf, hurt: hurt, lose: lose, knockOut: knockOut,
    win: win, gameOver: gameOver, startLevel: startLevel, newGame: newGame, spawnHero: spawnHero,
    boom: boom, sparks: sparks, particle: someParticle, dust: dust, splash: splash, burn: burn, firework: firework,
    text: text, drawFrame: drawFrame, has: has, img: img, theme: theme, toast: toast, emit: emit,
    defeat: defeat, makeWolf: makeWolf, makeEagle: makeEagle, heroSheet: heroSheet,
    pathPoly: pathPoly, walkChain: walkChain, offsetChain: offsetChain, star: star, drawCoin: drawCoin, drawHeart: drawHeart,
    drawHero: drawHero, intro: drawIntro
  };

  root.GAME = GAME;
})(this);
