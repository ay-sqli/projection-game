// Recherche du PC qui fait tourner le serveur de projection (npm start) sur le réseau local.
// Le serveur répond sur /info avec { app: 'projection-game' }, ce qui permet de le reconnaître.

export const DEFAULT_PORT = 3000;

const PROBE_TIMEOUT_MS = 1500;
const SCAN_TIMEOUT_MS = 1200;
const SCAN_PARALLEL = 48;

// Accepte « 192.168.1.20 », « 192.168.1.20:3000 » ou une adresse collée avec http://.
// Renvoie « ip:port », ou null si l'adresse n'est pas valable.
export function normalizeHost(input: string): string | null {
  const s = input.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
  const m = /^(\d{1,3}(?:\.\d{1,3}){3})(?::(\d{1,5}))?$/.exec(s);
  if (!m) return null;
  if (m[1].split('.').some((n) => Number(n) > 255)) return null;
  const port = m[2] ? Number(m[2]) : DEFAULT_PORT;
  if (port < 1 || port > 65535) return null;
  return m[1] + ':' + port;
}

export function portOf(host: string): number {
  return Number(host.split(':')[1]) || DEFAULT_PORT;
}

// Vrai si un serveur de projection répond à cette adresse.
export async function probe(host: string, timeoutMs = PROBE_TIMEOUT_MS): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch('http://' + host + '/info', { signal: controller.signal });
    if (!res.ok) return false;
    const data = await res.json();
    return !!data && data.app === 'projection-game';
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

// Essaie toutes les adresses du réseau du projecteur (les 254 voisines de son adresse).
export async function scanSubnet(
  ownIp: string,
  port: number,
  onProgress: (done: number, total: number) => void,
  isCancelled: () => boolean
): Promise<string | null> {
  const parts = ownIp.split('.');
  if (parts.length !== 4) return null;
  const prefix = parts.slice(0, 3).join('.') + '.';
  const candidates: string[] = [];
  for (let i = 1; i <= 254; i++) candidates.push(prefix + i + ':' + port);

  let next = 0;
  let done = 0;
  let found: string | null = null;
  const worker = async () => {
    while (!found && !isCancelled() && next < candidates.length) {
      const host = candidates[next++];
      if ((await probe(host, SCAN_TIMEOUT_MS)) && !found) found = host;
      done++;
      onProgress(done, candidates.length);
    }
  };
  await Promise.all(Array.from({ length: SCAN_PARALLEL }, worker));
  return found;
}
