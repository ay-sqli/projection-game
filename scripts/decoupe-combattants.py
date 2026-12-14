"""Découpe les planches de personnages (cases de 10 poses sur fond blanc) en bandes PNG transparentes
pour le petit jeu « Combat », et écrit leur description dans public/arcade/combat/persos.js.

Usage : python scripts/decoupe-combattants.py <dossier des planches 1.jpg … 7.jpg> [planche contact.png]

Pour chaque case : on rend transparent le fond blanc (et l'ombre grise sous les pieds) relié au bord
de la case, on enlève les petites étiquettes de texte, et dans la case « tire » on sépare le
projectile (s'il est détaché du personnage) pour en faire une image à part.
Les personnages qui reprennent des héros connus d'autres jeux ou séries ne sont pas découpés.
Quatorze combattants de plus (VARIANTS) reprennent les poses d'un personnage découpé avec une tenue recolorée.
"""
import json
import os
import sys
from collections import deque

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'public', 'arcade', 'combat')

# Colonnes des planches 1 et 2 (10 cases égales) et des planches 3 et 4 (étiquette, 9 cases, puis « tire » large).
COLS_A = [(i * 134.4, (i + 1) * 134.4) for i in range(10)]
COLS_B = [(112 + i * 112, 112 + (i + 1) * 112) for i in range(9)] + [(1120, 1344)]
ROWS_A = [(0, 189), (189, 378), (378, 567), (567, 756)]
ROWS_B = [(86, 253), (253, 421), (421, 588), (588, 756)]
ROWS_C = [(84, 230), (252, 398)]
ROWS_D = [(86, 252), (252, 419), (419, 585), (585, 756)]
ROWS_E = [(93, 299), (299, 504), (504, 710)]
ROWS_F = [(95, 260), (260, 425), (425, 590), (590, 756)]
# Planches 5 à 7 : mêmes colonnes que la 3, la case « tire » déborde dans la dernière colonne.
ROLES_D = dict(idle=0, walk=[1, 2, 3, 4], jump=5, hit=7, heavy=8, cast=9, hurt=6, win=5)

# id, nom, planche, bande, colonnes, couleur, rôle de chaque pose, cases écartées.
# Rôles : idle, walk (liste), jump, hit (coup rapide), heavy (gros coup), cast (pose du tir), hurt, win.
CHARS = [
    ('chaperon', 'Chaperon', 1, ROWS_A[0], COLS_A, '#ff4a4a', dict(idle=0, walk=[1, 2], jump=4, hit=3, heavy=7, cast=6, hurt=8, win=9), []),
    ('chevaliere', 'Chevalière', 1, ROWS_A[1], COLS_A, '#c77dff', dict(idle=0, walk=[1, 2], jump=4, hit=3, heavy=6, cast=6, hurt=8, win=9, block=7), []),
    ('sorciere', 'Sorcière', 1, ROWS_A[2], COLS_A, '#9b5cff', dict(idle=0, walk=[1, 2], jump=4, hit=7, heavy=6, cast=3, hurt=8, win=9), []),
    ('samourai', 'Samouraï', 1, ROWS_A[3], COLS_A, '#ff7ad9', dict(idle=0, walk=[1, 2], jump=4, hit=3, heavy=7, cast=6, hurt=8, win=9), []),
    ('epeiste', 'Épéiste', 2, ROWS_A[0], COLS_A, '#3d8bff', dict(idle=0, walk=[1, 2], jump=5, hit=7, heavy=6, cast=4, hurt=8, win=9), []),
    ('lapin', 'Lapin mage', 2, ROWS_A[1], COLS_A, '#5ff2ff', dict(idle=0, walk=[1, 2], jump=5, hit=7, heavy=3, cast=4, hurt=8, win=9), []),
    ('etudiant', 'Étudiant', 2, ROWS_A[3], COLS_A, '#2fd16a', dict(idle=0, walk=[1, 2], jump=5, hit=7, heavy=4, cast=3, hurt=8, win=9), []),
    ('baton', 'Bagarreur', 3, ROWS_B[0], COLS_B, '#ff9124', dict(idle=0, walk=[1, 2, 3, 4], jump=5, hit=7, heavy=8, cast=9, hurt=5, win=5), [6]),
    ('squelette', 'Guerrier crâne', 3, ROWS_B[2], COLS_B, '#d8d8e8', dict(idle=0, walk=[1, 2, 3, 4], jump=5, hit=7, heavy=8, cast=9, hurt=6, win=5), []),
    ('caverne', 'Homme des cavernes', 3, ROWS_B[3], COLS_B, '#c9a66b', dict(idle=0, walk=[1, 2, 3, 4], jump=5, hit=7, heavy=8, cast=9, hurt=6, win=5), []),
    ('vagabond', 'Vagabond', 4, ROWS_C[0], COLS_B, '#4da3ff', dict(idle=0, walk=[1, 2, 3, 4], jump=5, hit=7, heavy=8, cast=9, hurt=6, win=5), []),
    ('eclaireuse', 'Éclaireuse', 4, ROWS_C[1], COLS_B, '#ffd426', dict(idle=0, walk=[1, 2, 3, 4], jump=5, hit=7, heavy=8, cast=9, hurt=6, win=5), []),
    ('gantelets', 'Gantelets', 5, ROWS_D[0], COLS_B, '#5fd47a', ROLES_D, []),
    ('catcheur', 'Catcheur', 5, ROWS_D[3], COLS_B, '#3d6bff', ROLES_D, []),
    ('canonnier', 'Canonnier', 6, ROWS_E[2], COLS_B, '#d23a2a', ROLES_D, []),
    ('artilleuse', 'Artilleuse', 7, ROWS_F[0], COLS_B, '#6fa8ff', ROLES_D, []),
]

