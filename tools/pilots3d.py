"""Corrida Atômika: modelos 3D (primitivas SDF) do kart e dos 9 pilotos, para tools/sprite3d.py.

Unidades: 1 unidade ~ 1 pixel na escala da corrida. Eixos: x direita, y para cima, z para trás (o kart anda para -z).
Os 4 santos têm roupas próprias (hábito, sári, batina, hábito franciscano). A line-up usa capacete com as cores do kart.
Tudo desenhado aqui, sem referência a personagens de outros jogos.
"""
import math

import numpy as np

from sprite3d import Prim, Model, View, ramp, render, rot_x, rot_z, depth_lines

SAINTS = ('santa-faustina', 'santa-teresa-de-calcuta', 'sao-joao-paulo-ii', 'sao-francisco-de-assis')

# rampas comuns (4 tons + brilho)
COMMON = {
    'tire': ['#141018', '#24202c', '#36323f', '#55505f', '#7a7488'],
    'metal': ['#3e4458', '#646c84', '#9aa2b8', '#d2d8e8', '#ffffff'],
    'dark': ['#141018', '#24202c', '#36323f', '#4a4656', None],
    'skin': ramp('#f2c49c', dark='#a8644a', light='#ffe2c8', spec=None),
    'skin_t': ramp('#d9a07a', dark='#8a5038', light='#f0c4a0', spec=None),
    'white': ['#8088b0', '#b8c0de', '#e6eaf8', '#ffffff', '#ffffff'],
    'blue': ramp('#2f6fe0', dark='#14286e', light='#6aa8ff'),
    'veil': ['#060608', '#111118', '#1e1e2a', '#34344a', '#6a6a88'],      # véu preto (Faustina)
    'nun': ['#0a0a10', '#181822', '#282836', '#40405a', '#70708c'],       # hábito preto (Faustina)
    'gray_hair': ['#7a7c90', '#a8aabb', '#d4d6e2', '#f4f4fa', None],
    'brown_hair': ramp('#6a4428', dark='#2e1a10', light='#9a6a40', spec=None),
    'habit': ramp('#8a5a34', dark='#3e2414', light='#b88050', spec=None),
    'habit2': ramp('#6a4426', dark='#30190c', light='#8a5a34', spec=None),
    'rope': ['#a08a60', '#cdb88a', '#efe2c0', '#fff8e4', None],
    'gold': ['#8a5a10', '#c8962a', '#ffd23f', '#fff0a0', '#ffffff'],
    'visor': ['#0c1020', '#1a2440', '#2c3e6a', '#6a90d8', '#e8f4ff'],
    'eye': ['#2a1e28'] * 5,
}


def char_ramps(ch):
    kc, ac = ch['kartColor'], ch['accentColor']
    r = dict(COMMON)
    r['kart'] = ramp(kc)
    r['accent'] = ramp(ac) if ac.lower() not in ('#ffffff', '#f2f2f2') else COMMON['white']
    r['suit'] = ramp(kc, spec=None)
    return r


# ---------------------------------------------------------------- texturas
def tex_tire(q, pm):
    rr = np.linalg.norm(q[:, 1:3], axis=1)
    out = np.where(rr < 1.7, 'metal', 'tire').astype(object)
    return out


def tex_kart_body(q, pm):
    # faixa central da cor de destaque ao longo do capô
    return np.where(np.abs(q[:, 0]) < 1.1, 'accent', 'kart').astype(object)


def tex_teresa_head(k, rz, ry):
    """3 faixas azuis na borda do sári: contornando o rosto (borda da frente) e na barra de trás."""
    w, g = 0.62 * k, 0.5 * k

    def bands(e):
        s = np.zeros(len(e), dtype=bool)
        for i in range(3):
            o = 0.25 * k + i * (w + g)
            s |= (e > o) & (e < o + w)
        return s

    def f(q, pm):
        front = bands(q[:, 2] + rz)
        return np.where(front, 'blue', 'white').astype(object)
    return f


def tex_bands_y(k, a, b, start=0.2):
    """3 faixas horizontais a partir da base da peça (barra do sári sobre os ombros)."""
    w, g = 0.62 * k, 0.5 * k

    def f(q, pm):
        s = np.zeros(len(q), dtype=bool)
        for i in range(3):
            o = start * k + i * (w + g)
            s |= (q[:, 1] > o) & (q[:, 1] < o + w)
        return np.where(s, a, b).astype(object)
    return f


def tex_teresa_drape(q, pm):
    e = q[:, 1] + 6.0
    s = ((e > 0.3) & (e < 1.1)) | ((e > 1.8) & (e < 2.6)) | ((e > 3.3) & (e < 4.1))
    return np.where(s, 'blue', 'white').astype(object)


