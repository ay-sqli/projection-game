// Micro : capte le son de la pièce et en tire quatre niveaux de 0 à 1 (graves, médiums, aigus,
// volume) et les battements (un coup de grave plus fort que d'habitude). Sert à l'ambiance
// « Musique ». Utilisé par la télécommande (micro du téléphone) et par l'écran du projecteur
// (micro de l'ordinateur). Le navigateur ne donne le micro qu'aux pages sûres : https (GitHub Pages)
// ou localhost. Écrit en ES5.
(function (root) {
  'use strict';

  var live = null;

  function available() {
    return !!(root.isSecureContext && root.navigator && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  }

  // onLevels(levels, beat) est appelé environ 20 fois par seconde.
  function start(onLevels, onError) {
    if (live) return;
    if (!available()) {
      if (onError) onError('Le micro n\'est disponible qu\'en https (ou sur l\'ordinateur du projecteur).');
      return;
    }
    navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true } }).then(function (stream) {
      var Ctx = root.AudioContext || root.webkitAudioContext;
      var ctx = new Ctx();
      var src = ctx.createMediaStreamSource(stream);
      var an = ctx.createAnalyser();
      an.fftSize = 1024;
      an.smoothingTimeConstant = 0.6;
      src.connect(an);
      var bins = new Uint8Array(an.frequencyBinCount);
      var hz = ctx.sampleRate / an.fftSize;
      var peak = [0.2, 0.2, 0.2, 0.2];
      var avgBass = 0.1;
      var lastBeat = 0;
      function band(f0, f1) {
        var a = Math.max(1, Math.floor(f0 / hz));
        var b = Math.min(bins.length - 1, Math.ceil(f1 / hz));
        var s = 0;
        for (var i = a; i <= b; i++) s += bins[i];
        return s / Math.max(1, b - a + 1) / 255;
      }
      var timer = setInterval(function () {
        an.getByteFrequencyData(bins);
        var raw = [band(30, 160), band(160, 2000), band(2000, 8000), band(30, 8000)];
        // Chaque niveau est rapporté au plus fort entendu récemment : ça marche fort ou doucement.
        var lv = raw.map(function (v, i) {
          peak[i] = Math.max(v, peak[i] * 0.995, 0.05);
          return Math.max(0, Math.min(1, v / peak[i]));
        });
        avgBass = avgBass * 0.92 + raw[0] * 0.08;
        var now = Date.now();
        var beat = raw[0] > avgBass * 1.35 && raw[0] > 0.12 && now - lastBeat > 250;
        if (beat) lastBeat = now;
        onLevels(lv, beat);
      }, 50);
      live = { stream: stream, ctx: ctx, timer: timer };
    }, function (err) {
      if (onError) onError(err && err.name === 'NotAllowedError' ? 'Micro refusé.' : 'Micro indisponible.');
    });
  }

  function stop() {
    if (!live) return;
    clearInterval(live.timer);
    live.stream.getTracks().forEach(function (t) { t.stop(); });
    try {
      live.ctx.close();
    } catch (e) { /* déjà fermé */ }
    live = null;
  }

  root.MIC = { available: available, start: start, stop: stop, on: function () { return !!live; } };
})(this);
