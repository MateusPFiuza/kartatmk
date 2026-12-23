#!/usr/bin/env python3
"""Corrida Atômika: gerador da pixel art (Pillow + numpy, nada é baixado da internet).

Lê src/games/corrida-atomika/data/characters.json e, quando existirem, as fontes em assets/source/:
  photos/<id>.jpg           fotos da line-up (só com autorização; viram retrato 64x64)
  portraits/<id>.png        retratos pintados dos santos (gerados com o Codex, fundo magenta)
  backgrounds/bg-<fase>.png fundos das fases (gerados com o Codex); viram 180x320 e emendam na horizontal
Sem essas fontes, tudo cai no desenho procedural daqui. Os sprites de corrida (30x32: c/l/r + 4 de giro), do pódio
(48x64: 4 quadros), itens, caixas, perigos e decoração são renderizados por tools/sprite3d.py (mini renderizador 3D
com luz em poucos tons, visual "pré-renderizado") a partir dos modelos em tools/pilots3d.py e tools/props3d.py.
Saída em src/games/corrida-atomika/assets/: atlas.png + atlas.json, bg-<fase>.png, icon.png.
Rode de novo depois de trocar uma foto ou fonte:  python3 tools/generate_assets.py
Toda a arte é original. Cada sprite tem no máximo 16 cores e contorno de 1 px.
"""
import json
import math
import random
import re
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pilots3d  # noqa: E402
import props3d  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
GAME = ROOT / 'src' / 'games' / 'corrida-atomika'
OUT = GAME / 'assets'
SOURCE = ROOT / 'assets' / 'source'
PHOTOS = SOURCE / 'photos'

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
    'rock3': '#4a2c22', 'green': '#5fa24a', 'shield': '#9ff0ff', 'halo': '#fff3b0',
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


def portrait_from_painting(path, size=64, crop=(0.1, 0.03, 0.9, 0.83)):
    """Retrato pintado (fundo magenta) -> 64x64: recorte no rosto, redução BOX com alfa pré-multiplicado,
    até 15 cores adaptativas sem pontilhado e contorno de 1 px."""
    src = Image.open(path).convert('RGB')
    w, h = src.size
    src = src.crop((int(crop[0] * w), int(crop[1] * h), int(crop[2] * w), int(crop[3] * h)))
    a = np.asarray(src).astype(np.float32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    bg = (r > 150) & (b > 150) & (g < 120) & (np.abs(r - b) < 90)
    alpha = (~bg).astype(np.float32)
    small = []
    for ch in range(3):
        small.append(np.asarray(Image.fromarray(a[..., ch] * alpha, 'F').resize((size, size), Image.BOX)))
    al = np.asarray(Image.fromarray(alpha, 'F').resize((size, size), Image.BOX))
    rgb = np.stack(small, -1) / np.maximum(al, 1e-3)[..., None]
    opaque = al > 0.5
    rgbimg = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), 'RGB')
    q = rgbimg.quantize(colors=15, method=Image.Quantize.MAXCOVERAGE, dither=Image.Dither.NONE).convert('RGB')
    out = np.zeros((size, size, 4), np.uint8)
    out[..., :3] = np.asarray(q)
    out[..., 3] = np.where(opaque, 255, 0)
    im = Image.fromarray(out, 'RGBA').copy()
    # base reta (o busto termina na borda de baixo) e contorno
    return limit_colors(outline(im), 16)


def portrait_helmet3d(ch):
    """Line-up sem foto: capacete original em 3D com as cores do kart e as iniciais no visor. Não é retrato da pessoa."""
    im = pilots3d.helmet_portrait(ch)
    vis = {pilots3d.COMMON['visor'][i] for i in range(4)}
    px = im.load()
    xs, ys = [], []
    for y in range(im.height):
        for x in range(im.width):
            p = px[x, y]
            if p[3] and '#%02x%02x%02x' % p[:3] in vis:
                xs.append(x)
                ys.append(y)
    ini = ch.get('initials', '')[:2]
    tw = len(ini) * 8 - 2
    cx = (min(xs) + max(xs)) // 2 if xs else 32
    cy = (min(ys) + max(ys)) // 2 if ys else 30
    tx, ty = cx - tw // 2, cy - 5
    text(im, ini, tx + 1, ty + 1, hexrgb('#0c1020') + (255,), 2)
    text(im, ini, tx, ty, hexrgb(ch['accentColor'] if ch['accentColor'].lower() not in ('#1e2a44',) else '#ffffff') + (255,), 2)
    return limit_colors(outline(im), 16)


