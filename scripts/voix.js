'use strict';

// La voix off du présentateur, faite avec la synthèse vocale de Gemini (Google AI Studio), rangée dans
// public/voix/ (un MP3 par phrase, et voix.json que le jeu lit au démarrage). Deux façons :
//
// Sans clé, dans le navigateur (aistudio.google.com/generate-speech) :
//   npm run voix -- --textes      écrit voix-a-generer.md : les phrases en quelques lots à coller
//   npm run voix -- --importer    prend les sons téléchargés (dossier Téléchargements, ou un autre dossier
//                                 donné après --importer), les découpe sur les silences et les range
// Chaque lot a un nombre de phrases différent : on reconnaît le lot d'un fichier à son nombre de
// passages, sans avoir à le renommer. Un fichier nommé comme une phrase (partez.wav) va à cette phrase :
// c'est le plus sûr, car le modèle laisse souvent des pauses courtes entre deux lignes d'un même lot.
//
// Avec une clé (variable GEMINI_API_KEY) :
//   npm run voix                  génère les phrases nouvelles ou modifiées
//   npm run voix -- --liste       montre les phrases
//   npm run voix -- --tout        régénère tout (par exemple après avoir changé de voix)
//   npm run voix -- --seulement partez,fin
//
// La clé vient de la variable d'environnement GEMINI_API_KEY (https://aistudio.google.com/apikey) ;
// elle n'est jamais écrite dans un fichier ni affichée. GEMINI_VOICE choisit la voix (Puck par défaut,
// voir la liste des voix d'AI Studio), GEMINI_TTS_MODEL force un modèle précis.
// Pour économiser le quota, plusieurs phrases sont lues d'un coup, puis découpées sur les silences
// (avec ffmpeg) ; si le découpage ne tombe pas juste, ces phrases sont refaites une par une.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');

const OUT = path.join(__dirname, '..', 'public', 'voix');
const MANIFEST = path.join(OUT, 'voix.json');
const API = 'https://generativelanguage.googleapis.com/v1beta';
const RATE = 24000; // le son rendu par Gemini : PCM 16 bits mono à 24 kHz
const BATCH = 8;
const STYLE = 'Lis en français, avec la voix enjouée et chaleureuse d\'un présentateur de salle d\'arcade qui s\'adresse à des enfants et à leurs parents.';
const PAUSE = 'Lis chaque ligne ci-dessous, dans l\'ordre, sans rien ajouter, et laisse un long silence de deux secondes entre deux lignes.';
const AUDIO = /\.(wav|mp3|ogg|oga|m4a|aac|webm|flac)$/i;

// Les phrases : leur nom (celui que le jeu demande) et le texte dit. Les chiffres sont écrits en
// lettres pour être bien prononcés.
function lines() {
  const MODES = require('../public/modes.js');
  const list = {
    bienvenue: 'Bienvenue dans la salle de jeux ! Choisis ton jeu !',
    partez: 'Prêts ? Partez !',
    dix_secondes: 'Plus que dix secondes !',
    nouveau_joueur: 'Un nouveau joueur arrive !',
    gagne_j1: 'Le joueur un gagne !',
    gagne_j2: 'Le joueur deux gagne !',
    gagne_j3: 'Le joueur trois gagne !',
    gagne_j4: 'Le joueur quatre gagne !',
    gagne_robot: 'Le robot gagne ! Ce sera pour la prochaine fois !',
    gagne_equipe: 'Bravo, toute l\'équipe a gagné !',
    bravo: 'Bravo !',
    fin: 'Fin de la partie !',
    niveau_suivant: 'Niveau suivant ! Prêts ? Partez !',
    niveau_reussi: 'Niveau réussi ! Bravo !',
    perdu: 'Oh non, perdu ! On réessaie ?'
  };
  // Le nom de chaque petit jeu, annoncé pendant son explication.
  MODES.ARCADE_ORDER.forEach((id) => {
    const info = MODES.ARCADE[id];
    if (info && info.label) list['jeu_' + id] = info.label + ' !';
  });
  return list;
}

function readManifest() {
  try { return JSON.parse(fs.readFileSync(MANIFEST, 'utf8')); } catch (e) { return {}; }
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(url, key, body) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, {
      method: body ? 'POST' : 'GET',
      headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined
    });
    if (res.ok) return res.json();
    const txt = await res.text();
    // Trop de demandes d'un coup : on attend le temps indiqué, puis on réessaie.
    if ((res.status === 429 || res.status >= 500) && attempt < 6) {
      const m = txt.match(/"retryDelay":\s*"(\d+(?:\.\d+)?)s"/);
      const s = m ? Math.ceil(Number(m[1])) + 1 : 20 * (attempt + 1);
      console.log(`  (Gemini demande d'attendre ${s} s…)`);
      await wait(s * 1000);
      continue;
    }
    let msg = txt;
    try { msg = JSON.parse(txt).error.message; } catch (e) { /* texte brut */ }
    throw new Error(`Gemini a répondu ${res.status} : ${msg}`);
  }
}

