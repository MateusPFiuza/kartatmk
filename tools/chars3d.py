"""Corrida Atômika: os 9 pilotos e seus karts, modelados em superfícies paramétricas para tools/splat3d.py.

Cada piloto tem carroceria, cabeça e acessórios próprios; nada é "o mesmo kart pintado". Os 4 santos são tratados com
dignidade (roupa verdadeira, expressão serena ou sorridente). A line-up são pessoas reais sem foto de referência: por
isso usa capacete fechado, e a personalidade vem do capacete, do kart e das cores. Tudo original.
"""
import math
from types import SimpleNamespace as NS

import numpy as np

from splat3d import (Mat, Scene, T, S, RX, RY, RZ, TAU, ellipsoid, lathe, tube, loft, rbox_faces, plate_faces, ramp6)

SAINTS = ('santa-faustina', 'santa-teresa-de-calcuta', 'sao-joao-paulo-ii', 'sao-francisco-de-assis')
PI = math.pi


def materials(ch):
    kc, ac = ch['kartColor'], ch['accentColor']
    white = ['#4a5288', '#7f8abf', '#b3bde2', '#dfe5f8', '#ffffff', '#ffffff']
    m = {
        'tire': Mat(['#0c0a14', '#1a1824', '#2a2836', '#3e3c4e', '#5a586c', '#7c7a90'], .3),
        'tread': Mat(['#08060e', '#0e0c16', '#16141e', '#201e2a', '#2c2a38', '#3a3848']),
        'metal': Mat(['#2a2f44', '#4a5270', '#7680a0', '#a8b2cc', '#dde4f4', '#ffffff'], 1.2),
        'chrome': Mat(['#1e2a50', '#3f5590', '#7f9fd0', '#c4d8f4', '#ffffff', '#ffffff'], 1.4),
        'dark': Mat(['#0c0a16', '#181626', '#262438', '#38364e', '#4e4c68', '#6e6c8a'], .4),
        'hole': Mat(['#06040c', '#08060e', '#0c0a14', '#12101a', '#181622', '#201e2c']),
        'seat': Mat(['#160e20', '#281c34', '#3c2c4a', '#524062', '#6c587e', '#8c789c'], .3),
        'white': Mat(white, .8), 'cloth': Mat(['#444c84', '#747fb8', '#a2aedc', '#ccd5f1', '#eef2ff', '#ffffff']), 'stripew': Mat(white, .6, prio=1.4),
        'veil': Mat(['#05050a', '#0a0a14', '#12121f', '#1e1f33', '#343858', '#5e6690']),
        'veilb': Mat(['#1e2038', '#2c3050', '#444a74', '#606896', '#8088b8', '#a8b0dc'], prio=1.3),
        'habit_f': Mat(['#08070e', '#12111e', '#1e1d30', '#302f48', '#484768', '#6e6e94']),
        'sky': Mat(ramp6('#4FA3E0'), 1.0),
        'blue': Mat(['#0a1450', '#10247c', '#1836ac', '#2450d8', '#3a6cf2', '#6c9cff'], prio=1.7),
        'red': Mat(ramp6('#e2262e'), 1.0),
        'redlight': Mat(['#8c0a20', '#b8142a', '#e8283a', '#ff4a4e', '#ff8a7a', '#ffd6c0'], 1.0, glow=2, prio=1.2),
        'whitelight': Mat(['#7898d0', '#a0bcec', '#c8dcfc', '#eaf4ff', '#ffffff', '#ffffff'], 1.0, glow=2, prio=1.2),
        'whiteray': Mat(['#5c84cc', '#7ca4e4', '#96c0f8', '#aed2ff', '#cce4ff', '#ecf6ff'], .6, glow=2, prio=1.2),
        'redray': Mat(['#780818', '#980c20', '#b81428', '#d02034', '#f04850', '#ff9488'], .6, glow=2, prio=1.2),
        'amber': Mat(['#a04808', '#d07010', '#ffa020', '#ffc848', '#ffe890', '#ffffff'], .8, glow=2, prio=1.3),
        'gold': Mat(['#5a2c08', '#96580e', '#cc8a1c', '#f4bc34', '#ffe07a', '#fff8d0'], 1.2, prio=1.3),
        'yellow': Mat(ramp6('#ffd21e'), .5, prio=1.2),
        'skin': Mat(['#a05a48', '#c07858', '#eaa880', '#f8c29c', '#ffd8b6', '#ffe8d0'], .12, glow=2),
        'skin_t': Mat(['#7c4430', '#9c5c40', '#cf9068', '#e2a67c', '#f0bc94', '#ffd8b4'], .12, glow=2),
        'blush': Mat(['#d88468', '#e08c70', '#ee967a', '#fca48c', '#ffb8a0', '#ffc8b4'], glow=2),
        'wrinkle': Mat(['#5c2c24', '#7a3e2e', '#a0603f', '#b87850', '#c88c62', '#d49c72'], prio=1.3, glow=2),
        'wrl': Mat(['#b87050', '#c88060', '#d89470', '#e8a884', '#f0b898', '#f4c4a8'], prio=1.3, glow=2),
        'eyew': Mat(['#c8d0e8', '#e0e6f6', '#ffffff', '#ffffff', '#ffffff', '#ffffff'], prio=2.0),
        'eye': Mat(['#1a1020'] * 6, prio=2.6),
        'iris': Mat(['#4a2a18'] * 6, prio=2.0),
        'irisb': Mat(['#2c5a9c'] * 6, prio=2.0),
        'glint': Mat(['#ffffff'] * 6, prio=3.4),
        'mouth': Mat(['#7a2030'] * 6, prio=2.6),
        'teeth': Mat(['#ffffff'] * 6, prio=3.0),
        'lip': Mat(['#a83848', '#b84450', '#c85058', '#d86064', '#e07070', '#e88080'], prio=2.0),
        'grayh': Mat(['#4c506a', '#6c708c', '#8e92ac', '#acb0c6', '#c6cadb', '#e0e4f0'], .1),
        'grayw': Mat(['#4a5288', '#707ab0', '#9aa4d0', '#c0c8e6', '#dce2f6', '#ffffff'], .2),
        'hairl': Mat(['#444862', '#5c607a', '#787c96', '#9094ac', '#a8acc2', '#c4c8da'], prio=1.0),
        'brownh': Mat(['#1e0e0a', '#38200f', '#573318', '#7a4a24', '#9c6636', '#c48c54'], .1),
        'beard': Mat(['#38200f', '#4e2c16', '#6e4222', '#8c5a30', '#a87040', '#c48c54'], .1, prio=1.2, glow=1),
        'browf': Mat(['#38200f'] * 6, prio=2.2), 'browg': Mat(['#8084a0'] * 6, prio=1.8),
        'habit': Mat(['#2a1210', '#4a2416', '#6e3a1e', '#92542c', '#b47440', '#d49a62']),
        'habitl': Mat(['#381a12', '#5c2f1a', '#84481f', '#a86432', '#c88850', '#e4ae74']),
        'habitd': Mat(['#200c0c', '#381a10', '#502814', '#6a381c', '#844c2a', '#a06a40'], prio=1.3),
        'rope': Mat(['#6a5434', '#96805a', '#c4ae80', '#e8d8ac', '#fbf2d2', '#ffffff'], prio=1.4),
        'wood': Mat(['#2e1610', '#542c18', '#7e4826', '#a86a38', '#ca8e52', '#ecba7c'], .1),
        'woodd': Mat(['#241008', '#3c1e10', '#5c3218', '#784624', '#925a30', '#ac7240'], prio=1.4),
        'ring': Mat(['#6a4020', '#96663a', '#c49458', '#e8c080', '#fadca4', '#fff0c8'], prio=1.1),
        'green': Mat(ramp6('#5FA24A'), .5), 'greend': Mat(ramp6('#3d7a38'), .3),
        'leaf': Mat(['#0c3a24', '#16602c', '#2a8c34', '#4cba3c', '#8ade50', '#d0f888'], prio=1.2),
        'leaf2': Mat(['#2c4a10', '#4c7016', '#7a9c20', '#acc834', '#d8e860', '#f8fca8'], prio=1.2),
        'flower': Mat(['#a82848', '#d04060', '#f06080', '#ff88a0', '#ffb8c4', '#ffe0e4'], prio=1.6),
        'bird': Mat(['#6c78a8', '#98a4cc', '#c4cee8', '#eaf0fc', '#ffffff', '#ffffff'], prio=1.4),
        'beak': Mat(['#a04808', '#d07010', '#ff9820', '#ffb838', '#ffd060', '#ffe8a0'], prio=2.6),
        'wicker': Mat(['#3c1c10', '#6a3a1a', '#a0662c', '#cc9444', '#ecbe6c', '#ffe2a0'], .1),
        'wickerd': Mat(['#2a120a', '#4c2612', '#764820', '#9a6a30', '#b88a48', '#d0a864']),
        'bread': Mat(['#6a3010', '#9a4c18', '#cc7a2c', '#eca44c', '#ffcc80', '#ffecc0'], .2, prio=1.2),
        'crust': Mat(['#a87038', '#d0985c', '#f0c48c', '#ffe4b8', '#fff4dc', '#ffffff'], prio=1.7),
        'blanket': Mat(['#7a5a48', '#a88468', '#d0b08c', '#eed8b4', '#fff0d4', '#ffffff']),
        'glass': Mat(['#5c9ad0', '#7cb8e4', '#9cd2f4', '#bce6ff', '#e0f6ff', '#ffffff'], 1.4, glass=.42),
        'visor': Mat(['#060a1c', '#0e1a3c', '#183064', '#2c5aa0', '#64a8ec', '#d8f4ff'], 1.6, prio=1.2),
        'visorg': Mat(['#5a2008', '#98440c', '#d87818', '#ffae30', '#ffdc70', '#ffffff'], 1.6, prio=1.2),
        'neon': Mat(['#1ca0a0', '#38c8c0', '#66ece0', '#a0fff4', '#dcfffa', '#ffffff'], .6, glow=2, prio=1.5),
        'flamec': Mat(['#c83808', '#f06010', '#ff9820', '#ffd040', '#fff090', '#ffffff'], glow=3, prio=1.2),
        'navy': Mat(['#080a22', '#101838', '#1c2a54', '#2e4278', '#4a64a4', '#80a0d8'], .8, prio=1.1),
        'kart': Mat(ramp6(kc), 1.1), 'suit': Mat(ramp6(kc)),
        'accent': Mat(ramp6(ac) if ac.lower() not in ('#ffffff', '#f2f2f2') else white, .9, prio=1.2),
        'glove': Mat(['#282440', '#484468', '#76749c', '#a8a8cc', '#dcdcf0', '#ffffff']),
    }
    return m


# ---------------------------------------------------------------- texturas auxiliares
def bandv(cuts, name):
    """Faixas em V: cuts = [(a, b), ...]."""
    def f(U, V, P):
        s = np.zeros(U.shape, bool)
        for a, b in cuts:
            s |= (V > a) & (V < b)
        return [(s, name)]
    return f