def tex_rope_band(y0, y1, base):
    def f(q, pm):
        s = (q[:, 1] > y0) & (q[:, 1] < y1)
        return np.where(s, 'rope', base).astype(object)
    return f


def tex_cross(base, zcut, k=1.0):
    def f(q, pm):
        v = (np.abs(q[:, 0]) < 0.6 * k) & (q[:, 1] > -2.6 * k) & (q[:, 1] < 0.9 * k) & (q[:, 2] < zcut)
        h = (np.abs(q[:, 0]) < 1.5 * k) & (q[:, 1] > -0.45 * k) & (q[:, 1] < 0.45 * k) & (q[:, 2] < zcut)
        return np.where(v | h, 'gold', base).astype(object)
    return f


def tex_helmet(q, pm):
    stripe = (np.abs(q[:, 0]) < 1.0) & (q[:, 1] > -1.0)
    visor = (q[:, 2] < -2.6) & (q[:, 1] > -2.6) & (q[:, 1] < 1.4)
    return np.where(visor, 'visor', np.where(stripe, 'accent', 'kart')).astype(object)


def tex_suit(q, pm):
    return np.where(np.abs(q[:, 0]) < 1.0, 'accent', 'suit').astype(object)


# ---------------------------------------------------------------- cabeças e roupas (centro da cabeça em hc, raio hr)
def head_parts(ch, hc, hr, torso_c, torso_r, podium=False):
    """Primitivas da cabeça, do tronco e dados do rosto. hc: centro da cabeça; hr: raio do rosto."""
    cid = ch['id']
    x, y, z = hc
    k = hr / 5.0                     # fator de escala dos detalhes
    P = []
    face = {'c': hc, 'r': hr, 'skin': 'skin', 'beard': False, 'visor': False}
    tc = torso_c
    if cid == 'santa-faustina':
        P += [Prim('ell', (x, y - 0.05 * hr, z - 0.12 * hr), 'skin', r=(hr * 0.9, hr * 0.95, hr * 0.9)),
              Prim('ell', (x, y + 0.16 * hr, z + 0.3 * hr), 'white', r=(hr * 1.12, hr * 1.16, hr * 1.05)),
              Prim('ell', (x, y + 0.3 * hr, z + 0.62 * hr), 'veil', gloss=True, r=(hr * 1.24, hr * 1.2, hr * 1.0)),
              Prim('cone', (x, y - 1.25 * hr, z + 0.55 * hr), 'veil', gloss=True, r1=hr * 1.18, r2=hr * 0.95,
                   h=hr * 1.2, zs=0.62),
              Prim('ell', (x, tc[1] + torso_r[1] * 0.72, tc[2] + torso_r[2] * 0.2), 'white',
                   r=(torso_r[0] * 0.55, torso_r[1] * 0.3, torso_r[2] * 0.9)),      # gola branca
              Prim('ell', tc, 'nun', r=torso_r)]
    elif cid == 'santa-teresa-de-calcuta':
        face['skin'] = 'skin_t'
        rz, ry = hr * 1.05, hr * 1.2
        P += [Prim('ell', (x, y - 0.05 * hr, z - 0.12 * hr), 'skin_t', r=(hr * 0.9, hr * 0.95, hr * 0.9)),
              Prim('ell', (x, y + 0.16 * hr, z + 0.3 * hr), tex_teresa_head(k, rz, ry), r=(hr * 1.16, ry, rz)),
              Prim('cone', (x, y - 1.25 * hr, z + 0.5 * hr), tex_bands_y(k, 'blue', 'white'), r1=hr * 1.18, r2=hr * 0.95,
                   h=hr * 1.1, zs=0.62),
              Prim('ell', tc, 'white', r=torso_r)]
    elif cid == 'sao-joao-paulo-ii':
        P += [Prim('ell', hc, 'skin', r=(hr, hr * 1.04, hr)),
              Prim('ell', (x, y + 0.12 * hr, z + 0.3 * hr), 'gray_hair', r=(hr * 1.07, hr * 1.04, hr * 0.96)),
              Prim('ell', (x, y + hr * 0.86, z + 0.1 * hr), 'white', gloss=True, r=(hr * 0.76, hr * 0.32, hr * 0.72)),
              Prim('ell', (x, tc[1] + torso_r[1] * 0.45, tc[2]), tex_cross('white', -torso_r[2] * 0.8, k),
                   r=(torso_r[0] * 1.22, torso_r[1] * 0.68, torso_r[2] * 1.18)),
              Prim('ell', tc, 'white', r=torso_r)]
    elif cid == 'sao-francisco-de-assis':
        face['beard'] = True
        P += [Prim('ell', hc, 'skin', r=(hr, hr * 1.02, hr)),
              Prim('ell', (x, y + 0.1 * hr, z + 0.3 * hr), 'brown_hair', r=(hr * 1.07, hr * 1.0, hr * 0.98)),
              Prim('ell', (x, y + 0.6 * hr, z + 0.05 * hr), 'brown_hair', r=(hr * 1.04, hr * 0.24, hr * 1.02)),
              Prim('ell', (x, tc[1] + torso_r[1] * 0.62, tc[2] + torso_r[2] * 0.75), 'habit2',
                   r=(torso_r[0] * 0.95, torso_r[1] * 0.62, torso_r[2] * 0.62)),
              Prim('ell', tc, tex_rope_band(-torso_r[1] * 0.42, -torso_r[1] * 0.2, 'habit'), r=torso_r)]
    else:
        face['visor'] = True
        P += [Prim('ell', (x, y + 0.3 * k, z + 0.3 * k), tex_helmet, gloss=True, r=(hr * 1.16, hr * 1.16, hr * 1.14)),
              Prim('ell', tc, tex_suit, r=torso_r)]
    return P, face


