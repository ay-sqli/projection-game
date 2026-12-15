// Petit jeu « Quiz des meubles » : une question s'affiche en haut, et chaque meuble porte une
// réponse. On vise la bonne et on appuie sur Répondre (une seule fois par question). Plus on répond
// vite, plus on gagne. Joker : les points de la question comptent double, mais une erreur en coûte
// 10. Dix questions par partie (nombre, temps et thème au choix dans les règles). Avec l'aide, un ou
// deux jokers de plus. Écrit en ES5.
(function (root) {
  'use strict';

  var ARCADE = root.ARCADE;
  if (!ARCADE) return;
  var X = ARCADE.kit;

  // « Taille du texte sur le mur » (réglages généraux) : 1, 1,25 ou 1,5.
  function textScale() {
    return root.REGLAGES && root.REGLAGES.textScale ? root.REGLAGES.textScale() : 1;
  }
  var A = X.A;

  // La première réponse est la bonne (elles sont mélangées à l'affichage).
  var QUESTIONS = [
    ['geo', 'Quelle est la capitale du Maroc ?', 'Rabat', 'Casablanca', 'Marrakech', 'Fès'],
    ['geo', 'Quelle est la capitale de la France ?', 'Paris', 'Lyon', 'Marseille', 'Bordeaux'],
    ['nature', 'Combien de pattes a une araignée ?', '8', '6', '10', '12'],
    ['sciences', 'Quelle planète est la plus proche du Soleil ?', 'Mercure', 'Vénus', 'Mars', 'Jupiter'],
    ['geo', 'Quel est le plus grand océan ?', 'Pacifique', 'Atlantique', 'Indien', 'Arctique'],
    ['culture', 'Combien de jours dans une année bissextile ?', '366', '365', '364', '360'],
    ['nature', 'Quel animal est le plus rapide sur terre ?', 'Le guépard', 'Le lion', 'Le cheval', 'L\'antilope'],
    ['culture', 'De quelle couleur est le mélange bleu + jaune ?', 'Vert', 'Violet', 'Orange', 'Marron'],
    ['sciences', 'Combien font 7 × 8 ?', '56', '54', '64', '48'],
    ['geo', 'Quel est le plus grand désert chaud du monde ?', 'Le Sahara', 'Le Gobi', 'L\'Atacama', 'Le Kalahari'],
    ['geo', 'Combien de continents compte-t-on le plus souvent ?', '7', '5', '6', '8'],
    ['nature', 'Quel est l\'animal le plus grand du monde ?', 'La baleine bleue', 'L\'éléphant', 'La girafe', 'Le requin-baleine'],
    ['culture', 'Quelle est la langue la plus parlée au Brésil ?', 'Le portugais', 'L\'espagnol', 'Le brésilien', 'L\'anglais'],
    ['sciences', 'À quelle température l\'eau bout-elle (au niveau de la mer) ?', '100 °C', '90 °C', '80 °C', '120 °C'],
    ['sciences', 'Combien de côtés a un hexagone ?', '6', '5', '7', '8'],
    ['culture', 'Qui a peint la Joconde ?', 'Léonard de Vinci', 'Picasso', 'Van Gogh', 'Monet'],
    ['nature', 'Quel gaz les plantes rejettent-elles le jour ?', 'L\'oxygène', 'Le gaz carbonique', 'L\'azote', 'L\'hélium'],
    ['geo', 'Quel est le plus long fleuve d\'Afrique ?', 'Le Nil', 'Le Congo', 'Le Niger', 'Le Zambèze'],
    ['sciences', 'Combien de minutes dans une heure et demie ?', '90', '60', '120', '80'],
    ['culture', 'Quel instrument a 88 touches ?', 'Le piano', 'L\'accordéon', 'L\'orgue de barbarie', 'Le xylophone'],
    ['geo', 'Quelle est la plus haute montagne du monde ?', 'L\'Everest', 'Le Mont Blanc', 'Le Kilimandjaro', 'Le Toubkal'],
    ['geo', 'Quel est le plus haut sommet du Maroc ?', 'Le Toubkal', 'Le Mont Blanc', 'Le Jbel Saghro', 'L\'Everest'],
    ['geo', 'Dans quelle ville se trouve la tour Hassan ?', 'Rabat', 'Tanger', 'Agadir', 'Meknès'],
    ['culture', 'Combien de joueurs dans une équipe de football sur le terrain ?', '11', '10', '9', '12'],
    ['nature', 'Quel est le petit de la vache ?', 'Le veau', 'Le poulain', 'L\'agneau', 'Le chevreau'],
    ['nature', 'Quel fruit est jaune et courbé ?', 'La banane', 'La poire', 'Le citron', 'La mangue'],
    ['sciences', 'Combien de couleurs dans un arc-en-ciel ?', '7', '5', '6', '8'],
    ['sciences', 'Quel est le symbole chimique de l\'eau ?', 'H₂O', 'O₂', 'CO₂', 'H₂'],
    ['sciences', 'Quel est le plus petit nombre premier ?', '2', '1', '3', '0'],
    ['sciences', 'Quelle planète est surnommée la planète rouge ?', 'Mars', 'Jupiter', 'Saturne', 'Vénus'],
    ['nature', 'Quel animal fabrique le miel ?', 'L\'abeille', 'La guêpe', 'Le papillon', 'La fourmi'],
    ['sciences', 'Combien d\'os a un adulte environ ?', '206', '150', '300', '100'],
    ['geo', 'Quelle est la capitale de l\'Espagne ?', 'Madrid', 'Barcelone', 'Séville', 'Valence'],
    ['culture', 'Quelle forme a un ballon de rugby ?', 'Ovale', 'Ronde', 'Carrée', 'Triangulaire'],
    ['culture', 'Quel est le contraire de « léger » ?', 'Lourd', 'Petit', 'Rapide', 'Doux'],
    ['culture', 'Combien de secondes dans une minute ?', '60', '100', '30', '120'],
    ['nature', 'Quel animal est appelé le roi de la jungle ?', 'Le lion', 'Le tigre', 'L\'éléphant', 'Le gorille'],
    ['nature', 'Quelle saison vient après l\'hiver ?', 'Le printemps', 'L\'été', 'L\'automne', 'L\'hiver encore'],
    ['geo', 'Quel pays a la forme d\'une botte ?', 'L\'Italie', 'L\'Espagne', 'La Grèce', 'Le Portugal'],
    ['sciences', 'Combien font 12 + 15 ?', '27', '25', '28', '37'],
    ['nature', 'Quel animal a une trompe ?', 'L\'éléphant', 'Le rhinocéros', 'L\'hippopotame', 'La girafe'],
    ['nature', 'Quel est l\'aliment préféré des pandas ?', 'Le bambou', 'Le poisson', 'Les bananes', 'Le miel'],
    ['geo', 'Quel est le plus grand pays du monde ?', 'La Russie', 'Le Canada', 'La Chine', 'Les États-Unis'],
    ['culture', 'Combien d\'heures dans une journée ?', '24', '12', '20', '48'],
    ['sciences', 'Quel est le satellite naturel de la Terre ?', 'La Lune', 'Le Soleil', 'Mars', 'Une étoile filante']
  ];
  var PER_GAME = 10;
  var ASK = 14; // secondes pour répondre
  var LETTERS = ['A', 'B', 'C', 'D'];

  // S.pool : les questions de la partie, { q, a } (a[0] est la bonne) ; S.all : toutes les zones,
  // S.zones : celles de la question en cours (autant que de réponses).
  var S = { pool: [], order: [], qi: 0, count: PER_GAME, ask: ASK, note: '', phase: 'ask', t: 0, q: null, all: [], zones: [], answers: [], good: 0 };

  // Ce que donne la télécommande et la manette (arcade.js), avec des valeurs sûres sans elles.
  function react(t) {
    return X.react ? X.react(t) : t;
  }
  function help(p) {
    return p && X.help ? Math.max(0, Math.min(2, X.help(p) || 0)) : 0;
  }
  function label(p) {
    return X.label ? X.label(p) : 'J' + p.n;
  }

  // Le nom d'un joueur sous la question, suivi de suffix : coupé avec « … » pour tenir dans sa place
  // (max de large), sinon J1, J2…
  function fitTag(c, p, suffix, size, max) {
    var name = label(p);
    c.save();
    c.font = '700 ' + Math.round(size) + 'px "Space Grotesk", system-ui, sans-serif';
    var out = name + suffix;
    if (c.measureText(out).width > max) {
      var cut = name;
      while (cut.length > 1 && c.measureText(cut + '…' + suffix).width > max) cut = cut.slice(0, -1);
      out = cut.length > 1 ? cut + '…' + suffix : 'J' + p.n + suffix;
    }
    c.restore();
    return out;
  }

  // Les questions ajoutées dans les réglages : { q: 'texte', a: ['bonne', 'fausse', …] } (2 à 4 réponses).
  function ownQuestions() {
    var st = X.settings ? X.settings() : null;
    var list = st && Array.isArray(st.questions) ? st.questions : [];
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var o = list[i];
      if (!o || typeof o.q !== 'string' || !o.q || !Array.isArray(o.a)) continue;
      var a = o.a.filter(function (x) { return typeof x === 'string' && x; }).slice(0, 4);
      if (a.length >= 2) out.push({ q: o.q, a: a });
    }
    return out;
  }

  // Les questions de la partie selon le thème choisi. « Tous » mêle les questions maison aux autres ;
  // « Mes questions » : seulement celles-là (et toutes les autres s'il n'y en a pas encore).
  function buildPool(theme) {
    var builtin = function (keep) {
      return QUESTIONS.filter(function (raw) { return keep(raw[0]); }).map(function (raw) { return { q: raw[1], a: raw.slice(2) }; });
    };
    var own = ownQuestions();
    var pool;
    S.note = '';
    if (theme === 'miennes') pool = own;
    else if (!theme || theme === 'tout') pool = builtin(function () { return true; }).concat(own);
    else pool = builtin(function (tag) { return tag === theme; });
    if (!pool.length) {
      pool = builtin(function () { return true; });
      // Dit au départ de la partie (pas pendant l'explication, où on ne le verrait pas).
      if (theme === 'miennes') S.note = 'Pas encore de questions à toi : toutes les questions';
    }
    return pool;
  }

  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i];
      a[i] = a[j];
      a[j] = t;
    }
    return a;
  }

  function nextQuestion() {
    if (S.qi >= S.count) {
      X.finish('Fin du quiz !');
      return;
    }
    var item = S.pool[S.order[S.qi % S.order.length]];
    S.q = item.q;
    // Pas plus de réponses que de meubles : on garde la bonne et on retire des fausses.
    var room = Math.max(2, Math.min(4, S.all.length));
    var answers = item.a.slice(0, room).map(function (txt, i) { return { text: txt, good: i === 0 }; });
    shuffle(answers);
    S.answers = answers;
    S.zones = S.all.slice(0, answers.length);
    S.good = 0;
    for (var i = 0; i < answers.length; i++) if (answers[i].good) S.good = i;
    S.phase = 'ask';
    // Le temps choisi dans les règles, allongé par « Temps pour réagir ».
    S.t = S.ask;
    A.players.forEach(function (p) {
      p.choice = -1;
      p.at = 0;
      p.double = false;
    });
    S.qi++;
    A.round = S.qi;
  }

  function reveal() {
    S.phase = 'reveal';
    S.t = 4;
    var any = false;
    A.players.forEach(function (p) {
      if (p.choice < 0) return;
      any = true;
      if (p.choice === S.good) {
        var pts = 10 + Math.round(10 * Math.max(0, p.at / S.ask));
        if (p.double) pts *= 2;
        p.pts += pts;
        p.gain = '+' + pts;
      } else {
        var lost = p.double ? 10 : 0;
        p.pts = Math.max(0, p.pts - lost);
        p.gain = lost ? '−' + lost : '0';
      }
    });
    var z = S.zones[S.good];
    if (z) X.sparks(z.x, z.y, '#ffe066', 30);
    X.Sound.play(any ? 'chime' : 'bad');
    if (any) X.Sound.play('applause');
  }

  ARCADE.add('quiz', {
    state: S, // pour les tests
    duration: 0,
    start: function (A) {
      // Les règles (modes.js) : nombre de questions, temps pour répondre, thème.
      var R = A.rules || {};
      S.pool = buildPool(R.theme || 'tout');
      S.count = Math.min(R.count || PER_GAME, S.pool.length);
      S.ask = react(R.time || ASK);
      // Chaque partie rend ses jokers à chaque joueur : un, et un ou deux de plus avec l'aide.
      A.players.forEach(function (p) { p.jokers = 1 + help(p); p.double = false; });
      S.order = shuffle(S.pool.map(function (q, i) { return i; }));
      S.qi = 0;
      S.all = X.zones(4);
      nextQuestion();
    },
    join: function (A, p) {
      p.choice = -1;
      p.at = 0;
      p.double = false;
      p.jokers = 1 + help(p);
    },
    press: function (A, p, bit) {
      if (S.phase !== 'ask') return;
      if (bit === X.KEY.JUMP) {
        if (!(p.jokers > 0) || p.double || p.choice >= 0) return;
        p.jokers--;
        p.double = true;
        X.Sound.play('powerup');
        X.toast(label(p) + ' joue son joker : ×2 !', p.color);
        return;
      }
      if (p.choice >= 0) return;
      var z = X.zoneAt(S.zones, p.x, p.y);
      if (!z) {
        X.Sound.play('bad');
        return;
      }
      p.choice = z.i;
      p.at = S.t;
      X.Sound.play('click');
      if (A.players.every(function (o) { return o.choice >= 0; })) S.t = Math.min(S.t, 0.6);
    },
    update: function (A, dt) {
      if (!dt) return;
      if (S.note) {
        X.toast(S.note, '#ffe066');
        S.note = '';
      }
      S.t -= dt;
      if (S.phase === 'ask') {
        if (S.t <= 3 && Math.floor(S.t + dt) !== Math.floor(S.t) && S.t > 0) X.Sound.play('tick');
        if (S.t <= 0) reveal();
      } else if (S.t <= 0) {
        nextQuestion();
      }
    },
    draw: function (c, A, u) {
      if (root.ART) {
        root.ART.backdrop(c, A, 'studio');
      } else {
        var g = c.createLinearGradient(0, 0, 0, A.H);
        g.addColorStop(0, '#20134a');
        g.addColorStop(1, '#0b0820');
        c.fillStyle = g;
        c.fillRect(0, 0, A.W, A.H);
      }
      // Projecteurs de plateau télé.
      for (var k = 0; k < 5; k++) {
        var bx = ((k + 0.5) / 5) * A.W + Math.sin(A.t * 0.7 + k) * u;
        var beam = c.createLinearGradient(bx, 0, bx, A.H);
        beam.addColorStop(0, 'rgba(255,255,255,0.10)');
        beam.addColorStop(1, 'rgba(255,255,255,0)');
        c.fillStyle = beam;
        c.beginPath();
        c.moveTo(bx - 0.2 * u, 0);
        c.lineTo(bx + 0.2 * u, 0);
        c.lineTo(bx + 1.6 * u, A.H);
        c.lineTo(bx - 1.6 * u, A.H);
        c.closePath();
        c.fill();
      }
      // Les meubles : des podiums de plateau télé, bord jaune, ampoules qui clignotent.
      X.drawShapes(c, { art: 'podium', fill: '#1d1640', stroke: 'rgba(255,255,255,0.25)', width: 0.05 * u });
      if (root.ART) root.ART.bulbs(c, A, { colors: ['#ffd426', '#ff7ad9', '#5ff2ff'], step: 0.5 * u, inset: 0.32, speed: 6 });
      // Les réponses posées sur les meubles.
      for (var i = 0; i < S.zones.length && i < S.answers.length; i++) drawAnswer(c, S.zones[i], S.answers[i], i, u);
    },
    drawTop: function (c, A, u) {
      // La question, en haut.
      // « Taille du texte sur le mur » : les lignes sont coupées et espacées à la taille agrandie
      // (X.text agrandit size lui-même), pour que la question reste dans son cadre.
      var size = Math.min(0.55 * u, A.W / 22);
      var big = size * textScale();
      var lines = X.wrap(c, S.q || '', A.W * 0.8, big);
      var top = 1.45 * u;
      var h = lines.length * big * 1.25 + 0.5 * u;
      c.save();
      X.round(c, A.W * 0.08, top - 0.35 * u, A.W * 0.84, h, 0.3 * u);
      c.fillStyle = 'rgba(255,255,255,0.95)';
      c.fill();
      c.lineWidth = 0.08 * u;
      c.strokeStyle = '#020203';
      c.stroke();
      c.restore();
      for (var l = 0; l < lines.length; l++) X.text(c, lines[l], A.W / 2, top + big * 0.55 + l * big * 1.25, size, 'center', '#1b1240');
      // Chrono.
      if (S.phase === 'ask') {
        var frac = Math.max(0, S.t / S.ask);
        c.fillStyle = 'rgba(255,255,255,0.15)';
        c.fillRect(A.W * 0.08, top + h - 0.25 * u, A.W * 0.84, 0.12 * u);
        c.fillStyle = frac < 0.25 ? '#ff4a4a' : '#2fd16a';
        c.fillRect(A.W * 0.08, top + h - 0.25 * u, A.W * 0.84 * frac, 0.12 * u);
      }
      // Qui a répondu (on ne montre pas quoi avant la réponse).
      for (var i = 0; i < A.players.length; i++) {
        var p = A.players[i];
        var x = A.W / 2 + (i - (A.players.length - 1) / 2) * 1.6 * u;
        var y = top + h + 0.3 * u;
        var suffix = (p.double ? ' ×2' : '') + (p.choice >= 0 ? ' ✓' : '');
        if (S.phase === 'reveal') suffix = ' ' + (p.gain || '');
        // Chaque joueur a 1,6 u de large : un pseudo trop long est raccourci pour ne pas toucher le voisin.
        X.text(c, fitTag(c, p, suffix, 0.3 * u, 1.45 * u), x, y, 0.3 * u, 'center', p.color);
        if (S.phase === 'reveal' && p.choice >= 0 && S.zones[p.choice]) {
          var z = S.zones[p.choice];
          c.fillStyle = p.color;
          c.beginPath();
          c.arc(z.x - 0.8 * u + i * 0.4 * u, z.y + 0.9 * u, 0.16 * u, 0, Math.PI * 2);
          c.fill();
        }
      }
      for (i = 0; i < A.players.length; i++) {
        if (S.phase === 'ask' && A.players[i].choice < 0) X.crosshair(c, A.players[i]);
      }
    },
    hudLine: function () {
      return 'Question ' + S.qi + ' / ' + S.count;
    },
    padMsg: function () {
      if (S.phase === 'reveal') return 'La bonne réponse était : ' + (S.answers[S.good] ? S.answers[S.good].text : '');
      return 'Vise la bonne réponse sur les meubles, puis Répondre. Joker : ×2 (ou −10).';
    }
  });

  function drawAnswer(c, z, ans, i, u) {
    var reveal = S.phase === 'reveal';
    var on = reveal && ans.good;
    var off = reveal && !ans.good;
    c.save();
    X.zonePath(c, z);
    c.globalAlpha = off ? 0.25 : 1;
    c.fillStyle = z.color;
    c.globalAlpha *= on ? 0.95 : 0.55;
    c.fill();
    c.globalAlpha = off ? 0.3 : 1;
    c.lineWidth = (on ? 0.16 : 0.08) * u;
    c.strokeStyle = on ? '#ffffff' : '#020203';
    if (on) {
      c.shadowColor = '#ffe066';
      c.shadowBlur = 30;
    }
    c.stroke();
    c.restore();
    // L'étiquette de la réponse, sur le meuble.
    var size = Math.min(0.42 * u, A.W / 32);
    var big = size * textScale();
    var lines = X.wrap(c, ans.text, Math.max(3 * u, z.r * 2.4), big);
    // Largeur réelle du texte, pour que la pastille de la lettre ne le touche pas.
    c.save();
    c.font = '700 ' + Math.round(big) + 'px "Space Grotesk", system-ui, sans-serif';
    var w = 0;
    lines.forEach(function (l) { w = Math.max(w, c.measureText(l).width); });
    c.restore();
    w = Math.max(w * 1.08 + 1.35 * u, 2.4 * u);
    var h = lines.length * big * 1.2 + 0.35 * u;
    var x = Math.max(0.2 * u, Math.min(A.W - w - 0.2 * u, z.x - w / 2));
    var y = Math.max(0.2 * u, Math.min(A.H - h - 0.2 * u, z.y - h / 2));
    c.save();
    c.globalAlpha = off ? 0.35 : 1;
    X.round(c, x, y, w, h, 0.2 * u);
    c.fillStyle = '#ffffff';
    c.fill();
    c.lineWidth = 0.07 * u;
    c.strokeStyle = '#020203';
    c.stroke();
    c.fillStyle = z.color;
    c.beginPath();
    c.arc(x + 0.45 * u, y + h / 2, 0.3 * u, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.restore();
    c.globalAlpha = off ? 0.35 : 1;
    X.text(c, LETTERS[i], x + 0.45 * u, y + h / 2, 0.32 * u, 'center', '#020203');
    for (var l = 0; l < lines.length; l++) {
      X.text(c, lines[l], x + 0.95 * u + (w - 1.1 * u) / 2, y + 0.18 * u + big * 0.6 + l * big * 1.2, size, 'center', '#1b1240');
    }
    c.globalAlpha = 1;
  }
})(this);
