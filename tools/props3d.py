"""Corrida Atômika: objetos em 3D (caixa de item, asteroide, ícones dos itens, planetas e satélite da decoração).

Usa o mesmo mini renderizador dos pilotos (tools/sprite3d.py) para manter o visual "pré-renderizado". Tudo original.
"""
import math

import numpy as np
from PIL import Image, ImageDraw

from sprite3d import Prim, Model, View, ramp, render, rot_x, rot_y, rot_z, depth_lines, sd_ellipsoid

R = {
    'gold': ['#9a5a10', '#d8962a', '#ffd23f', '#fff09a', '#ffffff'],
    'goldd': ['#6a3a08', '#9a5a10', '#d8962a', '#ffd23f', '#fff09a'],
    'white': ['#8a90c0', '#c0c8e8', '#eef0ff', '#ffffff', '#ffffff'],
    'cyan': ['#1a5a90', '#2fa8d0', '#7fe8ff', '#d8fbff', '#ffffff'],
    'red': ['#7a1426', '#c02a30', '#ff4a3a', '#ff9a7a', '#ffffff'],
    'purple': ['#1a0a2a', '#3a1660', '#7a34c0', '#b070f0', '#ffffff'],
    'pink': ['#7a2060', '#c04a9a', '#ff7ac6', '#ffc0e4', '#ffffff'],
    'void': ['#06020c', '#0e0618', '#180a26', '#24103a', '#6a3aa0'],
    'rock': ['#3a2018', '#5e3a2a', '#8a5c44', '#b88a66', None],
    'rockd': ['#2a160e', '#3a2018', '#5e3a2a', '#8a5c44', None],
    'metal': ['#3e4458', '#646c84', '#9aa2b8', '#d2d8e8', '#ffffff'],
    'panel': ['#0e1a48', '#1e3a80', '#3b6fd8', '#7aa8ff', '#e0f0ff'],
    'gas1': ['#173a7a', '#2a62b0', '#4fa3e0', '#a0dcff', '#ffffff'],
    'gas2': ['#2a5a6a', '#3e8a8a', '#6ac8b8', '#bff0e0', '#ffffff'],
    'ring': ['#5a6a9a', '#8a9ac8', '#c2cce8', '#eef2ff', '#ffffff'],
    'sun': ['#c8401a', '#ff7a1a', '#ffb02a', '#ffe070', '#ffffff'],
}


def _noise(q, f=1.0, seed=0.0):
    x, y, z = q[:, 0] * f + seed, q[:, 1] * f + seed * 1.7, q[:, 2] * f - seed
    return (np.sin(x * 1.7 + np.sin(y * 2.3)) * np.sin(y * 1.9 + np.sin(z * 1.3)) * np.sin(z * 2.1 + np.sin(x * 1.1)))


def rock_sdf(r, amp, seed):
    def f(q):
        return sd_ellipsoid(q, r) - amp * _noise(q, 3.2 / max(r), seed) * 0.8
    return f


def tex_rock(seed, sc):
    def f(q, pm):
        n = _noise(q, sc, seed + 3.1)
        return np.where(n > 0.32, 'rockd', 'rock').astype(object)
    return f


# ---------------------------------------------------------------- caixa de item (cubo dourado com estrela de luz de 4 pontas)
def tex_box(q, pm):
    a = np.abs(q)
    ax = np.argmax(a, axis=1)
    u = np.where(ax == 0, q[:, 1], q[:, 0])
    v = np.where(ax == 2, q[:, 1], q[:, 2])
    v = np.where(ax == 1, q[:, 2], np.where(ax == 0, q[:, 2], q[:, 1]))
    star = (np.abs(u) + np.abs(v) * 3.2 < 4.0) | (np.abs(v) + np.abs(u) * 3.2 < 4.0)
    edge = (np.sort(a, axis=1)[:, 1] > 4.4)
    return np.where(star, 'white', np.where(edge, 'goldd', 'gold')).astype(object)


def item_box(frame, size=16):
    M = Model([Prim('box', (0, 0, 0), tex_box, gloss=True, b=(5.6, 5.6, 5.6), rad=1.3)], R)
    v = View(size, size, 1.08, 28, 10 + frame * 22.5, origin=(size / 2, size / 2 + 0.5))
    img, d = render(M, v)
    return img


# ---------------------------------------------------------------- asteroide (rocha com crateras, gira em 4 quadros)
def asteroid(frame, size=18, seed=1.0, r=(7.6, 6.8, 7.0)):
    M = Model([Prim('fn', (0, 0, 0), tex_rock(seed, 0.55), f=rock_sdf(r, 0.9, seed))], R)
    v = View(size, size, 1.0, 20, 0, origin=(size / 2, size / 2))
    v.M = rot_y(frame * math.pi / 4) @ rot_x(frame * 0.35)
    img, d = render(M, v)
    return depth_lines(img, d, lambda c: (int(c[0] * 0.6), int(c[1] * 0.55), int(c[2] * 0.6), c[3]), 2.5)


