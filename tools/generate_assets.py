#!/usr/bin/env python3
"""Corrida Atômika: procedural pixel-art generator (Pillow only, no downloads).

Reads src/games/corrida-atomika/data/characters.json and, when present, assets/source/photos/<id>.jpg
(only for the line-up). Writes, under src/games/corrida-atomika/assets/:
  atlas.png + atlas.json  portraits 64x64, race sprites 24x28 (l/c/r + 4 spin), podium 48x64 (4 frames),
                          kart parts, items, hazards, deco, road/dust tiles
  bg-<phase>.png          180x320 parallax background per phase
  icon.png                favicon
Rerun after changing a photo:  python3 tools/generate_assets.py
All art is original: drawn here with simple shapes from a shared global palette (max 16 colors per character).
"""
import json
import math
import random
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
GAME = ROOT / 'src' / 'games' / 'corrida-atomika'
OUT = GAME / 'assets'
PHOTOS = ROOT / 'assets' / 'source' / 'photos'

# ---------------------------------------------------------------- global palette
BASE = {
    'outline': '#1a1420', 'black': '#101018', 'white': '#ffffff', 'w1': '#e6e8f2', 'w2': '#c2c6da', 'w3': '#8e93ad',
    'skin1': '#f6d2b0', 'skin2': '#e0ae88', 'skin3': '#b97c58', 'cheek': '#f09a8a', 'eye': '#2a1e28',
    'hair1': '#2a1e18', 'hair2': '#5a3a24', 'hair3': '#8a5a34', 'gray1': '#d8d8e0', 'gray2': '#a0a0b0',
    'brown1': '#8a5e38', 'brown2': '#6a4628', 'brown3': '#4a2e1a', 'rope': '#efe2c0',
    'blue1': '#3b6fd8', 'blue2': '#1e3a80', 'gold': '#ffd23f', 'gold2': '#c8962a', 'mouth': '#b04a4a',
    'visor': '#202a44', 'visor2': '#5a7ab8', 'tire': '#22222c', 'tire2': '#3c3c48', 'metal': '#9aa0b4', 'metal2': '#5a6074',
    'red': '#e23b3b', 'flame1': '#ffd23f', 'flame2': '#ff7a1a', 'flame3': '#ffffff', 'cyan': '#7fe8ff', 'cyan2': '#2fa8d0',
    'purple1': '#a855f7', 'purple2': '#5a2a8a', 'purple3': '#1a0a2a', 'pink': '#ff7ac6', 'rock1': '#a0705a', 'rock2': '#6e4636',
    'rock3': '#4a2c22', 'green': '#5fa24a', 'shield': '#9ff0ff',
}
PALETTE = dict(BASE)


def hexrgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def C(name, a=255):
    return hexrgb(PALETTE[name]) + (a,)


def shade(hexcol, f):
    r, g, b = hexrgb(hexcol)
    return '#%02x%02x%02x' % (min(255, int(r * f)), min(255, int(g * f)), min(255, int(b * f)))


def new(w, h):
    return Image.new('RGBA', (w, h), (0, 0, 0, 0))


def outline(img, col='outline'):
    """1 px clean outline around opaque pixels (4-neighbourhood)."""
    w, h = img.size
    px = img.load()
    src = img.copy().load()
    oc = C(col)
    for y in range(h):
        for x in range(w):
            if src[x, y][3] > 0:
                continue
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = x + dx, y + dy
                if 0 <= nx < w and 0 <= ny < h and src[nx, ny][3] > 200 and src[nx, ny][:3] != oc[:3]:
                    px[x, y] = oc
                    break
    return img


def pixels(img):
    return img.get_flattened_data() if hasattr(img, 'get_flattened_data') else img.getdata()


def count_colors(img):
    return len({p for p in pixels(img) if p[3] > 0})


def nearest_palette(rgb, pal):
    best, bd = None, 1e18
    for p in pal:
        d = (rgb[0] - p[0]) ** 2 * 3 + (rgb[1] - p[1]) ** 2 * 4 + (rgb[2] - p[2]) ** 2 * 2
        if d < bd:
            best, bd = p, d
    return best


def limit_colors(img, max_colors=16):
    """Keeps at most max_colors (most used), remapping the rest to the nearest kept color."""
    from collections import Counter
    cnt = Counter(p[:3] for p in pixels(img) if p[3] > 0)
    if len(cnt) <= max_colors:
        return img
    keep = [c for c, _ in cnt.most_common(max_colors)]
    out = img.copy()
    px = out.load()
    for y in range(img.height):
        for x in range(img.width):
            p = px[x, y]
            if p[3] > 0 and p[:3] not in keep:
                px[x, y] = nearest_palette(p[:3], keep) + (p[3],)
    return out


