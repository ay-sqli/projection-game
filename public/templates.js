// Gabarits de formes, partagés par le serveur, l'écran du projecteur et la télécommande.
// Les points sont des décalages autour du centre de l'image, en fraction de l'image (0 à 1).
// "edges" relie des points par leur numéro ; "faces" liste les quadrilatères à remplir.
// "curve" marque une forme courbe, dessinée par curves.js : "ellipse" ou "spline".
// "minPoints" et "maxPoints" : la forme accepte qu'on ajoute ou retire des points.
(function (root) {
  // Points répartis sur une ellipse : rx et ry en fraction de l'image (16:9 → presque un cercle).
  function ring(count, rx, ry, start) {
    var out = [];
    for (var i = 0; i < count; i++) {
      var a = start + (i / count) * Math.PI * 2;
      out.push([Math.round(Math.cos(a) * rx * 1000) / 1000, Math.round(Math.sin(a) * ry * 1000) / 1000]);
    }
    return out;
  }

  var TEMPLATES = {
    surface: {
      label: 'Surface',
      hint: 'Mur, tableau, façade d\'étagère',
      points: [[-0.12, -0.1], [0.12, -0.1], [0.12, 0.1], [-0.12, 0.1]],
      edges: [[0, 1], [1, 2], [2, 3], [3, 0]],
      faces: [[0, 1, 2, 3]],
      // Largeur (point 1 → point 2) et hauteur (point 1 → point 4) du rectangle réel.
      axes: [[0, 1, 'L'], [0, 3, 'H']]
    },
    ligne: {
      label: 'Limite',
      hint: 'Un bord ou une arête',
      points: [[-0.15, 0], [0.15, 0]],
      edges: [[0, 1]],
      faces: []
    },
    cercle: {
      label: 'Cercle',
      hint: 'Objet rond, même vu de biais : 5 points sur son bord',
      points: ring(5, 0.09, 0.16, -Math.PI / 2),
      edges: [],
      faces: [],
      curve: 'ellipse',
      closed: true
    },
    courbe: {
      label: 'Courbe',
      hint: 'Arche, bord arrondi : une ligne courbe, points ajoutables',
      points: [[-0.18, 0.1], [-0.12, -0.06], [0, -0.12], [0.12, -0.06], [0.18, 0.1]],
      edges: [],
      faces: [],
      curve: 'spline',
      closed: false,
      minPoints: 3,
      maxPoints: 16
    },
    libre: {
      label: 'Forme libre',
      hint: 'Plante, tapis, coussin : un contour arrondi, points ajoutables',
      points: [[0, -0.15], [0.13, -0.08], [0.15, 0.07], [0.03, 0.15], [-0.12, 0.1], [-0.14, -0.06]],
      edges: [],
      faces: [],
      curve: 'spline',
      closed: true,
      minPoints: 3,
      maxPoints: 16
    },
    coin: {
      label: 'Coin',
      hint: 'Angle de la pièce : le sommet, puis l\'arête verticale et les 2 autres',
      points: [[0, 0], [0, -0.2], [-0.16, 0.1], [0.16, 0.1]],
      edges: [[0, 1], [0, 2], [0, 3]],
      faces: []
    },
    // Cadre du jeu : un rectangle réel sur un mur. Le jeu ne s'affiche que sur les faces de jeu,
    // de gauche à droite, redressé par la perspective (game/frame.js).
    face: {
      label: 'Cadre de jeu',
      hint: 'Là où le jeu s\'affiche, sur un pan de mur (2 pour un coin, même monde)',
      points: [[-0.2, -0.22], [0.2, -0.22], [0.2, 0.22], [-0.2, 0.22]],
      edges: [[0, 1], [1, 2], [2, 3], [3, 0]],
      faces: [[0, 1, 2, 3]],
      axes: [[0, 1, 'L'], [0, 3, 'H']]
    },
    // Boîte vue par un de ses coins : le point 0 est le coin le plus proche,
    // les points 1 à 6 font le tour. Trois faces visibles.
    boite: {
      label: 'Boîte',
      hint: 'Meuble ou étagère en volume',
      points: [[0, 0.02], [0, -0.16], [0.14, -0.08], [0.14, 0.1], [0, 0.18], [-0.14, 0.1], [-0.14, -0.08]],
      edges: [[1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 1], [0, 2], [0, 4], [0, 6]],
      faces: [[0, 6, 1, 2], [0, 2, 3, 4], [0, 4, 5, 6]],
      // Les trois arêtes qui partent du coin le plus proche : celles dont on mesure la longueur.
      axes: [[0, 2, 'L'], [0, 4, 'H'], [0, 6, 'P']]
    }
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = TEMPLATES;
  else root.TEMPLATES = TEMPLATES;
})(this);
