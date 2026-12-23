#!/usr/bin/env python3
"""Arte da interface da Corrida Atômika: letreiro, logotipo, ícones e molduras. Tudo desenhado aqui, por código.

Saída: src/games/corrida-atomika/assets/ui.png e ui.json ({"frames": {nome: {x, y, w, h}}}).
Uso:   python3 tools/generate_ui.py            (precisa de Pillow e numpy)

Letreiro: cada letra é um esqueleto de linhas pintado com um pincel gordo. Os quadros guardam só a forma (branco com
transparência); cor, degradê, brilho, contorno e sombra são aplicados em render/font.js, por isso a mesma letra serve
para qualquer cor. Quadros "f<tamanho>_<código do caractere em hexadecimal>".
"""
import json
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / 'src/games/corrida-atomika/assets'
frames = {}   # nome -> RGBA (numpy uint8)


def rgb(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], float)


# ------------------------------------------------------------------ esqueletos das letras
# Cada letra: (largura em relação à altura, [traços]). Pontos (x, y[, r]) numa caixa 0..1; r arredonda a curva.
R = 0.46
C = True   # traço fechado
# letras com três barras deitadas usam um pincel mais baixo, para o miolo não fechar
SLIM = {**{c: .80 for c in 'S38569G'}, **{c: .86 for c in 'BEAR2?P'}, '!': .9, 'º': .7}
GLYPHS = {
    'A': (0.98, [[(0, 1), (.33, 0, .12), (.67, 0, .12), (1, 1)], [(.17, .68), (.83, .68)]]),
    'B': (0.86, [[(0, 0), (.88, 0, .3), (.88, .48, .22), (0, .48)], [(0, 0), (0, 1), (1, 1, .32), (1, .48, .26), (0, .48)]]),
    'C': (0.84, [[(1, .24), (1, 0, R), (0, 0, R), (0, 1, R), (1, 1, R), (1, .76)]]),
    'D': (0.88, [[(0, 0), (1, 0, .5), (1, 1, .5), (0, 1), C]]),
    'E': (0.76, [[(1, 0), (0, 0, .1), (0, 1, .1), (1, 1)], [(0, .5), (.8, .5)]]),
    'F': (0.74, [[(1, 0), (0, 0, .1), (0, 1)], [(0, .52), (.8, .52)]]),
    'G': (0.94, [[(.96, .08), (.8, 0, .2), (0, 0, R), (0, 1, R), (1, 1, .4), (1, .56), (.7, .56)]]),
    'H': (0.88, [[(0, 0), (0, 1)], [(1, 0), (1, 1)], [(0, .5), (1, .5)]]),
    'I': (0.0, [[(0, 0), (0, 1)]]),
    'J': (0.72, [[(1, 0), (1, 1, R), (0, 1, R), (0, .7)]]),
    'K': (0.88, [[(0, 0), (0, 1)], [(1, 0), (.2, .5), (1, 1)]]),
    'L': (0.72, [[(0, 0), (0, 1, .1), (1, 1)]]),
    'M': (1.14, [[(0, 1), (0, 0), (.5, .62), (1, 0), (1, 1)]]),
    'N': (0.92, [[(0, 1), (0, 0), (1, 1), (1, 0)]]),
    'O': (0.92, [[(0, 0, .5), (1, 0, .5), (1, 1, .5), (0, 1, .5), C]]),
    'P': (0.84, [[(0, 1), (0, 0), (1, 0, .34), (1, .6, .3), (0, .6)]]),
    'Q': (0.94, [[(0, 0, .5), (1, 0, .5), (1, 1, .5), (0, 1, .5), C], [(.62, .72), (1.04, 1.1)]]),
    'R': (0.88, [[(0, 1), (0, 0), (.96, 0, .32), (.96, .56, .28), (0, .56)], [(.46, .58), (1, 1)]]),
    'S': (0.88, [[(1, .06), (.8, 0, .14), (0, 0, .4), (0, .5, .3), (1, .5, .3), (1, 1, .4), (.2, 1, .14), (0, .94)]]),
    'T': (0.84, [[(0, 0), (1, 0)], [(.5, 0), (.5, 1)]]),
    'U': (0.88, [[(0, 0), (0, 1, .5), (1, 1, .5), (1, 0)]]),
    'V': (0.94, [[(0, 0), (.5, 1), (1, 0)]]),
    'W': (1.24, [[(0, 0), (.24, 1), (.5, .3), (.76, 1), (1, 0)]]),
    'X': (0.92, [[(0, 0), (1, 1)], [(1, 0), (0, 1)]]),
    'Y': (0.92, [[(0, 0), (.5, .54), (1, 0)], [(.5, .54), (.5, 1)]]),
    'Z': (0.82, [[(0, 0), (1, 0), (0, 1), (1, 1)]]),
    '0': (0.88, [[(0, 0, .5), (1, 0, .5), (1, 1, .5), (0, 1, .5), C]]),
    '1': (0.56, [[(0, .24), (.9, 0), (.9, 1)]]),
    '2': (0.82, [[(0, .2), (0, 0, .42), (1, 0, .42), (1, .46, .22), (0, 1), (1, 1)]]),
    '3': (0.82, [[(0, .04), (.2, 0, .1), (.96, 0, .36), (.96, .48, .24), (.46, .48)], [(.46, .48), (1, .48, .26), (1, 1, .36), (.2, 1, .1), (0, .95)]]),
    '4': (0.90, [[(.72, 1), (.72, 0), (0, .7), (1.02, .7)]]),
    '5': (0.82, [[(.94, 0), (.06, 0), (0, .44), (1, .44, .3), (1, 1, .38), (.2, 1, .1), (0, .94)]]),
    '6': (0.86, [[(.94, .04), (.8, 0, .2), (0, 0, .5), (0, 1, .44), (1, 1, .4), (1, .46, .3), (0, .46)]]),
    '7': (0.80, [[(0, 0), (1, 0), (.38, 1)]]),
    '8': (0.86, [[(.06, 0, .3), (.94, 0, .3), (.94, .47, .24), (.06, .47, .24), C], [(0, .47, .26), (1, .47, .26), (1, 1, .34), (0, 1, .34), C]]),
    '9': (0.86, [[(.06, .96), (.2, 1, .2), (1, 1, .5), (1, 0, .44), (0, 0, .4), (0, .54, .3), (1, .54)]]),
    '!': (0.0, [[(0, 0), (0, .5)], [(0, 1), (0, 1)]]),
    '?': (0.78, [[(0, .18), (0, 0, .42), (1, 0, .42), (1, .42, .3), (.48, .42, .1), (.48, .6)], [(.48, 1), (.48, 1)]]),
    '.': (0.0, [[(0, 1), (0, 1)]]),
    ',': (0.0, [[(0, .98), (-.02, 1.14)]]),
    ':': (0.0, [[(0, .26), (0, .26)], [(0, .92), (0, .92)]]),
    '+': (0.76, [[(0, .52), (1, .52)], [(.5, .2), (.5, .84)]]),
    '-': (0.62, [[(0, .52), (1, .52)]]),
    '/': (0.62, [[(1, -.04), (0, 1.04)]]),
    '×': (0.74, [[(0, .26), (1, .84)], [(1, .26), (0, .84)]]),
    "'": (0.0, [[(0, 0), (0, .16)]]),
}
ACCENTED = {'Á': 'A´', 'À': 'A`', 'Â': 'A^', 'Ã': 'A~', 'É': 'E´', 'Ê': 'E^', 'Í': 'I´', 'Ó': 'O´', 'Ô': 'O^', 'Õ': 'O~', 'Ú': 'U´', 'Ç': 'C,'}