def portrait(ch):
    photo = PHOTOS / f"{ch['id']}.jpg"
    if ch['kind'] == 'lineup' and photo.exists():
        return portrait_from_photo(photo, ch), 'foto'
    painted = SOURCE / 'portraits' / f"{ch['id']}.png"
    if ch['kind'] == 'saint' and painted.exists():
        return portrait_from_painting(painted), 'retrato pintado (Codex)'
    fn = {'santa-faustina': portrait_faustina, 'santa-teresa-de-calcuta': portrait_teresa,
          'sao-joao-paulo-ii': portrait_jp2, 'sao-francisco-de-assis': portrait_francis}.get(ch['id'])
    if fn:
        return outline(fn()), 'procedural'
    return portrait_helmet3d(ch), 'capacete 3D'


# ---------------------------------------------------------------- corrida 30x32 e pódio 48x64 (renderizados em 3D)
def race_frame(ch, mode):
    return limit_colors(outline(pilots3d.race_sprite(ch, mode)), 16)


def podium_frame(ch, frame):
    return limit_colors(outline(pilots3d.podium_sprite(ch, frame)), 16)


# ---------------------------------------------------------------- items, hazards, decor
def item_icon(kind):
    return limit_colors(outline(props3d.icon(kind)), 16)


def box(frame):
    """Caixa de luz dourada girando (4 quadros). Contorno escuro e, por fora, um halo claro: fica visível de longe
    em qualquer pista."""
    im = new(20, 20)
    im.alpha_composite(props3d.item_box(frame), (2, 2))
    im = outline(im)
    return limit_colors(outline(im, 'halo'), 16)


def hint_finger():
    """Mão com o indicador para cima e setas para os lados: dica de arrastar o dedo (tela de título/seleção)."""
    im = new(24, 22)
    d = ImageDraw.Draw(im)
    sk, sk2, sk3 = C('skin1'), C('skin2'), C('skin3')
    d.rounded_rectangle([10, 1, 13, 12], radius=1, fill=sk)          # indicador
    d.line([13, 3, 13, 11], fill=sk2)
    d.rectangle([11, 2, 12, 3], fill=C('white'))                       # unha
    d.rounded_rectangle([7, 9, 17, 19], radius=3, fill=sk)            # palma e dedos dobrados
    d.line([8, 13, 16, 13], fill=sk2); d.line([8, 16, 16, 16], fill=sk2)
    d.line([17, 10, 17, 18], fill=sk3); d.line([9, 19, 16, 19], fill=sk3)
    d.rounded_rectangle([5, 10, 8, 15], radius=1, fill=sk)            # polegar
    d.line([5, 14, 7, 14], fill=sk2)
    d.rectangle([8, 20, 16, 21], fill=C('cyan2'))                      # punho
    for sx in (-1, 1):                                                 # setas de arrastar
        x0 = 3 if sx < 0 else 20
        d.polygon([(x0, 5), (x0 - 2 * sx, 3), (x0 - 2 * sx, 7)], fill=C('gold'))
        d.line([x0 - 2 * sx, 5, x0 - 4 * sx, 5], fill=C('gold'))
    return limit_colors(outline(im), 16)


def comet(frame):
    """Cometa lançado: núcleo branco-ciano com cauda que pisca (aponta para a frente, cauda para a câmera)."""
    im = new(12, 16)
    d = ImageDraw.Draw(im)
    tail = 15 if frame else 13
    d.polygon([(6, tail), (2, 7), (10, 7)], fill=C('cyan2'))
    d.polygon([(6, tail - 2), (4, 8), (8, 8)], fill=C('cyan'))
    d.line([6, 8, 6, tail - 3], fill=C('white'))
    d.ellipse([2, 1, 10, 9], fill=C('cyan'))
    d.ellipse([3, 2, 9, 8], fill=C('white'))
    d.point((4, 3), fill=C('cyan'))
    return outline(im)


def hole(frame):
    """Mini buraco negro no chão: disco em espiral (4 quadros girando)."""
    im = new(22, 13)
    px = im.load()
    cols = [C('purple3'), C('purple2'), C('purple1'), C('pink'), C('white')]
    for y in range(13):
        for x in range(22):
            dx, dy = (x - 10.5) / 10.5, (y - 6) / 6
            r = math.hypot(dx, dy)
            if r > 1:
                continue
            ang = math.atan2(dy, dx)
            sw = math.sin(ang * 2 + r * 7 - frame * math.pi / 2)
            if r < 0.32:
                c = 0
            elif r < 0.55:
                c = 1 if sw < 0.5 else 2
            else:
                c = 2 if sw < 0.2 else (3 if sw < 0.85 else 4)
            px[x, y] = cols[c]
    return outline(im)


def asteroid(frame):
    return limit_colors(outline(props3d.asteroid(frame)), 16)


