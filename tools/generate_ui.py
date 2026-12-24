#!/usr/bin/env python3
"""Arte da interface da Corrida Atomika: letreiro, peças da identidade do evento e ícones, tudo na grade de pixels do jogo.

Saída: src/games/corrida-atomika/assets/ui.png, ui.json ({"frames": {nome: {x, y, w, h}}}) e icon.png.
Uso:   ATMK_FONT=/caminho/Sansgeo.otf ATMK_FONT_MONO=/caminho/AndaleMono.ttf python3 tools/generate_ui.py
       (precisa de Pillow, numpy e fontTools)

As duas fontes são comerciais: a licença não deixa guardar o arquivo em servidor público, então elas NUNCA entram no
repositório. Só entram as letras já desenhadas em pixels (quadros "f<tamanho>_<código do caractere em hexadecimal>"),
que guardam a forma; a cor é aplicada em render/font.js.

As outras fontes ficam em assets/source/ui/: peças oficiais do Geração Atomika (peixe-e-plaqueta, foguete, capacete) e as
folhas de ícones desenhadas para o jogo (itens, buraco, luva-e-celular, kart), todas já reduzidas às cores do evento.
"""
import json
import math
import os
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'src/games/corrida-atomika/assets'
SRC = ROOT / 'assets/source/ui'
INK, PANEL, SLATE, CREAM, YELLOW, ORANGE, RED = '#1a211d', '#2b352f', '#46564c', '#fff0e1', '#eab857', '#e66131', '#c92131'
frames = {}   # nome -> RGBA (numpy uint8)


def font_path(var, what):
    p = os.environ.get(var)
    if not p or not Path(p).is_file():
        sys.exit(f'generate_ui.py: defina {var} com o caminho do arquivo da fonte {what}. A fonte é comercial e não fica no '
                 'repositório; peça o arquivo à equipe do Geração Atomika. Sem ela, mantenha o ui.png que já está em assets/.')
    return p


SANS, MONO = font_path('ATMK_FONT', 'Sansgeo'), font_path('ATMK_FONT_MONO', 'Andale Mono')


def rgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


def white(mask):
    return np.dstack([np.full(mask.shape, 255)] * 3 + [mask * 255]).astype(np.uint8)


# ------------------------------------------------------------------ letras
# tamanho: fonte, altura da maiúscula, espaço em cima (acentos) e embaixo (cedilha), corte da cobertura, só estes caracteres
SIZES = {
    'G': (SANS, 84, 4, 2, .5, '0123VAI!'),   # contagem da largada
    'X': (SANS, 44, 15, 11, .5, None),
    'W': (SANS, 32, 11, 8, .5, None),
    'L': (SANS, 26, 9, 7, .5, None),
    'K': (SANS, 20, 7, 5, .5, None),
    'M': (SANS, 15, 5, 4, .5, None),
    'S': (SANS, 11, 4, 3, .5, None),
    'T': (MONO, 9, 3, 2, .40, None),
}
CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!?.,:+-/×'ºÁÀÂÃÉÊÍÓÔÕÚÇ"
# nos tamanhos pequenos o acento da fonte vira um borrão: marcas desenhadas ponto a ponto
MARKS = {
    'S': {'´': ['.##', '##.'], '`': ['##.', '.##'], '^': ['.##.', '#..#'], '~': ['.##.#', '#.##.']},
    'T': {'´': ['.#', '#.'], '`': ['#.', '.#'], '^': ['.#.', '#.#'], '~': ['.#.#', '#.#.']},
    'M': {'´': ['..##', '.##.', '##..'], '`': ['##..', '.##.', '..##'], '^': ['..#..', '.###.', '##.##'], '~': ['.###..#', '#######', '#..###.']},
}
ACCENT = {'Á': 'A´', 'À': 'A`', 'Â': 'A^', 'Ã': 'A~', 'É': 'E´', 'Ê': 'E^', 'Í': 'I´', 'Ó': 'O´', 'Ô': 'O^', 'Õ': 'O~', 'Ú': 'U´'}
K = 16   # amostras por pixel


def cap_font(path, cap):
    f = ImageFont.truetype(path, 1000, layout_engine=ImageFont.Layout.BASIC)
    b = f.getbbox('H')
    return ImageFont.truetype(path, 1000 * cap * K / (b[3] - b[1]), layout_engine=ImageFont.Layout.BASIC)


