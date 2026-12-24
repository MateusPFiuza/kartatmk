#!/usr/bin/env python3
"""Corrida Atomika: cenários (panoramas do céu e objetos ao lado da pista), luzes e rampas.

Entradas em assets/source/world/: pano-<fase>.png (paisagem larga) e props-<fase>.png (folha 3x2 em fundo magenta),
imagens originais geradas para este jogo. Saídas: assets/bg-<fase>.png, assets/world.png e assets/world.json.
Uso: python3 tools/generate_world.py
"""
import json
import math
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'assets' / 'source' / 'world'
OUT = ROOT / 'src' / 'games' / 'corrida-atomika' / 'assets'

# folha 3x2 de cada fase, na ordem em que os objetos aparecem: (nome, largura em px do jogo).
# 'objetos' tem os itens da pista, iguais em todas as fases; os quadros de animação saem deles em animate()
SHEETS = {
    'orbita': [('w_beacon', 24), ('w_panel', 128), ('w_dome', 128), ('w_dish', 92), ('w_rocket', 84), ('w_gate_orbita', 250)],
    'nebulosa': [('w_lamp', 26), ('w_crystal_a', 72), ('w_crystal_b', 108), ('w_bloom', 88), ('w_jelly', 80), ('w_gate_nebulosa', 230)],
    'asteroides': [('w_lantern', 26), ('w_rock_a', 80), ('w_rock_b', 132), ('w_vent', 78), ('w_drill', 112), ('w_gate_asteroides', 216)],
    'evento': [('w_sign', 128), ('w_crowd', 132), ('w_speakers', 74), ('w_flag', 44), ('w_stage', 156), ('w_tires', 104)],   # identidade do Geração Atomika
    'cidade': [('w_post', 40), ('w_ipe', 124), ('w_casas', 150), ('w_velha', 128), ('w_canoa', 122), ('w_gate_aparecida', 250)],   # Aparecida, SP
    'rota': [('w_bondinho', 96), ('w_torre', 84), ('aro', 132), ('w_boia', 46), ('w_balao', 84), ('onda', 170)],
    'kit': [('asa_1', 142), ('asa_0', 78), ('boia_kart', 108), ('agua_0', 118), ('agua_1', 118), ('w_nuvem', 150)],   # peças do kart no voo e na água
    'objetos': [('box_a', 62), ('box_b', 62), ('rock', 84), ('hole_a', 92), ('comet_a', 44), ('ramp', 190)],
}
PANO_W, PANO_BLEND = 400, 14
PANO_CROP = {'aparecida': (0.0, 0.97), 'orbita': (0.0, 0.86), 'nebulosa': (0.0, 0.88), 'asteroides': (0.0, 0.92)}


def panorama(pid):
    im = Image.open(SRC / f'pano-{pid}.png').convert('RGB')
    a, b = PANO_CROP[pid]
    im = im.crop((0, int(im.height * a), im.width, int(im.height * b)))
    w = PANO_W + PANO_BLEND
    h = round(im.height * w / im.width)
    px = np.asarray(im.resize((w, h), Image.BOX)).astype(np.float32)
    out = px[:, :PANO_W].copy()
    for x in range(PANO_BLEND):   # emenda: a borda esquerda se funde com o que vem depois da direita
        t = x / PANO_BLEND
        out[:, x] = px[:, x] * t + px[:, x + PANO_W] * (1 - t)
    im = Image.fromarray(out.astype(np.uint8), 'RGB')
    return im.quantize(colors=72, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)


def sheet(pid):
    return SRC / (f'{pid}.png' if pid in ('objetos', 'evento', 'cidade', 'rota', 'kit') else f'props-{pid}.png')


def cutouts(pid):
    im = np.asarray(Image.open(sheet(pid)).convert('RGB')).astype(np.int32)
    r, g, b = im[..., 0], im[..., 1], im[..., 2]
    bg = (np.minimum(r, b) - g > 70) & (abs(r - b) < 90)   # magenta e a franja em volta dele
    H, W = bg.shape
    for i, (name, width) in enumerate(SHEETS[pid]):
        cx, cy = i % 3, i // 3
        x0, y0, x1, y1 = W * cx // 3, H * cy // 2, W * (cx + 1) // 3, H * (cy + 1) // 2
        m = ~bg[y0:y1, x0:x1]
        cols = m.sum(0) > 2   # sobras do objeto vizinho que invadem a célula: ficam fora os blocos de colunas muito pequenos
        edges = np.flatnonzero(np.diff(np.concatenate(([0], cols.astype(int), [0]))))
        for p, q in zip(edges[::2], edges[1::2]):
            if m[:, p:q].sum() < m.sum() * 0.03:
                m[:, p:q] = False
        ys, xs = np.where(m.sum(1) > 2)[0], np.where(m.sum(0) > 2)[0]
        ya, yb, xa, xb = ys[0], ys[-1] + 1, xs[0], xs[-1] + 1
        rgb, m = im[y0:y1, x0:x1][ya:yb, xa:xb], m[ya:yb, xa:xb]
        h = max(1, round(width * (yb - ya) / (xb - xa)))
        yield name, reduce(rgb, m, width, h)


