"""Découpe les planches de personnages détourées (PNG à fond transparent, 10 poses par ligne) en bandes
PNG pour le petit jeu « Combat », et écrit leur description dans public/arcade/combat/persos.js.

Usage : python scripts/decoupe-combattants.py <dossier des planches détourées> [autre dossier…] [--out DOSSIER] [--contact planche.png]

Les planches sont cherchées dans les dossiers donnés par le début de leur nom (SHEETS). Une planche plus
grande que les autres (2000 px de large au lieu de 1344) est d'abord ramenée à 1344 px.

Les planches sont détourées à la main (fond enlevé). L'outil de détourage a aussi effacé le blanc à
l'intérieur des dessins (cœur des tirs de feu, reflets, yeux…) : on le remet. Toute zone transparente
enfermée dans un personnage ou dans un tir redevient blanche, comme sur la planche d'origine à fond blanc.
On enlève aussi l'ombre grise posée sous les pieds (le jeu dessine la sienne).

Pour chaque ligne : chaque morceau de dessin va à la case où tombe son centre, ce qui garde entiers les
grands objets qui débordent (canon, épée). Dans la case « tire », le projectile détaché du personnage
devient une image à part (<id>-tir.png).
Les personnages qui reprennent des héros connus d'autres jeux ou séries ne sont pas découpés.
Épéiste, Lapin mage et Étudiant (et leurs variantes) n'ont pas de planche détourée : on garde leurs images.
Treize combattants de plus (VARIANTS) reprennent les poses d'un personnage découpé avec une tenue recolorée.
"""
import json
import os
import re
import sys

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PUBLIC = os.path.join(ROOT, 'public', 'arcade', 'combat')

# Les planches détourées, reconnues par le début de leur nom de fichier.
SHEETS = {
    1: 'Gemini_Generated_Image_7y61kg',  # (mage rouge, retirée), chevalière, sorcière, ninja
    3: 'Gemini_Generated_Image_p3gwyb',  # bagarreur, (héroïne), guerrier crâne, homme des cavernes
    4: 'Gemini_Generated_Image_k82sp3',  # vagabond, éclaireuse, …
    5: 'Gemini_Generated_Image_3xf6zu',  # gantelets, …, catcheur
    6: 'Gemini_Generated_Image_4eqvrh',  # …, canonnier
    7: 'Gemini_Generated_Image_mqkhyf',  # artilleuse, …
    8: 'planche8',                       # mage rouge, cyborg, (cyborg bis), kung-fu
}
WIDTH = 1344  # largeur de référence des planches (toutes les mesures ci-dessous y sont rapportées)

# Colonnes : l'étiquette (x < 112), 9 cases de 112 px, puis la case « tire » plus large.
COLS = [(112 + i * 112, 112 + (i + 1) * 112) for i in range(9)] + [(1120, 1344)]
LABEL_X = 112
# Rôles des poses : repos, marche 1-2, course 1-2, saut 1-2, coup 1-2, tir.
ROLES = dict(idle=0, walk=[1, 2, 3, 4], jump=5, hit=7, heavy=8, cast=9, hurt=6, win=5)

