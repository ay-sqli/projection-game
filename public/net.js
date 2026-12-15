// Connexion entre l'écran du projecteur, la télécommande et la manette.
// - Avec le PC (npm start) : chaque page parle au serveur du PC par WebSocket.
// - Sans PC (GitHub Pages, config.js en mode 'p2p') : la page du projecteur fait elle-même tourner le
//   serveur (host/core.js, profils gardés dans le navigateur) ; les téléphones s'y relient en WebRTC
//   (PeerJS). Le QR code du projecteur contient son identifiant. Le service public de PeerJS sert
//   seulement à se trouver ; ensuite les messages vont directement d'un appareil à l'autre quand
//   c'est possible.
// Dans les deux cas, NET.socket() rend un objet qui se comporte comme un WebSocket.
// Écrit sans syntaxe récente pour le navigateur du projecteur.
(function (root) {
  'use strict';

  var CFG = root.APP_CONFIG || {};
  var P2P = CFG.mode === 'p2p';
  var ID_KEY = 'pg-peer-id'; // identifiant de ce projecteur
  var HOST_KEY = 'pg-host'; // dernier projecteur rejoint par ce téléphone
  var PROFILE_PREFIX = 'pg-profile:';
  var LAST_KEY = 'pg-last';
  var SETTINGS_KEY = 'pg-reglages'; // réglages généraux (son, sous-titres, flashs), pour tous les profils
  var PEER_OPTS = { debug: 1 };

  function lsGet(k) {
    try { return root.localStorage.getItem(k); } catch (e) { return null; }
  }
  function lsSet(k, v) {
    try { root.localStorage.setItem(k, v); } catch (e) { /* stockage plein ou interdit */ }
  }

  function newId() {
    var abc = 'abcdefghijkmnpqrstuvwxyz23456789';
    var out = 'pg-';
    var r = new Uint32Array(10);
    root.crypto.getRandomValues(r);
    for (var i = 0; i < r.length; i++) out += abc.charAt(r[i] % abc.length);
    return out;
  }

  // ---------- état de la connexion, pour l'afficher ----------

  // Projecteur : starting, ready, offline, unsupported. Téléphone : no-host, connecting, ready,
  // host-offline, offline, unsupported. Avec le PC : server.
  var status = P2P ? 'starting' : 'server';
  var statusListeners = [];
  function setStatus(s) {
    if (s === status) return;
    status = s;
    for (var i = 0; i < statusListeners.length; i++) statusListeners[i](s);
  }

  var links = null;
  var linkListeners = [];
  function setLinks(l) {
    links = l;
    for (var i = 0; i < linkListeners.length; i++) linkListeners[i](l);
  }

  // ---------- un faux WebSocket ----------

  function Sock() {
    this.readyState = 0;
    this.onopen = null;
    this.onmessage = null;
    this.onclose = null;
  }
  Sock.prototype.send = function () {};
  Sock.prototype.close = function () { this._closed(); };
  Sock.prototype._open = function () {
    if (this.readyState !== 0) return;
    this.readyState = 1;
    if (this.onopen) this.onopen();
  };
  Sock.prototype._recv = function (d) {
    if (this.readyState === 1 && this.onmessage) this.onmessage({ data: d });
  };
  Sock.prototype._closed = function () {
    if (this.readyState === 3) return;
    this.readyState = 3;
    if (this.onclose) this.onclose();
  };

  function PeerCtor() {
    return (root.peerjs && root.peerjs.Peer) || root.Peer || null;
  }
  function webrtcOk() {
    return !!(PeerCtor() && root.RTCPeerConnection);
  }

  // ---------- sans PC, côté projecteur : le serveur tourne dans la page ----------

  // Profils dans le navigateur, plus les profils d'exemple livrés avec l'app (examples.js).
  var localStore = {
    list: function () {
      var names = {};
      var ex = root.EXAMPLE_PROFILES || {};
      for (var k in ex) names[k] = true;
      try {
        for (var i = 0; i < root.localStorage.length; i++) {
          var key = root.localStorage.key(i);
          if (key && key.indexOf(PROFILE_PREFIX) === 0) names[key.slice(PROFILE_PREFIX.length)] = true;
        }
      } catch (e) { /* pas de stockage */ }
      return Object.keys(names);
    },
    read: function (name) {
      var raw = lsGet(PROFILE_PREFIX + name);
      if (raw) {
        try { return JSON.parse(raw); } catch (e) { /* abîmé : on prend l'exemple s'il y en a un */ }
      }
      var ex = root.EXAMPLE_PROFILES && root.EXAMPLE_PROFILES[name];
      return ex ? JSON.parse(JSON.stringify(ex)) : null;
    },
    write: function (name, data) { lsSet(PROFILE_PREFIX + name, JSON.stringify(data)); },
    readLast: function () { return lsGet(LAST_KEY); },
    writeLast: function (name) { lsSet(LAST_KEY, name); },
    readSettings: function () {
      var raw = lsGet(SETTINGS_KEY);
      if (!raw) return null;
      try { return JSON.parse(raw); } catch (e) { return null; }
    },
    writeSettings: function (data) { lsSet(SETTINGS_KEY, JSON.stringify(data)); }
  };

  var host = null;
  var peer = null;
  var peerId = null;
  var idRetries = 0;

  function baseUrl() {
    return root.location.origin + root.location.pathname.replace(/[^\/]*$/, '');
  }

  function p2pLinks() {
    var b = baseUrl();
    setLinks({
      remote: b + 'remote.html#p=' + peerId,
      pad: b + 'manette.html#p=' + peerId,
      label: (b + 'remote.html').replace(/^https?:\/\//, '')
    });
  }

  function startHost() {
    if (host) return host;
    host = root.HOSTCORE.create({
      storage: localStore,
      version: CFG.version || 'p2p',
      log: function (msg) { if (root.console) root.console.warn(msg); }
    });
    // La page se ferme : les derniers réglages sont enregistrés tout de suite, et l'identifiant est
    // libéré pour que la page rechargée le retrouve aussitôt.
    root.addEventListener('pagehide', function () {
      host.flush();
      if (peer) {
        try { peer.destroy(); } catch (e) { /* déjà fermé */ }
      }
    });
    // Comme sur le PC : les manettes muettes (téléphone en veille, page rechargée sans que WebRTC
    // ait vu la connexion se fermer) quittent la partie au lieu de rester des joueurs fantômes.
    setInterval(function () { host.tick(); }, 1500);
    peerId = lsGet(ID_KEY);
    if (!peerId) {
      peerId = newId();
      lsSet(ID_KEY, peerId);
    }
    p2pLinks();
    if (!webrtcOk()) setStatus('unsupported');
    else makePeer();
    return host;
  }

  function makePeer() {
    var P = PeerCtor();
    var p = new P(peerId, PEER_OPTS);
    peer = p;
    if (status !== 'ready') setStatus('starting');
    p.on('open', function () {
      idRetries = 0;
      setStatus('ready');
    });
    p.on('connection', attach);
    p.on('disconnected', function () {
      if (p !== peer || p.destroyed) return;
      setStatus('offline');
      setTimeout(function () {
        if (p === peer && !p.destroyed && p.disconnected) p.reconnect();
      }, 3000);
    });
    p.on('error', function (err) {
      if (p !== peer) return;
      var type = err && err.type;
      if (type === 'peer-unavailable') return;
      if (type === 'browser-incompatible') {
        setStatus('unsupported');
        return;
      }
      if (type === 'unavailable-id') {
        // L'identifiant est encore réservé (page rechargée à l'instant) : on réessaie, puis on en
        // prend un nouveau (le QR code change alors).
        idRetries++;
        if (idRetries > 4) {
          idRetries = 0;
          peerId = newId();
          lsSet(ID_KEY, peerId);
          p2pLinks();
        }
      }
      setStatus('offline');
      peer = null;
      try { p.destroy(); } catch (e) { /* déjà fermé */ }
      setTimeout(makePeer, type === 'unavailable-id' ? 2500 : 5000);
    });
  }

  // Un téléphone qui se connecte devient un client du serveur de la page.
  function attach(conn) {
    var client = {
      readyState: 0,
      send: function (d) {
        if (client.readyState === 1 && conn.open) {
          try { conn.send(d); } catch (e) { /* canal fermé */ }
        }
      }
    };
    function gone() {
      if (client.readyState === 3) return;
      var wasOpen = client.readyState === 1;
      client.readyState = 3;
      if (wasOpen) host.disconnect(client);
    }
    conn.on('open', function () {
      client.readyState = 1;
      host.connect(client);
    });
    conn.on('data', function (d) {
      if (client.readyState === 1) host.message(client, typeof d === 'string' ? d : String(d));
    });
    conn.on('close', gone);
    conn.on('error', gone);
  }

  // L'écran du projecteur parle au serveur de sa propre page.
  function localSocket() {
    startHost();
    var s = new Sock();
    var client = {
      readyState: 1,
      send: function (d) { setTimeout(function () { s._recv(d); }, 0); }
    };
    s.send = function (d) { if (s.readyState === 1) host.message(client, d); };
    s.close = function () {
      client.readyState = 3;
      host.disconnect(client);
      s._closed();
    };
    host.connect(client);
    setTimeout(function () { s._open(); }, 0);
    return s;
  }

  // ---------- sans PC, côté téléphone ----------

  var cpeer = null;
  var cpeerReady = false;
  var waiting = [];
  var pending = [];

  // Projecteur à rejoindre : celui du QR code (#p=…), sinon le dernier rejoint.
  function hostId() {
    var m = /(?:^#|&)p=([A-Za-z0-9_-]{3,64})/.exec(root.location.hash || '');
    if (m) {
      lsSet(HOST_KEY, m[1]);
      return m[1];
    }
    return lsGet(HOST_KEY);
  }

  function flushWaiting(ok) {
    var list = waiting;
    waiting = [];
    for (var i = 0; i < list.length; i++) list[i](ok);
  }

  function withClientPeer(cb) {
    if (cpeer && !cpeer.destroyed && cpeerReady && !cpeer.disconnected) {
      cb(true);
      return;
    }
    waiting.push(cb);
    if (cpeer && !cpeer.destroyed) {
      if (cpeerReady && cpeer.disconnected) {
        cpeerReady = false;
        cpeer.reconnect();
      }
      return;
    }
    if (!webrtcOk()) {
      setStatus('unsupported');
      flushWaiting(false);
      return;
    }
    var P = PeerCtor();
    var p = new P(PEER_OPTS);
    cpeer = p;
    cpeerReady = false;
    p.on('open', function () {
      cpeerReady = true;
      flushWaiting(true);
    });
    p.on('disconnected', function () { cpeerReady = false; });
    p.on('error', function (err) {
      var type = err && err.type;
      if (type === 'peer-unavailable') {
        // Le projecteur n'est pas en ligne (page fermée, ou autre identifiant).
        setStatus('host-offline');
        var list = pending;
        pending = [];
        for (var i = 0; i < list.length; i++) closeLater(list[i]);
        return;
      }
      setStatus(type === 'browser-incompatible' ? 'unsupported' : 'offline');
      if (p === cpeer) cpeer = null;
      cpeerReady = false;
      try { p.destroy(); } catch (e) { /* déjà fermé */ }
      flushWaiting(false);
    });
  }

  function closeLater(s) {
    setTimeout(function () { s._closed(); }, 2500);
  }

  function dropPending(s) {
    var i = pending.indexOf(s);
    if (i >= 0) pending.splice(i, 1);
  }

  function remoteSocket() {
    var s = new Sock();
    var target = hostId();
    if (!target) {
      setStatus('no-host');
      closeLater(s);
      return s;
    }
    if (status !== 'ready') setStatus('connecting');
    withClientPeer(function (ok) {
      if (!ok || s.readyState !== 0) {
        closeLater(s);
        return;
      }
      var conn;
      try {
        conn = cpeer.connect(target, { reliable: true });
      } catch (e) {
        closeLater(s);
        return;
      }
      pending.push(s);
      var timer = setTimeout(function () {
        if (s.readyState !== 0) return;
        setStatus('host-offline');
        try { conn.close(); } catch (e) { /* déjà fermé */ }
        dropPending(s);
        s._closed();
      }, 12000);
      function end() {
        clearTimeout(timer);
        dropPending(s);
        if (s.readyState === 1) setStatus('connecting');
        s._closed();
      }
      conn.on('open', function () {
        clearTimeout(timer);
        dropPending(s);
        setStatus('ready');
        s._open();
      });
      conn.on('data', function (d) { s._recv(typeof d === 'string' ? d : String(d)); });
      conn.on('close', end);
      conn.on('error', end);
      s.send = function (d) {
        if (s.readyState === 1 && conn.open) {
          try { conn.send(d); } catch (e) { /* canal fermé */ }
        }
      };
      s.close = function () {
        try { conn.close(); } catch (e) { /* déjà fermé */ }
        end();
      };
    });
    return s;
  }

  // ---------- avec le PC ----------

  function serverLinks() {
    function show(h) {
      setLinks({ remote: 'http://' + h + '/remote', pad: 'http://' + h + '/manette', label: 'http://' + h + '/remote' });
    }
    var local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(root.location.hostname);
    if (!local) {
      // La page est déjà ouverte par l'adresse réseau : le téléphone utilise la même.
      show(root.location.host);
      return;
    }
    var xhr = new XMLHttpRequest();
    xhr.open('GET', '/info');
    xhr.onload = function () {
      try { show(JSON.parse(xhr.responseText).host); } catch (err) { show(root.location.host); }
    };
    xhr.onerror = function () { show(root.location.host); };
    xhr.send();
  }

  // ---------- ce que les pages utilisent ----------

  var NET = {
    p2p: P2P,
    // role : 'projector', 'remote' ou 'pad'.
    socket: function (role) {
      if (!P2P) return new WebSocket((root.location.protocol === 'https:' ? 'wss://' : 'ws://') + root.location.host);
      return role === 'projector' ? localSocket() : remoteSocket();
    },
    status: function () { return status; },
    onStatus: function (fn) { statusListeners.push(fn); },
    // Liens à mettre dans les QR codes du projecteur (télécommande et manette).
    onLinks: function (fn) {
      linkListeners.push(fn);
      if (links) fn(links);
      else if (!P2P && linkListeners.length === 1) serverLinks();
    },
    // Lien vers une autre page depuis un téléphone ('remote' ou 'manette').
    pageUrl: function (page) {
      if (!P2P) return page === 'manette' ? 'manette' : 'remote';
      var id = hostId();
      return page + '.html' + (id ? '#p=' + id : '');
    },
    // Ce qui empêche la connexion, en une phrase, ou '' si tout va bien.
    problem: function (role) {
      if (!P2P) return '';
      if (role === 'projector') {
        if (status === 'starting') return 'Connexion à internet pour le téléphone…';
        if (status === 'offline') return 'Pas de connexion à internet : le téléphone ne peut pas se relier.';
        if (status === 'unsupported') return 'Ce navigateur ne sait pas se relier au téléphone (WebRTC).';
        return '';
      }
      if (status === 'no-host') return 'Scanne le QR code affiché par le projecteur pour te connecter.';
      if (status === 'host-offline') return 'Projecteur introuvable : ouvre la page du projecteur, puis rescanne son QR code si besoin.';
      if (status === 'offline') return 'Pas de connexion à internet.';
      if (status === 'unsupported') return 'Ce navigateur ne sait pas se relier au projecteur (WebRTC).';
      return '';
    },
    // Image d'un QR code (SVG en data URL), dessinée dans le navigateur.
    qrDataUrl: function (text) {
      var q = root.qrcode(0, 'M');
      q.addData(text);
      q.make();
      var svg = q.createSvgTag({ cellSize: 8, margin: 2, scalable: true });
      return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    }
  };

  root.NET = NET;
})(this);