def tex_tread(n, hw):
    def f(U, V, P):
        a = U * n
        x = np.abs(P[..., 1]) / hw
        g = ((a + x * 0.9) % 1.0) < 0.36
        return [(g & (x < 1.02) & (np.hypot(P[..., 0], P[..., 2]) > 0), 'tread')]
    return f


# ---------------------------------------------------------------- peças comuns de kart
def wheel(b, x, z, r, hw, rim='metal', steer=0.0, dy=0.0, style='spoke', camber=0.0, wall=None):
    """Roda com banda de rodagem, flanco e aro com raios. Eixo em x."""
    s = 1 if x > 0 else -1
    with b.push(T(x, r + dy, z), RY(-steer), RZ(camber), RZ(-90 * s)):      # y local aponta para fora do kart
        c = 0.26 * r
        b.add(lathe([(r * .6, -hw), (r - c * .8, -hw), (r - c * .2, -hw + c * .4), (r, -hw + c), (r, hw - c),
                     (r - c * .2, hw - c * .4), (r - c * .8, hw), (r * .60, hw)]), 'tire', tex=tex_tread(13, hw))
        if wall:
            b.add(lathe([(r * .62, hw + .15), (r * .76, hw + .15)]), wall)
        b.add(lathe([(r * .62, hw + .1), (r * .56, hw + .5), (r * .5, hw - 1.4), (0.01, hw - 1.4)]), 'dark')
        b.add(lathe([(r * .62, -hw - .1), (r * .5, -hw + 1.0), (0.01, -hw + 1.0)]), 'dark')
        b.add(lathe([(r * .63, hw), (r * .62, hw + .8), (r * .53, hw + .8), (r * .5, hw - .4)]), rim)
        b.add(lathe([(r * .22, hw - 1), (r * .2, hw + 1.2), (0.01, hw + 1.6)]), rim)
        if style == 'spoke':
            for i in range(5):
                a = i * TAU / 5
                b.add(tube([(0, hw - .3, 0), (math.sin(a) * r * .56, hw - .3, math.cos(a) * r * .56)], r * .09, caps=False), rim)
        elif style == 'disc':
            b.add(lathe([(r * .52, hw - .2), (r * .2, hw + .9)]), rim)


def wheels(b, p, rim='metal', style='spoke', rr=10.5, fr=8.4, rhw=6.0, fhw=4.6, rz=12.5, fz=-19.5, wall=None):
    d = -3.2 if p.air else 0
    for s in (-1, 1):
        wheel(b, s * (30 - rhw), rz, rr, rhw, rim, 0, d, style, s * (8 if p.air else 0), wall)
        wheel(b, s * (27.5 - fhw), fz, fr, fhw, rim, p.steer, d * 1.3, style, s * (8 if p.air else 0), wall)
    b.add(tube([(-22, rr, rz), (22, rr, rz)], 1.7), 'dark')
    b.add(tube([(-20, fr, fz), (20, fr, fz)], 1.5), 'dark')


def seat(b, mat='seat', edge='accent', h=30, w=10.5, z=9.5):
    """Banco concha com friso."""
    def f(U, V):
        a = (U - .5) * 2.5
        y = 9 + V * (h - 9)
        ww = w * (1 - .22 * V ** 3)
        return np.stack([ww * np.sin(a) / math.sin(1.25) * 1.0, y, z - 7 + 9.5 * np.cos(a) + V * 2.2], -1)

    def tx(U, V, P):
        return [((V > .9) | (np.abs(U - .5) > .455), edge)]
    b.add(f, mat, tex=tx)


def steering(b, p, rim='dark'):
    with b.push(T(0, 22.5, -9.5), RX(-52), RY(p.steer * 1.5)):
        def f(U, V):
            a, c = U * TAU, V * TAU
            return np.stack([(5.4 + 1.1 * np.cos(c)) * np.cos(a), 1.1 * np.sin(c), (5.4 + 1.1 * np.cos(c)) * np.sin(a)], -1)
        b.add(f, rim)
        b.add(tube([(-5, 0, 0), (5, 0, 0)], .9), 'metal')
    b.add(tube([(0, 22, -10), (0, 12, -20)], 1.2), 'metal')


def exhaust(b, x, y, z, r=2.4, l=6, mat='chrome', tilt=0, yaw=0, fire=False):
    with b.push(T(x, y, z), RY(yaw), RX(90 + tilt)):
        b.add(lathe([(r * .8, -2), (r * .8, l * .55), (r * 1.12, l * .6), (r * 1.15, l), (r * .8, l + .1), (r * .72, l - 2.5),
                     (0.01, l - 2.5)]), mat, tex=lambda U, V, P: [((V > .8), 'hole')])


def lamp(b, x, y, z, r, mat, rim='metal', back=True):
    with b.push(T(x, y, z), RX(90 if back else -90)):
        b.add(lathe([(r * .9, -2.5), (r * 1.22, -1), (r * 1.26, .3), (r * 1.0, .6)]), rim)
        b.add(ellipsoid(r, r * .55, r), mat)


def bolt(b, x, y, z, r=.8, mat='metal'):
    b.add(ellipsoid(r), mat, T(x, y, z))


def fender(b, x, z, r, hw, mat, a0=-.1, a1=.55, gap=2.2, tex=None):
    """Para-lama em arco sobre a roda."""
    def f(U, V):
        a = (a0 + (a1 - a0) * V) * PI * 1.0
        rr = r + gap + .9 * np.sin(np.clip(U, 0, 1) * PI)
        return np.stack([x + (U * 2 - 1) * hw, r + rr * np.sin(a), z + rr * np.cos(a)], -1)
    b.add(f, mat, tex=tex)


# ---------------------------------------------------------------- piloto sentado (corpo)
def seated(b, p, body, arm, hand, sleeve=3.4, glove=False, tex=None):
    """Tronco e braços. body/arm/hand: materiais. Devolve nada; a cabeça vai à parte."""
    ln = p.lean
    b.add(loft([(-3, 0, 0, 7, 5, 2.2), (0, 0, 0, 9.4, 7, 2.3), (9, 0, 0, 10.6, 7.4, 2.4), (15.5, 0, 0, 9.4, 6.2, 2.3),
                (18.5, 0, 0, 5.5, 4, 2)]), body, T(0, 14, 1.5), RZ(-ln * .5), RX(-90), S(1, -1, 1), tex=tex)
    st = p.steer * .5
    for s in (-1, 1):
        sh = np.array([s * 9.2 + ln * .35, 29.5, 1.0])
        up = (p.arm == 'up' and s == 1) or p.arm == 'both'
        if up:
            path = [sh, sh + (s * 8.0, 3.5, -1), sh + (s * 13.5, 10.5, -1), sh + (s * 16.0, 18.5, 0)]
        else:
            path = [sh, sh + (s * 5.2, -5.2, -3.5), (s * 7.5 + ln * .2, 24 - s * st * .16, -8.5)]
        b.add(tube(path, [3.6, sleeve, sleeve * .92 + (.5 if up else 0), sleeve * .9][:len(path)]), arm)
        e = np.asarray(path[-1], dtype=float)
        d = e - np.asarray(path[-2], dtype=float); d /= np.linalg.norm(d)
        b.add(ellipsoid(3.0, 3.1, 3.0), hand, T(*(e + d * 2.4)))
        if glove:
            b.add(tube([e - d * .4, e + d * 1.2], 3.3, caps=False), 'accent')


