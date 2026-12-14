// Fichier écrit par scripts/decoupe-combattants.py : les personnages du petit jeu « Combat ».
// Chaque image est une bande de poses (fw × fh) ; roles dit quelle pose sert à quoi.
(function (root) {
  root.COMBAT_PERSOS = {
    "chaperon": {
      "label": "Chaperon",
      "color": "#ff4a4a",
      "fw": 127,
      "fh": 161,
      "n": 10,
      "footX": 77.0,
      "footY": 161,
      "height": 120,
      "roles": {
        "idle": 0,
        "walk": [
          1,
          2
        ],
        "jump": 4,
        "hit": 3,
        "heavy": 7,
        "cast": 6,
        "hurt": 8,
        "win": 9
      }
    },
    "chevaliere": {
      "label": "Chevalière",
      "color": "#c77dff",
      "fw": 127,
      "fh": 167,
      "n": 10,
      "footX": 81.5,
      "footY": 167,
      "height": 127,
      "roles": {
        "idle": 0,
        "walk": [
          1,
          2
        ],
        "jump": 4,
        "hit": 3,
        "heavy": 6,
        "cast": 6,
        "hurt": 8,
        "win": 9,
        "block": 7
      }
    },
    "sorciere": {
      "label": "Sorcière",
      "color": "#9b5cff",
      "fw": 127,
      "fh": 150,
      "n": 10,
      "footX": 79.0,
      "footY": 150,
      "height": 132,
      "roles": {
        "idle": 0,
        "walk": [
          1,
          2
        ],
        "jump": 4,
        "hit": 7,
        "heavy": 6,
        "cast": 3,
        "hurt": 8,
        "win": 9
      }
    },
    "samourai": {
      "label": "Samouraï",
      "color": "#ff7ad9",
      "fw": 120,
      "fh": 144,
      "n": 10,
      "footX": 75.0,
      "footY": 144,
      "height": 126,
      "roles": {
        "idle": 0,
        "walk": [
          1,
          2
        ],
        "jump": 4,
        "hit": 3,
        "heavy": 7,
        "cast": 6,
        "hurt": 8,
        "win": 9
      }
    },
    "epeiste": {
      "label": "Épéiste",
      "color": "#3d8bff",
      "fw": 127,
      "fh": 143,
      "n": 10,
      "footX": 75.5,
      "footY": 143,
      "height": 124,
      "roles": {
        "idle": 0,
        "walk": [
          1,
          2
        ],
        "jump": 5,
        "hit": 7,
        "heavy": 6,
        "cast": 4,
        "hurt": 8,
        "win": 9
      }
    },
    "lapin": {
      "label": "Lapin mage",
      "color": "#5ff2ff",
      "fw": 127,
      "fh": 166,
      "n": 10,
      "footX": 78.5,
      "footY": 164,
      "height": 111,
      "roles": {
        "idle": 0,
        "walk": [
          1,
          2
        ],
        "jump": 5,
        "hit": 7,
        "heavy": 3,
        "cast": 4,
        "hurt": 8,
        "win": 9
      }
    },
    "etudiant": {
      "label": "Étudiant",
      "color": "#2fd16a",
      "fw": 127,
      "fh": 147,
      "n": 10,
      "footX": 71.5,
      "footY": 145,
      "height": 100,
      "roles": {
        "idle": 0,
        "walk": [
          1,
          2
        ],
        "jump": 5,
        "hit": 7,
        "heavy": 4,
        "cast": 3,
        "hurt": 8,
        "win": 9
      }
    },
    "baton": {
      "label": "Bagarreur",
      "color": "#ff9124",
      "fw": 165,
      "fh": 135,
      "n": 10,
      "footX": 49.0,
      "footY": 134,
      "height": 125,
      "roles": {
        "idle": 0,
        "walk": [
          1,
          2,
          3,
          4
        ],
        "jump": 5,
        "hit": 7,
        "heavy": 8,
        "cast": 9,
        "hurt": 5,
        "win": 5
      },
      "shot": [
        43,
        20
      ]
    },
    "squelette": {
      "label": "Guerrier crâne",
      "color": "#d8d8e8",
      "fw": 141,
      "fh": 133,
      "n": 10,
      "footX": 46.0,
      "footY": 133,
      "height": 118,
      "roles": {
        "idle": 0,
        "walk": [
          1,
          2,
          3,
          4
        ],
        "jump": 5,
        "hit": 7,
        "heavy": 8,
        "cast": 9,
        "hurt": 6,
        "win": 5
      },
      "shot": [
        32,
        20
      ]
    },
    "caverne": {
      "label": "Homme des cavernes",
      "color": "#c9a66b",
      "fw": 164,
      "fh": 136,
      "n": 10,
      "footX": 44.0,
      "footY": 136,
      "height": 122,
      "roles": {
        "idle": 0,
        "walk": [
          1,
          2,
          3,
          4
        ],
        "jump": 5,
        "hit": 7,
        "heavy": 8,
        "cast": 9,
        "hurt": 6,
        "win": 5
      },
      "shot": [
        57,
        57
      ]
    },
    "vagabond": {
      "label": "Vagabond",
      "color": "#4da3ff",
      "fw": 135,
      "fh": 124,
      "n": 10,
      "footX": 48.0,
      "footY": 124,
      "height": 109,
      "roles": {
        "idle": 0,
        "walk": [
          1,
          2,
          3,
          4
        ],
        "jump": 5,
        "hit": 7,
        "heavy": 8,
        "cast": 9,
        "hurt": 6,
        "win": 5
      },
      "shot": [
        62,
        22
      ]
    },
    "eclaireuse": {
      "label": "Éclaireuse",
      "color": "#ffd426",
      "fw": 123,
      "fh": 128,
      "n": 10,
      "footX": 52.0,
      "footY": 128,
      "height": 108,
      "roles": {
        "idle": 0,
        "walk": [
          1,
          2,
          3,
          4
        ],
        "jump": 5,
        "hit": 7,
        "heavy": 8,
        "cast": 9,
        "hurt": 6,
        "win": 5
      },
      "shot": [
        72,
        40
      ]
    },
    "gantelets": {
      "label": "Gantelets",
      "color": "#5fd47a",
      "fw": 149,
      "fh": 136,
      "n": 10,
      "footX": 52.0,
      "footY": 136,
      "height": 87,
      "roles": {
        "idle": 0,
        "walk": [
          1,
          2,
          3,
          4
        ],
        "jump": 5,
        "hit": 7,
        "heavy": 8,
        "cast": 9,
        "hurt": 6,
        "win": 5
      }
    },
    "catcheur": {
      "label": "Catcheur",
      "color": "#3d6bff",
      "fw": 128,
      "fh": 143,
      "n": 10,
      "footX": 52.5,
      "footY": 143,
      "height": 121,
      "roles": {
        "idle": 0,
        "walk": [
          1,
          2,
          3,
          4
        ],
        "jump": 5,
        "hit": 7,
        "heavy": 8,
        "cast": 9,
        "hurt": 6,
        "win": 5
      },
      "shot": [
        70,
        36
      ]
    },
    "canonnier": {
      "label": "Canonnier",
      "color": "#d23a2a",
      "fw": 189,
      "fh": 176,
      "n": 10,
      "footX": 52.0,
      "footY": 176,
      "height": 122,
      "roles": {
        "idle": 0,
        "walk": [
          1,
          2,
          3,
          4
        ],
        "jump": 5,
        "hit": 7,
        "heavy": 8,
        "cast": 9,
        "hurt": 6,
        "win": 5
      }
    },
    "artilleuse": {
      "label": "Artilleuse",
      "color": "#6fa8ff",
      "fw": 150,
      "fh": 148,
      "n": 10,
      "footX": 58.5,
      "footY": 148,
      "height": 148,
      "roles": {
        "idle": 0,
        "walk": [
          1,
          2,
          3,
          4
        ],
        "jump": 5,
        "hit": 7,
        "heavy": 8,
        "cast": 9,
        "hurt": 6,
        "win": 5
      }
    },
    "givre": {
      "label": "Mage de givre",
      "color": "#5fc8ff",
      "fw": 127,
      "fh": 161,
      "n": 10,
      "footX": 77.0,
      "footY": 161,
      "height": 120,
      "roles": {
        "idle": 0,
        "walk": [
          1,
          2
        ],
        "jump": 4,
        "hit": 3,
        "heavy": 7,
        "cast": 6,
        "hurt": 8,
        "win": 9
      }
    },
    "emeraude": {
      "label": "Chevalière d'émeraude",
      "color": "#2fd16a",
      "fw": 127,
      "fh": 167,
      "n": 10,
      "footX": 81.5,
      "footY": 167,
      "height": 127,
      "roles": {
        "idle": 0,
        "walk": [
          1,
          2
        ],
        "jump": 4,
        "hit": 3,
        "heavy": 6,
        "cast": 6,
        "hurt": 8,
        "win": 9,
        "block": 7
      }
    },
    "marais": {
      "label": "Sorcière des marais",
      "color": "#7ad94a",
      "fw": 127,
      "fh": 150,
      "n": 10,
      "footX": 79.0,
      "footY": 150,
      "height": 132,
      "roles": {
        "idle": 0,
        "walk": [
          1,
          2
        ],
        "jump": 4,
        "hit": 7,
        "heavy": 6,
        "cast": 3,
        "hurt": 8,
        "win": 9
      }
    },
    "jade": {
      "label": "Ninja de jade",
      "color": "#3ddc9a",
      "fw": 120,
      "fh": 144,
      "n": 10,
      "footX": 75.0,
      "footY": 144,
      "height": 126,
      "roles": {
        "idle": 0,
        "walk": [
          1,
          2
        ],
        "jump": 4,
        "hit": 3,
        "heavy": 7,
        "cast": 6,
        "hurt": 8,
        "win": 9
      }
    },
    "braise": {
      "label": "Épéiste de braise",
      "color": "#ff6a3a",
      "fw": 127,
      "fh": 143,
      "n": 10,
      "footX": 75.5,
      "footY": 143,
      "height": 124,
      "roles": {
        "idle": 0,
        "walk": [
          1,
          2
        ],
        "jump": 5,
        "hit": 7,
        "heavy": 6,
        "cast": 4,
        "hurt": 8,
        "win": 9
      }
    },
    "etoile": {
      "label": "Lapin étoilé",
      "color": "#ff5ad2",
      "fw": 127,
      "fh": 166,
      "n": 10,
      "footX": 78.5,
      "footY": 164,
      "height": 111,
      "roles": {
        "idle": 0,
        "walk": [
          1,
          2
        ],
        "jump": 5,
        "hit": 7,
        "heavy": 3,
        "cast": 4,
        "hurt": 8,
        "win": 9
      }
    },
    "rebelle": {
      "label": "Étudiant rebelle",
      "color": "#ff4fa0",
      "fw": 127,
      "fh": 147,
      "n": 10,
      "footX": 71.5,
      "footY": 145,
      "height": 100,
      "roles": {
        "idle": 0,
        "walk": [
          1,
          2
        ],
        "jump": 5,
        "hit": 7,
        "heavy": 4,
        "cast": 3,
        "hurt": 8,
        "win": 9
      }
    },
    "glace": {
      "label": "Crâne de glace",
      "color": "#7fd8ff",
      "fw": 141,
      "fh": 133,
      "n": 10,
      "footX": 46.0,
      "footY": 133,
      "height": 118,
      "roles": {
        "idle": 0,
        "walk": [
          1,
          2,
          3,
          4
        ],
        "jump": 5,
        "hit": 7,
        "heavy": 8,
        "cast": 9,
        "hurt": 6,
        "win": 5
      },
      "shot": [
        32,
        20
      ]
    },
    "ecarlate": {
      "label": "Vagabond écarlate",
      "color": "#ff4a6a",
      "fw": 135,
      "fh": 124,
      "n": 10,
      "footX": 48.0,
      "footY": 124,
      "height": 109,
      "roles": {
        "idle": 0,
        "walk": [
          1,
          2,
          3,
          4
        ],
        "jump": 5,
        "hit": 7,
        "heavy": 8,
        "cast": 9,
        "hurt": 6,
        "win": 5
      },
      "shot": [
        62,
        22
      ]
    },
    "mers": {
      "label": "Éclaireuse des mers",
      "color": "#3dbfff",
      "fw": 123,
      "fh": 128,
      "n": 10,
      "footX": 52.0,
      "footY": 128,
      "height": 108,
      "roles": {
        "idle": 0,
        "walk": [
          1,
          2,
          3,
          4
        ],
        "jump": 5,
        "hit": 7,
        "heavy": 8,
        "cast": 9,
        "hurt": 6,
        "win": 5
      },
      "shot": [
        72,
        40
      ]
    },
    "pourpre": {
      "label": "Gantelets pourpres",
      "color": "#c25cff",
      "fw": 149,
      "fh": 136,
      "n": 10,
      "footX": 52.0,
      "footY": 136,
      "height": 87,
      "roles": {
        "idle": 0,
        "walk": [
          1,
          2,
          3,
          4
        ],
        "jump": 5,
        "hit": 7,
        "heavy": 8,
        "cast": 9,
        "hurt": 6,
        "win": 5
      }
    },
    "volcan": {
      "label": "Catcheur volcan",
      "color": "#ff3d3d",
      "fw": 128,
      "fh": 143,
      "n": 10,
      "footX": 52.5,
      "footY": 143,
      "height": 121,
      "roles": {
        "idle": 0,
        "walk": [
          1,
          2,
          3,
          4
        ],
        "jump": 5,
        "hit": 7,
        "heavy": 8,
        "cast": 9,
        "hurt": 6,
        "win": 5
      },
      "shot": [
        70,
        36
      ]
    },
    "tempete": {
      "label": "Canonnier tempête",
      "color": "#4da3ff",
      "fw": 189,
      "fh": 176,
      "n": 10,
      "footX": 52.0,
      "footY": 176,
      "height": 122,
      "roles": {
        "idle": 0,
        "walk": [
          1,
          2,
          3,
          4
        ],
        "jump": 5,
        "hit": 7,
        "heavy": 8,
        "cast": 9,
        "hurt": 6,
        "win": 5
      }
    },
    "rose": {
      "label": "Artilleuse rose",
      "color": "#ff6fb0",
      "fw": 150,
      "fh": 148,
      "n": 10,
      "footX": 58.5,
      "footY": 148,
      "height": 148,
      "roles": {
        "idle": 0,
        "walk": [
          1,
          2,
          3,
          4
        ],
        "jump": 5,
        "hit": 7,
        "heavy": 8,
        "cast": 9,
        "hurt": 6,
        "win": 5
      }
    }
  };
  root.COMBAT_ORDER = ["chaperon", "givre", "chevaliere", "emeraude", "sorciere", "marais", "samourai", "jade", "epeiste", "braise", "lapin", "etoile", "etudiant", "rebelle", "baton", "squelette", "glace", "caverne", "vagabond", "ecarlate", "eclaireuse", "mers", "gantelets", "pourpre", "catcheur", "volcan", "canonnier", "tempete", "artilleuse", "rose"];
})(this);