// Le modèle de synthèse vocale le plus récent offert à cette clé (un « flash », plus rapide, de préférence).
async function pickModel(key) {
  if (process.env.GEMINI_TTS_MODEL) return process.env.GEMINI_TTS_MODEL;
  try {
    const data = await call(`${API}/models?pageSize=1000`, key);
    const tts = (data.models || []).map((m) => m.name.replace(/^models\//, '')).filter((n) => /tts/i.test(n));
    tts.sort((a, b) => (/flash/.test(b) - /flash/.test(a)) || b.localeCompare(a, 'en', { numeric: true }));
    if (tts.length) return tts[0];
  } catch (e) {
    if (/40[13]/.test(e.message)) throw e;
  }
  return 'gemini-2.5-flash-preview-tts';
}

async function speak(key, model, voice, prompt) {
  const data = await call(`${API}/models/${model}:generateContent`, key, {
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } }
    }
  });
  const part = (((data.candidates || [])[0] || {}).content || {}).parts || [];
  const audio = part.find((p) => p.inlineData && p.inlineData.data);
  if (!audio) throw new Error('Gemini n\'a pas rendu de son pour : ' + prompt.slice(0, 80));
  return Buffer.from(audio.inlineData.data, 'base64');
}

function ffmpeg(args) {
  return spawnSync('ffmpeg', ['-hide_banner', '-nostdin', '-y'].concat(args), { encoding: 'utf8' });
}

// Les passages parlés d'un enregistrement : ce qu'il y a entre les silences d'au moins 0,8 s.
function speechParts(pcmFile, total, noise, gap) {
  const r = ffmpeg(['-f', 's16le', '-ar', String(RATE), '-ac', '1', '-i', pcmFile, '-af', `silencedetect=noise=${noise || -38}dB:d=${gap || 0.8}`, '-f', 'null', '-']);
  const quiet = [];
  let start = null;
  (r.stderr || '').split('\n').forEach((l) => {
    const a = l.match(/silence_start: (-?[\d.]+)/);
    const b = l.match(/silence_end: ([\d.]+)/);
    if (a) start = Math.max(0, Number(a[1]));
    if (b && start !== null) {
      quiet.push([start, Number(b[1])]);
      start = null;
    }
  });
  if (start !== null) quiet.push([start, total]);
  const parts = [];
  let t = 0;
  quiet.forEach(([a, b]) => {
    if (a - t > 0.25) parts.push([t, a]);
    t = b;
  });
  if (total - t > 0.25) parts.push([t, total]);
  return parts;
}

// Un MP3 propre : un peu de marge, les silences du bord coupés, un volume égal d'une phrase à l'autre.
function writeMp3(pcmFile, from, to, outFile) {
  const a = Math.max(0, from - 0.12);
  const r = ffmpeg(['-f', 's16le', '-ar', String(RATE), '-ac', '1', '-ss', a.toFixed(3), '-to', (to + 0.15).toFixed(3), '-i', pcmFile,
    '-af', 'silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,apad=pad_dur=0.08,loudnorm=I=-15:TP=-1.5:LRA=11',
    '-ar', '44100', '-ac', '1', '-b:a', '64k', outFile]);
  if (r.status !== 0) throw new Error('ffmpeg : ' + (r.stderr || '').split('\n').slice(-4).join(' '));
}

// Les lots à coller dans AI Studio : des tailles toutes différentes (7, 8, 9…), pour reconnaître un
// fichier téléchargé à son nombre de passages.
function batches(names) {
  const out = [];
  let i = 0;
  let k = 7;
  while (i < names.length) {
    const rest = names.length - i;
    if (rest <= k || out.some((b) => b.length === rest)) {
      if (out.some((b) => b.length === rest)) out[out.length - 1] = out[out.length - 1].concat(names.slice(i));
      else out.push(names.slice(i));
      break;
    }
    out.push(names.slice(i, i + k));
    i += k;
    k++;
  }
  return out;
}

