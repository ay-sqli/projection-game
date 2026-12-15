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

  // Interrupteurs : sous-titres de la voix, flashs adoucis, tremblements de l'image.
  var TOGGLES = ['subs', 'calm', 'shake'];
  var TOGGLE_LABELS = {
    subs: 'Sous-titres de la voix',
    calm: 'Réduire les flashs et clignotements',
    shake: 'Tremblements de l\'image'
  };
  var TOGGLE_HINTS = {
    subs: 'Ce que dit le présentateur s\'écrit en bas du mur.',
    calm: 'Les éclairs, les flashs blancs et les clignotements rapides sont adoucis. Conseillé pour les personnes sensibles à la lumière.',
    shake: 'Le mur tremble quand le boss frappe le sol.'
  };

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
    return { vol: { master: BASE, music: BASE, sfx: BASE, voice: BASE, amb: BASE }, track: 'auto', subs: false, calm: false, shake: true };
  }

  function level(v, def) {
    return typeof v === 'number' && isFinite(v) ? Math.max(0, Math.min(MAX, Math.round(v))) : def;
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
    return out;
  }

  // Premiers réglages, repris des anciens interrupteurs « Musique » et « Sons » du jeu d'un profil.
  function fromGame(game) {
    var out = defaults();
    if (game && game.music === false) out.vol.music = 0;
    if (game && game.sfx === false) out.vol.sfx = out.vol.voice = out.vol.amb = 0;
    return out;
  }

  // Facteur de volume d'une piste : 1 au volume d'origine (8), 0 coupé, 1,25 au plus fort.
  function gain(s, key) {
    var v = s && s.vol ? s.vol[key] : BASE;
    return (typeof v === 'number' ? v : BASE) / BASE;
  }

  // ---------- sur l'écran du projecteur : les réglages en cours, lus par les jeux ----------

  var live = clean(null);

  var REGLAGES = {
    MAX: MAX, BASE: BASE,
    VOLUMES: VOLUMES, VOLUME_LABELS: VOLUME_LABELS,
    TOGGLES: TOGGLES, TOGGLE_LABELS: TOGGLE_LABELS, TOGGLE_HINTS: TOGGLE_HINTS,
    TRACKS: TRACKS, TRACK_LABELS: TRACK_LABELS,
    defaults: defaults, clean: clean, fromGame: fromGame, gain: gain,
    // Nom du son de la musique à jouer : celui du moment de la journée (« auto »), une musique choisie,
    // ou null quand la musique de fond est désactivée.
    musicFor: function (s, themeMusic) {
      var t = s && s.track;
      if (t === 'off') return null;
      if (t && t !== 'auto' && TRACKS.indexOf(t) >= 0) return 'music_' + t;
      return themeMusic || 'music';
    },
    get live() { return live; },
    use: function (s) { live = clean(s); },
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
