// Réglages généraux de l'app : le volume piste par piste, les sous-titres de la voix, les flashs et les
// tremblements de l'image. Ils valent pour tous les profils : ils sont gardés à part, pas dans un profil.
// Partagé par le serveur (host/core.js), l'écran du projecteur, la télécommande et la manette.
// Écrit en ES5.
(function (root) {
  'use strict';

  // Volumes de 0 (coupé) à 10. 8 est le volume d'origine de chaque piste : on peut encore monter un peu.
  var MAX = 10;
  var BASE = 8;
  var VOLUMES = ['master', 'music', 'sfx', 'voice', 'amb'];
  var VOLUME_LABELS = {
    master: 'Volume général',
    music: 'Musique',
    sfx: 'Bruitages',
    voice: 'Voix du présentateur',
    amb: 'Ambiance (oiseaux, pluie, feu)'
  };

  // Interrupteurs : sous-titres de la voix, flashs adoucis, tremblements de l'image, mode nuit.
  var TOGGLES = ['subs', 'calm', 'shake', 'night'];
  var TOGGLE_LABELS = {
    subs: 'Sous-titres de la voix',
    calm: 'Réduire les flashs et clignotements',
    shake: 'Tremblements de l\'image',
    night: 'Mode nuit'
  };
  var TOGGLE_HINTS = {
    subs: 'Ce que dit le présentateur s\'écrit en bas du mur.',
    calm: 'Les éclairs, les flashs blancs et les clignotements rapides sont adoucis. Conseillé pour les personnes sensibles à la lumière.',
    shake: 'Le mur tremble quand le boss frappe le sol.',
    night: 'Le son ne dépasse pas la moitié et l\'image est un peu moins lumineuse.'
  };

  // Réglages à choix : chacun a sa liste de [valeur, libellé] et une valeur d'origine. group : la partie
  // de l'écran Réglages où il se trouve.
  var CHOICES = [
    {
      k: 'react', group: 'confort', label: 'Temps pour réagir', def: 'normal',
      opts: [['normal', 'Normal'], ['long', 'Plus long'], ['double', 'Doublé']],
      hint: 'Plus de temps au quiz, aux cartes, aux petits chevaux, à la pêche et à la mémoire.'
    },
    {
      k: 'text', group: 'confort', label: 'Taille du texte sur le mur', def: 1,
      opts: [[1, 'Normale'], [1.25, 'Grande'], [1.5, 'Très grande']],
      hint: 'Ne change pas la taille du héros, qui se règle dans le panneau du jeu.'
    },
    {
      k: 'colors', group: 'confort', label: 'Couleurs des joueurs', def: 'normal',
      opts: [['normal', 'Normales'], ['daltonien', 'Daltonien']],
      hint: 'Des couleurs qu\'on distingue sans voir le rouge et le vert, et un symbole ● ▲ ■ ◆ pour chaque joueur.'
    },
    {
      k: 'quality', group: 'image', label: 'Qualité graphique', def: 'auto',
      opts: [['auto', 'Auto'], ['basse', 'Basse'], ['moyenne', 'Moyenne'], ['haute', 'Haute']],
      hint: 'Basse pour les mini-projecteurs peu puissants. Auto baisse la qualité si l\'image saccade.'
    },
    {
      k: 'bright', group: 'image', label: 'Luminosité', def: 100,
      opts: [[70, '−30 %'], [85, '−15 %'], [100, 'Normale'], [115, '+15 %'], [130, '+30 %']]
    },
    {
      k: 'black', group: 'image', label: 'Niveau du noir', def: 0,
      opts: [[0, 'Normal'], [1, 'Plus profond'], [2, 'Très profond']],
      hint: 'Un projecteur montre du gris à la place du noir : ce réglage creuse les noirs.'
    },
    {
      k: 'wall', group: 'image', label: 'Couleur du mur', def: 'blanc',
      opts: [['blanc', 'Blanc'], ['creme', 'Crème'], ['jaune', 'Jaune pâle'], ['gris', 'Gris'], ['bleu', 'Bleuté']],
      hint: 'L\'image corrige la teinte du mur pour que les couleurs restent justes.'
    },
    {
      k: 'margin', group: 'image', label: 'Marge au bord de l\'image', def: 0,
      opts: [[0, 'Aucune'], [3, '3 %'], [6, '6 %'], [10, '10 %']],
      hint: 'Rétrécit l\'image si ses bords débordent du mur.'
    },
    {
      k: 'sleep', group: 'temps', label: 'Mise en veille des ambiances', def: 0,
      opts: [[0, 'Jamais'], [15, '15 min'], [30, '30 min'], [60, '1 h'], [120, '2 h']],
      hint: 'L\'ambiance s\'éteint toute seule au bout de ce temps.'
    },
    {
      k: 'playMax', group: 'temps', label: 'Temps de jeu par jour', def: 0,
      opts: [[0, 'Sans limite'], [30, '30 min'], [60, '1 h'], [90, '1 h 30'], [120, '2 h']],
      hint: 'Une fois le temps passé, les jeux se mettent en pause jusqu\'au lendemain (ou jusqu\'à ce qu\'on change ce réglage).'
    }
  ];
  var GROUPS = { confort: 'Confort et accessibilité', image: 'Image du projecteur', temps: 'Temps et veille' };
  var TOGGLE_GROUP = { subs: 'confort', calm: 'confort', shake: 'confort', night: 'temps' };

  // Couleurs des joueurs (choisies sur la manette) et palette pour daltoniens, avec un symbole par joueur.
  var PLAYER_COLORS = [
    ['#ffd23f', 'Jaune'], ['#ff5a5f', 'Rouge'], ['#4da3ff', 'Bleu'], ['#5ee07a', 'Vert'],
    ['#ff9a3c', 'Orange'], ['#b77dff', 'Violet'], ['#ff7ad9', 'Rose'], ['#5ff2ff', 'Cyan']
  ];
  var SAFE_COLORS = ['#f0e442', '#56b4e9', '#e69f00', '#cc79a7'];
  var SYMBOLS = ['●', '▲', '■', '◆'];

  // Musique de fond : « auto » suit le moment de la journée, sinon une des musiques de game/sounds
  // (music_<nom>.mp3), ou « off » : aucune musique, dans tous les jeux.
  var TRACKS = ['auto', 'arcade', 'boucle', 'jazz', 'aventure', 'enfants', 'off'];
  var TRACK_LABELS = {
    auto: 'Selon le moment de la journée',
    arcade: 'Arcade rétro',
    boucle: 'Boucle de jeu',
    jazz: 'Jazz rigolo',
    aventure: 'Aventure',
    enfants: 'Enfants joyeux',
    off: 'Désactivée'
  };

  function defaults() {
    var d = {
      vol: { master: BASE, music: BASE, sfx: BASE, voice: BASE, amb: BASE }, track: 'auto',
      subs: false, calm: false, shake: true, night: false,
      rules: {}, fav: [], hidden: [], records: {}, questions: []
    };
    for (var i = 0; i < CHOICES.length; i++) d[CHOICES[i].k] = CHOICES[i].def;
    return d;
  }

  function level(v, def) {
    return typeof v === 'number' && isFinite(v) ? Math.max(0, Math.min(MAX, Math.round(v))) : def;
  }

  function str(v, max) {
    return typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max) : '';
  }

  // La liste des petits jeux (modes.js), quand elle est chargée.
  function modes() {
    if (root.MODES) return root.MODES;
    try { return typeof require === 'function' ? require('./modes.js') : null; } catch (e) { return null; }
  }

  function gameIds(list) {
    var M = modes();
    var out = [];
    if (!Array.isArray(list)) return out;
    for (var i = 0; i < list.length && out.length < 40; i++) {
      var id = list[i];
      if (typeof id === 'string' && (!M || M.ARCADE[id]) && out.indexOf(id) < 0) out.push(id);
    }
    return out;
  }

  // Règles des petits jeux : seulement celles qu'on a changées (le reste garde la valeur d'origine).
  function cleanRulesAll(r) {
    var M = modes();
    var out = {};
    if (!r || typeof r !== 'object') return out;
    for (var id in r) {
      if (!Object.prototype.hasOwnProperty.call(r, id) || !r[id] || typeof r[id] !== 'object') continue;
      if (M) {
        if (!M.RULES[id]) continue;
        out[id] = M.cleanRules(id, r[id]);
      } else {
        out[id] = {};
        for (var k in r[id]) {
          var v = r[id][k];
          if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string') out[id][k] = v;
        }
      }
    }
    return out;
  }

  // Records : le meilleur score de chaque petit jeu, qui l'a fait, et le nombre de parties jouées.
  function cleanRecords(r) {
    var out = {};
    if (!r || typeof r !== 'object') return out;
    var M = modes();
    for (var id in r) {
      var e = r[id];
      if (!Object.prototype.hasOwnProperty.call(r, id) || !e || typeof e !== 'object' || (M && !M.ARCADE[id])) continue;
      out[id] = {
        best: typeof e.best === 'number' && isFinite(e.best) ? e.best : 0,
        by: str(e.by, 16),
        at: typeof e.at === 'number' && isFinite(e.at) ? e.at : 0,
        plays: typeof e.plays === 'number' && isFinite(e.plays) ? Math.max(0, Math.round(e.plays)) : 0
      };
    }
    return out;
  }

  // Questions ajoutées au quiz : la question, de 2 à 4 réponses, la première est la bonne.
  function cleanQuestions(list) {
    var out = [];
    if (!Array.isArray(list)) return out;
    for (var i = 0; i < list.length && out.length < 60; i++) {
      var q = list[i];
      if (!q || typeof q !== 'object') continue;
      var text = str(q.q, 140);
      var answers = Array.isArray(q.a) ? q.a.map(function (a) { return str(a, 40); }).filter(Boolean).slice(0, 4) : [];
      if (text && answers.length >= 2) out.push({ q: text, a: answers });
    }
    return out;
  }

  function clean(s) {
    s = s && typeof s === 'object' ? s : {};
    var d = defaults();
    var vol = s.vol && typeof s.vol === 'object' ? s.vol : {};
    var out = { vol: {} };
    for (var i = 0; i < VOLUMES.length; i++) out.vol[VOLUMES[i]] = level(vol[VOLUMES[i]], d.vol[VOLUMES[i]]);
    out.track = TRACKS.indexOf(s.track) >= 0 ? s.track : d.track;
    for (var j = 0; j < TOGGLES.length; j++) {
      var k = TOGGLES[j];
      out[k] = typeof s[k] === 'boolean' ? s[k] : d[k];
    }
    for (var c = 0; c < CHOICES.length; c++) {
      var ch = CHOICES[c];
      out[ch.k] = ch.def;
      for (var o = 0; o < ch.opts.length; o++) if (ch.opts[o][0] === s[ch.k]) out[ch.k] = s[ch.k];
    }
    out.rules = cleanRulesAll(s.rules);
    out.fav = gameIds(s.fav);
    out.hidden = gameIds(s.hidden);
    out.records = cleanRecords(s.records);
    out.questions = cleanQuestions(s.questions);
    return out;
  }

  // « Rétablir par défaut » de l'écran Réglages : les règles des jeux, les favoris, les records et les
  // questions du quiz restent.
  function reset(s) {
    var out = defaults();
    s = clean(s);
    out.rules = s.rules;
    out.fav = s.fav;
    out.hidden = s.hidden;
    out.records = s.records;
    out.questions = s.questions;
    return out;
  }

  // Premiers réglages, repris des anciens interrupteurs « Musique » et « Sons » du jeu d'un profil.
  function fromGame(game) {
    var out = defaults();
    if (game && game.music === false) out.vol.music = 0;
    if (game && game.sfx === false) out.vol.sfx = out.vol.voice = out.vol.amb = 0;
    return out;
  }

  // Facteur de volume d'une piste : 1 au volume d'origine (8), 0 coupé, 1,25 au plus fort. En mode nuit,
  // le volume général ne dépasse pas la moitié.
  function gain(s, key) {
    var v = s && s.vol ? s.vol[key] : BASE;
    var g = (typeof v === 'number' ? v : BASE) / BASE;
    if (key === 'master' && s && s.night) g = Math.min(g, 0.5);
    return g;
  }

  // ---------- sur l'écran du projecteur : les réglages en cours, lus par les jeux ----------

  var live = clean(null);
  var liveRef = null;
  // Qualité choisie par « Auto » (l'écran du projecteur la baisse quand l'image saccade).
  var autoLevel = 'haute';
  var REACT = { normal: 1, long: 1.5, double: 2 };

  // L'appareil demande moins d'animations (réglage d'accessibilité du système) : comme « Réduire les flashs ».
  function deviceCalm() {
    try {
      return !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) {
      return false;
    }
  }
  var calmDevice = deviceCalm();

  var REGLAGES = {
    MAX: MAX, BASE: BASE,
    VOLUMES: VOLUMES, VOLUME_LABELS: VOLUME_LABELS,
    TOGGLES: TOGGLES, TOGGLE_LABELS: TOGGLE_LABELS, TOGGLE_HINTS: TOGGLE_HINTS, TOGGLE_GROUP: TOGGLE_GROUP,
    CHOICES: CHOICES, GROUPS: GROUPS,
    PLAYER_COLORS: PLAYER_COLORS, SAFE_COLORS: SAFE_COLORS, SYMBOLS: SYMBOLS,
    TRACKS: TRACKS, TRACK_LABELS: TRACK_LABELS,
    defaults: defaults, clean: clean, reset: reset, fromGame: fromGame, gain: gain,
    cleanQuestions: cleanQuestions,
    // Qualité graphique en cours : 'basse', 'moyenne' ou 'haute' (« Auto » suit l'écran du projecteur).
    quality: function () { return live.quality === 'auto' ? autoLevel : live.quality; },
    setAuto: function (lvl) { if (lvl === 'basse' || lvl === 'moyenne' || lvl === 'haute') autoLevel = lvl; },
    // Un temps laissé pour réagir (en secondes), allongé par « Temps pour réagir ».
    react: function (t) { return t * (REACT[live.react] || 1); },
    // Facteur de la taille du texte écrit sur le mur.
    textScale: function () { return live.text || 1; },
    // Couleurs pour daltoniens ?
    safeColors: function () { return live.colors === 'daltonien'; },
    // Nom du son de la musique à jouer : celui du moment de la journée (« auto »), une musique choisie,
    // ou null quand la musique de fond est désactivée.
    musicFor: function (s, themeMusic) {
      var t = s && s.track;
      if (t === 'off') return null;
      if (t && t !== 'auto' && TRACKS.indexOf(t) >= 0) return 'music_' + t;
      return themeMusic || 'music';
    },
    get live() { return live; },
    use: function (s) {
      if (s && s === liveRef) return;
      liveRef = s || null;
      live = clean(s);
      if (calmDevice) live.calm = true;
    },
    // Opacité d'un flash qui couvre tout ou partie du mur : très adoucie avec « Réduire les flashs ».
    flash: function (alpha) { return live.calm ? alpha * 0.15 : alpha; },
    // Fréquence d'un clignotement : au plus 1,5 fois par seconde avec « Réduire les flashs ».
    hz: function (f) { return live.calm ? Math.min(f, 1.5) : f; },
    // Amplitude d'un tremblement : nulle si les tremblements sont coupés.
    shake: function (v) { return live.shake ? v : 0; }
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = REGLAGES;
  else root.REGLAGES = REGLAGES;
})(this);
