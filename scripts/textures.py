# Fabrique les textures et les sprites des petits jeux, dans public/art/.
#
# - Textures sans couture, calculées ici (roches dessinées, bois, métal, béton, bitume, sable,
#   papier peint, reflets d'eau, grain) : elles se répètent sans raccord visible.
# - Sprites découpés dans les planches fournies par l'utilisateur (portes, caisses, monstres,
#   colonnes, coffres, nuages, arbres, explosion).
#
# Usage : python scripts/textures.py <dossier des planches>
# Le dossier doit contenir 4.png (portes), 5.png (ruines), 6.png (monstres), 7.webp (caverne)
# et 8.png (décor de plateforme). Sans dossier, seules les textures calculées sont refaites.
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'public', 'art')
os.makedirs(OUT, exist_ok=True)


# ---------- outils ----------

def noise(S, sigma, seed, aniso=(1.0, 1.0)):
    """Bruit lisse qui se répète (filtre gaussien en mode « wrap »), entre 0 et 1."""
    r = np.random.default_rng(seed).random((S, S))
    n = ndimage.gaussian_filter(r, (sigma * aniso[0], sigma * aniso[1]), mode='wrap')
    n -= n.min()
    return n / (n.max() or 1)


def fbm(S, seed, sigmas=(48, 20, 8, 3), weights=(0.5, 0.25, 0.15, 0.1), aniso=(1.0, 1.0)):
    out = np.zeros((S, S))
    for k, (s, w) in enumerate(zip(sigmas, weights)):
        out += noise(S, s, seed + k * 17, aniso) * w
    out -= out.min()
    return out / (out.max() or 1)


def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    t = t[..., None] if np.ndim(t) == 2 else t
    return np.asarray(a, float) * (1 - t) + np.asarray(b, float) * t