# ---------------------------------------------------------------- ícones dos itens 16x16
def icon(kind, size=16):
    c = size / 2
    if kind == 'turbo':
        rot = rot_z(math.radians(-45))
        P = [Prim('cap', (0, 0, 0), 'white', gloss=True, rot=rot, a=(0, -3.2, 0), b=(0, 2.0, 0), r=2.5),
             Prim('ell', (0, 0, 0), 'red', gloss=True, rot=rot, r=(2.3, 3.4, 2.3)),
             Prim('box', (0, 0, 0), 'red', rot=rot, b=(4.6, 1.2, 0.8), rad=0.4)]
        # recentraliza: nariz para cima-direita
        P[1].pos = np.array([2.6, 2.6, 0.0])
        P[2].pos = np.array([-2.3, -2.3, 0.0])
        M = Model(P, R)
        v = View(size, size, 1.0, 10, 0, origin=(c + 0.5, c + 0.5))
        img, d = render(M, v)
        dr = ImageDraw.Draw(img)
        dr.polygon([(1, 15), (3, 10), (6, 13)], fill='#ff7a1a')
        dr.polygon([(2, 14), (3, 12), (4, 13)], fill='#ffd23f')
        return img
    if kind == 'shield':
        P = [Prim('ell', (0, 0, 0), 'cyan', gloss=True, r=(6.2, 6.2, 6.2)),
             Prim('torus', (0, 0, 0), 'white', gloss=True, rot=rot_x(1.2), R=6.0, r=0.9)]
        M = Model(P, R)
        v = View(size, size, 1.0, 10, 0, origin=(c, c))
        img, d = render(M, v)
        return img
    if kind == 'comet':
        img = Image.new('RGBA', (size, size), (0, 0, 0, 0))
        dr = ImageDraw.Draw(img)
        dr.polygon([(0, 15), (8, 6), (10, 9)], fill='#2fa8d0')
        dr.polygon([(2, 14), (8, 8), (9, 9)], fill='#7fe8ff')
        P = [Prim('ell', (0, 0, 0), 'cyan', gloss=True, r=(3.6, 3.6, 3.6))]
        b, _ = render(Model(P, R), View(size, size, 1.0, 10, 0, origin=(11, 5)))
        img.alpha_composite(b)
        return img
    if kind == 'blackhole':
        P = [Prim('ell', (0, 0, 0), 'void', gloss=True, r=(4.2, 4.2, 4.2)),
             Prim('torus', (0, 0, 0), 'pink', gloss=True, rot=rot_x(0.35) @ rot_z(0.25), R=6.0, r=1.2)]
        img, d = render(Model(P, R), View(size, size, 1.0, 22, 0, origin=(c, c)))
        return img
    if kind == 'pulse':
        img = Image.new('RGBA', (size, size), (0, 0, 0, 0))
        dr = ImageDraw.Draw(img)
        for a in range(8):
            ang = a * math.pi / 4 + math.pi / 8
            dr.line([c + math.cos(ang) * 4.5, c + math.sin(ang) * 4.5, c + math.cos(ang) * 7.4, c + math.sin(ang) * 7.4],
                    fill='#ff7a1a', width=2 if a % 2 == 0 else 1)
        b, _ = render(Model([Prim('ell', (0, 0, 0), 'sun', gloss=True, r=(4.6, 4.6, 4.6))], R),
                      View(size, size, 1.0, 10, 0, origin=(c, c)))
        img.alpha_composite(b)
        return img
    raise ValueError(kind)


# ---------------------------------------------------------------- decoração
def tex_gas(q, pm):
    b = np.sin(q[:, 1] * 0.9 + np.sin(q[:, 0] * 0.35) * 0.8)
    return np.where(b > 0.35, 'gas2', np.where(b < -0.6, 'white', 'gas1')).astype(object)


def ringed_planet(w=46, h=32):
    P = [Prim('ell', (0, 0, 0), tex_gas, r=(10.0, 10.0, 10.0)),
         Prim('torus', (0, 0, 0), 'ring', gloss=True, rot=rot_x(0.32) @ rot_z(-0.28), R=16.0, r=1.1)]
    img, d = render(Model(P, R), View(w, h, 1.0, 0, 0, origin=(w / 2, h / 2)))
    return img


def tex_panel(q, pm):
    g = (np.mod(np.floor(q[:, 0] * 0.9), 2) == 0)
    return np.where(g, 'panel', 'cyan').astype(object)


def satellite(w=24, h=12):
    P = [Prim('box', (0, 0, 0), 'gold', gloss=True, b=(2.8, 2.8, 2.8), rad=0.8),
         Prim('box', (-7.2, 0, 0), tex_panel, gloss=True, b=(4.2, 0.4, 2.3), rad=0.2),
         Prim('box', (7.2, 0, 0), tex_panel, gloss=True, b=(4.2, 0.4, 2.3), rad=0.2),
         Prim('cap', (0, 0, 0), 'metal', a=(0, 2.6, 0), b=(0, 4.8, 0), r=0.5)]
    img, d = render(Model(P, R), View(w, h, 1.0, 35, 15, origin=(w / 2, h / 2 + 0.5)))
    return img


def big_rock(size=36):
    M = Model([Prim('fn', (0, 0, 0), tex_rock(4.0, 0.4), f=rock_sdf((15, 12.5, 13.5), 1.7, 4.0))], R)
    img, d = render(M, View(size, size, 1.0, 15, 20, origin=(size / 2, size / 2)), steps=90)
    return depth_lines(img, d, lambda c: (int(c[0] * 0.6), int(c[1] * 0.55), int(c[2] * 0.6), c[3]), 3)