# ---------------------------------------------------------------- kart
def kart_prims():
    """Kart "gordinho": pneus traseiros largos, laterais arredondadas, para-choque baixo, motor e escapamentos."""
    return [
        Prim('cyl', (-10.0, 4.3, 5.4), tex_tire, r=4.3, hw=3.0, rad=1.0),
        Prim('cyl', (10.0, 4.3, 5.4), tex_tire, r=4.3, hw=3.0, rad=1.0),
        Prim('cyl', (-8.8, 3.3, -8.4), tex_tire, r=3.3, hw=2.3, rad=0.8),
        Prim('cyl', (8.8, 3.3, -8.4), tex_tire, r=3.3, hw=2.3, rad=0.8),
        Prim('box', (0, 3.6, -0.6), tex_kart_body, gloss=True, b=(7.0, 2.0, 10.2), rad=1.9),
        Prim('ell', (0, 4.2, -9.6), 'kart', gloss=True, r=(6.0, 2.9, 4.6)),
        Prim('ell', (-6.4, 4.6, 0.0), 'kart', gloss=True, r=(2.9, 2.7, 6.8)),
        Prim('ell', (6.4, 4.6, 0.0), 'kart', gloss=True, r=(2.9, 2.7, 6.8)),
        Prim('box', (0, 3.6, 10.2), 'accent', gloss=True, b=(7.2, 1.5, 1.2), rad=0.9),
        Prim('box', (0, 6.0, 7.2), 'metal', gloss=True, b=(3.6, 2.2, 2.0), rad=1.0),
        Prim('cap', (0, 0, 0), 'metal', gloss=True, a=(-2.1, 6.4, 8.0), b=(-2.3, 6.9, 10.4), r=1.0),
        Prim('cap', (0, 0, 0), 'metal', gloss=True, a=(2.1, 6.4, 8.0), b=(2.3, 6.9, 10.4), r=1.0),
        Prim('box', (0, 7.2, 4.2), 'accent', b=(4.6, 3.2, 1.0), rad=1.0),
        Prim('ell', (0, 8.6, -3.8), 'dark', rot=rot_x(-0.9), r=(2.6, 2.6, 0.6)),
    ]


def driver_prims(ch, lean=0.0):
    hc = (lean * 1.2, 19.0, 0.6)
    torso_c, torso_r = (lean * 0.6, 10.8, 1.6), (5.2, 4.8, 3.6)
    P, face = head_parts(ch, hc, 5.9, torso_c, torso_r)
    arm = 'nun' if ch['id'] == 'santa-faustina' else 'white' if ch['id'] in ('santa-teresa-de-calcuta', 'sao-joao-paulo-ii') else (
        'habit' if ch['id'] == 'sao-francisco-de-assis' else 'suit')
    hand = 'skin_t' if ch['id'] == 'santa-teresa-de-calcuta' else 'skin'
    if ch['kind'] != 'saint':
        hand = 'dark'
    for s in (-1, 1):
        P.append(Prim('cap', (0, 0, 0), arm, a=(s * 4.6 + lean * 0.6, 12.6, 1.0), b=(s * 2.9, 9.4, -3.2), r=1.55))
        P.append(Prim('ell', (s * 2.6, 9.0, -3.7), hand, r=(1.2, 1.2, 1.2)))
    if face['beard']:
        P += beard_prims(face)
    return P, face