def round_path(pts):
    """Linha quebrada -> pontos, com as quinas marcadas com r viradas em curva."""
    closed = pts[-1] is C
    p = [q for q in pts if q is not C]
    n, out = len(p), []
    for i, q in enumerate(p):
        r = q[2] if len(q) > 2 else 0
        a, b = p[i - 1] if (closed or i) else None, p[(i + 1) % n] if (closed or i < n - 1) else None
        if not r or a is None or b is None:
            out.append(q[:2]); continue

        def toward(o):
            dx, dy = o[0] - q[0], o[1] - q[1]
            return (q[0] + max(-r, min(r, dx)), q[1] + max(-r, min(r, dy)))
        s, e = toward(a), toward(b)
        for k in range(9):
            t = k / 8
            k1 = 0.62   # curva entre círculo e quadrado: a "barriga" das letras
            c1 = (s[0] + (q[0] - s[0]) * k1, s[1] + (q[1] - s[1]) * k1)
            c2 = (e[0] + (q[0] - e[0]) * k1, e[1] + (q[1] - e[1]) * k1)
            u = 1 - t
            out.append(tuple(u ** 3 * s[j] + 3 * u * u * t * c1[j] + 3 * u * t * t * c2[j] + t ** 3 * e[j] for j in (0, 1)))
    if closed:
        out.append(out[0])
    return out


def stamp(shape, strokes, rx, ry, p=3.2, ss=5):
    """Pinta os traços (px) com um pincel "quadrado de cantos moles"; devolve máscara booleana."""
    h, w = shape
    yy, xx = np.mgrid[0:h * ss, 0:w * ss]
    xx, yy = (xx + .5) / ss, (yy + .5) / ss
    m = np.zeros(xx.shape, bool)
    for pts in strokes:
        for a, b in zip(pts, pts[1:]):
            dx, dy = b[0] - a[0], b[1] - a[1]
            L = (dx / rx) ** 2 + (dy / ry) ** 2
            t = np.clip((((xx - a[0]) * dx / rx ** 2 + (yy - a[1]) * dy / ry ** 2) / L), 0, 1) if L > 1e-9 else 0
            ex, ey = np.abs(xx - a[0] - t * dx) / rx, np.abs(yy - a[1] - t * dy) / ry
            m |= ex ** p + ey ** p <= 1
    return m.reshape(h, ss, w, ss).mean((1, 3)) >= 0.5