# ---------------------------------------------------------------- rostos (textura em coordenadas da cabeça)
def face_tex(R, skin, iris='iris', brow='browf', old=False, beard=False, smile=1.0, open_mouth=False, happy=False, lash=False):
    """Rosto simpático desenhado sobre o elipsoide da cabeça (frente = -z)."""
    wr = 'wrinkle' if skin == 'skin_t' else 'wrl'
    nose = wr if skin == 'skin_t' else 'blush'

    def f(U, V, P):
        x, y, front = P[..., 0] / R, P[..., 1] / R, P[..., 2] < -.15 * R
        ax = np.abs(x)
        L = []

        def el(cx, cy, rx, ry, xx=ax):
            return front & (((xx - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1)
        L.append((el(.58, -.24, .17, .11), 'blush'))
        if old:
            fold = np.abs(np.hypot(ax - .02, (y + .16) * .92) - .43)
            L.append((front & (fold < .026) & (y < -.12) & (y > -.36) & (ax > .3), wr))
            L.append((front & (np.abs(y - .66 + .1 * ax ** 2) < .02) & (ax < .28), wr))
            L.append((front & (np.abs(y + .13 + .3 * (ax - .36) ** 2) < .02) & (np.abs(ax - .36) < .12), wr))
        ey = .06
        if happy:
            arc = np.abs(np.hypot((ax - .37) * 1.0, (y - ey + .1) * 1.0) - .16)
            L.append((front & (arc < .05) & (y > ey - .03), 'eye'))
        else:
            h = .16 if old else .205
            L.append((el(.37, ey, .185, h), 'eyew'))
            L.append((el(.35, ey - .005, .125, h * .92), iris))
            L.append((el(.35, ey, .085, h * .72), 'eye'))
            L.append((front & (((x + .30 * 0 - np.sign(x) * .35 + .045) / .055) ** 2 + ((y - ey - .075) / .06) ** 2 < 1), 'glint'))
            lid = front & (((ax - .37) / .2) ** 2 + ((y - ey) / (h * 1.12)) ** 2 < 1.12) & (y > ey + h * .62)
            L.append((lid, 'eye'))
            if lash:
                L.append((front & (np.abs(y - ey - .13 - (ax - .5) * .6) < .035) & (ax > .5) & (ax < .62), 'eye'))
        by = ey + (.31 if old else .36)
        L.append((front & (np.abs(y - by + .9 * (ax - .36) ** 2) < (.05 if beard else .036)) & (np.abs(ax - .37) < .17), brow))
        # nariz: só uma sombra pequena
        L.append((front & (((x + .0) / .09) ** 2 + ((y + .17) / .045) ** 2 < 1) & (y < -.15), nose))
        # boca
        w = .27 * smile
        my = -.42 + 1.5 * x ** 2
        if open_mouth:
            m = front & (y < -.33) & (((x) / (w * 1.02)) ** 2 + ((y + .33) / .25) ** 2 < 1)
            L.append((m, 'mouth'))
            L.append((m & (y > -.415), 'teeth'))
        else:
            L.append((front & (np.abs(y - my) < .036) & (ax < w), 'mouth'))
            if lash:
                L.append((front & (((x) / .1) ** 2 + ((y + .43) / .03) ** 2 < 1), 'lip'))
        return L
    return f


HR = 12.6     # raio da cabeça dos santos


def head_faustina(b, p):
    R = HR
    b.add(ellipsoid(R * .97, R, R * .95), 'skin', T(0, 0, -.6),
          tex=face_tex(R, 'skin', 'irisb', lash=True, open_mouth=p.joy, happy=p.happy))

    def hole(U, V, P):   # abertura do rosto na touca branca
        x, y = P[..., 0] / R, P[..., 1] / R
        return [((P[..., 2] < 0) & ((x / .82) ** 2 + ((y + .16) / .80) ** 2 < 1), None)]
    b.add(ellipsoid(R * 1.10, R * 1.10, R * 1.06), 'cloth', T(0, 0, .3), tex=hole)
    # gola branca
    b.add(lathe([(R * .5, -R * .8), (R * .86, -R * 1.02), (R * .98, -R * 1.2), (R * .8, -R * 1.24)]), 'cloth')
    w = p.wind
    lift = p.lift

    def veil(U, V):
        a = (U - .5) * 2 * 1.98                     # 0 = atrás
        cap = np.clip(V / .30, 0, 1)
        fall = np.clip((V - .30) / .70, 0, 1)
        th = cap * PI * .5
        rad = R * 1.22 * np.sin(np.maximum(th, .02))
        y = R * 1.22 * np.cos(th) - fall * (R * 1.74 - lift * 16) + R * .05
        pl = np.abs(np.sin(a * 3.4 + .5 * np.sin(fall * 3 + w * 2))) ** .8        # pregas fundas
        r = rad * (1 + .42 * fall ** 1.8) + (pl - .55) * 4.6 * np.clip(fall * 1.3 + .16 * cap ** 2, 0, 1) ** 1.1
        x = r * np.sin(a) * (1 + .08 * fall)
        z = r * np.cos(a) + fall ** 1.5 * (8 + lift * 5) * np.clip(np.cos(a * .72), 0, 1) + 1.2
        y = y + fall ** 2 * (3.8 * np.sin(a * 2.2 + w * 1.7 + 1) + 2.2 * (pl - .5))
        x = x + fall ** 1.7 * (4.5 * math.sin(w * 1.3 + .6) + 2.0 * np.sin(y * .25 + w))
        z = z + np.clip(np.abs(a) - 1.45, 0, 1) * 1.5
        return np.stack([x, y, z], -1)

    def tx(U, V, P):
        return [((V > .945) & (V < .975), 'veilb')]
    b.add(veil, 'veil', tex=tx)


def head_teresa(b, p):
    R = HR
    b.add(ellipsoid(R * .97, R, R * .95), 'skin_t', T(0, 0, -.6),
          tex=face_tex(R, 'skin_t', old=True, brow='browg', open_mouth=p.joy, happy=p.happy, smile=1.1))
    w, lift = p.wind, p.lift

    def stripes(e, L=None):
        s = (e > .02) & (e < .10) | (e > .15) & (e < .20) | (e > .25) & (e < .30)
        return s

    def sari(U, V):
        a = (U - .5) * TAU
        cap = np.clip(V / .36, 0, 1)
        fall = np.clip((V - .36) / .64, 0, 1)
        th = cap * PI * .52
        rad = R * 1.2 * np.sin(np.maximum(th, .02))
        fold = np.sin(a * 5 + w + 1) * (.12 + .55 * cap ** 2 + 1.2 * fall) + .35 * np.sin(a * 9 + V * 6) * cap
        r = rad * (1 + .20 * fall ** 1.4) + fold
        y = R * 1.22 * np.cos(th) - fall * (R * 1.42 - lift * 9)
        x = r * np.sin(a)
        z = r * np.cos(a) + 1.0 + fall * 6.0 * np.clip(np.cos(a), 0, 1)
        return np.stack([x, y + fall * (1.0 * np.sin(a * 3 + w) - 4.5 * np.sin(a * .8 + .25)), z], -1)

    def tx(U, V, P):
        x, y, z = P[..., 0] / R, P[..., 1] / R, P[..., 2] / R
        d = np.sqrt((x / .76) ** 2 + ((y + .22) / .74) ** 2)
        front = (z < .1) & ((d > 1.06) & (d < 1.22) | (d > 1.31) & (d < 1.40) | (d > 1.49) & (d < 1.58))
        hem = (V > .90) & (V < .985) | (V > .80) & (V < .85) | (V > .71) & (V < .76)
        hole = (z < 0) & ((d < 1) | (np.abs(x) < .50 - .25 * (y + .9)) & (y < -.55))
        return [(hem & (z > -.4), 'blue'), (front, 'blue'), (hole, None)]
    b.add(sari, 'cloth', tex=tx)

    # ponta do sári ao vento, para o lado
    if p.kart:
        def tail(U, V):
            L = 20
            t = V
            x = 7 + t * L
            y = -R * .55 - 2 * t + 3.4 * np.sin(t * 5.2 + w * 2) * t + (U - .5) * (12 + 5 * t) + lift * 9 * t
            z = 11 + 8 * t + 2.6 * np.sin(t * 7 + w * 2 + U * 1.5)
            return np.stack([x, y, z], -1)

        def tt(U, V, P):
            s = (U > .04) & (U < .17) | (U > .25) & (U < .34) | (U > .42) & (U < .51) | (V > .93)
            return [(s, 'blue')]
        b.add(tail, 'cloth', tex=tt)


def head_jp2(b, p):
    R = HR
    b.add(ellipsoid(R * 1.02, R, R * .98), 'skin', T(0, 0, -.4),
          tex=face_tex(R, 'skin', 'irisb', old=True, brow='browg', open_mouth=p.joy, happy=p.happy, smile=1.15))
    for s in (-1, 1):
        b.add(ellipsoid(2.0, 3.0, 2.2), 'skin', T(s * R * 1.02, -.5, .6))

    def hair(U, V, P):
        x, y, z = P[..., 0] / R, P[..., 1] / R, P[..., 2] / R
        hole = (z < -.02) & (y < .70 + .05 * np.cos(x * 9) - .30 * np.abs(x) ** 2) & (np.abs(x) < .94) | (y < -.38 + .10 * np.cos(x * 3)) | (z < .10) & (y < -.10)
        return [((np.sin(np.arctan2(x, z) * 17 + 1.2 * np.sin(y * 7)) > .86) & (y < .50), 'hairl'), (hole, None)]
    b.add(ellipsoid(R * 1.08, R * 1.05, R * 1.09), 'grayh', T(0, .6, .5), tex=hair)
    # solidéu: calota pequena com gomos
    b.add(ellipsoid(R * .76, R * .34, R * .76, v1=.62), 'white', T(0, R * .86, 1.6), RX(6),
          tex=lambda U, V, P: [((np.abs((U * 8 + .5) % 1 - .5) < .03) & (V > .1), 'grayw'), ((V > .93), 'hairl')])
    b.add(tube([(0, R * 1.16, 1.8), (0, R * 1.27, 1.8)], .8), 'white')


def head_francisco(b, p):
    R = HR
    b.add(ellipsoid(R * .98, R, R * .96), 'skin', T(0, 0, -.4),
          tex=face_tex(R, 'skin', 'iris', beard=True, open_mouth=p.joy, happy=p.happy))
    for s in (-1, 1):
        b.add(ellipsoid(1.9, 2.8, 2.1), 'skin', T(s * R * .99, -.8, .4))
    # calota da tonsura
    b.add(ellipsoid(R * .80, R * .36, R * .80, v1=.5), 'skin', T(0, R * .74, .4))

    def curl(U, V):       # coroa de cabelo com mechas
        a, c = U * TAU, V * TAU
        lock = np.abs(np.sin(a * 5.5 + .5 * np.sin(c))) ** .7
        rr = R * .86
        back = .5 + .5 * np.cos(a)
        low = (2.4 + 6.6 * back) * (.70 + .42 * lock)
        h = np.where(np.sin(c) > 0, 4.2, low)
        t = 3.4 + 1.1 * lock
        y = R * .36 + h * np.sin(c) + (1 - back) * 2.6
        # acompanha a curva da cabeça
        k = np.sqrt(np.clip(1 - (y / (R * 1.22)) ** 2, .05, 1))
        r = R * .98 * k + t * np.cos(c) * .62 + .5
        return np.stack([r * np.sin(a), y, r * np.cos(a) * .98], -1)

    def tx(U, V, P):
        a = U * TAU
        return [(np.abs(np.sin(a * 5.5 + .5 * np.sin(V * TAU))) < .20, 'browf')]
    b.add(curl, 'brownh')
    # barba
    def bt(U, V, P):
        x, y = P[..., 0] / R, P[..., 1] / R
        return [((y > -.60 + .70 * x ** 2) & ~((np.abs(y + .285 + .5 * x ** 2) < .045) & (np.abs(x) < .27)) | (y > .22) | (P[..., 2] > .1 * R), None)]
    b.add(ellipsoid(R * 1.0, R * 1.05, R * 1.02), 'beard', T(0, -.3, -.6), tex=bt)
    # capuz caído nas costas, em ponta
    b.add(tube([(-9.0, -R * .95, -6), (-10.5, -R * .90, 2), (0, -R * .80, 9.5), (10.5, -R * .90, 2), (9.0, -R * .95, -6)],
               [2.4, 3.2, 4.0, 3.2, 2.4]), 'habitl')
    b.add(lathe([(R * .50, -R * .80), (R * .84, -R * .90), (R * .86, -R * 1.10), (R * .60, -R * 1.22)]), 'habitl')

    def hood(U, V):
        a = (U - .5) * 2
        w = 11.0 * (1 - V) ** .75 + .3
        return np.stack([a * w, -R * .78 - V * 13.5, 10.5 + 3.6 * np.cos(a * 1.5) * (1 - V * .5) + 1.0 * V], -1)
    b.add(hood, 'habitl', tex=lambda U, V, P: [((np.abs(np.abs(U - .5) - .44) < .04) | (V > .93), 'habitd'), ((np.abs(U - .5) < .025) & (V > .2), 'habitd')])


def leafs(b, base, tip, n, size=4.0, mat='leaf', seed=0):
    """Galho com folhas alternadas."""
    base, tip = np.asarray(base, float), np.asarray(tip, float)
    d = tip - base
    mid = (base + tip) / 2 + np.array([-d[1], d[0], 0]) * .10
    b.add(tube([base, mid, tip], [1.3, 1.0, .6]), 'woodd')
    ang0 = math.degrees(math.atan2(d[1], d[0]))
    for i in range(n):
        t = .30 + .70 * i / max(1, n - 1)
        c = (1 - t) ** 2 * base + 2 * t * (1 - t) * mid + t * t * tip
        side = 1 if (i + seed) % 2 else -1
        a = ang0 + (0 if i == n - 1 else side * 55)
        sz = size * (1.1 - .25 * t)
        with b.push(T(*c), RZ(a), RX(side * 24 + 8), T(sz * .95, 0, 0)):
            b.add(ellipsoid(sz, sz * .52, .7), mat if i % 3 else 'leaf2',
                  tex=lambda U, V, P, sz=sz: [((np.abs(P[..., 1]) < .1 * sz) & (P[..., 0] < sz * .5), 'greend')])


def bird(b, x, y, z, yaw=0, k=1.0, flap=0.0):
    """Passarinho branco pousado."""
    with b.push(T(x, y, z), RY(yaw), S(k)):
        b.add(ellipsoid(3.4, 3.6, 5.0), 'bird', T(0, 3.6, 0), RX(-18))
        b.add(ellipsoid(2.9), 'bird', T(0, 7.6, -3.4))
        b.add(lathe([(1.0, 0), (.1, 2.4)]), 'beak', T(0, 7.4, -5.9), RX(-90))
        for s in (-1, 1):
            b.add(ellipsoid(.62), 'eye', T(s * 2.0, 8.4, -5.2))
            b.add(ellipsoid(.9, 2.6 + flap, 4.2), 'grayh', T(s * (3.3 + flap * .5), 4.2 + flap, .8), RZ(s * (14 + flap * 24)), RX(-20))
            b.add(tube([(s * 1.1, .6, 0), (s * 1.1, -.8, -.3)], .5), 'beak')
        b.add(ellipsoid(1.8, .8, 3.8), 'grayh', T(0, 3.0, 6.0), RX(14))


# ---------------------------------------------------------------- capacetes da line-up
def shell(b, R, tex, visor='visor', trim='dark', vy=(-.30, .34), vw=1.02, chin=True):
    """Casco integral: calota, queixeira, viseira com moldura."""
    b.add(ellipsoid(R * 1.0, R * 1.0, R * 1.06, v1=.80), 'kart', tex=tex)
    b.add(lathe([(R * .60, -R * .82), (R * .74, -R * .86), (R * .76, -R * .74), (R * .62, -R * .66)]), trim)
    if chin:
        def cf(U, V):
            a = (U - .5) * 2 * 1.35
            y = -R * (.34 + .46 * V)
            r = R * (1.10 - .22 * V ** 2)
            return np.stack([r * np.sin(a) * .98, y, -r * np.cos(a) * 1.05], -1)
        b.add(cf, 'kart', tex=lambda U, V, P: [((np.abs(U - .5) < .075), 'accent'), ((V < .08), 'dark')])

    def vf(U, V):
        a = (U - .5) * 2 * vw * 1.25
        y = R * (vy[0] + (vy[1] - vy[0]) * V)
        r = np.sqrt(np.clip(1 - (y / R) ** 2, 0, 1)) * R * 1.05
        return np.stack([r * np.sin(a), y, -r * np.cos(a) * 1.05], -1)

    def vt(U, V, P):
        e = np.minimum(np.minimum(U, 1 - U) * 4.0, np.minimum(V, 1 - V))
        g = (np.abs((U - .33) - (V - .5) * .16) < .045) & (V > .30) & (V < .80)
        return [(g, 'glint'), (e < .13, trim)]
    b.add(vf, visor, tex=vt)
    for s in (-1, 1):
        b.add(ellipsoid(1.4, 2.6, 2.6), trim, T(s * R * .99, 0, -R * .18))


def star_poly(r1, r2, n=5, rot=0.0):
    return [((r1 if i % 2 == 0 else r2) * math.sin(PI * i / n + rot), (r1 if i % 2 == 0 else r2) * math.cos(PI * i / n + rot))
            for i in range(2 * n)]


def in_star(x, y, r):
    """Ponto dentro de uma estrela de 5 pontas (raio interno 0,5)."""
    a = np.abs((np.arctan2(x, y) / (TAU / 5) + .5) % 1 - .5) * 2          # 0 na ponta, 1 no vale
    d = np.hypot(x, y) / r
    t = a * PI / 5
    # reta entre a ponta (1, 0) e o vale (0.5, pi/5)
    vx, vy = .5 * math.cos(PI / 5), .5 * math.sin(PI / 5)
    px, py = d * np.cos(t), d * np.sin(t)
    return (px - 1) * vy - py * (vx - 1) < 0


def helmet_thayna(b, p):
    """Estrela: capacete rosa com estrela no topo e duas fitas ao vento."""
    R = 13.2

    def tx(U, V, P):
        x, y, z = P[..., 0] / R, P[..., 1] / R, P[..., 2] / R
        sw = np.abs(y - .16 + .55 * np.abs(x) - .1 * z)
        L = [((np.abs(y + .10) < .09) & (z > -.3), 'accent')]
        # estrelinhas pintadas
        for cx, cy, r in ((-.46, .42, .24), (.50, .36, .20), (.05, .62, .15), (0, -.46, .20)):
            L.append(((z > 0) & in_star(x - cx, y - cy, r * 1.15), 'accent'))
        return L
    shell(b, R, tx, 'visor', 'white')
    with b.push(T(0, R * 1.0 + 4.0, 2.5), RZ(p.tilt * .5 + 6)):
        b.add(plate_faces(star_poly(7.8, 3.9), .9, 2.6), 'yellow')
    b.add(tube([(0, R * .9, 2), (0, R * 1.1, 2)], 2.6), 'white')
    w = p.wind
    for s in (-1, 1):
        def rib(U, V, s=s):
            x = s * (3 + 17 * V) + 1.6 * np.sin(V * 7 + w * 2)
            y = -R * .10 - 6 * V + 3.4 * np.sin(V * 6.5 + w * 2 + s) * V + (U - .5) * (3.2 + 2.6 * V) + p.lift * 8 * V
            z = R * 1.0 + 7 * V + 1.6 * np.sin(V * 8 + U)
            return np.stack([x, y, z], -1)
        b.add(rib, 'yellow', tex=lambda U, V, P: [((np.abs(U - .5) < .13), 'white'), ((V > .86) & (np.abs(U - .5) < (V - .86) * 3.2), None)])
    b.add(ellipsoid(3.0, 2.6, 2.2), 'yellow', T(0, -R * .08, R * 1.05))


def helmet_guilherme(b, p):
    """Foguete: casco aerodinâmico vermelho com crista branca alta."""
    R = 13.0

    def tx(U, V, P):
        x, y, z = P[..., 0] / R, P[..., 1] / R, P[..., 2] / R
        chev = (np.abs(y + .05 - .75 * np.abs(x)) < .10) & (z > 0)
        chev2 = (np.abs(y + .38 - .75 * np.abs(x)) < .07) & (z > 0)
        return [(chev | chev2, 'white')]
    shell(b, R, tx, 'visorg', 'dark')
    # crista: segue a calota da testa até a nuca
    n = 40
    outer, inner = [], []
    for i in range(n + 1):
        t = i / n
        a = math.radians(48 - 172 * t)                       # frente -> nuca
        r = R * 1.02
        h = 9.0 * math.sin(PI * min(1, t * 1.02) ** .8) ** .75
        saw = 1.0 - .20 * ((t * 6) % 1.0)
        outer.append((-(r + h * saw) * math.sin(a), (r + h * saw) * math.cos(a)))
        inner.append((-(r - 2) * math.sin(a), (r - 2) * math.cos(a)))
    outer, inner = np.array(outer), np.array(inner)

    def crest(sg):
        def f(U, V):
            o, i = linear2(outer, U), linear2(inner, U)
            q = i + (o - i) * V[..., None]
            th = 3.5 - 1.1 * V ** 1.5
            return np.stack([sg * th, q[..., 1], q[..., 0]], -1)
        return f
    for sg in (-1, 1):
        b.add(crest(sg), 'white', tex=lambda U, V, P: [((V < .42), 'red'), ((((U * 6) % 1) < .12) & (V > .5), 'grayw')])

    def top(U, V):
        o = linear2(outer, U)
        return np.stack([(V * 2 - 1) * 2.4, o[..., 1], o[..., 0]], -1)
    b.add(top, 'white', tex=lambda U, V, P: [((np.abs(V - .5) < .14), 'red')])


def linear2(k, t):
    n = len(k)
    x = np.linspace(0, 1, n)
    return np.stack([np.interp(t, x, k[:, 0]), np.interp(t, x, k[:, 1])], -1)


def helmet_charles(b, p):
    """Asas: capacete laranja com faixa azul-marinho e asas laterais grandes."""
    R = 13.0

    def tx(U, V, P):
        x, y, z = P[..., 0] / R, P[..., 1] / R, P[..., 2] / R
        return [((np.abs(x) < .20) & (y > -.7), 'navy'), ((np.abs(np.abs(x) - .28) < .04) & (y > -.7), 'white'),
                ((z > 0) & (y < -.36) & (y > -.50), 'navy')]
    shell(b, R, tx, 'visor', 'navy')
    fl = p.lift * 14
    for s in (-1, 1):
        with b.push(T(s * R * .92, 2.0, 2.0), RY(-s * 24), RZ(s * (-4 + fl))):
            for i, (ln, an, wd) in enumerate(((21.0, 50, 2.7), (18.0, 33, 2.7), (14.0, 15, 2.6), (9.5, -4, 2.4))):
                a = an if s > 0 else 180 - an
                with b.push(RZ(a), T(ln * .5, 0, -i * .9 + 1.4)):
                    b.add(ellipsoid(ln * .58, wd, 1.3), 'white',
                          tex=lambda U, V, P, ln=ln: [((P[..., 0] > ln * .34), 'navy'), ((np.abs(P[..., 1]) < .35) & (P[..., 0] < ln * .34), 'grayh')])
            b.add(ellipsoid(4.0, 4.0, 2.4), 'gold', T(0, 0, 1.4))
            b.add(ellipsoid(2.0, 2.0, 2.8), 'navy', T(0, 0, 1.6))


def helmet_emerson(b, p):
    """Órbita: capacete roxo bem redondo, duas antenas com luz e um anel de átomo."""
    R = 13.0

    def tx(U, V, P):
        x, y, z = P[..., 0] / R, P[..., 1] / R, P[..., 2] / R
        L = []
        for an in (0, 60, 120):          # símbolo de átomo na nuca
            c, s_ = math.cos(math.radians(an)), math.sin(math.radians(an))
            u, v = x * c + (y - .05) * s_, -x * s_ + (y - .05) * c
            d = np.sqrt((u / .74) ** 2 + (v / .25) ** 2)
            L.append(((z > 0) & (np.abs(d - 1) < .14), 'neon'))
        L.append(((z > 0) & (np.hypot(x, y - .05) < .12), 'white'))
        return L
    shell(b, R, tx, 'neonv', 'dark', vy=(-.34, .42), vw=1.1)
    w = math.sin(p.wind * 2) * 1.6
    for s in (-1, 1):
        x1, y1 = s * (12.5) + w + p.tilt * .2, R + 5.6
        b.add(tube([(s * 6.0, R * .82, 1.5), (s * 7.6, R + 2.6, 2.5), (x1, y1, 3.0)], [1.5, 1.0, .9]), 'metal')
        b.add(ellipsoid(3.1), 'neon', T(x1, y1 + 1.4, 3.0))
        b.add(lathe([(2.8, 0), (2.2, 2.0), (1.2, 2.2)]), 'dark', T(s * 5.8, R * .80, 1.4), RZ(-s * 24))


def helmet_joao(b, p):
    """Fones: capacete verde-água com arco e conchas grandes de proteção de ouvido."""
    R = 12.6

    def tx(U, V, P):
        x, y, z = P[..., 0] / R, P[..., 1] / R, P[..., 2] / R
        chk = ((np.floor((x + 5) / .20) + np.floor((y + 5) / .20)) % 2 == 0)
        band = (z > -.1) & (y < .02) & (y > -.38)
        return [(band, 'white'), (band & chk, 'navy'), ((z > -.2) & ((np.abs(y - .07) < .045) | (np.abs(y + .43) < .045)), 'dark')]
    shell(b, R, tx, 'visorg', 'white')

    def arc(U, V):
        a = (U - .5) * PI * 1.06
        c = V * TAU
        r = R * 1.14 + 1.5 * np.cos(c)
        return np.stack([r * np.sin(a) * 1.02, r * np.cos(a), 1.0 + 3.4 * np.sin(c)], -1)
    b.add(arc, 'white', tex=lambda U, V, P: [((np.abs(U - .5) < .17) & (P[..., 1] > R * 1.1), 'dark')])
    for s in (-1, 1):
        with b.push(T(s * (R * 1.0), -1.0, .6), RZ(-90 * s)):
            b.add(lathe([(6.8, -1.5), (7.6, .4), (7.4, 1.6)]), 'dark')
            b.add(lathe([(7.4, 1.4), (7.2, 3.6), (5.8, 5.0), (.01, 5.3)]), 'white',
                  tex=lambda U, V, P: [((np.hypot(P[..., 0], P[..., 2]) < 4.4), 'kart'), ((np.hypot(P[..., 0], P[..., 2]) < 1.9), 'neon')])


HEADS = {'santa-faustina': head_faustina, 'santa-teresa-de-calcuta': head_teresa, 'sao-joao-paulo-ii': head_jp2,
         'sao-francisco-de-assis': head_francisco, 'thayna-azevedo': helmet_thayna, 'guilherme-martins': helmet_guilherme,
         'charles-vieira': helmet_charles, 'emerson-almeida': helmet_emerson, 'joao-claudio-rufino': helmet_joao}


# ================================================================ os 9 karts
def kart_faustina(b, p):
    """Raios da Misericórdia: casco azul-claro, lanternas branca e vermelha e leques de raios subindo atrás."""
    wheels(b, p, 'white', 'disc', wall='white')

    def tx(U, V, P):
        return [((np.abs(P[..., 0]) < 2.6) & (P[..., 1] > 9), 'white'), ((np.abs(np.abs(P[..., 0]) - 3.6) < .5) & (P[..., 1] > 9), 'gold')]
    b.add(loft([(-31, 0, 8, 5, 3, 2), (-26, 0, 8.5, 10, 5, 2.2), (-16, 0, 9, 14, 6, 2.4), (-4, 0, 9, 16, 5.4, 2.6),
                (10, 0, 10, 15.5, 6.4, 2.6), (20, 0, 11.5, 15, 7.4, 2.8), (24, 0, 11.5, 14, 6.6, 2.8)]), 'sky', tex=tx)
    for s in (-1, 1):
        b.add(ellipsoid(4.2, 4.8, 12), 'sky', T(s * 15.5, 10, -4))
        b.add(ellipsoid(4.3, 1.0, 11), 'white', T(s * 16.0, 11.5, -4))
    for s in (-1, 1):
        fender(b, s * 23.5, 12.5, 10.5, 5.8, 'sky', .02, .95, tex=lambda U, V, P: [((np.abs(U - .5) > .40), 'white')])
    b.add(rbox_faces(17.5, 2.0, 2.2, 1.6), 'white', T(0, 5.0, 25.2))
    b.add(rbox_faces(6.2, 2.6, 1.2, .8), 'gold', T(0, 9.8, 25.0))
    b.add(rbox_faces(5.0, 1.6, 1.3, .5), 'white', T(0, 9.8, 25.4))
    # coração pequeno na placa
    for s in (-1, 1):
        b.add(ellipsoid(1.1, 1.1, .8), 'redlight', T(s * .8, 10.4, 26.6))
    b.add(ellipsoid(1.1, 1.4, .8), 'redlight', T(0, 9.4, 26.6))
    for s, m in ((-1, 'whitelight'), (1, 'redlight')):
        lamp(b, s * 11.4, 13.4, 25.0, 4.0, m, 'gold')
        # feixe de luz em leque: faixas claras e escuras saindo da lanterna, borda em pontas
        pts = [(0.0, -1.2)]
        for i in range(9):
            a, ro = math.radians(4 + i * 9.6), (25.5 if i % 2 == 0 else 21.0) - abs(i - 4) * .45
            pts.append((s * ro * math.cos(a), ro * math.sin(a)))
        m2 = 'whiteray' if s < 0 else 'redray'
        b.add(plate_faces(pts, .7, .4, center=(s * 9, 9)), m, T(s * 11.6, 16.5, 26.4), RX(8),
              tex=lambda U, V, P, m2=m2: [((((np.degrees(np.arctan2(P[..., 1], np.abs(P[..., 0]))) + .8) / 19.2) % 1 > .5), m2)])
    seat(b, 'white', 'gold', h=26)
    steering(b, p, 'dark')
    seated(b, p, 'habit_f', 'habit_f', 'skin', sleeve=4.0)


def kart_teresa(b, p):
    """Caridade: furgãozinho azul com cesto de pães, cobertor dobrado e as três listras na carroceria."""
    wheels(b, p, 'white', 'disc', rr=10.5)

    def tx(U, V, P):
        y = P[..., 1]
        s = (y > 1.0) & (y < 2.4) | (y > 3.3) & (y < 4.1) | (y > 5.0) & (y < 5.8)
        return [(s, 'stripew')]
    b.add(rbox_faces(15.5, 7.0, 17, 3.4), 'kart', T(0, 10.5, -9), tex=tx)
    b.add(ellipsoid(13, 6.2, 8), 'kart', T(0, 10, -25))
    for s in (-1, 1):
        lamp(b, s * 8, 12, -31.5, 2.6, 'amber', 'white', back=False)
        fender(b, s * 23.5, 12.5, 10.5, 6.2, 'kart', .08, .92, tex=lambda U, V, P: [((np.abs(U - .5) > .40), 'stripew')])
    b.add(rbox_faces(17, 2.0, 2.0, 1.4), 'stripew', T(0, 4.6, 25.5))
    # cesto trançado
    def weave(U, V, P):
        a = np.floor(V * 7)
        k = (U * 44 + a * .5) % 1
        return [((k < .22) | ((V * 7) % 1 < .16), 'wickerd')]

    def basket(U, V):
        a = U * TAU
        w, d = 14.0 + 3.6 * V, 6.4 + 1.6 * V
        q = 2 / 3.4
        ca, sa = np.cos(a), np.sin(a)
        return np.stack([w * np.sign(ca) * np.abs(ca) ** q, 7 + 12.5 * V, 19.0 + d * np.sign(sa) * np.abs(sa) ** q], -1)
    b.add(basket, 'wicker', tex=weave)

    def rimf(U, V):
        a, c = U * TAU, V * TAU
        q = 2 / 3.4
        w, d = 17.8 + 1.5 * np.cos(c), 8.2 + 1.5 * np.cos(c)
        ca, sa = np.cos(a), np.sin(a)
        return np.stack([w * np.sign(ca) * np.abs(ca) ** q, 19.8 + 1.5 * np.sin(c), 19.0 + d * np.sign(sa) * np.abs(sa) ** q], -1)
    b.add(rimf, 'wicker', tex=lambda U, V, P: [(((U * 40 + V * 2) % 1) < .28, 'wickerd')])

    def loaf(x, y, z, rx, ry, rz, a=0, r=0):
        def t(U, V, P):
            return [((np.abs(((P[..., 0] / rx + .12 * P[..., 2] / rz) * 1.9 + .5) % 1 - .5) < .13) & (P[..., 1] > ry * .35) & (np.abs(P[..., 0]) < rx * .8), 'crust')]
        b.add(ellipsoid(rx, ry, rz), 'bread', T(x, y, z), RY(r), RZ(a), tex=t)
    b.add(rbox_faces(15, 1, 6, .8), 'bread', T(0, 18, 19))
    loaf(-9.5, 22.0, 20.5, 7.0, 4.4, 5.0, 8)
    loaf(3.0, 22.4, 21.0, 6.4, 4.4, 4.8, -6)
    loaf(-2.5, 24.0, 16, 7.0, 4.2, 4.4, -4)
    loaf(13.0, 27.5, 17.5, 3.0, 10.5, 3.0, -24)      # pão comprido
    # cobertor dobrado na borda
    def cob(U, V):
        t = V
        y = np.where(t < .35, 21.4 + 1.2 * np.sin(t / .35 * PI), 21.4 - (t - .35) / .65 * 13.0)
        z = np.where(t < .35, 20 + t / .35 * 8.4, 28.4 + .9 * np.sin((t - .35) * 9))
        return np.stack([-13.2 + U * 9.0 + .3 * np.sin(t * 8), y, z + .7 * np.sin(U * 9)], -1)
    b.add(cob, 'blanket', tex=lambda U, V, P: [((V > .62) & (V < .70) | (V > .76) & (V < .80), 'red'), ((V > .95), 'stripew')])
    # coração azul na frente do cesto: não; uma cruz simples e pequena
    b.add(rbox_faces(.8, 3.0, .6, .3), 'stripew', T(6.5, 12.2, 27.2))
    b.add(rbox_faces(2.2, .8, .6, .3), 'stripew', T(6.5, 13.2, 27.2))
    seat(b, 'kart', 'stripew', h=22, z=7)
    steering(b, p)
    seated(b, p, 'cloth', 'cloth', 'skin_t', sleeve=4.0)


def kart_jp2(b, p):
    """Branco e dourado, com para-brisa alto e curvo atrás e a bandeira amarela e branca."""
    wheels(b, p, 'gold', 'spoke', wall='white')

    def tx(U, V, P):
        y = P[..., 1]
        return [((y < 9.0), 'yellow'), ((y > 9.0) & (y < 10.2), 'gold')]
    b.add(loft([(-31, 0, 9, 7, 3.4, 2.4), (-27, 0, 9.5, 12, 5.4, 2.6), (-14, 0, 10, 15, 7, 3), (2, 0, 10, 16.5, 7, 3.4),
                (14, 0, 10.5, 16.5, 7.4, 3.6), (22, 0, 11, 16.5, 7.4, 3.8), (24.5, 0, 11, 15.5, 6.8, 3.8)]), 'white', tex=tx)
    for s in (-1, 1):
        lamp(b, s * 8, 11, -31, 2.8, 'whitelight', 'gold', back=False)
        fender(b, s * 23.5, 12.5, 10.5, 5.6, 'white', .10, .92, tex=lambda U, V, P: [((np.abs(U - .5) > .42), 'gold')])
        b.add(rbox_faces(2.6, 3.4, 1.2, .8), 'gold', T(s * 12.4, 12.2, 24.8))
        b.add(rbox_faces(1.8, 2.6, 1.4, .8), 'redlight', T(s * 12.4, 12.2, 25.2))
    b.add(rbox_faces(18, 2.1, 2.2, 1.6), 'gold', T(0, 4.8, 25.6))
    exhaust(b, -7.5, 6.6, 24, 1.8, 4.5, 'gold')
    exhaust(b, 7.5, 6.6, 24, 1.8, 4.5, 'gold')
    # cruz dourada na traseira
    b.add(rbox_faces(1.0, 4.4, .8, .4), 'gold', T(0, 12.8, 25.3))
    b.add(rbox_faces(3.0, 1.0, .8, .4), 'gold', T(0, 14.2, 25.3))
    # vidro alto curvo com armação dourada
    def arch(t):
        x = 17.5 * np.cos(t * PI); y = 17 + 25.5 * np.sin(t * PI) ** .62
        return x, y

    def glass(U, V):
        x, y = arch(U)
        yy = 17 + (y - 17) * V
        return np.stack([x * (1 - .0 * V), yy, 19.0 - 7.0 * (np.abs(x) / 17.5) ** 2 - V * 1.5], -1)
    b.add(glass, 'glass', tex=lambda U, V, P: [((np.abs(P[..., 0] * .8 - P[..., 1] + 34) < 1.1), 'glint')])
    pts = []
    for i in range(25):
        x, y = arch(np.array(i / 24.0))
        pts.append((float(x), float(y), 19.0 - 7.0 * (abs(float(x)) / 17.5) ** 2 - 1.5))
    b.add(tube(pts, 1.25), 'gold')
    b.add(rbox_faces(17.5, 1.3, 2.0, .8), 'gold', T(0, 18, 18.4))
    # bandeira
    b.add(tube([(20.5, 14, 17), (21.5, 58, 17)], .8), 'gold')
    b.add(ellipsoid(1.7), 'gold', T(21.6, 59, 17))
    w = p.wind

    def flag(U, V):
        x = 21.8 + 9.5 * U
        y = 57 - 11 * V + 1.6 * np.sin(U * 5 + w * 2.2) - 1.0 * U
        z = 17 + 9 * U + 2.0 * np.sin(U * 6 + w * 2)
        return np.stack([x, y, z], -1)
    b.add(flag, 'cloth', tex=lambda U, V, P: [((U < .5), 'yellow')])
    seat(b, 'white', 'gold', h=25, z=8)
    steering(b, p)
    seated(b, p, 'cloth', 'cloth', 'skin', sleeve=4.0)
    mozzetta(b, T(p.lean * .3, 14, 1.5), p)


def mozzetta(b, M, p, k=1.0):
    """Murça branca com botões e cruz peitoral na frente."""
    def f(U, V):
        a = U * TAU
        r = (5.5 + 9.2 * np.sin(np.clip(V, 0, 1) * PI * .5)) * k
        fold = .5 * np.sin(a * 9) * V
        return np.stack([(r + fold) * np.sin(a) * 1.04, (19.6 - 11.0 * V ** 1.5) * k, (r + fold) * np.cos(a) * .80], -1)
    b.add(f, 'cloth', M, tex=lambda U, V, P: [((V > .93), 'gold')])


def kart_francisco(b, p):
    """Bosque: carrinho verde de tábuas, para-choque de tronco, galhos com folhas e o passarinho pousado."""
    wheels(b, p, 'ring', 'spoke', rr=10.5)

    def planks(U, V, P):
        k = (P[..., 0] / 4.6 + .5) % 1
        g = np.abs(np.sin(P[..., 2] * .9 + np.floor(P[..., 0] / 4.6 + .5) * 2.1)) < .07
        return [((k < .13), 'greend'), (g & (P[..., 1] > 0), 'greend')]
    b.add(rbox_faces(15.5, 6.4, 20, 2.0), 'green', T(0, 10.6, -4), tex=planks)
    b.add(rbox_faces(12, 5.0, 6, 2.6), 'green', T(0, 9.6, -25), tex=planks)
    # traseira: tábuas de madeira na vertical
    def boards(U, V, P):
        k = (P[..., 0] / 5.0 + .5) % 1
        n = (np.abs(k - .5) < .10) & (np.abs(np.abs(P[..., 1]) - 5.2) < .7)
        return [((k < .12), 'woodd'), (n, 'dark')]
    b.add(rbox_faces(16.5, 8.0, 1.6, .9), 'wood', T(0, 12.5, 18.5), tex=boards)
    b.add(rbox_faces(17.4, 1.3, 2.2, .8), 'green', T(0, 21.0, 18.5))
    # tronco como para-choque
    with b.push(T(0, 5.4, 23.2), RZ(90)):
        def bark(U, V, P):
            return [((np.sin(U * TAU * 9 + np.sin(P[..., 1] * .7) * 1.6) > .62), 'woodd')]
        b.add(lathe([(4.2, -17.5), (4.4, 0), (4.2, 17.5)]), 'wood', tex=bark)
        for s in (-1, 1):
            b.add(lathe([(4.25, 0), (.01, .3)]), 'ring', T(0, s * 17.5, 0), S(1, s, 1),
                  tex=lambda U, V, P: [(np.abs((np.hypot(P[..., 0], P[..., 2]) / 1.5) % 1 - .5) < .16, 'wood'), (np.hypot(P[..., 0], P[..., 2]) > 3.6, 'woodd')])
    # cordas amarrando o tronco
    for x in (-9, 9):
        with b.push(T(x, 5.4, 23.2), RZ(90)):
            b.add(lathe([(4.6, -1.2), (5.2, 0), (4.6, 1.2)]), 'rope')
    # placa com o tau
    b.add(rbox_faces(4.4, 4.2, .8, .7), 'ring', T(0, 13.6, 20.6))
    b.add(rbox_faces(.75, 2.6, .6, .3), 'woodd', T(0, 12.9, 21.4))
    b.add(rbox_faces(2.6, .8, .6, .3), 'woodd', T(0, 15.6, 21.4))
    # galhos
    leafs(b, (-14, 19, 16), (-23, 44, 14), 7, 5.0, seed=0)
    leafs(b, (-11, 19, 17), (-15.5, 39, 18), 5, 4.4, 'leaf', 1)
    leafs(b, (-16, 17, 17), (-28.5, 28, 17), 5, 4.2, 'leaf', 1)
    leafs(b, (13, 19, 17), (22, 33.5, 16), 4, 4.6, 'leaf', 0)
    leafs(b, (15, 17, 18), (28.5, 26, 17), 5, 4.2, 'leaf', 0)
    b.add(tube([(11, 20, 15), (17, 30, 15), (29, 35.5, 15)], [1.9, 1.6, 1.2]), 'woodd')
    for x, y in ((-20, 24), (13, 23.5), (-11.5, 25)):
        for i in range(5):
            a = i * TAU / 5
            b.add(ellipsoid(1.35, 1.35, .8), 'flower', T(x + 1.7 * math.sin(a), y + 1.7 * math.cos(a), 20.5))
        b.add(ellipsoid(1.0), 'yellow', T(x, y, 21.3))
    bird(b, 24.5, 35.8, 15, -32 + p.birdyaw, 1.25, p.lift)
    for s in (-1, 1):
        lamp(b, s * 7, 10, -31, 2.4, 'amber', 'wood', back=False)
    seat(b, 'wood', 'woodd', h=23, z=8)
    steering(b, p, 'wood')
    seated(b, p, 'habit', 'habit', 'skin', sleeve=4.0)


def kart_thayna(b, p):
    """Estrela cadente: carroceria redonda rosa, estrela grande acesa atrás e rabeira em duas curvas amarelas."""
    wheels(b, p, 'yellow', 'spoke', rr=10.5, wall='white')

    def tx(U, V, P):
        x, y, z = P[..., 0], P[..., 1], P[..., 2]
        s = np.abs(np.abs(x) - 7 - z * .10)
        return [((s < 1.3) & (y > 9) & (z < 12), 'accent'), ((s > 1.3) & (s < 1.9) & (y > 9) & (z < 12), 'white')]
    b.add(loft([(-31, 0, 8.5, 5, 3.6, 2), (-26, 0, 9, 10, 5.6, 2), (-14, 0, 9.5, 14.5, 6.4, 2.2), (2, 0, 10, 16, 6.6, 2.2),
                (13, 0, 12, 16.5, 8.4, 2.2), (21, 0, 12.4, 15, 8.2, 2.1), (25.5, 0, 12, 11, 6.4, 2)]), 'kart', tex=tx)
    for s in (-1, 1):
        fender(b, s * 23.5, 12.5, 10.5, 5.8, 'kart', .02, .95, tex=lambda U, V, P: [((np.abs(U - .5) < .10), 'accent')])
        # aletas em curva, como cauda de estrela cadente
        def fin(U, V, s=s):
            x = s * (12 + 17 * V ** 1.2)
            y = 18 + 22 * V + 2.5 * np.sin(V * PI)
            wd = 6.0 * (1 - V) ** .7 + .4
            return np.stack([x + s * 0 * U, y - (U - .5) * wd * 1.0, 20 + (U - .5) * 3 + V * 3], -1)
        b.add(tube([(s * 12, 18, 19), (s * 20, 24, 21), (s * 26, 31.5, 23), (s * 28.0, 39, 24)], [4.6, 4.2, 3.2, 1.3], flat=.6), 'accent')
        b.add(tube([(s * 9, 19, 20), (s * 15, 25.5, 22), (s * 18.5, 31, 23), (s * 20, 35.5, 24)], [3.4, 3.0, 2.2, .9], flat=.6), 'kart')
        exhaust(b, s * 14, 7.5, 23, 2.0, 5, 'chrome')
        lamp(b, s * 7, 11.5, -30, 2.6, 'whitelight', 'white', back=False)
    b.add(rbox_faces(16, 1.9, 2, 1.6), 'white', T(0, 4.4, 25.6))
    with b.push(T(0, 14.0, 26.0), RZ(0)):
        b.add(plate_faces(star_poly(10.4, 5.0), .8, 1.8), 'white')
        b.add(plate_faces(star_poly(8.2, 4.0), 1.1, 2.2), 'amber', T(0, 0, .8))
    seat(b, 'white', 'accent', h=25, z=8)
    steering(b, p)
    seated(b, p, 'suit', 'suit', 'glove', glove=True, tex=lambda U, V, P: [((np.abs(P[..., 0]) < 1.4), 'accent')])


def kart_guilherme(b, p):
    """Foguete: fuselagem vermelha e branca, uma turbina enorme no meio e três aletas."""
    wheels(b, p, 'white', 'spoke', rr=10.5, rhw=6.0)

    def tx(U, V, P):
        x, y, z = P[..., 0], P[..., 1], P[..., 2]
        return [((z < -23.5), 'white'), ((np.abs(z + 8) < 1.6), 'white'), ((np.abs(z + 12) < .8), 'white')]
    b.add(loft([(-35, 0, 9, 1.5, 1.2, 2), (-30, 0, 9, 7, 4.6, 2), (-22, 0, 9.4, 11, 6.6, 2), (-8, 0, 10, 13.5, 7.2, 2.1),
                (6, 0, 11, 14.5, 8, 2.1), (16, 0, 13, 12.5, 9.2, 2.0), (19, 0, 13, 11.6, 9, 2.0)]), 'kart', tex=tx)
    # turbina
    with b.push(T(0, 13.4, 17), RX(90)):
        b.add(lathe([(10.6, 0), (11.0, 2), (9.2, 3.2), (9.0, 4.6)]), 'white')
        b.add(lathe([(8.8, 3.5), (10.4, 9.5), (11.0, 11.5), (9.8, 11.8), (7.0, 5), (.01, 4)]), 'chrome',
              tex=lambda U, V, P: [((V > .50) & (V < .62), 'hole'), ((V >= .62), 'redlight'), ((V >= .72), 'flamec'), ((V >= .90), 'whitelight'), ((((U * 14) % 1) < .16) & (V < .45), 'metal')])
    for s in (-1, 1):
        with b.push(T(s * 9.0, 14, 15), RZ(-s * 50), RY(90)):
            b.add(plate_faces([(-6, 0), (9, 0), (-6, 25), (-13.5, 26), (-13, 12)], 1.7, .9, center=(-4, 10)), 'kart',
                  tex=lambda U, V, P: [((P[..., 1] > 17), 'white'), ((np.abs(P[..., 1] - 14.4) < .8), 'white')])
        b.add(rbox_faces(3.4, 1.6, 9, 1.4), 'white', T(s * 15.5, 7, -2))
        lamp(b, s * 15.0, 9.0, 21.0, 2.3, 'redlight', 'metal')
        lamp(b, s * 6, 11, -30.5, 2.2, 'whitelight', 'metal', back=False)
        b.add(tube([(s * 13, 9, 14), (s * 15.0, 9.0, 21)], 1.4), 'metal')
    b.add(rbox_faces(17, 1.5, 1.6, 1.2), 'metal', T(0, 4.0, 22.5))
    seat(b, 'dark', 'white', h=25, z=7)
    steering(b, p)
    seated(b, p, 'suit', 'suit', 'glove', glove=True, tex=lambda U, V, P: [((np.abs(np.abs(P[..., 0]) - 4.5) < 1.1), 'white')])


def kart_charles(b, p):
    """Trovão: kart parrudo laranja e azul-marinho, motor à mostra com oito canos subindo em leque."""
    wheels(b, p, 'gold', 'spoke', rr=11.2, fr=9.0, rhw=6.8, fhw=5.4)

    def tx(U, V, P):
        x, y = P[..., 0], P[..., 1]
        return [((np.abs(np.abs(x) - 3.4) < 1.7) & (y > 0), 'navy')]
    b.add(rbox_faces(14.5, 6.4, 14, 3), 'kart', T(0, 10.4, -10), tex=tx)
    b.add(rbox_faces(13.5, 5.2, 6, 3), 'kart', T(0, 9.2, -25), tex=tx)
    b.add(rbox_faces(15.0, 5.4, 9, 2.4), 'kart', T(0, 8.6, 13), tex=lambda U, V, P: [((P[..., 1] < -1.4), 'navy')])
    # bloco do motor
    b.add(rbox_faces(9.5, 6.0, 5.4, 1.6), 'metal', T(0, 16.0, 17.5),
          tex=lambda U, V, P: [((((P[..., 1] + 9) / 2.4) % 1 < .34) & (np.abs(P[..., 1]) < 5), 'dark')])
    b.add(rbox_faces(5.2, 3.0, 1.2, .8), 'kart', T(0, 17.0, 23.2))
    b.add(plate_faces([(-1.4, -2.2), (.6, -2.2), (.2, -.2), (2.0, -.2), (-.6, 2.6), (.0, .6), (-1.8, .6)], .5, .4, center=(0, .2)), 'yellow', T(0, 17.0, 24.4))
    for s in (-1, 1):
        for i in range(3):
            x0, z0 = s * 8.2, 13.5 + i * 3.4
            x1 = s * (15.5 + i * 5.2); y1 = 38 - i * 5.6
            b.add(tube([(x0, 17, z0), (s * (12 + i * 1.6), 18.5 - i * .4, z0 + .8), (x1 - s * 1.2, y1 - 8, z0 + 2), (x1, y1, z0 + 3)],
                       [2.0, 2.2, 2.4, 2.9], caps=False), 'chrome')
            with b.push(T(x1, y1, z0 + 3), RZ(-s * 10)):
                b.add(lathe([(3.0, -1.6), (3.6, 0), (2.6, .3), (2.2, -1.2), (.01, -1.2)]), 'gold', tex=lambda U, V, P: [((V > .62), 'hole')])
        lamp(b, s * 12.0, 9.2, 21.0, 2.6, 'redlight', 'metal')
        lamp(b, s * 8.5, 11.5, -30.5, 3.0, 'amber', 'metal', back=False)
        fender(b, s * 22.1, -19.5, 9.0, 5.6, 'kart', .15, .95)
        fender(b, s * 23.2, 12.5, 11.2, 6.4, 'kart', .0, .95, gap=1.6, tex=lambda U, V, P: [((np.abs(U - .5) < .12), 'navy')])
    # para-choque de tubo duplo
    b.add(tube([(-17, 4.0, 21), (-15, 4.0, 26), (15, 4.0, 26), (17, 4.0, 21)], 1.7), 'gold')
    b.add(tube([(-13, 9.0, 21), (-11, 9.0, 26), (11, 9.0, 26), (13, 9.0, 21)], 1.3), 'gold')
    for s in (-1, 1):
        b.add(tube([(s * 7, 3.5, 26), (s * 7, 9.5, 26)], 1.1), 'gold')
    b.add(rbox_faces(17, 2.0, 1.5, 1), 'navy', T(0, 5, -31.5))
    seat(b, 'navy', 'kart', h=27, z=7)
    steering(b, p)
    seated(b, p, 'suit', 'navy', 'glove', glove=True, tex=lambda U, V, P: [((np.abs(P[..., 0]) < 3.2), 'navy')])


def kart_emerson(b, p):
    """Disco orbital: carroceria de disco voador com anel de luzes e um anel de órbita inclinado."""
    wheels(b, p, 'neon', 'disc', rr=10.0, fr=8.0, rhw=5.4)

    def tx(U, V, P):
        y = P[..., 1]
        return [((V > .30) & (V < .34), 'neon'), ((((U * 16) % 1) < .10) & (V > .36), 'purpled')]
    prof = [(6, 20.5), (12, 19.4), (18, 16.6), (23, 13.4), (25.4, 11.4), (25.8, 10.0), (24.6, 8.4), (19, 5.6), (12, 4.0), (.01, 3.6)]
    b.add(lathe(prof), 'kart', T(0, 0, .5), S(1, 1, 1.02), tex=tx)
    for i in range(16):                       # luzes na borda
        a = (i + .5) * TAU / 16
        b.add(ellipsoid(2.3, 2.0, 2.3), 'neon' if i % 2 else 'amber', T(24.4 * math.sin(a), 11.2, .5 + 24.8 * math.cos(a)))
    # anel de órbita inclinado com "elétrons"
    def ring(U, V):
        a, c = U * TAU, V * TAU
        r = 29.6 + 1.5 * np.cos(c)
        return np.stack([r * np.sin(a), 1.0 * np.sin(c), r * np.cos(a) * .92], -1)
    with b.push(T(0, 20.5, 1), RZ(-13 + p.tilt * .3), RX(9)):
        b.add(ring, 'accent', tex=lambda U, V, P: [((((U * 24) % 1) < .20), 'white')])
        for a in (math.radians(62), math.radians(208 + 40)):
            b.add(ellipsoid(3.2), 'whitelight', T(29.6 * math.sin(a), 0, 29.6 * math.cos(a) * .92))
    # propulsor central
    with b.push(T(0, 10.6, 23.6), RX(90)):
        b.add(lathe([(7.4, -2), (8.8, 3), (7.8, 4.4), (6.4, 2.8), (.01, 2.2)]), 'metal', tex=lambda U, V, P: [((V > .52), 'neon'), ((V > .74), 'whitelight')])
    for s in (-1, 1):
        lamp(b, s * 13.0, 9.0, 23.0, 2.4, 'redlight', 'metal')
    b.add(rbox_faces(15, 1.6, 1.8, 1.4), 'dark', T(0, 4.2, 23.5))
    seat(b, 'purpled', 'neon', h=29, z=8.5)
    steering(b, p)
    seated(b, p, 'suit', 'suit', 'glove', glove=True, tex=lambda U, V, P: [((np.abs((P[..., 2] - 4) % 7) < 1.5), 'accent')])


def kart_joao(b, p):
    """Ventania: aerobarco verde-água com duas hélices carenadas atrás e barbatanas brancas."""
    wheels(b, p, 'white', 'spoke', rr=10.0, rhw=5.6)

    def tx(U, V, P):
        x, y, z = P[..., 0], P[..., 1], P[..., 2]
        return [((y < 7.4), 'navy'), ((y > 7.4) & (y < 9.0), 'white')]
    b.add(loft([(-32, 0, 11, 2, 2.4, 2), (-27, 0, 10.4, 8.5, 5, 2.2), (-15, 0, 10, 14.5, 6.4, 2.6), (0, 0, 9.6, 16.5, 6.2, 3),
                (12, 0, 9.6, 16.5, 6.2, 3), (19, 0, 9.6, 15.5, 6.0, 3)]), 'kart', tex=tx)
    ph = p.wind * 40
    for s in (-1, 1):
        with b.push(T(s * 13.6, 25.0, 18.5), RX(90)):
            b.add(lathe([(11.0, -4), (12.6, -2.6), (13.0, 0), (12.4, 3.2), (11.2, 4), (10.6, 2.4), (10.6, -3)]), 'kart',
                  tex=lambda U, V, P: [((P[..., 1] > 1.8) & (V < .8), 'white')])
            b.add(lathe([(10.6, -2.2), (.01, -2.2)]), 'navy')
            for i in range(4):
                a = ph * s + i * 90

                def blade(U, V):
                    r = 1.5 + 8.8 * V
                    w = (U - .5) * (3.0 + 4.2 * V)
                    return np.stack([r, 0.6 + w * .55, w], -1)
                b.add(blade, 'white', RY(a))
            b.add(ellipsoid(2.9, 3.4, 2.9), 'amber', T(0, 1, 0))
        b.add(tube([(s * 12, 13, 14), (s * 13.6, 16, 17)], 2.6), 'metal')
        with b.push(T(s * 25.0, 27, 18.0), RZ(-s * 30), RY(90)):
            b.add(plate_faces([(-6, -3), (7, -3), (-1, 13), (-6, 14)], 1.3, .8), 'white', tex=lambda U, V, P: [((P[..., 1] > 8), 'amber')])
        lamp(b, s * 11.5, 9.6, 20.4, 2.4, 'redlight', 'metal')
        lamp(b, s * 7, 11.5, -29.5, 2.4, 'whitelight', 'metal', back=False)
    b.add(rbox_faces(16.5, 1.9, 1.9, 1.5), 'white', T(0, 4.4, 22.5))
    b.add(rbox_faces(5, 2.0, .8, .6), 'navy', T(0, 9.8, 20.6))
    b.add(rbox_faces(3.8, 1.1, 1.0, .5), 'neon', T(0, 9.8, 20.9))
    seat(b, 'navy', 'white', h=25, z=6)
    steering(b, p)
    seated(b, p, 'suit', 'suit', 'glove', glove=True, tex=lambda U, V, P: [((P[..., 2] > 9), 'white')])


KARTS = {'santa-faustina': kart_faustina, 'santa-teresa-de-calcuta': kart_teresa, 'sao-joao-paulo-ii': kart_jp2,
         'sao-francisco-de-assis': kart_francisco, 'thayna-azevedo': kart_thayna, 'guilherme-martins': kart_guilherme,
         'charles-vieira': kart_charles, 'emerson-almeida': kart_emerson, 'joao-claudio-rufino': kart_joao}


def pose(**k):
    d = dict(steer=0.0, lean=0.0, tilt=0.0, turn=0.0, air=False, arm='drive', wind=0.4, lift=0.0, kart=True, joy=False,
             happy=False, birdyaw=0.0, pitch=0.0)
    d.update(k)
    return NS(**d)


def extra_mats(ch):
    m = materials(ch)
    m['neonv'] = Mat(['#04383c', '#0a6064', '#14908e', '#36c8bc', '#90f4e4', '#ffffff'], 1.6, prio=1.2)
    m['purpled'] = Mat(ramp6('#6a3cb0'), .6)
    return m


HEADK = {'thayna-azevedo': 1.05, 'guilherme-martins': 1.10, 'emerson-almeida': 1.06, 'sao-joao-paulo-ii': 1.10}


def race_scene(ch, p, scale):
    """Kart com piloto. Rodas ficam no chão; carroceria e piloto inclinam."""
    b = Scene(extra_mats(ch), scale)
    b.push(RX(p.pitch))
    KARTS[ch['id']](b, p)
    hy = 43.5 if ch['kind'] == 'saint' else 44.0
    k = HEADK.get(ch['id'], 1.14)
    with b.push(T(p.lean, hy - abs(p.lean) * .15 + (k - 1) * 13, .5), RZ(-p.lean * 1.6), RY(p.turn), S(k)):
        HEADS[ch['id']](b, p)
    return b.finish()


# ================================================================ pódio: corpo inteiro, de pé
ARMS = {0: ((-1, 'low'), (1, 'low')), 1: ((-1, 'up'), (1, 'up')), 2: ((-1, 'vee'), (1, 'vee')), 3: ((-1, 'hip'), (1, 'up'))}
POSES = {'low': [(6.0, -5.5, -2.5), (11.5, -8.5, -6.0)], 'up': [(8.0, 3.0, -2), (11.5, 14.0, -3)],
         'vee': [(9.0, 6.0, -2), (15.5, 16.5, -2.5)], 'hip': [(6.5, -7.0, -2.0), (3.5, -10.5, -8.5)]}


def cross(b, x, y, z, k=1.0, mat='gold'):
    b.add(rbox_faces(.75 * k, 3.0 * k, .6, .3), mat, T(x, y, z))
    b.add(rbox_faces(2.1 * k, .75 * k, .6, .3), mat, T(x, y + .8 * k, z))


def podium_scene(ch, frame, scale):
    cid = ch['id']
    saint = ch['kind'] == 'saint'
    p = pose(wind=.4 + frame * 1.4, kart=False, joy=frame in (1, 2), happy=frame == 2, lift=(0, .12, .4, .05)[frame],
             tilt=(0, -4, 4, 6)[frame])
    b = Scene(extra_mats(ch), scale)
    body, arm, hand = {'santa-faustina': ('habit_f', 'habit_f', 'skin'), 'santa-teresa-de-calcuta': ('cloth', 'cloth', 'skin_t'),
                       'sao-joao-paulo-ii': ('cloth', 'cloth', 'skin'), 'sao-francisco-de-assis': ('habit', 'habit', 'skin'),
                       'charles-vieira': ('suit', 'navy', 'glove')}.get(cid, ('suit', 'suit', 'glove'))
    sway = p.wind
    if saint:
        def robe(U, V):
            a = U * TAU
            y = 2.2 + 27.5 * V
            r = 14.5 - 6.2 * V ** .8 + .9 * np.sin(V * PI) * 0
            r = r + (1 - V) ** 1.3 * 1.1 * np.sin(a * 7 + sway)
            r = np.where(V > .93, r * np.sqrt(np.clip(1 - ((V - .93) / .075) ** 2, .02, 1)), r)
            return np.stack([r * np.sin(a) + (1 - V) ** 2 * 1.6 * math.sin(sway * 1.3), y, r * np.cos(a) * .74], -1)

        def tx(U, V, P):
            y, x, fr = P[..., 1], P[..., 0], P[..., 2] < 0
            if cid == 'santa-teresa-de-calcuta':
                d = y - 12 - x * .95                       # faixa do sári atravessando o peito
                dg = fr & ((d > 0) & (d < 2.4) | (d > 4.0) & (d < 5.2) | (d > 6.8) & (d < 8.0)) & (y > 5)
                hem = (y > 2.8) & (y < 4.6) | (y > 5.8) & (y < 6.8)
                return [(dg, 'blue'), (hem, 'blue')]
            if cid == 'sao-joao-paulo-ii':
                but = fr & (np.abs(x) < .8) & ((y % 3.4) < 1.5) & (y > 4)
                sash = (y > 13.0) & (y < 16.6)
                return [(but, 'gold'), (sash, 'grayw'), (fr & (x > 1.2) & (x < 4.6) & (y < 13.0) & (y > 5.5), 'grayw'),
                        (fr & (x > 1.2) & (x < 4.6) & (y < 6.8) & (y > 5.5), 'gold')]
            if cid == 'sao-francisco-de-assis':
                return [((y > 14.6) & (y < 16.8), 'rope'), ((y < 3.4), 'habitd')]
            return [((y < 3.2), 'veilb')]
        b.add(robe, body, tex=tx)
        for s in (-1, 1):
            b.add(ellipsoid(3.6, 2.0, 5.0), 'woodd' if cid == 'sao-francisco-de-assis' else 'dark', T(s * 4.6, 1.9, -6.5))
        if cid == 'sao-francisco-de-assis':
            b.add(tube([(-3.4, 15.4, -8.4), (-4.4, 10, -10.4), (-3.8 + math.sin(sway) * 1.0, 4.8, -11.4)], .95), 'rope')
            for y in (11.4, 9.0, 6.6):
                b.add(ellipsoid(1.5, 1.1, 1.4), 'rope', T(-4.3, y, -10.6 - (11 - y) * .12))
        if cid == 'sao-joao-paulo-ii':
            mozzetta(b, T(0, 12.2, .6), p, .96)
            b.add(tube([(-5.5, 29, -7.0), (-3.0, 24.5, -11.6), (0, 22.6, -12.4), (3.0, 24.5, -11.6), (5.5, 29, -7.0)], .6), 'gold')
            cross(b, 0, 20.6, -12.8, 1.1)
        if cid == 'santa-faustina':
            b.add(tube([(-4.5, 28.5, -6.6), (-2.6, 24, -9.8), (0, 22.6, -10.2), (2.6, 24, -9.8), (4.5, 28.5, -6.6)], .5), 'gold')
            cross(b, 0, 20.4, -10.6, 1.1)
        if cid == 'santa-teresa-de-calcuta':
            cross(b, -5.2, 24.6, -9.0, .8, 'dark')
    else:
        for s in (-1, 1):
            b.add(tube([(s * 4.8, 13.5, 0), (s * 5.6, 9, -.3), (s * 6.0, 4.5, .2)], [5.2, 4.9, 4.5]), body,
                  tex=lambda U, V, P, s=s: [((np.abs(P[..., 0] - s * 9.0) < 1.5), 'accent')])
            b.add(ellipsoid(4.2, 2.9, 6.0), 'white', T(s * 6.0, 2.8, -1.8), tex=lambda U, V, P: [((P[..., 1] < -1.2), 'dark'), ((P[..., 2] < -3.8), 'accent')])
            b.add(tube([(s * 5.8, 5.4, -4.6), (s * 5.8, 5.4, 4.6)], 0.01, caps=False), 'dark')

        b.add(lathe([(9.6, 14.2), (10.9, 14.8), (10.9, 17.4), (9.6, 18.0)]), 'dark', S(1, 1, .74),
              tex=lambda U, V, P: [((P[..., 2] < 0) & (np.abs(P[..., 0]) < 2.4), 'gold')])

        def torso_tx(U, V, P):
            x, y, fr = P[..., 0], P[..., 1], P[..., 2] < 0
            L = [(fr & (np.abs(x) < .5) & (y > 5), 'dark')]
            if cid == 'thayna-azevedo':
                L.append((fr & in_star(x, y - 1.0, 5.6), 'yellow'))
            elif cid == 'guilherme-martins':
                L += [(fr & (np.abs(y - 2 + i * 3.4 - .8 * np.abs(x)) < 1.0), 'white') for i in (0, 1)]
            elif cid == 'charles-vieira':
                L += [(fr & (y > -4) & (np.abs(y - 3.5 + .55 * np.abs(x)) < 1.7), 'navy'), (fr & (y > -4) & (np.abs(y - .6 + .55 * np.abs(x)) < .7), 'white')]
            elif cid == 'emerson-almeida':
                d = np.sqrt((x / 5.4) ** 2 + (y / 2.0) ** 2); d2 = np.sqrt((x / 2.0) ** 2 + (y / 5.4) ** 2)
                L += [(fr & ((np.abs(d - 1) < .22) | (np.abs(d2 - 1) < .22)), 'neon'), (fr & (np.hypot(x, y) < 1.2), 'white')]
            else:
                k = (np.floor((x + 40) / 2.4) + np.floor((y + 40) / 2.4)) % 2 == 0
                L += [((np.abs(y) < 2.4), 'white'), ((np.abs(y) < 2.4) & k, 'navy')]
            return L
        b.add(ellipsoid(10.2, 6.0, 7.2, e=.8), body, T(0, 13.4, 0))
        b.add(ellipsoid(10.6, 10.0, 7.6, e=.88), body, T(0, 21.5, 0), tex=torso_tx)
        b.add(tube([(-4.5, 30.6, 0), (0, 31.2, 0), (4.5, 30.6, 0)], 3.4), 'dark')
    for s, name in ARMS[frame]:
        s2 = -s                                                 # de frente, a direita da tela é -x
        sh = np.array([s2 * 8.8, 27.2, 0])
        q = [sh] + [sh + (s2 * dx, dy, dz) for dx, dy, dz in POSES[name]]
        wide = 1.25 if saint else 1.0
        b.add(tube(q, [3.8, 3.7 * wide, 3.3 * wide * (1.12 if saint else 1)]), arm,
              tex=(lambda U, V, P: [((V > .84) & (V < .93), 'blue')]) if cid == 'santa-teresa-de-calcuta' else None)
        e, d = q[-1], q[-1] - q[-2]
        d = d / np.linalg.norm(d)
        c = e + d * 4.2
        b.add(ellipsoid(3.2, 3.3, 2.8), hand, T(*c))
        if name in ('up', 'vee', 'low'):                      # dedos abertos
            for a in (-34, -11, 12, 36):
                an = math.atan2(d[0], d[1]) + math.radians(a)
                b.add(tube([c, c + np.array([math.sin(an), math.cos(an), 0]) * 5.0], 1.15), hand)
        if not saint:
            b.add(tube([e + d * .6, e + d * 2.4], 3.7, caps=False), 'accent')
    if cid == 'sao-francisco-de-assis':                        # o passarinho pousa na mão dele (ou voa no pulo)
        x, y = {0: (21.5, 22.5), 1: (21.5, 47.5), 2: (25.0, 52.5), 3: (-21.5, 47.5)}[frame]
        bird(b, x, y, -5.5, -24 if x > 0 else 24, .95, (0, .4, 1.8, .2)[frame])
    with b.push(T(0, 45.5, 0), RZ(p.tilt), S(1.18 if saint else 1.12)):
        HEADS[cid](b, p)
    return b.finish()