def paint_face(img, view, face, model_M=None, big=False):
    """Olhos (e boca/bochechas no pódio) desenhados por projeção, só quando o rosto está de frente."""
    from PIL import ImageDraw
    hc, hr = np.array(face['c'], dtype=float), face['r']
    fwd = view.M @ np.array([0, 0, -1.0])
    facing = -(fwd @ view.f)                        # >0: rosto virado para a câmera
    if facing < 0.35 or face['visor']:
        return img
    d = ImageDraw.Draw(img)
    eye_c, mouth_c = '#2a1e28', '#a8443c'
    side = abs((view.M @ np.array([1.0, 0, 0])) @ view.r)
    if big:
        for s in (-1, 1):
            x, y, _ = view.project(hc + np.array([s * hr * 0.36, hr * 0.08, -hr * 0.92]))
            x, y = int(round(x)), int(round(y))
            d.rectangle([x - 1, y - 2, x, y + 1], fill=eye_c)
            d.point((x - 1, y - 2), fill='#ffffff')
            cx, cy, _ = view.project(hc + np.array([s * hr * 0.6, -hr * 0.28, -hr * 0.8]))
            d.rectangle([int(round(cx)) - 1, int(round(cy)), int(round(cx)), int(round(cy))], fill='#f0907e')
        mx, my, _ = view.project(hc + np.array([0, -hr * 0.42, -hr * 0.9]))
        mx, my = int(round(mx)), int(round(my))
        if face['beard']:
            d.line([mx - 1, my, mx + 1, my], fill=mouth_c)
        else:
            d.line([mx - 2, my, mx + 1, my], fill=mouth_c)
            d.point((mx - 3, my - 1), fill=mouth_c)
            d.point((mx + 2, my - 1), fill=mouth_c)
    else:
        for s in (-1, 1):
            if side < 0.6 and s == 1:
                pass
            x, y, _ = view.project(hc + np.array([s * hr * 0.38, hr * 0.02, -hr * 0.95]))
            d.rectangle([int(round(x - 0.5)), int(round(y - 1)), int(round(x - 0.5)), int(round(y))], fill=eye_c)
    return img


def beard_prims(face):
    hc, hr = np.array(face['c']), face['r']
    return [Prim('ell', (hc[0], hc[1] - hr * 0.68, hc[2] - hr * 0.5), 'brown_hair', r=(hr * 0.5, hr * 0.36, hr * 0.4))]


def darker(rgba):
    r, g, b, a = rgba
    return (int(r * 0.55 + 6), int(g * 0.5 + 4), int(b * 0.55 + 14), a)


RACE_W, RACE_H = 30, 32


def race_sprite(ch, mode):
    """mode: c, l, r, spin0..spin3. Kart visto de trás e de cima; giro em 4 ângulos."""
    yaw, lean = 0.0, 0.0
    if mode == 'l':
        yaw, lean = 16.0, -0.6
    elif mode == 'r':
        yaw, lean = -16.0, 0.6
    elif mode.startswith('spin'):
        yaw = {'spin0': 0, 'spin1': -90, 'spin2': 180, 'spin3': 90}[mode]
    drv, face = driver_prims(ch, lean)
    model = Model(kart_prims() + drv, char_ramps(ch))
    view = View(RACE_W, RACE_H, 0.98, 30, yaw, origin=(RACE_W / 2, RACE_H - 7.5))
    img, depth = render(model, view)
    img = depth_lines(img, depth, darker, jump=3.0)
    paint_face(img, view, face)
    return img


# ---------------------------------------------------------------- pódio: corpo inteiro, de frente, comemorando
POD_W, POD_H = 48, 64