def reduce(rgb, m, w, h):
    """Média só dos pixels do objeto (sem puxar magenta), alfa binário e contorno escuro de 1 px."""
    f = m.astype(np.float32)
    box = lambda a: np.asarray(Image.fromarray(a.astype(np.float32), 'F').resize((w, h), Image.BOX))
    cov = box(f)
    col = np.stack([box(rgb[..., c] * f) / np.maximum(cov, 1e-3) for c in range(3)], -1)
    solid = cov > 0.45
    col = np.clip((col - 128) * 1.08 + 128, 0, 255).astype(np.uint8)
    im = Image.fromarray(col, 'RGB').quantize(colors=40, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert('RGB')
    out = np.zeros((h + 2, w + 2, 4), np.uint8)
    s = np.zeros((h + 2, w + 2), bool); s[1:-1, 1:-1] = solid
    out[1:-1, 1:-1, :3] = np.asarray(im); out[..., 3] = s * 255
    ring = ~s & (np.roll(s, 1, 0) | np.roll(s, -1, 0) | np.roll(s, 1, 1) | np.roll(s, -1, 1))
    out[ring] = (22, 14, 34, 255)
    return Image.fromarray(out, 'RGBA')


def light(frame, n=22):
    """Luz que enche o medidor: um ponto de luz com brilho em cruz que gira de leve e pulsa."""
    im = Image.new('RGBA', (n, n)); px = im.load(); c = (n - 1) / 2
    ang = frame / 4 * math.pi / 2
    tones = [(255, 255, 255), (255, 250, 190), (255, 224, 90), (255, 170, 40)]
    for y in range(n):
        for x in range(n):
            dx, dy = x - c, y - c
            r = math.hypot(dx, dy); a = math.atan2(dy, dx) - ang
            ray = 0.5 + 0.5 * math.cos(4 * a)
            edge = 4.4 + 5.6 * ray ** 5
            if r <= edge:
                px[x, y] = tones[min(3, int(r / edge * 2.2 + (r > 3) + (r > 6)))] + (255,)
    s = np.asarray(im).copy(); al = s[..., 3] > 0
    ring = ~al & (np.roll(al, 1, 0) | np.roll(al, -1, 0) | np.roll(al, 1, 1) | np.roll(al, -1, 1))
    s[ring] = (150, 70, 10, 255)
    return Image.fromarray(s, 'RGBA')


def animate(fr):
    """Quadros de animação feitos a partir dos recortes: caixa girando, asteroide rolando, buraco negro rodando."""
    flip = Image.Transpose.FLIP_LEFT_RIGHT
    a, b, rock, hole, comet = (fr.pop(k) for k in ('box_a', 'box_b', 'rock', 'hole_a', 'comet_a'))
    n = max(a.width, a.height, b.width, b.height)
    sq = lambda im, n: (lambda c: (c.alpha_composite(im, ((n - im.width) // 2, n - im.height)), c)[1])(Image.new('RGBA', (n, n)))
    for i, im in enumerate((a, b, a.transpose(flip), b.transpose(flip))):
        fr[f'box_{i}'] = sq(im, n)
    r = sq(rock, max(rock.size))
    for i, t in enumerate((None, Image.Transpose.ROTATE_270, Image.Transpose.ROTATE_180, Image.Transpose.ROTATE_90)):
        fr[f'asteroid_{i}'] = r if t is None else r.transpose(t)
    # o disco gira: roda a imagem "de cima" (esticada até virar círculo) e achata de novo
    w, h = hole.size
    for i in range(4):
        t = hole.resize((w, w), Image.NEAREST).rotate(-i * 22.5, Image.NEAREST).resize((w, h), Image.NEAREST)
        fr[f'hole_{i}'] = t
    fr['comet_0'], fr['comet_1'] = comet, comet.transpose(flip)
    return fr


def pack(frames, width=1024):
    x = y = shelf = 0; pos = {}
    for name, im in sorted(frames.items(), key=lambda kv: (-kv[1].height, kv[0])):
        if x + im.width + 1 > width:
            x, y, shelf = 0, y + shelf + 1, 0
        pos[name] = (x, y); x += im.width + 1; shelf = max(shelf, im.height)
    atlas = Image.new('RGBA', (width, y + shelf + 1)); meta = {}
    for name, im in frames.items():
        atlas.alpha_composite(im, pos[name]); meta[name] = {'x': pos[name][0], 'y': pos[name][1], 'w': im.width, 'h': im.height}
    return atlas, meta


def main():
    frames = {f'light_{f}': light(f) for f in range(4)}
    for pid in PANO_CROP:
        panorama(pid).save(OUT / f'bg-{pid}.png', optimize=True)
    for pid in SHEETS:
        if sheet(pid).exists():
            fr = dict(cutouts(pid))
            frames.update(animate(fr) if pid == 'objetos' else fr)
    atlas, meta = pack(frames)
    atlas.quantize(colors=255, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE).save(OUT / 'world.png', optimize=True)
    (OUT / 'world.json').write_text(json.dumps({'frames': meta}, indent=0, sort_keys=True))
    print('world', atlas.size, len(frames), 'quadros')


if __name__ == '__main__':
    main()