def raster(font, ch, cap, head, foot, cut):
    """Letra em pixels, sem meio-tom. Testa as posições dentro do pixel e fica com a que deixa as hastes mais limpas."""
    top = font.getbbox('H')[1]; x0, _, x1, _ = font.getbbox(ch)
    w, h = (x1 - x0) // K + 3, head + cap + foot
    best = None
    for off in range(0, K, 2):
        im = Image.new('L', (w * K, h * K), 0)
        ImageDraw.Draw(im).text((K + off - x0, head * K - top), ch, font=font, fill=255)
        a = np.asarray(im).reshape(h, K, w, K).mean((1, 3)) / 255
        score = np.abs(a - cut).clip(0, .45)[a > .03].sum() / max(1, (a > .03).sum())
        if best is None or score > best[0]: best = (score, a >= cut)
    return best[1]


def trim_x(m):
    c = np.nonzero(m.any(0))[0]
    return m[:, c[0]:c[-1] + 1]


for size, (path, cap, head, foot, cut, only) in SIZES.items():
    font = cap_font(path, cap)
    for ch in only or CHARS:
        if size in MARKS and ch in ACCENT:
            base, mark = ACCENT[ch]
            g = trim_x(raster(font, base, cap, head, foot, cut)); mk = np.array([[c == '#' for c in r] for r in MARKS[size][mark]])
            w = max(g.shape[1], mk.shape[1]); m = np.zeros((g.shape[0], w), bool); ox = (w - g.shape[1]) // 2
            m[:, ox:ox + g.shape[1]] = g
            ax, ay = (w - mk.shape[1] + 1) // 2, head - 1 - mk.shape[0]
            m[ay:ay + mk.shape[0], ax:ax + mk.shape[1]] |= mk
        else:
            m = trim_x(raster(font, ch, cap, head, foot, cut))
        frames[f'f{size}_{ord(ch):x}'] = white(m)


# ------------------------------------------------------------------ peças: recorte, redução e cores chapadas
def load(name):
    return Image.open(SRC / f'{name}.png').convert('RGBA')


def key_magenta(im):
    a = np.asarray(im).astype(int); bg = (np.abs(a[..., :3] - [255, 0, 255]).sum(-1) < 190)
    a = a.copy(); a[bg] = 0; a[~bg, 3] = 255
    return Image.fromarray(a.astype(np.uint8), 'RGBA')


def crop(im):
    return im.crop(im.getchannel('A').point(lambda v: 255 if v > 127 else 0).getbbox())


def flat(im, w, h, colors, cut=.5):
    """Reduz para w x h: cada pixel fica com a cor que mais ocupa a área dele (sem misturar cores, sem borda borrada)."""
    a = np.asarray(im.resize((w * 8, h * 8), Image.BOX if im.width > w * 8 else Image.LANCZOS)).astype(float)
    pal = np.array([rgb(c) for c in colors], float)
    idx = ((a[..., None, :3] - pal) ** 2).sum(-1).argmin(-1); on = a[..., 3] > 127
    cov = np.stack([((idx == i) & on).reshape(h, 8, w, 8).mean((1, 3)) for i in range(len(colors))], -1)
    out = np.zeros((h, w, 4), np.uint8); solid = cov.sum(-1) >= cut
    out[solid] = [*map(int, (0, 0, 0)), 255]; out[solid, :3] = pal[cov.argmax(-1)][solid].astype(np.uint8)
    return out


def fit(im, box, colors, cut=.5):
    k = box / max(im.size)
    return flat(im, max(1, round(im.width * k)), max(1, round(im.height * k)), colors, cut)


def grow(m, diag=False):
    o = m.copy()
    o[1:] |= m[:-1]; o[:-1] |= m[1:]; o[:, 1:] |= m[:, :-1]; o[:, :-1] |= m[:, 1:]
    return o


def keyline(a, color=INK, n=1):
    """Contorno de n px, só para o que é desenhado por cima da pista."""
    p = np.pad(a, ((n, n), (n, n), (0, 0))); m = p[..., 3] > 0; r = m
    for _ in range(n): r = grow(r)
    p[r & ~m] = (*rgb(color), 255)
    return p


