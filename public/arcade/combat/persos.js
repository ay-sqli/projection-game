// Fichier écrit par scripts/decoupe-combattants.py : les personnages du petit jeu « Combat ».
// Chaque image est une bande de poses (fw × fh) ; roles dit quelle pose sert à quoi.
(function (root) {
  root.COMBAT_PERSOS = {
    "mage": {
      "label": "Mage rouge",
      "color": "#ff4a4a",
      "fw": 158,
      "fh": 141,
      "n": 10,
      "footX": 51.5,
      "footY": 139,
      "height": 110,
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
        56,
        40
      ]
    },
    "chevaliere": {
      "label": "Chevalière",
      "color": "#c77dff",
      "fw": 146,
      "fh": 157,
      "n": 10,
      "footX": 49.5,
      "footY": 155,
      "height": 142,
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
        84,
        39
      ]
    },
    "sorciere": {
      "label": "Sorcière",
      "color": "#9b5cff",
      "fw": 145,
      "fh": 148,
      "n": 10,
      "footX": 57.0,
      "footY": 145,
      "height": 126,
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
        21
      ]
    },
    "samourai": {
      "label": "Samouraï",
      "color": "#ff7ad9",
      "fw": 131,
      "fh": 137,
      "n": 10,
      "footX": 64.5,
      "footY": 134,
      "height": 106,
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
        92,
        36
      ]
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
      "fw": 168,
      "fh": 138,
      "n": 10,
      "footX": 49.5,
      "footY": 135,
      "height": 124,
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
        42,
        18
      ]
    },
    "squelette": {
      "label": "Guerrier crâne",
      "color": "#d8d8e8",
      "fw": 145,
      "fh": 138,
      "n": 10,
      "footX": 47.5,
      "footY": 136,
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
        49,
        21
      ]
    },
    "caverne": {
      "label": "Homme des cavernes",
      "color": "#c9a66b",
      "fw": 155,
      "fh": 140,
      "n": 10,
      "footX": 46.0,
      "footY": 138,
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
        61,
        58
      ]
    },
    "vagabond": {
      "label": "Vagabond",
      "color": "#4da3ff",
      "fw": 138,
      "fh": 131,
      "n": 10,
      "footX": 63.0,
      "footY": 129,
      "height": 112,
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
        81,
        43
      ]
    },
    "eclaireuse": {
      "label": "Éclaireuse",
      "color": "#ffd426",
      "fw": 138,
      "fh": 133,
      "n": 10,
      "footX": 61.0,
      "footY": 130,
      "height": 106,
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
        74,
        43
      ]
    },
    "gantelets": {
      "label": "Gantelets",
      "color": "#5fd47a",
      "fw": 136,
      "fh": 141,
      "n": 10,
      "footX": 60.0,
      "footY": 138,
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
      },
      "shot": [
        31,
        40
      ]
    },
    "catcheur": {
      "label": "Catcheur",
      "color": "#3d6bff",
      "fw": 131,
      "fh": 147,
      "n": 10,
      "footX": 54.0,
      "footY": 145,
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
        69,
        36
      ]
    },
    "canonnier": {
      "label": "Canonnier",
      "color": "#d23a2a",
      "fw": 223,
      "fh": 182,
      "n": 10,
      "footX": 69.5,
      "footY": 180,
      "height": 124,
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
      "fw": 149,
      "fh": 152,
      "n": 10,
      "footX": 60.0,
      "footY": 150,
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
    "cyborg": {
      "label": "Cyborg",
      "color": "#9d8cff",
      "fw": 133,
      "fh": 147,
      "n": 10,
      "footX": 47.0,
      "footY": 145,
      "height": 105,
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
        84,
        39
      ]
    },
    "kungfu": {
      "label": "Kung-fu",
      "color": "#3ddc5a",
      "fw": 165,
      "fh": 139,
      "n": 10,
      "footX": 53.0,
      "footY": 136,
      "height": 106,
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
        58,
        49
      ]
    },
    "emeraude": {
      "label": "Chevalière d'émeraude",
      "color": "#2fd16a",
      "fw": 146,
      "fh": 157,
      "n": 10,
      "footX": 49.5,
      "footY": 155,
      "height": 142,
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
        84,
        39
      ]
    },
    "marais": {
      "label": "Sorcière des marais",
      "color": "#7ad94a",
      "fw": 145,
      "fh": 148,
      "n": 10,
      "footX": 57.0,
      "footY": 145,
      "height": 126,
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
        21
      ]
    },
    "jade": {
      "label": "Ninja de jade",
      "color": "#3ddc9a",
      "fw": 131,
      "fh": 137,
      "n": 10,
      "footX": 64.5,
      "footY": 134,
      "height": 106,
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
        92,
        36
      ]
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
      "fw": 145,
      "fh": 138,
      "n": 10,
      "footX": 47.5,
      "footY": 136,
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
        49,
        21
      ]
    },
    "ecarlate": {
      "label": "Vagabond écarlate",
      "color": "#ff4a6a",
      "fw": 138,
      "fh": 131,
      "n": 10,
      "footX": 63.0,
      "footY": 129,
      "height": 112,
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
        81,
        43
      ]
    },
    "mers": {
      "label": "Éclaireuse des mers",
      "color": "#3dbfff",
      "fw": 138,
      "fh": 133,
      "n": 10,
      "footX": 61.0,
      "footY": 130,
      "height": 106,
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
        74,
        43
      ]
    },
    "pourpre": {
      "label": "Gantelets pourpres",
      "color": "#c25cff",
      "fw": 136,
      "fh": 141,
      "n": 10,
      "footX": 60.0,
      "footY": 138,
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
      },
      "shot": [
        31,
        40
      ]
    },
    "volcan": {
      "label": "Catcheur volcan",
      "color": "#ff3d3d",
      "fw": 131,
      "fh": 147,
      "n": 10,
      "footX": 54.0,
      "footY": 145,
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
        69,
        36
      ]
    },
    "tempete": {
      "label": "Canonnier tempête",
      "color": "#4da3ff",
      "fw": 223,
      "fh": 182,
      "n": 10,
      "footX": 69.5,
      "footY": 180,
      "height": 124,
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
      "fw": 149,
      "fh": 152,
      "n": 10,
      "footX": 60.0,
      "footY": 150,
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
  root.COMBAT_ORDER = ["mage", "chevaliere", "emeraude", "sorciere", "marais", "samourai", "jade", "epeiste", "braise", "lapin", "etoile", "etudiant", "rebelle", "baton", "squelette", "glace", "caverne", "vagabond", "ecarlate", "eclaireuse", "mers", "gantelets", "pourpre", "catcheur", "volcan", "canonnier", "tempete", "artilleuse", "rose", "cyborg", "kungfu"];
})(this);
