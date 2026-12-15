'use strict';

// Serveur du PC : il sert les pages et relie l'écran du projecteur, les télécommandes et les
// manettes par WebSocket. Toute la logique (état du calage, profils, jeu) est dans public/host/core.js,
// le même code que la page du projecteur fait tourner elle-même quand on l'ouvre sans PC (GitHub Pages).

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { WebSocketServer } = require('ws');
const QRCode = require('qrcode');
const HOSTCORE = require('./public/host/core.js');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const PROFILE_DIR = path.join(__dirname, 'profiles');
const LAST_FILE = path.join(PROFILE_DIR, '.last');
// Réglages généraux (son, sous-titres, flashs) : les mêmes pour tous les profils.
const SETTINGS_FILE = path.join(PROFILE_DIR, '.reglages');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.woff2': 'font/woff2'
};

// ---------- profils dans des fichiers ----------

const profileFile = (name) => path.join(PROFILE_DIR, name + '.json');
const storage = {
  list: () => {
    try {
      return fs.readdirSync(PROFILE_DIR).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
    } catch {
      return [];
    }
  },
  read: (name) => {
    try {
      return JSON.parse(fs.readFileSync(profileFile(name), 'utf8'));
    } catch {
      return null;
    }
  },
  write: (name, data) => {
    fs.mkdirSync(PROFILE_DIR, { recursive: true });
    fs.writeFileSync(profileFile(name), JSON.stringify(data, null, 2));
  },
  readLast: () => {
    try {
      return fs.readFileSync(LAST_FILE, 'utf8');
    } catch {
      return null;
    }
  },
  writeLast: (name) => {
    fs.mkdirSync(PROFILE_DIR, { recursive: true });
    fs.writeFileSync(LAST_FILE, name);
  },
  readSettings: () => {
    try {
      return JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
    } catch {
      return null;
    }
  },
  writeSettings: (data) => {
    fs.mkdirSync(PROFILE_DIR, { recursive: true });
    fs.writeFileSync(SETTINGS_FILE, JSON.stringify(data, null, 2));
  }
};

// Version du code des pages : elle change dès qu'un fichier de public/ est modifié. Les pages
// ouvertes (projecteur, télécommande, manette) se rechargent alors d'elles-mêmes.
const CODE_EXT = new Set(['.js', '.html', '.css', '.json']);
function codeVersion() {
  let sum = 0;
  let count = 0;
  const walk = (dir) => {
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (CODE_EXT.has(path.extname(e.name))) {
        try {
          const st = fs.statSync(p);
          sum = (sum * 31 + Math.round(st.mtimeMs) + st.size) % 2147483647;
          count++;
        } catch {
          // fichier supprimé entre-temps
        }
      }
    }
  };
  walk(PUBLIC_DIR);
  return count + '-' + sum.toString(36);
}
let appVersion = codeVersion();

const host = HOSTCORE.create({ storage, version: appVersion, log: (msg) => console.error(msg) });

// ---------- réseau ----------

// Adresse du PC sur le réseau local, pour que le téléphone puisse s'y connecter.
function lanAddresses() {
  const found = [];
  const ifaces = os.networkInterfaces();
  for (const name of Object.keys(ifaces)) {
    const virtual = /vEthernet|VirtualBox|VMware|WSL|Hyper-V|Loopback|Bluetooth|Docker|Tailscale|ZeroTier/i.test(name);
    for (const a of ifaces[name] || []) {
      if (a.family !== 'IPv4' || a.internal || a.address.startsWith('169.254.')) continue;
      let score = virtual ? 0 : 10;
      if (/wi-?fi|wlan|ethernet/i.test(name)) score += 5;
      if (a.address.startsWith('192.168.')) score += 3;
      else if (a.address.startsWith('10.')) score += 2;
      found.push({ address: a.address, score });
    }
  }
  return found.sort((a, b) => b.score - a.score).map((f) => f.address);
}

const remoteUrl = (host, page) => 'http://' + host + '/' + (page === 'manette' ? 'manette' : 'remote');
const lanHost = () => (lanAddresses()[0] || 'localhost') + ':' + PORT;

const server = http.createServer(async (req, res) => {
  let pathname;
  let query;
  try {
    const url = new URL(req.url, 'http://local');
    pathname = decodeURIComponent(url.pathname);
    query = url.searchParams;
  } catch {
    res.writeHead(400).end();
    return;
  }

  if (pathname === '/info') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ app: 'projection-game', host: lanHost() }));
    return;
  }

  // Avec le PC, les pages passent par ce serveur (WebSocket). Sans PC (GitHub Pages), le fichier
  // public/config.js les fait passer en WebRTC.
  if (pathname === '/config.js') {
    res.writeHead(200, { 'Content-Type': MIME['.js'], 'Cache-Control': 'no-store' });
    res.end("window.APP_CONFIG = { mode: 'server' };\n");
    return;
  }

  if (pathname === '/qr.svg') {
    // "host" vient de la page du projecteur ; on n'accepte qu'une adresse simple.
    const asked = query.get('host') || '';
    const target = /^[A-Za-z0-9.\-:[\]]{1,80}$/.test(asked) ? asked : lanHost();
    try {
      const svg = await QRCode.toString(remoteUrl(target, query.get('page')), { type: 'svg', margin: 1, width: 300 });
      res.writeHead(200, { 'Content-Type': MIME['.svg'], 'Cache-Control': 'no-store' });
      res.end(svg);
    } catch {
      res.writeHead(500).end();
    }
    return;
  }

  if (pathname === '/' || pathname === '/projector.html') pathname = '/index.html';
  else if (pathname === '/remote') pathname = '/remote.html';
  else if (pathname === '/manette') pathname = '/manette.html';

  const file = path.normalize(path.join(PUBLIC_DIR, pathname));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403).end();
    return;
  }
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Introuvable');
      return;
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-store'
    });
    res.end(data);
  });
});

const wss = new WebSocketServer({ server, maxPayload: 64 * 1024 });

wss.on('connection', (ws) => {
  host.connect(ws);
  ws.on('message', (raw) => host.message(ws, raw.toString()));
  ws.on('close', () => host.disconnect(ws));
  ws.on('error', () => {});
});

setInterval(() => {
  const v = codeVersion();
  if (v !== appVersion) {
    appVersion = v;
    console.log('Pages modifiées : les écrans ouverts se rechargent.');
    host.setVersion(v);
    return;
  }
  host.tick();
}, 1500).unref();

server.listen(PORT, () => {
  const addresses = lanAddresses();
  console.log('');
  console.log('Projection prête.');
  console.log('  Écran du projecteur : http://localhost:' + PORT + '/');
  if (addresses.length) {
    console.log('  Depuis le projecteur ou un autre appareil : http://' + addresses[0] + ':' + PORT + '/');
    console.log('  Télécommande (téléphone, même Wi-Fi) : ' + remoteUrl(addresses[0] + ':' + PORT));
    console.log('  Manette du jeu : ' + remoteUrl(addresses[0] + ':' + PORT, 'manette'));
    if (addresses.length > 1) console.log('  Autres adresses de ce PC : ' + addresses.slice(1).join(', '));
  } else {
    console.log('  Aucune adresse réseau trouvée : vérifie que le PC est connecté au Wi-Fi.');
  }
  console.log('  Profil en cours : ' + host.state.profile);
  console.log('');
});

function shutdown() {
  host.flush();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