def glyph_strokes(ch, cap, rx, ry, x0=0.0, y0=0.0, sq=1.0):
    """Traços da letra em px, com a caixa começando em (x0, y0). Devolve (traços, largura em px)."""
    base, acc = (ACCENTED[ch][0], ACCENTED[ch][1]) if ch in ACCENTED else (ch, '')
    if ch == 'º':
        w = cap * .5
        pts = [round_path([(0, 0, .5), (1, 0, .5), (1, 1, .5), (0, 1, .5), C])]
        k = .68
        return [[(x0 + rx * k + px * (w - 2 * rx * k), y0 + ry * k + py * (cap * .44 - 2 * ry * k)) for px, py in s] for s in pts] + \
            [[(x0 + rx * k, y0 + cap * .62), (x0 + w - rx * k, y0 + cap * .62)]], w
    wr, strokes = GLYPHS[base]
    w = max(2 * rx, round(wr * cap * sq))
    iw, ih = w - 2 * rx, cap - 2 * ry
    out = [[(x0 + rx + px * iw, y0 + ry + py * ih) for px, py in round_path(s)] for s in strokes]
    cx, d, up = x0 + w / 2, cap * .15, y0 - ry * .62 - cap * .055
    if acc == '´': out.append([(cx - d * .35, up - cap * .015), (cx + d, up - cap * .13)])
    if acc == '`': out.append([(cx + d * .35, up - cap * .015), (cx - d, up - cap * .13)])
    if acc == '^': out.append([(cx - d * 1.35, up), (cx, up - cap * .14), (cx + d * 1.35, up)])
    if acc == '~': out.append([(cx - d * 1.6, up - cap * .02), (cx - d * .6, up - cap * .11), (cx + d * .6, up - cap * .02), (cx + d * 1.6, up - cap * .11)])
    if acc == ',': out.append([(cx + cap * .02, y0 + cap - ry * .5), (cx + cap * .04, y0 + cap + cap * .1), (cx - cap * .1, y0 + cap + cap * .16)])
    return out, w


# tamanho: altura da maiúscula, pincel (rx, ry), inclinação, espaço em cima (acentos), embaixo (cedilha), só estes caracteres
SIZES = {
    'G': dict(cap=74, rx=12.0, ry=10.2, sh=.13, head=4, foot=2, only='0123VAI!'),   # contagem da largada
    'X': dict(cap=42, rx=6.7, ry=5.5, sh=.13, head=15, foot=8, only=None),
    'W': dict(cap=34, rx=5.3, ry=4.4, sh=.13, head=13, foot=7, only=None),
    'L': dict(cap=27, rx=4.2, ry=3.5, sh=.13, head=11, foot=6, only=None),
    'K': dict(cap=20, rx=3.1, ry=2.6, sh=.1, head=8, foot=5, only=None),
    'M': dict(cap=15, rx=2.2, ry=1.9, sh=0, head=6, foot=4, only=None),
}
CHARSET = list(GLYPHS) + list(ACCENTED) + ['º']
for size, s in SIZES.items():
    cap, sh = s['cap'], s['sh']
    left, right = math.ceil(sh * s['foot']), math.ceil(sh * (cap + s['head']))
    for ch in (s['only'] or CHARSET):
        thin = .72 if ch in '+-/×' else 1
        slim = thin * SLIM.get(ACCENTED.get(ch, ch)[0], 1)
        st, w = glyph_strokes(ch, cap, s['rx'] * thin, s['ry'] * slim)
        w = int(round(w)); H = s['head'] + cap + s['foot']
        st = [[(x + left + sh * (cap - y), y + s['head']) for x, y in t] for t in st]
        # acentos com um pincel mais fino que o da letra
        n = len(st) - (1 if ch in ACCENTED else 0)
        kx, ky = (.68, .68) if ch == 'º' else (thin, slim)
        m = stamp((H, w + left + right), st[:n], s['rx'] * kx, s['ry'] * ky)
        if ch in ACCENTED:
            m |= stamp((H, w + left + right), st[n:], s['rx'] * .62, s['ry'] * .62)
        frames[f'f{size}_{ord(ch):x}'] = np.dstack([np.full(m.shape, 255)] * 3 + [m * 255]).astype(np.uint8)

