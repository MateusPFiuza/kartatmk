"""Corrida Atômika: mini renderizador 3D para sprites com cara de "pré-renderizado" (anos 90).

Cada modelo é um conjunto de primitivas SDF (elipsoide, caixa arredondada, cápsula, cilindro). Um raio ortográfico por
pixel (numpy, sem antialias) acha a superfície; a luz vem do alto à esquerda e a intensidade vira 4 tons de uma rampa de
cores (mais um brilho especular nas peças lisas). O resultado é uma imagem RGBA pequena, já em pixel art, que o
generate_assets.py contorna e limita a 16 cores. Só depende de numpy e Pillow. Tudo original.
"""
import math

import numpy as np
from PIL import Image

LIGHT = np.array([-0.55, 0.85, 0.75])
LIGHT = LIGHT / np.linalg.norm(LIGHT)


# ---------------------------------------------------------------- rampas de cor
def _rgb(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], dtype=float)


def _hex(c):
    c = np.clip(np.round(c), 0, 255).astype(int)
    return '#%02x%02x%02x' % tuple(c)


def ramp(base, dark=None, light=None, spec='#ffffff'):
    """Rampa de 4 tons + brilho. Sombras puxam para azul/roxo e luzes para amarelo (hue shift dos anos 90)."""
    b = _rgb(base)
    sh = np.array([40, 30, 90], dtype=float)
    hi = np.array([255, 250, 225], dtype=float)
    d2 = _rgb(dark) if dark else b * 0.42 + sh * 0.25
    d1 = b * 0.72 + sh * 0.12 if not dark else (b + _rgb(dark)) / 2
    l1 = _rgb(light) if light else b * 0.6 + hi * 0.4
    return [_hex(d2), _hex(d1), _hex(b), _hex(l1), spec]


# ---------------------------------------------------------------- rotações
def rot_y(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])


def rot_x(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])


def rot_z(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])


# ---------------------------------------------------------------- primitivas (em espaço local)
def sd_ellipsoid(p, r):
    r = np.asarray(r, dtype=float)
    k0 = np.linalg.norm(p / r, axis=1)
    k1 = np.linalg.norm(p / (r * r), axis=1)
    return k0 * (k0 - 1.0) / np.maximum(k1, 1e-6)


def sd_box(p, b, rad=0.0):
    q = np.abs(p) - (np.asarray(b, dtype=float) - rad)
    out = np.linalg.norm(np.maximum(q, 0), axis=1)
    inside = np.minimum(np.max(q, axis=1), 0)
    return out + inside - rad


def sd_capsule(p, a, b, r):
    a, b = np.asarray(a, dtype=float), np.asarray(b, dtype=float)
    pa, ba = p - a, b - a
    h = np.clip((pa @ ba) / (ba @ ba), 0, 1)
    return np.linalg.norm(pa - h[:, None] * ba, axis=1) - r


def sd_cyl_x(p, r, hw, rad=0.6):
    """Cilindro com eixo em x (roda), bordas arredondadas."""
    d0 = np.linalg.norm(p[:, 1:3], axis=1) - (r - rad)
    d1 = np.abs(p[:, 0]) - (hw - rad)
    out = np.linalg.norm(np.stack([np.maximum(d0, 0), np.maximum(d1, 0)], 1), axis=1)
    return np.minimum(np.maximum(d0, d1), 0) + out - rad


def sd_round_cone(p, r1, r2, h, zs=1.0):
    """Cone arredondado vertical: base raio r1 em y=0, topo raio r2 em y=h. zs < 1 achata em z."""
    q = np.stack([np.sqrt(p[:, 0] ** 2 + (p[:, 2] / zs) ** 2), p[:, 1]], 1)
    b = (r1 - r2) / h
    a = math.sqrt(1 - b * b)
    k = q @ np.array([-b, a])
    d = q @ np.array([a, b]) - r1
    d = np.where(k < 0, np.linalg.norm(q, axis=1) - r1, d)
    d = np.where(k > a * h, np.linalg.norm(q - np.array([0, h]), axis=1) - r2, d)
    return d * min(1.0, zs)


class Prim:
    """kind: 'ell' r | 'box' b,rad | 'cap' a,b,r | 'cyl' r,hw. mat: nome da rampa ou função (pl, pm) -> lista de nomes."""

    def __init__(self, kind, pos=(0, 0, 0), mat='body', rot=None, gloss=False, **kw):
        self.kind, self.pos, self.mat, self.gloss, self.kw = kind, np.asarray(pos, dtype=float), mat, gloss, kw
        self.rot = rot if rot is not None else np.eye(3)

    def local(self, p):
        return (p - self.pos) @ self.rot   # = R^T (p - pos) para cada linha

    def sdf(self, p):
        q = self.local(p)
        k = self.kind
        if k == 'ell':
            return sd_ellipsoid(q, self.kw['r'])
        if k == 'box':
            return sd_box(q, self.kw['b'], self.kw.get('rad', 0.0))
        if k == 'cap':
            return sd_capsule(q, self.kw['a'], self.kw['b'], self.kw['r'])
        if k == 'cone':
            return sd_round_cone(q, self.kw['r1'], self.kw['r2'], self.kw['h'], self.kw.get('zs', 1.0))
        if k == 'torus':
            R, r = self.kw['R'], self.kw['r']
            qq = np.stack([np.linalg.norm(q[:, [0, 2]], axis=1) - R, q[:, 1]], 1)
            return np.linalg.norm(qq, axis=1) - r
        if k == 'fn':
            return self.kw['f'](q)
        if k == 'cyl':
            return sd_cyl_x(q, self.kw['r'], self.kw['hw'], self.kw.get('rad', 0.6))
        raise ValueError(k)