# Combattants de plus, tirés d'un personnage découpé : mêmes poses, tenue d'une autre couleur.
# id, nom, personnage de départ, rotation de teinte (degrés), couleur [, saturation maxi de la peau gardée].
VARIANTS = [
    ('givre', 'Mage de givre', 'chaperon', 200, '#5fc8ff'),
    ('emeraude', 'Chevalière d\'émeraude', 'chevaliere', 120, '#2fd16a'),
    ('marais', 'Sorcière des marais', 'sorciere', 150, '#7ad94a'),
    ('jade', 'Ninja de jade', 'samourai', 180, '#3ddc9a'),
    ('braise', 'Épéiste de braise', 'epeiste', 150, '#ff6a3a'),
    ('etoile', 'Lapin étoilé', 'lapin', 100, '#ff5ad2'),
    ('rebelle', 'Étudiant rebelle', 'etudiant', 200, '#ff4fa0'),
    ('glace', 'Crâne de glace', 'squelette', 220, '#7fd8ff'),
    ('ecarlate', 'Vagabond écarlate', 'vagabond', 140, '#ff4a6a'),
    ('mers', 'Éclaireuse des mers', 'eclaireuse', 200, '#3dbfff'),
    ('pourpre', 'Gantelets pourpres', 'gantelets', 180, '#c25cff'),
    ('volcan', 'Catcheur volcan', 'catcheur', 140, '#ff3d3d', 1.0),  # peau très saturée : on la garde entière
    ('tempete', 'Canonnier tempête', 'canonnier', 210, '#4da3ff'),
    ('rose', 'Artilleuse rose', 'artilleuse', 120, '#ff6fb0'),
]

INSET = 4  # pixels retirés au bord de chaque case (les traits de la grille)


def background_mask(rgb):
    """Fond = pixels clairs et peu colorés reliés au bord de la case (le blanc, la grille, l'ombre)."""
    h, w, _ = rgb.shape
    g = rgb.mean(axis=2)
    sat = rgb.max(axis=2) - rgb.min(axis=2)
    light = (g > 150) & (sat < 24)
    bg = np.zeros((h, w), bool)
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            if light[y, x] and not bg[y, x]:
                bg[y, x] = True
                q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if light[y, x] and not bg[y, x]:
                bg[y, x] = True
                q.append((y, x))
    while q:
        y, x = q.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and light[ny, nx] and not bg[ny, nx]:
                bg[ny, nx] = True
                q.append((ny, nx))
    # Les reflets blancs pris dans le fond (pixels très clairs isolés au bord du dessin) restent.
    return bg