# ------------------------------------------------------------------ letra pequena: 7x9 px, ponto a ponto
SMALL = """
A ..###.. .#####. ##...## ##...## ####### ####### ##...## ##...## ##...##
B ######. ####### ##...## ##...## ######. ##...## ##...## ####### ######.
C ..##### .###### ###.... ##..... ##..... ##..... ###.... .###### ..#####
D #####.. ######. ##..### ##...## ##...## ##...## ##..### ######. #####..
E ###### ###### ##.... ##.... #####. ##.... ##.... ###### ######
F ###### ###### ##.... ##.... #####. #####. ##.... ##.... ##....
G ..##### .###### ###.... ##..... ##.#### ##.#### ###..## .###### ..####.
H ##...## ##...## ##...## ####### ####### ##...## ##...## ##...## ##...##
I ## ## ## ## ## ## ## ## ##
J ....## ....## ....## ....## ....## ##..## ##..## ###### .####.
K ##...## ##..### ##.###. #####.. ####... #####.. ##.###. ##..### ##...##
L ##.... ##.... ##.... ##.... ##.... ##.... ##.... ###### ######
M ##....## ###..### ######## ######## ##.##.## ##.##.## ##....## ##....## ##....##
N ##...## ###..## ####.## ####### ##.#### ##..### ##...## ##...## ##...##
O ..###.. .#####. ##...## ##...## ##...## ##...## ##...## .#####. ..###..
P ######. ####### ##...## ##...## ####### ######. ##..... ##..... ##.....
Q ..###.. .#####. ##...## ##...## ##...## ##.#.## ##..### .###### ..##.##
R ######. ####### ##...## ##...## ######. #####.. ##.###. ##..### ##...##
S .###### ####### ##..... ###.... .#####. ....### .....## ####### ######.
T ###### ###### ..##.. ..##.. ..##.. ..##.. ..##.. ..##.. ..##..
U ##...## ##...## ##...## ##...## ##...## ##...## ##...## ####### .#####.
V ##...## ##...## ##...## ##...## ##...## ###.### .#####. ..###.. ...#...
W ##....## ##....## ##....## ##.##.## ##.##.## ######## ######## ###..### ##....##
X ##...## ###.### .#####. ..###.. ..###.. ..###.. .#####. ###.### ##...##
Y ##..## ##..## ##..## ###### .####. ..##.. ..##.. ..##.. ..##..
Z ####### ####### ....### ...###. ..###.. .###... ###.... ####### #######
0 .#####. ####### ##...## ##...## ##...## ##...## ##...## ####### .#####.
1 ..## .### #### ..## ..## ..## ..## ..## ..##
2 .####. ###### ##..## ....## ...### ..###. .###.. ###### ######
3 #####. ###### ....## ....## .####. ....## ....## ###### #####.
4 ....##. ...###. ..####. .##.##. ##..##. ####### ####### ....##. ....##.
5 ###### ###### ##.... ##.... #####. ....## ....## ###### #####.
6 ..####. .#####. ###.... ##..... ######. ##...## ##...## ####### .#####.
7 ###### ###### ....## ...### ...##. ..###. ..##.. ..##.. ..##..
8 .#####. ####### ##...## ##...## .#####. ##...## ##...## ####### .#####.
9 .#####. ####### ##...## ##...## .###### .....## ....### .#####. .####..
! ## ## ## ## ## ## .. ## ##
? .####. ###### ##..## ....## ...### ..##.. ...... ..##.. ..##..
. .. .. .. .. .. .. .. ## ##
, .. .. .. .. .. .. .. ## ##
: .. .. ## ## .. .. ## ## ..
+ ...... ...... ..##.. ..##.. ###### ###### ..##.. ..##.. ......
- ..... ..... ..... ..... ##### ##### ..... ..... .....
/ ....## ....## ...##. ...##. ..##.. .##... .##... ##.... ##....
× ....... ....... ##...## .##.##. ..###.. .##.##. ##...## ....... .......
' ## ## ## .. .. .. .. .. ..
º .##. #..# #..# .##. .... #### .... .... ....
"""
TINY = """
A .###. ##.## ##.## ##### ##.## ##.## ##.##
B ####. ##.## ##.## ####. ##.## ##.## ####.
C .#### ##... ##... ##... ##... ##... .####
D ####. ##.## ##.## ##.## ##.## ##.## ####.
E #### ##.. ##.. ###. ##.. ##.. ####
F #### ##.. ##.. ###. ##.. ##.. ##..
G .#### ##... ##... ##.## ##.## ##.## .####
H ##.## ##.## ##.## ##### ##.## ##.## ##.##
I ## ## ## ## ## ## ##
J ...## ...## ...## ...## ##.## ##.## .###.
K ##.## ##.## ####. ###.. ####. ##.## ##.##
L ##.. ##.. ##.. ##.. ##.. ##.. ####
M ##...## ###.### ####### ##.#.## ##.#.## ##...## ##...##
N ##..## ###.## ###### ##.### ##..## ##..## ##..##
O .###. ##.## ##.## ##.## ##.## ##.## .###.
P ####. ##.## ##.## ####. ##... ##... ##...
Q .###. ##.## ##.## ##.## ##.## ####. .####
R ####. ##.## ##.## ####. ####. ##.## ##.##
S .#### ##... ##... .###. ...## ...## ####.
T ###### ..##.. ..##.. ..##.. ..##.. ..##.. ..##..
U ##.## ##.## ##.## ##.## ##.## ##.## .###.
V ##.## ##.## ##.## ##.## ##.## .###. ..#..
W ##...## ##...## ##.#.## ##.#.## ####### ###.### ##...##
X ##.## ##.## .###. ..#.. .###. ##.## ##.##
Y ##.## ##.## ##.## .###. ..#.. ..#.. ..#..
Z ##### ...## ..##. .##.. ##... ##... #####
0 .###. ##.## ##.## ##.## ##.## ##.## .###.
1 .## ### .## .## .## .## .##
2 .###. ##.## ...## ..##. .##.. ##... #####
3 ####. ...## ...## .###. ...## ...## ####.
4 ...## ..### .#### ##.## ##### ...## ...##
5 ##### ##... ####. ...## ...## ##.## .###.
6 .###. ##... ##... ####. ##.## ##.## .###.
7 ##### ...## ...## ..##. ..##. .##.. .##..
8 .###. ##.## ##.## .###. ##.## ##.## .###.
9 .###. ##.## ##.## .#### ...## ...## .###.
! ## ## ## ## ## .. ##
? .###. ##.## ...## ..##. ..... ..##. .....
. .. .. .. .. .. .. ##
, .. .. .. .. .. ## .#
: .. ## ## .. ## ## ..
+ .... .... .##. #### .##. .... ....
- .... .... .... #### .... .... ....
/ ...## ...## ..##. ..##. .##.. ##... ##...
× ..... ..... ##.## .###. ##.## ..... .....
' ## ## .. .. .. .. ..
º .#. #.# .#. ... ### ... ...
"""
MARKS = {'´': ['.##', '##.'], '`': ['##.', '.##'], '^': ['.##.', '#..#'], '~': ['.#.#', '#.#.'], ',': ['.#', '##']}
for size, table, cap, head in (('S', SMALL, 9, 3), ('T', TINY, 7, 3)):
    bits = {}
    for line in table.strip().splitlines():
        ch, *rows = line.split(' ')
        assert len(rows) == cap and len({len(r) for r in rows}) == 1, (size, ch, len(rows), rows)
        bits[ch] = np.array([[c == '#' for c in r] for r in rows])
    for ch in CHARSET:
        base, acc = (ACCENTED[ch][0], ACCENTED[ch][1]) if ch in ACCENTED else (ch, '')
        g = bits[base]
        mk = np.array([[c == '#' for c in r] for r in MARKS[acc]]) if acc else None
        w = max(g.shape[1], mk.shape[1] if acc else 0)
        m = np.zeros((head + cap + 2, w), bool)
        ox = (w - g.shape[1]) // 2
        m[head:head + cap, ox:ox + g.shape[1]] = g
        if ch == ',': m[head + cap, ox + 1] = m[head + cap + 1, ox] = True
        if acc:
            ax, ay = (w - mk.shape[1]) // 2, head + cap if acc == ',' else 0
            m[ay:ay + 2, ax:ax + mk.shape[1]] |= mk
        frames[f'f{size}_{ord(ch):x}'] = np.dstack([np.full(m.shape, 255)] * 3 + [m * 255]).astype(np.uint8)