function writeGuide(all) {
  const groups = batches(Object.keys(all));
  const file = path.join(__dirname, '..', 'voix-a-generer.md');
  let md = '# Voix off à générer dans Google AI Studio\n\n' +
    '1. Ouvre https://aistudio.google.com/generate-speech (connecte-toi avec ton compte Google).\n' +
    '2. Choisis un seul locuteur (« Single-speaker audio ») et la voix **Puck** (ou une autre que tu aimes, la même pour tous les lots).\n' +
    `3. Pour chacun des ${groups.length} lots ci-dessous : copie tout le bloc gris, colle-le comme texte, lance la génération, ` +
    'écoute, puis télécharge le son dans ton dossier Téléchargements. Pas besoin de renommer les fichiers.\n' +
    '4. Si une phrase est ratée ou qu\'il manque un silence entre deux lignes, régénère le lot et retélécharge-le : le plus récent gagne.\n' +
    '5. Quand tous les lots sont téléchargés, dis-le à Claude (il lance `npm run voix -- --importer`).\n';
  groups.forEach((g, k) => {
    md += `\n## Lot ${k + 1} (${g.length} phrases)\n\n\`\`\`text\n${STYLE} ${PAUSE}\n\n${g.map((n) => all[n]).join('\n')}\n\`\`\`\n`;
  });
  fs.writeFileSync(file, md);
  return { file, groups };
}

// Un son téléchargé, quel que soit son format, en PCM 16 bits mono à 24 kHz.
function decode(file) {
  const out = path.join(os.tmpdir(), 'voix-' + process.pid + '-' + Math.random().toString(36).slice(2) + '.pcm');
  const r = ffmpeg(['-i', file, '-f', 's16le', '-ar', String(RATE), '-ac', '1', out]);
  if (r.status !== 0) throw new Error('ffmpeg ne lit pas ' + file);
  return out;
}

// Le meilleur découpage d'un fichier en l'un des lots restants : même nombre de passages, et des
// durées qui suivent la longueur des phrases (une longue phrase dure plus longtemps qu'un « Bravo ! »).
function matchBatch(pcm, total, groups, done, all) {
  let best = null;
  const seen = new Set();
  [1.2, 1.0, 0.8, 0.65, 0.5, 0.4].forEach((gap) => {
    [-38, -42, -34, -46, -30].forEach((noise) => {
      const parts = speechParts(pcm, total, noise, gap);
      seen.add(parts.length);
      groups.forEach((g, gi) => {
        if (done[gi] || g.length !== parts.length) return;
        const want = g.map((n) => all[n].replace(/[^\p{L}\p{N}]/gu, '').length + 4);
        const got = parts.map(([a, b]) => b - a);
        const ratios = got.map((d, k) => Math.log(d / want[k]));
        const mid = ratios.slice().sort((x, y) => x - y)[Math.floor(ratios.length / 2)];
        const score = ratios.reduce((sum, r) => sum + (r - mid) * (r - mid), 0) / ratios.length;
        if (!best || score < best.score) best = { gi, parts, score };
      });
    });
  });
  return best || { seen: [...seen].sort((a, b) => a - b) };
}

function importFrom(dir, all, manifest) {
  const groups = batches(Object.keys(all));
  const files = fs.readdirSync(dir).filter((f) => AUDIO.test(f)).map((f) => {
    const p = path.join(dir, f);
    return { f, p, t: fs.statSync(p).mtimeMs };
  }).filter((x) => Date.now() - x.t < 24 * 3600 * 1000).sort((a, b) => b.t - a.t); // les plus récents d'abord
  if (!files.length) {
    console.error('Aucun son de moins de 24 h dans ' + dir + '.');
    process.exit(1);
  }
  const done = groups.map(() => false);
  const named = new Set();
  const save = (n, pcm, from, to) => {
    const file = n + '.mp3';
    writeMp3(pcm, from, to, path.join(OUT, file));
    manifest[n] = { file, text: all[n], voice: 'AI Studio' };
  };
  files.forEach((x) => {
    const pcm = decode(x.p);
    try {
      const total = fs.statSync(pcm).size / 2 / RATE;
      const n = path.basename(x.f, path.extname(x.f));
      if (all[n]) {
        // Un fichier qui porte le nom d'une phrase.
        if (named.has(n)) return;
        named.add(n);
        save(n, pcm, 0, total);
        console.log('  ✓ ' + n.padEnd(16) + '← ' + x.f);
        return;
      }
      if (done.every(Boolean)) return;
      const m = matchBatch(pcm, total, groups, done, all);
      if (m.parts) {
        done[m.gi] = true;
        groups[m.gi].forEach((name, k) => save(name, pcm, m.parts[k][0], m.parts[k][1]));
        console.log(`  ✓ lot ${m.gi + 1} (${groups[m.gi].length} phrases) ← ${x.f}`);
      } else {
        console.log(`  ? ${x.f} : ${m.seen.join(' ou ')} passages, ça ne correspond à aucun lot restant (silences trop courts ?)`);
      }
    } finally {
      fs.unlinkSync(pcm);
    }
  });
  fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n');
  const left = Object.keys(all).filter((n) => !manifest[n]);
  console.log(`\n${Object.keys(manifest).length} phrases sur ${Object.keys(all).length} dans public/voix/.` +
    (left.length ? ` Encore sans voix : ${left.join(', ')}.` : ' Toutes les phrases ont leur voix.'));
}

