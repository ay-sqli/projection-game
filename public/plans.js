// Plans tout prêts pour jouer sur un mur blanc, sans meuble à caler : chaque plan est une liste de
// formes déjà posées (avec leur matière et leur décor) que l'on projette telles quelles. Ils servent au
// jeu de plateforme, aux petits jeux et aux ambiances, comme des formes calées à la main.
// Partagé par le serveur (host/core.js) et la télécommande (aperçus). Écrit en ES5.
//
// Points de 0 à 1 dans l'image (x vers la droite, y vers le bas), pour une image 16:9. Repères pour le
// plus petit héros : un saut monte d'environ 0,15 en y, et franchit un trou d'environ 0,13 en x.
// Les plans gardent ces marges (marche de 0,12 environ, trou de 0,07 au plus), dans les deux sens,
// car le départ et l'arrivée s'échangent d'un niveau à l'autre. Les tests le vérifient.
(function (root) {
  'use strict';

  function deco(list) {
    var out = {};
    (list || '').split(' ').forEach(function (k) {
      if (k) out[k] = true;
    });
    return out;
  }

  function shape(type, name, points, mat, decos) {
    return { type: type, name: name, points: points, locked: true, game: { mat: mat, deco: deco(decos) } };
  }

  // Rectangle (Surface) du coin haut gauche (x0, y0) au coin bas droit (x1, y1).
  function rect(name, x0, y0, x1, y1, mat, decos) {
    return shape('surface', name, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], mat, decos);
  }
  // Quadrilatère quelconque (Surface), points dans le sens des aiguilles d'une montre.
  function quad(name, pts, mat, decos) {
    return shape('surface', name, pts, mat, decos);
  }
  // Planche (Limite) de (x0, y0) à (x1, y1). Debout, c'est un tronc ou un poteau qu'on traverse.
  function line(name, x0, y0, x1, y1, mat) {
    return shape('ligne', name, [[x0, y0], [x1, y1]], mat);
  }
  // Rond de rayon r (en largeur d'image), qui reste rond sur une image 16:9.
  function round(name, cx, cy, r, mat, decos) {
    var pts = [];
    var ry = (r * 16) / 9;
    for (var i = 0; i < 5; i++) {
      var a = -Math.PI / 2 + (i / 5) * Math.PI * 2;
      pts.push([Math.round((cx + Math.cos(a) * r) * 10000) / 10000, Math.round((cy + Math.sin(a) * ry) * 10000) / 10000]);
    }
    return shape('cercle', name, pts, mat, decos);
  }
  // Contour arrondi (Forme libre) passant par ces points.
  function blob(name, pts, mat, decos) {
    return shape('libre', name, pts, mat, decos);
  }
  // Ligne courbe (Courbe) passant par ces points : une liane, un pont qui pend, une cime d'arbre.
  function arc(name, pts, mat) {
    return shape('courbe', name, pts, mat);
  }

  // Les thèmes, dans l'ordre de la liste de la télécommande.
  var GROUPS = [
    { id: 'nature', name: 'Nature' },
    { id: 'feu', name: 'Glace et feu' },
    { id: 'construit', name: 'Constructions' },
    { id: 'fantaisie', name: 'Fantaisie' },
    { id: 'defi', name: 'Défis' },
    { id: 'duel', name: 'À plusieurs' }
  ];

  var PLANS = [
    // ---------- Nature ----------
    {
      id: 'prairie', group: 'nature',
      name: 'Prairie',
      hint: 'Facile : un pré, une mare, une planche, une colline et un nuage.',
      game: { time: 'day', weather: 'clair' },
      shapes: [
        rect('Pré', 0, 0.8, 0.42, 1, 'herbe', 'arbres fleurs buissons'),
        round('Rocher', 0.24, 0.76, 0.028, 'pierre'),
        rect('Mare', 0.42, 0.88, 0.56, 1, 'eau'),
        line('Planche', 0.37, 0.67, 0.51, 0.67, 'bois'),
        blob('Colline', [[0.53, 0.86], [0.6, 0.77], [0.7, 0.745], [0.82, 0.79], [0.82, 0.98], [0.54, 0.98]], 'terre', 'buissons rochers'),
        rect('Pré du bout', 0.8, 0.8, 1, 1, 'herbe', 'fleurs arbres'),
        line('Nuage', 0.62, 0.6, 0.75, 0.6, 'nuage')
      ]
    },
    {
      id: 'montagne', group: 'nature',
      name: 'Montagne',
      hint: 'Une grande montagne à gravir, un sommet glacé et une corniche.',
      game: { time: 'auto', weather: 'clair' },
      shapes: [
        rect('Vallée', 0, 0.84, 0.2, 1, 'herbe', 'arbres fleurs'),
        blob('Montagne', [[0.1, 0.99], [0.3, 0.74], [0.44, 0.52], [0.56, 0.52], [0.7, 0.74], [0.9, 0.99]], 'pierre', 'rochers'),
        blob('Glacier', [[0.43, 0.54], [0.5, 0.48], [0.57, 0.54], [0.53, 0.6], [0.47, 0.6]], 'glace'),
        line('Nuage', 0.2, 0.58, 0.31, 0.58, 'nuage'),
        line('Corniche', 0.66, 0.6, 0.77, 0.6, 'bois'),
        rect('Vallée du bout', 0.8, 0.86, 1, 1, 'herbe', 'arbres buissons')
      ]
    },
    {
      id: 'grotte', group: 'nature',
      name: 'Grotte',
      hint: 'Une caverne : stalactites, champignons et rivière souterraine.',
      game: { time: 'night', weather: 'clair' },
      shapes: [
        rect('Voûte', 0, 0, 1, 0.1, 'pierre'),
        blob('Stalactite', [[0.2, 0.06], [0.27, 0.06], [0.235, 0.3]], 'pierre'),
        blob('Grande stalactite', [[0.5, 0.06], [0.58, 0.06], [0.54, 0.36]], 'pierre'),
        blob('Pointe', [[0.8, 0.06], [0.86, 0.06], [0.83, 0.28]], 'pierre'),
        rect('Sol', 0, 0.8, 0.3, 1, 'pierre', 'champignons rochers'),
        blob('Cristal', [[0.05, 0.66], [0.1, 0.63], [0.15, 0.66], [0.1, 0.74]], 'glace'),
        rect('Rivière', 0.3, 0.9, 0.64, 1, 'eau'),
        round('Galet', 0.37, 0.84, 0.026, 'pierre'),
        round('Gros galet', 0.47, 0.83, 0.03, 'pierre'),
        round('Petit galet', 0.565, 0.84, 0.026, 'pierre'),
        rect('Sol du bout', 0.64, 0.79, 1, 1, 'pierre', 'champignons'),
        line('Corniche', 0.72, 0.64, 0.86, 0.64, 'bois')
      ]
    },
    {
      id: 'foret', group: 'nature',
      name: 'Forêt',
      hint: 'Trois grands arbres : on grimpe de branche en branche jusqu\'aux cimes.',
      game: { time: 'auto', weather: 'clair' },
      shapes: [
        rect('Sous-bois', 0, 0.84, 0.46, 1, 'herbe', 'buissons fleurs champignons'),
        rect('Ruisseau', 0.46, 0.9, 0.54, 1, 'eau'),
        rect('Clairière', 0.54, 0.84, 1, 1, 'herbe', 'buissons fleurs'),
        line('Chêne', 0.16, 0.84, 0.16, 0.6, 'bois'),
        line('Branche', 0.08, 0.73, 0.24, 0.73, 'bois'),
        arc('Feuillage', [[0.06, 0.63], [0.16, 0.6], [0.26, 0.63]], 'herbe'),
        line('Hêtre', 0.42, 0.84, 0.42, 0.58, 'bois'),
        line('Grosse branche', 0.34, 0.73, 0.5, 0.73, 'bois'),
        arc('Cime', [[0.32, 0.62], [0.42, 0.59], [0.52, 0.62]], 'herbe'),
        line('Sapin', 0.74, 0.84, 0.74, 0.6, 'bois'),
        line('Branche basse', 0.66, 0.74, 0.82, 0.74, 'bois'),
        arc('Grande cime', [[0.62, 0.63], [0.74, 0.6], [0.86, 0.63]], 'herbe')
      ]
    },
    {
      id: 'riviere', group: 'nature',
      name: 'Rivière',
      hint: 'Des troncs qui flottent sur la rivière : saute de l\'un à l\'autre.',
      game: { time: 'day', weather: 'clair' },
      shapes: [
        rect('Rive', 0, 0.8, 0.2, 1, 'herbe', 'arbres fleurs'),
        rect('Rivière', 0.2, 0.88, 0.8, 1, 'eau'),
        line('Tronc', 0.23, 0.84, 0.31, 0.84, 'bois'),
        line('Bûche', 0.35, 0.82, 0.43, 0.82, 'bois'),
        line('Gros tronc', 0.47, 0.84, 0.55, 0.84, 'bois'),
        line('Branche morte', 0.59, 0.82, 0.67, 0.82, 'bois'),
        line('Petit tronc', 0.71, 0.84, 0.77, 0.84, 'bois'),
        line('Saule', 0.42, 0.7, 0.54, 0.7, 'bois'),
        rect('Rive du bout', 0.8, 0.8, 1, 1, 'herbe', 'buissons fleurs')
      ]
    },
    {
      id: 'plage', group: 'nature',
      name: 'Plage',
      hint: 'Sable chaud, palmier, rochers dans les vagues et un ponton.',
      game: { time: 'afternoon', weather: 'clair' },
      shapes: [
        rect('Sable', 0, 0.82, 0.5, 1, 'terre', 'rochers'),
        rect('Caisse', 0.3, 0.74, 0.36, 0.82, 'bois'),
        line('Palmier', 0.42, 0.82, 0.45, 0.62, 'bois'),
        arc('Palmes', [[0.37, 0.64], [0.45, 0.6], [0.53, 0.64]], 'herbe'),
        rect('Mer', 0.5, 0.9, 1, 1, 'eau'),
        round('Rocher', 0.57, 0.84, 0.03, 'pierre'),
        round('Gros rocher', 0.67, 0.82, 0.032, 'pierre'),
        round('Récif', 0.77, 0.83, 0.03, 'pierre'),
        line('Mouette', 0.6, 0.64, 0.72, 0.64, 'nuage'),
        rect('Ponton', 0.84, 0.8, 1, 0.85, 'bois')
      ]
    },
    {
      id: 'jungle', group: 'nature',
      name: 'Jungle',
      hint: 'Lianes, grandes feuilles et un arbre géant au-dessus de la mare.',
      game: { time: 'day', weather: 'clair' },
      shapes: [
        rect('Sol', 0, 0.82, 0.3, 1, 'herbe', 'arbres buissons fleurs'),
        rect('Mare', 0.3, 0.9, 0.7, 1, 'eau'),
        arc('Liane', [[0.3, 0.7], [0.4, 0.76], [0.5, 0.72]], 'herbe'),
        arc('Longue liane', [[0.52, 0.72], [0.6, 0.78], [0.7, 0.72]], 'herbe'),
        arc('Grande feuille', [[0.36, 0.64], [0.42, 0.61], [0.48, 0.64]], 'herbe'),
        rect('Sol du bout', 0.7, 0.82, 1, 1, 'herbe', 'fleurs buissons'),
        line('Arbre géant', 0.86, 0.82, 0.86, 0.6, 'bois'),
        line('Branche', 0.88, 0.72, 0.98, 0.72, 'bois'),
        arc('Cime', [[0.78, 0.63], [0.86, 0.6], [0.94, 0.63]], 'herbe')
      ]
    },
    {
      id: 'desert', group: 'nature',
      name: 'Désert',
      hint: 'Dunes de sable, cactus et une petite oasis. Le vent souffle.',
      game: { time: 'afternoon', weather: 'vent' },
      shapes: [
        rect('Sable', 0, 0.86, 0.36, 1, 'terre'),
        blob('Dune', [[0.04, 0.87], [0.14, 0.79], [0.24, 0.81], [0.32, 0.87]], 'terre'),
        rect('Cactus', 0.27, 0.76, 0.3, 0.86, 'herbe'),
        rect('Oasis', 0.36, 0.9, 0.5, 1, 'eau'),
        round('Pierre', 0.43, 0.87, 0.024, 'pierre'),
        rect('Sable du bout', 0.5, 0.86, 1, 1, 'terre'),
        blob('Grande dune', [[0.56, 0.87], [0.68, 0.77], [0.8, 0.75], [0.92, 0.8], [0.96, 0.87]], 'terre', 'rochers'),
        rect('Grand cactus', 0.84, 0.67, 0.87, 0.78, 'herbe')
      ]
    },
    {
      id: 'marais', group: 'nature',
      name: 'Marais',
      hint: 'Îlots de boue, nénuphars et planches qui craquent, sous la pluie.',
      game: { time: 'auto', weather: 'pluie' },
      shapes: [
        rect('Berge', 0, 0.82, 0.18, 1, 'terre', 'champignons buissons'),
        rect('Eau trouble', 0.18, 0.9, 0.82, 1, 'eau'),
        line('Nénuphar', 0.21, 0.86, 0.27, 0.86, 'herbe'),
        blob('Îlot', [[0.3, 0.84], [0.36, 0.8], [0.42, 0.84], [0.38, 0.92], [0.33, 0.92]], 'terre', 'champignons'),
        line('Planche pourrie', 0.45, 0.82, 0.53, 0.82, 'fragile'),
        line('Grand nénuphar', 0.56, 0.86, 0.62, 0.86, 'herbe'),
        blob('Îlot de boue', [[0.65, 0.84], [0.7, 0.8], [0.76, 0.84], [0.73, 0.92], [0.67, 0.92]], 'terre'),
        line('Branche de saule', 0.36, 0.68, 0.5, 0.68, 'bois'),
        rect('Berge du bout', 0.82, 0.82, 1, 1, 'terre', 'champignons')
      ]
    },
    {
      id: 'collines', group: 'nature',
      name: 'Collines',
      hint: 'Des collines qui ondulent, douces à parcourir, et deux nuages.',
      game: { time: 'auto', weather: 'clair' },
      shapes: [
        blob('Collines', [[0, 0.86], [0.15, 0.77], [0.3, 0.84], [0.45, 0.73], [0.6, 0.82], [0.75, 0.71], [0.9, 0.8], [1, 0.77], [1, 0.99], [0, 0.99]], 'herbe', 'arbres fleurs buissons'),
        round('Rocher', 0.3, 0.81, 0.024, 'pierre'),
        line('Nuage', 0.18, 0.66, 0.28, 0.66, 'nuage'),
        line('Petit nuage', 0.5, 0.61, 0.6, 0.61, 'nuage'),
        line('Planche', 0.8, 0.62, 0.9, 0.62, 'bois')
      ]
    },

    // ---------- Glace et feu ----------
    {
      id: 'banquise', group: 'feu',
      name: 'Banquise',
      hint: 'Glace qui glisse, icebergs sur l\'eau froide, igloo… et il neige.',
      game: { time: 'day', weather: 'neige' },
      shapes: [
        rect('Banquise', 0, 0.8, 0.24, 1, 'glace'),
        blob('Igloo', [[0.05, 0.81], [0.08, 0.73], [0.12, 0.7], [0.16, 0.73], [0.19, 0.81]], 'glace'),
        rect('Mer glacée', 0.24, 0.9, 0.76, 1, 'eau'),
        blob('Iceberg', [[0.28, 0.76], [0.33, 0.745], [0.38, 0.76], [0.36, 0.85], [0.3, 0.86]], 'glace'),
        blob('Grand iceberg', [[0.44, 0.7], [0.5, 0.68], [0.56, 0.7], [0.55, 0.8], [0.45, 0.82]], 'glace'),
        line('Flocon', 0.42, 0.55, 0.52, 0.55, 'nuage'),
        blob('Petit iceberg', [[0.62, 0.74], [0.67, 0.725], [0.72, 0.74], [0.7, 0.84], [0.64, 0.85]], 'glace'),
        rect('Banquise du bout', 0.76, 0.78, 1, 1, 'glace')
      ]
    },
    {
      id: 'volcan', group: 'feu',
      name: 'Volcan',
      hint: 'Un volcan au milieu d\'un lac de lave, et des pierres qui s\'effondrent.',
      game: { time: 'night', weather: 'clair' },
      shapes: [
        rect('Rive', 0, 0.78, 0.2, 1, 'pierre', 'rochers'),
        rect('Lave', 0.2, 0.9, 0.8, 1, 'lave'),
        line('Pierre fragile', 0.23, 0.75, 0.31, 0.75, 'fragile'),
        blob('Volcan', [[0.31, 0.97], [0.38, 0.8], [0.45, 0.66], [0.55, 0.66], [0.62, 0.8], [0.69, 0.97]], 'terre', 'rochers'),
        round('Cratère', 0.5, 0.67, 0.022, 'lave'),
        line('Fumée', 0.44, 0.53, 0.56, 0.53, 'nuage'),
        line('Pierre qui tombe', 0.69, 0.75, 0.77, 0.75, 'fragile'),
        rect('Rive du bout', 0.8, 0.78, 1, 1, 'pierre', 'rochers')
      ]
    },
    {
      id: 'lacgele', group: 'feu',
      name: 'Lac gelé',
      hint: 'Un grand lac gelé qui glisse, avec des trous dans la glace. Il neige.',
      game: { time: 'auto', weather: 'neige' },
      shapes: [
        rect('Rive', 0, 0.82, 0.12, 1, 'terre', 'rochers'),
        rect('Eau glacée', 0.12, 0.9, 0.88, 1, 'eau'),
        rect('Glace', 0.12, 0.84, 0.4, 0.9, 'glace'),
        rect('Glace fine', 0.46, 0.84, 0.7, 0.9, 'glace'),
        round('Boule de neige', 0.58, 0.8, 0.022, 'glace'),
        rect('Dernière glace', 0.75, 0.84, 0.88, 0.9, 'glace'),
        line('Branche gelée', 0.36, 0.7, 0.5, 0.7, 'bois'),
        rect('Rive du bout', 0.88, 0.82, 1, 1, 'terre', 'rochers')
      ]
    },
    {
      id: 'forge', group: 'feu',
      name: 'Forge',
      hint: 'Piliers de pierre au-dessus de la lave, et un tapis vers les fourneaux.',
      game: { time: 'night', weather: 'clair' },
      shapes: [
        rect('Atelier', 0, 0.78, 0.14, 1, 'pierre'),
        rect('Enclume', 0.06, 0.73, 0.1, 0.78, 'pierre'),
        rect('Lave', 0.14, 0.9, 0.86, 1, 'lave'),
        rect('Pilier', 0.18, 0.76, 0.24, 1, 'pierre'),
        rect('Pilier haut', 0.3, 0.72, 0.36, 1, 'pierre'),
        rect('Grand pilier', 0.42, 0.68, 0.48, 1, 'pierre'),
        line('Poutre', 0.28, 0.57, 0.4, 0.57, 'bois'),
        rect('Chaîne', 0.52, 0.68, 0.66, 0.72, 'tapis_d'),
        rect('Pilier fendu', 0.7, 0.72, 0.76, 1, 'pierre'),
        rect('Dernier pilier', 0.8, 0.76, 0.86, 1, 'pierre'),
        rect('Fourneau', 0.86, 0.78, 1, 1, 'pierre')
      ]
    },
    {
      id: 'sources', group: 'feu',
      name: 'Sources chaudes',
      hint: 'Des geysers qui font rebondir jusqu\'aux corniches, au-dessus de l\'eau.',
      game: { time: 'sunset', weather: 'clair' },
      shapes: [
        rect('Rocher', 0, 0.8, 0.16, 1, 'pierre', 'rochers'),
        rect('Eau chaude', 0.16, 0.9, 0.84, 1, 'eau'),
        rect('Geyser', 0.2, 0.86, 0.26, 0.9, 'trampo'),
        line('Corniche', 0.24, 0.62, 0.38, 0.62, 'pierre'),
        rect('Grand geyser', 0.42, 0.86, 0.48, 0.9, 'trampo'),
        line('Haute corniche', 0.46, 0.58, 0.6, 0.58, 'pierre'),
        rect('Petit geyser', 0.64, 0.86, 0.7, 0.9, 'trampo'),
        line('Corniche du bout', 0.68, 0.62, 0.82, 0.62, 'pierre'),
        rect('Rocher du bout', 0.84, 0.8, 1, 1, 'pierre', 'rochers')
      ]
    },
    {
      id: 'pic', group: 'feu',
      name: 'Pic enneigé',
      hint: 'Grimpe les corniches glacées jusqu\'au sommet, sous la neige.',
      game: { time: 'day', weather: 'neige' },
      shapes: [
        rect('Pied', 0, 0.84, 0.2, 1, 'pierre', 'rochers'),
        round('Rocher', 0.1, 0.8, 0.022, 'pierre'),
        line('Corniche glacée', 0.18, 0.74, 0.32, 0.74, 'glace'),
        line('Corniche', 0.3, 0.63, 0.43, 0.63, 'pierre'),
        quad('Pic', [[0.44, 0.52], [0.56, 0.52], [0.62, 1], [0.38, 1]], 'pierre'),
        line('Autre corniche', 0.57, 0.63, 0.7, 0.63, 'pierre'),
        line('Corniche verglacée', 0.68, 0.74, 0.82, 0.74, 'glace'),
        rect('Pied du bout', 0.8, 0.84, 1, 1, 'pierre', 'rochers')
      ]
    },

    // ---------- Constructions ----------
    {
      id: 'chateau', group: 'construit',
      name: 'Château',
      hint: 'Deux tours, un pont-levis au-dessus des douves et un grand donjon.',
      game: { time: 'auto', weather: 'clair' },
      shapes: [
        rect('Jardin', 0, 0.82, 0.16, 1, 'herbe', 'fleurs buissons'),
        rect('Tour gauche', 0.16, 0.68, 0.28, 1, 'pierre'),
        rect('Douves', 0.28, 0.9, 0.7, 1, 'eau'),
        line('Pont-levis', 0.28, 0.68, 0.7, 0.68, 'bois'),
        line('Bannière', 0.42, 0.54, 0.56, 0.54, 'nuage'),
        rect('Tour droite', 0.7, 0.68, 0.82, 1, 'pierre'),
        line('Créneau', 0.74, 0.56, 0.84, 0.56, 'bois'),
        rect('Donjon', 0.84, 0.44, 0.98, 1, 'pierre', 'champignons')
      ]
    },
    {
      id: 'usine', group: 'construit',
      name: 'Usine',
      hint: 'Tapis roulants, trampoline et caisses fragiles : ça bouge !',
      game: { time: 'afternoon', weather: 'clair' },
      shapes: [
        rect('Quai', 0, 0.8, 0.16, 1, 'pierre'),
        rect('Tapis', 0.16, 0.8, 0.44, 0.86, 'tapis_d'),
        line('Grue', 0.24, 0.66, 0.36, 0.66, 'bois'),
        rect('Caisses', 0.48, 0.76, 0.56, 0.84, 'fragile'),
        rect('Trampoline', 0.6, 0.86, 0.68, 0.9, 'trampo'),
        rect('Tapis retour', 0.6, 0.66, 0.84, 0.7, 'tapis_g'),
        line('Passerelle', 0.5, 0.54, 0.7, 0.54, 'bois'),
        rect('Bassin', 0.16, 0.94, 0.84, 1, 'eau'),
        rect('Quai du bout', 0.84, 0.78, 1, 1, 'pierre')
      ]
    },
    {
      id: 'toits', group: 'construit',
      name: 'Toits de la ville',
      hint: 'De toit en toit au-dessus de la rue : cheminée, fil à linge, ballon.',
      game: { time: 'sunset', weather: 'clair' },
      shapes: [
        rect('Immeuble', 0, 0.66, 0.14, 1, 'pierre'),
        rect('Maison', 0.18, 0.74, 0.32, 1, 'bois'),
        quad('Toit', [[0.19, 0.74], [0.23, 0.66], [0.27, 0.66], [0.31, 0.74]], 'terre'),
        rect('Tour', 0.35, 0.58, 0.5, 1, 'pierre'),
        rect('Cheminée', 0.4, 0.5, 0.43, 0.58, 'terre'),
        line('Fil à linge', 0.5, 0.6, 0.58, 0.68, 'bois'),
        rect('Boutique', 0.58, 0.7, 0.72, 1, 'terre'),
        rect('Hôtel', 0.76, 0.6, 0.88, 1, 'pierre'),
        line('Ballon', 0.62, 0.48, 0.73, 0.48, 'nuage'),
        rect('Kiosque', 0.9, 0.72, 1, 1, 'bois')
      ]
    },
    {
      id: 'pyramide', group: 'construit',
      name: 'Pyramide',
      hint: 'Une pyramide à grandes marches au milieu du sable.',
      game: { time: 'afternoon', weather: 'clair' },
      shapes: [
        rect('Sable', 0, 0.86, 0.24, 1, 'terre'),
        rect('Première marche', 0.24, 0.78, 0.76, 1, 'pierre'),
        rect('Deuxième marche', 0.3, 0.69, 0.7, 0.78, 'pierre'),
        rect('Troisième marche', 0.36, 0.6, 0.64, 0.69, 'pierre'),
        rect('Quatrième marche', 0.42, 0.51, 0.58, 0.6, 'pierre'),
        rect('Sommet', 0.47, 0.45, 0.53, 0.51, 'terre'),
        rect('Sable du bout', 0.76, 0.86, 1, 1, 'terre'),
        rect('Cactus', 0.88, 0.78, 0.9, 0.86, 'herbe')
      ]
    },
    {
      id: 'pont', group: 'construit',
      name: 'Pont suspendu',
      hint: 'Un pont qui pend au-dessus d\'un canyon, avec des planches qui lâchent.',
      game: { time: 'auto', weather: 'clair' },
      shapes: [
        rect('Falaise', 0, 0.66, 0.16, 1, 'pierre', 'rochers'),
        rect('Torrent', 0.16, 0.94, 0.84, 1, 'eau'),
        arc('Pont', [[0.16, 0.66], [0.26, 0.7], [0.36, 0.72]], 'bois'),
        line('Planche', 0.37, 0.73, 0.45, 0.73, 'fragile'),
        line('Planche usée', 0.46, 0.735, 0.54, 0.735, 'fragile'),
        line('Vieille planche', 0.55, 0.73, 0.63, 0.73, 'fragile'),
        arc('Suite du pont', [[0.64, 0.72], [0.74, 0.7], [0.84, 0.66]], 'bois'),
        line('Nuage', 0.44, 0.6, 0.56, 0.6, 'nuage'),
        rect('Falaise du bout', 0.84, 0.66, 1, 1, 'pierre', 'rochers')
      ]
    },
    {
      id: 'chantier', group: 'construit',
      name: 'Chantier',
      hint: 'Échafaudages, poutre et une grue : grimpe jusqu\'à la flèche.',
      game: { time: 'day', weather: 'clair' },
      shapes: [
        rect('Terrain', 0, 0.86, 0.38, 1, 'terre', 'rochers'),
        rect('Caisses', 0.08, 0.8, 0.14, 0.86, 'bois'),
        line('Échafaudage', 0.24, 0.76, 0.38, 0.76, 'bois'),
        line('Poutre', 0.36, 0.65, 0.64, 0.65, 'pierre'),
        rect('Flaque', 0.38, 0.94, 0.62, 1, 'eau'),
        line('Échafaudage droit', 0.62, 0.76, 0.76, 0.76, 'bois'),
        rect('Terrain du bout', 0.62, 0.86, 1, 1, 'terre'),
        line('Mât de la grue', 0.86, 0.86, 0.86, 0.4, 'pierre'),
        line('Palette', 0.78, 0.65, 0.88, 0.65, 'bois'),
        line('Seau', 0.88, 0.54, 0.96, 0.54, 'bois'),
        line('Flèche', 0.7, 0.43, 0.98, 0.43, 'pierre')
      ]
    },
    {
      id: 'temple', group: 'construit',
      name: 'Temple',
      hint: 'Marches, colonnes et toit du temple : monte jusqu\'au fronton.',
      game: { time: 'sunset', weather: 'clair' },
      shapes: [
        rect('Parvis', 0, 0.86, 0.2, 1, 'pierre'),
        rect('Socle', 0.2, 0.82, 0.8, 1, 'pierre'),
        rect('Marche', 0.24, 0.78, 0.76, 0.82, 'pierre'),
        line('Colonne', 0.3, 0.78, 0.3, 0.5, 'pierre'),
        line('Colonne 2', 0.4, 0.78, 0.4, 0.5, 'pierre'),
        line('Colonne 3', 0.6, 0.78, 0.6, 0.5, 'pierre'),
        line('Colonne 4', 0.7, 0.78, 0.7, 0.5, 'pierre'),
        rect('Autel', 0.46, 0.69, 0.54, 0.78, 'pierre'),
        rect('Statue', 0.24, 0.69, 0.29, 0.78, 'pierre'),
        rect('Autre statue', 0.71, 0.69, 0.76, 0.78, 'pierre'),
        line('Lampe', 0.2, 0.6, 0.29, 0.6, 'bois'),
        line('Autre lampe', 0.71, 0.6, 0.8, 0.6, 'bois'),
        line('Toit', 0.2, 0.5, 0.8, 0.5, 'pierre'),
        quad('Fronton', [[0.3, 0.49], [0.46, 0.41], [0.54, 0.41], [0.7, 0.49]], 'pierre'),
        rect('Parvis du bout', 0.8, 0.86, 1, 1, 'pierre')
      ]
    },
    {
      id: 'port', group: 'construit',
      name: 'Port',
      hint: 'Quai, bateaux et caisses flottantes jusqu\'à la jetée.',
      game: { time: 'day', weather: 'clair' },
      shapes: [
        rect('Quai', 0, 0.8, 0.22, 1, 'bois'),
        rect('Mer', 0.22, 0.9, 1, 1, 'eau'),
        blob('Barque', [[0.26, 0.84], [0.42, 0.84], [0.4, 0.92], [0.28, 0.92]], 'bois'),
        line('Mât', 0.34, 0.84, 0.34, 0.62, 'bois'),
        line('Vigie', 0.3, 0.71, 0.38, 0.71, 'bois'),
        rect('Caisse flottante', 0.46, 0.83, 0.52, 0.88, 'bois'),
        blob('Bateau', [[0.56, 0.82], [0.74, 0.82], [0.72, 0.91], [0.58, 0.91]], 'bois'),
        rect('Caisses', 0.62, 0.76, 0.67, 0.82, 'bois'),
        line('Mouette', 0.5, 0.64, 0.6, 0.64, 'nuage'),
        rect('Jetée', 0.78, 0.8, 1, 0.86, 'bois')
      ]
    },
    {
      id: 'village', group: 'construit',
      name: 'Village',
      hint: 'Une rue, des maisons aux toits pointus, un puits et une clôture.',
      game: { time: 'auto', weather: 'clair' },
      shapes: [
        rect('Rue', 0, 0.88, 1, 1, 'terre', 'fleurs buissons'),
        rect('Maison', 0.12, 0.77, 0.24, 0.88, 'bois'),
        quad('Toit', [[0.11, 0.77], [0.16, 0.69], [0.2, 0.69], [0.25, 0.77]], 'terre'),
        round('Puits', 0.34, 0.86, 0.025, 'pierre'),
        rect('Mairie', 0.42, 0.76, 0.56, 0.88, 'pierre'),
        quad('Grand toit', [[0.41, 0.76], [0.46, 0.68], [0.52, 0.68], [0.57, 0.76]], 'bois'),
        line('Clôture', 0.62, 0.82, 0.7, 0.82, 'bois'),
        rect('Ferme', 0.76, 0.77, 0.88, 0.88, 'bois'),
        quad('Toit de la ferme', [[0.75, 0.77], [0.8, 0.69], [0.84, 0.69], [0.89, 0.77]], 'terre')
      ]
    },
    {
      id: 'mine', group: 'construit',
      name: 'Mine',
      hint: 'Rails qui roulent, wagon, étais de bois et lac souterrain.',
      game: { time: 'night', weather: 'clair' },
      shapes: [
        rect('Entrée', 0, 0.8, 0.16, 1, 'pierre', 'rochers'),
        rect('Rails', 0.16, 0.8, 0.4, 0.84, 'tapis_d'),
        rect('Wagon', 0.26, 0.75, 0.32, 0.8, 'bois'),
        line('Étai', 0.38, 0.7, 0.48, 0.7, 'bois'),
        rect('Rails du retour', 0.45, 0.8, 0.7, 0.84, 'tapis_g'),
        round('Minerai', 0.62, 0.77, 0.018, 'pierre'),
        line('Poutre', 0.56, 0.67, 0.7, 0.67, 'bois'),
        rect('Lac souterrain', 0.16, 0.92, 0.74, 1, 'eau'),
        rect('Sortie', 0.74, 0.8, 1, 1, 'pierre', 'champignons')
      ]
    },
    {
      id: 'phare', group: 'construit',
      name: 'Phare',
      hint: 'Saute de rocher en rocher jusqu\'au phare, et grimpe tout en haut.',
      game: { time: 'sunset', weather: 'clair' },
      shapes: [
        blob('Rochers', [[0, 0.8], [0.1, 0.77], [0.2, 0.81], [0.2, 0.98], [0, 0.98]], 'pierre'),
        rect('Mer', 0.2, 0.9, 0.8, 1, 'eau'),
        round('Rocher', 0.26, 0.86, 0.025, 'pierre'),
        round('Rocher plat', 0.34, 0.85, 0.025, 'pierre'),
        rect('Île du phare', 0.4, 0.82, 0.62, 1, 'pierre', 'fleurs'),
        rect('Phare', 0.48, 0.51, 0.56, 0.82, 'pierre'),
        line('Galerie', 0.44, 0.72, 0.6, 0.72, 'bois'),
        line('Haute galerie', 0.44, 0.62, 0.6, 0.62, 'bois'),
        quad('Lanterne', [[0.47, 0.51], [0.5, 0.46], [0.54, 0.46], [0.57, 0.51]], 'terre'),
        round('Écueil', 0.68, 0.86, 0.025, 'pierre'),
        round('Dernier rocher', 0.75, 0.85, 0.025, 'pierre'),
        rect('Falaise', 0.8, 0.8, 1, 1, 'pierre', 'fleurs')
      ]
    },

    // ---------- Fantaisie ----------
    {
      id: 'iles', group: 'fantaisie',
      name: 'Îles flottantes',
      hint: 'Des îles rondes au-dessus de la mer, reliées par des nuages.',
      game: { time: 'auto', weather: 'clair' },
      shapes: [
        rect('Mer', 0, 0.92, 1, 1, 'eau'),
        blob('Île du départ', [[0.01, 0.7], [0.09, 0.67], [0.18, 0.7], [0.14, 0.8], [0.08, 0.86], [0.03, 0.8]], 'herbe', 'arbres fleurs'),
        line('Nuage', 0.2, 0.62, 0.29, 0.62, 'nuage'),
        round('Île ronde', 0.36, 0.67, 0.045, 'terre', 'champignons'),
        line('Petit nuage', 0.42, 0.52, 0.52, 0.52, 'nuage'),
        blob('Grande île', [[0.53, 0.63], [0.63, 0.6], [0.74, 0.63], [0.71, 0.74], [0.63, 0.8], [0.56, 0.73]], 'herbe', 'arbres buissons fleurs'),
        round('Caillou', 0.81, 0.68, 0.035, 'pierre'),
        blob('Île du bout', [[0.87, 0.62], [0.94, 0.6], [0.99, 0.62], [0.99, 0.74], [0.93, 0.82], [0.88, 0.72]], 'herbe', 'fleurs')
      ]
    },
    {
      id: 'nuages', group: 'fantaisie',
      name: 'Royaume des nuages',
      hint: 'Tout en nuages, sous un arc-en-ciel : on saute au-dessus du vide.',
      game: { time: 'day', weather: 'clair' },
      shapes: [
        blob('Nuage du départ', [[0, 0.78], [0.08, 0.75], [0.16, 0.78], [0.12, 0.84], [0.03, 0.84]], 'nuage'),
        line('Nuage plat', 0.2, 0.73, 0.3, 0.73, 'nuage'),
        blob('Gros nuage', [[0.33, 0.67], [0.42, 0.63], [0.5, 0.67], [0.46, 0.73], [0.37, 0.73]], 'nuage'),
        line('Petit nuage', 0.53, 0.6, 0.61, 0.6, 'nuage'),
        arc('Arc-en-ciel', [[0.3, 0.56], [0.5, 0.48], [0.7, 0.56]], 'nuage'),
        blob('Nuage moelleux', [[0.63, 0.68], [0.7, 0.65], [0.78, 0.68], [0.75, 0.74], [0.66, 0.74]], 'nuage'),
        blob('Nuage d\'arrivée', [[0.84, 0.77], [0.92, 0.74], [1, 0.77], [0.97, 0.83], [0.87, 0.83]], 'nuage')
      ]
    },
    {
      id: 'planetes', group: 'fantaisie',
      name: 'Planètes',
      hint: 'De nuit, des petites planètes rondes à sauter dans l\'espace.',
      game: { time: 'night', weather: 'clair' },
      shapes: [
        rect('Station', 0, 0.78, 0.14, 0.86, 'pierre'),
        round('Planète', 0.21, 0.76, 0.04, 'pierre'),
        round('Lune', 0.32, 0.68, 0.03, 'glace'),
        round('Astéroïde', 0.42, 0.63, 0.02, 'pierre'),
        round('Planète géante', 0.53, 0.7, 0.06, 'terre', 'champignons'),
        line('Comète', 0.6, 0.52, 0.7, 0.5, 'nuage'),
        round('Planète rouge', 0.66, 0.72, 0.035, 'terre'),
        round('Satellite', 0.765, 0.69, 0.025, 'glace'),
        rect('Base', 0.83, 0.72, 1, 0.8, 'pierre')
      ]
    },
    {
      id: 'champignons', group: 'fantaisie',
      name: 'Champignons géants',
      hint: 'Une forêt magique : chapeaux de champignons, dont un qui fait rebondir.',
      game: { time: 'sunset', weather: 'clair' },
      shapes: [
        rect('Mousse', 0, 0.86, 0.3, 1, 'herbe', 'champignons fleurs'),
        rect('Ruisseau', 0.3, 0.92, 0.7, 1, 'eau'),
        line('Pied', 0.38, 0.92, 0.38, 0.79, 'bois'),
        blob('Chapeau', [[0.32, 0.78], [0.38, 0.75], [0.44, 0.78], [0.38, 0.8]], 'herbe'),
        line('Pied rebondissant', 0.5, 0.92, 0.5, 0.83, 'bois'),
        blob('Chapeau rebondissant', [[0.45, 0.82], [0.5, 0.79], [0.55, 0.82], [0.5, 0.84]], 'trampo'),
        line('Grand pied', 0.62, 0.92, 0.62, 0.79, 'bois'),
        blob('Grand chapeau', [[0.56, 0.78], [0.62, 0.75], [0.68, 0.78], [0.62, 0.8]], 'herbe'),
        arc('Chapeau géant', [[0.42, 0.63], [0.5, 0.6], [0.58, 0.63]], 'herbe'),
        rect('Mousse du bout', 0.7, 0.86, 1, 1, 'herbe', 'champignons')
      ]
    },
    {
      id: 'bonbons', group: 'fantaisie',
      name: 'Pays des bonbons',
      hint: 'Biscuits, guimauves, gaufrettes, une sucette qui rebondit et du caramel brûlant.',
      game: { time: 'day', weather: 'clair' },
      shapes: [
        rect('Biscuit', 0, 0.82, 0.18, 1, 'terre'),
        line('Sucre d\'orge', 0.06, 0.7, 0.14, 0.7, 'glace'),
        rect('Caramel brûlant', 0.18, 0.9, 0.82, 1, 'lave'),
        blob('Guimauve', [[0.21, 0.8], [0.27, 0.78], [0.33, 0.8], [0.3, 0.84], [0.24, 0.84]], 'nuage'),
        line('Gaufrette', 0.38, 0.78, 0.48, 0.78, 'bois'),
        blob('Grosse guimauve', [[0.52, 0.8], [0.58, 0.78], [0.64, 0.8], [0.61, 0.84], [0.55, 0.84]], 'nuage'),
        line('Gaufrette au chocolat', 0.68, 0.78, 0.78, 0.78, 'bois'),
        rect('Gâteau', 0.82, 0.8, 1, 1, 'terre'),
        round('Sucette', 0.9, 0.765, 0.022, 'trampo'),
        line('Cerise', 0.84, 0.67, 0.96, 0.67, 'nuage')
      ]
    },

    // ---------- Défis ----------
    {
      id: 'escalier', group: 'defi',
      name: 'Escalier géant',
      hint: 'Défi : monte les marches au-dessus de la lave, puis redescends.',
      game: { time: 'auto', weather: 'clair' },
      shapes: [
        rect('Lave', 0, 0.95, 1, 1, 'lave'),
        rect('Marche 1', 0, 0.88, 0.08, 1, 'pierre'),
        rect('Marche 2', 0.11, 0.79, 0.18, 1, 'bois'),
        rect('Marche 3', 0.21, 0.7, 0.28, 1, 'pierre'),
        rect('Marche 4', 0.31, 0.61, 0.38, 1, 'bois'),
        rect('Sommet', 0.41, 0.52, 0.59, 1, 'pierre'),
        rect('Marche 5', 0.62, 0.61, 0.69, 1, 'bois'),
        rect('Marche 6', 0.72, 0.7, 0.79, 1, 'pierre'),
        rect('Marche 7', 0.82, 0.79, 0.89, 1, 'bois'),
        rect('Marche 8', 0.92, 0.88, 1, 1, 'pierre')
      ]
    },
    {
      id: 'zigzag', group: 'defi',
      name: 'Zigzag',
      hint: 'Défi : des planches en zigzag pour monter, puis pour redescendre.',
      game: { time: 'auto', weather: 'clair' },
      shapes: [
        rect('Départ', 0, 0.86, 0.2, 1, 'herbe', 'fleurs'),
        rect('Lave', 0.2, 0.92, 0.8, 1, 'lave'),
        line('Planche 1', 0.16, 0.76, 0.3, 0.76, 'bois'),
        line('Planche 2', 0.04, 0.66, 0.18, 0.66, 'bois'),
        line('Planche 3', 0.16, 0.56, 0.32, 0.56, 'bois'),
        line('Passerelle', 0.34, 0.48, 0.66, 0.48, 'pierre'),
        line('Planche 4', 0.68, 0.56, 0.84, 0.56, 'bois'),
        line('Planche 5', 0.82, 0.66, 0.96, 0.66, 'bois'),
        line('Planche 6', 0.7, 0.76, 0.84, 0.76, 'bois'),
        rect('Arrivée', 0.8, 0.86, 1, 1, 'herbe', 'fleurs')
      ]
    },
    {
      id: 'fragiles', group: 'defi',
      name: 'Pierres fragiles',
      hint: 'Défi : chaque pierre s\'effondre, ne t\'arrête pas au-dessus de la lave !',
      game: { time: 'night', weather: 'clair' },
      shapes: [
        rect('Départ', 0, 0.8, 0.12, 1, 'pierre'),
        rect('Lave', 0.12, 0.9, 0.88, 1, 'lave'),
        line('Pierre 1', 0.15, 0.78, 0.21, 0.78, 'fragile'),
        line('Pierre 2', 0.24, 0.74, 0.3, 0.74, 'fragile'),
        line('Pierre 3', 0.33, 0.7, 0.39, 0.7, 'fragile'),
        line('Pierre 4', 0.42, 0.74, 0.48, 0.74, 'fragile'),
        line('Pierre 5', 0.51, 0.78, 0.57, 0.78, 'fragile'),
        line('Pierre 6', 0.6, 0.74, 0.66, 0.74, 'fragile'),
        line('Pierre 7', 0.69, 0.7, 0.75, 0.7, 'fragile'),
        line('Pierre 8', 0.78, 0.75, 0.84, 0.75, 'fragile'),
        rect('Arrivée', 0.88, 0.8, 1, 1, 'pierre')
      ]
    },
    {
      id: 'trampolines', group: 'defi',
      name: 'Trampolines',
      hint: 'Défi : rebondis de trampoline en nuage jusqu\'à l\'autre bout.',
      game: { time: 'day', weather: 'clair' },
      shapes: [
        rect('Départ', 0, 0.8, 0.12, 1, 'pierre'),
        rect('Eau', 0.12, 0.94, 0.88, 1, 'eau'),
        rect('Trampoline 1', 0.16, 0.86, 0.24, 0.89, 'trampo'),
        line('Nuage 1', 0.26, 0.6, 0.34, 0.6, 'nuage'),
        rect('Trampoline 2', 0.36, 0.84, 0.44, 0.87, 'trampo'),
        line('Nuage 2', 0.46, 0.56, 0.54, 0.56, 'nuage'),
        rect('Trampoline 3', 0.56, 0.86, 0.64, 0.89, 'trampo'),
        line('Nuage 3', 0.66, 0.6, 0.74, 0.6, 'nuage'),
        rect('Trampoline 4', 0.76, 0.84, 0.84, 0.87, 'trampo'),
        rect('Arrivée', 0.88, 0.8, 1, 1, 'pierre')
      ]
    },

    // ---------- À plusieurs ----------
    {
      id: 'arene', group: 'duel',
      name: 'Arène',
      hint: 'Symétrique, pour les combats et les parties à plusieurs.',
      game: { time: 'sunset', weather: 'clair' },
      shapes: [
        rect('Piste gauche', 0.03, 0.82, 0.42, 1, 'pierre', 'rochers'),
        rect('Trampoline', 0.42, 0.9, 0.58, 0.94, 'trampo'),
        rect('Piste droite', 0.58, 0.82, 0.97, 1, 'pierre', 'rochers'),
        line('Balcon gauche', 0.18, 0.67, 0.34, 0.67, 'bois'),
        line('Balcon droit', 0.66, 0.67, 0.82, 0.67, 'bois'),
        line('Sommet', 0.42, 0.53, 0.58, 0.53, 'pierre'),
        line('Nuage gauche', 0.04, 0.53, 0.15, 0.53, 'nuage'),
        line('Nuage droit', 0.85, 0.53, 0.96, 0.53, 'nuage')
      ]
    },
    {
      id: 'ring', group: 'duel',
      name: 'Ring',
      hint: 'Un ring plat, ses cordes et deux étages : parfait pour les combats.',
      game: { time: 'night', weather: 'clair' },
      shapes: [
        rect('Ring', 0.02, 0.82, 0.98, 1, 'bois'),
        line('Poteau gauche', 0.06, 0.82, 0.06, 0.64, 'pierre'),
        line('Poteau droit', 0.94, 0.82, 0.94, 0.64, 'pierre'),
        line('Corde', 0.06, 0.71, 0.94, 0.71, 'nuage'),
        line('Plateforme gauche', 0.2, 0.59, 0.36, 0.59, 'bois'),
        line('Plateforme droite', 0.64, 0.59, 0.8, 0.59, 'bois'),
        line('Projecteur', 0.4, 0.49, 0.6, 0.49, 'nuage')
      ]
    },
    {
      id: 'colline', group: 'duel',
      name: 'Roi de la colline',
      hint: 'Une colline au centre et un trône au sommet à défendre.',
      game: { time: 'auto', weather: 'clair' },
      shapes: [
        rect('Plaine', 0, 0.86, 1, 1, 'herbe', 'fleurs buissons'),
        blob('Colline', [[0.25, 0.87], [0.4, 0.71], [0.5, 0.65], [0.6, 0.71], [0.75, 0.87]], 'terre', 'rochers'),
        line('Trône', 0.44, 0.53, 0.56, 0.53, 'pierre'),
        line('Nuage gauche', 0.06, 0.74, 0.18, 0.74, 'nuage'),
        line('Nuage droit', 0.82, 0.74, 0.94, 0.74, 'nuage')
      ]
    },
    {
      id: 'deuxtours', group: 'duel',
      name: 'Deux tours',
      hint: 'Une tour par équipe, reliées par un pont au-dessus de la rivière.',
      game: { time: 'sunset', weather: 'clair' },
      shapes: [
        rect('Pré', 0, 0.88, 0.36, 1, 'herbe', 'fleurs'),
        rect('Rivière', 0.36, 0.92, 0.64, 1, 'eau'),
        rect('Pré d\'en face', 0.64, 0.88, 1, 1, 'herbe', 'fleurs'),
        rect('Base de la tour', 0.08, 0.78, 0.26, 0.88, 'pierre'),
        rect('Tour rouge', 0.14, 0.66, 0.26, 0.78, 'pierre'),
        line('Pont', 0.26, 0.66, 0.74, 0.66, 'bois'),
        line('Drapeau', 0.44, 0.54, 0.56, 0.54, 'nuage'),
        rect('Tour bleue', 0.74, 0.66, 0.86, 0.78, 'pierre'),
        rect('Base de l\'autre tour', 0.74, 0.78, 0.92, 0.88, 'pierre')
      ]
    }
  ];

  function byId(id) {
    for (var i = 0; i < PLANS.length; i++) if (PLANS[i].id === id) return PLANS[i];
    return null;
  }

  // Profil où s'ouvre un plan quand le profil en cours garde un calage fait à la main.
  var PROFILE = 'Mur blanc';

  var API = { list: PLANS, groups: GROUPS, byId: byId, PROFILE: PROFILE };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.PLANS = API;
})(this);