# ------------------------------------------------------------------ pintura (a mesma receita de render/font.js)
def dilate(m, r):
    out = np.zeros_like(m)
    R2 = int(math.ceil(r))
    for dy in range(-R2, R2 + 1):
        for dx in range(-R2, R2 + 1):
            if dx * dx + dy * dy <= r * r + .3:
                out |= shift(m, dx, dy)
    return out


def shift(m, dx, dy):
    o = np.zeros_like(m); h, w = m.shape
    o[max(0, dy):h + min(0, dy), max(0, dx):w + min(0, dx)] = m[max(0, -dy):h + min(0, -dy), max(0, -dx):w + min(0, -dx)]
    return o


def ramp_color(ramp, t, steps=9):
    t = min(1, max(0, t)); t = round(t * steps) / steps * (len(ramp) - 1)
    i = min(len(ramp) - 2, int(t)); f = t - i
    return rgb(ramp[i]) * (1 - f) + rgb(ramp[i + 1]) * f


def paint(img, mask, tmap, ramp, hi, lo, hi2=True):
    """Pinta a face das letras: degradê por altura, fio de luz em cima e de sombra embaixo."""
    top = mask & ~shift(mask, 0, 1); top2 = mask & shift(top, 0, 1)
    bot = mask & ~shift(mask, 0, -1); bot2 = mask & shift(bot, 0, -1)
    for y, x in zip(*np.nonzero(mask)):
        c = ramp_color(ramp, tmap[y, x])
        if bot[y, x]: c = c * .35 + rgb(lo) * .65
        elif hi2 and bot2[y, x]: c = c * .65 + rgb(lo) * .35
        if top[y, x]: c = rgb(hi)
        elif hi2 and top2[y, x]: c = c * .4 + rgb(hi) * .6
        img[y, x] = (*c, 255)


def fill(img, m, color, a=255):
    img[m] = (*rgb(color), a)