class Model:
    def __init__(self, prims, ramps):
        self.prims, self.ramps = prims, ramps

    def eval(self, p):
        ds = np.stack([pr.sdf(p) for pr in self.prims], 1)
        idx = np.argmin(ds, axis=1)
        return ds[np.arange(len(p)), idx], idx


# ---------------------------------------------------------------- câmera e render
class View:
    def __init__(self, w, h, scale, pitch_deg, yaw_deg=0.0, origin=None, roll_deg=0.0):
        self.w, self.h, self.scale = w, h, scale
        p = math.radians(pitch_deg)
        self.f = np.array([0.0, -math.sin(p), -math.cos(p)])           # olha para a frente e para baixo
        self.r = np.array([1.0, 0.0, 0.0])
        self.u = np.cross(self.r, self.f)
        self.yaw = math.radians(yaw_deg)
        self.roll = math.radians(roll_deg)
        self.origin = origin if origin is not None else (w / 2, h - 3)   # pixel onde cai o ponto (0,0,0)
        self.M = rot_y(self.yaw) @ rot_z(self.roll)                       # modelo -> mundo

    def project(self, pm):
        """Ponto do modelo -> (px, py) e profundidade."""
        pw = self.M @ np.asarray(pm, dtype=float)
        x = self.origin[0] + (pw @ self.r) * self.scale
        y = self.origin[1] - (pw @ self.u) * self.scale
        return x, y, pw @ self.f


def render(model, view, steps=72, eps=0.03):
    w, h = view.w, view.h
    jj, ii = np.mgrid[0:h, 0:w]
    uc = (ii.ravel() + 0.5 - view.origin[0]) / view.scale
    vc = (view.origin[1] - (jj.ravel() + 0.5)) / view.scale
    o = uc[:, None] * view.r + vc[:, None] * view.u - 60 * view.f
    d = np.tile(view.f, (len(uc), 1))
    Minv = view.M.T
    t = np.zeros(len(uc))
    hit = np.zeros(len(uc), dtype=bool)
    alive = np.ones(len(uc), dtype=bool)
    for _ in range(steps):
        a = np.nonzero(alive)[0]
        if len(a) == 0:
            break
        pm = (o[a] + t[a, None] * d[a]) @ Minv.T
        dist, _ = model.eval(pm)
        t[a] += dist * 0.9
        done = dist < eps
        hit[a[done]] = True
        far = t[a] > 140
        alive[a[done | far]] = False
    out = np.zeros((h * w, 4), dtype=np.uint8)
    depth = np.full(h * w, np.inf)
    hi = np.nonzero(hit)[0]
    if len(hi) == 0:
        return Image.fromarray(out.reshape(h, w, 4), 'RGBA').copy(), depth.reshape(h, w)
    pw = o[hi] + t[hi, None] * d[hi]
    pm = pw @ Minv.T
    _, idx = model.eval(pm)
    e = 0.05
    n = np.zeros_like(pm)
    for k in range(3):
        dv = np.zeros(3)
        dv[k] = e
        n[:, k] = model.eval(pm + dv)[0] - model.eval(pm - dv)[0]
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-6)
    nw = n @ view.M.T                                     # normal no mundo
    lam = np.clip(nw @ LIGHT, 0, 1)
    refl = 2 * (nw @ LIGHT)[:, None] * nw - LIGHT
    spec = np.clip(refl @ (-view.f), 0, 1) ** 18
    inten = 0.22 + 0.78 * lam
    level = np.digitize(inten, [0.42, 0.62, 0.86])        # 0..3
    # nomes de rampa por ponto
    names = np.empty(len(hi), dtype=object)
    gloss = np.zeros(len(hi), dtype=bool)
    for k, pr in enumerate(model.prims):
        sel = np.nonzero(idx == k)[0]
        if len(sel) == 0:
            continue
        if callable(pr.mat):
            names[sel] = pr.mat(pr.local(pm[sel]), pm[sel])
        else:
            names[sel] = pr.mat
        gloss[sel] = pr.gloss
    for j in range(len(hi)):
        rp = model.ramps[names[j]]
        if gloss[j] and spec[j] > 0.55 and len(rp) > 4 and rp[4]:
            col = rp[4]
        else:
            col = rp[level[j]]
        c = _rgb(col)
        out[hi[j], :3] = c
        out[hi[j], 3] = 255
    depth[hi] = t[hi]
    return Image.fromarray(out.reshape(h, w, 4), 'RGBA').copy(), depth.reshape(h, w)


def depth_lines(img, depth, dark_of, jump=2.5):
    """Linha interna escura onde uma peça fica bem na frente de outra (separa cabeça, corpo e kart)."""
    px = img.load()
    w, h = img.size
    src = img.copy().load()
    for y in range(h):
        for x in range(w):
            if src[x, y][3] == 0:
                continue
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = x + dx, y + dy
                if 0 <= nx < w and 0 <= ny < h and src[nx, ny][3] and depth[y, x] - depth[ny, nx] > jump:
                    px[x, y] = dark_of(src[x, y])
                    break
    return img
