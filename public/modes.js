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
    cleanArcade: cleanArcade, cleanAmbiance: cleanAmbiance
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = MODES;
  else root.MODES = MODES;
})(this);