def podium_sprite(ch, frame):
    """frame 0: acena com as duas mãos baixas; 1: braços para cima; 2: pulo com braços para cima; 3: acena com uma mão."""
    lift = 2.4 if frame == 2 else 0.0
    hr = 9.6
    hc = (0, 32.5 + lift, 0)
    torso_c, torso_r = (0, 19.5 + lift, 0.5), (7.0, 5.6, 5.0)
    P, face = head_parts(ch, hc, hr, torso_c, torso_r, podium=True)
    saint = ch['kind'] == 'saint'
    cid = ch['id']
    robe = {'santa-faustina': 'nun', 'santa-teresa-de-calcuta': 'white', 'sao-joao-paulo-ii': 'white',
            'sao-francisco-de-assis': 'habit'}.get(cid, 'suit')
    hand = 'skin_t' if cid == 'santa-teresa-de-calcuta' else ('skin' if saint else 'dark')
    # saia/hábito até os pés (o macacão da line-up vira calça)
    if saint:
        hem = _hem_stripes if cid == 'santa-teresa-de-calcuta' else (
            tex_rope_band(13.0, 14.6, 'habit') if cid == 'sao-francisco-de-assis' else robe)
        P.append(Prim('cone', (0, 2.6 + lift, 0.6), hem, r1=9.0, r2=5.6, h=17.0, zs=0.72))
    else:
        for s in (-1, 1):
            P.append(Prim('cap', (0, 0, 0), 'suit', a=(s * 3.2, 9.5 + lift, 0.5), b=(s * 3.4, 2.5 + lift, 0.5), r=2.6))
    for s in (-1, 1):
        P.append(Prim('ell', (s * 3.4, 1.6 + lift, -1.2), 'dark', r=(2.6, 1.6, 3.4)))
    # braços: ombro -> mão
    sh = 22.5 + lift
    poses = {0: [(-12.5, 14.5, -3.0), (12.5, 14.5, -3.0)],
             1: [(-14.5, 33.5, -1.0), (14.5, 33.5, -1.0)],
             2: [(-13.5, 36.0, -1.0), (13.5, 36.0, -1.0)],
             3: [(-10.5, 12.5, -2.5), (15.5, 34.5, -1.5)]}[frame]
    for s, hp in zip((-1, 1), poses):
        hp = (hp[0], hp[1] + lift, hp[2])
        a = (s * 6.2, sh, 0.5)
        el = ((a[0] + hp[0]) / 2 + s * 1.2, (a[1] + hp[1]) / 2 - 0.5, (a[2] + hp[2]) / 2 - 1.0)
        P.append(Prim('cap', (0, 0, 0), robe, a=a, b=el, r=2.5))
        P.append(Prim('cap', (0, 0, 0), robe, a=el, b=hp, r=2.3))
        P.append(Prim('ell', hp, hand, r=(2.1, 2.1, 2.0)))
    if face['beard']:
        P += beard_prims(face)
    model = Model(P, char_ramps(ch))
    view = View(POD_W, POD_H, 1.18, 8, 180, origin=(POD_W / 2, POD_H - 2.5))
    img, depth = render(model, view, steps=90)
    img = depth_lines(img, depth, darker, jump=3.5)
    paint_face(img, view, face, big=True)
    if not saint:
        _helmet_initials(img, view, face, ch)
    return img


def _hem_stripes(q, pm):
    e = q[:, 1]
    s = ((e > 0.6) & (e < 1.5)) | ((e > 2.3) & (e < 3.2)) | ((e > 4.0) & (e < 4.9))
    return np.where(s, 'blue', 'white').astype(object)


def _helmet_initials(img, view, face, ch):
    pass


# ---------------------------------------------------------------- retrato da line-up (sem foto): capacete 3/4
def tex_helmet_k(k):
    def f(q, pm):
        stripe = (np.abs(q[:, 0]) < 1.0 * k) & (q[:, 1] > -1.0 * k)
        visor = (q[:, 2] < -2.6 * k) & (q[:, 1] > -2.8 * k) & (q[:, 1] < 1.2 * k)
        return np.where(visor, 'visor', np.where(stripe, 'accent', 'kart')).astype(object)
    return f


def tex_suit_k(k):
    def f(q, pm):
        return np.where(np.abs(q[:, 0]) < 1.4 * k, 'accent', 'suit').astype(object)
    return f


def helmet_portrait(ch, size=64):
    """Capacete original com as cores do piloto, em 3/4. Não é retrato da pessoa: as iniciais entram por cima."""
    k = 3.9
    P = [Prim('ell', (0, 33, 0), tex_helmet_k(k), gloss=True, r=(23, 22.5, 23)),
         Prim('ell', (0, 12.5, 1.5), 'dark', r=(10, 5, 9)),
         Prim('ell', (0, 2, 2), tex_suit_k(k), gloss=False, r=(29, 12, 13))]
    model = Model(P, char_ramps(ch))
    view = View(size, size, 1.0, 8, 200, origin=(size / 2 + 1, size + 4))
    img, depth = render(model, view, steps=90)
    return depth_lines(img, depth, darker, jump=4)


def icon_kart(ch, size=64):
    """Ícone: kart em 3/4 de frente, com o piloto."""
    drv, face = driver_prims(ch, 0)
    model = Model(kart_prims() + drv, char_ramps(ch))
    view = View(size, size, 2.25, 24, 205, origin=(size / 2 + 1, size - 12))
    img, depth = render(model, view, steps=90)
    img = depth_lines(img, depth, darker, jump=3)
    paint_face(img, view, face, big=True)
    return img