function tmpPcm(buf) {
  const f = path.join(os.tmpdir(), 'voix-' + process.pid + '-' + Math.random().toString(36).slice(2) + '.pcm');
  fs.writeFileSync(f, buf);
  return f;
}

async function main() {
  const args = process.argv.slice(2);
  const all = lines();
  const names = Object.keys(all);
  if (args.includes('--liste')) {
    names.forEach((n) => console.log(n.padEnd(16), all[n]));
    console.log(`\n${names.length} phrases.`);
    return;
  }
  if (args.includes('--textes')) {
    const g = writeGuide(all);
    console.log(`${g.groups.length} lots (${g.groups.map((x) => x.length).join(', ')} phrases) écrits dans ${g.file}`);
    return;
  }
  if (args.includes('--importer')) {
    try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); } catch (e) {
      console.error('ffmpeg est introuvable : installe-le (winget install Gyan.FFmpeg) puis relance.');
      process.exit(1);
    }
    const next = args[args.indexOf('--importer') + 1];
    const dir = next && !next.startsWith('--') ? next : path.join(os.homedir(), 'Downloads');
    fs.mkdirSync(OUT, { recursive: true });
    importFrom(dir, all, readManifest());
    return;
  }
  const key = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (!key) {
    console.error('Il manque la clé : mets-la dans la variable GEMINI_API_KEY (voir https://aistudio.google.com/apikey).');
    process.exit(1);
  }
  try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); } catch (e) {
    console.error('ffmpeg est introuvable : installe-le (winget install Gyan.FFmpeg) puis relance.');
    process.exit(1);
  }
  fs.mkdirSync(OUT, { recursive: true });
  const voice = process.env.GEMINI_VOICE || 'Puck';
  const only = (args[args.indexOf('--seulement') + 1] || '').split(',').filter(Boolean);
  const manifest = readManifest();
  const todo = names.filter((n) => {
    if (args.includes('--seulement')) return only.includes(n);
    const m = manifest[n];
    return args.includes('--tout') || !m || m.text !== all[n] || m.voice !== voice || !fs.existsSync(path.join(OUT, m.file));
  });
  // Les phrases qui ne sont plus utilisées s'en vont.
  Object.keys(manifest).forEach((n) => {
    if (all[n]) return;
    try { fs.unlinkSync(path.join(OUT, manifest[n].file)); } catch (e) { /* déjà partie */ }
    delete manifest[n];
  });
  if (!todo.length) {
    console.log('Toutes les phrases sont déjà là.');
    fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n');
    return;
  }
  const model = await pickModel(key);
  console.log(`Modèle ${model}, voix ${voice} : ${todo.length} phrase(s) à générer.`);
  const save = (n, pcmFile, from, to) => {
    const file = n + '.mp3';
    writeMp3(pcmFile, from, to, path.join(OUT, file));
    manifest[n] = { file, text: all[n], voice };
    fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n');
    console.log('  ✓ ' + n.padEnd(16) + all[n]);
  };
  const one = async (n) => {
    const pcm = tmpPcm(await speak(key, model, voice, `${STYLE}\n\n${all[n]}`));
    try {
      save(n, pcm, 0, fs.statSync(pcm).size / 2 / RATE);
    } finally {
      fs.unlinkSync(pcm);
    }
  };
  for (let i = 0; i < todo.length; i += BATCH) {
    const group = todo.slice(i, i + BATCH);
    if (group.length === 1) {
      await one(group[0]);
      continue;
    }
    const prompt = `${STYLE} ${PAUSE}\n\n` +
      group.map((n) => all[n]).join('\n');
    const pcm = tmpPcm(await speak(key, model, voice, prompt));
    try {
      const parts = speechParts(pcm, fs.statSync(pcm).size / 2 / RATE);
      if (parts.length === group.length) {
        group.forEach((n, k) => save(n, pcm, parts[k][0], parts[k][1]));
        continue;
      }
      console.log(`  (découpage : ${parts.length} passages pour ${group.length} phrases, je les refais une par une)`);
    } finally {
      fs.unlinkSync(pcm);
    }
    for (const n of group) await one(n);
  }
  console.log(`\nFini : ${Object.keys(manifest).length} phrases dans public/voix/.`);
}

if (require.main === module) {
  main().catch((e) => {
    console.error('\n' + e.message);
    process.exit(1);
  });
}

module.exports = { lines, batches };