# id, nom, planche, ligne (0 = la première sous les titres), couleur, rôles, cases écartées.
# planche None : pas de planche détourée, on garde l'image et la description actuelles.
CHARS = [
    ('mage', 'Mage rouge', 8, 0, '#ff4a4a', ROLES, []),
    ('chevaliere', 'Chevalière', 1, 1, '#c77dff', ROLES, []),
    ('sorciere', 'Sorcière', 1, 2, '#9b5cff', ROLES, []),
    ('samourai', 'Samouraï', 1, 3, '#ff7ad9', ROLES, []),
    ('epeiste', None, None, None, None, None, None),
    ('lapin', None, None, None, None, None, None),
    ('etudiant', None, None, None, None, None, None),
    # Case 6 du bagarreur : elle montre l'héroïne, on la laisse vide.
    ('baton', 'Bagarreur', 3, 0, '#ff9124', dict(ROLES, hurt=5), [6]),
    ('squelette', 'Guerrier crâne', 3, 2, '#d8d8e8', ROLES, []),
    ('caverne', 'Homme des cavernes', 3, 3, '#c9a66b', ROLES, []),
    ('vagabond', 'Vagabond', 4, 0, '#4da3ff', ROLES, []),
    ('eclaireuse', 'Éclaireuse', 4, 1, '#ffd426', ROLES, []),
    ('gantelets', 'Gantelets', 5, 0, '#5fd47a', ROLES, []),
    ('catcheur', 'Catcheur', 5, 3, '#3d6bff', ROLES, []),
    ('canonnier', 'Canonnier', 6, 2, '#d23a2a', ROLES, []),
    ('artilleuse', 'Artilleuse', 7, 0, '#6fa8ff', ROLES, []),
    # Planche 8 : la ligne 2 est une seconde version de la cyborg, on garde la première.
    ('cyborg', 'Cyborg', 8, 1, '#9d8cff', ROLES, []),
    ('kungfu', 'Kung-fu', 8, 3, '#3ddc5a', ROLES, []),
]

# Tirs découpés à la main dans la case « tire » (coordonnées dans la planche à 1344 px) : abscisse d'où
# commence le tir, ou (abscisse, haut, bas). Seul ce morceau part ; le reste (éclat, anneau) reste sur la pose.
SHOT_CUT = {
    'gantelets': 1242,             # la boule est collée au poing
    'baton': (1288, 150, 172),     # la balle seule ; l'éclair reste au bout du pistolet
    'kungfu': (1262, 645, 694),    # la boule seule ; l'anneau et le tourbillon restent devant la paume
}