def shield_bubble():
    im = new(36, 36)
    d = ImageDraw.Draw(im)
    d.ellipse([0, 0, 35, 35], outline=C('shield', 230), width=2)
    d.ellipse([2, 2, 33, 33], outline=C('cyan2', 120), width=1)
    d.ellipse([4, 4, 31, 31], fill=C('shield', 46))
    d.arc([6, 5, 24, 22], 200, 280, fill=C('white', 235), width=2)
    d.point((27, 9), fill=C('white', 235))
    return im


def flame(frame):
    """Chamas do turbo saindo dos dois escapamentos (desenhadas por cima do kart, para baixo)."""
    im = new(12, 10)
    d = ImageDraw.Draw(im)
    h = 9 if frame else 6
    for x0 in (1, 7):
        d.polygon([(x0, 0), (x0 + 3, 0), (x0 + 2, h), (x0 + 1, h)], fill=C('flame2'))
        d.line([x0 + 1, 0, x0 + 1, h - 2], fill=C('flame1'))
        d.line([x0 + 2, 0, x0 + 2, h - 3], fill=C('flame1'))
        d.point((x0 + 1, 0), fill=C('white'))
        d.point((x0 + 2, 0), fill=C('white'))
    return im


def crown():
    im = new(16, 12)
    d = ImageDraw.Draw(im)
    d.polygon([(1, 4), (4, 7), (8, 1), (12, 7), (15, 4), (14, 11), (2, 11)], fill=C('gold'))
    d.polygon([(8, 3), (11, 7), (13, 6), (13, 9), (8, 9)], fill=C('gold2'))
    d.rectangle([2, 9, 13, 10], fill=C('gold2'))
    d.point((8, 6), fill=C('red')); d.point((4, 9), fill=C('cyan')); d.point((12, 9), fill=C('cyan'))
    d.point((5, 7), fill=C('white')); d.point((8, 2), fill=C('white'))
    return outline(im)


def trophy():
    im = new(16, 16)
    d = ImageDraw.Draw(im)
    d.rectangle([4, 1, 11, 7], fill=C('gold')); d.ellipse([4, 4, 11, 10], fill=C('gold'))
    d.rectangle([9, 1, 11, 8], fill=C('gold2'))
    d.arc([0, 2, 6, 8], 90, 270, fill=C('gold2')); d.arc([9, 2, 15, 8], 270, 90, fill=C('gold2'))
    d.rectangle([7, 10, 8, 12], fill=C('gold2')); d.rectangle([4, 13, 11, 15], fill=C('brown2'))
    d.line([5, 2, 5, 6], fill=C('white'))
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
    if phase_id == 'orbita' and k == 0:      # planeta gasoso com anel
        return limit_colors(outline(props3d.ringed_planet()), 16)
    if phase_id == 'orbita':                 # satélite
        return limit_colors(outline(props3d.satellite()), 16)
    if phase_id == 'nebulosa' and k == 0:    # nuvem rosa (pontilhada)
        im = new(72, 40); px = im.load(); rnd = random.Random(3)
        for y in range(40):
            for x in range(72):
                v = math.exp(-(((x - 36) / 30) ** 2 + ((y - 20) / 14) ** 2) * 1.6) + rnd.random() * 0.25
                if v > 0.75 and (x + y) % 2 == 0: px[x, y] = C('pink', 200)
                elif v > 0.5 and (x + y) % 2 == 0: px[x, y] = C('purple1', 160)
                elif v > 0.35 and (x % 2 == 0 and y % 2 == 0): px[x, y] = C('purple2', 140)
        return im
    if phase_id == 'nebulosa':               # aglomerado de estrelas
        im = new(16, 16); d = ImageDraw.Draw(im)
        for (x, y) in ((3, 4), (10, 2), (8, 9), (13, 12), (2, 13)):
            d.point((x, y), fill=C('white')); d.point((x + 1, y), fill=C('pink'))
        d.line([8, 7, 8, 11], fill=C('pink')); d.line([6, 9, 10, 9], fill=C('pink')); d.point((8, 9), fill=C('white'))
        return im
    if phase_id == 'asteroides' and k == 0:  # asteroide grande ao longe
        return limit_colors(outline(props3d.big_rock()), 16)
    return limit_colors(outline(props3d.asteroid(1, 14, 7.0, (5.6, 4.6, 5.0))), 16)   # rocha pequena


