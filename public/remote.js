// Télécommande du téléphone. Sur l'accueil, on choisit le jeu ou la vue 3D immersive.
// En calage, on choisit une forme, puis on déplace ses points au doigt sur la mini-vue ou au pixel
// près avec les flèches, en regardant le mur. En mode jeu, on choisit la matière et le décor de chaque
// forme. En vue 3D, on choisit la scène et on règle la place de son œil sur un plan vu de dessus.
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const pad = $('pad');
  const pctx = pad.getContext('2d');
  // Mêmes couleurs que sur le mur (projector.js) : vert acide = en cours, rose = validée, lavande = au repos.
  const COLORS = { selected: '#d8ef00', locked: '#fb73ff', idle: '#8f95c9', frame: '#5ff2ff', ink: '#020203', cream: '#f2eede', dim: '#b4bcf0' };
  const FONT = '"Space Grotesk", system-ui, sans-serif';
  const HIT_RADIUS = 30; // en pixels de la mini-vue : assez large pour un doigt
  const FINE_GAIN = 0.2;

  let ws = null;
  let state = null;
  let codeVersion = null; // version du code à l'ouverture de la page
  let connected = false;
  let fine = false; // mode précis : le point bouge 5 fois moins que le doigt
  let whole = false; // déplacer toute la forme plutôt qu'un seul point
  let padW = 0;
  let padH = 0;
  let chipsKey = '';
  let drag = null;
  const pending = { dx: 0, dy: 0 };
  const pendingEye = { side: 0, dist: 0 };
  let mapBox = null; // échelle du plan vu de dessus, figée pendant un glissé
  let lastBox = null; // échelle du dernier plan dessiné
  const VIEW_MODES = ['view', 'demo', '3d'];
  const isViewing = () => !!state && state.app === 'view' && VIEW_MODES.includes(state.mode);
  const isEyeMap = () => !!state && state.app === 'view' && state.mode === 'view';

  const send = (m) => {
    if (ws && ws.readyState === 1) ws.send(JSON.stringify(m));
  };
  const selShape = () => (state && state.shapes.find((s) => s.id === state.sel.shape)) || null;
  // Nombres à la française : virgule décimale, une décimale au plus par défaut.
  const fmt = (v, digits) => {
    const k = Math.pow(10, digits === undefined ? 1 : digits);
    return String(Math.round(v * k) / k).replace('.', ',');
  };
  const buzz = () => {
    try {
      if (navigator.vibrate) navigator.vibrate(8);
    } catch (e) { /* pas de vibreur : sans importance */ }
  };

  // ---------- connexion ----------

  function connect() {
    // Avec le PC : WebSocket vers son serveur. Sans PC : WebRTC vers la page du projecteur (net.js).
    ws = NET.socket('remote');
    ws.onopen = () => {
      connected = true;
      send({ t: 'hello', role: 'remote' });
      render();
    };
    ws.onmessage = (e) => {
      let m;
      try {
        m = JSON.parse(e.data);
      } catch (err) {
        return;
      }
      if (m.t === 'state') {
        // Le code des pages a changé sur le PC : on recharge pour avoir la nouvelle version.
        if (!codeVersion) codeVersion = m.state.version;
        else if (m.state.version && m.state.version !== codeVersion) {
          location.reload();
          return;
        }
        state = m.state;
        render();
      }
    };
    ws.onclose = () => {
      connected = false;
      render();
      setTimeout(connect, 1000);
    };
  }

  // ---------- affichage ----------

  function render() {
    $('conn').classList.toggle('on', connected);
    $('conn').setAttribute('aria-label', connected ? 'Connecté' : 'Déconnecté');
    $('connText').textContent = connected ? 'En ligne' : 'Hors ligne';
    if (!state) {
      $('hint').textContent = NET.problem('remote') || 'Connexion au projecteur…';
      return;
    }
    renderWarn();
    $('profileName').textContent = state.profile;
    renderSettings();
    // Accueil : seulement les deux choix.
    const app = state.app || 'home';
    document.body.classList.toggle('atHome', app === 'home');
    $('home').hidden = app !== 'home';
    if (app === 'home') return;

    const s = selShape();
    const editing = state.mode === 'edit';
    const playing = state.mode === 'game';
    const viewing = isViewing();
    const canMove = editing && !!s && !s.locked;
    const arcading = state.mode === 'arcade';
    const ambient = state.mode === 'ambiance';
    document.body.classList.toggle('viewing', viewing);
    document.body.classList.toggle('arcading', arcading);
    // Mode jeu : deux onglets, le terrain (forme par forme, sur la mini-vue) et la partie (règles, météo…).
    document.body.classList.toggle('party', playing && worldTab === 'party');
    $('worldTabs').hidden = !playing;
    $('controls').hidden = !editing;
    $('world').hidden = !playing;
    $('viewPanel').hidden = !viewing;
    $('arcadePanel').hidden = !arcading;
    $('ambiancePanel').hidden = !ambient;
    $('modeMain').textContent = APP_LABEL[app] || 'Jeu';
    $('modeMain').classList.toggle('on', playing || viewing || arcading || ambient);
    if (playing) renderWorld(s);
    if (viewing) renderView();
    if (arcading) renderArcade();
    if (ambient) renderAmbiance(s);
    if (!ambient && micOn) stopMic();

    $('modeEdit').classList.toggle('on', editing);
    renderChips();

    $('ptLabel').textContent = s ? 'Point ' + (state.sel.point + 1) + ' sur ' + s.points.length : 'Aucune forme';
    $('prev').disabled = $('next').disabled = !(editing && s);
    document.querySelectorAll('#controls .dpad button').forEach((b) => {
      b.disabled = !canMove;
    });
    $('lock').disabled = !(editing && s);
    $('lock').textContent = s && s.locked ? 'Modifier' : 'Valider';
    $('lock').classList.toggle('primary', !(s && s.locked));
    $('rename').disabled = $('del').disabled = !s;
    const tplSel = s && TEMPLATES[s.type];
    const flexible = !!tplSel && !!tplSel.maxPoints;
    $('ptEditRow').hidden = !(flexible && editing);
    if (flexible) {
      $('addPt').disabled = s.locked || s.points.length >= tplSel.maxPoints;
      $('delPt').disabled = s.locked || s.points.length <= tplSel.minPoints;
    }
    const measurable = !!s && !!DIM_FIELDS[s.type];
    $('dimsRow').hidden = !(measurable && editing);
    if (measurable) $('dims').textContent = dimsLabel(s);
    setToggle('fine', fine);
    setToggle('whole', whole);
    setToggle('grid', state.grid);

    $('hint').textContent = hintText(s, editing);
    layoutPad();
    drawPad();
  }

  function setToggle(id, on) {
    setToggleEl($(id), on);
  }

  function setToggleEl(el, on) {
    el.classList.toggle('on', on);
    el.setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  // Mesures que l'on peut entrer pour chaque type de forme, en centimètres.
  const DIM_FIELDS = {
    boite: [['l', 'Arête L', '80'], ['h', 'Arête H', '25'], ['p', 'Arête P', '30']],
    surface: [['l', 'Largeur L', '90'], ['h', 'Hauteur H', '60']],
    face: [['l', 'Largeur L', '150'], ['h', 'Hauteur H', '100']],
    coin: [['d', 'Distance', '250']]
  };

  function dimsLabel(s) {
    const d = s.dims;
    if (s.type === 'boite') {
      return d ? 'Dimensions : ' + fmt(d.l) + ' × ' + fmt(d.h) + ' × ' + fmt(d.p) + ' cm' : 'Entrer les dimensions (pour la 3D)';
    }
    if (s.type === 'surface') {
      return d ? 'Taille : ' + fmt(d.l) + ' × ' + fmt(d.h) + ' cm' : 'Entrer la taille (pour une 3D plus précise)';
    }
    if (s.type === 'face') {
      return d ? 'Taille : ' + fmt(d.l) + ' × ' + fmt(d.h) + ' cm' : 'Entrer la taille (facultatif, proportions exactes)';
    }
    return d ? 'Distance au projecteur : ' + fmt(d.d) + ' cm' : 'Distance au projecteur (facultative)';
  }

  // Où poser chaque point du gabarit Coin.
  const COIN_POINTS = [
    'le sommet, où les trois arêtes se rejoignent.',
    'n\'importe où sur l\'arête verticale.',
    'sur une arête du sol (ou du plafond).',
    'sur l\'autre arête du sol (ou du plafond).'
  ];

  function poseOf(s) {
    const c = state.calib;
    return (c && c.ok && c.poses && c.poses[s.id]) || null;
  }

  // ---------- mode jeu : matière, décor, réglages ----------

  // La musique et les sons se règlent maintenant piste par piste dans les réglages (⚙).
  const GAME_TOGGLES = [['floor', 'Sol en bas'], ['birds', 'Oiseaux'], ['travel', 'Passage 3D']];
  const APP_LABEL = { game: 'Jeu', view: 'Vue 3D', arcade: 'Petits jeux', ambiance: 'Ambiance' };
  const MODE_HINTS = {
    aventure: 'Aventure : on joue ensemble jusqu\'au drapeau. Tous les 4 niveaux, un boss garde le coin.',
    course: 'Course : le premier au drapeau gagne la manche.',
    loup: 'Loup : le loup touche un autre joueur pour lui passer le rôle. À la fin du temps, le loup a perdu.',
    lave: 'Le sol est de la lave : les meubles rougissent puis brûlent. Le dernier debout gagne.',
    roi: 'Roi de l\'étagère : reste seul sur la forme couronnée pour marquer. 20 secondes pour gagner.'
  };
  let worldBuilt = false;
  let worldTab = 'shape';

  document.querySelectorAll('#worldTabs button').forEach((b) => {
    b.onclick = () => {
      worldTab = b.dataset.tab;
      buzz();
      render();
      window.scrollTo(0, 0);
    };
  });

  function buildWorldPanel() {
    if (worldBuilt) return;
    worldBuilt = true;
    for (const mat of WORLD.MATERIALS) {
      const b = document.createElement('button');
      b.dataset.mat = mat;
      const sw = document.createElement('span');
      sw.className = 'swatch';
      sw.style.background = WORLD.MATERIAL_COLORS[mat];
      b.appendChild(sw);
      b.appendChild(document.createTextNode(WORLD.MATERIAL_LABELS[mat]));
      b.onclick = () => {
        const s = selShape();
        if (s) send({ t: 'world', shape: s.id, mat: mat });
        buzz();
      };
      $('mats').appendChild(b);
    }
    for (const deco of WORLD.DECOS) {
      const b = document.createElement('button');
      b.dataset.deco = deco;
      b.className = 'toggle';
      b.textContent = WORLD.DECO_LABELS[deco];
      b.onclick = () => {
        const s = selShape();
        if (!s) return;
        const g = WORLD.cleanShapeGame(s.type, s.game);
        send({ t: 'world', shape: s.id, deco: { [deco]: !g.deco[deco] } });
        buzz();
      };
      $('decos').appendChild(b);
    }
    for (const [key, label] of GAME_TOGGLES) {
      const b = document.createElement('button');
      b.dataset.key = key;
      b.className = 'toggle';
      b.textContent = label;
      b.onclick = () => {
        if (state) send({ t: 'gameSet', [key]: !WORLD.cleanSettings(state.game)[key] });
      };
      $('gameToggles').appendChild(b);
    }
    document.querySelectorAll('#sizeSeg button').forEach((b) => {
      b.onclick = () => send({ t: 'gameSet', size: b.dataset.size });
    });
    document.querySelectorAll('#timeSeg button').forEach((b) => {
      b.onclick = () => send({ t: 'gameSet', time: b.dataset.time });
    });
    for (const mode of WORLD.GAME_MODES) {
      const b = document.createElement('button');
      b.dataset.mode = mode;
      b.textContent = WORLD.GAME_MODE_LABELS[mode];
      b.onclick = () => {
        send({ t: 'gameSet', mode: mode });
        buzz();
      };
      $('gameModeSeg').appendChild(b);
    }
    for (const w of WORLD.WEATHERS) {
      const b = document.createElement('button');
      b.dataset.weather = w;
      b.textContent = WORLD.WEATHER_LABELS[w];
      b.onclick = () => {
        send({ t: 'gameSet', weather: w });
        buzz();
      };
      $('weatherSeg').appendChild(b);
    }
    $('linkBtn').onclick = openLinkSheet;
    // Règles de la partie : difficulté, vies au départ, fin après N niveaux, boss, visée automatique…
    for (const ch of WORLD.PLAY_CHOICES || []) {
      $('playChoices').appendChild(choiceRow(ch, 'play', (v) => {
        send({ t: 'gameSet', [ch.k]: v });
        buzz();
      }));
    }
  }

  // Passage : un téléporteur entre la forme choisie et une autre forme du terrain.
  function openLinkSheet() {
    const s = selShape();
    if (!s || s.type === 'face') return;
    const g = WORLD.cleanShapeGame(s.type, s.game);
    const others = state.shapes.filter((x) => x.id !== s.id && x.type !== 'face');
    const items = others.map((x) => ({
      label: x.name,
      hint: x.game && WORLD.MATERIAL_LABELS[WORLD.cleanShapeGame(x.type, x.game).mat],
      current: g.link === x.id,
      action: () => {
        send({ t: 'world', shape: s.id, link: x.id });
        buzz();
      }
    }));
    items.push({
      label: 'Aucun passage',
      current: !g.link,
      action: () => {
        send({ t: 'world', shape: s.id, link: '' });
        buzz();
      }
    });
    openSheet('Passage depuis « ' + s.name + ' » vers…', items);
  }

  function renderWorld(s) {
    buildWorldPanel();
    const g = s ? WORLD.cleanShapeGame(s.type, s.game) : null;
    $('worldShape').textContent = s ? '« ' + s.name + ' »' : 'aucune forme';
    // Le décor pousse sur le dessus des formes pleines : pas sur l'eau, un nuage ou une forme ignorée.
    const isFace = !!s && s.type === 'face';
    const decorable = !!g && !isFace && WORLD.SOLID[g.mat];
    document.querySelectorAll('#mats button').forEach((b) => {
      b.classList.toggle('on', !!g && !isFace && g.mat === b.dataset.mat);
      b.disabled = !s || isFace;
    });
    document.querySelectorAll('#decos button').forEach((b) => {
      setToggleEl(b, decorable && !!g.deco[b.dataset.deco]);
      b.disabled = !decorable;
    });
    const settings = WORLD.cleanSettings(state.game);
    document.querySelectorAll('#gameToggles button').forEach((b) => setToggleEl(b, !!settings[b.dataset.key]));
    document.querySelectorAll('#worldTabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === worldTab));
    document.querySelectorAll('#world .pane').forEach((p) => {
      p.hidden = p.dataset.pane !== worldTab;
    });
    document.querySelectorAll('#sizeSeg button').forEach((b) => b.classList.toggle('on', settings.size === b.dataset.size));
    document.querySelectorAll('#timeSeg button').forEach((b) => b.classList.toggle('on', settings.time === b.dataset.time));
    document.querySelectorAll('#gameModeSeg button').forEach((b) => b.classList.toggle('on', settings.mode === b.dataset.mode));
    document.querySelectorAll('#weatherSeg button').forEach((b) => b.classList.toggle('on', settings.weather === b.dataset.weather));
    $('gameModeHint').textContent = MODE_HINTS[settings.mode] || '';
    paintChoices($('playChoices'), 'play', WORLD.PLAY_CHOICES || [], settings);
    const target = g && g.link ? state.shapes.find((x) => x.id === g.link) : null;
    $('linkBtn').disabled = !s || isFace || state.shapes.filter((x) => x.type !== 'face').length < 2;
    $('linkBtn').textContent = target ? 'Passage vers « ' + target.name + ' »' : 'Passage vers…';
    $('linkHint').textContent = target
      ? 'Une porte magique relie les deux formes : le héros y entre d\'un côté et ressort de l\'autre.'
      : 'Relie cette forme à une autre par une porte magique (par exemple deux meubles éloignés).';
  }

  // ---------- petits jeux ----------

  let arcadeBuilt = false;

  function cardButton(icon, label, hint) {
    const b = document.createElement('button');
    const ico = document.createElement('span');
    ico.className = 'ico';
    ico.textContent = icon;
    const text = document.createElement('span');
    const strong = document.createElement('strong');
    strong.textContent = label;
    const small = document.createElement('small');
    small.textContent = hint;
    text.appendChild(strong);
    text.appendChild(small);
    b.appendChild(ico);
    b.appendChild(text);
    return b;
  }

  let sorting = false; // « Trier les jeux » : étoiles (favoris) et 🙈 (masquer) à côté de chaque jeu
  let showHidden = false;

  function buildArcadePanel() {
    if (arcadeBuilt) return;
    arcadeBuilt = true;
    for (const id of MODES.ARCADE_ORDER) {
      const info = MODES.ARCADE[id];
      const row = document.createElement('div');
      row.className = 'gameRow';
      row.dataset.game = id;
      const b = cardButton(info.icon, info.label, info.sub || (info.pad === 'aim' ? 'On vise avec le téléphone' : 'On roule avec ◀ ▶'));
      b.dataset.game = id;
      const rec = document.createElement('span');
      rec.className = 'rec';
      b.querySelector('small').after(rec);
      b.onclick = () => {
        send({ t: 'arcadeSet', game: id });
        buzz();
      };
      const fav = document.createElement('button');
      fav.className = 'mini';
      fav.dataset.fav = id;
      fav.onclick = () => {
        send({ t: 'settingsSet', fav: id });
        buzz();
      };
      const hide = document.createElement('button');
      hide.className = 'mini';
      hide.dataset.hide = id;
      hide.onclick = () => {
        send({ t: 'settingsSet', hide: id });
        buzz();
      };
      row.append(b, fav, hide);
      $('arcadeGames').appendChild(row);
    }
    $('rulesBtn').onclick = () => openPanel('rules');
    $('whoBtn').onclick = () => openPanel('who');
    $('partyBtn').onclick = () => openPanel('party');
    $('sortBtn').onclick = () => {
      sorting = !sorting;
      buzz();
      render();
    };
    $('showHidden').onclick = () => {
      showHidden = !showHidden;
      buzz();
      render();
    };
    $('arcadeRestart').onclick = () => {
      send({ t: 'gameCmd', cmd: 'restart' });
      buzz();
    };
    $('arcadePause').onclick = () => {
      send({ t: 'gameCmd', cmd: 'pause' });
      buzz();
    };
  }

  // Le record d'un petit jeu, en une ligne : « 🏅 42 par Léa · 7 parties ».
  function recordText(r) {
    if (!r || !r.plays) return '';
    const plays = r.plays + (r.plays > 1 ? ' parties' : ' partie');
    return r.best > 0 ? '🏅 Record : ' + r.best + (r.by ? ' par ' + r.by : '') + ' · ' + plays : plays;
  }

  function renderArcade() {
    buildArcadePanel();
    const a = MODES.cleanArcade(state.arcade);
    const set = REGLAGES.clean(state.settings);
    // Les favoris d'abord, puis les autres dans l'ordre habituel ; les jeux masqués à la fin (cachés).
    const order = MODES.ARCADE_ORDER.slice().sort((x, y) => {
      const fx = set.fav.includes(x) ? 0 : 1;
      const fy = set.fav.includes(y) ? 0 : 1;
      const hx = set.hidden.includes(x) ? 1 : 0;
      const hy = set.hidden.includes(y) ? 1 : 0;
      return hx - hy || fx - fy || MODES.ARCADE_ORDER.indexOf(x) - MODES.ARCADE_ORDER.indexOf(y);
    });
    const box = $('arcadeGames');
    for (const id of order) {
      const row = box.querySelector('.gameRow[data-game="' + id + '"]');
      box.appendChild(row);
      const hidden = set.hidden.includes(id);
      row.hidden = hidden && !sorting && !showHidden && id !== a.game;
      const fav = row.querySelector('[data-fav]');
      fav.hidden = !sorting;
      fav.textContent = set.fav.includes(id) ? '★' : '☆';
      fav.setAttribute('aria-label', (set.fav.includes(id) ? 'Retirer des favoris : ' : 'Mettre en favori : ') + MODES.ARCADE[id].label);
      const hide = row.querySelector('[data-hide]');
      hide.hidden = !sorting;
      hide.textContent = hidden ? '🙈' : '👁';
      hide.setAttribute('aria-label', (hidden ? 'Afficher : ' : 'Masquer : ') + MODES.ARCADE[id].label);
      row.querySelector('.rec').textContent = (set.fav.includes(id) ? '★ Favori  ' : '') + recordText(set.records[id]);
    }
    setToggleEl($('sortBtn'), sorting);
    $('arcadeLabel').textContent = sorting ? 'Touche ☆ pour un favori, 👁 pour masquer un jeu' : 'Petit jeu';
    $('showHidden').hidden = sorting || !set.hidden.length;
    setToggleEl($('showHidden'), showHidden);
    $('showHidden').textContent = (showHidden ? 'Cacher' : 'Afficher') + ' les jeux masqués (' + set.hidden.length + ')';
    $('rulesBtn').disabled = !(MODES.RULES[a.game] || []).length;
    const P = state.party;
    $('partyLine').hidden = !P;
    if (P) {
      $('partyLine').textContent = P.done ? '🎉 Soirée finie : ' + (P.totals[0] ? P.totals[0].name + ' gagne avec ' + P.totals[0].pts + ' points' : '')
        : '🎉 Soirée : jeu ' + (P.i + 1) + ' sur ' + P.list.length + ' (' + MODES.ARCADE[P.list[P.i]].label + ')';
    }
    document.querySelectorAll('#arcadeGames .gameRow > button:first-child').forEach((b) => b.classList.toggle('on', b.dataset.game === a.game));
    const info = MODES.ARCADE[a.game];
    const terrain = state.shapes.some((x) => x.type !== 'face');
    $('arcadeHint').textContent = (terrain ? '' : 'Pose d\'abord des formes en Calage : les petits jeux se jouent sur elles. ') +
      MODES.hintFor(a.game, (state.settings && state.settings.rules || {})[a.game]) + ' Chaque joueur ouvre la manette sur son téléphone (le QR code est sur le mur).';
  }

  // ---------- ambiances ----------

  let ambianceBuilt = false;
  let micOn = false;
  let micBeatAt = 0;

  function buildAmbiancePanel() {
    if (ambianceBuilt) return;
    ambianceBuilt = true;
    for (const id of MODES.AMBIANCE_ORDER) {
      const info = MODES.AMBIANCE[id];
      const b = cardButton(info.icon, info.label, info.hint);
      b.dataset.effect = id;
      b.onclick = () => {
        send({ t: 'ambianceSet', effect: id });
        buzz();
      };
      $('ambianceEffects').appendChild(b);
    }
    for (const id of MODES.PALETTE_ORDER) {
      const b = document.createElement('button');
      b.dataset.palette = id;
      b.textContent = MODES.PALETTES[id];
      b.onclick = () => {
        send({ t: 'ambianceSet', palette: id });
        buzz();
      };
      $('paletteSeg').appendChild(b);
    }
    $('micBtn').onclick = () => {
      if (micOn) stopMic();
      else startMic();
      buzz();
    };
  }

  // Le micro du téléphone écoute la musique de la pièce et envoie au projecteur quatre niveaux
  // (graves, médiums, aigus, volume) et les battements. Il faut une page sûre (https).
  function startMic() {
    if (!window.MIC || !MIC.available()) {
      $('ambianceHint').textContent = 'Le micro n\'est pas disponible sur cette page (il faut une adresse en https). ' +
        'Sur l\'ordinateur du projecteur, appuie sur M pour utiliser son micro.';
      return;
    }
    micOn = true;
    setToggle('micBtn', true);
    MIC.start((levels, beat) => {
      if (beat) micBeatAt = Date.now();
      send({ t: 'audio', v: levels.map((x) => Math.round(x * 100) / 100), beat: !!beat });
    }, (err) => {
      micOn = false;
      setToggle('micBtn', false);
      $('ambianceHint').textContent = 'Micro refusé ou indisponible' + (err && err.name ? ' (' + err.name + ')' : '') + '.';
    });
  }

  function stopMic() {
    micOn = false;
    if (window.MIC) MIC.stop();
    setToggle('micBtn', false);
  }

  function renderAmbiance(s) {
    buildAmbiancePanel();
    const a = MODES.cleanAmbiance(state.ambiance);
    document.querySelectorAll('#ambianceEffects button').forEach((b) => b.classList.toggle('on', b.dataset.effect === a.effect));
    document.querySelectorAll('#paletteSeg button').forEach((b) => b.classList.toggle('on', b.dataset.palette === a.palette));
    $('micRow').hidden = a.effect !== 'musique';
    setToggle('micBtn', micOn);
    let hint = MODES.AMBIANCE[a.effect].hint;
    if (a.effect === 'feu') hint = 'Le feu brûle sur ' + (s && s.type !== 'face' ? '« ' + s.name + ' »' : 'la première forme') + '. Touche une autre forme sur la mini-vue pour le déplacer.';
    if (a.effect === 'musique') hint += micOn ? ' Le micro écoute.' : '';
    if (!state.shapes.some((x) => x.type !== 'face') && a.effect !== 'aurore') hint = 'Pose d\'abord des formes en Calage : l\'ambiance suit leurs contours. ' + hint;
    $('ambianceHint').textContent = hint;
  }

  // ---------- vue 3D : scène, place de l'œil ----------

  const SCENES = [
    ['cube', 'Cube flottant'], ['portal', 'Coin ouvert'], ['aquarium', 'Aquarium'], ['espace', 'Fenêtre sur l\'espace'],
    ['mur', 'Mur qui tombe'], ['inonde', 'Pièce inondée'], ['lights', 'Lumières 2D'], ['furniture', 'Meuble 3D']
  ];
  const SCENE_MODE = { cube: 'view', portal: 'view', aquarium: 'view', espace: 'view', mur: 'view', inonde: 'view', lights: 'demo', furniture: '3d' };
  const SCENE_HINTS = {
    aquarium: 'Aquarium : les murs deviennent la vitre d\'un grand aquarium, avec des poissons qui nagent derrière.',
    espace: 'Fenêtre sur l\'espace : un hublot de vaisseau, une planète à anneaux et des astéroïdes qui passent.',
    mur: 'Mur qui tombe : le mur se fissure et tombe brique par brique vers toi, la salle cachée apparaît, puis le mur se reconstruit.',
    inonde: 'Pièce inondée : l\'eau monte dans la pièce (un canard flotte), puis redescend.'
  };
  const EYE_STEP = { side: 0.01, up: 0.01, dist: 0.02 }; // en hauteurs de cadre, par appui
  let viewBuilt = false;

  function buildViewPanel() {
    if (viewBuilt) return;
    viewBuilt = true;
    for (const [scene, label] of SCENES) {
      const b = document.createElement('button');
      b.dataset.scene = scene;
      b.textContent = label;
      b.onclick = () => {
        send({ t: 'view', scene: scene });
        buzz();
      };
      $('scenes').appendChild(b);
    }
    $('replay').onclick = () => {
      send({ t: 'view', scene: 'portal', replay: true });
      buzz();
    };
    $('tune').onclick = () => {
      if (!state) return;
      send({ t: 'view', tune: !SPACE.cleanView(state.view).tune });
      buzz();
    };
    $('eyeReset').onclick = () => {
      send({ t: 'view', reset: true });
      buzz();
    };
    document.querySelectorAll('#angleRow button').forEach((b) => {
      b.onclick = () => {
        send({ t: 'view', turn: Number(b.dataset.turn) });
        buzz();
      };
    });
    // Flèches et boutons Plus près / Plus loin : un petit pas par appui, de plus en plus vite si on maintient.
    document.querySelectorAll('#eyePad button, #eyeBox .hold').forEach((b) => {
      let delay = null;
      let repeat = null;
      let since = 0;
      const step = () => {
        const k = b.dataset.k;
        const speed = Math.min(4, 1 + Math.floor((Date.now() - since) / 800));
        send({ t: 'view', move: { [k]: Number(b.dataset.v) * EYE_STEP[k] * speed } });
      };
      const stop = () => {
        clearTimeout(delay);
        clearInterval(repeat);
        delay = repeat = null;
      };
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        stop();
        since = Date.now();
        step();
        buzz();
        delay = setTimeout(() => {
          repeat = setInterval(step, 45);
        }, 350);
      });
      ['pointerup', 'pointercancel', 'pointerleave'].forEach((name) => b.addEventListener(name, stop));
      b.addEventListener('click', (e) => {
        if (e.detail === 0) {
          since = Date.now();
          step();
        }
      });
    });
  }

  function renderView() {
    buildViewPanel();
    const v = SPACE.cleanView(state.view);
    document.querySelectorAll('#scenes button').forEach((b) => {
      const scene = b.dataset.scene;
      b.classList.toggle('on', SCENE_MODE[scene] === state.mode && (state.mode !== 'view' || v.scene === scene));
    });
    $('replay').hidden = !(state.mode === 'view' && v.scene === 'portal' && !v.tune);
    $('eyeBox').hidden = state.mode !== 'view';
    setToggle('tune', v.tune);
    const frames = state.shapes.filter((x) => x.type === 'face').length;
    $('angleRow').hidden = frames < 2;
    $('angleLabel').textContent = 'Angle du coin : ' + Math.round(v.angle) + '°' + (Math.round(v.angle) === 90 ? ' (coin droit)' : '');
    $('eyeText').textContent = eyeText(v, frames);
  }

  // Place de l'œil, en centimètres si la taille d'un cadre est connue, sinon en hauteurs de cadre.
  function eyeText(v, frames) {
    const e = v.eye;
    const face = state.shapes.find((x) => x.type === 'face' && x.dims && x.dims.h > 0);
    const target = frames >= 2 ? 'du coin' : 'du mur';
    const k = face ? face.dims.h : 0;
    const len = (x) => (k ? fmt(Math.abs(x) * k, 0) + ' cm' : fmt(Math.abs(x), 2));
    const side = Math.abs(e.side) < 0.005 ? 'en face' : len(e.side) + (e.side > 0 ? ' à droite' : ' à gauche');
    const dist = k ? fmt((e.dist * k) / 100, 2) + ' m' : fmt(e.dist, 2);
    return 'Ton œil : ' + side + ' · hauteur ' + len(e.up) + (e.up < 0 ? ' sous' : ' au-dessus du') + ' bas du cadre · ' +
      dist + ' ' + target + (k ? '' : ' (en hauteurs de cadre)');
  }

  // Les murs vus de dessus, d'après les cadres.
  function viewRoom() {
    const w = state.proj.w;
    const h = state.proj.h;
    const fr = FRAME.buildFrame(state.shapes, w, h, state.calib);
    return SPACE.buildRoom(fr, w, h, SPACE.cleanView(state.view).angle);
  }

  function mapBoxFor(room, eye) {
    const xs = [-1.4, 1.4, eye[0]];
    // Coin ouvert : on montre aussi le début de la salle, derrière les murs.
    const zs = [SPACE.cleanView(state.view).scene === 'portal' ? -1.4 : -0.2, 2.8, eye[2]];
    for (const w of room.walls) {
      xs.push(w.o[0], w.o[0] + w.w * w.d[0]);
      zs.push(w.o[2], w.o[2] + w.w * w.d[2]);
    }
    const x0 = Math.min(...xs) - 0.35;
    const x1 = Math.max(...xs) + 0.35;
    const z0 = Math.min(...zs) - 0.3;
    const z1 = Math.max(...zs) + 0.45;
    return { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, scale: Math.min(padW / (x1 - x0), padH / (z1 - z0)) };
  }

  // Plan vu de dessus : les murs en haut, le cube devant le coin, ton œil en orange.
  function drawEyeMap() {
    const room = viewRoom();
    const v = SPACE.cleanView(state.view);
    const eye = SPACE.eyePos(v);
    const box = mapBox || mapBoxFor(room, eye);
    const at = (x, z) => [padW / 2 + (x - box.cx) * box.scale, padH / 2 + (z - box.cz) * box.scale];
    // Quadrillage tous les 0,5 hauteur de cadre.
    pctx.strokeStyle = '#2c2456';
    pctx.lineWidth = 1;
    pctx.beginPath();
    for (let x = Math.floor((box.cx - padW / 2 / box.scale) * 2) / 2; x < box.cx + padW / 2 / box.scale; x += 0.5) {
      const p = at(x, 0);
      pctx.moveTo(p[0], 0);
      pctx.lineTo(p[0], padH);
    }
    for (let z = Math.floor((box.cz - padH / 2 / box.scale) * 2) / 2; z < box.cz + padH / 2 / box.scale; z += 0.5) {
      const p = at(0, z);
      pctx.moveTo(0, p[1]);
      pctx.lineTo(padW, p[1]);
    }
    pctx.stroke();
    // Champ de vision : de l'œil aux deux extrémités des murs.
    const ends = [room.walls[0].o, (() => {
      const w = room.walls[room.walls.length - 1];
      return [w.o[0] + w.w * w.d[0], 0, w.o[2] + w.w * w.d[2]];
    })()];
    const pe = at(eye[0], eye[2]);
    pctx.fillStyle = 'rgba(255,212,38,0.14)';
    pctx.beginPath();
    pctx.moveTo(pe[0], pe[1]);
    ends.forEach((q) => {
      const p = at(q[0], q[2]);
      pctx.lineTo(p[0], p[1]);
    });
    pctx.closePath();
    pctx.fill();
    // Murs.
    pctx.strokeStyle = COLORS.frame;
    pctx.lineWidth = 4;
    pctx.lineCap = 'round';
    pctx.beginPath();
    room.walls.forEach((w, i) => {
      const a = at(w.o[0], w.o[2]);
      const b = at(w.o[0] + w.w * w.d[0], w.o[2] + w.w * w.d[2]);
      if (i === 0) pctx.moveTo(a[0], a[1]);
      pctx.lineTo(b[0], b[1]);
    });
    pctx.stroke();
    if (v.scene === 'portal' && window.PORTAL) {
      // Coin ouvert : la salle derrière les murs, ses piliers et la porte du fond.
      const H = PORTAL.HALL;
      pctx.save();
      pctx.setLineDash([5, 4]);
      pctx.strokeStyle = 'rgba(255,170,90,0.55)';
      pctx.lineWidth = 1.5;
      pctx.beginPath();
      [[-H.x, H.front], [-H.x, H.back], [-H.door, H.back]].forEach((q, i) => {
        const p = at(q[0], q[1]);
        if (i) pctx.lineTo(p[0], p[1]);
        else pctx.moveTo(p[0], p[1]);
      });
      [[H.door, H.back], [H.x, H.back], [H.x, H.front]].forEach((q, i) => {
        const p = at(q[0], q[1]);
        if (i) pctx.lineTo(p[0], p[1]);
        else pctx.moveTo(p[0], p[1]);
      });
      pctx.stroke();
      pctx.restore();
      const ph = PORTAL.PILLAR_HALF * box.scale;
      pctx.fillStyle = 'rgba(255,170,90,0.75)';
      PORTAL.PILLARS.forEach((q) => {
        const p = at(q[0], q[1]);
        pctx.fillRect(p[0] - ph, p[1] - ph, ph * 2, ph * 2);
      });
    } else {
      // Cube.
      const c = at(0, 0.75);
      const half = 0.16 * box.scale;
      pctx.fillStyle = '#3d8bff';
      pctx.strokeStyle = '#a8ecff';
      pctx.lineWidth = 1.5;
      pctx.fillRect(c[0] - half, c[1] - half, half * 2, half * 2);
      pctx.strokeRect(c[0] - half, c[1] - half, half * 2, half * 2);
    }
    // Œil.
    pctx.fillStyle = COLORS.selected;
    pctx.beginPath();
    pctx.arc(pe[0], pe[1], 9, 0, Math.PI * 2);
    pctx.fill();
    pctx.strokeStyle = COLORS.ink;
    pctx.lineWidth = 2;
    pctx.stroke();
    pctx.fillStyle = COLORS.cream;
    pctx.font = '700 13px ' + FONT;
    pctx.textAlign = 'center';
    pctx.fillText('toi', pe[0], pe[1] + 24 > padH - 4 ? pe[1] - 14 : pe[1] + 24);
    pctx.textAlign = 'left';
    pctx.fillStyle = COLORS.dim;
    pctx.font = '500 12px ' + FONT;
    pctx.fillText('Vu de dessus · glisse pour bouger ton œil', 8, padH - 8);
    if (!mapBox) lastBox = box;
  }

  $('restartGame').onclick = () => {
    send({ t: 'gameCmd', cmd: 'restart' });
    buzz();
  };

  function hintText(s, editing) {
    if (!connected) return NET.problem('remote') || 'Connexion perdue. Nouvelle tentative…';
    if (state.mode === 'view') {
      const v = SPACE.cleanView(state.view);
      const frames = state.shapes.filter((x) => x.type === 'face').length;
      let where = '';
      if (frames === 1) where = ' Un seul cadre : la scène est posée sur un mur plat.';
      else if (!frames) where = ' Sans cadre, toute l\'image est un mur plat : pour un coin, pose un cadre sur chaque mur en Calage.';
      const portal = v.scene === 'portal';
      if (v.tune) {
        return 'Mets-toi à ta place et ferme un œil. Glisse sur le plan pour déplacer ton œil, ↑ ↓ pour sa hauteur. ' +
          (portal
            ? 'C\'est réglé quand les dalles du sol et les piliers paraissent droits, comme une vraie salle derrière le mur, et la ligne pointillée à hauteur de tes yeux.'
            : 'C\'est réglé quand le cube paraît parfait, le tapis bien carré et plat, et la ligne pointillée à hauteur de tes yeux.') + where;
      }
      if (portal) {
        return 'Coin ouvert : le mur se fend et s\'ouvre sur une salle derrière le coin. « Rouvrir le coin » rejoue l\'ouverture. ' +
          'Pour régler l\'illusion, touche « Régler mon point de vue ».' + where;
      }
      if (SCENE_HINTS[v.scene]) return SCENE_HINTS[v.scene] + ' Pour régler l\'illusion, touche « Régler mon point de vue ».' + where;
      return 'Cube flottant : il paraît en relief depuis ta place. Pour régler l\'illusion, touche « Régler mon point de vue ».' + where;
    }
    if (state.mode === 'game') {
      if (!state.shapes.length) {
        return 'Pose d\'abord des formes en mode Calage : elles deviennent le sol du jeu. Mur blanc sans meuble ? ' +
          '« ▦ Plans » propose ' + PLANS.list.length + ' terrains tout prêts.';
      }
      const frames = state.shapes.filter((x) => x.type === 'face').length;
      if (s && s.type === 'face') return 'Cadre de jeu : le jeu s\'affiche ici, redressé sur le mur. Il n\'a pas de matière.';
      let framedText = '';
      if (frames > 1) framedText = 'Les cadres sont les façades d\'un même monde : le héros passe librement de l\'un à l\'autre. ';
      else if (frames === 1) framedText = 'Le jeu s\'affiche seulement dans le cadre de jeu. ';
      else framedText = 'Le jeu occupe toute l\'image : « ▢ + Cadre » le limite à un pan de mur. ';
      const plan = state.plan && PLANS.byId(state.plan);
      return (plan ? 'Plan « ' + plan.name + ' ». ' : '') +
        'Touche une forme sur la mini-vue pour choisir sa matière et son décor. ' + framedText + 'On joue avec la page Manette.';
    }
    if (state.mode === 'demo') return 'Lumières 2D : l\'animation suit tes formes sur le mur.';
    if (state.mode === 'arcade') return '';
    if (state.mode === 'ambiance') return 'Mini-vue : touche une forme pour la choisir (pour le feu de cheminée).';
    if (state.mode === '3d') {
      const c = state.calib;
      const usable = state.shapes.some((x) => x.type === 'coin' || ((x.type === 'boite' || x.type === 'surface') && x.dims));
      if (!usable) return 'Pour la 3D, pose un Coin, ou une Boîte ou une Surface dont tu entres les mesures.';
      if (!c || !c.ok || !Object.keys(c.poses || {}).length) {
        return 'Le calcul 3D ne trouve pas de solution. Vérifie les points et les mesures.';
      }
      if (c.lensSource === 'default') {
        return 'Scène 3D approchée : l\'objectif du projecteur est supposé. Mesure un meuble (Boîte) ou un rectangle (Surface) pour plus de précision.';
      }
      return 'Scène 3D. Calage : ' + qualityText(c.rms) + '. Rapport de projection estimé : ' + fmt(c.throwRatio, 2) + '.';
    }
    if (!state.shapes.length) {
      if (state.app === 'view') {
        return 'Pour la vue 3D : pose « ▢ + Cadre » sur chaque mur du coin (un cadre par mur) et glisse ses 4 coins, puis passe en « Vue 3D ».';
      }
      return 'Mur blanc sans meuble ? « ▦ Plans » propose ' + PLANS.list.length + ' terrains tout prêts. Sinon, commence par « ▢ + Cadre » ' +
        'et glisse ses 4 coins sur le mur ; « + Forme » pose les autres repères.';
    }
    const plan = state.plan && PLANS.byId(state.plan);
    if (plan && (!s || s.locked)) {
      return 'Plan « ' + plan.name + ' » : ses formes sont projetées telles quelles sur le mur blanc. ' +
        '« ▦ Plans » en change ; Modifier ajuste la forme choisie.';
    }
    if (!s) return 'Touche une forme pour la sélectionner.';
    if (s.locked) return 'Forme validée. Touche Modifier pour la déplacer.';
    if (whole) return 'Glisse pour déplacer toute la forme.';
    if (s.type === 'cercle') {
      const w = (state.proj && state.proj.w) || 16;
      const h = (state.proj && state.proj.h) || 9;
      if (!CURVES.fitEllipse(s.points.map((p) => [p[0] * w, p[1] * h]))) {
        return 'Ces 5 points ne forment pas une ellipse : répartis-les tout autour du bord.';
      }
      return 'Pose les 5 points n\'importe où sur le bord de l\'objet rond : l\'ellipse s\'ajuste, même vue de biais.';
    }
    if (s.type === 'courbe' || s.type === 'libre') {
      return 'Glisse chaque point sur le bord de l\'objet. « + Point » en ajoute un après le point choisi, « − Point » retire le point choisi.';
    }
    const pose = poseOf(s);
    if (s.type === 'boite') {
      if (!s.dims) return 'Cale les 7 points sur le meuble, puis entre ses dimensions pour la 3D.';
      if (pose) return 'Calage 3D : ' + qualityText(pose.rms) + '. Le tracé bleu sur le mur montre la boîte calculée.';
    }
    if (s.type === 'surface') {
      if (!s.dims) return 'Cale les 4 coins sur un rectangle réel (tableau, porte, cadre). Sa taille en cm, facultative, rend la 3D plus précise.';
      if (pose) return 'Calage 3D : ' + qualityText(pose.rms) + '. Le tracé bleu montre le rectangle calculé.';
    }
    if (s.type === 'face') {
      return 'Glisse les 4 coins du cadre sur un pan de mur : haut et bas à la même hauteur, et pour un coin de pièce, ' +
        'un côté sur l\'arête du coin. Tous les cadres montrent le même monde ; rien n\'est projeté en dehors.';
    }
    if (s.type === 'coin') {
      const where = 'Point ' + (state.sel.point + 1) + ' : ' + COIN_POINTS[state.sel.point] + ' ';
      if (!pose) return where + 'Ces points ne forment pas encore un coin de pièce possible.';
      return where + (pose.floor ? 'Coin au sol' : 'Coin au plafond') + ' calé en 3D : les tirets bleus prolongent ses arêtes.';
    }
    return 'Touche un point et fais-le glisser en regardant le mur. Les flèches ajustent au pixel.';
  }

  // Écart moyen, en pixels, entre les points posés et la boîte calculée.
  function qualityText(rms) {
    const word = rms <= 2 ? 'très bon' : rms <= 5 ? 'correct' : 'à reprendre';
    return 'écart ' + fmt(rms) + ' px, ' + word;
  }

  // Écran du projecteur absent, ou resté sur une ancienne version de la page.
  function renderWarn() {
    const sc = state.screens || { count: 1, outdated: 0 };
    let msg = '';
    if (sc.outdated > 0) {
      msg = '⚠ L\'écran du projecteur affiche une ancienne version de la page : le cadre de jeu et les nouveautés ' +
        'n\'y apparaissent pas. Recharge cet écran une fois : touche F5 sur le PC, ou bouton Retour puis ' +
        '« Recharger » dans l\'app du projecteur. Ensuite, il se mettra à jour tout seul.';
    } else if (sc.count === 0) {
      msg = 'Aucun écran de projecteur n\'est connecté : ouvre la page du projecteur, ou relance l\'app sur le projecteur.';
    }
    $('warn').textContent = msg;
    $('warn').hidden = !msg;
  }

  function renderChips() {
    const key = JSON.stringify([state.sel.shape, state.plan, state.shapes.map((s) => [s.id, s.name, s.locked])]);
    if (key === chipsKey) return;
    chipsKey = key;
    const box = $('chips');
    box.textContent = '';

    // Mur blanc sans meuble : les plans tout prêts. Le bouton s'allume tant qu'aucune forme n'est posée.
    const plans = document.createElement('button');
    plans.id = 'plansBtn';
    plans.textContent = '▦ Plans';
    plans.setAttribute('aria-label', 'Plans tout prêts pour un mur blanc');
    plans.classList.toggle('primary', !state.shapes.length);
    plans.onclick = openPlansSheet;
    box.appendChild(plans);

    // Le cadre du jeu a son propre bouton : c'est lui qui délimite où le jeu s'affiche.
    const frame = document.createElement('button');
    frame.id = 'frameBtn';
    frame.textContent = '▢ + Cadre';
    frame.setAttribute('aria-label', 'Ajouter un cadre de jeu');
    frame.onclick = () => {
      send({ t: 'add', type: 'face' });
      buzz();
    };
    box.appendChild(frame);

    const add = document.createElement('button');
    add.id = 'addBtn';
    add.textContent = '+ Forme';
    add.onclick = openAddSheet;
    box.appendChild(add);

    let selected = null;
    // Les cadres d'abord, puis les autres formes.
    const ordered = state.shapes.filter((s) => s.type === 'face').concat(state.shapes.filter((s) => s.type !== 'face'));
    for (const s of ordered) {
      const b = document.createElement('button');
      const isSel = s.id === state.sel.shape;
      b.className = 'chip' + (isSel ? ' on' : '') + (s.locked ? ' locked' : '') + (s.type === 'face' ? ' frame' : '');
      b.textContent = s.name + (s.locked ? ' ✓' : '');
      b.onclick = () => {
        send({ t: 'select', shape: s.id, point: 0 });
        buzz();
      };
      box.appendChild(b);
      if (isSel) selected = b;
    }
    if (selected && selected.scrollIntoView) selected.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  // La mini-vue garde les proportions de l'image projetée.
  function layoutPad() {
    const ratio = state ? state.proj.h / state.proj.w : 9 / 16;
    const maxW = $('padWrap').clientWidth;
    const maxH = Math.max(140, window.innerHeight * 0.32);
    let w = maxW;
    let h = w * ratio;
    if (h > maxH) {
      h = maxH;
      w = h / ratio;
    }
    w = Math.floor(w);
    h = Math.floor(h);
    if (w === padW && h === padH) return;
    padW = w;
    padH = h;
    const dpr = window.devicePixelRatio || 1;
    pad.style.width = w + 'px';
    pad.style.height = h + 'px';
    pad.width = Math.round(w * dpr);
    pad.height = Math.round(h * dpr);
  }

  function drawPad() {
    if (!padW) return;
    const dpr = pad.width / padW;
    pctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    pctx.fillStyle = '#140f2e';
    pctx.fillRect(0, 0, padW, padH);
    if (!state) return;
    if (isEyeMap()) {
      drawEyeMap();
      return;
    }
    const at = (p) => [p[0] * padW, p[1] * padH];

    // Mode jeu : chaque forme prend la couleur de sa matière ; les faces de jeu, en pointillés, cadrent le jeu.
    if (state.mode === 'game' || state.mode === 'ambiance' || state.mode === 'arcade') {
      pctx.setLineDash([5, 4]);
      pctx.strokeStyle = COLORS.frame;
      pctx.lineWidth = 1.5;
      for (const s of state.shapes) {
        if (s.type !== 'face') continue;
        pctx.beginPath();
        s.points.map(at).forEach((p, i) => (i ? pctx.lineTo(p[0], p[1]) : pctx.moveTo(p[0], p[1])));
        pctx.closePath();
        pctx.stroke();
      }
      pctx.setLineDash([]);
      for (const s of state.shapes) {
        const o = WORLD.shapeOutline(s, padW, padH);
        if (!o || o.pts.length < 2) continue;
        const g = WORLD.cleanShapeGame(s.type, s.game);
        const isSel = s.id === state.sel.shape;
        pctx.beginPath();
        o.pts.forEach((p, i) => (i ? pctx.lineTo(p[0], p[1]) : pctx.moveTo(p[0], p[1])));
        if (o.closed) {
          pctx.closePath();
          pctx.fillStyle = WORLD.MATERIAL_COLORS[g.mat];
          pctx.globalAlpha = g.mat === 'aucun' ? 0.35 : 0.85;
          pctx.fill();
          pctx.globalAlpha = 1;
        } else {
          pctx.strokeStyle = WORLD.MATERIAL_COLORS[g.mat];
          pctx.lineWidth = 6;
          pctx.lineCap = 'round';
          pctx.lineJoin = 'round';
          pctx.stroke();
        }
        if (isSel) {
          pctx.strokeStyle = COLORS.selected;
          pctx.lineWidth = 2;
          pctx.stroke();
        }
      }
      if (state.mode === 'game') drawLinks();
      return;
    }

    for (const s of state.shapes) {
      const tpl = TEMPLATES[s.type];
      if (!tpl) continue;
      const isSel = s.id === state.sel.shape;
      const color = isSel && !s.locked ? COLORS.selected : s.type === 'face' ? COLORS.frame : s.locked ? COLORS.locked : COLORS.idle;

      pctx.strokeStyle = color;
      pctx.lineWidth = isSel ? 2 : 1.25;
      pctx.beginPath();
      for (const e of tpl.edges) {
        const a = at(s.points[e[0]]);
        const b = at(s.points[e[1]]);
        pctx.moveTo(a[0], a[1]);
        pctx.lineTo(b[0], b[1]);
      }
      // Formes courbes : même contour que sur le mur.
      const curve = tpl.curve ? CURVES.outline(tpl, s.points.map(at)) : null;
      if (curve) {
        curve.pts.forEach((p, i) => (i ? pctx.lineTo(p[0], p[1]) : pctx.moveTo(p[0], p[1])));
        if (curve.closed) pctx.closePath();
      }
      pctx.stroke();

      // Lettres des trois arêtes à mesurer, comme sur le mur.
      if (isSel && tpl.axes) {
        pctx.fillStyle = COLORS.cream;
        pctx.font = '700 13px ' + FONT;
        for (const axis of tpl.axes) {
          const a = at(s.points[axis[0]]);
          const b = at(s.points[axis[1]]);
          pctx.fillText(axis[2], (a[0] + b[0]) / 2 + 6, (a[1] + b[1]) / 2 - 6);
        }
      }

      s.points.forEach((p, i) => {
        const q = at(p);
        const active = isSel && i === state.sel.point;
        pctx.fillStyle = color;
        pctx.beginPath();
        pctx.arc(q[0], q[1], active ? 7 : 4, 0, Math.PI * 2);
        pctx.fill();
        if (active) {
          pctx.strokeStyle = COLORS.cream;
          pctx.lineWidth = 2;
          pctx.stroke();
        }
      });
    }
  }

  // Passages entre formes : une ligne pointillée violette d'une forme à l'autre.
  function drawLinks() {
    const center = (s) => {
      const o = WORLD.shapeOutline(s, padW, padH);
      if (!o || !o.pts.length) return null;
      let x = 0;
      let y = 0;
      o.pts.forEach((p) => {
        x += p[0];
        y += p[1];
      });
      return [x / o.pts.length, y / o.pts.length];
    };
    pctx.save();
    pctx.setLineDash([6, 5]);
    pctx.strokeStyle = '#c77dff';
    pctx.fillStyle = '#c77dff';
    pctx.lineWidth = 2;
    for (const s of state.shapes) {
      const g = WORLD.cleanShapeGame(s.type, s.game);
      const to = g.link && state.shapes.find((x) => x.id === g.link);
      if (!to) continue;
      const a = center(s);
      const b = center(to);
      if (!a || !b) continue;
      pctx.beginPath();
      pctx.moveTo(a[0], a[1]);
      pctx.lineTo(b[0], b[1]);
      pctx.stroke();
      [a, b].forEach((p) => {
        pctx.beginPath();
        pctx.arc(p[0], p[1], 4, 0, Math.PI * 2);
        pctx.fill();
      });
    }
    pctx.restore();
  }

  // ---------- déplacement au doigt ----------

  function localPos(e) {
    const r = pad.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  // Point le plus proche du doigt. À distance presque égale, la forme déjà sélectionnée
  // l'emporte : utile quand deux formes partagent un coin.
  function nearestPoint(pos) {
    let best = null;
    let bestScore = HIT_RADIUS;
    for (const s of state.shapes) {
      const bonus = s.id === state.sel.shape ? 8 : 0;
      for (let i = 0; i < s.points.length; i++) {
        const d = Math.hypot(s.points[i][0] * padW - pos.x, s.points[i][1] * padH - pos.y);
        if (d <= HIT_RADIUS && d - bonus < bestScore) {
          bestScore = d - bonus;
          best = { shape: s.id, point: i };
        }
      }
    }
    return best;
  }

  // Mode jeu : la forme sous le doigt (ou la plus proche) est choisie.
  function shapeAt(pos) {
    let best = null;
    let bestDist = HIT_RADIUS;
    for (let k = state.shapes.length - 1; k >= 0; k--) {
      const s = state.shapes[k];
      const o = WORLD.shapeOutline(s, padW, padH);
      if (!o) continue;
      if (o.closed && WORLD.pointInPoly(o.pts, pos.x, pos.y)) return s;
      for (const p of o.pts) {
        const d = Math.hypot(p[0] - pos.x, p[1] - pos.y);
        if (d < bestDist) {
          bestDist = d;
          best = s;
        }
      }
    }
    return best;
  }

  pad.addEventListener('pointerdown', (e) => {
    if (isEyeMap()) {
      // Vue 3D : on glisse n'importe où pour déplacer son œil sur le plan ; l'échelle ne bouge pas pendant le glissé.
      e.preventDefault();
      try {
        pad.setPointerCapture(e.pointerId);
      } catch (err) { /* sans capture, le glissé marche dans la mini-vue */ }
      const pos = localPos(e);
      mapBox = lastBox;
      drag = { id: e.pointerId, x: pos.x, y: pos.y, travelled: 0, active: true, eye: true };
      return;
    }
    if (state && (state.mode === 'game' || state.mode === 'ambiance')) {
      e.preventDefault();
      const s = shapeAt(localPos(e));
      if (s && s.id !== state.sel.shape) {
        send({ t: 'select', shape: s.id, point: 0 });
        buzz();
      }
      return;
    }
    if (!state || state.mode !== 'edit') return;
    e.preventDefault();
    try {
      pad.setPointerCapture(e.pointerId);
    } catch (err) { /* capture indisponible : le glissé marche quand même dans la mini-vue */ }
    const pos = localPos(e);
    const hit = nearestPoint(pos);
    if (hit && (hit.shape !== state.sel.shape || hit.point !== state.sel.point)) {
      send({ t: 'select', shape: hit.shape, point: hit.point });
      buzz();
    }
    drag = { id: e.pointerId, x: pos.x, y: pos.y, travelled: 0, active: false };
  });

  pad.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const pos = localPos(e);
    const dx = pos.x - drag.x;
    const dy = pos.y - drag.y;
    drag.x = pos.x;
    drag.y = pos.y;
    if (drag.eye) {
      if (mapBox) {
        pendingEye.side += dx / mapBox.scale;
        pendingEye.dist += dy / mapBox.scale;
      }
      return;
    }
    if (!drag.active) {
      // Petit seuil : un simple toucher sélectionne sans déplacer.
      drag.travelled += Math.hypot(dx, dy);
      if (drag.travelled >= 5) drag.active = true;
      return;
    }
    const gain = fine ? FINE_GAIN : 1;
    pending.dx += (dx / padW) * gain;
    pending.dy += (dy / padH) * gain;
  });

  const endDrag = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (drag.eye) {
      mapBox = null;
      if (state) drawPad();
    }
    drag = null;
  };
  pad.addEventListener('pointerup', endDrag);
  pad.addEventListener('pointercancel', endDrag);

  // Les mouvements sont regroupés et envoyés une fois par image.
  function flush() {
    if (pending.dx || pending.dy) {
      send({ t: 'move', dx: pending.dx, dy: pending.dy, whole: whole });
      pending.dx = 0;
      pending.dy = 0;
    }
    if (pendingEye.side || pendingEye.dist) {
      send({ t: 'view', move: { side: pendingEye.side, dist: pendingEye.dist } });
      pendingEye.side = 0;
      pendingEye.dist = 0;
    }
    requestAnimationFrame(flush);
  }

  // ---------- flèches : un pixel du projecteur par appui, répétition si on maintient ----------

  document.querySelectorAll('#controls .dpad button').forEach((b) => {
    let delay = null;
    let repeat = null;
    const step = () => {
      if (!state) return;
      send({
        t: 'move',
        dx: Number(b.dataset.dx) / state.proj.w,
        dy: Number(b.dataset.dy) / state.proj.h,
        whole: whole
      });
    };
    const stop = () => {
      clearTimeout(delay);
      clearInterval(repeat);
      delay = repeat = null;
    };
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (b.disabled) return;
      stop();
      step();
      buzz();
      delay = setTimeout(() => {
        repeat = setInterval(step, 45);
      }, 350);
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((name) => b.addEventListener(name, stop));
    // Activation au clavier (pas de pointerdown dans ce cas).
    b.addEventListener('click', (e) => {
      if (e.detail === 0) step();
    });
  });

  // ---------- boutons ----------

  $('prev').onclick = () => {
    send({ t: 'next', dir: -1 });
    buzz();
  };
  $('next').onclick = () => {
    send({ t: 'next', dir: 1 });
    buzz();
  };
  $('fine').onclick = () => {
    fine = !fine;
    render();
  };
  $('whole').onclick = () => {
    whole = !whole;
    render();
  };
  $('grid').onclick = () => state && send({ t: 'grid', on: !state.grid });
  $('modeEdit').onclick = () => send({ t: 'mode', mode: 'edit' });
  $('modeMain').onclick = () => {
    if (!state) return;
    if (state.app === 'view') send({ t: 'view', scene: SPACE.cleanView(state.view).scene });
    else if (state.app === 'arcade' || state.app === 'ambiance') send({ t: 'mode', mode: state.app });
    else send({ t: 'mode', mode: 'game' });
  };
  $('homeBtn').onclick = () => {
    send({ t: 'app', app: 'home' });
    buzz();
  };
  $('appGame').onclick = () => {
    send({ t: 'app', app: 'game' });
    buzz();
  };
  $('appView').onclick = () => {
    send({ t: 'app', app: 'view' });
    buzz();
  };
  $('appArcade').onclick = () => {
    send({ t: 'app', app: 'arcade' });
    buzz();
  };
  $('appAmbiance').onclick = () => {
    send({ t: 'app', app: 'ambiance' });
    buzz();
  };
  $('dims').onclick = openDimsSheet;

  $('lock').onclick = () => {
    const s = selShape();
    if (!s) return;
    send({ t: 'lock', locked: !s.locked });
    buzz();
  };
  $('rename').onclick = async () => {
    const s = selShape();
    if (!s) return;
    const name = await ask({
      title: 'Renommer la forme', value: s.name, placeholder: 'Nom de la forme', ok: 'Renommer',
      check: (v) => (v ? '' : 'Écris un nom.')
    });
    if (name) send({ t: 'rename', name: name });
  };
  $('addPt').onclick = () => {
    send({ t: 'addPoint' });
    buzz();
  };
  $('delPt').onclick = () => {
    send({ t: 'removePoint' });
    buzz();
  };

  $('del').onclick = async () => {
    const s = selShape();
    if (!s) return;
    const ok = await ask({
      title: 'Supprimer « ' + s.name + ' » ?', text: 'La forme et ses réglages seront effacés de ce profil, sans retour possible.',
      ok: 'Supprimer', danger: true
    });
    const still = selShape();
    if (ok && still && still.id === s.id) send({ t: 'delete' });
  };

  // ---------- fenêtre de question : remplace les fenêtres prompt, confirm et alert du navigateur ----------

  let dlgDone = null;
  // opts : title, text, value (avec un champ texte si elle est donnée), placeholder, ok, danger,
  // check(valeur) → message d'erreur, ou '' si c'est bon. Résout la valeur (ou true), ou null si on annule.
  function ask(opts) {
    if (dlgDone) dlgDone(false);
    return new Promise((resolve) => {
      const input = $('dlgInput');
      const withInput = opts.value !== undefined;
      $('dlgTitle').textContent = opts.title;
      $('dlgText').textContent = opts.text || '';
      $('dlgText').hidden = !opts.text;
      input.hidden = !withInput;
      input.value = withInput ? opts.value : '';
      input.placeholder = opts.placeholder || '';
      $('dlgError').textContent = '';
      $('dlgOk').textContent = opts.ok || 'OK';
      $('dlgOk').className = opts.danger ? 'danger-fill' : 'primary';
      $('dialog').hidden = false;
      if (withInput) {
        setTimeout(() => {
          input.focus();
          input.select();
        }, 30);
      }
      dlgDone = (ok) => {
        const value = withInput ? input.value.trim() : true;
        if (ok && opts.check) {
          const err = opts.check(value);
          if (err) {
            $('dlgError').textContent = err;
            if (withInput) input.focus();
            return;
          }
        }
        $('dialog').hidden = true;
        dlgDone = null;
        resolve(ok ? value : null);
      };
    });
  }
  $('dlgForm').addEventListener('submit', (e) => {
    e.preventDefault();
    if (dlgDone) dlgDone(true);
  });
  $('dlgCancel').onclick = () => dlgDone && dlgDone(false);
  $('dlgInput').addEventListener('input', () => {
    $('dlgError').textContent = '';
  });
  $('dialog').addEventListener('click', (e) => {
    if (e.target === $('dialog') && dlgDone) dlgDone(false);
  });

  // ---------- panneaux : ajouter une forme, changer de profil ----------

  function templateIcon(tpl) {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '-0.22 -0.24 0.44 0.48');
    svg.setAttribute('aria-hidden', 'true');
    // Le cercle est prévu pour une image 16:9 : on le remet rond dans l'icône carrée.
    const sy = tpl.curve === 'ellipse' ? 0.56 : 1;
    const pts = tpl.points.map((p) => [p[0], p[1] * sy]);
    const curve = tpl.curve ? CURVES.outline(tpl, pts) : null;
    if (curve) {
      const path = document.createElementNS(NS, curve.closed ? 'polygon' : 'polyline');
      path.setAttribute('points', curve.pts.map((p) => p[0].toFixed(4) + ',' + p[1].toFixed(4)).join(' '));
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', COLORS.selected);
      path.setAttribute('stroke-width', '0.014');
      svg.appendChild(path);
    }
    for (const e of tpl.edges) {
      const l = document.createElementNS(NS, 'line');
      l.setAttribute('x1', tpl.points[e[0]][0]);
      l.setAttribute('y1', tpl.points[e[0]][1]);
      l.setAttribute('x2', tpl.points[e[1]][0]);
      l.setAttribute('y2', tpl.points[e[1]][1]);
      l.setAttribute('stroke', COLORS.selected);
      l.setAttribute('stroke-width', '0.014');
      svg.appendChild(l);
    }
    for (const p of pts) {
      const c = document.createElementNS(NS, 'circle');
      c.setAttribute('cx', p[0]);
      c.setAttribute('cy', p[1]);
      c.setAttribute('r', '0.024');
      c.setAttribute('fill', COLORS.selected);
      svg.appendChild(c);
    }
    return svg;
  }

  function openSheet(title, items, intro) {
    $('sheetTitle').textContent = title;
    const list = $('sheetList');
    list.textContent = '';
    if (intro) {
      const p = document.createElement('p');
      p.textContent = intro;
      list.appendChild(p);
    }
    for (const it of items) {
      // Titre d'un groupe dans la liste (les thèmes des plans tout prêts).
      if (it.heading) {
        const h = document.createElement('h3');
        h.className = 'sheetHead';
        h.textContent = it.heading;
        list.appendChild(h);
        continue;
      }
      const b = document.createElement('button');
      b.className = 'item' + (it.current ? ' on' : '');
      if (it.icon) b.appendChild(it.icon);
      const text = document.createElement('span');
      text.className = 'itemText';
      const label = document.createElement('strong');
      label.textContent = it.label;
      text.appendChild(label);
      if (it.hint) {
        const small = document.createElement('small');
        small.textContent = it.hint;
        text.appendChild(small);
      }
      b.appendChild(text);
      b.onclick = () => {
        closeSheet();
        it.action();
      };
      list.appendChild(b);
    }
    $('sheet').hidden = false;
  }

  function closeSheet() {
    $('sheet').hidden = true;
  }

  function openAddSheet() {
    const types = Object.keys(TEMPLATES);
    // Le cadre du jeu en premier : on délimite d'abord le jeu, puis on pose le terrain dedans.
    types.sort((a, b) => (a === 'face' ? -1 : b === 'face' ? 1 : 0));
    openSheet(
      'Quelle forme poser ?',
      types.map((type) => ({
        label: TEMPLATES[type].label + ' (' + TEMPLATES[type].points.length + (TEMPLATES[type].maxPoints ? ' points ou plus)' : ' points)'),
        hint: TEMPLATES[type].hint,
        icon: templateIcon(TEMPLATES[type]),
        action: () => {
          send({ t: 'add', type: type });
          buzz();
        }
      }))
    );
  }

  // Aperçu d'un plan tout prêt : ses formes aux couleurs de leur matière, sur l'écran sombre du mur.
  function planIcon(plan) {
    const NS = 'http://www.w3.org/2000/svg';
    const PW = 160;
    const PH = 90;
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + PW + ' ' + PH);
    svg.setAttribute('class', 'planIcon');
    svg.setAttribute('aria-hidden', 'true');
    for (const s of plan.shapes) {
      const o = WORLD.shapeOutline(s, PW, PH);
      if (!o || o.pts.length < 2) continue;
      const color = WORLD.MATERIAL_COLORS[WORLD.cleanShapeGame(s.type, s.game).mat];
      const el = document.createElementNS(NS, o.closed ? 'polygon' : 'polyline');
      el.setAttribute('points', o.pts.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' '));
      if (o.closed) {
        el.setAttribute('fill', color);
      } else {
        el.setAttribute('fill', 'none');
        el.setAttribute('stroke', color);
        el.setAttribute('stroke-width', '4');
        el.setAttribute('stroke-linecap', 'round');
      }
      svg.appendChild(el);
    }
    return svg;
  }

  function openPlansSheet() {
    if (!state) return;
    const items = [];
    for (const g of PLANS.groups) {
      const plans = PLANS.list.filter((plan) => plan.group === g.id);
      if (!plans.length) continue;
      items.push({ heading: g.name });
      for (const plan of plans) {
        items.push({ label: plan.name, hint: plan.hint, icon: planIcon(plan), current: state.plan === plan.id, action: () => choosePlan(plan) });
      }
    }
    openSheet(
      'Mur blanc : ' + PLANS.list.length + ' plans',
      items,
      'Pas de meuble à caler ? Choisis un plan : ses formes sont projetées telles quelles sur le mur, ' +
        'prêtes pour le jeu, les petits jeux et les ambiances.'
    );
  }

  // Un plan remplace les formes du profil. Un calage fait à la main n'est jamais écrasé sans question :
  // le plan s'ouvre alors dans le profil « Mur blanc ».
  async function choosePlan(plan) {
    const n = state.shapes.length;
    if (!n || state.plan) {
      send({ t: 'plan', id: plan.id });
      buzz();
      return;
    }
    const forms = n + (n > 1 ? ' formes' : ' forme');
    if (state.profile.indexOf(PLANS.PROFILE) === 0) {
      const ok = await ask({
        title: 'Remplacer tes formes ?',
        text: 'Le profil « ' + state.profile + ' » a ' + forms + ' que tu as posées ou retouchées. Le plan « ' +
          plan.name + ' » les remplace.',
        ok: 'Remplacer', danger: true
      });
      if (ok) send({ t: 'plan', id: plan.id });
      return;
    }
    const ok = await ask({
      title: 'Ton calage reste à sa place',
      text: 'Le profil « ' + state.profile + ' » garde ses ' + forms + '. Le plan « ' + plan.name +
        ' » s\'ouvre dans le profil « ' + PLANS.PROFILE + ' ». Pour revenir à ton calage, touche Profil en haut.',
      ok: 'Ouvrir le plan'
    });
    if (ok) send({ t: 'plan', id: plan.id, own: true });
  }

  const DIM_INTRO = {
    boite:
      'Sur le mur, les lettres L, H et P marquent les trois arêtes qui partent du coin le plus proche. ' +
      'Mesure chaque arête réelle et entre sa longueur en centimètres.',
    surface:
      'Sur le mur, L marque la largeur (du point 1 au point 2) et H la hauteur (du point 1 au point 4). ' +
      'Mesure le rectangle réel en centimètres.',
    face:
      'Facultatif. L marque la largeur (du point 1 au point 2) et H la hauteur (du point 1 au point 4). ' +
      'Avec la taille réelle, le jeu garde ses proportions exactes sur ce mur. Sans elle, la perspective les estime.',
    coin:
      'Facultatif. Distance entre l\'objectif du projecteur et le sommet du coin. Sans elle, l\'app suppose ' +
      '2,5 m : les angles restent justes, seule la taille de la scène est approchée.'
  };

  function openDimsSheet() {
    const s = selShape();
    if (!s || !DIM_FIELDS[s.type]) return;
    $('sheetTitle').textContent = (s.type === 'coin' ? 'Distance de « ' : 'Mesures de « ') + s.name + ' »';
    const list = $('sheetList');
    list.textContent = '';

    const intro = document.createElement('p');
    intro.textContent = DIM_INTRO[s.type];
    list.appendChild(intro);

    const fields = DIM_FIELDS[s.type].map((def) => {
      const row = document.createElement('div');
      row.className = 'field';
      const label = document.createElement('label');
      label.textContent = def[1] + ' (cm)';
      label.htmlFor = 'dim-' + def[0];
      const input = document.createElement('input');
      input.id = 'dim-' + def[0];
      input.type = 'number';
      input.inputMode = 'decimal';
      input.min = '1';
      input.max = '3000';
      input.step = 'any';
      input.placeholder = def[2];
      if (s.dims) input.value = s.dims[def[0]];
      row.appendChild(label);
      row.appendChild(input);
      list.appendChild(row);
      return { key: def[0], input: input };
    });

    const error = document.createElement('p');
    error.className = 'error';
    error.setAttribute('role', 'alert');
    list.appendChild(error);
    fields.forEach((f) => f.input.addEventListener('input', () => {
      error.textContent = '';
    }));

    const save = document.createElement('button');
    save.className = 'primary';
    save.textContent = 'Enregistrer';
    save.onclick = () => {
      const dims = {};
      for (const f of fields) {
        const v = Number(f.input.value);
        if (!f.input.value.trim() || !Number.isFinite(v) || v < 1 || v > 3000) {
          error.textContent =
            fields.length > 1 ? 'Entre chaque longueur, entre 1 et 3000 cm.' : 'Entre une distance entre 1 et 3000 cm.';
          f.input.focus();
          return;
        }
        dims[f.key] = v;
      }
      send(Object.assign({ t: 'dims' }, dims));
      closeSheet();
      buzz();
    };
    list.appendChild(save);

    if (s.dims) {
      const clear = document.createElement('button');
      clear.textContent = s.type === 'coin' ? 'Retirer la distance' : 'Retirer les mesures';
      clear.onclick = () => {
        send({ t: 'dims', clear: true });
        closeSheet();
      };
      list.appendChild(clear);
    }
    $('sheet').hidden = false;
  }

  function openProfileSheet() {
    if (!state) return;
    const items = state.profiles.map((name) => ({
      label: name,
      hint: name === state.profile ? 'Profil en cours' : '',
      current: name === state.profile,
      action: () => send({ t: 'profile', name: name })
    }));
    items.push({
      label: 'Nouveau profil…',
      hint: 'Un profil par emplacement du projecteur',
      action: async () => {
        const name = await ask({
          title: 'Nouveau profil', text: 'Un profil par emplacement du projecteur, par exemple Lit ou Bureau.',
          value: '', placeholder: 'Nom du profil', ok: 'Créer',
          check: (v) => {
            if (!v) return 'Écris un nom.';
            return /^[\p{L}\p{N} _-]{1,40}$/u.test(v) ? '' : 'Seulement des lettres, des chiffres, des espaces et des tirets (40 caractères au plus).';
          }
        });
        if (name) send({ t: 'profile', name: name });
      }
    });
    openSheet('Profils', items);
  }

  // ---------- fenêtre des petits jeux : règles, « Qui joue ? », Soirée, questions du quiz ----------

  let panel = null; // 'rules', 'who', 'party', 'questions' ou null
  let panelKey = ''; // ce qui est affiché, pour ne refaire la fenêtre que si ça a changé
  let partyPick = []; // jeux cochés pour la prochaine Soirée

  function openPanel(kind) {
    panel = kind;
    panelKey = '';
    $('panelSheet').hidden = false;
    buzz();
    renderPanel();
  }

  function closePanel() {
    panel = null;
    $('panelSheet').hidden = true;
  }

  function footButton(label, cls, action) {
    const b = document.createElement('button');
    b.textContent = label;
    if (cls) b.className = cls;
    b.onclick = action;
    $('panelFoot').appendChild(b);
    return b;
  }

  function renderPanel() {
    if (!panel || !state) return;
    const set = REGLAGES.clean(state.settings);
    const game = MODES.cleanArcade(state.arcade).game;
    const key = JSON.stringify([panel, game, set.rules[game], set.questions, state.padList, state.padInfo, state.bench, state.lockJoin, state.party, partyPick, set.hidden]);
    if (key === panelKey) return;
    panelKey = key;
    const body = $('panelBody');
    body.textContent = '';
    $('panelFoot').textContent = '';
    if (panel === 'rules') renderRules(body, game, set);
    else if (panel === 'questions') renderQuestions(body, set);
    else if (panel === 'who') renderWho(body);
    else if (panel === 'party') renderParty(body, set);
    footButton('Fermer', 'primary', closePanel);
  }

  function renderRules(body, game, set) {
    const info = MODES.ARCADE[game];
    const rules = MODES.RULES[game] || [];
    $('panelTitle').textContent = 'Règles : ' + info.icon + ' ' + info.label;
    const values = MODES.cleanRules(game, set.rules[game]);
    const intro = document.createElement('p');
    intro.className = 'hint';
    intro.textContent = rules.length ? 'Changer une règle relance la partie avec la nouvelle règle.' : 'Ce jeu n\'a pas de règle à changer.';
    body.appendChild(intro);
    for (const rule of rules) {
      body.appendChild(choiceRow(rule, 'rule', (v) => {
        send({ t: 'settingsSet', rules: { game: game, k: rule.k, v: v } });
        buzz();
      }));
    }
    paintChoices(body, 'rule', rules, values);
    if (game === 'quiz') {
      const b = document.createElement('button');
      b.className = 'c-blue';
      b.textContent = '✎ Mes questions (' + set.questions.length + ')';
      b.onclick = () => openPanel('questions');
      body.appendChild(b);
    }
    if (rules.length) footButton('Valeurs d\'origine', 'c-orange', () => {
      send({ t: 'settingsSet', rulesReset: game });
      buzz();
    });
  }

  function renderQuestions(body, set) {
    $('panelTitle').textContent = 'Mes questions du quiz';
    const intro = document.createElement('p');
    intro.className = 'hint';
    intro.textContent = 'Tes questions se mélangent aux autres (ou seules, avec le thème « Mes questions »). La première réponse est la bonne : le quiz mélange les réponses.';
    body.appendChild(intro);
    set.questions.forEach((q, i) => {
      const row = document.createElement('div');
      row.className = 'who';
      const head = document.createElement('div');
      head.className = 'whoHead';
      const t = document.createElement('strong');
      t.textContent = q.q;
      const del = document.createElement('button');
      del.className = 'danger';
      del.textContent = '🗑';
      del.setAttribute('aria-label', 'Supprimer la question ' + q.q);
      del.onclick = () => {
        send({ t: 'settingsSet', qDel: i });
        buzz();
      };
      head.append(t, del);
      const a = document.createElement('small');
      a.textContent = '✔ ' + q.a[0] + '   ✘ ' + q.a.slice(1).join(' · ');
      row.append(head, a);
      body.appendChild(row);
    });
    const add = document.createElement('button');
    add.className = 'c-green';
    add.textContent = '+ Ajouter une question';
    add.onclick = addQuestion;
    body.appendChild(add);
    footButton('‹ Règles du quiz', '', () => openPanel('rules'));
  }

  async function addQuestion() {
    const need = (v) => (v ? '' : 'Écris quelque chose.');
    const q = await ask({ title: 'Nouvelle question', text: 'La question, par exemple : Quelle est la couleur du ciel ?', value: '', placeholder: 'Question', ok: 'Suivant', check: need });
    if (!q) return;
    const good = await ask({ title: 'La bonne réponse', text: q, value: '', placeholder: 'Bonne réponse', ok: 'Suivant', check: need });
    if (!good) return;
    const wrong = [];
    for (let i = 1; i <= 3; i++) {
      const w = await ask({
        title: 'Mauvaise réponse ' + i + (i > 1 ? ' (facultative)' : ''), text: q, value: '', placeholder: i > 1 ? 'Laisser vide pour finir' : 'Mauvaise réponse',
        ok: i > 1 ? 'OK' : 'Suivant', check: i > 1 ? () => '' : need
      });
      if (w == null) {
        if (i === 1) return;
        break;
      }
      if (!w) break;
      wrong.push(w);
    }
    send({ t: 'settingsSet', qAdd: { q: q, a: [good].concat(wrong) } });
    buzz();
    openPanel('questions');
  }

  const HELP_LABELS = [[0, 'Aucune'], [1, 'Un peu'], [2, 'Beaucoup']];

  function renderWho(body) {
    $('panelTitle').textContent = '👥 Qui joue ?';
    const list = state.padList || [];
    const info = state.padInfo || {};
    const intro = document.createElement('p');
    intro.className = 'hint';
    intro.textContent = list.length
      ? 'Les manettes branchées, dans l\'ordre des joueurs. Chacun choisit son pseudo et sa couleur dans ⚙ sur sa manette. L\'aide donne plus de vies, plus de points de vie ou une visée plus large dans les petits jeux.'
      : 'Aucune manette branchée : scanne le QR code du mur avec un téléphone.';
    body.appendChild(intro);
    list.forEach((src, i) => {
      const p = info[src] || {};
      const row = document.createElement('div');
      row.className = 'who';
      const head = document.createElement('div');
      head.className = 'whoHead';
      const dot = document.createElement('span');
      dot.className = 'dot';
      dot.style.background = p.color || '#ffffff';
      const name = document.createElement('strong');
      name.textContent = 'J' + (i + 1) + ' · ' + (p.name || 'Joueur ' + (i + 1));
      const up = document.createElement('button');
      up.textContent = '▲';
      up.disabled = i === 0;
      up.setAttribute('aria-label', 'Monter ' + name.textContent);
      up.onclick = () => { send({ t: 'padMove', src: src, dir: -1 }); buzz(); };
      const down = document.createElement('button');
      down.textContent = '▼';
      down.disabled = i === list.length - 1;
      down.setAttribute('aria-label', 'Descendre ' + name.textContent);
      down.onclick = () => { send({ t: 'padMove', src: src, dir: 1 }); buzz(); };
      const kick = document.createElement('button');
      kick.className = 'danger';
      kick.textContent = 'Retirer';
      kick.onclick = () => { send({ t: 'padKick', src: src }); buzz(); };
      head.append(dot, name, up, down, kick);
      const help = choiceRow({ k: 'help', label: 'Aide', opts: HELP_LABELS }, 'help', (v) => {
        send({ t: 'padHelp', src: src, help: v });
        buzz();
      });
      paintChoices(help, 'help', [{ k: 'help', opts: HELP_LABELS }], { help: p.help || 0 });
      row.append(head, help);
      body.appendChild(row);
    });
    for (const b of state.bench || []) {
      const row = document.createElement('div');
      row.className = 'who';
      const head = document.createElement('div');
      head.className = 'whoHead';
      const name = document.createElement('strong');
      name.textContent = '👀 ' + (b.name || 'Manette') + ' regarde';
      const back = document.createElement('button');
      back.className = 'c-green';
      back.textContent = 'Faire jouer';
      back.onclick = () => { send({ t: 'padBack', src: b.src }); buzz(); };
      head.append(name, back);
      row.appendChild(head);
      body.appendChild(row);
    }
    const lock = document.createElement('button');
    lock.className = 'toggle';
    lock.textContent = '🔒 Bloquer les nouvelles manettes';
    setToggleEl(lock, !!state.lockJoin);
    lock.onclick = () => { send({ t: 'lockJoin', on: !state.lockJoin }); buzz(); };
    const hint = document.createElement('small');
    hint.className = 'hint';
    hint.textContent = 'Pendant une partie : une nouvelle manette regarde sans jouer, jusqu\'à ce que tu la fasses jouer ici.';
    body.append(lock, hint);
  }

  function renderParty(body, set) {
    $('panelTitle').textContent = '🎉 Soirée';
    const P = state.party;
    if (P) {
      const intro = document.createElement('p');
      intro.className = 'hint';
      intro.textContent = P.done ? 'La Soirée est finie ! Tir sur le mur pour revenir aux petits jeux.'
        : 'Jeu ' + (P.i + 1) + ' sur ' + P.list.length + ' : ' + P.list.map((id, i) => (i === P.i ? '▶ ' : '') + MODES.ARCADE[id].label).join(', ') + '. À la fin de chaque jeu, Tir passe au suivant.';
      body.appendChild(intro);
      if (!P.totals.length) {
        const none = document.createElement('p');
        none.className = 'hint';
        none.textContent = 'Pas encore de points : 3 au premier de chaque jeu, 2 au deuxième, 1 au troisième.';
        body.appendChild(none);
      }
      P.totals.forEach((e, i) => {
        const row = document.createElement('div');
        row.className = 'whoHead';
        const dot = document.createElement('span');
        dot.className = 'dot';
        dot.style.background = e.color;
        const t = document.createElement('strong');
        t.textContent = (i === 0 ? '🥇 ' : i === 1 ? '🥈 ' : i === 2 ? '🥉 ' : (i + 1) + 'e ') + e.name + ' · ' + e.pts + ' pts';
        row.append(dot, t);
        body.appendChild(row);
      });
      if (!P.done) footButton('Jeu suivant ▶', 'c-blue', () => { send({ t: 'partyNext' }); buzz(); });
      footButton('Arrêter la Soirée', 'danger', () => { send({ t: 'partyStop' }); buzz(); });
      return;
    }
    const intro = document.createElement('p');
    intro.className = 'hint';
    intro.textContent = 'Plusieurs petits jeux à la suite, avec un classement qui s\'additionne : 3 points au premier de chaque jeu, 2 au deuxième, 1 au troisième. Coche les jeux (dans l\'ordre), puis lance.';
    body.appendChild(intro);
    const grid = document.createElement('div');
    grid.className = 'pickGrid';
    const visible = MODES.ARCADE_ORDER.filter((id) => !set.hidden.includes(id));
    for (const id of visible) {
      const info = MODES.ARCADE[id];
      const b = document.createElement('button');
      const k = partyPick.indexOf(id);
      b.className = 'toggle';
      b.textContent = (k >= 0 ? (k + 1) + '. ' : '') + info.icon + ' ' + info.label;
      setToggleEl(b, k >= 0);
      b.onclick = () => {
        const j = partyPick.indexOf(id);
        if (j >= 0) partyPick.splice(j, 1);
        else partyPick.push(id);
        buzz();
        renderPanel();
      };
      grid.appendChild(b);
    }
    body.appendChild(grid);
    footButton('🎲 5 au hasard', 'c-orange', () => {
      partyPick = visible.slice().sort(() => Math.random() - 0.5).slice(0, 5);
      buzz();
      renderPanel();
    });
    const go = footButton('Lancer (' + partyPick.length + ' jeux) ▶', 'c-green', () => {
      send({ t: 'partyStart', list: partyPick });
      partyPick = [];
      buzz();
    });
    go.disabled = partyPick.length < 2;
  }

  $('panelSheet').addEventListener('click', (e) => {
    if (e.target === $('panelSheet')) closePanel();
  });

  // ---------- réglages généraux : son, sous-titres, flashs, tremblements ----------
  // Les mêmes pour tous les profils ; l'écran du projecteur les applique tout de suite.
  let setBuilt = false;
  let setLocal = null; // réglages affichés juste après un appui, avant que le projecteur confirme
  let setLocalAt = 0;

  function settingsNow() {
    return setLocal || REGLAGES.clean(state && state.settings);
  }

  function changeSettings(s, msg) {
    setLocal = s;
    setLocalAt = Date.now();
    send(Object.assign({ t: 'settingsSet' }, msg));
    buzz();
    paintSettings();
  }

  function setVolume(key, v) {
    const s = settingsNow();
    v = Math.max(0, Math.min(REGLAGES.MAX, Math.round(v)));
    if (s.vol[key] === v) return;
    s.vol[key] = v;
    changeSettings(s, { vol: { [key]: v } });
  }

  function buildSettings() {
    if (setBuilt) return;
    setBuilt = true;
    for (const key of REGLAGES.VOLUMES) {
      const label = REGLAGES.VOLUME_LABELS[key];
      const box = document.createElement('div');
      box.className = 'vol';
      const head = document.createElement('div');
      head.className = 'volHead';
      const name = document.createElement('strong');
      name.textContent = label;
      const val = document.createElement('span');
      val.dataset.val = key;
      head.append(name, val);
      const row = document.createElement('div');
      row.className = 'volRow';
      const minus = document.createElement('button');
      minus.textContent = '−';
      minus.setAttribute('aria-label', label + ' : moins fort');
      minus.onclick = () => setVolume(key, settingsNow().vol[key] - 1);
      const plus = document.createElement('button');
      plus.textContent = '+';
      plus.setAttribute('aria-label', label + ' : plus fort');
      plus.onclick = () => setVolume(key, settingsNow().vol[key] + 1);
      // La barre : on touche ou on glisse le doigt dessus pour choisir le volume.
      const meter = document.createElement('div');
      meter.className = 'meter';
      meter.dataset.vol = key;
      meter.tabIndex = 0;
      meter.setAttribute('role', 'slider');
      meter.setAttribute('aria-label', label);
      meter.setAttribute('aria-valuemin', '0');
      meter.setAttribute('aria-valuemax', String(REGLAGES.MAX));
      for (let i = 0; i < REGLAGES.MAX; i++) meter.appendChild(document.createElement('i'));
      const pick = (e) => {
        const r = meter.getBoundingClientRect();
        setVolume(key, ((e.clientX - r.left) / r.width) * REGLAGES.MAX);
      };
      meter.addEventListener('pointerdown', (e) => {
        meter.setPointerCapture(e.pointerId);
        pick(e);
      });
      meter.addEventListener('pointermove', (e) => {
        if (meter.hasPointerCapture(e.pointerId)) pick(e);
      });
      meter.addEventListener('keydown', (e) => {
        const step = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0;
        if (!step) return;
        e.preventDefault();
        setVolume(key, settingsNow().vol[key] + step);
      });
      row.append(minus, meter, plus);
      box.append(head, row);
      $('volList').appendChild(box);
    }
    // Musique de fond : celle du moment de la journée, une des musiques au choix, ou aucune.
    for (const t of REGLAGES.TRACKS) {
      const b = document.createElement('button');
      b.dataset.track = t;
      b.textContent = t === 'auto' ? 'Auto' : REGLAGES.TRACK_LABELS[t];
      if (t === 'auto') b.title = REGLAGES.TRACK_LABELS.auto;
      b.onclick = () => {
        const s = settingsNow();
        if (s.track === t) return;
        s.track = t;
        changeSettings(s, { track: t });
      };
      $('trackSeg').appendChild(b);
    }
    for (const key of REGLAGES.TOGGLES) {
      const box = document.createElement('div');
      box.className = 'setToggle';
      const b = document.createElement('button');
      b.className = 'toggle';
      b.dataset.set = key;
      b.textContent = REGLAGES.TOGGLE_LABELS[key];
      b.onclick = () => {
        const s = settingsNow();
        s[key] = !s[key];
        changeSettings(s, { [key]: s[key] });
      };
      const hint = document.createElement('small');
      hint.textContent = REGLAGES.TOGGLE_HINTS[key];
      box.append(b, hint);
      $('setGroup-' + (REGLAGES.TOGGLE_GROUP[key] || 'confort')).appendChild(box);
    }
    // Réglages à choix : temps pour réagir, taille du texte, couleurs, image du projecteur, temps de jeu.
    for (const ch of REGLAGES.CHOICES) {
      $('setGroup-' + ch.group).appendChild(choiceRow(ch, 'set', (v) => {
        const s = settingsNow();
        if (s[ch.k] === v) return;
        s[ch.k] = v;
        changeSettings(s, { [ch.k]: v });
      }));
    }
  }

  // Une ligne de choix : le titre, les boutons (un par valeur), et une explication. kind : le groupe
  // de boutons, pour les retrouver (data-kind et data-k), puis paintChoices.
  function choiceRow(rule, kind, pick) {
    const box = document.createElement('div');
    box.className = 'choiceRow';
    const title = document.createElement('strong');
    title.textContent = rule.label;
    const seg = document.createElement('div');
    seg.className = 'choices';
    seg.setAttribute('role', 'group');
    seg.setAttribute('aria-label', rule.label);
    seg.dataset.kind = kind;
    seg.dataset.k = rule.k;
    if (rule.opts.length === 2 || rule.opts.length === 4) seg.style.gridTemplateColumns = 'repeat(2, 1fr)';
    rule.opts.forEach(([v, label], i) => {
      const b = document.createElement('button');
      b.textContent = label;
      b.dataset.i = String(i);
      b.onclick = () => pick(v);
      seg.appendChild(b);
    });
    box.append(title, seg);
    if (rule.hint) {
      const hint = document.createElement('small');
      hint.textContent = rule.hint;
      box.appendChild(hint);
    }
    return box;
  }

  // Allume, dans chaque groupe de boutons du genre kind, la valeur en cours (values : { k: valeur }).
  function paintChoices(root, kind, rules, values) {
    root.querySelectorAll('.choices[data-kind="' + kind + '"]').forEach((seg) => {
      const rule = rules.find((r) => r.k === seg.dataset.k);
      if (!rule) return;
      seg.querySelectorAll('button').forEach((b) => {
        const on = rule.opts[Number(b.dataset.i)][0] === values[rule.k];
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    });
  }

  function paintSettings() {
    const s = settingsNow();
    for (const key of REGLAGES.VOLUMES) {
      const v = s.vol[key];
      const text = v === 0 ? 'Coupé' : v + ' / ' + REGLAGES.MAX;
      document.querySelector('[data-val="' + key + '"]').textContent = text;
      const meter = document.querySelector('.meter[data-vol="' + key + '"]');
      meter.setAttribute('aria-valuenow', String(v));
      meter.setAttribute('aria-valuetext', text);
      // Au-delà du volume d'origine (8), les barres passent en jaune.
      meter.querySelectorAll('i').forEach((bar, i) => {
        bar.classList.toggle('on', i < v);
        bar.classList.toggle('hi', i >= REGLAGES.BASE);
      });
    }
    document.querySelectorAll('#setSheet button[data-set]').forEach((b) => setToggleEl(b, !!s[b.dataset.set]));
    paintChoices($('setSheet'), 'set', REGLAGES.CHOICES, s);
    document.querySelectorAll('#trackSeg button').forEach((b) => {
      const on = s.track === b.dataset.track;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  // À chaque nouvel état du projecteur : on lui refait confiance une fois les appuis terminés.
  function renderSettings() {
    renderPanel();
    if (!setBuilt || $('setSheet').hidden) return;
    if (setLocal && Date.now() - setLocalAt > 800) setLocal = null;
    paintSettings();
  }

  $('setBtn').onclick = () => {
    buildSettings();
    setLocal = null;
    paintSettings();
    $('setSheet').hidden = false;
    buzz();
  };
  const closeSettings = () => {
    $('setSheet').hidden = true;
  };
  $('setClose').onclick = closeSettings;
  $('setSheet').addEventListener('click', (e) => {
    if (e.target === $('setSheet')) closeSettings();
  });
  $('setReset').onclick = () => changeSettings(REGLAGES.reset(settingsNow()), { reset: true });

  $('profileBtn').onclick = openProfileSheet;
  $('sheetClose').onclick = closeSheet;
  $('sheet').addEventListener('click', (e) => {
    if (e.target === $('sheet')) closeSheet();
  });

  window.addEventListener('resize', () => {
    padW = 0;
    render();
  });

  // Lien vers la manette : sans PC, il garde l'identifiant du projecteur.
  $('openPad').href = NET.pageUrl('manette');
  $('openPadArcade').href = NET.pageUrl('manette');
  NET.onStatus(render);

  connect();
  render();
  requestAnimationFrame(flush);
})();