def components(mask):
    """Morceaux connexes (8 voisins) d'un masque : liste de (pixels, boîte)."""
    h, w = mask.shape
    seen = np.zeros_like(mask)
    out = []
    for y in range(h):
        for x in range(w):
            if not mask[y, x] or seen[y, x]:
                continue
            pts = []
            q = deque([(y, x)])
            seen[y, x] = True
            while q:
                cy, cx = q.popleft()
                pts.append((cy, cx))
                for dy in (-1, 0, 1):
                    for dx in (-1, 0, 1):
                        ny, nx = cy + dy, cx + dx
                        if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not seen[ny, nx]:
                            seen[ny, nx] = True
                            q.append((ny, nx))
            ys = [p[0] for p in pts]
            xs = [p[1] for p in pts]
            out.append((pts, (min(xs), min(ys), max(xs), max(ys))))
    return out


def cut_cell(sheet, x0, y0, x1, y1, split_shot=False):
    """Une case → (image RGBA du personnage, image RGBA du projectile ou None), à la taille de la case."""
    x0, y0, x1, y1 = int(round(x0)) + INSET, int(round(y0)) + INSET, int(round(x1)) - INSET, int(round(y1)) - INSET
    rgb = np.asarray(sheet.crop((x0, y0, x1, y1)).convert('RGB')).astype(int)
    h, w, _ = rgb.shape
    alpha = ~background_mask(rgb)
    comps = components(alpha)
    if not comps:
        return None, None
    # Le plus gros morceau est le personnage.
    comps.sort(key=lambda c: -len(c[0]))
    body = comps[0][1]
    keep = np.zeros((h, w), bool)
    shot = np.zeros((h, w), bool)
    for pts, (bx0, by0, bx1, by1) in comps:
        n = len(pts)
        if n < 6:
            continue
        cols = rgb[[p[0] for p in pts], [p[1] for p in pts]]
        grey = (cols.max(axis=1) - cols.min(axis=1)).mean() < 30
        # Les étiquettes de texte : petits morceaux gris tout en haut de la case.
        if grey and by1 - by0 < 22 and by1 < h * 0.32 and by1 < body[1]:
            continue
        if split_shot and bx0 > body[2] + 2 and n < len(comps[0][0]):
            for p in pts:
                shot[p] = True
            continue
        for p in pts:
            keep[p] = True
    def rgba(mask):
        a = np.dstack([rgb.astype(np.uint8), (mask * 255).astype(np.uint8)])
        return Image.fromarray(a, 'RGBA')
    return rgba(keep), (rgba(shot) if shot.any() else None)