# Combattants de plus, tirés d'un personnage découpé : mêmes poses, tenue d'une autre couleur.
# id, nom, personnage de départ, rotation de teinte (degrés), couleur [, saturation maxi de la peau gardée].
VARIANTS = [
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

SOLID = 40 / 255      # en dessous : pixel invisible (poussière laissée par le détourage)
HOLE = 0.6            # en dessous : pixel « troué » pour la recherche des zones enfermées
SHOT_REACH = 30       # tirs : un trou bordé de flamme dans les 8 directions à moins de 30 px redevient blanc
EIGHT = np.ones((3, 3), bool)


def load_sheet(path):
    im = Image.open(path).convert('RGBA')
    if im.width != WIDTH:
        # Réduction en alpha prémultiplié : pas de liseré sombre autour du dessin.
        size = (WIDTH, round(im.height * WIDTH / im.width))
        im = im.convert('RGBa').resize(size, Image.Resampling.LANCZOS).convert('RGBA')
    a = np.asarray(im).astype(float) / 255
    a[..., 3] = np.where(a[..., 3] < SOLID, 0, a[..., 3])
    return a


def row_bands(a):
    """Bandes horizontales occupées par le dessin (hors colonne des étiquettes), sans la ligne des titres."""
    prof = (a[:, LABEL_X:, 3] > 0).sum(1)
    bands, start = [], None
    for y, v in enumerate(prof):
        if v > 3 and start is None:
            start = y
        elif v <= 3 and start is not None:
            bands.append((start, y))
            start = None
    if start is not None:
        bands.append((start, len(prof)))
    # Les vraies lignes de personnages font plus de 100 px ; les traits fins (séparations) sont écartés.
    bands = [b for b in bands if b[1] - b[0] > 40]
    return [b for b in bands if b[0] > 80]  # la première bande (y < 80) : les titres des colonnes


def remove_shadows(a, y0, y1):
    """Enlève l'ombre posée sous les pieds. Sa couleur change d'une planche à l'autre (gris, rosé, plus ou
    moins transparente) : on l'apprend sur les ombres détachées des poses sautées, puis on efface, au niveau
    du sol, les pixels de cette couleur reliés au vide (le contour sombre des pieds les arrête)."""
    band = a[y0:y1]
    alpha = band[..., 3]
    rgb = band[..., :3]
    # Le sol : le bas le plus fréquent des cases de la ligne.
    bottoms = []
    for cx0, cx1 in COLS:
        ys = np.nonzero((alpha[:, cx0:cx1] > 0).any(1))[0]
        if len(ys):
            bottoms.append(ys.max())
    ground = int(np.median(bottoms))
    # Les ombres détachées : des morceaux plats posés sur le sol.
    lab, n = ndimage.label(alpha > 0, structure=EIGHT)
    samples = []
    for i, sl in enumerate(ndimage.find_objects(lab)):
        h, w = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
        if h <= 12 and w >= 12 and sl[0].stop - 1 >= ground - 4 and sl[1].start >= LABEL_X:
            m = lab[sl] == i + 1
            samples.append(rgb[sl][m])
    if not samples:
        return ground
    model = np.median(np.concatenate(samples), axis=0)
    dist = np.sqrt(((rgb - model) ** 2).sum(2)) * 255
    zone = np.zeros_like(alpha, bool)
    zone[max(0, ground - 10):ground + 3] = True
    like = (alpha > 0) & (dist <= 45) & (rgb.mean(2) > 0.3) & zone
    lab, n = ndimage.label(like)
    if n:
        empty = ndimage.binary_dilation(alpha == 0)
        touch = np.unique(lab[empty & like])
        kill = np.isin(lab, touch[touch > 0])
        band[..., 3] = np.where(kill, 0, alpha)
    # Restes : poussière d'ombre isolée au sol.
    lab, n = ndimage.label(band[..., 3] > 0, structure=EIGHT)
    for i, sl in enumerate(ndimage.find_objects(lab)):
        h = sl[0].stop - sl[0].start
        m = lab[sl] == i + 1
        if h <= 12 and sl[0].start >= ground - 12 and m.sum() < 400:
            d = np.sqrt(((rgb[sl][m] - model) ** 2).sum(1)) * 255
            if np.median(d) <= 45:
                band[sl][..., 3][m] = 0
    return ground


def fill_enclosed(img):
    """Les zones transparentes enfermées dans le dessin : les vrais blancs du dessin effacés par le
    détourage (jupe blanche, reflet d'épée, cœur d'un tir…) redeviennent blancs ; les trous du fond
    (entre le bras et le corps, entre les jambes…) restent transparents.
    Un trou du fond est bordé par le contour sombre du personnage ; un blanc du dessin est bordé de
    couleurs claires et forme une tache ramassée."""
    a = img[..., 3]
    hole = a < HOLE
    lab, n = ndimage.label(hole)
    if not n:
        return img
    border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]])))
    lum = img[..., :3].mean(2)
    inside = np.zeros_like(hole)
    for i, sl in enumerate(ndimage.find_objects(lab)):
        if sl is None or i + 1 in border:
            continue
        # La fenêtre du trou, élargie de 3 px pour voir son bord.
        ys = slice(max(0, sl[0].start - 3), sl[0].stop + 3)
        xs = slice(max(0, sl[1].start - 3), sl[1].stop + 3)
        m = lab[ys, xs] == i + 1
        ring = ndimage.binary_dilation(m, iterations=2) & ~m & (a[ys, xs] >= HOLE)
        if not ring.any():
            continue
        dark = (lum[ys, xs][ring] < 0.35).mean()
        light = (lum[ys, xs][ring] > 0.6).mean()
        h, w = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
        stretched = max(h, w) / max(1, min(h, w))
        if light >= 0.75 or (dark < 0.3 and light >= 0.33 and stretched <= 3):
            inside[ys, xs] |= m
    _whiten(img, inside)
    return img


def surrounded(solid, free):
    """Pixels de free entourés par solid dans les 8 directions, à moins de SHOT_REACH px."""
    h, w = solid.shape
    r = SHOT_REACH
    pad = np.pad(solid, r)
    inside = free.copy()
    for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1)):
        hit = np.zeros_like(solid)
        for s in range(1, r + 1):
            hit |= pad[r + dy * s:r + dy * s + h, r + dx * s:r + dx * s + w]
        inside &= hit
    return inside


