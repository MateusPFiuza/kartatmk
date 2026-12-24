#!/usr/bin/env python3
"""Corrida Atomika: pilotos, pódio, retratos, efeitos dos poderes e ícones de item (assets/chars.png + chars.json).

Entradas em assets/source/sprites/ (pixel art original, fundo de uma cor só, uma folha por pedido ao Codex):
  <id>-race.png     8 quadros, 4x2: costas, costas virando, derrapagem, manobra / lado, frente 3/4, frente, abaixado no turbo
  <id>-podium.png   4 poses em fila          <id>-portrait.png   busto
  fx.png            efeitos, 4x3             icons.png           ícones, 4x2
Todos os karts apontam para a esquerda; o lado direito é o espelho. Cada pixel do jogo é a cor dominante do bloco que ele
cobre na folha, então nada fica borrado. Uso: python3 tools/generate_sprites.py   (uns 30 s; precisa de numpy e Pillow)
"""
import json
import os
import struct
import sys
import zlib
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
GAME = ROOT / 'src' / 'games' / 'corrida-atomika'
OUT, SRC = GAME / 'assets', ROOT / 'assets' / 'source' / 'sprites'
KART_PX = 80                 # largura do kart (roda a roda) no quadro de costas = tamanho dele na tela
RACE, POD, FACE = (124, 116), (92, 118), 112
POD_H = 88                   # altura do piloto em pé
INK = (24, 14, 34)
# folha fx.png: (nome, largura em px); icons.png: na ordem de ITEM_ICONS
FX = [('fx_tornado_0', 74), ('fx_tornado_1', 74), ('fx_dove_0', 46), ('fx_dove_1', 46),
      ('fx_atom', 46), ('fx_fire_0', 62), ('fx_fire_1', 62), ('fx_wave', 132),
      ('fx_jet_0', 26), ('fx_jet_1', 26), ('fx_bread', 34), ('fx_burst', 130)]
ITEM_ICONS = ['turbo', 'shield', 'comet', 'blackhole', 'pulse', 'triple', 'magnet', 'nova']


def load(path):
    """Folha -> (cores, máscara). A cor do fundo é lida do canto; restos dela nas bordas saem da máscara."""
    src = Image.open(path)
    im = np.array(src.convert('RGB')).astype(int)
    if src.mode == 'RGBA':   # folha que já veio recortada
        return im, np.array(src)[..., 3] > 0
    key = np.median(im[:6, :6].reshape(-1, 3), 0)
    r, g, b = im[..., 0], im[..., 1], im[..., 2]
    if key[1] > 128:         # verde
        bg = (g > 110) & (g - np.maximum(r, b) > 60)
    else:                    # magenta
        bg = (np.minimum(r, b) > 110) & (np.minimum(r, b) - g > 75) & (np.abs(r - b) < 90)
    return im, ~bg


def runs(occ, n):
    """Divide uma projeção em n faixas ocupadas, cortando nos maiores vãos."""
    idx = np.flatnonzero(occ)
    cuts = sorted(sorted(range(1, len(idx)), key=lambda i: idx[i - 1] - idx[i])[:n - 1])
    parts = np.split(idx, cuts)
    return [(p[0], p[-1] + 1) for p in parts]


def cells(mask, cols, rows):
    """Caixas (x0, y0, x1, y1) dos desenhos, em ordem de leitura."""
    out, solid = [], mask.copy()
    for y0, y1 in runs(solid.sum(1) > 2, rows):
        for x0, x1 in runs(solid[y0:y1].sum(0) > 1, cols):
            ys = np.flatnonzero(solid[y0:y1, x0:x1].sum(1) > 1)
            out.append((x0, y0 + ys[0], x1, y0 + ys[-1] + 1))
    return out


