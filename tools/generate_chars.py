#!/usr/bin/env python3
"""Corrida Atômika: gera o atlas dos personagens (assets/chars.png + chars.json).

Uso: python3 tools/generate_chars.py            tudo
     python3 tools/generate_chars.py faustina   só quem tem "faustina" no id (o resto vem do cache)
     python3 tools/generate_chars.py pack       só remonta o atlas com o que está no cache
Os quadros de cada piloto são renderizados por tools/splat3d.py a partir dos modelos de tools/chars3d.py e ficam em
cache em tools/.cache-chars (fora do git). Os retratos vêm de assets/source/portraits-v2/<id>.png
(ilustrações originais feitas com o Codex, já recortadas; na line-up o capacete fechado segue o modelo 3D daqui).
Precisa só de numpy e Pillow. Com 4 núcleos leva uns 3 minutos. Toda a arte é original.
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

os.environ.setdefault('OMP_NUM_THREADS', '1')
sys.path.insert(0, str(Path(__file__).resolve().parent))
from chars3d import KARTS, pose, race_scene, podium_scene  # noqa: E402
from splat3d import shoot, outline  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
GAME = ROOT / 'src' / 'games' / 'corrida-atomika'
OUT = GAME / 'assets'
SRC = ROOT / 'assets' / 'source' / 'portraits-v2'
CACHE = ROOT / 'tools' / '.cache-chars'
# O kart tem 80 px, o tamanho dele na tela perto da câmera (pixels 1:1); a sobra do quadro evita cortar véu, bandeira e asas.
RACE, POD, FACE = 104, (72, 96), 96
SCALE, POD_SCALE = 1.113, 1.13
CENTER = (0, 0, -2)

# quadro: (guinada, rolagem, pose). Esquerda = -x; o piloto se inclina para dentro da curva.
RACE_POSES = {
    'c': (0, 0, {}),
    'l1': (13, 0, dict(steer=-14, lean=-1.6, tilt=-3, turn=8, wind=1.0)),
    'r1': (-13, 0, dict(steer=14, lean=1.6, tilt=3, turn=-8, wind=1.6)),
    'l2': (34, -4, dict(steer=26, lean=-4.2, tilt=-9, turn=4, wind=2.4, lift=.10)),
    'r2': (-34, 4, dict(steer=-26, lean=4.2, tilt=9, turn=-4, wind=3.0, lift=.10)),
    'air': (-6, 3, dict(air=True, arm='up', wind=3.8, lift=.42, tilt=5, pitch=9)),
}


def tidy(img, colors=44):
    """Limita as cores do quadro, mantém alfa binário e põe o contorno externo de 1 px."""
    a = np.array(img)
    m = a[..., 3] > 0
    flat = Image.fromarray(a[m][:, :3].reshape(-1, 1, 3), 'RGB')
    q = flat.quantize(colors, method=Image.Quantize.MEDIANCUT, kmeans=2, dither=Image.Dither.NONE).convert('RGB')
    a[m, :3] = np.array(q).reshape(-1, 3)
    a[~m] = 0
    return outline(Image.fromarray(a, 'RGBA'))


def job(args):
    ch, kind, key = args
    d = CACHE / ch['id']
    d.mkdir(parents=True, exist_ok=True)
    clip = {}

    def save(name, r):
        tidy(r[0]).save(d / f'{name}.png')
        if r[1]:
            clip[name] = r[1]
    if kind == 'race':
        yaw, roll, kw = RACE_POSES[key]
        sc = race_scene(ch, pose(**kw), SCALE)
        save(f'kart_{key}', shoot(sc, RACE, RACE, yaw=yaw, roll=roll, center=CENTER))
        if key == 'c':
            for i in range(8):
                save(f'kart_spin{i}', shoot(sc, RACE, RACE, yaw=i * 45, center=CENTER))
    else:
        sc = podium_scene(ch, key, POD_SCALE)
        w, h = POD
        save(f'podium_{key}', shoot(sc, w, h, yaw=180, pitch=7, base=h - 1 - (7 if key == 2 else 0), dist=300, line=5))
    return ch['id'], kind, key, clip


# ---------------------------------------------------------------- retratos
def portrait(ch):
    """Reduz o retrato (RGBA já recortado) para 96x96: cada pixel é a cor dominante do bloco, sem borrão."""
    a = np.array(Image.open(SRC / f"{ch['id']}.png").convert('RGBA')).astype(int)
    h, w = a.shape[:2]
    im, m = a[..., :3], a[..., 3] > 0
    n = FACE - 2
    s = max(w, h)
    out = np.zeros((FACE, FACE, 4), dtype=np.uint8)
    for j in range(n):
        for i in range(n):
            fx, fy = w / 2 - s / 2 + i * s / n, h - s + j * s / n
            a0, a1, b0, b1 = int(max(0, fx)), int(min(w, fx + s / n + .5)), int(max(0, fy)), int(min(h, fy + s / n + .5))
            if a1 <= a0 or b1 <= b0 or m[b0:b1, a0:a1].mean() < .5:
                continue
            c = im[b0:b1, a0:a1][m[b0:b1, a0:a1]]
            near = c[np.argsort(np.abs(c - np.median(c, 0)).sum(1))[:max(1, len(c) * 3 // 5)]]
            out[j + 2, i + 1] = (*near.mean(0).round().astype(int), 255)
    return tidy(Image.fromarray(out, 'RGBA'), 56)


# ---------------------------------------------------------------- balões de emoção 20x20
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
    return outline(Image.fromarray(im, 'RGBA'))


def save_png(img, path):
    """PNG RGBA sem filtro de linha: em pixel art com poucas cores fica com metade do tamanho do modo automático."""
    a = np.array(img)
    raw = b''.join(b'\0' + row.tobytes() for row in a)

    def chunk(t, d):
        return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
    path.write_bytes(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', img.width, img.height, 8, 6, 0, 0, 0))
                     + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b''))


def pack(frames, width=1024):
    items = sorted(frames.items(), key=lambda kv: (-kv[1].height, kv[0]))
    x = y = shelf = 0
    pos, seen = {}, {}
    for name, im in items:
        key = (im.size, im.tobytes())
        if key in seen:                       # quadro repetido (reto = giro 0) divide o mesmo lugar
            pos[name] = seen[key]
            continue
        if x + im.width > width:
            x, y, shelf = 0, y + shelf, 0
        pos[name] = seen[key] = (x, y)
        x += im.width
        shelf = max(shelf, im.height)
    atlas = Image.new('RGBA', (width, y + shelf), (0, 0, 0, 0))
    for name, im in frames.items():
        atlas.paste(im, pos[name])
    return atlas, {n: {'x': pos[n][0], 'y': pos[n][1], 'w': im.width, 'h': im.height} for n, im in frames.items()}


def main():
    want = sys.argv[1:]
    chars = json.loads((GAME / 'data' / 'characters.json').read_text())['characters']
    for ch in [c for c in chars if c['id'] not in KARTS]:
        print(f"  aviso: {ch['id']} ainda não tem modelo em tools/chars3d.py (fica com o desenho do atlas antigo)")
    chars = [c for c in chars if c['id'] in KARTS]
    jobs = [(ch, 'race', k) for ch in chars for k in RACE_POSES] + [(ch, 'podium', f) for ch in chars for f in range(4)]
    jobs = [j for j in jobs if not want or any(w in j[0]['id'] for w in want)]
    if want == ['pack']:
        jobs = []
    with ProcessPoolExecutor(os.cpu_count()) as ex:
        for cid, kind, key, clip in ex.map(job, jobs):
            if clip:
                print(f'  aviso: {cid} {clip} pontos fora do quadro')
    frames = {}
    for ch in chars:
        d = CACHE / ch['id']
        for k in list(RACE_POSES) + [f'spin{i}' for i in range(8)]:
            frames[f"kart_{ch['id']}_{k}"] = Image.open(d / f'kart_{k}.png').convert('RGBA')
        for f in range(4):
            frames[f"podium_{ch['id']}_{f}"] = Image.open(d / f'podium_{f}.png').convert('RGBA')
        # quem tem foto autorizada fica com o retrato da foto, feito pelo generate_assets.py
        if (SRC / f"{ch['id']}.png").exists() and not (SRC.parent / 'photos' / f"{ch['id']}.jpg").exists():
            frames[f"portrait_{ch['id']}"] = portrait(ch)
    for e in EMOTES:
        frames[f'emote_{e}'] = emote(e)
    widths = []
    for ch in chars:      # largura roda a roda no quadro reto: últimas linhas, onde só há pneu e para-choque
        a = np.array(frames[f"kart_{ch['id']}_c"])[-8:, :, 3].any(0).nonzero()[0]
        widths.append(int(a[-1] - a[0] + 1))
    kart_px = int(np.median(widths))
    atlas, meta = pack(frames)
    save_png(atlas, OUT / 'chars.png')
    (OUT / 'chars.json').write_text(json.dumps({'kartPx': kart_px, 'meta': {'image': 'chars.png', 'size': list(atlas.size),
                                                'generator': 'tools/generate_chars.py'}, 'frames': meta}, indent=0))
    man = json.loads((OUT / 'manifest.json').read_text())
    if 'chars' not in man['atlases']:
        man['atlases'].append('chars')
        (OUT / 'manifest.json').write_text(json.dumps(man) + '\n')
    print(f'chars.png {atlas.size[0]}x{atlas.size[1]}, {len(frames)} quadros, kartPx {kart_px} (por piloto: {widths}), '
          f'{(OUT / "chars.png").stat().st_size // 1024} KB')


if __name__ == '__main__':
    main()