def recolor(img, shift, skin_max=0.62):
    """Tourne la teinte des couleurs vives, sauf la peau (tons orangés peu saturés)."""
    a = np.asarray(img.convert('RGBA')).astype(float) / 255
    rgb = a[..., :3]
    mx = rgb.max(axis=2)
    mn = rgb.min(axis=2)
    d = mx - mn
    s = np.where(mx > 0, d / np.maximum(mx, 1e-6), 0)
    v = mx
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    dd = np.maximum(d, 1e-6)
    h = np.where(mx == r, ((g - b) / dd) % 6, np.where(mx == g, (b - r) / dd + 2, (r - g) / dd + 4)) * 60
    skin = (h >= 8) & (h <= 45) & (s >= 0.12) & (s <= skin_max) & (v > 0.35)
    move = (s > 0.18) & (d > 0.08) & ~skin
    h2 = np.where(move, (h + shift) % 360, h)
    # Retour en RGB.
    c = v * s
    x = c * (1 - np.abs((h2 / 60) % 2 - 1))
    m = v - c
    k = (h2 // 60).astype(int) % 6
    zero = np.zeros_like(c)
    table = [(c, x, zero), (x, c, zero), (zero, c, x), (zero, x, c), (x, zero, c), (c, zero, x)]
    out = np.zeros_like(rgb)
    for i, (rr, gg, bb) in enumerate(table):
        sel = k == i
        out[..., 0] = np.where(sel, rr + m, out[..., 0])
        out[..., 1] = np.where(sel, gg + m, out[..., 1])
        out[..., 2] = np.where(sel, bb + m, out[..., 2])
    out = np.where(move[..., None], out, rgb)
    res = np.dstack([out, a[..., 3]])
    return Image.fromarray((res * 255).round().astype(np.uint8), 'RGBA')


def small(img):
    return img.quantize(colors=96, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)


def bbox(img):
    return img.getbbox()


def main(src):
    os.makedirs(OUT, exist_ok=True)
    sheets = {n: Image.open(os.path.join(src, '%d.jpg' % n)) for n in range(1, 8)}
    meta = {}
    contact = []
    strips = {}
    for cid, label, sn, (ry0, ry1), cols, color, roles, skip in CHARS:
        sheet = sheets[sn]
        frames = []
        shot_img = None
        for i, (cx0, cx1) in enumerate(cols):
            if i in skip:
                # Case écartée (elle montre un autre personnage) : laissée vide.
                frames.append(None)
                continue
            img, shot = cut_cell(sheet, cx0, ry0, cx1, ry1, split_shot=(i == roles.get('cast') and sn >= 3))
            frames.append(img)
            if shot is not None:
                sb = bbox(shot)
                if sb:
                    shot_img = shot.crop(sb)
        # Même cadre pour toutes les poses : la réunion des boîtes, dans le repère de la case.
        boxes = [bbox(f) for f in frames if f is not None and bbox(f)]
        ux0 = min(b[0] for b in boxes)
        uy0 = min(b[1] for b in boxes)
        ux1 = max(b[2] for b in boxes)
        uy1 = max(b[3] for b in boxes)
        fw, fh = ux1 - ux0, uy1 - uy0
        strip = Image.new('RGBA', (fw * len(frames), fh), (0, 0, 0, 0))
        for i, f in enumerate(frames):
            if f is not None:
                strip.paste(f.crop((ux0, uy0, ux1, uy1)), (i * fw, 0))
        # Palette réduite, comme du vrai pixel art : des fichiers bien plus légers.
        small(strip).save(os.path.join(OUT, cid + '.png'), optimize=True)
        # Le point d'appui : le milieu des pieds de la pose de repos.
        ib = bbox(frames[roles['idle']])
        entry = {
            'label': label, 'color': color, 'fw': fw, 'fh': fh, 'n': len(frames),
            'footX': round((ib[0] + ib[2]) / 2 - ux0, 1), 'footY': ib[3] - uy0, 'height': ib[3] - ib[1],
            'roles': roles
        }
        if shot_img is not None:
            small(shot_img).save(os.path.join(OUT, cid + '-tir.png'), optimize=True)
            entry['shot'] = [shot_img.width, shot_img.height]
        meta[cid] = entry
        strips[cid] = (strip, shot_img)
        contact.append(strip)
        print(cid, fw, 'x', fh, 'tir' if shot_img is not None else '')
    for v in VARIANTS:
        vid, label, base, shift, color = v[:5]
        skin_max = v[5] if len(v) > 5 else 0.62
        strip, shot_img = strips[base]
        vs = recolor(strip, shift, skin_max)
        small(vs).save(os.path.join(OUT, vid + '.png'), optimize=True)
        entry = dict(meta[base])
        entry['label'] = label
        entry['color'] = color
        if shot_img is not None:
            small(recolor(shot_img, shift, skin_max)).save(os.path.join(OUT, vid + '-tir.png'), optimize=True)
        contact.append(vs)
        meta[vid] = entry
        print(vid, '<-', base)
    # L'ordre de l'écran de choix : chaque nouveau juste après son personnage de départ.
    order = []
    for c in CHARS:
        order.append(c[0])
        order += [v[0] for v in VARIANTS if v[2] == c[0]]
    js = ('// Fichier écrit par scripts/decoupe-combattants.py : les personnages du petit jeu « Combat ».\n'
          '// Chaque image est une bande de poses (fw × fh) ; roles dit quelle pose sert à quoi.\n'
          '(function (root) {\n  root.COMBAT_PERSOS = ' + json.dumps(meta, ensure_ascii=False, indent=2).replace('\n', '\n  ') +
          ';\n  root.COMBAT_ORDER = ' + json.dumps(order) + ';\n})(this);\n')
    with open(os.path.join(OUT, 'persos.js'), 'w', encoding='utf-8') as f:
        f.write(js)
    # Planche contact pour vérifier les découpes à l'œil (hors du projet).
    if len(sys.argv) > 2:
        W = max(s.width for s in contact)
        H = sum(s.height + 6 for s in contact)
        sheet = Image.new('RGBA', (W, H), (90, 200, 140, 255))
        y = 0
        for s in contact:
            sheet.alpha_composite(s, (0, y))
            y += s.height + 6
        sheet.save(sys.argv[2])


if __name__ == '__main__':
    main(sys.argv[1])