def fill_shot(img):
    """Tirs : le cœur blanc effacé. Pour chaque morceau du tir, un pixel peu opaque qu'il entoure dans
    les 8 directions (à moins de SHOT_REACH px) est dans sa boule : il redevient blanc. Les creux entre
    les flammèches de la traîne, ouverts sur une diagonale, restent transparents, comme l'espace entre
    deux morceaux. Un anneau d'onde (trait fin autour d'un grand vide) garde son intérieur vide."""
    a = img[..., 3]
    solid = a >= HOLE
    lab, n = ndimage.label(solid, structure=EIGHT)
    inside = np.zeros_like(solid)
    for i in range(1, n + 1):
        part = lab == i
        core = surrounded(part, ~solid)
        if core.any() and core.sum() <= 0.6 * part.sum():
            inside |= core
    _whiten(img, inside)
    return img


def _whiten(img, inside):
    """Pose le blanc sous les pixels choisis et sous leur bord à demi transparent."""
    if not inside.any():
        return
    a = img[..., 3]
    rim = ndimage.binary_dilation(inside, iterations=2) & (a < 0.98)
    sel = inside | rim
    for c in range(3):
        img[..., c] = np.where(sel, img[..., c] * a + (1 - a), img[..., c])
    img[..., 3] = np.where(sel, 1.0, a)


def label_pieces(alpha):
    """Morceaux du dessin. Les pixels à demi transparents (lueurs) ne soudent pas deux morceaux :
    on découpe sur les pixels bien opaques, puis chaque lueur rejoint le morceau le plus proche."""
    solid = alpha >= 0.5
    lab, n = ndimage.label(solid, structure=EIGHT)
    faint = (alpha > 0) & ~solid
    dist, (iy, ix) = ndimage.distance_transform_edt(~solid, return_indices=True)
    near = faint & (dist <= 4)
    lab[near] = lab[iy[near], ix[near]]
    far, m = ndimage.label(faint & ~near, structure=EIGHT)
    lab[far > 0] = far[far > 0] + n
    return lab


def cut_row(a, y0, y1, core, skip, cast, shot_cut=None):
    """Une ligne de la planche → liste de 10 poses (image, x0, y0 dans la planche) et le projectile.
    core : la bande occupée par les personnages ; un morceau qui ne la touche pas (trait de séparation
    entre deux lignes) est écarté.
    shot_cut : voir SHOT_CUT."""
    lab = label_pieces(a[..., 3])
    cut_id = None
    if shot_cut is not None:
        # Le tir découpé à la main : ce qui est dans la zone devient un morceau à part, le seul qui part.
        x, top, bottom = shot_cut if isinstance(shot_cut, tuple) else (shot_cut, y0, y1)
        part = lab[top:bottom, x:COLS[cast][1] + 60]
        cut_id = lab.max() + 1
        part[part > 0] = cut_id
    objs = ndimage.find_objects(lab)
    cells = [[] for _ in COLS]
    for i, sl in enumerate(objs):
        if sl is None:
            continue
        m = lab[sl] == i + 1
        size = int(m.sum())
        if size < 6:
            continue
        yy, xx = np.nonzero(m)
        cy = yy.mean() + sl[0].start
        cx = xx.mean() + sl[1].start
        if not (y0 <= cy < y1) or cx < LABEL_X:
            continue
        if sl[0].stop <= core[0] or sl[0].start >= core[1]:
            continue
        col = next(k for k, (c0, c1) in enumerate(COLS) if c0 <= cx < c1 or k == len(COLS) - 1)
        cells[col].append((size, sl, i + 1))
    frames, shot = [], None
    for k, comps in enumerate(cells):
        if k in skip or not comps:
            frames.append(None)
            continue
        comps.sort(key=lambda c: -c[0])
        body = comps[0][1]
        keep, shots = [], []
        for size, sl, idx in comps:
            # Dans la case « tire », un morceau dont le centre est devant le personnage est le tir.
            yy, xx = np.nonzero(lab[sl] == idx)
            cx = xx.mean() + sl[1].start
            # (marge de 8 px : un bout de main détaché juste au bord du corps reste avec le corps)
            if cut_id is not None:
                is_shot = idx == cut_id
            else:
                is_shot = idx != comps[0][2] and (cx > body[1].stop + 8 or sl[1].start > body[1].stop + 2)
            if k == cast and is_shot:
                shots.append((sl, idx))
            else:
                keep.append((sl, idx))
        frames.append(_paint(a, lab, keep, fill_enclosed))
        if shots:
            shot = _paint(a, lab, shots, fill_shot)
    return frames, shot


