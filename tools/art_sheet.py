#!/usr/bin/env python3
"""Folhas de aprovação da arte dos personagens, lidas do atlas pronto (assets/chars.png).

Uso: python3 tools/art_sheet.py                          cartela com os 9 pilotos (docs/screenshots/pilotos.png)
     python3 tools/art_sheet.py saida.png quadros [id]   todos os quadros (de um piloto ou dos 9), escala 3
     python3 tools/art_sheet.py saida.png silhueta       os 9 de costas, em sombra preta
"""
import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / 'src' / 'games' / 'corrida-atomika' / 'assets'
CHARS = json.loads((ROOT / 'src' / 'games' / 'corrida-atomika' / 'data' / 'characters.json').read_text())['characters']
BG = (58, 66, 112, 255)
KART = ['c', 'l1', 'l2', 'r1', 'r2', 'air'] + [f'spin{i}' for i in range(8)]


def font(size):
    try:
        return ImageFont.truetype('DejaVuSans-Bold.ttf', size)
    except OSError:
        return ImageFont.load_default()


def main():
    out = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'docs' / 'screenshots' / 'pilotos.png'
    mode = sys.argv[2] if len(sys.argv) > 2 else 'cartela'
    only = sys.argv[3] if len(sys.argv) > 3 else ''
    atlas = Image.open(ASSETS / 'chars.png').convert('RGBA')
    frames = json.loads((ASSETS / 'chars.json').read_text())['frames']

    def get(name, k=1):
        f = frames.get(name)
        if not f:
            return Image.new('RGBA', (8, 8))
        im = atlas.crop((f['x'], f['y'], f['x'] + f['w'], f['y'] + f['h']))
        return im.resize((im.width * k, im.height * k), Image.NEAREST)
    chars = [c for c in CHARS if only in c['id']]
    if mode == 'quadros':
        k = 4 if only else 2
        rows = [[f'kart_%s_{m}' for m in KART[:7]], [f'kart_%s_{m}' for m in KART[7:]],
                [f'podium_%s_{i}' for i in range(4)] + ['portrait_%s']]
        W, rh = 7 * 74 * k, [74 * k, 74 * k, 98 * k]
        sheet = Image.new('RGBA', (W, sum(rh) * len(chars)), BG)
        y = 0
        for ch in chars:
            for r, h in zip(rows, rh):
                x = 0
                for n in r:
                    im = get(n % ch['id'], k)
                    sheet.alpha_composite(im, (x, y + h - im.height))
                    x += max(74 * k, im.width + 2 * k)
                y += h
    elif mode == 'silhueta':
        k = 3
        sheet = Image.new('RGBA', (9 * 76 * k, 150 * k), (220, 226, 240, 255))
        for i, ch in enumerate(chars):
            for j, m in enumerate(('c', 'l2')):
                im = get(f"kart_{ch['id']}_{m}", k)
                sheet.paste((10, 8, 24, 255), (i * 76 * k, j * 75 * k), im)
    else:
        k = 4
        cw, chh = 188 * k, 166 * k
        sheet = Image.new('RGBA', (cw * 3, chh * 3), (24, 26, 58, 255))
        d = ImageDraw.Draw(sheet)
        for i, ch in enumerate(chars):
            x, y = (i % 3) * cw, (i // 3) * chh
            col = tuple(int(ch['kartColor'][j:j + 2], 16) for j in (1, 3, 5))
            dk = tuple(int(c * .38 + 18) for c in col)
            d.rectangle([x + k, y + k, x + cw - 2 * k, y + chh - 2 * k], fill=dk, outline=col, width=k)
            d.text((x + 5 * k, y + 3 * k), ch['name'], fill=(255, 255, 255, 255), font=font(9 * k))
            sheet.alpha_composite(get(f"kart_{ch['id']}_c", k), (x + 14 * k, y + 16 * k))
            sheet.alpha_composite(get(f"kart_{ch['id']}_l2", k), (x + 104 * k, y + 16 * k))
            for j, n in enumerate((f"portrait_{ch['id']}", f"kart_{ch['id']}_spin4", f"podium_{ch['id']}_1")):
                im = get(n, k)
                w = (4, 77, 131)[j]
                im = im.resize((im.width * 3 // 4, im.height * 3 // 4), Image.NEAREST)
                sheet.alpha_composite(im, (x + w * k, y + 160 * k - im.height))
    out.parent.mkdir(parents=True, exist_ok=True)
    sheet.convert('RGB').save(out, optimize=True)
    print(out, sheet.size)


if __name__ == '__main__':
    main()