def poly(w, h, *layers):
    """Formas retas simples: [(cor, [(x, y), ...]), ...] em pixels do jogo, sem meio-tom."""
    out = np.zeros((h, w, 4), np.uint8)
    for color, *shapes in layers:
        im = Image.new('L', (w * 8, h * 8), 0); d = ImageDraw.Draw(im)
        for s in shapes: d.polygon([(x * 8, y * 8) for x, y in s], fill=255)
        m = np.asarray(im).reshape(h, 8, w, 8).mean((1, 3)) >= 127
        out[m] = (*rgb(color), 255)
    return out


BRAND = [INK, CREAM, YELLOW, ORANGE, RED]

# itens, na ordem da folha (4 x 2)
sheet = key_magenta(load('itens')); cw, chh = sheet.width // 4, sheet.height // 2
for i, name in enumerate(['turbo', 'shield', 'comet', None, 'pulse', 'triple', 'magnet', 'nova']):
    if name: frames[f'it_{name}'] = fit(crop(sheet.crop((i % 4 * cw, i // 4 * chh, (i % 4 + 1) * cw, (i // 4 + 1) * chh))), 40, BRAND)
frames['it_blackhole'] = fit(crop(key_magenta(load('buraco'))), 38, BRAND)

# luva de astronauta (gestos), capacete e celular
sheet = key_magenta(load('luva-e-celular')); c = sheet.width // 2
cell = lambda x, y: crop(sheet.crop((x * c, y * c, (x + 1) * c, (y + 1) * c)))
frames['ic_glove'] = keyline(fit(cell(0, 0), 40, BRAND))
hm = fit(cell(0, 1), 64, BRAND); hm[(hm[..., :3] == rgb(INK)).all(-1) & (hm[..., 3] > 0), :3] = rgb(SLATE)   # o visor não pode sumir no fundo escuro
frames['ic_helmet'] = hm
frames['ic_phone'] = fit(cell(1, 1), 64, BRAND)

# foguete do evento
r = np.asarray(load('foguete')).copy(); yy, xx = np.mgrid[0:r.shape[0], 0:r.shape[1]]
r[(r[..., 2] < 200) & ~(np.hypot(xx - 88, yy - 142) < 31)] = 0   # tira o pedaço das faixas e deixa o G laranja
frames['rocket'] = fit(crop(Image.fromarray(r, 'RGBA')), 100, [CREAM, ORANGE])
frames['ic_dash'] = keyline(poly(13, 9, (CREAM, [(0, 0), (5, 0), (7, 2.4), (13, 4.5), (7, 6.6), (5, 9), (0, 9), (2, 4.5)])))

# peixe no anel e plaqueta: duas camadas, para a plaqueta balançar pendurada na argola
art = load('peixe-e-plaqueta'); a = np.asarray(art).astype(int)
ring = (a[..., 3] > 127) & (a[..., 1] > 140); tag = (a[..., 3] > 127) & ~ring
im = Image.fromarray((tag * 255).astype(np.uint8)); hull = im.filter(ImageFilter.MaxFilter(29)).filter(ImageFilter.MinFilter(29))
tag = np.asarray(ImageChops.lighter(im, ImageChops.multiply(hull, Image.fromarray((ring * 255).astype(np.uint8))))) > 127


def layer(m, color):
    return Image.fromarray(np.dstack([np.full(m.shape, v) for v in rgb(color)] + [m * 255]).astype(np.uint8), 'RGBA')


TAG_H = 52; k = TAG_H / art.height; LW, LH = math.ceil(art.width * k) + 12, TAG_H + 6
pivot = (430, 58)   # centro da argola na arte
for i, ang in enumerate((-6, -4, -2, 0, 2, 4, 6)):
    turned = layer(tag, ORANGE).rotate(ang, Image.BICUBIC, center=pivot)
    board = Image.new('RGBA', (round(LW / k), round(LH / k)), (*rgb(ORANGE), 0)); board.alpha_composite(turned, (round(2 / k), round(2 / k)))
    frames[f'tag_{i}'] = flat(board, LW, LH, [ORANGE])
board = Image.new('RGBA', (round(LW / k), round(LH / k)), (*rgb(YELLOW), 0)); board.alpha_composite(layer(ring, YELLOW), (round(2 / k), round(2 / k)))
frames['ring'] = flat(board, LW, LH, [YELLOW], .36)
ys, xs = np.nonzero(ring); cy, cx, rr = (ys.min() + ys.max()) / 2, (ys.max() - ys.min()) / 2, (ys.max() - ys.min()) / 2
yy, xx = np.mgrid[0:art.height, 0:art.width]; d = np.hypot(xx - cx, yy - cy)
board.alpha_composite(layer((d <= rr) & (d >= rr - 24), YELLOW), (round(2 / k), round(2 / k)))
frames['ring_back'] = flat(board, LW, LH, [YELLOW], .36)   # anel inteiro, atrás da plaqueta
# plaqueta em pé, usada no botão de poder
up = crop(layer(tag, ORANGE).rotate(-14, Image.BICUBIC, expand=True))
frames['tag_big'] = white(flat(up, round(up.width * 40 / up.height), 40, [ORANGE])[..., 3] > 0)

# desenho técnico do capacete: linhas de 1 px (a cor é aplicada na hora)
h = load('capacete').getchannel('A'); HW = 250
g = np.asarray(h.resize((HW * 4, round(HW * h.height / h.width) * 4), Image.LANCZOS)).astype(float) / 255
g = g.reshape(g.shape[0] // 4, 4, HW, 4).mean((1, 3))
frames['helmet'] = white(g > .36)


# "26" gigante só de contorno. A cor de cada pixel guarda a ordem do traço (vermelho * 256 + verde), para ele se desenhar na abertura
def outline26(W, H):
    from fontTools.pens.recordingPen import DecomposingRecordingPen
    from fontTools.ttLib import TTFont
    tt = TTFont(SANS); gs = tt.getGlyphSet(); cmap = tt.getBestCmap(); contours, dx = [], 0
    for ch in '26':
        pen = DecomposingRecordingPen(gs); gs[cmap[ord(ch)]].draw(pen); cur = []
        for op, p in pen.value:
            if op == 'moveTo': cur = [p[0]]
            elif op == 'lineTo': cur.append(p[0])
            elif op == 'curveTo':
                a0, (b, c1, d) = cur[-1], p
                cur += [tuple((1 - t) ** 3 * a0[j] + 3 * (1 - t) ** 2 * t * b[j] + 3 * (1 - t) * t * t * c1[j] + t ** 3 * d[j] for j in (0, 1)) for t in np.linspace(0, 1, 40)[1:]]
            elif op == 'closePath': contours.append([(x + dx, y) for x, y in cur + cur[:1]])
        dx += gs[cmap[ord(ch)]].width
    pts = np.array([p for c in contours for p in c]); lo, hi = pts.min(0), pts.max(0)
    order = np.zeros((H, W), int)
    for c in contours:
        q = [((x - lo[0]) / (hi[0] - lo[0]) * (W - 2) + .5, (hi[1] - y) / (hi[1] - lo[1]) * (H - 2) + .5) for x, y in c]
        seg = [math.dist(u, v) for u, v in zip(q, q[1:])]; total = sum(seg); run = 0
        for (u, v), s in zip(zip(q, q[1:]), seg):
            for i in range(max(1, int(s * 3))):
                t = i / max(1, int(s * 3)); x, y = int(u[0] + (v[0] - u[0]) * t), int(u[1] + (v[1] - u[1]) * t)
                o = 1 + int((run + s * t) / total * 65000)
                if not order[y, x]: order[y, x] = o
            run += s
    return np.dstack([order >> 8, order & 255, np.zeros_like(order), (order > 0) * 255]).astype(np.uint8)


frames['logo_26'] = outline26(270, 199)

# ícones do sistema: cortes retos e inclinados, na mesma família das faixas
frames['ic_pause'] = keyline(poly(15, 16, (CREAM, [(3, 0), (7, 0), (4, 16), (0, 16)], [(11, 0), (15, 0), (12, 16), (8, 16)])))
frames['ic_back'] = keyline(poly(18, 16, (CREAM, [(9, 0), (15, 0), (7, 8), (12, 16), (6, 16), (0, 8)])))
speaker = [(0, 5), (4, 5), (10, 0), (10, 16), (4, 11), (0, 11)]
frames['ic_sound'] = keyline(poly(20, 16, (CREAM, speaker, [(13.6, 4), (15.6, 4), (14.6, 12), (12.6, 12)], [(18, 1), (20, 1), (18.2, 15), (16.2, 15)])))
frames['ic_mute'] = keyline(poly(20, 16, (SLATE, speaker), (ORANGE, [(12.4, 4), (14.6, 4), (20, 12), (17.8, 12)], [(17.8, 4), (20, 4), (14.6, 12), (12.4, 12)])))
# "pegue": as três faixas descendo até a caixa
frames['ic_arrow'] = keyline(poly(23, 21, (YELLOW, [(0, 0), (11.5, 5), (23, 0), (23, 4.4), (11.5, 9.4), (0, 4.4)]), (ORANGE, [(2, 6.6), (11.5, 10.9), (21, 6.6), (21, 11), (11.5, 15.3), (2, 11)]), (RED, [(4.5, 13), (11.5, 16.4), (18.5, 13), (11.5, 21)])))

# kart visto de cima (explica o vácuo)
wheels = [[(0, 4), (5, 4), (5, 11), (0, 11)], [(16, 4), (21, 4), (21, 11), (16, 11)], [(0, 14), (6, 14), (6, 23), (0, 23)], [(15, 14), (21, 14), (21, 23), (15, 23)]]
body = [(10.5, 0), (14, 8), (14, 14), (16, 24), (5, 24), (7, 14), (7, 8)]
for n, color in (('ic_kart', CREAM), ('ic_kart_me', YELLOW)):
    frames[n] = keyline(poly(21, 24, ('#a8a496', *wheels), (color, body), (INK, [(8.6, 13), (12.4, 13), (13, 18), (8, 18)])))


def star4(d, color, thin=.17):
    c = d / 2; r = d / 2
    return poly(d, d, (color, [(c + (r if i % 2 == 0 else r * thin * 2) * math.cos(math.radians(i * 45 - 90)), c + (r if i % 2 == 0 else r * thin * 2) * math.sin(math.radians(i * 45 - 90))) for i in range(8)]))


frames['star_s'] = keyline(star4(9, YELLOW, .22))
frames['star_l'] = star4(21, YELLOW)

# botões da corrida: os painéis tortos do letreiro ATMK. Esquerdo: poder. Direito: item, com a cor do nível na moldura
LEFT, RIGHT = [(0, 0), (56, 9), (56, 56), (3, 45)], [(0, 9), (56, 0), (53, 45), (0, 56)]


def panel(shape, rim, face, t=3, alpha=255):
    cx, cy = sum(x for x, _ in shape) / 4, sum(y for _, y in shape) / 4
    inner = lambda q: [(x + (q if x < cx else -q), y + (q if y < cy else -q)) for x, y in shape]
    a = poly(56, 56, (INK, shape), (rim, inner(1)), (face, inner(1 + t)))
    a[..., 3] = np.where(a[..., 3] > 0, alpha, 0)
    return a


frames['bt_power'] = panel(LEFT, SLATE, INK, 1, 215)
frames['bt_power_on'] = panel(LEFT, CREAM, YELLOW, 2)
frames['bt_item_off'] = panel(RIGHT, SLATE, INK, 1, 190)
for i, c in enumerate((CREAM, ORANGE, RED)): frames[f'bt_item{i}'] = panel(RIGHT, c, SLATE)


# ------------------------------------------------------------------ salvar
def pack(items, W=512):
    order = sorted(items, key=lambda n: (-items[n].shape[0], n))
    x = y = row = 0; pos = {}
    for n in order:
        h, w = items[n].shape[:2]
        if x + w > W: x, y, row = 0, y + row + 1, 0
        pos[n] = (x, y); x += w + 1; row = max(row, h)
    im = Image.new('RGBA', (W, y + row), (0, 0, 0, 0))
    for n, (px, py) in pos.items(): im.paste(Image.fromarray(items[n], 'RGBA'), (px, py))
    return im, {n: {'x': pos[n][0], 'y': pos[n][1], 'w': items[n].shape[1], 'h': items[n].shape[0]} for n in sorted(items)}


if __name__ == '__main__':
    im, fr = pack(frames)
    im.save(OUT / 'ui.png', optimize=True)
    (OUT / 'ui.json').write_text(json.dumps({'frames': fr}, separators=(',', ':')) + '\n')
    icon = Image.fromarray(flat(load('kart'), 96, 96, BRAND), 'RGBA').convert('RGB')
    icon.resize((192, 192), Image.NEAREST).quantize(8).save(OUT / 'icon.png', optimize=True)
    print(f'ui.png {im.size}, {len(fr)} quadros, {(OUT / "ui.png").stat().st_size // 1024} KB')