def save(arr, name, down=1):
    a = np.clip(arr, 0, 255).astype(np.uint8)
    im = Image.fromarray(a, 'RGBA' if a.shape[2] == 4 else 'RGB')
    if down > 1:
        im = im.resize((im.width // down, im.height // down), Image.LANCZOS)
    if a.shape[2] == 4 and a[:, :, 3].min() == 255:
        # Texture opaque : en JPEG, bien plus léger pour le projecteur.
        name = name.replace('.png', '.jpg')
        im.convert('RGB').save(os.path.join(OUT, name), quality=86, optimize=True)
    else:
        im.save(os.path.join(OUT, name), optimize=True)
    print('  ', name, im.size)


def grad_wrap(h):
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2
    gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2
    return gx, gy


def poisson(S, n, rng, tries=4000):
    pts = []
    dmin = S / np.sqrt(n) * 0.72
    for _ in range(tries):
        p = rng.random(2) * S
        ok = True
        for q in pts:
            d = np.abs(p - q)
            d = np.minimum(d, S - d)
            if d[0] * d[0] + d[1] * d[1] < dmin * dmin:
                ok = False
                break
        if ok:
            pts.append(p)
            if len(pts) >= n:
                break
    return np.array(pts)


def voronoi(S, pts, warp=0.0, seed=0):
    """Distances au plus proche et au deuxième plus proche point, sur un tore (sans couture)."""
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    if warp:
        xx = xx + (noise(S, S / 14, seed + 1) - 0.5) * 2 * warp
        yy = yy + (noise(S, S / 14, seed + 2) - 0.5) * 2 * warp
    f1 = np.full((S, S), 1e9, np.float32)
    f2 = np.full((S, S), 1e9, np.float32)
    idx = np.zeros((S, S), np.int32)
    for i, (px, py) in enumerate(pts):
        dx = np.abs((xx - px) % S)
        dx = np.minimum(dx, S - dx)
        dy = np.abs((yy - py) % S)
        dy = np.minimum(dy, S - dy)
        d = np.sqrt(dx * dx + dy * dy)
        closer = d < f1
        f2 = np.where(closer, f1, np.minimum(f2, d))
        idx = np.where(closer, i, idx)
        f1 = np.where(closer, d, f1)
    return f1, f2, idx


# ---------- roches dessinées (même style que les planches : pierres cernées de noir) ----------

def poisson_mixed(S, n, rng):
    """De grosses pierres d'abord, puis des petites dans les trous : des tailles variées."""
    big = poisson(S, max(4, n // 4), rng)
    pts = list(big)
    dmin = S / np.sqrt(n) * 0.62
    for _ in range(6000):
        p = rng.random(2) * S
        ok = True
        for j, q in enumerate(pts):
            d = np.abs(p - q)
            d = np.minimum(d, S - d)
            lim = dmin * (1.45 if j < len(big) else 1.0)
            if d[0] * d[0] + d[1] * d[1] < lim * lim:
                ok = False
                break
        if ok:
            pts.append(p)
            if len(pts) >= n:
                break
    return np.array(pts)


def edt_wrap(mask):
    """Distance au bord de la pierre, sur un tore (on calcule sur 3×3 copies)."""
    S = mask.shape[0]
    big = np.tile(mask, (3, 3))
    d = ndimage.distance_transform_edt(big)
    return d[S:2 * S, S:2 * S]


def rock(name, pal, seed, n=46, S=1024, warp=22, gap=5.0, moss=None, frost=False):
    rng = np.random.default_rng(seed)
    pts = poisson_mixed(S, n, rng)
    f1, f2, idx = voronoi(S, pts, warp, seed)
    R = S / np.sqrt(n) * 0.5
    # Les pierres aux coins arrondis : une « ouverture » (érosion puis dilatation par un disque)
    # arrondit les coins des cellules ; puis on mesure la distance au bord de chaque pierre.
    raw = (f2 - f1) / 2 > gap
    rr = int(R * 0.2)
    yy, xx = np.mgrid[-rr:rr + 1, -rr:rr + 1]
    disk = xx * xx + yy * yy <= rr * rr
    pad = np.pad(raw, rr + 2, mode='wrap')
    stone = ndimage.binary_opening(pad, structure=disk)[rr + 2:-rr - 2, rr + 2:-rr - 2]
    edge = np.where(stone, edt_wrap(stone) + gap, gap - edt_wrap(~stone))
    # Le relief : bombé au centre de chaque pierre, plus bas vers les joints.
    h = np.clip((edge - gap) / (R * 0.75), 0, 1)
    h = 1 - (1 - h) ** 2.2
    h = ndimage.gaussian_filter(h, 2.0, mode='wrap')
    gx, gy = grad_wrap(h)
    k = 26.0
    nx, ny, nz = -gx * k, -gy * k, np.ones_like(h)
    ln = np.sqrt(nx * nx + ny * ny + nz * nz)
    L = np.array([-0.55, -0.7, 0.45])
    L = L / np.linalg.norm(L)
    shade = (nx * L[0] + ny * L[1] + nz * L[2]) / ln
    var = rng.uniform(-1, 1, len(pts))[idx]
    blot = fbm(S, seed + 9, (26, 10), (0.7, 0.3))
    shade = shade + var * 0.07 + (blot - 0.5) * 0.18
    # Trois tons, comme une peinture en aplats, puis un reflet.
    dark, base, light, hl = [np.array(c, float) for c in pal['tones']]
    col = np.where((shade < 0.74)[..., None], dark, np.where((shade < 0.9)[..., None], base, light))
    col = np.where((shade > 0.985)[..., None], hl, col)
    tone = 1 + var[..., None] * 0.06
    col = col * tone
    # Mousse sur le haut des pierres, ou givre.
    if moss is not None:
        mz = (ny / ln < -0.25) & (fbm(S, seed + 21, (18, 6), (0.7, 0.3)) > 0.52)
        col = np.where(mz[..., None], mix(col, moss, 0.75), col)
    if frost:
        fz = (ny / ln < -0.3)
        col = np.where(fz[..., None], mix(col, (214, 236, 246), 0.55), col)
    # Joints sombres et contour noir.
    crev = np.array(pal['gap'], float)
    ink = np.array(pal['ink'], float)
    o = smooth(gap - 1.5, gap + 1.5, edge)
    j = smooth(gap * 0.35, gap * 0.35 + 1.5, edge)
    out = mix(mix(crev * 0.7, crev, j), mix(ink, col, smooth(gap + 1.5, gap + 4.5, edge)), o)
    rgba = np.dstack([out, np.full((S, S), 255)])
    save(rgba, name, 2)


# ---------- bois : planches avec veinures, nœuds et clous ----------

def wood(name, pal, seed, S=1024, rows=5):
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    ph = S / rows
    row = (yy // ph).astype(int)
    yin = yy - row * ph
    # Veinures : des lignes ondulées étirées le long des planches.
    warp = fbm(S, seed, (60, 20), (0.7, 0.3), aniso=(0.25, 3.0))
    gr = np.sin((yy + warp * 70 + row * 13) * 0.21) * 0.5 + 0.5
    fine = noise(S, 2.0, seed + 3, aniso=(0.3, 6))
    g = gr * 0.65 + fine * 0.35
    plank_tone = rng.uniform(-1, 1, rows)[row]
    dark, base, light = [np.array(c, float) for c in pal['tones']]
    col = np.where((g < 0.38)[..., None], dark, np.where((g < 0.72)[..., None], base, light))
    col = col * (1 + plank_tone[..., None] * 0.07)
    # Nœuds.
    for _ in range(rows * 2):
        cx, cy = rng.random() * S, rng.random() * S
        rx, ry = 16 + rng.random() * 18, 7 + rng.random() * 6
        dx = (xx - cx + S / 2) % S - S / 2
        dy = (yy - cy + S / 2) % S - S / 2
        d = np.sqrt((dx / rx) ** 2 + (dy / ry) ** 2)
        ring = (np.sin(d * 9) > 0.2) & (d < 1.6)
        col = np.where(((d < 1.0) | ring)[..., None], mix(col, dark * 0.75, 0.75 if True else 0), col)
    # Joints entre les planches (et bouts de planches décalés).
    ink = np.array(pal['ink'], float)
    top_hl = (yin < 5)
    bot_sh = (yin > ph - 9)
    col = np.where(top_hl[..., None], mix(col, light * 1.12, 0.6), col)
    col = np.where(bot_sh[..., None], col * 0.72, col)
    seam = (yin < 2.5) | (yin > ph - 2.5)
    col = np.where(seam[..., None], ink, col)
    draw = Image.fromarray(np.clip(col, 0, 255).astype(np.uint8), 'RGB')
    dr = ImageDraw.Draw(draw)
    for r in range(rows):
        y0 = r * ph
        offs = rng.random() * S
        for k in range(2):
            x = (offs + k * S / 2) % S
            for xo in (x, x - S, x + S):
                dr.rectangle([xo - 2, y0, xo + 2, y0 + ph], fill=tuple(int(v) for v in ink))
                dr.line([xo + 3, y0 + 3, xo + 3, y0 + ph - 3], fill=tuple(int(v) for v in light), width=2)
                for ny_ in (y0 + ph * 0.28, y0 + ph * 0.72):
                    for nx_ in (xo - 14, xo + 14):
                        dr.ellipse([nx_ - 6, ny_ - 6, nx_ + 6, ny_ + 6], fill=tuple(int(v) for v in ink))
                        dr.ellipse([nx_ - 4, ny_ - 5, nx_ + 3, ny_ + 2], fill=(150, 150, 160))
                        dr.ellipse([nx_ - 3, ny_ - 4, nx_ - 1, ny_ - 2], fill=(230, 230, 235))
    a = np.array(draw).astype(float)
    save(np.dstack([a, np.full((S, S), 255)]), name, 2)


# ---------- métal : plaques rivetées, brossées ----------

def metal(name, seed, S=1024):
    rng = np.random.default_rng(seed)
    brush = noise(S, 1.5, seed, aniso=(0.2, 8)) * 0.6 + fbm(S, seed + 4, (80, 30), (0.6, 0.4)) * 0.4
    base = mix((92, 102, 118), (150, 160, 176), brush)
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    P = S / 2
    px, py = xx % P, yy % P
    # Chaque plaque : plus claire en haut à gauche, plus sombre en bas à droite.
    lit = 1 + (0.5 - (px + py) / (2 * P)) * 0.22
    col = base * lit[..., None]
    rim = (px < 6) | (py < 6)
    col = np.where(rim[..., None], col * 1.25, col)
    rim2 = (px > P - 7) | (py > P - 7)
    col = np.where(rim2[..., None], col * 0.6, col)
    seam = (px < 2) | (py < 2)
    col = np.where(seam[..., None], (20, 22, 28), col)
    im = Image.fromarray(np.clip(col, 0, 255).astype(np.uint8), 'RGB')
    dr = ImageDraw.Draw(im)
    for oy in range(2):
        for ox in range(2):
            for t in np.linspace(0.12, 0.88, 5):
                for (cx, cy) in ((ox * P + t * P, oy * P + 22), (ox * P + t * P, oy * P + P - 22),
                                 (ox * P + 22, oy * P + t * P), (ox * P + P - 22, oy * P + t * P)):
                    dr.ellipse([cx - 9, cy - 9, cx + 9, cy + 9], fill=(30, 32, 40))
                    dr.ellipse([cx - 8, cy - 8, cx + 6, cy + 6], fill=(170, 178, 192))
                    dr.ellipse([cx - 5, cy - 5, cx, cy], fill=(235, 240, 248))
    a = np.array(im).astype(float)
    # Quelques rayures.
    for _ in range(14):
        x0, y0 = rng.random() * S, rng.random() * S
        ang = rng.random() * np.pi
        L = 40 + rng.random() * 120
        for s in np.linspace(0, L, int(L)):
            x = int(x0 + np.cos(ang) * s) % S
            y = int(y0 + np.sin(ang) * s) % S
            a[y, x] = np.minimum(255, a[y, x] * 1.35)
    save(np.dstack([a, np.full((S, S), 255)]), name, 2)


# ---------- béton, bitume, sable ----------

def concrete(name, seed, tint=(128, 128, 134), S=1024, cracks=6):
    rng = np.random.default_rng(seed)
    n = fbm(S, seed, (90, 30, 8, 2), (0.35, 0.3, 0.2, 0.15))
    col = mix(np.array(tint) * 0.72, np.array(tint) * 1.15, n)
    sp = np.random.default_rng(seed + 1).random((S, S))
    col = np.where((sp > 0.985)[..., None], col * 0.6, col)
    col = np.where((sp < 0.012)[..., None], col * 1.25, col)
    stain = fbm(S, seed + 5, (120, 50), (0.7, 0.3))
    col = col * (1 - smooth(0.62, 0.85, stain) * 0.22)[..., None]
    im = Image.fromarray(np.clip(col, 0, 255).astype(np.uint8), 'RGB')
    dr = ImageDraw.Draw(im)
    for _ in range(cracks):
        x, y = rng.random() * S, rng.random() * S
        a = rng.random() * 6.28
        pts = [(x, y)]
        for _ in range(26):
            a += rng.normal(0, 0.5)
            x += np.cos(a) * 9
            y += np.sin(a) * 9
            pts.append((x, y))
        for ox in (-S, 0, S):
            for oy in (-S, 0, S):
                q = [(p[0] + ox, p[1] + oy) for p in pts]
                dr.line(q, fill=(40, 40, 46), width=3)
                dr.line([(p[0] + 2, p[1] + 2) for p in q], fill=tuple(int(v * 1.2) for v in tint), width=1)
    a = np.array(im).astype(float)
    save(np.dstack([a, np.full((S, S), 255)]), name, 2)


def asphalt(name, seed, S=512):
    n = fbm(S, seed, (40, 12, 3, 1), (0.3, 0.25, 0.25, 0.2))
    col = mix((38, 40, 48), (78, 80, 90), n)
    sp = np.random.default_rng(seed + 2).random((S, S))
    col = np.where((sp > 0.97)[..., None], col * 1.45, col)
    col = np.where((sp < 0.03)[..., None], col * 0.6, col)
    save(np.dstack([col, np.full((S, S), 255)]), name)


def sand(name, seed, S=512):
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    w = fbm(S, seed, (50, 20), (0.7, 0.3))
    rip = np.sin((yy + w * 60) * (2 * np.pi / (S / 10))) * 0.5 + 0.5
    n = noise(S, 1.0, seed + 3)
    col = mix((196, 160, 104), (236, 206, 150), rip * 0.55 + n * 0.45)
    sp = np.random.default_rng(seed + 4).random((S, S))
    col = np.where((sp > 0.985)[..., None], (120, 92, 60), col)
    save(np.dstack([col, np.full((S, S), 255)]), name)


# ---------- papier peint : rayures et motifs, un peu passé ----------

def wallpaper(name, bg, stripe, motif, seed, S=512):
    im = Image.new('RGB', (S * 2, S * 2), bg)
    dr = ImageDraw.Draw(im)
    W = S * 2
    cols = 4
    cw = W / cols
    for k in range(cols):
        x = k * cw
        dr.rectangle([x + cw * 0.05, 0, x + cw * 0.09, W], fill=stripe)
        dr.rectangle([x + cw * 0.91, 0, x + cw * 0.95, W], fill=stripe)
        for j in range(cols):
            cx = x + cw / 2
            cy = j * cw + cw / 2 + (k % 2) * cw / 2
            for oy in (-W, 0, W):
                y = cy + oy
                # Un motif en forme de fleur de lys simplifiée.
                s = cw * 0.16
                dr.polygon([(cx, y - s * 1.6), (cx + s * 0.5, y - s * 0.2), (cx, y + s * 0.6), (cx - s * 0.5, y - s * 0.2)], fill=motif)
                dr.ellipse([cx - s * 1.25, y - s * 0.55, cx - s * 0.35, y + s * 0.35], fill=motif)
                dr.ellipse([cx + s * 0.35, y - s * 0.55, cx + s * 1.25, y + s * 0.35], fill=motif)
                dr.rectangle([cx - s * 0.9, y + s * 0.55, cx + s * 0.9, y + s * 0.8], fill=motif)
                dr.polygon([(cx - s * 0.25, y + s * 0.8), (cx + s * 0.25, y + s * 0.8), (cx, y + s * 1.5)], fill=motif)
                for dx, dy in ((-1, -1), (1, -1), (-1, 1), (1, 1)):
                    px = cx + dx * cw * 0.32
                    py = y + dy * cw * 0.32
                    dr.ellipse([px - s * 0.18, py - s * 0.18, px + s * 0.18, py + s * 0.18], fill=motif)
    im = im.resize((S, S), Image.LANCZOS)
    a = np.array(im).astype(float)
    age = fbm(S, seed, (60, 20, 4), (0.5, 0.3, 0.2))
    a = a * (0.82 + age * 0.3)[..., None]
    save(np.dstack([a, np.full((S, S), 255)]), name)


# ---------- reflets d'eau (caustiques) et grain ----------

def caustics(name, seed, S=512):
    rng = np.random.default_rng(seed)
    pts = poisson(S, 40, rng)
    f1, f2, _ = voronoi(S, pts, 26, seed)
    e = f2 - f1
    v = np.exp(-e / 5.0)
    v = ndimage.gaussian_filter(v, 1.2, mode='wrap')
    v = v / v.max()
    a = np.clip(v * 255 * 1.2, 0, 255)
    save(np.dstack([np.full((S, S), 255), np.full((S, S), 255), np.full((S, S), 255), a]), name)


def grain(name, seed, S=256):
    n = np.random.default_rng(seed).random((S, S))
    n = ndimage.gaussian_filter(n, 0.6, mode='wrap')
    n = (n - n.mean()) / (n.std() or 1)
    lum = np.where(n > 0, 255, 0)
    a = np.clip(np.abs(n) * 60, 0, 255)
    save(np.dstack([lum, lum, lum, a]), name)


# ---------- sprites tirés des planches ----------

def keyed(im, key=None, tol=18):
    """Rend transparent un fond uni (couleur du coin haut-gauche par défaut)."""
    a = np.array(im.convert('RGBA')).astype(int)
    k = np.array(key if key is not None else a[0, 0, :3])
    d = np.abs(a[:, :, :3] - k).sum(2)
    a[d <= tol, 3] = 0
    return Image.fromarray(a.astype(np.uint8), 'RGBA')


def trim(im):
    bb = im.getbbox()
    return im.crop(bb) if bb else im


def sprites(src):
    S = os.path.join(OUT, 'sprites')
    os.makedirs(S, exist_ok=True)

    def put(im, name):
        im = trim(im)
        im.save(os.path.join(S, name), optimize=True)
        print('  sprites/' + name, im.size)

    def p(name):
        return os.path.join(src, name)

    # Portes (4.png) : la double porte fermée, entrouverte, ouverte.
    d = Image.open(p('4.png')).convert('RGBA')
    for k, y in enumerate((21, 117, 213)):
        put(d.crop((0, y, 96, y + 78)), 'porte%d.png' % k)

    # Ruines (5.png) : briques, dalle, colonnes, coffres, potions, amphores, nuages, fronton.
    r = Image.open(p('5.png')).convert('RGBA')
    r.crop((32, 225, 160, 353)).save(os.path.join(OUT, 'brique-rose.png'))
    r.crop((32, 357, 160, 485)).save(os.path.join(OUT, 'brique-sombre.png'))
    r.crop((32, 489, 160, 617)).save(os.path.join(OUT, 'dalle.png'))
    print('   brique-rose.png, brique-sombre.png, dalle.png')
    for name, box in {
        'colonne.png': (30, 831, 98, 1091), 'colonne-fendue.png': (101, 831, 169, 1091),
        'colonne-lierre.png': (683, 831, 752, 1091), 'colonne-cassee.png': (243, 956, 311, 1091),
        'coffre.png': (962, 437, 1030, 505), 'coffre-or.png': (1032, 437, 1100, 505),
        'potion-bleue.png': (966, 363, 1012, 432), 'potion-rouge.png': (1024, 363, 1066, 432),
        'amphore.png': (741, 556, 797, 688), 'fronton.png': (953, 186, 1536, 351),
        'nuage-p1.png': (893, 766, 1222, 854), 'nuage-p2.png': (1232, 733, 1495, 823),
        'nuage-p3.png': (891, 886, 1216, 985), 'nuage-p4.png': (1243, 868, 1508, 1030)
    }.items():
        put(r.crop(box), name)

    # Monstres (6.png), petits sprites en pixels : on les découpe un par un dans leurs rangées.
    m = Image.open(p('6.png')).convert('RGBA')
    def biggest(im):
        # Garde le plus gros morceau (le monstre), sans les bouts des voisins.
        a = np.array(im)
        lab, n = ndimage.label(ndimage.binary_dilation(a[:, :, 3] > 10, iterations=1))
        if n > 1:
            sizes = ndimage.sum(np.ones(lab.shape), lab, range(1, n + 1))
            a[lab != 1 + int(np.argmax(sizes)), 3] = 0
        return Image.fromarray(a, 'RGBA')

    for name, box in {
        'rat': (425, 786, 453, 814), 'chauve-souris': (455, 787, 484, 817), 'gelee-bleue': (485, 824, 518, 848),
        'gelee-verte': (521, 826, 548, 849), 'gelee-rouge': (550, 832, 583, 850), 'gobelin': (454, 851, 486, 883),
        'guerrier': (485, 851, 519, 883), 'orc': (551, 849, 580, 883), 'orc-grand': (389, 881, 424, 915),
        'squelette': (453, 881, 485, 915)
    }.items():
        put(biggest(m.crop(box)), 'm-' + name + '.png')
    # L'œil volant, en haut.
    put(m.crop((660, 20, 725, 105)), 'm-oeil.png')
    # L'explosion en six images, mise en bande.
    ex = [trim(m.crop(b)) for b in ((145, 291, 178, 354), (178, 291, 210, 354), (210, 280, 245, 354), (245, 280, 275, 354), (275, 280, 307, 354), (307, 280, 340, 354))]
    h = max(e.height for e in ex)
    wmax = max(e.width for e in ex)
    strip = Image.new('RGBA', (wmax * len(ex), h))
    for k, e in enumerate(ex):
        strip.alpha_composite(e, (k * wmax + (wmax - e.width) // 2, h - e.height))
    strip.save(os.path.join(S, 'explosion.png'))
    print('   sprites/explosion.png', strip.size, 'image', wmax)

    # Caverne (7.webp) : les caisses de couleur.
    c = Image.open(p('7.webp')).convert('RGBA')
    for k, nm in enumerate(['orange', 'cyan', 'rouge', 'vert']):
        put(c.crop((694, 1104 + k * 84, 776, 1185 + k * 84)), 'caisse-' + nm + '.png')
        put(c.crop((779, 1104 + k * 84, 861, 1185 + k * 84)), 'caisse-metal-' + nm + '.png')

    # Décor de plateforme (8.png) : nuages, soleil, arbres, îlot d'herbe, rochers, menhir.
    v = Image.open(p('8.png')).convert('RGBA')
    for name, box in {
        'nuage1.png': (63, 59, 288, 220), 'nuage2.png': (307, 71, 570, 221), 'nuage3.png': (678, 109, 995, 200),
        'nuage4.png': (61, 227, 562, 283), 'nuage5.png': (671, 222, 1009, 295), 'soleil.png': (1023, 36, 1161, 173),
        'arbre-rouge.png': (8, 312, 579, 900), 'arbre-violet.png': (1228, 499, 1614, 900), 'menhir.png': (1726, 518, 1878, 892),
        'ilot.png': (612, 684, 1085, 766), 'ilot-petit.png': (940, 805, 1216, 881), 'rochers.png': (630, 586, 752, 672),
        'barriere.png': (1393, 186, 1786, 248)
    }.items():
        put(v.crop(box), name)


if __name__ == '__main__':
    print('Textures calculées :')
    rock('roche.png', {'tones': [(70, 60, 54), (98, 86, 78), (122, 108, 97), (150, 136, 122)], 'gap': (40, 33, 30), 'ink': (18, 14, 12)}, 3, n=34)
    rock('roche-mousse.png', {'tones': [(70, 66, 60), (98, 92, 84), (124, 116, 104), (150, 142, 128)], 'gap': (38, 36, 30), 'ink': (16, 15, 12)}, 4, n=34, moss=(96, 150, 58))
    rock('roche-brune.png', {'tones': [(108, 55, 20), (138, 74, 32), (162, 94, 44), (196, 126, 66)], 'gap': (58, 30, 12), 'ink': (26, 13, 5)}, 5, n=34)
    rock('roche-ardoise.png', {'tones': [(58, 66, 72), (82, 92, 99), (100, 112, 120), (134, 148, 156)], 'gap': (30, 34, 38), 'ink': (14, 16, 18)}, 6, n=34, frost=True)
    rock('roche-corail.png', {'tones': [(86, 62, 104), (112, 82, 128), (140, 104, 150), (186, 150, 190)], 'gap': (48, 30, 62), 'ink': (24, 14, 34)}, 7, n=40, moss=(240, 120, 140))
    rock('pave.png', {'tones': [(88, 84, 92), (112, 108, 118), (134, 130, 140), (164, 160, 170)], 'gap': (44, 42, 48), 'ink': (22, 20, 24)}, 8, n=70, warp=10, gap=4.0)
    wood('bois.png', {'tones': [(122, 72, 34), (156, 98, 50), (186, 124, 68)], 'ink': (44, 24, 10)}, 11)
    wood('bois-sombre.png', {'tones': [(70, 38, 22), (94, 54, 32), (118, 72, 44)], 'ink': (24, 12, 6)}, 12)
    wood('bois-clair.png', {'tones': [(176, 128, 74), (204, 158, 98), (226, 186, 128)], 'ink': (80, 50, 24)}, 13, rows=6)
    metal('metal.png', 21)
    concrete('beton.png', 31)
    asphalt('bitume.png', 41)
    sand('sable.png', 51)
    wallpaper('papier-nuit.png', (30, 38, 64), (44, 56, 92), (56, 70, 112), 61)
    wallpaper('papier-prune.png', (64, 34, 56), (84, 46, 74), (110, 66, 88), 62)
    caustics('caustiques.png', 71)
    grain('grain.png', 81)
    if len(sys.argv) > 1:
        print('Sprites des planches :')
        sprites(sys.argv[1])