def shrink(im, mask, box, s, colors=48):
    """Reduz a caixa por `s`: cada pixel vira a média das cores mais próximas da mediana do bloco."""
    x0, y0, x1, y1 = box
    w, h = max(1, round((x1 - x0) / s)), max(1, round((y1 - y0) / s))
    out = np.zeros((h, w, 4), np.uint8)
    for j in range(h):
        a0, a1 = int(y0 + j * s), max(int(y0 + j * s) + 1, int(round(y0 + (j + 1) * s)))
        for i in range(w):
            b0, b1 = int(x0 + i * s), max(int(x0 + i * s) + 1, int(round(x0 + (i + 1) * s)))
            m = mask[a0:a1, b0:b1]
            if m.size == 0 or m.mean() < .5:
                continue
            c = im[a0:a1, b0:b1][m]
            near = c[np.argsort(np.abs(c - np.median(c, 0)).sum(1))[:max(1, len(c) // 2)]]
            out[j, i] = (*near.mean(0).round().astype(int), 255)
    return tidy(out, colors)


def tidy(a, colors):
    m = a[..., 3] > 0
    if not m.any():
        return a
    q = Image.fromarray(a[m][:, :3].reshape(-1, 1, 3), 'RGB').quantize(colors, method=Image.Quantize.MEDIANCUT, kmeans=2,
                                                                       dither=Image.Dither.NONE).convert('RGB')
    a[m, :3] = np.array(q).reshape(-1, 3)
    return a


def outlined(a):
    """Contorno escuro de 1 px por fora (dá leitura sobre qualquer cenário)."""
    a = np.pad(a, ((1, 1), (1, 1), (0, 0)))
    m = a[..., 3] > 0
    n = np.zeros_like(m)
    n[1:] |= m[:-1]; n[:-1] |= m[1:]; n[:, 1:] |= m[:, :-1]; n[:, :-1] |= m[:, 1:]
    a[n & ~m] = (*INK, 255)
    return a


def place(a, size, cx=None):
    """Encaixa no quadro `size`, com a base embaixo e a coluna `cx` no meio."""
    W, H = size
    out = np.zeros((H, W, 4), np.uint8)
    h, w = a.shape[:2]
    x = round(W / 2 - (w / 2 if cx is None else cx))
    sx0, sx1 = max(0, -x), min(w, W - x)
    if sx0 or sx1 < w or h > H:
        lost = int((a[..., 3] > 0).sum() - (a[max(0, h - H):, sx0:sx1, 3] > 0).sum())
        if lost > 12:
            print(f'  aviso: {lost} px fora do quadro {size}')
    a = a[max(0, h - H):, sx0:sx1]
    out[H - a.shape[0]:, x + sx0:x + sx1] = a
    return out


def lean(a, px):
    """Inclina o piloto para o lado da curva: as rodas ficam, as linhas de cima andam até `px`."""
    H = a.shape[0]
    out = np.zeros_like(a)
    for y in range(H):
        out[y] = np.roll(a[y], round(px * max(0, (H - 14 - y) / (H - 14)) ** 1.2), 0)
    return out


def racer(cid, saint=False):
    im, m = load(SRC / f'{cid}-race.png')
    bx = cells(m, 4, 2)
    x0, y0, x1, y1 = bx[0]
    base = m[y1 - (y1 - y0) // 5:y1, x0:x1].any(0).nonzero()[0]      # as rodas do quadro de costas dão a escala
    s = (base[-1] - base[0] + 1) / KART_PX
    f = []
    for i, b in enumerate(bx):
        a = outlined(shrink(im, m, b, s))
        low = a[-a.shape[0] // 4:, :, 3].any(0).nonzero()[0]
        f.append(place(a, RACE, (low[0] + low[-1] + 1) / 2 if i in (0, 6, 7) else None))
    mir = lambda a: a[:, ::-1]
    spin = [f[0], f[2], f[4], f[5], f[6], mir(f[5]), mir(f[4]), mir(f[2])]
    out = {'c': f[0], 'l1': lean(f[0], -5), 'r1': lean(f[0], 5), 'lm': f[1], 'rm': mir(f[1]), 'l2': f[2], 'r2': mir(f[2]),
           'air': f[3], 'b': f[7], **{f'spin{i}': a for i, a in enumerate(spin)}}
    res = {f'kart_{cid}_{k}': v for k, v in out.items()}
    im, m = load(SRC / f'{cid}-podium.png')
    bx = cells(m, 4, 1)
    s = (bx[0][3] - bx[0][1]) / POD_H
    floor = max(b[3] for b in bx)
    for i, b in enumerate(bx):
        a = outlined(shrink(im, m, b, s))
        up = min(10, round((floor - b[3]) / s)) if i == 2 else 0     # o pulo sai do chão
        p = place(a, (POD[0], POD[1] - up))
        res[f'podium_{cid}_{i}'] = np.pad(p, ((0, up), (0, 0), (0, 0)))
    if saint:                # os santos não pulam: a pose vira a da mão no peito, apontando para o céu
        res[f'podium_{cid}_2'] = res[f'podium_{cid}_3']
    im, m = load(SRC / f'{cid}-portrait.png')
    b = cells(m, 1, 1)[0]
    s = max(b[2] - b[0], b[3] - b[1]) / (FACE - 2)
    res[f'portrait_{cid}'] = place(outlined(shrink(im, m, b, s, 64)), (FACE, FACE))
    return res


def extras(_):
    res = {}
    im, m = load(SRC / 'fx.png')
    for (name, w), b in zip(FX, cells(m, 4, 3)):
        res[name] = shrink(im, m, b, (b[2] - b[0]) / w, 32)
    im, m = load(SRC / 'icons.png')
    for name, b in zip(ITEM_ICONS, cells(m, 4, 2)):
        res[f'item_{name}'] = place(outlined(shrink(im, m, b, max(b[2] - b[0], b[3] - b[1]) / 38, 32)), (40, 40))
    for e in EMOTES:
        res[f'emote_{e}'] = emote(e)
    return res


# balões de emoção, 20x20
EMOTES = {
    'feliz': ['..k...k..', '..k...k..', '..k...k..', '.........', 'k.......k', '.krrrrrk.', '..krrrk..', '...kkk...'],
    'susto': ['...rrr...', '...rrr...', '...rrr...', '...rrr...', '....r....', '.........', '...rrr...', '...rrr...'],
    'estrela': ['....o....', '...oyo...', 'oooyyyooo', 'oyyyyyyyo', '.oyyyyyo.', '.oyyyyyo.', 'oyyoooyyo', 'ooo...ooo'],
    'musica': ['...bbbbbb', '...bbbbbb', '...b....b', '...b....b', '.bbb..bbb', 'bbbb.bbbb', 'bbb..bbb.', '.........'],
    'suor': ['....c....', '...cCc...', '...cCc...', '..cCCCc..', '.cCwCCCc.', '.cCwCCCc.', '.cCCCCCc.', '..ccccc..'],
    'coracao': ['.rrr.rrr.', 'rwwrrrrrr', 'rwrrrrrrr', 'rrrrrrrrr', '.rrrrrrd.', '..rrrrd..', '...rrd...', '....d....'],
}
ECOL = {'k': '#2a1e38', 'r': '#ee2c48', 'o': '#d88410', 'y': '#ffd23f', 'b': '#3a5ae0', 'c': '#2a8ad8', 'C': '#6cc8ff',
        'w': '#ffffff', 'd': '#b4183a'}


def emote(name):
    im = np.zeros((20, 20, 4), dtype=np.uint8)

    def px(x, y, h):
        im[y, x] = (*(int(h[i:i + 2], 16) for i in (1, 3, 5)), 255)
    for y in range(1, 16):
        inset = {1: 3, 2: 1, 3: 1, 13: 1, 14: 1, 15: 3}.get(y, 0)
        for x in range(1 + inset, 19 - inset):
            px(x, y, '#ffffff' if y < 13 else '#c8d2f0')
    for y, (a, c) in {16: (6, 10), 17: (6, 8), 18: (6, 7)}.items():
        for x in range(a, c):
            px(x, y, '#c8d2f0' if y < 17 else '#ffffff')
    g = EMOTES[name]
    for j, row in enumerate(g):
        for i, c in enumerate(row):
            if c != '.':
                px(5 + i, 4 + j, ECOL[c])
    return outlined(im)[1:-1, 1:-1]


def pack(frames, width=1024):
    items = sorted(frames.items(), key=lambda kv: (-kv[1].shape[0], kv[0]))
    x = y = shelf = 0
    pos, seen = {}, {}
    for name, a in items:
        key = (a.shape, a.tobytes())
        if key in seen:                       # quadro repetido divide o mesmo lugar
            pos[name] = seen[key]
            continue
        h, w = a.shape[:2]
        if x + w > width:
            x, y, shelf = 0, y + shelf, 0
        pos[name] = seen[key] = (x, y)
        x += w
        shelf = max(shelf, h)
    atlas = np.zeros((y + shelf, width, 4), np.uint8)
    meta = {}
    for name, a in frames.items():
        (px, py), (h, w) = pos[name], a.shape[:2]
        atlas[py:py + h, px:px + w] = a
        meta[name] = {'x': px, 'y': py, 'w': w, 'h': h}
    return atlas, meta


def save_png(a, path):
    """PNG RGBA sem filtro de linha: em pixel art com poucas cores fica bem menor que no modo automático."""
    a = a.copy()
    a[a[..., 3] == 0] = 0

    def chunk(t, d):
        return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
    raw = b''.join(b'\0' + row.tobytes() for row in a)
    path.write_bytes(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', a.shape[1], a.shape[0], 8, 6, 0, 0, 0))
                     + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b''))


def main():
    data = json.loads((GAME / 'data' / 'characters.json').read_text())['characters']
    chars = [c['id'] for c in data]
    miss = [f'{c}-{k}.png' for c in chars for k in ('race', 'podium', 'portrait') if not (SRC / f'{c}-{k}.png').exists()]
    if miss:
        sys.exit('Faltam folhas em assets/source/sprites: ' + ', '.join(miss))
    frames = {}
    with ProcessPoolExecutor(os.cpu_count()) as ex:
        for r in [ex.submit(racer, c['id'], c.get('kind') == 'saint') for c in data] + [ex.submit(extras, 0)]:
            frames.update(r.result())
    atlas, meta = pack(frames)
    save_png(atlas, OUT / 'chars.png')
    (OUT / 'chars.json').write_text(json.dumps({'kartPx': KART_PX, 'meta': {'image': 'chars.png', 'size': [atlas.shape[1], atlas.shape[0]],
                                                'generator': 'tools/generate_sprites.py'}, 'frames': meta}, indent=0))
    print(f'chars.png {atlas.shape[1]}x{atlas.shape[0]}, {len(frames)} quadros, {(OUT / "chars.png").stat().st_size // 1024} KB')


if __name__ == '__main__':
    main()
