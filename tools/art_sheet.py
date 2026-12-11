#!/usr/bin/env python3
"""Folha de aprovação da arte: cada piloto em todos os quadros do atlas (retrato, corrida, giro e pódio), ampliada.

Uso: python3 tools/art_sheet.py [saida.png] [escala] [santos|todos]
Padrão: docs/screenshots/arte-santos-4x.png, escala 4, só os 4 santos. Lê o atlas já gerado.
"""
import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / 'src' / 'games' / 'corrida-atomika' / 'assets'
CHARS = ROOT / 'src' / 'games' / 'corrida-atomika' / 'data' / 'characters.json'


def main():
    out = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'docs' / 'screenshots' / 'arte-santos-4x.png'
    k = int(sys.argv[2]) if len(sys.argv) > 2 else 4
    which = sys.argv[3] if len(sys.argv) > 3 else 'santos'
    atlas = Image.open(ASSETS / 'atlas.png').convert('RGBA')
    frames = json.loads((ASSETS / 'atlas.json').read_text())['frames']
    chars = json.loads(CHARS.read_text())['characters']
    if which == 'santos':
        chars = [c for c in chars if c['kind'] == 'saint']
    cols = ['portrait'] + [f'kart_{m}' for m in ('c', 'l', 'r', 'spin0', 'spin1', 'spin2', 'spin3')] + \
        [f'podium_{f}' for f in range(4)]
    labels = ['retrato', 'frente', 'esq.', 'dir.', 'giro 0', 'giro 1', 'giro 2', 'giro 3',
              'pódio 0', 'pódio 1', 'pódio 2', 'pódio 3']

    def get(ch, col):
        name = f"portrait_{ch['id']}" if col == 'portrait' else col.replace('kart_', f"kart_{ch['id']}_").replace(
            'podium_', f"podium_{ch['id']}_")
        f = frames[name]
        return atlas.crop((f['x'], f['y'], f['x'] + f['w'], f['y'] + f['h']))

    pad, lab, rowh = 4, 13, 66
    widths = [max(get(c, col).width for c in chars) for col in cols]
    W = (sum(widths) + pad * (len(cols) + 1)) * k
    H = (lab + len(chars) * (rowh + pad + lab) + pad) * k
    sheet = Image.new('RGBA', (W, H), (34, 40, 74, 255))
    d = ImageDraw.Draw(sheet)
    try:
        font = ImageFont.truetype('DejaVuSans-Bold.ttf', 9 * k)
    except OSError:
        font = ImageFont.load_default()
    x = pad
    for col, w, lb in zip(cols, widths, labels):
        d.text((x * k, 2 * k), lb, fill=(255, 210, 63, 255), font=font)
        x += w + pad
    y = lab
    for ch in chars:
        d.text((pad * k, y * k), ch['name'], fill=(255, 255, 255, 255), font=font)
        y += lab
        x = pad
        for col, w in zip(cols, widths):
            im = get(ch, col)
            big = im.resize((im.width * k, im.height * k), Image.NEAREST)
            sheet.alpha_composite(big, (x * k, (y + rowh - im.height) * k))
            x += w + pad
        y += rowh + pad
    out.parent.mkdir(parents=True, exist_ok=True)
    sheet.convert('RGB').save(out, optimize=True)
    print(out, sheet.size)


if __name__ == '__main__':
    main()
