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
      label: 'Bille à guider', icon: '🔵', pad: 'move', a: 'Frein', b: 'Saut',
      hint: 'Fais rouler ta bille le long des formes jusqu\'au panier. ◀ ▶ pour pousser, Saut pour un petit bond.'
    },
    defense: {
      label: 'Défense de base', icon: '🏰', pad: 'aim', a: 'Poser', b: 'Changer',
      hint: 'Des monstres marchent sur les meubles vers ton cristal. Vise un sol et tire pour poser une tour ; Saut change de tour.'
    },
    briques: {
      label: 'Casse-briques', icon: '🧱', pad: 'aim', a: 'Lancer', b: 'Bouclier',
      hint: 'La balle rebondit sur les vrais meubles. Déplace ta raquette avec le téléphone, tire pour lancer la balle.'
    }
  };
  var ARCADE_ORDER = ['lampe', 'cibles', 'bille', 'defense', 'briques'];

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
