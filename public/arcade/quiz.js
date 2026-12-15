// Petit jeu « Quiz des meubles » : une question s'affiche en haut, et chaque meuble porte une
// réponse. On vise la bonne et on appuie sur Répondre (une seule fois par question). Plus on répond
// vite, plus on gagne. Joker : les points de la question comptent double, mais une erreur en coûte
// 10. Dix questions par partie. Écrit en ES5.
(function (root) {
  'use strict';

  var ARCADE = root.ARCADE;
  if (!ARCADE) return;
  var X = ARCADE.kit;
  var A = X.A;

  // La première réponse est la bonne (elles sont mélangées à l'affichage).
  var QUESTIONS = [
    ['Quelle est la capitale du Maroc ?', 'Rabat', 'Casablanca', 'Marrakech', 'Fès'],
    ['Quelle est la capitale de la France ?', 'Paris', 'Lyon', 'Marseille', 'Bordeaux'],
    ['Combien de pattes a une araignée ?', '8', '6', '10', '12'],
    ['Quelle planète est la plus proche du Soleil ?', 'Mercure', 'Vénus', 'Mars', 'Jupiter'],
    ['Quel est le plus grand océan ?', 'Pacifique', 'Atlantique', 'Indien', 'Arctique'],
    ['Combien de jours dans une année bissextile ?', '366', '365', '364', '360'],
    ['Quel animal est le plus rapide sur terre ?', 'Le guépard', 'Le lion', 'Le cheval', 'L\'antilope'],
    ['De quelle couleur est le mélange bleu + jaune ?', 'Vert', 'Violet', 'Orange', 'Marron'],
    ['Combien font 7 × 8 ?', '56', '54', '64', '48'],
    ['Quel est le plus grand désert chaud du monde ?', 'Le Sahara', 'Le Gobi', 'L\'Atacama', 'Le Kalahari'],
    ['Combien de continents compte-t-on le plus souvent ?', '7', '5', '6', '8'],
    ['Quel est l\'animal le plus grand du monde ?', 'La baleine bleue', 'L\'éléphant', 'La girafe', 'Le requin-baleine'],
    ['Quelle est la langue la plus parlée au Brésil ?', 'Le portugais', 'L\'espagnol', 'Le brésilien', 'L\'anglais'],
    ['À quelle température l\'eau bout-elle (au niveau de la mer) ?', '100 °C', '90 °C', '80 °C', '120 °C'],
    ['Combien de côtés a un hexagone ?', '6', '5', '7', '8'],
    ['Qui a peint la Joconde ?', 'Léonard de Vinci', 'Picasso', 'Van Gogh', 'Monet'],
    ['Quel gaz les plantes rejettent-elles le jour ?', 'L\'oxygène', 'Le gaz carbonique', 'L\'azote', 'L\'hélium'],
    ['Quel est le plus long fleuve d\'Afrique ?', 'Le Nil', 'Le Congo', 'Le Niger', 'Le Zambèze'],
    ['Combien de minutes dans une heure et demie ?', '90', '60', '120', '80'],
    ['Quel instrument a 88 touches ?', 'Le piano', 'L\'accordéon', 'L\'orgue de barbarie', 'Le xylophone'],
    ['Quelle est la plus haute montagne du monde ?', 'L\'Everest', 'Le Mont Blanc', 'Le Kilimandjaro', 'Le Toubkal'],
    ['Quel est le plus haut sommet du Maroc ?', 'Le Toubkal', 'Le Mont Blanc', 'Le Jbel Saghro', 'L\'Everest'],
    ['Dans quelle ville se trouve la tour Hassan ?', 'Rabat', 'Tanger', 'Agadir', 'Meknès'],
    ['Combien de joueurs dans une équipe de football sur le terrain ?', '11', '10', '9', '12'],
    ['Quel est le petit de la vache ?', 'Le veau', 'Le poulain', 'L\'agneau', 'Le chevreau'],
    ['Quel fruit est jaune et courbé ?', 'La banane', 'La poire', 'Le citron', 'La mangue'],
    ['Combien de couleurs dans un arc-en-ciel ?', '7', '5', '6', '8'],
    ['Quel est le symbole chimique de l\'eau ?', 'H₂O', 'O₂', 'CO₂', 'H₂'],
    ['Quel est le plus petit nombre premier ?', '2', '1', '3', '0'],
    ['Quelle planète est surnommée la planète rouge ?', 'Mars', 'Jupiter', 'Saturne', 'Vénus'],
    ['Quel animal fabrique le miel ?', 'L\'abeille', 'La guêpe', 'Le papillon', 'La fourmi'],
    ['Combien d\'os a un adulte environ ?', '206', '150', '300', '100'],
    ['Quelle est la capitale de l\'Espagne ?', 'Madrid', 'Barcelone', 'Séville', 'Valence'],
    ['Quelle forme a un ballon de rugby ?', 'Ovale', 'Ronde', 'Carrée', 'Triangulaire'],
    ['Quel est le contraire de « léger » ?', 'Lourd', 'Petit', 'Rapide', 'Doux'],
    ['Combien de secondes dans une minute ?', '60', '100', '30', '120'],
    ['Quel animal est appelé le roi de la jungle ?', 'Le lion', 'Le tigre', 'L\'éléphant', 'Le gorille'],
    ['Quelle saison vient après l\'hiver ?', 'Le printemps', 'L\'été', 'L\'automne', 'L\'hiver encore'],
    ['Quel pays a la forme d\'une botte ?', 'L\'Italie', 'L\'Espagne', 'La Grèce', 'Le Portugal'],
    ['Combien font 12 + 15 ?', '27', '25', '28', '37'],
    ['Quel animal a une trompe ?', 'L\'éléphant', 'Le rhinocéros', 'L\'hippopotame', 'La girafe'],
    ['Quel est l\'aliment préféré des pandas ?', 'Le bambou', 'Le poisson', 'Les bananes', 'Le miel'],
    ['Quel est le plus grand pays du monde ?', 'La Russie', 'Le Canada', 'La Chine', 'Les États-Unis'],
    ['Combien d\'heures dans une journée ?', '24', '12', '20', '48'],
    ['Quel est le satellite naturel de la Terre ?', 'La Lune', 'Le Soleil', 'Mars', 'Une étoile filante']
  ];
  var PER_GAME = 10;
  var ASK = 14; // secondes pour répondre
  var LETTERS = ['A', 'B', 'C', 'D'];

  var S = { order: [], qi: 0, phase: 'ask', t: 0, q: null, zones: [], answers: [], good: 0 };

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
    if (S.qi >= PER_GAME) {
      X.finish('Fin du quiz !');
      return;
    }
    var raw = QUESTIONS[S.order[S.qi % S.order.length]];
    S.q = raw[0];
    var answers = raw.slice(1).map(function (txt, i) { return { text: txt, good: i === 0 }; });
    shuffle(answers);
    S.answers = answers;
    S.good = 0;
    for (var i = 0; i < answers.length; i++) if (answers[i].good) S.good = i;
    S.phase = 'ask';
    S.t = ASK;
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
        var pts = 10 + Math.round(10 * Math.max(0, p.at / ASK));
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
    duration: 0,
    start: function (A) {
      // Chaque partie rend son joker à chaque joueur.
      A.players.forEach(function (p) { p.jokerUsed = false; p.double = false; });
      S.order = shuffle(QUESTIONS.map(function (q, i) { return i; }));
      S.qi = 0;
      S.zones = X.zones(4);
      nextQuestion();
    },
    join: function (A, p) {
      p.choice = -1;
      p.at = 0;
      p.double = false;
    },
    press: function (A, p, bit) {
      if (S.phase !== 'ask') return;
      if (bit === X.KEY.JUMP) {
        if (p.jokerUsed || p.choice >= 0) return;
        p.jokerUsed = true;
        p.double = true;
        X.Sound.play('powerup');
        X.toast('J' + p.n + ' joue son joker : ×2 !', p.color);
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
      var size = Math.min(0.55 * u, A.W / 22);
      var lines = X.wrap(c, S.q || '', A.W * 0.8, size);
      var top = 1.45 * u;
      var h = lines.length * size * 1.25 + 0.5 * u;
      c.save();
      X.round(c, A.W * 0.08, top - 0.35 * u, A.W * 0.84, h, 0.3 * u);
      c.fillStyle = 'rgba(255,255,255,0.95)';
      c.fill();
      c.lineWidth = 0.08 * u;
      c.strokeStyle = '#020203';
      c.stroke();
      c.restore();
      for (var l = 0; l < lines.length; l++) X.text(c, lines[l], A.W / 2, top + size * 0.55 + l * size * 1.25, size, 'center', '#1b1240');
      // Chrono.
      if (S.phase === 'ask') {
        var frac = Math.max(0, S.t / ASK);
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
        var label = 'J' + p.n + (p.double ? ' ×2' : '') + (p.choice >= 0 ? ' ✓' : '');
        if (S.phase === 'reveal') label = 'J' + p.n + ' ' + (p.gain || '');
        X.text(c, label, x, y, 0.3 * u, 'center', p.color);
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
      return 'Question ' + S.qi + ' / ' + PER_GAME;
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
    var lines = X.wrap(c, ans.text, Math.max(3 * u, z.r * 2.4), size);
    // Largeur réelle du texte, pour que la pastille de la lettre ne le touche pas.
    c.save();
    c.font = '700 ' + Math.round(size) + 'px "Space Grotesk", system-ui, sans-serif';
    var w = 0;
    lines.forEach(function (l) { w = Math.max(w, c.measureText(l).width); });
    c.restore();
    w = Math.max(w * 1.08 + 1.35 * u, 2.4 * u);
    var h = lines.length * size * 1.2 + 0.35 * u;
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
      X.text(c, lines[l], x + 0.95 * u + (w - 1.1 * u) / 2, y + 0.18 * u + size * 0.6 + l * size * 1.2, size, 'center', '#1b1240');
    }
    c.globalAlpha = 1;
  }
})(this);