def background_from_source(path, W=180, H=320, blend=24, colors=40):
    """Fonte pintada -> 180x320 que emenda na horizontal: reduz para (W+blend)xH e funde a borda esquerda com a
    faixa logo depois da direita (assim a coluna 0 continua a coluna W-1). Depois limita a paleta, sem pontilhado."""
    src = Image.open(path).convert('RGB').resize((W + blend, H), Image.BOX)
    a = np.asarray(src).astype(np.float32)
    out = a[:, :W].copy()
    for x in range(blend):
        t = x / blend
        out[:, x] = a[:, x] * t + a[:, x + W] * (1 - t)
    # faixa de cima um pouco mais escura: o HUD (posição, tempo, barra) fica legível sobre qualquer fundo
    top = 30
    for y in range(top):
        out[y] *= 0.55 + 0.45 * (y / top)
    im = Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), 'RGB')
    im = im.quantize(colors=colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert('RGBA')
    return im


def background(phase):
    src = SOURCE / 'backgrounds' / f"bg-{phase['id']}.png"
    if src.exists():
        return background_from_source(src)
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
        head, origin = portrait(ch)
        frames[f"portrait_{ch['id']}"] = limit_colors(head, 16)
        for name in ('c', 'l', 'r', 'spin0', 'spin1', 'spin2', 'spin3'):
            frames[f"kart_{ch['id']}_{name}"] = race_frame(ch, name)
        for f in range(4):
            frames[f"podium_{ch['id']}_{f}"] = podium_frame(ch, f)
        used = max(count_colors(frames[k]) for k in frames if ch['id'] in k)
        report.append(f"  {ch['id']:26s} retrato: {origin}, até {used} cores por sprite")
    for k in ('turbo', 'shield', 'comet', 'blackhole', 'pulse'):
        frames[f'item_{k}'] = item_icon(k)
    for f in range(4):
        frames[f'box_{f}'] = box(f)
        frames[f'hole_{f}'] = hole(f)
        frames[f'asteroid_{f}'] = asteroid(f)
    for f in (0, 1):
        frames[f'comet_{f}'] = comet(f)
        frames[f'flame_{f}'] = flame(f)
    frames['shield'] = shield_bubble()
    frames['crown'] = crown()
    frames['trophy'] = trophy()
    frames['hint-finger'] = hint_finger()
    frames['tile_dust'] = tile_dust()
    for i, ph in enumerate(phases):
        frames[f"tile_road_{ph['id']}"] = tile_road(ph, i + 1)
        frames[f"deco_{ph['id']}_0"] = deco(ph['id'], 0)
        frames[f"deco_{ph['id']}_1"] = deco(ph['id'], 1)
    # o que os atlas novos já trazem (chars, world) não precisa ir de novo; só fica quem ainda não tem modelo novo
    newer = set()
    for other in ('chars', 'world'):
        f = OUT / f'{other}.json'
        if f.exists():
            newer |= set(json.loads(f.read_text())['frames'])
    old = re.compile(r'kart_(.+)_(c|l|r|spin\d)$')
    def replaced(n):
        m = old.match(n)
        return n in newer or n.startswith(('tile_', 'deco_')) or bool(m and f'kart_{m[1]}_c' in newer)
    frames = {n: im for n, im in frames.items() if not replaced(n)}
    worst = max((count_colors(im), n) for n, im in frames.items() if not n.startswith(('tile_', 'deco_nebulosa', 'shield')))
    assert worst[0] <= 16, worst
    OUT.mkdir(parents=True, exist_ok=True)
    atlas, meta = pack(frames)
    atlas.save(OUT / 'atlas.png', optimize=True)
    (OUT / 'atlas.json').write_text(json.dumps({'meta': {'image': 'atlas.png', 'size': list(atlas.size),
                                                         'generator': 'tools/generate_assets.py'},
                                                'frames': meta}, indent=0, sort_keys=True))
    # os fundos das fases (panoramas) saem de tools/generate_world.py
    podio = {'id': 'podio', 'palette': {'space': '#0B1033', 'space2': '#3a2a7a', 'accent': '#ffd23f'}}
    background(podio).save(OUT / 'bg-podio.png', optimize=True)
    jp = next((c for c in chars if c['id'] == 'sao-joao-paulo-ii'), chars[0])
    icon = limit_colors(outline(pilots3d.icon_kart(jp)), 16)
    if (OUT / 'chars.json').exists():   # ícone do site: o kart novo dele, de frente
        c = json.loads((OUT / 'chars.json').read_text())['frames'][f"kart_{jp['id']}_spin4"]
        fr = Image.open(OUT / 'chars.png').convert('RGBA').crop((c['x'], c['y'], c['x'] + c['w'], c['y'] + c['h']))
        fr = fr.crop(fr.getbbox())
        n = max(fr.size)
        icon = Image.new('RGBA', (n, n))
        icon.alpha_composite(fr, ((n - fr.width) // 2, n - fr.height))
        icon = icon.resize((n * 2, n * 2), Image.NEAREST)
    icon.save(OUT / 'icon.png')
    print(f'atlas {atlas.size[0]}x{atlas.size[1]}, {len(frames)} quadros, máximo {worst[0]} cores ({worst[1]})')
    print('\n'.join(report))


if __name__ == '__main__':
    main()
