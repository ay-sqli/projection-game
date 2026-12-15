// Petit jeu « Pêche au mur » : le mur devient un aquarium, les meubles des rochers où les poissons
// se cachent. Chaque joueur vise, lance sa ligne avec Pêcher, attend qu'un poisson morde (un « ! »
// apparaît) et appuie vite sur Pêcher pour le ferrer. Trop tôt, le poisson s'enfuit. Les gros
// rapportent plus, le poisson doré beaucoup plus. Les méduses piquent la ligne. Remonter ramène la
// ligne. « Temps pour réagir » et l'aide d'un joueur laissent plus de temps pour ferrer. Écrit en ES5.
(function (root) {
  'use strict';

  var ARCADE = root.ARCADE;
  if (!ARCADE) return;
  var X = ARCADE.kit;
  var A = X.A;

  var KINDS = {
    petit: { pts: 1, size: 0.3, speed: 1.6, color: '#ff9124', weight: 6 },
    moyen: { pts: 3, size: 0.45, speed: 1.2, color: '#3d8bff', weight: 4 },
    gros: { pts: 6, size: 0.7, speed: 0.8, color: '#2fd16a', weight: 2 },
    dore: { pts: 15, size: 0.4, speed: 2.4, color: '#ffd426', weight: 0.5 },
    botte: { pts: 0, size: 0.4, speed: 0.3, color: '#7a5a3a', weight: 0.8 },
    meduse: { pts: -3, size: 0.45, speed: 0.5, color: '#ff8adf', weight: 1.2 }
  };
  var S = { fish: [], bubbles: [], lines: {}, spawnT: 0, catches: [] };
  // Avec l'aide (0, 1 ou 2), le temps pour ferrer est multiplié.
  var HELP_BITE = [1, 1.5, 2];

  function react(t) {
    return X.react ? X.react(t) : t;
  }
  function help(p) {
    return p && X.help ? Math.max(0, Math.min(2, X.help(p) || 0)) : 0;
  }
  function label(p) {
    return X.label ? X.label(p) : 'J' + p.n;
  }

  function surface() {
    return 1.5 * A.u;
  }

  function pick() {
    var total = 0;
    var k;
    for (k in KINDS) total += KINDS[k].weight;
    var r = Math.random() * total;
    for (k in KINDS) {
      r -= KINDS[k].weight;
      if (r <= 0) return k;
    }
    return 'petit';
  }

  function spawn() {
    var u = A.u;
    var kind = pick();
    var k = KINDS[kind];
    var left = Math.random() < 0.5;
    var y = surface() + 0.8 * u + Math.random() * (A.H - surface() - 1.4 * u);
    S.fish.push({
      kind: kind, x: left ? -u : A.W + u, y: y, y0: y, vx: (left ? 1 : -1) * k.speed * u * (0.8 + Math.random() * 0.4),
      ph: Math.random() * 6, size: k.size * u, flee: 0, shy: 0
    });
  }

  function lineOf(p) {
    var l = S.lines[p.src];
    if (!l) l = S.lines[p.src] = { state: 'idle', x: p.x, y: surface(), hx: p.x, hy: surface(), t: 0, fish: null };
    return l;
  }

  // La ligne remonte à vide ; le poisson qui mordait s'enfuit.
  function reset(l) {
    if (l.fish) {
      l.fish.flee = 1.5;
      l.fish.shy = 3;
      l.fish.caught = null;
    }
    l.fish = null;
    l.state = 'reel';
    l.t = 0;
  }

  function castLine(p, l) {
    var u = A.u;
    l.state = 'cast';
    l.t = 0;
    l.x = p.x;
    l.tx = p.x;
    l.ty = Math.max(surface() + 0.6 * u, p.y);
    l.hx = p.x;
    l.hy = surface();
    X.Sound.play('whoosh');
  }

  ARCADE.add('peche', {
    state: S, // pour les tests
    duration: 90,
    start: function () {
      S.fish = [];
      S.lines = {};
      S.catches = [];
      S.bubbles = [];
      for (var i = 0; i < 9; i++) {
        spawn();
        S.fish[i].x = Math.random() * A.W;
      }
      S.spawnT = 1;
    },
    join: function (A, p) {
      lineOf(p);
    },
    leave: function (A, p) {
      if (S.lines[p.src]) reset(S.lines[p.src]);
      delete S.lines[p.src];
    },
    press: function (A, p, bit) {
      var l = lineOf(p);
      if (bit === X.KEY.JUMP) {
        if (l.state === 'wait' || l.state === 'cast' || l.state === 'bite') {
          reset(l);
          X.Sound.play('reel');
        }
        return;
      }
      if (l.state === 'idle') {
        castLine(p, l);
      } else if (l.state === 'bite') {
        // Ferré !
        var f = l.fish;
        l.state = 'catch';
        l.t = 0;
        f.caught = p;
        X.Sound.play(f.kind === 'dore' ? 'oneup' : 'splash');
        X.Sound.play('reel');
      } else if (l.state === 'wait') {
        // Trop tôt : les poissons tout près prennent peur.
        X.Sound.play('bad');
        S.fish.forEach(function (f) {
          if (Math.abs(f.x - l.hx) < 2 * A.u && Math.abs(f.y - l.hy) < 2 * A.u) {
            f.flee = 1.2;
            f.shy = 2.5;
          }
        });
        reset(l);
      }
    },
    update: function (A, dt) {
      if (!dt) return;
      var u = A.u;
      var i;
      S.spawnT -= dt;
      if (S.spawnT <= 0) {
        S.spawnT = 1.2;
        if (S.fish.length < 10 + A.players.length * 2) spawn();
      }
      if (Math.random() < dt * 4) S.bubbles.push({ x: Math.random() * A.W, y: A.H, r: (0.05 + Math.random() * 0.1) * u });
      for (i = S.bubbles.length - 1; i >= 0; i--) {
        S.bubbles[i].y -= 1.2 * u * dt;
        S.bubbles[i].x += Math.sin(A.t * 3 + i) * 0.3 * u * dt;
        if (S.bubbles[i].y < surface()) S.bubbles.splice(i, 1);
      }
      // Les poissons nagent ; près d'un hameçon qui attend, ils s'approchent.
      for (i = S.fish.length - 1; i >= 0; i--) {
        var f = S.fish[i];
        f.shy = Math.max(0, f.shy - dt);
        if (f.caught) continue;
        f.ph += dt * 3;
        var sp = f.flee > 0 ? 3 : 1;
        f.flee = Math.max(0, f.flee - dt);
        var hooked = false;
        for (var src in S.lines) {
          var l = S.lines[src];
          if (l.fish === f) hooked = true;
        }
        if (!hooked) {
          var lure = null;
          if (!f.shy && f.kind !== 'botte') {
            for (src in S.lines) {
              var ln = S.lines[src];
              if (ln.state !== 'wait' || ln.fish) continue;
              var dx = ln.hx - f.x;
              var dy = ln.hy - f.y;
              if (dx * dx + dy * dy < 2.6 * u * 2.6 * u) lure = ln;
            }
          }
          if (lure) {
            var ang = Math.atan2(lure.hy - f.y, lure.hx - f.x);
            f.x += Math.cos(ang) * KINDS[f.kind].speed * 0.8 * u * dt;
            f.y += Math.sin(ang) * KINDS[f.kind].speed * 0.8 * u * dt;
            f.vx = Math.abs(f.vx) * (Math.cos(ang) >= 0 ? 1 : -1);
            if (Math.abs(lure.hx - f.x) < 0.25 * u && Math.abs(lure.hy - f.y) < 0.25 * u) {
              var owner = A.players.filter(function (p) { return S.lines[p.src] === lure; })[0];
              if (f.kind === 'meduse') {
                // Piqûre : la ligne casse.
                if (owner) {
                  owner.pts = Math.max(0, owner.pts - 3);
                  X.toast('Aïe ! Une méduse pique la ligne de ' + label(owner) + ' (−3)', '#ff8adf');
                }
                X.Sound.play('zap');
                X.sparks(f.x, f.y, '#ff8adf', 14);
                f.shy = 4;
                reset(lure);
              } else {
                // Ça mord ! De 0,2 à 0,4 s pour ferrer (le compte baisse deux fois plus vite, voir plus bas),
                // allongé par « Temps pour réagir » et par l'aide du joueur.
                lure.state = 'bite';
                lure.t = react(f.kind === 'dore' ? 0.45 : f.kind === 'gros' ? 0.8 : 0.65) * HELP_BITE[help(owner)];
                lure.fish = f;
                X.Sound.play('pop');
              }
            }
          } else {
            f.x += f.vx * sp * dt;
            f.y = f.y0 + Math.sin(f.ph * 0.7) * 0.3 * u;
            if (f.kind === 'meduse') f.y = f.y0 + Math.sin(f.ph * 0.5) * 0.8 * u;
          }
        }
        if (f.x < -2 * u || f.x > A.W + 2 * u) S.fish.splice(i, 1);
      }
      // Les lignes.
      A.players.forEach(function (p) {
        var l = lineOf(p);
        l.t += dt;
        if (l.state === 'idle') {
          l.hx = p.x;
          l.hy = surface();
        } else if (l.state === 'cast') {
          var k = Math.min(1, l.t / 0.45);
          l.hx = l.tx;
          l.hy = surface() + (l.ty - surface()) * k;
          if (k >= 1) {
            l.state = 'wait';
            X.Sound.play('splash');
          }
        } else if (l.state === 'wait') {
          // L'hameçon suit doucement le viseur : on peut traîner la ligne.
          l.hx += (p.x - l.hx) * Math.min(1, dt * 0.8);
          l.hy += (Math.max(surface() + 0.6 * u, p.y) - l.hy) * Math.min(1, dt * 0.8);
        } else if (l.state === 'bite') {
          l.t -= 2 * dt;
          if (l.fish) {
            l.fish.x = l.hx + Math.sin(A.t * 40) * 0.05 * u;
            l.fish.y = l.hy;
          }
          if (l.t <= 0) {
            // Trop tard : il a filé.
            X.Sound.play('whoosh');
            reset(l);
          }
        } else if (l.state === 'catch') {
          l.hy -= 4 * u * dt;
          var f2 = l.fish;
          f2.x = l.hx;
          f2.y = l.hy + f2.size * 0.5;
          if (l.hy <= surface()) {
            var pts = KINDS[f2.kind].pts;
            p.pts += pts;
            X.sparks(l.hx, surface(), f2.kind === 'dore' ? '#ffe066' : p.color, f2.kind === 'dore' ? 30 : 12);
            var names = { petit: 'un petit poisson', moyen: 'un beau poisson', gros: 'un GROS poisson', dore: 'le poisson doré !', botte: 'une vieille botte…' };
            X.toast(label(p) + ' pêche ' + names[f2.kind] + (pts ? ' +' + pts : ''), p.color);
            X.Sound.play(f2.kind === 'botte' ? 'bad' : f2.kind === 'dore' ? 'win' : 'coin');
            S.fish.splice(S.fish.indexOf(f2), 1);
            l.fish = null;
            l.state = 'idle';
          }
        } else if (l.state === 'reel') {
          l.hy -= 6 * u * dt;
          if (l.hy <= surface()) l.state = 'idle';
        }
      });
    },
    draw: function (c, A, u) {
      var top = surface();
      if (root.ART) {
        // Le ciel, la mer qui s'assombrit, les reflets du soleil qui dansent sur le fond.
        root.ART.backdrop(c, A, 'ocean', { top: top, key: Math.round(top) });
      } else {
        c.fillStyle = '#bfe8ff';
        c.fillRect(0, 0, A.W, top);
        var g = c.createLinearGradient(0, top, 0, A.H);
        g.addColorStop(0, '#1fa3d6');
        g.addColorStop(1, '#0a2c5a');
        c.fillStyle = g;
        c.fillRect(0, top, A.W, A.H - top);
      }
      // Rayons de lumière dans l'eau.
      c.save();
      for (var k = 0; k < 6; k++) {
        var x = ((k + 0.5) / 6) * A.W + Math.sin(A.t * 0.4 + k) * u;
        c.fillStyle = 'rgba(255,255,255,0.05)';
        c.beginPath();
        c.moveTo(x - 0.4 * u, top);
        c.lineTo(x + 0.4 * u, top);
        c.lineTo(x + 1.8 * u, A.H);
        c.lineTo(x - 0.6 * u, A.H);
        c.closePath();
        c.fill();
      }
      c.restore();
      for (k = 0; k < S.bubbles.length; k++) {
        var b = S.bubbles[k];
        c.strokeStyle = 'rgba(255,255,255,0.5)';
        c.lineWidth = 1;
        c.beginPath();
        c.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        c.stroke();
      }
      for (k = 0; k < S.fish.length; k++) drawFish(c, S.fish[k], u);
      // Les meubles : des rochers couverts de corail et d'algues, devant les poissons.
      X.drawShapes(c, {
        art: function (pc) { return pc.id === '__sol' ? 'sableFond' : 'corail'; }, keepLook: true,
        fill: function (pc) { return pc.id === '__sol' ? '#c9a66b' : '#5a4a6e'; },
        stroke: '#ff7aa8', width: 0.1 * u
      });
      // La surface, qui ondule.
      c.fillStyle = 'rgba(255,255,255,0.7)';
      c.beginPath();
      c.moveTo(0, top);
      for (x = 0; x <= A.W; x += 0.3 * u) c.lineTo(x, top + Math.sin(x / u * 1.4 + A.t * 2) * 0.05 * u);
      c.lineTo(A.W, top - 0.06 * u);
      c.lineTo(0, top - 0.06 * u);
      c.closePath();
      c.fill();
    },
    drawTop: function (c, A, u) {
      var top = surface();
      A.players.forEach(function (p) {
        var l = lineOf(p);
        // La barque, à la surface au-dessus de l'hameçon.
        var bx = l.state === 'idle' ? p.x : l.hx;
        var bob = root.ART ? Math.sin(A.t * 2 + p.n) * 0.03 * u : 0;
        c.save();
        c.translate(0, bob);
        c.strokeStyle = '#020203';
        c.lineWidth = 0.05 * u;
        c.beginPath();
        c.moveTo(bx - 0.6 * u, top - 0.3 * u);
        c.lineTo(bx + 0.6 * u, top - 0.3 * u);
        c.lineTo(bx + 0.4 * u, top);
        c.lineTo(bx - 0.4 * u, top);
        c.closePath();
        if (root.ART) {
          // Une barque en bois verni, avec un liseré à la couleur du joueur.
          var wood = root.ART.pattern(c, 'bois', 1.2 * u, A.dpr, false);
          c.fillStyle = wood || '#9a6a3a';
          c.fill();
          c.save();
          c.clip();
          c.fillStyle = p.color;
          c.fillRect(bx - 0.7 * u, top - 0.3 * u, 1.4 * u, 0.09 * u);
          c.strokeStyle = 'rgba(2,2,3,0.35)';
          c.lineWidth = Math.max(1, 0.025 * u);
          c.beginPath();
          c.moveTo(bx - 0.6 * u, top - 0.14 * u);
          c.lineTo(bx + 0.6 * u, top - 0.14 * u);
          c.stroke();
          c.fillStyle = 'rgba(0,0,0,0.25)';
          c.fillRect(bx - 0.7 * u, top - 0.08 * u, 1.4 * u, 0.1 * u);
          c.restore();
          c.strokeStyle = '#020203';
          c.lineWidth = 0.05 * u;
        } else {
          c.fillStyle = p.color;
          c.fill();
        }
        c.stroke();
        c.restore();
        X.text(c, label(p), bx, top - 0.55 * u, 0.26 * u, 'center', p.color);
        if (l.state !== 'idle') {
          c.strokeStyle = 'rgba(255,255,255,0.8)';
          c.lineWidth = Math.max(1, 0.025 * u);
          c.beginPath();
          c.moveTo(bx + 0.3 * u, top - 0.3 * u);
          c.lineTo(l.hx, l.hy);
          c.stroke();
          // Le flotteur et l'hameçon.
          c.fillStyle = '#ff4a4a';
          c.beginPath();
          c.arc(l.hx, l.hy - 0.15 * u, 0.08 * u, 0, Math.PI * 2);
          c.fill();
          c.strokeStyle = '#dddddd';
          c.beginPath();
          c.arc(l.hx, l.hy + 0.05 * u, 0.07 * u, 0, Math.PI);
          c.stroke();
        }
        if (l.state === 'bite') {
          var pulse = 1 + Math.sin(A.t * 30) * 0.15;
          X.text(c, '!', l.hx, l.hy - 0.7 * u, 0.8 * u * pulse, 'center', '#ffd426', true);
        }
        if (l.state === 'idle' || l.state === 'wait') X.crosshair(c, p, 0.3 * u);
      });
    },
    hudLine: function () {
      return '';
    },
    padMsg: function () {
      return 'Vise, Pêcher pour lancer. Quand « ! » apparaît, appuie vite sur Pêcher ! Remonter ramène la ligne.';
    }
  });

  function drawFish(c, f, u) {
    var k = KINDS[f.kind];
    var dir = f.vx >= 0 ? 1 : -1;
    var s = f.size;
    c.save();
    c.translate(f.x, f.y);
    if (f.kind === 'meduse') {
      c.fillStyle = 'rgba(255,138,223,0.75)';
      c.beginPath();
      c.arc(0, 0, s * 0.6, Math.PI, 0);
      c.closePath();
      c.fill();
      c.strokeStyle = 'rgba(255,138,223,0.7)';
      c.lineWidth = Math.max(1, 0.03 * u);
      for (var t = -2; t <= 2; t++) {
        c.beginPath();
        c.moveTo(t * s * 0.22, 0);
        c.quadraticCurveTo(t * s * 0.22 + Math.sin(f.ph + t) * s * 0.2, s * 0.5, t * s * 0.2, s * 1.1);
        c.stroke();
      }
      c.restore();
      return;
    }
    if (f.kind === 'botte') {
      c.rotate(Math.sin(f.ph) * 0.2);
      c.fillStyle = k.color;
      c.fillRect(-s * 0.25, -s * 0.6, s * 0.45, s * 0.9);
      c.fillRect(-s * 0.25, s * 0.1, s * 0.85, s * 0.35);
      c.restore();
      return;
    }
    c.scale(dir, 1);
    var wag = Math.sin(f.ph * 3) * 0.2;
    if (f.kind === 'dore') {
      c.shadowColor = '#ffe066';
      c.shadowBlur = 18;
    }
    if (root.ART) {
      drawFishArt(c, k, s, wag, f, u);
      c.restore();
      return;
    }
    c.fillStyle = k.color;
    c.beginPath();
    c.moveTo(-s * 0.55, 0);
    c.lineTo(-s * 1.0, -s * (0.35 + wag));
    c.lineTo(-s * 1.0, s * (0.35 - wag));
    c.closePath();
    c.fill();
    c.beginPath();
    c.ellipse(0, 0, s * 0.65, s * 0.38, 0, 0, Math.PI * 2);
    c.fill();
    c.shadowBlur = 0;
    c.strokeStyle = 'rgba(0,0,0,0.35)';
    c.lineWidth = Math.max(1, 0.03 * u);
    c.stroke();
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.arc(s * 0.35, -s * 0.08, s * 0.11, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#111';
    c.beginPath();
    c.arc(s * 0.38, -s * 0.08, s * 0.055, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }

  // Un poisson dessiné comme une vignette : contour d'encre, ventre clair, nageoires,
  // écailles, œil brillant. Le repère est déjà tourné dans le sens de la nage.
  function drawFishArt(c, k, s, wag, f, u) {
    var ink = '#020203';
    var lw = Math.max(1, 0.045 * u);
    var col = k.color;
    // Ombre portée douce sous le poisson.
    c.fillStyle = 'rgba(2,10,30,0.25)';
    c.beginPath();
    c.ellipse(s * 0.06, s * 0.12, s * 0.66, s * 0.36, 0, 0, Math.PI * 2);
    c.fill();
    c.lineJoin = 'round';
    c.strokeStyle = ink;
    c.lineWidth = lw;
    // La queue, qui bat.
    c.fillStyle = root.ART.shade(col, 0.78);
    c.beginPath();
    c.moveTo(-s * 0.5, 0);
    c.quadraticCurveTo(-s * 0.8, -s * 0.1, -s * 1.02, -s * (0.38 + wag));
    c.quadraticCurveTo(-s * 0.88, 0, -s * 1.02, s * (0.38 - wag));
    c.quadraticCurveTo(-s * 0.8, s * 0.1, -s * 0.5, 0);
    c.closePath();
    c.fill();
    c.stroke();
    // La nageoire du dos.
    c.beginPath();
    c.moveTo(-s * 0.3, -s * 0.3);
    c.quadraticCurveTo(-s * 0.05, -s * 0.62, s * 0.22, -s * 0.34);
    c.closePath();
    c.fill();
    c.stroke();
    // Le corps, avec un ventre plus clair.
    c.beginPath();
    c.ellipse(0, 0, s * 0.65, s * 0.38, 0, 0, Math.PI * 2);
    var g = c.createLinearGradient(0, -s * 0.38, 0, s * 0.38);
    g.addColorStop(0, root.ART.shade(col, 0.85));
    g.addColorStop(0.55, col);
    g.addColorStop(1, root.ART.shade(col, 1.35));
    c.fillStyle = g;
    c.fill();
    c.shadowBlur = 0;
    // Écailles : quelques arcs, dans le corps seulement.
    c.save();
    c.clip();
    c.strokeStyle = 'rgba(2,2,3,0.18)';
    c.lineWidth = Math.max(1, 0.025 * u);
    for (var i = 0; i < 3; i++) {
      for (var j = -1; j <= 1; j++) {
        c.beginPath();
        c.arc(-s * 0.3 + i * s * 0.2, j * s * 0.2 + (i % 2) * s * 0.1, s * 0.12, -Math.PI * 0.5, Math.PI * 0.5);
        c.stroke();
      }
    }
    // Reflet en haut du dos.
    c.fillStyle = 'rgba(255,255,255,0.35)';
    c.beginPath();
    c.ellipse(s * 0.05, -s * 0.2, s * 0.35, s * 0.07, -0.08, 0, Math.PI * 2);
    c.fill();
    c.restore();
    c.strokeStyle = ink;
    c.lineWidth = lw;
    c.beginPath();
    c.ellipse(0, 0, s * 0.65, s * 0.38, 0, 0, Math.PI * 2);
    c.stroke();
    // L'ouïe et la petite nageoire de côté.
    c.beginPath();
    c.arc(s * 0.12, 0, s * 0.22, -0.9, 0.9);
    c.stroke();
    c.fillStyle = root.ART.shade(col, 0.78);
    c.beginPath();
    c.moveTo(s * 0.02, s * 0.06);
    c.quadraticCurveTo(-s * 0.18, s * 0.2 + Math.sin(f.ph * 4) * s * 0.05, -s * 0.06, s * 0.26);
    c.closePath();
    c.fill();
    c.stroke();
    // L'œil.
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.arc(s * 0.38, -s * 0.08, s * 0.12, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.fillStyle = ink;
    c.beginPath();
    c.arc(s * 0.41, -s * 0.08, s * 0.06, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.arc(s * 0.43, -s * 0.11, s * 0.022, 0, Math.PI * 2);
    c.fill();
    if (f.kind === 'dore') root.ART.sparkle(c, s * 0.1, -s * 0.5, s * (0.18 + 0.08 * Math.sin(f.ph * 5)), '#fff4c2');
  }
})(this);