def _paint(a, lab, comps, fill):
    """Recopie les morceaux choisis dans une image à leur taille (avec 2 px de marge), puis remet le blanc."""
    x0 = min(sl[1].start for sl, _ in comps) - 2
    y0 = min(sl[0].start for sl, _ in comps) - 2
    x1 = max(sl[1].stop for sl, _ in comps) + 2
    y1 = max(sl[0].stop for sl, _ in comps) + 2
    img = np.zeros((y1 - y0, x1 - x0, 4))
    for sl, idx in comps:
        ys, xs = slice(sl[0].start, sl[0].stop), slice(sl[1].start, sl[1].stop)
        m = lab[ys, xs] == idx
        dst = img[ys.start - y0:ys.stop - y0, xs.start - x0:xs.stop - x0]
        dst[m] = a[ys, xs][m]
    fill(img)
    return img, x0, y0


def to_image(arr):
    return Image.fromarray((np.clip(arr, 0, 1) * 255).round().astype(np.uint8), 'RGBA')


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
    # Palette réduite, comme du vrai pixel art : des fichiers bien plus légers.
    return img.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)


def read_meta():
    """La description actuelle (pour les personnages sans planche détourée)."""
    with open(os.path.join(PUBLIC, 'persos.js'), encoding='utf-8') as f:
        js = f.read()
    m = re.search(r'COMBAT_PERSOS = (\{.*?\n  \});', js, re.S)
    return json.loads(m.group(1))