# ---------------------------------------------------------------- tiny font for initials on helmets
FONT = {
    'A': '010101111101101', 'B': '110101110101110', 'C': '011100100100011', 'D': '110101101101110', 'E': '111100110100111',
    'F': '111100110100100', 'G': '011100101101011', 'H': '101101111101101', 'I': '111010010010111', 'J': '001001001101010',
    'K': '101101110101101', 'L': '100100100100111', 'M': '101111111101101', 'N': '110101101101101', 'O': '010101101101010',
    'P': '110101110100100', 'R': '110101110101101', 'S': '011100010001110', 'T': '111010010010010', 'U': '101101101101111',
    'V': '101101101101010', 'W': '101101111111101', 'X': '101101010101101', 'Y': '101101010010010', 'Z': '111001010100111',
}


def text(img, s, x, y, col, scale=1):
    d = ImageDraw.Draw(img)
    for i, ch in enumerate(s):
        g = FONT.get(ch.upper())
        if not g:
            continue
        for k, bit in enumerate(g):
            if bit == '1':
                px, py = x + i * 4 * scale + (k % 3) * scale, y + (k // 3) * scale
                d.rectangle([px, py, px + scale - 1, py + scale - 1], fill=col)


# ---------------------------------------------------------------- portraits 64x64
def face(d, cx, cy, rx=11, ry=13, skin='skin1', older=False, smile=True):
    d.ellipse([cx - rx, cy - ry, cx + rx, cy + ry], fill=C(skin))
    d.ellipse([cx - rx + 2, cy + 2, cx - rx + 5, cy + 5], fill=C('cheek'))
    d.ellipse([cx + rx - 5, cy + 2, cx + rx - 2, cy + 5], fill=C('cheek'))
    for ex in (cx - 5, cx + 4):
        d.rectangle([ex, cy - 3, ex + 1, cy], fill=C('eye'))
        d.point((ex + 1, cy - 3), fill=C('white'))
    if older:
        d.line([cx - 7, cy - 6, cx - 3, cy - 6], fill=C('skin2'))
        d.line([cx + 3, cy - 6, cx + 7, cy - 6], fill=C('skin2'))
        d.point((cx - 8, cy + 1), fill=C('skin2'))
        d.point((cx + 8, cy + 1), fill=C('skin2'))
    if smile:
        d.line([cx - 3, cy + 6, cx + 3, cy + 6], fill=C('mouth'))
        d.point((cx - 4, cy + 5), fill=C('mouth'))
        d.point((cx + 4, cy + 5), fill=C('mouth'))
    d.point((cx, cy + 2), fill=C('skin2'))


def portrait_faustina():
    im = new(64, 64)
    d = ImageDraw.Draw(im)
    d.rectangle([8, 50, 55, 63], fill=C('w1'))                    # white habit (shoulders)
    d.ellipse([10, 4, 54, 62], fill=C('w1'))                      # white veil
    d.ellipse([12, 6, 52, 40], fill=C('white'))
    d.polygon([(10, 34), (20, 62), (8, 63)], fill=C('w2'))        # veil folds
    d.polygon([(54, 34), (44, 62), (56, 63)], fill=C('w2'))
    d.ellipse([18, 14, 46, 50], fill=C('w2'))                     # coif around the face
    face(d, 32, 33, 11, 13)
    d.rectangle([22, 18, 42, 21], fill=C('white'))               # band on the forehead
    d.line([30, 54, 34, 54], fill=C('w3'))
    return im


def portrait_teresa():
    im = new(64, 64)
    d = ImageDraw.Draw(im)
    d.rectangle([8, 50, 55, 63], fill=C('white'))
    d.ellipse([10, 5, 54, 62], fill=C('white'))                   # white sari over the head
    d.polygon([(10, 36), (22, 63), (8, 63)], fill=C('w1'))
    d.polygon([(54, 36), (42, 63), (56, 63)], fill=C('w1'))
    # three blue stripes along the sari border, framing the face
    d.ellipse([13, 13, 51, 55], fill=C('blue1'))
    d.ellipse([15, 15, 49, 53], fill=C('white'))
    d.ellipse([16, 16, 48, 52], fill=C('blue1'))
    d.ellipse([17, 17, 47, 51], fill=C('white'))
    d.ellipse([18, 18, 46, 50], fill=C('blue1'))
    d.ellipse([19, 19, 45, 49], fill=C('white'))
    d.rectangle([14, 56, 50, 57], fill=C('blue1'))               # border on the shoulders
    d.rectangle([14, 59, 50, 59], fill=C('blue1'))
    face(d, 32, 34, 12, 14, skin='skin2', older=True)
    return im


def portrait_jp2():
    im = new(64, 64)
    d = ImageDraw.Draw(im)
    d.rectangle([8, 52, 55, 63], fill=C('white'))                 # white cassock
    d.ellipse([6, 47, 58, 70], fill=C('w1'))                      # shoulder cape
    d.line([32, 50, 32, 63], fill=C('w2'))
    d.rectangle([31, 56, 33, 62], fill=C('gold'))                 # pectoral cross
    d.rectangle([29, 58, 35, 59], fill=C('gold'))
    d.ellipse([17, 12, 47, 46], fill=C('gray1'))                  # white-gray hair
    face(d, 32, 31, 12, 14, older=True)
    d.ellipse([22, 9, 42, 19], fill=C('white'))                   # zucchetto
    d.rectangle([22, 15, 42, 18], fill=(0, 0, 0, 0))
    d.ellipse([22, 9, 42, 19], outline=None)
    d.chord([22, 9, 42, 21], 180, 360, fill=C('white'))
    d.line([24, 15, 40, 15], fill=C('w2'))
    return im


def portrait_francis():
    im = new(64, 64)
    d = ImageDraw.Draw(im)
    d.rectangle([8, 50, 55, 63], fill=C('brown1'))                # brown habit
    d.ellipse([8, 42, 56, 66], fill=C('brown2'))                  # hood resting on the shoulders
    d.ellipse([14, 44, 50, 60], fill=C('brown1'))
    d.line([20, 58, 30, 63], fill=C('rope'))                      # cord
    d.line([21, 58, 31, 63], fill=C('rope'))
    d.ellipse([18, 10, 46, 44], fill=C('hair2'))                  # hair
    face(d, 32, 31, 11, 13, skin='skin2')
    d.ellipse([24, 10, 40, 18], fill=C('skin2'))                  # tonsure
    d.polygon([(22, 36), (42, 36), (38, 46), (32, 48), (26, 46)], fill=C('hair2'))   # short beard
    d.rectangle([28, 38, 36, 39], fill=C('skin2'))
    d.line([29, 39, 35, 39], fill=C('mouth'))
    for ex in (27, 36):
        d.rectangle([ex, 28, ex + 1, 31], fill=C('eye'))
    return im


def portrait_helmet(ch):
    """Line-up placeholder (no photo): original racing helmet with the initials. Never a likeness of the person."""
    im = new(64, 64)
    d = ImageDraw.Draw(im)
    kc, ac = ch['kartColor'], ch['accentColor']
    PALETTE['k_' + ch['id']] = kc
    d.rectangle([8, 50, 55, 63], fill=hexrgb(kc) + (255,))          # racing suit
    d.rectangle([28, 50, 35, 63], fill=hexrgb(ac) + (255,))
    d.ellipse([12, 6, 52, 52], fill=hexrgb(kc) + (255,))            # helmet
    d.ellipse([15, 8, 49, 30], fill=hexrgb(shade(kc, 1.2)) + (255,))
    d.rectangle([30, 6, 34, 26], fill=hexrgb(ac) + (255,))          # stripe
    d.rounded_rectangle([16, 26, 48, 42], radius=5, fill=C('visor'))   # visor
    d.line([20, 29, 30, 29], fill=C('visor2'))
    d.line([20, 30, 26, 30], fill=C('visor2'))
    d.rectangle([12, 44, 52, 48], fill=hexrgb(shade(kc, 0.7)) + (255,))
    ini = ch.get('initials', '')[:2]
    text(im, ini, 32 - (len(ini) * 8 - 2) // 2, 12, C('white') if ac.lower() != '#ffffff' else C('outline'), 2)
    return im


def portrait_from_photo(path, ch):
    """Photo -> 64x64 pixel portrait: center crop (upper part = face), box downscale, nearest to 64, max 16 colors
    mapped to the global palette plus the character colors, round mask and 1 px outline."""
    src = Image.open(path).convert('RGB')
    w, h = src.size
    side = min(w, h)
    left, top = (w - side) // 2, max(0, int((h - side) * 0.2))
    src = src.crop((left, top, left + side, top + side))
    small = src.resize((32, 32), Image.BOX).resize((64, 64), Image.NEAREST)
    q = small.quantize(colors=16, method=Image.Quantize.MEDIANCUT).convert('RGB')
    pal = [hexrgb(v) for v in PALETTE.values()]
    im = new(64, 64)
    px, qp = im.load(), q.load()
    for y in range(64):
        for x in range(64):
            if (x - 31.5) ** 2 / 30 ** 2 + (y - 33) ** 2 / 31 ** 2 <= 1:
                px[x, y] = nearest_palette(qp[x, y], pal) + (255,)
    return outline(limit_colors(im, 15))


def portrait(ch):
    photo = PHOTOS / f"{ch['id']}.jpg"
    if ch['kind'] == 'lineup' and photo.exists():
        return portrait_from_photo(photo, ch), True
    fn = {'santa-faustina': portrait_faustina, 'santa-teresa-de-calcuta': portrait_teresa,
          'sao-joao-paulo-ii': portrait_jp2, 'sao-francisco-de-assis': portrait_francis}.get(ch['id'])
    im = fn() if fn else portrait_helmet(ch)
    return outline(im), False


# ---------------------------------------------------------------- race sprites 24x28 (seen from behind, slightly above)
def driver_back(d, ch, ox, oy):
    """Driver seen from behind: head/shoulders occupy ~12x14 above the kart."""
    cid = ch['id']
    if cid == 'santa-faustina':
        d.ellipse([ox + 5, oy + 1, ox + 18, oy + 17], fill=C('white'))
        d.rectangle([ox + 4, oy + 10, ox + 19, oy + 16], fill=C('w1'))
        d.line([ox + 11, oy + 4, ox + 11, oy + 15], fill=C('w2'))
    elif cid == 'santa-teresa-de-calcuta':
        d.ellipse([ox + 5, oy + 1, ox + 18, oy + 17], fill=C('white'))
        d.rectangle([ox + 4, oy + 10, ox + 19, oy + 16], fill=C('white'))
        d.line([ox + 4, oy + 13, ox + 19, oy + 13], fill=C('blue1'))
        d.line([ox + 4, oy + 15, ox + 19, oy + 15], fill=C('blue1'))
    elif cid == 'sao-joao-paulo-ii':
        d.rectangle([ox + 4, oy + 11, ox + 19, oy + 16], fill=C('white'))
        d.ellipse([ox + 6, oy + 2, ox + 17, oy + 13], fill=C('gray1'))
        d.ellipse([ox + 8, oy + 2, ox + 15, oy + 6], fill=C('white'))
    elif cid == 'sao-francisco-de-assis':
        d.rectangle([ox + 4, oy + 11, ox + 19, oy + 16], fill=C('brown1'))
        d.ellipse([ox + 6, oy + 2, ox + 17, oy + 13], fill=C('hair2'))
        d.ellipse([ox + 9, oy + 3, ox + 14, oy + 6], fill=C('skin2'))
        d.polygon([(ox + 7, oy + 11), (ox + 16, oy + 11), (ox + 11, oy + 16)], fill=C('brown2'))   # hood
    else:
        kc, ac = ch['kartColor'], ch['accentColor']
        d.rectangle([ox + 4, oy + 11, ox + 19, oy + 16], fill=hexrgb(kc) + (255,))
        d.ellipse([ox + 6, oy + 1, ox + 17, oy + 13], fill=hexrgb(kc) + (255,))
        d.rectangle([ox + 11, oy + 1, ox + 12, oy + 12], fill=hexrgb(ac) + (255,))


def driver_front(d, ch, ox, oy):
    cid = ch['id']
    if ch['kind'] == 'lineup':
        driver_back(d, ch, ox, oy)
        d.rectangle([ox + 8, oy + 6, ox + 15, oy + 9], fill=C('visor'))
        return
    hood = {'santa-faustina': 'white', 'santa-teresa-de-calcuta': 'white', 'sao-joao-paulo-ii': 'gray1', 'sao-francisco-de-assis': 'hair2'}[cid]
    body = {'santa-faustina': 'w1', 'santa-teresa-de-calcuta': 'white', 'sao-joao-paulo-ii': 'white', 'sao-francisco-de-assis': 'brown1'}[cid]
    d.rectangle([ox + 4, oy + 11, ox + 19, oy + 16], fill=C(body))
    d.ellipse([ox + 5, oy + 1, ox + 18, oy + 15], fill=C(hood))
    d.ellipse([ox + 8, oy + 4, ox + 15, oy + 12], fill=C('skin1'))
    d.point((ox + 10, oy + 7), fill=C('eye'))
    d.point((ox + 13, oy + 7), fill=C('eye'))
    if cid == 'santa-teresa-de-calcuta':
        d.arc([ox + 6, oy + 2, ox + 17, oy + 14], 180, 360, fill=C('blue1'))
    if cid == 'sao-joao-paulo-ii':
        d.ellipse([ox + 8, oy + 1, ox + 15, oy + 4], fill=C('white'))


def kart_back(d, ch, skew=0):
    kc, ac = hexrgb(ch['kartColor']) + (255,), hexrgb(ch['accentColor']) + (255,)
    dark = hexrgb(shade(ch['kartColor'], 0.65)) + (255,)
    # rear wheels
    d.rectangle([0 + skew, 19, 4 + skew, 27], fill=C('tire'))
    d.rectangle([19 + skew, 19, 23 + skew, 27], fill=C('tire'))
    d.line([1 + skew, 21, 3 + skew, 21], fill=C('tire2'))
    d.line([20 + skew, 21, 22 + skew, 21], fill=C('tire2'))
    # body
    d.polygon([(4 + skew * 2, 15), (19 + skew * 2, 15), (21 + skew, 25), (2 + skew, 25)], fill=kc)
    d.rectangle([3 + skew, 22, 20 + skew, 25], fill=dark)
    d.rectangle([8 + skew, 19, 15 + skew, 21], fill=ac)                # number plate
    d.rectangle([5 + skew, 26, 7 + skew, 27], fill=C('metal2'))        # exhausts
    d.rectangle([16 + skew, 26, 18 + skew, 27], fill=C('metal2'))
    d.line([4 + skew * 2, 15, 19 + skew * 2, 15], fill=C('metal'))


def race_frame(ch, mode):
    im = new(24, 28)
    d = ImageDraw.Draw(im)
    if mode in ('c', 'l', 'r'):
        skew = {'c': 0, 'l': -1, 'r': 1}[mode]
        driver_back(d, ch, skew, 0)
        kart_back(d, ch, skew)
    elif mode == 'spin1' or mode == 'spin3':
        kc = hexrgb(ch['kartColor']) + (255,)
        driver_back(d, ch, 0, 1)
        d.rounded_rectangle([1, 17, 22, 24], radius=2, fill=kc)              # side view
        d.ellipse([1, 21, 7, 27], fill=C('tire'))
        d.ellipse([16, 21, 22, 27], fill=C('tire'))
        d.rectangle([9, 18, 14, 20], fill=hexrgb(ch['accentColor']) + (255,))
        if mode == 'spin3':
            im = im.transpose(Image.FLIP_LEFT_RIGHT)
    elif mode == 'spin2':
        driver_front(d, ch, 0, 0)
        kart_back(d, ch, 0)
        d.rectangle([7, 16, 16, 18], fill=C('metal'))                        # front bumper
    else:
        driver_back(d, ch, 0, 0)
        kart_back(d, ch, 0)
    return outline(im)


# ---------------------------------------------------------------- podium 48x64 (4 celebration frames)
def outfit_colors(ch):
    return {'santa-faustina': ('w1', 'white'), 'santa-teresa-de-calcuta': ('white', 'blue1'),
            'sao-joao-paulo-ii': ('white', 'gold'), 'sao-francisco-de-assis': ('brown1', 'rope')}.get(ch['id'])


def podium_frame(ch, head, frame):
    im = new(48, 64)
    d = ImageDraw.Draw(im)
    lift = 3 if frame == 2 else 0
    oc = outfit_colors(ch)
    if oc:
        body, trim = C(oc[0]), C(oc[1])
    else:
        body, trim = hexrgb(ch['kartColor']) + (255,), hexrgb(ch['accentColor']) + (255,)
    by = 34 - lift
    d.polygon([(14, by), (34, by), (38, 60 - lift), (10, 60 - lift)], fill=body)        # robe / suit
    if ch['id'] == 'santa-teresa-de-calcuta':
        d.line([10, 57 - lift, 38, 57 - lift], fill=trim)
        d.line([11, 55 - lift, 37, 55 - lift], fill=trim)
    elif ch['id'] == 'sao-francisco-de-assis':
        d.line([14, by + 8, 34, by + 8], fill=trim)
        d.line([22, by + 8, 20, by + 18], fill=trim)
    elif ch['id'] == 'sao-joao-paulo-ii':
        d.rectangle([23, by + 4, 25, by + 10], fill=trim)
        d.rectangle([21, by + 6, 27, by + 7], fill=trim)
    else:
        d.rectangle([22, by, 26, 60 - lift], fill=trim)
    d.rectangle([16, 60 - lift, 21, 63 - lift], fill=C('hair1'))                       # feet
    d.rectangle([27, 60 - lift, 32, 63 - lift], fill=C('hair1'))
    # arms: 0 down, 1 both up, 2 jump with both up, 3 one arm waving
    arm = body
    hand = C('skin1')
    if frame == 0:
        d.rectangle([9, by + 2, 13, by + 16], fill=arm); d.rectangle([35, by + 2, 39, by + 16], fill=arm)
        d.rectangle([9, by + 16, 13, by + 19], fill=hand); d.rectangle([35, by + 16, 39, by + 19], fill=hand)
    elif frame in (1, 2):
        d.polygon([(13, by + 2), (9, by + 2), (3, by - 12), (7, by - 13)], fill=arm)
        d.polygon([(35, by + 2), (39, by + 2), (45, by - 12), (41, by - 13)], fill=arm)
        d.rectangle([3, by - 16, 7, by - 12], fill=hand); d.rectangle([41, by - 16, 45, by - 12], fill=hand)
    else:
        d.rectangle([9, by + 2, 13, by + 16], fill=arm); d.rectangle([9, by + 16, 13, by + 19], fill=hand)
        d.polygon([(35, by + 2), (39, by + 2), (45, by - 12), (41, by - 13)], fill=arm)
        d.rectangle([41, by - 16, 45, by - 12], fill=hand)
    hs = head.resize((32, 32), Image.NEAREST)
    im.alpha_composite(hs, (8, 4 - lift))
    return outline(limit_colors(im, 16))


# ---------------------------------------------------------------- items, hazards, decor
def item_icon(kind):
    im = new(16, 16)
    d = ImageDraw.Draw(im)
    if kind == 'turbo':
        d.polygon([(8, 1), (12, 6), (12, 11), (4, 11), (4, 6)], fill=C('white'))
        d.polygon([(8, 1), (12, 6), (4, 6)], fill=C('red'))
        d.rectangle([7, 6, 9, 8], fill=C('cyan2'))
        d.polygon([(3, 9), (5, 11), (3, 13)], fill=C('red')); d.polygon([(13, 9), (11, 11), (13, 13)], fill=C('red'))
        d.polygon([(5, 12), (11, 12), (8, 15)], fill=C('flame2')); d.point((8, 13), fill=C('flame1'))
    elif kind == 'shield':
        d.ellipse([1, 1, 14, 14], fill=C('shield', 255)); d.ellipse([3, 3, 12, 12], fill=C('cyan2'))
        d.ellipse([4, 4, 11, 11], fill=C('shield')); d.rectangle([4, 4, 6, 5], fill=C('white'))
    elif kind == 'comet':
        d.polygon([(1, 14), (8, 5), (11, 8)], fill=C('cyan2')); d.polygon([(3, 13), (9, 7), (10, 9)], fill=C('cyan'))
        d.ellipse([8, 2, 14, 8], fill=C('white')); d.ellipse([9, 3, 13, 7], fill=C('cyan'))
    elif kind == 'blackhole':
        d.ellipse([0, 4, 15, 12], fill=C('purple1')); d.ellipse([3, 3, 12, 12], fill=C('purple2'))
        d.ellipse([5, 5, 10, 10], fill=C('purple3')); d.point((11, 5), fill=C('white'))
    elif kind == 'pulse':
        for a in range(8):
            ang = a * math.pi / 4
            d.line([8 + math.cos(ang) * 4, 8 + math.sin(ang) * 4, 8 + math.cos(ang) * 7, 8 + math.sin(ang) * 7], fill=C('flame2'))
        d.ellipse([4, 4, 11, 11], fill=C('gold')); d.rectangle([6, 6, 7, 7], fill=C('white'))
    return outline(im)


def box(frame):
    im = new(14, 14)
    d = ImageDraw.Draw(im)
    d.rectangle([1, 1, 12, 12], fill=C('gold' if frame == 0 else 'flame1'))
    d.rectangle([2, 2, 11, 11], fill=C('white' if frame else 'gold'))
    d.rectangle([3, 3, 10, 10], fill=C('gold2'))
    # four-pointed sparkle (light)
    d.line([6, 4, 6, 9], fill=C('white')); d.line([7, 4, 7, 9], fill=C('white'))
    d.line([4, 6, 9, 6], fill=C('white')); d.line([4, 7, 9, 7], fill=C('white'))
    return outline(im)


def comet(frame):
    im = new(10, 14)
    d = ImageDraw.Draw(im)
    d.polygon([(5, 13), (2, 6), (8, 6)], fill=C('cyan2' if frame else 'cyan'))
    d.ellipse([2, 1, 8, 7], fill=C('white')); d.ellipse([3, 2, 7, 6], fill=C('cyan'))
    return outline(im)


def hole(frame):
    im = new(20, 12)
    d = ImageDraw.Draw(im)
    d.ellipse([0, 1, 19, 11], fill=C('purple1')); d.ellipse([3, 2, 16, 10], fill=C('purple2')); d.ellipse([6, 3, 13, 9], fill=C('purple3'))
    for i in range(4):
        a = i * math.pi / 2 + frame * math.pi / 4
        d.point((int(10 + math.cos(a) * 7), int(6 + math.sin(a) * 3)), fill=C('pink'))
    return outline(im)


def asteroid(frame):
    im = new(18, 18)
    d = ImageDraw.Draw(im)
    d.polygon([(4, 1), (12, 0), (17, 6), (16, 14), (9, 17), (2, 15), (0, 7)], fill=C('rock1'))
    d.polygon([(9, 17), (16, 14), (17, 8), (12, 12)], fill=C('rock2'))
    d.ellipse([4, 4, 8, 7], fill=C('rock2')); d.ellipse([10, 9, 13, 12], fill=C('rock3')); d.point((5, 3), fill=C('skin2'))
    im = outline(im)
    return im.transpose(Image.FLIP_LEFT_RIGHT) if frame else im


def shield_bubble():
    im = new(30, 30)
    d = ImageDraw.Draw(im)
    d.ellipse([0, 0, 29, 29], outline=C('shield', 230), width=2)
    d.ellipse([3, 3, 26, 26], fill=C('shield', 50))
    d.arc([5, 4, 20, 18], 200, 280, fill=C('white', 230), width=2)
    return im


def flame(frame):
    im = new(10, 8)
    d = ImageDraw.Draw(im)
    h = 7 if frame else 5
    for x0 in (1, 6):
        d.polygon([(x0, 0), (x0 + 3, 0), (x0 + 1, h)], fill=C('flame2'))
        d.line([x0 + 1, 0, x0 + 1, h - 2], fill=C('flame1'))
    return im


def crown():
    im = new(16, 12)
    d = ImageDraw.Draw(im)
    d.polygon([(1, 4), (4, 7), (8, 1), (12, 7), (15, 4), (14, 11), (2, 11)], fill=C('gold'))
    d.rectangle([2, 9, 13, 10], fill=C('gold2'))
    d.point((8, 6), fill=C('red')); d.point((4, 9), fill=C('cyan')); d.point((12, 9), fill=C('cyan'))
    return outline(im)


def trophy():
    im = new(16, 16)
    d = ImageDraw.Draw(im)
    d.rectangle([4, 1, 11, 7], fill=C('gold')); d.ellipse([4, 4, 11, 10], fill=C('gold'))
    d.arc([0, 2, 6, 8], 90, 270, fill=C('gold2')); d.arc([9, 2, 15, 8], 270, 90, fill=C('gold2'))
    d.rectangle([7, 10, 8, 12], fill=C('gold2')); d.rectangle([4, 13, 11, 15], fill=C('brown2'))
    d.point((6, 3), fill=C('white'))
    return outline(im)


def tile_road(phase, seed):
    im = Image.new('RGBA', (16, 16), hexrgb(phase['palette']['road']) + (255,))
    rnd = random.Random(seed)
    px = im.load()
    a, b = hexrgb(phase['palette']['roadAlt']), hexrgb(shade(phase['palette']['road'], 1.12))
    for _ in range(26):
        px[rnd.randrange(16), rnd.randrange(16)] = (a if rnd.random() < 0.6 else b) + (255,)
    return im


def tile_dust():
    im = Image.new('RGBA', (16, 16), C('purple2'))
    rnd = random.Random(7)
    px = im.load()
    for y in range(16):
        for x in range(16):
            if (x + y) % 2 == 0:
                px[x, y] = C('purple1')
    for _ in range(6):
        px[rnd.randrange(16), rnd.randrange(16)] = C('pink')
    px[5, 5] = C('white')
    return im


def deco(phase_id, k):
    if phase_id == 'orbita' and k == 0:      # blue planet with a ring
        im = new(56, 40); d = ImageDraw.Draw(im)
        d.ellipse([12, 4, 44, 36], fill=C('blue1')); d.ellipse([16, 6, 40, 30], fill=hexrgb('#4fa3e0') + (255,))
        d.ellipse([18, 12, 26, 18], fill=C('green')); d.ellipse([30, 20, 38, 26], fill=C('green')); d.ellipse([20, 8, 24, 10], fill=C('white'))
        d.arc([0, 14, 55, 30], 340, 200, fill=C('w2'), width=2)
        return outline(im)
    if phase_id == 'orbita':                 # satellite
        im = new(22, 10); d = ImageDraw.Draw(im)
        d.rectangle([0, 3, 7, 6], fill=C('blue2')); d.rectangle([14, 3, 21, 6], fill=C('blue2'))
        d.line([1, 4, 6, 4], fill=C('cyan2')); d.line([15, 4, 20, 4], fill=C('cyan2'))
        d.rectangle([8, 2, 13, 7], fill=C('metal')); d.line([11, 0, 11, 2], fill=C('metal2'))
        return outline(im)
    if phase_id == 'nebulosa' and k == 0:    # pink nebula cloud (dithered)
        im = new(72, 40); px = im.load(); rnd = random.Random(3)
        for y in range(40):
            for x in range(72):
                v = math.exp(-(((x - 36) / 30) ** 2 + ((y - 20) / 14) ** 2) * 1.6) + rnd.random() * 0.25
                if v > 0.75 and (x + y) % 2 == 0: px[x, y] = C('pink', 200)
                elif v > 0.5 and (x + y) % 2 == 0: px[x, y] = C('purple1', 160)
                elif v > 0.35 and (x % 2 == 0 and y % 2 == 0): px[x, y] = C('purple2', 140)
        return im
    if phase_id == 'nebulosa':               # small star cluster
        im = new(16, 16); d = ImageDraw.Draw(im)
        for (x, y) in ((3, 4), (10, 2), (8, 9), (13, 12), (2, 13)):
            d.point((x, y), fill=C('white')); d.point((x + 1, y), fill=C('pink'))
        return im
    if phase_id == 'asteroides' and k == 0:  # red giant
        im = new(48, 48); d = ImageDraw.Draw(im)
        d.ellipse([2, 2, 45, 45], fill=hexrgb('#c8401a') + (255,)); d.ellipse([6, 4, 40, 36], fill=C('flame2'))
        d.ellipse([10, 8, 22, 16], fill=C('flame1'))
        return outline(im)
    im = new(14, 12); d = ImageDraw.Draw(im)  # far rock
    d.polygon([(2, 2), (10, 0), (13, 6), (9, 11), (1, 9)], fill=C('rock2')); d.point((5, 4), fill=C('rock1'))
    return outline(im)


def background(phase):
    W, H = 180, 320
    p = phase['palette']
    s1, s2 = hexrgb(p['space']), hexrgb(p['space2'])
    im = Image.new('RGBA', (W, H))
    px = im.load()
    rnd = random.Random(phase['id'])
    for y in range(H):
        band = max(0.0, 1 - abs(y / H - 0.18) * 3)
        base = tuple(int(s1[i] + (s2[i] - s1[i]) * band) for i in range(3))
        for x in range(W):
            # ordered dither between the two space colours, banded for a 16-bit look
            t = band * 4
            th = ((x & 1) * 2 + (y & 1) * 3) % 4
            col = s2 if (t - int(t)) * 4 > th and band > 0.05 else base
            px[x, y] = tuple(col) + (255,)
    if phase['id'] == 'nebulosa':
        for _ in range(5):
            cx, cy, r = rnd.randrange(W), rnd.randrange(H), rnd.randrange(20, 45)
            for y in range(max(0, cy - r), min(H, cy + r)):
                for x in range(max(0, cx - r), min(W, cx + r)):
                    if (x - cx) ** 2 + (y - cy) ** 2 < r * r and (x + y) % 3 == 0:
                        px[x, y] = hexrgb('#5b1e5f') + (255,)
    if phase['id'] == 'asteroides':
        for _ in range(26):
            cx, cy, r = rnd.randrange(W), rnd.randrange(H), rnd.randrange(2, 5)
            for y in range(max(0, cy - r), min(H, cy + r)):
                for x in range(max(0, cx - r), min(W, cx + r)):
                    if (x - cx) ** 2 + (y - cy) ** 2 < r * r:
                        px[x, y] = hexrgb('#3a1a10') + (255,)
    for _ in range(150):
        x, y = rnd.randrange(W), rnd.randrange(H)
        px[x, y] = (255, 255, 255, 255) if rnd.random() < 0.7 else hexrgb(p['accent']) + (255,)
    for _ in range(8):
        x, y = rnd.randrange(1, W - 1), rnd.randrange(1, H - 1)
        for dx, dy in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1)):
            px[x + dx, y + dy] = (255, 255, 255, 255) if (dx, dy) == (0, 0) else hexrgb(p['accent']) + (255,)
    return im


