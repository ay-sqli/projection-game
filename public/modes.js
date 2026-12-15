// Listes partagées des nouvelles parties de l'application : les petits jeux, les ambiances et les
// scènes de la vue 3D. Chargé par le serveur (Node), l'écran du projecteur, la télécommande et la manette.
// Écrit en ES5.
(function (root) {
  'use strict';

  // Petits jeux joués sur les formes calées. « aim » : on vise avec le téléphone (pointeur) ;
  // « move » : on se déplace avec ◀ ▶ et on saute, comme dans le jeu de plateforme.
  // a et b : les noms des deux boutons de la manette (a = bouton Tir, b = bouton Saut).
  var ARCADE = {
    lampe: {
      label: 'Lampe torche', icon: '🔦', pad: 'aim', a: 'Attraper', b: 'Éclair',
      hint: 'La pièce est noire : ton téléphone est une lampe. Trouve les gemmes cachées et attrape les fantômes en les gardant dans ta lumière.'
    },
    cibles: {
      label: 'Tir aux cibles', icon: '🎯', pad: 'aim', a: 'Tir', b: 'Recharger',
      hint: 'Des cibles sortent de derrière les meubles : vise avec le téléphone et tire. Attention aux bombes !'
    },
    bille: {
      label: 'Bille à guider', icon: '🔵', pad: 'move', a: 'Frein', b: 'Saut', stick: '🕹️ ◀ ▶ pousser · ▲ bond · ▼ frein',
      hint: 'Fais rouler ta bille le long des formes jusqu\'au panier. ◀ ▶ pour pousser, Saut pour un petit bond.'
    },
    defense: {
      label: 'Défense de base', icon: '🏰', pad: 'aim', a: 'Poser', b: 'Changer',
      hint: 'Des monstres marchent sur les meubles vers ton cristal. Vise un sol et tire pour poser une tour ; Saut change de tour.'
    },
    briques: {
      label: 'Casse-briques', icon: '🧱', pad: 'aim', a: 'Lancer', b: 'Bouclier',
      hint: 'La balle rebondit sur les vrais meubles. Déplace ta raquette avec le téléphone, tire pour lancer la balle.'
    },
    serpent: {
      label: 'Serpent de lumière', icon: '🐍', pad: 'move', sub: 'Il va où tu pousses le stick', a: 'Turbo', b: 'Saut', stick: '🕹️ Pousse le stick là où il doit aller',
      hint: 'Ton serpent glisse autour des meubles : pousse le stick dans le sens où il doit aller. Mange les étincelles pour grandir, ne touche pas les autres serpents.'
    },
    quiz: {
      label: 'Quiz des meubles', icon: '❓', pad: 'aim', a: 'Répondre', b: 'Joker',
      hint: 'Chaque meuble porte une réponse : vise la bonne et appuie sur Répondre. Joker : points doublés… ou perdus.'
    },
    memoire: {
      label: 'Mémoire lumineuse', icon: '🧠', pad: 'aim', a: 'Toucher', b: 'Revoir',
      hint: 'Les meubles s\'allument un par un : regarde bien, puis touche-les dans le même ordre. La suite s\'allonge à chaque tour.'
    },
    couleurs: {
      label: 'Guerre des couleurs', icon: '🎨', pad: 'move', a: 'Frein', b: 'Saut', stick: '🕹️ ◀ ▶ rouler · ▲ bond · ▼ frein',
      hint: 'Ta bille peint tout ce qu\'elle touche. À la fin, la couleur qui couvre le plus de meubles gagne.'
    },
    tour: {
      label: 'Tour en équilibre', icon: '🗼', pad: 'move', sub: 'Chacun son tour, avec le stick', a: 'Lâcher', b: 'Tourner', stick: '🕹️ ◀ ▶ la grue · ▲ tourner · ▼ lâcher',
      hint: 'Empile les blocs sur ton étagère, chacun son tour. Lâche au bon moment : un bloc trop au bord fait tout tomber.'
    },
    chaine: {
      label: 'Réaction en chaîne', icon: '🔔', pad: 'aim', a: 'Poser', b: 'Tourner',
      hint: 'Des billes tombent : pose des planches pour les guider jusqu\'à la cloche. Vise une planche et Poser pour l\'enlever.'
    },
    course: {
      label: 'Course autour des meubles', icon: '🏎️', pad: 'move', sub: 'La voiture va où tu pousses le stick', a: 'Turbo', b: 'Saut', stick: '🕹️ Pousse le stick là où tu veux aller',
      hint: 'Trois tours de circuit entre les meubles, en passant les portes dans l\'ordre. Pousse le stick là où tu veux aller, Saut pour sauter.'
    },
    peche: {
      label: 'Pêche au mur', icon: '🎣', pad: 'aim', a: 'Pêcher', b: 'Remonter',
      hint: 'Vise et lance ta ligne. Quand un poisson mord (!), appuie vite sur Pêcher. Gare aux méduses !'
    },
    enigme: {
      label: 'Énigme de la pièce', icon: '🗝️', pad: 'aim', a: 'Appuyer', b: 'Effacer',
      hint: 'La pièce est noire : ta lampe révèle des symboles et leurs chiffres. Tape le code dans l\'ordre demandé pour ouvrir la porte.'
    },
    fenetre: {
      label: 'Fenêtre magique', icon: '🪟', pad: 'aim', a: 'Lancer', b: 'Changer',
      hint: 'Le mur s\'ouvre sur un autre monde. Lance à chaque créature ce qu\'elle demande. Changer choisit fruit, poisson ou étoile.'
    },
    piegeur: {
      label: 'Le piégeur', icon: '🪤', pad: 'move', sub: 'Un joueur piège, les autres courent', a: 'Sprint', b: 'Saut', stick: '🕹️ ◀ ▶ bouger · ▲ sauter · ▼ descendre',
      hint: 'Un joueur pose des pièges avec le viseur, les autres courent jusqu\'au drapeau. On change de piégeur à chaque manche.'
    },
    combat: {
      label: 'Combat', icon: '🥊', pad: 'move', a: 'Frapper', b: 'Saut', stick: '🕹️ ◀ ▶ bouger · ▲ sauter · ▼ descendre', sub: '31 combattants, contre l\'ordinateur ou à deux',
      hint: 'Contre l\'ordinateur ou contre un joueur 2, avec 31 combattants au choix. Les meubles deviennent une arène. Frapper (garde appuyé pour tirer), Saut deux fois en l\'air, recule pour te protéger. Deux manches pour gagner.'
    },
    colline: {
      label: 'Roi de la colline', icon: '👑', pad: 'move', a: 'Frapper', b: 'Saut', stick: '🕹️ ◀ ▶ bouger · ▲ sauter · ▼ descendre', sub: 'Reste seul sous la couronne',
      hint: 'Une couronne se pose sur un meuble : reste seul dessous pour marquer, et pousse les autres. Elle change de meuble de temps en temps. 25 points pour gagner.'
    },
    survie: {
      label: 'Survie', icon: '🛡️', pad: 'move', a: 'Frapper', b: 'Saut', stick: '🕹️ ◀ ▶ bouger · ▲ sauter · ▼ descendre', sub: 'Tous ensemble contre les vagues',
      hint: 'Tous dans la même équipe contre des vagues d\'ennemis de plus en plus forts. Trois vies chacun : tenez le plus de vagues possible.'
    },
    tournoi: {
      label: 'Tournoi', icon: '🏆', pad: 'move', a: 'Frapper', b: 'Saut', stick: '🕹️ ◀ ▶ bouger · ▲ sauter · ▼ descendre', sub: 'Six combats jusqu\'au champion',
      hint: 'Six adversaires de plus en plus forts, et un champion géant à la fin. À plusieurs, vous êtes dans la même équipe.'
    },
    cartes: {
      label: 'Dernière carte', icon: '🃏', pad: 'cards', flat: true, a: 'Jouer', b: 'Piocher', sub: 'Jeu de cartes, ta main sur ton téléphone',
      hint: 'Pose une carte de la même couleur ou du même signe que celle du dessus. ⊘ fait passer le suivant, ⇄ change le sens, +2 et +4 font piocher, ★ choisit la couleur. Quand il te reste une carte, touche vite « Dernière carte ! », sinon tu en pioches deux. Le premier qui n\'a plus de carte gagne.'
    },
    chevaux: {
      label: 'Petits chevaux', icon: '🎲', pad: 'cards', flat: true, a: 'Choisir', b: 'Lancer', sub: 'Plateau de 2 à 4, règles du Parchís',
      hint: 'Lance les deux dés sur ton téléphone. Chaque dé est un nombre de pas : choisis le nombre de pas, puis le pion (les deux dés sur le même pion ou sur deux pions). Un 6 fait sortir un pion, un double fait rejouer. Prendre un pion adverse le renvoie à la maison et te donne 20 pas de bonus ; faire arriver un pion au centre t\'en donne 10 : tu choisis quel pion les fait. Les étoiles protègent. Le premier avec ses quatre pions au centre gagne.'
    },
    ejection: {
      label: 'Éjection', icon: '💥', pad: 'move', a: 'Frapper', b: 'Saut', stick: '🕹️ ◀ ▶ bouger · ▲ sauter · ▼ descendre', sub: 'Sors ton adversaire du mur',
      hint: 'Les coups font monter un pourcentage : plus il est haut, plus on vole loin. Sors l\'autre du mur ! Trois vies chacun.'
    }
  };
  var ARCADE_ORDER = ['lampe', 'cibles', 'bille', 'defense', 'briques', 'serpent', 'quiz', 'memoire', 'couleurs', 'tour',
    'chaine', 'course', 'peche', 'enigme', 'fenetre', 'piegeur', 'combat', 'colline',
    'survie', 'tournoi', 'ejection', 'cartes', 'chevaux'];

  // ---------- règles de chaque petit jeu (écran « Règles » de la télécommande) ----------
  // Chaque règle : k (nom), label, opts (liste de [valeur, libellé]), def (la valeur d'origine du jeu),
  // hint (facultatif). La valeur par défaut est toujours celle du jeu d'avant : rien ne change tant
  // qu'on ne touche pas aux règles. Les petits jeux lisent A.rules (voir arcade.js).
  var LEN = { k: 'len', label: 'Durée de la partie', opts: [['court', 'Courte'], ['normal', 'Normale'], ['long', 'Longue']], def: 'normal' };
  var LEN_FACTOR = { court: 0.6, normal: 1, long: 1.6 };
  var CPU = { k: 'cpu', label: 'Niveau de l\'ordinateur', opts: [['facile', 'Facile'], ['normal', 'Normal'], ['fort', 'Fort']], def: 'normal' };
  var PICK = { k: 'pick', label: 'Choix du combattant', opts: [['choix', 'Chacun choisit'], ['hasard', 'Au hasard']], def: 'choix' };
  var BOTS = {
    k: 'bots', label: 'Robots', def: 'auto',
    opts: [['auto', 'Seulement si on est seul'], [0, 'Aucun'], [1, '1'], [2, '2'], [3, '3']],
    hint: 'Les robots prennent les places libres autour de la table (4 places en tout).'
  };
  var BOT_LVL = { k: 'botLvl', label: 'Niveau des robots', opts: [['facile', 'Facile'], ['normal', 'Normal'], ['fort', 'Fort']], def: 'normal' };
  function onOff(k, label, def, hint) {
    return { k: k, label: label, opts: [[false, 'Non'], [true, 'Oui']], def: def, hint: hint };
  }
  var RULES = {
    combat: [
      { k: 'rounds', label: 'Manches pour gagner', opts: [[1, '1'], [2, '2'], [3, '3']], def: 2 },
      { k: 'time', label: 'Chrono de chaque manche', opts: [[45, '45 s'], [60, '60 s'], [99, '99 s'], [0, 'Sans chrono']], def: 60 },
      { k: 'hp', label: 'Points de vie', opts: [[70, '70'], [100, '100'], [150, '150']], def: 100 },
      CPU,
      onOff('teams', 'À 4 : deux contre deux', false, 'J1 et J3 contre J2 et J4.'),
      PICK
    ],
    ejection: [
      { k: 'lives', label: 'Vies', opts: [[1, '1'], [2, '2'], [3, '3'], [5, '5']], def: 3 },
      CPU,
      onOff('teams', 'À 4 : deux contre deux', false, 'J1 et J3 contre J2 et J4.'),
      PICK
    ],
    colline: [
      { k: 'goal', label: 'Points pour gagner', opts: [[15, '15'], [25, '25'], [40, '40']], def: 25 },
      PICK
    ],
    survie: [
      { k: 'lives', label: 'Vies de chacun', opts: [[1, '1'], [3, '3'], [5, '5']], def: 3 },
      { k: 'diff', label: 'Difficulté des vagues', opts: [['facile', 'Facile'], ['normal', 'Normale'], ['difficile', 'Difficile']], def: 'normal' },
      PICK
    ],
    tournoi: [
      { k: 'fights', label: 'Nombre de combats', opts: [[3, '3'], [6, '6']], def: 6 },
      { k: 'diff', label: 'Difficulté', opts: [['facile', 'Facile'], ['normal', 'Normale'], ['difficile', 'Difficile']], def: 'normal' },
      PICK
    ],
    cartes: [
      onOff('stack', 'Cumuler les +2 et les +4', false, 'On répond à un +2 par un +2 ou un +4, à un +4 par un +4 : le premier qui ne peut pas pioche le tout.'),
      onOff('drawUntil', 'Piocher jusqu\'à pouvoir jouer', false),
      onOff('sevenZero', 'Règle du 7-0', false, 'Un 7 échange sa main avec un joueur, un 0 fait tourner toutes les mains.'),
      onOff('challenge', 'Contester un +4', false, 'Si celui qui a posé le +4 avait une carte de la couleur demandée, c\'est lui qui pioche 4. Sinon, celui qui conteste pioche 6.'),
      { k: 'hand', label: 'Cartes au départ', opts: [[5, '5'], [7, '7'], [10, '10']], def: 7 },
      { k: 'goal', label: 'Fin de la partie', opts: [[0, 'Une seule manche'], [100, '100 points'], [200, '200 points']], def: 0, hint: 'En points : le gagnant de chaque manche marque les cartes qui restent aux autres.' },
      BOTS, BOT_LVL
    ],
    chevaux: [
      { k: 'exit', label: 'Sortir un pion', opts: [[6, 'Sur un 6'], [5, 'Sur un 5 (Parchís)']], def: 6 },
      onOff('walls', 'Barrages', false, 'Deux pions sur la même case font un mur que personne ne passe.'),
      { k: 'pawns', label: 'Pions par joueur', opts: [[2, '2'], [3, '3'], [4, '4']], def: 4 },
      BOTS, BOT_LVL
    ],
    quiz: [
      { k: 'count', label: 'Nombre de questions', opts: [[5, '5'], [10, '10'], [15, '15'], [20, '20']], def: 10 },
      { k: 'time', label: 'Temps par question', opts: [[10, '10 s'], [14, '14 s'], [20, '20 s'], [30, '30 s']], def: 14 },
      {
        k: 'theme', label: 'Thème', def: 'tout',
        opts: [['tout', 'Tous'], ['geo', 'Géographie'], ['nature', 'Animaux et nature'], ['sciences', 'Sciences et calcul'], ['culture', 'Culture et vie de tous les jours'], ['miennes', 'Mes questions']]
      }
    ],
    course: [
      { k: 'laps', label: 'Nombre de tours', opts: [[1, '1'], [3, '3'], [5, '5']], def: 3 },
      { k: 'bot', label: 'Robot', opts: [['auto', 'Seulement si on est seul'], ['toujours', 'Toujours'], ['jamais', 'Jamais']], def: 'auto' },
      BOT_LVL,
      LEN
    ]
  };
  // Les petits jeux qui ont un chrono : la durée de la partie au choix.
  ['bille', 'chaine', 'cibles', 'couleurs', 'enigme', 'fenetre', 'lampe', 'peche', 'serpent'].forEach(function (id) {
    RULES[id] = [LEN];
  });

  function sameValue(a, b) {
    return a === b || (typeof a === 'number' && typeof b === 'string' && String(a) === b);
  }

  // Les règles d'un jeu, chacune ramenée à une valeur permise (sinon la valeur d'origine).
  function cleanRules(id, r) {
    r = r && typeof r === 'object' ? r : {};
    var list = RULES[id] || [];
    var out = {};
    for (var i = 0; i < list.length; i++) {
      var rule = list[i];
      var v = rule.def;
      for (var j = 0; j < rule.opts.length; j++) {
        if (sameValue(rule.opts[j][0], r[rule.k])) v = rule.opts[j][0];
      }
      out[rule.k] = v;
    }
    return out;
  }

  // L'explication d'un jeu avec ses règles du moment (« Trois tours » devient « Cinq tours »…).
  var NUM = ['zéro', 'une', 'deux', 'trois', 'quatre', 'cinq', 'six'];
  var NUM_M = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six'];
  function cap(t) { return t.charAt(0).toUpperCase() + t.slice(1); }
  function hintFor(id, rules) {
    var info = ARCADE[id];
    if (!info) return '';
    var r = cleanRules(id, rules);
    var h = info.hint;
    if (id === 'combat') {
      h = h.replace('Deux manches pour gagner.', r.rounds === 1 ? 'Une manche pour gagner.' : cap(NUM[r.rounds] || String(r.rounds)) + ' manches pour gagner.');
      if (r.teams) h += ' À quatre : deux contre deux.';
    } else if (id === 'ejection' || id === 'survie') {
      var lives = r.lives === 1 ? 'Une vie' : cap(NUM[r.lives] || String(r.lives)) + ' vies';
      h = h.replace('Trois vies chacun', lives + ' chacun');
    } else if (id === 'colline') {
      h = h.replace('25 points pour gagner', r.goal + ' points pour gagner');
    } else if (id === 'tournoi') {
      h = h.replace('Six adversaires', cap(NUM_M[r.fights] || String(r.fights)) + ' adversaires');
    } else if (id === 'course') {
      h = h.replace('Trois tours de circuit', r.laps === 1 ? 'Un tour de circuit' : cap(NUM_M[r.laps] || String(r.laps)) + ' tours de circuit');
    } else if (id === 'chevaux') {
      h = h.replace('Un 6 fait sortir un pion', 'Un ' + r.exit + ' fait sortir un pion');
      h = h.replace('ses quatre pions', 'ses ' + (NUM_M[r.pawns] || r.pawns) + ' pions');
      if (r.walls) h += ' Deux pions sur la même case font un barrage : personne ne passe.';
    } else if (id === 'cartes') {
      if (r.stack) h += ' On peut répondre à un +2 par un +2 ou un +4, et à un +4 par un +4 : le premier qui ne peut pas pioche le tout.';
      if (r.goal) h = h.replace('Le premier qui n\'a plus de carte gagne.', 'Le gagnant de chaque manche marque les cartes des autres : le premier à ' + r.goal + ' points gagne.');
    }
    return h;
  }

  // Ambiances : rien à gagner, des animations qui suivent les formes calées.
  var AMBIANCE = {
    neon: { label: 'Néon', icon: '💡', hint: 'Des lignes lumineuses parcourent le contour de chaque forme.' },
    construction: { label: 'Construction', icon: '🏗️', hint: 'Les meubles se dessinent, se remplissent, puis se défont en poussière de lumière.' },
    feu: { label: 'Feu de cheminée', icon: '🔥', hint: 'Un feu brûle sur la forme choisie. Touche une autre forme sur la mini-vue pour le déplacer.' },
    aurore: { label: 'Aurore boréale', icon: '🌌', hint: 'Une aurore boréale et des étoiles : vise le plafond avec le projecteur.' },
    musique: { label: 'Musique', icon: '🎵', hint: 'Les contours bougent au rythme du son capté par le micro du téléphone (sinon, un rythme de démonstration).' }
  };
  var AMBIANCE_ORDER = ['neon', 'construction', 'feu', 'aurore', 'musique'];
  var PALETTES = { auto: 'Arc-en-ciel lent', chaud: 'Chaud', froid: 'Froid', fete: 'Fête' };
  var PALETTE_ORDER = ['auto', 'chaud', 'froid', 'fete'];

  function cleanArcade(a) {
    a = a && typeof a === 'object' ? a : {};
    return { game: ARCADE[a.game] ? a.game : 'lampe' };
  }

  function cleanAmbiance(a) {
    a = a && typeof a === 'object' ? a : {};
    return {
      effect: AMBIANCE[a.effect] ? a.effect : 'neon',
      palette: PALETTES[a.palette] ? a.palette : 'auto'
    };
  }

  var MODES = {
    ARCADE: ARCADE, ARCADE_ORDER: ARCADE_ORDER,
    AMBIANCE: AMBIANCE, AMBIANCE_ORDER: AMBIANCE_ORDER,
    PALETTES: PALETTES, PALETTE_ORDER: PALETTE_ORDER,
    RULES: RULES, LEN_FACTOR: LEN_FACTOR, cleanRules: cleanRules, hintFor: hintFor,
    cleanArcade: cleanArcade, cleanAmbiance: cleanAmbiance
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = MODES;
  else root.MODES = MODES;
})(this);