# ------------------------------------------------------------------ logotipo
def logo():
    """CORRIDA em arco, ATÔMIKA gigante com o Ô virando um átomo e um rastro quadriculado embaixo."""
    W, H = 256, 132
    img = np.zeros((H, W, 4), float)
    ss_letters = []

    def word(text, cap, rx, ry, cx, cy, arc, gap, scales, sh=.12, sq=1.0):
        ws = [glyph_strokes(c, cap, rx, ry, sq=sq)[1] * s for c, s in zip(text, scales)]
        total = sum(ws) + gap * (len(text) - 1); x = cx - total / 2
        for c, s, w in zip(text, scales, ws):
            mid = (x + w / 2 - cx) / (total / 2)
            ang = mid * arc; dy = (mid * mid) * abs(arc) * total * .25
            st, gw = glyph_strokes(c, cap, rx, ry, sq=sq)
            out = []
            for t in st:
                q = []
                for px, py in t:
                    px, py = (px - gw / 2) * s, (py - cap / 2) * s
                    px += -py * sh
                    q.append((x + w / 2 + px * math.cos(ang) - py * math.sin(ang), cy + dy * (1 if arc > 0 else -1) + px * math.sin(ang) + py * math.cos(ang)))
                out.append(q)
            n = len(out) - (1 if c in ACCENTED else 0)
            m = stamp((H, W), out[:n], rx * s, ry * s, 3, 4)
            if c in ACCENTED: m |= stamp((H, W), out[n:], rx * s * .72, ry * s * .72, 3, 4)
            yy, xx = np.mgrid[0:H, 0:W]
            local = ((xx - (x + w / 2)) * -math.sin(ang) + (yy - (cy + dy)) * math.cos(ang)) / (cap * s) + .5
            ss_letters.append((text, c, m, local))
            x += w + gap

    word('CORRIDA', 24, 4.0, 3.3, 122, 21, .16, 3, [1.05, 1, 1, 1, 1, 1, 1.05])
    word('ATÔMIKA', 43, 6.0, 5.7, 127, 82, .07, 2.4, [1.12, .92, 1.02, .92, .92, .92, 1.12], sq=.9)

    # rastro quadriculado que sai de baixo das letras
    sw = np.zeros((H, W), bool); ck = np.zeros((H, W), bool)
    for x in range(10, 246):
        f = (x - 10) / 236
        cy = 118 + math.sin(f * math.pi) * -5 + f * -4; hh = 7.5 * math.sin(min(1, f * 1.15 + .1) * math.pi * .5) * (1 if f < .86 else (1 - f) / .14)
        a, b = int(round(cy - hh)), int(round(cy + hh))
        for y in range(a, b):
            if 0 <= y < H:
                sw[y, x] = True; ck[y, x] = ((int(x + y * .5) // 8) + (0 if y < cy else 1)) % 2 == 0
    # órbitas do átomo: metade de trás por baixo das letras, metade da frente por cima
    ORB = [(98, 86, 35, 11, -.5), (98, 86, 35, 11, .5)]
    def ring(o, front):
        cx, cy, a, b, r = o; m = np.zeros((H, W), bool)
        for k in range(900):
            t = k / 900 * math.pi if front else math.pi + k / 900 * math.pi
            px, py = a * math.cos(t), b * math.sin(t)
            x, y = cx + px * math.cos(r) - py * math.sin(r), cy + px * math.sin(r) + py * math.cos(r)
            m[int(y - .5):int(y - .5) + 2, int(x - .5):int(x - .5) + 2] = True
        return m
    faces = np.zeros((H, W), bool)
    for *_, m, _t in ss_letters: faces |= m
    back = ring(ORB[0], False) | ring(ORB[1], False); front = ring(ORB[0], True) | ring(ORB[1], True)
    solid = faces | sw | back | front
    o1 = dilate(solid, 3); drop = o1.copy()
    for k in range(1, 6): drop |= shift(o1, 0, k)
    rim = dilate(drop, 1.5)
    fill(img, rim, '#fff6d8')
    fill(img, drop, '#5a1238'); fill(img, o1, '#1c0b33')
    fill(img, sw & ck, '#ffffff'); fill(img, sw & ~ck, '#2b2350')
    for text, c, m, t in ss_letters:
        fill(img, dilate(m, 3), '#1c0b33')
    for text, c, m, t in ss_letters:
        if text == 'CORRIDA': paint(img, m, t, ['#eaffff', '#7af0ff', '#2fa8ff', '#2b56e6'], '#ffffff', '#1c2f9a')
        elif c == 'Ô': paint(img, m, t, ['#f3ffe0', '#a8ff7a', '#29d67c', '#0a8f7c'], '#ffffff', '#07535c')
        else: paint(img, m, t, ['#fff9b0', '#ffe03a', '#ffa21f', '#f2501f'], '#ffffff', '#a81c2a')
    oh = next(m for _, c, m, _t in ss_letters if c == 'Ô')
    back &= ~dilate(oh, 4)   # atrás do Ô, mas na frente das vizinhas
    fill(img, dilate(back, 1) & ~dilate(oh, 2), '#1c0b33'); fill(img, back, '#5fd2ff')
    fill(img, dilate(front, 1), '#1c0b33'); fill(img, front, '#e4fcff')
    return img


frames['logo'] = np.clip(logo(), 0, 255).astype(np.uint8)


# ------------------------------------------------------------------ ícones e molduras
INK = '#1c0b33'


def icon(name, w, h, layers, outline=True, pad=1, ink=INK):
    """layers: [(cor ou degradê [cores], função que desenha em 8x)]. Vira pixel art com contorno de 1 px."""
    SS = 8
    img = np.zeros((h, w, 4), float); solid = np.zeros((h, w), bool)
    for color, draw in layers:
        im = Image.new('L', (w * SS, h * SS), 0); d = ImageDraw.Draw(im)
        draw(d, lambda *v: [q * SS for q in v])
        m = np.array(im).reshape(h, SS, w, SS).mean((1, 3)) >= 127
        if isinstance(color, list):
            ys = np.nonzero(m.any(1))[0]; a, b = (ys[0], ys[-1]) if len(ys) else (0, 1)
            for y, x in zip(*np.nonzero(m)): img[y, x] = (*ramp_color(color, (y - a) / max(1, b - a), 5), 255)
        else: fill(img, m, color)
        solid |= m
    if outline: fill(img, dilate(solid, 1) & ~solid, ink)
    frames[name] = np.clip(img, 0, 255).astype(np.uint8)


GOLD = ['#fff6a0', '#ffd62e', '#ff9d1c']
AQUA = ['#eaffff', '#7af0ff', '#2fa8ff']
rr = lambda x0, y0, x1, y1, r: (lambda d, S: d.rounded_rectangle(S(x0, y0, x1, y1), r * 8, fill=255))
el = lambda x0, y0, x1, y1: (lambda d, S: d.ellipse(S(x0, y0, x1, y1), fill=255))
pg = lambda *p: (lambda d, S: d.polygon(S(*p), fill=255))
ln = lambda w, *p: (lambda d, S: d.line(S(*p), fill=255, width=int(w * 8), joint='curve'))
arc = lambda x0, y0, x1, y1, a, b, w: (lambda d, S: d.arc(S(x0, y0, x1, y1), a, b, fill=255, width=int(w * 8)))


def many(*fs):
    def go(d, S):
        for f in fs: f(d, S)
    return go


def star(cx, cy, r, r2, n=5, rot=-90):
    return pg(*[v for i in range(n * 2) for a in [math.radians(rot + i * 180 / n)] for v in (cx + math.cos(a) * (r if i % 2 == 0 else r2), cy + math.sin(a) * (r if i % 2 == 0 else r2))])


# mão de luva: aponta para cima e um pouco para a esquerda; a ponta do dedo fica em (9, 2)
icon('ic_hand', 30, 34, [
    ('#d8e2ff', many(rr(6, 1, 13, 22, 3.4), rr(11, 11, 17, 24, 3), rr(15, 12, 21, 25, 3), rr(19, 14, 25, 26, 3), rr(6, 15, 25, 29, 5), pg(1, 15, 5, 13, 9, 18, 9, 26, 5, 23))),
    ('#ffffff', many(rr(6, 1, 11.5, 20, 2.8), rr(11.5, 12, 15.5, 20, 2), rr(16, 13, 19.5, 20, 2), rr(20, 15, 23, 20, 1.6), rr(7, 17, 22, 26, 4))),
    (['#ff6a4a', '#d8283c'], rr(8, 27, 24, 33, 2)), ('#ffb09a', rr(9.5, 28, 22.5, 29.2, .5)),
    ('#a9b8ee', many(ln(1, 12.5, 14, 12.5, 20), ln(1, 17, 15, 17, 20.5), ln(1, 21, 16, 21, 21)))])
icon('ic_pause', 16, 16, [(['#ffffff', '#cfe0ff'], many(rr(2, 1.5, 6.6, 14.5, 1), rr(9.4, 1.5, 14, 14.5, 1)))])
icon('ic_play', 16, 16, [(['#ffffff', '#cfe0ff'], pg(3, 1, 14.5, 8, 3, 15))])
icon('ic_back', 18, 16, [(['#ffffff', '#cfe0ff'], many(pg(1, 8, 9, 1, 9, 15), rr(8, 5.4, 16.6, 10.6, 1)))])
icon('ic_sound', 20, 16, [(['#ffffff', '#cfe0ff'], many(rr(1, 5, 6, 11, 1), pg(4, 6, 10, 1, 10, 15, 4, 10))), ('#7af0ff', many(arc(7, 4, 14, 12, -60, 60, 1.7), arc(6, .5, 18.4, 15.5, -52, 52, 1.8)))])
icon('ic_mute', 20, 16, [(['#c7cde8', '#8f9ac9'], many(rr(1, 5, 6, 11, 1), pg(4, 6, 10, 1, 10, 15, 4, 10))), ('#ff5a5a', many(ln(2.2, 12.5, 4.5, 18.5, 11.5), ln(2.2, 18.5, 4.5, 12.5, 11.5)))])
icon('ic_cup', 22, 22, [('#e07a14', many(arc(1, 2, 9, 12, 60, 300, 2.2), arc(13, 2, 21, 12, 240, 480, 2.2))), (GOLD, many(rr(5, 1, 17, 6, 1), pg(5, 4, 17, 4, 15, 12, 12.4, 14, 12.4, 17, 9.6, 17, 9.6, 14, 7, 12))),
                         (['#ffb02e', '#e0641c'], rr(6, 16.6, 16, 21, 1)), ('#ffffff', rr(6.6, 2.4, 8.4, 9, .8))])
icon('ic_retry', 18, 18, [(['#ffffff', '#cfe0ff'], many(arc(2, 2.5, 16, 16.5, -30, 240, 3), pg(9.4, .6, 17.4, 2, 12.6, 9)))])
icon('ic_flag', 20, 22, [('#cfd8f6', rr(2, 1, 4.4, 21, 1)), ('#ffffff', pg(4, 2, 19, 2, 17, 7, 19, 12, 4, 12)), ('#241a44', many(pg(4, 2, 7.8, 2, 7.8, 7, 4, 7), pg(11.6, 2, 15.3, 2, 15.3, 7, 11.6, 7), pg(7.8, 7, 11.6, 7, 11.6, 12, 7.8, 12), pg(15.3, 7, 17, 7, 19, 12, 15.3, 12)))])
icon('ic_arrow', 20, 18, [(GOLD, many(rr(7, 1, 13, 9, 1), pg(1.5, 7.5, 18.5, 7.5, 10, 17)))])
icon('ic_side', 14, 18, [(GOLD, pg(12.6, 1.4, 12.6, 16.6, 1.4, 9))])
icon('ic_light', 18, 18, [(['#fffbd0', '#ffe14a', '#ffae1f'], star(9, 9.4, 8.2, 3.6, 4)), ('#ffffff', star(9, 9.2, 4.4, 1.9, 4))])
icon('ic_star', 18, 18, [(GOLD, star(9, 9.8, 8.4, 4.2)), ('#fffde0', star(8.4, 8.6, 3.4, 1.7))])
icon('ic_starx', 18, 18, [('#3b3a6e', star(9, 9.8, 8.4, 4.2))])
# atributos
icon('st_speed', 14, 14, [(['#fff6a0', '#ffb01f'], pg(8, .6, 2, 8, 6, 8, 5, 13.4, 12, 5.6, 7.8, 5.6))])
icon('st_accel', 14, 14, [(['#ffd62e', '#ff5a2a'], pg(7, .5, 11.6, 6, 12, 9.4, 9.6, 13, 4.4, 13, 2, 9.4, 3, 5.6, 5, 6.6)), ('#fff3a8', pg(7, 6.4, 9.4, 10, 8.4, 13, 5.6, 13, 4.8, 10))])
icon('st_control', 14, 14, [(['#eaffff', '#58c8ff'], many(arc(1, 1, 13, 13, 0, 360, 2.5), rr(2, 6, 12, 8.2, 0), rr(6, 7, 8.2, 12, 0)))])
icon('st_resist', 14, 14, [(['#d8ffb8', '#2fcf6e'], pg(1.6, 2, 7, .8, 12.4, 2, 12, 8, 7, 13.4, 2, 8)), ('#ffffff', pg(3.2, 3.4, 7, 2.6, 7, 11, 3.6, 7.4))])
# medalhas do pódio nas tabelas e celular girando
icon('ic_phone', 40, 40, [('#3a4796', rr(12, 4, 28, 36, 3)), (['#7af0ff', '#2f7bff'], rr(14, 8, 26, 31, 1)), ('#ffffff', rr(18, 32.4, 22, 34, .6))])


def disc(name, d, ramp, rim, lo, glossy=True, alpha=255):
    """Botão redondo de plástico: borda grossa, degradê e brilho em cima."""
    yy, xx = np.mgrid[0:d, 0:d]; c = d / 2 - .5
    r = np.hypot(xx - c, yy - c); img = np.zeros((d, d, 4), float)
    m = lambda q: r <= q
    R0 = d / 2 - .2
    fill(img, m(R0), INK, alpha); fill(img, m(R0 - 1.6), rim, alpha); fill(img, m(R0 - 4), INK, alpha)
    face = m(R0 - 5)
    for y, x in zip(*np.nonzero(face)): img[y, x] = (*ramp_color(ramp, (y - 5) / (d - 10), 7), alpha)
    if glossy:
        fill(img, face & (np.hypot((xx - c) / 1.0, (yy - d * .24) / .42) <= d * .30), '#ffffff', alpha)
        g = face & (np.hypot((xx - c) / 1.0, (yy - d * .27) / .42) <= d * .30)
        for y, x in zip(*np.nonzero(g)): img[y, x] = (*(ramp_color(ramp, 0) * .55 + 255 * .45), alpha)
    fill(img, face & ~shift(face, 0, -2), lo, alpha)
    frames[name] = np.clip(img, 0, 255).astype(np.uint8)


disc('bt_item', 56, ['#8fe6ff', '#39a8ff', '#2a5ff0'], '#ffffff', '#1b37a8')
disc('bt_item_off', 56, ['#24305f', '#18204a'], '#5d6db0', '#10163a', False, 150)
disc('bt_power', 56, ['#3a2f70', '#241a52'], '#5d6db0', '#160e38', False, 190)
disc('bt_power_on', 56, ['#fff3a0', '#ffd02e', '#ff8a1c'], '#ffffff', '#c4421a')


def plate(name, ramp, rim, lo, w=24, h=28, lip=4, hi='#ffffff', alpha=255):
    """Moldura de 9 partes (fatias de 9 px; 11 embaixo): cantos redondos, borda clara, "lábio" embaixo."""
    def rrect(x0, y0, x1, y1, r):
        im = Image.new('L', (w * 8, h * 8), 0); ImageDraw.Draw(im).rounded_rectangle([x0 * 8, y0 * 8, x1 * 8 - 1, y1 * 8 - 1], r * 8, fill=255)
        return np.array(im).reshape(h, 8, w, 8).mean((1, 3)) >= 127
    img = np.zeros((h, w, 4), float)
    fill(img, rrect(0, 0, w, h, 7), INK, alpha)
    fill(img, rrect(1.5, 1.5, w - 1.5, h - 1.5, 5.6), lo, alpha)
    fill(img, rrect(1.5, 1.5, w - 1.5, h - 1.5 - lip, 5.6), rim, alpha)
    face = rrect(3.5, 3.5, w - 3.5, h - 2 - lip, 4)
    for y, x in zip(*np.nonzero(face)): img[y, x] = (*ramp_color(ramp, (y - 3) / (h - 5 - lip), 6), alpha)
    frames[name] = np.clip(img, 0, 255).astype(np.uint8)


plate('ns_sun', ['#ffe45a', '#ffb629', '#ff8a1f'], '#fff7c0', '#b8361f')
plate('ns_sea', ['#6fd0ff', '#3a86f5', '#2b56d8'], '#d4f3ff', '#1a2f8c')
plate('ns_dark', ['#2c3576', '#222a63'], '#6f80cc', '#131a45')
plate('ns_panel', ['#1d2560', '#171d4e'], '#4a5aa8', '#0e1236', lip=2)
plate('ns_me', ['#ff9a2e', '#e8552a'], '#ffe66a', '#8a1f2a', lip=2)
plate('ns_input', ['#fff9e6', '#fff1cc'], '#ffd62e', '#b8361f', lip=2)

# fundo dos menus: xadrez de corrida bem suave com estrelas
tile = np.zeros((48, 48, 4), float)
for y in range(48):
    for x in range(48):
        k = ((x + y) // 24 + ((x - y) // 24)) % 2
        tile[y, x] = (*rgb('#16205c' if k else '#121a4d'), 255)
for x, y, c in ((12, 9, '#4a63c8'), (35, 30, '#ffd62e'), (24, 41, '#4a63c8'), (42, 5, '#3a4da8')):
    tile[y, x] = (*rgb(c), 255)
    if c == '#ffd62e':
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)): tile[y + dy, x + dx] = (*rgb('#8a7a3a'), 255)
frames['bg_tile'] = tile.astype(np.uint8)
# elétrons do logotipo
icon('logo_e0', 9, 9, [(['#ffffff', '#ffe14a', '#ff9d1c'], el(1, 1, 8, 8))])
icon('logo_e1', 9, 9, [(['#ffffff', '#ff8ad8', '#e8309a'], el(1, 1, 8, 8))])


# === salvar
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
    print(f'ui.png {im.size}, {len(fr)} quadros')