def main(srcs, out, contact_path):
    os.makedirs(out, exist_ok=True)
    files = sorted(os.path.join(d, f) for d in srcs for f in os.listdir(d)
                   if f.lower().endswith(('.png', '.webp')))
    sheets = {}
    for n, prefix in SHEETS.items():
        found = [f for f in files if os.path.basename(f).startswith(prefix)]
        if not found:
            sys.exit('Planche %d introuvable (fichier commençant par %s)' % (n, prefix))
        sheets[n] = load_sheet(found[0])
    bands = {n: row_bands(a) for n, a in sheets.items()}
    old = read_meta()
    meta, strips, contact = {}, {}, []
    for cid, label, sn, row, color, roles, skip in CHARS:
        if sn is None:
            meta[cid] = old[cid]
            strip = Image.open(os.path.join(PUBLIC, cid + '.png')).convert('RGBA')
            tir = os.path.join(PUBLIC, cid + '-tir.png')
            strips[cid] = (strip, Image.open(tir).convert('RGBA') if os.path.exists(tir) else None)
            if out != PUBLIC:
                strip.save(os.path.join(out, cid + '.png'))
            contact.append(strip)
            print(cid, '(gardé)')
            continue
        a = sheets[sn]
        bs = bands[sn]
        y0, y1 = bs[row]
        remove_shadows(a, y0, y1)
        # Un morceau appartient à la ligne si son centre tombe entre les milieux des intervalles voisins.
        top = (bs[row - 1][1] + y0) // 2 if row > 0 else y0 - 30
        bottom = (y1 + bs[row + 1][0]) // 2 if row + 1 < len(bs) else a.shape[0]
        frames, shot = cut_row(a, top, bottom, (y0, y1), skip, roles['cast'], SHOT_CUT.get(cid))
        # Même cadre pour toutes les poses : la réunion des boîtes, dans le repère de la case.
        boxes = []
        for k, f in enumerate(frames):
            if f is not None:
                img, fx, fy = f
                rx, ry = fx - COLS[k][0], fy
                boxes.append((rx, ry, rx + img.shape[1], ry + img.shape[0]))
        ux0 = min(b[0] for b in boxes)
        uy0 = min(b[1] for b in boxes)
        ux1 = max(b[2] for b in boxes)
        uy1 = max(b[3] for b in boxes)
        fw, fh = ux1 - ux0, uy1 - uy0
        strip = np.zeros((fh, fw * len(frames), 4))
        for k, f in enumerate(frames):
            if f is None:
                continue
            img, fx, fy = f
            px, py = fx - COLS[k][0] - ux0 + k * fw, fy - uy0
            strip[py:py + img.shape[0], px:px + img.shape[1]] = img
        strip_img = to_image(strip)
        small(strip_img).save(os.path.join(out, cid + '.png'), optimize=True)
        # Le point d'appui : le milieu des pieds de la pose de repos.
        idle = to_image(strip[:, roles['idle'] * fw:(roles['idle'] + 1) * fw])
        ib = idle.getbbox()
        entry = {
            'label': label, 'color': color, 'fw': fw, 'fh': fh, 'n': len(frames),
            'footX': round((ib[0] + ib[2]) / 2, 1), 'footY': ib[3], 'height': ib[3] - ib[1],
            'roles': roles
        }
        shot_img = None
        if shot is not None:
            shot_img = to_image(shot[0])
            shot_img = shot_img.crop(shot_img.getbbox())
            small(shot_img).save(os.path.join(out, cid + '-tir.png'), optimize=True)
            entry['shot'] = [shot_img.width, shot_img.height]
        elif os.path.exists(os.path.join(out, cid + '-tir.png')):
            os.remove(os.path.join(out, cid + '-tir.png'))
        meta[cid] = entry
        strips[cid] = (strip_img, shot_img)
        contact.append(strip_img)
        print(cid, fw, 'x', fh, 'tir %dx%d' % shot_img.size if shot_img is not None else '')
    for v in VARIANTS:
        vid, label, base, shift, color = v[:5]
        skin_max = v[5] if len(v) > 5 else 0.62
        if next(c for c in CHARS if c[0] == base)[2] is None:
            # Variante d'un personnage gardé : on garde aussi la variante.
            meta[vid] = old[vid]
            if out != PUBLIC:
                Image.open(os.path.join(PUBLIC, vid + '.png')).save(os.path.join(out, vid + '.png'))
            contact.append(Image.open(os.path.join(PUBLIC, vid + '.png')).convert('RGBA'))
            continue
        strip, shot_img = strips[base]
        vs = recolor(strip, shift, skin_max)
        small(vs).save(os.path.join(out, vid + '.png'), optimize=True)
        entry = dict(meta[base])
        entry['label'] = label
        entry['color'] = color
        if shot_img is not None:
            small(recolor(shot_img, shift, skin_max)).save(os.path.join(out, vid + '-tir.png'), optimize=True)
        elif os.path.exists(os.path.join(out, vid + '-tir.png')):
            os.remove(os.path.join(out, vid + '-tir.png'))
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
    with open(os.path.join(out, 'persos.js'), 'w', encoding='utf-8') as f:
        f.write(js)
    # Planche contact pour vérifier les découpes à l'œil (hors du projet).
    if contact_path:
        W = max(s.width for s in contact)
        H = sum(s.height + 6 for s in contact)
        sheet = Image.new('RGBA', (W, H), (40, 140, 90, 255))
        y = 0
        for s in contact:
            sheet.alpha_composite(s, (0, y))
            y += s.height + 6
        sheet.save(contact_path)


if __name__ == '__main__':
    args = sys.argv[1:]
    out, contact = PUBLIC, None
    if '--out' in args:
        i = args.index('--out')
        out = args[i + 1]
        del args[i:i + 2]
    if '--contact' in args:
        i = args.index('--contact')
        contact = args[i + 1]
        del args[i:i + 2]
    main(args, out, contact)