# ---------------------------------------------------------------- atlas packing
def pack(frames, width=512):
    items = sorted(frames.items(), key=lambda kv: (-kv[1].height, kv[0]))
    x = y = shelf = 0
    pos = {}
    for name, im in items:
        if x + im.width + 1 > width:
            x, y, shelf = 0, y + shelf + 1, 0
        pos[name] = (x, y)
        x += im.width + 1
        shelf = max(shelf, im.height)
    height = y + shelf + 1
    atlas = new(width, height)
    meta = {}
    for name, im in frames.items():
        px, py = pos[name]
        atlas.alpha_composite(im, (px, py))
        meta[name] = {'x': px, 'y': py, 'w': im.width, 'h': im.height}
    return atlas, meta


def main():
    chars = json.loads((GAME / 'data' / 'characters.json').read_text())['characters']
    phases = json.loads((GAME / 'data' / 'phases.json').read_text())['phases']
    for ch in chars:
        PALETTE['k_' + ch['id']] = ch['kartColor']
        PALETTE['a_' + ch['id']] = ch['accentColor']
        PALETTE['d_' + ch['id']] = shade(ch['kartColor'], 0.65)
    frames = {}
    report = []
    for ch in chars:
        head, from_photo = portrait(ch)
        head = limit_colors(head, 16)
        frames[f"portrait_{ch['id']}"] = head
        modes = {'c': 'c', 'l': 'l', 'r': 'r', 'spin0': 'c', 'spin1': 'spin1', 'spin2': 'spin2', 'spin3': 'spin3'}
        for name, mode in modes.items():
            frames[f"kart_{ch['id']}_{name}"] = limit_colors(race_frame(ch, mode), 16)
        for f in range(4):
            frames[f"podium_{ch['id']}_{f}"] = podium_frame(ch, head, f)
        used = max(count_colors(frames[k]) for k in frames if ch['id'] in k)
        report.append(f"  {ch['id']:26s} {'foto' if from_photo else 'arte original'}, até {used} cores por sprite")
    for k in ('turbo', 'shield', 'comet', 'blackhole', 'pulse'):
        frames[f'item_{k}'] = item_icon(k)
    for f in (0, 1):
        frames[f'box_{f}'] = box(f)
        frames[f'comet_{f}'] = comet(f)
        frames[f'hole_{f}'] = hole(f)
        frames[f'asteroid_{f}'] = asteroid(f)
        frames[f'flame_{f}'] = flame(f)
    frames['shield'] = shield_bubble()
    frames['crown'] = crown()
    frames['trophy'] = trophy()
    frames['tile_dust'] = tile_dust()
    for i, ph in enumerate(phases):
        frames[f"tile_road_{ph['id']}"] = tile_road(ph, i + 1)
        frames[f"deco_{ph['id']}_0"] = deco(ph['id'], 0)
        frames[f"deco_{ph['id']}_1"] = deco(ph['id'], 1)
    OUT.mkdir(parents=True, exist_ok=True)
    atlas, meta = pack(frames)
    atlas.save(OUT / 'atlas.png', optimize=True)
    (OUT / 'atlas.json').write_text(json.dumps({'meta': {'image': 'atlas.png', 'size': list(atlas.size),
                                                         'generator': 'tools/generate_assets.py'},
                                                'frames': meta}, indent=0, sort_keys=True))
    for ph in phases:
        background(ph).save(OUT / f"bg-{ph['id']}.png", optimize=True)
    icon = new(64, 64)
    icon.alpha_composite(frames['kart_sao-joao-paulo-ii_c'].resize((48, 56), Image.NEAREST), (8, 4))
    icon.save(OUT / 'icon.png')
    print(f'atlas {atlas.size[0]}x{atlas.size[1]}, {len(frames)} quadros')
    print('\n'.join(report))


if __name__ == '__main__':
    main()
